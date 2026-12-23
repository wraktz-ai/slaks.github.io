// A drawable motorcycle: frame, steering, sprung fork, turning wheels, lamps and paint, with the rider on top.
// Offers the same calls as CarView, so a session can use either. The mesh has to be in memory first: see loadCar.
import * as THREE from '../vendor/three.module.min.js';
import { body as bodyOf, AO } from './carmesh.js';
import { CarView } from './carview.js';
import { Mesher } from './world.js';
import { FINISHES } from './livery.js';
import { Rider } from './rider.js';
import { damp, hex2rgb, lerp, rad } from './util.js';

const X = new THREE.Vector3(1, 0, 0), blank = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
// ---------- materials ----------
const VS = 'attribute vec4 aN; attribute vec4 aC; attribute vec4 aM; varying float vAo; varying vec4 vC; varying vec2 vM; flat varying vec2 vK;', FS = `varying float vAo; varying vec4 vC; varying vec2 vM; flat varying vec2 vK; uniform vec4 uLamp; uniform vec3 uHead; uniform vec3 uZ[4]; vec3 lin3(vec3 c) { return c * (c * (c * .305306011 + .682171111) + .012522878); }\n`;
const GLOW = 'float lk = vK.x * 255.; if (lk > .5) { vec3 lc = diffuseColor.rgb; totalEmissiveRadiance += lk < 1.5 ? uHead * lc * uLamp.x : lk < 2.5 ? lc * vec3(1.25, .55, .5) * uLamp.y : lc * uLamp.z; }';
// Solid parts, paint and screen of one motorcycle. The paint takes three colours; writing on it is ink on whatever colour is underneath.
function bikeSkins(d, cheap) {
  const u = { uLamp: { value: new THREE.Vector4(0.1, 0.12, 0.1, 0) }, uHead: { value: new THREE.Color('#fff4dc') }, uZ: { value: [0, 1, 2, 3].map(() => new THREE.Color()) }, uAtlas: { value: d.map ?? null } }, tx = !!d.map, Std = THREE.MeshStandardMaterial;
  const patch = (m, key, color, more = (s) => s, ao = true) => {
    m.side = THREE.DoubleSide; m.customProgramCacheKey = () => 'bike' + key + tx; m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VS}${tx ? 'attribute vec2 aT; varying vec2 vT;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvAo = aN.w * .78 + .22; vC = aC; vM = aM.xy; vK = aM.zw;${tx ? ' vT = aT;' : ''}`);
      s.fragmentShader = more(s.fragmentShader.replace('#include <common>', `#include <common>\n${FS}${tx ? 'varying vec2 vT; uniform sampler2D uAtlas;' : ''}`).replace('#include <color_fragment>', color).replace('#include <aomap_fragment>', ao ? AO : ''));
    }; return m;
  };
  const solid = patch(new Std(), 'solid', `vec3 k0 = lin3(vC.rgb); if (vK.y > .0137) k0 = uZ[3] * mix(.55, 1., vC.a);\n${tx ? 'if (vT.x + vT.y > .001) { vec4 t = texture2D(uAtlas, vT); if (t.a < .5) discard; k0 *= t.rgb; }' : ''} diffuseColor.rgb = k0;`,
    (f) => f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vM.y;').replace('#include <emissivemap_fragment>', GLOW));
  const paint = patch(new (cheap ? Std : THREE.MeshPhysicalMaterial)(cheap ? {} : { clearcoatRoughness: 0.03 }), 'paint' + cheap, `float zz = vK.y * 255.; vec3 k0 = zz < 1.5 ? uZ[0] : zz < 2.5 ? uZ[1] : uZ[2]; ${tx ? 'if (vT.x + vT.y > .001) { vec4 t = texture2D(uAtlas, vT); k0 = mix(mix(k0, uZ[2], t.b), vec3(t.g), t.r); }' : ''} diffuseColor.rgb = k0;`);
  const glass = patch(new Std({ transparent: true, depthWrite: false, roughness: 0.03, metalness: 0 }), 'glass', 'diffuseColor = vec4(lin3(vC.rgb), vC.a);', (f) => f.replace('#include <opaque_fragment>', 'gl_FragColor = vec4(totalDiffuse * diffuseColor.a + totalSpecular + totalEmissiveRadiance, clamp(diffuseColor.a + max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b)) * .5, 0., 1.));'), false);
  glass.blending = THREE.CustomBlending; glass.blendSrc = THREE.OneFactor; glass.blendDst = THREE.OneMinusSrcAlphaFactor; glass.blendSrcAlpha = THREE.OneFactor; glass.blendDstAlpha = THREE.OneMinusSrcAlphaFactor; return { u, solid, paint, glass };
}

// ---------- the stand the bike rests on in the garage ----------
function stand(d) {
  const m = new Mesher(), r = d.rR, z = d.zR, w = d.wR / 2 + 0.075, red = hex2rgb('#b3121d').map((v) => (v / 255) ** 2.2), dark = [0.012, 0.012, 0.013], steel = [0.28, 0.3, 0.32], tube = (x0, y0, z0, x1, y1, z1, t) => { const n = 6, L = Math.hypot(x1 - x0, y1 - y0, z1 - z0); for (let i = 0; i < n; i++) { const k = (i + 0.5) / n; m.box(lerp(x0, x1, k), lerp(y0, y1, k) - t / 2, lerp(z0, z1, k), Math.max(t, Math.abs(x1 - x0) / n + t * 0.4), t + Math.abs(y1 - y0) / n * 0.7, Math.max(t, Math.abs(z1 - z0) / n + t * 0.4), 0, red, true); } return L; };
  for (const s of [1, -1]) { tube(s * w, 0.05, z + 0.24, s * w, 0.05, z - r - 0.12, 0.032); tube(s * w, 0.05, z - 0.02, s * w, r - 0.05, z, 0.03); m.box(s * w, 0, z + 0.25, 0.05, 0.1, 0.1, 0, dark, true); m.box(s * (w - 0.03), r - 0.075, z, 0.05, 0.03, 0.05, 0, steel, true); }
  tube(-w, 0.05, z - r - 0.12, w, 0.05, z - r - 0.12, 0.032); return m;
}

export const viewOf = (def, setup, opt) => new (def.bike ? BikeView : CarView)(def, setup, opt);
// ---------- the motorcycle ----------
export class BikeView {
  constructor(def, setup, opt = {}) {
    this.def = def; this.bike = true; this.opt = { small: false, tex: 1, driver: true, shadow: true, cheap: false, ...opt }; const d = this.d = bodyOf('b_' + def.id, this.opt.small); if (!d) throw new Error('motorcycle not loaded: ' + def.id); d.refs++;
    const G = () => new THREE.Group(), S = this.skins = bikeSkins(d, this.opt.cheap), a = rad(d.rake), O = this.o = this.opt; this.mats = { solid: S.solid, paint: S.paint, glass: S.glass };
    // ground point > lean > wheelie > sprung frame > steering > fork legs > front wheel
    this.group = G(); this.lean = G(); this.pop = G(); this.body = G(); this.fork = G(); this.legs = G(); this.front = G(); this.rear = G(); this.group.add(this.lean); this.lean.add(this.pop); this.pop.add(this.body); this.body.add(this.fork, this.rear); this.fork.add(this.legs); this.legs.add(this.front);
    this.axis = new THREE.Vector3(0, Math.cos(a), -Math.sin(a)); this.foot = new THREE.Vector3(0, 0, d.zF + d.trail); this.fork.position.copy(this.foot); this.front.position.set(0, d.rF, d.zF).sub(this.foot); this.rear.position.set(0, d.rR, d.zR);
    const put = (k, to, dx = 0, dy = 0, dz = 0) => { const g = d.geo[k]; if (!g) return; const gl = k.startsWith('glass'), m = new THREE.Mesh(g, gl ? S.glass : g.groups.length > 1 ? [S.solid, S.paint] : g.groups[0]?.materialIndex ? [S.solid, S.paint] : S.solid); m.scale.setScalar(d.s); m.position.set(-dx, -dy, -dz); m.userData.shared = true; m.name = k; if (gl) m.renderOrder = 2; else if (O.shadow) { let c = m; if (g.userData.shade) { c = new THREE.Mesh(g.userData.shade, blank); c.scale.copy(m.scale); c.position.copy(m.position); c.userData.shared = true; to.add(c); } c.castShadow = true; } m.receiveShadow = !!O.selfShadow; to.add(m); };
    const F = this.foot; put('frame', this.body); put('glass', this.body); put('bars', this.fork, F.x, F.y, F.z); put('glassB', this.fork, F.x, F.y, F.z); put('leg', this.legs, F.x, F.y, F.z); put('fw', this.front, 0, d.rF, d.zF); put('rw', this.rear, 0, d.rR, d.zR);
    if (O.driver) { this.rider = new Rider(this); this.group.add(this.rider.group); } else { const m = stand(d); this.prop = new THREE.Mesh(m.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.3 })); this.prop.castShadow = true; this.group.add(this.prop); }
    this.st = { dive: 0, rise: 0, bar: 0 }; this.tip = (d.wF + d.wR) / 4; this.setLights(false, false); this.apply(setup);
  }
  apply(setup) {
    const s = this.setup = setup, f = FINISHES[s.livery.finish] ?? FINISHES.gloss, cheap = this.opt.cheap, m = this.mats.paint, u = this.skins.u; for (let i = 0; i < 3; i++) u.uZ.value[i].set(s.livery.colors[i] ?? '#888888'); u.uZ.value[3].set(s.rim.color);
    m.roughness = cheap && f.coat > 0.5 ? 0.16 + f.metal * 0.1 : f.rough; m.metalness = cheap ? f.metal * 0.7 : f.metal; if (!cheap) { m.clearcoat = f.coat; m.sheen = f.sheen ? 1 : 0; if (f.sheen) { m.sheenColor.set('#7fb4ff'); m.sheenRoughness = 0.35; } } m.needsUpdate = this.finish !== s.livery.finish; this.finish = s.livery.finish; this.rider?.dress(s); this.pose(0);
  }
  // Half the track: a motorcycle leaves one line.
  get half() { return this.def.out; } get noseY() { return 1.02; }
  // st: { steer, wF, wR (wheel angles), pitch, heave, car }. What makes it a motorcycle comes from car: lean, up (wheelie +, stoppie -), dive, rise.
  pose(dt, st = {}) {
    const { d } = this, c = st.car, P = this.st, up = c?.up ?? 0, k = Math.cos(up), s = Math.sin(up), flip = c?.flip ?? 0, lf = st.lift ? (st.lift[0] + st.lift[1]) / 2 : 0, lr = st.lift ? (st.lift[2] + st.lift[3]) / 2 : 0; this.tilt = (this.stop ?? 0) * 0.07; const lean = (c?.lean ?? 0) + this.tilt; // at a stop it rests on the rider's left foot
    // a round tyre rolls over its edge, so the bike tips about the middle of the tyre and not about the ground
    const w = this.tip; this.lean.position.y = w + (st.heave ?? 0) * 0.35; this.lean.rotation.z = -lean;
    // wheelies turn about the rear wheel, stoppies about the front one
    const z = up >= 0 ? d.zR : d.zF, r = up >= 0 ? d.rR : d.rF; this.pop.rotation.x = -up; this.pop.position.set(0, r - r * k - z * s - w, z - z * k + r * s);
    // a flip in the air turns about the middle of bike and rider
    if (flip) { const y = 0.62, kf = Math.cos(flip), sf = Math.sin(flip); this.pop.rotation.x = -flip; this.pop.position.set(0, y - y * kf - w, y * sf); }
    // springs: the wheels stay where they are, the frame moves between them
    P.dive = damp(P.dive, c?.dive ?? 0.008, 18, dt || 1); P.rise = damp(P.rise, c?.rise ?? 0.008, 18, dt || 1); const df = P.dive, dr = P.rise, WB = d.zF - d.zR, a = (dr - df) / WB; this.body.rotation.x = -a; this.body.position.set(0, -(df + dr) / 2, 0); this.rear.position.y = d.rR + dr + lr; const sl = (df + lf) / Math.cos(rad(d.rake)); this.legs.position.copy(this.axis).multiplyScalar(sl);
    P.bar = st.steer ?? 0; this.fork.quaternion.setFromAxisAngle(this.axis, P.bar); this.front.rotation.x = st.wF ?? 0; this.rear.rotation.x = st.wR ?? 0; this.rider?.pose(dt, c, this);
  }
  setLights(on, brake, lamp) { const u = this.skins.u; if (lamp) u.uHead.value.set(lamp); u.uLamp.value.set(on ? 4.2 : 0.14, brake ? 2.6 : on ? 1 : 0.1, on ? 0.7 : 0.12, 0); }
  dispose() { this.dead = true; this.group.removeFromParent(); this.rider?.dispose(); if (this.prop) { this.prop.geometry.dispose(); this.prop.material.dispose(); } if (--this.d.refs <= 0) for (const g of Object.values(this.d.geo)) { g.dispose(); g.userData.shade?.dispose(); } for (const m of Object.values(this.mats)) m.dispose(); }
}
