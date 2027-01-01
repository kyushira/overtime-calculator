import { beforeAll, describe, expect, it } from 'vitest';
import {
  CODE_ALPHABET,
  SYNC_KEY,
  SyncHttpError,
  WORKER_URL,
  collectBundle,
  decideSync,
  decryptString,
  defaultSyncState,
  deriveKey,
  encryptString,
  fetchRemote,
  fingerprint,
  formatRelative,
  generateCode,
  isLinked,
  isValidCode,
  normalizeCode,
  parseBundle,
  parseSyncState,
  putRemote,
  shouldApplyRemote,
  syncStatusText,
  type FetchFn,
} from './syncModel';

const CODE = 'K7P2-M9QX';

/** Deterministic rng: fills the array from a fixed list of byte values. */
function fixedRng(values: number[]) {
  return (bytes: Uint8Array) => {
    for (let i = 0; i < bytes.length; i++) bytes[i] = values[i % values.length];
  };
}

/** Fake fetch that answers with the given handler and records each call. */
function fakeFetch(handler: (url: string, init?: RequestInit) => Response) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fn: FetchFn = async (url, init) => {
    calls.push({ url, init });
    return handler(url, init);
  };
  return { fn, calls };
}

describe('generateCode', () => {
  it('returns XXXX-XXXX drawn only from the unambiguous alphabet', () => {
    for (let i = 0; i < 200; i++) {
      const code = generateCode();
      expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      expect(code).not.toMatch(/[IO01]/);
    }
  });

  it('uses 32 symbols: A-Z without I and O, plus 2-9', () => {
    expect(CODE_ALPHABET).toHaveLength(32);
    expect(new Set(CODE_ALPHABET).size).toBe(32);
    expect(CODE_ALPHABET).not.toMatch(/[IO01]/);
  });

  it('matches the expected string for a known rng sequence', () => {
    // index: 0->A, 1->B, 2->C, 3->D, 4->E, 5->F, 6->G, 7->H
    expect(generateCode(fixedRng([0, 1, 2, 3, 4, 5, 6, 7]))).toBe('ABCD-EFGH');
    // 255 % 32 = 31 -> '9', and 0 -> 'A'
    expect(generateCode(fixedRng([255, 0, 255, 0, 255, 0, 255, 0]))).toBe('9A9A-9A9A');
  });

  it('uses real crypto randomness by default (codes differ)', () => {
    const codes = new Set(Array.from({ length: 20 }, () => generateCode()));
    expect(codes.size).toBeGreaterThan(15);
  });
});

describe('normalizeCode / isValidCode', () => {
  it('trims, uppercases and inserts the dash into an 8-character code', () => {
    expect(normalizeCode('  k7p2m9qx  ')).toBe(CODE);
    expect(normalizeCode('k7p2 m9qx')).toBe(CODE);
  });

  it('leaves an already-dashed code as is (uppercased)', () => {
    expect(normalizeCode('k7p2-m9qx')).toBe(CODE);
    expect(normalizeCode(CODE)).toBe(CODE);
  });

  it('accepts only the XXXX-XXXX shape, case-insensitively', () => {
    expect(isValidCode(CODE)).toBe(true);
    expect(isValidCode('k7p2-m9qx')).toBe(true);
    expect(isValidCode('K7P2M9QX')).toBe(false);
    expect(isValidCode('K7P-M9QX')).toBe(false);
    expect(isValidCode('K7P2-M9Q')).toBe(false);
    expect(isValidCode('K7P2-M9Q@')).toBe(false);
    expect(isValidCode('')).toBe(false);
  });

  it('rejects a too-short input even after normalizing', () => {
    expect(isValidCode(normalizeCode('K7P2'))).toBe(false);
  });
});

describe('deriveKey / encryptString / decryptString', () => {
  let key: CryptoKey;
  beforeAll(async () => {
    key = await deriveKey(CODE);
  });

  it('round-trips plaintext, including non-ASCII text', async () => {
    const plain = JSON.stringify({ 'otcalc.config.v1': '{"rate":"S$12.50 ✓"}' });
    const b64 = await encryptString(key, plain);
    expect(b64).not.toContain(plain);
    expect(await decryptString(key, b64)).toBe(plain);
  });

  it('round-trips a larger payload', async () => {
    const plain = 'x'.repeat(200_000);
    expect(await decryptString(key, await encryptString(key, plain))).toBe(plain);
  });

  it('gives a different IV (and so different ciphertext) on every call', async () => {
    const a = await encryptString(key, 'same');
    const b = await encryptString(key, 'same');
    expect(a).not.toBe(b);
    // First 12 bytes after base64 decode are the IV.
    const ivA = atob(a).slice(0, 12);
    const ivB = atob(b).slice(0, 12);
    expect(ivA).not.toBe(ivB);
  });

  it('fails to decrypt with a different code', async () => {
    const other = await deriveKey('ABCD-2345');
    const b64 = await encryptString(key, 'secret');
    await expect(decryptString(other, b64)).rejects.toThrow();
  });

  it('fails to decrypt tampered ciphertext', async () => {
    const raw = Uint8Array.from(atob(await encryptString(key, 'secret')), (c) => c.charCodeAt(0));
    raw[raw.length - 1] ^= 0x01;
    const tampered = btoa(String.fromCharCode(...raw));
    await expect(decryptString(key, tampered)).rejects.toThrow();
  });

  it('rejects input too short to hold an IV and tag', async () => {
    await expect(decryptString(key, btoa('short'))).rejects.toThrow();
  });

  it('derives the same key for the same code regardless of case', async () => {
    const lower = await deriveKey('k7p2-m9qx');
    const b64 = await encryptString(key, 'case check');
    expect(await decryptString(lower, b64)).toBe('case check');
  });
});

describe('collectBundle / parseBundle', () => {
  it('keeps only otcalc.* keys and never the sync metadata key', () => {
    const bundle = collectBundle({
      'otcalc.config.v1': '{}',
      [SYNC_KEY]: '{"code":"K7P2-M9QX"}',
      'other.app.key': 'nope',
      'otcalc.form.v1': '{"a":1}',
    });
    const parsed = JSON.parse(bundle) as Record<string, string>;
    expect(Object.keys(parsed).sort()).toEqual(['otcalc.config.v1', 'otcalc.form.v1']);
    expect(bundle).not.toContain('K7P2-M9QX');
  });

  it('is deterministic regardless of insertion order', () => {
    expect(collectBundle({ 'otcalc.b': '2', 'otcalc.a': '1' })).toBe(collectBundle({ 'otcalc.a': '1', 'otcalc.b': '2' }));
  });

  it('round-trips through parseBundle', () => {
    const entries = { 'otcalc.a': '1', 'otcalc.b': '{"x":true}' };
    expect(parseBundle(collectBundle(entries))).toEqual(entries);
  });

  it('parseBundle drops non-otcalc keys and non-string values', () => {
    const parsed = parseBundle(JSON.stringify({ 'otcalc.ok': 'v', 'evil': 'x', 'otcalc.num': 5, [SYNC_KEY]: 'y' }));
    expect(parsed).toEqual({ 'otcalc.ok': 'v' });
  });

  it('parseBundle throws on a non-object payload', () => {
    expect(() => parseBundle('[1,2]')).toThrow();
    expect(() => parseBundle('"text"')).toThrow();
    expect(() => parseBundle('not json')).toThrow();
  });
});

describe('parseSyncState', () => {
  it('returns the unlinked default for missing or unreadable data', () => {
    expect(parseSyncState(null)).toEqual(defaultSyncState());
    expect(parseSyncState('')).toEqual(defaultSyncState());
    expect(parseSyncState('{not json')).toEqual(defaultSyncState());
    expect(parseSyncState('[]')).toEqual(defaultSyncState());
    expect(parseSyncState('{"v":2,"code":"K7P2-M9QX"}')).toEqual(defaultSyncState());
  });

  it('reads a valid linked state and normalizes the code', () => {
    const s = parseSyncState(JSON.stringify({ v: 1, code: 'k7p2m9qx', workerUrl: 'https://evil.example', lastSyncedAt: 1234 }));
    expect(s).toEqual({ v: 1, code: CODE, workerUrl: WORKER_URL, lastSyncedAt: 1234 });
    expect(isLinked(s)).toBe(true);
  });

  it('treats a malformed code as unlinked', () => {
    const s = parseSyncState(JSON.stringify({ v: 1, code: 'NOPE', lastSyncedAt: null }));
    expect(s.code).toBeNull();
    expect(isLinked(s)).toBe(false);
  });

  it('drops a bad lastSyncedAt but keeps the link', () => {
    expect(parseSyncState(JSON.stringify({ v: 1, code: CODE, lastSyncedAt: 'yesterday' })).lastSyncedAt).toBeNull();
    expect(parseSyncState(JSON.stringify({ v: 1, code: CODE, lastSyncedAt: -5 })).lastSyncedAt).toBeNull();
    expect(parseSyncState(JSON.stringify({ v: 1, code: CODE })).code).toBe(CODE);
  });

  it('reads the newer optional fields and drops a malformed base', () => {
    const base = { data: 'd', all: 'a', remote: 'r' };
    const raw = { v: 1, code: CODE, lastSyncedAt: 5, base, checkedAt: 6, appliedAt: 7 };
    expect(parseSyncState(JSON.stringify(raw))).toEqual({ ...raw, workerUrl: WORKER_URL });
    expect(parseSyncState(JSON.stringify({ ...raw, base: { data: 'd' } })).base).toBeUndefined();
  });

  it('always uses the hardcoded worker URL', () => {
    expect(WORKER_URL).toBe('https://otcalc-sync.otcalc.workers.dev');
    expect(defaultSyncState().workerUrl).toBe(WORKER_URL);
  });
});

describe('shouldApplyRemote', () => {
  it('applies a remote copy newer than the last sync', () => {
    expect(shouldApplyRemote(6, 5)).toBe(true);
    expect(shouldApplyRemote(5, null)).toBe(true);
  });

  it('does not apply an equal or older remote copy', () => {
    expect(shouldApplyRemote(5, 5)).toBe(false);
    expect(shouldApplyRemote(4, 5)).toBe(false);
    expect(shouldApplyRemote(0, null)).toBe(false);
  });
});

describe('fingerprint', () => {
  it('ignores view settings in `data` but not in `all`', async () => {
    const a = await fingerprint({ 'otcalc.form.v1': '1', 'otcalc.tab.v1': 'a' });
    const b = await fingerprint({ 'otcalc.form.v1': '1', 'otcalc.tab.v1': 'b' });
    expect(a.data).toBe(b.data);
    expect(a.all).not.toBe(b.all);
  });
});

describe('decideSync', () => {
  const print = (data: string, view = '') => ({ data, all: data + view });
  const base = { ...print('A'), remote: 'A' };
  const decide = (local: string, remote: string | null, at = 20, known: typeof base | undefined = base) =>
    decideSync({
      local: print(local),
      remote: remote === null ? null : { ...print(remote), updatedAt: at },
      base: known,
      lastSyncedAt: 10,
    });

  it('uploads when nothing is stored online', () => {
    expect(decide('B', null)).toBe('push');
  });

  it('uploads a local-only change', () => {
    expect(decide('B', 'A', 10)).toBe('push');
  });

  it('loads a remote-only change', () => {
    expect(decide('A', 'B')).toBe('pull');
  });

  it('asks when both changed', () => {
    expect(decide('B', 'C')).toBe('conflict');
  });

  it('just records two identical copies', () => {
    expect(decide('B', 'B')).toBe('record');
  });

  it('does nothing when neither changed', () => {
    expect(decide('A', 'A', 10)).toBe('record');
    expect(decide('A', 'Z', 9)).toBe('none');
  });

  it('treats the same revision holding other data as changed', () => {
    expect(decide('B', 'C', 10)).toBe('conflict');
    expect(decide('A', 'C', 10)).toBe('pull');
  });

  it('old saved data (no base): asks only if the online copy is newer and different', () => {
    const old = (local: string, remote: string, at: number) =>
      decideSync({ local: print(local), remote: { ...print(remote), updatedAt: at }, lastSyncedAt: 10 });
    expect(old('B', 'C', 20)).toBe('conflict');
    expect(old('B', 'A', 10)).toBe('push');
    expect(old('A', 'A', 20)).toBe('record');
  });

  it('does not ask over view settings alone', () => {
    const remoteViewOnly = decideSync({
      local: print('B'),
      remote: { ...print('A', 'x'), updatedAt: 20 },
      base,
      lastSyncedAt: 10,
    });
    expect(remoteViewOnly).toBe('push');
    const localViewOnly = decideSync({
      local: print('A', 'y'),
      remote: { ...print('B'), updatedAt: 20 },
      base,
      lastSyncedAt: 10,
    });
    expect(localViewOnly).toBe('pull');
  });
});

describe('fetchRemote', () => {
  it('returns null on 404 (no data yet)', async () => {
    const { fn } = fakeFetch(() => new Response(JSON.stringify({ error: 'not_found' }), { status: 404 }));
    expect(await fetchRemote(fn, WORKER_URL, CODE)).toBeNull();
  });

  it('GETs /{code} and returns the blob', async () => {
    const { fn, calls } = fakeFetch(
      () => new Response(JSON.stringify({ v: 1, updatedAt: 42, data: 'abc' }), { status: 200 }),
    );
    expect(await fetchRemote(fn, WORKER_URL, CODE)).toEqual({ updatedAt: 42, data: 'abc' });
    expect(calls[0].url).toBe(`${WORKER_URL}/${CODE}`);
    expect(calls[0].init?.method).toBe('GET');
  });

  it('throws SyncHttpError with the status and without the code in the message', async () => {
    const { fn } = fakeFetch(() => new Response('boom', { status: 500 }));
    const err = await fetchRemote(fn, WORKER_URL, CODE).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SyncHttpError);
    expect((err as SyncHttpError).status).toBe(500);
    expect((err as Error).message).not.toContain(CODE);
  });

  it('rejects a malformed body', async () => {
    const { fn } = fakeFetch(() => new Response(JSON.stringify({ v: 1, updatedAt: 'x', data: 'a' }), { status: 200 }));
    await expect(fetchRemote(fn, WORKER_URL, CODE)).rejects.toThrow();
  });
});

describe('putRemote', () => {
  it('PUTs a JSON body to /{code} and returns the stored timestamp', async () => {
    const { fn, calls } = fakeFetch(
      () => new Response(JSON.stringify({ v: 1, updatedAt: 99 }), { status: 200 }),
    );
    const res = await putRemote(fn, WORKER_URL, CODE, { updatedAt: 50, data: 'ct' });
    expect(res).toEqual({ v: 1, updatedAt: 99 });
    expect(calls[0].url).toBe(`${WORKER_URL}/${CODE}`);
    expect(calls[0].init?.method).toBe('PUT');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ updatedAt: 50, data: 'ct' });
  });

  it('sends baseUpdatedAt and reports a refused write', async () => {
    const { fn, calls } = fakeFetch(
      () => new Response(JSON.stringify({ v: 1, updatedAt: 99, conflict: true }), { status: 200 }),
    );
    const res = await putRemote(fn, WORKER_URL, CODE, { updatedAt: 120, data: 'ct', baseUpdatedAt: 50 });
    expect(res).toEqual({ v: 1, updatedAt: 99, conflict: true });
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ updatedAt: 120, data: 'ct', baseUpdatedAt: 50 });
  });

  it('throws on a non-2xx response', async () => {
    const { fn } = fakeFetch(() => new Response('{}', { status: 400 }));
    await expect(putRemote(fn, WORKER_URL, CODE, { updatedAt: 1, data: 'x' })).rejects.toBeInstanceOf(SyncHttpError);
  });
});

describe('formatRelative', () => {
  const now = Date.UTC(2026, 11, 6, 12, 0, 0);

  it('reads "never" when there is no sync yet', () => {
    expect(formatRelative(null, now)).toBe('never');
  });

  it('reads short spans in minutes, hours and days', () => {
    expect(formatRelative(now - 10_000, now)).toBe('just now');
    expect(formatRelative(now - 2 * 60_000, now)).toBe('2m ago');
    expect(formatRelative(now - 3 * 3_600_000, now)).toBe('3h ago');
    expect(formatRelative(now - 2 * 86_400_000, now)).toBe('2d ago');
  });

  it('falls back to a date after a week', () => {
    const out = formatRelative(now - 30 * 86_400_000, now);
    expect(out).not.toMatch(/ago|just now|never/);
    expect(out.length).toBeGreaterThan(0);
  });
});

describe('syncStatusText', () => {
  const linked = { v: 1 as const, code: CODE, workerUrl: WORKER_URL, lastSyncedAt: 0 };
  const now = 2 * 60_000;

  it('shows the not-linked prompt', () => {
    expect(syncStatusText(defaultSyncState(), 'idle', now)).toBe('Sync: Not linked — Link');
  });

  it('shows the synced time when linked', () => {
    expect(syncStatusText(linked, 'idle', now)).toBe('Sync: Synced · 2m ago');
  });

  it('shows linked-but-never-synced', () => {
    expect(syncStatusText({ ...linked, lastSyncedAt: null }, 'idle', now)).toBe('Sync: Linked · not synced yet');
  });

  it('shows syncing, offline and error states', () => {
    expect(syncStatusText(linked, 'syncing', now)).toBe('Sync: Syncing…');
    expect(syncStatusText(linked, 'offline', now)).toBe('Sync: Offline');
    expect(syncStatusText(linked, 'error', now)).toBe('Sync: Sync error');
  });
});
