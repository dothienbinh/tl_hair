import { resolve } from 'node:path';
import mongoose from 'mongoose';
import { planDuplicateGroup } from '../leads/new-lead-sort';

export async function hideDuplicateLeads(uri: string, apply: boolean) {
  const connection = await mongoose.createConnection(uri).asPromise();
  try {
    const [leads, links, messageHistory, conversationHistory] = await Promise.all([
      connection.collection('leads').find({}).toArray(),
      connection.collection('leadduplicatelinks').find({}).toArray(),
      connection.collection('messagelogs').distinct('leadId'),
      connection.collection('conversations').distinct('leadId'),
    ]);
    const byId = new Map(leads.map((lead: any) => [String(lead._id), lead]));
    const edges = new Map<string, Set<string>>();
    for (const link of links as any[]) {
      const a = String(link.leadA), b = String(link.leadB);
      if (!byId.has(a) || !byId.has(b)) continue;
      if (!edges.has(a)) edges.set(a, new Set()); if (!edges.has(b)) edges.set(b, new Set());
      edges.get(a)!.add(b); edges.get(b)!.add(a);
    }
    const visited = new Set<string>();
    const history = new Set([...(messageHistory as unknown[]), ...(conversationHistory as unknown[])].map(String));
    const plans: Array<{ group: any[]; primaryId: string; hidden: any[]; reason: string }> = [];
    for (const id of edges.keys()) {
      if (visited.has(id)) continue;
      const stack = [id], groupIds: string[] = [];
      while (stack.length) { const current = stack.pop()!; if (visited.has(current)) continue; visited.add(current); groupIds.push(current); stack.push(...(edges.get(current) ?? [])); }
      if (groupIds.length < 2) continue;
      const group = groupIds.map((leadId) => {
        const lead: any = byId.get(leadId);
        const filledContactFields = [
          Boolean(lead.phoneE164 || lead.phone), Boolean(lead.whatsappE164 || lead.whatsapp),
          Boolean(lead.instagramHandle || lead.instagramUrl), Boolean(lead.website),
          Boolean(lead.email), Boolean(lead.address), Boolean(lead.facebook),
        ].filter(Boolean).length;
        return { id: leadId, businessName: lead.businessName, hasHistory: history.has(leadId), filledContactFields, alreadyHidden: lead.hiddenAsDuplicate === true };
      });
      const plan = planDuplicateGroup(group);
      plans.push({ group: group.map((item) => ({ ...item, lead: byId.get(item.id) })), primaryId: plan.primaryId!, hidden: plan.hidden, reason: plan.reason });
    }
    const hidden = plans.reduce((sum, item) => sum + item.hidden.length, 0);
    const alreadyHidden = plans.reduce((sum, item) => sum + item.group.filter((candidate) => candidate.alreadyHidden && candidate.id !== item.primaryId).length, 0);
    if (apply) for (const plan of plans) for (const lead of plan.hidden) {
      await connection.collection('leads').updateOne({ _id: (byId.get(lead.id) as any)._id }, { $set: { hiddenAsDuplicate: true, duplicateOf: plan.primaryId } });
    }
    return { applied: apply, scannedGroups: plans.length, hidden, alreadyHidden, samples: plans.flatMap((plan) => plan.hidden.map((candidate) => ({ name: candidate.businessName, primary: (byId.get(plan.primaryId) as any).businessName, reason: plan.reason }))).slice(0, 20) };
  } finally { await connection.close(); }
}

if (require.main === module) {
  try { require('dotenv').config({ path: resolve(__dirname, '../../.env'), quiet: true }); } catch { /* optional */ }
  const apply = process.argv.includes('--apply');
  hideDuplicateLeads(process.env.MONGO_URI || 'mongodb://localhost:27017/tl-hair-outreach', apply)
    .then((summary) => { process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`); })
    .catch((error) => { process.stderr.write(`${error instanceof Error ? error.message : 'Backfill failed'}\n`); process.exitCode = 1; });
}
