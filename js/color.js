// Colour maths. Everything is done in OKLab / OKLCH because distances there
// track how different two colours look, which plain RGB does not.

export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return [128, 128, 128];
  const n = parseInt(m[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r, g, b) {
  const h = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return '#' + h(r) + h(g) + h(b);
}

const toLinear = (v) => {
  v /= 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};

const fromLinear = (v) => {
  v = Math.max(0, Math.min(1, v));
  return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
};

// Björn Ottosson's OKLab transform.
export function rgbToOklab(r, g, b) {
  const lr = toLinear(r), lg = toLinear(g), lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function oklabToRgb(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

// { l: 0..1, c: 0..~0.37, h: 0..360 }
export function hexToLch(hex) {
  const [L, a, b] = rgbToOklab(...hexToRgb(hex));
  const c = Math.hypot(a, b);
  let h = (Math.atan2(b, a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { l: L, c, h };
}

export function labDistance(hexA, hexB) {
  const a = rgbToOklab(...hexToRgb(hexA));
  const b = rgbToOklab(...hexToRgb(hexB));
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export const hueGap = (h1, h2) => {
  const d = Math.abs(h1 - h2) % 360;
  return d > 180 ? 360 - d : d;
};

// How much a colour behaves like a neutral in an outfit, 0 (loud) to 1 (grey).
// Pure greys are obvious. Navy, khaki, brown and olive are not grey, but people
// wear them as neutrals, so they get partial credit based on hue and chroma.
export function neutrality(hex) {
  const { l, c, h } = hexToLch(hex);
  if (c < 0.035) return 1;
  if (l < 0.22 || l > 0.95) return 1;
  let limit = 0.035;
  if (h >= 225 && h <= 290 && l < 0.45) limit = 0.1; // navy, dark denim
  else if (h >= 40 && h <= 110) limit = l < 0.5 ? 0.085 : 0.075; // brown, tan, khaki, cream
  else if (h > 110 && h <= 150 && l < 0.6) limit = 0.07; // olive
  if (c <= limit) return 1;
  return Math.max(0, 1 - (c - limit) / 0.06);
}

export const isNeutral = (hex) => neutrality(hex) >= 0.6;

const NAMES = [
  ['White', '#f5f4f0'], ['Cream', '#e9e0cc'], ['Beige', '#cdbb9c'], ['Khaki', '#b3a078'],
  ['Tan', '#b98d5f'], ['Brown', '#6b4630'], ['Dark brown', '#3f2a1f'], ['Black', '#1b1b1d'],
  ['Charcoal', '#3d3f44'], ['Grey', '#8c8e91'], ['Light grey', '#c9cacc'], ['Navy', '#1f2a44'], ['Navy', '#2c3852'],
  ['Blue', '#2f5d9e'], ['Denim blue', '#56779c'], ['Light blue', '#a9c4e2'], ['Teal', '#1f6f73'],
  ['Green', '#2f7d4f'], ['Olive', '#5f6340'], ['Sage', '#9aa88c'], ['Yellow', '#e2c044'],
  ['Mustard', '#c1952f'], ['Orange', '#d97a34'], ['Rust', '#a4502f'], ['Red', '#b8302f'],
  ['Burgundy', '#6a2230'], ['Pink', '#e3a6b4'], ['Purple', '#6c4a8a'], ['Lavender', '#b8a9d6'],
];

// A name says more about hue than about lightness: a dusty brown is not "grey",
// however close it is. So hue and chroma count for more here than in labDistance.
export function colorName(hex) {
  const lab = rgbToOklab(...hexToRgb(hex));
  let best = 'Grey', bestD = Infinity;
  for (const [name, ref] of NAMES) {
    const to = rgbToOklab(...hexToRgb(ref));
    const d = Math.hypot(lab[0] - to[0], 2.5 * (lab[1] - to[1]), 2.5 * (lab[2] - to[2]));
    if (d < bestD) { bestD = d; best = name; }
  }
  return best;
}

// Broad families used for the palette chart, so "navy" and "denim blue" sit together.
export function colorFamily(hex) {
  const { l, c, h } = hexToLch(hex);
  if (c < 0.035) return l > 0.85 ? 'White' : l < 0.3 ? 'Black' : 'Grey';
  if (h >= 40 && h <= 110 && c < 0.09) return l > 0.8 ? 'White' : l < 0.45 ? 'Brown' : 'Tan';
  // OKLCH hue angles: red sits near 30, yellow near 100, green 145, blue 260.
  if (h < 40 || h >= 345) return 'Red';
  if (h < 75) return l < 0.5 ? 'Brown' : 'Orange';
  if (h < 115) return 'Yellow';
  if (h < 170) return 'Green';
  if (h < 225) return 'Teal';
  if (h < 290) return 'Blue';
  return 'Purple';
}

// Shift a colour's lightness, for drawing shadows and highlights on sample art.
export function shade(hex, dl) {
  const [L, a, b] = rgbToOklab(...hexToRgb(hex));
  return rgbToHex(...oklabToRgb(Math.max(0, Math.min(1, L + dl)), a, b));
}
