import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import type { Actor } from '../auth/roles';
import { User } from '../auth/schemas/user.schema';
import { zonedDayRange, zonedMidnight } from '../common/zoned-day';
import { Lead } from './schemas/lead.schema';
import { MessageLog } from './schemas/message-log.schema';
import { LeadsService } from './leads.service';
import { SALES_TRACKING } from './sales-tracking.config';

export function projectedDateForRank(
  today: Date,
  rank: number,
  dailyLimit: number,
  activeSales: number,
) {
  const date = new Date(today);
  const divisor = Math.max(
    1,
    dailyLimit * (SALES_TRACKING.projectionSalesMultiplier ? activeSales : 1),
  );
  date.setUTCDate(date.getUTCDate() + Math.ceil(rank / divisor) - 1);
  return date;
}

@Injectable()
export class SalesTrackingService {
  constructor(
    @InjectModel(Lead.name) private readonly leads: Model<Lead>,
    @InjectModel(MessageLog.name) private readonly messages: Model<MessageLog>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly leadService: LeadsService,
  ) {}

  private scope(actor: Actor, requested?: string) {
    const self = actor.linkedUserId ?? actor.id;
    if (actor.role === 'sales_lead' && requested && requested !== self)
      throw new ForbiddenException('Không được xem dữ liệu của nhân viên khác');
    return actor.role === 'sales_lead' ? self : requested;
  }
  private range(from?: string, to?: string) {
    const today = zonedDayRange();
    const parse = (value: string, end: boolean) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new BadRequestException('Ngày không hợp lệ. Dùng định dạng YYYY-MM-DD.');
      }
      const [y, m, d] = value.split('-').map(Number);
      const calendarDate = new Date(Date.UTC(y, m - 1, d));
      if (
        calendarDate.getUTCFullYear() !== y ||
        calendarDate.getUTCMonth() !== m - 1 ||
        calendarDate.getUTCDate() !== d
      ) {
        throw new BadRequestException('Ngày không hợp lệ.');
      }
      return zonedMidnight(y, m, d + (end ? 1 : 0));
    };
    const start = from !== undefined
      ? parse(from, false)
      : new Date(
          today.start.getTime() -
            (SALES_TRACKING.tab3DefaultDays - 1) * 86400000,
        );
    const end = to !== undefined ? parse(to, true) : today.end;
    if (start >= end) {
      throw new BadRequestException('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.');
    }
    if (Math.round((end.getTime() - start.getTime()) / 86400000) > 366) {
      throw new BadRequestException('Khoảng thời gian tối đa 366 ngày.');
    }
    return { start, end };
  }
  private async salesUsers() {
    return this.users
      .find({ role: 'sales_lead', active: true })
      .select('_id name')
      .sort({ name: 1 })
      .lean()
      .exec();
  }
  private async salesEntities() {
    const [users, keys] = await Promise.all([
      this.salesUsers(),
      this.leadService.getLinkedSalesKeys(),
    ]);
    const entities = users.map((user) => ({
      id: String(user._id),
      userId: String(user._id),
      name: String(user.name),
      actorId: keys.find((key) => key.active && !key.disabled && key.linkedUserId === String(user._id))?.id ?? keys.find((key) => key.active && key.linkedUserId === String(user._id))?.id ?? String(user._id),
      disabled: false,
      allKeysDisabled: keys.some((key) => key.active && key.linkedUserId === String(user._id)) && keys.filter((key) => key.active && key.linkedUserId === String(user._id)).every((key) => key.disabled),
    }));
    if (SALES_TRACKING.includeUnlinkedSalesKeys) {
      for (const key of keys) {
        if (key.active && key.role === 'sales_lead' && !key.linkedUserId) {
          entities.push({
            id: key.id,
            userId: key.id,
            name: `Bot sales · ${key.name}`,
            actorId: key.id,
            disabled: Boolean(key.disabled),
            allKeysDisabled: false,
          });
        }
      }
    }
    return { users, keys, entities };
  }
  private async projectionCapacity() {
    const [dailyLimit, sales] = await Promise.all([
      this.leadService.trackingDailyLimit(),
      this.salesEntities(),
    ]);
    const configuredSales =
      sales.users.length +
      (SALES_TRACKING.countUnlinkedSalesKeysInProjection
        ? sales.entities.filter(
            (entity) =>
              entity.id &&
              !sales.users.some((user) => String(user._id) === entity.id),
          ).length
        : 0);
    const activeSales = configuredSales || Math.max(1, sales.entities.length);
    return {
      dailyLimit,
      activeSales,
      divisor: Math.max(
        1,
        dailyLimit *
          (SALES_TRACKING.projectionSalesMultiplier ? activeSales : 1),
      ),
    };
  }
  private async actorIdsFor(userIds: string[]) {
    const keys = await this.leadService.getLinkedSalesKeys();
    return new Map(
      userIds.map((id) => [
        id,
        [id, ...keys.filter((k) => k.linkedUserId === id).map((k) => k.id)],
      ]),
    );
  }
  private trackingActor(actorId: string, label: string, ownerId = actorId) {
    return {
      kind: 'user' as const,
      id: actorId,
      linkedUserId: ownerId,
      role: 'sales_lead' as const,
      scopes: [],
      label,
    };
  }

  private async presentActorLabels(
    rows: Record<string, any>[],
  ): Promise<Record<string, any>[]> {
    if (!rows.length) return rows;
    const keys = await this.leadService.getLinkedSalesKeys();
    const linkedIds = [
      ...new Set(
        keys.filter((key) => key.linkedUserId).map((key) => key.linkedUserId!),
      ),
    ];
    const users = linkedIds.length
      ? await this.users
          .find({ _id: { $in: linkedIds } })
          .select('_id name')
          .lean()
          .exec()
      : [];
    const userNames = new Map(
      users.map((user: any) => [String(user._id), String(user.name)]),
    );
    const keyUsers = new Map(
      keys
        .filter((key) => key.linkedUserId)
        .map((key) => [key.id, key.linkedUserId!]),
    );
    const keyNames = new Map(keys.map((key) => [key.id, key.name]));
    const displayName = (id: unknown) => {
      const rawId = String(id ?? '');
      const userId = keyUsers.get(rawId);
      if (userId) return userNames.get(userId);
      return keyNames.has(rawId)
        ? `Bot sales · ${keyNames.get(rawId)}`
        : undefined;
    };
    return rows.map((row) => {
      const result: Record<string, any> = { ...row };
      for (const [idField, labelField, userIdField] of [
        ['ownerId', 'ownerLabel', 'ownerUserId'],
        ['holdBy', 'holdByLabel', 'holdByUserId'],
        ['contacted_by', 'contacted_by_label', 'contactedByUserId'],
        ['dncBy', 'dncByLabel', 'dncByUserId'],
      ]) {
        const mappedName = displayName(result[idField]);
        if (mappedName) {
          result[labelField] = mappedName;
          result[userIdField] = keyUsers.get(String(result[idField]));
        }
      }
      const droppedActor = displayName(result.droppedBeforeMessage?.actor);
      if (droppedActor) {
        result.droppedBeforeMessage = {
          ...result.droppedBeforeMessage,
          actorLabel: droppedActor,
          actorUserId: keyUsers.get(String(result.droppedBeforeMessage.actor)),
        };
      }
      const updatedActor = displayName(result.lastUpdatedBy?.actorId);
      if (updatedActor) {
        result.lastUpdatedBy = {
          ...result.lastUpdatedBy,
          actorLabel: updatedActor,
          actorUserId: keyUsers.get(String(result.lastUpdatedBy.actorId)),
        };
      }
      return result;
    });
  }

  async summary(actor: Actor, from?: string, to?: string, requested?: string) {
    const userId = this.scope(actor, requested);
    const { start, end } = this.range(from, to);
    const { entities } = await this.salesEntities();
    const selected = userId
      ? entities.filter((entity) => entity.id === userId)
      : entities;
    const actorsByUser = await this.actorIdsFor(
      selected.map((entity) => entity.id),
    );
    const items = await Promise.all(
      selected.map(async (entity) => {
        const id = entity.id;
        const actorIds = actorsByUser.get(id) ?? [id];
        const [
          contacted,
          outbound,
          repliedIds,
          holding,
          contactedRows,
          dropped,
          skipped,
          caring,
          usage,
        ] = await Promise.all([
          this.leads
            .countDocuments({
              contacted_by: { $in: actorIds },
              contacted_at: { $gte: start, $lt: end },
            })
            .exec(),
          this.messages
            .countDocuments({
              actorId: { $in: actorIds },
              direction: { $in: ['outbound', 'sent'] },
              occurredAt: { $gte: start, $lt: end },
            })
            .exec(),
          this.messages
            .distinct('leadId', {
              actorId: { $in: actorIds },
              direction: { $in: ['inbound', 'received'] },
              occurredAt: { $gte: start, $lt: end },
            })
            .exec(),
          this.leads
            .countDocuments({
              holdBy: { $in: actorIds },
              holdUntil: { $gt: new Date() },
              status: 'new',
            })
            .exec(),
          this.leads
            .find({
              contacted_by: { $in: actorIds },
              contacted_at: { $gte: start, $lt: end },
            })
          .select('status orderValue orderCurrency')
            .lean()
            .exec(),
          this.leads
            .countDocuments({
              [SALES_TRACKING.lostWithoutMessageAttribution]: { $in: actorIds },
              'droppedBeforeMessage.at': { $gte: start, $lt: end },
            })
            .exec(),
          this.leads.countDocuments({ skippedBy: { $in: actorIds }, skippedAt: { $gte: start, $lt: end } }).exec(),
          this.leads.countDocuments({ ownerId: { $in: actorIds } }).exec(),
          Promise.resolve(this.trackingActor(entity.actorId, entity.name, entity.userId)).then(
            (queueActor) => this.leadService.currentQueue(queueActor),
          ),
        ]);
        const won = contactedRows.filter((x) => x.status === 'won');
        const values = {
          userId: id,
          name: entity.name,
          keyDisabled: Boolean((entity as any).disabled),
          allKeysDisabled: Boolean((entity as any).allKeysDisabled),
          contacted,
          quotaUsed: (entity as any).disabled ? 0 : usage.used ?? 0,
          quotaLimit: (entity as any).disabled ? 0 : usage.limit ?? SALES_TRACKING.fallbackDailyLimit,
          holding,
          outbound,
          customersReplied: repliedIds.length,
          replyRate: contacted
            ? Math.round((repliedIds.length * 100) / contacted)
            : null,
          interested: contactedRows.filter((x) => x.status === 'interested')
            .length,
          won: won.length,
          wonValue: won.reduce((sum, x) => sum + Number(x.orderValue ?? 0), 0),
          wonValueByCurrency: won.reduce((totals: Record<string, number>, row) => {
            const currency = String(row.orderCurrency ?? 'USD').toUpperCase();
            totals[currency] = (totals[currency] ?? 0) + Number(row.orderValue ?? 0);
            return totals;
          }, {}),
          lost: contactedRows.filter((x) => x.status === 'lost').length,
          skipped,
          droppedBeforeMessage: dropped,
          caring,
        };
        return values;
      }),
    );
    if (actor.kind === 'bot')
      return {
        counts: items.map(({ userId: _id, name: _name, ...counts }) => counts),
      };
    return { items, from: start, to: end };
  }

  async upcoming(page = 1, requestedPageSize?: number) {
    const [eligible, capacity, sales] = await Promise.all([
      this.leadService.trackingEligibleOrder(10000),
      this.projectionCapacity(),
      this.salesEntities(),
    ]);
    const { dailyLimit, activeSales } = capacity;
    const pageSize = requestedPageSize
      ? Math.min(200, Math.max(1, requestedPageSize))
      : dailyLimit * Math.max(1, activeSales) * 3;
    const activeQueueIds = new Set<string>();
    await Promise.all(
      sales.entities.map(async (entity) => {
        const q = await this.leadService.currentQueue(
          this.trackingActor(entity.actorId, entity.name, entity.userId),
        );
        q.leads.forEach((l: any) => activeQueueIds.add(String(l._id)));
      }),
    );
    const start = zonedDayRange().start;
    const currentQueueCount = eligible.filter((lead: any) =>
      activeQueueIds.has(String(lead._id)),
    ).length;
    const rows = eligible
      .map((lead: any, index: number) => ({ lead, rank: index + 1 }))
      .filter((x) => !activeQueueIds.has(String(x.lead._id)));
    const currentPage = Math.max(1, page);
    const initialWindowCount = Math.max(0, pageSize - currentQueueCount);
    const skip = requestedPageSize !== undefined
      ? (currentPage - 1) * pageSize
      : currentPage === 1
        ? 0
        : initialWindowCount + (currentPage - 2) * pageSize;
    const limit = requestedPageSize === undefined && currentPage === 1
      ? initialWindowCount
      : pageSize;
    const items = rows.slice(skip, skip + limit).map(({ lead, rank }) => ({
      ...lead,
      rank,
      waitingDays: Math.max(
        0,
        Math.floor(
          (start.getTime() - new Date(lead.createdAt).getTime()) / 86400000,
        ),
      ),
      projectedAt: projectedDateForRank(
        start,
        rank,
        dailyLimit,
        activeSales,
      ),
    }));
    return {
      items,
      total: rows.length,
      page: Math.max(1, page),
      pageSize,
      startIndex: skip,
      dailyLimit,
      activeSales,
      note: `Ước tính. Thứ hạng tính trên toàn bộ danh sách đủ điều kiện, kể cả các lead đang trong hàng đợi hiện tại. Dự kiến = hôm nay + ceil(hạng / (${dailyLimit} × ${activeSales} sales đang hoạt động)) − 1 ngày.`,
    };
  }

  async queue(actor: Actor, requested?: string) {
    const scoped = this.scope(actor, requested);
    const { entities } = await this.salesEntities();
    const selectedUsers = scoped
      ? entities.filter((entity) => entity.id === scoped)
      : entities;
    const ids = selectedUsers.map((entity) => entity.id);
    const actorsByUser = await this.actorIdsFor(ids);
    const actorIds = [...actorsByUser.values()].flat();
    const held = await this.leads
      .find({
        status: 'new',
        firstContactAt: { $exists: false },
        holdBy: { $in: actorIds },
        holdUntil: { $gt: new Date() },
        doNotContact: { $ne: true },
        hiddenAsDuplicate: { $ne: true },
      })
      .sort({ holdUntil: 1 })
      .lean()
      .exec();
    const queues = await Promise.all(
      selectedUsers.map(async (entity) => {
        const userId = entity.id;
        const q = await this.leadService.currentQueue(
          this.trackingActor(entity.actorId, entity.name, entity.userId),
        );
        return {
          userId,
          name: entity.name,
          remaining: q.remaining,
          limit: q.limit,
          leads: await this.presentActorLabels(q.leads.map((lead: any) => ({
            ...lead,
            waitingDays: Number.isFinite(new Date(lead.createdAt).getTime())
              ? Math.max(
                  0,
                  Math.floor(
                    (zonedDayRange().start.getTime() - new Date(lead.createdAt).getTime()) / 86400000,
                  ),
                )
              : 0,
          }))),
        };
      }),
    );
    const merged = [
      ...new Map(
        queues.flatMap((q) => q.leads).map((l: any) => [String(l._id), l]),
      ).values(),
    ];
    return {
      held: await this.presentActorLabels(held),
      queues,
      current: await this.presentActorLabels(merged),
      userId: scoped,
    };
  }

  async contacted(actor: Actor, query: Record<string, string>) {
    const userId = this.scope(actor, query.userId);
    const { start, end } = this.range(query.from, query.to);
    const actorIds = userId
      ? ((await this.actorIdsFor([userId])).get(userId) ?? [userId])
      : [];
    const match: Record<string, any> = {
      contacted_at: { $gte: start, $lt: end },
    };
    if (actor.role === 'sales_lead') {
      match.$or = [
        { contacted_by: { $in: actorIds } },
        { ownerId: { $in: actorIds } },
      ];
    } else if (userId) {
      match.contacted_by = { $in: actorIds };
    }
    if (query.userId === 'admin') {
      match.contacted_by_label = 'Admin';
      delete match.contacted_by;
    }
    if (query.status) match.status = query.status;
    if (query.q?.trim()) {
      match.businessName = {
        $regex: query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        $options: 'i',
      };
    }
    if (query.channel) {
      const leadIds = await this.messages
        .distinct('leadId', {
          channel: query.channel,
          direction: { $in: ['outbound', 'sent', 'inbound', 'received'] },
        })
        .exec();
      match.$and = [
        {
          $or: [
            { contactedChannels: query.channel },
            { _id: { $in: leadIds } },
          ],
        },
      ];
    }
    const page = Math.max(1, Number(query.page) || 1);
    const requestedPageSize = Number(query.pageSize);
    const pageSize = Number.isFinite(requestedPageSize)
      ? Math.min(200, Math.max(1, requestedPageSize))
      : SALES_TRACKING.pageSize;
    const [total, rows] = await Promise.all([
      this.leads.countDocuments(match).exec(),
      this.leads
        .find(match)
        .sort({ contacted_at: -1, _id: 1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean()
        .exec(),
    ]);
    const ids = rows.map((x) => String(x._id));
    const [messageStats, lastStatus] = await Promise.all([
      this.messages
        .aggregate([
          {
            $match: {
              leadId: { $in: ids },
              direction: {
                $in: ['outbound', 'sent', 'inbound', 'received', 'reply'],
              },
            },
          },
          {
            $group: {
              _id: '$leadId',
              last: { $max: '$occurredAt' },
              outbound: {
                $sum: {
                  $cond: [{ $in: ['$direction', ['outbound', 'sent']] }, 1, 0],
                },
              },
              inbound: {
                $sum: {
                  $cond: [
                    { $in: ['$direction', ['inbound', 'received', 'reply']] },
                    1,
                    0,
                  ],
                },
              },
              channels: { $addToSet: '$channel' },
            },
          },
        ])
        .exec(),
      this.leads
        .find({ _id: { $in: ids } })
        .select('_id updatedAt status_changed_at')
        .lean()
        .exec(),
    ]);
    const messages = new Map(messageStats.map((x) => [String(x._id), x]));
    const latest = new Map(
      (lastStatus as any[]).map((x) => [
        String(x._id),
        x.status_changed_at ?? x.updatedAt,
      ]),
    );
    const items = rows.map((x) => ({
      ...x,
      contactedChannels: [
        ...new Set([
          ...(x.contactedChannels ?? []),
          ...((messages.get(String(x._id)) as any)?.channels ?? []),
        ]),
      ].filter((channel) => ['instagram', 'whatsapp'].includes(channel)),
      messageCounts: {
        outbound: (messages.get(String(x._id)) as any)?.outbound ?? 0,
        inbound: (messages.get(String(x._id)) as any)?.inbound ?? 0,
      },
      lastActivityAt:
        [(messages.get(String(x._id)) as any)?.last, latest.get(String(x._id))]
          .filter(Boolean)
          .sort(
            (a: any, b: any) => new Date(b).getTime() - new Date(a).getTime(),
          )[0] ?? null,
    }));
    return {
      items: await this.presentActorLabels(items),
      total,
      page,
      pageSize,
    };
  }
  async csv(actor: Actor, query: Record<string, string>) {
    const first = await this.contacted(actor, { ...query, page: '1' });
    const pages = await Promise.all(
      Array.from(
        { length: Math.max(0, Math.ceil(first.total / first.pageSize) - 1) },
        (_, i) => this.contacted(actor, { ...query, page: String(i + 2) }),
      ),
    );
    const all = [...first.items, ...pages.flatMap((x) => x.items)];
    const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const date = (value: unknown) => {
      if (!value) return '';
      const parsed = new Date(value as string | Date);
      if (Number.isNaN(parsed.getTime())) return '';
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).formatToParts(parsed);
      const part = (type: string) =>
        parts.find((item) => item.type === type)?.value ?? '';
      return `${part('day')}/${part('month')}/${part('year')} ${part('hour')}:${part('minute')}`;
    };
    const statusLabels: Record<string, string> = {
      new: 'Mới',
      contacted: 'Đã liên hệ',
      replied: 'Đã phản hồi',
      interested: 'Quan tâm',
      won: 'Thành công',
      lost: 'Không thành',
      skipped: 'Bỏ qua',
    };
    const categoryLabels: Record<string, string> = {
      'hair extension technician': 'Thợ nối tóc',
      'hair extensions technician': 'Thợ nối tóc',
      'hair extension service': 'Dịch vụ nối tóc',
      'hair extensions': 'Nối tóc',
      salon: 'Salon tóc',
      hair_salon: 'Salon tóc',
      'hair salon': 'Salon tóc',
      hairdresser: 'Thợ làm tóc',
      'hair stylist': 'Nhà tạo mẫu tóc',
      'barber shop': 'Tiệm cắt tóc nam',
      barber: 'Thợ cắt tóc nam',
      beauty_salon: 'Salon làm đẹp',
      'beauty salon': 'Salon làm đẹp',
      'nail salon': 'Tiệm nail',
      'wig shop': 'Cửa hàng tóc giả',
      'beauty supply': 'Cửa hàng vật tư làm đẹp',
      'beauty supply store': 'Cửa hàng vật tư làm đẹp',
      'beauty product supplier': 'Nhà cung cấp sản phẩm làm đẹp',
      'beauty products supplier': 'Nhà cung cấp sản phẩm làm đẹp',
      'beauty products wholesaler': 'Nhà bán buôn mỹ phẩm',
      'beauty supply wholesaler': 'Nhà bán buôn vật tư làm đẹp',
      'hair product supplier': 'Nhà cung cấp sản phẩm tóc',
      'hair products supplier': 'Nhà cung cấp sản phẩm tóc',
      'hair extension supplier': 'Nhà cung cấp tóc nối',
      'hair extensions supplier': 'Nhà cung cấp tóc nối',
      'wig supplier': 'Nhà cung cấp tóc giả',
      'beauty products store': 'Cửa hàng sản phẩm làm đẹp',
      'cosmetics wholesaler': 'Nhà bán buôn mỹ phẩm',
      'beauty school': 'Trường đào tạo làm đẹp',
      'beauty products': 'Sản phẩm làm đẹp',
      'cosmetics store': 'Cửa hàng mỹ phẩm',
      'makeup artist': 'Chuyên viên trang điểm',
      'massage therapist': 'Kỹ thuật viên massage',
      'wholesale distributor': 'Nhà phân phối',
      wholesaler: 'Nhà phân phối',
      distributor: 'Nhà phân phối',
      vendor: 'Nhà cung cấp',
      beauty_supply: 'Cửa hàng vật tư làm đẹp',
      spa: 'Spa',
      other: 'Khác',
      unknown: 'Không rõ',
    };
    const typeLabel = (value: unknown) => {
      const raw = String(value ?? '').trim();
      if (!raw) return '';
      const normalized = raw.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
      return categoryLabels[normalized] ?? normalized.replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase('vi-VN'));
    };
    const csv = [
      'Khách hàng,Loại khách hàng,Điểm,Kênh,Tin gửi/nhận,Giá trị đơn,Sales tiếp cận,Sales phụ trách hiện tại,Ngày tiếp cận,Trạng thái hiện tại,Hoạt động gần nhất',
      ...all.map((x: any) =>
        [
          x.businessName,
          typeLabel(x.type ?? x.customerType),
          x.potentialScore ?? x.score,
          (x.contactedChannels ?? [])
            .map((channel: string) =>
              channel === 'instagram'
                ? 'IG'
                : channel === 'whatsapp'
                  ? 'WhatsApp'
                  : channel,
            )
            .join(' · '),
          `${x.messageCounts?.outbound ?? 0} / ${x.messageCounts?.inbound ?? 0}`,
          x.status !== 'won' || x.orderValue == null
            ? '—'
            : String(x.orderCurrency ?? 'USD').toUpperCase() === 'USD'
              ? `$${Number(x.orderValue).toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(Number(x.orderValue)) ? 0 : 2, maximumFractionDigits: 2 })}`
              : `${Number(x.orderValue).toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(Number(x.orderValue)) ? 0 : 2, maximumFractionDigits: 2 })} ${String(x.orderCurrency).toUpperCase()}`,
          x.contacted_by_label === 'Admin' || x.contacted_by === 'admin'
            ? 'Admin'
            : x.contacted_by_unknown || (!x.contacted_by && x.contacted_at)
              ? 'Không rõ'
              : (x.contacted_by_label ?? x.contacted_by ?? 'Không rõ'),
          x.ownerLabel ?? (x.ownerId ? x.ownerId : '— Chưa có'),
          date(x.contacted_at),
          statusLabels[x.status] ?? x.status,
          date(x.lastActivityAt),
        ]
          .map(q)
          .join(','),
      ),
    ].join('\r\n');
    return `\uFEFF${csv}`;
  }
}
