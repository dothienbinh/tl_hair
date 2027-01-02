import { BadRequestException } from '@nestjs/common';
import { mongoLeadSort, normalizeLeadSort, LeadsService } from './leads.service';

const actor = { kind: 'user', id: 'admin-1', role: 'admin', label: 'Admin' } as any;
const queryResult = (rows: any[] = []) => ({ exec: async () => rows });

function listService() {
  const aggregate = jest.fn();
  const service = Object.create(LeadsService.prototype) as LeadsService;
  Object.assign(service, {
    expireHolds: jest.fn(),
    leadModel: { aggregate, find: jest.fn() },
    messageModel: { collection: { name: 'messagelogs' } },
    presentListWithDuplicates: jest.fn(async (rows) => rows),
    currentQueue: jest.fn(async () => ({ leads: [] })),
  });
  return { service, aggregate };
}

describe('customer list order and not-messaged filter', () => {
  it('keeps admin list, counts and export global, including sales-owned and legacy-contacted leads', async () => {
    const { service, aggregate } = listService();
    const allRows = [
      { _id: 'sales-owned', status: 'contacted', ownerId: 'sales-a' },
      { _id: 'sales-contacted', status: 'contacted', contacted_by: 'sales-a' },
      { _id: 'legacy-contacted', status: 'contacted', contacted_by: undefined },
    ];
    aggregate.mockReturnValue({ collation() { return this; }, ...queryResult(allRows) });
    (service as any).leadModel.find = jest.fn((filter) => ({
      sort() { return this; }, lean() { return this; }, exec: jest.fn().mockResolvedValue(allRows),
      filter,
    }));
    (service as any).leadModel.countDocuments = jest.fn(() => ({ exec: jest.fn().mockResolvedValue(allRows.length) }));
    (service as any).audit = { record: jest.fn().mockResolvedValue(undefined) };

    const rows = await service.findAll({}, actor);
    const listMatch = aggregate.mock.calls[0][0].find((stage: any) => stage.$match).$match;
    expect(listMatch.status).toBeUndefined();
    expect(listMatch.$and).toContainEqual({ $or: [
      { hiddenAsDuplicate: { $ne: true }, suspectedDuplicate: { $ne: true } },
      { ownerId: { $in: [actor.id] } },
      { holdBy: { $in: [actor.id] } },
    ] });
    expect(JSON.stringify(listMatch)).not.toContain('contacted_by');
    expect(rows.map((row: any) => row._id)).toEqual(allRows.map((row) => row._id));

    const counts = await service.statusCounts(actor);
    expect((service as any).leadModel.countDocuments).toHaveBeenCalledWith({});
    expect(aggregate.mock.calls[1][0][0]).toEqual({ $match: {} });
    expect(counts.total).toBe(allRows.length);

    const exported = await service.exportLeads(actor);
    expect((service as any).leadModel.find).toHaveBeenCalledWith({});
    expect(exported.map((row: any) => row._id)).toEqual(allRows.map((row) => row._id));
  });

  it('limits Sales list queries to their ownership, contact history, skipped leads and current queue', async () => {
    const { service, aggregate } = listService();
    aggregate.mockReturnValue({ collation() { return this; }, ...queryResult() });
    const sales = { kind: 'user', id: 'sales-a', role: 'sales_lead', label: 'Sales A' } as any;
    (service as any).apiKeyModel = { find: jest.fn(() => ({ select() { return this; }, lean() { return this; }, exec: jest.fn().mockResolvedValue([{ _id: 'key-a' }]) })) };
    (service as any).currentQueue = jest.fn(async () => ({ leads: [{ _id: 'queue-lead' }], quota: {}, remaining: 1, limit: 1, used: 0 }));
    await service.findAll({ search: 'salon' }, sales);
    const query = aggregate.mock.calls[0][0].find((stage: any) => stage.$match).$match;
    expect(query.$and).toContainEqual({ $or: [
      { ownerId: { $in: ['sales-a', 'key-a'] } },
      { holdBy: { $in: ['sales-a', 'key-a'] } },
      { contacted_by: { $in: ['sales-a', 'key-a'] } },
      { skippedBy: { $in: ['sales-a', 'key-a'] } },
      { skipQuotaBy: { $in: ['sales-a', 'key-a'] } },
      { skipAccessBy: { $in: ['sales-a', 'key-a'] } },
      { _id: { $in: ['queue-lead'] } },
    ] });
    expect(service.currentQueue).toHaveBeenCalled();
  });
  it('accepts documented sort aliases and uses _id as a stable pagination tiebreaker', () => {
    expect(normalizeLeadSort()).toBe('score_desc');
    expect(normalizeLeadSort('oldest')).toBe('createdAt_asc');
    expect(normalizeLeadSort('newest')).toBe('createdAt_desc');
    expect(mongoLeadSort('createdAt_asc')).toEqual({ createdAt: 1, _id: 1 });
    expect(mongoLeadSort('createdAt_desc')).toEqual({ createdAt: -1, _id: 1 });
  });

  it('applies the outbound anti-join, default exclusions, filters, sort and pagination together', async () => {
    const { service, aggregate } = listService();
    aggregate.mockReturnValue({ collation() { return this; }, ...queryResult() });
    await service.findAll({ notMessaged: true, sort: 'oldest', page: 2, limit: 10, market: 'US', search: 'Salon', missing: 'ig,phone' }, actor);
    const pipeline = aggregate.mock.calls[0][0];
    const match = pipeline.find((stage: any) => stage.$match)?.$match;
    expect(match).toMatchObject({ status: 'new', doNotContact: { $ne: true }, market: 'US' });
    expect(match.$and).toBeDefined();
    expect(JSON.stringify(match.$and)).toContain('ownerId');
    expect(JSON.stringify(match.$and)).toContain('holdBy');
    expect(JSON.stringify(match.$and)).toContain('businessName');
    expect(JSON.stringify(match.$and)).toContain('"$options":"i"');
    const lookup = pipeline.find((stage: any) => stage.$lookup).$lookup;
    expect(lookup.from).toBe('messagelogs');
    expect(JSON.stringify(lookup.pipeline)).toContain("outbound");
    expect(JSON.stringify(lookup.pipeline)).toContain("sent");
    expect(pipeline.find((stage: any) => stage.$sort)).toEqual({ $sort: { createdAt: 1, _id: 1 } });
    expect(pipeline).toContainEqual({ $skip: 10 });
    expect(pipeline).toContainEqual({ $limit: 10 });
  });

  it('can reinclude DNC and duplicate records and rejects unknown sorts in Vietnamese', async () => {
    const { service, aggregate } = listService();
    aggregate.mockReturnValue({ collation() { return this; }, ...queryResult() });
    await service.findAll({ notMessaged: true, includeDoNotContact: true, includeDuplicates: true }, actor);
    const match = aggregate.mock.calls[0][0][0].$match;
    expect(match.doNotContact).toBeUndefined();
    expect(match.hiddenAsDuplicate).toBeUndefined();
    expect(match.suspectedDuplicate).toBeUndefined();
    await expect(service.findAll({ sort: 'random' }, actor)).rejects.toThrow(BadRequestException);
    await expect(service.findAll({ sort: 'random' }, actor)).rejects.toThrow('Tham số sort');
  });

  it('supports duplicate hide/include/only modes with aliases and explicit precedence', async () => {
    const { service, aggregate } = listService();
    aggregate.mockReturnValue({ collation() { return this; }, ...queryResult() });
    await service.findAll({ notMessaged: true, duplicates: 'hide', sort: 'oldest' }, actor);
    const hidden = aggregate.mock.calls.at(-1)![0].find((stage: any) => stage.$match).$match;
    expect(hidden).toMatchObject({ status: 'new' });
    expect(hidden.$and).toContainEqual({ $or: [
      { hiddenAsDuplicate: { $ne: true }, suspectedDuplicate: { $ne: true } },
      { ownerId: { $in: [actor.id] } },
      { holdBy: { $in: [actor.id] } },
    ] });
    expect(aggregate.mock.calls.at(-1)![0].find((stage: any) => stage.$sort)).toEqual({ $sort: { createdAt: 1, _id: 1 } });

    await service.findAll({ notMessaged: true, duplicates: 'only', sort: 'newest' }, actor);
    const notMessagedOnlyPipeline = aggregate.mock.calls.at(-1)![0];
    expect(notMessagedOnlyPipeline.find((stage: any) => stage.$match).$match).toMatchObject({ status: 'new', $or: [{ hiddenAsDuplicate: true }, { suspectedDuplicate: true }] });
    expect(notMessagedOnlyPipeline.find((stage: any) => stage.$sort)).toEqual({ $sort: { createdAt: -1, _id: 1 } });

    await service.findAll({ status: 'contacted', duplicates: 'include' }, actor);
    const included = aggregate.mock.calls.at(-1)![0].find((stage: any) => stage.$match).$match;
    expect(included).toEqual({ status: 'contacted' });

    await service.findAll({ status: 'contacted', duplicates: 'hide' }, actor);
    const contactedHide = aggregate.mock.calls.at(-1)![0].find((stage: any) => stage.$match).$match;
    expect(contactedHide.status).toBe('contacted');
    expect(contactedHide.$and).toContainEqual({ $or: [
      { hiddenAsDuplicate: { $ne: true }, suspectedDuplicate: { $ne: true } },
      { ownerId: { $in: [actor.id] } },
      { holdBy: { $in: [actor.id] } },
    ] });
    // The two identity branches keep this caller's held/owned duplicates while excluding records assigned to others.
    expect(contactedHide.$and[0].$or).toEqual(expect.arrayContaining([
      { ownerId: { $in: [actor.id] } },
      { holdBy: { $in: [actor.id] } },
    ]));

    await service.findAll({ status: 'contacted', duplicates: 'only' }, actor);
    const only = aggregate.mock.calls.at(-1)![0].find((stage: any) => stage.$match).$match;
    expect(only).toEqual({ status: 'contacted', $or: [{ hiddenAsDuplicate: true }, { suspectedDuplicate: true }] });

    await service.findAll({ status: 'contacted', duplicateOnlyAlias: true, includeDuplicates: true }, actor);
    const oldOnly = aggregate.mock.calls.at(-1)![0].find((stage: any) => stage.$match).$match;
    expect(oldOnly.$or).toEqual([{ hiddenAsDuplicate: true }, { suspectedDuplicate: true }]);
    await service.findAll({ notMessaged: true, includeDuplicates: true }, actor);
    const oldInclude = aggregate.mock.calls.at(-1)![0].find((stage: any) => stage.$match).$match;
    expect(oldInclude.hiddenAsDuplicate).toBeUndefined();
    expect(oldInclude.suspectedDuplicate).toBeUndefined();

    await expect(service.findAll({ duplicates: 'sometimes' }, actor)).rejects.toThrow('Tham số duplicates');
    await expect(service.findAll({ duplicates: 'sometimes' }, actor)).rejects.toThrow(BadRequestException);
  });

  it('keeps the sales queue’s established potential-score ordering unchanged', async () => {
    const { service, aggregate } = listService();
    aggregate.mockReturnValue({ collation() { return this; }, ...queryResult() });
    await service.findForDailyOutreach();
    const pipeline = aggregate.mock.calls[0][0];
    expect(pipeline[0].$match).toEqual({ status: 'new', doNotContact: { $ne: true }, hiddenAsDuplicate: { $ne: true } });
    expect(pipeline[2].$sort).toEqual({ _sortPotential: -1, createdAt: -1, _sortReviews: -1, businessName: 1, _id: 1 });
  });
});
