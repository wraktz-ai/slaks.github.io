// Solid things beside the road: rock, spectators, buildings, shops, containers, stacked tyres, fences.
import * as THREE from '../vendor/three.module.min.js';
import { canvas, lin, noise, Mesher } from './world.js';
import { READ } from './sky.js';
import { clamp, mesh, rng, TAU } from './util.js';

const v3 = (a) => new THREE.Vector3(...a), f1 = (v) => v.toFixed(4), F32 = THREE.Float32BufferAttribute;
const HASH = 'float h1(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }\n';
// haze for hand-written materials, the same as everywhere else
const HAZE = /* glsl */`
#ifdef USE_FOG
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 1. - exp(-2.6*max(vFogDepth - fogNear, 0.)/(fogFar - fogNear)));
#endif`;

// ---------- weathering for plain painted things ----------
export function grime(w, m, amt = 0.55) {
  const night = w.night, tM = { value: w.art.macro_d }; m.onBeforeCompile = (s) => {
    s.uniforms.tM = tM; s.vertexShader = `varying vec3 vWq, vWn;\n${night ? 'attribute vec3 lamp; varying vec3 vLamp;\n' : ''}` + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n vec4 gq = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\n gq = instanceMatrix*gq;\n#endif\n vWq = (modelMatrix*gq).xyz; vWn = inverseTransformDirection(normalize(transformedNormal), viewMatrix);${night ? ' vLamp = lamp;' : ''}`);
    s.fragmentShader = `varying vec3 vWq, vWn; uniform sampler2D tM;\n${night ? 'varying vec3 vLamp;\n' : ''}` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n { vec3 an = abs(vWn); vec2 q = an.y > .6 ? vWq.xz : an.x > an.z ? vWq.zy : vWq.xy; float a = texture2D(tM, q*.21).r*2., b = texture2D(tM, q*vec2(.09, .035) + .3).r*2.; diffuseColor.rgb *= mix(1., a*b, ${f1(amt)}); }`);
    if (night) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vLamp*diffuseColor.rgb;');
  }; m.customProgramCacheKey = () => ['grime', night, amt].join(); return m;
}

// ---------- rock ----------
let ROCKS = null;
export async function loadRocks() { if (ROCKS) return ROCKS; const b = await mesh('tex/rocks'), h = new Uint16Array(b, 0, 9), out = []; let p = 18; for (let k = 0; k < h[0]; k++) { const nv = h[1 + k * 2], ni = h[2 + k * 2], P = new Int16Array(b.slice(p, p + nv * 6)); p += nv * 6; const I = new Uint16Array(b.slice(p, p + ni * 2)); p += ni * 2; out.push([Float32Array.from(P, (v) => v / 32000), I]); } return (ROCKS = out); }
const rockGeo = (k) => { const [p, i] = ROCKS[k], g = new THREE.BufferGeometry(); g.setAttribute('position', new F32(p, 3)); g.setIndex(new THREE.BufferAttribute(i, 1)); g.computeVertexNormals(); return g; };
// The photograph is projected from three sides. snow: 0 to 1, how much lies on top. strata: layers in the rock. shut: a closed shape, so its inside is never drawn.
export function rockMat(w, tex, scale, { tint = [1, 1, 1], snow = 0, strata = 0, shut = false } = {}) {
  const m = new THREE.MeshLambertMaterial({ side: shut ? THREE.FrontSide : THREE.DoubleSide }), U = { tR: { value: w.art[tex] }, tM: { value: w.art.macro_d }, tint: { value: v3(tint) } }; m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U);
    s.vertexShader = 'varying vec3 vWq, vWn;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vec4 gq = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\n gq = instanceMatrix*gq;\n#endif\n vWq = (modelMatrix*gq).xyz; vWn = inverseTransformDirection(normalize(transformedNormal), viewMatrix);');
    s.fragmentShader = 'varying vec3 vWq, vWn; uniform sampler2D tR, tM; uniform vec3 tint;\n' + s.fragmentShader.replace('#include <map_fragment>', /* glsl */`
      vec3 bw = abs(vWn); bw = bw*bw*bw*bw; bw /= bw.x + bw.y + bw.z; vec3 q = vWq*${f1(scale)}, ca = texture2D(tR, q.zy).rgb*bw.x + texture2D(tR, q.xz).rgb*bw.y + texture2D(tR, q.xy).rgb*bw.z; float mm = texture2D(tM, (vWq.xz + vWq.y*.7)*.043).r*2.;
      ${strata ? `float st = texture2D(tM, vec2(vWq.y*.034 + dot(vWq.xz, vec2(.0007)), .37)).r*2.; ca *= mix(1., st, ${f1(strata)}*(1. - bw.y));` : ''} ca *= mix(1., mm, .45)*tint;
      ${snow ? `ca = mix(ca, vec3(.84, .87, .93), smoothstep(.35, .7, vWn.y + (mm - 1.)*.35)*${f1(snow)});` : ''} diffuseColor.rgb *= ca;`); }; m.customProgramCacheKey = () => ['rock', scale, snow, strata].join(); return w.mat(m);
}
// spots: [{x, y, z}], size(p) → metres across
export const boulders = (w, spots, mat, size) => { const by = [[], [], []]; spots.forEach((p, i) => { const s = size(p); by[i % 3].push([p.x, p.y - s * 0.09, p.z, w.rnd() * TAU, [s, s * (0.85 + w.rnd() * 0.5), s * (0.9 + w.rnd() * 0.3)]]); }); by.forEach((L, k) => w.instances(rockGeo(k), mat, L, { cast: true, recv: true, chunk: 150 })); };
// Table mountains: a slope of rubble, a cliff cut by gullies, a flat top.
// MESA: how far the foot of one reaches from its middle, for a size of 1.
export const MESA = 2.2;
export function mesas(w, list, mat) {
  const N = w.q.std ? 84 : 44, PRO = [[0, 1.95], [0.1, 1.62], [0.22, 1.38], [0.33, 1.2], [0.42, 1.09], [0.47, 1.04], [0.5, 0.985], [0.62, 0.965], [0.7, 0.945], [0.725, 0.9], [0.84, 0.885], [0.95, 0.865], [0.985, 0.835], [1, 0.76], [1.012, 0.35], [1.016, 0]];
  const geos = [3, 11, 23].map((sd) => { const p = [], ix = []; PRO.forEach(([y, r]) => { for (let i = 0; i <= N; i++) { const a = i / N * TAU, C = Math.cos(a), S = Math.sin(a), lobe = 0.72 + noise(C * 1.5 + sd, S * 1.5 + sd) * 0.62, cliff = clamp((y - 0.28) / 0.25, 0, 1), gul = (noise(C * 7 + sd * 2, S * 7 + 5) - 0.5) * 0.3 + (noise(C * 19 + sd, S * 19) - 0.5) * 0.14, k = r * lobe * (1 + gul * (0.35 + cliff * 0.65) * (r > 0.5 ? 1 : r)), hy = y < 0.4 ? (noise(C * 9 * r + sd, S * 9 * r) - 0.5) * 0.09 * (y > 0 ? 1 : 0) : r < 0.9 ? 0 : (noise(C * 12, S * 12 + y * 9) - 0.5) * 0.02; p.push(C * k, y + hy, S * k); } }); const W = N + 1; for (let j = 0; j < PRO.length - 1; j++) for (let i = 0; i < N; i++) { const a = j * W + i; ix.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); } let g = new THREE.BufferGeometry(); g.setAttribute('position', new F32(p, 3)); g.setIndex(ix); g.computeVertexNormals(); const n = g.attributes.normal; for (let j = 0; j < PRO.length; j++) { const a = j * W, b = a + N, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; for (const q of [a, b]) n.setXYZ(q, x / l, y / l, z / l); } return g; });
  geos.forEach((g, k) => w.instances(g, mat, list.filter((_, i) => i % 3 === k), { cast: false, recv: false, chunk: 400 }));
}

// ---------- spectators ----------
// list: [x, y, z, facing, person 0..11, scale]. Each person was photographed from five sides.
export function crowd(w, kind, list, { cheer = 0, shade = 1 } = {}) {
  const pic = w.plants[kind]; if (!pic || !list.length) return; const { e } = w, S = kind === 'sit' ? [1.28, 1.554] : [1.2, 2.3], g = new THREE.InstancedBufferGeometry(), a = new Float32Array(list.length * 4), b = new Float32Array(list.length * 3), box = new THREE.Box3(), c = new THREE.Vector3(), U = { t: { value: 0 } };
  g.setAttribute('position', new F32([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = list.length; list.forEach(([x, y, z, r, n, s], i) => { a.set([x, y, z, r], i * 4); b.set([n, s, 0.85 + w.rnd() * 0.3], i * 3); box.expandByPoint(c.set(x - 1, y, z - 1)); box.expandByPoint(c.set(x + 1, y + 2.4, z + 1)); }); g.setAttribute('spot', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('who', new THREE.InstancedBufferAttribute(b, 3)); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  const m = w.mat(new THREE.ShaderMaterial({ fog: true, side: THREE.DoubleSide, alphaToCoverage: !!w.aa, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), a: { value: pic.a }, l: { value: pic.l }, sun: { value: w.sunDir }, beam: { value: v3(e.beam.map((v) => v / Math.PI * shade)) }, amb: { value: v3(e.amb.map((v, i) => (v * 0.7 + e.gnd[i] * Math.PI * 0.3 + (w.night ? 0.9 : 0)) / Math.PI)) }, t: U.t },
    vertexShader: `#include <fog_pars_vertex>\nattribute vec4 spot; attribute vec3 who; uniform vec3 sun; uniform float t; varying vec2 vA; varying vec3 vS; varying float vN; void main(){ vN = smoothstep(1.3, 2.4, distance(cameraPosition.xz, spot.xz)); vec2 v = normalize(cameraPosition.xz - spot.xz); float th = mod(atan(v.x, v.y) - spot.w + 3.14159265, 6.2831853) - 3.14159265, k = clamp(floor(th/.62831853 + 2.5), 0., 4.), n = who.x, al = 1.5707963 - spot.w - (k - 2.)*.62831853, d = atan(sun.z, sun.x) - al; vS = vec3(cos(d), sin(d), who.z); vec2 q = vec2(position.x + .5, position.y); vA = vec2((mod(n, 2.)*5. + k + mix(.004, .996, q.x))*.1, 1. - (floor(n*.5) + 1. - mix(.004, .996, q.y))/6.); float ph = who.z*97.; vec3 p = spot.xyz + vec3(v.y, 0., -v.x)*position.x*${f1(S[0])}*who.y + vec3(0., position.y*${f1(S[1])}*who.y + ${f1(cheer)}*max(0., sin(t*(5. + who.z*3.) + ph))*step(.25, fract(ph + floor(t*.23)*.37)), 0.); vec4 mvPosition = viewMatrix*vec4(p, 1.); gl_Position = projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: `#include <common>\n#include <fog_pars_fragment>\nuniform sampler2D a, l; uniform vec3 beam, amb; varying vec2 vA; varying vec3 vS; varying float vN; void main(){ if (vN < 1. && vN <= fract(52.98*fract(dot(gl_FragCoord.xy, vec2(.0671106, .0058372))))) discard; vec4 c = texture2D(a, vA); vec3 k = texture2D(l, vA).rgb; float al = c.a;\n#ifdef ALPHA_TO_COVERAGE\n al = clamp((al - .42)/max(fwidth(al), .001) + .5, 0., 1.); if (al < .03) discard;\n#else\n if (al < .42) discard; al = 1.;\n#endif\n float I = max(k.r + (k.g*2. - 1.)*vS.x + (k.b*2. - 1.)*vS.y, 0.); gl_FragColor = vec4(c.rgb*vS.z*(beam*I + amb*(.55 + k.r)), al);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n${HAZE}\n}` }));
  w.add(g, m, { recv: false }); if (cheer) (w.anim ??= []).push((t) => { U.t.value = t % 1000; });
}

// ---------- tyres stacked in front of the wall ----------
// Each stack is a column of tyres lying flat; a belt with painted blocks runs along the outside of bends.
export function tyreMat(w) {
  const m = w.surface({ p: { vertexColors: true, side: THREE.DoubleSide }, plain: true }), night = w.night; m.onBeforeCompile = (s) => {
    s.vertexShader = `varying vec2 vT; varying vec3 vAl, vUp;\n${night ? 'attribute vec3 lamp; varying vec3 vLamp;\n' : ''}` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n vT = uv; vUp = normalize((viewMatrix*vec4(0., 1., 0., 0.)).xyz); vAl = normalize(cross(vUp, normalize(normalMatrix*vec3(normal.x, 0., normal.z) + 1e-4)));${night ? ' vLamp = lamp;' : ''}`);
    s.fragmentShader = `varying vec2 vT; varying vec3 vAl, vUp;\n${night ? 'varying vec3 vLamp;\n' : ''}` + s.fragmentShader.replace('#include <color_fragment>', /* glsl */`
      vec3 belt = vColor.rgb; float on = step(.09, max(belt.r, max(belt.g, belt.b))), sx = fract(vT.x/.62)*2. - 1., row = vT.y/.215, sy = fract(row)*2. - 1., band = on*step(.24, vT.y)*step(vT.y, .8), wx = fwidth(vT.x/.62), blur = smoothstep(.2, .7, wx), gap = mix(smoothstep(1., .86, abs(sx)), .9, blur), rib = mix(.72 + .28*smoothstep(.15, .5, abs(fract(sy*3.5) - .5)), .86, clamp(blur*1.6, 0., 1.)), groove = mix(smoothstep(1., .78, abs(sy)), .88, blur);
      vec3 rub = vec3(.022, .022, .024)*rib*(.4 + .6*groove)*gap*(1. + .7*fract(sin(floor(vT.x/.62)*12.9 + floor(row)*78.2)*437.5)); if (vT.y > .895) rub = vec3(.02)*smoothstep(.2, .5, length(vec2(sx, .2)))*gap; diffuseColor.rgb = mix(rub, belt*(.8 + .2*smoothstep(.9, .6, abs(sx))), band);`)
      .replace('#include <normal_fragment_maps>', 'if (vT.y < .895) normal = normalize(normal + (vAl*sx*mix(1.1, .25, band) + vUp*sy*.55*(1. - band))*(1. - blur));');
    if (night) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vLamp*diffuseColor.rgb;');
  }; m.customProgramCacheKey = () => 'tyre' + night; return m;
}

// ---------- wire fence ----------
export function fenceMat(w) { const c = canvas(128, 128, (g) => { g.clearRect(0, 0, 128, 128); g.strokeStyle = '#cfd3d6'; g.lineWidth = 3.4; for (let i = -4; i < 8; i++) { g.beginPath(); g.moveTo(i * 32 - 2, -2); g.lineTo(i * 32 + 130, 130); g.moveTo(i * 32 + 130, -2); g.lineTo(i * 32 - 2, 130); g.stroke(); } }), t = w.tex(c, true, 4); return w.mat(new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: '#9a9ea2' })); }

// ---------- shipping containers ----------
// list: [x, y, z, turn]
// Leaves out every stack that would stand inside one placed before it. list: [x, y, z, facing]; the boxes of one stack share x and z.
const apart = (list, hw = 1.22, hl = 6.1) => { const P = [], at = new Map(), hit = (a, b) => { const dx = b.x - a.x, dz = b.z - a.z; if (Math.hypot(dx, dz) > 2 * Math.hypot(hw, hl)) return false; for (const [ux, uz] of [[a.S, a.C], [a.C, -a.S], [b.S, b.C], [b.C, -b.S]]) { let r = 0; for (const q of [a, b]) r += hl * Math.abs(q.S * ux + q.C * uz) + hw * Math.abs(q.C * ux - q.S * uz); if (Math.abs(dx * ux + dz * uz) >= r) return false; } return true; };
  return list.filter(([x, , z, r]) => { const id = `${x.toFixed(2)},${z.toFixed(2)}`; if (!at.has(id)) { const a = { x, z, S: Math.sin(r), C: Math.cos(r) }, ok = !P.some((q) => hit(a, q)); if (ok) P.push(a); at.set(id, ok); } return at.get(id); }); };
export function containers(w, list, { cast = !w.night, chunk = 170 } = {}) {
  list = apart(list);
  const COL = ['#a5301f', '#2a5a96', '#2f6f4c', '#a8662a', '#8b8f94', '#6e3a56', '#c9cac6', '#1f6272', '#7d2620', '#24406e'], NAMES = ['HOSHI LINE', 'KANSEI', 'OCTANE', 'NORDWIND'], t = w.tex(canvas(2048, 512, (g) => {
    g.fillStyle = 'rgb(255,0,0)'; g.fillRect(0, 0, 2048, 512); const r = rng(5), streak = (x, y, W, H, k) => { const q = g.createLinearGradient(0, y, 0, y + H); q.addColorStop(0, `rgba(120,0,160,${k})`); q.addColorStop(1, 'rgba(120,0,160,0)'); g.fillStyle = q; g.fillRect(x, y, W, H); };
    // red: brightness, green: white lettering, blue: rust. Two sides on the left, doors and plain end on the right.
    for (let v = 0; v < 2; v++) { const y = v * 256; g.save(); g.beginPath(); g.rect(0, y, 1200, 256); g.clip(); g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgb(0,235,0)'; g.font = "italic 900 118px 'Barlow Condensed',sans-serif"; g.textBaseline = 'middle'; g.fillText(NAMES[v * 2], 70, y + 120); g.font = "700 22px 'Barlow Condensed',sans-serif"; g.fillText('MGW 30 480 KG', 1010, y + 60); g.fillText('TARE 3 940 KG', 1010, y + 88); g.fillText(`HOSU ${418207 + v * 7711} 4`, 1010, y + 30); g.restore(); }
    for (let i = 0; i < 90; i++) streak(r() * 2040, (r() < 0.5 ? 0 : 256) + r() * 150, 2 + r() * 9, 40 + r() * 110, 0.25 + r() * 0.5); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(110,0,190,${0.2 + r() * 0.5})`; const a = 1 + r() * 7; g.fillRect(r() * 2048, r() * 512, a, a * (0.5 + r())); }
    // doors: two leaves, four locking bars with cams and handles
    g.fillStyle = 'rgb(205,0,0)'; g.fillRect(1216, 0, 256, 256); g.fillStyle = 'rgb(50,0,0)'; g.fillRect(1342, 6, 4, 244); for (let j = 1; j < 5; j++) g.fillRect(1222, j * 51, 244, 3); for (const x of [1250, 1306, 1382, 1438]) { g.fillStyle = 'rgb(90,0,0)'; g.fillRect(x + 4, 6, 3, 244); g.fillStyle = 'rgb(240,60,0)'; g.fillRect(x, 4, 5, 248); g.fillRect(x - 14, 150, 24, 6); g.fillRect(x - 5, 60, 15, 8); g.fillRect(x - 5, 200, 15, 8); }
  }), false, 4), L = 12.19, H = 2.59, W = 2.44, M = new Mesher(), T = (x, y, X, Y) => [x / 2048, 1 - Y / 512, X / 2048, 1 - y / 512], h = W / 2, l = L / 2, o = [1, 1, 1]; M.quad([h, 0, l], [h, 0, -l], [h, H, -l], [h, H, l], o, T(2, 2, 1198, 254)); M.quad([-h, 0, -l], [-h, 0, l], [-h, H, l], [-h, H, -l], o, T(2, 258, 1198, 510)); M.quad([-h, 0, l], [h, 0, l], [h, H, l], [-h, H, l], o, T(1218, 2, 1470, 254)); M.quad([h, 0, -l], [-h, 0, -l], [-h, H, -l], [h, H, -l], o, T(1500, 270, 1700, 500)); M.quad([-h, H, l], [h, H, l], [h, H, -l], [-h, H, -l], o, T(1500, 20, 1700, 240)); const g = M.geometry(); g.deleteAttribute('lamp'); g.deleteAttribute('color');
  const m = w.mat(new THREE.MeshLambertMaterial({ map: t })), tM = { value: w.art.macro_d }, night = w.night; t.colorSpace = THREE.NoColorSpace; m.onBeforeCompile = (s) => { s.uniforms.tM = tM; s.vertexShader = 'varying vec3 vO, vOn, vSl;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vO = position; vOn = normal; vSl = normalMatrix*(mat3(instanceMatrix)*(abs(normal.x) > .5 ? vec3(0., 0., 1.) : vec3(1., 0., 0.)));');
    s.fragmentShader = 'varying vec3 vO, vOn, vSl; uniform sampler2D tM;\n' + s.fragmentShader.replace('#include <map_fragment>', /* glsl */`
      vec3 k = texture2D(map, vMapUv).rgb; float side = step(.5, abs(vOn.x)), door = step(.5, vOn.z), along = mix(vO.x, vO.z, side), u = along/.278, fw = fwidth(u), edge = max(step(${f1(l - 0.09)}, abs(vO.z)), max(step(${f1(H - 0.12)}, vO.y), step(vO.y, .16)));
      float s1 = fract(u), dn = (smoothstep(.1, .16, s1) - smoothstep(.3, .36, s1)) - (smoothstep(.6, .66, s1) - smoothstep(.8, .86, s1)); dn *= (1. - door)*(1. - edge*side)*(1. - smoothstep(.25, .7, fw)); float deep = smoothstep(.3, .36, s1) - smoothstep(.6, .66, s1); float gg = texture2D(tM, vec2(along*.11, vO.y*.13) + vOn.xz*.3).r*2.;`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb*k.r*mix(1., gg, .5), vec3(.62, .62, .6)*mix(1., gg, .4), k.g)*(1. - .28*deep*(1. - door)*(1. - smoothstep(.25, .7, fw))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12, .055, .03)*mix(.6, 1.2, gg*.5), smoothstep(.15, .6, k.b*gg)*.85);`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + normalize(vSl)*dn*.85);'); if (night) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb*vec3(.62, .4, .2)*exp(-max(vO.y, 0.)*.12)*.35;'); }; m.customProgramCacheKey = () => 'box' + night;
  w.instances(g, m, list.map(([x, y, z, r]) => { const c = lin(COL[Math.floor(w.rnd() * COL.length)]), v = 0.6 + w.rnd() * 0.32, g = (c[0] + c[1] + c[2]) / 3; return [x, y, z, r + (w.rnd() < 0.5 ? Math.PI : 0), 1, c.map((q) => (q * 0.78 + g * 0.22) * v)]; }), { cast, recv: true, chunk });
}

// ---------- buildings with rooms behind the windows ----------
// The view ray is followed through each window into a box-shaped room, so rooms shift as you drive past.
const GLASS = `${READ}\nvec3 mirror(vec3 d) { return d.y < -.02 ? gnd : sky(d); }\n`;
// list: { x, y, z, r, w, h, d, k }, looks: [wall colour, bay width, floor height, window [x0, x1, y0, y1], share lit, warmth 0..1, dark frame 0/1]
export function towers(w, list, looks) {
  const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); const { e, q } = w;
  looks.forEach(([col, bay, fl, win, on, warm, bars = 1], k) => { const L = list.filter((b) => b.k === k); if (!L.length) return;
    const m = w.mat(new THREE.ShaderMaterial({ fog: true, defines: q.std ? { ROOMS: 1 } : {}, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...w.sky.u, tW: { value: w.art.wall_c }, col: { value: v3(lin(col)) }, sun: { value: w.sunDir }, beam: { value: v3(e.beam.map((v) => v / Math.PI)) }, amb: { value: v3(e.amb.map((v, i) => (v * 0.6 + e.gnd[i] * Math.PI * 0.4) / Math.PI)) }, lamp: { value: v3(e.lamp ? lin(e.lamp).map((v) => v * 0.55) : [0, 0, 0]) } },
      vertexShader: `#include <fog_pars_vertex>\nvarying vec2 vF; varying vec3 vV, vN, vR; varying float vY; flat varying vec3 vU; flat varying float vS; void main(){ vec3 S = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)), N = normal, T = abs(N.y) > .5 ? vec3(1., 0., 0.) : vec3(N.z, 0., -N.x), p = position*S; mat3 R = mat3(instanceMatrix[0].xyz/S.x, instanceMatrix[1].xyz/S.y, instanceMatrix[2].xyz/S.z); vec4 wp = instanceMatrix*vec4(position, 1.); vec3 v = (wp.xyz - cameraPosition)*R; vF = vec2(dot(p, T) + dot(S, abs(T))*.5, p.y); vV = vec3(dot(v, T), v.y, dot(v, N)); vN = R*N; vR = R*T; vS = fract(sin(dot(instanceMatrix[3].xz, vec2(12.98, 78.23)))*437.58)*61.; vY = N.y; vU = vec3(dot(S, abs(T)), S.y, 0.); vec4 mvPosition = viewMatrix*wp; gl_Position = projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
      fragmentShader: `#include <common>\n#include <fog_pars_fragment>\nvarying vec2 vF; varying vec3 vV, vN, vR; varying float vY; flat varying vec3 vU; flat varying float vS; uniform sampler2D tW; uniform vec3 col, sun, beam, amb, lamp;\n${HASH}${GLASS}
void main(){
  vec3 light = beam*max(dot(vN, sun), 0.) + amb + lamp*exp(-vF.y*.13); vec3 wt = texture2D(tW, vF*.21).rgb*2.6, wall = col*mix(vec3(1.), wt, .7); vec3 c;
  if (vY > .5) c = col*.4*light; else {
    float bw = vU.x/max(1., floor(vU.x/${f1(bay)} + .5)); vec2 C = vec2(bw, ${f1(fl)}), q = vF/C, id = floor(q), f = fract(q), fw = fwidth(q); float far = smoothstep(.3, .95, max(fw.x, fw.y)); vec4 W = vec4(${win.map(f1).join(', ')}); vec2 a = smoothstep(W.xz - fw, W.xz + fw, f)*(1. - smoothstep(W.yw - fw, W.yw + fw, f)); float win = a.x*a.y*step(q.y, floor(vU.y/C.y) - .05);
    float r1 = h1(id + vS), r2 = h1(id.yx + vS*1.7 + 3.1), r3 = h1(id*1.3 + vS + 7.7), flr = h1(vec2(id.y, vS)), lit = step(r1, ${f1(on)}*(flr < .16 ? 2.6 : flr > .7 ? .35 : 1.)); vec3 tone = mix(vec3(.72, .9, 1.12), vec3(1.18, .82, .46), step(r2, ${f1(warm)})), room = vec3(0.); vec3 rd = normalize(vV);
#ifdef ROOMS
    { vec3 ro = vec3(f*C, 0.); float D = 3.2 + r3*4.; vec3 t = vec3(((rd.x > 0. ? C.x : 0.) - ro.x)/rd.x, ((rd.y > 0. ? C.y : 0.) - ro.y)/rd.y, D/max(-rd.z, .001)); float s = min(t.x, min(t.y, t.z)); vec3 h = ro + rd*s; float dz = -h.z/D; vec3 base = mix(vec3(.62, .6, .56), vec3(.55, .42, .3), step(.6, r3));
      if (s == t.y) { if (rd.y > 0.) { vec2 g = abs(vec2(h.x/C.x, dz) - .5); room = base*.8 + 3.2*smoothstep(.2, .16, g.x)*smoothstep(.3, .26, g.y); } else room = base*.3; } else { float y = h.y/C.y; room = base*(.35 + .75*y); if (s == t.z) { float n = h1(floor(vec2(h.x*1.7, y*4.)) + id*3. + vS); room *= y < .52 ? .25 + .75*n : 1.; } else room *= .8; }
      room *= (.45 + .55*dz)*.75; }
#else
    room = vec3(.5, .46, .4)*(.55 + .5*f.y);
#endif
    float shade = 1. - r2*1.1; float cur = step(shade, f.y)*step(.35, r3); room = mix(room, vec3(.5, .46, .4)*(.86 + .14*sin(f.x*C.x*19.)*(1. - far)), cur); room *= tone*lit*(.16 + 1.5*r3*r3); float fr = .05 + .95*pow(1. - clamp(-rd.z, 0., 1.), 5.); vec3 wd = vR*rd.x + vec3(0., rd.y, 0.) + vN*rd.z, rf = reflect(wd, vN); vec3 glass = room + mirror(rf)*fr${w.night ? '' : ' + vec3(.008, .011, .013)'};
    ${bars ? 'float mul = 1. - smoothstep(.035, .035 + fw.x*C.x + .004, abs(fract((f.x - W.x)/(W.y - W.x)*2.) - .5)*0. + abs(f.x - .5*(W.x + W.y))*C.x); glass = mix(glass, vec3(.03)*light, mul*.9*(1. - far));' : ''}
    vec3 avg = ${f1((win[1] - win[0]) * (win[3] - win[2]))}*(vec3(.62, .5, .36)*${f1(on * 0.3)} + mirror(rf)*fr); float rim = smoothstep(.0, .08, f.y)*(1. - .35*smoothstep(W.w, W.w + .02, f.y)*(1. - smoothstep(W.w + .02, W.w + .1, f.y))*(1. - far)); c = mix(mix(wall*light*mix(1., rim, .5), glass, win), wall*light*${f1(1 - (win[1] - win[0]) * (win[3] - win[2]))} + mix(avg, room*.6, .55), far);
  }
  gl_FragColor = vec4(c, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n${HAZE}\n}` }));
    w.instances(g, m, L.map((b) => [b.x, b.y ?? -0.2, b.z, b.r, [b.w, b.h, b.d]]), { cast: !w.night, chunk: 260 }); });
}

// Lit shop fronts. list: { p: [left x, y, z], q: [right x, y, z], n: [nx, nz], h, room, sign, kind }
export function shops(w, list, signs) {
  if (!list.length) return; const p = [], n = [], u = [], s = [], ix = []; for (const { p: a, q: b, n: N, h, room, sign } of list) { const W = Math.hypot(b[0] - a[0], b[2] - a[2]), k = p.length / 3; for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { p.push(a[0] + (b[0] - a[0]) * x, a[1] + y * h, a[2] + (b[2] - a[2]) * x); n.push(N[0], 0, N[1]); u.push(x * W, y * h); s.push(W, h, room, sign); } ix.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new F32(p, 3)); g.setAttribute('normal', new F32(n, 3)); g.setAttribute('uv', new F32(u, 2)); g.setAttribute('shop', new F32(s, 4)); g.setIndex(ix); g.computeBoundingSphere();
  const m = w.mat(new THREE.ShaderMaterial({ fog: true, side: THREE.DoubleSide, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...w.sky.u, tI: { value: w.art.rooms_c }, tS: { value: signs } },
    vertexShader: '#include <fog_pars_vertex>\nattribute vec4 shop; varying vec2 vF; varying vec3 vV, vN, vT; varying vec4 vS; void main(){ vec3 T = vec3(normal.z, 0., -normal.x), v = position - cameraPosition; vF = uv; vV = vec3(dot(v, T), v.y, dot(v, normal)); vN = normal; vT = T; vS = shop; vec4 mvPosition = viewMatrix*vec4(position, 1.); gl_Position = projectionMatrix*mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: `#include <common>\n#include <fog_pars_fragment>\nvarying vec2 vF; varying vec3 vV, vN, vT; varying vec4 vS; uniform sampler2D tI, tS;\n${GLASS}
void main(){
  float W = vS.x, H = vS.y, top = H - .78, px = fwidth(vF.x) + fwidth(vF.y); vec3 rd = normalize(vV), c;
  if (vF.y > top) { vec2 q = vec2(vF.x/W, (vF.y - top)/.78); float k = floor(vS.w + .5); c = texture2D(tS, vec2((mod(k, 4.) + mix(.01, .99, q.x))*.25, 1. - (floor(k*.25) + 1. - q.y)*.25)).rgb; c = c*c*1.5 + c*.25; c *= step(.05, q.y); }
  else { float D = 5.5, n = max(2., floor(W/1.5 + .5)), f = abs(fract(vF.x/W*n + .5) - .5)*W/n, fr = min(f, min(vF.y - .12, top - vF.y)); vec3 ro = vec3(vF, 0.), t = vec3(((rd.x > 0. ? W : 0.) - ro.x)/rd.x, ((rd.y > 0. ? top : 0.) - ro.y)/rd.y, D/max(-rd.z, .001)); vec3 h = ro + rd*min(t.x, min(t.y, t.z)) - vec3(W*.5, 1.45, -D*.5); h.x *= 5.5/W; vec3 d = normalize(h); float k = floor(vS.z + .5); vec2 e = vec2(fract(atan(d.x, d.z)*.15915494 + .5 + k*.27), acos(clamp(d.y, -1., 1.))*.31830989); e = vec2(mix(.002, .998, e.x), 1. - mix(.004, .996, e.y)); c = texture2D(tI, vec2((mod(k, 2.) + e.x)*.5, 1. - (floor(k*.5) + 1. - e.y)*.25)).rgb*1.55; float F = .05 + .95*pow(1. - clamp(-rd.z, 0., 1.), 5.); vec3 wd = vT*rd.x + vec3(0., rd.y, 0.) + vN*rd.z; c = c*(1. - F) + mirror(reflect(wd, vN))*F; c = mix(vec3(.02, .02, .022), c, smoothstep(.03, .03 + px, fr)); }
  gl_FragColor = vec4(c, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n${HAZE}\n}` }));
  w.add(g, m, { recv: false });
}
// Drinks machines glowing on the pavement. list: [x, y, z, facing]
export function vending(w, list) { if (!list.length) return; const t = w.tex(canvas(256, 256, (g) => { const r = rng(9); ['#c81e28', '#e8eaee'].forEach((bg, k) => { const x = k * 128; g.fillStyle = bg; g.fillRect(x, 0, 128, 256); g.fillStyle = '#fbfdff'; g.fillRect(x + 8, 12, 112, 138); for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) { const c = ['#c2262b', '#1b5fae', '#2f8a4d', '#e7b52a', '#2b2b30', '#8c5a2b', '#e9eef2'][Math.floor(r() * 7)]; g.fillStyle = c; g.fillRect(x + 12 + i * 11.6, 18 + j * 33, 8, 22); g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(x + 13 + i * 11.6, 18 + j * 33, 2, 22); g.fillStyle = '#7f868c'; g.fillRect(x + 10, 42 + j * 33, 108, 4); } g.fillStyle = '#20242a'; g.fillRect(x + 88, 158, 28, 34); g.fillStyle = '#3af08a'; g.fillRect(x + 92, 162, 20, 6); g.fillStyle = '#15171b'; g.fillRect(x + 14, 206, 92, 30); }); }), false, 4), M = new Mesher(), d = lin('#b9bcc1'); for (const [x, y, z, a, k] of list) { const S = Math.sin(a), C = Math.cos(a), P = (u, v, o) => [x + C * u + S * o, y + v, z - S * u + C * o]; M.quad(P(-0.5, 0.06, 0.36), P(0.5, 0.06, 0.36), P(0.5, 1.86, 0.36), P(-0.5, 1.86, 0.36), [1, 1, 1], [k * 0.5 + 0.004, 0.004, k * 0.5 + 0.496, 0.996]); w.solid?.box(x, y, z, 1, 1.9, 0.7, a, d); }
  w.add(M.geometry(), w.mat(new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.15, 1.18, 1.22) })), { recv: false }); }
