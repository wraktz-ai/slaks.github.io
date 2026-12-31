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
  // On the very first visit the garage came in before the worker was there to keep it. So everything used until now is asked for once more. The
  // browser still has it, so hardly anything is loaded twice.
  async first() {
    const w = navigator.serviceWorker; if (!w.controller) await new Promise((r) => w.addEventListener('controllerchange', r, { once: true })); await wait(1200); if (!this.can) return; const base = new URL('../', import.meta.url).href, used = new Set(performance.getEntriesByType('resource').map((e) => e.name.split(/[?#]/)[0]).filter((u) => u.startsWith(base)).map((u) => decodeURIComponent(u.slice(base.length)))); await this.save(undefined, (f) => used.has(f), 2);
  },
  // An installed game quietly fetches its cars and tracks. Songs wait until they are played, or until the player asks for everything.
  async auto() { await wait(25000); if (!this.can || !this.installed() || navigator.connection?.saveData) return; this.save(undefined, (f) => !f.startsWith('audio/m_'), 1); },
};
