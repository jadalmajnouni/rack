import { CATEGORIES, TYPES, OCCASIONS, FORMALITY, WARMTH, SCENARIOS, typeLabel, firstType } from './catalog.js';
import { colorName, hexToLch } from './color.js';
import { suggest, scoreOutfit, outfitIds, outfitTitle, GOOD } from './outfits.js';
import { survey, stats, versatility, findGaps, gainFrom, observations, starterKit, matchPictures } from './insights.js';
import { openStore, newId, validRecord } from './store.js';
import { createSync } from './sync.js';
import { API_URL, GOOGLE_CLIENT_ID } from './config.js';
import { compareBoard, matchBoard } from './inspo.js';
import { boardPath } from './pins.js';
import { readPhoto, readColours, toJpeg } from './photo.js';
import { CLAUDE_MODELS, DEFAULT_MODEL, IMAGE_MODEL, estimateTags, estimateIdeas, estimateStyle, estimateClean, showCost, tagPhoto, outfitIdeas, askStyle, cleanPicture } from './assist.js';
import { chatQuestion, readReply, stylePrompt, pickStyle } from './chat.js';
import { SAMPLE_ITEMS, sampleWears } from './sample.js';
import { studioPic, stepLook } from './cloth.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const plural = (n, word, many = word + 's') => `${n} ${n === 1 ? word : many}`;
const today = () => new Date().toLocaleDateString('en-CA');
const VIEWS = ['closet', 'outfits', 'insights', 'gaps'];

const CLEAN_PROMPT = 'For each photo I attach, make one separate picture. Redraw this exact garment as a clean online-store product photo: only the garment, laid flat and pressed with no creases, seen from the front, centred, evenly lit, on a fully transparent background, saved as a PNG. Do not change its colour, fabric, pattern, logos, buttons, pockets or proportions. No person, hanger, shadow, props or text.';

const state = {
  items: [],
  outfits: [],
  wears: [],
  settings: { id: 'main', occasion: 'casual', temp: 20, unit: /-US$/.test(navigator.language || '') ? 'F' : 'C' },
  must: [], // item ids the suggestions have to include
  tab: 'suggested',
  look: 0, // which look is on the Outfits page
  gap: 0, // which missing piece is on the Gaps page
  busy: [], // photos being read
  editing: null,
  keys: { id: 'keys', claude: '', gemini: '', model: DEFAULT_MODEL, spent: 0 }, // the owner's own service keys, kept in this browser only
  job: null, // a batch that is running: { label, done, total, stop }
  ideas: null, // outfits Claude suggested: { occasion, temp, list }
  advice: null, // what Claude said about the wardrobe: { insights, missing, code }
  style: null, // what Claude said about the owner's pictures: { insights, outfits, missing, code }
  inspo: { id: 'inspo', pictures: [], boards: [] }, // colours of pictures the owner likes; boards: { path, title, checked, pictures }
};

// The owner's account, if there is one. See sync.js.
const noAccount = () => ({ token: '', user: '', copy: '', rev: 0, dirty: {} });
const account = { id: 'account', ...noAccount() };
let sync = null;
let store;
let cache = null; // survey result for the current items

const pic = studioPic;
const calm = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
const byId = (id) => state.items.find((i) => i.id === id);
const isSample = () => state.items.length > 0 && state.items.every((i) => i.sample);
const money = (v) => '$' + Math.round(v).toLocaleString('en-US');
const showTemp = (c) => (state.settings.unit === 'F' ? `${Math.round((c * 9) / 5 + 32)}°F` : `${Math.round(c)}°C`);

function analysis() {
  if (!cache) {
    const result = survey(state.items);
    cache = { result, gaps: null, kits: null };
  }
  return cache;
}

// ---------- saving ----------

// The sample wardrobe never goes into an account.
const isOwn = (r) => !r.sample && !r.id.startsWith('sample-');

async function save(kind, obj) {
  if (kind !== 'settings' && isOwn(obj)) await sync?.mark(kind, obj.id);
  try { await store.put(kind, obj); } catch { toast('That could not be saved. Storage may be full.'); }
}
async function drop(kind, id) {
  if (kind !== 'settings' && isOwn({ id })) await sync?.mark(kind, id);
  try { await store.remove(kind, id); } catch { /* already gone */ }
}
async function putItem(item) {
  const i = state.items.findIndex((x) => x.id === item.id);
  if (i >= 0) state.items[i] = item; else state.items.push(item);
  cache = null;
  await save('items', item);
}
async function removeItem(id) {
  state.items = state.items.filter((i) => i.id !== id);
  state.must = state.must.filter((m) => m !== id);
  cache = null;
  await drop('items', id);
}
const saveSettings = () => save('settings', state.settings);
const saveKeys = () => save('settings', state.keys);
async function addSpent(v) {
  if (!(v > 0)) return;
  state.keys.spent = (state.keys.spent || 0) + v;
  await saveKeys();
}

async function loadSample() {
  for (const it of SAMPLE_ITEMS) await putItem({ ...it, added: Date.now() });
  state.wears = sampleWears();
  for (const w of state.wears) await save('wears', w);
  render();
}

// While signed in this empties the account too: every record is marked as deleted.
async function eraseAll() {
  const gone = ['items', 'outfits', 'wears'].flatMap((k) => state[k].filter(isOwn).map((r) => [k, r.id]));
  for (const s of ['items', 'outfits', 'wears']) { try { await store.clear(s); } catch { /* nothing to clear */ } }
  state.items = []; state.outfits = []; state.wears = []; state.must = []; state.ideas = null; state.advice = null; state.style = null;
  for (const [k, id] of gone) await sync?.mark(k, id);
  cache = null;
  render();
}

// ---------- small pieces of UI ----------

let toastTimer;
function toast(text, action, fn) {
  const t = $('toast');
  t.textContent = text;
  if (action) {
    const b = document.createElement('button');
    b.textContent = action;
    b.onclick = () => { t.hidden = true; fn(); };
    t.append(b);
  }
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 6000);
}

const tile = (item) =>
  `<span class="tile is-${esc(item.category)}${item.cut === false ? ' photo' : ''}"><img src="${esc(pic(item))}" alt="" loading="lazy"></span>`;

const ARROWS = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4M10 6l-6 6 6 6"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M14 6l6 6-6 6"/></svg>',
};

const swatch = (hex) => `<i class="dot" style="background:${esc(hex)}"></i>`;

// ---------- closet ----------

function renderCloset() {
  const el = $('view-closet');
  if (!state.items.length && !state.busy.length) {
    el.innerHTML = `
      <div class="hero">
        <div class="hero-text">
          <h1>Photograph your clothes once. Know what to wear every day.</h1>
          <p>Lay each piece flat, take a picture, and Rack cuts it out, reads its colour and files it. Then it builds outfits for the weather and the occasion, and shows you which missing piece would add the most new ones.</p>
          <div class="row">
            <button class="btn" data-do="add">Add photos</button>
            <button class="btn quiet" data-do="sample">Try the sample wardrobe</button>
          </div>
          <p class="small">${account.user ? 'Your photos are kept in this browser and in your account.' : 'Your photos stay in this browser. Nothing is uploaded.'}</p>
        </div>
        <div class="hero-art paper" aria-hidden="true">
          ${SAMPLE_ITEMS.filter((i) => ['sample-rust-sweater', 'sample-blue-oxford', 'sample-olive-jacket', 'sample-blue-jeans'].includes(i.id)).map((i) => `<span class="hang">${tile(i)}</span>`).join('')}
        </div>
      </div>`;
    return;
  }
  const groups = Object.keys(CATEGORIES).map((cat) => [cat, state.items.filter((i) => i.category === cat)]).filter(([, list]) => list.length);
  const review = state.items.filter((i) => i.review).length;
  const view = state.settings.closet === 'grid' ? 'grid' : 'rail';
  // Redrawing keeps the place on the rail and the piece that had the focus.
  const at = $('rack')?.scrollLeft || 0;
  const active = el.contains(document.activeElement) ? document.activeElement : null;
  const focus = active?.dataset.edit ? `[data-edit="${CSS.escape(active.dataset.edit)}"]` : active?.id ? '#' + active.id : '';
  const hang = (i) => `
    <button class="hang" data-edit="${esc(i.id)}"${i.away ? ' data-away' : ''}>
      ${tile(i)}
      <span class="label"><b>${esc(i.name)}</b><span>${i.review ? 'New, check the details' : i.away ? 'Not available now' : esc(typeLabel(i))}</span></span>
    </button>`;
  el.innerHTML = `
    <div class="head">
      <div>
        <h1>${plural(state.items.length, 'piece')}</h1>
        <p class="muted">${review ? `${plural(review, 'new piece')} to check. Tap one to confirm what it is.` : 'Tap a piece to change its details.'}</p>
      </div>
      <div class="row">
        <button class="btn" data-do="add">Add photos</button>
        <button class="btn quiet" data-do="blank">Add without a photo</button>
      </div>
    </div>
    <div id="drop" class="drop">Drop photos anywhere on this page</div>
    <div class="rack-bar">
      <div class="jumps" role="group" aria-label="Go to">${groups.map(([cat, list]) => `<button id="jump-${cat}" data-jump="${cat}">${CATEGORIES[cat]} <span class="count">${list.length}</span></button>`).join('')}</div>
      <div class="rack-tools">
        ${view === 'rail' ? `<button class="arrow" id="railBack" data-rail="-1" aria-label="Back along the rail">${ARROWS.back}</button><button class="arrow" id="railNext" data-rail="1" aria-label="Further along the rail">${ARROWS.next}</button>` : ''}
        <div class="which" role="group" aria-label="Closet view">
          <button id="showRail" data-closet="rail" aria-pressed="${view === 'rail'}">Rail</button>
          <button id="showGrid" data-closet="grid" aria-pressed="${view === 'grid'}">Grid</button>
        </div>
      </div>
    </div>
    <div class="closet paper as-${view}">
      <div class="rack" id="rack"${view === 'rail' ? ' tabindex="0" role="region" aria-label="Your clothes on the rail"' : ''}>
        ${state.busy.length ? `<section class="group"><h2>Reading photos</h2><div class="hangers">${state.busy.map((b) => `<span class="hang busy"><span class="tile photo"><img src="${esc(b.url)}" alt=""></span><span class="label"><b>New photo</b><span>${esc(b.status)}</span></span></span>`).join('')}</div></section>` : ''}
        ${groups.map(([cat, list]) => `<section class="group" id="cat-${cat}"><h2>${CATEGORIES[cat]} <span class="count">${list.length}</span></h2><div class="hangers">${list.map(hang).join('')}</div></section>`).join('')}
      </div>
    </div>
    <div class="closet-more">${extras()}</div>`;
  $('rack').scrollLeft = at;
  if (focus) el.querySelector(focus)?.focus({ preventScroll: true });
}

function jumpTo(cat) {
  const group = $('cat-' + cat);
  if (state.settings.closet === 'grid') return group.scrollIntoView({ behavior: calm() });
  const rack = $('rack');
  rack.scrollBy({ left: group.getBoundingClientRect().left - rack.getBoundingClientRect().left - 16, behavior: calm() });
}

// The optional extras on the Closet page: a running batch, the batch buttons
// once a key is saved, or a short explanation when there is no key.
function extras() {
  if (state.job) {
    return `<div class="job" role="status"><span><b>${esc(state.job.label)}</b> ${Math.min(state.job.done + 1, state.job.total)} of ${state.job.total}</span><button class="btn quiet" data-do="stopJob">${state.job.stop ? 'Stopping' : 'Stop'}</button></div>`;
  }
  const { claude, gemini, model } = state.keys;
  const tip = `<details class="tip">
      <summary>${gemini ? 'Clean pictures for free, by hand' : 'Want clean, store-style pictures?'}</summary>
      <div>
        <p>Rack cuts your photo out but does not redraw it, so creases stay. An image tool that edits pictures (ChatGPT or Gemini, for example) can redraw each photo as a flat, pressed product picture. Your original photos are always kept, so you can switch back.</p>
        <ol>
          <li>Copy this prompt and give it to the image tool together with your photos, a few at a time.</li>
          <li>Save the pictures it makes.</li>
          <li>Press <b>Add clean pictures</b> and pick them all. Rack matches each one to its piece and lets you check before anything changes.</li>
        </ol>
        <blockquote id="cleanPrompt">${esc(CLEAN_PROMPT)}</blockquote>
        <div class="row"><button class="btn quiet" data-do="copyPrompt">Copy prompt</button><button class="btn" data-do="cleanFiles">Add clean pictures</button></div>
        <p class="small">Check each result against the real piece. These tools can shift a colour or invent a detail.${gemini ? '' : ` Prefer one tap? With your own Google Gemini key, Rack does this itself for about ${showCost(IMAGE_MODEL.perImage)} a picture. <button class="link" data-do="settings">Open settings</button>`}</p>
      </div>
    </details>`;
  if (!state.items.some((i) => i.img && !i.sample)) return claude || gemini ? '' : tip;
  const { toTag, toClean } = pending();
  const rows = [];
  if (claude && toTag.length) rows.push(`<button class="btn quiet" data-do="tagAll">Fill in details for ${plural(toTag.length, 'piece')}, about ${showCost(estimateTags(toTag.length, model))}</button>`);
  if (gemini && toClean.length) rows.push(`<button class="btn quiet" data-do="cleanAll">Make ${plural(toClean.length, 'clean picture')}, about ${showCost(estimateClean(toClean.length))}</button>`);
  return (rows.length ? `<div class="row extras">${rows.join('')}</div>` : '') + tip;
}

// Pieces with a photo of the owner's that an extra has not handled yet.
function pending() {
  const own = state.items.filter((i) => i.img && !i.sample);
  return { toTag: own.filter((i) => !i.tagged), toClean: own.filter((i) => !i.cleaned) };
}

// ---------- outfits ----------

function outfitFromIds(ids) {
  const o = {};
  for (const id of ids) { const it = byId(id); if (it && it.category !== 'accessory') o[it.category] = it; }
  return o.top && o.bottom ? o : null;
}

function outfitCard(o, { saved } = {}) {
  const ids = outfitIds(o);
  const key = ids.join(',');
  const isSaved = state.outfits.some((s) => s.items.join(',') === key);
  const wornToday = state.wears.some((w) => w.date === today() && w.items.join(',') === key);
  return `<article class="outfit">
    <div class="outfit-pic paper">${lookPicture(o)}</div>
    <h3>${esc(saved?.name || outfitTitle(o))}</h3>
    <ul class="why"><li>Score ${Math.round(o.score)} out of 100</li>${o.notes.slice(0, 4).map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
    <div class="choices" role="group" aria-label="Build looks around">${[o.outer, o.top, o.bottom, o.shoes].filter(Boolean).map((p) => `<button data-must="${esc(p.id)}" aria-pressed="${state.must.includes(p.id)}">${esc(p.name)}</button>`).join('')}</div>
    <div class="row">
      <button class="btn quiet" data-save="${esc(key)}" aria-pressed="${isSaved}">${isSaved ? 'Saved' : 'Save'}</button>
      <button class="btn quiet" data-wear="${esc(key)}" aria-pressed="${wornToday}">${wornToday ? 'Worn today' : 'Wear today'}</button>
    </div>
  </article>`;
}

function renderOutfits() {
  const el = $('view-outfits');
  const { occasion, temp } = state.settings;
  const tops = state.items.filter((i) => i.category === 'top' && !i.away).length;
  const bottoms = state.items.filter((i) => i.category === 'bottom' && !i.away).length;
  if (!tops || !bottoms) {
    el.innerHTML = `<div class="empty"><h1>Outfits</h1><p>An outfit needs at least one top and one bottom. ${state.items.length ? 'Add the missing half in Closet.' : 'Add a few photos first, or try the sample wardrobe.'}</p><div class="row"><a class="btn" href="#closet">Open Closet</a></div></div>`;
    return;
  }
  const recent = {};
  const now = new Date(today());
  for (const w of state.wears) {
    const days = Math.round((now - new Date(w.date)) / 864e5);
    for (const id of w.items) if (recent[id] == null || days < recent[id]) recent[id] = days;
  }
  const ctx = { occasion, temp, must: state.must.map(byId).filter(Boolean) };
  let list;
  if (state.tab === 'saved') {
    list = state.outfits.map((s) => ({ s, o: outfitFromIds(s.items) })).filter((x) => x.o).map(({ s, o }) => ({ ...o, ...scoreOutfit(o, ctx), saved: s }));
  } else {
    const taste = new Set(matchBoard(liked(), state.items).flatMap((c) => c.pieces.map((p) => p.id)));
    list = suggest(state.items, ctx, { limit: 12, recent, taste });
    if (state.ideas && state.ideas.occasion === occasion && state.ideas.temp === temp) {
      const picks = state.ideas.list.map((i) => ({ i, o: outfitFromIds(i.ids) })).filter((x) => x.o && ctx.must.every((m) => x.o[m.category] === m))
        .map(({ i, o }) => { const s = scoreOutfit(o, ctx); return { ...o, ...s, pick: true, notes: [i.reason, ...s.notes].filter(Boolean) }; });
      list = [...picks, ...list];
    }
  }
  looks = list;
  // A different list starts at its first look. The same list keeps its place.
  const key = list.map((o) => outfitIds(o).join()).join('|');
  if (key !== looksKey) state.look = 0;
  looksKey = key;

  const wearable = wearables().length;
  const focus = el.contains(document.activeElement) ? document.activeElement.id : '';
  const saved = state.tab === 'saved';
  el.innerHTML = `
    <h1 class="unseen">Outfits</h1>
    <div class="look-bar">
      <details class="setting" id="lookSetting"${state.settingOpen ? ' open' : ''}>
        <summary><span>${OCCASIONS[occasion].label}, <span id="tempNow">${showTemp(temp)}</span></span></summary>
        <div class="setting-body">
          <div class="choices" role="group" aria-label="Occasion">
            ${Object.entries(OCCASIONS).map(([k, v]) => `<button id="occ-${k}" data-occasion="${k}" aria-pressed="${k === occasion}">${v.label}</button>`).join('')}
          </div>
          <label class="heat"><span>Temperature <span id="tempOut">${showTemp(temp)}</span></span>
            <input type="range" id="temp" min="-5" max="38" step="1" value="${temp}" aria-label="Temperature">
          </label>
          <div class="asks">
            <button id="unitBtn" data-do="unit">Use ${state.settings.unit === 'F' ? '°C' : '°F'}</button>
            ${saved ? '' : '<button id="askFree" data-chat="outfits">Ask Claude for free</button>'}
            ${state.keys.claude && !saved ? `<button id="askPaid" data-do="ideas"${state.asking ? ' disabled' : ''}>${state.asking ? 'Asking Claude' : `Ask Claude for ideas, about ${showCost(estimateIdeas(wearable, state.keys.model))}`}</button>` : ''}
          </div>
        </div>
      </details>
      <div class="which" role="group" aria-label="Which outfits">
        <button id="tabSuggested" data-tab="suggested" aria-pressed="${!saved}">Suggested</button>
        <button id="tabSaved" data-tab="saved" aria-pressed="${saved}">Saved${state.outfits.length ? ' ' + state.outfits.length : ''}</button>
      </div>
    </div>
    ${state.must.length ? `<p class="look-note">Built around ${state.must.map(byId).filter(Boolean).map((i) => esc(i.name)).join(' and ')} <button data-do="clearMust">Clear</button></p>` : ''}
    ${list.length ? '<div class="stage" id="stage"></div><div class="look-text" id="lookText"></div>'
      : `<p class="look-none">${saved ? 'Nothing saved yet. Press Save on a look and it stays here.' : 'Those pieces cannot be worn together. Clear one of them.'}</p>`}`;
  if (list.length) showLook();
  if (focus) $(focus)?.focus();
}

let looks = []; // what the Outfits page is leafing through
let looksKey = '';

function lookPicture(o) {
  const one = (part) => {
    const p = o[part];
    return p ? `<img class="on-${part}${p.cut === false ? ' photo' : ''}" src="${esc(studioPic(p))}" alt="${esc(p.name)}" draggable="false">` : '';
  };
  const parts = [o.outer, o.top, o.bottom, o.shoes].filter(Boolean);
  const type = o.bottom.type === 'shorts' ? ' short' : '';
  return `<div class="look${o.outer ? ' layered' : ''}${type}${parts.some((p) => p.cut === false) ? ' plates' : ''}">${['bottom', 'top', 'outer', 'shoes'].map(one).join('')}</div>`;
}

// Puts a new picture on a stage. With `fade` the old one fades out as it comes in.
function setStage(stage, html, fade) {
  const last = stage.lastElementChild;
  if (fade && last && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    for (const gone of stage.querySelectorAll('.leaving')) gone.remove();
    last.classList.add('leaving');
    last.setAttribute('aria-hidden', 'true');
    last.addEventListener('animationend', () => last.remove());
  } else stage.textContent = '';
  stage.insertAdjacentHTML('beforeend', html);
  if (fade) stage.lastElementChild.classList.add('arriving');
}

// Draws the current look. `by` moves to another one first.
function showLook(by = 0) {
  if (!$('stage')) return;
  state.look = stepLook(state.look, looks.length, by);
  const o = looks[state.look];
  setStage($('stage'), lookPicture(o), by);

  const parts = [o.outer, o.top, o.bottom, o.shoes].filter(Boolean);
  const key = outfitIds(o).join(',');
  const isSaved = state.outfits.some((s) => s.items.join(',') === key);
  const worn = state.wears.some((w) => w.date === today() && w.items.join(',') === key);
  const names = parts.map((p, n) => (n ? p.name[0].toLowerCase() + p.name.slice(1) : p.name)).join(', ');
  const focus = $('lookText').contains(document.activeElement) ? document.activeElement.id : '';
  $('lookText').className = 'look-text' + (o.pick ? ' picks' : '');
  $('lookText').innerHTML = `
    <div class="look-name">
      <h2 tabindex="-1">Look ${String(state.look + 1).padStart(2, '0')}</h2>
      <p>${esc(names)}</p>
      ${o.pick ? '<p>Claude\'s pick <button data-do="clearIdeas">Hide Claude\'s picks</button></p>' : ''}
    </div>
    <div class="look-acts">
      <button id="lookBack" data-look="-1" aria-label="Previous look">${ARROWS.back}</button>
      <button id="lookNext" data-look="1" aria-label="Next look">${ARROWS.next}</button>
      <button id="lookSave" data-save="${esc(key)}" aria-pressed="${isSaved}">${isSaved ? 'Saved' : 'Save'}</button>
      <button id="lookWear" class="main" data-wear="${esc(key)}" aria-pressed="${worn}">${worn ? 'Worn today' : 'Wear today'}</button>
    </div>
    <details class="look-more" id="lookMore"${state.moreOpen ? ' open' : ''}>
      <summary>Details</summary>
      <div class="more-body">
        <p>Score ${Math.round(o.score)} out of 100</p>
        <ul class="why">${o.notes.slice(0, 5).map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
        <p>Build looks around</p>
        <div class="choices">${parts.map((p) => `<button id="must-${esc(p.id)}" data-must="${esc(p.id)}" aria-pressed="${state.must.includes(p.id)}">${esc(p.name)}</button>`).join('')}</div>
      </div>
    </details>`;
  if (focus) $(focus)?.focus();
}

// Leafing by keyboard and by swipe, through looks or through missing pieces.
// The arrow buttons do the same job.
function leaf(by) {
  if (!$('view-outfits').hidden && looks.length > 1) showLook(by);
  else if (!$('view-gaps').hidden && missing.length > 1) showGap(by);
  else return false;
  return true;
}
document.addEventListener('keydown', (e) => {
  const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!by || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (document.querySelector('dialog[open]') || e.target.closest?.('input, select, textarea')) return;
  if (leaf(by)) e.preventDefault();
});
let swipe = null;
document.addEventListener('pointerdown', (e) => { swipe = e.isPrimary && e.target.closest?.('.stage') ? { x: e.clientX, y: e.clientY } : null; });
document.addEventListener('pointercancel', () => { swipe = null; });
document.addEventListener('pointerup', (e) => {
  if (!swipe) return;
  const x = e.clientX - swipe.x;
  const y = e.clientY - swipe.y;
  swipe = null;
  if (Math.abs(x) > 40 && Math.abs(x) > Math.abs(y) * 1.5) leaf(x < 0 ? 1 : -1);
});
document.addEventListener('toggle', (e) => {
  if (e.target.id === 'lookMore') state.moreOpen = e.target.open;
  if (e.target.id === 'lookSetting') state.settingOpen = e.target.open;
}, true);

// ---------- insights ----------

function bar(label, value, max) {
  const pct = max ? Math.max(value ? 3 : 0, Math.round((value / max) * 100)) : 0;
  return `<div class="bar-row${value && value === max ? ' top' : ''}"><span>${esc(label)}</span><span class="track"><i style="width:${pct}%"></i></span><b>${value}</b></div>`;
}

function pieceRow(item, note) {
  return `<li><button class="piece-row" data-edit="${esc(item.id)}">${tile(item)}<span><b>${esc(item.name)}</b><span class="muted">${esc(note)}</span></span></button></li>`;
}

// ---------- styles the owner likes ----------

const liked = () => [...state.inspo.pictures, ...state.inspo.boards.flatMap((b) => b.pictures)];
const likedNames = () => matchBoard(liked(), []).slice(0, 5).map((c) => c.name.toLowerCase());

async function pinService(path) {
  let res;
  try { res = await fetch(API_URL + path); } catch { throw new Error('Pinterest could not be reached. Check your connection.'); }
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Pinterest could not be read.');
  return res;
}
const pinPicture = async (path) => (await pinService(`/pin?path=${encodeURIComponent(path)}`)).blob();

// Runs `work` over a list a few at a time and drops what fails.
async function someAtOnce(list, work) {
  const out = [];
  for (let i = 0; i < list.length; i += 5) out.push(...await Promise.all(list.slice(i, i + 5).map((x) => work(x).catch(() => null))));
  return out.filter(Boolean);
}

// The colours of a board's newest pins. The pictures themselves are not kept.
async function readBoard(link) {
  const { board, title, pins } = await (await pinService(`/pins?board=${encodeURIComponent(link)}`)).json();
  const pictures = (await someAtOnce(pins, async (p) => readColours(await pinPicture(p)))).filter((c) => c.length);
  if (!pictures.length) throw new Error('That board has no pictures Rack can read.');
  return { path: board, title, pictures, checked: Date.now() };
}

async function addBoard(link) {
  if (state.boardBusy) return;
  if (!boardPath(link)) return toast('Paste the link of a Pinterest board or profile, such as pinterest.com/name/board.');
  state.boardBusy = true;
  renderInsights();
  try {
    const b = await readBoard(link);
    state.inspo.boards = [...state.inspo.boards.filter((x) => x.path !== b.path), b].slice(-5);
    await save('settings', state.inspo);
    toast(`${b.title}: ${plural(b.pictures.length, 'pin')} read.`);
  } catch (e) { toast(e.message); }
  state.boardBusy = false;
  renderOutfits();
  renderInsights();
}

// Looks for new pins when Rack opens, at most every six hours. If that fails,
// the colours from last time stay.
async function refreshBoards() {
  if (!API_URL) return;
  for (const old of state.inspo.boards.filter((b) => Date.now() - b.checked > 6 * 36e5)) {
    try {
      const b = await readBoard(`pinterest.com/${old.path}`);
      if (!state.inspo.boards.includes(old)) continue; // removed meanwhile
      state.inspo.boards = state.inspo.boards.map((x) => (x === old ? b : x));
      await save('settings', state.inspo);
      showStyle();
    } catch { /* next time */ }
  }
}
function showStyle() {
  renderOutfits();
  if (document.activeElement?.id !== 'boardLink') renderInsights();
}

const PINS_ASKED = 12;
const base64 = async (blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
};

// With the owner's own key, Claude looks at the newest pins without any copying.
async function askAboutStyle() {
  if (state.asking) return;
  state.asking = true;
  renderInsights();
  try {
    const items = wearables();
    const { code } = question('style');
    const each = Math.ceil(PINS_ASKED / state.inspo.boards.length);
    const lists = await someAtOnce(state.inspo.boards, async (b) => (await (await pinService(`/pins?board=${encodeURIComponent(`pinterest.com/${b.path}`)}`)).json()).pins.slice(0, each));
    const pictures = await someAtOnce(lists.flat().slice(0, PINS_ASKED), async (p) => { const blob = await pinPicture(p); return { type: blob.type, data: await base64(blob) }; });
    if (!pictures.length) throw new Error('No pins could be read just now. Try again later.');
    const { value, spent } = await askStyle(state.keys.claude, state.keys.model, stylePrompt(items), pictures);
    await addSpent(spent);
    state.style = { ...pickStyle(value, items), code };
    toast(`Claude looked at ${plural(pictures.length, 'pin')}, about ${showCost(spent)}.`);
  } catch (e) {
    await addSpent(e.spent || 0);
    toast(e.message || 'Something went wrong.');
  }
  state.asking = false;
  render();
}

// Pictures the owner likes, compared with what they own.
function boardCard(result) {
  const pictures = liked();
  const { boards } = state.inspo;
  const link = !API_URL ? '' : `<form id="boardForm" class="board-form"><label for="boardLink">Link to a public Pinterest board or profile</label>
    <div class="row"><input id="boardLink" inputmode="url" autocomplete="off" spellcheck="false" placeholder="pinterest.com/you/outfits"><button class="btn"${state.boardBusy ? ' disabled' : ''}>${state.boardBusy ? 'Reading pins' : 'Add board'}</button></div></form>
    ${boards.length ? `<ul class="rows">${boards.map((b) => `<li class="row"><b>${esc(b.title)}</b> <span class="muted">${plural(b.pictures.length, 'newest pin')}</span> <button class="link" data-board="${esc(b.path)}" aria-label="Remove ${esc(b.title)}">Remove</button></li>`).join('')}</ul>` : ''}`;
  const add = `<button class="btn quiet" data-do="inspoFiles">Add screenshots</button>`;
  if (!pictures.length) {
    return `<section class="card wide"><h2>Styles you like</h2>
      <p class="muted">Rack learns your colours from pictures you like, compares them with your wardrobe and ranks outfits towards them.</p>
      ${link}
      <div class="row">${add}</div>
      <p class="small">Boards are checked for new pins when you open Rack. For a secret board, use screenshots. Rack keeps only the colours, never the pictures.</p></section>`;
  }
  const b = compareBoard(pictures, state.items, result);
  return `<section class="card wide"><h2>Styles you like</h2>
    ${link}
    <div class="palette">${b.colours.map((c) => `<i style="flex:${c.share * 100};background:${esc(c.hex)}" title="${esc(c.name)}"></i>`).join('')}</div>
    <ul class="legend">${b.colours.map((c) => `<li>${swatch(c.hex)}${esc(c.name)} <span class="muted">${c.pieces.length ? plural(c.pieces.length, 'piece') : 'none yet'}</span></li>`).join('')}</ul>
    <p>From ${plural(pictures.length, 'picture')}: ${Math.round(b.neutral * 100)}% neutral, and you own something in colours that make up ${Math.round(b.covered * 100)}% of the palette.</p>
    ${b.owned.length ? `<h3>Yours that fit</h3><ul class="choices">${b.owned.slice(0, 8).map((i) => `<li><button data-edit="${esc(i.id)}">${swatch(i.hex)}${esc(i.name)}</button></li>`).join('')}</ul>` : ''}
    ${b.missing.length ? `<h3>Colours you do not have</h3><ul class="why">${b.missing.map((m) => `<li>${esc(m.piece.name)}: ${m.gain ? `would add ${plural(m.gain, 'look')}` : 'adds no looks yet, by Rack\'s count'}. <a class="link" href="${esc(shop(m.piece.name))}" target="_blank" rel="noopener">Search for one</a></li>`).join('')}</ul>` : ''}
    <div class="row">${add}${canAsk() ? '<button class="btn quiet" data-chat="style">Ask Claude about this style for free</button>' : ''}${canAsk() && state.keys.claude && boards.length ? `<button class="btn quiet" data-do="askStyle"${state.asking ? ' disabled' : ''}>${state.asking ? 'Claude is looking' : `Let Claude look at my pins, about ${showCost(estimateStyle(wearables().length, PINS_ASKED, state.keys.model))}`}</button>` : ''}<button class="link" data-do="inspoClear">Clear</button></div>
    <p class="small">Rack reads every colour in a picture, walls and skin included, so close pictures of clothes work best. Claude looks at the clothes themselves.</p></section>`;
}

function styleBlock(result) {
  if (!state.style) return '';
  const { insights, outfits, missing, code } = state.style;
  const { occasion, temp } = state.settings;
  const looks = outfits.map((i) => ({ i, o: outfitFromIds(i.ids) })).filter((x) => x.o);
  return `<div class="picks"><div class="row"><h2 tabindex="-1">Claude on your style</h2><button class="link" data-do="clearStyle">Hide</button></div>
    ${staleNote('style', code)}
    ${insights.length ? `<ul class="notes">${insights.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    ${looks.length ? `<div class="outfits">${looks.map(({ i, o }) => { const s = scoreOutfit(o, { occasion, temp }); return outfitCard({ ...o, ...s, notes: [i.reason, ...s.notes].filter(Boolean) }); }).join('')}</div>` : ''}
    ${missingCards(missing, result)}</div>`;
}

async function addInspo(fileList) {
  const files = [...fileList].filter((f) => /^image\//.test(f.type));
  let added = 0;
  for (const f of files) {
    try {
      const colours = await readColours(f);
      if (colours.length) { state.inspo.pictures.push(colours); added++; }
    } catch { /* counted below */ }
  }
  if (!added) return toast('None of those files could be read as pictures.');
  state.inspo.pictures = state.inspo.pictures.slice(-60);
  await save('settings', state.inspo);
  renderOutfits();
  renderInsights();
  toast(`${plural(added, 'picture')} read.`);
}
async function clearInspo() {
  state.inspo.pictures = [];
  state.inspo.boards = [];
  state.style = null;
  await save('settings', state.inspo);
}

function renderInsights() {
  const el = $('view-insights');
  if (state.items.length < 3) {
    el.innerHTML = `<div class="empty"><h1>Insights</h1><p>Add at least three pieces and this page shows your colours, your most useful pieces and what you actually wear.</p><div class="row"><a class="btn" href="#closet">Open Closet</a></div></div>`;
    return;
  }
  const { result } = analysis();
  const st = stats(state.items, state.wears);
  const vers = versatility(state.items, result);
  const value = state.items.reduce((n, i) => n + (+i.price || 0), 0);
  const maxLooks = Math.max(1, ...SCENARIOS.map((s) => result.looks[s.id].size));
  const paletteTotal = st.palette.reduce((n, p) => n + p.count, 0);
  const mid = (hexes) => [...hexes].sort((a, b) => hexToLch(a).l - hexToLch(b).l)[hexes.length >> 1];

  const wornList = state.items.map((i) => ({ i, n: st.worn[i.id] || 0 })).filter((x) => x.i.category !== 'accessory');
  const most = [...wornList].sort((a, b) => b.n - a.n).filter((x) => x.n).slice(0, 4);
  const never = wornList.filter((x) => !x.n);
  const cpw = wornList.filter((x) => x.n && +x.i.price > 0).map((x) => ({ ...x, c: x.i.price / x.n })).sort((a, b) => a.c - b.c);
  const useful = vers.slice(0, 4);
  const stuck = vers.filter((v) => v.looks <= Math.max(2, vers[0]?.looks * 0.12)).slice(-4).reverse();

  el.innerHTML = `
    <div class="head"><div><h1>What your wardrobe can do</h1><p class="muted">A look is a top and bottom pair that scores ${GOOD} or more in a situation, with the shoes and layer that suit it best.</p></div></div>
    <div class="stats">
      <div><b>${state.items.length}</b><span>pieces</span></div>
      <div><b>${result.total}</b><span>good looks</span></div>
      <div><b>${Math.round(st.neutralShare * 100)}%</b><span>neutral colours</span></div>
      ${value ? `<div><b>${money(value)}</b><span>total paid</span></div>` : ''}
    </div>
    ${styleBlock(result)}
    <div class="cards">
      ${boardCard(result)}
      <section class="card wide">
        <h2>Your colours</h2>
        <div class="palette">${st.palette.map((p) => `<i style="flex:${p.count};background:${esc(mid(p.hexes))}" title="${esc(p.name)}: ${p.count}"></i>`).join('')}</div>
        <ul class="legend">${st.palette.map((p) => `<li>${swatch(mid(p.hexes))}${esc(p.name)} <span class="muted">${Math.round((p.count / paletteTotal) * 100)}%</span></li>`).join('')}</ul>
      </section>
      <section class="card main">
        <h2>Looks by situation</h2>
        ${SCENARIOS.map((s) => bar(s.label[0].toUpperCase() + s.label.slice(1), result.looks[s.id].size, maxLooks)).join('')}
      </section>
      <section class="card side">
        <h2>How dressy it is</h2>
        <ul class="tally">${[1, 2, 3, 4, 5].map((f) => `<li${st.formality[f] ? '' : ' class="none"'}><span>${esc(FORMALITY[f])}</span><span>${plural(st.formality[f] || 0, 'piece')}</span></li>`).join('')}</ul>
      </section>
      <section class="card">
        <h2>Doing the most work</h2>
        <ul class="rows">${useful.map((v) => pieceRow(v.item, `In ${plural(v.looks, 'look')}`)).join('')}</ul>
      </section>
      <section class="card">
        <h2>Hard to pair</h2>
        ${stuck.length ? `<ul class="rows">${stuck.map((v) => pieceRow(v.item, v.looks ? `Only ${plural(v.looks, 'look')}` : 'No good look yet')).join('')}</ul>` : '<p class="muted">Every piece pulls its weight.</p>'}
      </section>
      <section class="card">
        <h2>Worn most</h2>
        ${most.length ? `<ul class="rows">${most.map((x) => pieceRow(x.i, `${plural(x.n, 'time')}${+x.i.price ? `, ${money(x.i.price / x.n)} per wear` : ''}`)).join('')}</ul>` : '<p class="muted">Press "Wore this today" on an outfit and a record builds up here.</p>'}
      </section>
      <section class="card">
        <h2>Not worn yet</h2>
        ${state.wears.length ? (never.length ? `<ul class="rows">${never.slice(0, 4).map((x) => pieceRow(x.i, +x.i.price ? `${money(x.i.price)} waiting` : 'Since you started logging')).join('')}</ul>${never.length > 4 ? `<p class="muted">And ${never.length - 4} more.</p>` : ''}` : '<p class="muted">You have worn everything at least once.</p>') : '<p class="muted">Nothing logged yet.</p>'}
      </section>
      ${cpw.length >= 2 ? `<section class="card wide"><h2>Cost per wear</h2><p class="muted">Best value: <b>${esc(cpw[0].i.name)}</b> at ${money(cpw[0].c)} a wear. Most expensive so far: <b>${esc(cpw.at(-1).i.name)}</b> at ${money(cpw.at(-1).c)} a wear.</p></section>` : ''}
    </div>`;
}

// ---------- gaps ----------

const shop = (name) => `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(name.toLowerCase())}`;
const canAsk = () => ['top', 'bottom'].every((c) => wearables().some((i) => i.category === c));
const staleNote = (kind, code) => (code === question(kind).code ? '' : '<p class="muted">Your wardrobe has changed since Claude said this. Ask again for a fresh view.</p>');

// Pieces Claude suggested. The gain is Rack's own count, not Claude's.
function missingCards(pieces, result) {
  const wearable = wearables();
  return !pieces.length ? '' : `<ul class="gaps">${pieces.map(({ piece, pairs, reason }) => {
    const { gain } = gainFrom(piece, wearable, result);
    const goes = pairs.map(byId).filter(Boolean).map((i) => i.name);
    return `<li class="gap">${tile(piece)}<div>
        <h3>${esc(piece.name)}</h3>
        <p>${gain ? `Adds ${plural(gain, 'new look')}` : 'No new looks by Rack\'s count'}</p>
        <p class="muted">${esc(reason)}${goes.length ? ` Goes with ${esc(goes.join(', '))}.` : ''}</p>
        <a class="link" href="${esc(shop(piece.name))}" target="_blank" rel="noopener">Search for one</a>
      </div></li>`;
  }).join('')}</ul>`;
}

let missing = []; // what the Gaps page is leafing through
let missingKey = '';

// Everything worth buying, one entry each: Claude's ideas first, then the pieces
// that add the most looks, then what a whole situation still needs.
function missingList(a) {
  const wearable = wearables();
  const list = (state.advice?.missing || []).map(({ piece, pairs, reason }) => {
    const goes = pairs.map(byId).filter(Boolean).map((i) => i.name);
    return { piece, gain: gainFrom(piece, wearable, a.result).gain, pick: true, notes: [reason, goes.length && `Goes with ${goes.join(', ')}.`] };
  });
  for (const g of a.gaps) list.push({ piece: g.staple, gain: g.gain, notes: [g.where.slice(0, 3).map((w) => `${w.added} for ${w.scenario.label}`).join(', ')] });
  for (const k of a.kits) {
    for (const piece of k.kit) {
      const rest = k.kit.filter((p) => p !== piece).map((p) => p.name);
      list.push({ piece, gain: 0, title: `For ${k.scenario.label}`, notes: [`Nothing you own works for this yet. ${rest.length ? `Together with ${rest.join(' and ')}, this ${k.reaches ? 'gets you there' : 'gets you closest'}.` : `This ${k.reaches ? 'gets you there' : 'gets you closest'}.`}`] });
    }
  }
  return list;
}

function renderGaps() {
  const el = $('view-gaps');
  const tops = state.items.filter((i) => i.category === 'top').length;
  const bottoms = state.items.filter((i) => i.category === 'bottom').length;
  if (!tops || !bottoms) {
    missing = [];
    el.innerHTML = `<div class="empty"><h1>The missing piece</h1><p>Once you have at least one top and one bottom, this page works out which missing piece would add the most outfits.</p><div class="row"><a class="btn" href="#closet">Open Closet</a></div></div>`;
    return;
  }
  const a = analysis();
  a.gaps ??= findGaps(state.items, a.result);
  a.kits ??= SCENARIOS.filter((s) => a.result.looks[s.id].size === 0).map((s) => starterKit(state.items, s)).filter((k) => k.kit.length);
  missing = missingList(a);
  const key = missing.map((m) => m.piece.name + m.gain).join('|');
  if (key !== missingKey) state.gap = 0;
  missingKey = key;
  const notes = observations(state.items, a.result);
  const { advice } = state;

  el.innerHTML = `
    <div class="look-bar">
      <h1>The missing piece</h1>
      ${canAsk() ? '<button data-chat="missing">Ask Claude for free</button>' : ''}
    </div>
    ${missing.length ? '<div class="look-stand"><div class="stage" id="gapStage"></div><div class="look-text" id="gapText"></div></div>' : '<p class="look-none">No single common piece would add a good look right now. Your basics are covered.</p>'}
    <div class="asides">
      ${advice ? `<section${advice.missing.length ? '' : ' class="picks"'}><h2 tabindex="-1">Claude's view</h2>${staleNote('missing', advice.code)}${advice.insights.length ? `<ul class="notes">${advice.insights.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}<button class="btn quiet" data-do="clearAdvice">Hide Claude's view</button></section>` : ''}
      <section><h2>Your wardrobe now</h2><ul class="notes">${notes.map((n) => `<li>${esc(n.text)}</li>`).join('')}<li>You have ${plural(a.result.total, 'good look')}. Each piece here was tested by adding it and counting the new ones.</li></ul></section>
    </div>`;
  if (missing.length) showGap();
}

function showGap(by = 0) {
  state.gap = stepLook(state.gap, missing.length, by);
  const { piece, gain, title, notes, pick } = missing[state.gap];
  setStage($('gapStage'), `<div class="look solo"><img class="is-${esc(piece.category)}${piece.type === 'shorts' ? ' short' : ''}" src="${esc(pic(piece))}" alt="${esc(piece.name)}" draggable="false"></div>`, by);
  const text = $('gapText');
  const focus = text.contains(document.activeElement) ? document.activeElement.id : '';
  text.className = 'look-text' + (pick ? ' picks' : '');
  text.innerHTML = `
    <div class="look-name">
      <h2 tabindex="-1">${esc(title || (gain ? plural(gain, 'new look') : 'No new looks'))}</h2>
      <p class="piece-name">${esc(piece.name)}</p>
      ${pick ? `<p>Claude's idea${gain ? ', counted by Rack' : '. By Rack\'s count it adds none yet'}</p>` : ''}
      ${notes.filter(Boolean).map((n) => `<p>${esc(n)}</p>`).join('')}
    </div>
    <div class="look-acts">
      <button id="gapBack" data-gap="-1" aria-label="Previous piece"${missing.length > 1 ? '' : ' disabled'}>${ARROWS.back}</button>
      <button id="gapNext" data-gap="1" aria-label="Next piece"${missing.length > 1 ? '' : ' disabled'}>${ARROWS.next}</button>
      <a class="main" id="gapShop" href="${esc(shop(piece.name))}" target="_blank" rel="noopener">Search for one</a>
    </div>`;
  if (focus) $(focus)?.focus();
}

// ---------- editor ----------

function fillSelect(sel, pairs, value) {
  sel.innerHTML = pairs.map(([v, label]) => `<option value="${esc(v)}">${esc(label)}</option>`).join('');
  sel.value = value;
}

function openEditor(item) {
  state.editing = item;
  $('editorTitle').textContent = byId(item.id) ? 'Edit piece' : 'Add a piece';
  $('f-name').value = item.name || '';
  fillSelect($('f-category'), Object.entries(CATEGORIES), item.category);
  fillSelect($('f-type'), Object.entries(TYPES[item.category]).map(([k, v]) => [k, v.label]), item.type);
  fillSelect($('f-formality'), [1, 2, 3, 4, 5].map((n) => [n, FORMALITY[n]]), item.formality);
  fillSelect($('f-warmth'), [1, 2, 3].map((n) => [n, WARMTH[n]]), item.warmth);
  $('f-hex').value = item.hex;
  $('f-price').value = item.price ?? '';
  $('f-fabric').value = item.fabric || '';
  $('f-away').checked = !!item.away;
  $('editorDelete').hidden = !byId(item.id);
  $('picReplace').textContent = item.img ? 'Replace picture' : 'Add a picture';
  $('picRevert').hidden = !item.original;
  $('picClean').hidden = !(state.keys.gemini && item.img);
  $('picClean').textContent = `${item.cleaned ? 'Redo clean picture' : 'Clean picture'}, about ${showCost(IMAGE_MODEL.perImage)}`;
  $('picTag').hidden = !(state.keys.claude && item.img);
  $('picTag').textContent = `Fill in with Claude, about ${showCost(estimateTags(1, state.keys.model))}`;
  $('picClean').disabled = $('picTag').disabled = false;
  $('editorMsg').hidden = true;
  $('f-swatches').innerHTML = (item.colours || []).length > 1
    ? `<span class="muted">Found in the photo:</span>${item.colours.map((c) => `<button type="button" class="dot big" style="background:${esc(c.hex)}" data-hex="${esc(c.hex)}" aria-label="Use ${esc(colorName(c.hex))}"></button>`).join('')}`
    : '';
  previewEditor();
  $('editor').showModal();
}

function previewEditor() {
  const it = { ...state.editing, category: $('f-category').value, type: $('f-type').value, hex: $('f-hex').value };
  $('editorPic').innerHTML = `<img src="${esc(pic(it))}" alt="">`;
  $('editorPic').classList.toggle('photo', it.cut === false);
  $('f-hexname').textContent = colorName(it.hex);
}

// Swap in a cleaner picture of the same piece. The first photo is kept as
// `original`, and details the owner already confirmed are left alone.
async function replacePicture(file) {
  const it = state.editing;
  if (!it) return;
  try {
    const next = await readPhoto(file);
    state.editing = { ...it, img: next.img, cut: next.cut, shape: next.shape, original: it.original || (it.img ? { img: it.img, cut: it.cut } : undefined) };
    $('picRevert').hidden = !state.editing.original;
    $('picReplace').textContent = 'Replace picture';
    previewEditor();
  } catch (e) {
    toast(e.message || 'That picture could not be read.');
  }
}

function revertPicture() {
  const it = state.editing;
  if (!it?.original) return;
  state.editing = { ...it, img: it.original.img, cut: it.original.cut, original: undefined, cleaned: false };
  $('picRevert').hidden = true;
  previewEditor();
}

async function saveEditor() {
  const old = state.editing;
  const category = $('f-category').value;
  const price = parseFloat($('f-price').value);
  const item = {
    ...old,
    name: $('f-name').value.trim() || 'Piece',
    category,
    type: TYPES[category][$('f-type').value] ? $('f-type').value : firstType(category),
    hex: $('f-hex').value,
    formality: +$('f-formality').value,
    warmth: +$('f-warmth').value,
    price: Number.isFinite(price) && price > 0 ? price : undefined,
    fabric: $('f-fabric').value.trim(),
    away: $('f-away').checked,
    review: false,
    sample: old.sample && byId(old.id) ? old.sample : false,
    added: old.added || Date.now(),
  };
  await putItem(item);
  render();
}

// ---------- extras that use the owner's keys ----------

// The redrawn picture goes through the same cut-out as a photo. The first
// photo stays in `original`, so "Back to my original photo" still works.
async function cleaned(item) {
  const source = item.original?.img || item.img;
  const image = await cleanPicture(state.keys.gemini, await toJpeg(source), item.hex);
  try {
    const bytes = Uint8Array.from(atob(image.data), (c) => c.charCodeAt(0));
    const next = await readPhoto(new Blob([bytes], { type: image.mime }));
    return { ...item, img: next.img, cut: next.cut, original: item.original || { img: item.img, cut: item.cut }, cleaned: true };
  } catch {
    throw Object.assign(new Error('The new picture could not be read.'), { spent: IMAGE_MODEL.perImage });
  }
}

const tagStep = async (item) => {
  const { item: next, spent } = await tagPhoto(state.keys.claude, state.keys.model, item, await toJpeg(item.img));
  await putItem(next);
  return spent;
};
const cleanStep = async (item) => {
  await putItem(await cleaned(item));
  return IMAGE_MODEL.perImage;
};

function confirmJob({ title, text, note, go }) {
  $('confirmTitle').textContent = title;
  $('confirmText').textContent = text;
  $('confirmNote').textContent = note;
  $('confirmGo').textContent = go;
  return new Promise((resolve) => {
    const d = $('confirm');
    $('confirmGo').onclick = () => { d.returnValue = 'go'; d.close(); };
    $('confirmCancel').onclick = () => d.close();
    d.returnValue = '';
    d.addEventListener('close', () => resolve(d.returnValue === 'go'), { once: true });
    d.showModal();
  });
}

// Runs one step per piece, one at a time, so it can be stopped and so a bad
// key fails once instead of once per piece.
async function runJob(label, list, step, doneWord) {
  if (state.job) return;
  state.job = { label, done: 0, total: list.length, stop: false };
  let ok = 0, spent = 0, error = '';
  renderCloset();
  for (const it of list) {
    if (state.job.stop) break;
    const current = byId(it.id);
    if (current) {
      try { spent += await step(current); ok++; } catch (e) {
        spent += e.spent || 0;
        error ||= e.message || 'Something went wrong.';
        if (e.stop) break;
      }
    }
    state.job.done++;
    renderCloset();
  }
  state.job = null;
  await addSpent(spent);
  render();
  const result = ok ? `${plural(ok, 'piece')} ${doneWord}, about ${showCost(spent)}.` : '';
  toast([result, error].filter(Boolean).join(' ') || 'Stopped.');
}

async function tagAll() {
  const { toTag } = pending();
  if (!toTag.length || !state.keys.claude) return;
  const yes = await confirmJob({
    title: `Fill in details for ${plural(toTag.length, 'piece')}?`,
    text: `Claude looks at each photo and fills in the name, type, fabric, how dressy and how warm. Estimated cost: about ${showCost(estimateTags(toTag.length, state.keys.model))} in total, charged to your Claude key.`,
    note: 'Each photo is sent to Anthropic. You can still change every detail afterwards.',
    go: 'Fill in details',
  });
  if (yes) runJob('Reading photo', toTag, tagStep, 'filled in');
}

async function cleanAll() {
  const { toClean } = pending();
  if (!toClean.length || !state.keys.gemini) return;
  const yes = await confirmJob({
    title: `Make ${plural(toClean.length, 'clean picture')}?`,
    text: `Each photo is redrawn as a flat, pressed product picture. Cost: ${showCost(IMAGE_MODEL.perImage)} a picture, about ${showCost(estimateClean(toClean.length))} in total, charged to your Gemini key.`,
    note: 'Each photo is sent to Google. A redrawn picture can shift a colour or invent a detail, so check it against the real piece. Your original photo is kept and you can switch back from the piece.',
    go: 'Make clean pictures',
  });
  if (yes) runJob('Redrawing picture', toClean, cleanStep, 'redrawn');
}

const wearables = () => state.items.filter((i) => !i.away && i.category !== 'accessory');
// A piece the owner is building around counts even if it is marked away.
const ideaItems = () => state.items.filter((i) => i.category !== 'accessory' && (!i.away || state.must.includes(i.id)));

// ---------- asking Claude by hand, for free ----------

let chat = null; // the question on screen: { kind, items, ctx, code, text }

function question(kind) {
  const { occasion, temp } = state.settings;
  const outfits = kind === 'outfits';
  const items = outfits ? ideaItems() : wearables();
  const ctx = outfits
    ? { occasion, temp, must: state.must.map(byId).filter(Boolean), likes: likedNames() }
    : { looks: analysis().result.looks, away: state.items.filter((i) => i.away) };
  return { kind, items, ctx, ...chatQuestion(kind, items, ctx) };
}

function openChat(kind) {
  chat = question(kind);
  $('chatTitle').textContent = { outfits: 'Outfit ideas from Claude', missing: 'What Claude thinks is missing', style: 'Your style, read by Claude' }[kind];
  $('chatPics').hidden = kind !== 'style';
  $('chatText').value = chat.text;
  $('chatReply').value = '';
  $('chatMsg').textContent = '';
  $('chat').showModal();
}

function useReply() {
  try {
    const got = readReply(chat.kind, $('chatReply').value, chat.items, chat.code, chat.ctx.must);
    if (chat.kind === 'outfits') state.ideas = { occasion: chat.ctx.occasion, temp: chat.ctx.temp, list: got };
    else state[chat.kind === 'style' ? 'style' : 'advice'] = { ...got, code: chat.code };
  } catch (e) {
    $('chatMsg').textContent = e.message;
    return;
  }
  $('chat').close();
  render();
  document.querySelector(`#view-${{ outfits: 'outfits', missing: 'gaps', style: 'insights' }[chat.kind]} .picks h2`)?.focus();
}

async function askIdeas() {
  if (state.asking || !state.keys.claude) return;
  const { occasion, temp } = state.settings;
  const items = ideaItems();
  const must = state.must.map(byId).filter(Boolean);
  state.asking = true;
  renderOutfits();
  try {
    const { ideas, spent } = await outfitIdeas(state.keys.claude, state.keys.model, items, { occasion, temp, must, likes: likedNames() });
    await addSpent(spent);
    state.ideas = { occasion, temp, list: ideas };
    toast(ideas.length ? `Claude picked ${plural(ideas.length, 'outfit')}, about ${showCost(spent)}.` : 'Claude did not find an outfit that fits the pieces.');
  } catch (e) {
    await addSpent(e.spent || 0);
    toast(e.message || 'Something went wrong.');
  }
  state.asking = false;
  renderOutfits();
}

// One piece, from the editor. The price is on the button, so there is no
// second question. Nothing is saved until the owner presses Save.
async function editorExtra(button, work) {
  const msg = $('editorMsg');
  const label = button.textContent;
  $('picClean').disabled = $('picTag').disabled = true;
  button.textContent = 'Working';
  msg.hidden = true;
  try {
    const spent = await work();
    await addSpent(spent);
    msg.textContent = `Done, about ${showCost(spent)}. Check it, then press Save.`;
  } catch (e) {
    await addSpent(e.spent || 0);
    msg.textContent = e.message || 'Something went wrong.';
  }
  msg.hidden = false;
  button.textContent = label;
  $('picClean').disabled = $('picTag').disabled = false;
}

function openSettings() {
  const k = state.keys;
  $('k-claude').value = k.claude;
  $('k-gemini').value = k.gemini;
  fillSelect($('k-model'), Object.entries(CLAUDE_MODELS).map(([id, m]) => [id, m.label]), CLAUDE_MODELS[k.model] ? k.model : DEFAULT_MODEL);
  settingsNotes();
  $('k-geminiNote').textContent = `Clean pictures: ${showCost(IMAGE_MODEL.perImage)} each (Google's price for ${IMAGE_MODEL.id}). Google has no free allowance for this, so the key needs billing turned on.`;
  $('k-spent').textContent = k.spent > 0 ? `Used through Rack so far: about ${showCost(k.spent)}. This is Rack's own count; the service's dashboard has the real figure.` : '';
  $('settings').showModal();
}
function settingsNotes() {
  const model = $('k-model').value;
  $('k-claudeNote').textContent = `Reading a photo: about ${showCost(estimateTags(1, model))} each. Outfit ideas: about ${showCost(estimateIdeas(30, model))} a request for 30 pieces. These are estimates; Rack shows what each job really cost when it finishes.`;
}

// ---------- adding redrawn pictures back, several at once ----------

let matches = []; // { fields, url } for each new picture, while the dialog is open

async function addCleanPictures(fileList) {
  const files = [...fileList].filter((f) => /^image\//.test(f.type));
  const own = state.items.filter((i) => !i.sample);
  if (!files.length) return toast('Those files are not pictures.');
  if (!own.length) return toast('Add your photos first, then the clean pictures.');
  toast(`Reading ${plural(files.length, 'picture')}.`);
  matches = [];
  for (const f of files) {
    try { matches.push({ fields: await readPhoto(f) }); } catch { /* skipped, counted below */ }
  }
  if (!matches.length) return toast('None of those pictures could be read.');
  const guess = matchPictures(matches.map((m) => m.fields), own);
  const options = (picked) => `<option value="">Do not use</option>` + own.map((i) => `<option value="${esc(i.id)}"${i.id === picked ? ' selected' : ''}>${esc(i.name)} (${esc(typeLabel(i))})</option>`).join('');
  $('matcherRows').innerHTML = matches.map((m, n) => {
    const it = byId(guess[n]);
    return `<div class="match"><span class="tile"><img src="${esc(m.fields.img)}" alt="New picture ${n + 1}"></span><span class="arrow" aria-hidden="true">is</span><span class="tile${it?.cut === false ? ' photo' : ''}" data-now="${n}">${it ? `<img src="${esc(pic(it))}" alt="">` : ''}</span><label>Piece<select data-match="${n}">${options(guess[n])}</select></label></div>`;
  }).join('');
  $('toast').hidden = true;
  $('matcher').showModal();
}

async function applyMatches() {
  const picked = [...document.querySelectorAll('[data-match]')].map((s) => s.value);
  const ids = picked.filter(Boolean);
  if (new Set(ids).size !== ids.length) return toast('Two pictures point at the same piece. Change one of them.');
  $('matcher').close();
  for (let n = 0; n < matches.length; n++) {
    const it = byId(picked[n]);
    if (!it) continue;
    const { img, cut, shape } = matches[n].fields;
    await putItem({ ...it, img, cut, shape, original: it.original || (it.img ? { img: it.img, cut: it.cut } : undefined), cleaned: true });
  }
  matches = [];
  render();
  toast(ids.length ? `${plural(ids.length, 'picture')} replaced. Open a piece to switch back to your photo.` : 'Nothing was changed.');
}

// ---------- photos ----------

async function addPhotos(fileList) {
  const files = [...fileList].filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name));
  if (!files.length) return toast('Those files are not pictures.');
  if (isSample()) await eraseAll();
  const jobs = files.map((f) => ({ file: f, url: URL.createObjectURL(f), status: 'Waiting' }));
  state.busy.push(...jobs);
  location.hash = 'closet';
  renderCloset();
  let added = 0, uncut = 0;
  const failed = [];
  for (const job of jobs) {
    job.status = 'Cutting out';
    renderCloset();
    await new Promise((r) => setTimeout(r, 30)); // let the tile paint before the heavy work
    try {
      const fields = await readPhoto(job.file);
      await putItem({ id: newId(), added: Date.now(), ...fields });
      added++;
      if (!fields.cut) uncut++;
    } catch (e) {
      failed.push(e.message || 'One photo could not be read.');
    }
    URL.revokeObjectURL(job.url);
    state.busy = state.busy.filter((b) => b !== job);
    renderCloset();
  }
  render();
  if (failed.length) toast(failed[0]);
  else if (uncut) toast(`${plural(added, 'piece')} added. ${uncut === 1 ? 'One could' : uncut + ' could'} not be separated from the background, so the whole photo is kept. A plain surface in a different colour from the piece works best.`);
  else toast(`${plural(added, 'piece')} added. Tap each one to confirm what it is.`);
}

// ---------- backup ----------

function exportData() {
  const data = { app: 'rack', version: 1, exported: new Date().toISOString(), items: state.items, outfits: state.outfits, wears: state.wears };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `rack-backup-${today()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  $('dataMsg').textContent = 'Backup file created. If nothing downloaded, this window does not allow downloads: open the app in its own tab.';
}

async function importData(file) {
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'rack' || !Array.isArray(data.items)) throw new Error('not a backup');
    const items = data.items.filter((i) => validRecord('items', i));
    await sync?.run();
    await eraseAll();
    for (const i of items) await putItem(i);
    const ids = new Set(items.map((i) => i.id));
    const clean = (kind) => (Array.isArray(data[kind]) ? data[kind] : []).filter((x) => validRecord(kind, x)).map((x) => ({ ...x, items: x.items.filter((id) => ids.has(id)) }));
    state.outfits = clean('outfits');
    state.wears = clean('wears');
    for (const o of state.outfits) await save('outfits', o);
    for (const w of state.wears) await save('wears', w);
    render();
    $('dataMsg').textContent = `Restored ${plural(items.length, 'piece')}.`;
  } catch {
    $('dataMsg').textContent = 'That file is not a Rack backup.';
  }
}

// ---------- events ----------

function render() {
  $('sampleNote').hidden = !isSample();
  renderCloset();
  renderOutfits();
  renderInsights();
  renderGaps();
}

function route() {
  const name = location.hash.slice(1);
  const view = VIEWS.includes(name) ? name : 'closet';
  for (const v of VIEWS) $('view-' + v).hidden = v !== view;
  document.body.dataset.view = view;
  for (const a of document.querySelectorAll('.bar nav a')) {
    if (a.getAttribute('href') === '#' + view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  scrollTo(0, 0);
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.do === 'add') $('files').click();
  else if (d.do === 'sample') loadSample();
  else if (d.do === 'blank') openEditor({ id: newId(), name: '', category: 'top', type: 'tee', hex: '#8c8e91', formality: 2, warmth: 1 });
  else if (d.do === 'copyPrompt') {
    try { await navigator.clipboard.writeText(CLEAN_PROMPT); toast('Prompt copied.'); } catch { toast('Select the prompt text and copy it.'); }
  }
  else if (d.do === 'settings') openSettings();
  else if (d.do === 'cleanFiles') $('cleanFiles').click();
  else if (d.do === 'tagAll') tagAll();
  else if (d.do === 'cleanAll') cleanAll();
  else if (d.do === 'stopJob') { if (state.job) { state.job.stop = true; renderCloset(); } }
  else if (d.do === 'ideas') askIdeas();
  else if (d.chat) openChat(d.chat);
  else if (d.do === 'inspoFiles') $('inspoFiles').click();
  else if (d.do === 'inspoClear') { await clearInspo(); renderOutfits(); renderInsights(); }
  else if (d.board) { state.inspo.boards = state.inspo.boards.filter((x) => x.path !== d.board); await save('settings', state.inspo); renderOutfits(); renderInsights(); }
  else if (d.do === 'askStyle') askAboutStyle()
  else if (d.do === 'clearStyle') { state.style = null; renderInsights(); }
  else if (d.do === 'clearAdvice') { state.advice = null; renderGaps(); }
  else if (d.do === 'clearIdeas') { state.ideas = null; renderOutfits(); }
  else if (d.do === 'unit') { state.settings.unit = state.settings.unit === 'F' ? 'C' : 'F'; saveSettings(); renderOutfits(); }
  else if (d.do === 'clearMust') { state.must = []; renderOutfits(); }
  else if (d.edit) { const it = byId(d.edit); if (it) openEditor(it); }
  else if (d.occasion) { state.settings.occasion = d.occasion; saveSettings(); renderOutfits(); }
  else if (d.look) showLook(+d.look);
  else if (d.gap) showGap(+d.gap);
  else if (d.closet) { state.settings.closet = d.closet; saveSettings(); renderCloset(); }
  else if (d.rail) $('rack').scrollBy({ left: d.rail * $('rack').clientWidth * 0.8, behavior: calm() });
  else if (d.jump) jumpTo(d.jump);
  else if (d.tab) { state.tab = d.tab; renderOutfits(); }
  else if (d.must) {
    const it = byId(d.must);
    if (!it) return;
    state.must = state.must.includes(it.id) ? state.must.filter((m) => m !== it.id) : [...state.must.filter((m) => byId(m)?.category !== it.category), it.id];
    state.tab = 'suggested';
    renderOutfits();
    renderInsights();
  } else if (d.save) {
    const ids = d.save.split(',');
    const have = state.outfits.find((s) => s.items.join(',') === d.save);
    if (have) {
      state.outfits = state.outfits.filter((s) => s !== have);
      await drop('outfits', have.id);
    } else {
      const o = { id: newId(), items: ids, saved: Date.now() };
      state.outfits.push(o);
      await save('outfits', o);
    }
    renderOutfits();
    renderInsights();
  } else if (d.wear) {
    const ids = d.wear.split(',');
    const have = state.wears.find((w) => w.date === today() && w.items.join(',') === d.wear);
    if (have) {
      state.wears = state.wears.filter((w) => w !== have);
      await drop('wears', have.id);
    } else {
      const w = { id: newId(), date: today(), items: ids };
      state.wears.push(w);
      await save('wears', w);
    }
    renderOutfits();
    renderInsights();
  } else if (d.hex) { $('f-hex').value = d.hex; previewEditor(); }
});

document.addEventListener('submit', (e) => {
  if (e.target.id !== 'boardForm') return;
  e.preventDefault();
  addBoard($('boardLink').value);
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'temp') {
    state.settings.temp = +e.target.value;
    $('tempOut').textContent = $('tempNow').textContent = showTemp(state.settings.temp);
  }
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'temp') { saveSettings(); renderOutfits(); $('temp')?.focus(); }
});

$('files').addEventListener('change', (e) => { addPhotos(e.target.files); e.target.value = ''; });
for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
  document.addEventListener(type, (e) => {
    if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
    e.preventDefault();
    document.body.classList.toggle('dragging', type === 'dragenter' || type === 'dragover');
    if (type === 'drop') addPhotos(e.dataTransfer.files);
  });
}

$('f-category').addEventListener('change', () => {
  const cat = $('f-category').value, type = firstType(cat);
  fillSelect($('f-type'), Object.entries(TYPES[cat]).map(([k, v]) => [k, v.label]), type);
  $('f-formality').value = TYPES[cat][type].formality;
  $('f-warmth').value = TYPES[cat][type].warmth;
  previewEditor();
});
$('f-type').addEventListener('change', () => {
  const def = TYPES[$('f-category').value][$('f-type').value];
  $('f-formality').value = def.formality;
  $('f-warmth').value = def.warmth;
  if (!$('f-name').value.trim() || state.editing.review) $('f-name').value = `${colorName($('f-hex').value)} ${def.label.toLowerCase()}`;
  previewEditor();
});
$('f-hex').addEventListener('input', previewEditor);
$('picReplace').onclick = () => $('picFile').click();
$('picFile').addEventListener('change', (e) => { if (e.target.files[0]) replacePicture(e.target.files[0]); e.target.value = ''; });
$('picRevert').onclick = revertPicture;
$('inspoFiles').addEventListener('change', async (e) => { const files = [...e.target.files]; e.target.value = ''; await addInspo(files); });
$('cleanFiles').addEventListener('change', (e) => { addCleanPictures(e.target.files); e.target.value = ''; });
$('matcherApply').onclick = applyMatches;
$('matcherCancel').onclick = () => $('matcher').close();
$('matcherRows').addEventListener('change', (e) => {
  const n = e.target.dataset.match;
  if (n == null) return;
  const it = byId(e.target.value), box = document.querySelector(`[data-now="${n}"]`);
  box.innerHTML = it ? `<img src="${esc(pic(it))}" alt="">` : '';
  box.classList.toggle('photo', it?.cut === false);
});
$('picClean').onclick = () => editorExtra($('picClean'), async () => {
  state.editing = await cleaned(state.editing);
  $('picRevert').hidden = false;
  previewEditor();
  return IMAGE_MODEL.perImage;
});
$('picTag').onclick = () => editorExtra($('picTag'), async () => {
  const hex = $('f-hex').value;
  const { item, spent } = await tagPhoto(state.keys.claude, state.keys.model, { ...state.editing, hex }, await toJpeg(state.editing.img));
  state.editing = item;
  $('f-name').value = item.name;
  $('f-category').value = item.category;
  fillSelect($('f-type'), Object.entries(TYPES[item.category]).map(([k, v]) => [k, v.label]), item.type);
  $('f-formality').value = item.formality;
  $('f-warmth').value = item.warmth;
  $('f-fabric').value = item.fabric || '';
  previewEditor();
  return spent;
});

$('chatCopy').onclick = async () => {
  try { await navigator.clipboard.writeText(chat.text); $('chatMsg').textContent = 'Question copied.'; } catch {
    $('chatText').closest('details').open = true;
    $('chatText').select();
    $('chatMsg').textContent = 'Copying is blocked here. The question is selected below, so copy it from there.';
  }
};
$('chatUse').onclick = useReply;
$('chatCancel').onclick = () => $('chat').close();

$('setOpen').onclick = openSettings;
$('k-model').addEventListener('change', settingsNotes);
$('setCancel').onclick = () => $('settings').close();
$('setForm').addEventListener('submit', async () => {
  state.keys = { ...state.keys, claude: $('k-claude').value.trim(), gemini: $('k-gemini').value.trim(), model: $('k-model').value };
  await saveKeys();
  render();
  toast(state.keys.claude || state.keys.gemini ? 'Saved in this browser only.' : 'No keys saved.');
});
$('setForget').onclick = async () => {
  state.keys = { ...state.keys, claude: '', gemini: '' };
  await saveKeys();
  $('settings').close();
  render();
  toast('Both keys removed from this browser.');
};
$('editorForm').addEventListener('submit', (e) => { e.preventDefault(); $('editor').close(); saveEditor(); });
$('editorCancel').onclick = () => $('editor').close();
$('editorDelete').onclick = async () => {
  const it = state.editing;
  $('editor').close();
  await removeItem(it.id);
  render();
  toast(`${it.name} deleted.`, 'Undo', async () => { await putItem(it); render(); });
};

// ---------- account ----------

const eraseLabel = () => (account.user ? 'Erase everything, here and in my account' : 'Erase everything');
let syncState = { busy: false, error: '' };
let pulled = false; // something from the account changed what is on screen

function startSync() {
  if (!API_URL || !GOOGLE_CLIENT_ID || !store.persistent) return;
  sync = createSync({
    url: API_URL,
    account,
    persist: async () => { if (!elsewhere) await save('settings', account); },
    read: (kind, id) => state[kind].find((r) => r.id === id && isOwn(r)),
    apply: async (kind, id, data) => {
      if (data && !validRecord(kind, data)) return;
      state[kind] = state[kind].filter((r) => r.id !== id);
      if (data) state[kind].push(data);
      if (kind === 'items') state.items.sort((a, b) => (a.added || 0) - (b.added || 0));
      cache = null;
      pulled = true;
      try { await (data ? store.put(kind, data) : store.remove(kind, id)); } catch { /* the account still has it */ }
    },
    changed: (s) => {
      syncState = s;
      if (!s.busy && pulled) { pulled = false; render(); }
      renderAccount();
    },
  });
  let last = Date.now();
  const again = () => { if (document.visibilityState === 'visible' && Date.now() - last > 30000) { last = Date.now(); sync.run(); } };
  document.addEventListener('visibilitychange', again);
  addEventListener('online', () => sync.run());
  sync.run();
}

// With accounts on, only one tab may be in charge of the wardrobe: two would
// overwrite each other's list of unsent changes.
let elsewhere = false;
function takeCharge(steal = false) {
  if (!API_URL || !GOOGLE_CLIENT_ID || !navigator.locks) return Promise.resolve(true);
  return new Promise((resolve) => {
    let held = false;
    navigator.locks.request('rack', steal ? { steal } : { signal: AbortSignal.timeout(1500) }, () => {
      held = true;
      resolve(true);
      return new Promise(() => {}); // held until the tab closes
    }).catch(() => {
      if (!held) return resolve(false);
      moved(); // another tab took over
    });
  });
}
function moved() {
  elsewhere = true;
  account.token = ''; // in this tab's memory only: stops its syncing
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  $('elsewhere').showModal();
}
$('elsewhere').addEventListener('cancel', (e) => e.preventDefault());
$('elsewhere').addEventListener('close', () => { if (elsewhere) $('elsewhere').showModal(); });
$('useHere').onclick = async () => { await takeCharge(true); location.reload(); };

function renderAccount() {
  $('account').hidden = !sync;
  if (!sync) return;
  $('dataOpen').textContent = account.token ? 'Account' : 'Sign in';
  const waiting = Object.keys(account.dirty).length;
  $('accountText').textContent = account.token
    ? syncState.busy ? 'Syncing.' : syncState.error || (waiting ? `${plural(waiting, 'change')} to send.` : 'Signed in. Your wardrobe is saved in your account.')
    : account.user ? 'Your sign-in has expired. Sign in again to keep syncing. Your wardrobe is still on this device.'
      : 'Sign in to keep your wardrobe, photos included, in an account and use it on other devices. Rack works without one.';
  $('signOut').hidden = !account.user;
  $('deleteAccount').hidden = !account.token;
  $('google').hidden = !!account.token;
  if (!account.token && $('data').open) googleButton();
}

// Google's script is loaded only when someone opens this dialog signed out.
let googleReady = null;
async function googleButton() {
  googleReady ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client?hl=en';
    s.onload = resolve;
    s.onerror = reject;
    document.head.append(s);
  }).then(() => google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: signedIn }));
  try { await googleReady; } catch {
    googleReady = null;
    $('accountText').textContent = 'Google sign-in could not be loaded. Check your connection, or a content blocker.';
    return;
  }
  if (!$('google').childElementCount) google.accounts.id.renderButton($('google'), { theme: 'outline', size: 'large', shape: 'rectangular', text: 'continue_with', locale: 'en' });
}

async function signedIn({ credential }) {
  try {
    if (isSample()) await eraseAll();
    const existing = ['items', 'outfits', 'wears'].flatMap((k) => state[k].filter(isOwn).map((r) => `${k}/${r.id}`));
    await sync.signIn(credential, existing);
    dataText();
    renderAccount();
  } catch (e) { $('accountText').textContent = e.message; }
}

// Asks for a second press on the same button before doing something final.
function twice(button, label) {
  if (button.textContent === label) return true;
  button.textContent = label;
  return false;
}

$('signOut').onclick = async () => {
  // Only a sync that just worked proves that the account has everything.
  const safe = await sync.run();
  if (!safe && !twice($('signOut'), 'Not synced. Sign out and lose what is only here')) return;
  await sync.signOut();
  Object.assign(account, noAccount());
  await save('settings', account);
  await eraseAll();
  await clearInspo();
  $('signOut').textContent = 'Sign out';
  $('data').close();
  render();
  renderAccount();
  toast(safe ? 'Signed out. Your wardrobe is in your account and no longer on this device.' : 'Signed out. The wardrobe was removed from this device.');
};
$('deleteAccount').onclick = async () => {
  if (!twice($('deleteAccount'), 'Press again to delete the account')) return;
  try { await sync.deleteAccount(); } catch (e) { $('accountText').textContent = e.message; return; }
  Object.assign(account, noAccount());
  await save('settings', account);
  $('deleteAccount').textContent = 'Delete account';
  $('data').close();
  renderAccount();
  toast('Account deleted. The copy on this device is still here.');
};

// What the dialog says and offers depends on whether there is an account.
function dataText() {
  $('dataWhere').textContent = account.user
    ? 'Your wardrobe is stored in this browser and in your account. API keys and style pictures stay in this browser only.'
    : store.persistent
    ? 'Everything is stored in this browser on this device. Nothing is uploaded. A backup file lets you move it to another device.'
    : 'This window does not allow saving, so your wardrobe lasts only until you close it. Open the app in its own tab to keep it.';
  $('eraseBtn').textContent = eraseLabel();
  $('sampleBtn').hidden = !!account.user;
}

$('dataOpen').onclick = () => {
  $('dataMsg').textContent = '';
  $('signOut').textContent = 'Sign out';
  $('deleteAccount').textContent = 'Delete account';
  dataText();
  $('data').showModal();
  renderAccount();
};
$('dataClose').onclick = () => $('data').close();
$('exportBtn').onclick = exportData;
$('importBtn').onclick = () => $('importFile').click();
$('importFile').addEventListener('change', (e) => { if (e.target.files[0]) importData(e.target.files[0]); e.target.value = ''; });
$('sampleBtn').onclick = async () => { await eraseAll(); await loadSample(); $('data').close(); };
$('eraseBtn').onclick = async () => {
  if ($('eraseBtn').textContent !== 'Press again to erase') { $('eraseBtn').textContent = 'Press again to erase'; return; }
  // Fetch first, so that pieces added on another device are erased as well.
  if (account.user && !(await sync.run())) { $('dataMsg').textContent = 'Your account could not be reached, so nothing was erased. Try again when you are connected and signed in.'; return; }
  await eraseAll();
  await clearInspo();
  state.keys = { id: 'keys', claude: '', gemini: '', model: DEFAULT_MODEL, spent: 0 };
  try { await store.remove('settings', 'keys'); } catch { /* nothing saved */ }
  render();
  $('data').close();
  if (account.user && !(await sync.run())) toast('Erased here. Your account will be emptied when you are back online.');
  else toast('Everything erased.');
};
$('startOwn').onclick = async () => { await eraseAll(); location.hash = 'closet'; };
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
addEventListener('hashchange', route);

// ---------- start ----------

async function start() {
  if (!(await takeCharge())) return moved();
  store = await openStore();
  try {
    const [items, outfits, wears, settings] = await Promise.all(['items', 'outfits', 'wears', 'settings'].map((s) => store.all(s)));
    state.items = items.sort((a, b) => (a.added || 0) - (b.added || 0));
    state.outfits = outfits;
    state.wears = wears;
    Object.assign(state.settings, settings.find((s) => s.id === 'main'));
    Object.assign(state.keys, settings.find((s) => s.id === 'keys'));
    Object.assign(state.inspo, settings.find((s) => s.id === 'inspo'));
    Object.assign(account, settings.find((s) => s.id === 'account'));
  } catch { /* start empty */ }
  route();
  render();
  startSync();
  renderAccount();
  refreshBoards();
}
start();
