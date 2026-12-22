// Shared ground for everything car-shaped: how the livery is laid out flat, and a small mesh builder for bolt-on parts.
//
// Coordinates: x = car's left, y = up, z = forward. `s` is the distance back from the front bumper.
import * as THREE from '../vendor/three.module.min.js';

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

const cross = (v) => {
  const ax = v[1].x - v[0].x, ay = v[1].y - v[0].y, az = v[1].z - v[0].z, bx = v[2].x - v[0].x, by = v[2].y - v[0].y, bz = v[2].z - v[0].z;
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
};
// Rounds the corners of a polygon. A third value on a point sets its own radius.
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
const FLAT_UV = (() => { const c = CHARTS.flat; return [(c.x + c.w / 2) / ATLAS.w, 1 - (c.y + c.h / 2) / ATLAS.h]; })();
export { FLAT_UV };
