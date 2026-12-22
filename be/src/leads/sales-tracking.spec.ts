import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  SalesTrackingService,
  projectedDateForRank,
} from './sales-tracking.service';

const chain = (value: any) => ({
  select() {
    return this;
  },
  sort() {
    return this;
  },
  skip() {
    return this;
  },
  limit() {
    return this;
  },
  lean() {
    return this;
  },
  exec: jest.fn().mockResolvedValue(value),
});

describe('SalesTrackingService', () => {
  const users = [
    { _id: 'sale-a', name: 'A' },
    { _id: 'sale-b', name: 'B' },
  ];
  function service(overrides: Record<string, any> = {}) {
    const svc = Object.create(SalesTrackingService.prototype) as any;
    Object.assign(svc, {
      users: { find: jest.fn(() => chain(users)) },
      leads: {
        find: jest.fn(() => chain([])),
        countDocuments: jest.fn(() => ({
          exec: jest.fn().mockResolvedValue(0),
        })),
      },
      messages: {
        distinct: jest.fn(() => ({ exec: jest.fn().mockResolvedValue([]) })),
        countDocuments: jest.fn(() => ({
          exec: jest.fn().mockResolvedValue(0),
        })),
        aggregate: jest.fn(() => ({ exec: jest.fn().mockResolvedValue([]) })),
      },
      leadService: {
        trackingDailyLimit: jest.fn().mockResolvedValue(20),
        trackingEligibleOrder: jest.fn().mockResolvedValue([]),
        getLinkedSalesKeys: jest.fn().mockResolvedValue([]),
        currentQueue: jest
          .fn()
          .mockResolvedValue({ leads: [], remaining: 20, limit: 20, used: 0 }),
      },
      ...overrides,
    });
    return svc as SalesTrackingService & Record<string, any>;
  }

  it('projects from the full eligible rank using daily quota times active Sales', () => {
    const today = new Date('2026-12-16T17:00:00.000Z');
    expect(projectedDateForRank(today, 20, 20, 1)).toEqual(
      new Date('2026-12-16T17:00:00.000Z'),
    );
    expect(projectedDateForRank(today, 21, 20, 1)).toEqual(
      new Date('2026-12-17T17:00:00.000Z'),
    );
    expect(projectedDateForRank(today, 40, 20, 1)).toEqual(
      new Date('2026-12-17T17:00:00.000Z'),
    );
    expect(projectedDateForRank(today, 41, 20, 1)).toEqual(
      new Date('2026-12-18T17:00:00.000Z'),
    );
    expect(projectedDateForRank(today, 51, 50, 3)).toEqual(
      new Date('2026-12-16T17:00:00.000Z'),
    );
    expect(projectedDateForRank(today, 150, 50, 3)).toEqual(
      new Date('2026-12-16T17:00:00.000Z'),
    );
    expect(projectedDateForRank(today, 151, 50, 3)).toEqual(
      new Date('2026-12-17T17:00:00.000Z'),
    );
    expect(projectedDateForRank(today, 300, 50, 3)).toEqual(
      new Date('2026-12-17T17:00:00.000Z'),
    );
    expect(projectedDateForRank(today, 301, 50, 3)).toEqual(
      new Date('2026-12-18T17:00:00.000Z'),
    );
    expect(projectedDateForRank(today, 450, 50, 3)).toEqual(
      new Date('2026-12-18T17:00:00.000Z'),
    );
    expect(projectedDateForRank(today, 451, 50, 3)).toEqual(
      new Date('2026-12-19T17:00:00.000Z'),
    );
    expect(projectedDateForRank(today, 201, 50, 3)).toEqual(
      new Date('2026-12-17T17:00:00.000Z'),
    );
  });

  it('uses inclusive Vietnam calendar days across UTC midnight', () => {
    const result = service() as any;
    const { start, end } = result.range('2026-12-17', '2026-12-17');
    expect(start).toEqual(new Date('2026-12-16T17:00:00.000Z'));
    expect(end).toEqual(new Date('2026-12-17T17:00:00.000Z'));
    expect(new Date('2026-12-16T16:30:00.000Z') < start).toBe(true); // 23:30 on the prior VN day
    expect(new Date('2026-12-16T17:30:00.000Z') < end).toBe(true); // 00:30 on the selected VN day
  });

  it('rejects malformed calendar dates and reversed ranges', () => {
    const svc = service() as any;
    expect(() => svc.range('abc', '2026-12-16')).toThrow(BadRequestException);
    expect(() => svc.range('2026-02-30', '2026-03-01')).toThrow(BadRequestException);
    expect(() => svc.range('2026-12-17', '2026-12-16')).toThrow(BadRequestException);
  });

  it('validates date ranges for summary and contacted requests', async () => {
    const svc = service() as any;
    const actor = { kind: 'user', role: 'admin', id: 'admin', scopes: [], label: 'Admin' };
    await expect(svc.summary(actor, '2026-12-17', '2026-12-16')).rejects.toThrow(BadRequestException);
    await expect(svc.contacted(actor, { from: 'abc', to: '2026-12-16' })).rejects.toThrow(BadRequestException);
  });

  it('forbids a Sales user from requesting another user and scopes omission to self', () => {
    const result = service() as any;
    const actor = { role: 'sales_lead', id: 'sale-a' };
    expect(result.scope(actor)).toBe('sale-a');
    expect(() => result.scope(actor, 'sale-b')).toThrow(ForbiddenException);
  });

  it('lists only enabled sales accounts for the projection divisor and cards', async () => {
    const find = jest.fn(() => chain(users));
    const svc = service({ users: { find } }) as any;
    await svc.salesUsers();
    expect(find).toHaveBeenCalledWith({ role: 'sales_lead', active: true });
  });

  it('replaces linked API key labels with linked user names and exposes user ids', async () => {
    const svc = service({
      users: {
        find: jest.fn(() => chain([{ _id: 'sale-a', name: 'Alice Sales' }])),
      },
      leadService: {
        trackingDailyLimit: jest.fn().mockResolvedValue(20),
        getLinkedSalesKeys: jest
          .fn()
          .mockResolvedValue([
            {
              id: 'api-key-a',
              linkedUserId: 'sale-a',
              name: 'sale_test_1 sales bot',
            },
          ]),
      },
    }) as any;
    const [lead] = await svc.presentActorLabels([
      {
        ownerId: 'api-key-a',
        ownerLabel: 'Bot sales',
        holdBy: 'api-key-a',
        holdByLabel: 'sale_test_1 sales bot',
        contacted_by: 'api-key-a',
        contacted_by_label: 'Bot sales',
        droppedBeforeMessage: { actor: 'api-key-a', actorLabel: 'Bot sales' },
        lastUpdatedBy: { actorId: 'api-key-a', actorLabel: 'Bot sales' },
      },
    ]);
    expect(lead).toMatchObject({
      ownerLabel: 'Alice Sales',
      ownerUserId: 'sale-a',
      holdByLabel: 'Alice Sales',
      holdByUserId: 'sale-a',
      contacted_by_label: 'Alice Sales',
      contactedByUserId: 'sale-a',
      droppedBeforeMessage: {
        actor: 'api-key-a',
        actorLabel: 'Alice Sales',
        actorUserId: 'sale-a',
      },
      lastUpdatedBy: {
        actorId: 'api-key-a',
        actorLabel: 'Alice Sales',
        actorUserId: 'sale-a',
      },
    });
  });

  it('includes active unlinked sales keys as cards and per-key queues', async () => {
    const svc = service({
      leadService: {
        trackingDailyLimit: jest.fn().mockResolvedValue(20),
        getLinkedSalesKeys: jest.fn().mockResolvedValue([
          {
            id: 'production-key',
            name: 'production sales bot',
            role: 'sales_lead',
            active: true,
          },
          {
            id: 'other-key',
            name: 'other key',
            role: 'lead_finder',
            active: true,
          },
        ]),
        trackingEligibleOrder: jest
          .fn()
          .mockResolvedValue([{ _id: 'bot-lead' }, { _id: 'open-lead' }]),
        currentQueue: jest.fn(async (actor: any) => ({
          leads: actor.id === 'production-key' ? [{ _id: 'bot-lead' }] : [],
          remaining: 4,
          limit: 10,
          used: 6,
        })),
      },
    }) as any;
    const summary = await svc.summary(
      { kind: 'user', role: 'admin', id: 'admin', scopes: [], label: 'Admin' },
      '2026-12-10',
      '2026-12-16',
    );
    expect(summary.items).toContainEqual(
      expect.objectContaining({
        userId: 'production-key',
        name: 'Bot sales · production sales bot',
        quotaUsed: 6,
        quotaLimit: 10,
      }),
    );

    const queue = await svc.queue({ role: 'admin', id: 'admin' });
    expect(queue.queues).toContainEqual(
      expect.objectContaining({
        userId: 'production-key',
        name: 'Bot sales · production sales bot',
        leads: [{ _id: 'bot-lead', waitingDays: 0 }],
      }),
    );
    expect(queue.current).toContainEqual({ _id: 'bot-lead', waitingDays: 0 });

    const upcoming = await svc.upcoming(1, 20);
    expect(upcoming.items.map((lead: any) => lead._id)).toEqual(['open-lead']);
    expect(upcoming.activeSales).toBe(2);
  });

  it('falls back to at least one sales entity when no active sales users exist', async () => {
    const svc = service({
      users: { find: jest.fn(() => chain([])) },
      leadService: {
        trackingDailyLimit: jest.fn().mockResolvedValue(20),
        getLinkedSalesKeys: jest
          .fn()
          .mockResolvedValue([
            {
              id: 'production-key',
              name: 'production sales bot',
              role: 'sales_lead',
              active: true,
            },
          ]),
      },
    }) as any;
    const capacity = await svc.projectionCapacity();
    expect(capacity.activeSales).toBe(1);
    expect(capacity.divisor).toBe(20);
  });

  it('filters the Sales contacted list by contacted_at and includes leads they currently own', async () => {
    const countDocuments = jest.fn(() => ({
      exec: jest.fn().mockResolvedValue(0),
    }));
    const svc = service({
      leads: { countDocuments, find: jest.fn(() => chain([])) },
    }) as any;
    const result = await svc.contacted(
      {
        kind: 'user',
        role: 'sales_lead',
        id: 'sale-a',
        scopes: [],
        label: 'A',
      },
      {
        from: '2026-12-10',
        to: '2026-12-16',
        pageSize: '1',
      },
    );
    expect(result.pageSize).toBe(1);
    expect(countDocuments).toHaveBeenCalledWith(
      expect.objectContaining({
        contacted_at: expect.objectContaining({
          $gte: expect.any(Date),
          $lt: expect.any(Date),
        }),
        $or: [
          { contacted_by: { $in: ['sale-a'] } },
          { ownerId: { $in: ['sale-a'] } },
        ],
      }),
    );
    const calls = countDocuments.mock.calls as unknown as Array<
      [Record<string, any>]
    >;
    expect(calls[0][0]).not.toHaveProperty('lastContactedAt');
    expect(calls[0][0].$or).toEqual([
      { contacted_by: { $in: ['sale-a'] } },
      { ownerId: { $in: ['sale-a'] } },
    ]);
  });

  it('returns score, contacted channels, and per-lead message counts', async () => {
    const row = {
      _id: 'lead-1',
      contacted_at: new Date('2026-12-16T10:00:00Z'),
      contactedChannels: ['instagram'],
      potentialScore: 42,
      status: 'won',
      orderValue: 1250,
      orderCurrency: 'USD',
    };
    const svc = service({
      leads: {
        countDocuments: jest.fn(() => ({
          exec: jest.fn().mockResolvedValue(1),
        })),
        find: jest.fn((query: any) =>
          chain(
            query._id
              ? [{ _id: 'lead-1', updatedAt: row.contacted_at }]
              : [row],
          ),
        ),
      },
      messages: {
        aggregate: jest.fn(() => ({
          exec: jest
            .fn()
            .mockResolvedValue([
              {
                _id: 'lead-1',
                last: row.contacted_at,
                outbound: 3,
                inbound: 2,
                channels: ['instagram', 'whatsapp'],
              },
            ]),
        })),
      },
    }) as any;

    const result = await svc.contacted(
      { kind: 'user', role: 'admin', id: 'admin', scopes: [], label: 'Admin' },
      { from: '2026-12-16', to: '2026-12-16' },
    );
    expect(result.items[0]).toMatchObject({
      potentialScore: 42,
      contactedChannels: ['instagram', 'whatsapp'],
      messageCounts: { outbound: 3, inbound: 2 },
      orderValue: 1250,
      orderCurrency: 'USD',
    });
  });

  it('exports score, channels, message counts, unknown contact actor, and current owner', async () => {
    const svc = service() as any;
    svc.contacted = jest.fn().mockResolvedValue({
      items: [
        {
          businessName: 'Salon A',
          potentialScore: 42,
          contactedChannels: ['instagram', 'whatsapp'],
          messageCounts: { outbound: 3, inbound: 2 },
          contacted_at: new Date('2026-12-16T10:00:00Z'),
          contacted_by_unknown: true,
          ownerLabel: 'Bot sales',
          status: 'won',
          lastActivityAt: new Date('2026-12-16T11:00:00Z'),
          type: 'hair salon',
          orderValue: 1234.5,
          orderCurrency: 'USD',
        },
      ],
      total: 1,
      pageSize: 30,
    });

    const csv = await svc.csv(
      { kind: 'user', role: 'admin', id: 'admin', scopes: [], label: 'Admin' },
      {},
    );
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('Khách hàng,Loại khách hàng,Điểm,Kênh,Tin gửi/nhận,Giá trị đơn');
    expect(csv).toContain('"Salon A","Salon tóc","42","IG · WhatsApp","3 / 2","$1,234.50","Không rõ","Bot sales","16/12/2026 17:00","Thành công"');
  });

  it('keeps non-USD order currency in CSV without conversion and validates CSV dates', async () => {
    const svc = service() as any;
    svc.contacted = jest.fn().mockResolvedValue({
      items: [{ businessName: 'Salon B', status: 'won', orderValue: 500000, orderCurrency: 'VND' }],
      total: 1,
      pageSize: 30,
    });
    const actor = { kind: 'user', role: 'admin', id: 'admin', scopes: [], label: 'Admin' };
    const csv = await svc.csv(actor, {});
    expect(csv).toContain('"500,000 VND"');
    svc.contacted = SalesTrackingService.prototype.contacted.bind(svc);
    await expect(svc.csv(actor, { from: '2026-12-17', to: '2026-12-16' })).rejects.toThrow(BadRequestException);
  });

  it('shows no order value in CSV unless the lead is won', async () => {
    const svc = service() as any;
    svc.contacted = jest.fn().mockResolvedValue({
      items: [{ businessName: 'Salon C', status: 'contacted', orderValue: 900, orderCurrency: 'USD' }],
      total: 1,
      pageSize: 30,
    });
    const csv = await svc.csv(
      { kind: 'user', role: 'admin', id: 'admin', scopes: [], label: 'Admin' },
      {},
    );
    expect(csv).toContain('"Salon C"');
    expect(csv).toContain('"—"');
    expect(csv).not.toContain('"$900"');
  });

  it('excludes current queues after ranking the complete shared eligible order', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-16T17:00:00.000Z'));
    const eligible = Array.from({ length: 45 }, (_, i) => ({
      _id: `lead-${i + 1}`,
    }));
    const svc = service({
      leadService: {
        trackingDailyLimit: jest.fn().mockResolvedValue(20),
        trackingEligibleOrder: jest.fn().mockResolvedValue(eligible),
        getLinkedSalesKeys: jest.fn().mockResolvedValue([]),
        currentQueue: jest.fn(async (actor: any) => ({
          leads:
            actor.id === 'sale-a'
              ? eligible.slice(0, 20)
              : eligible.slice(20, 40),
        })),
      },
    }) as any;
    const result = await svc.upcoming(1, 60);
    expect(result.items.map((x: any) => x._id)).toEqual(
      eligible.slice(40).map((x) => x._id),
    );
    expect(result.items.map((x: any) => x.rank)).toEqual([41, 42, 43, 44, 45]);
    expect(result.items.map((x: any) => x.projectedAt)).toEqual(
      Array(5).fill(new Date('2026-12-17T17:00:00.000Z')),
    );
    jest.useRealTimers();
  });

  it('returns per-sales current queues and de-duplicates all-sales mode', async () => {
    const shared = { _id: 'shared' };
    const onlyB = { _id: 'only-b' };
    const svc = service({
      leads: { find: jest.fn(() => chain([])) },
      leadService: {
        getLinkedSalesKeys: jest.fn().mockResolvedValue([]),
        currentQueue: jest.fn(async (actor: any) => ({
          leads: actor.id === 'sale-a' ? [shared] : [shared, onlyB],
          remaining: 7,
          limit: 20,
        })),
      },
    }) as any;
    const result = await svc.queue({ role: 'admin', id: 'admin' });
    expect(result.queues.map((q: any) => q.leads)).toEqual([
      [{ ...shared, waitingDays: 0 }],
      [{ ...shared, waitingDays: 0 }, { ...onlyB, waitingDays: 0 }],
    ]);
    expect(result.current).toEqual([
      { ...shared, waitingDays: 0 },
      { ...onlyB, waitingDays: 0 },
    ]);
  });

  it('computes current-queue waiting days from createdAt in Vietnam time', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-16T17:00:00.000Z'));
    const svc = service({
      leadService: {
        getLinkedSalesKeys: jest.fn().mockResolvedValue([]),
        currentQueue: jest.fn().mockResolvedValue({
          leads: [{ _id: 'lead-old', createdAt: new Date('2026-12-01T17:00:00.000Z') }],
          remaining: 19,
          limit: 20,
        }),
      },
    }) as any;
    const result = await svc.queue({ role: 'admin', id: 'admin' });
    expect(result.current[0]).toMatchObject({ _id: 'lead-old', waitingDays: 15 });
    jest.useRealTimers();
  });

  it('sets default upcoming page size to three days of quota and active sales', async () => {
    const svc = service({
      leadService: {
        trackingDailyLimit: jest.fn().mockResolvedValue(20),
        trackingEligibleOrder: jest.fn().mockResolvedValue([]),
        getLinkedSalesKeys: jest.fn().mockResolvedValue([]),
        currentQueue: jest.fn().mockResolvedValue({ leads: [] }),
      },
    }) as any;
    const result = await svc.upcoming();
    expect(result).toMatchObject({ pageSize: 120, dailyLimit: 20, activeSales: 2 });
  });

  it('limits the initial upcoming window to three days of full eligible ranks and pages after it', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-16T17:00:00.000Z'));
    const eligible = Array.from({ length: 1000 }, (_, i) => ({
      _id: `lead-${i + 1}`,
    }));
    const salesUsers = [
      { _id: 'sale-a', name: 'A' },
      { _id: 'sale-b', name: 'B' },
      { _id: 'sale-c', name: 'C' },
    ];
    const svc = service({
      users: { find: jest.fn(() => chain(salesUsers)) },
      leadService: {
        trackingDailyLimit: jest.fn().mockResolvedValue(50),
        trackingEligibleOrder: jest.fn().mockResolvedValue(eligible),
        getLinkedSalesKeys: jest.fn().mockResolvedValue([]),
        currentQueue: jest.fn(async (actor: any) => ({
          leads: actor.id === 'sale-a' ? eligible.slice(0, 50) : [],
        })),
      },
    }) as any;

    const firstPage = await svc.upcoming();
    expect(firstPage).toMatchObject({ pageSize: 450, startIndex: 0, total: 950 });
    expect(firstPage.items).toHaveLength(400);
    expect(firstPage.items[0].rank).toBe(51);
    expect(firstPage.items.at(-1).rank).toBe(450);
    expect(firstPage.items[0].projectedAt).toEqual(new Date('2026-12-16T17:00:00.000Z'));
    expect(firstPage.items[99].projectedAt).toEqual(new Date('2026-12-16T17:00:00.000Z'));
    expect(firstPage.items[100].projectedAt).toEqual(new Date('2026-12-17T17:00:00.000Z'));
    expect(firstPage.items[249].projectedAt).toEqual(new Date('2026-12-17T17:00:00.000Z'));
    expect(firstPage.items[250].projectedAt).toEqual(new Date('2026-12-18T17:00:00.000Z'));
    expect(firstPage.items[399].projectedAt).toEqual(new Date('2026-12-18T17:00:00.000Z'));
    expect(firstPage.items.at(-1).projectedAt).toEqual(new Date('2026-12-18T17:00:00.000Z'));

    const secondPage = await svc.upcoming(2);
    expect(secondPage.startIndex).toBe(400);
    expect(secondPage.items[0].rank).toBe(451);
    expect(secondPage.items).toHaveLength(450);
    expect(secondPage.items[0].projectedAt).toEqual(new Date('2026-12-19T17:00:00.000Z'));
    jest.useRealTimers();
  });

  it('returns counts only to a stats:read bot', async () => {
    const svc = service({
      leadService: {
        getLinkedSalesKeys: jest.fn().mockResolvedValue([]),
        currentQueue: jest
          .fn()
          .mockResolvedValue({ leads: [], remaining: 20, limit: 20, used: 0 }),
      },
    }) as any;
    const result = await svc.summary(
      {
        kind: 'bot',
        role: 'reporter',
        id: 'stats-key',
        scopes: ['stats:read'],
        label: 'stats',
      },
      '2026-12-10',
      '2026-12-16',
    );
    expect(result).toHaveProperty('counts');
    expect(result.counts).toHaveLength(2);
    expect(JSON.stringify(result)).not.toMatch(
      /businessName|phone|instagramUrl|email|customerName/,
    );
    expect(result.counts[0]).not.toHaveProperty('name');
    expect(result.counts[0]).not.toHaveProperty('userId');
  });

  it('keeps summary totals separated by linked sales user', async () => {
    const svc = service({
      leads: {
        countDocuments: jest.fn((query: any) => ({
          exec: jest
            .fn()
            .mockResolvedValue(
              query.contacted_by?.$in?.includes('sale-a') ? 2 : 5,
            ),
        })),
        find: jest.fn((query: any) => ({
          select() {
            return this;
          },
          lean() {
            return this;
          },
          exec: jest.fn().mockResolvedValue([
            {
              status: 'contacted',
              orderValue: 0,
              contacted_by: query.contacted_by,
            },
          ]),
        })),
      },
      messages: {
        countDocuments: jest.fn((query: any) => ({
          exec: jest
            .fn()
            .mockResolvedValue(query.actorId.$in.includes('sale-a') ? 3 : 8),
        })),
        distinct: jest.fn((_, query: any) => ({
          exec: jest
            .fn()
            .mockResolvedValue(
              query.actorId.$in.includes('sale-a')
                ? ['lead-a']
                : ['lead-b', 'lead-c'],
            ),
        })),
      },
      leadService: {
        getLinkedSalesKeys: jest.fn().mockResolvedValue([]),
        currentQueue: jest
          .fn()
          .mockResolvedValue({ leads: [], remaining: 20, limit: 20, used: 0 }),
      },
    }) as any;
    const result = await svc.summary(
      { kind: 'user', role: 'admin', id: 'admin', scopes: [], label: 'Admin' },
      '2026-12-10',
      '2026-12-16',
    );
    expect(
      result.items.map((item: any) => [
        item.userId,
        item.contacted,
        item.outbound,
        item.customersReplied,
      ]),
    ).toEqual([
      ['sale-a', 2, 3, 1],
      ['sale-b', 5, 8, 2],
    ]);
  });
});

describe('SalesTrackingService date range validation', () => {
  it('accepts 366 calendar days and rejects longer ranges', () => {
    const svc = Object.create(SalesTrackingService.prototype) as any;
    expect(() => svc.range('2025-01-01', '2026-01-01')).not.toThrow();
    expect(() => svc.range('2025-01-01', '2026-01-02')).toThrow(BadRequestException);
  });
  it('rejects impossible calendar dates and reversed ranges', () => {
    const svc = Object.create(SalesTrackingService.prototype) as any;
    expect(() => svc.range('2026-02-30', '2026-03-01')).toThrow(BadRequestException);
    expect(() => svc.range('2026-03-02', '2026-03-01')).toThrow(BadRequestException);
  });
});
