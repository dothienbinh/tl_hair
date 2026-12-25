import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { validateSync } from 'class-validator';
import { SystemRecordController, SalesActiveDto } from './system-record.controller';
import { SystemRecordService } from './system-record.service';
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

  describe('server side release on pause', () => {
    const settingExec = jest.fn();
    const settingModel = { findOneAndUpdate: jest.fn(() => ({ exec: settingExec })) };
    const leads = { releaseAllSales: jest.fn() };
    const audit = { record: jest.fn() };
    const service = new SystemRecordService({} as any, {} as any, {} as any, settingModel as any, {} as any, leads as any, audit as any);

    beforeEach(() => {
      jest.clearAllMocks();
      settingExec.mockResolvedValue({});
      audit.record.mockResolvedValue(undefined);
    });

    it('persists false then reuses releaseAllSales and returns the count', async () => {
      leads.releaseAllSales.mockResolvedValue({ releasedCount: 3 });
      await expect(service.updateSalesActive(false, admin)).resolves.toEqual({ salesActive: false, releasedCount: 3 });
      expect(settingModel.findOneAndUpdate).toHaveBeenCalledWith({ key: 'salesActive' }, expect.objectContaining({ $set: { value: { salesActive: false } } }), expect.any(Object));
      expect(leads.releaseAllSales).toHaveBeenCalledWith(admin);
    });

    it('releases again when false is set while already false', async () => {
      leads.releaseAllSales.mockResolvedValue({ releasedCount: 1 });
      await expect(service.updateSalesActive(false, admin)).resolves.toEqual({ salesActive: false, releasedCount: 1 });
      expect(leads.releaseAllSales).toHaveBeenCalledTimes(1);
    });

    it('does not release when enabled and keeps the old response shape', async () => {
      await expect(service.updateSalesActive(true, admin)).resolves.toEqual({ salesActive: true });
      expect(leads.releaseAllSales).not.toHaveBeenCalled();
    });

    it('rejects if release fails so the response never reports a successful release', async () => {
      leads.releaseAllSales.mockRejectedValue(new Error('release failed'));
      await expect(service.updateSalesActive(false, admin)).rejects.toThrow('release failed');
    });
  });
});
