// Only matters when the game runs as a claude.ai artifact. Browsers may throw away what a framed page stores, so the save
// is also kept in the player's private corner of the artifact's database. Anywhere else `claude` is missing and nothing here runs.
import { wait } from './dom.js';

const PART = 120000, ascii = (s) => s.replace(/[\u0080-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

export class Cloud {
  constructor(store) { this.store = store; this.on = false; this.gap = 4000; this.slot = 'b'; this.sent = 0; store.sync = () => this.touch(); }
  static get here() { return typeof self.claude?.use === 'function'; }

  // Looks for a save newer than the one this page started with. Nothing is written until start() says so.
  async open() {
    const at = this.store.at0, [db, user] = await Promise.all([self.claude.use('db'), self.claude.use('user')]), id = db && (await user?.id()); if (!id) return null;
    this.dir = db.collection(`data/users/${id}`); const head = await this.read('save'); this.ok = true; if (!head) return null; this.slot = head.slot; this.sent = head.at; if (!(head.at > at)) return null;
    const p = await Promise.all(Array.from({ length: head.n }, (_, i) => this.read(head.slot + i))); if (p.some((x) => x?.at !== head.at)) return null; try { return JSON.parse(p.map((x) => x.s).join('')); } catch { return null; }
  }
  // An answer from the browser's own cache can be out of date, so ask until the store itself replies.
  async read(name) { for (let i = 0; i < 6; i++) { const s = await this.dir.doc(name).get(); if (!s.metadata?.fromCache) return s.exists ? s.data() : null; await wait(500 * (i + 1)); } throw new Error('offline'); }
  start() { this.on = !!this.ok; this.touch(); }
  touch() { if (!this.on || this.busy || !((this.store.d.at ?? 0) > this.sent)) return; clearTimeout(this.t); this.t = setTimeout(() => this.push(), this.gap); }
  // Two copies take turns and the index is written last, so a half-finished save never replaces a good one.
  async push() {
    const { d } = this.store, at = d.at ?? 0; clearTimeout(this.t); if (!this.on || this.busy || at <= this.sent) return; this.busy = true; const s = ascii(JSON.stringify(d)), slot = this.slot === 'a' ? 'b' : 'a', n = Math.ceil(s.length / PART);
    try { for (let i = 0; i < n; i++) await this.dir.doc(slot + i).set({ at, s: s.slice(i * PART, (i + 1) * PART) }); await this.dir.doc('save').set({ at, slot, n }); this.slot = slot; this.sent = at; this.gap = 4000; }
    catch (e) { if (['unavailable', 'resource_exhausted'].includes(e?.code)) this.gap = Math.min(60000, this.gap * 2); else this.on = false; }
    this.busy = false; this.touch();
  }
}
