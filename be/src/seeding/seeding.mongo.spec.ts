import mongoose, { Connection } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { AuditService } from '../audit/audit.service';
import { createStartupIndexes } from '../migrations/startup-indexes';
import type { Actor } from '../auth/roles';
import { SeedingService } from './seeding.service';
import { SeedingAccount, SeedingAccountSchema, SeedingNetwork, SeedingNetworkSchema, SeedingPost, SeedingPostSchema, SeedingTick, SeedingTickSchema } from './seeding.schemas';

const MONGO_VERSION = '7.0.14';

describe('Seeding on MongoDB 7', () => {
  let memory: MongoMemoryServer;
  let connection: Connection;
  let service: SeedingService;
  let networkId: string;
  let accountId: string;

  beforeAll(async () => {
    memory = await MongoMemoryServer.create({ binary: { version: MONGO_VERSION } });
    connection = await mongoose.createConnection(memory.getUri('tl-hair-seeding')).asPromise();
    const networks = connection.model(SeedingNetwork.name, SeedingNetworkSchema);
    const accounts = connection.model(SeedingAccount.name, SeedingAccountSchema);
    const ticks = connection.model(SeedingTick.name, SeedingTickSchema);
    const posts = connection.model(SeedingPost.name, SeedingPostSchema);
    await createStartupIndexes([networks, accounts, ticks, posts]);
    const network = await networks.create({ code: 'instagram', name: 'Instagram', active: true, createdBy: 'system' });
    networkId = String(network._id);
    const account = await accounts.create({ networkId, handle: 'salon', active: true, createdBy: 'admin' });
    accountId = String(account._id);
    service = Object.create(SeedingService.prototype) as SeedingService;
    Object.assign(service as any, { networks, accounts, ticks, posts, audit: { record: jest.fn() } as unknown as AuditService });
  }, 180_000);

  afterAll(async () => {
    await connection.close();
    await memory.stop();
  });

  beforeEach(async () => {
    await connection.collection('seedingposts').deleteMany({});
  });

  it('creates supported network, account, and tick indexes on MongoDB 7', async () => {
    const info = await connection.db!.command({ buildInfo: 1 });
    expect(String(info.version).startsWith('7.0.')).toBe(true);

    const networkIndexes = await connection.collection('seedingnetworks').indexes();
    expect(networkIndexes.find((index) => index.key.name === 1)).toMatchObject({ unique: true, collation: { locale: 'vi', strength: 2 } });
    const accountIndexes = await connection.collection('seedingaccounts').indexes();
    expect(accountIndexes.find((index) => index.key.networkId === 1 && index.key.handle === 1)?.unique).toBe(true);
    const tickIndexes = await connection.collection('seedingticks').indexes();
    expect(tickIndexes.find((index) => index.key.accountId === 1 && index.key.userId === 1 && index.key.day === 1)?.unique).toBe(true);
  });

  it('rejects duplicate posts for one user, allows another user, and allows reposting after soft delete', async () => {
    const actor: Actor = { kind: 'user', role: 'sales_lead', id: 'sales-a', scopes: [], label: 'Sales A' };
    const otherSales: Actor = { kind: 'user', role: 'sales_lead', id: 'sales-b', scopes: [], label: 'Sales B' };
    const payload = { url: 'https://example.com/post', day: '2026-12-22' };

    const original = await service.addPost(actor, accountId, payload);
    await expect(service.addPost(actor, accountId, payload)).rejects.toMatchObject({ status: 409 });
    await expect(service.addPost(otherSales, accountId, payload)).resolves.toBeTruthy();
    await service.deletePost(actor, String(original._id));
    await expect(service.addPost(actor, accountId, payload)).resolves.toBeTruthy();
  });

  it('rejects a patch that changes a post to another active post URL/day', async () => {
    const actor: Actor = { kind: 'user', role: 'sales_lead', id: 'sales-a', scopes: [], label: 'Sales A' };
    const first = await service.addPost(actor, accountId, { url: 'https://example.com/first', day: '2026-12-21' });
    const second = await service.addPost(actor, accountId, { url: 'https://example.com/second', day: '2026-12-21' });

    await expect(service.updatePost(actor, String(first._id), { url: 'https://example.com/second' })).rejects.toMatchObject({ status: 409 });
    await expect(service.updatePost(actor, String(first._id), { day: '2026-12-22' })).resolves.toBeTruthy();
    await expect(service.updatePost(actor, String(second._id), { day: '2026-12-22' })).resolves.toBeTruthy();
  });
});
