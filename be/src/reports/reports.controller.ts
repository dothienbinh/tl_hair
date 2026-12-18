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

@Controller('reports')
@Roles('admin', 'sales_lead', 'viewer')
@Scopes('leads:read')
export class GeoReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('geo')
  geo(@Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.geo(from, to);
  }
}

@Controller('api')
@Roles('admin', 'reporter', 'sales_lead')
@Scopes('stats:read')
export class StatsController {
  constructor(private readonly reports: ReportsService) {}
  @Get('stats')
  async stats(@Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.botReport(from, to);
  }

  @Get('reports')
  reportsAlias(@Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.botReport(from, to);
  }
}
