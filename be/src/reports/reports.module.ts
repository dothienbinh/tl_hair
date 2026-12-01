import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MediaFlag, MediaFlagSchema } from '../assets/schemas/media-flag.schema';
import { ImportRun, ImportRunSchema } from '../imports/schemas/import-run.schema';
import { CommercialDocumentRecord, CommercialSchema } from '../leads/schemas/commercial.schema';
import { Lead, LeadSchema } from '../leads/schemas/lead.schema';
import { MessageLog, MessageLogSchema } from '../leads/schemas/message-log.schema';
import { StatusEvent, StatusEventSchema } from '../leads/schemas/status-event.schema';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Lead.name, schema: LeadSchema },
      { name: MessageLog.name, schema: MessageLogSchema },
      { name: StatusEvent.name, schema: StatusEventSchema },
      { name: CommercialDocumentRecord.name, schema: CommercialSchema },
      { name: MediaFlag.name, schema: MediaFlagSchema },
      { name: ImportRun.name, schema: ImportRunSchema },
    ]),
  ],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
