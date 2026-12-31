// Who drives where in the open world: lanes, the turns at every junction, and drivers who keep their distance, stop at red lights and give way.
// Numbers only, so it can be tested by itself. Traffic keeps left: a lane lies to the left of the middle, seen in the direction of travel.
import { signal } from './citymap.js';
import { clamp, wrapPi } from './util.js';

const SIDE = 2.5, SLOW = 2.1, MIN = 3.1; // cornering and braking of ordinary drivers, slowest speed through a tight turn

export class Lanes {
  constructor(map) {
    this.map = map; this.turns = new Map(); this.hits = new Map(); let W = [];
    for (const e of map.edges) for (const d of e.R.one ? [1] : e.R.lanes.length ? [1, -1] : []) W.push({ e, d, R: e.R, lanes: e.R.lanes, len: e.len, a: d > 0 ? e.a : e.b, b: d > 0 ? e.b : e.a, out: [] });
    const head = (w, end) => { const e = w.e, i = (w.d > 0) === end ? e.n - 1 : 0; return Math.atan2(w.d * e.TX[i], w.d * e.TZ[i]); };
    for (const w of W) for (const u of W) if (u.a === w.b && u.e !== w.e) { const g = wrapPi(head(u, false) - head(w, true)), fast = w.R.deck || u.R.deck; if (Math.abs(g) < (fast && !(w.R.one && !u.R.deck) && !(u.R.one && !w.R.deck) ? 1.2 : 2.7)) w.out.push({ to: u, g }); }
    for (let n = -1; n !== W.length;) { n = W.length; W = W.filter((w) => w.out.length); for (const w of W) w.out = w.out.filter((o) => W.includes(o.to)); W = W.filter((w) => w.out.length); } // no way out: nobody goes there
    this.ways = W; W.forEach((w, k) => { w.k = k; w.V = this.pace(w); w.ax = w.b.arms.find((a) => a.e === w.e && a.end === (w.d > 0 ? 1 : 0)).ax; }); this.by = new Map(); for (const w of W) { const l = this.by.get(w.e) ?? []; l.push(w); this.by.set(w.e, l); }
  }
  // How fast people go at every point: the limit, slower round bends, and braking early enough for them.
  pace(w) { const { e, d, R } = w, n = e.n, V = new Float32Array(n), top = R.v / 3.6; for (let k = 0; k < n; k++) V[k] = Math.min(top, Math.max(MIN + 1, Math.sqrt(SIDE / Math.max(1e-4, Math.abs(e.K[d > 0 ? k : n - 1 - k]))))); for (let k = n - 2; k >= 0; k--) V[k] = Math.min(V[k], Math.sqrt(V[k + 1] ** 2 + 2 * 1.5 * e.step)); return V; }
  limit(w, s) { const f = clamp(s / w.e.step, 0, w.e.n - 1.001), i = Math.floor(f); return w.V[i] + (w.V[i + 1] - w.V[i]) * (f - i); }
  // Place on a way: s metres along it, `lat` metres left of the middle.
  at(w, s, lat, o) { const e = w.e, f = clamp(w.d > 0 ? s / e.step : e.n - 1 - s / e.step, 0, e.n - 1), q = this.map.fill(this._q ??= {}, e, f), d = w.d; o.x = q.x + q.tz * d * lat; o.z = q.z - q.tx * d * lat; o.y = q.y; o.dx = q.tx * d; o.dz = q.tz * d; o.sl = q.slope * d; return o; }
  // The ways on from a lane: left from the outer lane, right from the inner one, straight on from any.
  moves(w, l) {
    const n = w.lanes.length - 1; const R = w.out.filter(({ to, g }) => { if (!n) return true; if (to.R.one && w.R.deck) return l === n; return g > 0.6 ? l === n : g < -0.6 ? l === 0 : true; }).map(({ to, g }) => { const m = to.lanes.length - 1; return { to, g, l: g > 0.6 || w.R.one ? m : g < -0.6 ? 0 : n === m ? l : n ? Math.min(l, m) : m }; }); return R.length ? R : w.out.map(({ to, g }) => ({ to, g, l: to.lanes.length - 1 }));
  }
  // The path across a junction, in even steps of about a metre: { X, Z, n, step, len, v }.
  turn(w, l, u, m) {
    const key = ((w.k * 4 + l) * 1024 + u.k) * 4 + m; let T = this.turns.get(key); if (T) return T; const A = this.at(w, w.len, w.lanes[l], {}), B = this.at(u, 0, u.lanes[m], {}), g = wrapPi(Math.atan2(B.dx, B.dz) - Math.atan2(A.dx, A.dz)), ex = B.x - A.x, ez = B.z - A.z, D = Math.hypot(ex, ez), cr = A.dx * B.dz - A.dz * B.dx; let ha = D * 0.42, hb = ha;
    if (Math.abs(cr) > 0.08) { const a = (ex * B.dz - ez * B.dx) / cr, b = (A.dx * ez - A.dz * ex) / -cr; if (a > 0.5 && b > 0.5 && a < D * 1.6 && b < D * 1.6) { const k = 4 / 3 * Math.tan(Math.abs(g) / 4) / Math.tan(Math.abs(g) / 2); ha = a * k; hb = b * k; } }
    const P = []; for (let i = 0; i <= 48; i++) { const t = i / 48, q = 1 - t, a = q * q * q, b = 3 * q * q * t, c = 3 * q * t * t, d = t * t * t; P.push([a * A.x + b * (A.x + A.dx * ha) + c * (B.x - B.dx * hb) + d * B.x, a * A.z + b * (A.z + A.dz * ha) + c * (B.z - B.dz * hb) + d * B.z]); }
    const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const len = cum[48], n = Math.max(3, Math.round(len) + 1), step = len / (n - 1), X = new Float32Array(n), Z = new Float32Array(n); let j = 0; for (let i = 0; i < n; i++) { const s = i * step; while (j < 47 && cum[j + 1] < s) j++; const f = clamp((s - cum[j]) / (cum[j + 1] - cum[j] || 1), 0, 1); X[i] = P[j][0] + (P[j + 1][0] - P[j][0]) * f; Z[i] = P[j][1] + (P[j + 1][1] - P[j][1]) * f; }
    let k = 0; for (let i = 2; i < n - 2; i++) k = Math.max(k, Math.abs(wrapPi(Math.atan2(X[i + 2] - X[i], Z[i + 2] - Z[i]) - Math.atan2(X[i] - X[i - 2], Z[i] - Z[i - 2]))) / (2 * step)); T = { id: this.turns.size, key, w, l, u, m, g, N: w.b, X, Z, n, step, len, v: clamp(Math.sqrt(SIDE / Math.max(k, 1e-4)), MIN, Math.min(w.R.v, u.R.v) / 3.6) }; this.turns.set(key, T); return T;
  }
  on(T, s, o) { const f = clamp(s / T.step, 0, T.n - 1.001), i = Math.floor(f), t = f - i, x = T.X[i + 1] - T.X[i], z = T.Z[i + 1] - T.Z[i], l = Math.hypot(x, z) || 1; o.x = T.X[i] + x * t; o.z = T.Z[i] + z * t; o.y = T.N.y; o.dx = x / l; o.dz = z / l; o.sl = 0; return o; }
  // Do two turns get in each other's way? { a: where that begins on A, b: where B is past it }, or null.
  clash(A, B) {
    if (A === B || (A.w === B.w && A.l === B.l)) return null; const key = A.id * 8192 + B.id; let c = this.hits.get(key); if (c !== undefined) return c; let a = 1e9, b = -1; for (let i = 0; i < A.n; i++) for (let j = 0; j < B.n; j++) if ((A.X[i] - B.X[j]) ** 2 + (A.Z[i] - B.Z[j]) ** 2 < 2.3 * 2.3) { a = Math.min(a, i * A.step); b = Math.max(b, j * B.step); } c = b < 0 ? null : { a, b }; this.hits.set(key, c); return c;
  }
}

const P = Array.from({ length: 48 }, () => ({ x: 0, z: 0, dx: 0, dz: 1, s: 0 })), O = {};
// Everyone on the road. A driver is { t: { L, W, WB, FO }, w: way, l: lane, s, T: turn being driven, u: metres into it, to: next turn, v, off: metres beside the lane, ... }.
export class Flow {
  constructor(lanes, rnd = Math.random) { this.L = lanes; this.rnd = rnd; this.cars = []; this.k = 0; this.id = 0; }
  add(t, w, l, s, v = null) {
    const c = { id: ++this.id, t, w, l, s, T: null, u: 0, v: 0, a: 0, off: 0, dodge: 0, dodgeT: 0, mood: 0.88 + this.rnd() * 0.24, wait: 0, held: 0, sure: 0, since: 0, steer: 0, brake: 0, spin: this.rnd() * 6, sig: 0, x: 0, y: 0, z: 0, psi: 0, sl: 0, fx: 0, fz: 0 }; this.pick(c); c.v = v ?? this.L.limit(w, s) * 0.9; this.set(c); this.cars.push(c); return c;
  }
  // Puts someone down exactly on their lane.
  set(c) { const p = this.spot(c, 0, O), g = Math.atan2(p.dx, p.dz), b = c.t.WB / 2; c.fx = p.x; c.fz = p.z; c.y = p.y; c.sl = p.sl; c.psi = g; c.x = p.x - p.dx * b; c.z = p.z - p.dz * b; }
  drop(c) { const i = this.cars.indexOf(c); if (i >= 0) this.cars.splice(i, 1); }
  // Chooses where to go at the next junction. Main roads are more popular; nobody likes sharp turns.
  pick(c) { const M = this.L.moves(c.w, c.l); let sum = 0; const S = M.map(({ to, g }) => (sum += (1 + to.R.main) * (Math.abs(g) < 0.5 ? 1.5 : Math.abs(g) > 1.9 ? 0.4 : 1) * (to.R.one ? 2.2 : 1))), r = this.rnd() * sum, i = Math.max(0, S.findIndex((v) => v >= r)), m = M[i]; c.to = this.L.turn(c.w, c.l, m.to, m.l); }
  // The point d metres ahead of the front axle on the path someone will take.
  spot(c, d, o) {
    const L = this.L; if (c.T) { const r = c.u + d - c.T.len; if (r < 0) L.on(c.T, c.u + d, o); else L.at(c.T.u, r, c.T.u.lanes[c.T.m], o); } else { const r = c.s + d - c.w.len; if (r < 0) L.at(c.w, c.s + d, c.w.lanes[c.l], o); else if (r < c.to.len) L.on(c.to, r, o); else L.at(c.to.u, r - c.to.len, c.to.u.lanes[c.to.m], o); }
    const k = c.off; if (k) { o.x += o.dz * k; o.z -= o.dx * k; } return o;
  }

  // things: everything else on the road, { x, z, y, psi, L, W, wx, wz, me }. t: clock of the traffic lights.
  step(dt, things, t) {
    this.k++; for (const c of this.cars) { if (c.loose) continue; if ((c.id + this.k) % 9 === 0) this.think(c, dt * 9, things, t); this.move(c, dt); }
  }
  move(c, dt) {
    const v0 = c.v; c.v = Math.max(0, c.v + c.a * dt); if (c.v < 0.05 && c.a <= 0) c.v = 0; const ds = (v0 + c.v) / 2 * dt; if (c.dodgeT > 0) c.dodgeT -= dt; else c.dodge = 0; const go = clamp(c.dodge - c.off, -1, 1) * Math.min(1.5, 0.3 + c.v * 0.12) * dt; if (Math.abs(c.dodge - c.off) > 0.004) c.off += Math.abs(go) > Math.abs(c.dodge - c.off) ? c.dodge - c.off : go;
    if (c.T) { c.u += ds; if (c.u >= c.T.len) { const T = c.T; c.s = c.u - T.len; c.w = T.u; c.l = T.m; c.T = null; c.u = 0; c.sig = 0; this.pick(c); } } else { c.s += ds; if (c.s >= c.w.len) { c.T = c.to; c.u = c.s - c.w.len; c.wait = c.held = c.sure = 0; } }
    // the front axle follows the path and pulls the rest along
    const p = this.spot(c, 0, O), b = c.t.WB, rx = c.x - (c.fx - c.x), rz = c.z - (c.fz - c.z), ex = p.x - rx, ez = p.z - rz, l = Math.hypot(ex, ez) || 1, nx = rx + ex * (1 - b / l), nz = rz + ez * (1 - b / l), g = Math.atan2(p.x - nx, p.z - nz); c.steer += (clamp(wrapPi(Math.atan2(p.dx, p.dz) - g), -0.7, 0.7) - c.steer) * Math.min(1, dt * 12);
    c.fx = p.x; c.fz = p.z; c.x = (p.x + nx) / 2; c.z = (p.z + nz) / 2; c.psi = g; c.y += (p.y - p.sl * b / 2 - c.y) * Math.min(1, dt * (Math.abs(p.y - c.y) > 2 ? 200 : 14)); c.sl += (p.sl - c.sl) * Math.min(1, dt * 8); c.spin += ds / c.t.r; c.brake = c.a < -0.7 || (c.v < 0.3 && c.held) ? 1 : 0;
  }
  think(c, dt, things, t) {
    const L = this.L, { v, t: k } = c, W = c.w, end = c.T ? c.T.len - c.u : W.len - c.s, next = c.T ? null : c.to; let v0 = (c.T ? c.T.v : L.limit(W, c.s)) * c.mood; if (c.hurry > 0) { c.hurry -= dt; v0 *= 1.3; }
    if (next) v0 = Math.min(v0, Math.sqrt((next.v * c.mood) ** 2 + 2 * SLOW * 0.8 * Math.max(0, end))); else if (c.T) v0 = Math.min(v0, Math.sqrt((L.limit(c.T.u, 0) * c.mood) ** 2 + 2 * SLOW * end));
    const A = 1.9 / (1 + k.kg / 6000), D = k.FO + 7 + v * 2.5 + v * v / 9, n = Math.min(P.length, Math.ceil(D / 2.2) + 1), h = D / (n - 1); for (let i = 0; i < n; i++) { const p = P[i]; this.spot(c, i * h, p); p.s = i * h; }
    let gap = 1e9, vo = 0, who = null; const seen = (o, ol, ow, wx, wz) => {
      const dx = o.x - c.x, dz = o.z - c.z, r = D + ol; if (dx * dx + dz * dz > r * r || Math.abs(o.y - c.y) > 3) return; const f = Math.max(0, ol / 2 - ow / 2), sx = Math.sin(o.psi), sz = Math.cos(o.psi), R = (ow + k.W) / 2 + 0.22, R2 = R * R;
      for (let i = 0; i < n; i++) { const p = P[i]; if (p.s - k.FO - 1 > gap) return; const a = p.x - o.x, b = p.z - o.z, q = clamp(a * sx + b * sz, -f, f), ex = a - sx * q, ez = b - sz * q; if (ex * ex + ez * ez < R2) { const g = p.s - k.FO - (i ? h * 0.4 : 0); if (g < gap) { gap = g; vo = wx * p.dx + wz * p.dz; who = o; } return; } }
    };
    for (const o of this.cars) if (o !== c && !(c.stuck > 3 && o.who === c && c.id < o.id)) { const s = Math.sin(o.psi), q = Math.cos(o.psi); if (o.loose) seen(o, o.t.L, o.t.W, o.body.wx, o.body.wz); else seen(o, o.t.L, o.t.W, s * o.v, q * o.v); } for (const o of things) seen(o, o.L, o.W, o.wx, o.wz);
    let a = A * (1 - (v / Math.max(0.5, v0)) ** (v > v0 ? 2 : 4)); if (v > v0) a = Math.max(-3.2, a * 1.6); const idm = (g, u) => { const s = 2 + Math.max(0, v * 1.15 + v * (v - u) / (2 * Math.sqrt(A * 2.4))); return A * (1 - (v / Math.max(0.5, v0)) ** 4 - (s / Math.max(0.3, g)) ** 2); }; if (gap < 1e8) a = Math.min(a, idm(gap, vo));
    c.who = who; c.gap = gap; if (who?.me && vo < -3 && gap < 55 && !c.T && c.dodgeT <= 0) { c.dodge = Math.max(0, W.e.hw - W.lanes[c.l] - k.W / 2 - 0.15); c.dodgeT = 2.5; c.toot = 1; }
    if (next) { const line = end - k.FO - 0.7; if (v < 0.5) c.sure = 0; c.why = !c.sure && (line > -0.6 || v < 2) && line < v * v / (2 * SLOW) + 14 ? this.stops(c, line, things, t) : 0; if (!c.why && line < v * v / 8 + 0.6) c.sure = 1; if (c.why) { a = Math.min(a, idm(Math.max(0.05, line + 1.6), 0)); c.held = 1; if (v < 0.6) { if (!c.wait) c.since = this.k; c.wait += dt; } } else c.held = 0; c.sig = end < 45 && Math.abs(next.g) > 0.5 && next.N.arms.length > 2 ? Math.sign(next.g) : 0; if (W.lanes.length > 1 && end > 60) this.lane(c, dt, gap, vo, v0, things); }
    if (v < 0.5 && who && !c.held) c.stuck = (c.stuck ?? 0) + dt; else c.stuck = 0; c.a = clamp(a, -8.5, A);
  }
  // Why this driver has to wait at the junction: 1 red light, 2 somebody in the way, 3 no room beyond it, 4 others go first. 0: may go. line: metres to the stop line.
  stops(c, line, things, t) {
    const L = this.L, T = c.to, N = T.N; if (N.arms.length < 3) return 0; const v = Math.max(c.v, 4.5), sig = (w) => (N.lights ? signal(N, w.ax, t) : 2), g = sig(c.w); if (g === 0 || (g === 1 && line > c.v * c.v / 8)) return 1; const late = c.wait > (N.lights ? 20 : 12), stale = c.wait > 40, rank = (k) => (N.lights ? 0 : k.w.R.main * 10) - (k.to.g < -0.5 ? 5 : 0) - (k.w.R.one ? 20 : 0), mine = rank(c), stand = c.v < 0.5;
    for (const k of this.cars) {
      if (k === c || k.loose) continue; if (k.T) { if (k.T.N === N && !stale) { const x = L.clash(T, k.T); if (x && k.u - k.t.WB - (k.t.L - k.t.WB - k.t.FO) < x.b + 0.6) return 2; } continue; }
      if (k.w === T.u && k.l === T.m && k.s < k.t.L + 3.5 && k.v < 1.6 && !stale) return 3;
      if (k.w.b !== N || (k.w === c.w && k.l === c.l)) continue; if (k.sure) { if (!stale && L.clash(T, k.to)) return 2; continue; } const q = k.w.len - k.s - k.t.FO, r = rank(k), idle = k.v < 0.5; if (q > 90 || sig(k.w) === 0 || (idle && k.held && (k.why & 1)) || (late && (idle || q > 22))) continue; const x = L.clash(T, k.to); if (!x) continue;
      const first = r !== mine ? r > mine : idle && stand ? k.wait > c.wait || (k.wait === c.wait && k.id < c.id) : q < line || (q === line && k.id < c.id); if (first && q / Math.max(k.v, 3) < (Math.max(0, line) + x.a + c.t.L + 3) / v + 1.2) return 4;
    }
    if (!stale) for (const o of things) { const sp = Math.hypot(o.wx, o.wz); if (sp < 2 || Math.abs(o.y - N.y) > 3 || Math.hypot(o.x - N.x, o.z - N.z) > N.rad + 12 + sp * 2.2) continue; for (let q = 0.2; q < 2.3; q += 0.35) { const x = o.x + o.wx * q, z = o.z + o.wz * q; for (let i = 0; i < T.n; i += 2) if ((T.X[i] - x) ** 2 + (T.Z[i] - z) ** 2 < 6.2) return 4; } } return 0;
  }
  // Overtakes when the other lane is free, and drifts back to the outer one now and then.
  lane(c, dt, gap, vo, v0, things) {
    if (Math.abs(c.off) > 0.3 || (c.cool = (c.cool ?? 2) - dt) > 0) return; const slow = gap < 14 + c.v * 1.6 && vo < v0 * 0.8 && vo > -1, l = slow ? 1 - c.l : c.l === 0 && this.rnd() < dt * 0.06 ? 1 : c.l; if (l === c.l) return; const W = c.w, lat = W.lanes[l] - W.lanes[c.l], sx = Math.sin(c.psi), sz = Math.cos(c.psi), x = c.x + sz * lat, z = c.z - sx * lat; c.cool = 1.5;
    for (const o of [...this.cars, ...things]) { if (o === c || Math.abs(o.y - c.y) > 3) continue; const dx = o.x - x, dz = o.z - z, f = dx * sx + dz * sz, q = dx * sz - dz * sx; if (Math.abs(q) > 2.4) continue; const u = o.wx === undefined ? (o.loose ? 0 : o.v) : o.wx * sx + o.wz * sz, room = f > 0 ? 9 + Math.max(0, c.v - u) * 2.4 : 9 + Math.max(0, u - c.v) * 3; if (Math.abs(f) < room + (o.t?.L ?? o.L) / 2) return; }
    c.off -= lat; c.l = l; c.cool = 7; c.sig = Math.sign(lat); this.pick(c);
  }
}
