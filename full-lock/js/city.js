// Draws the open world from the numbers in citymap.js: roads, pavements, land, buildings, harbour, bridge, sea, lamps and trees.
// Everything goes into square chunks so that only what is in view costs anything; small things vanish further away.
import * as THREE from '../vendor/three.module.min.js';
import { clamp, lerp, smooth, rng } from './util.js';
import { World, Mesher, ENVS, lin, noise, canvas } from './world.js';
import { SCENES, signSheet } from './scenery.js';
import { loadArt, loadGreen, roadPaint, roadMaterial, groundMaterial } from './surfaces.js';
import { addPlants } from './plants.js';
import { skyPicture } from './look.js';
import { loadRocks, boulders, rockMat, containers, towers, shops, vending } from './props.js';
import { land, shore, signal, QUAY } from './citymap.js';

// ---------- time of day and weather ----------
const BASE = { ground: 'grass', road: 'city', seed: 8, lamp: '#fff0df', lampH: 9, lampGap: 36, wall: null, air: null, kerb: null };
const TIMES = {
  day: { ...ENVS.day, ...BASE, fog: [140, 4300], tar: [0.086, 0.087, 0.092] },
  dusk: { ...ENVS.strip, ...BASE, fog: [90, 3300], amb: [0.5, 0.6, 0.88], beam: [0.34, 0.13, 0.05], wet: 0, tar: [0.07, 0.07, 0.076] },
  night: { ...ENVS.meet, ...BASE, fog: [70, 2700], tint: [0.62, 0.68, 0.98], amb: [0.22, 0.23, 0.36], haze: [0.055, 0.058, 0.085], wet: 0.3, tar: [0.06, 0.061, 0.068] },
};
const times = (a, k) => a.map((v) => v * k), SKIES = {
  clear: (e) => e,
  rain: (e, t) => ({ ...e, ...(t === 'day' ? { pic: 'sakura', M: 8, sun: ENVS.sakura.sun, exp: 1.2 } : {}), sat: 0.12, tint: t === 'day' ? [0.26, 0.28, 0.31] : times(e.tint ?? [1, 1, 1], 0.7), beam: times(e.beam, 0.08), amb: t === 'day' ? [0.92, 1, 1.1] : times(e.amb, 0.9), haze: t === 'day' ? [0.34, 0.37, 0.41] : times(e.haze, 0.95), fog: [18, 1150], wet: t === 'day' ? 0.8 : 0.9, air: 'rain', rain: 1 }),
  mist: (e, t) => ({ ...e, ...(t === 'day' ? { pic: 'sakura', M: 8, sun: ENVS.sakura.sun, exp: 1.15, tint: [0.42, 0.44, 0.47] } : {}), sat: 0.3, beam: times(e.beam, t === 'day' ? 0.3 : 0.6), amb: t === 'day' ? [1.05, 1.1, 1.18] : times(e.amb, 1.1), haze: t === 'day' ? [0.6, 0.64, 0.69] : times(e.haze, 1.5), fog: [4, 420], wet: Math.max(0.2, e.wet ?? 0), mist: 1 }),
};
export const DAYTIMES = ['day', 'dusk', 'night'], WEATHERS = ['clear', 'rain', 'mist'];
for (const t of DAYTIMES) for (const w of WEATHERS) { const k = `roam-${t}-${w}`; ENVS[k] = SKIES[w](TIMES[t], t); SCENES[k] = (c) => c.town(); }

// One mesh for every square of the map, filled as things are added.
class Cells {
  constructor(size) { this.s = size; this.m = new Map(); }
  at(x, z) { const k = Math.floor(x / this.s) * 4096 + Math.floor(z / this.s); let M = this.m.get(k); if (!M) this.m.set(k, (M = new Mesher())); return M; }
  done(w, mat, o = {}) { w.within(o.far ?? 0, () => { for (const M of this.m.values()) if (M.i.length) w.add(M.geometry(), mat, o); }); this.m.clear(); }
}
const STYLE = { ave: 'ave', st: 'street', exp: 'exp', ramp: 'ramp', coast: 'touge', touge: 'touge', rural: 'touge', dock: 'dock', strip: 'air' };
const ACROSS = (e) => (e.hw > 6 ? [-1, -0.72, -0.4, 0, 0.4, 0.72, 1] : [-1, -0.55, 0, 0.55, 1]); // points across a road, as shares of its half width
const PAINT = [0.62, 0.62, 0.59], DARK = lin('#2f3136'), CONC = lin('#8f9294'), PALE = lin('#b4b5b2');
// Where each road out of a junction leads: [small line, big line, green for the expressway].
const TO = {
  'c23>F': ['雷山', 'MT. KAMINARI'], 'F>c23': ['都心', 'DOWNTOWN'], 'F>S': ['山頂', 'SUMMIT'], 'F>WN': ['海岸', 'COAST ROAD'], 'F>ME': ['早瀬', 'HAYASE'], 'W0>WN': ['海岸', 'COAST ROAD'], 'W0>h0': ['埠頭', 'PIER 7'], 'W0>c02': ['都心', 'DOWNTOWN'], 'WN>W0': ['都心', 'DOWNTOWN'], 'WN>S': ['山頂', 'SUMMIT'], 'WN>F': ['雷山', 'KAMINARI HTS'],
  'C0>c42': ['都心', 'DOWNTOWN'], 'C0>ME': ['早瀬', 'HAYASE'], 'C0>C2': ['埠頭', 'PIER 7'], 'C0>AN': ['飛行場', 'AIRFIELD'], 'C2>h2': ['埠頭', 'PIER 7'], 'C2>AS': ['飛行場', 'AIRFIELD'], 'C2>C0': ['早瀬', 'HAYASE'], 'ME>S': ['山頂', 'SUMMIT'], 'ME>C0': ['飛行場', 'AIRFIELD'], 'ME>F': ['都心', 'DOWNTOWN'], 'S>F': ['都心', 'DOWNTOWN'], 'S>ME': ['早瀬', 'HAYASE'], 'S>WN': ['海岸', 'COAST ROAD'],
  'h0>W0': ['海岸', 'COAST ROAD'], 'h0>c00': ['都心', 'DOWNTOWN'], 'h2>C2': ['早瀬', 'HAYASE'], 'h2>c40': ['都心', 'DOWNTOWN'], 'c02>W0': ['海岸', 'COAST ROAD'], 'c42>C0': ['早瀬', 'HAYASE'], 'c20>h1': ['埠頭', 'PIER 7'], 'c01>XW': ['湾岸線', 'BAY BRIDGE', 1], 'c41>XE': ['環状線', 'LOOP', 1], 'XN>c13': ['都心', 'DOWNTOWN', 1], 'XS>c40': ['埠頭', 'PIER 7', 1],
};

export class City extends World {
  static async make(map, renderer, q, env) { const [art, sky, plants] = await Promise.all([loadArt('roam', q), skyPicture(ENVS[env].pic, q.sky), loadGreen('roam', q), loadRocks()]); return new City({ def: { env, lot: {} }, n: 1, step: 1, idx: () => 0, map }, renderer, q, art, sky, plants); }
  cells(s) { return new Cells(s * Math.min(1.35, this.q.chunk ?? 1)); }
  // Whatever fn adds to the scene is hidden beyond this many metres (0: never).
  within(far, fn) { const G = this.group.children, n = G.length; fn(); if (!far) return; far *= this.q.std ? 1 : 0.75; for (const m of G.slice(n)) { const s = m.isInstancedMesh ? m.boundingSphere : m.geometry.boundingSphere; if (s) this.culls.push([m, s.center.x, s.center.z, s.radius + far]); } }

  // ---------- light ----------
  placeLamps() {
    const map = this.map = this.track.map, e = this.e, col = lin(e.lamp); this.culls = []; this.lamps = []; this.posts = []; this.flares = []; this.hL = new Map(); this.rr = rng(77);
    // [gap, both sides in turn, height, how far the post stands from the road, brightness]
    const K = { ave: [31, 1, 9, 0.75, 6], st: [33, 1, 7.6, 0.7, 5.2], exp: [40, 1, 9.4, 0.42, 6], ramp: [36, 0, 8, 0.42, 5], coast: [54, 0, 8.4, 1.9, 5.6], touge: [66, 0, 7.6, 1.9, 5], rural: [84, 0, 7.8, 1.9, 5], dock: [40, 1, 11, 1, 7] };
    for (const g of map.edges) { const k = K[g.kind]; if (!k) continue; const [gap, turn, H, out, I] = k, step = Math.max(1, Math.round(gap / g.step)); let n = 0; for (let i = Math.min(Math.round(step / 2), g.n >> 1); i < g.n - 1; i += step, n++) { const s = turn ? (n % 2 ? 1 : -1) : 1, b = (g.hw + out) * s, h = (g.hw - 1.3) * s, X = (o) => g.X[i] + g.TZ[i] * o, Z = (o) => g.Z[i] - g.TX[i] * o, y = g.Y[i]; this.light(X(h), y + H, Z(h), X(b), y + (g.deck ? 1 : 0), Z(b), col, I); } }
    if (this.shR) { const s = this.sun.shadow; Object.assign(s.camera, { near: 60, far: 460 }); s.bias = -0.0004; } this.plan(); for (const l of [...this.lamps, ...this.pools]) for (let i = Math.floor((l.x - 33) / 16); i <= Math.floor((l.x + 33) / 16); i++) for (let j = Math.floor((l.z - 33) / 16); j <= Math.floor((l.z + 33) / 16); j++) { const c = i * 4096 + j, a = this.hL.get(c); if (a) a.push(l); else this.hL.set(c, [l]); }
  }
  light(x, y, z, bx, by, bz, c, I) { this.lamps.push({ x, y, z, bx, by, bz, c, I }); }
  glow(x, y, z) {
    if (!this.night) return null; const o = [0, 0, 0], L = this.hL.get(Math.floor(x / 16) * 4096 + Math.floor(z / 16)); if (!L) return o;
    for (const l of L) { const dy = l.y - y; if (l.pool ? Math.abs(dy) > 9 : dy < 0.3 || dy > 13) continue; const dx = l.x - x, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > 1150) continue; const k = l.pool ? l.I / (6 + d2) : l.I * dy * dy / (d2 * Math.sqrt(d2)) * 5.2 / (1 + d2 * 0.004); o[0] += l.c[0] * k; o[1] += l.c[1] * k; o[2] += l.c[2] * k; } return o;
  }
  flare(x, y, z, col, size = 1.4) { if (this.night) this.flares.push([x, y, z, lin(col), size]); }
  // Shop fronts and neon signs are chosen first, because they light the ground around them.
  plan() {
    const { map, rr: r } = this, warm = lin('#ffe2b8'); this.pools = []; this.front = []; this.shopsAt = []; this.drinks = []; for (const b of map.build) {
      if (!b.front) continue; const n = [Math.sin(b.r), Math.cos(b.r)], t = [n[1], -n[0]], half = b.w / 2 - 0.25, y = b.y + 0.12, P = (a, o = 0, h = 0) => [b.x + n[0] * (b.d / 2 + 0.12 + o) + t[0] * a * half, y + h, b.z + n[1] * (b.d / 2 + 0.12 + o) + t[1] * a * half]; b.P = P; b.n = n; b.t = t;
      if (r() < 0.9) { const N = Math.max(1, Math.round(b.w / 5.6)); for (let c = 0; c < N; c++) { const u = (q) => -1 + 2 * (c + q) / N; this.shopsAt.push({ p: P(u(0.02)), q: P(u(0.98)), n, h: 3.95, room: Math.floor(r() * 7), sign: Math.floor(r() * 16), b, u: u(0.5), wide: 2 * half / N }); if (r() < 0.16) this.drinks.push([...P(u(0.1), 0.5), Math.atan2(n[0], n[1]), Math.floor(r() * 2)]); } for (const a of b.w > 17 ? [-0.55, 0.55] : [0]) { const [x, , z] = P(a, 1.1); this.pools.push({ x, y: y + 2.3, z, c: warm, I: 5.5, pool: 1 }); } }
      if (r() < 0.62) this.front.push(b);
    }
  }

  // ---------- helpers ----------
  // Points along a road, o metres to the left of its middle, at height h(i).
  line(e, o, h, i0 = 0, i1 = e.n - 1) { const out = [], O = typeof o === 'number' ? () => o : o; for (let i = i0; i <= i1; i++) { const a = O(i); out.push([e.X[i] + e.TZ[i] * a, h(i), e.Z[i] - e.TX[i] * a]); } return out; }
  // The same with the direction pointing away from the road.
  edge(e, o, s, i0 = 0, i1 = e.n - 1, dy = 0) { const out = []; for (let i = i0; i <= i1; i++) out.push([e.X[i] + e.TZ[i] * o * s, e.Y[i] + dy, e.Z[i] - e.TX[i] * o * s, e.TZ[i] * s, -e.TX[i] * s]); return out; }
  // A surface between neighbouring lines of points, always facing up.
  sheet(C, L, uv, tint) {
    const n = L[0].length, m = L.length, a = L[0], q = Math.min(n >> 1, n - 2), tx = a[q + 1][0] - a[q][0], tz = a[q + 1][2] - a[q][2], b = L[m - 1][q], up = tz * (b[0] - a[q][0]) - tx * (b[2] - a[q][2]) > 0 ? 1 : -1; let was = null, old = null;
    const N = (j, i) => { const p = L[j][Math.max(0, i - 1)], r = L[j][Math.min(n - 1, i + 1)], s = L[Math.max(0, j - 1)][i], t = L[Math.min(m - 1, j + 1)][i], f = [r[0] - p[0], r[1] - p[1], r[2] - p[2]], d = [t[0] - s[0], t[1] - s[1], t[2] - s[2]], c = [f[1] * d[2] - f[2] * d[1], f[2] * d[0] - f[0] * d[2], f[0] * d[1] - f[1] * d[0]], l = (Math.hypot(...c) || 1) * up; return c.map((v) => v / l); };
    const put = (M, i) => L.map((l, j) => M.v(...l[i], ...N(j, i), ...uv(j, i), tint(j, i), this.glow(...l[i])));
    for (let i = 0; i < n - 1; i++) { const A = a[i], B = a[i + 1], M = C.at((A[0] + B[0]) / 2, (A[2] + B[2]) / 2), P = was === M ? old : put(M, i), Q = put(M, i + 1); for (let j = 0; j < m - 1; j++) if (up > 0) M.i.push(P[j], Q[j], Q[j + 1], P[j], Q[j + 1], P[j + 1]); else M.i.push(P[j], Q[j + 1], Q[j], P[j], P[j + 1], Q[j + 1]); was = M; old = Q; }
  }
  // A wall, kerb or rail along points [x, y, z, nx, nz] whose n points away from the road. prof: [out, up] from the road side over the top.
  ribbon(C, P, prof, col) {
    for (let i = 0; i < P.length - 1; i++) {
      const [x0, y0, z0, a0, b0] = P[i], [x1, y1, z1, a1, b1] = P[i + 1], left = (z1 - z0) * a0 - (x1 - x0) * b0 > 0, M = C.at((x0 + x1) / 2, (z0 + z1) / 2);
      for (let j = 0; j < prof.length - 1; j++) { const [o, h] = prof[j], [O, H] = prof[j + 1], A = [x0 + a0 * o, y0 + h, z0 + b0 * o], B = [x1 + a1 * o, y1 + h, z1 + b1 * o], D = [x0 + a0 * O, y0 + H, z0 + b0 * O], E = [x1 + a1 * O, y1 + H, z1 + b1 * O], c = Array.isArray(col) ? col : col(i, j), g = this.glow((A[0] + E[0]) / 2, (A[1] + E[1]) / 2, (A[2] + E[2]) / 2); if (left) M.quad(A, B, E, D, c, undefined, g); else M.quad(B, A, D, E, c, undefined, g); }
    }
  }
  // Flat faces between neighbouring lines of points that run away from the road, like a kerb.
  faces(C, L, col) {
    const [P, Q] = L; for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], left = (b[2] - a[2]) * (Q[i][0] - a[0]) - (b[0] - a[0]) * (Q[i][2] - a[2]) > 0, M = C.at((a[0] + b[0]) / 2, (a[2] + b[2]) / 2); for (let j = 0; j < L.length - 1; j++) { const A = L[j][i], B = L[j][i + 1], D = L[j + 1][i], E = L[j + 1][i + 1], g = this.glow((A[0] + E[0]) / 2, (A[1] + E[1]) / 2, (A[2] + E[2]) / 2); if (left) M.quad(A, B, E, D, col, undefined, g); else M.quad(B, A, D, E, col, undefined, g); } }
  }
  // A square bar from p to q.
  bar(M, p, q, w, col, lamp) {
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...d) || 1, k = d.map((v) => v / l), u = Math.abs(k[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], a = [k[1] * u[2] - k[2] * u[1], k[2] * u[0] - k[0] * u[2], k[0] * u[1] - k[1] * u[0]], al = Math.hypot(...a), A = a.map((v) => v / al * w / 2), b = [A[1] * k[2] - A[2] * k[1], A[2] * k[0] - A[0] * k[2], A[0] * k[1] - A[1] * k[0]], C = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [A[0] * i + b[0] * j, A[1] * i + b[1] * j, A[2] * i + b[2] * j]), at = (o, c) => [o[0] + c[0], o[1] + c[1], o[2] + c[2]];
    for (let i = 0; i < 4; i++) { const m = C[i], n = C[(i + 1) % 4]; M.quad(at(p, m), at(p, n), at(q, n), at(q, m), col, undefined, lamp); }
  }

  // ---------- land and roads ----------
  buildGround() {
    const { map } = this, W = { vertexColors: true }; this.bounds = [-1230, -860, 1130, 1430]; this.grass = this.mat(groundMaterial(this, 'grass')); this.conc = this.mat(groundMaterial(this, 'conc')); this.groundMat = this.grass; this.plain = this.surface({ p: W }); this.thin = this.surface({ p: { ...W, side: THREE.DoubleSide } }); this.heightAt = (x, z) => map.floor(x, z, {}).h;
    this.landscape(); this.tarmac(); this.edgings(); this.markings();
  }
  landscape() {
    const { map } = this, P = map.pt, T = map.tri, N = new Float32Array(P.length), G = this.cells(230), S = this.cells(230), soft = []; for (let k = 0; k < T.length; k += 3) { const [a, b, c] = [T[k] * 3, T[k + 1] * 3, T[k + 2] * 3], u = [P[b] - P[a], P[b + 2] - P[a + 2], P[b + 1] - P[a + 1]], v = [P[c] - P[a], P[c + 2] - P[a + 2], P[c + 1] - P[a + 1]]; let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const up = n[1] > 0; if (!up) n = n.map((q) => -q); soft.push(up); for (const q of [a, b, c]) for (let j = 0; j < 3; j++) N[q + j] += n[j]; }
    const put = (M, k, hard) => {
      const x = P[k * 3], z = P[k * 3 + 1], h = P[k * 3 + 2], n = [N[k * 3], N[k * 3 + 1], N[k * 3 + 2]], l = Math.hypot(...n) || 1, m = noise(x * 0.03 + 5, z * 0.03), v = 0.84 + noise(x * 0.021, z * 0.021 + 7) * 0.32; if (hard) return M.v(x, h, z, n[0] / l, n[1] / l, n[2] / l, smooth(0.45, 0.6, m), 0, [v, v, v], this.glow(x, h, z));
      const y = noise(x * 0.013 + 3, z * 0.013) - 0.5, sd = h < 4 ? shore(-x, z) : 99, beach = smooth(26, 8, sd) * smooth(3.6, 2, h), high = smooth(22, 70, h), c = [v * (1 + y * 0.5), v * (1 + y * 0.12), v * (1 - y * 0.3)], b = [1.5, 1.3, 0.98]; return M.v(x, h, z, n[0] / l, n[1] / l, n[2] / l, clamp(smooth(0.35, 0.68, m) + high * 0.4, 0, 1), clamp(smooth(0.93, 0.8, n[1] / l) + beach, 0, 1), c.map((q, j) => lerp(q * (1 - high * 0.08 * j), b[j] * v, beach)), this.glow(x, h, z));
    };
    for (let k = 0; k < T.length; k += 3) { const t = [T[k], T[k + 1], T[k + 2]], hard = map.stone[k / 3], x = (P[t[0] * 3] + P[t[1] * 3] + P[t[2] * 3]) / 3, z = (P[t[0] * 3 + 1] + P[t[1] * 3 + 1] + P[t[2] * 3 + 1]) / 3, M = (hard ? S : G).at(x, z), seen = M.seen ??= new Map(), I = t.map((q) => { let i = seen.get(q); if (i === undefined) seen.set(q, (i = put(M, q, hard))); return i; }); if (soft[k / 3]) M.i.push(I[0], I[1], I[2]); else M.i.push(I[0], I[2], I[1]); }
    G.done(this, this.grass, { recv: !this.night }); S.done(this, this.conc, { recv: !this.night });
  }
  tarmac() {
    const { map } = this, tar = {}, style = (k, hw, open) => { if (tar[k]) return tar[k]; const t = roadPaint(k, hw); if (open) { t.wrapS = THREE.RepeatWrapping; this.crossMap = t; } this.texs.push(t); return (tar[k] = { C: this.cells(230), m: this.mat(roadMaterial(this, t, open)) }); };
    for (const e of map.edges) { const T = style(STYLE[e.kind], e.hw), J = ACROSS(e), tone = Array.from({ length: e.n }, (_, i) => (0.92 + noise(i * 0.05 * e.step / 2, e.k + 3) * 0.18) * (Math.abs(e.K[i]) > 1 / 120 ? 0.86 : 1)); this.sheet(T.C, J.map((k) => this.line(e, k * e.hw, (i) => e.Y[i])), (j, i) => [(J[j] + 1) / 2, (i * e.step + e.k * 7) / 24], (j, i) => [tone[i], tone[i], tone[i]]); }
    const X = style('cross', 12, 1); for (const N of map.nodes) {
      const lead = N.arms.map(({ e, end }) => { const i = end ? e.n - 1 : 0; return ACROSS(e).map((k) => { const o = k * e.hw; return [e.X[i] + e.TZ[i] * o, e.Z[i] - e.TX[i] * o]; }); }), same = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) < 1e-3, M = X.C.at(N.x, N.z), pts = N.out.map(([x, z]) => new THREE.Vector2(x, z)), F = THREE.ShapeUtils.triangulateShape(pts, []), put = ([x, z]) => { const v = 0.95 + noise(x * 0.06, z * 0.06) * 0.14; return M.v(x, N.y, z, 0, 1, 0, x / 24, z / 24, [v, v, v], this.glow(x, N.y, z)); };
      const tri = (a, b, c, d) => { for (const [p, q, r] of d ? [] : [[a, b, c], [b, c, a], [c, a, b]]) for (const l of lead) { const w = same(l[0], p) && same(l.at(-1), q) ? l : same(l[0], q) && same(l.at(-1), p) ? [...l].reverse() : null; if (w) { for (let i = 0; i < w.length - 1; i++) tri(w[i], w[i + 1], r, 0); return; } } const L = [[a, b, c], [b, c, a], [c, a, b]].map(([p, q, r]) => [Math.hypot(p[0] - q[0], p[1] - q[1]), p, q, r]).sort((p, q) => q[0] - p[0])[0]; if (this.night && L[0] > 7 && d < 6) { const [, p, q, r] = L, m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; tri(p, m, r, d + 1); tri(m, q, r, d + 1); return; } const s = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); M.i.push(put(a), ...(s < 0 ? [put(b), put(c)] : [put(c), put(b)])); };
      for (const f of F) tri(...f.map((i) => N.out[i]), 0);
    }
    for (const { C, m } of Object.values(tar)) C.done(this, m, {});
  }
  edgings() {
    const { map } = this, V = this.cells(230), D = this.cells(230), K = this.cells(230), R = this.cells(230), B = this.cells(230), PV = this.cells(230), kerb = lin('#a4a5a0'), J = map.J, m = J.length, n = (i, k) => 0.82 + noise(i * 0.3 + k * 7, k * 3) * 0.36, share = [0.75, 0.55, 0.3, 0.3, 0.35];
    const flags = this.paving(), rail = lin('#c3c8cb'), railP = [[0.02, 0.4], [-0.07, 0.5], [0, 0.6], [-0.07, 0.7], [0.02, 0.8]], posts = [], wall = [[0, 0], [0.12, 0.34], [0.18, 1.02], [0.36, 1.02], [0.42, -1.5]], WC = [CONC, PALE, PALE, CONC];
    for (const e of map.edges) {
      if (e.deck) { for (const s of [1, -1]) { const E = this.edge(e, e.hw, s); this.ribbon(B, E, wall, (i, j) => WC[j]); for (const end of [0, 1]) if (!(end ? e.b : e.a).deck) { const [x, y, z, a, b] = E[end ? e.n - 1 : 0], p = wall.map(([o, h]) => [x + a * o, y + h, z + b * o]), M = B.at(x, z), T = [[0, 4, 1], [1, 4, 3], [1, 3, 2]]; for (const [i, j, k] of T) { const t = [e.TX[end ? e.n - 1 : 0], e.TZ[end ? e.n - 1 : 0]].map((v) => (end ? v : -v)), I = [i, j, k].map((q) => M.v(...p[q], t[0], 0, t[1], 0, 0, CONC)); if ((s > 0) === !end) M.i.push(I[0], I[2], I[1]); else M.i.push(...I); } } } const o = e.hw + 0.42; this.under(B, this.line(e, o, (i) => e.Y[i] - 1.5), this.line(e, -o, (i) => e.Y[i] - 1.5)); continue; }
      for (const { s, O, H } of e.side) {
        const L = J.map((_, j) => this.line(e, (i) => (e.hw + O[i * m + j]) * s, (i) => H[i * m + j])); if (e.R.walk) { this.faces(K, L.slice(0, 3), kerb); this.sheet(PV, L.slice(2), (j, i) => [[0.06, 0.5, 1][j], i * e.step / 3], (j, i) => { const v = n(i, 2); return [v, v, v]; }); continue; }
        const dock = e.kind === 'dock'; this.sheet(dock ? D : V, L, (j, i) => (dock ? [smooth(0.45, 0.6, noise(L[j][i][0] * 0.03 + 5, L[j][i][2] * 0.03)), 0] : [clamp(share[j] + (noise(i * 0.11, j + s * 3) - 0.5) * 0.5, 0, 1), j < 2 ? 0.5 : 0]), (j, i) => { const v = n(i, j); return dock ? [v, v, v] : j < 2 ? [v * 1.12, v * 1.05, v * 0.92] : [v, v, v]; });
      }
      e.rail.forEach((on, k) => { const s = k ? -1 : 1; for (let i = 0; i < e.n - 1;) { if (!on[i]) { i++; continue; } let j = i; while (j < e.n - 1 && on[j + 1]) j++; if (j > i) { this.ribbon(R, this.edge(e, e.hw + 0.85, s, i, j), railP, rail); for (let q = i; q <= j; q++) posts.push([e.X[q] + e.TZ[q] * (e.hw + 0.97) * s, e.Y[q] - 0.7, e.Z[q] - e.TX[q] * (e.hw + 0.97) * s, Math.atan2(e.TX[q], e.TZ[q]), 1]); } i = j + 1; } });
    }
    for (const N of map.nodes) {
      if (N.deck) { for (const g of N.gaps) this.ribbon(B, g.pts.map(([x, z], i) => [x, N.y, z, g.nx[i][0], g.nx[i][1]]), wall, (i, j) => WC[j]); const M = B.at(N.x, N.z), F = THREE.ShapeUtils.triangulateShape(N.out.map(([x, z]) => new THREE.Vector2(x, z)), []); for (const f of F) { const [a, b, c] = f.map((i) => N.out[i]), up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0, k = [a, b, c].map(([x, z]) => M.v(x, N.y - 1.5, z, 0, -1, 0, 0, 0, CONC)); M.i.push(k[0], ...(up ? [k[2], k[1]] : [k[1], k[2]])); } continue; }
      for (const g of N.gaps) {
        const L = g.L.map((r) => r.map(([x, h, z]) => [x, h, z])), run = [0]; for (let i = 1; i < g.pts.length; i++) run.push(run[i - 1] + Math.hypot(g.pts[i][0] - g.pts[i - 1][0], g.pts[i][1] - g.pts[i - 1][1]));
        if (g.walk) { this.faces(K, L.slice(0, 3), kerb); this.sheet(PV, L.slice(2), (j, i) => [[0.06, 0.5, 1][j], run[i] / 3], () => [1, 1, 1]); continue; }
        const hard = map.hard(N.x, N.z - 1); this.sheet(hard ? D : V, L, (j) => (hard ? [0.3, 0] : [share[j], j < 2 ? 0.4 : 0]), (j, i) => { const v = n(i + N.k * 9, j); return [v, v, v]; });
      }
    }
    V.done(this, this.grass); D.done(this, this.conc); K.done(this, this.plain, { far: 420 }); PV.done(this, flags); R.done(this, this.thin, { far: 520, cast: !this.night }); B.done(this, this.plain, { cast: !this.night });
    const post = new THREE.BoxGeometry(0.11, 1.45, 0.15); post.translate(0, 0.72, 0); this.within(230, () => this.instances(post, this.mat(new THREE.MeshLambertMaterial({ color: '#9aa0a4' })), posts, { chunk: 190 }));
  }
  // The dark side of a bridge deck, between its left and right edges.
  under(C, L, R) { for (let i = 0; i < L.length - 1; i++) C.at(L[i][0], L[i][2]).quad(R[i], L[i], L[i + 1], R[i + 1], DARK); }
  // Pavement slabs with a line of yellow guide tiles.
  paving() {
    const r = rng(12), t = this.tex(canvas(512, 512, (g) => { g.fillStyle = '#8d8c88'; g.fillRect(0, 0, 512, 512); const n = 12, s = 512 / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = 128 + (r() - 0.5) * 26 | 0; g.fillStyle = `rgb(${v},${v - 2},${v - 7})`; g.fillRect(i * s + 1, j * s + 1, s - 2, s - 2); } g.fillStyle = '#b08c22'; g.fillRect(4 * s, 0, s, 512); g.fillStyle = 'rgba(70,52,8,.5)'; for (let j = 0; j < n; j++) { g.fillRect(4 * s, j * s, s, 1.6); for (let i = 0; i < 3; i++) g.fillRect(4 * s + 7 + i * 13, j * s + 4, 3, s - 8); } for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(30,28,26,${0.05 + r() * 0.12})`; const a = 3 + r() * 22; g.beginPath(); g.ellipse(r() * 512, r() * 512, a, a * 0.7, r() * 3, 0, 7); g.fill(); } }), true, 8); t.wrapS = THREE.ClampToEdgeWrapping; return this.surface({ std: 1, p: { map: t, vertexColors: true, roughness: this.e.wet ? 0.55 : 0.9 }, grime: 0.4 });
  }
  // ---------- paint ----------
  markings() {
    const { map } = this, C = this.cells(230), Z = this.cells(230), Y = 0.016, quad = (x, y, z, d, s0, s1, o0, o1, c = PAINT) => { const l = [d[1], -d[0]], P = (s, o) => [x + d[0] * s + l[0] * o, y + Y, z + d[1] * s + l[1] * o]; C.at(x, z).quad(P(s0, o0), P(s1, o0), P(s1, o1), P(s0, o1), c, undefined, this.glow(x + d[0] * s0 + l[0] * o0, y, z + d[1] * s0 + l[1] * o0)); }; this.quad = quad;
    for (const N of map.nodes) for (const a of N.arms) {
      const e = a.e, i = a.end ? e.n - 1 : 0, x = e.X[i], z = e.Z[i], y = e.Y[i], d = a.d, w = e.hw; if (e.kind === 'strip') { for (let k = -4; k < 4; k++) quad(x, y, z, d, 8, 34, k * 3 + 0.6, k * 3 + 2.4); continue; } if (N.deck || e.deck) { if (!N.deck && a.end === 1) quad(x, y, z, d, 1.2, 1.7, -w + 0.5, w - 0.5); continue; }
      if (N.city && N.arms.length > 2) { const l = [d[1], -d[0]], M = Z.at(x, z), p = (s, o) => { const X = x + d[0] * s + l[0] * o, W = z + d[1] * s + l[1] * o; return M.v(X, y + 0.009, W, 0, 1, 0, X / 24, W / 24, [1, 1, 1], this.glow(X, y, W)); }; for (let k = 0; k < 4; k++) { const o0 = lerp(-w + 0.6, w - 0.6, k / 4), o1 = lerp(-w + 0.6, w - 0.6, (k + 1) / 4), a = p(-0.1, o0), b = p(5.6, o0), c = p(5.6, o1), f = p(-0.1, o1); M.i.push(a, b, c, a, c, f); } for (let o = -w + 0.55; o < w - 0.7; o += 0.92) quad(x, y, z, d, 1, 4, o, o + 0.46); quad(x, y, z, d, 5, 5.42, -w + 0.4, -0.18); } else if (N.arms.length > 2 && e.R.main < Math.max(...N.arms.map((b) => b.e.R.main))) quad(x, y, z, d, 1, 1.42, -w + 0.4, -0.15);
    }
    // bays of the car park
    for (const [e0, n0, e1, n1] of map.lines2) { const L = Math.hypot(e1 - e0, n1 - n0), k = Math.ceil(L / 3), d = [-(e1 - e0) / L, (n1 - n0) / L]; for (let i = 0; i < k; i++) { const e = lerp(e0, e1, (i + 0.5) / k), n = lerp(n0, n1, (i + 0.5) / k), F = (s, o) => { const x = -e + d[0] * s + d[1] * o, z = n + d[1] * s - d[0] * o; return [x, map.floor(x, z, {}).h + 0.03, z]; }, h = L / k / 2; C.at(-e, n).quad(F(-h, -0.06), F(h, -0.06), F(h, 0.06), F(-h, 0.06), PAINT, undefined, this.glow(-e, 4, n)); } }
    const m = this.surface({ std: 1, p: { vertexColors: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }, grime: 0.5 }); C.done(this, m, { far: 330 }); const z = this.mat(roadMaterial(this, this.crossMap, 1)); Object.assign(z, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }); Z.done(this, z, { far: 330 });
  }

  // ---------- street lamps ----------
  buildLamps() {
    const by = new Map(); for (const l of this.lamps) { const L = Math.round(Math.hypot(l.x - l.bx, l.z - l.bz) * 2) / 2, H = Math.round((l.y - l.by) * 2) / 2, k = L + ',' + H; if (!by.has(k)) by.set(k, []); by.get(k).push([l.bx, l.by - 0.2, l.bz, Math.atan2(l.x - l.bx, l.z - l.bz), 1]); if (this.night) this.flares.push([l.x, l.y - 0.12, l.z, l.c, 1.7]); }
    const dk = lin('#4a4d53'), m = this.surface({ p: { vertexColors: true } }); this.within(520, () => { for (const [k, list] of by) { const [L, H] = k.split(',').map(Number), M = new Mesher(); M.box(0, 0, 0, 0.17, H * 0.55 + 0.2, 0.17, 0, dk); M.box(0, H * 0.55 + 0.2, 0, 0.12, H * 0.45, 0.12, 0, dk); M.box(0, H + 0.12, L / 2, 0.1, 0.1, L, 0, dk, true); M.box(0, H + 0.02, L, 0.26, 0.13, 0.8, 0, dk, true); if (this.night) { const g = [6, 5.6, 5]; M.quad([-0.1, H + 0.01, L - 0.34], [0.1, H + 0.01, L - 0.34], [0.1, H + 0.01, L + 0.34], [-0.1, H + 0.01, L + 0.34], [1, 1, 1], undefined, g); } this.instances(M.geometry(), m, list, { chunk: 260 }); } });
  }

  // ---------- town ----------
  town() {
    const C = this.bits = this.cells(200); this.solid = { box: (x, y, z, ...a) => C.at(x, z).box(x, y, z, ...a) };
    this.houses(); this.harbour(); this.bridge(); this.tower(); this.signals(); this.boards(); this.greenery(); this.water();
  }
  finishSolid() { this.bits.done(this, this.plain, { cast: !this.night, far: 1500 }); this.solid = null; this.buildFlares(); }
  houses() {
    const { map, rr: r, solid } = this, L = [], lit = this.night ? 1 : 0.3, LOOK = [['#5a6876', 1.6, 3.6, [0.05, 0.95, 0.14, 0.9], 0.34, 0.35, 0], ['#2c3742', 1.5, 3.5, [0.04, 0.96, 0.1, 0.92], 0.3, 0.3, 0], ['#b9b2a6', 3.4, 3, [0.16, 0.84, 0.3, 0.86], 0.42, 0.85], ['#8a6f63', 2.6, 3.3, [0.2, 0.8, 0.26, 0.84], 0.4, 0.7], ['#c9c7c0', 5.5, 3.7, [0.02, 0.98, 0.36, 0.86], 0.32, 0.3], ['#9b968b', 3, 3.1, [0.3, 0.7, 0.2, 0.84], 0.46, 0.9]].map((q) => { q[4] *= lit; return q; });
    const AC = lin('#a9adb0'), RAIL = lin('#77787a'), TANK = lin('#c7c3b4');
    for (const b of map.build) {
      const k = b.h > 48 ? [0, 1, 4, 0][Math.floor(r() * 4)] : [2, 3, 5, 4, 2][Math.floor(r() * 5)]; L.push({ x: b.x, y: b.y - 0.6, z: b.z, r: b.r, w: b.w, h: b.h + 0.6, d: b.d, k }); const top = b.y + b.h, S = Math.sin(b.r), K = Math.cos(b.r), P = (a, c) => [b.x + K * a + S * c, b.z - S * a + K * c], put = (a, c, w, h, d, col, y = top - 0.02) => { const [x, z] = P(a, c); solid.box(x, y, z, w, h, d, b.r, col); };
      if (!b.outer) for (const s of [1, -1]) { put(0, s * (b.d / 2 - 0.12), b.w, 0.8, 0.24, RAIL); put(s * (b.w / 2 - 0.12), 0, 0.24, 0.8, b.d - 0.5, RAIL); }
      for (let i = Math.floor(r() * 3 + (b.outer ? 0 : 1)); i > 0; i--) put((r() - 0.5) * (b.w - 4), (r() - 0.5) * (b.d - 4), 1.3 + r() * 1.6, 0.9 + r() * 0.7, 1.2 + r(), AC); if (!b.outer && r() < 0.7) put((r() - 0.5) * (b.w - 6), (r() - 0.5) * (b.d - 5), 3.6, 2.7, 3, RAIL); if (!b.outer && b.h < 40 && r() < 0.35) put((r() - 0.5) * (b.w - 5), -b.d * 0.2, 2.2, 2.3, 2.2, TANK, top + 1.1);
      if (b.h > 58) { const [x, z] = P(0, 0); solid.box(x, top, z, 0.5, 9, 0.5, 0, RAIL); this.flare(x, top + 9.3, z, '#ff2a2a', 2.4); this.flare(b.x, top + 1, b.z, '#ff2a2a', 1.6); }
    }
    towers(this, L, LOOK);
    const J = "'FL Kanji','Hiragino Sans','Noto Sans JP',sans-serif", S16 = [['拉麺', '#b3121d', '#fff6df'], ['居酒屋', '#1a1030', '#ffb545'], ['カラオケ', '#f4ecff', '#8a2bd9'], ['24H', '#0c7a43', '#ffffff'], ['タイヤ', '#ffd400', '#111214'], ['改造車', '#081c2c', '#39d5ff'], ['BOOSTLAB', '#111214', '#ff5a1f'], ['駐車場', '#0b3aa8', '#ffffff'], ['夜風', '#160a26', '#e2b3ff'], ['OCTANE', '#b3121d', '#fff4dc'], ['NEKO', '#f7a1c4', '#5b1136'], ['HOSHI', '#ffd400', '#111214'], ['NIGHT TOFU', '#f5f3ee', '#d11f2b'], ['SLIDE CO', '#6a2bd9', '#ffffff'], ['倉庫', '#e9e4d2', '#1d2a44'], ['KANSEI', '#0c7a43', '#ffffff']];
    const band = this.tex(canvas(2048, 320, (g) => S16.forEach(([tx, bg, ink], k) => { const x = (k % 4) * 512, y = Math.floor(k / 4) * 80; g.fillStyle = bg; g.fillRect(x, y, 512, 80); g.fillStyle = ink; g.fillRect(x, y + 71, 512, 3); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = /[^\x00-\x7f]/.test(tx) ? `400 56px ${J}` : "italic 900 62px 'Barlow Condensed',sans-serif"; g.fillText(tx, x + 256, y + 38); })), false, 4);
    this.within(620, () => shops(this, this.shopsAt, band)); const AW = ['#8e1b22', '#1d5a3b', '#23457e', '#2a2b30'].map(lin); for (const s of this.shopsAt) if (r() < 0.4) { const [x, y, z] = s.b.P(s.u, 0.5, 2.86); solid.box(x, y, z, s.wide * 0.9, 0.16, 1.05, s.b.r, AW[Math.floor(r() * 4)], true); } this.within(260, () => vending(this, this.drinks));
    // signs down the fronts and boards on the roofs
    const S = signSheet(this, [['拉麺', '#d11f2b', '#fff6df', 1], ['居酒屋', '#1a1030', '#ffb545', 1], ['改造車', '#081c2c', '#39d5ff', 1], ['BOOSTLAB', '#111214', '#ff5a1f'], ['カラオケ', '#f7f0ff', '#8a2bd9', 1], ['24H', '#0c7a43', '#ffffff'], ['龍', '#17070a', '#ff2f4b'], ['OCTANE', '#b3121d', '#fff4dc'], ['タイヤ', '#ffd400', '#111214', 1], ['風', '#04241c', '#2dffb0'], ['NEKO', '#f7a1c4', '#5b1136'], ['駐車場', '#0b3aa8', '#ffffff', 1], ['HOSHI', '#ffd400', '#111214'], ['夜', '#160a26', '#c77dff'], ['SLIDE CO', '#6a2bd9', '#ffffff'], ['極', '#ffffff', '#d11f2b']]), M = this.cells(300), one = [1, 1, 1], flat = S.defs.map((d, i) => i).filter((i) => !S.defs[i][3]);
    for (const b of this.front) {
      const id = Math.floor(r() * S.n), uv = S.uv(id), y0 = 4.6 + r() * 4, m = M.at(b.x, b.z), glow = this.night; if (S.defs[id][3]) { const a = (r() - 0.5) * 1.2, len = S.defs[id][0].length, W = Math.min(1.9, Math.max(1, (b.h - y0) / len)), H = W * len * 1.06; if (y0 + H > b.h) continue; for (const f of [1, -1]) { const [x, y, z] = b.P(a, 0, y0), P = (u, h) => [x + b.n[0] * (W / 2 + 0.12 - u * f * W / 2) + b.t[0] * 0.12 * f, y + h, z + b.n[1] * (W / 2 + 0.12 - u * f * W / 2) + b.t[1] * 0.12 * f]; m.quad(P(-1, 0), P(1, 0), P(1, H), P(-1, H), one, uv); } } else { const W = Math.min(b.w * 0.7, 7.5), H = W * 0.5, a = W / b.w; if (y0 + H > b.h) continue; m.quad(b.P(-a, 0.1, y0), b.P(a, 0.1, y0), b.P(a, 0.1, y0 + H), b.P(-a, 0.1, y0 + H), one, uv); }
      if (glow) { const [x, y, z] = b.P(0, 0.9, y0 + 2), d = S.defs[id], c = lin(d[1]).map((v, i) => lerp(v, lin(d[2])[i], 0.6)); this.flares.push([x, y, z, c, 8]); }
    }
    let boards = 0; for (const b of map.build) { if (!b.outer || b.h < 7 || boards > 15 || r() > 0.2) continue; const e = -b.x, face = Math.abs(e) > 300 ? Math.atan2(Math.sign(b.x), 0) : 0, n = [Math.sin(face), Math.cos(face)], t = [n[1], -n[0]], id = flat[Math.floor(r() * flat.length)], W = 9, H = 4.5, y = b.y + b.h + 1.6; for (const f of [1, -1]) { const P = (a, h) => [b.x + t[0] * a * W / 2 * f + n[0] * 0.12 * f, y + h, b.z + t[1] * a * W / 2 * f + n[1] * 0.12 * f]; M.at(b.x, b.z).quad(P(-1, 0), P(1, 0), P(1, H), P(-1, H), one, S.uv(id)); } for (const a of [-3, 3]) solid.box(b.x + t[0] * a, y - 1.7, b.z + t[1] * a, 0.25, 6, 0.25, 0, RAIL); this.flare(b.x, y + 2, b.z, S.defs[id][1], 9); boards++; }
    M.done(this, this.mat(this.night ? new THREE.MeshBasicMaterial({ map: S.tex, side: THREE.DoubleSide, color: '#d8d8d8' }) : new THREE.MeshLambertMaterial({ map: S.tex, side: THREE.DoubleSide })), { recv: false, far: 700 });
  }
  harbour() {
    const { map, solid, rr: r } = this, wall = ['#8d9aa3', '#a39b8a', '#7f8f86'].map(lin), roof = lin('#5a636b'), door = lin('#4c5258'), tin = lin('#c9ccc9'); map.sheds.forEach((s, k) => {
      solid.box(s.x, s.y - 0.3, s.z, s.w, s.h - 1.3, s.d, 0, wall[k % 3]); const M = this.bits.at(s.x, s.z), y = s.y + s.h - 1.6, h = 2.3, a = s.x - s.w / 2 - 0.4, b = s.x + s.w / 2 + 0.4, z0 = s.z - s.d / 2 - 0.5, z1 = s.z + s.d / 2 + 0.5; M.quad([a, y, z1], [b, y, z1], [b, y + h, s.z], [a, y + h, s.z], roof); M.quad([b, y, z0], [a, y, z0], [a, y + h, s.z], [b, y + h, s.z], roof); for (const [x, f] of [[s.x + s.w / 2, 1], [s.x - s.w / 2, -1]]) { const p = [x, y, s.z - s.d / 2 * f], q = [x, y, s.z + s.d / 2 * f], t = [x, y + h, s.z]; M.quad(q, p, t, t, wall[k % 3]); }
      for (const f of [1, -1]) for (let i = -1; i <= 1; i++) { const x = s.x + i * s.w * 0.3; solid.box(x, s.y, s.z + f * s.d / 2, 6.4, 5, 0.18, 0, i ? door : tin); this.flare(x, s.y + 6.2, s.z + f * (s.d / 2 + 0.6), '#ffd9a0', 3); } });
    containers(this, map.stacks); const crane = (x, z, col) => { const c = lin(col); for (const a of [-8, 8]) for (const b of [-6, 6]) solid.box(x + b, 2.2, z + a, 1.2, 30, 1.2, 0, c); for (const b of [-6, 6]) { solid.box(x + b, 14, z, 1, 1, 17, 0, c, true); solid.box(x + b, 31, z, 1.1, 1.4, 17, 0, c, true); } solid.box(x, 32, z - 12, 3, 1.8, 62, 0, c, true); solid.box(x, 33.8, z, 1.2, 13, 5, 0, c); solid.box(x, 33, z + 3, 5, 4, 7, 0, lin('#d9d9d6')); this.bar(this.bits.at(x, z), [x, 46, z], [x, 34, z - 38], 0.35, c); this.bar(this.bits.at(x, z), [x, 46, z], [x, 34, z + 16], 0.35, c); for (const a of [-42, -12, 18]) this.flare(x, 34.2, z + a, '#ff3030', 2.6); for (const a of [-5, 5]) this.flare(x + a, 30, z, '#ffe6b8', 5); };
    map.cranes.forEach((e, i) => crane(-e, -468, ['#c8402c', '#2f66ad', '#d39a2a'][i]));
    // a ship at the quay
    const X = 230, Z = QUAY.n - 17; solid.box(X, -4, Z, 176, 12, 25, 0, lin('#7a1f1f')); solid.box(X, 8, Z, 172, 0.8, 25.4, 0, lin('#d9dad6')); solid.box(X - 74, 8.6, Z, 13, 19, 21, 0, lin('#d9dad6')); for (let k = 0; k < 20; k++) this.flare(X - 67.3, 12 + (k % 5) * 3.2, Z - 8 + Math.floor(k / 5) * 5, '#ffe2a8', 0.9); const B = []; for (let a = 0; a < 9; a++) for (let b = 0; b < 8; b++) for (let k = 0; k < 2 + r() * 3; k++) B.push([X - 52 + a * 13, 8.8 + k * 2.6, Z - 9.6 + b * 2.7, Math.PI / 2]); containers(this, B);
    for (let e = -QUAY.e + 10; e < QUAY.e; e += 22) solid.box(-e, 2.3, QUAY.n + 1.3, 0.5, 0.55, 0.5, 0, DARK);
    this.bigWheel();
  }
  // The big wheel on the pier turns slowly; its cabins hang upright.
  bigWheel() {
    const W = this.map.wheel, y = W.y + 29, R = W.r - 1, M = new Mesher(), wh = lin('#e6e8ea'), n = 28, lamp = (k) => (this.night ? [[1.5, 0.25, 0.7], [0.2, 0.8, 1.7], [1.3, 0.8, 0.15], [0.3, 1.4, 0.7]][k % 4].map((v) => v * 1.4) : undefined); for (const s of [-1.5, 1.5]) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, p = [Math.cos(a) * R, Math.sin(a) * R, s], q = [Math.cos(b) * R, Math.sin(b) * R, s]; this.bar(M, p, q, 0.42, wh, lamp(i >> 1)); if (i % 2 === 0) this.bar(M, [0, 0, s * 0.6], p, 0.2, wh, lamp(i >> 1)); if (s < 0) this.bar(M, p, [p[0], p[1], 1.5], 0.22, wh); }
    const spin = this.add(M.geometry(), this.plain, { cast: false }), G = new Mesher(), C = [lin('#d8322f'), lin('#2b7fd0'), lin('#f2b52b'), lin('#36a869')]; G.box(0, -2.2, 0, 1.7, 1.9, 1.6, 0, [1, 1, 1]); G.box(0, -0.35, 0, 0.12, 0.5, 0.12, 0, wh); const cab = new THREE.InstancedMesh(G.geometry(), this.plain, 14), c = new THREE.Color(), m = new THREE.Matrix4(); for (let i = 0; i < 14; i++) cab.setColorAt(i, c.setRGB(...C[i % 4])); cab.frustumCulled = false; this.group.add(cab); spin.position.set(W.x, y, W.z); spin.frustumCulled = false;
    for (const s of [-1, 1]) for (const a of [-11, 11]) this.bar(this.bits.at(W.x, W.z), [W.x + a, W.y, W.z + s * 4.2], [W.x, y, W.z + s * 2.2], 0.75, wh, this.night ? [0.5, 0.6, 0.9] : undefined); this.solid.box(W.x, W.y - 0.2, W.z, 15, 1.4, 8, 0, CONC); this.solid.box(W.x + 11, W.y - 0.2, W.z + 6, 4, 3.2, 3, 0, lin('#c4343a'));
    this.anim = [...(this.anim ?? []), (t) => { const a = t * 0.05; spin.matrix.makeRotationZ(a).setPosition(W.x, y, W.z); for (let i = 0; i < 14; i++) { const b = a + i / 14 * Math.PI * 2; cab.setMatrixAt(i, m.makeTranslation(W.x + Math.cos(b) * R, y + Math.sin(b) * R, W.z)); } cab.instanceMatrix.needsUpdate = true; }]; for (let i = 0; i < 14; i++) cab.setMatrixAt(i, m.makeTranslation(W.x, y, W.z)); this.spin = spin;
  }
  bridge() {
    const { map, solid } = this, C = this.cells(260), wh = lin('#dfe3e6'), up = this.night ? [0.62, 0.72, 0.95] : undefined; for (const p of map.pillars) { solid.box(p.x, p.y - 7, p.z, p.w, p.h + 7, p.d, p.r, CONC); solid.box(p.x, p.y + p.h - 1.1, p.z, p.e.hw * 1.7, 1.2, 2.3, p.r, CONC, true); }
    const e = map.edges.find((q) => q.a.id === 'XW'), mid = (E) => { let b = 0; for (let i = 0; i < e.n; i++) if (Math.abs(-e.X[i] - E) < Math.abs(-e.X[b] - E)) b = i; return b; }; for (const E of [-118, 118]) { const i = mid(E), y = e.Y[i], x = e.X[i], z = e.Z[i], o = e.hw + 1.9, top = 76; for (const s of [1, -1]) { const zz = z + s * o; this.bar(C.at(x, z), [x, -8, zz], [x, top, z + s * 5.2], 2.6, wh, up); solid.box(x, -6, zz, 7, 6.4, 7, 0, CONC); } for (const h of [y - 3, y + 24, top - 2]) { const w = lerp(o, 5.2, (h + 8) / (top + 8)); this.bar(C.at(x, z), [x, h, z - w], [x, h, z + w], 1.7, wh, up); } this.flare(x, top + 1.8, z, '#ff2a2a', 3); for (const f of [1, -1]) for (let k = 0; k < 9; k++) { const j = mid(E + f * (16 + k * 12)); for (const s of [1, -1]) this.bar(C.at(x, z), [x, top - 3 - k * 2.4, z + s * 5.4], [e.X[j], e.Y[j] + 0.9, e.Z[j] - e.TX[j] * (e.hw + 0.3) * -s], 0.17, wh, up); } }
    C.done(this, this.plain, { cast: !this.night });
  }
  // The tower in the park, red and white, lit from below after dark.
  tower() {
    const T = this.map.mast, C = this.cells(260), M = C.at(T.x, T.z), red = lin('#d5402b'), wh = lin('#e9e6e0'), W = (h) => 1.5 + 8.5 * Math.pow(1 - h / 74, 1.9), P = (h, i) => { const w = W(h), [a, b] = [[1, 1], [-1, 1], [-1, -1], [1, -1]][i & 3]; return [T.x + a * w, T.y + h, T.z + b * w]; }, lit = (h) => (this.night ? [1.5, 0.62, 0.2].map((v) => v * lerp(1, 0.45, h / 100)) : undefined), H = [0, 8, 16, 23, 30, 36, 42, 48, 54, 60, 67, 74];
    for (let k = 0; k < H.length - 1; k++) { const a = H[k], b = H[k + 1], c = (k >> 1) % 2 ? wh : red, t = lerp(1.5, 0.4, k / 11); for (let i = 0; i < 4; i++) { this.bar(M, P(a, i), P(b, i), t, c, lit(a)); this.bar(M, P(a, i), P(b, i + 1), t * 0.45, c, lit(a)); this.bar(M, P(a, i + 1), P(b, i), t * 0.45, c, lit(a)); this.bar(M, P(b, i), P(b, i + 1), t * 0.55, c, lit(b)); } }
    this.solid.box(T.x, T.y + 40.5, T.z, 12, 4.6, 12, 0, wh); this.solid.box(T.x, T.y + 41.6, T.z, 12.2, 2.2, 12.2, 0, lin('#27323d')); this.solid.box(T.x, T.y + 72, T.z, 4.4, 3, 4.4, 0, wh); M.box(T.x, T.y + 75, T.z, 0.9, 13, 0.9, 0, red, false, lit(80)); M.box(T.x, T.y + 88, T.z, 0.45, 9, 0.45, 0, wh, false, lit(90)); for (const [a, b] of [[10, 10], [-10, 10], [-10, -10], [10, -10]]) this.solid.box(T.x + a, T.y - 0.4, T.z + b, 2.6, 1.8, 2.6, 0, CONC); this.flare(T.x, T.y + 97.5, T.z, '#ff2a2a', 3); for (const s of [1, -1]) { this.flare(T.x + 6.4 * s, T.y + 42.6, T.z, '#ffe2b0', 5); this.flare(T.x, T.y + 42.6, T.z + 6.4 * s, '#ffe2b0', 5); } C.done(this, this.plain, { cast: !this.night });
  }

  // ---------- traffic lights ----------
  signals() {
    const { map } = this, C = this.cells(230), DK = lin('#22252a'), POLE = lin('#8a8f94'), at = [], q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0); this.lampSets = [];
    for (const N of map.nodes) { if (!N.lights) continue; const set = { N, now: [-1, -1], at: [[], []] }; this.lampSets.push(set); for (const a of N.arms) {
      const e = a.e; if (e.deck && a.end === 0) continue; const across = Math.max(...N.arms.filter((b) => b.ax !== a.ax).map((b) => b.e.hw)), d = a.d, l = [d[1], -d[0]], P = (s, o) => [N.x - d[0] * s - l[0] * o, N.z - d[1] * s - l[1] * o], s0 = across + 2.6, w = e.hw, [px, pz] = P(s0, w + 2.6), ry = Math.atan2(d[0], d[1]), [hx, hz] = P(s0 - 0.1, w * 0.52), [mx, mz] = P(s0, (w + 2.6 + w * 0.5) / 2), M = C.at(px, pz); M.box(px, N.y, pz, 0.18, 6.1, 0.18, ry, POLE); M.box(mx, N.y + 5.75, mz, 2.6 + w * 0.5 + 0.2, 0.1, 0.1, ry, POLE, true); M.box(hx, N.y + 5.5, hz, 1.25, 0.46, 0.22, ry, DK, true); q.setFromAxisAngle(up, ry);
      // green on the left for the driver, as he looks at it; red on the right
      for (let k = 0; k < 3; k++) { const o = (1 - k) * 0.39, x = hx - l[0] * o + d[0] * 0.13, z = hz - l[1] * o + d[1] * 0.13; set.at[a.ax].push([at.length, k]); at.push(new THREE.Matrix4().compose(v.set(x, N.y + 5.73, z), q, one)); } } }
    C.done(this, this.plain, { far: 420 }); const g = new THREE.CircleGeometry(0.155, 14), M = this.bulbs = new THREE.InstancedMesh(g, this.mat(new THREE.MeshBasicMaterial({ toneMapped: true })), at.length); at.forEach((a, i) => { M.setMatrixAt(i, a); M.setColorAt(i, new THREE.Color(0, 0, 0)); }); M.computeBoundingSphere(); this.group.add(M);
  }
  showSignals(t) {
    const C = this.bulbCol ??= { off: [[0.01, 0.05, 0.035], [0.06, 0.04, 0.005], [0.07, 0.008, 0.008]].map((c) => new THREE.Color(...c)), on: [[0.1, 2.6, 1.5], [3, 1.7, 0.1], [3.2, 0.18, 0.12]].map((c) => new THREE.Color(...c)) }; let ch = false;
    for (const S of this.lampSets) for (const ax of [0, 1]) { const s = signal(S.N, ax, t); if (s === S.now[ax]) continue; S.now[ax] = s; ch = true; for (const [i, k] of S.at[ax]) this.bulbs.setColorAt(i, (k === 0 && s === 2) || (k === 1 && s === 1) || (k === 2 && s === 0) ? C.on[k] : C.off[k]); }
    if (ch) this.bulbs.instanceColor.needsUpdate = true;
  }

  // ---------- signs ----------
  boards() {
    const { map } = this, keys = Object.keys(TO), looks = [...new Set(keys.map((k) => TO[k].join('|')))], cols = 4, rows = Math.ceil((looks.length + 1) / cols), t = this.tex(canvas(cols * 256, rows * 128, (g) => {
      looks.forEach((L, k) => { const [jp, en, green] = L.split('|'), x = (k % cols) * 256, y = Math.floor(k / cols) * 128; g.fillStyle = green ? '#0b6b43' : '#1a4a97'; g.fillRect(x, y, 256, 128); g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(x + 7, y + 7, 242, 114); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = "400 46px 'FL Kanji','Hiragino Sans','Noto Sans JP',sans-serif"; g.fillText(jp, x + 128, y + 42); let s = 44; g.font = `700 ${s}px 'Barlow Condensed',sans-serif`; s = Math.min(s, s * 218 / g.measureText(en).width); g.font = `700 ${s}px 'Barlow Condensed',sans-serif`; g.fillText(en, x + 128, y + 92); });
      const k = looks.length, x = (k % cols) * 256, y = Math.floor(k / cols) * 128; g.fillStyle = '#c9161d'; g.fillRect(x, y, 256, 128); g.fillStyle = '#fff'; for (let i = 0; i < 2; i++) { const a = x + 34 + i * 116; g.beginPath(); g.moveTo(a, y + 64); g.lineTo(a + 52, y + 8); g.lineTo(a + 92, y + 8); g.lineTo(a + 40, y + 64); g.lineTo(a + 92, y + 120); g.lineTo(a + 52, y + 120); g.fill(); }
    }), false, 8), uv = (k, flip) => { const x = k % cols, y = Math.floor(k / cols), a = x / cols + 0.002, b = (x + 1) / cols - 0.002; return [flip ? b : a, 1 - (y + 1) / rows, flip ? a : b, 1 - y / rows]; }, S = this.cells(230), one = [1, 1, 1], back = lin('#8d9296'), POLE = lin('#8a8f94');
    // a board facing direction f, w wide and h high
    const board = (x, y, z, f, w, h, id, flip) => { const l = [f[1], -f[0]], P = (a, b, o) => [x + l[0] * a + f[0] * o, y + b, z + l[1] * a + f[1] * o]; S.at(x, z).quad(P(-w / 2, 0, 0.05), P(w / 2, 0, 0.05), P(w / 2, h, 0.05), P(-w / 2, h, 0.05), one, uv(id, flip), this.glow(x, y, z)); this.bits.at(x, z).quad(P(w / 2, 0, 0.02), P(-w / 2, 0, 0.02), P(-w / 2, h, 0.02), P(w / 2, h, 0.02), back); };
    for (const N of map.nodes) for (const a of N.arms) { const e = a.e, far = (a.end ? e.a : e.b).id, L = TO[`${N.id}>${far}`]; if (!L) continue; const id = looks.indexOf(L.join('|')), i = a.end ? e.n - 1 : 0, d = a.d, l = [d[1], -d[0]], s = N.deck ? 9 : 5, o = e.hw + (e.deck ? 0.6 : e.R.walk ? 1.2 : 2.4), x = e.X[i] + d[0] * s + l[0] * o, z = e.Z[i] + d[1] * s + l[1] * o, y = N.y + (N.deck ? 0.6 : 0); for (const k of [-1, 1]) this.solid.box(x + l[0] * k * 0.9, y - 0.6, z + l[1] * k * 0.9, 0.1, 4.5, 0.1, 0, POLE); board(x, y + 2.35, z, [-d[0], -d[1]], 2.9, 1.45, id); }
    // gantries over the loop ahead of the two ways off
    for (const [id, key] of [['XN', 'XN>c13'], ['XS', 'XS>c40']]) { const a = map.node[id].arms.find((b) => b.e.kind === 'exp' && b.end === 1), e = a.e, i = e.n - 1 - Math.round(70 / e.step), x = e.X[i], y = e.Y[i], z = e.Z[i], T = [e.TX[i], e.TZ[i]], l = [T[1], -T[0]], ry = Math.atan2(T[0], T[1]); for (const s of [1, -1]) this.solid.box(x + l[0] * s * (e.hw + 0.5), y, z + l[1] * s * (e.hw + 0.5), 0.4, 7.6, 0.4, ry, POLE); this.solid.box(x, y + 7.3, z, e.hw * 2 + 1.4, 0.35, 0.35, ry, POLE, true); board(x + l[0] * 4.6, y + 5.6, z + l[1] * 4.6, [-T[0], -T[1]], 4.6, 2.3, looks.indexOf(TO[key].join('|'))); this.flare(x + l[0] * 4.6 - T[0], y + 8.3, z + l[1] * 4.6 - T[1], '#ffffff', 2); }
    // arrows round the outside of the tight bends
    const ch = looks.length; for (const e of map.edges) if (e.kind === 'touge') for (let i = 3, n = 0; i < e.n - 3; i++) { if (Math.abs(e.K[i]) < 1 / 48) continue; if (n++ % 2) continue; const s = e.K[i] > 0 ? -1 : 1, o = (e.hw + 1.35) * s, x = e.X[i] + e.TZ[i] * o, z = e.Z[i] - e.TX[i] * o, dir = (n >> 1) % 2 ? 1 : -1, f = [-e.TX[i] * dir - e.TZ[i] * s * 0.7, -e.TZ[i] * dir + e.TX[i] * s * 0.7], q = Math.hypot(...f), left = e.K[i] * dir > 0; board(x, e.Y[i] + 0.95, z, [f[0] / q, f[1] / q], 1.5, 0.75, ch, !left); this.solid.box(x, e.Y[i] - 0.4, z, 0.09, 1.7, 0.09, 0, POLE); }
    S.done(this, this.surface({ p: { map: t, vertexColors: true, ...(this.night ? { emissive: '#fff', emissiveMap: t, emissiveIntensity: 0.16 } : {}) }, grime: 0.2 }), { recv: false, far: 380 });
    // a gate over the start of the mountain road
    { const e = map.edges.find((q) => q.a.id === 'F' && q.b.id === 'S'), i = 8, x = e.X[i], y = e.Y[i], z = e.Z[i], T = [e.TX[i], e.TZ[i]], l = [T[1], -T[0]], ry = Math.atan2(...T), R = lin('#c22a1e'), K = lin('#1c1a1c'), h = 7.6, o = e.hw + 2.1, up = this.night ? [0.7, 0.35, 0.2] : undefined; for (const s of [1, -1]) { this.solid.box(x + l[0] * s * o, y - 0.6, z + l[1] * s * o, 0.62, h + 0.6, 0.62, ry, R, false, up); this.solid.box(x + l[0] * s * o, y - 0.6, z + l[1] * s * o, 0.95, 1.2, 0.95, ry, K); } this.solid.box(x, y + h - 1.5, z, o * 2 + 1, 0.5, 0.42, ry, R, true, up); this.solid.box(x, y + h, z, o * 2 + 3.6, 0.55, 0.7, ry, R, true, up); this.solid.box(x, y + h + 0.55, z, o * 2 + 4.4, 0.34, 0.95, ry, K, true); }
    // the stunt ramps
    const W = this.cells(300), wood = lin('#c98b2f'), edge = lin('#17181a'); for (const k of map.ramps) { const M = W.at(k.x, k.z), n = 7, l = [k.c, -k.s], H = (u) => k.h * u * u * (1.6 - 0.6 * u), P = (u, o, h) => [k.x + k.s * u * k.len + l[0] * o, k.y + h, k.z + k.c * u * k.len + l[1] * o], w = k.w / 2; for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, c = i % 2 ? edge : wood, g = this.glow(...P(a, 0, 1)); M.quad(P(a, -w, H(a) + 0.02), P(b, -w, H(b) + 0.02), P(b, w, H(b) + 0.02), P(a, w, H(a) + 0.02), c, undefined, g); for (const s of [1, -1]) { const q = [P(a, w * s, -0.5), P(b, w * s, -0.5), P(b, w * s, H(b) + 0.02), P(a, w * s, H(a) + 0.02)]; M.quad(...(s > 0 ? [q[1], q[0], q[3], q[2]] : q), wood, undefined, g); } } M.quad(P(1, w, -0.5), P(1, -w, -0.5), P(1, -w, k.h), P(1, w, k.h), edge); } W.done(this, this.plain, { cast: !this.night });
  }

  // ---------- trees ----------
  greenery() {
    const { map, q, rnd: r } = this, S = { jac: [0.34, 0.62], isl1: [1.3, 2.2], firA: [0.7, 1.15], firB: [0.8, 1.3] }, by = {}, put = (t, lo, hi) => { const k = this.plants[t.kind] ? t.kind : t.kind === 'isl1' ? 'jac' : 'firA'; if (k !== t.kind) [lo, hi] = S[k]; (by[k] ??= []).push([t.x, t.y - 0.1, t.z, lerp(lo, hi, t.s), 0.84 + r() * 0.3, 0.92 + r() * 0.18]); };
    map.grown = Math.floor(map.trees.length * Math.min(1, q.trees * 0.9 + 0.1)); for (const t of map.trees) if (t.k < map.grown) put(t, ...S[t.kind]); for (const t of map.garden) put(t, t.kind === 'jac' ? 0.4 : 1.6, t.kind === 'jac' ? 0.62 : 2.2); for (const t of map.street) put(t, 0.23, 0.3);
    this.within(1150, () => { for (const [k, L] of Object.entries(by)) addPlants(this, k, L, { chunk: 290, cast: q.std }); });
    // bushes, and rocks at the foot of slopes
    const L = [], B = [], E = map.edges.filter((e) => ['touge', 'coast', 'rural'].includes(e.kind)); for (let k = 0; k < 1500 * q.trees; k++) { const e = E[Math.floor(r() * E.length)], i = Math.floor(r() * e.n), s = r() < 0.5 ? 1 : -1, o = (e.hw + e.side[s > 0 ? 0 : 1].reach[i] * (0.55 + r() * 0.5) + r() * r() * 24) * s, x = e.X[i] + e.TZ[i] * o, z = e.Z[i] - e.TX[i] * o; if (map.inside(x, z, -2.2) || shore(-x, z) < 9) continue; const y = map.under(x, z, land(-x, z) + 1, {}).h; if (r() < 0.93) L.push([x, y, z, 0.45 + r() * 0.7, 0.84 + r() * 0.3, 1]); else B.push({ x, y, z }); }
    for (let k = 0; k < 90; k++) { const G = map.parks[0].kind === 'green' ? map.parks[0] : map.parks[1], e = lerp(G.e0 + 2, G.e1 - 2, r()), n = r() < 0.5 ? (r() < 0.5 ? G.n0 + 2 : G.n1 - 2) : lerp(G.n0 + 2, G.n1 - 2, r()); L.push([-e, map.floor(-e, n, {}).h, n, 0.4 + r() * 0.35, 1, 1]); } this.within(300, () => addPlants(this, 'luc', L, { chunk: 170, cast: false })); this.within(500, () => boulders(this, B, rockMat(this, 'rock_c', 0.34, { tint: [0.85, 0.88, 0.8] }), () => 0.5 + r() * r() * 1.9));
  }

  // ---------- sea ----------
  water() {
    const g = new THREE.PlaneGeometry(12000, 12000), e = this.e; g.rotateX(-Math.PI / 2); let m; if (this.q.std) {
      const N = 256, D = new Uint8Array(N * N * 4), r = rng(5), H = new Float32Array(N * N), K = Array.from({ length: 26 }, (_, i) => { const f = 2 + Math.floor(i / 3), a = r() * 6.283; return [Math.round(Math.cos(a) * f), Math.round(Math.sin(a) * f), r() * 6.283, 1 / Math.pow(f, 1.15)]; }); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let h = 0; for (const [a, b, p, k] of K) h += Math.sin((a * x + b * y) / N * 6.28318 + p) * k; H[y * N + x] = h; } for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4, a = H[y * N + (x + 1) % N] - H[y * N + (x + N - 1) % N], b = H[((y + 1) % N) * N + x] - H[((y + N - 1) % N) * N + x]; D[i] = clamp(128 - a * 210, 0, 255); D[i + 1] = clamp(128 - b * 210, 0, 255); D[i + 2] = 255; D[i + 3] = 255; }
      const t = new THREE.DataTexture(D, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; this.texs.push(t); const T = { value: 0 }; m = new THREE.MeshStandardMaterial({ color: this.night ? '#07141f' : e.rain || e.mist ? '#33474f' : '#17455a', roughness: this.night ? 0.2 : 0.13, metalness: 0, envMapIntensity: 1.1 });
      m.onBeforeCompile = (s) => { s.uniforms.tR = { value: t }; s.uniforms.T = T; s.vertexShader = 'varying vec2 vWp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = position.xz;'); s.fragmentShader = 'varying vec2 vWp; uniform sampler2D tR; uniform float T;\n' + s.fragmentShader.replace('#include <normal_fragment_maps>', 'vec2 rp = texture2D(tR, vWp*.021 + T*vec2(.006, .004)).xy + texture2D(tR, vWp.yx*.067 - T*vec2(.013, .008)).xy - 1.; float far = 1./(1. + length(vViewPosition)*.0035); normal = normalize(normal + (viewMatrix*vec4(rp.x, 0., rp.y, 0.)).xyz*.42*far);'); }; m.customProgramCacheKey = () => 'sea'; this.anim = [...(this.anim ?? []), (v) => { T.value = v % 6000; }];
    } else m = new THREE.MeshLambertMaterial({ color: this.night ? '#0a1826' : '#2f6076' });
    this.add(g, this.mat(m), { recv: false });
    const h = new THREE.CylinderGeometry(5200, 5200, 1200, 40, 12, true), a = h.attributes.position, A = new Float32Array(a.count); for (let i = 0; i < a.count; i++) A[i] = 0.94 * smooth(e.mist ? 600 : 420, e.mist ? 100 : 20, a.getY(i)) ** 1.6; h.setAttribute('al', new THREE.BufferAttribute(A, 1));
    const k = this.mat(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, uniforms: { col: { value: this.fog.color } }, vertexShader: 'attribute float al; varying float vA; void main(){ vA = al; vec3 p = position + cameraPosition; gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.); }', fragmentShader: 'varying float vA; uniform vec3 col; void main(){ gl_FragColor = vec4(col, vA); #include <colorspace_fragment>\n}'.replace('; #include', ';\n#include') })), o = this.add(h, k, { recv: false, order: -1 }); o.frustumCulled = false;
  }

  buildAir() {
    if (this.e.air !== 'rain') return super.buildAir(); const N = Math.round(1500 * (this.q.air ?? 1)), g = new THREE.BufferGeometry(), p = [], r = rng(3); for (let i = 0; i < N; i++) p.push(r(), r(), r()); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const m = this.mat(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, eye: { value: new THREE.Vector3() }, H: { value: 800 }, col: { value: new THREE.Color(...(this.night ? [0.42, 0.44, 0.52] : [0.78, 0.82, 0.88])) } }, vertexShader: 'uniform float t, H; uniform vec3 eye; varying float vA; void main(){ vec3 B = vec3(34., 16., 34.); vec3 q = position*B; q.y -= t*(13. + 4.*position.x); q.x += t*1.2; q = mod(q - eye + B*.5, B) - B*.5 + eye; vec4 mv = viewMatrix*vec4(q, 1.); float d = -mv.z; vA = smoothstep(.8, 3., d)*(1. - smoothstep(10., 17., d)); gl_Position = projectionMatrix*mv; gl_PointSize = clamp(.62*H*projectionMatrix[1][1]*.5/max(d, .5), 2., 130.); }', fragmentShader: 'varying float vA; uniform vec3 col; void main(){ vec2 d = gl_PointCoord - .5; float w = 1. - smoothstep(.008, .022, abs(d.x + d.y*.05)); gl_FragColor = vec4(col, w*vA*.42*(1. - abs(d.y)*1.6)); if (gl_FragColor.a < .01) discard;\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
    const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 6; this.group.add(o); this.air = m;
  }
  update(dt, cam, focus, H) {
    super.update(dt, cam, focus, H); if (this.shR) this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 330); this.showSignals(this.map.time ?? this.t); const c = cam.position; if ((this.tock = (this.tock ?? 0) + 1) % 6 === 1) for (const k of this.culls) { const dx = k[1] - c.x, dz = k[2] - c.z; k[0].visible = dx * dx + dz * dz < k[3] * k[3]; }
  }
}
