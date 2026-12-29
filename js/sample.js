// A sample wardrobe, drawn in code, so the app can be tried without photos
// and no real person's clothes end up in the repository.

import { shade } from './color.js';
import { TYPES } from './catalog.js';

const LONG = 'M68 26L132 26L180 50L193 172L167 177L151 92L151 208L49 208L49 92L33 177L7 172L20 50Z';
const SHORT = 'M62 26Q100 46 138 26L186 54L168 96L146 82L146 206L54 206L54 82L32 96L14 54Z';
const LEGS = 'M56 12L144 12L160 228L113 228L100 74L87 228L40 228Z';

// Each drawing: [width, height, (colour, dark, light) => svg body]
const ART = {
  tee: [200, 220, (c, d) => `
    <path d="${SHORT}" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M62 26Q100 46 138 26Q100 60 62 26Z" fill="${d}"/>
    <path d="M54 196H146" stroke="${d}" stroke-width="1.5" opacity=".6"/>`],
  polo: [200, 220, (c, d, l) => `
    <path d="${SHORT}" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M100 40V92" stroke="${d}" stroke-width="9" opacity=".35"/>
    <path d="M66 24L100 42L80 62ZM134 24L100 42L120 62Z" fill="${l}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="100" cy="60" r="2.5" fill="${d}"/><circle cx="100" cy="78" r="2.5" fill="${d}"/>`],
  shirt: [200, 220, (c, d, l) => `
    <path d="${LONG}" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M100 44V208" stroke="${d}" stroke-width="1.5"/>
    <path d="M68 26L100 44L82 66ZM132 26L100 44L118 66Z" fill="${l}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <rect x="116" y="88" width="24" height="26" rx="2" fill="none" stroke="${d}" stroke-width="1.5"/>
    ${[66, 96, 126, 156, 186].map((y) => `<circle cx="100" cy="${y}" r="2.4" fill="${l}" stroke="${d}"/>`).join('')}`],
  sweater: [200, 220, (c, d) => `
    <path d="${LONG}" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M68 26Q100 50 132 26Q100 64 68 26Z" fill="${d}"/>
    <path d="M49 194H151V208H49ZM8 160L34 165L33 177L7 172ZM192 160L166 165L167 177L193 172Z" fill="${d}" opacity=".45"/>
    ${[64, 82, 100, 118, 136].map((x) => `<path d="M${x} 62V192" stroke="${d}" stroke-width="1.2" stroke-dasharray="3 6" opacity=".5"/>`).join('')}`],
  hoodie: [200, 232, (c, d) => `
    <path d="M64 44Q62 6 100 6Q138 6 136 44L100 60Z" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <path d="${LONG}" transform="translate(0 16)" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M70 44Q100 20 130 44Q100 78 70 44Z" fill="${d}"/>
    <path d="M70 160H130L138 204H62Z" fill="none" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M92 62V104M108 62V98" stroke="${d}" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M49 212H151V224H49Z" fill="${d}" opacity=".45"/>`],
  jeans: [200, 240, (c, d, l) => `
    <path d="${LEGS}" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M56 12H144L146 28H54Z" fill="${d}" opacity=".5"/>
    <path d="M100 28V70M58 34Q70 58 88 30M142 34Q130 58 112 30" fill="none" stroke="#c89b5a" stroke-width="1.6" stroke-dasharray="4 3"/>
    <path d="M62 80Q56 150 54 220M138 80Q144 150 146 220" stroke="${l}" stroke-width="10" opacity=".25" fill="none" stroke-linecap="round"/>`],
  chinos: [200, 240, (c, d) => `
    <path d="${LEGS}" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M56 12H144L146 26H54Z" fill="${d}" opacity=".4"/>
    <path d="M100 26V70M62 30L52 62M138 30L148 62" fill="none" stroke="${d}" stroke-width="1.5"/>`],
  trousers: [200, 240, (c, d) => `
    <path d="${LEGS}" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M56 12H144L146 26H54Z" fill="${d}" opacity=".4"/>
    <path d="M100 26V70M72 30L64 226M128 30L136 226" fill="none" stroke="${d}" stroke-width="1.5" opacity=".7"/>`],
  shorts: [200, 150, (c, d) => `
    <path d="M52 12L148 12L168 132L109 132L100 70L91 132L32 132Z" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M52 12H148L150 26H50Z" fill="${d}" opacity=".4"/>
    <path d="M100 26V70M60 30L48 60M140 30L152 60M34 122H90M110 122H166" fill="none" stroke="${d}" stroke-width="1.5"/>`],
  jacket: [200, 220, (c, d, l) => `
    <path d="${LONG}" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M68 26L132 26L124 46L100 40L76 46Z" fill="${d}"/>
    <path d="M100 40V208" stroke="${l}" stroke-width="3" stroke-dasharray="2 3"/>
    <path d="M60 100H88V128H60ZM112 100H140V128H112ZM60 110H88M112 110H140" fill="none" stroke="${d}" stroke-width="1.8"/>
    <path d="M49 196H151V208H49Z" fill="${d}" opacity=".45"/>`],
  puffer: [200, 220, (c, d, l) => `
    <path d="${LONG}" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M70 26L130 26L126 14Q100 4 74 14Z" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M100 26V208" stroke="${d}" stroke-width="2.5"/>
    ${[66, 100, 134, 168].map((y) => `<path d="M49 ${y}Q75 ${y + 8} 100 ${y}Q125 ${y + 8} 151 ${y}" fill="none" stroke="${d}" stroke-width="1.8"/><path d="M52 ${y + 12}Q75 ${y + 18} 96 ${y + 12}" fill="none" stroke="${l}" stroke-width="5" opacity=".18" stroke-linecap="round"/>`).join('')}`],
  blazer: [200, 230, (c, d, l) => `
    <path d="M68 26L132 26L180 50L193 180L167 185L151 92L154 218L46 218L49 92L33 185L7 180L20 50Z" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M68 26L100 120L84 60L72 64ZM132 26L100 120L116 60L128 64Z" fill="${l}" stroke="${d}" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M100 120V218M58 160H84M116 160H142" stroke="${d}" stroke-width="1.8"/>
    <circle cx="106" cy="138" r="3" fill="${d}"/><circle cx="106" cy="162" r="3" fill="${d}"/>`],
  coat: [200, 270, (c, d, l) => `
    <path d="M68 26L132 26L180 50L193 190L167 195L152 92L158 260L42 260L48 92L33 195L7 190L20 50Z" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M68 26L100 104L82 56L70 60ZM132 26L100 104L118 56L130 60Z" fill="${l}" stroke="${d}" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M100 104V260M56 176L82 172M144 176L118 172" stroke="${d}" stroke-width="1.8"/>
    ${[124, 156, 188].map((y) => `<circle cx="108" cy="${y}" r="3.2" fill="${d}"/>`).join('')}`],
  sneakers: [220, 120, (c, d, l) => {
    const one = `<path d="M18 78L18 42Q30 30 48 38L72 36Q98 40 122 58L168 68Q186 72 186 84L18 84Z" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M70 40L86 56M82 42L98 60M94 48L110 64" stroke="${d}" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M18 62Q40 70 60 60" fill="none" stroke="${d}" stroke-width="1.6"/>
      <rect x="14" y="82" width="176" height="14" rx="7" fill="${l}" stroke="${d}" stroke-width="2"/>`;
    return `<g transform="translate(20 -8)" opacity=".92">${one}</g><g transform="translate(0 16)">${one}</g>`;
  }],
  boots: [220, 150, (c, d) => {
    const one = `<path d="M30 102L32 14L84 14L86 62Q116 68 152 80Q182 88 182 104Z" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M84 30L66 34M85 44L67 48M86 58L70 62" stroke="${d}" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M26 102H186V112H70V118H26Z" fill="${d}"/>`;
    return `<g transform="translate(22 -6)" opacity=".92">${one}</g><g transform="translate(0 24)">${one}</g>`;
  }],
  loafers: [220, 110, (c, d) => {
    const one = `<path d="M20 74Q16 46 36 42Q62 54 90 46Q126 50 164 64Q186 70 186 82L20 82Z" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M84 48Q96 60 88 78M92 52L116 56L112 70" fill="none" stroke="${d}" stroke-width="2"/>
      <path d="M16 80H190V88H62V92H16Z" fill="${d}"/>`;
    return `<g transform="translate(20 -8)" opacity=".92">${one}</g><g transform="translate(0 14)">${one}</g>`;
  }],
  watch: [120, 220, (c, d) => `
    <path d="M42 6H78L82 84H38ZM38 136H82L78 214H42Z" fill="${c}" stroke="${d}" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="60" cy="110" r="36" fill="#d4d6d9" stroke="#75787d" stroke-width="2"/>
    <circle cx="60" cy="110" r="28" fill="#fbfaf7" stroke="#75787d"/>
    <path d="M60 110V90M60 110L74 118" stroke="#222" stroke-width="3" stroke-linecap="round"/>`],
};

const urls = new Map();
export function artUrl(kind, hex) {
  const key = kind + hex;
  if (!urls.has(key)) {
    const [w, h, draw] = ART[kind] || ART.tee;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${draw(hex, shade(hex, -0.2), shade(hex, 0.12))}</svg>`;
    urls.set(key, 'data:image/svg+xml,' + encodeURIComponent(svg));
  }
  return urls.get(key);
}

export const hasArt = (kind) => kind in ART;

// Which drawing stands in for a garment type that has no photo.
const ART_FOR = {
  tee: 'tee', tank: 'tee', polo: 'polo', shirt: 'shirt', dressshirt: 'shirt', sweater: 'sweater',
  sweatshirt: 'sweater', hoodie: 'hoodie', jeans: 'jeans', chinos: 'chinos', trousers: 'trousers',
  joggers: 'chinos', shorts: 'shorts', jacket: 'jacket', overshirt: 'shirt', blazer: 'blazer',
  coat: 'coat', puffer: 'puffer', sneakers: 'sneakers', runners: 'sneakers', boots: 'boots',
  loafers: 'loafers', dress: 'loafers', sandals: 'loafers', watch: 'watch',
};
export const artFor = (item) => artUrl(item.art || ART_FOR[item.type] || 'tee', item.hex);

const piece = (id, name, category, type, hex, price, extra = {}) => ({
  id: 'sample-' + id,
  name,
  category,
  type,
  hex,
  price,
  formality: TYPES[category][type].formality,
  warmth: TYPES[category][type].warmth,
  sample: true,
  added: 0,
  ...extra,
});

export const SAMPLE_ITEMS = [
  piece('white-tee', 'White T-shirt', 'top', 'tee', '#f1f0eb', 18),
  piece('black-tee', 'Black T-shirt', 'top', 'tee', '#1e1e21', 18),
  piece('navy-tee', 'Navy T-shirt', 'top', 'tee', '#242e49', 20),
  piece('green-polo', 'Green polo', 'top', 'polo', '#2f6b4a', 45),
  piece('blue-oxford', 'Light blue Oxford shirt', 'top', 'shirt', '#a8c1de', 60),
  piece('rust-sweater', 'Rust sweater', 'top', 'sweater', '#a9512f', 75),
  piece('grey-hoodie', 'Grey hoodie', 'top', 'hoodie', '#9c9ea2', 55),
  piece('mustard-tee', 'Mustard T-shirt', 'top', 'tee', '#c4972f', 22),
  piece('blue-jeans', 'Dark blue jeans', 'bottom', 'jeans', '#2a3852', 80),
  piece('black-jeans', 'Black jeans', 'bottom', 'jeans', '#1f1f22', 80),
  piece('khaki-chinos', 'Khaki chinos', 'bottom', 'chinos', '#b6a57f', 65),
  piece('navy-shorts', 'Navy shorts', 'bottom', 'shorts', '#29334d', 35),
  piece('olive-jacket', 'Olive field jacket', 'outer', 'jacket', '#5c6141', 120),
  piece('black-puffer', 'Black puffer', 'outer', 'puffer', '#1c1c1f', 150),
  piece('white-sneakers', 'White sneakers', 'shoes', 'sneakers', '#efeee9', 90),
  piece('brown-boots', 'Brown leather boots', 'shoes', 'boots', '#5e3e29', 160),
  piece('watch', 'Leather strap watch', 'accessory', 'watch', '#6a4630', 110),
];

// A few weeks of made-up history so the insights have something to show.
export function sampleWears(today = new Date()) {
  const day = (n) => {
    const d = new Date(today);
    d.setDate(d.getDate() - n);
    return d.toISOString().slice(0, 10);
  };
  const w = (n, ...ids) => ({ id: 'sample-wear-' + n, date: day(n), items: ids.map((i) => 'sample-' + i) });
  return [
    w(1, 'white-tee', 'blue-jeans', 'white-sneakers'),
    w(2, 'grey-hoodie', 'black-jeans', 'white-sneakers'),
    w(4, 'blue-oxford', 'khaki-chinos', 'brown-boots'),
    w(5, 'white-tee', 'blue-jeans', 'olive-jacket', 'white-sneakers'),
    w(7, 'navy-tee', 'khaki-chinos', 'white-sneakers'),
    w(8, 'rust-sweater', 'blue-jeans', 'brown-boots'),
    w(10, 'grey-hoodie', 'blue-jeans', 'black-puffer', 'white-sneakers'),
    w(12, 'white-tee', 'navy-shorts', 'white-sneakers'),
    w(13, 'black-tee', 'blue-jeans', 'white-sneakers'),
    w(16, 'blue-oxford', 'blue-jeans', 'brown-boots'),
    w(19, 'white-tee', 'black-jeans', 'olive-jacket', 'white-sneakers'),
  ];
}
