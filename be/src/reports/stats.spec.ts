import { ReportsService } from './reports.service';
import { zonedDateKey } from '../common/zoned-day';

describe('bot aggregate stats', () => {
  it('returns range reply rate and identical score distribution aliases without customer data', async () => {
    const query = <T>(rows: T) => ({ exec: async () => rows });
    const service = Object.create(ReportsService.prototype) as ReportsService;
    Object.assign(service, {
      leads: { aggregate: jest.fn().mockReturnValueOnce(query([{ _id: 'new', count: 5 }])).mockReturnValueOnce(query([{ _id: '70-100', count: 2 }, { _id: '0-39', count: 1 }])).mockReturnValueOnce(query([{ _id: null, lt7: 1, d7to30: 2, gt30: 1, total: 4 }])), countDocuments: jest.fn(() => ({ exec: async () => 0 })) },
      messages: { collection: { name: 'messagelogs' }, aggregate: jest.fn(() => query([{ _id: 'lead-a', contacted: 1, replied: 1 }, { _id: 'lead-b', contacted: 1, replied: 1 }, { _id: 'lead-c', contacted: 1, replied: 0 }])), countDocuments: jest.fn(() => query(3)) },
      settings: { findOne: jest.fn(() => ({ lean() { return this; }, exec: async () => ({ value: { value: 20 } }) })) },
    });
    const result = await service.stats();
    expect(result).toMatchObject({ funnel: [{ status: 'new', count: 5 }], quota: { used: 3, limit: 20, remaining: 17 }, replyRate: 0.6667 });
    expect(result.scoreDistributionInRange).toEqual([{ range: '0-39', count: 1 }, { range: '40-69', count: 0 }, { range: '70-100', count: 2 }]);
    expect(result.scoreDistribution).toEqual(result.scoreDistributionInRange);
    expect(result.scoreDistributionDefinition).toContain('deprecated');
    expect(result.notMessagedByWait).toEqual({ lt7: 1, d7to30: 2, gt30: 1, total: 4 });
    expect(result.notMessagedByWaitDefinition).toContain('Asia/Ho_Chi_Minh');
    expectNoCustomerData(result);
  });

  it('returns range-aware six-status funnel, per-sales metrics and timezone quota without customer fields', async () => {
    const query = <T>(rows: T) => ({ exec: async () => rows });
    const leanQuery = (value: unknown) => ({ select() { return this; }, lean() { return this; }, exec: async () => value });
    const service = Object.create(ReportsService.prototype) as ReportsService;
    (service as any).summary = jest.fn().mockResolvedValue({ statusCounts: [{ status: 'new', count: 4 }], leadsByDay: [], lostReasons: [], revenue: [], replyRate: 0.5, repliedLeads: 1, scoreDistributionInRange: [{ range: '0-39', count: 1 }], scoreDistribution: [{ range: '0-39', count: 1 }], scoreDistributionDefinition: 'deprecated alias', notMessagedByWait: { lt7: 1, d7to30: 2, gt30: 1, total: 4 }, notMessagedByWaitDefinition: 'Asia/Ho_Chi_Minh', contactQuality: { scoreBands: [] } });
    Object.assign(service, {
      users: { find: jest.fn(() => leanQuery([{ _id: 'sales-1', name: 'Sales One' }])) },
      messages: {
        aggregate: jest.fn().mockReturnValueOnce(query([{ _id: { channel: 'instagram', direction: 'sent' }, count: 2 }]))
          .mockReturnValueOnce(query([{ _id: 'sales-1', count: 2 }]))
          .mockReturnValueOnce(query([{ _id: 'sales-1', count: 2 }]))
          .mockReturnValueOnce(query([{ _id: 'sales-1', count: 1 }]))
          .mockReturnValueOnce(query([{ _id: 'sales-1', contacted: 2, replied: 1 }])),
        countDocuments: jest.fn(() => query(2)),
      },
      statuses: { aggregate: jest.fn(() => query([{ _id: 'won', count: 1 }])) },
      crawls: { aggregate: jest.fn(() => query([{ _id: '2026-12-06', runs: 1, received: 2, added: 1, duplicates: 1, errors: 0 }])) },
      leads: {
        aggregate: jest.fn(() => query([])).mockReturnValueOnce(query([{ _id: 'sales-1', count: 1, orderValue: 99 }]))
          .mockReturnValueOnce(query([{ _id: 'sales-1', count: 1 }]))
          .mockReturnValueOnce(query([{ _id: 'sales-1', count: 2 }]))
          .mockReturnValueOnce(query([{ _id: 'sales-1', count: 1 }])),
        countDocuments: jest.fn(() => query(1)),
      },
      settings: { findOne: jest.fn(() => leanQuery({ value: { value: 20 } })) },
    });
    const result = await service.botReport('2026-12-06', '2026-12-06');
    expect(result.range).toEqual({ from: '2026-12-06', to: '2026-12-06', timezone: 'Asia/Ho_Chi_Minh' });
    expect(result.funnel).toEqual(['new', 'contacted', 'replied', 'interested', 'won', 'lost', 'skipped'].map((status) => ({ status, count: status === 'new' ? 4 : 0 })));
    expect(result.funnelInRange[4]).toEqual({ status: 'won', count: 1 });
    expect(result.messagesByChannel[0]).toMatchObject({ channel: 'instagram', sent: 2, received: 0 });
    expect(result.bySales[0]).toMatchObject({ id: 'sales-1', name: 'Sales One', firstContacts: 3, replies: 1, replyRate: 0.3333, won: 1, orderValue: 99, droppedBeforeMessage: 1, skipped: 2 });
    expect(result.skipped).toBe(2);
    expect(result.scoreDistribution).toEqual(result.scoreDistributionInRange);
    expect(result.repliedLeads).toBe(1);
    expect(result.quota).toMatchObject({ date: zonedDateKey(), timezone: 'Asia/Ho_Chi_Minh', limit: 20 });
    expect(result.notMessagedByWait).toEqual({ lt7: 1, d7to30: 2, gt30: 1, total: 4 });
    expectNoCustomerData(result);
  });
});

function expectNoCustomerData(payload: unknown) {
  const forbidden = /^(phone|phonee164|phone_raw|email|instagram|instagramurl|instagramhandle|handle|businessname|customername|customer_name)$/i;
  function visit(value: unknown) {
    if (!value || typeof value !== 'object') return;
    for (const [key, nested] of Object.entries(value)) {
      expect(key).not.toMatch(forbidden);
      visit(nested);
    }
  }
  visit(payload);
  const serialized = JSON.stringify(payload).replace(/\d{4}-\d{2}-\d{2}/g, '');
  expect(serialized).not.toMatch(/\+?\d[\d ().-]{8,}\d/);
  expect(serialized).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  expect(serialized).not.toContain('TEST Customer Name');
}
