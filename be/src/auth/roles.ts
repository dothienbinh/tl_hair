export const ROLES = ['admin', 'sales_lead', 'lead_finder', 'viewer', 'reporter'] as const;
export type Role = (typeof ROLES)[number];

export const SCOPES = [
  'leads:create',
  'leads:check',
  'leads:read',
  'leads:update_status',
  'leads:enrich',
  'messages:log',
  'followups:schedule',
  'media:read',
  'media:upload',
  'media:mark_posted',
  'media:delete',
  'users:manage',
  'keys:manage',
  'export:leads',
  'imports:create',
  'imports:read',
  'quotes:write',
  'orders:write',
  'leads:do_not_contact',
  'reports:read',
  'crawl:write',
  'notes:read',
  'notes:write',
] as const;
export type Scope = (typeof SCOPES)[number];

export const ROLE_SCOPES: Record<Role, readonly Scope[]> = {
  admin: SCOPES,
  sales_lead: [
    'leads:read',
    'leads:update_status',
    'messages:log',
    'followups:schedule',
    'media:read',
    'media:upload',
    'media:mark_posted',
    'media:delete',
    'export:leads',
    'quotes:write',
    'orders:write',
    'leads:do_not_contact',
  ],
  lead_finder: ['leads:create', 'leads:check', 'leads:read', 'leads:enrich', 'imports:create', 'crawl:write', 'notes:read'],
  viewer: ['leads:read', 'media:read'],
  reporter: ['reports:read'],
};

export type Actor = {
  kind: 'user' | 'bot';
  id: string;
  role: Role;
  scopes: Scope[];
  label: string;
  keyId?: string;
  mustChangePassword?: boolean;
};

export type AccessRequirement = {
  isPublic?: boolean;
  authenticatedOnly?: boolean;
  roles?: Role[];
  scopes?: Scope[];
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
  if (!actor) return { ok: false, status: 401, message: 'Authentication required' };
  if (requirement.authenticatedOnly) return { ok: true };

  const roles = requirement.roles ?? [];
  if (roles.length === 0) {
    return { ok: false, status: 403, message: 'This route is not granted to any role' };
  }
  if (actor.role !== 'admin' && !roles.includes(actor.role)) {
    return { ok: false, status: 403, message: 'Role is not allowed to perform this action' };
  }
  if (actor.kind === 'bot') {
    const scopes = requirement.scopes ?? [];
    if (scopes.length === 0 || scopes.some((scope) => !actor.scopes.includes(scope))) {
      return { ok: false, status: 403, message: 'API key is missing the required scope' };
    }
  }
  return { ok: true };
}
