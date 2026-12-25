import { AuthService } from './auth.service';
import { sha256 } from './api-key.util';

describe('disabled API key authentication', () => {
  function service(status: any) {
    const instance = Object.create(AuthService.prototype) as any;
    instance.apiKeyActorCache = new Map();
    instance.apiKeys = { findOne: jest.fn(() => ({ select: () => ({ lean: () => ({ exec: async () => status }) }) })) };
    instance.audit = { record: jest.fn() };
    return instance;
  }
  it('returns KEY_DISABLED before updating last-used or accepting a cached actor', async () => {
    const instance = service({ disabledAt: new Date(), revokedAt: null });
    const raw = 'tlh_disabled_test';
    instance.apiKeyActorCache.set(sha256(raw), { actor: { kind: 'bot' }, expiresAt: Date.now() + 60_000 });
    await expect(instance.authenticateApiKey(raw)).rejects.toMatchObject({ response: { statusCode: 401, code: 'KEY_DISABLED', message: 'Key đã bị tắt, vui lòng liên hệ admin' } });
    expect(instance.apiKeys.findOne).toHaveBeenCalledTimes(1);
    expect(instance.audit.record).not.toHaveBeenCalled();
  });
  it('keeps invalid and revoked keys on the legacy unauthenticated path', async () => {
    expect(await service(null).authenticateApiKey('tlh_missing')).toBeNull();
    expect(await service({ revokedAt: new Date() }).authenticateApiKey('tlh_revoked')).toBeNull();
  });
});
