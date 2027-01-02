import { Controller, Get, INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getModelToken, MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Model } from 'mongoose';
import request = require('supertest');
import { AuthModule } from './auth.module';
import { CurrentActor } from './current-actor.decorator';
import { Roles } from './decorators';
import { LoginAttempt } from './schemas/login-attempt.schema';
import { Session } from './schemas/session.schema';
import { ApiKey } from './schemas/api-key.schema';
import { User } from './schemas/user.schema';
import type { Actor } from './roles';
import { resetStoredPassword } from '../scripts/reset-admin-password';
import { VpnCheckModule } from '../vpn-check/vpn-check.module';
import { VpnCheckService } from '../vpn-check/vpn-check.service';
import { sha256 } from './api-key.util';
import { AuditLog } from '../audit/schemas/audit-log.schema';

const MONGO_VERSION = '7.0.14';
const PASSWORD = 'correct horse';

@Controller('probe')
@Roles('admin', 'sales_lead')
class ProbeController {
  @Get()
  ok(@CurrentActor() actor: Actor) {
    return { ok: true, id: actor.id, mustChangePassword: Boolean(actor.mustChangePassword) };
  }
}

jest.setTimeout(60_000);

describe('password change and login rate limit on MongoDB 7', () => {
  let memory: MongoMemoryServer;
  let app: INestApplication;
  let users: Model<User>;
  let sessions: Model<Session>;
  let attempts: Model<LoginAttempt>;
  let apiKeys: Model<ApiKey>;

  beforeAll(async () => {
    process.env.ADMIN_EMAIL = '';
    process.env.ADMIN_PASSWORD = '';
    memory = await MongoMemoryServer.create({ binary: { version: MONGO_VERSION } });
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(memory.getUri('tl-hair')),
        AuthModule,
        VpnCheckModule,
      ],
      controllers: [ProbeController],
    }).overrideProvider(VpnCheckService).useValue({
      check: async (actor: Actor) => ({ vpn: true, actor: actor.label }),
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    users = app.get(getModelToken(User.name));
    sessions = app.get(getModelToken(Session.name));
    attempts = app.get(getModelToken(LoginAttempt.name));
    apiKeys = app.get(getModelToken(ApiKey.name));
  }, 180_000);

  afterAll(async () => {
    await app.close();
    await memory.stop();
  });

  beforeEach(async () => {
    await Promise.all([users.deleteMany({}), sessions.deleteMany({}), attempts.deleteMany({}), apiKeys.deleteMany({})]);
  });

  async function createUser(email: string, extra: { role?: 'admin' | 'sales_lead'; mustChangePassword?: boolean; password?: string } = {}) {
    return users.create({
      email,
      name: email,
      passwordHash: await argon2.hash(extra.password ?? PASSWORD),
      role: extra.role ?? 'admin',
      active: true,
      mustChangePassword: extra.mustChangePassword ?? false,
    });
  }

  function server() {
    return app.getHttpServer();
  }

  it('authenticates GET /api/vpn-check with a sales session, requires auth, and preserves API-key status checks', async () => {
    const sales = await createUser('vpn-sales@tl.test', { role: 'sales_lead' });
    const agent = request.agent(server());
    await agent.post('/auth/login').send({ email: 'vpn-sales@tl.test', password: PASSWORD }).expect(201);
    const cookieResponse = await agent.get('/api/vpn-check').expect(200);
    expect(cookieResponse.body).toEqual({ vpn: true, actor: 'vpn-sales@tl.test' });
    await request(server()).get('/api/vpn-check').expect(401);

    const liveKey = 'tlh_vpn_check_test_key';
    await apiKeys.create({ name: 'VPN test', prefix: liveKey.slice(0, 12), keyHash: sha256(liveKey), role: 'sales_lead', scopes: [], createdBy: sales._id.toString() });
    await request(server()).get('/api/vpn-check').set('X-Api-Key', liveKey).expect(200);
    await request(server()).get('/api/vpn-check').set('Authorization', `Bearer ${liveKey}`).expect(200);

    const disabledKey = 'tlh_vpn_check_disabled';
    await apiKeys.create({ name: 'VPN disabled', prefix: disabledKey.slice(0, 12), keyHash: sha256(disabledKey), role: 'sales_lead', scopes: [], createdBy: sales._id.toString(), disabledAt: new Date() });
    await request(server()).get('/api/vpn-check').set('X-Api-Key', disabledKey).expect(401);

    const revokedKey = 'tlh_vpn_check_revoked';
    await apiKeys.create({ name: 'VPN revoked', prefix: revokedKey.slice(0, 12), keyHash: sha256(revokedKey), role: 'sales_lead', scopes: [], createdBy: sales._id.toString(), revokedAt: new Date() });
    await request(server()).get('/api/vpn-check').set('X-Api-Key', revokedKey).expect(401);
  });

  it('falls back to the valid session when an unrelated Authorization scheme is present', async () => {
    await createUser('vpn-basic@tl.test', { role: 'sales_lead' });
    const agent = request.agent(server());
    await agent.post('/auth/login').send({ email: 'vpn-basic@tl.test', password: PASSWORD }).expect(201);
    await agent.get('/api/vpn-check').set('Authorization', 'Basic dXNlcjpwYXNz').expect(200);
  });

  it('is MongoDB 7', async () => {
    const info = await users.db.db!.command({ buildInfo: 1 });
    expect(String(info.version).startsWith('7.0.')).toBe(true);
  });

  it('lets a locked user reach only change-password, then clears the flag and other sessions', async () => {
    await createUser('admin@tl.test', { mustChangePassword: true });
    const first = request.agent(server());
    const second = request.agent(server());
    const login = await first.post('/auth/login').send({ email: 'admin@tl.test', password: PASSWORD }).expect(201);
    expect(login.body.user.mustChangePassword).toBe(true);
    await second.post('/auth/login').send({ email: 'admin@tl.test', password: PASSWORD }).expect(201);

    const blocked = await first.get('/probe').expect(403);
    expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    const me = await first.get('/auth/me').expect(200);
    expect(me.body.mustChangePassword).toBe(true);

    await first.post('/auth/change-password').send({ currentPassword: PASSWORD, newPassword: 'password123' }).expect(400);
    await first.post('/auth/change-password').send({ currentPassword: PASSWORD, newPassword: 'short' }).expect(400);
    await first.post('/auth/change-password').send({ currentPassword: 'wrong-password', newPassword: 'brand new secret' }).expect(400);
    await first.post('/auth/change-password').send({ currentPassword: PASSWORD, newPassword: PASSWORD }).expect(400);

    const changed = await first.post('/auth/change-password').send({ currentPassword: PASSWORD, newPassword: 'brand new secret' }).expect(201);
    expect(changed.body.user.mustChangePassword).toBe(false);
    await first.get('/probe').expect(200);
    await second.get('/auth/me').expect(401);
    await first.get('/auth/me').expect(200);

    const stored = await users.findOne({ email: 'admin@tl.test' }).select('+passwordHash').exec();
    expect(stored?.mustChangePassword).toBe(false);
    expect(await argon2.verify(stored!.passwordHash, 'brand new secret')).toBe(true);
  });

  it('lets an admin reset a password and forces that user to change it', async () => {
    await createUser('admin@tl.test');
    const target = await createUser('sales@tl.test', { role: 'sales_lead' });
    const admin = request.agent(server());
    const sales = request.agent(server());
    await admin.post('/auth/login').send({ email: 'admin@tl.test', password: PASSWORD }).expect(201);
    await sales.post('/auth/login').send({ email: 'sales@tl.test', password: PASSWORD }).expect(201);

    const result = await admin.post(`/users/${target._id.toString()}/reset-password`).send({ newPassword: 'temp-pass-1', currentPassword: PASSWORD }).expect(201);
    expect(result.body).toEqual({ ok: true, mustChangePassword: false });
    await sales.get('/probe').expect(401);

    const locked = request.agent(server());
    const relogin = await locked.post('/auth/login').send({ email: 'sales@tl.test', password: 'temp-pass-1' }).expect(201);
    expect(relogin.body.user.mustChangePassword).toBe(false);
    await locked.get('/probe').expect(200);
  });

  it('enforces re-auth, password policy, admin session only, self protection, sessions and safe audit output', async () => {
    await createUser('admin@tl.test');
    const target = await createUser('sales@tl.test', { role: 'sales_lead' });
    const admin = request.agent(server());
    const sales = request.agent(server());
    await admin.post('/auth/login').send({ email: 'admin@tl.test', password: PASSWORD }).expect(201);
    await sales.post('/auth/login').send({ email: 'sales@tl.test', password: PASSWORD }).expect(201);
    const targetSessionCount = await sessions.countDocuments({ userId: target._id.toString() });
    expect(targetSessionCount).toBe(1);

    await admin.post(`/users/${target._id}/reset-password`).send({ newPassword: 'another strong password' }).expect(400);
    await admin.post(`/users/${target._id}/reset-password`).send({ newPassword: 'short', currentPassword: PASSWORD }).expect(400);
    await admin.post(`/users/${target._id}/reset-password`).send({ newPassword: 'another strong password', currentPassword: 'wrong-password' }).expect(403);
    expect(await sessions.countDocuments({ userId: target._id.toString() })).toBe(1);
    const unchanged = await users.findById(target._id).select('+passwordHash').exec();
    expect(await argon2.verify(unchanged!.passwordHash, PASSWORD)).toBe(true);

    const blockedSelf = await admin.post(`/users/${(await users.findOne({ email: 'admin@tl.test' }))!._id}/reset-password`).send({ newPassword: 'another strong password', currentPassword: PASSWORD }).expect(400);
    expect(blockedSelf.body.message).toMatch(/đổi mật khẩu/i);
    const result = await admin.post(`/users/${target._id}/reset-password`).send({ newPassword: 'another strong password', currentPassword: PASSWORD, mustChangePassword: true }).expect(201);
    expect(result.body).toEqual({ ok: true, mustChangePassword: true });
    expect(JSON.stringify(result.body)).not.toContain('another strong password');
    expect(await sessions.countDocuments({ userId: target._id.toString() })).toBe(0);
    const targetDoc = await users.findById(target._id).select('+passwordHash').exec();
    expect(targetDoc?.mustChangePassword).toBe(true);
    expect(await argon2.verify(targetDoc!.passwordHash, 'another strong password')).toBe(true);
    const loggedIn = request.agent(server());
    const login = await loggedIn.post('/auth/login').send({ email: 'sales@tl.test', password: 'another strong password' }).expect(201);
    expect(login.body.user.mustChangePassword).toBe(true);
    await request(server()).post('/auth/login').send({ email: 'sales@tl.test', password: PASSWORD }).expect(401);

    const audit = await app.get(getModelToken(AuditLog.name)).findOne({ action: 'user.password_reset', targetId: target._id.toString() }).lean().exec();
    expect(audit?.metadata).toMatchObject({ email: 'sales@tl.test', mustChangePassword: true });
    expect(JSON.stringify(audit)).not.toContain('another strong password');
  });

  it('blocks non-admin users and API keys even when the key has admin scope', async () => {
    const admin = await createUser('admin@tl.test');
    await createUser('sales@tl.test', { role: 'sales_lead' });
    const sales = request.agent(server());
    await sales.post('/auth/login').send({ email: 'sales@tl.test', password: PASSWORD }).expect(201);
    await sales.post(`/users/${admin._id}/reset-password`).send({ newPassword: 'another strong password', currentPassword: PASSWORD }).expect(403);
    const liveKey = 'tlh_admin_reset_test_key';
    await apiKeys.create({ name: 'Admin reset test', prefix: liveKey.slice(0, 12), keyHash: sha256(liveKey), role: 'admin', scopes: ['users:manage'], createdBy: admin._id.toString() });
    await request(server()).post(`/users/${admin._id}/reset-password`).set('X-Api-Key', liveKey).send({ newPassword: 'another strong password', currentPassword: PASSWORD }).expect(403);
  });

  it('returns 404 when the reset target does not exist', async () => {
    await createUser('admin@tl.test');
    const admin = request.agent(server());
    await admin.post('/auth/login').send({ email: 'admin@tl.test', password: PASSWORD }).expect(201);
    await admin.post('/users/507f1f77bcf86cd799439011/reset-password').send({ newPassword: 'another strong password', currentPassword: PASSWORD }).expect(404);
  });

  it('rate limits failed reset re-auth in an isolated admin bucket', async () => {
    await createUser('admin@tl.test');
    const target = await createUser('sales@tl.test', { role: 'sales_lead' });
    const admin = request.agent(server());
    await admin.post('/auth/login').send({ email: 'admin@tl.test', password: PASSWORD }).expect(201);
    for (let i = 0; i < 5; i += 1) {
      await admin.post(`/users/${target._id}/reset-password`).set('cf-connecting-ip', '203.0.113.40').send({ newPassword: 'another strong password', currentPassword: 'wrong-password' }).expect(403);
    }
    const limited = await admin.post(`/users/${target._id}/reset-password`).set('cf-connecting-ip', '203.0.113.40').send({ newPassword: 'another strong password', currentPassword: PASSWORD }).expect(429);
    expect(limited.body.code).toBe('LOGIN_RATE_LIMITED');
    expect(await attempts.countDocuments({ email: 'pwreset:' + (await users.findOne({ email: 'admin@tl.test' }))!._id.toString(), ip: '203.0.113.40' })).toBe(5);
    await request(server()).post('/auth/login').send({ email: 'admin@tl.test', password: PASSWORD }).expect(201);
  });

  it('accepts a weak password from the container reset script and drops existing sessions', async () => {
    const user = await createUser('admin@tl.test');
    const agent = request.agent(server());
    await agent.post('/auth/login').send({ email: 'admin@tl.test', password: PASSWORD }).expect(201);
    const result = await resetStoredPassword(memory.getUri('tl-hair'), 'Admin@tl.test', '123456');
    expect(result).toEqual({ email: 'admin@tl.test', sessionsRemoved: 1 });
    await agent.get('/auth/me').expect(401);

    const stored = await users.findOne({ email: 'admin@tl.test' }).select('+passwordHash').exec();
    expect(stored?.mustChangePassword).toBe(true);
    expect(await argon2.verify(stored!.passwordHash, '123456')).toBe(true);
    expect(user.email).toBe('admin@tl.test');

    const relogin = await request(server()).post('/auth/login').send({ email: 'admin@tl.test', password: '123456' }).expect(201);
    expect(relogin.body.user.mustChangePassword).toBe(true);
    await request(server()).post('/auth/login').send({ email: 'missing@tl.test', password: '123456' });
    await expect(resetStoredPassword(memory.getUri('tl-hair'), 'missing@tl.test', '123456')).rejects.toThrow(/No user found/);
  });

  it('rejects a wrong password with 401 and does not create a session', async () => {
    await createUser('admin@tl.test');
    const rejected = await request(server())
      .post('/auth/login')
      .send({ email: 'admin@tl.test', password: 'wrong-password' })
      .expect(401);
    expect(rejected.body.message).toBeDefined();
    expect(await sessions.countDocuments({})).toBe(0);
    expect(await attempts.countDocuments({ email: 'admin@tl.test' })).toBe(1);
    await request(server())
      .post('/auth/login')
      .send({ email: 'admin@tl.test', password: PASSWORD })
      .expect(201);
    expect(await sessions.countDocuments({})).toBe(1);
  });

  it('stops login after 5 failures for the same email and IP inside 15 minutes', async () => {
    await createUser('admin@tl.test');
    await createUser('other@tl.test');
    const ip = '203.0.113.10';
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(server())
        .post('/auth/login')
        .set('cf-connecting-ip', ip)
        .send({ email: 'admin@tl.test', password: 'wrong-password' })
        .expect(401);
    }
    const blocked = await request(server())
      .post('/auth/login')
      .set('cf-connecting-ip', ip)
      .send({ email: 'admin@tl.test', password: PASSWORD })
      .expect(429);
    expect(blocked.body.code).toBe('LOGIN_RATE_LIMITED');
    expect(await attempts.countDocuments({ email: 'admin@tl.test', ip })).toBe(5);

    await request(server())
      .post('/auth/login')
      .set('cf-connecting-ip', '203.0.113.11')
      .send({ email: 'admin@tl.test', password: PASSWORD })
      .expect(201);
    await request(server())
      .post('/auth/login')
      .set('cf-connecting-ip', ip)
      .send({ email: 'other@tl.test', password: PASSWORD })
      .expect(201);

    await attempts.updateMany({ email: 'admin@tl.test', ip }, { $set: { failedAt: new Date(Date.now() - 16 * 60 * 1000) } });
    await request(server())
      .post('/auth/login')
      .set('cf-connecting-ip', ip)
      .send({ email: 'admin@tl.test', password: PASSWORD })
      .expect(201);
    expect(await attempts.countDocuments({ email: 'admin@tl.test', ip })).toBe(0);
  });
});
