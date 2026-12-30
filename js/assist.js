// Optional extras that send something to an outside service, using a key the
// owner typed into Settings. Nothing in this file runs without that key, and
// the rest of the app never depends on it.
//
// Two services:
//   Claude (Anthropic) reads a photo and fills in the details, and suggests outfits.
//   Gemini (Google) redraws a photo as a flat, pressed product picture.

import { CATEGORIES, TYPES, FORMALITY, WARMTH, OCCASIONS, firstType, typeLabel } from './catalog.js';
import { colorName, hexToLch } from './color.js';

// Prices in dollars per million tokens, from the providers' price lists.
export const CLAUDE_MODELS = {
  'claude-opus-5-6': { label: 'Opus 5.6, most careful', input: 4, output: 20, fallback: true },
  'claude-haiku-5-5': { label: 'Haiku 5.5, cheapest', input: 0.1, output: 0.5 },
};
export const DEFAULT_MODEL = 'claude-opus-5-6';
export const IMAGE_MODEL = { id: 'gemini-2.5-flash-image', perImage: 0.039 };

// Rough token counts for one request, used only for the estimate shown before
// a job starts. The real cost is worked out afterwards from what the service reports.
const TAG_TOKENS = { input: 1500, output: 500 };
const STYLE_TOKENS = (pieces, pictures) => ({ input: 900 + 30 * pieces + 200 * pictures, output: 2500 });
const ideaTokens = (pieces) => ({ input: 400 + 30 * pieces, output: 1200 });

const dollars = (tokens, model) => {
  const m = CLAUDE_MODELS[model] || CLAUDE_MODELS[DEFAULT_MODEL];
  return (tokens.input * m.input + tokens.output * m.output) / 1e6;
};

export const estimateTags = (count, model) => count * dollars(TAG_TOKENS, model);
export const estimateIdeas = (pieces, model) => dollars(ideaTokens(pieces), model);
export const estimateStyle = (pieces, pictures, model) => dollars(STYLE_TOKENS(pieces, pictures), model);
export const estimateClean = (count) => count * IMAGE_MODEL.perImage;
export const usageCost = (usage, model) =>
  dollars({ input: usage?.input_tokens || 0, output: usage?.output_tokens || 0 }, model);

export function showCost(v) {
  if (!(v > 0)) return '$0';
  if (v < 0.01) return 'under 1¢';
  if (v < 1) return `${Math.round(v * 100)}¢`;
  return `$${v.toFixed(2)}`;
}

// ---------- errors ----------

// `stop` marks a failure that will repeat for every piece (bad key, no
// connection), so a batch should give up instead of trying the rest.
function problem(message, stop = false) {
  const e = new Error(message);
  e.stop = stop;
  return e;
}

async function send(url, headers, body, service) {
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  } catch {
    throw problem(`${service} could not be reached. Check your connection. Inside a preview window outside connections are blocked, so open Rack in its own tab.`, true);
  }
  let data = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (res.ok && data) return data;
  const first = Array.isArray(data) ? data[0] : data;
  const detail = String(first?.error?.message || '').slice(0, 160);
  const error = (() => {
    if (res.status === 401 || res.status === 403) return problem(`${service} did not accept the key. Check it in Settings.${detail ? ' (' + detail + ')' : ''}`, true);
    if (res.status === 429) return problem(`${service} says the limit for this key is reached, or the account is out of credit. Try again later.`, true);
    if (res.status >= 500) return problem(`${service} is busy right now. Try again in a minute.`, true);
    return problem(`${service} refused the request.${detail ? ' (' + detail + ')' : ''}`);
  })();
  error.status = res.status;
  throw error;
}

// ---------- Claude ----------

async function askClaude(key, model, content, schema, maxTokens) {
  const headers = {
    'x-api-key': key,
    'anthropic-version': '2026-10-21',
    'anthropic-dangerous-direct-browser-access': 'true',
  };
  const body = {
    model,
    max_tokens: maxTokens,
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content }],
  };
  if (CLAUDE_MODELS[model]?.fallback) {
    headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
    body.fallbacks = 'default';
  }
  let spent = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    const data = await send('https://api.anthropic.com/v1/messages', headers, body, 'Claude');
    spent += usageCost(data.usage, model);
    if (data.stop_reason === 'refusal') throw Object.assign(problem('Claude declined this one.'), { spent });
    if (data.stop_reason === 'schema_enforcement_failed') continue; // the answer is unusable; asking again can work
    const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    try {
      return { value: JSON.parse(text), spent };
    } catch {
      if (data.stop_reason === 'max_tokens') throw Object.assign(problem('The answer was cut short.'), { spent });
    }
  }
  throw Object.assign(problem('Claude did not give a usable answer.'), { spent });
}

const ALL_TYPES = [...new Set(Object.values(TYPES).flatMap((t) => Object.keys(t)))];

export const TAG_SCHEMA = {
  type: 'object',
  properties: {
    category: { type: 'string', enum: Object.keys(CATEGORIES) },
    type: { type: 'string', enum: ALL_TYPES },
    name: { type: 'string' },
    fabric: { type: 'string' },
    pattern: { type: 'string' },
    formality: { type: 'integer', enum: [1, 2, 3, 4, 5] },
    warmth: { type: 'integer', enum: [1, 2, 3] },
  },
  required: ['category', 'type', 'name', 'fabric', 'pattern', 'formality', 'warmth'],
  additionalProperties: false,
};

export function tagPrompt() {
  const types = Object.entries(TYPES)
    .map(([cat, list]) => `${cat}: ${Object.entries(list).map(([k, v]) => `${k} (${v.label})`).join(', ')}`)
    .join('\n');
  return `This is a photo of one piece of clothing from someone's wardrobe. Describe that piece for a wardrobe catalogue.

Pick the category and the type from this list. The type has to belong to the category you pick; choose the closest one if nothing fits exactly.
${types}

name: a short label a person would use, colour first, such as "Navy oxford shirt". At most five words.
fabric: your best reading of the material, such as "cotton twill" or "wool knit". Say "unclear" if you cannot tell.
pattern: "plain", or the pattern in a word or two.
formality: ${FORMALITY.slice(1).map((f, i) => `${i + 1} ${f.toLowerCase()}`).join(', ')}.
warmth: ${WARMTH.slice(1).map((w, i) => `${i + 1} ${w.toLowerCase()}`).join(', ')}.

Describe only what you can see. Do not guess a brand.`;
}

// Turns Claude's answer into item fields, trusting none of it: anything that
// does not fit the catalogue falls back to what the item already had.
export function applyTags(item, tags) {
  const t = tags && typeof tags === 'object' ? tags : {};
  const category = CATEGORIES[t.category] ? t.category : item.category;
  const type = TYPES[category][t.type] ? t.type : category === item.category && TYPES[category][item.type] ? item.type : firstType(category);
  const def = TYPES[category][type];
  const int = (v, lo, hi, fallback) => (Number.isInteger(v) && v >= lo && v <= hi ? v : fallback);
  const word = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const fabric = word(t.fabric, 40);
  return {
    ...item,
    category,
    type,
    name: word(t.name, 60) || item.name,
    fabric: /^unclear$/i.test(fabric) ? '' : fabric,
    pattern: word(t.pattern, 30),
    formality: int(t.formality, 1, 5, def.formality),
    warmth: int(t.warmth, 1, 3, def.warmth),
    tagged: true,
  };
}

// `jpeg` is the picture as base64 JPEG. Returns { item, spent }.
export async function tagPhoto(key, model, item, jpeg) {
  const content = [
    { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpeg } },
    { type: 'text', text: tagPrompt() },
  ];
  const { value, spent } = await askClaude(key, model, content, TAG_SCHEMA, 4000);
  return { item: applyTags(item, value), spent };
}

export const IDEAS_SCHEMA = {
  type: 'object',
  properties: {
    outfits: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          top: { type: 'integer' },
          bottom: { type: 'integer' },
          shoes: { type: 'integer' },
          outer: { type: 'integer' },
          reason: { type: 'string' },
        },
        required: ['top', 'bottom', 'shoes', 'outer', 'reason'],
        additionalProperties: false,
      },
    },
  },
  required: ['outfits'],
  additionalProperties: false,
};

// Only words about each piece are sent, never the photos.
export function wardrobeLines(items) {
  return items.map((it, n) => {
    const bits = [typeLabel(it), colorName(it.hex), it.pattern && it.pattern !== 'plain' ? it.pattern : '', it.fabric, FORMALITY[it.formality]?.toLowerCase(), `${WARMTH[it.warmth]?.toLowerCase()} weight`];
    return `${n + 1}. [${it.category}] ${it.name}: ${bits.filter(Boolean).join(', ')}`;
  }).join('\n');
}

export function ideasPrompt(items, { occasion, temp, must = [], likes = [] }) {
  return `Here is a wardrobe. Put together the three best outfits from it for this occasion: ${OCCASIONS[occasion]?.label || occasion}, about ${Math.round(temp)}°C outside.

${wardrobeLines(items)}

Each outfit needs one top and one bottom, given by their numbers. shoes and outer are optional: use 0 when the outfit has none or the wardrobe has nothing suitable. Use each piece only in its own slot, and make the three outfits clearly different from each other.${must.length ? ` Every outfit has to include: ${must.map((m) => m.name).join(' and ')}.` : ''}${likes.length ? `\nColours I save most on Pinterest: ${likes.join(', ')}. Lean towards them where it works.` : ''}
reason: one plain sentence on why the outfit works, naming the colours or textures that make it.`;
}

export function pickIdeas(answer, items, must = []) {
  const at = (n, category) => {
    const it = Number.isInteger(n) ? items[n - 1] : null;
    return it && it.category === category ? it : null;
  };
  const seen = new Set();
  const out = [];
  for (const o of Array.isArray(answer?.outfits) ? answer.outfits : []) {
    const top = at(o?.top, 'top'), bottom = at(o?.bottom, 'bottom');
    if (!top || !bottom) continue;
    const ids = [at(o.outer, 'outer'), top, bottom, at(o.shoes, 'shoes')].filter(Boolean).map((i) => i.id);
    const key = ids.join(',');
    if (seen.has(key) || must.some((m) => !ids.includes(m.id))) continue;
    seen.add(key);
    out.push({ ids, reason: typeof o.reason === 'string' ? o.reason.trim().slice(0, 240) : '' });
  }
  return out.slice(0, 3);
}

export async function outfitIdeas(key, model, items, ctx) {
  const { value, spent } = await askClaude(key, model, [{ type: 'text', text: ideasPrompt(items, ctx) }], IDEAS_SCHEMA, 6000);
  return { ideas: pickIdeas(value, items, ctx.must), spent };
}

const STYLE_SCHEMA = {
  type: 'object',
  properties: {
    insights: { type: 'array', items: { type: 'string' } },
    outfits: IDEAS_SCHEMA.properties.outfits,
    missing: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          category: { type: 'string', enum: ['top', 'bottom', 'outer', 'shoes'] },
          type: { type: 'string', enum: ALL_TYPES },
          hex: { type: 'string' },
          with: { type: 'array', items: { type: 'integer' } },
          reason: { type: 'string' },
        },
        required: ['name', 'category', 'type', 'hex', 'with', 'reason'],
        additionalProperties: false,
      },
    },
  },
  required: ['insights', 'outfits', 'missing'],
  additionalProperties: false,
};

// `pictures` are { type, data } with base64 data. Returns { value, spent }.
export const askStyle = (key, model, prompt, pictures) => askClaude(key, model, [
  ...pictures.map((p) => ({ type: 'image', source: { type: 'base64', media_type: p.type, data: p.data } })),
  { type: 'text', text: prompt },
], STYLE_SCHEMA, 8000);

// ---------- clean pictures ----------

// The redrawn picture comes back on a flat background, which the normal
// cut-out then removes. A pale piece is asked for on grey so it can be told
// apart from the background.
export function cleanPrompt(hex) {
  const pale = hexToLch(hex || '#808080').l > 0.78;
  const ground = pale ? 'a plain, flat mid-grey background' : 'a plain, flat pure white background';
  return `Redraw this exact garment as a clean online-store product photo: only the garment, laid flat and pressed with no creases, seen from the front, centred and filling most of the frame, evenly lit, on ${ground} with no shadow. Do not change its colour, fabric, pattern, logos, buttons, pockets or proportions. No person, hanger, props or text.`;
}

// Finds the generated picture in the reply without depending on one exact
// layout: any object holding image data counts, and the last one wins.
export function findImage(reply) {
  let found = null;
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(visit);
    const mime = node.mime_type || node.mimeType || '';
    if (typeof node.data === 'string' && node.data.length > 200 && (node.type === 'image' || /^image\//.test(mime))) {
      found = { mime: /^image\/(png|jpeg|webp)$/.test(mime) ? mime : 'image/png', data: node.data };
    }
    Object.values(node).forEach(visit);
  };
  visit(reply);
  return found;
}

// `jpeg` is the current picture as base64 JPEG. Returns { mime, data } of the new one.
export async function cleanPicture(key, jpeg, hex) {
  const base = 'https://generativelanguage.googleapis.com/v1beta';
  const headers = { 'x-goog-api-key': key };
  const text = cleanPrompt(hex);
  let reply;
  try {
    reply = await send(`${base}/interactions`, headers, {
      model: IMAGE_MODEL.id,
      input: [{ type: 'text', text }, { type: 'image', mime_type: 'image/jpeg', data: jpeg }],
    }, 'Gemini');
  } catch (e) {
    if (e.status !== 400 && e.status !== 404) throw e;
    // Older form of the same request, for accounts where the newer one is not offered.
    reply = await send(`${base}/models/${IMAGE_MODEL.id}:generateContent`, headers, {
      contents: [{ parts: [{ text }, { inline_data: { mime_type: 'image/jpeg', data: jpeg } }] }],
    }, 'Gemini');
  }
  const image = findImage(reply);
  if (!image) throw problem('Gemini answered without a picture for this piece.');
  return image;
}
