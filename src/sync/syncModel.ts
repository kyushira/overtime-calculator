/**
 * Pure sync model for cross-device sync. No React and no direct localStorage here.
 * Crypto randomness and fetch are injectable so the module is unit-testable.
 *
 * Data is encrypted on the device before it leaves; the Worker stores ciphertext only.
 */

export const WORKER_URL = 'https://otcalc-sync.otcalc.workers.dev';
/** localStorage key for the sync metadata. Never included in the bundle. */
export const SYNC_KEY = 'otcalc.sync.v1';

const DATA_PREFIX = 'otcalc.';
const KDF_SALT = 'otcalc-sync-v1';
const KDF_ITERATIONS = 100_000;
const IV_BYTES = 12;

/** Unambiguous: A-Z without I and O, plus 2-9. 32 symbols, so byte % 32 is unbiased. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type SyncStatus = 'idle' | 'syncing' | 'error' | 'offline';

export interface SyncState {
  v: 1;
  code: string | null;
  workerUrl: string;
  lastSyncedAt: number | null;
}

/** Fills the array with random bytes (same shape as crypto.getRandomValues). */
export type RandomFill = (bytes: Uint8Array) => void;

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export interface RemoteBlob {
  updatedAt: number;
  data: string;
}

/** Thrown for non-2xx responses (other than 404, which is a normal "no data yet"). Carries no code. */
export class SyncHttpError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`sync request failed with status ${status}`);
    this.name = 'SyncHttpError';
    this.status = status;
  }
}

const defaultFill: RandomFill = (bytes) => {
  globalThis.crypto.getRandomValues(bytes);
};

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

export function defaultSyncState(): SyncState {
  return { v: 1, code: null, workerUrl: WORKER_URL, lastSyncedAt: null };
}

export function isLinked(s: SyncState): boolean {
  return s.code !== null;
}

/** Tolerant parse: anything unreadable becomes the unlinked default. The worker URL is always the hardcoded one. */
export function parseSyncState(raw: string | null): SyncState {
  if (!raw) return defaultSyncState();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return defaultSyncState();
  }
  if (!isRecord(parsed) || parsed.v !== 1) return defaultSyncState();

  const code = typeof parsed.code === 'string' ? normalizeCode(parsed.code) : '';
  const lastSyncedAt =
    typeof parsed.lastSyncedAt === 'number' && Number.isFinite(parsed.lastSyncedAt) && parsed.lastSyncedAt >= 0
      ? parsed.lastSyncedAt
      : null;
  return {
    v: 1,
    code: isValidCode(code) ? code : null,
    workerUrl: WORKER_URL,
    lastSyncedAt,
  };
}

/** Random XXXX-XXXX code from the unambiguous alphabet. */
export function generateCode(fill: RandomFill = defaultFill): string {
  const bytes = new Uint8Array(8);
  fill(bytes);
  let out = '';
  for (let i = 0; i < 8; i++) out += CODE_ALPHABET[bytes[i] % 32];
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

/** Trim, drop inner spaces, uppercase, and add the dash to an 8-character code. */
export function normalizeCode(input: string): string {
  const compact = input.replace(/\s+/g, '').toUpperCase();
  if (/^[A-Z0-9]{8}$/.test(compact)) return `${compact.slice(0, 4)}-${compact.slice(4)}`;
  return compact;
}

export function isValidCode(code: string): boolean {
  return /^[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(code);
}

/** PBKDF2-SHA256 (fixed salt, 100k iterations) -> AES-GCM 256. The code is uppercased first. */
export async function deriveKey(code: string): Promise<CryptoKey> {
  const subtle = globalThis.crypto.subtle;
  const enc = new TextEncoder();
  const base = await subtle.importKey('raw', enc.encode(code.toUpperCase()), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', salt: enc.encode(KDF_SALT), iterations: KDF_ITERATIONS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** AES-GCM with a fresh random 12-byte IV. Output: base64(iv || ciphertext). */
export async function encryptString(key: CryptoKey, plaintext: string, fill: RandomFill = defaultFill): Promise<string> {
  const iv = new Uint8Array(IV_BYTES);
  fill(iv);
  const ct = new Uint8Array(
    await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plaintext)),
  );
  const out = new Uint8Array(IV_BYTES + ct.length);
  out.set(iv, 0);
  out.set(ct, IV_BYTES);
  return bytesToBase64(out);
}

/** Inverse of encryptString. Throws if the key is wrong or the data was altered (AES-GCM tag check). */
export async function decryptString(key: CryptoKey, b64: string): Promise<string> {
  const bytes = base64ToBytes(b64);
  if (bytes.length <= IV_BYTES) throw new Error('ciphertext too short');
  const iv = bytes.slice(0, IV_BYTES);
  const ct = bytes.slice(IV_BYTES);
  const pt = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  return new TextDecoder().decode(pt);
}

/** Keeps only otcalc.* keys except the sync metadata key, sorted so equal data gives equal strings. */
export function filterSyncEntries(entries: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of Object.keys(entries).sort()) {
    const v = entries[k];
    if (k !== SYNC_KEY && k.startsWith(DATA_PREFIX) && typeof v === 'string') out[k] = v;
  }
  return out;
}

export function collectBundle(entries: Record<string, string>): string {
  return JSON.stringify(filterSyncEntries(entries));
}

/** Throws on anything that is not a JSON object, so a bad payload never wipes local data. */
export function parseBundle(str: string): Record<string, string> {
  const parsed: unknown = JSON.parse(str);
  if (!isRecord(parsed)) throw new Error('bundle is not an object');
  const strings: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (typeof v === 'string') strings[k] = v;
  }
  return filterSyncEntries(strings);
}

/** Remote is newer than what this device last synced (ties do not apply). */
export function shouldApplyRemote(remoteUpdatedAt: number, lastSyncedAt: number | null): boolean {
  return remoteUpdatedAt > (lastSyncedAt ?? 0);
}

/** GET {workerUrl}/{code}. Returns null on 404 (no data stored for this code). */
export async function fetchRemote(fetchFn: FetchFn, workerUrl: string, code: string): Promise<RemoteBlob | null> {
  const res = await fetchFn(`${workerUrl}/${code}`, { method: 'GET', cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new SyncHttpError(res.status);
  const body: unknown = await res.json();
  if (!isRecord(body) || body.v !== 1 || typeof body.updatedAt !== 'number' || typeof body.data !== 'string') {
    throw new Error('unexpected sync response');
  }
  return { updatedAt: body.updatedAt, data: body.data };
}

/** PUT {workerUrl}/{code}. Returns the timestamp the server stored (may be newer than ours). */
export async function putRemote(
  fetchFn: FetchFn,
  workerUrl: string,
  code: string,
  body: RemoteBlob,
): Promise<{ v: 1; updatedAt: number }> {
  const res = await fetchFn(`${workerUrl}/${code}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ updatedAt: body.updatedAt, data: body.data }),
  });
  if (!res.ok) throw new SyncHttpError(res.status);
  const out: unknown = await res.json();
  if (!isRecord(out) || out.v !== 1 || typeof out.updatedAt !== 'number') {
    throw new Error('unexpected sync response');
  }
  return { v: 1, updatedAt: out.updatedAt };
}

/** Short relative time for the sync UI: "just now", "5m ago", "3h ago", "2d ago", then a date. */
export function formatRelative(ts: number | null, now: number): string {
  if (ts === null) return 'never';
  const minutes = Math.floor(Math.max(0, now - ts) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString('en-SG', { day: 'numeric', month: 'short' });
}

/** One-line status for the Home row. */
export function syncStatusText(state: SyncState, status: SyncStatus, now: number): string {
  if (!isLinked(state)) return 'Sync: Not linked — Link';
  if (status === 'syncing') return 'Sync: Syncing…';
  if (status === 'offline') return 'Sync: Offline';
  if (status === 'error') return 'Sync: Sync error';
  if (state.lastSyncedAt === null) return 'Sync: Linked · not synced yet';
  return `Sync: Synced · ${formatRelative(state.lastSyncedAt, now)}`;
}
