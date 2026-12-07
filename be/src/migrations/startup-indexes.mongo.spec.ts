import mongoose, { Connection, Model, Schema } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
const productionIndexes = require('./prod-indexes.fixture.json') as Record<string, Array<Record<string, any>>>;
import { createStartupIndexes } from './startup-indexes';
import { ApiKey, ApiKeySchema } from '../auth/schemas/api-key.schema';
import { LoginAttempt, LoginAttemptSchema } from '../auth/schemas/login-attempt.schema';
import { Session, SessionSchema } from '../auth/schemas/session.schema';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { AuditLog, AuditLogSchema } from '../audit/schemas/audit-log.schema';
import { MediaDelivery, MediaDeliverySchema } from '../assets/schemas/media-delivery.schema';
import { MediaFlag, MediaFlagSchema } from '../assets/schemas/media-flag.schema';
import { ImportRawChunk, ImportRawChunkSchema } from '../imports/schemas/import-raw-chunk.schema';
import { ImportRow, ImportRowSchema } from '../imports/schemas/import-row.schema';
import { ImportRun, ImportRunSchema } from '../imports/schemas/import-run.schema';
import { CommercialDocumentRecord, CommercialSchema } from '../leads/schemas/commercial.schema';
import { CrawlHistory, CrawlHistorySchema } from '../leads/schemas/crawl-history.schema';
import { CrawlSettings, CrawlSettingsSchema } from '../leads/schemas/crawl-settings.schema';
import { Lead, LeadSchema } from '../leads/schemas/lead.schema';
import { MessageLog, MessageLogSchema } from '../leads/schemas/message-log.schema';
import { ScoreEvent, ScoreEventSchema } from '../leads/schemas/score-event.schema';
import { StatusEvent, StatusEventSchema } from '../leads/schemas/status-event.schema';
import { TrendSample, TrendSampleSchema } from '../trend/schemas/trend-sample.schema';
import { CrawlDuplicate, CrawlDuplicateSchema, CrawlRun, CrawlRunSchema, LeadContact, LeadContactSchema, LeadDuplicateLink, LeadDuplicateLinkSchema, MessageTemplate, MessageTemplateSchema, Setting, SettingSchema, SystemNote, SystemNoteSchema } from '../system-record/schemas';
import { MusicTrack, MusicTrackSchema } from '../music/schemas/music-track.schema';
import { PostAutomationSettings, PostAutomationSettingsSchema } from '../posts/schemas/post-automation-settings.schema';
import { PostItem, PostItemSchema } from '../posts/schemas/post-item.schema';
import { ReelRender, ReelRenderSchema } from '../reels/schemas/reel-render.schema';

const MONGO_VERSION = '7.0.14';
const schemas: Array<[string, Schema]> = [
  [ApiKey.name, ApiKeySchema], [LoginAttempt.name, LoginAttemptSchema], [Session.name, SessionSchema], [User.name, UserSchema],
  [AuditLog.name, AuditLogSchema], [MediaDelivery.name, MediaDeliverySchema], [MediaFlag.name, MediaFlagSchema],
  [ImportRawChunk.name, ImportRawChunkSchema], [ImportRow.name, ImportRowSchema], [ImportRun.name, ImportRunSchema],
  [CommercialDocumentRecord.name, CommercialSchema], [CrawlHistory.name, CrawlHistorySchema], [CrawlSettings.name, CrawlSettingsSchema],
  [Lead.name, LeadSchema], [MessageLog.name, MessageLogSchema], [ScoreEvent.name, ScoreEventSchema], [StatusEvent.name, StatusEventSchema],
  [TrendSample.name, TrendSampleSchema], [CrawlDuplicate.name, CrawlDuplicateSchema], [CrawlRun.name, CrawlRunSchema],
  [LeadContact.name, LeadContactSchema], [LeadDuplicateLink.name, LeadDuplicateLinkSchema], [MessageTemplate.name, MessageTemplateSchema],
  [Setting.name, SettingSchema], [SystemNote.name, SystemNoteSchema], [MusicTrack.name, MusicTrackSchema],
  [PostAutomationSettings.name, PostAutomationSettingsSchema], [PostItem.name, PostItemSchema], [ReelRender.name, ReelRenderSchema],
];

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${key}:${stable(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function comparableOptions(options: Record<string, unknown>) {
  const { name: _name, key: _key, background: _background, v: _version, ...relevant } = options;
  if (relevant.unique === false) delete relevant.unique;
  return relevant;
}

function generatedName(key: Record<string, unknown>) {
  return Object.entries(key).map(([field, direction]) => `${field}_${direction}`).join('_');
}

describe('production startup index creation', () => {
  let memory: MongoMemoryServer;
  let connection: Connection;

  beforeAll(async () => {
    memory = await MongoMemoryServer.create({ binary: { version: MONGO_VERSION } });
    connection = await mongoose.createConnection(memory.getUri('tl-hair-index-regression')).asPromise();
  }, 180_000);

  afterAll(async () => {
    await connection.close();
    await memory.stop();
  });

  it('creates startup indexes against the e5d491a production index catalog without conflicts', async () => {
    const models = new Map<string, Model<any>>();
    for (const [name, schema] of schemas) models.set(name, connection.model(name, schema));

    // Seed the supplied production catalog verbatim, including the harmless indexes
    // left behind by the failed release, so name/key/options conflicts are exercised.
    for (const [collection, indexes] of Object.entries(productionIndexes)) {
      const target = connection.collection(collection);
      for (const index of indexes as Array<Record<string, any>>) {
        if (index.name === '_id_') continue;
        const { v: _version, key, ...options } = index;
        await target.createIndex(key, options);
      }
    }

    for (const [name, schema] of schemas) {
      const model = models.get(name)!;
      const seeded = productionIndexes[model.collection.collectionName] ?? [];
      const declared = schema.indexes();
      for (const [key, options] of declared) {
        for (const existing of seeded) {
          const name = String(options.name ?? generatedName(key));
          const sameName = name === existing.name;
          const sameKey = stable(key) === stable(existing.key);
          if (!sameName && !sameKey) continue;
          expect({ sameName, sameKey, options: comparableOptions(options), existing: comparableOptions(existing) }).toEqual({
            sameName: true,
            sameKey: true,
            options: comparableOptions(options),
            existing: comparableOptions(options),
          });
        }
      }
    }

    // These are the models whose declared indexes production explicitly creates
    // during module initialization (autoIndex is disabled globally).
    await createStartupIndexes([
      models.get(Lead.name)!, models.get(MessageLog.name)!, models.get(CrawlHistory.name)!,
      models.get(ImportRun.name)!, models.get(CrawlRun.name)!, models.get(LoginAttempt.name)!,
    ]);

    const leadIndexes = await connection.collection('leads').indexes();
    expect(leadIndexes.find((index) => index.name === 'lead_new_queue_sort_id')?.key).toEqual({
      status: 1, potentialScore: -1, createdAt: -1, reviewsCount: -1, businessName: 1, _id: 1,
    });
    expect(leadIndexes.find((index) => index.name === 'lead_created_desc_id')?.key).toEqual({ createdAt: -1, _id: 1 });
    expect(leadIndexes.find((index) => index.name === 'lead_new_queue_sort')?.key).toEqual({
      status: 1, potentialScore: -1, createdAt: -1, reviewsCount: -1, businessName: 1,
    });
    expect(leadIndexes.find((index) => index.name === 'lead_created_desc')?.key).toEqual({ createdAt: -1 });
    expect((await connection.collection('crawlhistories').indexes()).some((index) => stable(index.key) === stable({ startedAt: -1, _id: 1 }))).toBe(true);
    expect((await connection.collection('importruns').indexes()).some((index) => stable(index.key) === stable({ createdAt: -1, _id: 1 }))).toBe(true);
    expect((await connection.collection('crawlruns').indexes()).some((index) => stable(index.key) === stable({ createdAt: -1, _id: 1 }))).toBe(true);
  }, 180_000);
});
