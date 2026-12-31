// Buttons, sliders, swatches and the other pieces every screen is made from.
import { h, icon, set } from './dom.js';
import { clamp, hex2rgb, rgb2hex, luma, money } from './util.js';
import { klass } from './physics.js';
import { Track, trackById } from './tracks.js';

export const btn = (label, on, o = {}) => h('button.btn' + (o.kind ? '.' + o.kind : ''), { type: 'button', onclick: on, disabled: !!o.off, 'data-snd': o.snd, 'aria-label': o.aria }, o.icon ? icon(o.icon) : null, h('span', label, o.sub ? h('small', o.sub) : null));
export const iconBtn = (name, label, on, o = {}) => h('button.ib' + (o.kind ? '.' + o.kind : ''), { type: 'button', onclick: on, title: label, 'aria-label': label, disabled: !!o.off, 'data-snd': o.snd, 'aria-pressed': o.on == null ? null : String(!!o.on) }, icon(name), o.text ? h('span', o.text) : null);

// One choice out of a few. items: [value, label, icon]
export function seg(items, val, on, label) {
  const el = h('div.seg', { role: 'radiogroup', 'aria-label': label }), pick = (v) => { for (const b of el.children) { const s = b._v === v; b.setAttribute('aria-checked', String(s)); b.classList.toggle('on', s); } };
  for (const [v, t, ic] of items) { const b = h('button', { type: 'button', role: 'radio', onclick: () => { pick(v); on(v); } }, ic ? icon(ic) : null, h('span', t)); b._v = v; el.append(b); } pick(val); el.pick = pick; return el;
}
export function slider({ label, min = 0, max = 1, step = 0.01, val, fmt = (v) => v, ends, on, end }) {
  const out = h('output', fmt(val)), i = h('input', { type: 'range', min, max, step, value: val, 'aria-label': label }), fill = () => { i.style.setProperty('--p', `${(i.value - min) / (max - min) * 100}%`); set(out, String(fmt(+i.value))); };
  i.addEventListener('input', () => { fill(); on?.(+i.value); }); i.addEventListener('change', () => end?.(+i.value)); fill(); const el = h('label.sl', h('span.sl-t', h('b', label), out), i, ends ? h('span.sl-e', h('i', ends[0]), h('i', ends[1])) : null); el.put = (v) => { i.value = v; fill(); }; return el;
}
export function toggle(label, val, on, sub) {
  const b = h('button.tg', { type: 'button', role: 'switch', 'aria-checked': String(!!val), onclick: () => { val = !val; b.setAttribute('aria-checked', String(val)); on(val); } }, h('span', h('b', label), sub ? h('small', sub) : null), h('i')); return b;
}

// ---------- colour ----------
export const PAINTS = ['#f5f5f2', '#c9cdd2', '#8d9298', '#4b4f56', '#17181b', '#5a3b28', '#b08d57', '#f1e4c3', '#c8102e', '#ff3b30', '#ff7a00', '#ffb300', '#ffd400', '#c6e000', '#8fd400', '#0c7a43', '#14b89a', '#39d5ff', '#1f8fe0', '#123aa8', '#5b3df5', '#8e2fd0', '#e23a7a', '#f7a1c4'];
const toHsv = (hex) => { const [r, g, b] = hex2rgb(hex).map((v) => v / 255), M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; let H = 0; if (d) H = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return [H * 60, M ? d / M : 0, M]; };
const fromHsv = (H, s, v) => { const f = (n) => { const k = (n + H / 60) % 6; return v - v * s * clamp(Math.min(k, 4 - k), 0, 1); }; return rgb2hex(f(5) * 255, f(3) * 255, f(1) * 255); };
// on(hex, done): done is false while a slider is still moving
export function colours({ label, val, on, list = PAINTS, none }) {
  let cur = val, open = false; const el = h('div.cols'), grid = h('div.sw', { role: 'radiogroup', 'aria-label': label }), mix = h('div.mix'), hexI = h('input.hex', { type: 'text', maxLength: 7, spellcheck: false, autocapitalize: 'off', autocomplete: 'off', 'aria-label': `${label} hex code` });
  const pick = (c, done = true, from) => { cur = c; mark(); if (from !== 'mix' && c) sync(); on(c, done); }, mark = () => { for (const b of grid.children) { const s = b._c === undefined ? !!cur && !list.includes(cur) : b._c === (cur ?? null); b.classList.toggle('on', s); if (b._c !== undefined) b.setAttribute('aria-checked', String(s)); } };
  if (none) { const b = h('button.none', { type: 'button', role: 'radio', 'aria-label': none, onclick: () => pick(null) }, icon('x')); b._c = null; grid.append(b); }
  for (const c of list) { const b = h('button', { type: 'button', role: 'radio', 'aria-label': c, style: { background: c, color: luma(c) > 0.55 ? '#14151a' : '#fff' }, onclick: () => pick(c) }, icon('check')); b._c = c; grid.append(b); }
  const more = h('button.more', { type: 'button', 'aria-expanded': 'false', 'aria-label': 'Mix a colour', onclick: () => { open = !open; mix.hidden = !open; more.setAttribute('aria-expanded', String(open)); if (open) { sync(); mix.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } } }, icon('plus')); grid.append(more); mix.hidden = true;
  const R = [['Hue', 360], ['Strength', 100], ['Light', 100]].map(([t, max]) => { const i = h('input.hsv', { type: 'range', min: 0, max, step: 1, 'aria-label': t }); i.addEventListener('input', () => { const c = read(); paint(); hexI.value = c; pick(c, false, 'mix'); }); i.addEventListener('change', () => pick(read(), true, 'mix')); return i; });
  const read = () => fromHsv(+R[0].value % 360, R[1].value / 100, R[2].value / 100), paint = () => { const H = +R[0].value, s = R[1].value / 100, v = R[2].value / 100; R[0].style.setProperty('--t', 'linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)'); R[1].style.setProperty('--t', `linear-gradient(90deg,${fromHsv(H, 0, v)},${fromHsv(H, 1, v)})`); R[2].style.setProperty('--t', `linear-gradient(90deg,#000,${fromHsv(H, s, 1)})`); for (const [i, r] of R.entries()) r.style.setProperty('--c', i ? cur ?? '#fff' : fromHsv(H, 1, 1)); };
  const sync = () => { if (!cur) return; const [H, s, v] = toHsv(cur); if (s > 0.02 && v > 0.02) R[0].value = H; R[1].value = s * 100; R[2].value = v * 100; hexI.value = cur; paint(); }; hexI.addEventListener('change', () => { let v = hexI.value.trim().toLowerCase(); if (v[0] !== '#') v = '#' + v; if (/^#[0-9a-f]{3}$/.test(v)) v = '#' + [...v.slice(1)].map((x) => x + x).join(''); if (/^#[0-9a-f]{6}$/.test(v)) pick(v); else sync(); });
  mix.append(...R, hexI); el.append(grid, mix); el.put = (c) => { cur = c; mark(); if (c) sync(); }; mark(); return el;
}

// The song that is playing, with a button for the next one. The game fills in every bar on the page when the song changes.
export function songBar(app, kind = '') {
  const t = h('span'), el = h('div.song' + (kind ? '.' + kind : ''), icon('note'), t, iconBtn('skip', 'Next song', () => app.snd.skip())); el.put = (s) => { el.hidden = !s; if (s) t.replaceChildren(h('b', s.title), ...(s.artist ? [h('small', s.artist)] : [])); }; el.put(app.snd.now); return el;
}

// ---------- badges and pictures ----------
export const badge = (r) => h('span.cls', { 'data-k': klass(r), 'aria-label': `Class ${klass(r)}, rating ${r}` }, h('b', klass(r)), String(r));
export const stars = (n, of = 3, cls = '') => h('span.stars' + (cls ? '.' + cls : ''), { role: 'img', 'aria-label': `${n} of ${of} stars` }, Array.from({ length: of }, (_, i) => { const s = icon('star', i < n ? 'on' : ''); return s; }));
export const cash = (n) => h('span.cash', money(n));
const paths = new Map();
export function trackPath(id, rev) {
  if (trackById[id].map) return { d: trackById[id].map.join(''), s: [-20, -20], a: 0, len: 0 }; if (trackById[id].open) return { d: 'M32 98V2M68 98V2M50 76V64M50 52V40M50 28V16', s: [50, 90], a: -90, len: 402.34 }; const key = id + !!rev; if (!paths.has(key)) { const t = new Track(trackById[id], !!rev); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < t.n; i++) { x0 = Math.min(x0, t.X[i]); x1 = Math.max(x1, t.X[i]); z0 = Math.min(z0, t.Z[i]); z1 = Math.max(z1, t.Z[i]); } const k = 88 / Math.max(x1 - x0, z1 - z0), ox = 50 + (x0 + x1) / 2 * k, oy = 50 + (z0 + z1) / 2 * k; let d = ''; for (let i = 0; i < t.n; i += 3) d += (i ? 'L' : 'M') + (ox - t.X[i] * k).toFixed(1) + ' ' + (oy - t.Z[i] * k).toFixed(1); paths.set(key, { d: d + 'Z', s: [ox - t.X[0] * k, oy - t.Z[0] * k], a: Math.atan2(-t.TZ[0], -t.TX[0]) * 180 / Math.PI, len: t.len }); } return paths.get(key);
}
export const trackMap = (id, rev) => { const p = trackPath(id, rev), s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 100 100'); s.setAttribute('class', 'tmap'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<path d="${p.d}"/><g transform="translate(${p.s.map((v) => v.toFixed(1)).join(' ')}) rotate(${p.a.toFixed(0)})"><path class="ar" d="M-3.5 -4.6 5.5 0 -3.5 4.6z"/></g>`; return s; };
// Wheel pictures are shot from the real wheels; a car's own set shows that car's wheel.
export const rimIcon = (style, id) => h('img.rimi', { src: `img/rims/${style === 'stock' ? id : style.slice(2)}.webp`, alt: '', loading: 'lazy', decoding: 'async', draggable: false, width: 96, height: 96 });
export const carPic = (id, alt = '') => h('img.pic', { src: `img/cars/${id}.webp`, alt, loading: 'lazy', decoding: 'async', draggable: false, width: 320, height: 128 });
