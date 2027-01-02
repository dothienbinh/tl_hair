import { generateApiKey, isApiKeyUsable, safeEqualHex, sha256 } from './api-key.util';
import { decideAccess, scopesAllowedForRole, type Actor } from './roles';

const admin: Actor = { kind: 'user', id: 'u1', role: 'admin', scopes: [], label: 'admin@tl.test' };
const sales: Actor = { kind: 'user', id: 'u2', role: 'sales_lead', scopes: [], label: 'sales@tl.test' };
const finder: Actor = { kind: 'user', id: 'u3', role: 'lead_finder', scopes: [], label: 'finder@tl.test' };
const viewer: Actor = { kind: 'user', id: 'u4', role: 'viewer', scopes: [], label: 'viewer@tl.test' };

describe('access decisions', () => {
  it('allows public routes and rejects anonymous callers', () => {
    expect(decideAccess(null, { isPublic: true })).toEqual({ ok: true });
    expect(decideAccess(null, { roles: ['admin'] })).toMatchObject({ ok: false, status: 401 });
  });

  it('denies routes that declare no role, including for admin', () => {
    expect(decideAccess(admin, {})).toMatchObject({ ok: false, status: 403 });
  });

  it('lets admin through any declared role and still denies other roles', () => {
    expect(decideAccess(admin, { roles: ['sales_lead'] })).toEqual({ ok: true });
    expect(decideAccess(finder, { roles: ['admin', 'sales_lead'] })).toMatchObject({ ok: false, status: 403 });
    expect(decideAccess(viewer, { roles: ['admin', 'sales_lead', 'lead_finder', 'viewer'] })).toEqual({ ok: true });
  });

  it('requires every scope on a bot key and ignores scopes for humans', () => {
    const bot: Actor = {
      kind: 'bot',
      id: 'k1',
      role: 'sales_lead',
      scopes: ['leads:update_status'],
      label: 'status bot',
    };
    expect(decideAccess(bot, { roles: ['sales_lead'], scopes: ['leads:update_status'] })).toEqual({ ok: true });
    expect(decideAccess(bot, { roles: ['sales_lead'], scopes: ['messages:log'] })).toMatchObject({ ok: false, status: 403 });
    expect(decideAccess(bot, { roles: ['sales_lead'] })).toMatchObject({ ok: false, status: 403 });
    expect(decideAccess(sales, { roles: ['sales_lead'], scopes: ['messages:log'] })).toEqual({ ok: true });
  });

  it('does not let an admin bot skip scopes, and does not let a lead finder delete media', () => {
    const adminBot: Actor = { kind: 'bot', id: 'k2', role: 'admin', scopes: ['leads:read'], label: 'admin bot' };
    expect(decideAccess(adminBot, { roles: ['admin'], scopes: ['media:delete'] })).toMatchObject({ ok: false, status: 403 });
    expect(decideAccess(finder, { roles: ['admin', 'sales_lead'], scopes: ['media:delete'] })).toMatchObject({ ok: false, status: 403 });
  });

  it('rejects scopes outside the role that a key is bound to', () => {
    expect(scopesAllowedForRole('lead_finder', ['leads:create', 'imports:create', 'media:delete'])).toEqual(['media:delete']);
    expect(scopesAllowedForRole('sales_lead', ['messages:log', 'quotes:write', 'orders:write'])).toEqual([]);
    expect(scopesAllowedForRole('reporter', ['reports:read', 'leads:read'])).toEqual(['leads:read']);
  });

  it('grants viewer quote read access without granting quote writes', () => {
    expect(scopesAllowedForRole('viewer', ['quotes:read'])).toEqual([]);
    expect(scopesAllowedForRole('viewer', ['quotes:write'])).toEqual(['quotes:write']);
    expect(scopesAllowedForRole('sales_lead', ['quotes:read'])).toEqual([]);
    const viewerBot: Actor = { kind: 'bot', id: 'viewer-key', role: 'viewer', scopes: ['quotes:read'], label: 'Viewer key' };
    expect(decideAccess(viewerBot, { roles: ['admin', 'sales_lead', 'viewer'], scopesAny: ['quotes:read', 'quotes:write'] })).toEqual({ ok: true });
    expect(decideAccess(viewerBot, { roles: ['admin', 'sales_lead'], scopes: ['quotes:write'] })).toMatchObject({ ok: false, status: 403 });
  });

  it('lets a reporting bot read aggregates and keeps it off lead routes', () => {
    const reporter: Actor = { kind: 'bot', id: 'k3', role: 'reporter', scopes: ['reports:read'], label: 'reports' };
    expect(decideAccess(reporter, { roles: ['admin', 'reporter'], scopes: ['reports:read'] })).toEqual({ ok: true });
    expect(decideAccess(reporter, { roles: ['admin', 'sales_lead', 'lead_finder', 'viewer'], scopes: ['leads:read'] })).toMatchObject({ ok: false, status: 403 });
  });

  it('allows Sales keys to read and write seeding only with the new scopes', () => {
    const noScope: Actor = { kind: 'bot', id: 'seed-key', role: 'sales_lead', scopes: [], label: 'Seeding bot' };
    const read: Actor = { ...noScope, scopes: ['seeding:read'] };
    const write: Actor = { ...noScope, scopes: ['seeding:write'] };
    expect(decideAccess(noScope, { roles: ['sales_lead'], scopes: ['seeding:read'] })).toMatchObject({ ok: false, status: 403 });
    expect(decideAccess(read, { roles: ['sales_lead'], scopes: ['seeding:read'] })).toEqual({ ok: true });
    expect(decideAccess(write, { roles: ['sales_lead'], scopes: ['seeding:write'] })).toEqual({ ok: true });
    expect(scopesAllowedForRole('sales_lead', ['seeding:read', 'seeding:write'])).toEqual([]);
  });

  it('requires leads:enrich in addition to outreach:write before a sales key can edit contacts', () => {
    const outreachOnly: Actor = { kind: 'bot', id: 'sales-key', role: 'sales_lead', scopes: ['outreach:write'], label: 'Sales bot' };
    const enriched: Actor = { ...outreachOnly, scopes: ['outreach:write', 'leads:enrich'] };
    const contactWrite = { roles: ['admin', 'lead_finder', 'sales_lead'] as ('admin' | 'lead_finder' | 'sales_lead')[], scopes: ['leads:enrich'] as ('leads:enrich')[] };
    expect(decideAccess(outreachOnly, contactWrite)).toMatchObject({ ok: false, status: 403 });
    expect(decideAccess(enriched, contactWrite)).toEqual({ ok: true });
    expect(decideAccess(sales, { roles: ['admin'], scopes: ['leads:enrich'] })).toMatchObject({ ok: false, status: 403 });
  });
});

describe('API key auth material', () => {
  it('stores a hash that matches the one-time secret and treats revoked keys as unusable', () => {
    const generated = generateApiKey();
    expect(generated.raw.startsWith('tlh_')).toBe(true);
    expect(generated.prefix).toBe(generated.raw.slice(0, 12));
    expect(generated.hash).toBe(sha256(generated.raw));
    expect(safeEqualHex(generated.hash, sha256(generated.raw))).toBe(true);
    expect(safeEqualHex(generated.hash, sha256('tlh_other'))).toBe(false);
    expect(isApiKeyUsable({ revokedAt: null })).toBe(true);
    expect(isApiKeyUsable({ revokedAt: new Date() })).toBe(false);
    expect(isApiKeyUsable({ revokedAt: null, disabledAt: new Date() })).toBe(false);
    expect(isApiKeyUsable(null)).toBe(false);
  });
});
