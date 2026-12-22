// The page where players put the buttons where their thumbs are.
import { h, set } from './dom.js';
import { btn, seg, slider } from './widgets.js';
import { pads, plan, arrangePads } from './input.js';
import { clamp } from './util.js';
import { store } from './store.js';

const NAMES = { left: 'Left arrow', right: 'Right arrow', stick: 'Steering slider', wheel: 'Steering wheel', gas: 'Gas', brake: 'Brake', hand: 'Handbrake', nos: 'Nitro', up: 'Shift up', down: 'Shift down' };
export function arrange(ui, a = {}) {
  const { app } = ui, o = store.opt; let kind = a.kind ?? (app.session?.cfg.mode === 'drag' ? 'drag' : 'race'), sel = null, el, grab = null;
  const key = () => plan(o, kind), map = () => ((o.lay ??= {})[key()] ??= {}), stage = h('div.ar-s'), name = h('h2'), hint = h('p.fine', 'Drag a button to move it. Tap one to change its size.'), put = () => { arrangePads(el, o, kind); mark(); }, save = () => { store.save(); app.input.build(); };
  const size = slider({ label: 'Size', min: 0.7, max: 1.5, step: 0.05, val: o.size, fmt: (v) => Math.round(v * 100) + '%', on: (v) => { if (sel) { const m = map(), [x = 0, y = 0] = m[sel] ?? []; m[sel] = [x, y, v]; } else o.size = v; put(); }, end: save }), see = slider({ label: 'Visibility', min: 0.1, max: 0.9, step: 0.05, val: o.see, fmt: (v) => Math.round(v * 100) + '%', on: (v) => { o.see = v; el.style.setProperty('--see', v); }, end: save });
  const mark = () => { for (const k of el.querySelectorAll('[data-c]')) k.classList.toggle('pick', k.dataset.c === sel); set(name, sel ? NAMES[sel] : 'All buttons'); size.put(sel ? map()[sel]?.[2] ?? 1 : o.size); };
  const draw = () => { const p = pads(o, kind); el = p.el; stage.replaceChildren(el); sel = null; put(); };
  const at = (x, y) => { let best = null, d0 = 30; for (const k of el.querySelectorAll('[data-c]')) { const r = k.getBoundingClientRect(), d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)) + Math.hypot(x - (r.left + r.right) / 2, y - (r.top + r.bottom) / 2) * 0.001; if (d < d0) { d0 = d; best = k; } } return best; };
  stage.addEventListener('pointerdown', (e) => { if (grab && !e.isPrimary) return; const k = at(e.clientX, e.clientY); sel = k?.dataset.c ?? null; mark(); if (!k) return; try { stage.setPointerCapture(e.pointerId); } catch {} const r = k.getBoundingClientRect(), [x = 0, y = 0, s = 1] = map()[sel] ?? []; grab = { id: e.pointerId, x: e.clientX, y: e.clientY, r, o: [x * innerWidth, y * innerHeight, s] }; e.preventDefault(); });
  stage.addEventListener('pointermove', (e) => { if (grab?.id !== e.pointerId) return; const { r, o: s } = grab, dx = clamp(e.clientX - grab.x, -r.left, innerWidth - r.right), dy = clamp(e.clientY - grab.y, -r.top, innerHeight - r.bottom); map()[sel] = [+((s[0] + dx) / innerWidth).toFixed(4), +((s[1] + dy) / innerHeight).toFixed(4), s[2]]; put(); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(t, (e) => { if (grab?.id !== e.pointerId) return; grab = null; save(); });
  const page = h('div' + (o.side ? '.flip' : ''), stage, h('div.ar-b', h('div.ar-h', name, hint), h('div.ar-c', size, see), seg([['race', 'Race and drift'], ['drag', 'Drag strip']], kind, (v) => { kind = v; draw(); }, 'Kind of race'), h('div.ar-f', btn('Reset', () => { delete o.lay?.[key()]; o.size = 1; o.see = 0.5; see.put(0.5); draw(); save(); }, { kind: 'line', icon: 'reset' }), btn('Done', () => ui.back(), { kind: 'red', icon: 'check' }))));
  draw(); return { el: page, solid: !app.session, shown: put, keep: () => ({ kind }), resize: draw };
}
