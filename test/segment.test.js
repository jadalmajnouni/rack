import test from 'node:test';
import assert from 'node:assert/strict';
import { removeBackground, keepMainBlobs, boundingBox, dominantColors, guessCategory, solidity } from '../js/segment.js';
import { labDistance } from '../js/color.js';

// Builds a small RGBA picture from a function (x, y) -> [r, g, b].
function picture(w, h, paint) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = paint(x, y);
    data.set([r, g, b, 255], (y * w + x) * 4);
  }
  return { data, width: w, height: h };
}
const inBox = (x, y, b) => x >= b[0] && x < b[0] + b[2] && y >= b[1] && y < b[1] + b[3];

test('a garment on a plain floor is cut out exactly', () => {
  const box = [20, 15, 30, 40];
  const img = picture(80, 80, (x, y) => (inBox(x, y, box) ? [170, 60, 40] : [226, 220, 208]));
  const { mask, ok, coverage } = removeBackground(img);
  assert.ok(ok);
  assert.ok(Math.abs(coverage - (30 * 40) / 6400) < 0.01);
  assert.deepEqual(boundingBox(mask, 80, 80), { x: 20, y: 15, width: 30, height: 40 });
});

test('a floor with a lighting gradient and noise is still removed', () => {
  let seed = 7;
  const noise = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff - 0.5) * 6;
  const box = [30, 20, 40, 50];
  const img = picture(100, 100, (x, y) => {
    if (inBox(x, y, box)) return [35, 50, 90];
    const light = 200 + x * 0.3 - y * 0.15 + noise();
    return [light, light - 6, light - 18];
  });
  const { mask, ok } = removeBackground(img);
  assert.ok(ok);
  const b = boundingBox(keepMainBlobs(mask, 100, 100), 100, 100);
  assert.ok(Math.abs(b.x - 30) <= 1 && Math.abs(b.y - 20) <= 1 && Math.abs(b.width - 40) <= 2 && Math.abs(b.height - 50) <= 2, JSON.stringify(b));
});

test('a white shirt on a pale floor keeps its inside', () => {
  // The shirt is close to the floor colour, but the floor cannot reach its middle through the outline.
  const box = [20, 20, 40, 40];
  const img = picture(80, 80, (x, y) => {
    if (!inBox(x, y, box)) return [196, 170, 138];
    const edge = x === 20 || x === 59 || y === 20 || y === 59;
    return edge ? [170, 170, 170] : [244, 243, 238];
  });
  const { mask, ok } = removeBackground(img);
  assert.ok(ok);
  assert.equal(mask[40 * 80 + 40], 1);
});

test('a camel coat on an unevenly lit beige wall comes out whole', () => {
  const box = [30, 20, 40, 60];
  const img = picture(100, 100, (x, y) => {
    if (inBox(x, y, box)) return [186, 146, 98];
    const dark = Math.hypot(x - 20, y - 20) * 0.45; // a lamp at the top left
    return [226 - dark, 198 - dark, 166 - dark];
  });
  const { mask, ok, coverage } = removeBackground(img);
  assert.ok(ok);
  assert.ok(Math.abs(coverage - 0.24) < 0.01, String(coverage));
  assert.equal(mask[50 * 100 + 50], 1);
});

test('a white sole on a white page is not lost', () => {
  const img = picture(100, 60, (x, y) => (inBox(x, y, [15, 15, 70, 20]) ? [90, 60, 40] : inBox(x, y, [15, 35, 70, 14]) ? [244, 244, 242] : [255, 255, 255]));
  const { mask, ok } = removeBackground(img);
  assert.ok(ok);
  assert.equal(boundingBox(mask, 100, 60).height, 34);
});

test('two shoes side by side are still one good cut', () => {
  const img = picture(120, 80, (x, y) => (inBox(x, y, [12, 25, 42, 30]) || inBox(x, y, [66, 25, 42, 30]) ? [60, 40, 30] : [225, 222, 215]));
  const { ok, coverage } = removeBackground(img);
  assert.ok(ok);
  assert.ok(Math.abs(coverage - 2520 / 9600) < 0.01);
});

test('an outline that was eaten into scores low', () => {
  const w = 60, h = 60, whole = new Uint8Array(w * h), eaten = new Uint8Array(w * h);
  for (let y = 10; y < 50; y++) for (let x = 10; x < 50; x++) { whole[y * w + x] = 1; eaten[y * w + x] = x % 5 < 3 ? 1 : 0; }
  assert.equal(solidity(whole, w, h), 1);
  assert.ok(solidity(eaten, w, h) < 0.8);
});

test('a busy background is reported, not guessed at', () => {
  const img = picture(60, 60, (x, y) => ((x >> 3) + (y >> 3)) % 2 ? [20, 20, 20] : [240, 240, 240]);
  assert.equal(removeBackground(img).ok, false);
});

test('a photo with no garment is reported', () => {
  const img = picture(40, 40, () => [200, 200, 200]);
  assert.equal(removeBackground(img).ok, false);
});

test('specks are dropped but a second shoe is kept', () => {
  const w = 60, h = 30, mask = new Uint8Array(w * h);
  const fill = (x0, y0, bw, bh) => { for (let y = y0; y < y0 + bh; y++) for (let x = x0; x < x0 + bw; x++) mask[y * w + x] = 1; };
  fill(2, 5, 20, 12); // shoe
  fill(30, 5, 20, 12); // other shoe
  fill(56, 1, 2, 2); // crumb on the floor
  const out = keepMainBlobs(mask, w, h);
  assert.equal(out[10 * w + 10], 1);
  assert.equal(out[10 * w + 40], 1);
  assert.equal(out[1 * w + 56], 0);
});

test('the main colour of a two-colour garment comes first', () => {
  const img = picture(60, 60, (x, y) => (y < 45 ? [36, 46, 73] : [200, 40, 40]));
  const cols = dominantColors(img, null, 3);
  assert.ok(labDistance(cols[0].hex, '#242e49') < 0.02, cols[0].hex);
  assert.ok(Math.abs(cols[0].share - 0.75) < 0.05);
  assert.ok(labDistance(cols[1].hex, '#c82828') < 0.02, cols[1].hex);
});

test('only pixels inside the mask count towards the colour', () => {
  const img = picture(40, 40, (x) => (x < 20 ? [240, 240, 240] : [30, 110, 70]));
  const mask = new Uint8Array(1600);
  for (let p = 0; p < 1600; p++) mask[p] = p % 40 >= 20 ? 1 : 0;
  const cols = dominantColors(img, mask);
  assert.equal(cols.length, 1);
  assert.ok(labDistance(cols[0].hex, '#1e6e46') < 0.02);
});

test('outline shape gives a first guess at the category', () => {
  assert.equal(guessCategory({ width: 100, height: 110 }), 'top');
  assert.equal(guessCategory({ width: 50, height: 120 }), 'bottom');
  assert.equal(guessCategory({ width: 160, height: 70 }), 'shoes');
});
