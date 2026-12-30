// Player accounts: an e-mail address, a password, and a copy of the garage that follows you to every device. Nobody needs one to play.
// The service behind it is Firebase: its sign-in service and one database entry per player, spoken to directly. See ACCOUNTS.md.
import { store } from './store.js';
import { SERVICE } from './service.js';
import { APP } from './edition.js';
import { cleanName, squash, unsquash } from './share.js';
import { own, shared } from './ids.js';

const KEY = 'fulllock.account', AUTH = SERVICE?.auth ?? 'https://identitytoolkit.googleapis.com/v1/', TOKEN = SERVICE?.token ?? 'https://securetoken.googleapis.com/v1/token', GAP = 12000, ROOM = 6e6;
const SAY = {
  taken: 'There is already an account with this e-mail address. Sign in instead.', wrong: 'The e-mail address or the password is not right.', mail: 'That does not look like an e-mail address.', weak: 'Please use a longer password, at least 8 characters.', many: 'Too many tries. Wait a few minutes, then try again.',
  closed: 'This account has been closed. Write to us if you think that is a mistake.', again: 'Please sign in again.', off: 'Accounts are not available right now. Try again later.', net: 'No connection. Try again in a moment.', big: 'This garage is too big to be saved.',
};
const CODES = { EMAIL_EXISTS: 'taken', INVALID_LOGIN_CREDENTIALS: 'wrong', EMAIL_NOT_FOUND: 'wrong', INVALID_PASSWORD: 'wrong', INVALID_EMAIL: 'mail', MISSING_EMAIL: 'mail', INVALID_RECIPIENT_EMAIL: 'mail', WEAK_PASSWORD: 'weak', MISSING_PASSWORD: 'weak', PASSWORD_DOES_NOT_MEET_REQUIREMENTS: 'weak', TOO_MANY_ATTEMPTS_TRY_LATER: 'many', USER_DISABLED: 'closed', TOKEN_EXPIRED: 'again', USER_NOT_FOUND: 'again', INVALID_REFRESH_TOKEN: 'again', INVALID_ID_TOKEN: 'again', CREDENTIAL_TOO_OLD_LOGIN_AGAIN: 'again' };
export class Refused extends Error { constructor(kind) { super(SAY[kind] ?? SAY.off); this.kind = kind; } }
const call = async (url, o) => { try { return await fetch(url, { ...o, signal: AbortSignal.timeout?.(20000) }); } catch { throw new Refused('net'); } };

// ---------- what goes into the account ----------
// The player's things only. Settings belong to the device, sandbox try-outs count for nothing, and pictures never leave the device:
// a mark stays in their place, and the device that has the picture puts it back.
const MINE = ['v', 'cash', 'cars', 'cur', 'stars', 'lost', 'best', 'saved', 'runs', 'earned', 'rep', 'wins', 'seen'], mark = (s) => { let k = 2166136261; for (let i = 0; i < s.length; i++) k = Math.imul(k ^ s.charCodeAt(i), 16777619); return (k >>> 0).toString(36) + s.length.toString(36); }, marks = new Map(), picMark = (s) => { let m = marks.get(s); if (!m) { if (marks.size > 300) marks.clear(); marks.set(s, m = mark(s)); } return m; };
const eachLivery = (d, f) => ({ ...d, cars: Object.fromEntries(Object.entries(d.cars ?? {}).map(([k, s]) => [k, s?.livery ? { ...s, livery: f(s.livery) } : s])), saved: (d.saved ?? []).map((x) => (x?.lv ? { ...x, lv: f(x.lv) } : x)) }), decals = (f) => (L) => ({ ...L, decals: (Array.isArray(L.decals) ? L.decals : []).map((d) => (d.k === 'img' ? f(d) : d)) });
export function pack() {
  const d = store.d.real ?? store.d, o = { name: store.opt.name }; for (const k of MINE) if (d[k] !== undefined) o[k] = d[k]; o.cars = { ...d.other, ...o.cars }; const { slow, home, ...seen } = d.seen ?? {}; o.seen = seen;
  return shared(eachLivery(o, decals(({ src, ...x }) => (src ? { ...x, pic: picMark(src) } : x))));
}
function unpack(o) {
  const have = new Map(); for (const d of [store.d, store.d.real ?? {}]) eachLivery(d, decals((x) => { if (x.src) have.set(picMark(x.src), x.src); return x; })); const { name, ...d } = eachLivery(own(o), decals((x) => (have.has(x.pic) ? { ...x, src: have.get(x.pic) } : x))), { slow, home } = store.d.seen ?? {};
  return { ...d, seen: { ...d.seen, ...(slow ? { slow } : {}), ...(home ? { home } : {}) }, quick: store.d.quick, meet: store.d.meet, opt: { ...store.opt, sandbox: false, ...(typeof name === 'string' ? { name: cleanName(name) } : {}) } };
}
const blank = () => { const d = store.d.real ?? store.d; return !d.runs && !d.earned && Object.keys(d.cars).length < 2; };
export const sum = (d) => ({ cars: Object.keys(d.cars ?? {}).length, cash: d.cash ?? 0, stars: Object.values(d.stars ?? {}).reduce((a, b) => a + b, 0) });

export class Account {
  static get can() { return !!SERVICE; }
  // on: { change() when something to show has changed, clash(there, here) resolves to 'mine' or 'theirs', take(save) loads another save, free() resolves when nothing would be interrupted, out(text) says that the player was signed out }
  constructor(on) { this.on = on; this.A = null; this.state = ''; this.busy = null; try { this.A = JSON.parse(localStorage.getItem(KEY)); } catch {} this.gap = GAP; if (!this.A) APP?.vault?.(''); const was = store.sync; store.sync = () => { was?.call(store); this.touch(); }; }
  get in() { return !!this.A; } get mail() { return this.A?.mail ?? ''; } get at() { return this.A?.at ?? 0; } get sure() { return this.A?.sure !== false; }
  keep() { const s = this.A ? JSON.stringify(this.A) : ''; try { if (s) localStorage.setItem(KEY, s); else localStorage.removeItem(KEY); } catch {} APP?.keep(KEY, s); this.on.change(); }
  say(s) { if (this.state !== s) { this.state = s; this.on.change(); } }
  async ask(what, body) {
    const r = await call(`${AUTH}accounts:${what}?key=${SERVICE.key}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json().catch(() => ({})); if (r.ok) return j; throw new Refused(CODES[String(j.error?.message ?? '').split(/[ :]/)[0]] ?? 'off');
  }
  // The key that opens the player's own entry. It lasts an hour and is renewed with the long one, which the phone keeps safe.
  async pass() {
    if (this.id && Date.now() < this.until) return this.id; const rt = (await APP?.vault?.()) ?? this.A?.rt; if (!rt) throw this.thrown('again');
    const r = await call(`${TOKEN}?key=${SERVICE.key}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(rt)}` }), j = await r.json().catch(() => ({})); if (!r.ok) { const k = CODES[String(j.error?.message ?? '').split(/[ :]/)[0]] ?? 'off'; throw k === 'again' || k === 'closed' ? this.thrown(k) : new Refused(k); } await this.hold(j.id_token, j.refresh_token, j.expires_in); return this.id;
  }
  async hold(id, rt, sec) { this.id = id; this.until = Date.now() + (sec - 300) * 1000; if (APP?.vault) await APP.vault(rt); else this.A.rt = rt; }
  // Signed out by the service: the password was changed elsewhere, or the account is closed or gone.
  thrown(k) { const e = new Refused(k); this.drop(); this.on.out(k === 'again' ? 'You were signed out. Please sign in again.' : e.message); return e; }
  drop() { this.A = null; this.id = null; clearTimeout(this.t); this.state = ''; APP?.vault?.(''); this.keep(); }

  // ---------- in and out ----------
  async open(j, mail) { this.id = null; this.A = { uid: j.localId, mail }; await this.hold(j.idToken, j.refreshToken, j.expiresIn); await this.look().catch(() => {}); this.keep(); }
  async look() { const u = (await this.ask('lookup', { idToken: await this.pass() })).users?.[0]; if (u && this.A) { this.A.sure = !!u.emailVerified; this.A.mail = u.email ?? this.A.mail; this.keep(); } }
  async create(mail, word) { if (word.length < 8) throw new Refused('weak'); await this.open(await this.ask('signUp', { email: mail, password: word, returnSecureToken: true }), mail); this.verify().catch(() => {}); await this.sync(); }
  async enter(mail, word) { await this.open(await this.ask('signInWithPassword', { email: mail, password: word, returnSecureToken: true }), mail); await this.sync(); }
  async verify() { await this.ask('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken: await this.pass() }); }
  // Says nothing about whether there is such an account.
  async forgot(mail) { try { await this.ask('sendOobCode', { requestType: 'PASSWORD_RESET', email: mail }); } catch (e) { if (e.kind !== 'wrong') throw e; } }
  async change(old, word) { if (word.length < 8) throw new Refused('weak'); const j = await this.ask('signInWithPassword', { email: this.mail, password: old, returnSecureToken: true }), k = await this.ask('update', { idToken: j.idToken, password: word, returnSecureToken: true }); await this.hold(k.idToken ?? j.idToken, k.refreshToken ?? j.refreshToken, k.expiresIn ?? j.expiresIn); this.keep(); }
  async leave() { if (this.dirty()) await this.push().catch(() => {}); this.drop(); }
  // First the garage, then the account itself, so nothing is left behind that nobody can reach any more.
  async remove(word) { const j = await this.ask('signInWithPassword', { email: this.mail, password: word, returnSecureToken: true }); clearTimeout(this.t); await this.busy?.catch(() => {}); const r = await call(this.url(j.idToken), { method: 'DELETE' }); if (!r.ok) throw new Refused('off'); await this.ask('delete', { idToken: j.idToken }); this.drop(); }

  // ---------- keeping the garages in step ----------
  url(id) { return `${SERVICE.db}/saves/${this.A.uid}.json?auth=${id}`; }
  async read() { const r = await call(this.url(await this.pass()), { cache: 'no-store' }); if (!r.ok) throw new Refused(r.status === 401 || r.status === 403 ? 'again' : 'off'); const j = await r.json(); if (!j) return null; const d = await unsquash(j.s, 2e6, ROOM); if (!d?.cars) throw new Refused('off'); return { n: j.n, at: j.at, d }; }
  // Something here that the account does not have yet.
  dirty() { return this.in && mark(JSON.stringify(pack())) !== this.A.last; }
  touch() { if (!this.in || this.t || this.stuck) return; this.t = setTimeout(() => { this.t = 0; if (this.dirty()) this.push().catch(() => {}); }, this.gap); }
  // Each version has a number, and the service only takes the one that follows its own. So an old garage never wipes out a newer one from another device.
  push(quick) { return (this.busy ??= this.send(quick).finally(() => { this.busy = null; if (this.dirty()) this.touch(); })); }
  async send(quick) {
    this.say('saving'); try {
      const o = pack(), last = mark(JSON.stringify(o)), s = await squash(o), uid = this.A.uid, n = (this.A.n ?? 0) + 1; if (s.length > 9e5) throw new Refused('big'); const body = JSON.stringify({ n, s, at: { '.sv': 'timestamp' } }), r = await call(this.url(await this.pass()), { method: 'PUT', body, headers: { 'content-type': 'application/json' }, keepalive: !!quick && body.length < 6e4 });
      if ((r.status === 401 || r.status === 403) && Date.now() - (this.asked ?? 0) > 60000) { this.asked = Date.now(); this.stuck = true; setTimeout(() => this.sync().catch(() => {}), 0); return; } if (!r.ok) throw new Refused('off'); const j = await r.json().catch(() => null); if (this.A?.uid !== uid) return; Object.assign(this.A, { n, last, at: j?.at ?? Date.now() }); this.asked = 0; this.gap = GAP; this.keep(); this.say('');
    } catch (e) { this.gap = Math.min(300000, this.gap * 2); this.say(e.kind === 'again' ? 'again' : 'wait'); throw e; }
  }
  // Compares both sides. Where only one has moved on, it wins; where both have, the player decides.
  sync() { return (this.syncing ??= this.compare().catch((e) => { this.say(e.kind === 'again' ? 'again' : 'wait'); throw e; }).finally(() => { this.syncing = null; this.stuck = false; if (this.dirty()) this.touch(); })); }
  async compare() {
    if (!this.in) return; await this.busy?.catch(() => {}); const uid = this.A.uid, there = await this.read(); if (this.A?.uid !== uid) return; this.stuck = false; if (!there) { this.A.n = 0; await this.push(); return; }
    if (there.n === this.A.n) { if (this.dirty()) await this.push(); else this.say(''); return; } const known = this.A.last != null; await this.on.free(); let who = known && !this.dirty() ? 'theirs' : !known && blank() ? 'theirs' : null; if (!who) { who = await this.on.clash({ at: there.at, ...sum(there.d) }, sum(pack())); if (this.A?.uid !== uid) return; } this.A.n = there.n;
    if (who === 'theirs') { await this.on.take(unpack(there.d)); if (this.A?.uid !== uid) return; Object.assign(this.A, { last: mark(JSON.stringify(pack())), at: there.at }); this.keep(); this.say(''); } else { this.A.last = null; await this.push(); }
  }
}
