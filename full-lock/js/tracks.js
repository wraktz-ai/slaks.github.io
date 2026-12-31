// Courses. Each one is drawn as straights and constant-radius bends, then closed, smoothed and sampled.
//
// seg:  [length] straight, or [radius, degrees] bend (positive = left). Straights stretch slightly so the loop closes.
// w:    half the road width. verge: [left, right] distance from road edge to barrier.
// elev: [fraction of the lap, height] knots, joined smoothly around the loop.
import { clamp, lerp, smooth, TAU, rad, wrapPi } from './util.js';
import { LAMPS } from './lotplan.js';
import { ROAM } from './roamplan.js';

export const TRACKS = [
  { id: 'park', name: 'Drift Park', place: 'Practice lot, Fukushima', kind: 'Practice', env: 'park', w: 9.5, verge: [7, 7], off: 0.95, laps: 3,
    seg: [[90], [32, 180], [38], [30, -90], [20], [26, 180], [60], [34, 90]], elev: [[0, 0]] },
  { id: 'minami', name: 'Minami Circuit', place: 'Mountain circuit, Japan', kind: 'Circuit', env: 'day', w: 6.8, verge: [7, 7], off: 0.55, laps: 3,
    seg: [[150], [30, 95], [35], [60, 60], [30], [24, -120], [45], [36, 150], [70], [48, -55], [25], [28, 130], [60], [70, -60], [40], [40, 160]], elev: [[0, 0], [0.14, 3], [0.35, 9], [0.55, 5], [0.75, 1], [0.9, -1]] },
  { id: 'sakura', name: 'Sakura Pass', place: 'Touge, Gunma', kind: 'Touge', env: 'sakura', w: 5.9, verge: [1.3, 1.3], off: 0.7, laps: 2,
    seg: [[110], [48, 65], [40], [40, -105], [60], [20, 172], [62], [20, -172], [62], [20, 172], [70], [30, -95], [45], [75, 70], [70], [60, 60], [40], [45, -70], [35], [34, 120], [120], [90, 45], [60], [55, -58], [50], [38, 156]], elev: [[0, 0], [0.12, 4], [0.38, 30], [0.52, 40], [0.7, 26], [0.88, 7]] },
  { id: 'harbor', name: 'Harbor Nights', place: 'Container docks, Yokohama', kind: 'Street', env: 'harbor', w: 7, verge: [1.8, 1.8], off: 0.9, laps: 3,
    seg: [[150], [20, 90], [60], [18, 90], [48], [18, -90], [40], [18, -90], [70], [22, 90], [40], [30, 90], [80], [60, -40], [40], [60, 40], [40], [16, 90], [55], [20, -90], [45], [20, 90], [70], [26, 90]], elev: [[0, 0]] },
  { id: 'neon', name: 'Neon City', place: 'Expressway loop, Tokyo', kind: 'Street', env: 'neon', w: 7.6, verge: [1.2, 1.2], off: 0.9, laps: 3,
    seg: [[260], [60, 90], [120], [45, -60], [60], [38, 90], [90], [80, 60], [140], [28, 90], [60], [30, -90], [50], [36, 90], [110], [120, -45], [80], [55, 135]], elev: [[0, 0], [0.18, 7], [0.36, 7], [0.5, 1], [0.7, 0], [0.85, 4]] },
  { id: 'canyon', name: 'Mojave Canyon', place: 'Desert highway, California', kind: 'Highway', env: 'canyon', w: 7.2, verge: [4.5, 4.5], off: 0.5, laps: 2,
    seg: [[300], [110, 70], [80], [70, -80], [60], [55, 110], [130], [130, 60], [90], [60, -95], [70], [50, 120], [160], [100, -50], [80], [75, 90], [100], [90, 135]], elev: [[0, 0], [0.15, 8], [0.3, 20], [0.45, 14], [0.6, 24], [0.8, 8]] },
  { id: 'snow', name: 'Hokkaido Snow', place: 'Snow pass, Hokkaido', kind: 'Snow', env: 'snow', w: 6.6, verge: [2, 2], off: 0.8, grip: 0.56, laps: 2,
    seg: [[130], [50, 80], [50], [40, -90], [40], [34, 140], [60], [45, -75], [45], [30, 150], [70], [70, -60], [50], [44, 95], [60], [80, 120]], elev: [[0, 0], [0.2, 6], [0.45, 17], [0.65, 10], [0.85, 2]] },
];

const STEP = 2;
// The drag strip is one open straight: `open` gives the metres behind and ahead of the start line.
export const STRIP = { id: 'strip', name: 'Kaminari Dragway', place: 'Dead-straight quarter mile, Ibaraki', kind: 'Drag strip', env: 'strip', w: 7.6, verge: [0.9, 0.9], off: 0.9, laps: 1, drag: 1, open: [96, 1560] };
// Where car meets are held: an open parking area. `ring` is the lane round it: centre x and z, half sizes, radius of the corners.
export const MEET = { id: 'meet', name: 'Kaminari Parking', place: 'Rest area under the bay expressway, Yokohama', kind: 'Car meet', env: 'meet', w: 5, verge: [25, 25], off: 1, laps: 1, ring: [1.5, 0, 15.5, 50.5, 11], lot: { lamps: LAMPS } };

// A wide open test site, see labplan.js.
export const LAB = { id: 'lab', name: 'Crash lab', place: 'Proving ground, Hokkaido', kind: 'Test site', env: 'lab', w: 5, verge: [60, 60], off: 1, laps: 1, ring: [48, -14, 166, 146, 30], lot: { lamps: [] } };

export class Track {
  constructor(def, reverse = false) {
    if (reverse) def = { ...def, reverse: true, seg: [def.seg[0], ...def.seg.slice(1).reverse().map((s) => (s.length > 1 ? [s[0], -s[1]] : s))], elev: def.elev.map(([f, h]) => [f ? 1 - f : 0, h]).sort((a, b) => a[0] - b[0]), verge: [def.verge[1], def.verge[0]] };
    if (def.open) { this.straight(def); return; } if (def.ring) { this.round(def); return; } if (def.points) { this.along(def); return; }
    this.def = def; const { segs, len } = close(def.seg), lead = segs[0].len * 0.55; // the line sits just past the middle of the first straight
    segs.push({ len: lead, k: 0 }); segs[0] = { ...segs[0], len: segs[0].len - lead };
    // curvature every metre, eased so bends tighten progressively
    const M = Math.round(len), k = new Float64Array(M); let i = 0, at = 0;
    for (const s of segs) { const end = at + s.len; for (; i < M && i + 0.5 < end; i++) k[i] = s.k; at = end; }
    const target = segs.reduce((a, s) => a + s.k * s.len, 0); let ks = blur(blur(k, 9), 9); const sum = ks.reduce((a, b) => a + b, 0); ks = ks.map((v) => v + (target - sum) / M);
    let x = 0, z = 0, h = 0; const P = [[0, 0]]; for (let j = 0; j < M; j++) { const m = h + ks[j] / 2; x += Math.sin(m); z += Math.cos(m); h += ks[j]; P.push([x, z]); }
    const ex = P[M][0], ez = P[M][1]; for (let j = 0; j <= M; j++) { P[j][0] -= ex * j / M; P[j][1] -= ez * j / M; } this.gap = Math.hypot(ex, ez);
    let total = 0; const cum = [0]; for (let j = 1; j <= M; j++) cum.push(total += Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]));
    const n = this.n = Math.round(total / STEP), st = this.step = total / n; this.len = total;
    const mk = () => new Float32Array(n); Object.assign(this, { X: mk(), Z: mk(), Y: mk(), TX: mk(), TZ: mk(), K: mk(), SL: mk(), WL: mk(), WR: mk(), HL: mk(), BK: mk() });
    for (let q = 0, j = 0; q < n; q++) { const s = q * st; while (cum[j + 1] < s) j++; const f = (s - cum[j]) / (cum[j + 1] - cum[j]); this.X[q] = lerp(P[j][0], P[j + 1][0], f); this.Z[q] = lerp(P[j][1], P[j + 1][1], f); }
    const mx = (Math.min(...this.X) + Math.max(...this.X)) / 2, mz = (Math.min(...this.Z) + Math.max(...this.Z)) / 2; for (let q = 0; q < n; q++) { this.X[q] -= mx; this.Z[q] -= mz; }
    for (let q = 0; q < n; q++) { const a = (q + n - 1) % n, b = (q + 1) % n, dx = this.X[b] - this.X[a], dz = this.Z[b] - this.Z[a], l = Math.hypot(dx, dz); this.TX[q] = dx / l; this.TZ[q] = dz / l; }
    for (let q = 0; q < n; q++) { const a = (q + n - 1) % n, b = (q + 1) % n; this.K[q] = wrapPi(Math.atan2(this.TX[b], this.TZ[b]) - Math.atan2(this.TX[a], this.TZ[a])) / (2 * st); }
    this.heights(def.elev); const [vl, vr] = def.verge; this.w = def.w;
    for (let q = 0; q < n; q++) { this.HL[q] = def.w; this.WL[q] = def.w + vl; this.WR[q] = def.w + vr; this.SL[q] = (this.Y[(q + 1) % n] - this.Y[(q + n - 1) % n]) / (2 * st); }
    this.findCorners(); this.grip = def.grip ?? 1;
  }
  // Samples run forward from the start line to the far end; those before the line sit at the back of the list, so index -1 is still one step behind.
  straight(def) {
    const [back, on] = def.open.map((v) => Math.round(v / STEP)), n = this.n = back + on, z = (q) => (q < on ? q : q - n) * STEP; this.def = def; this.step = STEP; this.len = n * STEP; this.open = [-back, on - 1]; this.gap = 0; this.w = def.w; this.grip = def.grip ?? 1; this.corners = [];
    const mk = (f) => Float32Array.from({ length: n }, (_, q) => f(q)), O = () => 0; Object.assign(this, { X: mk(O), Z: mk(z), Y: mk(O), TX: mk(O), TZ: mk(() => 1), K: mk(O), SL: mk(O), BK: mk(O), HL: mk(() => def.w), WL: mk(() => def.w + def.verge[0]), WR: mk(() => def.w + def.verge[1]) });
  }
  // An exact rounded rectangle, driven with its middle on the left. It starts half-way up the right side.
  round(def) {
    const [cx, cz, a, b, r] = def.ring, A = 2 * (a - r), B = 2 * (b - r), Q = Math.PI / 2, arc = r * Q, len = 2 * (A + B) + 4 * arc, n = this.n = Math.round(len / STEP), st = this.step = len / n, mk = () => new Float32Array(n); this.def = def; this.len = len; this.gap = 0; this.w = def.w; this.grip = def.grip ?? 1; this.corners = [];
    Object.assign(this, { X: mk(), Z: mk(), Y: mk(), TX: mk(), TZ: mk(), K: mk(), SL: mk(), BK: mk(), HL: mk().fill(def.w), WL: mk().fill(def.w + def.verge[0]), WR: mk().fill(def.w + def.verge[1]) });
    const legs = [[0, B / 2], [1, arc], [0, A], [1, arc], [0, B], [1, arc], [0, A], [1, arc], [0, B / 2]]; let x = cx - a, z = cz, h = 0, k = 0, at = 0;
    for (let q = 0; q < n; q++) { const s = q * st; while (s - at > legs[k][1] + 1e-6) { const [bend, l] = legs[k]; if (bend) { x += r * (Math.cos(h) - Math.cos(h + Q)); z += r * (Math.sin(h + Q) - Math.sin(h)); h += Q; } else { x += Math.sin(h) * l; z += Math.cos(h) * l; } at += l; k++; } const d = s - at, bend = legs[k][0], g = h + (bend ? d / r : 0); this.X[q] = x + (bend ? r * (Math.cos(h) - Math.cos(g)) : Math.sin(h) * d); this.Z[q] = z + (bend ? r * (Math.sin(g) - Math.sin(h)) : Math.cos(h) * d); this.TX[q] = Math.sin(g); this.TZ[q] = Math.cos(g); this.K[q] = bend / r; }
  }
  // Any line through the world, given as points [x, z, height, half width] about a step apart. ends: it does not close.
  along(def) {
    const P = def.points, n = this.n = P.length, mk = (f) => Float32Array.from({ length: n }, (_, q) => f(q)), E = this.ends = !!def.ends, a = (q) => (E ? Math.max(0, q - 1) : (q + n - 1) % n), b = (q) => (E ? Math.min(n - 1, q + 1) : (q + 1) % n); let len = 0; for (let q = 0; q < (E ? n - 1 : n); q++) len += Math.hypot(P[(q + 1) % n][0] - P[q][0], P[(q + 1) % n][1] - P[q][1]);
    this.def = def; this.len = len; this.step = len / (E ? n - 1 : n); this.gap = 0; this.grip = def.grip ?? 1; Object.assign(this, { X: mk((q) => P[q][0]), Z: mk((q) => P[q][1]), Y: mk((q) => P[q][2]), HL: mk((q) => P[q][3]), WL: mk((q) => P[q][3] + 1), WR: mk((q) => P[q][3] + 1), BK: mk(() => 0) }); const D = (q) => { const x = this.X[b(q)] - this.X[a(q)], z = this.Z[b(q)] - this.Z[a(q)], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
    this.TX = mk((q) => D(q)[0]); this.TZ = mk((q) => D(q)[1]); this.K = mk((q) => wrapPi(Math.atan2(this.TX[b(q)], this.TZ[b(q)]) - Math.atan2(this.TX[a(q)], this.TZ[a(q)])) / (2 * this.step)); this.SL = mk((q) => (this.Y[b(q)] - this.Y[a(q)]) / (2 * this.step)); this.w = Math.max(...this.HL); this.findCorners();
  }
  heights(kn) {
    const n = this.n; if (kn.length < 2) return; const K = [...kn, [1 + kn[0][0], kn[0][1]]], raw = new Float64Array(n);
    for (let q = 0, j = 0; q < n; q++) { const f = q / n; while (f > K[j + 1][0]) j++; raw[q] = lerp(K[j][1], K[j + 1][1], (f - K[j][0]) / (K[j + 1][0] - K[j][0])); }
    const w = Math.round(45 / this.step), s = blur(blur(raw, w), w); for (let q = 0; q < n; q++) this.Y[q] = s[q];
  }
  // Bends worth talking about: used for scoring, clipping points and warning signs.
  findCorners() {
    const { n, K, step } = this, on = (q) => Math.abs(K[(q + n) % n]) > 1 / 130, list = []; let q0 = 0; while (on(q0) && q0 < n) q0++;
    for (let i = q0; i < q0 + n; i++) if (on(i)) { let j = i, turn = 0, best = 0, apex = i; const d = Math.sign(K[i % n]); while (on(j) && Math.sign(K[j % n]) === d) { const v = Math.abs(K[j % n]); turn += v * step; if (v > best) { best = v; } j++; } apex = Math.round((i + j) / 2); if (turn > 0.45) list.push({ i0: i % n, i1: j % n, apex: apex % n, dir: d, R: 1 / best, turn, s0: (i % n) * step, len: (j - i) * step }); i = j - 1; }
    this.corners = list.sort((a, b) => a.i0 - b.i0);
  }
  idx(i) { return this.ends ? clamp(i, 0, this.n - 1) : ((i % this.n) + this.n) % this.n; }
  // Finds the nearest point on the centre line. Pass last frame's result back in as q to search only nearby.
  locate(x, z, q = {}, wide = false) {
    const { X, Z, n } = this; let bi = q.i ?? -1, bd = 1e12;
    if (bi < 0 || wide) { for (let i = 0; i < n; i += 3) { const d = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } } }
    bd = 1e12; const c = bi, R = 7; for (let j = c - R; j <= c + R; j++) { const i = this.idx(j), d = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    if (Math.abs(bi - c) >= R && Math.abs(bi - c) < n - R && !(q.d > 1)) { q.i = bi; q.d = (q.d ?? 0) + 1; return this.locate(x, z, q); }
    let tx = this.TX[bi], tz = this.TZ[bi]; const f = ((x - X[bi]) * tx + (z - Z[bi]) * tz) / this.step;
    q.i = bi; q.d = 0; this.fill(q, bi + f); q.lat = (x - q.x) * q.tz - (z - q.z) * q.tx; return q;
  }
  // Interpolated centre-line data at a fractional index.
  fill(q, fi) {
    const g = this.ends ? clamp(fi, 0, this.n - 1) : fi, a = this.idx(Math.floor(g)), b = this.idx(a + 1), f = g - Math.floor(g), L = (A) => A[a] + (A[b] - A[a]) * f;
    q.fi = fi; q.i = a; q.s = ((fi * this.step) % this.len + this.len) % this.len; q.x = L(this.X); q.z = L(this.Z); q.y = L(this.Y); let tx = L(this.TX), tz = L(this.TZ); const l = Math.hypot(tx, tz) || 1; q.tx = tx / l; q.tz = tz / l;
    q.k = L(this.K); q.slope = L(this.SL); q.wl = L(this.WL); q.wr = L(this.WR); q.hw = L(this.HL); return q;
  }
  at(s, q = {}) { return this.fill(q, s / this.step); }
  // Point beside the road: lateral offset is positive to the left.
  offset(q, lat, out = {}) { out.x = q.x + q.tz * lat; out.z = q.z - q.tx * lat; out.y = q.y; return out; }

  // Line of least curvature between the road edges (out-in-out), as lateral offsets from the centre.
  racingLine(margin = 1.5) {
    const { n, X, Z, TX, TZ, HL } = this, e = new Float64Array(n);
    for (const [h, its] of [[16, 60], [8, 90], [4, 120], [2, 60]]) for (let it = 0; it < its; it++) for (let j = 0; j < n; j++) {
      const i = it & 1 ? n - 1 - j : j, lim = HL[i] - margin; let gx = 0, gz = 0;
      for (const [o, w] of [[-2, -1 / 6], [-1, 4 / 6], [1, 4 / 6], [2, -1 / 6]]) { const q = this.idx(i + o * h), c = X[q] + TZ[q] * e[q], d = Z[q] - TX[q] * e[q]; gx += w * c; gz += w * d; }
      e[i] = clamp(e[i] + ((gx - X[i]) * TZ[i] - (gz - Z[i]) * TX[i] - e[i]) * 0.7, -lim, lim);
    }
    return Float32Array.from(blur(blur(e, 3), 3));
  }
  // Curvature of an offset line, for working out cornering speeds.
  lineCurvature(e) {
    const { n, X, Z, TX, TZ } = this, h = 4, out = new Float32Array(n), p = (i) => { i = this.idx(i); return [X[i] + TZ[i] * e[i], Z[i] - TX[i] * e[i]]; };
    for (let i = 0; i < n; i++) { const a = p(i - h), b = p(i), c = p(i + h), d1 = Math.atan2(b[0] - a[0], b[1] - a[1]), d2 = Math.atan2(c[0] - b[0], c[1] - b[1]); out[i] = wrapPi(d2 - d1) / ((Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1])) / 2); }
    if (this.ends) for (let i = 0; i < 12; i++) out[i] = out[n - 1 - i] = 0; return Float32Array.from(blur(out, 2));
  }
  // Fastest safe speed at every point given cornering, braking and engine limits (m/s, m/s²).
  speedProfile(k, { ay = 9, brake = 8, acc = (v) => 5, top = 90 }) {
    const { n, step } = this, v = new Float32Array(n), open = !!this.def.points; for (let i = 0; i < n; i++) v[i] = Math.min(top, Math.sqrt(ay / Math.max(Math.abs(k[i]), 1e-4)));
    // The roads of the open world are steep and tighten slowly: braking takes longer downhill, and less of it is left while turning.
    const stop = (i, u) => (open ? Math.max(1.4, brake * Math.sqrt(Math.max(0, 1 - (u * u * Math.abs(k[i]) / (ay * 1.08)) ** 2)) + 9.8 * this.SL[i]) : brake);
    for (let pass = 0; pass < 2; pass++) for (let i = n - 1; i >= 0; i--) { const b = v[(i + 1) % n]; v[i] = Math.min(v[i], Math.sqrt(b * b + 2 * stop(i, b) * step)); }
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { const a = v[(i + n - 1) % n]; v[i] = Math.min(v[i], Math.sqrt(a * a + 2 * acc(a) * step)); }
    return v;
  }
}

function blur(a, r) { const n = a.length, o = new Float64Array(n); let s = 0; for (let i = -r; i <= r; i++) s += a[((i % n) + n) % n]; for (let i = 0; i < n; i++) { o[i] = s / (2 * r + 1); s += a[(i + r + 1) % n] - a[((i - r) % n + n) % n]; } return o; }

// Adjusts the straights by the smallest amount that brings the lap back to its start.
function close(seg) {
  const S = seg.map((s) => (s.length === 1 ? { len: s[0], k: 0, base: s[0] } : { len: s[0] * rad(Math.abs(s[1])), k: Math.sign(s[1]) / s[0] }));
  for (let it = 0; it < 60; it++) {
    let x = 0, z = 0, h = 0; const dirs = [];
    for (const s of S) { if (!s.k) { dirs.push([Math.sin(h), Math.cos(h), s]); x += Math.sin(h) * s.len; z += Math.cos(h) * s.len; } else { const a = s.k * s.len; x += (Math.cos(h) - Math.cos(h + a)) / s.k; z += (Math.sin(h + a) - Math.sin(h)) / s.k; h += a; } }
    if (Math.hypot(x, z) < 1e-6) break;
    const free = dirs.filter(([dx, dz, s]) => s.len > s.base * 0.35 + 0.01 || dx * x + dz * z < 0); let a = 0, b = 0, c = 0; for (const [dx, dz, s] of free) { const w = s.base; a += dx * dx * w; b += dx * dz * w; c += dz * dz * w; }
    const det = a * c - b * b || 1e-9, lx = (c * x - b * z) / det, lz = (a * z - b * x) / det; for (const [dx, dz, s] of free) s.len = Math.max(s.base * 0.35, s.len - (dx * lx + dz * lz) * s.base);
  }
  return { segs: S, len: S.reduce((a, s) => a + s.len, 0), turn: S.reduce((a, s) => a + s.k * s.len, 0) };
}
export const trackById = Object.fromEntries([...TRACKS, STRIP, MEET, LAB, ROAM].map((t) => [t.id, t]));
