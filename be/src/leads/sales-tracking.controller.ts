import {
  Controller,
  Get,
  Header,
  ForbiddenException,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { zonedDateKey } from '../common/zoned-day';
import { CurrentActor } from '../auth/current-actor.decorator';
import { Roles, Scopes } from '../auth/decorators';
import type { Actor } from '../auth/roles';
import { SalesTrackingService } from './sales-tracking.service';

@Controller('api/sales-tracking')
export class SalesTrackingController {
  constructor(private readonly tracking: SalesTrackingService) {}

  /**
   * Response: { items: [{ userId, name, quotaUsed, quotaLimit, holding, contacted,
   * outbound, customersReplied, replyRate, interested, won, wonValue, lost,
   * droppedBeforeMessage, caring }], from, to }. Bot callers receive counts only.
   */
  @Get('summary')
  @Roles('admin', 'viewer', 'sales_lead', 'reporter')
  @Scopes('stats:read')
  summary(
    @CurrentActor() actor: Actor,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('userId') userId?: string,
  ) {
    if (actor.kind === 'user' && actor.role === 'reporter')
      throw new ForbiddenException(
        'Vai trò không được phép xem Theo dõi Sales',
      );
    return this.tracking.summary(actor, from, to, userId);
  }

  /**
   * Response: { items: [{ rank, projectedAt, ...lead }], total, page, pageSize,
   * startIndex, dailyLimit, activeSales, note }. rank is the position in the complete
   * eligible order; projectedAt is the estimated queue date. The default first
   * window ends after three days of full eligible ranks, before queued leads are removed.
   */
  @Get('upcoming')
  @Roles('admin', 'viewer', 'sales_lead')
  upcoming(
    @CurrentActor() actor: Actor,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    this.rejectBot(actor);
    return this.tracking.upcoming(
      Number(page) || 1,
      pageSize ? Number(pageSize) : undefined,
    );
  }

  /**
   * Response: { held: [...leads with holdByLabel, holdByUserId, holdUntil],
   * queues: [{ userId, name, remaining, limit, leads: [...leads] }],
   * current: [...deduplicated queue leads], userId }. Lead identifiers stay as
   * stored; *UserId fields expose the linked user id when an API key acted.
   */
  @Get('queue')
  @Roles('admin', 'viewer', 'sales_lead')
  queue(@CurrentActor() actor: Actor, @Query('userId') userId?: string) {
    this.rejectBot(actor);
    return this.tracking.queue(actor, userId);
  }

  /**
   * Response: { items: [...leads with contacted_by_label, contactedByUserId,
   * ownerLabel, ownerUserId, contactedChannels, messageCounts, lastActivityAt], total, page, pageSize }.
   */
  @Get('contacted')
  @Roles('admin', 'viewer', 'sales_lead')
  contacted(
    @CurrentActor() actor: Actor,
    @Query() query: Record<string, string>,
  ) {
    this.rejectBot(actor);
    return this.tracking.contacted(actor, query);
  }

  /** CSV columns: lead data, score, contacted channels, message counts,
   * contacting sales, current owner, contact date, status, and latest activity.
   */
  @Get('contacted.csv')
  @Roles('admin')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  csv(@CurrentActor() actor: Actor, @Query() query: Record<string, string>, @Res({ passthrough: true }) response: Response) {
    const to = query.to ?? zonedDateKey();
    const from = query.from ?? (() => { const d = new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 6); return d.toISOString().slice(0, 10); })();
    response.setHeader('Content-Disposition', `attachment; filename="sales-tracking_${from.replaceAll('-', '')}_${to.replaceAll('-', '')}.csv"`);
    return this.tracking.csv(actor, query);
  }

  private rejectBot(actor: Actor) {
    if (actor.kind === 'bot')
      throw new ForbiddenException('Khóa API chỉ được xem thống kê tổng hợp');
  }
}
