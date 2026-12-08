import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditModule } from '../audit/audit.module';
import { LeadsModule } from '../leads/leads.module';
import { CrawlDuplicate, CrawlDuplicateSchema, CrawlRun, CrawlRunSchema, MessageTemplate, MessageTemplateSchema, Setting, SettingSchema, SystemNote, SystemNoteSchema } from './schemas';
import { SystemRecordController } from './system-record.controller';
import { SystemRecordService } from './system-record.service';

@Module({
  imports: [MongooseModule.forFeature([
    { name: CrawlRun.name, schema: CrawlRunSchema },
    { name: CrawlDuplicate.name, schema: CrawlDuplicateSchema },
    { name: SystemNote.name, schema: SystemNoteSchema },
    { name: Setting.name, schema: SettingSchema },
    { name: MessageTemplate.name, schema: MessageTemplateSchema },
  ]), LeadsModule, AuditModule],
  controllers: [SystemRecordController],
  providers: [SystemRecordService],
})
export class SystemRecordModule {}
