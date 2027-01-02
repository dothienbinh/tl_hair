import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException, OnModuleInit, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AiService } from '../ai/ai.service';
import { ApifyService, DEFAULT_APIFY_SEARCH_STRINGS } from '../apify/apify.service';
import { AssetsService } from '../assets/assets.service';
import { AuditService } from '../audit/audit.service';
import type { Actor } from '../auth/roles';
import { canEnrichLead, canTransition, LEAD_SKIP_REASONS, LEAD_STATUSES } from '../common/constants';
import { zonedDateKey, zonedDayRange } from '../common/zoned-day';
import { inspectIdentity, matchFilter, matchedFields, normalizePlaceId, relatedFields, type LeadIdentity } from '../identity/dedupe';
import { maskLead } from '../identity/privacy';
import { describeWebsite } from '../identity/website';
import type { MappedLead } from '../imports/mapped-lead';
import { canonicalDirection, commercialTotal } from './commerce';
import { CheckLeadQueryDto } from './dto/check-lead-query.dto';
import { CreateCommercialDto } from './dto/create-commercial.dto';
import { CreateLeadDto } from './dto/create-lead.dto';
import { DoNotContactDto } from './dto/do-not-contact.dto';
import { LogMessageDto } from './dto/log-message.dto';
import { UpdateLeadContactDto } from './dto/update-lead-contact.dto';
import { UpdateLeadNoteDto } from './dto/update-lead-note.dto';
import { UpdateLeadStatusDto } from './dto/update-lead-status.dto';
import { hasUsableChannel } from './contact-presence';
import { firstContactLimit, isFirstContactChannel } from './first-contact';
import { normalizeCountry } from './country.util';
import { normalizeLeadPage } from './lead-list-query';
import { DEFAULT_DUPLICATE_RULES, DEFAULT_SCORE_WEIGHTS, isSuitableCustomerType, normalizeMatchName, scoreInputFromRecord, scoreLead, type ScoreInput } from '../system-record/rules';
import { CommercialDocumentRecord } from './schemas/commercial.schema';
import { CrawlHistory } from './schemas/crawl-history.schema';
import { CrawlSettings } from './schemas/crawl-settings.schema';
import { Lead, LeadDocument } from './schemas/lead.schema';
import { MessageLog } from './schemas/message-log.schema';
import { StatusEvent } from './schemas/status-event.schema';
import { ScoreEvent } from './schemas/score-event.schema';
import { User } from '../auth/schemas/user.schema';
import { ApiKey } from '../auth/schemas/api-key.schema';
import { isNoOpStatusChange } from './status-history.util';
import { SALES_TRACKING } from './sales-tracking.config';
import { LeadContact, LeadDuplicateLink, MessageTemplate, Setting } from '../system-record/schemas';
import { withRenderedBody } from '../system-record/contact-footer';
import { createStartupIndexes } from '../migrations/startup-indexes';
import { Quote } from '../pricing/pricing.schemas';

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
  | { outcome: 'added'; leadId: string; lead: LeadDocument; suspectedDuplicateOf?: string }
  | { outcome: 'duplicate'; leadId: string; matchedOn: string[]; field?: string; matches: MatchSummary[] }
  | { outcome: 'error'; reason: string };

@Injectable()
export class LeadsService implements OnModuleInit {
  constructor(
    @InjectModel(Lead.name) private readonly leadModel: Model<Lead>,
    @InjectModel(CrawlSettings.name) private readonly crawlSettingsModel: Model<CrawlSettings>,
    @InjectModel(CrawlHistory.name) private readonly crawlHistoryModel: Model<CrawlHistory>,
    @InjectModel(MessageLog.name) private readonly messageModel: Model<MessageLog>,
    @InjectModel(StatusEvent.name) private readonly statusModel: Model<StatusEvent>,
    @InjectModel(CommercialDocumentRecord.name) private readonly commercialModel: Model<CommercialDocumentRecord>,
    @InjectModel(Setting.name) private readonly settingsModel: Model<Setting>,
    @InjectModel(LeadContact.name) private readonly leadContactModel: Model<LeadContact>,
    @InjectModel(LeadDuplicateLink.name) private readonly duplicateLinkModel: Model<LeadDuplicateLink>,
    @InjectModel(MessageTemplate.name) private readonly templateModel: Model<MessageTemplate>,
    private readonly ai: AiService,
    private readonly apify: ApifyService,
    private readonly assets: AssetsService,
    private readonly audit: AuditService,
    @Optional() @InjectModel(ScoreEvent.name) private readonly scoreEventModel?: Model<ScoreEvent>,
    @Optional() @InjectModel(User.name) private readonly userModel?: Model<User>,
    @Optional() @InjectModel(ApiKey.name) private readonly apiKeyModel?: Model<ApiKey>,
    @Optional() @InjectModel(Quote.name) private readonly quoteModel?: Model<Quote>,
  ) {}

  async onModuleInit() {
    // Create additive indexes only; do not drop operator-managed indexes during startup.
    await createStartupIndexes([this.leadModel, this.messageModel, this.crawlHistoryModel]);
  }

  async releaseAllSales(actor: Actor): Promise<{ releasedCount: number }> {
    const salesUsers = this.userModel ? await this.userModel.find({ role: 'sales_lead' }).select('_id').lean().exec() : [];
    const userIds = salesUsers.map((user) => String(user._id));
    const salesKeys = this.apiKeyModel ? await this.apiKeyModel.find({ $or: [{ role: 'sales_lead' }, { linkedUserId: { $in: userIds } }] }).select('_id').lean().exec() : [];
    const actorIds = [...userIds, ...salesKeys.map((key) => String(key._id))];
    if (!actorIds.length) {
      await this.audit.record({ action: 'lead.release_all_sales', actor, targetType: 'lead', targetId: 'sales-assignments', metadata: { releasedCount: 0 } });
      return { releasedCount: 0 };
    }
    const selector = { $or: [
      { ownerId: { $in: actorIds } }, { assignedTo: { $in: actorIds } }, { holdBy: { $in: actorIds } },
    ] };
    const result = await this.leadModel.updateMany(selector, { $unset: {
      ownerId: 1, ownerLabel: 1, assignedTo: 1, assignedToLabel: 1,
      holdBy: 1, holdByLabel: 1, holdUntil: 1, holdClaimedAt: 1,
    } }).exec();
    const releasedCount = result.modifiedCount ?? 0;
    await this.audit.record({ action: 'lead.release_all_sales', actor, targetType: 'lead', targetId: 'sales-assignments', metadata: { releasedCount } });
    return { releasedCount };
  }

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
      throw new ConflictException({ message: 'Khách hàng đã tồn tại', matches: result.matches });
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
    identity.facebookPath = describeWebsite(input.facebook).facebookPath ?? identity.facebookPath;
    const nameMatchKey = normalizeMatchName(name);
    const hits = await this.findMatches(identity, undefined, nameMatchKey);
    const duplicateRules = await this.getDuplicateRules();
    const duplicates = hits.filter((lead) => this.matchesDuplicate(lead, identity, nameMatchKey, duplicateRules).duplicate);
    if (duplicates.length) return this.duplicateResult(duplicates, identity, nameMatchKey);
    const identifierFree = !identity.phoneE164 && !identity.whatsappE164 && !identity.instagramHandle
      && !identity.placeId && !identity.websiteDomain;
    let suspectedMatch: LeadDocument | null = null;
    if (identifierFree && this.blank(input.city)) {
      const candidates = await this.leadModel.find({ nameMatchKey }).select('_id city').limit(100).exec();
      suspectedMatch = candidates.find((candidate) => normalizeMatchName(candidate.city) === normalizeMatchName(input.city)) ?? null;
    }
    const related = hits.filter((lead) => relatedFields(lead, identity).length > 0);
    const categoryLabel = this.blank(input.type);
    const customerType = this.blank(input.customerType) ?? categoryLabel;
    const potentialScore = await this.scorePotential({ phone: identity.phoneE164, whatsapp: identity.whatsappE164, instagram: identity.instagramHandle,
      website: identity.websiteDomain, email: identity.email, address: input.address, facebook: identity.facebookPath ?? this.blank(input.facebook),
      suitableCustomerType: isSuitableCustomerType(customerType, categoryLabel) });
    try {
      const created = await this.leadModel.create({
        businessName: name,
        nameMatchKey,
        score: potentialScore,
        potentialScore,
        country: this.blank(input.country),
        city: this.blank(input.city),
        market: this.blank(input.market),
        state: this.blank(input.state),
        type: categoryLabel ?? customerType,
        customerType,
        instagramUrl: this.blank(input.instagramUrl) ?? this.blank(input.instagram) ?? (identity.instagramHandle ? `https://www.instagram.com/${identity.instagramHandle}/` : undefined),
        facebook: describeWebsite(input.facebook).facebookPath ?? this.blank(input.facebook),
        facebookPath: describeWebsite(input.facebook).facebookPath,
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
        rating: input.rating ?? (input as IngestLead & { totalScore?: number }).totalScore,
        reviewsCount: input.reviewsCount ?? input.reviewCount,
        reviewCount: input.reviewsCount ?? input.reviewCount,
        ...this.mapsDetails(input),
        note: this.blank(input.notes) ?? this.blank(input.note),
        source: this.blank(input.source) ?? this.blank(input.sourceActor) ?? (actor?.kind === 'bot' ? 'bot' : 'manual'),
        sourceActor: this.blank(input.sourceActor),
        sourceRunId: this.blank(input.sourceRunId),
        ...this.identityFields(identity),
        ...(suspectedMatch ? { suspectedDuplicate: true, suspectedDuplicateOf: suspectedMatch._id.toString(), suspectedDuplicateCriteria: ['name', 'city'] } : {}),
        ...(actor ? { lastUpdatedBy: this.updatedBy(actor) } : {}),
      });
      await this.linkRelated(created, related, identity);
      await this.rememberStatus(created._id.toString(), undefined, 'new', actor);
      return { outcome: 'added', leadId: created._id.toString(), lead: created, ...(suspectedMatch ? { suspectedDuplicateOf: suspectedMatch._id.toString() } : {}) };
    } catch (error) {
      if (!this.isDuplicateKey(error)) throw error;
      const again = (await this.findMatches(identity, undefined, nameMatchKey)).filter((lead) => this.matchesDuplicate(lead, identity, nameMatchKey, duplicateRules).duplicate);
      if (!again.length) throw error;
      return this.duplicateResult(again, identity, nameMatchKey);
    }
  }

  async check(query: CheckLeadQueryDto) {
    const phone = this.blank(query.phone);
    const instagram = this.blank(query.instagram);
    const website = this.blank(query.website);
    const placeId = this.blank(query.placeId);
    if (!phone && !instagram && !website && !placeId && !query.businessName?.trim()) {
      throw new BadRequestException('Cần cung cấp tên khách, số điện thoại, Instagram, website hoặc mã Google Maps để kiểm tra');
    }
    const identity = inspectIdentity({ phone, instagram, website, placeId });
    if (identity.errors.length) throw new BadRequestException(identity.errors[0].message);
    const nameMatchKey = normalizeMatchName(query.businessName);
    const duplicateRules = await this.getDuplicateRules();
    const matches = (await this.findMatches(identity, undefined, nameMatchKey)).filter((lead) => this.matchesDuplicate(lead, identity, nameMatchKey, duplicateRules).duplicate);
    return {
      normalized: {
        phone: identity.phoneE164 ?? null,
        instagram: identity.instagramHandle ?? null,
        website: identity.websiteDomain ?? null,
        placeId: identity.placeId ?? null,
      },
      duplicate: matches.length > 0,
      matches: matches.map((lead) => ({
        id: lead._id.toString(), businessName: lead.businessName, status: lead.status,
        matchedOn: this.matchesDuplicate(lead, identity, nameMatchKey).matchedOn,
      })),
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

  async getCrawlHistory(limit = 50, skip = 0) {
    const safeLimit = Number.isFinite(limit) ? Math.min(Math.max(Math.floor(limit), 1), 200) : 50;
    const safeSkip = Number.isFinite(skip) ? Math.max(Math.floor(skip), 0) : 0;
    return this.crawlHistoryModel.find().sort({ startedAt: -1, _id: 1 }).skip(safeSkip).limit(safeLimit).exec();
  }

  async getCrawlSettings() {
    return { searchStringsArray: await this.getConfiguredCrawlSearchStrings() };
  }

  async updateCrawlSettings(searchStringsArray: string[]) {
    const cleaned = searchStringsArray.map((item) => item.trim()).filter(Boolean);
    if (!cleaned.length) {
      throw new BadRequestException('Cần có ít nhất một từ khóa tìm kiếm');
    }
    if (cleaned.length > 30) {
      throw new BadRequestException('Tối đa 30 từ khóa tìm kiếm');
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
      const oldScore = Number(lead.potentialScore ?? lead.score ?? 0);
      lead.type = qualification.businessType ?? lead.type;
      lead.score = Number(qualification.score ?? lead.score ?? 0);
      lead.potentialScore = lead.score;
      lead.priceType = qualification.priceType ?? lead.priceType;
      lead.outreachAngle = qualification.outreachAngle ?? lead.outreachAngle;
      lead.outreachEntryMethod = 'ai_scoring';
      lead.note = qualification.reason ?? lead.note;
      this.markUpdated(lead, { kind: 'bot', id: 'system', role: 'lead_finder', scopes: [], label: 'Hệ thống' });
      await lead.save();
      await this.recordScoreChange(lead._id.toString(), oldScore, lead.potentialScore, { kind: 'bot', id: 'system', role: 'lead_finder', scopes: [], label: 'Hệ thống' });
      scored.push(lead);
    }

    return { scored: scored.length, leads: scored };
  }

  async sendToOutreachManually(leadId: string) {
    const lead = await this.leadModel.findById(leadId).exec();
    if (!lead) {
      throw new NotFoundException('Không tìm thấy khách hàng');
    }
    const qualification = await this.ai.qualifyLead(lead.toObject());
    lead.type = qualification.businessType ?? lead.type;
    lead.score = Number(qualification.score ?? lead.score ?? 0);
    lead.priceType = qualification.priceType ?? lead.priceType;
    lead.outreachAngle = qualification.outreachAngle ?? lead.outreachAngle;
    lead.outreachEntryMethod = 'manual_transfer';
    lead.note = qualification.reason ?? lead.note;
    await lead.save();
    return lead;
  }

  async draftMessage(leadId: string, channel = 'instagram') {
    const lead = await this.leadModel.findById(leadId).exec();
    const message = await this.ai.generateOutreachMessage(lead.toObject(), channel);
    lead.messageDraft = message;
    await lead.save();
    return lead;
  }

  async updateMessageDraft(leadId: string, messageDraft: string) {
    const lead = await this.leadModel.findById(leadId).exec();
    if (!lead) {
      throw new NotFoundException('Không tìm thấy khách hàng');
    }
    if (lead.status === 'contacted') {
      throw new BadRequestException('Không thể sửa nội dung sau khi đã gửi tin');
    }

    lead.messageDraft = messageDraft;
    await lead.save();
    return lead;
  }

  async draftMessagesForQualified(limit = 50, channel = 'instagram') {
    const leads = await this.sortedNewLeads({ doNotContact: { $ne: true }, hiddenAsDuplicate: { $ne: true } }, limit);
    const drafted = [];

    for (const lead of leads) {
      drafted.push(await this.draftMessage(lead._id.toString(), channel));
    }

    return { drafted: drafted.length, leads: drafted };
  }

  async findAll(filter: {
    status?: string; limit?: number; skip?: number; page?: number; phoneReview?: boolean;
    sort?: string; notMessaged?: boolean; includeDoNotContact?: boolean; duplicates?: string; duplicateOnlyAlias?: boolean; includeDuplicates?: boolean;
    market?: string; source?: string; type?: string; search?: string; missing?: string;
  }, actor: Actor) {
    await this.expireHolds();
    const sort = normalizeLeadSort(filter.sort);
    if (!sort) throw new BadRequestException('Tham số sort chỉ nhận score_desc, createdAt_asc, createdAt_desc, oldest hoặc newest');
    const duplicates = filter.duplicates ?? (filter.duplicateOnlyAlias ? 'only' : filter.includeDuplicates ? 'include' : undefined);
    if (duplicates !== undefined && !['hide', 'include', 'only'].includes(duplicates)) {
      throw new BadRequestException('Tham số duplicates chỉ nhận hide, include hoặc only');
    }
    const notMessaged = filter.notMessaged === true;
    const query: Record<string, any> = filter.status ? { status: filter.status } : {};
    if (actor.role === 'sales_lead') {
      const identityIds = await this.actorIdentityIds(actor);
      const queue = await this.currentQueue(actor);
      const visible: Record<string, unknown>[] = [
        { ownerId: { $in: identityIds } }, { holdBy: { $in: identityIds } },
        { contacted_by: { $in: identityIds } }, { skippedBy: { $in: identityIds } }, { skipQuotaBy: { $in: identityIds } }, { skipAccessBy: { $in: identityIds } },
      ];
      if (queue.leads.length) visible.push({ _id: { $in: queue.leads.map((lead) => lead._id) } });
      const and: Record<string, unknown>[] = query.$and ?? [];
      and.push({ $or: visible }); query.$and = and;
    }
    if (notMessaged) query.status = 'new';
    if ((notMessaged || query.status === 'new') && !filter.includeDoNotContact) query.doNotContact = { $ne: true };
    const duplicateMode = duplicates ?? 'hide';
    if (duplicateMode === 'only') {
      const andFilters: Record<string, unknown>[] = query.$and ?? [];
      const duplicateFilter = { $or: [{ hiddenAsDuplicate: true }, { suspectedDuplicate: true }] };
      if (andFilters.length) { andFilters.push(duplicateFilter); query.$and = andFilters; }
      else query.$or = duplicateFilter.$or;
    } else if (duplicateMode === 'hide') {
      const andFilters: Record<string, unknown>[] = query.$and ?? [];
      andFilters.push({ $or: [
        { hiddenAsDuplicate: { $ne: true }, suspectedDuplicate: { $ne: true } },
        { ownerId: { $in: actor.role === 'sales_lead' ? await this.actorIdentityIds(actor) : [actor.id] } },
        { holdBy: { $in: actor.role === 'sales_lead' ? await this.actorIdentityIds(actor) : [actor.id] } },
      ] });
      query.$and = andFilters;
    }
    if (filter.phoneReview) query.phoneNeedsReview = true;
    const andFilters: Record<string, unknown>[] = query.$and ?? [];
    for (const [key, value] of [['market', filter.market], ['source', filter.source], ['type', filter.type]] as const) {
      if (!value?.trim()) continue;
      if (key === 'type') andFilters.push({ $or: [{ type: value.trim() }, { customerType: value.trim() }] });
      else query[key] = value.trim();
    }
    if (filter.search?.trim()) {
      const escaped = filter.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escaped, $options: 'i' };
      andFilters.push({ $or: [{ businessName: regex }, { city: regex }, { phone: regex }, { instagramHandle: regex }] });
    }
    if (filter.missing?.trim()) {
      const missingQuery = this.missingFieldQuery(filter.missing);
      if (missingQuery) andFilters.push(missingQuery);
    }
    if (andFilters.length) query.$and = andFilters;
    const { limit, skip: normalizedSkip } = normalizeLeadPage(filter.limit, filter.skip ?? (filter.page ? (filter.page - 1) * (filter.limit ?? 100) : 0));
    const skip = normalizedSkip;
    const fields = '_id businessName nameMatchKey country countryCode city state type customerType phone whatsapp instagramUrl instagramHandle whatsappE164 phoneE164 phoneNeedsReview potentialScore score status duplicateMatches doNotContact ownerId ownerLabel holdBy holdByLabel holdUntil createdAt updatedAt contactedChannels website email source rating reviewsCount reviewCount hiddenAsDuplicate duplicateOf suspectedDuplicate suspectedDuplicateOf suspectedDuplicateCriteria firstContactAt lastContactedAt';
    let leads: any[];
    if (notMessaged || sort === 'score_desc') {
      const lookup = notMessaged ? [{ $lookup: { from: this.messageModel.collection.name, let: { leadId: { $toString: '$_id' } }, pipeline: [
        { $match: { $expr: { $and: [{ $eq: ['$leadId', '$$leadId'] }, { $in: ['$direction', ['outbound', 'sent']] }] } } },
        { $limit: 1 }, { $project: { _id: 1 } },
      ], as: '_outbound' } }, { $match: { _outbound: { $eq: [] } } }] : [];
      const pipeline: any[] = [{ $match: query }, ...lookup];
      if (sort === 'score_desc') pipeline.push(
        { $addFields: { _sortPotential: { $ifNull: ['$potentialScore', '$score'] }, _sortReviews: { $ifNull: ['$reviewsCount', { $ifNull: ['$reviewCount', -1] }] } } },
        { $sort: { _sortPotential: -1, createdAt: -1, _sortReviews: -1, businessName: 1, _id: 1 } },
      );
      else pipeline.push({ $sort: mongoLeadSort(sort) });
      pipeline.push({ $skip: skip }, { $limit: limit }, { $unset: ['_sortPotential', '_sortReviews', '_outbound'] }, { $project: Object.fromEntries(fields.split(' ').map((field) => [field, 1])) });
      leads = await this.leadModel.aggregate(pipeline).collation({ locale: 'vi' }).exec();
    } else {
      leads = await this.leadModel.find(query).select(fields).sort(mongoLeadSort(sort)).skip(skip).limit(limit).lean().exec();
    }
    const result = await this.presentListWithDuplicates(leads, actor);
    const queueIds = new Set((await this.currentQueue(actor)).leads.map((lead) => String(lead._id)));
    const claimable = result.map((lead) => { const row = lead as Record<string, unknown>; const eligibleAdmin = actor.role === 'admin' && row.status === 'new' && row.doNotContact !== true && !row.ownerId && !row.holdBy && row.hiddenAsDuplicate !== true; const inQueue = queueIds.has(String(row._id)); return { ...row, inQueue, canClaim: eligibleAdmin || inQueue }; });
    return this.decorateLeadRows(claimable as any[]);
  }

  async findMissingPage(actor: Actor, missing: string[], options: { page?: number; limit?: number; search?: string; status?: string } = {}) {
    const page = Math.max(1, Math.floor(options.page ?? 1));
    const limit = Math.max(1, Math.min(100, Math.floor(options.limit ?? 50)));
    const query: Record<string, unknown> = {};
    if (options.status) query.status = options.status;
    if (options.search?.trim()) query.businessName = { $regex: options.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    const blank = (field: string) => ({ $or: [{ [field]: { $exists: false } }, { [field]: null }, { [field]: '' }] });
    const missingQueries = missing.map((field) => {
      if (field === 'ig') return { $and: [blank('instagramUrl'), blank('instagramHandle')] };
      if (field === 'phone') return blank('phoneE164');
      if (field === 'whatsapp') return { $and: [blank('phoneE164'), blank('whatsappE164')] };
      return blank(field);
    });
    if (missingQueries.length) query.$or = missingQueries;
    const total = await this.leadModel.countDocuments(query).exec();
    const rows = await this.leadModel.aggregate([
      { $match: query },
      { $addFields: { _statusOrder: { $indexOfArray: [['new', 'contacted', 'replied', 'interested', 'won', 'lost', 'skipped'], '$status'] } } },
      { $sort: { _statusOrder: 1, createdAt: -1, _id: 1 } }, { $skip: (page - 1) * limit }, { $limit: limit }, { $project: { _statusOrder: 0 } },
    ]).exec();
    const items: Array<Record<string, any>> = await this.presentListWithDuplicates(rows, actor);
    const contacts = await this.secondaryContactsFor(items.map((item) => String(item._id)));
    for (const item of items) item.secondaryContacts = contacts.get(String(item._id)) ?? [];
    return { items, total, page, limit };
  }

  async currentQueue(actor: Actor, requestedLimit?: number) {
    await this.expireHolds();
    const now = this.now();
    const usage = await this.firstContactUsage('instagram', now, this.ownerId(actor));
    const admin = actor.role === 'admin';
    const limit = admin
      ? Math.min(Math.max(Number.isFinite(requestedLimit) ? Math.floor(requestedLimit!) : 20, 1), 100)
      : usage.remaining;
    const leads = limit > 0 ? await this.sortedNewLeads({
      status: 'new', doNotContact: { $ne: true }, hiddenAsDuplicate: { $ne: true },
      $and: [
        { $or: [{ ownerId: { $exists: false } }, { ownerId: null }, { ownerId: '' }] },
        { $or: [{ holdBy: { $exists: false } }, { holdBy: null }, { holdBy: '' }, { holdUntil: { $lte: now } }] },
      ],
    }, limit) : [];
    const queueLeads = await this.decorateLeadRows(leads.map((lead) => ({ ...lead, rating: lead.rating ?? null, reviewsCount: lead.reviewsCount ?? lead.reviewCount ?? null })));
    return { leads: queueLeads, quota: { remaining: admin ? null : usage.remaining, limit: admin ? null : usage.limit, used: admin ? null : usage.used }, remaining: admin ? null : usage.remaining, limit: admin ? null : usage.limit, used: admin ? null : usage.used };
  }

  async trackingEligibleOrder(limit = 10000) {
    await this.expireHolds();
    return this.sortedNewLeads({ status: 'new', doNotContact: { $ne: true }, hiddenAsDuplicate: { $ne: true },
      $and: [
        { $or: [{ ownerId: { $exists: false } }, { ownerId: null }, { ownerId: '' }] },
        { $or: [{ holdBy: { $exists: false } }, { holdBy: null }, { holdBy: '' }, { holdUntil: { $lte: this.now() } }] },
      ] }, limit);
  }
  async trackingDailyLimit() { return this.settingNumber(SALES_TRACKING.quotaSetting, SALES_TRACKING.fallbackDailyLimit); }
  async trackingQueue(actor: Actor) { return this.currentQueue(actor); }
  async getLinkedSalesKeys() {
    if (!this.apiKeyModel) return [];
    const keys = await this.apiKeyModel.find({}).select('_id linkedUserId name role revokedAt disabledAt').lean().exec();
    return keys.map(k => ({ id: String(k._id), linkedUserId: k.linkedUserId ? String(k.linkedUserId) : undefined, name: k.name, role: k.role, active: !k.revokedAt, disabled: Boolean(k.disabledAt) }));
  }

  async statusCounts(actor?: Actor) {
    let visibility: Record<string, unknown> = {};
    if (actor?.role === 'sales_lead') {
      const ids = await this.actorIdentityIds(actor);
      const queue = await this.currentQueue(actor);
      visibility = { $or: [{ ownerId: { $in: ids } }, { holdBy: { $in: ids } }, { contacted_by: { $in: ids } }, { _id: { $in: queue.leads.map((lead) => lead._id) } }] };
    }
    const heldFilter: Record<string, unknown> = { status: 'new', firstContactAt: { $exists: false }, holdBy: { $exists: true, $nin: [null, ''] }, holdUntil: { $gt: this.now() }, doNotContact: { $ne: true }, hiddenAsDuplicate: { $ne: true } };
    if (actor?.role === 'sales_lead') {
      heldFilter.holdBy = { $in: await this.actorIdentityIds(actor) };
    }
    const [rows, total, held, replied] = await Promise.all([
      this.leadModel.aggregate([{ $match: visibility }, { $group: { _id: '$status', count: { $sum: 1 } } }]).exec(),
      this.leadModel.countDocuments(visibility).exec(),
      this.leadModel.countDocuments(heldFilter).exec(),
      this.leadModel.countDocuments({ ...visibility, status: 'replied' }).exec(),
    ]);
    return { statuses: Object.fromEntries(rows.map((row) => [String(row._id), Number(row.count)])), total, held, replied };
  }

  async exportLeads(actor: Actor) {
    const filter: Record<string, unknown> = {};
    if (actor.role === 'sales_lead') {
      const ids = await this.actorIdentityIds(actor);
      const queue = await this.currentQueue(actor);
      filter.$or = [{ ownerId: { $in: ids } }, { holdBy: { $in: ids } }, { contacted_by: { $in: ids } }, { _id: { $in: queue.leads.map((lead) => lead._id) } }];
    }
    const leads = await this.leadModel.find(filter).sort({ createdAt: -1 }).lean().exec();
    await this.audit.record({
      action: 'export',
      actor,
      targetType: 'lead',
      metadata: { format: 'json', count: leads.length },
    });
    return leads;
  }

  async missingContact(actor: Actor, missing = 'any', limit = 200, skip = 0) {
    if (!['any', 'whatsapp', 'instagram'].includes(missing)) {
      throw new BadRequestException('Tham số missing chỉ nhận any, whatsapp hoặc instagram');
    }
    const blank = (field: string) => ({ $or: [{ [field]: { $exists: false } }, { [field]: null }, { [field]: '' }] });
    const query = missing === 'whatsapp'
      ? { $and: [blank('phoneE164'), blank('whatsappE164')] }
      : missing === 'instagram'
        ? { $and: [blank('instagramUrl'), blank('instagramHandle')] }
        : { $and: [blank('whatsappE164'), blank('phoneE164'), blank('instagramUrl'), blank('instagramHandle'), blank('website')] };
    const safeLimit = Number.isFinite(limit) ? Math.min(Math.max(Math.floor(limit), 1), 200) : 200;
    const safeSkip = Number.isFinite(skip) ? Math.max(Math.floor(skip), 0) : 0;
    const leads = await this.leadModel.find(query).sort({ businessName: 1, _id: 1 }).skip(safeSkip).limit(safeLimit).lean().exec();
    return leads.map((lead) => ({
      ...this.present(lead, actor),
      missingWhatsapp: !lead.phoneE164?.trim() && !lead.whatsappE164?.trim(),
      missingInstagram: !lead.instagramUrl?.trim() && !lead.instagramHandle?.trim(),
    }));
  }

  async firstContactLimits(actor: Actor) {
    const channels = ['whatsapp', 'instagram'] as const;
    const usage = await Promise.all(channels.map((channel) => this.firstContactUsage(channel, this.now(), this.ownerId(actor))));
    return { date: usage[0]?.date, channels: usage };
  }

  async view(id: string, actor: Actor) {
    await this.expireHolds();
    const lead = await this.findOne(id);
    if (actor.role === 'sales_lead') await this.assertSalesReadAccess(lead, actor);
    const presented = await this.presentWithDuplicates(lead, actor) as Record<string, unknown>;
    presented.secondaryContacts = (await this.secondaryContactsFor([id])).get(id) ?? [];
    const updatedBy = presented.lastUpdatedBy as { actorType?: string; actorId?: string; actorLabel?: string } | undefined;
    if (updatedBy) updatedBy.actorLabel = await this.resolveStoredActorLabel(updatedBy.actorType, updatedBy.actorId, updatedBy.actorLabel);
    const queueIds = new Set((await this.currentQueue(actor)).leads.map((item) => String(item._id)));
    presented.inQueue = queueIds.has(id);
    presented.canClaim = actor.role === 'admin'
      ? lead.status === 'new' && !lead.doNotContact && !lead.ownerId && !lead.holdBy && !lead.hiddenAsDuplicate
      : queueIds.has(id);
    Object.assign(presented, (await this.decorateLeadRows([presented] as any[]))[0]);
    return presented;
  }

  async salesView(id: string, actor: Actor) {
    const lead = await this.findOne(id);
    await this.assertSalesReadAccess(lead, actor);
    return this.view(id, actor);
  }

  async salesConversations(id: string, actor: Actor) {
    const lead = await this.findOne(id);
    await this.assertSalesReadAccess(lead, actor);
    return this.listMessages(id);
  }

  async salesFullView(id: string, actor: Actor) {
    const lead = await this.findOne(id);
    await this.assertSalesReadAccess(lead, actor);
    const [profile, messages, orders, quotes, statusHistory, templates] = await Promise.all([
      this.view(id, actor), this.listMessages(id), this.listCommercial(id, 'order', actor),
      this.listCommercial(id, 'quote', actor), this.statusHistory(id, actor), this.listTemplates(),
    ]);
    return { lead: profile, messages, orders, quotes, statusHistory, templates };
  }

  private async assertSalesReadAccess(lead: LeadDocument, actor: Actor) {
    const ids = await this.actorIdentityIds(actor);
    if (actor.role === 'admin' || (actor.kind === 'bot' && actor.role === 'lead_finder' && actor.scopes.includes('leads:enrich')) || ids.includes(lead.ownerId ?? '') || ids.includes(lead.holdBy ?? '') || ids.includes((lead as any).contacted_by ?? '') || ids.includes((lead as any).skippedBy ?? '') || ids.includes((lead as any).skipQuotaBy ?? '') || ids.includes((lead as any).skipAccessBy ?? '')) return;
    const queue = await this.currentQueue(actor);
    if (queue.leads.some((item) => String(item._id) === lead._id.toString())) return;
    throw new ForbiddenException('Bạn không sở hữu khách này và khách không nằm trong hàng đợi của bạn');
  }

  async scoreHistory(id: string, actor?: Actor) {
    const lead = await this.findOne(id);
    if (actor?.role === 'sales_lead') await this.assertSalesReadAccess(lead, actor);
    if (!this.scoreEventModel) return [];
    const events = await this.scoreEventModel.find({ leadId: id }).sort({ at: 1 }).lean().exec();
    return Promise.all(events.map(async (event) => ({
      ...event,
      actorLabel: await this.resolveStoredActorLabel(event.actorType, event.actorId, event.actorLabel),
    })));
  }

  async myTasks(actor: Actor) {
    const leads = await this.leadModel.find({ status: 'replied', doNotContact: { $ne: true }, ownerId: { $in: await this.actorIdentityIds(actor) } }).sort({ updatedAt: -1, _id: 1 }).limit(100).lean().exec();
    const awaitingReply = [];
    for (const lead of leads) {
      const last = await this.messageModel.findOne({ leadId: String(lead._id) }).sort({ occurredAt: -1 }).lean().exec();
      if (last && ['inbound', 'reply'].includes(last.direction)) awaitingReply.push(this.present(lead, actor));
    }
    return { awaitingReply };
  }

  async listTemplates() {
    const [storedTemplates, contactSetting] = await Promise.all([
      this.templateModel.find({ active: true }).sort({ channel: 1, name: 1 }).lean().exec(),
      this.settingsModel.findOne({ key: 'contactInfo' }).lean().exec(),
    ]);
    const contact = contactSetting?.value as { websiteUrl?: string; instagramUrl?: string; whatsappNumber?: string } | undefined;
    const templates = storedTemplates.map((template) => withRenderedBody(template, contact));
    const outbound = await this.messageModel.find({ direction: { $in: ['sent', 'outbound'] } }).select('leadId templateId occurredAt').sort({ occurredAt: 1 }).lean().exec();
    const inbound = await this.messageModel.find({ direction: { $in: ['inbound', 'received', 'reply'] } }).select('leadId occurredAt').sort({ occurredAt: 1 }).lean().exec();
    const usage = new Map<string, number>(); const replies = new Map<string, number>();
    const events = [
      ...outbound.map((message) => ({ leadId: String(message.leadId), templateId: message.templateId ? String(message.templateId) : undefined, direction: 'outbound' as const, at: new Date(message.occurredAt).getTime() })),
      ...inbound.map((message) => ({ leadId: String(message.leadId), templateId: undefined, direction: 'inbound' as const, at: new Date(message.occurredAt).getTime() })),
    ].sort((a, b) => a.at - b.at);
    const pendingReply = new Map<string, { templateId: string; replied: boolean }>();
    for (const event of events) {
      if (event.direction === 'outbound') {
        if (event.templateId) usage.set(event.templateId, (usage.get(event.templateId) ?? 0) + 1);
        if (event.templateId) pendingReply.set(event.leadId, { templateId: event.templateId, replied: false });
        else pendingReply.delete(event.leadId);
      } else {
        const previous = pendingReply.get(event.leadId);
        if (previous && !previous.replied) {
          replies.set(previous.templateId, (replies.get(previous.templateId) ?? 0) + 1);
          previous.replied = true;
        }
      }
    }
    return templates.map((template) => {
      const { bodyVi: _bodyVi, ...salesTemplate } = template;
      return { ...salesTemplate, usageCount: usage.get(String(template._id)) ?? 0, replyCount: replies.get(String(template._id)) ?? 0 };
    });
  }

  async releaseLead(id: string, actor: Actor) {
    const lead = await this.findOne(id);
    if (!lead.holdBy || lead.status !== 'new' || lead.ownerId || await this.messageModel.exists({ leadId: id, direction: { $in: ['sent', 'outbound'] } })) throw new ConflictException('Khách này không ở trạng thái đang giữ');
    if (actor.role !== 'admin' && !(await this.actorIdentityIds(actor)).includes(lead.holdBy)) throw new ForbiddenException('Chỉ người đang giữ khách hoặc Admin được thả khách');
    lead.holdBy = undefined; lead.holdByLabel = undefined; lead.holdUntil = undefined; lead.holdClaimedAt = undefined;
    this.markUpdated(lead, actor);
    await lead.save();
    await this.audit.record({ action: 'lead.release_hold', actor, targetType: 'lead', targetId: id });
    return this.present(lead, actor);
  }

  async findOne(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Mã khách không hợp lệ');
    const lead = await this.leadModel.findById(id).exec();
    if (!lead) throw new NotFoundException('Không tìm thấy khách hàng');
    return lead;
  }

  async clearDuplicateLabel(id: string, actor: Actor) {
    if (actor.role !== 'admin') throw new ForbiddenException('Chỉ Admin được bỏ nhãn bản trùng');
    const lead = await this.findOne(id);
    lead.hiddenAsDuplicate = false;
    lead.duplicateOf = undefined;
    lead.suspectedDuplicate = false;
    lead.suspectedDuplicateOf = undefined;
    lead.suspectedDuplicateCriteria = [];
    await lead.save();
    await this.audit.record({ action: 'lead.duplicate_label.clear', actor, targetType: 'lead', targetId: id });
    return this.presentWithDuplicates(lead, actor);
  }

  async enrichByPlaceId(placeId: string, contact: UpdateLeadContactDto, actor: Actor) {
    const lead = await this.findByPlaceId(placeId);
    return this.enrich(lead._id.toString(), contact, actor);
  }

  async enrich(id: string, contact: UpdateLeadContactDto, actor: Actor) {
    if (!Object.keys(contact ?? {}).length) throw new BadRequestException('Không có thông tin để cập nhật');
    const facebookFromInstagram = describeWebsite(contact.instagram).facebookPath;
    if (facebookFromInstagram) {
      contact.facebook = contact.facebook ?? contact.instagram;
      contact.instagram = undefined;
    }
    const lead = await this.findOne(id);
    if (!canEnrichLead(actor.role, lead.status) && !(actor.kind === 'bot' && actor.scopes.includes('leads:enrich'))) {
      throw new ForbiddenException('Vai trò này không được bổ sung liên hệ cho khách hàng');
    }
    const alternates: Array<{ kind: string; value: string }> = [];
    const primary = {
      phone: lead.phone || contact.phone,
      whatsapp: lead.whatsapp || contact.whatsapp,
      instagramUrl: lead.instagramUrl || contact.instagramUrl || contact.instagram,
      instagramHandle: lead.instagramHandle,
      facebookPath: lead.facebookPath,
      website: lead.website || contact.website,
      email: lead.email || contact.email,
      placeId: lead.placeId || contact.placeId,
      mapsUrl: contact.mapsUrl,
      countryCode: lead.countryCode,
      country: lead.country,
      city: lead.city,
      state: lead.state,
      address: lead.address,
      callingCode: lead.callingCode,
    };
    const alternate = (kind: string, current?: string, incoming?: string) => {
      if (current?.trim() && incoming?.trim() && current.trim().toLowerCase() !== incoming.trim().toLowerCase()) alternates.push({ kind, value: incoming.trim() });
    };
    alternate('phone', lead.phone, contact.phone);
    alternate('whatsapp', lead.whatsapp, contact.whatsapp);
    alternate('ig', lead.instagramUrl, contact.instagramUrl ?? contact.instagram);
    alternate('website', lead.website, contact.website);
    alternate('email', lead.email, contact.email);
    alternate('facebook', lead.facebookPath ?? lead.facebook, contact.facebook);
    const identity = inspectIdentity(primary);
    if (identity.errors.length) throw new BadRequestException(identity.errors[0].message);
    const websiteIdentity = inspectIdentity({ website: contact.website });
    alternate('ig', identity.instagramHandle, websiteIdentity.instagramHandle);
    alternate('facebook', identity.facebookPath ?? lead.facebookPath, websiteIdentity.facebookPath);
    identity.facebookPath = lead.facebookPath ?? identity.facebookPath ?? describeWebsite(contact.facebook).facebookPath;
    const incomingIdentity = inspectIdentity({ ...primary, phone: contact.phone ?? primary.phone, whatsapp: contact.whatsapp ?? primary.whatsapp,
      instagramUrl: contact.instagramUrl ?? contact.instagram ?? primary.instagramUrl, website: contact.website ?? primary.website });
    const nameKey = normalizeMatchName(lead.businessName);
    const duplicateRules = await this.getDuplicateRules();
    const hits = await this.findMatches(incomingIdentity, id, nameKey);
    const matches = hits.filter((item) => this.matchesDuplicate(item, incomingIdentity, nameKey, duplicateRules).duplicate);
    const related = hits.filter((item) => relatedFields(item, identity).length > 0);

    const update = this.identityUpdate(identity);
    update.$set.lastUpdatedBy = this.updatedBy(actor);
    const incomingPhoneIdentity = inspectIdentity({ phone: contact.phone, whatsapp: contact.whatsapp, countryCode: lead.countryCode, country: lead.country, city: lead.city, state: lead.state, address: lead.address, callingCode: lead.callingCode });
    if (incomingPhoneIdentity.phoneNeedsReview) update.$set.phoneNeedsReview = true;
    if (!lead.phone) this.putRaw(update, 'phone', contact.phone);
    if (!lead.whatsapp) this.putRaw(update, 'whatsapp', contact.whatsapp);
    if (!lead.instagramUrl) this.putRaw(update, 'instagramUrl', contact.instagramUrl ?? contact.instagram);
    if (!lead.website) this.putRaw(update, 'website', contact.website);
    if (!lead.email) this.putRaw(update, 'email', contact.email);
    if (!lead.facebook && contact.facebook) update.$set.facebook = describeWebsite(contact.facebook).facebookPath ?? contact.facebook.trim();
    if (contact.facebook && !lead.facebookPath) update.$set.facebookPath = describeWebsite(contact.facebook).facebookPath;
    if (!lead.profileUrl) this.putRaw(update, 'profileUrl', contact.profileUrl);
    if (!lead.googleMapsUrl && contact.mapsUrl !== undefined) this.putRaw(update, 'googleMapsUrl', contact.mapsUrl);
    try {
      await this.leadModel.updateOne({ _id: lead._id }, this.compactUpdate(update)).exec();
    } catch (error) {
      if (!this.isDuplicateKey(error)) throw error;
      const raced = (await this.findMatches(identity, id)).filter((item) => matchedFields(item, identity).length > 0);
      if (!raced.length) throw error;
      throw this.conflict(raced, identity, 'enrich');
    }
    await this.linkRelated(lead, related, identity);
    for (const item of alternates) await this.leadContactModel.create({ leadId: id, kind: item.kind, value: item.value, source: actor.kind, createdBy: actor.id });
    await this.duplicateLinkModel.deleteMany({ $or: [{ leadA: id }, { leadB: id }] }).exec();
    for (const duplicate of matches) {
      const [leadA, leadB] = [id, duplicate._id.toString()].sort();
      await this.duplicateLinkModel.updateOne({ leadA, leadB }, { $set: { leadA, leadB, matchedOn: this.matchesDuplicate(duplicate, incomingIdentity, nameKey, duplicateRules).matchedOn }, $setOnInsert: { createdAt: new Date() } }, { upsert: true }).exec();
    }
    const score = await this.scorePotential(scoreInputFromRecord({
      phoneE164: identity.phoneE164, whatsappE164: identity.whatsappE164, instagramHandle: identity.instagramHandle,
      websiteDomain: identity.websiteDomain, email: identity.email ?? lead.email ?? contact.email, address: lead.address,
      facebookPath: identity.facebookPath ?? lead.facebookPath, facebook: lead.facebook, customerType: lead.customerType, type: lead.type,
    }));
    await this.leadModel.updateOne({ _id: lead._id }, { $set: { score, potentialScore: score, lastUpdatedBy: this.updatedBy(actor) } }).exec();
    await this.recordScoreChange(id, Number(lead.potentialScore ?? lead.score ?? 0), score, actor);
    const result = await this.view(id, actor);
    return { ...result, conflicts: alternates.map((item) => ({
      field: item.kind === 'ig' ? 'instagram' : item.kind,
      existing: item.kind === 'phone' ? lead.phone : item.kind === 'whatsapp' ? lead.whatsapp : item.kind === 'website' ? lead.website : item.kind === 'email' ? lead.email : item.kind === 'facebook' ? (lead.facebookPath ?? lead.facebook) : lead.instagramUrl,
      incoming: item.value,
    })), warnings: identity.phoneNeedsReview || incomingPhoneIdentity.phoneNeedsReview ? ['SĐT cần kiểm tra'] : [] };
  }

  async updateContactDetails(id: string, contact: UpdateLeadContactDto, actor: Actor) {
    if (actor.role !== 'admin') throw new ForbiddenException('Chỉ Admin được chỉnh sửa thông tin liên hệ');
    const lead = await this.findOne(id);
    const oldScore = Number(lead.potentialScore ?? lead.score ?? 0);
    const fields = ['phone', 'whatsapp', 'website', 'email', 'facebook', 'address', 'street'] as const;
    for (const field of fields) {
      const value = contact[field];
      if (value === undefined) continue;
      const normalized = value.trim();
      (lead as unknown as Record<string, unknown>)[field] = normalized || undefined;
    }
    if (contact.instagramUrl !== undefined || contact.instagram !== undefined) lead.instagramUrl = (contact.instagramUrl ?? contact.instagram)?.trim() || undefined;
    const identity = inspectIdentity({ phone: lead.phone, whatsapp: lead.whatsapp, instagramUrl: lead.instagramUrl,
      instagramHandle: lead.instagramHandle, facebookPath: lead.facebookPath, website: lead.website,
      email: lead.email, address: lead.address, country: lead.country, city: lead.city, state: lead.state, countryCode: lead.countryCode, callingCode: lead.callingCode });
    if (identity.errors.length) throw new BadRequestException(identity.errors[0].message);
    const websiteIdentity = inspectIdentity({ website: lead.website });
    const secondaryContacts: Array<{ kind: string; value: string }> = [];
    if (identity.instagramHandle && websiteIdentity.instagramHandle && identity.instagramHandle !== websiteIdentity.instagramHandle) {
      secondaryContacts.push({ kind: 'ig', value: websiteIdentity.instagramHandle });
    }
    if (identity.facebookPath && websiteIdentity.facebookPath && identity.facebookPath !== websiteIdentity.facebookPath) {
      secondaryContacts.push({ kind: 'facebook', value: websiteIdentity.facebookPath });
    }
    identity.facebookPath = describeWebsite(lead.facebook).facebookPath ?? identity.facebookPath ?? lead.facebookPath;
    const nameKey = normalizeMatchName(lead.businessName);
    const duplicateRules = await this.getDuplicateRules();
    const matches = (await this.findMatches(identity, id, nameKey)).filter((candidate) => this.matchesDuplicate(candidate, identity, nameKey, duplicateRules));
    Object.assign(lead, this.identityFields(identity));
    lead.facebookPath = describeWebsite(lead.facebook).facebookPath ?? identity.facebookPath ?? lead.facebookPath;
    if (contact.phone !== undefined || contact.whatsapp !== undefined) lead.phoneNeedsReview = identity.phoneNeedsReview;
    const score = await this.scorePotential(scoreInputFromRecord({ ...lead.toObject(), ...identity, phoneE164: identity.phoneE164,
      whatsappE164: identity.whatsappE164, instagramHandle: identity.instagramHandle, websiteDomain: identity.websiteDomain,
      facebookPath: lead.facebookPath, facebook: lead.facebook }));
    lead.score = score; lead.potentialScore = score;
    this.markUpdated(lead, actor);
    await lead.save();
    for (const item of secondaryContacts) await this.leadContactModel.create({ leadId: id, ...item, source: actor.kind, createdBy: actor.id });
    await this.duplicateLinkModel.deleteMany({ $or: [{ leadA: id }, { leadB: id }] }).exec();
    for (const duplicate of matches) {
      const [leadA, leadB] = [id, duplicate._id.toString()].sort();
      await this.duplicateLinkModel.updateOne({ leadA, leadB }, { $set: { leadA, leadB, matchedOn: this.matchesDuplicate(duplicate, identity, nameKey, duplicateRules).matchedOn }, $setOnInsert: { createdAt: new Date() } }, { upsert: true }).exec();
    }
    await this.recordScoreChange(id, oldScore, score, actor);
    await this.audit.record({ action: 'lead.contact.update', actor, targetType: 'lead', targetId: id });
    return this.presentWithDuplicates(lead, actor);
  }

  private async findByPlaceId(placeId: string) {
    const normalized = normalizePlaceId(placeId);
    if (!normalized) throw new BadRequestException('Mã Google Maps không hợp lệ');
    const lead = await this.leadModel.findOne({ placeId: normalized }).exec();
    if (!lead) throw new NotFoundException('Không tìm thấy khách hàng');
    return lead;
  }

  async updateStatus(id: string, input: UpdateLeadStatusDto, actor: Actor) {
    await this.expireHolds();
    const lead = await this.findOne(id);
    await this.assertOwner(lead, actor);
    if (!(LEAD_STATUSES as readonly string[]).includes(input.status)) {
      throw new BadRequestException('Trạng thái khách hàng không hợp lệ');
    }
    if (lead.status === 'lost' && input.status !== 'new' && input.status !== 'lost') {
      throw new BadRequestException('Khách Không thành chỉ có thể được Admin mở lại về Mới');
    }
    if (lead.status === 'lost' && input.status === 'new' && actor.role !== 'admin') {
      throw new ForbiddenException('Chỉ Admin được mở lại khách Không thành');
    }
    if (actor.role !== 'admin' && !canTransition(lead.status, input.status)) {
      throw new BadRequestException('Không thể chuyển khách hàng sang trạng thái này');
    }
    // Re-submitting skipped is an idempotent no-op. Preserve the original
    // skip metadata and avoid writing a duplicate status history event.
    if (lead.status === 'skipped' && input.status === 'skipped') {
      return this.present(lead, actor);
    }
    const previous = lead.status;
    if (previous !== input.status) {
      const changedAt = this.now();
      lead.status_changed_at = changedAt;
      if (previous === 'new' && input.status !== 'new' && input.status !== 'skipped') this.rememberFirstContact(lead, actor, changedAt, await this.displayActorLabel(actor));
    }
    if (input.status === 'lost' && lead.status !== 'lost' && !input.lostReason?.trim()) {
      throw new BadRequestException('Cần chọn lý do Không thành');
    }
    if (input.status === 'lost' && lead.status !== 'lost') {
      const outboundCount = await this.messageModel.countDocuments({ leadId: id, direction: { $in: ['sent', 'outbound'] } }).exec();
      if (outboundCount === 0 && !['Sai đối tượng', 'Khác'].includes(input.lostReason!.trim())) {
        throw new BadRequestException('Chưa nhắn khách nên chỉ chọn được Sai đối tượng hoặc Khác (kèm ghi chú)');
      }
      const reasons = await this.settingList('lostReasons', ['Không phản hồi', 'Không có nhu cầu', 'Giá không phù hợp', 'Đã có nhà cung cấp', 'Sai đối tượng', 'Khác']);
      if (!reasons.includes(input.lostReason!.trim())) throw new BadRequestException('Lý do Không thành không nằm trong danh mục Cài đặt');
      if (input.lostReason!.trim() === 'Khác' && !input.lostReasonNote?.trim()) throw new BadRequestException('Vui lòng ghi chú khi chọn lý do Khác');
      if (outboundCount === 0 && (lead.holdBy || lead.ownerId)) {
        lead.droppedBeforeMessage = { actor: lead.holdBy ?? lead.ownerId!, actorLabel: lead.holdByLabel ?? lead.ownerLabel ?? actor.label, at: this.now() };
      }
    }
    if (input.status === 'skipped' && lead.status !== 'skipped') {
      if (!['new', 'contacted', 'replied', 'interested'].includes(lead.status)) {
        throw new BadRequestException('Chỉ có thể bỏ qua khách Mới, Đã liên hệ, Đã phản hồi hoặc Quan tâm');
      }
      if (!(LEAD_SKIP_REASONS as readonly string[]).includes(input.skipReason?.trim() ?? '')) {
        throw new BadRequestException('Cần chọn lý do Bỏ qua');
      }
      if (input.skipReason!.trim() === 'Khác' && !input.skipReasonNote?.trim()) {
        throw new BadRequestException('Vui lòng ghi chú khi chọn lý do Khác');
      }
    }
    if (input.status === 'won' && lead.status !== 'won') {
      const hasOrder = await this.commercialModel.exists({ leadId: id, kind: 'order' });
      if (!hasOrder) throw new BadRequestException('Cần ghi nhận đơn hàng và giá trị đơn trước khi chuyển Thành công');
    }
    if (input.note !== undefined) lead.note = input.note.trim();
    if (input.status === 'lost' && input.lostReason?.trim()) lead.lostReason = input.lostReason.trim();
    if (input.status === 'lost') lead.lostReasonNote = input.lostReasonNote?.trim() || undefined;
    if (input.status === 'new' && lead.status === 'lost') { lead.lostReason = undefined; lead.lostReasonNote = undefined; }
    if (input.status === 'skipped' && previous !== 'skipped') {
      const skippedAt = this.now();
      const skipperLabel = await this.displayActorLabel(actor);
      lead.skipReason = input.skipReason!.trim();
      lead.skipReasonNote = input.skipReason!.trim() === 'Khác' ? input.skipReasonNote!.trim() : undefined;
      lead.skippedBy = actor.id;
      lead.skipAccessBy = actor.id;
      lead.skippedByLabel = skipperLabel;
      lead.skippedAt = skippedAt;
      if (!lead.contacted_at && !lead.firstContactAt) {
        this.rememberFirstContact(lead, actor, skippedAt, skipperLabel);
        lead.firstContactAt = skippedAt;
        lead.skipQuotaAt = skippedAt;
        lead.skipQuotaBy = actor.id;
      }
    }
    if (input.status === 'new' && lead.status === 'skipped') {
      if (actor.role !== 'admin') throw new ForbiddenException('Chỉ Admin được mở lại khách Bỏ qua');
      lead.skipAccessBy = lead.skipAccessBy ?? lead.skippedBy;
      lead.skipReason = undefined; lead.skipReasonNote = undefined; lead.skippedBy = undefined; lead.skippedByLabel = undefined; lead.skippedAt = undefined;
    }
    if (previous === 'skipped' && input.status !== 'new' && actor.role === 'admin') {
      lead.skipAccessBy = lead.skipAccessBy ?? lead.skippedBy;
      lead.skipReason = undefined; lead.skipReasonNote = undefined; lead.skippedBy = undefined; lead.skippedByLabel = undefined; lead.skippedAt = undefined;
    }
    if (input.status === 'lost' || input.status === 'skipped') { lead.holdBy = undefined; lead.holdByLabel = undefined; lead.holdUntil = undefined; lead.holdClaimedAt = undefined; }
    lead.status = input.status;
    this.markUpdated(lead, actor);
    await lead.save();
    if (input.status === 'won') await this.recomputeOrderValue(lead);
    await lead.save();
    await this.rememberStatus(id, previous, lead.status, actor, { lostReason: lead.lostReason, skipReason: lead.skipReason, skipReasonNote: lead.skipReasonNote });
    return this.present(lead, actor);
  }

  async updateNote(id: string, input: UpdateLeadNoteDto, actor: Actor) {
    const lead = await this.findOne(id);
    await this.assertOwner(lead, actor);
    lead.note = input.note.trim();
    this.markUpdated(lead, actor);
    await lead.save();
    await this.audit.record({ action: 'lead.note.update', actor, targetType: 'lead', targetId: id });
    return this.present(lead, actor);
  }

  async logMessage(id: string, input: LogMessageDto, actor: Actor) {
    await this.expireHolds();
    const lead = await this.findOne(id);
    const loggedAt = this.now();
    const occurredAt = input.occurredAt ? new Date(input.occurredAt) : loggedAt;
    if (occurredAt.getTime() > loggedAt.getTime() + 2 * 60 * 1000) {
      throw new BadRequestException('Thời điểm tin nhắn không được ở tương lai');
    }
    const leadCreatedAt = (lead as LeadDocument & { createdAt?: Date }).createdAt;
    const earliestAllowed = Math.max(new Date(loggedAt.getTime() - 365 * 24 * 60 * 60 * 1000).getTime(), leadCreatedAt ? new Date(leadCreatedAt).getTime() : Number.NEGATIVE_INFINITY);
    if (occurredAt.getTime() < earliestAllowed) {
      throw new BadRequestException('Thời điểm tin nhắn không được trước ngày tạo khách hoặc quá một năm');
    }
    const actorLabel = await this.displayActorLabel(actor);
    const templateId = input.templateId ?? input.template_id;
    if (templateId && (!Types.ObjectId.isValid(templateId) || !(await this.templateModel.exists({ _id: templateId })))) throw new BadRequestException('Mẫu tin không tồn tại');
    if (input.direction === 'note') {
      await this.assertOwner(lead, actor);
      const text = input.body?.trim() || input.text?.trim() || input.summary?.trim();
      if (!text) throw new BadRequestException('Cần nhập nội dung ghi chú');
      const message = await this.messageModel.create({
        leadId: lead._id.toString(),
        direction: 'note',
        channel: 'other',
        body: text,
        occurredAt,
        loggedAt,
        loggedBy: actor.linkedUserId ?? actor.id,
        ...(actor.keyId ? { loggedByKeyId: actor.keyId } : {}),
        actorType: actor.kind,
        actorId: actor.id,
        actorLabel,
      });
      this.markUpdated(lead, actor, actorLabel);
      await lead.save();
      return { message: this.presentMessage(message.toObject() as unknown as Record<string, unknown>), lead: this.present(lead, actor), firstContact: false, limit: null };
    }
    const direction = canonicalDirection(input.direction);
    if (!direction) throw new BadRequestException('Chiều tin nhắn không hợp lệ');
    if (lead.doNotContact) throw new ForbiddenException('Khách đã được đánh dấu Không liên hệ');
    if (['lost', 'skipped'].includes(lead.status) && direction === 'outbound') throw new ConflictException(lead.status === 'skipped' ? 'Khách đã Bỏ qua, hãy mở lại trước khi nhắn tiếp' : 'Khách đã Không thành, chỉ Admin mở lại mới nhắn tiếp được');
    if (actor.role === 'sales_lead') await this.assertSalesReadAccess(lead, actor);
    if (direction === 'inbound') {
      const holder = lead.ownerId ?? (lead.holdUntil && lead.holdUntil > occurredAt ? lead.holdBy : undefined);
      if (holder && actor.role !== 'admin' && !(await this.actorIdentityIds(actor)).includes(holder)) throw new ForbiddenException('Khách đang được giữ bởi nhân viên khác');
      if (!holder) {
        lead.ownerId = this.ownerId(actor);
        lead.ownerLabel = actorLabel;
      }
      this.markUpdated(lead, actor, actorLabel);
    } else {
      await this.assertOwner(lead, actor);
    }
    const text = input.body?.trim() || input.text?.trim() || '';
    if (!text && !(input.media?.length)) throw new BadRequestException('Nội dung tin nhắn không được để trống');
    const leadKey = lead._id.toString();
    const priorOutbound = direction === 'outbound'
      ? await this.messageModel.countDocuments({
        leadId: leadKey,
        direction: { $in: ['sent', 'outbound'] },
      }).exec()
      : 0;
    // Skip and outbound first contact share one lifetime quota slot per lead.
    // A skipped lead already has firstContactAt and (when skip consumed quota) skipQuotaAt;
    // after Admin reopens it, its first outbound message must not create a second slot.
    const firstContact = direction === 'outbound' && lead.status === 'new' && priorOutbound === 0
      && !lead.firstContactAt && !lead.skipQuotaAt && isFirstContactChannel(input.channel);
    let limit: { channel: string; limit: number; used: number; remaining: number; date: string } | undefined;
    if (firstContact && actor.role !== 'admin') {
      limit = await this.firstContactUsage(input.channel, loggedAt, this.ownerId(actor), leadKey);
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
    const messageText = text || undefined;
    const message = await this.messageModel.create({
      leadId: leadKey,
      direction,
      channel: input.channel,
      body: messageText,
      summary: input.summary?.trim() || undefined,
      ...(direction === 'outbound' && templateId ? { templateId } : {}),
      occurredAt,
      loggedAt,
      loggedBy: actor.linkedUserId ?? actor.id,
      ...(actor.keyId ? { loggedByKeyId: actor.keyId } : {}),
      firstContact,
      media: input.media,
      actorType: actor.kind,
      actorId: actor.id,
      actorLabel,
    });
    await this.audit.record({ action: 'lead.message.log', actor, targetType: 'lead', targetId: leadKey, metadata: { direction, channel: input.channel, ...(actor.keyId ? { viaApiKeyId: actor.keyId } : {}) } });
    if (direction === 'outbound' && isFirstContactChannel(input.channel)) {
      await this.leadModel.updateOne({ _id: lead._id }, { $addToSet: { contactedChannels: input.channel } }).exec();
    }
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
    const nextStatus = direction === 'outbound' && ['new', 'assigned'].includes(lead.status)
      ? 'contacted'
      : direction === 'inbound' && ['new', 'assigned', 'contacted'].includes(lead.status) ? 'replied' : lead.status;
    if (previous !== nextStatus) {
      lead.status_changed_at = occurredAt;
      if (previous === 'new' && nextStatus !== 'new') this.rememberFirstContact(lead, actor, occurredAt, actorLabel);
    }
    if (direction === 'outbound') {
      if (isFirstContactChannel(input.channel)) lead.contactedChannels = [...new Set([...(lead.contactedChannels ?? []), input.channel])];
      lead.lastContactedAt = occurredAt;
      lead.firstContactAt = lead.firstContactAt ?? (firstContact ? occurredAt : undefined);
      lead.ownerId = lead.ownerId ?? this.ownerId(actor);
      lead.ownerLabel = lead.ownerLabel ?? actorLabel;
      this.markUpdated(lead, actor, actorLabel);
      lead.holdBy = undefined;
      lead.holdByLabel = undefined;
      lead.holdUntil = undefined;
      lead.holdClaimedAt = undefined;
      if (lead.status === 'new' || lead.status === 'assigned') lead.status = 'contacted';
    }
    if (direction === 'inbound' && ['new', 'assigned', 'contacted'].includes(lead.status)) lead.status = 'replied';
    if (direction === 'inbound') {
      lead.holdBy = undefined; lead.holdByLabel = undefined; lead.holdUntil = undefined; lead.holdClaimedAt = undefined;
    }
    if (direction === 'outbound' && templateId) await this.templateModel.updateOne({ _id: templateId }, { $inc: { usageCount: 1 } }).exec();
    await lead.save();
    await this.rememberStatus(id, previous, lead.status, actor, { via: 'message', direction });
    if (firstContact && limit) limit = { ...limit, used: limit.used + 1, remaining: Math.max(limit.remaining - 1, 0) };
    return { message: this.presentMessage(message.toObject() as unknown as Record<string, unknown>), lead: this.present(lead, actor), firstContact, limit: limit ?? null,
      ...(lead.status === 'lost' && direction === 'inbound' ? { warning: 'Khách đã Không thành. Báo Admin mở lại nếu muốn tiếp tục chăm sóc.' } : {}) };
  }

  async setDoNotContact(id: string, input: DoNotContactDto, actor: Actor) {
    const lead = await this.findOne(id);
    if (!input.doNotContact && actor.role !== 'admin') throw new ForbiddenException('Chỉ Admin được gỡ cờ Không liên hệ');
    await this.assertOwner(lead, actor);
    if (input.doNotContact && !input.reason?.trim()) {
      throw new BadRequestException('Cần nhập lý do Không liên hệ');
    }
    if (input.doNotContact) {
      const allowed = ['Khách yêu cầu không liên hệ', 'Thông tin không phù hợp', 'Khác'];
      if (!input.reason?.trim() || !allowed.includes(input.reason.trim())) throw new BadRequestException('Lý do Không liên hệ không nằm trong danh mục');
      if (input.reason.trim() === 'Khác' && !input.note?.trim()) throw new BadRequestException('Vui lòng ghi chú khi chọn lý do Khác');
    }
    const reason = input.reason?.trim();
    if (input.doNotContact) {
      const outboundCount = await this.messageModel.countDocuments({ leadId: id, direction: { $in: ['sent', 'outbound'] } }).exec();
      if (outboundCount === 0 && lead.holdBy) lead.droppedBeforeMessage = { actor: lead.holdBy, actorLabel: lead.holdByLabel ?? actor.label, at: this.now() };
    }
    await this.leadModel.updateOne(
      { _id: lead._id },
      input.doNotContact
        ? { $set: { doNotContact: true, doNotContactReason: reason, ...(reason === 'Khác' ? { doNotContactNote: input.note!.trim() } : {}), doNotContactAt: new Date(), dncBy: actor.id, ...(lead.droppedBeforeMessage ? { droppedBeforeMessage: lead.droppedBeforeMessage } : {}) }, $unset: { holdBy: 1, holdByLabel: 1, holdUntil: 1, holdClaimedAt: 1, ...(reason !== 'Khác' ? { doNotContactNote: 1 } : {}) } }
        : { $set: { doNotContact: false }, $unset: { doNotContactReason: 1, doNotContactNote: 1, doNotContactAt: 1, dncBy: 1 } },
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

  async addCommercial(id: string, kind: 'quote' | 'order', input: CreateCommercialDto, actor: Actor, options?: { preserveQuoteLines?: boolean }) {
    const lead = await this.findOne(id);
    await this.assertOwner(lead, actor);
    if (kind === 'order' && input.lines.some((line) => Number(line.unitPrice) <= 0)) throw new BadRequestException('Đơn giá phải lớn hơn 0');
    const lines = input.lines.map((line) => ({
      product: line.product.trim(),
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      unit: line.unit,
      lineTotal: options?.preserveQuoteLines ? line.lineTotal : undefined,
    }));
    if (lines.some((line) => !line.product)) throw new BadRequestException('Mỗi dòng đơn hàng cần có tên sản phẩm');
    const created = await this.commercialModel.create({
      leadId: lead._id.toString(),
      kind,
      currency: input.currency.toUpperCase(),
      lines,
      total: Math.max(0, Math.round((commercialTotal(lines) - Number(input.discount ?? 0)) * 100) / 100),
      discount: input.discount ?? 0,
      note: input.note?.trim() || undefined,
      shipping: input.shipping,
      actorType: actor.kind,
      actorId: actor.id,
      actorLabel: this.actorLabel(actor),
    });
    if (kind === 'order') await this.recomputeOrderValue(lead);
    return created;
  }

  async editOrder(leadId: string, orderId: string, input: CreateCommercialDto, actor: Actor) {
    if (actor.role !== 'admin') throw new ForbiddenException('Chỉ Admin được sửa đơn hàng');
    const lead = await this.findOne(leadId);
    if (input.lines.some((line) => Number(line.unitPrice) <= 0)) throw new BadRequestException('Đơn giá phải lớn hơn 0');
    const lines = input.lines.map((line) => ({ product: line.product.trim(), quantity: line.quantity, unitPrice: line.unitPrice, unit: line.unit }));
    if (lines.some((line) => !line.product)) throw new BadRequestException('Mỗi dòng đơn hàng cần có tên sản phẩm');
    const order = await this.commercialModel.findOneAndUpdate(
      { _id: orderId, leadId, kind: 'order', cancelled: { $ne: true } },
      { $set: { lines, currency: input.currency.toUpperCase(), total: Math.max(0, Math.round((commercialTotal(lines) - Number(input.discount ?? 0)) * 100) / 100), discount: input.discount ?? 0, note: input.note?.trim() || undefined, shipping: input.shipping, updatedBy: actor.id } },
      { new: true },
    ).exec();
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng còn hiệu lực');
    await this.recomputeOrderValue(lead);
    await this.audit.record({ action: 'order.edit', actor, targetType: 'order', targetId: orderId, metadata: { leadId, total: order.total } });
    return order;
  }

  async cancelOrder(leadId: string, orderId: string, reason: string, actor: Actor) {
    if (actor.role !== 'admin') throw new ForbiddenException('Chỉ Admin được hủy đơn hàng');
    if (!reason?.trim()) throw new BadRequestException('Cần nhập lý do hủy đơn');
    const lead = await this.findOne(leadId);
    const order = await this.commercialModel.findOneAndUpdate(
      { _id: orderId, leadId, kind: 'order', cancelled: { $ne: true } },
      { $set: { cancelled: true, status: 'cancelled', cancelledAt: this.now(), cancelledBy: actor.id, cancelReason: reason.trim() } },
      { new: true },
    ).exec();
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng còn hiệu lực');
    await this.recomputeOrderValue(lead);
    await this.audit.record({ action: 'order.cancel', actor, targetType: 'order', targetId: orderId, metadata: { leadId, reason: reason.trim() } });
    return order;
  }

  async listCommercial(id: string, kind: 'quote' | 'order', actor?: Actor) {
    const lead = await this.findOne(id);
    if (actor?.role === 'sales_lead') await this.assertSalesReadAccess(lead, actor);
    const legacy = await this.commercialModel.find({ leadId: id, kind }).sort({ createdAt: -1 }).lean().exec();
    const presentedLegacy = await Promise.all(legacy.map(async (row: any) => ({
      ...row,
      actorLabel: await this.resolveStoredActorLabel(row.actorType, row.actorId, row.actorLabel),
    })));
    if (kind !== 'quote' || !this.quoteModel) return presentedLegacy;
    const ownerFilter: Record<string, unknown> = { leadId: id };
    if (actor?.role === 'sales_lead') ownerFilter.createdBy = { $in: await this.actorIdentityIds(actor) };
    const saved = await this.quoteModel.find(ownerFilter).sort({ createdAt: -1 }).lean().exec();
    const pricingQuotes = await Promise.all(saved.map(async (quote: any) => {
      const result: any = quote.snapshot?.result ?? {};
      const request: any = quote.snapshot?.request ?? {};
      const order = await this.findLegacyQuoteOrder(id, String(quote.quoteNumber), String(quote._id), quote.orderId);
      const orderId = order ? String(order._id) : null;
      const orderCreated = Boolean(order);
      const customerText = [
        'TL HAIR — ORDER QUOTATION',
        `Quotation: ${quote.quoteNumber}`,
        `Destination: ${result.country ?? request.country ?? ''}`,
        '',
        'ITEMS',
        ...(Array.isArray(result.lines) ? result.lines.map((line: any, index: number) => `${index + 1}. ${line.productLabel ?? line.description ?? line.product ?? 'Product'} — $${Number(line.lineTotal ?? 0).toFixed(2)}`) : []),
        '',
        `Order value: $${Number(result.goodsAfterDiscount ?? result.goodsTotal ?? 0).toFixed(2)}`,
      ].join('\n').replace(/price\s*group\s*[a-z]?/gi, '');
      return {
        _id: String(quote._id), kind: 'quote', quoteNumber: quote.quoteNumber,
        createdAt: quote.createdAt, validUntil: quote.validUntil, total: Number(result.goodsAfterDiscount ?? result.goodsTotal ?? 0),
        currency: 'USD', lines: Array.isArray(request.items) ? request.items.map((item: any, index: number) => {
          const resultLine = result.lines?.[index] ?? {};
          const lengthInch = item.lengthInch ?? resultLine.lengthInch;
          const grade = item.grade ?? resultLine.grade;
          const product = [resultLine.productLabel ?? item.productName ?? item.name ?? item.product ?? 'Sản phẩm', lengthInch ? `${lengthInch}"` : undefined, grade === 'Double Drawn' ? 'DD' : grade].filter(Boolean).join(' ');
          const quantity = Number(resultLine.quantity ?? item.quantity ?? item.qty ?? 1);
          const unitPrice = Number(resultLine.unitPrice ?? item.unitPrice ?? item.price ?? 0);
          const lineTotal = Number(resultLine.lineTotal ?? (unitPrice * quantity));
          return { product, quantity, unitPrice, unit: resultLine.unit ?? item.unit, lineTotal };
        }) : [],
        orderCreated, orderId, sentAt: quote.sentAt, sentBy: quote.sentBy,
        customerText,
      };
    }));
    return [...presentedLegacy, ...pricingQuotes].sort((a: any, b: any) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime());
  }

  /** Finds the earliest active order linked directly, by quoteId, or by the pre-feature note format. */
  async findLegacyQuoteOrder(leadId: string, quoteNumber: string, quoteId?: string, linkedOrderId?: string) {
    const escapedQuoteNumber = quoteNumber.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return this.commercialModel.findOne({
      leadId,
      kind: 'order',
      cancelled: { $ne: true },
      status: { $ne: 'cancelled' },
      $or: [
        ...(linkedOrderId ? [{ _id: { $in: [linkedOrderId, ...(Types.ObjectId.isValid(linkedOrderId) ? [new Types.ObjectId(linkedOrderId)] : [])] } }] : []),
        ...(quoteId ? [{ quoteId: { $in: [quoteId, ...(Types.ObjectId.isValid(quoteId) ? [new Types.ObjectId(quoteId)] : [])] } }] : []),
        { note: { $regex: `^Từ báo giá ${escapedQuoteNumber}(?![\\w-])` } },
      ],
    }).sort({ createdAt: 1, _id: 1 }).lean().exec();
  }

  async markQuoteSent(leadId: string, quoteId: string, actor: Actor, input: { channel?: string; body?: string; content?: string; templateId?: string } = {}) {
    if (!this.quoteModel || !Types.ObjectId.isValid(quoteId)) throw new BadRequestException('Báo giá không hợp lệ');
    const quote: any = await this.quoteModel.findById(quoteId).lean().exec();
    if (!quote || String(quote.leadId) !== leadId) throw new NotFoundException('Không tìm thấy báo giá');
    if (actor.role !== 'admin' && !(await this.actorIdentityIds(actor)).includes(String(quote.createdBy))) throw new ForbiddenException('Bạn chỉ được đánh dấu báo giá của mình');
    if (quote.sentAt) return { quoteId, quoteNumber: quote.quoteNumber, sentAt: quote.sentAt, sentBy: quote.sentBy };
    const templateId = input.templateId;
    if (templateId && (!Types.ObjectId.isValid(templateId) || !(await this.templateModel.exists({ _id: templateId })))) throw new BadRequestException('Mẫu tin không tồn tại');
    const lead = await this.findOne(leadId);
    if (lead.doNotContact) throw new ForbiddenException('Khách đã được đánh dấu Không liên hệ');
    if (['lost', 'skipped'].includes(lead.status)) throw new ConflictException(lead.status === 'skipped' ? 'Khách đã Bỏ qua, hãy mở lại trước khi nhắn tiếp' : 'Khách đã Không thành, chỉ Admin mở lại mới nhắn tiếp được');
    await this.assertOwner(lead, actor);
    const recommendation = lead.whatsappE164 || lead.whatsapp ? 'whatsapp' : lead.instagramHandle || lead.instagramUrl ? 'instagram' : lead.email ? 'email' : 'other';
    const selected = input.channel || recommendation;
    const logChannel = ['instagram', 'whatsapp', 'email'].includes(selected) ? selected : 'other';
    if (lead.status === 'new' && actor.role !== 'admin' && isFirstContactChannel(logChannel)) {
      const priorOutbound = await this.messageModel.countDocuments({ leadId, direction: { $in: ['sent', 'outbound'] } }).exec();
      if (!priorOutbound) {
        const quota = await this.firstContactUsage(logChannel, this.now(), this.ownerId(actor), leadId);
        if (quota.remaining <= 0) throw new HttpException({ message: 'Daily first-contact limit reached', channel: logChannel, limit: quota.limit, used: quota.used, remaining: 0, date: quota.date }, HttpStatus.TOO_MANY_REQUESTS);
      }
    }
    const sentAt = this.now();
    const sentBy = this.ownerId(actor);
    const claimed = await this.quoteModel.updateOne({ _id: quote._id, sentAt: null }, { $set: { sentAt, sentBy } }).exec();
    if (!claimed.modifiedCount) {
      const current: any = await this.quoteModel.findById(quote._id).lean().exec();
      return { quoteId, quoteNumber: quote.quoteNumber, sentAt: current.sentAt, sentBy: current.sentBy };
    }
    const content = (input.body ?? input.content)?.trim();
    await this.logMessage(leadId, { direction: 'outbound', channel: logChannel as any, body: `Đã gửi báo giá ${quote.quoteNumber}${content ? `: ${content}` : ''}`, ...(templateId ? { templateId } : {}) }, actor);
    return { quoteId, quoteNumber: quote.quoteNumber, sentAt, sentBy };
  }

  async statusHistory(id: string, actor?: Actor) {
    const lead = await this.findOne(id);
    if (actor?.role === 'sales_lead') await this.assertSalesReadAccess(lead, actor);
    const events = await this.statusModel.find({ leadId: id }).sort({ at: 1 }).lean().exec();
    return Promise.all(events.filter((event) => !isNoOpStatusChange(event)).map(async (event) => ({
      ...event,
      actorLabel: await this.resolveStoredActorLabel(event.actorType, event.actorId, event.actorLabel),
    })));
  }

  async mediaSent(id: string, actor?: Actor) {
    const lead = await this.findOne(id);
    if (actor?.role === 'sales_lead') await this.assertSalesReadAccess(lead, actor);
    return this.assets.deliveriesForLead(id);
  }

  async listMessages(id: string, actor?: Actor) {
    const lead = await this.findOne(id);
    if (actor?.role === 'sales_lead') await this.assertSalesReadAccess(lead, actor);
    const messages = await this.messageModel.find({ leadId: id }).sort({ occurredAt: 1 }).lean().exec();
    return Promise.all(messages.map(async (message) => {
      const row = message as unknown as Record<string, unknown>;
      return this.presentMessage({
        ...row,
        actorLabel: await this.resolveStoredActorLabel(String(row.actorType ?? ''), String(row.actorId ?? ''), String(row.actorLabel ?? '')),
      });
    }));
  }

  async findForDailyOutreach() {
    return this.sortedNewLeads({ status: 'new', doNotContact: { $ne: true }, hiddenAsDuplicate: { $ne: true } }, 100);
  }

  private sortedNewLeads(match: Record<string, unknown>, limit = 100, skip = 0) {
    return this.leadModel.aggregate([
      { $match: match },
      { $addFields: { _sortPotential: { $ifNull: ['$potentialScore', '$score'] }, _sortReviews: { $ifNull: ['$reviewsCount', { $ifNull: ['$reviewCount', -1] }] } } },
      { $sort: { _sortPotential: -1, createdAt: -1, _sortReviews: -1, businessName: 1, _id: 1 } },
      { $skip: skip }, { $limit: limit },
      { $project: { _sortPotential: 0, _sortReviews: 0 } },
    ]).collation({ locale: 'vi' }).exec();
  }

  async getSentTodayCount() {
    const { start, end } = zonedDayRange();
    return this.leadModel.countDocuments({ lastContactedAt: { $gte: start, $lt: end } }).exec();
  }

  async approveLead(id: string, actor: Actor) {
    const lead = await this.findOne(id); const previous = lead.status; const at = this.now();
    lead.status = 'approved';
    if (previous !== lead.status) {
      lead.status_changed_at = at;
      if (previous === 'new') this.rememberFirstContact(lead, actor, at, await this.displayActorLabel(actor));
    }
    this.markUpdated(lead, actor); await lead.save();
    await this.rememberStatus(id, previous, lead.status, actor);
    return this.present(lead, actor);
  }

  async markContacted(id: string, actor: Actor) {
    const lead = await this.findOne(id); const previous = lead.status; const at = this.now();
    lead.status = 'contacted'; lead.lastContactedAt = at;
    if (previous !== lead.status) {
      lead.status_changed_at = at;
      if (previous === 'new') this.rememberFirstContact(lead, actor, at, await this.displayActorLabel(actor));
    }
    this.markUpdated(lead, actor); await lead.save();
    await this.rememberStatus(id, previous, lead.status, actor);
    return this.present(lead, actor);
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
    const facebook = lead.facebook || input.facebook;
    const placeId = lead.placeId || input.placeId;
    const mapsUrl = lead.googleMapsUrl || input.mapsUrl;
    const countryCode = lead.countryCode || input.countryCode;
    const identity = inspectIdentity({ phone, whatsapp, instagramUrl, instagramHandle: lead.instagramHandle,
      facebookPath: lead.facebookPath, website, email, placeId, mapsUrl, countryCode,
      country: lead.country || input.country, city: lead.city || input.city, state: lead.state || input.state,
      address: lead.address || input.address, callingCode: lead.callingCode || input.callingCode });
    if (identity.errors.length) return filled;
    const websiteIdentity = inspectIdentity({ website });
    identity.facebookPath = describeWebsite(facebook).facebookPath ?? identity.facebookPath ?? lead.facebookPath;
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
    take('facebook', lead.facebook, input.facebook, 'facebook');
    if (facebook && describeWebsite(facebook).facebookPath) update.$set.facebookPath = describeWebsite(facebook).facebookPath;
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
    const phoneChanged = this.phoneIdentityChanged(lead, identity);
    if (filled.length || phoneChanged) {
      const score = await this.scorePotential(scoreInputFromRecord({
        phoneE164: identity.phoneE164, whatsappE164: identity.whatsappE164, instagramHandle: identity.instagramHandle,
        websiteDomain: identity.websiteDomain, email: identity.email ?? lead.email, address: (typeof update.$set.address === 'string' ? update.$set.address : lead.address),
        facebookPath: describeWebsite(facebook).facebookPath ?? lead.facebookPath, facebook,
        customerType: (update.$set.customerType as string | undefined) ?? lead.customerType,
        type: (update.$set.type as string | undefined) ?? lead.type,
      }));
      update.$set.score = score;
      update.$set.potentialScore = score;
      update.$set.lastUpdatedBy = this.updatedBy({ kind: 'bot', id: 'system', role: 'lead_finder', scopes: [], label: 'Bot tìm kiếm' });
    }
    if (!filled.length && !phoneChanged) return filled;
    await this.leadModel.updateOne({ _id: lead._id }, this.compactUpdate(update)).exec();
    if (identity.instagramHandle && websiteIdentity.instagramHandle && identity.instagramHandle !== websiteIdentity.instagramHandle) {
      await this.leadContactModel.create({ leadId: id, kind: 'ig', value: websiteIdentity.instagramHandle, source: 'bot', createdBy: 'system' });
    }
    if (identity.facebookPath && websiteIdentity.facebookPath && identity.facebookPath !== websiteIdentity.facebookPath) {
      await this.leadContactModel.create({ leadId: id, kind: 'facebook', value: websiteIdentity.facebookPath, source: 'bot', createdBy: 'system' });
    }
    if (typeof update.$set.score === 'number') await this.recordScoreChange(id, Number(lead.potentialScore ?? lead.score ?? 0), Number(update.$set.score), { kind: 'bot', id: 'system', role: 'lead_finder', scopes: [], label: 'Bot tìm kiếm' });
    return filled;
  }

  private present(lead: LeadDocument | Record<string, unknown>, actor: Actor) {
    const plain = (typeof (lead as LeadDocument).toObject === 'function'
      ? (lead as LeadDocument).toObject()
      : { ...lead }) as Record<string, unknown>;
    const identityIds = [actor.id, actor.linkedUserId].filter(Boolean);
    const identityLabel = actor.linkedUserLabel ?? (actor.role === 'sales_lead' ? actor.label : undefined);
    if (identityLabel && identityIds.includes(String(plain.ownerId ?? ''))) plain.ownerLabel = identityLabel;
    if (identityLabel && identityIds.includes(String(plain.holdBy ?? ''))) plain.holdByLabel = identityLabel;
    if (identityLabel && identityIds.includes(String(plain.contacted_by ?? ''))) plain.contacted_by_label = identityLabel;
    plain.countryInfo = normalizeCountry(plain.countryCode, plain.country, String(plain.phoneE164 ?? plain.whatsappE164 ?? plain.phone ?? plain.whatsapp ?? ''), plain.callingCode);
    return actor.role === 'viewer' ? maskLead(plain) : plain;
  }

  private async decorateLeadRows(rows: Array<Record<string, any>>): Promise<Array<Record<string, any>>> {
    return Promise.all(rows.map(async (lead) => {
      const id = String(lead._id);
      const [messageCount, sentQuote, nonNewHistory] = await Promise.all([
        this.messageModel?.countDocuments ? this.messageModel.countDocuments({ leadId: id }).exec() : 0,
        this.quoteModel?.findOne ? this.quoteModel.findOne({ leadId: id, sentAt: { $exists: true } }).sort({ sentAt: -1 }).lean().exec() : null,
        this.statusModel?.exists ? this.statusModel.exists({ leadId: id, to: { $nin: ['new', 'skipped'] } }) : null,
      ]);
      const previouslyContacted = messageCount > 0 || Boolean(nonNewHistory) || Boolean(lead.contacted_at || lead.contactedAt || lead.firstContactAt || lead.lastContactedAt || (lead.status && !['new', 'skipped'].includes(lead.status)));
      let awaitingQuoteReply = false;
      if (sentQuote?.sentAt) {
        const sentAt = new Date(sentQuote.sentAt);
        const [order, inbound] = await Promise.all([
          this.commercialModel?.findOne ? this.commercialModel.findOne({ leadId: id, kind: 'order', cancelled: { $ne: true }, createdAt: { $gte: sentAt } }).select('_id').lean().exec() : null,
          this.messageModel?.findOne ? this.messageModel.findOne({ leadId: id, direction: { $in: ['inbound', 'received', 'reply'] }, occurredAt: { $gt: sentAt } }).select('_id').lean().exec() : null,
        ]);
        awaitingQuoteReply = !order && !inbound && !['lost', 'skipped', 'do_not_contact'].includes(lead.status) && !lead.doNotContact;
      }
      return {
        ...lead,
        countryInfo: lead.countryInfo ?? normalizeCountry(lead.countryCode, lead.country, lead.phoneE164 || lead.whatsappE164 || lead.phone || lead.whatsapp, lead.callingCode),
        recommendedChannel: lead.whatsappE164 || lead.whatsapp ? 'whatsapp' : lead.instagramHandle || lead.instagramUrl ? 'instagram' : lead.phoneE164 || lead.phone ? 'phone' : lead.email ? 'email' : lead.website ? 'website' : null,
        previouslyContacted,
        awaitingQuoteReply,
        awaitingQuoteReplyLabel: awaitingQuoteReply ? 'Đã gửi báo giá, chờ khách' : null,
      };
    }));
  }

  private async presentWithDuplicates(lead: LeadDocument, actor: Actor) {
    const presented = this.present(lead, actor) as Record<string, unknown>;
    await this.applySalesIdentityLabel(presented, actor);
    const id = lead._id.toString();
    const links = await this.duplicateLinkModel.find({ $or: [{ leadA: id }, { leadB: id }] }).lean().exec();
    const otherIds = links.map((link) => link.leadA === id ? link.leadB : link.leadA);
    const others = otherIds.length ? await this.leadModel.find({ _id: { $in: otherIds } }).select('_id businessName status').lean().exec() : [];
    presented.duplicateMatches = others.map((other) => {
      const otherId = String(other._id);
      const link = links.find((candidate) => candidate.leadA === otherId || candidate.leadB === otherId);
      return { id: otherId, businessName: other.businessName, status: other.status, matchedOn: link?.matchedOn ?? [] };
    });
    return presented;
  }

  private async presentListWithDuplicates(leads: Record<string, unknown>[], actor: Actor) {
    if (!leads.length) return [];
    const ids = leads.map((lead) => String(lead._id));
    const links = await this.duplicateLinkModel.find({ $or: [{ leadA: { $in: ids } }, { leadB: { $in: ids } }] }).lean().exec();
    const otherIds = [...new Set(links.map((link) => ids.includes(link.leadA) ? link.leadB : link.leadA))];
    const others = otherIds.length ? await this.leadModel.find({ _id: { $in: otherIds } }).select('_id businessName status').lean().exec() : [];
    const byId = new Map(others.map((other) => [String(other._id), other]));
    const actorIds = actor.role === 'sales_lead' ? await this.actorIdentityIds(actor) : [];
    const actorLabel = actor.linkedUserLabel ?? actor.label;
    const byLead = new Map<string, typeof links>();
    for (const link of links) for (const id of ids) {
      if (link.leadA === id || link.leadB === id) byLead.set(id, [...(byLead.get(id) ?? []), link]);
    }
    return Promise.all(leads.map(async (lead) => {
      const id = String(lead._id);
      const duplicateMatches = (byLead.get(id) ?? []).flatMap((link) => {
        const otherId = link.leadA === id ? link.leadB : link.leadA;
        const other = byId.get(otherId);
        return other ? [{ id: otherId, businessName: other.businessName, status: other.status, matchedOn: link.matchedOn ?? [] }] : [];
      });
      const presented = { ...this.present(lead, actor), duplicateMatches } as Record<string, unknown>;
      if (actorIds.includes(String(presented.ownerId ?? ''))) presented.ownerLabel = actorLabel;
      if (actorIds.includes(String(presented.holdBy ?? ''))) presented.holdByLabel = actorLabel;
      if (actorIds.includes(String(presented.contacted_by ?? ''))) presented.contacted_by_label = actorLabel;
      return presented;
    }));
  }

  private async applySalesIdentityLabel(lead: Record<string, unknown>, actor: Actor) {
    if (actor.role !== 'sales_lead') return;
    const ids = await this.actorIdentityIds(actor);
    const label = actor.linkedUserLabel ?? actor.label;
    if (ids.includes(String(lead.ownerId ?? ''))) lead.ownerLabel = label;
    if (ids.includes(String(lead.holdBy ?? ''))) lead.holdByLabel = label;
    if (ids.includes(String(lead.contacted_by ?? ''))) lead.contacted_by_label = label;
  }

  private async secondaryContactsFor(leadIds: string[]) {
    const contactsByLead = new Map<string, Array<{ type: string; value: string; source: string; createdAt: Date | string | undefined }>>();
    if (!leadIds.length) return contactsByLead;
    const contacts = await this.leadContactModel.find({ leadId: { $in: leadIds } })
      .select('leadId kind value source createdAt').sort({ createdAt: 1 }).lean().exec();
    for (const contact of contacts as Array<Record<string, any>>) {
      const leadId = String(contact.leadId);
      const list = contactsByLead.get(leadId) ?? [];
      list.push({ type: contact.kind, value: contact.value, source: contact.source, createdAt: contact.createdAt });
      contactsByLead.set(leadId, list);
    }
    return contactsByLead;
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
      phoneNeedsReview: identity.phoneNeedsReview,
    };
  }

  private identityUpdate(identity: LeadIdentity) {
    const $set: Record<string, unknown> = {
      dedupeKeys: identity.dedupeKeys,
      dedupeConflict: false,
      hasPlaceId: Boolean(identity.placeId),
      phoneNeedsReview: identity.phoneNeedsReview,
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

  private async findMatches(identity: LeadIdentity, exceptId?: string, nameMatchKey?: string) {
    const clauses = matchFilter(identity);
    if (nameMatchKey) clauses.push({ nameMatchKey });
    if (!clauses.length) return [];
    return this.leadModel.find({ $or: clauses, ...(exceptId ? { _id: { $ne: exceptId } } : {}) }).exec();
  }

  private matchesDuplicate(lead: LeadDocument, identity: LeadIdentity, nameMatchKey: string, rules = DEFAULT_DUPLICATE_RULES) {
    const leadPhones = lead.phoneKeys ?? [];
    const comparable: string[] = [];
    const matched: string[] = [];
    const compare = (field: keyof typeof rules.enabled, left: string | undefined, right: string | undefined) => {
      if (!rules.enabled[field]) return;
      if (!left || !right) return;
      comparable.push(field);
      if (left === right) matched.push(field);
    };
    compare('name', lead.nameMatchKey ?? normalizeMatchName(lead.businessName), nameMatchKey);
    if (rules.enabled.phone && leadPhones.length && identity.phoneKeys.length) {
      comparable.push('phone');
      if (identity.phoneKeys.some((phone) => leadPhones.includes(phone))) matched.push('phone');
    }
    compare('instagram', lead.instagramHandle, identity.instagramHandle);
    compare('placeId', lead.placeId, identity.placeId);
    compare('domain', lead.websiteDomain, identity.websiteDomain);
    return { duplicate: matched.length >= Math.max(2, rules.minimumMatches) && matched.length > comparable.length / 2, matchedOn: matched, comparableCount: comparable.length };
  }

  private phoneIdentityChanged(lead: LeadDocument, identity: LeadIdentity) {
    return (identity.phoneE164 ?? undefined) !== (lead.phoneE164 ?? undefined)
      || (identity.whatsappE164 ?? undefined) !== (lead.whatsappE164 ?? undefined);
  }

  private async scorePotential(input: ScoreInput) {
    const stored = await this.settingsModel.findOne({ key: 'scoreWeights' }).lean().exec();
    const raw = stored?.value as Partial<typeof DEFAULT_SCORE_WEIGHTS> | undefined;
    const weights = { ...DEFAULT_SCORE_WEIGHTS };
    for (const key of Object.keys(weights) as Array<keyof typeof weights>) {
      const value = raw?.[key];
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) weights[key] = value;
    }
    return scoreLead(input, weights);
  }

  private async getDuplicateRules() {
    const stored = await this.settingsModel.findOne({ key: 'duplicateRules' }).lean().exec();
    const raw = stored?.value as { enabled?: Partial<typeof DEFAULT_DUPLICATE_RULES.enabled>; minimumMatches?: number } | undefined;
    return {
      enabled: { ...DEFAULT_DUPLICATE_RULES.enabled, ...(raw?.enabled ?? {}) },
      minimumMatches: typeof raw?.minimumMatches === 'number' && Number.isInteger(raw.minimumMatches) && raw.minimumMatches >= 2
        ? raw.minimumMatches
        : DEFAULT_DUPLICATE_RULES.minimumMatches,
    };
  }

  private summaries(matches: LeadDocument[], identity: LeadIdentity): MatchSummary[] {
    return matches.map((lead) => ({
      id: lead._id.toString(),
      businessName: lead.businessName,
      status: lead.status,
      matchedOn: matchedFields(lead, identity),
    }));
  }

  private duplicateResult(matches: LeadDocument[], identity: LeadIdentity, nameMatchKey = ''): IngestResult {
    const summaries = matches.map((lead) => ({
      id: lead._id.toString(),
      businessName: lead.businessName,
      status: lead.status,
      matchedOn: this.matchesDuplicate(lead, identity, nameMatchKey).matchedOn,
    }));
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
    extra?: { lostReason?: string; skipReason?: string; skipReasonNote?: string; via?: string; direction?: string },
  ) {
    if (from === to) return;
    await this.statusModel.create({
      leadId: id,
      from: from || undefined,
      to,
      at: new Date(),
      actorType: actor?.kind ?? 'system',
      actorId: actor?.id ?? 'system',
      actorLabel: actor ? this.actorLabel(actor) : 'Hệ thống',
      lostReason: extra?.lostReason,
      skipReason: extra?.skipReason,
      skipReasonNote: extra?.skipReasonNote,
    });
    if (!actor || !from) return;
    await this.audit.record({
      action: 'lead.status_change',
      actor,
      targetType: 'lead',
      targetId: id,
      metadata: { from, to, via: extra?.via ?? null, direction: extra?.direction ?? null, lostReason: extra?.lostReason ?? null, skipReason: extra?.skipReason ?? null, skipReasonNote: extra?.skipReasonNote ?? null },
    });
  }

  private rememberFirstContact(lead: LeadDocument, actor: Actor, at: Date, label = actor.label) {
    if (!lead.contacted_by) {
      lead.contacted_by = actor.linkedUserId ?? actor.id;
      lead.contacted_by_label = actor.linkedUserId ? actor.linkedUserLabel ?? label : actor.role === 'admin' ? 'Admin' : label;
    }
    if (!lead.contacted_at) lead.contacted_at = at;
  }

  private presentMessage(message: Record<string, unknown>) {
    const direction = typeof message.direction === 'string' ? canonicalDirection(message.direction) ?? message.direction : message.direction;
    return { ...message, direction };
  }

  async claimLead(id: string, actor: Actor) {
    const now = this.now();
    await this.expireHolds(now);
    const lead = await this.findOne(id);
    if (lead.doNotContact) throw new ForbiddenException('Khách đã được đánh dấu Không liên hệ');
    if (lead.status !== 'new') throw new BadRequestException('Chỉ nhận khách ở trạng thái Mới');
    const currentHolder = lead.ownerId ?? lead.holdBy;
    const actorIds = await this.actorIdentityIds(actor);
    if (currentHolder && !actorIds.includes(currentHolder)) {
      throw new ForbiddenException('Khách đang được giữ bởi nhân viên khác');
    }
    // Repeating the claim request for the current holder is a no-op. In particular,
    // it must not consume another daily reservation or extend the original hold.
    if (actorIds.includes(lead.holdBy ?? '') && lead.holdUntil && lead.holdUntil > now) {
      return this.present(lead, actor);
    }
    if (actor.role !== 'admin') {
      const limit = await this.firstContactUsage('instagram', now, this.ownerId(actor), id);
      if (limit.remaining <= 0) throw new ForbiddenException(`Đã đạt ${limit.used}/${limit.limit} hôm nay`);
      const queue = await this.currentQueue(actor);
      if (!queue.leads.some((item) => String(item._id) === id)) throw new ConflictException('Khách này không nằm trong hàng đợi hiện tại');
    }
    const hours = await this.settingNumber('holdHours', 24);
    lead.holdBy = this.ownerId(actor);
    lead.holdByLabel = actor.linkedUserLabel ?? actor.label;
    lead.holdUntil = new Date(now.getTime() + hours * 60 * 60 * 1000);
    lead.holdClaimedAt = now;
    this.markUpdated(lead, actor);
    await lead.save();
    await this.audit.record({ action: 'lead.claim', actor, targetType: 'lead', targetId: id, metadata: { holdUntil: lead.holdUntil.toISOString(), ...(actor.keyId ? { viaApiKeyId: actor.keyId } : {}) } });
    return this.present(lead, actor);
  }

  async releaseHold(id: string, actor: Actor) {
    if (actor.role !== 'admin') throw new ForbiddenException('Chỉ Admin được thả lượt giữ khách');
    const lead = await this.findOne(id);
    lead.holdBy = undefined; lead.holdByLabel = undefined; lead.holdUntil = undefined; lead.holdClaimedAt = undefined;
    this.markUpdated(lead, actor);
    await lead.save();
    await this.audit.record({ action: 'lead.release_hold', actor, targetType: 'lead', targetId: id });
    return this.present(lead, actor);
  }

  private async firstContactUsage(channel: string, now = this.now(), userId?: string, excludeLeadId?: string) {
    const { start, end } = zonedDayRange(now, 'Asia/Ho_Chi_Minh');
    const userIds = userId && this.apiKeyModel
      ? [userId, ...(await this.apiKeyModel.find({ linkedUserId: userId }).select('_id').lean().exec()).map((key) => String(key._id))]
      : userId ? [userId] : undefined;
    const sent = await this.messageModel.countDocuments({
      firstContact: true,
      ...(userIds ? { actorId: { $in: userIds } } : {}),
      $or: [
        { loggedAt: { $gte: start, $lt: end } },
        { loggedAt: { $exists: false }, occurredAt: { $gte: start, $lt: end } },
      ],
    }).exec();
    const reserved = await this.leadModel.countDocuments({
      holdBy: userIds ? { $in: userIds } : userId,
      holdClaimedAt: { $gte: start, $lt: end },
      holdUntil: { $gt: now },
      firstContactAt: { $exists: false },
      status: 'new',
      doNotContact: { $ne: true },
      ...(excludeLeadId ? { _id: { $ne: excludeLeadId } } : {}),
    }).exec();
    const skipped = await this.leadModel.countDocuments({
      skipQuotaAt: { $gte: start, $lt: end },
      ...(userIds ? { skipQuotaBy: { $in: userIds } } : userId ? { skipQuotaBy: userId } : {}),
      ...(excludeLeadId ? { _id: { $ne: excludeLeadId } } : {}),
    }).exec();
    const used = sent + reserved + skipped;
    const limit = await this.settingNumber('firstContactLimit', firstContactLimit(channel));
    return { channel, limit, used, remaining: Math.max(limit - used, 0), date: zonedDateKey(now, 'Asia/Ho_Chi_Minh') };
  }

  private async settingNumber(key: string, fallback: number) {
    const setting = await this.settingsModel.findOne({ key }).lean().exec();
    const value = setting?.value?.value;
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
  }

  private async settingList(key: string, fallback: string[]) {
    const setting = await this.settingsModel.findOne({ key }).lean().exec();
    const items = setting?.value?.items;
    return Array.isArray(items) && items.every((item) => typeof item === 'string') ? items : fallback;
  }

  private now() {
    return new Date();
  }

  private async expireHolds(now = this.now()) {
    await this.leadModel.updateMany(
      { holdUntil: { $lte: now }, firstContactAt: { $exists: false }, ownerId: { $exists: false } },
      { $unset: { holdBy: 1, holdByLabel: 1, holdUntil: 1, holdClaimedAt: 1 } },
    ).exec();

  }

  private async assertOwner(lead: LeadDocument, actor: Actor) {
    if (actor.role === 'admin') return;
    const owner = lead.ownerId ?? lead.holdBy ?? lead.contacted_by;
    if (!owner) throw new ForbiddenException('Hãy nhận khách trước khi cập nhật hoặc liên hệ');
    if (!(await this.actorIdentityIds(actor)).includes(owner)) throw new ForbiddenException('Khách đang thuộc về nhân viên khác');
  }

  private ownerId(actor: Actor) { return actor.linkedUserId ?? actor.id; }

  private async actorIdentityIds(actor: Actor): Promise<string[]> {
    const ids = new Set([this.ownerId(actor), actor.id]);
    const userId = actor.linkedUserId ?? (actor.kind === 'user' && actor.role === 'sales_lead' ? actor.id : undefined);
    if (userId && this.apiKeyModel) {
      const keys = await this.apiKeyModel.find({ linkedUserId: userId }).select('_id').lean().exec();
      for (const key of keys) ids.add(String(key._id));
    }
    return [...ids];
  }

  private markUpdated(lead: LeadDocument, actor: Actor, actorLabel?: string) {
    lead.lastUpdatedBy = this.updatedBy(actor, actorLabel);
  }

  private updatedBy(actor: Actor, actorLabel?: string) {
    const actorType = actor.kind === 'bot'
      ? actor.role === 'lead_finder' ? 'search_bot' : 'sales_bot'
      : actor.role === 'admin' ? 'admin' : 'user';
    return { actorType, actorId: actor.id, actorLabel: actorLabel ?? this.actorLabel(actor), at: this.now() };
  }

  private async displayActorLabel(actor: Actor) {
    if (actor.linkedUserLabel) return actor.linkedUserLabel;
    if (actor.kind === 'bot' || actor.role === 'admin' || !this.userModel) return this.actorLabel(actor);
    const user = await this.userModel.findById(actor.id).select('name').lean().exec();
    return user?.name?.trim() || this.actorLabel(actor);
  }

  private async resolveStoredActorLabel(actorType?: string, actorId?: string, fallback?: string) {
    if (!actorId || !this.userModel) return fallback;
    let linkedUserId: string | undefined;
    if (actorType === 'bot' || actorType === 'sales_bot' || fallback === 'Bot sales') {
      const key: any = await this.apiKeyModel?.findById(actorId).select('linkedUserId').lean().exec();
      linkedUserId = key?.linkedUserId ? String(key.linkedUserId) : undefined;
    }
    if (actorType !== 'user' && !linkedUserId) return fallback;
    const user = await this.userModel.findById(linkedUserId ?? actorId).select('name').lean().exec();
    return user?.name?.trim() || fallback;
  }

  private actorLabel(actor: Actor) {
    if (actor.linkedUserLabel) return actor.linkedUserLabel;
    if (actor.kind === 'bot') return actor.role === 'lead_finder' ? 'Bot tìm kiếm' : actor.role === 'sales_lead' ? 'Bot sales' : actor.label;
    return actor.role === 'admin' ? 'Admin' : actor.label;
  }

  private async recordScoreChange(leadId: string, oldScore: number, newScore: number, actor: Actor) {
    if (oldScore === newScore || !this.scoreEventModel) return;
    const updated = this.updatedBy(actor, await this.displayActorLabel(actor));
    await this.scoreEventModel.create({ leadId, oldScore, newScore, ...updated, at: updated.at });
  }

  private async recomputeOrderValue(lead: LeadDocument) {
    const orders = await this.commercialModel.find({ leadId: lead._id.toString(), kind: 'order', cancelled: { $ne: true }, status: { $ne: 'cancelled' } }).lean().exec();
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

  private missingFieldQuery(value: string) {
    const blank = (field: string) => ({ $or: [{ [field]: { $exists: false } }, { [field]: null }, { [field]: '' }] });
    const checks: Record<string, object> = {
      ig: { $and: [blank('instagramUrl'), blank('instagramHandle')] },
      phone: blank('phoneE164'),
      whatsapp: { $and: [blank('whatsapp'), blank('whatsappE164')] },
      website: blank('website'), email: blank('email'), facebook: blank('facebook'),
      address: blank('address'), city: blank('city'),
    };
    const fields = value.split(',').map((field) => field.trim()).filter(Boolean);
    const unknown = fields.find((field) => !checks[field]);
    if (unknown) throw new BadRequestException(`Trường missing không hợp lệ: ${unknown}`);
    return fields.length ? { $or: fields.map((field) => checks[field]) } : undefined;
  }
}

export function normalizeLeadSort(sort?: string): 'score_desc' | 'createdAt_asc' | 'createdAt_desc' | undefined {
  if (sort === undefined || sort === '' || sort === 'score_desc') return 'score_desc';
  if (sort === 'createdAt_asc' || sort === 'oldest') return 'createdAt_asc';
  if (sort === 'createdAt_desc' || sort === 'newest') return 'createdAt_desc';
  return undefined;
}

export function mongoLeadSort(sort: 'score_desc' | 'createdAt_asc' | 'createdAt_desc'): Record<string, 1 | -1> {
  if (sort === 'createdAt_asc') return { createdAt: 1, _id: 1 };
  if (sort === 'createdAt_desc') return { createdAt: -1, _id: 1 };
  return { potentialScore: -1, score: -1, createdAt: -1, _id: 1 };
}
