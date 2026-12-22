// The drag strip's instruments: rev counter with its green window, tyre heat, light tree and who is ahead.
import { h, set } from './dom.js';
import { Calls } from './hud.js';
import { HEAT } from './drag.js';
import { clamp } from './util.js';

const A0 = 205, SPAN = 230, NS = 'http://www.w3.org/2000/svg', el = (t, a, ...k) => { const e = document.createElementNS(NS, t); for (const i in a) e.setAttribute(i, a[i]); e.append(...k); return e; };
const at = (f, r) => { const a = (A0 - SPAN * f) * Math.PI / 180; return [100 + Math.cos(a) * r, 100 - Math.sin(a) * r]; }, arc = (r) => { const [x, y] = at(0, r), [X, Y] = at(1, r); return `M${x.toFixed(2)} ${y.toFixed(2)}A${r} ${r} 0 1 1 ${X.toFixed(2)} ${Y.toFixed(2)}`; };
const NAMES = { 201: '1/8 MILE', 402: '1/4 MILE', 805: '1/2 MILE' };

export class DragHud extends Calls {
  constructor(s) {
    super(); this.s = s; const c = s.me.car, d = c.d, top = Math.ceil((d.red + 350) / 1000) * 1000; this.top = top; this.k = 0; this.el = h('div.hud.m-drag'); this.red = d.red / top;
    // dial
    const face = el('svg', { viewBox: '0 0 200 172', class: 'dg-face' }), dash = (a, b) => `0 ${(a * 100).toFixed(2)} ${((b - a) * 100).toFixed(2)} 200`; face.append(el('path', { d: arc(86), class: 'rim' }), el('path', { d: arc(86), class: 'hot', pathLength: 100, 'stroke-dasharray': dash(this.red, 1) }), (this.good = el('path', { d: arc(86), class: 'good', pathLength: 100 })), (this.win = el('path', { d: arc(86), class: 'win', pathLength: 100 })));
    const n = top / 1000, many = n > 11 ? 2 : 1; for (let i = 0; i <= n * 2; i++) { const f = i / (n * 2), big = i % 2 === 0, [x, y] = at(f, 77), [X, Y] = at(f, big ? 66 : 71); face.append(el('path', { d: `M${x} ${y}L${X} ${Y}`, class: big ? 'tk b' : 'tk' })); if (big && (i / 2) % many === 0) { const [u, v] = at(f, 55); face.append(el('text', { x: u, y: v + 5 }, String(i / 2))); } }
    this.needle = h('i.dg-needle'); this.tach = h('div.dg-tach', face, this.needle, h('div.dg-mid', this.gear = h('em', 'N'), this.spd = h('b', '0'), h('span', s.app.opt.unit === 'mph' ? 'mph' : 'km/h')), this.nosb = h('div.h-nos', this.nos = h('i'))); this.nosb.hidden = !d.nitro;
    // tyre heat
    const pc = (v) => `${clamp((v - HEAT.cold) / (HEAT.max - HEAT.cold), 0, 1) * 100}%`; this.pc = pc; this.heat = h('div.dg-heat', h('span', 'TYRES'), h('div', h('u', { style: { left: pc(HEAT.lo), right: `calc(100% - ${pc(HEAT.hi)})` } }), this.mark = h('i')), this.deg = h('b', '30°'));
    // light tree
    const col = () => h('div', ...['p', 'p', 'a', 'a', 'a', 'g', 'r'].map((k) => h('i.' + k))); this.cols = s.others.length ? [col(), col()] : [col()]; this.tree = h('div.dg-tree', this.cols); this.bulbs = this.cols.flatMap((x) => [...x.children]);
    // the race so far
    const row = (e, c) => { const m = h('i.' + c); return [e, m]; }; this.rows = [row(s.me, 'me'), ...s.others.map((o) => row(o, 'ot'))]; const ticks = [18.29, 100.58, 201.17, 402.34, 804.67].filter((m) => m < s.dist - 1).map((m) => h('u', { style: { left: `${m / s.dist * 100}%` } })); this.race = h('div.dg-race', h('div.dg-line', ticks, this.rows.map((r) => r[1])), h('div.dg-gap', this.gap = h('b'), this.time = h('span', '0.00')));
    this.rt = h('div.dg-rt'); this.info = h('div.h-tl', h('div.h-info', h('span', NAMES[Math.round(s.dist)] ?? ''), h('span', s.others[0] ? `VS ${s.others[0].name.toUpperCase()}` : `GOLD ${s.cfg.times?.[2]?.toFixed(2)}`))); this.el.append(this.info, h('div.dg-top', this.heat, this.tree, this.race, this.rt), h('div.dg-dash', this.tach), ...this.calls()); this.ph = '';
  }
  // Moves the green window on the dial. All four are shares of the redline: perfect from lo to hi, fair from a to b.
  window(lo, hi, a, b) { const r = this.red, f = (v) => clamp(v * r, 0, 1), D = (x, y) => (lo == null ? '0 200' : `0 ${(f(x) * 100).toFixed(2)} ${((f(y) - f(x)) * 100).toFixed(2)} 200`); this.lo = lo ?? 9; this.hi = hi ?? 9; this.win.setAttribute('stroke-dasharray', D(lo, hi)); this.good.setAttribute('stroke-dasharray', D(a, b)); }
  pop(...a) { this.pops.replaceChildren(); super.pop(...a); }
  react(t) { set(this.rt, `${t.toFixed(3)} reaction`); this.rt.classList.remove('go'); void this.rt.offsetWidth; this.rt.classList.add('go'); }
  clear() { super.clear(); this.ph = ''; this.rt.classList.remove('go'); }
  update(dt) {
    const s = this.s, L = s.me.L, c = s.me.car, i = s.app.input.el.classList, o = s.others[0]?.L; this.k++; const key = L.ph + c.gear + s.state;
    if (key !== this.ph) { this.ph = key; const run = L.ph === 'run', line = L.ph === 'line' || L.ph === 'roll'; const w = 0.035 * s.wide, b = s.best[c.gear], k = s.slack(c.gear); if (line) this.window(s.lp - w, s.lp + w, s.lp - w - 0.055, s.lp + w + 0.055); else if (run && b != null) this.window(b - k, 0.985, b - k - 0.038, 0.985); else this.window(); this.el.classList.toggle('box', L.ph === 'box'); this.el.classList.toggle('going', run || L.ph === 'stop'); this.el.classList.toggle('fin', s.state === 'done'); i.toggle('fin', s.state === 'done'); i.toggle('w-gas', L.ph === 'box' || L.ph === 'line'); set(this.gear, line || L.ph === 'box' ? 'N' : String(c.gear + 1)); }
    const x = c.rpm / c.d.red, f = clamp(c.rpm / this.top, 0, 1), inn = x >= this.lo && x <= this.hi; this.needle.style.transform = `rotate(${(-A0 + SPAN * f + 90).toFixed(1)}deg)`; if (inn !== this.inn) { this.inn = inn; this.tach.classList.toggle('in', inn); } const tapNow = (L.ph === 'line' && s.green != null) || (L.ph === 'run' && inn); if (tapNow !== this.tn) { this.tn = tapNow; i.toggle('w-up', tapNow); }
    set(this.spd, String(Math.round(c.vx * (s.app.opt.unit === 'mph' ? 2.23694 : 3.6)))); if (!this.nosb.hidden) this.nos.style.transform = `scaleX(${c.nos.toFixed(3)})`;
    if (L.ph === 'box') { this.mark.style.left = this.pc(L.heat); if (this.k % 4 === 0) set(this.deg, `${Math.round(L.heat)}°`); this.heat.classList.toggle('in', L.heat >= HEAT.lo && L.heat <= HEAT.hi); }
    const lit = s.lamps.join(); if (lit !== this.lit) { this.lit = lit; this.bulbs.forEach((b, k) => b.classList.toggle('on', !!s.lamps[k])); }
    if (L.ph === 'run' || L.ph === 'stop') { for (const [e, m] of this.rows) m.style.left = `${clamp(e.prog / s.dist, 0, 1) * 100}%`; if (this.k % 5 === 0) { set(this.time, (L.et ?? s.clock - L.t0).toFixed(2)); if (o) { const g = Math.round(L.et != null && o.et != null ? 0 : s.me.prog - s.others[0].prog); if (L.et == null) { set(this.gap, g === 0 ? 'LEVEL' : `${g > 0 ? '+' : '−'}${Math.abs(g)} m`); this.gap.className = g > 0 ? 'up' : g < 0 ? 'low' : ''; } } } }
    this.fade(dt);
  }
}
