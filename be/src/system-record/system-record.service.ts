import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import type { Actor } from '../auth/roles';
import { LeadsService } from '../leads/leads.service';
import { UpdateLeadContactDto } from '../leads/dto/update-lead-contact.dto';
import { CrawlDuplicate, CrawlRun, MessageTemplate, Setting, SystemNote } from './schemas';

@Injectable()
export class SystemRecordService {
  constructor(
    @InjectModel(CrawlRun.name) private readonly runs: Model<CrawlRun>,
    @InjectModel(CrawlDuplicate.name) private readonly duplicatesModel: Model<CrawlDuplicate>,
    @InjectModel(SystemNote.name) private readonly notes: Model<SystemNote>,
    @InjectModel(Setting.name) private readonly settingsModel: Model<Setting>,
    @InjectModel(MessageTemplate.name) private readonly templatesModel: Model<MessageTemplate>,
    private readonly leads: LeadsService,
    private readonly audit: AuditService,
  ) {}

  async createCrawl(input: { records: Record<string, unknown>[]; criteria?: Record<string, unknown>; rawFile?: unknown }, actor: Actor) {
    if (!Array.isArray(input.records)) throw new BadRequestException('records phải là một danh sách');
    const run = await this.runs.create({ bot: actor.label, criteria: input.criteria ?? {}, rawFile: input.rawFile ?? input.records, received: input.records.length });
    let added = 0;
    let duplicates = 0;
    let errors = 0;
    const batchLeadIds = new Set<string>();
    for (const raw of input.records) {
      const name = this.value(raw, 'businessName', 'name', 'title');
      if (!name) { errors += 1; continue; }
      const result = await this.leads.ingest({
        businessName: name,
        customerType: this.value(raw, 'customerType', 'type', 'categoryName'),
        country: this.value(raw, 'country'), market: this.value(raw, 'market'), countryCode: this.value(raw, 'countryCode'), callingCode: this.value(raw, 'callingCode'),
        state: this.value(raw, 'state'), city: this.value(raw, 'city'),
        address: this.value(raw, 'address'), website: this.value(raw, 'website'),
        placeId: this.value(raw, 'placeId'), phone: this.value(raw, 'phone'), whatsapp: this.value(raw, 'whatsapp'),
        instagram: this.value(raw, 'instagram', 'instagramUrl'), facebook: this.value(raw, 'facebook'), email: this.value(raw, 'email'),
        mapsUrl: this.value(raw, 'mapsUrl', 'googleMapsUrl'), source: this.value(raw, 'source') ?? 'crawl',
        rating: this.numeric(raw.rating) ?? this.numeric(raw.totalScore),
        reviewsCount: this.integer(raw.reviewsCount),
      }, actor);
      if (result.outcome === 'added') { added += 1; batchLeadIds.add(result.leadId); continue; }
      if (result.outcome === 'error') { errors += 1; continue; }
      duplicates += 1;
      await this.duplicatesModel.create({
        crawlRunId: run._id.toString(),
        rawRecord: raw,
        leadId: result.leadId,
        leadName: result.matches.find((match) => match.id === result.leadId)?.businessName,
        matchedOn: result.matchedOn,
        sameBatch: batchLeadIds.has(result.leadId),
      });
    }
    run.added = added;
    run.duplicates = duplicates;
    run.errorCount = errors;
    await run.save();
    await this.audit.record({ action: 'crawl.run', actor, targetType: 'crawl_run', targetId: run._id.toString(), metadata: { received: input.records.length, added, duplicates, errors } });
    return { id: run._id.toString(), received: run.received, added, duplicates, errors };
  }

  listCrawls(limit = 50, skip = 0) {
    const safe = Number.isFinite(limit) ? Math.min(Math.max(Math.floor(limit), 1), 200) : 50;
    const offset = Number.isFinite(skip) ? Math.max(Math.floor(skip), 0) : 0;
    return this.runs.find().sort({ createdAt: -1 }).skip(offset).limit(safe).select('-rawFile').lean().exec();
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

  enrich(id: string, body: UpdateLeadContactDto, actor: Actor) { return this.leads.enrich(id, body, actor); }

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

  templates(includeInactive = false) {
    return this.templatesModel.find(includeInactive ? {} : { active: true }).sort({ name: 1 }).lean().exec();
  }

  async createTemplate(input: { name: string; channel: string; body: string; active?: boolean }, actor: Actor) {
    if (!['instagram', 'whatsapp'].includes(input.channel)) throw new BadRequestException('Kênh mẫu tin không hợp lệ');
    const template = await this.templatesModel.create({ name: input.name.trim(), channel: input.channel, body: input.body.trim(), active: input.active ?? true });
    await this.audit.record({ action: 'message_template.create', actor, targetType: 'message_template', targetId: template._id.toString() });
    return template;
  }

  async updateTemplate(id: string, input: { name?: string; channel?: string; body?: string; active?: boolean }, actor: Actor) {
    if (input.channel && !['instagram', 'whatsapp'].includes(input.channel)) throw new BadRequestException('Kênh mẫu tin không hợp lệ');
    const template = await this.templatesModel.findByIdAndUpdate(id, { $set: {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.channel !== undefined ? { channel: input.channel } : {}),
      ...(input.body !== undefined ? { body: input.body.trim() } : {}),
      ...(input.active !== undefined ? { active: input.active } : {}),
    } }, { new: true, runValidators: true }).exec();
    if (!template) throw new NotFoundException('Không tìm thấy mẫu tin');
    await this.audit.record({ action: 'message_template.update', actor, targetType: 'message_template', targetId: id });
    return template;
  }

  async listMissing(missing: string | undefined, actor: Actor) {
    const requested = new Set((missing ?? '').split(',').map((part) => part.trim().toLowerCase()).filter(Boolean));
    if (!requested.size) return this.leads.findAll({}, actor);
    const allowed = new Set(['ig', 'phone', 'whatsapp', 'website', 'email', 'facebook', 'address']);
    if ([...requested].some((key) => !allowed.has(key))) throw new BadRequestException('Trường missing không hợp lệ');
    const all = await this.leads.findAll({}, actor);
    return all.filter((lead) => [...requested].some((key) => {
      if (key === 'ig') return !lead['instagramHandle'] && !lead['instagramUrl'];
      if (key === 'phone') return !lead['phoneE164'];
      return !lead[key];
    }));
  }

  private value(record: Record<string, unknown>, ...keys: string[]) {
    for (const key of keys) if (typeof record[key] === 'string' && (record[key] as string).trim()) return (record[key] as string).trim();
    return undefined;
  }

  private numeric(value: unknown) { const number = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN; return Number.isFinite(number) ? number : undefined; }
  private integer(value: unknown) { const number = this.numeric(value); return number !== undefined && Number.isInteger(number) && number >= 0 ? number : undefined; }
}
