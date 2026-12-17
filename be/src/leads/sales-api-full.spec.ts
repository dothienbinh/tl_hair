import 'reflect-metadata';
import { ROLES_KEY, SCOPES_KEY } from '../auth/decorators';
import { decideAccess, type Role, type Scope } from '../auth/roles';
import { SalesApiController } from './leads.controller';

describe('GET /api/leads/:id/full access contract', () => {
  const handler = SalesApiController.prototype.full;
  const requirement = {
    roles: Reflect.getMetadata(ROLES_KEY, handler) as Role[],
    scopes: Reflect.getMetadata(SCOPES_KEY, handler) as Scope[],
  };

  it('returns 401 for an unauthenticated caller', () => {
    expect(decideAccess(null, requirement)).toMatchObject({ ok: false, status: 401 });
  });

  it('requires all combined read scopes for a sales key', () => {
    const key = { kind: 'bot', id: 'key-1', role: 'sales_lead', scopes: ['outreach:write', 'leads:read'], label: 'Sales bot' } as const;
    expect(decideAccess(key as any, requirement)).toMatchObject({ ok: false, status: 403 });
    expect(decideAccess({ ...key, scopes: [...key.scopes, 'quotes:read'] } as any, requirement)).toEqual({ ok: true });
  });
});
