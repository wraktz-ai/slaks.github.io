// What is drawn over free roam: speed, the turning map, the chain of tricks, and the buttons for the horn, the handling and the big map.
import { h, icon, set } from './dom.js';
import { iconBtn, stars } from './widgets.js';
import { Calls, tiltOf } from './hud.js';
import { MiniMap } from './roammap.js';
import { clamp, fmt, money } from './util.js';

const SVG = 'http://www.w3.org/2000/svg', svg = (t, a) => { const e = document.createElementNS(SVG, t); for (const k in a) e.setAttribute(k, a[k]); return e; };

export class RoamHud extends Calls {
  constructor(s) {
    super(); this.s = s; const app = s.app, T = (b) => { b.addEventListener('pointerdown', (e) => e.stopPropagation()); return b; }, D = (c, label, ic, on) => { const b = h('button.ib', { type: 'button', 'aria-label': label, title: label }, icon(ic)), put = (v) => (e) => { e.preventDefault(); e.stopPropagation(); if (v) try { b.setPointerCapture(e.pointerId); } catch {} b.classList.toggle('on', v); on(v); }; b.addEventListener('pointerdown', put(true)); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, put(false)); b.addEventListener('contextmenu', (e) => e.preventDefault()); return b; };
    this.el = h('div.hud.m-roam'); this.mini = new MiniMap(s); this.tl = h('div.h-tl', h('div.h-info', this.zone1 = h('span'), this.cash1 = h('span.h-best')), this.mini.el);
    this.sc = h('div.h-score', this.job = h('div.r-job', { hidden: true }, h('div', this.jt = h('b'), this.jv = h('strong')), this.js = h('span'), h('u', this.jb = h('i'))), this.copE = h('div.r-cop', { hidden: true }, this.copL = h('em', h('i'), h('i'), h('i')), this.copT = h('b'), this.copV = h('span'), h('u', this.copB = h('i'))), h('div.h-run', this.run = h('span'), this.mult = h('em')));
    this.dash = h('div.h-dash', h('div.h-ang', this.arc = this.gauge(), this.ang = h('b')), h('div.h-rev', this.rev = h('i')), h('div.h-spd', this.gear = h('em', '1'), this.spd = h('b', '0'), h('span', app.opt.unit === 'mph' ? 'mph' : 'km/h')), this.nosb = h('div.h-nos', this.nos = h('i'))); this.nosb.hidden = !s.me.car.d.nitro;
    this.res = h('div.r-res', { hidden: true }); this.white = h('div.r-flash'); this.el.append(this.white, this.tl, h('div.h-tc', this.sc), this.dash, this.res, ...this.calls());
    // things to touch, in front of the driving controls
    this.tap = T(h('button.r-tap', { type: 'button', 'aria-label': 'Open the map', onclick: () => app.map() })); this.gripB = T(h('button.r-grip', { type: 'button', 'aria-label': 'Handling', onclick: () => s.handling(!s.set.grip) }, icon('wheel'), this.gripT = h('span')));
    this.soc = h('div.m-soc', this.gripB, D('horn', 'Horn', 'horn', (v) => { s.hornOn = v; }), T(iconBtn('map', 'Map', () => app.map()))); this.card1 = h('div.m-card', { hidden: true }); this.over = h('div.m-over', this.tap, this.soc, this.card1); this.k = 0; this.sync();
  }
  gauge() { const e = svg('svg', { viewBox: '0 0 120 40' }); e.append(svg('path', { d: 'M8 36A74 74 0 0 1 112 36', class: 'g0' })); this.need = svg('path', { d: 'M8 36A74 74 0 0 1 112 36', class: 'g1', pathLength: 100, 'stroke-dasharray': '0 100' }); e.append(this.need); return e; }
  sync() { this.gripB.hidden = !!this.s.bike; set(this.gripT, this.s.set.grip ? 'Grip' : 'Drift'); this.gripB.classList.toggle('on', !this.s.set.grip); }
  zone(n) { set(this.zone1, n); this.zone1.parentNode.classList.remove('new'); void this.zone1.offsetWidth; this.zone1.parentNode.classList.add('new'); }
  // Money that came in. With a reason it is called out, otherwise only the total moves.
  cash(n, why, cls) { set(this.cash1, '+' + money(this.s.paid)); if (!why) return; const e = h('div.pop.m-pay' + (cls ? '.' + cls : ''), h('b', why), h('span', '+' + money(n))); this.pops.append(e); while (this.pops.children.length > 3) this.pops.firstChild.remove(); setTimeout(() => e.remove(), 2300); }
  clear() { super.clear(); this.card(null); this.work(null); this.cop(null); this.res.hidden = true; }
  // What is being measured right now: { t: title, v: the number, s: small line, k: how full the bar is }
  work(o) { if (this.job.hidden !== !o) this.job.hidden = !o; if (!o) return; set(this.jt, o.t); set(this.jv, o.v ?? ''); set(this.js, o.s ?? ''); this.jb.style.transform = `scaleX(${clamp(o.k ?? 0, 0, 1).toFixed(3)})`; }
  // The police are after you: { heat, t: what is going on, v: how long, k: how full the bar is, bad }
  cop(o) { const E = this.copE; if (E.hidden !== !o) E.hidden = !o; if (!o) return; if (this.ch !== o.heat) { this.ch = o.heat; [...this.copL.children].forEach((e, i) => e.classList.toggle('on', i < o.heat)); } set(this.copT, o.t); set(this.copV, o.v); E.classList.toggle('bad', !!o.bad); this.copB.style.transform = `scaleX(${clamp(o.k, 0, 1).toFixed(3)})`; }
  // How something went: { kind, name, value, n: stars, note }
  result(r) { this.say('', 0); this.res.replaceChildren(h('small', r.kind), h('b', r.name), h('div', h('strong', r.value), stars(r.n, 3)), h('span', r.note)); this.res.hidden = true; void this.res.offsetWidth; this.res.hidden = false; clearTimeout(this.rt); this.rt = setTimeout(() => { this.res.hidden = true; }, 4600); }
  flash(k) { this.white.style.opacity = (k * 0.75).toFixed(2); }
  // Something you can start right here: { title, sub, go, label }
  card(c) { if (c === this.now) return; this.now = c; this.card1.hidden = !c; if (!c) return; const b = h('button.btn.red', { type: 'button', onclick: c.go }, icon('flag'), h('span', c.label ?? 'Start'), h('kbd', 'F')); b.addEventListener('pointerdown', (e) => e.stopPropagation()); this.card1.replaceChildren(h('div.m-ct', h('b', c.title), h('span', c.sub ?? '')), h('div.m-cb', b)); }

  update(dt) {
    const s = this.s, c = s.me.car, o = s.app.opt; this.k++; const v = Math.abs(c.vx) < 0.3 && c.speed < 0.5 ? 0 : c.kmh * (o.unit === 'mph' ? 0.6214 : 1); set(this.spd, String(Math.round(v))); set(this.gear, c.reverse ? 'R' : s.jobs?.race && !s.jobs.race.go ? 'N' : String(c.gear + 1)); const r = clamp(c.rpm / c.d.red, 0, 1); this.rev.style.transform = `scaleX(${r.toFixed(3)})`; this.dash.classList.toggle('red', r > 0.93); if (!this.nosb.hidden) this.nos.style.transform = `scaleX(${c.nos.toFixed(3)})`;
    const [on, a, what] = tiltOf(c, s.me.def.bike, s.me.land.air); this.dash.classList.toggle('drift', on); if (on) { set(this.ang, Math.round(a) + '°'); if (this.what !== what) { this.what = what; this.ang.dataset.t = what; } this.need.setAttribute('stroke-dasharray', `${clamp(a / 70, 0, 1) * 100} 100`); }
    const D = s.score, p = D?.pending ?? 0; this.sc.classList.toggle('live', p > 40); if (p > 40) { set(this.run, '+' + fmt(D.run)); set(this.mult, '×' + D.mult); } if (this.k % 2 === 0) this.mini.draw(); this.fade(dt);
  }
}
