import { Connection } from 'mongoose';
import { inspectIdentity } from '../identity/dedupe';
import { scoreInputFromRecord, scoreLead } from '../system-record/rules';

const STATUS_MAP: Record<string, string> = {
  drafted: 'qualified',
  approved: 'qualified',
  converted: 'won',
};

export type SeenKeys = {
  phones: Map<string, string>;
  instagram: Map<string, string>;
  websites: Map<string, string>;
  facebook: Map<string, string>;
  placeIds: Map<string, string>;
};

export function emptySeen(): SeenKeys {
  return { phones: new Map(), instagram: new Map(), websites: new Map(), facebook: new Map(), placeIds: new Map() };
}

export type LeadMigrationPlan = {
  set: Record<string, unknown>;
  unset: Record<string, 1>;
  changed: boolean;
  conflict: boolean;
  statusChanged: boolean;
};

type Claim = { value?: string; conflict: boolean };

function claim(value: string | undefined, seen: Map<string, string>, id: string): Claim {
  if (!value) return { conflict: false };
  const owner = seen.get(value);
  if (owner && owner !== id) return { conflict: true };
  seen.set(value, id);
  return { value, conflict: false };
}

/** A lead that keeps its own place id may share a phone or domain with another place. */
function hold(value: string | undefined, seen: Map<string, string>, id: string): Claim {
  if (!value) return { conflict: false };
  if (!seen.has(value)) seen.set(value, id);
  return { value, conflict: false };
}

function sameList(left: unknown, right: unknown) {
  return JSON.stringify(left ?? []) === JSON.stringify(right ?? []);
}

/**
 * Rewrites one existing lead onto the system-of-record fields.
 * The oldest document keeps a contested phone, handle, or domain.
 * Later copies keep their original text and are flagged instead of deleted.
 */
export function planLeadMigration(doc: Record<string, any>, seen: SeenKeys): LeadMigrationPlan {
  const id = String(doc._id);
  const status = STATUS_MAP[doc.status] ?? doc.status ?? 'new';
  const identity = inspectIdentity({
    phone: doc.phone,
    whatsapp: doc.whatsapp,
    instagramUrl: doc.instagramUrl,
    website: doc.website,
    email: doc.email,
    placeId: typeof doc.placeId === 'string' ? doc.placeId : undefined,
    googleMapsUrl: doc.googleMapsUrl,
    countryCode: typeof doc.countryCode === 'string' ? doc.countryCode : undefined,
    country: typeof doc.country === 'string' ? doc.country : undefined,
    city: typeof doc.city === 'string' ? doc.city : undefined,
    state: typeof doc.state === 'string' ? doc.state : undefined,
    address: typeof doc.address === 'string' ? doc.address : undefined,
    callingCode: typeof doc.callingCode === 'string' ? doc.callingCode : undefined,
  });
  const place = claim(identity.placeId, seen.placeIds, id);
  const keepsPlace = Boolean(place.value);
  const phone = keepsPlace ? hold(identity.phoneE164, seen.phones, id) : claim(identity.phoneE164, seen.phones, id);
  const whatsapp = keepsPlace ? hold(identity.whatsappE164, seen.phones, id) : claim(identity.whatsappE164, seen.phones, id);
  const instagram = claim(identity.instagramHandle, seen.instagram, id);
  const facebook = claim(identity.facebookPath, seen.facebook, id);
  const website = keepsPlace ? hold(identity.websiteDomain, seen.websites, id) : claim(identity.websiteDomain, seen.websites, id);
  const phoneKeys = [...new Set([phone.value, whatsapp.value].filter((value): value is string => Boolean(value)))];
  const conflict = phone.conflict || whatsapp.conflict || instagram.conflict || facebook.conflict || website.conflict || place.conflict;
  const dedupeKeys = [
    ...phoneKeys.map((value) => `phone:${value}`),
    instagram.value ? `instagram:${instagram.value}` : undefined,
    facebook.value ? `facebook:${facebook.value}` : undefined,
    website.value ? `website:${website.value}` : undefined,
    place.value ? `place:${place.value}` : undefined,
  ].filter((value): value is string => Boolean(value));

  const set: Record<string, unknown> = {};
  const unset: Record<string, 1> = {};
  const put = (key: string, value: string | undefined) => {
    if (value) {
      if (doc[key] !== value) set[key] = value;
      return;
    }
    if (doc[key] !== undefined && doc[key] !== null) unset[key] = 1;
  };

  if (doc.status !== status) set.status = status;
  put('phoneE164', phone.value);
  put('whatsappE164', whatsapp.value);
  put('instagramHandle', instagram.value);
  put('websiteDomain', website.value);
  put('domain', website.value ? identity.domain : undefined);
  put('facebookPath', facebook.value);
  put('placeId', place.value);
  const hasPlaceId = Boolean(place.value);
  if (doc.hasPlaceId !== hasPlaceId) set.hasPlaceId = hasPlaceId;
  if (phoneKeys.length) {
    if (!sameList(doc.phoneKeys, phoneKeys)) set.phoneKeys = phoneKeys;
  } else if (Array.isArray(doc.phoneKeys) && doc.phoneKeys.length) {
    unset.phoneKeys = 1;
  }
  if (!sameList(doc.dedupeKeys, dedupeKeys)) set.dedupeKeys = dedupeKeys;
  if (Boolean(doc.dedupeConflict) !== conflict) set.dedupeConflict = conflict;
  if (Boolean(doc.phoneNeedsReview) !== identity.phoneNeedsReview) set.phoneNeedsReview = identity.phoneNeedsReview;
  if (!doc.source) set.source = 'manual';

  const nextPhone = (set.phoneE164 as string | undefined) ?? (unset.phoneE164 ? undefined : doc.phoneE164);
  const nextWhatsapp = (set.whatsappE164 as string | undefined) ?? (unset.whatsappE164 ? undefined : doc.whatsappE164);
  if (set.phoneE164 || set.whatsappE164 || set.phoneNeedsReview !== undefined) {
    const score = scoreLead(scoreInputFromRecord({
      phoneE164: nextPhone,
      whatsappE164: nextWhatsapp,
      instagramHandle: (set.instagramHandle as string | undefined) ?? (unset.instagramHandle ? undefined : doc.instagramHandle),
      websiteDomain: (set.websiteDomain as string | undefined) ?? (unset.websiteDomain ? undefined : doc.websiteDomain),
      email: doc.email,
      address: doc.address,
      facebookPath: (set.facebookPath as string | undefined) ?? (unset.facebookPath ? undefined : doc.facebookPath),
      facebook: doc.facebook,
      customerType: doc.customerType,
      type: doc.type,
    }));
    if (doc.score !== score) set.score = score;
    if (doc.potentialScore !== score) set.potentialScore = score;
  }

  return {
    set,
    unset,
    changed: Object.keys(set).length > 0 || Object.keys(unset).length > 0,
    conflict,
    statusChanged: doc.status !== status,
  };
}

export async function migrateLeadDocuments(connection: Connection) {
  const leads = connection.collection('leads');
  const docs = await leads.find({}).toArray();
  docs.sort((left, right) => {
    const byTime = new Date(left.createdAt ?? 0).getTime() - new Date(right.createdAt ?? 0).getTime();
    if (byTime !== 0) return byTime;
    return String(left._id).localeCompare(String(right._id));
  });

  const seen = emptySeen();
  let updated = 0;
  let conflicts = 0;
  let statusChanges = 0;
  for (const doc of docs) {
    const plan = planLeadMigration(doc, seen);
    if (plan.conflict) conflicts += 1;
    if (plan.statusChanged) statusChanges += 1;
    if (!plan.changed) continue;
    const update: Record<string, unknown> = {};
    if (Object.keys(plan.set).length) update.$set = plan.set;
    if (Object.keys(plan.unset).length) update.$unset = plan.unset;
    await leads.updateOne({ _id: doc._id }, update);
    updated += 1;
  }
  return { scanned: docs.length, updated, conflicts, statusChanges };
}

export async function backfillStatusHistory(connection: Connection) {
  const leads = connection.collection('leads');
  const events = connection.collection('status_events');
  const docs = await leads.find({}).project({ status: 1, createdAt: 1, updatedAt: 1 }).toArray();
  let inserted = 0;
  for (const doc of docs) {
    const leadId = String(doc._id);
    const existing = await events.countDocuments({ leadId });
    if (existing > 0) continue;
    const created = doc.createdAt ? new Date(doc.createdAt) : new Date();
    const updated = doc.updatedAt ? new Date(doc.updatedAt) : created;
    const status = typeof doc.status === 'string' && doc.status ? doc.status : 'new';
    await events.insertOne({
      leadId,
      to: 'new',
      at: created,
      actorType: 'system',
      actorId: 'migration',
      actorLabel: 'migration',
    });
    inserted += 1;
    if (status !== 'new') {
      await events.insertOne({
        leadId,
        from: 'new',
        to: status,
        at: updated,
        actorType: 'system',
        actorId: 'migration',
        actorLabel: 'migration',
      });
      inserted += 1;
    }
  }
  return { leads: docs.length, inserted };
}

export async function canonicalizeMessageDirections(connection: Connection) {
  const messages = connection.collection('messagelogs');
  const sent = await messages.updateMany({ direction: 'sent' }, { $set: { direction: 'outbound' } });
  const replies = await messages.updateMany({ direction: 'reply' }, { $set: { direction: 'inbound' } });
  return { outbound: sent.modifiedCount, inbound: replies.modifiedCount };
}

export async function syncAllIndexes(connection: Connection) {
  for (const model of Object.values(connection.models)) {
    await model.syncIndexes();
  }
}
