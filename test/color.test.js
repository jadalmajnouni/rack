import test from 'node:test';
import assert from 'node:assert/strict';
import { hexToRgb, rgbToHex, rgbToOklab, oklabToRgb, hexToLch, hueGap, isNeutral, colorName, colorFamily, labDistance } from '../js/color.js';

test('hex and rgb convert both ways', () => {
  assert.deepEqual(hexToRgb('#ff8000'), [255, 128, 0]);
  assert.equal(rgbToHex(255, 128, 0), '#ff8000');
  assert.deepEqual(hexToRgb('not a colour'), [128, 128, 128]);
});

test('OKLab round trip returns the same colour', () => {
  for (const hex of ['#000000', '#ffffff', '#a9512f', '#242e49', '#2f6b4a', '#c4972f']) {
    assert.equal(rgbToHex(...oklabToRgb(...rgbToOklab(...hexToRgb(hex)))), hex);
  }
});

test('white is light, black is dark, greys have no chroma', () => {
  assert.ok(hexToLch('#ffffff').l > 0.99);
  assert.ok(hexToLch('#000000').l < 0.01);
  assert.ok(hexToLch('#808080').c < 0.001);
});

test('hue gap wraps around the circle', () => {
  assert.equal(hueGap(350, 10), 20);
  assert.equal(hueGap(0, 180), 180);
});

test('wardrobe neutrals are neutral, loud colours are not', () => {
  for (const hex of ['#ffffff', '#1b1b1d', '#8c8e91', '#1f2a44', '#b3a078', '#5f6340']) assert.ok(isNeutral(hex), hex);
  for (const hex of ['#b8302f', '#2f7d4f', '#e2c044', '#a4502f', '#6c4a8a']) assert.ok(!isNeutral(hex), hex);
});

test('colours get sensible names and families', () => {
  assert.equal(colorName('#1e2843'), 'Navy');
  assert.equal(colorName('#f7f6f2'), 'White');
  assert.equal(colorFamily('#1e2843'), 'Blue');
  assert.equal(colorFamily('#202022'), 'Black');
  assert.equal(colorFamily('#b8302f'), 'Red');
});

test('distance is zero for the same colour and grows with difference', () => {
  assert.equal(labDistance('#336699', '#336699'), 0);
  assert.ok(labDistance('#336699', '#346799') < labDistance('#336699', '#993333'));
});

test('names follow the hue: brown and pink are not greys, and grey is not green', () => {
  assert.equal(colorName('#9c9ea2'), 'Grey');
  assert.match(colorName('#96785f'), /Tan|Brown/);
  assert.equal(colorName('#e0bcc2'), 'Pink');
});
