// The App Store edition: what the phone itself can do for the game. The other half is FullLock/Bridge.swift.
const ask = (name, data = {}) => { const h = globalThis.webkit?.messageHandlers?.fulllock; return h ? h.postMessage({ name, ...data }).catch(() => null) : Promise.resolve(null); };
export const VERSION = '@version@', BANS = '@site@bans.json', SUPPORT = '@support@', SOURCE = '@source@';
// Online play is open from this age. RULES goes up when the house rules change, so that everybody is asked again.
export const AGE = @age@, RULES = @rules@;
export const APP = {
  // How much memory the phone has, in GB. It decides how much detail the game starts with.
  ram: globalThis.FLPhone?.ram ?? 4,
  // Resolves to true once a letter has been opened.
  mail: async (to, subject, body) => (await ask('mail', { to, subject, body })) === true,
  share: async (text) => (await ask('share', { text })) === true,
  // A second copy of the save, in a file of its own. It comes back by itself when the web view has lost its storage.
  keep: (key, text) => { ask('keep', { key, text }); },
  // The long key to a player's account lives in the phone's keychain. Without a value this reads it, with an empty one it is thrown away.
  vault: (v) => ask('vault', v === undefined ? {} : { v }),
  forget: () => ask('forget'),
  awake: (on) => { ask('awake', { on: !!on }); },
  // What the App Store says about the player's age, where the law asks for it: { min, max } or null.
  age: () => ask('age'),
  // The phone calls these: another app is playing music, or the phone is getting hot.
  ready(app) {
    globalThis.FLApp = { music: (on) => app.snd.setVol({ music: on ? app.opt.music : 0 }), hot: (n) => { if (n < 2 || app.opt.quality !== 'auto') return; app.cap = Math.min(app.cap ?? 1, n > 2 ? 0.6 : 0.8); if (app.scale > app.cap) { app.scale = app.cap; app.resize(); } } }; ask('ready');
  },
};
// The game asks for vibration the way web pages do. The length in milliseconds becomes strength.
navigator.vibrate = (p) => { const L = [].concat(p).filter((_, i) => i % 2 === 0); ask('buzz', { ms: Math.max(0, ...L), n: L.length }); return true; };
// Sounds follow the silent switch and leave other apps' music alone.
try { navigator.audioSession.type = 'ambient'; } catch {}
