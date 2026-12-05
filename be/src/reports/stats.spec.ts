import { ReportsService } from './reports.service';

describe('bot aggregate stats', () => {
  it('returns aggregate-only funnel, quota, and score distribution', async () => {
    const query = (rows: unknown[]) => ({ exec: async () => rows });
    const service = Object.create(ReportsService.prototype) as ReportsService;
    Object.assign(service, {
      leads: { aggregate: jest.fn().mockReturnValueOnce(query([{ _id: 'new', count: 5 }])).mockReturnValueOnce(query([{ _id: '70-100', count: 2 }])), countDocuments: jest.fn(() => ({ exec: async () => 0 })) },
      messages: { countDocuments: jest.fn(() => ({ exec: async () => 3 })) },
      settings: { findOne: jest.fn(() => ({ lean() { return this; }, exec: async () => ({ value: { value: 20 } }) })) },
    });
    const result = await service.stats();
    expect(result).toMatchObject({ funnel: [{ status: 'new', count: 5 }], quota: { used: 3, limit: 20, remaining: 17 } });
    expect(JSON.stringify(result)).not.toMatch(/phone|instagram|email|businessName|customerName/i);
  });
});
