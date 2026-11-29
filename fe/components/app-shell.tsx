'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';

const nav = [
  { href: '/', icon: '▦', label: 'Tổng quan' },
  { href: '/leads', icon: '◎', label: 'Khách hàng tiềm năng' },
  { href: '/crawl-history', icon: '◷', label: 'Lịch sử crawl' },
  { href: '/outreach', icon: '↗', label: 'Hàng đợi outreach' },
  { href: '/content', icon: '◒', label: 'Nội dung & Reels' },
  { href: '/assets', icon: '▤', label: 'Khu lưu trữ' },
  { href: '/settings', icon: '⚙', label: 'Cài đặt' },
];

export function AppShell({ title, eyebrow, children }: { title: string; eyebrow: string; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  return (
    <div className="app-frame">
      <aside className="sidebar">
        <Link className="brand" href="/">
          <span className="brand-mark">T</span>
          <span><strong>TL HAIR</strong><small>Sales command center</small></span>
        </Link>
        <nav>
          <p className="nav-label">VẬN HÀNH</p>
          {nav.map((item) => (
            <Link className={`nav-link ${pathname === item.href || (item.href !== '/' && pathname.startsWith(`${item.href}/`)) ? 'active' : ''}`} href={item.href} key={item.href}>
              <span className="nav-icon">{item.icon}</span>{item.label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-help">
          <span className="pulse" /> Automation đang hoạt động
          <small>Quét lead mỗi ngày lúc 01:00</small>
        </div>
        <div className="sidebar-footer">
          <span className="today">{new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: '2-digit', month: 'long' }).format(new Date())}</span>
          <div className="user-card"><span className="avatar avatar-small">TH</span><span><strong>TL Hair Team</strong><small>Quản trị viên</small></span></div>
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
