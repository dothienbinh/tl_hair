import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentActor } from '../auth/current-actor.decorator';
import { Roles, Scopes } from '../auth/decorators';
import type { Actor } from '../auth/roles';
import { SeedingService } from './seeding.service';

@Controller('api/seeding')
export class SeedingController {
  constructor(private readonly service: SeedingService) {}

  @Get('networks') @Roles('admin', 'sales_lead', 'viewer', 'lead_finder') @Scopes('seeding:read') networks() { return this.service.listNetworks(); }
  @Get('people') @Roles('admin', 'sales_lead', 'viewer', 'lead_finder') @Scopes('seeding:read') people(@CurrentActor() a: Actor) { return this.service.listPeople(a); }
  @Post('networks') @Roles('admin') createNetwork(@CurrentActor() a: Actor, @Body() b: any) { return this.service.createNetwork(a, b); }
  @Patch('networks/:id') @Roles('admin') updateNetwork(@CurrentActor() a: Actor, @Param('id') id: string, @Body() b: any) { return this.service.updateNetwork(a, id, b); }
  @Delete('networks/:id') @Roles('admin') deleteNetwork(@CurrentActor() a: Actor, @Param('id') id: string) { return this.service.deleteNetwork(a, id); }

  @Get('accounts') @Roles('admin', 'sales_lead', 'viewer', 'lead_finder') @Scopes('seeding:read') accounts(@CurrentActor() a: Actor, @Query() q: any) { return this.service.listAccounts(a, q); }
  @Post('accounts') @Roles('admin') createAccount(@CurrentActor() a: Actor, @Body() b: any) { return this.service.createAccount(a, b); }
  @Get('accounts/:id') @Roles('admin', 'sales_lead', 'viewer', 'lead_finder') @Scopes('seeding:read') account(@CurrentActor() a: Actor, @Param('id') id: string) { return this.service.getAccount(a, id); }
  @Patch('accounts/:id') @Roles('admin') updateAccount(@CurrentActor() a: Actor, @Param('id') id: string, @Body() b: any) { return this.service.updateAccount(a, id, b); }
  @Delete('accounts/:id') @Roles('admin') deleteAccount(@CurrentActor() a: Actor, @Param('id') id: string) { return this.service.deleteAccount(a, id); }
  @Post('accounts/:id/restore') @Roles('admin') restoreAccount(@CurrentActor() a: Actor, @Param('id') id: string) { return this.service.restoreAccount(a, id); }

  @Put('accounts/:id/ticks/:day') @Roles('admin', 'sales_lead') @Scopes('seeding:write') tick(@CurrentActor() a: Actor, @Param('id') id: string, @Param('day') day: string, @Body() body: { userId?: string }) { return this.service.setTick(a, id, day, body?.userId); }
  @Delete('accounts/:id/ticks/:day') @Roles('admin', 'sales_lead') @Scopes('seeding:write') untick(@CurrentActor() a: Actor, @Param('id') id: string, @Param('day') day: string, @Query('userId') userId?: string) { return this.service.removeTick(a, id, day, userId); }
  @Get('accounts/:id/ticks') @Roles('admin', 'sales_lead', 'viewer', 'lead_finder') @Scopes('seeding:read') ticks(@CurrentActor() a: Actor, @Param('id') id: string, @Query() q: any) { return this.service.getTicks(a, id, q); }
  @Get('accounts/:id/posts') @Roles('admin', 'sales_lead', 'viewer', 'lead_finder') @Scopes('seeding:read') posts(@CurrentActor() a: Actor, @Param('id') id: string, @Query() q: any) { return this.service.listPosts(a, id, q); }
  @Get('statistics/month') @Roles('admin', 'sales_lead', 'viewer', 'lead_finder') @Scopes('seeding:read') statisticsMonth(@CurrentActor() a: Actor, @Query('month') month: string) { return this.service.monthStatistics(a, month); }
  @Get('statistics/day') @Roles('admin', 'sales_lead', 'viewer', 'lead_finder') @Scopes('seeding:read') statisticsDay(@CurrentActor() a: Actor, @Query('day') day: string) { return this.service.dayStatistics(a, day); }
  @Post('accounts/:id/posts') @Roles('admin', 'sales_lead') @Scopes('seeding:write') addPost(@CurrentActor() a: Actor, @Param('id') id: string, @Body() b: any) { return this.service.addPost(a, id, b); }
  @Patch('posts/:id') @Roles('admin', 'sales_lead') @Scopes('seeding:write') updatePost(@CurrentActor() a: Actor, @Param('id') id: string, @Body() b: any) { return this.service.updatePost(a, id, b); }
  @Delete('posts/:id') @Roles('admin', 'sales_lead') @Scopes('seeding:write') deletePost(@CurrentActor() a: Actor, @Param('id') id: string) { return this.service.deletePost(a, id); }
  @Get('summary') @Roles('admin') summary(@CurrentActor() a: Actor, @Query() q: any) { return this.service.summary(a, q); }
}
