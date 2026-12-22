// Hands inside a headset: controllers and tracked hands, what their buttons do, the pointer, and the gloves one sees.
import * as THREE from '../vendor/three.module.min.js';
import { Soup, mat, rgb } from './carbody.js';
import { clamp, damp, lerp, smooth } from './util.js';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), JOINTS = ['wrist', 'middle-finger-metacarpal', 'middle-finger-phalanx-proximal', 'index-finger-phalanx-proximal', 'pinky-finger-phalanx-proximal', 'index-finger-tip', 'thumb-tip', 'middle-finger-tip'];
export const LOCK = 2.2; // how far the wheel turns to each side, in radians

// ---------- gloves ----------
// A fist around a rod that runs along z, thumb towards -z, knuckles towards -y, back of the hand towards +x: a right hand.
function bone(S, a, b, r, col, r2 = r) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(), g = new THREE.CapsuleGeometry(1, 1, 4, 10); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), t = y > 0 ? 1 : 0, q = t ? r2 : r; p.setXYZ(i, p.getX(i) * q, t ? L / 2 + (y - 0.5) * q : -L / 2 + (y + 0.5) * q, p.getZ(i) * q); } g.computeVertexNormals(); S.add(g, col, new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), new THREE.Vector3(1, 1, 1))); }
export function glove(side, { skin = '#1a1a1e', trim = '#c8102e', cuff = '#c8102e' } = {}) {
  const S = new Soup(), k = rgb(skin), t = rgb(trim), c = rgb(cuff), z = (i) => -0.034 + i * 0.0225, len = [1, 1.08, 1.02, 0.86];
  const palm = new THREE.SphereGeometry(1, 16, 12), P = palm.attributes.position; for (let i = 0; i < P.count; i++) { const f = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e); P.setXYZ(i, f(P.getX(i), 0.8) * 0.0165, f(P.getY(i), 0.6) * 0.047, f(P.getZ(i), 0.55) * 0.045); } palm.computeVertexNormals(); S.add(palm, k, mat(0.031, 0.012, 0.001, 0, 0, -0.1)); S.add(palm, t, mat(0.0345, 0.012, 0.001, 0, 0, -0.1, 0.86, 0.72, 0.4));
  for (let i = 0; i < 4; i++) { const l = len[i], q = z(i); bone(S, [0.03, -0.028, q], [0.008, -0.05 * l, q], 0.0104, k); bone(S, [0.008, -0.05 * l, q], [-0.021, -0.036 * l, q], 0.0098, k); bone(S, [-0.021, -0.036 * l, q], [-0.024, -0.012, q + 0.001], 0.0092, k, 0.0082); }
  bone(S, [0.022, 0.026, -0.036], [0.001, 0.008, -0.056], 0.0125, k, 0.0115); bone(S, [0.001, 0.008, -0.056], [-0.019, -0.016, -0.054], 0.0112, k, 0.0098);
  bone(S, [0.034, 0.05, 0.003], [0.037, 0.082, 0.007], 0.0285, k, 0.031); bone(S, [0.037, 0.078, 0.007], [0.038, 0.094, 0.009], 0.0335, c, 0.0345);
  const g = S.geometry(); if (side < 0) { g.scale(-1, 1, 1); const p = g.attributes.position.array, n = g.attributes.normal.array, w = (a, i) => { for (let j = 0; j < 3; j++) { const v = a[i + 3 + j]; a[i + 3 + j] = a[i + 6 + j]; a[i + 6 + j] = v; } }; for (let i = 0; i < p.length; i += 9) { w(p, i); w(n, i); } } return g;
}
// From the cuff to the elbow, one metre long along -y.
export function sleeve({ cuff = '#c8102e' } = {}) { const g = new THREE.CylinderGeometry(0.0345, 0.052, 1, 14, 3, true); g.translate(0, -0.5, 0); const S = new Soup(); S.add(g, rgb(cuff)); return S.geometry(); }

// ---------- one hand's worth of input ----------
class Side {
  constructor(side) { this.side = side; this.src = null; this.on = false; this.o = V(); this.d = V(); this.p = V(); this.q = Q(); this.O = V(); this.D = V(); this.P = V(); this.R = Q(); this.b = []; this.was = []; this.x = this.y = 0; this.pinch = false; this.hand = false; this.grip = false; this.j = {}; }
  down(i) { return this.b[i] > 0.5 && !(this.was[i] > 0.5); }
}

export class Hands {
  constructor(vr) {
    this.vr = vr; this.L = new Side(1); this.R = new Side(-1); this.air = new Side(0); this.all = [this.R, this.L, this.air]; this.main = this.R; this.q = []; this.group = new THREE.Group(); this.flick = 0; this.roll = 0; this.held = null; this.grab = { L: null, R: null }; this.turn = 0;
    const m = this.mat = new THREE.MeshLambertMaterial({ vertexColors: true }), arm = sleeve(); this.look = [1, -1].map((s) => { const g = new THREE.Mesh(glove(-s), m), a = new THREE.Mesh(arm, m); g.frustumCulled = a.frustumCulled = false; g.visible = a.visible = false; this.group.add(g, a); return { g, a, s, k: 0, p: V(), q: Q(), set: false }; });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0022, 1, 6, 1, true).translate(0, 0.5, 0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.55, depthTest: false, depthWrite: false, toneMapped: false, fog: false })); this.dot = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: '#e0102c', transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false })); this.ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.5, 20), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    for (const [o, r] of [[this.beam, 950], [this.dot, 952], [this.ring, 951]]) { o.renderOrder = r; o.frustumCulled = false; o.visible = false; this.group.add(o); }
  }
  // Select events come from every kind of input there is: triggers, pinches, and a look with a pinch.
  listen(ses) {
    const side = (s) => (s.handedness === 'left' ? this.L : s.handedness === 'right' ? this.R : this.air), get = (e, on) => { const S = side(e.inputSource); S.pinch = on; if (on && e.inputSource.targetRayMode === 'transient-pointer') { const p = e.frame.getPose(e.inputSource.targetRaySpace, this.vr.space); if (p) this.pose(p, S.o, S.d); S.look = true; } this.q.push([S, on]); };
    ses.addEventListener('selectstart', (e) => get(e, true)); ses.addEventListener('selectend', (e) => get(e, false)); ses.addEventListener('inputsourceschange', () => { for (const S of this.all) S.src = null; });
  }
  pose(p, o, d, q) { const t = p.transform; o.set(t.position.x, t.position.y, t.position.z); const r = this._r ??= Q(); r.set(t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w); if (d) d.set(0, 0, -1).applyQuaternion(r); if (q) q.copy(r); }
  // Reads where everything is and what is pressed, before the picture is put together.
  read(frame, ses, space) {
    for (const S of this.all) { S.was = S.b; S.b = []; S.x = S.y = 0; S.on = S.grip = false; } for (const src of ses.inputSources) {
      const S = src.handedness === 'left' ? this.L : src.handedness === 'right' ? this.R : this.air, look = src.targetRayMode === 'transient-pointer'; const r = src.targetRaySpace && frame.getPose(src.targetRaySpace, space); if (r) this.pose(r, S.o, S.d); S.look = look; if (look) { S.on = true; continue; } S.on = !!r; S.src = src; S.hand = !!src.hand;
      const g = src.gripSpace && frame.getPose(src.gripSpace, space); S.grip = !!g; if (g) this.pose(g, S.p, null, S.q); if (src.hand && frame.getJointPose) this.joints(S, frame, src.hand, space);
      const G = src.gamepad; if (G && !src.hand) { for (let i = 0; i < 6; i++) S.b[i] = G.buttons[i]?.value || (G.buttons[i]?.pressed ? 1 : 0) || 0; const n = G.axes.length > 3 ? 2 : 0; S.x = G.axes[n] ?? 0; S.y = G.axes[n + 1] ?? 0; } 
    }
  }
  // A tracked hand has no grip of its own: work out where a rod in the fist would be.
  joints(S, frame, hand, space) {
    let n = 0; for (const k of JOINTS) { const j = hand.get(k), p = j && frame.getJointPose(j, space); if (!p) continue; const v = S.j[k] ??= V(); v.set(p.transform.position.x, p.transform.position.y, p.transform.position.z); n++; } if (n < JOINTS.length) { S.grip = false; return; }
    const J = S.j, z = V().subVectors(J['pinky-finger-phalanx-proximal'], J['index-finger-phalanx-proximal']).normalize(), y = V().subVectors(J.wrist, J['middle-finger-phalanx-proximal']); y.addScaledVector(z, -y.dot(z)).normalize(); const x = V().crossVectors(y, z), M = new THREE.Matrix4().makeBasis(x, y, z); S.q.setFromRotationMatrix(M); S.p.copy(J['middle-finger-phalanx-proximal']).addScaledVector(x, S.side * 0.03).addScaledVector(y, 0.03); S.grip = true;
  }
  // From the player's room into the game's world, once the view has its place.
  lift() { const M = this.vr.rig.matrixWorld, q = this.vr.rig.quaternion; for (const S of this.all) { S.O.copy(S.o).applyMatrix4(M); S.D.copy(S.d).applyQuaternion(q); if (S.grip) { S.P.copy(S.p).applyMatrix4(M); S.R.copy(q).multiply(S.q); } } }
  buzz(S, v, ms) { const G = S?.src?.gamepad; try { const a = G?.hapticActuators?.[0]; if (a?.pulse) a.pulse(v, ms); else G?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: v, weakMagnitude: v }); } catch {} }

  // ---------- in the menus ----------
  // `pages`: the boards that can be pointed at, nearest first. Returns nothing; the boards do the rest.
  point(pages, dt, free) {
    const v = this.vr, cur = this.held?.S ?? this.main; for (const S of this.all) if (S !== cur && !this.held && (S.down(0) || S.down(4) || (S.pinch && this.q.some(([s, on]) => s === S && on)))) { this.main = S; break; }
    let S = this.held?.S ?? this.main; if (!S.on && !this.held) { const o = this.all.find((s) => s.on && !s.look); if (o) S = this.main = o; }
    const find = () => { let far = null; for (const b of pages) { if (!b.group.visible) continue; const p = b.hit(S.O, S.D); if (!p) continue; if (p.in && b.solid(p)) return { b, p }; if (b.full) far ??= { b, p }; } return far; };
    let H = this.held ? { b: this.held.b, p: this.held.b.hit(S.O, S.D) } : S.on || this.q.length ? find() : null; v.aim(S.O, S.D);
    const press = S.down(4), drop = !(S.b[4] > 0.5) && S.was[4] > 0.5; const ev = this.q.splice(0).filter(([s]) => s === S).map(([, on]) => on); if (press) ev.push(true); if (drop) ev.push(false);
    for (const on of ev) if (on && !this.held) { H = find(); if (H && (free || H.b.solid(H.p))) { this.held = { S, b: H.b }; v.aim(S.O, S.D); H.b.down(H.p); } } else if (!on && this.held) { const b = this.held.b; this.held = null; b.up(b.hit(S.O, S.D)); }
    for (const b of pages) if (H?.b === b && H.p) b.move(H.p); else if (!this.held || this.held.b !== b) b.lose();
    // beam and dot
    const show = S.on && !!H?.p, sol = show && H.b.solid(H.p), len = show ? (sol || !free ? H.p.t : Math.min(H.p.t, 3)) : 1.2; this.beam.visible = S.on && !S.look; this.beam.position.copy(S.O); this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), S.D); this.beam.scale.set(1, 1, Math.max(0.05, len - 0.012)); this.beam.material.opacity = sol ? 0.6 : 0.28; this.dot.visible = this.ring.visible = show && (sol || !!this.held); if (this.dot.visible) { this.dot.position.copy(S.O).addScaledVector(S.D, len - 0.004); this.dot.quaternion.copy(v.eyeQ); const s = len * (this.held ? 0.0035 : 0.0045); this.dot.scale.setScalar(s); this.ring.position.copy(this.dot.position); this.ring.quaternion.copy(v.eyeQ); this.ring.scale.setScalar(s); }
    // sticks: turn the car, roll a list; and a button to go back
    let sx = 0, sy = 0; for (const T of [this.L, this.R]) { if (Math.abs(T.x) > Math.abs(sx)) sx = T.x; if (Math.abs(T.y) > Math.abs(sy)) sy = T.y; } if (Math.abs(sx) < 0.18) sx = 0; if (Math.abs(sy) < 0.18) sy = 0; if (this.L.down(5) || this.R.down(5)) (pages.find((b) => b.group.visible && b.full) ?? pages[0])?.back(); return { sx, sy, on: H };
  }
  quiet() { this.held = null; this.q.length = 0; this.beam.visible = this.dot.visible = this.ring.visible = false; }

  // ---------- behind the wheel ----------
  // Turns triggers, sticks and hands into steering and pedals. `rim`: the wheel in the world, or null when it is out of reach.
  drive(dt, { rim, kind, manual, hot }) {
    const { L, R, vr } = this, I = vr.app.input, on = I.on, out = { steer: null, gas: 0, brake: 0, hand: 0, nos: 0 }, two = (L.hand || R.hand) && !(L.on && !L.hand) && !(R.on && !R.hand);
    if (!two) {
      if (hot !== R) out.gas = smooth(0.04, 0.9, R.b[0] ?? 0); if (hot !== L) out.brake = smooth(0.04, 0.9, L.b[0] ?? 0); const curve = (x) => (Math.abs(x) < 0.12 ? 0 : -Math.sign(x) * Math.pow((Math.abs(x) - 0.12) / 0.88, 1.35)), x = Math.abs(L.x) >= Math.abs(R.x) || Math.abs(R.y) > 0.5 ? L.x : R.x; if (Math.abs(x) > 0.12) out.steer = curve(x);
      if (R.b[4] > 0.5) out.hand = 1; if (kind === 'drag') { if (R.down(4) || L.down(4)) on.up?.(); out.hand = 0; } else if (L.down(4)) on.camera?.(); if (L.down(5)) on.pause?.(); if (kind === 'meet') vr.horn(R.b[5] > 0.5); else if (R.b[5] > 0.5) out.nos = 1; if (L.down(3)) vr.centre(); if (R.down(3)) on.reset?.();
      const f = R.y < -0.65 ? 1 : R.y > 0.65 ? -1 : 0; if (manual && f && !this.flick) (f > 0 ? on.up : on.down)?.(); this.flick = f; const w = this.wheel(dt, rim); if (w != null) out.steer = w; if (R.b[1] > 0.5 && !this.grab.R && !(L.b[1] > 0.5) && kind !== 'drag') out.hand = 1;
    } else { // bare hands: held as if on a wheel they steer, and a pinch is the brake
      const a = this.level(); if (a != null) out.steer = a; out.gas = 1; const pl = L.pinch, pr = R.pinch; if (hot !== L && hot !== R) { if (pl && pr) out.brake = 1; else if (pl) out.brake = 1; else if (pr) { if (I.kind === 'drag') { if (!this.pp) on.up?.(); } else out.hand = 1; } this.pp = pr; } if (out.brake) out.gas = 0; this.thumbs(dt);
    } this.q.length = 0; return out;
  }
  // How far the line between two raised hands tips over.
  level() { const { L, R } = this; if (!L.grip || !R.grip || !L.on || !R.on) return null; const d = Math.hypot(L.P.x - R.P.x, L.P.z - R.P.z), y = this.vr.eyeP.y; if (d < 0.1 || L.P.y < y - 0.75 || R.P.y < y - 0.75) return null; const a = Math.atan2(R.P.y - L.P.y, d); return clamp((Math.abs(a) < 0.05 ? 0 : a - Math.sign(a) * 0.05) / 0.72, -1, 1); }
  // A thumb held up on the left hand for a moment opens the pause page: bare hands have no buttons.
  thumbs(dt) { const J = this.L.j, ok = this.L.hand && this.L.grip && J['thumb-tip'] && J['thumb-tip'].y > J['index-finger-phalanx-proximal'].y + 0.055 && J['index-finger-tip'].distanceTo(J.wrist) < 0.115 && J['middle-finger-tip'].distanceTo(J.wrist) < 0.115; this.up = ok ? (this.up ?? 0) + dt : 0; if (this.up > 0.9) { this.up = -9; this.vr.app.input.on.pause?.(); } }
  // Taking hold of the wheel with the grips and turning it, with one hand or both.
  wheel(dt, rim) {
    const hold = []; for (const k of ['L', 'R']) {
      const S = this[k], g = S.b[1] > 0.5; if (!rim || !g || !S.grip) { this.grab[k] = null; continue; } const v = this._v ??= V(); v.copy(S.P).sub(rim.p); const x = v.dot(rim.x), y = v.dot(rim.y), z = v.dot(rim.z), a = Math.atan2(y, x); if (!this.grab[k]) { if (S.was[1] > 0.5 || Math.hypot(Math.hypot(x, y) - rim.r, z) > 0.13) continue; this.grab[k] = { a, off: this.turn }; this.buzz(S, 0.35, 18); } const G = this.grab[k]; let d = a - G.a; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; G.off += d; G.a = a; hold.push(G);
    }
    if (hold.length) { const t = clamp(hold.reduce((s, G) => s + G.off, 0) / hold.length, -LOCK, LOCK); for (const G of hold) G.off = t; this.turn = t; this.turning = true; return clamp(t / LOCK, -1, 1); }
    this.turning = false; const both = this.L.b[1] > 0.5 && this.R.b[1] > 0.5; if (both) { const a = this.level(); if (a != null) return a; } return null;
  }

  // ---------- what one sees ----------
  // seat: { rim, turn } puts resting hands on the wheel; otherwise the gloves are where the controllers are.
  draw(dt, seat, k = 1) {
    const M = this._M ??= new THREE.Matrix4(), v = this.vr; this.look.forEach((L, i) => {
      const S = i ? this.R : this.L, s = L.s, G = this.grab[i ? 'R' : 'L'], tp = this._tp ??= V(), tq = this._tq ??= Q(), real = S.grip && S.on; let on = false, snap = !L.set, near = real; if (seat && real) { const R = seat.rim, w = this._w1 ??= V(); w.copy(S.P).sub(R.p); near = !G && Math.hypot(Math.hypot(w.dot(R.x), w.dot(R.y)) - R.r, w.dot(R.z)) < 0.15; }
      if (seat && !near) { const R = seat.rim, a = G ? G.a : (s > 0 ? Math.PI - 0.12 : 0.12) + seat.turn, X = this._X ??= V(), Z = this._Z ??= V(), c = Math.cos(a), n = Math.sin(a); X.copy(R.x).multiplyScalar(c).addScaledVector(R.y, n); Z.copy(R.x).multiplyScalar(-n).addScaledVector(R.y, c); tp.copy(R.p).addScaledVector(X, R.r); if (s > 0) X.negate(); else Z.negate(); M.makeBasis(X, R.z, Z); tq.setFromRotationMatrix(M); on = true; } else if (real) { tp.copy(S.P); tq.copy(S.R); on = true; }
      L.set = on; L.g.visible = on; L.a.visible = on; if (!on) return; if (snap || L.free !== near) { L.free = near; L.k = snap ? 1 : 0; } L.k = Math.min(1, L.k + dt * 7); const e = L.k; if (e < 1) { L.p.lerp(tp, e); L.q.slerp(tq, e); } else { L.p.copy(tp); L.q.copy(tq); } L.g.position.copy(L.p); L.g.quaternion.copy(L.q);
      // the sleeve runs from the cuff towards the elbow
      const w = this._w ??= V(), b = this._b ??= V(); w.set(-s * 0.038, 0.09, 0.009).applyQuaternion(L.q).add(L.p); b.set(-s * 0.25, -0.42, -0.02).applyAxisAngle(UP, v.bodyYaw).add(v.eyeP); b.sub(w); const len = Math.min(0.3, b.length()); b.normalize().negate(); L.a.position.copy(w); L.a.quaternion.setFromUnitVectors(UP, b); L.a.scale.set(1, len * k, 1);
    });
  }
  dispose() { this.group.removeFromParent(); this.group.traverse((o) => { o.geometry?.dispose(); if (o.material && o.material !== this.mat) o.material.dispose(); }); this.mat.dispose(); void damp; void lerp; }
}
