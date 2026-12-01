import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AiService } from '../ai/ai.service';
import { ApifyService, DEFAULT_APIFY_SEARCH_STRINGS } from '../apify/apify.service';
import { AssetsService } from '../assets/assets.service';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import type { Actor } from '../auth/roles';
import { canEnrichLead, canTransition, LEAD_STATUSES } from '../common/constants';
import { zonedDateKey, zonedDayRange } from '../common/zoned-day';
import { inspectIdentity, matchFilter, matchedFields, normalizePlaceId, relatedFields, type LeadIdentity } from '../identity/dedupe';
import { maskLead } from '../identity/privacy';
import type { MappedLead } from '../imports/mapped-lead';
import { canonicalDirection, commercialTotal } from './commerce';
import { CheckLeadQueryDto } from './dto/check-lead-query.dto';
import { CreateCommercialDto } from './dto/create-commercial.dto';
import { CreateLeadDto } from './dto/create-lead.dto';
import { DoNotContactDto } from './dto/do-not-contact.dto';
import { LogMessageDto } from './dto/log-message.dto';
import { UpdateLeadContactDto } from './dto/update-lead-contact.dto';
import { UpdateLeadStatusDto } from './dto/update-lead-status.dto';
import { firstContactLimit, isFirstContactChannel } from './first-contact';
import { CommercialDocumentRecord } from './schemas/commercial.schema';
import { CrawlHistory } from './schemas/crawl-history.schema';
import { CrawlSettings } from './schemas/crawl-settings.schema';
import { Lead, LeadDocument } from './schemas/lead.schema';
import { MessageLog } from './schemas/message-log.schema';
import { StatusEvent } from './schemas/status-event.schema';

const DAILY_OUTREACH_SEND_LIMIT = 50;

export type IngestLead = MappedLead & {
  type?: string;
  instagramUrl?: string;
  street?: string;
  callingCode?: string;
  countryCode?: string;
  imageUrl?: string;
  googleMapsUrl?: string;
  source?: string;
  sourceActor?: string;
  sourceRunId?: string;
  note?: string;
};

type MatchSummary = { id: string; businessName: string; status: string; matchedOn: string[] };

export type IngestResult =
  | { outcome: 'added'; leadId: string; lead: LeadDocument }
  | { outcome: 'duplicate'; leadId: string; matchedOn: string[]; field?: string; matches: MatchSummary[] }
  | { outcome: 'error'; reason: string };

@Injectable()
export class LeadsService {
  constructor(
    @InjectModel(Lead.name) private readonly leadModel: Model<Lead>,
    @InjectModel(CrawlSettings.name) private readonly crawlSettingsModel: Model<CrawlSettings>,
    @InjectModel(CrawlHistory.name) private readonly crawlHistoryModel: Model<CrawlHistory>,
    @InjectModel(MessageLog.name) private readonly messageModel: Model<MessageLog>,
    @InjectModel(StatusEvent.name) private readonly statusModel: Model<StatusEvent>,
    @InjectModel(CommercialDocumentRecord.name) private readonly commercialModel: Model<CommercialDocumentRecord>,
    private readonly ai: AiService,
    private readonly apify: ApifyService,
    private readonly assets: AssetsService,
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
    const result = await this.ingest(input, actor);
    if (result.outcome === 'error') throw new BadRequestException(result.reason);
    if (result.outcome === 'duplicate') {
      throw new ConflictException({ message: 'Lead already exists', matches: result.matches });
    }
    return actor ? this.present(result.lead, actor) : result.lead;
  }

  /**
   * Shared write path for POST /leads and POST /imports.
   * Duplicate and validation failures are returned, not thrown, so an import can continue.
   */
  async ingest(input: IngestLead, actor?: Actor): Promise<IngestResult> {
    const name = this.blank(input.businessName);
    if (!name) return { outcome: 'error', reason: 'name is required' };
    const identity = inspectIdentity(input);
    if (identity.errors.length) return { outcome: 'error', reason: identity.errors[0].message };
    const hits = await this.findMatches(identity);
    const duplicates = hits.filter((lead) => matchedFields(lead, identity).length > 0);
    if (duplicates.length) return this.duplicateResult(duplicates, identity);
    const related = hits.filter((lead) => relatedFields(lead, identity).length > 0);
    const categoryLabel = this.blank(input.type);
    const customerType = this.blank(input.customerType) ?? categoryLabel;
    try {
      const created = await this.leadModel.create({
        businessName: name,
        country: this.blank(input.country),
        city: this.blank(input.city),
        state: this.blank(input.state),
        type: categoryLabel ?? customerType,
        customerType,
        instagramUrl: this.blank(input.instagramUrl) ?? this.blank(input.instagram) ?? (identity.instagramHandle ? `https://www.instagram.com/${identity.instagramHandle}/` : undefined),
        facebook: this.blank(input.facebook),
        whatsapp: this.blank(input.whatsapp),
        phone: this.blank(input.phone),
        address: this.blank(input.address),
        street: this.blank(input.street),
        callingCode: this.blank(input.callingCode),
        countryCode: this.blank(input.countryCode),
        imageUrl: this.blank(input.imageUrl),
        googleMapsUrl: this.blank(input.mapsUrl) ?? this.blank(input.googleMapsUrl),
        website: this.blank(input.website),
        profileUrl: this.blank(input.profileUrl),
        rating: input.rating,
        reviewCount: input.reviewCount,
        ...this.mapsDetails(input),
        note: this.blank(input.notes) ?? this.blank(input.note),
        source: this.blank(input.source) ?? this.blank(input.sourceActor) ?? (actor?.kind === 'bot' ? 'bot' : 'manual'),
        sourceActor: this.blank(input.sourceActor),
        sourceRunId: this.blank(input.sourceRunId),
        ...this.identityFields(identity),
      });
      await this.linkRelated(created, related, identity);
      await this.rememberStatus(created._id.toString(), undefined, 'new', actor);
      return { outcome: 'added', leadId: created._id.toString(), lead: created };
    } catch (error) {
      if (!this.isDuplicateKey(error)) throw error;
      const again = (await this.findMatches(identity)).filter((lead) => matchedFields(lead, identity).length > 0);
      if (!again.length) throw error;
      return this.duplicateResult(again, identity);
    }
  }

  async check(query: CheckLeadQueryDto) {
    const phone = this.blank(query.phone);
    const instagram = this.blank(query.instagram);
    const website = this.blank(query.website);
    const placeId = this.blank(query.placeId);
    if (!phone && !instagram && !website && !placeId) {
      throw new BadRequestException('Provide a phone, Instagram handle, website, or placeId to check');
    }
    const identity = inspectIdentity({ phone, instagram, website, placeId });
    if (identity.errors.length) throw new BadRequestException(identity.errors[0].message);
    const matches = (await this.findMatches(identity)).filter((lead) => matchedFields(lead, identity).length > 0);
    return {
      normalized: {
        phone: identity.phoneE164 ?? null,
        instagram: identity.instagramHandle ?? null,
        website: identity.websiteDomain ?? null,
        placeId: identity.placeId ?? null,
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
    const due = await this.followUpsDue(actor);
    return due.today;
  }

  async followUpsDue(actor: Actor) {
    const { start, end } = zonedDayRange();
    const open = { status: { $nin: ['won', 'lost', 'archived'] } };
    const [today, overdue] = await Promise.all([
      this.leadModel.find({ ...open, nextFollowUpAt: { $gte: start, $lt: end } }).sort({ nextFollowUpAt: 1, businessName: 1 }).exec(),
      this.leadModel.find({ ...open, nextFollowUpAt: { $lt: start } }).sort({ nextFollowUpAt: 1, businessName: 1 }).limit(500).exec(),
    ]);
    return {
      today: today.map((lead) => this.present(lead, actor)),
      overdue: overdue.map((lead) => this.present(lead, actor)),
    };
  }

  async missingContact(actor: Actor, missing = 'any') {
    const wantWhatsapp = missing === 'any' || missing === 'whatsapp';
    const wantInstagram = missing === 'any' || missing === 'instagram';
    if (!wantWhatsapp && !wantInstagram) throw new BadRequestException('missing must be any, whatsapp, or instagram');
    const gaps: Record<string, unknown>[] = [];
    if (wantWhatsapp) gaps.push({ whatsappE164: { $exists: false } }, { whatsappE164: null }, { whatsappE164: '' });
    if (wantInstagram) gaps.push({ instagramHandle: { $exists: false } }, { instagramHandle: null }, { instagramHandle: '' });
    const leads = await this.leadModel.find({
      status: { $in: ['new', 'qualified'] },
      $or: gaps,
    }).sort({ createdAt: -1 }).limit(500).exec();
    return leads.map((lead) => ({
      ...this.present(lead, actor),
      missingWhatsapp: !lead.whatsappE164,
      missingInstagram: !lead.instagramHandle,
    }));
  }

  async firstContactLimits() {
    const channels = ['whatsapp', 'instagram'] as const;
    const usage = await Promise.all(channels.map((channel) => this.firstContactUsage(channel)));
    return { date: usage[0]?.date, channels: usage };
  }

  async view(id: string, actor: Actor) {
    return this.present(await this.findOne(id), actor);
  }

  async findOne(id: string) {
    const lead = await this.leadModel.findById(id).exec();
    if (!lead) throw new NotFoundException('Lead not found');
    return lead;
  }

  async enrichByPlaceId(placeId: string, contact: UpdateLeadContactDto, actor: Actor) {
    const lead = await this.findByPlaceId(placeId);
    return this.enrich(lead._id.toString(), contact, actor);
  }

  async enrich(id: string, contact: UpdateLeadContactDto, actor: Actor) {
    const lead = await this.findOne(id);
    if (!canEnrichLead(actor.role, lead.status)) {
      throw new ForbiddenException('Lead contact details can only be enriched while the lead is new or qualified');
    }
    const clearingPlace = contact.placeId !== undefined && !contact.placeId.trim();
    const identity = inspectIdentity({
      phone: contact.phone !== undefined ? contact.phone : lead.phone,
      whatsapp: contact.whatsapp !== undefined ? contact.whatsapp : lead.whatsapp,
      instagram: contact.instagram,
      instagramUrl: contact.instagramUrl !== undefined ? contact.instagramUrl : contact.instagram !== undefined ? undefined : lead.instagramUrl,
      website: contact.website !== undefined ? contact.website : lead.website,
      email: contact.email !== undefined ? contact.email : lead.email,
      placeId: contact.placeId !== undefined ? contact.placeId : lead.placeId,
      mapsUrl: clearingPlace ? undefined : contact.mapsUrl,
      googleMapsUrl: clearingPlace || contact.placeId !== undefined ? undefined : contact.mapsUrl ? undefined : lead.googleMapsUrl,
      countryCode: lead.countryCode,
    });
    if (identity.errors.length) throw new BadRequestException(identity.errors[0].message);
    const hits = await this.findMatches(identity, id);
    const matches = hits.filter((item) => matchedFields(item, identity).length > 0);
    if (matches.length) throw this.conflict(matches, identity, 'enrich');
    const related = hits.filter((item) => relatedFields(item, identity).length > 0);

    const update = this.identityUpdate(identity);
    this.putRaw(update, 'phone', contact.phone);
    this.putRaw(update, 'whatsapp', contact.whatsapp);
    this.putRaw(update, 'instagramUrl', contact.instagramUrl ?? contact.instagram);
    this.putRaw(update, 'website', contact.website);
    this.putRaw(update, 'profileUrl', contact.profileUrl);
    if (contact.mapsUrl !== undefined) this.putRaw(update, 'googleMapsUrl', contact.mapsUrl);
    try {
      await this.leadModel.updateOne({ _id: lead._id }, this.compactUpdate(update)).exec();
    } catch (error) {
      if (!this.isDuplicateKey(error)) throw error;
      const raced = (await this.findMatches(identity, id)).filter((item) => matchedFields(item, identity).length > 0);
      if (!raced.length) throw error;
      throw this.conflict(raced, identity, 'enrich');
    }
    await this.linkRelated(lead, related, identity);
    return this.view(id, actor);
  }

  private async findByPlaceId(placeId: string) {
    const normalized = normalizePlaceId(placeId);
    if (!normalized) throw new BadRequestException('placeId must be a Google place id (letters, numbers, _ or -)');
    const lead = await this.leadModel.findOne({ placeId: normalized }).exec();
    if (!lead) throw new NotFoundException('Lead not found');
    return lead;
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
    if (input.status === 'lost' && lead.status !== 'lost' && !input.lostReason?.trim()) {
      throw new BadRequestException('lostReason is required when the status is lost');
    }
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
    if (input.status === 'lost' && input.lostReason?.trim()) lead.lostReason = input.lostReason.trim();
    lead.status = input.status;
    await lead.save();
    if (input.status === 'won') await this.recomputeOrderValue(lead);
    await this.rememberStatus(id, previous, lead.status, actor, { lostReason: lead.lostReason });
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
    if (input.direction === 'note') {
      const text = input.body?.trim() || input.text?.trim() || input.summary?.trim();
      if (!text) throw new BadRequestException('Note text is required');
      const message = await this.messageModel.create({
        leadId: lead._id.toString(),
        direction: 'note',
        channel: 'other',
        body: text,
        occurredAt,
        actorType: actor.kind,
        actorId: actor.id,
        actorLabel: actor.label,
      });
      return { message: this.presentMessage(message.toObject() as unknown as Record<string, unknown>), lead: this.present(lead, actor), firstContact: false, limit: null };
    }
    const direction = canonicalDirection(input.direction);
    if (!direction) throw new BadRequestException('direction must be outbound or inbound');
    if (direction === 'outbound' && lead.doNotContact) {
      throw new ForbiddenException('Lead is marked do not contact');
    }
    const leadKey = lead._id.toString();
    const priorOutbound = direction === 'outbound'
      ? await this.messageModel.countDocuments({
        leadId: leadKey,
        channel: input.channel,
        direction: { $in: ['sent', 'outbound'] },
      }).exec()
      : 0;
    const firstContact = direction === 'outbound' && priorOutbound === 0 && isFirstContactChannel(input.channel);
    let limit: { channel: string; limit: number; used: number; remaining: number; date: string } | undefined;
    if (firstContact) {
      limit = await this.firstContactUsage(input.channel, occurredAt);
      if (limit.remaining <= 0) {
        throw new HttpException({
          message: 'Daily first-contact limit reached',
          channel: input.channel,
          limit: limit.limit,
          used: limit.used,
          remaining: 0,
          date: limit.date,
        }, HttpStatus.TOO_MANY_REQUESTS);
      }
    }
    for (const item of input.media ?? []) {
      await this.assets.assertCanSend(item.folder, item.filename, leadKey);
    }
    const text = input.body?.trim() || input.text?.trim() || undefined;
    const message = await this.messageModel.create({
      leadId: leadKey,
      direction,
      channel: input.channel,
      body: text,
      summary: input.summary?.trim() || undefined,
      occurredAt,
      firstContact,
      media: input.media,
      actorType: actor.kind,
      actorId: actor.id,
      actorLabel: actor.label,
    });
    for (const item of input.media ?? []) {
      await this.assets.recordDelivery({
        folder: item.folder,
        filename: item.filename,
        leadId: leadKey,
        channel: input.channel,
        sentAt: occurredAt,
      }, actor);
    }
    const previous = lead.status;
    if (direction === 'outbound') {
      lead.lastContactedAt = occurredAt;
      if (lead.status === 'assigned') lead.status = 'contacted';
    }
    if (direction === 'inbound' && lead.status === 'contacted') lead.status = 'replied';
    await lead.save();
    await this.rememberStatus(id, previous, lead.status, actor, { via: 'message', direction });
    if (firstContact && limit) limit = { ...limit, used: limit.used + 1, remaining: Math.max(limit.remaining - 1, 0) };
    return { message: this.presentMessage(message.toObject() as unknown as Record<string, unknown>), lead: this.present(lead, actor), firstContact, limit: limit ?? null };
  }

  async setDoNotContact(id: string, input: DoNotContactDto, actor: Actor) {
    const lead = await this.findOne(id);
    if (input.doNotContact && !input.reason?.trim()) {
      throw new BadRequestException('reason is required when doNotContact is true');
    }
    const reason = input.reason?.trim();
    await this.leadModel.updateOne(
      { _id: lead._id },
      input.doNotContact
        ? { $set: { doNotContact: true, doNotContactReason: reason, doNotContactAt: new Date() } }
        : { $set: { doNotContact: false }, $unset: { doNotContactReason: 1, doNotContactAt: 1 } },
    ).exec();
    await this.audit.record({
      action: 'lead.do_not_contact',
      actor,
      targetType: 'lead',
      targetId: id,
      metadata: { doNotContact: input.doNotContact, reason: reason ?? null },
    });
    return this.view(id, actor);
  }

  async addCommercial(id: string, kind: 'quote' | 'order', input: CreateCommercialDto, actor: Actor) {
    const lead = await this.findOne(id);
    const lines = input.lines.map((line) => ({
      product: line.product.trim(),
      quantity: line.quantity,
      unitPrice: line.unitPrice,
    }));
    if (lines.some((line) => !line.product)) throw new BadRequestException('Each line needs a product');
    const created = await this.commercialModel.create({
      leadId: lead._id.toString(),
      kind,
      currency: input.currency.toUpperCase(),
      lines,
      total: commercialTotal(lines),
      note: input.note?.trim() || undefined,
      actorType: actor.kind,
      actorId: actor.id,
      actorLabel: actor.label,
    });
    if (kind === 'order') await this.recomputeOrderValue(lead);
    return created;
  }

  listCommercial(id: string, kind: 'quote' | 'order') {
    return this.findOne(id).then(() => this.commercialModel.find({ leadId: id, kind }).sort({ createdAt: -1 }).exec());
  }

  async statusHistory(id: string) {
    await this.findOne(id);
    return this.statusModel.find({ leadId: id }).sort({ at: 1 }).lean().exec();
  }

  async mediaSent(id: string) {
    await this.findOne(id);
    return this.assets.deliveriesForLead(id);
  }

  async listMessages(id: string) {
    await this.findOne(id);
    const messages = await this.messageModel.find({ leadId: id }).sort({ occurredAt: 1 }).lean().exec();
    return messages.map((message) => this.presentMessage(message as unknown as Record<string, unknown>));
  }

  async findForDailyOutreach() {
    return this.leadModel
      .find({ status: { $in: ['qualified', 'drafted', 'approved'] } })
      .sort({ score: -1, createdAt: 1 })
      .exec();
  }

  async getSentTodayCount() {
    const { start, end } = zonedDayRange();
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

  async fillBlanks(id: string, input: MappedLead) {
    const lead = await this.findOne(id);
    if (lead.status !== 'new' && lead.status !== 'qualified') return [] as string[];
    const filled: string[] = [];
    const phone = lead.phone || input.phone;
    const whatsapp = lead.whatsapp || input.whatsapp;
    const instagramUrl = lead.instagramUrl || input.instagram;
    const website = lead.website || input.website;
    const email = lead.email || input.email;
    const placeId = lead.placeId || input.placeId;
    const mapsUrl = lead.googleMapsUrl || input.mapsUrl;
    const countryCode = lead.countryCode || input.countryCode;
    const identity = inspectIdentity({ phone, whatsapp, instagramUrl, website, email, placeId, mapsUrl, countryCode });
    if (identity.errors.length) return filled;
    if ((await this.findMatches(identity, id)).length) return filled;

    const update = this.identityUpdate(identity);
    const take = (key: string, current: string | undefined, incoming: string | undefined, label: string) => {
      if (current || !this.blank(incoming)) return;
      this.putRaw(update, key, incoming);
      filled.push(label);
    };
    take('phone', lead.phone, input.phone, 'phone');
    take('whatsapp', lead.whatsapp, input.whatsapp, 'whatsapp');
    take('instagramUrl', lead.instagramUrl, input.instagram, 'instagram');
    take('website', lead.website, input.website, 'website');
    take('email', lead.email, input.email, 'email');
    take('profileUrl', lead.profileUrl, input.profileUrl, 'profileUrl');
    take('googleMapsUrl', lead.googleMapsUrl, input.mapsUrl, 'mapsUrl');
    take('address', lead.address, input.address, 'address');
    take('city', lead.city, input.city, 'city');
    take('country', lead.country, input.country, 'country');
    take('countryCode', lead.countryCode, input.countryCode, 'countryCode');
    take('state', lead.state, input.state, 'state');
    take('street', lead.street, input.street, 'street');
    take('imageUrl', lead.imageUrl, input.imageUrl, 'imageUrl');
    take('searchString', lead.searchString, input.searchString, 'searchString');
    take('customerType', lead.customerType, input.customerType, 'customerType');
    if (!lead.categories?.length && input.categories?.length) {
      update.$set.categories = input.categories;
      filled.push('categories');
    }
    if (!lead.location && input.location) {
      update.$set.location = input.location;
      filled.push('location');
    }
    if (!lead.openingHours?.length && input.openingHours?.length) {
      update.$set.openingHours = input.openingHours;
      filled.push('openingHours');
    }
    if (!lead.scrapedAt && input.scrapedAt) {
      const scrapedAt = this.parsedDate(input.scrapedAt);
      if (scrapedAt) {
        update.$set.scrapedAt = scrapedAt;
        filled.push('scrapedAt');
      }
    }
    if (!lead.type && input.customerType) {
      update.$set.type = input.customerType;
      if (!filled.includes('customerType')) filled.push('customerType');
    }
    if (!lead.note && input.notes) {
      update.$set.note = input.notes;
      filled.push('notes');
    }
    if (lead.rating === undefined && typeof input.rating === 'number') {
      update.$set.rating = input.rating;
      filled.push('rating');
    }
    if (lead.reviewCount === undefined && typeof input.reviewCount === 'number') {
      update.$set.reviewCount = input.reviewCount;
      filled.push('reviewCount');
    }
    const handle = identity.instagramHandle;
    if (handle && lead.businessName === handle && input.businessName && input.businessName !== handle) {
      update.$set.businessName = input.businessName;
      filled.push('name');
    }
    if (!filled.length) return filled;
    await this.leadModel.updateOne({ _id: lead._id }, this.compactUpdate(update)).exec();
    return filled;
  }

  private present(lead: LeadDocument | Record<string, unknown>, actor: Actor) {
    const plain = (typeof (lead as LeadDocument).toObject === 'function'
      ? (lead as LeadDocument).toObject()
      : { ...lead }) as Record<string, unknown>;
    return actor.role === 'viewer' ? maskLead(plain) : plain;
  }

  private mapsDetails(input: IngestLead) {
    const scrapedAt = this.parsedDate(input.scrapedAt);
    const searchString = this.blank(input.searchString);
    return {
      ...(input.categories?.length ? { categories: input.categories } : {}),
      ...(input.location ? { location: input.location } : {}),
      ...(input.openingHours?.length ? { openingHours: input.openingHours } : {}),
      ...(searchString ? { searchString } : {}),
      ...(scrapedAt ? { scrapedAt } : {}),
    };
  }

  private parsedDate(value?: string) {
    if (!value) return undefined;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }

  private identityFields(identity: LeadIdentity) {
    return {
      ...(identity.phoneE164 ? { phoneE164: identity.phoneE164 } : {}),
      ...(identity.whatsappE164 ? { whatsappE164: identity.whatsappE164 } : {}),
      ...(identity.instagramHandle ? { instagramHandle: identity.instagramHandle } : {}),
      ...(identity.websiteDomain ? { websiteDomain: identity.websiteDomain } : {}),
      ...(identity.domain ? { domain: identity.domain } : {}),
      ...(identity.facebookPath ? { facebookPath: identity.facebookPath } : {}),
      ...(identity.email ? { email: identity.email } : {}),
      ...(identity.placeId ? { placeId: identity.placeId } : {}),
      hasPlaceId: Boolean(identity.placeId),
      ...(identity.phoneKeys.length ? { phoneKeys: identity.phoneKeys } : {}),
      dedupeKeys: identity.dedupeKeys,
      dedupeConflict: false,
    };
  }

  private identityUpdate(identity: LeadIdentity) {
    const $set: Record<string, unknown> = {
      dedupeKeys: identity.dedupeKeys,
      dedupeConflict: false,
      hasPlaceId: Boolean(identity.placeId),
    };
    const $unset: Record<string, 1> = {};
    const put = (key: string, value?: string) => {
      if (value) $set[key] = value;
      else $unset[key] = 1;
    };
    put('phoneE164', identity.phoneE164);
    put('whatsappE164', identity.whatsappE164);
    put('instagramHandle', identity.instagramHandle);
    put('websiteDomain', identity.websiteDomain);
    put('domain', identity.domain);
    put('facebookPath', identity.facebookPath);
    put('email', identity.email);
    put('placeId', identity.placeId);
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

  private async linkRelated(lead: LeadDocument, related: LeadDocument[], identity: LeadIdentity) {
    if (!related.length) return;
    const id = lead._id.toString();
    const chain = identity.chainHost ?? identity.domain;
    const website = related.filter((item) => relatedFields(item, identity).includes('website'));
    const phoneOnly = related.filter((item) => !relatedFields(item, identity).includes('website'));
    const ids = related.map((item) => item._id.toString());
    await this.leadModel.updateOne(
      { _id: lead._id },
      { $addToSet: { relatedLeadIds: { $each: ids } }, ...(website.length && chain ? { $set: { chainDomain: chain } } : {}) },
    ).exec();
    if (website.length && chain) {
      await this.leadModel.updateMany(
        { _id: { $in: website.map((item) => item._id) } },
        { $addToSet: { relatedLeadIds: id }, $set: { chainDomain: chain } },
      ).exec();
    }
    if (phoneOnly.length) {
      await this.leadModel.updateMany(
        { _id: { $in: phoneOnly.map((item) => item._id) } },
        { $addToSet: { relatedLeadIds: id } },
      ).exec();
    }
  }

  private async findMatches(identity: LeadIdentity, exceptId?: string) {
    const clauses = matchFilter(identity);
    if (!clauses.length) return [];
    return this.leadModel.find({ $or: clauses, ...(exceptId ? { _id: { $ne: exceptId } } : {}) }).exec();
  }

  private summaries(matches: LeadDocument[], identity: LeadIdentity): MatchSummary[] {
    return matches.map((lead) => ({
      id: lead._id.toString(),
      businessName: lead.businessName,
      status: lead.status,
      matchedOn: matchedFields(lead, identity),
    }));
  }

  private duplicateResult(matches: LeadDocument[], identity: LeadIdentity): IngestResult {
    const summaries = this.summaries(matches, identity);
    const primary = summaries.find((item) => item.matchedOn.length) ?? summaries[0];
    return {
      outcome: 'duplicate',
      leadId: primary?.id ?? '',
      matchedOn: primary?.matchedOn ?? [],
      field: primary?.matchedOn[0],
      matches: summaries,
    };
  }

  private async rememberStatus(
    id: string,
    from: string | undefined,
    to: string,
    actor?: Actor,
    extra?: { lostReason?: string; via?: string; direction?: string },
  ) {
    if (from === to) return;
    await this.statusModel.create({
      leadId: id,
      from: from || undefined,
      to,
      at: new Date(),
      actorType: actor?.kind ?? 'system',
      actorId: actor?.id ?? 'system',
      actorLabel: actor?.label ?? 'system',
      lostReason: extra?.lostReason,
    });
    if (!actor || !from) return;
    await this.audit.record({
      action: 'lead.status_change',
      actor,
      targetType: 'lead',
      targetId: id,
      metadata: { from, to, via: extra?.via ?? null, direction: extra?.direction ?? null, lostReason: extra?.lostReason ?? null },
    });
  }

  private presentMessage(message: Record<string, unknown>) {
    const direction = typeof message.direction === 'string' ? canonicalDirection(message.direction) ?? message.direction : message.direction;
    return { ...message, direction };
  }

  private async firstContactUsage(channel: string, now = new Date()) {
    const { start, end } = zonedDayRange(now);
    const used = await this.messageModel.countDocuments({
      channel,
      firstContact: true,
      occurredAt: { $gte: start, $lt: end },
    }).exec();
    const limit = firstContactLimit(channel);
    return { channel, limit, used, remaining: Math.max(limit - used, 0), date: zonedDateKey(now) };
  }

  private async recomputeOrderValue(lead: LeadDocument) {
    const orders = await this.commercialModel.find({ leadId: lead._id.toString(), kind: 'order' }).lean().exec();
    const total = Math.round((orders.reduce((sum, order) => sum + order.total, 0) + Number.EPSILON) * 100) / 100;
    const currencies = [...new Set(orders.map((order) => order.currency))];
    lead.orderValue = total;
    lead.orderCurrency = currencies.length === 1 ? currencies[0] : currencies.length ? 'MIXED' : undefined;
    await lead.save();
  }

  private conflict(matches: LeadDocument[], identity: LeadIdentity, action: 'create' | 'enrich' = 'create') {
    const fields = [...new Set(matches.flatMap((match) => matchedFields(match, identity)))];
    return new ConflictException({
      message: action === 'enrich'
        ? `This contact already belongs to another lead${fields.length ? ` (${fields.join(', ')})` : ''}`
        : 'Lead already exists',
      matches: this.summaries(matches, identity),
    });
  }

  private isDuplicateKey(error: unknown) {
    return typeof error === 'object' && error !== null && (error as { code?: number }).code === 11000;
  }

  private blank(value?: string | null) {
    const trimmed = value?.trim();
    return trimmed ? trimmed : undefined;
  }
}
