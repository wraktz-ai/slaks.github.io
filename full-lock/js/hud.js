// Everything drawn over the road: speed, position, scores, map and call-outs.
import { h, icon, set } from './dom.js';
import { clamp, deg, fmt, lapTime, ordinal } from './util.js';

const SVG = 'http://www.w3.org/2000/svg', svg = (t, a) => { const e = document.createElementNS(SVG, t); for (const k in a) e.setAttribute(k, a[k]); return e; };

// The curved gauge beside the speed: how far a car is sideways, or how far a motorcycle leans over or stands on one wheel. Gives [on, degrees, what].
export const tiltOf = (c, bike, air) => {
  if (!bike) { const a = Math.abs(deg(c.beta)); return [a > 9 && a < 110 && c.speed > 5 && !air, a, '']; } if (c.down > 0 || air) return [false, 0, '']; const up = deg(c.up), a = Math.abs(deg(c.lean)); return Math.abs(up) > 7 ? [true, Math.abs(up), up > 0 ? 'Wheelie' : 'Stoppie'] : [a > 13 && c.speed > 3, a, 'Lean'];
};
// Call-outs shared by every kind of outing.
export class Calls {
  calls() { this.pops = h('div.h-pops'); this.big1 = h('div.h-big'); this.note = h('div.h-note'); this.noteT = 0; return [this.pops, this.big1, this.note]; }
  fade(dt) { if (this.noteT > 0 && (this.noteT -= dt) <= 0) this.note.classList.remove('on'); }
  // Short call-out in the middle of the screen.
  pop(main, pts, cls = '') { const e = h('div.pop' + (cls ? '.' + cls : ''), h('b', main), pts ? h('span', (pts > 0 ? '+' : '−') + fmt(Math.abs(pts))) : null); this.pops.append(e); while (this.pops.children.length > 3) this.pops.firstChild.remove(); setTimeout(() => e.remove(), 1500); }
  shout(t, cls = '') { this.shouts = (this.shouts ?? 0) + 1; this.big1.className = 'h-big ' + cls; set(this.big1, t); this.big1.classList.remove('go'); void this.big1.offsetWidth; this.big1.classList.add('go'); }
  clear() { this.shout(''); this.big1.classList.remove('go'); this.pops.replaceChildren(); this.note.classList.remove('on'); this.noteT = 0; }
  say(t, secs = 2.5) { set(this.note, t); this.note.classList.toggle('on', !!t); this.noteT = secs; }
}
export class Hud extends Calls {
  constructor(s) {
    super(); this.s = s; const { cfg } = s, m = cfg.mode, pos = m === 'race' && s.others.length, scored = m === 'drift' || m === 'free' || m === 'stunt';
    this.el = h('div.hud.m-' + m);
    this.tl = h('div.h-tl', pos ? h('div.h-pos', this.pos = h('b'), this.ofs = h('i')) : null, h('div.h-info', this.lap = h('span.h-lap'), this.time = h('span.h-time'), this.best = h('span.h-best')), this.map());
    this.sc = scored ? h('div.h-score', this.total = h('b', '0'), h('div.h-run', this.run = h('span'), this.mult = h('em'))) : m === 'tandem' ? this.duel() : m === 'time' ? h('div.h-score.t', this.big = h('b', '0:00.00'), this.delta = h('span.h-delta')) : null;
    if (scored && cfg.goals) this.sc.append(this.goal = h('div.h-goal', h('u'), cfg.goals.map(() => h('i', icon('star')))));
    this.dash = h('div.h-dash', h('div.h-ang', this.arc = this.gauge(), this.ang = h('b')), h('div.h-rev', this.rev = h('i')), h('div.h-spd', this.gear = h('em', 'N'), this.spd = h('b', '0'), h('span', s.app.opt.unit === 'mph' ? 'mph' : 'km/h')), this.nosb = h('div.h-nos', this.nos = h('i')));
    const calls = this.calls(); this.el.append(this.tl, h('div.h-tc', this.sc), this.dash, ...calls); this.nosb.hidden = !s.me.car.d.nitro; this.k = 0;
  }
  // Track outline with a dot for every car.
  map() {
    const t = this.s.track, st = Math.max(1, Math.round(5 / t.step)); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, d = ''; for (let i = 0; i < t.n; i += st) { x0 = Math.min(x0, t.X[i]); x1 = Math.max(x1, t.X[i]); z0 = Math.min(z0, t.Z[i]); z1 = Math.max(z1, t.Z[i]); }
    const k = 92 / Math.max(x1 - x0, z1 - z0), ox = 50 + (x0 + x1) / 2 * k, oy = 50 + (z0 + z1) / 2 * k; this.mp = (x, z) => [ox - x * k, oy - z * k]; for (let i = 0; i < t.n; i += st) { const [a, b] = this.mp(t.X[i], t.Z[i]); d += (i ? 'L' : 'M') + a.toFixed(1) + ' ' + b.toFixed(1); }
    const e = svg('svg', { viewBox: '0 0 100 100', class: 'h-map' }); e.append(svg('path', { d: d + 'Z', class: 'a' }), svg('path', { d: d + 'Z', class: 'b' })); const [a, b] = this.mp(t.X[0], t.Z[0]); e.append(svg('circle', { cx: a, cy: b, r: 2.6, class: 's' }));
    this.dots = [...this.s.others, this.s.me].map((o) => { const c = svg('circle', { r: o === this.s.me ? 5 : 3.6, class: o === this.s.me ? 'me' : 'ot' }); e.append(c); return [o, c]; }); return e;
  }
  gauge() { const e = svg('svg', { viewBox: '0 0 120 40' }); e.append(svg('path', { d: 'M8 36A74 74 0 0 1 112 36', class: 'g0' })); this.need = svg('path', { d: 'M8 36A74 74 0 0 1 112 36', class: 'g1', pathLength: 100, 'stroke-dasharray': '0 100' }); e.append(this.need); return e; }
  duel() { const s = this.s, side = (n, c) => h('div.d-' + c, h('small', n), this['d' + c] = h('b', '0.0')); return h('div.h-duel', side(s.app.opt.name || 'YOU', 'me'), h('div.d-mid', this.role = h('em'), h('div.d-bar', this.bar = h('i')), this.near = h('span')), side(s.others[0]?.name ?? '', 'ot')); }

  update(dt) {
    const s = this.s, c = s.me.car, o = s.app.opt; this.k++; const mph = o.unit === 'mph', v = Math.abs(c.vx) < 0.3 && c.speed < 0.5 ? 0 : c.kmh * (mph ? 0.6214 : 1); set(this.spd, String(Math.round(v))); set(this.gear, c.reverse ? 'R' : s.state === 'count' ? 'N' : String(c.gear + 1)); const r = clamp(c.rpm / c.d.red, 0, 1); this.rev.style.transform = `scaleX(${r.toFixed(3)})`; this.dash.classList.toggle('red', r > 0.93);
    if (!this.nosb.hidden) this.nos.style.transform = `scaleX(${c.nos.toFixed(3)})`;
    const [on, a, what] = tiltOf(c, s.me.def.bike, c.fly); this.dash.classList.toggle('drift', on); if (on) { set(this.ang, Math.round(a) + '°'); if (this.what !== what) { this.what = what; this.ang.dataset.t = what; } this.need.setAttribute('stroke-dasharray', `${clamp(a / 70, 0, 1) * 100} 100`); }
    if (this.k % 3 === 0) for (const [q, e] of this.dots) { const [x, y] = this.mp(q.car.x, q.car.z); e.setAttribute('cx', x.toFixed(1)); e.setAttribute('cy', y.toFixed(1)); }
    if (this.pos && this.k % 6 === 0) { set(this.pos, String(s.me.place)); set(this.ofs, ordinal(s.me.place).slice(String(s.me.place).length) + ' / ' + (s.others.length + 1)); }
    if (s.laps) set(this.lap, `LAP ${clamp(s.me.lap + 1, 1, s.laps)}/${s.laps}`); else if (s.cfg.mode === 'free') set(this.lap, 'FREE RUN');
    if (this.big) { set(this.big, lapTime(s.me.lap >= 0 ? s.lapT : 0)); set(this.best, s.bestLap ? 'BEST ' + lapTime(s.bestLap) : s.cfg.times ? 'GOLD ' + lapTime(s.cfg.times[2]) : ''); } else if (s.cfg.mode !== 'free') set(this.time, lapTime(s.T));
    const D = s.score; if (this.total && D) { set(this.total, fmt(D.total)); const p = D.pending; this.sc.classList.toggle('live', p > 40); if (p > 40) { set(this.run, '+' + fmt(D.run)); set(this.mult, '×' + D.mult); } if (this.goal) { const G = s.cfg.goals; if (this.G !== G) { this.G = G; G.forEach((g, i) => { this.goal.children[i + 1].style.left = `${g / G[2] * 100}%`; }); } this.goal.firstChild.style.transform = `scaleX(${clamp(D.total / G[2], 0, 1).toFixed(3)})`; } }
    if (this.bar) { set(this.dme, s.judge.me.score.toFixed(1)); set(this.dot, s.judge.ot.score.toFixed(1)); set(this.role, s.role === 'lead' ? 'LEAD' : 'CHASE'); this.bar.style.transform = `scaleX(${clamp(s.passK, 0, 1).toFixed(3)})`; const near = s.gap; set(this.near, near < 60 ? near.toFixed(0) + ' m' : ''); this.near.className = near < 9 ? 'hot' : ''; }
    this.fade(dt);
  }
}
