// Builds a drivable place around a track: ground, road, barriers, lamps, scenery and weather.
import * as THREE from '../vendor/three.module.min.js';
import { clamp, lerp, smooth, rng, TAU, hex2rgb, mix } from './util.js';
import { Sky } from './sky.js';
import { SCENES } from './scenery.js';

// sun: direction towards the light. ground: [colours low..high/steep]. lamp: street light colour, null by day.
export const ENVS = {
  park: { sun: [0.45, 0.62, 0.35], sunC: '#fff0d6', sunI: 3.1, hemi: ['#cfe4f7', '#8b8a80', 1.25], top: '#2a6fbe', mid: '#7fb6e6', low: '#d5e6f0', cloud: 0.55, kind: 'hills', ridge: ['#7f9fb0', '#5d8068', '#4a6b4a'], gnd: '#77796f', fog: ['#cfdfe8', 160, 900], ground: ['#7d9455', '#6b8249', '#a29a7c'], road: 'lot', wall: 'tyre', verge: '#5e6064', flat: 1, exp: 1.0 },
  day: { sun: [-0.5, 0.7, 0.4], sunC: '#fff2dc', sunI: 3.2, hemi: ['#c4defa', '#6d8450', 1.2], top: '#1f68c4', mid: '#74b1ea', low: '#d8e9f3', cloud: 0.5, kind: 'hills', ridge: ['#86a8bd', '#4f7a58', '#3a6238'], gnd: '#5d7a42', fog: ['#cfe1ec', 180, 1000], ground: ['#5f8f3a', '#4d7a30', '#7d7350'], road: 'circuit', wall: 'tyre', verge: 'grass', kerb: ['#d8202c', '#f2f2ee'], amp: 9, exp: 1.0, seed: 8 },
  sakura: { sun: [0.62, 0.42, -0.45], sunC: '#ffd9a8', sunI: 3.3, hemi: ['#cfd9f5', '#8a7a6a', 1.15], top: '#4f7fc4', mid: '#a9c3e8', low: '#ffe3d6', cloud: 0.42, cloudA: '#fff1ea', cloudB: '#d9b7c4', kind: 'hills', ridge: ['#9fb0d0', '#7d8fae', '#5f7a74'], gnd: '#6f7a58', fog: ['#efd9d6', 110, 760], ground: ['#74904a', '#5e7a3c', '#7a6a50'], road: 'touge', wall: 'rail', verge: '#6d6a62', amp: 34, seed: 5, air: 'petals', exp: 1.0 },
  harbor: { sun: [-0.4, 0.6, -0.5], sunC: '#9db8e8', sunI: 1.0, hemi: ['#6a7fb4', '#4a4038', 1.25], top: '#060a18', mid: '#101a33', low: '#3a3546', cloud: 0.35, cloudA: '#39405a', cloudB: '#10162a', stars: 0.7, glow: 0.5, disc: 0.7, kind: 'city', ridge: ['#1a2036', '#141a2c', '#0e1220'], lights: 0.8, gnd: '#12151d', fog: ['#272a3c', 90, 620], ground: ['#3d3f42', '#3a3b3f', '#4a4a4a'], road: 'dock', wet: 0.6, wall: 'jersey', stripe: ['#e8b21a', '#17181a'], verge: '#3c3d41', flat: 1, lamp: '#ffb765', lampGap: 30, lampH: 9, night: 1, exp: 1.15, seed: 12 },
  neon: { sun: [0.3, 0.7, 0.4], sunC: '#b6c0ff', sunI: 0.9, hemi: ['#7c80c4', '#54466e', 1.35], top: '#070816', mid: '#151737', low: '#4b2f5e', cloud: 0.4, cloudA: '#4b3f6b', cloudB: '#14142e', stars: 0.35, glow: 0.4, disc: 0.5, kind: 'city', ridge: ['#231f42', '#1a1833', '#121126'], lights: 1.1, gnd: '#131220', fog: ['#2b2340', 90, 640], ground: ['#2b2c33', '#2a2b32', '#35353d'], road: 'city', wet: 0.75, wall: 'jersey', stripe: ['#d8202c', '#e9e9ea'], verge: '#37383f', flat: 1, lamp: '#ffe2bd', lampGap: 34, lampH: 10, night: 1, exp: 1.15, seed: 21 },
  canyon: { sun: [-0.7, 0.34, 0.35], sunC: '#ffc58a', sunI: 3.6, hemi: ['#b9cdf0', '#a8643c', 1.05], top: '#3568b8', mid: '#9dbbe0', low: '#ffd8ae', cloud: 0.3, cloudA: '#ffe9d2', cloudB: '#d39a86', kind: 'mesa', ridge: ['#b87a5c', '#94543a', '#7a3f2a'], gnd: '#a8683f', fog: ['#f0c9a4', 180, 1150], ground: ['#c07a48', '#a8623a', '#8f4c30'], road: 'desert', wall: 'rail', verge: '#a9744a', amp: 26, seed: 31, air: 'dust', exp: 1.0 },
  snow: { sun: [0.5, 0.36, 0.5], sunC: '#ffe9d6', sunI: 2.5, hemi: ['#d6e4fa', '#c3cedd', 2.15], top: '#5b7fae', mid: '#a7bfd8', low: '#f3ddd2', cloud: 0.62, cloudA: '#ffffff', cloudB: '#a9b6c8', kind: 'hills', ridge: ['#b9c9dd', '#93a9c2', '#6f879c'], gnd: '#d5dee8', fog: ['#dfe3ea', 90, 640], ground: ['#eef4fb', '#dfe9f5', '#b4c2d4'], road: 'snow', wall: 'bank', verge: '#e4eaf2', amp: 18, seed: 44, air: 'snow', exp: 0.95 },
};

const n2 = (() => { const r = rng(77), g = new Float32Array(65536); for (let i = 0; i < 65536; i++) g[i] = r(); return (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, h = y - j, u = f * f * (3 - 2 * f), v = h * h * (3 - 2 * h), a = (p, q) => g[((p & 255) << 8) | (q & 255)]; return lerp(lerp(a(i, j), a(i + 1, j), u), lerp(a(i, j + 1), a(i + 1, j + 1), u), v); }; })();
export const noise = (x, y) => n2(x, y) * 0.55 + n2(x * 2.1 + 9, y * 2.1 + 4) * 0.28 + n2(x * 4.3 + 3, y * 4.3 + 8) * 0.17;
const srgb = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
export const lin = (h) => hex2rgb(h).map((v) => srgb(v / 255));
export const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
export const texture = (c, rep = false, an = 4) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = an; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
export const speckle = (g, w, h, amt, seed = 1, tint = 1) => { const im = g.getImageData(0, 0, w, h), d = im.data, r = rng(seed); for (let i = 0; i < d.length; i += 4) { const v = (r() + r() - 1) * amt; d[i] += v; d[i + 1] += v * tint; d[i + 2] += v * tint; } g.putImageData(im, 0, 0); };

// Adds baked street-light pools: a per-vertex light colour multiplied by the surface colour.
export const lit = (m, on) => { if (on) m.onBeforeCompile = (s) => { s.vertexShader = 'attribute vec3 lamp; varying vec3 vLamp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLamp = lamp;'); s.fragmentShader = 'varying vec3 vLamp;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vLamp * diffuseColor.rgb;'); }; return m; };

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

// ---------- road surface ----------
const ROADS = {
  touge: { base: '#4b4c4f', wear: 0.16, edge: '#e9e6de', mid: ['#e6b53a', 0.13, 'solid'] },
  circuit: { base: '#4a4b4f', wear: 0.2, edge: '#f0efea' },
  lot: { base: '#56575a', wear: 0.1, edge: '#f0efea', bays: 1 },
  dock: { base: '#46474a', wear: 0.18, edge: '#e6b53a', slabs: 1 },
  city: { base: '#3d3e43', wear: 0.14, edge: '#f0efea', mid: ['#f0efea', 0.16, 'lanes'] },
  desert: { base: '#5c5754', wear: 0.18, edge: '#f0ece2', mid: ['#e8ac30', 0.15, 'dash'] },
  snow: { base: '#d3dbe6', wear: 0.0, edge: null, ice: 1 },
};
function roadCanvas(style, w) {
  const R = ROADS[style], W = 512, H = 1024, px = W / (2 * w), LEN = 24, py = H / LEN;
  return canvas(W, H, (g) => {
    g.fillStyle = R.base; g.fillRect(0, 0, W, H); const r = rng(style.length * 7 + 3);
    for (let i = 0; i < 70; i++) { const x = r() * W, y = r() * H, a = 30 + r() * 120, gr = g.createRadialGradient(x, y, 0, x, y, a), dk = r() < 0.5; for (const o of [0, -H, H]) { g.save(); g.translate(0, o); gr.addColorStop?.(0, dk ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.035)'); g.fillStyle = gr; g.fillRect(x - a, y - a, a * 2, a * 2); g.restore(); break; } }
    if (R.wear) for (const x of [0.2, 0.36, 0.64, 0.8]) { const gr = g.createLinearGradient((x - 0.07) * W, 0, (x + 0.07) * W, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, `rgba(0,0,0,${R.wear})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
    if (R.slabs) { g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3; for (let y = 0; y < H; y += H / 4) { g.beginPath(); g.moveTo(0, y + 2); g.lineTo(W, y + 2); g.stroke(); } for (const x of [0.33, 0.66]) { g.beginPath(); g.moveTo(x * W, 0); g.lineTo(x * W, H); g.stroke(); } }
    if (R.ice) { for (const x of [0.24, 0.4, 0.6, 0.76]) { const gr = g.createLinearGradient((x - 0.05) * W, 0, (x + 0.05) * W, 0); gr.addColorStop(0, 'rgba(120,140,170,0)'); gr.addColorStop(0.5, 'rgba(110,130,160,.42)'); gr.addColorStop(1, 'rgba(120,140,170,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); } for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.12})`; g.beginPath(); g.ellipse(r() * W, r() * H, 6 + r() * 26, 4 + r() * 20, r() * 3, 0, TAU); g.fill(); } }
    else { g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 1.4; for (let i = 0; i < 9; i++) { let x = r() * W, y = r() * H * 0.8; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) { x += (r() - 0.5) * 34; y += r() * 22; g.lineTo(x, y); } g.stroke(); } }
    speckle(g, W, H, R.ice ? 9 : 19, 5);
    const line = (x, wd, col, y0 = 0, y1 = H, a = 0.92) => { g.globalAlpha = a; g.fillStyle = col; g.fillRect(x - wd * px / 2, y0, wd * px, y1 - y0); g.globalAlpha = 1; };
    if (R.edge) { line(0.32 * px, 0.14, R.edge); line(W - 0.32 * px, 0.14, R.edge); }
    if (R.mid) { const [c, wd, kind] = R.mid; if (kind === 'solid') line(W / 2, wd, c); else if (kind === 'dash') for (let k = 0; k < 2; k++) line(W / 2, wd, c, k * 12 * py, (k * 12 + 5) * py); else for (const x of [1 / 3, 2 / 3]) for (let k = 0; k < 2; k++) line(x * W, wd, c, k * 12 * py, (k * 12 + 6) * py); }
    // scuff the paint a little
    if (R.edge) { g.globalAlpha = 0.5; for (let i = 0; i < 240; i++) { g.fillStyle = R.base; g.fillRect(r() * W, r() * H, 1 + r() * 5, 1 + r() * 3); } g.globalAlpha = 1; }
  });
}

export class World {
  constructor(track, renderer, q = {}) {
    this.track = track; this.q = { shadows: true, trees: 1, std: true, ...q }; const e = this.e = ENVS[track.def.env]; this.group = new THREE.Group(); this.mats = []; this.texs = []; this.t = 0; this.rnd = rng(track.n * 13 + 7);
    this.sky = new Sky(renderer, e, q.sky ?? 2048); this.group.add(this.sky.dome); this.env = this.sky.env.texture; this.fog = new THREE.Fog(e.fog[0], e.fog[1], e.fog[2]); this.exposure = e.exp ?? 1; this.envI = e.night ? 2.2 : 0.9; this.night = !!e.night;
    const sun = this.sun = new THREE.DirectionalLight(e.sunC, e.sunI), hemi = new THREE.HemisphereLight(e.hemi[0], e.hemi[1], e.hemi[2]); this.sunDir = new THREE.Vector3(...e.sun).normalize(); this.group.add(sun, sun.target, hemi);
    if (this.q.shadows && !this.night) { sun.castShadow = true; const s = sun.shadow, R = 42; s.mapSize.set(this.q.shadowMap ?? 1024, this.q.shadowMap ?? 1024); Object.assign(s.camera, { left: -R, right: R, top: R, bottom: -R, near: 10, far: 260 }); s.bias = -0.0006; s.normalBias = 0.05; this.shR = R; }
    this.placeLamps(); this.buildRoad(); this.buildGround(); this.buildVerge(); this.buildWalls(); this.buildSigns(); this.buildStart(); this.buildLamps(); this.solid = new Mesher(); SCENES[track.def.env]?.(this); this.finishSolid(); this.buildAir();
    if (this.night) { this.pl = [0, 1].map(() => { const l = new THREE.PointLight(e.lamp, 0, 30, 1.6); this.group.add(l); return l; }); }
    this.group.traverse((o) => { if (o.isMesh || o.isPoints) { o.matrixAutoUpdate = false; o.updateMatrix(); } }); this.sky.dome.matrixAutoUpdate = false;
  }
  tex(c, rep, an) { const t = texture(c, rep, an); this.texs.push(t); return t; }
  mat(m) { this.mats.push(m); return m; }
  add(geo, mat, o = {}) { const m = new THREE.Mesh(geo, mat); m.castShadow = !!o.cast; m.receiveShadow = o.recv !== false; if (o.order) m.renderOrder = o.order; this.group.add(m); return m; }
  surface(o = {}) { return this.mat(lit(this.q.std && o.std ? new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o.p }) : new THREE.MeshLambertMaterial(plain(o.p)), this.night)); }
  P(i, lat, dy = 0) { const t = this.track; i = t.idx(i); return [t.X[i] + t.TZ[i] * lat, t.Y[i] + dy, t.Z[i] - t.TX[i] * lat]; }

  // ---------- street lights ----------
  placeLamps() {
    const { track: t, e } = this; this.lamps = []; this.lampIx = null; if (!e.lamp) return; const step = Math.round(e.lampGap / t.step), col = lin(e.lamp); let k = 0;
    for (let i = 4; i < t.n - 3; i += step, k++) { const side = k % 2 ? 1 : -1, edge = side > 0 ? t.WL[i] : t.WR[i], [x, y, z] = this.P(i, side * (edge - 1.4)), b = this.P(i, side * (edge + 0.55)); this.lamps.push({ i, side, x, y: y + e.lampH, z, bx: b[0], by: b[1], bz: b[2], c: col, I: 5.5 }); }
    this.lampIx = Array.from({ length: t.n }, () => []); const R = Math.round(34 / t.step); for (const l of this.lamps) for (let j = -R; j <= R; j++) this.lampIx[t.idx(l.i + j)].push(l);
  }
  glow(x, y, z, i) { if (!this.lampIx) return null; const o = [0, 0, 0]; for (const l of this.lampIx[this.track.idx(Math.round(i) || 0)]) { const dx = l.x - x, dy = l.y - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz, k = l.I * dy * dy / (d2 * Math.sqrt(d2)) * 5.2 / (1 + d2 * 0.004); o[0] += l.c[0] * k; o[1] += l.c[1] * k; o[2] += l.c[2] * k; } const b = this.extraGlow; if (b) for (const l of b) { const dx = l.x - x, dy = l.y - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > 900) continue; const k = l.I / (6 + d2); o[0] += l.c[0] * k; o[1] += l.c[1] * k; o[2] += l.c[2] * k; } return o; }

  // Sweeps a cross-section along the lap. prof(i) → [[lateral, height], ...]; uv(i, j, k, s) → [u, v]; col(i, j) → rgb.
  sweep(prof, mat, { uv = () => [0, 0], col = () => [1, 1, 1], skip, chunk = 90, cast = false, recv = true, from = 0, to = this.track.n, order, hard } = {}) {
    const t = this.track, out = [];
    for (let a = from; a < to; a += chunk) {
      const M = new Mesher(), b = Math.min(to, a + chunk); let prev = null;
      for (let i = a; i <= b; i++) {
        if (skip?.(t.idx(i))) { prev = null; continue; } const pr = prof(t.idx(i)), row = []; const q = t.idx(i), T = [t.TX[q], t.SL[q], t.TZ[q]], s = i * t.step;
        for (let j = 0; j < pr.length - 1; j++) {
          const A = this.P(i, pr[j][0], pr[j][1]), B = this.P(i, pr[j + 1][0], pr[j + 1][1]), e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], n = [T[1] * e[2] - T[2] * e[1], T[2] * e[0] - T[0] * e[2], T[0] * e[1] - T[1] * e[0]], l = Math.hypot(...n) || 1, c = col(q, j, i), u0 = uv(q, j, 0, s), u1 = uv(q, j, 1, s);
          const put = (k) => [M.v(...A, n[0] / l, n[1] / l, n[2] / l, ...u0, k, this.glow(...A, q)), M.v(...B, n[0] / l, n[1] / l, n[2] / l, ...u1, k, this.glow(...B, q))];
          if (hard) { const end = prev ? put(prev[j].c) : null; if (end) M.i.push(prev[j][0], end[0], prev[j][1], prev[j][1], end[0], end[1]); } const a = put(c); a.c = c; row.push(a);
        }
        if (prev && !hard) row.forEach(([p, r], j) => { const [p0, r0] = prev[j]; M.i.push(p0, p, r0, r0, p, r); }); prev = row;
      }
      if (M.i.length) out.push(this.add(M.geometry(), mat, { cast, recv, order }));
    }
    return out;
  }

  buildRoad() {
    const { track: t, e } = this, w = t.w, map = this.tex(roadCanvas(e.road, w), true, 8), wet = e.wet ?? 0; map.repeat.set(1, 1);
    const m = this.surface({ std: true, p: { map, vertexColors: true, roughness: wet ? lerp(0.62, 0.34, wet) : e.road === 'snow' ? 0.55 : 0.86, envMapIntensity: wet ? 0.9 : 0.35 } }); this.roadMat = m;
    const L = [-1, -0.62, -0.25, 0.25, 0.62, 1], tint = (i) => { const v = 0.94 + noise(i * 0.05, 3) * 0.14; return [v, v, v]; };
    // darker rubbered-in line through the bends
    this.sweep((i) => L.map((k) => [k * t.HL[i], 0]), m, { uv: (i, j, k, s) => [(L[j + k] + 1) / 2, s / 24], col: (i, j) => { const b = tint(i)[0], r = Math.abs(t.K[i]) > 0.008 && e.road !== 'snow' ? 0.9 : 1; return [b * r, b * r, b * r]; } });
  }

  // ---------- ground ----------
  buildGround() {
    const { track: t, e } = this, pad = e.flat ? 170 : 150, x0 = Math.min(...t.X) - pad, x1 = Math.max(...t.X) + pad, z0 = Math.min(...t.Z) - pad, z1 = Math.max(...t.Z) + pad; this.bounds = [x0, z0, x1, z1];
    if (e.flat) { this.heightAt = () => -0.07; const cell = this.night ? 7 : 40; return this.grid(x0, z0, x1, z1, cell, (x, z) => -0.07, true); }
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
    const { e, night } = this, nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell), G = e.ground.map(lin), hs = new Float32Array((nx + 1) * (nz + 1)), ix = (i, j) => j * (nx + 1) + i;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) hs[ix(i, j)] = H(x0 + i * cell, z0 + j * cell);
    const detail = this.tex(canvas(256, 256, (g, w, h) => { g.fillStyle = '#c9c9c9'; g.fillRect(0, 0, w, h); const r = rng(4); for (let i = 0; i < 900; i++) { const v = 150 + r() * 105 | 0; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.beginPath(); g.ellipse(r() * w, r() * h, 1 + r() * 7, 1 + r() * 4, r() * 3, 0, TAU); g.fill(); } speckle(g, w, h, 60, 9); if (flat && night) { g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 2; g.strokeRect(0, 0, w, h); } }), true, 4);
    const mat = this.surface({ p: { map: detail, vertexColors: true } }), CH = 24;
    for (let cj = 0; cj < nz; cj += CH) for (let ci = 0; ci < nx; ci += CH) {
      const M = new Mesher(), ei = Math.min(nx, ci + CH), ej = Math.min(nz, cj + CH), W = ei - ci + 1;
      for (let j = cj; j <= ej; j++) for (let i = ci; i <= ei; i++) {
        const x = x0 + i * cell, z = z0 + j * cell, h = hs[ix(i, j)], hx = hs[ix(Math.min(nx, i + 1), j)] - hs[ix(Math.max(0, i - 1), j)], hz = hs[ix(i, Math.min(nz, j + 1))] - hs[ix(i, Math.max(0, j - 1))], l = Math.hypot(hx, 2 * cell, hz), ny = 2 * cell / l;
        const m = noise(x * 0.03 + 5, z * 0.03), st = smooth(0.94, 0.8, ny); let c = [0, 1, 2].map((k) => lerp(lerp(G[0][k], G[1][k], m), G[2][k], st) * (0.82 + noise(x * 0.11, z * 0.11) * 0.36)); if (e.road === 'desert') { const s = 0.88 + 0.16 * Math.sin(h * 1.3 + noise(x * 0.02, z * 0.02) * 5); c = c.map((v) => v * s); }
        M.v(x, h, z, -hx / l, ny, -hz / l, x / 9, z / 9, c, night ? this.glow(x, h, z, this.nearest(x, z).i) : null);
      }
      for (let j = 0; j < ej - cj; j++) for (let i = 0; i < ei - ci; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; M.i.push(a, c, b, b, c, d); }
      this.add(M.geometry(), mat, { recv: !flat || !night });
    }
  }

  // ---------- strip between road and barrier ----------
  buildVerge() {
    const { track: t, e } = this, grass = e.verge === 'grass', c = lin(grass ? e.ground[0] : e.verge), m = this.surface({ p: { vertexColors: true } }), n = (i, k) => { const v = 0.82 + noise(i * 0.3 + k * 7, k * 3) * 0.36; return c.map((q) => q * v); };
    for (const s of [1, -1]) { const f = (i) => { const w = t.HL[i], b = s > 0 ? t.WL[i] : t.WR[i], p = [[w - 0.04, -0.012], [lerp(w, b, 0.5), -0.03], [b + 0.8, -0.05], [b + 2.4, -0.5]]; return s > 0 ? p : p.map(([a, h]) => [-a, h]).reverse(); }; this.sweep(f, m, { col: (i, j) => n(i, j) }); }
    if (e.kerb) { const A = e.kerb.map(lin), k = this.surface({ p: { vertexColors: true } }), on = new Uint8Array(t.n); for (let i = 0; i < t.n; i++) if (Math.abs(t.K[i]) > 1 / 110) for (let j = -7; j <= 7; j++) on[t.idx(i + j)] = 1; for (const s of [1, -1]) this.sweep((i) => { const w = t.HL[i], p = [[w - 0.12, 0.004], [w + 0.3, 0.05], [w + 0.95, 0.03], [w + 1.0, -0.06]]; return s > 0 ? p : p.map(([a, h]) => [-a, h]).reverse(); }, k, { hard: true, col: (q, j, i) => A[i & 1], skip: (i) => !on[i] }); }
  }

  // ---------- barriers ----------
  buildWalls() {
    const { track: t, e } = this, kind = e.wall, near = new Uint8Array(t.n); for (const c of t.corners) { const N = t.idx(c.i1 - c.i0); for (let j = -10; j < N + 4; j++) near[t.idx(c.i0 + j)] = c.dir > 0 ? 2 : 1; }
    const side = (s, prof, mat, o) => this.sweep((i) => { const b = s > 0 ? t.WL[i] : t.WR[i], p = prof(i); return s > 0 ? p.map(([a, h]) => [b + a, h]) : p.map(([a, h]) => [-b - a, h]).reverse(); }, mat, { cast: true, ...o });
    if (kind === 'rail') {
      const m = this.surface({ std: true, p: { vertexColors: true, roughness: 0.5, metalness: 0.35, side: THREE.DoubleSide, envMapIntensity: 0.6 } }), W = lin('#d9dadb'), D = lin('#a9acb0');
      for (const s of [1, -1]) side(s, () => [[0.05, 0.36], [0, 0.42], [0.07, 0.5], [0.07, 0.56], [0, 0.64], [0.05, 0.7]], m, { col: (i, j) => (j === 2 ? D : W) }); const p = []; for (let i = 0; i < t.n; i += 2) for (const s of [1, -1]) p.push([i, s * ((s > 0 ? t.WL[i] : t.WR[i]) + 0.13)]); this.posts(p, 0.1, 0.72, '#8f9296');
    } else if (kind === 'jersey') {
      const m = this.surface({ p: { vertexColors: true, side: THREE.DoubleSide } }), A = lin('#a5a5a8'), B = lin('#8b8b90'), S = e.stripe.map(lin); for (const s of [1, -1]) side(s, () => [[-0.05, 0], [0.12, 0.28], [0.2, 0.86], [0.42, 0.86], [0.5, 0]], m, { hard: true, col: (q, j, i) => { const c = near[q] === (s > 0 ? 1 : 2) && j <= 1; return c ? S[(i >> 1) & 1] : j === 0 ? B : A; } });
    } else if (kind === 'tyre') {
      const tx = this.tex(canvas(128, 128, (g) => { g.fillStyle = '#0d0d0f'; g.fillRect(0, 0, 128, 128); for (let k = 0; k < 3; k++) for (let i = 0; i < 2; i++) { const x = 32 + i * 64, y = 21 + k * 42.6; g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x - 30, y - 19, 60, 38, 12); g.fill(); g.fillStyle = 'rgba(0,0,0,.28)'; for (let q = 0; q < 6; q++) g.fillRect(x - 28 + q * 10, y - 19, 3, 38); } }), true, 4), m = this.surface({ p: { map: tx, vertexColors: true, side: THREE.DoubleSide } }), K = lin('#2a2b2e'), R = lin('#c8202a'), W = lin('#e9e9e6');
      for (const s of [1, -1]) side(s, () => [[0, -0.05], [0, 0.92], [0.7, 0.92], [0.7, -0.05]], m, { hard: true, uv: (i, j, k, s2) => [s2 / 1.3, k ? 1 : 0], col: (q, j, i) => (near[q] === (s > 0 ? 1 : 2) ? ((i >> 2) & 1 ? R : W) : K) });
    } else if (kind === 'bank') {
      const m = this.surface({ p: { vertexColors: true, side: THREE.DoubleSide } }), h = (i, k) => 0.7 + noise(i * 0.35, k) * 1.1; for (const s of [1, -1]) side(s, (i) => [[-0.35, -0.02], [0.05, h(i, s) * 0.55], [0.5, h(i, s)], [1.4, h(i, s) * 1.06], [2.6, h(i, s) * 0.6], [4, -0.3]], m, { col: (i, j) => { const v = 0.88 + noise(i * 0.4, j) * 0.14; return [0.8 * v, 0.86 * v, 0.95 * v]; } });
      const p = []; for (let i = 0; i < t.n; i += 9) for (const s of [1, -1]) p.push([i, s * ((s > 0 ? t.WL[i] : t.WR[i]) + 0.7)]); this.posts(p, 0.06, 2.6, '#d8202c');
    }
  }
  posts(list, w, h, col) { const g = new THREE.BoxGeometry(w, h, w); g.translate(0, h / 2 - 0.05, 0); this.instances(g, this.mat(new THREE.MeshLambertMaterial({ color: col })), list.map(([i, lat]) => { const [x, y, z] = this.P(i, lat); return [x, y, z, 0, 1]; }), { cast: false }); }
  // list: [x, y, z, turn, scale | [sx, sy, sz], colour?]
  instances(geo, mat, list, { cast = false, recv = false, chunk = 0 } = {}) {
    if (!list.length) return null; if (chunk) { const by = new Map(); for (const l of list) { const k = Math.floor(l[0] / chunk) + ',' + Math.floor(l[2] / chunk); if (!by.has(k)) by.set(k, []); by.get(k).push(l); } for (const l of by.values()) this.instances(geo, mat, l, { cast, recv }); return null; }
    const m = new THREE.InstancedMesh(geo, mat, list.length), d = new THREE.Object3D(), c = new THREE.Color(); list.forEach(([x, y, z, r, s, col], i) => { d.position.set(x, y, z); d.rotation.set(0, r, 0); if (Array.isArray(s)) d.scale.set(...s); else d.scale.setScalar(s); d.updateMatrix(); m.setMatrixAt(i, d.matrix); if (col) m.setColorAt(i, Array.isArray(col) ? c.setRGB(...col) : c.set(col)); });
    m.castShadow = cast; m.receiveShadow = recv; m.computeBoundingSphere(); this.group.add(m); return m;
  }

  // Arrow boards round the outside of tight bends.
  buildSigns() {
    const { track: t, e } = this, jp = ['touge', 'city', 'dock', 'snow'].includes(e.road), A = jp ? ['#f3c21b', '#141416'] : ['#f4f4f0', '#d11f2b'];
    const board = this.tex(canvas(128, 128, (g) => { g.fillStyle = A[0]; g.fillRect(0, 0, 128, 128); g.fillStyle = A[1]; for (const x of [12, 66]) { g.beginPath(); g.moveTo(x, 8); g.lineTo(x + 24, 8); g.lineTo(x + 52, 64); g.lineTo(x + 24, 120); g.lineTo(x, 120); g.lineTo(x + 28, 64); g.fill(); } })), geo = (f) => { const g = new THREE.PlaneGeometry(1.15, 1.0); g.translate(0, 1.35, 0); if (f) for (let i = 0; i < 4; i++) g.attributes.uv.setX(i, 1 - g.attributes.uv.getX(i)); return g; };
    const L = [], R = [], P = []; for (const c of t.corners) { if (c.R > 62 || c.turn < 0.6) continue; const N = t.idx(c.i1 - c.i0), st = Math.max(3, Math.round(8.5 / t.step)); for (let j = 1; j < N + 2; j += st) { const i = t.idx(c.i0 + j), s = -c.dir, b = (s > 0 ? t.WL[i] : t.WR[i]) + 0.45, [x, y, z] = this.P(i, s * b), face = Math.atan2(-t.TX[i], -t.TZ[i]) + c.dir * 0.55; (c.dir > 0 ? L : R).push([x, y, z, face, 1]); P.push([i, s * (b + 0.06)]); } }
    // glows a little at night so the bend reads early
    const m = this.mat(new THREE.MeshLambertMaterial({ map: board, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: board, emissiveIntensity: this.night ? 0.55 : 0.12 })); this.instances(geo(true), m, L, { cast: true }); this.instances(geo(false), m, R, { cast: true }); this.posts(P, 0.07, 1.8, '#77797d');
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
    for (const l of this.lamps) { M.box(l.bx, l.by - 0.3, l.bz, 0.16, e.lampH + 0.25, 0.16, 0, dk); const dx = l.x - l.bx, dz = l.z - l.bz, L = Math.hypot(dx, dz), ry = Math.atan2(dx, dz); M.box((l.x + l.bx) / 2, l.y - 0.02, (l.z + l.bz) / 2, 0.12, 0.12, L + 0.8, ry, dk, true); heads.push([l.x, l.y - 0.05, l.z]); this.flares.push([l.x, l.y - 0.1, l.z, l.c, 1.7]); }
    this.add(M.geometry(), this.surface({ p: { vertexColors: true } }), { recv: false });
  }
  // Soft round glows for lamps, signs and beacons.
  buildFlares() {
    const f = this.flares; if (!f?.length) return; const g = new THREE.BufferGeometry(), p = [], c = [], s = []; for (const [x, y, z, col, z2] of f) { p.push(x, y, z); c.push(...col); s.push(z2); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('size', new THREE.Float32BufferAttribute(s, 1)); g.computeBoundingSphere();
    const m = this.mat(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { H: { value: 800 } }, vertexShader: 'attribute float size; attribute vec3 color; varying vec3 vC; varying float vF; uniform float H; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vC = color; vF = clamp(1.-(-mv.z-60.)/420.,.25,1.); gl_Position = projectionMatrix*mv; gl_PointSize = clamp(size*H*projectionMatrix[1][1]*.5/max(-mv.z,1.), 2., 190.); }', fragmentShader: 'varying vec3 vC; varying float vF; void main(){ vec2 d = gl_PointCoord-.5; float r = length(d)*2.; float a = pow(max(0.,1.-r),2.4)*.75 + smoothstep(.22,.08,r); gl_FragColor = vec4(vC*a*vF*1.5, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
    const o = new THREE.Points(g, m); o.renderOrder = 5; this.group.add(o); this.flareMat = m;
  }
  finishSolid() { if (this.solid.i.length) this.add(this.solid.geometry(), this.surface({ p: { vertexColors: true } }), { cast: !this.night }); this.solid = null; this.buildFlares(); }

  // ---------- things in the air ----------
  buildAir() {
    const k = this.e.air; if (!k) return; const N = Math.round((k === 'snow' ? 900 : k === 'petals' ? 260 : 160) * (this.q.air ?? 1)), g = new THREE.BufferGeometry(), p = [], r = rng(3); for (let i = 0; i < N; i++) p.push(r(), r(), r()); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const S = { snow: { col: '#ffffff', size: 0.075, fall: 2.1, wind: 1.6, a: 0.9 }, petals: { col: '#ffc4d6', size: 0.085, fall: 0.8, wind: 1.3, a: 0.95 }, dust: { col: '#ffd9b0', size: 0.05, fall: 0.08, wind: 2.6, a: 0.35 } }[k];
    const m = this.mat(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, eye: { value: new THREE.Vector3() }, H: { value: 800 }, col: { value: new THREE.Color(S.col) } }, vertexShader: `uniform float t, H; uniform vec3 eye; varying float vA, vR; void main(){ vec3 B = vec3(44., 18., 44.); vec3 q = position*B; q.y -= t*${S.fall.toFixed(2)}*(.6+position.x); q.x += t*${S.wind.toFixed(2)}*(.5+position.z) + sin(t*1.3+position.y*40.)*.6; q.z += cos(t*1.1+position.x*40.)*.6; q = mod(q - eye + B*.5, B) - B*.5 + eye; vec4 mv = viewMatrix*vec4(q,1.); float d = -mv.z; vA = smoothstep(.6,2.5,d)*(1.-smoothstep(14.,22.,d)); vR = position.x*40.+t*3.*(position.y-.5); gl_Position = projectionMatrix*mv; gl_PointSize = clamp(${S.size}*H*projectionMatrix[1][1]*.5/max(d,.5)*(.6+position.z), 1.5, 40.); }`,
      fragmentShader: k === 'petals' ? `varying float vA, vR; uniform vec3 col; void main(){ vec2 d = gl_PointCoord-.5; float c=cos(vR), s=sin(vR); d = mat2(c,-s,s,c)*d; d.x *= 1.7+.8*sin(vR*2.); if (length(d)>.42) discard; gl_FragColor = vec4(col*(.85+.3*d.y), vA*${S.a});\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` : `varying float vA, vR; uniform vec3 col; void main(){ float r = length(gl_PointCoord-.5)*2.; gl_FragColor = vec4(col, vA*${S.a}*smoothstep(1.,.35,r));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
    const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 6; this.group.add(o); this.air = m;
  }

  // True when a spot is clear of every part of the road.
  clear(x, z, r) { const q = this.nearest(x, z); return q.d > Math.max(this.track.WL[q.i], this.track.WR[q.i]) + r; }
  // Random spots beside the road: near..far metres outside the barrier.
  scatter(n, near, far, pad = 1, pow = 1.6) { const { track: t, rnd: r } = this, out = []; for (let k = 0; k < n * 3 && out.length < n; k++) { const i = Math.floor(r() * t.n), s = r() < 0.5 ? 1 : -1, b = s > 0 ? t.WL[i] : t.WR[i], lat = b + near + Math.pow(r(), pow) * (far - near), [x, , z] = this.P(i, s * lat); if (this.clear(x, z, Math.min(near, lat - b) * 0.9 - pad * 0 )) out.push({ x, z, y: this.heightAt(x, z), i, s, lat }); } return out; }

  update(dt, cam, focus, H = 800) {
    this.t += dt; if (this.air) { this.air.uniforms.t.value = this.t % 3600; this.air.uniforms.eye.value.copy(cam.position); this.air.uniforms.H.value = H; } if (this.flareMat) this.flareMat.uniforms.H.value = H;
    const f = focus ?? cam.position, S = this.sun; let fx = f.x, fz = f.z; if (this.shR) { const tx = this.shR * 2 / S.shadow.mapSize.x * 4; fx = Math.round(fx / tx) * tx; fz = Math.round(fz / tx) * tx; } S.target.position.set(fx, f.y, fz); S.position.copy(S.target.position).addScaledVector(this.sunDir, 130); S.target.updateMatrixWorld();
    if (this.pl) { let a = null, b = null, da = 1e9, db = 1e9; for (const l of this.lamps) { const d = (l.x - f.x) ** 2 + (l.z - f.z) ** 2; if (d < da) { b = a; db = da; a = l; da = d; } else if (d < db) { b = l; db = d; } } [[a, da], [b, db]].forEach(([l, d], k) => { if (!l) return; this.pl[k].position.set(l.x, l.y - 0.4, l.z); this.pl[k].intensity = 210 * smooth(26 * 26, 12 * 12, d); }); }
    this.tick?.(dt);
  }
  dispose() { this.group.removeFromParent(); this.group.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); }); for (const m of this.mats) m.dispose(); for (const t of this.texs) t.dispose(); this.sky.dispose(); this.sun.shadow.map?.dispose(); }
}
