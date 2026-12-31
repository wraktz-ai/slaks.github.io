// The police: patrol cars among the traffic, and the chase once one of them has seen enough.
import * as THREE from '../vendor/three.module.min.js';
import { CAR } from './cars.js';
import { rivalSetup } from './career.js';
import { rating, G } from './physics.js';
import { SCALE } from './carmesh.js';
import { find, points } from './route.js';
import { store } from './store.js';
import { clamp, lapTime, money, smooth, wrapPi } from './util.js';

const UNIT = 'r34', SEE = 62, NAMES = ['07', '12', '23'];
// White over black, as patrol cars are here, and about as quick as the car they have to catch.
function dress(i, goal) {
  const s = rivalSetup(CAR[UNIT], clamp(goal, 420, 900), 40 + i, { design: 'panda', colors: ['#eef0ef', '#0f1013', '#ffffff', '#ffd400'], finish: 'gloss', rim: ['stock', '#c9ccd1'], front: 'stock', sides: 'stock', rear: 'stock', hood: 'stock', wide: 'stock', wing: 'none' }), T = (t, o) => ({ k: 'text', t, f: 'race', c: '#14151a', r: 0, ...o });
  s.kit.roof = 'paint'; s.stance = { height: 0.01, camber: 1, offset: 0.004 }; s.smoke = '#ffffff'; s.glow = null; s.tint = 0.35; s.livery.plate = `KB ${NAMES[i]}`; s.livery.decals = [T('POLICE', { p: 'side', on: 3, x: 0.5, y: 0.52, s: 0.27 }), T('POLICE', { p: 'top', x: 0.16, y: 0, s: 0.34, r: -Math.PI / 2, c: '#14151a' }), T('POLICE', { p: 'rear', x: 0.02, y: 0.62, s: 0.13 }), T(NAMES[i], { p: 'top', x: 0.62, y: 0, s: 0.5, r: Math.PI / 2 })]; return s;
}
// Red lamps on the roof, at its highest point.
function lightbar(e) {
  const P = e.view.d.geo.paint.attributes.position; let y = 0, z = 0, n = 0; for (let i = 0; i < P.count; i++) if (Math.abs(P.getX(i) * SCALE) < 0.3) y = Math.max(y, P.getY(i) * SCALE); for (let i = 0; i < P.count; i++) if (Math.abs(P.getX(i) * SCALE) < 0.3 && P.getY(i) * SCALE > y - 0.015) { z += P.getZ(i) * SCALE; n++; } z /= n || 1;
  const g = new THREE.Group(), add = (w, h, d, x, y1, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y1, 0); g.add(b); return b; }, lens = () => new THREE.MeshStandardMaterial({ color: '#8c0c10', roughness: 0.2, emissive: '#ff1c10', emissiveIntensity: 0 }), A = lens(), B = lens(); add(1.02, 0.035, 0.2, 0, 0.03, new THREE.MeshStandardMaterial({ color: '#15161a', roughness: 0.5 })); add(0.42, 0.1, 0.17, 0.29, 0.1, A); add(0.42, 0.1, 0.17, -0.29, 0.1, B); add(0.15, 0.085, 0.15, 0, 0.09, new THREE.MeshStandardMaterial({ color: '#c4c8cc', roughness: 0.3, metalness: 0.8 })); g.position.set(0, y - 0.005, z); e.view.body.add(g); return { A, B, y: y + 0.1, z };
}
const blink = (t, k) => { const p = (t * 1.7 + k * 0.5) % 1; return p < 0.13 || (p > 0.2 && p < 0.33) ? 1 : 0; };

export class Police {
  constructor(s) { this.s = s; this.units = []; this.on = false; this.mode = 'calm'; this.why = ''; this.rage = this.T = this.lost = this.grab = this.sus = this.hold = this.clock = this.wait = 0; this.rest = 7; this.heat = 0; }
  get hot() { return this.mode === 'chase'; }
  get held() { return this.hold > 0; }
  async set(on) { on = !!on; if (on === this.on) return; this.on = on; if (!on) { this.off(); return; } try { await (this.loading ??= this.load()); } catch (e) { console.warn('no police', e); this.loading = null; } }
  async load() {
    const { s } = this, goal = rating(s.me.def, s.me.setup); for (let i = 0; i < (s.app.q.small ? 2 : 3); i++) { const e = await s.addCar({ id: UNIT, name: '', cop: true, setup: dress(i, goal) }); if (s.gone) { s.scrap(e); return; } const u = { e, i, mode: 'off', f: null, line: null, k: 0, t: 0, plan: 0, still: 0, rev: 0, far: 0, sees: false, bar: lightbar(e), pull: e.car.d.torque, pow: 1 }; e.car.d.torque = (x) => u.pull(x) * u.pow; e.unit = u; e.ai = { think: (dt) => this.think(u, dt), struck: (h) => this.struck(u, h) }; this.units.push(u); if (!i && e.soft && s.app.loading) { s.models = [e]; await s.learn(); if (s.gone) { s.scrap(e); return; } } this.park(u); s.others.push(e); }
    const d = s.others.at(-1).def; this.t = { id: 'cop', L: d.L, W: d.W, H: d.H, WB: d.WB, FO: d.FO, r: 0.33, kg: 1500 };
  }
  // Out of the world until it is needed.
  park(u) { if (u.f) { const f = u.f; u.f = null; f.cop = null; this.s.traffic?.drop(f); } u.mode = 'off'; u.e.away = true; u.e.rail = false; this.s.crash?.mend(u.e); u.e.down = 0; u.e.car.reset(9000 + u.i * 30, 9000, 0, 0); u.e.view.group.visible = false; this.s.app.snd.siren?.(u, false); }
  off() { for (const u of this.units) this.park(u); this.mode = 'calm'; this.T = this.lost = this.grab = this.sus = this.hold = 0; this.rest = 16; this.s.hud?.cop?.(null); }
  // One of them has crashed for good. It is left where it is until nobody is looking.
  out(e) { const u = e.unit; if (u.mode === 'wreck') return; if (u.f) this.wake(u); u.mode = 'wreck'; u.line = null; u.sees = false; }
  show(u) { u.e.away = false; u.e.view.group.visible = true; u.line = null; u.plan = u.t = u.still = u.rev = u.far = 0; u.sees = false; u.e.trail.w = [{}, {}, {}, {}]; }

  // ---------- on patrol ----------
  patrol() {
    const { s } = this, T = s.traffic, u = this.units.find((u) => u.mode === 'off'); if (!u || !T) return; for (let i = 0; i < 6; i++) { const f = T.spawn(false, this.t); if (!f) continue; f.cop = u; f.glow = [0, 0, 0]; f.mood = 0.95; u.f = f; this.show(u); u.mode = 'patrol'; u.e.rail = true; s.put(u.e, f.x, f.z, f.psi, f.y, f.v); return; }
  }
  // Drives along as part of the traffic: lanes.js decides where, this only turns the wheels.
  ride(u, dt) { const c = u.e.car, f = u.f; c.px = c.x; c.pz = c.z; c.ppsi = c.psi; if (!f) { this.park(u); return; } Object.assign(c, { x: f.x, z: f.z, psi: f.psi, vx: f.v, vy: 0, r: 0, wf: f.v, wr: f.v, delta: f.steer, beta: 0, slipF: 0, slipR: 0, reverse: false }); c.angF += f.v * dt / 0.33; c.angR += f.v * dt / 0.33; c.dist += f.v * dt; c.rpm = 1100 + (f.v * 190) % 2300; Object.assign(c.in, { steer: 0, gas: 0.2, brake: f.brake ? 0.5 : 0, hand: 0, nos: 0 }); }
  // Nothing but air between two places?
  clear(ax, ay, az, bx, by, bz) { const M = this.s.map, n = Math.max(3, Math.min(16, Math.ceil(Math.hypot(bx - ax, bz - az) / 7))); for (let k = 1; k < n; k++) { const u = k / n, X = ax + (bx - ax) * u, Y = ay + (by - ay) * u + 1, Z = az + (bz - az) * u, L = M.hB.at(X, Z); if (L) for (const b of L) { const p = Math.sin(b.r), q = Math.cos(b.r), a = X - b.x, o = Z - b.z; if (Y < b.y + b.h && Math.abs(a * q - o * p) < b.w / 2 && Math.abs(a * p + o * q) < b.d / 2) return false; } } return true; }
  sees(u, r) { const { s } = this, p = s.me.car, c = u.e.car, d = Math.hypot(p.x - c.x, p.z - c.z); return d < r && Math.abs(s.me.land.y - u.e.land.y) < 5 && this.clear(c.x, u.e.land.y, c.z, p.x, s.me.land.y, p.z); }
  watch(dt) {
    const { s } = this, c = s.me.car, R = s.road?.e.R.v ?? 52, over = c.speed * 3.6 > R * 1.3 + 14, slide = Math.abs(c.beta) > 0.5 && c.speed > 9 && c.vx > 0; let bad = null; for (const u of this.units) { if (u.mode !== 'patrol' || !(over || slide)) continue; const o = u.e.car, d = Math.hypot(c.x - o.x, c.z - o.z), f = ((c.x - o.x) * Math.sin(o.psi) + (c.z - o.z) * Math.cos(o.psi)) / Math.max(1, d); if ((f > -0.25 || d < 24) && this.sees(u, SEE)) bad = u; }
    this.sus = bad ? this.sus + dt * 1.5 : Math.max(0, this.sus - dt * 0.4); if (this.sus > 1) this.start(bad, over ? 'Speeding' : 'Dangerous driving');
  }
  // Something happened in the traffic. Did anyone see it?
  saw(kind, o, h) { if (!this.on) return; if (this.hot) { if (kind === 'crash') this.anger(h * 0.5); return; } if (kind !== 'crash' || h < 3 || this.rest > 0) return; const u = this.units.find((u) => u.mode === 'patrol' && this.sees(u, 85)); if (u) this.start(u, 'Hit and run'); }
  struck(u, h) { if (this.held || h < 0.5) return; if (u.mode === 'patrol') this.start(u, 'Ramming a police car'); else if (this.hot && u.mode === 'chase') this.anger(h * 0.4); }
  // Every hit brings the next car sooner.
  anger(n) { if (this.clock - (this.hitT ?? -9) < 1) return; this.hitT = this.clock; this.rage += Math.min(6, n); }

  // ---------- the chase ----------
  start(u, why) {
    const { s } = this; if (this.hot || !u || s.jobs?.race) return; this.mode = 'chase'; this.why = why; this.rage = this.T = this.lost = this.grab = this.sus = 0; this.heat = 1; this.wake(u); for (const o of this.units) if (o.mode === 'patrol') this.wake(o); s.hud.say(`${why}. Get away, or pull over`, 3.2); s.app.snd.ui('bad');
  }
  wake(u) { if (u.f) { const f = u.f; u.f = null; f.cop = null; this.s.traffic.drop(f); } u.e.rail = false; u.mode = 'chase'; u.plan = 0; u.t = Math.random() * 0.2; }
  // Another car joins in, from a street the player cannot see.
  join(u) {
    const { s } = this, M = s.map, p = s.me.car, T = s.traffic, up = s.me.land.y; for (let i = 0; i < 24; i++) {
      const a = p.speed > 6 ? Math.atan2(p.wx, p.wz) + (Math.random() + Math.random() - 1) * 1.3 : Math.random() * 6.283, r = 105 + Math.random() * 120, q = M.near(p.x + Math.sin(a) * r, p.z + Math.cos(a) * r, null, 45, {}, (e) => e.kind === 'ramp' || e.kind === 'strip'); if (!q || Math.abs(q.y - up) > 9 || Math.hypot(q.x - p.x, q.z - p.z) < 85 || T?.seen(q.x, q.y, q.z)) continue;
      const d = (p.x - q.x) * q.tx + (p.z - q.z) * q.tz >= 0 ? 1 : -1, w = M.spot(q.x, q.z, Math.atan2(d * q.tx, d * q.tz), q.y, 20); if (!w) continue; T?.clear(w.x, w.z, 9); if (s.others.some((o) => !o.away && Math.hypot(o.car.x - w.x, o.car.z - w.z) < 9)) continue; this.show(u); s.put(u.e, w.x, w.z, w.psi, w.y, 15); u.mode = 'chase'; return true; } return false;
  }
  // The quickest way by road, and how fast each bend of it can be taken.
  route(u, x, z, y, top = 90) {
    const M = this.s.map, c = u.e.car, a = M.near(c.x, c.z, u.e.land.y, 70, {}), b = M.near(x, z, y, 90, {}); u.line = null; if (!a || !b) return; const d = Math.sin(c.psi) * a.tx + Math.cos(c.psi) * a.tz >= 0 ? 1 : -1, L = find(M, { e: a.e, fi: a.fi }, { e: b.e, fi: b.fi }, c.speed > 5 ? d : 0); if (!L) return; const n = (e, f) => clamp(Math.round(f), 0, e.n - 1), P = points(L, n(a.e, a.fi), n(b.e, b.fi)); if (P.length < 3) return;
    const m = P.length, v = new Float32Array(m).fill(top), mu = c.d.muF * G * 0.74; for (let i = 2; i < m - 2; i++) { const p = P[i - 2], q = P[i], r = P[i + 2], l = Math.hypot(r[0] - p[0], r[1] - p[1]) || 1, t = Math.abs(wrapPi(Math.atan2(r[0] - q[0], r[1] - q[1]) - Math.atan2(q[0] - p[0], q[1] - p[1]))) / l * 2; v[i] = Math.min(top, Math.sqrt(mu / Math.max(t, 1e-4))); } for (let i = m - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * mu * 0.8 * Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]))); u.line = P; u.v = v; u.k = 0;
  }
  follow(u) {
    const c = u.e.car, P = u.line, v = c.speed; let k = u.k, b = 1e9; for (let i = u.k; i < Math.min(P.length, u.k + 24); i++) { const d = (P[i][0] - c.x) ** 2 + (P[i][1] - c.z) ** 2; if (d < b) { b = d; k = i; } } u.k = k; if (k > P.length - 3 || b > 40 * 40) { u.line = null; return null; }
    const L = 6 + v * 0.44; let j = k, l = 0; while (j < P.length - 2 && l < L) { l += Math.hypot(P[j + 1][0] - P[j][0], P[j + 1][1] - P[j][1]); j++; } const p = P[j], q = P[j + 1], w = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, off = Math.min(2.3, p[3] * 0.36), i = Math.min(P.length - 1, k + 1); return [p[0] + (q[1] - p[1]) / w * off, p[1] - (q[0] - p[0]) / w * off, u.v[i]];
  }
  think(u, dt) {
    if (u.mode === 'patrol') { this.ride(u, dt); return; } if (u.mode === 'wreck') { Object.assign(u.e.car.in, { steer: 0, gas: 0, brake: u.e.car.speed > 0.5 ? 1 : 0, hand: 1, nos: 0 }); return; } const { s } = this, me = s.me, p = me.car, c = u.e.car, d = Math.hypot(p.x - c.x, p.z - c.z), v = c.speed, pv = p.speed, away = u.mode === 'leave' || this.held;
    if ((u.t -= dt) <= 0) { u.t = 0.24 + Math.random() * 0.08; u.sees = this.sees(u, 135); u.close = !away && u.sees && d < 46 && Math.abs(me.land.y - u.e.land.y) < 3; u.plan -= 0.28; if (away) { if (u.mode === 'leave' && !u.line) { const N = s.map.nodes, n = N[Math.floor(Math.random() * N.length)]; this.route(u, n.x, n.z, n.y, 13); } } else if (!u.close && (u.plan <= 0 || !u.line)) { u.plan = 1.2; this.route(u, p.x, p.z, me.land.y); } }
    // about as strong as the car in front, a little more when left behind
    const even = clamp(p.d.hp / p.d.kg / (c.d.hp / c.d.kg), 0.55, 1.7); u.pow = even * (away ? 0.7 : d > 90 ? 1.25 : 0.94 + 0.05 * this.heat); let A = null;
    if (this.held) A = [c.x + Math.sin(c.psi) * 9, c.z + Math.cos(c.psi) * 9, 0];
    else if (u.close) { // one pushes from behind, one goes past to block, one comes alongside
      const f = [Math.sin(p.psi), Math.cos(p.psi)], t = clamp(d / (v + 9), 0, 1.1), run = pv > 6, F = run ? [0, 6, 0.6][u.i % 3] : 0, S = run ? [0, 0.9, -2][u.i % 3] : [0, 3.4, -3.4][u.i % 3], x = p.x + p.wx * t + f[0] * F + f[1] * S, z = p.z + p.wz * t + f[1] * F - f[0] * S, ahead = (p.x - c.x) * f[0] + (p.z - c.z) * f[1] < -F; A = [x, z, run ? (ahead ? pv * 0.82 : pv + 3 + d * 0.38) : Math.sqrt(Math.max(0, 9 * (d - 6.4)))];
    } else A = u.line ? this.follow(u) : null; if (!A) A = away ? [c.x + Math.sin(c.psi) * 12, c.z + Math.cos(c.psi) * 12, 6] : [p.x, p.z, Math.min(15, 4 + d * 0.3)];
    // round whoever is in the way
    let [x, z, vt] = A; const s1 = Math.sin(c.psi), c1 = Math.cos(c.psi); let near = 99; if (v > 3) for (const o of s.traffic?.flow.cars ?? []) { const dx = o.x - c.x, dz = o.z - c.z, f = dx * s1 + dz * c1; if (f < 1 || f > 8 + v * 0.85 || f > near) continue; const l = dx * c1 - dz * s1; if (Math.abs(l) > 2.1 || Math.abs(o.y - u.e.land.y) > 3) continue; near = f; const g = (l > 0 ? -1 : 1) * (2.7 - Math.abs(l)); u.dodge = g; } u.dodge = near < 99 ? u.dodge : (u.dodge ?? 0) * (1 - 2.2 * dt); if (Math.abs(u.dodge) > 0.05) { x += c1 * u.dodge; z -= s1 * u.dodge; if (near < 9) vt = Math.min(vt, 9 + near); }
    const tx = x - c.x, tz = z - c.z, D = Math.max(2, Math.hypot(tx, tz)), course = v > 2.5 ? Math.atan2(c.wx, c.wz) : c.psi, err = wrapPi(Math.atan2(tx, tz) - course), ay = clamp(2 * Math.sin(clamp(err, -1.4, 1.4)) / D * v * v, -30, 30), q = clamp(ay / (c.d.muF * G * (c.surf ?? 1)), -1, 1); let st = Math.sign(q) * (1 - Math.sqrt(1 - Math.abs(q))) * 0.98 + err * 0.35 * (1 - smooth(6, 16, v)) * 3, dv = vt - v, gas = dv > -0.4 ? clamp(0.35 + dv * 0.7, 0, 1) : 0, brake = dv < -1 ? clamp(-dv * 0.26, 0, 1) : 0; if (Math.abs(err) > 0.5 && v > 9) { gas = Math.min(gas, 0.3); if (Math.abs(err) > 0.8 && v > 15) brake = Math.max(brake, 0.45); }
    if (vt < 0.5 && v < 1.5) { gas = 0; brake = 0; st = 0; Object.assign(c.in, { steer: 0, gas: 0, brake: 0, hand: 1, nos: 0 }); return; }
    // stuck against something: back off, or start again where nobody is looking
    u.still = v < 1.3 && vt > 3 ? u.still + dt : Math.max(0, u.still - dt * 2); if (u.rev > 0) { u.rev -= dt; Object.assign(c.in, { steer: -Math.sign(err) * 0.8, gas: 0, brake: 1, hand: 0, nos: 0 }); return; } if (u.still > 1.5) { u.still = 0; if (!s.traffic?.seen(c.x, u.e.land.y, c.z) && !away) { if (!this.join(u)) u.rev = 1.2; } else u.rev = 1.2; }
    Object.assign(c.in, { steer: clamp(st, -1, 1), gas, brake, hand: 0, nos: 0 });
  }
  // Traffic makes room for a siren.
  part(u) { const c = u.e.car, s = Math.sin(c.psi), k = Math.cos(c.psi); for (const o of this.s.traffic?.flow.cars ?? []) { if (o.loose || !o.w || o.cop) continue; const dx = o.x - c.x, dz = o.z - c.z, f = dx * s + dz * k; if (f < 0 || f > 55 || Math.abs(dx * k - dz * s) > 9) continue; o.dodge = Math.max(0, o.w.e.hw - o.w.lanes[o.l] - o.t.W / 2 - 0.1); o.dodgeT = 2.5; } }

  update(dt) {
    const { s } = this; this.clock += dt; if (!this.on || !this.t || s.jobs?.race) return; const p = s.me.car, act = this.units.filter((u) => u.mode === 'chase'), far = (u) => Math.hypot(u.e.car.x - p.x, u.e.car.z - p.z);
    if (this.hold > 0) { this.hold -= dt; if (this.bill && this.hold < 1.7) { s.hud.say(this.bill, 2.6); this.bill = ''; } if (this.hold <= 0) { for (const u of act) { u.mode = 'leave'; u.line = null; if (far(u) < 9) u.rev = 1.6; } this.mode = 'calm'; s.hud.cop(null); } return; }
    if ((this.wait -= dt) < 0) { this.wait = 0.5; for (const u of this.units) { if (u.mode === 'patrol' && (!u.f || far(u) > 430)) this.park(u); if (u.mode === 'wreck' && (far(u) > 220 || (far(u) > 60 && !s.traffic?.seen(u.e.car.x, u.e.land.y, u.e.car.z)))) this.park(u); if (u.mode === 'leave' && (far(u) > 150 || (far(u) > 40 && !s.traffic?.seen(u.e.car.x, u.e.land.y, u.e.car.z)))) this.park(u); if (u.mode === 'chase') this.part(u); } if (this.rest > 0) this.rest -= 0.5; else if (!this.hot && this.units.filter((u) => u.mode === 'patrol').length < (s.set.cars === 3 && this.units.length > 2 ? 2 : 1)) this.patrol(); }
    if (!this.hot) { if (this.rest <= 0) this.watch(dt); return; }
    this.T += dt; const seen = act.some((u) => u.sees), d = Math.min(...act.map(far), 1e4), want = Math.min(this.units.length, this.T + this.rage > 55 ? 3 : this.T + this.rage > 20 ? 2 : 1); this.heat = Math.max(this.heat, want); for (const u of act) { u.far = far(u) > 330 && !u.sees ? u.far + dt : 0; if (u.far > 5 && !(this.heat > 1 && this.join(u))) this.park(u); } if (act.length < want && this.lost < 3 && (this.call = (this.call ?? 0) - dt) < 0) { this.call = 1.5; const u = this.units.find((u) => u.mode === 'off' || u.mode === 'leave'); if (u && this.join(u)) s.hud.say('More police', 1.6); }
    const lim = 8 + 2.5 * this.heat; this.lost = seen ? Math.max(0, this.lost - dt * 5) : d < 40 ? this.lost : this.lost + dt; const stop = p.speed < 2.4 && act.some((u) => far(u) < 11.5 && Math.abs(u.e.land.y - s.me.land.y) < 3); this.grab = stop ? this.grab + dt : Math.max(0, this.grab - dt * 1.6);
    if (this.lost > lim) { const m = this.T, n = Math.round((120 * this.heat + Math.min(180, m) * 6) / 50) * 50; this.end(48); for (const u of act) { u.mode = 'leave'; u.line = null; } s.pay(n, 'Lost the police'); s.app.snd.ui('win'); return; } if (this.grab > 2.5) { this.busted(); return; }
    const losing = this.lost > 1.2; s.hud.cop({ heat: this.heat, t: this.grab > 0.4 ? 'Pulling over' : losing ? 'Losing them' : d < 25 ? 'Right behind you' : 'Police chase', v: lapTime(this.T).replace(/\..*$/, ''), k: this.grab > 0.4 ? this.grab / 2.5 : losing ? this.lost / lim : 0, bad: this.grab > 0.4 });
  }
  end(rest) { this.mode = 'calm'; this.T = this.lost = this.grab = this.sus = 0; this.rest = rest; this.s.hud.cop(null); }
  busted() { const { s } = this, f = Math.min(Math.max(0, store.cash), Math.round((100 * this.heat + Math.min(120, this.T) * 2) / 10) * 10); store.spend(f); s.score.drop(); this.end(36); this.hold = 3; s.hud.shout('Busted', 'bad'); this.bill = f ? `Fine: ${money(f)}` : 'Off with a warning'; s.app.snd.ui('lose'); }

  // ---------- light and sound ----------
  draw(F) {
    const t = this.clock, P = this.s.camP; for (const u of this.units) { const run = u.mode === 'chase'; if (!run) { if (u.lit) { u.lit = 0; u.bar.A.emissiveIntensity = u.bar.B.emissiveIntensity = 0; } continue; } u.lit = 1; const g = u.e.view.group, p = g.position, a = blink(t + u.i * 0.21, 0), b = blink(t + u.i * 0.21, 1), s = Math.sin(g.rotation.y), k = Math.cos(g.rotation.y); u.bar.A.emissiveIntensity = a * 5; u.bar.B.emissiveIntensity = b * 5; const dx = P.x - p.x, dz = P.z - p.z, l = Math.hypot(dx, dz) || 1;
      for (const [on, o] of [[a, 0.29], [b, -0.29]]) if (on) F.dot(p.x + k * o + s * u.bar.z + dx / l * 0.15, p.y + u.bar.y + 0.05, p.z - s * o + k * u.bar.z + dz / l * 0.15, 2.4, 0.22, 0.14, 2.6, dx / l, dz / l); if (a || b) F.pool(p.x + k * (a ? 1.6 : -1.6), p.y + 0.05, p.z - s * (a ? 1.6 : -1.6), 6.5, 1.15, 0.07, 0.04); }
  }
  sounds() {
    const S = this.s.app.snd, P = this.s.camP, me = this.s.me.car, rx = Math.cos(this.s.camA), rz = -Math.sin(this.s.camA), L = this.units.map((u) => [u, u.mode === 'chase' ? Math.hypot(u.e.car.x - P.x, u.e.car.z - P.z) : 1e9]).sort((a, b) => a[1] - b[1]); L.forEach(([u, d], i) => { const on = i < 2 && d < 260; if (!on) { S.siren(u, false); return; } const c = u.e.car, dx = c.x - P.x, dz = c.z - P.z, v = ((c.wx - me.wx) * dx + (c.wz - me.wz) * dz) / Math.max(4, d); S.siren(u, true, (i ? 0.6 : 1) / (1 + d * d / 1500), clamp(-(dx * rx + dz * rz) / Math.max(6, d), -0.8, 0.8), clamp(1 - v / 340, 0.85, 1.17), u.i); });
  }
  hush() { for (const u of this.units) this.s.app.snd.siren(u, false); }
  dispose() { this.hush(); }
}
