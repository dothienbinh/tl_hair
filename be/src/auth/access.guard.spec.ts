import 'reflect-metadata';
import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccessGuard } from './access.guard';
import { AllowDuringPasswordChange, Authenticated, Public, Roles, Scopes } from './decorators';
import type { Actor } from './roles';

class Routes {
  @Public()
  open() {}

  plain() {}

  @Authenticated()
  @AllowDuringPasswordChange()
  me() {}

  @Authenticated()
  @AllowDuringPasswordChange()
  changePassword() {}

  @Authenticated()
  vpnCheck() {}

  @Roles('admin', 'sales_lead')
  @Scopes('media:delete')
  removeMedia() {}

  @Roles('admin')
  @Scopes()
  automationOnly() {}

  @Roles('lead_finder', 'admin')
  @Scopes('leads:check')
  check() {}
}

function context(method: (...args: unknown[]) => unknown, request: Record<string, unknown> = {}): ExecutionContext {
  return {
    getHandler: () => method,
    getClass: () => Routes,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('AccessGuard', () => {
  const authenticate = jest.fn<Promise<Actor | null>, [unknown]>();
  const settings = { findOne: () => ({ lean() { return this; }, exec: async () => null }) };
  const guard = new AccessGuard(new Reflector(), { authenticate } as never, settings as never);

  beforeEach(() => authenticate.mockReset());

  it('allows a public route without a session', async () => {
    authenticate.mockResolvedValue(null);
    await expect(guard.canActivate(context(Routes.prototype.open))).resolves.toBe(true);
  });

  it('rejects a missing session and a missing role grant', async () => {
    authenticate.mockResolvedValue(null);
    await expect(guard.canActivate(context(Routes.prototype.me))).rejects.toBeInstanceOf(UnauthorizedException);

    authenticate.mockResolvedValue({ kind: 'user', id: 'a', role: 'admin', scopes: [], label: 'admin' });
    await expect(guard.canActivate(context(Routes.prototype.plain))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('denies lead_finder and viewer on delete, and allows admin and a scoped bot', async () => {
    const request: { actor?: Actor } = {};
    authenticate.mockResolvedValue({ kind: 'user', id: 'f', role: 'lead_finder', scopes: [], label: 'finder' });
    await expect(guard.canActivate(context(Routes.prototype.removeMedia, request))).rejects.toBeInstanceOf(ForbiddenException);

    authenticate.mockResolvedValue({ kind: 'user', id: 'v', role: 'viewer', scopes: [], label: 'viewer' });
    await expect(guard.canActivate(context(Routes.prototype.removeMedia, request))).rejects.toBeInstanceOf(ForbiddenException);

    authenticate.mockResolvedValue({ kind: 'user', id: 'a', role: 'admin', scopes: [], label: 'admin' });
    await expect(guard.canActivate(context(Routes.prototype.removeMedia, request))).resolves.toBe(true);
    expect(request.actor?.role).toBe('admin');

    authenticate.mockResolvedValue({
      kind: 'bot',
      id: 'k',
      role: 'sales_lead',
      scopes: ['media:delete'],
      label: 'media bot',
    });
    await expect(guard.canActivate(context(Routes.prototype.removeMedia, request))).resolves.toBe(true);

    authenticate.mockResolvedValue({
      kind: 'bot',
      id: 'k2',
      role: 'sales_lead',
      scopes: ['media:read'],
      label: 'read bot',
    });
    await expect(guard.canActivate(context(Routes.prototype.removeMedia, request))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('treats a revoked or unknown API key as anonymous and blocks bots on human-only routes', async () => {
    authenticate.mockResolvedValue(null);
    await expect(guard.canActivate(context(Routes.prototype.check))).rejects.toBeInstanceOf(UnauthorizedException);

    authenticate.mockResolvedValue({ kind: 'bot', id: 'k', role: 'admin', scopes: ['leads:read'], label: 'bot' });
    await expect(guard.canActivate(context(Routes.prototype.automationOnly))).rejects.toBeInstanceOf(ForbiddenException);

    authenticate.mockResolvedValue({ kind: 'bot', id: 'k', role: 'lead_finder', scopes: ['leads:check'], label: 'bot' });
    await expect(guard.canActivate(context(Routes.prototype.check))).resolves.toBe(true);
  });

  it('allows an authenticated API key with no scopes on authenticated-only routes', async () => {
    authenticate.mockResolvedValue({ kind: 'bot', id: 'k', keyId: 'k', role: 'sales_lead', scopes: [], label: 'sales key' });
    await expect(guard.canActivate(context(Routes.prototype.vpnCheck))).resolves.toBe(true);
  });

  it('blocks every granted route except change-password while a password change is required', async () => {
    const locked = { kind: 'user' as const, id: 'a', role: 'admin' as const, scopes: [], label: 'admin', mustChangePassword: true };
    authenticate.mockResolvedValue(locked);
    await expect(guard.canActivate(context(Routes.prototype.removeMedia))).rejects.toMatchObject({
      response: { code: 'PASSWORD_CHANGE_REQUIRED', statusCode: 403 },
    });
    await expect(guard.canActivate(context(Routes.prototype.me))).resolves.toBe(true);
    await expect(guard.canActivate(context(Routes.prototype.changePassword))).resolves.toBe(true);
    await expect(guard.canActivate(context(Routes.prototype.open))).resolves.toBe(true);
  });
});
