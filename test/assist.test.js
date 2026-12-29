import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateTags, estimateClean, usageCost, showCost, applyTags, pickIdeas, ideasPrompt, tagPrompt,
  cleanPrompt, findImage, tagPhoto, cleanPicture, TAG_SCHEMA, IMAGE_MODEL,
} from '../js/assist.js';
import { TYPES } from '../js/catalog.js';

const tee = { id: 'a', name: 'Grey t-shirt', category: 'top', type: 'tee', hex: '#8c8e91', formality: 2, warmth: 1 };
const big = 'x'.repeat(400);

// Replaces fetch for one test and records what was sent.
function fakeFetch(t, replies) {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const r = replies[Math.min(calls.length - 1, replies.length - 1)];
    if (r instanceof Error) throw r;
    return { ok: (r.status || 200) < 300, status: r.status || 200, json: async () => r.body };
  };
  t.after(() => { globalThis.fetch = real; });
  return calls;
}

test('cost estimates scale with the number of pieces and the model', () => {
  assert.equal(estimateClean(10), 10 * IMAGE_MODEL.perImage);
  assert.ok(estimateTags(10, 'claude-opus-5-6') > estimateTags(10, 'claude-haiku-5-5') * 10);
  assert.equal(usageCost({ input_tokens: 1e6, output_tokens: 1e6 }, 'claude-opus-5-6'), 24);
  assert.equal(usageCost(undefined, 'claude-opus-5-6'), 0);
});

test('costs are shown in cents below a dollar', () => {
  assert.equal(showCost(0), '$0');
  assert.equal(showCost(0.0004), 'under 1¢');
  assert.equal(showCost(0.039), '4¢');
  assert.equal(showCost(1.95), '$1.95');
});

test('the tagging prompt and schema cover every type in the catalogue', () => {
  for (const list of Object.values(TYPES)) for (const key of Object.keys(list)) {
    assert.ok(TAG_SCHEMA.properties.type.enum.includes(key));
    assert.ok(tagPrompt().includes(`${key} (`));
  }
});

test('a good answer fills in the piece', () => {
  const out = applyTags(tee, { category: 'top', type: 'shirt', name: 'Navy oxford shirt', fabric: 'cotton oxford', pattern: 'plain', formality: 3, warmth: 1 });
  assert.deepEqual([out.type, out.name, out.fabric, out.formality, out.tagged], ['shirt', 'Navy oxford shirt', 'cotton oxford', 3, true]);
  assert.equal(out.id, 'a');
});

test('an answer that does not fit the catalogue cannot break a piece', () => {
  const out = applyTags(tee, { category: 'hat', type: 'jeans', name: '  ', fabric: 'unclear', formality: 9, warmth: '2' });
  assert.deepEqual([out.category, out.type, out.name, out.fabric, out.formality, out.warmth], ['top', 'tee', 'Grey t-shirt', '', 2, 1]);
  const moved = applyTags(tee, { category: 'bottom', type: 'tee' });
  assert.equal(moved.category, 'bottom');
  assert.ok(TYPES.bottom[moved.type]);
  assert.equal(applyTags(tee, null).name, 'Grey t-shirt');
  assert.equal(applyTags(tee, { name: 'n'.repeat(200) }).name.length, 60);
});

const closet = [
  tee,
  { id: 'b', name: 'Blue jeans', category: 'bottom', type: 'jeans', hex: '#2c3852', formality: 2, warmth: 2 },
  { id: 'c', name: 'White sneakers', category: 'shoes', type: 'sneakers', hex: '#f0f0f0', formality: 2, warmth: 1 },
];

test('outfit ideas keep only real, correctly placed pieces', () => {
  const ideas = pickIdeas({ outfits: [
    { top: 1, bottom: 2, shoes: 3, outer: 0, reason: 'Easy.' },
    { top: 1, bottom: 2, shoes: 3, outer: 0, reason: 'Same again.' },
    { top: 2, bottom: 1, shoes: 0, outer: 0, reason: 'Slots swapped.' },
    { top: 1, bottom: 99, shoes: 0, outer: 0, reason: 'No such piece.' },
    { top: 1, bottom: 2, shoes: 1, outer: 3, reason: 'Wrong extras.' },
  ] }, closet);
  assert.deepEqual(ideas.map((i) => i.ids), [['a', 'b', 'c'], ['a', 'b']]);
  assert.deepEqual(pickIdeas({ outfits: 'none' }, closet), []);
  assert.deepEqual(pickIdeas(null, closet), []);
});

test('the outfit prompt lists the pieces in words and sends no pictures', () => {
  const p = ideasPrompt([{ ...tee, img: 'data:image/png;base64,SECRET' }, closet[1]], { occasion: 'smart', temp: 18.4 });
  assert.match(p, /1\. \[top\] Grey t-shirt/);
  assert.match(p, /Smart casual, about 18°C/);
  assert.ok(!p.includes('SECRET'));
});

test('a pale piece is redrawn on grey so it can be cut out', () => {
  assert.match(cleanPrompt('#f4f4f2'), /mid-grey background/);
  assert.match(cleanPrompt('#2c3852'), /pure white background/);
});

test('the generated picture is found in either reply layout', () => {
  assert.deepEqual(findImage({ steps: [{ type: 'model_output', content: [{ type: 'text', text: 'ok' }, { type: 'image', mime_type: 'image/png', data: big }] }] }), { mime: 'image/png', data: big });
  assert.deepEqual(findImage({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/jpeg', data: big } }] } }] }), { mime: 'image/jpeg', data: big });
  assert.equal(findImage({ steps: [{ content: [{ type: 'text', text: 'no picture' }] }] }), null);
  assert.equal(findImage({ data: 'short', type: 'image' }), null);
});

test('reading a photo sends the key as a header and nothing else about the owner', async (t) => {
  const calls = fakeFetch(t, [{ body: { stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 100 }, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify({ category: 'top', type: 'polo', name: 'Green polo', fabric: 'piqué', pattern: 'plain', formality: 3, warmth: 1 }) }] } }]);
  const { item, spent } = await tagPhoto('KEY', 'claude-haiku-5-5', tee, 'JPEGDATA');
  assert.equal(item.type, 'polo');
  assert.ok(Math.abs(spent - 0.00015) < 1e-9);
  const [c] = calls;
  assert.equal(c.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(c.headers['x-api-key'], 'KEY');
  assert.equal(c.body.model, 'claude-haiku-5-5');
  assert.equal(c.body.messages[0].content[0].source.data, 'JPEGDATA');
  assert.ok(!JSON.stringify(c.body).includes('KEY'));
  assert.equal(c.body.fallbacks, undefined);
});

test('an unusable answer is asked for once more, then given up on', async (t) => {
  const calls = fakeFetch(t, [{ body: { stop_reason: 'schema_enforcement_failed', usage: { input_tokens: 10, output_tokens: 10 }, content: [] } }]);
  await assert.rejects(tagPhoto('KEY', 'claude-opus-5-6', tee, 'J'), /usable answer/);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body.fallbacks, 'default');
});

test('a refused key stops a batch, a refused picture does not', async (t) => {
  fakeFetch(t, [{ status: 401, body: { error: { message: 'invalid x-api-key' } } }]);
  const e = await tagPhoto('BAD', 'claude-opus-5-6', tee, 'J').catch((x) => x);
  assert.match(e.message, /did not accept the key/);
  assert.equal(e.stop, true);
});

test('no connection is reported plainly', async (t) => {
  fakeFetch(t, [new TypeError('Failed to fetch')]);
  const e = await cleanPicture('K', 'J', '#333333').catch((x) => x);
  assert.match(e.message, /could not be reached/);
  assert.equal(e.stop, true);
});

test('clean pictures fall back to the older request form', async (t) => {
  const calls = fakeFetch(t, [
    { status: 404, body: { error: { message: 'not found' } } },
    { body: { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: big } }] } }] } },
  ]);
  const image = await cleanPicture('GKEY', 'JPEG', '#333333');
  assert.equal(image.data, big);
  assert.match(calls[0].url, /\/interactions$/);
  assert.match(calls[1].url, /gemini-2\.5-flash-image:generateContent$/);
  assert.equal(calls[1].headers['x-goog-api-key'], 'GKEY');
  assert.ok(!calls[1].url.includes('GKEY'));
});

test('a reply with no picture is an error for that piece only', async (t) => {
  fakeFetch(t, [{ body: { steps: [{ content: [{ type: 'text', text: 'I cannot do that.' }] }] } }]);
  const e = await cleanPicture('K', 'J', '#333333').catch((x) => x);
  assert.match(e.message, /without a picture/);
  assert.equal(e.stop, false);
});
