// Soft bodies for crashes: points with mass joined by struts that spring, bend for good and tear.
//
// Each car is stepped 1920 times a second. Struts push back like springs until their strength is reached, then they give way and keep the new
// length; pulled too far they snap. The cabin is held together a second time as a whole, because struts this light could not be stiff enough.
// Nothing here knows about pictures or rules of the game: see crash.js for how a car gets in and out of this state.
import { DT } from './physics.js';
import { clamp } from './util.js';

export const SUB = 16, H = DT / SUB, G = 9.81, WAKE = 2.1; // WAKE: a blow of this many metres a second bends metal, less than that only rubs
const STRENGTH = 11500, STIFF = 1.25e6, SKIN = 0.02, DEEP = 0.24;

// Turns the vector (x, y, z) by the quaternion q.
export const turn = (q, x, y, z, o = [0, 0, 0]) => { const [a, b, c, w] = q, tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); o[0] = x + w * tx + b * tz - c * ty; o[1] = y + w * ty + c * tx - a * tz; o[2] = z + w * tz + a * ty - b * tx; return o; };
export const back = (q, x, y, z, o) => turn([-q[0], -q[1], -q[2], q[3]], x, y, z, o);

export class Soft {
  // o: { kg: weight, low: how far the body is let down on its wheels, out: how much further out they stand }
  constructor(F, o = {}) {
    const n = this.n = F.n, b = F.B.length, P = this.P0 = Float64Array.from(F.P), grow = o.kg ? o.kg / F.kg : 1; this.F = F; this.on = false; F.hubs.forEach((h, k) => { P[h * 3 + 1] += o.low ?? 0; P[h * 3] += (k % 2 ? -1 : 1) * (o.out ?? 0); }); this.m = Float64Array.from(F.M, (v) => v * grow); this.im = this.m.map((v) => 1 / v); this.i3 = new Float64Array(n * 3).map((_, i) => 1 / this.m[(i / 3) | 0]); this.kg = this.m.reduce((a, v) => a + v, 0);
    this.X = new Float64Array(n * 3); this.V = new Float64Array(n * 3); this.P = P.slice(); // where every point is, how it moves, and where it belongs in the car's own frame
    this.a = new Uint16Array(b); this.b = new Uint16Array(b); this.L = new Float64Array(b); this.L0 = new Float64Array(b); this.K = new Float64Array(b); this.C = new Float64Array(b); this.Y = new Float64Array(b); this.K0 = new Float64Array(b); this.snap = new Float64Array(b);
    // stiffness is as high as the lightest end can take at this step length
    const load = new Float64Array(n), y = STRENGTH * Math.pow(this.kg / 1500, 0.9); F.B.forEach(([i, j, , k]) => { load[i] += k; load[j] += k; });
    F.B.forEach(([i, j, f, k, s], e) => { const l = Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]), top = 1.9 * Math.min(this.m[i] / load[i], this.m[j] / load[j]) / (H * H), K = Math.min(STIFF * k * (0.34 / Math.max(0.2, l)) * (this.kg / 1500), top * k), mu = 1 / (this.im[i] + this.im[j]); this.a[e] = i * 3; this.b[e] = j * 3; this.L[e] = this.L0[e] = l; this.K[e] = this.K0[e] = K; this.C[e] = 0.24 * Math.sqrt(K * mu); this.Y[e] = Math.max(1200, f * y); this.snap[e] = 1 + s; });
    // the cabin as a whole
    this.core = Uint16Array.from(F.core, (i) => i * 3); this.cs = Float64Array.from(F.core, (i) => clamp(0.075 * F.str[i], 0.022, 0.26) / H); this.cl = Float64Array.from(F.core, (i) => clamp(0.0036 * F.str[i], 0.0025, 0.012)); this.cw = Float64Array.from(F.core, (i, k) => this.m[i] * this.cs[k]); this.co0 = [0, 0, 0]; this.q = [0, 0, 0, 1]; this.cm = [0, 0, 0]; this.c0 = [0, 0, 0]; this.centre(); this.t = [0, 0, 0]; this.w = [0, 0, 0];
    this.hub = F.hubs.map((h, k) => ({ h: h * 3, r: F.r[k], tw: F.tw[k], N0: 0, N: 0, gx: 0, gy: 1, gz: 0, gd: -1e9, fx: 0, fy: 0, fz: 0, on: false, lift: 0, off: false, flat: 0, roll: true }));
    this.deg0 = new Uint8Array(n); for (const [i, j] of F.B) { this.deg0[i]++; this.deg0[j]++; } this.deg = this.deg0.slice(); // struts still holding each point
    this.S = new Float32Array(n); // how far each point's struts have been bent for good
    this.cn = 0; this.ci = new Uint16Array(n * 3); this.cp = new Float64Array(n * 12); this.co = new Uint8Array(n * 3); this.cg = new Uint8Array(n * 3); this.gl = []; this.J = new Float64Array(n); this.tc = new Uint8Array(n); this.isHub = new Int8Array(n).fill(-1); F.hubs.forEach((h, k) => { this.isHub[h] = k; }); this.hit = 0; this.hitAt = [0, 0, 0]; this.floor = 0; this.push = [0, 0]; this.pushAt = 0; this.al = () => 0; this.torn = 0; this.bent = 0; this.ax = [1, 0, 0];
  }
  centre() { const { core, P, m, cw } = this; let x = 0, y = 0, z = 0, s = 0, M = 0; for (let k = 0; k < core.length; k++) { const i = core[k], w = cw[k]; x += P[i] * w; y += P[i + 1] * w; z += P[i + 2] * w; s += w; M += m[i / 3]; } this.wc = s; this.mc = M; this.c0[0] = x / s; this.c0[1] = y / s; this.c0[2] = z / s; }

  // Brings the points into the world. pos: where the car's own origin is; q: how it is turned; v: speed of its balance point; w: spin.
  wake(pos, q, v, w) {
    const { P, X, V, n, m } = this, o = [0, 0, 0]; let gx = 0, gy = 0, gz = 0; for (let i = 0; i < n; i++) { turn(q, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], o); X[i * 3] = pos[0] + o[0]; X[i * 3 + 1] = pos[1] + o[1]; X[i * 3 + 2] = pos[2] + o[2]; gx += X[i * 3] * m[i]; gy += X[i * 3 + 1] * m[i]; gz += X[i * 3 + 2] * m[i]; }
    gx /= this.kg; gy /= this.kg; gz /= this.kg; for (let i = 0; i < n; i++) { const x = X[i * 3] - gx, y = X[i * 3 + 1] - gy, z = X[i * 3 + 2] - gz; V[i * 3] = v[0] + w[1] * z - w[2] * y; V[i * 3 + 1] = v[1] + w[2] * x - w[0] * z; V[i * 3 + 2] = v[2] + w[0] * y - w[1] * x; }
    for (let k = 0; k < 4; k++) this.q[k] = q[k]; this.fit(6);
  }
  // Best turn and place of the cabin. Afterwards t and q say where the car's own origin is.
  fit(steps = 2) {
    const { core, X, P, cw, cm, c0, q } = this; let x = 0, y = 0, z = 0; for (let k = 0; k < core.length; k++) { const i = core[k], w = cw[k]; x += X[i] * w; y += X[i + 1] * w; z += X[i + 2] * w; } const M = this.wc; cm[0] = x /= M; cm[1] = y /= M; cm[2] = z /= M;
    let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0, l = 0; const p0 = c0[0], p1 = c0[1], p2 = c0[2];
    for (let k = 0; k < core.length; k++) { const i = core[k], w = cw[k], u = (X[i] - x) * w, v = (X[i + 1] - y) * w, s = (X[i + 2] - z) * w, r0 = P[i] - p0, r1 = P[i + 1] - p1, r2 = P[i + 2] - p2; a += u * r0; b += v * r0; c += s * r0; d += u * r1; e += v * r1; f += s * r1; g += u * r2; h += v * r2; l += s * r2; }
    let [qx, qy, qz, qw] = q;
    for (let it = 0; it < steps; it++) { // Newton's method on the angle that is still missing; a slower one would lag behind and brake every spin
      const r00 = 1 - 2 * (qy * qy + qz * qz), r10 = 2 * (qx * qy + qw * qz), r20 = 2 * (qx * qz - qw * qy), r01 = 2 * (qx * qy - qw * qz), r11 = 1 - 2 * (qx * qx + qz * qz), r21 = 2 * (qy * qz + qw * qx), r02 = 2 * (qx * qz + qw * qy), r12 = 2 * (qy * qz - qw * qx), r22 = 1 - 2 * (qx * qx + qy * qy);
      const tx = r10 * c - r20 * b + r11 * f - r21 * e + r12 * l - r22 * h, ty = r20 * a - r00 * c + r21 * d - r01 * f + r22 * g - r02 * l, tz = r00 * b - r10 * a + r01 * e - r11 * d + r02 * h - r12 * g;
      const Qx = a * r00 + d * r01 + g * r02, Qy = b * r10 + e * r11 + h * r12, Qz = c * r20 + f * r21 + l * r22, xy = -(a * r10 + d * r11 + g * r12 + b * r00 + e * r01 + h * r02) / 2, xz = -(a * r20 + d * r21 + g * r22 + c * r00 + f * r01 + l * r02) / 2, yz = -(b * r20 + e * r21 + h * r22 + c * r10 + f * r11 + l * r12) / 2, A = Math.max(1e-6, Qy + Qz), B = Math.max(1e-6, Qx + Qz), C = Math.max(1e-6, Qx + Qy);
      const k00 = B * C - yz * yz, k01 = xz * yz - xy * C, k02 = xy * yz - B * xz, dt = A * k00 + xy * k01 + xz * k02, is = 1 / (Math.abs(dt) > 1e-9 ? dt : 1e-9); let wx = (k00 * tx + k01 * ty + k02 * tz) * is, wy = (k01 * tx + (A * C - xz * xz) * ty + (xy * xz - A * yz) * tz) * is, wz = (k02 * tx + (xy * xz - A * yz) * ty + (A * B - xy * xy) * tz) * is, w = Math.sqrt(wx * wx + wy * wy + wz * wz); if (w < 1e-9 || !(w < 1e6)) break; if (w > 0.5) { const k = 0.5 / w; wx *= k; wy *= k; wz *= k; w = 0.5; }
      const sn = Math.sin(w / 2) / w, cs = Math.cos(w / 2), ax = wx * sn, ay = wy * sn, az = wz * sn, nx = cs * qx + ax * qw + ay * qz - az * qy, ny = cs * qy - ax * qz + ay * qw + az * qx, nz = cs * qz + ax * qy - ay * qx + az * qw, nw = cs * qw - ax * qx - ay * qy - az * qz, nl = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw); qx = nx * nl; qy = ny * nl; qz = nz * nl; qw = nw * nl;
    }
    q[0] = qx; q[1] = qy; q[2] = qz; q[3] = qw; const o = turn(q, p0, p1, p2, this._o ??= [0, 0, 0]); this.t[0] = x - o[0]; this.t[1] = y - o[1]; this.t[2] = z - o[2];
  }
  // Speed v and place g of the whole car's balance point; spin() has the cabin's.
  motion() { const { X, V, m, n } = this; let vx = 0, vy = 0, vz = 0, x = 0, y = 0, z = 0; for (let i = 0; i < n; i++) { const w = m[i], j = i * 3; vx += V[j] * w; vy += V[j + 1] * w; vz += V[j + 2] * w; x += X[j] * w; y += X[j + 1] * w; z += X[j + 2] * w; } const M = 1 / this.kg, v = this.v ??= [0, 0, 0], g = this.g ??= [0, 0, 0]; v[0] = vx * M; v[1] = vy * M; v[2] = vz * M; g[0] = x * M; g[1] = y * M; g[2] = z * M; this.spin(); return this; }

  // ---------- one of the sixteen small steps ----------
  struts() {
    const { a, b, L, L0, K, C, Y, X, V, i3, n: pts } = this, n = a.length, N = pts * 3; if (X.length < N || V.length < N || i3.length < N || b.length < n || L.length < n || L0.length < n || K.length < n || C.length < n || Y.length < n) return; let bent = 0;
    for (let e = 0; e < n; e++) {
      const k = K[e]; if (k === 0) continue; const i = a[e], j = b[e], dx = X[j] - X[i], dy = X[j + 1] - X[i + 1], dz = X[j + 2] - X[i + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9, L1 = L[e], r = (V[j] - V[i]) * dx + (V[j + 1] - V[i + 1]) * dy + (V[j + 2] - V[i + 2]) * dz, y = Y[e]; let f = k * (l - L1);
      if (f > y || f < -y) { f = this.yield(e, f, k, y); if (f === 0) continue; bent += f; } else if (L1 !== L0[e] && f * r <= 0) f *= 0.55; // bent metal gives back little of what it took
      f = (f + C[e] * r / l) / l * H; const p = f * i3[i], q = f * i3[j]; V[i] += dx * p; V[i + 1] += dy * p; V[i + 2] += dz * p; V[j] -= dx * q; V[j + 1] -= dy * q; V[j + 2] -= dz * q;
    }
    return bent;
  }
  // A strut past its strength: pulled out of shape until it snaps, or crushed, which gets harder the shorter it is.
  yield(e, f, k, y) {
    const { a, b, L, L0, K, S, snap } = this, i = a[e] / 3, j = b[e] / 3; if (f > y) { const r = L[e] / L0[e] - snap[e]; if (r > 0) { y *= 1 + 14 * r; if (f <= y) return f; } const over = (f - y) / k; L[e] += over; this.bent += over * y; S[i] += over; S[j] += over; if (L[e] > L0[e] * snap[e] && this.deg[i] > 6 && this.deg[j] > 6) { K[e] = 0; this.deg[i]--; this.deg[j]--; this.torn++; return 0; } return y; }
    const u = Math.max(0, 1 - L[e] / L0[e]), h = y * (1 + 9 * u * u * u + (u > 0.72 ? 400 * (u - 0.72) : 0)); if (f < -h) { const over = (f + h) / k; L[e] += over; this.bent -= over * h; S[i] -= over; S[j] -= over; return -h; } return f;
  }
  // The cabin springs back to its shape as a whole; hit hard enough in one place it stays dented there.
  cabin() {
    this.fit(1); this.spin(); const { core, X, V, P, cm, c0, q, u, w, o, S } = this, qx = q[0], qy = q[1], qz = q[2], qw = q[3], r00 = 1 - 2 * (qy * qy + qz * qz), r10 = 2 * (qx * qy + qw * qz), r20 = 2 * (qx * qz - qw * qy), r01 = 2 * (qx * qy - qw * qz), r11 = 1 - 2 * (qx * qx + qz * qz), r21 = 2 * (qy * qz + qw * qx), r02 = 2 * (qx * qz + qw * qy), r12 = 2 * (qy * qz - qw * qx), r22 = 1 - 2 * (qx * qx + qy * qy), { cs, cl } = this, be = 0.16; let dent = false;
    for (let k = 0; k < core.length; k++) {
      const i = core[k], al = cs[k], lim = cl[k], x = P[i] - c0[0], y = P[i + 1] - c0[1], z = P[i + 2] - c0[2], gx = r00 * x + r01 * y + r02 * z, gy = r10 * x + r11 * y + r12 * z, gz = r20 * x + r21 * y + r22 * z; let dx = gx + cm[0] - X[i], dy = gy + cm[1] - X[i + 1], dz = gz + cm[2] - X[i + 2]; const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > lim) { const s = (d - lim) / d, ex = dx * s, ey = dy * s, ez = dz * s; P[i] -= r00 * ex + r10 * ey + r20 * ez; P[i + 1] -= r01 * ex + r11 * ey + r21 * ez; P[i + 2] -= r02 * ex + r12 * ey + r22 * ez; dx -= ex; dy -= ey; dz -= ez; S[i / 3 | 0] += d - lim; dent = true; }
      const hx = X[i] - o[0], hy = X[i + 1] - o[1], hz = X[i + 2] - o[2]; V[i] += dx * al + (u[0] + w[1] * hz - w[2] * hy - V[i]) * be; V[i + 1] += dy * al + (u[1] + w[2] * hx - w[0] * hz - V[i + 1]) * be; V[i + 2] += dz * al + (u[2] + w[0] * hy - w[1] * hx - V[i + 2]) * be;
    }
    if (dent) this.centre();
  }
  // How the cabin moves: speed u of its balance point o, and spin w.
  spin() {
    const { X, V, m, core, w: W } = this, o = this.o ??= [0, 0, 0], v = this.u ??= [0, 0, 0], n = core.length; let ux = 0, uy = 0, uz = 0, cx = 0, cy = 0, cz = 0; for (let k = 0; k < n; k++) { const i = core[k], w = m[i / 3]; ux += V[i] * w; uy += V[i + 1] * w; uz += V[i + 2] * w; cx += X[i] * w; cy += X[i + 1] * w; cz += X[i + 2] * w; } const M = 1 / this.mc; ux *= M; uy *= M; uz *= M; cx *= M; cy *= M; cz *= M; let a = 1e-6, b = 1e-6, c = 1e-6, d = 0, e = 0, f = 0, lx = 0, ly = 0, lz = 0;
    for (let k = 0; k < n; k++) { const i = core[k], w = m[i / 3], rx = X[i] - cx, ry = X[i + 1] - cy, rz = X[i + 2] - cz, px = V[i] - ux, py = V[i + 1] - uy, pz = V[i + 2] - uz; a += w * (ry * ry + rz * rz); b += w * (rx * rx + rz * rz); c += w * (rx * rx + ry * ry); d -= w * rx * ry; e -= w * rx * rz; f -= w * ry * rz; lx += w * (ry * pz - rz * py); ly += w * (rz * px - rx * pz); lz += w * (rx * py - ry * px); }
    const c00 = b * c - f * f, c01 = e * f - d * c, c02 = d * f - b * e, D = 1 / (a * c00 + d * c01 + e * c02); W[0] = (c00 * lx + c01 * ly + c02 * lz) * D; W[1] = (c01 * lx + (a * c - e * e) * ly + (d * e - a * f) * lz) * D; W[2] = (c02 * lx + (d * e - a * f) * ly + (a * b - d * d) * lz) * D; o[0] = cx; o[1] = cy; o[2] = cz; v[0] = ux; v[1] = uy; v[2] = uz;
  }
  // Springs, dampers and tyre forces at the four hubs.
  wheels() {
    const { X, V, im, q } = this, ax = 1 - 2 * (q[1] * q[1] + q[2] * q[2]), ay = 2 * (q[0] * q[1] + q[3] * q[2]), az = 2 * (q[0] * q[2] - q[3] * q[1]);
    for (let k = 0; k < 4; k++) {
      const w = this.hub[k], i = w.h; if (w.off) { w.N = 0; continue; } const gx = w.gx, gy = w.gy, gz = w.gz, d = X[i] * gx + X[i + 1] * gy + X[i + 2] * gz - w.gd, s = ax * gx + ay * gy + az * gz, up = Math.sqrt(Math.max(0, 1 - s * s)), r = w.r - w.flat; w.roll = Math.abs(s) < 0.62;
      if (w.roll) {
        const x = r * up + w.tw * 0.5 * Math.abs(s) - d, vn = V[i] * gx + V[i + 1] * gy + V[i + 2] * gz; let N = w.N0 + w.ks * x - w.cs * vn; if (x > 0.075) N += w.ks * 7 * (x - 0.075) - w.cs * 1.5 * Math.min(0, vn); if (x < -0.09 || N < 0) N = 0; w.sum += N; const f = Math.min(N, 160000) * im[i / 3] * H; V[i] += gx * f + w.fx * im[i / 3] * H; V[i + 1] += gy * f + w.fy * im[i / 3] * H; V[i + 2] += gz * f + w.fz * im[i / 3] * H; w.lift = clamp(x, -0.09, 0.11); if (x > 0.14) { const c = (x - 0.14) * 0.3; X[i] += gx * c; X[i + 1] += gy * c; X[i + 2] += gz * c; if (vn < 0) { V[i] -= gx * vn; V[i + 1] -= gy * vn; V[i + 2] -= gz * vn; } }
      } else { w.N = 0; w.lift = 0; const x = r * up + w.tw * 0.5 * Math.abs(s) - d; if (x > 0) this.touch(i, gx, gy, gz, x, 0.75); }
    }
  }
  // Stops point i from going further into something solid. Returns how hard it struck.
  touch(i, nx, ny, nz, deep, mu) {
    const { X, V } = this, up = Math.min(0.0035 + deep * 0.05, deep * 0.3); X[i] += nx * up; X[i + 1] += ny * up; X[i + 2] += nz * up; const vn = V[i] * nx + V[i + 1] * ny + V[i + 2] * nz; if (vn >= 0) return 0; const j = -vn; let vx = V[i] + nx * j, vy = V[i + 1] + ny * j, vz = V[i + 2] + nz * j; const vt = Math.sqrt(vx * vx + vy * vy + vz * vz), f = vt > 1e-6 ? Math.max(0, 1 - mu * j / vt) : 0; V[i] = vx * f; V[i + 1] = vy * f; V[i + 2] = vz * f; return j;
  }
  // The same against something that gives way, like a car that has no soft body: { x, z, wx, wz, r: how it moves, im, iI: one over its weight and its inertia }.
  shove(i, nx, ny, nz, deep, o) {
    const { X, V } = this, k = i / 3, im = this.im[k], up = Math.min(0.0035 + deep * 0.05, deep * 0.3); X[i] += nx * up; X[i + 1] += ny * up; X[i + 2] += nz * up; const rx = X[i] - o.x, rz = X[i + 2] - o.z, ux = V[i] - o.wx - o.r * rz, uy = V[i + 1], uz = V[i + 2] - o.wz + o.r * rx, vn = ux * nx + uy * ny + uz * nz; if (vn >= 0) return 0;
    const q = rz * nx - rx * nz, w = im + o.im * (nx * nx + nz * nz) + q * q * o.iI, j = -vn / w, tx = ux - vn * nx, ty = uy - vn * ny, tz = uz - vn * nz, vt = Math.sqrt(tx * tx + ty * ty + tz * tz), f = vt > 1e-6 ? Math.min(0.3 * j, vt / w) / vt : 0, jx = nx * j - tx * f, jy = ny * j - ty * f, jz = nz * j - tz * f;
    V[i] += jx * im; V[i + 1] += jy * im; V[i + 2] += jz * im; o.wx -= jx * o.im; o.wz -= jz * o.im; o.r -= (rz * jx - rx * jz) * o.iI; this.J[k] += j; if (-vn > o.hit) { o.hit = -vn; o.hx = X[i]; o.hz = X[i + 2]; } return -vn;
  }
  // The solid planes each point may meet in this tick, found beforehand by solids.js. by: 1 road, 2 barrier (18 on the right), 3 land, 4 anything else.
  planes() {
    const { X, cn, ci, cp, co, cg, J, m, tc } = this; for (let c = 0; c < cn; c++) {
      const i = ci[c], p = c * 4, o = cg[c] ? this.gl[cg[c] - 1] : null; if (o) cp[p + 3] += H * ((o.wx + o.r * (X[i + 2] - o.z)) * cp[p] + (o.wz - o.r * (X[i] - o.x)) * cp[p + 2]); const d = X[i] * cp[p] + X[i + 1] * cp[p + 1] + X[i + 2] * cp[p + 2] - cp[p + 3]; if (d >= 0) continue; const by = co[c], j = o ? this.shove(i, cp[p], cp[p + 1], cp[p + 2], -d, o) : this.touch(i, cp[p], cp[p + 1], cp[p + 2], -d, by === 1 || by === 3 ? 0.52 : 0.34), k = i / 3; tc[k] = by; if (!j) continue; if (!o) J[k] += j * m[k];
      if (by === 2 || by === 18) { this.push[by === 2 ? 0 : 1] += j * m[k]; this.pushAt += j * m[k] * this.al(X[i], X[i + 2]); } if (by === 1 || by === 3) { if (j > this.floor) this.floor = j; } else if (j > this.hit) { this.hit = j; this.hitAt[0] = X[i]; this.hitAt[1] = X[i + 1]; this.hitAt[2] = X[i + 2]; }
    }
  }
  plane(i, nx, ny, nz, d, by = 1, body = null) {
    const h = this.isHub[i], c = this.cn; if (c >= this.ci.length) return; if (h >= 0) { const w = this.hub[h]; if (w.off || by === 1 || by === 3) return; const a = this.ax, s = nx * a[0] + ny * a[1] + nz * a[2]; d += w.r * Math.sqrt(Math.max(0, 1 - s * s)) + w.tw * 0.5 * Math.abs(s); }
    this.ci[c] = i * 3; const p = c * 4; this.cp[p] = nx; this.cp[p + 1] = ny; this.cp[p + 2] = nz; this.cp[p + 3] = d; this.co[c] = by; this.cg[c] = body ? this.gl.indexOf(body) + 1 || this.gl.push(body) : 0; this.cn++;
  }
  move() { const { X, V, n } = this, N = n * 3, g = G * H; for (let i = 0; i < N; i += 3) { X[i] += V[i] * H; X[i + 1] += V[i + 1] * H; X[i + 2] += V[i + 2] * H; V[i + 1] -= g; } }

  // ---------- keeping and mending ----------
  // Writes the points down in the car's own frame, for when it goes back to normal driving.
  store() { const { X, P, n, q, t } = this, o = [0, 0, 0]; this.fit(4); for (let i = 0; i < n * 3; i += 3) { back(q, X[i] - t[0], X[i + 1] - t[1], X[i + 2] - t[2], o); P[i] = o[0]; P[i + 1] = o[1]; P[i + 2] = o[2]; } this.centre(); }
  mend() { this.P.set(this.P0); this.on = false; this.L.set(this.L0); this.K.set(this.K0); this.deg.set(this.deg0); this.S.fill(0); this.J.fill(0); this.torn = this.bent = 0; this.centre(); for (const w of this.hub) { w.off = false; w.flat = 0; w.lift = 0; } }
  get energy() { let e = 0; const { V, m, n } = this; for (let i = 0; i < n; i++) e += m[i] * (V[i * 3] ** 2 + V[i * 3 + 1] ** 2 + V[i * 3 + 2] ** 2) / 2; return e; }
}

// Which way every piece of skin faces on an unbent car.
function outward(F) { const { tris: T, P } = F, W = new Float32Array(T.length); for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, d = T[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = 1 / (Math.hypot(nx, ny, nz) + 1e-9); W[t] = nx * l; W[t + 1] = ny * l; W[t + 2] = nz * l; } return W; }

// ---------- two cars ----------
// Points of one against the skin of the other. Candidates are picked once per tick.
export class Pair {
  constructor(A, B) { this.A = A; this.B = B; this.l = [new Uint16Array(8000), new Uint16Array(8000)]; this.c = [0, 0]; this.hit = 0; this.at = [0, 0, 0]; this.j = [0, 0, 0]; this.tug = 0; this.free = 0; }
  // Bumpers that have hooked into each other hold two cars together. Real ones tear out after a moment; these let go of each other for a moment.
  hooked(dt) { const { A, B, j } = this, x = A.g[0] - B.g[0], y = A.g[1] - B.g[1], z = A.g[2] - B.g[2], d = (j[0] * x + j[1] * y + j[2] * z) / (Math.hypot(x, y, z) || 1); this.tug = d < -8 ? this.tug + dt : Math.max(0, this.tug - dt * 0.4); j[0] = j[1] = j[2] = 0; if (this.tug > 0.1) { this.tug = 0; this.free = 0.32; } }
  find() {
    this.sel(this.A, this.B, 0); this.sel(this.B, this.A, 1); return this.c[0] + this.c[1];
  }
  sel(A, B, k) {
    const { X, n } = A, Y = B.X, T = B.F.tris, L = this.l[k], bx = B.box, rs = 0.5; let c = 0; const N = B.tn ??= new Float64Array(T.length * 3), W = B.F.way ??= outward(B.F), sg = B.ts ??= new Int8Array(T.length / 3), [qa, qb, qc] = [turn(B.q, 1, 0, 0), turn(B.q, 0, 1, 0), turn(B.q, 0, 0, 1)]; // triangle normals and middles, worked out once per tick
    for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, d = T[t + 2] * 3, ux = Y[b] - Y[a], uy = Y[b + 1] - Y[a + 1], uz = Y[b + 2] - Y[a + 2], vx = Y[d] - Y[a], vy = Y[d + 1] - Y[a + 1], vz = Y[d + 2] - Y[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-9), o = t * 3, w = ((qa[0] * W[t] + qb[0] * W[t + 1] + qc[0] * W[t + 2]) * nx + (qa[1] * W[t] + qb[1] * W[t + 1] + qc[1] * W[t + 2]) * ny + (qa[2] * W[t] + qb[2] * W[t + 1] + qc[2] * W[t + 2]) * nz) * l, m = w < 0 ? -l : l; sg[t / 3] = w > 0.12 ? 1 : w < -0.12 ? -1 : 0; // folded metal still faces outwards
      N[o] = nx * m; N[o + 1] = ny * m; N[o + 2] = nz * m; N[o + 3] = (Y[a] + Y[b] + Y[d]) / 3; N[o + 4] = (Y[a + 1] + Y[b + 1] + Y[d + 1]) / 3; N[o + 5] = (Y[a + 2] + Y[b + 2] + Y[d + 2]) / 3; N[o + 6] = 0.09 + Math.max((Y[a] - N[o + 3]) ** 2 + (Y[a + 1] - N[o + 4]) ** 2 + (Y[a + 2] - N[o + 5]) ** 2, (Y[b] - N[o + 3]) ** 2 + (Y[b + 1] - N[o + 4]) ** 2 + (Y[b + 2] - N[o + 5]) ** 2, (Y[d] - N[o + 3]) ** 2 + (Y[d + 1] - N[o + 4]) ** 2 + (Y[d + 2] - N[o + 5]) ** 2); }
    for (let i = 0; i < n * 3 && c < L.length - 2; i += 3) {
      const x = X[i], y = X[i + 1], z = X[i + 2]; if (x < bx[0] || x > bx[3] || y < bx[1] || y > bx[4] || z < bx[2] || z > bx[5]) continue;
      for (let o = 0; o < N.length && c < L.length - 2; o += 9) { if (!sg[o / 9]) continue; const dx = x - N[o + 3], dz = z - N[o + 5]; if (dx > rs || dx < -rs || dz > rs || dz < -rs) continue; const dy = y - N[o + 4], e = dx * N[o] + dy * N[o + 1] + dz * N[o + 2]; if (e > 0.4 || e < -DEEP - 0.12 || dx * dx + dy * dy + dz * dz - e * e > N[o + 6]) continue; L[c] = i; L[c + 1] = o / 3; c += 2; }
    } this.c[k] = c;
  }
  solve() { this.half(this.A, this.B, this.l[0], this.c[0], 1); this.half(this.B, this.A, this.l[1], this.c[1], -1); }
  half(A, B, L, c, way) {
    const J = this.j, X = A.X, V = A.V, Y = B.X, U = B.V, T = B.F.tris, ia = A.im, ib = B.im, sg = B.ts;
    for (let k = 0; k < c; k += 2) {
      const i = L[k], t = L[k + 1], a = T[t] * 3, b = T[t + 1] * 3, d = T[t + 2] * 3, ax = Y[a], ay = Y[a + 1], az = Y[a + 2], ux = Y[b] - ax, uy = Y[b + 1] - ay, uz = Y[b + 2] - az, vx = Y[d] - ax, vy = Y[d + 1] - ay, vz = Y[d + 2] - az, px = X[i] - ax, py = X[i + 1] - ay, pz = X[i + 2] - az; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const s2 = nx * nx + ny * ny + nz * nz; if (s2 < 1e-8) continue; const f0 = sg[t / 3], is = f0 / Math.sqrt(s2); nx *= is; ny *= is; nz *= is; const e = px * nx + py * ny + pz * nz; if (e > SKIN || e < -DEEP) continue;
      // where in the triangle
      const cx = py * vz - pz * vy, cy = pz * vx - px * vz, cz = px * vy - py * vx, wb = (cx * nx + cy * ny + cz * nz) * is, dx = uy * pz - uz * py, dy = uz * px - ux * pz, dz = ux * py - uy * px, wc = (dx * nx + dy * ny + dz * nz) * is, wa = 1 - wb - wc; if (wa < -0.04 || wb < -0.04 || wc < -0.04) continue;
      const mi = ia[i / 3], ma = ib[a / 3], mb = ib[b / 3], mc = ib[d / 3], W = mi + wa * wa * ma + wb * wb * mb + wc * wc * mc, push = Math.min(0.004, (SKIN - e) * 0.2) / W;
      const rx = V[i] - wa * U[a] - wb * U[b] - wc * U[d], ry = V[i + 1] - wa * U[a + 1] - wb * U[b + 1] - wc * U[d + 1], rz = V[i + 2] - wa * U[a + 2] - wb * U[b + 2] - wc * U[d + 2], vn = rx * nx + ry * ny + rz * nz;
      X[i] += nx * push * mi; X[i + 1] += ny * push * mi; X[i + 2] += nz * push * mi; Y[a] -= nx * push * wa * ma; Y[a + 1] -= ny * push * wa * ma; Y[a + 2] -= nz * push * wa * ma; Y[b] -= nx * push * wb * mb; Y[b + 1] -= ny * push * wb * mb; Y[b + 2] -= nz * push * wb * mb; Y[d] -= nx * push * wc * mc; Y[d + 1] -= ny * push * wc * mc; Y[d + 2] -= nz * push * wc * mc;
      if (vn >= 0) continue; const j = -vn / W, tx = rx - vn * nx, ty = ry - vn * ny, tz = rz - vn * nz, vt = Math.sqrt(tx * tx + ty * ty + tz * tz), f = vt > 1e-6 ? Math.min(0.24 * j, vt / W) / vt : 0, jx = nx * j - tx * f, jy = ny * j - ty * f, jz = nz * j - tz * f;
      J[0] += jx * way; J[1] += jy * way; J[2] += jz * way; V[i] += jx * mi; V[i + 1] += jy * mi; V[i + 2] += jz * mi; U[a] -= jx * wa * ma; U[a + 1] -= jy * wa * ma; U[a + 2] -= jz * wa * ma; U[b] -= jx * wb * mb; U[b + 1] -= jy * wb * mb; U[b + 2] -= jz * wb * mb; U[d] -= jx * wc * mc; U[d + 1] -= jy * wc * mc; U[d + 2] -= jz * wc * mc;
      A.J[i / 3] += j; B.J[a / 3] += j * 0.33; B.J[b / 3] += j * 0.33; B.J[d / 3] += j * 0.33; if (-vn > this.hit) { this.hit = -vn; this.at[0] = X[i]; this.at[1] = X[i + 1]; this.at[2] = X[i + 2]; }
    }
  }
}
// Two cars hooked into each other are eased apart: their cabins, a little smaller than life, may not overlap. Returns how deep they were.
export function part(A, B) {
  const box = (s) => { const f = turn(s.q, 0, 0, 1), l = turn(s.q, 1, 0, 0), c = turn(s.q, ...s.c0), n = Math.hypot(f[0], f[2]) || 1, m = Math.hypot(l[0], l[2]) || 1; return { x: s.t[0] + c[0], y: s.t[1] + c[1], z: s.t[2] + c[2], f: [f[0] / n, f[2] / n], l: [l[0] / m, l[2] / m], hl: s.F.half, hw: s.F.W2 * 0.86 }; }, a = box(A), b = box(B), rx = b.x - a.x, rz = b.z - a.z; if (Math.abs(a.y - b.y) > 0.9 || rx * rx + rz * rz > 16) return 0; let best = 9, nx = 0, nz = 0;
  for (const [ux, uz] of [a.f, a.l, b.f, b.l]) { const p = rx * ux + rz * uz, R = (q) => q.hl * Math.abs(q.f[0] * ux + q.f[1] * uz) + q.hw * Math.abs(q.l[0] * ux + q.l[1] * uz), o = R(a) + R(b) - Math.abs(p); if (o <= 0) return 0; if (o < best) { best = o; const g = p < 0 ? -1 : 1; nx = ux * g; nz = uz * g; } }
  const v = Math.min(1.6, best * 9), rel = (B.v[0] - A.v[0]) * nx + (B.v[2] - A.v[2]) * nz, dv = Math.max(0, v - rel) * 0.5, M = A.kg + B.kg; for (const [s, k] of [[A, -B.kg / M], [B, A.kg / M]]) { const V = s.V, x = nx * dv * k, z = nz * dv * k; for (let i = 0; i < V.length; i += 3) { V[i] += x; V[i + 2] += z; } } return best;
}
export const bounds = (s, pad = 0.3) => { const { X, n } = s, b = s.box ??= new Float64Array(6); let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (let i = 0; i < n * 3; i += 3) { const x = X[i], y = X[i + 1], z = X[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; } b[0] = x0 - pad; b[1] = y0 - pad; b[2] = z0 - pad; b[3] = x1 + pad; b[4] = y1 + pad; b[5] = z1 + pad; return b; };

// One tick of 1/120 s for everything that is soft right now.
export function advance(list, pairs) {
  for (const s of list) { s.hit = s.floor = 0; s.J.fill(0); s.tc.fill(0); s.push[0] = s.push[1] = s.pushAt = 0; turn(s.q, 1, 0, 0, s.ax); for (const w of s.hub) w.sum = 0; } for (const p of pairs) p.hit = 0;
  for (let k = 0; k < SUB; k++) {
    for (const s of list) { s.struts(); s.wheels(); if (k & 1) s.cabin(); s.planes(); } if (k & 1) for (const p of pairs) p.solve(); for (const s of list) s.move();
  }
  for (const s of list) { s.fit(2); s.motion(); for (const w of s.hub) w.N = w.sum / SUB; }
}
