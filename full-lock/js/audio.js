// All sound is synthesised here: engines are rendered into loops from their firing order, effects are shaped noise. Music comes from tools/songs.js.
import { clamp, lerp, smooth, rng, TAU } from './util.js';

const SR = 32000;
// Runs f over a loop twice so filters settle and the ends meet.
const settle = (n, f) => { for (let p = 0; p < 2; p++) for (let i = 0; i < n; i++) f(i, p); };

// One engine note at a fixed speed. Every cylinder adds a pressure pulse, then the pipes ring.
export function renderEngine(e, rpm, load, sr = SR) {
  const N = e.rotary ? 4 : e.cyl, cyc = 120 / rpm, K = Math.max(3, Math.ceil(0.62 / cyc)), n = Math.round(K * cyc * sr), x = new Float32Array(n), r = rng(Math.round(rpm) + N * 97 + load * 13), big = clamp((e.nm - 150) / 700, 0, 1);
  const bank = e.cross ? [0, 1, 0, 0, 1, 0, 1, 1] : null, amp = Array.from({ length: N }, () => 1 + (r() - 0.5) * (e.cross ? 0.34 : N > 8 ? 0.12 : 0.24)), t0 = lerp(0.00022, 0.0005, big) * (e.rotary ? 0.6 : 1), t1 = lerp(0.0011, 0.0023, big) * (load ? 1 : 1.35) * (e.rotary ? 0.75 : 1), rough = (load ? 0.75 : 0.45) * (e.rotary ? 1.5 : 1); let ns = 0;
  for (let k = 0; k < K; k++) for (let c = 0; c < N; c++) {
    const b = bank ? bank[c % 8] : 0, a = amp[c] * (1 + (r() - 0.5) * (load ? 0.12 : 0.4)) * (b ? 0.7 : 1), at = ((k + (c + (r() - 0.5) * 0.03) / N) * cyc + b * 0.0013) * sr, L = Math.min(n, Math.round(t1 * 7 * sr));
    for (let i = 0; i < L; i++) { const t = i / sr, v = (1 - Math.exp(-t / t0)) * Math.exp(-t / t1); ns += ((r() - 0.5) * 2 - ns) * 0.2; x[(Math.floor(at) + i + n) % n] += a * v * (1 + ns * rough); }
  }
  let m = 0; for (let i = 0; i < n; i++) m += x[i]; m /= n; for (let i = 0; i < n; i++) x[i] -= m;
  // exhaust: two pipes with soft reflections, then the resonances that give each engine its voice
  const pipe = (d, fb, cut, mixv) => { const D = Math.max(2, Math.round(d * sr)), y = new Float32Array(n); let lp = 0; settle(n, (i) => { lp += (y[(i - D + n) % n] - lp) * cut; y[i] = x[i] + lp * fb; }); for (let i = 0; i < n; i++) x[i] = lerp(x[i], y[i], mixv); };
  pipe(lerp(0.0042, 0.0078, big), -0.52, 0.55, 0.8); pipe(lerp(0.0021, 0.0033, big), 0.42, 0.7, 0.55);
  const peak = (f, q, g) => { const w = TAU * f / sr, al = Math.sin(w) / (2 * q), A = Math.pow(10, g / 40), a0 = 1 + al / A, b0 = (1 + al * A) / a0, b1 = -2 * Math.cos(w) / a0, b2 = (1 - al * A) / a0, a2 = (1 - al / A) / a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const o = new Float32Array(n); settle(n, (i) => { const v = b0 * x[i] + b1 * x1 + b2 * x2 - b1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; o[i] = v; }); x.set(o); };
  const scream = clamp((e.red - 6800) / 2200, 0, 1) * (N >= 6 ? 1 : 0.6); peak(lerp(150, 85, big), 1.1, 3.5); peak(lerp(480, 340, big), 1.5, load ? 7 : 2); peak(lerp(900, 1500, scream), 1.8, lerp(1, 9, scream) * load); if (e.rotary) { peak(620, 2.2, 7); peak(2300, 1.5, 5); }
  const lp = (f) => { const k = 1 - Math.exp(-TAU * f / sr); let s = 0; settle(n, (i, p) => { s += (x[i] - s) * k; if (p) x[i] = s; }); }; const cut = load ? lerp(3000, 6000, scream) * (e.rotary ? 1.4 : 1) : 1300; lp(cut); lp(cut * 1.6);
  let rms = 0; for (let i = 0; i < n; i++) rms += x[i] * x[i]; rms = Math.sqrt(rms / n) || 1; const g = (load ? 0.62 : 0.4) / rms; for (let i = 0; i < n; i++) x[i] = Math.tanh(x[i] * g * (load ? 2.3 : 1.1)) * (load ? 0.6 : 0.72); return x;
}

// Loop lengths in seconds. The files carry a little of the loop before and after it, so the seam is inaudible.
export const SONGS = { menu: 64 * 60 / 102, race: 64 * 60 / 155, drift: 64 * 60 / 138 };

const LAY = [0.17, 0.34, 0.58, 0.88], OFF = [0.3, 0.7];

class Engine {
  constructor(A, e, { rival = false, loud = 0 } = {}) {
    const c = A.ctx; this.A = A; this.e = e; this.out = c.createGain(); this.out.gain.value = 0; this.pan = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 3000; this.lp.connect(this.out); this.out.connect(this.pan); this.pan.connect(A.bus.engine); this.loud = loud; this.rival = rival; this.src = [];
    const lay = rival ? [LAY[1], LAY[3]] : LAY, add = (f, load) => { const b = A.loop(`${e.name}${f}${load}`, () => renderEngine(e, f * e.red, load)), s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(this.lp); s.start(0, Math.random() * b.duration); this.src.push({ s, g, rpm: f * e.red, load, f }); };
    for (const f of lay) add(f, 1); if (!rival) for (const f of OFF) add(f, 0);
    if (!rival && (e.turbo || e.blower)) { this.wh = c.createOscillator(); this.wh.type = e.blower ? 'sawtooth' : 'sine'; this.wg = c.createGain(); this.wg.gain.value = 0; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = e.blower ? 3 : 1; bp.frequency.value = 2600; this.wbp = bp; this.wh.connect(bp); bp.connect(this.wg); this.wg.connect(this.pan); this.wh.start(); }
  }
  set(car, gain = 1, pan = 0, dop = 1) {
    const c = this.A.ctx, t = c.currentTime, k = 0.035, red = this.e.red, sc = red / car.d.red, rpm = clamp(car.rpm * sc, red * 0.09, red * 1.06), gas = car.limiter ? 0.15 : car.shiftT > 0 ? 0.1 : clamp(car.in.gas, 0, 1), on = lerp(0.24, 1, gas), u = rpm / red, W = (list, L) => { let i = 0; while (i < list.length - 1 && u > list[i + 1].f) i++; const a = list[i], b = list[i + 1]; for (const s of list) s.w = 0; if (!b || u < a.f) a.w = 1; else { const m = smooth(0, 1, (u - a.f) / (b.f - a.f)); a.w = Math.cos(m * Math.PI / 2); b.w = Math.sin(m * Math.PI / 2); } for (const s of list) { s.g.gain.setTargetAtTime(s.w * L, t, k); s.s.playbackRate.setTargetAtTime(clamp(rpm / s.rpm * dop, 0.25, 4), t, 0.02); } };
    W(this.src.filter((s) => s.load), on); if (!this.rival) W(this.src.filter((s) => !s.load), (1 - gas) * 0.8);
    this.lp.frequency.setTargetAtTime(lerp(900, 5200, gas) * lerp(0.75, 1.5, u) * (1 + this.loud * 0.22), t, 0.05); this.out.gain.setTargetAtTime(gain * lerp(0.42, 0.9, u) * lerp(0.62, 1, gas) * (1 + this.loud * 0.12), t, 0.05); if (this.pan.pan) this.pan.pan.setTargetAtTime(clamp(pan, -1, 1), t, 0.05);
    if (this.wh) { const f = this.e.blower ? rpm / 60 * 9.6 : 2200 + car.boost * 4600 + u * 900; this.wh.frequency.setTargetAtTime(f, t, 0.05); this.wbp.frequency.setTargetAtTime(this.e.blower ? f * 1.5 : f, t, 0.05); this.wg.gain.setTargetAtTime(gain * (this.e.blower ? 0.075 * gas * u : 0.03 * car.boost * car.boost * gas), t, 0.06); }
  }
  stop() { const t = this.A.ctx.currentTime; this.out.gain.setTargetAtTime(0, t, 0.05); this.wg?.gain.setTargetAtTime(0, t, 0.05); for (const s of this.src) s.s.stop(t + 0.3); this.wh?.stop(t + 0.3); setTimeout(() => this.pan.disconnect(), 500); }
}

export class Sound {
  constructor(vol = {}) { this.vol = { master: 0.9, engine: 0.8, fx: 0.8, music: 0.5, ...vol }; this.cache = {}; this.ctx = null; this.songs = {}; this.want = null; this.engines = new Set(); }
  // Browsers only allow sound after a tap, so this is called from the first one.
  unlock() {
    if (!this.ctx) { const C = window.AudioContext ?? window.webkitAudioContext; if (!C) return; try { this.ctx = new C({ latencyHint: 'interactive' }); } catch { return; } const c = this.ctx, lim = c.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 6; lim.attack.value = 0.003; lim.release.value = 0.18; this.master = c.createGain(); this.master.connect(lim); lim.connect(c.destination); this.bus = {}; for (const k of ['engine', 'fx', 'music']) { this.bus[k] = c.createGain(); this.bus[k].connect(this.master); } this.setVol(); this.build(); if (this.want) this.music(this.want); }
    if (this.ctx.state !== 'running') this.ctx.resume?.().catch(() => {});
  }
  suspend(on) { if (!this.ctx) return; if (on) this.ctx.suspend?.().catch(() => {}); else this.ctx.resume?.().catch(() => {}); }
  setVol(v) { Object.assign(this.vol, v); if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(this.vol.master, t, 0.05); for (const k of ['engine', 'fx', 'music']) this.bus[k].gain.setTargetAtTime(this.vol[k] * { engine: 0.55, fx: 0.8, music: 0.62 }[k], t, 0.05); }
  buf(x, sr = SR) { const b = this.ctx.createBuffer(1, x.length, sr); b.getChannelData(0).set(x); return b; }
  loop(key, make) { return this.cache[key] ??= this.buf(make()); }

  build() {
    const r = rng(77), noise = (s, f) => { const n = Math.round(s * SR), x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = f(i / SR, i); return x; }, weld = (x, s = 0.25) => { const k = Math.round(s * SR), n = x.length - k, o = x.slice(0, n); for (let i = 0; i < k; i++) { const u = i / k; o[i] = x[i] * Math.sqrt(u) + x[n + i] * Math.sqrt(1 - u); } return o; }, norm = (x, g) => { let m = 1e-6; for (const v of x) m = Math.max(m, Math.abs(v)); for (let i = 0; i < x.length; i++) x[i] *= g / m; return x; };
    // squeal: noise through three wandering resonances
    { const n = Math.round(2.4 * SR), x = new Float32Array(n), F = [[760, 0.992, 1], [1130, 0.9935, 0.85], [1690, 0.991, 0.5], [2450, 0.985, 0.22]]; for (const [f, rr, g] of F) { let y1 = 0, y2 = 0, ph = r() * 9; for (let i = 0; i < n; i++) { const t = i / SR, w = TAU * f * (1 + 0.035 * Math.sin(t * 7.3 + ph) + 0.02 * Math.sin(t * 17 + ph * 2)) / SR, y = (r() * 2 - 1) * (1 - rr) + 2 * rr * Math.cos(w) * y1 - rr * rr * y2; y2 = y1; y1 = y; x[i] += y * g; } } this.cache.squeal = this.buf(norm(weld(x), 0.7)); }
    { let a = 0, b = 0; this.cache.wind = this.buf(norm(weld(noise(2.2, () => { const w = r() * 2 - 1; a += (w - a) * 0.12; b += (a - b) * 0.12; return b + a * 0.25; })), 0.8)); }
    { let a = 0, c = 0; this.cache.dirt = this.buf(norm(weld(noise(1.6, () => { a += ((r() * 2 - 1) - a) * 0.3; if (r() < 0.004) c = 1; c *= 0.988; return a * 0.5 + (r() * 2 - 1) * c; })), 0.8)); }
    { let a = 0; this.cache.hiss = this.buf(norm(weld(noise(1.2, () => { const w = r() * 2 - 1; a += (w - a) * 0.6; return w - a * 0.6; })), 0.7)); }
    // hits: a thump, some rattle and bent metal
    this.cache.crash = this.buf(norm(noise(0.9, (t) => Math.sin(TAU * (62 * t + 14 * (1 - Math.exp(-t * 18)))) * Math.exp(-t * 11) * 1.2 + (r() * 2 - 1) * Math.exp(-t * 15) * 0.9 + [523, 811, 1287, 1974, 3110].reduce((s, f, i) => s + Math.sin(TAU * f * t * (1 + 0.004 * Math.sin(t * 60))) * Math.exp(-t * (9 + i * 4)) * 0.16, 0) + (r() < 0.02 * Math.exp(-t * 4) ? (r() - 0.5) * 1.4 : 0)), 0.95));
    this.cache.thud = this.buf(norm(noise(0.35, (t) => Math.sin(TAU * (75 * t + 8 * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 17) + (r() * 2 - 1) * Math.exp(-t * 40) * 0.5), 0.8));
    // blow-off valve: air rush with a flutter
    { let a = 0, b = 0; this.cache.bov = this.buf(norm(noise(0.55, (t) => { const w = r() * 2 - 1, k = lerp(0.75, 0.3, clamp(t * 3, 0, 1)); a += (w - a) * k; b += (a - b) * 0.08; const fl = t > 0.12 ? 0.55 + 0.45 * Math.sign(Math.sin(TAU * 24 * t)) : 1; return (a - b) * (1 - Math.exp(-t * 160)) * Math.exp(-t * 6.5) * fl; }), 0.8)); }
    { let a = 0; this.cache.pop = this.buf(norm(noise(0.22, (t) => { a += ((r() * 2 - 1) - a) * 0.35; return a * Math.exp(-t * 34) * 1.6 + Math.sin(TAU * (95 * t + 5 * (1 - Math.exp(-t * 50)))) * Math.exp(-t * 26); }), 0.95)); }
    this.cache.clunk = this.buf(norm(noise(0.12, (t) => (r() * 2 - 1) * Math.exp(-t * 90) * 0.8 + Math.sin(TAU * 170 * t) * Math.exp(-t * 48) + Math.sin(TAU * 1450 * t) * Math.exp(-t * 80) * 0.3), 0.7));
    { let a = 0; this.cache.crowd = this.buf(norm(weld(noise(3, (t) => { a += ((r() * 2 - 1) - a) * 0.18; return a * (0.75 + 0.25 * Math.sin(t * 5.1) * Math.sin(t * 2.3)); }), 0.5), 0.7)); }
    const c = this.ctx, bed = (key) => { const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); s.buffer = this.cache[key]; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(p); p.connect(this.bus.fx); s.start(); return { s, g, p }; }; this.beds = { sqR: bed('squeal'), sqF: bed('squeal'), wind: bed('wind'), dirt: bed('dirt'), nos: bed('hiss'), rv: bed('squeal') };
  }
  // One-shot from the cache. rate and gain vary each hit.
  hit(key, gain = 1, rate = 1, pan = 0, bus = 'fx') { const c = this.ctx; if (!c || !this.cache[key]) return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = this.cache[key]; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g); if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(this.bus[bus]); } else g.connect(this.bus[bus]); s.start(); }
  tone(f, d = 0.09, { type = 'square', gain = 0.12, to = f, at = 0 } = {}) { const c = this.ctx; if (!c) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0006, t + d); o.connect(g); g.connect(this.bus.fx); o.start(t); o.stop(t + d + 0.02); }
  ui(k = 'tap') { ({ tap: () => this.tone(880, 0.05, { gain: 0.06, to: 1240 }), back: () => this.tone(760, 0.06, { gain: 0.06, to: 480 }), no: () => { this.tone(210, 0.1, { gain: 0.1 }); this.tone(170, 0.14, { gain: 0.1, at: 0.09 }); }, buy: () => { [784, 988, 1319].forEach((f, i) => this.tone(f, 0.16, { type: 'triangle', gain: 0.2, at: i * 0.07 })); this.hit('clunk', 0.7, 0.8); }, fit: () => { this.hit('clunk', 0.9, 0.9); this.hit('clunk', 0.6, 1.4); }, win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.32, { type: 'triangle', gain: 0.2, at: i * 0.09 })), lose: () => [392, 330, 262].forEach((f, i) => this.tone(f, 0.3, { type: 'triangle', gain: 0.17, at: i * 0.14 })), count: () => this.tone(520, 0.22, { gain: 0.14 }), go: () => this.tone(1040, 0.55, { gain: 0.16 }), good: () => { this.tone(1175, 0.1, { type: 'triangle', gain: 0.16 }); this.tone(1568, 0.18, { type: 'triangle', gain: 0.16, at: 0.07 }); }, bad: () => this.tone(180, 0.2, { gain: 0.09, to: 110 }), spray: () => this.hit('hiss', 0.16, 1.2) })[k]?.(); }

  engine(e, o) { if (!this.ctx) return null; const x = new Engine(this, e, o); this.engines.add(x); return x; }
  // Continuous sounds of the player's car. rv: the nearest other car's slide and pan.
  drive(car, dt, { snow = false, wall = 0, rv = null } = {}) {
    if (!this.ctx) return; const t = this.ctx.currentTime, B = this.beds, set = (b, g, r, p) => { b.g.gain.setTargetAtTime(g, t, 0.05); b.s.playbackRate.setTargetAtTime(r, t, 0.08); if (p != null && b.p.pan) b.p.pan.setTargetAtTime(p, t, 0.08); }, sp = car.speed, dry = car.off || snow ? 0.06 : 1;
    const a = clamp((car.slipR - 1.6) / 7, 0, 1) * clamp(sp / 4 + Math.abs(car.wr) / 20, 0, 1) * dry, f = clamp((car.slipF - 2.4) / 6, 0, 1) * clamp(sp / 8, 0, 1) * dry;
    set(B.sqR, 0.34 * Math.pow(a, 0.8), clamp(0.78 + sp * 0.007 + a * 0.12, 0.7, 1.35)); set(B.sqF, 0.2 * f, clamp(0.95 + sp * 0.006, 0.8, 1.5)); set(B.wind, clamp(sp * sp / 3600, 0, 0.7) * 0.8 + clamp(sp / 60, 0, 0.12), 0.7 + sp * 0.012); set(B.dirt, car.off || snow ? clamp(sp / 26, 0, 1) * (snow ? 0.22 : 0.5) : 0, 0.7 + sp * 0.02); set(B.nos, car.nosOn ? 0.22 : 0, 1.1); set(B.rv, rv ? rv.g * 0.2 : 0, 0.95, rv?.pan);
    if (car.bov > 0) { this.hit('bov', 0.42 * car.bov, 0.9 + Math.random() * 0.25); car.bov = 0; } if (car.shifted) { this.hit('clunk', 0.28, car.shifted > 0 ? 1 : 0.85); car.shifted = 0; }
  }
  bang(p = 1) { this.hit('pop', 0.6 * p, 0.8 + Math.random() * 0.5); }
  crash(v, pan = 0) { if (v < 1.2) return; const g = clamp(v / 11, 0.12, 1); if (v > 4) this.hit('crash', g, 0.8 + Math.random() * 0.35, pan); this.hit('thud', g * 0.9, 0.8 + Math.random() * 0.3, pan); }
  quiet() { if (!this.ctx) return; for (const b of Object.values(this.beds)) b.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08); for (const e of this.engines) e.stop(); this.engines.clear(); }

  // ---------- music ----------
  async music(id) {
    this.want = id; if (!this.ctx) return; if (this.now?.id === id) return; const c = this.ctx, t = c.currentTime; if (this.now) { const o = this.now; o.g.gain.cancelScheduledValues(t); o.g.gain.setTargetAtTime(0, t, 0.35); o.s?.stop(t + 1.6); this.now = null; } if (!id || this.vol.music <= 0) return;
    const b = this.songs[id] ??= fetch(new URL(`../audio/${id}.mp3`, import.meta.url)).then((r) => (r.ok ? r.arrayBuffer() : null)).then((d) => d && c.decodeAudioData(d)).catch(() => null), buf = await b; if (!buf) delete this.songs[id]; if (this.want !== id || !buf || this.now?.id === id) return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = buf; s.loop = true; s.loopStart = 0.2; s.loopEnd = 0.2 + SONGS[id]; g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(1, c.currentTime + 0.6); s.connect(g); g.connect(this.bus.music); s.start(0, 0.2); this.now = { id, s, g };
  }
}
