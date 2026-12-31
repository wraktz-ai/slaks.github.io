// Crashes. Cars drive on the light handling model in physics.js until one hits something hard. From then on that car is a soft body in all three
// dimensions (soft.js): it bends, rolls, slides and may come apart, while the same engine and tyres go on pushing it. Once it stands calmly on its
// wheels it goes back to the handling model, bent as it is, and drives the way a bent car drives.
import * as THREE from '../vendor/three.module.min.js';
import { DT, boxOf, collide, hitBlock, overlap } from './physics.js';
import { frame } from './frame.js';
import { G, Pair, Soft, WAKE, advance, bounds, part, turn } from './soft.js';
import { BONNET, BOOT, DOOR_L, DOOR_R, FRONT, MIRROR_L, MIRROR_R, REAR, WING, Wreck } from './wreck.js';
import { WHEEL_SCALE } from './carmesh.js';
import { Scrap } from './scrap.js';
import { clamp, damp, lerp, smooth, wrapPi } from './util.js';

const R = Math.random, GLASS = ['#cfe3e2', '#e8f4f2', '#a9c4c2'], DARK = ['#17181a', '#26282b', '#0d0e0f', '#3a3c40'], METAL = ['#8d9196', '#b9bdc2', '#5b5e63'];
export const LEVELS = ['off', 'light', 'full'];

export class Crash {
  // level: 1 dents the car but leaves it driving as before, 2 is the whole truth. most: how many cars may be soft at once.
  constructor(ses, solid, { level = 2, most = 4, fine = true } = {}) {
    this.ses = ses; this.solid = solid; this.level = level; this.most = most; this.fine = fine; this.cars = []; this.live = []; this.pairs = new Map(); this.t = 0; this.loud = 0; this.big = 0; this.smoke = 0;
    this.scrap = new Scrap(ses.scene, { solid, locate: (x, z, at, y) => this.locate(x, z, at, y) }); this.boxes = [];
  }
  // Where on the lap a loose piece is. Without a lap only its height counts.
  locate(x, z, at, y) { const T = this.ses.track; if (T?.locate) return T.locate(x, z, at); at.y = y; return at; }

  // ---------- getting a car ready ----------
  equip(e) {
    if (e.soft || e.def.bike) return e.soft; const { def, view, car, setup: s } = e, F = frame(view.d, def, view.pr, this.fine && !!e.me), b = e.soft = new Soft(F, { low: s.stance.height, out: s.stance.offset, kg: car.d.kg }); e.wreck = e.hulk ? e.hulk(view, F) : new Wreck(view, F); e.loose = new Map(); e.up = (def.drop ?? 0) + s.stance.height; e.calm = 0; e.pose = null; e.att = null; e.heat = 0; e.age = 0;
    b.hub.forEach((w, k) => { const f = k < 2 ? car.d.bal : 1 - car.d.bal, m = b.kg * f / 2, st = lerp(1.75, 2.5, car.d.stiff); w.N0 = m * G; w.ks = m * (2 * Math.PI * st) ** 2; w.cs = 0.9 * Math.sqrt(w.ks * m); }); this.cars.push(e); return b;
  }
  forget(e) { this.sleep(e); const i = this.cars.indexOf(e); if (i >= 0) this.cars.splice(i, 1); for (const p of e.loose?.values() ?? []) p.free(); e.wreck?.dispose(); e.soft = e.wreck = e.loose = null; }
  sleep(e) { if (!e.soft) return; e.soft.on = false; const i = this.live.indexOf(e); if (i >= 0) this.live.splice(i, 1); for (const [k, p] of this.pairs) if (p.a === e || p.b === e) this.pairs.delete(k); }
  // As good as new.
  mend(e) {
    if (!e.soft) return; const was = e.soft.on; this.sleep(e); for (const p of e.loose.values()) p.free(); e.loose.clear(); e.soft.mend(); e.wreck.mend(); e.pose = e.att = null; e.heat = e.age = 0; e.hurtT = 0; e.car.hurt = null; e.car.crush = null; e.view.bent = null; e.lights = null; e.steam = 0; e.dead = false; e.tilt = 1; e.lies = null; e.glow?.kill?.(); this.ses.dimmed?.(e, -1); void was;
  }
  get busy() { return this.live.length > 0; }

  // ---------- into the soft state ----------
  // Makes room for one more by taking out a wreck that lies still anyway. It stays as it is, and wakes again when something hits it.
  room() { const e = this.live.find((e) => e.froze && !e.me); if (!e) return false; const s = e.soft; s.store(); e.lies = { y: e.pose.p1[1], q: [...s.q], t: [...s.t] }; this.sleep(e); e.pose = null; return true; }
  wake(e) {
    if (!this.level || !e || e.def.bike) return false; const s = this.equip(e); if (s.on) return true; if (this.live.length >= this.most && !e.me && !this.room()) return false; const c = e.car, q = e.q, along = Math.atan2(q.tx, q.tz), cs = Math.cos(c.psi - along), sn = Math.sin(c.psi - along);
    // the same stance the picture has now
    const E = this._e ??= new THREE.Euler(), qa = this._a ??= new THREE.Quaternion(), qb = this._b ??= new THREE.Quaternion(), a = e.att; E.set(-Math.atan(q.slope * cs), c.psi, Math.atan(q.slope * sn), 'YXZ'); qa.setFromEuler(E); E.set(c.pitch + (a?.p ?? 0), 0, c.roll + (a?.r ?? 0), 'XYZ'); qb.setFromEuler(E); const al = (c.x - q.x) * q.tx + (c.z - q.z) * q.tz, y = q.y + q.slope * al + (a?.y ?? 0), o = turn([qa.x, qa.y, qa.z, qa.w], 0, -e.up, 0), k = qa.multiply(qb), v = [c.wx, e.land ? e.land.vh : (c.wx * q.tx + c.wz * q.tz) * q.slope, c.wz], L = e.lies;
    if (L) { s.wake(L.t, L.q, v, [0, c.r, 0]); e.lies = null; } else s.wake([c.x + o[0], y + o[1], c.z + o[2]], [k.x, k.y, k.z, k.w], v, [0, c.r, 0]); s.on = true; s.motion(); e.wreck.show(true); this.live.push(e); e.calm = e.age = e.idle = 0; e.froze = false; e.vPrev = [...s.v]; e.crashV = Math.hypot(v[0], v[2]); const p = L ? [c.x, L.y, c.z] : [c.x, y, c.z]; e.pose = { p0: [...p], q0: [...s.q], p1: p, q1: [...s.q] }; return true;
  }
  // ---------- first contact ----------
  // Stands in for Car.walls: light touches stay as they were, hard ones wake the soft body.
  walls(e) {
    const c = e.car, q = e.q; if (e.soft?.on) return; const w = c.d.W / 2, room = Math.min(q.wl - q.lat, q.wr + q.lat); if (room > 3.6) { return; }
    const nx = q.tz, nz = -q.tx, s = Math.sin(c.psi), k = Math.cos(c.psi), f = c.d.WB / 2 + c.d.FO, b = c.d.L - f, u = c.crush ?? [0, 0, 0, 0]; let worst = 0; for (const [ex, ez] of [[w - u[2], f - u[0]], [u[3] - w, f - u[0]], [w - u[2], u[1] - b], [u[3] - w, u[1] - b]]) { const ox = k * ex + s * ez, oz = -s * ex + k * ez, al = ox * q.tx + oz * q.tz, lat = q.lat + ox * nx + oz * nz - 0.5 * q.k * al * al, sg = lat > 0 ? 1 : -1, out = ((c.wx + c.r * oz) * nx + (c.wz - c.r * ox) * nz) * sg, gap = (sg > 0 ? q.wl : q.wr) - lat * sg; if (gap < out * DT * 1.6 + 0.01 && out > worst) worst = out; }
    if (worst > WAKE && this.wake(e)) return; const t = c.touch; c.walls(q); if (c.touch && !t && e.soft) this.rub(e);
  }
  // Two cars that may touch.
  meet(a, b) {
    const A = a.car, B = b.car, sa = a.soft?.on, sb = b.soft?.on, dx = B.x - A.x, dz = B.z - A.z; if (dx * dx + dz * dz > Math.max(46, ((A.d.L + B.d.L) / 2 + 1.8) ** 2)) return; if (sa && sb) return;
    if (sa || sb) { const hot = sa ? a : b, cold = sa ? b : a, bx = hot.soft.box, k = boxOf(cold.car); if (!bx) return; const r = Math.hypot(k.hl, k.hw) + 0.1; if (k.cx + r < bx[0] || k.cx - r > bx[3] || k.cz + r < bx[2] || k.cz - r > bx[5]) return; if (!this.near(hot.soft, k, cold.q?.y ?? 0)) return; if (!this.wake(cold) && !this.solid.moves) this.lean(hot, cold); return; }
    const p = boxOf(A), q = boxOf(B), v = (A.wx - B.wx) * dx + (A.wz - B.wz) * dz, d = Math.hypot(dx, dz) || 1, cl = v / d, pad = Math.min(0.4, Math.abs(cl) * DT * 0.9 + 0.02); if (cl > WAKE * 0.8) { p.hl += pad; p.hw += pad; q.hl += pad; q.hw += pad; const o = overlap(p, q); if (o) { const rx = o.px - A.x, rz = o.pz - A.z, tx = o.px - B.x, tz = o.pz - B.z, vn = -((A.wx + A.r * rz - B.wx - B.r * tz) * o.n[0] + (A.wz - A.r * rx - B.wz + B.r * tx) * o.n[1]); if (vn > WAKE) { const both = this.wake(a) | this.wake(b); if (both && a.soft?.on && b.soft?.on) return; } } }
    if (collide(A, B)) { for (const e of [a, b]) if (e.soft) this.rub(e); }
  }
  // Is any point of the soft car inside that box, give or take a hand's breadth?
  near(s, k, y = 0, pad = 0.12) { const { X, n } = s; for (let i = 0; i < n * 3; i += 3) { if (X[i + 1] > y + 1.6 || X[i + 1] < y - 1) continue; const x = X[i] - k.cx, z = X[i + 2] - k.cz; if (Math.abs(x * k.f[0] + z * k.f[1]) < k.hl + pad && Math.abs(x * k.l[0] + z * k.l[1]) < k.hw + pad) return true; } return false; }
  // No room for another soft body: the other car is a moving block for the wreck, and gets pushed in turn.
  lean(hot, cold) { hitBlock(cold.car, { ...boxOf(hot.car), hl: hot.car.d.L / 2 - 0.3 }); }
  // Things that never move, in places without a lap: a hard hit wakes the car.
  block(e, b) { const c = e.car; if (e.soft?.on) return; const p = boxOf(c), dx = b.cx - c.x, dz = b.cz - c.z, r = b.hl + b.hw + 3.6; if (dx * dx + dz * dz > r * r) return; const v = c.speed; p.hl += v * DT; p.hw += 0.02; const o = overlap(p, b); if (!o) return; const vn = -((c.wx + c.r * (o.pz - c.z)) * o.n[0] + (c.wz - c.r * (o.px - c.x)) * o.n[1]); if (vn > WAKE && this.wake(e)) return; if (hitBlock(c, b) && e.soft) this.rub(e); }
  // Paint rubbed off where a car slides along something.
  rub(e) { const c = e.car; if (!e.soft || c.speed < 1) return; const dx = c.hitX - c.x, dz = c.hitZ - c.z, s = Math.sin(c.psi), k = Math.cos(c.psi), z = dx * s + dz * k, x = dx * k - dz * s; e.wreck.show(true); e.wreck.scrape(clamp(x, -c.d.W / 2, c.d.W / 2), 0.5, z, 0.05 + 0.02 * Math.min(8, c.hit), 0.3); if (!e.soft.dressed) { e.soft.dressed = true; e.wreck.update(e.soft); } }

  // ---------- each step ----------
  // A wreck that has come to rest needs no more working out until somebody touches it or drives off in it.
  rest(e) { const s = e.soft, a = e.car.in, go = !e.dead && (a.gas > 0.12 || a.brake > 0.12 && e.car.reverse) && s.hub.some((w, k) => !w.off && w.N > 100); if (e.idle > 1.2 && !go) { if (!e.froze) { e.froze = true; s.V.fill(0); s.motion(); const c = e.car; c.px = c.x; c.pz = c.z; c.ppsi = c.psi; c.vx = c.vy = c.r = 0; e.pose.p0 = e.pose.p1; e.pose.q0 = e.pose.q1; } return true; } e.froze = false; return false; }
  stir(e) { e.idle = 0; e.froze = false; }
  tick() {
    this.t += DT; this.loud = Math.max(0, this.loud - DT); const A = this.live; let L = A.filter((e) => !this.rest(e)); if (L.length && L.length < A.length) { for (const e of L) bounds(e.soft); for (const e of A) if (e.froze) { const a = e.soft.box; if (L.some(({ soft: { box: b } }) => a[0] < b[3] && b[0] < a[3] && a[1] < b[4] && b[1] < a[4] && a[2] < b[5] && b[2] < a[5])) this.stir(e); } L = A.filter((e) => !e.froze); } if (L.length) {
      for (const e of L) { this.drive(e); bounds(e.soft); this.solid.fill(e.soft, e.q); }
      const P = []; for (let i = 0; i < L.length; i++) for (let j = 0; j < i; j++) { const a = L[j], b = L[i], A = a.soft.box, B = b.soft.box; if (A[0] > B[3] || B[0] > A[3] || A[1] > B[4] || B[1] > A[4] || A[2] > B[5] || B[2] > A[5]) continue; const id = a.car.id * 65536 + b.car.id; let p = this.pairs.get(id); if (!p) { p = new Pair(a.soft, b.soft); p.a = a; p.b = b; this.pairs.set(id, p); } part(a.soft, b.soft); if (p.free > 0) p.free -= DT; else if (p.find()) P.push(p); }
      advance(L.map((e) => e.soft), P); for (const p of P) { p.hooked(DT); if (!p.hit) continue; for (const e of [p.a, p.b]) if (p.hit > e.soft.hit) { e.soft.hit = p.hit; e.soft.hitAt[0] = p.at[0]; e.soft.hitAt[1] = p.at[1]; e.soft.hitAt[2] = p.at[2]; } p.a.foe = { e: p.b, t: this.t }; p.b.foe = { e: p.a, t: this.t }; }
      for (const e of [...L]) this.sync(e);
    }
    if (this.scrap.list.length) { this.boxes.length = 0; for (const e of this.ses.crashCars ?? [this.ses.me, ...this.ses.others]) if (!e.away) this.boxes.push({ b: boxOf(e.car), vx: e.car.wx, vz: e.car.wz, own: e }); this.scrap.step(DT, this.boxes, (o, v) => this.clank(o, v)); }
  }
  // Engine, brakes and tyres of a soft car: the handling model works out the forces, the hubs pass them on.
  drive(e) {
    if (e.hulk) { this.skid(e); return; } const { soft: s, car: c } = e, d = c.d, f = turn(s.q, 0, 0, 1), up = turn(s.q, 0, 1, 0), v = s.v, H = s.hub; if (Math.abs(f[1]) < 0.94 && up[1] > -0.2) c.psi = c.psi + wrapPi(Math.atan2(f[0], f[2]) - c.psi); c.setWorldVel(v[0], v[2]); c.r = clamp(s.w[1], -5.5, 5.5); c.slope = 0; c.guide = null; const a = c.in; if (e.dead) { a.gas = 0; a.nos = 0; }
    const x = c.x, z = c.z, psi = c.psi; c.step(DT); c.x = x; c.z = z; c.psi = psi; const h = (i) => H[i].N / H[i].N0, kf = clamp((h(0) + h(1)) / 2, 0, 1.15), kr = clamp((h(2) + h(3)) / 2, 0, 1.15), wb = d.a + d.b, Yf = (c.mz + d.b * c.fy) / wb * kf, Yr = (c.fy - (c.mz + d.b * c.fy) / wb) * kr, Xf = c.fx * 0.5 * kf, Xr = c.fx * 0.5 * kr, S = Math.sin(psi), C = Math.cos(psi), ok = up[1] > 0.45 ? 1 : 0;
    for (let i = 0; i < 4; i++) { const w = H[i], rear = i > 1, side = i % 2 ? -1 : 1, X = rear ? Xr : Xf, Y = rear ? Yr : Yf, o = rear ? H[5 - i] : H[1 - i], sh = ok * (w.N + o.N > 1 ? w.N / (w.N + o.N) : 0), fx = (S * X + C * Y) * sh, fz = (C * X - S * Y) * sh, tr = 2 * c.def.out[rear ? 1 : 0] - w.tw, lift = ok * ((Y * w.r / tr) * side + (Xf + Xr) * w.r / wb / 2 * (rear ? -1 : 1)); w.fx = fx; w.fz = fz; w.fy = -(fx * w.gx + fz * w.gz) / Math.max(0.3, w.gy) + lift; }
  }
  // An everyday car with somebody standing on the brake: the wheels are locked and slide.
  skid(e) { const { soft: s, car: c } = e, ok = turn(s.q, 0, 1, 0)[1] > 0.45, grip = 0.74 * (c.surf ?? 1); for (const w of s.hub) { const i = w.h, x = s.V[i], z = s.V[i + 2], v = Math.sqrt(x * x + z * z), f = ok && w.N > 0 && v > 0.02 ? Math.min(grip * w.N / v, s.kg * 0.1 / DT) : 0; w.fx = -x * f; w.fz = -z * f; w.fy = -(w.fx * w.gx + w.fz * w.gz) / Math.max(0.3, w.gy); } }
  // Takes over where the soft body has got to, and sees to what the blow did.
  sync(e) {
    const { soft: s, car: c, pose: p } = e, o = turn(s.q, 0, e.up, 0), f = turn(s.q, 0, 0, 1), up = turn(s.q, 0, 1, 0), hit = s.hit; c.px = c.x; c.pz = c.z; c.ppsi = c.psi; p.p0 = p.p1; p.q0 = p.q1; p.p1 = [s.t[0] + o[0], s.t[1] + o[1], s.t[2] + o[2]]; p.q1 = [...s.q]; c.x = p.p1[0]; c.z = p.p1[2]; if (Math.abs(f[1]) < 0.94 && up[1] > -0.2) c.psi += wrapPi(Math.atan2(f[0], f[2]) - c.psi); c.setWorldVel(s.v[0], s.v[2]); c.r = clamp(s.w[1], -5.5, 5.5); e.tilt = up[1]; e.high = p.p1[1] - e.q.y; e.age += DT;
    const dv = Math.hypot(s.v[0] - e.vPrev[0], s.v[1] - e.vPrev[1] + G * DT * 0, s.v[2] - e.vPrev[2]); e.vPrev[0] = s.v[0]; e.vPrev[1] = s.v[1]; e.vPrev[2] = s.v[2]; e.jolt = Math.max((e.jolt ?? 0) * 0.9, dv);
    if (hit > c.hit) { c.hit = Math.min(hit, 40); c.hitX = s.hitAt[0]; c.hitZ = s.hitAt[2]; } if (hit > 0.05 || s.floor > 0.6) c.touch = 1; this.solid.yield(e.q, s.push, DT, s.pushAt / (s.push[0] + s.push[1] + 1e-6)); this.marks(e); if ((e.turnT = (e.turnT ?? 0) + 1) % 3 === 0) this.damage(e); this.noise(e, Math.max(hit, s.floor * 0.7), dv); e.idle = Math.hypot(...s.v) + Math.hypot(...s.w) < 0.12 ? (e.idle ?? 0) + DT : 0;
    // calm again?
    const g = e.q, n = Math.hypot(1, g.slope), tilt = (up[1] - up[0] * g.slope * g.tx - up[2] * g.slope * g.tz) / n, wheels = s.hub.every((w) => !w.off && w.roll && Math.abs(w.lift) < 0.05), quiet = hit < 0.6 && s.floor < 0.5 && tilt > 0.988 && wheels && Math.abs(s.v[1] - (s.v[0] * g.tx + s.v[2] * g.tz) * g.slope) < 0.3 && Math.abs(s.w[0]) + Math.abs(s.w[2]) < 0.35 && this.solid.inside(g); e.calm = quiet ? e.calm + DT : 0; if (e.calm > 0.3) this.settle(e, up);
  }
  // Back to the handling model. The car keeps its bent shape and the way it stands.
  settle(e) {
    const { soft: s, car: c, q } = e, along = Math.atan2(q.tx, q.tz), E = new THREE.Euler(), A = new THREE.Quaternion().setFromEuler(E.set(-Math.atan(q.slope * Math.cos(c.psi - along)), c.psi, Math.atan(q.slope * Math.sin(c.psi - along)), 'YXZ')), B = A.invert().multiply(new THREE.Quaternion(...s.q)); E.setFromQuaternion(B, 'XYZ'); s.store(); const al = (c.x - q.x) * q.tx + (c.z - q.z) * q.tz;
    c.roll = clamp(E.z, -0.1, 0.1); c.pitch = clamp(E.x, -0.06, 0.06); c.rollV = c.pitchV = 0; e.att = { y: e.pose.p1[1] - (q.y + q.slope * al), p: E.x - c.pitch, r: E.z - c.roll, y1: -Math.max(...s.hub.map((w) => w.flat)) * 0.4 }; this.sleep(e); e.pose = null; this.outline(e); this.hurt(e); e.wreck.update(s); s.dressed = true;
    e.view.bent = this.stance(e);
  }
  // How much shorter and narrower the car has become, for the plain boxes of the handling model.
  outline(e) { const { soft: s } = e, F = s.F, P = s.P, P0 = s.P0, m = [0, 0, 0, 0], c = [0, 0, 0, 0]; for (let i = 0; i < F.n; i++) { if (F.zone[i] > 4) continue; const x = P0[i * 3], z = P0[i * 3 + 2], dx = P[i * 3] - x, dz = P[i * 3 + 2] - z; if (z > F.zF - 0.5) { m[0] -= dz; c[0]++; } else if (z < F.zB + 0.5) { m[1] += dz; c[1]++; } if (F.zone[i] === 2 && x > F.W2 * 0.75) { m[2] = Math.max(m[2], -dx * 0.6); c[2] = 1; } if (F.zone[i] === 2 && x < -F.W2 * 0.75) { m[3] = Math.max(m[3], dx * 0.6); c[3] = 1; } } e.car.crush = m.map((v, k) => clamp(v / Math.max(1, c[k]), 0, k < 2 ? 1.4 : 0.4)); }
  // Where the wheels stand now, measured in the car's own frame: { d: shift, toe, cam, flat, off } for each.
  stance(e) {
    const { soft: s, wreck: w } = e, live = s.on; return s.hub.map((h, k) => { const i = h.h, side = k % 2 ? -1 : 1, d = [0, 1, 2].map((a) => (live ? w.Q[i + a] : s.P[i + a] - s.P0[i + a])), r = h.slip ??= [(R() - 0.5), (R() - 0.5)], m = Math.hypot(d[0], d[1], d[2]), b = smooth(0.03, 0.3, m); return { d, m, toe: (-d[2] * 0.5 * side + r[0] * 0.5) * b, cam: (d[0] * side * 0.9 + r[1] * 0.45) * b, flat: h.flat, off: h.off }; });
  }
  // What the damage does to the driving.
  hurt(e) {
    if (this.level < 2) return; const { soft: s, car: c } = e, F = s.F, P = s.P, P0 = s.P0, st = this.stance(e), mean = (L, a) => L.reduce((u, i) => u + Math.abs((s.on ? e.wreck.Q[i * 3 + a] : P[i * 3 + a] - P0[i * 3 + a])), 0) / L.length, eng = mean(F.eng, 2) + mean(F.eng, 0) + mean(F.eng, 1) * 0.7; const flat = (a, b) => (st[a].flat || st[a].off ? 1 : 0) + (st[b].flat || st[b].off ? 1 : 0), off = st.filter((w) => w.off).length;
    const H = c.hurt ??= { power: 1, toe: 0, drag: 0, gripF: 1, gripR: 1, lock: 1 }; H.engine = clamp(1 - smooth(0.1, 0.62, eng) * 1.15, 0, 1); H.toe = clamp((st[0].toe + st[1].toe) * 0.42, -0.2, 0.2); H.lock = clamp(1 - (st[0].m + st[1].m) * 0.9, 0.35, 1); H.drag = clamp(st.reduce((a, w) => a + w.m * 0.12 + (w.flat ? 0.02 : 0), 0) + off * 0.12, 0, 0.6); H.gripF = clamp(1 - 0.2 * flat(0, 1) - st[0].m * 0.4 - st[1].m * 0.4, 0.4, 1); H.gripR = clamp(1 - 0.2 * flat(2, 3) - st[2].m * 0.4 - st[3].m * 0.4, 0.4, 1);
    // the radiator sits right behind the bumper of a front-engined car; without water the engine lasts a minute or so
    const r1 = F.ring[1], rad = mean([r1[1], r1[2], r1[F.C + 2 + (F.C >> 1)]].filter((i) => i != null), 2); H.leak = clamp((rad - 0.14) / 0.4, 0, 1); H.power = H.engine * (1 - smooth(0.62, 1, e.heat)); if (H.power < 0.12) { H.power = 0; e.dead = true; } else e.dead = false;
  }

  // What is broken, in shares, for the plan of the car on the display. Wheels: 0 fine, 1 bent or flat, 2 gone. stuck: it will not get anywhere on its own.
  status(e) {
    const { soft: s, wreck: w } = e; if (!s || !w) return null; const F = s.F, Q = w.Q, end = (r, m) => clamp(r.reduce((a, i) => a + Q[i * 3 + 2] * m, 0) / r.length / 0.75, 0, 1), side = (m) => { let v = 0; for (let i = 0; i < F.n; i++) if (F.zone[i] === 2 && s.P0[i * 3] * m > F.W2 * 0.75) v = Math.max(v, -Q[i * 3] * m); return clamp(v / 0.4, 0, 1); };
    const wheels = s.hub.map((h, k) => (h.off ? 2 : h.flat || (e.view.bent?.[k]?.m ?? 0) > 0.07 ? 1 : 0)), H = e.car.hurt, Z = (F.sets ??= this.sets(F)), bent = (L, k) => L.reduce((a, i) => a + s.S[i], 0) / L.length / k, most = (a, b) => clamp(Math.max(a, b), 0, 1), d = { f: most(end(F.ring[0], -1), bent(Z.nose, 0.4)), b: most(end(F.ring[F.NR - 1], 1), bent(Z.tail, 0.4)), l: most(side(1), bent(Z.left, 0.5)), r: most(side(-1), bent(Z.right, 0.5)), engine: H ? Math.max(1 - H.power, H.leak * 0.5) : 0, wheels }; d.worst = Math.max(d.f, d.b, d.l, d.r, d.engine, ...wheels); d.stuck = !!(H && H.power < 0.05) || wheels.filter((k) => k === 2).length > 1 || !!(s.on && e.tilt < 0.35 && Math.hypot(...s.v) < 1.5); return d;
  }

  // ---------- damage for the other players ----------
  // The state of a car in a few hundred letters: how far each point of the small skeleton has moved, and what is gone, open, dark or flat. '' for a sound car.
  pack(e) {
    const { soft: s, wreck: w } = e; if (!s || !w.on || !(w.worst > 0.02 || w.gone)) return ''; const f = frame(e.view.d, e.def, e.view.pr, false), n = f.n, m = Math.ceil(n / 8), P = f.P, o = [0, 0, 0, 0], B = new Uint8Array(6 + m + n * 4); let gone = 0, open = 0, k = 6 + m;
    for (const [i, p] of e.loose) if (i < 10) { if (p.off) gone |= 1 << (i - 1); else open |= 1 << (i - 1); } B[0] = 1; B[1] = gone; B[2] = gone >> 8 | w.lit.reduce((a, on, i) => a | (on ? 0 : 1 << (4 + i)), 0); B[3] = open; B[4] = w.panes.reduce((a, v, i) => a | (v >= 1.9 ? 2 : v > 0 ? 1 : 0) << (i * 2), 0); B[5] = s.hub.reduce((a, h, i) => a | (h.off ? 1 << i : 0) | (h.flat ? 16 << i : 0), 0);
    for (let i = 0; i < n; i++) { const h = f.hubs.indexOf(i); if (h >= 0) { const j = s.hub[h].h; o[0] = w.Q[j]; o[1] = w.Q[j + 1]; o[2] = w.Q[j + 2]; o[3] = 0; } else w.at(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], o); const v = [o[0], o[1], o[2]].map((x) => clamp(Math.round(x * 90), -127, 127)), d = Math.round(clamp(o[3], 0, 1) * 255); if (!v[0] && !v[1] && !v[2] && d < 8) continue; B[6 + (i >> 3)] |= 1 << (i & 7); B[k] = v[0]; B[k + 1] = v[1]; B[k + 2] = v[2]; B[k + 3] = d; k += 4; }
    return btoa(String.fromCharCode(...B.subarray(0, k)));
  }
  // Puts such a state on somebody else's car. It comes from outside, so anything that does not add up is left alone.
  dress(e, t) {
    if (!this.level || e.def.bike || (e.worn ?? '') === t) return; if (!t) { e.worn = ''; this.mend(e); return; } let B; try { B = Uint8Array.from(atob(t), (x) => x.charCodeAt(0)); } catch { return; }
    const f = frame(e.view.d, e.def, e.view.pr, false), n = f.n, m = Math.ceil(n / 8); if (B[0] !== 1 || B.length < 6 + m) return; const on = (i) => i < n && B[6 + (i >> 3)] >> (i & 7) & 1; let c = 0; for (let i = 0; i < n; i++) c += on(i); if (B.length !== 6 + m + c * 4) return;
    const s = this.equip(e), w = e.wreck; if (s.n !== n || s.on) return; const had = new Set(e.loose.keys()); this.mend(e); e.worn = t; w.show(true); let j = 6 + m; for (let i = 0; i < n; i++) if (on(i)) { for (let a = 0; a < 3; a++) s.P[i * 3 + a] = s.P0[i * 3 + a] + (B[j + a] << 24 >> 24) / 90; s.S[i] = B[j + 3] / 255 * 0.3; j += 4; }
    w.update(s); s.dressed = true; const gone = B[1] | (B[2] & 1) << 8; for (let k = 1; k < 10; k++) if (gone >> (k - 1) & 1) { w.hide(k); e.loose.set(k, { off: true, free() {} }); } else if (B[3] >> (k - 1) & 1) this.hang(e, k);
    for (let k = 0; k < 4; k++) { if (B[2] >> (4 + k) & 1) { w.lampOut(k); this.dim(e, k); } const g = B[4] >> (k * 2) & 3, h = s.hub[k]; if (g) w.crack(k, g > 1 ? 2 : 1.4, ...(f.reg.pane ??= this.panes(e))[k]); if (B[5] >> (4 + k) & 1) h.flat = 0.045; if (B[5] >> k & 1) { h.off = true; const x = e.view.wheel?.(k); e.loose.set(20 + k, { off: true, free() { if (x) e.view.wheelFree?.(x); } }); } }
    e.view.bent = this.stance(e); this.outline(e); e.att = null; return [...e.loose.keys()].some((k) => !had.has(k));
  }

  // ---------- what breaks ----------
  damage(e) {
    if (e.hulk) { this.batter(e); return; } const { soft: s, wreck: w } = e, F = s.F, S = s.S, hard = e.jolt ?? 0; w.update(s); e.view.bent = this.stance(e); const mean = (L) => L.reduce((a, i) => a + S[i], 0) / L.length, half = (r, m) => r.filter((i) => s.P0[i * 3] * m > 0.1), C = F.C, N = F.NR; const Q = (F.sets ??= this.sets(F)), full = this.level > 1;
    const short = (a, b) => { const X = w.Q, P = s.P0, l0 = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]), l = Math.hypot(P[a * 3] + X[a * 3] - P[b * 3] - X[b * 3], P[a * 3 + 1] + X[a * 3 + 1] - P[b * 3 + 1] - X[b * 3 + 1], P[a * 3 + 2] + X[a * 3 + 2] - P[b * 3 + 2] - X[b * 3 + 2]); return 1 - l / l0; };
    const nose = mean(Q.nose), tail = mean(Q.tail), v = Math.hypot(...s.v);
    // lamps, bumpers
    for (const [k, L] of Q.lamps.entries()) if (w.lit[k] && mean(L) > 0.045) { w.lampOut(k); this.glassAt(e, L[0], 9, 0.02); this.dim(e, k); }
    for (const [k, m, L] of [[FRONT, nose, Q.nose], [REAR, tail, Q.tail]]) if (m > 0.13 && !e.loose.has(k)) { this.crumbs(e, L, 16); if (m > 0.3 || R() < 0.45) this.shed(e, k, L); else this.hang(e, k); } else if (m > 0.42 && e.loose.get(k) && !e.loose.get(k).off) this.shed(e, k, L);
    // bonnet and boot spring open when the panel is pushed together
    for (const [k, a, b] of [[BONNET, Q.b0, Q.b1], [BOOT, Q.r0, Q.r1]]) { const p = e.loose.get(k), sh = short(a, b); if (!p && sh > 0.075) this.hang(e, k); else if (p && !p.off && (sh > 0.62 || (p.th > 1.1 && v > 24))) this.shed(e, k, [a, b]); }
    for (const [k, L] of [[DOOR_L, Q.left], [DOOR_R, Q.right]]) { const p = e.loose.get(k), m = mean(L), sh = Math.max(short(L[0], L[L.length - 1]), 0); if (!p && (m > 0.2 || sh > 0.09)) { if (R() < 0.75) this.hang(e, k); else this.shed(e, k, L); } else if (p && !p.off && m > 0.5) this.shed(e, k, L); }
    for (const [k, i] of [[MIRROR_L, Q.ml], [MIRROR_R, Q.mr]]) if (!e.loose.has(k) && (S[i] > 0.035 || s.J[i] > 14 || (e.tilt < 0.1 && s.floor > 1.5 && R() < 0.2))) this.shed(e, k, [i], 1.6);
    if (!e.loose.has(WING) && (mean([Q.r0, Q.r1]) > 0.2 || (e.tilt < 0.15 && s.floor > 1.2))) this.shed(e, WING, [Q.r1]);
    // glass: the windscreen cracks and stays, side and rear windows fall out in crumbs
    const c = F.reg?.pane ?? (F.reg.pane = this.panes(e)); const g = [mean(Q.gf), mean(Q.gr), mean(Q.gl), mean(Q.gq)]; for (let k = 0; k < 4; k++) { const amt = clamp(g[k] / (k ? 0.075 : 0.05) + (k ? smooth(1.4, 4.5, hard) * 0.45 : smooth(0.7, 2, hard) * 0.8), 0, 3), was = w.panes[k]; if (amt < 0.35 || was >= 2) continue; const [x, y, z] = c[k]; if (k === 0) { if (amt > was + 0.25) { w.crack(0, Math.min(amt * 0.9, g[0] > 0.3 ? 2 : 1.4), x + (R() - 0.5) * 0.7, y + (R() - 0.5) * 0.2, z); if (!was) this.sound('glass', 0.35, e); } } else if (amt > 0.6) { w.crack(k, e.view.see ? 2 : 1.4, x, y, z); if (e.view.see || !was) { this.spray(e, [x, y, z], k, 34); this.sound('glass', 0.8, e); } } }
    // wheels: a kick bursts the tyre, a harder one takes the wheel off
    if (full) for (let k = 0; k < 4; k++) { const h = s.hub[k], i = h.h / 3, m = e.view.bent[k].m; if (h.off) continue; if (!h.flat && (m > 0.1 && R() < 0.25 || s.J[i] > 260)) { h.flat = 0.045; this.sound('burst', 0.9, e); } if (m > 0.4 || (s.deg[i] < 5 && m > 0.2)) this.unwheel(e, k); }
    if ((e.hurtT = (e.hurtT ?? 0) + 1) % 8 === 0) this.hurt(e);
  }
  // An everyday car: its lamps go out, its windows burst and its bumpers splinter, but nothing comes off it as a whole.
  batter(e) {
    const { soft: s, wreck: w } = e, F = s.F, S = s.S, Q = (F.sets ??= this.sets(F)), mean = (L) => L.reduce((a, i) => a + S[i], 0) / L.length, hard = e.jolt ?? 0; w.update(s);
    for (const [k, L] of Q.lamps.entries()) if (w.lit[k] && mean(L) > 0.045) { w.lampOut(k); this.glassAt(e, L[0], 7, 0.02); }
    for (const [k, L] of [[FRONT, Q.nose], [REAR, Q.tail], [DOOR_L, Q.left], [DOOR_R, Q.right]]) if (!e.loose.has(k) && mean(L) > 0.13) { e.loose.set(k, { off: true, free() {} }); this.crumbs(e, L, 14); this.sound('clank', 0.6, e); }
    const at = (F.panes ??= this.panes(e)); for (const [k, L] of [Q.gf, Q.gr, Q.gl, Q.gq].entries()) if (!w.panes[k] && mean(L) / (k ? 0.075 : 0.06) + smooth(1.6, 4.5, hard) * 0.5 > 0.8) { w.crack(k); this.spray(e, at[k], k, k ? 22 : 30); this.sound('glass', 0.7, e); }
    if ((e.hurtT = (e.hurtT ?? 0) + 1) % 8 === 0) this.hurt(e);
  }
  // Which points of the skeleton tell about which part.
  sets(F) { const C = F.C, r = F.ring, N = F.NR, top = (i, c) => r[i][C + 2 + c], mid = C >> 1, iw = F.S.findIndex((s) => Math.abs(s - F.sW) < 0.02), ir = F.S.findIndex((s) => Math.abs(s - F.sR) < 0.02), P = F.P, side = (L, m) => L.filter((i) => P[i * 3] * m > 0.2), R0 = [...r[0], ...r[1]], R1 = [...r[N - 1], ...r[N - 2]], cab = r.slice(iw, ir + 1), fl = (q, m) => (m > 0 ? [q[C * 2 + 2], q[C * 2 + 3]] : [q[C + 1], q[C]]), rear = Math.min(N - 2, ir + 1); return { nose: r[0], tail: r[N - 1], lamps: [side(R0, 1), side(R0, -1), side(R1, 1), side(R1, -1)], b0: top(1, mid), b1: top(iw, mid), r0: top(rear, mid), r1: top(N - 2, mid), left: cab.slice(0, -1).flatMap((q) => fl(q, 1)), right: cab.slice(0, -1).flatMap((q) => fl(q, -1)), ml: r[iw][C * 2 + 2], mr: r[iw][C + 1], gf: [...r[iw].slice(C + 2, C * 2 + 2), ...r[iw + 1].slice(C + 2, C * 2 + 2)], gr: [...r[ir].slice(C + 2, C * 2 + 2), ...r[rear].slice(C + 2, C * 2 + 2)], gl: cab.map((q) => q[C * 2 + 2]), gq: cab.map((q) => q[C + 1]) }; }
  panes(e) { const { def, view: { pr } } = e, z = (s) => pr.zF - s, a = lerp(def.ws[0], def.ws[1], 0.55), b = lerp(def.rw[0], def.rw[1], 0.45), m = (def.ws[1] + def.rw[0]) / 2, y = pr.topAt(m, 0) - 0.2; return [[0, pr.topAt(a, 0), z(a)], [0, pr.topAt(b, 0), z(b)], [pr.sideAt(m, y), y, z(m)], [-pr.sideAt(m, y), y, z(m)]]; }
  // The world position and speed of a point of the skeleton.
  spot(e, i) { const { X, V } = e.soft, j = i * 3; return [[X[j], X[j + 1], X[j + 2]], [V[j], V[j + 1], V[j + 2]]]; }
  spin3(k) { return [(R() - 0.5) * k, (R() - 0.5) * k, (R() - 0.5) * k]; }
  ground(e, x, z) { return this.solid.ground(x, z, e.q)[0]; }
  // A part comes open but stays on its hinge.
  hang(e, k) {
    const { wreck: w, view } = e, H = w.R.hinge[k]; if (!H) { if (!e.loose.has(k)) this.shed(e, k, k === FRONT ? e.soft.F.ring[0] : e.soft.F.ring[e.soft.F.NR - 1]); return; } const p = w.part(k); if (!p) { e.loose.set(k, { off: true, free() {} }); w.hide(k); return; } w.hide(k); const s = w.at(...H), g = new THREE.Group(); p.pivot = g; p.h = [H[0] + s[0], H[1] + s[1], H[2] + s[2]]; g.position.set(...p.h); p.g.position.set(-p.h[0], -p.h[1], -p.h[2]); g.add(p.g); view.body.add(g); p.th = 0; p.w = 1.5 + R() * 2; const free = p.free; p.free = () => { free(); g.removeFromParent(); }; e.loose.set(k, p);
  }
  // A part comes off and flies on by itself.
  shed(e, k, L, kick = 1) {
    let p = e.loose.get(k); const { wreck: w, view, soft: s } = e; if (p?.off) return; if (p) { p.g.removeFromParent(); p.pivot?.removeFromParent(); p.g.position.set(0, 0, 0); } else { p = w.part(k); w.hide(k); } if (!p) { e.loose.set(k, { off: true, free() {} }); return; } p.off = true; const i = L[Math.floor(L.length / 2)], [, v] = s.on ? this.spot(e, i) : [0, [e.car.wx, 0, e.car.wz]]; view.group.updateMatrixWorld(true);
    const q = s.on ? [...s.q] : view.group.quaternion.toArray(), t = s.on ? s.t : view.group.position.toArray(), m = turn(q, p.mid.x, p.mid.y, p.mid.z), out = turn(q, Math.sign(p.mid.x) * (k > 4 && k < 9 ? 1 : 0), 0.5, k === REAR || k === BOOT || k === WING ? -0.5 : k === FRONT ? 0.35 : 0); e.loose.set(k, p); const kg = { [FRONT]: 7, [REAR]: 7, [BONNET]: 14, [BOOT]: 12, [DOOR_L]: 22, [DOOR_R]: 22, [WING]: 5 }[k] ?? 1; p.from = e;
    this.scrap.add(Object.assign(p, { pos: [t[0] + m[0], t[1] + m[1], t[2] + m[2]], q, v: v.map((x, a) => x * (0.78 + R() * 0.2) + out[a] * (1.2 + R() * 2) * kick), w: this.spin3(k > 6 ? 22 : 7), kg })); this.sound(k > 6 ? 'click' : 'clank', 0.6, e);
  }
  unwheel(e, k) {
    const { soft: s, view } = e, h = s.hub[k]; h.off = true; const [p, v] = this.spot(e, h.h / 3), g = new THREE.Group(), m = view.wheel?.(k); if (!m) return; const { r, tw } = h; g.add(m); e.view.bent = this.stance(e); this.scrap.add({ k: 20 + k, from: e, g, mid: new THREE.Vector3(), size: new THREE.Vector3(tw, r * 2, r * 2), wheel: { r, tw }, kg: 24, pos: p, q: [...s.q], v: [v[0] * 0.9 + (R() - 0.5) * 3, v[1] + 1 + R() * 2, v[2] * 0.9 + (R() - 0.5) * 3], w: [(k % 2 ? -1 : 1) * 6 + (R() - 0.5) * 8, (R() - 0.5) * 6, (R() - 0.5) * 6], free() { g.removeFromParent(); view.wheelFree?.(m); } }); this.sound('clank', 1, e);
  }
  glassAt(e, i, n, size) { const [p, v] = this.spot(e, i); this.scrap.burst(...p, v, n, GLASS, { size, gy: this.ground(e, p[0], p[2]) }); }
  spray(e, at, k, n) { const s = e.soft, o = turn(s.q, ...at), out = turn(s.q, k === 2 ? 1 : k === 3 ? -1 : 0, 0.3, k === 1 ? -1 : 0), p = [s.t[0] + o[0], s.t[1] + o[1], s.t[2] + o[2]]; this.scrap.burst(...p, [s.v[0] + out[0] * 2, s.v[1] + out[1], s.v[2] + out[2] * 2], n, GLASS, { size: 0.022, spread: 0.6, gy: this.ground(e, p[0], p[2]), life: 20 }); }
  crumbs(e, L, n) { const i = L[Math.floor(R() * L.length)], [p, v] = this.spot(e, i), paint = e.setup.livery.colors[0]; this.scrap.burst(...p, v, n, [...DARK, paint, paint, ...METAL], { size: 0.075, spread: 0.7, gy: this.ground(e, p[0], p[2]), kick: 2.4, life: 24 }); }
  dim(e, k) { e.lights ??= [1, 1, 1, 1]; e.lights[k] = 0; e.glow?.kill?.(k); this.ses.dimmed?.(e, k); }

  // ---------- sparks, scrapes, dust and noise ----------
  marks(e) {
    const { soft: s, wreck: w } = e, { tc, V, X, F } = s, fx = this.ses.fx; let sp = 0; for (let n = 0; n < 10; n++) { const i = Math.floor(R() * F.n); if (!tc[i] || F.zone[i] > 4) continue; const j = i * 3, v = Math.hypot(V[j], V[j + 1], V[j + 2]), P = s.P0; if (v > 0.8) w.scrape(P[j], P[j + 1], P[j + 2], clamp(v * 0.012, 0.01, 0.12), 0.27); if (v > 5 && sp < 2 && R() < 0.5) { sp++; fx.sparks(X[j], X[j + 1] + 0.03, X[j + 2], V[j], V[j + 2], Math.min(5, 1 + Math.floor(v / 7))); } if (tc[i] === 3 && v > 4 && R() < 0.3) this.puff(X[j], X[j + 1] + 0.1, X[j + 2], V[j] * 0.3, 0.6, V[j + 2] * 0.3, 1.2, 0.3, 1.8, 0.35, [0.36, 0.31, 0.24]); }
  }
  puff(x, y, z, vx, vy, vz, life, a, b, op, col) { const fx = this.ses.fx, L = fx.air ?? [1, 1, 1]; fx.smoke.add(x, y, z, vx, vy, vz, life, a, b, op, col[0] * L[0] * 2, col[1] * L[1] * 2, col[2] * L[2] * 2, y - 0.4); }
  noise(e, hit, dv) {
    e.last = Math.max(0, (e.last ?? 0) - DT * 30); if (hit < 1.2 || hit < e.last * 1.25 + 0.4) return; const { me } = this.ses, d = Math.hypot(e.car.x - me.car.x, e.car.z - me.car.z); if (e !== me && d > 90) return; e.last = hit; const c = e.car, s = e.soft, g = e === me ? 1 : 1 / (1 + d * d / 300), n = clamp(hit / 13, 0, 1); this.ses.app.snd.smash?.(hit * g, e === me ? clamp(((s.hitAt[0] - c.x) * Math.cos(c.psi) - (s.hitAt[2] - c.z) * Math.sin(c.psi)) * -0.5, -0.7, 0.7) : 0);
    if (hit > 3.5) { const [x, y, z] = s.hitAt; this.scrap.burst(x, y, z, s.v, Math.round(4 + n * 14), [...DARK, ...METAL, e.setup.livery.colors[0]], { size: 0.045, gy: this.ground(e, x, z) }); for (let k = 0; k < 2 + n * 4; k++) this.puff(x + (R() - 0.5), y + R() * 0.5, z + (R() - 0.5), s.v[0] * 0.2 + (R() - 0.5) * 2, 0.5 + R(), s.v[2] * 0.2 + (R() - 0.5) * 2, 1.1 + R(), 0.4, 2.2, 0.16 + n * 0.16, [0.5, 0.48, 0.45]); this.ses.fx.sparks(x, y, z, s.v[0], s.v[2], Math.round(4 + n * 12)); }
    if (e === me) this.ses.shock?.(hit, dv); this.big = Math.max(this.big, hit * g);
  }
  sound(name, g, e) { const { me, app } = this.ses, d = e === me ? 0 : Math.hypot(e.car.x - me.car.x, e.car.z - me.car.z); app.snd.piece?.(name, g / (1 + d * d / 220)); }
  clank(o, v) { if (this.loud > 0) return; this.loud = 0.07; const { me, app } = this.ses, d = Math.hypot(o.pos[0] - me.car.x, o.pos[2] - me.car.z); app.snd.piece?.(o.wheel ? 'thud' : 'clank', clamp(v / 7, 0.08, 0.7) / (1 + d * d / 220)); }

  // ---------- each picture ----------
  // Stands a soft car where its body is, between the last two steps.
  place(e, k) {
    const p = e.pose, g = e.view.group, a = this._qa ??= new THREE.Quaternion(), b = this._qb ??= new THREE.Quaternion(); g.position.set(lerp(p.p0[0], p.p1[0], k), lerp(p.p0[1], p.p1[1], k), lerp(p.p0[2], p.p1[2], k)); a.set(...p.q0); b.set(...p.q1); g.quaternion.copy(a.slerp(b, k)); return e.soft.hub.map((w) => w.lift);
  }
  frame(dt) {
    this.scrap.frame(dt); this.solid.frame(); this.big = damp(this.big, 0, 3, dt);
    for (const e of this.cars) {
      if (e.att) { const a = e.att, k = Math.exp(-5 * dt); a.p *= k; a.r *= k; a.y = a.y1 + (a.y - a.y1) * k; if (Math.abs(a.p) + Math.abs(a.r) + Math.abs(a.y - a.y1) < 2e-4 && !a.y1) e.att = null; }
      for (const [k, p] of e.loose) if (p.pivot && !p.off) this.swing(e, k, p, dt); this.vapour(e, dt);
    }
  }
  // Lids and doors on their hinges: wind, weight and the last bump move them.
  swing(e, k, p, dt) {
    const c = e.car, v = c.vx, air = v * Math.abs(v), up = e.tilt ?? 1; let a; if (k === BONNET) { a = -7 * Math.cos(p.th) * up + air * 0.03 * Math.cos(p.th - 0.5) - c.ax * 0.5; } else if (k === BOOT) a = -7 * Math.cos(p.th) * up - air * 0.012 + c.ax * 0.5; else { const s = k === DOOR_L ? 1 : -1; a = -air * 0.02 * Math.sin(p.th + 0.15) - c.ay * s * 1.1 + c.ax * 0.9 * Math.cos(p.th); } p.w += (a - p.w * 1.3) * Math.min(dt, 0.04); p.th += p.w * Math.min(dt, 0.04); const hi = k === BONNET ? 1.9 : k === BOOT ? 1.35 : 1.25, lo = k === BONNET ? 0.09 : 0.05; if (p.th < lo) { p.th = lo; p.w *= -0.3; } if (p.th > hi) { p.th = hi; p.w *= -0.3; } const r = p.pivot.rotation; if (k === BONNET) r.x = -p.th; else if (k === BOOT) r.x = p.th; else r.y = k === DOOR_L ? -p.th : p.th;
  }
  // Steam from a holed radiator, then smoke from a cooked engine.
  vapour(e, dt) {
    const H = e.car.hurt; if (!H?.leak && !(e.heat > 0.5)) return; if (this.level > 1 && this.ses.state !== 'done') { e.heat = Math.min(1.3, e.heat + dt * H.leak * (0.006 + 0.012 * e.car.in.gas)); if ((e.ht = (e.ht ?? 0) + dt) > 1) { e.ht = 0; this.hurt(e); } } e.steam = (e.steam ?? 0) + dt * (3 + 6 * H.leak) * (e.heat > 0.9 ? 0.6 : 1); const n = Math.min(3, Math.floor(e.steam)); if (!n) return; e.steam -= n; if (e !== this.ses.me && Math.hypot(e.car.x - this.ses.me.car.x, e.car.z - this.ses.me.car.z) > 70) return; const g = e.view.group, F = e.soft.F, p = new THREE.Vector3(); for (let i = 0; i < n; i++) { p.set((R() - 0.5) * 0.8, 0.75, F.mid ? F.zB + 0.9 : F.zF - 0.75).applyQuaternion(g.quaternion).add(g.position); const hot = smooth(0.6, 1, e.heat), t = lerp(0.8, 0.13, hot); this.puff(p.x, p.y, p.z, e.car.wx * 0.35 + (R() - 0.5) * 0.5, 1 + R() * 0.7, e.car.wz * 0.35 + (R() - 0.5) * 0.5, 1.4 + R(), 0.25, 1.9 + hot, 0.07 + 0.12 * hot + 0.06 * H.leak, [t, t, t]); }
  }
  reset() { for (const e of [...this.cars]) this.mend(e); this.scrap.clear(); this.solid.reset(); this.big = 0; }
  dispose() { for (const e of [...this.cars]) this.forget(e); this.scrap.dispose(); }
}
export { WHEEL_SCALE };
