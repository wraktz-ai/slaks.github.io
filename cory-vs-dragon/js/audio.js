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

  const api = {
    paused: false, init, play, music, beat,
    pause(p) { api.paused = p; if (ac) p ? ac.suspend() : ac.resume(); },
    get volume() { return volume; },
    set volume(v) { volume = clamp(Math.round(v * 10) / 10, 0, 1); if (master) master.gain.value = muted ? 0 : volume; },
    get state() { return { context: ac && ac.state, theme: !!themeSrc, decoded: !!themeBuf }; }
  };
  return api;
})();
for (const ev of ['keydown', 'pointerdown', 'touchend']) addEventListener(ev, () => Sound.init());
