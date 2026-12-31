// Ways to reach the other players. Each carries two states per player: a slow one (who they are, their car, what they
// say) and a fast one (where the car is). Only whole states are sent, so a lost message never matters for long.
//   on: { slow(id, obj), fast(id, list), gone(id), state('on' | 'lost' | 'off', why) }
import { wait } from './dom.js';

// Meeting points for the direct connections, run by different people. Everyone has to use the same list.
const RELAYS = ['bucket.coracle.social', 'fanfares.nostr1.com', 'nostr.overmind.lol', 'nostr.azzamo.net', 'no.str.cr', 'relay.ditto.pub', 'nostr-01.yakihonne.com', 'relay.angor.io', 'nostrelay.circum.space'].map((h) => 'wss://' + h);
const APP = 'full-lock-meet-1';

/*web*/// Inside claude.ai: the page's own live room, for the people the owner has invited. It is one room for all lots, and a player's
// state always travels whole, so the long text that describes a car is left out except when somebody in the lot needs it.
const short = (t) => { let k = 2166136261; for (let i = 0; i < t.length; i++) k = Math.imul(k ^ t.charCodeAt(i), 16777619); return (k >>> 0).toString(36); }, OVER = ['not_permitted', 'revoked', 'not_granted', 'capability_disabled', 'capability_removed', 'transform_error'], EMPTY = { lot: null, k: null, c: null, w: null, s: null, b: null, f: null };
class LinkWire {
  static async open(name, on) {
    const room = await self.claude.use('room'); if (!room) { const e = new Error('no room'); e.never = true; throw e; } const w = (LinkWire.now = new LinkWire()); Object.assign(w, { room, on, lot: short(name), k: Math.floor(Math.random() * 1e6), here: new Map(), cars: new Map(), met: new Set(), lack: new Map(), heard: new Map(), b: 0, until: performance.now() + 4000, tries: 0 }); w.listen(); return w;
  }
  listen() {
    const { room, on } = this, stop = (e) => this.ended(e); this.off = [room.onPeers((c) => this.read(c), stop), room.onConnection((ok) => { clearTimeout(this.t); if (this.shut || this.over) return; if (ok) { this.up = true; this.tries = 0; on.state('on'); } else this.t = setTimeout(() => on.state('lost'), this.up ? 2500 : 9000); }, () => {})];
  }
  read({ joined, updated, left }) {
    if (this.shut) return; const now = performance.now(), lacking = this.lack.size; for (const { peer: id } of left) { this.gone(id); this.cars.delete(id); }
    for (const p of [...joined, ...updated]) {
      const id = p.peer, q = p.presence, s = q?.s; if ((p.isMe && p.sameTab) || p.kind === 'agent') continue; if (q?.lot !== this.lot || !s || typeof s !== 'object') { this.gone(id); continue; }
      if (q.w || !this.met.has(id)) { this.met.add(id); this.full(); } if (typeof s.l === 'string') this.cars.set(id, [q.c, s.l]); const car = this.cars.get(id); if (car?.[0] !== q.c) { if (!this.lack.has(id)) this.lack.set(id, now); continue; } this.lack.delete(id);
      if (this.here.get(id) !== q.k) { this.here.set(id, q.k); this.on.slow(id, { ...s, l: car[1] }); } if (Array.isArray(q.f) && q.b !== this.heard.get(id)) { this.heard.set(id, q.b); this.on.fast(id, q.f); }
    }
    if (this.lack.size > lacking) this.put();
  }
  gone(id) { this.met.delete(id); this.lack.delete(id); this.heard.delete(id); if (this.here.delete(id)) this.on.gone(id); }
  // Shows the whole car for a moment.
  full() { const now = performance.now(), was = now < this.until; this.until = now + 2500; if (!was) this.put(); }
  // k and b count the slow and the fast states, c names the car, w says that we are missing somebody's car. Nobody is asked for long: their page may be asleep.
  put() {
    const { room, lot, k, c, s, b, f, until, lack } = this, now = performance.now(); if (this.shut || !s) return; let w = null; for (const t of lack.values()) if (now - t < 8000) w = 1;
    room.presence({ lot, k, c, w, s: now < until ? { ...s, w: undefined } : { ...s, l: 0 }, b, f: f ?? null }).catch(() => {});
  }
  slow(s) { const c = short(s.l); this.s = s; this.k++; if (c !== this.c) { this.c = c; this.until = Math.max(this.until, performance.now() + 2500); } this.put(); }
  fast(f) { this.f = f; this.b++; this.put(); }
  // The room has closed. Walk back in, unless we are not allowed to.
  async ended(e) {
    if (this.shut || this.again) return; for (const f of this.off) f(); for (const id of [...this.met]) this.gone(id); clearTimeout(this.t); if (OVER.includes(e?.code)) { this.over = true; this.on.state('off', e.code); return; }
    this.again = true; this.on.state('lost'); await wait(Math.min(15000, 1500 * 2 ** this.tries++)); this.again = false; if (!this.shut) this.listen();
  }
  close() { if (this.shut) return; this.shut = true; clearTimeout(this.t); for (const f of this.off) f(); if (LinkWire.now === this) { LinkWire.now = null; this.room.presence(EMPTY).catch(() => {}); } }
}

/*end*/// Straight from phone to phone. Public relays only help the players find each other.
class DirectWire {
  static async open(name, on, secret) {
    if (typeof RTCPeerConnection !== 'function' || !globalThis.crypto?.subtle) { const e = new Error('no rtc'); e.never = true; throw e; } const L = await import('../vendor/trystero.js'), w = new DirectWire(); Object.assign(w, { L, on, name, secret, here: new Set(), at: performance.now() }); w.join(); return w;
  }
  join() {
    const { on, L, here } = this, r = this.r = L.joinRoom({ appId: APP, identity: 'none', maxReceiveBytes: 40000, ...(this.secret ? { password: this.secret } : null), relayConfig: { urls: RELAYS, warnOnRelayFailure: false }/*web*//*app , rtcConfig: { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] } end*/ }, this.name); this.s = r.makeAction('slow'); this.f = r.makeAction('fast');
    this.s.onMessage((d, { peerId }) => on.slow(peerId, d)); this.f.onMessage((d, { peerId }) => on.fast(peerId, d)); r.onPeerJoin(({ peerId }) => { here.add(peerId); this.say('on'); if (this.last) this.put(this.s, this.last, peerId); }); r.onPeerLeave(({ peerId }) => { here.delete(peerId); on.gone(peerId); }); r.onError(() => {});
    this.iv = setInterval(() => this.look(), 700);
  }
  put(a, d, target) { try { a.send(d, target ? { target } : undefined)?.catch?.(() => {}); } catch {} }
  // Connected as soon as some of the relays answer, or somebody is here.
  look() { const up = Object.values(this.L.getRelaySockets()).filter((x) => x?.readyState === 1).length; if (up > 1 || this.here.size) this.say('on'); else if (performance.now() - this.at > 9000) this.say('lost'); }
  say(st) { if (this.st !== st) { this.st = st; this.on.state(st); } }
  slow(s) { this.last = s; if (this.here.size) this.put(this.s, s); }
  fast(f) { if (this.here.size) this.put(this.f, f); }
  close() { clearInterval(this.iv); try { this.r.leave()?.catch?.(() => {}); } catch {} }
}

/*dev*/// Between tabs of one browser. Only used to try things out, with ?net=local in the address.
class TabWire {
  static async open(name, on) {
    const w = new TabWire(), id = w.id = Math.random().toString(36).slice(2), c = w.c = new BroadcastChannel(APP + '/' + name), here = w.here = new Set(); w.lag = +new URLSearchParams(location.search).get('lag') || 0;
    c.onmessage = async ({ data: [k, from, d, to] }) => { if (to && to !== id) return; if (w.lag) await wait(w.lag * (0.7 + Math.random() * 0.6)); if (w.shut) return; if (k === 'hi') { here.add(from); if (w.last) c.postMessage(['s', id, w.last, from]); } else if (k === 's') { here.add(from); on.slow(from, d); } else if (k === 'f') on.fast(from, d); else if (k === 'bye' && here.delete(from)) on.gone(from); };
    c.postMessage(['hi', id]); addEventListener('pagehide', w.bye = () => w.close()); setTimeout(() => on.state('on'), 60); return w;
  }
  slow(s) { this.last = s; this.c.postMessage(['s', this.id, s]); }
  fast(f) { this.c.postMessage(['f', this.id, f]); }
  close() { if (this.shut) return; this.shut = true; this.c.postMessage(['bye', this.id]); this.c.close(); removeEventListener('pagehide', this.bye); }
}

const local = () => new URLSearchParams(location.search).get('net') === 'local';/*end*/
// Which way this page can use: 'link', 'direct' or 'tabs'.
export const how = () => (/*dev*/local() ? 'tabs' : /*end*//*web*/typeof self.claude?.use === 'function' ? 'link' : /*end*/'direct');
export const connect = (name, on, secret) => ({ /*dev*/tabs: TabWire, /*end*//*web*/link: LinkWire, /*end*/direct: DirectWire })[how()].open(name, on, secret);
