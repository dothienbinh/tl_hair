import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { normalizeHandle, normalizeProfileUrl, validUrl, validateDay } from './seeding.service';
import { createStartupIndexes } from '../migrations/startup-indexes';

describe('Seeding input rules', () => {
  it('normalizes handles and extracts a handle pasted as a profile URL', () => {
    expect(normalizeHandle(' @Some_User ')).toBe('some_user');
    expect(normalizeHandle('https://www.instagram.com/Some_User/')).toBe('some_user');
  });
  it('accepts only http/https links and validates real calendar dates', () => {
    expect(validUrl('https://example.com/post')).toBe('https://example.com/post');
    expect(() => validUrl('javascript:alert(1)')).toThrow(BadRequestException);
    expect(() => validateDay('2026-02-30')).toThrow(BadRequestException);
    expect(() => validateDay('2026-12-22')).not.toThrow();
  });
  it('normalizes profile links across scheme, www, query, hash and trailing slashes', () => {
    expect(normalizeProfileUrl(' HTTPS://WWW.Example.com/User///?x=1#bio ')).toBe('example.com/user');
    expect(normalizeProfileUrl('')).toBeUndefined();
  });
});

describe('Seeding duplicate accounts', () => {
  const makeService = (rows: any[]) => {
    const service = Object.create((require('./seeding.service') as typeof import('./seeding.service')).SeedingService.prototype) as any;
    const accounts = {
      find: jest.fn((filter: any) => ({ lean: () => ({ exec: async () => rows.filter((row) => !filter?._id?.$ne || String(row._id) !== String(filter._id.$ne)) }) })),
      create: jest.fn(async (value) => ({ _id: 'new', ...value })),
      findById: jest.fn(() => ({ lean: () => ({ exec: async () => rows[0] }) })),
    };
    Object.assign(service, { accounts, networks: { findById: () => ({ lean: () => ({ exec: async () => ({ _id: 'network-a', code: 'facebook', active: true }) }) }), exists: async () => true }, audit: { record: jest.fn() } });
    return { service, accounts };
  };
  it('blocks same normalized handle in the same network and allows it in another network', async () => {
    const row = { _id: 'old', networkId: 'network-a', handle: 'alice', deletedAt: undefined };
    const { service } = makeService([row]);
    await expect(service.assertAccountNotDuplicate('alice', 'network-a')).rejects.toBeInstanceOf(ConflictException);
    await expect(service.assertAccountNotDuplicate('alice', 'network-b')).resolves.toBeUndefined();
  });
  it('matches formatted profile links globally and includes soft-deleted account guidance', async () => {
    const row = { _id: 'old', networkId: 'network-a', handle: 'alice', profileUrl: 'http://www.example.com/Alice/?utm=x#bio', deletedAt: new Date() };
    const { service } = makeService([row]);
    try { await service.assertAccountNotDuplicate('different', 'network-b', normalizeProfileUrl('https://example.com/alice')); fail('expected duplicate'); }
    catch (error) { const response = (error as ConflictException).getResponse() as any; expect(response.code).toBe('SEEDING_DUPLICATE'); expect(response.duplicates).toEqual([{ field: 'profileUrl', account: { id: 'old', handle: 'alice', deleted: true } }]); expect(response.message).toContain('Hãy nhờ Admin khôi phục'); }
  });
  it('reports both fields, excludes self, and accepts a distinct account', async () => {
    const row = { _id: 'old', networkId: 'network-a', handle: 'alice', handleNorm: 'alice', profileUrlNorm: 'example.com/alice' };
    const { service } = makeService([row]);
    try { await service.assertAccountNotDuplicate('alice', 'network-a', 'example.com/alice'); fail('expected duplicate'); }
    catch (error) { expect(((error as ConflictException).getResponse() as any).duplicates.map((x: any) => x.field)).toEqual(['handle', 'profileUrl']); }
    await expect(service.assertAccountNotDuplicate('alice', 'network-a', 'example.com/alice', 'old')).resolves.toBeUndefined();
    await expect(service.assertAccountNotDuplicate('bob', 'network-a', 'example.com/bob')).resolves.toBeUndefined();
  });
});

describe('startup index creation', () => {
  it('logs index errors and continues initializing other models', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const failed = { collection: { name: 'broken' }, createIndexes: jest.fn().mockRejectedValue(new Error('conflict')) } as any;
    const healthy = { collection: { name: 'healthy' }, createIndexes: jest.fn().mockResolvedValue([]) } as any;
    await expect(createStartupIndexes([failed, healthy])).resolves.toBeUndefined();
    expect(failed.createIndexes).toHaveBeenCalledTimes(1);
    expect(healthy.createIndexes).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('broken; continuing startup'), expect.any(Error));
    error.mockRestore();
  });
});

describe('Seeding soft delete restore', () => {
  it('unsets deletedAt and deletedBy fields in Mongo', async () => {
    const { SeedingService } = await import('./seeding.service');
    const service = Object.create(SeedingService.prototype) as any;
    const row = { _id: '507f1f77bcf86cd799439011', deletedAt: new Date(), deletedBy: 'admin' };
    let stored: any = row;
    const updateOne = jest.fn(() => ({ exec: async () => { stored = { ...row, deletedAt: undefined, deletedBy: undefined }; return { modifiedCount: 1 }; } }));
    const findById = jest.fn(() => ({ exec: async () => stored }));
    service.accounts = { findById, updateOne };
    service.audit = { record: jest.fn() };
    await service.restoreAccount({ kind: 'user', role: 'admin', id: 'admin' }, row._id);
    expect(updateOne).toHaveBeenCalledWith({ _id: row._id }, { $unset: { deletedAt: 1, deletedBy: 1 } });
  });
  it('rejects write operations from admin bot keys', async () => {
    const { SeedingService } = await import('./seeding.service');
    const service = Object.create(SeedingService.prototype) as any;
    await expect(service.setTick({ kind: 'bot', role: 'admin', id: 'key-id' }, '507f1f77bcf86cd799439011', '2026-12-22')).rejects.toBeInstanceOf(ForbiddenException);
  });
});
