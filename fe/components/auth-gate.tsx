'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { ApiError, getMe, type SessionUser } from '../lib/api';
import { AppShell } from './app-shell';
import { SessionContext } from './session-context';

export { useSession } from './session-context';

export function AuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(pathname === '/login');
  const [passwordChangeRequired, setPasswordChangeRequired] = useState(false);

  useEffect(() => {
    if (pathname === '/login') return;
    let active = true;
    getMe()
      .then((session) => {
        if (!active) return;
        setUser(session);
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

  const outsideShell = pathname === '/change-password';
  return (
    <SessionContext.Provider value={user}>
      {outsideShell ? children : <AppShell title="">{children}</AppShell>}
    </SessionContext.Provider>
  );
}
