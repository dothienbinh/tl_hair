import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AiModule } from '../ai/ai.module';
import { ApifyModule } from '../apify/apify.module';
import { Lead, LeadSchema } from './schemas/lead.schema';
import { CrawlSettings, CrawlSettingsSchema } from './schemas/crawl-settings.schema';
import { CrawlHistory, CrawlHistorySchema } from './schemas/crawl-history.schema';
import { LeadsController } from './leads.controller';
import { LeadsService } from './leads.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Lead.name, schema: LeadSchema },
      { name: CrawlSettings.name, schema: CrawlSettingsSchema },
      { name: CrawlHistory.name, schema: CrawlHistorySchema },
    ]),
    AiModule,
    ApifyModule,
  ],
  controllers: [LeadsController],
  providers: [LeadsService],
  exports: [LeadsService, MongooseModule],
})
export class LeadsModule {}
