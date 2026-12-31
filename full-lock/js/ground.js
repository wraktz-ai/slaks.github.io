// What the open world adds to a car: springs, slopes, kerbs, walls from any side, and leaving the ground.
// The usual physics moves the car over the map; this keeps track of its height and of how it lies on the land.
import { DT, G, block, hitBlock } from './physics.js';
import { WAKE } from './soft.js';
import { EDGE } from './citymap.js';
import { clamp, damp } from './util.js';

const K = 150, C = 14, REST = G / K, BUMP = 0.1, HANG = 0.3; // spring, damper, how far it sags, how far it squashes, reach of a hanging wheel

export class Ground {
  constructor(map, car) { this.map = map; this.c = car; this.w = [{}, {}, {}, {}]; this.lift = [0, 0, 0, 0]; this.q = { x: 0, z: 0, y: 0, tx: 0, tz: 1, slope: 0, hw: 99, wl: 99, wr: 99, lat: 0, k: 0, fi: 0, i: 0 }; this.clear(0); }
  clear(y) { Object.assign(this, { y, vh: 0, a: 0, b: 0, load: 1, air: 0, top: y, land: 0, flew: 0, kind: 'road', wet: 0, at: null }); this.c.heave = 0; this.c.slope = this.c.bank = 0; this.lift.fill(0); }
  // Puts the car down on whatever is there at about height y.
  drop(y) { this.clear(y); const c = this.c, o = this.map.stand(c.x, c.z, y + 0.6, this.w[0]); this.y = o.h; for (let i = 0; i < 40; i++) this.step(1 / 120, true); this.vh = 0; this.air = this.land = this.flew = 0; this.top = this.y; }

  // grip: how the weather changes every surface. still: settle on the springs without moving.
  step(dt, still, grip = 1) {
    const { c, map: M, w: W, q } = this, s = Math.sin(c.psi), k = Math.cos(c.psi), fb = c.d.WB / 2, hw = c.d.bike ? 0.3 : c.d.W / 2 - 0.16; let n = 0, sup = 0, g = 0, loose = 0, B = null;
    if (this.y > this.floor + 1.2 || this.box) { B = []; M.hB.each(c.x, c.z, 3, (b) => { if (this.y > b.y + b.h - 0.5) B.push(b); }); }
    for (let i = 0; i < 4; i++) {
      const f = i < 2 ? fb : -fb, l = i & 1 ? -hw : hw, x = c.x + s * f + k * l, z = c.z + k * f - s * l, at = this.y + this.a * f + this.b * l, o = M.stand(x, z, at + 0.2, W[i]);
      // roofs of containers and sheds are ground too, for whoever lands on them
      if (B) for (const b of B) { const p = Math.sin(b.r), r = Math.cos(b.r), dx = x - b.x, dz = z - b.z; if (Math.abs(dx * r - dz * p) < b.w / 2 && Math.abs(dx * p + dz * r) < b.d / 2 && b.y + b.h > o.h) { o.h = b.y + b.h; o.kind = 'conc'; o.grip = 0.95; o.has = false; o.n = null; } }
      o.f = f; o.l = l; o.on = at - o.h < HANG; if (o.on) { n++; sup += o.h - this.a * f - this.b * l; g += o.grip; if (o.grip < 0.8) loose++; }
    }
    // slope of the ground, with hanging wheels reaching down only so far
    const H = W.map((o) => Math.max(o.h, this.y + this.a * o.f + this.b * o.l - HANG)), a = clamp((H[0] + H[1] - H[2] - H[3]) / (4 * fb), -1.2, 1.2), b = clamp((H[0] + H[2] - H[1] - H[3]) / (4 * hw), -1, 1), h = n === 4 ? (W[0].h + W[1].h + W[2].h + W[3].h) / 4 : n ? sup / n : -1e3; this.floor = h;
    const v = still ? 0 : a * c.vx + b * c.vy, sq = h + REST - this.y; let F = n && sq > 0 ? Math.max(0, K * sq + C * (v - this.vh)) : 0; F = Math.min(F, 60);
    this.vh += (F - G) * dt; this.y += this.vh * dt; this.land = 0;
    if (n && this.y < h - BUMP) { const hit = v - this.vh; this.y = h - BUMP; if (hit > 0) { this.vh = v; if (hit > 1.4) this.land = hit; } }
    if (F > 0) { if (this.air > 0.22) { this.flew = this.air; this.land = Math.max(this.land, 0.5); } this.air = 0; this.top = this.y; } else { this.air += dt; this.top = Math.max(this.top, this.y); }
    // attitude: on the ground it follows the land, in the air the nose follows the flight
    if (n > 1) { this.a = damp(this.a, a, 15, dt); this.b = damp(this.b, b, 15, dt); } else { this.a = damp(this.a, clamp(this.vh / Math.max(7, c.speed), -0.8, 0.8) * 0.7, 1.3, dt); this.b = damp(this.b, 0, 0.7, dt); }
    this.load = damp(this.load, clamp(F / G, 0, 1.7), 26, dt); const on = F > 0; c.slope = on ? this.a : 0; c.bank = on ? -this.b : 0; c.off = on && loose > 1; c.mud = 0.32; c.surf = on ? (g / Math.max(1, n)) * grip * clamp(0.5 + 0.5 * this.load, 0.35, 1.12) : 0.02; if (!on) c.r *= 1 - 0.5 * dt;
    this.kind = W.find((o) => o.on)?.kind ?? 'air';
    // the plane the car is drawn on: where the wheels are
    const low = Math.max(n ? h : -1e3, this.y - REST), gx = this.a * s + this.b * k, gz = this.a * k - this.b * s, sl = Math.hypot(gx, gz); q.x = c.x; q.z = c.z; q.y = low; q.slope = sl; if (sl > 1e-5) { q.tx = gx / sl; q.tz = gz / sl; } else { q.tx = s; q.tz = k; } c.heave = clamp(this.y - low, -BUMP, REST);
    for (let i = 0; i < 4; i++) { const o = W[i], d = on ? clamp(o.h - (low + this.a * o.f + this.b * o.l), -0.07, 0.11) : -0.02; this.lift[i] = damp(this.lift[i], d, 40, dt); }
  }

  // While the crash physics have the car: what is below it, and how high above that it is. y: where its wheels stand, vy: how fast that changes, on: does it touch the ground.
  trace(dt, y, vy, on, grip = 1) {
    const { c, map: M, w: W, q } = this, s = Math.sin(c.psi), k = Math.cos(c.psi), fb = c.d.WB / 2, hw = c.d.W / 2 - 0.16, H = [0, 0, 0, 0]; let g = 0; for (let i = 0; i < 4; i++) { const f = i < 2 ? fb : -fb, l = i & 1 ? -hw : hw, o = M.stand(c.x + s * f + k * l, c.z + k * f - s * l, y - 0.5, W[i]); o.f = f; o.l = l; o.on = on && y - o.h < 0.5; g += o.grip; H[i] = o.h; }
    const m = Math.max(...H) - 1.4; for (let i = 0; i < 4; i++) H[i] = Math.max(H[i], m); const a = clamp((H[0] + H[1] - H[2] - H[3]) / (4 * fb), -1.2, 1.2), b = clamp((H[0] + H[2] - H[1] - H[3]) / (4 * hw), -1, 1), h = (H[0] + H[1] + H[2] + H[3]) / 4, gx = a * s + b * k, gz = a * k - b * s, sl = Math.hypot(gx, gz);
    this.floor = h; this.y = y; this.vh = vy; this.a = a; this.b = b; this.land = this.flew = 0; this.air = on ? 0 : this.air + dt; this.top = on ? y : Math.max(this.top, y); this.load = 1; this.at = null; this.kind = on ? W[0].kind : 'air'; c.slope = 0; c.bank = 0; c.off = false; c.heave = 0; c.surf = g / 4 * grip;
    q.x = c.x; q.z = c.z; q.y = h; q.slope = sl; if (sl > 1e-5) { q.tx = gx / sl; q.tz = gz / sl; } else { q.tx = s; q.tz = k; } this.lift.fill(0);
  }

  // ---------- things in the way ----------
  // With crash physics on, a hard hit hands the car over to them just before it happens.
  solid() { const { C, e, c } = this, t = c.touch; if (C && c.speed > WAKE && this.ahead() && C.wake(e)) return; this.walls(); this.boxes(); if (e?.soft?.on) return; this.trunks(); this.edge(); if (C && c.touch && !t) C.rub(e); }
  // Will the car run into something hard within this step?
  ahead() {
    const { c, y, map: M } = this, f = c.d.WB / 2 + c.d.FO, b = c.d.L - f, w = c.d.W / 2, s = Math.sin(c.psi), k = Math.cos(c.psi), high = (e, l) => y + this.a * e + this.b * l; let hit = false;
    const face = (px, pz, nx, nz, gap) => { const v = -((c.wx + c.r * (pz - c.z)) * nx + (c.wz - c.r * (px - c.x)) * nz); if (v > WAKE && gap < v * DT * 1.6 + 0.02) hit = true; };
    const post = (x, z, r, top) => { const dx = x - c.x, dz = z - c.z, u = dx * s + dz * k, l = dx * k - dz * s; if (u > f + r + 1 || u < -b - r - 1 || Math.abs(l) > w + r + 1) return; const cu = clamp(u, -b, f), cl = clamp(l, -w, w); if (high(cu, cl) > top) return; const nu = cu - u, nl = cl - l, d = Math.hypot(nu, nl); if (d < 1e-3) { hit = true; return; } face(c.x + s * cu + k * cl, c.z + k * cu - s * cl, (s * nu + k * nl) / d, (k * nu - s * nl) / d, d - r); };
    M.hW.each(c.x, c.z, 4, (o) => {
      if (hit) return; const lo = Math.min(o.ya, o.yb), top = Math.max(o.ya, o.yb) + o.h - 0.12; if (y > top + 2.6 || y + 1.25 < lo - (o.kind === 'deck' ? 1.4 : 0.5)) return; if (o.e0) post(o.x0, o.z0, 0.06, top); if (o.e1) post(o.x1, o.z1, 0.06, top); const dx = o.x1 - o.x0, dz = o.z1 - o.z0, L = Math.hypot(dx, dz); if (L < 0.05) return; let nx = dz / L, nz = -dx / L; const d = (c.x - o.x0) * nx + (c.z - o.z0) * nz; if (Math.abs(d) > 4) return; if (d < 0) { nx = -nx; nz = -nz; }
      for (const [l, e] of [[w, f], [-w, f], [w, -b], [-w, -b]]) { if (high(e, l) > top) continue; const px = c.x + k * l + s * e, pz = c.z - s * l + k * e, t = ((px - o.x0) * dx + (pz - o.z0) * dz) / L; if (t > -0.05 && t < L + 0.05) face(px, pz, nx, nz, (px - o.x0) * nx + (pz - o.z0) * nz - 0.06); } if (o.nook) { post(o.x0, o.z0, 0.06, top); post(o.x1, o.z1, 0.06, top); }
    });
    if (!hit) M.hP.each(c.x, c.z, 4, (t) => { if (t.k < M.grown && y < t.y + 5) post(t.x, t.z, t.rad, 1e3); }); return hit;
  }
  // Straight pieces of barrier. A car is stopped from whichever side it comes, unless it is flying over or driving underneath. Every corner counts at its own height, so a nose that is over the lip of a ramp is free.
  walls() {
    const { c, y } = this, f = c.d.WB / 2 + c.d.FO, b = c.d.L - f, hw = c.d.W / 2; this.map.hW.each(c.x, c.z, 3.2, (w) => {
      const lo = Math.min(w.ya, w.yb), top = Math.max(w.ya, w.yb) + w.h - 0.12; if (y > top + 2.6 || y + 1.25 < lo - (w.kind === 'deck' ? 1.4 : 0.5)) return;
      // where a barrier begins or stops it is a post: the car goes round it on one side or the other
      if ((w.e0 && this.post(w.x0, w.z0, 0.06, 0.12, top) !== null) || (w.e1 && this.post(w.x1, w.z1, 0.06, 0.12, top) !== null)) return;
      const dx = w.x1 - w.x0, dz = w.z1 - w.z0, L = Math.hypot(dx, dz); if (L < 0.05) return; let nx = dz / L, nz = -dx / L; const d = (c.x - w.x0) * nx + (c.z - w.z0) * nz; if (Math.abs(d) > 3.4) return; if (d < 0) { nx = -nx; nz = -nz; }
      const s = Math.sin(c.psi), k = Math.cos(c.psi); let any = false;
      for (const [l, e] of [[hw, f], [-hw, f], [hw, -b], [-hw, -b]]) { if (y + this.a * e + this.b * l > top) continue; const px = c.x + k * l + s * e, pz = c.z - s * l + k * e, t = ((px - w.x0) * dx + (pz - w.z0) * dz) / L; if (t < -0.05 || t > L + 0.05) continue; const pen = 0.06 - (px - w.x0) * nx - (pz - w.z0) * nz; if (pen > 0) { any = true; c.x += nx * pen; c.z += nz * pen; c.touch = 1; c.impulse(px, pz, nx, nz, 0.12, 0.12); } }
      if (!any && w.nook) { this.post(w.x0, w.z0, 0.06, 0.12, top); this.post(w.x1, w.z1, 0.06, 0.12, top); } // a corner that points at the car
    });
  }
  // A round thing of radius r standing at a point, up to height top. Gives how deep the car was in it, or null.
  post(x, z, r, e = 0.12, top = 1e3) {
    const c = this.c, s = Math.sin(c.psi), k = Math.cos(c.psi), dx = x - c.x, dz = z - c.z, f = dx * s + dz * k, l = dx * k - dz * s, F = c.d.WB / 2 + c.d.FO, B = c.d.L - F, W = c.d.W / 2; if (f > F + r || f < -B - r || Math.abs(l) > W + r) return null;
    const cf = clamp(f, -B, F), cl = clamp(l, -W, W); if (this.y + this.a * cf + this.b * cl > top) return null; let nf = cf - f, nl = cl - l, d = Math.hypot(nf, nl), pen; if (d > 1e-4) { if (d >= r) return null; pen = r - d; nf /= d; nl /= d; } else { const L = [F - f, f + B, W - l, l + W], i = L.indexOf(Math.min(...L)); pen = L[i] + r; [nf, nl] = [[-1, 0], [1, 0], [0, -1], [0, 1]][i]; }
    const nx = s * nf + k * nl, nz = k * nf - s * nl; c.x += nx * pen; c.z += nz * pen; c.touch = 1; c.impulse(x, z, nx, nz, e, 0.1); return pen;
  }
  boxes() { const { c, y } = this; this.box = false; this.map.hB.each(c.x, c.z, 3.2, (b) => { if (y > b.y + b.h - 0.5) { this.box = true; return; } if (y + 1.2 < b.y) return; const q = (b.blk ??= block(b.x, b.z, b.r, b.d / 2, b.w / 2)); if (this.C) this.C.block(this.e, q); else hitBlock(c, q); }); }
  trunks() { const { c, y, map: M } = this; M.hP.each(c.x, c.z, 3.2, (t) => { if (t.k >= M.grown || y > t.y + 5) return; this.post(t.x, t.z, t.rad); }); }
  // The world ends somewhere.
  edge() { const c = this.c, E = EDGE; for (const [v, lo, hi, ax] of [[-c.x, E.e0 + 16, E.e1 - 22, 0], [c.z, E.n0 + 16, E.n1 - 22, 1]]) { const o = v < lo ? lo - v : v > hi ? hi - v : 0; if (!o) continue; this.at = 'edge'; const sg = Math.sign(o); if (ax) { c.z += o; if (c.wz * sg < 0) c.setWorldVel(c.wx * 0.98, -c.wz * 0.1); } else { c.x -= o; if (-c.wx * sg < 0) c.setWorldVel(-c.wx * 0.1, c.wz * 0.98); } } }
}
