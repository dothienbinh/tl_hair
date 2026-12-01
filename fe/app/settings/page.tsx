'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AdminPanel } from '../../components/admin-panel';
import { AppShell } from '../../components/app-shell';
import { useSession } from '../../components/auth-gate';

export default function SettingsPage() {
  return <Suspense fallback={<p className="page-body">Đang tải…</p>}><SettingsScreen /></Suspense>;
}

function SettingsScreen() {
  const session = useSession();
  const params = useSearchParams();
  const tab = params.get('tab') === 'notes' ? 'notes' : 'users';

  if (session && session.role !== 'admin') {
    return <AppShell title="Cài đặt"><p className="page-body">Bạn không có quyền xem trang này.</p></AppShell>;
  }

  return (
    <AppShell title="Cài đặt" description="Người dùng, khóa truy cập và ghi chú vận hành.">
      <div className="page-body">
        <div className="tabs">
          <Link className={`tab ${tab === 'users' ? 'is-active' : ''}`} href="/settings?tab=users">Người dùng</Link>
          <Link className={`tab ${tab === 'notes' ? 'is-active' : ''}`} href="/settings?tab=notes">Ghi chú hệ thống</Link>
        </div>
        {tab === 'notes' ? (
          <div className="card card__body">
            <p>Ứng dụng dùng để ghi khách hàng, nhắc lại, báo giá và media. Tìm khách mới và đăng bài được thực hiện bên ngoài, rồi ghi lại ở đây.</p>
            <div className="row" style={{ marginTop: 16 }}>
              <Link className="outline-button" href="/content">Nội dung</Link>
              <Link className="outline-button" href="/outreach">Hàng chờ liên hệ</Link>
              <Link className="outline-button" href="/crawl-history">Lịch sử thu thập</Link>
            </div>
          </div>
        ) : <AdminPanel embedded />}
      </div>
    </AppShell>
  );
}
