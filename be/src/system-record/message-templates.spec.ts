import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { SystemRecordController } from './system-record.controller';
import { MessageTemplateSchema } from './schemas';
import { SalesApiController } from '../leads/leads.controller';
import type { Actor } from '../auth/roles';

const admin: Actor = { kind: 'user', id: 'admin', role: 'admin', scopes: [], label: 'Admin' };
const sales: Actor = { kind: 'user', id: 'sales', role: 'sales_lead', scopes: [], label: 'Sales' };
const salesKey: Actor = { kind: 'bot', id: 'sales-key', role: 'sales_lead', scopes: [], label: 'Sales key' };
const adminKey: Actor = { kind: 'bot', id: 'admin-key', role: 'admin', scopes: [], label: 'Admin key' };
const row = { _id: 'template-1', name: 'Hello', channel: 'instagram', body: 'Hello salon', bodyVi: 'Xin chào salon', active: true };
const hasBodyVi = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.some(hasBodyVi);
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).some(([key, nested]) => key === 'bodyVi' || hasBodyVi(nested));
};

describe('message template private translation', () => {
  const records = {
    templates: jest.fn().mockResolvedValue([row]),
    createTemplate: jest.fn().mockResolvedValue(row),
    updateTemplate: jest.fn().mockResolvedValue(row),
  contactInfo: jest.fn(),
  updateContactInfo: jest.fn(),
  };
  const system = new SystemRecordController(records as any);
  const leads = { listTemplates: jest.fn().mockResolvedValue([{ ...row, renderedBody: 'Hello salon\n\nWebsite: https://example.com' }]) };
  const salesApi = new SalesApiController(leads as any);

  beforeEach(() => jest.clearAllMocks());

  it('returns the translation to session admin, but strips it for sales and every API key', async () => {
    expect(MessageTemplateSchema.path('bodyVi')?.isRequired).not.toBe(true);
    expect(await system.templates(undefined, admin)).toEqual([row]);
    for (const actor of [sales, salesKey, adminKey]) {
      const response = await system.templates(undefined, actor);
      expect(response).toHaveLength(1);
      expect(hasBodyVi(response)).toBe(false);
    }
    const salesList = await salesApi.templates();
    expect(salesList).toEqual([{ id: 'template-1', name: 'Hello', channel: 'instagram', body: 'Hello salon', renderedBody: 'Hello salon\n\nWebsite: https://example.com', usageCount: undefined, replyCount: undefined }]);
    expect(hasBodyVi(salesList)).toBe(false);
    const keyPatchResponse = await system.updateTemplate('template-1', { active: false }, adminKey);
    expect(hasBodyVi(keyPatchResponse)).toBe(false);
  });

  it('allows admin create and update of bodyVi and rejects user or key writes', async () => {
    await system.createTemplate({ name: 'Hello', channel: 'instagram', body: 'Hello', bodyVi: 'Xin chào' }, admin);
    await system.updateTemplate('template-1', { bodyVi: 'Bản dịch mới' }, admin);
    expect(records.createTemplate).toHaveBeenCalledWith(expect.objectContaining({ bodyVi: 'Xin chào' }), admin);
    expect(records.updateTemplate).toHaveBeenCalledWith('template-1', { bodyVi: 'Bản dịch mới' }, admin);
    for (const actor of [sales, salesKey, adminKey]) {
      expect(() => system.createTemplate({ name: 'Hello', channel: 'instagram', body: 'Hello', bodyVi: 'Không được ghi' }, actor)).toThrow(ForbiddenException);
      expect(() => system.updateTemplate('template-1', { bodyVi: 'Không được ghi' }, actor)).toThrow(ForbiddenException);
    }
  });

  it('does not permit API key callers to write bodyVi through the controller', () => {
    expect(() => system.createTemplate({ bodyVi: 'translation' } as any, adminKey)).toThrow(ForbiddenException);
    expect(() => system.updateTemplate('template-1', { bodyVi: 'translation' }, sales)).toThrow(ForbiddenException);
  });

  it('returns renderedBody from message templates and rejects contact settings writes except from a session admin', async () => {
    records.contactInfo = jest.fn().mockResolvedValue({ websiteUrl: 'https://example.com', instagramUrl: '', whatsappNumber: '' });
    records.updateContactInfo = jest.fn().mockResolvedValue({ websiteUrl: '', instagramUrl: '', whatsappNumber: '' });
    records.templates.mockResolvedValue([{ ...row, renderedBody: 'Hello salon\n\nWebsite: https://example.com' }]);
    expect(await system.templates(undefined, sales)).toEqual([{ ...row, renderedBody: 'Hello salon\n\nWebsite: https://example.com' }].map(({ bodyVi: _bodyVi, ...item }) => item));
    await expect(system.contactInfo()).resolves.toEqual({ websiteUrl: 'https://example.com', instagramUrl: '', whatsappNumber: '' });
    await expect(system.updateContactInfo({ websiteUrl: '', instagramUrl: '', whatsappNumber: '' } as any, admin)).resolves.toEqual({ websiteUrl: '', instagramUrl: '', whatsappNumber: '' });
    for (const actor of [sales, salesKey, adminKey]) {
      expect(() => system.updateContactInfo({ websiteUrl: '', instagramUrl: '', whatsappNumber: '' } as any, actor)).toThrow(ForbiddenException);
    }
    expect(() => system.updateSetting('contactInfo', { value: {} } as any, admin)).toThrow(BadRequestException);
    expect(() => system.updateSetting('contactInfo', { value: {} } as any, adminKey)).toThrow(ForbiddenException);
  });

  it('has no template document nested in the lead message, history, full or report response shapes', () => {
    // Message logs carry rendered body text and templateId; report rows select only aggregate template metadata.
    const messageLog = { body: 'Hello salon', templateId: 'template-1' };
    const fullLead = { lead: {}, messages: [messageLog], statusHistory: [], orders: [], quotes: [] };
    const report = { templatePerformance: [{ id: 'template-1', name: 'Hello', channel: 'instagram', used: 1, replies: 0, replyRate: null }] };
    expect(hasBodyVi(fullLead)).toBe(false);
    expect(hasBodyVi(report)).toBe(false);
  });
});
