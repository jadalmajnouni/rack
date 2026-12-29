import test from 'node:test';
import assert from 'node:assert/strict';
import { colourScore, formalityScore, weatherScore, wantedWarmth, scoreOutfit, suggest, eachOutfit, GOOD } from '../js/outfits.js';
import { survey, findGaps, starterKit, observations, versatility, stats } from '../js/insights.js';
import { SAMPLE_ITEMS, sampleWears } from '../js/sample.js';
import { SCENARIOS, TYPES } from '../js/catalog.js';

const get = (id) => SAMPLE_ITEMS.find((i) => i.id === 'sample-' + id);
const make = (name, category, type, hex) => ({ id: name, name, category, type, hex, ...TYPES[category][type] });

test('one colour against neutrals beats two colours that clash', () => {
  const jeans = get('blue-jeans');
  const calm = colourScore({ top: get('rust-sweater'), bottom: jeans }).score;
  const clash = colourScore({ top: make('Red tee', 'top', 'tee', '#c8302f'), bottom: make('Purple chinos', 'bottom', 'chinos', '#6c4a8a') }).score;
  assert.ok(calm > 0.85);
  assert.ok(clash < 0.6);
});

test('tonal dressing is fine, near-miss tones are marked down', () => {
  const black = colourScore({ top: get('black-tee'), bottom: get('black-jeans') });
  const muddy = colourScore({ top: get('grey-hoodie'), bottom: get('khaki-chinos') });
  assert.ok(black.score > muddy.score);
  assert.ok(muddy.notes.some((n) => /close in tone/.test(n)));
});

test('brown shoes with black trousers lose points', () => {
  const base = { top: get('white-tee'), bottom: get('black-jeans') };
  assert.ok(colourScore({ ...base, shoes: get('brown-boots') }).score < colourScore({ ...base, shoes: get('white-sneakers') }).score);
});

test('formality rewards pieces that agree with each other and the occasion', () => {
  const casual = [get('white-tee'), get('blue-jeans'), get('white-sneakers')];
  assert.equal(formalityScore(casual, 2).score, 1);
  assert.ok(formalityScore(casual, 4).score < 0.2);
  const mixed = [make('Dress shirt', 'top', 'dressshirt', '#ffffff'), make('Joggers', 'bottom', 'joggers', '#333333')];
  assert.ok(formalityScore(mixed, 3).score < formalityScore([get('green-polo'), get('khaki-chinos')], 3).score);
});

test('colder weather wants more clothing, smoothly', () => {
  let last = Infinity;
  for (let t = -10; t <= 40; t += 2) {
    const w = wantedWarmth(t);
    assert.ok(w <= last, `warmth rises at ${t}`);
    last = w;
  }
});

test('weather: a puffer wins in the cold and loses in the heat', () => {
  const base = { top: get('white-tee'), bottom: get('blue-jeans') };
  const withCoat = { ...base, outer: get('black-puffer') };
  assert.ok(weatherScore(withCoat, 2).score > weatherScore(base, 2).score);
  assert.ok(weatherScore(withCoat, 30).score < weatherScore(base, 30).score);
  assert.ok(weatherScore({ top: get('white-tee'), bottom: get('navy-shorts') }, 5).score < 0.2);
});

test('scores stay between 0 and 100 for every sample combination', () => {
  for (const sc of SCENARIOS) {
    eachOutfit(SAMPLE_ITEMS, { temp: sc.temp }, (o) => {
      const { score } = scoreOutfit(o, sc);
      assert.ok(score >= 0 && score <= 100);
    });
  }
});

test('suggestions are sorted, distinct and respect a locked piece', () => {
  const list = suggest(SAMPLE_ITEMS, { occasion: 'casual', temp: 20 }, { limit: 8 });
  assert.equal(list.length, 8);
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].score >= list[i].score);
  assert.equal(new Set(list.map((o) => o.top.id + o.bottom.id)).size, 8);
  const locked = suggest(SAMPLE_ITEMS, { occasion: 'casual', temp: 20, must: [get('rust-sweater')] });
  assert.ok(locked.length && locked.every((o) => o.top.id === 'sample-rust-sweater'));
});

test('no jacket is suggested on a hot day, and pieces marked away are skipped', () => {
  assert.ok(suggest(SAMPLE_ITEMS, { occasion: 'casual', temp: 30 }).every((o) => !o.outer));
  const items = SAMPLE_ITEMS.map((i) => (i.id === 'sample-white-tee' ? { ...i, away: true } : i));
  assert.ok(suggest(items, { occasion: 'casual', temp: 20 }, { limit: 50 }).every((o) => o.top.id !== 'sample-white-tee'));
});

test('recently worn pieces drop down the list', () => {
  const ctx = { occasion: 'casual', temp: 20 };
  const first = suggest(SAMPLE_ITEMS, ctx)[0];
  const again = suggest(SAMPLE_ITEMS, ctx, { recent: { [first.top.id]: 0, [first.bottom.id]: 0 } })[0];
  assert.notEqual(first.top.id + first.bottom.id, again.top.id + again.bottom.id);
});

test('the sample wardrobe has casual looks and no business looks', () => {
  const r = survey(SAMPLE_ITEMS);
  assert.ok(r.looks['casual-mild'].size > 10);
  assert.equal(r.looks.business.size, 0);
  assert.equal(r.total, SCENARIOS.reduce((n, s) => n + r.looks[s.id].size, 0));
});

test('gap suggestions are real gains, sorted, and never something already owned', () => {
  const r = survey(SAMPLE_ITEMS);
  const gaps = findGaps(SAMPLE_ITEMS, r);
  assert.ok(gaps.length > 0);
  for (let i = 1; i < gaps.length; i++) assert.ok(gaps[i - 1].gain >= gaps[i].gain);
  for (const g of gaps) {
    assert.ok(g.gain > 0);
    assert.equal(g.gain, g.where.reduce((n, w) => n + w.added, 0));
    const after = survey([...SAMPLE_ITEMS, g.staple]);
    assert.equal(after.total - r.total, g.gain);
  }
  assert.ok(!gaps.some((g) => g.staple.name === 'White T-shirt'));
});

test('a starter kit takes a scenario from nothing to a good outfit', () => {
  const business = SCENARIOS.find((s) => s.id === 'business');
  const kit = starterKit(SAMPLE_ITEMS, business);
  assert.ok(kit.kit.length >= 1 && kit.kit.length <= 3);
  assert.ok(kit.reaches && kit.score >= GOOD);
  assert.ok(survey([...SAMPLE_ITEMS, ...kit.kit]).looks.business.size > 0);
});

test('observations point at what is absent', () => {
  assert.ok(observations(SAMPLE_ITEMS).some((n) => /business/.test(n.text)));
  const noShoes = SAMPLE_ITEMS.filter((i) => i.category !== 'shoes');
  assert.ok(observations(noShoes).some((n) => /No shoes/.test(n.text)));
  assert.ok(observations([get('white-tee')])[0].text.includes('at least one top and one bottom'));
});

test('versatility and wear stats add up', () => {
  const v = versatility(SAMPLE_ITEMS);
  assert.equal(v[0].item.id, 'sample-white-sneakers');
  assert.ok(v.every((x) => x.item.category !== 'accessory'));
  const st = stats(SAMPLE_ITEMS, sampleWears());
  assert.equal(st.count, SAMPLE_ITEMS.length);
  assert.equal(st.palette.reduce((n, p) => n + p.count, 0), SAMPLE_ITEMS.length);
  assert.equal(st.worn['sample-white-tee'], 4);
});

test('redrawn pictures are matched to their pieces by colour and outline', async () => {
  const { matchPictures } = await import('../js/insights.js');
  const items = [
    { id: 'navy-shirt', hex: '#26324d', shape: 0.9 },
    { id: 'navy-jeans', hex: '#2a3552', shape: 0.45 },
    { id: 'rust-sweater', hex: '#a34a28', shape: 1.0 },
  ];
  // Same pieces, slightly shifted colours, given in another order.
  const pictures = [{ hex: '#a84f2c', shape: 0.95 }, { hex: '#283350', shape: 0.48 }, { hex: '#25304b', shape: 0.88 }];
  assert.deepEqual(matchPictures(pictures, items), ['rust-sweater', 'navy-jeans', 'navy-shirt']);
  // A picture of something that is not in the wardrobe is left unmatched, and no piece is used twice.
  assert.deepEqual(matchPictures([{ hex: '#e8d24a', shape: 1 }, { hex: '#a34a28', shape: 1 }, { hex: '#a44b29', shape: 1 }], items), [null, 'rust-sweater', null]);
  // Pieces saved before outlines were recorded still match on colour.
  assert.deepEqual(matchPictures([{ hex: '#a34a28', shape: 1 }], [{ id: 'old', hex: '#a04826' }]), ['old']);
});
