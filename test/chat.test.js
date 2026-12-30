import test from 'node:test';
import assert from 'node:assert/strict';
import { chatQuestion, readReply, pickMissing } from '../js/chat.js';
import { survey, gainFrom } from '../js/insights.js';
import { SAMPLE_ITEMS } from '../js/sample.js';

const items = SAMPLE_ITEMS.filter((i) => i.category !== 'accessory');
const at = (id) => items.findIndex((i) => i.id === 'sample-' + id) + 1;
const ctx = { occasion: 'casual', temp: 20 };
const result = survey(items);
const outfits = [{ top: at('white-tee'), bottom: at('blue-jeans'), shoes: 0, outer: 0, reason: 'Clean and simple.' }];
const blazer = { name: 'Navy blazer', category: 'outer', type: 'blazer', hex: '#1F2840', with: [1, 1, 999, 'x'], reason: 'Dresses up the shirt.' };

test('a pasted reply is read with or without words around it', () => {
  const { code, text } = chatQuestion('outfits', items, ctx);
  assert.ok(text.includes(code));
  const json = JSON.stringify({ code, outfits });
  for (const reply of [json, 'Here you go!\n```json\n' + json + '\n```\nEnjoy.']) {
    assert.deepEqual(readReply('outfits', reply, items, code), [{ ids: ['sample-white-tee', 'sample-blue-jeans'], reason: 'Clean and simple.' }]);
  }
});

test('a reply to an older question is turned away', () => {
  const { code } = chatQuestion('outfits', items, ctx);
  const later = chatQuestion('outfits', items.slice(1), ctx).code;
  assert.notEqual(code, later);
  assert.notEqual(code, chatQuestion('outfits', items, { ...ctx, temp: 5 }).code);
  assert.throws(() => readReply('outfits', JSON.stringify({ code, outfits }), items, later), /different question/);
});

test('unusable replies give a plain message', () => {
  for (const reply of ['', 'Sorry, no.', '{"code": "r1", "outf', '}{']) assert.throws(() => readReply('outfits', reply, items, 'r1'), /whole reply/);
  assert.throws(() => readReply('outfits', '{"code":"r1","outfits":[]}', items, 'r1'), /None of those outfits/);
  assert.throws(() => readReply('missing', '{"code":"r1"}', items, 'r1'), /nothing Rack could use/);
});

test('missing pieces are checked against the catalogue', () => {
  const { insights, missing } = pickMissing({
    insights: ['  Strong on tees. ', 4, ''],
    missing: [blazer, { ...blazer, type: 'constructor' }, { ...blazer, category: 'accessory', type: 'watch' }, { ...blazer, hex: 'red;}' }, { ...blazer, name: '' }, null],
  }, items);
  assert.deepEqual(insights, ['Strong on tees.']);
  assert.equal(missing.length, 1);
  assert.deepEqual([missing[0].piece.hex, missing[0].piece.formality, missing[0].pairs], ['#1f2840', 4, [items[0].id]]);
  assert.deepEqual(pickMissing({ missing: 'none' }, items), { insights: [], missing: [] });
});

test('a suggested piece gets a real gain and photos stay out of the question', () => {
  const { missing } = pickMissing({ missing: [{ ...blazer, name: 'Grey trousers', category: 'bottom', type: 'chinos', hex: '#8a8c90' }] }, items);
  assert.ok(gainFrom(missing[0].piece, items, result).gain > 0);
  const { text } = chatQuestion('missing', [{ ...items[0], img: 'data:SECRET' }, ...items.slice(1)], { looks: result.looks });
  assert.ok(!text.includes('SECRET'));
  assert.match(text, /business: 0/);
});

test('stray braces or the question itself around the reply do no harm', () => {
  const { code, text } = chatQuestion('outfits', items, ctx);
  const json = JSON.stringify({ code, outfits });
  for (const reply of ['Kept {code}: ' + json, json + ' Swap {shoes} freely.', text + '\n\n' + json]) {
    assert.equal(readReply('outfits', reply, items, code).length, 1);
  }
});

test('outfits have to include the piece being built around', () => {
  const must = [items.find((i) => i.id === 'sample-rust-sweater')];
  const { code, text } = chatQuestion('outfits', items, { ...ctx, must });
  assert.match(text, /has to include: Rust sweater\./);
  assert.throws(() => readReply('outfits', JSON.stringify({ code, outfits }), items, code, must), /building around/);
});

test('pieces that are away are named as owned, and a cut emoji stays valid text', () => {
  const { text } = chatQuestion('missing', items.slice(1), { looks: result.looks, away: [items[0]] });
  assert.match(text, /not available right now: White T-shirt\./);
  const { missing } = pickMissing({ missing: [{ ...blazer, name: 'n'.repeat(59) + '😀' }] }, items);
  assert.doesNotThrow(() => encodeURIComponent(missing[0].piece.name));
});
