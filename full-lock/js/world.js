// Builds a drivable place around a track: ground, road, barriers, lamps, scenery and weather.
import * as THREE from '../vendor/three.module.min.js';
import { clamp, lerp, smooth, rng, TAU, hex2rgb, mix } from './util.js';
import { Sky } from './sky.js';
import { film, skyPicture } from './look.js';
import { loadArt, loadGreen, roadPaint, roadMaterial, groundMaterial } from './surfaces.js';
import { SCENES } from './scenery.js';
import { grime, tyreMat, fenceMat, loadRocks } from './props.js';

// pic, M: sky photograph and its brightest value. sun: [direction, height in degrees], beam: its light, amb: light from the sky, gnd: light coming off the ground (all measured from the photograph).
// moon: where its haze sits in the photograph: turn from the middle, height in degrees. haze: colour of the far distance. ground: picture set. lamp: street light colour, null by day.
export const ENVS = {
  park: { pic: 'park', M: 2.611, sun: [0.66, 32.4], beam: [4.75, 4.1, 2.85], amb: [0.78, 0.997, 1.138], gnd: [0.12, 0.112, 0.092], haze: [0.42, 0.5, 0.55], fog: [80, 3600], exp: 1.25, ground: 'lot', road: 'lot', wall: 'block', tyres: 1, verge: '#5e6064', flat: 1, dirt: [0.13, 0.115, 0.09] },
  lab: { pic: 'park', M: 2.611, sun: [0.66, 32.4], beam: [4.75, 4.1, 2.85], amb: [0.78, 0.997, 1.138], gnd: [0.12, 0.112, 0.092], haze: [0.42, 0.5, 0.55], fog: [80, 3600], exp: 1.25, ground: 'lot', road: 'lot', wall: 'block', tyres: 1, verge: '#5e6064', flat: 1, dirt: [0.13, 0.115, 0.09] },
  day: { pic: 'day', M: 1.632, sun: [2.47, 42.1], beam: [4.1, 3.85, 3.5], amb: [0.45, 0.63, 0.98], gnd: [0.1, 0.115, 0.05], haze: [0.3, 0.38, 0.5], fog: [90, 4600], exp: 1.5, ground: 'grass', road: 'circuit', wall: 'armco', tyres: 1, verge: 'grass', kerb: ['#d8202c', '#f2f2ee'], amp: 9, seed: 8, dirt: [0.12, 0.11, 0.06] },
  sakura: { pic: 'sakura', M: 8, sun: [-0.63, 17], beam: [6.6, 5.6, 4.3], amb: [1.45, 1.7, 2.15], gnd: [0.12, 0.11, 0.075], haze: [0.62, 0.64, 0.68], fog: [50, 2300], exp: 1.05, ground: 'forest', road: 'touge', wall: 'rail', verge: '#6d6a62', amp: 34, seed: 5, air: 'petals', dirt: [0.15, 0.125, 0.085] },
  harbor: { pic: 'harbor', moon: [0.262, 18.2], M: 0.402, tint: [0.62, 0.7, 0.95], sun: [-2.25, 32], beam: [0.12, 0.16, 0.26], amb: [0.12, 0.15, 0.24], gnd: [0.03, 0.027, 0.024], haze: [0.045, 0.05, 0.065], fog: [40, 1500], exp: 1.35, ground: 'conc', road: 'dock', wet: 0.6, wall: 'jersey', stripe: ['#e8b21a', '#17181a'], verge: '#3c3d41', flat: 1, lamp: '#ffddb2', lampGap: 30, lampH: 9, night: 1, seed: 12, tar: [0.06, 0.062, 0.07], refl: [5, 3.2, 1.6, 1] },
  neon: { pic: 'neon', M: 5.821, tint: [0.3, 0.32, 0.43], sat: 0.5, sun: [0.93, 40], beam: [0.06, 0.06, 0.12], amb: [0.36, 0.3, 0.4], gnd: [0.05, 0.042, 0.05], haze: [0.1, 0.085, 0.12], fog: [40, 1400], exp: 1.3, ground: 'conc', road: 'city', wet: 0.75, wall: 'jersey', stripe: ['#d8202c', '#e9e9ea'], verge: '#37383f', flat: 1, lamp: '#fff0df', lampGap: 34, lampH: 10, night: 1, seed: 21, tar: [0.056, 0.057, 0.064], refl: [4, 3.4, 2.6, 1] },
  canyon: { pic: 'canyon', M: 2.558, sun: [2.68, 15], beam: [10.6, 7.9, 4.5], amb: [0.36, 0.46, 0.78], gnd: [0.27, 0.17, 0.1], haze: [0.42, 0.38, 0.36], fog: [80, 3600], exp: 1.15, ground: 'sand', road: 'desert', wall: 'rail', verge: '#a9744a', amp: 26, seed: 31, air: 'dust', tar: [0.115, 0.108, 0.1], dirt: [0.33, 0.21, 0.125] },
  strip: { pic: 'strip', M: 3.526, tint: [0.5, 0.47, 0.5], sun: [1.92, 2.2], beam: [0.18, 0.03, 0.01], amb: [0.42, 0.58, 0.9], gnd: [0.05, 0.046, 0.045], haze: [0.2, 0.19, 0.21], fog: [90, 3400], exp: 1.35, ground: 'lot', road: 'strip', wall: 'block', verge: '#4a4b4f', flat: 1, lamp: '#fff4e2', lampGap: 44, lampH: 13, night: 1, seed: 9, tar: [0.07, 0.07, 0.074], refl: [5, 4.4, 3.6, 0.8] },
  meet: { pic: 'harbor', moon: [0.262, 18.2], M: 0.402, tint: [0.78, 0.72, 1.02], sun: [2.2, 32], beam: [0.13, 0.15, 0.25], amb: [0.33, 0.3, 0.41], gnd: [0.05, 0.043, 0.05], haze: [0.075, 0.066, 0.1], fog: [60, 1300], exp: 1.32, ground: 'conc', road: 'lot', wet: 0.6, flat: 1, lamp: '#fff0df', lampH: 9.5, night: 1, seed: 17, tar: [0.058, 0.059, 0.066], refl: [5, 4.1, 3.1, 1] },
  snow: { pic: 'snow', M: 7.415, sun: [0.79, 20], beam: [3.6, 2.9, 2.3], amb: [2.1, 2.15, 2.5], gnd: [0.7, 0.71, 0.78], haze: [0.72, 0.72, 0.76], fog: [30, 1500], exp: 0.95, ground: 'snow', road: 'snow', wall: 'bank', verge: '#e4eaf2', amp: 18, seed: 44, air: 'snow', tar: [0.62, 0.64, 0.69], dirt: [0.7, 0.72, 0.78] },
};

const n2 = (() => { const r = rng(77), g = new Float32Array(65536); for (let i = 0; i < 65536; i++) g[i] = r(); return (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, h = y - j, u = f * f * (3 - 2 * f), v = h * h * (3 - 2 * h), a = (p, q) => g[((p & 255) << 8) | (q & 255)]; return lerp(lerp(a(i, j), a(i + 1, j), u), lerp(a(i, j + 1), a(i + 1, j + 1), u), v); }; })();
export const noise = (x, y) => n2(x, y) * 0.55 + n2(x * 2.1 + 9, y * 2.1 + 4) * 0.28 + n2(x * 4.3 + 3, y * 4.3 + 8) * 0.17;
const srgb = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
export const lin = (h) => hex2rgb(h).map((v) => srgb(v / 255));
export const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
export const texture = (c, rep = false, an = 4) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = an; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
export const speckle = (g, w, h, amt, seed = 1, tint = 1) => { const im = g.getImageData(0, 0, w, h), d = im.data, r = rng(seed); for (let i = 0; i < d.length; i += 4) { const v = (r() + r() - 1) * amt; d[i] += v; d[i + 1] += v * tint; d[i + 2] += v * tint; } g.putImageData(im, 0, 0); };

// Direction to a spot in the sky: turn, and height in degrees.
const aim = (az, el) => { const b = el * Math.PI / 180; return new THREE.Vector3(Math.cos(b) * Math.cos(az), Math.sin(b), Math.cos(b) * Math.sin(az)); };
const plain = ({ roughness, metalness, envMapIntensity, ...p } = {}) => p;

export class Mesher {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.l = []; this.i = []; }
  v(x, y, z, nx, ny, nz, u, v, c, l) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v); this.c.push(c[0], c[1], c[2]); if (l) this.l.push(l[0], l[1], l[2]); else this.l.push(0, 0, 0); return this.p.length / 3 - 1; }
  quad(a, b, c, d, col, uv = [0, 0, 1, 1], lamp) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1, k = n.map((v) => v / l);
    const i = this.v(...a, ...k, uv[0], uv[1], col, lamp); this.v(...b, ...k, uv[2], uv[1], col, lamp); this.v(...c, ...k, uv[2], uv[3], col, lamp); this.v(...d, ...k, uv[0], uv[3], col, lamp); this.i.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  // Box standing on y, turned by ry. Faces: +x -x +z -z top.
  box(x, y, z, w, h, d, ry, col, bottom = false, lamp) {
    const s = Math.sin(ry), c = Math.cos(ry), P = (a, b, e) => [x + a * w / 2 * c + e * d / 2 * s, y + b * h, z - a * w / 2 * s + e * d / 2 * c];
    this.quad(P(-1, 0, 1), P(1, 0, 1), P(1, 1, 1), P(-1, 1, 1), col, undefined, lamp); this.quad(P(1, 0, -1), P(-1, 0, -1), P(-1, 1, -1), P(1, 1, -1), col, undefined, lamp); this.quad(P(1, 0, 1), P(1, 0, -1), P(1, 1, -1), P(1, 1, 1), col, undefined, lamp); this.quad(P(-1, 0, -1), P(-1, 0, 1), P(-1, 1, 1), P(-1, 1, -1), col, undefined, lamp); this.quad(P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), col, undefined, lamp);
    if (bottom) this.quad(P(-1, 0, -1), P(1, 0, -1), P(1, 0, 1), P(-1, 0, 1), col, undefined, lamp);
  }
  geometry() { const g = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute; g.setAttribute('position', new F(this.p, 3)); g.setAttribute('normal', new F(this.n, 3)); g.setAttribute('uv', new F(this.u, 2)); g.setAttribute('color', new F(this.c, 3)); g.setAttribute('lamp', new F(this.l, 3)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}

export class World {
  // Fetches the photographs first, then builds the place.
  static async make(track, renderer, q = {}) { const e = ENVS[track.def.env], [art, sky, plants] = await Promise.all([loadArt(track.def.env, q), skyPicture(e.pic, q.sky), loadGreen(track.def.env, q), loadRocks()]); return new World(track, renderer, q, art, sky, plants); }
  constructor(track, renderer, q, art, sky, plants) {
    this.plants = plants; this.aa = renderer.getContext().getContextAttributes()?.antialias;
    this.track = track; this.q = { shadows: true, trees: 1, std: true, ...q }; this.art = art; const e = this.e = ENVS[track.def.env]; this.group = new THREE.Group(); this.mats = []; this.texs = []; this.t = 0; this.rnd = rng(track.n * 13 + 7);
    const [az, el] = e.sun; this.sunDir = aim(az, el); this.night = !!e.night; this.exposure = e.exp; this.envI = 1;
    this.sky = new Sky(renderer, sky, { M: e.M, az, tint: e.tint, sat: e.sat, gnd: e.gnd, lamps: e.refl, moon: e.moon && aim(az + e.moon[0], e.moon[1]) }); this.group.add(this.sky.dome); this.env = this.sky.env.texture; this.fog = new THREE.Fog(0, e.fog[0], e.fog[1]); this.fog.color.setRGB(...film(e.haze, e.exp));
    const sun = this.sun = new THREE.DirectionalLight(), hemi = new THREE.HemisphereLight(); sun.color.setRGB(...e.beam); hemi.color.setRGB(...e.amb); hemi.groundColor.setRGB(...e.gnd.map((v) => v * Math.PI)); this.group.add(sun, sun.target, hemi); { const lum = ([r, g, b]) => r * 0.21 + g * 0.72 + b * 0.07, d = lum(e.beam) * Math.max(0, this.sunDir.y), a = lum(e.amb); this.share = this.night ? 0.85 : q.shadows ? Math.min(0.9, a / (a + d) + 0.05) : 0.8; }
    if (this.q.shadows && !this.night) { sun.castShadow = true; const s = sun.shadow, R = 42; s.mapSize.set(this.q.shadowMap ?? 1024, this.q.shadowMap ?? 1024); Object.assign(s.camera, { left: -R, right: R, top: R, bottom: -R, near: 10, far: 260 }); s.bias = -0.0006; s.normalBias = 0.05; this.shR = R; }
    const lot = track.def.lot; this.startLamps = []; this.placeLamps(); if (!lot) this.buildRoad(); this.buildGround(); if (!lot) { this.buildVerge(); this.buildWalls(); this.buildSigns(); if (!track.def.drag) this.buildStart(); } this.buildLamps(); this.solid = new Mesher(); SCENES[track.def.env]?.(this); this.finishSolid(); this.buildAir();
    if (this.night) { this.pl = [0, 1].map(() => { const l = new THREE.PointLight(e.lamp, 0, 30, 1.6); this.group.add(l); return l; }); }
    this.group.traverse((o) => { if (o.isMesh || o.isPoints) { o.matrixAutoUpdate = false; o.updateMatrix(); } }); this.sky.dome.matrixAutoUpdate = false;
  }
  tex(c, rep, an) { const t = texture(c, rep, an); this.texs.push(t); return t; }
  mat(m) { this.mats.push(m); return m; }
  add(geo, mat, o = {}) { const m = new THREE.Mesh(geo, mat); m.castShadow = !!o.cast; m.receiveShadow = o.recv !== false; if (o.order) m.renderOrder = o.order; this.group.add(m); return m; }
  // painted or bare surface with some weather on it
  surface(o = {}) { const m = this.q.std && o.std ? new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o.p }) : new THREE.MeshLambertMaterial(plain(o.p)); return this.mat(o.plain ? m : grime(this, m, o.grime)); }
  P(i, lat, dy = 0) { const t = this.track; i = t.idx(i); return [t.X[i] + t.TZ[i] * lat, t.Y[i] + dy, t.Z[i] - t.TX[i] * lat]; }

  // ---------- street lights ----------
  placeLamps() {
    const { track: t, e } = this; this.lamps = []; this.lampIx = null; if (!e.lamp) return; if (t.def.lot) { this.lamps = t.def.lot.lamps.map(([bx, bz, x, z, I, h = e.lampH]) => ({ i: 0, side: 1, x, y: h, z, bx, by: 0, bz, c: lin(e.lamp), I })); this.lampIx = Array.from({ length: t.n }, () => this.lamps); return; } const step = Math.round(e.lampGap / t.step), col = lin(e.lamp); let k = 0;
    for (let i = 4; i < t.n - 3; i += step, k++) { const side = k % 2 ? 1 : -1, edge = side > 0 ? t.WL[i] : t.WR[i], [x, y, z] = this.P(i, side * (edge - 1.4)), b = this.P(i, side * (edge + 0.55)); this.lamps.push({ i, side, x, y: y + e.lampH, z, bx: b[0], by: b[1], bz: b[2], c: col, I: 5.5 }); }
    this.lampIx = Array.from({ length: t.n }, () => []); const R = Math.round(34 / t.step); for (const l of this.lamps) for (let j = -R; j <= R; j++) this.lampIx[t.idx(l.i + j)].push(l);
  }
  glow(x, y, z, i) { if (!this.lampIx) return null; const o = [0, 0, 0]; for (const l of this.lampIx[this.track.idx(Math.round(i) || 0)]) { const dx = l.x - x, dy = l.y - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz, k = l.I * dy * dy / (d2 * Math.sqrt(d2)) * 5.2 / (1 + d2 * 0.004); o[0] += l.c[0] * k; o[1] += l.c[1] * k; o[2] += l.c[2] * k; } const b = this.extraGlow; if (b) for (const l of b) { const dx = l.x - x, dy = l.y - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > 900) continue; const k = l.I / (6 + d2); o[0] += l.c[0] * k; o[1] += l.c[1] * k; o[2] += l.c[2] * k; } return o; }

  // Sweeps a cross-section along the lap. prof(i) → [[lateral, height], ...]; uv(i, j, k, s) → [u, v]; col(i, j) → rgb.
  sweep(prof, mat, { uv = () => [0, 0], col = () => [1, 1, 1], skip, keep, chunk = 90, cast = false, recv = true, from = this.track.open?.[0] ?? 0, to = this.track.open?.[1] ?? this.track.n, order, hard } = {}) {
    const t = this.track, out = []; chunk = Math.round(chunk * (this.q.chunk ?? 1));
    for (let a = from; a < to; a += chunk) {
      const M = new Mesher(), b = Math.min(to, a + chunk); let prev = null;
      for (let i = a; i <= b; i++) {
        if (skip?.(t.idx(i))) { prev = null; continue; } const pr = prof(t.idx(i)), row = []; const q = t.idx(i), T = [t.TX[q], t.SL[q], t.TZ[q]], s = i * t.step;
        for (let j = 0; j < pr.length - 1; j++) {
          const A = this.P(i, pr[j][0], pr[j][1]), B = this.P(i, pr[j + 1][0], pr[j + 1][1]), e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], n = [T[1] * e[2] - T[2] * e[1], T[2] * e[0] - T[0] * e[2], T[0] * e[1] - T[1] * e[0]], l = Math.hypot(...n) || 1, c = col(q, j, i), u0 = uv(q, j, 0, s), u1 = uv(q, j, 1, s);
          const put = (k) => { const v = [M.v(...A, n[0] / l, n[1] / l, n[2] / l, ...u0, k, this.glow(...A, q)), M.v(...B, n[0] / l, n[1] / l, n[2] / l, ...u1, k, this.glow(...B, q))]; if (keep) for (const x of v) (M.at ??= [])[x] = q; return v; };
          if (hard) { const end = prev ? put(prev[j].c) : null; if (end) M.i.push(prev[j][0], end[0], prev[j][1], prev[j][1], end[0], end[1]); } const a = put(c); a.c = c; row.push(a);
        }
        if (prev && !hard) row.forEach(([p, r], j) => { const [p0, r0] = prev[j]; M.i.push(p0, p, r0, r0, p, r); }); prev = row;
      }
      if (M.i.length) { const m = this.add(M.geometry(), mat, { cast, recv, order }); if (keep) this.bends.push({ m, at: Int32Array.from(M.at), s: keep, a: t.idx(a), b: t.idx(b) }); out.push(m); }
    }
    return out;
  }

  buildRoad() {
    const { track: t, e } = this, map = roadPaint(e.road, t.w); this.texs.push(map); const m = this.roadMat = this.mat(roadMaterial(this, map));
    const L = [-1, -0.62, -0.25, 0.25, 0.62, 1], tint = (i) => { const v = 0.92 + noise(i * 0.05, 3) * 0.18; return [v, v, v]; };
    // darker rubbered-in line through the bends
    this.sweep((i) => L.map((k) => [k * t.HL[i], 0]), m, { uv: (i, j, k, s) => [(L[j + k] + 1) / 2, s / 24], col: (i, j) => { const b = tint(i)[0], r = Math.abs(t.K[i]) > 0.008 && e.road !== 'snow' ? 0.8 : 1; return [b * r, b * r, b * r]; } });
  }

  // ---------- ground ----------
  buildGround() {
    const { track: t, e } = this, pad = t.def.lot ? 230 : e.flat ? 170 : 150, x0 = Math.min(...t.X) - pad, x1 = Math.max(...t.X) + pad, z0 = Math.min(...t.Z) - pad, z1 = Math.max(...t.Z) + pad; this.bounds = [x0, z0, x1, z1];
    if (e.flat) { this.heightAt = () => -0.07; const cell = this.night ? 7 : 11; return this.grid(x0, z0, x1, z1, cell, (x, z) => -0.07, true); }
    // road height smeared over the map, plus hills that grow with distance from the road
    const S = []; for (let i = 0; i < t.n; i += 12) S.push([t.X[i], t.Z[i], t.Y[i]]); const amp = e.amp, sd = e.seed * 3.7;
    this.heightAt = (x, z) => {
      let a = 0, b = 0; for (const [sx, sz, sy] of S) { const d2 = (sx - x) ** 2 + (sz - z) ** 2 + 30, w = 1 / (d2 * d2); a += sy * w; b += w; } const base = a / b, q = this.nearest(x, z), d = q.d, wall = Math.max(t.WL[q.i], t.WR[q.i]);
      const hill = (noise(x * 0.011 + sd, z * 0.011 - sd) - 0.46) * amp * 2.1 * smooth(wall + 3, wall + 75, d) + (noise(x * 0.05, z * 0.05 + sd) - 0.5) * amp * 0.16 * smooth(wall + 2, wall + 14, d) + Math.max(0, d - wall - 60) * 0.09 * (e.road === 'circuit' ? 0.4 : 1);
      const near = t.Y[q.i] - 0.1 - smooth(wall + 0.5, wall + 4, d) * 0.35; return lerp(near, base + hill, smooth(wall + 2.5, wall + 26, d));
    };
    this.grid(x0, z0, x1, z1, e.road === 'desert' ? 8 : 6, this.heightAt, false);
  }
  nearest(x, z, out = {}) {
    const { X, Z, n } = this.track, D = (i) => (X[i] - x) ** 2 + (Z[i] - z) ** 2; let a = 0, b = 0, da = 1e12, db = 1e12; const st = 14;
    for (let i = 0; i < n; i += st) { const d = D(i); if (d < da) { b = a; db = da; a = i; da = d; } else if (d < db) { b = i; db = d; } }
    let bd = 1e12, bi = 0; for (const c of db < da * 2.2 + 900 ? [a, b] : [a]) { let m = c, md = 1e12; for (let j = -st; j <= st; j += 4) { const i = this.track.idx(c + j), d = D(i); if (d < md) { md = d; m = i; } } for (let j = -3; j <= 3; j++) { const i = this.track.idx(m + j), d = D(i); if (d < bd) { bd = d; bi = i; } } }
    out.i = bi; out.d = Math.sqrt(bd); return out;
  }
  grid(x0, z0, x1, z1, cell, H, flat) {
    const { e, night } = this, nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell), hs = new Float32Array((nx + 1) * (nz + 1)), ix = (i, j) => j * (nx + 1) + i;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) hs[ix(i, j)] = H(x0 + i * cell, z0 + j * cell); this.land = { x0, z0, cell, nx, nz, hs };
    const mat = this.groundMat = this.mat(groundMaterial(this, e.ground)), CH = 24;
    for (let cj = 0; cj < nz; cj += CH) for (let ci = 0; ci < nx; ci += CH) {
      const M = new Mesher(), ei = Math.min(nx, ci + CH), ej = Math.min(nz, cj + CH), W = ei - ci + 1;
      for (let j = cj; j <= ej; j++) for (let i = ci; i <= ei; i++) {
        const x = x0 + i * cell, z = z0 + j * cell, h = hs[ix(i, j)], hx = hs[ix(Math.min(nx, i + 1), j)] - hs[ix(Math.max(0, i - 1), j)], hz = hs[ix(i, Math.min(nz, j + 1))] - hs[ix(i, Math.max(0, j - 1))], l = Math.hypot(hx, 2 * cell, hz), ny = 2 * cell / l;
        // shares of the second and third picture, and a slow drift of colour
        const m = noise(x * 0.03 + 5, z * 0.03), v = 0.84 + noise(x * 0.021, z * 0.021 + 7) * 0.32, y = noise(x * 0.013 + 3, z * 0.013) - 0.5, c = e.ground === 'grass' || e.ground === 'forest' ? [v * (1 + y * 0.5), v * (1 + y * 0.12), v * (1 - y * 0.3)] : [v, v, v], q = e.ground === 'lot' ? this.nearest(x, z).d : 0;
        M.v(x, h, z, -hx / l, ny, -hz / l, e.ground === 'lot' ? smooth(30, 48, q + (m - 0.5) * 22) : e.ground === 'conc' ? smooth(0.45, 0.6, m) : smooth(0.35, 0.68, m), e.ground === 'conc' ? 0 : e.ground === 'lot' ? smooth(60, 130, q) * smooth(0.4, 0.7, m) : smooth(0.93, 0.8, ny), c, night ? this.glow(x, h, z, this.nearest(x, z).i) : null);
      }
      for (let j = 0; j < ej - cj; j++) for (let i = 0; i < ei - ci; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; M.i.push(a, c, b, b, c, d); }
      this.add(M.geometry(), mat, { recv: !flat || !night });
    }
  }

  // ---------- strip between road and barrier ----------
  buildVerge() {
    const { track: t, e } = this, m = this.groundMat, n = (i, k) => { const v = 0.82 + noise(i * 0.3 + k * 7, k * 3) * 0.36; return [v, v, v]; }, B = { grass: [0.62, 0.35, 0.2, 0.3], forest: [0.1, 0.2, 0.3, 0.3], conc: [0.75, 0.3, 0, 0], lot: [0, 0, 0, 0] }[e.ground] ?? [0.3, 0.3, 0.3, 0.3];
    for (const s of [1, -1]) { const f = (i) => { const w = t.HL[i], b = s > 0 ? t.WL[i] : t.WR[i], p = [[w - 0.04, -0.012], [lerp(w, b, 0.5), -0.03], [b + 0.8, -0.05], [b + 2.4, -0.5]]; return s > 0 ? p : p.map(([a, h]) => [-a, h]).reverse(); }; this.sweep(f, m, { col: (i, j) => n(i, j), uv: (i, j, k) => [B[s > 0 ? j + k : 3 - j - k] + (noise(i * 0.11, j + k + s * 3) - 0.5) * 0.5, 0] }); }
    if (e.kerb) { const A = e.kerb.map(lin), k = this.surface({ p: { vertexColors: true } }), on = new Uint8Array(t.n); for (let i = 0; i < t.n; i++) if (Math.abs(t.K[i]) > 1 / 110) for (let j = -7; j <= 7; j++) on[t.idx(i + j)] = 1; for (const s of [1, -1]) this.sweep((i) => { const w = t.HL[i], p = [[w - 0.12, 0.004], [w + 0.3, 0.05], [w + 0.95, 0.03], [w + 1.0, -0.06]]; return s > 0 ? p : p.map(([a, h]) => [-a, h]).reverse(); }, k, { hard: true, col: (q, j, i) => A[i & 1], skip: (i) => !on[i] }); }
  }

  // ---------- barriers ----------
  buildWalls() {
    const { track: t, e } = this, kind = e.wall, near = new Uint8Array(t.n); this.bends = []; for (const c of t.corners) { const N = t.idx(c.i1 - c.i0); for (let j = -10; j < N + 4; j++) near[t.idx(c.i0 + j)] = c.dir > 0 ? 2 : 1; }
    const side = (s, prof, mat, o) => this.sweep((i) => { const b = s > 0 ? t.WL[i] : t.WR[i], p = prof(i); return s > 0 ? p.map(([a, h]) => [b + a, h]) : p.map(([a, h]) => [-b - a, h]).reverse(); }, mat, { cast: true, keep: s, ...o });
    // steel rails: beams given by the height of their lower edge; back(i) moves them behind the tyres
    const back = (i, s) => (e.tyres && near[i] === (s > 0 ? 1 : 2) ? 0.74 : 0), rail = (lows, post, top) => {
      const m = this.surface({ std: true, grime: 0.5, p: { vertexColors: true, roughness: 0.42, metalness: 0.55, side: THREE.DoubleSide, envMapIntensity: 0.9 } }), W = lin('#c9cccf'), D = lin('#8f9498'); for (const s of [1, -1]) for (const y of lows) side(s, (i) => [[0.06, 0], [0.005, 0.05], [0, 0.1], [0.075, 0.145], [0.075, 0.175], [0, 0.22], [0.005, 0.27], [0.06, 0.32]].map(([a, h]) => [a + back(i, s), y + h]), m, { col: (i, j) => (j === 3 ? D : W), skip: null });
      const p = []; for (let i = 0; i < t.n; i += post) for (const s of [1, -1]) p.push([i, s * ((s > 0 ? t.WL[i] : t.WR[i]) + 0.15 + back(i, s))]); this.bends.push({ posts: this.posts(p, 0.12, top, '#83888d'), list: p }); };
    const slab = (prof, len, col) => { const map = this.art.wall_c, m = this.surface({ grime: 0.7, p: { map, vertexColors: true, side: THREE.DoubleSide } }); for (const s of [1, -1]) { const pr = (i) => prof.map(([a, h]) => [a + back(i, s), h]), L = [0]; prof.forEach(([a, h], k) => { if (k) L.push(L[k - 1] + Math.hypot(a - prof[k - 1][0], h - prof[k - 1][1])); }); side(s, pr, m, { hard: true, uv: (i, j, k, q) => [q / 4.2, (s > 0 ? L[j + k] : L[prof.length - 1 - j - k]) / 4.2], col: (q, j, i) => col(q, s > 0 ? j : prof.length - 2 - j, i, s) }); }
      // joints between the blocks: thin dark strips that follow the shape
      const M = new Mesher(), n = Math.max(1, Math.round(len / t.step)), K = [0.02, 0.02, 0.022]; for (let i = 0; i < t.n; i += n) for (const s of [1, -1]) { const b = (s > 0 ? t.WL[i] : t.WR[i]) + back(i, s), q = t.idx(i), pt = (k, d) => { const [a, h] = prof[k], [x, y, z] = this.P(q, s * (b + a - 0.006)); return [x + t.TX[q] * d, y + h + (h > 0.5 ? 0.005 : 0), z + t.TZ[q] * d]; }; for (let k = 0; k < prof.length - 2; k++) { const A = pt(k, -0.014 * s), B = pt(k, 0.014 * s), C = pt(k + 1, 0.014 * s), D = pt(k + 1, -0.014 * s); M.quad(B, A, D, C, K); } } this.add(M.geometry(), this.surface({ p: { vertexColors: true, side: THREE.DoubleSide } }), { recv: false }); };
    if (kind === 'rail') rail([0.42], 2, 0.76);
    else if (kind === 'armco') rail([0.14, 0.5, 0.86], 2, 1.24);
    else if (kind === 'jersey' || kind === 'block') { const S = (e.stripe ?? ['#c8202a', '#e9e9e6']).map(lin), A = [1.25, 1.25, 1.25], B = [0.85, 0.85, 0.85]; slab(kind === 'jersey' ? [[-0.05, 0], [0.12, 0.28], [0.2, 0.86], [0.42, 0.86], [0.5, 0]] : [[0, 0], [0.02, 0.84], [0.5, 0.84], [0.52, 0]], 4.2, (q, j, i, s) => { if (kind === 'jersey' && near[q] === (s > 0 ? 1 : 2) && j <= 1) return S[(i >> 1) & 1].map((v) => v * 1.9); return j === 0 && kind === 'jersey' ? B : A; }); }
    else if (kind === 'bank') {
      const h = (i, k) => 0.75 + noise(i * 0.35, k) * 0.95 + noise(i * 1.3, k * 3) * 0.3, r2 = (i, j) => (noise(i * 0.9, j * 7) - 0.5) * 0.22; for (const s of [1, -1]) side(s, (i) => [[-0.35, -0.02], [-0.05 + r2(i, 1), h(i, s) * 0.4], [0.2 + r2(i, 2), h(i, s) * 0.78], [0.62, h(i, s) + r2(i, 3) * 0.6], [1.4, h(i, s) * 1.06], [2.6, h(i, s) * 0.6], [4, -0.3]], this.groundMat, { col: (i, j) => { const v = 0.92 + noise(i * 0.7, j * 3) * 0.16; return [v, v, v]; }, uv: () => [0, 0] });
      const p = []; for (let i = 0; i < t.n; i += 9) for (const s of [1, -1]) p.push([i, s * ((s > 0 ? t.WL[i] : t.WR[i]) + 0.7)]); this.posts(p, 0.06, 2.6, '#d8202c');
    }
    if (e.tyres) { const m = this.mat(tyreMat(this)), K = [0.02, 0.02, 0.02], R = lin('#b81c26'), W = lin('#dadad6'), P = [[0, -0.02], [0, 0.88], [0.62, 0.9], [0.62, 0]]; for (const s of [1, -1]) side(s, () => P, m, { hard: true, skip: (i) => near[i] !== (s > 0 ? 1 : 2), uv: (i, j, k, q) => [q, [0, 0.89, 0.9, 0.9][s > 0 ? j + k : 3 - j - k]], col: (q, j, i) => ((s > 0 ? j : 2 - j) === 0 ? ((i >> 1) & 1 ? R : W) : K) }); }
  }
  // Pushes the barriers out where cars have struck them. give: metres for every sample, on the left and on the right.
  bend(give, i0 = null, r = 0) {
    const { track: t } = this, near = (i) => { if (i0 == null) return true; let d = Math.abs(i - i0); if (d > t.n / 2) d = t.n - d; return d <= r; };
    for (const b of this.bends ?? []) {
      if (b.posts) { const m = b.posts, o = this._bo ??= new THREE.Matrix4(); let hit = false; b.list.forEach(([i, lat], k) => { if (!near(i)) return; const s = lat > 0 ? 1 : -1, g = give[s > 0 ? 0 : 1][i], [x, y, z] = this.P(i, lat + s * g); o.makeRotationAxis(this._ba ??= new THREE.Vector3(), 0); this._ba.set(t.TX[i], 0, t.TZ[i]); o.makeRotationAxis(this._ba, -s * Math.min(0.5, g * 0.7)); o.setPosition(x, y, z); m.setMatrixAt(k, o); hit = true; }); if (hit) m.instanceMatrix.needsUpdate = true; continue; }
      if (i0 != null) { const mid = Math.round((b.at[0] + b.at[b.at.length - 1]) / 2); let d = Math.abs(mid - i0); if (d > t.n / 2) d = t.n - d; if (d > r + 110 * Math.max(1, this.q.chunk ?? 1)) continue; } const p = b.m.geometry.attributes.position, A = p.array, G = give[b.s > 0 ? 0 : 1]; let hit = false; b.base ??= A.slice(); for (let v = 0; v < p.count; v++) { const i = b.at[v]; if (!near(i)) continue; const g = G[i] * b.s, y = b.base[v * 3 + 1] - t.Y[i], f = 0.55 + 0.45 * Math.min(1, Math.max(0, y) / 0.7); A[v * 3] = b.base[v * 3] + t.TZ[i] * g * f; A[v * 3 + 2] = b.base[v * 3 + 2] - t.TX[i] * g * f; hit = true; } if (hit) p.needsUpdate = true;
    }
  }
  // Wire fence on posts behind the barrier from sample a to b.
  fence(a, b, s, h = 3.4) { const { track: t } = this, m = (this.wire ??= fenceMat(this)), o = 0.95; this.sweep((i) => { const w = (s > 0 ? t.WL[i] : t.WR[i]) + o, p = [[w, 0.1], [w, h], [w - 0.35, h + 0.45]]; return s > 0 ? p : p.map(([x, y]) => [-x, y]).reverse(); }, m, { from: a, to: b, hard: false, uv: (i, j, k, q) => [q / 0.4, (s > 0 ? j + k : 2 - j - k) * h / 0.8], recv: false, order: 2 }); const M = new Mesher(), c = lin('#7d8287'); for (let i = a; i <= b; i += Math.max(1, Math.round(4 / t.step))) { const [x, y, z] = this.P(i, s * ((s > 0 ? t.WL[t.idx(i)] : t.WR[t.idx(i)]) + o)); M.box(x, y - 0.3, z, 0.075, h + 0.3, 0.075, 0, c); } this.add(M.geometry(), this.surface({ p: { vertexColors: true } }), { cast: !this.night, recv: false }); }
  posts(list, w, h, col) { const g = new THREE.BoxGeometry(w, h, w); g.translate(0, h / 2 - 0.05, 0); return this.instances(g, this.mat(new THREE.MeshLambertMaterial({ color: col })), list.map(([i, lat]) => { const [x, y, z] = this.P(i, lat); return [x, y, z, 0, 1]; }), { cast: false }); }
  // list: [x, y, z, turn, scale | [sx, sy, sz], colour?]
  instances(geo, mat, list, { cast = false, recv = false, chunk = 0 } = {}) {
    if (!list.length) return null; if (chunk) { chunk *= this.q.chunk ?? 1; const by = new Map(); for (const l of list) { const k = Math.floor(l[0] / chunk) + ',' + Math.floor(l[2] / chunk); if (!by.has(k)) by.set(k, []); by.get(k).push(l); } for (const l of by.values()) this.instances(geo, mat, l, { cast, recv }); return null; }
    const m = new THREE.InstancedMesh(geo, mat, list.length), d = new THREE.Object3D(), c = new THREE.Color(); list.forEach(([x, y, z, r, s, col], i) => { d.position.set(x, y, z); d.rotation.set(0, r, 0); if (Array.isArray(s)) d.scale.set(...s); else d.scale.setScalar(s); d.updateMatrix(); m.setMatrixAt(i, d.matrix); if (col) m.setColorAt(i, Array.isArray(col) ? c.setRGB(...col) : c.set(col)); });
    m.castShadow = cast; m.receiveShadow = recv; m.computeBoundingSphere(); this.group.add(m); return m;
  }

  // Arrow boards round the outside of tight bends.
  buildSigns() {
    const { track: t, e } = this, jp = ['touge', 'city', 'dock', 'snow'].includes(e.road), A = jp ? ['#f3c21b', '#141416'] : ['#f4f4f0', '#d11f2b'];
    const board = this.tex(canvas(128, 128, (g) => { g.fillStyle = A[0]; g.fillRect(0, 0, 128, 128); g.fillStyle = A[1]; for (const x of [12, 66]) { g.beginPath(); g.moveTo(x, 8); g.lineTo(x + 24, 8); g.lineTo(x + 52, 64); g.lineTo(x + 24, 120); g.lineTo(x, 120); g.lineTo(x + 28, 64); g.fill(); } })), geo = (f) => { const g = new THREE.PlaneGeometry(1.15, 1.0); g.translate(0, 1.35, 0); if (f) for (let i = 0; i < 4; i++) g.attributes.uv.setX(i, 1 - g.attributes.uv.getX(i)); return g; };
    const L = [], R = [], P = [], up = e.wall === 'bank' ? 1.15 : 0; for (const c of t.corners) { if (c.R > 62 || c.turn < 0.6) continue; const N = t.idx(c.i1 - c.i0), st = Math.max(3, Math.round(8.5 / t.step)); for (let j = 1; j < N + 2; j += st) { const i = t.idx(c.i0 + j), s = -c.dir, b = (s > 0 ? t.WL[i] : t.WR[i]) + 0.45, [x, y, z] = this.P(i, s * b), face = Math.atan2(-t.TX[i], -t.TZ[i]) + c.dir * 0.55; (c.dir > 0 ? L : R).push([x, y + up, z, face, 1]); P.push([i, s * (b + 0.06)]); } }
    // glows a little at night so the bend reads early
    const m = this.mat(new THREE.MeshLambertMaterial({ map: board, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: board, emissiveIntensity: this.night ? 0.55 : 0.12 })); this.instances(geo(true), m, L, { cast: true }); this.instances(geo(false), m, R, { cast: true }); this.posts(P, 0.07, 1.8 + up, '#77797d');
  }

  // Start line, grid boxes and gantry.
  buildStart() {
    const { track: t, e } = this, w = t.w, line = this.tex(canvas(256, 32, (g) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) & 1 ? '#17181a' : '#f3f3ef'; g.fillRect(i * 16, j * 16, 16, 16); } }), false, 8), M = new Mesher(), q = (i0, i1, l0, l1, uv) => { const a = this.P(i0, l0, 0.015), b = this.P(i1, l0, 0.015), c = this.P(i1, l1, 0.015), d = this.P(i0, l1, 0.015); M.quad(a, b, c, d, [1, 1, 1], uv, this.glow(...a, i0)); };
    q(0, 1, -w + 0.4, w - 0.4, [0, 0, 1, 1]); const gm = this.surface({ p: { map: line, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 } }); const uv = M.u; uv.splice(0, 8, 0, 0, 0, 1, 1, 1, 1, 0); this.add(M.geometry(), gm);
    const G = new Mesher(), wh = [0.8, 0.8, 0.78]; for (let k = 0; k < 6; k++) { const s = k % 2 ? 1 : -1, i = -(12 + k * 8) / t.step, [x, , z] = this.P(Math.round(i), s * 2.3 - 0), a = Math.round(i), put = (l0, l1, d0, d1) => { const T = [t.TX[t.idx(a)], t.TZ[t.idx(a)]], y = t.Y[t.idx(a)] + 0.012, f = (l, d) => [x + T[1] * l + T[0] * d, y, z - T[0] * l + T[1] * d]; G.quad(f(l0, d0), f(l0, d1), f(l1, d1), f(l1, d0), wh, undefined, this.glow(x, y, z, a)); }; put(-1.15, 1.15, 2.7, 2.85); put(-1.15, -1.02, 1.4, 2.85); put(1.02, 1.15, 1.4, 2.85); }
    this.add(G.geometry(), this.surface({ p: { vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 } }));
    const [x, y, z] = this.P(0, 0), ry = Math.atan2(t.TX[0], t.TZ[0]), S = Math.sin(ry), C = Math.cos(ry), wl = t.WL[0] + 0.9, wr = t.WR[0] + 0.9, B = new Mesher(), dk = lin('#1b1c20'); this.gantry = { x, y, z, ry };
    for (const s of [wl, -wr]) B.box(x + C * s, y - 0.4, z - S * s, 0.45, 7.2, 0.45, ry, dk); const mid = (wl - wr) / 2, span = wl + wr; B.box(x + C * mid, y + 5.4, z - S * mid, span, 1.5, 0.35, ry, dk, true); this.add(B.geometry(), this.surface({ p: { vertexColors: true } }), { cast: true });
    const ban = this.tex(canvas(1024, 96, (g) => { g.fillStyle = '#e0102c'; g.fillRect(0, 0, 1024, 96); g.fillStyle = '#fff'; g.font = "italic 900 84px 'Barlow Condensed',sans-serif"; g.textBaseline = 'middle'; g.textAlign = 'center'; for (const u of [170, 512, 854]) g.fillText('FULL LOCK', u, 52); g.fillStyle = '#14151a'; for (let i = 0; i < 64; i++) { g.fillRect(i * 16, i & 1 ? 0 : 6, 16, 6); g.fillRect(i * 16, i & 1 ? 90 : 84, 16, 6); } }), false, 8), pg = new THREE.PlaneGeometry(span * 0.98, 1.3), bm = this.mat(new THREE.MeshLambertMaterial({ map: ban, emissive: '#fff', emissiveMap: ban, emissiveIntensity: this.night ? 0.8 : 0.15 }));
    for (const f of [1, -1]) { const m = this.add(pg, bm); m.position.set(x + C * mid + S * 0.19 * f, y + 6.15, z - S * mid + C * 0.19 * f); m.rotation.y = f > 0 ? ry : ry + Math.PI; }
    // five start lights hung under the beam, driven by the race
    this.startLamps = []; for (let i = 0; i < 5; i++) { const m = new THREE.MeshBasicMaterial({ color: '#2a0508' }), o = this.add(new THREE.CircleGeometry(0.2, 16), this.mat(m)), a = (i - 2) * 0.6; o.position.set(x + C * a - S * 0.25, y + 5.1, z - S * a - C * 0.25); o.rotation.y = ry + Math.PI; this.startLamps.push(m); }
  }
  setStart(n, go) { this.startLamps.forEach((m, i) => m.color.set(go ? '#18e06a' : i < n ? '#ff2433' : '#2a0508')); }

  buildLamps() {
    if (!this.lamps.length) return; const { e } = this, M = new Mesher(), dk = lin('#3a3c42'), heads = []; this.flares = [];
    for (const l of this.lamps) { M.box(l.bx, l.by - 0.3, l.bz, 0.16, l.y - l.by + 0.25, 0.16, 0, dk); const dx = l.x - l.bx, dz = l.z - l.bz, L = Math.hypot(dx, dz), ry = Math.atan2(dx, dz); M.box((l.x + l.bx) / 2, l.y - 0.02, (l.z + l.bz) / 2, 0.12, 0.12, L + 0.8, ry, dk, true); heads.push([l.x, l.y - 0.05, l.z]); this.flares.push([l.x, l.y - 0.1, l.z, l.c, 1.7]); }
    this.add(M.geometry(), this.surface({ p: { vertexColors: true } }), { recv: false });
  }
  // Soft round glows for lamps, signs and beacons.
  buildFlares() {
    const f = this.flares; if (!f?.length) return; const g = new THREE.BufferGeometry(), p = [], c = [], s = []; for (const [x, y, z, col, z2] of f) { p.push(x, y, z); c.push(...col); s.push(z2); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('size', new THREE.Float32BufferAttribute(s, 1)); g.computeBoundingSphere();
    const m = this.mat(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { H: { value: 800 } }, vertexShader: 'attribute float size; attribute vec3 color; varying vec3 vC; varying float vF, vK; uniform float H; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vC = color; vK = step(size, 6.); vF = clamp(1.-(-mv.z-60.)/420.,.25,1.); gl_Position = projectionMatrix*mv; vec4 n = projectionMatrix*vec4(mv.xyz*(1. - min(.5, size*.75/max(length(mv.xyz), .1))), 1.); gl_Position.z = n.z/n.w*gl_Position.w; gl_PointSize = clamp(size*H*projectionMatrix[1][1]*.5/max(-mv.z,1.), 2., mix(260., 190., vK)); }', fragmentShader: 'varying vec3 vC; varying float vF, vK; void main(){ vec2 d = gl_PointCoord-.5; float r = length(d)*2.; float a = mix(pow(max(0.,1.-r),2.)*.34, pow(max(0.,1.-r),2.4)*.75 + smoothstep(.22,.08,r), vK); gl_FragColor = vec4(vC*a*vF*1.5, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
    const o = new THREE.Points(g, m); o.renderOrder = 5; this.group.add(o); this.flareMat = m;
  }
  finishSolid() { if (this.solid.i.length) this.add(this.solid.geometry(), this.surface({ p: { vertexColors: true } }), { cast: !this.night }); this.solid = null; this.buildFlares(); this.after?.(); }

  // ---------- things in the air ----------
  buildAir() {
    const k = this.e.air; if (!k) return; const N = Math.round((k === 'snow' ? 900 : k === 'petals' ? 260 : 160) * (this.q.air ?? 1)), g = new THREE.BufferGeometry(), p = [], r = rng(3); for (let i = 0; i < N; i++) p.push(r(), r(), r()); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const S = { snow: { col: '#ffffff', size: 0.075, fall: 2.1, wind: 1.6, a: 0.9 }, petals: { col: '#ffc4d6', size: 0.085, fall: 0.8, wind: 1.3, a: 0.95 }, dust: { col: '#ffd9b0', size: 0.05, fall: 0.08, wind: 2.6, a: 0.35 } }[k];
    const m = this.mat(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, eye: { value: new THREE.Vector3() }, H: { value: 800 }, col: { value: new THREE.Color(S.col) } }, vertexShader: `uniform float t, H; uniform vec3 eye; varying float vA, vR; void main(){ vec3 B = vec3(44., 18., 44.); vec3 q = position*B; q.y -= t*${S.fall.toFixed(2)}*(.6+position.x); q.x += t*${S.wind.toFixed(2)}*(.5+position.z) + sin(t*1.3+position.y*40.)*.6; q.z += cos(t*1.1+position.x*40.)*.6; q = mod(q - eye + B*.5, B) - B*.5 + eye; vec4 mv = viewMatrix*vec4(q,1.); float d = -mv.z; vA = smoothstep(.6,2.5,d)*(1.-smoothstep(14.,22.,d)); vR = position.x*40.+t*3.*(position.y-.5); gl_Position = projectionMatrix*mv; gl_PointSize = clamp(${S.size}*H*projectionMatrix[1][1]*.5/max(d,.5)*(.6+position.z), 1.5, 40.); }`,
      fragmentShader: k === 'petals' ? `varying float vA, vR; uniform vec3 col; void main(){ vec2 d = gl_PointCoord-.5; float c=cos(vR), s=sin(vR); d = mat2(c,-s,s,c)*d; d.x *= 1.7+.8*sin(vR*2.); if (length(d)>.42) discard; gl_FragColor = vec4(col*(.85+.3*d.y), vA*${S.a});\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` : `varying float vA, vR; uniform vec3 col; void main(){ float r = length(gl_PointCoord-.5)*2.; gl_FragColor = vec4(col, vA*${S.a}*smoothstep(1.,.35,r));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
    const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 6; this.group.add(o); this.air = m;
  }

  // Metres from a spot to the nearest barrier.
  gap(x, z) { const q = this.nearest(x, z); return q.d - Math.max(this.track.WL[q.i], this.track.WR[q.i]); }
  // True when a spot is clear of every part of the road.
  clear(x, z, r) { return this.gap(x, z) > r; }
  // Random spots beside the road: near..far metres outside the barrier.
  scatter(n, near, far, pad = 1, pow = 1.6) { const { track: t, rnd: r } = this, out = []; for (let k = 0; k < n * 3 && out.length < n; k++) { const i = Math.floor(r() * t.n), s = r() < 0.5 ? 1 : -1, b = s > 0 ? t.WL[i] : t.WR[i], lat = b + near + Math.pow(r(), pow) * (far - near), [x, , z] = this.P(i, s * lat); if (this.clear(x, z, Math.min(near, lat - b) * 0.9 - pad * 0 )) out.push({ x, z, y: this.heightAt(x, z), i, s, lat }); } return out; }

  update(dt, cam, focus, H = 800) {
    this.t += dt; if (this.air) { this.air.uniforms.t.value = this.t % 3600; this.air.uniforms.eye.value.copy(cam.position); this.air.uniforms.H.value = H; } if (this.flareMat) this.flareMat.uniforms.H.value = H;
    const f = focus ?? cam.position, S = this.sun; let fx = f.x, fz = f.z; if (this.shR) { const tx = this.shR * 2 / S.shadow.mapSize.x * 4; fx = Math.round(fx / tx) * tx; fz = Math.round(fz / tx) * tx; } S.target.position.set(fx, f.y, fz); S.position.copy(S.target.position).addScaledVector(this.sunDir, 130); S.target.updateMatrixWorld();
    if (this.pl) { let a = null, b = null, da = 1e9, db = 1e9; for (const l of this.lamps) { const d = (l.x - f.x) ** 2 + (l.z - f.z) ** 2; if (d < da) { b = a; db = da; a = l; da = d; } else if (d < db) { b = l; db = d; } } [[a, da], [b, db]].forEach(([l, d], k) => { if (!l) return; this.pl[k].position.set(l.x, l.y - 0.4, l.z); this.pl[k].intensity = 210 * smooth(26 * 26, 12 * 12, d); }); }
    if (this.streaks) this.pickLights(cam);
    if (this.anim) for (const f of this.anim) f(this.t); this.tick?.(dt);
  }
  // The brightest lamps and signs near the camera shine on the wet road.
  pickLights(cam) {
    const F = this.flares; if (!F?.length) return; const U = this.streaks, C = cam.position, D = this.look ??= new THREE.Vector3(), N = U.lP.value.length, best = this.best ??= []; cam.getWorldDirection(D); best.length = 0;
    for (const f of F) { if (f[1] - C.y > 26 || f[4] < 1.2) continue; const dx = f[0] - C.x, dy = f[1] - C.y, dz = f[2] - C.z, fw = dx * D.x + dz * D.z; if (fw < -14) continue; const d2 = dx * dx + dy * dy + dz * dz, v = (f[4] > 6 ? 16 : 26) / (d2 + 60); if (best.length < N + 1 || v > best[N][0]) { let k = Math.min(best.length, N); while (k > 0 && best[k - 1][0] < v) { best[k] = best[k - 1]; k--; } best[k] = [v, f]; if (best.length > N + 1) best.length = N + 1; } }
    const cut = best[N]?.[0] ?? 0; for (let k = 0; k < N; k++) { const b = best[k]; if (!b) { U.lP.value[k].set(0, 50, 0, 0); continue; } const f = b[1]; U.lP.value[k].set(f[0], f[1], f[2], (f[4] > 6 ? 190 : 620) * smooth(cut, cut * 1.6 + 1e-5, b[0])); U.lC.value[k].set(f[3][0], f[3][1], f[3][2]); }
  }
  dispose() { this.group.removeFromParent(); this.group.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); }); for (const m of this.mats) m.dispose(); for (const t of this.texs) t.dispose(); for (const t of Object.values(this.art)) t.dispose(); for (const p of Object.values(this.plants)) { p.a.dispose(); p.l.dispose(); } this.sky.dispose(); this.sun.shadow.map?.dispose(); }
}
