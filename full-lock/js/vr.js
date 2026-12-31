// Virtual reality. Puts the player in the garage and in the car, in a headset or with a phone in a viewer.
//
// The player's room is `rig`. Wherever the player's head was when the view was last centred (`home`) is laid over a place in the game:
// the driver's seat, the bonnet, a spot in the garage. The horizon always stays level, because a tilting world makes people ill.
import * as THREE from '../vendor/three.module.min.js';
import { beat, h } from './dom.js';
import { Board, Pane } from './vrboard.js';
import { Hands, LOCK } from './vrhands.js';
import { Cockpit } from './cockpit.js';
import { Saddle } from './saddle.js';
import { VIEWS } from './session.js';
import { store } from './store.js';
import { clamp, damp, lerp, smooth, wrapPi } from './util.js';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), RAD = Math.PI / 180, ROOT = document.documentElement;
// Heading of a head turned by q: 0 looks along -z, more turns left.
const yawOf = (q) => { const x = -2 * (q.x * q.z + q.w * q.y), z = -(1 - 2 * (q.x * q.x + q.y * q.y)); return Math.abs(x) + Math.abs(z) < 1e-4 ? 0 : Math.atan2(-x, -z); };

// Black over everything, for blinks, and round the edge of sight in fast turns. It is worked out from the direction one looks in, so both eyes agree.
const veil = () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false, uniforms: { dark: { value: 1 }, ring: { value: 0 }, a: { value: 0.6 }, b: { value: 0.9 } }, vertexShader: 'varying vec2 e; void main(){ e = (position.xy + vec2(projectionMatrix[2][0], projectionMatrix[2][1]))/vec2(projectionMatrix[0][0], projectionMatrix[1][1]); gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 e; uniform float dark, ring, a, b; void main(){ gl_FragColor = vec4(0., 0., 0., max(dark, ring*smoothstep(a, b, atan(length(e))))); }' })); m.frustumCulled = false; m.renderOrder = 2000; return m; };
// A quiet place to wait in while a track is being built.
const lobby = () => { const sc = new THREE.Scene(), m = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }', fragmentShader: `varying vec3 d; void main(){ vec3 n = normalize(d); vec3 c = mix(vec3(.05, .052, .064), vec3(.15, .155, .18), smoothstep(-.25, .6, n.y)); if (n.y < -.02) { vec2 p = n.xz/-n.y; float r = length(p), s = abs(fract((p.x + p.y*.5)*.9) - .5); c += vec3(.36, .03, .06)*smoothstep(.27, .25, s)*exp(-r*.55)*.55 + vec3(.05)*exp(-r*.5); } gl_FragColor = vec4(c + (fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5)/200., 1.); }` })); m.frustumCulled = false; sc.add(m); return sc; };

export class VR {
  constructor(app) {
    this.app = app; this.on = false; this.kind = null; this.rig = new THREE.Group(); this.eye = new THREE.PerspectiveCamera(90, 1, 0.07, 2400); this.rig.add(this.eye); this.veil = veil(); this.eye.add(this.veil);
    this.hp = V().set(0, 1.5, 0); this.hq = Q(); this.home = { x: 0, y: 1.5, z: 0, yaw: 0 }; this.floor = false; this.eyeP = V(); this.eyeQ = Q(); this.eyeYaw = 0; this.bodyYaw = 0; this.at = V(); this.H = 1600; this.place = null; this.s = null; this.dark = 1; this.ring = 0; this.over = false;
    this.board = new Board(this); this.board.full = true; this.mini = null; this.hands = new Hands(this); this.lobby = lobby(); this.panes = null; this.pit = null; this.phi = 0; this.ray = { o: V(), d: V() };
  }
  get opt() { return store.opt; }
  feel(v, ms) { this.hands.buzz(this.hands.held?.S ?? this.hands.main, v, ms); }

  // ---------- in and out ----------
  // Has to be called straight from a press: browsers only start a headset then.
  async enter() {
    if (this.on || this.busy) return; this.busy = true; const a = this.app, r = a.r, X = r.xr; let ses = null, floor = true;
    try {
      ses = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'layers', 'hand-tracking'] }); try { await ses.requestReferenceSpace('local-floor'); } catch { floor = false; }
      X.setReferenceSpaceType(floor ? 'local-floor' : 'local'); X.setFramebufferScaleFactor(this.opt.vrq || 1); if (a.glA) a.glA.antialias = true; try { sessionStorage.setItem('fl-xr', '1'); } catch {}
      // the loop has to be in place before the session, or the window's own beat would start as well
      r.setAnimationLoop((t, f) => this.tick(t, f)); await X.setSession(ses);
    } catch (e) { console.warn('vr', e); this.busy = false; r.setAnimationLoop(null); try { await ses?.end(); } catch {} a.ui.toast(e?.name === 'NotSupportedError' ? 'No headset found. Check that it is connected and awake.' : 'The headset did not start. Put it on and try again.', 'bad'); return; }
    this.busy = false; this.ses = ses; this.space = X.getReferenceSpace(); this.floor = floor; X.setFoveation?.(1); if (ses.supportedFrameRates && ses.updateTargetFrameRate) { const L = [...ses.supportedFrameRates].filter((v) => v >= 72 && v <= 90).sort((x, y) => x - y); if (L.length) ses.updateTargetFrameRate(L[0]).catch(() => {}); }
    ses.addEventListener('end', () => this.leave()); this.space.addEventListener?.('reset', () => { this.homed = 0; });
    ses.addEventListener('visibilitychange', () => { const v = ses.visibilityState; a.snd.suspend(v === 'hidden'); if (v !== 'visible') { this.hands.quiet(); a.pause(true); } }); this.hands.listen(ses); this.begin('xr');
  }
  begin(kind) {
    const a = this.app; this.kind = kind; this.on = true; beat.q = new Map(); ROOT.classList.add('vr'); this.last = null; this.homed = 0; this.place = null; this.s = null; this.dark = 1; a.snd.unlock(); a.detail(true); this.board.listen(true); this.board.size();
    if (kind === 'xr') document.body.append(this.cover ??= h('div.vr-cover', { 'aria-hidden': 'true' }, h('b', 'In the headset'), h('span', 'The game is running in your headset.'))); a.ui.go('home', {}, true);
  }
  stop() { if (this.kind === 'xr') this.ses?.end().catch(() => {}); else this.leave(); }
  // Back to the flat screen, whoever ended it.
  leave() {
    if (!this.on) return; const a = this.app, r = a.r, L = [...beat.q.values()]; this.on = false; beat.q = null; if (this.kind === 'xr') r.setAnimationLoop(null); r.xr.enabled = false; this.ses = null; ROOT.classList.remove('vr'); this.cover?.remove(); this.board.listen(false); this.board.keys?.close(false); this.board.show(false); this.hands.quiet(); this.outOf(); this.mini?.show(false); for (const o of [this.rig, this.board.group, this.hands.group]) o.removeFromParent(); a.input.xr = null; a.stage.aim = null; a.stage.settle(); a.detail(false); for (const f of L) requestAnimationFrame(f); a.last = performance.now(); a.snd.suspend(document.hidden); a.resize(); const s = a.session; if (s) { s.cy = null; s.sheet = 0; s.fov = null; s.camA = s.me.car.psi; s.resize(a.w / a.h); if (!a.held && !s.told && s.state !== 'hold') a.pause(true); s.camera(0, a.h); if (a.ui.cur?.name === 'pause') a.ui.refresh(); } else if (!a.loading) a.ui.refresh(); a.dirty = true;
  }

  // ---------- where the player is ----------
  // Lays the player's centre over a point in the game, looking along `yaw`.
  seat(x, y, z, yaw, floor = false) { const H = this.home, R = yaw - H.yaw, c = Math.cos(R), s = Math.sin(R); this.bodyYaw = yaw; this.rig.rotation.y = R; this.rig.position.set(x - (H.x * c + H.z * s), floor && this.floor && H.y > 0.7 ? 0 : y - H.y, z - (H.z * c - H.x * s)); this.rig.updateMatrixWorld(); this.where(); }
  where() { this.eyeP.copy(this.hp).applyMatrix4(this.rig.matrixWorld); this.eyeQ.copy(this.rig.quaternion).multiply(this.hq); this.eyeYaw = this.rig.rotation.y + yawOf(this.hq); }
  centre(quiet) { const H = this.home; H.x = this.hp.x; H.y = this.hp.y; H.z = this.hp.z; H.yaw = yawOf(this.hq); if (!quiet) { this.cut(); if (this.place && this.place !== 'drive') { const p = this.place; this.place = null; this.arrive(p, this.s); } } }
  cut() { this.dark = 1; this.held = 2; }
  // A ray to point at things in the garage with.
  aim(o, d) { this.ray.o.copy(o); this.ray.d.copy(d); this.app.stage.aim = this.ray; }

  // ---------- every picture ----------
  tick(now, frame) {
    if (!this.on || !frame) return; const r = this.app.r; this.rt = r.getRenderTarget(); const p = frame.getViewerPose(this.space); if (p) { const { position: a, orientation: b } = p.transform; this.hp.set(a.x, a.y, a.z); this.hq.set(b.x, b.y, b.z, b.w); this.homed++; const vp = r.xr.getCamera().cameras[0]?.viewport; if (vp?.w) this.H = vp.w; }
    this.hands.read(frame, this.ses, this.space); this.step(now, (sc) => { r.setRenderTarget(this.rt); r.xr.enabled = true; try { r.render(sc, this.eye); } finally { r.xr.enabled = false; } });
  }
  step(now, draw) {
    const a = this.app, dt = clamp((now - (this.last ?? now)) / 1000, 0, 0.09); this.last = now; if (beat.q.size) { const L = [...beat.q.values()]; beat.q.clear(); for (const f of L) f(now); } if (a.lost || !this.on) return;
    if (this.homed === 4) { this.homed++; this.centre(true); this.place = null; } const s = a.session, place = a.loading ? 'load' : !s ? 'garage' : a.held || s.told || s.state === 'hold' ? 'stop' : 'drive'; if (place !== this.place || s !== this.s) this.arrive(place, s); this.hands.lift();
    let sc = this.lobby; if (place === 'garage') { this.garage(dt); sc = a.stage.scene; a.r.toneMappingExposure = a.stage.exposure; } else if (s) { sc = s.scene; this.road(dt, s, place); a.r.toneMappingExposure = s.exposure; if (!this.on) return; }
    if (place !== 'drive') { const m = this.hands.point([this.board], dt, place === 'garage'); this.sticks(m, dt, place); this.hands.draw(dt, null); } this.board.paint(now);
    if (this.held > 0) this.held--; else this.dark = Math.max(0, this.dark - dt / 0.24); const u = this.veil.material.uniforms, k = this.opt.vrc ?? 1; u.dark.value = this.homed > 4 || this.kind !== 'xr' ? smooth(0, 1, this.dark) : 1; u.ring.value = place === 'drive' && k ? this.ring * (k > 1 ? 1 : 0.85) : 0; u.a.value = k > 1 ? 0.36 : 0.52; u.b.value = k > 1 ? 0.66 : 0.88; this.veil.visible = u.dark.value > 0.004 || u.ring.value > 0.01;
    if (this.rig.parent !== sc) sc.add(this.rig, this.board.group, this.hands.group); draw(sc);
  }
  // Somewhere new: the garage, a track, a page over the road.
  arrive(place, s) {
    const was = this.place; this.place = place; this.cut(); if (s !== this.s) { this.outOf(); this.s = s; if (s) this.into(s); } this.over = place === 'stop'; const b = this.board; this.hands.quiet();
    if (place === 'garage') { this.seat(Math.sin(0.62) * 4.7, 1.5, Math.cos(0.62) * 4.7, 0.62, true); this.put(this.bodyYaw, 0); this.phi = null; b.show(true); }
    else if (place === 'load') { this.seat(0, 1.5, 0, 0); this.put(this.eyeYaw, 0); b.show(true); }
    else if (place === 'stop') { this.where(); if (this.pit) this.pit.see(false); if (s && this.view < 2 && !this.out) s.me.view.group.visible = false; this.lift = 0; this.put(this.eyeYaw, 0); b.show(true); }
    else { b.show(false); if (s) s.me.view.group.visible = true; if (was !== 'stop') this.centre(true); this.turned = null; } b.dirty = true;
  }
  // Stands the board in front of the player.
  put(yaw, drop) { const g = this.board.group, H = this.home; if (this.place === 'garage') { const c = V().set(H.x, H.y, H.z).applyMatrix4(this.rig.matrixWorld); g.position.copy(c); } else g.position.copy(this.eyeP); g.position.y += drop - 0.03; g.rotation.set(0, yaw, 0); g.updateMatrixWorld(true); }
  sticks({ sx, sy, on }, dt, place) {
    const st = this.app.stage; if (place === 'garage' && sx) st.drag(-sx * dt * 260, 0); if (!sy) return; const p = on?.p, over = on?.b?.solid(p); if (over || place !== 'garage') { this.board.roll(sy * dt * 1100); return; } const T = this.app.ui.cur?.touch, k = Math.exp(-sy * dt * 1.6); if (!T?.wheel?.(k, { clientX: p?.x ?? 0, clientY: p?.y ?? 0 })) st.zoom(k);
  }

  // ---------- the garage ----------
  // The player stands still. The car turns, tips and comes closer instead of a camera flying round it.
  garage(dt) {
    const a = this.app, st = a.stage, b = this.board, I = st.inN; st.frame(dt, a.w, a.h); const free = ((I.l + a.w - I.r) / 2 - a.w / 2) * b.deg * RAD, to = a.ui.solid ? this.phi ?? 0 : clamp(free, -0.33, 0.33); this.phi = this.phi == null ? to : damp(this.phi, to, 4, dt); const v = st.view; if (!v) return;
    const H = this.home, o = this._o ??= V(); o.set(H.x, 0, H.z).applyMatrix4(this.rig.matrixWorld); const yaw = this.bodyYaw - this.phi, D = v.def, far = clamp(4.7 * Math.pow(D.L / 4.5, 0.7) / Math.pow(st.z, 0.85), 1.75, 6.4), th = yaw - st.az, tip = clamp((st.el - 0.5) * 1.12, 0, 1.03), out = Math.abs(Math.cos(st.az)) * D.L / 2 + Math.abs(Math.sin(st.az)) * D.W / 2, up = Math.sin(tip) * out, piv = 0.55, q = this._q ??= Q(), q2 = this._q2 ??= Q(), p = this._p ??= V();
    q.setFromAxisAngle(p.set(Math.cos(yaw), 0, -Math.sin(yaw)), tip).multiply(q2.setFromAxisAngle(UP, th)); const g = v.group; g.quaternion.copy(q); p.set(0, -piv, -(D.WB / 2 + D.FO - D.L / 2) - st.s).applyQuaternion(q); g.position.set(o.x - Math.sin(yaw) * far + p.x, p.y + piv + up, o.z - Math.cos(yaw) * far + p.z); if (st.shade) st.shade.visible = tip < 0.02; g.updateMatrixWorld(true);
  }

  // ---------- on the road ----------
  into(s) {
    const e = s.me; this.pit = new (e.def.bike ? Saddle : Cockpit)(this.app, s); this.off = false; this.hands.turn = 0; const el = s.hud.el, f = (k) => () => el.querySelector(k), P = this.panes = { tl: new Pane({ get: f('.h-tl'), w: 512, h: 512, k: 2.2, hz: 5, deg: 0.07 }), tc: new Pane({ get: f('.h-tc .h-score, .h-tc .h-duel, .dg-top'), w: 1024, h: 512, k: 1.8, hz: 10, deg: 0.06 }), dash: new Pane({ get: f('.h-dash, .dg-dash'), w: 512, h: 512, k: 2, hz: 14, deg: 0.062 }), pops: new Pane({ get: () => (s.hud.pops?.children.length ? s.hud.pops : null), w: 1024, h: 384, k: 1.7, hz: 12, deg: 0.062 }), big: new Pane({ get: () => (this.bigT > 0 ? s.hud.big1 : null), w: 1024, h: 256, k: 1.2, hz: 6, deg: 0.06 }), note: new Pane({ get: f('.h-note.on'), w: 768, h: 256, k: 1.8, hz: 5, deg: 0.06 }), toast: new Pane({ get: () => { const t = document.querySelector('.toasts'); return t?.children.length ? t : null; }, w: 768, h: 192, k: 1.6, hz: 6, deg: 0.06 }) }; for (const p of Object.values(P)) s.scene.add(p.mesh); this.shouts = s.hud.shouts ?? 0; this.bigT = 0; this.was = null; this.cyaw = null; this.out = null; this.calm = 9; void e;
  }
  outOf() { this.hands.arms?.out(); this.pit?.dispose(); this.pit = null; if (this.panes) for (const p of Object.values(this.panes)) p.dispose(); this.panes = null; if (this.s?.me && !this.s.gone) this.s.me.view.group.visible = true; this.s = null; }
  get pick() { return (this.opt.vrv ?? 0) % VIEWS.length; }
  // Someone who has come off the motorcycle watches from behind until it stands again.
  get view() { return this.off ? 2 : this.pick; }
  cycle() { const s = this.app.session; if (!s || this.app.held) return; this.opt.vrv = (this.pick + 1) % VIEWS.length; store.save(); s.hud.say(`${this.pick === 0 && s.bike ? 'Rider' : this.pick === 1 && s.bike ? 'Front' : VIEWS[this.pick]} view`, 1.2); this.app.snd.ui('tap'); this.cut(); this.cyaw = null; }
  horn(on) { const s = this.s; if (s) s.hornOn = on; }
  road(dt, s, place) {
    const a = this.app, c = s.me.car, B = !!this.pit.bike, off = B && c.down > 0; if (off !== this.off) { this.off = off; this.cut(); this.cyaw = null; } const seat = this.view === 0 && !this.out;
    if (place === 'drive') {
      const w = this.wheel(); a.input.xr = this.hands.drive(dt, { rim: seat && a.input.kind !== 'drag' ? w : null, kind: a.input.kind, manual: this.opt.manual, hot: null, kmh: c.kmh, bars: B && a.input.kind !== 'drag' }); s.frame(dt, this.H); if (this.place !== 'drive' || a.held || a.session !== s) { a.input.xr = null; }
      // nobody holds the wheel: it goes round with the front wheels, no faster than a driver could turn it
      const H = this.hands; if (!H.turning) H.turn += clamp((clamp(c.delta / (c.d.lock || 0.6), -1, 1) * LOCK - H.turn) * (1 - Math.exp(-8 * dt)), -8 * dt, 8 * dt);
    } else { a.input.xr = null; if (s.online) s.frame(dt, this.H); }
    this.hands.lift(); const p = this.pit; p.see(place === 'drive' && seat); if (place === 'drive') { p.update(dt, this.hands.turn); this.hands.draw(dt, seat && !B ? p : null, seat ? !B : this.opt.vrh === 1); } this.dials(dt, s, place); if (place === 'drive' && seat) p.glance(a.r, this.H);
  }
  wheel() { return this.pit?.rim() ?? null; }
  // Going over with a tumbling car would make anybody ill. So it is watched from the roadside, standing still, until it has come to rest.
  aside(s, dt) {
    const me = s.me, c = me.car, g = me.view.group.position, wild = !!me.soft?.on && (me.tilt < 0.75 || Math.abs(c.r) > 3.4 || g.y - (me.q.y ?? 0) > 1.6 && me.soft.v[1] < -4); this.calm = wild ? 0 : (this.calm ?? 9) + dt; const o = this.out;
    if (o ? this.calm > 1.3 : !wild || this.view > 1) { if (o) { this.out = null; this.cut(); } return null; }
    // it goes past: a new place, with a blink, once it is far away or out of sight
    if (o && Math.hypot(g.x - o.x, g.z - o.z) < 30 && Math.abs(wrapPi(Math.atan2(g.x - o.x, g.z - o.z) + Math.PI - o.yaw)) < 0.85) return o; const v = Math.hypot(c.wx, c.wz), a = v > 2 ? Math.atan2(c.wx, c.wz) : c.psi, S = Math.sin(a), C = Math.cos(a), f = clamp(v * 1.1, 3, 26), m = (me.q.lat ?? 0) > 0 ? -8 : 8, x = g.x + S * f + C * m, z = g.z + C * f - S * m;
    this.cut(); return this.out = { x, z, y: s.crash.solid.ground(x, z, { ...me.q })[0] + 1.65, yaw: Math.atan2(g.x + S * f * 0.5 - x, g.z + C * f * 0.5 - z) + Math.PI };
  }
  // Called by the outing itself in place of its own camera.
  camera(s, dt) {
    const me = s.me, c = me.car, g = me.view.group, gp = g.position, psi = g.rotation.y; if (s !== this.s || !this.pit) { this.mirror(s); return; } if (this.place === 'stop') { this.mirror(s); return; }
    if (this.was && Math.hypot(gp.x - this.was.x, gp.z - this.was.z) > 4 + c.speed * dt * 2) { this.cut(); this.cyaw = null; this.out = null; this.calm = 9; } (this.was ??= V()).copy(gp); g.updateMatrix(); const p = this.at, w = this.view, out = this.aside(s, dt); let yaw = psi + Math.PI;
    if (out) { p.set(out.x, out.y, out.z); yaw = out.yaw; } else if (w === 0) { if (this.pit.sight) this.pit.sight(p, this.held ? 0 : dt); else p.copy(this.pit.eye).applyMatrix4(g.matrix); } else if (w === 1) p.copy(this.pit.nose).applyMatrix4(g.matrix); else {
      const v = c.speed, go = v > 3 && Math.abs(c.beta) < 1.7 ? Math.atan2(c.wx, c.wz) : psi, want = psi + wrapPi(go - psi) * 0.7 * smooth(3, 9, v); this.cyaw = this.cyaw == null || !dt ? want : this.cyaw + wrapPi(want - this.cyaw) * (1 - Math.exp(-2.6 * dt)); this.cy = this.was && !this.held && this.cy != null && Math.abs(this.cy - gp.y) < 3 ? damp(this.cy, gp.y, 9, dt) : gp.y; const B = this.pit.bike, d = (B ? 4.1 : 5.2) + smooth(0, 60, v) * 0.6, sn = Math.sin(this.cyaw), cs = Math.cos(this.cyaw), sl = (me.q.slope ?? 0) * (sn * me.q.tx + cs * me.q.tz); p.set(gp.x - sn * d, this.cy + (B ? 1.7 : 1.85) - sl * d * 0.8, gp.z - cs * d); yaw = this.cyaw + Math.PI;
    }
    this.seat(p.x, p.y, p.z, yaw);
    // how hard the picture is turning, for the shade round the edge of sight
    const turn = this.turned == null || !dt ? 0 : Math.abs(wrapPi(yaw - this.turned)) / dt; this.turned = yaw; const k = clamp(smooth(0.25, 1.5, turn) + (w ? smooth(14, 45, c.speed) * 0.45 : 0), 0, 1); this.ring = damp(this.ring, k, k > this.ring ? 6 : 2, dt || 0.016);
    if (s.kick > (this.knock ?? 0) + 0.08) { const f = clamp(s.kick, 0.2, 1); this.hands.buzz(this.hands.L, f, 90); this.hands.buzz(this.hands.R, f, 90); } s.kick = damp(s.kick, 0, 7, dt); this.knock = s.kick; this.mirror(s);
  }
  // The outing still has a camera of its own, which decides what is drawn and heard. It follows the head.
  mirror(s) { const c = s.cam; c.position.copy(this.eyeP); c.quaternion.copy(this.eyeQ); if (c.fov !== 116 || c.view?.enabled || c.aspect !== 1.1) { c.fov = 116; c.aspect = 1.1; c.clearViewOffset(); c.updateProjectionMatrix(); } c.updateMatrixWorld(); s.camP.copy(this.eyeP); s.camA = this.eyeYaw + Math.PI; }

  // ---------- numbers and words in the air ----------
  dials(dt, s, place) {
    const P = this.panes; if (!P) return; if ((s.hud.shouts ?? 0) !== this.shouts) { this.shouts = s.hud.shouts; this.bigT = s.hud.big1.textContent ? 1.15 : 0; P.big.at = 0; } if (this.bigT > 0) this.bigT -= dt; const go = place === 'drive', now = performance.now(), L = Object.values(P); if (go) for (let i = 0; i < L.length; i++) { this.turnP = ((this.turnP ?? 0) + 1) % L.length; if (L[this.turnP].paint(now)) break; } if (!go) { for (const p of L) p.mesh.visible = false; return; }
    const o = this.at, y = this.bodyYaw, w = this.out ? 2 : this.view, drag = s.cfg.mode === 'drag', t = 1.15 - this.bigT, pin = w === 0 ? this.pit.tablet : null;
    if (pin && P.tl.on) this.pinTo(P.tl, pin); else P.tl.hang(o, y, -25, w === 2 ? 9 : 7, 2.7); P.tc.hang(o, y, 0, drag ? 10 : 11, 2.7, 1); if (w === 0 && !drag) P.dash.mesh.visible = false; else P.dash.hang(o, y, drag ? 17 : w === 2 ? 0 : 15, drag ? -5 : w === 2 ? -17 : -9, w === 2 ? 2.6 : 2.2); P.pops.hang(o, y, 0, 5.6, 2.7); P.note.hang(o, y, 0, drag ? 3 : 7.4, 2.7); P.toast.hang(o, y, 0, -3, 2.5);
    P.big.hang(o, y, 0, 4.5, 2.75, this.bigT > 0 ? lerp(1.5, 1, smooth(0, 0.14, t)) : 1, this.bigT > 0 ? smooth(0, 0.1, t) * smooth(0, 0.22, this.bigT) : 0);
  }
  // Shows a pane on the little screen in the car.
  pinTo(p, T) { const m = p.mesh, k = Math.min(T.w / p.w, T.h / p.h); m.visible = true; m.position.set(0, 0, 0.004).applyQuaternion(T.q).add(T.p); m.quaternion.copy(T.q); m.scale.set(p.w * k, p.h * k, 1); p.mat.uniforms.op.value = 1; }
  dispose() { this.stop(); }
}
