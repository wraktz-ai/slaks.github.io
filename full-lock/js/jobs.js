// Things to do in free roam: speed traps, drift zones, jumps, street races, and small red dolls to find.
import * as THREE from '../vendor/three.module.min.js';
import { canvas, lin, texture, Mesher } from './world.js';
import { glyph } from './roammap.js';
import { course, legs } from './route.js';
import { Track } from './tracks.js';
import { Racer } from './ai.js';
import { rivals } from './career.js';
import { showOf } from './stunt.js';
import { CAR } from './cars.js';
import { store } from './store.js';
import { JOBS, SORTS, DOLLS } from './roamplan.js';
import { clamp, deg, fmt, lapTime, lerp, money, ordinal } from './util.js';

const FIND = 500, ALL = 25000, STAR = 500; // money for a doll, for all of them, and for every new star
const mph = () => store.opt.unit === 'mph', speed = (v) => `${Math.round(v * (mph() ? 0.6214 : 1))} ${mph() ? 'mph' : 'km/h'}`, metres = (v) => `${v.toFixed(v < 100 ? 1 : 0)} m`;
export const value = (j, v) => (j.kind === 'trap' ? speed(v) : j.kind === 'jump' ? metres(v) : j.kind === 'race' ? lapTime(v) : fmt(v));
export const goalText = (j) => (j.kind === 'race' ? (j.n > 1 ? ['3rd', '2nd', '1st'].slice(j.n > 2 ? 0 : 1) : ['1st']) : j.goals.map((g) => value(j, g)));

export class Jobs {
  constructor(s) { this.s = s; this.map = s.map; this.list = JOBS.map((j) => this.place({ ...j })); this.near = []; this.k = 0; this.race = this.zone = this.fly = this.lip = null; this.shine = 0; this.build(); this.look(); }

  // ---------- where things are ----------
  edge([a, b]) { for (const e of this.map.edges) { if (e.a.id === a && e.b.id === b) return [e, false]; if (e.a.id === b && e.b.id === a) return [e, true]; } throw new Error(`no road ${a} to ${b}`); }
  place(j) {
    const M = this.map; if (j.kind === 'jump') { const k = M.ramps[j.ramp]; return Object.assign(j, { k, x: k.x + k.s * k.len / 2, z: k.z + k.c * k.len / 2, y: k.y, psi: k.psi, go: [k.x - k.s * 95, k.z - k.c * 95, k.psi, k.y] }); }
    if (j.kind === 'race') { const [L] = legs(M, j.way), e = L.e, q = M.fill({}, e, L.d > 0 ? Math.min(5, e.n / 2) : Math.max(e.n - 6, e.n / 2)), lat = L.d * (e.R.lanes.at(-1) ?? 0); return Object.assign(j, { x: q.x + q.tz * lat, z: q.z - q.tx * lat, y: q.y, psi: Math.atan2(q.tx * L.d, q.tz * L.d) }, { r: 5 }); }
    const [e, back] = this.edge(j.on), f = j.on.slice(2).map((v) => (back ? 1 - v : v) * (e.n - 1)).sort((a, b) => a - b), q = M.fill({}, e, j.kind === 'trap' ? f[0] : (f[0] + f[1]) / 2); Object.assign(j, { e, fi: f[0], x: q.x, z: q.z, y: q.y, hw: e.hw, tx: q.tx, tz: q.tz, psi: Math.atan2(q.tx, q.tz) });
    if (j.kind === 'drift') { const P = []; for (let i = Math.round(f[0]); i <= f[1]; i++) P.push([e.X[i], e.Z[i], e.Y[i], e.hw]); j.t = new Track({ id: 'zone', points: P, ends: true }); j.i0 = Math.round(f[0]); j.i1 = Math.floor(f[1]); } return j;
  }
  // A good place to set off from, on the road and pointing the right way.
  spot(j) { if (j.kind === 'race') return [j.x, j.z, j.psi, j.y]; if (j.kind === 'jump') { const [x, z, psi] = j.go, o = this.map.stand(x, z, 1e3, {}); if (o.kind !== 'ramp' && !this.map.inside(x, z, 3)) return [x, z, psi, o.h]; const p = this.map.spot(x, z, psi); return [p.x, p.z, p.psi, p.y]; } const e = j.e, back = j.kind === 'trap' ? 230 : 45, i = clamp((j.kind === 'trap' ? j.fi : j.i0) - back / e.step, 2, e.n - 3), q = this.map.fill({}, e, i), lat = e.R.lanes.at(-1) ?? 0; return [q.x + q.tz * lat, q.z - q.tx * lat, Math.atan2(q.tx, q.tz), q.y]; }

  // ---------- what can be seen of them ----------
  build() {
    const g = this.group = new THREE.Group(), night = this.s.world.night, B = new Mesher(), pole = lin('#8b9098'), yel = lin('#ffc21a'), dk = lin('#1a1c22'), lit = (c, k) => c.map((v) => v * k * (night ? 1.5 : 0.7)); this.free = [];
    const post = (x, y, z, r, h, c, l) => B.box(x, y, z, r, h, r, 0.3, c, false, l), side = (q, l) => [q.x + q.tz * l, q.z - q.tx * l];
    for (const j of this.list) {
      if (j.kind === 'trap') for (const s of [1, -1]) { const [x, z] = side(j, s * (j.hw + (j.e.deck ? -0.55 : 0.5))), r = Math.atan2(j.tx, j.tz); post(x, j.y, z, 0.12, 2.3, pole); B.box(x, j.y + 2.2, z, 0.42, 0.62, 0.66, r, yel); B.box(x, j.y + 2.36, z, 0.3, 0.3, 0.7, r, dk, false, lit([0.4, 0.8, 2], 0.8)); }
      if (j.kind === 'drift') for (const q of [j.t.at(0.01), j.t.at(j.t.len - 0.01)]) for (const s of [1, -1]) { const [x, z] = side(q, s * (j.hw + 0.35)); post(x, q.y, z, 0.2, 2.9, yel, lit(yel, 0.7)); post(x, q.y + 0.8, z, 0.22, 0.45, dk); post(x, q.y + 1.8, z, 0.22, 0.45, dk); }
    }
    // paint across the road where a trap measures and where a zone begins
    const paint = (q, hw, c, w) => { const [ax, az] = side(q, hw - 0.4), [bx, bz] = side(q, 0.4 - hw), ux = q.tx * w / 2, uz = q.tz * w / 2, y = q.y + 0.024; B.quad([ax - ux, y, az - uz], [ax + ux, y, az + uz], [bx + ux, y, bz + uz], [bx - ux, y, bz - uz], c, undefined, night ? c.map((v) => v * 0.12) : undefined); };
    for (const j of this.list) { if (j.kind === 'trap') { paint(j, j.hw, lin('#f2f2ee'), 0.35); } if (j.kind === 'drift') for (const q of [j.t.at(0.01), j.t.at(j.t.len - 0.01)]) paint(q, j.hw, lin('#ffb600'), 0.5); }
    const m = new THREE.Mesh(B.geometry(), this.s.world.solidMat ?? this.s.world.plain); m.frustumCulled = false; g.add(m); this.free.push(m.geometry);
    // the ring and the light over the start of a street race
    const R = this.list.filter((j) => j.kind === 'race'), ringT = texture(canvas(256, 256, (c) => { c.translate(128, 128); for (const [r, w, a] of [[112, 26, 0.18], [112, 12, 0.9]]) { c.beginPath(); c.arc(0, 0, r, 0, 7); c.lineWidth = w; c.strokeStyle = `rgba(255,255,255,${a})`; c.stroke(); } for (let i = 0; i < 4; i++) { c.rotate(Math.PI / 2); c.beginPath(); c.moveTo(0, -92); c.lineTo(15, -72); c.lineTo(-15, -72); c.fillStyle = 'rgba(255,255,255,.85)'; c.fill(); } })), beamT = texture(canvas(4, 128, (c) => { const a = c.createLinearGradient(0, 0, 0, 128); a.addColorStop(0, 'rgba(255,255,255,0)'); a.addColorStop(0.75, 'rgba(255,255,255,.2)'); a.addColorStop(1, 'rgba(255,255,255,.62)'); c.fillStyle = a; c.fillRect(0, 0, 4, 128); }));
    const glow = (map, k) => new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.5, 0.12, 0.16).multiplyScalar(k), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false, fog: true }), rg = new THREE.PlaneGeometry(10.4, 10.4).rotateX(-Math.PI / 2), bg = new THREE.CylinderGeometry(4.5, 4.5, 9, 28, 1, true).translate(0, 4.5, 0); this.rm = glow(ringT, night ? 1.1 : 1.5); this.bm = glow(beamT, night ? 0.6 : 0.9);
    this.rings = new THREE.InstancedMesh(rg, this.rm, R.length); this.beams = new THREE.InstancedMesh(bg, this.bm, R.length); const M4 = new THREE.Matrix4(); this.starts = R; R.forEach((j, i) => { M4.makeTranslation(j.x, j.y + 0.07, j.z); this.rings.setMatrixAt(i, M4); this.beams.setMatrixAt(i, M4); }); for (const o of [this.rings, this.beams]) { o.frustumCulled = false; o.renderOrder = 4; g.add(o); } this.free.push(rg, bg, ringT, beamT, this.rm, this.bm);
    // floating badges
    this.badges = {}; for (const [k, S] of Object.entries(SORTS)) { const t = texture(canvas(128, 128, (c) => { c.translate(64, 64); c.rotate(Math.PI / 4); c.fillStyle = S.col; c.strokeStyle = '#14151a'; c.lineWidth = 7; c.beginPath(); c.rect(-37, -37, 74, 74); c.fill(); c.stroke(); c.rotate(-Math.PI / 4); glyph(c, S.icon, 0, 0, 54, S.ink); })); this.badges[k] = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, fog: false }); this.free.push(t, this.badges[k]); }
    for (const j of this.list) { const s = j.sign = new THREE.Sprite(this.badges[j.kind]); s.position.set(j.x, j.y + (j.kind === 'jump' ? j.k.h + 4 : 5.6), j.z); s.scale.setScalar(1.9); s.visible = false; s.renderOrder = 7; g.add(s); }
    this.dolls(g); g.traverse((o) => { if (o.isMesh) { o.castShadow = false; } }); this.s.scene.add(g);
  }
  // Round red dolls. Each one is somewhere you would not drive past by accident.
  dolls(g) {
    const T = texture(canvas(256, 128, (c) => { c.fillStyle = '#c4121f'; c.fillRect(0, 0, 256, 128); c.save(); c.translate(128, 58); c.fillStyle = '#f7ead2'; c.beginPath(); c.ellipse(0, 0, 38, 32, 0, 0, 7); c.fill(); c.strokeStyle = '#14151a'; c.fillStyle = '#14151a'; c.lineWidth = 7; c.lineCap = 'round'; for (const s of [1, -1]) { c.beginPath(); c.arc(s * 16, -20, 17, s > 0 ? 3.6 : 4.4, s > 0 ? 5 : 5.8); c.stroke(); c.beginPath(); c.arc(s * 15, -2, 8.5, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 2.6; c.stroke(); c.beginPath(); c.arc(s * 15, -2, 3.6, 0, 7); c.fillStyle = '#14151a'; c.fill(); c.lineWidth = 7; } c.lineWidth = 4; c.beginPath(); c.arc(0, 10, 9, 0.25, 2.9); c.stroke(); c.restore(); c.strokeStyle = '#ffc93a'; c.lineWidth = 5; for (const x of [40, 216]) { c.beginPath(); c.arc(x, 96, 13, 0, 7); c.stroke(); } c.fillStyle = '#ffc93a'; c.fillRect(104, 98, 48, 5); c.fillRect(110, 108, 36, 5); }));
    const P = []; for (let i = 0; i <= 14; i++) { const t = i / 14, a = -Math.PI / 2 + Math.PI * t; P.push(new THREE.Vector2(Math.cos(a) * (0.5 - 0.09 * Math.max(0, Math.sin(a))) + (i === 0 || i === 14 ? 0 : 0.02), 0.5 + Math.sin(a) * 0.52)); } const G = new THREE.LatheGeometry(P, 26, Math.PI); this.free.push(G, T); this.dm = new THREE.MeshLambertMaterial({ map: T, emissive: '#ffffff', emissiveMap: T, emissiveIntensity: this.s.world.night ? 0.42 : 0.12 }); this.free.push(this.dm);
    this.doll = DOLLS.map(([e, n, y], i) => { const o = this.map.stand(-e, n, y ?? -1e3, {}), h = y != null ? Math.max(y, -5) : o.h; return { i, x: -e, z: n, y: h, got: this.s.set.got.includes(i), t: 0 }; }); this.dmesh = new THREE.InstancedMesh(G, this.dm, Math.max(1, DOLLS.length)); this.dmesh.count = DOLLS.length; this.dmesh.frustumCulled = false; g.add(this.dmesh); this.turn(0);
  }
  turn(dt) { const M = (this._m ??= new THREE.Matrix4()), Q = (this._q ??= new THREE.Quaternion()), P = (this._p ??= new THREE.Vector3()), S = (this._s ??= new THREE.Vector3()), U = (this._u ??= new THREE.Vector3(0, 1, 0)); this.spin = (this.spin ?? 0) + dt; const c = this.s.me.car; for (const d of this.doll) { if (d.got) d.t += dt; const far = Math.abs(d.x - c.x) + Math.abs(d.z - c.z) > 420, k = d.got ? Math.max(0, 1 - d.t * 3) : far ? 0 : 1; if (k === d.k0 && (far || d.got)) continue; d.k0 = k; P.set(d.x, d.y + 0.35 + Math.sin(this.spin * 2 + d.i) * 0.09 + (d.got ? d.t * 4 : 0), d.z); Q.setFromAxisAngle(U, this.spin * 1.3 + d.i + (d.got ? d.t * 14 : 0)); S.setScalar(k * 1.15); M.compose(P, Q, S); this.dmesh.setMatrixAt(d.i, M); } this.dmesh.instanceMatrix.needsUpdate = true; }

  // ---------- keeping score ----------
  get course() { return this.race?.on ? this.race : null; }
  // Which things are close enough to matter.
  look() { const c = this.s.me.car, o = this.near; this.near = this.list.filter((j) => { const d = Math.hypot(j.x - c.x, j.z - c.z); j.d = d; return d < (j.kind === 'drift' ? j.t.len / 2 + 60 : 90); }); for (const j of o) if (!this.near.includes(j)) { j.f = null; j.q = null; } this.dollN = this.doll.filter((d) => !d.got && Math.hypot(d.x - c.x, d.z - c.z) < 30); }
  tick(dt) {
    const { me } = this.s, c = me.car, L = me.land; if (this.race) { this.runRace(dt); return; }
    for (const j of this.near) {
      if (j.kind === 'trap') { const dx = c.x - j.x, dz = c.z - j.z, f = dx * j.tx + dz * j.tz, l = dx * j.tz - dz * j.tx; if (j.f != null && j.f * f < 0 && Math.abs(f) < 3 && Math.abs(l) < j.hw + 1.6 && Math.abs(L.y - j.y) < 5 && c.kmh > 40) this.caught(j, c.kmh); j.f = f; }
      else if (j.kind === 'drift') this.slide(j, dt);
    }
    this.leap(dt); for (const d of this.dollN ?? []) if (!d.got && (d.x - c.x) ** 2 + (d.z - c.z) ** 2 < 6.8 && Math.abs(d.y - L.y) < 2.4) this.found(d);
  }
  caught(j, v) { const s = this.s, snd = s.app.snd; this.shine = 1; snd.tone(2300, 0.03, { type: 'square', gain: 0.07 }); snd.tone(1500, 0.04, { type: 'square', gain: 0.06, at: 0.07 }); this.award(j, v); }
  // One try at a drift zone runs from gate to gate, either way round.
  slide(j, dt) {
    const s = this.s, c = s.me.car, L = s.me.land, first = !j.q, q = j.t.locate(c.x, c.z, (j.q ??= {}), first), n = j.t.n, e = q.fi <= 0.4 ? -1 : q.fi >= n - 1.4 ? 1 : 0, on = Math.abs(q.lat) < q.hw + 1 && Math.abs(L.y - q.y) < 4;
    if (!this.zone) { if (j.e0 && !e && on && !first && c.speed > 5) { this.zone = { j, from: j.e0, pts: 0, t: 0, out: 0 }; s.hud.say(j.name, 1.6); s.app.snd.ui('good'); } j.e0 = on || e ? e : 0; if (e && !on) j.e0 = 0; return; }
    const z = this.zone; if (z.j !== j) return; z.t += dt; const a = s.bike ? showOf(c) : Math.abs(deg(c.beta)); if (a > 9 && a < 105 && !c.off && !L.air) z.pts += c.speed * dt * Math.min(a, 60); if (c.hit > 4) { z.pts *= 0.85; } z.out = on || e ? 0 : z.out + dt;
    if (e && Math.abs(q.lat) < q.hw + 6) { this.zone = null; j.e0 = e; s.hud.work(null); if (e === z.from) return; this.award(j, Math.round(z.pts / 10) * 10); } else if (z.out > 1.2 || z.t > 60 || c.speed < 0.6 && z.t > 4) { this.zone = null; s.hud.work(null); s.hud.say(z.t > 60 || !z.out ? `Too slow for the ${s.bike ? 'stunt' : 'drift'} zone` : `You left the ${s.bike ? 'stunt' : 'drift'} zone`, 1.8); s.app.snd.ui('no'); }
  }
  // Distance through the air, counted from the lip of a ramp.
  leap() {
    const s = this.s, c = s.me.car, L = s.me.land; if (L.kind === 'ramp' && !L.air) { this.lip = [c.x, c.z, s.T]; return; } if (this.lip && !this.fly && L.air > 0.08) { if (s.T - this.lip[2] < 0.6) { const [x, z] = this.lip; let j = null, d0 = 30; for (const o of this.list) if (o.kind === 'jump') { const d = Math.hypot(o.x - x, o.z - z); if (d < d0) { d0 = d; j = o; } } if (j) this.fly = { j, x, z, hit: false }; } this.lip = null; }
    if (!this.fly) return; if (c.hit > 5) this.fly.hit = true; if (L.air) return; const f = this.fly, d = Math.hypot(c.x - f.x, c.z - f.z); this.fly = null; if (f.hit || d < 8) return; this.award(f.j, Math.round(d * 10) / 10);
  }
  found(d) {
    const s = this.s, m = s.set; d.got = true; d.t = 0; m.got.push(d.i); s.app.snd.ui('win'); const n = this.doll.filter((o) => o.got).length, all = n === this.doll.length; s.pay(FIND, `Lucky doll ${n} of ${this.doll.length}`); if (all) s.pay(ALL, 'Every doll found', 'sub'); store.save(); this.look();
  }
  // Stars, a best mark and money for something done.
  // The money and the stars are safe at once; later: give back a function that shows the result instead of showing it now.
  award(j, v, n = j.goals.filter((g) => v >= g).length, later = false) {
    const s = this.s, m = s.set, had = m.stars[j.id] ?? 0, best = v > 0 && store.record('roam:' + j.id, v, j.kind === 'race'); if (n > had) { m.stars[j.id] = n; s.pay(STAR * (n - had)); store.save(); } const show = () => {
    const G = j.goals, next = G && n < 3 ? `Next star: ${value(j, G[n])}` : ''; s.hud.result({ kind: s.bike && j.kind === 'drift' ? 'Stunt zone' : SORTS[j.kind].name, name: j.name, value: value(j, v), n, note: [best ? 'New best' : `Best ${value(j, store.d.best['roam:' + j.id]?.v ?? v)}`, n > had ? '+' + money(STAR * (n - had)) : next].filter(Boolean).join(' · ') }); s.app.snd.ui(n > had ? 'win' : n ? 'good' : 'no'); }; if (later) return show; show(); return null;
  }

  // ---------- street races ----------
  async start(j) {
    const s = this.s, { app } = s; if (this.race || s.dip) return; if (s.police?.hot) { s.hud.say('Lose the police first', 1.8); return; } const R = (this.race = { j, on: false, cd: 99, t: (j.track ??= course(this.map, j.way, { close: !!j.loop })), T: 0, cars: [] }); s.hud.card(null); s.hud.say('Your rivals are rolling in', 9); s.wayTo(null); this.zone = null; s.traffic?.pause(true);
    const T = R.t, seed = Math.floor(Math.random() * 1e6), hard = clamp((store.rating() - 263) / 520, 0, 1), L = rivals(j.n, store.rating() * 0.98, seed, lerp(0.36, 0.84, hard), s.bike); R.pace = lerp(0.85, 0.89, hard) - 0.025 * (j.ease ?? 0); R.band = lerp(0.25, 0.16, hard); void app.snd.prep([...new Set([s.me, ...L].map((o) => o.setup.swap ?? CAR[o.id].spec.engine))], s.noise); R.lead = T.lead ?? 0; R.goal = j.loop ? T.len * j.laps : T.len - 2 * R.lead * T.step - 10; this.slot(s.me, j.n);
    try { for (let k = 0; k < L.length; k++) { const e = await s.addCar(L[k]); if (s.gone || this.race !== R) { s.scrap(e); return; } s.others.push(e); R.cars.push(e); this.slot(e, k); } } catch (e) { console.error(e); this.stop(); app.ui.toast('The others did not make it. Check the connection.', 'bad'); return; }
    for (const e of R.cars) { e.racer = new Racer(e.car, T, { skill: e.skill, name: e.name }); e.racer.go = false; } R.all = [...R.cars, s.me]; R.me = s.me; this.boards(R); R.line = this.trail(T, j.loop); R.cd = 3.4; R.lit = 9; R.on = true; s.me.place = R.all.length; s.camA = s.me.car.psi + 2.4; s.hud.say('', 0);
  }
  // Grid places: the strongest in front, the player at the back.
  slot(e, k) { const R = this.race, T = R.t, n = R.j.n, i = R.lead + (6 + 7 * (n - k)) / T.step, q = T.fill({}, i), lat = clamp((k % 2 ? -1 : 1) * 1.9, 1.3 - q.hw, q.hw - 1.3); this.s.put(e, q.x + q.tz * lat, q.z - q.tx * lat, Math.atan2(q.tx, q.tz), q.y); e.rq = {}; T.locate(e.car.x, e.car.z, e.rq, true); e.rs = e.rq.fi * T.step; e.gone = e.rs - R.lead * T.step; e.done1 = 0; }
  // The way of the race for the map.
  trail(T, loop) { const L = []; for (let i = T.lead ?? 0; i < T.n - (T.lead ?? 0); i += 3) L.push([T.X[i], T.Z[i]]); if (loop) L.push(L[0]); return L; }
  // Yellow arrows on the outside of every bend, and a chequered gate at the end.
  boards(R) {
    const T = R.t, G = (R.g = new THREE.Group()), night = this.s.world.night, tex = (R.tx = texture(canvas(256, 96, (c, w, h) => { c.fillStyle = '#14151a'; c.fillRect(0, 0, w, h); c.fillStyle = '#ffd400'; for (let i = 0; i < 3; i++) { const x = 22 + i * 78; c.beginPath(); c.moveTo(x, 14); c.lineTo(x + 26, 14); c.lineTo(x + 58, 48); c.lineTo(x + 26, 82); c.lineTo(x, 82); c.lineTo(x + 32, 48); c.fill(); } }))), m = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color().setScalar(night ? 0.95 : 1.1), side: THREE.DoubleSide }), g = new THREE.PlaneGeometry(2.9, 1.1), L = []; let last = -99;
    for (const c of T.corners) { const n = T.idx(c.i1 - c.i0), k = Math.max(1, Math.round(n * T.step / 16)); for (let a = 0; a <= k; a++) { const i = T.idx(c.i0 + Math.round(n * a / k)); if (!R.j.loop && (i < R.lead || i > T.n - R.lead)) continue; if (Math.abs(i - last) * T.step < 7) continue; last = i; L.push([i, c.dir]); } }
    const I = new THREE.InstancedMesh(g, m, Math.max(1, L.length)), M = new THREE.Matrix4(), q = {}; I.count = L.length; L.forEach(([i, d], k) => { T.fill(q, i); const l = -d * (q.hw + 2.1), x = q.x + q.tz * l, z = q.z - q.tx * l; M.makeRotationY(Math.atan2(q.tx, q.tz) + Math.PI + d * 0.6).scale(new THREE.Vector3(d > 0 ? -1 : 1, 1, 1)).setPosition(x, q.y + 1.45, z); I.setMatrixAt(k, M); }); I.frustumCulled = false; G.add(I);
    const f = T.at(R.j.loop ? 0 : R.lead * T.step + R.goal), hw = f.hw + 0.9, ct = (R.ct = texture(canvas(256, 32, (c) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { c.fillStyle = (x + y) % 2 ? '#f6f4ee' : '#14151a'; c.fillRect(x * 16, y * 16, 16, 16); } }), true)), fm = new THREE.MeshBasicMaterial({ map: ct, side: THREE.DoubleSide, color: new THREE.Color().setScalar(night ? 0.9 : 1) }), fg = new THREE.PlaneGeometry(hw * 2, 1.1), F = new THREE.Group(), pg = new THREE.BoxGeometry(0.22, 6.2, 0.22), pm = new THREE.MeshBasicMaterial({ color: '#e0102c' }); const ban = new THREE.Mesh(fg, fm); ban.position.y = 5.6; F.add(ban); for (const s of [1, -1]) { const p = new THREE.Mesh(pg, pm); p.position.set(s * hw, 3.1, 0); F.add(p); } F.position.set(f.x, f.y, f.z); F.rotation.y = Math.atan2(f.tx, f.tz); G.add(F); R.free = [g, m, tex, ct, fm, fg, pg, pm]; this.s.scene.add(G);
  }
  // Puts everybody's distance in order, counts down, and notices who is home.
  runRace(dt) {
    const s = this.s, R = this.race, T = R.t, me = s.me; if (!R.on) return;
    if (R.cd > 0) { R.cd -= dt; const n = Math.ceil(R.cd - 0.4); if (n !== R.lit) { R.lit = n; if (n > 0 && n < 4) { s.hud.shout(String(n)); s.app.snd.ui('count'); } else if (n <= 0) { s.hud.shout('GO', 'go2'); s.app.snd.ui('go'); for (const e of R.cars) { e.racer.go = true; e.racer.stuck = 0; } R.go = true; R.cd = 0; } } if (R.cd > 0) return; }
    R.T += dt; for (const e of R.all) { const q = T.locate(e.car.x, e.car.z, e.rq), v = q.fi * T.step; let d = v - e.rs; if (R.j.loop) { if (d < -T.len / 2) d += T.len; if (d > T.len / 2) d -= T.len; } if (Math.abs(d) < 60) e.gone += d; e.rs = v; if (!e.done1 && e.gone >= R.goal) { e.done1 = R.T; e.place = R.all.filter((o) => o.done1).length; if (e === me) this.finish(R); else e.racer = null; } }
    const q = me.rq; if (Math.abs(q.lat) > q.hw + 24) { R.lost = (R.lost ?? 0) + dt; if (R.lost > 4.5) { R.lost = 0; this.back(); s.hud.say('Back to the race', 1.6); } else if (R.lost > 1) s.hud.say('Get back to the race', 0.4); } else { R.lost = 0; if (Math.abs(q.lat) < q.hw && s.me.land.air < 0.05) R.ok = q.fi; }
    if (!me.done1) { const O = [...R.all].sort((a, b) => (b.done1 ? 1e6 - b.done1 : b.gone) - (a.done1 ? 1e6 - a.done1 : a.gone)); me.place = O.indexOf(me) + 1; R.cars.forEach((e, i) => { if (!e.racer) return; const g = e.gone - me.gone, p = R.pace * (R.cars.length > 1 ? 1.025 - 0.08 * i / (R.cars.length - 1) : 1); e.racer.boost = g > 0 ? p * (1 - clamp(g / 75, 0, 1) * R.band) : Math.min(1.045, p * (1 + clamp(-g / 60, 0, 1) * 0.12 + clamp(-g / 200 - 0.3, 0, 1) * 0.09)); }); }
  }
  back() { const R = this.race, q = R.t.fill({}, R.ok ?? R.lead); this.s.put(this.s.me, q.x, q.z, Math.atan2(q.tx, q.tz), q.y, 6); }
  // After a lost race the next try is a little easier.
  finish(R) {
    const s = this.s, j = R.j, p = s.me.place, n = j.n === 1 ? (p === 1 ? 3 : 0) : Math.max(0, 4 - p), had = s.set.stars[j.id] ?? 0, pay = Math.round(j.pay * ([1, 0.45, 0.2][p - 1] ?? 0) * (j.n === 1 && p > 1 ? 0.3 : 1) * (had >= 3 ? 0.6 : 1) / 50) * 50; R.over = 0.01; j.ease = p === 1 ? 0 : Math.min(4, (j.ease ?? 0) + 1); s.hud.shout(p === 1 ? 'Winner' : ordinal(p), p === 1 ? 'win' : ''); s.app.snd.cheer(p === 1 ? 1 : 0.5); const show = this.award(j, R.T, n, true); if (pay) s.pay(pay, p === 1 ? 'Prize money' : 'Your share');
    const t = lapTime(R.T); R.show = () => { show(); s.hud.card({ title: p === 1 ? `${j.name} is yours` : `${ordinal(p)} in ${j.name}`, sub: t, label: 'Again', go: () => { this.stop(); void this.start(j); } }); };
  }
  // Ends the race, finished or not. The others drive out of the picture.
  stop() { const R = this.race, s = this.s; if (!R) return; this.race = null; for (const e of R.cars) { const i = s.others.indexOf(e); if (i >= 0) s.others.splice(i, 1); s.scrap(e); } R.g?.removeFromParent(); for (const o of R.free ?? []) o.dispose(); s.hud.work(null); s.hud.card(null); s.traffic?.pause(false); this.shown = null; s.me.place = 1; }

  // ---------- each frame ----------
  update(dt) {
    const s = this.s, c = s.me.car, R = this.race; this.k++; if (this.k % 12 === 0) this.look(); this.turn(dt);
    const P = s.cam.position; for (const j of this.list) { const d = Math.hypot(j.x - P.x, j.z - P.z); j.sign.visible = !R && d < 330 && d > 5; if (j.sign.visible) j.sign.scale.setScalar(clamp(d * 0.034, 1.4, 5)); }
    const w = 0.75 + 0.25 * Math.sin((this.spin ?? 0) * 3.2); let near = 99; for (const j of this.starts) near = Math.min(near, Math.hypot(j.x - P.x, j.z - P.z)); this.rm.opacity = w; this.bm.opacity = w * 0.8 * clamp((near - 5) / 14, 0.1, 1); this.rings.visible = this.beams.visible = !R; if (this.shine > 0) { this.shine = Math.max(0, this.shine - dt * 5); s.hud.flash?.(this.shine); }
    if (this.zone) { const z = this.zone, G = z.j.goals, n = G.filter((g) => z.pts >= g).length; s.hud.work({ t: z.j.name, v: fmt(Math.round(z.pts / 10) * 10), s: n < 3 ? `${fmt(G[n])} for ${n + 1} ${n ? 'stars' : 'star'}` : 'Three stars', k: z.pts / G[2], n }); }
    if (R?.on) { const me = s.me, lap = R.j.loop ? clamp(Math.floor(Math.max(0, me.gone) / R.t.len) + 1, 1, R.j.laps) : 0; s.hud.work({ t: `${ordinal(me.place)} of ${R.all.length}`, v: lapTime(me.done1 || R.T), s: lap ? `Lap ${lap} of ${R.j.laps}` : `${Math.max(0, Math.round((R.goal - me.gone) / 10) * 10)} m to go`, k: clamp(me.gone / R.goal, 0, 1) }); if (R.over) { s.hud.work(null); R.over += dt; if (R.show && R.over > 1.2) { R.show(); R.show = null; } if (R.over > 14 || (R.over > 5 && c.speed > 14 && Math.hypot(R.cars[0].car.x - c.x, R.cars[0].car.z - c.z) > 60)) this.stop(); } return; }
    // the start of a race close by
    let n = null; if (!R && c.speed < 5 && !s.dip) for (const j of this.starts) if (Math.hypot(j.x - c.x, j.z - c.z) < j.r + 1 && Math.abs(s.me.land.y - j.y) < 3) n = j; if (n !== this.shown) { this.shown = n; s.hud.card(n ? { title: n.name, sub: [n.loop ? `${n.laps} laps` : 'Sprint', n.n > 1 ? `${n.n} rivals` : 'One on one', money(n.pay)].join(' · '), go: () => void this.start(n) } : null); }
  }
  act() { if (this.shown && !this.race) void this.start(this.shown); else if (this.race?.over) { const j = this.race.j; this.stop(); void this.start(j); } }
  pins() { if (this.race) return []; const c = this.s.me.car, P = []; for (const j of this.list) if (j.kind !== 'jump' || Math.hypot(j.x - c.x, j.z - c.z) < 420) P.push({ x: j.x, z: j.z, icon: SORTS[j.kind].icon, col: SORTS[j.kind].col, ink: SORTS[j.kind].ink }); return P; }
  dispose() { this.stop(); this.group.removeFromParent(); for (const o of this.free) o.dispose(); this.dmesh.dispose(); this.rings.dispose(); this.beams.dispose(); }
}
