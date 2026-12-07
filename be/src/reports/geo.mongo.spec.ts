import mongoose, { Connection, Model } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Lead, LeadSchema } from '../leads/schemas/lead.schema';
import { ReportsService } from './reports.service';

describe('geo report aggregation', () => {
  let memory: MongoMemoryServer;
  let connection: Connection;
  let leads: Model<Lead>;

  beforeAll(async () => {
    memory = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
    connection = await mongoose.createConnection(memory.getUri('tl-hair-geo-report')).asPromise();
    leads = connection.model<Lead>(Lead.name, LeadSchema);
  }, 180_000);

  afterAll(async () => {
    await connection.close();
    await memory.stop();
  });

  it('normalizes country aliases, groups cities, counts unknowns, and excludes duplicates', async () => {
    await leads.create([
      { businessName: 'US code', country: 'US', countryCode: 'US', city: 'New York', createdAt: new Date('2026-12-03') },
      { businessName: 'US name', country: 'United States', countryCode: 'US', city: ' new york ', createdAt: new Date('2026-12-04') },
      { businessName: 'Unknown place', createdAt: new Date('2026-12-05') },
      { businessName: 'Hidden duplicate', country: 'US', city: 'New York', hiddenAsDuplicate: true, createdAt: new Date('2026-12-05') },
      { businessName: 'Suspected duplicate', country: 'US', city: 'New York', suspectedDuplicate: true, createdAt: new Date('2026-12-05') },
      { businessName: 'Out of range', country: 'Canada', city: 'Toronto', createdAt: new Date('2026-11-30') },
    ]);
    const service = Object.create(ReportsService.prototype) as ReportsService;
    Object.assign(service, { leads });

    const result = await service.geo('2026-12-01', '2026-12-31');

    expect(result.byCountry).toEqual(expect.arrayContaining([
      { country: 'US', countryCode: 'US', count: 2 },
      { country: 'Chưa rõ', countryCode: undefined, count: 1 },
    ]));
    expect(result.byCity).toEqual(expect.arrayContaining([
      { city: 'New York', country: 'US', countryCode: 'US', count: 2 },
      { city: 'Chưa rõ', country: 'Chưa rõ', countryCode: undefined, count: 1 },
    ]));
    expect(result.byCountry).toHaveLength(2);
    expect(result.byCity).toHaveLength(2);
  }, 60_000);
});
