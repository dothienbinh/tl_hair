import { Controller, Get, Query } from '@nestjs/common';
import { Roles, Scopes } from '../auth/decorators';
import { ReportsService } from './reports.service';

@Controller('reports')
@Roles('admin', 'reporter')
@Scopes('reports:read')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  summary(@Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.summary(from, to);
  }
}
