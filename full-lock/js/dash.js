// The instruments at the foot of the road view: a wide rev counter with a needle, gear, speed, nitro and the angle of the slide.
// And a small plan of the car that shows what is bent or gone.
import { h, set } from './dom.js';
import { clamp, deg } from './util.js';

const NS = 'http://www.w3.org/2000/svg';
export const svg = (t, a = {}, ...k) => { const e = document.createElementNS(NS, t); for (const n in a) e.setAttribute(n, a[n]); e.append(...k); return e; };

// The scale is a slice of a circle much larger than the dial, so it stays low and leaves the road free.
const CX = 120, CY = 160, HALF = 44, at = (f, r) => { const a = (f * 2 - 1) * HALF * Math.PI / 180; return `${(CX + Math.sin(a) * r).toFixed(1)} ${(CY - Math.cos(a) * r).toFixed(1)}`; }, arc = (r, a = 0, b = 1) => `M${at(a, r)}A${r} ${r} 0 0 1 ${at(b, r)}`, SLIDE = 'M8 36A74 74 0 0 1 112 36';

// The curved gauge beside the speed: how far a car is sideways, or how far a motorcycle leans over or stands on one wheel. Gives [on, degrees, what].
export const tiltOf = (c, bike, air) => {
  if (!bike) { const a = Math.abs(deg(c.beta)); return [a > 9 && a < 110 && c.speed > 4 && !air, a, '']; } if (c.down > 0 || air) return [false, 0, '']; const up = deg(c.up), a = Math.abs(deg(c.lean)); return Math.abs(up) > 7 ? [true, Math.abs(up), up > 0 ? 'Wheelie' : 'Stoppie'] : [a > 13 && c.speed > 3, a, 'Lean'];
};
export class Dash {
  constructor(s) {
    const d = s.me.car.d, top = this.top = Math.ceil((d.red + 350) / 1000) * 1000, n = top / 1000, red = d.red / top, face = svg('svg', { viewBox: '0 0 240 92', class: 't-face' }), L = { tk: '', 'tk b': '', 'tk hot': '' }, many = n > 11 ? 2 : 1; this.car = s.me.car;
    face.append(svg('path', { d: `${arc(158, -0.034, 1.034)}L227 83Q225 92 215 92H25Q15 92 13 83Z`, class: 'pod' }), svg('path', { d: arc(150), class: 'base' }), svg('path', { d: arc(148, red), class: 'zone' }), this.fill = svg('path', { d: arc(148), class: 'fill', pathLength: 100, 'stroke-dasharray': '0 200' }));
    for (let i = 0; i <= n * 4; i++) { const f = i / (n * 4), big = i % 4 === 0; L[f >= red - 1e-6 ? 'tk hot' : big ? 'tk b' : 'tk'] += `M${at(f, 144)}L${at(f, big ? 134 : i % 2 ? 140 : 138)}`; if (big && (i / 4) % many === 0) { const [x, y] = at(f, 124).split(' '); face.append(svg('text', { x, y: +y + 4 }, String(i / 4))); } }
    for (const k in L) face.append(svg('path', { d: L[k], class: k }));
    const slide = svg('svg', { viewBox: '0 0 120 40' }, svg('path', { d: SLIDE, class: 'g0' }), this.need = svg('path', { d: SLIDE, class: 'g1', pathLength: 100, 'stroke-dasharray': '0 100' }));
    this.el = h('div.h-dash', h('div.h-ang', slide, this.ang = h('b')), h('div.t', face, this.ndl = h('i.t-ndl'), h('div.t-mid', this.gear = h('em', 'N'), this.spd = h('b', '0'), h('span', s.app.opt.unit === 'mph' ? 'mph' : 'km/h')), this.nosb = h('div.h-nos', this.nos = h('i')))); this.nosb.hidden = !d.nitro; this.f = 0; this.what = ''; this.bike = !!s.me.def.bike; this.mph = s.app.opt.unit === 'mph';
  }
  // v: speed in km/h. slip: whether to show the angle of the slide. air: off the ground.
  update(gear, v, slip = true, air = false) {
    const c = this.car, f = clamp(c.rpm / this.top, 0, 1), q = Math.round(f * 80), hot = c.rpm / c.d.red > 0.94, [show, a, what] = tiltOf(c, this.bike, air || c.fly), on = slip && show;
    set(this.spd, String(Math.round(this.mph ? v * 0.6214 : v))); set(this.gear, gear); this.ndl.style.transform = `rotate(${((f * 2 - 1) * HALF).toFixed(1)}deg)`;
    if (q !== this.q) { this.q = q; this.fill.setAttribute('stroke-dasharray', `${(q / 0.8).toFixed(1)} 200`); } if (hot !== this.hot) { this.hot = hot; this.el.classList.toggle('red', hot); } if (on !== this.on) { this.on = on; this.el.classList.toggle('drift', on); }
    if (!this.nosb.hidden) this.nos.style.transform = `scaleX(${c.nos.toFixed(3)})`; if (on) { if (what !== this.what) this.ang.dataset.t = this.what = what; set(this.ang, Math.round(a) + '°'); this.need.setAttribute('stroke-dasharray', `${(clamp(a / 70, 0, 1) * 100).toFixed(1)} 100`); }
  }
}

// ---------- plan of the car ----------
const ZONE = { f: 'M13 27V19Q13 6 30 5Q47 6 47 19V27Q30 20 13 27Z', b: 'M12.5 85V92Q13 104 30 105Q47 104 47.5 92V85Q30 91 12.5 85Z', l: 'M12.8 30L12.5 82L17.5 78L18 37Z', r: 'M47.2 30L47.5 82L42.5 78L42 37Z' }, WHEEL = [[6, 18], [48, 18], [6, 76], [48, 76]];
export class Plan {
  constructor(s) {
    this.s = s; this.k = 0; const mid = s.me.def.spec.bal < 0.47, e = this.el = svg('svg', { viewBox: '0 0 60 110', class: 'h-hurt', 'aria-hidden': 'true' }); this.z = {};
    e.append(svg('path', { d: 'M13 19Q13 6 30 5Q47 6 47 19L47.5 92Q47 104 30 105Q13 104 12.5 92Z', class: 'shell' })); for (const k in ZONE) e.append(this.z[k] = svg('path', { d: ZONE[k], class: 'z' })); e.append(this.z.e = svg('path', { d: `M24 ${mid ? 71 : 27}h12v9h-12z`, class: 'z' })); this.w = WHEEL.map(([x, y]) => { const w = svg('rect', { x, y, width: 6, height: 15, class: 'z' }); e.append(w); return w; });
  }
  paint(e, n) { if (e._n !== n) { e._n = n; e.setAttribute('class', 'z' + (n ? ` w${n}` : '')); } }
  // True when the car will not get anywhere without help.
  update() {
    if (this.k++ % 8) return this.sad; const { s } = this, d = s.crash?.status(s.me), grade = (v, a = 0.1, b = 0.45) => (v > b ? 2 : v > a ? 1 : 0); this.sad = !!d?.stuck; const on = !!d && d.worst > 0.1; if (on !== this.on) { this.on = on; this.el.classList.toggle('on', on); } if (!on) return this.sad;
    for (const k of ['f', 'b', 'l', 'r']) this.paint(this.z[k], grade(d[k])); this.paint(this.z.e, grade(d.engine, 0.15, 0.7)); d.wheels.forEach((n, i) => this.paint(this.w[i], n === 2 ? 3 : n)); return this.sad;
  }
}
