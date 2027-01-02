import { ForbiddenException, BadRequestException, ConflictException, HttpException } from '@nestjs/common';
import { LeadsService } from './leads.service';
import { LeadsController, SalesApiController } from './leads.controller';
import { validate } from 'class-validator';
import { UpdateLeadStatusDto } from './dto/update-lead-status.dto';

const actor = { kind: 'user', id: 'sales-a', role: 'sales_lead', scopes: [], label: 'Sales A' } as const;
const admin = { ...actor, id: 'admin-1', role: 'admin' as const, label: 'Admin' };

function createService(lead: Record<string, any>) {
  const service = Object.create(LeadsService.prototype) as LeadsService;
  Object.assign(service, {
    expireHolds: jest.fn().mockResolvedValue(undefined),
    currentQueue: jest.fn(async () => ({ leads: [lead] })),
    findOne: jest.fn().mockResolvedValue(lead),
    rememberStatus: jest.fn().mockResolvedValue(undefined),
    firstContactUsage: jest.fn().mockResolvedValue({ channel: 'instagram', limit: 20, used: 0, remaining: 20, date: '2026-12-02' }),
    settingNumber: jest.fn(async (_key: string, fallback: number) => fallback),
    leadModel: {
      updateOne: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(undefined) })),
      updateMany: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(undefined) })),
    },
    messageModel: {
      countDocuments: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(0) })),
      create: jest.fn(async (message) => ({ toObject: () => message })),
      findOne: jest.fn(() => ({ sort() { return this; }, lean() { return this; }, exec: jest.fn().mockResolvedValue(undefined) })),
    },
    templateModel: { updateOne: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(undefined) })) },
    settingsModel: { findOne: jest.fn(() => ({ lean() { return this; }, exec: jest.fn().mockResolvedValue({ value: { items: [] } }) })) },
    duplicateLinkModel: {
      find: jest.fn(() => ({ lean() { return this; }, exec: jest.fn().mockResolvedValue([]) })),
      deleteMany: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(undefined) })),
      updateOne: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(undefined) })),
    },
    leadContactModel: {
      create: jest.fn().mockResolvedValue(undefined),
      find: jest.fn(() => ({ select() { return this; }, sort() { return this; }, lean() { return this; }, exec: jest.fn().mockResolvedValue([]) })),
    },
    audit: { record: jest.fn().mockResolvedValue(undefined) },
  });
  return service as any;
}

describe('sales lead workflow', () => {
  it('treats skipped to skipped as a no-op and preserves skip metadata', async () => {
    const skippedAt = new Date('2026-12-01T08:00:00.000Z');
    const lead: any = {
      _id: { toString: () => 'lead-already-skipped' },
      status: 'skipped',
      ownerId: admin.id,
      skipReason: 'Khác',
      skipReasonNote: 'Không có tài khoản liên hệ',
      skippedBy: 'sales-a',
      skippedByLabel: 'Sales A',
      skippedAt,
      skipQuotaAt: skippedAt,
      skipQuotaBy: 'sales-a',
      skipAccessBy: 'sales-a',
      save: jest.fn().mockResolvedValue(undefined),
    };
    const service = createService(lead);
    service.present = jest.fn(() => ({ ...lead }));

    const result = await service.updateStatus('lead-already-skipped', { status: 'skipped' }, admin);

    expect(result).toMatchObject({
      status: 'skipped', skipReason: 'Khác', skipReasonNote: 'Không có tài khoản liên hệ',
      skippedBy: 'sales-a', skippedByLabel: 'Sales A', skippedAt,
      skipQuotaAt: skippedAt, skipQuotaBy: 'sales-a', skipAccessBy: 'sales-a',
    });
    expect(lead.save).not.toHaveBeenCalled();
    expect(service.rememberStatus).not.toHaveBeenCalled();
  });

  it('rejects outbound notes on lost leads and warns while preserving lost inbound notes', async () => {
    const lead = { _id: { toString: () => 'lead-lost' }, status: 'lost', ownerId: actor.id, save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    await expect(service.logMessage('lead-lost', { direction: 'outbound', channel: 'instagram', text: 'Tiếp tục' }, actor))
      .rejects.toBeInstanceOf(ConflictException);
    expect(service.messageModel.create).not.toHaveBeenCalled();
    const inbound = await service.logMessage('lead-lost', { direction: 'inbound', channel: 'whatsapp', text: 'Khách nhắn' }, actor);
    expect(inbound.warning).toBe('Khách đã Không thành. Báo Admin mở lại nếu muốn tiếp tục chăm sóc.');
    expect(inbound.message.body).toBe('Khách nhắn');
  });

  it('rejects blank message bodies when there is no media', async () => {
    const service = createService({ _id: { toString: () => 'lead-blank' }, status: 'contacted', ownerId: actor.id });
    for (const text of ['', '   ']) {
      await expect(service.logMessage('lead-blank', { direction: 'outbound', channel: 'instagram', text }, actor))
        .rejects.toMatchObject({ status: 400, response: { message: 'Nội dung tin nhắn không được để trống' } });
    }
    expect(service.messageModel.create).not.toHaveBeenCalled();
  });

  it('uses the linked user identity and label for key logged inbound ownership', async () => {
    const lead: any = { _id: { toString: () => 'lead-key-identity' }, status: 'new', save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    const keyActor = { kind: 'bot', id: 'key-1', linkedUserId: 'sales-a', linkedUserLabel: 'Sales A', role: 'sales_lead', scopes: ['outreach:write'], label: 'Bot sales' } as const;
    const result = await service.logMessage('lead-key-identity', { direction: 'inbound', channel: 'whatsapp', text: 'Xin chào' }, keyActor as any);
    expect(lead.ownerId).toBe('sales-a');
    expect(lead.ownerLabel).toBe('Sales A');
    expect(result.message.actorLabel).toBe('Sales A');
  });

  it('lets an admin log inbound on an owned lead and never copies a prior template id', async () => {
    const lead: any = { _id: { toString: () => 'lead-owned' }, status: 'contacted', ownerId: 'sales-b', save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    const result = await service.logMessage('lead-owned', { direction: 'inbound', channel: 'whatsapp', text: 'Khách phản hồi' }, admin);
    expect(result.message).not.toHaveProperty('templateId');
    expect(service.messageModel.findOne).not.toHaveBeenCalled();
  });

  it('allows owned-lead notes while keeping notes blocked for another sales owner', async () => {
    const owned = createService({ _id: { toString: () => 'lead-note-owned' }, status: 'lost', ownerId: actor.id, save: jest.fn().mockResolvedValue(undefined) });
    await expect(owned.logMessage('lead-note-owned', { direction: 'note', channel: 'other', text: 'Ghi chú nội bộ' }, actor)).resolves.toMatchObject({ message: { direction: 'note', body: 'Ghi chú nội bộ' } });
    const other = createService({ _id: { toString: () => 'lead-note-other' }, status: 'contacted', ownerId: 'sales-b' });
    await expect(other.logMessage('lead-note-other', { direction: 'note', channel: 'other', text: 'Không được ghi' }, actor)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('stores backfilled occurrence time separately from server log time and key identity', async () => {
    const now = new Date('2026-12-17T10:00:00.000Z');
    jest.useFakeTimers().setSystemTime(now);
    try {
      const lead: any = { _id: { toString: () => 'lead-backfill' }, createdAt: new Date('2026-12-01T00:00:00Z'), status: 'new', ownerId: 'sales-a', save: jest.fn().mockResolvedValue(undefined) };
      const service = createService(lead);
      const keyActor = { kind: 'bot', id: 'key-1', keyId: 'key-1', linkedUserId: 'sales-a', linkedUserLabel: 'Sales A', role: 'sales_lead', scopes: ['outreach:write'], label: 'Bot sales' } as any;
      const result = await service.logMessage('lead-backfill', { direction: 'outbound', channel: 'instagram', text: 'Đã nhắn', occurredAt: '2026-12-16T09:00:00.000Z' }, keyActor);
      expect(result.message).toMatchObject({ occurredAt: new Date('2026-12-16T09:00:00.000Z'), loggedAt: now, loggedBy: 'sales-a', loggedByKeyId: 'key-1' });
      expect(lead.contacted_at).toEqual(new Date('2026-12-16T09:00:00.000Z'));
    } finally {
      jest.useRealTimers();
    }
  });

  it('rejects future and too-old occurrence times with Vietnamese 400 errors', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-17T10:00:00.000Z'));
    try {
      const lead = { _id: { toString: () => 'lead-bad-time' }, createdAt: new Date('2026-01-01T00:00:00Z'), status: 'contacted', ownerId: actor.id };
      const service = createService(lead);
      await expect(service.logMessage('lead-bad-time', { direction: 'outbound', channel: 'instagram', text: 'x', occurredAt: '2026-12-17T10:03:00.000Z' }, actor))
        .rejects.toMatchObject({ status: 400, response: { message: 'Thời điểm tin nhắn không được ở tương lai' } });
      await expect(service.logMessage('lead-bad-time', { direction: 'outbound', channel: 'instagram', text: 'x', occurredAt: '2025-12-31T23:59:59.000Z' }, actor))
        .rejects.toMatchObject({ status: 400 });
    } finally {
      jest.useRealTimers();
    }
  });

  it('rejects zero or negative order unit prices with the accepted Vietnamese message', async () => {
    const lead = { _id: { toString: () => 'lead-order-price' }, status: 'contacted', ownerId: admin.id };
    const service = createService(lead);
    service.commercialModel = { create: jest.fn() };
    for (const unitPrice of [0, -1]) {
      await expect(service.addCommercial('lead-order-price', 'order', { currency: 'USD', lines: [{ product: 'Hair', quantity: 1, unitPrice }] } as any, admin))
        .rejects.toMatchObject({ status: 400, response: { message: 'Đơn giá phải lớn hơn 0' } });
    }
    expect(service.commercialModel.create).not.toHaveBeenCalled();
  });

  it('soft cancels an order, audits it, and recomputes value without cancelled rows', async () => {
    const lead: any = { _id: { toString: () => 'lead-order-cancel' }, orderValue: 50, save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    const cancelled = { _id: 'order-1', total: 50, status: 'cancelled', cancelled: true };
    service.commercialModel = {
      findOneAndUpdate: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(cancelled) })),
      find: jest.fn(() => ({ lean: () => ({ exec: jest.fn().mockResolvedValue([{ total: 10, currency: 'USD' }]) }) })),
    };
    const result = await service.cancelOrder('lead-order-cancel', 'order-1', 'Ghi nhầm', admin);
    expect(result.status).toBe('cancelled');
    expect(lead.orderValue).toBe(10);
    expect(service.audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'order.cancel', metadata: { leadId: 'lead-order-cancel', reason: 'Ghi nhầm' } }));
  });

  it('includes pricing quotes on the lead quote endpoint and filters them by saved owner', async () => {
    const lead = { _id: { toString: () => 'lead-quote' }, ownerId: actor.id };
    const service = createService(lead);
    service.commercialModel = { find: jest.fn(() => ({ sort: () => ({ lean: () => ({ exec: jest.fn().mockResolvedValue([]) }) }) })) };
    service.findLegacyQuoteOrder = jest.fn().mockResolvedValue(null);
    const pricingQuote = { _id: 'quote-1', quoteNumber: 'BG-20261217-0003', leadId: 'lead-quote', createdBy: actor.id, validUntil: new Date('2026-12-24'), createdAt: new Date('2026-12-17'), orderId: 'order-1', snapshot: { result: { goodsAfterDiscount: 1296 }, request: { items: [{ productName: 'Weft 20" DD', quantity: 2, unitPrice: 648 }] } } };
    let pricingFilter: any;
    service.quoteModel = { find: jest.fn((filter) => { pricingFilter = filter; return { sort: () => ({ lean: () => ({ exec: jest.fn().mockResolvedValue([pricingQuote]) }) }) }; }) };
    const rows = await service.listCommercial('lead-quote', 'quote', actor);
    expect(pricingFilter).toEqual({ leadId: 'lead-quote', createdBy: { $in: [actor.id] } });
    expect(rows).toEqual([expect.objectContaining({ quoteNumber: 'BG-20261217-0003', total: 1296, validUntil: pricingQuote.validUntil, orderCreated: false, orderId: null })]);
  });

  it('lists a quote as unordered when every matching order is cancelled', async () => {
    const service = createService({ _id: { toString: () => 'lead-cancelled-quote' }, ownerId: actor.id });
    service.commercialModel = { find: jest.fn(() => ({ sort: () => ({ lean: () => ({ exec: jest.fn().mockResolvedValue([]) }) }) })) };
    const pricingQuote = { _id: 'quote-cancelled', quoteNumber: 'BG-20261217-0004', leadId: 'lead-cancelled-quote', createdBy: actor.id, orderId: 'cancelled-order', orderState: 'created', snapshot: { result: {}, request: { items: [] } } };
    service.quoteModel = { find: jest.fn(() => ({ sort: () => ({ lean: () => ({ exec: jest.fn().mockResolvedValue([pricingQuote]) }) }) })) };
    service.findLegacyQuoteOrder = jest.fn().mockResolvedValue(null);
    const rows = await service.listCommercial('lead-cancelled-quote', 'quote', actor);
    expect(rows[0]).toEqual(expect.objectContaining({ orderCreated: false, orderId: null }));
  });

  it('marks a legacy pricing quote ordered when an old-format order exists', async () => {
    const lead = { _id: { toString: () => 'lead-legacy-quote' }, ownerId: actor.id };
    const service = createService(lead);
    service.commercialModel = { find: jest.fn(() => ({ sort: () => ({ lean: () => ({ exec: jest.fn().mockResolvedValue([]) }) }) })) };
    const pricingQuote = { _id: 'quote-legacy', quoteNumber: 'BG-20261217-0001', leadId: 'lead-legacy-quote', createdBy: actor.id, createdAt: new Date(), orderId: 'cancelled-order', orderState: 'created', snapshot: { result: {}, request: { items: [] } } };
    service.quoteModel = { find: jest.fn(() => ({ sort: () => ({ lean: () => ({ exec: jest.fn().mockResolvedValue([pricingQuote]) }) }) })) };
    service.findLegacyQuoteOrder = jest.fn().mockResolvedValue({ _id: 'old-order-1' });
    const rows = await service.listCommercial('lead-legacy-quote', 'quote', actor);
    expect(service.findLegacyQuoteOrder).toHaveBeenCalledWith('lead-legacy-quote', 'BG-20261217-0001', 'quote-legacy', 'cancelled-order');
    expect(rows[0]).toEqual(expect.objectContaining({ orderCreated: true, orderId: 'old-order-1' }));
  });

  it('matches only active orders linked to the quote by id or note prefix', async () => {
    const service = createService({});
    let filter: any;
    let sort: any;
    service.commercialModel = {
      findOne: jest.fn((query) => {
        filter = query;
        return { sort: (value) => { sort = value; return { lean: () => ({ exec: jest.fn().mockResolvedValue({ _id: 'order-old' }) }) }; } };
      }),
    };
    await expect(service.findLegacyQuoteOrder('lead-1', 'BG-20261217-0001', '507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012')).resolves.toEqual({ _id: 'order-old' });
    expect(filter).toMatchObject({ leadId: 'lead-1', kind: 'order', cancelled: { $ne: true }, status: { $ne: 'cancelled' } });
    expect(filter.$or[0]._id.$in).toEqual(['507f1f77bcf86cd799439012', expect.anything()]);
    expect(filter.$or[1].quoteId.$in).toEqual(['507f1f77bcf86cd799439011', expect.anything()]);
    expect(filter.$or[2].note.$regex).toBe('^Từ báo giá BG-20261217-0001(?![\\w-])');
    expect(sort).toEqual({ createdAt: 1, _id: 1 });
  });

  it('resolves the stored Bot sales label for a linked key in status history', async () => {
    const service = createService({ _id: { toString: () => 'lead-status-key' }, ownerId: actor.id });
    service.statusModel = {
      find: jest.fn(() => ({
        sort: () => ({
          lean: () => ({
            exec: jest.fn().mockResolvedValue([
              { leadId: 'lead-status-key', from: 'new', to: 'contacted', actorType: 'sales_bot', actorId: 'key-1', actorLabel: 'Bot sales', at: new Date() },
            ]),
          }),
        }),
      })),
    };
    service.apiKeyModel = { findById: jest.fn(() => ({ select: () => ({ lean: () => ({ exec: jest.fn().mockResolvedValue({ linkedUserId: 'user-1' }) }) }) })) };
    service.userModel = { findById: jest.fn(() => ({ select: () => ({ lean: () => ({ exec: jest.fn().mockResolvedValue({ name: 'Alice Sales' }) }) }) })) };
    const history = await service.statusHistory('lead-status-key', admin);
    expect(history[0].actorLabel).toBe('Alice Sales');
  });
  it('ingests normalized Facebook page paths and scores them', async () => {
    const service = createService({});
    const created: any = { _id: { toString: () => 'lead-facebook' }, businessName: 'Salon' };
    service.leadModel.create = jest.fn().mockResolvedValue(created);
    service.findMatches = jest.fn().mockResolvedValue([]);
    service.getDuplicateRules = jest.fn().mockResolvedValue({ enabled: { name: true, phone: true, instagram: true, placeId: true, domain: true }, minimumMatches: 2 });
    service.scorePotential = jest.fn().mockResolvedValue(5);
    await service.ingest({ businessName: 'Salon', facebook: 'https://www.facebook.com/MySalonPage/' }, admin);
    expect(service.scorePotential).toHaveBeenCalledWith(expect.objectContaining({ facebook: 'mysalonpage' }));
    expect(service.leadModel.create).toHaveBeenCalledWith(expect.objectContaining({ facebook: 'mysalonpage', facebookPath: 'mysalonpage' }));
  });

  it('ingests an Instagram URL in website as Instagram while retaining the raw website value', async () => {
    const service = createService({});
    service.leadModel.create = jest.fn().mockResolvedValue({ _id: { toString: () => 'lead-ig-website' }, businessName: 'Salon' });
    service.findMatches = jest.fn().mockResolvedValue([]);
    service.getDuplicateRules = jest.fn().mockResolvedValue({ enabled: { name: true, phone: true, instagram: true, placeId: true, domain: true }, minimumMatches: 2 });
    service.scorePotential = jest.fn().mockResolvedValue(25);
    const website = 'https://www.instagram.com/Salon.Name/';
    await service.ingest({ businessName: 'Salon', website }, admin);
    expect(service.scorePotential).toHaveBeenCalledWith(expect.objectContaining({ instagram: 'salon.name', website: undefined }));
    expect(service.leadModel.create).toHaveBeenCalledWith(expect.objectContaining({ website, instagramUrl: 'https://www.instagram.com/salon.name/' }));
  });

  it('stores an unparseable enrichment phone and reports a review warning', async () => {
    const lead = { _id: { toString: () => 'lead-phone' }, businessName: 'Salon', status: 'new', country: 'United States' };
    const service = createService(lead);
    service.getDuplicateRules = jest.fn().mockResolvedValue({ enabled: { name: true, phone: true, instagram: true, placeId: true, domain: true }, minimumMatches: 2 });
    service.findMatches = jest.fn().mockResolvedValue([]);
    service.leadModel.updateOne = jest.fn(() => ({ exec: jest.fn().mockResolvedValue(undefined) }));
    service.duplicateLinkModel.deleteMany = jest.fn(() => ({ exec: jest.fn().mockResolvedValue(undefined) }));
    service.getDuplicateRules = jest.fn().mockResolvedValue({ enabled: { name: true, phone: true, instagram: true, placeId: true, domain: true }, minimumMatches: 2 });
    service.findMatches = jest.fn().mockResolvedValue([]);
    service.scorePotential = jest.fn().mockResolvedValue(0);
    service.view = jest.fn().mockResolvedValue({ _id: 'lead-phone', phone: 'not a number', phoneNeedsReview: true });

    const result = await service.enrich('lead-phone', { phone: 'not a number' }, admin);

    expect(result.warnings).toEqual(['SĐT cần kiểm tra']);
    expect(service.leadModel.updateOne).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      $set: expect.objectContaining({ phone: 'not a number', phoneNeedsReview: true }),
    }));
    expect(service.leadModel.updateOne).toHaveBeenCalledTimes(2);
  });

  it('enrich classifies a website Instagram URL into Instagram without website points', async () => {
    const lead = { _id: { toString: () => 'lead-enrich-social' }, businessName: 'Salon', status: 'new', score: 0, potentialScore: 0 };
    const service = createService(lead);
    service.getDuplicateRules = jest.fn().mockResolvedValue({ enabled: { name: true, phone: true, instagram: true, placeId: true, domain: true }, minimumMatches: 2 });
    service.findMatches = jest.fn().mockResolvedValue([]);
    service.scorePotential = jest.fn().mockImplementation(async (input: any) => (input.instagram ? 25 : 0) + (input.website ? 15 : 0));
    service.view = jest.fn().mockResolvedValue({ _id: 'lead-enrich-social' });
    await service.enrich('lead-enrich-social', { website: 'https://instagram.com/enriched.salon' }, admin);
    expect(service.scorePotential).toHaveBeenCalledWith(expect.objectContaining({ instagram: 'enriched.salon', website: undefined }));
    expect(service.leadModel.updateOne).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      $set: expect.objectContaining({ website: 'https://instagram.com/enriched.salon', instagramHandle: 'enriched.salon' }),
      $unset: expect.objectContaining({ websiteDomain: 1 }),
    }));
  });

  it('keeps a differing existing phone and stores the valid incoming value as a secondary contact', async () => {
    const lead = { _id: { toString: () => 'lead-phone' }, businessName: 'Salon', status: 'new', country: 'United States', phone: 'bad', phoneNeedsReview: true };
    const service = createService(lead);
    service.leadModel.updateOne = jest.fn(() => ({ exec: jest.fn().mockResolvedValue(undefined) }));
    service.duplicateLinkModel.deleteMany = jest.fn(() => ({ exec: jest.fn().mockResolvedValue(undefined) }));
    service.getDuplicateRules = jest.fn().mockResolvedValue({ enabled: { name: true, phone: true, instagram: true, placeId: true, domain: true }, minimumMatches: 2 });
    service.findMatches = jest.fn().mockResolvedValue([]);
    service.scorePotential = jest.fn().mockResolvedValue(30);
    service.view = jest.fn().mockResolvedValue({ _id: 'lead-phone', phone: '(559) 431-7394', phoneNeedsReview: false });

    const result = await service.enrich('lead-phone', { phone: '(559) 431-7394' }, admin);

    expect(result.warnings).toEqual(['SĐT cần kiểm tra']);
    expect(result.conflicts).toEqual([expect.objectContaining({ field: 'phone', existing: 'bad', incoming: '(559) 431-7394' })]);
    expect(service.leadContactModel.create).toHaveBeenCalledWith(expect.objectContaining({ kind: 'phone', value: '(559) 431-7394' }));
    expect(service.leadModel.updateOne).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $unset: expect.objectContaining({ phoneE164: 1 }) }));
  });

  it('classifies a Facebook URL sent in instagram as a Facebook conflict', async () => {
    const lead = { _id: { toString: () => 'lead-facebook-conflict' }, businessName: 'Salon', status: 'new', facebookPath: 'old.page', facebook: 'old.page' };
    const service = createService(lead);
    service.getDuplicateRules = jest.fn().mockResolvedValue({ enabled: { name: true, phone: true, instagram: true, placeId: true, domain: true }, minimumMatches: 2 });
    service.findMatches = jest.fn().mockResolvedValue([]);
    service.scorePotential = jest.fn().mockResolvedValue(5);
    service.view = jest.fn().mockResolvedValue({ _id: 'lead-facebook-conflict', facebookPath: 'old.page' });
    const result = await service.enrich('lead-facebook-conflict', { instagram: 'https://facebook.com/new.page/' }, admin);
    expect(result.conflicts).toEqual([expect.objectContaining({ field: 'facebook', existing: 'old.page', incoming: 'https://facebook.com/new.page/' })]);
    expect(service.leadContactModel.create).toHaveBeenCalledWith(expect.objectContaining({ kind: 'facebook', value: 'https://facebook.com/new.page/' }));
  });

  it('keeps invalid WhatsApp raw and adds the phone review flag', async () => {
    const lead = { _id: { toString: () => 'lead-invalid-whatsapp' }, businessName: 'Salon', status: 'new' };
    const service = createService(lead);
    service.getDuplicateRules = jest.fn().mockResolvedValue({ enabled: { name: true, phone: true, instagram: true, placeId: true, domain: true }, minimumMatches: 2 });
    service.findMatches = jest.fn().mockResolvedValue([]);
    service.scorePotential = jest.fn().mockResolvedValue(0);
    service.view = jest.fn().mockResolvedValue({ _id: 'lead-invalid-whatsapp', whatsapp: 'not-a-number', phoneNeedsReview: true });
    const result = await service.enrich('lead-invalid-whatsapp', { whatsapp: 'not-a-number' }, admin);
    expect(result.warnings).toEqual(['SĐT cần kiểm tra']);
    expect(service.leadModel.updateOne).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: expect.objectContaining({ whatsapp: 'not-a-number', phoneNeedsReview: true }) }));
  });

  it('resolves by placeId and forwards the contact payload through the same enrichment service', async () => {
    const service = createService({ _id: { toString: () => 'lead-place' } });
    service.findByPlaceId = jest.fn().mockResolvedValue({ _id: { toString: () => 'lead-place' } });
    service.enrich = jest.fn().mockResolvedValue({ conflicts: [] });
    const body = { email: 'fixture@example.test' };
    await expect(service.enrichByPlaceId('ChIJfixture', body, admin)).resolves.toEqual({ conflicts: [] });
    expect(service.findByPlaceId).toHaveBeenCalledWith('ChIJfixture');
    expect(service.enrich).toHaveBeenCalledWith('lead-place', body, admin);
  });

  it('lets Sales claim an unowned new lead and creates a 24-hour hold', async () => {
    const now = new Date('2026-12-02T02:00:00.000Z');
    const lead: Record<string, any> = { _id: { toString: () => 'lead-1' }, status: 'new', save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    (service as any).now = jest.fn(() => now);

    const result = await service.claimLead('lead-1', actor);

    expect(result.holdBy).toBe(actor.id);
    expect(lead.holdBy).toBe(actor.id);
    expect(lead.holdUntil).toEqual(new Date('2026-12-03T02:00:00.000Z'));
    expect(lead.holdClaimedAt).toBe(now);
    expect(lead.save).toHaveBeenCalledTimes(1);
  });

  it('lets Sales claim a lead after another Sales holder expires', async () => {
    const now = new Date('2026-12-02T02:00:00.000Z');
    const lead: Record<string, any> = {
      _id: { toString: () => 'lead-1' }, status: 'new', holdBy: 'sales-b',
      holdUntil: new Date(now.getTime() - 1), save: jest.fn().mockResolvedValue(undefined),
    };
    const service = createService(lead);
    (service as any).now = jest.fn(() => now);
    (service as any).expireHolds.mockImplementation(async (expiredAt: Date) => {
      if (lead.holdUntil <= expiredAt) {
        lead.holdBy = undefined;
        lead.holdUntil = undefined;
        lead.holdClaimedAt = undefined;
      }
    });

    await service.claimLead('lead-1', actor);

    expect((service as any).expireHolds).toHaveBeenCalledWith(now);
    expect(lead.holdBy).toBe(actor.id);
    expect(lead.holdUntil).toEqual(new Date(now.getTime() + 24 * 60 * 60 * 1000));
  });

  it('rejects claiming a lead held by another Sales user', async () => {
    const service = createService({ _id: { toString: () => 'lead-1' }, status: 'new', holdBy: 'sales-b' });
    await expect(service.claimLead('lead-1', actor)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('returns 409 when a claim is outside the current queue', async () => {
    const service = createService({ _id: { toString: () => 'lead-outside' }, status: 'new' });
    service.currentQueue.mockResolvedValue({ leads: [] });
    const error = await service.claimLead('lead-outside', actor).catch((caught) => caught);
    expect(error.getStatus()).toBe(409);
    expect(error.getResponse()).toMatchObject({ message: 'Khách này không nằm trong hàng đợi hiện tại' });
  });

  it('records inbound ownership without consuming first-contact quota', async () => {
    const lead: Record<string, any> = { _id: { toString: () => 'lead-inbound' }, status: 'new', save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    await service.logMessage('lead-inbound', { direction: 'inbound', channel: 'instagram', text: 'Khách hỏi giá' }, actor);
    expect(lead.ownerId).toBe(actor.id);
    expect(lead.status).toBe('replied');
    expect(lead.contacted_by).toBe(actor.id);
    expect(lead.contacted_at).toBeInstanceOf(Date);
    expect(lead.status_changed_at).toEqual(lead.contacted_at);
    expect(service.firstContactUsage).not.toHaveBeenCalled();
  });

  it('normalizes and immediately rescores an Admin contact edit into both score fields', async () => {
    const lead: Record<string, any> = {
      _id: { toString: () => 'lead-contact', }, businessName: 'Salon', country: 'United States', score: 3, potentialScore: 3,
      save: jest.fn().mockResolvedValue(undefined), toObject() { return { ...this }; },
    };
    const service = createService(lead);
    service.getDuplicateRules = jest.fn().mockResolvedValue({ enabled: { name: true, phone: true, instagram: true, placeId: true, domain: true }, minimumMatches: 2 });
    service.findMatches = jest.fn().mockResolvedValue([]);
    service.scorePotential = jest.fn().mockResolvedValue(50);
    service.presentWithDuplicates = jest.fn().mockResolvedValue(lead);
    await service.updateContactDetails('lead-contact', { phone: '(559) 431-7394', instagramUrl: '@salonname', website: 'https://www.example.com/about' }, admin);
    expect(lead.phoneE164).toBe('+15594317394');
    expect(lead.instagramHandle).toBe('salonname');
    expect(lead.websiteDomain).toBe('example.com');
    expect(lead.score).toBe(50);
    expect(lead.potentialScore).toBe(50);
  });

  it('classifies website social links in Admin contact edits without replacing an existing handle', async () => {
    const lead: Record<string, any> = {
      _id: { toString: () => 'lead-contact-social' }, businessName: 'Salon', instagramHandle: 'existing.handle',
      score: 25, potentialScore: 25, save: jest.fn().mockResolvedValue(undefined), toObject() { return { ...this }; },
    };
    const service = createService(lead);
    service.getDuplicateRules = jest.fn().mockResolvedValue({ enabled: { name: true, phone: true, instagram: true, placeId: true, domain: true }, minimumMatches: 2 });
    service.findMatches = jest.fn().mockResolvedValue([]);
    service.scorePotential = jest.fn().mockImplementation(async (input: any) => input.instagram ? 25 : 0);
    service.presentWithDuplicates = jest.fn().mockResolvedValue(lead);
    await service.updateContactDetails('lead-contact-social', { website: 'https://instagram.com/different.handle' }, admin);
    expect(lead.instagramHandle).toBe('existing.handle');
    expect(lead.websiteDomain).toBeUndefined();
    expect(lead.score).toBe(25);
    expect(service.leadContactModel.create).toHaveBeenCalledWith(expect.objectContaining({ kind: 'ig', value: 'different.handle' }));
  });

  it('fillBlanks recomputes and writes both score fields when contact data is added', async () => {
    const lead = { _id: { toString: () => 'lead-fill' }, status: 'new', businessName: 'Salon', country: 'United States', score: 0, potentialScore: 0 };
    const service = createService(lead);
    service.findMatches = jest.fn().mockResolvedValue([]);
    service.scorePotential = jest.fn().mockResolvedValue(25);
    await service.fillBlanks('lead-fill', { businessName: 'Salon', instagram: '@salonname' });
    expect(service.leadModel.updateOne).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: expect.objectContaining({ score: 25, potentialScore: 25 }) }));
  });

  it('fillBlanks classifies a website Instagram URL into the Instagram scoring channel', async () => {
    const lead = { _id: { toString: () => 'lead-fill-social' }, status: 'new', businessName: 'Salon', score: 0, potentialScore: 0 };
    const service = createService(lead);
    service.findMatches = jest.fn().mockResolvedValue([]);
    service.scorePotential = jest.fn().mockImplementation(async (input: any) => (input.instagram ? 25 : 0) + (input.website ? 15 : 0));
    await service.fillBlanks('lead-fill-social', { businessName: 'Salon', website: 'https://instagram.com/salon.handle' } as any);
    expect(service.scorePotential).toHaveBeenCalledWith(expect.objectContaining({ instagram: 'salon.handle', website: undefined }));
    expect(service.leadModel.updateOne).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: expect.objectContaining({ score: 25, potentialScore: 25 }) }));
  });

  it('legacy scoreNewLeads writes potentialScore alongside score', async () => {
    const lead: any = { _id: { toString: () => 'lead-score' }, score: 0, potentialScore: 0, toObject: () => ({}), save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    service.leadModel.find = jest.fn(() => ({ limit() { return this; }, exec: async () => [lead] }));
    service.ai = { qualifyLead: jest.fn().mockResolvedValue({ score: 44 }) } as any;
    await service.scoreNewLeads();
    expect(lead.score).toBe(44);
    expect(lead.potentialScore).toBe(44);
  });

  it('rejects claiming a do-not-contact lead', async () => {
    const service = createService({ _id: { toString: () => 'lead-1' }, status: 'new', doNotContact: true });
    await expect(service.claimLead('lead-1', actor)).rejects.toMatchObject({ status: 403, response: { message: 'Khách đã được đánh dấu Không liên hệ' } });
  });

  it('blocks a claim at the daily limit on the Vietnam midnight boundary', async () => {
    const lead = { _id: { toString: () => 'lead-1' }, status: 'new' };
    const service = createService(lead);
    const now = new Date('2026-12-01T17:00:00.000Z'); // 00:00 in Vietnam on 02/12.
    (service as any).now = jest.fn(() => now);
    service.firstContactUsage.mockResolvedValue({ channel: 'instagram', limit: 20, used: 20, remaining: 0, date: '2026-12-02' });

    const error = await service.claimLead('lead-1', actor).catch((caught) => caught);
    expect(error.getStatus()).toBe(403);
    expect(error.getResponse()).toMatchObject({ message: 'Đã đạt 20/20 hôm nay' });
    expect((service as any).firstContactUsage).toHaveBeenCalledWith('instagram', now, actor.id, 'lead-1');
  });

  it('makes a repeated claim by its current holder idempotent', async () => {
    const now = new Date('2026-12-02T02:00:00.000Z');
    const lead = {
      _id: { toString: () => 'lead-1' }, status: 'new', holdBy: actor.id,
      holdUntil: new Date(now.getTime() + 60_000), save: jest.fn().mockResolvedValue(undefined),
    };
    const service = createService(lead);
    (service as any).now = jest.fn(() => now);
    service.firstContactUsage.mockResolvedValue({ channel: 'instagram', limit: 20, used: 20, remaining: 0, date: '2026-12-02' });

    await service.claimLead('lead-1', actor);

    expect((service as any).firstContactUsage).not.toHaveBeenCalled();
    expect(lead.save).not.toHaveBeenCalled();
  });

  it('rejects messages from another sales user while a lead is held', async () => {
    const service = createService({ _id: { toString: () => 'lead-1' }, status: 'new', holdBy: 'sales-a' });
    await expect(service.logMessage('lead-1', { direction: 'outbound', channel: 'instagram', text: 'Xin chào' }, { ...actor, id: 'sales-b' }))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it('blocks outbound messages for a do-not-contact lead', async () => {
    const service = createService({ _id: { toString: () => 'lead-1' }, status: 'new', doNotContact: true });
    for (const direction of ['outbound', 'inbound'] as const) {
      await expect(service.logMessage('lead-1', { direction, channel: 'instagram', text: 'Xin chào' }, actor))
        .rejects.toMatchObject({ status: 403, response: { message: 'Khách đã được đánh dấu Không liên hệ' } });
    }
    await expect(SalesApiController.prototype.conversations.call({ leads: service } as any, 'lead-1', { direction: 'sent', channel: 'instagram' } as any, actor as any))
      .rejects.toMatchObject({ status: 403, response: { message: 'Khách đã được đánh dấu Không liên hệ' } });
    await expect(LeadsController.prototype.logMessage.call({ leads: service } as any, 'lead-1', { direction: 'outbound', channel: 'instagram' } as any, actor as any))
      .rejects.toMatchObject({ status: 403, response: { message: 'Khách đã được đánh dấu Không liên hệ' } });
  });

  it('does not apply the first-contact quota to Admin', async () => {
    const lead: Record<string, any> = { _id: { toString: () => 'lead-admin-send' }, status: 'new', save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    await service.logMessage('lead-admin-send', { direction: 'outbound', channel: 'instagram', text: 'Đã liên hệ' }, admin);
    expect(service.firstContactUsage).not.toHaveBeenCalled();
  });

  it('sets do-not-contact without reading or writing follow-up reminders', async () => {
    const lead = { _id: { toString: () => 'lead-1' }, holdBy: actor.id };
    const service = createService(lead);
    service.view = jest.fn().mockResolvedValue({ _id: 'lead-1', doNotContact: true });

    await service.setDoNotContact('lead-1', { doNotContact: true, reason: 'Khách yêu cầu không liên hệ' }, actor);

    expect(service.leadModel.updateOne).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      $set: expect.objectContaining({ doNotContact: true, droppedBeforeMessage: expect.objectContaining({ actor: actor.id }) }),
      $unset: expect.objectContaining({ holdBy: 1, holdUntil: 1 }),
    }));
    expect('followUpModel' in service).toBe(false);
  });

  it('requires a lost reason before changing status', async () => {
    const lead = { _id: { toString: () => 'lead-1' }, status: 'new', save: jest.fn() };
    const service = createService(lead);
    await expect(service.updateStatus('lead-1', { status: 'lost' }, admin)).rejects.toBeInstanceOf(BadRequestException);
    expect(lead.save).not.toHaveBeenCalled();
  });

  it('logs a first Instagram message, moves the lead to contacted, and records its channel dot', async () => {
    const lead: Record<string, any> = {
      _id: { toString: () => 'lead-1' },
      status: 'new',
      holdBy: actor.id,
      contactedChannels: [],
      save: jest.fn().mockResolvedValue(undefined),
    };
    const service = createService(lead);

    const result = await service.logMessage('lead-1', { direction: 'outbound', channel: 'instagram', text: 'Xin chào' }, actor);

    expect(result.firstContact).toBe(true);
    expect(lead.status).toBe('contacted');
    expect(lead.contactedChannels).toEqual(['instagram']);
    expect(lead.contacted_by).toBe(actor.id);
    expect(lead.contacted_at).toBeInstanceOf(Date);
    expect(lead.status_changed_at).toEqual(lead.contacted_at);
    expect(result.message.direction).toBe('outbound');
  });

  it('attributes API-key status changes to the linked Sales user and preserves first contact on later changes', async () => {
    const bot = { kind: 'bot', id: 'key-sales-a', linkedUserId: 'sales-a', linkedUserLabel: 'Sales A', role: 'sales_lead', scopes: ['outreach:write'], label: 'Sales A bot' } as const;
    const lead: any = { _id: { toString: () => 'lead-api-contact' }, status: 'new', holdBy: bot.id, contactedChannels: [], save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    await service.logMessage('lead-api-contact', { direction: 'outbound', channel: 'instagram', text: 'Xin chào' }, bot);
    const firstAt = lead.contacted_at;
    expect(lead.contacted_by).toBe('sales-a');
    expect(lead.contacted_by_label).toBe('Sales A');
    expect(lead.status_changed_at).toEqual(firstAt);
    lead.status = 'new';
    await service.updateStatus('lead-api-contact', { status: 'contacted' }, bot);
    expect(lead.contacted_at).toBe(firstAt);
    expect(lead.contacted_by).toBe('sales-a');
    expect(lead.status_changed_at).not.toBe(firstAt);
  });

  it('records a manual first status change once and does not overwrite its actor or timestamp', async () => {
    const lead: any = { _id: { toString: () => 'lead-manual-contact' }, status: 'new', holdBy: actor.id, save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    await service.updateStatus('lead-manual-contact', { status: 'contacted' }, actor);
    const firstAt = lead.contacted_at;
    await service.updateStatus('lead-manual-contact', { status: 'replied' }, actor);
    expect(lead.contacted_by).toBe(actor.id);
    expect(lead.contacted_at).toBe(firstAt);
    expect(lead.status_changed_at).not.toBe(firstAt);
  });

  it('labels an Admin status change as Admin for first-contact attribution', async () => {
    const lead: any = { _id: { toString: () => 'lead-admin-status' }, status: 'new', save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    await service.updateStatus('lead-admin-status', { status: 'contacted' }, admin);
    expect(lead.contacted_by).toBe(admin.id);
    expect(lead.contacted_by_label).toBe('Admin');
    expect(lead.contacted_at).toBeInstanceOf(Date);
  });

  it('rejects the first message when the daily cap is exhausted', async () => {
    const lead = { _id: { toString: () => 'lead-1' }, status: 'new', holdBy: actor.id, contactedChannels: [] };
    const service = createService(lead);
    service.firstContactUsage.mockResolvedValue({ channel: 'instagram', limit: 20, used: 20, remaining: 0, date: '2026-12-02' });

    await expect(service.logMessage('lead-1', { direction: 'outbound', channel: 'instagram', text: 'Xin chào' }, actor))
      .rejects.toBeInstanceOf(HttpException);
    expect(service.messageModel.create).not.toHaveBeenCalled();
  });

  it('allows a reminder to an existing contacted lead after the daily first-contact cap is reached', async () => {
    const lead = { _id: { toString: () => 'lead-1' }, status: 'contacted', ownerId: actor.id, save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    service.firstContactUsage.mockResolvedValue({ channel: 'whatsapp', limit: 20, used: 20, remaining: 0, date: '2026-12-02' });

    const result = await service.logMessage('lead-1', { direction: 'outbound', channel: 'whatsapp', text: 'Nhắc lại' }, actor);

    expect(result.firstContact).toBe(false);
    expect(service.firstContactUsage).not.toHaveBeenCalled();
  });

  it('logs a sent DM without creating reminders or automatically marking the lead lost', async () => {
    const lead: Record<string, any> = { _id: { toString: () => 'lead-1' }, status: 'contacted', ownerId: actor.id, save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);

    const result = await service.logMessage('lead-1', { direction: 'outbound', channel: 'whatsapp', text: 'Xin chào lần nữa' }, actor);

    expect(result.message.direction).toBe('outbound');
    expect(lead.status).toBe('contacted');
    expect(lead.lostReason).toBeUndefined();
    expect(service.messageModel.create).toHaveBeenCalledTimes(1);
    expect('followUpModel' in service).toBe(false);
  });

  it('uses the supplied current time when the lazy hold sweep expires a claim', async () => {
    const service = createService({ _id: { toString: () => 'lead-1' } });
    const now = new Date('2026-12-02T00:00:00.000Z');

    await (LeadsService.prototype as any).expireHolds.call(service, now);

    expect(service.leadModel.updateMany).toHaveBeenCalledWith(
      { holdUntil: { $lte: now }, firstContactAt: { $exists: false }, ownerId: { $exists: false } },
      { $unset: { holdBy: 1, holdByLabel: 1, holdUntil: 1, holdClaimedAt: 1 } },
    );
  });

  it('moves a lead to replied when an inbound customer message is logged', async () => {
    const lead = { _id: { toString: () => 'lead-1' }, status: 'contacted', ownerId: actor.id, save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    service.messageModel.findOne = jest.fn(() => ({ sort: () => ({ lean: () => ({ exec: jest.fn().mockResolvedValue(null) }) }) }));

    await service.logMessage('lead-1', { direction: 'inbound', channel: 'whatsapp', text: 'Báo giá giúp tôi' }, actor);

    expect(lead.status).toBe('replied');
    expect(lead.save).toHaveBeenCalled();
  });

  it('uses the actual message time for first-contact dates and logged time for quota dates', async () => {
    const now = new Date('2026-12-17T10:00:00.000Z');
    jest.useFakeTimers().setSystemTime(now);
    try {
      const lead: any = { _id: { toString: () => 'lead-backfilled-quota' }, createdAt: new Date('2026-12-01T00:00:00Z'), status: 'new', ownerId: actor.id, save: jest.fn().mockResolvedValue(undefined) };
      const service = createService(lead);
      const occurredAt = '2026-12-16T09:00:00.000Z';
      await service.logMessage('lead-backfilled-quota', { direction: 'outbound', channel: 'instagram', text: 'Xin chào', occurredAt }, actor);
      expect(service.firstContactUsage).toHaveBeenCalledWith('instagram', now, actor.id, 'lead-backfilled-quota');
      expect(lead.contacted_at).toEqual(new Date(occurredAt));
      expect(lead.firstContactAt).toEqual(new Date(occurredAt));
    } finally { jest.useRealTimers(); }
  });

  it('blocks web mark-DM on an unclaimed lead with 403', async () => {
    const service = createService({ _id: { toString: () => 'lead-unclaimed' }, status: 'new' });
    await expect(service.logMessage('lead-unclaimed', { direction: 'outbound', channel: 'instagram' }, actor)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('returns 429 for a sales first outbound contact over quota', async () => {
    const lead = { _id: { toString: () => 'lead-quota' }, status: 'new', ownerId: actor.id, save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    service.firstContactUsage = jest.fn().mockResolvedValue({ channel: 'instagram', limit: 20, used: 20, remaining: 0, date: '2026-12-02' });
    await expect(service.logMessage('lead-quota', { direction: 'outbound', channel: 'instagram', text: 'Xin chào' }, actor)).rejects.toMatchObject({ status: 429 });
  });

  it('does not limit an admin first outbound contact', async () => {
    const lead = { _id: { toString: () => 'lead-admin-quota' }, status: 'new', save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    service.messageModel.countDocuments = jest.fn(() => ({ exec: jest.fn().mockResolvedValue(0) }));
    const result = await service.logMessage('lead-admin-quota', { direction: 'outbound', channel: 'instagram', text: 'Xin chào' }, admin);
    expect(result.firstContact).toBe(true);
    expect(service.firstContactUsage).not.toHaveBeenCalled();
  });

  it('records inbound on an unowned lead without reserving first-contact quota', async () => {
    const lead: any = { _id: { toString: () => 'lead-inbound-unowned' }, status: 'new', save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    const result = await service.logMessage('lead-inbound-unowned', { direction: 'inbound', channel: 'whatsapp', text: 'Khách nhắn đến', summary: 'Khách nhắn đến' }, actor);
    expect(result.firstContact).toBe(false);
    expect(result.message).toMatchObject({ actorType: 'user', actorLabel: 'Sales A' });
    expect(lead.ownerId).toBe(actor.id);
    expect(lead.lastUpdatedBy).toMatchObject({ actorType: 'user', actorLabel: 'Sales A' });
    expect(lead.status).toBe('replied');
    expect(service.firstContactUsage).not.toHaveBeenCalled();
  });

  it('routes the web and sales API mark-DM actions through the same message service rules', async () => {
    const service = createService({});
    service.logMessage = jest.fn().mockResolvedValue({ firstContact: true, message: { direction: 'outbound' } });
    const occurredAt = '2026-12-16T09:00:00.000Z';
    const web = await LeadsController.prototype.logMessage.call({ leads: service } as any, 'lead-1', { direction: 'outbound', channel: 'instagram', occurredAt } as any, actor as any);
    const api = await SalesApiController.prototype.conversations.call({ leads: service } as any, 'lead-1', { direction: 'sent', channel: 'instagram', occurredAt } as any, actor as any);
    expect(service.logMessage).toHaveBeenNthCalledWith(1, 'lead-1', expect.objectContaining({ direction: 'outbound', occurredAt }), actor);
    expect(service.logMessage).toHaveBeenNthCalledWith(2, 'lead-1', expect.objectContaining({ direction: 'outbound', occurredAt }), actor);
    expect(api).toEqual(web);
  });

  it('records score changes with old and new values plus the acting user', async () => {
    const service = createService({});
    service.scoreEventModel = { create: jest.fn().mockResolvedValue(undefined) };
    await (LeadsService.prototype as any).recordScoreChange.call(service, 'lead-score', 31, 46, actor);
    expect(service.scoreEventModel.create).toHaveBeenCalledWith(expect.objectContaining({
      leadId: 'lead-score', oldScore: 31, newScore: 46, actorType: 'user', actorId: actor.id, actorLabel: actor.label,
    }));
  });

  it('returns stored actor labels from the messages endpoint data', async () => {
    const message = { _id: 'message-1', leadId: 'lead-1', direction: 'outbound', actorType: 'user', actorId: actor.id, actorLabel: 'sales-a@example.test' };
    const service = createService({});
    service.messageModel.find = jest.fn(() => ({ sort() { return this; }, lean() { return this; }, exec: jest.fn().mockResolvedValue([message]) }));
    service.userModel = { findById: jest.fn(() => ({ select() { return this; }, lean() { return this; }, exec: jest.fn().mockResolvedValue({ name: 'Sales A' }) })) };
    await expect(service.listMessages('lead-1')).resolves.toEqual([expect.objectContaining({ actorType: 'user', actorLabel: 'Sales A' })]);
  });

  it('uses the user display name for new conversation and last-update actor labels', async () => {
    const lead: any = { _id: { toString: () => 'lead-named-actor' }, status: 'contacted', save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    service.userModel = { findById: jest.fn(() => ({ select() { return this; }, lean() { return this; }, exec: jest.fn().mockResolvedValue({ name: 'Lê An' }) })) };
    const result = await service.logMessage('lead-named-actor', { direction: 'inbound', channel: 'whatsapp', text: 'Khách nhắn đến', summary: 'Khách nhắn đến' }, actor);
    expect(result.message.actorLabel).toBe('Lê An');
    expect(lead.lastUpdatedBy.actorLabel).toBe('Lê An');
  });

  it('returns a Vietnamese 400 for an invalid lead id and 404 for an unknown ObjectId', async () => {
    const service = Object.create(LeadsService.prototype) as any;
    service.leadModel = { findById: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(null) })) };
    await expect(service.findOne('bad-id')).rejects.toMatchObject({ status: 400, response: { message: 'Mã khách không hợp lệ' } });
    await expect(service.findOne('507f1f77bcf86cd799439011')).rejects.toMatchObject({ status: 404, response: { message: 'Không tìm thấy khách hàng' } });
  });

  it('returns missing leads in a bounded page with total and search/status filters', async () => {
    const service = Object.create(LeadsService.prototype) as any;
    const rows = [{ _id: 'one' }];
    service.leadModel = {
      countDocuments: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(101) })),
      aggregate: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(rows) })),
    };
    service.presentListWithDuplicates = jest.fn().mockResolvedValue(rows);
    service.leadContactModel = { find: jest.fn(() => ({ select() { return this; }, sort() { return this; }, lean() { return this; }, exec: jest.fn().mockResolvedValue([{ leadId: 'one', kind: 'phone', value: '+14155550123', source: 'bot', createdAt: new Date('2026-12-01T00:00:00Z') }]) })) };
    const result = await service.findMissingPage(actor, ['ig', 'phone'], { page: 2, limit: 500, search: 'Salon', status: 'new' });
    expect(result).toEqual({ items: [{ _id: 'one', secondaryContacts: [{ type: 'phone', value: '+14155550123', source: 'bot', createdAt: new Date('2026-12-01T00:00:00Z') }] }], total: 101, page: 2, limit: 100 });
    expect(service.leadContactModel.find).toHaveBeenCalledWith({ leadId: { $in: ['one'] } });
    expect(service.leadModel.aggregate).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({ $match: expect.objectContaining({ status: 'new', businessName: { $regex: 'Salon', $options: 'i' } }) }),
    ]));
  });

  it('returns saved secondary contacts on lead detail', async () => {
    const lead: any = { _id: { toString: () => 'lead-with-secondary' }, status: 'new' };
    const service = createService(lead);
    service.leadContactModel.find = jest.fn(() => ({ select() { return this; }, sort() { return this; }, lean() { return this; }, exec: jest.fn().mockResolvedValue([
      { leadId: 'lead-with-secondary', kind: 'ig', value: 'alternate_ig', source: 'bot', createdAt: new Date('2026-12-01T00:00:00Z') },
    ]) }));
    const result = await service.view('lead-with-secondary', actor);
    expect(result.secondaryContacts).toEqual([{ type: 'ig', value: 'alternate_ig', source: 'bot', createdAt: new Date('2026-12-01T00:00:00Z') }]);
  });

  it('allows search-bot detail reads but blocks sales detail and conversation reads outside ownership and queue', async () => {
    const lead = { _id: { toString: () => '507f1f77bcf86cd799439011' }, status: 'new' };
    const service = createService(lead);
    service.currentQueue.mockResolvedValue({ leads: [] });
    service.view = jest.fn().mockResolvedValue({ id: 'lead' });
    const searchBot = { kind: 'bot', id: 'search-key', role: 'lead_finder', scopes: ['leads:enrich'], label: 'Search' } as any;
    await expect(service.salesView(lead._id.toString(), searchBot)).resolves.toEqual({ id: 'lead' });
    await expect(service.salesView(lead._id.toString(), actor)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.salesConversations(lead._id.toString(), actor)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('returns all full-view sections to the owner and blocks another sales user', async () => {
    const lead = { _id: { toString: () => 'lead-full' }, status: 'contacted', ownerId: actor.id };
    const service = createService(lead);
    service.view = jest.fn().mockResolvedValue({ _id: 'lead-full', country: { code: 'US', name: 'Hoa Kỳ' } });
    service.listMessages = jest.fn().mockResolvedValue([{ body: 'Xin chào' }]);
    service.listCommercial = jest.fn(async (_id, kind) => kind === 'order' ? [{ total: 20, cancelled: true }] : [{ quoteNumber: 'BG-1' }]);
    service.statusHistory = jest.fn().mockResolvedValue([{ to: 'contacted' }]);
    service.listTemplates = jest.fn().mockResolvedValue([{ _id: 'template-1', body: 'Hello', renderedBody: 'Hello\n\nWebsite: https://example.com' }]);
    await expect(service.salesFullView('lead-full', actor)).resolves.toEqual({
      lead: { _id: 'lead-full', country: { code: 'US', name: 'Hoa Kỳ' } }, messages: [{ body: 'Xin chào' }],
      orders: [{ total: 20, cancelled: true }], quotes: [{ quoteNumber: 'BG-1' }], statusHistory: [{ to: 'contacted' }],
      templates: [{ _id: 'template-1', body: 'Hello', renderedBody: 'Hello\n\nWebsite: https://example.com' }],
    });
    service.currentQueue.mockResolvedValue({ leads: [] });
    await expect(service.salesFullView('lead-full', { ...actor, id: 'sales-b' })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('limits lost reasons before outbound, records the dropped reservation, and keeps lost status', async () => {
    const lead: any = { _id: { toString: () => 'lead-drop' }, status: 'new', holdBy: actor.id, holdByLabel: actor.label, save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    service.settingList = jest.fn().mockResolvedValue(['Không phản hồi', 'Sai đối tượng', 'Khác']);
    service.messageModel.countDocuments = jest.fn(() => ({ exec: jest.fn().mockResolvedValue(0) }));
    await expect(service.updateStatus('lead-drop', { status: 'lost', lostReason: 'Không phản hồi' }, actor))
      .rejects.toMatchObject({ status: 400, response: { message: 'Chưa nhắn khách nên chỉ chọn được Sai đối tượng hoặc Khác (kèm ghi chú)' } });
    await service.updateStatus('lead-drop', { status: 'lost', lostReason: 'Sai đối tượng' }, actor);
    expect(lead.status).toBe('lost');
    expect(lead.droppedBeforeMessage).toMatchObject({ actor: actor.id, actorLabel: actor.label });
    expect(lead.holdBy).toBeUndefined();
  });

  it('counts an uncontacted held lead as contacted and consumes quota when skipped, releases hold, and preserves attribution after Admin reopen', async () => {
    const lead: any = { _id: { toString: () => 'lead-skipped' }, status: 'new', holdBy: actor.id, holdByLabel: actor.label, holdUntil: new Date(), holdClaimedAt: new Date(), save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    const rememberFirstContact = jest.spyOn(service as any, 'rememberFirstContact');
    service.messageModel.countDocuments = jest.fn(() => ({ exec: jest.fn().mockResolvedValue(0) }));
    await expect(service.updateStatus('lead-skipped', { status: 'skipped', skipReason: 'Khác' }, actor)).rejects.toMatchObject({ status: 400 });
    await expect(service.updateStatus('lead-skipped', { status: 'skipped', skipReason: 'Other' }, actor)).rejects.toMatchObject({ status: 400 });
    await service.updateStatus('lead-skipped', { status: 'skipped', skipReason: 'Khác', skipReasonNote: 'IG không tìm thấy' }, actor);
    expect(lead).toMatchObject({ status: 'skipped', skipReason: 'Khác', skipReasonNote: 'IG không tìm thấy', skippedBy: actor.id });
    expect(lead.skippedAt).toBeInstanceOf(Date);
    expect(lead.firstContactAt).toEqual(lead.skippedAt);
    expect(lead.contacted_at).toEqual(lead.skippedAt);
    expect(lead.contacted_by).toBe(actor.id);
    expect(lead.skipQuotaAt).toEqual(lead.skippedAt);
    expect(lead.skipQuotaBy).toBe(actor.id);
    expect(rememberFirstContact).toHaveBeenCalledTimes(1);
    expect(lead.holdBy).toBeUndefined(); expect(lead.holdUntil).toBeUndefined(); expect(lead.droppedBeforeMessage).toBeUndefined();
    await expect(service.updateStatus('lead-skipped', { status: 'new' }, actor)).rejects.toMatchObject({ status: 403 });
    await service.updateStatus('lead-skipped', { status: 'new' }, { ...actor, role: 'admin' });
    expect(lead.status).toBe('new'); expect(lead.skipReason).toBeUndefined();
    expect(lead.contacted_at).toEqual(lead.skipQuotaAt);
    expect(lead.contacted_by).toBe(actor.id);
    expect(lead.skipQuotaAt).toBeInstanceOf(Date);
  });

  it('accepts the combined missing-contact reason without a note through web and sales status handlers', async () => {
    const reason = 'IG và Whatsapp không tồn tại';
    const dto = Object.assign(new UpdateLeadStatusDto(), { status: 'skipped', skipReason: reason });
    expect(await validate(dto)).toHaveLength(0);
    expect(await validate(Object.assign(new UpdateLeadStatusDto(), { status: 'skipped', skipReason: 'Other' }))).toHaveLength(1);

    const webLead: any = { _id: { toString: () => 'lead-skip-web' }, status: 'new', ownerId: actor.id, save: jest.fn().mockResolvedValue(undefined) };
    const webService = createService(webLead);
    await LeadsController.prototype.updateStatus.call({ leads: webService } as any, 'lead-skip-web', dto, actor as any);
    expect(webLead).toMatchObject({ status: 'skipped', skipReason: reason });
    expect(webLead.skipReasonNote).toBeUndefined();

    const salesLead: any = { _id: { toString: () => 'lead-skip-sales-api' }, status: 'new', ownerId: actor.id, save: jest.fn().mockResolvedValue(undefined) };
    const salesService = createService(salesLead);
    await SalesApiController.prototype.status.call({ leads: salesService } as any, 'lead-skip-sales-api', dto, actor as any);
    expect(salesLead).toMatchObject({ status: 'skipped', skipReason: reason });
    expect(salesLead.skipReasonNote).toBeUndefined();
  });

  it('keeps a skipped lead first-contact attribution and quota slot through reopen, outbound, and re-skip', async () => {
    const lead: any = { _id: { toString: () => 'lead-skip-reopen-once' }, status: 'new', holdBy: actor.id, save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    await service.updateStatus('lead-skip-reopen-once', { status: 'skipped', skipReason: 'IG không tồn tại' }, actor);
    const firstAt = lead.contacted_at;
    const firstBy = lead.contacted_by;
    const quotaAt = lead.skipQuotaAt;
    await service.updateStatus('lead-skip-reopen-once', { status: 'new' }, admin);
    expect(lead.contacted_at).toBe(firstAt);
    expect(lead.contacted_by).toBe(firstBy);
    expect(lead.skipQuotaAt).toBe(quotaAt);

    const result = await service.logMessage('lead-skip-reopen-once', { direction: 'outbound', channel: 'instagram', text: 'Xin chào' }, actor);
    expect(result.firstContact).toBe(false);
    expect(service.firstContactUsage).not.toHaveBeenCalled();
    expect(lead.contacted_at).toBe(firstAt);
    expect(lead.contacted_by).toBe(firstBy);

    await service.updateStatus('lead-skip-reopen-once', { status: 'skipped', skipReason: 'Khác', skipReasonNote: 'Lặp lại' }, actor);
    expect(lead.skipQuotaAt).toBe(quotaAt);
    expect(lead.skipQuotaBy).toBe(actor.id);
    expect(lead.contacted_at).toBe(firstAt);
    expect(lead.contacted_by).toBe(firstBy);
  });

  it('keeps a skipped lead visible in the sales list and detail only for its owner or skipper', async () => {
    const lead: any = { _id: { toString: () => 'lead-skipped-visible' }, status: 'skipped', skippedBy: actor.id, save: jest.fn() };
    const service = createService(lead);
    (service as any).actorIdentityIds = jest.fn(async (salesActor) => [salesActor.id]);
    service.currentQueue = jest.fn().mockResolvedValue({ leads: [] });
    const queryChain: any = {
      select() { return this; }, sort() { return this; }, skip() { return this; }, limit() { return this; }, lean() { return this; },
      exec: jest.fn().mockResolvedValue([lead]),
    };
    service.leadModel.find = jest.fn(() => queryChain);
    service.presentListWithDuplicates = jest.fn(async (rows) => rows);
    service.decorateLeadRows = jest.fn(async (rows) => rows);
    await expect(service.findAll({ status: 'skipped', sort: 'createdAt_desc' }, actor)).resolves.toEqual([{ ...lead, inQueue: false, canClaim: false }]);
    expect(service.leadModel.find).toHaveBeenCalledWith(expect.objectContaining({
      status: 'skipped', $and: expect.arrayContaining([{ $or: expect.arrayContaining([{ skippedBy: { $in: [actor.id] } }]) }]),
    }));

    service.view = jest.fn().mockResolvedValue(lead);
    await expect(service.salesView('lead-skipped-visible', actor)).resolves.toBe(lead);
    await expect(service.salesView('lead-skipped-visible', { ...actor, id: 'sales-other' })).rejects.toMatchObject({ status: 403 });
    lead.skippedBy = 'sales-other'; lead.ownerId = actor.id;
    await expect(service.salesView('lead-skipped-visible', actor)).resolves.toBe(lead);
  });

  it.each(['contacted', 'replied', 'interested', 'won', 'lost'] as const)(
    'clears skip metadata when Admin moves a skipped lead to %s and preserves contact and quota attribution', async (status) => {
      const contactedAt = new Date('2026-12-20T12:00:00Z');
      const quotaAt = new Date('2026-12-19T12:00:00Z');
      const lead: any = {
        _id: { toString: () => `lead-skipped-${status}` }, status: 'skipped',
        skipReason: 'Khác', skipReasonNote: 'Không phù hợp', skippedBy: 'sales-skipper',
        skippedByLabel: 'Sales Skipper', skippedAt: new Date('2026-12-18T12:00:00Z'),
        contacted_at: contactedAt, contacted_by: 'sales-original', skipQuotaAt: quotaAt,
        skipQuotaBy: 'sales-quota', save: jest.fn().mockResolvedValue(undefined),
      };
      const service = createService(lead);
      if (status === 'won') service.commercialModel = {
        exists: jest.fn().mockResolvedValue(true),
        find: jest.fn(() => ({ lean: () => ({ exec: jest.fn().mockResolvedValue([]) }) })),
      };
      if (status === 'lost') {
        service.messageModel.countDocuments = jest.fn(() => ({ exec: jest.fn().mockResolvedValue(1) }));
        service.settingsModel.findOne = jest.fn(() => ({ lean() { return this; }, exec: jest.fn().mockResolvedValue({ value: { items: ['Không phản hồi'] } }) }));
      }
      await service.updateStatus(`lead-skipped-${status}`, {
        status,
        ...(status === 'lost' ? { lostReason: 'Không phản hồi' } : {}),
      }, admin);
      expect(lead.status).toBe(status);
      expect(lead).toMatchObject({ contacted_at: contactedAt, contacted_by: 'sales-original', skipQuotaAt: quotaAt, skipQuotaBy: 'sales-quota' });
      for (const field of ['skipReason', 'skipReasonNote', 'skippedBy', 'skippedByLabel', 'skippedAt']) expect(lead[field]).toBeUndefined();
    },
  );

  it('keeps the sales who skipped a previously contacted lead visible after Admin clears skippedBy', async () => {
    const lead: any = {
      _id: { toString: () => 'lead-skip-quota-visible' }, status: 'skipped',
      skippedBy: 'sales-skipper', contacted_by: 'sales-original',
      save: jest.fn().mockResolvedValue(undefined),
    };
    const service = createService(lead);
    (service as any).actorIdentityIds = jest.fn(async (salesActor) => [salesActor.id]);
    service.currentQueue = jest.fn().mockResolvedValue({ leads: [] });
    service.view = jest.fn().mockResolvedValue(lead);
    await service.updateStatus('lead-skip-quota-visible', { status: 'contacted' }, admin);
    expect(lead.skipAccessBy).toBe('sales-skipper');
    await expect(service.salesView('lead-skip-quota-visible', { ...actor, id: 'sales-skipper' })).resolves.toBe(lead);
    await expect((service as any).assertSalesReadAccess(lead, { ...actor, id: 'sales-skipper' })).resolves.toBeUndefined();
    const queryChain: any = {
      select() { return this; }, sort() { return this; }, skip() { return this; }, limit() { return this; }, lean() { return this; },
      exec: jest.fn().mockResolvedValue([lead]),
    };
    service.leadModel.find = jest.fn(() => queryChain);
    service.presentListWithDuplicates = jest.fn(async (rows) => rows);
    service.decorateLeadRows = jest.fn(async (rows) => rows);
    await service.findAll({ status: 'contacted', sort: 'createdAt_desc' }, { ...actor, id: 'sales-skipper' });
    expect(service.leadModel.find).toHaveBeenCalledWith(expect.objectContaining({
      status: 'contacted', $and: expect.arrayContaining([{ $or: expect.arrayContaining([{ skipAccessBy: { $in: ['sales-skipper'] } }]) }]),
    }));
  });

  it('keeps the skipper visible in the sales list and detail after Admin reopens a skipped lead to new', async () => {
    const lead: any = {
      _id: { toString: () => 'lead-skip-reopen-visible' }, status: 'skipped',
      skippedBy: 'sales-skipper', contacted_by: 'sales-original',
      save: jest.fn().mockResolvedValue(undefined),
    };
    const service = createService(lead);
    (service as any).actorIdentityIds = jest.fn(async (salesActor) => [salesActor.id]);
    service.currentQueue = jest.fn().mockResolvedValue({ leads: [] });
    service.view = jest.fn().mockResolvedValue(lead);

    await service.updateStatus('lead-skip-reopen-visible', { status: 'new' }, admin);
    expect(lead).toMatchObject({ status: 'new', skipAccessBy: 'sales-skipper' });
    await expect(service.salesView('lead-skip-reopen-visible', { ...actor, id: 'sales-skipper' })).resolves.toBe(lead);

    const queryChain: any = {
      select() { return this; }, sort() { return this; }, skip() { return this; }, limit() { return this; }, lean() { return this; },
      exec: jest.fn().mockResolvedValue([lead]),
    };
    service.leadModel.find = jest.fn(() => queryChain);
    service.presentListWithDuplicates = jest.fn(async (rows) => rows);
    service.decorateLeadRows = jest.fn(async (rows) => rows);
    await service.findAll({ status: 'new', sort: 'createdAt_desc' }, { ...actor, id: 'sales-skipper' });
    expect(service.leadModel.find).toHaveBeenCalledWith(expect.objectContaining({
      status: 'new', $and: expect.arrayContaining([{ $or: expect.arrayContaining([{ skipAccessBy: { $in: ['sales-skipper'] } }]) }]),
    }));
  });

  it('allows skipping a contacted lead and preserves its original first-contact fields', async () => {
    const contactedAt = new Date('2026-12-01T10:00:00.000Z');
    const lead: any = { _id: { toString: () => 'lead-contacted-ignore' }, status: 'contacted', ownerId: actor.id, contacted_at: contactedAt, contacted_by: 'sales-original', contacted_by_label: 'Original', firstContactAt: new Date(), save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    await service.updateStatus('lead-contacted-ignore', { status: 'skipped', skipReason: 'IG không tồn tại' }, actor);
    expect(lead).toMatchObject({ status: 'skipped', contacted_at: contactedAt, contacted_by: 'sales-original', contacted_by_label: 'Original', firstContactAt: expect.any(Date) });
    expect(lead.skipQuotaAt).toBeUndefined();
  });

  it('keeps skipped status permission limited to the assigned or holding sales user', async () => {
    const lead: any = { _id: { toString: () => 'lead-skipped-owner' }, status: 'new', holdBy: 'different-sales' };
    const service = createService(lead);
    await expect(service.updateStatus('lead-skipped-owner', { status: 'skipped', skipReason: 'IG không tồn tại' }, actor)).rejects.toMatchObject({ status: 403 });
  });

  it('does not mark a lead dropped or refund quota after an outbound message exists', async () => {
    const lead: any = { _id: { toString: () => 'lead-messaged' }, status: 'contacted', ownerId: actor.id, save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    service.settingList = jest.fn().mockResolvedValue(['Không phản hồi', 'Sai đối tượng', 'Khác']);
    service.messageModel.countDocuments = jest.fn(() => ({ exec: jest.fn().mockResolvedValue(1) }));
    await service.updateStatus('lead-messaged', { status: 'lost', lostReason: 'Không phản hồi' }, actor);
    expect(lead.status).toBe('lost');
    expect(lead.droppedBeforeMessage).toBeUndefined();
  });

  it('requires a DNC reason, lets sales only set it, and keeps unset Admin-only', async () => {
    const lead: any = { _id: { toString: () => 'lead-dnc-rules' }, holdBy: actor.id };
    const service = createService(lead);
    await expect(service.setDoNotContact('lead-dnc-rules', { doNotContact: true }, actor)).rejects.toMatchObject({ status: 400 });
    lead.holdBy = 'sales-other';
    await expect(service.setDoNotContact('lead-dnc-rules', { doNotContact: false }, actor)).rejects.toMatchObject({ status: 403, response: { message: 'Chỉ Admin được gỡ cờ Không liên hệ' } });
    service.view = jest.fn().mockResolvedValue({ _id: 'lead-dnc-rules', doNotContact: false });
    await service.setDoNotContact('lead-dnc-rules', { doNotContact: false }, admin);
    expect(service.leadModel.updateOne).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ $set: { doNotContact: false } }));
  });

  it('routes order creation through the shared own-lead order service', async () => {
    const service = createService({});
    service.addCommercial = jest.fn().mockResolvedValue({ id: 'order-1' });
    const order = { currency: 'USD', lines: [{ product: 'Hair', quantity: 1, unitPrice: 50 }] } as any;
    await expect(SalesApiController.prototype.orders.call({ leads: service } as any, 'lead-owned', order, actor as any)).resolves.toEqual({ id: 'order-1' });
    expect(service.addCommercial).toHaveBeenCalledWith('lead-owned', 'order', order, actor);
  });
});
