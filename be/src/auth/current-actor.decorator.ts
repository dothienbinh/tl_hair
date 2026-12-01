import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Actor } from './roles';

export const CurrentActor = createParamDecorator((_data: unknown, context: ExecutionContext): Actor => {
  return context.switchToHttp().getRequest().actor;
});
