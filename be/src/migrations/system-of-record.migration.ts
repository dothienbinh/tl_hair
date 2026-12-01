import { Connection } from 'mongoose';
import { normalizeInstagram, normalizePhone, normalizeWebsite } from '../identity/normalize';

const STATUS_MAP: Record<string, string> = {
  drafted: 'qualified',
  approved: 'qualified',
  converted: 'won',
};

export type SeenKeys = {
  phones: Map<string, string>;
  instagram: Map<string, string>;
  websites: Map<string, string>;
};

export function emptySeen(): SeenKeys {
  return { phones: new Map(), instagram: new Map(), websites: new Map() };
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
  const phone = claim(normalizePhone(doc.phone), seen.phones, id);
  const whatsapp = claim(normalizePhone(doc.whatsapp), seen.phones, id);
  const instagram = claim(normalizeInstagram(doc.instagramUrl), seen.instagram, id);
  const website = claim(normalizeWebsite(doc.website), seen.websites, id);
  const phoneKeys = [...new Set([phone.value, whatsapp.value].filter((value): value is string => Boolean(value)))];
  const conflict = phone.conflict || whatsapp.conflict || instagram.conflict || website.conflict;
  const dedupeKeys = [
    ...phoneKeys.map((value) => `phone:${value}`),
    instagram.value ? `instagram:${instagram.value}` : undefined,
    website.value ? `website:${website.value}` : undefined,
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
  if (phoneKeys.length) {
    if (!sameList(doc.phoneKeys, phoneKeys)) set.phoneKeys = phoneKeys;
  } else if (Array.isArray(doc.phoneKeys) && doc.phoneKeys.length) {
    unset.phoneKeys = 1;
  }
  if (!sameList(doc.dedupeKeys, dedupeKeys)) set.dedupeKeys = dedupeKeys;
  if (Boolean(doc.dedupeConflict) !== conflict) set.dedupeConflict = conflict;
  if (!doc.source) set.source = 'manual';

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

export async function syncAllIndexes(connection: Connection) {
  for (const model of Object.values(connection.models)) {
    await model.syncIndexes();
  }
}
