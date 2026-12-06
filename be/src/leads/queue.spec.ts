import { LeadsService } from './leads.service';

describe('shared lead queue', () => {
  it('limits queue length to remaining first-contact quota and uses spec ordering', async () => {
    const service = Object.create(LeadsService.prototype) as LeadsService;
    const returned = [{ _id: 'top', rating: 4.9, reviewsCount: 25 }];
    const sortedNewLeads = jest.fn().mockResolvedValue(returned);
    Object.assign(service, {
      expireHolds: jest.fn().mockResolvedValue(undefined),
      firstContactUsage: jest.fn().mockResolvedValue({ remaining: 1, limit: 20, used: 19 }),
      sortedNewLeads,
      now: () => new Date('2026-12-05T04:00:00.000Z'),
    });
    const result = await service.currentQueue({ kind: 'user', id: 'sales-1', role: 'sales_lead', scopes: [], label: 'Sales' });
    expect(sortedNewLeads).toHaveBeenCalledWith(expect.objectContaining({ status: 'new', doNotContact: { $ne: true }, hiddenAsDuplicate: { $ne: true } }), 1);
    expect(result.leads).toEqual([{ ...returned[0], rating: 4.9, reviewsCount: 25 }]);
    expect(result).toMatchObject({ remaining: 1, limit: 20, used: 19 });
  });
});
