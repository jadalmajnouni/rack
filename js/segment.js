// Cutting a garment out of a photo, with no model and no server.
//
// The photos this is built for are one piece of clothing laid on a floor, a bed
// or a door: a fairly even background that touches the border of the frame.
// So: learn how the background looks from the border, then grow the background
// inwards from the border, stopping where the colour moves away from it.
// What is left is the garment. Works on plain {data, width, height} objects so
// it can be tested in Node without a canvas.

import { rgbToOklab, rgbToHex, oklabToRgb } from './color.js';

function labImage(img) {
  const n = img.width * img.height;
  const lab = new Float32Array(n * 3);
  for (let p = 0; p < n; p++) {
    const [L, a, b] = rgbToOklab(img.data[p * 4], img.data[p * 4 + 1], img.data[p * 4 + 2]);
    lab[p * 3] = L; lab[p * 3 + 1] = a; lab[p * 3 + 2] = b;
  }
  return lab;
}

function borderPixels(w, h) {
  const out = [];
  for (let x = 0; x < w; x++) out.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) out.push(y * w, y * w + w - 1);
  return out;
}

const median = (arr) => {
  const s = Float32Array.from(arr).sort();
  return s[s.length >> 1];
};

// Solves a small set of linear equations (Gauss with pivoting). null if it cannot.
function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[best][c])) best = r;
    if (Math.abs(M[best][c]) < 1e-9) return null;
    [M[c], M[best]] = [M[best], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

// Walls and floors are lit unevenly, so the background is not one colour but a
// smooth sheet of it. Fits that sheet to the border, leaving out what does not
// belong to it (a sleeve or a shadow that reaches the edge of the frame).
function backgroundSheet(lab, border, w, h) {
  const terms = (p) => {
    const x = ((p % w) / w) * 2 - 1, y = (Math.floor(p / w) / h) * 2 - 1;
    return [1, x, y, x * x, y * y, x * y];
  };
  const flat = [0, 1, 2].map((k) => [median(border.map((p) => lab[p * 3 + k])), 0, 0, 0, 0, 0]);
  const gap = (sheet, p) => {
    const t = terms(p);
    let sum = 0;
    for (let k = 0; k < 3; k++) {
      let v = lab[p * 3 + k];
      for (let i = 0; i < 6; i++) v -= sheet[k][i] * t[i];
      sum += v * v;
    }
    return Math.sqrt(sum);
  };
  let sheet = flat;
  for (let round = 0; round < 4; round++) {
    const gaps = border.map((p) => gap(sheet, p));
    const limit = Math.max(0.02, median(gaps) * 2.5);
    const good = border.filter((_, i) => gaps[i] <= limit);
    const A = Array.from({ length: 6 }, () => new Array(6).fill(0));
    const b = [0, 1, 2].map(() => new Array(6).fill(0));
    for (const p of good) {
      const t = terms(p);
      for (let i = 0; i < 6; i++) {
        for (let j = 0; j < 6; j++) A[i][j] += t[i] * t[j];
        for (let k = 0; k < 3; k++) b[k][i] += t[i] * lab[p * 3 + k];
      }
    }
    for (let i = 0; i < 6; i++) A[i][i] += good.length * 1e-4; // stays calm when the border says little
    const next = b.map((side) => solve(A, side));
    if (next.some((x) => !x)) break;
    sheet = next;
  }
  return (p) => gap(sheet, p);
}

// How much of the outline is solid: near 1 for a garment, lower for one the
// background has eaten into. Compares it with itself after closing narrow bays.
export function solidity(mask, w, h, r = Math.max(3, Math.round(Math.min(w, h) * 0.03))) {
  const W = w + 2 * r, H = h + 2 * r;
  let grid = new Uint8Array(W * H);
  let area = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) { grid[(y + r) * W + x + r] = 1; area++; }
  // A square brush: once along rows, once along columns, first growing, then shrinking.
  const brush = (from, want, stepX, stepY) => {
    const out = new Uint8Array(W * H).fill(1 - want);
    const long = stepX ? W : H, rows = stepX ? H : W;
    for (let a = 0; a < rows; a++) {
      let last = -Infinity;
      const at = (i) => (stepX ? a * W + i : i * W + a);
      for (let i = 0; i < long; i++) { if (from[at(i)] === want) last = i; if (i - last <= r) out[at(i)] = want; }
      last = Infinity;
      for (let i = long - 1; i >= 0; i--) { if (from[at(i)] === want) last = i; if (last - i <= r) out[at(i)] = want; }
    }
    return out;
  };
  grid = brush(brush(grid, 1, 1, 0), 1, 0, 1);
  grid = brush(brush(grid, 0, 1, 0), 0, 0, 1);
  let closed = 0;
  for (const v of grid) closed += v;
  return closed ? area / closed : 0;
}

// Returns { mask, ok, coverage }. mask[p] is 1 where the garment is.
// ok is false when the photo does not fit the assumption (busy background,
// garment filling the frame, or one the background cannot be told from), and
// the caller should keep the photo as it is.
export function removeBackground(img) {
  const { width: w, height: h } = img;
  const n = w * h;
  const lab = labImage(img);
  const border = borderPixels(w, h);
  const from = backgroundSheet(lab, border, w, h);
  const dist = new Float32Array(n);
  for (let p = 0; p < n; p++) dist[p] = from(p);
  const borderDist = border.map((p) => dist[p]);
  const spread = median(borderDist);
  const none = { mask: new Uint8Array(n).fill(1), ok: false, coverage: 1 };
  if (spread > 0.035 || borderDist.filter((d) => d < Math.min(0.16, 0.07 + spread * 2)).length / border.length < 0.7) return none;

  // A wide tolerance clears shadows but eats what is close to the wall in colour
  // (a white sole on white). A narrow one keeps both. So try several, and take the
  // widest that keeps at least four fifths of what the narrowest clean one finds.
  // A ragged outline means the cut went wrong, and then the photo stays whole.
  const cuts = [];
  for (const width of [0.07, 0.05, 0.035, 0.025, 0.018]) {
    const mask = keepMainBlobs(grow(lab, dist, border, w, h, Math.min(0.16, width + spread * 2)), w, h);
    let kept = 0;
    for (const v of mask) kept += v;
    const coverage = kept / n;
    if (coverage <= 0.04 || coverage >= 0.9) continue;
    const solid = solidity(mask, w, h);
    if (solid > 0.93) cuts.push({ mask, ok: true, coverage, solid });
  }
  const clean = cuts.filter((c) => c.solid > 0.97).at(-1);
  return cuts.find((c) => c.coverage >= (clean?.coverage || 0) * 0.8) || none;
}

// Grows the background inwards from the border and returns what is left.
function grow(lab, dist, border, w, h, tol) {
  const n = w * h;
  const step = Math.min(0.022, tol * 0.32);
  const isBg = new Uint8Array(n);
  const stack = [];
  for (const p of border) if (!isBg[p] && dist[p] < tol) { isBg[p] = 1; stack.push(p); }
  while (stack.length) {
    const p = stack.pop();
    const x = p % w;
    for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
      if (q < 0 || q >= n || isBg[q]) continue;
      const d = dist[q];
      // Close to the background colour: always background. A bit further away:
      // only if it changes slowly from the pixel we came from, which lets a
      // shadow gradient through but stops at a real edge.
      const jump = Math.hypot(
        lab[p * 3] - lab[q * 3], lab[p * 3 + 1] - lab[q * 3 + 1], lab[p * 3 + 2] - lab[q * 3 + 2]);
      if (d < tol * 0.6 || (d < tol * 1.5 && jump < step)) { isBg[q] = 1; stack.push(q); }
    }
  }
  return isBg.map((v) => 1 - v);
}

// Drop specks that are not attached to the garment: keep the largest connected
// blob and anything at least a tenth of its size (the second shoe of a pair).
export function keepMainBlobs(mask, w, h) {
  const n = w * h;
  const label = new Int32Array(n);
  const sizes = [0];
  let next = 0;
  for (let s = 0; s < n; s++) {
    if (!mask[s] || label[s]) continue;
    next++;
    let size = 0;
    const stack = [s];
    label[s] = next;
    while (stack.length) {
      const p = stack.pop();
      size++;
      const x = p % w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q >= 0 && q < n && mask[q] && !label[q]) { label[q] = next; stack.push(q); }
      }
    }
    sizes.push(size);
  }
  const biggest = Math.max(...sizes);
  const out = new Uint8Array(n);
  for (let p = 0; p < n; p++) if (label[p] && sizes[label[p]] >= biggest * 0.1) out[p] = 1;
  return out;
}

export function boundingBox(mask, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!mask[y * w + x]) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < 0) return null;
  return { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

// The garment's colours: k-means in OKLab over the masked pixels.
// Returns up to k entries [{ hex, share }], biggest first.
export function dominantColors(img, mask, k = 3) {
  const { width: w, height: h } = img;
  const pts = [];
  const stride = Math.max(1, Math.floor(Math.sqrt((w * h) / 6000)));
  for (let y = 0; y < h; y += stride) for (let x = 0; x < w; x += stride) {
    const p = y * w + x;
    if (mask && !mask[p]) continue;
    pts.push(rgbToOklab(img.data[p * 4], img.data[p * 4 + 1], img.data[p * 4 + 2]));
  }
  if (!pts.length) return [];
  k = Math.min(k, pts.length);

  // Spread the starting centres along lightness so the result does not depend on chance.
  const sorted = [...pts].sort((a, b) => a[0] - b[0]);
  let centres = Array.from({ length: k }, (_, i) => [...sorted[Math.floor(((i + 0.5) / k) * sorted.length)]]);
  let owner = new Int32Array(pts.length);

  for (let iter = 0; iter < 12; iter++) {
    const sum = centres.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < pts.length; i++) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < k; c++) {
        const d = (pts[i][0] - centres[c][0]) ** 2 + (pts[i][1] - centres[c][1]) ** 2 + (pts[i][2] - centres[c][2]) ** 2;
        if (d < bd) { bd = d; best = c; }
      }
      owner[i] = best;
      const s = sum[best];
      s[0] += pts[i][0]; s[1] += pts[i][1]; s[2] += pts[i][2]; s[3]++;
    }
    centres = centres.map((c, i) => (sum[i][3] ? [sum[i][0] / sum[i][3], sum[i][1] / sum[i][3], sum[i][2] / sum[i][3]] : c));
  }

  const count = new Array(k).fill(0);
  for (const o of owner) count[o]++;
  // Merge centres that ended up as the same colour to the eye.
  const groups = [];
  centres.forEach((c, i) => {
    if (!count[i]) return;
    const g = groups.find((x) => Math.hypot(x.c[0] - c[0], x.c[1] - c[1], x.c[2] - c[2]) < 0.06);
    if (g) {
      const t = g.n + count[i];
      g.c = g.c.map((v, j) => (v * g.n + c[j] * count[i]) / t);
      g.n = t;
    } else groups.push({ c, n: count[i] });
  });
  return groups
    .sort((a, b) => b.n - a.n)
    .map((g) => ({ hex: rgbToHex(...oklabToRgb(...g.c)), share: g.n / pts.length }));
}

// A first guess from the outline, so most photos need no typing.
// The owner can always change it.
export function guessCategory(box) {
  if (!box) return 'top';
  const r = box.width / box.height;
  if (r > 1.45) return 'shoes';
  if (r < 0.62) return 'bottom';
  return 'top';
}
