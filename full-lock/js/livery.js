// Everything that ends up as paint: base colours, one-tap designs, decals and body details, drawn on the livery atlas.
import * as THREE from '../vendor/three.module.min.js';
import { ATLAS, CHARTS, chartPx, roundPoly, profile } from './carbody.js';
import { TAU, clamp, lerp, mix, luma, rng, alpha } from './util.js';

const P = ATLAS.ppm;

export const FINISHES = {
  gloss: { name: 'Gloss', rough: 0.34, metal: 0.0, coat: 1, price: 0 },
  metallic: { name: 'Metallic', rough: 0.36, metal: 0.62, coat: 1, price: 600 },
  satin: { name: 'Satin', rough: 0.46, metal: 0.35, coat: 0.12, price: 900 },
  matte: { name: 'Matte', rough: 0.82, metal: 0.0, coat: 0, price: 900 },
  pearl: { name: 'Pearl', rough: 0.3, metal: 0.45, coat: 1, sheen: 1, price: 1500 },
  chrome: { name: 'Chrome', rough: 0.07, metal: 1, coat: 0.3, price: 4000 },
};

export const FONTS = {
  race: { name: 'Race', css: "italic 900 100px 'Barlow Condensed'" },
  sprint: { name: 'Sprint', css: "400 100px 'Racing Sans One'" },
  brush: { name: 'Marker', css: "400 100px 'Permanent Marker'" },
  army: { name: 'Stencil', css: "400 100px 'Black Ops One'" },
  dela: { name: 'Heavy', css: "400 100px 'Dela Gothic One'" },
  poster: { name: 'Poster', css: "400 100px 'Anton'" },
  neon: { name: 'Neon', css: "400 100px 'Monoton'" },
  pixel: { name: 'Pixel', css: "400 100px 'Press Start 2P'" },
};

// ---------- decal shapes, all drawn inside a unit box centred on 0,0 (y down) ----------
const pathOf = (pts) => (c) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
const starPts = (n, r0, r1, rot = -Math.PI / 2) => Array.from({ length: n * 2 }, (_, i) => { const a = rot + i / (n * 2) * TAU, r = i % 2 ? r1 : r0; return [Math.cos(a) * r, Math.sin(a) * r]; });
const glyph = (ch) => (c) => { c.save(); c.scale(0.01, 0.01); c.font = "900 92px 'FL Kanji','Dela Gothic One','Hiragino Sans','Yu Gothic','Noto Sans JP','Noto Sans CJK JP',sans-serif"; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ch, 0, 4); c.restore(); };

export const SHAPES = {
  block: { name: 'Block', d: (c) => c.fillRect(-0.5, -0.5, 1, 1) },
  slash: { name: 'Slash', d: pathOf([[-0.5, 0.5], [-0.2, -0.5], [0.5, -0.5], [0.2, 0.5]]) },
  twin: { name: 'Twin slash', d: (c) => { pathOf([[-0.5, 0.5], [-0.25, -0.5], [-0.02, -0.5], [-0.27, 0.5]])(c); pathOf([[-0.05, 0.5], [0.2, -0.5], [0.5, -0.5], [0.25, 0.5]])(c); } },
  wedge: { name: 'Wedge', d: pathOf([[-0.5, 0.12], [0.5, -0.5], [0.5, 0.5]]) },
  tri: { name: 'Triangle', d: pathOf([[0, -0.46], [0.5, 0.42], [-0.5, 0.42]]) },
  disc: { name: 'Circle', d: (c) => { c.beginPath(); c.arc(0, 0, 0.5, 0, TAU); c.fill(); } },
  ring: { name: 'Ring', d: (c) => { c.beginPath(); c.arc(0, 0, 0.5, 0, TAU); c.arc(0, 0, 0.36, 0, TAU, true); c.fill(); } },
  dome: { name: 'Half', d: (c) => { c.beginPath(); c.arc(0, 0.25, 0.5, Math.PI, 0); c.closePath(); c.fill(); } },
  star: { name: 'Star', d: pathOf(starPts(5, 0.5, 0.2)) },
  burst: { name: 'Burst', d: pathOf(starPts(14, 0.5, 0.36)) },
  bolt: { name: 'Bolt', d: pathOf([[0.12, -0.5], [-0.3, 0.08], [-0.03, 0.08], [-0.14, 0.5], [0.3, -0.1], [0.03, -0.1], [0.24, -0.5]]) },
  chev: { name: 'Chevrons', d: (c) => { for (let i = 0; i < 3; i++) { const x = -0.5 + i * 0.32; pathOf([[x, -0.4], [x + 0.18, -0.4], [x + 0.36, 0], [x + 0.18, 0.4], [x, 0.4], [x + 0.18, 0]])(c); } } },
  arrow: { name: 'Arrow', d: pathOf([[-0.5, -0.14], [0.08, -0.14], [0.08, -0.4], [0.5, 0], [0.08, 0.4], [0.08, 0.14], [-0.5, 0.14]]) },
  flame: { name: 'Flame', d: (c) => { c.beginPath(); c.moveTo(-0.5, 0.3); c.bezierCurveTo(-0.3, 0.36, 0.1, 0.4, 0.5, 0.22); c.bezierCurveTo(0.25, 0.26, 0.14, 0.16, 0.2, 0.1); c.bezierCurveTo(0.3, 0.12, 0.38, 0.06, 0.42, -0.02); c.bezierCurveTo(0.2, 0.06, 0.02, 0, 0.1, -0.1); c.bezierCurveTo(0.18, -0.08, 0.28, -0.14, 0.34, -0.26); c.bezierCurveTo(0.1, -0.16, -0.05, -0.12, -0.1, -0.22); c.bezierCurveTo(-0.04, -0.24, 0.04, -0.3, 0.08, -0.4); c.bezierCurveTo(-0.15, -0.3, -0.35, -0.3, -0.5, -0.34); c.closePath(); c.fill(); } },
  tribal: { name: 'Blade', d: (c) => { c.beginPath(); c.moveTo(-0.5, 0.1); c.bezierCurveTo(-0.2, -0.3, 0.2, -0.3, 0.5, -0.36); c.bezierCurveTo(0.25, -0.2, 0.12, -0.12, 0.02, -0.02); c.bezierCurveTo(0.2, -0.08, 0.32, -0.06, 0.46, -0.1); c.bezierCurveTo(0.24, 0.04, 0.1, 0.1, -0.02, 0.2); c.bezierCurveTo(0.08, 0.18, 0.2, 0.2, 0.3, 0.24); c.bezierCurveTo(0, 0.38, -0.3, 0.36, -0.5, 0.1); c.fill(); } },
  claw: { name: 'Claw', d: (c) => { for (let i = 0; i < 4; i++) { const x = -0.38 + i * 0.25, k = i === 0 || i === 3 ? 0.8 : 1; c.beginPath(); c.moveTo(x + 0.16, -0.5 * k); c.quadraticCurveTo(x + 0.06, 0, x - 0.1, 0.5 * k); c.quadraticCurveTo(x - 0.04, 0, x + 0.16, -0.5 * k); c.fill(); } } },
  splat: { name: 'Splat', d: (c) => { const r = rng(7); c.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * TAU, q = 0.27 + (i % 2 ? 0.02 + r() * 0.2 : -0.02); const x = Math.cos(a) * q, y = Math.sin(a) * q; if (i) c.quadraticCurveTo(Math.cos(a - 0.08) * 0.24, Math.sin(a - 0.08) * 0.24, x, y); else c.moveTo(x, y); } c.fill(); for (let i = 0; i < 14; i++) { const a = r() * TAU, d = 0.36 + r() * 0.13; c.beginPath(); c.arc(Math.cos(a) * d, Math.sin(a) * d, 0.008 + r() * 0.03, 0, TAU); c.fill(); } } },
  brush: { name: 'Brush', d: (c) => { const r = rng(3); for (let i = 0; i < 26; i++) { const y = -0.42 + i * 0.033, a = r() * 0.16, b = r() * 0.22; c.fillRect(-0.5 + a * (i % 3 ? 0.5 : 1), y, 1 - a - b, 0.03 + r() * 0.012); } } },
  check: { name: 'Checker', d: (c) => { for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) c.fillRect(-0.5 + i / 8, -0.25 + j / 8, 0.127, 0.127); } },
  dots: { name: 'Halftone', d: (c) => { for (let i = 0; i < 12; i++) for (let j = 0; j < 10; j++) { const x = -0.46 + i * 0.083 + (j % 2) * 0.04, r = 0.04 * (1 - i / 12); c.beginPath(); c.arc(x, -0.45 + j * 0.1, r, 0, TAU); c.fill(); } } },
  speed: { name: 'Speed lines', d: (c) => { const r = rng(11); for (let i = 0; i < 9; i++) { const y = -0.46 + i * 0.112, l = 0.45 + r() * 0.55; pathOf([[0.5, y], [0.5 - l, y + 0.026], [0.5, y + 0.052]])(c); } } },
  hex: { name: 'Hex mesh', d: (c) => { for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const x = -0.42 + i * 0.165 + (j % 2) * 0.082, y = -0.4 + j * 0.146, r = 0.075; c.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + Math.PI / 6; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.closePath(); c.fill(); } } },
  shards: { name: 'Shards', d: (c) => { for (const t of [[[-0.5, 0.2], [-0.1, -0.5], [0.02, 0.1]], [[0.0, -0.4], [0.5, -0.3], [0.1, 0.06]], [[-0.3, 0.28], [0.12, 0.14], [0.02, 0.5]], [[0.16, 0.1], [0.5, -0.16], [0.4, 0.36]]]) pathOf(t)(c); } },
  sakura: { name: 'Sakura', d: (c) => { for (let i = 0; i < 5; i++) { c.save(); c.rotate(i / 5 * TAU); c.beginPath(); c.moveTo(0, -0.04); c.bezierCurveTo(-0.26, -0.2, -0.16, -0.46, -0.05, -0.5); c.lineTo(0, -0.42); c.lineTo(0.05, -0.5); c.bezierCurveTo(0.16, -0.46, 0.26, -0.2, 0, -0.04); c.fill(); c.restore(); } } },
  wave: { name: 'Wave', d: (c) => { for (let k = 0; k < 3; k++) { const y = -0.3 + k * 0.28; c.beginPath(); c.moveTo(-0.5, y + 0.1); for (let i = 0; i < 4; i++) { const x = -0.5 + i * 0.25; c.quadraticCurveTo(x + 0.06, y - 0.12, x + 0.16, y); c.quadraticCurveTo(x + 0.2, y + 0.06, x + 0.25, y + 0.1); } c.lineTo(0.5, y + 0.17); for (let i = 3; i >= 0; i--) { const x = -0.5 + i * 0.25; c.quadraticCurveTo(x + 0.16, y + 0.16, x + 0.1, y + 0.06); c.quadraticCurveTo(x + 0.05, y + 0.06, x, y + 0.17); } c.fill(); } } },
  crown: { name: 'Crown', d: pathOf([[-0.5, -0.24], [-0.24, 0.04], [0, -0.36], [0.24, 0.04], [0.5, -0.24], [0.38, 0.34], [-0.38, 0.34]]) },
  heart: { name: 'Heart', d: (c) => { c.beginPath(); c.moveTo(0, 0.44); c.bezierCurveTo(-0.7, -0.02, -0.42, -0.56, 0, -0.2); c.bezierCurveTo(0.42, -0.56, 0.7, -0.02, 0, 0.44); c.fill(); } },
  spade: { name: 'Spade', d: (c) => { c.beginPath(); c.moveTo(0, -0.5); c.bezierCurveTo(0.1, -0.24, 0.46, -0.1, 0.42, 0.16); c.bezierCurveTo(0.38, 0.34, 0.12, 0.32, 0.05, 0.18); c.quadraticCurveTo(0.06, 0.4, 0.18, 0.48); c.lineTo(-0.18, 0.48); c.quadraticCurveTo(-0.06, 0.4, -0.05, 0.18); c.bezierCurveTo(-0.12, 0.32, -0.38, 0.34, -0.42, 0.16); c.bezierCurveTo(-0.46, -0.1, -0.1, -0.24, 0, -0.5); c.fill(); } },
  paw: { name: 'Paw', d: (c) => { c.beginPath(); c.ellipse(0, 0.2, 0.25, 0.21, 0, 0, TAU); c.fill(); for (const [x, y] of [[-0.33, -0.06], [-0.13, -0.27], [0.13, -0.27], [0.33, -0.06]]) { c.beginPath(); c.ellipse(x, y, 0.095, 0.13, x * 0.6, 0, TAU); c.fill(); } } },
  touge: { name: '峠', d: glyph('峠') }, run: { name: '走', d: glyph('走') }, dragon: { name: '龍', d: glyph('龍') }, wind: { name: '風', d: glyph('風') }, extreme: { name: '極', d: glyph('極') }, flash: { name: '閃', d: glyph('閃') },
};

// Invented sponsors. [background, ink, font key, text, extra shape]
export const SPONSORS = {
  fulllock: { name: 'Full Lock', bg: '#e0102c', ink: '#ffffff', f: 'race', t: 'FULL LOCK', skew: 1 },
  hoshi: { name: 'Hoshi Tyres', bg: '#ffd400', ink: '#111214', f: 'poster', t: 'HOSHI', sub: 'TYRES' },
  raijin: { name: 'Raijin Turbo', bg: null, ink: '#1c49d8', f: 'sprint', t: 'RAIJIN', mark: 'bolt' },
  kansei: { name: 'Kansei Oil', bg: '#0c7a43', ink: '#ffffff', f: 'dela', t: 'KANSEI', sub: 'MOTOR OIL' },
  boost: { name: 'Boostlab', bg: '#111214', ink: '#ff5a1f', f: 'army', t: 'BOOSTLAB' },
  tofu: { name: 'Night Tofu', bg: '#ffffff', ink: '#111214', f: 'brush', t: 'Night Tofu', round: 1 },
  neko: { name: 'Neko Garage', bg: '#f7a1c4', ink: '#5b1136', f: 'sprint', t: 'NEKO GARAGE', mark: 'paw' },
  grip: { name: 'Gripworks', bg: '#e9e9ea', ink: '#d41125', f: 'race', t: 'GRIPWORKS', skew: 1 },
  octane: { name: 'Octane Cola', bg: '#b3121d', ink: '#fff4dc', f: 'brush', t: 'Octane Cola', round: 1 },
  slide: { name: 'Slide Co', bg: '#6a2bd9', ink: '#ffffff', f: 'poster', t: 'SLIDE CO.' },
};

function drawSponsor(c, sp) { // fills a 1 x 0.32 box
  const H = 0.32;
  if (sp.bg) {
    c.fillStyle = sp.bg; c.beginPath();
    if (sp.skew) { c.moveTo(-0.5, H / 2); c.lineTo(-0.44, -H / 2); c.lineTo(0.5, -H / 2); c.lineTo(0.44, H / 2); }
    else if (sp.round) c.roundRect(-0.5, -H / 2, 1, H, H / 2);
    else c.rect(-0.5, -H / 2, 1, H);
    c.closePath(); c.fill();
  }
  c.fillStyle = sp.ink; c.save(); c.scale(0.01, 0.01); c.font = FONTS[sp.f].css; c.textAlign = 'center'; c.textBaseline = 'middle';
  const left = sp.mark ? 20 : 0, w = c.measureText(sp.t).width, room = 86 - left, h = sp.sub ? 17 : 23, k = Math.min(room / w, h / 72);
  c.save(); c.translate(left / 2, sp.sub ? -5 : 1.2); c.scale(k, k); c.fillText(sp.t, 0, 0); c.restore();
  if (sp.sub) { c.font = "700 100px 'Barlow Condensed'"; const w2 = c.measureText(sp.sub).width, k2 = Math.min(0.085, 80 / w2); c.save(); c.translate(0, 9.5); c.scale(k2, k2); c.fillText(sp.sub, 0, 0); c.restore(); }
  c.restore();
  if (sp.mark) { c.save(); c.translate(-0.38, 0); c.scale(0.22, 0.22); SHAPES[sp.mark].d(c); c.restore(); }
}

const imgCache = new Map();
export function loadImage(src) {
  let e = imgCache.get(src);
  if (!e) { e = { img: new Image(), ready: false }; e.done = new Promise((res) => { e.img.onload = () => { e.ready = true; res(true); }; e.img.onerror = () => res(false); }); e.img.src = src; imgCache.set(src, e); }
  return e;
}

// Draws one decal in unit space with its own colours.
export function drawDecal(c, d) {
  c.globalAlpha = d.o ?? 1;
  if (d.k === 'shape') { c.fillStyle = d.c; SHAPES[d.id]?.d(c); }
  else if (d.k === 'spon') { const sp = SPONSORS[d.id]; if (sp) drawSponsor(c, d.c ? { ...sp, ink: d.c } : sp); }
  else if (d.k === 'text') {
    c.save(); c.scale(0.01, 0.01); c.font = (FONTS[d.f] ?? FONTS.race).css; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (d.ol) { c.strokeStyle = d.ol; c.lineWidth = 14; c.lineJoin = 'round'; c.strokeText(d.t, 0, 4); }
    c.fillStyle = d.c; c.fillText(d.t, 0, 4); c.restore();
  } else if (d.k === 'num') {
    c.fillStyle = d.bg ?? '#ffffff'; c.beginPath(); c.arc(0, 0, 0.5, 0, TAU); c.fill();
    c.save(); c.scale(0.01, 0.01); c.font = FONTS[d.f ?? 'race'].css; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = d.c; const w = c.measureText(d.t).width, k = Math.min(0.84, 76 / w); c.scale(k, k); c.fillText(d.t, -2, 7); c.restore();
  } else if (d.k === 'img') { const e = loadImage(d.src); if (e.ready) { const r = e.img.height / e.img.width; c.drawImage(e.img, -0.5, -r / 2, 1, r); } }
  c.globalAlpha = 1;
}
// Approximate half-extents of a decal in its own unit space, for hit testing and the selection box.
const measureCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
export function decalBox(d) {
  if (d.k === 'spon') return [0.5, 0.16];
  if (d.k === 'text') { measureCtx.font = (FONTS[d.f] ?? FONTS.race).css; return [Math.max(0.12, measureCtx.measureText(d.t || ' ').width / 200), 0.42]; }
  if (d.k === 'img') { const e = loadImage(d.src); return [0.5, e.ready ? e.img.height / e.img.width / 2 : 0.5]; }
  if (d.k === 'shape' && d.id === 'check') return [0.5, 0.25];
  return [0.5, 0.5];
}

// ---------- one-tap designs ----------
// `v` gives metre-space drawing on each panel: v.side(fn), v.top(fn), v.front(fn), v.rear(fn).
// In side and top views x runs from the nose (0) to the tail (L); y is height, or distance from the centre line.
const poly = (c, pts) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
export const DESIGNS = {
  none: { name: 'Solid', n: 1, d: () => {} },
  twin: { name: 'Twin Stripes', n: 2, d: (v, L, W, H, c) => {
    const f = (x, a, b) => { x.fillStyle = c[1]; for (const s of [1, -1]) x.fillRect(a, s > 0 ? 0.07 : -0.33, b - a, 0.26); };
    v.top((x) => f(x, 0, L)); for (const k of ['front', 'rear']) v[k]((x) => { x.fillStyle = c[1]; for (const s of [1, -1]) x.fillRect(s > 0 ? 0.07 : -0.33, 0, 0.26, H); });
    v.side((x) => { x.fillStyle = c[1]; x.fillRect(L * 0.22, 0.235, L * 0.56, 0.05); }); } },
  panda: { name: 'Panda', n: 2, d: (v, L, W, H, c) => {
    const y = 0.52; v.side((x) => { x.fillStyle = c[1]; x.fillRect(0, 0, L, y); x.fillRect(0, y + 0.025, L, 0.018); });
    for (const k of ['front', 'rear']) v[k]((x) => { x.fillStyle = c[1]; x.fillRect(-W, 0, W * 2, y); });  } },
  sweep: { name: 'Sweep', n: 3, d: (v, L, W, H, c) => {
    v.side((x) => { x.fillStyle = c[1]; x.beginPath(); x.moveTo(0, 0); x.lineTo(L * 0.1, 0.62); x.bezierCurveTo(L * 0.4, 0.42, L * 0.6, 0.34, L, H * 1.1); x.lineTo(L, 0); x.fill();
      x.strokeStyle = c[2]; x.lineWidth = 0.055; x.beginPath(); x.moveTo(L * 0.09, 0.68); x.bezierCurveTo(L * 0.4, 0.48, L * 0.58, 0.4, L * 0.98, H * 1.12); x.stroke(); });
    v.top((x) => { x.fillStyle = c[1]; x.beginPath(); x.moveTo(L, -W); x.lineTo(L * 0.72, -W); x.quadraticCurveTo(L * 0.88, 0, L * 0.72, W); x.lineTo(L, W); x.fill(); x.fillRect(0, -W, L * 0.05, W * 2); });
    v.front((x) => { x.fillStyle = c[1]; x.fillRect(-W, 0, W * 2, 0.42); x.fillStyle = c[2]; x.fillRect(-W, 0.42, W * 2, 0.04); }); v.rear((x) => { x.fillStyle = c[1]; x.fillRect(-W, 0, W * 2, H); }); } },
  shards: { name: 'Shards', n: 3, d: (v, L, W, H, c) => {
    const r = rng(42), run = (x, y0, y1) => { for (let i = 0; i < 46; i++) { const s = r() * L, k = s / L, h = (0.1 + 0.5 * k) * (0.6 + r()), y = lerp(y0, y1, r() * (0.45 + 0.55 * k)); x.fillStyle = r() < 0.62 ? c[1] : c[2]; if (r() > 0.18 + k * 1.1) continue; poly(x, [[s, y], [s + h * 0.9, y + h * (0.25 + r() * 0.4)], [s + h * 1.3, y - h * 0.25]]); } };
    v.side((x) => { x.fillStyle = c[1]; poly(x, [[L * 0.62, 0], [L * 0.78, H], [L, H], [L, 0]]); run(x, 0, H); x.fillStyle = c[2]; poly(x, [[L * 0.8, 0], [L * 0.94, H], [L, H], [L, 0]]); });
    v.top((x) => { x.fillStyle = c[1]; x.fillRect(L * 0.8, -W, L, W * 2); run(x, -W, W); }); v.rear((x) => { x.fillStyle = c[1]; x.fillRect(-W, 0, W * 2, H); x.fillStyle = c[2]; poly(x, [[-W, 0], [-0.2, 0], [0.3, H], [-W, H]]); });
    v.front((x) => { x.fillStyle = c[1]; poly(x, [[0.2, 0], [0.5, H], [W, H], [W, 0]]); x.fillStyle = c[2]; poly(x, [[0.55, 0], [0.75, H], [W, H], [W, 0]]); }); } },
  flames: { name: 'Hot Flames', n: 3, d: (v, L, W, H, c) => {
    const lick = (x, len, y0, y1, n, col, seed) => { const r = rng(seed); x.fillStyle = col; x.beginPath(); x.moveTo(-0.1, y0); const st = (y1 - y0) / n; let y = y0; x.lineTo(len * 0.35, y0); for (let i = 0; i < n; i++) { const e = len * (0.55 + r() * 0.5), a = y + st * 0.5; x.bezierCurveTo(e * 0.6, y - st * 0.1, e * 0.75, a + st * 0.45, e, a + st * 0.15 * (r() - 0.2)); x.bezierCurveTo(e * 0.72, a + st * 0.7, e * 0.4, y + st * 0.75, len * (0.26 + r() * 0.08), y + st); y += st; } x.lineTo(-0.1, y1); x.fill(); };
    v.side((x) => { lick(x, L * 0.72, 0.1, 1.0, 5, c[1], 5); lick(x, L * 0.56, 0.16, 0.94, 5, c[2], 5); });
    v.top((x) => { lick(x, L * 0.36, -W * 0.96, W * 0.96, 8, c[1], 9); lick(x, L * 0.28, -W * 0.92, W * 0.92, 8, c[2], 9); });
    v.front((x) => { x.fillStyle = c[1]; x.fillRect(-W, 0, W * 2, H); x.fillStyle = c[2]; x.fillRect(-W, 0, W * 2, 0.5); }); } },
  endurance: { name: 'Endurance', n: 3, d: (v, L, W, H, c) => {
    const rows = [[0.0, 0.1, c[1]], [0.1, 0.05, c[2]], [0.15, 0.03, c[1]]];
    v.side((x) => { for (const [o, h, k] of rows) { x.fillStyle = k; x.beginPath(); x.moveTo(0, 0.5 - o); x.lineTo(L * 0.5, 0.56 - o); x.lineTo(L * 0.72, 0.68 - o); x.lineTo(L, 0.72 - o); x.lineTo(L, 0.72 - o - h); x.lineTo(L * 0.73, 0.68 - o - h); x.lineTo(L * 0.51, 0.56 - o - h); x.lineTo(0, 0.5 - o - h); x.fill(); } });
    v.top((x) => { for (const [o, h, k] of rows) { x.fillStyle = k; x.fillRect(0, 0.3 - o - h, L, h); } x.fillStyle = c[1]; x.beginPath(); x.arc(L * 0.16, -0.06, 0.26, 0, TAU); x.fill(); x.fillStyle = c[0]; x.beginPath(); x.arc(L * 0.16, -0.06, 0.235, 0, TAU); x.fill(); });
    v.front((x) => { for (const [o, h, k] of rows) { x.fillStyle = k; x.fillRect(0.3 - o - h, 0, h, H); } }); v.rear((x) => { for (const [o, h, k] of rows) { x.fillStyle = k; x.fillRect(-W, 0.72 - o - h, W * 2, h); } }); } },
  camo: { name: 'Street Camo', n: 4, d: (v, L, W, H, c) => {
    const f = (seed) => (x, a = 0, b = L, y0 = -W, y1 = W) => { const r = rng(seed); for (const k of [1, 2, 3]) { x.fillStyle = c[k]; for (let i = 0; i < 34; i++) { const s = lerp(a, b, r()), y = lerp(y0, y1, r()), q = 0.08 + r() * 0.16; x.beginPath(); for (let j = 0; j < 7; j++) { const t = j / 7 * TAU + r() * 0.5, d = q * (0.6 + r() * 0.9); x.lineTo(s + Math.cos(t) * d * 1.7, y + Math.sin(t) * d * 0.8); } x.closePath(); x.fill(); } } };
    v.side((x) => f(1)(x, 0, L, 0, H)); v.top((x) => f(2)(x)); v.front((x) => f(3)(x, -W, W, 0, H)); v.rear((x) => f(4)(x, -W, W, 0, H)); } },
  fade: { name: 'Halftone Fade', n: 2, d: (v, L, W, H, c) => {
    const dots = (x, a, b, y0, y1) => { x.fillStyle = c[1]; const st = 0.075; for (let i = 0, s = a; s < b + st; i++, s += st * 0.87) for (let y = y0 - st + (i % 2) * st / 2; y < y1 + st; y += st) { const k = clamp((s - a) / (b - a), 0, 1); x.beginPath(); x.arc(s, y, st * 0.64 * Math.pow(k, 0.7), 0, TAU); x.fill(); } };
    v.side((x) => { dots(x, L * 0.3, L * 0.8, 0, H); x.fillStyle = c[1]; x.fillRect(L * 0.79, 0, L, H); }); v.top((x) => { dots(x, L * 0.3, L * 0.8, -W, W); x.fillStyle = c[1]; x.fillRect(L * 0.79, -W, L, W * 2); }); v.rear((x) => { x.fillStyle = c[1]; x.fillRect(-W, 0, W * 2, H); }); } },
  wave: { name: 'Great Wave', n: 3, d: (v, L, W, H, c) => {
    const w = (x, y0, amp, col, ph) => { x.fillStyle = col; x.beginPath(); x.moveTo(-0.1, -0.1); x.lineTo(-0.1, y0); const n = 7; for (let i = 0; i < n; i++) { const a = i / n * L * 1.1, b = (i + 1) / n * L * 1.1, k = amp * (0.7 + 0.5 * Math.sin(i * 1.7 + ph)); x.bezierCurveTo(a + (b - a) * 0.35, y0 + k * 0.2, a + (b - a) * 0.5, y0 + k * 1.5, a + (b - a) * 0.95, y0 + k * 1.15); x.bezierCurveTo(a + (b - a) * 0.72, y0 + k * 0.95, a + (b - a) * 0.78, y0 + k * 0.3, b, y0 + (i % 2) * 0.04); } x.lineTo(L * 1.1, -0.1); x.fill(); };
    v.side((x) => { w(x, 0.42, 0.26, c[2], 0); w(x, 0.34, 0.24, c[1], 0.8); }); v.front((x) => { x.fillStyle = c[1]; x.fillRect(-W, 0, W * 2, 0.4); x.fillStyle = c[2]; x.fillRect(-W, 0.4, W * 2, 0.05); }); v.rear((x) => { x.fillStyle = c[1]; x.fillRect(-W, 0, W * 2, 0.42); x.fillStyle = c[2]; x.fillRect(-W, 0.42, W * 2, 0.05); }); } },
  itasha: { name: 'Splash', n: 4, d: (v, L, W, H, c) => {
    const f = (seed, x, a, b, y0, y1, n) => { const r = rng(seed); for (let i = 0; i < n; i++) { const k = i / n, s = lerp(a, b, Math.pow(r(), 0.7)), y = lerp(y0, y1, r()), q = 0.05 + r() * 0.2; x.fillStyle = c[1 + Math.floor(r() * 3)]; x.save(); x.translate(s, y); x.rotate(r() * TAU); x.scale(q * 2.4, q * 1.8); SHAPES[r() < 0.55 ? 'splat' : r() < 0.6 ? 'disc' : 'star'].d(x); x.restore(); } };
    v.side((x) => { x.fillStyle = c[1]; x.beginPath(); x.moveTo(L * 0.45, 0); x.bezierCurveTo(L * 0.5, H * 0.4, L * 0.62, H * 0.5, L * 0.66, H); x.lineTo(L, H); x.lineTo(L, 0); x.fill(); f(8, x, L * 0.2, L, 0.1, H * 0.9, 44); }); v.top((x) => { x.fillStyle = c[1]; x.fillRect(L * 0.68, -W, L, W * 2); f(12, x, L * 0.05, L, -W, W, 46); }); v.rear((x) => { x.fillStyle = c[1]; x.fillRect(-W, 0, W * 2, H); f(4, x, -W, W, 0, H, 16); }); } },
  rally: { name: 'Rally', n: 3, d: (v, L, W, H, c) => {
    v.side((x) => { x.fillStyle = c[1]; poly(x, [[0, 0], [0, 0.5], [L * 0.34, 0.6], [L * 0.52, 0]]); x.fillStyle = c[2]; poly(x, [[L * 0.36, 0.6], [L * 0.4, 0.62], [L * 0.58, 0], [L * 0.54, 0]]); poly(x, [[L * 0.42, 0.63], [L * 0.44, 0.64], [L * 0.62, 0], [L * 0.6, 0]]); });
    v.front((x) => { x.fillStyle = c[1]; x.fillRect(-W, 0, W * 2, H); }); v.top((x) => { x.fillStyle = c[1]; poly(x, [[0, -W], [0, W], [L * 0.2, W], [L * 0.29, 0], [L * 0.2, -W]]); x.fillStyle = c[2]; x.lineWidth = 0.06; x.strokeStyle = c[2]; x.beginPath(); x.moveTo(L * 0.22, -W); x.lineTo(L * 0.31, 0); x.lineTo(L * 0.22, W); x.stroke(); }); } },
  split: { name: 'Half & Half', n: 2, d: (v, L, W, H, c) => { v.top((x) => { x.fillStyle = c[1]; x.fillRect(0, 0, L, W); }); v.left((x) => { x.fillStyle = c[1]; x.fillRect(0, 0, L, H * 1.2); }); v.front((x) => { x.fillStyle = c[1]; x.fillRect(0, 0, W, H); }); v.rear((x) => { x.fillStyle = c[1]; x.fillRect(0, 0, W, H); }); } },
  spine: { name: 'Racing Spine', n: 3, d: (v, L, W, H, c) => {
    v.top((x) => { x.fillStyle = c[1]; x.fillRect(0, -0.36, L, 0.72); x.fillStyle = c[2]; x.fillRect(0, 0.4, L, 0.03); x.fillRect(0, -0.43, L, 0.03); }); for (const k of ['front', 'rear']) v[k]((x) => { x.fillStyle = c[1]; x.fillRect(-0.36, 0, 0.72, H); x.fillStyle = c[2]; x.fillRect(0.4, 0, 0.03, H); x.fillRect(-0.43, 0, 0.03, H); });
    v.side((x) => { x.fillStyle = c[1]; x.fillRect(L * 0.24, 0.24, L * 0.5, 0.09); x.fillStyle = c[2]; x.fillRect(L * 0.24, 0.355, L * 0.5, 0.015); }); } },
};

let carbonPat = null;
function carbon(ctx) {
  if (!carbonPat) {
    const k = document.createElement('canvas'); k.width = k.height = 8; const c = k.getContext('2d'); c.fillStyle = '#17181a'; c.fillRect(0, 0, 8, 8); c.fillStyle = '#2b2d31'; c.fillRect(0, 0, 4, 4); c.fillRect(4, 4, 4, 4); c.fillStyle = '#222427'; c.fillRect(0, 0, 4, 1); c.fillRect(4, 4, 4, 1); carbonPat = k;
  }
  return ctx.createPattern(carbonPat, 'repeat');
}

export const defaultLivery = (color = '#e0102c') => ({ design: 'none', colors: [color, '#111214', '#ffffff', '#ffd400'], finish: 'gloss', decals: [], wing: null, plate: 'FL 86' });

// ---------- painter ----------
export class Painter {
  constructor(def, pr, scale = 1) {
    this.def = def; this.pr = pr; this.scale = scale;
    this.canvas = document.createElement('canvas'); this.canvas.width = ATLAS.w * scale; this.canvas.height = ATLAS.h * scale;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 4;
    this.under = null; this.over = null; this.key = '';
  }
  // Calls fn with a metre-space context for one chart.
  view(ctx, chart, fn) {
    const c = CHARTS[chart], S = this.scale, L = this.def.L; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath(); ctx.rect(c.x * S, c.y * S, c.w * S, c.h * S); ctx.clip();
    const k = P * S;
    if (chart === 'left') ctx.setTransform(k, 0, 0, -k, c.x * S, (c.y + c.h) * S);
    else if (chart === 'right') ctx.setTransform(-k, 0, 0, -k, (c.x + L * P) * S, (c.y + c.h) * S);
    else if (chart === 'top') ctx.setTransform(k, 0, 0, k, c.x * S, (c.y + c.h / 2) * S);
    else if (chart === 'front') ctx.setTransform(k, 0, 0, -k, (c.x + c.w / 2) * S, (c.y + c.h) * S);
    else if (chart === 'rear') ctx.setTransform(-k, 0, 0, -k, (c.x + c.w / 2) * S, (c.y + c.h) * S);
    else if (chart === 'wing') ctx.setTransform(k, 0, 0, k, (c.x + c.w / 2) * S, (c.y + c.h / 2) * S);
    else ctx.setTransform(k, 0, 0, k, c.x * S, c.y * S);
    fn(ctx); ctx.restore();
  }
  views(ctx) {
    const v = {}; for (const k of ['left', 'right', 'top', 'front', 'rear', 'wing']) v[k] = (fn) => this.view(ctx, k, fn);
    v.side = (fn) => { v.left(fn); v.right(fn); }; return v;
  }
  layer() { const c = document.createElement('canvas'); c.width = this.canvas.width; c.height = this.canvas.height; return c.getContext('2d'); }

  paintBase(ctx, lv, kit) {
    const { def } = this, W = def.W / 2 + 0.12, H = def.H, c = lv.colors;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = c[0]; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const v = this.views(ctx);
    def.under?.(v, c, def);
    (DESIGNS[lv.design] ?? DESIGNS.none).d(v, def.L, W, H, c);
    v.wing((x) => { x.fillStyle = lv.wing ?? c[0]; x.fillRect(-2, -2, 4, 4); });
    const f = CHARTS.flat; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = lv.wing && kit.wingOnly ? lv.wing : c[0]; ctx.fillRect(f.x * this.scale, f.y * this.scale, f.w * this.scale, f.h * this.scale);
    if (kit.hood === 'carbon') v.top((x) => { x.fillStyle = carbon(ctx); this.poly(x, this.hoodPoly()); x.fill(); });
    if (kit.roof === 'carbon') v.top((x) => { x.fillStyle = carbon(ctx); const g = def.cab; x.fillRect(g.ws[1] - 0.02, -1, g.rw[0] - g.ws[1] + 0.06, 2); });
  }
  hoodPoly() { return this.def.hoodLine ?? [[0.2, 0], [0.24, 0.42], [0.5, 0.6], [this.def.cab.ws[0] + 0.12, 0.62], [this.def.cab.ws[0] - 0.02, 0.3], [this.def.cab.ws[0] - 0.04, 0], [this.def.cab.ws[0] - 0.02, -0.3], [this.def.cab.ws[0] + 0.12, -0.62], [0.5, -0.6], [0.24, -0.42]]; }
  poly(x, pts, close = true) { x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); if (close) x.closePath(); }

  // Glass openings, shut lines and badges: the part of the skin the player cannot paint over.
  paintDetails(ctx, lv, kit = {}) {
    const { def, pr } = this, v = this.views(ctx), g = def.cab, line = 'rgba(0,0,0,0.62)', hi = 'rgba(255,255,255,0.16)', lw = 0.0075;
    const stroke = (x, pts, close, w = lw) => { this.poly(x, roundPoly(pts, close ? 0.03 : 0), close); x.lineWidth = w; x.strokeStyle = line; x.stroke(); x.save(); x.translate(0.005, -0.005); x.lineWidth = w * 0.5; x.strokeStyle = hi; x.stroke(); x.restore(); };
    // soft light-and-shadow strokes that read as pressed creases in the metal
    const crease = (x, pts, w = 0.05) => { const q = roundPoly(pts, 0.2, 6); for (let i = 0; i < 5; i++) { x.save(); x.translate(0, -w * (i + 0.6) / 5); this.poly(x, q, false); x.lineWidth = w / 4; x.strokeStyle = `rgba(0,0,0,${0.17 - i * 0.032})`; x.stroke(); x.restore(); } this.poly(x, q, false); x.lineWidth = 0.009; x.strokeStyle = 'rgba(255,255,255,.26)'; x.stroke(); };
    v.side((x) => { for (const l of def.lines?.crease ?? []) crease(x, l, l.w); });
    v.top((x) => { for (const l of def.lines?.ridge ?? []) for (const s of [1, -1]) crease(x, l.map(([a, b]) => [a, b * s]), l.w ?? 0.04); });
    v.side((x) => { for (const l of def.lines?.side ?? []) stroke(x, l, l.closed); for (const h of def.handles ?? []) { x.fillStyle = 'rgba(0,0,0,.45)'; x.beginPath(); x.roundRect(h[0], h[1], h[2] ?? 0.17, h[3] ?? 0.035, 0.015); x.fill(); x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(h[0] + 0.01, h[1] + 0.02, (h[2] ?? 0.17) - 0.02, 0.008); } });
    v.top((x) => { for (const l of def.lines?.top ?? []) for (const s of [1, -1]) stroke(x, l.map(([a, b]) => [a, b * s]), false); });
    v.front((x) => { for (const l of def.lines?.front ?? []) for (const s of [1, -1]) stroke(x, l.map(([a, b]) => [a * s, b]), false); });
    v.rear((x) => { for (const l of def.lines?.rear ?? []) for (const s of [1, -1]) stroke(x, l.map(([a, b]) => [a * s, b]), false); });
    def.over?.(v, lv, def);
    if (kit.hood === 'vent' || kit.hood === 'carbon') v.top((x) => { // louvres either side of the bonnet
      const e = g.ws[0] - 0.14, n = Math.min(0.5, e * 0.42), a = e - n; for (const s of [1, -1]) { const y = 0.33 * s; this.poly(x, roundPoly([[a, 0.24], [e, 0.2], [e, 0.46], [a + 0.06, 0.42]].map(([p, q]) => [p, q * s]), 0.03)); x.fillStyle = '#0a0a0b'; x.fill(); x.save(); x.clip(); const k = 5; for (let i = 0; i < k; i++) { const u = a + n * (i + 0.35) / k; x.fillStyle = '#34363b'; x.fillRect(u, y - 0.2, n / k * 0.42, 0.4); x.fillStyle = 'rgba(255,255,255,.22)'; x.fillRect(u, y - 0.2, 0.008, 0.4); } x.restore(); x.lineWidth = 0.008; x.strokeStyle = 'rgba(0,0,0,.7)'; x.stroke(); }
    });
    if (def.plate !== false) {
      const p = { x: 1400, y: 1444, w: 360, h: 84 }, S = this.scale, t = lv.plate || 'FL 86'; ctx.save(); ctx.setTransform(S, 0, 0, S, p.x * S, p.y * S);
      ctx.fillStyle = '#f3f3ee'; ctx.fillRect(-6, -6, p.w + 12, p.h + 12); ctx.strokeStyle = '#1c6b3c'; ctx.lineWidth = 4; ctx.strokeRect(5, 4, p.w - 10, p.h - 8);
      ctx.fillStyle = '#14532d'; ctx.font = "700 74px 'Barlow Condensed',sans-serif"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const k = Math.min(1.9, 310 / ctx.measureText(t).width); ctx.translate(p.w / 2, p.h / 2 + 4); ctx.scale(k, 1); ctx.fillText(t, 0, 0); ctx.restore();
    }
    // windows
    const cut = (x, pts, r) => { this.poly(x, roundPoly(pts, r)); x.save(); x.globalCompositeOperation = 'destination-out'; x.fillStyle = '#000'; x.fill(); x.restore(); x.lineWidth = 0.02; x.strokeStyle = '#0c0c0d'; x.lineJoin = 'round'; x.stroke(); };
    v.side((x) => { for (const w of g.win) cut(x, w, w.r ?? 0.035); });
    const band = (A, b0, b1, c0, c1, n = 14) => { const out = [], m = (b, c) => { const q = pr.cabMap(A, b, Math.abs(c)); return [q.s, q.x * Math.sign(c)]; }; for (let i = 0; i <= n; i++) out.push(m(b0, lerp(-c0, c0, i / n) || 1e-6)); for (let i = 0; i <= n; i++) out.push(m(b1, lerp(c1, -c1, i / n) || 1e-6)); return out; };
    const wf = g.winF ?? [0.05, 0.93, 0.91, 0.9], wr = g.winR ?? [0.1, 0.92, 0.88, 0.86];
    v.top((x) => { cut(x, band(0, ...wf), 0.03); if (g.winR !== null) cut(x, band(1, ...wr), 0.03); });
  }

  paintDecals(ctx, lv, only) {
    for (const d of lv.decals) { if (only && !only(d)) continue; this.decal(ctx, d); }
  }
  // Decal position is stored relative to the car, so a livery still fits when moved to another car.
  place(d) {
    const { L, W, H } = this.def;
    if (d.p === 'side') return [d.x * L, d.y * H];
    if (d.p === 'top') return [d.x * L, d.y * W / 2];
    if (d.p === 'wing') return [d.x * W / 2, d.y * 0.3];
    return [d.x * W / 2, d.y * H];
  }
  decal(ctx, d, draw = drawDecal) {
    const [a, b] = this.place(d), sz = d.s, go = (chart, sx, sy, rot) => this.view(ctx, chart, (x) => { x.translate(a, b); x.scale(sx, sy); x.rotate(rot); x.scale(sz * (d.w ?? 1) * (d.fx ? -1 : 1), sz); draw(x, d); });
    const r = d.r ?? 0, sym = d.k === 'shape' && !SHAPES[d.id]?.name.match(/[^\x00-\x7f]/);
    if (d.p === 'side') {
      if (d.on & 1) go('left', 1, -1, r);
      if (d.on & 2) { if (sym) go('right', 1, -1, r); else go('right', -1, -1, -r); } // keep lettering readable on both flanks
    } else if (d.p === 'top') { go('top', 1, 1, r); if (d.m) { const e = { ...d, y: -d.y, m: 0 }; if (sym) { const [a2, b2] = this.place(e); this.view(ctx, 'top', (x) => { x.translate(a2, b2); x.scale(1, -1); x.rotate(r); x.scale(sz * (d.w ?? 1) * (d.fx ? -1 : 1), sz); draw(x, d); }); } else this.decal(ctx, e, draw); } }
    else if (d.p === 'front') { go('front', 1, -1, r); if (d.m) this.decal(ctx, { ...d, x: -d.x, r: -r, m: 0, fx: sym ? !d.fx : d.fx }, draw); }
    else if (d.p === 'rear') { go('rear', -1, -1, r); if (d.m) this.decal(ctx, { ...d, x: -d.x, r: -r, m: 0, fx: sym ? !d.fx : d.fx }, draw); }
    else go('wing', -1, 1, r); // read from behind the car
  }
  // Dashed frame round the selected decal, drawn straight onto the paint.
  outline(ctx, d) {
    const S = P * this.scale; this.decal(ctx, d, (x) => { const [w, h] = decalBox(d), g = 0.012 / d.s; x.beginPath(); x.rect(-w - g / (d.w ?? 1), -h - g, (w + g / (d.w ?? 1)) * 2, (h + g) * 2); x.setTransform(S, 0, 0, S, 0, 0); x.lineWidth = 0.013; x.strokeStyle = '#14151a'; x.stroke(); x.setLineDash([0.045, 0.035]); x.strokeStyle = '#ffffff'; x.stroke(); });
  }
  // Repaints everything. While a decal is being dragged only the decals change, so the rest is kept in layers.
  paint(lv, kit = {}, fast = false) {
    const key = JSON.stringify([lv.design, lv.colors, lv.wing, lv.plate, kit.hood, kit.roof]);
    if (!fast) {
      this.under = this.over = null; this.key = key;
      const c = this.ctx; c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over';
      this.paintBase(c, lv, kit); this.paintDecals(c, lv); this.paintDetails(c, lv, kit);
    } else {
      if (!this.under || this.key !== key) {
        this.under = this.layer(); this.paintBase(this.under, lv, kit); this.over = this.layer(); this.mask = this.layer();
        // details drawn on their own layer; window holes are recovered as a mask
        const m = this.mask; m.fillStyle = '#000'; m.fillRect(0, 0, m.canvas.width, m.canvas.height); this.paintDetails(m, lv, kit); this.paintDetails(this.over, lv, kit); this.key = key;
      }
      const c = this.ctx; c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.drawImage(this.under.canvas, 0, 0); this.paintDecals(c, lv);
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'destination-in'; c.drawImage(this.mask.canvas, 0, 0); c.globalCompositeOperation = 'source-over'; c.drawImage(this.over.canvas, 0, 0);
    }
    if (this.sel) this.outline(this.ctx, this.sel);
    this.texture.needsUpdate = true;
  }
  dispose() { this.texture.dispose(); this.under = this.over = this.mask = null; this.canvas.width = this.canvas.height = 1; }
}

// Turns a hit on the body texture back into a panel and decal position.
export function hitPanel(uv, def) {
  const px = uv.x * ATLAS.w, py = (1 - uv.y) * ATLAS.h;
  for (const [name, c] of Object.entries(CHARTS)) {
    if (px < c.x || px > c.x + c.w || py < c.y || py > c.y + c.h) continue;
    const a = (px - c.x) / P, b = (c.y + c.h - py) / P;
    if (name === 'left') return { p: 'side', on: 1, x: a / def.L, y: b / def.H };
    if (name === 'right') return { p: 'side', on: 2, x: (def.L - a) / def.L, y: b / def.H };
    if (name === 'top') return { p: 'top', x: a / def.L, y: ((py - c.y - c.h / 2) / P) / (def.W / 2) };
    if (name === 'front') return { p: 'front', x: ((px - c.x - c.w / 2) / P) / (def.W / 2), y: b / def.H };
    if (name === 'rear') return { p: 'rear', x: -((px - c.x - c.w / 2) / P) / (def.W / 2), y: b / def.H };
    if (name === 'wing') return { p: 'wing', x: ((px - c.x - c.w / 2) / P) / (def.W / 2), y: ((py - c.y - c.h / 2) / P) / 0.3 };
  }
  return null;
}
export const contrast = (h) => (luma(h) > 0.55 ? '#111214' : '#ffffff');
export { mix, alpha };

// Which decal lies under a point on a panel? Later ones sit on top, so they win.
export function decalAt(lv, hit, def, slack = 0.03) {
  const { L, W, H } = def, scale = { side: [L, H], top: [L, W / 2], front: [W / 2, H], rear: [W / 2, H], wing: [W / 2, 0.3] };
  for (let i = lv.decals.length - 1; i >= 0; i--) {
    const d = lv.decals[i]; if (d.p !== hit.p || (d.p === 'side' && !(d.on & hit.on))) continue; const [kx, ky] = scale[d.p], sym = d.k === 'shape' && !SHAPES[d.id]?.name.match(/[^\x00-\x7f]/), tries = [[d.x, d.y, 0]]; if (d.m && d.p === 'top') tries.push([d.x, -d.y, 1]); if (d.m && (d.p === 'front' || d.p === 'rear')) tries.push([-d.x, d.y, 1]);
    for (const [x, y, mir] of tries) {
      let u = (hit.x - x) * kx, v = (hit.y - y) * ky, r = d.r ?? 0; if (d.p === 'side') { v = -v; if (hit.on === 2 && !sym) { u = -u; r = -r; } } else if (d.p === 'front') { v = -v; if (mir) r = -r; } else if (d.p === 'rear') { u = -u; v = -v; if (mir) r = -r; } else if (d.p === 'top' && mir && sym) v = -v; else if (d.p === 'wing') u = -u;
      const c = Math.cos(-r), s = Math.sin(-r), a = (u * c - v * s) / (d.w ?? 1), b = u * s + v * c, [w, h] = decalBox(d); if (Math.abs(a) <= w * d.s + slack && Math.abs(b) <= h * d.s + slack) return i;
    }
  }
  return -1;
}
// Small side-on drawing of a design in the player's colours, for the picker.
const shape = new Map();
function silhouette(def) {
  if (shape.has(def.id)) return shape.get(def.id); const pr = profile(def), N = 40, line = (f) => Array.from({ length: N + 1 }, (_, i) => f(i / N)).map((q) => [q.s, q.y]), path = (L) => { const p = new Path2D(); L.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); return p; };
  const body = path([...line((t) => pr.map(0, t, 0)), ...line((t) => pr.map(t, 1, 0)), ...line((t) => pr.map(1, 1 - t, 0)), ...line((t) => pr.map(1 - t, 0, 1))]), cab = path([...line((t) => pr.cabMap(0, t, 0)), ...line((t) => pr.cabMap(t, 1, 0)), ...line((t) => pr.cabMap(1, 1 - t, 0))]), glass = path([...line((t) => pr.cabMap(0.05, 0.16 + t * 0.7, 1)), ...line((t) => pr.cabMap(0.05 + t * 0.9, 0.86, 1)), ...line((t) => pr.cabMap(0.95, 0.86 - t * 0.7, 1))]);
  const o = { body, cab, glass, wheels: [[pr.axF, pr.arch[0]], [pr.axR, pr.arch[1]]], r: def.tyre.r }; shape.set(def.id, o); return o;
}
// Side view of a car wearing a design.
export function designThumb(key, lv, def, w = 132, h = 46) {
  const c = document.createElement('canvas'), k = 2; c.width = w * k; c.height = h * k; const x = c.getContext('2d'), { L, H } = def, z = c.width / (L + 0.16), S = silhouette(def), no = () => {}, put = (fn) => { x.save(); fn(x); x.restore(); }; x.setTransform(z, 0, 0, -z, 0.08 * z, c.height - 0.04 * z);
  x.save(); const p = new Path2D(); p.addPath(S.body); p.addPath(S.cab); x.clip(p); x.fillStyle = lv.colors[0]; x.fillRect(-1, -1, L + 2, H + 2); (DESIGNS[key] ?? DESIGNS.none).d({ side: put, left: put, right: no, top: no, front: no, rear: no, wing: no }, L, def.W / 2 + 0.12, H, lv.colors); x.restore();
  x.fillStyle = '#23262c'; x.fill(S.glass); for (const [s, r] of S.wheels) { x.fillStyle = '#0d0e10'; x.beginPath(); x.arc(s, S.r, r, 0, 7); x.fill(); x.fillStyle = '#1b1c20'; x.beginPath(); x.arc(s, S.r, S.r, 0, 7); x.fill(); x.fillStyle = '#b9bdc4'; x.beginPath(); x.arc(s, S.r, S.r * 0.62, 0, 7); x.fill(); x.fillStyle = '#5b5f67'; x.beginPath(); x.arc(s, S.r, S.r * 0.2, 0, 7); x.fill(); } return c;
}
// Decal drawn on its own, for buttons and the layer list.
export function decalThumb(d, px = 56, bg) {
  const c = document.createElement('canvas'); c.width = c.height = px * 2; const x = c.getContext('2d'), [w, h] = decalBox(d), k = c.width * 0.42 / Math.max(w, h, 0.2); if (bg) { x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height); } x.translate(px, px); x.scale(k, k); drawDecal(x, { ...d, o: 1 }); return c;
}
