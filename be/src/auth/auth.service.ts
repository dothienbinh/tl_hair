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
import { generateApiKey, isApiKeyUsable, readPresentedApiKey, safeEqualHex, sha256 } from './api-key.util';
import { readCookie, SESSION_COOKIE } from './cookies';
import { CreateApiKeyDto } from './dto/create-api-key.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { ApiKey } from './schemas/api-key.schema';
import { Session } from './schemas/session.schema';
import { User, UserDocument } from './schemas/user.schema';
import { Actor, Role, scopesAllowedForRole } from './roles';

type HeaderMap = Record<string, string | string[] | undefined>;

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Session.name) private readonly sessions: Model<Session>,
    @InjectModel(ApiKey.name) private readonly apiKeys: Model<ApiKey>,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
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
    const cookieHeader = Array.isArray(headers.cookie) ? headers.cookie[0] : headers.cookie;
    const token = readCookie(cookieHeader, SESSION_COOKIE);
    if (!token) return null;
    return this.authenticateSession(token);
  }

  async login(email: string, password: string) {
    const user = await this.users.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash').exec();
    if (!user?.active || !user.passwordHash || !(await argon2.verify(user.passwordHash, password))) {
      throw new UnauthorizedException('Authentication required');
    }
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
    const sameSiteSetting = (this.config.get<string>('SESSION_COOKIE_SAMESITE', 'lax') ?? 'lax').toLowerCase();
    const sameSite = sameSiteSetting === 'none' || sameSiteSetting === 'strict' ? sameSiteSetting : 'lax';
    const secure = this.config.get<string>('SESSION_COOKIE_SECURE', 'false') === 'true' || sameSite === 'none';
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
      return { kind: 'bot' as const, id: actor.keyId, name: actor.label, role: actor.role, scopes: actor.scopes };
    }
    const user = await this.users.findById(actor.id).exec();
    if (!user || !user.active) throw new UnauthorizedException('Authentication required');
    return this.toProfile(user);
  }

  async changePassword(actor: Actor, currentPassword: string, newPassword: string) {
    if (actor.kind !== 'user') throw new ForbiddenException('Only a signed-in user can change a password');
    const user = await this.users.findById(actor.id).select('+passwordHash').exec();
    if (!user?.active || !user.passwordHash || !(await argon2.verify(user.passwordHash, currentPassword))) {
      throw new UnauthorizedException('Authentication required');
    }
    if (await argon2.verify(user.passwordHash, newPassword)) {
      throw new BadRequestException('New password must be different');
    }
    user.passwordHash = await argon2.hash(newPassword);
    await user.save();
    await this.audit.record({
      action: 'user.password',
      actor,
      targetType: 'user',
      targetId: user._id.toString(),
    });
    return { ok: true };
  }

  async listUsers() {
    return this.users.find().sort({ createdAt: 1 }).exec();
  }

  async listAssignees() {
    const users = await this.users.find({ active: true }).sort({ name: 1 }).exec();
    return users.map((user) => ({
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
    }));
  }

  async createUser(input: CreateUserDto, actor: Actor) {
    const email = input.email.trim().toLowerCase();
    const existing = await this.users.findOne({ email }).exec();
    if (existing) throw new ConflictException('A user with that email already exists');
    const user = await this.users.create({
      email,
      name: input.name.trim(),
      passwordHash: await argon2.hash(input.password),
      role: input.role,
      active: true,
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
    const user = await this.users.findById(id).exec();
    if (!user) throw new NotFoundException('User not found');
    await this.assertNotLastAdmin(user, input);
    if (input.name !== undefined) user.name = input.name.trim();
    if (input.role !== undefined) user.role = input.role;
    if (input.active !== undefined) user.active = input.active;
    if (input.password !== undefined) user.passwordHash = await argon2.hash(input.password);
    await user.save();
    if (input.active === false) {
      await this.sessions.deleteMany({ userId: user._id.toString() }).exec();
    }
    await this.audit.record({
      action: 'user.update',
      actor,
      targetType: 'user',
      targetId: user._id.toString(),
      metadata: { role: user.role, active: user.active, passwordChanged: input.password !== undefined },
    });
    return user;
  }

  async listApiKeys() {
    const keys = await this.apiKeys.find().sort({ createdAt: -1 }).exec();
    return keys.map((key) => this.toApiKeySummary(key));
  }

  async createApiKey(input: CreateApiKeyDto, actor: Actor) {
    const rejected = scopesAllowedForRole(input.role, input.scopes);
    if (rejected.length) {
      throw new BadRequestException(`Scopes are not allowed for role ${input.role}: ${rejected.join(', ')}`);
    }
    const generated = generateApiKey();
    const key = await this.apiKeys.create({
      name: input.name.trim(),
      prefix: generated.prefix,
      keyHash: generated.hash,
      role: input.role,
      scopes: [...new Set(input.scopes)],
      createdBy: actor.id,
    });
    await this.audit.record({
      action: 'api_key.create',
      actor,
      targetType: 'api_key',
      targetId: key._id.toString(),
      metadata: { name: key.name, prefix: key.prefix, role: key.role, scopes: key.scopes },
    });
    return { ...this.toApiKeySummary(key), apiKey: generated.raw };
  }

  async revokeApiKey(id: string, actor: Actor) {
    const key = await this.apiKeys.findById(id).exec();
    if (!key) throw new NotFoundException('API key not found');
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

  async resolveAssignee(assignedTo: string) {
    const value = assignedTo.trim();
    if (!value) throw new BadRequestException('assignedTo is required');
    const query = value.includes('@') ? { email: value.toLowerCase() } : { _id: value };
    const user = await this.users.findOne({ ...query, active: true }).exec();
    if (!user) throw new BadRequestException('assignedTo must be an active user id or email');
    return { id: user._id.toString(), label: user.name };
  }

  private async seedAdmin() {
    const email = this.config.get<string>('ADMIN_EMAIL')?.trim().toLowerCase();
    const password = this.config.get<string>('ADMIN_PASSWORD');
    if (!email || !password) {
      this.logger.warn('ADMIN_EMAIL or ADMIN_PASSWORD is empty, so no admin user was seeded.');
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
    });
    this.logger.log(`Seeded admin user ${email}`);
  }

  private async authenticateSession(token: string): Promise<Actor | null> {
    const session = await this.sessions.findOne({ tokenHash: sha256(token) }).exec();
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
      label: user.email,
    };
  }

  private async authenticateApiKey(presented: string): Promise<Actor | null> {
    const key = await this.apiKeys.findOne({ keyHash: sha256(presented) }).exec();
    if (!key || !isApiKeyUsable(key) || !safeEqualHex(key.keyHash, sha256(presented))) return null;
    key.lastUsedAt = new Date();
    await key.save();
    return {
      kind: 'bot',
      id: key._id.toString(),
      keyId: key._id.toString(),
      role: key.role,
      scopes: key.scopes,
      label: key.name,
    };
  }

  private async assertNotLastAdmin(user: UserDocument, input: UpdateUserDto) {
    const nextRole = input.role ?? user.role;
    const nextActive = input.active ?? user.active;
    const remainsAdmin = nextRole === 'admin' && nextActive;
    if (user.role === 'admin' && user.active && !remainsAdmin) {
      const admins = await this.users.countDocuments({ role: 'admin', active: true }).exec();
      if (admins <= 1) throw new BadRequestException('Cannot remove the last active admin');
    }
  }

  private toProfile(user: UserDocument) {
    return {
      kind: 'user' as const,
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
    };
  }

  private toApiKeySummary(key: ApiKey & { _id: { toString(): string }; createdAt?: Date }) {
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
    };
  }

  private sessionTtlHours() {
    const hours = Number(this.config.get<string>('SESSION_TTL_HOURS', '168'));
    return Number.isFinite(hours) && hours > 0 ? hours : 168;
  }
}
