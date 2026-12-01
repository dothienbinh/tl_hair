import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { isAutomationEnabled } from '../common/automation';
import { REQUIRES_AUTOMATION } from './decorators';

@Injectable()
export class AutomationGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<boolean>(REQUIRES_AUTOMATION, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || isAutomationEnabled(this.config)) return true;
    throw new ForbiddenException(
      'Automation is disabled. This app records work done by people and external bots; it does not call Apify or post to Instagram or WhatsApp.',
    );
  }
}
