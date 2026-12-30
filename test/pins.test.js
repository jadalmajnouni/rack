import test from 'node:test';
import assert from 'node:assert/strict';
import { boardPath } from '../js/pins.js';
import { matchBoard } from '../js/inspo.js';
import { suggest } from '../js/outfits.js';
import { ideasPrompt } from '../js/assist.js';
import { SAMPLE_ITEMS } from '../js/sample.js';
import worker from '../worker/src/index.js';
import { fakeEnv } from '../worker/fake-d1.js';

const pic = (c) => `${c}${c}/00/00/${c.repeat(32)}.jpg`;
const feed = `<rss><channel><title>Fall &amp; winter &lt;3</title><item><title>x</title><description>&lt;img src=&quot;https://i.pinimg.com/236x/${pic('a')}&quot;&gt;</description></item><item><description>https://i.pinimg.com/236x/${pic('b')} https://i.pinimg.com/236x/${pic('a')} https://i.pinimg.com/236x/../../etc.jpg</description></item></channel></rss>`;

function web(t, pages) {
  const real = globalThis.fetch, seen = [];
  globalThis.fetch = async (url, init) => { assert.ok(init?.headers?.['user-agent'], 'Pinterest refuses requests without one'); seen.push(String(url)); return pages[url]?.() ?? new Response('', { status: 404 }); };
  t.after(() => { globalThis.fetch = real; });
  return seen;
}
const get = (path, origin = 'https://rack.test', env = fakeEnv()) => worker.fetch(new Request(`https://api.test${path}`, { headers: { origin } }), env);
const goto = (location) => () => new Response(null, { status: 302, headers: { location } });

test('Pinterest links are understood and everything else is refused', () => {
  const same = { 'https://www.pinterest.com/ana/fall-fits/': 'ana/fall-fits', 'pinterest.co.uk/ana/fall-fits/coats/?x=1': 'ana/fall-fits', 'https://ca.pinterest.com/ana/': 'ana', 'https://pinterest.com/ana/_saved/': 'ana', 'https://pin.it/3AbCd': 'pin.it/3AbCd', ' www.pinterest.fr/ana/%C3%A9t%C3%A9 ': 'ana/%C3%A9t%C3%A9' };
  for (const [link, path] of Object.entries(same)) assert.equal(boardPath(link), path);
  for (const bad of ['', 'hello there', 'https://pinterest.com/', 'https://www.pinterest.com/pin/123/', 'https://pinterest.evil.com/ana/x', 'https://evil.com/pinterest.com/ana', 'https://pinterest.com.evil.com/a/b', 'https://pin.it/']) assert.equal(boardPath(bad), null, bad);
});

test('a public board gives its title and pictures', async (t) => {
  web(t, { 'https://www.pinterest.com/ana/fall.rss': () => new Response(feed), 'https://www.pinterest.com/ana/feed.rss': () => new Response(feed) });
  const res = await get('/pins?board=https://pinterest.com/ana/fall/');
  assert.deepEqual(await res.json(), { board: 'ana/fall', title: 'Fall & winter <3', pins: [pic('a'), pic('b')] });
  assert.equal((await get('/pins?board=pinterest.com/ana')).status, 200);
  assert.equal((await get('/pins?board=pinterest.com/ana/secret')).status, 404);
  assert.equal((await get('/pins')).status, 404);
});

test('short links are followed, but only inside Pinterest', async (t) => {
  const start = (c) => `https://api.pinterest.com/url_shortener/${c}/redirect/`;
  const seen = web(t, { [start('good')]: goto('https://www.pinterest.com/ana/fall/?invite_code=1'), [start('away')]: goto('http://169.254.169.254/latest'), [start('pin1')]: goto('https://www.pinterest.com/pin/1/'), 'https://www.pinterest.com/ana/fall.rss': () => new Response(feed) });
  assert.equal((await (await get('/pins?board=https://pin.it/good')).json()).board, 'ana/fall');
  assert.equal((await get('/pins?board=https://pin.it/away')).status, 404);
  assert.equal((await get('/pins?board=https://pin.it/pin1')).status, 404);
  assert.ok(seen.every((u) => /^https:\/\/(www|api)\.pinterest\.com\//.test(u)));
});

test('the service only passes on Pinterest pictures, and only to Rack', async (t) => {
  const seen = web(t, { [`https://i.pinimg.com/236x/${pic('a')}`]: () => new Response('JPEG', { headers: { 'content-type': 'image/jpeg' } }), [`https://i.pinimg.com/236x/${pic('b')}`]: () => new Response('<script>', { headers: { 'content-type': 'text/html' } }) });
  assert.equal(await (await get(`/pin?path=${pic('a')}`)).text(), 'JPEG');
  for (const path of [pic('b'), '../../x.jpg', 'https://evil.com/a.jpg', '']) assert.equal((await get(`/pin?path=${encodeURIComponent(path)}`)).status, 404);
  const before = seen.length;
  assert.equal((await get(`/pin?path=${pic('a')}`, 'https://evil.test')).status, 403);
  assert.equal((await get(`/pin?path=${pic('a')}`, undefined, fakeEnv({ PIN_LIMIT: { limit: async () => ({ success: false }) } }))).status, 429);
  assert.equal(seen.length, before);
});

test('Pinterest being down is reported as that', async (t) => {
  t.mock.method(console, 'error', () => {});
  web(t, { 'https://www.pinterest.com/ana/fall.rss': () => new Response('', { status: 503 }) });
  assert.equal((await get('/pins?board=pinterest.com/ana/fall')).status, 502);
});

test('liked colours move outfits up a little and reach Claude\'s question', () => {
  const green = SAMPLE_ITEMS.find((i) => i.id === 'sample-green-polo');
  const taste = new Set(matchBoard([[{ hex: green.hex, share: 0.6 }, { hex: '#b6a57f', share: 0.4 }]], SAMPLE_ITEMS).flatMap((c) => c.pieces.map((p) => p.id)));
  assert.ok(taste.has(green.id));
  const ctx = { occasion: 'casual', temp: 21 };
  const find = (list) => list.find((o) => o.top.id === green.id && o.bottom.id === 'sample-khaki-chinos');
  const plain = find(suggest(SAMPLE_ITEMS, ctx, { limit: 99 })), liked = find(suggest(SAMPLE_ITEMS, ctx, { limit: 99, taste }));
  assert.ok(Math.abs(liked.score - plain.score - 4) < 1e-9);
  assert.match(liked.notes[0], /styles you like/);
  assert.match(ideasPrompt(SAMPLE_ITEMS, { ...ctx, likes: ['green'] }), /save most on Pinterest: green/);
});
