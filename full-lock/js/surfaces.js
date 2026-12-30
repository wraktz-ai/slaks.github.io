// Road and ground made from photographs: fine grain up close, large stains further out, paint and dirt on top.
import * as THREE from '../vendor/three.module.min.js';
import { photo } from './look.js';
import { loadPlants } from './plants.js';
import { rng, TAU } from './util.js';

// Pictures each place needs. The first list is always loaded, the second only when there is power to spare.
const NEED = {
  park: [['asph_d', 'macro_d', 'grass_c', 'forest_c', 'wall_c'], ['asph_n']], day: [['asph_d', 'macro_d', 'grass_c', 'forest_c', 'rock_c', 'wall_c'], ['asph_n']], sakura: [['asph_d', 'macro_d', 'forest_c', 'grass_c', 'rock_c'], ['asph_n']],
  harbor: [['asph_d', 'macro_d', 'conc_d', 'wall_c'], ['asph_n', 'conc_n']], neon: [['asph_d', 'macro_d', 'conc_d', 'wall_c', 'rooms_c'], ['asph_n', 'conc_n']], canyon: [['asph_d', 'macro_d', 'sand_c', 'cliff_c'], ['asph_n']], snow: [['asph_d', 'macro_d', 'rock_c'], ['snow_n']], strip: [['asph_d', 'macro_d', 'grass_c', 'forest_c', 'wall_c'], ['asph_n']],
  lab: [['asph_d', 'macro_d', 'grass_c', 'forest_c', 'wall_c', 'cliff_c'], ['asph_n']],
  meet: [['asph_d', 'macro_d', 'conc_d', 'wall_c', 'rooms_c'], ['asph_n', 'conc_n']],
  roam: [['asph_d', 'macro_d', 'conc_d', 'grass_c', 'forest_c', 'rock_c', 'wall_c', 'rooms_c'], ['asph_n', 'conc_n']],
};
// Plants for each place: always, and when there is power to spare.
const GREEN = { park: [['jac', 'luc', 'sit'], ['isl1', 'std']], day: [['jac', 'firA', 'luc', 'sit'], ['isl1', 'firB', 'tuft', 'std']], sakura: [['cherry', 'firA'], ['firB', 'jac', 'luc', 'tuft']], canyon: [['quiver1', 'bur'], ['quiver2', 'roo', 'oth']], snow: [['firAs'], ['firBs']], strip: [['jac', 'luc', 'sit', 'std'], ['isl1']], meet: [['std', 'luc'], ['sit']], roam: [['jac', 'firA', 'luc'], ['isl1', 'firB']] };
export const loadGreen = (env, q) => { const G = GREEN[env]; return G ? loadPlants(q.std ? [...G[0], ...G[1]] : G[0], !q.std) : {}; };
export async function loadArt(env, q) { const [a, b] = NEED[env], L = q.std ? [...a, ...b] : a, T = await Promise.all(L.map((n) => photo(n, { max: q.std ? 0 : 512, an: /^(asph|macro|conc|snow)/.test(n) ? (q.std ? 8 : 4) : q.std ? 4 : 2 }))); L.forEach((n, i) => { if (n === 'rooms_c') { T[i].generateMipmaps = false; T[i].minFilter = THREE.LinearFilter; } }); return Object.fromEntries(L.map((n, i) => [n, T[i]])); }

// ---------- painted road: red = paint, green = tone of the tar (half = unchanged), blue = yellow paint ----------
const ROADS = {
  touge: { wear: 0.16, cracks: 16, snakes: 7, patch: 2, edge: 1, mid: [1, 0.13, 'solid'] }, circuit: { wear: 0.24, cracks: 3, snakes: 1, joint: 1, edge: 1 }, lot: { wear: 0.1, cracks: 14, snakes: 6, patch: 1, edge: 1 }, dock: { wear: 0.18, cracks: 10, snakes: 4, slabs: 1, patch: 2, edge: 2 },
  city: { wear: 0.16, cracks: 5, snakes: 2, joint: 1, patch: 1, edge: 1, mid: [0, 0.16, 'lanes'] }, desert: { wear: 0.2, cracks: 20, snakes: 11, patch: 1, edge: 1, mid: [1, 0.15, 'dash'] }, snow: { wear: 0, ice: 1 },
  // open world: 'split' adds broken lines that many metres either side of the middle
  ave: { wear: 0.12, cracks: 5, snakes: 2, joint: 1, patch: 1, edge: 1, mid: [1, 0.13, 'double'], split: 3.6 }, street: { wear: 0.12, cracks: 8, snakes: 4, patch: 2, edge: 1, mid: [0, 0.13, 'dash'] }, exp: { wear: 0.16, cracks: 2, snakes: 1, joint: 1, edge: 1, mid: [1, 0.16, 'double'], split: 4.4 }, ramp: { wear: 0.14, cracks: 3, snakes: 1, edge: 1 },
  cross: { wear: 0, cracks: 7, snakes: 4, patch: 1 }, air: { wear: 0, slabs: 1, cracks: 16, snakes: 9, patch: 3, edge: 1, mid: [0, 0.5, 'dash'] },
  strip: { wear: 0, groove: [0.263, 0.737], cracks: 0, edge: 1, mid: [1, 0.12, 'solid'] },
};
export function roadPaint(style, w, W = 512, H = 1024) {
  const R = ROADS[style], c = document.createElement('canvas'), g = c.getContext('2d'), px = W / (2 * w), LEN = 24, py = H / LEN, r = rng(style.length * 7 + 3); c.width = W; c.height = H; const tone = (v) => (v > 0 ? `rgba(0,255,0,${v})` : `rgba(0,0,0,${-v})`);
  // every mark is drawn three times so the strip joins up with itself
  const wrap = (f) => { for (const o of [-H, 0, H]) { g.save(); g.translate(0, o); f(); g.restore(); } };
  g.fillStyle = 'rgb(0,128,0)'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 40; i++) { const x = r() * W, y = r() * H, a = 40 + r() * 130, k = (r() - 0.55) * 0.14; wrap(() => { const q = g.createRadialGradient(x, y, 0, x, y, a); q.addColorStop(0, tone(k)); q.addColorStop(1, k > 0 ? 'rgba(0,255,0,0)' : 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - a, y - a, a * 2, a * 2); }); }
  if (R.wear) for (const x of [0.2, 0.36, 0.64, 0.8]) { const q = g.createLinearGradient((x - 0.07) * W, 0, (x + 0.07) * W, 0); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(0.5, tone(-R.wear)); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, W, H); }
  // rubber laid down by years of standing starts: a dark lane with two darker tyre tracks
  for (const c of R.groove ?? []) for (const [o, half, k] of [[0, 1.9, 0.2], [-0.78, 0.34, 0.26], [0.78, 0.34, 0.26]]) { const x = c * W + o * px, a = half * px, q = g.createLinearGradient(x - a, 0, x + a, 0); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(0.3, tone(-k)); q.addColorStop(0.7, tone(-k)); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - a, 0, a * 2, H); }
  for (let i = 0; i < (R.patch ?? 0); i++) { const x = (0.1 + r() * 0.5) * W, y = r() * H, pw = (1.1 + r() * 1.6) * px, ph = (1.5 + r() * 4) * py, k = -(0.16 + r() * 0.14); wrap(() => { g.fillStyle = tone(k); g.fillRect(x, y, pw, ph); g.strokeStyle = tone(-0.34); g.lineWidth = 2.6; g.strokeRect(x, y, pw, ph); }); }
  if (R.slabs) { g.fillStyle = tone(-0.4); for (let y = 0; y < H; y += H / 4) g.fillRect(0, y, W, 2.5); for (const x of [0.33, 0.66]) g.fillRect(x * W, 0, 2.5, H); }
  if (R.joint) { g.fillStyle = tone(-0.3); g.fillRect(W * 0.5, 0, 1.8, H); }
  const walk = (n, step, turn) => { let x = r() * W, y = r() * H, a = (r() < 0.6 ? Math.PI / 2 : 0) + (r() - 0.5) * 0.9; const p = [[x, y]]; for (let k = 0; k < n; k++) { a += (r() - 0.5) * turn; x += Math.cos(a) * step; y += Math.sin(a) * step; p.push([x, y]); } return p; }, trace = (p, wd, k) => wrap(() => { g.strokeStyle = tone(k); g.lineWidth = wd; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }); g.lineJoin = g.lineCap = 'round';
  for (let i = 0; i < (R.cracks ?? 0); i++) trace(walk(8 + r() * 22, 7, 0.9), 0.9 + r() * 0.8, -0.42); for (let i = 0; i < (R.snakes ?? 0); i++) trace(walk(8 + r() * 12, 14, 0.7), 3.4 + r() * 1.8, -0.5); // cracks, and the tar poured into older ones
  if (R.ice) { for (const x of [0.24, 0.4, 0.6, 0.76]) { const q = g.createLinearGradient((x - 0.055) * W, 0, (x + 0.055) * W, 0); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(0.5, 'rgba(0,0,0,.42)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, W, H); } for (let i = 0; i < 90; i++) { const x = r() * W, y = r() * H, a = 6 + r() * 26, b = 4 + r() * 20, k = (r() - 0.35) * 0.16; wrap(() => { g.fillStyle = tone(k); g.beginPath(); g.ellipse(x, y, a, b, 0, 0, TAU); g.fill(); }); } }
  g.globalCompositeOperation = 'lighter'; const line = (x, wd, yel, y0 = 0, y1 = H) => { g.fillStyle = yel ? 'rgb(235,0,235)' : 'rgb(235,0,0)'; g.fillRect(x - wd * px / 2, y0, wd * px, y1 - y0); };
  if (R.edge) { line(0.34 * px, 0.14, R.edge > 1); line(W - 0.34 * px, 0.14, R.edge > 1); }
  if (R.mid) { const [y, wd, kind] = R.mid; if (kind === 'solid') line(W / 2, wd, y); else if (kind === 'dash') for (let k = 0; k < 2; k++) line(W / 2, wd, y, k * 12 * py, (k * 12 + 5) * py); else if (kind === 'double') for (const o of [-0.15, 0.15]) line(W / 2 + o * px, wd, y); else for (const x of [1 / 3, 2 / 3]) for (let k = 0; k < 2; k++) line(x * W, wd, y, k * 12 * py, (k * 12 + 6) * py); }
  if (R.split) for (const o of [-R.split, R.split]) for (let k = 0; k < 2; k++) line(W / 2 + o * px, 0.13, 0, k * 12 * py, (k * 12 + 5) * py);
  g.globalCompositeOperation = 'multiply'; for (let i = 0; i < 900; i++) { const v = 40 + r() * 170 | 0; g.fillStyle = `rgb(${v},255,${v})`; g.fillRect(r() * W, r() * H, 1 + r() * 4, 1 + r() * 7); }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

const lampV = (n) => (n ? 'attribute vec3 lamp; varying vec3 vLamp;\n' : ''), lampB = (n) => (n ? ' vLamp = lamp;' : ''), lampF = (n) => (n ? 'varying vec3 vLamp;\n' : ''), lampE = '#include <emissivemap_fragment>\n totalEmissiveRadiance += vLamp * diffuseColor.rgb;';
const v3 = (a) => ({ value: new THREE.Vector3(...a) }), f1 = (v) => v.toFixed(4);

// base: brightness of the tar, dirt: what the wind blows on to the edges, wet: 0 dry to 1 soaked
// open: a square of tar without edges, for junctions
export function roadMaterial(w, map, open = 0) {
  const { e, q, art, night } = w, wet = e.wet ?? 0, bump = art.asph_n ?? art.snow_n, ice = e.road === 'snow', p = { map, vertexColors: true }, m = q.std ? new THREE.MeshStandardMaterial({ ...p, roughness: 1, metalness: 0 }) : new THREE.MeshLambertMaterial(p), glow = night && wet && q.std, U = { tD: { value: art.asph_d }, tM: { value: art.macro_d }, tN: { value: bump ?? null }, lP: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) }, lC: { value: Array.from({ length: 10 }, () => new THREE.Vector3()) }, base: v3(e.tar ?? [0.088, 0.088, 0.092]), dirt: v3(e.dirt ?? [0.14, 0.12, 0.09]) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); s.vertexShader = 'varying vec2 vWp;\n' + lampV(night) + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = position.xz;' + lampB(night));
    s.fragmentShader = `varying vec2 vWp; uniform sampler2D tD, tM${bump ? ', tN' : ''}; uniform vec3 base, dirt; float rGrain, rPaint, rPool;\n` + lampF(night) + s.fragmentShader.replace('#include <map_fragment>', /* glsl */`
      vec3 cv = texture2D(map, vMapUv).rgb; float gr = texture2D(tD, vWp*${ice ? '.21' : '.3125'}).r*2., mc = texture2D(tM, vWp*.0437).r*2., far = texture2D(tM, vWp*.0113 + .37).r*2.; rGrain = gr;
      float tone = cv.g*2.; ${ice ? `vec3 tar = mix(vec3(.2, .22, .25), base, clamp(tone*tone*(.72 + .28*mc) + (gr - 1.)*.12, 0., 1.)); rPaint = 0.;` : `vec3 tar = base*mix(1., gr, .85)*mix(1., mc, .8)*mix(1., far, .5)*tone; rPaint = clamp(cv.r*1.1*smoothstep(.05, .75, gr*.5 + .28), 0., 1.);`}
      vec3 alb = mix(tar, mix(vec3(.62, .62, .59), vec3(.62, .37, .05), clamp(cv.b/max(cv.r, .02), 0., 1.))*(.82 + .18*gr), rPaint);
      float ed = min(vMapUv.x, 1. - vMapUv.x) + (mc - 1.)*.035 + (gr - 1.)*.012; alb = mix(alb, dirt*(.6 + .4*gr), (1. - smoothstep(.0, .06, ed))*${ice || open ? '.0' : '.72'});
      rPool = ${wet ? `smoothstep(${f1(1.12 - wet * 0.32)}, ${f1(0.92 - wet * 0.32)}, far*.6 + mc*.4)` : '0.'}; alb *= mix(1., mix(.62, .42, rPool), ${f1(wet)}); diffuseColor.rgb *= alb;`);
    if (night) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', lampE);
    if (q.std) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', `float roughnessFactor = ${ice ? 'mix(.34, .82, clamp(cv.g*2., 0., 1.))' : wet ? `mix(mix(.88, .42, ${f1(wet)}), .09, rPool)` : 'mix(.9 - .16*(rGrain - 1.) - .22*(1. - clamp(cv.g*2., 0., 1.)), .6, rPaint)'}; roughnessFactor = clamp(roughnessFactor, .06, 1.);`)
      .replace('#include <normal_fragment_maps>', bump ? `vec2 bp = texture2D(tN, vWp*${ice ? '.21' : '.3125'}).xy*2. - 1.; normal = normalize(normal + (viewMatrix*vec4(bp.x, 0., bp.y, 0.)).xyz*${ice ? '.9' : '.8'}*(1. - rPool*.96)*(1. - rPaint*.5));` : '');
  };
  if (glow && w.streaks) { U.lP = w.streaks.lP; U.lC = w.streaks.lC; }
  if (glow) { const old = m.onBeforeCompile; m.onBeforeCompile = (s) => { old(s); s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform vec4 lP[10]; uniform vec3 lC[10];\nvoid main() {').replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
      { vec3 vw = (vec4(vViewPosition, 0.)*viewMatrix).xyz, wp = cameraPosition - vw, V = normalize(vw), n = inverseTransformDirection(normal, viewMatrix); float a = mix(.22, .03, rPool), a2 = a*a; vec3 s = vec3(0.);
      for (int i = 0; i < 10; i++) { vec3 l = lP[i].xyz - wp; float d2 = dot(l, l); l *= inversesqrt(d2); vec3 h = normalize(l + V); float nh = max(dot(n, h), 0.), q = nh*nh*(a2 - 1.) + 1., F = .025 + .975*pow(1. - max(dot(V, h), 0.), 5.); s += lC[i]*lP[i].w*min(a2/(3.14159*q*q), 60.)*F*max(dot(n, l), 0.)/(d2*max(4.*max(dot(n, V), .03), .1)); }
      reflectedLight.directSpecular += min(s, vec3(3.)); }`); }; w.streaks = U; }
  m.customProgramCacheKey = () => ['road', wet, night, ice, !!bump, q.std, glow, open].join(); return m;
}

// Ground blends three pictures; the shares of the second and third come with every point (uv), large stains hide the repeats.
const GROUND = {
  grass: { a: ['grass_c', 0.3, 1], b: ['forest_c', 0.24, 1], c: ['rock_c', 0.11, 1] }, forest: { a: ['forest_c', 0.24, 1], b: ['grass_c', 0.3, 0.85], c: ['rock_c', 0.11, 1] }, sand: { a: ['sand_c', 0.27, 1], b: ['sand_c', 0.063, 0.9], c: ['cliff_c', 0.075, 0.95] },
  lot: { a: ['asph_d', 0.3125, 0.2], b: ['grass_c', 0.3, 1], c: ['forest_c', 0.24, 1] }, conc: { a: ['conc_d', 0.17, 0.3], b: ['asph_d', 0.3125, 0.17], c: ['macro_d', 0.09, 0.24], n: 0.17 }, snow: { a: ['asph_d', 0.21, 1.5], b: ['asph_d', 0.05, 1.42], c: ['rock_c', 0.11, 1], n: 0.13 },
};
export function groundMaterial(w, kind) {
  const { q, art, night } = w, G = GROUND[kind], bump = G.n && (kind === 'snow' ? art.snow_n : art.conc_n), p = { vertexColors: true }, std = q.std && (kind === 'conc' || kind === 'snow'), m = std ? new THREE.MeshStandardMaterial({ ...p, roughness: kind === 'snow' ? 0.78 : 0.7, metalness: 0 }) : new THREE.MeshLambertMaterial(p), U = { tA: { value: art[G.a[0]] }, tB: { value: art[G.b[0]] }, tC: { value: art[G.c[0]] }, tM: { value: art.macro_d }, tN: { value: bump ?? null } }, soft = kind === 'snow';
  const grey = (k) => (/_d$/.test(G[k][0]) ? (soft ? `(vec3(${f1(G[k][2] / 2)})*(.9 + .2*texture2D(t${k.toUpperCase()}, vWp*${f1(G[k][1])}).r))` : `(texture2D(t${k.toUpperCase()}, vWp*${f1(G[k][1])}).rrr*${f1(G[k][2])})`) : `(texture2D(t${k.toUpperCase()}, ${k === 'b' ? 'vec2(vWp.y, -vWp.x)' : 'vWp'}*${f1(G[k][1])}).rgb*${f1(G[k][2])})`);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U); s.vertexShader = 'varying vec2 vWp, vMx;\n' + lampV(night) + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = position.xz; vMx = uv;' + lampB(night));
    s.fragmentShader = `varying vec2 vWp, vMx; uniform sampler2D tA, tB, tC, tM${bump ? ', tN' : ''};\n` + lampF(night) + s.fragmentShader.replace('#include <map_fragment>', /* glsl */`
      vec3 gA = ${grey('a')}, gB = ${grey('b')}, gC = ${grey('c')}; float m1 = texture2D(tM, vWp*.0171).r*2., m2 = texture2D(tM, vWp.yx*.0043 + .21).r*2.;
      ${/_c$/.test(G.a[0]) ? `gA = mix(gA, texture2D(tA, vec2(vWp.x*.8 - vWp.y*.6, vWp.x*.6 + vWp.y*.8)*${f1(G.a[1] * 0.29)}).rgb, .42);` : ''}
      float lA = dot(gA, vec3(.33)), lB = dot(gB, vec3(.33)), kB = smoothstep(.3, .7, vMx.x + (m1 - 1.)*.45 + (lB - lA)*1.4), kC = smoothstep(.35, .65, vMx.y + (m1 - 1.)*.25);
      diffuseColor.rgb *= mix(mix(gA, gB, kB), gC, kC)*mix(1., m1*m2, ${soft ? '.1' : '.42'});`);
    if (night) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', lampE);
    if (bump) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `vec2 bp = texture2D(tN, vWp*${f1(G.n)}).xy*2. - 1.; normal = normalize(normal + (viewMatrix*vec4(bp.x, 0., bp.y, 0.)).xyz*${soft ? '1.1' : '.7'});`);
  };
  m.customProgramCacheKey = () => ['ground', kind, night, !!bump, std].join(); return m;
}
