import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditModule } from '../audit/audit.module';
import { AccessGuard } from './access.guard';
import { ApiKeysController } from './api-keys.controller';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AutomationGuard } from './automation.guard';
import { LoginRateLimiter } from './login-rate-limiter';
import { ApiKey, ApiKeySchema } from './schemas/api-key.schema';
import { LoginAttempt, LoginAttemptSchema } from './schemas/login-attempt.schema';
import { Session, SessionSchema } from './schemas/session.schema';
import { User, UserSchema } from './schemas/user.schema';
import { UsersController } from './users.controller';
import { Setting, SettingSchema } from '../system-record/schemas';

@Module({
  imports: [
    AuditModule,
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Session.name, schema: SessionSchema },
      { name: ApiKey.name, schema: ApiKeySchema },
      { name: LoginAttempt.name, schema: LoginAttemptSchema },
      { name: Setting.name, schema: SettingSchema },
    ]),
  ],
  controllers: [AuthController, UsersController, ApiKeysController],
  providers: [
    AuthService,
    LoginRateLimiter,
    { provide: APP_GUARD, useClass: AccessGuard },
    { provide: APP_GUARD, useClass: AutomationGuard },
  ],
  exports: [AuthService],
})
export class AuthModule {}
