import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AiService } from '../ai/ai.service';
import { ApifyService, DEFAULT_APIFY_SEARCH_STRINGS } from '../apify/apify.service';
import { CreateLeadDto } from './dto/create-lead.dto';
import { UpdateLeadContactDto } from './dto/update-lead-contact.dto';
import { Lead } from './schemas/lead.schema';
import { CrawlSettings } from './schemas/crawl-settings.schema';
import { CrawlHistory } from './schemas/crawl-history.schema';

const DAILY_OUTREACH_SEND_LIMIT = 50;
const APP_TIMEZONE = process.env.APP_TIMEZONE ?? 'Asia/Ho_Chi_Minh';

type LeadIdentityInput = Pick<
  CreateLeadDto,
  'businessName' | 'country' | 'countryCode' | 'callingCode' | 'city' | 'address' | 'street' | 'website' | 'instagramUrl' | 'whatsapp' | 'phone' | 'googleMapsUrl'
>;

type LeadIdentity = {
  strongKeys: string[];
  addressKey?: string;
  locationKey?: string;
};

@Injectable()
export class LeadsService {
  constructor(
    @InjectModel(Lead.name) private readonly leadModel: Model<Lead>,
    @InjectModel(CrawlSettings.name) private readonly crawlSettingsModel: Model<CrawlSettings>,
    @InjectModel(CrawlHistory.name) private readonly crawlHistoryModel: Model<CrawlHistory>,
    private readonly ai: AiService,
    private readonly apify: ApifyService,
  ) {}

  async importLeads(leads: CreateLeadDto[]) {
    const existingLeads = await this.leadModel.find().lean().exec();
    const strongIndex = new Map<string, any>();
    const addressIndex = new Map<string, any>();
    const locationIndex = new Map<string, any>();
    for (const existing of existingLeads) {
      this.addLeadToIdentityIndexes(existing, strongIndex, addressIndex, locationIndex);
    }

    const results = [];

    for (const lead of leads) {
      const identity = this.getLeadIdentity(lead);
      const existing = this.findDuplicateInIndexes(identity, strongIndex, addressIndex, locationIndex);
      if (existing) {
        results.push({ status: 'duplicate', lead: existing });
        continue;
      }

      const created = await this.leadModel.create({
        ...lead,
        source: lead.source ?? 'manual',
        dedupeKeys: [...identity.strongKeys, identity.addressKey, identity.locationKey].filter(Boolean),
      });
      this.addLeadToIdentityIndexes(created.toObject(), strongIndex, addressIndex, locationIndex);
      results.push({ status: 'created', lead: created });
    }

    const imported = results.filter((item) => item.status === 'created').length;
    return { imported, duplicates: results.length - imported, results };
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

  async findAll(filter: { status?: string; limit?: number }) {
    const query = filter.status ? { status: filter.status } : {};
    const request = this.leadModel.find(query).sort({ createdAt: -1 });
    if (filter.limit && filter.limit > 0) request.limit(filter.limit);
    return request.exec();
  }

  async findOne(id: string) {
    const lead = await this.leadModel.findById(id).exec();
    if (!lead) throw new NotFoundException('Lead not found');
    return lead;
  }

  async updateContact(id: string, contact: UpdateLeadContactDto) {
    const lead = await this.leadModel.findById(id).exec();
    if (!lead) throw new NotFoundException('Lead not found');

    if (contact.phone !== undefined) lead.phone = contact.phone.trim();
    if (contact.instagramUrl !== undefined) lead.instagramUrl = contact.instagramUrl.trim();
    await lead.save();
    return lead;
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

  private addLeadToIdentityIndexes(
    lead: LeadIdentityInput,
    strongIndex: Map<string, any>,
    addressIndex: Map<string, any>,
    locationIndex: Map<string, any>,
  ) {
    const identity = this.getLeadIdentity(lead);
    identity.strongKeys.forEach((key) => strongIndex.set(key, lead));
    if (identity.addressKey) addressIndex.set(identity.addressKey, lead);
    if (!identity.strongKeys.length && identity.locationKey) locationIndex.set(identity.locationKey, lead);
  }

  private findDuplicateInIndexes(
    identity: LeadIdentity,
    strongIndex: Map<string, any>,
    addressIndex: Map<string, any>,
    locationIndex: Map<string, any>,
  ) {
    for (const key of identity.strongKeys) {
      const lead = strongIndex.get(key);
      if (lead) return lead;
    }
    if (identity.addressKey && addressIndex.has(identity.addressKey)) return addressIndex.get(identity.addressKey);
    if (!identity.strongKeys.length && identity.locationKey && locationIndex.has(identity.locationKey)) {
      return locationIndex.get(identity.locationKey);
    }
    return null;
  }

  private getLeadIdentity(lead: LeadIdentityInput): LeadIdentity {
    const strongKeys = [
      this.getGoogleMapsKey(lead.googleMapsUrl),
      this.getWebsiteKey(lead.website),
      this.getInstagramKey(lead.instagramUrl),
      this.getPhoneKey(lead.phone, lead.countryCode, lead.callingCode),
      this.getPhoneKey(lead.whatsapp, lead.countryCode, lead.callingCode),
    ].filter((key): key is string => Boolean(key));
    const name = this.normalizeText(lead.businessName);
    const country = this.normalizeText(lead.countryCode || lead.country);
    const address = this.normalizeText(lead.address || lead.street);
    const city = this.normalizeText(lead.city);
    return {
      strongKeys: [...new Set(strongKeys)],
      addressKey: name && address ? `business-address:${name}:${address}:${country}` : undefined,
      locationKey: name && city && country ? `business-location:${name}:${city}:${country}` : undefined,
    };
  }

  private getGoogleMapsKey(value?: string) {
    const normalized = this.normalizeUrl(value);
    return normalized ? `google-maps:${normalized}` : undefined;
  }

  private getWebsiteKey(value?: string) {
    if (!value) return undefined;
    try {
      const url = new URL(value.includes('://') ? value : `https://${value}`);
      const hostname = url.hostname.toLowerCase().replace(/^www\./, '');
      return hostname ? `website:${hostname}` : undefined;
    } catch {
      return undefined;
    }
  }

  private getInstagramKey(value?: string) {
    if (!value) return undefined;
    const trimmed = value.trim().toLowerCase().replace(/^@/, '');
    if (/^[a-z0-9._]{1,30}$/.test(trimmed)) return `instagram:${trimmed}`;
    try {
      const url = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
      if (!/(^|\.)instagram\.com$/.test(url.hostname)) return undefined;
      const handle = url.pathname.split('/').filter(Boolean)[0];
      return handle ? `instagram:${handle.replace(/^@/, '')}` : undefined;
    } catch {
      return undefined;
    }
  }

  private getPhoneKey(value?: string, countryCode?: string, callingCode?: string) {
    if (!value) return undefined;
    const isInternational = /^\s*(\+|00)/.test(value);
    let digits = value.replace(/\D/g, '');
    if (digits.startsWith('00')) digits = digits.slice(2);
    if (digits.length < 7) return undefined;
    const dialCode = (callingCode ?? '').replace(/\D/g, '');
    if (isInternational) return `phone:${digits}`;
    if (dialCode) {
      const localNumber = digits.replace(/^0+/, '');
      return `phone:${digits.startsWith(dialCode) ? digits : `${dialCode}${localNumber}`}`;
    }
    const country = this.normalizeText(countryCode);
    return `phone-local:${country}:${digits}`;
  }

  private normalizeUrl(value?: string) {
    if (!value) return undefined;
    try {
      const url = new URL(value.includes('://') ? value : `https://${value}`);
      ['utm_source', 'utm_medium', 'utm_campaign', 'hl'].forEach((key) => url.searchParams.delete(key));
      url.hash = '';
      const path = url.pathname.replace(/\/$/, '');
      const query = url.searchParams.toString();
      return `${url.hostname.toLowerCase()}${path}${query ? `?${query}` : ''}`.toLowerCase();
    } catch {
      return undefined;
    }
  }

  private normalizeText(value?: string) {
    return (value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .replace(/\s+/g, ' ');
  }
}
