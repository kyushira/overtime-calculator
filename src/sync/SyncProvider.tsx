'use client';

import type { ReactNode } from 'react';
import { SyncConflictPrompt } from '../components/sync/SyncConflictPrompt';
import { SyncContext, useSyncEngine } from './useSync';

/** Mounts the sync engine once for the whole app (see app/layout.tsx). */
export function SyncProvider({ children }: { children: ReactNode }) {
  const api = useSyncEngine();
  return (
    <SyncContext.Provider value={api}>
      {children}
      <SyncConflictPrompt />
    </SyncContext.Provider>
  );
}
