import mongoose, { Connection } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { inspectIdentity, matchFilter, matchedFields, relatedFields } from '../identity/dedupe';
import { migrateLeadDocuments, syncAllIndexes } from '../migrations/system-of-record.migration';
import { Lead, LeadSchema } from './schemas/lead.schema';

const MONGO_VERSION = '7.0.14';

describe('MongoDB 7 lead indexes', () => {
  let memory: MongoMemoryServer;
  let connection: Connection;

  beforeAll(async () => {
    memory = await MongoMemoryServer.create({ binary: { version: MONGO_VERSION } });
    connection = await mongoose.createConnection(memory.getUri('tl-hair')).asPromise();
    connection.model(Lead.name, LeadSchema);
  }, 180_000);

  afterAll(async () => {
    await connection.close();
    await memory.stop();
  });

  it('is MongoDB 7 and rejects a partial filter that uses $exists: false', async () => {
    const info = await connection.db!.command({ buildInfo: 1 });
    expect(String(info.version).startsWith('7.0.')).toBe(true);
    await expect(connection.collection('partial_probe').createIndex(
      { phoneKeys: 1 },
      { name: 'rejected_exists_false', unique: true, partialFilterExpression: { placeId: { $exists: false } } },
    )).rejects.toThrow(/\$not|Expression not supported/);
  });

  it('syncs the lead indexes and dedupes chain branches by place id', async () => {
    const leads = connection.model(Lead.name);
    await leads.syncIndexes();
    const indexes = await leads.collection.indexes();
    const phone = indexes.find((index) => index.name === 'uniq_phone_keys');
    const website = indexes.find((index) => index.name === 'uniq_website_domain');
    expect(phone?.partialFilterExpression).toEqual({ 'phoneKeys.0': { $exists: true }, hasPlaceId: false });
    expect(website?.partialFilterExpression).toEqual({ websiteDomain: { $type: 'string' }, hasPlaceId: false });
    expect(JSON.stringify(indexes)).not.toContain('"$exists":false');

    await leads.create({ businessName: 'Deep Roots 360', placeId: 'ChIJbranchA', hasPlaceId: true, phoneKeys: ['+15125058525'], phoneE164: '+15125058525', websiteDomain: 'deeprootsatxsalon.com', domain: 'deeprootsatxsalon.com', dedupeKeys: [] });
    await leads.create({ businessName: 'Deep Roots Bee Cave', placeId: 'ChIJbranchB', hasPlaceId: true, phoneKeys: ['+15125058525'], phoneE164: '+15125058525', websiteDomain: 'deeprootsatxsalon.com', domain: 'deeprootsatxsalon.com', dedupeKeys: [] });

    const incoming = inspectIdentity({
      phone: '+15125058525',
      website: 'https://deeprootsatxsalon.com',
      placeId: 'ChIJbranchC',
    });
    const hits = await leads.find({ $or: matchFilter(incoming) }).exec();
    expect(hits).toHaveLength(2);
    expect(hits.filter((lead) => matchedFields(lead, incoming).length > 0)).toEqual([]);
    expect(hits.every((lead) => relatedFields(lead, incoming).includes('phone'))).toBe(true);
    expect(hits.every((lead) => relatedFields(lead, incoming).includes('website'))).toBe(true);

    await leads.create({ businessName: 'Independent', phoneKeys: ['+84901111111'], dedupeKeys: [] });
    await expect(leads.create({ businessName: 'Independent copy', phoneKeys: ['+84901111111'], dedupeKeys: [] })).rejects.toMatchObject({ code: 11000 });
    await leads.create({ businessName: 'Site', websiteDomain: 'example.com', dedupeKeys: [] });
    await expect(leads.create({ businessName: 'Site copy', websiteDomain: 'example.com', dedupeKeys: [] })).rejects.toMatchObject({ code: 11000 });
    await expect(leads.create({
      businessName: 'Same handle',
      placeId: 'ChIJhandleA',
      hasPlaceId: true,
      instagramHandle: 'bswbayarea',
      dedupeKeys: [],
    })).resolves.toBeTruthy();
    await expect(leads.create({
      businessName: 'Same handle again',
      placeId: 'ChIJhandleB',
      hasPlaceId: true,
      instagramHandle: 'bswbayarea',
      dedupeKeys: [],
    })).rejects.toMatchObject({ code: 11000 });
    await expect(leads.create({ businessName: 'Same place', placeId: 'ChIJbranchA', hasPlaceId: true, dedupeKeys: [] })).rejects.toMatchObject({ code: 11000 });
  });

  it('backfills hasPlaceId before creating indexes and does nothing on a second run', async () => {
    await connection.collection('leads').drop().catch(() => undefined);
    await connection.collection('leads').insertMany([
      {
        businessName: 'Legacy kept',
        status: 'drafted',
        phone: '0901234567',
        website: 'https://www.example.com/catalog',
        source: 'manual',
        createdAt: new Date('2020-01-01'),
      },
      {
        businessName: 'Legacy copy',
        status: 'new',
        phone: '+84 90 123 4567',
        source: 'manual',
        createdAt: new Date('2020-01-02'),
      },
      {
        businessName: 'Already normalized',
        status: 'qualified',
        phone: '0912345678',
        phoneE164: '+84912345678',
        phoneKeys: ['+84912345678'],
        dedupeKeys: ['phone:+84912345678'],
        dedupeConflict: false,
        source: 'manual',
        createdAt: new Date('2021-01-01'),
      },
      {
        businessName: 'Sally A',
        status: 'new',
        placeId: 'ChIJsallyA',
        phone: '+15125550100',
        website: 'https://stores.sallybeauty.com/tx/austin/a.html',
        source: 'manual',
        createdAt: new Date('2024-01-01'),
      },
      {
        businessName: 'Sally B',
        status: 'new',
        placeId: 'ChIJsallyB',
        phone: '+15125550100',
        website: 'https://stores.sallybeauty.com/tx/dallas/b.html',
        source: 'manual',
        createdAt: new Date('2024-01-02'),
      },
    ]);

    const first = await migrateLeadDocuments(connection);
    expect(first.scanned).toBe(5);
    expect(first.updated).toBe(5);
    const stored = await connection.collection('leads').find({}).toArray();
    const byName = new Map(stored.map((doc) => [doc.businessName, doc]));
    expect(byName.get('Legacy kept')?.hasPlaceId).toBe(false);
    expect(byName.get('Legacy kept')?.phoneE164).toBe('+84901234567');
    expect(byName.get('Legacy kept')?.status).toBe('qualified');
    expect(byName.get('Legacy copy')?.hasPlaceId).toBe(false);
    expect(byName.get('Legacy copy')?.phoneE164).toBeUndefined();
    expect(byName.get('Legacy copy')?.dedupeConflict).toBe(true);
    expect(byName.get('Already normalized')?.hasPlaceId).toBe(false);
    expect(byName.get('Already normalized')?.phoneE164).toBe('+84912345678');
    expect(byName.get('Sally A')?.hasPlaceId).toBe(true);
    expect(byName.get('Sally B')?.hasPlaceId).toBe(true);
    expect(byName.get('Sally B')?.phoneE164).toBe('+15125550100');
    expect(byName.get('Sally A')?.websiteDomain).not.toBe(byName.get('Sally B')?.websiteDomain);

    const second = await migrateLeadDocuments(connection);
    expect(second.scanned).toBe(5);
    expect(second.updated).toBe(0);

    await expect(syncAllIndexes(connection)).resolves.toBeUndefined();
    const LeadModel = connection.model(Lead.name);
    await expect(LeadModel.create({
      businessName: 'Third copy',
      hasPlaceId: false,
      phoneKeys: ['+84901234567'],
      dedupeKeys: [],
    })).rejects.toMatchObject({ code: 11000 });
    await expect(LeadModel.create({
      businessName: 'Sally C',
      placeId: 'ChIJsallyC',
      hasPlaceId: true,
      phoneKeys: ['+15125550100'],
      websiteDomain: 'stores.sallybeauty.com/tx/houston/c.html',
      dedupeKeys: [],
    })).resolves.toBeTruthy();
  });
});
