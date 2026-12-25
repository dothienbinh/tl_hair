import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException, HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { AuthService } from './auth.service';
import { Setting } from '../system-record/schemas';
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
    @InjectModel(Setting.name) private readonly settings: Model<Setting>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const handler = context.getHandler();
    const type = context.getClass();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [handler, type]);
    const allowDuringPasswordChange = this.reflector.getAllAndOverride<boolean>(ALLOW_DURING_PASSWORD_CHANGE, [handler, type]);
    const actor = await this.auth.authenticate(context.switchToHttp().getRequest());
    const request = context.switchToHttp().getRequest<{ method?: string; originalUrl?: string; url?: string }>();
    if (actor && isSalesActor(actor) && !isSalesPauseExempt(request.method ?? '', request.originalUrl ?? request.url ?? '')) {
      let salesActive = true;
      try {
        const stored = await this.settings.findOne({ key: 'salesActive' }).lean().exec();
        if (stored) salesActive = (stored.value as { salesActive?: unknown } | undefined)?.salesActive === true;
      } catch {
        salesActive = false;
      }
      if (!salesActive) throw new HttpException('Sales đang tạm dừng, vui lòng chờ admin bật lại', 423);
    }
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

function isSalesActor(actor: import('./roles').Actor) {
  return actor.role === 'sales_lead' || actor.linkedUserRole === 'sales_lead';
}

export function isSalesPauseExempt(method: string, url: string) {
  const verb = method.toUpperCase();
  const path = url.split('?')[0].replace(/^\/api\//, '/');
  if (['/auth/login', '/auth/logout', '/auth/me', '/auth/change-password'].includes(path)) return true;
  if (path === '/seeding' || path.startsWith('/seeding/')) return true;
  if (verb === 'GET' && path === '/vpn-check') return true;
  if (verb === 'POST' && path === '/leads/release-all-sales') return true;
  if (verb === 'GET' && ['/settings/sales-active', '/settings/contact-info', '/message-templates', '/templates'].includes(path)) return true;
  if (verb === 'GET' && (/^\/pricing\/(catalog|prices|surcharges|market-groups|shipping-rates|shipping-zones|vouchers|settings|reference)$/.test(path)
    || /^\/pricing\/reference-files\/[^/]+$/.test(path))) return true;
  return verb === 'POST' && path === '/quotes/calculate';
}
