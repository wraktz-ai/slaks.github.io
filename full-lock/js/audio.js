// Engines, tyres, crashes, crowds and songs are recordings: js/sounds.js says where each one sits, CREDITS.md who made it.
// The engine drawn from maths at the top only fills in when a recording cannot be loaded.
import { bytes, clamp, lerp, smooth, rng, TAU } from './util.js';
import { WRECK, ENG, FX, AMB, SONGS, RADIO } from './sounds.js';
import { ENGINES } from './physics.js';

const SR = 32000, wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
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
  let rms = 0; for (let i = 0; i < n; i++) rms += x[i] * x[i]; rms = Math.sqrt(rms / n) || 1; const g = (load ? 0.62 : 0.4) / rms; for (let i = 0; i < n; i++) x[i] = Math.tanh(x[i] * g * (load ? 2.3 : 1.1)) * (load ? 0.22 : 0.24); return x;
}

class Engine {
  // loud, turbo, gears: levels of the exhaust, turbo and gearbox parts. A rival gets a lighter version.
  constructor(A, e, { rival = false, loud = 0, turbo = 0, gears = 0 } = {}) {
    const c = A.ctx, G = (v = 1) => { const g = c.createGain(); g.gain.value = v; return g; }, F = (type, f, q) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; return b; };
    Object.assign(this, { A, e, rival, loud, turbo, src: [], more: [], hot: 0, rpm: 900, inside: false }); this.lp = F('lowpass', 5000); this.low = F('peaking', 130, 0.8); this.low.gain.value = loud * 0.9; this.mid = F('peaking', 1150, 0.5); this.mid.gain.value = 4 - (e.hush ?? 0) * 7; this.cut = G(); this.out = G(0); this.pan = c.createStereoPanner ? c.createStereoPanner() : G();
    this.lp.connect(this.low); this.low.connect(this.mid); this.mid.connect(this.cut); this.cut.connect(this.out); this.out.connect(this.pan); this.pan.connect(A.bus.engine);
    const osc = (type, to) => { const o = c.createOscillator(); o.type = type; o.connect(to); o.start(); this.more.push(o); return o; };
    if (!rival) { this.saw = G(0); this.saw.connect(this.cut.gain); osc('square', this.saw).frequency.value = 15.5; } // the limiter chops the sound
    if (!rival && (e.turbo || e.blower)) { this.wg = G(0); this.wbp = F('bandpass', 2600, e.blower ? 2.2 : 0.8); this.wbp.connect(this.wg); this.wg.connect(this.pan); this.wh = osc(e.blower ? 'sawtooth' : 'triangle', this.wbp); if (e.blower) { const g = G(0.5); g.connect(this.wbp); this.wh2 = osc('triangle', g); } }
    if (!rival && gears > 1) { this.gg = G(0); const b = F('bandpass', 900, 1.6); b.connect(this.gg); this.gg.connect(this.pan); this.gb = b; this.go = osc('sawtooth', b); }
    if (!rival && e.turbo) this.air = A.bed('nos', this.pan, F('bandpass', 1800, 1.1));
    const f = A.ready['e_' + e.voice]; if (f) this.real(f); else { A.load(`e_${e.voice}`).then((r) => { if (this.dead) return; const old = this.src; this.src = []; if (r) this.real(r); else if (!old.length) this.synth(); else { this.src = old; return; } for (const s of old) { s.g.gain.setTargetAtTime(0, c.currentTime, 0.06); s.s.stop(c.currentTime + 0.4); } }); if (!rival) setTimeout(() => { if (!this.dead && !this.src.length) this.synth(); }, 2500); }
  }
  layer(buf, rpm, load, at, len, t) { const c = this.A.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = buf; s.loop = true; if (len) { s.loopStart = at; s.loopEnd = at + len; } s.playbackRate.value = this.rpm / rpm; g.gain.value = 0; s.connect(g); g.connect(this.lp); s.start(t, at); this.src.push({ s, g, rpm, load, w: 0 }); }
  // The loops start together and always run at the same share of their own speed, so their cylinders stay in step.
  real({ buf, off }) { const T = ENG[this.e.voice], on = T.filter((q) => q[1]), L = this.rival ? on.filter((q, i) => (on.length - 1 - i) % 2 === 0) : T, t = this.A.ctx.currentTime + 0.03; for (const [rpm, load, at, len] of L) this.layer(buf, rpm, load, off + at, len, t); }
  synth() { const { A, e } = this, t = A.ctx.currentTime + 0.02; for (const [f, load] of this.rival ? [[0.34, 1], [0.88, 1]] : [[0.17, 1], [0.34, 1], [0.58, 1], [0.88, 1], [0.3, 0], [0.7, 0]]) { const b = A.cache[e.id + f + load] ??= A.buf(renderEngine(e, f * e.red, load)); this.layer(b, f * e.red, load, 0, 0, t); } }
  set(car, gain = 1, pan = 0, dop = 1) {
    const c = this.A.ctx, t = c.currentTime, k = 0.03, red = car.d.red, rpm = clamp(car.rpm, 560, red * 1.05), off = car.limiter || car.shiftT > 0, gas = off ? 0.12 : clamp(car.in.gas, 0, 1), u = rpm / red, L = this.loud, q = (this.e.hush ?? 0) * (1 - Math.min(1, L / 2)), go = (p, v, s = k) => p.setTargetAtTime(v, t, s), R = this.rival; this.rpm = rpm;
    const W = (load, g) => { const l = this.src.filter((s) => s.load === load); if (!l.length) return; let i = l.findIndex((s) => s.rpm > rpm); for (const s of l) s.w = 0; if (i === 0) l[0].w = g; else if (i < 0) l.at(-1).w = g; else { const v = (rpm - l[i - 1].rpm) / (l[i].rpm - l[i - 1].rpm); l[i - 1].w = g * Math.pow(1 - v, 0.7); l[i].w = g * Math.pow(v, 0.7); } };
    if (R) W(1, lerp(0.5, 1, gas)); else { W(1, Math.sin(gas * TAU / 4)); W(0, Math.cos(gas * TAU / 4) * 0.8); }
    for (const s of this.src) { go(s.g.gain, s.w); go(s.s.playbackRate, rpm / s.rpm * dop); }
    go(this.lp.frequency, Math.min(18000, lerp(R ? 1500 : 2800, R ? 7000 : 11500, gas) * lerp(0.7, 1.45, u) * (1 + L * 0.12) * (this.inside ? 0.42 : 1) * (1 - q * 0.55)), 0.05); go(this.out.gain, gain * (1 - q * 0.4) * lerp(0.34, 1, Math.pow(clamp(u, 0, 1), 0.85)) * lerp(0.7, 1, gas) * (1 + L * 0.05), 0.045); if (this.pan.pan) go(this.pan.pan, clamp(pan, -1, 1), 0.05);
    if (this.saw) { const h = car.limiter ? 0.46 : 0; go(this.saw.gain, h, 0.012); go(this.cut.gain, 1 - h, 0.012); }
    if (this.wh) { const b = this.e.blower, f = b ? rpm / 60 * 9.6 : 2300 + car.boost * 4300 + u * 1100; go(this.wh.frequency, f, 0.05); if (this.wh2) go(this.wh2.frequency, f * 0.5, 0.05); go(this.wbp.frequency, b ? f * 1.4 : f, 0.05); go(this.wg.gain, gain * (b ? 0.055 * (0.15 + 0.85 * gas) * u * u : (0.011 + 0.006 * this.turbo) * car.boost * car.boost * (0.25 + 0.75 * gas)), 0.06); }
    if (this.air) { go(this.air.g.gain, gain * (0.1 + 0.05 * this.turbo) * car.boost * gas, 0.07); go(this.air.f.frequency, 1100 + car.boost * 2300, 0.07); }
    if (this.go) { const f = 60 + Math.abs(car.vx) * 31; go(this.go.frequency, f, 0.04); go(this.gb.frequency, f * 1.6, 0.04); go(this.gg.gain, gain * 0.03 * (0.35 + 0.65 * gas) * smooth(4, 34, Math.abs(car.vx)), 0.06); }
    // Unburnt fuel crackles when the driver lifts at high revs.
    this.hot = Math.max(this.hot * 0.94, gas * u); if (!off && gas < 0.1 && this.hot > 0.62 && u > 0.5 && gain > 0.2) { this.hot = 0; const n = Math.round(Math.random() * (1.2 + L * 1.7 + (this.e.turbo ? 0.8 : 0))); let at = 0.05; for (let i = 0; i < n; i++) { this.A.hit('pop', gain * (0.1 + Math.random() * 0.16) * (1 + L * 0.25), 0.85 + Math.random() * 0.4, pan, { at }); at += 0.045 + Math.random() * 0.13; } }
  }
  stop() { this.dead = true; const t = this.A.ctx.currentTime; for (const g of [this.out, this.wg, this.gg]) g?.gain.setTargetAtTime(0, t, 0.05); for (const s of this.src) s.s.stop(t + 0.35); for (const o of this.more) o.stop(t + 0.35); this.air?.s.stop(t + 0.35); setTimeout(() => this.pan.disconnect(), 600); }
}

// Per track: how many people are watching, how much of the engine comes back off walls and hills, and after how long.
const PLACE = { lab: [0, 0.2, 0.16], park: [0.5, 0.16, 0.14], minami: [1, 0.14, 0.17], sakura: [0.35, 0.16, 0.13], harbor: [0.35, 0.24, 0.15], neon: [0.4, 0.36, 0.085], canyon: [0.2, 0.3, 0.21], snow: [0.3, 0.07, 0.18], strip: [0.9, 0.15, 0.16], meet: [0.75, 0.3, 0.1], 'roam-day': [0, 0.18, 0.12], 'roam-night': [0, 0.24, 0.1], 'roam-rain': [0, 0.14, 0.12] }, ambient = (id) => 'amb_' + (AMB[id]?.[2] ?? id);
// How many takes there are of each hit.
const TAKES = { smash: 4, panel: 4, glass: 3, clank: 5, pop: 8, crash: 3, bump: 3, shift: 4, chirp: 3, tap: 2, bov: 2, cheer: 2 };

export class Sound {
  constructor(vol = {}) { Object.assign(this, { vol: { master: 0.9, engine: 0.8, fx: 0.8, music: 0.5, ...vol }, cache: {}, files: {}, ready: {}, ctx: null, want: null, engines: new Set(), bags: {}, last: {}, tok: 0, song: null, onSong: null, place: null, now: null }); }
  // Browsers only allow sound after a tap, so this is called from the first one.
  unlock() {
    if (!this.ctx) {
      const C = window.AudioContext ?? window.webkitAudioContext; if (!C) return; try { this.ctx = new C({ latencyHint: 'interactive' }); } catch { return; }
      const c = this.ctx, lim = c.createDynamicsCompressor(); lim.threshold.value = -12; lim.knee.value = 9; lim.ratio.value = 5; lim.attack.value = 0.003; lim.release.value = 0.16; this.master = c.createGain(); this.master.connect(lim); lim.connect(c.destination); this.bus = {}; for (const k of ['engine', 'fx', 'music']) { this.bus[k] = c.createGain(); this.bus[k].connect(this.master); }
      // Walls and hills throw the engine back.
      const d = c.createDelay(0.6), f = c.createBiquadFilter(), fb = c.createGain(); f.type = 'lowpass'; f.frequency.value = 1700; fb.gain.value = 0.32; this.echo = c.createGain(); this.echo.gain.value = 0; this.lag = d.delayTime; d.delayTime.value = 0.12; this.bus.engine.connect(d); d.connect(f); f.connect(this.echo); this.echo.connect(this.master); f.connect(fb); fb.connect(d);
      this.setVol(); this.load('fx').then((r) => r && this.dress()); this.tape(); if (this.want) this.roll();
    }
    if (this.ctx.state !== 'running') this.ctx.resume?.().catch(() => {}); if (this.el?.paused) this.spin();
  }
  suspend(on) { if (!this.ctx) return; if (on) { this.ctx.suspend?.().catch(() => {}); this.el?.pause(); } else { this.ctx.resume?.().catch(() => {}); this.spin(); } }
  setVol(v) { const was = this.vol.music; Object.assign(this.vol, v); if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(this.vol.master, t, 0.05); for (const k of ['engine', 'fx', 'music']) this.bus[k].gain.setTargetAtTime(this.vol[k] * { engine: 0.98, fx: 0.88, music: 0.95 }[k], t, 0.05); if (v && (was > 0) !== (this.vol.music > 0) && this.want) this.roll(); }
  buf(x, sr = SR) { const b = this.ctx.createBuffer(1, x.length, sr); b.getChannelData(0).set(x); return b; }
  // Every file has a click at 0.15 s. Where it lands shows how much silence this browser's decoder adds in front.
  load(name) {
    if (!this.ctx) return Promise.resolve(null);
    return this.files[name] ??= bytes(new URL(`../audio/${name.toLowerCase()}.mp3`, import.meta.url)).then((d) => new Promise((ok, no) => { this.ctx.decodeAudioData(d, ok, no)?.catch?.(no); })).then((buf) => {
      const x = buf.getChannelData(0), n = Math.min(x.length, Math.round(buf.sampleRate * 0.24)); let k = 0, m = 0; for (let i = 0; i < n; i++) if (Math.abs(x[i]) > m) { m = Math.abs(x[i]); k = i; } return this.ready[name] = { buf, off: k / buf.sampleRate - 0.15 };
    }).catch(() => { delete this.files[name]; return null; });
  }
  // Fetches the engines a race needs, and lets go of the ones nobody drives any more.
  prep(ids, scene) { if (!this.ctx) return Promise.resolve(); const keep = new Set(ids.map((k) => 'e_' + ENGINES[k].voice)); if (scene) keep.add(ambient(scene)); for (const k of Object.keys(this.ready)) if (k !== 'fx' && k !== 'wreck' && !keep.has(k)) { delete this.ready[k]; delete this.files[k]; } return Promise.race([Promise.all([...keep].map((k) => this.load(k))), wait(4)]); }

  // A loop from the effects file, silent until its gain is raised.
  bed(key, to, f) { const c = this.ctx, F = this.ready.fx, g = c.createGain(), b = { g, f }; g.gain.value = 0; b.s = c.createBufferSource(); if (F) { const [a, d] = FX[key]; b.s.buffer = F.buf; b.s.loop = true; b.s.loopStart = F.off + a; b.s.loopEnd = F.off + a + d; b.s.start(0, F.off + a + Math.random() * d); } else { b.s.buffer = this.buf(new Float32Array(64)); b.s.start(); } b.p = !to && c.createStereoPanner ? c.createStereoPanner() : c.createGain(); if (f) { b.s.connect(f); f.connect(g); } else b.s.connect(g); g.connect(b.p); b.p.connect(to ?? this.bus.fx); return b; }
  dress() { if (this.beds) return; this.beds = {}; for (const k of ['howl', 'screech', 'roar', 'dirt', 'snow', 'wind', 'nos', 'scrape', 'crowd', 'chime']) this.beds[k] = this.bed(k); this.beds.front = this.bed('howl'); this.beds.rival = this.bed('howl'); }
  // One-shot. Hits with several takes never play the same one twice in a row.
  hit(key, gain = 1, rate = 1, pan = 0, { at = 0, bus = 'fx' } = {}) {
    const c = this.ctx; if (!c || gain < 0.004) return; let k = key; if (TAKES[key]) { let i; do i = 1 + Math.floor(Math.random() * TAKES[key]); while (i === this.last[key]); this.last[key] = i; k = key + i; } const F = FX[k] ? this.ready.fx : this.ready.wreck; if (!F) return; const [a, d] = FX[k] ?? WRECK[k], s = c.createBufferSource(), g = c.createGain(), t = c.currentTime + at; s.buffer = F.buf; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g);
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(this.bus[bus]); } else g.connect(this.bus[bus]); s.start(t, F.off + a, d);
  }
  // Something big going past close by.
  whoosh(gain = 0.5, pan = 0, rate = 1.5) { const c = this.ctx, F = this.ready.fx; if (!c || !F) return; const [a, d] = FX.wind, s = c.createBufferSource(), g = c.createGain(), t = c.currentTime; s.buffer = F.buf; s.playbackRate.setValueAtTime(rate, t); s.playbackRate.linearRampToValueAtTime(rate * 0.7, t + 0.5); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.13); g.gain.exponentialRampToValueAtTime(0.002, t + 0.55); s.connect(g); if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(this.bus.fx); } else g.connect(this.bus.fx); s.start(t, F.off + a + Math.random() * (d - 1.2), 0.6); }
  tone(f, d = 0.09, { type = 'sine', gain = 0.12, to = f, at = 0 } = {}) { const c = this.ctx; if (!c) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.004); g.gain.setValueAtTime(gain, t + d * 0.55); g.gain.exponentialRampToValueAtTime(0.0006, t + d); o.connect(g); g.connect(this.bus.fx); o.start(t); o.stop(t + d + 0.02); }
  beep(f, d) { this.tone(f, d, { gain: 0.16 }); this.tone(f * 2, d, { gain: 0.045 }); this.tone(f * 3, d * 0.8, { gain: 0.02 }); }
  ui(k = 'tap') {
    ({ tap: () => this.hit('tap', 0.34, 0.95 + Math.random() * 0.1), back: () => this.hit('back', 0.36), no: () => { this.hit('deep', 0.8, 0.9); this.hit('deep', 0.8, 0.75, 0, { at: 0.13 }); }, buy: () => this.hit('buy', 0.75), fit: () => { if (Math.random() < 0.7) this.hit('wrench', 0.42); else { this.hit('ratchet', 0.6); this.hit('shift', 0.4, 1, 0, { at: 0.4 }); } }, spray: () => this.hit('spray', 0.22, 0.95 + Math.random() * 0.12), can: () => this.hit('shake', 0.4), start: () => this.hit('start', 0.5),
      win: () => { this.cheer(1); [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.4, { type: 'triangle', gain: 0.09, at: i * 0.1 })); }, lose: () => { this.hit('deep', 0.8, 0.7); [330, 262].forEach((f, i) => this.tone(f, 0.45, { type: 'triangle', gain: 0.08, at: i * 0.2 })); }, count: () => this.beep(740, 0.24), go: () => this.beep(1480, 0.7), good: () => { this.tone(1175, 0.12, { type: 'triangle', gain: 0.09 }); this.tone(1568, 0.22, { type: 'triangle', gain: 0.09, at: 0.07 }); }, bad: () => this.hit('deep', 0.7, 0.8) })[k]?.();
  }

  engine(e, o) { if (!this.ctx) return null; const x = new Engine(this, e, o); this.engines.add(x); return x; }
  // The sounds of a place that go on by themselves.
  scene(id) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, [crowd, echo, lag] = PLACE[id] ?? [0, 0, 0.12]; this.crowd = crowd; this.echo.gain.setTargetAtTime(echo, t, 0.2); this.lag.setTargetAtTime(lag, t, 0.2); if (this.place?.id === id) return; this.still(); if (!AMB[id]) return; const P = this.place = { id };
    this.load(ambient(id)).then((f) => { if (!f || this.place !== P) return; const [a, d] = AMB[id], s = c.createBufferSource(), g = c.createGain(); s.buffer = f.buf; s.loop = true; s.loopStart = f.off + a; s.loopEnd = f.off + a + d; g.gain.value = 0; g.gain.setTargetAtTime(0.24, c.currentTime, 0.6); s.connect(g); g.connect(this.bus.fx); s.start(0, f.off + a + Math.random() * d); Object.assign(P, { s, g }); });
  }
  still() { const p = this.place; this.place = null; if (!p?.s) return; const t = this.ctx.currentTime; p.g.gain.setTargetAtTime(0, t, 0.2); p.s.stop(t + 1.2); }
  // Two notes at once, a little apart. Big cars honk low. who: any object that stands for the car.
  horn(who, on, def, gain = 1, pan = 0) {
    const H = this.horns ??= new Map(), was = H.get(who), c = this.ctx; if (!c) return; const t = c.currentTime; if (!on) { if (was) { H.delete(who); was.g.gain.setTargetAtTime(0, t, 0.018); for (const o of was.o) o.stop(t + 0.2); } return; } if (was) { was.g.gain.setTargetAtTime(0.13 * gain, t, 0.05); return; }
    const g = c.createGain(), f = c.createBiquadFilter(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(), base = clamp(565 - (def.kg ?? 1500) * 0.085, 300, 480); f.type = 'bandpass'; f.frequency.value = base * 3.1; f.Q.value = 0.55; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13 * gain, t + 0.02); f.connect(g); g.connect(p); p.connect(this.bus.fx); if (p.pan) p.pan.value = clamp(pan, -1, 1);
    H.set(who, { g, o: [base, base * 1.26].flatMap((b) => [['sawtooth', b], ['square', b * 1.003]]).map(([type, b]) => { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(b * 0.97, t); o.frequency.linearRampToValueAtTime(b, t + 0.05); o.connect(f); o.start(t); return o; }) });
  }
  // The wail of a police car, one per car. pitch: higher while it comes closer.
  siren(who, on, gain = 1, pan = 0, pitch = 1, k = 0) {
    const H = this.sirens ??= new Map(), was = H.get(who), c = this.ctx; if (!c) return; const t = c.currentTime; if (!on) { if (was) { H.delete(who); was.g.gain.setTargetAtTime(0, t, 0.08); for (const o of was.o) o.stop(t + 0.5); } return; }
    if (was) { was.g.gain.setTargetAtTime(0.085 * gain, t, 0.08); was.p.pan?.setTargetAtTime(clamp(pan, -1, 1), t, 0.08); for (const o of was.o) o.detune.setTargetAtTime(1200 * Math.log2(pitch), t, 0.1); return; }
    const g = c.createGain(), f = c.createBiquadFilter(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(), l = c.createOscillator(), w = c.createGain(); l.type = 'sine'; l.frequency.value = 0.27 + k * 0.03; w.gain.value = 265; l.connect(w); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.6; g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(0.085 * gain, t, 0.15); f.connect(g); g.connect(p); p.connect(this.bus.fx); if (p.pan) p.pan.value = clamp(pan, -1, 1); l.start(t);
    H.set(who, { g, p, o: [l, ...[['square', 700], ['sawtooth', 704]].map(([type, b]) => { const o = c.createOscillator(); o.type = type; o.frequency.value = b; w.connect(o.frequency); o.connect(f); o.start(t); return o; })] });
  }
  // p from 0 to 1. Small cheers are only a swell of the crowd.
  cheer(p = 1) { if (!this.ctx) return; this.joy = Math.max(this.joy ?? 0, p); const t = this.ctx.currentTime; if (p > 0.6 && t > (this.nextCheer ?? 0)) { this.nextCheer = t + 5; this.hit('cheer', 0.3 * p, 0.97 + Math.random() * 0.06); } }

  // Continuous sounds of the player's car. rv: the nearest other car's slide and pan. rub: speed along a wall it is touching.
  // bell: the speed chime old Japanese cars had from 105 km/h.
  drive(car, dt, { snow = false, rub = 0, rv = null, bell = false } = {}) {
    if (!this.ctx) return; const B = this.beds, t = this.ctx.currentTime; if (B) {
      const set = (b, g, r, p) => { b.g.gain.setTargetAtTime(g, t, 0.045); b.s.playbackRate.setTargetAtTime(clamp(r, 0.4, 2.2), t, 0.09); if (p != null && b.p.pan) b.p.pan.setTargetAtTime(p, t, 0.08); }, sp = car.speed, dry = car.off || snow ? 0 : 1;
      // a wandering value keeps long slides from sounding like a loop
      this.wob = (this.wob ?? 0) + ((Math.random() - 0.5) * 2 - (this.wob ?? 0)) * Math.min(1, dt * 7); const w = this.wob;
      const roll = clamp(sp / 5 + Math.abs(car.wr) / 16, 0, 1), a = clamp((car.slipR - 1.2) / 7.5, 0, 1) * roll * dry, f = clamp((car.slipF - 1.7) / 6, 0, 1) * clamp(sp / 7, 0, 1) * dry, spin = clamp((Math.abs(car.wr) - sp) / 14, 0, 1);
      set(B.howl, 0.5 * Math.pow(a, 0.6) * (1 - 0.45 * a) * (1 + 0.25 * w), 0.8 + sp * 0.0045 + a * 0.1 + w * 0.03); set(B.screech, 0.42 * smooth(0.18, 0.75, a) * (0.45 + 0.55 * Math.max(spin, 1 - sp / 38)) * (1 - 0.3 * w), 0.82 + a * 0.14 + spin * 0.12 - w * 0.03); set(B.roar, 0.75 * smooth(0.12, 1, a) * (0.4 + 0.6 * clamp(sp / 24, 0, 1)), 0.85 + sp * 0.006 + w * 0.02); set(B.front, 0.3 * Math.pow(f, 0.7) * (1 - 0.6 * a), 1.02 + sp * 0.004 - w * 0.03);
      set(B.wind, clamp(sp * sp / 3600, 0, 0.9) * 0.3 + clamp(sp / 60, 0, 0.07), 0.7 + sp * 0.007); set(B.dirt, car.off && !snow ? clamp(sp / 22, 0, 1) * 0.62 : 0, 0.7 + sp * 0.012); set(B.snow, snow ? clamp(sp / 26, 0, 1) * 0.42 + clamp(car.slipR / 9, 0, 1) * 0.25 : 0, 0.75 + sp * 0.01); set(B.nos, car.nosOn ? 0.42 : 0, 1.05 + 0.05 * w); if (car.nosOn && !this.gust) this.hit('purge', 0.4); this.gust = car.nosOn; set(B.chime, bell && sp > 29.2 ? 0.07 : 0, 1); set(B.scrape, clamp(rub / 16, 0, 1) * 0.55, 0.75 + rub * 0.012);
      this.joy = (this.joy ?? 0) * Math.exp(-dt / 2.2); set(B.crowd, (this.crowd ?? 0) * (0.1 + 0.5 * Math.min(1, this.joy)), 1); set(B.rival, rv ? rv.g * 0.32 : 0, 0.93 + 0.03 * w, rv?.pan);
    }
    if (car.bov > 0) { if (car.bov > 0.25) this.hit('bov', 0.3 * car.bov, 0.92 + Math.random() * 0.2); car.bov = 0; } if (car.shifted) { this.hit('shift', 0.3, car.shifted > 0 ? 1.08 : 0.95); if (car.shifted > 0 && car.in.gas > 0.8 && car.gear < 3 && !car.off && !snow && car.d.hp > 260) this.hit('chirp', 0.17, 0.95 + Math.random() * 0.12); car.shifted = 0; }
  }
  bang(p = 1) { const n = Math.random() < 0.45 ? 2 : 1; for (let i = 0; i < n; i++) this.hit('pop', 0.62 * p * (i ? 0.6 : 1), 0.78 + Math.random() * 0.4, 0, { at: i * (0.05 + Math.random() * 0.06) }); }
  crash(v, pan = 0) { if (v < 1.1) return; const g = clamp(v / 11, 0.1, 1); if (v > 4.2) this.hit('crash', 0.9 * g, 0.88 + Math.random() * 0.24, pan); this.hit('bump', g, 0.85 + Math.random() * 0.3, pan); }
  // Bodywork giving way. v: how hard, in metres a second. Metal is never hit twice the same way.
  smash(v, pan = 0) {
    if (!this.ready.wreck) { this.crash(v, pan); return; } const g = clamp(v / 12, 0.08, 1), r = 0.9 + Math.random() * 0.22; if (v > 6) this.hit('smash', 0.55 + 0.5 * g, r - 0.08 * g, pan); this.hit('panel', v > 6 ? 0.6 : 0.35 + g, r, pan); if (v > 3 && Math.random() < 0.7) this.hit('clank', 0.3 * g, r * 1.05, pan, { at: 0.03 + Math.random() * 0.12 }); if (v > 2) this.hit('bump', 0.7 * g, r * 0.85, pan);
  }
  // Something comes off, breaks or lands.
  piece(name, g = 1) { const r = 0.88 + Math.random() * 0.26; ({ glass: () => this.hit('glass', 0.8 * g, r), clank: () => this.hit('clank', 0.55 * g, r), click: () => this.hit('clank', 0.3 * g, r * 1.35), thud: () => { this.hit('bump', 0.8 * g, 0.62 * r); this.hit('panel', 0.18 * g, 0.7 * r); }, burst: () => { this.hit('burst', g, r); this.hit('roll', 0.35 * g, r, 0, { at: 0.25 }); } })[name]?.(); }
  // Everything the car makes stops; the place stays unless we are leaving it.
  quiet(leave) { if (!this.ctx) return; const t = this.ctx.currentTime; for (const b of Object.values(this.beds ?? {})) b.g.gain.setTargetAtTime(0, t, 0.08); for (const e of this.engines) e.stop(); this.engines.clear(); this.joy = 0; if (leave) { this.still(); this.crowd = 0; this.echo.gain.setTargetAtTime(0, t, 0.2); } }

  // ---------- radio ----------
  // One <audio> element plays every song from memory as it was downloaded, so no song is ever unpacked whole. Phones only let it
  // start later if it was first started by a tap, which is what the empty clip is for.
  tape() {
    const el = this.el = new Audio(); el.preload = 'auto'; el.playsInline = true; const c = this.ctx; this.deck = c.createGain(); this.deck.gain.value = 0; this.deck.connect(this.bus.music); try { c.createMediaElementSource(el).connect(this.deck); } catch { this.deck = null; }
    el.addEventListener('ended', () => { if (this.song) this.roll(); }); el.addEventListener('error', () => { if (this.song && this.want) setTimeout(() => { if (this.song) this.roll(); }, 1500); });
    el.src = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA=='; el.play().catch(() => {});
    try { const M = navigator.mediaSession; if (M) { M.setActionHandler('nexttrack', () => this.skip()); M.setActionHandler('pause', null); } } catch {}
  }
  fade(v, s = 0.3) { const t = this.ctx.currentTime; if (this.deck) { this.deck.gain.cancelScheduledValues(t); this.deck.gain.setTargetAtTime(v, t, s); } else this.el.volume = v * this.vol.music * this.vol.master; }
  tell(s) { this.now = s; this.onSong?.(s); }
  // Phones may refuse to start a song outside a tap. The next tap tries again.
  spin() { const k = this.song; if (!k || document.hidden) return; this.el.play().then(() => { if (this.song === k && this.now?.id !== k) this.tell({ id: k, title: SONGS[k][0], artist: SONGS[k][1] }); }).catch(() => {}); }
  music(id) { if (this.want === id) return; this.want = id; if (this.ctx) this.roll(); }
  skip() { if (this.want && this.vol.music > 0) this.roll(); }
  // Songs come out of a shuffled bag, so all of them play before one comes back.
  next(id) { const b = this.bags[id] ??= []; if (!b.length) { b.push(...RADIO[id]); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } if (b[0] === this.heard && b.length > 1) b.push(b.shift()); } return b.shift(); }
  async roll() {
    const id = this.want, tok = ++this.tok, had = this.song; this.song = null; if (had) this.fade(0, 0.12); if (!id || this.vol.music <= 0) { this.tell(null); if (had) { await wait(0.6); if (tok === this.tok) this.el.pause(); } return; }
    const gap = had ? wait(0.5) : null; let k, blob = null; for (let i = 0; i < 3 && !blob; i++) { k = this.next(id); blob = await fetch(new URL(`../audio/m_${k}.mp3`, import.meta.url)).then((r) => (r.ok ? r.blob() : null)).catch(() => null); if (tok !== this.tok) return; } await gap; if (tok !== this.tok) return; if (!blob) return;
    const old = this.url; this.url = URL.createObjectURL(blob.type === 'audio/mpeg' ? blob : new Blob([blob], { type: 'audio/mpeg' })); this.el.src = this.url; if (old) URL.revokeObjectURL(old); this.song = this.heard = k; this.fade(id === 'menu' ? 1.2 : 0.68, 0.25); const [title, artist] = SONGS[k]; try { if (navigator.mediaSession) navigator.mediaSession.metadata = new MediaMetadata({ title, artist }); } catch {}
    this.spin();
  }
}
