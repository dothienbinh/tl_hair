import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentActor } from '../auth/current-actor.decorator';
import { Roles, Scopes } from '../auth/decorators';
import type { Actor } from '../auth/roles';
import { ImportsService } from './imports.service';

@Controller('imports')
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  @Post()
  @Roles('admin', 'lead_finder')
  @Scopes('imports:create')
  create(@Body() body: Record<string, unknown>, @CurrentActor() actor: Actor) {
    return this.imports.create(body, actor);
  }

  @Get()
  @Roles('admin')
  @Scopes('imports:read')
  list(@Query('limit') limit?: string, @Query('skip') skip?: string) {
    return this.imports.list(limit, skip);
  }

  @Post(':id/reprocess')
  @Roles('admin')
  @Scopes('imports:create')
  reprocess(@Param('id') id: string, @CurrentActor() actor: Actor) {
    return this.imports.reprocess(id, actor);
  }

  @Get(':id/raw')
  @Roles('admin')
  @Scopes('imports:read')
  raw(@Param('id') id: string) {
    return this.imports.raw(id);
  }

  @Get(':id')
  @Roles('admin')
  @Scopes('imports:read')
  one(@Param('id') id: string, @Query('offset') offset?: string, @Query('limit') limit?: string) {
    return this.imports.one(id, offset, limit);
  }
}
