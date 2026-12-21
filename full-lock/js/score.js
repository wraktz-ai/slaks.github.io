// Drift scoring. DriftScore pays points for free runs; Judge marks a tandem pass out of 100.
import { clamp, deg, smooth, wrapPi } from './util.js';

const STEPS = [0, 2.6, 6, 10.5, 16]; // seconds of chain needed for x1..x5
export const GRADES = [['S', 0.86, 900], ['A', 0.68, 500], ['B', 0.46, 220], ['C', 0.24, 60]];

export class DriftScore {
  constructor(track) { this.track = track; this.total = 0; this.best = 0; this.ev = []; this.clips = 0; this.top = 0; this.long = 0; this.mark = []; this.drop(); this.corner = null; this.slideT = 0; this.runT = 0; }
  drop() { this.run = 0; this.t = 0; this.gap = 9; this.mult = 1; this.dir = 0; this.wall = 0; this.big = 0; }
  say(type, pts = 0, extra) { this.run += pts; this.ev.push({ type, pts, extra }); }
  get pending() { return Math.round(this.run * this.mult); }
  bank() { const p = this.pending; if (p >= 50) { this.total += p; this.best = Math.max(this.best, p); this.ev.push({ type: 'bank', pts: p }); } this.drop(); }
  // q: place on track, hit: impact speed since the last call
  update(dt, c, q, hit = 0) {
    const ab = Math.abs(c.beta), v = c.speed, a = deg(ab), on = a > 11 && a < 100 && v > 5.5 && !c.off; this.runT += dt; this.on = on; this.angle = on ? a : 0;
    if (hit > 4.2 && this.gap < 2) { const keep = Math.round(this.run * 0.3); this.total += keep; const lost = this.pending - keep; this.drop(); if (lost > 200) this.ev.push({ type: 'crash', pts: -lost }); }
    if (a >= 100 && v > 3 && this.gap < 2) { const had = this.pending; this.drop(); if (had > 200) this.ev.push({ type: 'spin', pts: -had }); }
    if (on) {
      this.t += dt; this.gap = 0; this.slideT += dt; this.long = Math.max(this.long, this.t); this.top = Math.max(this.top, a);
      const g = Math.sign(c.beta); if (this.dir && g !== this.dir && a > 16) { this.say('switch', 200); this.dir = g; } else if (!this.dir) this.dir = g;
      const f = clamp((a - 8) / 30, 0, 1) + clamp((a - 38) / 55, 0, 0.5), sp = clamp(v / 16, 0.3, 1.9); this.run += 165 * f * sp * dt;
      let m = 1; while (m < 5 && this.t >= STEPS[m]) m++; if (m > this.mult) { this.mult = m; this.ev.push({ type: 'mult', pts: 0, extra: m }); }
      this.big = a > 52 ? this.big + dt : 0; if (this.big > 0.9) { this.big = -4; this.say('angle', 300); }
      const room = Math.min(q.wl - q.lat, q.lat + q.wr) - Math.abs(Math.sin(c.psi - Math.atan2(q.tx, q.tz))) * 2.3 - 0.9; this.wall = room < 0.75 && v > 9 ? this.wall + dt : Math.min(0, this.wall); if (this.wall > 0.22) { this.wall = -2.5; this.say('wall', 350); }
    } else if (this.gap < 9) { this.gap += dt; if (this.gap > 1.5) this.bank(); }
    this.corners(dt, c, q, on, a);
  }
  // Marks each bend for angle and for how close the car passes the clipping point.
  corners(dt, c, q, on, a) {
    const T = this.track, k = T.corners.findIndex((z) => { const n = T.idx(z.i1 - z.i0), d = T.idx(q.i - z.i0); return d <= n; });
    if (this.corner && this.corner.k !== k) { const z = this.corner; this.corner = null; if (z.d > 6) { const s = z.s / z.d, g = GRADES.find((x) => s >= x[1]); if (g && this.gap < 1.5) this.say('corner', g[2], { grade: g[0], n: z.k + 1 }); this.mark[z.k] = g ? g[0] : 'D'; } }
    if (k < 0) return; const z = T.corners[k]; this.corner ??= { k, s: 0, d: 0, clip: false }; const w = this.corner, step = c.speed * dt; w.d += step; const same = Math.sign(c.beta) === z.dir; w.s += step * (on && same ? clamp((a - 8) / 27, 0, 1) : 0);
    if (!w.clip && Math.abs(((q.i - z.apex + T.n * 1.5) % T.n) - T.n / 2) <= 4) { const d = q.hw - q.lat * z.dir - 1.1 - Math.abs(Math.sin(c.beta)) * 1.1; if (on && d < 2) { w.clip = true; this.clips++; this.say('clip', Math.round((150 + 350 * clamp(1 - Math.max(0, d) / 2, 0, 1)) / 10) * 10, { k }); } }
  }
  finish() { this.bank(); return this.total; }
}

// Tandem judging. line: the drift line both cars are compared with.
export class Judge {
  constructor(track, line, role, form = 1) { this.track = track; this.line = line; this.role = role; this.form = form; this.w = 0; this.A = 0; this.L = 0; this.S = 0; this.pen = 0; this.ev = []; this.near = 0; }
  zone(i) { const T = this.track; for (const z of T.corners) if (T.idx(i - z.i0) <= T.idx(z.i1 - z.i0)) return z; return null; }
  // me/other: { v, beta, x, z, psi }, q: my place, gap: metres behind the leader (chase only)
  update(dt, me, q, other, hit = 0, off = false) {
    this.cool = Math.max(0, (this.cool ?? 0) - dt); if (hit > 3 && !this.cool) { this.cool = 1.6; this.pen += clamp(hit * 0.55, 2, 5); this.ev.push('hit'); } if (Math.abs(me.beta) > 1.75 && me.v > 2 && !this.spun) { this.spun = true; this.pen += 18; this.ev.push('spin'); } if (Math.abs(me.beta) < 0.3) this.spun = false; if (off) this.pen += dt * 6;
    const z = this.zone(q.i); if (!z) return; const st = Math.max(me.v, 3) * dt, a = Math.abs(deg(me.beta)), same = Math.sign(me.beta) === z.dir; this.w += st; const ang = same ? clamp((a - 8) / 26, 0, 1) : 0;
    if (this.role === 'lead') { const i = this.track.idx(q.i); this.A += st * ang; this.L += st * clamp(1.25 - Math.abs(q.lat - this.line.e[i]) / (q.hw * 0.95), 0, 1) * (same || a < 10 ? 1 : 0.4); this.S += st * clamp(me.v / Math.max(8, this.line.v[i]) * 1.02, 0, 1); }
    else { const d = Math.hypot(me.x - other.x, me.z - other.z); this.near = clamp(1.12 - Math.max(0, d - 5.5) / 13, 0, 1); this.A += st * ang; this.L += st * this.near; this.S += st * clamp(1.15 - Math.abs(deg(wrapPi(me.beta - other.beta))) / 34, 0, 1) * smooth(4, 14, a); }
  }
  get score() { if (this.w < 1) return 0; const { A, L, S, w } = this, s = this.role === 'lead' ? 0.42 * A + 0.28 * L + 0.3 * S : 0.28 * A + 0.46 * L + 0.26 * S; return clamp(Math.round((s / w * 100 * this.form - this.pen) * 10) / 10, 0, 100); }
}
