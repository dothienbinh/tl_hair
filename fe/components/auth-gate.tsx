'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { ApiError, getMe, getSalesActive, type SessionUser } from '../lib/api';
import { AppShell } from './app-shell';
import { SessionContext } from './session-context';

export { useSession } from './session-context';

export function AuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(pathname === '/login');
  const [passwordChangeRequired, setPasswordChangeRequired] = useState(false);
  const [salesPaused, setSalesPaused] = useState(false);

  useEffect(() => {
    if (pathname === '/login') return;
    let active = true;
    getMe()
      .then(async (session) => {
        if (!active) return;
        setUser(session);
        if (session.role === 'sales_lead') {
          try { setSalesPaused(!(await getSalesActive()).salesActive); }
          catch { setSalesPaused(true); }
        }
        setReady(true);
      })
      .catch((cause) => {
        if (!active) return;
        if (cause instanceof ApiError && cause.code === 'PASSWORD_CHANGE_REQUIRED') {
          setPasswordChangeRequired(true);
          setReady(true);
          return;
        }
        window.location.assign('/login');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onPaused = () => setSalesPaused(true);
    window.addEventListener('sales-paused', onPaused);
    return () => window.removeEventListener('sales-paused', onPaused);
  }, []);

  useEffect(() => {
    if (!salesPaused || user?.role !== 'sales_lead' || user.mustChangePassword) return;
    const timer = window.setInterval(() => {
      getSalesActive().then(({ salesActive }) => { if (salesActive) setSalesPaused(false); }).catch(() => undefined);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [salesPaused, user]);

  useEffect(() => {
    if (!ready) return;
    if (passwordChangeRequired && pathname !== '/change-password') {
      window.location.assign('/change-password');
      return;
    }
    if (user?.mustChangePassword && pathname !== '/change-password') {
      window.location.assign('/change-password');
    }
  }, [pathname, ready, passwordChangeRequired, user]);

  if (pathname === '/login') return children;
  if (!ready) return <p className="page-content">Đang kiểm tra phiên đăng nhập…</p>;
  if (passwordChangeRequired && pathname === '/change-password') return children;
  if (!user) return <p className="page-content">Đang kiểm tra phiên đăng nhập…</p>;
  const salesTraining = salesPaused && user.role === 'sales_lead' && !user.mustChangePassword;
  const trainingAllowed = pathname === '/change-password' || pathname === '/mau-tin' || pathname === '/bao-gia' || pathname === '/them';
  if (salesTraining && !trainingAllowed) return <main className="page-content"><section className="sales-training-blocked"><h1>Sales đang tạm dừng</h1><p>Sales đang tạm dừng, vui lòng chờ admin bật lại.</p><a href="/bao-gia">Mở máy tính báo giá</a></section></main>;

  const outsideShell = pathname === '/change-password';
  return (
    <SessionContext.Provider value={user}>
      {outsideShell ? children : <AppShell title="" salesTraining={salesTraining}>{salesTraining && <aside className="sales-training-banner">Sales đang tạm dừng – chế độ đào tạo</aside>}{children}</AppShell>}
    </SessionContext.Provider>
  );
}
