// A drawable car: the real body, its livery, bolt-on parts, wheels and lights, put together from the player's setup.
// The meshes must be in memory first: call `loadCar` and wait for it before making one.
import * as THREE from '../vendor/three.module.min.js';
import { Soup } from './carbody.js';
import { body as bodyOf, loadCar, load, peek, outline, skins, rimSkin, rimModel, SCALE, WHEEL_SCALE } from './carmesh.js';
import { buildTyre, tyreMaps, buildDisc, discMap, buildCaliper, addWing, addAero, addPlate, addCore, addDriver, KITS } from './carparts.js';
import { Painter, FINISHES, defaultLivery } from './livery.js';
import { lerp, rad } from './util.js';

export { loadCar };
export const stockSetup = (def) => ({
  id: def.id, parts: {}, swap: null,
  kit: { front: 'stock', sides: 'stock', rear: 'stock', hood: 'stock', wide: 'stock', wing: def.wing ?? 'none', roof: 'paint' },
  rim: { style: 'stock', color: def.rimColor ?? '#c4c7cc' }, caliper: def.caliper ?? '#c8102e',
  stance: { height: 0, camber: 1, offset: 0 }, tint: 0.55, lamp: '#fff4dc', smoke: '#ffffff', glow: null,
  livery: { ...defaultLivery(def.color), ...(def.livery ?? {}) },
});
const PARTS = ['paint', 'detail', 'inner', 'glass', 'lens'], blank = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

export class CarView {
  constructor(def, setup, opt = {}) {
    this.def = def; this.opt = { small: false, tex: 1, driver: true, shadow: true, cheap: false, ...opt }; this.d = bodyOf(def.id, this.opt.small); if (!this.d) throw new Error('car not loaded: ' + def.id); this.d.refs++;
    this.group = new THREE.Group(); this.body = new THREE.Group(); this.group.add(this.body); this.m = new THREE.Matrix4(); this.steer = 0; this.see = !!this.d.geo.inner;
    const S = this.skins = skins(this.d, def, this.opt.cheap), Paint = this.opt.cheap ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial, tm = tyreMaps();
    this.mats = {
      skin: S.skin, detail: S.detail, inner: S.inner, glass: S.glass, lens: S.lens, depth: S.depth, paint: new Paint({ vertexColors: true }), plate: new THREE.MeshStandardMaterial({ roughness: 0.45 }),
      trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.05 }), chrome: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.95 }),
      rim: rimSkin(), tyre: new THREE.MeshStandardMaterial({ map: tm.map, normalMap: this.opt.small ? null : tm.normalMap, roughness: 0.86, metalness: 0 }), hub: new THREE.MeshStandardMaterial({ map: discMap(), roughness: 0.36, metalness: 0.85 }), cal: new THREE.MeshStandardMaterial({ roughness: 0.34, metalness: 0.15 }), ...(this.opt.small ? { core: new THREE.MeshBasicMaterial({ color: '#020203' }) } : null),
    };
    this.painter = new Painter(def, this.opt.tex); for (const k of ['skin', 'paint', 'plate']) this.mats[k].map = this.painter.texture;
    // the body itself never changes, only its paint
    for (const k of PARTS) { const g = this.d.geo[k]; if (!g || (k === 'inner' && !this.see)) continue; const m = new THREE.Mesh(g, this.mats[k === 'paint' ? 'skin' : k]); m.name = k === 'paint' ? 'skin' : k; m.scale.setScalar(SCALE); m.userData.shared = true; if (this.opt.shadow && (k === 'paint' || k === 'detail' || k === 'glass')) { let c = m; if (g.userData.shade) { c = new THREE.Mesh(g.userData.shade, blank); c.scale.setScalar(SCALE); c.userData.shared = true; c.name = 'shade'; this.body.add(c); } c.castShadow = true; c.customDepthMaterial = S.depth; } if (k === 'glass') m.renderOrder = 2; if (k === 'lens') m.renderOrder = 3; m.receiveShadow = !!this.opt.selfShadow && k === 'paint'; this.body.add(m); }
    this.bolts = new THREE.Group(); this.body.add(this.bolts); this.zA = [def.WB / 2, -def.WB / 2]; this.setLights(false, false); this.apply(setup);
  }

  // Rebuilds only what changed between two setups.
  apply(setup, fast = false) {
    const s = this.setup = setup, wide = KITS.wide[s.kit.wide]?.w ?? 0, kitKey = JSON.stringify(s.kit), rimKey = s.rim.style + wide;
    if (kitKey !== this.kitKey) { this.kitKey = kitKey; this.buildBolts(s, wide); }
    if (rimKey !== this.rimKey) this.buildWheels(s, rimKey);
    const f = FINISHES[s.livery.finish] ?? FINISHES.gloss, cheap = this.opt.cheap; for (const k of ['skin', 'paint']) { const m = this.mats[k]; m.roughness = cheap && f.coat > 0.5 ? 0.16 + f.metal * 0.1 : f.rough; m.metalness = cheap ? f.metal * 0.7 : f.metal; if (!cheap) { m.clearcoat = f.coat; m.clearcoatRoughness = 0.03; m.sheen = f.sheen ? 1 : 0; if (f.sheen) { m.sheenColor.set('#7fb4ff'); m.sheenRoughness = 0.35; } } m.needsUpdate = this.finish !== s.livery.finish; } this.finish = s.livery.finish;
    // cars without a cabin get glass too dark to see through
    const g = this.mats.glass; if (this.see || this.def.open) { g.color.set('#0a0d0f'); g.opacity = lerp(0.3, 0.95, s.tint); } else { g.color.set('#1b2228').lerp(new THREE.Color('#030405'), s.tint); g.opacity = 1; } this.mats.rim.color.set(s.rim.color); this.mats.cal.color.set(s.caliper);
    this.painter.paint(s.livery, { hood: s.kit.hood, roof: s.kit.roof }, fast); this.pose(0);
  }

  buildBolts(s, wide) {
    const { def, opt, d } = this, u = this.skins.u; for (const c of [...this.bolts.children]) { this.bolts.remove(c); c.geometry.dispose(); }
    const pr = this.pr = outline(d, def, wide), S = { paint: new Soup(), trim: new Soup(), chrome: new Soup(), plate: new Soup(), ...(opt.split || opt.small ? { core: new Soup() } : null), ...(opt.split ? { man: new Soup() } : null) }; u.uFl.value.set(def.WB / 2, -def.WB / 2, pr.amp[0], pr.amp[1]); u.uAr.value.set(pr.arch[0], pr.arch[1], pr.cy, Math.min(...def.out) - 0.12); u.uWing.value = s.kit.wing === 'stock' || !def.stockWing ? 1 : 0;
    addAero(S, def, pr, { ...s.kit, wide }); const Q = { paint: new Soup(), trim: new Soup(), chrome: new Soup() }; addWing(Q, def, pr, s.kit.wing, wide); addPlate(S, def, pr); addCore(S, def, pr, this.see, opt.small); if (opt.driver && (def.open || (this.see && !opt.small))) addDriver(S, def, opt);
    for (const [set, wing] of [[S, 0], [Q, 1]]) for (const [k, soup] of Object.entries(set)) { if (soup.empty) continue; const m = new THREE.Mesh(soup.geometry(), this.mats[k] ?? this.mats.trim); m.name = k; m.userData.wing = wing; m.castShadow = !!opt.shadow && k !== 'plate' && !(k === 'core' && opt.small); this.bolts.add(m); }
  }

  // Some wheels have their spokes deep inside. How far out the brakes may reach behind those, in widths of the tyre.
  static deep = { ae86: 0.03, diablo: 0.044, huracan: 0.055, s30: 0.06, rx7: 0.155, sarthe: 0.16, mx5: 0.165, sl300: 0.11 };
  buildWheels(s, key) {
    const { def, opt } = this, id = rimModel(def.id, s.rim.style) ?? def.id, w = peek('w_' + id); if (!w) { load('w_' + id).then(() => { if (this.setup && !this.dead) { this.apply(this.setup, true); } }, () => {}); if (this.rims) return; }
    this.rimKey = w ? key : null; for (const k of ['rims', 'tyres', 'hubs', 'cals']) if (this[k]) { this.group.remove(this[k]); if (k !== 'rims') this[k].geometry.dispose(); this[k].dispose(); this[k] = null; }
    // thin tyres get a little more rubber than the models give them
    const t = def.tyre, r = t.rR, k = w ? Math.min(1, 0.85 / w.rim) : 1, Rr = r * (w ? w.rim * k : 0.76), W = this.ww = (t.wF + t.wR) / 2; this.rk = k; this.rimW = w; const back = -Math.max(0, 0.043 - (w ? CarView.deep[id] ?? 1 : 1) * Math.min(t.wF, t.wR));
    const inst = (geo, mat, cast) => { const m = new THREE.InstancedMesh(geo, mat, 4); m.castShadow = !!opt.shadow && !!cast; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); return m; };
    if (w) this.rims = inst(w.geo[opt.small ? 1 : 0], this.mats.rim); this.tyres = inst(buildTyre(r, Rr, W, opt.small ? 26 : 48), this.mats.tyre, true); this.hubs = inst(buildDisc(Rr * 0.76).translate(back, 0, 0), this.mats.hub); this.cals = inst(buildCaliper(Rr * 0.76).translate(back, 0, 0), this.mats.cal);
  }

  // Half the track width at each axle, out to the tread.
  // Height of the camera on the bonnet: clear of the metal under it and ahead of it.
  get noseY() { const { pr, def } = this, a = pr.zF - def.WB / 2; let y = 0; for (const s of [a + 0.05, a - 0.15, a - 0.35, a - 0.55]) for (const t of [0, 0.3]) y = Math.max(y, pr.topAt(Math.max(s, 0.1), t)); return Math.max(1.02, y + 0.2 - (this.setup?.stance?.height ?? 0) - (def.drop ?? 0)); }
  get half() { const o = this.def.out, p = this.pr.amp, s = this.setup.stance.offset; return [o[0] + p[0] * 0.9 + s, o[1] + p[1] * 0.9 + s]; }
  // Places wheels and body. st: {steer, wF, wR (wheel angles), roll, pitch, heave, lift[4]}
  pose(dt, st = {}) {
    const { def, setup: s, pr } = this, t = def.tyre, steer = st.steer ?? this.steer, cam = rad(s.stance.camber), low = s.stance.height;
    this.body.position.y = (st.heave ?? 0) - low - (def.drop ?? 0); this.body.rotation.set(st.pitch ?? 0, 0, st.roll ?? 0); if (!this.tyres) return;
    const e = this._e ??= new THREE.Euler(), q = this._q ??= new THREE.Quaternion(), q2 = this._q2 ??= new THREE.Quaternion(), p = this._p ??= new THREE.Vector3(), sc = this._s ??= new THREE.Vector3(), X = this._x ??= new THREE.Vector3(1, 0, 0), w = this.rimW;
    for (let i = 0; i < 4; i++) {
      const rear = i > 1, side = i % 2 ? -1 : 1, ax = rear ? 1 : 0, W = rear ? t.wR : t.wF, r = rear ? t.rR : t.rF, kr = r / t.rR;
      const h = this.bent?.[i]; p.set(side * (def.out[ax] + pr.amp[ax] * 0.9 - W / 2 - 0.008 + s.stance.offset), r + (st.lift?.[i] ?? 0), this.zA[ax]); if (h) { p.x += h.d[0]; p.z += h.d[2]; p.y += (st.lift ? h.d[1] : 0) - h.flat; } // bent: where a crash has pushed the wheels, see crash.js
      e.set(0, (rear ? 0 : steer) + (h?.toe ?? 0) + (side < 0 ? Math.PI : 0), cam * (rear ? 0.8 : 1) + (h?.cam ?? 0), 'YXZ'); q.setFromEuler(e);
      sc.set(1, kr, kr); this.m.compose(p, q, sc); this.cals.setMatrixAt(i, this.m); const a = rear ? st.wR ?? 0 : st.wF ?? 0; q2.setFromAxisAngle(X, side * a); q.multiply(q2); this.m.compose(p, q, sc); this.hubs.setMatrixAt(i, this.m); if (h?.off) sc.setScalar(0); else sc.set(W / this.ww, kr, kr); this.m.compose(p, q, sc); this.tyres.setMatrixAt(i, this.m);
      if (this.rims) { const g = r * WHEEL_SCALE * this.rk; if (h?.off) sc.setScalar(0); else sc.set(W / w.wid * WHEEL_SCALE, g, g); this.m.compose(p, q, sc); this.rims.setMatrixAt(i, this.m); }
    }
    for (const k of ['rims', 'tyres', 'hubs', 'cals']) if (this[k]) this[k].instanceMatrix.needsUpdate = true;
  }

  // One wheel as a thing of its own, for when it comes off. Its axle runs along x.
  wheel(i) {
    if (!this.tyres) return null; const t = this.def.tyre, rear = i > 1, W = rear ? t.wR : t.wF, r = rear ? t.rR : t.rF, kr = r / t.rR, g = new THREE.Group(), put = (geo, mat, x, y) => { const m = new THREE.Mesh(geo, mat); m.scale.set(x, y, y); m.castShadow = !!this.opt.shadow; m.userData.shared = true; if (i % 2) m.rotation.y = Math.PI; g.add(m); }; put(this.tyres.geometry, this.mats.tyre, W / this.ww, kr); if (this.rims) put(this.rims.geometry, this.mats.rim, W / this.rimW.wid * WHEEL_SCALE, r * WHEEL_SCALE * this.rk); return g;
  }

  // Head, tail, amber and reverse lamps, brightest first.
  setLights(on, brake, lamp, rev) { const u = this.skins.u; if (lamp) u.uHead.value.set(lamp); u.uLamp.value.set(on ? 4.2 : 0.12, brake ? 2.3 : on ? 0.95 : 0.1, on ? 0.8 : 0.12, rev ? 2.4 : 0.05); }
  dispose() {
    this.dead = true; this.group.removeFromParent(); this.group.traverse((o) => { o.userData.free?.(); if (o.isMesh && !o.userData.shared && o !== this.rims) o.geometry?.dispose(); }); for (const k of ['rims', 'tyres', 'hubs', 'cals']) this[k]?.dispose();
    if (--this.d.refs <= 0) for (const g of Object.values(this.d.geo)) { g.dispose(); g.userData.shade?.dispose(); } for (const m of Object.values(this.mats)) m.dispose(); this.painter.dispose();
  }
}
