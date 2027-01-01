import { describe, it, expect } from 'vitest';
import worker, { decideWrite, isValidCode, kvKeyFor } from './index.js';

const ORIGIN_OK = 'https://overtime-calculator.vercel.app';
const ORIGIN_BAD = 'https://evil.example.com';

function fakeEnv() {
  const map = new Map();
  return {
    map,
    SYNC: {
      async get(k) { return map.has(k) ? map.get(k) : null; },
      async put(k, v) { map.set(k, v); },
    },
  };
}

function req(method, path, { body, origin } = {}) {
  const headers = {};
  if (origin) headers.Origin = origin;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return new Request(`https://otcalc-sync.otcalc.workers.dev${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('decideWrite', () => {
  it('writes when nothing is stored', () => {
    expect(decideWrite(null, { updatedAt: 5, data: 'x' })).toEqual({ write: true, updatedAt: 5 });
  });
  it('writes when incoming is newer', () => {
    expect(decideWrite({ updatedAt: 5, data: 'a' }, { updatedAt: 9, data: 'b' })).toEqual({ write: true, updatedAt: 9 });
  });
  it('ties keep the incoming write', () => {
    expect(decideWrite({ updatedAt: 5, data: 'a' }, { updatedAt: 5, data: 'b' })).toEqual({ write: true, updatedAt: 5 });
  });
  it('rejects older incoming and returns stored timestamp', () => {
    expect(decideWrite({ updatedAt: 9, data: 'a' }, { updatedAt: 3, data: 'b' })).toEqual({ write: false, updatedAt: 9 });
  });
});

describe('decideWrite with baseUpdatedAt', () => {
  const stored = { updatedAt: 9, data: 'a' };
  it('refuses when a newer copy than the client has seen is stored, even if the incoming time is later', () => {
    expect(decideWrite(stored, { updatedAt: 20, data: 'b' }, 5)).toEqual({ write: false, updatedAt: 9, conflict: true });
  });
  it('writes when the client has seen the stored copy', () => {
    expect(decideWrite(stored, { updatedAt: 20, data: 'b' }, 9)).toEqual({ write: true, updatedAt: 20 });
  });
  it('keeps the old rule for clients that send no base', () => {
    expect(decideWrite(stored, { updatedAt: 20, data: 'b' }, undefined)).toEqual({ write: true, updatedAt: 20 });
  });
});

describe('isValidCode', () => {
  it('accepts XXXX-XXXX, case-insensitive', () => {
    expect(isValidCode('K7P2-M9QX')).toBe(true);
    expect(isValidCode('k7p2-m9qx')).toBe(true);
  });
  it('rejects malformed codes', () => {
    expect(isValidCode('K7P2M9QX')).toBe(false);
    expect(isValidCode('K7P-M9QX')).toBe(false);
    expect(isValidCode('K7P2-M9Q!')).toBe(false);
    expect(isValidCode('')).toBe(false);
    expect(isValidCode(undefined)).toBe(false);
  });
});

describe('kvKeyFor', () => {
  it('returns 64 lowercase hex chars', async () => {
    const key = await kvKeyFor('K7P2-M9QX');
    expect(key).toMatch(/^[0-9a-f]{64}$/);
  });
  it('is case-insensitive', async () => {
    expect(await kvKeyFor('k7p2-m9qx')).toBe(await kvKeyFor('K7P2-M9QX'));
  });
});

describe('fetch handler', () => {
  const CODE = '/K7P2-M9QX';

  it('GET unknown code -> 404', async () => {
    const res = await worker.fetch(req('GET', CODE), fakeEnv());
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });

  it('PUT then GET round-trips, and stale PUT is rejected', async () => {
    const env = fakeEnv();
    const put1 = await worker.fetch(req('PUT', CODE, { body: { updatedAt: 100, data: 'cipher1' } }), env);
    expect(put1.status).toBe(200);
    expect(await put1.json()).toEqual({ v: 1, updatedAt: 100 });

    const get1 = await worker.fetch(req('GET', CODE), env);
    expect(await get1.json()).toEqual({ v: 1, updatedAt: 100, data: 'cipher1' });

    const stale = await worker.fetch(req('PUT', CODE, { body: { updatedAt: 50, data: 'old' } }), env);
    expect(await stale.json()).toEqual({ v: 1, updatedAt: 100 });

    const get2 = await worker.fetch(req('GET', CODE), env);
    expect((await get2.json()).data).toBe('cipher1');
  });

  it('PUT with an out-of-date baseUpdatedAt reports a conflict and stores nothing', async () => {
    const env = fakeEnv();
    await worker.fetch(req('PUT', CODE, { body: { updatedAt: 100, data: 'first' } }), env);
    const res = await worker.fetch(req('PUT', CODE, { body: { updatedAt: 200, data: 'late', baseUpdatedAt: 0 } }), env);
    expect(await res.json()).toEqual({ v: 1, updatedAt: 100, conflict: true });
    const get = await worker.fetch(req('GET', CODE), env);
    expect(await get.json()).toEqual({ v: 1, updatedAt: 100, data: 'first' });
  });

  it('stores under the hashed key, not the raw code', async () => {
    const env = fakeEnv();
    await worker.fetch(req('PUT', CODE, { body: { updatedAt: 1, data: 'c' } }), env);
    const keys = [...env.map.keys()];
    expect(keys).toEqual([await kvKeyFor('K7P2-M9QX')]);
    expect(keys[0]).not.toContain('K7P2');
  });

  it('bad code -> 400 bad_code', async () => {
    const res = await worker.fetch(req('GET', '/NOPE'), fakeEnv());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'bad_code' });
  });

  it('malformed PUT body -> 400 bad_body', async () => {
    const res = await worker.fetch(req('PUT', CODE, { body: { updatedAt: 'x', data: 1 } }), fakeEnv());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'bad_body' });
  });

  it('unsupported method -> 405', async () => {
    const res = await worker.fetch(req('DELETE', CODE), fakeEnv());
    expect(res.status).toBe(405);
  });

  it('OPTIONS echoes CORS for allowed origin', async () => {
    const res = await worker.fetch(req('OPTIONS', CODE, { origin: ORIGIN_OK }), fakeEnv());
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN_OK);
    expect(res.headers.get('Access-Control-Allow-Methods')).toBe('GET,PUT,OPTIONS');
    expect(res.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type');
    expect(res.headers.get('Vary')).toBe('Origin');
  });

  it('OPTIONS omits ACAO for disallowed origin', async () => {
    const res = await worker.fetch(req('OPTIONS', CODE, { origin: ORIGIN_BAD }), fakeEnv());
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});
