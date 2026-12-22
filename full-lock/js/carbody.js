// Procedural car bodies. Every car is described by a handful of side, top and front view curves in metres
// (see cars.js); this module turns them into meshes with a shared livery atlas layout.
//
// Coordinates: x = car's left, y = up, z = forward. `s` is the distance back from the front bumper.
import * as THREE from '../vendor/three.module.min.js';
import { clamp, lerp, smooth, box, curve } from './util.js';

// ---------- livery atlas: five flat views of the car, all at the same scale ----------
export const ATLAS = { w: 2048, h: 1536, ppm: 270 };
const P = ATLAS.ppm;
export const CHARTS = {
  left: { x: 8, y: 8, w: 1377, h: 405, mw: 5.1, mh: 1.5 },
  right: { x: 8, y: 421, w: 1377, h: 405, mw: 5.1, mh: 1.5 },
  top: { x: 8, y: 834, w: 1377, h: 605, mw: 5.1, mh: 2.24 },
  front: { x: 1393, y: 8, w: 605, h: 405, mw: 2.24, mh: 1.5 },
  rear: { x: 1393, y: 421, w: 605, h: 405, mw: 2.24, mh: 1.5 },
  wing: { x: 1393, y: 834, w: 605, h: 220, mw: 2.24, mh: 0.815 },
  flat: { x: 1393, y: 1070, w: 605, h: 350, mw: 2.24, mh: 1.33 },
};
// Chart metres -> atlas pixels. Side views measure s along the car; front/rear/top measure across from the centre line.
export function chartPx(chart, a, b, L) {
  const c = CHARTS[chart];
  switch (chart) {
    case 'left': return [c.x + a * P, c.y + c.h - b * P];
    case 'right': return [c.x + (L - a) * P, c.y + c.h - b * P];
    case 'top': return [c.x + a * P, c.y + c.h / 2 + b * P];      // b = x (left +): the car's right side is up
    case 'front': return [c.x + c.w / 2 + a * P, c.y + c.h - b * P];
    case 'rear': return [c.x + c.w / 2 - a * P, c.y + c.h - b * P];
    case 'wing': return [c.x + c.w / 2 + a * P, c.y + b * P];
    default: return [c.x + c.w / 2, c.y + c.h / 2];
  }
}

// ---------- rounded-box parameter space ----------
const T1 = 1 - Math.tan(Math.PI / 12), T2 = 1 - Math.tan(Math.PI / 6);
const lineAt = (k, n, r0, r1) => {
  if (k < 3) return r0 * [0, T2, T1][k];
  k -= 3;
  if (k <= n) return lerp(r0, 1 - r1, k / n);
  return 1 - r1 * [T1, T2, 0][k - n - 1];
};
function roundPoint(A, B, C, r) {
  const qa = clamp(A, r.a0, 1 - r.a1), qb = clamp(B, r.b0, 1 - r.b1), qc = Math.min(C, 1 - r.c);
  const da = A < qa ? (A - qa) / r.a0 : A > qa ? (A - qa) / r.a1 : 0;
  const db = B < qb ? (B - qb) / r.b0 : B > qb ? (B - qb) / r.b1 : 0;
  const dc = C > qc ? (C - qc) / r.c : 0;
  const l = Math.hypot(da, db, dc);
  if (l < 1e-9) return [A, B, C];
  const u = 1 / l;
  return [
    qa + da * u * (da < 0 ? r.a0 : r.a1),
    qb + db * u * (db < 0 ? r.b0 : r.b1),
    qc + dc * u * r.c,
  ];
}

const cross = (v) => {
  const ax = v[1].x - v[0].x, ay = v[1].y - v[0].y, az = v[1].z - v[0].z, bx = v[2].x - v[0].x, by = v[2].y - v[0].y, bz = v[2].z - v[0].z;
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
};
// Builds a triangle soup for a deformed rounded box. `map(A,B,C)` returns {s, y, x}; `rad(A)` returns corner radii.
function shell(nA, nB, nC, rad, map, zF, faces) {
  const tris = [];
  const vert = (A, B, C, r) => { const p = roundPoint(A, B, C, r), m = map(p[0], p[1], p[2]); return { x: m.x, y: m.y, z: zF - m.s, s: m.s, b: p[1] }; };
  const EXPECT = { side: [1, 0, 0], top: [0, 1, 0], front: [0, 0, 1], rear: [0, 0, -1] };
  const grid = (na, nb, fn, name) => {
    const g = [], half = [];
    for (let i = 0; i <= na + 6; i++) { g[i] = []; for (let j = 0; j <= nb + 6; j++) g[i][j] = fn(i, j); }
    let sum = 0; const e = EXPECT[name];
    for (let i = 0; i < na + 6; i++) for (let j = 0; j < nb + 6; j++) {
      const a = g[i][j], b = g[i + 1][j], c = g[i + 1][j + 1], d = g[i][j + 1];
      // choose the diagonal that keeps the quad smoother
      const q = Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z) < Math.hypot(b.x - d.x, b.y - d.y, b.z - d.z);
      for (const v of q ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]) {
        const n = cross(v); if (n[0] * n[0] + n[1] * n[1] + n[2] * n[2] < 1e-14) continue;
        sum += n[0] * e[0] + n[1] * e[1] + n[2] * e[2]; half.push(v);
      }
    }
    for (const t of half) for (const side of [1, -1]) {
      const v = t.map((p) => ({ x: p.x * side, y: p.y, z: p.z, s: p.s, b: p.b }));
      if ((side < 0) !== (sum < 0)) v.reverse();
      tris.push({ v, n: cross(v), face: name, side });
    }
  };
  const col = (r, k, n) => { // C lines run 0..1 with rounding only at the outer edge
    if (k < 3) return lerp(0, (1 - r.c) / (n + 3), k);
    k -= 3; const base = (1 - r.c) * 3 / (n + 3);
    if (k <= n) return lerp(base, 1 - r.c, k / n);
    return 1 - r.c * [T1, T2, 0][k - n - 1];
  };
  const ends = [rad(0), rad(1)], aLine = (i) => lineAt(i, nA, ends[0].a0, ends[1].a1);
  if (faces.includes('side')) grid(nA, nB, (i, j) => { const A = aLine(i), r = rad(A); return vert(A, lineAt(j, nB, r.b0, r.b1), 1, r); }, 'side');
  if (faces.includes('top')) grid(nA, nC, (i, j) => { const A = aLine(i), r = rad(A); return vert(A, 1, col(r, j, nC), r); }, 'top');
  if (faces.includes('front')) grid(nB, nC, (i, j) => { const r = ends[0]; return vert(0, lineAt(i, nB, r.b0, r.b1), col(r, j, nC), r); }, 'front');
  if (faces.includes('rear')) grid(nB, nC, (i, j) => { const r = ends[1]; return vert(1, lineAt(i, nB, r.b0, r.b1), col(r, j, nC), r); }, 'rear');
  return tris;
}

const key = (v) => `${Math.round(v.x * 2000)},${Math.round(v.y * 2000)},${Math.round(v.z * 2000)}`;
function smoothNormals(tris) {
  const acc = new Map();
  for (const t of tris) for (const v of t.v) { const k = key(v); let a = acc.get(k); if (!a) acc.set(k, a = [0, 0, 0]); a[0] += t.n[0]; a[1] += t.n[1]; a[2] += t.n[2]; }
  for (const t of tris) for (const v of t.v) { const a = acc.get(key(v)), l = Math.hypot(a[0], a[1], a[2]) || 1; v.nx = a[0] / l; v.ny = a[1] / l; v.nz = a[2] / l; }
}

const mixV = (p, q, t) => { const o = {}; for (const k in p) o[k] = p[k] + (q[k] - p[k]) * t; return o; };
const pushPoly = (out, poly, t) => { for (let i = 1; i < poly.length - 1; i++) out.push({ v: [poly[0], poly[i], poly[i + 1]], n: t.n, face: t.face, side: t.side }); };

// Removes everything inside a wheel-arch circle and returns the cut edge, so a lip can be added.
function cutArch(tris, side, cz, cy, R, xMin) {
  const out = [], rim = [];
  for (const t of tris) {
    if (t.face === 'top' || t.v[0].x * side < xMin) { out.push(t); continue; }
    const d = t.v.map((v) => Math.hypot(v.z - cz, v.y - cy) - R);
    if (d[0] >= 0 && d[1] >= 0 && d[2] >= 0) { out.push(t); continue; }
    if (d[0] <= 0 && d[1] <= 0 && d[2] <= 0) continue;
    const poly = [], cut = [];
    for (let i = 0; i < 3; i++) {
      const p = t.v[i], q = t.v[(i + 1) % 3], dp = d[i], dq = d[(i + 1) % 3];
      if (dp >= 0) poly.push(p);
      if ((dp >= 0) !== (dq >= 0)) {
        const az = p.z - cz, ay = p.y - cy, bz = q.z - p.z, by = q.y - p.y;
        const A = bz * bz + by * by, B = 2 * (az * bz + ay * by), C = az * az + ay * ay - R * R, D = Math.sqrt(Math.max(0, B * B - 4 * A * C));
        let u = (-B - D) / (2 * A); if (u < 0 || u > 1) u = (-B + D) / (2 * A);
        const m = mixV(p, q, clamp(u, 0, 1)); poly.push(m); cut.push(m);
      }
    }
    if (poly.length > 2) pushPoly(out, poly, t);
    if (cut.length === 2) rim.push(cut);
  }
  return { tris: out, rim };
}

// Refines the mesh near the curve F = 0. Whether an edge is halved depends on that edge alone, so neighbours always agree
// and no pinholes open between them. F is roughly the distance to the curve in metres, positive inside.
function refine(tris, F, deep) {
  const near = (p, q) => { const a = F(p), b = F(q); return (a > 0) !== (b > 0) || Math.min(Math.abs(a), Math.abs(b)) < 0.3 * Math.hypot(p.x - q.x, p.z - q.z); };
  for (; deep > 0; deep--) {
    const next = [];
    for (const t of tris) {
      const [a, b, c] = t.v, p = near(a, b) && mixV(a, b, 0.5), q = near(b, c) && mixV(b, c, 0.5), r = near(c, a) && mixV(c, a, 0.5), add = (...v) => next.push({ ...t, v });
      if (p && q && r) { add(a, p, r); add(p, b, q); add(r, q, c); add(p, q, r); }
      else if (p && q) { add(p, b, q); add(a, p, q); add(a, q, c); }
      else if (q && r) { add(r, q, c); add(a, b, q); add(a, q, r); }
      else if (p && r) { add(a, p, r); add(p, b, c); add(p, c, r); }
      else if (p) { add(a, p, c); add(p, b, c); } else if (q) { add(b, q, a); add(q, c, a); } else if (r) { add(c, r, b); add(r, a, b); } else next.push(t);
    }
    tris = next;
  }
  return tris;
}
// Cuts triangles along F = 0, so a hole or a change of shade gets a clean edge instead of following the mesh.
function splitAlong(tris, F) {
  const inn = [], off = [];
  for (const t of tris) {
    const f = t.v.map(F);
    if (Math.min(...f) >= 0) inn.push(t); else if (Math.max(...f) <= 0) off.push(t);
    else for (const [list, sg] of [[inn, 1], [off, -1]]) { const poly = clipBy(t.v, (v) => F(v) * sg); if (poly.length > 2) pushPoly(list, poly, t); }
  }
  return { inn, off };
}

// ---------- 2D polygon clipping, used to lay lights, grilles and trim exactly on the body surface ----------
// `face` is positive where the skin faces the projector. It reads the smooth normals, so shapes end in a clean line there.
const PROJ = {
  front: { uv: (v) => [v.x, v.y], face: (v) => v.nz - 0.2 },
  rear: { uv: (v) => [v.x, v.y], face: (v) => -v.nz - Math.max(0.2, 0.4 * Math.abs(v.nx)) },
  side: { uv: (v) => [v.s, v.y], face: (v) => Math.abs(v.nx) - Math.max(0.14, 0.45 * Math.abs(v.nz)) },
  top: { uv: (v) => [v.s, v.x], face: (v) => v.ny - 0.12 },
};
function clipTri(tri, uv, ear) {
  let poly = tri.map((v, i) => ({ v, a: uv[i][0], b: uv[i][1] }));
  const area = (ear[1][0] - ear[0][0]) * (ear[2][1] - ear[0][1]) - (ear[1][1] - ear[0][1]) * (ear[2][0] - ear[0][0]);
  if (Math.abs(area) < 1e-9) return null;
  const s = Math.sign(area);
  for (let e = 0; e < 3; e++) {
    const p = ear[e], q = ear[(e + 1) % 3], ex = q[0] - p[0], ey = q[1] - p[1], next = [];
    for (let i = 0; i < poly.length; i++) {
      const c = poly[i], d = poly[(i + 1) % poly.length];
      const dc = s * (ex * (c.b - p[1]) - ey * (c.a - p[0])), dd = s * (ex * (d.b - p[1]) - ey * (d.a - p[0]));
      if (dc >= 0) next.push(c);
      if ((dc >= 0) !== (dd >= 0)) { const t = dc / (dc - dd); next.push({ v: mixV(c.v, d.v, t), a: lerp(c.a, d.a, t), b: lerp(c.b, d.b, t) }); }
    }
    poly = next;
    if (poly.length < 3) return null;
  }
  return poly.map((p) => p.v);
}
// Rounds the corners of a polygon. Points may carry their own radius as a third value.
export function roundPoly(pts, r = 0, seg = 4) {
  pts = pts.filter((p, i) => { const q = pts[(i + 1) % pts.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6; });
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], rr = p[2] ?? r;
    if (!rr) { out.push([p[0], p[1]]); continue; }
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), k = Math.min(rr, la * 0.48, lb * 0.48);
    const A = [p[0] + (a[0] - p[0]) / la * k, p[1] + (a[1] - p[1]) / la * k], B = [p[0] + (b[0] - p[0]) / lb * k, p[1] + (b[1] - p[1]) / lb * k];
    for (let j = 0; j <= seg; j++) { const t = j / seg, u = 1 - t; out.push([u * u * A[0] + 2 * u * t * p[0] + t * t * B[0], u * u * A[1] + 2 * u * t * p[1] + t * t * B[1]]); }
  }
  return out;
}
export const ellipse = (cx, cy, rx, ry = rx, n = 20, rot = 0) => Array.from({ length: n }, (_, i) => { const t = i / n * Math.PI * 2, x = Math.cos(t) * rx, y = Math.sin(t) * ry; return [cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]; });

const clipBy = (poly, f) => { // keep the part of a polygon where f is positive
  const out = [];
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length], a = f(p), b = f(q); if (a >= 0) out.push(p); if ((a >= 0) !== (b >= 0)) out.push(mixV(p, q, a / (a - b))); }
  return out;
};
function overlay(tris, proj, poly, off, lo, hi, sideOnly, lift = 2) {
  const pr = PROJ[proj], out = [];
  const ears = THREE.ShapeUtils.triangulateShape(poly.map((p) => new THREE.Vector2(p[0], p[1])), []).map((f) => f.map((i) => poly[i]));
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (const p of poly) { u0 = Math.min(u0, p[0]); u1 = Math.max(u1, p[0]); v0 = Math.min(v0, p[1]); v1 = Math.max(v1, p[1]); }
  for (const t of tris) {
    const sMin = Math.min(t.v[0].s, t.v[1].s, t.v[2].s), sMax = Math.max(t.v[0].s, t.v[1].s, t.v[2].s); if (sMax < lo || sMin > hi) continue;
    if (sideOnly && t.v[0].x * sideOnly < 0) continue;
    const face = t.v.map(pr.face), up = Math.max(t.v[0].ny, t.v[1].ny, t.v[2].ny) > lift; if (Math.max(...face) <= 0) continue;
    const uv = t.v.map(pr.uv);
    if (Math.max(uv[0][0], uv[1][0], uv[2][0]) < u0 || Math.min(uv[0][0], uv[1][0], uv[2][0]) > u1 || Math.max(uv[0][1], uv[1][1], uv[2][1]) < v0 || Math.min(uv[0][1], uv[1][1], uv[2][1]) > v1) continue;
    for (const ear of ears) {
      let c = clipTri(t.v, uv, ear); if (!c) continue;
      if (sMin < lo) c = clipBy(c, (v) => v.s - lo); if (sMax > hi) c = clipBy(c, (v) => hi - v.s); if (Math.min(...face) < 0) c = clipBy(c, pr.face); if (up) c = clipBy(c, (v) => lift - v.ny); if (c.length < 3) continue;
      const w = c.map((v) => ({ ...v, x: v.x + v.nx * off, y: v.y + v.ny * off, z: v.z + v.nz * off }));
      for (let i = 1; i < w.length - 1; i++) out.push([w[0], w[i], w[i + 1]]);
    }
  }
  return out;
}

// ---------- mesh accumulator ----------
export class Soup {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; }
  tri(a, b, c, col, uvs) {
    // wind the triangle to agree with its shading normals
    const n = cross([a, b, c]), flip = n[0] * (a.nx + b.nx + c.nx) + n[1] * (a.ny + b.ny + c.ny) + n[2] * (a.nz + b.nz + c.nz) < 0;
    const vs = flip ? [a, c, b] : [a, b, c]; if (flip && uvs) uvs = [uvs[0], uvs[2], uvs[1]];
    for (const [i, v] of vs.entries()) {
      this.p.push(v.x, v.y, v.z); this.n.push(v.nx, v.ny, v.nz);
      const k = v.k ?? 1; this.c.push(col[0] * k, col[1] * k, col[2] * k);
      this.uv.push(uvs ? uvs[i][0] : 0, uvs ? uvs[i][1] : 0);
    }
  }
  // Adds any three.js geometry, transformed, in one flat colour (and optionally one livery texel).
  add(geo, col, m, uv) {
    const g = geo.index ? geo.toNonIndexed() : geo, pos = g.attributes.position, nor = g.attributes.normal, v = new THREE.Vector3(), nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null, flip = m && m.determinant() < 0;
    for (let t = 0; t < pos.count; t += 3) for (const o of flip ? [0, 2, 1] : [0, 1, 2]) {
      const i = t + o;
      v.fromBufferAttribute(pos, i); if (m) v.applyMatrix4(m); this.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nor, i); if (nm) v.applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
      this.c.push(col[0], col[1], col[2]);
      if (typeof uv === 'function') { const q = uv(this.p[this.p.length - 3], this.p[this.p.length - 2], this.p[this.p.length - 1]); this.uv.push(q[0], q[1]); } else this.uv.push(uv ? uv[0] : 0, uv ? uv[1] : 0);
    }
    return this;
  }
  get empty() { return !this.p.length; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  }
}
const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [lin((n >> 16 & 255) / 255), lin((n >> 8 & 255) / 255), lin((n & 255) / 255)]; };
export const mat = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

// ---------- the car itself ----------
// Curves shared by the mesh, the paint shop and the add-on parts.
export function profile(def, kit = {}) {
  const b = def.body, L = def.L, zF = def.WB / 2 + def.FO;
  const f = { bot: curve(b.bot), top: curve(b.top), sh: curve(b.sh), hw: curve(b.hw), tin: curve(b.tin ?? 0.05), sin: curve(b.sin ?? 0.05), waist: curve(b.waist ?? 0.5) };
  const np = curve(b.nose.prof), nq = curve(b.nose.plan), tp = curve(b.tail.prof), tq = curve(b.tail.plan), nk = curve(b.nose.keep ?? 1), tk = curve(b.tail.keep ?? 1);
  const crown = b.crown ?? 2.4, pLow = b.pLow ?? 2, pUp = b.pUp ?? 1.8;
  const wide = kit.wide ?? 0;
  const axF = def.FO, axR = def.FO + def.WB, arch = [def.arch?.[0] ?? def.tyre.r + 0.055, def.arch?.[1] ?? def.tyre.r + 0.055];
  const flare = def.flare ?? [0.02, 0.03];
  const cy = def.tyre.r;
  // Swelling around each arch, plus any body-kit widening.
  const flareAt = (s, y) => {
    let d = 0;
    for (const [i, ax] of [axF, axR].entries()) {
      const r = Math.hypot(s - ax, y - cy), R = arch[i];
      d += (flare[i] + wide * (i ? 0.065 : 0.055)) * (1 - smooth(R + 0.02, R + 0.30, r));
    }
    return d;
  };
  const yTop = (s, c) => lerp(f.top(s), f.sh(s), Math.pow(c, crown));
  const bumps = b.bumps ?? [];
  const map = (A, B, C) => {
    const s0 = np(B) + nq(C) * nk(B), s1 = L - tp(B) - tq(C) * tk(B), s = lerp(s0, s1, A);
    const y0 = f.bot(s), ySh = f.sh(s);
    let y = lerp(y0, yTop(s, C), B);
    const t = clamp((y - y0) / Math.max(0.05, ySh - y0), 0, 1), tw = f.waist(s), W = f.hw(s);
    let x = t < tw ? W - f.sin(s) * Math.pow((tw - t) / tw, pLow) : W - f.tin(s) * Math.pow((t - tw) / (1 - tw), pUp);
    x *= C;
    const e = C * C * C * C;
    x += flareAt(s, y) * e;
    let ds = 0;
    for (const m of bumps) {
      const fe = m.f ?? 0.05;
      if (m.v === 'side') x += m.d * box(s, m.s[0], m.s[1], fe) * box(y, m.y[0], m.y[1], fe * 0.6) * e;
      else if (m.v === 'top') y += m.d * box(s, m.s[0], m.s[1], m.fs ?? 0.12) * box(x, m.x[0], m.x[1], fe) * smooth(0.6, 1, B);
      else if (m.v === 'front') ds += m.d * box(x, m.x[0], m.x[1], fe) * box(y, m.y[0], m.y[1], fe * 0.6) * (1 - smooth(0, 0.04, A));
      else if (m.v === 'rear') ds -= m.d * box(x, m.x[0], m.x[1], fe) * box(y, m.y[0], m.y[1], fe * 0.6) * smooth(0.96, 1, A);
    }
    return { s: s + ds, y, x };
  };
  const rd = b.round ?? {}, H = 0.65, Wn = 0.88;
  const rN = rd.nose ?? 0.07, rB = rd.body ?? 0.05, rT = rd.tail ?? 0.05, rs = rd.sill ?? 0.03;
  const rCurve = curve([[0, rN], [0.16, rB], [0.84, rB], [1, rT]]);
  const rad = (A) => { const r = rCurve(A); return { a0: rN / L, a1: rT / L, b0: rs / H, b1: r / H, c: r / Wn }; };
  // Cabin
  const g = def.cab, roof = curve(g.roof), wB = curve(g.wb), wR = curve(g.wr), crownR = g.crown ?? 0.035;
  const swF = g.sweepF ?? [0.26, 0.12], swR = g.sweepR ?? [0.18, 0.1], bowF = g.bowF ?? 0.02, bowR = g.bowR ?? 0.02;
  const edgeX = (s) => f.hw(s) - f.tin(s);
  const cabMap = (A, B, C) => {
    const c2 = Math.pow(C, 2.4), h = 4 * B * (1 - B);
    const s0 = lerp(g.ws[0] + swF[0] * c2, g.ws[1] + swF[1] * c2, B) - bowF * h;
    const s1 = lerp(g.rw[1] - swR[0] * c2, g.rw[0] - swR[1] * c2, B) + bowR * h;
    const s = lerp(s0, s1, A), xb = wB(s), xr = wR(s);
    const x = C * (lerp(xb, xr, Math.pow(B, g.pSide ?? 1.25)));
    const base = yTop(s, clamp(x / edgeX(s), 0, 1)) - 0.03;
    const y = lerp(base, roof(clamp(s, g.ws[1], g.rw[0])) - crownR * C * C - (g.bubble ? g.bubble * Math.exp(-((C / 0.28) ** 2)) : 0), B);
    return { s, y, x };
  };
  const gr = g.round ?? {}, cabLen = g.rw[1] - g.ws[0], hh = 0.38;
  const g0 = gr.front ?? 0.06, g1 = gr.rear ?? 0.1, gs = gr.side ?? 0.07;
  const cabRad = (A) => ({ a0: g0 / cabLen, a1: g1 / cabLen, b0: 0.001, b1: lerp(gr.topF ?? gs, gr.topR ?? gs, A) / hh, c: gs / 0.6 });
  // Half width of the body side at a given height, for parts that have to meet it.
  const sideX = (s, y) => {
    const y0 = f.bot(s), t = clamp((y - y0) / Math.max(0.05, f.sh(s) - y0), 0, 1), tw = f.waist(s); let x = f.hw(s) - (t < tw ? f.sin(s) * Math.pow((tw - t) / tw, pLow) : f.tin(s) * Math.pow((t - tw) / (1 - tw), pUp)) + flareAt(s, y);
    for (const m of bumps) if (m.v === 'side') x += m.d * box(s, m.s[0], m.s[1], m.f ?? 0.05) * box(y, m.y[0], m.y[1], (m.f ?? 0.05) * 0.6); return x;
  };
  // How far a point on the bonnet or boot lies inside the line where the glass meets the body.
  const rise = (s, r) => 0.03 * r / Math.max(0.1, roof(clamp(s, g.ws[1], g.rw[0])) - yTop(s, 0) + 0.03), inF = rise(g.ws[0], g.ws[1] - g.ws[0]) - 0.01, inR = rise(g.rw[1], g.rw[1] - g.rw[0]) - 0.01;
  const cabIn = (v) => {
    const w = wB(v.s), C = Math.pow(clamp(Math.abs(v.x) / w, 0, 1), 2.4), side = w - Math.abs(v.x) - 0.012, a = Math.min(v.s - g.ws[0] - swF[0] * C - inF, g.rw[1] - swR[0] * C - inR - v.s), r = v.s < (g.ws[0] + g.rw[1]) / 2 ? g0 : g1;
    return a < r && side < r ? r - Math.hypot(r - a, r - side) : Math.min(a, side);
  };
  return { L, zF, f, map, rad, cabMap, cabIn, sideX, cabRad, yTop, edgeX, roof, wB, wR, axF, axR, arch, cy, flareAt, np, nq, tp, tq, nk, tk };
}

const uvOf = (chart, v, L) => {
  const [px, py] = chart === 'left' || chart === 'right' ? chartPx(chart, v.s, v.y, L) : chart === 'top' ? chartPx('top', v.s, v.x, L) : chartPx(chart, v.x, v.y, L);
  return [px / ATLAS.w, 1 - py / ATLAS.h];
};
const FLAT_UV = (() => { const c = CHARTS.flat; return [(c.x + c.w / 2) / ATLAS.w, 1 - (c.y + c.h / 2) / ATLAS.h]; })();
export { FLAT_UV };

const WHITE = [1, 1, 1], BLACK = [0.012, 0.012, 0.013];

// Returns geometries grouped by material. `kit` = visual parts, `q` = mesh density (1 player, 0.6 rivals).
export function buildBody(def, kit = {}, q = 1) {
  const pr = profile(def, kit), { L, zF, axF, axR, arch, cy } = pr;
  const nA = Math.round(50 * q), nB = Math.round(9 * q), nC = Math.round(8 * q);
  let low = shell(nA, nB, nC, pr.rad, pr.map, zF, ['side', 'top', 'front', 'rear']);
  smoothNormals(low);
  // sills and lower bumpers sit in their own shade
  for (const t of low) for (const v of t.v) v.k = lerp(0.62, 1, smooth(0.12, 0.42, v.y));
  const uncut = low;
  const cab = shell(Math.round(26 * q), Math.round(8 * q), Math.round(8 * q), pr.cabRad, pr.cabMap, zF, ['side', 'top', 'front', 'rear']);
  smoothNormals(cab);

  // Open the floor of the cabin so the interior shows through the glass.
  const g = def.cab, s0 = g.ws[0] + 0.2, s1 = g.rw[1] - 0.06, hole = (v) => Math.min(v.s - s0, s1 - v.s, pr.wB(v.s) - 0.07 - 0.18 * Math.max(0, 1 - 6 * (v.s - s0) / Math.max(0.1, s1 - s0)) - Math.abs(v.x));
  const deep = q > 0.8 ? 2 : 1; low = refine(low, pr.cabIn, deep); const deck = splitAlong(low.filter((t) => t.face === 'top'), pr.cabIn);
  low = low.filter((t) => t.face !== 'top').concat(deck.off, splitAlong(refine(deck.inn.map((t) => ({ ...t, v: t.v.map((v) => ({ ...v, k: 0.02 })) })), hole, deep), hole).off);

  // Wheel arches
  const rims = [];
  const zA = [zF - axF, zF - axR];
  for (const i of [0, 1]) for (const side of [1, -1]) {
    const r = cutArch(low, side, zA[i], cy, arch[i], 0.45);
    low = r.tris; rims.push({ i, side, rim: r.rim });
  }

  const S = { paint: new Soup(), shell: new Soup(), glass: new Soup(), trim: new Soup(), chrome: new Soup(), head: new Soup(), tail: new Soup(), amber: new Soup() };
  const chartFor = (t) => (t.face === 'side' ? (t.side > 0 ? 'left' : 'right') : t.face);
  for (const t of low) { const c = chartFor(t); S.paint.tri(t.v[0], t.v[1], t.v[2], WHITE, t.v.map((v) => uvOf(c, v, L))); }
  // Arch lips
  for (const { i, side, rim } of rims) for (const [p, q0] of rim) {
    const c = side > 0 ? 'left' : 'right';
    const inn = (v, d, r) => { const dz = v.z - zA[i], dy = v.y - cy, l = Math.hypot(dz, dy); return { ...v, x: v.x - side * d, z: zA[i] + dz / l * (l + r), y: cy + dy / l * (l + r), nx: 0, nz: -dz / l, ny: -dy / l, k: 0.45 }; };
    const a = inn(p, 0, 0), b = inn(q0, 0, 0), a2 = inn(p, 0.05, 0.004), b2 = inn(q0, 0.05, 0.004);
    const uv = uvOf(c, p, L), U = [uv, uv, uv];
    S.paint.tri(a, b, b2, WHITE, U); S.paint.tri(a, b2, a2, WHITE, U);
  }

  // Cabin shell takes the livery too; its windows are cut out of the texture and filled by the glass below.
  for (const t of cab) {
    const c = t.face === 'side' ? (t.side > 0 ? 'left' : 'right') : 'top';
    S.shell.tri(t.v[0], t.v[1], t.v[2], WHITE, t.v.map((v) => uvOf(c, v, L)));
    if (t.face !== 'top' || g.glassRoof) { const w = t.v.map((v) => ({ ...v, x: v.x - v.nx * 0.012, y: v.y - v.ny * 0.012, z: v.z - v.nz * 0.012 })); S.glass.tri(w[0], w[1], w[2], WHITE); }
  }

  // Lights, grilles and trim, projected on to the uncut skin
  const all = uncut.concat(cab);
  const put = (o, mirrorOnly) => {
    const [proj, poly, col = '#0b0b0c', grp = 'trim', opt = {}] = o; if (!S[grp]) return;
    // shapes that touch the centre line overlap their mirror image slightly, so no seam shows
    const pts = roundPoly(proj === 'side' || opt.c ? poly : poly.map((p) => { const k = proj === 'top' ? 1 : 0, q = [...p]; if (Math.abs(q[k]) < 1e-6) { q[k] = -0.012; q[2] = 0; } return q; }), opt.r ?? 0), lo = opt.lo ?? (proj === 'rear' ? L - 0.36 : -1), hi = opt.hi ?? (proj === 'front' ? 0.62 : L + 1), off = opt.off ?? 0.004;
    // `noseCut` ends lights and grilles where the nose turns up into the bonnet, on cars whose shapes reach that edge
    const nose = proj === 'front' || (proj === 'side' && poly[0][0] < 0.9), lift = nose ? def.noseCut : undefined;
    const color = rgb(col), sets = proj === 'side' ? [[pts, 0]] : opt.c ? [[pts, 0]] : [[pts, 0], [pts.map((p) => (proj === 'top' ? [p[0], -p[1]] : [-p[0], p[1]])), 0]];
    for (const [pp, so] of sets) for (const t of overlay(opt.cab ? cab : opt.all ? all : uncut, proj, pp, off, lo, hi, so, lift)) S[grp].tri(t[0], t[1], t[2], color);
  };
  for (const o of def.marks ?? []) put(o);
  if (kit.popups !== undefined && def.popup) for (const o of def.popup.closed) put(o);

  // Wheel wells and floor: plain dark shapes that stop you seeing through the car
  const floorY = Math.min(pr.f.bot(L * 0.5), 0.2) + 0.03;
  for (const i of [0, 1]) {
    const R = arch[i] + 0.009, xi = 0.42, seg = 24;
    for (const side of [1, -1]) {
      let prev = null;
      for (let k = 0; k <= seg; k++) {
        const a = lerp(-0.45, Math.PI + 0.45, k / seg), z = zA[i] + Math.cos(a) * R, s = clamp(zF - z, 0, L), y = Math.max(floorY, pr.f.bot(s) + 0.02, cy + Math.sin(a) * R), xo = pr.sideX(s, y) - 0.046, yi = Math.min(y, pr.yTop(s, xi / pr.f.hw(s)) - 0.025);
        const cur = [{ x: side * xi, y: yi, z, nx: 0, ny: -Math.sin(a), nz: -Math.cos(a) }, { x: side * xo, y, z, nx: 0, ny: -Math.sin(a), nz: -Math.cos(a) }];
        if (prev) {
          const [a1, a2] = prev, [b1, b2] = cur;
          S.trim.tri(a1, a2, b2, BLACK); S.trim.tri(a1, b2, b1, BLACK);
          S.trim.tri({ x: side * xi, y: cy, z: zA[i], nx: side, ny: 0, nz: 0 }, { ...a1, nx: side, ny: 0, nz: 0 }, { ...b1, nx: side, ny: 0, nz: 0 }, BLACK);
        }
        prev = cur;
      }
    }
  }
  // underbody: flat to the rear axle, then rising to the tail like a diffuser
  const under = [[0.12, floorY], [axR, floorY], [L - 0.05, pr.f.bot(L) + 0.015]];
  for (let i = 0, n = -1; i < 2; i++) {
    const [s0, y0] = under[i], [s1, y1] = under[i + 1], w0 = pr.f.hw(s0) * 0.9, w1 = pr.f.hw(s1) * 0.92, f = (x, y, s) => ({ x, y, z: zF - s, nx: 0, ny: n, nz: 0 });
    S.trim.tri(f(-w0, y0, s0), f(w0, y0, s0), f(w1, y1, s1), BLACK); S.trim.tri(f(-w0, y0, s0), f(w1, y1, s1), f(-w1, y1, s1), BLACK);
  }

  return { soups: S, pr, low, cab, uncut, zA };
}

// Height and outline helpers for add-on parts --------------------------------------------------
// The lower edge of the bumper in plan view: points running from the centre line outwards and back.
export function hem(pr, end, B = 0.02, back = 0.35, n = 14) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const m = pr.map(end, B, i / n); pts.push([m.x, m.y, pr.zF - m.s]); }
  const start = end ? 1 : 0, dir = end ? -1 : 1;
  for (let i = 1; i <= 5; i++) { const m = pr.map(start + dir * back / pr.L * i / 5, B, 1); pts.push([m.x, m.y, pr.zF - m.s]); }
  return pts;
}
