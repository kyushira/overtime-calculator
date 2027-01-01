/**
 * The sync steps, with storage, fetch, key and clock passed in so they run in tests.
 * Rule: never overwrite either side's changes without the user choosing.
 */

import {
  WORKER_URL,
  collectBundle,
  decideSync,
  decryptString,
  defaultSyncState,
  encryptString,
  fetchRemote,
  filterSyncEntries,
  fingerprint,
  parseBundle,
  putRemote,
  type FetchFn,
  type Fingerprint,
  type SyncState,
} from './syncModel';

export interface EntryStore {
  read(): Record<string, string>;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export interface SyncEnv {
  fetchFn: FetchFn;
  store: EntryStore;
  /** The current link state, or null once this device was unlinked or linked to another code. */
  state(): SyncState | null;
  commit(next: SyncState): void;
  key(code: string): Promise<CryptoKey>;
  now(): number;
}

export type ConflictChoice = 'local' | 'remote';

export type SyncOutcome =
  | { kind: 'synced' }
  /** Local data was replaced: the app must reload. */
  | { kind: 'applied' }
  /** Both sides changed. Nothing was written anywhere. */
  | { kind: 'conflict'; remoteUpdatedAt: number }
  /** Unlinked while working. */
  | { kind: 'cancelled' };

/** Remote data would not decrypt with this code. */
export class DecryptFailed extends Error {}

interface Remote {
  updatedAt: number;
  entries: Record<string, string>;
  print: Fingerprint;
}

async function loadRemote(env: SyncEnv, workerUrl: string, code: string): Promise<Remote | null> {
  const blob = await fetchRemote(env.fetchFn, workerUrl, code);
  if (blob === null) return null;
  let entries: Record<string, string>;
  try {
    entries = parseBundle(await decryptString(await env.key(code), blob.data));
  } catch {
    throw new DecryptFailed();
  }
  return { updatedAt: blob.updatedAt, entries, print: await fingerprint(entries) };
}

/**
 * Copy the online entries into local storage. 'replace' also removes local keys the online copy
 * does not have. Returns true if anything changed.
 */
function writeLocal(store: EntryStore, entries: Record<string, string>, mode: 'merge' | 'replace'): boolean {
  const before = collectBundle(store.read());
  if (mode === 'replace') {
    for (const k of Object.keys(filterSyncEntries(store.read()))) if (!(k in entries)) store.remove(k);
  }
  for (const [k, v] of Object.entries(entries)) store.set(k, v);
  return collectBundle(store.read()) !== before;
}

async function applyRemote(env: SyncEnv, remote: Remote, mode: 'merge' | 'replace'): Promise<SyncOutcome> {
  const changed = writeLocal(env.store, remote.entries, mode);
  const local = await fingerprint(env.store.read());
  const s = env.state();
  if (!s) return { kind: 'cancelled' };
  env.commit({
    ...settled(s),
    lastSyncedAt: remote.updatedAt,
    base: { ...local, remote: remote.print.data },
    ...(changed && { appliedAt: env.now() }),
  });
  return { kind: changed ? 'applied' : 'synced' };
}

/** The state without its unconfirmed upload. */
function settled({ pending: _, ...state }: SyncState): SyncState {
  return state;
}

/** If the online copy is the upload whose reply we never got, record it as synced. */
function confirmPending(env: SyncEnv, s: SyncState, remote: Remote | null): SyncState {
  const p = s.pending;
  if (!p || !remote || remote.updatedAt !== p.updatedAt || remote.print.all !== p.all) return s;
  const next: SyncState = {
    ...settled(s),
    lastSyncedAt: p.updatedAt,
    base: { data: p.data, all: p.all, remote: p.data },
  };
  env.commit(next);
  return next;
}

/** Upload this device's data on top of `remote`. 'rejected': the server holds something newer. */
async function upload(env: SyncEnv, code: string, remote: Remote | null): Promise<'synced' | 'cancelled' | 'rejected'> {
  const entries = filterSyncEntries(env.store.read());
  const print = await fingerprint(entries);
  const data = await encryptString(await env.key(code), collectBundle(entries));
  const s = env.state();
  if (!s) return 'cancelled';
  const seen = Math.max(remote?.updatedAt ?? 0, s.lastSyncedAt ?? 0);
  // Revisions only move forward, even when this device's clock is behind.
  const updatedAt = Math.max(env.now(), seen + 1);
  env.commit({ ...s, pending: { updatedAt, ...print } });
  const res = await putRemote(env.fetchFn, s.workerUrl, code, { updatedAt, data, baseUpdatedAt: seen });
  const after = env.state();
  if (!after) return 'cancelled';
  if (res.conflict || res.updatedAt > updatedAt) return 'rejected';
  env.commit({ ...settled(after), lastSyncedAt: res.updatedAt, base: { ...print, remote: print.data } });
  return 'synced';
}

/** Check the online copy, then upload, load, or report a conflict. */
export async function syncOnce(env: SyncEnv): Promise<SyncOutcome> {
  // Retries cover an edit made mid-check, or another device uploading between our check and PUT.
  for (let attempt = 0; attempt < 3; attempt++) {
    const start = env.state();
    if (!start?.code) return { kind: 'cancelled' };
    const code = start.code;
    const remote = await loadRemote(env, start.workerUrl, code);
    const seen = collectBundle(env.store.read());
    const local = await fingerprint(env.store.read());
    let s = env.state();
    if (!s) return { kind: 'cancelled' };
    // Nothing may be replaced on the strength of a stale look at local data.
    if (collectBundle(env.store.read()) !== seen) continue;
    s = confirmPending(env, s, remote);

    const action = decideSync({
      local,
      remote: remote && { ...remote.print, updatedAt: remote.updatedAt },
      base: s.base,
      lastSyncedAt: s.lastSyncedAt,
    });
    if (action === 'none') return { kind: 'synced' };
    if (action === 'push') {
      const result = await upload(env, code, remote);
      if (result === 'rejected') continue;
      return { kind: result };
    }
    // Every other action needs an online copy.
    if (!remote) break;
    if (action === 'conflict') return { kind: 'conflict', remoteUpdatedAt: remote.updatedAt };
    if (action === 'pull') return applyRemote(env, remote, 'merge');
    env.commit({ ...settled(s), lastSyncedAt: remote.updatedAt, base: { ...local, remote: remote.print.data } });
    return { kind: 'synced' };
  }
  throw new Error('sync did not settle');
}

/**
 * Apply the user's answer to a conflict. `shownRevision` is the online copy they were asked about:
 * if a newer one has arrived since, nothing is overwritten and they are asked again.
 */
export async function resolveConflict(env: SyncEnv, choice: ConflictChoice, shownRevision: number): Promise<SyncOutcome> {
  const s = env.state();
  if (!s?.code) return { kind: 'cancelled' };
  const remote = await loadRemote(env, s.workerUrl, s.code);
  if (remote === null || remote.updatedAt > shownRevision) return syncOnce(env);
  // The relay can briefly serve an old copy; do not act on one.
  if (remote.updatedAt < shownRevision) throw new Error('online copy is out of date');
  if (choice === 'remote') return applyRemote(env, remote, 'replace');
  const result = await upload(env, s.code, remote);
  return result === 'rejected' ? syncOnce(env) : { kind: result };
}

export type JoinResult = 'joined' | 'missing' | 'undecryptable';

/** Link this device to an existing code and load its data (the user asked for exactly that). */
export async function joinLink(env: Omit<SyncEnv, 'state'>, code: string): Promise<JoinResult> {
  let remote: Remote | null;
  try {
    remote = await loadRemote({ ...env, state: () => null }, WORKER_URL, code);
  } catch (e) {
    if (e instanceof DecryptFailed) return 'undecryptable';
    throw e;
  }
  if (remote === null) return 'missing';
  writeLocal(env.store, remote.entries, 'merge');
  const local = await fingerprint(env.store.read());
  env.commit({
    ...defaultSyncState(),
    code,
    lastSyncedAt: remote.updatedAt,
    base: { ...local, remote: remote.print.data },
    appliedAt: env.now(),
  });
  return 'joined';
}
