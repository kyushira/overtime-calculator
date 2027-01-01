import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import worker from '../../worker/src/index.js';
import { ConflictDialog } from '../components/sync/SyncConflictPrompt';
import { DecryptFailed, joinLink, resolveConflict, syncOnce, type SyncEnv, type SyncOutcome } from './syncEngine';
import { SYNC_KEY, defaultSyncState, deriveKey, parseSyncState, type FetchFn, type SyncState } from './syncModel';

const CODE = 'K7P2-M9QX';
const FORM = 'otcalc.form.v1';
const TAB = 'otcalc.tab.v1';
const keyPromise = deriveKey(CODE);

/** The real Worker over an in-memory KV, shared by all devices in one test. */
function relay() {
  const kv = new Map<string, string>();
  const env = {
    SYNC: {
      get: async (k: string) => kv.get(k) ?? null,
      put: async (k: string, v: string) => void kv.set(k, v),
    },
  };
  let puts = 0;
  const net = {
    offline: false,
    /** The next PUT is stored, but its reply never arrives. */
    loseReply: false,
    /** Runs once, just before the next PUT reaches the Worker. */
    beforePut: null as null | (() => Promise<unknown>),
    get puts() {
      return puts;
    },
    fetchFn: (async (url, init) => {
      if (net.offline) throw new TypeError('offline');
      if (init?.method === 'PUT') {
        const hook = net.beforePut;
        net.beforePut = null;
        await hook?.();
        puts++;
      }
      const res = await worker.fetch(new Request(url, init), env);
      if (init?.method === 'PUT' && net.loseReply) {
        net.loseReply = false;
        throw new TypeError('connection lost');
      }
      return res;
    }) as FetchFn,
  };
  return net;
}

function device(net: ReturnType<typeof relay>, clock = { t: 1000 }) {
  const data = new Map<string, string>();
  let state: SyncState = { ...defaultSyncState(), code: CODE };
  const env: SyncEnv = {
    fetchFn: (url, init) => net.fetchFn(url, init),
    store: {
      read: () => Object.fromEntries(data),
      set: (k, v) => void data.set(k, v),
      remove: (k) => void data.delete(k),
    },
    // Round-trip through the parser, as localStorage does.
    state: () => parseSyncState(JSON.stringify(state)),
    commit: (next) => {
      state = next;
    },
    key: () => keyPromise,
    now: () => (clock.t += 10),
  };
  return {
    env,
    data,
    get state() {
      return state;
    },
    set state(next: SyncState) {
      state = next;
    },
    edit: (value: string, key = FORM) => void data.set(key, value),
    form: () => data.get(FORM),
    sync: () => syncOnce(env),
  };
}

/** Two devices that have both synced the same starting data. */
async function pair() {
  const net = relay();
  const clock = { t: 1000 };
  const a = device(net, clock);
  const b = device(net, clock);
  a.edit('start');
  await a.sync();
  await joinLink(b.env, CODE);
  return { net, a, b };
}

function revisionOf(outcome: SyncOutcome): number {
  if (outcome.kind !== 'conflict') throw new Error(`expected a conflict, got ${outcome.kind}`);
  return outcome.remoteUpdatedAt;
}

/** What is stored online, read by a brand-new device. */
async function online(net: ReturnType<typeof relay>) {
  const probe = device(net);
  await joinLink(probe.env, CODE);
  return probe.form();
}

describe('one side changed', () => {
  it('uploads a local-only change, and does nothing the next time', async () => {
    const { net, a } = await pair();
    a.edit('a2');
    expect(await a.sync()).toEqual({ kind: 'synced' });
    expect(await online(net)).toBe('a2');
    const puts = net.puts;
    expect(await a.sync()).toEqual({ kind: 'synced' });
    expect(net.puts).toBe(puts);
  });

  it('loads a remote-only change without uploading', async () => {
    const { net, a, b } = await pair();
    a.edit('a2');
    await a.sync();
    const puts = net.puts;
    expect(await b.sync()).toEqual({ kind: 'applied' });
    expect(b.form()).toBe('a2');
    expect(b.state.appliedAt).toBeDefined();
    expect(net.puts).toBe(puts);
  });

  it('a stale device that only switched tab does not overwrite newer data', async () => {
    const { net, a, b } = await pair();
    a.edit('a2');
    await a.sync();
    b.edit('"months"', TAB);
    expect(await b.sync()).toEqual({ kind: 'applied' });
    expect(b.form()).toBe('a2');
    expect(await online(net)).toBe('a2');
  });

  it('uploads even when this device clock is behind the online copy', async () => {
    const net = relay();
    const fast = device(net, { t: 5_000_000 });
    const slow = device(net, { t: 0 });
    fast.edit('fast');
    await fast.sync();
    await joinLink(slow.env, CODE);
    slow.edit('slow');
    expect(await slow.sync()).toEqual({ kind: 'synced' });
    expect(await online(net)).toBe('slow');
  });
});

describe('both sides changed', () => {
  async function conflicted() {
    const p = await pair();
    p.a.edit('from-a');
    await p.a.sync();
    p.b.edit('from-b');
    const puts = p.net.puts;
    const revision = revisionOf(await p.b.sync());
    // Nothing was overwritten on either side.
    expect(p.b.form()).toBe('from-b');
    expect(p.net.puts).toBe(puts);
    expect(await online(p.net)).toBe('from-a');
    return { ...p, revision };
  }

  it('keeps asking until answered', async () => {
    const { b, revision } = await conflicted();
    expect(await b.sync()).toEqual({ kind: 'conflict', remoteUpdatedAt: revision });
  });

  it('keep this device: replaces the online copy, and the other device loads it', async () => {
    const { net, a, b, revision } = await conflicted();
    expect(await resolveConflict(b.env, 'local', revision)).toEqual({ kind: 'synced' });
    expect(b.form()).toBe('from-b');
    expect(await online(net)).toBe('from-b');
    expect(await a.sync()).toEqual({ kind: 'applied' });
    expect(a.form()).toBe('from-b');
    expect(await b.sync()).toEqual({ kind: 'synced' });
  });

  it('use online: replaces local data, including keys only this device had', async () => {
    const { net, b, revision } = await conflicted();
    b.edit('only-b', 'otcalc.months.v1');
    const puts = net.puts;
    expect(await resolveConflict(b.env, 'remote', revision)).toEqual({ kind: 'applied' });
    expect(b.form()).toBe('from-a');
    expect(b.data.has('otcalc.months.v1')).toBe(false);
    expect(net.puts).toBe(puts);
    expect(await b.sync()).toEqual({ kind: 'synced' });
  });

  it.each(['local', 'remote'] as const)('choice %s: asks again if the online copy moved meanwhile', async (choice) => {
    const { net, a, b, revision } = await conflicted();
    a.edit('from-a-again');
    await a.sync();
    const next = revisionOf(await resolveConflict(b.env, choice, revision));
    expect(next).toBeGreaterThan(revision);
    expect(b.form()).toBe('from-b');
    expect(await online(net)).toBe('from-a-again');
  });

  it('does not act on an out-of-date online copy', async () => {
    const { b, revision } = await conflicted();
    await expect(resolveConflict(b.env, 'remote', revision + 1)).rejects.toThrow();
    expect(b.form()).toBe('from-b');
  });

  it('catches an upload that lands between the check and our own upload', async () => {
    const { net, a, b } = await pair();
    a.edit('from-a');
    b.edit('from-b');
    net.beforePut = () => a.sync();
    expect((await b.sync()).kind).toBe('conflict');
    expect(await online(net)).toBe('from-a');
    expect(b.form()).toBe('from-b');
  });
});

describe('offline edits, then opening the app', () => {
  it('uploads them when the online copy is unchanged', async () => {
    const { net, a } = await pair();
    net.offline = true;
    a.edit('offline');
    await expect(a.sync()).rejects.toThrow(TypeError);
    net.offline = false;
    expect(await a.sync()).toEqual({ kind: 'synced' });
    expect(await online(net)).toBe('offline');
  });

  it('asks instead of replacing them when the online copy is also newer', async () => {
    const { net, a, b } = await pair();
    net.offline = true;
    b.edit('offline');
    await expect(b.sync()).rejects.toThrow();
    net.offline = false;
    a.edit('from-a');
    await a.sync();
    expect((await b.sync()).kind).toBe('conflict');
    expect(b.form()).toBe('offline');
  });
});

describe('an upload whose reply is lost', () => {
  it('is recognised as our own, so a later edit just uploads', async () => {
    const { net, a } = await pair();
    a.edit('first');
    net.loseReply = true;
    await expect(a.sync()).rejects.toThrow(TypeError);
    a.edit('second');
    expect(await a.sync()).toEqual({ kind: 'synced' });
    expect(await online(net)).toBe('second');
    expect(a.state.pending).toBeUndefined();
  });

  it('still asks if another device changed the data after it', async () => {
    const { net, a, b } = await pair();
    a.edit('first');
    net.loseReply = true;
    await expect(a.sync()).rejects.toThrow();
    await b.sync();
    b.edit('from-b');
    await b.sync();
    a.edit('second');
    expect((await a.sync()).kind).toBe('conflict');
    expect(a.form()).toBe('second');
  });
});

describe('data saved by older versions (no base)', () => {
  /** The stored state as the previous app wrote it. */
  function downgrade(d: ReturnType<typeof device>) {
    const { code, workerUrl, lastSyncedAt } = d.state;
    d.state = parseSyncState(JSON.stringify({ v: 1, code, workerUrl, lastSyncedAt }));
    expect(d.state.base).toBeUndefined();
  }

  it('records a matching copy silently', async () => {
    const { net, a } = await pair();
    downgrade(a);
    const puts = net.puts;
    expect(await a.sync()).toEqual({ kind: 'synced' });
    expect(a.state.base).toBeDefined();
    expect(net.puts).toBe(puts);
  });

  it('uploads unsent edits when the online copy has not moved', async () => {
    const { net, a } = await pair();
    downgrade(a);
    a.edit('unsent');
    expect(await a.sync()).toEqual({ kind: 'synced' });
    expect(await online(net)).toBe('unsent');
  });

  it('asks when the online copy is newer and differs, as local edits cannot be ruled out', async () => {
    const { a, b } = await pair();
    downgrade(b);
    a.edit('from-a');
    await a.sync();
    expect((await b.sync()).kind).toBe('conflict');
    expect(b.form()).toBe('start');
  });
});

describe('joining and failures', () => {
  it('reports a missing code and leaves local data alone', async () => {
    const d = device(relay());
    d.edit('mine');
    expect(await joinLink(d.env, CODE)).toBe('missing');
    expect(d.form()).toBe('mine');
  });

  it('never overwrites an online copy it cannot decrypt', async () => {
    const { net, a } = await pair();
    const other = await deriveKey('ABCD-2345');
    a.edit('a2');
    const puts = net.puts;
    await expect(syncOnce({ ...a.env, key: async () => other })).rejects.toBeInstanceOf(DecryptFailed);
    expect(net.puts).toBe(puts);
  });

  it('never uploads the link state itself', async () => {
    const { a } = await pair();
    a.edit('secret', SYNC_KEY);
    await a.sync();
    const probe = device(relay());
    probe.env.fetchFn = a.env.fetchFn;
    await joinLink(probe.env, CODE);
    expect(probe.data.has(SYNC_KEY)).toBe(false);
  });
});

describe('conflict prompt', () => {
  it('offers both copies and "decide later"', () => {
    const html = renderToStaticMarkup(
      createElement(ConflictDialog, { uploaded: '5m ago', busy: false, error: null, onChoose() {}, onLater() {} }),
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('uploaded 5m ago');
    expect(html).toContain('Keep this device&#x27;s data');
    expect(html).toContain('Use the online copy');
    expect(html).toContain('Decide later');
  });
});
