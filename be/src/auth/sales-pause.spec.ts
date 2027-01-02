import { HttpException } from '@nestjs/common';
import { AccessGuard } from './access.guard';
import type { Actor } from './roles';

describe('global sales pause', () => {
  const sales: Actor = { kind: 'user', id: 'sales', role: 'sales_lead', scopes: [], label: 'Sales' };
  const salesKey: Actor = { kind: 'bot', id: 'sales-key', role: 'sales_lead', scopes: [], label: 'Sales key' };
  const linkedAdminKey: Actor = { kind: 'bot', id: 'admin-key', role: 'admin', scopes: [], label: 'Admin key', linkedUserId: 'sales', linkedUserRole: 'sales_lead' };
  const admin: Actor = { kind: 'user', id: 'admin', role: 'admin', scopes: [], label: 'Admin' };
  let currentActor: Actor | null;
  let stored: any;
  let guard: AccessGuard;

  function makeContext(method: string, url: string): any {
    const request = { method, originalUrl: url, actor: undefined };
    return { getHandler: () => ({}), getClass: () => ({}), switchToHttp: () => ({ getRequest: () => request }) };
  }

  beforeEach(() => {
    currentActor = sales;
    stored = null;
    const reflector = { getAllAndOverride: (key: string) => key === 'authenticatedOnly' ? true : undefined };
    const auth = { authenticate: jest.fn(async () => currentActor) };
    const settings = { findOne: jest.fn(() => ({ lean() { return this; }, exec: async () => stored })) };
    guard = new AccessGuard(reflector as any, auth as any, settings as any);
  });

  it('defaults to active when no setting exists and lets sales call API routes', async () => {
    await expect(guard.canActivate(makeContext('GET', '/api/leads'))).resolves.toBe(true);
  });

  it.each([
    ['session', sales], ['sales API key', salesKey], ['admin key linked to sales', linkedAdminKey],
  ])('applies the allowlist to %s when disabled', async (_name, actor) => {
    currentActor = actor;
    stored = { value: { salesActive: false } };
    for (const [method, path] of [
      ['GET', '/api/settings/sales-active'], ['GET', '/api/settings/contact-info'], ['GET', '/api/pricing/catalog'], ['GET', '/api/pricing/prices'],
      ['GET', '/api/pricing/surcharges'], ['GET', '/api/pricing/market-groups'], ['GET', '/api/pricing/shipping-rates'], ['GET', '/api/pricing/shipping-zones'],
      ['GET', '/api/pricing/vouchers'], ['GET', '/api/pricing/settings'], ['GET', '/api/pricing/reference'], ['GET', '/api/pricing/reference-files/a.jpg'],
      ['POST', '/api/quotes/calculate'], ['GET', '/api/templates'], ['GET', '/api/message-templates'], ['GET', '/auth/me'], ['POST', '/auth/change-password'],
    ]) await expect(guard.canActivate(makeContext(method, path))).resolves.toBe(true);
    for (const [method, path] of [
      ['GET', '/api/leads'], ['GET', '/api/leads/abc'], ['GET', '/api/leads/abc/full'], ['GET', '/api/queue'], ['GET', '/api/my-tasks'],
      ['POST', '/api/leads/abc/claim'], ['POST', '/api/leads/abc/conversations'], ['PATCH', '/api/leads/abc/status'], ['PATCH', '/api/leads/abc/note'],
      ['POST', '/api/leads/abc/quotes'], ['POST', '/api/leads/abc/orders'], ['POST', '/api/quotes'], ['GET', '/api/quotes'],
      ['PUT', '/api/pricing/prices'], ['PUT', '/api/pricing/settings'], ['POST', '/api/pricing/reference'], ['GET', '/api/assets'], ['GET', '/api/reports'],
    ]) {
      await expect(guard.canActivate(makeContext(method, path))).rejects.toMatchObject({ status: 423, response: expect.stringContaining('Sales đang tạm dừng') });
    }
  });

  it('allows admins in either state and lets sales use only the pause management exceptions', async () => {
    stored = { value: { salesActive: false } };
    currentActor = admin;
    await expect(guard.canActivate(makeContext('GET', '/api/leads'))).resolves.toBe(true);
    currentActor = sales;
    for (const [method, path] of [['GET', '/auth/me'], ['POST', '/auth/login'], ['POST', '/auth/logout'], ['POST', '/auth/change-password'], ['GET', '/api/settings/sales-active']]) {
      await expect(guard.canActivate(makeContext(method, path))).resolves.toBe(true);
    }
    await expect(guard.canActivate(makeContext('GET', '/api/leads'))).rejects.toBeInstanceOf(HttpException);
  });

  it('allows Seeding routes while Sales is paused and still blocks customer routes', async () => {
    stored = { value: { salesActive: false } };
    currentActor = sales;
    for (const [method, path] of [['GET', '/api/seeding/accounts'], ['PUT', '/api/seeding/accounts/a/ticks/2026-12-22'], ['POST', '/api/seeding/accounts/a/posts'], ['GET', '/api/vpn-check']]) {
      await expect(guard.canActivate(makeContext(method, path))).resolves.toBe(true);
    }
    await expect(guard.canActivate(makeContext('POST', '/api/leads/a/claim'))).rejects.toMatchObject({ status: 423 });
  });

  it('fails closed if the setting cannot be read', async () => {
    const brokenSettings = { findOne: () => ({ lean() { return this; }, exec: async () => { throw new Error('read failed'); } }) };
    guard = new AccessGuard({ getAllAndOverride: (key: string) => key === 'authenticatedOnly' ? true : undefined } as any, { authenticate: async () => sales } as any, brokenSettings as any);
    await expect(guard.canActivate(makeContext('GET', '/api/leads'))).rejects.toMatchObject({ status: 423 });
  });
});
