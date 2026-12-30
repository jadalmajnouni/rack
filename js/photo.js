// Browser side of adding a photo: decode, shrink, cut out, read the colour.
// The pixel work itself lives in segment.js.

import { removeBackground, keepMainBlobs, boundingBox, dominantColors, guessCategory } from './segment.js';
import { colorName } from './color.js';
import { TYPES, firstType } from './catalog.js';

const WORK = 320; // the cut-out is computed at this size
const KEEP = 640; // the stored picture is at most this size

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This file could not be read as a picture. JPEG and PNG work best.');
  }
}

// Returns the fields of a new item: picture (data URL), colour, guesses.
export async function readPhoto(file) {
  const bmp = await decode(file);
  const k = Math.min(1, KEEP / Math.max(bmp.width, bmp.height));
  const W = Math.max(1, Math.round(bmp.width * k)), H = Math.max(1, Math.round(bmp.height * k));
  const full = canvasOf(W, H);
  const fx = full.getContext('2d', { willReadFrequently: true });
  fx.drawImage(bmp, 0, 0, W, H);
  bmp.close?.();

  const s = Math.min(1, WORK / Math.max(W, H));
  const w = Math.max(1, Math.round(W * s)), h = Math.max(1, Math.round(H * s));
  const small = canvasOf(w, h);
  const sx = small.getContext('2d', { willReadFrequently: true });
  sx.drawImage(full, 0, 0, w, h);
  const img = sx.getImageData(0, 0, w, h);

  // A picture that already has a transparent background (a store cut-out) is used as it is.
  let transparent = 0;
  for (let p = 3; p < img.data.length; p += 4) if (img.data[p] < 128) transparent++;
  let mask, cut;
  if (transparent > w * h * 0.03) {
    mask = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) mask[p] = img.data[p * 4 + 3] >= 128 ? 1 : 0;
    cut = true;
  } else {
    const r = removeBackground(img);
    mask = r.ok ? keepMainBlobs(r.mask, w, h) : r.mask;
    cut = r.ok;
  }

  const box = boundingBox(mask, w, h) || { x: 0, y: 0, width: w, height: h };
  const colours = dominantColors(img, cut ? mask : centreMask(w, h));
  const hex = colours[0]?.hex || '#8c8e91';

  let out = full;
  if (cut) {
    // Apply the small mask to the full-size picture, softened so edges are not jagged.
    const m = canvasOf(w, h);
    const mx = m.getContext('2d');
    const md = mx.createImageData(w, h);
    for (let p = 0; p < w * h; p++) { md.data[p * 4 + 3] = mask[p] ? 255 : 0; }
    mx.putImageData(md, 0, 0);
    fx.globalCompositeOperation = 'destination-in';
    fx.imageSmoothingQuality = 'high';
    fx.filter = 'blur(1px)';
    fx.drawImage(m, 0, 0, W, H);
    fx.filter = 'none';
    fx.globalCompositeOperation = 'source-over';
    const pad = 4;
    const bx = Math.max(0, Math.floor(box.x / s) - pad), by = Math.max(0, Math.floor(box.y / s) - pad);
    const bw = Math.min(W - bx, Math.ceil(box.width / s) + pad * 2), bh = Math.min(H - by, Math.ceil(box.height / s) + pad * 2);
    out = canvasOf(bw, bh);
    out.getContext('2d').drawImage(full, bx, by, bw, bh, 0, 0, bw, bh);
  }

  const category = cut ? guessCategory(box) : 'top';
  const type = firstType(category);
  const def = TYPES[category][type];
  const img64 = out.toDataURL(cut ? 'image/webp' : 'image/jpeg', 0.86);
  return {
    name: `${colorName(hex)} ${def.label.toLowerCase()}`,
    category,
    type,
    hex,
    colours: colours.slice(0, 3),
    formality: def.formality,
    warmth: def.warmth,
    img: img64.startsWith('data:image/') ? img64 : out.toDataURL('image/png'),
    cut,
    shape: +(box.width / box.height).toFixed(3), // outline width over height, used to match pictures of the same piece
    review: true,
  };
}

// The colours of a whole picture, for reading a style. The pure white of a web
// page around the pictures in a screenshot is left out.
export async function readColours(file) {
  const bmp = await decode(file);
  const s = Math.min(1, WORK / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
  const x = canvasOf(w, h).getContext('2d', { willReadFrequently: true });
  x.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const img = x.getImageData(0, 0, w, h);
  const mask = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) mask[p] = Math.min(img.data[p * 4], img.data[p * 4 + 1], img.data[p * 4 + 2]) < 250 && img.data[p * 4 + 3] > 127 ? 1 : 0;
  return dominantColors(img, mask, 6);
}

// A stored picture as base64 JPEG on white, at most `max` pixels on a side:
// the form in which a picture is sent to an outside service.
export async function toJpeg(dataUrl, max = 1024) {
  const im = new Image();
  im.src = dataUrl;
  try { await im.decode(); } catch { throw new Error('That picture could not be read.'); }
  const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
  const c = canvasOf(Math.max(1, Math.round(im.naturalWidth * k)), Math.max(1, Math.round(im.naturalHeight * k)));
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(im, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.9).split(',')[1];
}

// When the background could not be removed, read the colour from the middle
// of the frame, where the garment most likely is.
function centreMask(w, h) {
  const m = new Uint8Array(w * h);
  for (let y = Math.floor(h * 0.3); y < h * 0.7; y++) for (let x = Math.floor(w * 0.3); x < w * 0.7; x++) m[y * w + x] = 1;
  return m;
}
