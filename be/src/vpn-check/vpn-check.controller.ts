import { Controller, Get, Headers } from '@nestjs/common';
import { Authenticated } from '../auth/decorators';
import { CurrentActor } from '../auth/current-actor.decorator';
import type { Actor } from '../auth/roles';
import { VpnCheckService } from './vpn-check.service';

@Controller('api/vpn-check')
export class VpnCheckController {
  constructor(private readonly service: VpnCheckService) {}

  @Get()
  @Authenticated()
  check(@CurrentActor() actor: Actor, @Headers('cf-connecting-ip') clientHeader?: string | string[]) {
    return this.service.check(actor, clientHeader);
  }
}
