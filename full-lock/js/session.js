// One outing on track: builds the place and the cars, runs the simulation, scores it and drives the camera.
import * as THREE from '../vendor/three.module.min.js';
import { Track, trackById } from './tracks.js';
import { World } from './world.js';
import { loadCar, stockSetup } from './carview.js';
import { viewOf } from './bikeview.js';
import { CAR } from './cars.js';
import { make, DT, G, collide, ENGINES } from './physics.js';
import { Racer, Tandem, DriftBot, driftLine, guideFor, lineFor, refLap } from './ai.js';
import { Effects, Trail, groundShadow, LampGlow, underglow } from './fx.js';
import { DriftScore, Judge } from './score.js';
import { StuntScore } from './stunt.js';
import { bestTune, goalOf, standard } from './tuner.js';
import { Hud } from './hud.js';
import { paint } from './dom.js';
import { clamp, damp, lerp, smooth, wrapPi, rad, TAU } from './util.js';

// How much of a lap each tandem pass lasts.
export const PASS = { park: 1.9, minami: 0.98, sakura: 0.6, harbor: 0.94, neon: 0.64, canyon: 0.42, snow: 0.92 };
export const CAMS = ['Chase', 'Far', 'Hood', 'Drone']; // on the screen
/*web*/export const VIEWS = ['Driver', 'Bonnet', 'Chase']; // in a headset
/*end*/export const MEDALS = [1.26, 1.13, 1.03]; // bronze, silver and gold as shares of the reference lap
const G0 = 9.81;
export const medal = (k, ease = 0) => MEDALS[k] + (k ? 0 : 0.025 * ease);
// Crash physics take over from here, see crash.js.
import { Crash, LEVELS } from './crash.js';
import { TrackSolid } from './solids.js';

const isDrift = (m) => m !== 'race' && m !== 'time' && m !== 'drag' && m !== 'stunt', scored = (m) => m === 'drift' || m === 'free' || m === 'stunt';

export class Session {
  // cfg: { mode, track, rev, laps, rivals: [{ name, id, setup, skill, boss }], goals, event }
  constructor(app, cfg) { this.app = app; this.cfg = cfg; this.others = []; this.state = 'load'; this.acc = 0; this.laps = cfg.mode === 'free' || cfg.mode === 'tandem' || cfg.mode === 'lab' ? 0 : cfg.laps ?? 1; this.bike = !!CAR[cfg.car ?? app.store.d.cur]?.bike; this.drift = !this.bike && (cfg.grip != null ? !cfg.grip : isDrift(cfg.mode)); }

  // What stands on the ground, and the name it is kept under between outings. noise: the sounds of the place.
  get key() { return this.cfg.track + (this.cfg.rev ? 'r' : '') + this.app.q.id; }
  get noise() { return this.cfg.track; }
  async build(step) { const t = new Track(trackById[this.cfg.track], !!this.cfg.rev); await step(0.2, 'Raising the scenery'); return [t, await World.make(t, this.app.r, this.app.q.world)]; }
  async load(step) {
    const { app, cfg } = this, loud = (cfg.rivals ?? []).filter((r) => !r.still), ids = [cfg.car ?? app.store.d.cur, ...loud.map((r) => r.id)], ups = [(cfg.setup ?? app.store.setup).swap, ...loud.map((r) => r.setup.swap)], tuned = app.snd.prep([...new Set(ids.map((id, i) => ups[i] ?? CAR[id].spec.engine))], this.noise); await step(0.08, 'Rolling out the road');
    if (app.world?.key !== this.key) { app.world?.w.dispose(); app.world = null; const [t, w] = await this.build(step); if (this.gone) { w.dispose(); throw new Error('stopped'); } app.world = { key: this.key, t, w }; }
    this.track = app.world.t; this.world = app.world.w; const w = this.world, sc = this.scene = new THREE.Scene(); w.t = 0; sc.add(w.group); sc.fog = w.fog; sc.environment = w.env; sc.environmentIntensity = w.envI; this.exposure = w.exposure;
    await step(0.55, 'Warming the tyres'); this.fx = new Effects(sc, w, app.q.fx); this.lines();
    const id = cfg.car ?? app.store.d.cur; this.me = await this.addCar({ id, setup: await this.tuneUp(CAR[id], cfg.setup ?? app.store.setup, step), name: app.opt.name, me: true });
    let k = 0; for (const r of cfg.rivals ?? []) { this.others.push(await this.addCar(r)); await step(0.6 + 0.25 * ++k / cfg.rivals.length, 'Rivals are rolling in'); }
    if (cfg.match) { const o = this.others[0]; cfg.pace = clamp(refLap(o.def, o.setup, this.track) / refLap(this.me.def, this.std, this.track) * lerp(0.84, 0.97, o.skill), 0.55, 1.02); } if (w.night) { const L = this.beam = new THREE.SpotLight('#fff2d8', w.track.def.drag ? 26 : 46, 90, 0.5, 1, 0.72); sc.add(L, L.target); }
    this.cam = new THREE.PerspectiveCamera(60, 1, 0.25, 2400); this.camP = new THREE.Vector3(); this.camL = new THREE.Vector3(); this.camA = 0; this.kick = 0; this.orb = 0; this.orbY = 0; if (cfg.mode === 'time') { await step(0.88, 'Timing the reference lap'); cfg.ref = refLap(this.me.def, this.std, this.track); this.loadGhost(); }
    this.score = scored(cfg.mode) ? this.points() : null; if (this.score && !this.bike) this.markers(); this.hud = this.dials(); this.reset(); await step(0.93, 'Checking mirrors'); app.snd.ui('start'); this.view(0, 1); this.world.update(0, this.cam, this.me.view.group.position, 800); await app.warm(sc, this.cam, sc, (k) => step(0.93 + 0.05 * Math.min(1, k))); if (this.gone) return; this.wrecks(); await this.learn(); await tuned; await paint(); app.snd.scene(this.noise);
  }
  // The set-up to drive with. With the option on, every event gets the best tune for its track; the one in the garage stays as it is.
  // `std` is the same car on the standard tune: targets are set with it, so a good tune really pays.
  async tuneUp(def, own, step) {
    const { app, cfg } = this, goal = app.opt.autotune && !cfg.setup ? goalOf(cfg.mode) : null; this.std = standard(own); this.tuned = null; if (!goal) return own; await step(0.57, 'Finding the best tune');
    const r = await bestTune(def, own, goal, { help: app.opt.assist, tracks: [this.track], dist: cfg.dist, until: performance.now() + 2500, blind: true, alive: () => !this.gone }); if (!r.same) this.tuned = goal; return { ...own, parts: r.parts, tune: r.tune };
  }
  // Gets the soft bodies ready, and has the graphics chip learn the look of a wreck before one is needed. Motorcycles have none: they fall over instead.
  solids() { return new TrackSolid(this); }
  get damage() { return this.cfg.damage ?? LEVELS.indexOf(this.app.opt.damage ?? 'full'); }
  wrecks() {
    const { app, cfg } = this, level = cfg.duel ? Math.min(1, this.damage) : this.damage; if (level < 1 || cfg.mode === 'drag' || this.bike) return; const low = app.q.id === 'low' || app.q.small; this.crash = new Crash(this, this.solids(), { level, fine: !low, most: low ? 2 : app.q.id === 'med' ? 4 : 6 });
    app.snd.load?.('wreck'); const four = this.others.filter((o) => !o.def.bike), L = [this.me, ...four.filter((o) => !o.still && !o.net)]; for (const e of L) this.crash.equip(e); const T = [this.me, L[1] ?? four.find((o) => o.still)].filter(Boolean); for (const e of T) this.crash.equip(e); this.models = T;
  }
  async learn() { for (const e of this.models ?? []) { const w = e.wreck, was = w.on; w.show(true); await this.app.warm(this.scene, this.cam, e.view.group); if (!was && !e.soft?.on) w.show(false); } this.models = null; }
  // A blow to the player's own car: shakes the picture, and slows time down for a moment when it is a big one.
  shock(hit, dv) { this.kick = Math.min(1, this.kick + hit / 13); if (this.app.opt.buzz) navigator.vibrate?.(Math.min(90, 10 + hit * 7)); if (hit > 10 && dv > 1 && this.app.opt.slowmo !== false && !this.cfg.duel && !this.online && this.state === 'run' && !this.app.vr?.on && !((this.slowAt ?? -9) > this.T - 6)) { this.slowT = 1.5; this.slowAt = this.T; } }
  // Broken headlamps light no road.
  dimmed(e) { if (e === this.me && this.beam) { this.beamI ??= this.beam.intensity; const l = e.lights; this.beam.intensity = this.beamI * (l ? (l[0] + l[1]) / 2 : 1); } }
  // Two cars rubbing along each other: the computer steers clear and, if it is the one behind, lifts off.
  shy(o) { const f = o.foe; if (!f || this.crash.t - f.t > 0.35) return; const c = o.car, k = f.e.car, s = Math.sin(c.psi), t = Math.cos(c.psi), dx = k.x - c.x, dz = k.z - c.z, side = dx * t - dz * s, on = dx * s + dz * t, I = c.in; I.steer = clamp(I.steer - Math.sign(side) * 0.3, -1, 1); if (on > 0.3) I.gas = Math.min(I.gas, 0.35); }
  // Puts a rival who has wrecked the car back on the road, once nobody is near enough to see it happen.
  rescue(o, dt) { const c = o.car, bad = o.soft.on && (c.speed < 1.2 || o.tilt < 0.3 || !this.crash.solid.inside(o.q)); o.down = bad ? (o.down ?? 0) + dt : 0; if (o.down < 3.5) return; const T = this.track, q = T.fill({}, o.q.fi), lat = clamp(o.q.lat, -q.hw + 1.5, q.hw - 1.5), p = T.offset(q, lat); if ([this.me, ...this.others].some((k) => k !== o && Math.hypot(k.car.x - p.x, k.car.z - p.z) < 6)) return; o.down = 0; this.crash.mend(o); c.reset(p.x, p.z, Math.atan2(q.tx, q.tz), 7); o.trail.w = [{}, {}, {}, {}]; if (o.ai) o.ai.stuck = 0; }

  // Who counts the points: slides for a car, tricks for a motorcycle.
  points() { return new (this.bike ? StuntScore : DriftScore)(this.track); }
  lines() { this.line = lineFor(this.track); this.dline = driftLine(this.track); }
  dials() { return new Hud(this); }
  async addCar(o) {
    const { app } = this, def = CAR[o.id], me = !!o.me, q = app.q, car = make(def, o.setup, this.drift, me ? { assist: app.opt.assist, tcs: app.opt.assist > 0, abs: app.opt.assist > 0, auto: !app.opt.manual } : {}); await loadCar(o.id, o.setup, !me || q.small); await paint();
    const view = viewOf(def, o.setup, me ? { small: q.small, tex: q.tex, cheap: q.cheap, shadow: q.world.shadows, split: !!app.vr?.on } : { small: true, tex: o.tex ?? q.tex * 0.5, cheap: true, shadow: q.world.shadows, driver: !o.still }), night = this.world.night, sh = groundShadow(app.r, view, this.world.share); view.group.add(sh); view.setLights(night, false, o.setup.lamp); const glow = night ? new LampGlow(view, o.setup.lamp) : null; if (o.setup.glow) view.group.add(underglow(def, o.setup.glow)); this.scene.add(view.group); view.group.rotation.order = 'YXZ';
    const e = { ...o, def, car, view, glow, sh, q: {}, lap: -1, prog: 0, place: 1, done: 0, trail: new Trail(this.fx, car, view, { smoke: o.setup.smoke, marks: true, rate: me ? q.fx.rate : q.fx.rate * 0.55 }), brake: -1 }; if (!me && this.cfg.mode !== 'free' && !o.cop) this.tag(e); return e;
  }
  // Floating name above a rival.
  tag(e) { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'); g.font = "italic 900 44px 'Barlow Condensed',sans-serif"; const w = g.measureText(e.name).width + 34; g.fillStyle = e.boss ? '#e0102c' : 'rgba(20,21,26,.78)'; g.beginPath(); g.moveTo(128 - w / 2 + 9, 6); g.lineTo(128 + w / 2 + 9, 6); g.lineTo(128 + w / 2 - 9, 56); g.lineTo(128 - w / 2 - 9, 56); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e.name, 127, 33); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = e.tagS = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: true, transparent: true, toneMapped: false })); s.scale.set(1.9, 0.475, 1); s.position.y = e.def.H + (e.def.bike ? 0.85 : 0.55); s.renderOrder = 9; e.view.group.add(s); }
  // Flags on every clipping point.
  markers() {
    const T = this.track, g = this.marks = new THREE.Group(), pole = new THREE.CylinderGeometry(0.035, 0.05, 1.05, 8); pole.translate(0, 0.52, 0); const cap = new THREE.CylinderGeometry(0.052, 0.052, 0.26, 8); cap.translate(0, 0.78, 0); const base = new THREE.CylinderGeometry(0.17, 0.2, 0.07, 12); base.translate(0, 0.035, 0); this.flags = [];
    for (const c of T.corners) { const m = new THREE.MeshLambertMaterial({ color: '#ffd400', emissive: '#ffb000', emissiveIntensity: this.world.night ? 0.9 : 0.15 }), k = new THREE.MeshLambertMaterial({ color: '#14151a' }), f = new THREE.Group(); f.add(new THREE.Mesh(pole, m), new THREE.Mesh(cap, k), new THREE.Mesh(base, k)); const [x, y, z] = this.world.P(c.apex, c.dir * (T.HL[c.apex] + 0.25)); f.position.set(x, y, z); g.add(f); this.flags.push({ m, t: 0, f }); } this.scene.add(g);
  }

  // ---------- starting ----------
  grid(k) { return { i: -Math.round((12 + k * 8) / this.track.step), lat: k % 2 ? 2.3 : -2.3 }; }
  reset() {
    this.crash?.reset(); this.slowT = 0; this.slowAt = -9; const { cfg, track: T, me } = this, n = this.others.length; this.T = 0; this.lapT = 0; this.bestLap = null; this.lapsDone = []; this.cd = 3.6; this.lit = -1; this.state = 'count'; this.acc = 0; this.over = 0; this.fx.clear(); this.app.input.clear(); this.stuck = 0; this.wrong = 0; this.orb = this.orbY = 0; this.auto = null; this.rec = []; this.recT = 0; this.passK = 0; this.gap = 99; for (const o of this.others) o.skill = Math.max(0.1, (o.skill0 ??= o.skill) - (cfg.mode === 'tandem' ? 0.06 * (cfg.ease ?? 0) : 0)); if (cfg.ref) cfg.times = MEDALS.map((_, k) => Math.round(cfg.ref * medal(k, cfg.ease) * 100) / 100); this.told = false; this.result = null; this.next = null; this.passed = false; this.cy = null; if (this.score) { this.score = this.points(); for (const f of this.flags ?? []) f.m.color.set('#ffd400'); }
    const grid = (k) => this.grid(k), put = (e, i, lat, v = 0) => { const q = T.fill({}, T.idx(i)), p = T.offset(q, clamp(lat, -q.hw + 1.4, q.hw - 1.4)), ci = Math.atan2(q.tx, q.tz); e.car.reset(p.x, p.z, ci, v); e.q = {}; e.lap = i < 0 ? -1 : 0; e.maxLap = 0; e.done = 0; e.prog = 0; e.ls = T.idx(i) * T.step; e.trail.w = [{}, {}, {}, {}]; T.locate(p.x, p.z, e.q, true); };
    if (cfg.mode === 'race') { const slot = n; this.others.forEach((o, k) => { put(o, grid(k).i, grid(k).lat); o.ai = new Racer(o.car, T, { skill: o.skill, name: o.name }); o.ai.go = false; }); const g = grid(slot); put(me, g.i, g.lat); this.others.forEach((o, k) => { o.place = k + 1; }); me.place = n + 1; }
    else if (cfg.mode === 'tandem') { this.round = 0; this.marksT = { me: [], ot: [] }; this.startPass(); }
    else { put(me, -Math.round(16 / T.step), 0); if (this.ghost) this.ghost.view.group.visible = false; }
    this.camA = me.car.psi + (cfg.mode === 'free' ? 0 : 2.5); this.swoop = cfg.mode === 'free' ? 0 : 1; if (cfg.mode === 'free') { this.cd = 0; this.go(); } this.world.setStart(0, false); this.hud?.clear();
  }
  startPass() {
    const { track: T, me } = this, o = this.others[0], lead = this.round % 2 === 0; this.role = lead ? 'lead' : 'chase'; const i0 = -Math.round(10 / T.step), a = T.fill({}, T.idx(i0)), b = T.fill({}, T.idx(i0 - Math.round(8 / T.step))), my = lead ? a : b, his = lead ? b : a; me.car.reset(my.x, my.z, Math.atan2(my.tx, my.tz)); me.q = {}; T.locate(me.car.x, me.car.z, me.q, true); me.lap = -1; me.ls = me.q.s; o.car.reset(his.x, his.z, Math.atan2(his.tx, his.tz)); o.ai ??= new Tandem(o.car, T, { skill: o.skill }); o.ai.scale = lerp(0.8, 0.97, o.skill); o.ai.place(his.fi); me.trail.w = [{}, {}, {}, {}]; o.trail.w = [{}, {}, {}, {}];
    this.judge = { me: new Judge(T, this.dline, this.role), ot: new Judge(T, this.dline, lead ? 'chase' : 'lead', lerp(0.48, 0.97, o.skill) + (Math.random() - 0.5) * 0.05) }; this.passLen = PASS[T.def.id] * T.len; this.passK = 0; this.cd = 3.6; this.lit = -1; this.state = 'count'; this.T = 0; this.fx.clear(); this.camA = me.car.psi + 2.2; this.swoop = 1; this.app.input.clear();
  }
  go() { this.state = 'run'; this.world.setStart(5, true); this.world.goT = 2.5; for (const o of this.others) if (o.ai instanceof Racer) { o.ai.go = true; o.ai.stuck = 0; } }

  // ---------- simulation ----------
  place(c, q, e) { const T = this.track; T.locate(c.x, c.z, q); if (e && this.crash) this.crash.walls(e); else c.walls(q); const over = Math.abs(q.lat) - q.hw - 0.9; c.off = over > 0 && T.def.off < 0.9; c.surf = T.grip * (over > 0 ? T.def.off : 1); c.slope = q.slope * Math.cos(c.psi - Math.atan2(q.tx, q.tz)); return over; }
  tick() {
    const { me, others, track: T, cfg } = this, c = me.car, run = this.state !== 'count';
    if (this.auto) { this.auto.think(DT, [c, ...others.map((o) => o.car)], c); if (this.crash) this.shy(me); } const over = this.place(c, me.q, run ? me : null); c.guide = this.drift ? guideFor(T, this.auto?.line ?? this.dline, c, me.q) : null;
    if (run && !this.auto && !this.drift) this.aid(c, me.q); if (run) { if (!me.soft?.on) c.step(DT); } else { c.px = c.x; c.pz = c.z; c.ppsi = c.psi; c.rpm = damp(c.rpm, lerp(c.d.idle, c.d.red * 0.93, c.in.gas) * (1 + Math.sin(this.cd * 60) * 0.012), 7, DT); c.angR += c.in.gas > 0.5 && this.cd < 1.2 ? 22 * DT : 0; c.slipR = c.in.gas > 0.5 && this.cd < 1.2 ? 6 : 0; }
    this.track1(me);
    for (const o of others) {
      if (cfg.mode === 'tandem') continue; if (run) o.ai.think(DT, [c, ...others.map((k) => k.car)], c); this.place(o.car, o.q, run ? o : null); if (run && !o.soft?.on) o.car.step(DT); if (o.soft?.on && o.ai) o.ai.stuck = 0; if (run && this.crash) this.shy(o); this.track1(o); if (o.soft?.on) this.rescue(o, DT);
    }
    if (cfg.mode === 'tandem') this.tandem(DT, run);
    if (run && cfg.mode === 'race') { for (let i = 0; i < others.length; i++) { this.touch(me, others[i]); for (let j = i + 1; j < others.length; j++) this.touch(others[i], others[j]); } }
    if (run) this.crash?.tick();
    if (run && this.score) { this.score.update(DT, c, me.q, c.hit); for (const e of this.score.ev) this.event(e); this.score.ev.length = 0; }
    if (c.hit > 0.8 && !me.soft?.on) this.bump(c); if (this.bike) this.tales(c); c.hit = 0; c.rub = c.touch ? c.speed : c.rub * 0.93; c.touch = 0; for (const o of others) { if (o.car.hit > 3 && !o.soft?.on && Math.hypot(o.car.x - c.x, o.car.z - c.z) < 60) this.fx.sparks(o.car.hitX, o.q.y + 0.4, o.car.hitZ, o.car.wx, o.car.wz, 6); o.car.hit = 0; }
    if (run) { this.T += DT; if (me.lap >= 0) this.lapT += DT; } void over;
  }
  touch(a, b) { if (this.crash) this.crash.meet(a, b); else collide(a.car, b.car); }
  // What a motorcycle has to tell: a flip that was landed, a fall, and getting back on.
  tales(c) {
    const e = c.tale, S = this.app.snd; if (c.thud) { S.crash(0.8 + c.thud * 0.5); this.kick = Math.min(1, this.kick + c.thud * 0.05); c.thud = 0; } if (c.down > 0 && !c.fly && c.speed > 2.5) { c.rub = c.speed; if ((this.scr = (this.scr ?? 0) + DT) > 0.035) { this.scr = 0; const l = c.side * 0.35, s = Math.sin(c.psi), k = Math.cos(c.psi), f = (Math.random() - 0.5) * 1.1; this.fx.sparks(c.x + k * l + s * f, this.me.q.y + 0.08, c.z - s * l + k * f, c.wx, c.wz, 2); } }
    if (!e) return; c.tale = null; if (e.t === 'fall') { this.score?.fall?.(); S.crash(4 + Math.min(4, c.speed * 0.12)); this.kick = Math.min(1, this.kick + 0.5); if (this.app.opt.buzz) navigator.vibrate?.([40, 30, 60]); this.hud.shout({ loop: 'LOOPED IT', over: 'OVER THE BARS', slide: 'LOWSIDE' }[e.why] ?? 'OFF THE BIKE', 'sm'); } else if (e.t === 'flip') this.score?.flip?.(e.n, e.back);
  }
  // Help for race driving: the car follows the bend by itself up to a point, and slows for corners it could not make. The player's steering is added on top.
  aid(c, q) {
    const k = c.opt.assist, v = c.speed, T = this.track, I = this.inp; this.aidS = 0; if (!k || !I || v < 5 || (c.in.hand && !this.bike) || c.down > 0) return; const Ld = 4 + v * 0.42, t = T.fill(this.at ??= {}, q.fi + Ld / T.step), err = clamp(wrapPi(Math.atan2(t.tx, t.tz) - Math.atan2(c.wx, c.wz)), -1, 1);
    let a = c.ask(v * v * err / Ld, T.grip, 0.94) * 0.8 * k; if (a * I.steer < 0) a *= 1 - Math.abs(I.steer); this.aidS = a; c.in.steer = clamp(I.steer + a * (1 - 0.45 * Math.abs(I.steer)), -1, 1);
    if (k < 1 || c.in.hand) return; this.vA ??= new Racer(c, T, { skill: 1 }).v; const vt = this.vA[T.idx(Math.round(q.fi + (2 + v * 0.14) / T.step))] * 1.05, over = v / vt - 1; c.in.gas = over > 0 ? Math.min(I.gas, clamp(1 - over * 14, 0, 1)) : I.gas; c.in.brake = over > 0.03 ? Math.max(I.brake, clamp((over - 0.03) * 6, 0, 0.9)) : I.brake;
  }
  // Keeps the field together. Rivals drive at the pace of the event, ease off when they get away and push on when left behind.
  pack() {
    const { cfg, me, others } = this, ez = cfg.ease ?? 0, P = (cfg.pace ?? 1) - 0.025 * ez, n = Math.max(1, others.length - 1); others.forEach((o, i) => { const g = o.prog - me.prog, p = P * (others.length > 1 ? 1.025 - lerp(0.13, 0.055, clamp((P - 0.8) / 0.2, 0, 1)) * i / n : 1); o.ai.boost = g > 0 ? p * (1 - clamp(g / 75, 0, 1) * ((cfg.band ?? 0.16) + 0.02 * ez)) : Math.min(1.045, p * (1 + clamp(-g / 60, 0, 1) * 0.12)); });
  }
  // Counts laps by watching the start line go by.
  track1(e) {
    const T = this.track, s = e.q.s, L = T.len; if (e.ls != null) { if (e.ls > L * 0.75 && s < L * 0.25) { e.lap++; if (this.state === 'run') this.onLap(e); } else if (e.ls < L * 0.25 && s > L * 0.75) e.lap--; } e.ls = s; e.prog = e.lap * L + s;
  }
  onLap(e) {
    if (e.lap < 1 || e.lap <= (e.maxLap ?? 0)) return; e.maxLap = e.lap;
    if (e.me) { const t = this.lapT; this.lapT = 0; this.lapsDone.push(t); const best = !this.bestLap || t < this.bestLap; if (this.cfg.mode === 'time') { if (best) { this.bestLap = t; this.keepGhost(t); } if (e.lap < this.laps) { this.hud.pop(best ? 'BEST LAP' : 'LAP', 0, best ? 'good' : ''); this.hud.say(this.fmt(t)); } this.rec = []; this.recT = 0; this.ghostT = 0; this.app.snd.ui(best ? 'good' : 'tap'); } else if (this.cfg.mode === 'race') { if (best) this.bestLap = t; if (e.lap === this.laps - 1) this.hud.shout('FINAL LAP', 'sm'); } }
    if (this.laps && e.lap >= this.laps && !e.done) { e.done = this.T; if (e.me) this.finish(); }
  }
  fmt(t) { const m = Math.floor(t / 60); return `${m}:${(t - m * 60).toFixed(2).padStart(5, '0')}`; }

  tandem(dt, run) {
    const { me, track: T } = this, o = this.others[0], a = o.ai, c = me.car, lead = this.role === 'lead';
    if (o.soft?.on) { T.locate(o.car.x, o.car.z, o.q); Object.assign(o.car.in, { steer: 0, gas: 0.2, brake: 0, hand: 0, nos: 0 }); o.lost = true; this.rescue(o, dt); } else if (o.lost) { o.lost = false; T.locate(o.car.x, o.car.z, o.q, true); a.fi = o.q.fi; a.lat = o.q.lat; a.v = Math.max(0, o.car.vx); a.b = a.bv = a.push = 0; }
    if (o.soft?.on) { /* out of the driver's hands */ } else if (lead) a.chase(dt, { fi: me.q.fi, lat: me.q.lat, hw: me.q.hw }, run ? c.speed : 0, c.beta, lerp(9.5, 6.4, o.skill) + (this.T < 3 ? 2 : 0)); else { a.scale = damp(a.scale, lerp(0.8, 0.97, o.skill) * (1 + clamp((8.5 - this.gap) * 0.03, -0.18, 0.14)), 2.5, dt); a.lead(dt, run && this.state === 'run' || this.state === 'done'); } if (!o.soft?.on) o.q = a.q;
    if (!run) return; let h = 0; if (this.crash) { const n = c.hit; this.crash.meet(me, o); h = me.soft?.on && o.soft?.on ? me.soft.hit : c.hit > n ? c.hit : 0; } else h = collide(c, o.car); if (h) { a.push += clamp((o.car.x - c.x) * a.q.tz - (o.car.z - c.z) * a.q.tx, -1, 1) * 0.6; a.v *= 0.97; if (lead) { a.v *= 0.9; this.judge.ot.pen += 1.5; c.hit = Math.min(c.hit, 1); } } o.car.hit = 0;
    this.gap = Math.hypot(o.car.x - c.x, o.car.z - c.z); if (this.state !== 'run') return;
    this.judge.me.update(dt, { v: c.speed, beta: c.beta, x: c.x, z: c.z }, me.q, o.car, c.hit, c.off); this.judge.ot.update(dt, { v: o.car.speed, beta: o.car.beta, x: o.car.x, z: o.car.z }, a.q, c); for (const e of this.judge.me.ev) this.hud.pop(e === 'hit' ? 'CONTACT' : 'SPIN', 0, 'bad'); this.judge.me.ev.length = 0;
    // the pass ends when the lead car has covered its distance
    const L = lead ? me : o; if (!lead) { const s = a.q.s; if (o.ls != null) { if (o.ls > T.len * 0.75 && s < T.len * 0.25) o.lap++; } else o.lap = -1; o.ls = s; o.prog = o.lap * T.len + s; } this.passK = L.prog / this.passLen;
    if (!lead) { let ahead = (me.q.fi - a.q.fi) % T.n; if (ahead > T.n / 2) ahead -= T.n; if (ahead < -T.n / 2) ahead += T.n; ahead *= T.step; if (ahead > 2.5 && !this.passed) { this.passed = true; this.judge.me.pen += 8; this.hud.pop('OVERTAKE', 0, 'bad'); } else if (ahead < 0) this.passed = false; }
    const far = this.gap > 75 && this.T > 6; if (this.passK >= 1 || (far && this.T > 12) || this.T > 150) this.endPass();
  }
  endPass() {
    this.marksT.me.push(this.judge.me.score); this.marksT.ot.push(this.judge.ot.score); this.state = 'hold'; this.holdT = 0; this.auto = new DriftBot(this.me.car, this.track); this.hud.shout(this.role === 'lead' ? 'LEAD PASS DONE' : 'CHASE PASS DONE', 'sm');
    const sum = (a) => a.reduce((x, y) => x + y, 0), even = this.round % 2 === 1, d = sum(this.marksT.me) - sum(this.marksT.ot); this.next = !even || (Math.abs(d) < 2 && this.round < 3) ? 'pass' : 'end'; this.app.onPass?.({ round: this.round, role: this.role, me: this.judge.me.score, ot: this.judge.ot.score, omt: even && this.next === 'pass', next: this.next });
  }
  nextPass() { if (this.next === 'end') { this.finish(); return; } this.round++; this.auto = null; const o = this.others[0]; o.ls = null; o.lap = -1; this.startPass(); }

  finish() {
    if (this.state === 'done') return; this.state = 'done'; const { cfg, me, others } = this, r = { mode: cfg.mode, cfg, time: this.T, laps: this.lapsDone, best: this.bestLap };
    if (cfg.mode === 'race') { const rest = others.map((o) => ({ name: o.name, id: o.id, t: o.done || this.T + Math.max(0.4, (this.laps * this.track.len - o.prog) / Math.max(12, this.track.len * this.laps / this.T)), boss: o.boss })); r.table = [...rest, { name: this.app.opt.name || 'YOU', id: me.id, t: this.T, me: 1 }].sort((a, b) => a.t - b.t); r.place = r.table.findIndex((x) => x.me) + 1; }
    if (this.score) { r.score = Math.round(this.score.finish()); for (const e of this.score.ev) this.event(e); this.score.ev.length = 0; Object.assign(r, { top: this.score.top, clips: this.score.clips, chain: this.score.best, long: this.score.long, marks: [...this.score.mark] }, this.score.stunt ? { stunt: true, wheel: this.score.wheel, lean: this.score.lean, flips: this.score.flips, falls: this.score.falls } : null); }
    if (cfg.mode === 'tandem') { const sum = (a) => a.reduce((x, y) => x + y, 0); r.me = this.marksT.me; r.ot = this.marksT.ot; r.sumMe = sum(r.me); r.sumOt = sum(r.ot); r.win = r.sumMe > r.sumOt; }
    this.auto = this.drift ? new DriftBot(me.car, this.track) : new Racer(me.car, this.track, { skill: 0.7 }); this.hud.shout(cfg.mode === 'race' ? (r.place === 1 ? 'WINNER' : 'FINISH') : 'FINISH', r.place === 1 || r.win ? 'win' : ''); this.app.snd.ui('go'); this.result = r; this.over = 0;
  }
  event(e) {
    const S = this.app.snd, p = (t, c) => this.hud.pop(t, e.pts, c);
    if (this.score?.stunt) { const x = e.extra, W = { wheelie: 'WHEELIE', stoppie: 'STOPPIE', knee: 'KNEE DOWN', slide: 'SLIDE' }[e.type]; if (W) { p(`${W} ${x.s.toFixed(1)} s`, e.type === 'wheelie' && x.s > 5 ? 'gold' : 'good'); S.ui('good'); if (x.s > 3) S.cheer(clamp(x.s / 12, 0.2, 0.9)); return; } if (e.type === 'flip') { p((x.n > 1 ? (x.n === 2 ? 'DOUBLE ' : `${x.n}× `) : '') + (x.back ? 'BACKFLIP' : 'FRONT FLIP'), 'gold'); S.cheer(1); S.tone(1180, 0.16, { type: 'triangle', gain: 0.14 }); return; } if (e.type === 'combo') { p('COMBO', 'good'); return; } if (e.type === 'fall') { if (e.pts) p('CHAIN LOST', 'bad'); S.ui('bad'); return; } }
    if (e.type === 'clip') { p('CLIP', 'good'); S.ui('good'); const f = this.flags?.[e.extra.k]; if (f) { f.m.color.set('#18c25a'); f.t = 4; } } else if (e.type === 'corner') { S.cheer({ S: 0.7, A: 0.4, B: 0.15 }[e.extra.grade] ?? 0); p(['S', 'A'].includes(e.extra.grade) ? (e.extra.grade === 'S' ? 'PERFECT' : 'GREAT') : e.extra.grade === 'B' ? 'GOOD' : 'OK', e.extra.grade === 'S' ? 'gold' : ''); } else if (e.type === 'switch') p('SWITCH'); else if (e.type === 'wall') { p('WALL RIDE', 'good'); S.cheer(0.5); } else if (e.type === 'angle') { p('BIG ANGLE', 'good'); S.cheer(0.35); } else if (e.type === 'mult') { this.hud.pop('×' + e.extra + ' CHAIN', 0, 'gold'); S.tone(520 + e.extra * 130, 0.12, { type: 'triangle', gain: 0.14 }); } else if (e.type === 'bank' && e.pts > 400) { this.hud.pop('BANKED', e.pts, 'bank'); S.cheer(clamp(e.pts / 4000, 0.15, 0.9)); S.tone(1320, 0.12, { type: 'triangle', gain: 0.12 }); } else if (e.type === 'crash') { p('CHAIN LOST', 'bad'); S.ui('bad'); } else if (e.type === 'spin') { p('SPUN OUT', 'bad'); S.ui('bad'); }
  }
  bump(c) { const v = c.hit; this.fx.sparks(c.hitX, this.me.q.y + 0.42, c.hitZ, c.wx, c.wz, Math.min(16, Math.round(v * 2))); this.app.snd.crash(v, clamp(((c.hitX - c.x) * Math.cos(c.psi) - (c.hitZ - c.z) * Math.sin(c.psi)) * -0.5, -0.7, 0.7)); if (v > 2) { this.kick = Math.min(1, this.kick + v / 13); if (this.app.opt.buzz) navigator.vibrate?.(Math.min(60, v * 6)); } }
  recover() { const { me, track: T } = this, q = T.fill({}, me.q.fi), v = this.state === 'run' ? 6 : 0; this.crash?.mend(me); this.slowT = 0; me.car.reset(q.x, q.z, Math.atan2(q.tx, q.tz), v); me.trail.w = [{}, {}, {}, {}]; this.score?.drop(); this.camA = me.car.psi; this.stuck = 0; }

  // ---------- ghost ----------
  get ghostKey() { return this.app.store.key('ghost', this.cfg.track, this.cfg.rev, this.bike); }
  loadGhost() { const g = this.app.store.d.best[this.ghostKey]; if (!g?.p || !CAR[g.car]) return; this.ghostSet(g.car, g.p, g.v); }
  async ghostSet(id, p, v) { if (this.ghost && this.ghost.id !== id) { this.ghost.view.dispose(); this.ghost = null; } if (!this.ghost) { const def = CAR[id], s = id === this.me.id ? this.me.setup : stockSetup(def); await loadCar(id, s, true); if (this.gone || this.ghost) return; const view = viewOf(def, s, { small: true, tex: 0.12, cheap: true, driver: !!def.bike, shadow: false }), m = new THREE.MeshBasicMaterial({ color: '#bfe9ff', transparent: true, opacity: 0.2, depthWrite: false, fog: false }); view.group.traverse((o) => { if (o.isMesh) o.material = m; if (o.name === 'core') o.visible = false; }); view.group.rotation.order = 'YXZ'; this.scene.add(view.group); this.ghost = { id, view, m }; } this.ghost.p = p; this.ghost.v = v; }
  keepGhost(t) { if (this.rec.length < 40) return; const p = this.rec, k = this.ghostKey, b = this.app.store.d.best[k]; if (!b || t < b.v) { this.app.store.d.best[k] = { v: t, car: this.me.id, p }; this.app.store.save(); this.ghostSet(this.me.id, p, t); } }
  ghosts(dt) {
    if (this.cfg.mode !== 'time' || this.state !== 'run') return; const c = this.me.car, G = this.ghost, T = this.track; if (this.me.lap >= 0) { this.recT -= dt; if (this.recT <= 0) { this.recT += 0.1; this.rec.push(Math.round(c.x * 20), Math.round(c.z * 20), Math.round(wrapPi(c.psi) * 100)); } }
    if (!G) return; const on = this.me.lap >= 0, f = this.lapT * 10, i = Math.floor(f) * 3; G.view.group.visible = on && i + 5 < G.p.length; if (!G.view.group.visible) { this.hud.delta.textContent = ''; return; } const u = f % 1, P = G.p, x = lerp(P[i], P[i + 3], u) / 20, z = lerp(P[i + 1], P[i + 4], u) / 20, a = P[i + 2] / 100, b = P[i + 5] / 100; const q = T.locate(x, z, this.gq ??= {}); G.view.group.position.set(x, q.y, z); G.view.group.rotation.set(0, a + wrapPi(b - a) * u, 0); if (G.view.bike) { const V = Math.hypot(P[i + 3] - P[i], P[i + 4] - P[i + 1]) / 2; G.view.pose(dt, { car: { speed: V, lean: Math.atan(clamp(V * wrapPi(b - a) * 10 / G0, -1.5, 1.5)) * 1.08, up: 0, in: { gas: 0.5, brake: 0, steer: 0 } } }); } G.m.opacity = 0.24 * smooth(3, 12, Math.hypot(x - c.x, z - c.z));
    if ((this.dk = (this.dk ?? 0) + 1) % 8 === 0) { let d = this.me.q.s - q.s; if (d > T.len / 2) d -= T.len; if (d < -T.len / 2) d += T.len; const s = -d / Math.max(8, c.speed); this.hud.delta.textContent = (s >= 0 ? '+' : '−') + Math.abs(s).toFixed(2); this.hud.delta.className = 'h-delta ' + (s > 0 ? 'slow' : 'fast'); }
  }

  // ---------- each frame ----------
  frame(dt, H) {
    if (this.slowT > 0) { this.slowT -= dt; dt *= lerp(1, 0.22, smooth(0, 0.55, this.slowT)); }
    const { app, me, others, cfg } = this, I = app.input.read(dt), c = me.car, live = this.state === 'run' || this.state === 'count';
    this.inp = { steer: I.steer, gas: I.gas, brake: I.brake, hand: I.hand, nos: I.nos }; if (!this.auto && live) Object.assign(c.in, this.inp);
    if (this.state === 'count') { this.cd -= dt; const n = this.cd > 3 ? 0 : this.cd > 2 ? 1 : this.cd > 1 ? 3 : 5; if (n !== this.lit) { this.lit = n; if (n) { app.snd.ui('count'); this.hud.shout(String(n === 1 ? 3 : n === 3 ? 2 : 1), 'num'); } this.world.setStart(n, false); } if (this.cd <= 0) { app.snd.ui('go'); app.snd.cheer(0.55); this.hud.shout('GO', 'win'); this.go(); if (cfg.tips) this.tip = 0; } }
    this.acc = Math.min(this.acc + dt, DT * 11); while (this.acc >= DT) { this.tick(); this.acc -= DT; }
    if (cfg.mode === 'race' && this.state !== 'count') { const all = [me, ...others].sort((a, b) => (a.done && b.done ? a.done - b.done : a.done ? -1 : b.done ? 1 : b.prog - a.prog)); all.forEach((e, i) => { e.place = i + 1; }); if (this.state === 'run') this.pack(); }
    if (this.state === 'run') { const along = c.wx * me.q.tx + c.wz * me.q.tz; this.wrong = along < -3 ? this.wrong + dt : 0; if (this.wrong > 1.2 && this.wrong - dt <= 1.2) this.hud.say('WRONG WAY'); this.stuck = c.speed < 1 && I.gas > 0.5 && this.T > 3 && !(c.down > 0) ? this.stuck + dt : 0; if (this.stuck > 2.6) this.recover(); this.tips(dt, I); }
    if (this.state === 'done') { this.over += dt; if (this.over > (cfg.mode === 'race' ? 2.2 : 1.9) && !this.told) { this.told = true; app.onFinish?.(this.result); } }
    if (this.world.goT > 0 && (this.world.goT -= dt) <= 0) this.world.setStart(0, false);
    for (const f of this.flags ?? []) if (f.t > 0 && (f.t -= dt) <= 0) f.m.color.set('#ffd400'); else if (f.t > 0) f.f.rotation.x = Math.sin(f.t * 22) * 0.35 * Math.max(0, f.t - 3);
    this.ghosts(dt); this.view(dt, this.acc / DT, H); this.crash?.frame(dt); this.fx.update(dt); this.hud.update(dt); this.world.update(dt, this.cam, me.view.group.position, H ?? 800); this.sounds(dt);
  }
  // First-run coaching.
  tips(dt, I) { if (!this.cfg.tips) return; const L = this.cfg.tips, k = this.tip; if (k >= L.length) return; this.tipT = (this.tipT ?? 0) + dt; if (this.tipT > 0.4 && !L[k].on) { L[k].on = 1; this.hud.say(L[k].t, 60); } if ((L[k].done(this, I) && this.tipT > 1.6) || this.tipT > (L[k].max ?? 14)) { this.tip++; this.tipT = 0; this.hud.say(L[this.tip] ? '' : 'Nice. Keep the chain alive.', L[this.tip] ? 0.01 : 2.5); if (!L[this.tip]) this.cfg.taught?.(); } }

  view(dt, k, H = 800) {
    const { me, others, world: w, app } = this; for (const e of [me, ...others]) {
      const c = e.car, q = e.q, g = e.view.group, soft = e.soft?.on, att = e.att, x = lerp(c.px, c.x, k), z = lerp(c.pz, c.z, k), psi = c.ppsi + wrapPi(c.psi - c.ppsi) * k, al = (x - q.x) * q.tx + (z - q.z) * q.tz, y = q.y + q.slope * al, cs = Math.sin(psi) * q.tx + Math.cos(psi) * q.tz, sn = Math.cos(psi) * q.tx - Math.sin(psi) * q.tz;
      const bumpy = c.off ? Math.sin(c.dist * 2.1) * 0.02 * clamp(c.speed / 12, 0, 1) : 0; e.gy = y; const lift = soft ? this.crash.place(e, k) : null; e.trail.air = soft ? e.soft.hub.map((w) => w.off || w.N < 50) : e.view.bent ? e.view.bent.map((w) => w.off) : null; if (soft) e.gy = g.position.y; else if (e.lies) { g.position.set(x, e.lies.y, z); g.quaternion.set(...e.lies.q); e.gy = g.position.y; } else { g.position.set(x, y + bumpy, z); g.rotation.set(-Math.atan(q.slope * cs), psi, Math.atan(q.slope * sn)); } const far = e !== me && Math.hypot(x - me.car.x, z - me.car.z) > 110;
      e.view.pose(dt, soft ? { steer: c.delta, wF: c.angF, wR: c.angR, lift } : { steer: c.delta, wF: c.angF, wR: c.angR, roll: c.roll + (att?.r ?? 0) + (c.off ? Math.sin(c.dist * 3.3) * 0.01 : 0), pitch: c.pitch + (att?.p ?? 0), heave: (c.heave ?? 0) + (att?.y ?? 0), lift: e.lift, car: c }); if (e.sh) e.sh.visible = !soft || ((e.tilt ?? 1) > 0.93 && (e.high ?? 0) < 0.35); const br = c.in.brake > 0.1 && !c.reverse ? 1 : 0; if (e.view.bike && e.sh) e.sh.position.x = Math.sin(c.lean) * 0.42; if (br !== e.brake) { e.brake = br; e.view.setLights(w.night, !!br); } e.glow?.set(H, w.night, br); if (e.tagS) { const D = Math.hypot(x - this.camP.x, z - this.camP.z); e.tagS.material.opacity = (1 - smooth(35, 70, D)) * smooth(6.5, 9.5, D); e.tagS.visible = e.tagS.material.opacity > 0.01; } if (dt) e.trail.update(dt, q, far); if (e === me && e.trail.bang) { e.trail.bang = false; app.snd.bang(0.7); }
    }
    if (this.beam) { const c = me.car, s = Math.sin(c.psi), t = Math.cos(c.psi), g = me.view.group.position, f = c.d.WB / 2 + 0.6; this.beam.position.set(g.x + s * f, g.y + 0.75, g.z + t * f); this.beam.target.position.set(g.x + s * 22, g.y - 0.1, g.z + t * 22); }
    this.camera(dt, H);
  }
  camera(dt, H) {
    const vr = this.app.vr; if (vr?.on) { vr.camera(this, dt); return; }
    const c = this.me.car, g = this.me.view.group.position, v = c.speed, cam = this.cam, L = this.app.input.look, mode = this.app.opt.cam % CAMS.length, done = this.state === 'done' || this.state === 'hold', port = cam.aspect < 1, B = this.bike, eye = B && mode === 2 && !done && !(c.down > 0); if (B && this.me.view.rider) this.me.view.rider.head = eye && this.swoop <= 0 ? 0 : 1;
    if (L.held) { this.orb = clamp(this.orb - L.x * 0.006, -3.4, 3.4); this.orbY = clamp(this.orbY + L.y * 0.004, -0.25, 1); this.orbT = 0.9; } else if ((this.orbT = (this.orbT ?? 0) - dt) < 0) { this.orb = damp(this.orb, 0, 5, dt); this.orbY = damp(this.orbY, 0, 5, dt); } L.x = L.y = 0; this.kick = damp(this.kick, 0, 7, dt);
    const wild = this.me.soft?.on && (this.me.tilt < 0.8 || Math.abs(c.r) > 2.6) ? 1 : 0; this.wild = damp(this.wild ?? 0, wild, wild ? 9 : 1.6, dt || 0.016); const course = v > 3 ? Math.atan2(c.wx, c.wz) : c.psi, want = this.wild > 0.02 ? (v > 4 ? course : this.camA) : c.psi + wrapPi(course - c.psi) * (this.drift ? 0.72 : 0.45) * smooth(3, 9, v) * (Math.abs(c.beta) > 1.7 ? 0 : 1); this.swoop = Math.max(0, this.swoop - dt / 2.4); const sw = this.swoop * this.swoop * (3 - 2 * this.swoop);
    if (done) { this.camA += dt * 0.35; this.camA = this.state === 'hold' ? want : this.camA; } else this.camA += wrapPi(want + sw * 2.5 - this.camA) * (dt ? 1 - Math.exp(-(sw > 0 ? 9 : lerp(4.6, 7.5, smooth(5, 30, v)) * (1 - 0.72 * this.wild)) * dt) : 1);
    const nos = c.nosOn ? 1 : 0; this.nk = damp(this.nk ?? 0, nos, 5, dt || 0.016); let dist, up, ahead, look, fov;
    if (mode === 1) [dist, up, ahead, look, fov] = B ? [6.4, 2.6, 4.6, 0.95, 58] : [8.6, 3.3, 5, 0.9, 58]; else if (mode === 3) [dist, up, ahead, look, fov] = B ? [8.5, 8.5, 3.6, 0, 52] : [11.5, 11.5, 4.5, 0, 52]; else [dist, up, ahead, look, fov] = B ? [4.35, 1.85, 4.2, 1.0, 60] : [5.9, 2.05, 4.2, 0.95, 60]; if (port) { dist *= 1.22; up *= 1.3; fov = Math.min(84, fov * 1.32); } if (done) { dist = (port ? 8 : 6.6) * (B ? 0.72 : 1); up = B ? 1.5 : 1.7; ahead = 0; look = B ? 0.8 : 0.6; }
    dist = lerp(dist, B ? 3.7 : 4.9, sw); up = lerp(up, 1.05, sw); ahead = lerp(ahead, 0, sw); fov += smooth(12, 75, v) * 15 + this.nk * 9; if (this.wild > 0.02) { dist += this.wild * 1.9; up += this.wild * 0.9; look = lerp(look, 0.45, this.wild); ahead *= 1 - this.wild; } dist += smooth(0, 60, v) * 0.7 - this.nk * 0.5; this.open = damp(this.open ?? 0, B && !done && mode !== 3 && !c.fly && (c.up > 0.2 || c.up < -0.15) ? 0.5 : 0, 2.2, dt || 0); const a = this.camA + this.orb + this.open, s = Math.sin(a), t = Math.cos(a), slope = this.me.q.slope * (s * this.me.q.tx + t * this.me.q.tz);
    // on a motorcycle the driver's view is the rider's: it leans half as far as the bike and keeps looking down the road
    if (eye && sw <= 0) { const v3 = this.me.view, E = this.ev ??= new THREE.Vector3(), tl = c.lean * 0.55, dir = c.psi + this.orb + clamp(c.lean, -0.8, 0.8) * 0.22; v3.group.updateWorldMatrix(true, true); if (v3.rider?.eye) v3.rider.group.localToWorld(E.copy(v3.rider.eye)); else E.set(0, 1.5, 0).add(g); cam.position.copy(E); this.camL.set(E.x + Math.sin(dir) * 20, E.y - 3.1 + slope * 20 + Math.max(0, c.up) * 5 + this.orbY * 6, E.z + Math.cos(dir) * 20); cam.up.set(Math.cos(dir) * Math.sin(tl), Math.cos(tl), -Math.sin(dir) * Math.sin(tl)); fov += 12; }
    else if (mode === 2 && !done && sw <= 0 && this.wild < 0.3 && !B) { const p = Math.sin(c.psi), r = Math.cos(c.psi), f = c.d.WB / 2 + 0.15, ny = this.ny ??= this.me.view.noseY; cam.position.set(g.x + p * f, g.y + ny - c.pitch * f, g.z + r * f); this.camL.set(g.x + p * 20 + Math.sin(want + this.orb) * 8, g.y + ny - 0.52 + slope * 20, g.z + r * 20 + Math.cos(want + this.orb) * 8); cam.up.set(0, 1, 0); fov += 8; }
    else { cam.up.set(0, 1, 0); this.cy = this.cy == null || !dt || Math.abs(this.cy - g.y) > 4 ? g.y : damp(this.cy, g.y, 14, dt); const y = this.cy + up * (1 + this.orbY * 1.6) - slope * dist * 0.72; this.camP.set(g.x - s * dist, Math.max(y, g.y + 0.6), g.z - t * dist); cam.position.copy(this.camP); this.camL.set(g.x + s * ahead, this.cy + look + slope * ahead, g.z + t * ahead); }
    if (this.app.opt.shake) { const sh = this.kick * 0.16 + smooth(45, 100, v) * 0.018 + (c.off ? smooth(4, 20, v) * 0.03 : 0) + this.nk * 0.015, n = performance.now() / 1000; cam.position.x += Math.sin(n * 71) * sh; cam.position.y += Math.sin(n * 83 + 2) * sh * 0.7; cam.position.z += Math.sin(n * 67 + 4) * sh; }
    this.tuck?.(cam.position, g, dt); this.camP.copy(cam.position); cam.lookAt(this.camL); if (!done && sw <= 0 && this.app.opt.shake) cam.rotateZ(eye ? 0 : B ? c.lean * (c.down > 0 ? 0 : 0.2) : clamp(c.beta * 0.045 + c.r * 0.012, -0.06, 0.06) * (1 - this.wild)); this.fov = dt ? damp(this.fov ?? fov, fov, 5, dt) : fov; if (Math.abs(cam.fov - this.fov) > 0.02) { cam.fov = this.fov; cam.updateProjectionMatrix(); } const ds = this.state === 'hold' || (this.state === 'done' && this.told) ? 1 : 0; if (Math.abs((this.sheet ?? 0) - ds) > 0.004) { this.sheet = damp(this.sheet ?? 0, ds, 5, dt); this.resize(); } cam.updateMatrixWorld();
  }
  // The picture sits a little high, so the car clears the dials and the thumbs.
  // With a results sheet open the car moves into the free part of the window.
  resize(a = this.cam.aspect) { const c = this.cam, d = this.sheet ?? 0; c.aspect = a; c.setViewOffset(1000 * a, 1000, a > 1 ? 225 * a * d : 0, a < 1 ? lerp(45, 270, d) : 58, 1000 * a, 1000); }

  sounds(dt) {
    const S = this.app.snd; if (!S.ctx) return; const { me, others } = this, c = me.car, P = me.setup.parts ?? {}; this.eng ??= S.engine(ENGINES[me.setup.swap ?? me.def.spec.engine], { loud: P.ecu ?? 0, turbo: P.turbo ?? 0, gears: P.gearbox ?? 0 }); if (!this.eng) return; this.eng.inside = !this.bike && (this.app.vr?.on ? this.app.vr.view < 2 : this.app.opt.cam % CAMS.length === 2); this.eng.set(c, 1);
    const near = others.map((o) => ({ o, d: Math.hypot(o.car.x - this.camP.x, o.car.z - this.camP.z) })).sort((a, b) => a.d - b.d), rx = Math.cos(this.camA), rz = -Math.sin(this.camA); let rv = null;
    this.rv ??= new Map(); near.forEach(({ o, d }, i) => { let e = this.rv.get(o); if (i < 2 && d < 70) { if (!e) { e = S.engine(ENGINES[o.setup.swap ?? o.def.spec.engine], { rival: true }); this.rv.set(o, e); } const pan = -((o.car.x - this.camP.x) * rx + (o.car.z - this.camP.z) * rz) / Math.max(4, d), cl = ((o.car.wx - c.wx) * (o.car.x - this.camP.x) + (o.car.wz - c.wz) * (o.car.z - this.camP.z)) / Math.max(3, d); e.set(o.car, 0.75 / (1 + d * d / 130), pan * 0.8, clamp(1 - cl / 340, 0.85, 1.15)); if (!rv) rv = { g: clamp((o.car.slipR - 2) / 7, 0, 1) / (1 + d * d / 200), pan }; } else if (e) { e.stop(); S.engines.delete(e); this.rv.delete(o); } });
    S.drive(c, dt, { snow: this.fx.snow, rub: c.rub, rv, bell: this.eng.inside && me.def.id === 'ae86' });
  }
  hush() { this.app.snd.quiet(); this.eng = null; this.rv?.clear(); }
  dispose() { this.gone = true; this.hush(); this.app.snd.quiet(true); this.crash?.dispose(); this.fx?.dispose(); for (const e of [this.me, ...this.others]) { if (!e) continue; e.tagS?.material.map.dispose(); e.tagS?.material.dispose(); e.view.dispose(); } this.ghost?.view.dispose(); this.marks?.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); this.world?.group.removeFromParent(); this.scene?.clear(); void TAU; void rad; }
}
