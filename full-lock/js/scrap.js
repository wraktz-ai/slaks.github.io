// Everything that comes off a car: doors, bumpers and wheels as solid pieces, and handfuls of glass and plastic.
import * as THREE from '../vendor/three.module.min.js';
import { turn } from './soft.js';
import { clamp } from './util.js';

const G = 9.81, R = Math.random, V3 = THREE.Vector3;
export class Scrap {
  constructor(scene, ground, n = 260) {
    this.scene = scene; this.ground = ground; this.list = []; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.4, 0.55, 0.05, -0.25, 0.05, 0, 0.6, -0.5, 0, -0.4, 0.05, 0, 0.6, -0.1, 0.22, 0.05, 0.55, 0.05, -0.25, -0.1, 0.22, 0.05, 0.05, 0, 0.6], 3)); g.computeVertexNormals();
    this.n = n; this.bits = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.28, metalness: 0.1 }), n); this.bits.frustumCulled = false; this.bits.castShadow = false; this.bits.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.B = Array.from({ length: n }, () => ({ on: false })); this.k = 0; const m = new THREE.Matrix4().makeScale(0, 0, 0), c = new THREE.Color('#fff'); for (let i = 0; i < n; i++) { this.bits.setMatrixAt(i, m); this.bits.setColorAt(i, c); } this.live = 0; scene.add(this.bits); this.m = m; this.o = new THREE.Object3D(); this.cl = new THREE.Color();
  }
  // Throws n small pieces from (x, y, z) with about the speed v. col: list of colours; size in metres.
  burst(x, y, z, v, n, col, { size = 0.035, spread = 0.35, up = 2.2, kick = 3.2, gy = 0, life = 14 } = {}) {
    for (let i = 0; i < n; i++) { const b = this.B[this.k]; this.k = (this.k + 1) % this.n; if (!b.on) this.live++; b.on = true; b.x = x + (R() - 0.5) * spread; b.y = y + (R() - 0.5) * spread * 0.7; b.z = z + (R() - 0.5) * spread; const f = 0.45 + R() * 0.65; b.vx = v[0] * f + (R() - 0.5) * kick * 2; b.vy = Math.max(v[1], 0) * f + R() * up; b.vz = v[2] * f + (R() - 0.5) * kick * 2; b.a = R() * 6; b.b = R() * 6; b.w = (R() - 0.5) * 30; b.s = size * (0.45 + R() * 1.1); b.g = gy; b.t = life * (0.7 + R() * 0.6); b.i = (this.k + this.n - 1) % this.n; b.rest = false; this.bits.setColorAt(b.i, this.cl.set(col[Math.floor(R() * col.length)])); }
    this.bits.instanceColor.needsUpdate = true;
  }
  // Adds a solid piece. o: { g: what is drawn, mid: its middle, size, pos, q, v, w, kg, wheel: { r, tw }, free() }
  add(o) { o.h = [Math.max(0.03, o.size.x / 2), Math.max(0.03, o.size.y / 2), Math.max(0.03, o.size.z / 2)]; o.kg ??= 6; o.t = 0; o.still = 0; o.at = {}; o.I = o.kg * (o.wheel ? o.wheel.r ** 2 * 0.6 : (o.h[0] ** 2 + o.h[1] ** 2 + o.h[2] ** 2) / 3); this.scene.add(o.g); this.list.push(o); while (this.list.length > 16) this.take(this.list[0]); this.place(o); return o; }
  take(o) { const i = this.list.indexOf(o); if (i >= 0) this.list.splice(i, 1); o.free?.(); }
  place(o) { const e = turn(o.q, o.mid.x, o.mid.y, o.mid.z, this._e ??= [0, 0, 0]); o.g.quaternion.set(...o.q); o.g.position.set(o.pos[0] - e[0], o.pos[1] - e[1], o.pos[2] - e[2]); }
  // One step for the solid pieces. cars: boxes of the cars that may kick them, [{ box, vx, vz }].
  step(dt, cars, sound) {
    for (const o of this.list) {
      o.t += dt; for (const c of cars) this.shove(o, c); if (o.still > 0.6) continue; const { pos: p, v, w, q, h } = o, sp = Math.hypot(...v), drag = 1 - Math.min(0.2, (o.wheel ? 0.004 : 0.028) * sp * dt); v[1] -= G * dt; for (let k = 0; k < 3; k++) { v[k] *= drag; w[k] = clamp(w[k] * (1 - 0.25 * dt), -40, 40); p[k] += v[k] * dt; }
      const a = [w[0] * dt / 2, w[1] * dt / 2, w[2] * dt / 2], [x, y, z, s] = q; q[0] += a[0] * s + a[1] * z - a[2] * y; q[1] += a[1] * s + a[2] * x - a[0] * z; q[2] += a[2] * s + a[0] * y - a[1] * x; q[3] -= a[0] * x + a[1] * y + a[2] * z; const l = 1 / Math.hypot(...q); for (let k = 0; k < 4; k++) q[k] *= l;
      const E = this.ground, L = E.locate(p[0], p[2], o.at, p[1]), c = [0, 0, 0]; let touch = 0, hard = 0; const point = (r) => { const px = p[0] + r[0], py = p[1] + r[1], pz = p[2] + r[2], g = E.solid.ground(px, pz, L); const d = (g[0] - py) * g[2]; if (d > 0) { touch++; hard = Math.max(hard, this.hit(o, r, g[1], g[2], g[3], d, 0.5)); } const u = E.solid.wall(px, py, pz, L); if (u) hard = Math.max(hard, this.hit(o, r, u[0], u[1], u[2], u[3], 0.35)); };
      if (o.wheel) { // a wheel rolls on its rim, or falls over
        const ax = turn(q, 1, 0, 0), n = [0, 1, 0], s1 = ax[1], up = Math.sqrt(Math.max(1e-6, 1 - s1 * s1)), r = o.wheel.r, t = o.wheel.tw / 2; for (const m of [1, -1]) point([-(n[0] - ax[0] * s1) / up * r + ax[0] * t * m, -(n[1] - ax[1] * s1) / up * r + ax[1] * t * m, -(n[2] - ax[2] * s1) / up * r + ax[2] * t * m]); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) point(turn(q, 0, i * r * 0.95, j * r * 0.95));
      } else for (let i = 0; i < 8; i++) point(turn(q, i & 1 ? h[0] : -h[0], i & 2 ? h[1] : -h[1], i & 4 ? h[2] : -h[2], c).slice());
      if (hard > 1.4 && sound && o.t > 0.12) sound(o, hard); const slow = Math.hypot(...v) < 0.35 && Math.hypot(...w) < (o.wheel ? 0.5 : 1.2); o.still = touch && slow ? o.still + dt : 0; if (touch > 1 && slow) for (let k = 0; k < 3; k++) { v[k] *= 0.9; w[k] *= 0.85; } this.place(o); if (p[1] < -60) { this.take(o); break; }
    }
  }
  hit(o, r, nx, ny, nz, d, mu) {
    const { v, w, pos } = o, im = 1 / o.kg, ii = 1 / o.I; const f = Math.min(d, 0.12) * 0.35; pos[0] += nx * f; pos[1] += ny * f; pos[2] += nz * f; const px = v[0] + w[1] * r[2] - w[2] * r[1], py = v[1] + w[2] * r[0] - w[0] * r[2], pz = v[2] + w[0] * r[1] - w[1] * r[0], vn = px * nx + py * ny + pz * nz; if (vn >= 0) return 0;
    const cx = r[1] * nz - r[2] * ny, cy = r[2] * nx - r[0] * nz, cz = r[0] * ny - r[1] * nx, j = -(1 + (vn < -1 ? 0.28 : 0)) * vn / (im + (cx * cx + cy * cy + cz * cz) * ii); const tx = px - vn * nx, ty = py - vn * ny, tz = pz - vn * nz, vt = Math.hypot(tx, ty, tz) || 1e-6, jt = Math.min(mu * j, vt / (im + (r[0] ** 2 + r[1] ** 2 + r[2] ** 2) * ii)) / vt, ix = nx * j - tx * jt, iy = ny * j - ty * jt, iz = nz * j - tz * jt;
    v[0] += ix * im; v[1] += iy * im; v[2] += iz * im; w[0] += (r[1] * iz - r[2] * iy) * ii; w[1] += (r[2] * ix - r[0] * iz) * ii; w[2] += (r[0] * iy - r[1] * ix) * ii; return -vn;
  }
  shove(o, { b, vx, vz, own }) { if (own === o.from && o.t < 0.5) return; const dx = o.pos[0] - b.cx, dz = o.pos[2] - b.cz, u = dx * b.f[0] + dz * b.f[1], s = dx * b.l[0] + dz * b.l[1], eu = b.hl + 0.1 - Math.abs(u), ev = b.hw + 0.1 - Math.abs(s); if (eu <= 0 || ev <= 0 || Math.hypot(vx, vz) < 0.8) return; const side = Math.sign(s) || 1, f = o.wheel ? 0.8 : 0.9; o.still = 0; o.v[0] = vx * f + b.l[0] * side * (1 + R() * 2.5); o.v[2] = vz * f + b.l[1] * side * (1 + R() * 2.5); o.v[1] = Math.max(o.v[1], 0.4 + R() * 1.4); for (let k = 0; k < 3; k++) o.w[k] += (R() - 0.5) * 9; if (ev < eu) { o.pos[0] += b.l[0] * side * ev; o.pos[2] += b.l[1] * side * ev; } else { const e = Math.sign(u) || 1; o.pos[0] += b.f[0] * e * eu; o.pos[2] += b.f[1] * e * eu; } }
  // Small pieces: thrown, bounced once or twice, then they lie there for a while.
  frame(dt) {
    if (!this.live) return; const { o } = this; let dirty = false; for (const b of this.B) {
      if (!b.on || (b.rest && b.t > 1 && (b.t -= dt) > 1)) continue; dirty = true; b.t -= dt; if (!b.rest) { b.vy -= G * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.a += b.w * dt; if (b.y < b.g + 0.008) { b.y = b.g + 0.008; if (b.vy < -1.1) { b.vy *= -0.3; b.vx *= 0.62; b.vz *= 0.62; b.w *= 0.5; } else { b.vx *= 1 - 7 * dt; b.vz *= 1 - 7 * dt; b.vy = 0; b.w *= 1 - 8 * dt; if (Math.abs(b.vx) + Math.abs(b.vz) < 0.15) { b.rest = true; b.a = Math.round(b.a / Math.PI) * Math.PI; } } } }
      if (b.t <= 0) { b.on = false; this.live--; this.bits.setMatrixAt(b.i, this.m.makeScale(0, 0, 0)); continue; } const s = b.s * Math.min(1, b.t); o.position.set(b.x, b.y, b.z); o.rotation.set(b.a, b.b, b.a * 0.7); o.scale.setScalar(s); o.updateMatrix(); this.bits.setMatrixAt(b.i, o.matrix);
    } if (dirty) this.bits.instanceMatrix.needsUpdate = true;
  }
  clear() { while (this.list.length) this.take(this.list[0]); const m = this.m.makeScale(0, 0, 0); for (const b of this.B) if (b.on) { b.on = false; this.bits.setMatrixAt(b.i, m); } this.live = 0; this.bits.instanceMatrix.needsUpdate = true; }
  dispose() { this.clear(); this.bits.removeFromParent(); this.bits.geometry.dispose(); this.bits.material.dispose(); this.bits.dispose(); }
}
export { V3 };
