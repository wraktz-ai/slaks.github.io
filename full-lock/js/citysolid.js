// The open world for a wreck: land, streets and bridges below it, and barriers, buildings and trees around it. See solids.js for the other places.
import { EDGE } from './citymap.js';
import { block } from './physics.js';
import { BOX, LAND, ROAD } from './solids.js';
import { clamp } from './util.js';

// The ground is looked up at the knots of a net of this mesh, and each knot is worked out only once.
const MESH = 0.5, SIZE = 1 << 14, REACH = 0.45, SOFT = new Set(['land', 'verge', 'sand']);
// Half the thickness of each kind of barrier, and how far it reaches down.
const WALLS = { rail: [0.08, 0.6], deck: [0.16, 1.5], ramp: [0.05, 0.3] }, NONE = -1e3;
let stamp = 0;
const line = (w) => { w.L = Math.hypot(w.x1 - w.x0, w.z1 - w.z0) || 1e-3; w.ux = (w.x1 - w.x0) / w.L; w.uz = (w.z1 - w.z0) / w.L; }; // length and direction of a barrier, worked out when first needed

export class CitySolid {
  constructor(map) { this.map = map; this.I = new Int32Array(SIZE).fill(1 << 30); this.J = new Int32Array(SIZE); this.H = new Float32Array(SIZE); this.D = new Float32Array(SIZE); this.E = new Float32Array(SIZE); this.K = new Uint8Array(SIZE); this.o = [0, 0, 1, 0]; this.s = {}; this.W = []; this.B = []; this.P = []; this.guests = []; }
  // Is there a bridge or slip road anywhere near this place?
  deck(x, z) { let any = false; this.map.hE.each(x, z, 13, ([e]) => { if (e.deck) any = true; }); if (!any) for (const n of this.map.hN.at(x, z) ?? []) if (n.deck) any = true; return any; }
  // One knot of the net: the height of the ground, and of up to two bridges over it.
  knot(i, j) {
    const k = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) & (SIZE - 1), { I, J, D, E } = this; if (I[k] === i && J[k] === j) return k; const x = i * MESH, z = j * MESH, M = this.map, o = this.s; I[k] = i; J[k] = j; D[k] = E[k] = NONE;
    if (this.deck(x, z)) for (let y = 30; y > 2; y -= 4) if (M.over(x, z, y, o) && Math.abs(o.h - D[k]) > 1) { if (D[k] === NONE) D[k] = o.h; else E[k] = o.h; } M.under(x, z, null, o); this.H[k] = o.h; this.K[k] = SOFT.has(o.kind) ? 1 : 0; return k;
  }
  // What something at height y stands on there. A bridge overhead does not count.
  at(k, y) { const { H, D, E } = this; let h = H[k]; if (E[k] > h && E[k] < y) h = E[k]; if (D[k] > h && D[k] < y) h = D[k]; return h; }
  // Ground under a point: [height, normal x, y, z]. y: how high the thing is that asks.
  ground(x, z, q, o = this.o, y = q.y + 0.6) {
    const u = x / MESH, v = z / MESH, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = this.knot(i, j), r = y + REACH, a = this.at(k, r); this.soft = this.K[k] && a === this.H[k]; const b = this.at(this.knot(i + 1, j), r), c = this.at(this.knot(i, j + 1), r), d = this.at(this.knot(i + 1, j + 1), r);
    // the edge of a bridge or a quay is a step, not a slope
    if (Math.max(a, b, c, d) - Math.min(a, b, c, d) > 0.9) { o[0] = this.map.stand(x, z, r - 1.1, this.s).h; o[1] = 0; o[2] = 1; o[3] = 0; return o; }
    const hx = ((b - a) * (1 - g) + (d - c) * g) / MESH, hz = ((c - a) * (1 - f) + (d - b) * f) / MESH, l = 1 / Math.sqrt(1 + hx * hx + hz * hz); o[0] = (a * (1 - f) + b * f) * (1 - g) + (c * (1 - f) + d * f) * g; o[1] = -hx * l; o[2] = l; o[3] = -hz * l; return o;
  }
  // What stands close enough to be met in the coming step.
  round(b) {
    const { map: M, W, B, P } = this, x = (b[0] + b[3]) / 2, z = (b[2] + b[5]) / 2, r = Math.max(b[3] - b[0], b[5] - b[2]) / 2 + 0.7, t = ++stamp; W.length = B.length = P.length = 0;
    M.hW.each(x, z, r, (w) => { if (w.seen === t) return; w.seen = t; const [th, dn] = WALLS[w.kind]; if (Math.min(w.x0, w.x1) - 0.8 > b[3] || Math.max(w.x0, w.x1) + 0.8 < b[0] || Math.min(w.z0, w.z1) - 0.8 > b[5] || Math.max(w.z0, w.z1) + 0.8 < b[2] || Math.min(w.ya, w.yb) - dn > b[4] || Math.max(w.ya, w.yb) + w.h + 0.5 < b[1]) return; if (!w.L) line(w); w.th = th; w.dn = dn; W.push(w); });
    M.hB.each(x, z, r, (k) => { if (k.seen === t) return; k.seen = t; const q = (k.blk ??= block(k.x, k.z, k.r, k.d / 2, k.w / 2)), R = Math.hypot(q.hl, q.hw) + 0.8; if (k.x + R < b[0] || k.x - R > b[3] || k.z + R < b[2] || k.z - R > b[5] || k.y > b[4] || k.y + k.h + 0.5 < b[1]) return; B.push({ ...q, y: k.y, top: k.h }); });
    for (const g of this.guests) { const R = Math.hypot(g.hl, g.hw) + 0.8; if (g.cx + R > b[0] && g.cx - R < b[3] && g.cz + R > b[2] && g.cz - R < b[5] && g.y < b[4] && g.y + g.top + 0.5 > b[1]) B.push(g); }
    M.hP.each(x, z, r, (k) => { if (k.seen === t || k.k >= M.grown || k.y > b[4] || k.y + 5 < b[1]) return; k.seen = t; P.push(k); });
  }
  // Fills in the planes every point of a soft car may meet in the coming step.
  fill(s, q) {
    const { X, n } = s, g = this.o, b = s.box, { W, B, P } = this, cx = s.cm[0], cz = s.cm[2]; s.cn = s.gl.length = 0; this.round(b); for (const w of W) { const d = (cx - w.x0) * w.uz - (cz - w.z0) * w.ux; w.sd = Math.abs(d) > 0.4 ? Math.sign(d) : 0; } const x0 = -(EDGE.e1 - 22), x1 = -(EDGE.e0 + 16), z0 = EDGE.n0 + 16, z1 = EDGE.n1 - 22, rim = b[0] < x0 + 1 || b[3] > x1 - 1 || b[2] < z0 + 1 || b[5] > z1 - 1;
    for (let i = 0; i < n; i++) {
      const x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2]; this.ground(x, z, q, g, y); if (y < g[0] + 0.7) s.plane(i, g[1], g[2], g[3], g[1] * x + g[2] * g[0] + g[3] * z, this.soft ? LAND : ROAD);
      for (const w of W) {
        const px = x - w.x0, pz = z - w.z0, d = px * w.uz - pz * w.ux; if (d > 0.9 || d < -0.9) continue; const a = px * w.ux + pz * w.uz; if (a < -0.9 || a > w.L + 0.9) continue; const yl = w.ya + (w.yb - w.ya) * clamp(a / w.L, 0, 1), top = yl + w.h; if (y < yl - w.dn || y > top + 0.8) continue;
        if (a < -0.06 || a > w.L + 0.06) { // the blunt end of a rail
          const e = a < 0; if ((e ? w.e0 : w.e1) && d < 0.4 && d > -0.4 && y < top + 0.03) { const m = e ? -1 : 1, x2 = e ? w.x0 : w.x1, z2 = e ? w.z0 : w.z1; s.plane(i, w.ux * m, 0, w.uz * m, (x2 * w.ux + z2 * w.uz) * m, BOX); } continue; }
        if (y > top + 0.03) { if (d < w.th + 0.3 && d > -w.th - 0.3) s.plane(i, 0, 1, 0, top, BOX); continue; }
        // a point that has been pushed a little way through still belongs to the side its car is on
        let m = d < 0 ? -1 : 1; if (w.sd && w.sd !== m && d < 0.3 && d > -0.3) m = w.sd; s.plane(i, w.uz * m, 0, -w.ux * m, (w.x0 * w.uz - w.z0 * w.ux) * m + w.th, BOX);
      }
      for (const k of B) {
        const h = k.y + k.top; if (y > h + 0.8 || y < k.y - 1) continue; const dx = x - k.cx, dz = z - k.cz, u = dx * k.f[0] + dz * k.f[1], v = dx * k.l[0] + dz * k.l[1], eu = Math.abs(u) - k.hl, ev = Math.abs(v) - k.hw, ey = y - h; if (eu > 0.9 || ev > 0.9) continue;
        if (ey > eu && ey > ev) { if (eu < 0.1 && ev < 0.1) s.plane(i, 0, 1, 0, h, BOX, k.body); } else if (eu > ev) { const m = u > 0 ? 1 : -1; s.plane(i, k.f[0] * m, 0, k.f[1] * m, (k.f[0] * k.cx + k.f[1] * k.cz) * m + k.hl, BOX, k.body); } else { const m = v > 0 ? 1 : -1; s.plane(i, k.l[0] * m, 0, k.l[1] * m, (k.l[0] * k.cx + k.l[1] * k.cz) * m + k.hw, BOX, k.body); }
      }
      for (const k of P) { if (y > k.y + 5) continue; const dx = x - k.x, dz = z - k.z, d = Math.sqrt(dx * dx + dz * dz) || 1e-3; if (d < k.rad + 0.9) s.plane(i, dx / d, 0, dz / d, (k.x * dx + k.z * dz) / d + k.rad, BOX); }
      if (rim) { if (x < x0 + 1) s.plane(i, 1, 0, 0, x0, BOX); if (x > x1 - 1) s.plane(i, -1, 0, 0, -x1, BOX); if (z < z0 + 1) s.plane(i, 0, 0, 1, z0, BOX); if (z > z1 - 1) s.plane(i, 0, 0, -1, -z1, BOX); }
    }
    for (const w of s.hub) { const i = w.h; this.ground(X[i], X[i + 2], q, g, X[i + 1]); w.gx = g[1]; w.gy = g[2]; w.gz = g[3]; w.gd = g[1] * X[i] + g[2] * g[0] + g[3] * X[i + 2]; }
  }
  // Cars without a soft body are in the way as well, and get pushed: see `shove` in soft.js.
  get moves() { return true; }
  yield() {} inside() { return true; } reset() {} frame() {}
  // One plane for a loose piece at (x, y, z) that has run into something, or null.
  wall(x, y, z) {
    const M = this.map; for (const w of M.hW.at(x, z) ?? []) { if (!w.L) line(w); const [th, dn] = WALLS[w.kind], { L, ux, uz } = w, px = x - w.x0, pz = z - w.z0, d = px * uz - pz * ux, a = px * ux + pz * uz; if (Math.abs(d) > th || a < 0 || a > L) continue; const yl = w.ya + (w.yb - w.ya) * a / L; if (y < yl - dn || y > yl + w.h) continue; const m = d < 0 ? -1 : 1; return [uz * m, 0, -ux * m, th - Math.abs(d)]; }
    for (const b of M.hB.at(x, z) ?? []) { if (y > b.y + b.h || y < b.y - 1) continue; const k = (b.blk ??= block(b.x, b.z, b.r, b.d / 2, b.w / 2)), dx = x - k.cx, dz = z - k.cz, u = dx * k.f[0] + dz * k.f[1], v = dx * k.l[0] + dz * k.l[1], eu = k.hl - Math.abs(u), ev = k.hw - Math.abs(v); if (eu < 0 || ev < 0) continue; const m = Math.sign(eu < ev ? u : v) || 1, a = eu < ev ? k.f : k.l; return [a[0] * m, 0, a[1] * m, Math.min(eu, ev)]; }
    for (const t of M.hP.at(x, z) ?? []) { if (t.k >= M.grown || y > t.y + 5) continue; const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz) || 1e-3; if (d < t.rad) return [dx / d, 0, dz / d, t.rad - d]; } return null;
  }
}
