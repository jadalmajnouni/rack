import test from 'node:test';
import assert from 'node:assert/strict';
import { boardColours, compareBoard } from '../js/inspo.js';
import { chatQuestion, readReply } from '../js/chat.js';
import { SAMPLE_ITEMS } from '../js/sample.js';

const board = [
  [{ hex: '#1f2a44', share: 0.7 }, { hex: '#6a2230', share: 0.3 }],
  [{ hex: '#1f2a44', share: 0.5 }, { hex: '#6a2230', share: 0.48 }, { hex: '#e2c044', share: 0.02 }],
];

test('each picture counts the same and stray colours are dropped', () => {
  const c = boardColours(board);
  assert.deepEqual(c.map((x) => x.name), ['Navy', 'Burgundy']);
  assert.ok(Math.abs(c[0].share - 0.6) < 1e-9);
  assert.deepEqual(boardColours([]), []);
});

test('the board is compared with what is owned', () => {
  const b = compareBoard(board, SAMPLE_ITEMS);
  assert.ok(b.owned.some((i) => i.id === 'sample-navy-tee'));
  assert.deepEqual(b.missing.map((m) => m.piece.hex), ['#6a2230']);
  assert.ok(b.missing[0].gain > 0);
  assert.ok(b.covered > 0.55 && b.covered < 0.65);
  assert.deepEqual(compareBoard(board, []).owned, []);
});

test('a style reply carries sentences, outfits and missing pieces', () => {
  const items = SAMPLE_ITEMS.filter((i) => i.category !== 'accessory');
  const { code, text } = chatQuestion('style', items, {});
  assert.match(text, /attached pictures/);
  const top = items.findIndex((i) => i.category === 'top') + 1, bottom = items.findIndex((i) => i.category === 'bottom') + 1;
  const got = readReply('style', JSON.stringify({ code, insights: ['Dark and quiet.'], outfits: [{ top, bottom, shoes: 0, outer: 0, reason: 'Close.' }], missing: [] }), items, code);
  assert.deepEqual([got.insights.length, got.outfits.length, got.missing.length], [1, 1, 0]);
});
