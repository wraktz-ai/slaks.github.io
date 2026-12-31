// A night at the rest area: drive around, park up, look at cars, show off, and meet whoever else is there.
import * as THREE from '../vendor/three.module.min.js';
import { Session } from './session.js';
import { MeetHud, LINES } from './meethud.js';
import { loadCar } from './carview.js';
import { viewOf } from './bikeview.js';
import { LampGlow, groundShadow, underglow } from './fx.js';
import { DT, block, boxOf, collide, hitBlock, rating } from './physics.js';
import { LotSolid } from './solids.js';
import { BAYS, ISLANDS, SPAWN, beyond, near } from './lotplan.js';
import { showOf } from './stunt.js';
import { clamp, damp, lerp, smooth, wrapPi } from './util.js';

const FLAT = { i: 0, fi: 0, s: 0, x: 0, y: 0, z: 0, tx: 0, tz: 1, k: 0, hw: 99, lat: 0, wl: 99, wr: 99, slope: 0, bank: 0 };
const SEEN = ['Somebody takes a photo', 'Two people ask about the wheels', 'A kid presses their nose to the glass', 'Somebody wants to hear it', 'A stranger nods. That is all', 'Somebody asks what it cost', 'A small crowd gathers', 'Somebody asks to sit in it'], SEEN2 = ['Somebody takes a photo', 'Two people ask about the tyres', 'A kid wants to know how fast it goes', 'Somebody wants to hear it', 'A stranger nods. That is all', 'Somebody asks what it cost', 'A small crowd gathers', 'Somebody asks if it ever falls over'];
const HOLD = { steer: 0, gas: 0, brake: 0, hand: 1, nos: 0 };

export class MeetSession extends Session {
  constructor(app, cfg) { super(app, cfg); this.moving = []; this.clock = 0; this.hornOn = this.flashOn = false; this.tonight = cfg.tonight ?? 0; this.met = new Set(); }
  lines() {}
  dials() { return new MeetHud(this); }
  // All the parked cars are fetched side by side, then built one after another.
  async load(step) { for (const r of this.cfg.rivals ?? []) loadCar(r.id, r.setup, true).catch(() => {}); await super.load(step); this.app.net?.enter?.(this); }
  async addCar(o) { const e = await super.addCar({ tex: o.me ? null : this.app.q.tex * 0.32, ...o }); e.q = FLAT; e.nod = this.cfg.nods?.includes(e.name); e.size = Math.hypot(e.def.L, e.def.W) / 2; if (o.still) this.stand(e); return e; }

  // ---------- where everyone is ----------
  // Parks a car nose out in its bay.
  stand(e) {
    const { car: c, bay: b, def } = e, off = def.WB / 2 + def.FO - def.L / 2; c.reset(b.x - Math.sin(b.a) * off, b.z - Math.cos(b.a) * off, b.a); e.view.group.position.set(c.x, 0, c.z); e.view.group.rotation.set(0, c.psi, 0); e.view.pose(0, { steer: 0.12 * Math.sin(b.z * 7) }); e.view.setLights(e.lit, false, e.setup.lamp); e.box = boxOf(c); b.by = e;
  }
  // ---------- other players ----------
  join(e) { this.others.push(e); this.moving.push(e); }
  // Takes a car away for good.
  drop(e) { for (const L of [this.others, this.moving]) { const i = L.indexOf(e); if (i >= 0) L.splice(i, 1); } if (this.eye?.e === e) this.look(null); this.quiet(e); this.scrap(e); if (this.near === e) { this.near = null; this.hud.card(null); } this.hud.gone(e); this.met.delete(e); }
  scrap(e) { this.hush1(e); if (e.rich) e.lite.dispose(); if (e.tagS) { e.tagS.material.map.dispose(); e.tagS.material.dispose(); } if (e.soft) this.crash?.forget(e); e.view.group.removeFromParent(); e.view.dispose(); }
  // No engine, horn or words from a car that is not here right now.
  quiet(e) { this.toot(e, false); this.hush1(e); const v = this.rv?.get(e); if (v) { v.stop(); this.app.snd.engines.delete(v); this.rv.delete(e); } }
  toot(e, on) { if (!on && !e.horn) return; e.horn = on; const d = this.dist(e); this.app.snd.horn(e, on, e.def, 0.9 / (1 + d * d / 260), clamp(-((e.car.x - this.camP.x) * Math.cos(this.camA) - (e.car.z - this.camP.z) * Math.sin(this.camA)) / Math.max(5, d), -0.8, 0.8)); }
  // Somebody online has given you respect.
  praise(name) { const d = this.app.store.d; d.rep = (d.rep ?? 0) + 1; this.pay(500, `${name} respects your ride`, 'gold'); }
  get cars() { return [this.me.car, ...this.others.map((o) => o.car)]; }
  free(x, z, r = 3.4) { return !this.app.net?.taken(x, z, r) && !this.others.some((o) => !o.away && Math.hypot(o.car.x - x, o.car.z - z) < r); }
  // Drops the car in at the way in, or back there after a tangle.
  recover() {
    const { me } = this, c = me.car, k = (this.slot ?? 0) % SPAWN.length, L = SPAWN.map((p, i) => ({ p, i, d: this.state === 'run' ? Math.hypot(p[0] - c.x, p[1] - c.z) : (i - k + SPAWN.length) % SPAWN.length })).sort((a, b) => a.d - b.d), s = (L.find(({ p }) => this.free(...p)) ?? L[0]).p; this.crash?.mend(me); c.reset(s[0], s[1], 0); me.trail.w = [{}, {}, {}, {}]; this.camA = 0; this.run = 0;
  }
  reset() {
    const { me } = this; this.state = 'count'; this.acc = 0; this.over = 0; this.fx.clear(); this.app.input.clear(); this.orb = this.orbY = 0; this.auto = null; this.eye = null; this.run = 0; this.lull = 0; this.mood = 1; this.spin = 0; this.show = null; this.swoop = 0; this.near = null;
    this.blocks = [...ISLANDS.map((s) => block(s.x, s.z, 0, s.hz, s.hx)), ...this.others.filter((o) => o.still).map((o) => o.box)]; me.q = FLAT; this.slot = this.app.net?.seat ?? 0; const at = this.cfg.at; if (at && this.free(at[0], at[1], 4.2)) { me.car.reset(...at); me.trail.w = [{}, {}, {}, {}]; this.camA = at[2]; } else this.recover(); this.state = 'run'; this.hud?.clear();
  }

  // ---------- crashes ----------
  // Flat tar with the islands, the parapet and every parked car on it.
  solids() { const S = new LotSolid({ rim: (x, y, z) => { if ((Math.abs(x) < 15 && Math.abs(z) < 46) || y > 1.05) return null; const n = this._w ??= [0, 0], d = beyond(x, z, n); return d > 0 ? [n[0], 0, n[1], n[0] * x + n[1] * z + d] : null; } }); for (const s of ISLANDS) S.box({ ...block(s.x, s.z, 0, s.hz, s.hx), top: 0.16 }); for (const o of this.others) if (o.still) S.box(Object.assign(o.box, { of: o, top: o.def.H * 0.9 })); return S; }
  // Everybody is dressed for a crash only when one happens: there are too many of them here.
  wreck(e, b) { const C = this.crash; if (C && e.def.bike && e.still) return this.topple(e, b); if (!C || C.live.length >= C.most) return false; if (e.rich) this.plain(e); if (!C.wake(e)) return false; if (b) { const i = this.blocks.indexOf(b); if (i >= 0) this.blocks.splice(i, 1); C.solid.drop(b); } if (e.still) { e.box = null; e.moved = true; e.car.in.hand = 1; if (!this.moving.includes(e)) this.moving.push(e); } return true; }
  // A parked motorcycle has no soft body. It goes over and slides off.
  topple(e, b) { const c = e.car, k = this.me.car, i = this.blocks.indexOf(b); if (!b || i < 0) return false; if (e.rich) this.plain(e); this.blocks.splice(i, 1); this.crash.solid.drop(b); e.box = null; e.moved = true; if (e.view.prop) e.view.prop.visible = false; c.safe = 0; c.setWorldVel(k.wx * 0.8, k.wz * 0.8); c.r = (Math.random() - 0.5) * 3; c.fall('hit', 4); c.tale = null; c.down = 1e9; if (!this.moving.includes(e)) this.moving.push(e); this.app.snd.piece?.('clank', 0.8); return true; }
  // Where a parked car has come to rest after somebody drove into it. A motorcycle with a wreck on top waits until that is gone.
  parkedAgain(e) { if (!e.moved || e.box || e.soft?.on || e.car.speed > 0.3) return; const B = e.def.bike; if (B && this.crash.live.some((o) => Math.hypot(o.car.x - e.car.x, o.car.z - e.car.z) < 4)) return; e.box = Object.assign(boxOf(e.car), { of: e, top: B ? 0.5 : e.def.H * 0.9 }); this.blocks.push(e.box); this.crash.solid.box(e.box); e.view.pose(0, B ? { car: e.car } : {}); const i = this.moving.indexOf(e); if (i >= 0) this.moving.splice(i, 1); }

  // ---------- simulation ----------
  place(c) { c.off = false; c.surf = 1; c.slope = 0; return 0; }
  tick() {
    const { me, crash: C } = this, c = me.car, soft = () => me.soft?.on; this.place(c); c.guide = null; if (this.auto) this.auto.think(DT, this.cars, c); if (!soft()) { if (c.down > 0 || !this.stunt(c)) c.step(DT); this.fence(c, me); for (const b of [...this.blocks]) if (!C) hitBlock(c, b); else if (!soft()) { C.block(me, b); if (soft() && b.of) this.wreck(b.of, b); } } if (this.bike) this.tales(c);
    for (const o of [...this.moving]) {
      if (o.ai && !o.soft?.on) { const k = o.car; o.ai.think(DT, this.cars, k); this.place(k); k.step(DT); this.fence(k, o); if (C) C.meet(me, o); else collide(c, k); k.hit = 0; } else if (o.ai) { o.ai.think(DT, this.cars, o.car); if (C) C.meet(me, o); }
      else if (o.moved) { if (!o.soft?.on) { o.car.in.hand = 1; o.car.step(DT); this.parkedAgain(o); } } else if (o.net && !o.away && o.car.speed < 2) { if (!C) hitBlock(c, boxOf(o.car)); else C.block(me, boxOf(o.car)); }
    }
    if (C) { // a soft car wakes the parked ones it runs into; people from elsewhere stand like rocks, their cars are theirs to bend
      C.solid.guests = this.moving.filter((o) => o.net && !o.away && o.car.speed < 2).map((o) => ({ ...boxOf(o.car), top: o.def.H * 0.9 })); for (const e of [...C.live]) { const x = e.soft.box; if (!x || e.froze) continue; for (const b of [...this.blocks]) { if (!b.of) continue; const r = Math.hypot(b.hl, b.hw) + 0.1; if (b.cx + r > x[0] && b.cx - r < x[3] && b.cz + r > x[2] && b.cz - r < x[5] && C.near(e.soft, b)) this.wreck(b.of, b); } } C.tick();
    }
    if (c.hit > 0.8) { if (!soft()) this.bump(c); if (c.hit > 2.5 && this.run > 60) { this.run = 0; this.hud.pop('OOPS', 0, 'bad'); } } c.hit = 0; c.rub = c.touch ? c.speed : c.rub * 0.93; c.touch = 0;
  }
  // Kerb and parapet round the tar.
  fence(c, e) {
    if (Math.abs(c.x) < 15 && Math.abs(c.z) < 46) return; const n = this._n ??= [0, 0], b = boxOf(c); for (const i of [1, -1]) for (const j of [1, -1]) { const x = b.cx + b.f[0] * b.hl * i + b.l[0] * b.hw * j, z = b.cz + b.f[1] * b.hl * i + b.l[1] * b.hw * j, d = beyond(x, z, n); if (d <= 0) continue; if (this.crash && e && -(c.wx * n[0] + c.wz * n[1]) > 2.1 && this.wreck(e)) return; c.x += n[0] * d; c.z += n[1] * d; b.cx += n[0] * d; b.cz += n[1] * d; c.touch = 1; c.impulse(x + n[0] * d, z + n[1] * d, n[0], n[1], 0.1, 0.12); }
  }
  // Tricks on the spot: revs with the handbrake up, a burnout with gas and brake together.
  stunt(c) {
    const I = c.in, slow = c.speed < 1.4 && !c.reverse, red = c.d.red, idle = c.d.idle; this.burn = I.gas > 0.5 && I.brake > 0.5 && I.hand < 0.3 && (this.burn ? c.speed < 3 : slow); this.rev = slow && !this.burn && I.hand > 0.3; this.me.trail.rate = this.app.q.fx.rate * (this.burn ? 0.3 : 1); if (!this.burn && !this.rev) { this.spin = 0; return false; }
    c.px = c.x; c.pz = c.z; c.ppsi = c.psi; c.shiftT = 0; c.gear = 0; c.nosOn = false; c.delta = damp(c.delta, I.steer * c.d.lock * 0.6, 8, DT); c.beta = 0; c.ax = c.ay = 0; c.vy *= 1 - 8 * DT; const u = c.rpm / red, on = I.gas > 0.2;
    // the needle flies up, bounces off the limiter and falls back
    c.limiter = false; if (this.cut > 0) { this.cut -= DT; c.limiter = true; c.rpm -= red * 1.5 * DT; } else if (on) c.rpm = Math.min(red, c.rpm + red * (this.burn ? 1.1 : 2.1) * I.gas * (1.12 - u * 0.75) * DT); else c.rpm = Math.max(idle, c.rpm - (c.rpm - idle * 0.7) * 1.7 * DT); if (c.rpm >= red * 0.995) this.cut = 0.055;
    c.boost = damp(c.boost, on ? u * 0.8 : 0, 3, DT); const shake = Math.sin(this.clock * 61 + c.psi) * 0.0012 * u;
    if (this.burn) {
      this.spin = Math.min(1, this.spin + 2.4 * DT); const s = this.spin; c.wr = 17 * s; c.slipR = 14 * s; c.slipF = c.d.awdF ? 9 * s : 0; c.wf = c.d.awdF ? c.wr : 0; c.vx = damp(c.vx, 0.5 * s, 4, DT); c.r = damp(c.r, I.steer * 0.55 * s + Math.sin(this.clock * 2.3) * 0.1 * s, 3, DT); c.pitch = damp(c.pitch, 0.013 * s + shake, 12, DT); c.roll = damp(c.roll, -c.r * 0.03 + shake, 9, DT);
    } else { c.vx *= 1 - 6 * DT; c.r *= 1 - 8 * DT; c.wr = c.wf = c.vx; c.slipR = c.slipF = 0; c.pitch = damp(c.pitch, shake, 10, DT); c.roll = damp(c.roll, (on ? 0.012 : 0) * u + shake, 9, DT); }
    c.psi += c.r * DT; c.x += Math.sin(c.psi) * c.vx * DT; c.z += Math.cos(c.psi) * c.vx * DT; c.angR += c.wr / c.def.tyre.rR * DT; c.angF += c.wf / c.def.tyre.rF * DT; return true;
  }

  // ---------- each frame ----------
  frame(dt, H) {
    const { app, me } = this, I = app.input.read(dt), c = me.car, K = app.input.keys; this.clock += dt; this.inp = { steer: I.steer, gas: I.gas, brake: I.brake, hand: I.hand, nos: I.nos };
    if (!this.auto) Object.assign(c.in, this.eye ? { ...HOLD, brake: c.speed > 1.2 ? 1 : 0, hand: c.speed > 1.2 ? 0 : 1 } : this.inp); if (this.eye && (I.gas > 0.5 || I.brake > 0.5)) { if (this.eye.t > 0.6) this.look(null); }
    this.acc = Math.min(this.acc + dt, DT * 11); while (this.acc >= DT) { this.tick(); this.acc -= DT; }
    this.horn(!!(this.hornOn || K.has('KeyH'))); this.flash = !!(this.flashOn || K.has('KeyF')); app.net?.frame?.(this, dt); this.crowd(dt); this.parked(dt); this.around(dt); this.chat(dt);
    this.view(dt, this.acc / DT, H); this.crash?.frame(dt); this.fx.update(dt); this.hud.update(dt); this.world.update(dt, this.cam, this.eye ? this.eye.e.view.group.position : me.view.group.position, H ?? 800); this.sounds(dt);
  }
  view(dt, k, H = 800) {
    // parked cars never change, so only the moving ones are posed
    const all = this.others; this.others = this.moving.filter((o) => !o.away); super.view(dt, k, H); this.others = all; const L = this.me; if (this.flash && !this.eye) L.glow?.set(H, 2.6, L.brake); this.cull(H, dt);
  }
  // Leaves out cars outside the picture, and the small parts of cars far away.
  cull(H, dt) {
    const c = this.cam, F = this._f ??= new THREE.Frustum(), M = this._m ??= new THREE.Matrix4(), S = this._s ??= new THREE.Sphere(), P = c.position; F.setFromProjectionMatrix(M.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    for (const e of [this.me, ...this.others]) {
      const g = e.view.group, p = g.position, D = Math.hypot(p.x - P.x, p.z - P.z), E = this.eye ?? (this.show?.t > 7 ? this.lazy : null), eye = E?.e === e; S.center.set(p.x, 0.8, p.z); S.radius = e.size + 0.9; g.visible = !e.away && F.intersectsSphere(S) && !(E && !eye && D < e.size + 0.6); if (!g.visible) continue;
      const far = D > 24; if (far !== e.far) { e.far = far; const v = e.view; for (const k of ['hubs', 'cals']) if (v[k]) v[k].visible = !far; if (v.bolts) for (const b of v.bolts.children) if (b.name === 'plate') b.visible = !far; }
      if (e.still) e.glow?.set(H, e.lit ? 0.5 : 0, 0); else if (eye && !e.flash) e.glow?.set(H, 0.5, 0); else if (e.flash) e.glow?.set(H, 2.6, e.brake);
      if (e.tagS) { const hot = e === this.near, a = E ? 0 : e.net ? 1 - smooth(60, 90, D) : hot ? 1 : (1 - smooth(12, 19, D)) * 0.9; e.tagS.material.opacity = a; e.tagS.visible = a > 0.02; const s = clamp(D / 11, 0.8, 3.2); e.tagS.scale.set(1.9 * s, 0.475 * s, 1); e.tagS.position.y = e.def.H + 0.3 + 0.27 * s; }
      if (e.talk) { const t = e.talk; t.t -= dt; const s = clamp(D / 10, 0.9, 3), a = smooth(0, 0.3, t.t); t.s.material.opacity = a; t.s.scale.set(t.w * s, 0.56 * s, 1); t.s.position.y = e.def.H + 0.42 + 0.72 * s; if (t.t <= 0) this.hush1(e); }
    }
  }

  // ---------- looking at a car ----------
  // Walks up to a car. The camera circles it until the driver looks away.
  look(e) {
    const was = this.eye?.e; if (was === e || (!was && !e)) return; if (was) this.plain(was); this.eye = e ? this.shot(e, 0.62) : null; this.app.input.clear(); this.resize(); this.hud.looking(e); this.run = 0; if (e) { this.met.add(e); this.fine(e); this.app.snd.ui('tap'); } else { this.camA = this.me.car.psi; this.orb = this.orbY = 0; this.cy = null; }
  }
  step1(d) { const L = this.others.filter((o) => !o.away), i = L.indexOf(this.eye?.e); if (L.length) this.look(L[(i + d + L.length) % L.length]); }
  // Up close a car gets its full model and its paint in full size.
  async fine(e) {
    const { app } = this, q = app.q; if (q.small || e === this.me || e.rich || e.soft?.dressed) return; try { await loadCar(e.id, e.setup, false); } catch { return; } if (this.gone || this.eye?.e !== e || e.rich) return;
    e.lite = e.view; const v = viewOf(e.def, e.setup, { small: false, tex: q.tex * 0.75, cheap: false, shadow: q.world.shadows, driver: !e.still }); e.rich = v; this.dress(e, v);
  }
  plain(e) { if (!e.rich) return; const v = e.rich; e.rich = null; this.dress(e, e.lite); e.lite = null; v.dispose(); }
  // Swaps the model a car is shown with.
  dress(e, v) {
    const old = e.view, g = v.group; g.rotation.order = 'YXZ'; g.position.copy(old.group.position); g.rotation.copy(old.group.rotation); if (!v.ready) { v.ready = 1; g.add(groundShadow(this.app.r, v, this.world.share)); if (e.setup.glow) g.add(underglow(e.def, e.setup.glow)); v.lamps = this.world.night ? new LampGlow(v, e.setup.lamp) : null; } else v.lamps ??= null;
    old.lamps = e.glow; e.view = v; e.glow = v.lamps; e.trail.view = v; e.brake = -1; e.far = null; for (const s of [e.tagS, e.talk?.s]) if (s) g.add(s); v.setLights(e.still ? e.lit : true, false, e.setup.lamp); v.pose(0, e.still ? { steer: 0.12 * Math.sin(e.bay.z * 7) } : {}); old.group.removeFromParent(); this.scene.add(g);
  }
  camera(dt, H) {
    if (this.app.vr?.on) { super.camera(dt, H); return; } const E = this.eye; if (!E) { if (this.show?.t > 7) this.idle(dt); else { this.lazy = 0; super.camera(dt, H); } return; } this.circle(dt, E);
  }
  // After a while on show the camera takes a slow walk round your car.
  idle(dt) { if (this.app.input.look.held) this.show.t = 0; this.circle(dt, this.lazy ||= this.shot(this.me, 0.5)); }
  // Starts on the side with more room.
  shot(e, a) { const l = this.room(e, 1), r = this.room(e, -1), s = l === r ? (Math.random() < 0.5 ? -1 : 1) : l > r ? 1 : -1, k = Math.min(a, Math.max(l, r)); return { e, t: 0, a: s * k, w: s * 0.13, y: k < a ? 0.27 : 0.2, d: 1 }; }
  // How far round a car one can walk before the next one is in the way.
  room(e, side) { const b = boxOf(e.car); return this.cars.some((k) => { const q = boxOf(k), x = q.cx - b.cx, z = q.cz - b.cz, l = (x * b.l[0] + z * b.l[1]) * side; return k !== e.car && l > 1.8 && l < 4.6 && Math.abs(x * b.f[0] + z * b.f[1]) < 3.4; }) ? 0.4 : e.bay || this.show ? 1.35 : 9; }
  circle(dt, E) {
    const { e } = E, c = e.car, g = e.view.group.position, L = this.app.input.look, cam = this.cam, port = cam.aspect < 1, off = e.def.WB / 2 + e.def.FO - e.def.L / 2; E.t += dt; if (L.held) { E.a -= L.x * 0.007; E.y = clamp(E.y + L.y * 0.004, 0.03, 0.9); E.idle = 0; } else { E.idle = (E.idle ?? 2) + dt; if (E.idle > 1.2) { E.w ??= 0.13; E.a += E.w * dt * smooth(1.2, 3, E.idle); const s = Math.sign(wrapPi(E.a)) || 1; if (Math.abs(wrapPi(E.a)) > this.room(e, s)) E.w = -s * 0.13; } } L.x = L.y = 0;
    const fov = port ? 46 : 33, t = Math.tan(fov * Math.PI / 360), wide = lerp(e.def.L * 0.72, e.def.L, Math.abs(Math.sin(E.a))), R = Math.max(wide / (2 * t * cam.aspect * (port ? 0.86 : 0.6)), e.def.H / (2 * t * 0.52)) * E.d + e.def.W * 0.5, a = c.psi + E.a, x = g.x + Math.sin(c.psi) * off, z = g.z + Math.cos(c.psi) * off, y = Math.max(0.28, 0.42 + Math.sin(E.y) * R), r = Math.cos(E.y) * R;
    this.camP.set(x + Math.sin(a) * r, y, z + Math.cos(a) * r); if (E.t < 0.9 && dt && !E.cut) cam.position.lerp(this.camP, 1 - Math.exp(-7 * dt)); else cam.position.copy(this.camP); this.camP.copy(cam.position); this.camL.set(x, e.def.H * 0.42, z); cam.up.set(0, 1, 0); cam.lookAt(this.camL); if (Math.abs(cam.fov - fov) > 0.05) { this.fov = cam.fov = dt ? damp(cam.fov, fov, 6, dt) : fov; cam.updateProjectionMatrix(); } this.camA = Math.atan2(x - cam.position.x, z - cam.position.z); cam.updateMatrixWorld();
  }

  // While looking at a car it stands clear of the words.
  resize(a = this.cam.aspect) { super.resize(a); const E = this.eye, c = this.cam; if (E) c.setViewOffset(1000 * a, 1000, a > 1 ? -150 * a : 0, a > 1 ? 20 : 130, 1000 * a, 1000); }

  // ---------- the crowd ----------
  // Slides, burnouts and revs near people build up excitement. It pays out when the trick ends cleanly.
  crowd(dt) {
    const c = this.me.car, ab = Math.abs(c.beta), v = c.speed, W = near(c.x, c.z), at = lerp(1, 0.3, smooth(5, 24, W)); let g = 0; if (this.eye) return; if (v > 3 && ab > 0.2 && ab < 2.5) g = v * (0.45 + Math.min(ab, 1.1)) * 6.5; else if (this.bike && !(c.down > 0) && v > 2 && showOf(c) > 12) g = v * (0.45 + showOf(c) / 57) * 6.5; else if (this.burn && this.spin > 0.6) g = 42; else if (this.rev && c.rpm > c.d.red * 0.66) g = 16;
    this.mood = Math.min(1, this.mood + dt * 0.012); if (g) { this.run += g * at * this.mood * dt; this.lull = 0; if (this.run > 160 && Math.random() < dt * 0.9) this.app.snd.cheer(clamp(at * 0.5, 0.1, 0.5)); return; }
    if (!this.run || (this.lull += dt) < 1.2) return; const n = this.run; this.run = 0; if (n < 90) return; const pay = Math.min(2000, Math.round(n * 1.5 / 10) * 10); this.mood = Math.max(0.2, this.mood - n / 2600); this.pay(pay, n > 900 ? 'THEY GO WILD' : n > 420 ? 'THE CROWD LOVES IT' : 'NICE ONE', n > 420 ? 'gold' : 'good'); this.app.snd.cheer(clamp(n / 900, 0.3, 1)); if (n > 420) { const o = this.others.filter((q) => q.reg && !q.talk).sort((a, b) => this.dist(a) - this.dist(b))[0]; if (o && this.dist(o) < 45) this.say(o, ['Woo!', 'Again! Again!', 'That is how you do it.', 'Mind the paint!', 'Now that is a slide.'][Math.floor(Math.random() * 5)]); }
  }
  pay(n, why, cls = 'good') { if (!n) return; this.app.store.earn(n); this.tonight = this.cfg.tonight = this.tonight + n; this.hud.cash(n, why, cls); this.app.snd.ui('good'); }
  dist(o) { return Math.hypot(o.car.x - this.me.car.x, o.car.z - this.me.car.z); }
  // A car left tidily in a bay is on show, and people come to look.
  parked(dt) {
    const { me } = this, c = me.car; if (c.speed > 0.25 || this.run || this.burn) { if (this.show && c.speed > 0.6) { this.show = null; this.hud.shown(null); } return; }
    if (!this.show) { const b = boxOf(c), at = BAYS.find((q) => Math.abs(q.x - b.cx) < 0.95 && Math.abs(q.z - b.cz) < 0.62 && Math.abs(Math.sin(c.psi - q.a)) < 0.2); if (!at) return; this.show = { bay: at, t: 0, next: 4 + Math.random() * 3, wow: this.wow(me), n: 0 }; this.hud.shown(at); this.app.snd.ui('good'); return; }
    const S = this.show; S.t += dt; if (this.app.input.gas > 0.1 || this.app.input.brake > 0.1 || this.app.input.steer) S.t = Math.min(S.t, 0.1); if ((S.next -= dt) > 0 || (this.cfg.seen ?? 0) >= 14) return; S.next = 9 + Math.random() * 7; this.cfg.seen = (this.cfg.seen ?? 0) + 1; const n = Math.round(S.wow * lerp(0.6, 1.4, Math.random()) / 10) * 10; const W = this.bike ? SEEN2 : SEEN; this.pay(n, W[Math.floor(Math.random() * W.length)], 'sub');
  }
  // What a car is worth to the people walking past.
  wow(e) { const s = e.setup, L = s.livery ?? {}; return clamp(60 + rating(e.def, s) * 0.22 + Math.sqrt(e.def.price ?? 0) * 0.22 + (L.design && L.design !== 'none' ? 25 : 0) + Math.min(5, L.decals?.length ?? 0) * 6 + (s.glow ? 20 : 0) + (e.def.lux ? 60 : 0), 60, 520); }
  // The car you could walk over to from here.
  around() { const c = this.me.car; let n = null, d0 = 6.4; if (!this.eye && c.speed < 4) for (const o of this.others) { if (o.away) continue; const d = this.dist(o) - (o === this.near ? 0.8 : 0); if (d < d0) { d0 = d; n = o; } } if (n !== this.near) { this.near = n; this.hud.card(n); } }
  respect(e) {
    if (!e || e === this.me || e.nod) return; e.nod = true; this.app.snd.ui('good'); this.hud.nod(e); if (e.net) { this.app.net.respect(e); return; } this.cfg.nods?.push(e.name); this.say(e, e.say?.[1] ?? 'Thanks.'); this.pay(150, `${e.name} nods back`, 'sub');
  }

  // ---------- noise and talk ----------
  horn(on) { const me = this.me; if (on === !!me.horn) return; me.horn = on; this.app.snd.horn(me, on, me.def); }
  // Speech bubble over a car.
  say(e, text) {
    if (!text || e.away) return; this.hush1(e); const c = document.createElement('canvas'), g = c.getContext('2d'), F = "700 46px 'Barlow Condensed',sans-serif"; g.font = F; const w = Math.min(980, g.measureText(text).width) + 56; c.width = Math.ceil(w); c.height = 100; g.font = F; g.fillStyle = '#f4efe2'; g.beginPath(); g.moveTo(12, 4); g.lineTo(w, 4); g.lineTo(w - 12, 76); g.lineTo(w / 2 + 16, 76); g.lineTo(w / 2, 98); g.lineTo(w / 2 - 10, 76); g.lineTo(0, 76); g.fill(); g.fillStyle = '#14151a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, 42, w - 40);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, toneMapped: false })); s.renderOrder = 12; e.view.group.add(s); e.talk = { s, w: w / 178, t: 2.6 + text.length * 0.055 };
  }
  speak(i) { this.say(this.me, LINES[i]); this.app.snd.ui('tap'); this.app.net?.speak?.(i); }
  hush1(e) { const t = e.talk; if (!t) return; e.talk = null; t.s.removeFromParent(); t.s.material.map.dispose(); t.s.material.dispose(); }
  // Now and then somebody nearby has something to say.
  chat(dt) { if ((this.gab = (this.gab ?? 7) - dt) > 0) return; this.gab = 14 + Math.random() * 16; const L = this.others.filter((o) => o.reg && !o.talk && this.dist(o) < 22 && o.view.group.visible); if (!L.length || this.eye) { this.gab = 5; return; } const o = L[Math.floor(Math.random() * L.length)]; this.say(o, o.say[0]); }
  tag(e) {
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 256; c.height = 64; const F = (n) => `italic 900 ${n}px 'Barlow Condensed',sans-serif`; let n = 44; g.font = F(n); while (n > 26 && g.measureText(e.name).width > 206) g.font = F(--n); const w = g.measureText(e.name).width + 34; g.fillStyle = e.net ? '#e0102c' : 'rgba(20,21,26,.8)'; g.beginPath(); g.moveTo(128 - w / 2 + 9, 6); g.lineTo(128 + w / 2 + 9, 6); g.lineTo(128 + w / 2 - 9, 56); g.lineTo(128 - w / 2 - 9, 56); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e.name, 127, 33);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = e.tagS = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: !e.net, transparent: true, toneMapped: false })); s.renderOrder = 9; e.view.group.add(s);
  }
  sounds(dt) { const all = this.others; this.others = this.moving.filter((o) => !o.away); super.sounds(dt); this.others = all; }
  hush() { this.horn(false); super.hush(); this.app.net?.idle?.(); }
  dispose() { this.app.net?.exit?.(this); this.hud?.shut(); const c = this.me?.car; if (c && this.state === 'run') this.cfg.at = [c.x, c.z, c.psi]; this.horn(false); for (const o of this.moving) this.toot(o, false); for (const b of BAYS) b.by = null; if (this.me) this.hush1(this.me); for (const o of this.others) { this.hush1(o); if (o.rich) { o.lite?.dispose(); } } super.dispose(); }
}
