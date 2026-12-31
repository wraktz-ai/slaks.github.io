// Free roam: all of Kaminari Bay to drive in. This part moves the cars over the land and looks after the place itself;
// traffic.js fills the streets and jobs.js has something to do in them.
import { Session } from './session.js';
import { CityMap } from './citymap.js';
import { CitySolid } from './citysolid.js';
import { City } from './city.js';
import { Ground } from './ground.js';
import { RoamHud } from './roamhud.js';
import { DriftScore } from './score.js';
import { StuntScore } from './stunt.js';
import { Jobs } from './jobs.js';
import { Traffic } from './traffic.js';
import { Police } from './police.js';
import { find, points } from './route.js';
import { STARTS, TRAFFIC, nameOf, roamSet } from './roamplan.js';
import { Racer } from './ai.js';
import { store } from './store.js';
import { DT, boxOf, collide, hitBlock } from './physics.js';
import { clamp, damp, lerp, smooth, wrapPi } from './util.js';

let MAP = null; export const cityMap = () => (MAP ??= new CityMap()); // half a second of work, done once
const NONE = { corners: [], n: 1, idx: () => 0 }, FALL = 8.5; // FALL: coming down this hard (metres a second) bends the car

// Points for driving well. A chain stays alive for a moment after each trick, whatever kind it was.
class Skill extends DriftScore {
  constructor() { super(NONE); }
  say(type, pts = 0, extra) { super.say(type, pts, extra); if (pts > 0) this.gap = 0; }
}
class Tricks extends StuntScore {
  constructor() { super(NONE); }
  say(type, pts = 0, extra) { super.say(type, pts, extra); if (pts > 0) this.gap = 0; }
}

export class RoamSession extends Session {
  constructor(app, cfg) { const set = roamSet(store.d); super(app, { ...cfg, mode: 'roam', track: 'roam', grip: set.grip }); this.set = set; this.clock = 0; this.hornOn = false; this.paid = cfg.paid ?? 0; this.dip = 0; this.place1 = ''; this.near1 = {}; }
  get key() { return `roam-${this.set.time}-${this.set.sky}-${this.app.q.id}`; }
  get noise() { return this.set.sky === 'rain' ? 'roam-rain' : this.set.time === 'night' ? 'roam-night' : 'roam-day'; }
  get map() { return this.track.map; }
  async build(step) { await step(0.14, 'Unfolding the map'); const m = cityMap(); await step(0.3, 'Raising the city'); const w = await City.make(m, this.app.r, this.app.q.world, `roam-${this.set.time}-${this.set.sky}`); return [w.track, w]; }
  points() { return new (this.bike ? Tricks : Skill)(); }
  lines() {}
  dials() { return new RoamHud(this); }
  async load(step) { await super.load(step); this.traffic = await Traffic.make(this); if (this.gone) { this.traffic?.dispose(); return; } this.jobs = new Jobs(this); this.police = new Police(this); if (this.set.cops) await this.police.set(true); if (this.gone) return; this.cam.near = 0.3; this.cam.far = 6500; this.cam.updateProjectionMatrix(); }
  async addCar(o) { const e = await super.addCar(o); e.land = new Ground(this.map, e.car); e.q = e.land.q; e.lift = e.land.lift; this.guard(e); return e; }
  // ---------- crashes ----------
  solids() { return new CitySolid(this.map); }
  wrecks() { super.wrecks(); this.guard(this.me); }
  // From now on a hard hit hands this car over to the crash physics.
  guard(e) { const C = this.crash; if (!C || e.def.bike) return; e.land.C = C; e.land.e = e; if (e.cop) C.equip(e); }
  get crashCars() { return [this.me, ...this.others, ...(this.traffic?.wrecked ?? [])]; }
  // Two cars that may touch. Gives how hard they did.
  clash(a, b) {
    const C = this.crash, A = a.car, B = b.car; if (!C) return collide(A, B); if (a.soft?.on && b.soft?.on) return a.foe?.e === b && C.t - a.foe.t < DT * 1.5 ? Math.max(a.soft.hit, b.soft.hit) : 0; if (a.lies || b.lies) return this.against(a, b); const m = A.hit, n = B.hit; A.hit = B.hit = 0; C.meet(a, b); const h = Math.max(A.hit, B.hit); A.hit = Math.max(A.hit, m); B.hit = Math.max(B.hit, n); return h;
  }
  // One of them is a wreck that lies still: it stays put for a light touch and wakes for a hard one.
  against(a, b) { const w = a.lies ? a : b, o = a.lies ? b : a, k = o.car, dx = w.car.x - k.x, dz = w.car.z - k.z, d = Math.hypot(dx, dz) || 1, v = (k.wx * dx + k.wz * dz) / d; if (d > 7) return 0; if (o.lies) return 0; if ((v > 1.2 || o.soft?.on) && d < (k.d.L + w.car.d.L) / 2 + 0.6) { if (this.crash.wake(w)) return 0; } return o.soft?.on ? 0 : hitBlock(k, boxOf(w.car)); }
  // Everything near a wreck that has no soft body of its own stands in its way, and gets pushed.
  around() {
    const C = this.crash, hot = C.live.filter((e) => !e.froze), G = []; if (!hot.length) return G; const near = (k) => hot.some((e) => (e.car.x - k.x) ** 2 + (e.car.z - k.z) ** 2 < 90), put = (k, y, top, o) => G.push({ ...boxOf(k), y, top, body: { x: k.x, z: k.z, wx: k.wx, wz: k.wz, r: k.r, im: o?.e?.lies ? 0 : 1 / k.d.kg, iI: o?.e?.lies ? 0 : 1 / k.I, hit: 0, k, o } });
    for (const e of [this.me, ...this.others]) if (!e.away && !e.soft?.on && near(e.car)) put(e.car, e.land.q.y, e.def.H); this.traffic?.around(near, put); return G;
  }
  pushed(G) { for (const { body: b } of G) if (b.hit > 0) { const k = b.k; k.setWorldVel(b.wx, b.wz); k.r = b.r; if (b.hit > k.hit) { k.hit = b.hit; k.hitX = b.hx; k.hitZ = b.hz; } if (b.o) this.traffic.loosen(b.o, b.hit); } }
  // A car that is out of it: a rival is put back on the road after a moment, a police car stays where it is.
  rescue(o, dt) {
    const c = o.car, bad = o.lies || (o.soft.on && c.speed < 1.2) || o.dead; o.down = bad ? (o.down ?? 0) + dt : 0; if (o.down < 3.2) return; if (o.cop) { this.police.out(o); return; } const R = this.jobs?.race; if (!o.racer || !R) return;
    const q = R.t.fill({}, o.rq.fi), lat = clamp(o.rq.lat, 1.5 - q.hw, q.hw - 1.5), x = q.x + q.tz * lat, z = q.z - q.tx * lat; if ([this.me, ...this.others].some((k) => k !== o && !k.away && Math.hypot(k.car.x - x, k.car.z - z) < 6)) return; o.down = 0; this.put(o, x, z, Math.atan2(q.tx, q.tz), q.y, 7); o.racer.stuck = 0;
  }

  // Takes a car away for good.
  scrap(e) { if (e.soft) this.crash?.forget(e); e.tagS?.material.map.dispose(); e.tagS?.material.dispose(); e.view.group.removeFromParent(); e.view.dispose(); }

  // ---------- where everyone is ----------
  // Sets a car down at height y, or on the ground below it.
  put(e, x, z, psi, y = null, v = 0) { this.crash?.mend(e); e.down = 0; e.car.reset(x, z, psi, v); e.land.drop(y ?? this.map.stand(x, z, -1e3, {}).h); e.trail.w = [{}, {}, {}, {}]; if (e.me) { this.camA = psi; this.cy = null; this.ck = 1; this.score?.drop(); this.tk = 1; this.zk = 0; this.stuck = 0; this.kept = null; } }
  start() {
    const { cfg, set, map } = this; if (cfg.at) return cfg.at; if (set.from === 'last' && set.last?.length === 4 && set.last.every(Number.isFinite)) return set.last;
    const [, , [e, n], deg, y] = STARTS.find((s) => s[0] === set.from) ?? STARTS[0], p = map.spot(-e, n, -deg * Math.PI / 180, y ?? null); return [p.x, p.z, p.psi, p.y];
  }
  reset() {
    this.state = 'run'; this.T = this.acc = this.over = this.stuck = this.dip = this.slowT = 0; this.slowAt = -9; this.fx.clear(); this.app.input.clear(); this.orb = this.orbY = this.swoop = 0; this.auto = null; this.score = this.points(); this.jobs?.stop(); this.wayTo(null); const p = this.start(); this.put(this.me, ...p); this.safe = p; this.hud?.clear();
  }
  // Back on the road, facing along it. After a swim, or when there is no road near, back to the last good place.
  recover() {
    const { me, map } = this, c = me.car, L = me.land, wet = this.dip > 0; if (this.jobs?.course) { this.dip = 0; this.jobs.back(); return; } const s = wet ? null : map.spot(c.x, c.z, c.psi, L.y > 7 ? L.y : null, 40) ?? map.spot(c.x, c.z, c.psi, null, 60), p = s ? [s.x, s.z, s.psi, s.y] : this.safe; this.dip = 0; this.stuck = 0; this.put(me, ...p); this.clear1(p[0], p[1]);
  }
  clear1(x, z) { this.traffic?.clear(x, z, 16); }
  // Where the drive can be taken up again later.
  get here() { const c = this.me.car, L = this.me.land; return L.air > 0.3 || this.dip > 0 || this.me.soft?.on ? this.safe : [c.x, c.z, c.psi, L.y]; }
  keep() { this.set.last = this.here.map((v) => Math.round(v * 100) / 100); store.save(); }

  // ---------- going somewhere ----------
  // Straight to a place, without the drive.
  travel(x, z, psi, y) { this.jobs?.stop(); this.fx.clear(); this.put(this.me, x, z, psi, y ?? null); this.safe = [x, z, psi, this.me.land.y]; this.clear1(x, z); this.traffic?.restart(); this.keep(); }
  // Shows the quickest way to a place on the map, or stops showing it. to: { x, z, y, name }
  wayTo(to) { this.way = to ? { ...to, line: [], t: 9 } : null; if (to) this.plot(); }
  plot() {
    const { way: W, me, map } = this, c = me.car; W.t = 0; const a = map.near(c.x, c.z, me.land.y, 400, {}), b = map.near(W.x, W.z, W.y ?? null, 400, {}); if (!a || !b) { W.line = [[c.x, c.z], [W.x, W.z]]; return; }
    const d = Math.sin(c.psi) * a.tx + Math.cos(c.psi) * a.tz >= 0 ? 1 : -1, L = find(map, { e: a.e, fi: a.fi }, { e: b.e, fi: b.fi }, c.speed > 4 ? d : 0); if (!L) { W.line = [[c.x, c.z], [W.x, W.z]]; return; } const n = (e, f) => clamp(Math.round(f), 0, e.n - 1); W.line = [...points(L, n(a.e, a.fi), n(b.e, b.fi)).map((p) => [p[0], p[1]]), [W.x, W.z]];
  }
  // Forgets the part already driven, finds a new way after a wrong turn, and notices the arrival.
  follow(dt) {
    const W = this.way; if (!W) return; W.t += dt; const c = this.me.car; if (Math.hypot(W.x - c.x, W.z - c.z) < (W.r ?? 16)) { this.hud.say(`${W.name ?? 'Your pin'}, right here`, 1.8); this.app.snd.ui('good'); this.way = null; return; } if (W.t < 0.4) return; let k = 0, d0 = 1e9; for (let i = 0; i < Math.min(W.line.length, 60); i++) { const d = (W.line[i][0] - c.x) ** 2 + (W.line[i][1] - c.z) ** 2; if (d < d0) { d0 = d; k = i; } } if (k > 0) W.line.splice(0, k); if (d0 > 45 * 45 || W.t > 5) { if (d0 > 28 * 28) this.plot(); } if (W.t > 5) W.t = 0.4;
  }
  pins() { const W = this.way, P = this.jobs?.pins() ?? []; if (W) P.push({ x: W.x, z: W.z, icon: 'pin', col: '#5cb8ff', keep: true }); return P; }

  // ---------- simulation ----------
  tick() {
    const { me, others, crash: C } = this, c = me.car, R = this.jobs?.course, wait = !!this.jobs?.race && !this.jobs.race.go; c.guide = this.drift ? this.lean(c) : null; const hold = (k) => { k.px = k.x; k.pz = k.z; k.ppsi = k.psi; k.reverse = false; k.gear = 0; }; if (wait) { hold(c); const u = c.in.gas > 0.5 && R?.cd < 1.2; c.rpm = damp(c.rpm, lerp(c.d.idle, c.d.red * 0.93, c.in.gas) * (1 + Math.sin(this.clock * 60) * 0.012), 7, DT); c.angR += u ? 22 * DT : 0; c.slipR = u ? 6 : 0; } else { if (this.auto) this.auto.think(DT, [c], c); else if (!this.drift) this.help(c, R); if (!me.soft?.on) c.step(DT); } this.settle(me);
    const cars = [c, ...others.map((o) => o.car)]; for (const o of others) { if (o.away) continue; const k = o.car; if (wait) { hold(k); this.settle(o); continue; } if (o.racer) { if (o.soft?.on || o.lies) o.racer.stuck = 0; o.racer.think(DT, cars, c); } else if (o.ai) o.ai.think(DT, this); else Object.assign(k.in, { steer: 0, gas: 0, brake: 0.6, hand: k.speed < 2 ? 1 : 0, nos: 0 }); if (o.lies) { k.px = k.x; k.pz = k.z; k.ppsi = k.psi; } else if (!o.rail && !o.soft?.on) k.step(DT); if (C && o.racer) this.shy(o); this.settle(o); if (o.soft?.on || o.lies || o.dead) this.rescue(o, DT); if (Math.abs(o.land.y - me.land.y) < 1.6) { const h = this.clash(me, o); if (h > 0.3) o.ai?.struck?.(h); if (o.rail && o.soft?.on) this.police.wake(o.unit); } }
    for (let i = 0; i < others.length; i++) for (let j = i + 1; j < others.length; j++) if (!others[i].away && !others[j].away && Math.abs(others[i].land.y - others[j].land.y) < 1.6) this.clash(others[i], others[j]); this.jobs?.tick(DT); for (const o of others) { if (o.car.hit > 3 && !o.soft?.on && Math.hypot(o.car.x - c.x, o.car.z - c.z) < 60) this.fx.sparks(o.car.hitX, o.q.y + 0.4, o.car.hitZ, o.car.wx, o.car.wz, 6); o.car.hit = 0; }
    this.traffic?.tick(DT); if (C) { const G = (C.solid.guests = this.around()); C.tick(); this.pushed(G); if (this.dip > 0 && me.soft?.on) this.sink(me.soft); } if (c.hit > 0.8 && !me.soft?.on) this.bump(c); if (this.bike) this.tales(c); this.score.update(DT, c, me.q, c.hit); for (const e of this.score.ev) this.event(e); this.score.ev.length = 0; c.hit = 0; c.rub = c.touch ? c.speed : c.rub * 0.93; c.touch = 0; this.T += DT;
  }
  // With driving help on, the car follows the bends of the road, as it does in a race. With full help it also keeps its line once nobody has steered for a moment. In a street race it slows for corners it could not make instead.
  help(c, R) {
    const k = c.opt.assist, v = c.speed, I = this.inp; if (!k || !I || v < 6 || (I.hand && !this.bike) || this.me.land.air || c.down > 0) return; const Ld = 4 + v * 0.42, t = (this._h ??= {}); let e, q, w = 0;
    if (R) { q = this.me.rq; R.t.fill(t, q.fi + Ld / R.t.step); e = clamp(wrapPi(Math.atan2(t.tx, t.tz) - Math.atan2(c.wx, c.wz)), -1, 1); } else {
      const H = (this.kept ??= { e: null, lat: 0, t: 0, h: 0, fi: 0 }); q = this.follow1(c, H); if (!q) { H.e = null; return; } const d = q.tx * c.wx + q.tz * c.wz >= 0 ? 1 : -1, i = q.fi + d * Ld / q.e.step; if (H.e !== q.e || Math.abs(I.steer) > 0.04) H.t = H.h = 0; H.e = q.e; H.fi = q.fi; H.t += DT;
      if (i < 3 || i > q.e.n - 4) return; this.map.fill(t, q.e, i); e = wrapPi(Math.atan2(d * t.tx, d * t.tz) - Math.atan2(c.wx, c.wz)); if (Math.abs(e) > 0.6) return;
      // The line to keep is the one the car is on when it runs along the road again, so a change of lanes is not undone.
      if (k === 1) { w = Math.min(1, H.t * 2); if (!H.h && (H.t < 0.3 || Math.abs(c.wx * q.tz - c.wz * q.tx) > v * 0.03)) H.lat = clamp(q.lat, 1.1 - q.hw, q.hw - 1.1); else { H.h = Math.min(1, H.h + DT * 2); e += H.h * clamp(d * (H.lat - q.lat) / Ld * 0.5, -0.12, 0.12); } }
    }
    let a = c.ask(v * v * e / Ld, c.surf, 0.94) * (0.8 + 0.2 * w) * k; if (a * I.steer < 0) a *= 1 - Math.abs(I.steer); c.in.steer = clamp(I.steer + a * (1 - 0.45 * Math.abs(I.steer)), -1, 1);
    if (!R || k < 1 || I.hand) return; R.vA ??= new Racer(c, R.t, { skill: 1 }).v; const over = v / (R.vA[R.t.idx(Math.round(q.fi + (2 + v * 0.14) / R.t.step))] * 1.05) - 1; c.in.gas = over > 0 ? Math.min(I.gas, clamp(1 - over * 14, 0, 1)) : I.gas; c.in.brake = over > 0.03 ? Math.max(I.brake, clamp((over - 0.03) * 6, 0, 0.9)) : I.brake;
  }
  // The road being followed. A slip road that begins beside the car does not count until the car is on it.
  follow1(c, H) {
    const q = this.road; if (!H.e || q?.e === H.e) return q; const p = this.map.on(H.e, Math.round(H.fi), c.x, c.z, this._f ??= {}); return Math.abs(p.lat) < p.hw && p.fi > 3 && p.fi < H.e.n - 4 && Math.abs(p.y - this.me.land.y) < 2 ? p : q;
  }
  settle(e) {
    const L = e.land, c = e.car, C = this.crash, g = (this.wetGrip ??= { rain: 0.84, mist: 0.96 }[this.set.sky] ?? 1), v = L.vh; if (e.soft?.on) { this.trace(e, g); return; } if (e.lies) return; L.step(DT, false, g);
    // a long drop, or a hillside met head on
    if (C && L.land > FALL && !c.d.bike) { const w = L.vh; L.vh = v; if (C.wake(e)) { L.land = L.flew = 0; return; } L.vh = w; } L.solid(); if (c.d.bike) c.fly = L.air > 0.05; else if (L.air > 0.05) c.slipF = c.slipR = 0;
    if (!e.me) return; if (L.land > 0.4) this.landed(L.land); if (L.flew) { if (L.flew > 0.55) this.score.say('air', Math.round(L.flew * 220 / 10) * 10); L.flew = 0; }
  }
  trace(e, g) { const s = e.soft, y = e.pose.p1[1], b = s.box ? s.box[1] + 0.3 : y, on = s.floor > 0 || s.hub.some((w) => !w.off && w.N > 0); e.land.trace(DT, clamp(y, b - 0.25, b + 0.25), s.v ? s.v[1] : 0, on, g); }
  // Water carries most of a car's weight and slows it down.
  sink(s) { const { V } = s, k = 1 - 2.4 * DT, up = 9.81 * 0.8 * DT; for (let i = 0; i < V.length; i += 3) { V[i] *= k; V[i + 1] = V[i + 1] * k + up; V[i + 2] *= k; } }
  landed(v) {
    if (this.bike && v > 9 + this.me.car.opt.assist * 5) this.me.car.fall('hit', 4); const { me } = this, c = me.car, k = clamp((v - 0.6) / 7, 0, 1); if (k <= 0) return; this.app.snd.crash(1.2 + v * 0.55); this.kick = Math.min(1, this.kick + k); if (this.app.opt.buzz && k > 0.15) navigator.vibrate?.(Math.round(20 + 40 * k)); if (v < 2) return; const s = Math.sin(c.psi), t = Math.cos(c.psi), L = this.fx.light(c.x, me.q.y + 0.6, c.z, 0);
    for (let i = 0; i < 14 * k + 4; i++) { const a = Math.random() * 6.28, r = 1.1; this.fx.smoke.add(c.x + Math.sin(a) * r, me.q.y + 0.15, c.z + Math.cos(a) * r, c.wx * 0.4 + Math.sin(a) * 2.4, 0.5, c.wz * 0.4 + Math.cos(a) * 2.4, 0.7 + Math.random() * 0.5, 0.3, 1.3, 0.34, L[0] * 0.8, L[1] * 0.77, L[2] * 0.7, me.q.y); } if (v > 4.5) this.fx.sparks(c.x - s, me.q.y + 0.1, c.z - t, c.wx, c.wz, Math.round(v * 2));
  }
  // In a slide the driver aid leans towards the bend of the road. At junctions and off the road there is nothing to lean on.
  lean(c) {
    const q = this.road, v = c.speed; if (!q || v < 5 || this.me.land.air) return null; const e = q.e, d = c.wx * q.tx + c.wz * q.tz >= 0 ? 1 : -1, i = q.fi + d * (6 + v * 0.55) / e.step; if (i < 0 || i > e.n - 1) return null;
    const t = this.map.fill(this._t ??= {}, e, i), off = clamp(q.lat, -e.hw * 0.5, e.hw * 0.5), x = t.x + t.tz * off - c.x, z = t.z - t.tx * off - c.z; return 2 * Math.sin(clamp(wrapPi(Math.atan2(x, z) - Math.atan2(c.wx, c.wz)), -1.3, 1.3)) / Math.hypot(x, z) * v * v;
  }
  event(e) { if (e.type === 'air') { this.hud.pop('AIR TIME', e.pts, 'good'); this.app.snd.ui('good'); return; } if (e.type === 'near') { this.hud.pop('NEAR MISS', e.pts, 'good'); this.app.snd.tone(980, 0.09, { type: 'triangle', gain: 0.1 }); return; } super.event(e); if (e.type === 'bank') this.pay(Math.round(e.pts / 25)); }
  // Money goes straight into the save; the display only shows how much this outing has brought in.
  pay(n, why, cls) { n = Math.round(n); if (n <= 0) return; store.earn(n); this.paid += n; this.hud.cash(n, why, cls); }
  // Grip or Drift, without stopping.
  handling(grip) {
    if (this.bike) return; this.set.grip = grip; this.drift = !grip; const c = this.me.car; c.retune(this.me.def, this.me.setup, !grip); store.save(); this.hud.say(grip ? 'Grip handling' : 'Drift handling', 1.4); this.hud.sync?.(); }

  // Traffic off, or back to how busy it was.
  streets() { const m = this.set; if (m.cars) { this.busy1 = m.cars; m.cars = 0; } else m.cars = this.busy1 ?? 2; store.save(); this.traffic?.fill(); this.hud.say(m.cars ? `Traffic: ${nameOf(TRAFFIC, m.cars)}` : 'Traffic off', 1.4); }

  // ---------- each frame ----------
  frame(dt, H) {
    if (this.slowT > 0) { this.slowT -= dt; dt *= lerp(1, 0.22, smooth(0, 0.55, this.slowT)); }
    const { app, me } = this, I = app.input.read(dt), c = me.car; this.clock += dt; this.inp = { steer: I.steer, gas: I.gas, brake: I.brake, hand: I.hand, nos: I.nos }; if (!this.auto) Object.assign(c.in, this.inp); if (this.dip > 0) c.in.gas = 0; if (this.police?.held) Object.assign(c.in, { gas: 0, brake: c.speed > 0.5 ? 0.8 : 0, hand: 1, nos: 0 });
    this.acc = Math.min(this.acc + dt, DT * 11); while (this.acc >= DT) { this.tick(); this.acc -= DT; }
    this.stuck = c.speed < 1 && I.gas > 0.5 && this.clock > 3 && !me.land.air && !(c.down > 0) ? this.stuck + dt : 0; if (this.stuck > 3.4) this.recover(); this.surroundings(dt); this.police?.update(dt); this.traffic?.update(dt, H); this.jobs?.update(dt); this.follow(dt);
    this.view(dt, this.acc / DT, H); this.crash?.frame(dt); this.fx.update(dt); this.hud.update(dt); this.world.update(dt, this.cam, me.view.group.position, H ?? 800); this.sounds(dt);
  }
  // Which road this is, which part of the map, and whether the car is swimming. A few times a second is enough.
  surroundings(dt) {
    const { me, map } = this, c = me.car, L = me.land; if (this.dip > 0) { this.dip += dt; if (this.dip > 1.7) this.recover(); return; }
    if (L.y < -0.75 && L.floor < -0.6) { this.dip = 0.01; c.setWorldVel(c.wx * 0.25, c.wz * 0.25); this.splash(); return; }
    if ((this.tk = (this.tk ?? 0) + dt) < 0.04) return; this.tk = 0; const q = map.near(c.x, c.z, L.y, 26, this.near1) ?? null; this.road = q && Math.abs(q.lat) < q.hw + 0.4 ? q : null;
    if (this.road && L.air < 0.05 && !me.soft?.on && Math.abs(c.beta) < 0.7 && q.fi > 1 && q.fi < q.e.n - 2) { const d = Math.cos(c.psi) * q.tz + Math.sin(c.psi) * q.tx >= 0 ? 1 : -1; this.safe = [c.x, c.z, Math.atan2(d * q.tx, d * q.tz), L.y]; }
    if ((this.zk = (this.zk ?? 0) + 1) % 12 === 1) { const n = map.zone(c.x, c.z, L.y); if (n !== this.place1) { this.place1 = n; this.hud.zone(n); } } if ((this.kk = (this.kk ?? 0) + 1) > 250) { this.kk = 0; this.keep(); }
  }
  splash() { const { me } = this, c = me.car; this.app.snd.crash(3); this.app.snd.hit?.('deep', 0.9, 0.6); this.score.drop(); this.hud.say('That is the sea', 1.8); for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, u = 1 + Math.random() * 4; this.fx.smoke.add(c.x + Math.sin(a) * 1.4, 0.1, c.z + Math.cos(a) * 1.4, Math.sin(a) * u, 3 + Math.random() * 5, Math.cos(a) * u, 0.8 + Math.random() * 0.6, 0.25, 1.1, 0.5, 0.75, 0.8, 0.85, -5); } }
  view(dt, k, H) {
    const all = this.others; this.others = all.filter((o) => !o.away); super.view(dt, k, H); for (const e of [this.me, ...this.others]) if (e.sh && !e.soft?.on) { const up = clamp(e.land.y - e.land.floor, 0, 30); e.sh.position.y = (e.shY ??= e.sh.position.y) - (up > 0.12 ? up : 0); e.sh.visible = up < 12; } this.others = all;
  }
  // Keeps the camera out of buildings, hillsides and bridge decks.
  tuck(P, g, dt) {
    const M = this.map, dx = P.x - g.x, dz = P.z - g.z; let k = 1; M.hB.each((P.x + g.x) / 2, (P.z + g.z) / 2, Math.hypot(dx, dz) / 2 + 1, (b) => {
      if (Math.min(P.y, g.y + 1) > b.y + b.h + 0.4 || Math.max(P.y, g.y + 1) < b.y) return; const s = Math.sin(b.r), t = Math.cos(b.r), ox = g.x - b.x, oz = g.z - b.z, p = [ox * t - oz * s, ox * s + oz * t], d = [dx * t - dz * s, dx * s + dz * t]; let lo = 0, hi = 1; const m = Math.abs(p[0]) > b.w / 2 + 0.45 || Math.abs(p[1]) > b.d / 2 + 0.45 ? 0.45 : 0.02;
      for (const [i, w] of [[0, b.w / 2 + m], [1, b.d / 2 + m]]) { if (Math.abs(d[i]) < 1e-6) { if (Math.abs(p[i]) > w) return; continue; } const a = (-w - p[i]) / d[i], c = (w - p[i]) / d[i]; lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c)); } if (lo < hi && lo > 0) k = Math.min(k, lo); });
    this.ck = dt && k > (this.ck ?? 1) ? damp(this.ck, k, 3, dt) : k; if (this.ck < 0.999) { P.x = g.x + dx * this.ck; P.z = g.z + dz * this.ck; P.y += (1 - this.ck) * 0.9; }
    const o = M.stand(P.x, P.z, g.y + 1.2, this._c ??= {}), low = Math.max(o.h, -0.2) + 0.75; if (P.y < low) P.y = low; const roof = this.under1(P); if (roof && P.y > roof - 1.5 && g.y < roof - 2) P.y = Math.max(low, roof - 1.5);
  }
  // Underside of a bridge just above the camera, or null.
  under1(P) { let y = null; this.map.hE.each(P.x, P.z, 10, ([e, i]) => { if (!e.deck || e.Y[i] < P.y - 2.5 || (e.X[i] - P.x) ** 2 + (e.Z[i] - P.z) ** 2 > (e.hw + 2) ** 2) return; const b = e.Y[i] - 1.6; if (y === null || b < y) y = b; }); return y; }
  sounds(dt) {
    const all = this.others; this.others = all.filter((o) => !o.away); super.sounds(dt); this.others = all; this.police?.sounds(); const S = this.app.snd, on = (this.hornOn || this.app.input.keys.has('KeyH')) && !this.app.held; if (on !== !!this.toot) { this.toot = on; S.horn(this.me, on, this.me.def); if (on) this.traffic?.honk(); } this.traffic?.sounds(dt);
  }
  hush() { this.app.snd.horn?.(this.me, false); this.toot = false; this.traffic?.hush(); this.police?.hush(); super.hush(); }
  dispose() { if (this.me?.land && this.state === 'run') this.keep(); this.jobs?.dispose(); this.police?.dispose(); this.traffic?.dispose(); super.dispose(); }
}
