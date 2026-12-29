// Cutting a garment out of a photo, with no model and no server.
//
// The photos this is built for are one piece of clothing laid on a floor, a bed
// or a door: a fairly even background that touches the border of the frame.
// So: learn the background colour from the border, then grow the background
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

// Returns { mask, ok, coverage }. mask[p] is 1 where the garment is.
// ok is false when the photo does not fit the assumption (busy background,
// garment filling the frame), and the caller should keep the photo as it is.
export function removeBackground(img, { tolerance = 0.07, step = 0.022 } = {}) {
  const { width: w, height: h } = img;
  const n = w * h;
  const lab = labImage(img);
  const border = borderPixels(w, h);

  const bg = [0, 1, 2].map((k) => median(border.map((p) => lab[p * 3 + k])));
  const dist = (p) => Math.hypot(lab[p * 3] - bg[0], lab[p * 3 + 1] - bg[1], lab[p * 3 + 2] - bg[2]);

  // A background with a soft shadow or a gradient is wider than one flat colour,
  // so widen the tolerance to cover what the border itself shows.
  const borderDist = border.map(dist);
  const spread = median(borderDist);
  const tol = Math.min(0.16, tolerance + spread * 2);
  const agreeing = borderDist.filter((d) => d < tol).length / border.length;
  if (agreeing < 0.7) return { mask: new Uint8Array(n).fill(1), ok: false, coverage: 1 };

  const isBg = new Uint8Array(n);
  const stack = [];
  for (const p of border) if (!isBg[p] && dist(p) < tol) { isBg[p] = 1; stack.push(p); }

  while (stack.length) {
    const p = stack.pop();
    const x = p % w;
    const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w];
    for (const q of nb) {
      if (q < 0 || q >= n || isBg[q]) continue;
      const d = dist(q);
      // Close to the background colour: always background. A bit further away:
      // only if it changes slowly from the pixel we came from, which lets a
      // shadow gradient through but stops at a real edge.
      const jump = Math.hypot(
        lab[p * 3] - lab[q * 3], lab[p * 3 + 1] - lab[q * 3 + 1], lab[p * 3 + 2] - lab[q * 3 + 2]);
      if (d < tol * 0.6 || (d < tol * 1.5 && jump < step)) { isBg[q] = 1; stack.push(q); }
    }
  }

  const mask = new Uint8Array(n);
  let kept = 0;
  for (let p = 0; p < n; p++) if (!isBg[p]) { mask[p] = 1; kept++; }
  const coverage = kept / n;
  return { mask, ok: coverage > 0.04 && coverage < 0.9, coverage };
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
