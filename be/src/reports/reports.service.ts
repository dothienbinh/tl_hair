import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { appTimeZone, parseReportRange, zonedDayRange } from '../common/zoned-day';
import { MediaFlag } from '../assets/schemas/media-flag.schema';
import { AssetsService } from '../assets/assets.service';
import { ImportRun } from '../imports/schemas/import-run.schema';
import { CommercialDocumentRecord } from '../leads/schemas/commercial.schema';
import { Lead } from '../leads/schemas/lead.schema';
import { MessageLog } from '../leads/schemas/message-log.schema';
import { StatusEvent } from '../leads/schemas/status-event.schema';
import { CrawlRun, MessageTemplate, Setting } from '../system-record/schemas';
import { buildReport } from './report';
import { leadSeenAtExpression } from './seen-at';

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
    private readonly assetsService: AssetsService,
  ) {}

  async stats() {
    const { start, end } = zonedDayRange();
    const [funnel, scores, firstContactSent, heldReservations, setting] = await Promise.all([
      this.leads.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]).exec(),
      this.leads.aggregate([{ $group: { _id: { $switch: { branches: [
        { case: { $lt: [{ $ifNull: ['$potentialScore', '$score'] }, 40] }, then: '0-39' },
        { case: { $lt: [{ $ifNull: ['$potentialScore', '$score'] }, 70] }, then: '40-69' },
      ], default: '70-100' } }, count: { $sum: 1 } } }]).exec(),
      this.messages.countDocuments({ firstContact: true, occurredAt: { $gte: start, $lt: end } }).exec(),
      this.leads.countDocuments({ holdClaimedAt: { $gte: start, $lt: end }, holdUntil: { $gt: new Date() }, firstContactAt: { $exists: false }, status: 'new', doNotContact: { $ne: true } }).exec(),
      this.settings.findOne({ key: 'firstContactLimit' }).lean().exec(),
    ]);
    const limit = typeof setting?.value?.value === 'number' ? setting.value.value : 20;
    const used = firstContactSent + heldReservations;
    return { funnel: funnel.map((row) => ({ status: String(row._id ?? 'unknown'), count: row.count })), quota: { used, limit, remaining: Math.max(limit - used, 0) }, scoreDistribution: scores.map((row) => ({ range: row._id, count: row.count })) };
  }

  async summary(from?: string, to?: string) {
    const range = parseReportRange(from, to);
    if (!range) throw new BadRequestException('from and to must be a valid date range');
    const timezone = appTimeZone();
    const [leadsByDay, statusCounts, messagesSent, replies, mediaPosted, importsByDay, revenue, close,
      crawlTotals, contactQuality, contactChannels, contactPeople, lostReasons, templateRows, templateMetrics, dncCount, mediaLibraries] = await Promise.all([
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
        {
          $group: {
            _id: {
              leadId: '$leadId',
              direction: { $cond: [{ $in: ['$direction', ['outbound', 'sent']] }, 'sent', 'replied'] },
            },
          },
        },
        { $group: { _id: '$_id.direction', count: { $sum: 1 } } },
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
    ]);
    const crawl = crawlTotals[0] ?? { runs: 0, received: 0, added: 0, duplicates: 0, errors: 0 };
    const quality = contactQuality[0] ?? { missing: 0, phoneNeedsReview: 0, low: 0, medium: 0, high: 0 };
    const people = Object.fromEntries(contactPeople.map((row) => [String(row._id), row.count]));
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
    return buildReport({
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
      contactedLeads: people.sent ?? 0,
      repliedLeads: people.replied ?? 0,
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
  }
}
