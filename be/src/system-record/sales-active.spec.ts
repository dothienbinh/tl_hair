import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { validateSync } from 'class-validator';
import { SystemRecordController, SalesActiveDto } from './system-record.controller';
import type { Actor } from '../auth/roles';

describe('salesActive setting', () => {
  const admin: Actor = { kind: 'user', id: 'admin', role: 'admin', scopes: [], label: 'Admin' };
  const sales: Actor = { kind: 'user', id: 'sales', role: 'sales_lead', scopes: [], label: 'Sales' };
  const salesKey: Actor = { kind: 'bot', id: 'sales-key', role: 'sales_lead', scopes: [], label: 'Sales key' };
  const adminKey: Actor = { kind: 'bot', id: 'admin-key', role: 'admin', scopes: [], label: 'Admin key' };
  const records = { salesActive: jest.fn(), updateSalesActive: jest.fn(), updateSetting: jest.fn() };
  const controller = new SystemRecordController(records as any);

  beforeEach(() => jest.clearAllMocks());

  it('returns the flag through the authenticated read endpoint', async () => {
    records.salesActive.mockResolvedValue({ salesActive: true });
    await expect(controller.salesActive()).resolves.toEqual({ salesActive: true });
  });

  it('allows only a session admin to update and rejects every generic write', async () => {
    records.updateSalesActive.mockResolvedValue({ salesActive: false });
    await expect(controller.updateSalesActive({ salesActive: false }, admin)).resolves.toEqual({ salesActive: false });
    for (const actor of [sales, salesKey, adminKey]) {
      expect(() => controller.updateSalesActive({ salesActive: false }, actor)).toThrow(ForbiddenException);
      expect(() => controller.updateSetting('salesActive', { value: { salesActive: false } }, actor)).toThrow(ForbiddenException);
    }
    expect(() => controller.updateSetting('salesActive', { value: { salesActive: false } }, admin)).toThrow(BadRequestException);
  });

  it('validates that the patch value is a boolean', () => {
    expect(validateSync(Object.assign(new SalesActiveDto(), { salesActive: false }))).toHaveLength(0);
    for (const salesActive of ['false', 0, null, undefined]) {
      expect(validateSync(Object.assign(new SalesActiveDto(), { salesActive })).length).toBeGreaterThan(0);
    }
  });
});
