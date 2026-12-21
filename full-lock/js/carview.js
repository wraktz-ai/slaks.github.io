// A drawable car: body, glass, lights, wheels and livery assembled from its definition and the player's setup.
import * as THREE from '../vendor/three.module.min.js';
import { buildBody, Soup } from './carbody.js';
import { buildWheel, buildCaliper, addWing, addAero, addDetails, KITS } from './carparts.js';
import { Painter, FINISHES, defaultLivery } from './livery.js';
import { clamp, lerp, rad } from './util.js';

const glowPatch = (m) => { m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor;'); }; return m; };

export const stockSetup = (def) => ({
  id: def.id, parts: {}, swap: null,
  kit: { front: 'stock', sides: 'stock', rear: 'stock', hood: 'stock', wide: 'stock', wing: def.wing ?? 'none', roof: 'paint' },
  rim: { style: def.rim ?? 'te', color: def.rimColor ?? '#c4c7cc' }, caliper: def.caliper ?? '#c8102e',
  stance: { height: 0, camber: 1.5, offset: 0 }, tint: 0.55, lamp: '#fff4dc', smoke: '#ffffff', glow: null, popup: 0,
  livery: { ...defaultLivery(def.color), ...(def.livery ?? {}) },
});

export class CarView {
  constructor(def, setup, opt = {}) {
    this.def = def; this.opt = { q: 1, tex: 1, driver: true, shadow: true, ...opt };
    this.group = new THREE.Group(); this.body = new THREE.Group(); this.group.add(this.body);
    this.m = new THREE.Matrix4(); this.spin = [0, 0]; this.steer = 0; this.lift = [0, 0, 0, 0];
    this.mats = {
      paint: new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoatRoughness: 0.05 }),
      shell: new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoatRoughness: 0.05, alphaTest: 0.5, side: THREE.DoubleSide }),
      glass: new THREE.MeshStandardMaterial({ color: '#07090b', transparent: true, roughness: 0.05, metalness: 0.1, depthWrite: false, envMapIntensity: 0.7 }),
      trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05 }),
      chrome: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.95 }),
      head: glowPatch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.2, emissive: '#ffffff' })),
      tail: glowPatch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, metalness: 0.1, emissive: '#ffffff' })),
      amber: glowPatch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.1, emissive: '#ffffff' })),
      rim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.55 }),
      tyre: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }),
      hub: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.8 }),
      cal: new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.2 }),
    };
    this.setLights(false, false);
    this.apply(setup);
  }

  // Rebuilds only what changed between two setups.
  apply(setup, fast = false) {
    const s = this.setup = setup, def = this.def, wide = KITS.wide[s.kit.wide]?.w ?? 0;
    const kitKey = JSON.stringify([s.kit, s.popup, s.parts?.weight >= 3]), rimKey = JSON.stringify([s.rim.style, wide]);
    if (kitKey !== this.kitKey) { this.kitKey = kitKey; this.buildShell(s, wide); }
    if (rimKey !== this.rimKey) { this.rimKey = rimKey; this.buildWheels(s, wide); }
    const f = FINISHES[s.livery.finish] ?? FINISHES.gloss;
    for (const k of ['paint', 'shell']) { const m = this.mats[k]; m.roughness = f.rough; m.metalness = f.metal; m.clearcoat = f.coat; m.sheen = f.sheen ? 1 : 0; if (f.sheen) { m.sheenColor.set('#7fb4ff'); m.sheenRoughness = 0.35; } m.needsUpdate = this.finish !== s.livery.finish; }
    this.finish = s.livery.finish;
    this.mats.glass.opacity = lerp(0.45, 0.96, s.tint); this.mats.rim.color.set(s.rim.color); this.mats.cal.color.set(s.caliper);
    this.painter.paint(s.livery, { hood: s.kit.hood, roof: s.kit.roof }, fast);
    this.pose(0);
  }

  buildShell(s, wide) {
    const { def, opt } = this;
    for (const c of [...this.body.children]) { this.body.remove(c); c.geometry?.dispose(); }
    const kit = { ...s.kit, wide, popups: s.popup };
    const b = buildBody(def, kit, opt.q); this.pr = b.pr; this.zA = b.zA;
    addAero(b.soups, def, b.pr, { ...s.kit, wide });
    addWing(b.soups, def, b.pr, s.kit.wing, wide);
    addDetails(b.soups, def, b.pr, { driver: opt.driver, cage: s.parts?.weight >= 3, suit: opt.suit, helmet: opt.helmet });
    def.extra?.(b.soups, b.pr, s);
    for (const [k, soup] of Object.entries(b.soups)) {
      if (soup.empty) continue;
      const mesh = new THREE.Mesh(soup.geometry(), this.mats[k]); mesh.name = k;
      if (opt.shadow && (k === 'paint' || k === 'shell' || k === 'trim')) mesh.castShadow = true;
      if (k === 'paint' || k === 'shell') mesh.receiveShadow = !!opt.selfShadow;
      if (k === 'glass') mesh.renderOrder = 2;
      this.body.add(mesh);
    }
    if (!this.painter) { this.painter = new Painter(def, b.pr, opt.tex); for (const k of ['paint', 'shell']) this.mats[k].map = this.painter.texture; } else this.painter.pr = b.pr;
  }

  buildWheels(s, wide) {
    const { def, opt } = this, t = def.tyre;
    for (const k of ['rims', 'tyres', 'hubs', 'cals']) if (this[k]) { this.group.remove(this[k]); this[k].geometry.dispose(); this[k].dispose(); }
    const w = (t.wF + t.wR) / 2, g = buildWheel(s.rim.style, t.r, t.rim, w);
    this.ww = w;
    const inst = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, 4); m.castShadow = opt.shadow; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); return m; };
    this.rims = inst(g.rim, this.mats.rim); this.tyres = inst(g.tyre, this.mats.tyre); this.hubs = inst(g.hub, this.mats.hub); this.cals = inst(buildCaliper(t.rim), this.mats.cal);
    this.rims.castShadow = this.hubs.castShadow = this.cals.castShadow = false;
    this.half = [def.FO, def.FO + def.WB].map((sx, i) => { const y = t.r; return this.pr.f.hw(sx) + this.pr.flareAt(sx, y + 0.3) * 0.7 + (def.track?.[i] ?? 0); });
  }

  // Places wheels and body. state: {steer, wF, wR (wheel angles), roll, pitch, heave, lift[4]}
  pose(dt, st = {}) {
    const { def, setup: s } = this, t = def.tyre, steer = st.steer ?? this.steer, cam = rad(s.stance.camber), low = s.stance.height;
    this.body.position.y = -low + (st.heave ?? 0); this.body.rotation.set(st.pitch ?? 0, 0, st.roll ?? 0);
    const e = this._e ??= new THREE.Euler(), q = this._q ??= new THREE.Quaternion(), q2 = this._q2 ??= new THREE.Quaternion(), p = this._p ??= new THREE.Vector3(), sc = this._s ??= new THREE.Vector3(), X = this._x ??= new THREE.Vector3(1, 0, 0);
    for (let i = 0; i < 4; i++) {
      const rear = i > 1, side = i % 2 ? -1 : 1, ax = rear ? 1 : 0, w = rear ? t.wR : t.wF;
      p.set(side * (this.half[ax] - w / 2 - 0.012 + s.stance.offset), t.r + (st.lift?.[i] ?? 0), this.zA[ax]);
      e.set(0, (rear ? 0 : steer) + (side < 0 ? Math.PI : 0), cam * (rear ? 0.8 : 1), 'YXZ'); q.setFromEuler(e);
      sc.set(w / this.ww, 1, 1); this.m.compose(p, q, sc); this.cals.setMatrixAt(i, this.m);
      const a = rear ? st.wR ?? 0 : st.wF ?? 0; q2.setFromAxisAngle(X, side * a); q.multiply(q2); this.m.compose(p, q, sc);
      this.rims.setMatrixAt(i, this.m); this.tyres.setMatrixAt(i, this.m); this.hubs.setMatrixAt(i, this.m);
    }
    for (const k of ['rims', 'tyres', 'hubs', 'cals']) this[k].instanceMatrix.needsUpdate = true;
  }

  setLights(on, brake, lamp) {
    this.mats.head.emissiveIntensity = on ? 2.6 : 0.42; if (lamp) this.mats.head.emissive.set(lamp);
    this.mats.tail.emissiveIntensity = brake ? 3.2 : on ? 0.9 : 0.22; this.mats.amber.emissiveIntensity = on ? 0.7 : 0.25;
  }
  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => o.geometry?.dispose()); for (const k of ['rims', 'tyres', 'hubs', 'cals']) this[k]?.dispose();
    for (const m of Object.values(this.mats)) m.dispose(); this.painter.dispose();
  }
}
