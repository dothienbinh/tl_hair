import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { appTimeZone, parseReportRange, zonedDayRange } from '../common/zoned-day';
import { MediaFlag } from '../assets/schemas/media-flag.schema';
import { ImportRun } from '../imports/schemas/import-run.schema';
import { CommercialDocumentRecord } from '../leads/schemas/commercial.schema';
import { Lead } from '../leads/schemas/lead.schema';
import { MessageLog } from '../leads/schemas/message-log.schema';
import { StatusEvent } from '../leads/schemas/status-event.schema';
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
  ) {}

  async summary(from?: string, to?: string) {
    const range = parseReportRange(from, to);
    if (!range) throw new BadRequestException('from and to must be a valid date range');
    const timezone = appTimeZone();
    const today = zonedDayRange();
    const [leadsByDay, statusCounts, messagesSent, replies, overdueFollowUps, mediaPosted, importsByDay, revenue, close] = await Promise.all([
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
      this.leads.countDocuments({
        nextFollowUpAt: { $lt: today.start },
        status: { $nin: ['won', 'lost', 'archived'] },
      }).exec(),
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
    ]);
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
      overdueFollowUps,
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
    });
  }
}
