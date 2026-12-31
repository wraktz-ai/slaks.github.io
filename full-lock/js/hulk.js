// Everyday cars that bend. A vehicle of the traffic is one piece and is drawn in large batches while it is whole. The moment it is hit hard it gets a soft
// body like any other car, measured from its own model, and a copy of that model which is bent along with it. See crash.js for what a blow does.
import * as THREE from '../vendor/three.module.min.js';
import { CARS } from './cars.js';
import { frame } from './frame.js';
import { Shifts, gridOf } from './wreck.js';
import { clamp } from './util.js';

// ---------- the shape of a vehicle ----------
// Everything the skeleton in frame.js asks for, read off the model: how high, how wide and how long it is at each place. Worked out once per kind.
export function shape(t, scale) {
  if (t.shape) return t.shape; const { p, n, c, I } = t.lod[0], N = p.length / 4, P = new Float32Array(N * 3), M = new Float32Array(N * 3), wheel = new Int8Array(N).fill(-1), W2 = t.W / 2, zF = t.L / 2 - t.mid, zB = -t.L / 2 - t.mid; let floor = 9, w0 = 9, w1 = 0;
  for (let i = 0; i < N; i++) { const k = i * 4, j = i * 3, x = (P[j] = p[k] / scale), w = c[k + 3] >> 3; P[j + 1] = p[k + 1] / scale; P[j + 2] = p[k + 2] / scale - t.mid; for (let a = 0; a < 3; a++) M[j + a] = n[k + a] / 127.5 - 1; if (w) { wheel[i] = (w > 1 ? 2 : 0) + (x > 0 ? 0 : 1); w0 = Math.min(w0, Math.abs(x)); w1 = Math.max(w1, Math.abs(x)); } else floor = Math.min(floor, P[j + 1]); }
  // four height maps: seen from above, from the side, from the front and from behind. Both halves of the car count as one.
  const D = 0.07, NS = Math.ceil(t.L / D) + 1, NX = Math.ceil(W2 / D) + 1, NY = Math.ceil(t.H / D) + 1, top = new Float32Array(NS * NX).fill(-1), side = new Float32Array(NS * NY).fill(-1), nose = new Float32Array(NX * NY).fill(-99), tail = new Float32Array(NX * NY).fill(99), cell = (v, m) => clamp(Math.round(v / D), 0, m - 1);
  for (let q = 0; q < I.length; q += 3) {
    const a = I[q], b = I[q + 1], d = I[q + 2]; if (wheel[a] >= 0 || wheel[b] >= 0 || wheel[d] >= 0) continue; const A = a * 3, B = b * 3, C = d * 3, e = (u, v) => Math.hypot(P[u] - P[v], P[u + 1] - P[v + 1], P[u + 2] - P[v + 2]), m = Math.min(90, Math.ceil(Math.max(e(A, B), e(B, C), e(C, A)) / 0.05));
    for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) { const u = i / m, v = j / m, w = 1 - u - v, x = Math.abs(P[A] * w + P[B] * u + P[C] * v), y = P[A + 1] * w + P[B + 1] * u + P[C + 1] * v, z = P[A + 2] * w + P[B + 2] * u + P[C + 2] * v; if (x > W2 + 0.01) continue; const s = cell(zF - z, NS), h = cell(x, NX), l = cell(y, NY); if (y > top[s * NX + h]) top[s * NX + h] = y; if (x > side[s * NY + l]) side[s * NY + l] = x; if (z > nose[h * NY + l]) nose[h * NY + l] = z; if (z < tail[h * NY + l]) tail[h * NY + l] = z; }
  }
  const look = (G, ni, nj, i, j, none, alt) => { for (let r = 0; r < 7; r++) for (const [a, b] of [[i, j - r], [i, j + r], [i - r, j], [i + r, j]]) if (a >= 0 && b >= 0 && a < ni && b < nj && G[a * nj + b] !== none) return G[a * nj + b]; return alt; };
  const topAt = (s, x) => look(top, NS, NX, cell(s, NS), cell(Math.abs(x), NX), -1, 0.6), sideAt = (s, y) => look(side, NS, NY, cell(s, NS), cell(y, NY), -1, W2 * 0.9);
  const pr = { zF, topAt, sideAt, nose: (x, y) => look(nose, NX, NY, cell(Math.abs(x), NX), cell(y, NY), -99, zF - 0.25), tail: (x, y) => look(tail, NX, NY, cell(Math.abs(x), NX), cell(y, NY), 99, zB + 0.25), f: { hw: (s) => { let w = 0; for (let y = 0.35; y < Math.min(1, t.H * 0.7); y += D) w = Math.max(w, sideAt(s, y)); return w || W2; } } };
  // windscreen and rear window, from the line over the top: [begins, ends] in metres from the nose
  const T = Array.from({ length: NS }, (_, i) => topAt(i * D, 0)), roof = Math.max(...T), hood = T[cell(t.FO, NS)], deck = T[cell(t.L - 0.25, NS)], up = (f) => T.findIndex((h, i) => i * D > 0.35 && h > hood + (roof - hood) * f) * D, down = (f) => T.findLastIndex((h, i) => i * D < t.L - 0.2 && h > deck + (roof - deck) * f) * D;
  const ws = T[cell(0.5, NS)] > roof * 0.8 || hood > roof * 0.92 ? [0.1, 0.5] : [up(0.15), up(0.93)], rw = deck > roof * 0.8 ? [t.L - 0.42, t.L - 0.12] : [down(0.93), down(0.15)], big = t.kg > 3000, tw = Math.min(w1 - w0, big ? 0.3 : 0.19), out = Math.min(w1, W2 + 0.01); rw[1] = Math.max(rw[1], rw[0] + 0.2);
  const def = { id: `traffic ${t.id}`, L: t.L, W: t.W, H: t.H, WB: t.WB, FO: t.FO, ws, rw, tyre: { rF: t.r, rR: t.r, wF: tw, wR: tw }, out: [out, out], spec: { kg: t.kg - 75, bal: big ? 0.5 : 0.59, engine: CARS[0].spec.engine } };
  return (t.shape = { t, def, pr, d: { size: { lo: [-W2, floor, zB], hi: [W2, t.H, zF] }, prof: { HW: W2 } }, P, M, wheel, N });
}

// Works out the skeletons of all kinds while the game is loading, one at a time, so that the first crash does not make the picture stop.
export async function ready(A) { for (const t of A.list) if (!t.shape) { const S = shape(t, A.scale); gridOf(frame(S.d, S.def, S.pr, false), t.H); await new Promise((r) => setTimeout(r, 0)); } }

// ---------- the bent copy ----------
const inst = (v) => new THREE.InstancedBufferAttribute(new Float32Array(v), v.length);
export class Hulk extends Shifts {
  constructor(view, F) {
    super(F, view.def.H); const { S, spin, steer } = view, { P, M, N, wheel, t } = S, L = t.lod[0]; this.S = S; this.lit = [1, 1, 1, 1]; this.panes = [0, 0, 0, 0]; this.on = true; this.gone = 0; this.K = new Float64Array(F.n * 3); this.B = P.slice(); this.V = M.slice();
    // the wheels stay as they stand now
    for (let i = 0; i < N; i++) if (wheel[i] >= 0) { const front = wheel[i] < 2, j = i * 3; let c = [(P[j] > 0 ? 1 : -1) * t.xw, t.r, front ? t.WB / 2 : -t.WB / 2]; for (const A of [this.B, this.V]) { const o = A === this.B ? c : [0, 0, 0]; let x = A[j] - o[0], y = A[j + 1] - o[1], z = A[j + 2] - o[2], s = Math.sin(spin), k = Math.cos(spin); [y, z] = [y * k - z * s, y * s + z * k]; if (front) { s = Math.sin(steer); k = Math.cos(steer); [x, z] = [x * k + z * s, z * k - x * s]; } A[j] = x + o[0]; A[j + 1] = y + o[1]; A[j + 2] = z + o[2]; } }
    // where each point sits in the grid of shifts
    if (!S.g) { const { N: n, lo, cell } = this.G, g = (S.g = new Uint32Array(N)), f = (S.f = new Float32Array(N * 3)), r = (S.r = new Float32Array(N * 3)); for (let i = 0; i < N; i++) { const q = [0, 1, 2].map((k) => clamp((P[i * 3 + k] - lo[k]) / cell[k], 0, n[k] - 1.001)), u = q.map(Math.floor); g[i] = (u[2] * n[1] + u[1]) * n[0] + u[0]; for (let k = 0; k < 3; k++) { f[i * 3 + k] = q[k] - u[k]; const h = Math.sin(Math.round(P[i * 3] * 50) * (12.9 + k) + Math.round(P[i * 3 + 1] * 50) * 78.2 + Math.round(P[i * 3 + 2] * 50) * 37.7) * 43758.5; r[i * 3 + k] = h - Math.floor(h) - 0.5; } } }
    const g = (this.g = new THREE.BufferGeometry()), dyn = (a, s, norm) => { const b = new THREE.BufferAttribute(a, s, norm); b.setUsage(THREE.DynamicDrawUsage); return b; }; this.pos = dyn(new Float32Array(N * 3), 3); this.nor = dyn(new Float32Array(N * 4), 4); this.col = dyn(L.c.slice(), 4, true); for (let i = 0; i < N; i++) this.nor.array[i * 4 + 3] = L.n[i * 4 + 3] / 255;
    g.setAttribute('position', this.pos); g.setAttribute('aN', this.nor); g.setAttribute('normal', this.nor); g.setAttribute('aT', new THREE.BufferAttribute(L.t, 2, true)); g.setAttribute('aC', this.col); this.brk = dyn(new Float32Array(N), 1); g.setAttribute('aB', this.brk); g.setIndex(new THREE.BufferAttribute(L.I, 1)); this.iS = inst([0, 0, 0, 1]); this.iL = inst([0, 0, 0, 0]); for (const [k, a] of [['iS', this.iS], ['iP', inst([0, 0, 0, 0])], ['iL', this.iL], ['iC', inst(view.tint.toArray())]]) g.setAttribute(k, a);
    const m = (this.m = new THREE.InstancedMesh(g, view.mat, 1)); m.setMatrixAt(0, new THREE.Matrix4()); m.frustumCulled = false; if (view.depth) { m.castShadow = m.receiveShadow = true; m.customDepthMaterial = view.depth; } view.group.add(m); this.scale = view.scale; this.fs = new Float32Array(N * 3); this.bend();
  }
  show() {} scrape() {} hide() {} part() { return null; }
  lampOut(k) { if (!this.lit[k]) return false; this.lit[k] = 0; return true; }
  // The windscreen crazes and stays, the other windows fall out. Which corners of the model belong to which window follows from where they are and where they face.
  crack(k) {
    if (this.panes[k]) return false; this.panes[k] = 1; const { S, brk, F } = this, { P, M, N, wheel, def } = S, y0 = F.P[F.ring[F.NR >> 1][F.C + 1] * 3 + 1] - 0.12, zF = F.zF - def.ws[1] - 0.2, zR = F.zF - def.rw[0] + 0.2; for (let i = 0; i < N; i++) { const j = i * 3; if (wheel[i] >= 0 || P[j + 1] < y0) continue; const side = Math.abs(M[j]) > 0.62, of = side ? (P[j] > 0 ? 2 : 3) : P[j + 2] > zF && M[j + 2] > 0 ? 0 : P[j + 2] < zR && M[j + 2] < 0.2 ? 1 : -1; if (of === k) brk.array[i] = k ? 2 : 1; } brk.needsUpdate = true; return true;
  }
  // Follows the skeleton, but only when that has really changed.
  update(soft) { const top = this.carry(soft), { Q, K } = this; let d = 0; for (let i = 0; i < Q.length; i++) d = Math.max(d, Math.abs(Q[i] - K[i])); if (d > 0.012) { K.set(Q); this.bend(); } return top; }
  bend() {
    const { S, B, V, F, shift: H, Q, fs } = this, { N, wheel, g, f, r } = S, [nx, ny] = this.G.N, ps = this.pos.array, no = this.nor.array, co = this.col.array, C = S.t.lod[0].c, I = S.t.lod[0].I, k = this.scale, O = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1].map((v) => v * 4); let moved = false;
    for (let i = 0; i < N; i++) {
      const j = i * 3, w = wheel[i]; if (w >= 0) { const h = F.hubs[w] * 3; ps[j] = (B[j] + Q[h]) * k; ps[j + 1] = (B[j + 1] + Q[h + 1]) * k; ps[j + 2] = (B[j + 2] + Q[h + 2]) * k; continue; }
      const a = f[j], b = f[j + 1], c = f[j + 2], q = g[i] * 4; let x = 0, y = 0, z = 0, d = 0; for (let e = 0; e < 8; e++) { const o = q + O[e], v = (e & 1 ? a : 1 - a) * (e & 2 ? b : 1 - b) * (e & 4 ? c : 1 - c); x += H[o] * v; y += H[o + 1] * v; z += H[o + 2] * v; d += H[o + 3] * v; } // the eight knots round it
      if (d > 0.02) { const m = Math.min(1, d) * 0.07; x += r[j] * m; y += r[j + 1] * m; z += r[j + 2] * m; const u = 1 - 0.42 * Math.min(1, d); co[i * 4] = C[i * 4] * u; co[i * 4 + 1] = C[i * 4 + 1] * u; co[i * 4 + 2] = C[i * 4 + 2] * u; moved = true; } ps[j] = (B[j] + x) * k; ps[j + 1] = (B[j + 1] + y) * k; ps[j + 2] = (B[j + 2] + z) * k;
    }
    // normals: those of the model where it is whole, those of the bent sheets elsewhere
    if (moved) { fs.fill(0); for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = ps[b] - ps[a], uy = ps[b + 1] - ps[a + 1], uz = ps[b + 2] - ps[a + 2], vx = ps[c] - ps[a], vy = ps[c + 1] - ps[a + 1], vz = ps[c + 2] - ps[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; fs[a] += x; fs[a + 1] += y; fs[a + 2] += z; fs[b] += x; fs[b + 1] += y; fs[b + 2] += z; fs[c] += x; fs[c + 1] += y; fs[c + 2] += z; } }
    for (let i = 0; i < N; i++) { const j = i * 3, q = i * 4; let x = V[j], y = V[j + 1], z = V[j + 2]; if (moved && wheel[i] < 0 && co[q] !== C[q]) { const l = Math.hypot(fs[j], fs[j + 1], fs[j + 2]); if (l > 1e-6) { x = fs[j] / l; y = fs[j + 1] / l; z = fs[j + 2] / l; } } no[q] = x * 0.5 + 0.5; no[q + 1] = y * 0.5 + 0.5; no[q + 2] = z * 0.5 + 0.5; } this.pos.needsUpdate = this.nor.needsUpdate = this.col.needsUpdate = true;
  }
  mend() {} dispose() { this.m.removeFromParent(); this.g.dispose(); this.m.dispose(); }
}
