'use strict';
// All sound: the supplied boss theme plus synthesized SFX, menu ambience and victory fanfare.
const Sound = (() => {
  let ac = null, master, musicBus, sfxBus, noiseBuf, themeBuf = null, themeSrc = null, themeStart = 0;
  let mode = null, wantTheme = false, seqTimer = 0, seqStep = 0, seqNext = 0, volume = 0.8, muted = false;

  function init() {
    if (ac) { if (ac.state === 'suspended' && !api.paused) ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.gain.value = muted ? 0 : volume; master.connect(ac.destination);
    musicBus = ac.createGain(); musicBus.gain.value = 0.85; musicBus.connect(master);
    sfxBus = ac.createGain(); sfxBus.gain.value = 0.6; sfxBus.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const bin = atob(window.BOSS_THEME.data), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    ac.decodeAudioData(bytes.buffer, b => { themeBuf = b; if (wantTheme) startTheme(); }, () => console.warn('boss theme failed to decode'));
    if (mode) { const m = mode; mode = null; music(m); }
  }

  function tone(f0, f1, dur, type = 'square', vol = 0.3, when = 0, bus = sfxBus) {
    if (!ac) return;
    const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(bus);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, f0, f1, vol = 0.4, type = 'lowpass', when = 0) {
    if (!ac) return;
    const t = ac.currentTime + when, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = type;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.03, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(sfxBus);
    s.start(t); s.stop(t + dur + 0.02);
  }

  const lastPlayed = {};
  const SFX = {
    move: () => tone(660, 880, 0.05, 'square', 0.15),
    ok: () => { tone(520, 520, 0.05, 'square', 0.2); tone(1040, 1040, 0.08, 'square', 0.2, 0.05); },
    back: () => tone(440, 220, 0.08, 'square', 0.18),
    deny: () => { tone(160, 150, 0.09, 'square', 0.25); tone(120, 110, 0.12, 'square', 0.25, 0.1); },
    talk: () => tone(300, 280, 0.03, 'square', 0.08),
    dragonTalk: () => tone(rand(85, 110), 70, 0.05, 'sawtooth', 0.14),
    fire: () => noise(0.35, 1800, 250, 0.3),
    breath: () => { noise(1.0, 500, 2600, 0.45); tone(80, 50, 0.9, 'sawtooth', 0.15); },
    roar: () => {
      tone(130, 45, 1.3, 'sawtooth', 0.4); tone(137, 41, 1.3, 'sawtooth', 0.35);
      tone(260, 70, 1.0, 'square', 0.1); noise(1.3, 900, 150, 0.45);
    },
    hurt: () => { tone(320, 60, 0.22, 'square', 0.4); noise(0.15, 3000, 500, 0.3); },
    slash: () => noise(0.18, 6000, 900, 0.45, 'bandpass'),
    hit: () => { tone(200, 40, 0.3, 'square', 0.45); noise(0.25, 2500, 200, 0.4); },
    crit: () => { SFX.hit(); [880, 1320, 1760].forEach((f, i) => tone(f, f, 0.12, 'square', 0.18, i * 0.06)); },
    heal: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.16, 'triangle', 0.35, i * 0.07)),
    warn: () => tone(900, 900, 0.07, 'square', 0.1),
    zap: () => { noise(0.3, 8000, 400, 0.45, 'highpass'); tone(1200, 80, 0.25, 'sawtooth', 0.25); },
    boom: () => { noise(0.5, 1200, 60, 0.55); tone(90, 30, 0.45, 'sine', 0.5); },
    claw: () => noise(0.25, 900, 4000, 0.35, 'bandpass'),
    graze: () => tone(1800, 2400, 0.04, 'triangle', 0.12),
    phase: () => {
      tone(55, 440, 1.6, 'sawtooth', 0.3); noise(1.8, 100, 5000, 0.3);
      [220, 262, 330, 440].forEach((f, i) => tone(f, f, 0.6, 'square', 0.15, 1.5 + i * 0.05));
    },
    spare: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, f * 1.01, 0.5, 'triangle', 0.25, i * 0.09))
  };

  function play(name) {
    if (!ac) return;
    const now = ac.currentTime;
    if (now - (lastPlayed[name] || -1) < 0.04) return; // many bullets can spawn on one frame
    lastPlayed[name] = now;
    SFX[name]();
  }

  // Small step sequencer for the original menu / victory / game over tunes.
  const note = n => 440 * Math.pow(2, (n - 69) / 12);
  const TUNES = {
    menu: { step: 0.32, loop: true, lead: [62, 0, 69, 0, 65, 0, 64, 0, 60, 0, 67, 0, 64, 0, 62, 0], bass: [38, 0, 0, 0, 34, 0, 0, 0, 36, 0, 0, 0, 33, 0, 0, 0] },
    victory: { step: 0.14, loop: true, lead: [72, 76, 79, 84, 0, 79, 84, 0, 77, 81, 84, 89, 0, 84, 86, 88, 84, 0, 79, 0, 76, 0, 72, 0], bass: [48, 0, 55, 0, 48, 0, 55, 0, 53, 0, 60, 0, 53, 0, 60, 0, 48, 0, 55, 0, 48, 0, 0, 0] },
    sunrise: { step: 0.55, loop: true, lead: [74, 0, 78, 81, 0, 79, 78, 0, 76, 0, 79, 83, 0, 81, 0, 0], bass: [50, 57, 62, 0, 47, 54, 59, 0, 43, 50, 55, 0, 45, 52, 57, 0] },
    ash: { step: 0.8, loop: true, lead: [69, 0, 0, 65, 0, 0, 64, 0, 62, 0, 0, 57, 0, 0, 0, 0], bass: [38, 0, 0, 0, 34, 0, 0, 0, 31, 0, 0, 0, 33, 0, 0, 0] },
    gameover: { step: 0.45, loop: false, lead: [69, 65, 62, 61, 62], bass: [38, 0, 34, 33, 26] }
  };
  function schedule() {
    const tune = TUNES[mode];
    if (!tune || !ac) return;
    while (seqNext < ac.currentTime + 0.3) {
      if (!tune.loop && seqStep >= tune.lead.length) return;
      const i = seqStep % tune.lead.length, when = Math.max(0, seqNext - ac.currentTime);
      if (tune.lead[i]) tone(note(tune.lead[i]), note(tune.lead[i]), tune.step * 1.8, mode === 'victory' ? 'square' : 'triangle', 0.18, when, musicBus);
      if (tune.bass[i]) tone(note(tune.bass[i]), note(tune.bass[i]), tune.step * 3.5, 'triangle', 0.35, when, musicBus);
      seqNext += tune.step; seqStep++;
    }
  }

  function startTheme() {
    if (!ac || !themeBuf) return;
    const T = window.BOSS_THEME;
    themeSrc = ac.createBufferSource();
    themeSrc.buffer = themeBuf;
    themeSrc.loop = true;
    themeSrc.loopStart = T.loopStart;
    themeSrc.loopEnd = Math.min(T.loopEnd, themeBuf.duration);
    themeSrc.connect(musicBus);
    themeSrc.start();
    themeStart = ac.currentTime;
  }

  // mode: 'boss' | 'menu' | 'victory' | 'gameover' | null
  function music(next) {
    if (next === mode) return;
    mode = next;
    wantTheme = next === 'boss';
    if (themeSrc) { themeSrc.stop(); themeSrc.disconnect(); themeSrc = null; }
    clearInterval(seqTimer);
    if (!ac) return;
    if (wantTheme) startTheme();
    else if (TUNES[next]) { seqStep = 0; seqNext = ac.currentTime + 0.05; schedule(); seqTimer = setInterval(schedule, 90); }
  }

  // 1 on the beat of the boss theme, falling to 0 before the next one.
  function beat() {
    if (!themeSrc) return 0;
    const T = window.BOSS_THEME;
    let p = ac.currentTime - themeStart;
    if (p > T.loopEnd) p = T.loopStart + (p - T.loopStart) % (T.loopEnd - T.loopStart);
    const frac = ((p - T.offset) * T.bpm / 60) % 1;
    return Math.pow(1 - clamp(frac, 0, 1), 3);
  }

  // Cinematic effects: layered synthesis through a long generated reverb.
  let hall = null, wind = null;
  function room() {
    if (hall) return hall;
    hall = ac.createGain();
    const verb = ac.createConvolver(), len = ac.sampleRate * 3, ir = ac.createBuffer(2, len, ac.sampleRate), wet = ac.createGain();
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    verb.buffer = ir; wet.gain.value = 0.45;
    hall.connect(master); hall.connect(verb); verb.connect(wet); wet.connect(master);
    return hall;
  }
  // one shaped, filtered noise burst or oscillator: {f: [from, to], d, v, a: attack, w: delay, type, q, osc, wob, pan}
  function layer(o) {
    const t = ac.currentTime + (o.w || 0), g = ac.createGain(), pan = ac.createStereoPanner ? ac.createStereoPanner() : null;
    let src, freq;
    if (o.osc) { src = ac.createOscillator(); src.type = o.osc; freq = src.frequency; src.connect(g); }
    else {
      src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const f = ac.createBiquadFilter(); f.type = o.type || 'lowpass'; f.Q.value = o.q || 0.8; freq = f.frequency; src.connect(f); f.connect(g);
    }
    freq.setValueAtTime(o.f[0], t); freq.exponentialRampToValueAtTime(o.f[1], t + o.d);
    if (o.wob) { // flutter in pitch: growls and flames
      const l = ac.createOscillator(), lg = ac.createGain();
      l.frequency.value = o.wob[0]; lg.gain.value = o.wob[1]; l.connect(lg); lg.connect(freq); l.start(t); l.stop(t + o.d);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.v, t + (o.a || 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.d);
    if (pan) { pan.pan.value = o.pan || 0; g.connect(pan); pan.connect(room()); } else g.connect(room());
    src.start(t); src.stop(t + o.d + 0.05);
  }
  const CINE = {
    reveal: [{ f: [200, 9000], d: 1.6, v: 0.5, a: 1.4 }, { osc: 'sine', f: [90, 28], d: 2.4, v: 0.8, w: 1.4 }, { type: 'highpass', f: [6000, 2000], d: 1.5, v: 0.25, w: 1.4 }],
    riser: [{ type: 'bandpass', f: [150, 5000], q: 3, d: 2.4, v: 0.5, a: 2.3 }, { osc: 'sawtooth', f: [55, 440], d: 2.4, v: 0.08, a: 2.2 }],
    roar: [{ osc: 'sawtooth', f: [95, 48], wob: [31, 22], d: 2.8, v: 0.3, a: 0.2 }, { osc: 'sawtooth', f: [143, 66], wob: [23, 30], d: 2.4, v: 0.18, a: 0.3 },
      { type: 'bandpass', f: [700, 240], wob: [27, 180], q: 2, d: 3, v: 0.9, a: 0.25 }, { f: [260, 80], d: 3.2, v: 0.6, a: 0.1 }],
    blast: [{ f: [500, 2600], wob: [13, 220], d: 3.2, v: 0.7, a: 0.5 }, { type: 'highpass', f: [3500, 5000], d: 3, v: 0.12, a: 0.6 }, { f: [140, 90], wob: [9, 40], d: 3.4, v: 0.7, a: 0.4 }],
    wing: [{ f: [120, 650], d: 0.75, v: 0.9, a: 0.4, pan: -0.3 }, { f: [600, 90], d: 0.7, v: 0.7, w: 0.38, a: 0.05, pan: 0.3 }],
    thud: [{ osc: 'sine', f: [95, 30], d: 0.8, v: 0.9 }, { f: [900, 90], d: 1.2, v: 0.6 }],
    crash: [{ osc: 'sine', f: [70, 22], d: 2.6, v: 1 }, { f: [1400, 50], d: 2.8, v: 1 }, { type: 'bandpass', f: [2200, 500], d: 0.5, v: 0.35 },
      ...[0.25, 0.4, 0.62, 0.95, 1.3].map((w, i) => ({ type: 'bandpass', f: [900 + i * 300, 300], q: 4, d: 0.25, v: 0.3, w, pan: i % 2 ? 0.6 : -0.6 }))],
    purr: [{ osc: 'sawtooth', f: [52, 46], wob: [21, 9], d: 2.6, v: 0.13, a: 0.8 }, { f: [180, 130], wob: [21, 80], d: 2.6, v: 0.35, a: 0.8 }],
    groan: [{ osc: 'sawtooth', f: [110, 38], wob: [7, 9], d: 3, v: 0.17, a: 0.5 }, { type: 'bandpass', f: [420, 160], q: 5, d: 3, v: 0.5, a: 0.6 }],
    breathe: [{ type: 'bandpass', f: [380, 800], q: 1.5, d: 1.4, v: 0.35, a: 0.8 }, { type: 'bandpass', f: [700, 250], q: 1.5, d: 1.8, v: 0.3, w: 1.4, a: 0.3 }],
    heart: [{ osc: 'sine', f: [62, 38], d: 0.22, v: 0.9 }, { osc: 'sine', f: [55, 34], d: 0.28, v: 0.65, w: 0.3 }],
    sword: [{ osc: 'sine', f: [2350, 2300], d: 1.6, v: 0.16 }, { osc: 'sine', f: [3710, 3660], d: 1.1, v: 0.09 }, { type: 'highpass', f: [5000, 3000], d: 0.12, v: 0.4 },
      { osc: 'sine', f: [2350, 2300], d: 0.9, v: 0.07, w: 0.22 }],
    shimmer: [1319, 1760, 2093, 2637, 3136].map((f, i) => ({ osc: 'sine', f: [f, f * 1.004], d: 2.4, v: 0.055, a: 0.4, w: i * 0.16, pan: i / 2 - 1 })),
    title: [{ osc: 'sine', f: [58, 29], d: 3, v: 0.9 }, { f: [300, 60], d: 2.5, v: 0.5 }, { osc: 'triangle', f: [146.8, 146.8], d: 4, v: 0.2, a: 0.1 }, { osc: 'triangle', f: [220, 220], d: 4, v: 0.14, a: 0.2 }]
  };
  function stopWind() {
    if (!wind) return;
    const w = wind; wind = null;
    w.g.gain.setTargetAtTime(0.0001, ac.currentTime, 0.3);
    w.src.stop(ac.currentTime + 1.5); w.lfo.stop(ac.currentTime + 1.5);
  }
  function cine(name) {
    if (!ac) return;
    if (name === 'stop') return stopWind();
    if (name === 'windOn') {
      stopWind();
      const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), depth = ac.createGain();
      src.buffer = noiseBuf; src.loop = true; f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.7;
      lfo.frequency.value = 0.17; depth.gain.value = 210; lfo.connect(depth); depth.connect(f.frequency);
      g.gain.setValueAtTime(0.0001, ac.currentTime); g.gain.setTargetAtTime(0.22, ac.currentTime, 1);
      src.connect(f); f.connect(g); g.connect(room()); src.start(); lfo.start();
      wind = { src, g, lfo };
      return;
    }
    for (const o of CINE[name] || []) layer(o);
  }

  const api = {
    paused: false, init, play, music, beat, cine,
    pause(p) { api.paused = p; if (ac) p ? ac.suspend() : ac.resume(); },
    get volume() { return volume; },
    set volume(v) { volume = clamp(Math.round(v * 10) / 10, 0, 1); if (master) master.gain.value = muted ? 0 : volume; },
    get state() { return { context: ac && ac.state, theme: !!themeSrc, decoded: !!themeBuf }; }
  };
  return api;
})();
for (const ev of ['keydown', 'pointerdown', 'touchend']) addEventListener(ev, () => Sound.init());
