// The seat of a motorcycle in a headset: where the rider's eyes are, and a small display on the bars. Offers the same calls as the cabin of a car.
// The rider's own arms, on the grips, are part of the figure that rides the bike anyway, so here only the helmet is taken away.
import * as THREE from '../vendor/three.module.min.js';
import { store } from './store.js';
import { clamp, damp } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), W = 512, H = 288, F = (n, w = 900) => `italic ${w} ${n}px 'Barlow Condensed',sans-serif`;

export class Saddle {
  constructor(app, s) {
    const e = s.me, def = e.def, view = this.view = e.view, R = def.ride; this.bike = true; this.app = app; this.s = s; this.free = []; this.on = false; this.tablet = null; this.key = ''; this.t = 0; this.k = app.opt.unit === 'mph' ? 0.6214 : 1; this.eye = V(0, R.seat[0] + 0.62, R.seat[1] + 0.1); this.loc = null; this.nose = V(0, 1.06, view.d.zF + 0.32); this.p = V();
    // the display turns with the bars and looks at the rider
    const g = this.g = new THREE.Group(), keep = (x) => (this.free.push(x), x), [up, on] = { sport: [0.1, 0.13], scooter: [0.175, 0.13] }[R.kind] ?? [0.085, 0.1], at = V(0, R.grip[1] + up, R.grip[2] + on); view.fork.add(g); g.visible = false; g.position.copy(at).sub(view.foot); g.rotation.x = Math.atan2(this.eye.y - at.y, at.z - this.eye.z);
    const w = 0.128, h = w * H / W, dark = keep(new THREE.MeshStandardMaterial({ color: '#0b0b0d', roughness: 0.45, metalness: 0.2 })), box = (a, b, c, x, y, z) => { const m = new THREE.Mesh(keep(new THREE.BoxGeometry(a, b, c)), dark); m.position.set(x, y, z); g.add(m); return m; }; box(w + 0.012, h + 0.012, 0.012, 0, 0, 0.007); box(0.03, 0.03, 0.03, 0, -0.01, 0.024); const arm = box(0.016, 0.1, 0.016, 0, -0.055, 0.03); arm.rotation.x = 0.35;
    const c = this.c = document.createElement('canvas'); c.width = W; c.height = H; const t = this.tex = keep(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), keep(new THREE.MeshBasicMaterial({ map: t, toneMapped: false, fog: false }))); m.rotation.y = Math.PI; m.position.z = 0; g.add(m); this.draw();
  }
  see(on) { const r = this.view.rider; this.on = on; this.g.visible = on; if (r) { r.head = on ? 0 : 1; r.group.visible = !on || store.opt.vrh !== 2; } if (!on) this.loc = null; }
  rim() { return null; }
  glance() {}
  // Where the rider's eyes are in the world. Quick little nods are smoothed away, they make people ill.
  sight(out, dt) {
    const v = this.view, r = v.rider, G = v.group, p = this.p; G.updateWorldMatrix(true, true); if (r?.d) G.worldToLocal(r.group.localToWorld(p.copy(r.eye))); else p.copy(this.eye); if (!this.loc || !dt) this.loc = p.clone(); else for (const k of ['x', 'y', 'z']) this.loc[k] = damp(this.loc[k], p[k], 11, dt); return G.localToWorld(out.copy(this.loc));
  }
  update(dt) { this.t -= dt; if (this.t > 0) return; this.t = 0.07; const c = this.s.me.car, key = [Math.round(Math.abs(c.kmh) * this.k), c.gear, c.reverse, Math.round(c.rpm / c.d.red * 24), c.limiter, Math.round(Math.abs(c.lean) * 57.3 / 2), Math.round((c.nos ?? 0) * 30), Math.round(c.up * 28)].join(); if (key !== this.key) { this.key = key; this.draw(); } }
  draw() {
    const g = this.c.getContext('2d'), c = this.s.me.car, u = clamp(c.rpm / c.d.red, 0, 1), n = 24, up = Math.round(c.up * 57.3), lean = Math.round(Math.abs(c.lean) * 57.3), text = (t, x, y, f, col, al = 'center') => { g.font = f; g.fillStyle = col; g.textAlign = al; g.fillText(t, x, y); }; g.fillStyle = '#07080b'; g.fillRect(0, 0, W, H); g.textBaseline = 'alphabetic';
    for (let i = 0; i < n; i++) { const on = (i + 0.5) / n < u, x = 22 + i * 19.6, hot = i > n - 5; g.fillStyle = on ? (hot || c.limiter ? '#ff2b3f' : i > n - 9 ? '#ffd400' : '#f4f4ef') : 'rgba(255,255,255,.13)'; g.beginPath(); g.moveTo(x + 7, 20); g.lineTo(x + 21, 20); g.lineTo(x + 14, 56); g.lineTo(x, 56); g.fill(); }
    text(c.reverse ? 'R' : String(c.gear + 1), 84, 196, F(132), '#ffd400'); text(String(Math.round(Math.abs(c.kmh) * this.k)), 292, 200, F(156), '#ffffff'); text(this.k < 1 ? 'mph' : 'km/h', 488, 196, F(38, 700), '#9aa0aa', 'right');
    if (Math.abs(up) > 7) text(`${up > 0 ? 'WHEELIE' : 'STOPPIE'} ${Math.abs(up)}°`, 24, 262, F(42, 800), '#ff4d5e', 'left'); else text(`LEAN ${lean}°`, 24, 262, F(42, 800), lean > 38 ? '#ff4d5e' : '#c9ced8', 'left'); if (c.d.nitro) { g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(300, 240, 188, 16); g.fillStyle = '#35c6ff'; g.fillRect(300, 240, 188 * clamp(c.nos ?? 0, 0, 1), 16); } this.tex.needsUpdate = true;
  }
  dispose() { this.see(false); if (this.view.rider) this.view.rider.group.visible = true; this.g.removeFromParent(); for (const x of this.free) x.dispose(); }
}
