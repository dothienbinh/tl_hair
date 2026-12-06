import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import mongoose from 'mongoose';
import { inspectIdentity } from '../identity/dedupe';
import { duplicateMatch, isSuitableCustomerType, normalizeMatchName, scoreLead } from '../system-record/rules';

const nodeRequire = createRequire(__filename);
try { nodeRequire('dotenv').config({ path: resolve(__dirname, '../../.env'), quiet: true }); } catch { /* environment may be injected */ }

const STATUS_MAP: Record<string, string> = {
  new: 'new', qualified: 'new', assigned: 'new', drafted: 'new', approved: 'new',
  contacted: 'contacted', replied: 'replied', interested: 'interested', quoted: 'interested', sample: 'interested',
  won: 'won', converted: 'won', lost: 'lost', archived: 'lost',
};

export function makeMigrationUpdate(doc: Record<string, any>, now = new Date()) {
  const identity = inspectIdentity({
    phone: doc.phone, whatsapp: doc.whatsapp, instagramUrl: doc.instagramUrl,
    website: doc.website, email: doc.email, placeId: doc.placeId, googleMapsUrl: doc.googleMapsUrl,
    countryCode: doc.countryCode,
    country: doc.country,
    city: doc.city,
    state: doc.state,
    address: doc.address,
    callingCode: doc.callingCode,
  });
  const createdAt = doc.createdAt ? new Date(doc.createdAt) : (doc._id?.getTimestamp?.() ?? now);
  const score = scoreLead({ phone: identity.phoneE164, whatsapp: identity.whatsappE164, instagram: identity.instagramHandle,
    website: identity.websiteDomain, email: identity.email, address: doc.address, facebook: doc.facebook,
    suitableCustomerType: isSuitableCustomerType(doc.customerType, doc.type) });
  const status = STATUS_MAP[doc.status] ?? 'new';
  const lostReason = status === 'lost' ? (doc.lostReason || 'Khác') : doc.lostReason;
  return {
    $set: {
      status,
      createdAt,
      updatedAt: doc.updatedAt ? new Date(doc.updatedAt) : createdAt,
      score,
      potentialScore: score,
      phoneE164: identity.phoneE164,
      whatsappE164: identity.whatsappE164,
      phoneKeys: identity.phoneKeys,
      phoneNeedsReview: identity.phoneNeedsReview,
      instagramHandle: identity.instagramHandle,
      websiteDomain: identity.websiteDomain,
      domain: identity.domain,
      facebookPath: identity.facebookPath,
      placeId: identity.placeId,
      hasPlaceId: Boolean(identity.placeId),
      nameMatchKey: normalizeMatchName(doc.businessName),
      dedupeKeys: identity.dedupeKeys,
      source: doc.source || 'manual',
      doNotContact: Boolean(doc.doNotContact),
      ...(lostReason ? { lostReason } : {}),
    },
  };
}

export async function migrateSystemRecord(uri: string, apply: boolean) {
  const connection = await mongoose.createConnection(uri).asPromise();
  try {
    const leads = connection.collection('leads');
    const docs = await leads.find({}).sort({ createdAt: 1, _id: 1 }).toArray();
    let linkCount = 0;
    for (let i = 0; i < docs.length; i += 1) {
      const a = docs[i];
      const ia = makeMigrationUpdate(a).$set;
      for (let j = i + 1; j < docs.length; j += 1) {
        const b = docs[j];
        const ib = makeMigrationUpdate(b).$set;
        if (duplicateMatch(
          { name: ia.nameMatchKey, phone: ia.phoneKeys, instagram: ia.instagramHandle, placeId: ia.placeId, domain: ia.websiteDomain },
          { name: ib.nameMatchKey, phone: ib.phoneKeys, instagram: ib.instagramHandle, placeId: ib.placeId, domain: ib.websiteDomain },
        ).duplicate) linkCount += 1;
      }
    }
    if (!apply) return { applied: false, scanned: docs.length, duplicateLinks: linkCount };
    const indexes = await leads.indexes();
    for (const name of ['uniq_phone_keys', 'uniq_instagram_handle', 'uniq_facebook_path', 'uniq_website_domain', 'uniq_place_id']) {
      if (indexes.some((index) => index.name === name)) await leads.dropIndex(name);
    }
    await leads.createIndex({ phoneKeys: 1 }, { name: 'lead_phone_keys' });
    await leads.createIndex({ instagramHandle: 1 }, { name: 'lead_instagram_handle' });
    await leads.createIndex({ websiteDomain: 1 }, { name: 'lead_website_domain' });
    await leads.createIndex({ placeId: 1 }, { name: 'lead_place_id' });
    const links = connection.collection('leadduplicatelinks');
    let insertedLinks = 0;
    for (let i = 0; i < docs.length; i += 1) {
      const a = docs[i];
      const ia = makeMigrationUpdate(a).$set;
      await leads.updateOne({ _id: a._id }, makeMigrationUpdate(a));
      for (let j = i + 1; j < docs.length; j += 1) {
        const b = docs[j];
        const ib = makeMigrationUpdate(b).$set;
        const match = duplicateMatch(
          { name: ia.nameMatchKey, phone: ia.phoneKeys, instagram: ia.instagramHandle, placeId: ia.placeId, domain: ia.websiteDomain },
          { name: ib.nameMatchKey, phone: ib.phoneKeys, instagram: ib.instagramHandle, placeId: ib.placeId, domain: ib.websiteDomain },
        );
        if (!match.duplicate) continue;
        const [leadA, leadB] = [String(a._id), String(b._id)].sort();
        const result = await links.updateOne({ leadA, leadB }, { $set: { leadA, leadB, matchedOn: match.matchedOn, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } }, { upsert: true });
        if (result.upsertedCount) insertedLinks += 1;
      }
    }
    return { applied: true, scanned: docs.length, duplicateLinks: linkCount, insertedLinks };
  } finally { await connection.close(); }
}

async function main() {
  const apply = process.argv.includes('--apply');
  const unknown = process.argv.slice(2).filter((arg) => arg !== '--apply');
  if (unknown.length) throw new Error(`Unknown argument ${unknown[0]}. Dry run is the default; pass --apply to write.`);
  const result = await migrateSystemRecord(process.env.MONGO_URI || 'mongodb://localhost:27017/tl-hair-outreach', apply);
  console.log(JSON.stringify(result, null, 2));
  if (!apply) console.log('Dry run only. No database changes were written.');
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(__filename)) {
  main().catch((error: unknown) => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
}
