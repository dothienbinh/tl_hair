import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { LeadsService } from './leads.service';

const sales = { kind: 'user', id: 'sales-1', role: 'sales_lead', scopes: [], label: 'Sales' } as const;

function query<T>(value: T) {
  return { exec: async () => value, lean() { return this; }, sort() { return this; }, select() { return this; } };
}

describe('P2 lead behavior', () => {
  it('decorates queue leads with channel recommendation and contact history', async () => {
    const service = Object.create(LeadsService.prototype) as any;
    const rows = [
      { _id: '1', instagramUrl: 'https://instagram.com/a', phone: '1', whatsappE164: '+12025550123', status: 'new' },
      { _id: '2', whatsapp: '+1 2', status: 'new' },
      { _id: '3', phone: '123', status: 'new' },
      { _id: '4', email: 'a@b.test', status: 'new' },
      { _id: '5', website: 'https://x.test', status: 'new' },
    ];
    Object.assign(service, {
      expireHolds: jest.fn(), now: () => new Date(), firstContactUsage: jest.fn().mockResolvedValue({ remaining: 5, limit: 50, used: 0 }),
      sortedNewLeads: jest.fn().mockResolvedValue(rows), messageModel: { countDocuments: jest.fn((filter) => query(filter.leadId === '2' ? 1 : 0)) },
    });
    const result = await service.currentQueue(sales);
    expect(result.leads.map((row: any) => row.recommendedChannel)).toEqual(['whatsapp', 'whatsapp', 'phone', 'email', 'website']);
    expect(result.leads[1].previouslyContacted).toBe(true);
    expect(result.leads[0].previouslyContacted).toBe(false);
  });

  it('keeps the API country string and adds normalized countryInfo on lead presentation', () => {
    const service = Object.create(LeadsService.prototype) as any;
    const lead = service.present({ country: 'Mexico', countryCode: undefined, businessName: 'Salon' }, sales);
    expect(lead.country).toBe('Mexico');
    expect(lead.countryInfo).toEqual({ code: 'MX', name: 'Mexico' });
  });

  it('projects country and countryCode in the paginated lead list query', async () => {
    const service = Object.create(LeadsService.prototype) as any;
    let selected = '';
    let projectedFields: string[] = [];
    const queryChain = {
      select(fields: string) { selected = fields; return this; }, sort() { return this; }, skip() { return this; }, limit() { return this; }, lean() { return this; }, exec: async () => [],
    };
    Object.assign(service, {
      expireHolds: jest.fn(), currentQueue: jest.fn().mockResolvedValue({ leads: [] }),
      leadModel: { find: jest.fn(() => queryChain), aggregate: jest.fn((pipeline: any[]) => { projectedFields = Object.keys(pipeline[pipeline.length - 1]?.$project ?? {}); return { collation() { return this; }, exec: async () => [] }; }) },
      presentListWithDuplicates: jest.fn().mockResolvedValue([]), decorateLeadRows: jest.fn().mockResolvedValue([]),
    });
    await service.findAll({}, { ...sales, role: 'admin' });
    expect([...selected.split(' '), ...projectedFields]).toEqual(expect.arrayContaining(['country', 'countryCode']));
  });

  it('shows the awaiting-quote label only until an order or inbound reply follows', async () => {
    const service = Object.create(LeadsService.prototype) as any;
    const sentAt = new Date('2026-12-17T10:00:00Z');
    let hasOrder = false;
    let hasReply = false;
    Object.assign(service, {
      messageModel: { countDocuments: jest.fn(() => query(0)), findOne: jest.fn(() => query(hasReply ? { _id: 'reply' } : null)) },
      quoteModel: { findOne: jest.fn(() => ({ sort() { return this; }, lean() { return this; }, exec: async () => ({ sentAt }) })) },
      commercialModel: { findOne: jest.fn(() => query(hasOrder ? { _id: 'order' } : null)) },
    });
    const lead = { _id: 'lead-1', status: 'contacted' };
    expect((await service.decorateLeadRows([lead]))[0]).toMatchObject({ awaitingQuoteReply: true, awaitingQuoteReplyLabel: 'Đã gửi báo giá, chờ khách' });
    hasReply = true;
    expect((await service.decorateLeadRows([lead]))[0].awaitingQuoteReply).toBe(false);
    hasReply = false; hasOrder = true;
    expect((await service.decorateLeadRows([lead]))[0].awaitingQuoteReply).toBe(false);
    hasOrder = false;
    expect((await service.decorateLeadRows([{ ...lead, status: 'lost' }]))[0]).toMatchObject({ awaitingQuoteReply: false, awaitingQuoteReplyLabel: null });
    expect((await service.decorateLeadRows([{ ...lead, doNotContact: true }]))[0]).toMatchObject({ awaitingQuoteReply: false, awaitingQuoteReplyLabel: null });
  });

  it('builds customer quote copy without internal price-group details', async () => {
    const service = Object.create(LeadsService.prototype) as any;
    service.findOne = jest.fn().mockResolvedValue({ _id: 'lead-1' });
    service.findLegacyQuoteOrder = jest.fn().mockResolvedValue(null);
    service.commercialModel = { find: jest.fn(() => ({ sort() { return this; }, lean() { return this; }, exec: async () => [] })) };
    service.quoteModel = {
      find: jest.fn(() => ({
        sort() { return this; },
        lean() { return this; },
        exec: async () => [{
          _id: 'quote-1',
          quoteNumber: 'BG-1',
          leadId: 'lead-1',
          snapshot: {
            request: { country: 'US' },
            result: { country: 'US', lines: [{ description: 'Weft 20 inch', lineTotal: 100 }], goodsAfterDiscount: 100 },
          },
        }],
      })),
    };
    const [quote] = await service.listCommercial('lead-1', 'quote', { ...sales, role: 'admin' });
    expect(quote.customerText).toContain('Weft 20 inch');
    expect(quote.customerText).not.toMatch(/Price\s*group/i);
  });

  it('returns 409 for releasing a lead that is no longer held and 403 for another holder', async () => {
    const service = Object.create(LeadsService.prototype) as any;
    service.findOne = jest.fn().mockResolvedValue({ _id: { toString: () => 'lead' }, status: 'contacted' });
    service.messageModel = { exists: jest.fn().mockResolvedValue(null) };
    await expect(service.releaseLead('lead', sales)).rejects.toBeInstanceOf(ConflictException);
    service.findOne.mockResolvedValue({ _id: { toString: () => 'lead' }, status: 'new', holdBy: 'sales-2' });
    service.actorIdentityIds = jest.fn().mockResolvedValue(['sales-1']);
    await expect(service.releaseLead('lead', sales)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects invalid and missing templates with the Vietnamese 400 message', async () => {
    const service = Object.create(LeadsService.prototype) as any;
    service.expireHolds = jest.fn(); service.findOne = jest.fn().mockResolvedValue({ _id: { toString: () => 'lead' }, status: 'contacted' });
    service.templateModel = { exists: jest.fn().mockResolvedValue(null) };
    const admin = { ...sales, role: 'admin' };
    await expect(service.logMessage('lead', { direction: 'outbound', channel: 'instagram', body: 'x', templateId: 'bad-id' }, admin)).rejects.toMatchObject({ status: 400, response: { message: 'Mẫu tin không tồn tại' } });
    await expect(service.logMessage('lead', { direction: 'outbound', channel: 'instagram', body: 'x', template_id: '000000000000000000000000' }, admin)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.logMessage('lead', { direction: 'note', channel: 'other', body: 'Ghi chú', templateId: 'bad-id' }, admin)).rejects.toMatchObject({ status: 400, response: { message: 'Mẫu tin không tồn tại' } });
  });

  it('returns live usage and reply counts without attaching reply templates to inbound messages', async () => {
    const service = Object.create(LeadsService.prototype) as any;
    const templates = [{ _id: 'template-1', active: true, body: 'Hello', bodyVi: 'Xin chào' }];
    const outbound = [{ leadId: 'lead-1', templateId: 'template-1', occurredAt: new Date('2026-12-17T10:00:00Z') }];
    const inbound = [{ leadId: 'lead-1', occurredAt: new Date('2026-12-17T11:00:00Z') }];
    const selected = (rows: any[]) => ({ select() { return this; }, sort() { return this; }, lean() { return this; }, exec: async () => rows });
    service.templateModel = { find: jest.fn(() => ({ sort() { return this; }, lean() { return this; }, exec: async () => templates })) };
    service.settingsModel = { findOne: jest.fn(() => ({ lean() { return this; }, exec: async () => null })) };
    service.messageModel = { find: jest.fn((filter: any) => selected(filter.direction.$in.includes('outbound') ? outbound : inbound)) };
    await expect(service.listTemplates()).resolves.toEqual([{ _id: 'template-1', active: true, body: 'Hello', renderedBody: 'Hello', usageCount: 1, replyCount: 1 }]);
  });

  it('requires catalog DNC reasons and a note for Khác', async () => {
    const service = Object.create(LeadsService.prototype) as any;
    service.findOne = jest.fn().mockResolvedValue({ _id: { toString: () => 'lead' }, ownerId: sales.id });
    service.assertOwner = jest.fn();
    await expect(service.setDoNotContact('lead', { doNotContact: true, reason: '[TEST] Khách yêu cầu không liên hệ' }, sales)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.setDoNotContact('lead', { doNotContact: true, reason: 'Khác' }, sales)).rejects.toMatchObject({ status: 400, response: { message: 'Vui lòng ghi chú khi chọn lý do Khác' } });
  });

  it('counts only currently held, unmessaged new leads as held', async () => {
    const service = Object.create(LeadsService.prototype) as any;
    let heldFilter: any;
    Object.assign(service, {
      now: () => new Date('2026-12-17T10:00:00Z'),
      leadModel: {
        aggregate: jest.fn(() => ({ exec: async () => [] })),
        countDocuments: jest.fn((filter) => { if (filter.status === 'new') heldFilter = filter; return query(0); }),
      },
      messageModel: {},
    });
    await service.statusCounts();
    expect(heldFilter).toMatchObject({ status: 'new', firstContactAt: { $exists: false }, holdUntil: { $gt: new Date('2026-12-17T10:00:00Z') }, doNotContact: { $ne: true }, hiddenAsDuplicate: { $ne: true } });
  });

  it('marks a quote sent by writing only through the outbound log path', async () => {
    const service = Object.create(LeadsService.prototype) as any;
    const quote = { _id: '507f1f77bcf86cd799439011', leadId: 'lead-1', createdBy: sales.id, quoteNumber: 'BG-20261217-0003' };
    service.quoteModel = { findById: jest.fn(() => query(quote)), updateOne: jest.fn(() => query({ modifiedCount: 1 })) };
    service.findOne = jest.fn().mockResolvedValue({ _id: { toString: () => 'lead-1' }, ownerId: sales.id, instagramUrl: 'https://instagram.com/acct' });
    service.actorIdentityIds = jest.fn().mockResolvedValue([sales.id]);
    service.now = () => new Date('2026-12-17T10:00:00Z');
    service.logMessage = jest.fn().mockResolvedValue({ firstContact: true });
    await service.markQuoteSent('lead-1', quote._id, sales);
    expect(service.logMessage).toHaveBeenCalledWith('lead-1', expect.objectContaining({ direction: 'outbound', channel: 'instagram', body: 'Đã gửi báo giá BG-20261217-0003' }), sales);
    expect(service.quoteModel.updateOne).toHaveBeenCalledWith({ _id: quote._id, sentAt: null }, { $set: { sentAt: new Date('2026-12-17T10:00:00Z'), sentBy: sales.id } });
  });

  it('returns the existing sent quote without logging a duplicate message', async () => {
    const service = Object.create(LeadsService.prototype) as any;
    const sentAt = new Date('2026-12-17T10:00:00Z');
    const quote = { _id: '507f1f77bcf86cd799439011', leadId: 'lead-1', createdBy: sales.id, quoteNumber: 'BG-1', sentAt, sentBy: sales.id };
    service.quoteModel = { findById: jest.fn(() => query(quote)), updateOne: jest.fn() };
    service.actorIdentityIds = jest.fn().mockResolvedValue([sales.id]);
    service.logMessage = jest.fn();
    await expect(service.markQuoteSent('lead-1', quote._id, sales)).resolves.toMatchObject({ sentAt, sentBy: sales.id });
    expect(service.logMessage).not.toHaveBeenCalled();
    expect(service.quoteModel.updateOne).not.toHaveBeenCalled();
  });

  it('does not claim a quote on a lost lead before the outbound guard rejects mark-sent', async () => {
    const service = Object.create(LeadsService.prototype) as any;
    const quote = { _id: '507f1f77bcf86cd799439011', leadId: 'lead-1', createdBy: sales.id, quoteNumber: 'BG-lost' };
    service.quoteModel = { findById: jest.fn(() => query(quote)), updateOne: jest.fn(() => query({ modifiedCount: 1 })) };
    service.findOne = jest.fn().mockResolvedValue({ _id: { toString: () => 'lead-1' }, status: 'lost', ownerId: sales.id });
    service.actorIdentityIds = jest.fn().mockResolvedValue([sales.id]);
    await expect(service.markQuoteSent('lead-1', quote._id, sales)).rejects.toMatchObject({ status: 409 });
    expect(service.quoteModel.updateOne).not.toHaveBeenCalled();
  });

  it('allows concurrent mark-sent calls to create only one conversation row', async () => {
    const service = Object.create(LeadsService.prototype) as any;
    const quote: any = { _id: '507f1f77bcf86cd799439011', leadId: 'lead-1', createdBy: sales.id, quoteNumber: 'BG-3' };
    service.quoteModel = {
      findById: jest.fn(() => ({ lean() { return this; }, exec: async () => ({ ...quote }) })),
      updateOne: jest.fn((_filter, update) => ({ exec: async () => {
        if (quote.sentAt) return { modifiedCount: 0 };
        Object.assign(quote, update.$set);
        return { modifiedCount: 1 };
      } })),
    };
    service.findOne = jest.fn().mockResolvedValue({ _id: { toString: () => 'lead-1' }, ownerId: sales.id, instagramUrl: 'https://instagram.com/acct' });
    service.actorIdentityIds = jest.fn().mockResolvedValue([sales.id]);
    service.now = () => new Date('2026-12-17T10:00:00Z');
    service.logMessage = jest.fn().mockResolvedValue({});
    await Promise.all([service.markQuoteSent('lead-1', quote._id, sales), service.markQuoteSent('lead-1', quote._id, sales)]);
    expect(service.logMessage).toHaveBeenCalledTimes(1);
  });

  it('stores optional quote message content and validated template on the outbound log row', async () => {
    const service = Object.create(LeadsService.prototype) as any;
    const quote = { _id: '507f1f77bcf86cd799439011', leadId: 'lead-1', createdBy: sales.id, quoteNumber: 'BG-2' };
    service.quoteModel = { findById: jest.fn(() => query(quote)), updateOne: jest.fn(() => query({ modifiedCount: 1 })) };
    service.templateModel = { exists: jest.fn().mockResolvedValue(true) };
    service.findOne = jest.fn().mockResolvedValue({ _id: { toString: () => 'lead-1' }, ownerId: sales.id, instagramUrl: 'https://instagram.com/acct' });
    service.actorIdentityIds = jest.fn().mockResolvedValue([sales.id]);
    service.now = () => new Date('2026-12-17T10:00:00Z');
    service.logMessage = jest.fn().mockResolvedValue({});
    await service.markQuoteSent('lead-1', quote._id, sales, { body: 'Hello', templateId: '507f1f77bcf86cd799439012' });
    expect(service.logMessage).toHaveBeenCalledWith('lead-1', expect.objectContaining({ body: 'Đã gửi báo giá BG-2: Hello', templateId: '507f1f77bcf86cd799439012' }), sales);
  });
});
