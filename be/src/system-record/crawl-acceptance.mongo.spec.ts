import mongoose, { Connection, Model } from 'mongoose';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Lead, LeadSchema } from '../leads/schemas/lead.schema';
import { StatusEvent, StatusEventSchema } from '../leads/schemas/status-event.schema';
import { MessageLog, MessageLogSchema } from '../leads/schemas/message-log.schema';
import { CommercialDocumentRecord, CommercialSchema } from '../leads/schemas/commercial.schema';
import { LeadContact, LeadDuplicateLink, MessageTemplate, Setting, SettingSchema, LeadContactSchema, LeadDuplicateLinkSchema, MessageTemplateSchema, CrawlRun, CrawlRunSchema, CrawlDuplicate, CrawlDuplicateSchema } from './schemas';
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

  it('normalizes crawler phoneUnformatted first and falls back from null while retaining the selected raw phone', async () => {
    const leadModel = connection.model(Lead.name, LeadSchema);
    const settingModel = connection.model(Setting.name, SettingSchema);
    const statusModel = connection.model(StatusEvent.name, StatusEventSchema);
    const runModel = connection.model(CrawlRun.name, CrawlRunSchema);
    const duplicateModel = connection.model(CrawlDuplicate.name, CrawlDuplicateSchema);
    connection.model(MessageLog.name, MessageLogSchema);
    connection.model(CommercialDocumentRecord.name, CommercialSchema);
    connection.model(LeadContact.name, LeadContactSchema);
    connection.model(LeadDuplicateLink.name, LeadDuplicateLinkSchema);
    connection.model(MessageTemplate.name, MessageTemplateSchema);
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const leads = new LeadsService(leadModel as Model<Lead>, {} as any, {} as any, {} as any, statusModel as Model<StatusEvent>,
      {} as any, settingModel as Model<Setting>, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any, audit as any);
    const crawls = new SystemRecordService(runModel as Model<CrawlRun>, duplicateModel as Model<CrawlDuplicate>,
      {} as any, settingModel as Model<Setting>, {} as any, leads, audit as any);
    const bot: Actor = { kind: 'bot', id: 'phone-source', keyId: 'phone-source', role: 'lead_finder', scopes: ['crawl:write'], label: 'Crawler' };

    await crawls.createCrawl({ records: [
      { businessName: 'Crawl phone formatted fallback', phone: null, phoneUnformatted: '+1 718 356 5168' },
      { businessName: 'Crawl phone null unformatted', phone: '(718) 356-5168', phoneUnformatted: null, countryCode: 'US' },
      { businessName: 'Crawl phone localized country', phone: '0912 345 678', country: 'Vietnam' },
    ] }, bot);
    const stored = await leadModel.find({ businessName: /^Crawl phone/ }).lean().exec();
    expect(stored).toHaveLength(3);
    expect(Object.fromEntries(stored.map((lead) => [lead.businessName, [lead.phone, lead.phoneE164]]))).toEqual({
      'Crawl phone formatted fallback': ['+1 718 356 5168', '+17183565168'],
      'Crawl phone null unformatted': ['(718) 356-5168', '+17183565168'],
      'Crawl phone localized country': ['0912 345 678', '+84912345678'],
    });
    expect(stored.every((lead) => lead.phoneKeys?.includes(lead.phoneE164!))).toBe(true);
  }, 180_000);

  it('stores the first raw crawl and skips its repeat as a duplicate with matching criteria', async () => {
    const leadModel = connection.model(Lead.name, LeadSchema);
    const settingModel = connection.model(Setting.name, SettingSchema);
    const statusModel = connection.model(StatusEvent.name, StatusEventSchema);
    const runModel = connection.model(CrawlRun.name, CrawlRunSchema);
    const duplicateModel = connection.model(CrawlDuplicate.name, CrawlDuplicateSchema);
    connection.model(MessageLog.name, MessageLogSchema);
    connection.model(CommercialDocumentRecord.name, CommercialSchema);
    connection.model(LeadContact.name, LeadContactSchema);
    connection.model(LeadDuplicateLink.name, LeadDuplicateLinkSchema);
    connection.model(MessageTemplate.name, MessageTemplateSchema);

    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const leads = new LeadsService(
      leadModel as Model<Lead>, {} as any, {} as any, {} as any, statusModel as Model<StatusEvent>,
      {} as any, settingModel as Model<Setting>, {} as any, {} as any, {} as any,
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

  it('merges batches with the same Apify run id and records cost once', async () => {
    const leadModel = connection.model(Lead.name, LeadSchema);
    const settingModel = connection.model(Setting.name, SettingSchema);
    const statusModel = connection.model(StatusEvent.name, StatusEventSchema);
    const runModel = connection.model(CrawlRun.name, CrawlRunSchema);
    const duplicateModel = connection.model(CrawlDuplicate.name, CrawlDuplicateSchema);
    connection.model(MessageLog.name, MessageLogSchema);
    connection.model(CommercialDocumentRecord.name, CommercialSchema);
    connection.model(LeadContact.name, LeadContactSchema);
    connection.model(LeadDuplicateLink.name, LeadDuplicateLinkSchema);
    connection.model(MessageTemplate.name, MessageTemplateSchema);
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const leads = new LeadsService(leadModel as Model<Lead>, {} as any, {} as any, {} as any,
      statusModel as Model<StatusEvent>, {} as any, settingModel as Model<Setting>, {} as any, {} as any, {} as any,
      {} as any, {} as any, {} as any, audit as any);
    const crawls = new SystemRecordService(runModel as Model<CrawlRun>, duplicateModel as Model<CrawlDuplicate>,
      {} as any, settingModel as Model<Setting>, {} as any, leads, audit as any);
    const bot: Actor = { kind: 'bot', id: 'key-run-merge', keyId: 'key-run-merge', role: 'lead_finder', scopes: ['crawl:write'], label: 'Crawler' };

    const first = await crawls.createCrawl({ runId: 'apify-run-merge-1', cost: 0.42, records: [{ businessName: 'SE11 First Batch Salon' }] }, bot);
    const second = await crawls.createCrawl({ runId: 'apify-run-merge-1', cost: 1.25, records: [{ businessName: 'SE11 Second Batch Salon' }] }, bot);
    const storedRuns = await runModel.find({ runId: 'apify-run-merge-1' }).lean().exec();

    expect(first.id).toBe(second.id);
    expect(storedRuns).toHaveLength(1);
    expect(storedRuns[0]).toMatchObject({ received: 2, added: 2, duplicates: 0, errorCount: 0, cost: 0.42 });
    expect(storedRuns[0].rawFile).toEqual([
      { businessName: 'SE11 First Batch Salon' },
      { businessName: 'SE11 Second Batch Salon' },
    ]);
    const runIdIndex = (await runModel.collection.indexes()).find((index) => index.key.runId === 1);
    expect(runIdIndex?.unique).not.toBe(true);

    await Promise.all([
      crawls.createCrawl({ runId: 'apify-concurrent-merge', records: [{ businessName: 'SE11 Concurrent Batch A' }] }, bot),
      crawls.createCrawl({ runId: 'apify-concurrent-merge', records: [{ businessName: 'SE11 Concurrent Batch B' }] }, bot),
    ]);
    const concurrentRuns = await runModel.find({ runId: 'apify-concurrent-merge' }).lean().exec();
    expect(concurrentRuns).toHaveLength(1);
    expect(concurrentRuns[0]).toMatchObject({ received: 2, added: 2 });
  }, 180_000);

  it('maps original sheet headers, calling codes, Maps place ids, robust row errors, and suspected name-city matches', async () => {
    const leadModel = connection.model(Lead.name, LeadSchema);
    const settingModel = connection.model(Setting.name, SettingSchema);
    const statusModel = connection.model(StatusEvent.name, StatusEventSchema);
    const runModel = connection.model(CrawlRun.name, CrawlRunSchema);
    const duplicateModel = connection.model(CrawlDuplicate.name, CrawlDuplicateSchema);
    connection.model(MessageLog.name, MessageLogSchema);
    connection.model(CommercialDocumentRecord.name, CommercialSchema);
    connection.model(LeadContact.name, LeadContactSchema);
    connection.model(LeadDuplicateLink.name, LeadDuplicateLinkSchema);
    connection.model(MessageTemplate.name, MessageTemplateSchema);
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const leads = new LeadsService(leadModel as Model<Lead>, {} as any, {} as any, {} as any,
      statusModel as Model<StatusEvent>, {} as any, settingModel as Model<Setting>, {} as any, {} as any,
      {} as any, {} as any, {} as any, {} as any, audit as any);
    const crawls = new SystemRecordService(runModel as Model<CrawlRun>, duplicateModel as Model<CrawlDuplicate>,
      {} as any, settingModel as Model<Setting>, {} as any, leads, audit as any);
    const bot: Actor = { kind: 'bot', id: 'key-se11', role: 'lead_finder', scopes: ['crawl:write'], label: 'Crawler' };
    const originalFixture = JSON.parse(readFileSync(join(__dirname, 'fixtures/crawl-original-columns.json'), 'utf8')) as Record<string, unknown>[];
    const camelFixture = JSON.parse(readFileSync(join(__dirname, 'fixtures/crawl-camel-placeid.json'), 'utf8')) as Record<string, unknown>[];
    const originalColumns = { ...originalFixture[0], Title: 'SE11 Original Columns', 'Country Code': null, 'url map': 'https://www.google.com/maps/search/?query=salon&query_place_id=ChIJSE11OriginalAcceptance00001' };
    const mapped = await crawls.createCrawl({ records: [originalColumns] }, bot);
    expect(mapped.results).toEqual([expect.objectContaining({ row: 0, status: 'added', leadId: expect.any(String) })]);
    expect(await leadModel.findOne({ businessName: 'SE11 Original Columns' }).lean().exec()).toMatchObject({
      phone: "(415) 555-0171'", phoneE164: '+14155550171', countryCode: 'US', city: 'Testville',
      placeId: 'ChIJSE11OriginalAcceptance00001',
    });
    const noCountryCode = await crawls.createCrawl({ records: [{ businessName: 'SE11 Inferred City', callingCode: 1, address: 'Testville, California, US' }] }, bot);
    expect(noCountryCode).toMatchObject({ added: 1, addedClean: 1 });
    expect(await leadModel.findOne({ businessName: 'SE11 Inferred City' }).lean().exec()).toMatchObject({
      city: 'Testville', state: 'California', country: 'US', countryCode: 'US', callingCode: '1',
    });
    await crawls.createCrawl({ records: [{ businessName: 'SE11 Two Part With Calling Code', callingCode: 1, address: 'New York, New York' }] }, bot);
    expect(await leadModel.findOne({ businessName: 'SE11 Two Part With Calling Code' }).lean().exec()).toMatchObject({
      city: 'New York', state: 'New York', country: 'US', countryCode: 'US', callingCode: '1',
    });
    await crawls.createCrawl({ records: [{ businessName: 'SE11 Two Part No Calling Code', address: 'New York, New York' }] }, bot);
    const twoPartNoCallingCode = await leadModel.findOne({ businessName: 'SE11 Two Part No Calling Code' }).lean().exec();
    expect(twoPartNoCallingCode).toMatchObject({ city: 'New York', state: 'New York' });
    expect(twoPartNoCallingCode?.country).toBeUndefined();
    expect(twoPartNoCallingCode?.countryCode).toBeUndefined();
    const camelColumns: Record<string, unknown> = { ...camelFixture[0], title: 'SE11 Camel Columns' };
    delete camelColumns.placeId;
    const camelResult = await crawls.createCrawl({ records: [camelColumns] }, bot);
    expect(camelResult.results[0]).toMatchObject({ row: 0, status: 'added' });
    expect(await leadModel.findOne({ businessName: 'SE11 Camel Columns' }).lean().exec()).toMatchObject({ placeId: 'ChIJTESTUSA0000000000000000001' });

    await expect(crawls.createCrawl({ records: [] }, bot)).rejects.toThrow('Không có bản ghi nào để nhập');
    const broken = await crawls.createCrawl({ records: [null, 1, 'rác', []] as unknown as Record<string, unknown>[] }, bot);
    expect(broken).toMatchObject({ received: 4, added: 0, errors: 4 });
    expect(broken.results.every((item: any) => item.status === 'error' && item.reason)).toBe(true);

    const unidentifiable = { businessName: 'SE11 Suspected Salon', city: 'Fixture City' };
    await crawls.createCrawl({ records: [unidentifiable] }, bot);
    const suspected = await crawls.createCrawl({ records: [unidentifiable] }, bot);
    expect(suspected).toMatchObject({ added: 1, addedClean: 0, suspected: 1, results: [expect.objectContaining({ status: 'suspected_duplicate', criteria: ['name', 'city'] })] });
    expect(await leadModel.findById((suspected.results[0] as any).leadId).lean().exec()).toMatchObject({ suspectedDuplicate: true, suspectedDuplicateCriteria: ['name', 'city'] });

    const identifierPresent = await crawls.createCrawl({ records: [
      { businessName: 'SE11 Branch Salon', city: 'Fixture City', phone: '+12125550181', countryCode: 'US' },
      { businessName: 'SE11 Branch Salon', city: 'Fixture City', phone: '+12125550182', countryCode: 'US' },
    ] }, bot);
    expect(identifierPresent.results.map((row: any) => row.status)).toEqual(['added', 'added']);
    expect((await leadModel.find({ businessName: 'SE11 Branch Salon' }).lean().exec()).every((lead) => !lead.suspectedDuplicate)).toBe(true);
    const domainPresent = await crawls.createCrawl({ records: [
      { businessName: 'SE11 Domain Salon', city: 'Fixture City', domain: 'first-fixture.example' },
      { businessName: 'SE11 Domain Salon', city: 'Fixture City', domain: 'second-fixture.example' },
    ] }, bot);
    expect(domainPresent.results.map((row: any) => row.status)).toEqual(['added', 'added']);
    expect((await leadModel.find({ businessName: 'SE11 Domain Salon' }).lean().exec()).every((lead) => !lead.suspectedDuplicate)).toBe(true);
  }, 180_000);
});
