import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from './auth.service';
import { ALLOW_DURING_PASSWORD_CHANGE, AUTHENTICATED_ONLY, IS_PUBLIC, ROLES_KEY, SCOPES_KEY, SCOPES_ANY_KEY } from './decorators';
import { decideAccess, type Role, type Scope } from './roles';

export function passwordChangeRequiredBody() {
  return {
    statusCode: 403,
    message: 'Password change required',
    code: 'PASSWORD_CHANGE_REQUIRED',
    error: 'Forbidden',
  };
}

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const handler = context.getHandler();
    const type = context.getClass();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [handler, type]);
    const allowDuringPasswordChange = this.reflector.getAllAndOverride<boolean>(ALLOW_DURING_PASSWORD_CHANGE, [handler, type]);
    const actor = await this.auth.authenticate(context.switchToHttp().getRequest());
    const decision = decideAccess(actor, {
      isPublic,
      authenticatedOnly: this.reflector.getAllAndOverride<boolean>(AUTHENTICATED_ONLY, [handler, type]),
      roles: this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [handler, type]),
      scopes: this.reflector.getAllAndOverride<Scope[]>(SCOPES_KEY, [handler, type]),
      scopesAny: this.reflector.getAllAndOverride<Scope[]>(SCOPES_ANY_KEY, [handler, type]),
    });
    if (decision.ok === false) {
      if (decision.status === 401) throw new UnauthorizedException(decision.message);
      throw new ForbiddenException(decision.message);
    }
    if (actor?.kind === 'user' && actor.mustChangePassword && !isPublic && !allowDuringPasswordChange) {
      throw new ForbiddenException(passwordChangeRequiredBody());
    }
    if (actor) context.switchToHttp().getRequest().actor = actor;
    return true;
  }
}
