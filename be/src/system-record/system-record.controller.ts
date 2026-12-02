import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { IsArray, IsBoolean, IsIn, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentActor } from '../auth/current-actor.decorator';
import { Roles, Scopes } from '../auth/decorators';
import type { Actor } from '../auth/roles';
import { UpdateLeadContactDto } from '../leads/dto/update-lead-contact.dto';
import { SystemRecordService } from './system-record.service';

class CrawlInputDto {
  @IsArray() records: Record<string, unknown>[];
  @IsOptional() @IsObject() criteria?: Record<string, unknown>;
  @IsOptional() rawFile?: unknown;
}

class NoteInputDto {
  @IsString() @MaxLength(4000) body: string;
}

class SettingsInputDto {
  @IsObject() value: Record<string, unknown>;
}

class TemplateDto {
  @IsString() @MaxLength(120) name: string;
  @IsIn(['instagram', 'whatsapp']) channel: string;
  @IsString() @MaxLength(4000) body: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

class UpdateTemplateDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsIn(['instagram', 'whatsapp']) channel?: string;
  @IsOptional() @IsString() @MaxLength(4000) body?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

@Controller('api')
export class SystemRecordController {
  constructor(private readonly records: SystemRecordService) {}

  @Post('crawl-runs')
  @Roles('admin', 'lead_finder')
  @Scopes('crawl:write')
  createCrawl(@Body() body: CrawlInputDto, @CurrentActor() actor: Actor) {
    return this.records.createCrawl(body, actor);
  }

  @Get('crawl-runs')
  @Roles('admin', 'sales_lead', 'lead_finder', 'viewer')
  @Scopes('leads:read')
  listCrawls(@Query('limit') limit?: string) {
    return this.records.listCrawls(limit ? Number(limit) : 50);
  }

  @Get('crawl-runs/:id/raw')
  @Roles('admin', 'sales_lead', 'lead_finder', 'viewer')
  @Scopes('leads:read')
  raw(@Param('id') id: string) { return this.records.raw(id); }

  @Get('crawl-runs/:id/duplicates')
  @Roles('admin', 'sales_lead', 'lead_finder', 'viewer')
  @Scopes('leads:read')
  duplicates(@Param('id') id: string) { return this.records.duplicates(id); }

  @Get('system-notes')
  @Roles('admin', 'lead_finder')
  @Scopes('notes:read')
  notes() { return this.records.listNotes(); }

  @Post('system-notes')
  @Roles('admin')
  @Scopes('notes:write')
  createNote(@Body() body: NoteInputDto, @CurrentActor() actor: Actor) { return this.records.createNote(body.body, actor); }

  @Get('leads')
  @Roles('admin', 'sales_lead', 'lead_finder', 'viewer')
  @Scopes('leads:read')
  missingLeads(@Query('missing') missing: string | undefined, @CurrentActor() actor: Actor) {
    return this.records.listMissing(missing, actor);
  }

  @Patch('leads/:id/contacts')
  @Roles('admin', 'lead_finder')
  @Scopes('leads:enrich')
  enrich(@Param('id') id: string, @Body() body: UpdateLeadContactDto, @CurrentActor() actor: Actor) {
    return this.records.enrich(id, body, actor);
  }

  @Get('settings')
  @Roles('admin', 'sales_lead', 'viewer')
  @Scopes('leads:read')
  settings() { return this.records.settings(); }

  @Patch('settings/:key')
  @Roles('admin')
  @Scopes('users:manage')
  updateSetting(@Param('key') key: string, @Body() body: SettingsInputDto, @CurrentActor() actor: Actor) {
    return this.records.updateSetting(key, body.value, actor);
  }

  @Get('message-templates')
  @Roles('admin', 'sales_lead', 'viewer')
  @Scopes('leads:read')
  templates(@Query('includeInactive') includeInactive?: string) { return this.records.templates(includeInactive === 'true'); }

  @Post('message-templates')
  @Roles('admin')
  @Scopes('users:manage')
  createTemplate(@Body() body: TemplateDto, @CurrentActor() actor: Actor) { return this.records.createTemplate(body, actor); }

  @Patch('message-templates/:id')
  @Roles('admin')
  @Scopes('users:manage')
  updateTemplate(@Param('id') id: string, @Body() body: UpdateTemplateDto, @CurrentActor() actor: Actor) { return this.records.updateTemplate(id, body, actor); }
}
