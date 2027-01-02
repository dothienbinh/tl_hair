import mongoose from 'mongoose';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const nodeRequire = createRequire(__filename);
try {
  nodeRequire('dotenv').config({ path: resolve(__dirname, '../../.env'), quiet: true });
} catch { /* env may be injected */ }

export function planIdentityBackfill(key: any, leads: any[]) {
  const userId = String(key.linkedUserId);
  const keyId = String(key._id);
  const leadIds = leads.filter((lead) => [lead.ownerId, lead.holdBy, lead.contacted_by].includes(keyId)).map((lead) => lead._id);
  return { keyId, userId, leadIds };
}

async function main() {
  const apply = process.argv.includes('--apply');
  const args = process.argv.slice(2).filter((arg) => arg !== '--apply' && arg !== '--dry-run');
  if (args.length) throw new Error('Dùng --dry-run (mặc định) hoặc --apply.');
  if (!process.env.MONGO_URI) throw new Error('Cần cấu hình MONGO_URI.');
  const db = await mongoose.createConnection(process.env.MONGO_URI).asPromise();
  try {
    const keys = await db.collection('apikeys').find({ linkedUserId: { $exists: true, $ne: null } }).toArray();
    let ownershipFields = 0;
    let quoteOwners = 0;
    for (const key of keys) {
      const keyId = String(key._id);
      const userId = String(key.linkedUserId);
      const user = await db.collection('users').findOne({ _id: new mongoose.Types.ObjectId(userId) }, { projection: { name: 1 } });
      const leadFilter = { $or: [{ ownerId: keyId }, { holdBy: keyId }, { contacted_by: keyId }] };
      const leads = await db.collection('leads').find(leadFilter).project({ _id: 1, ownerId: 1, holdBy: 1, contacted_by: 1 }).toArray();
      for (const lead of leads) {
        const set: Record<string, string> = {};
        for (const field of ['ownerId', 'holdBy', 'contacted_by']) if ((lead as any)[field] === keyId) set[field] = userId;
        if (user?.name) {
          if ((lead as any).ownerId === keyId) set.ownerLabel = String(user.name);
          if ((lead as any).holdBy === keyId) set.holdByLabel = String(user.name);
          if ((lead as any).contacted_by === keyId) set.contacted_by_label = String(user.name);
        }
        ownershipFields += Object.keys(set).length;
        if (apply && Object.keys(set).length) await db.collection('leads').updateOne({ _id: lead._id }, { $set: set });
      }
      const result = apply
        ? await db.collection('order_quotes').updateMany({ createdBy: keyId }, { $set: { createdBy: userId } })
        : null;
      quoteOwners += result?.modifiedCount ?? await db.collection('order_quotes').countDocuments({ createdBy: keyId });
    }
    console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', linkedKeys: keys.length, ownershipFields, quoteOwners }));
  } finally { await db.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(__filename)) main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Backfill failed');
  process.exit(1);
});
