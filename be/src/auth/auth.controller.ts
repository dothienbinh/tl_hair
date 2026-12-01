import { Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { Authenticated, Public } from './decorators';
import { CurrentActor } from './current-actor.decorator';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { SESSION_COOKIE } from './cookies';
import type { Actor } from './roles';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  async login(@Body() body: LoginDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.login(body.email, body.password);
    response.cookie(SESSION_COOKIE, result.token, this.auth.cookieOptions());
    return { user: result.user };
  }

  @Public()
  @Post('logout')
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(request.headers.cookie);
    response.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  }

  @Authenticated()
  @Get('me')
  me(@CurrentActor() actor: Actor) {
    return this.auth.profile(actor);
  }

  @Authenticated()
  @Post('password')
  changePassword(@Body() body: ChangePasswordDto, @CurrentActor() actor: Actor) {
    return this.auth.changePassword(actor, body.currentPassword, body.newPassword);
  }
}
