import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ImportLeadsDto } from './dto/import-leads.dto';
import { UpdateLeadContactDto } from './dto/update-lead-contact.dto';
import { UpdateCrawlSettingsDto } from './dto/update-crawl-settings.dto';
import { LeadsService } from './leads.service';

@Controller('leads')
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Post()
  create(@Body() body: ImportLeadsDto) {
    return this.leads.importLeads(body.leads);
  }

  @Post('crawl')
  crawl(@Body() body: { searchStringsArray?: string[]; maxCrawledPlacesPerSearch?: number }) {
    return this.leads.crawlFromApify(body);
  }

  @Get('crawl-settings')
  getCrawlSettings() {
    return this.leads.getCrawlSettings();
  }

  @Get('crawl-history')
  getCrawlHistory(@Query('limit') limit?: string) {
    return this.leads.getCrawlHistory(limit === undefined ? 50 : Number(limit));
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.leads.findOne(id);
  }

  @Patch(':id/contact')
  updateContact(@Param('id') id: string, @Body() body: UpdateLeadContactDto) {
    return this.leads.updateContact(id, body);
  }

  @Patch('crawl-settings')
  updateCrawlSettings(@Body() body: UpdateCrawlSettingsDto) {
    return this.leads.updateCrawlSettings(body.searchStringsArray);
  }

  @Post('score')
  score(@Body() body: { limit?: number; leadIds?: string[] }) {
    return this.leads.scoreNewLeads(body.limit ?? 50, body.leadIds);
  }

  @Post(':id/send-to-outreach')
  sendToOutreach(@Param('id') id: string) {
    return this.leads.sendToOutreachManually(id);
  }

  @Get()
  findAll(@Query('status') status?: string, @Query('limit') limit?: string) {
    return this.leads.findAll({ status, limit: limit === undefined ? 100 : Number(limit) });
  }
}
