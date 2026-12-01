'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { logout } from '../lib/api';
import { useSession } from './auth-gate';

const nav = [
  { href: '/', icon: '▦', label: 'Tổng quan', roles: ['admin', 'sales_lead', 'lead_finder', 'viewer'] },
  { href: '/leads', icon: '◎', label: 'Khách hàng', roles: ['admin', 'sales_lead', 'lead_finder', 'viewer'] },
  { href: '/follow-ups', icon: '◷', label: 'Follow-up', roles: ['admin', 'sales_lead', 'lead_finder', 'viewer'] },
  { href: '/missing-contacts', icon: '⌕', label: 'Thiếu liên hệ', roles: ['admin', 'sales_lead', 'lead_finder'] },
  { href: '/imports', icon: '⇩', label: 'Lịch sử import', roles: ['admin'] },
  { href: '/reports', icon: '▤', label: 'Báo cáo', roles: ['admin', 'reporter'] },
  { href: '/assets', icon: '▣', label: 'Thư viện media', roles: ['admin', 'sales_lead', 'viewer'] },
  { href: '/admin', icon: '⚙', label: 'Người dùng & API key', roles: ['admin'] },
  { href: '/settings', icon: 'ⓘ', label: 'Ghi chú hệ thống', roles: ['admin', 'sales_lead', 'lead_finder', 'viewer'] },
];

const roleLabels: Record<string, string> = {
  admin: 'Quản trị',
  sales_lead: 'Sales & CSKH',
  lead_finder: 'Tìm lead',
  viewer: 'Chỉ xem',
  reporter: 'Báo cáo',
};

export function AppShell({ title, eyebrow, children }: { title: string; eyebrow: string; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useSession();
  const links = nav.filter((item) => !session || item.roles.includes(session.role));

  async function signOut() {
    await logout().catch(() => undefined);
    window.location.assign('/login');
  }

  return (
    <div className="app-frame">
      <aside className="sidebar">
        <Link className="brand" href="/">
          <span className="brand-mark">T</span>
          <span><strong>TL HAIR</strong><small>System of record</small></span>
        </Link>
        <nav>
          <p className="nav-label">VẬN HÀNH</p>
          {links.map((item) => (
            <Link className={`nav-link ${pathname === item.href || (item.href !== '/' && pathname.startsWith(`${item.href}/`)) ? 'active' : ''}`} href={item.href} key={item.href}>
              <span className="nav-icon">{item.icon}</span>{item.label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="today">{new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: '2-digit', month: 'long' }).format(new Date())}</span>
          <div className="user-card">
            <span className="avatar avatar-small">{(session?.name ?? 'TL').slice(0, 2).toUpperCase()}</span>
            <span><strong>{session?.name ?? 'TL Hair'}</strong><small>{roleLabels[session?.role ?? ''] ?? session?.email}</small></span>
          </div>
          <button className="outline-button sidebar-logout" type="button" onClick={() => window.location.assign('/change-password')}>Đổi mật khẩu</button>
          <button className="outline-button sidebar-logout" type="button" onClick={() => void signOut()}>Đăng xuất</button>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1></div>
          <div className="topbar-actions"><button className="back-button" type="button" onClick={() => window.history.length > 1 ? router.back() : router.push('/')} aria-label="Quay lại"><span aria-hidden="true">←</span> Quay lại</button></div>
        </header>
        {children}
      </main>
    </div>
  );
}
