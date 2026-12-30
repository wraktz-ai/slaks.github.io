// Claudey: every frame is a pure function of time, so any frame can be rendered on its own.
import * as T from 'three';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export const DUR = 8, V0 = 1.55;            // film length, and where the voice starts
const v = t => V0 + t;                      // voice time -> film time
const { sin, cos, PI, abs, max, min, exp, sqrt, pow } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x)), lerp = (a, b, k) => a + (b - a) * k;
const ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const C = h => new T.Color(h), V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

/* ---------- motion: targets run through a damped spring, which gives overshoot and settle ---------- */
const DT = 1 / 240, N = Math.ceil((DUR + .3) / DT);
const sampler = a => t => { const x = clamp(t / DT, 0, N - 1), i = x | 0; return lerp(a[i], a[min(i + 1, N)], x - i); };
function track(keys, f = 3, z = .6, r = 0) { // keys: [time, value, ramp seconds]
  const k1 = z / (PI * f), k2 = 1 / (2 * PI * f) ** 2, k3 = r * z / (2 * PI * f), a = new Float32Array(N + 1);
  let y = keys[0][1], yd = 0, xp = y, i = 0, from = y;
  for (let n = 0; n <= N; n++) {
    const t = n * DT; while (i + 1 < keys.length && keys[i + 1][0] <= t) { from = xp; i++; }
    const [t0, val, ramp = 0] = keys[i], x = ramp ? lerp(from, val, ease((t - t0) / ramp)) : val;
    y += DT * yd; yd += DT * (x + k3 * (x - xp) / DT - y - k1 * yd) / max(k2, DT * k1, DT * DT / 2 + DT * k1 / 2); xp = x; a[n] = y;
  }
  return sampler(a);
}

/* ---------- lip sync: mouth shapes against the recorded phonemes (seconds in the voice file) ---------- */
const VIS = { //        open  half-w corner upper teeth tongue
  smile: [0, .155, .050, .3, 0, 0], grin: [.10, .185, .066, .10, 1, .5], beam: [.215, .225, .078, .08, 1, 1], oh: [.075, .062, 0, .5, 0, 0],
  mbp: [0, .130, .018, .4, 0, 0], h: [.11, .14, .03, .2, .6, .4], aa: [.20, .168, .032, .18, .9, .9], AA: [.285, .188, .038, .16, 1, 1],
  ih: [.115, .180, .046, .18, 1, .6], iy: [.085, .205, .056, .18, 1, .4], IY: [.105, .226, .070, .16, 1, .5], ey: [.145, .190, .046, .17, 1, .7], EY: [.180, .207, .052, .16, 1, .8],
  n: [.085, .155, .032, .25, 1, 1.3], z: [.050, .172, .038, .4, 1, 0], k: [.105, .148, .030, .2, .8, .5], ao: [.190, .126, .004, .38, .3, .7], AO: [.262, .136, 0, .36, .4, .9],
  ah: [.150, .146, .022, .24, .6, .6], w: [.062, .066, 0, .5, 0, 0]
};
const LEAD = .035, SPEECH = [[-1.5, 'smile'], [-1.02, 'smile'], [-.9, 'oh'], [-.62, 'oh'], [-.5, 'smile'], [-.34, 'smile'], [-.2, 'beam'], [-.04, 'grin'],
  [.03, 'h'], [.12, 'aa'], [.22, 'AA'], [.31, 'aa'], [.38, 'ih'], [.48, 'iy'], [.58, 'grin'], [.70, 'grin'],                                   // Hi!
  [.765, 'mbp'], [.835, 'mbp'], [.90, 'aa'], [.965, 'ih'], [1.02, 'n'], [1.08, 'ey'], [1.12, 'ih'], [1.15, 'mbp'], [1.19, 'mbp'], [1.23, 'ih'], [1.29, 'z'], [1.35, 'z'], // My name is
  [1.41, 'k'], [1.48, 'n'], [1.55, 'ao'], [1.65, 'AO'], [1.735, 'n'], [1.79, 'iy'], [1.89, 'IY'], [2.05, 'grin'], [2.2, 'grin'],                // Claudey!
  [2.28, 'aa'], [2.35, 'aa'], [2.41, 'ih'], [2.455, 'w'], [2.505, 'ah'], [2.57, 'z'], [2.64, 'z'],                                             // I was
  [2.68, 'mbp'], [2.715, 'mbp'], [2.76, 'ey'], [2.815, 'ih'], [2.85, 'n'], [2.885, 'mbp'], [2.94, 'mbp'], [2.99, 'aa'], [3.05, 'ih'],            // made by
  [3.10, 'k'], [3.17, 'k'], [3.23, 'n'], [3.30, 'ao'], [3.39, 'AO'], [3.47, 'n'], [3.53, 'n'], [3.58, 'ey'], [3.66, 'EY'], [3.73, 'iy'],         // Claude A
  [3.80, 'aa'], [3.89, 'AA'], [3.99, 'AA'], [4.07, 'ih'], [4.16, 'iy'], [4.27, 'beam'], [4.75, 'beam'], [5.0, 'grin'], [5.5, 'grin'], [5.72, 'smile'], [7, 'smile']]; // I!
const mouthRaw = (t, c) => { t = t - V0 + LEAD; let i = 0; while (i < SPEECH.length - 2 && SPEECH[i + 1][0] < t) i++;
  const [a, A] = SPEECH[i], [b, B] = SPEECH[i + 1]; return lerp(VIS[A][c], VIS[B][c], ease((t - a) / (b - a))); };
const mouth = [0, 1, 2, 3, 4, 5].map(c => { const a = new Float32Array(N + 1); let y = mouthRaw(0, c); for (let n = 0; n <= N; n++) { y += (mouthRaw(n * DT, c) - y) * .28; a[n] = y; } return sampler(a); });

/* ---------- performance ---------- */
const JUMP = v(3.52), AIR = .58, LAND = JUMP + AIR, POP = 1.2, NAME = v(1.40);
const hop = t => { const u = (t - JUMP) / AIR; return u > 0 && u < 1 ? .66 * 4 * u * (1 - u) : 0; };
const rise = track([[0, -2.33], [.22, -.98], [1.0, -1.34, .12], [POP, 0]], 2.35, .43);
const squash = track([[0, 1], [.22, 1.05], [.45, 1], [1.0, .84], [POP, 1.2], [1.4, 1], [v(.08), 1.05], [v(.32), 1], [v(1.30), .885], [v(1.46), 1.13], [v(1.75), 1],
  [v(2.27), 1.045], [v(2.42), 1], [v(3.12), .90, .16], [JUMP - .04, 1.22], [JUMP + .2, 1.04], [LAND - .1, 1.10], [LAND, .83], [LAND + .12, 1]], 3.5, .34);
const yaw = track([[0, 0], [.42, -.30], [.66, .30], [.88, 0], [v(.05), -.06], [v(.76), .16], [v(1.4), 0], [v(2.02), 0], [v(2.27), -.17], [v(2.66), .22], [v(3.1), 0], [LAND + .25, .08], [LAND + .7, -.10], [7.4, 0]], 2.4, .62);
const roll = track([[0, 0], [v(-.1), .10], [v(.62), -.09], [v(1.36), 0], [v(1.95), .05], [v(2.27), -.08], [v(2.66), .09], [v(3.1), 0], [LAND + .1, -.05], [LAND + .5, .115], [7.4, .06]], 2.1, .5);
const lean = track([[0, 0], [.3, .05], [POP, -.10], [1.5, .03], [v(.76), .11], [v(1.4), -.10], [v(1.9), .08], [v(2.27), .06], [v(3.12), .02], [JUMP, -.10], [LAND, .06], [LAND + .3, .02]], 2.6, .55);
const faceY = track([[0, .02], [.3, .05], [POP, .06], [1.6, 0], [v(1.42), .07], [v(1.98), -.10], [v(2.24), 0], [v(3.08), .07], [JUMP, .08], [LAND, .05], [LAND + .3, 0]], 3, .7);
const brow = track([[0, 0], [.35, .06], [1.0, -.02], [POP, .085], [1.6, .03], [v(.05), .09], [v(.6), .02], [v(1.42), .095], [v(2.0), .02], [v(2.27), .06], [v(2.6), .01], [v(3.12), -.02], [JUMP, .10], [LAND + .3, .03], [6.75, .06]], 4, .55);
const happy = track([[0, 0], [JUMP + .02, 1], [LAND + .32, 0]], 7, .9);
const BLINKS = [.60, .78, v(.68), v(2.14), 7.55];
const lidL = track([[0, 1]], 5, 1), wink = track([[0, 0], [6.62, 1], [7.06, 0]], 6, .9);
const blink = t => { let e = 1; for (const b of BLINKS) { const d = (t - b) / .075; if (abs(d) < 1) e = min(e, d * d); } return e; };
// arms: elbow and hand targets in body space, right side (+x); the left side mirrors them
const POSE = {
  edge: [[.98, 1.02, .66], [.66, 1.12, 1.16]], rest: [[1.13, .72, .22], [1.05, .40, .42]], wave: [[1.34, 1.06, .28], [1.56, 1.72, .50]], chest: [[1.22, .66, .66], [.40, .86, 1.10]],
  wide: [[1.30, 1.16, .34], [1.86, 1.62, .56]], up: [[1.22, 1.62, .16], [1.30, 2.36, .30]], show: [[1.30, .74, .52], [1.86, 1.06, .84]], back: [[1.16, .62, -.04], [1.22, .30, -.06]], cheer: [[1.26, .98, .40], [1.44, 1.52, .72]]
};
const armKeys = {
  R: [[0, 'edge'], [1.0, 'back'], [POP, 'up'], [1.42, 'wave'], [v(.74), 'chest'], [v(1.28), 'back'], [v(1.44), 'wide'], [v(2.02), 'rest'], [v(2.25), 'chest'], [v(3.06), 'back'], [JUMP - .06, 'up'], [LAND + .06, 'cheer'], [LAND + .42, 'wave']],
  L: [[0, 'edge'], [1.0, 'back'], [POP, 'up'], [1.45, 'rest'], [v(1.28), 'back'], [v(1.46), 'wide'], [v(2.05), 'rest'], [v(2.62), 'show'], [v(3.08), 'back'], [JUMP - .04, 'up'], [LAND + .08, 'cheer'], [LAND + .5, 'rest']]
};
const arms = Object.fromEntries(Object.entries(armKeys).map(([k, ks]) => [k, [0, 1].map(j => [0, 1, 2].map(c => track(ks.map(([t, p]) => [t, POSE[p][j][c]]), j ? 2.7 : 3.3, j ? .5 : .62)))]));
const waving = track([[0, 0], [1.5, 1], [v(.70), 0], [LAND + .55, 1], [7.5, .35]], 3, 1);
// camera: distance, aim height, height, sideways
const cam = { d: track([[0, 7.5], [.92, 7.5], [.98, 9.9], [1.50, 8.95], [v(1.36), 8.7], [v(2.2), 8.95], [v(3.1), 10.25], [LAND + .3, 9.1, 1.2]], 1.5, .95), y: track([[0, .72], [.98, 1.50], [1.55, 1.32], [v(1.38), 1.22], [JUMP - .1, 1.40], [LAND, 1.24]], 1.5, .95), x: track([[0, -.35], [1.1, 0], [v(2.3), .12, 1], [v(3.2), 0, 1]], .9, 1) };

/* ---------- body: a gumdrop surface, bent and squashed on the CPU so everything on it can follow ---------- */
const A = 1.05, B = .96, PW = 2.45, DEP = .94, H = 2 * A;
const wide = y => B * (1 - .075 * (y - A) / A), rad = y => wide(y) * pow(max(0, 1 - pow(abs((y - A) / A), PW)), 1 / PW), front = (x, y) => DEP * sqrt(max(0, rad(y) ** 2 - x * x));
const S = { sq: 1, roll: 0, lean: 0 };
function bend(p) { // p: rest-space point (feet at y=0) -> posed point, in place
  const k = 1 / sqrt(S.sq), h = p.y / H, L = H * S.sq, y = p.y * S.sq; let x = p.x * k, z = p.z * k, yy = y;
  const arc = (f, q) => { const a = f * h; if (abs(f) < 1e-4) return [q, yy]; return [L / f * (1 - cos(a)) + q * cos(a), L / f * sin(a) - q * sin(a)]; };
  let X, Y1, Z, Y2; [X, Y1] = arc(S.roll, x); [Z, Y2] = arc(S.lean, z); return p.set(X, Y1 + Y2 - yy, Z);
}
const _o = V(), _a = V(), _b = V(), _n = V(), _m = new T.Matrix4();
function place(obj, x, y, out = 0, z = front(x, y)) { // stick an object on the posed surface, facing outwards
  const e = .02; _o.set(x, y, z); bend(_o); _a.set(x + e, y, front(x + e, y)); bend(_a).sub(_o).normalize(); _b.set(x, y + e, front(x, y + e)); bend(_b).sub(_o).normalize();
  _n.crossVectors(_a, _b).normalize(); _a.crossVectors(_b, _n).normalize(); _m.makeBasis(_a, _b, _n); obj.quaternion.setFromRotationMatrix(_m); obj.position.copy(_o).addScaledVector(_n, out);
}
function lathe(nu, nv) {
  const pos = [], idx = [];
  for (let j = 0; j <= nv; j++) { const th = PI * j / nv, c = cos(th), s = sin(th), y = A + A * Math.sign(c) * pow(abs(c), 2 / PW), r = wide(y) * pow(max(s, 0), 2 / PW);
    for (let i = 0; i <= nu; i++) { const ph = 2 * PI * i / nu - PI / 2; pos.push(r * cos(ph), y, r * sin(ph) * DEP); } }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('rest', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
function tube(n, m) { // a sweep whose rings are rewritten each frame
  const g = new T.BufferGeometry(), idx = []; g.setAttribute('position', new T.BufferAttribute(new Float32Array((n + 1) * m * 3), 3));
  for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) { const a = j * m + i, b = j * m + (i + 1) % m; idx.push(a, b, a + m, b, b + m, a + m); }
  g.setIndex(idx); g.userData = { n, m }; return g;
}
const _t = V(), _u = V(), _w = V(), _p = V(), _q = V();
function sweep(g, path, radius, ref, flat = 1) {
  const { n, m } = g.userData, P = g.attributes.position;
  for (let j = 0; j <= n; j++) { const s = j / n; path(s, _p); path(min(1, s + .01), _q); path(max(0, s - .01), _t); _t.subVectors(_q, _t).normalize(); _u.crossVectors(ref, _t).normalize(); _w.crossVectors(_t, _u); const r = radius(s);
    for (let i = 0; i < m; i++) { const a = 2 * PI * i / m, c = cos(a) * r, d = sin(a) * r * lerp(1, flat, ease((s - .6) / .25)); P.setXYZ(j * m + i, _p.x + _u.x * c + _w.x * d, _p.y + _u.y * c + _w.y * d, _p.z + _u.z * c + _w.z * d); } }
  P.needsUpdate = true; g.computeVertexNormals();
}

const BODY_GLSL = /* glsl */`
uniform vec4 uM; uniform vec4 uMc; uniform vec2 uTe; uniform vec3 uEye; uniform mat3 uRot; varying vec3 vRest;
float lip(vec2 q, out float yu, out float yl){ float X=clamp(q.x/uM.x,-1.,1.),g=pow(max(1.-X*X,0.),.60),mid=uM.z*(X*X*1.5-.5); yu=mid+uM.y*uM.w*g; yl=mid-uM.y*(1.-uM.w)*g;
  float dx=abs(q.x)-uM.x, dy=max(q.y-yu,yl-q.y); float s=2.*uM.z*X*1.5/uM.x; dy/=mix(sqrt(1.+s*s),1.,smoothstep(.55,.95,abs(X))); return (dx>0.?length(vec2(dx,q.y-mid)):dy)-.0135; }`;

export async function create(canvas, W, HH) {
  const R = new T.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true }); R.setSize(W, HH, false); R.toneMapping = T.NoToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap; R.autoClear = false;
  const base = new URL('./assets/', import.meta.url), face = new FontFace('Fredoka', `url(${new URL('fredoka.ttf', base)})`); document.fonts.add(await face.load());
  const font = new Font(await new TTFLoader().loadAsync(new URL('fredoka.ttf', base).href)), rnd = rng(7), scene = new T.Scene(), camera = new T.PerspectiveCamera(28, W / HH, .5, 120);

  /* light */
  const aim = V(0, .9, .4), light = (c, i, size, rad) => { const l = new T.DirectionalLight(c, i); l.target.position.copy(aim); scene.add(l, l.target); if (size) { l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.radius = rad; l.shadow.normalBias = .025; l.shadow.bias = -.0006; Object.assign(l.shadow.camera, { left: -4.4, right: 4.4, top: 4.2, bottom: -4.2, near: 2, far: 26 }); } return l; };
  const sun = light('#ffeccb', 3.0, 1536, 2.2), dome = light('#cfe6ff', 2.0, 768, 3.5), rim = light('#fff0dc', 2.0); rim.position.set(6, 4.5, -7);
  scene.add(new T.HemisphereLight('#cfe4ff', '#ffd2bd', .40));
  { const s = new T.Scene(), dm = new T.Mesh(new T.SphereGeometry(20, 32, 24), new T.ShaderMaterial({ side: T.BackSide, vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p;void main(){float h=normalize(p).y;vec3 c=mix(vec3(1.,.82,.68),vec3(.30,.58,.95),smoothstep(-.1,.8,h));gl_FragColor=vec4(mix(vec3(.95,.86,.84),c,smoothstep(-.25,.05,h)),1.);}' })); s.add(dm);
    const box = (x, y, z, w, h, i) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: C('#fff').multiplyScalar(i), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); }; box(-7, 8, 8, 5, 5, 9); box(9, 3, 5, 2, 7, 2.5);
    const pm = new T.PMREMGenerator(R); scene.environment = pm.fromScene(s, .015).texture; scene.environmentIntensity = .32; }

  /* sky */
  const sky = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { a: { value: C('#4aa3ec') }, b: { value: C('#96d3f6') }, c: { value: C('#ffe4c6') }, asp: { value: W / HH }, t: { value: 0 }, ray: { value: 0 }, o: { value: new T.Vector2() } },
    vertexShader: 'varying vec2 p;void main(){p=position.xy;gl_Position=vec4(position.xy,1.,1.);}', fragmentShader: `varying vec2 p;uniform vec3 a,b,c;uniform float asp,t,ray;uniform vec2 o;
    void main(){float h=p.y*.5+.5;vec3 k=mix(c,vec3(1.,.93,.82),smoothstep(.0,.24,h));k=mix(k,b,smoothstep(.16,.52,h));k=mix(k,a,smoothstep(.40,1.05,h));vec2 s=(p-vec2(-.66,.93))*vec2(asp,1.);float d2=dot(s,s);k=mix(k,vec3(1.7,1.6,1.4),.85*exp(-d2*7.));k+=vec3(.10,.12,.12)*exp(-d2*1.6);
    vec2 q=(p-o)*vec2(asp,1.);float an=atan(q.y,q.x),r=length(q);float w=smoothstep(-.06,.06,sin(an*11.+t*.35));k+=vec3(1.,.97,.86)*w*ray*.17*smoothstep(.1,.6,r)*exp(-r*.45);gl_FragColor=vec4(k,1.);}` })); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

  /* clouds */
  const puffGeo = new T.SphereGeometry(1, 40, 28), white = new T.MeshLambertMaterial({ color: '#e9ecf5', emissive: '#ece8f6', emissiveIntensity: .15 }), puffs = [];
  const puff = (x, y, z, r, sy = .92) => { const m = new T.Mesh(puffGeo, white); m.position.set(x, y, z); m.scale.set(r, r * sy, r); m.castShadow = m.receiveShadow = true; m.userData = { x, y, z, r, sy, ph: rnd() * 6.3, d: Math.hypot(x, z) }; scene.add(m); puffs.push(m); };
  for (const [x, y, z, r] of [[0, -.98, -.5, 1.02], [-1.15, -.72, -.55, .92], [1.2, -.70, -.6, .94], [-2.1, -.74, -.35, .82], [2.15, -.76, -.4, .84], [-2.95, -.92, -.1, .62], [3.0, -.95, -.15, .64], [-3.55, -1.08, .05, .40], [3.62, -1.10, 0, .42],
    [-.62, -.62, .78, .66], [.66, -.64, .80, .68], [-1.55, -.60, .62, .70], [1.62, -.62, .60, .70], [-2.45, -.82, .62, .58], [2.5, -.84, .6, .58], [0, -.72, 1.12, .66], [-1.12, -.74, 1.42, .60], [1.1, -.75, 1.44, .60], [-2.0, -.92, 1.32, .52], [2.05, -.93, 1.3, .52],
    [-.45, -.98, 1.95, .60], [.52, -1.0, 1.95, .60], [-1.4, -1.06, 1.92, .55], [1.45, -1.07, 1.9, .55], [-2.3, -1.18, 1.72, .46], [2.35, -1.2, 1.7, .46], [-3.05, -1.2, 1.0, .44], [3.1, -1.22, .95, .44], [0, -1.7, .6, 1.25], [-1.6, -1.72, .5, 1.05], [1.65, -1.74, .5, 1.05]]) puff(x, y, z, r);
  const far = []; { const farMat = [0, 1, 2].map(i => new T.MeshLambertMaterial({ color: C('#ffffff').lerp(C('#cfe8fb'), i * .22), emissive: C('#dcebfa'), emissiveIntensity: .31 + i * .10 })), g = new T.SphereGeometry(1, 26, 18);
    for (const [x, y, z, s, k, seed] of [[-6.6, 2.35, -9, 1.0, 0, 3], [7.0, 3.3, -11, 1.1, 0, 5], [-10.5, -1.2, -16, 2.0, 1, 11], [11.5, -.9, -17, 2.2, 1, 9], [-3.2, 6.6, -24, 1.7, 2, 21], [15.5, 7.4, -30, 2.4, 2, 14], [-17, 6.2, -30, 2.4, 2, 8], [3.2, -2.6, -20, 2.8, 2, 17]]) {
      const G = new T.Group(), q = rng(seed); const bump = (x, y, z, r) => { const m = new T.Mesh(g, farMat[k]); m.position.set(x, y, z); m.scale.set(r, r * .9, r); G.add(m); }; const pk = (q() - .5) * .8; bump(pk, .74, 0, .80); bump(pk - .78, .46, .12, .60); bump(pk + .82, .50, .10, .63); bump(pk + .30, 1.06, -.1, .56); bump(pk - .42, .98, -.15, .50); for (const e of [-1, 1]) { bump(e * 1.42, .30, .05, .42 + q() * .10); bump(e * 1.92, .18, .1, .24 + q() * .08); bump(e * (.95 + q() * .2), .22, .38, .36 + q() * .08); } bump(pk * .3, .24, .46, .44); G.position.set(x, y, z); G.scale.setScalar(s); G.userData = { x, s }; scene.add(G); far.push(G); } }

  /* Claudey */
  const hero = new T.Group(); scene.add(hero);
  const U = { uM: { value: new T.Vector4(.15, 0, .05, .3) }, uMc: { value: new T.Vector4(0, .98, .60, 1.05) }, uTe: { value: new T.Vector2() }, uEye: { value: V(0, 1, 9) }, uRot: { value: new T.Matrix3() } };
  const skin = o => new T.MeshPhysicalMaterial({ color: '#e68a64', roughness: .56, sheen: .55, sheenRoughness: .45, sheenColor: C('#ffb08a'), envMapIntensity: .9, emissive: '#ff6a3a', emissiveIntensity: .02, ...o });
  const bodyMat = skin(); bodyMat.onBeforeCompile = s => { Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rest; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=rest;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + BODY_GLSL).replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb*=mix(vec3(.95,.87,.84),vec3(1.04,1.06,1.07),smoothstep(.1,1.9,vRest.y));
      float mIn=0.,mD=1.; vec2 mG=vec2(0.); if(vRest.z>0.){
        vec2 ck=vec2(abs(vRest.x)-uMc.z,vRest.y-uMc.w); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.235,.20),.62*(1.-smoothstep(.03,.215,length(ck*vec2(1.,1.18)))));
        vec2 q=vRest.xy-uMc.xy; float yu,yl; mD=lip(q,yu,yl); float e=.004,a1,a2; mG=vec2(lip(q+vec2(e,0.),a1,a2)-mD,lip(q+vec2(0.,e),a1,a2)-mD)/e; float aa=max(fwidth(mD),1e-4)*.8; mIn=1.-smoothstep(-aa,aa,mD);
        vec3 vd=normalize(uEye-vRest); vec2 px=vd.xy/max(vd.z,.35);
        vec2 qt=q+px*.10, qg=q+px*.035; float bot=-uM.y*(1.-uM.w)-uM.z*.5; vec3 col=mix(vec3(.16,.010,.022),vec3(.34,.022,.040),smoothstep(bot+uM.y,bot,q.y));
        float tr=uM.x*.70, th=max(uM.y*.52,.02); vec2 tq=(qt-vec2(0.,bot+th*(uTe.y>1.1?1.0:.30)))/vec2(tr,th); float tg=1.-smoothstep(.82,1.,length(tq)); col=mix(col,vec3(.93,.20,.22)*(1.-.28*exp(-tq.x*tq.x*60.)*step(tq.y,.8)),tg*clamp(uTe.y,0.,1.)*smoothstep(.03,.08,uM.y));
        float y2u,y2l; lip(qg,y2u,y2l); float hT=min(.052,uM.y*.42+.01); float te=smoothstep(-aa,aa,qg.y-(y2u-hT))*(1.-smoothstep(uM.x*.80,uM.x*.86,abs(qg.x))); col=mix(col,vec3(.98,.95,.90),te*uTe.x*smoothstep(.025,.06,uM.y));
        col*=mix(.42,1.,smoothstep(0.,.055,-mD)); col=mix(vec3(.13,.012,.014),col,smoothstep(.02,.06,uM.y));
        diffuseColor.rgb=mix(diffuseColor.rgb*mix(.84,1.,smoothstep(0.,.026,mD)),col,mIn); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.38,mIn);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{float k=(1.-mIn)*exp(-max(mD,0.)*46.)*.75*(1.-smoothstep(.55,.92,abs(vRest.x-uMc.x)/uM.x)); normal=normalize(normal-uRot*vec3(mG,0.)*k);}')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.sheenColor*=1.-mIn; material.specularColor*=1.-mIn*.6;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance*=1.-mIn;'); };
  const add = (g, m, sh = true) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = sh; o.frustumCulled = false; hero.add(o); return o; };
  const bodyGeo = lathe(96, 88), body = add(bodyGeo, bodyMat), rest = bodyGeo.attributes.rest.array;
  const limb = skin({ color: '#e4835c' }), deep = skin({ color: '#cf6a45' }), ball = new T.SphereGeometry(1, 32, 24);
  const arm = {}; for (const k of ['R', 'L']) { arm[k] = { m: add(tube(30, 18), limb), th: add(ball, limb) }; arm[k].th.scale.set(.078, .118, .072); }
  const feet = [-1, 1].map(s => { const f = add(ball, deep); f.scale.set(.31, .19, .40); f.userData.s = s; return f; });
  const hairMat = new T.MeshPhysicalMaterial({ color: '#fffaf4', roughness: .95, sheen: .4, sheenColor: C('#ffffff'), envMapIntensity: .6, emissive: '#ffe2d0', emissiveIntensity: .05 });
  const hair = [[0, .13, 0, .30, 1], [-.29, .02, .04, .215, .8], [.30, .03, .02, .225, .8], [.03, .03, .24, .205, .8], [-.02, .02, -.24, .21, .8], [-.13, .335, .02, .165, 1.5], [.15, .30, .03, .135, 1.4]].map(([x, y, z, r, g]) => { const m = add(ball, hairMat); m.scale.set(r, r * .94, r); m.userData = { x, y, z, g }; return m; });
  const eyeGeo = new T.SphereGeometry(1, 40, 30); { const p = eyeGeo.attributes.position, c = []; const d = C('#170a09'), e = C('#7a3420'); for (let i = 0; i < p.count; i++) { const k = ease((-p.getY(i) - .05) / .9) * .85, q = d.clone().lerp(e, k); c.push(q.r, q.g, q.b); } eyeGeo.setAttribute('color', new T.Float32BufferAttribute(c, 3)); }
  const eyeMat = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .16, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.5 }), glint = new T.MeshBasicMaterial({ color: C('#fff').multiplyScalar(1.15) }), dark = new T.MeshPhysicalMaterial({ color: '#2a0f0b', roughness: .45 }), browMat = skin({ color: '#a83a1d' });
  const eyes = [-1, 1].map(s => { const g = new T.Group(), b = new T.Mesh(eyeGeo, eyeMat), h1 = new T.Mesh(ball, glint), h2 = new T.Mesh(ball, glint); b.scale.set(.150, .218, .075); b.receiveShadow = true; h1.scale.set(.050, .060, .012); h1.position.set(-.045, .088, .067); h2.scale.set(.023, .026, .010); h2.position.set(.050, -.085, .066); g.add(b, h1, h2); hero.add(g);
    const lid = add(tube(20, 8), dark, false), br = add(tube(16, 8), browMat, false); return { s, g, lid, br, h: new T.Group() }; });

  /* the name, in balloon letters */
  const word = 'CLAUDEY', letters = []; { const size = .58, sc = size / font.data.resolution, adv = ch => (font.data.glyphs[ch].ha) * sc, gap = .05, tot = [...word].reduce((s, c) => s + adv(c) + gap, -gap); let x = -tot / 2;
    const m = new T.MeshPhysicalMaterial({ color: '#2b66f6', roughness: .34, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 2.6, emissive: '#2450ff', emissiveIntensity: .05 });
    [...word].forEach((ch, i) => { const g = new TextGeometry(ch, { font, size, depth: .07, curveSegments: 10, bevelEnabled: true, bevelThickness: .088, bevelSize: .066, bevelOffset: -.034, bevelSegments: 9 }); g.computeBoundingBox(); const bb = g.boundingBox, cx = (bb.min.x + bb.max.x) / 2; g.translate(-cx, 0, -.06);
      const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; const px = x + adv(ch) / 2, X = px / (tot / 2); o.userData = { px, X, t: NAME + i * .072, sp: track([[0, 0], [NAME + i * .072, 1]], 2.9, .36), hop: track([[0, 0], [LAND + .02 + abs(X) * .07, .30], [LAND + .10 + abs(X) * .07, 0]], 3.2, .3), tilt: (i % 2 ? -1 : 1) * .055 }; o.visible = false; scene.add(o); letters.push(o); x += adv(ch) + gap; }); }

  /* bits that fly: cloud crumbs, confetti, sparkles */
  const crumbs = []; for (const [t0, n, sp, y0] of [[POP + .02, 20, 1, .1], [LAND, 12, .75, .05]]) for (let i = 0; i < n; i++) { const a = (i + rnd() * .7) / n * 2 * PI, m = new T.Mesh(ball, white); m.userData = { t0, p: V(cos(a) * .95, y0, sin(a) * .8 + .1), v: V(cos(a) * (1.3 + rnd() * 1.3), 2.0 + rnd() * 1.9, sin(a) * 1.0 + .4).multiplyScalar(sp), r: .07 + rnd() * .10, l: .65 + rnd() * .4 }; scene.add(m); crumbs.push(m); }
  const NC = 150, conf = new T.InstancedMesh(new T.BoxGeometry(1, 1, .08), new T.MeshStandardMaterial({ roughness: .5, side: T.DoubleSide }), NC), CP = ['#ff6b4a', '#ffd23f', '#ffffff', '#2f6bff', '#ff8fb3', '#35c9a5'].map(C), cd = []; conf.frustumCulled = false; scene.add(conf);
  for (let i = 0; i < NC; i++) { const s = i % 2 ? 1 : -1, a = rnd(); cd.push({ t0: JUMP + .05 + rnd() * .06, p: V(s * (1.5 + rnd() * .5), .1, -.3 - rnd() * .5), v: V(s * (rnd() * 6.2 - 3.2), 4.6 + rnd() * 6.6, (rnd() - .5) * 3.4), w: V(rnd() * 9 - 4.5, rnd() * 9 - 4.5, rnd() * 6 - 3), s: .06 + rnd() * .055, q: .55 + rnd() * .5, ph: rnd() * 6.3 }); conf.setColorAt(i, CP[rnd() * CP.length | 0]); }
  const starMat = () => new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { k: { value: 0 }, c: { value: C('#fff3c4') } }, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform float k;uniform vec3 c;void main(){vec2 a=abs(u);float s=max(0.,1.-pow(pow(a.x,.52)+pow(a.y,.52),1.92));float g=exp(-dot(u,u)*7.)*.35;gl_FragColor=vec4((vec3(1.)*smoothstep(0.,.10,s)*1.5+c*g)*k,1.);}' });
  const stars = []; const star = (t0, l, size, pos) => { const m = new T.Mesh(new T.PlaneGeometry(1, 1), starMat()); m.userData = { t0, l, size, pos, r: rnd() * .6 - .3 }; m.renderOrder = 5; scene.add(m); stars.push(m); };
  star(6.66, .62, .62, 'wink'); letters.forEach((o, i) => { const z = .40 + rnd() * .2, a = V(o.userData.px * 1.08 + (rnd() - .5) * .3, .62 + rnd() * .26, 1.9); if (abs(o.userData.X) > .4) star(o.userData.t + .13, .5, z, a); }); for (let i = 0; i < 9; i++) star(5.75 + i * .24, .7, .22 + rnd() * .22, V((i % 2 ? 1 : -1) * (1.7 + rnd() * 1.5), 1.0 + rnd() * 1.9, -.4 + rnd()));

  /* hair lags behind the head: a spring driven by the head's acceleration */
  const headAt = t => { S.sq = squash(t); S.roll = roll(t); S.lean = lean(t); const p = bend(V(0, H, 0)); p.y += rise(t) + hop(t); return p; };
  const lag = [new Float32Array(N + 1), new Float32Array(N + 1), new Float32Array(N + 1)]; { let p0 = headAt(0), p1 = p0.clone(), o = V(), d = V(); for (let n = 0; n <= N; n++) { const p2 = headAt(n * DT), a = p2.clone().sub(p1).sub(p1.clone().sub(p0)).multiplyScalar(1 / DT / DT); a.clampLength(0, 60); d.addScaledVector(a, -DT * .55).addScaledVector(o, -DT * 420).addScaledVector(d, -DT * 13); o.addScaledVector(d, DT); lag[0][n] = clamp(o.x, -.16, .16); lag[1][n] = clamp(o.y, -.13, .20); lag[2][n] = clamp(o.z, -.14, .14); p0 = p1; p1 = p2; } }
  const lagS = lag.map(sampler), wave = (d, t) => { let y = 0; for (const [t0, a] of [[.24, .05], [1.02, -.07], [POP, .13], [LAND, -.22]]) { const k = t - t0 - d * .055; if (k > 0) y += a * exp(-d * .42) * exp(-k * 4.2) * sin(k * 2 * PI * 2.1); } return y; };

  const _h = V(), _e = V(), _s = V(), Z = V(0, 0, 1), dummy = new T.Object3D();
  function pose(t) {
    const br = sin(t * 2 * PI * .42) * .011; S.sq = squash(t) + br; S.roll = roll(t) + sin(t * 1.7) * .012; S.lean = lean(t);
    const Y = rise(t) + hop(t), W1 = waving(t); hero.position.set(0, Y - .06, 0); hero.rotation.set(0, yaw(t) + sin(t * 1.1) * .02, 0);
    const P = bodyGeo.attributes.position; for (let i = 0; i < P.count; i++) { _p.set(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]); bend(_p); P.setXYZ(i, _p.x, _p.y, _p.z); } P.needsUpdate = true; bodyGeo.computeVertexNormals();
    const fy = faceY(t), M = mouth.map(f => f(t)); U.uM.value.set(max(M[1], .03), max(M[0], 0), M[2], M[3]); U.uTe.value.set(clamp(M[4]), M[5]); U.uMc.value.set(0, 1.03 + fy, .605, 1.075 + fy);
    // eyes, lids, brows
    const hp = happy(t), wk = wink(t), bk = blink(t), bw = brow(t);
    for (const e of eyes) { const x = e.s * .372, y = 1.335 + fy, shut = max(hp, e.s > 0 ? wk : 0), open = clamp(min(bk, 1 - shut * 1.15)) * (1 + max(0, bw) * .75); place(e.g, x, y, -.012); e.g.visible = open > .16; e.g.scale.set(lerp(1.10, 1, clamp(open)), open, 1); e.g.position.y -= (1 - clamp(open)) * .045;
      e.lid.visible = !e.g.visible; if (e.lid.visible) { place(e.h, x, y - .045, .012); e.h.updateMatrix(); const c = max(shut, 0) * .135, w = lerp(.150, .165, shut); sweep(e.lid.geometry, (s, o) => { const X = s * 2 - 1; o.set(X * w, c * (1 - X * X) - .02 * (1 - shut) * (1 - X * X), -X * X * .018).applyMatrix4(e.h.matrix); }, s => .030 * sqrt(max(.02, 1 - (2 * s - 1) ** 6)), Z); }
      place(e.h, x * 1.02, min(1.70 + fy * .6 + bw, 1.86), .012); e.h.updateMatrix(); const ang = -e.s * (.10 + bw * 1.0); sweep(e.br.geometry, (s, o) => { const X = s * 2 - 1; o.set(X * .098, .030 * (1 - X * X) + X * ang * .098, -X * X * .010).applyMatrix4(e.h.matrix); }, s => .0265 * sqrt(max(.02, 1 - (2 * s - 1) ** 6)), Z); }
    // arms
    for (const k of ['R', 'L']) { const s = k === 'R' ? 1 : -1, [E, Hn] = arms[k], w = k === 'R' ? W1 : 0, q = sin((t - 1.5) * 2 * PI * 2.55); _s.set(s * .80, 1.0, .10); bend(_s); _e.set(s * (E[0](t) + q * w * .05), E[1](t), E[2](t)); bend(_e); _h.set(s * (Hn[0](t) + q * w * .25), Hn[1](t) - abs(q) * w * .05, Hn[2](t)); bend(_h);
      const path = (u, o) => { const a = (1 - u) ** 2, b = 2 * u * (1 - u), c = u * u; o.set(_s.x * a + _e.x * b + _h.x * c, _s.y * a + _e.y * b + _h.y * c, _s.z * a + _e.z * b + _h.z * c); };
      sweep(arm[k].m.geometry, path, u => { const a = lerp(.165, .122, ease(u / .6)); if (u < .62) return a; const m = .83, hr = .192; return u < m ? lerp(.122, hr, ease((u - .62) / (m - .62))) : hr * sqrt(max(0, 1 - ((u - m) / (1 - m)) ** 2.4)); }, Z, .80);
      path(.83, _p); path(1, _q); _t.subVectors(_q, _p).normalize(); _u.set(-s * .6, .8, .2).addScaledVector(_t, -(_t.x * -s * .6 + _t.y * .8 + _t.z * .2)).normalize(); const th = arm[k].th; th.position.copy(_p).addScaledVector(_u, .165).addScaledVector(_t, .02); _w.copy(_u).multiplyScalar(.8).addScaledVector(_t, .6).normalize(); th.quaternion.setFromUnitVectors(_n.set(0, 1, 0), _w); }
    // feet and hair
    const up = clamp((Y) / .3); for (const f of feet) { _p.set(f.userData.s * .40, .05, .20); bend(_p); f.position.copy(_p); f.position.y -= up * .07; f.rotation.set(up * .5, 0, f.userData.s * up * .12); }
    dummy.scale.setScalar(1); dummy.position.copy(_o.set(0, H - .03, 0)); bend(dummy.position); dummy.rotation.set(S.lean, 0, -S.roll); dummy.updateMatrix(); for (const h of hair) { const d = h.userData; h.position.set(d.x, d.y, d.z).applyMatrix4(dummy.matrix); h.position.x += lagS[0](t - .01) * d.g; h.position.y += lagS[1](t - .01) * d.g; h.position.z += lagS[2](t - .01) * d.g; }
    // cloud
    for (const m of puffs) { const d = m.userData; m.position.y = d.y + wave(d.d, t) + sin(t * 1.15 + d.ph) * .018; const g = 1 + sin(t * .9 + d.ph) * .012; m.scale.set(d.r * g, d.r * d.sy * g, d.r * g); }
    far.forEach((g, i) => { g.position.x = g.userData.x + (t - 3) * (.10 + i % 3 * .05) * g.userData.s; });
    for (const m of crumbs) { const d = m.userData, k = t - d.t0, u = k / d.l; m.visible = u > 0 && u < 1; if (!m.visible) continue; const e = (1 - exp(-k * 2.6)) / 2.6; m.position.copy(d.p).addScaledVector(d.v, e); m.position.y -= 2.3 * k * k * .8; m.scale.setScalar(d.r * min(1, k / .05) * (1 - ease((u - .35) / .65))); }
    // letters
    for (const o of letters) { const d = o.userData, s = d.sp(t); o.visible = t > d.t; if (!o.visible) continue; const j = d.hop(t); o.position.set(d.px * 1.02, -.05 + (s - 1) * .62 + (1 - d.X * d.X) * .055 + j * .8 + wave(1.7, t) * .8 + sin(t * 1.3 + d.px * 2) * .008, 1.52 - d.X * d.X * .20); const sq = 1 + (s - 1) * .55; o.scale.set(max(.02, lerp(s, 1, .2) / sqrt(max(.3, sq))), max(.02, s * sq), max(.02, s)); o.rotation.set(-.05 + (1 - s) * .5, d.X * .10, d.tilt - d.X * .055 + (1 - s) * d.tilt * 5); }
    // confetti and sparkles
    for (let i = 0; i < NC; i++) { const d = cd[i], k = t - d.t0; if (k <= 0) { dummy.scale.setScalar(0); dummy.position.set(0, -50, 0); } else { const g = 1.75, e = (1 - exp(-k * g)) / g; dummy.position.copy(d.p).addScaledVector(d.v, e); dummy.position.y -= 3.6 / g * (k - e); dummy.position.x += sin(k * 3 + d.ph) * .10 * min(1, k); dummy.rotation.set(d.w.x * k + d.ph, d.w.y * k, d.w.z * k); const s = d.s * min(1, k / .06); dummy.scale.set(s, s * d.q * 1.7, s); } dummy.updateMatrix(); conf.setMatrixAt(i, dummy.matrix); } conf.instanceMatrix.needsUpdate = true;
    // camera
    const D = cam.d(t) * max(1, 1.5 / (W / HH)); camera.position.set(cam.x(t) + sin(t * .5) * .05, cam.y(t) + .42, D); camera.lookAt(_p.set(cam.x(t) * .3, cam.y(t), 0)); camera.updateMatrixWorld();
    hero.updateMatrixWorld(true); for (const m of stars) { const d = m.userData, u = (t - d.t0) / d.l; m.visible = u > 0 && u < 1; if (!m.visible) continue; if (d.pos === 'wink') m.position.set(.80, 1.66 + fy, .86).applyMatrix4(hero.matrixWorld); else m.position.copy(d.pos); const k = sin(PI * pow(u, .7)); m.scale.setScalar(d.size * (.35 + .65 * k)); m.material.uniforms.k.value = k; m.quaternion.copy(camera.quaternion); m.rotateZ(d.r + u * .9); }
    U.uEye.value.copy(camera.position).applyMatrix4(_m.copy(hero.matrixWorld).invert()); U.uRot.value.setFromMatrix4(_m.multiplyMatrices(camera.matrixWorldInverse, hero.matrixWorld));
    sky.material.uniforms.t.value = t; sky.material.uniforms.ray.value = ease((t - NAME) / .35) * (1 - .45 * ease((t - v(1.95)) / .5)) + .5 * ease((t - JUMP) / .25) * (1 - ease((t - LAND) / .9)); _p.set(0, 1.2 + Y * .5, 0).project(camera); sky.material.uniforms.o.value.set(_p.x, _p.y);
  }

  /* captions, word by word */
  const cap = document.createElement('canvas'); cap.width = W; cap.height = HH; const g = cap.getContext('2d'), capTex = new T.CanvasTexture(cap); capTex.colorSpace = T.NoColorSpace; capTex.minFilter = T.LinearFilter; capTex.generateMipmaps = false;
  const LINES = [{ out: v(.66), w: [['Hi!', v(.08)]] }, { out: v(2.14), w: [['My', v(.76)], ['name', v(1.0)], ['is…', v(1.2)]] }, { out: 99, w: [['I', v(2.27)], ['was', v(2.44)], ['made', v(2.66)], ['by', v(2.92)], ['Claude', v(3.12)], ['AI!', v(3.54)]] }];
  function captions(t) {
    g.clearRect(0, 0, W, HH); const px = min(HH * .090, W * .078); g.font = `700 ${px}px Fredoka`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
    for (const L of LINES) { if (t < L.w[0][1] || t > L.out + .14) continue; const sp = px * .27, ws = L.w.map(([w]) => g.measureText(w).width), tot = ws.reduce((a, b) => a + b + sp, -sp); let x = W / 2 - tot / 2; const off = 1 - ease((t - L.out) / .14);
      L.w.forEach(([w, t0], i) => { const k = t - t0, cx = x + ws[i] / 2; x += ws[i] + sp; if (k < 0) return; const s = 1 - exp(-k * 13) * cos(k * 24) * .55, last = i === L.w.length - 1, nx = last ? t0 + .55 : L.w[i + 1][1]; g.save(); g.globalAlpha = min(1, k / .05) * off; g.translate(cx, HH * .957 + (1 - off) * px * .3); g.scale(s, s); g.lineWidth = px * .27; g.strokeStyle = '#173a9e'; g.strokeText(w, 0, px * .035); g.lineWidth = px * .20; g.strokeStyle = '#2457e6'; g.strokeText(w, 0, 0); g.fillStyle = t < nx || (L.out > 90 && i > 3) ? '#ffd640' : '#ffffff'; g.fillText(w, 0, 0); g.restore(); }); }
    capTex.needsUpdate = true;
  }

  /* render: average many jittered passes for soft shadows, sky light, depth of field, motion blur and clean edges */
  const mk = (w, h, type, o = {}) => new T.WebGLRenderTarget(w, h, { type, format: T.RGBAFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, ...o });
  const rt = mk(W, HH, T.HalfFloatType, { depthBuffer: true }), acc = mk(W, HH, T.FloatType), bw = W >> 2, bh = HH >> 2, b1 = mk(bw, bh, T.HalfFloatType), b2 = mk(bw, bh, T.HalfFloatType);
  const vs = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fsq = (fs, un, o = {}) => new FullScreenQuad(new T.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: Object.fromEntries(Object.entries(un).map(([k, x]) => [k, { value: x }])), depthTest: false, depthWrite: false, ...o }));
  const addQ = fsq('varying vec2 u;uniform sampler2D a;uniform float k;void main(){gl_FragColor=vec4(min(texture2D(a,u).rgb,vec3(6.))*k,1.);}', { a: rt.texture, k: 1 }, { blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor });
  const brQ = fsq('varying vec2 u;uniform sampler2D a;void main(){vec3 c=texture2D(a,u).rgb;float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(.92,1.5,l),1.);}', { a: acc.texture }), blQ = fsq('varying vec2 u;uniform sampler2D a;uniform vec2 d;void main(){vec3 s=vec3(0.);float w=0.;for(int i=-14;i<=14;i++){float k=exp(-float(i*i)/70.);s+=texture2D(a,u+d*float(i)).rgb*k;w+=k;}gl_FragColor=vec4(s/w,1.);}', { a: null, d: new T.Vector2() });
  const out = fsq(`varying vec2 u;uniform sampler2D a,b,c;uniform float fade,seed;
    vec3 neutral(vec3 x){float s=.8-.04,d=.15;float m=min(x.r,min(x.g,x.b));float o=m<.08?m-6.25*m*m:.04;x-=o;float p=max(x.r,max(x.g,x.b));if(p<s)return x;float D=1.-s;float n=1.-D*D/(p+D-s);x*=n/p;float g=1.-1./(d*(p-n)+1.);return mix(x,vec3(n),g);}
    void main(){vec3 x=texture2D(a,u).rgb+texture2D(b,u).rgb*.38;vec2 q=u-.5;x*=1.-dot(q,q)*.24;x=neutral(x);x=mix(12.92*x,1.055*pow(max(x,1e-5),vec3(1./2.4))-.055,step(.0031308,x));float l=dot(x,vec3(.3,.59,.11));x=mix(vec3(l),x,1.07);x=mix(x,x*x*(3.-2.*x),.16);
    vec4 t=texture2D(c,u);x=mix(x,t.rgb,t.a);x*=fade;x+=(fract(sin(dot(gl_FragCoord.xy+seed,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;gl_FragColor=vec4(x,1.);}`, { a: acc.texture, b: b1.texture, c: capTex, fade: 1, seed: 0 });
  const R2 = (i, k) => (.5 + i * [.7548776662, .5698402910, .8191725134, .6710436067, .5497004779, .8566748838, .7338918566][k]) % 1;
  const sunDir = V(-.78, 1.0, .60).normalize(), sx = V(), sy = V(); sx.crossVectors(sunDir, V(0, 1, 0)).normalize(); sy.crossVectors(sx, sunDir);
  function render(t, spp = 16, shutter = .5 / 30) {
    const old = R.getRenderTarget(); R.setRenderTarget(acc); R.setClearColor(0, 0); R.clear();
    for (let i = 0; i < spp; i++) {
      pose(clamp(t + ((i + .5) / spp - .5) * shutter, 0, DUR)); const pr = i * 5 % spp;
      const a = 2 * PI * R2(i, 0), q = sqrt(R2(i, 1)) * .085; sun.position.copy(aim).addScaledVector(_p.copy(sunDir).addScaledVector(sx, cos(a) * q).addScaledVector(sy, sin(a) * q).normalize(), 13);
      const h = lerp(.06, .99, (pr + .5) / spp), ph = 2 * PI * (i * .61803 % 1), hr = sqrt(1 - h * h); dome.position.copy(aim).addScaledVector(_p.set(cos(ph) * hr, h, sin(ph) * hr), 13); dome.color.set('#ffe9d6').lerp(C('#c3e0ff'), ease(h * 1.5));
      const la = 2 * PI * R2(i, 2), lr = sqrt(R2(i, 3)) * .038, D = camera.position.z - .6; _q.setFromMatrixColumn(camera.matrixWorld, 2).multiplyScalar(-D).add(camera.position); camera.position.addScaledVector(_a.setFromMatrixColumn(camera.matrixWorld, 0), cos(la) * lr).addScaledVector(_b.setFromMatrixColumn(camera.matrixWorld, 1), sin(la) * lr); camera.lookAt(_q);
      camera.setViewOffset(W, HH, R2(i, 4) - .5, R2(i, 5) - .5, W, HH); R.setRenderTarget(rt); R.clear(); R.render(scene, camera); addQ.material.uniforms.k.value = 1 / spp; R.setRenderTarget(acc); addQ.render(R);
    }
    camera.clearViewOffset(); captions(t); R.setRenderTarget(b1); brQ.render(R);
    for (const s of [1, 2.4]) { blQ.material.uniforms.a.value = b1.texture; blQ.material.uniforms.d.value.set(s / bw, 0); R.setRenderTarget(b2); blQ.render(R); blQ.material.uniforms.a.value = b2.texture; blQ.material.uniforms.d.value.set(0, s / bh); R.setRenderTarget(b1); blQ.render(R); }
    out.material.uniforms.fade.value = 1; out.material.uniforms.seed.value = (t * 977) % 100; R.setRenderTarget(null); out.render(R); R.setRenderTarget(old);
  }
  return { render, renderer: R };
}
