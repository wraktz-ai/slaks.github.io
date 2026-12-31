// Races against another player. Everybody drives and is timed on their own phone; the other car is drawn where its driver
// says it is, carried forward by the time the message took. The cars cannot touch each other.
import { Session } from './session.js';
import { DragSession } from './dragrace.js';
import { MARKS } from './drag.js';
import { Racer } from './ai.js';
import { HZ, Net } from './net.js';
import { how } from './wire.js';
import { FLAG, GEAR, numbers, poseOf, readPose, ride, tip, tumble } from './ride.js';
import { DT } from './physics.js';
import { clamp, damp, wrapPi } from './util.js';

const R = Math.round, PH = ['box', 'roll', 'line', 'run', 'stop'], LATE = 0.45, SILENT = 12000;

// What both kinds of race have in common: saying we are ready, sending our own car, and noticing that the other one has gone.
const Online = (Base) => class extends Base {
  constructor(app, cfg) { super(app, cfg); this.online = true; this.D = cfg.duel; this.net = app.net; this.D.feed = (f, now) => this.feed(f, now); this.D.wear = (t) => { if (this.foe) this.crash?.dress(this.foe, t); }; }
  get foe() { return this.others[0]; }
  // The other one's real time came in after the result was shown.
  fresh() { const u = this.app.ui; if (u.cur?.name === 'results') u.refresh(); }
  get gone1() { return this.D.left || this.net.duel !== this.D || performance.now() - this.heard > SILENT; }
  frame(dt, H) {
    const now = performance.now(), gap = now - (this.fr ?? now); this.fr = now; if (gap > 2500) { this.heard = Math.max(this.heard ?? 0, now); if (gap > SILENT * 0.7) this.slept = now; }
    if (!this.ready) { this.ready = true; this.heard = now + 38000; this.net.tell({ rd: 1 }); } if (this.D.their?.rd && !this.both) { this.both = true; this.heard = Math.max(now, Math.min(this.heard, now + 8000)); }
    if (this.gone1 && !this.D.their?.f && this.state !== 'done') { if (this.bye == null) { const late = now - (this.slept ?? -1e9) < 5000; this.won = this.both && !late; this.bye = 0; this.hud.shout(this.won ? 'YOU WIN' : 'NO RACE', this.won ? 'win' : 'sm'); this.hud.say(late ? 'You were away for too long' : this.both ? `${this.foe.name} has gone` : `${this.foe.name} did not make it`, 9); } if ((this.bye += dt) > 2.4) { this.app.walkover(this.won); return; } }
    super.frame(dt, H); if (now - (this.sentAt ?? 0) >= 1000 / HZ[how()] - 4) { this.sentAt = now; this.net.send(this.packet()); } this.net.wear(this); this.settle();
  }
};

export class RaceDuel extends Online(Session) {
  // Side by side. Both players see the same car on the same side.
  grid(k) { return { i: -R(12 / this.track.step), lat: (k === 1) === (this.D.by === 'me') ? -2.3 : 2.3 }; }
  reset() { super.reset(); this.foe.ai = { boost: 1 }; this.goAt = null; this.far = null; this.err = [0, 0, 0]; this.mine = null; this.sure = this.exact = false; }
  // The race clock in thousandths, negative before the start.
  get now() { return this.goAt == null ? -this.cd * 1000 : this.T * 1000; }
  go() { super.go(); this.goAt = performance.now(); }
  tick() { const all = this.others; this.others = []; super.tick(); this.others = all; }
  onLap(e) { if (e !== this.foe) super.onLap(e); }
  view(dt, k, H) { this.show(dt, k); super.view(dt, k, H); }
  frame(dt, H) {
    if (!this.both) { this.cd = 3.6 + dt; if (!this.wt) { this.wt = 1; this.hud.say(`Waiting for ${this.foe.name}`, 99); } } else if (this.wt === 1) { this.wt = 2; this.hud.say('', 0.01); }
    // time does not stand still while a phone is busy with something else
    if (this.state === 'run') { const lost = (performance.now() - this.goAt) / 1000 - this.T; if (lost > 0.25) { this.T += lost; this.lapT += lost; } } super.frame(dt, H);
  }

  // ---------- the other car ----------
  // The first number is never 0: that is how the lot tells a race from driving about.
  packet() { const f = this.net.state(this); if (this.me.def.bike) f.length = 12; f[0] = poseOf(this.me.car) || 1; f[1] = R(this.now); f.splice(12, 0, this.me.lap); return f; }
  feed(f, now) {
    if (!numbers(f, 13, 18)) return; const F0 = this.far, t = f[1]; if (F0 && t <= F0.t) return; this.heard = now; const F = { t, x: clamp(f[2] / 100, -5000, 5000), z: clamp(f[3] / 100, -5000, 5000), psi: f[4] / 1000, vx: clamp(f[5] / 100, -60, 130), vy: clamp(f[6] / 100, -60, 60), r: clamp(f[7] / 1000, -9, 9), d: clamp(f[8] / 100, -1.2, 1.2), rpm: clamp(f[9] * 20, 0, 12000), slip: clamp(f[10] / 10, 0, 40), f: f[11], lap: clamp(R(f[12]), -2, 99), lie: Net.lie(f, 13), ax: 0, ...readPose(f[0]) };
    if (F0 && t - F0.t > 20 && t - F0.t < 400) F.ax = clamp((F.vx - F0.vx) / (t - F0.t) * 1000, -14, 12); this.far = F; if (!F0) return; const at = this.now, a = this.guess(F0, at), b = this.guess(F, at), e = this.err, d = [a[0] + e[0] - b[0], a[1] + e[1] - b[1], wrapPi(a[2] + e[2] - b[2])]; this.err = Math.hypot(d[0], d[1]) < 9 ? d : [0, 0, 0];
  }
  // Where it is at this moment of the race, going on (or back a little) from its last message.
  guess(F, at) { const s = clamp((at - F.t) / 1000, -0.3, LATE), a = F.psi + F.r * s / 2, v = F.vx + F.ax * s / 2, S = Math.sin(a), C = Math.cos(a); return [F.x + (S * v + C * F.vy) * s, F.z + (C * v - S * F.vy) * s, F.psi + F.r * s, F.vx + F.ax * s]; }
  show(dt, u) {
    const o = this.foe, c = o.car, F = this.far, T = this.track; if (!F) return; const k = Math.exp(-7 * dt), e = this.err = this.err.map((v) => v * k), [x, z, psi, vx] = this.guess(F, this.now + (u - 1) * DT * 1000); ride(c, x + e[0], z + e[1], psi + e[2], { ...F, vx }, dt); tumble(o, F.lie); T.locate(c.x, c.z, o.q); c.off = Math.abs(o.q.lat) > o.q.hw + 0.9 && T.def.off < 0.9; this.track1(o); if (o.q.s > T.len * 0.3 && o.q.s < T.len * 0.7) { o.lap = F.lap; o.prog = o.lap * T.len + o.q.s; }
  }

  // ---------- who won ----------
  finish() { if (this.state === 'done') return; this.state = 'done'; this.mine = R(this.T * 1000); this.over = 0; this.auto = new Racer(this.me.car, this.track, { skill: 0.7 }); this.hud.shout('FINISH'); this.app.snd.ui('go'); this.net.tell({ f: { t: this.mine } }); }
  // Certain as soon as the other one has finished, can no longer be quicker, or has gone.
  settle() {
    const o = this.foe, f = this.D.their?.f, T = this.track; if (f && !o.done) { o.done = f.t / 1000; if (this.state === 'run') this.hud.say(`${o.name} is over the line`, 3); } if (this.state !== 'done' || (this.told && (this.exact || !f))) return; this.exact = !!f;
    if (!this.sure) { if (!f && !this.gone1 && !(this.far?.t > this.mine + 60)) { this.over = 0; return; } this.sure = true; this.win = !f || this.mine < f.t || (this.mine === f.t && this.D.by === 'me'); this.over = 0; this.hud.shout(this.win ? 'WINNER' : 'BEATEN', this.win ? 'win' : ''); this.app.snd.cheer(this.win ? 1 : 0.4); }
    const mine = this.mine / 1000, his = o.done || mine + Math.max(0.1, (this.laps * T.len - o.prog) / Math.max(12, this.laps * T.len / mine)), table = [{ name: this.app.opt.name || 'YOU', id: this.me.id, t: mine, me: 1 }, { name: o.name, id: o.id, t: his }]; if (!this.win) table.reverse(); if (this.told) { this.result.table = table; this.fresh(); return; } this.result = { mode: 'race', cfg: this.cfg, time: mine, laps: this.lapsDone, best: this.bestLap, table, place: this.win ? 1 : 2, win: this.win };
  }
}

export class DragDuel extends Online(DragSession) {
  // Both cars run with the power they really have.
  prepare() { const all = this.others; this.others = []; super.prepare(); this.others = all; delete this.cfg.times; for (const o of all) { o.lq = o.off = 0; o.pw = 1; } }
  luck() { return ((this.D.o.sd % 233280) * 9301 + 49297) % 233280 / 233280; }
  reset() { super.reset(); this.far = null; this.ez = 0; this.sure = this.win = this.exact = false; }
  // Thousandths since the green light, or -1.
  get now() { return this.green == null ? -1 : R((this.clock - this.green) * 1000); }
  lane(L, me, tap) { if (!me) { this.shadow(L); return; } super.lane(L, me, tap); if (L.ph === 'line' && this.green != null && this.clock - this.green > 9) this.leave(L, true); }

  // ---------- the other lane ----------
  packet() { const L = this.me.L, c = L.c; return [poseOf(c) || 1, this.now, PH.indexOf(L.ph), R((c.z - L.z0) * 100), R(c.vx * 100), R(c.rpm / 20), (c.in.gas > 0.2 ? FLAG.gas : 0) | (c.in.brake > 0.1 ? FLAG.brake : 0) | (c.nosOn ? FLAG.nos : 0) | (c.gear << GEAR), R(L.spin * 100), R(L.heat), R(c.slipR * 10)]; }
  feed(f, now) {
    if (!numbers(f, 10, 10)) return; const F0 = this.far, t = f[1], F = { t, ph: clamp(R(f[2]), 0, 4), z: clamp(f[3] / 100, -40, 2400), v: clamp(f[4] / 100, 0, 200), rpm: clamp(f[5] * 20, 0, 12000), f: f[6] | 0, spin: clamp(f[7] / 100, 0, 1), heat: clamp(f[8], 0, 130), slip: clamp(f[9] / 10, 0, 40), a: 0, ...readPose(f[0]) }; if (F0 && (F.ph < F0.ph || (t >= 0 && t <= F0.t))) return; this.heard = now;
    if (F0 && F.ph > 2 && F0.ph > 2 && t - F0.t > 20 && t - F0.t < 400) F.a = clamp((F.v - F0.v) / (t - F0.t) * 1000, -12, 26); this.far = F; if (!F0) return; const d = this.guess(F0)[0] + this.ez - this.guess(F)[0]; this.ez = Math.abs(d) < 14 ? d : 0;
  }
  guess(F) { const s = F.ph > 2 ? clamp((this.now - F.t) / 1000, -0.3, LATE) : 0, z = F.z + F.v * s + F.a * s * s / 2; return [s < 0 ? Math.max(Math.min(0, F.z), z) : z, Math.max(0, F.v + F.a * s)]; }
  shadow(L) {
    const F = this.far, { c } = L, W = c.def.tyre; if (!F) { c.rpm = c.d.idle; c.wr = c.wf = c.slipR = 0; return; } const [z, v] = this.guess(F), run = F.ph > 2; this.ez *= 1 - 7 * DT; L.ph = !this.tree && run ? 'line' : PH[F.ph]; L.spin = F.spin; L.heat = F.heat; c.z = run ? Math.max(c.z, L.z0 + z + this.ez) : damp(c.z, L.z0 + z, 9, DT); c.x = L.lane; c.vx = v; c.gear = clamp(F.f >> GEAR, 0, c.d.vg.length - 1); c.rpm = damp(c.rpm, F.rpm, 16, DT);
    c.in.gas = F.f & FLAG.gas ? 1 : 0; c.in.brake = F.f & FLAG.brake; c.nosOn = !!(F.f & FLAG.nos); c.wf = v; c.slipR = F.ph ? F.slip : 14 * F.spin; c.wr = F.ph ? v + F.slip : 17 * F.spin; c.slipF = 0; c.angF += v / W.rF * DT; c.angR += c.wr / W.rR * DT; c.dist += v * DT; c.boost = damp(c.boost, c.in.gas * 0.7, 3, DT); c.pitch = damp(c.pitch, clamp(-F.a * 0.0018, -0.035, 0.03), 6, DT); c.psi = c.r = 0; if (c.d.bike) tip(c, F, F.a, DT);
  }

  // ---------- who won ----------
  finish() {
    if (this.state === 'done') return; const L = this.me.L, k = (v) => R((v ?? 0) * 1000); this.state = 'done'; this.over = 0; this.shot = 'end'; this.mine = k(L.rt) + k(L.et); this.net.tell({ f: { rt: k(L.rt), et: k(L.et), v: k(L.v), foul: L.foul ? 1 : 0, at: MARKS.map((m) => k(L.at[m])) } }); if (L.foul) return; this.hud.pops.replaceChildren(); this.hud.shout(L.et.toFixed(3));
  }
  settle() {
    const f = this.D.their?.f, L = this.me.L, O = this.foe.L; if (f && !this.exact) { this.exact = true; if (f.foul) { O.foul = true; this.lamps[13] = true; this.world.setTree?.(this.lamps); if (this.state !== 'done') this.hud.say(`${this.foe.name} left too early`, 3); } else { O.rt = f.rt / 1000; O.et = f.et / 1000; O.v = f.v / 1000; MARKS.forEach((m, i) => { if (f.at[i]) O.at[m] = f.at[i] / 1000; }); O.end = (this.green ?? this.clock) + O.rt + O.et; this.post(); } }
    if (f && this.told && !this.result.exact) { Object.assign(this.result, this.slip(), { n: this.result.n, exact: true }); this.fresh(); } if (this.state !== 'done' || this.sure) return; const his = f && !f.foul ? f.rt + f.et : null; if (!L.foul && !f && !this.gone1 && !(this.far?.t > this.mine + 60)) { this.over = Math.min(this.over, 1); return; }
    this.sure = true; this.win = !L.foul && (his == null || this.mine < his || (this.mine === his && this.D.by === 'me')); if (L.foul) return; this.over = Math.min(this.over, 0.6); this.hud.shout(this.win ? 'WINNER' : 'BEATEN', this.win ? 'win' : ''); this.app.snd.cheer(this.win ? 1 : 0.4); if (this.app.opt.buzz) navigator.vibrate?.(this.win ? [30, 50, 60] : 30);
  }
  slip() { const r = super.slip(); r.win = this.win; r.exact = !!this.exact; if (this.foe.L.foul || r.me.foul) r.gap = null; return r; }
}
