// Passes on the public feed that Pinterest publishes for a board or profile,
// because a web page may not read it directly. Only the newest pins, only
// public boards, and nothing is stored here.

import { boardPath } from '../../js/pins.js';

const PICTURE = /^[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{32}\.(jpg|png|webp|gif)$/;
// Pinterest refuses requests that do not say what they are, and a Worker does
// not by itself.
const headers = { 'user-agent': 'feed-reader/1.0' };
const HOUR = { headers, cf: { cacheTtl: 3600, cacheEverything: true } };

// A short link from the phone app leads to the board after a few redirects.
async function follow(code) {
  let url = `https://api.pinterest.com/url_shortener/${code}/redirect/`;
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(url, { headers, redirect: 'manual' });
    const to = res.headers.get('location');
    if (!to) return null;
    const next = new URL(to, url);
    const path = boardPath(next.href);
    if (path && !path.startsWith('pin.it/') && next.hostname !== 'api.pinterest.com') return path;
    if (!/^(www|api)\.pinterest\.com$/.test(next.hostname)) return null;
    url = next.href;
  }
  return null;
}

const plain = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(+n, 0x10ffff))).replace(/&(lt|gt|quot|apos);/g, (_, n) => ({ lt: '<', gt: '>', quot: '"', apos: "'" })[n]).replace(/&amp;/g, '&');

// Returns { board, title, pins }, or null if there is no such public board.
export async function readBoard(text) {
  let board = boardPath(text || '');
  if (board?.startsWith('pin.it/')) board = await follow(board.slice(7));
  if (!board) return null;
  const res = await fetch(`https://www.pinterest.com/${board.includes('/') ? board : `${board}/feed`}.rss`, HOUR);
  if (res.status === 404) return null;
  if (!res.ok) throw Object.assign(new Error(`Pinterest feed answered ${res.status}`), { status: res.status });
  const xml = await res.text();
  const pins = [...xml.matchAll(/i\.pinimg\.com\/\w+\/([0-9a-f/]+\.\w+)/g)].map((m) => m[1]).filter((p) => PICTURE.test(p));
  return { board, title: plain(/<title>([^<]*)<\/title>/.exec(xml)?.[1] || board).trim().slice(0, 80), pins: [...new Set(pins)].slice(0, 25) };
}

export async function readPin(path) {
  if (!PICTURE.test(path || '')) return null;
  const res = await fetch(`https://i.pinimg.com/236x/${path}`, HOUR);
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !/^image\/(jpeg|png|webp|gif)$/.test(type)) return null;
  return new Response(res.body, { headers: { 'content-type': type, 'x-content-type-options': 'nosniff' } });
}
