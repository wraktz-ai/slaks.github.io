// The driver's own arms in a headset: gloves with fingers that bend, and the sleeves of a racing suit up to the shoulder.
//
// In the car the hands hold the wheel, and the elbows follow from where the shoulders and the hands are. In the menus there are only gloves.
// The hand is the generic hand of the WebXR Input Profiles (MIT licence), in tex/hand.bin. Only a right one is stored, the left is its mirror image.
import * as THREE from '../vendor/three.module.min.js';
import { rgb } from './carbody.js';
import { LIGHT, leather } from './cockpit.js';
import { mesh, clamp, damp, lerp, smooth, wrapPi } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), AX = V(1, 0, 0), AY = V(0, 1, 0), AZ = V(0, 0, 1), PI = Math.PI;
// joints in the order of the WebXR standard: wrist, thumb (4), then index, middle, ring and little finger (5 each)
const PAR = [-1, 0, 1, 2, 3, 0, 5, 6, 7, 8, 0, 10, 11, 12, 13, 0, 15, 16, 17, 18, 0, 20, 21, 22, 23];
export const JOINTS = ['wrist', ...['metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip'].map((j) => `thumb-${j}`), ...['index', 'middle', 'ring', 'pinky'].flatMap((f) => ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((j) => `${f}-finger-${j}`))];

// How far each finger bends: [knuckle, middle joint, last joint]. The thumb: [bend, twist, sideways, middle joint, last joint].
const OPEN = { f: [[0.34, 0.5, 0.26], [0.42, 0.6, 0.32], [0.5, 0.68, 0.36], [0.56, 0.74, 0.4]], t: [-0.1, 0.1, -0.2, 0.25, 0.1] };
const HOLD = { f: [[0.5, 0.72, 0.36], [0.98, 1.12, 0.55], [1.02, 1.18, 0.58], [1, 1.22, 0.6]], t: [-0.48, 0.15, -0.71, 1.0, 0] };
const mixPose = (o, a, b, k) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) o.f[i][j] = lerp(a.f[i][j], b.f[i][j], typeof k === 'number' ? k : k[i]); for (let j = 0; j < 5; j++) o.t[j] = lerp(a.t[j], b.t[j], typeof k === 'number' ? k : k[4]); return o; }, blank = () => ({ f: Array.from({ length: 4 }, () => [0, 0, 0]), t: [0, 0, 0, 0, 0] });
// Where the rim of a wheel lies in a right hand that holds it.
const ROD = V(0.002, -0.0185, 0);

// ---------- the hand ----------
let HAND = null; export const loadHand = () => (HAND ??= mesh('tex/hand').then((b) => {
  const D = new DataView(b), nv = D.getUint16(4, true), ni = D.getUint16(6, true), nj = D.getUint16(8, true); let o = 12; const bp = [], bq = []; for (let i = 0; i < nj; i++, o += 28) { const f = (k) => D.getFloat32(o + k * 4, true); bp.push(V(f(0), f(1), f(2))); bq.push(new THREE.Quaternion(f(3), f(4), f(5), f(6)).normalize()); }
  const p = new Float32Array(nv * 3), n = new Float32Array(nv * 3); for (let i = 0; i < nv * 3; i++, o += 2) p[i] = D.getInt16(o, true) / 2e5; for (let i = 0; i < nv * 3; i++, o++) n[i] = D.getInt8(o) / 127; const j = new Uint8Array(b.slice(o, o + nv * 4)), w = new Float32Array(nv * 4), ao = new Float32Array(nv * 2).fill(1); o += nv * 4; for (let i = 0; i < nv * 4; i++, o++) w[i] = D.getUint8(o) / 255; o += o % 2; const idx = new Uint16Array(b.slice(o, o + ni * 2)); o += ni * 2; if (b.byteLength >= o + nv * 2) for (let i = 0; i < nv * 2; i++, o++) ao[i] = D.getUint8(o) / 255;
  // a glove is thicker than the hand in it, and behind the wrist it belongs to the arm
  for (let i = 0; i < nv * 3; i++) p[i] += n[i] * 0.0013; bp.push(bp[0].clone()); bq.push(bq[0].clone()); for (let v = 0; v < nv; v++) { const k = smooth(bp[0].y - 0.012, bp[0].y + 0.014, p[v * 3 + 1]); if (!k) continue; let e = -1, f = 0; for (let i = 0; i < 4; i++) { if (j[v * 4 + i] === 0 && w[v * 4 + i] > 0) e = i; if (w[v * 4 + i] < w[v * 4 + f]) f = i; } if (e < 0 || e === f) continue; const u = w[v * 4 + e]; w[v * 4 + e] = u * (1 - k); j[v * 4 + f] = 25; w[v * 4 + f] = u * k; }
  return { nv, bp, bq, p, n, j, w, ao, idx, rel: bones(bp, bq) };
}).catch((e) => { HAND = null; throw e; }));
const bones = (bp, bq) => bp.slice(0, 25).map((p, i) => { if (!i) return null; const k = PAR[i], q = bq[k].clone().invert(); return { t: p.clone().sub(bp[k]).applyQuaternion(q), q: q.clone().multiply(bq[i]) }; });

// One hand: its bones, bent by a pose or taken from the headset's own tracking, and the skin over them.
export class Hand {
  constructor(D, side) {
    this.side = side; this.nv = D.nv; const m = side < 0 ? 1 : -1; this.bp = D.bp.map((p) => V(p.x * m, p.y, p.z)); this.bq = D.bq.map((q) => (m > 0 ? q.clone() : new THREE.Quaternion(q.x, -q.y, -q.z, q.w))); this.b = D.p.slice(); this.bn = D.n.slice(); if (m < 0) for (let i = 0; i < D.nv * 3; i += 3) { this.b[i] *= -1; this.bn[i] *= -1; }
    this.rel = bones(this.bp, this.bq); this.bi = this.bq.map((q) => q.clone().invert()); this.j = D.j; this.w = D.w; this.P = this.bp.map((p) => p.clone()); this.R = this.bq.map((q) => q.clone()); this.M = new Float32Array(26 * 12);
    const g = this.g = new THREE.BufferGeometry(), A = THREE.BufferAttribute; this.pos = new Float32Array(D.nv * 3); this.nor = new Float32Array(D.nv * 3); g.setAttribute('position', new A(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new A(this.nor, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aB', new A(D.p, 3)); g.setAttribute('aN', new A(D.n, 3)); g.setAttribute('aO', new A(D.ao, 2)); const I = D.idx.slice(); if (m < 0) for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } g.setIndex(new A(I, 1));
  }
  // Bends the fingers of a hand that lies in its own space.
  bend(K) {
    const { P, R, rel, side } = this, q = TQ, s = side < 0 ? 1 : -1; P[0].copy(this.bp[0]); R[0].copy(this.bq[0]);
    for (let i = 1; i < 25; i++) { const k = PAR[i], r = rel[i]; P[i].copy(r.t).applyQuaternion(R[k]).add(P[k]); R[i].copy(R[k]).multiply(r.q); if (i < 5) { const t = K.t; if (i === 1) R[i].multiply(q.setFromAxisAngle(AZ, t[2] * s)).multiply(q.setFromAxisAngle(AY, t[1] * s)).multiply(q.setFromAxisAngle(AX, -t[0])); else if (i < 4) R[i].multiply(q.setFromAxisAngle(AX, -t[i + 1])); } else { const c = i % 5; if (c > 0 && c < 4) R[i].multiply(q.setFromAxisAngle(AX, -K.f[(i - 5) / 5 | 0][c - 1])); } }
  }
  // Moves the whole hand.
  move(p, q) { for (let i = 0; i < 25; i++) { this.P[i].applyQuaternion(q).add(p); this.R[i].premultiply(q); } }
  // Which way the forearm leaves the wrist, and the back of the hand.
  back(o) { return o.set(0, 0, 1).applyQuaternion(this.R[0]); }
  dorsal(o) { return o.set(0, 1, 0).applyQuaternion(this.R[0]); }
  // Puts the skin over the bones. `f`: the way to the elbow, so that the wrist bends and does not break.
  skin(f) {
    const { M, P, R, bp, bi, j, w, b, bn, pos, nor, nv } = this, r = TQ, t = TA; P[25].copy(P[0]); R[25].copy(R[0]); if (f) R[25].premultiply(TQ2.setFromUnitVectors(this.back(TB), f)); for (let i = 0; i < 26; i++) {
      r.copy(R[i]).multiply(bi[i]); t.copy(P[i]); const { x, y, z, w: W } = r, x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = W * x2, wy = W * y2, wz = W * z2, B = bp[i], o = i * 12, a = M; a[o] = 1 - yy - zz; a[o + 1] = xy - wz; a[o + 2] = xz + wy; a[o + 4] = xy + wz; a[o + 5] = 1 - xx - zz; a[o + 6] = yz - wx; a[o + 8] = xz - wy; a[o + 9] = yz + wx; a[o + 10] = 1 - xx - yy;
      a[o + 3] = t.x - a[o] * B.x - a[o + 1] * B.y - a[o + 2] * B.z; a[o + 7] = t.y - a[o + 4] * B.x - a[o + 5] * B.y - a[o + 6] * B.z; a[o + 11] = t.z - a[o + 8] * B.x - a[o + 9] * B.y - a[o + 10] * B.z;
    }
    for (let v = 0, o = 0, k = 0; v < nv; v++, o += 3, k += 4) { let a0 = 0, a1 = 0, a2 = 0, a3 = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, c0 = 0, c1 = 0, c2 = 0, c3 = 0; for (let e = 0; e < 4; e++) { const u = w[k + e]; if (!u) continue; const m = j[k + e] * 12; a0 += u * M[m]; a1 += u * M[m + 1]; a2 += u * M[m + 2]; a3 += u * M[m + 3]; b0 += u * M[m + 4]; b1 += u * M[m + 5]; b2 += u * M[m + 6]; b3 += u * M[m + 7]; c0 += u * M[m + 8]; c1 += u * M[m + 9]; c2 += u * M[m + 10]; c3 += u * M[m + 11]; } const x = b[o], y = b[o + 1], z = b[o + 2], n = bn[o], l = bn[o + 1], h = bn[o + 2]; pos[o] = a0 * x + a1 * y + a2 * z + a3; pos[o + 1] = b0 * x + b1 * y + b2 * z + b3; pos[o + 2] = c0 * x + c1 * y + c2 * z + c3; nor[o] = a0 * n + a1 * l + a2 * h; nor[o + 1] = b0 * n + b1 * l + b2 * h; nor[o + 2] = c0 * n + c1 * l + c2 * h; }
    this.g.attributes.position.needsUpdate = this.g.attributes.normal.needsUpdate = true;
  }
}
const LEAN = Q().setFromAxisAngle(AX, 0.42); // a handle lies aslant in the palm, so the wrist is lower than its right angle
const TQ = Q(), TQ2 = Q(), TA = V(), TB = V(), TC = V(), TD = V(), TE = V();

// ---------- a grip that fits the wheel ----------
// Closes each finger, joint after joint, until it touches a rod of radius r. The rod may lie across the palm at an angle of `b`.
function wrap(D, r, b) {
  const { bp, bq, rel } = D, dir = V(0, Math.sin(b), Math.cos(b)), K = blank(), q = Q(), far = (a, c) => { let m = 9; for (let i = 0; i <= 4; i++) { TA.copy(a).lerp(c, 0.12 + i * 0.19).sub(ROD); m = Math.min(m, TA.addScaledVector(dir, -TA.dot(dir)).length()); } return m; };
  for (let f = 0; f < 4; f++) { const o = 5 + f * 5, Pq = bq[o].clone(), Pp = bp[o].clone(), thick = [0.0108, 0.0098, 0.0092], top = [1.55, 1.8, 1.15], low = [0.3, 0.3, 0.15]; for (let j = 1; j < 4; j++) { const p = rel[o + j].t.clone().applyQuaternion(Pq).add(Pp), Q0 = Pq.clone().multiply(rel[o + j].q), at = (a) => { q.copy(Q0).multiply(TQ.setFromAxisAngle(AX, -a)); return far(p, TB.copy(rel[o + j + 1].t).applyQuaternion(q).add(p)) - r - thick[j - 1] + 0.0012; }; let a = low[j - 1]; while (a < top[j - 1] && at(a) > 0) a += 0.05; let lo = a - 0.05, hi = a; if (a > low[j - 1] && a < top[j - 1]) for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (at(m) > 0) lo = m; else hi = m; } a = Math.min(hi, top[j - 1]); K.f[f][j - 1] = a; Pp.copy(p); Pq.copy(Q0).multiply(TQ.setFromAxisAngle(AX, -a)); } }
  // the thumb lies along the rod, on the side of the driver
  const side = V(-0.86, 0.5, 0), g = [0.05, 0.0665].map((z) => ROD.clone().addScaledVector(dir, -z).addScaledVector(side, r + 0.0105)), lim = [[-0.6, 1], [-0.7, 0.7], [-0.75, 0.7], [-0.3, 1.1], [-0.3, 1.2]], end = (t) => { q.copy(bq[1]).multiply(TQ.setFromAxisAngle(AZ, t[2])).multiply(TQ.setFromAxisAngle(AY, t[1])).multiply(TQ.setFromAxisAngle(AX, -t[0])); const p = bp[1].clone(); let e = 0; for (let i = 2; i < 5; i++) { p.add(TA.copy(rel[i].t).applyQuaternion(q)); q.multiply(rel[i].q); if (i < 4) q.multiply(TQ.setFromAxisAngle(AX, -t[i + 1])); if (i > 2) e += p.distanceToSquared(g[i - 3]) * 1e6; } for (let i = 0; i < 5; i++) e += 1.2 * t[i] * t[i] + 1e3 * (Math.max(0, t[i] - lim[i][1]) ** 2 + Math.max(0, lim[i][0] - t[i]) ** 2); return e; };
  let t = [0.3, 0.4, -0.6, -0.2, -0.1], c = end(t), st = 0.24; while (st > 0.004) { let any = false; for (let i = 0; i < 5; i++) for (const d of [st, -st]) { const u = [...t]; u[i] += d; const v = end(u); if (v < c) { c = v; t = u; any = true; } } if (!any) st /= 2; } K.t = t; return K;
}
const TILT = [-0.3, -0.1, 0.1, 0.3, 0.5];

// ---------- cloth ----------
// A tube whose rings are laid out anew for every picture.
class Tube {
  // rows: [distance from the wrist, part]. `mid`: the angle in the middle of the pattern.
  constructor(rows, seg, mid, sign, cap) {
    this.n = rows.length; this.m = seg + 1; const N = this.n * this.m + (cap ? 1 : 0), aB = new Float32Array(N * 3), aN = new Float32Array(N * 3), I = [], A = THREE.BufferAttribute; this.pos = new Float32Array(N * 3); this.nor = new Float32Array(N * 3); this.ao = new Float32Array(N * 2).fill(1); this.c = new Float32Array(this.m); this.s = new Float32Array(this.m); this.cap = cap; this.aB = aB;
    for (let j = 0; j < this.m; j++) { const a = (j / seg * 2 - 1) * PI; this.c[j] = Math.cos(mid + a); this.s[j] = Math.sin(mid + a); for (let i = 0; i < this.n; i++) { const o = (i * this.m + j) * 3; aB[o] = a * sign; aB[o + 1] = rows[i][0]; aB[o + 2] = rows[i][2] ?? 0.04; aN[o] = rows[i][1]; } } for (let i = 0; i < this.n - 1; i++) for (let j = 0; j < seg; j++) { const a = i * this.m + j, b = a + this.m; I.push(a, a + 1, b, a + 1, b + 1, b); } if (cap) { const c = N - 1; aN[c * 3] = rows[this.n - 1][1]; aB[c * 3 + 1] = rows[this.n - 1][0]; aB[c * 3 + 2] = 0.01; for (let j = 0; j < seg; j++) I.push((this.n - 1) * this.m + j, (this.n - 1) * this.m + j + 1, c); }
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new A(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new A(this.nor, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aB', new A(aB, 3)); g.setAttribute('aN', new A(aN, 3)); g.setAttribute('aO', new A(this.ao, 2).setUsage(THREE.DynamicDrawUsage)); g.setIndex(I);
  }
  // Ring i round c: `a` and `b` are its two axes, ra and rb how far it reaches along them. d: how much each point stands out.
  ring(i, c, a, b, ra, rb, d) { const { pos, m, c: C, s: S } = this; for (let j = 0, o = i * m * 3; j < m; j++, o += 3) { const e = d ? d[i * m + j] : 0, u = C[j] * (ra + e), v = S[j] * (rb + e); pos[o] = c.x + a.x * u + b.x * v; pos[o + 1] = c.y + a.y * u + b.y * v; pos[o + 2] = c.z + a.z * u + b.z * v; } }
  done() {
    const { pos: p, nor: q, n, m } = this; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const o = (i * m + j) * 3, l = (i * m + (j ? j - 1 : m - 2)) * 3, r = (i * m + (j < m - 1 ? j + 1 : 1)) * 3, u = (Math.max(0, i - 1) * m + j) * 3, d = (Math.min(n - 1, i + 1) * m + j) * 3, ax = p[r] - p[l], ay = p[r + 1] - p[l + 1], az = p[r + 2] - p[l + 2], bx = p[d] - p[u], by = p[d + 1] - p[u + 1], bz = p[d + 2] - p[u + 2]; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const e = Math.hypot(x, y, z) || 1; q[o] = x / e; q[o + 1] = y / e; q[o + 2] = z / e; }
    if (this.cap) { const o = n * m * 3, a = (n - 1) * m * 3; let x = 0, y = 0, z = 0; for (let j = 0; j < m - 1; j++) { x += p[a + j * 3]; y += p[a + j * 3 + 1]; z += p[a + j * 3 + 2]; } p[o] = x / (m - 1); p[o + 1] = y / (m - 1); p[o + 2] = z / (m - 1); TA.set(p[o] - p[0], p[o + 1] - p[1], p[o + 2] - p[2]).normalize(); q[o] = TA.x; q[o + 1] = TA.y; q[o + 2] = TA.z; }
    const g = this.g.attributes; g.position.needsUpdate = g.normal.needsUpdate = true;
  }
}
// The cuff of the glove: [from the wrist along the arm, half as thick, half as wide]. It starts under the skin of the glove and ends in a hem.
const CUFF = [[-0.0075, 0.0185, 0.0268], [-0.0065, 0.0208, 0.0292], [-0.0055, 0.0226, 0.0309], [-0.004, 0.0234, 0.0316], [0.004, 0.0242, 0.0319], [0.0125, 0.025, 0.0324], [0.014, 0.0238, 0.0312], [0.028, 0.0279, 0.0333], [0.044, 0.0328, 0.0364], [0.058, 0.0369, 0.0394], [0.066, 0.0391, 0.0412], [0.0675, 0.0399, 0.042], [0.0725, 0.0403, 0.0424], [0.0742, 0.0396, 0.0417], [0.0735, 0.0381, 0.0402], [0.055, 0.0337, 0.0367]];
// the same cuff short, snug and closed, for a glove without an arm
const SNUG = [...CUFF.slice(0, 7), [0.022, 0.0246, 0.0317], [0.03, 0.0254, 0.0322], [0.037, 0.026, 0.0326], [0.0422, 0.0263, 0.0328], [0.0434, 0.0272, 0.0337], [0.0482, 0.0273, 0.0338], [0.0512, 0.0256, 0.0318], [0.0538, 0.0212, 0.0268], [0.0554, 0.0128, 0.0166]];
const FORE = 0.25, UPPER = 0.285, NF = 14, NE = 12, NU = 8, ND = 4, SEG = 18;
// how thick the sleeve is at a distance from the wrist
const thick = (v) => { const T = [[0.04, 0.027], [0.058, 0.0325], [0.075, 0.0368], [0.12, 0.0425], [0.17, 0.046], [0.21, 0.0475], [0.25, 0.0475], [0.3, 0.0485], [0.38, 0.0525], [0.46, 0.0565], [0.535, 0.0605]]; for (let i = 1; i < T.length; i++) if (v <= T[i][0]) return lerp(T[i - 1][1], T[i][1], clamp((v - T[i - 1][0]) / (T[i][0] - T[i - 1][0]), 0, 1)); return 0.0605; };
// folds in the cloth: a is the angle from the inside of the elbow, w how far past it
const folds = (a, w, v) => { const n = 0.5 + 0.5 * Math.cos(a), e = Math.exp(-((w / 0.06) ** 2)), rd = (x) => Math.pow(0.5 + 0.5 * Math.cos(x * 2 * PI), 0.8); return e * n * n * (0.0062 * rd((w + 0.01 * Math.sin(a + 0.6)) / 0.0265) - 0.0042) + 0.0019 * Math.exp(-((w / 0.1) ** 2)) * Math.sin(w * 105 + 2.1 * a) + 0.0021 * Math.exp(-(((v - 0.095) / 0.03) ** 2)) * Math.sin(v * 300 + 1.1 * Math.sin(a * 2 + 1)) + 0.0012 * Math.sin(v * 23 + a * 3 + 1.7) * Math.sin(v * 61 - a * 2); };

// ---------- light ----------
// In the car the arms are lit like the cabin, through its windows. `uIn` is 0 in the menus, where a lamp hangs over the player.
const VERT = /* glsl */`attribute vec3 aB, aN; attribute vec2 aO; varying vec3 vP, vN, vE, vB, vM; varying float vO; uniform mat4 uInv; uniform float uIn, uFist; uniform vec2 uYr;
void main() { vP = position; vN = normal; vE = (uInv*vec4(cameraPosition, 1.)).xyz; vB = aB; vM = aN; vO = mix(aO.x, aO.y, uFist)*(uIn > .5 ? mix(.42, 1., smoothstep(uYr.x, uYr.y, position.y)) : 1.); gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }`;
const FRAG = /* glsl */`varying vec3 vP, vN, vE, vB, vM; varying float vO; uniform float uIn; uniform vec3 uC[5]; ${LIGHT}
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float aa(float d) { float w = max(fwidth(d), 1e-5); return 1. - smoothstep(-w, w, d); }
vec3 bump(vec3 n, float h) { vec3 dx = dFdx(vP), dy = dFdy(vP), a = cross(dy, n), b = cross(n, dx); float d = dot(dx, a); return normalize(abs(d)*n - sign(d)*(dFdx(h)*a + dFdy(h)*b)); }
void main() {
 vec3 n = normalize(vN), v = normalize(vE - vP); if (!gl_FrontFacing) n = -n; vec3 alb; float g, h = 0., ao = vO, grain;
#ifdef GLOVE
 vec3 m = abs(vM), t = vB*30.; grain = m.y > m.x && m.y > m.z ? texture2D(uGr, t.xz).r : m.x > m.z ? texture2D(uGr, t.zy).r : texture2D(uGr, t.xy).r;
 float back = smoothstep(-.12, .02, vM.x), seam = 1. - smoothstep(0., .1, abs(vM.x + .06)), kn = vB.y - .27*(vB.z - .014); vec2 c = vec2(vB.z - .0135, kn - .003); float d = box(c, vec2(.0245, .0205), .009), on = back*step(.02, vB.x);
 alb = mix(uC[1], uC[0], back); float red = aa(d)*on, rim = aa(abs(d) - .0011)*on; alb = mix(alb, uC[2], red); alb = mix(alb, uC[3], rim); g = mix(.1, .32, back);
 float bar = aa(box(vec2(mod(vB.z + .0208, .0186) - .0093, kn + .0385), vec2(.0062, .0085), .003))*step(.35, vM.x)*step(vB.x, 9.)*step(-.03, vB.z); alb = mix(alb, uC[4], bar); h += bar*.0009 - seam*.0007; ao *= 1. - .45*seam; h += (red*.0006 - rim*.0003) + (grain - .5)*.00026;
#else
 float w = abs(vB.x)*vB.z; grain = texture2D(uGr, vec2(vB.x*vB.z, vB.y)*30.).r;
 if (vM.x > .5) { alb = uC[0]; g = .3; float s = aa(abs(vB.y - .0038) - .0092), k = aa(abs(vB.y - .0635) - .0011)*step(vM.y, .3); alb = mix(alb, uC[4], s); alb = mix(alb, uC[2], max(k, s*aa(box(vec2(vB.x*vB.z - .012, vB.y - .0038), vec2(.011, .0066), .002)))); g = mix(g, .12, s); if (vM.y > .5 && uIn > .5) { alb = uC[4]*.35; g = 0.; } }
 else { alb = uC[1]; g = .04; float s = aa(w - .0105), e = aa(abs(w - .0122) - .0013), q = aa(abs(w - .0152) - .0004); alb = mix(alb, uC[2], s); alb = mix(alb, uC[3], e); alb *= 1. - .4*q; h -= q*.0004; }
 h += (grain - .5)*.0003;
#endif
 n = bump(n, h); alb *= .88 + grain*.24; vec3 P = vP + n*.004; float nl = max(dot(n, uSunD)*.92 + .08, 0.), sun = nl > 0. ? (uIn > .5 ? win(P, uSunD, .014) : 1.) : 0., nv = max(dot(n, v), .001), fr = pow(1. - nv, 5.); vec3 E = mix(uGnd, uSky, .5 + .5*n.y)*ao*uK + uSunC*nl*sun*min(1., .4 + ao);
 vec3 col = alb*E*.3183, r = reflect(-v, n), hv = normalize(uSunD + v); float F = .04 + .96*fr*g, sh = exp2(1. + g*8.); col += F*uSunC*sun*nl*pow(max(dot(n, hv), 0.), sh)*(sh + 8.)*.0398; col += F*mix(uGnd, uSky, smoothstep(-.3, .5, r.y))*ao*(.35 + g)*.3183*uK*.5; col += alb*pow(1. - nv, 3.)*mix(uGnd, uSky, .5 + .5*n.y)*ao*.12;
 col += (fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5)*.0016; gl_FragColor = vec4(max(col, 0.), 1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
const COL = { glove: ['#2b2d33', '#4a4c53', '#c4122c', '#e9e9e6', '#15161a'], suit: ['#2b2d33', '#3b3f49', '#c4122c', '#e9e9e6', '#15161a'] };

// ---------- both arms ----------
const REST = 0.2, SPAN = 1.05; // where the hands rest below the middle of the wheel, and how far they go round with it before it slides through them
export class Arms {
  constructor(D) {
    this.D = D; this.group = new THREE.Group(); this.K = blank(); this.fit = null; const own = this.own = { uW: { value: new THREE.Vector4() }, uS: { value: new THREE.Vector4() }, uZ: { value: new THREE.Vector4() }, uR: { value: new THREE.Vector4() }, uWw: { value: V() }, uSunD: { value: V(0.35, 0.86, 0.38).normalize() }, uSunC: { value: V() }, uSky: { value: V() }, uGnd: { value: V() }, uK: { value: 2.1 }, uAir: { value: 0 } }; this.U = { ...Object.fromEntries(Object.keys(own).map((k) => [k, { value: own[k].value }])), uGr: { value: leather() }, uInv: { value: new THREE.Matrix4() }, uIn: { value: 0 }, uYr: { value: new THREE.Vector2(0, 1) } }; this.inv = new THREE.Matrix4();
    const mat = (glove) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, defines: glove ? { GLOVE: 1 } : {}, side: glove ? THREE.FrontSide : THREE.DoubleSide, uniforms: { ...this.U, uFist: { value: 0 }, uC: { value: (glove ? COL.glove : COL.suit).map((c) => V(...rgb(c))) } } }); this.cloth = mat(false);
    this.arms = [1, -1].map((s) => {
      const hand = new Hand(D, s), L = { s, hand, a: s > 0 ? PI + REST : -REST, k: 1, set: false, p: V(), q: Q(), E: V(), f: V(), W: V(), wall: 9, loose: 0, K: blank(), on: false }, rows = []; for (let i = 0; i < NF; i++) rows.push([lerp(0.042, FORE - 0.07, i / NF), 0]); for (let i = 0; i < NE; i++) rows.push([FORE - 0.07 + 0.14 * i / (NE - 1), 0]); for (let i = 1; i <= NU; i++) rows.push([lerp(FORE + 0.07, FORE + UPPER, i / NU), 0]); for (let i = 1; i <= ND; i++) rows.push([FORE + UPPER + 0.06 * i / ND, 0]); for (const r of rows) r[2] = thick(r[0]);
      const mid = -s * 1.95, S = L.sleeve = new Tube(rows, SEG, mid, -s, true); L.rows = rows; L.fold = new Float32Array(rows.length * S.m); for (let i = 0; i < rows.length; i++) for (let j = 0; j < S.m; j++) { const a = (mid + (j / SEG * 2 - 1) * PI) * -s - PI, v = rows[i][0], d = folds(a, v - FORE, v) * smooth(0.04, 0.075, v) * (1 - smooth(0.5, 0.54, v)) * (1 - 0.8 * Math.exp(-((((j / SEG) * 2 - 1) * PI / 0.5) ** 2))); L.fold[i * S.m + j] = d; S.ao[(i * S.m + j) * 2] = S.ao[(i * S.m + j) * 2 + 1] = clamp(1 + d * 130, 0.5, 1); }
      const C = L.cuff = new Tube(CUFF.map(([v, , w]) => [v, 1, w]), SEG, 0, -s, true), N = C.g.attributes.aN.array, last = (CUFF.length - 1) * C.m; for (let i = last; i < N.length / 3; i++) N[i * 3 + 1] = 1; L.gm = mat(true); L.m = [new THREE.Mesh(hand.g, L.gm), new THREE.Mesh(C.g, this.cloth), new THREE.Mesh(S.g, this.cloth)]; for (const m of L.m) { m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; this.group.add(m); } return L;
    });
  }
  show(L, on, arm = true) { L.on = on; L.m[0].visible = L.m[1].visible = on; L.m[2].visible = on && arm; }
  hide() { for (const L of this.arms) { this.show(L, false); L.set = false; } }
  // Takes the light of the cabin, or that of the lamp over the player.
  lit(pit, exposure = 1) {
    const U = this.U; U.uIn.value = pit ? 1 : 0; for (const k in this.own) U[k].value = (pit ? pit.U : this.own)[k].value; if (pit) { U.uYr.value.set(pit.M.seat + 0.05, pit.M.yd + 0.04); U.uInv.value = pit.U.uInv.value; } else { const e = 1 / exposure, o = this.own; o.uSky.value.set(1.02, 1.05, 1.12).multiplyScalar(e); o.uGnd.value.set(0.42, 0.4, 0.4).multiplyScalar(e); o.uSunC.value.set(2.5, 2.4, 2.3).multiplyScalar(e); U.uInv.value = this.inv; }
  }

  // ---------- only gloves, in the player's own room ----------
  // hands: [left, right], each { p, q, joints, squeeze, press } or null
  free(rig, hands, exposure) {
    if (this.group.parent !== rig) rig.add(this.group); this.lit(null, exposure); this.inv.copy(rig.matrixWorld).invert(); this.arms.forEach((L, i) => {
      const S = hands[i]; if (!S) { this.show(L, false); L.set = false; return; } this.pose(L, S, null); this.hang(L, L.hand.back(L.f), SNUG); this.show(L, true, false); L.set = false;
    });
  }
  // The player's own hand: where the controller is, or finger by finger as the headset sees it. C moves it into another space.
  pose(L, S, C) {
    const H = L.hand; if (S.joints) { for (let i = 0; i < 25; i++) { H.P[i].copy(S.joints.p[i]); H.R[i].copy(S.joints.q[i]); } L.gm.uniforms.uFist.value = 0.4; if (C) H.move(C.p, C.q); } else { const g = S.squeeze ?? 0, t = S.press ?? 0, k = this.mk ??= []; k[0] = 0.35 + 0.65 * t; k[1] = k[2] = k[3] = 0.62 + 0.38 * g; k[4] = 0.8; H.bend(mixPose(L.K, OPEN, HOLD, k)); L.gm.uniforms.uFist.value = 0.5 + 0.4 * g; TC.copy(S.p); TQ2.copy(S.q).multiply(LEAN); if (C) { TC.applyQuaternion(C.q).add(C.p); TQ2.premultiply(C.q); } H.move(TC, TQ2); }
  }
  // Skin and cuff, for an arm that leaves the wrist along f.
  hang(L, f, rows = CUFF) {
    const H = L.hand, C = L.cuff, W = H.P[0]; H.skin(f); const qa = this.qa ??= Q(), qb = this.qb ??= Q(), q = this.qc ??= Q(), c = this.c1 ??= V(), a = this.a1 ??= V(), b = this.b1 ??= V(), t = this.t1 ??= V(); qa.copy(H.R[0]); qb.copy(H.R[25]); for (let i = 0; i < rows.length; i++) { const [v, ra, rb] = rows[i]; q.slerpQuaternions(qa, qb, smooth(-0.014, 0.024, v)); t.set(0, 0, 1).applyQuaternion(q); a.set(0, 1, 0).applyQuaternion(q); b.crossVectors(t, a); c.copy(W).addScaledVector(t, v); C.ring(i, c, a, b, ra, rb); } C.done();
  }

  // ---------- at the wheel ----------
  // o: { turn, hold: [angle on the rim or null, ...], real: [hand or null, ...], C, follow, lean, spin }
  drive(dt, pit, o) {
    const G = pit.g; if (this.group.parent !== G) G.add(this.group); this.lit(pit); if (this.fitR !== pit.thick) { this.fitR = pit.thick; this.fit = TILT.map((b) => wrap(this.D, pit.thick, b)); } const { turn } = o, far = SPAN * Math.tanh(turn / SPAN), rest = [PI + REST + far, -REST + far];
    // a hand that rests makes way for one that turns the wheel
    for (const i of [0, 1]) { const h = o.hold[1 - i]; if (h == null || o.hold[i] != null) continue; const d = wrapPi(rest[i] - h), s = i ? -1 : 1; if (Math.abs(d) < 0.95) rest[i] = h + (d === 0 ? s : Math.sign(d)) * 0.95; }
    this.arms.forEach((L, i) => {
      const S = o.real[i], h = o.hold[i], on = h != null || !o.follow || !S, to = L.a + wrapPi((h ?? rest[i]) - L.a), was = L.a; if (!L.set) { L.a = h ?? rest[i]; L.k = on ? 1 : 0; L.set = true; } else { L.a = L.k < 0.02 ? to : damp(L.a, to, h != null ? 20 : 9, dt); L.k = clamp(L.k + (on ? dt : -dt) / 0.16, 0, 1); } const e = smooth(0, 1, L.k), slip = dt ? Math.abs((L.a - was) / dt - (o.spin ?? 0)) : 0; L.loose = damp(L.loose, h != null ? 0 : smooth(1.2, 5, slip), 8, dt); const Sh = this.sh ??= V(); Sh.copy(pit.E).addScaledVector(o.lean, 0.62); Sh.x += L.s * 0.185; Sh.y -= 0.235; Sh.z -= 0.075; L.wall = 9; if (L.s === pit.sd) { L.wall = pit.w.belt.x(Sh.z + 0.15) - 0.158; Sh.x = L.s * Math.min(Sh.x * L.s, pit.w.belt.x(Sh.z) - 0.115); }
      if (e > 0) { this.grasp(L, pit, turn, Sh); } if (e < 1 && S) { const p = this.p0 ??= V(), q = this.q0 ??= Q(), P = L.hand; if (e > 0) { p.copy(L.p); q.copy(L.q); mixPose(this.K, L.K, L.K, 0); } this.pose(L, S, o.C); if (e > 0 && !S.joints) { const g = S.squeeze ?? 0; void g; TC.copy(S.p).applyQuaternion(o.C.q).add(o.C.p); TQ2.copy(o.C.q).multiply(S.q); TC.lerp(p, e); TQ2.slerp(q, e); mixPose(L.K, L.K, this.K, e); P.bend(L.K); P.move(TC, TQ2); } }
      this.limb(L, Sh, L.hand.P[0]); this.hang(L, L.f); this.show(L, true);
    });
  }
  // Puts a hand on the rim at L.a, turned the way an arm from that shoulder would hold it.
  grasp(L, pit, turn, Sh) {
    const s = L.s, m = pit.wm.elements, R = pit.rad, l = L.a - turn; let x = Math.cos(l) * R, y = Math.sin(l) * R, dx = -Math.sin(l), dy = Math.cos(l); if (y < -R * pit.flat) { y = -R * pit.flat - (-y - R * pit.flat) * 0.12; dy *= 0.12; } const c = Math.cos(turn), n = Math.sin(turn), wx = x * c - y * n, wy = x * n + y * c, k = -s / Math.hypot(dx, dy), tx = (dx * c - dy * n) * k, ty = (dx * n + dy * c) * k, P = this.gp ??= V(), T = this.gt ??= V(), N = this.gn ??= V(), O = this.go ??= V(), Y = this.gy ??= V(), Z = this.gz ??= V(), X = this.gx ??= V(), M = this.gm ??= new THREE.Matrix4(), H = L.hand;
    P.set(m[0] * wx + m[4] * wy + m[12], m[1] * wx + m[5] * wy + m[13], m[2] * wx + m[6] * wy + m[14]); T.set(m[0] * tx + m[4] * ty, m[1] * tx + m[5] * ty, m[2] * tx + m[6] * ty); N.set(m[8], m[9], m[10]); O.crossVectors(T, N).multiplyScalar(-s); const W = L.W; W.copy(P).addScaledVector(N, 0.055).addScaledVector(O, 0.03); let b = 0;
    for (let i = 0; i < 3; i++) { this.elbow(L, Sh, W); const f = L.f, u = f.dot(T); Y.copy(f).addScaledVector(T, -u); const v = clamp(Math.atan2(Y.dot(O), Y.dot(N)) * 0.8, -0.2, 0.8); Y.copy(N).multiplyScalar(Math.cos(v)).addScaledVector(O, Math.sin(v)); b = clamp(-Math.asin(clamp(u, -1, 1)) * 0.52, -0.3, 0.46); Z.copy(T).multiplyScalar(-Math.cos(b)).addScaledVector(Y, -Math.sin(b)); Y.multiplyScalar(Math.cos(b)).addScaledVector(T, -Math.sin(b)); X.crossVectors(Y, Z); L.q.setFromRotationMatrix(M.makeBasis(X, Y, Z)); L.p.copy(P).sub(TA.set(-s * ROD.x, ROD.y, ROD.z).applyQuaternion(L.q)); W.copy(H.bp[0]).applyQuaternion(L.q).add(L.p); }
    let j = 0; while (j < TILT.length - 2 && b > TILT[j + 1]) j++; mixPose(L.K, this.fit[j], this.fit[j + 1], clamp((b - TILT[j]) / (TILT[j + 1] - TILT[j]), 0, 1)); if (L.loose > 0.01) mixPose(L.K, L.K, OPEN, L.loose * 0.22); H.bend(L.K); H.move(L.p, L.q); L.gm.uniforms.uFist.value = 1;
  }
  // The elbow hangs down and out, but never through the door. L.f: from the wrist to the elbow.
  elbow(L, S, W) {
    const s = L.s, d = TC.copy(W).sub(S), D = d.length() || 1e-3, z = Math.max(1, D / (FORE + UPPER) * 1.012), a = UPPER * z, b = FORE * z, t = clamp((a * a - b * b + D * D) / (2 * D), -a, a), h = Math.sqrt(Math.max(1e-5, a * a - t * t)); d.divideScalar(D); TD.set(s * 0.62, -0.76, -0.2); TD.addScaledVector(d, -TD.dot(d)).normalize(); L.E.copy(S).addScaledVector(d, t);
    if ((L.E.x + TD.x * h) * s > L.wall) { TE.crossVectors(d, TD); if (TE.x * s > 0) TE.negate(); const r = Math.hypot(TD.x, TE.x), q = clamp(Math.atan2(TE.x * s, TD.x * s) + Math.acos(clamp((L.wall - L.E.x * s) / h / r, -1, 1)), 0, 1.7); TD.multiplyScalar(Math.cos(q)).addScaledVector(TE, Math.sin(q)); } L.E.addScaledVector(TD, h); L.f.copy(L.E).sub(W).normalize();
  }
  // The sleeve from the wrist round the elbow to the shoulder.
  limb(L, S, W) {
    this.elbow(L, S, W); const T = L.sleeve, E = L.E, f = L.f, u = this.lu ??= V(), inn = this.li ??= V(), c = this.lc ??= V(), t = this.lt ??= V(), a = this.la ??= V(), b = this.lb ??= V(), lf = E.distanceTo(W), up = u.copy(S).sub(E).length(), r = Math.min(0.07, lf * 0.4, up * 0.4); u.divideScalar(up); inn.copy(u).sub(f); if (inn.lengthSq() < 1e-6) inn.copy(AY); inn.normalize(); const kf = (lf - r) / (FORE - 0.07), ku = (up - r) / (UPPER - 0.07); let i = 0; const put = (v, d = L.fold) => { a.copy(inn).addScaledVector(t, -inn.dot(t)).normalize().negate(); b.crossVectors(t, a); const h = thick(v); T.ring(i++, c, a, b, h, h, d); };
    for (let n = 0; n < NF; n++) { const v = L.rows[n][0]; t.copy(f); c.copy(W).addScaledVector(f, v * kf); put(v); } for (let n = 0; n < NE; n++) { const q = n / (NE - 1), g = 1 - q; c.copy(E).addScaledVector(f, -r * g * g).addScaledVector(u, r * q * q); t.copy(f).multiplyScalar(g).addScaledVector(u, q).normalize(); put(L.rows[i][0]); } t.copy(u); for (let n = 1; n <= NU; n++) { c.copy(E).addScaledVector(u, r + (UPPER - 0.07) * ku * n / NU); put(L.rows[i][0]); } for (let n = 1; n <= ND; n++) { const q = n / ND * PI / 2 * 0.97; c.copy(S).addScaledVector(u, Math.sin(q) * 0.05); a.copy(inn).addScaledVector(t, -inn.dot(t)).normalize().negate(); b.crossVectors(t, a); T.ring(i++, c, a, b, 0.0605 * Math.cos(q), 0.0605 * Math.cos(q)); } T.done();
  }
  out() { this.group.removeFromParent(); this.hide(); }
  dispose() { this.out(); for (const L of this.arms) { for (const m of L.m) m.geometry.dispose(); L.gm.dispose(); } this.cloth.dispose(); }
}
