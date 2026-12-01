import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { migrateLeadDocuments, syncAllIndexes } from './system-of-record.migration';

@Injectable()
export class MigrationService implements OnModuleInit {
  private readonly logger = new Logger(MigrationService.name);

  constructor(@InjectConnection() private readonly connection: Connection) {}

  async onModuleInit() {
    const report = await migrateLeadDocuments(this.connection);
    await syncAllIndexes(this.connection);
    this.logger.log(
      `System-of-record migration scanned ${report.scanned} leads, updated ${report.updated}, conflicts ${report.conflicts}, status rewrites ${report.statusChanges}.`,
    );
  }
}
