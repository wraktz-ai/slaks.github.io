// Trees and bushes. Each was photographed from eight sides together with the way light falls on it from every direction;
// it stands in the world as a card that turns to the viewer and shows the two nearest photographs.
import * as THREE from '../vendor/three.module.min.js';
import { picture } from './look.js';

// width and height in metres as modelled, colour correction
const KIND = {
  firA: [7.05, 18.816, [0.62, 0.86, 0.72]], firB: [6.422, 13.948, [0.62, 0.86, 0.72]], firAs: [7.05, 18.816, [0.8, 0.92, 0.95]], firBs: [6.422, 13.948, [0.8, 0.92, 0.95]], cherry: [25.852, 19.312, [1, 1, 1]], jac: [25.852, 19.312, [0.78, 1.1, 0.72]], isl1: [5.725, 5.006, [0.8, 1.02, 0.8]], isl2: [6.603, 3.389, [0.8, 1.02, 0.8]],
  luc: [2.367, 2.315, [0.85, 1, 0.8]], bur: [5.752, 3.208, [1, 1, 0.9]], roo: [1.079, 0.537, [1.35, 1.2, 1]], oth: [1.318, 1.864, [0.9, 1, 0.9]], quiver1: [1.343, 2.674, [1.05, 1, 0.92]], quiver2: [0.984, 1.419, [1.05, 1, 0.92]], tuft: [0.304, 0.143, [1.15, 1.25, 0.9]],
};
export async function loadPlants(names, small) {
  const get = async (n, color) => { const t = new THREE.Texture(await picture(`tex/${n}.webp`)); if (small && t.image.width > 1024) { const c = document.createElement('canvas'); c.width = t.image.width / 2; c.height = t.image.height / 2; c.getContext('2d').drawImage(t.image, 0, 0, c.width, c.height); t.image = c; } t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 2; t.needsUpdate = true; return t; };
  return Object.fromEntries(await Promise.all(names.map(async (n) => { const [a, l] = await Promise.all([get('t_' + n, true), get(`t_${n}_l`, false)]); return [n, { a, l }]; })));
}

const CARD = /* glsl */`
attribute vec4 spot; attribute vec3 look; uniform vec2 size; uniform vec3 sun; varying vec2 vA; varying vec3 vS;
#ifndef ONE
varying vec2 vB; varying vec3 vR; varying float vT;
#endif
vec2 cell(float k, vec2 q) { k = mod(k, 8.); return vec2((mod(k, 4.) + q.x)*.25, 1. - (floor(k*.25) + 1. - q.y)*.5); }
vec3 card(vec2 v) { // v: level direction from the plant towards the viewer
  vec2 q = vec2(position.x + .5, position.y); float f = fract(atan(v.y, v.x)*.15915494 - look.x)*8., s = atan(sun.z, sun.x), a = floor(f), t = f - a; q = mix(vec2(.004), vec2(.996), q);
#ifdef ONE
  a = floor(f + .5);
#else
  vT = smoothstep(.3, .7, t); vB = cell(a + 1., q); float h = s - (look.x + (a + 1.)*.125)*6.2831853; vR = vec3(cos(h), sin(h), 0.);
#endif
  float g = s - (look.x + a*.125)*6.2831853; vS = vec3(cos(g), sin(g), look.y); vA = cell(a, q); return spot.xyz + vec3(v.y, 0., -v.x)*position.x*size.x*spot.w + vec3(0., position.y*size.y*spot.w*look.z, 0.); }`;

// list: [x, y, z, scale, tint, stretch]
export function addPlants(w, name, list, { cast = true, chunk = 110 } = {}) {
  if (!list.length || !w.plants[name]) return; const [W, H, tone] = KIND[name], pic = w.plants[name], { e, q } = w, one = !q.std, v3 = (a) => new THREE.Vector3(...a), size = new THREE.Vector2(W, H), sun = w.sunDir;
  const mat = w.mat(new THREE.ShaderMaterial({ defines: one ? { ONE: 1 } : {}, fog: true, side: THREE.DoubleSide, alphaToCoverage: !!w.aa, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), a: { value: pic.a }, l: { value: pic.l }, size: { value: size }, sun: { value: sun }, beam: { value: v3(e.beam.map((v, i) => v * tone[i] / Math.PI)) }, amb: { value: v3(e.amb.map((v, i) => (v * 0.62 + e.gnd[i] * Math.PI * 0.38) * tone[i] / Math.PI)) }, glow: { value: v3(e.beam.map((v) => Math.min(0.55, v * 0.055))) }, px: { value: new THREE.Vector2(pic.a.image.width, pic.a.image.height) } },
    vertexShader: `#include <fog_pars_vertex>\nvarying vec3 vP;\n${CARD}\nvoid main() { vec2 v = cameraPosition.xz - spot.xz; vP = card(v/max(length(v), .01)); vec4 mvPosition = viewMatrix*vec4(vP, 1.); gl_Position = projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: /* glsl */`#include <common>\n#include <fog_pars_fragment>
uniform sampler2D a, l; uniform vec3 beam, amb, sun, glow; uniform vec2 px; varying vec3 vP, vS; varying vec2 vA;
#ifndef ONE
varying vec2 vB; varying vec3 vR; varying float vT;
#endif
void main() {
  vec2 dx = dFdx(vA*px), dy = dFdy(vA*px); float mip = max(0., .5*log2(max(dot(dx, dx), dot(dy, dy)))); vec4 c = texture2D(a, vA); vec3 k = texture2D(l, vA).rgb; float I = max(k.r + (k.g*2. - 1.)*vS.x + (k.b*2. - 1.)*vS.y, 0.), o = k.r, back = -vS.x;
#ifndef ONE
  vec4 d = texture2D(a, vB); vec3 m = texture2D(l, vB).rgb; c.rgb *= c.a; d.rgb *= d.a; c = mix(c, d, vT); c.rgb /= max(c.a, .003); I = mix(I, max(m.r + (m.g*2. - 1.)*vR.x + (m.b*2. - 1.)*vR.y, 0.), vT); o = mix(o, m.r, vT);
#endif
  float al = c.a*(1. + mip*.22);
#ifdef ALPHA_TO_COVERAGE
  al = clamp((al - .42)/max(fwidth(al), .001) + .5, 0., 1.); if (al < .03) discard;
#else
  if (al < .42) discard; al = 1.;
#endif
  float green = smoothstep(.0, .1, c.g - max(c.r, c.b)*.9); vec3 col = c.rgb*vS.z*(beam*I*mix(vec3(1.), vec3(1.25, 1.2, .55), max(back, 0.)*green*.7) + amb*clamp(o*2.7, .12, 1.15)); gl_FragColor = vec4(col, al);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
#ifdef USE_FOG
  float s = max(dot(normalize(vP - cameraPosition), sun), 0.); s *= s; s *= s; gl_FragColor.rgb = mix(gl_FragColor.rgb, 1. - (1. - fogColor)*(1. - glow*s), 1. - exp(-2.6*max(vFogDepth - fogNear, 0.)/(fogFar - fogNear)));
#endif
}` }));
  const deep = cast && w.q.shadows ? w.mat(new THREE.ShaderMaterial({ side: THREE.DoubleSide, defines: { ONE: 1 }, uniforms: { a: { value: pic.a }, size: { value: size }, sun: { value: sun } }, vertexShader: `${CARD}\nvoid main() { vec3 p = card(normalize(sun.xz)); gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.); }`, fragmentShader: '#include <packing>\nuniform sampler2D a; varying vec2 vA; varying vec3 vS; void main() { if (texture2D(a, vA).a < .4) discard; gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }' })) : null;
  chunk *= q.chunk ?? 1; const by = new Map(); for (const p of list) { const k = Math.floor(p[0] / chunk) + ',' + Math.floor(p[2] / chunk); if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
  for (const L of by.values()) { const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(L.length * 4), b = new Float32Array(L.length * 3), box = new THREE.Box3(), c = new THREE.Vector3(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = L.length;
    L.forEach(([x, y, z, s, t = 1, h = 1], i) => { a.set([x, y - 0.012 * H * s, z, s], i * 4); b.set([w.rnd(), t, h], i * 3); const r = W * s / 2; box.expandByPoint(c.set(x - r, y - 0.3, z - r)); box.expandByPoint(c.set(x + r, y + H * s * h, z + r)); }); g.setAttribute('spot', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('look', new THREE.InstancedBufferAttribute(b, 3)); g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); g.boundingBox = box;
    const m = w.add(g, mat, { cast: !!deep, recv: false }); if (deep) m.customDepthMaterial = deep; }
}
// Shares spots between species. mix: [name, share, smallest, largest scale]; species that are not loaded hand their share to the others.
export function grow(w, spots, mix, o) { const M = mix.filter((m) => w.plants[m[0]]), sum = M.reduce((a, m) => a + m[1], 0), by = M.map(() => []), r = w.rnd; if (!M.length) return; for (const p of spots) { let k = 0, u = r() * sum; while (k < M.length - 1 && (u -= M[k][1]) > 0) k++; const [, , a, b] = M[k]; by[k].push([p.x, p.y, p.z, a + (b - a) * r(), 0.84 + r() * 0.3, 0.92 + r() * 0.18]); } M.forEach((m, k) => addPlants(w, m[0], by[k], o)); }
