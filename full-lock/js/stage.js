// The garage: a photographed workshop with the current car in the middle and an orbiting camera.
import * as THREE from '../vendor/three.module.min.js';
import { loadCar } from './carview.js';
import { viewOf } from './bikeview.js';
import { panelUv, SCALE } from './carmesh.js';
import { groundShadow, underglow } from './fx.js';
import { hitPanel } from './livery.js';
import { workshop, ROOM } from './workshop.js';
import { clamp, damp, TAU } from './util.js';

// az: 0 = looking at the nose. el: height angle. z: zoom. y: aim height. s: aim along the car, + towards the nose.
export const SHOTS = { home: { az: 0.62, el: 0.16, z: 1, y: 0.52 }, side: { az: Math.PI / 2, el: 0.07, z: 0.98, y: 0.6 }, right: { az: -Math.PI / 2, el: 0.07, z: 0.98, y: 0.6 }, front: { az: 0.02, el: 0.12, z: 1.06, y: 0.55, n: 0.5 }, rear: { az: Math.PI - 0.02, el: 0.14, z: 1.06, y: 0.6, n: 0.5 }, top: { az: Math.PI / 2, el: 1.42, z: 1, y: 0.4 }, wheel: { az: 1.05, el: 0.07, z: 2.1, y: 0.42, s: 1.15 }, wing: { az: 2.55, el: 0.36, z: 1.7, y: 0.95, s: -1.5 }, hood: { az: 0.35, el: 0.62, z: 1.55, y: 0.6, s: 0.9 }, kit: { az: 0.8, el: 0.05, z: 1.15, y: 0.42 }, wide: { az: 2.35, el: 0.18, z: 1.25, y: 0.5 }, lights: { az: 0.3, el: 0.08, z: 1.6, y: 0.55, s: 0.8 }, rider: { az: 0.78, el: 0.14, z: 1.12, y: 0.86 } };
// A motorcycle is short and tall, so the camera aims closer to its middle.
const BIKE = { wheel: { az: 1.05, el: 0.07, z: 1.7, y: 0.42, s: 0.6 }, lights: { az: 0.3, el: 0.08, z: 1.35, y: 0.72, s: 0.4 } };

export class Stage {
  constructor(app) {
    this.app = app; const sc = this.scene = new THREE.Scene(); sc.background = new THREE.Color('#24262a'); this.cam = new THREE.PerspectiveCamera(30, 1, 0.1, 80); this.az = 1.4; this.el = 0.3; this.z = 0.8; this.y = 0.5; this.s = 0; this.n = 0; this.want = { ...SHOTS.home, s: 0 }; this.in = { l: 0, t: 0, r: 0, b: 0 }; this.inN = { ...this.in }; this.idle = 0; this.spin = true; this.t = 0; this.ray = new THREE.Raycaster(); this.exposure = 0.88; this.view = null;
    const [r, g, b] = ROOM.amb, key = this.key = new THREE.DirectionalLight(new THREE.Color(1, 0.985, 0.95), 1.25); key.position.set(3.2, 9, 3.4); sc.add(key, new THREE.HemisphereLight(new THREE.Color(r, g, b), new THREE.Color(...ROOM.gnd.map((v) => v * Math.PI)), 0.72)); if (app.q.world.shadows) { key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: 3, far: 16 }); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.03; key.shadow.radius = 7; }
  }
  // Fetches the workshop. Without it the car simply stands in the dark.
  async load() {
    const { app, scene: sc } = this; try { const w = await workshop(app.r, app.q); sc.environment = w.env; sc.background = null; sc.add(w.group); } catch (e) { console.warn('workshop', e); sc.background = new THREE.Color('#a9a59b'); sc.add(new THREE.AmbientLight('#fff', 2)); } app.dirty = true;
  }

  // Swaps the car on the floor. The one already there stays until the new one has been fetched.
  async show(def, setup) {
    if (this.view?.def === def && !this.redo) { this.next = null; this.apply(setup); return; } const N = this.next = { def, setup }, slow = setTimeout(() => this.busy?.(true), 180);
    try { await loadCar(def.id, setup); } catch { if (this.next === N) { this.next = null; this.fail?.(def); } return; } finally { clearTimeout(slow); if (!this.next || this.next === N) this.busy?.(false); } if (this.next !== N) return; this.next = null; this.redo = false; setup = N.setup;
    if (this.view) { this.view.dispose(); this.scene.remove(this.view.group); } const { q } = this.app; this.view = viewOf(def, setup, { tex: q.stageTex, cheap: q.cheap, driver: !!def.bike && !!this.manned }); this.view.group.add(this.shade = groundShadow(this.app.r, this.view, q.world.shadows ? 0.86 : 0.92)); this.settle(); this.scene.add(this.view.group); this.gk = null; this.glow(setup); this.pop = 1; if (def.bike && BIKE[this.shot]) this.focus(this.shot); this.lights = -1; this.app.dirty = true;
  }
  // Puts the rider on the motorcycle, or takes them off.
  man(on) { if (!!this.manned === on) return; this.manned = on; const n = this.next ?? (this.view && { def: this.view.def, setup: this.view.setup }); if (n?.def.bike) { this.redo = true; void this.show(n.def, n.setup); } }
  apply(setup, fast) { if (this.next) { this.next.setup = setup; return; } if (!this.view) return; this.view.apply(setup, fast); if (!fast) this.glow(setup); }
  // On its own spot, straight. In a headset the car is turned and moved instead of the camera.
  settle() { const v = this.view; if (!v) return; const d = v.def; v.group.quaternion.identity(); v.group.position.set(0, 0, -(d.WB / 2 + d.FO - d.L / 2)); if (this.shade) this.shade.visible = true; }
  glow(s) { const k = s.glow ?? ''; if (this.gk === k + this.view.def.id) return; this.gk = k + this.view.def.id; if (this.gl) { this.gl.removeFromParent(); this.gl.geometry.dispose(); this.gl.material.map?.dispose(); this.gl.material.dispose(); this.gl = null; } if (s.glow) { this.gl = underglow(this.view.def, s.glow); this.view.group.add(this.gl); } }
  focus(n, snap) { const s = (this.view?.bike && BIKE[n]) || (SHOTS[n] ?? SHOTS.home); let az = s.az; while (az - this.az > Math.PI) az -= TAU; while (az - this.az < -Math.PI) az += TAU; this.want = { s: 0, ...s, az }; this.spin = n === 'home'; this.idle = 0; this.shot = n; if (snap) Object.assign(this, { az, el: s.el, z: s.z, y: s.y, s: s.s ?? 0 }); }
  inset(i) { this.inN = { l: 0, t: 0, r: 0, b: 0, ...i }; if (!this.placed) { this.in = { ...this.inN }; this.placed = 1; } }
  drag(dx, dy) { this.want.az -= dx * 0.0085; this.want.el = clamp(this.want.el + dy * 0.006, -0.02, 1.45); this.spin = false; this.idle = 0; }
  zoom(k) { this.want.z = clamp(this.want.z * k, 0.75, 3.4); this.spin = false; }
  frame(dt, W, H) {
    const w = this.want, k = 7; this.t += dt; if (this.spin) w.az += dt * 0.16; this.az = damp(this.az, w.az, k, dt); this.el = damp(this.el, w.el, k, dt); this.z = damp(this.z, w.z, k, dt); this.y = damp(this.y, w.y, k, dt); this.s = damp(this.s, w.s ?? 0, k, dt); this.n = damp(this.n, w.n ?? 0, k, dt); for (const e of ['l', 't', 'r', 'b']) this.in[e] = damp(this.in[e], this.inN[e], 9, dt);
    const c = this.cam, I = this.in, fw = Math.max(120, W - I.l - I.r), fh = Math.max(110, H - I.t - I.b); c.fov = W < H ? 40 : 30; c.aspect = W / H; const tan = Math.tan(c.fov * Math.PI / 360), sa = Math.abs(Math.sin(this.az)), ca = Math.abs(Math.cos(this.az)), wide = this.view ? this.view.def.L * sa * 0.98 + this.view.def.W * ca + 0.35 : 4.6, tall = Math.max(this.view?.bike ? (this.manned ? 1.7 : 1.35) : 1.75, (this.view?.def.H ?? 0) + 0.24) + Math.sin(clamp(this.el, 0, 1.5)) * 2.2, d = Math.max(wide * H / (2 * tan * fw * 0.93), tall * H / (2 * tan * fh * 0.9)) / this.z + this.n * ca * (this.view?.def.L ?? 4.5);
    const y = this.y, ce = Math.cos(this.el); c.position.set(Math.sin(this.az) * ce * d, Math.max(0.16, y + Math.sin(this.el) * d), Math.cos(this.az) * ce * d + this.s); c.lookAt(0, y, this.s); const sx = I.l + fw / 2 - W / 2, sy = I.t + fh / 2 - H / 2; c.setViewOffset(W, H, -sx, -sy, W, H); c.updateMatrixWorld();
    const v = this.view; if (v) { this.pop = damp(this.pop ?? 0, 0, 6, dt); v.pose(dt, { steer: Math.sin(this.az) * (this.shot === 'wheel' ? 0.25 : 0) + (this.shot === 'home' ? 0.32 : 0), heave: this.pop * 0.06, wF: 0, wR: 0 }); const L = this.shot === 'lights' ? 1 : 0; if (L !== this.lights) { this.lights = L; v.setLights(!!L, !!L, v.setup.lamp); } if (this.gl) this.gl.material.opacity = 0.85; }
  }
  // What part of the car is under a screen point? In a headset `aim` holds the ray of the hand that points.
  pick(x, y, W, H) {
    const v = this.view; if (!v || v.bike) return null; if (this.aim) this.ray.set(this.aim.o, this.aim.d); else this.ray.setFromCamera(new THREE.Vector2(x / W * 2 - 1, 1 - y / H * 2), this.cam); const hits = this.ray.intersectObjects([...v.body.children.filter((o) => o.name === 'skin'), ...v.bolts.children.filter((o) => o.name === 'paint')], false), g = v.d.geo.paint;
    for (const h of hits) { if (h.object.name === 'skin') { const m = g.attributes.aM, wing = m.getW(h.face.a) > 0.5; if (wing && v.skins.u.uWing.value < 0.5) continue; const n = h.normal ?? h.face.normal, p = h.object.worldToLocal(h.point.clone()).multiplyScalar(SCALE); if (n.clone().transformDirection(h.object.matrixWorld).dot(this.ray.ray.direction) > 0.05) continue; return { panel: hitPanel(panelUv(p, n, wing, v.d, v.def), v.def) }; } if (!h.uv || !h.face || h.face.normal.clone().transformDirection(h.object.matrixWorld).dot(this.ray.ray.direction) > 0) continue; return { panel: hitPanel(h.uv, v.def) }; } return null;
  }
}
