// The other players: joining a meet, showing where everyone drives, talk, respect, and the hand-shake for a race.
// Whatever comes in from outside is checked before it is used.
import { connect, how } from './wire.js';
import { cleanName, packCar, readCar } from './share.js';
import { stockSetup } from './carview.js';
import { LINES } from './meethud.js';
import { FLAG, GEAR, numbers, poseOf, readPose, ride, tumble } from './ride.js';
import { trackById } from './tracks.js';
import { CAR, store } from './store.js';
import { bans, block, blocked, uid } from './safe.js';
import { wait } from './dom.js';
import { clamp, damp, lerp, wrapPi } from './util.js';

// Positions sent each second.
export const HZ = { link: 12, direct: 15, tabs: 15 };
const V = 1, FULL = 8; // version of the messages, cars in one lot
const pick = (n, A) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (v) => A[v % A.length]).join(''), tag = (n) => pick(n, 'abcdefghjkmnpqrstuvwxyz23456789');
export const newCode = () => pick(5, 'BCDFGHJKMNPQRSTVWXZ23456789');
export const tidyCode = (c) => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
const ID = /^[a-z0-9]{4,16}$/, int = (v, a, b, f = a) => (Number.isFinite(v) ? clamp(Math.round(v), a, b) : f), R = Math.round;

export class Net {
  constructor(app) { this.app = app; this.status = 'off'; this.why = null; this.P = new Map(); this.muted = new Set(); this.bans = new Set(); this.s = null; this.fresh(); setInterval(() => this.pulse(), 1000); }
  fresh() { this.me = tag(10); this.said = [0, 0]; this.nods = []; this.duel = null; this.owed = []; this.passed = new Set(); this.where1 = 1; this.line = Promise.resolve(); this.sent = 0; this.lot = 1; this.worn = ''; }
  // Everyone else who is here, as far as we want to see them.
  get drivers() { return [...this.P.values()].filter((p) => p.ok && !this.out(p)); }
  // Hidden for tonight, blocked for good, or shut out.
  out(p) { return this.muted.has(p.key) || blocked(p.u) || this.bans.has(p.u); }
  // Where to come in: spread out, so that people who arrive together do not land on each other.
  get seat() { return this.turn ? parseInt(this.me.slice(-3), 36) : 0; }

  // ---------- coming and going ----------
  async open(kind, code) {
    this.leave(); const my = this.turn = {}; this.kind = kind; this.code = code; this.t0 = Date.now(); this.set('joining'); this.look = await this.pack(); this.bans = await bans(); if (this.turn !== my) return; if (this.bans.has(uid())) { this.set('off', 'banned'); return; } let bad = 0;
    for (let lot = 1; lot <= 12 && this.turn === my;) {
      const key = this.key = {}, on = (f) => (...a) => { if (this.key === key) f.apply(this, a); }; this.lot = lot; let w; try { w = await connect(kind === 'open' ? `open-${lot}` : `p-${code.toLowerCase()}`, { slow: on(this.hear), fast: on(this.move), gone: on(this.lose), state: on(this.set) }, kind === 'open' ? null : code); }
      catch (e) { if (this.turn !== my) return; if (e.never || ['not_permitted', 'not_granted', 'capability_disabled', 'capability_removed', 'revoked'].includes(e.code)) { this.set('off', 'closed'); return; } this.set('lost'); await wait(Math.min(20000, 2500 * 2 ** bad++)); continue; }
      if (this.turn !== my || this.key !== key || this.status === 'off') { w.close(); return; } this.w = w; this.push(); if (kind !== 'open') return;
      // The first ones in keep their places; if the lot was full before we came, try the next one.
      for (let t = 0; t < 14; t++) { await wait(500); if (this.turn !== my) return; if (this.ahead() >= FULL) break; } if (this.ahead() < FULL) return; this.shut(); lot++;
    }
    if (this.turn === my) this.set('off', 'full');
  }
  ahead() { let n = 0; for (const p of this.P.values()) if (p.ok && (p.t < this.t0 || (p.t === this.t0 && p.key < this.me))) n++; return n; }
  shut() { const w = this.w; this.w = null; this.key = null; clearTimeout(this.pt); this.pt = 0; w?.close(); for (const id of [...this.P.keys()]) this.lose(id, true); }
  leave() { this.turn = null; this.shut(); this.fresh(); this.muted.clear(); this.status = 'off'; this.why = null; }
  pack() { const s = store.setup, L = s.livery; return packCar(store.d.cur, this.kind === 'open' ? { ...s, livery: { ...L, decals: L.decals.filter((d) => d.k !== 'text') } } : s, how() === 'link' ? 2700 : 8000); }
  set(st, why) { this.status = st; this.why = why ?? null; if (st === 'off' && this.w) this.shut(); this.s?.hud?.count(); this.sorry(); }
  // Said once when playing online turns out not to work.
  sorry() { if (this.status === 'off' && this.turn && this.s && this.told !== this.turn) { this.told = this.turn; this.s.hud.say(this.where(), 6); } }
  where() {
    if (this.status === 'off') return !this.turn ? 'Playing offline.' : this.why === 'full' ? 'Every lot is full right now. The regulars are still around.' : this.why === 'banned' ? 'This device was shut out of online play for breaking the house rules. The regulars are still around.' : 'Online play cannot connect here. The regulars are still around.'; const n = this.kind === 'open' ? `Open meet, lot ${this.lot}` : `Private meet, code ${this.code}`; return this.status === 'on' ? `${n}. ${this.drivers.length ? '' : 'Nobody else is here yet.'}`.trim() : `${n}. Connecting.`;
  }

  // ---------- what we tell the others ----------
  slow() { return { v: V, i: this.me, u: uid(), n: cleanName(store.opt.name), t: this.t0, p: this.where1, l: this.look, s: this.said, r: this.nods, d: this.duel?.mine ?? 0, w: this.worn }; }
  // The state our car is in, whenever a crash has changed it.
  wear(s) { const now = performance.now(); if (now - (this.wornAt ?? 0) < 700) return; this.wornAt = now; const w = s.crash?.pack(s.me) ?? ''; if (w !== this.worn) { this.worn = w; this.push(); } }
  // The same for somebody else's car.
  bend(p) { const e = p.e; if (e && this.s?.crash) { if (e.rich) this.s.plain(e); this.s.crash.dress(e, p.worn ?? ''); } if (this.duel?.p === p) this.duel.wear?.(p.worn ?? ''); }
  push() { if (this.pt || !this.w) return; this.pt = setTimeout(() => { this.pt = 0; this.w?.slow(this.slow()); }, 40); }
  // Everything about the car's movement in twelve whole numbers, and one more for a motorcycle.
  state(s, still) {
    const c = s.me.car, I = c.in, F = FLAG, k = still ? 0 : 1, f = (I.brake > 0.1 && !c.reverse ? F.brake : 0) | (I.gas > 0.2 ? F.gas : 0) | (s.me.horn ? F.horn : 0) | (s.flash ? F.flash : 0) | (c.reverse ? F.back : 0) | (c.nosOn ? F.nos : 0) | (c.gear << GEAR);
    return [0, R(performance.now()), R(c.x * 100), R(c.z * 100), R(wrapPi(c.psi) * 1000), R(c.vx * 100) * k, R(c.vy * 100) * k, R(c.r * 1000) * k, R(c.delta * 100), R((still ? c.d.idle : c.rpm) / 20), R(c.slipR * 10) * k, still ? f & ~(63 - F.back) : f, ...(c.d.bike ? [poseOf(c)] : this.tumble(s.me))];
  }
  // A soft car also says how high it is and which way up.
  tumble(e) { const p = e.soft?.on && e.pose; return p ? [R(p.p1[1] * 100), ...p.q1.map((v) => R(v * 1000))] : []; }
  send(f) { this.w?.fast(f); this.sent = performance.now(); }
  // While the game is paused a sign of life goes out now and then.
  pulse() { if (!this.w || !this.s || performance.now() - this.sent < 1700) return; this.send(this.state(this.s, true)); }
  idle() { if (this.w && this.s) this.send(this.state(this.s, true)); }

  // ---------- what we hear ----------
  async hear(id, d) {
    if (!d || typeof d !== 'object' || d.v !== V) return; let p = this.P.get(id); if (!p) { if (this.P.size >= 24) return; p = { id, buf: [], off: null, late: 0, lag: null, seen: 0, said: null, sayT: 0, lookT: 0 }; this.P.set(id, p); }
    p.key = ID.test(d.i) ? d.i : id; p.u = ID.test(d.u) ? d.u : null; p.t = Number.isFinite(d.t) ? d.t : 0; p.where = d.p === 0 ? 0 : 1; p.name = cleanName(d.n); p.raw = d.d; p.last = d; if (this.out(p)) return; const now = performance.now(), [n, k] = Array.isArray(d.s) ? d.s : [];
    if (p.said === null) p.said = n; else if (n !== p.said) { p.said = n; if (Number.isInteger(k) && LINES[k] && p.e && now - p.sayT > 900) { p.sayT = now; this.s?.say(p.e, LINES[k]); this.app.snd.ui('tap'); } }
    if (!p.nodded && Array.isArray(d.r) && d.r.slice(0, 60).includes(this.me)) { p.nodded = true; this.owed.push(p.name); }
    if (typeof d.l === 'string' && d.l !== p.code && (!p.ok || now - p.lookT > 4000)) {
      p.code = d.l; p.lookT = now; const c = await readCar(d.l, this.kind === 'open', store.opt.plain); if (this.P.get(id) !== p || p.code !== d.l) return; p.car = c?.id ?? 'ae86'; p.setup = c?.setup ?? stockSetup(CAR.ae86); const first = !p.ok; p.ok = true; if (p.e) { this.s?.drop(p.e); p.e = null; } this.spawn(p, first);
    }
    if (typeof d.w === 'string' && d.w.length < 1200 && d.w !== (p.worn ?? '')) { p.worn = d.w; if (p.ok) this.bend(p); }
    if (p.ok) this.deal(p, p.raw); this.s?.hud.count();
  }
  move(id, f) {
    const p = this.P.get(id); if (!p || !numbers(f, 8, 24)) return; const now = performance.now(), t = f[1], B = p.buf, z = B[B.length - 1]; p.seen = now; if (f[0]) { if (this.duel?.p === p) this.duel.feed?.(f, now); return; } if (f.length < 12) return; if (z && t < z.t - 3000) { B.length = 0; p.off = null; } else if (z && t <= z.t) return;
    // The quickest message so far shows how far apart the two clocks are; the slower ones show how uneven the line is.
    const o = now - t; p.slow = p.off != null && o - p.off > 450 ? (p.slow ?? 0) + 1 : 0; p.off = p.off == null || p.slow > 14 ? o : Math.min(p.off + 0.5, o); if (p.slow > 14) p.slow = p.late = 0; p.late = Math.max(p.late * 0.996, Math.min(400, o - p.off)); const psi = f[4] / 1000, vx = clamp(f[5] / 100, -60, 130), vy = clamp(f[6] / 100, -60, 60), s = Math.sin(psi), c = Math.cos(psi);
    B.push({ t, x: clamp(f[2] / 100, -60, 60), z: clamp(f[3] / 100, -90, 90), psi, vx, vy, wx: s * vx + c * vy, wz: c * vx - s * vy, r: clamp(f[7] / 1000, -9, 9), d: clamp(f[8] / 100, -1.2, 1.2), rpm: clamp(f[9] * 20, 0, 12000), slip: clamp(f[10] / 10, 0, 40), f: f[11], lie: Net.lie(f, 12), ...(f.length === 13 ? readPose(f[12]) : null) }); if (B.length > 40) B.shift();
  }
  // Height and stance of a tumbling car out of a message, or null.
  static lie(f, i) { if (f.length < i + 5) return null; const q = f.slice(i + 1, i + 5).map((v) => v / 1000), l = Math.hypot(...q); return l > 0.5 && l < 2 ? { y: clamp(f[i] / 100, -200, 400), q: q.map((v) => v / l) } : null; }
  lose(id, quiet) { const p = this.P.get(id); if (!p) return; this.P.delete(id); if (p.e) { this.s?.drop(p.e); p.e = null; if (!quiet && !this.out(p)) this.s?.hud.say(`${p.name} drives off`, 2); } if (this.duel?.p === p) this.dropped(); this.s?.hud?.count(); }

  // ---------- their cars in our lot ----------
  enter(s) { this.s = s; this.where1 = 0; this.worn = ''; this.push(); for (const p of this.P.values()) { p.e = null; this.spawn(p); } s.hud.count(); this.sorry(); }
  exit(s) { if (this.s !== s) return; this.s = null; this.where1 = 1; this.worn = ''; for (const p of this.P.values()) p.e = null; this.push(); }
  // Cars are built one at a time, so nobody's arrival stops the picture for long.
  spawn(p, first) {
    const s = this.s, ok = () => this.s === s && this.P.get(p.id) === p && !this.out(p) && !p.e; if (!s || !p.ok || !ok()) return; const code = p.code;
    this.line = this.line.then(async () => { if (!ok() || p.code !== code) return; const e = await s.addCar({ name: p.name, id: p.car, setup: p.setup, net: true, id2: p.key, away: true }); if (!ok() || p.code !== code) { s.scrap(e); return; } p.e = e; e.nod = this.nods.includes(p.key); s.join(e); if (p.worn) this.bend(p); if (first) s.hud.say(`${p.name} rolls in`, 2); }).catch((x) => { console.warn('car of another player', x?.message); if (ok() && (p.tries = (p.tries ?? 0) + 1) < 4) setTimeout(() => this.spawn(p), 6000); });
  }
  frame(s, dt) {
    const now = performance.now(); for (const p of this.P.values()) { const e = p.e; if (!e) continue; const away = p.where !== 0 || !p.buf.length || now - p.seen > 9000; if (away !== e.away) { e.away = away; e.trail.w = [{}, {}, {}, {}]; if (away) { s.quiet(e); if (s.eye?.e === e) s.look(null); } s.hud.count(); } if (!away) this.follow(p, e, now, dt); }
    while (this.owed.length) s.praise(this.owed.shift());
    if (!this.w) return; this.wear(s); const f = this.state(s), L = this.was, moved = !L || L[11] !== f[11] || L[12] !== f[12] || Math.abs(L[9] - f[9]) > 12 || Math.abs(L[2] - f[2]) + Math.abs(L[3] - f[3]) + Math.abs(L[4] - f[4]) > 3 || Math.abs(L[8] - f[8]) > 6; if (moved) this.busy = now + 600; if (now - this.sent < (now < (this.busy ?? 0) ? 1000 / HZ[how()] - 4 : 1500)) return; this.was = f; this.send(f);
  }
  // Puts a car where its driver was a moment ago, gliding between the last positions we were told. When a message is late the car
  // goes on as before, and then moves over to where it belongs without a jump.
  follow(p, e, now, dt) {
    const c = e.car, B = p.buf, want = clamp(1000 / HZ[how()] + p.late * 1.1 + 15, 80, 420); p.lag = p.lag == null ? want : damp(p.lag, want, want > p.lag ? 2.5 : 0.4, dt); const T = now - p.off - p.lag; while (B.length > 2 && B[1].t <= T) B.shift(); let a = B[0], b = B[1], x, z, psi, vx, vy, r, u = 0, cut = false, late = false;
    if (b && T >= b.t) { a = b; b = null; } if (b && T > a.t) {
      const h = (b.t - a.t) / 1000, dx = b.x - a.x, dz = b.z - a.z; u = (T - a.t) / (b.t - a.t); cut = Math.hypot(dx, dz) > 4 + (Math.abs(a.vx) + Math.abs(b.vx)) * h; const u2 = u * u, u3 = u2 * u, A = 2 * u3 - 3 * u2 + 1, C = -2 * u3 + 3 * u2, H = cut || h > 0.6 ? 0 : h, m = (u3 - 2 * u2 + u) * H, n = (u3 - u2) * H, turn = wrapPi(b.psi - a.psi);
      if (cut) { x = a.x; z = a.z; psi = a.psi; } else { x = A * a.x + C * b.x + m * a.wx + n * b.wx; z = A * a.z + C * b.z + m * a.wz + n * b.wz; psi = a.psi + C * turn + m * a.r + n * b.r; } vx = lerp(a.vx, b.vx, u); vy = lerp(a.vy, b.vy, u); r = lerp(a.r, b.r, u);
    } else { late = true; const s = clamp(T - a.t, 0, 260) / 1000, k = T - a.t > 700 ? 0 : 1; x = a.x + a.wx * s; z = a.z + a.wz * s; psi = a.psi + a.r * s; vx = a.vx * k; vy = a.vy * k; r = a.r * k; b = null; }
    const q = b ?? a, mid = (k) => (b ? lerp(a[k], b[k], u) : a[k]), f = (u < 0.5 ? a : q).f | 0; const G = p.go, E = p.err ??= [0, 0, 0], on = late && T - a.t < 260;
    if (G?.late) { E[0] += G.x + G.wx * dt - x; E[1] += G.z + G.wz * dt - z; E[2] += wrapPi(G.psi + G.r * dt - psi); } if (cut || Math.hypot(E[0], E[1]) > 5) E.fill(0); p.go = { late, x, z, psi, wx: on ? a.wx : 0, wz: on ? a.wz : 0, r: on ? a.r : 0 }; const q8 = Math.exp(-7 * dt); for (let i = 0; i < 3; i++) E[i] *= q8; x += E[0]; z += E[1]; psi += E[2];
    if (Math.hypot(x - c.x, z - c.z) > 3 + Math.abs(vx) * 0.3) e.trail.w = [{}, {}, {}, {}]; ride(c, x, z, psi, { vx, vy, r, d: mid('d'), rpm: mid('rpm'), slip: mid('slip'), f, ...(a.ln == null || q.ln == null ? null : { ln: mid('ln'), up: mid('up'), dn: (u < 0.5 ? a : q).dn }) }, dt); tumble(e, a.lie, b?.lie, u); e.flash = !!(f & FLAG.flash); this.s.toot(e, !!(f & FLAG.horn));
  }
  // Whether somebody stands there, even if their car has not been built yet.
  taken(x, z, r) { for (const p of this.P.values()) { const b = p.buf[p.buf.length - 1]; if (b && p.where === 0 && Math.hypot(b.x - x, b.z - z) < r) return true; } return false; }

  // ---------- being nice, or not wanting to see somebody ----------
  speak(i) { this.said = [this.said[0] + 1, i]; this.push(); }
  respect(e) { if (!this.nods.includes(e.id2)) { this.nods = [...this.nods, e.id2].slice(-40); this.push(); } }
  idOf(key) { return [...this.P.values()].find((p) => p.key === key)?.u ?? null; }
  // Blocked players are gone for good, hidden ones until we leave. Either way they are looked at afresh if they become visible again.
  block(key) { const p = [...this.P.values()].find((q) => q.key === key); if (p?.u) { block(p.u, p.name); this.hide(key); } else this.mute(key); }
  mute(key) { this.muted.add(key); this.hide(key); }
  hide(key) { for (const p of this.P.values()) if (p.key === key) { if (p.e) this.s?.drop(p.e); p.e = null; p.ok = false; p.code = null; } if (this.duel?.p.key === key) this.cancel(); this.s?.hud.count(); }
  unmute() { this.muted.clear(); for (const p of this.P.values()) { p.said = null; if (p.ok) this.spawn(p); else if (p.last) this.hear(p.id, p.last); } this.s?.hud.count(); }

  // ---------- races ----------
  // Both sides show their part of the deal and read the other's: ask, yes (or no), go. After that: ready, and the finish.
  ask(e, o) {
    const p = [...this.P.values()].find((q) => q.key === e.id2); if (!p || !this.w) return false; this.cancel(); const k = tag(8), sd = int(Math.random() * 1e9, 0, 1e9); this.duel = { k, p, by: 'me', st: 'ask', o: { ...o, sd }, mine: { k, to: p.key, a: 'ask', ...o, sd }, at: performance.now() }; clearTimeout(this.dt); this.dt = setTimeout(() => { if (this.duel?.k === k && this.duel.st === 'ask') { this.cancel(); this.s?.hud.say(`${p.name} does not answer`, 2.5); } }, 25000); this.push(); this.s?.hud.deal(); return true;
  }
  answer(yes) {
    const D = this.duel; if (D?.st !== 'asked') return; clearTimeout(this.dt); this.passed.add(D.k); if (!yes) { D.st = 'no'; D.mine = { k: D.k, to: D.p.key, a: 'no' }; this.push(); this.s?.hud.deal(); setTimeout(() => { if (this.duel === D) this.cancel(); }, 3000); return; }
    D.st = 'yes'; D.mine = { k: D.k, to: D.p.key, a: 'yes' }; this.push(); this.s?.hud.deal(); this.dt = setTimeout(() => { if (this.duel === D && D.st === 'yes') { this.cancel(); this.s?.hud.say(`${D.p.name} has gone`, 2.5); } }, 9000);
  }
  cancel() { clearTimeout(this.dt); if (!this.duel) return; this.duel = null; this.push(); this.s?.hud.deal(); }
  dropped() { const D = this.duel; if (D.st === 'go') { D.left = true; D.on?.(); return; } this.cancel(); if (D.st !== 'no') this.s?.hud.say(D.by === 'me' ? `${D.p.name} has gone` : `${D.p.name} changed their mind`, 2.5); }
  // Reads the other side's part. Returns anything that makes no sense as null.
  static read(d) {
    if (!d || typeof d !== 'object' || !ID.test(d.k) || !ID.test(d.to) || !['ask', 'yes', 'no', 'go'].includes(d.a)) return null; const o = { k: d.k, to: d.to, a: d.a, rd: d.rd ? 1 : 0 }; if (d.a === 'ask') { if (!['drag', 'race'].includes(d.m) || (d.m === 'race' && (!Object.hasOwn(trackById, d.tr) || trackById[d.tr].open || trackById[d.tr].lot))) return null; o.o = { m: d.m, tr: d.m === 'race' ? d.tr : 'strip', la: int(d.la, 1, 5, 2), sd: int(d.sd, 0, 1e9) }; }
    const f = d.f; if (f && typeof f === 'object') o.f = { t: int(f.t, 0, 9e6), rt: int(f.rt, 0, 6e4), et: int(f.et, 0, 2e5), v: int(f.v, 0, 2e5), foul: f.foul ? 1 : 0, at: (Array.isArray(f.at) ? f.at : []).slice(0, 8).map((v) => int(v, 0, 2e5)) }; return o;
  }
  deal(p, raw) {
    const d = Net.read(raw), D = this.duel, us = d && d.to === this.me;
    if (D && D.p === p) {
      if (us && d.k === D.k) { D.their = d; if (D.st === 'ask' && d.a === 'yes') { clearTimeout(this.dt); D.st = 'go'; D.mine = { ...D.mine, a: 'go' }; this.push(); this.start(); } else if (D.st === 'ask' && d.a === 'no') { this.cancel(); this.s?.hud.say(`${p.name}: not now`, 2.5); } else if (D.st === 'yes' && d.a === 'go') { clearTimeout(this.dt); D.st = 'go'; this.start(); } else if (D.st === 'go') D.on?.(); return; }
      // Both asked at the same moment: the lower name tag decides whose question counts.
      if (us && d.a === 'ask' && D.st === 'ask') { if (p.key < this.me) { this.duel = { k: d.k, p, by: 'them', st: 'asked', o: d.o, their: d }; this.answer(true); } return; } if (D.their) this.dropped(); return;
    }
    if (us && d.a === 'ask' && !this.passed.has(d.k)) { if (D || !this.s) return; const N = this.duel = { k: d.k, p, by: 'them', st: 'asked', o: d.o, their: d, mine: 0 }; clearTimeout(this.dt); this.dt = setTimeout(() => { if (this.duel === N && N.st === 'asked') this.answer(false); }, 22000); this.s.hud.deal(); this.app.snd.ui('count'); }
  }
  start() { const D = this.duel; D.mine = { ...D.mine, a: 'go' }; this.s?.hud.deal(); this.app.duel(D); }
  // Tells the other driver something about the race: ready, or finished.
  tell(o) { const D = this.duel; if (!D) return; D.mine = { ...D.mine, ...o }; this.push(); }
}
