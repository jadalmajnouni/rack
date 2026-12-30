// Clothes for pieces without a photo, lit like cloth on a table: no outlines,
// with folds, soft edges and a fine weave made by SVG lighting filters.
import { artFor } from './sample.js';

const mix=(h,t,k)=>{const p=x=>[1,3,5].map(i=>parseInt(x.slice(i,i+2),16));const a=p(h),b=p(t);return '#'+a.map((v,i)=>Math.round(v+(b[i]-v)*k).toString(16).padStart(2,'0')).join('')};
const dk=(h,k=.3)=>mix(h,'#0a0806',k),lt=(h,k=.2)=>mix(h,'#ffffff',k);
const filter=(seed,fold,grain,deep=9)=>`<filter id="f" x="-4%" y="-4%" width="108%" height="108%" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency="${fold}" numOctaves="3" seed="${seed}" result="n"/>
<feDiffuseLighting in="n" surfaceScale="${deep}" diffuseConstant="1.18" lighting-color="#fff" result="w"><feDistantLight azimuth="230" elevation="60"/></feDiffuseLighting>
<feGaussianBlur in="SourceAlpha" stdDeviation="5" result="b"/>
<feDiffuseLighting in="b" surfaceScale="4.5" diffuseConstant="1.16" lighting-color="#fff" result="e"><feDistantLight azimuth="235" elevation="60"/></feDiffuseLighting>
<feComposite in="SourceGraphic" in2="w" operator="arithmetic" k1="1" result="a"/>
<feComposite in="a" in2="e" operator="arithmetic" k1="1" result="c"/>
<feTurbulence type="fractalNoise" baseFrequency="${grain}" numOctaves="2" seed="${seed+3}" result="g"/>
<feColorMatrix in="g" values="0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 .9 0 0 0 -.36" result="g2"/>
<feBlend in="g2" in2="c" mode="soft-light" result="d"/>
<feComposite in="d" in2="SourceAlpha" operator="in"/></filter><filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3"/></filter>`;
const BODY='M152 50C168 62 232 62 248 50L292 64C320 74 332 94 338 124L374 336C376 348 371 354 361 356L329 361C321 362 316 358 314 349L287 206C286 262 288 330 291 396C291 406 286 411 277 411C226 415 174 415 123 411C114 411 109 406 109 396C112 330 114 262 113 206L86 349C84 358 79 362 71 361L39 356C29 354 24 348 26 336L62 124C68 94 80 74 108 64Z';
const TEE='M150 50C168 64 232 64 250 50L298 66C322 76 336 92 346 116L368 176C371 184 368 189 361 192L316 210C309 212 304 210 301 203L288 172C286 250 288 330 291 398C291 407 286 411 277 411C226 415 174 415 123 411C114 411 109 407 109 398C112 330 114 250 112 172L99 203C96 210 91 212 84 210L39 192C32 189 29 184 32 176L54 116C64 92 78 76 102 66Z';
const LEG='M134 34C178 40 222 40 266 34C274 120 288 280 292 442C292 449 288 453 281 453L222 455C215 455 211 451 210 444L201 168C200 162 200 162 199 168L190 444C189 451 185 455 178 455L119 453C112 453 108 449 108 442C112 280 126 120 134 34Z';
const soft=(d,c,o=.35,w=4)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" opacity="${o}" filter="url(#s)" stroke-linecap="round"/>`;
const line=(d,c,o=.5,w=1.2,x='')=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" opacity="${o}" stroke-linecap="round" ${x}/>`;
const arm=c=>soft('M112 200C108 160 104 120 100 84',c,.5,6)+soft('M288 200C292 160 296 120 300 84',c,.5,6);
const collar=(c,d)=>`<path d="M150 48C168 40 232 40 250 48C240 64 222 74 200 78C178 74 160 64 150 48Z" fill="${dk(d,.35)}"/><path d="M150 46L139 62L172 104L200 78C180 74 162 62 150 46ZM250 46L261 62L228 104L200 78C220 74 238 62 250 46Z" fill="${lt(c,.1)}"/>${line('M172 104L200 78L228 104',d,.6,1.4)}`;
const G={
 knit:c=>{const d=dk(c,.4);let r='';for(let x=112;x<290;x+=5)r+=`M${x} 380V412`;for(let i=0;i<7;i++)r+=`M${30+i*8} ${332+i}l-4 22M${370-i*8} ${332+i}l4 22`;
  return `<path d="${BODY}" fill="${c}"/><path d="${BODY}" fill="url(#k)" opacity=".5"/>${arm(d)}${line(r,d,.5,1.6)}${soft('M112 378C170 382 230 382 288 378',d,.5,3)}<path d="M150 48C162 80 238 80 250 48C234 41 166 41 150 48Z" fill="${dk(c,.55)}"/><path d="M150 47C166 70 234 70 250 47L263 56C244 92 156 92 137 56Z" fill="${dk(c,.08)}"/>${line("M137 56C156 92 244 92 263 56",d,.6)}`},
 shirt:c=>{const d=dk(c,.42);return `<path d="${BODY}" fill="${c}"/>${arm(d)}${line('M193 80V412M208 80V412',d,.35)}${soft('M210 90V410',d,.3,3)}${[110,160,210,260,310,360].map(y=>`<circle cx="200.5" cy="${y}" r="3.4" fill="#f6f3ec"/><circle cx="200.5" cy="${y+.8}" r="3.4" fill="none" stroke="${d}" stroke-width=".8" opacity=".6"/>`).join('')}${line('M232 152H270V188L251 198L232 188Z',d,.4)}${line('M31 326L82 334M369 326L318 334',d,.45)}${collar(c,d)}`},
 jacket:c=>{const d=dk(c,.45);return `<path d="${BODY}" fill="${c}"/>${arm(d)}${line('M200 80V412',dk(c,.7),.8,2.4)}${soft('M206 84V410',d,.45,5)}${['M128 176H180V226L154 236L128 226Z','M220 176H272V226L246 236L220 226Z','M126 296H182V362H126Z','M218 296H274V362H218Z'].map(p=>`<path d="${p}" fill="${lt(c,.05)}"/>${line(p,d,.55)}`).join('')}${line('M126 192H182M218 192H274M124 314H184M216 314H276',d,.6,1.4)}${[[154,185],[246,185],[154,306],[246,306]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="3.2" fill="${dk(c,.6)}"/>`).join('')}${collar(c,d)}`},
 tee:c=>{const d=dk(c,.35);return `<path d="${TEE}" fill="${c}"/>${soft('M112 176C108 140 104 110 102 84',d,.5,6)}${soft('M288 176C292 140 296 110 298 84',d,.5,6)}${line('M112 402C170 406 230 406 288 402M40 184L88 203M360 184L312 203',d,.4)}<path d="M148 49C160 82 240 82 252 49C234 42 166 42 148 49Z" fill="${dk(c,.42)}"/><path d="M148 48C166 74 234 74 252 48L261 54C240 88 160 88 139 54Z" fill="${lt(c,.04)}"/>${line("M139 54C160 88 240 88 261 54",d,.45)}`},
 jeans:c=>{const d=dk(c,.5),t='#b98c55';return `<path d="${LEG}" fill="${c}"/>${soft('M156 120C150 220 150 330 150 420M244 120C250 220 250 330 250 420',lt(c,.5),.05,30)}${soft('M200 90V170',d,.6,6)}${line('M133 56C178 61 222 61 267 56',d,.7,1.6)}${line('M200 60V120C200 134 194 142 184 146M206 60V132M137 62C142 90 160 98 178 62M263 62C258 90 240 98 222 62M110 444H190M210 444H290',t,.75,1.3,'stroke-dasharray="4 2.4"')}<circle cx="200" cy="47" r="4" fill="${t}"/>`},
 trouser:c=>{const d=dk(c,.4);return `<path d="${LEG}" fill="${c}"/>${soft('M162 62C156 180 152 320 150 450M238 62C244 180 248 320 250 450',d,.45,4)}${soft('M166 62C160 180 156 320 154 450',lt(c,.5),.4,3)}${soft('M200 90V170',d,.6,6)}${line('M133 58C178 63 222 63 267 58M200 60V150M142 64L132 122M258 64L268 122',d,.5)}<circle cx="200" cy="48" r="3.4" fill="${d}"/>`},
 boot:c=>{const d=dk(c,.6),one=`<path d="M62 22C92 14 132 14 154 22C154 58 160 86 186 98C228 112 292 118 324 140C338 150 340 164 338 172L60 172C52 130 66 80 62 22Z" fill="${c}"/><path d="M96 20H130C132 60 128 92 112 112C98 92 94 60 96 20Z" fill="${dk(c,.5)}"/>${soft('M186 98C210 118 232 126 262 124',lt(c,.5),.5,8)}${soft('M290 128C310 136 322 146 326 160',lt(c,.6),.5,7)}<path d="M56 168H342C344 176 342 182 336 182H124V192H60C54 184 54 176 56 168Z" fill="#1b1512"/>`;return `<g transform="translate(40 0)">${one}</g><g transform="translate(-24 50)">${one}</g>`},
 sneaker:c=>{const d=dk(c,.4),one=`<path d="M58 84C62 64 92 58 116 70C140 66 152 58 164 56C190 84 232 104 286 114C326 120 340 134 340 156L58 158C52 132 54 106 58 84Z" fill="${c}"/>${line('M158 66L184 84M172 78L198 96M188 90L214 106M206 100L232 116',d,.7,5)}${soft('M118 74C120 110 160 134 210 136',d,.4,4)}<path d="M54 152H342C346 166 342 178 332 178H64C54 178 52 164 54 152Z" fill="${lt(c,.5)}"/>${line('M54 154H341',d,.4)}`;return `<g transform="translate(38 -26)">${one}</g><g transform="translate(-22 26)">${one}</g>`},
 polo:c=>G.tee(c)+collar(c,dk(c,.42))+line('M192 82V150H208V82',dk(c,.5),.5)+[108,134].map(y=>`<circle cx="200" cy="${y}" r="3" fill="#f3f0ea"/>`).join(''),
 hoodie:c=>{const d=dk(c,.4);return `<path d="${BODY}" fill="${c}"/>${arm(d)}<path d="M132 74C126 32 166 12 200 12C234 12 274 32 268 74C252 104 222 116 200 122C178 116 148 104 132 74Z" fill="${lt(c,.05)}"/><path d="M156 62C160 38 180 30 200 30C220 30 240 38 244 62C236 86 216 98 200 104C184 98 164 86 156 62Z" fill="${dk(c,.5)}"/>${line('M182 108V178M218 108V170',lt(c,.6),.9,3)}${line('M150 282H250L274 366H126Z',d,.55)}${soft('M112 384H288',d,.5,3)}`},
 shorts:c=>{const d=dk(c,.42);return `<path d="M130 34C178 40 222 40 270 34L302 252C303 259 299 263 292 263L220 266C214 266 210 262 209 256L201 150C200 144 200 144 199 150L191 256C190 262 186 266 180 266L108 263C101 263 97 259 98 252Z" fill="${c}"/>${soft('M200 80V150',d,.6,6)}${line('M128 56C178 62 222 62 272 56M200 60V140M136 62L120 118M264 62L280 118M101 248H190M210 248H299',d,.5)}`},
 puffer:c=>{const d=dk(c,.75);return `<clipPath id="p"><path d="${BODY}"/></clipPath><path d="M144 60C146 30 160 22 200 22C240 22 254 30 256 60Z" fill="${c}"/><path d="${BODY}" fill="${c}"/><g clip-path="url(#p)">${[108,158,208,258,308,358].map(y=>soft(`M112 ${y}Q200 ${y+12} 288 ${y}`,d,.7,6)+soft(`M126 ${y+22}Q200 ${y+32} 274 ${y+22}`,lt(c,.45),.13,16)).join('')}${[130,180,230,280,325].map(y=>soft(`M20 ${y+4}L112 ${y+14}M380 ${y+4}L288 ${y+14}`,d,.7,5)).join('')}${arm(d)}</g>${line('M200 26V412',d,.9,2.4)}`},
 blazer:c=>{const d=dk(c,.5);return `<path d="${BODY}" fill="${c}"/>${arm(d)}<path d="M152 48C168 42 232 42 248 48L200 236Z" fill="${dk(c,.6)}"/><path d="M150 46L122 84L142 96L132 112L200 240L176 120ZM250 46L278 84L258 96L268 112L200 240L224 120Z" fill="${lt(c,.07)}"/>${line('M200 240V412M122 306H172M228 306H278M228 160H262',d,.7,1.6)}<circle cx="207" cy="262" r="4.4" fill="${d}"/><circle cx="207" cy="304" r="4.4" fill="${d}"/>`}
};

// Which drawing suits a garment type. Anything unknown keeps the simple one.
const KIND = { tee: 'tee', tank: 'tee', polo: 'polo', shirt: 'shirt', dressshirt: 'shirt', overshirt: 'shirt', sweater: 'knit', sweatshirt: 'knit', hoodie: 'hoodie', jacket: 'jacket', puffer: 'puffer', blazer: 'blazer', coat: 'blazer', jeans: 'jeans', chinos: 'trouser', trousers: 'trouser', joggers: 'trouser', shorts: 'shorts', sneakers: 'sneaker', runners: 'sneaker', boots: 'boot', loafers: 'boot' };
const VIEW = { boot: '0 0 400 250', sneaker: '0 0 400 250', jeans: '90 24 220 440', trouser: '90 24 220 440', shorts: '90 24 220 250', hoodie: '14 6 372 416', puffer: '14 16 372 406' };
// Real studio photos in the sample wardrobe. Credits: assets/sample/CREDITS.md
const STUDIO = { 'sample-brown-boots': 'assets/sample/brown-boots.webp', 'sample-white-sneakers': 'assets/sample/white-sneakers.webp' };

const cache = new Map();
export function clothUrl(kind, hex) {
  const key = kind + hex;
  if (!cache.has(key)) {
    const shoe = kind === 'boot' || kind === 'sneaker';
    const legs = kind === 'jeans' || kind === 'trouser';
    const defs = `<defs>${filter(4, shoe ? '.008 .02' : legs ? '.012 .004' : '.009 .006', kind === 'knit' ? 0.35 : 0.8, shoe ? 2.5 : 6)}<pattern id="k" width="6" height="7" patternUnits="userSpaceOnUse"><path d="M0 0L3 4L6 0M0 7L3 11L6 7" fill="none" stroke="${dk(hex, 0.5)}" stroke-width="1.1"/></pattern></defs>`;
    const view = VIEW[kind] || '14 34 372 388';
    const [, , w, h] = view.split(' ');
    cache.set(key, 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" width="${w * 2}" height="${h * 2}">${defs}<g filter="url(#f)">${G[kind](hex)}</g></svg>`));
  }
  return cache.get(key);
}

export function studioPic(item) {
  if (item.img) return item.img;
  return STUDIO[item.id] || (KIND[item.type] ? clothUrl(KIND[item.type], item.hex) : artFor(item));
}

// The next look, going round at either end.
export const stepLook = (at, count, by) => (count ? (((at + by) % count) + count) % count : 0);
