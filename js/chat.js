// Claude for free, by hand: Rack writes a question, the owner pastes it into an
// ordinary Claude chat and pastes the reply back. No key and no request from
// this page. The reply is checked as strictly as one from the paid route.

import { ideasPrompt, pickIdeas, wardrobeLines } from './assist.js';
import { TYPES, SCENARIOS } from './catalog.js';

const STYLED = ['top', 'bottom', 'outer', 'shoes'];

function missingPrompt(items, { looks, away = [] }) {
  const types = STYLED.map((c) => `${c}: ${Object.keys(TYPES[c]).join(', ')}`).join('\n');
  return `Here is my wardrobe. Tell me what it does well, what holds it back, and which pieces are missing.

${wardrobeLines(items)}
${away.length ? `\nAlso mine, but not available right now: ${away.map((i) => i.name).join(', ')}.\n` : ''}
Good top and bottom pairs my wardrobe app counts for each situation:
${SCENARIOS.map((s) => `${s.label}: ${looks[s.id].size}`).join('\n')}

insights: two to four plain sentences about this wardrobe in particular, naming pieces.
missing: up to four pieces worth adding, most useful first. Do not suggest something I already own.
Each has a name (colour first, at most five words, no brand), a category and type from the list below, hex (its colour, like "#1f2840"), with (the numbers of two to four pieces of mine it goes with) and reason (one plain sentence).
${types}`;
}

export function stylePrompt(items) {
  const types = STYLED.map((c) => `${c}: ${Object.keys(TYPES[c]).join(', ')}`).join('\n');
  return `I have attached pictures of outfits I like, from my Pinterest boards. Below is what I own. Tell me what style the pictures share and how to get it from my own wardrobe.

${wardrobeLines(items)}

insights: two to four plain sentences on the style: its colours, shapes and mood, and how close my wardrobe is to it.
outfits: up to three outfits from my pieces that come closest, given by their numbers. Each needs one top and one bottom. shoes and outer are optional, 0 for none.
missing: up to four pieces that would bring me closest, most useful first. Do not suggest something I already own.
Each has a name (colour first, at most five words, no brand), a category and type from the list below, hex (its colour, like "#1f2840"), with (the numbers of two to four pieces of mine it goes with) and reason (one plain sentence).
${types}

If you cannot see any pictures, ask me to attach them and do not answer yet.`;
}

const EXAMPLE = {
  outfits: '"outfits": [{ "top": 1, "bottom": 2, "shoes": 0, "outer": 0, "reason": "..." }]',
  style: '"insights": ["..."], "outfits": [{ "top": 1, "bottom": 2, "shoes": 0, "outer": 0, "reason": "..." }], "missing": [{ "name": "...", "category": "outer", "type": "blazer", "hex": "#1f2840", "with": [1, 2], "reason": "..." }]',
  missing: '"insights": ["..."], "missing": [{ "name": "...", "category": "outer", "type": "blazer", "hex": "#1f2840", "with": [1, 2], "reason": "..." }]',
};

// Pieces are numbered by position, so a reply only makes sense for the exact
// list it was asked about. This code goes out with the question and has to
// come back with the reply.
function codeFor(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return 'r' + h.toString(36);
}

// kind is 'outfits' (ctx: occasion, temp, must), 'missing' (ctx: looks, away) or 'style'.
export function chatQuestion(kind, items, ctx) {
  const body = kind === 'outfits' ? ideasPrompt(items, ctx) : kind === 'style' ? stylePrompt(items) : missingPrompt(items, ctx);
  const code = codeFor(body);
  const text = `${body}

Reply with only one JSON code block in this shape, and keep the code as it is:
{ "code": "${code}", ${EXAMPLE[kind]} }`;
  return { code, text };
}

const line = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max).toWellFormed() : ''); // a cut emoji would break the shop link

export function pickMissing(answer, items) {
  const list = (v) => (Array.isArray(v) ? v : []);
  const missing = [];
  for (const m of list(answer?.missing)) {
    const name = line(m?.name, 60);
    if (!name || !STYLED.includes(m.category) || !Object.hasOwn(TYPES[m.category], m.type) || !/^#[0-9a-f]{6}$/i.test(m.hex)) continue;
    const { formality, warmth } = TYPES[m.category][m.type];
    const pairs = [...new Set(list(m.with).filter(Number.isInteger).map((n) => items[n - 1]?.id).filter(Boolean))].slice(0, 4);
    missing.push({
      piece: { id: `chat:${missing.length}`, name, category: m.category, type: m.type, hex: m.hex.toLowerCase(), formality, warmth },
      pairs,
      reason: line(m.reason, 240),
    });
  }
  return { insights: list(answer?.insights).map((t) => line(t, 300)).filter(Boolean).slice(0, 4), missing: missing.slice(0, 4) };
}

export const pickStyle = (answer, items) => ({ ...pickMissing(answer, items), outfits: pickIdeas(answer, items) });

// Finds the answer in a paste that may have words, braces or the question itself
// around it. The last object that starts with a code wins.
function findAnswer(text) {
  const starts = [...text.matchAll(/\{\s*"code"/g)].map((m) => m.index).reverse();
  for (const start of [...starts, text.indexOf('{')]) {
    for (let end = text.lastIndexOf('}'); start >= 0 && end > start; end = text.lastIndexOf('}', end - 1)) {
      try { return JSON.parse(text.slice(start, end + 1)); } catch { /* try a shorter piece */ }
    }
  }
  return null;
}

// Reads a pasted reply. Throws an Error
// whose message is meant for the owner.
export function readReply(kind, text, items, code, must = []) {
  const answer = findAnswer(text);
  if (!answer) {
    throw new Error('That does not look like the whole reply. Copy all of Claude\'s answer and paste it again.');
  }
  if (answer.code !== code) {
    throw new Error('That reply is for a different question. Your wardrobe, the occasion or the temperature may have changed since. Copy the question again and ask once more.');
  }
  if (kind === 'outfits') {
    const ideas = pickIdeas(answer, items, must);
    if (!ideas.length) throw new Error(`None of those outfits can be made from your pieces${must.length ? ' and the ones you are building around' : ''}. Ask Claude to try again.`);
    return ideas;
  }
  const advice = kind === 'style' ? pickStyle(answer, items) : pickMissing(answer, items);
  if (!advice.insights.length && !advice.missing.length && !advice.outfits?.length) throw new Error('There was nothing Rack could use in that reply. Ask Claude to try again.');
  return advice;
}
