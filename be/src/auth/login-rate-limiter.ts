import { HttpException, HttpStatus, Injectable, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { LoginAttempt } from './schemas/login-attempt.schema';
import { createStartupIndexes } from '../migrations/startup-indexes';

export const LOGIN_FAILURE_LIMIT = 5;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

@Injectable()
export class LoginRateLimiter implements OnModuleInit {
  constructor(@InjectModel(LoginAttempt.name) private readonly attempts: Model<LoginAttempt>) {}

  async onModuleInit() {
    await createStartupIndexes([this.attempts]);
  }

  async assertAllowed(email: string, ip: string, now = new Date()) {
    const count = await this.countRecent(email, ip, now);
    if (count >= LOGIN_FAILURE_LIMIT) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Too many failed login attempts. Try again later.',
          code: 'LOGIN_RATE_LIMITED',
          error: 'Too Many Requests',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  recordFailure(email: string, ip: string, now = new Date()) {
    return this.attempts.create({ email, ip, failedAt: now });
  }

  async clear(email: string, ip: string) {
    await this.attempts.deleteMany({ email, ip }).exec();
  }

  private countRecent(email: string, ip: string, now: Date) {
    return this.attempts.countDocuments({
      email,
      ip,
      failedAt: { $gte: new Date(now.getTime() - LOGIN_WINDOW_MS) },
    }).exec();
  }
}
