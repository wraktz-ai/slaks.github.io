// The driver's cabin. (first sketch)
import * as THREE from '../vendor/three.module.min.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
export class Cockpit {
  constructor(app, s) { this.s = s; const d = s.me.def, x = d.sit?.[0] ?? 0.36; this.eye = V(x, d.H - 0.2, -0.25); this.nose = V(0, 1.2, d.WB / 2 + 0.2); this.R = { p: V(), x: V(), y: V(), z: V(), r: 0.175 }; this.tablet = null; }
  rim() { const g = this.s.me.view.group, q = g.quaternion, R = this.R; R.p.set(this.eye.x, this.eye.y - 0.3, this.eye.z + 0.45).applyMatrix4(g.matrix); R.x.set(-1, 0, 0).applyQuaternion(q); R.y.set(0, 0.92, 0.39).applyQuaternion(q); R.z.crossVectors(R.x, R.y); return R; }
  see() {}
  update() {}
  dispose() {}
}
