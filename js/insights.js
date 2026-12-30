// What the wardrobe as a whole can and cannot do.
//
// The unit of measure is a "look": a top and bottom pair that reaches a good
// score in one of the test scenarios (casual, hot, cold, smart, business),
// with whichever shoes and layer suit it best. Counting pairs, not every
// shoe and jacket variation, keeps the numbers honest.

import { eachOutfit, scoreOutfit, GOOD } from './outfits.js';
import { SCENARIOS, STAPLES, CATEGORIES, TYPES } from './catalog.js';
import { colorFamily, labDistance, colorName, isNeutral } from './color.js';

// Runs every scenario. Returns the good looks per scenario and, per item,
// the set of looks it takes part in.
export function survey(items, { must = [] } = {}) {
  const looks = {}; // scenario id -> Map(pairKey -> best score)
  const reach = {}; // item id -> Set(scenario + pairKey)
  for (const sc of SCENARIOS) {
    const best = new Map();
    eachOutfit(items, { temp: sc.temp, must }, (o) => {
      const { score } = scoreOutfit(o, sc);
      if (score < GOOD) return;
      const pair = o.top.id + '|' + o.bottom.id;
      if (!(best.get(pair) >= score)) best.set(pair, score);
      for (const p of [o.top, o.bottom, o.outer, o.shoes]) {
        if (p) (reach[p.id] ??= new Set()).add(sc.id + ':' + pair);
      }
    });
    looks[sc.id] = best;
  }
  const total = SCENARIOS.reduce((n, sc) => n + looks[sc.id].size, 0);
  return { looks, reach, total };
}

export function stats(items, wears = []) {
  const byCategory = {};
  for (const c of Object.keys(CATEGORIES)) byCategory[c] = 0;
  const families = {};
  const formality = [0, 0, 0, 0, 0, 0];
  let neutral = 0;
  for (const it of items) {
    byCategory[it.category] = (byCategory[it.category] || 0) + 1;
    const fam = colorFamily(it.hex);
    (families[fam] ??= { name: fam, count: 0, hexes: [] }).count++;
    families[fam].hexes.push(it.hex);
    formality[Math.max(1, Math.min(5, Math.round(+it.formality || 2)))]++;
    if (isNeutral(it.hex)) neutral++;
  }
  const worn = {};
  for (const w of wears) for (const id of w.items || []) worn[id] = (worn[id] || 0) + 1;
  return {
    count: items.length,
    byCategory,
    palette: Object.values(families).sort((a, b) => b.count - a.count),
    formality,
    neutralShare: items.length ? neutral / items.length : 0,
    worn,
  };
}

// Each piece with the number of looks it is part of, most useful first.
export function versatility(items, result = survey(items)) {
  return items
    .filter((it) => it.category !== 'accessory')
    .map((it) => ({ item: it, looks: result.reach[it.id]?.size || 0 }))
    .sort((a, b) => b.looks - a.looks);
}

const sameJob = (a, b) =>
  a.category === b.category &&
  Math.abs((+a.formality || 2) - (+b.formality || 2)) <= 1 &&
  (a.type === 'shorts') === (b.type === 'shorts') &&
  labDistance(a.hex, b.hex) < 0.1;

// How many good looks one more piece would add, and in which scenarios.
export function gainFrom(piece, items, result = survey(items)) {
  const withIt = survey([...items, piece], { must: [piece] });
  const where = [];
  for (const sc of SCENARIOS) {
    let added = 0;
    for (const pair of withIt.looks[sc.id].keys()) if (!result.looks[sc.id].has(pair)) added++;
    if (added) where.push({ scenario: sc, added });
  }
  return { gain: where.reduce((n, w) => n + w.added, 0), where: where.sort((a, b) => b.added - a.added) };
}

// Tries adding each staple and measures how many new looks appear.
// Returns suggestions, biggest gain first, with where the gain lands.
export function findGaps(items, result = survey(items), { limit = 6 } = {}) {
  const wearable = items.filter((it) => !it.away);
  const out = [];
  for (const staple of STAPLES) {
    if (wearable.some((it) => sameJob(it, staple))) continue;
    const { gain, where } = gainFrom(staple, wearable, result);
    if (gain > 0) out.push({ staple, gain, where });
  }
  out.sort((a, b) => b.gain - a.gain);
  // Do not fill the list with five T-shirts: at most two ideas per category.
  const per = {};
  return out.filter((g) => (per[g.staple.category] = (per[g.staple.category] || 0) + 1) <= 2).slice(0, limit);
}

// When a scenario has no good outfit at all, one new piece is rarely enough,
// so no single staple shows a gain. This builds the shortest shopping list
// that gets there: add whichever staple lifts the best score most, repeat.
export function starterKit(items, scenario, { maxPieces = 3 } = {}) {
  let have = items.filter((it) => !it.away);
  const best = (list, must = []) => {
    let top = 0;
    eachOutfit(list, { temp: scenario.temp, must }, (o) => {
      const { score } = scoreOutfit(o, scenario);
      if (score > top) top = score;
    });
    return top;
  };
  let score = best(have);
  const kit = [];
  while (score < GOOD && kit.length < maxPieces) {
    let pick = null, pickScore = score;
    for (const staple of STAPLES) {
      if (kit.includes(staple) || have.some((it) => sameJob(it, staple))) continue;
      const s = best([...have, staple], [staple]);
      if (s > pickScore + 0.5) { pick = staple; pickScore = s; }
    }
    if (!pick) break;
    kit.push(pick);
    have = [...have, pick];
    score = pickScore;
  }
  return { scenario, kit, score, reaches: score >= GOOD };
}

// Plain observations about the shape of the wardrobe.
export function observations(items, result = survey(items)) {
  const notes = [];
  const n = (c) => items.filter((it) => it.category === c && !it.away).length;
  const tops = n('top'), bottoms = n('bottom'), shoes = n('shoes'), outer = n('outer');
  if (!tops || !bottoms) {
    notes.push({ kind: 'warn', text: 'Add at least one top and one bottom to start building outfits.' });
    return notes;
  }
  if (!shoes) notes.push({ kind: 'warn', text: 'No shoes yet. Outfits are being built without them.' });
  if (tops >= 3 * bottoms && tops >= 6) {
    notes.push({ kind: 'warn', text: `${tops} tops share ${bottoms} bottom${bottoms === 1 ? '' : 's'}. One more bottom adds more outfits than one more top.` });
  }
  if (bottoms > tops && bottoms >= 5) {
    notes.push({ kind: 'warn', text: `${bottoms} bottoms for ${tops} tops. Tops are where the next piece will count most.` });
  }
  for (const sc of SCENARIOS) {
    const have = result.looks[sc.id].size;
    if (have === 0) notes.push({ kind: 'warn', text: `Nothing you own makes a good outfit for ${sc.label}.` });
    else if (have <= 2) notes.push({ kind: 'note', text: `Only ${have} good outfit${have === 1 ? '' : 's'} for ${sc.label}.` });
  }
  if (!outer) notes.push({ kind: 'note', text: 'No outerwear, so cold days depend on sweaters alone.' });

  const fam = {};
  for (const it of items) if (!isNeutral(it.hex)) fam[colorFamily(it.hex)] = (fam[colorFamily(it.hex)] || 0) + 1;
  const loud = Object.entries(fam).sort((a, b) => b[1] - a[1]);
  const neutralShare = items.filter((it) => isNeutral(it.hex)).length / items.length;
  if (items.length >= 8 && neutralShare > 0.9) {
    notes.push({ kind: 'note', text: 'Almost everything is neutral. One piece in a colour you like would give outfits a focus.' });
  } else if (items.length >= 8 && neutralShare < 0.4) {
    notes.push({ kind: 'note', text: 'Less than half the wardrobe is neutral, so many pieces compete. Neutral bottoms are the quickest fix.' });
  }
  if (loud[0] && loud[0][1] >= 4) notes.push({ kind: 'note', text: `${loud[0][0]} is your colour: ${loud[0][1]} pieces.` });

  const dupes = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j];
    if (a.category === b.category && a.type === b.type && labDistance(a.hex, b.hex) < 0.035 && a.category !== 'accessory') dupes.push([a, b]);
  }
  if (dupes.length) {
    const [a, b] = dupes[0];
    const kind = (TYPES[a.category]?.[a.type]?.label || 'piece').toLowerCase();
    notes.push({ kind: 'note', text: `${a.name} and ${b.name} do the same job (${colorName(a.hex).toLowerCase()} ${kind})${dupes.length > 1 ? `, and ${dupes.length - 1} more pair${dupes.length > 2 ? 's' : ''} like them` : ''}.` });
  }
  return notes;
}

// Pairs redrawn pictures with the pieces they show, for adding several back
// at once. A picture of the same garment should have nearly the same colour
// and a similar outline, so each pair gets a distance from those two and the
// closest pairs are taken first. Returns one item id (or null) per picture.
export function matchPictures(pictures, items, { limit = 0.14 } = {}) {
  const pairs = [];
  pictures.forEach((p, pi) => {
    for (const it of items) {
      let d = labDistance(p.hex, it.hex);
      if (p.shape > 0 && it.shape > 0) d += 0.12 * Math.abs(Math.log(p.shape / it.shape));
      if (it.original) d += 0.05; // already has a clean picture, so prefer pieces that do not
      if (d <= limit) pairs.push({ pi, id: it.id, d });
    }
  });
  pairs.sort((a, b) => a.d - b.d);
  const out = pictures.map(() => null);
  const used = new Set();
  for (const { pi, id } of pairs) {
    if (out[pi] !== null || used.has(id)) continue;
    out[pi] = id;
    used.add(id);
  }
  return out;
}
