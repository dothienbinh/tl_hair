import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { backfillPhoneE164 } from './backfill-phone-e164';

describe('phone E.164 backfill MongoDB behavior', () => {
  let memory: MongoMemoryServer;
  let uri: string;
  let connection: mongoose.Connection;

  beforeAll(async () => {
    memory = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
    uri = memory.getUri('tl-hair-phone-backfill');
    connection = await mongoose.createConnection(uri).asPromise();
  }, 180_000);

  afterAll(async () => {
    await connection.close();
    await memory.stop();
  });

  it('keeps dry runs read-only, applies the plan, rebuilds duplicate links, and is idempotent', async () => {
    const leads = connection.collection('leads');
    const links = connection.collection('leadduplicatelinks');
    await leads.deleteMany({});
    await links.deleteMany({});
    await leads.insertMany([
      { businessName: 'Fresno Salon', phone: '(559) 431-7394', country: 'United States', score: 0, potentialScore: 0 },
      { businessName: 'Fresno Salon', phone: '(559) 431-7394', country: 'United States', score: 0, potentialScore: 0 },
      { businessName: 'Unknown Salon', phone: '0901234567', score: 0, potentialScore: 0 },
    ]);

    const dryRun = await backfillPhoneE164(uri, false);
    expect(dryRun).toMatchObject({ applied: false, scanned: 3, withRawPhoneNoE164: 3, normalized: 2, needsReview: 1 });
    expect(await leads.countDocuments({ phoneE164: { $exists: true } })).toBe(0);
    expect(await links.countDocuments({})).toBe(0);

    const applied = await backfillPhoneE164(uri, true);
    expect(applied).toMatchObject({ applied: true, normalized: 2, needsReview: 1, duplicateLinksAdded: 1 });
    expect(await leads.countDocuments({ phoneE164: '+15594317394', phoneNeedsReview: false })).toBe(2);
    expect(await leads.countDocuments({ businessName: 'Unknown Salon', phoneNeedsReview: true, phoneE164: { $exists: false } })).toBe(1);
    expect(await links.countDocuments({})).toBe(1);

    const before = await leads.find({}).sort({ businessName: 1 }).toArray();
    const secondRun = await backfillPhoneE164(uri, true);
    const after = await leads.find({}).sort({ businessName: 1 }).toArray();
    expect(secondRun.duplicateLinksAdded).toBe(0);
    expect(secondRun.scoreChanged).toBe(0);
    expect(after).toEqual(before);
  }, 180_000);
});
