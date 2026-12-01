import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { AuthService } from './auth.service';
import { CurrentActor } from './current-actor.decorator';
import { Roles, Scopes } from './decorators';
import { CreateUserDto } from './dto/create-user.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import type { Actor } from './roles';

@Controller('users')
@Roles('admin')
@Scopes('users:manage')
export class UsersController {
  constructor(private readonly auth: AuthService) {}

  @Get('assignees')
  @Roles('admin', 'sales_lead')
  @Scopes('leads:update_status')
  assignees() {
    return this.auth.listAssignees();
  }

  @Get()
  list() {
    return this.auth.listUsers();
  }

  @Post()
  create(@Body() body: CreateUserDto, @CurrentActor() actor: Actor) {
    return this.auth.createUser(body, actor);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: UpdateUserDto, @CurrentActor() actor: Actor) {
    return this.auth.updateUser(id, body, actor);
  }

  @Post(':id/reset-password')
  resetPassword(@Param('id') id: string, @Body() body: ResetPasswordDto, @CurrentActor() actor: Actor) {
    return this.auth.resetPassword(id, body.password, actor);
  }
}
