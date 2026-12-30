// Reads a style from pictures the owner likes, from a public Pinterest board or
// from screenshots, and compares its colours with the wardrobe. Only the colours
// of each picture are kept, never the picture.

import { labDistance, colorName, isNeutral } from './color.js';
import { TYPES } from './catalog.js';
import { survey, gainFrom } from './insights.js';

const CLOSE = 0.05; // OKLab distance at which a piece counts as being that colour
const TRY = [['top', 'tee'], ['top', 'shirt'], ['top', 'sweater'], ['bottom', 'chinos'], ['outer', 'jacket']];

// `pictures` holds one list of { hex, share } per picture. Each picture counts
// the same, however large it was. Returns the colours that matter, biggest first.
export function boardColours(pictures) {
  const by = {};
  for (const list of pictures) for (const { hex, share } of list) {
    const c = (by[colorName(hex)] ??= { name: colorName(hex), hex, share: 0, top: 0 });
    c.share += share / pictures.length;
    if (share > c.top) { c.top = share; c.hex = hex; }
  }
  return Object.values(by).filter((c) => c.share >= 0.04).sort((a, b) => b.share - a.share).slice(0, 8);
}

// The board's colours, each with the wearable pieces in that colour.
export function matchBoard(pictures, items) {
  const wearable = items.filter((i) => !i.away && i.category !== 'accessory');
  return boardColours(pictures).map((c) => ({
    ...c,
    pieces: wearable.filter((i) => labDistance(i.hex, c.hex) < CLOSE || colorName(i.hex) === c.name),
  }));
}

// What the wardrobe already has of those colours, and for up to three it lacks,
// the garment in that colour that would add the most looks.
export function compareBoard(pictures, items, result = survey(items)) {
  const wearable = items.filter((i) => !i.away && i.category !== 'accessory');
  const colours = matchBoard(pictures, items);
  const owned = new Set(colours.flatMap((c) => c.pieces));
  const missing = colours.filter((c) => !c.pieces.length).slice(0, 3).map((c) => {
    const ideas = TRY.map(([category, type]) => {
      const def = TYPES[category][type];
      const piece = { id: `board:${c.name}`, name: `${c.name} ${def.label.toLowerCase()}`, category, type, hex: c.hex, formality: def.formality, warmth: def.warmth };
      return { piece, gain: gainFrom(piece, wearable, result).gain };
    });
    return ideas.sort((a, b) => b.gain - a.gain)[0];
  });
  return {
    colours,
    owned: [...owned],
    missing,
    covered: colours.reduce((n, c) => n + (c.pieces.length ? c.share : 0), 0) / (colours.reduce((n, c) => n + c.share, 0) || 1),
    neutral: colours.reduce((n, c) => n + (isNeutral(c.hex) ? c.share : 0), 0) / (colours.reduce((n, c) => n + c.share, 0) || 1),
  };
}
