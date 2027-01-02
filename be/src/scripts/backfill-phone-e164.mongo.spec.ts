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
      { businessName: 'Empty Salon', phone: '   ', score: 0, potentialScore: 0 },
    ]);

    const dryRun = await backfillPhoneE164(uri, false);
    expect(dryRun).toMatchObject({ applied: false, scanned: 4, totalLeadsScanned: 4, withRawPhoneNoE164: 3, normalized: 2, needsReview: 1, couldNotResolve: { no_country: 1, invalid_number: 0, empty: 1 } });
    expect(await leads.countDocuments({ phoneE164: { $exists: true } })).toBe(0);
    expect(await links.countDocuments({})).toBe(0);

    const applied = await backfillPhoneE164(uri, true);
    expect(applied).toMatchObject({ applied: true, normalized: 2, updated: 2, needsReview: 1, duplicateLinksAdded: 1 });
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

  it('corrects stale E.164 values and skips a phone-key collision if a unique index is present', async () => {
    const leads = connection.collection('leads');
    const links = connection.collection('leadduplicatelinks');
    await leads.deleteMany({});
    await links.deleteMany({});
    await leads.dropIndexes();
    await leads.createIndex({ phoneKeys: 1 }, { unique: true, name: 'unique_phone_keys_probe' });
    await leads.insertOne({ _id: new mongoose.Types.ObjectId(), businessName: 'Wrong old format', phone: '020 7946 0958', countryCode: 'GB', phoneE164: '+12079460958', phoneKeys: ['+12079460958'] });
    const repairedResult = await backfillPhoneE164(uri, true);
    expect(repairedResult.uniqueConflicts).toEqual([]);
    expect(await leads.countDocuments({ phoneE164: '+442079460958' })).toBe(1);
    await leads.insertOne({ _id: new mongoose.Types.ObjectId(), businessName: 'Would collide', phone: '020 7946 0958', countryCode: 'GB' });
    const result = await backfillPhoneE164(uri, true);
    expect(result.uniqueConflicts).toHaveLength(1);
    expect(await leads.countDocuments({ phoneE164: '+442079460958' })).toBe(1);
    expect(await leads.countDocuments({ businessName: 'Would collide', phoneE164: { $exists: false } })).toBe(1);
    const repaired = await leads.findOne({ businessName: 'Wrong old format' });
    expect(repaired).toMatchObject({ phone: '020 7946 0958', phoneE164: '+442079460958' });
  }, 180_000);
});
