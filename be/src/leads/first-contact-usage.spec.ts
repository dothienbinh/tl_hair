import { LeadsService } from './leads.service';

function resolvedQuery<T>(value: T) {
  return { exec: async () => value, lean() { return this; } };
}

describe('daily first-contact capacity', () => {
  it('reserves claims made during the Vietnam calendar day', async () => {
    const service = Object.create(LeadsService.prototype) as LeadsService;
    const messages = { countDocuments: jest.fn((_filter: Record<string, unknown>) => resolvedQuery(19)) };
    const leads = { countDocuments: jest.fn().mockReturnValueOnce(resolvedQuery(1)).mockReturnValueOnce(resolvedQuery(0)) };
    const settings = { findOne: jest.fn(() => resolvedQuery({ value: { value: 20 } })) };
    Object.assign(service, { messageModel: messages, leadModel: leads, settingsModel: settings });
    const now = new Date('2026-12-01T18:00:00.000Z');

    const usage = await (service as any).firstContactUsage('instagram', now, 'sales-1');

    expect(usage).toMatchObject({ used: 20, limit: 20, remaining: 0, date: '2026-12-02' });
    const reservationQuery = leads.countDocuments.mock.calls[0][0] as any;
    expect(reservationQuery.holdClaimedAt.$gte.toISOString()).toBe('2026-12-01T17:00:00.000Z');
    expect(reservationQuery.holdClaimedAt.$lt.toISOString()).toBe('2026-12-02T17:00:00.000Z');
    const quotaQuery = messages.countDocuments.mock.calls[0][0] as any;
    expect(quotaQuery.$or[0].loggedAt.$gte.toISOString()).toBe('2026-12-01T17:00:00.000Z');
    expect(quotaQuery.$or[1]).toEqual({ loggedAt: { $exists: false }, occurredAt: { $gte: expect.any(Date), $lt: expect.any(Date) } });
    expect(leads.countDocuments.mock.calls[1][0]).toMatchObject({ skipQuotaAt: { $gte: expect.any(Date), $lt: expect.any(Date) }, skipQuotaBy: { $in: ['sales-1'] } });
  });

  it('does not count the current lead reservation again when recording its first message', async () => {
    const service = Object.create(LeadsService.prototype) as LeadsService;
    const messages = { countDocuments: jest.fn(() => resolvedQuery(19)) };
    const leads = { countDocuments: jest.fn((_query: Record<string, unknown>) => resolvedQuery(0)) };
    const settings = { findOne: jest.fn(() => resolvedQuery({ value: { value: 20 } })) };
    Object.assign(service, { messageModel: messages, leadModel: leads, settingsModel: settings });

    const usage = await (service as any).firstContactUsage('whatsapp', new Date('2026-12-01T18:00:00.000Z'), 'sales-1', 'lead-1');

    expect(usage.remaining).toBe(1);
    expect((leads.countDocuments.mock.calls[0][0] as any)._id).toEqual({ $ne: 'lead-1' });
  });

  it('counts first contacts and active reservations from linked API keys for the same user', async () => {
    const service = Object.create(LeadsService.prototype) as LeadsService;
    const messages = { countDocuments: jest.fn(() => resolvedQuery(3)) };
    const leads = { countDocuments: jest.fn().mockReturnValueOnce(resolvedQuery(2)).mockReturnValueOnce(resolvedQuery(0)) };
    const settings = { findOne: jest.fn(() => resolvedQuery({ value: { value: 20 } })) };
    const apiKeys = { find: jest.fn(() => ({ select() { return this; }, lean() { return this; }, exec: async () => [{ _id: 'key-a' }, { _id: 'key-b' }] })) };
    Object.assign(service, { messageModel: messages, leadModel: leads, settingsModel: settings, apiKeyModel: apiKeys });

    const usage = await (service as any).firstContactUsage('instagram', new Date('2026-12-01T18:00:00.000Z'), 'sales-a');

    expect(usage.used).toBe(5);
    expect((messages.countDocuments.mock.calls as any)[0][0].actorId).toEqual({ $in: ['sales-a', 'key-a', 'key-b'] });
    expect((leads.countDocuments.mock.calls as any)[0][0].holdBy).toEqual({ $in: ['sales-a', 'key-a', 'key-b'] });
    expect((leads.countDocuments.mock.calls as any)[1][0].skipQuotaBy).toEqual({ $in: ['sales-a', 'key-a', 'key-b'] });
  });
});
