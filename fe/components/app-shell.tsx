'use client';

import {
  BarChart3,
  Bell,
  ChevronsUpDown,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Settings,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FormEvent, useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError, changePassword, getFollowUpsDue, logout } from '../lib/api';
import { APP_TZ, initials } from '../lib/presentation';
import { useSession } from './auth-gate';

const nav = [
  { href: '/', icon: LayoutDashboard, label: 'Tổng quan', roles: ['admin', 'sales_lead', 'lead_finder', 'viewer'] },
  { href: '/leads', icon: Users, label: 'Khách hàng', roles: ['admin', 'sales_lead', 'lead_finder', 'viewer'] },
  { href: '/follow-ups', icon: Bell, label: 'Nhắc lại', roles: ['admin', 'sales_lead', 'lead_finder', 'viewer'], count: true },
  { href: '/assets', icon: ImageIcon, label: 'Media', roles: ['admin', 'sales_lead', 'viewer'] },
  { href: '/reports', icon: BarChart3, label: 'Báo cáo', roles: ['admin', 'reporter'] },
  { href: '/settings', icon: Settings, label: 'Cài đặt', roles: ['admin'] },
];

const roleLabels: Record<string, string> = {
  admin: 'Quản trị',
  sales_lead: 'Sales & CSKH',
  lead_finder: 'Tìm khách',
  viewer: 'Chỉ xem',
  reporter: 'Báo cáo',
};

export function AppShell({ title, actions, children, heading }: {
  title: string;
  description?: string;
  children: ReactNode;
  backHref?: string;
  actions?: ReactNode;
  eyebrow?: string;
  heading?: ReactNode;
}) {
  const pathname = usePathname();
  const session = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [dueCount, setDueCount] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const links = nav.filter((item) => !session || item.roles.includes(session.role));
  const todayLabel = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: '2-digit', month: 'long', timeZone: APP_TZ }).format(new Date());

  useEffect(() => {
    if (!session || session.role === 'reporter') return;
    void getFollowUpsDue().then((result) => setDueCount(result.today.length + result.overdue.length)).catch(() => setDueCount(0));
  }, [session]);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointer(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false);
    }
    window.addEventListener('mousedown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  async function signOut() {
    await logout().catch(() => undefined);
    window.location.assign('/login');
  }

  function active(href: string) {
    if (href === '/') return pathname === '/';
    if (href === '/leads') return pathname.startsWith('/leads') || pathname.startsWith('/imports');
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <Link className="sidebar__brand" href="/">
          <img src="/logo-icon.svg" alt="" />
          <b>TL HAIR</b>
        </Link>
        <nav className="sidebar__nav">
          {links.map((item) => {
            const Icon = item.icon;
            return (
              <Link className={`nav-item ${active(item.href) ? 'is-active' : ''}`} href={item.href} key={item.href}>
                <Icon size={18} strokeWidth={1.75} />
                <span>{item.label}</span>
                {item.count && dueCount > 0 && <em className="nav-item__count">{dueCount}</em>}
              </Link>
            );
          })}
        </nav>
        <div className="sidebar__footer" ref={menuRef}>
          {menuOpen && (
            <div className="menu" role="menu">
              <button className="menu__item" type="button" role="menuitem" onClick={() => { setMenuOpen(false); setPasswordOpen(true); }}>Đổi mật khẩu</button>
              <button className="menu__item menu__item--danger" type="button" role="menuitem" onClick={() => void signOut()}><LogOut size={16} /> Đăng xuất</button>
            </div>
          )}
          <button className="user-btn" type="button" aria-expanded={menuOpen} aria-haspopup="menu" onClick={() => setMenuOpen((open) => !open)}>
            <span className="avatar avatar--gold">{initials(session?.name ?? 'TL')}</span>
            <div>{session?.name ?? 'TL Hair'}<small>{roleLabels[session?.role ?? ''] ?? session?.email}</small></div>
            <ChevronsUpDown size={16} />
          </button>
        </div>
      </aside>
      <main className="main">
        <header className="page-header" style={heading ? { flexDirection: 'column', alignItems: 'stretch', gap: 4 } : undefined}>
          {heading ?? (
            <>
              <h1 className="page-title">{title}</h1>
              {pathname === '/' && <span className="page-subtitle">{todayLabel}</span>}
              <span className="spacer" />
              {actions}
            </>
          )}
        </header>
        {children}
      </main>
      {passwordOpen && <PasswordDialog onClose={() => setPasswordOpen(false)} />}
    </div>
  );
}

function PasswordDialog({ onClose }: { onClose: () => void }) {
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = String(form.get('next') ?? '');
    const confirm = String(form.get('confirm') ?? '');
    if (next.length < 8) {
      setError('Mật khẩu mới cần ít nhất 8 ký tự.');
      return;
    }
    if (next !== confirm) {
      setError('Mật khẩu nhập lại chưa khớp.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await changePassword(String(form.get('current') ?? ''), next);
      setDone(true);
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 400 ? 'Mật khẩu mới phải khác mật khẩu hiện tại.' : 'Mật khẩu hiện tại không đúng.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="overlay" style={{ display: 'grid', placeItems: 'center', padding: 24 }} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form className="card dialog" role="dialog" aria-modal="true" aria-labelledby="password-title" onSubmit={(event) => void submit(event)} onMouseDown={(event) => event.stopPropagation()}>
        <div className="row"><h2 id="password-title">Đổi mật khẩu</h2><span className="spacer" /><button className="btn btn--ghost btn--icon btn--sm" type="button" aria-label="Đóng" onClick={onClose}><X size={16} /></button></div>
        {done ? <p>Đã đổi mật khẩu.</p> : (
          <>
            <label className="field"><span className="field__label">Mật khẩu hiện tại</span><input className="input" name="current" type="password" autoComplete="current-password" required /></label>
            <label className="field"><span className="field__label">Mật khẩu mới</span><input className="input" name="next" type="password" autoComplete="new-password" minLength={8} required /></label>
            <label className="field"><span className="field__label">Nhập lại mật khẩu mới</span><input className="input" name="confirm" type="password" autoComplete="new-password" minLength={8} required /></label>
            {error && <p className="text-danger text-sm">{error}</p>}
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn--secondary" type="button" onClick={onClose}>Hủy</button>
              <button className="btn btn--primary" type="submit" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
