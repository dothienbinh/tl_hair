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
      { _id: '1', instagramUrl: 'https://instagram.com/a', phone: '1', status: 'new' },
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
    expect(result.leads.map((row: any) => row.recommendedChannel)).toEqual(['instagram', 'whatsapp', 'phone', 'email', 'website']);
    expect(result.leads[1].previouslyContacted).toBe(true);
    expect(result.leads[0].previouslyContacted).toBe(false);
  });

  it('keeps the API country string and adds normalized countryInfo on lead presentation', () => {
    const service = Object.create(LeadsService.prototype) as any;
    const lead = service.present({ country: 'Mexico', countryCode: undefined, businessName: 'Salon' }, sales);
    expect(lead.country).toBe('Mexico');
    expect(lead.countryInfo).toEqual({ code: 'MX', name: 'Mexico' });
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
    service.quoteModel = { findById: jest.fn(() => query(quote)), updateOne: jest.fn(() => query(undefined)) };
    service.findOne = jest.fn().mockResolvedValue({ _id: { toString: () => 'lead-1' }, instagramUrl: 'https://instagram.com/acct' });
    service.actorIdentityIds = jest.fn().mockResolvedValue([sales.id]);
    service.now = () => new Date('2026-12-17T10:00:00Z');
    service.logMessage = jest.fn().mockResolvedValue({ firstContact: true });
    await service.markQuoteSent('lead-1', quote._id, sales);
    expect(service.logMessage).toHaveBeenCalledWith('lead-1', expect.objectContaining({ direction: 'outbound', channel: 'instagram', body: 'Đã gửi báo giá BG-20261217-0003' }), sales);
    expect(service.quoteModel.updateOne).toHaveBeenCalledWith({ _id: quote._id }, { $set: { sentAt: new Date('2026-12-17T10:00:00Z'), sentBy: sales.id } });
  });
});
