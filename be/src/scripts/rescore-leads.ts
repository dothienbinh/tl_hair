import { connect, connection } from 'mongoose';
import { inspectIdentity } from '../identity/dedupe';
import { describeWebsite } from '../identity/website';
import { DEFAULT_SCORE_WEIGHTS, scoreInputFromRecord, scoreLead } from '../system-record/rules';

async function main() {
  const uri = process.env.MONGO_URI ?? process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGO_URI or MONGODB_URI is required');
  const apply = process.argv.includes('--apply');
  const applyDerived = process.argv.includes('--apply-derived');
  const unknown = process.argv.slice(2).filter((arg) => arg !== '--apply' && arg !== '--apply-derived');
  if (unknown.length) throw new Error(`Unknown argument ${unknown[0]}.`);
  if (applyDerived && !apply) throw new Error('--apply-derived requires --apply.');
  await connect(uri);
  try {
    const leads = await connection.collection('leads').find({}).toArray();
    const setting = await connection.collection('settings').findOne({ key: 'scoreWeights' });
    const weights = { ...DEFAULT_SCORE_WEIGHTS, ...((setting?.value ?? {}) as Partial<typeof DEFAULT_SCORE_WEIGHTS>) };
    const deltas = new Map<string, number>();
    let unchanged = 0;
    let changed = 0;
    let instagramWebsiteLinks = 0;
    let facebookWebsiteLinks = 0;
    let instagramWebsiteScoreChanges = 0;
    let facebookWebsiteScoreChanges = 0;
    for (const lead of leads) {
      const website = describeWebsite(typeof lead.website === 'string' ? lead.website : undefined);
      const isInstagramLink = website.host === 'instagram.com' || website.host === 'instagr.am';
      const isFacebookLink = ['facebook.com', 'fb.com', 'fb.me'].includes(website.host ?? '');
      if (isInstagramLink) instagramWebsiteLinks += 1;
      if (isFacebookLink) facebookWebsiteLinks += 1;
      const identity = inspectIdentity({
        website: typeof lead.website === 'string' ? lead.website : undefined,
        instagramHandle: typeof lead.instagramHandle === 'string' ? lead.instagramHandle : undefined,
        facebookPath: typeof lead.facebookPath === 'string' ? lead.facebookPath : undefined,
      });
      const derived = {
        ...lead,
        instagramHandle: identity.instagramHandle,
        facebookPath: identity.facebookPath ?? lead.facebookPath,
        websiteDomain: identity.websiteDomain,
      };
      const next = scoreLead(scoreInputFromRecord(derived as unknown as Parameters<typeof scoreInputFromRecord>[0]), weights);
      const old = Number(lead.potentialScore ?? lead.score ?? 0);
      const delta = next - old;
      const scoreNeedsWrite = delta !== 0 || Number(lead.score ?? 0) !== next || Number(lead.potentialScore ?? 0) !== next;
      const derivedNeedsWrite = (['instagramHandle', 'facebookPath', 'websiteDomain'] as const).some((key) =>
        applyDerived && (lead[key] ?? undefined) !== (derived[key] ?? undefined));
      if (delta !== 0 && isInstagramLink) instagramWebsiteScoreChanges += 1;
      if (delta !== 0 && isFacebookLink) facebookWebsiteScoreChanges += 1;
      if (scoreNeedsWrite) {
        changed += 1;
        deltas.set(String(delta), (deltas.get(String(delta)) ?? 0) + 1);
      } else unchanged += 1;
      if (!scoreNeedsWrite && !derivedNeedsWrite) continue;
      if (!apply) continue;
      const $set: Record<string, unknown> = scoreNeedsWrite ? { score: next, potentialScore: next } : {};
      const $unset: Record<string, ''> = {};
      if (applyDerived) {
        for (const key of ['instagramHandle', 'facebookPath', 'websiteDomain'] as const) {
          const value = derived[key];
          if (value === undefined) $unset[key] = '';
          else $set[key] = value;
        }
      }
      await connection.collection('leads').updateOne({ _id: lead._id }, { $set, ...(Object.keys($unset).length ? { $unset } : {}) });
      if (scoreNeedsWrite && old !== next) await connection.collection('scoreevents').insertOne({
        leadId: String(lead._id), oldScore: old, newScore: next,
        actorType: 'system', actorId: 'system', actorLabel: 'Hệ thống', at: new Date(), createdAt: new Date(), updatedAt: new Date(),
      });
    }
    console.log(JSON.stringify({
      mode: apply ? 'apply' : 'dry-run', applyDerived, total: leads.length, unchanged, wouldChange: changed,
      websiteSocialLinks: {
        instagram: { leads: instagramWebsiteLinks, scoreChanges: instagramWebsiteScoreChanges },
        facebook: { leads: facebookWebsiteLinks, scoreChanges: facebookWebsiteScoreChanges },
      },
      deltaDistribution: Object.fromEntries([...deltas].sort((a, b) => Number(a[0]) - Number(b[0]))),
    }, null, 2));
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
