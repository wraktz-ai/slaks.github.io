// The crash lab: a proving ground where nothing counts and everything can be broken. The car is a soft body all the time here,
// so ramps, jumps and cliffs work like the real thing.
import * as THREE from '../vendor/three.module.min.js';
import { Session } from './session.js';
import { LotSolid } from './solids.js';
import { CAR } from './cars.js';
import { stockSetup } from './carview.js';
import { LabHud } from './labhud.js';
import { DT, G } from './physics.js';
import { turn } from './soft.js';
import { HIT, LANES, SOLID, TESTS, cliff } from './labplan.js';
import { clamp, damp, lerp, smooth, wrapPi } from './util.js';

const FLAT = { i: 0, fi: 0, s: 0, x: 0, y: 0, z: 0, tx: 0, tz: 1, k: 0, hw: 99, lat: 0, wl: 99, wr: 99, slope: 0, bank: 0 }, DUMMIES = ['m3', 'mustang', 'rx7', 'r34', 'urus'], PAINT = ['#d9dbd6', '#2f6fb0', '#7d1f22', '#d8a312', '#3f4a3c'];
export const VIEWS = ['Follow', 'Side', 'Front', 'Above'], RATES = [1, 0.5, 0.25, 0.1];

// Ramps and the cliff as ground, blocks as walls.
class LabSolid extends LotSolid {
  constructor() { super(); this.wedges = []; for (const s of SOLID) { if (s.k === 'box') this.box({ cx: s.x, cz: s.z, f: [0, 1], l: [1, 0], hl: s.hl, hw: s.hw, top: s.h }); else if (s.k === 'post') this.box({ cx: s.x, cz: s.z, r: s.r, top: s.h }); else this.wedges.push({ ...s, z1: s.z + s.len, k: s.h / s.len, n: 1 / Math.hypot(1, s.h / s.len) }); } }
  ground(x, z, q, o = this.o, y = 1e9) {
    o[1] = o[3] = 0; o[2] = 1; const h = cliff(x, z); o[0] = h; if (h > 0) { const e = 0.35, a = (cliff(x + e, z) - cliff(x - e, z)) / (2 * e), b = (cliff(x, z + e) - cliff(x, z - e)) / (2 * e), l = 1 / Math.hypot(a, 1, b); o[1] = -a * l; o[2] = l; o[3] = -b * l; } for (const w of this.wedges) if (z > w.z && z < w.z1 && Math.abs(x - w.x) < w.hw) { const t = (z - w.z) * w.k; if (t < y + 0.32) { o[0] = t; o[1] = 0; o[2] = w.n; o[3] = -w.k * w.n; } } return o;
  }
  fill(s, q) {
    super.fill(s, q); const { X, n } = s, b = s.box; for (const w of s.hub) { const i = w.h, g = this.ground(X[i], X[i + 2], q, this.o, X[i + 1]); w.gx = g[1]; w.gy = g[2]; w.gz = g[3]; w.gd = g[1] * X[i] + g[2] * g[0] + g[3] * X[i + 2]; }
    // the upright sides and the back of the ramps
    for (const w of this.wedges) { if (b[0] > w.x + w.hw + 0.5 || b[3] < w.x - w.hw - 0.5 || b[2] > w.z1 + 0.5 || b[5] < w.z) continue; for (let i = 0; i < n; i++) { const x = X[i * 3] - w.x, y = X[i * 3 + 1], z = X[i * 3 + 2], h = (Math.min(z, w.z1) - w.z) * w.k, side = Math.abs(x) - w.hw, end = z - w.z1; if (h < 0.05 || y > h - 0.06 || side > 0.5 || end > 0.5) continue; if (side > end) { const m = x > 0 ? 1 : -1; if (side > -0.4) s.plane(i, m, 0, 0, m * w.x + w.hw, 4); } else if (end > -0.4) s.plane(i, 0, 0, 1, w.z1, 4); } }
  }
}

export class LabSession extends Session {
  constructor(app, cfg) { super(app, cfg); this.drift = false; this.rate = 1; this.view1 = 0; this.test = cfg.test ?? 'wall'; this.kmh = cfg.kmh ?? TESTS[this.test].v; this.log = null; this.free = false; }
  get damage() { return 2; }
  lines() {}
  dials() { return new LabHud(this); }
  solids() { return new LabSolid(); }
  wrecks() { super.wrecks(); const C = this.crash; C.most = 9; C.settle = () => {}; this.set(this.test, this.kmh); }
  async load(step) { const own = this.cfg.car ?? this.app.store.d.cur; this.cfg.rivals = DUMMIES.filter((id) => CAR[id] && id !== own).slice(0, this.app.q.id === 'low' ? 3 : 5).map((id, i) => { const setup = stockSetup(CAR[id]); setup.livery.colors[0] = PAINT[i]; setup.livery.design = 'none'; return { name: '', id, setup, still: true, skill: 0 }; }); await super.load(step); }
  async addCar(o) { const e = await super.addCar(o); e.q = { ...FLAT }; if (e.tagS) { e.tagS.removeFromParent(); e.tagS.material.map.dispose(); e.tagS.material.dispose(); e.tagS = null; } return e; }
  place(c) { c.off = false; c.surf = 1; c.slope = 0; return 0; }

  // ---------- setting up ----------
  reset() { if (!this.crash) { this.state = 'run'; this.T = 0; this.acc = 0; this.cd = 0; this.swoop = 0; this.camA = 0; this.auto = null; this.me.car.reset(0, -40, 0); this.fx.clear(); this.others.forEach((o, k) => o.car.reset(-120 - k * 6, -60, 0)); this.hud?.clear(); return; } this.set(this.test, this.kmh); }
  // Puts everything back for a test. go: starts it at once.
  set(id = this.test, kmh = this.kmh, go = false) {
    const t = TESTS[id], { me, crash: C } = this, v = kmh / 3.6; this.test = id; this.kmh = kmh; this.free = false; this.T = 0; this.acc = 0; this.state = 'run'; this.over = 0; this.fx.clear(); this.app.input.clear(); this.orb = this.orbY = 0; this.kick = 0; this.slowT = 0; C.reset(); this.log = null; this.ready = true; this.peak = 0;
    const x = LANES[id], hit = t.z ?? HIT, L = me.def.L / 2 + 0.2, z = id === 'drop' ? 0 : hit - L - (t.gap + v * 0.5), y = id === 'drop' ? 0 : t.y ?? 0; this.start = [x + (id === 'roll' ? 0.1 : 0), y, z, 0]; this.put(me, ...this.start, 0);
    this.others.forEach((o, k) => { const c = t.cars?.[k], n = c ? [x + c[0], 0, c[1] + (c[3] ? v * 0.5 + t.gap - 26 : 0), c[2]] : [-140 - k * 7, 0, -90, 0]; o.view.group.visible = !!c; o.park = !c; o.away = !c; o.drive = !!c?.[3]; this.put(o, ...n, 0); });
    this.camA = 0; this.cy = null; this.camAt = null; this.wild = 0; this.hud?.clear(); this.hud?.refresh?.(); if (go) this.go();
  }
  put(e, x, y, z, a, v) { const c = e.car, C = this.crash; c.reset(x, z, a, v); Object.assign(e.q, FLAT); e.q.y = y; e.trail.w = [{}, {}, {}, {}]; C.wake(e); C.stir(e); e.idle = e === this.me ? 0 : 1; }
  // Off it goes: the car leaves with its speed; from then on it is the driver's.
  go() {
    if (!this.ready) { this.set(this.test, this.kmh, true); return; } this.ready = false; this.hud?.refresh?.(); const t = TESTS[this.test], v = this.kmh / 3.6, { me } = this; this.T = 0; this.log = { v: 0, g: 0, t: null }; if (this.test === 'drop') { const h = clamp(this.kmh || t.drop, 2, 90), a = this.nose ?? 0.5, q = [Math.sin(a / 2), 0, 0, Math.cos(a / 2)]; this.crash.sleep(me); me.soft.wake([this.start[0], h, this.start[2]], q, [0, 0, 0], [0, 0, 0]); me.soft.on = true; this.crash.live.push(me); me.pose = { p0: [this.start[0], h, this.start[2]], q0: q, p1: [this.start[0], h, this.start[2]], q1: q }; me.vPrev = [0, 0, 0]; me.wreck.show(true); return; }
    this.fling(me, v); for (const o of this.others) if (o.drive) this.fling(o, v); this.app.snd.ui('go');
  }
  // Gives a standing car a speed straight ahead.
  fling(e, v) { const { soft: s, car: c } = e, V = s.V, f = turn(s.q, 0, 0, 1); for (let i = 0; i < V.length; i += 3) { V[i] = f[0] * v; V[i + 1] = f[1] * v; V[i + 2] = f[2] * v; } s.motion(); e.vPrev = [...s.v]; c.wf = c.wr = v; c.gear = 0; while (c.gear < c.d.vg.length - 1 && v > c.d.vg[c.gear] * 0.8) c.gear++; this.crash.stir(e); e.idle = 0; }
  roam() { this.set(this.test, this.kmh); this.free = true; this.ready = false; this.put(this.me, -8, 0, -60, 0, 0); this.camA = 0; this.cy = null; this.hud?.refresh?.(); }
  recover() { this.set(this.test, this.kmh); }
  // The camera button goes round the lab's own views.
  look2() { this.view1 = (this.view1 + 1) % VIEWS.length; this.camAt = null; this.orb = this.orbY = 0; this.hud.say(`${VIEWS[this.view1]} view`, 1.2); }

  // ---------- running ----------
  tick() {
    const { me, crash: C } = this, c = me.car, I = this.inp; if (this.ready) { Object.assign(c.in, { steer: 0, gas: 0, brake: 0, hand: 1, nos: 0 }); } else if (!this.free && this.T < 9 && !(I.gas > 0.1 || I.brake > 0.1 || I.hand > 0.1)) { c.in.gas = !this.log?.t && this.test !== 'drop' ? clamp((this.kmh / 3.6 - c.speed) * 0.6 + 0.25, 0, 1) : 0; }
    for (const o of this.others) Object.assign(o.car.in, { steer: 0, gas: 0, brake: 0, hand: o.drive ? 0 : 1, nos: 0 }); C.tick(); for (const e of [me, ...this.others]) if (!e.soft.on && !e.park) { C.wake(e); }
    // what the instruments say
    if (this.log && !this.ready) { const dv = me.jolt ?? 0, g = dv / DT / G; this.gs = lerp(this.gs ?? 0, g, 0.35); const L = this.log, s = me.soft, hard = s.hit > 2.2 || s.floor > 3.2 || (me.tilt ?? 1) < 0.25; if (!L.t && hard) { L.t = this.T; L.v = Math.max(me.crashV0 ?? 0, this.vWas ?? 0); this.hud?.struck?.(L); this.touchdown = true; } if (L.t != null) L.g = Math.max(L.g, this.gs); } this.vWas = Math.hypot(...(me.soft.v ?? [0, 0, 0])); if (c.hit > 0.8) c.hit = 0; c.rub = c.touch ? c.speed : c.rub * 0.93; c.touch = 0; if (!this.ready) this.T += DT;
  }
  // Crush, energy and what is still working, for the read-out.
  report() { const e = this.me, s = e.soft, L = this.log; if (!L?.t) return null; const P = s.P0, Q = e.wreck.Q, F = s.F, ends = (r) => r.reduce((a, i) => a + Q[i * 3 + 2], 0) / r.length; return { v: L.v * 3.6, g: L.g, kj: 0.5 * s.kg * L.v * L.v / 1000, front: Math.max(0, -ends(F.ring[0])), rear: Math.max(0, ends(F.ring[F.NR - 1])), roof: Math.max(0, ...F.ring.filter((r) => F.zone[r[0]] === 2).flatMap((r) => r.slice(F.C + 2, F.C * 2 + 2).map((i) => -Q[i * 3 + 1]))), wheels: s.hub.filter((w) => !w.off).length, engine: e.car.hurt?.engine ?? 1, parts: [...e.loose.values()].filter((p) => p.off).length, P: P.length }; }

  frame(dt, H) {
    const real = dt; dt *= this.rate; const { app, me } = this, I = app.input.read(real), c = me.car; this.inp = { steer: I.steer, gas: I.gas, brake: I.brake, hand: I.hand, nos: I.nos }; if (this.ready && I.gas > 0.6) { if ((this.held = (this.held ?? 0) + real) > 0.25) { this.held = 0; this.go(); } } else this.held = 0; Object.assign(c.in, this.inp);
    this.acc = Math.min(this.acc + dt, DT * 11); while (this.acc >= DT) { this.tick(); this.acc -= DT; }
    const show = this.others; this.others = show.filter((o) => !o.park); this.view(dt, this.acc / DT, H, real); this.others = show; this.crash.frame(dt); this.fx.update(dt); this.hud.update(real); this.world.update(dt, this.cam, me.view.group.position, H ?? 800); this.sounds(dt);
  }
  view(dt, k, H, real) { this.real = real; super.view(dt, k, H); }
  camera(dt, H) {
    if (this.app.vr?.on || this.view1 === 0) { this.camAt = null; super.camera(this.real ?? dt, H); return; } const g = this.me.view.group.position, L = this.app.input.look, cam = this.cam, port = cam.aspect < 1, D = this.real ?? dt; if (L.held) { this.orb -= L.x * 0.006; this.orbY = clamp(this.orbY + L.y * 0.004, -0.2, 1.1); } L.x = L.y = 0; this.kick = damp(this.kick, 0, 7, D);
    const f = this.camAt ??= { x: g.x, y: g.y, z: g.z }; f.x = damp(f.x, g.x, 6, D); f.y = damp(f.y, g.y, 6, D); f.z = damp(f.z, g.z, 9, D); const [a, up, dist, fov] = { 1: [Math.PI / 2, 0.16, 8.4, 40], 2: [Math.PI * 0.86, 0.2, 8, 40], 3: [Math.PI / 2, 1.25, 12, 44] }[this.view1], A = a + this.orb, e = clamp(up + this.orbY, 0.03, 1.5), R = dist * (port ? 1.5 : 1); cam.up.set(0, 1, 0); cam.position.set(f.x + Math.sin(A) * Math.cos(e) * R, Math.max(this.crash.solid.ground(f.x + Math.sin(A) * Math.cos(e) * R, f.z + Math.cos(A) * Math.cos(e) * R, FLAT)[0] + 0.4, f.y + 0.6 + Math.sin(e) * R), f.z + Math.cos(A) * Math.cos(e) * R); if (this.app.opt.shake) { const n = performance.now() / 1000, sh = this.kick * 0.12; cam.position.x += Math.sin(n * 71) * sh; cam.position.y += Math.sin(n * 83) * sh; }
    this.camP.copy(cam.position); this.camL.set(f.x, f.y + 0.55, f.z); cam.lookAt(this.camL); if (Math.abs(cam.fov - fov) > 0.05) { this.fov = cam.fov = damp(cam.fov, fov, 6, D || 0.016); cam.updateProjectionMatrix(); } this.camA = Math.atan2(f.x - cam.position.x, f.z - cam.position.z); cam.updateMatrixWorld();
  }
  shock(hit) { this.kick = Math.min(1, this.kick + hit / 13); if (this.app.opt.buzz) navigator.vibrate?.(Math.min(90, 10 + hit * 7)); }
  rescue() {} shy() {}
}
export { THREE, smooth, wrapPi };
