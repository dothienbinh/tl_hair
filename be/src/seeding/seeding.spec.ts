import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { normalizeHandle, validUrl, validateDay } from './seeding.service';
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
