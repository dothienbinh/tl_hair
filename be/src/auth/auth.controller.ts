import { Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { clientAddress } from './client-ip';
import { AllowDuringPasswordChange, Authenticated, Public } from './decorators';
import { CurrentActor } from './current-actor.decorator';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { readCookie, SESSION_COOKIE } from './cookies';
import type { Actor } from './roles';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  async login(@Body() body: LoginDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const result = await this.auth.login(body.email, body.password, clientAddress(request));
    response.cookie(SESSION_COOKIE, result.token, this.auth.cookieOptions());
    return { user: result.user };
  }

  @Authenticated()
  @AllowDuringPasswordChange()
  @Post('change-password')
  changePassword(@Body() body: ChangePasswordDto, @CurrentActor() actor: Actor, @Req() request: Request) {
    return this.auth.changePassword(actor, body, readCookie(request.headers.cookie, SESSION_COOKIE)).then((user) => ({ user }));
  }

  @Public()
  @Post('logout')
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(request.headers.cookie);
    response.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  }

  @Authenticated()
  @AllowDuringPasswordChange()
  @Get('me')
  me(@CurrentActor() actor: Actor) {
    return this.auth.profile(actor);
  }
}
