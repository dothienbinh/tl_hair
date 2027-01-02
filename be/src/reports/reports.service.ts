import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, PipelineStage } from 'mongoose';
import { appTimeZone, parseReportRange, zonedDateKey, zonedDayRange } from '../common/zoned-day';
import { MediaFlag } from '../assets/schemas/media-flag.schema';
import { AssetsService } from '../assets/assets.service';
import { ImportRun } from '../imports/schemas/import-run.schema';
import { CommercialDocumentRecord } from '../leads/schemas/commercial.schema';
import { Lead } from '../leads/schemas/lead.schema';
import { MessageLog } from '../leads/schemas/message-log.schema';
import { StatusEvent } from '../leads/schemas/status-event.schema';
import { User } from '../auth/schemas/user.schema';
import { CrawlRun, MessageTemplate, Setting } from '../system-record/schemas';
import { buildReport } from './report';
import { leadSeenAtExpression } from './seen-at';
import { replyRateForLeads } from './reply-rate';
import { phoneRegion } from '../identity/normalize';

@Injectable()
export class ReportsService {
  constructor(
    @InjectModel(Lead.name) private readonly leads: Model<Lead>,
    @InjectModel(MessageLog.name) private readonly messages: Model<MessageLog>,
    @InjectModel(StatusEvent.name) private readonly statuses: Model<StatusEvent>,
    @InjectModel(CommercialDocumentRecord.name) private readonly commercial: Model<CommercialDocumentRecord>,
    @InjectModel(MediaFlag.name) private readonly media: Model<MediaFlag>,
    @InjectModel(ImportRun.name) private readonly imports: Model<ImportRun>,
    @InjectModel(CrawlRun.name) private readonly crawls: Model<CrawlRun>,
    @InjectModel(MessageTemplate.name) private readonly templates: Model<MessageTemplate>,
    @InjectModel(Setting.name) private readonly settings: Model<Setting>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly assetsService: AssetsService,
  ) {}

  async geo(from?: string, to?: string) {
    const range = from || to ? parseReportRange(from, to) : undefined;
    if ((from || to) && !range) throw new BadRequestException('Khoảng ngày from/to không hợp lệ');
    const pipeline: PipelineStage[] = [
      { $match: { hiddenAsDuplicate: { $ne: true }, suspectedDuplicate: { $ne: true } } },
    ];
    if (range) pipeline.push(
      { $addFields: { seenAt: leadSeenAtExpression() } },
      { $match: { seenAt: { $gte: range.start, $lt: range.end } } },
    );
    pipeline.push({ $group: { _id: { country: '$country', countryCode: '$countryCode', city: '$city' }, count: { $sum: 1 } } });
    const rows = await this.leads.aggregate(pipeline).exec();
    const countries = new Map<string, { country: string; countryCode?: string; count: number }>();
    const cities = new Map<string, { city: string; country: string; countryCode?: string; count: number }>();
    const countryName = (country?: unknown, countryCode?: unknown) => {
      const code = phoneRegion(typeof countryCode === 'string' ? countryCode : undefined)
        ?? phoneRegion(typeof country === 'string' ? country : undefined);
      const value = typeof country === 'string' && country.trim() ? country : typeof countryCode === 'string' ? countryCode : '';
      return { key: code ?? value.trim().toLocaleLowerCase(), label: code ?? (value.trim() || 'Chưa rõ'), code };
    };
    for (const row of rows) {
      const place = countryName(row._id.country, row._id.countryCode);
      const countryEntry = countries.get(place.key) ?? { country: place.label, countryCode: place.code, count: 0 };
      countryEntry.count += Number(row.count);
      countries.set(place.key, countryEntry);
      const rawCity = typeof row._id.city === 'string' ? row._id.city.trim() : '';
      const city = rawCity ? rawCity.toLocaleLowerCase('vi').replace(/(^|\s)\p{L}/gu, (letter) => letter.toLocaleUpperCase('vi')) : 'Chưa rõ';
      const cityKey = `${place.key}\u0000${city.toLocaleLowerCase()}`;
      const cityEntry = cities.get(cityKey) ?? { city, country: place.label, countryCode: place.code, count: 0 };
      cityEntry.count += Number(row.count);
      cities.set(cityKey, cityEntry);
    }
    const sort = <T extends { count: number; country: string }>(items: T[]) => items.sort((a, b) => b.count - a.count || a.country.localeCompare(b.country, 'vi'));
    return {
      byCountry: sort([...countries.values()]).slice(0, 100),
      byCity: [...cities.values()].sort((a, b) => b.count - a.count || a.city.localeCompare(b.city, 'vi') || a.country.localeCompare(b.country, 'vi')).slice(0, 100),
    };
  }

  async stats() {
    const { start, end } = zonedDayRange();
    const [funnel, scores, replyRows, firstContactSent, skippedReservations, heldReservations, setting, notMessagedByWait] = await Promise.all([
      this.leads.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]).exec(),
      this.leads.aggregate([{ $match: { createdAt: { $gte: start, $lt: end } } }, { $group: { _id: { $switch: { branches: [
        { case: { $lt: [{ $ifNull: ['$potentialScore', '$score'] }, 40] }, then: '0-39' },
        { case: { $lt: [{ $ifNull: ['$potentialScore', '$score'] }, 70] }, then: '40-69' },
      ], default: '70-100' } }, count: { $sum: 1 } } }]).exec(),
      this.messages.aggregate([
        { $match: { occurredAt: { $gte: start, $lt: end }, direction: { $in: ['sent', 'outbound', 'reply', 'inbound'] } } },
        { $group: { _id: '$leadId', contacted: { $max: { $cond: [{ $in: ['$direction', ['sent', 'outbound']] }, 1, 0] } }, replied: { $max: { $cond: [{ $in: ['$direction', ['reply', 'inbound']] }, 1, 0] } } } },
      ]).exec(),
      this.messages.countDocuments({ firstContact: true, $or: [
        { loggedAt: { $gte: start, $lt: end } },
        { loggedAt: { $exists: false }, occurredAt: { $gte: start, $lt: end } },
      ] }).exec(),
      this.leads.countDocuments({ skipQuotaAt: { $gte: start, $lt: end } }).exec(),
      this.leads.countDocuments({ holdClaimedAt: { $gte: start, $lt: end }, holdUntil: { $gt: new Date() }, firstContactAt: { $exists: false }, status: 'new', doNotContact: { $ne: true } }).exec(),
      this.settings.findOne({ key: 'firstContactLimit' }).lean().exec(),
      this.notMessagedWaitCounts(),
    ]);
    const limit = typeof setting?.value?.value === 'number' ? setting.value.value : 20;
    const used = firstContactSent + skippedReservations + heldReservations;
    const contacted = replyRows.filter((row) => row.contacted > 0).length + skippedReservations;
    const replied = replyRows.filter((row) => row.contacted > 0 && row.replied > 0).length;
    const scoreDistributionInRange = scoreBuckets(scores);
    return {
      funnel: funnel.map((row) => ({ status: String(row._id ?? 'unknown'), count: row.count })),
      quota: { used, limit, remaining: Math.max(limit - used, 0) },
      replyRate: replyRateForLeads(contacted, replied),
      replyRateDefinition: 'replyRate là số lead đã nhận ít nhất một tin đến chia cho số lead có ít nhất một tin gửi đầu tiên trong khoảng ngày; mỗi lead chỉ tính một lần, không vượt quá 1.',
      scoreDistributionInRange,
      scoreDistribution: scoreDistributionInRange,
      scoreDistributionDefinition: 'scoreDistributionInRange đếm lead được tạo trong khoảng ngày theo dải điểm tiềm năng; scoreDistribution là alias cũ đã deprecated và giữ cùng dữ liệu.',
      notMessagedByWait,
      notMessagedByWaitDefinition: NOT_MESSAGED_WAIT_DEFINITION,
    };
  }

  async botReport(from?: string, to?: string) {
    const today = zonedDateKey();
    const report = await this.summary(from ?? today, to ?? today);
    const day = zonedDayRange();
    const range = parseReportRange(from ?? today, to ?? today)!;
    const names = new Map((await this.users.find({ active: true }).select('_id name').lean().exec()).map((user) => [String(user._id), user.name]));
    const [messageRows, events, dailyCrawl, sentActors, todaySentActors, replyActors, wonActors, droppedActors, skippedActors, skipContactActors, todaySkipQuotaActors, heldRows, setting] = await Promise.all([
      this.messages.aggregate([
        { $match: { occurredAt: { $gte: range.start, $lt: range.end }, direction: { $in: ['sent', 'outbound', 'reply', 'inbound'] } } },
        { $group: { _id: { channel: '$channel', direction: { $cond: [{ $in: ['$direction', ['sent', 'outbound']] }, 'sent', 'received'] } }, count: { $sum: 1 } } },
      ]).exec(),
      this.statuses.aggregate([
        { $match: { at: { $gte: range.start, $lt: range.end }, to: { $in: ['new', 'contacted', 'replied', 'interested', 'won', 'lost', 'skipped'] } } },
        { $group: { _id: '$to', count: { $sum: 1 } } },
      ]).exec(),
      this.crawls.aggregate([
        { $match: { createdAt: { $gte: range.start, $lt: range.end } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: appTimeZone() } }, runs: { $sum: 1 }, received: { $sum: '$received' }, added: { $sum: '$added' }, duplicates: { $sum: '$duplicates' }, errors: { $sum: '$errorCount' } } },
        { $sort: { _id: 1 } },
      ]).exec(),
      this.messages.aggregate([{ $match: { firstContact: true, occurredAt: { $gte: range.start, $lt: range.end } } }, { $group: { _id: '$actorId', count: { $sum: 1 }, name: { $first: '$actorLabel' } } }]).exec(),
      this.messages.aggregate([{ $match: { firstContact: true, $or: [
        { loggedAt: { $gte: day.start, $lt: day.end } },
        { loggedAt: { $exists: false }, occurredAt: { $gte: day.start, $lt: day.end } },
      ] } }, { $group: { _id: '$actorId', count: { $sum: 1 }, name: { $first: '$actorLabel' } } }]).exec(),
      this.messages.aggregate([{ $match: { direction: { $in: ['reply', 'inbound'] }, occurredAt: { $gte: range.start, $lt: range.end } } }, { $group: { _id: '$actorId', count: { $sum: 1 } } }]).exec(),
      this.leads.aggregate([{ $match: { status: 'won', updatedAt: { $gte: range.start, $lt: range.end } } }, { $group: { _id: '$ownerId', count: { $sum: 1 }, orderValue: { $sum: { $ifNull: ['$orderValue', 0] } } } }]).exec(),
      this.leads.aggregate([{ $match: { 'droppedBeforeMessage.at': { $gte: range.start, $lt: range.end } } }, { $group: { _id: '$droppedBeforeMessage.actor', count: { $sum: 1 }, name: { $first: '$droppedBeforeMessage.actorLabel' } } }]).exec(),
      this.leads.aggregate([{ $match: { skippedAt: { $gte: range.start, $lt: range.end }, skippedBy: { $exists: true } } }, { $group: { _id: '$skippedBy', count: { $sum: 1 } } }]).exec(),
      this.leads.aggregate([{ $match: { skipQuotaAt: { $gte: range.start, $lt: range.end }, skipQuotaBy: { $exists: true } } }, { $group: { _id: '$skipQuotaBy', count: { $sum: 1 } } }]).exec(),
      this.leads.aggregate([{ $match: { skipQuotaAt: { $gte: day.start, $lt: day.end }, skipQuotaBy: { $exists: true } } }, { $group: { _id: '$skipQuotaBy', count: { $sum: 1 } } }]).exec(),
      this.leads.aggregate([{ $match: { holdBy: { $exists: true }, holdClaimedAt: { $gte: day.start, $lt: day.end }, holdUntil: { $gt: new Date() }, firstContactAt: { $exists: false }, status: 'new', doNotContact: { $ne: true } } }, { $group: { _id: '$holdBy', count: { $sum: 1 } } }]).exec(),
      this.settings.findOne({ key: 'firstContactLimit' }).lean().exec(),
    ]);
    const asMap = (rows: Array<{ _id: unknown; count: number }>) => new Map(rows.map((row) => [String(row._id ?? ''), row.count]));
    const sent = asMap(sentActors); const todaySent = asMap(todaySentActors); const skipContacts = asMap(skipContactActors); const todaySkipQuota = asMap(todaySkipQuotaActors); const replies = asMap(replyActors); const won = new Map(wonActors.map((row) => [String(row._id ?? ''), row]));
    const dropped = asMap(droppedActors); const skipped = asMap(skippedActors); const held = asMap(heldRows);
    const actorIds = new Set([...sent.keys(), ...todaySent.keys(), ...skipContacts.keys(), ...todaySkipQuota.keys(), ...replies.keys(), ...won.keys(), ...dropped.keys(), ...skipped.keys(), ...held.keys()]);
    const limit = typeof setting?.value?.value === 'number' ? setting.value.value : 20;
    const actorNames = new Map<string, string>();
    for (const row of [...sentActors, ...todaySentActors, ...droppedActors, ...skipContactActors, ...todaySkipQuotaActors]) if (row._id && row.name) actorNames.set(String(row._id), String(row.name));
    const salesLeadRows = await this.messages.aggregate([
      { $match: { occurredAt: { $gte: range.start, $lt: range.end }, direction: { $in: ['sent', 'outbound', 'reply', 'inbound'] } } },
      { $group: {
        _id: '$leadId',
        salesId: { $max: { $cond: [{ $in: ['$direction', ['sent', 'outbound']] }, '$actorId', null] } },
        contacted: { $max: { $cond: [{ $in: ['$direction', ['sent', 'outbound']] }, 1, 0] } },
        replied: { $max: { $cond: [{ $in: ['$direction', ['reply', 'inbound']] }, 1, 0] } },
      } },
      { $match: { contacted: 1, salesId: { $ne: null } } },
      { $group: { _id: '$salesId', contacted: { $sum: 1 }, replied: { $sum: '$replied' } } },
    ]).exec();
    const salesReplyRates = new Map(salesLeadRows.map((row) => [String(row._id), replyRateForLeads(Number(row.contacted) + (skipContacts.get(String(row._id)) ?? 0), Number(row.replied))]));
    const bySales = [...actorIds].filter(Boolean).map((id) => ({ id, name: names.get(id) ?? actorNames.get(id) ?? 'Bot sales', quota: { used: (todaySent.get(id) ?? 0) + (todaySkipQuota.get(id) ?? 0) + (held.get(id) ?? 0), limit, remaining: Math.max(limit - (todaySent.get(id) ?? 0) - (todaySkipQuota.get(id) ?? 0) - (held.get(id) ?? 0), 0) }, firstContacts: (sent.get(id) ?? 0) + (skipContacts.get(id) ?? 0), replies: replies.get(id) ?? 0, replyRate: salesReplyRates.get(id) ?? replyRateForLeads(0, 0), won: won.get(id)?.count ?? 0, orderValue: won.get(id)?.orderValue ?? 0, droppedBeforeMessage: dropped.get(id) ?? 0, skipped: skipped.get(id) ?? 0 }));
    const counts = new Map(events.map((row) => [String(row._id), Number(row.count)]));
    const statuses = ['new', 'contacted', 'replied', 'interested', 'won', 'lost', 'skipped'];
    const snapshot = new Map(report.statusCounts.map((row) => [row.status, row.count]));
    const funnel = statuses.map((status) => ({ status, count: snapshot.get(status) ?? 0 }));
    const funnelInRange = statuses.map((status) => ({ status, count: counts.get(status) ?? 0 }));
    const quotaUsed = (await this.messages.countDocuments({ firstContact: true, $or: [
      { loggedAt: { $gte: day.start, $lt: day.end } },
      { loggedAt: { $exists: false }, occurredAt: { $gte: day.start, $lt: day.end } },
    ] }).exec())
      + (await this.leads.countDocuments({ skipQuotaAt: { $gte: day.start, $lt: day.end } }).exec())
      + (await this.leads.countDocuments({ holdBy: { $exists: true }, holdClaimedAt: { $gte: day.start, $lt: day.end }, holdUntil: { $gt: new Date() }, firstContactAt: { $exists: false }, status: 'new', doNotContact: { $ne: true } }).exec());
    return {
      ...report,
      range: { from: from ?? today, to: to ?? today, timezone: 'Asia/Ho_Chi_Minh' },
      funnel,
      funnelDefinition: 'funnel là ảnh chụp trạng thái hiện tại của toàn bộ khách; funnelInRange đếm các sự kiện chuyển trạng thái trong khoảng ngày.',
      funnelInRange,
      replyRateDefinition: 'replyRate là số lead đã nhận ít nhất một tin đến chia cho số lead có ít nhất một tin gửi đầu tiên trong khoảng ngày; mỗi lead chỉ tính một lần, không vượt quá 1.',
      scoreDistributionInRange: report.scoreDistributionInRange,
      scoreDistribution: report.scoreDistribution,
      scoreDistributionDefinition: report.scoreDistributionDefinition,
      messagesByChannel: ['instagram', 'whatsapp'].map((channel) => ({ channel, sent: messageRows.find((row) => row._id.channel === channel && row._id.direction === 'sent')?.count ?? 0, received: messageRows.find((row) => row._id.channel === channel && row._id.direction === 'received')?.count ?? 0 })),
      won: { count: counts.get('won') ?? 0, orderValue: report.revenue },
      crawlRunsByDay: dailyCrawl.map((row) => ({ date: row._id, runs: row.runs, received: row.received, added: row.added, duplicates: row.duplicates, errors: row.errors })),
      bySales,
      droppedBeforeMessage: bySales.reduce((sum, row) => sum + row.droppedBeforeMessage, 0),
      skipped: bySales.reduce((sum, row) => sum + row.skipped, 0),
      quota: { date: today, timezone: 'Asia/Ho_Chi_Minh', used: quotaUsed, limit, remaining: Math.max(limit - quotaUsed, 0) },
    };
  }

  async summary(from?: string, to?: string) {
    const range = parseReportRange(from, to);
    if (!range) throw new BadRequestException('Khoảng ngày from/to không hợp lệ');
    const timezone = appTimeZone();
    const [leadsByDay, statusCounts, messagesSent, replies, mediaPosted, importsByDay, revenue, close,
      crawlTotals, contactQuality, contactChannels, contactPeople, lostReasons, templateRows, templateMetrics, dncCount, mediaLibraries,
      notMessagedByWait] = await Promise.all([
      this.leads.aggregate([
        { $addFields: { seenAt: leadSeenAtExpression() } },
        { $match: { seenAt: { $gte: range.start, $lt: range.end } } },
        { $group: {
          _id: {
            date: { $dateToString: { format: '%Y-%m-%d', date: '$seenAt', timezone } },
            source: { $ifNull: ['$source', 'manual'] },
            country: { $ifNull: ['$country', 'unknown'] },
          },
          count: { $sum: 1 },
        } },
        { $sort: { '_id.date': 1 } },
      ]).exec(),
      this.leads.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]).exec(),
      this.messages.countDocuments({ direction: { $in: ['outbound', 'sent'] }, occurredAt: { $gte: range.start, $lt: range.end } }).exec(),
      this.messages.countDocuments({ direction: { $in: ['inbound', 'reply'] }, occurredAt: { $gte: range.start, $lt: range.end } }).exec(),
      this.media.countDocuments({ posted: true, postedAt: { $gte: range.start, $lt: range.end } }).exec(),
      this.imports.aggregate([
        { $match: { createdAt: { $gte: range.start, $lt: range.end } } },
        { $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone } },
          runs: { $sum: 1 },
          added: { $sum: '$added' },
          duplicate: { $sum: '$duplicate' },
          error: { $sum: '$error' },
          cost: { $sum: { $ifNull: ['$cost', 0] } },
        } },
        { $sort: { _id: 1 } },
      ]).exec(),
      this.commercial.aggregate([
        { $match: { kind: 'order', createdAt: { $gte: range.start, $lt: range.end } } },
        { $addFields: { leadObjectId: { $toObjectId: '$leadId' } } },
        { $lookup: { from: 'leads', localField: 'leadObjectId', foreignField: '_id', as: 'lead' } },
        { $unwind: '$lead' },
        { $match: { 'lead.status': 'won' } },
        { $group: { _id: '$currency', total: { $sum: '$total' }, orders: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]).exec(),
      this.statuses.aggregate([
        { $match: { to: 'won', at: { $gte: range.start, $lt: range.end } } },
        { $addFields: { leadObjectId: { $toObjectId: '$leadId' } } },
        { $lookup: { from: 'leads', localField: 'leadObjectId', foreignField: '_id', as: 'lead' } },
        { $unwind: '$lead' },
        { $project: { hours: { $divide: [{ $subtract: ['$at', '$lead.createdAt'] }, 1000 * 60 * 60] } } },
        { $group: { _id: null, avg: { $avg: '$hours' } } },
      ]).exec(),
      this.crawls.aggregate([
        { $match: { createdAt: { $gte: range.start, $lt: range.end } } },
        { $group: { _id: null, runs: { $sum: 1 }, received: { $sum: '$received' }, added: { $sum: '$added' }, duplicates: { $sum: '$duplicates' }, errors: { $sum: '$errorCount' } } },
      ]).exec(),
      this.leads.aggregate([
        { $addFields: { seenAt: leadSeenAtExpression() } },
        { $match: { seenAt: { $gte: range.start, $lt: range.end } } },
        { $group: {
          _id: null,
          missing: { $sum: { $cond: [{ $and: [
            { $eq: [{ $ifNull: ['$phoneE164', ''] }, ''] }, { $eq: [{ $ifNull: ['$whatsappE164', ''] }, ''] },
            { $eq: [{ $ifNull: ['$instagramUrl', ''] }, ''] }, { $eq: [{ $ifNull: ['$instagramHandle', ''] }, ''] },
            { $eq: [{ $ifNull: ['$website', ''] }, ''] },
          ] }, 1, 0] } },
          phoneNeedsReview: { $sum: { $cond: [{ $eq: ['$phoneNeedsReview', true] }, 1, 0] } },
          low: { $sum: { $cond: [{ $lt: [{ $ifNull: ['$potentialScore', '$score'] }, 40] }, 1, 0] } },
          medium: { $sum: { $cond: [{ $and: [{ $gte: [{ $ifNull: ['$potentialScore', '$score'] }, 40] }, { $lt: [{ $ifNull: ['$potentialScore', '$score'] }, 70] }] }, 1, 0] } },
          high: { $sum: { $cond: [{ $gte: [{ $ifNull: ['$potentialScore', '$score'] }, 70] }, 1, 0] } },
        } },
      ]).exec(),
      this.messages.aggregate([
        { $match: { direction: { $in: ['outbound', 'sent'] }, occurredAt: { $gte: range.start, $lt: range.end } } },
        { $group: { _id: { leadId: '$leadId', channel: '$channel' } } },
        { $group: { _id: '$_id.channel', count: { $sum: 1 } } },
      ]).exec(),
      this.messages.aggregate([
        { $match: { occurredAt: { $gte: range.start, $lt: range.end }, direction: { $in: ['outbound', 'sent', 'inbound', 'reply'] } } },
        { $group: {
          _id: '$leadId',
          contacted: { $max: { $cond: [{ $in: ['$direction', ['outbound', 'sent']] }, 1, 0] } },
          replied: { $max: { $cond: [{ $in: ['$direction', ['inbound', 'reply']] }, 1, 0] } },
        } },
      ]).exec(),
      this.leads.aggregate([
        { $match: { status: 'lost', updatedAt: { $gte: range.start, $lt: range.end } } },
        { $group: { _id: { $ifNull: ['$lostReason', 'Chưa ghi lý do'] }, count: { $sum: 1 } } },
      ]).exec(),
      this.templates.find().select('name channel usageCount replyCount').lean().exec(),
      this.messages.aggregate([
        { $match: { templateId: { $exists: true }, occurredAt: { $gte: range.start, $lt: range.end }, direction: { $in: ['outbound', 'sent', 'inbound', 'reply'] } } },
        { $group: { _id: { templateId: '$templateId', direction: { $cond: [{ $in: ['$direction', ['outbound', 'sent']] }, 'sent', 'replied'] } }, count: { $sum: 1 } } },
      ]).exec(),
      this.leads.countDocuments({ doNotContact: true }).exec(),
      this.assetsService.list({}),
      this.notMessagedWaitCounts(),
    ]);
    const crawl = crawlTotals[0] ?? { runs: 0, received: 0, added: 0, duplicates: 0, errors: 0 };
    const quality = contactQuality[0] ?? { missing: 0, phoneNeedsReview: 0, low: 0, medium: 0, high: 0 };
    const contactedLeadCount = contactPeople.filter((row) => row.contacted > 0).length;
    const repliedLeadCount = contactPeople.filter((row) => row.contacted > 0 && row.replied > 0).length;
    const skipContactRows = await this.leads.aggregate([
      { $match: { skipQuotaAt: { $gte: range.start, $lt: range.end }, skipQuotaBy: { $exists: true } } },
      { $group: { _id: '$skipQuotaBy', count: { $sum: 1 } } },
    ]).exec();
    const skippedContactCount = skipContactRows.reduce((sum, row) => sum + Number(row.count ?? 0), 0);
    const templateCounts = new Map<string, { used: number; replies: number }>();
    for (const row of templateMetrics) {
      const id = String(row._id.templateId);
      const counts = templateCounts.get(id) ?? { used: 0, replies: 0 };
      if (row._id.direction === 'sent') counts.used = row.count;
      else counts.replies = row.count;
      templateCounts.set(id, counts);
    }
    const libraryCounts = new Map<string, { total: number; posted: number }>([
      ['social', { total: 0, posted: 0 }],
      ['gui_khach', { total: 0, posted: 0 }],
    ]);
    for (const asset of mediaLibraries.assets) {
      const library = asset.library === 'gui_khach' ? 'gui_khach' : 'social';
      const counts = libraryCounts.get(library) ?? { total: 0, posted: 0 };
      counts.total += 1;
      if (asset.posted) counts.posted += 1;
      libraryCounts.set(library, counts);
    }
    const droppedRows = await this.leads.aggregate([
      { $match: { 'droppedBeforeMessage.at': { $gte: range.start, $lt: range.end } } },
      { $group: { _id: '$droppedBeforeMessage.actor', name: { $first: '$droppedBeforeMessage.actorLabel' }, count: { $sum: 1 } } },
    ]).exec();
    const salesLeadRows = await this.messages.aggregate([
      { $match: { occurredAt: { $gte: range.start, $lt: range.end }, direction: { $in: ['sent', 'outbound', 'reply', 'inbound'] } } },
      { $group: {
        _id: '$leadId',
        salesId: { $max: { $cond: [{ $in: ['$direction', ['sent', 'outbound']] }, '$actorId', null] } },
        contacted: { $max: { $cond: [{ $in: ['$direction', ['sent', 'outbound']] }, 1, 0] } },
        replied: { $max: { $cond: [{ $in: ['$direction', ['reply', 'inbound']] }, 1, 0] } },
      } },
      { $match: { contacted: 1, salesId: { $ne: null } } },
      { $group: { _id: '$salesId', contacted: { $sum: 1 }, replied: { $sum: '$replied' } } },
    ]).exec();
    const skippedBySales = new Map(skipContactRows.map((row) => [String(row._id), Number(row.count ?? 0)]));
    const replyRatesBySales = new Map(salesLeadRows.map((row) => [String(row._id), replyRateForLeads(Number(row.contacted) + (skippedBySales.get(String(row._id)) ?? 0), Number(row.replied))]));
    const userRows = await this.users.find({ _id: { $in: droppedRows.map((row) => row._id).filter(Boolean) } }).select('_id name').lean().exec();
    const userNames = new Map(userRows.map((user) => [String(user._id), user.name]));
    const droppedBySales = droppedRows.map((row) => ({ id: String(row._id), name: userNames.get(String(row._id)) ?? row.name ?? 'Bot sales', droppedBeforeMessage: Number(row.count), replyRate: replyRatesBySales.get(String(row._id)) ?? replyRateForLeads(0, 0) }));
    const scoreRows = await this.leads.aggregate([
      { $match: { createdAt: { $gte: range.start, $lt: range.end } } },
      { $group: { _id: { $switch: { branches: [
        { case: { $lt: [{ $ifNull: ['$potentialScore', '$score'] }, 40] }, then: '0-39' },
        { case: { $lt: [{ $ifNull: ['$potentialScore', '$score'] }, 70] }, then: '40-69' },
      ], default: '70-100' } }, count: { $sum: 1 } } },
    ]).exec();
    const scoreDistributionInRange = scoreBuckets(scoreRows);
    const report = buildReport({
      from: range.start.toISOString(),
      to: range.end.toISOString(),
      leadsByDay: leadsByDay.map((row) => ({
        date: String(row._id.date),
        source: String(row._id.source),
        country: String(row._id.country),
        count: row.count,
      })),
      statusCounts: statusCounts.map((row) => ({ status: String(row._id ?? 'unknown'), count: row.count })),
      messagesSent,
      replies,
      contactedLeads: contactedLeadCount + skippedContactCount,
      repliedLeads: repliedLeadCount,
      mediaPosted,
      importsByDay: importsByDay.map((row) => ({
        date: String(row._id),
        runs: row.runs,
        added: row.added,
        duplicate: row.duplicate,
        error: row.error,
        cost: row.cost,
      })),
      revenue: revenue.map((row) => ({ currency: String(row._id), total: row.total, orders: row.orders })),
      averageTimeToCloseHours: typeof close[0]?.avg === 'number' ? Math.round(close[0].avg * 100) / 100 : null,
      crawl: { runs: crawl.runs, received: crawl.received, added: crawl.added, duplicates: crawl.duplicates, errors: crawl.errors },
      contactQuality: { missing: quality.missing, phoneNeedsReview: quality.phoneNeedsReview, scoreBands: [
        { band: 'Dưới 40', count: quality.low }, { band: '40–69', count: quality.medium }, { band: '70 trở lên', count: quality.high },
      ] },
      contactChannels: contactChannels.map((row) => ({ channel: String(row._id ?? 'other'), count: row.count })),
      lostReasons: lostReasons.map((row) => ({ reason: String(row._id), count: row.count })),
      templatePerformance: templateRows.map((row) => {
        const counts = templateCounts.get(String(row._id)) ?? { used: 0, replies: 0 };
        return { id: String(row._id), name: row.name, channel: row.channel, used: counts.used, replies: counts.replies, replyRate: counts.used > 0 ? Math.round((counts.replies / counts.used) * 10000) / 10000 : null };
      }),
      doNotContact: dncCount,
      mediaLibraries: [...libraryCounts].map(([library, counts]) => ({ library, total: counts.total, posted: counts.posted, unposted: counts.total - counts.posted })),
    });
    return {
      ...report,
      replyRateDefinition: 'replyRate là số lead đã nhận ít nhất một tin đến chia cho số lead có ít nhất một tin gửi đầu tiên trong khoảng ngày; mỗi lead chỉ tính một lần, không vượt quá 1.',
      scoreDistributionInRange,
      scoreDistribution: scoreDistributionInRange,
      scoreDistributionDefinition: 'scoreDistributionInRange đếm lead được tạo trong khoảng ngày theo dải điểm tiềm năng; scoreDistribution là alias cũ đã deprecated và giữ cùng dữ liệu.',
      repliedLeads: repliedLeadCount,
      bySales: droppedBySales,
      droppedBeforeMessage: droppedBySales.reduce((sum, row) => sum + row.droppedBeforeMessage, 0),
      notMessagedByWait,
      notMessagedByWaitDefinition: NOT_MESSAGED_WAIT_DEFINITION,
    };
  }

  private async notMessagedWaitCounts() {
    const rows = await this.leads.aggregate([
      { $match: { status: 'new', doNotContact: { $ne: true }, hiddenAsDuplicate: { $ne: true }, suspectedDuplicate: { $ne: true } } },
      { $lookup: { from: this.messages.collection.name, let: { leadId: { $toString: '$_id' } }, pipeline: [
        { $match: { $expr: { $and: [{ $eq: ['$leadId', '$$leadId'] }, { $in: ['$direction', ['outbound', 'sent']] }] } } },
        { $limit: 1 }, { $project: { _id: 1 } },
      ], as: '_outbound' } },
      { $match: { _outbound: { $eq: [] } } },
      { $addFields: { waitDays: { $dateDiff: { startDate: '$createdAt', endDate: '$$NOW', unit: 'day', timezone: 'Asia/Ho_Chi_Minh' } } } },
      { $group: { _id: null,
        lt7: { $sum: { $cond: [{ $lt: ['$waitDays', 7] }, 1, 0] } },
        d7to30: { $sum: { $cond: [{ $and: [{ $gte: ['$waitDays', 7] }, { $lte: ['$waitDays', 30] }] }, 1, 0] } },
        gt30: { $sum: { $cond: [{ $gt: ['$waitDays', 30] }, 1, 0] } },
        total: { $sum: 1 },
      } },
    ]).exec();
    const counts = rows[0] ?? { lt7: 0, d7to30: 0, gt30: 0, total: 0 };
    return { lt7: Number(counts.lt7), d7to30: Number(counts.d7to30), gt30: Number(counts.gt30), total: Number(counts.total) };
  }
}

function scoreBuckets(rows: Array<{ _id: unknown; range?: string; count: number }>) {
  const counts = new Map(rows.map((row) => [String(row.range ?? row._id), Number(row.count)]));
  return ['0-39', '40-69', '70-100'].map((range) => ({ range, count: counts.get(range) ?? 0 }));
}

const NOT_MESSAGED_WAIT_DEFINITION = 'Số lead trạng thái Mới chưa có tin gửi đi, loại trừ Không liên hệ, bản trùng và Nghi trùng; tuổi tính theo ngày lịch Asia/Ho_Chi_Minh, không phụ thuộc khoảng from/to.';
