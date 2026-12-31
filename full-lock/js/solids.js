// What a wreck can run into: road, barriers, the land beyond them, and boxes and posts put in the way.
import { clamp } from './util.js';

// How each kind of barrier stands: top edge, thickness, how far it can be pushed back, and the force (N) it takes before it moves.
const BARRIER = { rail: [0.76, 0.24, 0.55, 45000], armco: [1.24, 0.24, 0.4, 70000], jersey: [0.86, 0.5, 0.16, 160000], block: [0.84, 0.52, 0.14, 170000], bank: [1.25, 2.4, 0.7, 60000] };
export const ROAD = 1, WALL = 2, LAND = 3, BOX = 4;

export class TrackSolid {
  constructor(ses) { this.T = ses.track; this.w = ses.world; const e = ses.world.e; this.b = BARRIER[e.wall] ?? BARRIER.block; this.tyres = !!e.tyres; this.give = [new Float32Array(this.T.n), new Float32Array(this.T.n)]; this.o = [0, 0, 1, 0]; this.moved = false; }
  // Height and slope of the open land, as it is drawn.
  land(x, z, o = this.o) {
    const L = this.w.land; if (!L) { o[0] = -0.07; o[1] = 0; o[2] = 1; o[3] = 0; return o; } const { x0, z0, cell, nx, nz, hs } = L, u = clamp((x - x0) / cell, 0, nx - 0.001), v = clamp((z - z0) / cell, 0, nz - 0.001), i = u | 0, j = v | 0, a = hs[j * (nx + 1) + i], b = hs[j * (nx + 1) + i + 1], c = hs[(j + 1) * (nx + 1) + i], d = hs[(j + 1) * (nx + 1) + i + 1], f = u - i, g = v - j, hx = f + g < 1 ? b - a : d - c, hz = f + g < 1 ? c - a : d - b; o[0] = f + g < 1 ? a + f * hx + g * hz : d - (1 - f) * hx - (1 - g) * hz; const l = 1 / Math.sqrt(hx * hx + hz * hz + cell * cell); o[1] = -hx * l; o[2] = cell * l; o[3] = -hz * l; return o;
  }
  // Ground under a point beside the lap position q: [height, normal x, y, z].
  ground(x, z, q, o = this.o) {
    const dx = x - q.x, dz = z - q.z, al = dx * q.tx + dz * q.tz, la = dx * q.tz - dz * q.tx - 0.5 * q.k * al * al, a = Math.abs(la), edge = la > 0 ? q.wl : q.wr; if (a > edge + 0.8) { this.land(x, z, o); const v = q.y + q.slope * al - 0.05 - 0.28 * (a - edge - 0.8); if (a < edge + 2.4 && v > o[0]) { o[0] = v; o[1] = 0; o[2] = 1; o[3] = 0; } return o; } const l = 1 / Math.sqrt(1 + q.slope * q.slope); o[0] = q.y + q.slope * al; o[1] = -q.slope * q.tx * l; o[2] = l; o[3] = -q.slope * q.tz * l; return o;
  }
  // Fills in the planes every point of a soft car may meet in the coming tick.
  fill(s, q) {
    const { X, n } = s, [top, thick, , ] = this.b, { tx, tz, k, slope } = q, g = this.o; s.cn = 0; s.al = (x, z) => (x - q.x) * tx + (z - q.z) * tz;
    for (let i = 0; i < n; i++) {
      const x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2], dx = x - q.x, dz = z - q.z, al = dx * tx + dz * tz, la = dx * tz - dz * tx - 0.5 * k * al * al, a = la < 0 ? -la : la, left = la > 0, edge = left ? q.wl + (this.moved ? this.give[0][this.T.idx(q.i + Math.round(al / this.T.step))] : 0) : q.wr + (this.moved ? this.give[1][this.T.idx(q.i + Math.round(al / this.T.step))] : 0), road = q.y + slope * al;
      this.ground(x, z, q, g); if (y < g[0] + 0.7) s.plane(i, g[1], g[2], g[3], g[1] * x + g[2] * g[0] + g[3] * z, a > (left ? q.wl : q.wr) + 0.8 ? LAND : ROAD);
      if (a < edge - 1.1 || a > edge + thick + 1.1) continue; const h = road + top, sg = left ? 1 : -1, lx = (tz - k * al * tx) * sg, lz = -(tx + k * al * tz) * sg; // (lx, lz): away from the road
      if (y < h + 0.03) { if (a < edge + thick * 0.5) s.plane(i, -lx, 0, -lz, -(lx * x + lz * z) - (edge - a), left ? WALL : WALL + 16); else s.plane(i, lx, 0, lz, lx * x + lz * z - (a - edge - thick), BOX); } else if (y < h + 0.8 && a > edge - 0.35 && a < edge + thick + 0.35) s.plane(i, 0, 1, 0, h, BOX);
    }
    for (const w of s.hub) { const i = w.h; this.ground(X[i], X[i + 2], q, g); w.gx = g[1]; w.gy = g[2]; w.gz = g[3]; w.gd = g[1] * X[i] + g[2] * g[0] + g[3] * X[i + 2]; }
  }
  // Barriers yield where they are struck hard. J: push against the left and right one during the tick, in newton seconds.
  // at: how far ahead of the car's own place on the lap the blow landed.
  yield(q, J, dt, at = 0) {
    const [, , most, hold] = this.b; for (const k of [0, 1]) { const F = J[k] / dt; if (F < hold) continue; const g = this.give[k], step = Math.min(0.05, (F - hold) * dt / 26000), T = this.T, R = Math.ceil(3.4 / T.step), c = T.idx(q.i + Math.round(at / T.step)), room = this.tyres ? most + 0.45 : most; if (g[c] >= room) continue; const top = Math.min(room, g[c] + step); this.moved = true; for (let j = -R; j <= R; j++) { const i = T.idx(c + j), f = (1 - (j / (R + 1)) ** 2) ** 2; g[i] = Math.max(g[i], top * f); } this.at = c; this.dirty = true; }
  }
  inside(q) { return Math.abs(q.lat) < (q.lat > 0 ? q.wl : q.wr) + 0.4; }
  // Once per picture: shows how the barriers have moved.
  frame() { if (!this.dirty) return; this.dirty = false; this.w.bend(this.give, this.at, Math.ceil(5 / this.T.step)); }
  reset() { if (!this.moved) return; this.give[0].fill(0); this.give[1].fill(0); this.moved = this.dirty = false; this.w.bend(this.give); }
  // One plane for a loose piece at (x, y, z) that has run into a barrier, or null.
  wall(x, y, z, q) { const [top, thick] = this.b, dx = x - q.x, dz = z - q.z, al = dx * q.tx + dz * q.tz, la = dx * q.tz - dz * q.tx - 0.5 * q.k * al * al, a = Math.abs(la), edge = la > 0 ? q.wl : q.wr; if (a < edge || a > edge + thick || y > q.y + q.slope * al + top) return null; const sg = la > 0 ? 1 : -1; return a < edge + thick / 2 ? [-q.tz * sg, 0, q.tx * sg, a - edge] : [q.tz * sg, 0, -q.tx * sg, edge + thick - a]; }
}

// Flat ground with boxes and posts on it: car parks and test tracks. up(x, z, o) can add ramps and hills.
export class LotSolid {
  constructor({ y = 0, up = null, rim = null } = {}) { this.y = y; this.up = up; this.rim = rim; this.boxes = []; this.guests = []; this.o = [0, 0, 1, 0]; }
  // f: ahead, l: left, both flat unit vectors; hl, hw: half length and width; top: height. r: a round post instead.
  box(b) { this.boxes.push(b); return b; }
  drop(b) { const i = this.boxes.indexOf(b); if (i >= 0) this.boxes.splice(i, 1); }
  ground(x, z, q, o = this.o) { if (this.up) return this.up(x, z, o); o[0] = this.y; o[1] = 0; o[2] = 1; o[3] = 0; return o; }
  fill(s, q) {
    const { X, n } = s, g = this.o, b = s.box; s.cn = 0; const near = [...this.boxes, ...this.guests].filter((k) => { const r = (k.r ?? Math.hypot(k.hl, k.hw)) + 0.6; return k.cx + r > b[0] && k.cx - r < b[3] && k.cz + r > b[2] && k.cz - r < b[5]; });
    for (let i = 0; i < n; i++) {
      const x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2]; this.ground(x, z, q, g); if (y < g[0] + 0.7) s.plane(i, g[1], g[2], g[3], g[1] * x + g[2] * g[0] + g[3] * z, ROAD);
      if (this.rim) { const w = this.rim(x, y, z); if (w) s.plane(i, w[0], w[1], w[2], w[3], WALL); }
      for (const k of near) {
        const dx = x - k.cx, dz = z - k.cz, y0 = k.y ?? 0, h = y0 + k.top; if (y > h + 0.8 || y < y0 - 1) continue;
        if (k.r) { const d = Math.sqrt(dx * dx + dz * dz) || 1e-3; if (d > k.r + 0.9) continue; if (y > h - 0.02) { if (d < k.r) s.plane(i, 0, 1, 0, h, BOX); } else s.plane(i, dx / d, 0, dz / d, (k.cx * dx + k.cz * dz) / d + k.r, BOX); continue; }
        const u = dx * k.f[0] + dz * k.f[1], v = dx * k.l[0] + dz * k.l[1], eu = Math.abs(u) - k.hl, ev = Math.abs(v) - k.hw, ey = y - h; if (eu > 0.9 || ev > 0.9) continue; if (ey > eu && ey > ev) { if (eu < 0.1 && ev < 0.1) s.plane(i, 0, 1, 0, h, BOX); } else if (eu > ev) { const m = u > 0 ? 1 : -1; s.plane(i, k.f[0] * m, 0, k.f[1] * m, (k.f[0] * k.cx + k.f[1] * k.cz) * m + k.hl, BOX); } else { const m = v > 0 ? 1 : -1; s.plane(i, k.l[0] * m, 0, k.l[1] * m, (k.l[0] * k.cx + k.l[1] * k.cz) * m + k.hw, BOX); }
      }
    }
    for (const w of s.hub) { const i = w.h; this.ground(X[i], X[i + 2], q, g); w.gx = g[1]; w.gy = g[2]; w.gz = g[3]; w.gd = g[1] * X[i] + g[2] * g[0] + g[3] * X[i + 2]; }
  }
  yield() {} inside() { return true; } reset() {} frame() {}
  wall(x, y, z) { for (const k of this.boxes) { const dx = x - k.cx, dz = z - k.cz; if (y > (k.y ?? 0) + k.top) continue; if (k.r) { const d = Math.hypot(dx, dz) || 1e-3; if (d < k.r) return [dx / d, 0, dz / d, k.r - d]; continue; } const u = dx * k.f[0] + dz * k.f[1], v = dx * k.l[0] + dz * k.l[1], eu = k.hl - Math.abs(u), ev = k.hw - Math.abs(v); if (eu < 0 || ev < 0) continue; const m = Math.sign(eu < ev ? u : v) || 1, a = eu < ev ? k.f : k.l; return [a[0] * m, 0, a[1] * m, Math.min(eu, ev)]; } return null; }
}
