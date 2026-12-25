import { ForbiddenException } from '@nestjs/common';
import { LeadsController } from './leads.controller';
import { LeadsService } from './leads.service';
import type { Actor } from '../auth/roles';

describe('release all sales leads', () => {
  const admin: Actor = { kind: 'user', id: 'admin', role: 'admin', scopes: [], label: 'Admin' };
  const sales: Actor = { kind: 'user', id: 'sales', role: 'sales_lead', scopes: [], label: 'Sales' };
  const salesKey: Actor = { kind: 'bot', id: 'key-sales', role: 'sales_lead', scopes: ['leads:update_status'], label: 'Sales key' };
  const adminKey: Actor = { kind: 'bot', id: 'key-admin', role: 'admin', scopes: ['leads:update_status'], label: 'Admin key' };

  it('accepts only an admin session', () => {
    const controller = new LeadsController({ releaseAllSales: jest.fn() } as any);
    expect(() => controller.releaseAllSales(sales)).toThrow(ForbiddenException);
    expect(() => controller.releaseAllSales(salesKey)).toThrow(ForbiddenException);
    expect(() => controller.releaseAllSales(adminKey)).toThrow(ForbiddenException);
  });

  it('unsets all sales ownership and hold fields, returns count and writes audit without touching other collections', async () => {
    const leadModel = { updateMany: jest.fn().mockReturnValue({ exec: async () => ({ modifiedCount: 2 }) }) };
    const userModel = { find: jest.fn().mockReturnValue({ select() { return this; }, lean() { return this; }, exec: async () => [{ _id: 'sales-1' }, { _id: 'sales-2' }] }) };
    const apiKeyModel = { find: jest.fn().mockReturnValue({ select() { return this; }, lean() { return this; }, exec: async () => [{ _id: 'key-1' }] }) };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const service = Object.create(LeadsService.prototype) as any;
    service.leadModel = leadModel;
    service.userModel = userModel;
    service.apiKeyModel = apiKeyModel;
    service.audit = audit;

    await expect(service.releaseAllSales(admin)).resolves.toEqual({ releasedCount: 2 });
    expect(apiKeyModel.find).toHaveBeenCalledWith({ $or: [{ role: 'sales_lead' }, { linkedUserId: { $in: ['sales-1', 'sales-2'] } }] });
    expect(leadModel.updateMany).toHaveBeenCalledWith({ $or: [
      { ownerId: { $in: ['sales-1', 'sales-2', 'key-1'] } },
      { assignedTo: { $in: ['sales-1', 'sales-2', 'key-1'] } },
      { holdBy: { $in: ['sales-1', 'sales-2', 'key-1'] } },
    ] }, { $unset: {
      ownerId: 1, ownerLabel: 1, assignedTo: 1, assignedToLabel: 1, holdBy: 1, holdByLabel: 1, holdUntil: 1, holdClaimedAt: 1,
    } });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'lead.release_all_sales', metadata: { releasedCount: 2 } }));
    expect(leadModel.updateMany.mock.calls[0][1].$unset).not.toHaveProperty('status');
    expect(leadModel.updateMany.mock.calls[0][1].$unset).not.toHaveProperty('contacted_by');
  });
});
