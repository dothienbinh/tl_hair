import { ForbiddenException, BadRequestException, HttpException } from '@nestjs/common';
import { LeadsService } from './leads.service';

const actor = { kind: 'user', id: 'sales-a', role: 'sales_lead', scopes: [], label: 'Sales A' } as const;
const admin = { ...actor, id: 'admin-1', role: 'admin' as const, label: 'Admin' };

function createService(lead: Record<string, any>) {
  const service = Object.create(LeadsService.prototype) as LeadsService;
  Object.assign(service, {
    expireHolds: jest.fn().mockResolvedValue(undefined),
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
    },
    followUpModel: {
      updateMany: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(undefined) })),
      create: jest.fn().mockResolvedValue(undefined),
    },
    templateModel: { updateOne: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(undefined) })) },
    settingsModel: { findOne: jest.fn(() => ({ lean() { return this; }, exec: jest.fn().mockResolvedValue({ value: { items: [] } }) })) },
    duplicateLinkModel: { find: jest.fn(() => ({ lean() { return this; }, exec: jest.fn().mockResolvedValue([]) })) },
    audit: { record: jest.fn().mockResolvedValue(undefined) },
  });
  return service as any;
}

describe('sales lead workflow', () => {
  it('stores an unparseable enrichment phone and reports a review warning', async () => {
    const lead = { _id: { toString: () => 'lead-phone' }, businessName: 'Salon', status: 'new', country: 'United States' };
    const service = createService(lead);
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

  it('clears the review flag and recomputes score after a valid manual phone fix', async () => {
    const lead = { _id: { toString: () => 'lead-phone' }, businessName: 'Salon', status: 'new', country: 'United States', phone: 'bad', phoneNeedsReview: true };
    const service = createService(lead);
    service.leadModel.updateOne = jest.fn(() => ({ exec: jest.fn().mockResolvedValue(undefined) }));
    service.duplicateLinkModel.deleteMany = jest.fn(() => ({ exec: jest.fn().mockResolvedValue(undefined) }));
    service.getDuplicateRules = jest.fn().mockResolvedValue({ enabled: { name: true, phone: true, instagram: true, placeId: true, domain: true }, minimumMatches: 2 });
    service.findMatches = jest.fn().mockResolvedValue([]);
    service.scorePotential = jest.fn().mockResolvedValue(30);
    service.view = jest.fn().mockResolvedValue({ _id: 'lead-phone', phone: '(559) 431-7394', phoneNeedsReview: false });

    const result = await service.enrich('lead-phone', { phone: '(559) 431-7394' }, admin);

    expect(result.warnings).toEqual([]);
    expect(service.scorePotential).toHaveBeenCalledWith(expect.objectContaining({ phone: '+15594317394' }));
    expect(service.leadModel.updateOne).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      $set: expect.objectContaining({ phone: '(559) 431-7394', phoneE164: '+15594317394', phoneNeedsReview: false }),
    }));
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

  it('rejects claiming a do-not-contact lead', async () => {
    const service = createService({ _id: { toString: () => 'lead-1' }, status: 'new', doNotContact: true });
    await expect(service.claimLead('lead-1', actor)).rejects.toBeInstanceOf(ForbiddenException);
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
    await expect(service.logMessage('lead-1', { direction: 'outbound', channel: 'instagram', text: 'Xin chào' }, admin))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it('cancels pending reminders when the do-not-contact flag is set', async () => {
    const lead = { _id: { toString: () => 'lead-1' } };
    const service = createService(lead);

    await service.setDoNotContact('lead-1', { doNotContact: true, reason: 'Khách yêu cầu không liên hệ' }, actor);

    expect(service.followUpModel.updateMany).toHaveBeenCalledWith(
      { leadId: 'lead-1', status: 'pending' },
      { $set: { status: 'cancelled' } },
    );
  });

  it('requires a lost reason before changing status', async () => {
    const lead = { _id: { toString: () => 'lead-1' }, status: 'new', save: jest.fn() };
    const service = createService(lead);
    await expect(service.updateStatus('lead-1', { status: 'lost' }, admin)).rejects.toBeInstanceOf(BadRequestException);
    expect(lead.save).not.toHaveBeenCalled();
  });

  it('logs a first Instagram message, moves the lead to contacted, and records its channel dot', async () => {
    const lead = {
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
    expect(result.message.direction).toBe('outbound');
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

  it('moves a no-reply lead to lost on the configured final reminder', async () => {
    const lead: Record<string, any> = { _id: { toString: () => 'lead-1' }, status: 'contacted', ownerId: actor.id, save: jest.fn().mockResolvedValue(undefined) };
    const service = createService(lead);
    let countIndex = 0;
    service.messageModel.countDocuments = jest.fn(() => ({ exec: async () => [1, 3, 0][countIndex++] }));

    await service.logMessage('lead-1', { direction: 'outbound', channel: 'whatsapp', text: 'Nhắc lại' }, actor);

    expect(lead.status).toBe('lost');
    expect(lead.lostReason).toBe('Không phản hồi');
    expect(service.followUpModel.updateMany).toHaveBeenCalledTimes(2);
  });

  it('uses the supplied current time when the lazy hold sweep expires a claim', async () => {
    const service = createService({ _id: { toString: () => 'lead-1' } });
    const now = new Date('2026-12-02T00:00:00.000Z');
    service.followUpModel.find = jest.fn(() => ({ limit: () => ({ lean() { return this; }, exec: jest.fn().mockResolvedValue([]) }) }));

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
});
