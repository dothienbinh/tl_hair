export const ROLES = ['admin', 'sales_lead', 'lead_finder', 'viewer', 'reporter'] as const;
export type Role = (typeof ROLES)[number];

export const SCOPES = [
  'leads:create',
  'leads:check',
  'leads:read',
  'leads:update_status',
  'leads:enrich',
  'messages:log',
  'media:read',
  'media:upload',
  'media:mark_posted',
  'media:delete',
  'media:write',
  'users:manage',
  'keys:manage',
  'export:leads',
  'imports:create',
  'imports:read',
  'quotes:write',
  'quotes:read',
  'pricing:write',
  'orders:write',
  'leads:do_not_contact',
  'reports:read',
  'crawl:write',
  'outreach:write',
  'stats:read',
  'notes:read',
  'notes:write',
  'seeding:read',
  'seeding:write',
] as const;
export type Scope = (typeof SCOPES)[number];

export const ROLE_SCOPES: Record<Role, readonly Scope[]> = {
  admin: SCOPES,
  sales_lead: [
    'leads:read',
    'leads:update_status',
    'messages:log',
      'media:read',
    'media:upload',
    'media:mark_posted',
    'media:write',
    'media:delete',
    'export:leads',
    'quotes:write',
    'quotes:read',
    'orders:write',
    'leads:do_not_contact',
    'outreach:write',
    'notes:read',
    'seeding:read',
    'seeding:write',
  ],
  lead_finder: ['leads:create', 'leads:check', 'leads:read', 'leads:enrich', 'imports:create', 'crawl:write', 'notes:read', 'seeding:read'],
  viewer: ['leads:read', 'media:read', 'quotes:read'],
  reporter: ['reports:read', 'stats:read'],
};

export type Actor = {
  kind: 'user' | 'bot';
  id: string;
  role: Role;
  scopes: Scope[];
  label: string;
  keyId?: string;
  linkedUserId?: string;
  linkedUserLabel?: string;
  linkedUserRole?: Role;
  mustChangePassword?: boolean;
};

export type AccessRequirement = {
  isPublic?: boolean;
  authenticatedOnly?: boolean;
  roles?: Role[];
  scopes?: Scope[];
  scopesAny?: Scope[];
};

export type AccessDecision =
  | { ok: true }
  | { ok: false; status: 401 | 403; message: string };

export function scopesAllowedForRole(role: Role, scopes: readonly Scope[]): Scope[] {
  const allowed = new Set<string>(ROLE_SCOPES[role]);
  return scopes.filter((scope) => !allowed.has(scope));
}

/**
 * Deny by default. A route with no role metadata is forbidden, including for admin.
 * Admin bypasses the role list when one is declared. Bot keys must also carry every
 * required scope; human sessions are authorized by role alone.
 */
export function decideAccess(actor: Actor | null, requirement: AccessRequirement): AccessDecision {
  if (requirement.isPublic) return { ok: true };
  if (!actor) return { ok: false, status: 401, message: 'Yêu cầu xác thực' };
  if (requirement.authenticatedOnly) return { ok: true };

  const roles = requirement.roles ?? [];
  if (roles.length === 0) {
    return { ok: false, status: 403, message: 'Thao tác này chưa được cấp cho vai trò nào' };
  }
  if (actor.role !== 'admin' && !roles.includes(actor.role)) {
    return { ok: false, status: 403, message: 'Vai trò không được phép thực hiện thao tác này' };
  }
  if (actor.kind === 'bot') {
    const scopes = requirement.scopes ?? [];
    const grants = new Set(actor.scopes);
    if (grants.has('media:write')) { grants.add('media:read'); grants.add('media:upload'); grants.add('media:mark_posted'); }
    const anyScopes = requirement.scopesAny ?? [];
    if (scopes.length === 0 && anyScopes.length === 0 || scopes.some((scope) => !grants.has(scope))
      || anyScopes.length > 0 && !anyScopes.some((scope) => grants.has(scope))) {
      return { ok: false, status: 403, message: 'Khóa API thiếu quyền cần thiết' };
    }
  }
  return { ok: true };
}
