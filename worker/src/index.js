// Cloudflare Worker: encrypted-blob relay for link-device-code sync.
// Stores ciphertext only. Never logs the code or the data.

const ALLOWED_ORIGINS = [
  'https://overtime-calculator.vercel.app',
  'https://kyushira-overtime-calculator-kqeg.vercel.app',
  'http://localhost:5280',
  'http://localhost:3000',
];

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB
const CODE_RE = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/i;

/**
 * Last-write-wins decision. Ties keep the incoming write.
 * A client that sends `baseUpdatedAt` (the newest revision it has seen) is also refused when a
 * newer one is stored. Older clients send none. KV has no atomic swap, so this narrows the race
 * between two uploads; it cannot fully close it.
 * @param {{updatedAt:number,data:string}|null} stored
 * @param {{updatedAt:number,data:string}} incoming
 * @param {number} [baseUpdatedAt]
 * @returns {{write:boolean, updatedAt:number, conflict?:true}}
 */
export function decideWrite(stored, incoming, baseUpdatedAt) {
  if (stored == null) return { write: true, updatedAt: incoming.updatedAt };
  if (typeof baseUpdatedAt === 'number' && stored.updatedAt > baseUpdatedAt) {
    return { write: false, updatedAt: stored.updatedAt, conflict: true };
  }
  if (incoming.updatedAt >= stored.updatedAt) {
    return { write: true, updatedAt: incoming.updatedAt };
  }
  return { write: false, updatedAt: stored.updatedAt };
}

/** @param {unknown} code @returns {boolean} */
export function isValidCode(code) {
  return typeof code === 'string' && CODE_RE.test(code);
}

/** SHA-256 hex of the uppercased code. @param {string} code @returns {Promise<string>} */
export async function kvKeyFor(code) {
  const bytes = new TextEncoder().encode(code.toUpperCase());
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function corsHeaders(origin) {
  const headers = { Vary: 'Origin' };
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET,PUT,OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
  }
  return headers;
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), 'Content-Type': 'application/json' },
  });
}

async function readStored(env, key) {
  const raw = await env.SYNC.get(key);
  if (raw == null) return null;
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed?.updatedAt === 'number' ? parsed : null;
  } catch {
    return null;
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const method = request.method;

    if (method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (method !== 'GET' && method !== 'PUT') {
      return json({ error: 'method_not_allowed' }, 405, origin);
    }

    const pathname = new URL(request.url).pathname;
    const match = /^\/([^/]+)$/.exec(pathname);
    if (!match) return json({ error: 'not_found' }, 404, origin);

    const code = decodeURIComponent(match[1]);
    if (!isValidCode(code)) return json({ error: 'bad_code' }, 400, origin);

    const key = await kvKeyFor(code);

    if (method === 'GET') {
      const stored = await readStored(env, key);
      if (!stored) return json({ error: 'not_found' }, 404, origin);
      return json({ v: 1, updatedAt: stored.updatedAt, data: stored.data }, 200, origin);
    }

    // PUT
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
      return json({ error: 'too_large' }, 413, origin);
    }
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: 'bad_body' }, 400, origin);
    }
    if (
      body == null ||
      typeof body !== 'object' ||
      typeof body.updatedAt !== 'number' ||
      !Number.isFinite(body.updatedAt) ||
      typeof body.data !== 'string'
    ) {
      return json({ error: 'bad_body' }, 400, origin);
    }

    const incoming = { updatedAt: body.updatedAt, data: body.data };
    const stored = await readStored(env, key);
    const decision = decideWrite(stored, incoming, body.baseUpdatedAt);
    if (decision.write) {
      await env.SYNC.put(key, JSON.stringify(incoming));
    }
    const reply = { v: 1, updatedAt: decision.updatedAt };
    return json(decision.conflict ? { ...reply, conflict: true } : reply, 200, origin);
  },
};
