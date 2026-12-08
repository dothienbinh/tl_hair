import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import mongoose from 'mongoose';

const nodeRequire = createRequire(__filename);
try {
  nodeRequire('dotenv').config({ path: resolve(__dirname, '../../.env'), quiet: true });
} catch {
  // Production injects MONGO_URI into the container environment.
}

const BACKFILL_ACTOR = 'backfill';

export type SheetLead = {
  _id?: { toString(): string; getTimestamp?: () => Date };
  source?: string;
  note?: string;
  createdAt?: Date | string;
  importedAt?: Date | string;
  firstSeenAt?: Date | string;
};

export type BackfillPlan = {
  runId: string;
  actor: string;
  added: number;
  createdAt: string;
};

/** One history row per sheet file. The note wins over source so phone.xlsx stays one group. */
export function sheetActor(lead: { source?: string; note?: string }) {
  const note = lead.note ?? '';
  const file = /Imported from\s+([^,;]+?\.(?:xlsx|xls|csv))/i.exec(note);
  if (file) return `sheet:${file[1].trim()}`;
  const source = (lead.source ?? '').trim();
  if (source.toLowerCase().startsWith('sheet:')) return source;
  return null;
}

export function planBackfill(leads: SheetLead[]): BackfillPlan[] {
  const groups = new Map<string, Date>();
  const counts = new Map<string, number>();
  for (const lead of leads) {
    const actor = sheetActor(lead);
    if (!actor) continue;
    counts.set(actor, (counts.get(actor) ?? 0) + 1);
    const at = seenAt(lead);
    const current = groups.get(actor);
    if (!current || at < current) groups.set(actor, at);
  }
  return [...counts.keys()].sort().map((actor) => ({
    runId: `backfill:${actor}`,
    actor,
    added: counts.get(actor) ?? 0,
    createdAt: (groups.get(actor) ?? new Date()).toISOString(),
  }));
}

function seenAt(lead: SheetLead) {
  for (const value of [lead.createdAt, lead.importedAt, lead.firstSeenAt]) {
    if (!value) continue;
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date;
  }
  const stamped = lead._id?.getTimestamp?.();
  return stamped && !Number.isNaN(stamped.getTime()) ? stamped : new Date();
}

export async function backfillImportHistory(uri: string, apply: boolean) {
  const connection = await mongoose.createConnection(uri).asPromise();
  try {
    const leads = await connection.collection('leads').find(
      {},
      { projection: { source: 1, note: 1, createdAt: 1, importedAt: 1, firstSeenAt: 1 } },
    ).toArray();
    const plan = planBackfill(leads as SheetLead[]);
    if (!apply) return { applied: false, plan };
    const runs = connection.collection('importruns');
    for (const item of plan) {
      const createdAt = new Date(item.createdAt);
      await runs.updateOne(
        { runId: item.runId },
        {
          $set: {
            actor: item.actor,
            runId: item.runId,
            added: item.added,
            duplicate: 0,
            error: 0,
            total: item.added,
            rawBytes: 0,
            rawUnavailable: true,
            submittedByType: 'user',
            submittedById: BACKFILL_ACTOR,
            submittedByLabel: 'Nhập trước đó',
            updatedAt: new Date(),
          },
          $setOnInsert: { createdAt },
        },
        { upsert: true },
      );
    }
    return { applied: true, plan };
  } finally {
    await connection.close();
  }
}

async function main() {
  const apply = process.argv.includes('--apply');
  const unknown = process.argv.slice(2).filter((token) => token !== '--apply');
  if (unknown.length) throw new Error(`Unknown argument ${unknown[0]}. The script is a dry run unless you pass --apply.`);
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/tl-hair-outreach';
  const result = await backfillImportHistory(uri, apply);
  if (!result.plan.length) {
    console.log('No sheet-imported leads found. Nothing to write.');
    return;
  }
  for (const item of result.plan) {
    console.log(`${item.actor}: ${item.added} khách, ngày ${item.createdAt.slice(0, 10)}, runId ${item.runId}`);
  }
  console.log(result.applied
    ? `Wrote ${result.plan.length} import record(s). Raw files were not invented; rawUnavailable=true.`
    : 'Dry run. Pass --apply to write these records. Raw files are not invented.');
}

const entry = process.argv[1] ? resolve(process.argv[1]) : '';
if (entry && entry === resolve(__filename)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
