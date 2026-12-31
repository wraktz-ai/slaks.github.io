// Real car bodies: loads the packed meshes in cars/, gives them their materials, and knows their outline so bolt-on parts fit.
//
// A file holds up to five parts: paint (takes the livery), detail (everything solid), inner (cabin), glass and lens.
// Vertices carry position, normal + baked shade, and for the solid parts a colour, roughness, metalness and lamp kind.
import * as THREE from '../vendor/three.module.min.js';
import { MeshoptDecoder as D } from '../vendor/meshopt_decoder.js';
import { ATLAS, CHARTS, ppmOf } from './carbody.js';
import { CAR } from './cars.js';
import { clamp, lerp, mesh, smooth } from './util.js';

export const SCALE = 3.2, WHEEL_SCALE = 1.05;
const files = new Map(), done = new Map();

// ---------- loading ----------
async function unpack(buf) {
  const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n, raw = ([o, l]) => new Uint8Array(buf, base + o, l);
  const arr = (o, k, size, T, filter) => { const out = new Uint8Array(o.v * size); D.decodeVertexBuffer(out, o.v, size, raw(o[k]), filter); return new T(out.buffer); };
  const geo = (o) => {
    const g = new THREE.BufferGeometry(), I = o.v < 65536 ? new Uint16Array(o.i) : new Uint32Array(o.i), N = new THREE.BufferAttribute(arr(o, 'n', 8, Int16Array, 'OCTAHEDRAL'), 4, true);
    g.setAttribute('position', new THREE.BufferAttribute(arr(o, 'p', 8, Int16Array), 4, true)); g.setAttribute('normal', N); g.setAttribute('aN', N);
    D.decodeIndexBuffer(new Uint8Array(I.buffer), o.i, I.BYTES_PER_ELEMENT, raw(o.x)); g.setIndex(new THREE.BufferAttribute(I, 1));
    if (o.c) g.setAttribute('aC', new THREE.BufferAttribute(arr(o, 'c', 4, Uint8Array), 4, true)); g.setAttribute('aM', new THREE.BufferAttribute(o.m ? arr(o, 'm', 4, Uint8Array) : new Uint8Array(o.v * 4), 4, true)); if (o.t) g.setAttribute('aT', new THREE.BufferAttribute(arr(o, 't', 4, Uint16Array), 2, true)); g.computeBoundingSphere();
    if (o.sx) { const J = o.v < 65536 ? new Uint16Array(o.si) : new Uint32Array(o.si), s = g.userData.shade = new THREE.BufferGeometry(); D.decodeIndexBuffer(new Uint8Array(J.buffer), o.si, J.BYTES_PER_ELEMENT, raw(o.sx)); for (const k of ['position', 'aM']) s.setAttribute(k, g.attributes[k]); s.setIndex(new THREE.BufferAttribute(J, 1)); s.boundingSphere = g.boundingSphere; } return g;
  };
  const pic = async (at, srgb) => { const im = await createImageBitmap(new Blob([raw(at)], { type: 'image/webp' }), { premultiplyAlpha: 'none' }), t = new THREE.Texture(im); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t; };
  if (h.lods) return { ...h, geo: h.lods.map((o) => geo(o)) };
  const d = { ...h, geo: {}, refs: 0 }; for (const [k, o] of Object.entries(h.lod)) d.geo[k] = geo(o);
  if (h.rider) { const g = d.geo.skin, o = h.lod.skin; g.setAttribute('skinIndex', new THREE.BufferAttribute(arr(o, 'j', 4, Uint8Array), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(arr(o, 'w', 4, Uint8Array), 4, true)); if (g.attributes.aT) g.setAttribute('uv', g.attributes.aT); if (h.tex) { d.map = await pic(h.tex); d.nor = await pic(h.nor); } return d; } // see rider.js
  if (h.bike) { for (const [k, o] of Object.entries(h.lod)) { const g = d.geo[k]; if (o.b < o.i) g.addGroup(0, o.i - o.b, 0); if (o.b) g.addGroup(o.i - o.b, o.b, 1); } if (h.tex) d.map = await pic(h.tex, true); return d; } // see bikeview.js
  { const { NS, NX, NY, at } = h.prof, q = new Int16Array(raw(at).slice().buffer); let o = 0; const cut = (len) => { const r = q.subarray(o, o + len); o += len; return r; }; d.tab = { top: cut(NS * NX), side: cut(NS * NY), front: cut(NY * NX), rear: cut(NY * NX), sill: cut(NS), lipF: cut(NX * 2), lipR: cut(NX * 2) }; }
  if (h.tex) d.map = await pic(h.tex, true);
  // where the lamps are, for their glow at night, and where a factory wing sits
  d.lamps = {}; for (const [k, name, end] of [[1, 'head', 1], [2, 'tail', -1]]) { let best = [0, 0, 0, 3]; for (const g of [d.geo.detail, d.geo.lens]) { if (!g) continue; const p = g.attributes.position, m = g.attributes.aM.array, s = [0, 0, 0, 0]; for (let i = 0; i < p.count; i++) if (m[i * 4 + 2] === k && p.getX(i) > 0.04 && p.getZ(i) * end > 0) { s[0] += p.getX(i); s[1] += p.getY(i); s[2] += p.getZ(i); s[3]++; } if (s[3] > best[3]) best = s; } if (best[3] > 3) d.lamps[name] = best.slice(0, 3).map((v) => v / best[3] * SCALE); }
  { const g = d.geo.paint, p = g.attributes.position, m = g.attributes.aM.array; let a = 9, b = -9, n = 0; for (let i = 0; i < p.count; i++) if (m[i * 4 + 3] > 127) { const z = p.getZ(i) * SCALE; a = Math.min(a, z); b = Math.max(b, z); n++; } d.wing = n ? { z: (a + b) / 2, chord: Math.max(0.15, b - a) } : null; }
  return d;
}
export function load(name) {
  let p = files.get(name); if (!p) { p = D.ready.then(() => mesh(`cars/${name}`)).then(unpack).then((d) => { done.set(name, d); return d; }); files.set(name, p); p.catch(() => files.delete(name)); } return p;
}
export const peek = (name) => done.get(name) ?? null;
// The rim a setup asks for: a model's own wheel ("m:ae86"), the car's factory wheel (some share one), or a style built in code.
export const rimModel = (id, style) => (style === 'stock' ? CAR[id]?.rimOf ?? id : style?.startsWith('m:') ? style.slice(2) : null);
// Gets everything needed to draw a car. Falls back on the light body if the full one can't be had.
export async function loadCar(id, setup, small = false) {
  if (CAR[id]?.bike) { const n = small ? ['.s', ''] : ['', '.s'], get = (f) => load(f + n[0]).catch(() => load(f + n[1])); return (await Promise.all([get('b_' + id), get('rider').catch(() => null)]))[0]; }
  const names = small ? [`${id}.s`, id] : [id, `${id}.s`], rim = rimModel(id, setup?.rim?.style), body = load(names[0]).catch(() => load(names[1]));
  await Promise.all([body, rim ? load(`w_${rim}`).catch(() => null) : null]); return body;
}
export const body = (id, small) => (small ? peek(`${id}.s`) ?? peek(id) : peek(id) ?? peek(`${id}.s`));

// ---------- materials ----------
const VARY = 'varying vec3 vO; varying vec3 vNo; varying float vAo; flat varying float vWg;\n';
const VERT_HEAD = `attribute vec4 aN; attribute vec4 aM; uniform vec4 uFl; uniform vec4 uAr; uniform float uWing;\n${VARY}`;
// Wide arches push the skin outwards round each wheel; a factory wing folds away when another one is fitted.
const FLARE = `vec3 fp = position.xyz * ${SCALE.toFixed(1)}; vec2 q0 = vec2(fp.z - uFl.x, fp.y - uAr.z), q1 = vec2(fp.z - uFl.y, fp.y - uAr.z); float r0 = length(q0), r1 = length(q1), k0 = smoothstep(uAr.x + .02, uAr.x + .3, r0), k1 = smoothstep(uAr.y + .02, uAr.y + .3, r1), sideK = smoothstep(uAr.w - .16, uAr.w, abs(fp.x)) * sign(fp.x); float push = (uFl.z * (1. - k0) + uFl.w * (1. - k1)) * sideK;`;
const NORM = `float t0 = clamp((r0 - uAr.x - .02) / .28, 0., 1.), t1 = clamp((r1 - uAr.y - .02) / .28, 0., 1.); vec2 gr = -(uFl.z * 6. * t0 * (1. - t0) / .28 * q0 / max(r0, .01) + uFl.w * 6. * t1 * (1. - t1) / .28 * q1 / max(r1, .01)) * sideK; objectNormal = normalize(objectNormal - vec3(0., gr.y, gr.x) * objectNormal.x);`;
const vert = (s, extra = ['', ''], bent) => s.replace('#include <common>', `#include <common>\n${VERT_HEAD}${extra[0]}${bent ? BENT : ''}`).replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${FLARE}${NORM}\nvNo = objectNormal;${bent ? ' vec3 bp = fp + vec3(push, 0., 0.); bend(bp, objectNormal);' : ''}`).replace('#include <begin_vertex>', `${bent ? `vec3 transformed = bp / ${SCALE.toFixed(1)};` : `vec3 transformed = position.xyz; transformed.x += push / ${SCALE.toFixed(1)};`} vO = fp; vAo = aN.w; vWg = step(.5, aM.w); if (vWg > .5 && uWing < .5) transformed = vec3(0., .1, 0.);\n${extra[1]}`);
// Baked shade darkens light from all round, and the reflections in places that can't see the sky.
export const AO = `{ float dnv = saturate(dot(normal, normalize(vViewPosition))), ao = vAo * vAo * (3. - 2. * vAo); ao = mix(ao, vAo, .5);\n#ifdef INNER\n ao = .3 + .15 * vAo;\n#endif\n reflectedLight.indirectDiffuse *= ao; float so = clamp(pow(dnv + ao, exp2(-16. * roughnessFactor - 1.)) - 1. + ao, 0., 1.); reflectedLight.indirectSpecular *= so; reflectedLight.directSpecular *= mix(1., so, .5);\n#ifdef USE_CLEARCOAT\n clearcoatSpecularIndirect *= clamp(vAo * 1.9 - .55, 0., 1.);\n#endif\n#ifdef USE_SHEEN\n sheenSpecularIndirect *= ao;\n#endif\n }`;
// A bent body: every point of the car moves with a coarse grid of shifts worked out by the crash physics (wreck.js). The grid also says how badly the
// metal is crumpled there. Paint keeps to the car's original shape, so a livery bends with the panel it is on.
export const BENT = `uniform highp sampler3D uLat; uniform vec3 uLo, uLs; varying float vDm; varying vec3 vP;
float bh(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float bn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(bh(i), bh(i + vec3(1., 0., 0.)), f.x), mix(bh(i + vec3(0., 1., 0.)), bh(i + vec3(1., 1., 0.)), f.x), f.y), mix(mix(bh(i + vec3(0., 0., 1.)), bh(i + vec3(1., 0., 1.)), f.x), mix(bh(i + vec3(0., 1., 1.)), bh(i + 1.), f.x), f.y), f.z); }
vec4 lat(vec3 p) { return textureLod(uLat, (p - uLo) * uLs, 0.); }
void bend(inout vec3 p, inout vec3 n) { vP = p; vec4 a = lat(p); vec3 cx = vec3(1., 0., 0.) + (lat(p + vec3(.1, 0., 0.)).xyz - a.xyz) * 10., cy = vec3(0., 1., 0.) + (lat(p + vec3(0., .1, 0.)).xyz - a.xyz) * 10., cz = vec3(0., 0., 1.) + (lat(p + vec3(0., 0., .1)).xyz - a.xyz) * 10.; vec3 m = cross(cy, cz) * n.x + cross(cz, cx) * n.y + cross(cx, cy) * n.z; n = normalize(m + n * .02); vec3 q = p * 7.1; p += a.xyz + (vec3(bn(q), bn(q + 7.3), bn(q + 13.7)) - .5) * .075 * a.w; vDm = a.w; }
`;
// Which loose part of the car a point belongs to: 1 bonnet, 2 boot lid, 3 and 4 bumpers, 5 and 6 doors, 7 and 8 mirrors, 9 wing. In step with partAt in wreck.js.
export const PARTS = `uniform vec4 uRg[5]; uniform vec2 uHd[12]; uniform int uGone, uOnly; uniform highp sampler3D uScf; varying float vDm; varying vec3 vP; uniform vec3 uLo, uLs;
int partOf(vec3 p, float wing) { if (wing > .5) return 9; float s = uRg[4].w - p.z, x = abs(p.x);
 if (x > uRg[0].x && p.y > uRg[0].y && s > uRg[0].z && s < uRg[0].w) return p.x > 0. ? 7 : 8;
 if (s < uRg[1].x && p.y < uRg[1].y) return 3; if (s > uRg[1].z && p.y < uRg[1].w) return 4;
 if (s > uRg[2].x && s < uRg[2].y && x < uRg[2].z && p.y > uRg[2].w) return 2;
 if (s < uRg[4].y && p.y > uRg[4].x + uRg[4].z * s) { bool c = false; for (int i = 0, j = 11; i < 12; j = i++) if ((uHd[i].y > x) != (uHd[j].y > x) && s < (uHd[j].x - uHd[i].x) * (x - uHd[i].y) / (uHd[j].y - uHd[i].y + 1e-5) + uHd[i].x) c = !c; if (c) return 1; }
 if (s > uRg[3].x && s < uRg[3].y && p.y > uRg[3].z && p.y < uRg[3].w && x > .55) return p.x > 0. ? 5 : 6;
 return 0; }
void loose(float wing) { if (uGone == 0 && uOnly == 0) return; int k = partOf(vP, wing); if (uOnly != 0) { if (k != uOnly) discard; } else if (((uGone >> k) & 1) == 1 && k > 0) discard; }
vec4 scf(vec3 p) { return texture(uScf, (p - uLo) * uLs); }
float vn2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1., 0.), vec2(127.1, 311.7)), dot(i + vec2(0., 1.), vec2(127.1, 311.7)), dot(i + 1., vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
`;
// Creased metal has flat facets, whatever the smooth body looked like before.
const CREASE = `#include <normal_fragment_begin>\n { vec3 fn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); fn *= sign(dot(fn, normal)); normal = normalize(mix(normal, fn, .72 * smoothstep(.04, .5, vDm))); nonPerturbedNormal = normal; }`;
// Scraped paint: scratches that run along the car, down to primer and then to bare metal the harder it rubbed, chips and dirt in the folds.
// The finest ones melt into an even tone where a pixel is too coarse for them.
const SCRAPE = `{ vec4 w = scf(vP); vec2 q = abs(vNo.y) > .7 ? vP.xz : vP.yz; float fold = smoothstep(.35, 1., vDm), k = clamp(w.r * 1.2 + fold * .3, 0., 1.), near = 1. - smoothstep(.35, 1.2, fwidth(q.x) * 190.), mid = 1. - smoothstep(.35, 1.2, fwidth(q.x) * 70.), a = mix(.5, vn2(q * vec2(190., 3.4)), near), b = mix(.5, vn2(q * vec2(70., 1.9) + 7.), mid), c = vn2(q * vec2(33., 27.) + 3.), s = a * .5 + b * .5, r = .05 + .1 * (1. - mid), e = mix(.84, .43, k);
 float bare = smoothstep(e, e + r, s) * smoothstep(.04, .2, k), prim = max(smoothstep(e - .1, e - .02, s) * .8, smoothstep(.66, .72, c * .8 + k * .24)) * smoothstep(.05, .3, k); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.27, .265, .26), prim); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5, .5, .51), bare * .9); vBare = bare; diffuseColor.rgb *= 1. - .35 * smoothstep(.3, 1., vDm); }`;
// Large panels with a soft edge lend their middle a direction that can point away from the eye, and the paint would turn into a pure mirror there. It is bent back towards the real face.
const FACE = `{ vec3 ev = normalize(vViewPosition), fn = cross(dFdx(vViewPosition), dFdy(vViewPosition)); fn /= max(length(fn), 1e-9); float fb = dot(fn, ev); if (fb < 0.) { fn = -fn; fb = -fb; } float fa = dot(normal, ev), fg = fb * .75; if (fa < fg) { normal = normalize(mix(normal, fn, (fg - fa) / max(fb - fa, .001)));\n#ifdef USE_CLEARCOAT\n clearcoatNormal = normal;\n#endif\n } }`;
const px = ATLAS.ppm.toFixed(1), C = CHARTS, W = ATLAS.w.toFixed(1), H = ATLAS.h.toFixed(1), f1 = (v) => v.toFixed(1);
// Which flat view of the car a point belongs to. Kept in step with `panelUv` below.
const SKIN = `uniform vec4 uCar; uniform vec2 uWb; vec2 atl(int k, vec3 p, float o) {
 if (k == 0) return vec2(-p.z * uCar.z + o * (${f1(C.left.x)} + uCar.x * uCar.z), -p.y * uCar.z + o * ${f1(C.left.y + C.left.h)});
 if (k == 1) return vec2(p.z * uCar.z + o * (${f1(C.right.x)} + (uCar.y - uCar.x) * uCar.z), -p.y * uCar.z + o * ${f1(C.right.y + C.right.h)});
 if (k == 2) return vec2(-p.z * uCar.z + o * (${f1(C.top.x)} + uCar.x * uCar.z), p.x * uCar.z + o * ${f1(C.top.y + C.top.h / 2)});
 if (k == 3) return vec2(p.x * uCar.z + o * ${f1(C.front.x + C.front.w / 2)}, -p.y * uCar.z + o * ${f1(C.front.y + C.front.h)});
 if (k == 4) return vec2(-p.x * uCar.z + o * ${f1(C.rear.x + C.rear.w / 2)}, -p.y * uCar.z + o * ${f1(C.rear.y + C.rear.h)});
 return vec2(p.x * ${px} + o * ${f1(C.wing.x + C.wing.w / 2)}, -p.z * uWb.y + o * (${f1(C.wing.y + C.wing.h / 2)} + uWb.x * uWb.y)); }
vec4 box(int k) { return k == 0 ? vec4(${[C.left.x, C.left.y, C.left.x + C.left.w, C.left.y + C.left.h].map(f1)}) : k == 1 ? vec4(${[C.right.x, C.right.y, C.right.x + C.right.w, C.right.y + C.right.h].map(f1)}) : k == 2 ? vec4(${[C.top.x, C.top.y, C.top.x + C.top.w, C.top.y + C.top.h].map(f1)}) : k == 3 ? vec4(${[C.front.x, C.front.y, C.front.x + C.front.w, C.front.y + C.front.h].map(f1)}) : k == 4 ? vec4(${[C.rear.x, C.rear.y, C.rear.x + C.rear.w, C.rear.y + C.rear.h].map(f1)}) : vec4(${[C.wing.x, C.wing.y, C.wing.x + C.wing.w, C.wing.y + C.wing.h].map(f1)}); }
int chart(vec3 p, vec3 n, float wing) { vec3 a = abs(n); float s = uCar.x - p.z; if (wing > .5) return a.y > a.x ? 5 : (p.x > 0. ? 0 : 1); if (n.y > max(a.x, a.z) && p.y > .5) return 2; if (s < .95 && (n.z > a.x || (a.y > a.x && s < .4))) return 3; if (s > uCar.y - .95 && (-n.z > a.x || (a.y > a.x && s > uCar.y - .4))) return 4; return p.x > 0. ? 0 : 1; }
`;
const MAP = `{ int k = chart(vO, normalize(vNo), vWg); vec4 b = box(k); vec2 t = clamp(atl(k, vO, 1.), b.xy + 2., b.zw - 2.), gx = atl(k, dFdx(vO), 0.), gy = atl(k, dFdy(vO), 0.), m = vec2(1. / ${W}, -1. / ${H}); diffuseColor *= textureGrad(map, vec2(t.x / ${W}, 1. - t.y / ${H}), gx * m, gy * m); }`;
export function panelUv(p, n, wing, d, { L, H }) {
  const ppm = ppmOf({ L, H });
  const a = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)], zF = d.size.hi[2], s = zF - p.z; let k = p.x > 0 ? 'left' : 'right'; if (wing && d.wing) k = a[1] > a[0] ? 'wing' : k; else if (n.y > Math.max(a[0], a[2]) && p.y > 0.5) k = 'top'; else if (s < 0.95 && (n.z > a[0] || (a[1] > a[0] && s < 0.4))) k = 'front'; else if (s > L - 0.95 && (-n.z > a[0] || (a[1] > a[0] && s > L - 0.4))) k = 'rear';
  const c = C[k], P = k === 'wing' ? ATLAS.ppm : ppm, x = k === 'left' ? c.x + s * P : k === 'right' ? c.x + (L - s) * P : k === 'top' ? c.x + s * P : k === 'rear' ? c.x + c.w / 2 - p.x * P : c.x + c.w / 2 + p.x * P, y = k === 'top' ? c.y + c.h / 2 + p.x * P : k === 'wing' ? c.y + c.h / 2 + (d.wing.z - p.z) * wingPx(d) : c.y + c.h - p.y * P;
  return new THREE.Vector2(clamp(x, c.x + 2, c.x + c.w - 2) / ATLAS.w, 1 - clamp(y, c.y + 2, c.y + c.h - 2) / ATLAS.h);
}
const wingPx = (d) => C.wing.h * 0.8 / (d.wing.chord * 1.1);

// Spider's web in a cracked pane, drawn round the point that was struck. Panes: 0 windscreen, 1 rear window, 2 left, 3 right.
const PANES = `uniform vec2 uGz; uniform vec4 uPn; uniform vec3 uPc[4];
int paneOf(vec3 p, vec3 n) { float s = uRg[4].w - p.z; if (abs(n.x) < .75 && s < uGz.x) return 0; if (abs(n.x) < .75 && s > uGz.y) return 1; if (abs(n.x) < .4) return 4; return p.x > 0. ? 2 : 3; }
float web(vec2 q, float amt) { float r = length(q) + 1e-3, a = atan(q.y, q.x) * 2.5465, l = log(r * 14. + 1.) * 2.6, i = floor(l), w = .0045 / r; float ray = abs(fract(a + bh2(vec2(i, 3.)) * .5 + vn2(q * 6.) * .3) - .5), ring = abs(fract(l + bh2(vec2(floor(a * 1.01), 9.)) * .8 + vn2(q * 11.) * .5) - .5); float on = step(r, amt * (1.1 + .7 * vn2(vec2(a * 2., 1.)))); return on * max(max(smoothstep(.5 - w - .015, .5 - w * .4, ray) * .8, smoothstep(.455, .495, ring) * .5 * step(.35, vn2(q * 5. + 3.))), exp(-r * 17.)); }
`;
const HASH2 = 'float bh2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }\n';
// What a wreck needs on top of a car's normal materials. x: its own uniforms, see wreck.js.
function ruin(s, kind) {
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nfloat vBare = 0.; ${kind === 'bolt' ? 'uniform float uWgP;' : ''}`).replace('#include <clipping_planes_fragment>', `loose(${kind === 'bolt' ? 'uWgP' : 'vWg'});\n#include <clipping_planes_fragment>`).replace('#include <normal_fragment_begin>', CREASE);
  if (kind === 'skin') s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `${SCRAPE}\n#include <color_fragment>`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(max(roughnessFactor, .6 * smoothstep(.3, 1., vDm)), .46, vBare);').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, .8, vBare);').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n material.clearcoat *= (1. - vBare) * (1. - .75 * smoothstep(.25, .9, vDm));\n#endif');
  else if (kind === 'detail' || kind === 'inner') s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'if (vK > .003) { float ok = vP.z > 0. ? (vP.x > 0. ? uLit.x : uLit.y) : (vP.x > 0. ? uLit.z : uLit.w); totalEmissiveRadiance *= ok; diffuseColor.rgb *= .35 + .65 * ok; }\n if (!gl_FrontFacing) diffuseColor.rgb *= .3;');
}
// One set of materials per car on screen. `cheap` leaves out the clear coat for small phones and distant rivals. w: uniforms of a wreck, for the bent version.
export function skins(d, def, cheap, w = null) {
  const u = w ?? { uFl: { value: new THREE.Vector4(def.WB / 2, -def.WB / 2, 0, 0) }, uAr: { value: new THREE.Vector4(0.36, 0.36, 0.32, 0.6) }, uWing: { value: 1 }, uCar: { value: new THREE.Vector4(d.size.hi[2], def.L, ppmOf(def), 0) }, uWb: { value: new THREE.Vector2(d.wing?.z ?? 0, d.wing ? wingPx(d) : 1) }, uLamp: { value: new THREE.Vector4(0.1, 0.12, 0.1, 0.05) }, uHead: { value: new THREE.Color('#fff4dc') }, uAtlas: { value: d.map ?? null } };
  const patch = (m, key, fn) => { m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); fn(s); }; m.customProgramCacheKey = () => key + (w ? 'W' : ''); if (w && !m.transparent) m.side = THREE.DoubleSide; return m; }, WH = w ? PARTS + HASH2 + 'uniform vec4 uLit;\n' : '', Std = THREE.MeshStandardMaterial, Phys = cheap ? Std : THREE.MeshPhysicalMaterial, frag = (s, head) => { s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${VARY}${head}${WH}`).replace('#include <aomap_fragment>', AO).replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>\n${FACE}`); };
  const skin = patch(new Phys(cheap ? {} : { clearcoatRoughness: 0.03 }), 'skin' + cheap, (s) => { s.vertexShader = vert(s.vertexShader, undefined, w); frag(s, SKIN); s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', MAP); if (w) ruin(s, 'skin'); });
  const SV = 'attribute vec4 aC; varying vec4 vC; varying vec2 vM; flat varying float vK;', SF = 'varying vec4 vC; varying vec2 vM; flat varying float vK; uniform vec4 uLamp; uniform vec3 uHead; vec3 lin3(vec3 c) { return c * (c * (c * .305306011 + .682171111) + .012522878); }\n', tx = !!d.map;
  const lampGlow = 'float lk = vK * 255.; if (lk > .5) { vec3 lc = diffuseColor.rgb; totalEmissiveRadiance += lk < 1.5 ? uHead * lc * uLamp.x : lk < 2.5 ? lc * vec3(1.25, .55, .5) * uLamp.y : lk < 3.5 ? lc * uLamp.z : lc * uLamp.w; }';
  const solid = (key) => patch(new Std(), key + tx, (s) => {
    if (key === 'inner') s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n#define INNER');
    s.vertexShader = vert(s.vertexShader, [SV + (tx ? 'attribute vec2 aT; varying vec2 vT;' : ''), 'vC = aC; vM = aM.xy; vK = aM.z;' + (tx ? 'vT = aT;' : '')], w); frag(s, SF + (tx ? 'varying vec2 vT; uniform sampler2D uAtlas;\n' : ''));
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `diffuseColor.rgb = lin3(vC.rgb); ${tx ? 'if (vT.x + vT.y > .001) diffuseColor.rgb *= texture2D(uAtlas, vT).rgb;' : ''}`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vM.y; if (vK > .003 && vK < .0059) { diffuseColor.rgb *= .5; metalnessFactor = max(metalnessFactor, .55); roughnessFactor = min(roughnessFactor, .2); }').replace('#include <emissivemap_fragment>', w ? `${lampGlow}\n#include <emissivemap_fragment>` : lampGlow); if (w) ruin(s, key);
  });
  // Glass keeps its reflections at full strength however clear it is.
  const clear = (key, lens) => { const m = patch(new Std({ transparent: true, depthWrite: false, roughness: 0.03, metalness: 0 }), key, (s) => {
    s.vertexShader = lens ? vert(s.vertexShader, [SV, 'vC = aC; vM = aM.xy; vK = aM.z;'], w) : vert(s.vertexShader, undefined, w); frag(s, lens ? SF : ''); if (w) { ruin(s, key); s.fragmentShader = s.fragmentShader.replace('float vBare = 0.;', `float vBare = 0.;`).replace(HASH2, HASH2 + (lens ? '' : PANES)); } s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', '').replace(AO, '').replace('#include <opaque_fragment>', 'gl_FragColor = vec4(totalDiffuse * diffuseColor.a + totalSpecular + totalEmissiveRadiance, clamp(diffuseColor.a + max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b)) * .5, 0., 1.));');
    if (w && !lens) s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '{ int k = paneOf(vP, normalize(vNo)); if (k < 4) { float c = uPn[k]; if (c > 1.5) discard; if (c > .01) { vec3 o = vP - uPc[k]; vec2 q = k == 0 ? vec2(o.x, o.y * .5 - o.z * .87) : k == 1 ? vec2(o.x, o.y * .5 + o.z * .87) : o.zy; float l = web(q, c); diffuseColor = mix(diffuseColor, vec4(.62, .68, .68, .8), clamp(l, 0., 1.)); } } }');
    if (lens) s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `diffuseColor = vec4(lin3(vC.rgb), vC.a);${w ? ' { float ok = vP.z > 0. ? (vP.x > 0. ? uLit.x : uLit.y) : (vP.x > 0. ? uLit.z : uLit.w); if (ok < .5) { float g = vn2(vP.xy * 23.) * .6 + vn2(vP.yz * 41.) * .4; if (g > .46) discard; diffuseColor.rgb *= .5; } vBare = ok; }' : ''}`).replace('#include <emissivemap_fragment>', `${lampGlow} totalEmissiveRadiance *= .8${w ? ' * vBare' : ''};`); }); m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor; return m; };
  const depth = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), 'cardepth', (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aM; uniform float uWing;${w ? '\n' + BENT : ''}`).replace('#include <begin_vertex>', `vec3 transformed = position.xyz;${w ? ` { vec3 bp = transformed * ${SCALE.toFixed(1)}, bm = vec3(0., 1., 0.); bend(bp, bm); transformed = bp / ${SCALE.toFixed(1)}; }` : ''} if (aM.w > .5 && uWing < .5) transformed = vec3(0., .1, 0.);`); });
  // The inside of the sheet metal. Many models have it lying right on the outside, so it is drawn by itself and a touch further back.
  let under = null; if (w) { skin.side = THREE.FrontSide; under = patch(new Std({ color: '#141416', roughness: 0.85 }), 'under', (s) => { s.vertexShader = vert(s.vertexShader, undefined, w); frag(s, ''); ruin(s, 'under'); }); Object.assign(under, { side: THREE.BackSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 12 }); }
  return { u, skin, under, detail: solid('detail'), inner: solid('inner'), glass: clear('glass', false), lens: clear('lens', true), depth };
}
// The same bending for things built in metres on the car: bolt-on parts, the number plate, the engine bay.
export function bendy(m, u, key) { const m2 = m.clone(); m2.side = THREE.DoubleSide; m2.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${BENT}`).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 bp = position; bend(bp, objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed = bp;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${PARTS}`); ruin(s, 'bolt'); }; m2.customProgramCacheKey = () => 'bendy' + key; return m2; }
// Rims from the models: white parts take the chosen colour, the rest keep their own.
export function rimSkin() { const m = new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.75 }); m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aC; varying vec4 vC;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvC = aC;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vC;').replace('#include <color_fragment>', 'diffuseColor.rgb = mix(pow(vC.rgb, vec3(2.2)), diffuseColor.rgb, step(.5, vC.a));'); }; m.customProgramCacheKey = () => 'rimmodel'; return m; }

// ---------- outline ----------
// The car's shape as smooth lookups along its length: used to seat wings, skirts, splitters and arches.
export function outline(d, def, wide = 0) {
  const { NS, NX, NY, HW, H: hi } = d.prof, T = d.tab, zF = d.size.hi[2], zB = d.size.lo[2], L = def.L, q = 1 / 2000, X = HW * 0.985, sAt = (s) => clamp((s - 0.004) / (zF - zB - 0.008), 0, 1) * (NS - 1);
  // blends the four nearest samples, skipping rays that missed
  const pick = (tab, w, u, v, ok, best) => { const h = tab.length / w, i = clamp(Math.floor(u), 0, h - 2), j = clamp(Math.floor(v), 0, w - 2), a = clamp(u - i, 0, 1), b = clamp(v - j, 0, 1); let sum = 0, k = 0, m = -9; for (const [di, dj, wt] of [[0, 0, (1 - a) * (1 - b)], [0, 1, (1 - a) * b], [1, 0, a * (1 - b)], [1, 1, a * b]]) { const y = tab[(i + di) * w + j + dj] * q; if (!ok(y)) continue; m = Math.max(m, y); sum += y * (wt + 1e-6); k += wt + 1e-6; } return k ? (best ? m : sum / k) : null; };
  const top = (s, x) => { for (let t = Math.abs(x); t >= 0; t -= 0.05) { const y = pick(T.top, NX, sAt(s), t / X * (NX - 1), (v) => v > 0); if (y != null) return y; } return 0.5; }, okS = (v) => v > 0 && v <= HW + 0.004, side = (s, y, best) => pick(T.side, NY, sAt(s), (y - 0.06) / (hi - 0.06) * (NY - 1), okS, best) ?? HW * 0.9;
  const hw = (s) => { let m = 0; const i = Math.round(sAt(s)); for (let j = 0; j < NY; j++) { const v = T.side[i * NY + j] * q; if (okS(v)) m = Math.max(m, v); } return m || HW * 0.9; }, bot = (s) => { const u = sAt(s), i = Math.floor(u), a = T.sill[i] * q, b = T.sill[Math.min(NS - 1, i + 1)] * q; return a > 0 && b > 0 ? lerp(a, b, u - i) : Math.max(a, b) > 0 ? Math.max(a, b) : 0.16; }, sh = (s) => top(s, hw(s) * 0.9);
  const face = (tab, x, y, sgn) => { const i = clamp((y - 0.06) / (hi - 0.06), 0, 1) * (NY - 1), z = pick(tab, NX, i, clamp(Math.abs(x) / X, 0, 1) * (NX - 1), (v) => Math.abs(v) < 5); return z ?? (sgn > 0 ? zF : zB); };
  const arch = def.arch ?? [def.tyre.rF + 0.035, def.tyre.rR + 0.035], axF = def.FO, axR = def.FO + def.WB, cy = (def.tyre.rF + def.tyre.rR) / 2 + (def.drop ?? 0), amp = [wide * 0.055, wide * 0.065];
  const pr = { L, zF, zB, axF, axR, arch, cy, amp, f: { hw, sh, bot, sin: (s) => Math.max(0, hw(s) - side(s, bot(s) + 0.05, true)), top: (s) => top(s, 0) }, yTop: (s, t = 0) => top(s, Math.abs(t) * hw(s)), topAt: top, sideAt: side, edgeX: hw, nose: (x, y) => face(T.front, x, y, 1), tail: (x, y) => face(T.rear, x, y, -1),
    flareAt: (s, y) => { let v = 0; for (const i of [0, 1]) v += amp[i] * (1 - smooth(arch[i] + 0.02, arch[i] + 0.3, Math.hypot(s - (i ? axR : axF), y - cy))); return v; },
    map: (A, B, c) => { const s = A * L, y = lerp(bot(s), sh(s), B); return { s, y, x: (side(s, y, true) + pr.flareAt(s, y)) * c }; },
    // bottom edge of a bumper, from the centre line round to the wheel arch
    hem: (end, back) => { const t = end ? T.lipR : T.lipF, pts = []; let last = null; for (let i = 0; i < NX; i++) { const x = X * i / (NX - 1), y = t[i * 2] * q, z = t[i * 2 + 1] * q; if (y <= 0 || x > hw(end ? L - 0.25 : 0.25) - 0.03) continue; if (last && (Math.abs(z - last[2]) > 0.22 || Math.abs(y - last[1]) > 0.12)) continue; last = [x, y, z]; pts.push(last); } const e = pts.length ? pts[pts.length - 1] : [0, 0.18, end ? zB : zF], s0 = zF - e[2]; for (let i = 1; i <= 5; i++) { const s = end ? s0 - (s0 - (L - back)) * i / 5 : s0 + (back - s0) * i / 5; if (end ? s > s0 : s < s0) continue; const y = bot(s); if (Math.abs(y - pts[pts.length - 1]?.[1]) > 0.09) continue; pts.push([side(s, y + 0.03, true), y, zF - s]); } return pts; } };
  return pr;
}
