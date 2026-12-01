import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AiModule } from '../ai/ai.module';
import { ApifyModule } from '../apify/apify.module';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { Lead, LeadSchema } from './schemas/lead.schema';
import { CrawlSettings, CrawlSettingsSchema } from './schemas/crawl-settings.schema';
import { CrawlHistory, CrawlHistorySchema } from './schemas/crawl-history.schema';
import { MessageLog, MessageLogSchema } from './schemas/message-log.schema';
import { LeadsController } from './leads.controller';
import { LeadsService } from './leads.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Lead.name, schema: LeadSchema },
      { name: CrawlSettings.name, schema: CrawlSettingsSchema },
      { name: CrawlHistory.name, schema: CrawlHistorySchema },
      { name: MessageLog.name, schema: MessageLogSchema },
    ]),
    AiModule,
    ApifyModule,
    AuditModule,
    AuthModule,
  ],
  controllers: [LeadsController],
  providers: [LeadsService],
  exports: [LeadsService, MongooseModule],
})
export class LeadsModule {}
