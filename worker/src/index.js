// Rack's optional account service: sign in with Google, keep a copy of the
// wardrobe, hand it to the owner's other devices.
//
//   POST   /session              { credential } -> { token, user, copy }
//   DELETE /session              sign out
//   GET    /records?since=REV    changes after REV, oldest first, a page at a time
//   PUT    /records/KIND/ID      save one record (the body is the record)
//   DELETE /records/KIND/ID      delete one record
//   DELETE /account              delete the account and everything in it
//   GET    /pins?board=LINK      the newest pins of a public Pinterest board (no account needed)
//   GET    /pin?path=PATH        one of those pictures

import { googleUser } from './google.js';
import { readBoard, readPin } from './pins.js';

const KINDS = ['items', 'outfits', 'wears'];
const SESSION_DAYS = 90;
const PAGE = 20; // records, and
const PAGE_BYTES = 1_000_000; // unless one record is larger: keeps a page cheap to put together
export const MAX_RECORD = 1_000_000; // bytes; a D1 row holds at most 2 MB
export const MAX_USER = 20_000_000; // bytes per account; the free database holds 500 MB

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

const reply = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const fail = (status, error) => reply(status, { error });

async function signIn(request, env) {
  const { success } = await env.SIGN_IN_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') || 'local' });
  if (!success) return fail(429, 'Too many tries. Wait a minute.');
  const body = await request.json().catch(() => null);
  const google = await googleUser(body?.credential, env.GOOGLE_CLIENT_ID);
  if (!google) return fail(401, 'Google sign-in was not accepted.');
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO users (id, google) VALUES (?, ?) ON CONFLICT (google) DO NOTHING').bind(crypto.randomUUID(), google),
    env.DB.prepare('DELETE FROM sessions WHERE expires < ? AND user = (SELECT id FROM users WHERE google = ?)').bind(now, google),
    env.DB.prepare('INSERT INTO sessions (hash, user, expires) SELECT ?, id, ? FROM users WHERE google = ?').bind(await sha(token), now + SESSION_DAYS * 864e5, google),
  ]);
  const { id } = await env.DB.prepare('SELECT id FROM users WHERE google = ?').bind(google).first();
  // `user` is the same for a person for ever. `copy` changes if they delete the
  // account and start again, which tells a browser that its records are not in it.
  return reply(200, { token, user: await sha(`rack:${google}`), copy: id });
}

async function list(env, user, since) {
  if (!Number.isSafeInteger(since) || since < 0) return fail(400, 'Bad request.');
  const { results: next } = await env.DB.prepare('SELECT rev, size FROM records WHERE user = ? AND rev > ? ORDER BY rev LIMIT ?').bind(user, since, PAGE + 1).all();
  let take = 0;
  for (let bytes = 0; take < Math.min(PAGE, next.length); take++) {
    bytes += next[take].size;
    if (take && bytes > PAGE_BYTES) break;
  }
  if (!take) return reply(200, { records: [], more: false });
  const { results } = await env.DB.prepare('SELECT kind, id, rev, data FROM records WHERE user = ? AND rev > ? AND rev <= ? ORDER BY rev').bind(user, since, next[take - 1].rev).all();
  // `data` is already JSON, so it goes out as it is.
  const rows = results.map((r) => `{"kind":"${r.kind}","id":${JSON.stringify(r.id)},"rev":${r.rev},"data":${r.data ?? 'null'}}`);
  return reply(200, `{"records":[${rows.join(',')}],"more":${next.length > take}}`);
}

// Saves a record, or marks it deleted when `data` is null. The change number
// and the record are written together, so no device can miss a change.
async function write(env, user, kind, id, data) {
  const size = data === null ? 0 : new TextEncoder().encode(data).length;
  const [, saved] = await env.DB.batch([
    env.DB.prepare('UPDATE users SET rev = rev + 1 WHERE id = ?').bind(user),
    env.DB.prepare(`INSERT INTO records (user, kind, id, rev, size, data)
      SELECT ?1, ?2, ?3, (SELECT rev FROM users WHERE id = ?1), ?4, ?5
      WHERE ?4 = 0 OR ?4 + (SELECT COALESCE(SUM(size), 0) FROM records WHERE user = ?1 AND NOT (kind = ?2 AND id = ?3)) <= ?6
      ON CONFLICT (user, kind, id) DO UPDATE SET rev = excluded.rev, size = excluded.size, data = excluded.data
      RETURNING rev`).bind(user, kind, id, size, data, MAX_USER),
  ]);
  const rev = saved.results[0]?.rev;
  return rev ? reply(200, { rev }) : fail(413, 'Your account is full.');
}

async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const at = `${request.method} ${path}`;
  if (at === 'POST /session') return signIn(request, env);
  if (at === 'GET /pins' || at === 'GET /pin') {
    if (!env.ORIGINS.split(' ').includes(request.headers.get('origin'))) return fail(403, 'Not allowed.');
    if (!(await env.PIN_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') || 'local' })).success) return fail(429, 'Too many boards at once. Wait a minute.');
    if (at === 'GET /pin') return (await readPin(url.searchParams.get('path'))) || fail(404, 'No such picture.');
    let board;
    try { board = await readBoard(url.searchParams.get('board')?.slice(0, 500)); } catch (e) {
      console.error(e);
      return fail(502, `Pinterest did not answer${e.status ? ` (${e.status})` : ''}. Try again later, or use screenshots.`);
    }
    return board ? reply(200, board) : fail(404, 'No public board was found there. Secret boards cannot be read, so use screenshots for those.');
  }

  const token = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('authorization') || '')?.[1];
  const hash = token && (await sha(token));
  const session = hash && (await env.DB.prepare('SELECT user FROM sessions WHERE hash = ? AND expires > ?').bind(hash, Date.now()).first());
  if (!session) return fail(401, 'Sign in again.');
  const { user } = session;
  if (!(await env.LIMIT.limit({ key: user })).success) return fail(429, 'Too many changes at once. Rack will try again.');

  if (at === 'DELETE /session') {
    await env.DB.prepare('DELETE FROM sessions WHERE hash = ?').bind(hash).run();
    return reply(200, {});
  }
  if (at === 'DELETE /account') {
    await env.DB.batch(['DELETE FROM records WHERE user = ?', 'DELETE FROM sessions WHERE user = ?', 'DELETE FROM users WHERE id = ?'].map((q) => env.DB.prepare(q).bind(user)));
    return reply(200, {});
  }
  if (at === 'GET /records') return list(env, user, +(url.searchParams.get('since') || 0));

  const [, kind, id] = /^\/records\/(\w+)\/([\w-]{1,64})$/.exec(path) || [];
  if (KINDS.includes(kind)) {
    if (request.method === 'DELETE') return write(env, user, kind, id, null);
    if (request.method === 'PUT') {
      if (+request.headers.get('content-length') > MAX_RECORD) return fail(413, 'That piece is too large.');
      const data = await request.text();
      if (data.length > MAX_RECORD) return fail(413, 'That piece is too large.');
      let record;
      try { record = JSON.parse(data); } catch { /* handled below */ }
      if (record?.id !== id) return fail(400, 'Bad request.');
      return write(env, user, kind, id, data);
    }
  }
  return fail(404, path.startsWith('/records/') ? 'One piece cannot be kept in an account.' : 'Not found.');
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin');
    const allowed = env.ORIGINS.split(' ').includes(origin);
    let res;
    if (request.method === 'OPTIONS') res = new Response(null, { status: 204 });
    else {
      try { res = await handle(request, env); } catch (e) {
        console.error(e);
        res = fail(500, 'The account service had a problem. Nothing on this device was lost.');
      }
    }
    res.headers.set('cache-control', 'no-store');
    res.headers.set('vary', 'origin');
    if (allowed) {
      res.headers.set('access-control-allow-origin', origin);
      res.headers.set('access-control-allow-methods', 'GET, POST, PUT, DELETE');
      res.headers.set('access-control-allow-headers', 'authorization, content-type');
      res.headers.set('access-control-max-age', '86400');
    }
    return res;
  },
};
