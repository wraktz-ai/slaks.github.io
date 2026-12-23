// Hands inside a headset: controllers and tracked hands, what their buttons do, how they steer, and the pointer. What one sees of them is in vrarms.js.
import * as THREE from '../vendor/three.module.min.js';
import { Arms, loadHand } from './vrarms.js';
import { clamp, damp, lerp, smooth, wrapPi } from './util.js';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
export const LOCK = 2.6; // how far the wheel is seen to turn when nobody holds it, in radians
// Calm, normal and quick steering. For full steering: how far the wheel has to be turned, how far two hands have to tip, both in radians.
// Then how soft the middle is for those two and for the stick, and how fast the car follows the stick.
const FEEL = [{ turn: 4.2, tip: 1.3, soft: 1.5, stick: 2.2, rate: 2.4 }, { turn: 2.8, tip: 1, soft: 1.35, stick: 1.85, rate: 3.2 }, { turn: 2.2, tip: 0.76, soft: 1.15, stick: 1.4, rate: 6 }];
// numbers of some joints in the list of the WebXR standard
const WRIST = 0, THUMB = 4, INDEX = 6, INDEX_TIP = 9, MIDDLE = 11, MIDDLE_TIP = 14, LITTLE = 21;

// ---------- one hand's worth of input ----------
class Side {
  constructor(side) { this.side = side; this.src = null; this.on = false; this.o = V(); this.d = V(); this.p = V(); this.q = Q(); this.O = V(); this.D = V(); this.P = V(); this.R = Q(); this.b = []; this.was = []; this.x = this.y = 0; this.pinch = false; this.hand = false; this.grip = false; this.J = null; this.see = {}; }
  down(i) { return this.b[i] > 0.5 && !(this.was[i] > 0.5); }
}

export class Hands {
  constructor(vr) {
    this.vr = vr; this.L = new Side(1); this.R = new Side(-1); this.air = new Side(0); this.all = [this.R, this.L, this.air]; this.main = this.R; this.q = []; this.group = new THREE.Group(); this.flick = 0; this.roll = 0; this.held = null; this.grab = { L: null, R: null }; this.turn = 0; this.st = 0; this.was = 0; this.C = { p: V(), q: Q(), m: new THREE.Matrix4(), i: new THREE.Matrix4(), s: V() }; this.lean = V();
    this.arms = null; loadHand().then((D) => { if (!this.gone) this.arms = new Arms(D); }, () => {});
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
  // A tracked hand: every joint, and where a rod in the fist would be, because it has no grip of its own.
  joints(S, frame, hand, space) {
    const J = S.J ??= { p: Array.from({ length: 25 }, V), q: Array.from({ length: 25 }, Q) }, m = S.m ??= new THREE.Matrix4(); if (S.of !== hand) { S.of = hand; S.sp = [...hand.values()].slice(0, 25); S.f = new Float32Array(400); } let ok = S.sp.length === 25;
    if (ok && frame.fillPoses) { ok = frame.fillPoses(S.sp, space, S.f); if (ok) for (let i = 0; i < 25; i++) { m.fromArray(S.f, i * 16); J.p[i].setFromMatrixPosition(m); J.q[i].setFromRotationMatrix(m); } } else for (let i = 0; ok && i < 25; i++) { const p = frame.getJointPose(S.sp[i], space)?.transform; if (!p) ok = false; else { J.p[i].set(p.position.x, p.position.y, p.position.z); J.q[i].set(p.orientation.x, p.orientation.y, p.orientation.z, p.orientation.w); } } if (!ok) { S.grip = false; return; }
    const P = J.p, z = V().subVectors(P[LITTLE], P[INDEX]).normalize(), y = V().subVectors(P[WRIST], P[MIDDLE]); y.addScaledVector(z, -y.dot(z)).normalize(); const x = V().crossVectors(y, z); S.q.setFromRotationMatrix(m.makeBasis(x, y, z)); S.p.copy(P[MIDDLE]).addScaledVector(x, S.side * 0.03).addScaledVector(y, 0.03); S.grip = true;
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
  // Turns triggers, sticks and hands into steering and pedals. `rim`: the wheel in the world, or null when it is out of reach. `bars`: on a motorcycle.
  drive(dt, { rim, kind, manual, hot, kmh = 0, bars = false }) {
    const { L, R, vr } = this, I = vr.app.input, on = I.on, out = { steer: null, gas: 0, brake: 0, hand: 0, nos: 0 }, F = this.feel, fast = smooth(50, 210, kmh), two = (L.hand || R.hand) && !(L.on && !L.hand) && !(R.on && !R.hand);
    if (!two) {
      if (hot !== R) out.gas = smooth(0.04, 0.9, R.b[0] ?? 0); if (hot !== L) out.brake = smooth(0.04, 0.9, L.b[0] ?? 0); const x = Math.abs(L.x) >= Math.abs(R.x) || Math.abs(R.y) > 0.5 ? L.x : R.x;
      if (R.b[4] > 0.5) out.hand = 1; if (kind === 'drag') { if (R.down(4) || L.down(4)) on.up?.(); out.hand = 0; } else if (L.down(4)) on.camera?.(); if (L.down(5)) on.pause?.(); if (kind === 'meet') vr.horn(R.b[5] > 0.5); else if (R.b[5] > 0.5) out.nos = 1; if (L.down(3)) vr.centre(); if (R.down(3)) on.reset?.();
      const f = R.y < -0.65 ? 1 : R.y > 0.65 ? -1 : 0; if (manual && f && !this.flick) (f > 0 ? on.up : on.down)?.(); this.flick = f; const w = this.wheel(dt, rim, fast);
      if (w != null) this.st = damp(this.st, w, 28, dt); else { const a = L.b[1] > 0.5 && R.b[1] > 0.5 ? (bars ? this.bars(fast) : this.level(fast)) : (this.mid = null); if (a != null) this.st = damp(this.st, a, 9, dt); else { const to = -Math.sign(x) * Math.pow(clamp((Math.abs(x) - 0.1) / 0.87, 0, 1), F.stick + 0.35 * fast), more = to * this.st >= 0 && Math.abs(to) > Math.abs(this.st), r = (more ? F.rate * lerp(1.15, 0.72, fast) : 7) * dt; this.st += clamp(to - this.st, -r, r); } }
      if (R.b[1] > 0.5 && !this.grab.R && !(L.b[1] > 0.5) && kind !== 'drag' && !this.near(R, rim)) out.hand = 1;
    } else { // bare hands: held as if on a wheel they steer, and a pinch is the brake
      this.turning = false; this.st = damp(this.st, (bars ? this.bars(fast, true) : this.level(fast)) ?? 0, 9, dt); out.gas = 1; const pl = L.pinch, pr = R.pinch; if (hot !== L && hot !== R) { if (pl && pr) out.brake = 1; else if (pl) out.brake = 1; else if (pr) { if (I.kind === 'drag') { if (!this.pp) on.up?.(); } else out.hand = 1; } this.pp = pr; } if (out.brake) out.gas = 0; this.thumbs(dt);
    } if (Math.abs(this.st) < 0.002) this.st = 0; else out.steer = this.st; this.q.length = 0; return out;
  }
  get feel() { return FEEL[this.vr.opt.vrs ?? 1] ?? FEEL[1]; }
  // How far the line between two raised hands tips over.
  level(fast = 0) { const { L, R, feel: F } = this; if (!L.grip || !R.grip || !L.on || !R.on) return null; const d = Math.hypot(L.P.x - R.P.x, L.P.z - R.P.z), y = this.vr.eyeP.y; if (d < 0.1 || L.P.y < y - 0.75 || R.P.y < y - 0.75) return null; const a = Math.atan2(R.P.y - L.P.y, d); return Math.sign(a) * Math.pow(clamp((Math.abs(a) - 0.06) / F.tip, 0, 1), F.soft + 0.2 * fast); }
  // Both fists on the bars of a motorcycle: turn them or tip them, and the bike leans that way. Straight ahead is where they were taken hold of.
  bars(fast = 0, bare) {
    const { L, R, feel: F } = this, w = this.vr.bodyYaw, y = this.vr.eyeP.y; if (!L.grip || !R.grip || !L.on || !R.on || (bare && (L.P.y < y - 0.75 || R.P.y < y - 0.75))) return (this.mid = null); const x = R.P.x - L.P.x, z = R.P.z - L.P.z, d = Math.hypot(x, z); if (d < 0.1) return null;
    const a = Math.atan2(-(x * Math.sin(w) + z * Math.cos(w)), x * Math.cos(w) - z * Math.sin(w)); this.mid ??= clamp(a, -0.5, 0.5); const t = wrapPi(a - this.mid) / (F.tip * 0.42) + Math.atan2(R.P.y - L.P.y, d) / F.tip; return Math.sign(t) * Math.pow(clamp((Math.abs(t) - 0.06) / 0.94, 0, 1), F.soft + 0.2 * fast);
  }
  // A thumb held up on the left hand for a moment opens the pause page: bare hands have no buttons.
  thumbs(dt) { const P = this.L.J?.p, ok = this.L.hand && this.L.grip && P && P[THUMB].y > P[INDEX].y + 0.055 && P[INDEX_TIP].distanceTo(P[WRIST]) < 0.115 && P[MIDDLE_TIP].distanceTo(P[WRIST]) < 0.115; this.up = ok ? (this.up ?? 0) + dt : 0; if (this.up > 0.9) { this.up = -9; this.vr.app.input.on.pause?.(); } }
  // How far a hand is from the rim, and where round it.
  reach(S, rim) { const v = this._v ??= V(); v.copy(S.P).sub(rim.p); const x = v.dot(rim.x), y = v.dot(rim.y); return { a: Math.atan2(y, x), d: Math.hypot(Math.hypot(x, y) - rim.r, v.dot(rim.z)) }; }
  near(S, rim) { return !!rim && S.grip && this.reach(S, rim).d < 0.26; }
  // Taking hold of the wheel with the grips and turning it, with one hand or both.
  wheel(dt, rim, fast) {
    const hold = [], F = this.feel; for (const k of ['L', 'R']) {
      const S = this[k], g = S.b[1] > 0.5; if (!rim || !g || !S.grip) { this.grab[k] = null; continue; } const { a, d: far } = this.reach(S, rim); if (!this.grab[k]) { if (S.was[1] > 0.5 || far > 0.15) continue; this.grab[k] = { a, off: this.turn }; this.buzz(S, 0.35, 18); } const G = this.grab[k]; let d = a - G.a; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; G.off += d; G.a = a; hold.push(G);
    }
    if (hold.length) { const s = hold.reduce((s, G) => s + G.off, 0) / hold.length, t = clamp(s, -F.turn, F.turn), end = Math.abs(s) > F.turn; for (const G of hold) G.off = t; if (end && !this.end) for (const k of ['L', 'R']) if (this.grab[k]) this.buzz(this[k], 0.5, 30); this.end = end || (this.end && Math.abs(t) > F.turn - 0.12); this.turn = damp(this.turn, t, 30, dt); this.turning = true; return Math.sign(this.turn) * Math.pow(Math.min(1, Math.abs(this.turn) / F.turn), F.soft + 0.2 * fast); }
    this.turning = this.end = false; return null;
  }

  // ---------- what one sees ----------
  // `pit`: the cabin one sits in, where the arms hold the wheel. Without it there are only gloves, and with `on` false nothing.
  draw(dt, pit, on = true) {
    const A = this.arms, o = this.vr.opt, spin = dt ? (this.turn - this.was) / dt : 0; this.was = this.turn; if (!A) return; if (!on || (pit && o.vrh === 2)) { A.hide(); return; }
    const real = [this.L, this.R].map((S) => { if (!S.on || !S.grip) return null; const e = S.see; e.p = S.p; e.q = S.q; e.joints = S.hand ? S.J : null; e.squeeze = S.b[1] ?? 0; e.press = S.b[0] ?? 0; return e; }), rig = this.vr.rig; if (!pit) { A.free(rig, real, this.vr.app.r.toneMappingExposure); return; }
    const C = this.C, l = this.lean; C.i.copy(pit.g.matrixWorld).invert(); C.m.multiplyMatrices(C.i, rig.matrixWorld).decompose(C.p, C.q, C.s); l.copy(this.vr.eyeP).applyMatrix4(C.i).sub(pit.E); l.set(clamp(l.x, -0.25, 0.25), clamp(l.y, -0.2, 0.2), clamp(l.z, -0.25, 0.25)); A.drive(dt, pit, { turn: this.turn, hold: [this.grab.L?.a ?? null, this.grab.R?.a ?? null], real, C, follow: o.vrh === 1, lean: l, spin });
  }
  dispose() { this.gone = true; this.arms?.dispose(); this.group.removeFromParent(); this.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
}
