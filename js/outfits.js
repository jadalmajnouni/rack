// Scoring and generating outfits.
//
// An outfit is a top, a bottom, and optionally shoes and one outer layer.
// Its score (0 to 100) is a weighted sum of three questions:
//   colour     do the colours sit well together?
//   formality  are the pieces as dressy as each other, and as the occasion?
//   weather    is it the right amount of clothing for the temperature?
// Each part also returns a short reason, so the app can say why.

import { hexToLch, hueGap, isNeutral, labDistance, colorName, colorFamily } from './color.js';
import { OCCASIONS, FORMALITY } from './catalog.js';

export const WEIGHTS = { colour: 0.45, formality: 0.3, weather: 0.25 };
export const GOOD = 78;

const clamp01 = (v) => Math.max(0, Math.min(1, v));

const featureCache = new Map();
function colourOf(item) {
  let f = featureCache.get(item.hex);
  if (!f) {
    f = { ...hexToLch(item.hex), neutral: isNeutral(item.hex), family: colorFamily(item.hex) };
    featureCache.set(item.hex, f);
  }
  return f;
}

function huePairScore(a, b) {
  const g = hueGap(a.h, b.h);
  let s;
  if (g <= 30) s = 0.82; // same family, reads as tonal
  else if (g < 90) s = 0.4; // neither close nor opposite: the usual clash
  else if (g < 150) s = 0.55;
  else s = 0.72; // opposite sides of the wheel
  if (a.c > 0.12 && b.c > 0.12) s -= 0.1; // two loud colours fight harder
  return s;
}

export function colourScore({ top, bottom, outer, shoes }) {
  const main = [top, bottom, outer].filter(Boolean);
  const cols = main.map(colourOf);
  const loud = cols.filter((c) => !c.neutral);
  const notes = [];
  let s;

  if (loud.length === 0) {
    s = 0.78;
    notes.push('All neutrals, so nothing can clash');
  } else if (loud.length === 1) {
    s = 0.92;
    const piece = main[cols.indexOf(loud[0])];
    notes.push(`${colorName(piece.hex)} is the only colour, against neutrals`);
  } else {
    s = 1;
    for (let i = 0; i < loud.length; i++) for (let j = i + 1; j < loud.length; j++) {
      s = Math.min(s, huePairScore(loud[i], loud[j]));
    }
    if (loud.length > 2) s -= 0.15;
    notes.push(s >= 0.7 ? 'The colours are related' : 'The colours compete with each other');
  }

  const t = colourOf(top), b = colourOf(bottom);
  const dL = Math.abs(t.l - b.l);
  const apart = labDistance(top.hex, bottom.hex);
  if (apart < 0.05) {
    s -= 0.04; // a deliberate match, like black on black
  } else if (apart < 0.12) {
    s -= 0.1;
    notes.push('Top and bottom are close in tone without matching');
  } else if (dL >= 0.2) {
    s += 0.08;
    notes.push(t.l > b.l ? 'Light top over a darker bottom' : 'Dark top over a lighter bottom');
  }

  if (outer && labDistance(outer.hex, top.hex) < 0.06) {
    s -= 0.08;
    notes.push('The layer is the same colour as the top, so it disappears');
  }

  if (shoes) {
    const sh = colourOf(shoes);
    if (!sh.neutral) {
      const echoes = loud.some((c) => hueGap(c.h, sh.h) <= 30);
      s += echoes ? 0.02 : -0.12;
      if (!echoes) notes.push('The shoes add a colour nothing else picks up');
    }
    if (sh.family === 'Brown' && b.neutral && b.l < 0.27 && b.c < 0.035) {
      s -= 0.08;
      notes.push('Brown shoes with black trousers');
    }
  }
  return { score: clamp01(s), notes };
}

export function formalityScore(pieces, target) {
  const f = pieces.map((p) => +p.formality || 2);
  const off = f.reduce((sum, v) => sum + Math.abs(v - target), 0) / f.length;
  const spread = Math.max(...f) - Math.min(...f);
  const s = clamp01(1 - off / 1.6 - Math.max(0, spread - 1) * 0.25);
  const notes = [];
  if (spread >= 2) {
    const hi = pieces[f.indexOf(Math.max(...f))], lo = pieces[f.indexOf(Math.min(...f))];
    notes.push(`${hi.name} is much dressier than ${lo.name}`);
  } else if (off <= 0.5) {
    notes.push(`Every piece is ${FORMALITY[Math.round(target)].toLowerCase()}`);
  } else {
    const avg = f.reduce((a, v) => a + v, 0) / f.length;
    notes.push(avg > target ? 'A little dressy for this' : 'A little relaxed for this');
  }
  return { score: s, notes };
}

// How much warmth the upper body wants at a temperature (°C), on the same
// scale as top.warmth plus the outer layer.
const WARMTH_CURVE = [[0, 6], [6, 5], [12, 3.5], [18, 2.2], [24, 1.3], [30, 1]];
export function wantedWarmth(temp) {
  if (temp <= WARMTH_CURVE[0][0]) return WARMTH_CURVE[0][1];
  for (let i = 1; i < WARMTH_CURVE.length; i++) {
    const [t0, w0] = WARMTH_CURVE[i - 1], [t1, w1] = WARMTH_CURVE[i];
    if (temp <= t1) return w0 + ((temp - t0) / (t1 - t0)) * (w1 - w0);
  }
  return WARMTH_CURVE.at(-1)[1];
}

export function weatherScore({ top, bottom, outer, shoes }, temp) {
  const have = (+top.warmth || 1) + (outer ? (+outer.warmth || 2) + 1 : 0);
  const want = wantedWarmth(temp);
  let s = 1 - Math.abs(have - want) / 3;
  const notes = [];
  if (have - want >= 1.5) notes.push('Too warm for this temperature');
  else if (want - have >= 1.5) notes.push('Not warm enough for this temperature');
  else notes.push('Right weight for this temperature');
  if (bottom.type === 'shorts') {
    if (temp < 15) { s -= 0.8; notes.push('Shorts in the cold'); }
    if (shoes?.type === 'boots') { s -= 0.4; notes.push('Boots with shorts'); }
    if ((+top.warmth || 1) >= 3 || (outer && (+outer.warmth || 2) >= 3)) { s -= 0.3; notes.push('Shorts under a warm top half'); }
  }
  if (bottom.type !== 'shorts' && temp >= 29) s -= 0.08;
  if (shoes?.type === 'sandals' && temp < 15) { s -= 0.3; notes.push('Sandals in the cold'); }
  if (shoes?.type === 'boots' && temp >= 27) s -= 0.15;
  if (temp < 8 && !outer) s -= 0.2;
  return { score: clamp01(s), notes };
}

export function scoreOutfit(outfit, { occasion = 'casual', temp = 20 } = {}) {
  const pieces = [outfit.top, outfit.bottom, outfit.outer, outfit.shoes].filter(Boolean);
  const target = OCCASIONS[occasion]?.formality ?? 2;
  const colour = colourScore(outfit);
  const formality = formalityScore(pieces, target);
  const weather = weatherScore(outfit, temp);
  const score = 100 * (WEIGHTS.colour * colour.score + WEIGHTS.formality * formality.score + WEIGHTS.weather * weather.score);
  return {
    score,
    parts: { colour: colour.score, formality: formality.score, weather: weather.score },
    notes: [...colour.notes, ...formality.notes, ...weather.notes],
  };
}

export const outfitKey = (o) => [o.top, o.bottom, o.outer, o.shoes].map((p) => p?.id || '-').join('|');
export const outfitIds = (o) => [o.outer, o.top, o.bottom, o.shoes].filter(Boolean).map((p) => p.id);

function split(items) {
  const by = { top: [], bottom: [], outer: [], shoes: [] };
  for (const it of items) if (by[it.category] && !it.away) by[it.category].push(it);
  return by;
}

// Calls visit(outfit) for every combination the wardrobe allows.
// `must` is a list of items every outfit has to include.
export function eachOutfit(items, { temp = 20, must = [] } = {}, visit) {
  const by = split(items);
  const pick = (cat, withNone) => {
    const forced = must.find((m) => m.category === cat);
    if (forced) return [forced];
    return withNone ? [null, ...by[cat]] : by[cat];
  };
  const tops = pick('top'), bottoms = pick('bottom');
  const shoes = by.shoes.length || must.some((m) => m.category === 'shoes') ? pick('shoes') : [null];
  // Nobody wants a jacket suggested at 25°, unless they asked for that jacket.
  const outers = temp >= 24 && !must.some((m) => m.category === 'outer') ? [null] : pick('outer', true);
  for (const top of tops) for (const bottom of bottoms) for (const outer of outers) for (const sh of shoes) {
    visit({ top, bottom, outer, shoes: sh });
  }
}

// The best outfits for a context, most suitable first, without near-duplicates:
// each top and bottom pair appears once, and no single top fills the list.
// `recent` maps item id to days since it was last worn. `taste` holds the ids of
// pieces in the colours of pictures the owner likes, which move up a little.
export function suggest(items, ctx = {}, { limit = 12, recent = {}, taste = new Set() } = {}) {
  const all = [];
  eachOutfit(items, ctx, (o) => {
    const r = scoreOutfit(o, ctx);
    let score = r.score;
    for (const id of outfitIds(o)) if (recent[id] != null && recent[id] <= 2) score -= 3;
    const liked = [o.top, o.bottom, o.outer].filter((p) => p && taste.has(p.id)).length;
    score = Math.min(100, score + 2 * liked);
    all.push({ ...o, ...r, score, notes: liked >= 2 ? ['In the colours of the styles you like', ...r.notes] : r.notes });
  });
  all.sort((a, b) => b.score - a.score);
  const out = [], pairs = new Set(), perTop = {};
  for (const o of all) {
    const pair = o.top.id + '|' + o.bottom.id;
    if (pairs.has(pair) || (perTop[o.top.id] || 0) >= 2) continue;
    pairs.add(pair);
    perTop[o.top.id] = (perTop[o.top.id] || 0) + 1;
    out.push(o);
    if (out.length >= limit) break;
  }
  if (out.length < limit) {
    for (const o of all) {
      const pair = o.top.id + '|' + o.bottom.id;
      if (pairs.has(pair)) continue;
      pairs.add(pair);
      out.push(o);
      if (out.length >= limit) break;
    }
    out.sort((a, b) => b.score - a.score);
  }
  return out;
}

export function outfitTitle(o) {
  return `${o.top.name} with ${o.bottom.name.toLowerCase()}`;
}
