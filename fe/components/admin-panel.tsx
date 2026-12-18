'use client';

import { MoreHorizontal, Plus, X } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, createApiKey, createUser, getApiKeys, getUsers, resetUserPassword, revokeApiKey, updateUser, type ApiKeySummary } from '../lib/api';
import { scopeLabel } from '../lib/presentation';
import { useSession } from './auth-gate';
import { AppShell } from './app-shell';
import { LoadingPanel, Pagination, useListPagination } from './ui';

const ROLES = [
  { id: 'admin', label: 'Quản trị' },
  { id: 'sales_lead', label: 'Kinh doanh' },
  { id: 'lead_finder', label: 'Tìm khách' },
  { id: 'viewer', label: 'Chỉ xem' },
  { id: 'reporter', label: 'Báo cáo' },
];

const ROLE_SCOPES: Record<string, string[]> = {
  admin: ['leads:create', 'leads:check', 'leads:read', 'leads:update_status', 'leads:enrich', 'messages:log', 'media:read', 'media:upload', 'media:mark_posted', 'media:delete', 'users:manage', 'keys:manage', 'export:leads', 'imports:create', 'imports:read', 'quotes:write', 'pricing:write', 'orders:write', 'leads:do_not_contact', 'reports:read'],
  sales_lead: ['leads:read', 'leads:update_status', 'messages:log', 'media:read', 'media:upload', 'media:mark_posted', 'media:delete', 'export:leads', 'quotes:write', 'orders:write', 'leads:do_not_contact'],
  lead_finder: ['leads:create', 'leads:check', 'leads:read', 'leads:enrich', 'imports:create'],
  viewer: ['leads:read', 'media:read'],
  reporter: ['reports:read'],
};

type UserRow = { _id: string; email: string; name: string; role: string; active: boolean; mustChangePassword?: boolean };

function roleLabel(role: string) {
  return ROLES.find((item) => item.id === role)?.label ?? 'Vai trò khác';
}

export function AdminPanel({ embedded = false }: { embedded?: boolean }) {
  const session = useSession();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [keys, setKeys] = useState<ApiKeySummary[]>([]);
  const [notice, setNotice] = useState('');
  const [freshKey, setFreshKey] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [keyOpen, setKeyOpen] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [role, setRole] = useState('lead_finder');
  const [scopes, setScopes] = useState<string[]>(ROLE_SCOPES.lead_finder);
  const [loading, setLoading] = useState(true);
  const usersPagination = useListPagination(users);
  const keysPagination = useListPagination(keys);

  const load = useCallback(async () => {
    const [nextUsers, nextKeys] = await Promise.all([getUsers(), getApiKeys()]);
    setUsers(nextUsers);
    setKeys(nextKeys);
  }, []);

  useEffect(() => {
    void load().catch(() => setNotice('Không tải được cài đặt.')).finally(() => setLoading(false));
  }, [load]);

  useEffect(() => {
    if (!menuId) return;
    function close(event: MouseEvent) {
      const target = event.target as HTMLElement;
      if (!target.closest('[data-user-menu]')) setMenuId(null);
    }
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menuId]);

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await createUser({
        name: String(form.get('name') ?? ''),
        email: String(form.get('email') ?? ''),
        password: String(form.get('password') ?? ''),
        role: String(form.get('role') ?? 'viewer'),
      });
      setInviteOpen(false);
      setNotice('Đã mời người dùng. Họ sẽ đổi mật khẩu sau lần đăng nhập đầu.');
      await load();
    } catch (cause) {
      setNotice(cause instanceof ApiError ? 'Không tạo được người dùng.' : 'Không kết nối được.');
    }
  }

  async function resetPassword(user: UserRow) {
    setMenuId(null);
    const password = window.prompt(`Mật khẩu tạm cho ${user.email}`)?.trim();
    if (!password) return;
    if (password.length < 8) {
      setNotice('Mật khẩu tạm cần ít nhất 8 ký tự.');
      return;
    }
    try {
      await resetUserPassword(user._id, password);
      setNotice(`Đã đặt lại mật khẩu cho ${user.email}. Họ phải đổi mật khẩu khi đăng nhập.`);
      await load();
    } catch {
      setNotice('Không đặt lại được mật khẩu.');
    }
  }

  async function toggleActive(user: UserRow) {
    setMenuId(null);
    try {
      await updateUser(user._id, { active: !user.active });
      setNotice(user.active ? 'Đã khóa người dùng.' : 'Đã mở khóa người dùng.');
      await load();
    } catch {
      setNotice('Không cập nhật được người dùng.');
    }
  }

  async function addKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const created = await createApiKey({ name: String(form.get('name') ?? ''), role, scopes });
      setFreshKey(created.apiKey);
      setKeyOpen(false);
      setNotice('Đã tạo khóa. Sao chép ngay, khóa chỉ hiện một lần.');
      await load();
    } catch {
      setNotice('Không tạo được khóa.');
    }
  }

  const body = (
    <div className="page-body list-page admin-list-page">
      {notice && <p className="text-sm" role="status">{notice}</p>}
      {freshKey && (
        <div className="card card__body">
          <div className="row"><b>Khóa mới</b><span className="spacer" /><button className="btn btn--ghost btn--sm" type="button" onClick={() => setFreshKey('')}>Ẩn</button></div>
          <p className="muted text-sm">Chỉ hiện một lần.</p>
          <code style={{ wordBreak: 'break-all' }}>{freshKey}</code>
        </div>
      )}
      {loading ? <LoadingPanel /> : <>
      <section className="card list-card">
        <div className="card__header">
          <h2 className="card__title">Người dùng</h2>
          <span className="spacer" />
          <button className="btn btn--primary btn--sm" type="button" onClick={() => setInviteOpen(true)}><Plus size={14} />Mời người dùng</button>
        </div>
        <div className="table-wrap list-scroll-region">
          <table className="table table--plain">
            <thead><tr><th>Tên</th><th>Email</th><th>Vai trò</th><th>Trạng thái</th><th /></tr></thead>
            <tbody>
              {usersPagination.pageItems.map((user) => (
                <tr key={user._id}>
                  <td>{user.name}</td>
                  <td>{user.email}</td>
                  <td>{roleLabel(user.role)}</td>
                  <td>{user.active ? 'Đang hoạt động' : 'Đã khóa'}{user.mustChangePassword ? ' · cần đổi mật khẩu' : ''}</td>
                  <td style={{ position: 'relative', width: 48 }} data-user-menu="">
                    <button className="btn btn--ghost btn--icon btn--sm" type="button" aria-label="Thao tác" onClick={() => setMenuId(menuId === user._id ? null : user._id)}><MoreHorizontal size={16} /></button>
                    {menuId === user._id && (
                      <div className="menu" style={{ top: '100%', right: 8, left: 'auto', bottom: 'auto', minWidth: 180 }}>
                        <button className="menu__item" type="button" onClick={() => void resetPassword(user)}>Đặt lại mật khẩu</button>
                        {session?.id !== user._id && <button className="menu__item" type="button" onClick={() => void toggleActive(user)}>{user.active ? 'Khóa' : 'Mở khóa'}</button>}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={usersPagination.currentPage} pageSize={usersPagination.pageSize} total={users.length} onPageChange={usersPagination.setPage} onPageSizeChange={usersPagination.setPageSize} />
      </section>
      <section className="card list-card">
        <div className="card__header">
          <h2 className="card__title">Khóa truy cập</h2>
          <span className="spacer" />
          <button className="btn btn--secondary btn--sm" type="button" onClick={() => { setRole('lead_finder'); setScopes(ROLE_SCOPES.lead_finder); setKeyOpen(true); }}><Plus size={14} />Khóa mới</button>
        </div>
        <div className="table-wrap list-scroll-region">
          <table className="table table--plain">
            <thead><tr><th>Tên</th><th>Tiền tố</th><th>Vai trò</th><th>Quyền</th><th /></tr></thead>
            <tbody>
              {keysPagination.pageItems.map((key) => (
                <tr key={key.id}>
                  <td>{key.name}{key.revokedAt ? ' · đã thu hồi' : ''}</td>
                  <td><code>{key.prefix}</code></td>
                  <td>{roleLabel(key.role)}</td>
                  <td className="cell-wrap"><span className="scope-badges">{key.scopes.map((scope) => <span className="badge badge--scope" key={scope}>{scopeLabel(scope)}</span>)}</span></td>
                  <td>{!key.revokedAt && <button className="btn btn--secondary btn--sm" type="button" onClick={() => void revokeApiKey(key.id).then(() => { setNotice('Đã thu hồi khóa.'); return load(); }).catch(() => setNotice('Không thu hồi được khóa.'))}>Thu hồi</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={keysPagination.currentPage} pageSize={keysPagination.pageSize} total={keys.length} onPageChange={keysPagination.setPage} onPageSizeChange={keysPagination.setPageSize} />
      </section>
      </>}
      {inviteOpen && (
        <div className="overlay" style={{ display: 'grid', placeItems: 'center', padding: 24 }} onMouseDown={(event) => { if (event.target === event.currentTarget) setInviteOpen(false); }}>
          <form className="card dialog" onSubmit={(event) => void invite(event)}>
            <div className="row"><h2>Mời người dùng</h2><span className="spacer" /><button className="btn btn--ghost btn--icon btn--sm" type="button" aria-label="Đóng" onClick={() => setInviteOpen(false)}><X size={16} /></button></div>
            <label className="field"><span className="field__label">Tên</span><input className="input" name="name" required /></label>
            <label className="field"><span className="field__label">Email</span><input className="input" name="email" type="email" required /></label>
            <label className="field"><span className="field__label">Mật khẩu tạm</span><input className="input" name="password" type="password" minLength={8} required /></label>
            <label className="field"><span className="field__label">Vai trò</span><select className="select" name="role" defaultValue="viewer">{ROLES.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select></label>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn--secondary" type="button" onClick={() => setInviteOpen(false)}>Hủy</button>
              <button className="btn btn--primary" type="submit">Mời</button>
            </div>
          </form>
        </div>
      )}
      {keyOpen && (
        <div className="overlay" style={{ display: 'grid', placeItems: 'center', padding: 24 }} onMouseDown={(event) => { if (event.target === event.currentTarget) setKeyOpen(false); }}>
          <form className="card dialog" onSubmit={(event) => void addKey(event)}>
            <div className="row"><h2>Khóa mới</h2><span className="spacer" /><button className="btn btn--ghost btn--icon btn--sm" type="button" aria-label="Đóng" onClick={() => setKeyOpen(false)}><X size={16} /></button></div>
            <label className="field"><span className="field__label">Tên</span><input className="input" name="name" minLength={2} required /></label>
            <label className="field">
              <span className="field__label">Vai trò</span>
              <select className="select" value={role} onChange={(event) => { setRole(event.target.value); setScopes(ROLE_SCOPES[event.target.value] ?? []); }}>
                {ROLES.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}
              </select>
            </label>
            <div className="scope-badges">
              {(ROLE_SCOPES[role] ?? []).map((scope) => (
                <label className="badge badge--scope" key={scope} style={{ cursor: 'pointer' }}>
                  <input type="checkbox" checked={scopes.includes(scope)} onChange={(event) => setScopes((current) => event.target.checked ? [...current, scope] : current.filter((item) => item !== scope))} />
                  {scopeLabel(scope)}
                </label>
              ))}
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn--secondary" type="button" onClick={() => setKeyOpen(false)}>Hủy</button>
              <button className="btn btn--primary" type="submit">Tạo</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );

  if (embedded) return body;
  return <AppShell title="Cài đặt">{body}</AppShell>;
}
