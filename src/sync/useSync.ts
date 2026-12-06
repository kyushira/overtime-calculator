'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  SYNC_KEY,
  WORKER_URL,
  collectBundle,
  decryptString,
  defaultSyncState,
  deriveKey,
  encryptString,
  fetchRemote,
  filterSyncEntries,
  generateCode,
  isLinked,
  isValidCode,
  normalizeCode,
  parseBundle,
  parseSyncState,
  putRemote,
  shouldApplyRemote,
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
  push(): Promise<void>;
  pull(): Promise<void>;
  syncNow(): Promise<void>;
  link(code: string, opts?: { pullFirst?: boolean }): Promise<LinkResult>;
  createLink(): Promise<CreateResult>;
  unlink(): void;
}

const OFFLINE_MSG = "You're offline. Sync will resume when you're back online.";
const FAILED_MSG = 'Sync failed. Try again.';
const DECRYPT_MSG = 'This code cannot open the saved data. Check the code and try again.';
const PUSH_DEBOUNCE_MS = 2000;
const POLL_MS = 1500;

/** Remote data would not decrypt with this code. */
class DecryptFailed extends Error {}

type PullOutcome = 'applied' | 'missing' | 'current';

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

function writeEntries(entries: Record<string, string>): void {
  for (const [k, v] of Object.entries(filterSyncEntries(entries))) localStorage.setItem(k, v);
}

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

  const commit = (next: SyncState) => {
    writeState(next);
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

  /** Guards async work against unlink (or a relink) happening while a request is in flight. */
  const stillLinkedTo = (code: string) => stateRef.current.code === code;

  const reportError = (e: unknown) => {
    setStatus(isOffline(e) ? 'offline' : 'error');
    setError(messageFor(e));
  };

  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queueRef.current.then(task);
    queueRef.current = run.catch(() => undefined);
    return run;
  };

  /** Fetch and apply the remote copy if it is newer. Does not reload; the caller decides. */
  const pullInner = async (): Promise<PullOutcome> => {
    const s = stateRef.current;
    if (s.code === null) return 'current';
    const code = s.code;
    const remote = await fetchRemote(fetch, s.workerUrl, code);
    if (remote === null) return 'missing';
    if (!shouldApplyRemote(remote.updatedAt, s.lastSyncedAt)) return 'current';

    let bundle: Record<string, string>;
    try {
      bundle = parseBundle(await decryptString(await keyFor(code), remote.data));
    } catch {
      throw new DecryptFailed();
    }
    if (!stillLinkedTo(code)) return 'current';

    if (collectBundle(readEntries()) === collectBundle(bundle)) {
      commit({ ...stateRef.current, lastSyncedAt: remote.updatedAt });
      return 'current';
    }
    writeEntries(bundle);
    commit({ ...stateRef.current, lastSyncedAt: remote.updatedAt });
    snapshotRef.current = snapshot();
    return 'applied';
  };

  /** Encrypt the local bundle and PUT it. Handles a rejected (older) write by pulling instead. */
  const pushInner = async (): Promise<void> => {
    const s = stateRef.current;
    if (s.code === null) return;
    const code = s.code;
    setStatus('syncing');
    const updatedAt = Date.now();
    const data = await encryptString(await keyFor(code), snapshot());
    const res = await putRemote(fetch, s.workerUrl, code, { updatedAt, data });
    if (!stillLinkedTo(code)) return;

    if (res.updatedAt > updatedAt) {
      // The server kept a newer copy, so ours was not stored. Take theirs; never record it as synced.
      if ((await pullInner()) === 'applied') {
        reloadPage();
        return;
      }
      setStatus('idle');
      setError(null);
      return;
    }
    commit({ ...stateRef.current, lastSyncedAt: res.updatedAt });
    setStatus('idle');
    setError(null);
  };

  const push = () =>
    enqueue(async () => {
      if (stateRef.current.code === null) return;
      try {
        await pushInner();
      } catch (e) {
        reportError(e);
      }
    });

  const pull = () =>
    enqueue(async () => {
      if (stateRef.current.code === null) return;
      setStatus('syncing');
      try {
        const outcome = await pullInner();
        if (outcome === 'applied') {
          reloadPage();
          return;
        }
        if (outcome === 'missing') await pushInner();
        else {
          setStatus('idle');
          setError(null);
        }
      } catch (e) {
        reportError(e);
      }
    });

  const syncNow = () =>
    enqueue(async () => {
      if (stateRef.current.code === null) return;
      setStatus('syncing');
      try {
        if ((await pullInner()) === 'applied') {
          reloadPage();
          return;
        }
        await pushInner();
      } catch (e) {
        reportError(e);
      }
    });

  const schedulePush = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void push();
    }, PUSH_DEBOUNCE_MS);
  };

  const link = (input: string, opts: { pullFirst?: boolean } = {}): Promise<LinkResult> =>
    enqueue(async (): Promise<LinkResult> => {
      const code = normalizeCode(input);
      if (!isValidCode(code)) return { ok: false, error: 'Enter the 8-character code, like K7P2-M9QX.' };
      setError(null);

      if (opts.pullFirst === false) {
        try {
          commit({ ...defaultSyncState(), code, lastSyncedAt: null });
          snapshotRef.current = snapshot();
          await pushInner();
        } catch (e) {
          reportError(e);
        }
        return { ok: true };
      }

      setStatus('syncing');
      try {
        const remote = await fetchRemote(fetch, WORKER_URL, code);
        if (remote === null) {
          setStatus('idle');
          return { ok: false, error: 'No data found for this code. Check it on your other device.' };
        }
        let bundle: Record<string, string>;
        try {
          bundle = parseBundle(await decryptString(await keyFor(code), remote.data));
        } catch {
          setStatus('idle');
          return { ok: false, error: DECRYPT_MSG };
        }
        writeEntries(bundle);
        commit({ ...defaultSyncState(), code, lastSyncedAt: remote.updatedAt });
        reloadPage();
        return { ok: true };
      } catch (e) {
        reportError(e);
        return { ok: false, error: messageFor(e) };
      }
    });

  const createLink = (): Promise<CreateResult> =>
    enqueue(async (): Promise<CreateResult> => {
      const code = generateCode();
      try {
        commit({ ...defaultSyncState(), code, lastSyncedAt: null });
      } catch {
        return { ok: false, error: 'Could not save the link on this device.' };
      }
      setError(null);
      snapshotRef.current = snapshot();
      try {
        await pushInner();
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
    setStatus('idle');
    setError(null);
  };

  // Mount: read the stored link, pull once if linked, then watch for local edits.
  useEffect(() => {
    const initial = readSyncState();
    stateRef.current = initial;
    setState(initial);
    snapshotRef.current = snapshot();
    setReady(true);
    if (isLinked(initial)) void pull();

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
        const s = readSyncState();
        stateRef.current = s;
        setState(s);
      }
      checkLocal();
    };
    const onOnline = () => {
      if (stateRef.current.code !== null) void syncNow();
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
    push,
    pull,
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
