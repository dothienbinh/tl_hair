import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Transform } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsNumber, IsObject, IsOptional, IsString, IsUrl, Matches, MaxLength, ValidateIf } from 'class-validator';
import { CurrentActor } from '../auth/current-actor.decorator';
import { Authenticated, Roles, Scopes } from '../auth/decorators';
import type { Actor } from '../auth/roles';
import { UpdateLeadContactDto } from '../leads/dto/update-lead-contact.dto';
import { SystemRecordService } from './system-record.service';

class CrawlInputDto {
  @IsOptional() @IsArray({ message: 'records phải là một danh sách' }) records?: Record<string, unknown>[];
  @IsOptional() @IsObject({ message: 'criteria phải là một đối tượng' }) criteria?: Record<string, unknown>;
  @IsOptional() rawFile?: unknown;
  @IsOptional() @IsString() @MaxLength(300) runId?: string;
  @IsOptional() @IsNumber({ allowNaN: false, allowInfinity: false }) cost?: number;
}

class NoteInputDto {
  @IsString() @MaxLength(4000) body: string;
}

class SettingsInputDto {
  @IsObject() value: Record<string, unknown>;
}

export class SalesActiveDto {
  @IsBoolean() salesActive: boolean;
}

class TemplateDto {
  @IsString() @MaxLength(120) name: string;
  @IsIn(['instagram', 'whatsapp']) channel: string;
  @IsString() @MaxLength(4000) body: string;
  @IsOptional() @IsString() @MaxLength(4000) bodyVi?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

class UpdateTemplateDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsIn(['instagram', 'whatsapp']) channel?: string;
  @IsOptional() @IsString() @MaxLength(4000) body?: string;
  @IsOptional() @IsString() @MaxLength(4000) bodyVi?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class ContactInfoDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(500) @ValidateIf((_object, value) => value !== '') @IsUrl({ protocols: ['http', 'https'], require_protocol: true }) websiteUrl: string;
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(500) @ValidateIf((_object, value) => value !== '') @IsUrl({ protocols: ['http', 'https'], require_protocol: true }) instagramUrl: string;
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value) @IsString() @MaxLength(40) @ValidateIf((_object, value) => value !== '') @Matches(/^\+?[0-9](?:[0-9 ]*[0-9])?$/, { message: 'whatsappNumber chỉ gồm chữ số, dấu cách và dấu + ở đầu' }) whatsappNumber: string;
}

@Controller('api')
export class SystemRecordController {
  constructor(private readonly records: SystemRecordService) {}

  @Post('crawl-runs')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 14 * 1024 * 1024 } }))
  @Roles('admin', 'lead_finder', 'sales_lead')
  @Scopes('crawl:write')
  createCrawl(
    @Body() body: CrawlInputDto,
    @UploadedFile() file: { originalname: string; mimetype: string; buffer: Buffer } | undefined,
    @CurrentActor() actor: Actor,
  ) {
    let records = body.records;
    let rawFile = body.rawFile;
    if (file) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(file.buffer.toString('utf8'));
      } catch {
        throw new BadRequestException('Tệp raw phải là JSON hợp lệ');
      }
      const fileRecords = Array.isArray(parsed)
        ? parsed
        : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { records?: unknown }).records)
          ? (parsed as { records: unknown[] }).records
          : undefined;
      if (!records) records = fileRecords as Record<string, unknown>[] | undefined;
      rawFile = { filename: file.originalname, mimeType: file.mimetype, content: file.buffer.toString('utf8') };
    }
    if (!records) throw new BadRequestException('Cần gửi danh sách records hoặc tệp raw JSON');
    return this.records.createCrawl({ records, criteria: body.criteria, rawFile, runId: body.runId, cost: body.cost }, actor);
  }

  @Get('crawl-runs')
  @Roles('admin', 'sales_lead', 'lead_finder', 'viewer')
  @Scopes('leads:read')
  listCrawls(@Query('limit') limit?: string, @Query('skip') skip?: string) {
    return this.records.listCrawls(limit ? Number(limit) : 50, skip ? Number(skip) : 0);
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
  @Roles('admin', 'lead_finder', 'sales_lead')
  @Scopes('notes:read')
  notes() { return this.records.listNotes(); }

  @Post('system-notes')
  @Roles('admin')
  @Scopes('notes:write')
  createNote(@Body() body: NoteInputDto, @CurrentActor() actor: Actor) { return this.records.createNote(body.body, actor); }

  @Get('leads')
  @Roles('admin', 'sales_lead', 'lead_finder', 'viewer')
  @Scopes('leads:enrich')
  missingLeads(@Query('missing') missing: string | undefined, @Query('page') page: string | undefined,
    @Query('limit') limit: string | undefined, @Query('search') search: string | undefined,
    @Query('status') status: string | undefined, @CurrentActor() actor: Actor) {
    return this.records.listMissing(missing, actor, { page: Number(page) || 1, limit: Number(limit) || 50, search, status });
  }

  @Patch('leads/:id/contacts')
  @Roles('admin', 'lead_finder', 'sales_lead')
  @Scopes('leads:enrich')
  enrich(@Param('id') id: string, @Body() body: UpdateLeadContactDto, @CurrentActor() actor: Actor) {
    if (actor.role !== 'admin' && actor.kind !== 'bot') throw new ForbiddenException('Chỉ Admin hoặc bot có scope leads:enrich được bổ sung liên hệ');
    return this.records.enrich(id, body, actor);
  }

  @Patch('leads/by-place/:placeId/contacts')
  @Roles('admin', 'lead_finder')
  @Scopes('leads:enrich')
  enrichByPlace(@Param('placeId') placeId: string, @Body() body: UpdateLeadContactDto, @CurrentActor() actor: Actor) {
    return this.records.enrichByPlace(placeId, body, actor);
  }

  @Get('settings')
  @Roles('admin', 'sales_lead', 'viewer')
  @Scopes('leads:read')
  settings() { return this.records.settings(); }

  @Get('settings/contact-info')
  @Authenticated()
  contactInfo() { return this.records.contactInfo(); }

  @Patch('settings/contact-info')
  @Authenticated()
  updateContactInfo(@Body() body: ContactInfoDto, @CurrentActor() actor: Actor) {
    if (!isSessionAdmin(actor)) throw new ForbiddenException('Chỉ Admin đăng nhập bằng tài khoản mới được cập nhật thông tin liên hệ');
    return this.records.updateContactInfo(body, actor);
  }

  @Get('settings/sales-active')
  @Authenticated()
  salesActive() { return this.records.salesActive(); }

  @Patch('settings/sales-active')
  @Authenticated()
  updateSalesActive(@Body() body: SalesActiveDto, @CurrentActor() actor: Actor) {
    if (!isSessionAdmin(actor)) throw new ForbiddenException('Chỉ Admin đăng nhập bằng tài khoản mới được thay đổi trạng thái Sales');
    return this.records.updateSalesActive(body.salesActive, actor);
  }

  @Patch('settings/:key')
  @Roles('admin')
  @Scopes('users:manage')
  updateSetting(@Param('key') key: string, @Body() body: SettingsInputDto, @CurrentActor() actor: Actor) {
    if (key === 'salesActive') {
      if (!isSessionAdmin(actor)) throw new ForbiddenException('Chỉ Admin đăng nhập bằng tài khoản mới được thay đổi trạng thái Sales');
      throw new BadRequestException('Dùng /api/settings/sales-active để cập nhật trạng thái Sales');
    }
    if (key === 'contactInfo') {
      if (!isSessionAdmin(actor)) throw new ForbiddenException('Chỉ Admin đăng nhập bằng tài khoản mới được cập nhật thông tin liên hệ');
      throw new BadRequestException('Dùng /api/settings/contact-info để cập nhật thông tin liên hệ');
    }
    return this.records.updateSetting(key, body.value, actor);
  }

  @Get('message-templates')
  @Roles('admin', 'sales_lead', 'viewer')
  @Scopes('leads:read')
  templates(@Query('includeInactive') includeInactive: string | undefined, @CurrentActor() actor: Actor) {
    return this.records.templates(includeInactive === 'true').then((rows) => rows.map((row) => actor.kind === 'user' && actor.role === 'admin' ? row : withoutBodyVi(row)));
  }

  @Post('message-templates')
  @Roles('admin')
  @Scopes('users:manage')
  createTemplate(@Body() body: TemplateDto, @CurrentActor() actor: Actor) {
    assertBodyViWriteAccess(body, actor);
    return this.records.createTemplate(body, actor).then((row) => isSessionAdmin(actor) ? row : withoutBodyVi(row));
  }

  @Patch('message-templates/:id')
  @Roles('admin')
  @Scopes('users:manage')
  updateTemplate(@Param('id') id: string, @Body() body: UpdateTemplateDto, @CurrentActor() actor: Actor) {
    assertBodyViWriteAccess(body, actor);
    return this.records.updateTemplate(id, body, actor).then((row) => isSessionAdmin(actor) ? row : withoutBodyVi(row));
  }
}

function isSessionAdmin(actor: Actor) { return actor.kind === 'user' && actor.role === 'admin'; }
function assertBodyViWriteAccess(body: { bodyVi?: string }, actor: Actor) {
  if (body.bodyVi !== undefined && !isSessionAdmin(actor)) throw new ForbiddenException('Chỉ Admin được cập nhật bản dịch tiếng Việt');
}
function withoutBodyVi<T extends object>(row: T): Omit<T, 'bodyVi'> {
  const plain = (row as T & { toObject?: () => Record<string, unknown> }).toObject?.() ?? row as Record<string, unknown>;
  const { bodyVi: _bodyVi, ...safe } = plain;
  return safe as Omit<T, 'bodyVi'>;
}
