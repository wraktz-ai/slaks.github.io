// A drag race: burnout, staging, the light tree, the run down the strip and the braking area.
import { Session } from './session.js';
import { DragHud } from './draghud.js';
import { HEAT, Pilot, MARKS, fresh, launch, launchPoint, run, settle, shiftPoints, shiftUp } from './drag.js';
import { DT } from './physics.js';
import { clamp, damp, lerp, smooth } from './util.js';

const LANE = 3.6, BOX = -13.6; // lane centres either side of the middle line, and where the rear tyres stand for the burnout
export const SOLO = [1.09, 1.045, 1.015]; // bronze, silver and gold as shares of a perfect run

export class DragSession extends Session {
  constructor(app, cfg) { super(app, cfg); this.laps = 0; this.drift = false; this.dist = cfg.dist ?? 402.34; this.pro = !!cfg.pro; }
  lines() {}
  dials() { this.prepare(); return new DragHud(this); }
  // Works out the perfect run for this car, and how strong the other car has to be to meet its target time.
  prepare() {
    const { me, others, cfg, dist: D } = this; this.best = shiftPoints(me.car.d); this.lp = launchPoint(me.car.d); this.ideal = run(me.def, this.std, D).et; if (!others.length) cfg.times = SOLO.map((k) => Math.round(this.ideal * k * 1000) / 1000); this.wide = [1, 1.2, 1.45][Math.round(this.app.opt.assist * 2)] ?? 1;
    for (const o of others) { const s = o.skill ?? 0.5, slack = 1 - s; o.lq = -0.12 * slack; o.off = -0.07 * slack; const near = this.ideal * (cfg.edge ?? 1.02), want = cfg.par == null ? near : cfg.give ? clamp(near, cfg.par, cfg.par * cfg.give) : cfg.par, et = (pw) => run(o.def, o.setup, D, { pw, lq: o.lq, miss: () => o.off }).et; let a = 0.35, b = 3; for (let k = 0; k < 11; k++) { const m = Math.sqrt(a * b); if (et(m) > want) a = m; else b = m; } o.pw = Math.sqrt(a * b); }
  }

  reset() {
    const { me, others, track: T, world: w } = this, again = this.warm != null; this.T = 0; this.clock = 0; this.acc = 0; this.over = 0; this.cd = 9; this.state = 'count'; this.auto = null; this.told = false; this.result = null; this.kick = 0; this.orb = this.orbY = 0; this.fx.clear(); this.app.input.clear(); this.taps = 0; this.wait = null; this.tree = null; this.green = null; this.lamps = new Array(14).fill(false); this.perfect = 0; this.shot = again ? 'line' : 'box'; this.cutTo = true; this.slips = []; this.camA = 0; this.swoop = 0; this.nk = 0;
    const up = (e, lane) => { const c = e.car, L = e.L = { e, c, lane, z0: -e.def.WB / 2, ph: again ? 'line' : 'box', t: 0, idle: 0, spin: 0, heat: again ? Math.max(this.warm, 88) : HEAT.cold, rv: c.d.idle / c.d.red, at: {}, rt: null, et: null, v: 0, foul: false, burn: [0.35 + Math.random() * 0.5, 2.3 + Math.random() * 0.8] }; c.reset(lane, again ? L.z0 : BOX + e.def.WB / 2, 0); Object.assign(c.opt, { auto: false, tcs: true, abs: true, assist: 0 }); c.strip = fresh(); e.q = {}; T.locate(c.x, c.z, e.q, true); e.trail.w = [{}, {}, {}, {}]; e.prog = 0; e.done = 0; return L; };
    this.lanes = [up(me, LANE), ...others.map((o) => up(o, -LANE))];
    const ez = this.cfg.ease ?? 0; for (const o of others) { const s = Math.max(0.05, (o.skill ?? 0.5) - 0.06 * ez), r = () => Math.random() - 0.5; o.car.strip.pw = o.pw * (1 - 0.03 * ez); o.pilot = new Pilot(o.car, { lq: o.lq + r() * 0.05, miss: () => o.off + r() * 0.05 }); o.pilot.warm = 1; o.L.rt = null; o.wantRt = Math.max(0.02, lerp(0.42, 0.09, s) + r() * lerp(0.16, 0.05, s)); }
    w.setTree?.(this.lamps); w.setBoards?.(this.dist, []); if (this.hud) { this.hud.clear(); this.hint(); this.hud.update(0); }
  }
  // What to do next, for the first few runs.
  hint() {
    const { app, hud } = this, L = this.me.L, n = app.store.d.seen.drag ?? 0, touch = app.input.touch, gas = touch ? 'GAS' : 'the up arrow', tap = touch ? 'SHIFT' : 'E or Space', self = app.opt.autogas; if (!hud || !L) return; if (n >= 3) { hud.say('', 0.01); return; }
    const t = L.ph === 'box' ? `Hold ${gas} to warm the tyres. Let go in the green.` : L.ph === 'line' ? (this.tree ? `Tap ${tap} when the light goes green.` : self ? `The revs hold themselves. Tap ${tap} on green.` : `Hold ${gas} to bring the needle into the green, and keep it there.`) : L.ph === 'run' && L.c.gear === 0 ? `Tap ${tap} each time the needle reaches the green.` : ''; hud.say(t, t ? 30 : 0.01);
  }
  tap() { if (this.state === 'done') return; this.taps++; }
  recover() {}

  // ---------- one step of one lane ----------
  lane(L, me, tap) { this[L.ph](L, me, me && tap, DT); }
  luck() { return Math.random(); }
  tick() {
    this.clock += DT; const tap = this.taps > 0; if (tap) this.taps--; for (const L of this.lanes) { const { c } = L; c.px = c.x; c.pz = c.z; c.ppsi = c.psi; L.t += DT; this.lane(L, L.e === this.me, tap); this.place(c, L.e.q); c.off = false; c.hit = 0; L.e.prog = c.z - L.z0; }
    this.lights(DT); if (this.state === 'run') this.T += DT;
  }
  // Tyres spinning in the water box with the front brakes locked.
  box(L, me, tap, dt) {
    const { c } = L, d = c.d, I = this.inp, on = me ? (this.app.opt.autogas ? L.t > 0.6 && L.heat < 94 : I.gas > 0.5) : L.t > L.burn[0] && L.t < L.burn[1]; L.spin = clamp(L.spin + (on ? 3.4 : -2.8) * dt, 0, 1); if (on) { L.used = true; L.idle = 0; } else L.idle += dt; L.heat = Math.min(HEAT.max, L.heat + (L.spin * 30 - (L.heat > 40 ? 2 : 0)) * dt); if (!me && L.heat > 96) L.heat = 96;
    c.in.gas = on ? 1 : 0; c.in.brake = on ? 0.6 : 0.2; c.wr = 17 * L.spin; c.slipR = 14 * L.spin; if (d.awdF) c.slipF = 9 * L.spin; c.vx = 0.3 * L.spin; c.z += c.vx * dt; c.angR += c.wr / c.def.tyre.rR * dt; c.angF += (c.vx + (d.awdF ? c.wr : 0)) / c.def.tyre.rF * dt; c.rpm = damp(c.rpm, lerp(d.idle, d.red * (0.84 + Math.sin(L.t * 23) * 0.02), L.spin), 9, dt); c.boost = damp(c.boost, L.spin, 2, dt); c.pitch = damp(c.pitch, 0.012 * L.spin + Math.sin(L.t * 31) * 0.0016 * L.spin, 12, dt); c.roll = Math.sin(L.t * 17) * 0.004 * L.spin;
    if (tap || (L.used && L.idle > 0.4) || (!L.used && L.t > 9) || L.heat >= HEAT.max) { L.ph = 'roll'; L.t = 0; if (me) { this.warm = L.heat; this.shot = 'line'; this.cutTo = true; const h = L.heat; if (L.used) this.hud.pop(h < 60 ? 'COLD TYRES' : h < HEAT.lo ? 'WARM TYRES' : h <= HEAT.hi ? 'TYRES READY' : 'OVERHEATED', 0, h < 60 || h > HEAT.hi + 8 ? 'bad' : h >= HEAT.lo ? 'gold' : ''); this.hint(); } }
  }
  // Creeps up to the beams.
  roll(L, me, tap, dt) {
    const { c } = L, left = L.z0 - c.z, v = Math.min(6.6, Math.sqrt(Math.max(0, left - 0.02) * 5.2) + 0.12); c.in.gas = left > 6 ? 0.3 : 0; c.in.brake = left < 3.5 ? 0.4 : 0; c.vx = damp(c.vx, v, 5, dt); c.z += Math.min(left, c.vx * dt); c.wr = c.wf = c.vx; c.slipR = damp(c.slipR, 0, 6, dt); c.slipF = 0; c.angF += c.vx / c.def.tyre.rF * dt; c.angR += c.vx / c.def.tyre.rR * dt; c.rpm = damp(c.rpm, c.d.idle * 1.15 + c.vx * 130, 5, dt); c.boost = damp(c.boost, 0, 4, dt); c.pitch = damp(c.pitch, left < 2 ? 0.006 : -0.004, 5, dt); c.roll = damp(c.roll, 0, 6, dt); L.heat -= L.heat > 70 ? dt * 0.8 : 0;
    if (left < 0.012) { L.ph = 'line'; L.t = 0; c.vx = c.wr = c.wf = 0; L.rv = c.rpm / c.d.red; if (me) this.hint(); }
  }
  // Waiting on the beams with the clutch in.
  line(L, me, tap, dt) {
    const { c } = L, idle = c.d.idle / c.d.red, best = me ? this.lp : launchPoint(c.d); let gas; if (me && !this.app.opt.autogas) gas = this.inp.gas > 0.5; else gas = L.t > (me ? 0.1 : 0.5) && L.rv < best + (me ? 0 : L.e.lq) + Math.sin(this.clock * 2.3 + L.lane) * 0.02;
    const near = me && Math.abs(L.rv - best) < 0.04 * this.wide ? 1 - 0.42 * this.app.opt.assist : 1; L.rv += (gas ? (1.06 - L.rv) * 1.02 : (idle - L.rv) * 0.72) * near * dt; if (gas && L.rv > 0.985) L.rv = 0.955; c.rpm = L.rv * c.d.red * (1 + Math.sin(this.clock * 61) * 0.004); c.in.gas = gas ? 0.75 : 0; c.in.brake = 0.4; c.in.nos = 0; c.vx = 0; c.wr = c.wf = 0; c.slipR = 0; c.boost = damp(c.boost, gas ? 0.5 * smooth(0.4, 0.8, L.rv) : 0, 3, dt); c.pitch = damp(c.pitch, -0.004 * L.rv + Math.sin(this.clock * 44) * 0.0007, 8, dt); c.roll = damp(c.roll, Math.sin(this.clock * 38) * 0.0022 * L.rv, 14, dt);
    if (me ? tap && this.tree : this.green != null && this.clock - this.green >= L.e.wantRt) this.leave(L, me);
  }
  leave(L, me) {
    const { c } = L, early = this.green == null; L.rt = early ? null : this.clock - this.green; L.foul = early; L.t0 = this.clock; L.t = 0; L.ph = 'run'; c.in.brake = 0; c.in.gas = 1; c.pitch *= 0.5;
    if (!me) { L.e.pilot.leave(); return; } const e = L.rv - this.lp, how = launch(c, this.lp + Math.sign(e) * Math.max(0, Math.abs(e) - 0.035 * (this.wide - 1)), this.lp); L.how = how; const S = this.app.snd, buzz = (n) => this.app.opt.buzz && navigator.vibrate?.(n);
    if (early) { this.lamps[6] = true; this.hud.shout('RED LIGHT', 'foul'); S.ui('bad'); buzz([40, 40, 40]); this.finish(); return; } this.kick = 0.25; buzz(how === 'perfect' ? 45 : 25); this.hud.pop({ perfect: 'PERFECT LAUNCH', good: 'GOOD LAUNCH', spin: 'WHEELSPIN', bog: 'BOGGED DOWN' }[how], 0, { perfect: 'gold', good: 'good' }[how] ?? 'bad'); this.hud.react(L.rt); if (how === 'perfect') { this.perfect++; S.ui('good'); } this.hint();
  }
  run(L, me, tap, dt) {
    const { c } = L, z = c.z; if (me) {
      c.in.gas = 1; c.in.brake = 0; c.in.nos = this.inp.nos; settle(c, dt, L.heat / 95); const top = c.gear >= c.d.vg.length - 1; L.lim = c.shiftT <= 0 && !top && c.rpm > c.d.red * 0.965 ? (L.lim ?? 0) + dt : 0; if (tap || (this.app.opt.assist === 1 && L.lim > 0.4)) this.change(L, !tap);
    } else L.e.pilot.think(dt);
    c.in.steer = 0; const S = c.strip; c.step(dt); c.x = L.lane; c.vy = 0; c.r = 0; c.delta = 0; c.psi = Math.sin(this.clock * 8.3 + L.lane) * 0.0045 * Math.min(4, S.spin);
    for (const m of MARKS) if (m <= this.dist + 1 && z - L.z0 < m && c.z - L.z0 >= m) L.at[m] = this.clock - L.t0 - (c.z - L.z0 - m) / Math.max(1, c.vx);
    if (c.z - L.z0 >= this.dist) { L.et = L.at[MARKS.find((m) => Math.abs(m - this.dist) < 0.1)] ?? this.clock - L.t0; L.v = c.vx; L.end = L.t0 + L.et; L.ph = 'stop'; this.post(); if (me) this.finish(); }
  }
  // How far below the ideal revs a change still counts as perfect. The first gears fly by, so they get more room.
  slack(g) { return 0.022 * this.wide + ([0.034, 0.014][g] ?? 0); }
  change(L, auto) {
    const { c } = L, x = c.rpm / c.d.red, b = this.best[c.gear], k = this.slack(c.gear), how = shiftUp(c, b == null ? this.best : this.best.map((v) => (x >= v ? v : x >= v - k ? x : v - k + 0.022))); if (!how) return; const h = auto ? 'late' : how; if (auto) c.shiftT = c.d.shift * 1.25; if (h === 'perfect') { this.perfect++; if (this.app.opt.buzz) navigator.vibrate?.(18); } this.hud.pop({ perfect: 'PERFECT', good: 'GOOD', late: 'LATE', early: 'EARLY' }[h], 0, { perfect: 'gold', good: 'good' }[h] ?? 'bad'); if (c.gear === 1) this.hint();
  }
  // Past the finish: off the gas and onto the brakes.
  stop(L, me, tap, dt) { const { c } = L; c.in.gas = c.in.nos = 0; c.in.brake = c.vx > 3 ? 0.42 : 0; if (c.vx > 3) c.step(dt); else { c.vx = damp(c.vx, 0, 2, dt); c.z += c.vx * dt; c.wr = c.wf = c.vx; c.rpm = damp(c.rpm, c.d.idle, 4, dt); } c.x = L.lane; c.psi = 0; c.vy = c.r = 0; while (c.gear > 0 && c.vx < c.d.vg[c.gear - 1] * 0.6) c.gear--; }

  // ---------- the tree ----------
  lights() {
    const { lanes, lamps } = this, was = lamps.join(), S = this.app.snd; lanes.forEach((L, k) => { const at = k * 7, d = L.z0 - L.c.z; lamps[at] = d < 0.2 && d > -0.35; lamps[at + 1] = d < 0.02 && d > -0.3; });
    if (!this.tree) { if (lanes.every((L) => L.ph === 'line')) { this.wait ??= 0.9 + this.luck() * 0.9; if ((this.wait -= DT) <= 0) { this.tree = this.clock; this.hint(); } } }
    else if (this.green == null || this.clock - this.green < 4) { const t = this.clock - this.tree, full = this.pro ? 0.4 : 1.5; for (let k = 0; k < lanes.length; k++) for (let j = 0; j < 3; j++) lamps[k * 7 + 2 + j] = t < full && (this.pro || (t >= j * 0.5 && t < (j + 1) * 0.5)); const step = this.pro ? 0 : Math.floor(t / 0.5); if (t < full && step !== this.beat) { this.beat = step; S.ui('count'); } if (t >= full && this.green == null) { this.green = this.clock; this.beat = null; if (this.state !== 'done') this.state = 'run'; S.ui('go'); } for (let k = 0; k < lanes.length; k++) lamps[k * 7 + 5] = this.green != null && !lanes[k].foul; } else for (let k = 0; k < lanes.length; k++) lamps[k * 7 + 5] = false;
    if (lamps.join() !== was) this.world.setTree?.(lamps);
  }
  // Times on the big boards.
  post() { const mph = this.app.opt.unit === 'mph', f = this.lanes.filter((L) => L.et != null), first = Math.min(...f.map((L) => L.end)); this.world.setBoards?.(this.dist, this.lanes.map((L) => (L.et == null ? null : { et: L.et.toFixed(3), v: (L.v * (mph ? 2.23694 : 3.6)).toFixed(1), unit: mph ? 'MPH' : 'KM/H', win: this.lanes.length > 1 && L.end === first && !L.foul }))); }

  finish() {
    if (this.state === 'done') return; this.state = 'done'; this.over = 0; this.shot = 'end'; const { me, others } = this, L = me.L; this.ahead = others.length ? others[0].L.et == null : true; if (L.foul) return; this.hud.pops.replaceChildren(); this.hud.shout(!others.length ? L.et.toFixed(3) : this.ahead ? 'WINNER' : 'BEATEN', this.ahead ? 'win' : ''); this.app.snd.cheer(this.ahead ? 1 : 0.4); if (this.app.opt.buzz) navigator.vibrate?.(this.ahead ? [30, 50, 60] : 30);
  }
  // The picture sits higher than on the road, clear of the big dial.
  resize(a = this.cam.aspect) { const c = this.cam, d = this.sheet ?? 0; c.aspect = a; c.setViewOffset(1000 * a, 1000, a > 1 ? 225 * a * d : 0, a < 1 ? lerp(70, 270, d) : lerp(105, 40, d), 1000 * a, 1000); }
  // The time slip.
  slip() {
    const { me, others, cfg, dist } = this, L = me.L, o = others[0], O = o?.L; if (O && O.et == null) { const left = Math.max(0, dist - (O.c.z - O.z0)), est = (left / Math.max(12, O.c.vx * 1.08)) || 0; O.et = (O.t0 != null ? this.clock - O.t0 : 0) + est; O.v = O.c.vx * 1.02; O.end = this.clock + est; }
    const side = (x) => ({ rt: x.rt, et: x.foul ? null : x.et, v: x.v, at: { ...x.at }, foul: x.foul }), win = !L.foul && (!O || L.end < O.end), gap = O && !L.foul ? O.end - L.end : null; return { mode: 'drag', cfg, dist, me: side(L), ot: O ? { ...side(O), name: o.name, id: o.id } : null, win, gap, bike: !!me.def.bike, lengths: gap == null ? 0 : gap * (gap > 0 ? O.v : L.v) / (me.def.bike ? 2.2 : 4.5), perfect: this.perfect, shifts: Math.max(1, me.car.gear), how: L.how, ideal: this.ideal };
  }

  // ---------- each frame ----------
  frame(dt, H) {
    const { app, me, others } = this, I = app.input.read(dt); this.inp = { gas: I.gas, nos: I.nos }; this.acc = Math.min(this.acc + dt, DT * 11); while (this.acc >= DT) { this.tick(); this.acc -= DT; }
    if (this.state === 'done') { this.over += dt; const all = others.every((o) => o.L.et != null); if (!this.told && this.over > (me.L.foul ? 1.7 : 2.1) && (all || this.over > 4 || me.L.foul)) { this.told = true; if (!me.L.foul) app.store.d.seen.drag = (app.store.d.seen.drag ?? 0) + 1; app.onFinish?.((this.result = this.slip())); } }
    this.view(dt, this.acc / DT, H); this.fx.update(dt); this.hud.update(dt); this.world.update(dt, this.cam, me.view.group.position, H ?? 800); this.sounds(dt);
  }
  camera(dt) {
    if (this.app.vr?.on) { super.camera(dt); return; }
    const { me, cam } = this, L = me.L, c = me.car, g = me.view.group.position, look = this.app.input.look, port = cam.aspect < 1, v = c.vx, mode = this.app.opt.cam % 4, D = this.dist + L.z0; if (look.held) { this.orb = clamp(this.orb - look.x * 0.006, -3.4, 3.4); this.orbY = clamp(this.orbY + look.y * 0.004, -0.2, 1); this.orbT = 0.9; } else if ((this.orbT = (this.orbT ?? 0) - dt) < 0) { this.orb = damp(this.orb, 0, 5, dt); this.orbY = damp(this.orbY, 0, 5, dt); } look.x = look.y = 0; this.kick = damp(this.kick, 0, 5, dt); this.nk = damp(this.nk, c.nosOn ? 1 : 0, 5, dt || 0.016);
    let p, l, fov, rate; const x = L.lane, s = Math.sign(x);
    if (this.shot === 'box') { const a = port ? 0.74 : 0.62, d = port ? 10.2 : 6.4, b = Math.sin(this.clock * 0.35) * 0.1; p = [x - s * Math.sin(a + b) * d, 0.95, g.z + Math.cos(a + b) * d]; l = [x + s * 0.1, port ? 1.15 : 0.75, g.z + (port ? -0.5 : -0.4)]; fov = port ? 60 : 44; rate = 6; }
    else if (this.shot === 'line') { p = [x * 0.14, port ? 2.8 : 1.7, g.z - (port ? 14.2 : 7.5)]; l = [x * 0.1, port ? 1.4 : 1, g.z + 8]; fov = port ? 70 : 58; rate = 2.6; if (mode === 1) { p[1] += 0.8; p[2] -= 1.6; } }
    else if (this.shot === 'end') { p = port ? [0, 2.6, D - 34] : [0, 1.7, D - 8]; l = [0, port ? 3 : 3.5, D + 34]; fov = port ? 60 : 48; rate = 5; }
    if (this.shot === 'line' && L.ph === 'run') { const f = smooth(8, 85, v); p = mode === 1 ? [x * 0.55, 3.1, g.z - 9.4 - f] : mode === 3 ? [x * 0.1, 7.6, g.z - 10] : [x * (port ? 0.45 : 0.16), port ? 2.4 : 1.66, g.z - (port ? 9.8 : 7) - f * 0.7 + this.nk * 0.4]; l = [x * (port ? 0.4 : 0.12), mode === 3 ? 0 : 0.95, g.z + (mode === 3 ? 6 : 9)]; fov = (port ? 72 : 58) + f * 17 + this.nk * 8; rate = 14; if (mode === 2) { const ny = this.ny ??= me.view.noseY ?? 1.02; const f = c.d.WB / 2 + 0.15; p = [x, ny + 0.02 - c.pitch * f, g.z + f]; l = [x * 0.9, ny - 0.32, g.z + 24]; fov += 9; rate = 60; } }
    if (this.orb || this.orbY > 0.001) { const ox = p[0] - g.x, oz = p[2] - g.z, C = Math.cos(this.orb), S = Math.sin(this.orb); p[0] = g.x + ox * C + oz * S; p[2] = g.z - ox * S + oz * C; p[1] += Math.max(0, this.orbY) * 3; const k = Math.min(1, Math.abs(this.orb)); l = [lerp(l[0], g.x, k), lerp(l[1], 0.7, k), lerp(l[2], g.z, k)]; }
    const cut = this.cutTo || !dt; this.cutTo = false; this.off ??= [0, 0, 0]; const rel = this.shot === 'end' ? 0 : g.z, q = (i, w) => { const now = i === 2 ? w - rel : w; if (cut) return now; return damp(this.cp[i], now, rate, dt); }, q2 = (i, w) => { const now = i === 2 ? w - rel : w; if (cut) return now; return damp(this.cl[i], now, rate, dt); };
    if (!cut && this.rel !== rel && (this.rel === 0 || rel === 0)) { this.cp[2] += this.rel - rel; this.cl[2] += this.rel - rel; } this.rel = rel; this.cp = [q(0, p[0]), q(1, p[1]), q(2, p[2])]; this.cl = [q2(0, l[0]), q2(1, l[1]), q2(2, l[2])]; cam.position.set(this.cp[0], this.cp[1], this.cp[2] + rel); this.camL.set(this.cl[0], this.cl[1], this.cl[2] + rel);
    if (this.app.opt.shake) { const sh = this.kick * 0.1 + smooth(45, 100, v) * 0.016 * (L.ph === 'run') + this.nk * 0.014 + L.spin * (L.ph === 'box') * 0.012, n = performance.now() / 1000; cam.position.x += Math.sin(n * 71) * sh; cam.position.y += Math.sin(n * 83 + 2) * sh * 0.7; }
    this.camP.copy(cam.position); cam.up.set(0, 1, 0); cam.lookAt(this.camL); this.fov = cut || this.fov == null ? fov : damp(this.fov, fov, 4, dt); if (Math.abs(cam.fov - this.fov) > 0.02) { cam.fov = this.fov; cam.updateProjectionMatrix(); } const ds = this.told ? 1 : 0; if (Math.abs((this.sheet ?? 0) - ds) > 0.004) { this.sheet = damp(this.sheet ?? 0, ds, 5, dt); this.resize(); } cam.updateMatrixWorld();
  }
}
