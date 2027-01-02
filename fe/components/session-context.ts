'use client';

import { createContext, useContext } from 'react';
import type { SessionUser } from '../lib/api';

export const SessionContext = createContext<SessionUser | null>(null);

export function useSession() {
  return useContext(SessionContext);
}
