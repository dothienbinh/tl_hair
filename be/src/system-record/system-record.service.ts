import { BadRequestException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { createHash } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import type { Actor } from '../auth/roles';
import { LeadsService } from '../leads/leads.service';
import { UpdateLeadContactDto } from '../leads/dto/update-lead-contact.dto';
import { parseCityStateCountry } from '../imports/mappers/sheet';
import { selectPhoneSource } from '../identity/normalize';
import { CrawlDuplicate, CrawlRun, MessageTemplate, Setting, SystemNote } from './schemas';
import { withRenderedBody, type ContactInfo } from './contact-footer';
import { createStartupIndexes } from '../migrations/startup-indexes';

@Injectable()
export class SystemRecordService implements OnModuleInit {
  constructor(
    @InjectModel(CrawlRun.name) private readonly runs: Model<CrawlRun>,
    @InjectModel(CrawlDuplicate.name) private readonly duplicatesModel: Model<CrawlDuplicate>,
    @InjectModel(SystemNote.name) private readonly notes: Model<SystemNote>,
    @InjectModel(Setting.name) private readonly settingsModel: Model<Setting>,
    @InjectModel(MessageTemplate.name) private readonly templatesModel: Model<MessageTemplate>,
    private readonly leads: LeadsService,
    private readonly audit: AuditService,
  ) {}

  async onModuleInit() {
    await createStartupIndexes([this.runs]);
  }

  async createCrawl(input: { records: Record<string, unknown>[]; criteria?: Record<string, unknown>; rawFile?: unknown; runId?: string; cost?: number }, actor: Actor) {
    if (!Array.isArray(input.records)) throw new BadRequestException('records phải là một danh sách');
    if (!input.records.length) throw new BadRequestException('Không có bản ghi nào để nhập');
    const runId = input.runId?.trim() || undefined;
    let run;
    if (runId) {
      const existing = await this.runs.findOne({ runId }).select('_id').exec();
      const runKey = existing?._id ?? deterministicCrawlRunId(runId);
      const identityFilter = existing ? { _id: runKey } : { _id: runKey, runId };
      const createOrRead = () => this.runs.findOneAndUpdate(identityFilter, { $setOnInsert: {
        runId, bot: actor.label, criteria: input.criteria ?? {}, rawFile: [], received: 0, added: 0, duplicates: 0, errorCount: 0,
      } }, { upsert: true, new: true, setDefaultsOnInsert: true }).exec();
      try {
        run = await createOrRead();
      } catch (error) {
        // Concurrent upserts share the deterministic _id. The winner created the run.
        if ((error as { code?: number })?.code !== 11000) throw error;
        run = await this.runs.findOne({ runId }).exec();
        if (!run) throw error;
      }
    } else {
      run = await this.runs.create({ bot: actor.label, criteria: input.criteria ?? {}, rawFile: input.rawFile ?? input.records, received: input.records.length });
    }
    let added = 0;
    let duplicates = 0;
    let errors = 0;
    const batchLeadIds = new Set<string>();
    const results: Array<Record<string, unknown>> = [];
    for (let index = 0; index < input.records.length; index += 1) {
      const raw = input.records[index];
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        errors += 1;
        results.push({ row: index, status: 'error', reason: 'Bản ghi phải là một đối tượng' });
        continue;
      }
      try {
        const row = this.normalizedRecord(raw as Record<string, unknown>);
        const name = this.value(row, 'businessName');
        if (!name) {
          errors += 1;
          results.push({ row: index, status: 'error', reason: 'Thiếu tên khách hàng' });
          continue;
        }
        const countryCode = this.value(row, 'countryCode');
        const callingCode = this.value(row, 'callingCode') ?? (typeof row.callingCode === 'number' && Number.isFinite(row.callingCode) ? String(Math.trunc(row.callingCode)) : undefined);
        const address = this.value(row, 'address');
        const addressParts = parseCityStateCountry(address, countryCode);
        const inferredCountry = !countryCode ? this.callingCountry(callingCode ?? '') ?? addressParts.country : undefined;
        const result = await this.leads.ingest({
          businessName: name,
          customerType: this.value(row, 'customerType', 'type', 'categoryName'), type: this.value(row, 'categoryName'),
          country: this.value(row, 'country') ?? inferredCountry, market: this.value(row, 'market'), countryCode: countryCode ?? inferredCountry, callingCode,
          state: this.value(row, 'state') ?? addressParts.state,
          city: this.value(row, 'city') ?? addressParts.city,
          address, street: this.value(row, 'street'),
          website: this.value(row, 'website', 'domain', 'websiteDomain'), placeId: this.value(row, 'placeId'),
          phone: selectPhoneSource(row.phoneUnformatted, row.phone), whatsapp: this.value(row, 'whatsapp'),
          instagram: this.value(row, 'instagram', 'instagramUrl'), facebook: this.value(row, 'facebook'), email: this.value(row, 'email'),
          mapsUrl: this.value(row, 'mapsUrl', 'googleMapsUrl', 'url'), source: this.value(row, 'source') ?? 'crawl',
          rating: this.numeric(row.rating) ?? this.numeric(row.totalScore), reviewsCount: this.integer(row.reviewsCount) ?? this.integer(row.reviewCount),
        }, actor);
        if (result.outcome === 'added') {
          added += 1; batchLeadIds.add(result.leadId);
          results.push({ row: index, status: result.suspectedDuplicateOf ? 'suspected_duplicate' : 'added', leadId: result.leadId,
            ...(result.suspectedDuplicateOf ? { matchedLeadId: result.suspectedDuplicateOf, criteria: ['name', 'city'] } : {}) });
          continue;
        }
        if (result.outcome === 'error') { errors += 1; results.push({ row: index, status: 'error', reason: result.reason }); continue; }
        duplicates += 1;
        await this.duplicatesModel.create({ crawlRunId: run._id.toString(), rawRecord: raw, leadId: result.leadId,
          leadName: result.matches.find((match) => match.id === result.leadId)?.businessName,
          matchedOn: result.matchedOn, sameBatch: batchLeadIds.has(result.leadId) });
        results.push({ row: index, status: 'duplicate', matchedLeadId: result.leadId, criteria: result.matchedOn });
      } catch (error) {
        errors += 1;
        results.push({ row: index, status: 'error', reason: error instanceof Error ? error.message : 'Không thể xử lý bản ghi' });
      }
    }
    if (runId) {
      await this.runs.updateOne({ _id: run._id }, {
        $inc: { received: input.records.length, added, duplicates, errorCount: errors },
        $push: { rawFile: { $each: input.records } },
      }).exec();
      if (input.cost !== undefined) await this.runs.updateOne({ _id: run._id, cost: { $exists: false } }, { $set: { cost: input.cost } }).exec();
    } else {
      run.added = added;
      run.duplicates = duplicates;
      run.errorCount = errors;
      await run.save();
    }
    await this.audit.record({ action: 'crawl.run', actor, targetType: 'crawl_run', targetId: run._id.toString(), metadata: { received: input.records.length, added, duplicates, errors } });
    const suspected = results.filter((item) => item.status === 'suspected_duplicate').length;
    const storedRun = runId ? await this.runs.findById(run._id).lean().exec() : run;
    return { id: run._id.toString(), received: storedRun?.received ?? input.records.length, added: storedRun?.added ?? added, addedClean: added - suspected, duplicates: storedRun?.duplicates ?? duplicates, suspected, errors: storedRun?.errorCount ?? errors, results };
  }

  listCrawls(limit = 50, skip = 0) {
    const safe = Number.isFinite(limit) ? Math.min(Math.max(Math.floor(limit), 1), 200) : 50;
    const offset = Number.isFinite(skip) ? Math.max(Math.floor(skip), 0) : 0;
    return this.runs.find().sort({ createdAt: -1, _id: 1 }).skip(offset).limit(safe).select('-rawFile').lean().exec();
  }

  async raw(id: string) {
    const run = await this.runs.findById(id).select('rawFile').lean().exec();
    if (!run) throw new NotFoundException('Không tìm thấy lượt crawl');
    return run.rawFile;
  }

  async duplicates(id: string) {
    if (!await this.runs.exists({ _id: id })) throw new NotFoundException('Không tìm thấy lượt crawl');
    return this.duplicatesModel.find({ crawlRunId: id }).sort({ createdAt: 1 }).lean().exec();
  }

  listNotes() { return this.notes.find({ active: true }).sort({ updatedAt: -1 }).lean().exec(); }

  async createNote(body: string, actor: Actor) {
    const trimmed = body.trim();
    if (!trimmed) throw new BadRequestException('Ghi chú không được để trống');
    const note = await this.notes.create({ body: trimmed, updatedBy: actor.id });
    await this.audit.record({ action: 'system_note.create', actor, targetType: 'system_note', targetId: note._id.toString() });
    return note;
  }

  enrich(id: string, body: UpdateLeadContactDto, actor: Actor) {
    if (!Object.keys(body ?? {}).length) throw new BadRequestException('Không có thông tin để cập nhật');
    return this.leads.enrich(id, body, actor);
  }
  enrichByPlace(placeId: string, body: UpdateLeadContactDto, actor: Actor) {
    if (!Object.keys(body ?? {}).length) throw new BadRequestException('Không có thông tin để cập nhật');
    return this.leads.enrichByPlaceId(placeId, body, actor);
  }

  async settings() {
    const stored = await this.settingsModel.find().lean().exec();
    return Object.fromEntries(stored.map((setting) => [setting.key, setting.value]));
  }

  async updateSetting(key: string, value: Record<string, unknown>, actor: Actor) {
    if (!/^[a-z][a-zA-Z0-9]{1,60}$/.test(key)) throw new BadRequestException('Khóa cài đặt không hợp lệ');
    const setting = await this.settingsModel.findOneAndUpdate({ key }, { $set: { value } }, { upsert: true, new: true, setDefaultsOnInsert: true }).exec();
    await this.audit.record({ action: 'setting.update', actor, targetType: 'setting', targetId: key });
    return setting;
  }

  async contactInfo(): Promise<ContactInfo> {
    const setting = await this.settingsModel.findOne({ key: 'contactInfo' }).lean().exec();
    return (setting?.value as ContactInfo | undefined) ?? { websiteUrl: '', instagramUrl: '', whatsappNumber: '' };
  }

  async salesActive(): Promise<{ salesActive: boolean }> {
    const setting = await this.settingsModel.findOne({ key: 'salesActive' }).lean().exec();
    return { salesActive: setting ? (setting.value as { salesActive?: unknown })?.salesActive === true : true };
  }

  async updateSalesActive(salesActive: boolean, actor: Actor): Promise<{ salesActive: boolean; releasedCount?: number }> {
    await this.settingsModel.findOneAndUpdate({ key: 'salesActive' }, { $set: { value: { salesActive } } }, { upsert: true, new: true, setDefaultsOnInsert: true }).exec();
    await this.audit.record({ action: 'setting.update', actor, targetType: 'setting', targetId: 'salesActive' });
    if (!salesActive) {
      // Persist the pause first. If release fails, the API rejects and a repeated PATCH false retries release.
      const { releasedCount } = await this.leads.releaseAllSales(actor);
      return { salesActive, releasedCount };
    }
    return { salesActive };
  }

  async updateContactInfo(input: ContactInfo, actor: Actor): Promise<ContactInfo> {
    if (actor.kind !== 'user' || actor.role !== 'admin') throw new BadRequestException('Chỉ Admin được cập nhật thông tin liên hệ');
    const value = {
      websiteUrl: input.websiteUrl.trim(),
      instagramUrl: input.instagramUrl.trim(),
      whatsappNumber: input.whatsappNumber.trim(),
    };
    await this.settingsModel.findOneAndUpdate({ key: 'contactInfo' }, { $set: { value } }, { upsert: true, new: true, setDefaultsOnInsert: true }).exec();
    await this.audit.record({ action: 'setting.update', actor, targetType: 'setting', targetId: 'contactInfo' });
    return value;
  }

  templates(includeInactive = false) {
    return Promise.all([this.templatesModel.find(includeInactive ? {} : { active: true }).sort({ name: 1 }).lean().exec(), this.contactInfo()])
      .then(([rows, contact]) => rows.map((row) => withRenderedBody(row, contact)));
  }

  async createTemplate(input: { name: string; channel: string; body: string; bodyVi?: string; active?: boolean }, actor: Actor) {
    if (input.bodyVi !== undefined && (actor.kind !== 'user' || actor.role !== 'admin')) throw new BadRequestException('Chỉ Admin được cập nhật bản dịch tiếng Việt');
    if (!['instagram', 'whatsapp'].includes(input.channel)) throw new BadRequestException('Kênh mẫu tin không hợp lệ');
    const template = await this.templatesModel.create({ name: input.name.trim(), channel: input.channel, body: input.body.trim(), ...(input.bodyVi !== undefined ? { bodyVi: input.bodyVi.trim() } : {}), active: input.active ?? true });
    await this.audit.record({ action: 'message_template.create', actor, targetType: 'message_template', targetId: template._id.toString() });
    return withRenderedBody(template.toObject(), await this.contactInfo());
  }

  async updateTemplate(id: string, input: { name?: string; channel?: string; body?: string; bodyVi?: string; active?: boolean }, actor: Actor) {
    if (input.bodyVi !== undefined && (actor.kind !== 'user' || actor.role !== 'admin')) throw new BadRequestException('Chỉ Admin được cập nhật bản dịch tiếng Việt');
    if (input.channel && !['instagram', 'whatsapp'].includes(input.channel)) throw new BadRequestException('Kênh mẫu tin không hợp lệ');
    const template = await this.templatesModel.findByIdAndUpdate(id, { $set: {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.channel !== undefined ? { channel: input.channel } : {}),
      ...(input.body !== undefined ? { body: input.body.trim() } : {}),
      ...(input.bodyVi !== undefined ? { bodyVi: input.bodyVi.trim() } : {}),
      ...(input.active !== undefined ? { active: input.active } : {}),
    } }, { new: true, runValidators: true }).exec();
    if (!template) throw new NotFoundException('Không tìm thấy mẫu tin');
    await this.audit.record({ action: 'message_template.update', actor, targetType: 'message_template', targetId: id });
    return withRenderedBody(template.toObject(), await this.contactInfo());
  }

  async listMissing(missing: string | undefined, actor: Actor, options: { page?: number; limit?: number; search?: string; status?: string } = {}) {
    const requested = new Set((missing ?? '').split(',').map((part) => part.trim().toLowerCase()).filter(Boolean));
    const page = Math.max(1, Math.floor(options.page ?? 1));
    const limit = Math.max(1, Math.min(100, Math.floor(options.limit ?? 50)));
    if (!requested.size) return this.leads.findMissingPage(actor, [], { ...options, page, limit });
    const allowed = new Set(['ig', 'phone', 'whatsapp', 'website', 'email', 'facebook', 'address']);
    if ([...requested].some((key) => !allowed.has(key))) throw new BadRequestException('Trường missing không hợp lệ');
    return this.leads.findMissingPage(actor, [...requested], { ...options, page, limit });
  }

  private value(record: Record<string, unknown>, ...keys: string[]) {
    for (const key of keys) if (typeof record[key] === 'string' && (record[key] as string).trim()) return (record[key] as string).trim();
    return undefined;
  }

  private normalizedRecord(record: Record<string, unknown>) {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(record)) {
      const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
      const aliases: Record<string, string> = {
        title: 'businessName', businessname: 'businessName', name: 'businessName', phone: 'phone', phoneunformatted: 'phoneUnformatted',
        countrycode: 'countryCode', categoryname: 'categoryName', urlmap: 'mapsUrl', url: 'mapsUrl',
        googlemapsurl: 'googleMapsUrl', mapsurl: 'mapsUrl', placeid: 'placeId', callingcode: 'callingCode', domain: 'website', websitedomain: 'website',
        instagram: 'instagram', instagramurl: 'instagramUrl', website: 'website', street: 'street', address: 'address',
        country: 'country', city: 'city', state: 'state', whatsapp: 'whatsapp', email: 'email', facebook: 'facebook',
        reviews: 'reviewsCount', reviewcount: 'reviewsCount', reviewscount: 'reviewsCount', rating: 'rating',
        scrapedat: 'scrapedAt', source: 'source', market: 'market', type: 'type', customertype: 'customerType',
      };
      const target = aliases[normalized] ?? key;
      if (result[target] === undefined) result[target] = value;
    }
    return result;
  }

  private callingCountry(value: string) {
    const code = value.replace(/^\+/, '').trim();
    return ({ '1': 'US', '52': 'MX', '44': 'GB', '61': 'AU', '84': 'VN' } as Record<string, string>)[code];
  }

  private numeric(value: unknown) { const number = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN; return Number.isFinite(number) ? number : undefined; }
  private integer(value: unknown) { const number = this.numeric(value); return number !== undefined && Number.isInteger(number) && number >= 0 ? number : undefined; }
}

function deterministicCrawlRunId(runId: string): Types.ObjectId {
  return new Types.ObjectId(createHash('sha256').update(runId).digest('hex').slice(0, 24));
}
