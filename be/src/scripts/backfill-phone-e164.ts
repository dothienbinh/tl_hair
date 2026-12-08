import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import mongoose from 'mongoose';
import { inspectIdentity } from '../identity/dedupe';
import { inferPhoneRegion, selectPhoneSource } from '../identity/normalize';
import { maskPhone } from '../identity/privacy';
import { duplicateMatch, isSuitableCustomerType, normalizeMatchName, scoreLead } from '../system-record/rules';

const nodeRequire = createRequire(__filename);
try { nodeRequire('dotenv').config({ path: resolve(__dirname, '../../.env'), quiet: true }); } catch { /* MONGO_URI may be injected */ }

export type PhoneBackfillPlan = { set: Record<string, unknown>; unset: Record<string, 1>; changed: boolean; result: 'normalized' | 'needsReview' | 'unchanged'; reason?: 'no_country' | 'invalid_number' | 'empty'; scoreChanged: boolean };

export function planPhoneBackfill(doc: Record<string, any>): PhoneBackfillPlan {
  const phone = selectPhoneSource(doc.phoneUnformatted, doc.phone);
  const identity = inspectIdentity({
    phone, whatsapp: doc.whatsapp, country: doc.country, countryCode: doc.countryCode,
    city: doc.city, state: doc.state, address: doc.address, callingCode: doc.callingCode, market: doc.market,
    instagramUrl: doc.instagramUrl, website: doc.website, email: doc.email, placeId: doc.placeId, googleMapsUrl: doc.googleMapsUrl,
  });
  const phoneMismatch = Boolean(phone && identity.phoneE164 && identity.phoneE164 !== doc.phoneE164);
  const whatsappMismatch = Boolean(doc.whatsapp?.trim() && identity.whatsappE164 && identity.whatsappE164 !== doc.whatsappE164);
  const rawNeedsWork = Boolean((phone && (!doc.phoneE164 || phoneMismatch)) || (doc.whatsapp?.trim() && (!doc.whatsappE164 || whatsappMismatch)));
  const unresolvedPhone = Boolean(phone && !identity.phoneE164);
  const unresolvedWhatsapp = Boolean(doc.whatsapp?.trim() && !identity.whatsappE164);
  if (!rawNeedsWork && !unresolvedPhone && !unresolvedWhatsapp) return { set: {}, unset: {}, changed: false, result: 'unchanged', scoreChanged: false };
  const set: Record<string, unknown> = {};
  const unset: Record<string, 1> = {};
  if (phone && identity.phoneE164 && identity.phoneE164 !== doc.phoneE164) set.phoneE164 = identity.phoneE164;
  if (doc.whatsapp?.trim() && identity.whatsappE164 && identity.whatsappE164 !== doc.whatsappE164) set.whatsappE164 = identity.whatsappE164;
  const nextPhone = (set.phoneE164 as string | undefined) ?? doc.phoneE164;
  const nextWhatsapp = (set.whatsappE164 as string | undefined) ?? doc.whatsappE164;
  const phoneKeys = [...new Set([nextPhone, nextWhatsapp].filter((item): item is string => Boolean(item)))];
  const dedupeKeys = [
    ...phoneKeys.map((value) => `phone:${value}`),
    identity.instagramHandle ? `instagram:${identity.instagramHandle}` : undefined,
    identity.facebookPath ? `facebook:${identity.facebookPath}` : undefined,
    identity.websiteDomain ? `website:${identity.websiteDomain}` : undefined,
    identity.placeId ? `place:${identity.placeId}` : undefined,
  ].filter((value): value is string => Boolean(value));
  if (JSON.stringify(doc.phoneKeys ?? []) !== JSON.stringify(phoneKeys)) {
    if (phoneKeys.length) set.phoneKeys = phoneKeys;
    else if (doc.phoneKeys?.length) unset.phoneKeys = 1;
  }
  if (JSON.stringify(doc.dedupeKeys ?? []) !== JSON.stringify(dedupeKeys)) set.dedupeKeys = dedupeKeys;
  const needsReview = unresolvedPhone || unresolvedWhatsapp;
  if (doc.phoneNeedsReview !== needsReview) set.phoneNeedsReview = needsReview;
  const score = scoreLead({ phone: nextPhone, whatsapp: nextWhatsapp, instagram: identity.instagramHandle,
    website: identity.websiteDomain, email: identity.email, address: doc.address,
    facebook: identity.facebookPath || doc.facebook, suitableCustomerType: isSuitableCustomerType(doc.customerType, doc.type) });
  const scoreChanged = rawNeedsWork && (doc.score !== score || doc.potentialScore !== score);
  if (scoreChanged) { set.score = score; set.potentialScore = score; }
  const changed = Object.keys(set).length > 0 || Object.keys(unset).length > 0;
  const result = needsReview ? 'needsReview' : rawNeedsWork ? 'normalized' : 'unchanged';
  const rawCandidate = phone ?? doc.whatsapp;
  const region = inferPhoneRegion(doc);
  const reason = needsReview ? (!rawCandidate?.trim() ? 'empty' : (!region && !/^\s*(?:\+|00)/.test(rawCandidate) ? 'no_country' : 'invalid_number')) : undefined;
  return { set, unset, changed, result, reason, scoreChanged };
}

export function phoneDuplicatePairs(docs: Array<Record<string, any>>) {
  const pairs: Array<{ leadA: string; leadB: string; matchedOn: string[] }> = [];
  for (let i = 0; i < docs.length; i += 1) for (let j = i + 1; j < docs.length; j += 1) {
    const a = docs[i]; const b = docs[j];
    const match = duplicateMatch(
      { name: normalizeMatchName(a.businessName), phone: a.phoneKeys, instagram: a.instagramHandle, placeId: a.placeId, domain: a.websiteDomain },
      { name: normalizeMatchName(b.businessName), phone: b.phoneKeys, instagram: b.instagramHandle, placeId: b.placeId, domain: b.websiteDomain },
    );
    if (!match.duplicate) continue;
    const ids = [String(a._id), String(b._id)].sort();
    pairs.push({ leadA: ids[0], leadB: ids[1], matchedOn: match.matchedOn });
  }
  return pairs;
}

export function phoneScoreDistribution(docs: Array<Record<string, any>>) {
  const distribution: Record<string, number> = {};
  for (const doc of docs) {
    const value = String(doc.potentialScore ?? doc.score ?? 0);
    distribution[value] = (distribution[value] ?? 0) + 1;
  }
  return distribution;
}

export async function backfillPhoneE164(uri: string, apply: boolean) {
  const connection = await mongoose.createConnection(uri).asPromise();
  try {
    const leads = connection.collection('leads');
    const links = connection.collection('leadduplicatelinks');
    const docs = await leads.find({}).toArray();
    const before = phoneScoreDistribution(docs);
    let withRawPhoneNoE164 = 0; let alreadyHadE164 = 0; let normalized = 0; let needsReview = 0; let scoreChanged = 0;
    const unresolved = { no_country: 0, invalid_number: 0, empty: 0 };
    const plans = new Map<string, PhoneBackfillPlan>();
    const samples: Array<Record<string, unknown>> = [];
    for (const doc of docs) {
      const plan = planPhoneBackfill(doc);
      const rawPhone = selectPhoneSource(doc.phoneUnformatted, doc.phone);
      const hasRaw = Boolean(rawPhone || doc.whatsapp?.trim());
      const hasE164 = Boolean(doc.phoneE164 || doc.whatsappE164);
      if (hasRaw && !hasE164) withRawPhoneNoE164 += 1;
      if (hasE164) alreadyHadE164 += 1;
      if (plan.result === 'normalized') normalized += 1;
      if (plan.result === 'needsReview') { needsReview += 1; unresolved[plan.reason ?? 'invalid_number'] += 1; }
      else if (!hasRaw && !hasE164 && (doc.phone !== undefined || doc.phoneUnformatted !== undefined || doc.whatsapp !== undefined)) unresolved.empty += 1;
      if (plan.scoreChanged) scoreChanged += 1;
      if (plan.changed) plans.set(String(doc._id), plan);
      if (samples.length < 10 && hasRaw && !hasE164) {
        const samplePhone = rawPhone ?? doc.whatsapp;
        samples.push({ businessName: doc.businessName, phone: samplePhone ? maskPhone(samplePhone) : undefined, country: doc.country ?? doc.countryCode ?? doc.market ?? null, result: plan.result, reason: plan.reason });
      }
    }
    const indexes = await leads.indexes();
    const uniquePhoneArrayPaths = indexes.filter((index: any) => index.unique)
      .flatMap((index: any) => Object.keys(index.key ?? {}).filter((key) => key === 'phoneKeys' || key === 'dedupeKeys'));
    const plannedDocs = docs.map((doc) => {
      const plan = plans.get(String(doc._id));
      if (!plan) return doc;
      const next = { ...doc, ...plan.set };
      for (const key of Object.keys(plan.unset)) delete next[key];
      return next;
    });
    const conflicts: Array<{ id: string; indexPath: string }> = [];
    if (uniquePhoneArrayPaths.length) {
      const rejected = new Set<string>();
      for (const path of new Set(uniquePhoneArrayPaths)) {
        const owners = new Map<string, string>();
        for (const doc of plannedDocs) {
          const values = Array.isArray(doc[path]) ? doc[path] as string[] : [];
          for (const value of values) {
            const owner = owners.get(value);
            if (owner && owner !== String(doc._id)) {
              if (plans.has(String(doc._id))) { rejected.add(String(doc._id)); conflicts.push({ id: String(doc._id), indexPath: path }); }
              if (plans.has(owner)) { rejected.add(owner); conflicts.push({ id: owner, indexPath: path }); }
            } else owners.set(value, String(doc._id));
          }
        }
      }
      for (const id of rejected) plans.delete(id);
    }
    const safePlannedDocs = docs.map((doc) => {
      const plan = plans.get(String(doc._id));
      if (!plan) return doc;
      const next = { ...doc, ...plan.set };
      for (const key of Object.keys(plan.unset)) delete next[key];
      return next;
    });
    const pairs = phoneDuplicatePairs(safePlannedDocs);
    const changedIds = new Set(plans.keys());
    const currentLinks = await links.find({ $or: [{ leadA: { $in: [...changedIds] } }, { leadB: { $in: [...changedIds] } }] }).toArray();
    const expectedAffected = pairs.filter((pair) => changedIds.has(pair.leadA) || changedIds.has(pair.leadB));
    const expectedKeys = new Set(expectedAffected.map((pair) => `${pair.leadA}:${pair.leadB}`));
    const currentKeys = new Set(currentLinks.map((link) => `${link.leadA}:${link.leadB}`));
    const duplicateLinksAdded = expectedAffected.filter((pair) => !currentKeys.has(`${pair.leadA}:${pair.leadB}`)).length;
    if (apply) {
      for (const doc of docs) {
        const plan = plans.get(String(doc._id));
        if (!plan?.changed) continue;
        const update: Record<string, unknown> = {};
        if (Object.keys(plan.set).length) update.$set = plan.set;
        if (Object.keys(plan.unset).length) update.$unset = plan.unset;
        await leads.updateOne({ _id: doc._id }, update);
      }
      for (const link of currentLinks) if (!expectedKeys.has(`${link.leadA}:${link.leadB}`)) await links.deleteOne({ _id: link._id });
      for (const pair of expectedAffected) await links.updateOne({ leadA: pair.leadA, leadB: pair.leadB },
        { $set: { leadA: pair.leadA, leadB: pair.leadB, matchedOn: pair.matchedOn }, $setOnInsert: { createdAt: new Date() } }, { upsert: true });
    }
    return {
      applied: apply, scanned: docs.length, withRawPhoneNoE164, normalized, needsReview, scoreChanged,
      duplicateLinksAdded, samples, uniqueConflicts: conflicts,
      totalLeadsScanned: docs.length, alreadyHadE164,
      updated: [...plans.values()].filter((plan) => plan.result === 'normalized').length,
      couldNotResolve: { ...unresolved }, possibleDuplicatePairs: pairs.length,
      scoreDistribution: { before, after: phoneScoreDistribution(safePlannedDocs) },
    };
  } finally { await connection.close(); }
}

async function main() {
  const apply = process.argv.includes('--apply');
  const unknown = process.argv.slice(2).filter((arg) => arg !== '--apply' && arg !== '--dry-run');
  if (unknown.length) throw new Error(`Unknown argument ${unknown[0]}. Dry run is the default; pass --apply to write.`);
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI must be set.');
  const result = await backfillPhoneE164(process.env.MONGO_URI, apply);
  console.log(JSON.stringify(result, null, 2));
  if (!apply) console.log('Dry run only. No database changes were written.');
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(__filename)) {
  main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
}
