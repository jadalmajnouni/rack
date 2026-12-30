import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { MAX_USER, MAX_RECORD } from '../worker/src/index.js';
import { fakeEnv, fakeGoogle } from '../worker/fake-d1.js';
import { createSync } from '../js/sync.js';
import { validRecord } from '../js/store.js';

const google = await fakeGoogle();
let env = fakeEnv(), online = true;
// The app's requests and the server's request for Google's keys both end up here.
globalThis.fetch = async (url, init = {}) => {
  if (String(url).includes('googleapis.com')) return google.keys();
  if (!online) throw new TypeError('offline');
  return worker.fetch(new Request(url, { ...init, headers: { ...init.headers, origin: 'https://rack.test' } }), env);
};
const api = 'https://api.test';
const ask = async (method, path, { token, body, origin = 'https://rack.test' } = {}) => {
  const res = await worker.fetch(new Request(api + path, { method, headers: { origin, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) }), env);
  return { status: res.status, headers: res.headers, body: await res.json().catch(() => null) };
};
const signIn = async (claims) => (await ask('POST', '/session', { body: { credential: await google.token(claims) } })).body.token;

test('only a genuine, current Google token for this app signs in', async () => {
  env = fakeEnv();
  const good = await google.token();
  assert.equal((await ask('POST', '/session', { body: { credential: good } })).status, 200);
  const other = await fakeGoogle();
  const swapped = good.split('.');
  swapped[1] = Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'client-1', sub: 'someone-else', exp: 9e9 })).toString('base64url');
  const bad = [
    await google.token({ aud: 'another-app' }), await google.token({ exp: Date.now() / 1000 - 5 }), await google.token({ iss: 'https://evil.test' }),
    await google.token({}, { alg: 'none' }), await google.token({}, { kid: 'unknown' }), await other.token(), swapped.join('.'), 'a.b.c', '', null, 7,
  ];
  for (const credential of bad) assert.equal((await ask('POST', '/session', { body: { credential } })).status, 401);
  env = fakeEnv({ GOOGLE_CLIENT_ID: '' });
  assert.equal((await ask('POST', '/session', { body: { credential: await google.token({ aud: '' }) } })).status, 401);
});

test('people only reach their own records', async () => {
  env = fakeEnv();
  const a = await signIn({ sub: 'a' }), b = await signIn({ sub: 'b' });
  await ask('PUT', '/records/items/x1', { token: a, body: { id: 'x1', name: 'Mine' } });
  assert.deepEqual((await ask('GET', '/records', { token: b })).body.records, []);
  await ask('PUT', '/records/items/x1', { token: b, body: { id: 'x1', name: 'Theirs' } });
  await ask('DELETE', '/records/items/x1', { token: b });
  assert.equal((await ask('GET', '/records', { token: a })).body.records[0].data.name, 'Mine');
  for (const token of [undefined, 'f'.repeat(64), a.slice(1)]) assert.equal((await ask('GET', '/records', { token })).status, 401);
});

test('sign out, expiry and account deletion all close the door', async () => {
  env = fakeEnv();
  const one = await signIn(), two = await signIn(), other = await signIn({ sub: 'b' });
  await ask('PUT', '/records/items/x', { token: one, body: { id: 'x' } });
  await ask('PUT', '/records/items/x', { token: other, body: { id: 'x' } });
  await ask('DELETE', '/session', { token: one });
  assert.equal((await ask('GET', '/records', { token: one })).status, 401);
  assert.equal((await ask('GET', '/records', { token: two })).status, 200);
  assert.ok(!JSON.stringify(env.DB.raw.prepare('SELECT * FROM sessions').all()).includes(two), 'tokens are not stored');
  await ask('DELETE', '/account', { token: two });
  assert.equal((await ask('GET', '/records', { token: two })).status, 401);
  assert.deepEqual(['users', 'sessions', 'records'].map((t) => env.DB.raw.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n), [1, 1, 1]);
  env.DB.raw.exec('UPDATE sessions SET expires = 1');
  assert.equal((await ask('GET', '/records', { token: other })).status, 401);
});

test('bad records, oversized records and full accounts are refused', async () => {
  env = fakeEnv();
  const token = await signIn();
  assert.equal((await ask('PUT', '/records/items/x', { token, body: { id: 'y' } })).status, 400);
  assert.equal((await ask('PUT', '/records/settings/x', { token, body: { id: 'x' } })).status, 404);
  assert.equal((await ask('GET', '/records?since=-1', { token })).status, 400);
  assert.equal((await ask('PUT', '/records/items/x', { token, body: { id: 'x', img: 'a'.repeat(MAX_RECORD) } })).status, 413);
  await ask('PUT', '/records/items/big', { token, body: { id: 'big' } });
  env.DB.raw.exec(`UPDATE records SET size = ${MAX_USER - 5}`);
  assert.equal((await ask('PUT', '/records/items/x', { token, body: { id: 'x' } })).status, 413);
  assert.equal((await ask('PUT', '/records/items/big', { token, body: { id: 'big' } })).status, 200, 'replacing a record counts only its new size');
});

test('only the site itself may call from a browser', async () => {
  env = fakeEnv();
  assert.equal((await ask('GET', '/records')).headers.get('access-control-allow-origin'), 'https://rack.test');
  assert.equal((await ask('GET', '/records', { origin: 'https://evil.test' })).headers.get('access-control-allow-origin'), null);
});

// A browser holding a wardrobe, reduced to what sync.js touches.
function device(start = []) {
  const state = { items: [...start], outfits: [], wears: [] };
  const account = { token: '', user: '', copy: '', rev: 0, dirty: {} };
  let last;
  const sync = createSync({
    url: api, account, persist: async () => {}, wait: 1e6,  changed: (s) => { last = s; },
    read: (kind, id) => state[kind].find((r) => r.id === id),
    apply: async (kind, id, data) => { state[kind] = state[kind].filter((r) => r.id !== id); if (data) state[kind].push(data); },
  });
  return {
    state, account, sync,
    get error() { return last.error; },
    names: () => state.items.map((i) => i.name).sort(),
    signIn: async (claims) => sync.signIn(await google.token(claims), state.items.map((i) => `items/${i.id}`)),
    async put(id, name) { state.items = [...state.items.filter((i) => i.id !== id), { id, name }]; await sync.mark('items', id); },
    async remove(id) { state.items = state.items.filter((i) => i.id !== id); await sync.mark('items', id); },
  };
}

test('two devices end up with the same wardrobe', async (t) => {
  t.after(() => { online = true; });
  env = fakeEnv();
  const phone = device(Array.from({ length: 45 }, (_, n) => ({ id: `p${n}`, name: `P${n}` })));
  const laptop = device([{ id: 'l1', name: 'L1' }]);
  assert.equal(await phone.signIn(), true);
  assert.equal(await laptop.signIn(), true);
  assert.equal(laptop.state.items.length, 46, 'more than one page arrives, and what was here stays');
  await phone.sync.run();
  assert.deepEqual(phone.names(), laptop.names());

  await laptop.remove('p0');
  await laptop.put('p1', 'Renamed');
  await laptop.sync.run();
  await phone.sync.run();
  assert.deepEqual(phone.names(), laptop.names());
  assert.ok(phone.names().includes('Renamed') && !phone.names().includes('P0'));

  // Offline changes wait, and the change made here wins over one made elsewhere.
  online = false;
  await phone.put('p2', 'Phone');
  assert.equal(await phone.sync.run(), false);
  assert.match(phone.error, /No connection/);
  online = true;
  await laptop.put('p2', 'Laptop');
  await laptop.sync.run();
  await phone.sync.run();
  await laptop.sync.run();
  assert.ok(phone.names().includes('Phone') && laptop.names().includes('Phone'));
  assert.deepEqual(phone.account.dirty, {});
});

test('an expired sign-in keeps changes, and another account is not mixed in', async () => {
  env = fakeEnv();
  const d = device([{ id: 'a', name: 'A' }]);
  await d.signIn();
  env.DB.raw.exec('DELETE FROM sessions');
  await d.put('b', 'B');
  assert.equal(await d.sync.run(), false);
  assert.equal(d.account.token, '');
  await assert.rejects(d.signIn({ sub: 'someone-else' }), /another account/);
  assert.equal(await d.signIn(), true);
  const fresh = device();
  await fresh.signIn();
  assert.deepEqual(fresh.names(), ['A', 'B']);
});

test('deleting the account on one device does not cost another its wardrobe', async () => {
  env = fakeEnv();
  const a = device([{ id: 'a', name: 'A' }]), b = device();
  await a.signIn();
  await b.signIn();
  await a.sync.deleteAccount();
  assert.equal(await b.sync.run(), false);
  assert.equal(await b.signIn(), true, 'the same person is not mistaken for another account');
  const fresh = device();
  await fresh.signIn();
  assert.deepEqual(fresh.names(), ['A'], 'what was still on the device is in the new account');
});

test('large pieces are handed out in small pages', async () => {
  env = fakeEnv();
  const a = device(Array.from({ length: 6 }, (_, n) => ({ id: `n${n}`, name: 'x'.repeat(400000) })));
  await a.signIn();
  const page = (await ask('GET', '/records', { token: a.account.token })).body;
  assert.deepEqual([page.records.length, page.more], [2, true]);
  const b = device();
  await b.signIn();
  assert.equal(b.state.items.length, 6);
});

test('a record the service will not take does not hold up the rest', async () => {
  env = fakeEnv();
  const d = device([{ id: 'has space', name: 'Old' }, { id: 'ok', name: 'OK' }]);
  assert.equal(await d.signIn(), false);
  assert.deepEqual(Object.keys(d.account.dirty), ['items/has space']);
});

test('one piece that does not fit does not hold up the rest', async () => {
  env = fakeEnv();
  const d = device([{ id: 'big', name: 'x'.repeat(MAX_RECORD) }, { id: 'ok', name: 'OK' }]);
  assert.equal(await d.signIn(), false);
  assert.match(d.error, /too large/);
  assert.deepEqual(Object.keys(d.account.dirty), ['items/big']);
});

test('records from outside are checked before use', () => {
  const item = { id: 'a1', category: 'top', hex: '#ffffff' };
  assert.ok(validRecord('items', { ...item, img: 'data:image/webp;base64,AAAA' }));
  for (const bad of [null, { ...item, id: 'a"b' }, { ...item, category: 'toString' }, { ...item, hex: 'red' }, { ...item, img: 'https://x.test/a.png' }, { ...item, img: 'data:image/png;base64,A" onerror="x' }, { ...item, original: {} }]) {
    assert.ok(!validRecord('items', bad));
  }
  assert.ok(validRecord('wears', { id: 'w', items: ['a1'], date: '2026-12-30' }));
  assert.ok(!validRecord('wears', { id: 'w', items: ['a1'], date: 'x' }));
  assert.ok(!validRecord('outfits', { id: 'o', items: [1] }));
});
