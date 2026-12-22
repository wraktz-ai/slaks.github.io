// Three ways to reach the other players. Each carries two states per player: a slow one (who they are, their car, what they
// say) and a fast one (where the car is). Only whole states are sent, so a lost message never matters for long.
//   on: { slow(id, obj), fast(id, list), gone(id), state('on' | 'lost' | 'off', why) }
import { wait } from './dom.js';

// Meeting points for the direct connections, run by different people. Everyone has to use the same list.
const RELAYS = ['bucket.coracle.social', 'fanfares.nostr1.com', 'nostr.overmind.lol', 'nostr.azzamo.net', 'no.str.cr', 'relay.ditto.pub', 'nostr-01.yakihonne.com', 'relay.angor.io', 'nostrelay.circum.space'].map((h) => 'wss://' + h);
const APP = 'full-lock-meet-1';

// Inside claude.ai: the page's own live room, for the people the owner has invited.
const part = (r) => { try { r?.leave()?.catch?.(() => {}); } catch {} };
class LinkWire {
  static async open(name, on) {
    const room = await self.claude.use('room'); if (!room) { const e = new Error('no room'); e.never = true; throw e; } const w = new LinkWire(); Object.assign(w, { room, name, on, off: [], here: new Map(), last: {} }); await w.join(); return w;
  }
  async join() {
    const { room, name, on } = this, [a, b] = await Promise.all([room.join(name), room.join(name + '.f')]); if (this.shut) { part(a); part(b); return; } this.a = a; this.b = b; const stop = (e) => this.ended(e);
    this.off = [a.onPeers((c) => { for (const p of [...c.joined, ...c.updated]) { if ((p.isMe && p.sameTab) || p.kind === 'agent' || !p.presence.s) continue; this.here.set(p.peer, 1); on.slow(p.peer, p.presence.s); } for (const p of c.left) if (this.here.delete(p.peer)) on.gone(p.peer); }, stop),
      b.onPeers((c) => { for (const p of [...c.joined, ...c.updated]) if (!(p.isMe && p.sameTab) && Array.isArray(p.presence.f)) on.fast(p.peer, p.presence.f); }, stop),
      room.onConnection((ok) => { clearTimeout(this.t); if (ok) on.state('on'); else this.t = setTimeout(() => on.state('lost'), 2500); }, () => {})]; if (this.last.s) this.slow(this.last.s);
  }
  // One of the two rooms has closed. Walk back in, unless we are not allowed to.
  async ended(e) {
    if (this.shut || this.again) return; this.again = true; for (const f of this.off) f(); this.off = []; for (const id of this.here.keys()) this.on.gone(id); this.here.clear(); part(this.a); part(this.b); this.a = this.b = null;
    for (let k = 0; !this.shut; k++) { if (['not_permitted', 'revoked', 'not_granted', 'capability_disabled', 'capability_removed'].includes(e?.code)) { this.on.state('off', e.code); break; } this.on.state('lost'); await wait(Math.min(15000, 1500 * 2 ** k)); if (this.shut) break; try { await this.join(); this.on.state('on'); break; } catch (x) { e = x; } } this.again = false;
  }
  slow(s) { this.last.s = s; this.a?.presence({ s }).catch(() => {}); }
  fast(f) { this.b?.presence({ f }).catch(() => {}); }
  close() { this.shut = true; clearTimeout(this.t); for (const f of this.off) f(); part(this.a); part(this.b); }
}

// On a normal web page: straight from phone to phone. Public relays only help the players find each other.
class DirectWire {
  static async open(name, on, secret) {
    if (typeof RTCPeerConnection !== 'function' || !globalThis.crypto?.subtle) { const e = new Error('no rtc'); e.never = true; throw e; } const L = await import('../vendor/trystero.js'), w = new DirectWire(); Object.assign(w, { L, on, name, secret, here: new Set(), at: performance.now() }); w.join(); return w;
  }
  join() {
    const { on, L, here } = this, r = this.r = L.joinRoom({ appId: APP, identity: 'none', maxReceiveBytes: 40000, ...(this.secret ? { password: this.secret } : null), relayConfig: { urls: RELAYS, warnOnRelayFailure: false } }, this.name); this.s = r.makeAction('slow'); this.f = r.makeAction('fast');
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

// Between tabs of one browser. Only used to try things out, with ?net=local in the address.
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

const local = () => new URLSearchParams(location.search).get('net') === 'local';
// 'link', 'direct' or 'tabs': which of the three this page can use.
export const how = () => (local() ? 'tabs' : typeof self.claude?.use === 'function' ? 'link' : 'direct');
export const connect = (name, on, secret) => ({ tabs: TabWire, link: LinkWire, direct: DirectWire })[how()].open(name, on, secret);
