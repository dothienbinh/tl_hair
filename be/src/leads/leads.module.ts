import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AiModule } from '../ai/ai.module';
import { ApifyModule } from '../apify/apify.module';
import { AssetsModule } from '../assets/assets.module';
import { AuditModule } from '../audit/audit.module';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { ApiKey, ApiKeySchema } from '../auth/schemas/api-key.schema';
import { AuthModule } from '../auth/auth.module';
import { Lead, LeadSchema } from './schemas/lead.schema';
import { CommercialDocumentRecord, CommercialSchema } from './schemas/commercial.schema';
import { CrawlSettings, CrawlSettingsSchema } from './schemas/crawl-settings.schema';
import { CrawlHistory, CrawlHistorySchema } from './schemas/crawl-history.schema';
import { MessageLog, MessageLogSchema } from './schemas/message-log.schema';
import { StatusEvent, StatusEventSchema } from './schemas/status-event.schema';
import { ScoreEvent, ScoreEventSchema } from './schemas/score-event.schema';
import { LeadsController, SalesApiController } from './leads.controller';
import { LeadsService } from './leads.service';
import { SalesTrackingController } from './sales-tracking.controller';
import { SalesTrackingService } from './sales-tracking.service';
import { Setting, SettingSchema } from '../system-record/schemas';
import { LeadContact, LeadContactSchema, LeadDuplicateLink, LeadDuplicateLinkSchema, MessageTemplate, MessageTemplateSchema } from '../system-record/schemas';
import { Quote, QuoteSchema } from '../pricing/pricing.schemas';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Lead.name, schema: LeadSchema },
      { name: CrawlSettings.name, schema: CrawlSettingsSchema },
      { name: CrawlHistory.name, schema: CrawlHistorySchema },
      { name: MessageLog.name, schema: MessageLogSchema },
      { name: StatusEvent.name, schema: StatusEventSchema },
      { name: ScoreEvent.name, schema: ScoreEventSchema },
      { name: User.name, schema: UserSchema },
      { name: ApiKey.name, schema: ApiKeySchema },
      { name: CommercialDocumentRecord.name, schema: CommercialSchema },
      { name: Setting.name, schema: SettingSchema },
      { name: LeadContact.name, schema: LeadContactSchema },
      { name: LeadDuplicateLink.name, schema: LeadDuplicateLinkSchema },
      { name: MessageTemplate.name, schema: MessageTemplateSchema },
      { name: Quote.name, schema: QuoteSchema },
    ]),
    AiModule,
    ApifyModule,
    AssetsModule,
    AuditModule,
    AuthModule,
  ],
  controllers: [LeadsController, SalesApiController, SalesTrackingController],
  providers: [LeadsService, SalesTrackingService],
  exports: [LeadsService, MongooseModule],
})
export class LeadsModule {}
