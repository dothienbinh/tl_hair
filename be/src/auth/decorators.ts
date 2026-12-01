import { SetMetadata } from '@nestjs/common';
import type { Role, Scope } from './roles';

export const IS_PUBLIC = 'isPublic';
export const AUTHENTICATED_ONLY = 'authenticatedOnly';
export const ROLES_KEY = 'roles';
export const SCOPES_KEY = 'scopes';
export const REQUIRES_AUTOMATION = 'requiresAutomation';

export const Public = () => SetMetadata(IS_PUBLIC, true);
export const Authenticated = () => SetMetadata(AUTHENTICATED_ONLY, true);
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
export const Scopes = (...scopes: Scope[]) => SetMetadata(SCOPES_KEY, scopes);
export const RequiresAutomation = () => SetMetadata(REQUIRES_AUTOMATION, true);
