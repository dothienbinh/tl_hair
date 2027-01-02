import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CurrentActor } from '../auth/current-actor.decorator';
import { RequiresAutomation, Roles, Scopes, ScopesAny } from '../auth/decorators';
import type { Actor } from '../auth/roles';
import { CheckLeadQueryDto } from './dto/check-lead-query.dto';
import { CreateLeadDto } from './dto/create-lead.dto';
import { ImportLeadsDto } from './dto/import-leads.dto';
import { CreateCommercialDto } from './dto/create-commercial.dto';
import { DoNotContactDto } from './dto/do-not-contact.dto';
import { LogMessageDto } from './dto/log-message.dto';
import { UpdateCrawlSettingsDto } from './dto/update-crawl-settings.dto';
import { UpdateLeadContactDto } from './dto/update-lead-contact.dto';
import { UpdateLeadNoteDto } from './dto/update-lead-note.dto';
import { UpdateLeadStatusDto } from './dto/update-lead-status.dto';
import { LeadsService } from './leads.service';

@Controller('leads')
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Post('release-all-sales')
  @Roles('admin')
  @Scopes('leads:update_status')
  releaseAllSales(@CurrentActor() actor: Actor) {
    if (actor.kind !== 'user' || actor.role !== 'admin') throw new ForbiddenException('Chỉ Admin đăng nhập bằng tài khoản mới được thu hồi khách Sales');
    return this.leads.releaseAllSales(actor);
  }

  @Post()
  @Roles('admin', 'lead_finder')
  @Scopes('leads:create')
  async create(@Body() body: Record<string, unknown>, @CurrentActor() actor: Actor) {
    if (body && Array.isArray(body.leads)) {
      const dto = plainToInstance(ImportLeadsDto, body);
      await this.assertValid(dto);
      return this.leads.importLeads(dto.leads, actor);
    }
    const dto = plainToInstance(CreateLeadDto, body);
    await this.assertValid(dto);
    return this.leads.createOne(dto, actor);
  }

  @Post('crawl')
  @Roles('admin')
  @RequiresAutomation()
  crawl(@Body() body: { searchStringsArray?: string[]; maxCrawledPlacesPerSearch?: number }) {
    return this.leads.crawlFromApify(body);
  }

  @Get('crawl-settings')
  @Roles('admin', 'sales_lead')
  @Scopes('leads:read')
  getCrawlSettings() {
    return this.leads.getCrawlSettings();
  }

  @Get('crawl-history')
  @Roles('admin', 'sales_lead', 'viewer')
  @Scopes('leads:read')
  getCrawlHistory(@Query('limit') limit?: string, @Query('skip') skip?: string) {
    return this.leads.getCrawlHistory(limit === undefined ? 50 : Number(limit), skip === undefined ? 0 : Number(skip));
  }

  @Get('check')
  @Roles('admin', 'lead_finder')
  @Scopes('leads:check')
  check(@Query() query: CheckLeadQueryDto) {
    return this.leads.check(query);
  }

  @Get('missing-contact')
  @Roles('admin', 'sales_lead', 'lead_finder')
  @Scopes('leads:read')
  missingContact(@Query('missing') missing: string | undefined, @Query('limit') limit: string | undefined, @Query('skip') skip: string | undefined, @CurrentActor() actor: Actor) {
    return this.leads.missingContact(actor, missing ?? 'any', limit === undefined ? 200 : Number(limit), skip === undefined ? 0 : Number(skip));
  }

  @Get('first-contact-limits')
  @Roles('admin', 'sales_lead')
  @Scopes('messages:log')
  firstContactLimits(@CurrentActor() actor: Actor) {
    return this.leads.firstContactLimits(actor);
  }

  @Get('counts')
  @Roles('admin', 'sales_lead', 'lead_finder', 'viewer')
  @Scopes('leads:read')
  counts(@CurrentActor() actor: Actor) { return this.leads.statusCounts(actor); }

  @Post(':id/claim')
  @Roles('admin', 'sales_lead')
  @Scopes('leads:update_status')
  claim(@Param('id') id: string, @CurrentActor() actor: Actor) { return this.leads.claimLead(id, actor); }

  @Post(':id/release-hold')
  @Roles('admin')
  @Scopes('leads:update_status')
  releaseHold(@Param('id') id: string, @CurrentActor() actor: Actor) { return this.leads.releaseHold(id, actor); }

  @Get('export')
  @Roles('admin', 'sales_lead')
  @Scopes('export:leads')
  exportLeads(@CurrentActor() actor: Actor) {
    return this.leads.exportLeads(actor);
  }

  @Patch('crawl-settings')
  @Roles('admin')
  @RequiresAutomation()
  updateCrawlSettings(@Body() body: UpdateCrawlSettingsDto) {
    return this.leads.updateCrawlSettings(body.searchStringsArray);
  }

  @Post('score')
  @Roles('admin')
  @RequiresAutomation()
  score(@Body() body: { limit?: number; leadIds?: string[] }) {
    return this.leads.scoreNewLeads(body.limit ?? 50, body.leadIds);
  }

  @Get(':id/messages')
  @Roles('admin', 'sales_lead', 'lead_finder')
  @Scopes('leads:read')
  listMessages(@Param('id') id: string, @CurrentActor() actor: Actor) {
    return this.leads.listMessages(id, actor);
  }

  @Patch(':id/do-not-contact')
  @Roles('admin', 'sales_lead')
  @Scopes('leads:do_not_contact')
  doNotContact(@Param('id') id: string, @Body() body: DoNotContactDto, @CurrentActor() actor: Actor) {
    return this.leads.setDoNotContact(id, body, actor);
  }

  @Get(':id/quotes')
  @Roles('admin', 'sales_lead', 'viewer')
  @Scopes('leads:read')
  listQuotes(@Param('id') id: string, @CurrentActor() actor: Actor) {
    return this.leads.listCommercial(id, 'quote', actor);
  }

  @Post(':id/quotes')
  @Roles('admin', 'sales_lead')
  @Scopes('quotes:write')
  addQuote(@Param('id') id: string, @Body() body: CreateCommercialDto, @CurrentActor() actor: Actor) {
    return this.leads.addCommercial(id, 'quote', body, actor);
  }

  @Post(':id/quotes/:quoteId/mark-sent')
  @HttpCode(HttpStatus.OK)
  @Roles('admin', 'sales_lead')
  @Scopes('messages:log', 'quotes:write')
  markQuoteSent(@Param('id') id: string, @Param('quoteId') quoteId: string, @Body() body: { channel?: string; body?: string; content?: string; templateId?: string }, @CurrentActor() actor: Actor) {
    return this.leads.markQuoteSent(id, quoteId, actor, body ?? {});
  }

  @Get(':id/orders')
  @Roles('admin', 'sales_lead', 'viewer')
  @Scopes('leads:read')
  listOrders(@Param('id') id: string, @CurrentActor() actor: Actor) {
    return this.leads.listCommercial(id, 'order', actor);
  }

  @Post(':id/orders')
  @Roles('admin', 'sales_lead')
  @Scopes('orders:write')
  addOrder(@Param('id') id: string, @Body() body: CreateCommercialDto, @CurrentActor() actor: Actor) {
    return this.leads.addCommercial(id, 'order', body, actor);
  }

  @Patch(':id/orders/:orderId')
  @Roles('admin')
  @Scopes('orders:write')
  editOrder(@Param('id') id: string, @Param('orderId') orderId: string, @Body() body: CreateCommercialDto, @CurrentActor() actor: Actor) {
    return this.leads.editOrder(id, orderId, body, actor);
  }

  @Post(':id/orders/:orderId/cancel')
  @Roles('admin')
  @Scopes('orders:write')
  cancelOrder(@Param('id') id: string, @Param('orderId') orderId: string, @Body() body: { reason: string }, @CurrentActor() actor: Actor) {
    return this.leads.cancelOrder(id, orderId, body.reason, actor);
  }

  @Get(':id/status-history')
  @Roles('admin', 'sales_lead', 'lead_finder', 'viewer')
  @Scopes('leads:read')
  statusHistory(@Param('id') id: string, @CurrentActor() actor: Actor) {
    return this.leads.statusHistory(id, actor);
  }

  @Get(':id/score-history')
  @Roles('admin', 'sales_lead', 'lead_finder', 'viewer')
  @Scopes('leads:read')
  scoreHistory(@Param('id') id: string, @CurrentActor() actor: Actor) { return this.leads.scoreHistory(id, actor); }

  @Get(':id/media-sent')
  @Roles('admin', 'sales_lead', 'lead_finder', 'viewer')
  @Scopes('leads:read')
  mediaSent(@Param('id') id: string, @CurrentActor() actor: Actor) {
    return this.leads.mediaSent(id, actor);
  }

  @Post(':id/messages')
  @Roles('admin', 'sales_lead')
  @Scopes('messages:log')
  logMessage(@Param('id') id: string, @Body() body: LogMessageDto, @CurrentActor() actor: Actor) {
    return this.leads.logMessage(id, body, actor);
  }

  @Patch(':id/status')
  @Roles('admin', 'sales_lead')
  @Scopes('leads:update_status')
  updateStatus(@Param('id') id: string, @Body() body: UpdateLeadStatusDto, @CurrentActor() actor: Actor) {
    return this.leads.updateStatus(id, body, actor);
  }

  @Patch(':id/note')
  @Roles('admin', 'sales_lead')
  @Scopes('leads:update_status')
  updateNote(@Param('id') id: string, @Body() body: UpdateLeadNoteDto, @CurrentActor() actor: Actor) {
    return this.leads.updateNote(id, body, actor);
  }

  @Patch(':id/duplicate-label')
  @Roles('admin')
  clearDuplicateLabel(@Param('id') id: string, @CurrentActor() actor: Actor) {
    return this.leads.clearDuplicateLabel(id, actor);
  }

  @Patch('by-place/:placeId')
  @Roles('admin', 'lead_finder')
  @Scopes('leads:enrich')
  enrichByPlace(@Param('placeId') placeId: string, @Body() body: UpdateLeadContactDto, @CurrentActor() actor: Actor) {
    return this.leads.enrichByPlaceId(placeId, body, actor);
  }

  @Patch(':id/contact')
  @Roles('admin', 'lead_finder')
  @Scopes('leads:enrich')
  updateContact(@Param('id') id: string, @Body() body: UpdateLeadContactDto, @CurrentActor() actor: Actor) {
    return this.leads.enrich(id, body, actor);
  }

  @Patch(':id/contact-details')
  @Roles('admin')
  @Scopes('leads:enrich')
  updateContactDetails(@Param('id') id: string, @Body() body: UpdateLeadContactDto, @CurrentActor() actor: Actor) {
    return this.leads.updateContactDetails(id, body, actor);
  }

  @Patch(':id/enrich')
  @Roles('admin', 'lead_finder')
  @Scopes('leads:enrich')
  enrich(@Param('id') id: string, @Body() body: UpdateLeadContactDto, @CurrentActor() actor: Actor) {
    return this.leads.enrich(id, body, actor);
  }

  @Post(':id/send-to-outreach')
  @Roles('admin')
  @RequiresAutomation()
  sendToOutreach(@Param('id') id: string) {
    return this.leads.sendToOutreachManually(id);
  }

  @Get(':id')
  @Roles('admin', 'sales_lead', 'lead_finder', 'viewer')
  @Scopes('leads:read')
  findOne(@Param('id') id: string, @CurrentActor() actor: Actor) {
    return this.leads.view(id, actor);
  }

  @Get()
  @Roles('admin', 'sales_lead', 'lead_finder', 'viewer')
  @Scopes('leads:read')
  findAll(
    @Query('status') status: string | undefined,
    @Query('limit') limit: string | undefined,
    @Query('skip') skip: string | undefined,
    @Query('page') page: string | undefined,
    @Query('phoneReview') phoneReview: string | undefined,
    @Query('sort') sort: string | undefined,
    @Query('notMessaged') notMessaged: string | undefined,
    @Query('includeDoNotContact') includeDoNotContact: string | undefined,
    @Query('duplicates') duplicates: string | undefined,
    @Query('duplicate') duplicate: string | undefined,
    @Query('includeDuplicates') includeDuplicates: string | undefined,
    @Query('market') market: string | undefined,
    @Query('source') source: string | undefined,
    @Query('type') type: string | undefined,
    @Query('search') search: string | undefined,
    @Query('missing') missing: string | undefined,
    @CurrentActor() actor: Actor,
  ) {
    return this.leads.findAll({
      status, limit: limit === undefined ? 100 : Number(limit), skip: skip === undefined ? undefined : Number(skip),
      page: page === undefined ? undefined : Number(page), phoneReview: phoneReview === '1',
      sort, notMessaged: notMessaged === 'true', includeDoNotContact: includeDoNotContact === 'true',
      duplicates, duplicateOnlyAlias: duplicate === '1', includeDuplicates: includeDuplicates === 'true', market, source, type, search, missing,
    }, actor);
  }

  private async assertValid(dto: object) {
    const errors = await validate(dto, { whitelist: true });
    if (errors.length) throw new BadRequestException(errors);
  }
}

@Controller('api')
@Roles('admin', 'sales_lead')
@Scopes('outreach:write')
export class SalesApiController {
  constructor(private readonly leads: LeadsService) {}

  @Get('queue')
  queue(@CurrentActor() actor: Actor, @Query('limit') limit?: string) { return this.leads.currentQueue(actor, limit === undefined ? undefined : Number(limit)); }

  @Get('my-tasks')
  myTasks(@CurrentActor() actor: Actor) { return this.leads.myTasks(actor); }

  @Get('templates')
  templates() { return this.leads.listTemplates().then((rows) => rows.map((row) => ({ id: String(row._id), name: row.name, channel: row.channel, body: row.body, renderedBody: row.renderedBody, usageCount: row.usageCount, replyCount: row.replyCount }))); }

  @Get('leads/:id')
  @Roles('admin', 'sales_lead', 'lead_finder')
  @Scopes()
  @ScopesAny('outreach:write', 'leads:enrich')
  detail(@Param('id') id: string, @CurrentActor() actor: Actor) { return this.leads.salesView(id, actor); }

  @Get('leads/:id/full')
  @Roles('admin', 'sales_lead')
  @Scopes('outreach:write', 'leads:read', 'quotes:read')
  full(@Param('id') id: string, @CurrentActor() actor: Actor) { return this.leads.salesFullView(id, actor); }

  @Get('leads/:id/conversations')
  @Roles('admin', 'sales_lead')
  @Scopes('outreach:write')
  conversationsList(@Param('id') id: string, @CurrentActor() actor: Actor) { return this.leads.salesConversations(id, actor); }

  @Post('leads/:id/orders')
  orders(@Param('id') id: string, @Body() body: CreateCommercialDto, @CurrentActor() actor: Actor) { return this.leads.addCommercial(id, 'order', body, actor); }

  @Post('leads/:id/quotes/:quoteId/mark-sent')
  @HttpCode(HttpStatus.OK)
  markQuoteSent(@Param('id') id: string, @Param('quoteId') quoteId: string, @Body() body: { channel?: string; body?: string; content?: string; templateId?: string }, @CurrentActor() actor: Actor) {
    return this.leads.markQuoteSent(id, quoteId, actor, body ?? {});
  }

  @Patch('leads/:id/do-not-contact')
  doNotContact(@Param('id') id: string, @Body() body: DoNotContactDto, @CurrentActor() actor: Actor) { return this.leads.setDoNotContact(id, body, actor); }

  @Post('leads/:id/claim')
  claim(@Param('id') id: string, @CurrentActor() actor: Actor) { return this.leads.claimLead(id, actor); }

  @Post('leads/:id/release')
  release(@Param('id') id: string, @CurrentActor() actor: Actor) { return this.leads.releaseLead(id, actor); }

  @Post('leads/:id/conversations')
  conversations(@Param('id') id: string, @Body() body: LogMessageDto, @CurrentActor() actor: Actor) {
    const direction = body.direction === 'received' ? 'inbound' : body.direction === 'sent' ? 'outbound' : body.direction;
    return this.leads.logMessage(id, {
      ...body,
      direction,
      body: body.content ?? body.body ?? body.text,
      templateId: body.template_id ?? body.templateId,
    } as LogMessageDto, actor);
  }

  @Patch('leads/:id/status')
  @Scopes('outreach:write')
  status(@Param('id') id: string, @Body() body: UpdateLeadStatusDto, @CurrentActor() actor: Actor) { return this.leads.updateStatus(id, body, actor); }
}
