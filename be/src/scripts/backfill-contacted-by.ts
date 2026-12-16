import mongoose from 'mongoose';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
const nodeRequire = createRequire(__filename);
try { nodeRequire('dotenv').config({ path: resolve(__dirname, '../../.env'), quiet: true }); } catch { /* injected env */ }

export function planContactBackfill(lead: any, messages: any[], linkedUsers = new Map<string, string>(), linkedUserLabels = new Map<string, string>()) {
  if (lead.status === 'new') return {};
  const sorted = [...messages].sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime());
  const outbound = sorted.find(m => ['outbound', 'sent'].includes(m.direction));
  const at = outbound?.occurredAt ?? lead.updatedAt ?? lead.firstContactAt ?? lead.lastContactedAt;
  const actor = outbound?.actorId ? linkedUsers.get(String(outbound.actorId)) ?? String(outbound.actorId) : lead.ownerId;
  const linkedUserId = outbound?.actorId ? linkedUsers.get(String(outbound.actorId)) : undefined;
  const actorLabel = linkedUserId ? linkedUserLabels.get(linkedUserId) ?? outbound?.actorLabel : outbound?.actorLabel ?? lead.ownerLabel;
  const set: Record<string, unknown> = {};
  if (!lead.contacted_at && at) set.contacted_at = at;
  if (!lead.contacted_by && actor) set.contacted_by = actor;
  if (!lead.contacted_by_label && actorLabel) set.contacted_by_label = actorLabel;
  if (!lead.status_changed_at) set.status_changed_at = lead.updatedAt ?? at;
  if (Object.keys(set).length) set.contacted_estimated = true;
  return set;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const args = process.argv.slice(2).filter(x => x !== '--apply' && x !== '--dry-run');
  if (args.length) throw new Error('Use --dry-run (default) or --apply.');
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI must be set.');
  const db = await mongoose.createConnection(process.env.MONGO_URI).asPromise();
  try {
    const leads = await db.collection('leads').find({ status: { $ne: 'new' } }).toArray();
    const keys = await db.collection('apikeys').find({ linkedUserId: { $exists: true } }).toArray();
    const linked = new Map(keys.map(k => [String(k._id), String(k.linkedUserId)]));
    const users = await db.collection('users').find({ _id: { $in: [...new Set(keys.map(k => k.linkedUserId))] } }).project({ name: 1 }).toArray();
    const labels = new Map(users.map(user => [String(user._id), String(user.name)]));
    let eligible = 0; let timeFilled = 0; let actorFilled = 0;
    for (const lead of leads) {
      const msgs = await db.collection('messagelogs').find({ leadId: String(lead._id), direction: { $in: ['outbound', 'sent', 'inbound', 'received'] } }).sort({ occurredAt: 1, _id: 1 }).toArray();
      const set = planContactBackfill(lead, msgs, linked, labels);
      if (!Object.keys(set).length) continue;
      eligible += 1; if (set.contacted_at) timeFilled += 1; if (set.contacted_by) actorFilled += 1;
      if (apply) {
        const missing: Record<string, unknown>[] = [];
        for (const field of Object.keys(set)) missing.push({ $or: [{ [field]: { $exists: false } }, { [field]: null }, { [field]: '' }] });
        await db.collection('leads').updateOne({ _id: lead._id, $and: missing }, { $set: set });
      }
    }
    console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', scanned: leads.length, leadsToUpdate: eligible, contactedAtToFill: timeFilled, contactedByToFill: actorFilled }));
  } finally { await db.close(); }
}
if (process.argv[1] && resolve(process.argv[1]) === resolve(__filename)) main().catch(err => { console.error(err instanceof Error ? err.message : 'Backfill failed'); process.exit(1); });
