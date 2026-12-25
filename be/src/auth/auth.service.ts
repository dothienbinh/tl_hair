import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import * as argon2 from 'argon2';
import { Model } from 'mongoose';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import {
  generateApiKey,
  isApiKeyUsable,
  readPresentedApiKey,
  safeEqualHex,
  sha256,
} from './api-key.util';
import { readCookie, SESSION_COOKIE } from './cookies';
import { ChangePasswordDto } from './dto/change-password.dto';
import { CreateApiKeyDto } from './dto/create-api-key.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { LoginRateLimiter } from './login-rate-limiter';
import { passwordPolicyError } from './password-policy';
import { ApiKey } from './schemas/api-key.schema';
import { Session } from './schemas/session.schema';
import { User, UserDocument } from './schemas/user.schema';
import { Actor, Role, scopesAllowedForRole } from './roles';

type HeaderMap = Record<string, string | string[] | undefined>;

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);
  private readonly apiKeyActorCache = new Map<string, { actor: Actor; expiresAt: number }>();

  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Session.name) private readonly sessions: Model<Session>,
    @InjectModel(ApiKey.name) private readonly apiKeys: Model<ApiKey>,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly loginAttempts: LoginRateLimiter,
  ) {}

  async onModuleInit() {
    await this.seedAdmin();
  }

  async authenticate(request: { headers?: HeaderMap }): Promise<Actor | null> {
    const headers = request.headers ?? {};
    const presented = readPresentedApiKey(headers);
    if (presented !== undefined) {
      if (!presented) return null;
      return this.authenticateApiKey(presented);
    }
    const cookieHeader = Array.isArray(headers.cookie)
      ? headers.cookie[0]
      : headers.cookie;
    const token = readCookie(cookieHeader, SESSION_COOKIE);
    if (!token) return null;
    return this.authenticateSession(token);
  }

  async login(email: string, password: string, ip: string) {
    const normalized = email.trim().toLowerCase();
    await this.loginAttempts.assertAllowed(normalized, ip);
    const user = await this.users
      .findOne({ email: normalized })
      .select('+passwordHash')
      .exec();
    if (
      !user?.active ||
      !user.passwordHash ||
      !(await argon2.verify(user.passwordHash, password))
    ) {
      await this.loginAttempts.recordFailure(normalized, ip);
      throw new UnauthorizedException('Authentication required');
    }
    await this.loginAttempts.clear(normalized, ip);
    const token = randomBytes(32).toString('base64url');
    const hours = this.sessionTtlHours();
    await this.sessions.create({
      tokenHash: sha256(token),
      userId: user._id.toString(),
      expiresAt: new Date(Date.now() + hours * 60 * 60 * 1000),
    });
    return { token, user: this.toProfile(user) };
  }

  async logout(cookieHeader: string | undefined) {
    const token = readCookie(cookieHeader, SESSION_COOKIE);
    if (!token) return;
    await this.sessions.deleteOne({ tokenHash: sha256(token) }).exec();
  }

  cookieOptions() {
    const sameSiteSetting = (
      this.config.get<string>('SESSION_COOKIE_SAMESITE', 'lax') ?? 'lax'
    ).toLowerCase();
    const sameSite =
      sameSiteSetting === 'none' || sameSiteSetting === 'strict'
        ? sameSiteSetting
        : 'lax';
    const secure =
      this.config.get<string>('SESSION_COOKIE_SECURE', 'false') === 'true' ||
      sameSite === 'none';
    return {
      httpOnly: true,
      secure,
      sameSite,
      path: '/',
      maxAge: this.sessionTtlHours() * 60 * 60 * 1000,
    } as const;
  }

  async profile(actor: Actor) {
    if (actor.kind === 'bot') {
      return {
        kind: 'bot' as const,
        id: actor.keyId,
        name: actor.label,
        role: actor.role,
        scopes: actor.scopes,
      };
    }
    const user = await this.users.findById(actor.id).exec();
    if (!user || !user.active)
      throw new UnauthorizedException('Authentication required');
    return this.toProfile(user);
  }

  async changePassword(
    actor: Actor,
    input: ChangePasswordDto,
    currentToken: string | undefined,
  ) {
    if (actor.kind !== 'user')
      throw new ForbiddenException('API keys cannot change a user password');
    const user = await this.users
      .findById(actor.id)
      .select('+passwordHash')
      .exec();
    if (!user?.active || !user.passwordHash)
      throw new UnauthorizedException('Authentication required');
    if (!(await argon2.verify(user.passwordHash, input.currentPassword))) {
      throw new BadRequestException('Current password is incorrect');
    }
    const policyError = passwordPolicyError(
      input.newPassword,
      input.currentPassword,
    );
    if (policyError) throw new BadRequestException(policyError);
    user.passwordHash = await argon2.hash(input.newPassword);
    user.markModified('passwordHash');
    user.mustChangePassword = false;
    await user.save();
    const currentHash = currentToken ? sha256(currentToken) : undefined;
    await this.sessions
      .deleteMany({
        userId: user._id.toString(),
        ...(currentHash ? { tokenHash: { $ne: currentHash } } : {}),
      })
      .exec();
    await this.audit.record({
      action: 'user.password_change',
      actor,
      targetType: 'user',
      targetId: user._id.toString(),
      metadata: { email: user.email },
    });
    return this.toProfile(user);
  }

  async resetPassword(id: string, input: { newPassword: string; currentPassword: string; mustChangePassword?: boolean }, actor: Actor, ip: string) {
    if (actor.kind !== 'user' || actor.role !== 'admin')
      throw new ForbiddenException('Chỉ quản trị viên đăng nhập bằng tài khoản mới được đặt lại mật khẩu');
    const bucket = `pwreset:${actor.id}`;
    await this.loginAttempts.assertAllowed(bucket, ip);
    if (id === actor.id)
      throw new BadRequestException('Bạn không thể tự đặt lại mật khẩu tại đây. Hãy dùng chức năng đổi mật khẩu.');
    const user = await this.users.findById(id).exec();
    if (!user) throw new NotFoundException('User not found');
    const admin = await this.users.findById(actor.id).select('+passwordHash').exec();
    if (!admin?.active || !admin.passwordHash)
      throw new UnauthorizedException('Authentication required');
    if (!(await argon2.verify(admin.passwordHash, input.currentPassword))) {
      await this.loginAttempts.recordFailure(bucket, ip);
      throw new ForbiddenException('Mật khẩu hiện tại không chính xác');
    }
    await this.loginAttempts.clear(bucket, ip);
    const policyError = passwordPolicyError(input.newPassword, input.currentPassword);
    if (policyError) throw new BadRequestException(policyError);
    user.passwordHash = await argon2.hash(input.newPassword);
    user.markModified('passwordHash');
    user.mustChangePassword = input.mustChangePassword ?? false;
    await user.save();
    await this.sessions.deleteMany({ userId: user._id.toString() }).exec();
    await this.audit.record({
      action: 'user.password_reset',
      actor,
      targetType: 'user',
      targetId: user._id.toString(),
      metadata: { email: user.email, mustChangePassword: user.mustChangePassword },
    });
    return { ok: true, mustChangePassword: user.mustChangePassword };
  }

  async listUsers() {
    return this.users.find().sort({ createdAt: 1 }).exec();
  }

  async createUser(input: CreateUserDto, actor: Actor) {
    if (!['admin', 'sales_lead', 'viewer'].includes(input.role)) {
      throw new BadRequestException(
        'Người dùng chỉ có thể mang vai trò Admin, Sales hoặc Chỉ xem',
      );
    }
    const email = input.email.trim().toLowerCase();
    const existing = await this.users.findOne({ email }).exec();
    if (existing)
      throw new ConflictException('A user with that email already exists');
    const user = await this.users.create({
      email,
      name: input.name.trim(),
      passwordHash: await argon2.hash(input.password),
      role: input.role,
      active: true,
      mustChangePassword: true,
    });
    await this.audit.record({
      action: 'user.create',
      actor,
      targetType: 'user',
      targetId: user._id.toString(),
      metadata: { email, role: input.role },
    });
    return user;
  }

  async updateUser(id: string, input: UpdateUserDto, actor: Actor) {
    if (input.role && !['admin', 'sales_lead', 'viewer'].includes(input.role)) {
      throw new BadRequestException(
        'Người dùng chỉ có thể mang vai trò Admin, Sales hoặc Chỉ xem',
      );
    }
    const user = await this.users.findById(id).exec();
    if (!user) throw new NotFoundException('User not found');
    await this.assertNotLastAdmin(user, input);
    if (input.name !== undefined) user.name = input.name.trim();
    if (input.role !== undefined) user.role = input.role;
    if (input.active !== undefined) user.active = input.active;
    if (input.password !== undefined) {
      user.passwordHash = await argon2.hash(input.password);
      user.markModified('passwordHash');
      user.mustChangePassword = true;
    }
    await user.save();
    if (input.active === false || input.password !== undefined) {
      await this.sessions.deleteMany({ userId: user._id.toString() }).exec();
    }
    await this.audit.record({
      action: 'user.update',
      actor,
      targetType: 'user',
      targetId: user._id.toString(),
      metadata: {
        role: user.role,
        active: user.active,
        passwordChanged: input.password !== undefined,
      },
    });
    return user;
  }

  async listApiKeys() {
    const keys = await this.apiKeys.find().sort({ createdAt: -1 }).exec();
    return keys.map((key) => this.toApiKeySummary(key));
  }

  async createApiKey(input: CreateApiKeyDto, actor: Actor) {
    if (input.linkedUserId) {
      const linkedUser = await this.users.findOne({ _id: input.linkedUserId, role: 'sales_lead', active: true }).select('_id').lean().exec();
      if (!linkedUser || input.role !== 'sales_lead') throw new BadRequestException('Chỉ khóa API Sales mới được liên kết với người dùng Sales đang hoạt động');
    }
    const rejected = scopesAllowedForRole(input.role, input.scopes);
    if (rejected.length) {
      throw new BadRequestException(
        `Scopes are not allowed for role ${input.role}: ${rejected.join(', ')}`,
      );
    }
    const generated = generateApiKey();
    const key = await this.apiKeys.create({
      name: input.name.trim(),
      prefix: generated.prefix,
      keyHash: generated.hash,
      role: input.role,
      scopes: [...new Set(input.scopes)],
      createdBy: actor.id,
      linkedUserId: input.linkedUserId,
    });
    await this.audit.record({
      action: 'api_key.create',
      actor,
      targetType: 'api_key',
      targetId: key._id.toString(),
      metadata: {
        name: key.name,
        prefix: key.prefix,
        role: key.role,
        scopes: key.scopes,
      },
    });
    return { ...this.toApiKeySummary(key), apiKey: generated.raw };
  }

  async revokeApiKey(id: string, actor: Actor) {
    const key = await this.apiKeys.findById(id).exec();
    if (!key) throw new NotFoundException('API key not found');
    this.apiKeyActorCache.delete(key.keyHash);
    if (!key.revokedAt) {
      key.revokedAt = new Date();
      await key.save();
      await this.audit.record({
        action: 'api_key.revoke',
        actor,
        targetType: 'api_key',
        targetId: key._id.toString(),
        metadata: { name: key.name, prefix: key.prefix },
      });
    }
    return this.toApiKeySummary(key);
  }

  async disableApiKey(id: string, actor: Actor, reason?: string) {
    const key = await this.apiKeys.findById(id).exec();
    if (!key) throw new NotFoundException('Không tìm thấy key');
    if (key.revokedAt) throw new ConflictException('Key đã thu hồi');
    if (reason !== undefined && typeof reason !== 'string') throw new BadRequestException('Lý do phải là chuỗi');
    if (reason !== undefined && reason.length > 200) throw new BadRequestException('Lý do tối đa 200 ký tự');
    if (!key.disabledAt) {
      key.disabledAt = new Date();
      key.disabledBy = actor.id;
      key.disabledReason = reason?.trim() || undefined;
      await key.save();
      this.apiKeyActorCache.delete(key.keyHash);
      await this.audit.record({ action: 'api_key.disable', actor, targetType: 'api_key', targetId: key._id.toString(), metadata: { name: key.name, reason: key.disabledReason } });
    }
    return this.toApiKeySummary(key);
  }

  async enableApiKey(id: string, actor: Actor) {
    const key = await this.apiKeys.findById(id).exec();
    if (!key) throw new NotFoundException('Không tìm thấy key');
    if (key.revokedAt) throw new ConflictException('Key đã thu hồi');
    if (key.disabledAt) {
      await this.apiKeys.updateOne({ _id: key._id }, { $unset: { disabledAt: 1, disabledBy: 1, disabledReason: 1 }, $set: { enabledAt: new Date(), enabledBy: actor.id } }).exec();
      key.disabledAt = undefined;
      key.disabledBy = undefined;
      key.disabledReason = undefined;
      key.enabledAt = new Date();
      key.enabledBy = actor.id;
      this.apiKeyActorCache.delete(key.keyHash);
      await this.audit.record({ action: 'api_key.enable', actor, targetType: 'api_key', targetId: key._id.toString(), metadata: { name: key.name } });
    }
    return this.toApiKeySummary(key);
  }

  async regenerateApiKey(id: string, actor: Actor) {
    const key = await this.apiKeys.findById(id).exec();
    if (!key) throw new NotFoundException('API key not found');
    if (!key.revokedAt) await this.revokeApiKey(id, actor);
    return this.createApiKey(
      { name: key.name, role: key.role, scopes: key.scopes, linkedUserId: key.linkedUserId },
      actor,
    );
  }

  private async seedAdmin() {
    const email = this.config.get<string>('ADMIN_EMAIL')?.trim().toLowerCase();
    const password = this.config.get<string>('ADMIN_PASSWORD');
    if (!email || !password) {
      this.logger.warn(
        'ADMIN_EMAIL or ADMIN_PASSWORD is empty, so no admin user was seeded.',
      );
      return;
    }
    const existing = await this.users.findOne({ email }).exec();
    if (existing) return;
    await this.users.create({
      email,
      name: this.config.get<string>('ADMIN_NAME', 'Admin')?.trim() || 'Admin',
      passwordHash: await argon2.hash(password),
      role: 'admin' satisfies Role,
      active: true,
      mustChangePassword: false,
    });
    this.logger.log(`Seeded admin user ${email}`);
  }

  private async authenticateSession(token: string): Promise<Actor | null> {
    const session = await this.sessions
      .findOne({ tokenHash: sha256(token) })
      .exec();
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      if (session) await this.sessions.deleteOne({ _id: session._id }).exec();
      return null;
    }
    const user = await this.users.findById(session.userId).exec();
    if (!user?.active) return null;
    return {
      kind: 'user',
      id: user._id.toString(),
      role: user.role,
      scopes: [],
      label: user.name?.trim() || user.email,
      mustChangePassword: Boolean(user.mustChangePassword),
    };
  }

  private async authenticateApiKey(presented: string): Promise<Actor | null> {
    const presentedHash = sha256(presented);
    // Read the persisted status even on cache hits so disable takes effect across instances.
    const status = await this.apiKeys.findOne({ keyHash: presentedHash }).select('revokedAt disabledAt').lean().exec();
    if (status?.disabledAt && !status.revokedAt) throw new UnauthorizedException({ statusCode: 401, code: 'KEY_DISABLED', message: 'Key đã bị tắt, vui lòng liên hệ admin' });
    if (!status || status.revokedAt) { this.apiKeyActorCache.delete(presentedHash); return null; }
    const cached = this.apiKeyActorCache.get(presentedHash);
    if (cached && cached.expiresAt > Date.now()) return cached.actor;
    if (cached) this.apiKeyActorCache.delete(presentedHash);
    const key = await this.apiKeys
      .findOne({ keyHash: presentedHash })
      .exec();
    if (
      !key ||
      !isApiKeyUsable(key) ||
      !safeEqualHex(key.keyHash, presentedHash)
    )
      return null;
    key.lastUsedAt = new Date();
    await key.save();
    await this.audit.record({
      action: 'api_key.use',
      actor: {
        kind: 'bot',
        id: key._id.toString(),
        keyId: key._id.toString(),
        role: key.role,
        scopes: key.scopes,
        label: key.name,
      },
      targetType: 'api_key',
      targetId: key._id.toString(),
      metadata: { scopes: key.scopes },
    });
    const linkedUser = key.linkedUserId ? await this.users.findById(key.linkedUserId).select('name role').lean().exec() : null;
    const result: Actor = {
      kind: 'bot',
      id: key._id.toString(),
      keyId: key._id.toString(),
      role: key.role,
      scopes: key.scopes,
      label: key.name,
      linkedUserId: key.linkedUserId,
      linkedUserLabel: linkedUser?.name,
      linkedUserRole: linkedUser?.role,
    };
    this.apiKeyActorCache.set(presentedHash, { actor: result, expiresAt: Date.now() + 60_000 });
    return result;
  }

  private async assertNotLastAdmin(user: UserDocument, input: UpdateUserDto) {
    const nextRole = input.role ?? user.role;
    const nextActive = input.active ?? user.active;
    const remainsAdmin = nextRole === 'admin' && nextActive;
    if (user.role === 'admin' && user.active && !remainsAdmin) {
      const admins = await this.users
        .countDocuments({ role: 'admin', active: true })
        .exec();
      if (admins <= 1)
        throw new BadRequestException('Cannot remove the last active admin');
    }
  }

  private toProfile(user: UserDocument) {
    return {
      kind: 'user' as const,
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
      mustChangePassword: Boolean(user.mustChangePassword),
    };
  }

  private toApiKeySummary(
    key: ApiKey & { _id: { toString(): string }; createdAt?: Date },
  ) {
    return {
      id: key._id.toString(),
      name: key.name,
      prefix: key.prefix,
      role: key.role,
      scopes: key.scopes,
      createdBy: key.createdBy,
      createdAt: key.createdAt,
      revokedAt: key.revokedAt ?? null,
      lastUsedAt: key.lastUsedAt ?? null,
      disabledAt: key.disabledAt ?? null,
      disabledReason: key.disabledReason ?? null,
    };
  }

  private sessionTtlHours() {
    const hours = Number(this.config.get<string>('SESSION_TTL_HOURS', '168'));
    return Number.isFinite(hours) && hours > 0 ? hours : 168;
  }
}
