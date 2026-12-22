// Saves the whole game on the device through sw.js.
import { wait } from './dom.js';

const ask = (msg) => new Promise((res) => { const w = navigator.serviceWorker?.controller; if (!w) { res(null); return; } const c = new MessageChannel(), t = setTimeout(res, 5000, null); c.port1.onmessage = (e) => { clearTimeout(t); res(e.data); }; w.postMessage(msg, [c.port2]); });
export const Offline = {
  busy: null,
  get can() { return !!navigator.serviceWorker?.controller && self === top; },
  installed: () => navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches,
  // Files that are not stored yet: [name, kB]. Null when the browser cannot store any.
  missing: () => ask('missing'),
  // Fetching a file through the service worker stores it. on(share) runs as it goes. Resolves to true once everything is there.
  save(on = () => {}, only = () => true, lanes = 3) {
    return this.busy ??= (async () => {
      const list = ((await this.missing()) ?? []).filter(([f]) => only(f)), all = list.reduce((a, x) => a + x[1], 0) || 1; let done = 0, bad = 0; const lane = async () => { while (list.length) { const [f, n] = list.shift(); try { const r = await fetch(new URL('../' + f, import.meta.url)); await r.arrayBuffer(); if (!r.ok) bad++; } catch { if (++bad > 6) return; } done += n; on(Math.min(1, done / all)); } };
      await Promise.all(Array.from({ length: lanes }, lane)); return !bad;
    })().finally(() => { this.busy = null; });
  },
  // An installed game quietly fetches its cars and tracks. Songs wait until they are played, or until the player asks for everything.
  async auto() { await wait(25000); if (!this.can || !this.installed() || navigator.connection?.saveData) return; this.save(undefined, (f) => !f.startsWith('audio/m_'), 1); },
};
