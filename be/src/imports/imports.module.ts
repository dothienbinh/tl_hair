import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditModule } from '../audit/audit.module';
import { LeadsModule } from '../leads/leads.module';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';
import { ImportRawChunk, ImportRawChunkSchema } from './schemas/import-raw-chunk.schema';
import { ImportRow, ImportRowSchema } from './schemas/import-row.schema';
import { ImportRun, ImportRunSchema } from './schemas/import-run.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ImportRun.name, schema: ImportRunSchema },
      { name: ImportRow.name, schema: ImportRowSchema },
      { name: ImportRawChunk.name, schema: ImportRawChunkSchema },
    ]),
    LeadsModule,
    AuditModule,
  ],
  controllers: [ImportsController],
  providers: [ImportsService],
  exports: [MongooseModule],
})
export class ImportsModule {}
