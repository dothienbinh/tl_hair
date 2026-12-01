import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AiService } from '../ai/ai.service';
import { ApifyService, DEFAULT_APIFY_SEARCH_STRINGS } from '../apify/apify.service';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import type { Actor } from '../auth/roles';
import { canEnrichLead, canTransition, LEAD_STATUSES } from '../common/constants';
import { normalizeEmail, normalizeInstagram, normalizePhone, normalizeWebsite } from '../identity/normalize';
import { maskLead } from '../identity/privacy';
import { CheckLeadQueryDto } from './dto/check-lead-query.dto';
import { CreateLeadDto } from './dto/create-lead.dto';
import { LogMessageDto } from './dto/log-message.dto';
import { UpdateLeadContactDto } from './dto/update-lead-contact.dto';
import { UpdateLeadStatusDto } from './dto/update-lead-status.dto';
import { CrawlHistory } from './schemas/crawl-history.schema';
import { CrawlSettings } from './schemas/crawl-settings.schema';
import { Lead, LeadDocument } from './schemas/lead.schema';
import { MessageLog } from './schemas/message-log.schema';

const DAILY_OUTREACH_SEND_LIMIT = 50;
const APP_TIMEZONE = process.env.APP_TIMEZONE ?? 'Asia/Ho_Chi_Minh';

type LeadIdentity = {
  phoneE164?: string;
  whatsappE164?: string;
  phoneKeys: string[];
  instagramHandle?: string;
  websiteDomain?: string;
  email?: string;
  dedupeKeys: string[];
};

@Injectable()
export class LeadsService {
  constructor(
    @InjectModel(Lead.name) private readonly leadModel: Model<Lead>,
    @InjectModel(CrawlSettings.name) private readonly crawlSettingsModel: Model<CrawlSettings>,
    @InjectModel(CrawlHistory.name) private readonly crawlHistoryModel: Model<CrawlHistory>,
    @InjectModel(MessageLog.name) private readonly messageModel: Model<MessageLog>,
    private readonly ai: AiService,
    private readonly apify: ApifyService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
  ) {}

  async importLeads(leads: CreateLeadDto[], actor?: Actor) {
    const results = [];
    for (const lead of leads) {
      try {
        results.push({ status: 'created', lead: await this.createOne(lead, actor) });
      } catch (error) {
        if (error instanceof ConflictException) {
          const response = error.getResponse();
          results.push({ status: 'duplicate', ...(typeof response === 'object' && response ? response : { message: String(response) }) });
          continue;
        }
        if (error instanceof BadRequestException) {
          results.push({ status: 'invalid', message: error.message });
          continue;
        }
        throw error;
      }
    }
    const imported = results.filter((item) => item.status === 'created').length;
    const duplicates = results.filter((item) => item.status === 'duplicate').length;
    return { imported, duplicates, invalid: results.length - imported - duplicates, results };
  }

  async createOne(input: CreateLeadDto, actor?: Actor) {
    const identity = this.inspectIdentity(input);
    const matches = await this.findMatches(identity);
    if (matches.length) throw this.conflict(matches, identity);
    try {
      const created = await this.leadModel.create({
        businessName: input.businessName,
        country: this.blank(input.country),
        city: this.blank(input.city),
        type: this.blank(input.type),
        instagramUrl: this.blank(input.instagramUrl),
        whatsapp: this.blank(input.whatsapp),
        phone: this.blank(input.phone),
        address: this.blank(input.address),
        street: this.blank(input.street),
        callingCode: this.blank(input.callingCode),
        countryCode: this.blank(input.countryCode),
        imageUrl: this.blank(input.imageUrl),
        googleMapsUrl: this.blank(input.googleMapsUrl),
        website: this.blank(input.website),
        source: this.blank(input.source) ?? (actor?.kind === 'bot' ? 'bot' : 'manual'),
        ...this.identityFields(identity),
      });
      return actor ? this.present(created, actor) : created;
    } catch (error) {
      if (!this.isDuplicateKey(error)) throw error;
      throw this.conflict(await this.findMatches(identity), identity);
    }
  }

  async check(query: CheckLeadQueryDto) {
    const phone = this.blank(query.phone);
    const instagram = this.blank(query.instagram);
    const website = this.blank(query.website);
    if (!phone && !instagram && !website) {
      throw new BadRequestException('Provide a phone, Instagram handle, or website to check');
    }
    const identity = this.inspectIdentity({
      phone,
      instagramUrl: instagram,
      website,
    });
    const matches = await this.findMatches(identity);
    return {
      normalized: {
        phone: identity.phoneE164 ?? null,
        instagram: identity.instagramHandle ?? null,
        website: identity.websiteDomain ?? null,
      },
      duplicate: matches.length > 0,
      matches: this.summaries(matches, identity),
    };
  }

  async crawlFromApify(input: { searchStringsArray?: string[]; maxCrawledPlacesPerSearch?: number }) {
    const searchStringsArray = input.searchStringsArray?.length
      ? input.searchStringsArray
      : await this.getConfiguredCrawlSearchStrings();
    const history = await this.crawlHistoryModel.create({
      searchStringsArray,
      maxCrawledPlacesPerSearch: input.maxCrawledPlacesPerSearch ?? 50,
      startedAt: new Date(),
      status: 'running',
    });

    try {
      const items = await this.apify.crawlGoogleMaps({ ...input, searchStringsArray });
      const leads = items.map((item) => ({
        businessName: item.title ?? item.name ?? item.businessName ?? 'Unknown business',
        country: item.country,
        countryCode: item.countryCode,
        city: item.city,
        type: item.categoryName,
        instagramUrl: item.instagramUrl,
        phone: item.phone,
        callingCode: item.callingCode,
        website: item.website,
        street: item.street,
        address: item.address,
        googleMapsUrl: item.url ?? item.googleMapsUrl,
        imageUrl: item.imageUrl ?? item.imgUrl,
        source: 'apify_google_maps',
      }));
      const result = await this.importLeads(leads);
      const completedAt = new Date();
      await this.crawlHistoryModel.findByIdAndUpdate(history._id, {
        $set: {
          completedAt,
          status: 'completed',
          totalFound: leads.length,
          newLeads: result.imported,
          existingLeads: result.duplicates,
        },
      }).exec();

      return {
        ...result,
        totalFound: leads.length,
        newLeads: result.imported,
        existingLeads: result.duplicates,
      };
    } catch (error) {
      await this.crawlHistoryModel.findByIdAndUpdate(history._id, {
        $set: {
          completedAt: new Date(),
          status: 'failed',
          errorMessage: error instanceof Error ? error.message : 'Unknown crawl error',
        },
      }).exec();
      throw error;
    }
  }

  async getCrawlHistory(limit = 50) {
    const safeLimit = Number.isFinite(limit) ? Math.min(Math.max(Math.floor(limit), 1), 200) : 50;
    return this.crawlHistoryModel.find().sort({ startedAt: -1 }).limit(safeLimit).exec();
  }

  async getCrawlSettings() {
    return { searchStringsArray: await this.getConfiguredCrawlSearchStrings() };
  }

  async updateCrawlSettings(searchStringsArray: string[]) {
    const cleaned = searchStringsArray.map((item) => item.trim()).filter(Boolean);
    if (!cleaned.length) {
      throw new BadRequestException('At least one search keyword is required');
    }
    if (cleaned.length > 30) {
      throw new BadRequestException('A maximum of 30 search keywords is allowed');
    }

    const settings = await this.crawlSettingsModel
      .findOneAndUpdate(
        { key: 'apify' },
        { $set: { searchStringsArray: cleaned } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      )
      .exec();
    return { searchStringsArray: settings.searchStringsArray };
  }

  private async getConfiguredCrawlSearchStrings() {
    const settings = await this.crawlSettingsModel.findOne().exec();
    return settings?.searchStringsArray?.length
      ? settings.searchStringsArray
      : DEFAULT_APIFY_SEARCH_STRINGS;
  }

  async scoreNewLeads(limit = 50, leadIds?: string[]) {
    if (leadIds && leadIds.length === 0) return { scored: 0, leads: [] };
    const filter = { status: 'new', ...(leadIds ? { _id: { $in: leadIds } } : {}) };
    const leads = await this.leadModel.find(filter).limit(limit).exec();
    const scored = [];

    for (const lead of leads) {
      const qualification = await this.ai.qualifyLead(lead.toObject());
      lead.type = qualification.businessType ?? lead.type;
      lead.score = Number(qualification.score ?? lead.score ?? 0);
      lead.priceType = qualification.priceType ?? lead.priceType;
      lead.outreachAngle = qualification.outreachAngle ?? lead.outreachAngle;
      lead.outreachEntryMethod = 'ai_scoring';
      lead.status = 'qualified';
      lead.note = qualification.reason ?? lead.note;
      await lead.save();
      scored.push(lead);
    }

    return { scored: scored.length, leads: scored };
  }

  async sendToOutreachManually(leadId: string) {
    const lead = await this.leadModel.findById(leadId).exec();
    if (!lead) {
      throw new NotFoundException('Lead not found');
    }
    const qualification = await this.ai.qualifyLead(lead.toObject());
    lead.type = qualification.businessType ?? lead.type;
    lead.score = Number(qualification.score ?? lead.score ?? 0);
    lead.priceType = qualification.priceType ?? lead.priceType;
    lead.outreachAngle = qualification.outreachAngle ?? lead.outreachAngle;
    lead.status = 'qualified';
    lead.outreachEntryMethod = 'manual_transfer';
    lead.note = qualification.reason ?? lead.note;
    await lead.save();
    return lead;
  }

  async draftMessage(leadId: string, channel = 'instagram') {
    const lead = await this.leadModel.findById(leadId).exec();
    const message = await this.ai.generateOutreachMessage(lead.toObject(), channel);
    lead.messageDraft = message;
    lead.status = 'drafted';
    await lead.save();
    return lead;
  }

  async updateMessageDraft(leadId: string, messageDraft: string) {
    const lead = await this.leadModel.findById(leadId).exec();
    if (!lead) {
      throw new NotFoundException('Lead not found');
    }
    if (lead.status === 'contacted') {
      throw new BadRequestException('Cannot edit a message after it has been sent');
    }

    lead.messageDraft = messageDraft;
    if (messageDraft.trim()) {
      lead.status = 'drafted';
    } else if (['drafted', 'approved'].includes(lead.status)) {
      lead.status = 'qualified';
    }
    await lead.save();
    return lead;
  }

  async draftMessagesForQualified(limit = 50, channel = 'instagram') {
    const leads = await this.leadModel.find({ status: 'qualified' }).sort({ score: -1, createdAt: 1 }).limit(limit).exec();
    const drafted = [];

    for (const lead of leads) {
      drafted.push(await this.draftMessage(lead._id.toString(), channel));
    }

    return { drafted: drafted.length, leads: drafted };
  }

  async findAll(filter: { status?: string; limit?: number }, actor: Actor) {
    const query = filter.status ? { status: filter.status } : {};
    const request = this.leadModel.find(query).sort({ createdAt: -1 });
    if (filter.limit && filter.limit > 0) request.limit(filter.limit);
    const leads = await request.exec();
    return leads.map((lead) => this.present(lead, actor));
  }

  async exportLeads(actor: Actor) {
    const leads = await this.leadModel.find().sort({ createdAt: -1 }).lean().exec();
    await this.audit.record({
      action: 'export',
      actor,
      targetType: 'lead',
      metadata: { format: 'json', count: leads.length },
    });
    return leads;
  }

  async followUpsToday(actor: Actor) {
    const { start, end } = this.getTodayRange();
    const leads = await this.leadModel
      .find({
        nextFollowUpAt: { $gte: start, $lt: end },
        status: { $nin: ['won', 'lost', 'archived'] },
      })
      .sort({ nextFollowUpAt: 1, businessName: 1 })
      .exec();
    return leads.map((lead) => this.present(lead, actor));
  }

  async view(id: string, actor: Actor) {
    return this.present(await this.findOne(id), actor);
  }

  async findOne(id: string) {
    const lead = await this.leadModel.findById(id).exec();
    if (!lead) throw new NotFoundException('Lead not found');
    return lead;
  }

  async enrich(id: string, contact: UpdateLeadContactDto, actor: Actor) {
    const lead = await this.findOne(id);
    if (!canEnrichLead(actor.role, lead.status)) {
      throw new ForbiddenException('Lead contact details can only be enriched while the lead is new or qualified');
    }
    const identity = this.inspectIdentity({
      phone: contact.phone !== undefined ? contact.phone : lead.phone,
      whatsapp: contact.whatsapp !== undefined ? contact.whatsapp : lead.whatsapp,
      instagramUrl: contact.instagramUrl !== undefined ? contact.instagramUrl : lead.instagramUrl,
      website: contact.website !== undefined ? contact.website : lead.website,
      email: contact.email !== undefined ? contact.email : lead.email,
    });
    const matches = await this.findMatches(identity, id);
    if (matches.length) throw this.conflict(matches, identity);

    const update = this.identityUpdate(identity);
    this.putRaw(update, 'phone', contact.phone);
    this.putRaw(update, 'whatsapp', contact.whatsapp);
    this.putRaw(update, 'instagramUrl', contact.instagramUrl);
    this.putRaw(update, 'website', contact.website);
    try {
      await this.leadModel.updateOne({ _id: lead._id }, this.compactUpdate(update)).exec();
    } catch (error) {
      if (!this.isDuplicateKey(error)) throw error;
      throw this.conflict(await this.findMatches(identity, id), identity);
    }
    return this.view(id, actor);
  }

  async updateStatus(id: string, input: UpdateLeadStatusDto, actor: Actor) {
    const lead = await this.findOne(id);
    if (!(LEAD_STATUSES as readonly string[]).includes(input.status)) {
      throw new BadRequestException('Unknown lead status');
    }
    if (actor.role !== 'admin' && !canTransition(lead.status, input.status)) {
      throw new BadRequestException(`Cannot move a lead from ${lead.status} to ${input.status}`);
    }
    const previous = lead.status;
    if (input.status === 'assigned' || input.assignedTo) {
      const assignee = input.assignedTo
        ? await this.auth.resolveAssignee(input.assignedTo)
        : lead.assignedTo
          ? { id: lead.assignedTo, label: lead.assignedToLabel }
          : undefined;
      if (input.status === 'assigned' && !assignee?.id) {
        throw new BadRequestException('assignedTo is required when the status is assigned');
      }
      if (assignee?.id) {
        lead.assignedTo = assignee.id;
        lead.assignedToLabel = assignee.label;
      }
    }
    if (input.nextFollowUpAt !== undefined) lead.nextFollowUpAt = new Date(input.nextFollowUpAt);
    if (input.note !== undefined) lead.note = input.note;
    lead.status = input.status;
    await lead.save();
    if (previous !== lead.status) {
      await this.audit.record({
        action: 'lead.status_change',
        actor,
        targetType: 'lead',
        targetId: id,
        metadata: { from: previous, to: lead.status, assignedTo: lead.assignedTo ?? null },
      });
    }
    return this.present(lead, actor);
  }

  async scheduleFollowUp(id: string, nextFollowUpAt: string | null | undefined, actor: Actor) {
    const lead = await this.findOne(id);
    if (!nextFollowUpAt) {
      await this.leadModel.updateOne({ _id: lead._id }, { $unset: { nextFollowUpAt: 1 } }).exec();
      lead.nextFollowUpAt = undefined;
      return this.present(lead, actor);
    }
    const parsed = new Date(nextFollowUpAt);
    if (Number.isNaN(parsed.getTime())) throw new BadRequestException('nextFollowUpAt is not a valid date');
    lead.nextFollowUpAt = parsed;
    await lead.save();
    return this.present(lead, actor);
  }

  async logMessage(id: string, input: LogMessageDto, actor: Actor) {
    const lead = await this.findOne(id);
    const occurredAt = input.occurredAt ? new Date(input.occurredAt) : new Date();
    if (Number.isNaN(occurredAt.getTime())) throw new BadRequestException('occurredAt is not a valid date');
    const message = await this.messageModel.create({
      leadId: lead._id.toString(),
      direction: input.direction,
      channel: input.channel,
      body: input.body?.trim() || undefined,
      occurredAt,
      actorType: actor.kind,
      actorId: actor.id,
      actorLabel: actor.label,
    });
    const previous = lead.status;
    if (input.direction === 'sent') {
      lead.lastContactedAt = occurredAt;
      if (lead.status === 'assigned') lead.status = 'contacted';
    }
    if (input.direction === 'reply' && lead.status === 'contacted') lead.status = 'replied';
    await lead.save();
    if (previous !== lead.status) {
      await this.audit.record({
        action: 'lead.status_change',
        actor,
        targetType: 'lead',
        targetId: id,
        metadata: { from: previous, to: lead.status, via: 'message', direction: input.direction },
      });
    }
    return { message, lead: this.present(lead, actor) };
  }

  async listMessages(id: string) {
    await this.findOne(id);
    return this.messageModel.find({ leadId: id }).sort({ occurredAt: -1 }).exec();
  }

  async findForDailyOutreach() {
    return this.leadModel
      .find({ status: { $in: ['qualified', 'drafted', 'approved'] } })
      .sort({ score: -1, createdAt: 1 })
      .exec();
  }

  async getSentTodayCount() {
    const { start, end } = this.getTodayRange();
    return this.leadModel.countDocuments({ lastContactedAt: { $gte: start, $lt: end } }).exec();
  }

  async approveLead(id: string) {
    return this.leadModel.findByIdAndUpdate(id, { status: 'approved' }, { new: true }).exec();
  }

  async markContacted(id: string) {
    if (await this.getSentTodayCount() >= DAILY_OUTREACH_SEND_LIMIT) {
      throw new BadRequestException('Đã đạt giới hạn 50 tin nhắn được ghi nhận trong hôm nay.');
    }
    return this.leadModel
      .findByIdAndUpdate(id, { status: 'contacted', lastContactedAt: new Date() }, { new: true })
      .exec();
  }

  private present(lead: LeadDocument | Record<string, unknown>, actor: Actor) {
    const plain = (typeof (lead as LeadDocument).toObject === 'function'
      ? (lead as LeadDocument).toObject()
      : { ...lead }) as Record<string, unknown>;
    return actor.role === 'viewer' ? maskLead(plain) : plain;
  }

  private inspectIdentity(input: {
    phone?: string;
    whatsapp?: string;
    instagramUrl?: string;
    website?: string;
    email?: string;
  }): LeadIdentity {
    const phoneRaw = this.blank(input.phone);
    const whatsappRaw = this.blank(input.whatsapp);
    const instagramRaw = this.blank(input.instagramUrl);
    const websiteRaw = this.blank(input.website);
    const emailRaw = this.blank(input.email);
    const phoneE164 = phoneRaw ? normalizePhone(phoneRaw) : undefined;
    const whatsappE164 = whatsappRaw ? normalizePhone(whatsappRaw) : undefined;
    const instagramHandle = instagramRaw ? normalizeInstagram(instagramRaw) : undefined;
    const websiteDomain = websiteRaw ? normalizeWebsite(websiteRaw) : undefined;
    const email = emailRaw ? normalizeEmail(emailRaw) : undefined;
    if (phoneRaw && !phoneE164) {
      throw new BadRequestException('Phone number could not be normalized to E.164. Include a country code, or use a Vietnam number without one.');
    }
    if (whatsappRaw && !whatsappE164) {
      throw new BadRequestException('WhatsApp number could not be normalized to E.164. Include a country code, or use a Vietnam number without one.');
    }
    if (instagramRaw && !instagramHandle) {
      throw new BadRequestException('Instagram value must be a handle or a profile URL, without @.');
    }
    if (websiteRaw && !websiteDomain) {
      throw new BadRequestException('Website must include a domain name.');
    }
    if (emailRaw && !email) throw new BadRequestException('Email address is not valid.');
    const phoneKeys = [...new Set([phoneE164, whatsappE164].filter((value): value is string => Boolean(value)))];
    return {
      phoneE164,
      whatsappE164,
      phoneKeys,
      instagramHandle,
      websiteDomain,
      email,
      dedupeKeys: [
        ...phoneKeys.map((value) => `phone:${value}`),
        instagramHandle ? `instagram:${instagramHandle}` : undefined,
        websiteDomain ? `website:${websiteDomain}` : undefined,
      ].filter((value): value is string => Boolean(value)),
    };
  }

  private identityFields(identity: LeadIdentity) {
    return {
      ...(identity.phoneE164 ? { phoneE164: identity.phoneE164 } : {}),
      ...(identity.whatsappE164 ? { whatsappE164: identity.whatsappE164 } : {}),
      ...(identity.instagramHandle ? { instagramHandle: identity.instagramHandle } : {}),
      ...(identity.websiteDomain ? { websiteDomain: identity.websiteDomain } : {}),
      ...(identity.email ? { email: identity.email } : {}),
      ...(identity.phoneKeys.length ? { phoneKeys: identity.phoneKeys } : {}),
      dedupeKeys: identity.dedupeKeys,
      dedupeConflict: false,
    };
  }

  private identityUpdate(identity: LeadIdentity) {
    const $set: Record<string, unknown> = { dedupeKeys: identity.dedupeKeys, dedupeConflict: false };
    const $unset: Record<string, 1> = {};
    const put = (key: string, value?: string) => {
      if (value) $set[key] = value;
      else $unset[key] = 1;
    };
    put('phoneE164', identity.phoneE164);
    put('whatsappE164', identity.whatsappE164);
    put('instagramHandle', identity.instagramHandle);
    put('websiteDomain', identity.websiteDomain);
    put('email', identity.email);
    if (identity.phoneKeys.length) $set.phoneKeys = identity.phoneKeys;
    else $unset.phoneKeys = 1;
    return { $set, $unset };
  }

  private putRaw(update: { $set: Record<string, unknown>; $unset: Record<string, 1> }, key: string, value?: string) {
    if (value === undefined) return;
    const trimmed = this.blank(value);
    if (trimmed) update.$set[key] = trimmed;
    else update.$unset[key] = 1;
  }

  private compactUpdate(update: { $set: Record<string, unknown>; $unset: Record<string, 1> }) {
    const payload: Record<string, unknown> = {};
    if (Object.keys(update.$set).length) payload.$set = update.$set;
    if (Object.keys(update.$unset).length) payload.$unset = update.$unset;
    return payload;
  }

  private async findMatches(identity: LeadIdentity, exceptId?: string) {
    const clauses = [];
    if (identity.phoneKeys.length) clauses.push({ phoneKeys: { $in: identity.phoneKeys } });
    if (identity.instagramHandle) clauses.push({ instagramHandle: identity.instagramHandle });
    if (identity.websiteDomain) clauses.push({ websiteDomain: identity.websiteDomain });
    if (!clauses.length) return [];
    return this.leadModel.find({ $or: clauses, ...(exceptId ? { _id: { $ne: exceptId } } : {}) }).exec();
  }

  private summaries(matches: LeadDocument[], identity: LeadIdentity) {
    return matches.map((lead) => ({
      id: lead._id.toString(),
      businessName: lead.businessName,
      status: lead.status,
      matchedOn: this.matchedOn(lead, identity),
    }));
  }

  private matchedOn(lead: LeadDocument, identity: LeadIdentity) {
    const phones = new Set(lead.phoneKeys ?? []);
    const matched = [];
    if (identity.phoneKeys.some((phone) => phones.has(phone))) matched.push('phone');
    if (identity.instagramHandle && lead.instagramHandle === identity.instagramHandle) matched.push('instagram');
    if (identity.websiteDomain && lead.websiteDomain === identity.websiteDomain) matched.push('website');
    return matched;
  }

  private conflict(matches: LeadDocument[], identity: LeadIdentity) {
    return new ConflictException({
      message: 'Lead already exists',
      matches: this.summaries(matches, identity),
    });
  }

  private isDuplicateKey(error: unknown) {
    return typeof error === 'object' && error !== null && (error as { code?: number }).code === 11000;
  }

  private blank(value?: string) {
    const trimmed = value?.trim();
    return trimmed ? trimmed : undefined;
  }

  private getTodayRange() {
    const todayParts = this.getDateParts(new Date());
    const tomorrow = new Date(Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day + 1));
    return {
      start: this.getZonedMidnight(todayParts.year, todayParts.month, todayParts.day),
      end: this.getZonedMidnight(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate()),
    };
  }

  private getZonedMidnight(year: number, month: number, day: number) {
    const target = Date.UTC(year, month - 1, day);
    let timestamp = target;
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: APP_TIMEZONE,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const parts = Object.fromEntries(formatter.formatToParts(new Date(timestamp)).map(({ type, value }) => [type, value]));
      const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
      timestamp += target - represented;
    }
    return new Date(timestamp);
  }

  private getDateParts(date: Date) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: APP_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(date).map(({ type, value }) => [type, value]));
    return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) };
  }
}
