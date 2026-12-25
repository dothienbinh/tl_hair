import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import mongoose from 'mongoose';
import { normalizeCountry } from '../leads/country.util';

const nodeRequire = createRequire(__filename);
try { nodeRequire('dotenv').config({ path: resolve(__dirname, '../../.env'), quiet: true }); } catch { /* MONGO_URI may be injected. */ }

export function planCountryBackfill(doc: Record<string, any>) {
  const countryInfo = normalizeCountry(doc.countryCode, doc.country, doc.phoneE164 ?? doc.whatsappE164 ?? doc.phone ?? doc.whatsapp, doc.callingCode);
  if (!countryInfo) return null;
  const set: Record<string, string> = {};
  if (!String(doc.countryCode ?? '').trim()) set.countryCode = countryInfo.code;
  if (!String(doc.country ?? '').trim()) set.country = countryInfo.name;
  return Object.keys(set).length ? { id: String(doc._id), set } : null;
}

export async function backfillCountries(uri: string, apply = false) {
  const connection = await mongoose.createConnection(uri).asPromise();
  try {
    const collection = connection.collection('leads');
    const docs = await collection.find({}, { projection: { country: 1, countryCode: 1, phone: 1, phoneE164: 1, whatsapp: 1, whatsappE164: 1, callingCode: 1 } }).toArray();
    const plan = docs.map((doc) => planCountryBackfill(doc as Record<string, any>)).filter((item): item is NonNullable<typeof item> => Boolean(item));
    if (apply) for (const item of plan) await collection.updateOne({ _id: new mongoose.Types.ObjectId(item.id) }, { $set: item.set });
    return { applied: apply, matched: plan.length, plan };
  } finally { await connection.close(); }
}

if (require.main === module) {
  const apply = process.argv.includes('--apply');
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI is required');
  backfillCountries(uri, apply).then((result) => console.log(JSON.stringify(result, null, 2))).catch((error) => { console.error(error); process.exitCode = 1; });
}
