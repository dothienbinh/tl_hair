import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AssetsModule } from '../assets/assets.module';
import { MediaFlag, MediaFlagSchema } from '../assets/schemas/media-flag.schema';
import { ImportRun, ImportRunSchema } from '../imports/schemas/import-run.schema';
import { CommercialDocumentRecord, CommercialSchema } from '../leads/schemas/commercial.schema';
import { Lead, LeadSchema } from '../leads/schemas/lead.schema';
import { MessageLog, MessageLogSchema } from '../leads/schemas/message-log.schema';
import { StatusEvent, StatusEventSchema } from '../leads/schemas/status-event.schema';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { CrawlRun, CrawlRunSchema, MessageTemplate, MessageTemplateSchema, Setting, SettingSchema } from '../system-record/schemas';
import { GeoReportsController, ReportsController, StatsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [
    AssetsModule,
    MongooseModule.forFeature([
      { name: Lead.name, schema: LeadSchema },
      { name: MessageLog.name, schema: MessageLogSchema },
      { name: StatusEvent.name, schema: StatusEventSchema },
      { name: CommercialDocumentRecord.name, schema: CommercialSchema },
      { name: MediaFlag.name, schema: MediaFlagSchema },
      { name: ImportRun.name, schema: ImportRunSchema },
      { name: CrawlRun.name, schema: CrawlRunSchema },
      { name: MessageTemplate.name, schema: MessageTemplateSchema },
      { name: Setting.name, schema: SettingSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  controllers: [ReportsController, StatsController, GeoReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
