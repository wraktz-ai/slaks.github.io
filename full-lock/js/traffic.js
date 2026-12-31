// Everyday traffic in the open world: the vehicles as you see them, what happens when one is hit, and parked cars. How they drive is in lanes.js, how they bend in hulk.js.
import * as THREE from '../vendor/three.module.min.js';
import { MeshoptDecoder as D } from '../vendor/meshopt_decoder.js';
import { Lanes, Flow } from './lanes.js';
import { Ground } from './ground.js';
import { Car, DT, G, collide } from './physics.js';
import { Hulk, ready, shape } from './hulk.js';
import { picture } from './look.js';
import { canvas, texture } from './world.js';
import { clamp, damp, lerp, mesh, rng, smooth, wrapPi } from './util.js';

// Weight in kg, and how often each kind turns up on each kind of road.
const KIND = {
  sedan: [1220, { '*': 9 }], saloon: [1280, { '*': 9, exp: 14 }], suv: [1480, { '*': 6, exp: 8, rural: 8 }], hatch: [1060, { '*': 10 }], wagon: [1090, { '*': 4, coast: 8, touge: 5 }], city: [930, { '*': 6 }], smart: [780, { '*': 2, st: 4, ave: 4, exp: 0 }],
  kei: [760, { '*': 3, rural: 16, dock: 9, touge: 7, exp: 1 }], truck: [3900, { '*': 1.5, exp: 8, dock: 12, ave: 3 }], bus: [9200, { '*': 0, ave: 2.4, coast: 1.6 }],
};
const BUSY = { ave: 1, st: 0.6, exp: 1.25, ramp: 0.15, coast: 0.62, touge: 0.3, rural: 0.42, dock: 0.55 }; // how full each kind of road is
const PAINT = ['#e9e9e6', '#e9e9e6', '#dcdddc', '#b9bcbf', '#b9bcbf', '#8d9195', '#1b1c1f', '#1b1c1f', '#2c2f34', '#47505a', '#1d2f55', '#27508c', '#7c1319', '#a3141c', '#5a6b4d', '#c9b58a', '#6d4a34', '#e6cf9c'], TAXI = [['#e8b70c', '#0e5c39'], ['#e8b70c', '#e8b70c'], ['#111315', '#111315'], ['#d9601a', '#d9601a']];
const QUOTA = [0, 14, 30, 50], FAR = 330, lin = (h) => new THREE.Color(h);

// ---------- the vehicles ----------
let art = null, made = null;
async function files() {
  const [buf, im] = await Promise.all([D.ready.then(() => mesh('cars/traffic')), picture('tex/traffic.webp')]), n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), raw = ([o, l]) => new Uint8Array(buf, 4 + n + o, l), arr = (o, k, size, T) => { const out = new Uint8Array(o.v * size); D.decodeVertexBuffer(out, o.v, size, raw(o[k])); return new T(out.buffer); };
  const list = h.cars.map((c) => ({ ...c, WB: c.zf - c.zr, FO: c.L / 2 - c.zf, mid: (c.zf + c.zr) / 2, kg: KIND[c.id][0], lod: c.lod.map((o) => { const I = new Uint16Array(o.i); D.decodeIndexBuffer(new Uint8Array(I.buffer), o.i, 2, raw(o.x)); return { I, p: arr(o, 'p', 8, Int16Array), n: arr(o, 'n', 4, Uint8Array), t: arr(o, 't', 4, Uint16Array), c: arr(o, 'c', 4, Uint8Array) }; }) }));
  for (const c of list) { c.head ??= [c.W * 0.37, c.id === 'bus' ? 0.72 : 0.62, c.L / 2 - 0.05]; c.tail ??= [c.W * 0.4, c.id === 'bus' ? 0.86 : 0.7, -c.L / 2 + 0.05]; for (const k of ['head', 'tail']) if (c[k][0] < c.W * 0.3) c[k][0] = c.W * 0.36; c.head[2] = Math.max(c.head[2], c.L / 2 - 0.35); c.tail[2] = Math.min(c.tail[2], -c.L / 2 + 0.3); } return { scale: h.scale, list, im };
}
export const trafficArt = () => (art ??= files().catch((e) => { art = null; throw e; }));

const HEAD = 'attribute vec4 aN, aC, iS, iP, iL; attribute vec3 iC; attribute vec2 aT; attribute float aB; uniform vec4 uAx; varying float vB; varying vec3 vQ; varying vec2 vT; varying vec4 vC; varying vec3 vI, vG; varying vec2 vS; flat varying float vK; varying float vAo;\n';
// Wheels turn and steer; the body leans over them. The last number of a vertex tells what it is made of (0 solid, 1 paint, 2 glass, 3 metal, 4 and 5 lamps) and whether it is part of a front or rear wheel.
const SHAPE = (k) => `float ck = floor(aC.w*255. + .5), wh = floor(ck/8.); vec3 P0 = position.xyz/${k.toFixed(1)}, N0 = aN.xyz*2. - 1.;
 if (wh > .5) { vec2 c = vec2(uAx.z, wh < 1.5 ? uAx.x : uAx.y), q = P0.yz - c, m = N0.yz; float s = sin(iS.x), t = cos(iS.x); P0.yz = vec2(q.x*t - q.y*s, q.x*s + q.y*t) + c; N0.yz = vec2(m.x*t - m.y*s, m.x*s + m.y*t);
  if (wh < 1.5) { vec2 h = vec2(sign(P0.x)*uAx.w, c.y), g = P0.xz - h, l = N0.xz; s = sin(iS.y); t = cos(iS.y); P0.xz = vec2(g.x*t + g.y*s, g.y*t - g.x*s) + h; N0.xz = vec2(l.x*t + l.y*s, l.y*t - l.x*s); } } else P0.y += P0.z*iP.x + P0.x*iP.y;\n`;
const FRAG = 'uniform sampler2D uTex; uniform float uLit; varying float vB; varying vec3 vQ; varying vec2 vT; varying vec4 vC; varying vec3 vI, vG; varying vec2 vS; flat varying float vK; varying float vAo;\n';
function skin(t, A, tex, lit) {
  const m = new THREE.MeshStandardMaterial(), u = { uAx: { value: new THREE.Vector4(t.zf, t.zr, t.r, t.xw) }, uTex: { value: tex }, uLit: { value: lit } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <beginnormal_vertex>', SHAPE(A.scale) + 'vec3 objectNormal = N0;').replace('#include <begin_vertex>', 'vec3 transformed = P0; vT = aT; vC = aC; vI = iC; vG = iL.rgb; vS = iS.zw; vK = ck - wh*8.; vAo = aN.w*aN.w; vB = aB; vQ = P0;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG)
      .replace('#include <color_fragment>', 'vec3 tx = texture2D(uTex, vT).rgb; float gl = vK < .5 ? smoothstep(.02, .05, tx.b - tx.r) : 0.; diffuseColor.rgb = tx*pow(vC.rgb, vec3(2.2)); if (abs(vK - 1.) < .5) diffuseColor.rgb *= vI; float br = vB > .5 && (gl > .5 || abs(vK - 2.) < .5) ? 1. : 0.; if (br > .5) { vec3 cq = floor(vQ*42.); float ch = fract(sin(dot(cq, vec3(12.9, 78.2, 37.7)))*43758.5), cg = fract(sin(dot(floor(vQ*7.), vec3(26.7, 41.3, 71.9)))*24634.6); diffuseColor.rgb = vB < 1.5 ? mix(diffuseColor.rgb, vec3(.27, .31, .31), step(.42 + .3*cg, ch)*(.45 + .5*ch)) : ch > .74 + .45*cg ? vec3(.3, .35, .34)*ch : vec3(.012); gl *= vB < 1.5 ? .5 : 0.; }')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = br > .5 ? .55 : vK < .5 ? mix(.7, .07, gl) : vK < 1.5 ? .3 : vK < 2.5 ? .05 : vK < 3.5 ? .25 : .16;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vK < .5 ? 0. : vK < 1.5 ? .12 : vK > 2.5 && vK < 3.5 ? .85 : 0.;')
      .replace('#include <emissivemap_fragment>', 'if (vK > 3.5) totalEmissiveRadiance += vK < 4.5 ? (tx*.7 + .3)*vS.x*vec3(2.6, 2.4, 2.1) : (tx + vec3(.3, 0., 0.))*vec3(1., .1, .06)*(vS.x*.8 + vS.y*3.4); totalEmissiveRadiance += gl*uLit*vec3(.34, .22, .11);')
      .replace('#include <aomap_fragment>', 'float up = dot(normal, (viewMatrix*vec4(0., 1., 0., 0.)).xyz); reflectedLight.indirectDiffuse += vG*diffuseColor.rgb*(.3 + .7*max(0., up))*.5; reflectedLight.indirectDiffuse *= vAo; { float dnv = saturate(dot(normal, normalize(vViewPosition))), so = clamp(pow(dnv + vAo, exp2(-16.*roughnessFactor - 1.)) - 1. + vAo, 0., 1.); reflectedLight.indirectSpecular *= so; }');
  }; m.customProgramCacheKey = () => 'traffic'; return m;
}
const shade = (t, A) => { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position.xyz/${A.scale.toFixed(1)};`); }; m.customProgramCacheKey = () => 'trafficdepth'; return m; };

const inst = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; };
const flat = (n, m, order) => { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); const o = new THREE.InstancedMesh(g, m, n); o.count = 0; o.frustumCulled = false; o.renderOrder = order; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return o; };
const GLOW = { v: 'attribute float size; attribute vec3 color, dir; varying vec3 vC; uniform float H; void main(){ vec4 mv = modelViewMatrix*vec4(position, 1.); float f = clamp(dot(normalize(mat3(viewMatrix)*dir), normalize(-mv.xyz))*1.35, 0., 1.); vC = color*f; gl_Position = projectionMatrix*mv; vec4 nr = projectionMatrix*vec4(mv.xyz*max(.2, 1. - .7/length(mv.xyz)), 1.); gl_Position.z = nr.z/nr.w*gl_Position.w; gl_PointSize = f < .01 ? 0. : clamp(size*H*projectionMatrix[1][1]*.5/max(-mv.z, 1.), 1.6, 220.); }', f: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5)*2.; float a = pow(max(0., 1. - r), 2.6)*.8 + smoothstep(.16, .04, r)*.7; gl_FragColor = vec4(vC*a, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' };

// Draws every vehicle in a few strokes: one batch per kind and level of detail.
class Fleet {
  constructor(A, world, q) {
    this.A = A; this.w = world; this.std = q.std; this.g = new THREE.Group(); this.lit = world.night || world.e.rain || world.e.mist ? 1 : 0; const T = this.tex = new THREE.Texture(A.im); T.flipY = false; T.colorSpace = THREE.SRGBColorSpace; T.anisotropy = q.std ? 4 : 2; T.needsUpdate = true; this.sets = A.list.map((t) => t.lod.map((L, k) => this.batch(t, L, k, q))); this.by = new Map(A.list.map((t, i) => [t, this.sets[i]]));
    const N = 96, dark = texture(canvas(64, 128, (c) => { const im = c.createImageData(64, 128); for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) { const u = Math.max(0, Math.abs(x / 31.5 - 1) - 0.62) / 0.38, v = Math.max(0, Math.abs(y / 63.5 - 1) - 0.8) / 0.2, d = Math.hypot(u, v), k = (y * 64 + x) * 4; im.data[k + 3] = 255 * Math.pow(clamp(1 - d, 0, 1), 1.5) * (this.w.night ? 0.62 : 0.72); } c.putImageData(im, 0, 0); }));
    this.blobs = flat(N, new THREE.MeshBasicMaterial({ map: dark, color: '#000', transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 4); this.g.add(this.blobs);
    if (world.night) { const beam = texture(canvas(64, 128, (c) => { const im = c.createImageData(64, 128); for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) { const v = y / 127, u = (x / 31.5 - 1) / lerp(0.96, 0.4, v), a = clamp(1 - u * u, 0, 1) ** 1.6 * smooth(1, 0.86, v) * (0.12 + 0.88 * smooth(0, 0.62, v)) * smooth(0, 0.25, v), k = (y * 64 + x) * 4; im.data[k] = 255 * a; im.data[k + 1] = 240 * a; im.data[k + 2] = 212 * a; im.data[k + 3] = 255; } c.putImageData(im, 0, 0); })); this.beams = flat(40, new THREE.MeshBasicMaterial({ map: beam, color: new THREE.Color(0.17, 0.17, 0.17), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }), 5); this.g.add(this.beams); }
    { const n = (this.max = 260), g = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['color', 3], ['dir', 3], ['size', 1]]) { const a = new THREE.BufferAttribute(new Float32Array(n * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); } this.dots = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { H: { value: 800 } }, vertexShader: GLOW.v, fragmentShader: GLOW.f })); this.dots.frustumCulled = false; this.dots.renderOrder = 6; this.g.add(this.dots); }
    { const T = texture(canvas(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(0.35, '#8a8a8a'); g.addColorStop(0.7, '#242424'); g.addColorStop(1, '#000'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); })); this.pools = flat(6, new THREE.MeshBasicMaterial({ map: T, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }), 5); this.g.add(this.pools); this.mx = new THREE.Matrix4(); this.cx = new THREE.Color(); }
    { const g = new THREE.BoxGeometry(0.42, 0.15, 0.17), c = lin('#fff2c4'); this.signs = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#f3efe2', roughness: 0.5, emissive: c, emissiveIntensity: this.lit * 1.1 }), 16); this.signs.count = 0; this.signs.frustumCulled = false; this.g.add(this.signs); }
  }
  batch(t, L, k, q) {
    const n = k ? 72 : 14, g = new THREE.BufferGeometry(), at = (a, s, norm) => new THREE.BufferAttribute(a, s, norm); g.setAttribute('position', at(L.p, 4, false)); g.setAttribute('aN', at(L.n, 4, true)); g.setAttribute('normal', g.attributes.aN); g.setAttribute('aT', at(L.t, 2, true)); g.setAttribute('aC', at(L.c, 4, true)); g.setIndex(at(L.I, 1)); const I = { iS: inst(n, 4), iP: inst(n, 4), iL: inst(n, 4), iC: inst(n, 3) }; for (const [k, a] of Object.entries(I)) g.setAttribute(k, a);
    const m = new THREE.InstancedMesh(g, skin(t, this.A, this.tex, this.lit), n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; if (q.shadows) { m.receiveShadow = true; m.castShadow = true; m.customDepthMaterial = shade(t, this.A); } this.g.add(m); return { m, n, I };
  }
  // A pool of coloured light on the road.
  pool(x, y, z, r, R, G1, B) { const P = this.pools; if (P.count >= 6) return; const i = P.count++, k = this.w.night ? 1 : 0.22; P.setMatrixAt(i, this.mx.makeScale(r * 2, 1, r * 2).setPosition(x, y, z)); P.setColorAt(i, this.cx.setRGB(R * k, G1 * k, B * k)); P.instanceColor.needsUpdate = true; }
  begin(H) { for (const S of this.sets) for (const b of S) b.m.count = 0; this.blobs.count = this.signs.count = this.pools.count = this.nd = 0; if (this.beams) this.beams.count = 0; this.dots.material.uniforms.H.value = H; }
  dot(x, y, z, r, g, b, s, dx, dz) { const i = this.nd; if (i >= this.max) return; this.nd++; const A = this.dots.geometry.attributes; A.position.setXYZ(i, x, y, z); A.color.setXYZ(i, r, g, b); A.dir.setXYZ(i, dx, 0, dz); A.size.setX(i, s); }
  // c: { t, psi, sl, bank, spin, steer, brake, tint, glow, sig }, drawn at x, y, z (the middle between its axles, on the ground).
  put(c, x, y, z, d, clock) {
    const t = c.t, S = this.by.get(t), near = d < (this.std ? 46 : 24) && S[0].m.count < S[0].n, b = S[near ? 0 : 1]; if (b.m.count >= b.n) return; const i = b.m.count++, s = Math.sin(c.psi), k = Math.cos(c.psi), sl = c.sl ?? 0, bk = c.bank ?? 0, M = b.m.instanceMatrix.array, o = i * 16, cs = 1 / Math.hypot(1, sl), cb = 1 / Math.hypot(1, bk);
    // forward leans with the slope, left with the bank; up stands on both
    const fx = s * cs, fy = sl * cs, fz = k * cs, lx = k * cb, ly = bk * cb, lz = -s * cb, ux = fy * lz - fz * ly, uy = fz * lx - fx * lz, uz = fx * ly - fy * lx, X = x - fx * t.mid, Y = y - fy * t.mid, Z = z - fz * t.mid; M[o] = lx; M[o + 1] = ly; M[o + 2] = lz; M[o + 3] = 0; M[o + 4] = ux; M[o + 5] = uy; M[o + 6] = uz; M[o + 7] = 0; M[o + 8] = fx; M[o + 9] = fy; M[o + 10] = fz; M[o + 11] = 0; M[o + 12] = X; M[o + 13] = Y; M[o + 14] = Z; M[o + 15] = 1;
    const on = c.off2 ? 0 : this.lit, br = c.brake ? 1 : 0, g = c.glow; b.I.iS.setXYZW(i, c.spin % 6.2832, c.steer, on, br); b.I.iP.setXYZW(i, c.pitch ?? 0, c.roll ?? 0, 0, 0); b.I.iL.setXYZW(i, g ? g[0] : 0, g ? g[1] : 0, g ? g[2] : 0, 0); const q = c.tint; b.I.iC.setXYZ(i, q.r, q.g, q.b); const P = (p, f) => [X + lx * p[0] * f + ux * p[1] + fx * p[2], Y + ly * p[0] * f + uy * p[1] + fy * p[2], Z + lz * p[0] * f + uz * p[1] + fz * p[2]];
    if (d < 150 && this.blobs.count < 96) { const n = this.blobs.count++, B = this.blobs.instanceMatrix.array, w = n * 16, W = t.W + 0.75, L = t.L + 0.7; B[w] = lx * W; B[w + 1] = ly * W; B[w + 2] = lz * W; B[w + 3] = 0; B[w + 4] = ux; B[w + 5] = uy; B[w + 6] = uz; B[w + 7] = 0; B[w + 8] = fx * L; B[w + 9] = fy * L; B[w + 10] = fz * L; B[w + 11] = 0; B[w + 12] = X; B[w + 13] = Y + 0.02; B[w + 14] = Z; B[w + 15] = 1; }
    if (on && this.beams && d < 130 && this.beams.count < 40) { const n = this.beams.count++, B = this.beams.instanceMatrix.array, w = n * 16, W = 7.5, L = 17, f = t.L / 2 + L / 2 - 0.6; B[w] = -lx * W; B[w + 1] = -ly * W; B[w + 2] = -lz * W; B[w + 3] = 0; B[w + 4] = ux; B[w + 5] = uy; B[w + 6] = uz; B[w + 7] = 0; B[w + 8] = -fx * L; B[w + 9] = -fy * L; B[w + 10] = -fz * L; B[w + 11] = 0; B[w + 12] = X + fx * f; B[w + 13] = Y + fy * f + 0.035; B[w + 14] = Z + fz * f; B[w + 15] = 1; }
    if (c.taxi && this.signs.count < 16 && d < 140) { const n = this.signs.count++, B = this.signs.instanceMatrix.array, w = n * 16, [px, py, pz] = P([0, t.H + 0.05, -0.1], 1); B.set([lx, ly, lz, 0, ux, uy, uz, 0, fx, fy, fz, 0, px, py, pz, 1], w); }
    if (d < FAR) { const blink = (c.haz || c.sig) && (clock * 1.45 + c.id * 0.37) % 1 < 0.52; for (const f of [1, -1]) { if (on) { const p = P(t.head, f); this.dot(p[0] + fx * 0.1, p[1], p[2] + fz * 0.1, 1, 0.95, 0.84, 1.35, fx, fz); } if (on || br) { const p = P(t.tail, f), v = br ? 1.3 : 0.4; this.dot(p[0] - fx * 0.1, p[1], p[2] - fz * 0.1, v, v * 0.05, v * 0.03, 0.75, -fx, -fz); } if (blink && d < 120 && (c.haz || c.sig === f)) for (const e of [1, -1]) { const p = P([t.W * 0.46, 0.62, 0], f); this.dot(p[0] + fx * e * t.L * 0.49, p[1], p[2] + fz * e * t.L * 0.49, 1.1, 0.5, 0.04, 0.55, fx * e, fz * e); } } }
  }
  // A bent one, standing where its body is. It still has its warning lights on, if the lamps have survived.
  hulk(o, d, clock) {
    const { view: { group: g }, wreck: w, tilt } = o.e, { t } = o, on = !o.off2 && w.lit.some((v) => v) ? this.lit : 0; g.visible = d < FAR; if (!g.visible) return; w.iS.setXYZW(0, 0, 0, on, w.lit[2] || w.lit[3] ? 1 : 0); w.iS.needsUpdate = true; const G = o.glow; if (G) { w.iL.setXYZW(0, G[0], G[1], G[2], 0); w.iL.needsUpdate = true; } if ((tilt ?? 1) < 0.9) return; g.updateMatrix(); const e = g.matrix.elements, P = (x, y, z) => [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]];
    if (d < 150 && this.blobs.count < 96 && Math.abs(e[13] - (o.land?.floor ?? e[13])) < 0.3) { const W = t.W + 0.75, L = t.L + 0.7, [x, y, z] = P(0, 0.02, -t.mid); this.blobs.instanceMatrix.array.set([e[0] * W, e[1] * W, e[2] * W, 0, e[4], e[5], e[6], 0, e[8] * L, e[9] * L, e[10] * L, 0, x, y, z, 1], this.blobs.count++ * 16); }
    if (o.haz && d < 120 && (clock * 1.45 + o.id * 0.37) % 1 < 0.52) for (const f of [1, -1]) for (const k of [1, -1]) if (w.lit[(k > 0 ? 0 : 2) + (f > 0 ? 0 : 1)]) { const p = P(t.W * 0.46 * f, 0.62, t.L * 0.49 * k - t.mid); this.dot(...p, 1.1, 0.5, 0.04, 0.55, e[8] * k, e[10] * k); }
  }
  end() {
    for (const S of this.sets) for (const b of S) { b.m.visible = b.m.count > 0; if (!b.m.count) continue; for (const a of [b.m.instanceMatrix, ...Object.values(b.I)]) { a.clearUpdateRanges(); a.addUpdateRange(0, b.m.count * a.itemSize); a.needsUpdate = true; } } for (const o of [this.blobs, this.beams, this.signs, this.pools]) if (o) { o.visible = o.count > 0; o.instanceMatrix.needsUpdate = true; }
    const g = this.dots.geometry; g.setDrawRange(0, this.nd); this.dots.visible = this.nd > 0; for (const a of Object.values(g.attributes)) a.needsUpdate = true;
  }
  dispose() { this.g.removeFromParent(); this.g.traverse((o) => { o.geometry?.dispose(); o.customDepthMaterial?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } o.isInstancedMesh && o.dispose(); }); this.tex.dispose(); }
}

// ---------- being hit ----------
// A vehicle that is no longer driving but sliding: tyres, brakes and whatever ran into it. Hit really hard it becomes a soft body, see crash.js.
class Body {
  constructor(t) { this.d = { kg: t.kg, L: t.L, W: t.W, WB: t.WB, FO: t.FO, bal: t.kg > 3000 ? 0.5 : 0.59, stiff: 0.25 }; this.in = { steer: 0, gas: 0, brake: 1, hand: 1, nos: 0 }; this.pitch = this.roll = 0; this.I = t.kg * (t.L * t.L + t.W * t.W) / 12; this.J = this.I / t.kg; Object.assign(this, { x: 0, z: 0, psi: 0, vx: 0, vy: 0, r: 0, hit: 0, hitX: 0, hitZ: 0, touch: 0, surf: 1, heave: 0, slope: 0, bank: 0, off: false, mud: 0 }); }
  get speed() { return Math.hypot(this.vx, this.vy); }
  // A bump: the driver has a foot on the brake, the tyres fight every slide.
  step(dt) {
    const { d } = this, a = d.WB / 2, L = 0.74 * this.surf * G / 2; let y = 0, q = 0; for (const e of [a, -a]) { const f = clamp(-(this.vy + this.r * e) * 9, -L, L); y += f; q += f * e; } const b = 4.6 * this.surf * dt; this.vx -= Math.sign(this.vx) * Math.min(Math.abs(this.vx), b); const { vx, vy, r } = this; this.vx += r * vy * dt; this.vy += (y - r * vx) * dt; this.r += q / this.J * dt; if (this.speed < 0.25) { this.vx *= 0.9; this.vy *= 0.9; this.r *= 0.9; } this.x += this.wx * dt; this.z += this.wz * dt; this.psi += this.r * dt;
  }
}
for (const k of ['wx', 'wz']) Object.defineProperty(Body.prototype, k, Object.getOwnPropertyDescriptor(Car.prototype, k)); Body.prototype.setWorldVel = Car.prototype.setWorldVel; Body.prototype.impulse = Car.prototype.impulse;

// The part a vehicle of the traffic plays for the crash physics. B: how it moves, fleet: where its looks come from.
function actor(o, B, fleet) {
  const S = shape(o.t, fleet.A.scale), b = fleet.by.get(o.t)[0].m, group = new THREE.Group(), view = { ...S, S, group, body: group, opt: {}, bent: null, tint: o.tint ?? lin('#ffffff'), mat: b.material, depth: b.customDepthMaterial ?? null, scale: fleet.A.scale, spin: 0, steer: 0 };
  return { o, id: o.t.id, name: '', def: S.def, car: B, view, land: o.land, q: o.land.q, setup: { stance: { height: 0, offset: 0 }, livery: { colors: [`#${view.tint.getHexString()}`] } }, hulk: (v, F) => { v.spin = o.spin % (Math.PI * 2); v.steer = o.steer ?? 0; fleet.g.add(group); return new Hulk(v, F); } };
}

// ---------- the streets ----------
export class Traffic {
  static async make(s) { try { const A = await trafficArt(); if (s.crash) await ready(A); return s.gone ? null : new Traffic(s, A); } catch (e) { console.warn('no traffic', e); return null; } }
  constructor(s, A) {
    this.s = s; this.map = s.map; if (made?.map !== s.map) made = new Lanes(s.map); this.L = made; this.flow = new Flow(made); this.fleet = new Fleet(A, s.world, s.app.q.world); s.scene.add(this.fleet.g); this.types = Object.fromEntries(A.list.map((t) => [t.id, t])); this.parked = []; this.off = false; this.wait = 0; this.clock = 0; this.toots = new Map(); this.k = 0; this.map.time ??= 0; this.park(); this.restart();
  }
  get want() { const q = this.s.app; return this.off ? 0 : Math.round(QUOTA[this.s.set.cars] * (q.q.world.std ? 1 : 0.62) * (q.vr?.on ? 0.75 : 1)); }
  look(t, id) { const c = { tint: lin(PAINT[Math.floor(Math.random() * PAINT.length)]) }; if (t.id === 'kei') c.tint = lin('#fff'); if (id === 'taxi') { c.taxi = 1; c.tint = lin(TAXI[Math.floor(Math.random() * TAXI.length)][0]); } return c; }
  kind(road) { let sum = 0; const S = Object.entries(KIND).map(([k, [, w]]) => [k, (sum += w[road] ?? w['*'])]), r = Math.random() * sum; return this.types[S.find((s) => s[1] >= r)[0]]; }
  // The car park is never quite empty.
  park() { const r = rng(4), T = ['sedan', 'saloon', 'suv', 'hatch', 'hatch', 'wagon', 'city', 'smart', 'kei']; this.map.bays.forEach(([x, z, g], i) => { if (r() > 0.42) return; const t = this.types[T[Math.floor(r() * T.length)]], psi = g + (r() < 0.3 ? Math.PI : 0) + (r() - 0.5) * 0.05, sx = Math.sin(g), sz = Math.cos(g), o = (r() - 0.5) * 0.4; const c = { id: 900 + i, t, x: x + sx * o, z: z + sz * o, y: 0, psi, sl: 0, spin: r() * 6, steer: (r() - 0.5) * 0.3, brake: 0, off2: 1, parked: 1, tint: t.id === 'kei' ? lin('#fff') : lin(PAINT[Math.floor(r() * PAINT.length)]) }; c.y = this.map.stand(c.x, c.z, 5, {}).h; this.parked.push(c); }); }
  each(fn) { for (const c of this.flow.cars) fn(c); }
  *all() { yield* this.flow.cars; yield* this.parked; }

  // ---------- coming and going ----------
  drop(c) { this.flow.drop(c); this.horn(c, false); if (c.e) this.junk(c); if (c.cop) { c.cop.f = null; c.cop = null; } }
  // Takes the soft body of a vehicle away, and with it the bent copy.
  junk(o) { const e = o.e; o.e = null; if (e.soft) this.s.crash?.forget(e); e.view.group.removeFromParent(); }
  // Everyone away, then new people all round.
  restart() { for (const c of [...this.flow.cars]) this.drop(c); this.fill(true); }
  // For a street race the roads are closed.
  pause(on) { if (this.off === on) return; this.off = on; this.s.police?.off(); this.fill(!on); }
  get count() { let n = 0; for (const o of this.flow.cars) if (!o.cop) n++; return n; }
  fill(all) { while (this.count > this.want) this.drop(this.flow.cars.findLast((o) => !o.cop)); for (let i = 0; i < 400 && this.count < this.want; i++) this.spawn(all ?? this.s.state !== 'run'); }
  clear(x, z, r) { for (const c of [...this.flow.cars]) if (!c.cop && Math.hypot(c.x - x, c.z - z) < r + c.t.L / 2) this.drop(c); }
  // Could the player see something standing here?
  seen(x, y, z) {
    const s = this.s, c = s.cam, P = c.position, dx = x - P.x, dy = y + 1 - P.y, dz = z - P.z, d = Math.hypot(dx, dz); if (d > 270) return false; const e = c.matrixWorld.elements, f = -(dx * e[8] + dy * e[9] + dz * e[10]) / Math.hypot(dx, dy, dz); if (f < Math.cos(Math.min(1.5, Math.atan(Math.tan(c.fov * Math.PI / 360) * Math.max(1, c.aspect)) + 0.16))) return false;
    for (let k = 1; k < 14; k++) { const u = k / 14, X = P.x + dx * u, Y = P.y + dy * u, Z = P.z + dz * u, L = this.map.hB.at(X, Z); if (L) for (const b of L) { const p = Math.sin(b.r), q = Math.cos(b.r), a = X - b.x, o = Z - b.z; if (Y < b.y + b.h && Math.abs(a * q - o * p) < b.w / 2 && Math.abs(a * p + o * q) < b.d / 2) return false; } } return true;
  }
  // One more driver, somewhere out of sight. first: anywhere that is not right in front of the car.
  // t: this kind of vehicle and no other, wherever there is room.
  spawn(first, only) {
    const { s, map, flow } = this, c = s.me.car, v = c.speed, up = s.me.land.y, ahead = v > 7 && Math.random() < 0.75, same = Math.random() < 0.5, g = ahead ? Math.atan2(c.wx, c.wz) + (Math.random() + Math.random() - 1) * (same ? 0.16 : 0.9) : same ? c.psi + (Math.random() < 0.5 ? Math.PI : 0) + (Math.random() - 0.5) * 0.24 : Math.random() * 6.283, r = first ? 28 + Math.random() * 250 : lerp(115, 300, Math.sqrt(Math.random())), x = c.x + Math.sin(g) * r, z = c.z + Math.cos(g) * r, near = []; let sum = 0;
    map.hE.each(x, z, same ? 24 : 14, ([e, i]) => { const W = this.L.by.get(e); if (!W) return; const w = (BUSY[e.kind] ?? 0) * (e.deck === up > 9 ? 1 : 0.35) * (e.deck && !e.R.one ? 2 : 1); near.push([e, i, (sum += w)]); }); if (!near.length) return; const k = Math.random() * sum, [e, i] = near.find((n) => n[2] >= k) ?? near[0]; if (only ? !BUSY[e.kind] : Math.random() > (BUSY[e.kind] ?? 0)) return;
    const W = this.L.by.get(e), w = W[Math.floor(Math.random() * W.length)], l = Math.random() < 0.62 ? w.lanes.length - 1 : 0, m = clamp((w.d > 0 ? i : e.n - 1 - i) * e.step + Math.random() * e.step, 7, w.len - 9); if (w.len < 24) return; const p = this.L.at(w, m, w.lanes[l], {}); if (Math.hypot(p.x - c.x, p.z - c.z) < (first ? 26 : 100) || (!first && this.seen(p.x, p.y, p.z))) return;
    for (const o of flow.cars) if (Math.hypot(o.x - p.x, o.z - p.z) < 15 + (o.w === w && o.l === l ? Math.max(o.v, 6) : 0) && Math.abs(o.y - p.y) < 3) return; for (const o of s.others) if (!o.away && Math.hypot(o.car.x - p.x, o.car.z - p.z) < 25) return;
    if (only) return flow.add(only, w, l, m); const taxi = (e.kind === 'ave' || e.kind === 'st' || e.kind === 'coast') && Math.random() < 0.2, t = taxi ? this.types.sedan : this.kind(e.kind); Object.assign(flow.add(t, w, l, m), this.look(t, taxi && 'taxi'), { taxi: taxi ? 1 : 0, glow: [0, 0, 0] });
  }
  // Drivers who are far away or have been in a crash make room for new ones.
  sweep() {
    const { s } = this, c = s.me.car; for (const o of [...this.flow.cars]) { if (o.cop) continue; const d = Math.hypot(o.x - c.x, o.z - c.z), away = (o.x - c.x) * c.wx + (o.z - c.z) * c.wz < 0; if (d > 390 || (d > 270 && away) || (o.loose && (o.age > 7 && d > 60 || o.y < -2) && !this.seen(o.x, o.y, o.z)) || (o.loose && d > 150 && o.age > 7) || (o.stuck > 25 && d > 45 && !this.seen(o.x, o.y, o.z))) this.drop(o); }
    const n = this.count, w = this.want; if (n > w) { const o = this.flow.cars.find((o) => !o.cop && !this.seen(o.x, o.y, o.z)); if (o) this.drop(o); } else if (n < w) for (let i = 0; i < 5 && this.count < w; i++) this.spawn(false);
  }

  // ---------- crash physics ----------
  get wrecked() { const L = []; for (const o of this.flow.cars) if (o.e?.soft) L.push(o.e); return L; }
  around(near, put) { for (const o of this.all()) if (!o.cop && !o.e?.soft?.on && near(o)) put(this.body(o), o.y, o.t.H * 0.92, o); }
  // A car against a vehicle that may bend. e: the car, or a vehicle that has come loose. Gives how hard they touched.
  meet(e, o) {
    const { s } = this, B = this.body(o), c = e.car, R = (c.d.L + o.t.L) / 2 + 1.6; if ((c.x - B.x) ** 2 + (c.z - B.z) ** 2 > R * R) return 0; const v = Math.hypot(c.wx - B.wx, c.wz - B.wz); if (o.e?.soft?.on) return s.clash(e, o.e);
    if (!o.e) { o.land ??= new Ground(this.map, B); o.e = actor(o, B, this.fleet); } if (!o.loose) o.land.trace(0, o.y + 0.02, (o.sl ?? 0) * (o.v ?? 0), true, 1); const h = s.clash(e, o.e); if (o.e.soft?.on && !o.loose) { this.loosen(o, v); o.stun = 9; return v; } return h;
  }

  // ---------- simulation ----------
  tick(dt) {
    const { s, flow } = this, me = s.me, c = me.car; this.clock += dt; this.map.time += dt; const T = this.things ??= []; T.length = 0; const add = (e, k) => { const o = (e._t ??= { L: k.d.L, W: k.d.W }); o.x = k.x; o.z = k.z; o.psi = k.psi; o.y = e.land.y; o.wx = k.wx; o.wz = k.wz; o.me = e.me; T.push(o); }; add(me, c); for (const o of s.others) if (!o.away && !o.rail) add(o, o.car);
    flow.step(dt, T, this.map.time); const R = [me, ...s.others.filter((o) => !o.away && !o.rail)]; for (const o of flow.cars) if (o.loose) this.slide(o, dt);
    for (const e of R) for (const o of this.near(e.car)) if (Math.abs(o.y - e.land.y) < 1.8) this.touch(e, o, dt);
    if ((this.k++ & 3) === 0) for (const a of flow.cars) if (a.loose && a.body.speed > 0.5) for (const b of this.near(a.body)) if (b !== a && Math.abs(a.y - b.y) < 1.8) { let h; if (s.crash) { if (!a.e) a.e = actor(a, a.body, this.fleet); h = this.meet(a.e, b); } else h = collide(a.body, this.body(b)); if (h > 0.5) this.loosen(b, h); }
  }
  *near(c) { for (const o of this.flow.cars) { if (o.cop) continue; const r = 4 + o.t.L / 2; if ((o.x - c.x) ** 2 + (o.z - c.z) ** 2 < r * r) yield o; } for (const o of this.parked) if ((o.x - c.x) ** 2 + (o.z - c.z) ** 2 < 36) yield o; }
  body(o) { const B = (o.body ??= new Body(o.t)); if (!o.loose) { B.x = o.x; B.z = o.z; B.psi = o.psi; B.r = 0; B.setWorldVel(Math.sin(o.psi) * (o.v ?? 0), Math.cos(o.psi) * (o.v ?? 0)); B.hit = 0; } return B; }
  // The car e against one vehicle: knocked away, or missed by a hair.
  touch(e, o, dt) {
    const c = e.car, B = this.body(o), h = this.s.crash && !e.def.bike ? this.meet(e, o) : collide(c, B); if (h > 0) { o.near = null; o.cold = 4; if (h > 0.35 || o.loose) this.loosen(o, h); if (e.me && h > 2.5) { o.toot = 1; this.s.police?.saw('crash', o, h); } return; } if (!e.me || o.loose || o.parked) return; if (o.cold > 0) { o.cold -= dt; return; }
    const s = Math.sin(o.psi), k = Math.cos(o.psi), dx = c.x - o.x, dz = c.z - o.z, f = dx * s + dz * k, l = dx * k - dz * s, t = c.psi - o.psi, hw = Math.abs(Math.cos(t)) * c.d.W / 2 + Math.abs(Math.sin(t)) * c.d.L / 2, side = Math.abs(l) - o.t.W / 2 - hw, along = Math.abs(f) < (o.t.L + c.d.L) / 2; const rel = Math.hypot(c.wx - s * o.v, c.wz - k * o.v);
    if (along && side < 1) { o.near = Math.min(o.near ?? 9, side); o.fast = Math.max(o.fast ?? 0, rel); } else if (o.near != null) { if (c.speed > 14 && o.fast > 8) { const p = clamp(1 - o.near, 0, 1); this.s.score.say('near', Math.round((60 + 120 * p + c.speed * 2) / 10) * 10); this.s.app.snd.whoosh?.(0.5, clamp(-l * 0.4, -0.8, 0.8)); if (Math.random() < 0.45) o.toot = 1; this.s.police?.saw('near', o, c.speed); } o.near = null; o.fast = 0; o.cold = 3; }
  }
  // Out of the driver's hands from now on, moving with the push it has just been given.
  loosen(o, h) {
    if (o.loose) { o.stun = Math.max(o.stun, h); o.calm = 0; return; } const B = o.body ?? this.body(o); if (o.parked) { this.parked.splice(this.parked.indexOf(o), 1); this.flow.cars.push(o); o.parked = 0; o.v = 0; } o.loose = true; o.land ??= new Ground(this.map, B); if (!o.e?.soft?.on) o.land.drop(o.y); o.age = 0; o.calm = 0; o.stun = h; o.T0 = !!o.T; if (h > 1.5) { o.haz = 1; o.off2 = 0; } if (h > 3.5) o.toot = 1;
  }
  slide(o, dt) {
    const B = o.body, E = o.e; o.age += dt; B.hit = 0; if (E?.lies) return; if (E?.soft?.on) { this.s.trace(E, this.s.wetGrip ?? 1); o.x = B.x; o.z = B.z; o.psi = B.psi; o.y = o.land.y; o.sl = o.bank = o.v = o.calm = 0; o.brake = 1; return; } B.px = B.x; B.pz = B.z; B.ppsi = B.psi; if (o.calm < 2) { B.step(dt); o.land.step(dt, false, this.s.wetGrip ?? 1); if (this.near1(o)) o.land.solid(); } o.x = B.x; o.z = B.z; o.psi = B.psi; o.y = o.land.q.y; o.sl = o.land.a; o.bank = o.land.b; o.v = 0; o.brake = 1; o.spin += B.vx * dt / o.t.r; o.calm = B.speed < 0.2 ? o.calm + dt : 0; if (o.calm > 1.6 && o.calm < 1.7 + dt && o.stun < 7 && o.w && !o.T0 && !E?.soft) this.rejoin(o);
  }
  near1(o) { return o.body.speed > 0.05; }
  // A light bump is forgotten: straighten up and drive on.
  rejoin(o) {
    const L = this.L, w = o.w, P = {}; let best = 9, s0 = 0, side = 0; for (let k = -14; k < 26; k++) { const s = o.s + k; if (s < 3 || s > w.len - 8) continue; L.at(w, s, w.lanes[o.l], P); const dx = o.x + Math.sin(o.psi) * o.t.WB / 2 - P.x, dz = o.z + Math.cos(o.psi) * o.t.WB / 2 - P.z, d = Math.hypot(dx, dz); if (d < best) { best = d; s0 = s; side = dx * P.dz - dz * P.dx; o._g = wrapPi(Math.atan2(P.dx, P.dz) - o.psi); } } if (best > 2.4 || Math.abs(o._g) > 0.7) return;
    o.loose = false; o.haz = 0; o.bank = 0; o.s = s0; o.off = clamp(side, -2.4, 2.4); o.v = 0; o.a = 0; o.fx = o.x + Math.sin(o.psi) * o.t.WB / 2; o.fz = o.z + Math.cos(o.psi) * o.t.WB / 2; o.stuck = 0; o.held = 0; o.sure = 0;
  }
  honk() { const c = this.s.me.car, s = Math.sin(c.psi), k = Math.cos(c.psi); for (const o of this.flow.cars) { if (o.loose || !o.w) continue; const dx = o.x - c.x, dz = o.z - c.z, f = dx * s + dz * k, l = dx * k - dz * s; if (f > 2 && f < 42 && Math.abs(l) < 5 && Math.cos(o.psi - c.psi) > 0.5) { o.dodge = Math.max(0, o.w.e.hw - o.w.lanes[o.l] - o.t.W / 2 - 0.1); o.dodgeT = 5; o.hurry = 3; } } }

  // ---------- each frame ----------
  update(dt, H) {
    const { s, fleet: F } = this; if ((this.wait -= dt) < 0) { this.wait = 0.22; this.sweep(); } const P = s.camP, back = (1 - s.acc / (1 / 120)) / 120, W = s.world; F.begin(H ?? 800); let n = 0; for (const o of this.all()) {
      if (o.cop) continue;
      const d = Math.hypot(o.x - P.x, o.z - P.z); if (d > FAR + 20) continue; if (W.night && ((o.g1 = (o.g1 ?? Math.random() * 0.2) - dt) < 0 || !o.glow)) { o.g1 = 0.12 + d * 0.002; o.want = W.glow(o.x, o.y + 1, o.z) ?? [0, 0, 0]; o.glow ??= [...o.want]; } if (o.want) for (let i = 0; i < 3; i++) o.glow[i] = damp(o.glow[i], o.want[i], 9, dt);
      const a = o.parked ? 0 : o.loose ? 0 : clamp(o.a ?? 0, -6, 3); if (dt) { o.pitch = damp(o.pitch ?? 0, a * -0.0045, 5, dt); const lat = o.loose || o.parked ? 0 : clamp(o.v * o.v * Math.tan(o.steer) / o.t.WB, -5, 5); o.roll = damp(o.roll ?? 0, lat * 0.009, 5, dt); }
      const wx = o.loose ? o.body.wx : Math.sin(o.psi) * (o.v ?? 0), wz = o.loose ? o.body.wz : Math.cos(o.psi) * (o.v ?? 0); if (o.e?.soft) { this.stand(o, s.acc / DT, dt); F.hulk(o, d, this.clock); n++; continue; } F.put(o, o.x - wx * back, o.y - (o.sl ?? 0) * (o.v ?? 0) * back, o.z - wz * back, d, this.clock); n++; } s.police?.draw(F); F.end(); this.shown = n;
  }
  // Puts the bent copy where its body is: in the hands of the crash physics, left lying, or sliding on its wheels.
  stand(o, k) {
    const { e } = o, C = this.s.crash, g = e.view.group; if (e.soft.on) { C.place(e, k); return; } if (e.lies) { g.position.set(e.lies.t[0], e.lies.y, e.lies.t[2]); g.quaternion.set(...e.lies.q); return; }
    const M = (this.m1 ??= new THREE.Matrix4()), Q = (this.q1 ??= new THREE.Quaternion()), E = (this.e1 ??= new THREE.Euler()), [f, l, u] = (this.v1 ??= [0, 0, 0].map(() => new THREE.Vector3())), a = e.att; f.set(Math.sin(o.psi), o.sl ?? 0, Math.cos(o.psi)).normalize(); l.set(Math.cos(o.psi), o.bank ?? 0, -Math.sin(o.psi)).normalize(); u.crossVectors(f, l).normalize(); l.crossVectors(u, f); g.quaternion.setFromRotationMatrix(M.makeBasis(l, u, f)); g.position.set(o.x, o.y + (a?.y ?? 0), o.z); if (a) g.quaternion.multiply(Q.setFromEuler(E.set((a.p ?? 0) + o.body.pitch, 0, (a.r ?? 0) + o.body.roll))); e.tilt = u.y;
  }
  horn(o, on, gain = 1, pan = 0) { if (on === this.toots.has(o)) return; if (on) { this.toots.set(o, 0.35 + Math.random() * 0.8); this.s.app.snd.horn(o, true, { kg: o.t.kg > 3000 ? 3000 : o.t.kg + 400 }, gain, pan); } else { this.toots.delete(o); this.s.app.snd.horn?.(o, false); } }
  sounds(dt) {
    const S = this.s.app.snd, P = this.s.camP, rx = Math.cos(this.s.camA), rz = -Math.sin(this.s.camA); for (const [o, t] of [...this.toots]) { if (t - dt < 0) this.horn(o, false); else this.toots.set(o, t - dt); } if (!S.ctx) return;
    for (const o of this.flow.cars) { if (o.stuck > 3.5 && o.who?.me && !(o.cross > 0)) { o.cross = 4 + Math.random() * 5; o.toot = 1; } if (o.cross > 0) o.cross -= dt; if (!o.toot) continue; o.toot = 0; const dx = o.x - P.x, dz = o.z - P.z, d = Math.hypot(dx, dz); if (d < 90 && this.toots.size < 2) this.horn(o, true, 0.75 / (1 + d * d / 500), clamp(-(dx * rx + dz * rz) / Math.max(4, d), -0.8, 0.8)); }
  }
  hush() { for (const o of [...this.toots.keys()]) this.horn(o, false); }
  dispose() { this.hush(); for (const o of this.all()) if (o.e) this.junk(o); this.fleet.dispose(); }
}
