'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  DecryptFailed,
  joinLink,
  resolveConflict,
  syncOnce,
  type ConflictChoice,
  type EntryStore,
  type SyncEnv,
  type SyncOutcome,
} from './syncEngine';
import {
  SYNC_KEY,
  collectBundle,
  defaultSyncState,
  deriveKey,
  generateCode,
  isLinked,
  isValidCode,
  normalizeCode,
  parseSyncState,
  type SyncState,
  type SyncStatus,
} from './syncModel';

export type LinkResult = { ok: true } | { ok: false; error: string };
export type CreateResult = { ok: true; code: string } | { ok: false; error: string };

export interface SyncApi {
  /** False until the first client render has read localStorage. */
  ready: boolean;
  state: SyncState;
  linked: boolean;
  status: SyncStatus;
  /** User-facing message only. Never contains the code or plaintext. */
  error: string | null;
  /** Set while this device and the online copy both have changes. Nothing is synced until resolved. */
  conflict: { remoteUpdatedAt: number } | null;
  /** True while the "which copy?" prompt should be on screen. */
  promptOpen: boolean;
  resolve(choice: ConflictChoice): Promise<void>;
  /** "Decide later": hides the prompt. Both copies stay as they are. */
  dismissPrompt(): void;
  /** Sync on request; also brings a dismissed prompt back. */
  syncNow(): Promise<void>;
  link(code: string): Promise<LinkResult>;
  createLink(): Promise<CreateResult>;
  unlink(): void;
}

const OFFLINE_MSG = "You're offline. Sync will resume when you're back online.";
const FAILED_MSG = 'Sync failed. Try again.';
const DECRYPT_MSG = 'This code cannot open the saved data. Check the code and try again.';
const PUSH_DEBOUNCE_MS = 2000;
const POLL_MS = 1500;

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readSyncState(): SyncState {
  return parseSyncState(readStorage(SYNC_KEY));
}

function readEntries(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('otcalc.') && k !== SYNC_KEY) {
        const v = localStorage.getItem(k);
        if (v !== null) out[k] = v;
      }
    }
  } catch {
    /* storage blocked: treat as empty */
  }
  return out;
}

function snapshot(): string {
  return collectBundle(readEntries());
}

const store: EntryStore = {
  read: readEntries,
  set: (k, v) => localStorage.setItem(k, v),
  remove: (k) => localStorage.removeItem(k),
};

function writeState(s: SyncState): void {
  localStorage.setItem(SYNC_KEY, JSON.stringify(s));
}

function reloadPage(): void {
  window.location.reload();
}

/** fetch rejects with TypeError on network failure; a browser-reported offline state counts too. */
function isOffline(e: unknown): boolean {
  return (typeof navigator !== 'undefined' && navigator.onLine === false) || e instanceof TypeError;
}

function messageFor(e: unknown): string {
  if (e instanceof DecryptFailed) return DECRYPT_MSG;
  if (isOffline(e)) return OFFLINE_MSG;
  return FAILED_MSG;
}

/**
 * The sync engine. Mounted once by SyncProvider (app/layout.tsx) so background sync runs on every
 * page; pages read it through useSync(). Operations run one at a time through a queue, and async
 * work reads state from refs so it never sees a stale render.
 */
export function useSyncEngine(): SyncApi {
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<SyncState>(defaultSyncState);
  const [status, setStatus] = useState<SyncStatus>('idle');
  const [error, setError] = useState<string | null>(null);

  const stateRef = useRef<SyncState>(state);
  const keyRef = useRef<{ code: string; key: Promise<CryptoKey> } | null>(null);
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const snapshotRef = useRef<string | null>(null);
  /** The `appliedAt` this tab's screen was built from. A different one means the screen is stale. */
  const appliedRef = useRef<number | undefined>(undefined);
  const [conflict, setConflictState] = useState<SyncApi['conflict']>(null);
  const conflictRef = useRef<SyncApi['conflict']>(null);
  /** The online revision the user chose to "decide later" about. */
  const [dismissed, setDismissed] = useState<number | null>(null);

  const setConflict = (next: SyncApi['conflict']) => {
    conflictRef.current = next;
    setConflictState(next);
    if (next === null) setDismissed(null);
  };

  const commit = (next: SyncState) => {
    writeState(next);
    appliedRef.current = next.appliedAt;
    stateRef.current = next;
    setState(next);
  };

  const keyFor = (code: string): Promise<CryptoKey> => {
    if (keyRef.current?.code === code) return keyRef.current.key;
    const key = deriveKey(code);
    keyRef.current = { code, key };
    key.catch(() => {
      if (keyRef.current?.key === key) keyRef.current = null;
    });
    return key;
  };

  const reportError = (e: unknown) => {
    setStatus(isOffline(e) ? 'offline' : 'error');
    setError(messageFor(e));
  };

  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queueRef.current.then(task);
    queueRef.current = run.catch(() => undefined);
    return run;
  };

  const envBase = {
    // Wrapped: calling window.fetch as a method of another object throws.
    fetchFn: (url: string, init?: RequestInit) => fetch(url, init),
    store,
    commit,
    key: keyFor,
    now: Date.now,
  };

  /**
   * The environment for one operation. State is read from storage, which all tabs share. It goes
   * null (cancelling the operation) on unlink, relink, or another tab replacing local data.
   */
  const envFor = (code: string): SyncEnv => ({
    ...envBase,
    state: () => {
      const saved = readSyncState();
      const current = stateRef.current.code === code && saved.code === code && saved.appliedAt === appliedRef.current;
      return current ? saved : null;
    },
  });

  /** True if another tab replaced local data since this screen loaded; reloads in that case. */
  const reloadIfStale = (): boolean => {
    const saved = readSyncState();
    if (saved.code === null || saved.appliedAt === appliedRef.current) return false;
    reloadPage();
    return true;
  };

  const handle = (outcome: SyncOutcome) => {
    if (outcome.kind === 'cancelled') {
      reloadIfStale();
      return;
    }
    if (outcome.kind === 'applied') {
      reloadPage();
      return;
    }
    setError(null);
    if (outcome.kind === 'conflict') {
      setConflict({ remoteUpdatedAt: outcome.remoteUpdatedAt });
      setStatus('conflict');
    } else {
      setConflict(null);
      setStatus('idle');
      commit({ ...readSyncState(), checkedAt: Date.now() });
    }
  };

  /** One queued operation against the current link. Callers never write without this check. */
  const run = (op: (env: SyncEnv) => Promise<SyncOutcome>) =>
    enqueue(async () => {
      const code = stateRef.current.code;
      if (code === null || reloadIfStale()) return;
      setStatus('syncing');
      try {
        handle(await op(envFor(code)));
      } catch (e) {
        reportError(e);
      }
    });

  const sync = () => run(syncOnce);

  const syncNow = () => {
    setDismissed(null);
    return sync();
  };

  const resolve = (choice: ConflictChoice) =>
    run((env) => {
      const shown = conflictRef.current;
      return shown ? resolveConflict(env, choice, shown.remoteUpdatedAt) : syncOnce(env);
    });

  const dismissPrompt = () => setDismissed(conflictRef.current?.remoteUpdatedAt ?? null);

  const schedulePush = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void sync();
    }, PUSH_DEBOUNCE_MS);
  };

  const link = (input: string): Promise<LinkResult> =>
    enqueue(async (): Promise<LinkResult> => {
      const code = normalizeCode(input);
      if (!isValidCode(code)) return { ok: false, error: 'Enter the 8-character code, like K7P2-M9QX.' };
      setError(null);
      setStatus('syncing');
      try {
        const result = await joinLink(envBase, code);
        if (result === 'joined') {
          reloadPage();
          return { ok: true };
        }
        setStatus('idle');
        return {
          ok: false,
          error: result === 'missing' ? 'No data found for this code. Check it on your other device.' : DECRYPT_MSG,
        };
      } catch (e) {
        reportError(e);
        return { ok: false, error: messageFor(e) };
      }
    });

  const createLink = (): Promise<CreateResult> =>
    enqueue(async (): Promise<CreateResult> => {
      const code = generateCode();
      try {
        commit({ ...defaultSyncState(), code });
      } catch {
        return { ok: false, error: 'Could not save the link on this device.' };
      }
      setError(null);
      snapshotRef.current = snapshot();
      setStatus('syncing');
      try {
        handle(await syncOnce(envFor(code)));
      } catch (e) {
        // The link is saved; the next change or Sync now will retry the upload.
        reportError(e);
      }
      return { ok: true, code };
    });

  const unlink = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    try {
      localStorage.removeItem(SYNC_KEY);
    } catch {
      /* storage blocked */
    }
    keyRef.current = null;
    snapshotRef.current = null;
    const next = defaultSyncState();
    stateRef.current = next;
    setState(next);
    setConflict(null);
    setStatus('idle');
    setError(null);
  };

  // Mount: read the stored link, sync once if linked, then watch for local edits.
  useEffect(() => {
    const initial = readSyncState();
    stateRef.current = initial;
    appliedRef.current = initial.appliedAt;
    setState(initial);
    snapshotRef.current = snapshot();
    setReady(true);
    if (isLinked(initial)) void sync();

    // Same-tab localStorage writes fire no 'storage' event, so poll a cheap snapshot while linked.
    const checkLocal = () => {
      if (stateRef.current.code === null) return;
      const snap = snapshot();
      if (snap !== snapshotRef.current) {
        snapshotRef.current = snap;
        schedulePush();
      }
    };
    const poll = window.setInterval(checkLocal, POLL_MS);
    const onStorage = (e: StorageEvent) => {
      if (e.key === SYNC_KEY || e.key === null) {
        if (reloadIfStale()) return;
        const s = readSyncState();
        stateRef.current = s;
        setState(s);
        if (s.code === null) setConflict(null);
        // Another tab may have settled the conflict.
        else if (conflictRef.current) void sync();
      }
      checkLocal();
    };
    const onOnline = () => {
      void sync();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('online', onOnline);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('online', onOnline);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
    // Mount-only: every function above reads refs and the setters, which are stable.
  }, []);

  return {
    ready,
    state,
    linked: isLinked(state),
    status,
    error,
    conflict,
    promptOpen: conflict !== null && conflict.remoteUpdatedAt !== dismissed,
    resolve,
    dismissPrompt,
    syncNow,
    link,
    createLink,
    unlink,
  };
}

export const SyncContext = createContext<SyncApi | null>(null);

/** Read the app-wide sync engine. Must be rendered under SyncProvider. */
export function useSync(): SyncApi {
  const api = useContext(SyncContext);
  if (!api) throw new Error('useSync must be used inside <SyncProvider>');
  return api;
}

/** Current time, refreshed every `intervalMs`, for relative-time labels. */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
