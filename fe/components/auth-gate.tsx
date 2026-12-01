'use client';

import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ApiError, getMe, type SessionUser } from '../lib/api';

const SessionContext = createContext<SessionUser | null>(null);

export function useSession() {
  return useContext(SessionContext);
}

export function AuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(pathname === '/login');

  useEffect(() => {
    if (pathname === '/login') {
      setReady(true);
      return;
    }
    let active = true;
    setReady(false);
    getMe()
      .then((session) => {
        if (!active) return;
        if (session.mustChangePassword && pathname !== '/change-password') {
          window.location.assign('/change-password');
          return;
        }
        setUser(session);
        setReady(true);
      })
      .catch((cause) => {
        if (!active) return;
        if (cause instanceof ApiError && cause.code === 'PASSWORD_CHANGE_REQUIRED') {
          if (pathname === '/change-password') {
            setReady(true);
            return;
          }
          window.location.assign('/change-password');
          return;
        }
        window.location.assign('/login');
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  if (pathname === '/login') return children;
  if (!ready || (pathname !== '/change-password' && !user)) return <p className="page-content">Đang kiểm tra phiên đăng nhập…</p>;
  return <SessionContext.Provider value={user}>{children}</SessionContext.Provider>;
}
