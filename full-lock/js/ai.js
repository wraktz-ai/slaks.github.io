// Computer drivers. Racers use the same physics as the player; the tandem partner follows a drawn drift line.
import { clamp, lerp, smooth, damp, wrapPi, rad } from './util.js';
import { G, DT, make } from './physics.js';

// Shared per-track line data, worked out once.
export function lineFor(track) {
  if (!track.line) { const e = track.racingLine(1.5), k = track.lineCurvature(e); track.line = { e, k }; }
  return track.line;
}

// Sideways acceleration that would carry the car along a line up ahead. Feeds the drift line aid.
const gt = {};
export function guideFor(track, line, c, q) {
  const v = c.speed; if (v < 5) return null; const Ld = 6 + v * 0.55, f = q.fi + Ld / track.step; track.fill(gt, f); const off = line.e[track.idx(Math.round(f))];
  const tx = gt.x + gt.tz * off - c.x, tz = gt.z - gt.tx * off - c.z, err = wrapPi(Math.atan2(tx, tz) - Math.atan2(c.wx, c.wz)); return 2 * Math.sin(clamp(err, -1.3, 1.3)) / Math.hypot(tx, tz) * v * v;
}

export class Racer {
  constructor(car, track, opt = {}) {
    this.car = car; this.track = track; this.skill = opt.skill ?? 0.9; this.name = opt.name; this.line = lineFor(track); this.q = {}; this.t = {}; this.lane = 0; this.laneT = 0; this.stuck = 0; this.wob = Math.random() * 9; this.mist = 0; this.boost = 1;
    this.plan(); this.lap = 0; this.prog = 0;
  }
  plan() {
    const { d } = this.car, mu = Math.min(d.muF, d.muR) * this.track.grip, sk = this.skill;
    const acc = (v) => Math.min(mu * G * (d.awdF === 1 ? 0.5 : d.awdF ? 0.9 : 0.55), Math.max(0.3, (d.hp * 745.7 * 0.8 / Math.max(v, 6) - d.drag * v * v) / d.kg));
    this.v = this.track.speedProfile(this.line.k, { ay: mu * G * lerp(0.58, d.bike ? 0.84 : 0.88, sk) * (this.track.grip < 0.8 ? 0.9 : 1), brake: (d.bike ? d.stop * d.brake : mu * G) * lerp(0.55, 0.82, sk), acc, top: d.top });
  }
  // cars: everything on track, player: for keeping races close
  think(dt, cars, player) {
    const c = this.car, tr = this.track, q = tr.locate(c.x, c.z, this.q), v = c.speed, n = tr.n; this.wob += dt;
    // ---- room to pass ----
    let want = 0, slow = 1, cap = 1e3; const base = this.line.e[q.i], bike = c.d.bike, W = bike ? 1.7 : 2.5; // a motorcycle needs less room beside it
    for (const o of cars) {
      if (o === c) continue; const dx = o.x - c.x, dz = o.z - c.z, al = dx * q.tx + dz * q.tz, side = dx * q.tz - dz * q.tx; if (al < -4 || al > 6 + v * 0.75) continue;
      const cl = v - (o.wx * q.tx + o.wz * q.tz); if (al > 5 && cl < 0.3) continue; if (bike && cl > 0 && al > 1.5 && Math.abs(side) < 0.95 && al < 2.8 + cl * 0.85) cap = Math.min(cap, v - cl); // no running into the back of somebody
      if (Math.abs(side) < W) { const room = side > 0 ? q.lat - 1.2 + q.hw : q.hw - q.lat - 1.2, dir = room > 2.2 ? -Math.sign(side || 1) : Math.sign(side || 1); want = side + dir * (W + 0.2) + q.lat - base; if (al < 7 + cl && Math.abs(side) < W - 0.6 && al > 2) slow = Math.min(slow, bike ? 0.8 : 0.86); }
      else if (Math.abs(al) < (bike ? 2.8 : 4.8) && Math.abs(side) < W + 0.6) want = q.lat - base - Math.sign(side) * 0.8;
    }
    this.laneT = want; this.lane = bike ? this.lane + clamp((want - this.lane) * 2, want ? -1.8 : -0.9, want ? 1.8 : 0.9) * dt : damp(this.lane, this.laneT, this.laneT ? 2.2 : 0.8, dt); if (bike) slow *= Math.sqrt(clamp(1 - this.lane * this.line.k[tr.idx(Math.round(q.fi + (2 + v * 0.4) / tr.step))] * 1.6, 0.55, 1)); // off the ideal line a bend is tighter
    // ---- steer at a point up the road ----
    // A motorcycle needs a moment to tip over, so its rider steers from where the bike will be by then.
    let px = c.x, pz = c.z, course = v > 2 ? Math.atan2(c.wx, c.wz) : c.psi, ahead = 0; if (c.d.bike && v > 3) { const T = Math.min(0.55, 0.3 / c.d.quick), turn = G * Math.tan(c.lean) / Math.max(v, 4) * T * 0.8; ahead = v * T; px += Math.sin(course + turn * 0.5) * ahead; pz += Math.cos(course + turn * 0.5) * ahead; course += turn; }
    const Ld = clamp(4.5 + v * 0.42, 6, 26), a = q.fi + (ahead + Ld) / tr.step; tr.fill(this.t, a); const ia = tr.idx(Math.round(a)), lim = this.t.hw - 1.3, off = clamp(this.line.e[ia] + this.lane + Math.sin(this.wob * 0.5) * 0.25 * (1 - this.skill), -lim, lim);
    const tx = this.t.x + this.t.tz * off - px, tz = this.t.z - this.t.tx * off - pz, dist = Math.hypot(tx, tz), err = wrapPi(Math.atan2(tx, tz) - course);
    const ay = clamp(2 * Math.sin(clamp(err, -1.4, 1.4)) / dist * v * v, -30, 30), qx = clamp(ay / (c.d.muF * tr.grip * G), -1, 1); let st = c.ask(ay, tr.grip) + err * 0.35 * (1 - smooth(6, 16, v)) * 3;
    // ---- speed ----
    const look = tr.idx(Math.round(q.fi + (1.5 + v * 0.12) / tr.step)), edge = Math.abs(q.lat) > q.hw ? 0.8 : 1, vt = Math.min(cap, this.v[look] * slow * edge * this.boost); let gas = 0, brake = 0; const dv = vt - v;
    if (dv > -0.4) gas = clamp(0.35 + dv * 0.7, 0, 1); else if (dv < -1) brake = clamp(-dv * 0.28, 0, 1);
    gas *= 1 - 0.75 * clamp(c.d.hp / c.d.kg / 0.4, 0, 1) * Math.pow(Math.abs(qx), 1.5); if (Math.abs(err) > 0.5 && v > 9) gas = Math.min(gas, 0.35);
    Object.assign(c.in, { steer: clamp(st, -1, 1), gas, brake, hand: 0, nos: c.d.nitro && gas > 0.95 && Math.abs(this.line.k[look]) < 0.004 && v > 18 ? 1 : 0 });
    // ---- unstick ----
    const along = c.wx * q.tx + c.wz * q.tz; this.stuck = along < 1.5 && this.go !== false && !(c.down > 0) ? this.stuck + dt : Math.max(0, this.stuck - dt * 2);
    if (this.stuck > 2.2) { const o = clamp(q.lat, -q.hw + 1.5, q.hw - 1.5), p = tr.offset(q, o); if (!cars.some((k) => k !== c && Math.hypot(k.x - p.x, k.z - p.z) < 5)) { c.reset(p.x, p.z, Math.atan2(q.tx, q.tz), 7); this.stuck = 0; } }
  }
}

// ---------- drift line ----------
// Lateral position, slip angle and speed for a car sliding the whole lap. Angle leads each bend and swaps sides between them.
export function driftLine(track, { angle = rad(38), ay = 8.2, vMax = 27, vMin = 8.5 } = {}) {
  const { n, step } = track, e0 = (track.wide ??= track.racingLine(1.9)), e = new Float32Array(n), b = new Float32Array(n); let k = track.lineCurvature(e0);
  const sm = (a, r) => { const o = new Float32Array(n); let s = 0; for (let i = -r; i <= r; i++) s += a[track.idx(i)]; for (let i = 0; i < n; i++) { o[i] = s / (2 * r + 1); s += a[track.idx(i + r + 1)] - a[track.idx(i - r)]; } return o; };
  const lead = Math.round(5 / step), raw = new Float32Array(n);
  for (const c of track.corners) { const N = track.idx(c.i1 - c.i0), A = angle * clamp(1.2 - c.R / 170, 0.45, 1); for (let j = -lead; j < N - Math.round(3 / step); j++) raw[track.idx(c.i0 + j)] = c.dir * A; }
  // short gaps between bends are carried through as a held slide or a quick switch
  const r1 = sm(raw, Math.round(7 / step)), r2 = sm(r1, Math.round(5 / step)); for (let i = 0; i < n; i++) { b[i] = r2[i]; e[i] = e0[i] * 0.85; }
  const es = sm(e, 4); k = track.lineCurvature(es); const v = track.speedProfile(k, { ay: ay * track.grip, brake: 5.5, acc: () => 3.6, top: vMax });
  for (let i = 0; i < n; i++) v[i] = Math.max(v[i], vMin); return { e: es, b, v: sm(v, 3), k };
}

// The tandem partner. As lead it runs the line at its own pace; as chaser it hangs off the player's door.
export class Tandem {
  constructor(car, track, opt = {}) { this.car = car; this.track = track; this.skill = opt.skill ?? 0.7; this.line = driftLine(track, { angle: lerp(rad(28), rad(44), this.skill), ay: lerp(7, 9.2, this.skill), vMax: lerp(21, 29, this.skill) }); this.fi = 0; this.v = 0; this.lat = 0; this.b = 0; this.push = 0; this.q = {}; this.scale = 1; }
  place(fi, lat = 0) { this.fi = fi; this.lat = lat; this.v = 0; this.b = 0; this.move(0); }
  sample(A, fi) { const i = Math.floor(fi), a = this.track.idx(i), b = this.track.idx(i + 1), f = fi - i; return A[a] + (A[b] - A[a]) * f; }
  lead(dt, go) { const vt = go ? this.sample(this.line.v, this.fi + this.v * 0.1 / this.track.step) * this.scale : 0; this.v += clamp(vt - this.v, -7 * dt, 4.6 * dt); this.run(dt, this.sample(this.line.e, this.fi), this.sample(this.line.b, this.fi), 2.2); }
  // p: player's place on track {fi, lat}, pv: speed, pb: slip angle; gap in metres (centre to centre)
  chase(dt, p, pv, pb, gap) {
    const n = this.track.n; let d = (p.fi - this.fi) % n; if (d < -n / 2) d += n; if (d > n / 2) d -= n; d *= this.track.step; const err = d - gap, vt = clamp(pv + clamp(err * 0.9, -7, 9), 0, 40);
    this.v += clamp(vt - this.v, -11 * dt, lerp(6.5, 9, this.skill) * dt); const own = this.sample(this.line.b, this.fi), copy = lerp(own, pb, 0.45), side = this.sample(this.line.e, this.fi); this.run(dt, clamp(lerp(side, p.lat, 0.35), -p.hw + 1.5, p.hw - 1.5), copy, 1.8);
  }
  run(dt, lat, b, kl) {
    this.push = damp(this.push, 0, 1.5, dt); this.lat = damp(this.lat, lat + this.push, kl, dt); const go = smooth(5, 11, this.v); this.bv = lerp(this.bv ?? 0, (b * go - this.b) * 6.5, 1 - Math.exp(-7 * dt)); this.b += this.bv * dt;
    this.move(dt);
  }
  move(dt) {
    const tr = this.track, c = this.car, q = tr.fill(this.q, this.fi), cur = 1 - this.lat * q.k; this.fi += this.v * dt / (Math.max(0.3, cur) * tr.step); if (this.fi > tr.n) this.fi -= tr.n; tr.fill(q, this.fi);
    const px = q.x + q.tz * this.lat, pz = q.z - q.tx * this.lat, dx = px - c.x, dz = pz - c.z, course = dt && Math.hypot(dx, dz) > 0.02 ? Math.atan2(dx, dz) : Math.atan2(q.tx, q.tz), psi = course + this.b;
    c.px = c.x; c.pz = c.z; c.ppsi = c.psi; const pr = c.r; c.r = dt ? clamp(wrapPi(psi - c.psi) / dt, -4, 4) : 0; c.x = px; c.z = pz; c.psi = psi; c.vx = this.v * Math.cos(this.b); c.vy = -this.v * Math.sin(this.b); c.beta = this.b; c.ay = this.v * this.v * q.k; c.slope = q.slope; q.lat = this.lat;
    const ab = Math.abs(this.b), hold = this.v / Math.max(0.5, Math.cos(this.b)); c.wr = lerp(this.v, hold * 1.25 + 1, smooth(0.1, 0.35, ab)); c.wf = c.vx; c.slipR = Math.hypot(c.wr - c.vx, c.vy); c.slipF = ab * 2; c.sliding = smooth(rad(9), rad(20), ab) * smooth(2.5, 7, this.v);
    c.delta = damp(c.delta, clamp(-this.b * 0.85 + q.k * 2.6 * (1 - c.sliding), -c.d.lock, c.d.lock), 14, dt); c.angF += c.wf / c.def.tyre.rF * dt; c.angR += c.wr / c.def.tyre.rR * dt;
    c.roll = damp(c.roll, clamp(c.ay * 0.008, -0.08, 0.08), 6, dt); c.pitch = damp(c.pitch, -0.008, 5, dt); let g = 0; while (g < c.d.vg.length - 1 && hold > c.d.vg[g] * 0.86) g++; c.gear = g; c.rpm = clamp(c.wr / c.d.vg[g], 0.15, 1) * c.d.red; c.in.gas = this.v > 1 ? 0.8 : 0; c.boost = 0.7;
  }
}

// Drives the player's car round in a slide using only the normal controls. Used for the attract mode and for testing that every course can be drifted.
export class DriftBot {
  constructor(car, track, opt = {}) { this.car = car; this.track = track; this.line = driftLine(track, { angle: Math.min(car.d.lock * 0.9, rad(46)), ay: opt.ay ?? 7.6, vMax: opt.vMax ?? 26 }); this.q = {}; this.t = {}; this.stuck = 0; this.hb = 0; }
  think(dt) {
    const c = this.car, tr = this.track, L = this.line, q = tr.locate(c.x, c.z, this.q), v = c.speed, la = tr.idx(Math.round(q.fi + (1 + v * 0.3) / tr.step)), b = L.b[la], vt = L.v[tr.idx(Math.round(q.fi + (1 + v * 0.18) / tr.step))];
    const Ld = 5 + v * 0.5; tr.fill(this.t, q.fi + Ld / tr.step); const off = L.e[tr.idx(Math.round(q.fi + Ld / tr.step))], tx = this.t.x + this.t.tz * off - c.x, tz = this.t.z - this.t.tx * off - c.z, course = v > 2 ? Math.atan2(c.wx, c.wz) : c.psi, err = wrapPi(Math.atan2(tx, tz) - course); // + = need to go left
    let st, gas = 1, hand = 0, brake = 0; const big = Math.min(c.d.lock * 0.98, rad(56));
    if (Math.abs(b) > 0.12 && v > 7) { const g = Math.sign(b); st = g * Math.pow(clamp(Math.abs(b) / big + 0.12, 0, 1), 1.25) + g * clamp(err * g * 1.6, -0.6, 0.3); if (c.beta * g < 0.16 && v > 11 && this.hb < -1.2) this.hb = 0.26; }
    else st = clamp(err * 2.6, -1, 1);
    st = clamp(st, -1, 1); this.st = (this.st ?? 0) + clamp(st - (this.st ?? 0), -6 * dt, 6 * dt); st = this.st;
    this.hb -= dt; if (this.hb > 0 && v > 9) hand = 1; const dv = vt - v; if (dv < -0.8) { gas = clamp(1 + dv * 0.3, 0.25, 1); if (dv < -3) brake = clamp(-dv * 0.1, 0, 0.7); }
    Object.assign(c.in, { steer: st, gas, brake, hand, nos: 0 }); const along = c.wx * q.tx + c.wz * q.tz; this.stuck = along < 1.5 ? this.stuck + dt : 0;
    if (this.stuck > 1.6) { c.reset(q.x, q.z, Math.atan2(q.tx, q.tz), 8); this.stuck = 0; this.resets = (this.resets ?? 0) + 1; }
  }
}

// One flying lap by a tidy computer driver, handed over in slices so whoever asks for it can keep drawing. Laps are remembered.
const laps = new Map();
export function* timedLap(def, setup, track) {
  const key = JSON.stringify([def.id, setup.parts, setup.swap, setup.tune, setup.kit, setup.stance, track.def.id, !!track.def.reverse]); if (laps.has(key)) return laps.get(key); if (laps.size > 300) laps.clear();
  const c = make(def, setup), r = new Racer(c, track, { skill: 0.86 }), q = {}, s = track.fill({}, track.n - 40); r.wob = 0; c.reset(s.x, s.z, Math.atan2(s.tx, s.tz), 15); let t = 0, n = 0, from = null, last = null, lap = 120;
  while (t < 400) { r.think(DT, [c], c); track.locate(c.x, c.z, q); c.walls(q); const over = Math.abs(q.lat) - q.hw - 0.9; c.surf = track.grip * (over > 0 ? track.def.off : 1); c.slope = q.slope * Math.cos(c.psi - Math.atan2(q.tx, q.tz)); c.step(DT); c.hit = 0; t += DT; if (last !== null && last > track.len * 0.75 && q.s < track.len * 0.25) { if (from !== null) { lap = t - from; break; } from = t; } last = q.s; if (++n % 200 === 0) yield; }
  laps.set(key, lap); return lap;
}
// The same all at once, used to set the medal times.
export function refLap(def, setup, track) { const g = timedLap(def, setup, track); let r; do r = g.next(); while (!r.done); return r.value; }
