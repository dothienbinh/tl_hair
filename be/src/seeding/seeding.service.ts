import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import { zonedDateKey } from '../common/zoned-day';
import type { Actor } from '../auth/roles';
import { User } from '../auth/schemas/user.schema';
import { ApiKey } from '../auth/schemas/api-key.schema';
import { SeedingAccount, SeedingNetwork, SeedingPost, SeedingTick } from './seeding.schemas';
import { createStartupIndexes } from '../migrations/startup-indexes';

@Injectable()
export class SeedingService implements OnModuleInit {
  constructor(
    @InjectModel(SeedingNetwork.name) private networks: Model<SeedingNetwork>,
    @InjectModel(SeedingAccount.name) private accounts: Model<SeedingAccount>,
    @InjectModel(SeedingTick.name) private ticks: Model<SeedingTick>,
    @InjectModel(SeedingPost.name) private posts: Model<SeedingPost>,
    @InjectModel(User.name) private users: Model<User>,
    @InjectModel(ApiKey.name) private apiKeys: Model<ApiKey>,
    private audit: AuditService,
  ) {}

  async onModuleInit() {
    // This app disables automatic Mongoose indexing globally; explicitly create
    // only the new collections' additive indexes before seeding their first row.
    await createStartupIndexes([this.networks, this.accounts, this.ticks, this.posts]);
    await this.networks.updateOne({ code: 'instagram' }, { $setOnInsert: { code: 'instagram', name: 'Instagram', active: true, createdBy: 'system' } }, { upsert: true }).exec();
  }
  private admin(actor: Actor) { if (actor.kind !== 'user' || actor.role !== 'admin') throw new ForbiddenException(); }
  private self(actor: Actor) { return actor.linkedUserId ?? actor.id; }
  private async account(id: string) {
    if (!/^[a-f\d]{24}$/i.test(id)) throw new BadRequestException('Mã tài khoản không hợp lệ');
    const row = await this.accounts.findOne({ _id: id, deletedAt: { $exists: false } }).lean().exec();
    if (!row) throw new NotFoundException('Không tìm thấy tài khoản');
    return row;
  }
  private async log(action: string, actor: Actor, targetType: string, targetId: string, metadata: Record<string, unknown> = {}) {
    await this.audit.record({ action, actor, targetType, targetId, metadata });
  }
  listNetworks() { return this.networks.find().sort({ name: 1 }).lean().exec(); }
  async listPeople(actor: Actor) {
    if (isSales(actor)) { const user = /^[a-f\d]{24}$/i.test(this.self(actor)) ? await this.users.findById(this.self(actor)).select('_id name').lean().exec() : null; return [{ userId: this.self(actor), name: user?.name ?? actor.label ?? 'Bot sales' }]; }
    const [users, keys] = await Promise.all([this.users.find({ role: 'sales_lead' }).select('_id name').sort({ name: 1 }).lean().exec(), this.apiKeys.find({ role: 'sales_lead', revokedAt: { $exists: false }, linkedUserId: { $exists: false } }).select('_id name').sort({ name: 1 }).lean().exec()]);
    return [...users.map((user) => ({ userId: String(user._id), name: String(user.name) })), ...keys.map((key) => ({ userId: String(key._id), name: `Bot sales · ${key.name}` }))];
  }
  async createNetwork(actor: Actor, body: any) {
    this.admin(actor); const name = String(body.name ?? '').trim(); if (!name) throw new BadRequestException('Nhập tên phân loại');
    const code = (String(body.code ?? name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')).replace(/^-|-$/g, ''));
    try { const row = await this.networks.create({ code, name, active: true, createdBy: actor.id }); await this.log('seeding.network.create', actor, 'seeding_network', String(row._id)); return row; } catch (e: any) { if (e?.code === 11000) throw new ConflictException('Tên phân loại đã tồn tại'); throw e; }
  }
  async updateNetwork(actor: Actor, id: string, body: any) {
    this.admin(actor); assertId(id, 'Mã phân loại'); const row = await this.networks.findById(id).exec(); if (!row) throw new NotFoundException('Không tìm thấy phân loại');
    if (body.name !== undefined) { row.name = String(body.name).trim(); if (!row.name) throw new BadRequestException('Nhập tên phân loại'); } if (body.active !== undefined) row.active = Boolean(body.active);
    try { await row.save(); } catch (e: any) { if (e?.code === 11000) throw new ConflictException('Tên phân loại đã tồn tại'); throw e; }
    await this.log('seeding.network.update', actor, 'seeding_network', id, body); return row;
  }
  async deleteNetwork(actor: Actor, id: string) {
    this.admin(actor); assertId(id, 'Mã phân loại'); if (await this.accounts.exists({ networkId: id })) throw new ConflictException('Phân loại đang được dùng');
    const result = await this.networks.deleteOne({ _id: id }).exec(); if (!result.deletedCount) throw new NotFoundException('Không tìm thấy phân loại'); await this.log('seeding.network.delete', actor, 'seeding_network', id); return { deleted: true };
  }
  async listAccounts(actor: Actor, q: any) {
    const match: any = q.deleted === 'true' && actor.role === 'admin' ? { deletedAt: { $exists: true } } : { deletedAt: { $exists: false } }; if (q.networkId) match.networkId = q.networkId;
    if (isSales(actor)) match.active = true;
    else if (q.active !== undefined && q.deleted !== 'true') match.active = q.active === 'true';
    if (q.q?.trim()) match.$or = [{ handle: { $regex: q.q.trim(), $options: 'i' } }, { displayName: { $regex: q.q.trim(), $options: 'i' } }];
    const page = Math.max(1, Number(q.page) || 1), limit = Math.min(100, Math.max(1, Number(q.limit) || 30));
    const [allItems, total, networks] = await Promise.all([this.accounts.find(match).lean().exec(), this.accounts.countDocuments(match), this.networks.find().select('_id name').lean().exec()]);
    const networkNames = new Map(networks.map((network) => [String(network._id), String(network.name).toLocaleLowerCase('vi')]));
    const items = allItems.sort((a, b) => (networkNames.get(a.networkId) ?? '').localeCompare(networkNames.get(b.networkId) ?? '', 'vi') || a.handle.localeCompare(b.handle, 'vi')).slice((page - 1) * limit, page * limit);
    const today = zonedDateKey(); const own = this.self(actor);
    const ticked = await this.ticks.distinct('accountId', { accountId: { $in: items.map(x => String(x._id)) }, userId: own, day: today });
    return { items: items.map(x => ({ ...x, tickedToday: ticked.includes(String(x._id)) })), total, page, limit };
  }
  async getAccount(actor: Actor, id: string) { const account = await this.account(id); if (isSales(actor) && !account.active) throw new NotFoundException('Không tìm thấy tài khoản'); const today = zonedDateKey(); const tick = await this.ticks.findOne({ accountId: id, userId: this.self(actor), day: today }).lean().exec(); return { ...account, tickedToday: Boolean(tick) }; }
  async createAccount(actor: Actor, body: any) {
    this.admin(actor); assertId(String(body.networkId ?? ''), 'Mã phân loại'); const network = await this.networks.findById(body.networkId).lean().exec(); if (!network || !network.active) throw new BadRequestException('Chọn phân loại đang sử dụng');
    const handle = normalizeHandle(body.handle); if (!handle) throw new BadRequestException('Nhập tên tài khoản');
    const profileUrl = validOptionalUrl(body.profileUrl) ?? (network.code === 'instagram' ? `https://www.instagram.com/${handle}/` : undefined);
    const handleNorm = normalizeHandle(handle), profileUrlNorm = normalizeProfileUrl(profileUrl);
    await this.assertAccountNotDuplicate(handleNorm, String(network._id), profileUrlNorm);
    try { const row = await this.accounts.create({ networkId: String(network._id), handle, handleNorm, profileUrl, profileUrlNorm, displayName: optional(body.displayName), note: optional(body.note), active: body.active !== false, createdBy: actor.id, updatedBy: actor.id }); await this.log('seeding.account.create', actor, 'seeding_account', String(row._id)); return row; }
    catch (e: any) { if (e?.code === 11000) throw new ConflictException('Tài khoản đã tồn tại; nếu đã xóa, hãy khôi phục tài khoản'); throw e; }
  }
  async updateAccount(actor: Actor, id: string, body: any) {
    this.admin(actor); await this.account(id); const patch: any = { updatedBy: actor.id };
    for (const k of ['profileUrl', 'displayName', 'note', 'active', 'networkId']) if (body[k] !== undefined) patch[k] = body[k];
    if (body.handle !== undefined) patch.handle = normalizeHandle(body.handle);
    if (patch.networkId && !await this.networks.exists({ _id: patch.networkId })) throw new BadRequestException('Phân loại không tồn tại');
    if (body.profileUrl !== undefined) patch.profileUrl = validOptionalUrl(body.profileUrl);
    const current = await this.accounts.findById(id).lean().exec();
    if (!current) throw new NotFoundException('Không tìm thấy tài khoản');
    const nextHandle = patch.handle ?? current.handle;
    const nextNetworkId = patch.networkId ?? current.networkId;
    const nextProfileUrl = body.profileUrl !== undefined ? patch.profileUrl : current.profileUrl;
    patch.handleNorm = normalizeHandle(nextHandle);
    patch.profileUrlNorm = normalizeProfileUrl(nextProfileUrl);
    await this.assertAccountNotDuplicate(patch.handleNorm, nextNetworkId, patch.profileUrlNorm, id);
    try { const row = await this.accounts.findByIdAndUpdate(id, { $set: patch }, { new: true, runValidators: true }).exec(); await this.log('seeding.account.update', actor, 'seeding_account', id, body); return row; }
    catch (e: any) { if (e?.code === 11000) throw new ConflictException('Tài khoản đã tồn tại; nếu bản trùng đã xóa, hãy khôi phục tài khoản đó'); throw e; }
  }
  private async assertAccountNotDuplicate(handleNorm: string, networkId: string, profileUrlNorm?: string, excludeId?: string) {
    const candidates = await this.accounts.find(excludeId ? { _id: { $ne: excludeId } } : {}).lean().exec();
    const matches = new Map<string, any>();
    for (const row of candidates) {
      const sameHandle = String(row.networkId) === networkId && normalizeHandle(row.handleNorm ?? row.handle) === handleNorm;
      const rowProfileNorm = row.profileUrlNorm ?? normalizeProfileUrl(row.profileUrl);
      const sameProfile = Boolean(profileUrlNorm && rowProfileNorm && rowProfileNorm === profileUrlNorm);
      if (sameHandle) matches.set('handle', row);
      if (sameProfile) matches.set('profileUrl', row);
    }
    if (!matches.size) return;
    const duplicates = [...matches.entries()].map(([field, row]) => ({ field, account: { id: String(row._id), handle: String(row.handle), deleted: Boolean(row.deletedAt) } }));
    const deleted = duplicates.some((item) => item.account.deleted);
    const fields = duplicates.map((item) => item.field === 'handle' ? 'Handle' : 'Link trang cá nhân').join(' và ');
    const message = `${fields} đã tồn tại${deleted ? ' ở tài khoản đã bị xóa. Hãy nhờ Admin khôi phục tài khoản đó.' : ' ở tài khoản khác.'}`;
    throw new ConflictException({ statusCode: 409, code: 'SEEDING_DUPLICATE', message, duplicates });
  }
  async deleteAccount(actor: Actor, id: string) { this.admin(actor); await this.account(id); await this.accounts.updateOne({ _id: id }, { $set: { deletedAt: new Date(), deletedBy: actor.id } }).exec(); await this.log('seeding.account.delete', actor, 'seeding_account', id); return { deleted: true }; }
  async restoreAccount(actor: Actor, id: string) { this.admin(actor); assertId(id, 'Mã tài khoản'); const row = await this.accounts.findById(id).exec(); if (!row) throw new NotFoundException('Không tìm thấy tài khoản'); if (!row.deletedAt) return row; await this.accounts.updateOne({ _id: id }, { $unset: { deletedAt: 1, deletedBy: 1 } }).exec(); await this.log('seeding.account.restore', actor, 'seeding_account', id); return this.accounts.findById(id).exec(); }
  async getTicks(actor: Actor, id: string, q: any) { await this.account(id); const filter: any = { accountId: id }; if (isSales(actor)) filter.userId = this.self(actor); else if (q.userId) filter.userId = q.userId; if (q.from || q.to) filter.day = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) }; return this.withUserLabels(await this.ticks.find(filter).sort({ day: -1 }).lean().exec()); }
  async setTick(actor: Actor, id: string, day: string, requestedUserId?: string) { this.assertWriteActor(actor); await this.account(id); validateDay(day); if (isSales(actor) && day !== zonedDateKey()) throw new ForbiddenException('Sales chỉ được sửa tick hôm nay'); if (isSales(actor) && requestedUserId && requestedUserId !== this.self(actor)) throw new ForbiddenException(); const userId = isSales(actor) ? this.self(actor) : requestedUserId ?? this.self(actor); await this.ticks.updateOne({ accountId: id, userId, day }, { $setOnInsert: { accountId: id, userId, day, tickedAt: new Date(), source: actor.kind === 'bot' ? 'api' : 'web', keyId: actor.keyId } }, { upsert: true }).exec(); await this.log('seeding.tick.set', actor, 'seeding_tick', `${id}:${userId}:${day}`); return { ticked: true }; }
  async removeTick(actor: Actor, id: string, day: string, userId?: string) { this.assertWriteActor(actor); await this.account(id); validateDay(day); if (isSales(actor) && day !== zonedDateKey()) throw new ForbiddenException('Sales chỉ được sửa tick hôm nay'); const target = isSales(actor) ? this.self(actor) : userId ?? this.self(actor); await this.ticks.deleteOne({ accountId: id, userId: target, day }).exec(); await this.log('seeding.tick.remove', actor, 'seeding_tick', `${id}:${target}:${day}`); return { ticked: false }; }
  async listPosts(actor: Actor, id: string, q: any) { await this.account(id); const filter: any = { accountId: id, deletedAt: { $exists: false } }; if (isSales(actor)) filter.userId = this.self(actor); else if (q.userId) filter.userId = q.userId; if (q.from || q.to) filter.day = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) }; return this.withUserLabels(await this.posts.find(filter).sort({ day: -1, createdAt: -1 }).lean().exec()); }
  async monthStatistics(actor: Actor, month: string) {
    validateMonth(month);
    const [year, monthNumber] = month.split('-').map(Number);
    const nextMonth = new Date(Date.UTC(year, monthNumber, 1)).toISOString().slice(0, 7);
    const accountFilter: any = { deletedAt: { $exists: false } };
    if (isSales(actor)) accountFilter.active = true;
    const accounts = await this.accounts.find(accountFilter).select('_id').lean().exec();
    const accountIds = accounts.map((row: any) => String(row._id));
    const tickFilter: any = { day: { $gte: `${month}-01`, $lt: `${nextMonth}-01` }, accountId: { $in: accountIds } };
    if (isSales(actor)) tickFilter.userId = this.self(actor);
    const ticks = accountIds.length ? await this.ticks.find(tickFilter).select('day').lean().exec() : [];
    const counts = new Map<string, number>();
    for (const tick of ticks) counts.set(tick.day, (counts.get(tick.day) ?? 0) + 1);
    return { month, days: [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([day, count]) => ({ day, count })) };
  }
  async dayStatistics(actor: Actor, day: string) {
    validateDay(day);
    const accountFilter: any = { deletedAt: { $exists: false } };
    if (isSales(actor)) accountFilter.active = true;
    const accounts = await this.accounts.find(accountFilter).select('_id handle profileUrl').lean().exec();
    const accountById = new Map(accounts.map((row: any) => [String(row._id), row]));
    const tickFilter: any = { day, accountId: { $in: [...accountById.keys()] } };
    if (isSales(actor)) tickFilter.userId = this.self(actor);
    const ticks = accountById.size ? await this.ticks.find(tickFilter).sort({ tickedAt: 1, accountId: 1 }).lean().exec() : [];
    const tickRows = await this.withUserLabels(ticks);
    const visibleTicks = tickRows.map((tick: any) => ({ ...tick, account: accountById.get(String(tick.accountId)) }));
    const postFilter: any = { day, accountId: { $in: [...accountById.keys()] }, deletedAt: { $exists: false } };
    if (isSales(actor)) postFilter.userId = this.self(actor);
    const posts = accountById.size ? await this.posts.find(postFilter).select('accountId userId url').lean().exec() : [];
    const postByTick = new Map<string, string[]>();
    for (const post of posts) {
      const key = `${post.accountId}:${post.userId}`;
      postByTick.set(key, [...(postByTick.get(key) ?? []), post.url]);
    }
    return visibleTicks.map(({ account, ...tick }: any) => ({
      accountId: tick.accountId,
      handle: account.handle,
      profileUrl: account.profileUrl ?? null,
      userId: tick.userId,
      userName: tick.userName,
      tickedAt: tick.tickedAt,
      postLinks: postByTick.get(`${tick.accountId}:${tick.userId}`) ?? [],
    }));
  }
  async addPost(actor: Actor, id: string, body: any) { this.assertWriteActor(actor); await this.account(id); const url = validUrl(body.url); const day = body.day ?? zonedDateKey(); validateDay(day); if (day > zonedDateKey()) throw new BadRequestException('Ngày tương tác không được ở tương lai'); const note = optional(body.note); if (note && note.length > 500) throw new BadRequestException('Ghi chú tối đa 500 ký tự'); const userId = this.self(actor); await this.assertPostNotDuplicate(id, userId, url, day); const row = await this.posts.create({ accountId: id, userId, url, note, day, keyId: actor.keyId }); await this.log('seeding.post.create', actor, 'seeding_post', String(row._id)); return row; }
  async updatePost(actor: Actor, id: string, body: any) { this.assertWriteActor(actor); assertId(id, 'Mã bài viết'); const row = await this.posts.findOne({ _id: id, deletedAt: { $exists: false } }).exec(); if (!row) throw new NotFoundException('Không tìm thấy bài viết'); if (isSales(actor) && row.userId !== this.self(actor)) throw new ForbiddenException(); if (body.url !== undefined) row.url = validUrl(body.url); if (body.note !== undefined) { if (String(body.note).length > 500) throw new BadRequestException('Ghi chú tối đa 500 ký tự'); row.note = optional(body.note); } if (body.day !== undefined) { validateDay(body.day); if (body.day > zonedDateKey()) throw new BadRequestException('Ngày tương tác không được ở tương lai'); row.day = body.day; } row.updatedBy = actor.id; await this.assertPostNotDuplicate(row.accountId, row.userId, row.url, row.day, String(row._id)); await row.save(); await this.log('seeding.post.update', actor, 'seeding_post', id); return row; }
  private async assertPostNotDuplicate(accountId: string, userId: string, url: string, day: string, excludeId?: string) {
    const duplicate = await this.posts.exists({ accountId, userId, url, day, deletedAt: { $exists: false }, ...(excludeId ? { _id: { $ne: excludeId } } : {}) });
    if (duplicate) throw new ConflictException('Link này đã được lưu trong cùng ngày');
  }
  async deletePost(actor: Actor, id: string) { this.assertWriteActor(actor); assertId(id, 'Mã bài viết'); const row = await this.posts.findOne({ _id: id, deletedAt: { $exists: false } }).exec(); if (!row) throw new NotFoundException('Không tìm thấy bài viết'); if (isSales(actor) && row.userId !== this.self(actor)) throw new ForbiddenException(); row.deletedAt = new Date(); row.deletedBy = actor.id; await row.save(); await this.log('seeding.post.delete', actor, 'seeding_post', id); return { deleted: true }; }
  private async withUserLabels<T extends { userId: string }>(rows: T[]) { const ids = [...new Set(rows.map((row) => row.userId))]; const userIds = ids.filter((id) => /^[a-f\d]{24}$/i.test(id)); const [users, keys] = await Promise.all([this.users.find({ _id: { $in: userIds } }).select('_id name').lean().exec(), this.apiKeys.find({ _id: { $in: ids } }).select('_id name').lean().exec()]); const labels = new Map<string, string>(users.map((u) => [String(u._id), String(u.name)])); for (const key of keys) labels.set(String(key._id), `Bot sales · ${key.name}`); return rows.map((row) => { const userName = labels.get(row.userId) ?? 'Tài khoản đã xóa'; return { ...row, userName, name: userName }; }); }
  private assertWriteActor(actor: Actor) { if (actor.role === 'admin' && actor.kind !== 'user') throw new ForbiddenException(); }
  async summary(actor: Actor, q: any) { this.admin(actor); const filter: any = {}; if (q.from || q.to) filter.day = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) }; if (q.userId) filter.userId = q.userId; const [ticks, posts] = await Promise.all([this.ticks.find(filter).lean().exec(), this.posts.find({ ...filter, deletedAt: { $exists: false } }).lean().exec()]); const map = new Map<string, any>(); for (const row of ticks) { const x = map.get(row.userId) ?? { userId: row.userId, tickedAccounts: 0, posts: 0 }; x.tickedAccounts++; map.set(row.userId, x); } for (const row of posts) { const x = map.get(row.userId) ?? { userId: row.userId, tickedAccounts: 0, posts: 0 }; x.posts++; map.set(row.userId, x); } return this.withUserLabels([...map.values()]); }
}
function isSales(actor: Actor) { return actor.role === 'sales_lead' || actor.linkedUserRole === 'sales_lead'; }
function optional(v: any) { const s = String(v ?? '').trim(); return s || undefined; }
function assertId(id: string, label: string) { if (!/^[a-f\d]{24}$/i.test(id)) throw new BadRequestException(`${label} không hợp lệ`); }
export function normalizeHandle(v: any) { let s = String(v ?? '').trim().toLowerCase().replace(/^@/, ''); try { if (/^https?:\/\//i.test(s)) s = new URL(s).pathname.split('/').filter(Boolean)[0] ?? ''; } catch { throw new BadRequestException('Link trang cá nhân không hợp lệ'); } return s.replace(/\/$/, ''); }
export function normalizeProfileUrl(v: any) { let s = String(v ?? '').trim(); if (!s) return undefined; s = s.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[?#]/, 1)[0].replace(/\/+$/, '').toLowerCase(); return s || undefined; }
export function validUrl(v: any) { const s = String(v ?? '').trim(); if (s.length > 500) throw new BadRequestException('Link tối đa 500 ký tự'); try { const u = new URL(s); if (!['http:', 'https:'].includes(u.protocol)) throw new Error(); return s; } catch { throw new BadRequestException('Link phải là URL http hoặc https'); } }
function validOptionalUrl(v: any) { return v ? validUrl(v) : undefined; }
export function validateDay(day: string) { if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`)) || new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day) throw new BadRequestException('Ngày không hợp lệ'); }
function validateMonth(month: string) { if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('Tháng không hợp lệ'); }
