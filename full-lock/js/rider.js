// The rider on a motorcycle. One skinned figure whose joints are worked out every frame: hips on the seat, hands on the grips, feet on the pegs.
// Leans off into bends, tucks in on the straights, sits up under braking, puts a foot down at a stop and lets go in a crash.
import * as THREE from '../vendor/three.module.min.js';
import { peek } from './carmesh.js';
import { clamp, damp, lerp, rad, smooth } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), UP = V(0, 1, 0), RIGHT = V(1, 0, 0), FWD = V(0, 0, 1), t1 = V(), t2 = V(), t3 = V(), t4 = V(), q1 = Q(), q2 = Q(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
// hang: how far the hips move to the inside. roll: + the body leans in with the bike, - it stays upright. sweep: how the grips point. foot: toes down (+) or up. suit: colour of the leathers.
const KIND = {
  sport: { hang: 0.13, roll: 0.16, sweep: [-0.93, 0.1, 0.35], foot: 0.32, knee: [0.3, 0.35, 1], elbow: [0.85, -0.42, -0.1], suit: '#e8e9ec' }, naked: { hang: 0.07, roll: 0.05, sweep: [-0.98, 0.03, 0.2], foot: 0.12, knee: [0.32, 0.5, 1], elbow: [0.95, -0.25, -0.05], suit: '#23262c' },
  cross: { hang: -0.09, roll: -0.42, sweep: [-0.98, 0.02, 0.18], foot: 0.02, knee: [0.4, 0.5, 1], elbow: [1, 0.05, 0], suit: '#e8e9ec' }, cruiser: { hang: 0.03, roll: 0, sweep: [-0.93, -0.04, 0.36], foot: -0.5, knee: [0.45, 0.8, 0.7], elbow: [0.85, -0.5, -0.1], suit: '#1c1d20' }, scooter: { hang: 0.03, roll: -0.05, sweep: [-0.97, 0, 0.24], foot: 0, knee: [0.3, 0.7, 1], elbow: [0.8, -0.55, -0.1], suit: '#3a4150' },
};
// The renderer asks a skeleton to work out its matrices; ours are written by hand.
class Pose extends THREE.Skeleton { update() { if (this.boneTexture) this.boneTexture.needsUpdate = true; } }
// Turns the frame (d0, h0) onto (d1, h1): d is where a bone points, h the axis its joint bends about.
const frame = (d, h, m) => { t3.copy(h).addScaledVector(d, -h.dot(d)).normalize(); return m.makeBasis(d, t3, t4.crossVectors(d, t3)); };
const aim = (d0, h0, d1, h1, out) => { frame(d0, h0, m1).transpose(); frame(d1, h1, m2); return out.setFromRotationMatrix(m2.multiply(m1)); };
// Middle joint of a two-part limb from a to b that bends towards pole. Shortens b when it is out of reach.
const bend = (a, b, l1, l2, pole, out) => { const d = t1.subVectors(b, a); let L = d.length(); const far = (l1 + l2) * 0.997; if (L > far) { b.copy(a).addScaledVector(d, far / L); d.multiplyScalar(far / L); L = far; } if (L < 0.05) L = 0.05; d.divideScalar(L); const x = clamp((l1 * l1 - l2 * l2 + L * L) / (2 * L), -l1, l1), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); t2.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(); return out.copy(a).addScaledVector(d, x).addScaledVector(t2, h); };

export class Rider {
  constructor(view) {
    this.group = new THREE.Group(); const o = view.opt, d = this.d = o.small ? peek('rider.s') ?? peek('rider') : peek('rider') ?? peek('rider.s'); if (!d) return; d.refs++; // without the figure the motorcycle rides alone
    const R = this.R = view.def.ride, K = this.K = KIND[R.kind], A = this.at = {}; for (const [k, v] of Object.entries(d.at)) A[k] = V(...v); this.names = d.bones; this.q = {}; this.p = {}; for (const b of d.bones) { this.q[b] = Q(); this.p[b] = V(); } this.hip0 = A.thighL.clone().add(A.thighR).multiplyScalar(0.5);
    // resting directions of the limbs
    const dir = (a, b) => A[b].clone().sub(A[a]).normalize(); this.L = {}; for (const s of ['L', 'R']) { const arm = dir('arm' + s, 'fore' + s), leg = dir('thigh' + s, 'calf' + s); this.L[s] = { arm, fore: dir('fore' + s, 'hand' + s), armH: V().crossVectors(arm, FWD).normalize(), leg, calf: dir('calf' + s, 'foot' + s), legH: V().crossVectors(leg, V(0, 0, -1)).normalize(), bar: A['bar' + s], palm: dir('hand' + s, 'grip' + s), l1: A['arm' + s].distanceTo(A['fore' + s]), l2: A['fore' + s].distanceTo(A['hand' + s]), l3: A['hand' + s].distanceTo(A['grip' + s]), k1: A['thigh' + s].distanceTo(A['calf' + s]), k2: A['calf' + s].distanceTo(A['foot' + s]) }; }
    const u = this.u = { uSuit: { value: new THREE.Color(K.suit) }, uTrim: { value: new THREE.Color('#c8101e') }, uHelm: { value: new THREE.Color('#c8101e') }, uMask: { value: d.map ?? null } }, tx = !!d.map, m = this.mat = new THREE.MeshStandardMaterial({ normalMap: tx ? d.nor : null }); if (tx) m.normalScale.set(0.9, -0.9);
    m.customProgramCacheKey = () => 'rider' + tx; m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aC; attribute vec4 aM; ${tx ? 'attribute vec2 aT; varying vec2 vT;' : ''} varying vec4 vC; varying vec2 vM; flat varying float vK;`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvC = aC; vM = aM.xy; vK = aM.w * 255.;${tx ? ' vT = aT;' : ''}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vC; varying vec2 vM; flat varying float vK; uniform vec3 uSuit; uniform vec3 uTrim; uniform vec3 uHelm; ${tx ? 'varying vec2 vT; uniform sampler2D uMask;' : ''}`)
        .replace('#include <color_fragment>', `vec3 mk = ${tx ? 'texture2D(uMask, vT).rgb' : 'vC.rgb'}; diffuseColor.rgb = vK < .5 ? mix(mix(uSuit, uTrim, mk.g), vec3(.014, .015, .017), mk.b) * mk.r : vK < 1.5 ? mix(uHelm, vec3(.75), mk.g) : vK < 2.5 ? vec3(.006, .007, .01) : vK < 3.5 ? vec3(.5) : vec3(.016);`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vM.y;');
    };
    const bones = d.bones.map(() => new THREE.Bone()); this.pose3 = new Pose(bones, bones.map(() => new THREE.Matrix4())); const g = this.mesh = new THREE.SkinnedMesh(d.geo.skin, m); g.bindMode = THREE.DetachedBindMode; g.bind(this.pose3, new THREE.Matrix4()); g.frustumCulled = false; g.castShadow = !!o.shadow; g.receiveShadow = !!o.selfShadow; this.group.add(g);
    this.s = { side: 0, tuck: 0, sit: 0, foot: 0, roll: 0, look: 0, stand: 0, fall: 0, nod: 0 }; this.eye = V(); this.head = 1; this.t = 0; this.F = { on: false, k: 0 };
  }
  dress(s) { if (!this.d) return; const c = s.livery.colors[3] ?? '#c8101e'; this.u.uSuit.value.set(s.rider?.suit ?? this.K.suit); this.u.uTrim.value.set(s.rider?.trim ?? c); this.u.uHelm.value.set(s.rider?.helmet ?? c); }
  // Angles of the body: forward, to the left, turned to the left.
  turn(out, fwd, left, yaw = 0) { return out.setFromAxisAngle(FWD, -left).multiply(q1.setFromAxisAngle(UP, yaw)).multiply(q2.setFromAxisAngle(RIGHT, fwd)); }
  child(b, a) { this.p[b].copy(this.at[b]).sub(this.at[a]).applyQuaternion(this.q[a]).add(this.p[a]); }

  pose(dt, c, view) {
    if (!this.d) return; const { R, K, s, at: A, p, q } = this, v = c?.speed ?? 0, lean = c?.lean ?? 0, gas = c?.in.gas ?? 0, brk = c?.in.brake ?? 0, up = c?.up ?? 0, air = c?.fly ? 1 : 0, sport = R.kind === 'sport'; this.t += dt; const D = (k, to, rate) => (s[k] = damp(s[k], to, rate, dt || 1));
    const f = clamp(lean / rad(45), -1.15, 1.15), side = D('side', K.hang * f * smooth(4, 12, v), 6), tuck = D('tuck', (sport ? 1 : R.kind === 'cruiser' ? 0.1 : 0.45) * smooth(33, 58, v) * (brk > 0.1 ? 0 : 1) * (1 - Math.min(1, Math.abs(f) * 1.6)), 3), sit = D('sit', brk * smooth(4, 14, v), 7), foot = D('foot', v < 0.9 && !air && !(c?.down > 0) && gas < 0.2 && up < 0.05 ? 1 : 0, foot0(c) ? 9 : 6), stand = D('stand', air || (R.kind === 'cross' && c?.off) ? 1 : up > 0.12 && R.kind === 'cross' ? 0.6 : 0, 6);
    const roll = D('roll', K.roll * f, 6), look = D('look', clamp(lean * 0.62, -0.6, 0.6) + (c ? c.in.steer * 0.12 : 0), 6), nod = D('nod', gas - brk * 1.2, 5); view.stop = foot;
    // ---- hips and back ----
    const lay = lerp(rad(2), rad(64), R.back), th = clamp(lay + tuck * rad(sport ? 11 : 16) - sit * rad(sport ? 13 : 5) + stand * rad(24) + clamp(up, -0.6, 1) * 0.28 + nod * 0.03, -0.1, 1.42), breathe = Math.sin(this.t * 1.7) * 0.006 * (1 - smooth(2, 12, v)), hip = t4.set(side + foot * 0.02, R.seat[0] + 0.1 + stand * 0.13 - tuck * 0.01, R.seat[1] + 0.015 - tuck * 0.05 + sit * 0.03 + stand * 0.05 - Math.max(0, up) * 0.05); const hx = hip.x, hy = hip.y, hz = hip.z;
    this.turn(q.pelvis, th * 0.5, roll * 0.6, -side * 0.6); p.pelvis.copy(this.hip0).sub(A.pelvis).applyQuaternion(q.pelvis).negate().add(t1.set(hx, hy, hz));
    this.turn(q.spine, th * 0.76, roll * 0.8, -side * 0.4); this.turn(q.chest, th * 0.98 + breathe, roll, -side * 0.2); this.turn(q.top, th * 1.1, roll, look * 0.12); this.child('spine', 'pelvis'); this.child('chest', 'spine'); this.child('top', 'chest'); this.child('neck', 'top');
    // the helmet stays level and looks where the road goes
    const hp = clamp((sport ? 0.2 : 0.06) + tuck * 0.12 + up * 0.8 + sit * 0.05, -0.5, 0.95), hr = -lean * 0.5; this.turn(q.neck, lerp(th * 1.1, hp, 0.55), hr * 0.45 + roll * 0.4, look * 0.4); this.child('head', 'neck'); this.turn(q.head, hp, hr, look); this.eye.set(0, 0.1, 0.09).applyQuaternion(q.head).add(p.head);
    for (const S of ['L', 'R']) {
      const L = this.L[S], sg = S === 'L' ? 1 : -1, F = view.fork.quaternion, O = view.foot;
      // ---- arm: hand on the grip, elbow out ----
      const g = this.g ??= V(), w = this.w ??= V(), bar = this.b ??= V(), sh = p['arm' + S]; g.set(R.grip[0] * sg, R.grip[1], R.grip[2]).sub(O).applyQuaternion(F).add(O); bar.set(K.sweep[0] * sg, K.sweep[1], K.sweep[2]).normalize().applyQuaternion(F); this.child('clav' + S, 'top'); this.child('arm' + S, 'top');
      { const d = t1.subVectors(g, sh), far = d.length(), give = clamp(far - 0.5, 0, 0.055); sh.addScaledVector(d, give / far); } // shoulders reach a little
      aim(t1.subVectors(A['arm' + S], A['clav' + S]).normalize().clone(), UP, t2.subVectors(sh, p['clav' + S]).normalize().clone(), t3.copy(UP).applyQuaternion(q.top).clone(), q['clav' + S]);
      const hd = this.hd ??= V(); hd.subVectors(g, sh).normalize().add(t1.set(0, -0.1 - R.back * 0.12, 0.35)).normalize(); hd.addScaledVector(bar, -hd.dot(bar)).normalize(); w.copy(g).addScaledVector(hd, -L.l3); const el = this.e ??= V(), pole = this.po ??= V(); pole.set(K.elbow[0] * sg + (S === 'L' ? 1 : -1) * 0, K.elbow[1], K.elbow[2]); bend(sh, w, L.l1, L.l2, pole, el);
      const d1 = this.d1 ??= V(), d2 = this.d2 ??= V(), h1 = this.h1 ??= V(); d1.subVectors(el, sh).normalize(); d2.subVectors(w, el).normalize(); h1.crossVectors(d1, d2); if (h1.lengthSq() < 1e-5) h1.crossVectors(d1, UP); h1.normalize(); aim(L.arm, L.armH, d1, h1, q['arm' + S]); p['fore' + S].copy(el); p['hand' + S].copy(w); aim(L.palm, L.bar, hd, bar, q['hand' + S]);
      // the lower arm takes half of the turn of the wrist
      aim(L.fore, L.armH, d2, h1, q['fore' + S]); { const rel = this.r1 ??= Q(); rel.copy(q['fore' + S]).invert().premultiply(q['hand' + S]); const tw = rel.x * d2.x + rel.y * d2.y + rel.z * d2.z, a = 2 * Math.atan2(tw, rel.w), k = clamp(Math.atan2(Math.sin(a), Math.cos(a)), -2.4, 2.4) * 0.5; q['fore' + S].premultiply(q1.setFromAxisAngle(d2, k)); }
      // ---- leg: foot on the peg, or down when it stands ----
      this.child('thigh' + S, 'pelvis'); const hipJ = p['thigh' + S], pit = K.foot + (S === 'R' ? brk * 0.18 : 0) - stand * 0.12, fq = q['foot' + S], an = p['foot' + S], down = S === 'L' ? foot : 0; this.turn(fq, pit * (1 - down), 0, sg * 0.14); const c0 = t1.set(A['foot' + S].x, 0, 0.012); an.copy(A['foot' + S]).sub(c0).applyQuaternion(fq); an.x += R.peg[0] * sg; an.y += R.peg[1] + 0.012; an.z += R.peg[2];
      if (down > 0.001) an.lerp(t1.set(sg * (0.3 + R.seat[0] * 0.06), 0.105 + (view.tilt ?? 0) * 0.33, Math.max(R.seat[1] + 0.13, -0.16)), down); const kn = p['calf' + S], inside = clamp(lean * sg, 0, 1), kp = this.kp ??= V(); kp.set(K.knee[0] * sg * (1 + (sport ? inside * 3.4 : inside)), K.knee[1], K.knee[2]).normalize(); bend(hipJ, an, L.k1, L.k2, kp, kn);
      d1.subVectors(kn, hipJ).normalize(); d2.subVectors(an, kn).normalize(); h1.crossVectors(d1, d2); if (h1.lengthSq() < 1e-5) h1.set(-1, 0, 0); h1.normalize(); aim(L.leg, L.legH, d1, h1, q['thigh' + S]); aim(L.calf, L.legH, d2, h1, q['calf' + S]); this.child('toe' + S, 'foot' + S); q['toe' + S].copy(fq);
    }
    // the figure sits on the sprung frame; in a fall it lets go of it
    const F = this.F, gone = c?.down > 0 && c.why ? 1 : 0; for (const o of [view.lean, view.pop, view.body]) o.updateMatrix(); m1.copy(view.lean.matrix).multiply(view.pop.matrix).multiply(view.body.matrix).decompose(this.group.position, this.group.quaternion, t1); if (gone || F.k > 0.001) this.tumble(dt, c, view, gone);
    this.write();
  }
  // Thrown off: slides along where the bike was going, rolls over a few times, and is back in the saddle when the bike stands up.
  tumble(dt, c, view, gone) {
    const { F, at: A, p, q } = this, G = view.group; if (gone && !F.on) { const v = Math.hypot(c.wx, c.wz), hop = Math.min(4.2, 1 + (c.spill ?? 0) * 0.32); Object.assign(F, { on: true, k: 0, x: c.x, z: c.z, y: 0.75, vx: c.wx * 1.04, vz: c.wz * 1.04, vy: hop, a: v > 1 ? Math.atan2(c.wx, c.wz) : c.psi, roll: (c.side ?? 1) * 0.6, w: (c.side ?? 1) * Math.min(9, 2 + v * 0.32), t: 0 }); } if (!gone) F.on = false;
    const back = gone && c.down < 0.5; F.k = clamp(F.k + (gone && !back ? dt / 0.16 : -dt / 0.42), 0, 1); F.t += dt; const v = Math.hypot(F.vx, F.vz); F.vy -= 9.81 * dt; F.y += F.vy * dt; const low = 0.15; if (F.y < low) { F.y = low; F.vy = Math.abs(F.vy) > 1.4 ? Math.abs(F.vy) * 0.3 : 0; const u = v > 0.01 ? Math.max(0, v - 7.5 * dt * (F.vy ? 3 : 1)) / v : 0; F.vx *= u; F.vz *= u; F.w *= Math.max(0, 1 - (1.4 + 3 * (1 - Math.min(1, v / 6))) * dt); } F.x += F.vx * dt; F.z += F.vz * dt; F.roll += F.w * dt;
    if (v < 1.5 && F.y <= low) F.roll = damp(F.roll, Math.round(F.roll / Math.PI) * Math.PI, 4, dt); // comes to rest on the back or the front
    // lying pose, feet first: spine along the way it slides, arms and legs loose
    const k = smooth(0, 1, F.k), P = this.P ??= Object.fromEntries(this.names.map((b) => [b, [V(), Q()]])), T = this.T ??= Q(), al = F.a - c.psi; T.setFromAxisAngle(UP, al).multiply(q1.setFromAxisAngle(FWD, F.roll)).multiply(q2.setFromAxisAngle(RIGHT, -Math.PI / 2 + 0.04)); const fl = Math.min(1, v / 7) * Math.sin(F.t * 9), set = (b, x, y, z) => P[b][1].copy(T).multiply(q1.setFromEuler(e1.set(x, y, z))), link = (b, a) => P[b][0].copy(A[b]).sub(A[a]).applyQuaternion(P[a][1]).add(P[a][0]);
    set('pelvis', 0, 0, 0); set('spine', 0.12, 0, 0); set('chest', 0.2, 0, 0); set('top', 0.24, 0, 0); set('neck', 0.35, 0, 0); set('head', 0.42, 0.15, 0); for (const S of ['L', 'R']) { const g = S === 'L' ? 1 : -1; set('clav' + S, 0.2, 0, g * 0.1); set('arm' + S, 0.15, 0, g * (0.75 + fl * 0.2)); set('fore' + S, 0.1 - 0.5, 0, g * (0.35 + fl * 0.25)); set('hand' + S, -0.4, 0, g * 0.3); set('thigh' + S, -0.25 + fl * g * 0.12, 0, g * 0.16); set('calf' + S, 0.3 + fl * g * 0.15, 0, g * 0.1); set('foot' + S, 0.1, 0, g * 0.1); set('toe' + S, 0.1, 0, g * 0.1); }
    const dx = F.x - c.x, dz = F.z - c.z, s = Math.sin(c.psi), n = Math.cos(c.psi); P.pelvis[0].set(dx * n - dz * s, F.y + Math.abs(Math.sin(F.roll)) * 0.06, dx * s + dz * n); for (const [b, a] of CHAIN) link(b, a);
    for (const b of this.names) { p[b].lerp(P[b][0], k); q[b].slerp(P[b][1], k); } this.group.position.multiplyScalar(1 - k); this.group.quaternion.slerp(q1.identity(), k); void G;
  }
  write() { const B = this.pose3.boneMatrices, k = this.d.s; this.names.forEach((b, i) => { const hide = (b === 'head' || b === 'neck') && !this.head; m1.makeRotationFromQuaternion(this.q[b]); const e = m1.elements, a = this.at[b], p = this.p[b], o = i * 16, z = hide ? 0 : k; for (let r = 0; r < 3; r++) { B[o + r] = e[r] * z; B[o + 4 + r] = e[4 + r] * z; B[o + 8 + r] = e[8 + r] * z; } for (let r = 0; r < 3; r++) B[o + 12 + r] = p.getComponent(r) - (hide ? 0 : e[r] * a.x + e[4 + r] * a.y + e[8 + r] * a.z); B[o + 3] = B[o + 7] = B[o + 11] = 0; B[o + 15] = 1; }); }
  dispose() { this.group.removeFromParent(); if (!this.d) return; this.mat.dispose(); this.pose3.dispose(); if (--this.d.refs <= 0) for (const g of Object.values(this.d.geo)) g.dispose(); }
}
const e1 = new THREE.Euler(), CHAIN = [['spine', 'pelvis'], ['chest', 'spine'], ['top', 'chest'], ['neck', 'top'], ['head', 'neck'], ...['L', 'R'].flatMap((s) => [['clav' + s, 'top'], ['arm' + s, 'clav' + s], ['fore' + s, 'arm' + s], ['hand' + s, 'fore' + s], ['thigh' + s, 'pelvis'], ['calf' + s, 'thigh' + s], ['foot' + s, 'calf' + s], ['toe' + s, 'foot' + s]])];
const foot0 = (c) => (c ? c.in.brake > 0.1 : false);
