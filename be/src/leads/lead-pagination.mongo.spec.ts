import mongoose, { Connection, Model } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Actor } from '../auth/roles';
import { LeadContact, LeadContactSchema, LeadDuplicateLink, LeadDuplicateLinkSchema, MessageTemplate, MessageTemplateSchema } from '../system-record/schemas';
import { MessageLog, MessageLogSchema } from './schemas/message-log.schema';
import { LeadsService } from './leads.service';
import { Lead, LeadSchema } from './schemas/lead.schema';

const MONGO_VERSION = '7.0.14';

describe('lead pagination stability', () => {
  let memory: MongoMemoryServer;
  let connection: Connection;

  beforeAll(async () => {
    memory = await MongoMemoryServer.create({ binary: { version: MONGO_VERSION } });
    connection = await mongoose.createConnection(memory.getUri('tl-hair-lead-pages')).asPromise();
  }, 180_000);

  afterAll(async () => {
    await connection.close();
    await memory.stop();
  }, 180_000);

  it.each([100, 37])('returns disjoint missing-contact pages covering total with limit %i', async (limit) => {
    const leadModel = connection.model(Lead.name, LeadSchema);
    const contactModel = connection.model(LeadContact.name, LeadContactSchema);
    const linksModel = connection.model(LeadDuplicateLink.name, LeadDuplicateLinkSchema);
    await leadModel.deleteMany({});
    const timestamp = new Date('2026-11-01T00:00:00.000Z');
    await connection.collection('leads').insertMany(Array.from({ length: 143 }, (_, index) => ({
      businessName: `Page salon ${index}`, status: 'new', createdAt: timestamp, updatedAt: timestamp,
    })));
    const service = new LeadsService(
      leadModel as Model<Lead>, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any,
      contactModel as Model<LeadContact>, linksModel as Model<LeadDuplicateLink>, {} as any,
      {} as any, {} as any, {} as any, { record: jest.fn() } as any,
    );
    const actor: Actor = { kind: 'user', id: 'admin', role: 'admin', scopes: [], label: 'Admin' };
    const pages = [];
    for (let page = 1; page <= Math.ceil(143 / limit); page += 1) {
      pages.push(await service.findMissingPage(actor, ['ig'], { page, limit }));
    }
    const ids = pages.flatMap((page) => page.items.map((item) => String(item._id)));
    expect(pages[0].total).toBe(143);
    expect(ids).toHaveLength(143);
    expect(new Set(ids).size).toBe(143);
  });

  it.each([100, 37])('keeps the GET /leads missing filter stable with limit %i', async (limit) => {
    const leadModel = connection.model(Lead.name, LeadSchema);
    const contactModel = connection.model(LeadContact.name, LeadContactSchema);
    const linksModel = connection.model(LeadDuplicateLink.name, LeadDuplicateLinkSchema);
    const messageModel = connection.model(MessageLog.name, MessageLogSchema);
    const templateModel = connection.model(MessageTemplate.name, MessageTemplateSchema);
    await leadModel.deleteMany({});
    const timestamp = new Date('2026-11-01T00:00:00.000Z');
    await connection.collection('leads').insertMany(Array.from({ length: 143 }, () => ({
      businessName: 'Same name', status: 'new', createdAt: timestamp, updatedAt: timestamp,
    })));
    const service = new LeadsService(
      leadModel as Model<Lead>, {} as any, {} as any, messageModel as Model<MessageLog>, {} as any, {} as any, {} as any,
      contactModel as Model<LeadContact>, linksModel as Model<LeadDuplicateLink>, templateModel as Model<MessageTemplate>,
      {} as any, {} as any, {} as any, { record: jest.fn() } as any,
    );
    (service as any).currentQueue = async () => ({ leads: [] });
    const actor: Actor = { kind: 'user', id: 'admin', role: 'admin', scopes: [], label: 'Admin' };
    const pages = [];
    for (let page = 1; page <= Math.ceil(143 / limit); page += 1) {
      pages.push(await service.findAll({ missing: 'ig', sort: 'score_desc', page, limit }, actor));
    }
    const ids = pages.flatMap((page) => page.map((item: any) => String(item._id)));
    expect(await leadModel.countDocuments({ instagramUrl: { $exists: false }, instagramHandle: { $exists: false } })).toBe(143);
    expect(ids).toHaveLength(143);
    expect(new Set(ids).size).toBe(143);
  });
});
