import mongoose, { Connection, Model } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Lead, LeadSchema } from '../leads/schemas/lead.schema';
import { MessageLog, MessageLogSchema } from '../leads/schemas/message-log.schema';
import { ReportsService } from './reports.service';

describe('not-messaged wait counts', () => {
  let memory: MongoMemoryServer;
  let connection: Connection;
  let leads: Model<Lead>;
  let messages: Model<MessageLog>;

  beforeAll(async () => {
    memory = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
    connection = await mongoose.createConnection(memory.getUri('tl-hair-wait-stats')).asPromise();
    leads = connection.model<Lead>(Lead.name, LeadSchema);
    messages = connection.model<MessageLog>(MessageLog.name, MessageLogSchema);
  }, 180_000);

  afterAll(async () => {
    await connection.close();
    await memory.stop();
  });

  it('counts the 6/7/30/31 calendar-day boundaries and excludes outbound, DNC, and duplicates', async () => {
    const now = new Date();
    const created = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    const six = await leads.create({ businessName: 'Private salon 6', status: 'new', createdAt: created(6) });
    const seven = await leads.create({ businessName: 'Private salon 7', status: 'new', createdAt: created(7) });
    await leads.create({ businessName: 'Private salon 30', status: 'new', createdAt: created(30) });
    await leads.create({ businessName: 'Private salon 31', status: 'new', createdAt: created(31) });
    await leads.create({ businessName: 'DNC', status: 'new', doNotContact: true, createdAt: created(6) });
    await leads.create({ businessName: 'Duplicate', status: 'new', hiddenAsDuplicate: true, createdAt: created(6) });
    await leads.create({ businessName: 'Suspected duplicate', status: 'new', suspectedDuplicate: true, createdAt: created(6) });
    await messages.create({ leadId: String(six._id), direction: 'inbound', channel: 'instagram', occurredAt: now, actorType: 'bot', actorId: 'test' });
    await messages.create({ leadId: String(seven._id), direction: 'outbound', channel: 'instagram', occurredAt: now, actorType: 'bot', actorId: 'test' });

    const service = Object.create(ReportsService.prototype) as ReportsService;
    Object.assign(service, { leads, messages });
    const result = await (service as any).notMessagedWaitCounts();

    expect(result).toEqual({ lt7: 1, d7to30: 1, gt30: 1, total: 3 });
    expect(JSON.stringify(result)).not.toMatch(/Private salon|DNC|Duplicate|phone|email|instagram/);
  }, 60_000);
});
