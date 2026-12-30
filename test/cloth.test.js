import test from 'node:test';
import assert from 'node:assert/strict';
import { clothUrl, stepLook, studioPic } from '../js/cloth.js';
import { TYPES } from '../js/catalog.js';

test('leafing goes round at both ends', () => {
  assert.equal(stepLook(0, 12, -1), 11);
  assert.equal(stepLook(11, 12, 1), 0);
  assert.equal(stepLook(3, 12, 1), 4);
  assert.equal(stepLook(0, 0, 1), 0);
});

test('every garment type has a picture, and a photo always wins', () => {
  for (const [category, types] of Object.entries(TYPES)) {
    for (const type of Object.keys(types)) {
      const svg = decodeURIComponent(studioPic({ id: 'x', category, type, hex: '#5c6141' }));
      assert.match(svg, /<svg[^]*<\/svg>$/, type);
      assert.doesNotMatch(svg, /undefined|NaN/, type);
    }
  }
  assert.equal(studioPic({ id: 'x', type: 'tee', hex: '#fff', img: 'data:mine' }), 'data:mine');
  assert.notEqual(clothUrl('tee', '#111111'), clothUrl('tee', '#222222'));
});
