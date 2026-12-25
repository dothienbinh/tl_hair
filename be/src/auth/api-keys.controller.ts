import { Body, Controller, ForbiddenException, Get, Param, Post } from '@nestjs/common';
import { AuthService } from './auth.service';
import { CurrentActor } from './current-actor.decorator';
import { Roles, Scopes } from './decorators';
import { CreateApiKeyDto } from './dto/create-api-key.dto';
import type { Actor } from './roles';

@Controller('api-keys')
@Roles('admin')
@Scopes('keys:manage')
export class ApiKeysController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  list() {
    return this.auth.listApiKeys();
  }

  @Post()
  create(@Body() body: CreateApiKeyDto, @CurrentActor() actor: Actor) {
    return this.auth.createApiKey(body, actor);
  }

  @Post(':id/revoke')
  revoke(@Param('id') id: string, @CurrentActor() actor: Actor) {
    return this.auth.revokeApiKey(id, actor);
  }

  @Post(':id/disable')
  disable(@Param('id') id: string, @Body() body: { reason?: unknown } = {}, @CurrentActor() actor: Actor) {
    this.assertSessionAdmin(actor);
    return this.auth.disableApiKey(id, actor, body?.reason as string | undefined);
  }

  @Post(':id/enable')
  enable(@Param('id') id: string, @CurrentActor() actor: Actor) {
    this.assertSessionAdmin(actor);
    return this.auth.enableApiKey(id, actor);
  }

  private assertSessionAdmin(actor: Actor) {
    if (actor.kind !== 'user' || actor.role !== 'admin') throw new ForbiddenException();
  }

  @Post(':id/regenerate')
  regenerate(@Param('id') id: string, @CurrentActor() actor: Actor) {
    return this.auth.regenerateApiKey(id, actor);
  }
}
