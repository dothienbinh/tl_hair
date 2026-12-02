import mongoose, { Connection, Model } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Lead, LeadSchema } from '../leads/schemas/lead.schema';
import { StatusEvent, StatusEventSchema } from '../leads/schemas/status-event.schema';
import { MessageLog, MessageLogSchema } from '../leads/schemas/message-log.schema';
import { CommercialDocumentRecord, CommercialSchema } from '../leads/schemas/commercial.schema';
import { FollowUp, LeadContact, LeadDuplicateLink, MessageTemplate, Setting, SettingSchema, FollowUpSchema, LeadContactSchema, LeadDuplicateLinkSchema, MessageTemplateSchema, CrawlRun, CrawlRunSchema, CrawlDuplicate, CrawlDuplicateSchema } from './schemas';
import { LeadsService } from '../leads/leads.service';
import { SystemRecordService } from './system-record.service';
import type { Actor } from '../auth/roles';

const MONGO_VERSION = '7.0.14';

describe('crawl acceptance', () => {
  let memory: MongoMemoryServer;
  let connection: Connection;

  beforeAll(async () => {
    memory = await MongoMemoryServer.create({ binary: { version: MONGO_VERSION } });
    connection = await mongoose.createConnection(memory.getUri('tl-hair-crawl-acceptance')).asPromise();
  }, 180_000);

  afterAll(async () => {
    await connection.close();
    await memory.stop();
  });

  it('stores the first raw crawl and skips its repeat as a duplicate with matching criteria', async () => {
    const leadModel = connection.model(Lead.name, LeadSchema);
    const settingModel = connection.model(Setting.name, SettingSchema);
    const statusModel = connection.model(StatusEvent.name, StatusEventSchema);
    const runModel = connection.model(CrawlRun.name, CrawlRunSchema);
    const duplicateModel = connection.model(CrawlDuplicate.name, CrawlDuplicateSchema);
    connection.model(MessageLog.name, MessageLogSchema);
    connection.model(CommercialDocumentRecord.name, CommercialSchema);
    connection.model(FollowUp.name, FollowUpSchema);
    connection.model(LeadContact.name, LeadContactSchema);
    connection.model(LeadDuplicateLink.name, LeadDuplicateLinkSchema);
    connection.model(MessageTemplate.name, MessageTemplateSchema);

    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const leads = new LeadsService(
      leadModel as Model<Lead>, {} as any, {} as any, {} as any, statusModel as Model<StatusEvent>,
      {} as any, settingModel as Model<Setting>, {} as any, {} as any, {} as any, {} as any,
      {} as any, {} as any, {} as any, audit as any,
    );
    const crawls = new SystemRecordService(runModel as Model<CrawlRun>, duplicateModel as Model<CrawlDuplicate>,
      {} as any, settingModel as Model<Setting>, {} as any, leads, audit as any);
    const bot: Actor = { kind: 'bot', id: 'key-1', keyId: 'key-1', role: 'lead_finder', scopes: ['crawl:write'], label: 'Crawler' };
    const raw = [{ businessName: 'SÁLON Tóc', phone: '+15125550100', customerType: 'salon', totalScore: 4.7, reviewsCount: 128 }];

    const first = await crawls.createCrawl({ records: raw, criteria: {}, rawFile: raw }, bot);
    const second = await crawls.createCrawl({ records: raw, criteria: {}, rawFile: raw }, bot);

    expect(first).toMatchObject({ received: 1, added: 1, duplicates: 0, errors: 0 });
    expect(second).toMatchObject({ received: 1, added: 0, duplicates: 1, errors: 0 });
    const skipped = await duplicateModel.findOne({ crawlRunId: second.id }).lean().exec();
    expect(skipped).toMatchObject({ matchedOn: ['name', 'phone'], sameBatch: false });
    const storedRun = await runModel.findById(first.id).lean().exec();
    expect(storedRun?.rawFile).toEqual(raw);
    const storedLead = await leadModel.findOne({ businessName: 'SÁLON Tóc' }).lean().exec();
    expect(storedLead).toMatchObject({ rating: 4.7, reviewsCount: 128 });

    const badPhoneRun = await crawls.createCrawl({ records: [{ businessName: 'Needs review salon', phone: 'not a number' }] }, bot);
    expect(badPhoneRun).toMatchObject({ received: 1, added: 1, errors: 0 });
    const flagged = await leadModel.findOne({ businessName: 'Needs review salon' }).lean().exec();
    expect(flagged).toMatchObject({ phone: 'not a number', phoneNeedsReview: true });
    expect(flagged?.phoneE164).toBeUndefined();
    expect(flagged?.phoneKeys ?? []).toEqual([]);
  }, 180_000);
});
