import { BadRequestException } from '@nestjs/common';
import { AuthService } from './auth.service';

describe('API key disable input', () => {
  it('rejects non-string reasons with 400 before changing the key', async () => {
    const service = Object.create(AuthService.prototype) as any;
    const key = { revokedAt: null, save: jest.fn() };
    service.apiKeys = { findById: () => ({ exec: async () => key }) };
    await expect(service.disableApiKey('key-id', { kind: 'user', id: 'admin' }, { reason: 'bad' } as any)).rejects.toBeInstanceOf(BadRequestException);
    expect(key.save).not.toHaveBeenCalled();
  });

  it('unsets disabled fields in Mongo when enabling a key', async () => {
    const service = Object.create(AuthService.prototype) as any;
    const key = { _id: 'key-id', revokedAt: null, disabledAt: new Date(), keyHash: 'hash', name: 'test' };
    const updateOne = jest.fn(() => ({ exec: async () => ({ modifiedCount: 1 }) }));
    service.apiKeys = { findById: () => ({ exec: async () => key }), updateOne };
    service.apiKeyActorCache = new Map();
    service.audit = { record: jest.fn() };
    service.toApiKeySummary = jest.fn(() => ({ disabledAt: null }));
    await service.enableApiKey('key-id', { kind: 'user', id: 'admin' });
    expect(updateOne).toHaveBeenCalledWith({ _id: 'key-id' }, expect.objectContaining({ $unset: { disabledAt: 1, disabledBy: 1, disabledReason: 1 } }));
  });
});
