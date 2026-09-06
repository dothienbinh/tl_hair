import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ImportLeadsDto } from './dto/import-leads.dto';
import { LeadsService } from './leads.service';

@Controller('leads')
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Post()
  create(@Body() body: ImportLeadsDto) {
    return this.leads.importLeads(body.leads);
  }

  @Post('import-from-sheet')
  importFromSheet(@Body() body: ImportLeadsDto) {
    return this.leads.importLeads(body.leads);
  }

  @Post('crawl')
  crawl(@Body() body: { searchStringsArray?: string[]; maxCrawledPlacesPerSearch?: number }) {
    return this.leads.crawlFromApify(body);
  }

  @Post('score')
  score(@Body() body: { limit?: number }) {
    return this.leads.scoreNewLeads(body.limit ?? 50);
  }

  @Get()
  findAll(@Query('status') status?: string, @Query('limit') limit?: string) {
    return this.leads.findAll({ status, limit: Number(limit ?? 100) });
  }
}
