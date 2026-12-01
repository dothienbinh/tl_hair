'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, createApiKey, createUser, getApiKeys, getUsers, resetUserPassword, revokeApiKey, updateUser, type ApiKeySummary } from '../lib/api';
import { scopeLabel } from '../lib/presentation';
import { AppShell } from './app-shell';
import { SectionTitle, Toast } from './ui';

const ROLES = [
  { id: 'admin', label: 'Quản trị' },
  { id: 'sales_lead', label: 'Sales & CSKH' },
  { id: 'lead_finder', label: 'Tìm lead' },
  { id: 'viewer', label: 'Chỉ xem' },
  { id: 'reporter', label: 'Báo cáo' },
];

const ROLE_SCOPES: Record<string, string[]> = {
  admin: ['leads:create', 'leads:check', 'leads:read', 'leads:update_status', 'leads:enrich', 'messages:log', 'followups:schedule', 'media:read', 'media:upload', 'media:mark_posted', 'media:delete', 'users:manage', 'keys:manage', 'export:leads', 'imports:create', 'imports:read', 'quotes:write', 'orders:write', 'leads:do_not_contact', 'reports:read'],
  sales_lead: ['leads:read', 'leads:update_status', 'messages:log', 'followups:schedule', 'media:read', 'media:upload', 'media:mark_posted', 'media:delete', 'export:leads', 'quotes:write', 'orders:write', 'leads:do_not_contact'],
  lead_finder: ['leads:create', 'leads:check', 'leads:read', 'leads:enrich', 'imports:create'],
  viewer: ['leads:read', 'media:read'],
  reporter: ['reports:read'],
};

type UserRow = { _id: string; email: string; name: string; role: string; active: boolean; mustChangePassword?: boolean };

export function AdminPanel({ embedded = false }: { embedded?: boolean }) {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [keys, setKeys] = useState<ApiKeySummary[]>([]);
  const [notice, setNotice] = useState('');
  const [freshKey, setFreshKey] = useState('');
  const [role, setRole] = useState('lead_finder');
  const [scopes, setScopes] = useState<string[]>(ROLE_SCOPES.lead_finder);

  const load = useCallback(async () => {
    const [nextUsers, nextKeys] = await Promise.all([getUsers(), getApiKeys()]);
    setUsers(nextUsers as UserRow[]);
    setKeys(nextKeys);
  }, []);

  useEffect(() => { void load().catch((cause) => setNotice(cause instanceof ApiError ? cause.message : 'Không tải được trang quản trị.')); }, [load]);

  async function addUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await createUser({
        name: String(form.get('name') ?? ''),
        email: String(form.get('email') ?? ''),
        password: String(form.get('password') ?? ''),
        role: String(form.get('role') ?? 'viewer'),
      });
      event.currentTarget.reset();
      setNotice('Đã tạo người dùng.');
      await load();
    } catch (cause) {
      setNotice(cause instanceof ApiError ? cause.message : 'Không tạo được người dùng.');
    }
  }

  async function addKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const created = await createApiKey({ name: String(form.get('name') ?? ''), role, scopes });
      setFreshKey(created.apiKey);
      event.currentTarget.reset();
      setNotice('Đã tạo API key. Sao chép ngay, khóa chỉ hiện một lần.');
      await load();
    } catch (cause) {
      setNotice(cause instanceof ApiError ? cause.message : 'Không tạo được API key.');
    }
  }

  const body = (
      <div className={embedded ? '' : 'crm-page'}>
        <Toast message={notice} onClose={() => setNotice('')} />
        <section className="panel list-panel">
          <SectionTitle title="Người dùng" />
          <form className="admin-form" onSubmit={addUser}>
            <input name="name" placeholder="Tên" required />
            <input name="email" type="email" placeholder="Email" required />
            <input name="password" type="password" placeholder="Mật khẩu tạm (tối thiểu 8 ký tự)" minLength={8} required />
            <select name="role" defaultValue="viewer">{ROLES.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}</select>
            <button className="primary-button" type="submit">Tạo</button>
          </form>
          <div className="table-wrap">
            <table>
              <thead><tr><th>TÊN</th><th>EMAIL</th><th>VAI TRÒ</th><th>TRẠNG THÁI</th><th /></tr></thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user._id}>
                    <td>{user.name}</td>
                    <td>{user.email}</td>
                    <td>{ROLES.find((item) => item.id === user.role)?.label ?? user.role}</td>
                    <td>{user.active ? 'Đang hoạt động' : 'Đã khóa'}{user.mustChangePassword ? ' · cần đổi mật khẩu' : ''}</td>
                    <td>
                      <button className="outline-button" type="button" onClick={() => void updateUser(user._id, { active: !user.active }).then(load).catch((cause) => setNotice(cause instanceof ApiError ? cause.message : 'Không cập nhật được người dùng.'))}>{user.active ? 'Khóa' : 'Mở lại'}</button>
                      <form className="admin-form" onSubmit={(event) => {
                        event.preventDefault();
                        const password = String(new FormData(event.currentTarget).get('password') ?? '');
                        void resetUserPassword(user._id, password).then(async () => {
                          event.currentTarget.reset();
                          setNotice(`Đã đặt lại mật khẩu cho ${user.email}. Họ phải đổi mật khẩu sau khi đăng nhập.`);
                          await load();
                        }).catch((cause) => setNotice(cause instanceof ApiError ? cause.message : 'Không đặt lại được mật khẩu.'));
                      }}>
                        <input name="password" type="password" placeholder="Mật khẩu tạm" minLength={1} required />
                        <button className="outline-button" type="submit">Đặt lại mật khẩu</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel list-panel">
          <SectionTitle title="Khóa truy cập" hint="Giá trị đầy đủ chỉ hiện một lần, ngay sau khi tạo." />
          {freshKey && <p className="secret-banner"><strong>API key mới:</strong> <code>{freshKey}</code></p>}
          <form className="admin-form" onSubmit={addKey}>
            <input name="name" placeholder="Tên bot" required minLength={2} />
            <select value={role} onChange={(event) => { setRole(event.target.value); setScopes(ROLE_SCOPES[event.target.value] ?? []); }}>
              {ROLES.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}
            </select>
            <button className="primary-button" type="submit">Tạo key</button>
          </form>
          <div className="scope-list">
            {(ROLE_SCOPES[role] ?? []).map((scope) => (
              <label key={scope}>
                <input type="checkbox" checked={scopes.includes(scope)} onChange={(event) => setScopes((current) => event.target.checked ? [...current, scope] : current.filter((item) => item !== scope))} />
                {scopeLabel(scope)}
              </label>
            ))}
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>TÊN</th><th>PREFIX</th><th>VAI TRÒ</th><th>SCOPE</th><th>TRẠNG THÁI</th><th /></tr></thead>
              <tbody>
                {keys.map((key) => (
                  <tr key={key.id}>
                    <td>{key.name}</td>
                    <td><code>{key.prefix}</code></td>
                    <td>{key.role}</td>
                    <td><span className="crm-badges">{key.scopes.map((scope) => <span className="crm-badge" key={scope}>{scopeLabel(scope)}</span>)}</span></td>
                    <td>{key.revokedAt ? 'Đã thu hồi' : 'Đang dùng'}</td>
                    <td>{!key.revokedAt && <button className="asset-delete-button" type="button" onClick={() => void revokeApiKey(key.id).then(load).catch((cause) => setNotice(cause instanceof ApiError ? cause.message : 'Không thu hồi được key.'))}>Thu hồi</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
  );

  if (embedded) return body;
  return <AppShell title="Cài đặt">{body}</AppShell>;
}
