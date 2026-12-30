// What is drawn over the car meet: speed, a map of the lot, who is there, and everything you can say or do to them.
import { h, icon, set } from './dom.js';
import { btn, iconBtn, badge, trackMap } from './widgets.js';
import { TRACKS, trackById } from './tracks.js';
import { Calls } from './hud.js';
import { rating } from './physics.js';
import { care } from './safe.js';
import { EDGE, BAYS, ISLANDS, PAD } from './lotplan.js';
import { clamp, deg, money } from './util.js';

const SVG = 'http://www.w3.org/2000/svg', svg = (t, a) => { const e = document.createElementNS(SVG, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
// Everything a driver can say. Only the number travels between players.
export const LINES = ['Hello!', 'Nice car!', 'Nice slide!', 'Follow me', 'Line up?', 'One more?', 'Good race', 'Too close!', 'Thanks!', 'Be right back', 'Yes', 'No'];
// Laps for a race that starts at a meet: about two minutes on every track.
export const LAPS = { park: 3, minami: 2, sakura: 1, harbor: 2, neon: 1, canyon: 1, snow: 2 };
const K = 0.82, X = (x) => 50 - (x - 0.5) * K, Y = (z) => 50 - z * K;

export class MeetHud extends Calls {
  constructor(s) {
    super(); this.s = s; const app = s.app, D = (c, label, ic, on) => { const b = h('button.ib', { type: 'button', 'aria-label': label, title: label }, icon(ic)), put = (v) => (e) => { e.preventDefault(); e.stopPropagation(); if (v) try { b.setPointerCapture(e.pointerId); } catch {} b.classList.toggle('on', v); on(v); }; b.addEventListener('pointerdown', put(true)); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, put(false)); b.addEventListener('contextmenu', (e) => e.preventDefault()); return b; }, T = (b) => { b.addEventListener('pointerdown', (e) => e.stopPropagation()); return b; };
    this.el = h('div.hud.m-meet'); this.tl = h('div.h-tl', h('div.h-info', h('span', 'Kaminari PA'), this.cash1 = h('span.h-best')), this.map());
    this.dash = h('div.h-dash', h('div.h-ang', this.arc = this.gauge(), this.ang = h('b')), h('div.h-rev', this.rev = h('i')), h('div.h-spd', this.gear = h('em', '1'), this.spd = h('b', '0'), h('span', app.opt.unit === 'mph' ? 'mph' : 'km/h')), this.nosb = h('div.h-nos', this.nos = h('i'))); this.nosb.hidden = !s.me.car.d.nitro;
    this.hype = h('div.m-hype', h('i')); this.el.append(this.tl, this.hype, this.dash, ...this.calls());
    // things to touch, in front of the driving controls
    this.who = T(h('button.m-who', { type: 'button', onclick: () => this.list() }, h('i'), this.whoT = h('span', 'Regulars only')));
    this.soc = h('div.m-soc', D('horn', 'Horn', 'horn', (v) => { s.hornOn = v; }), D('flash', 'Flash the lights', 'lamp', (v) => { s.flashOn = v; }), T(iconBtn('talk', 'Say something', () => this.talk())));
    this.lines = h('div.m-lines', { hidden: true, role: 'menu' }, LINES.map((t, i) => T(h('button', { type: 'button', role: 'menuitem', onclick: () => { this.lines.hidden = true; s.speak(i); } }, t))));
    this.near = h('div.m-card', { hidden: true }); this.big = h('div.m-look', { hidden: true }); this.ask1 = h('div.m-ask', { hidden: true, role: 'status' }); this.over = h('div.m-over', this.who, this.soc, this.lines, this.near, this.big, this.ask1); this.k = 0; this.count();
  }
  gauge() { const e = svg('svg', { viewBox: '0 0 120 40' }); e.append(svg('path', { d: 'M8 36A74 74 0 0 1 112 36', class: 'g0' })); this.need = svg('path', { d: 'M8 36A74 74 0 0 1 112 36', class: 'g1', pathLength: 100, 'stroke-dasharray': '0 100' }); e.append(this.need); return e; }
  // The lot from above: tar, islands, skid pad, bays, and a dot for every car.
  map() {
    const e = svg('svg', { viewBox: '0 0 100 100', class: 'h-map m-map' }), { x0, x1, z, r } = EDGE, R = r * K; e.append(svg('path', { d: `M${X(x1)} ${Y(z)}H${X(x0) - R}A${R} ${R} 0 0 1 ${X(x0)} ${Y(z) + R}V${Y(-z) - R}A${R} ${R} 0 0 1 ${X(x0) - R} ${Y(-z)}H${X(x1)}Z`, class: 'lot' }), svg('circle', { cx: X(PAD.x), cy: Y(PAD.z), r: PAD.r * K, class: 'pad' }));
    for (const b of BAYS) e.append(svg('rect', { x: X(b.x) - 2.1, y: Y(b.z) - 0.95, width: 4.2, height: 1.9, class: 'bay' })); for (const s of ISLANDS) e.append(svg('rect', { x: X(s.x + s.hx), y: Y(s.z + s.hz), width: s.hx * 2 * K, height: s.hz * 2 * K, class: 'isl' })); e.append(svg('path', { d: `M${X(x1) - 1.4} ${Y(57)}V${Y(-33)}`, class: 'shop' }));
    this.dots = new Map(); this.dotG = svg('g', {}); this.meDot = svg('path', { d: 'M0-4.6 3.3 3.8 0 2-3.3 3.8Z', class: 'me' }); e.append(this.dotG, this.meDot); return e;
  }
  dot(c, e) { let d = this.dots.get(e); if (!d) { d = svg('circle', { r: e.net ? 3.6 : 1.9, class: e.net ? 'ot' : 'reg' }); this.dots.set(e, d); this.dotG.append(d); } d.setAttribute('cx', X(c.x).toFixed(1)); d.setAttribute('cy', Y(c.z).toFixed(1)); d.style.display = e.away ? 'none' : ''; }

  // ---------- who is here ----------
  count() { const n = this.s.app.net, st = n?.status ?? 'off', k = n?.drivers?.length ?? 0; this.who.dataset.st = st; set(this.whoT, st === 'on' ? (k ? `${k + 1} drivers online` : 'Online, just you') : st === 'joining' ? 'Connecting' : st === 'lost' ? 'Reconnecting' : 'Regulars only'); }
  list() {
    const { s } = this, n = s.app.net, L = s.others.filter((o) => !o.away), row = (o) => h('div.m-row' + (o.net ? '.net' : ''), h('span', h('b', o.name), h('small', `${o.def.make} ${o.def.name}`)), badge(rating(o.def, o.setup)), btn('Look', () => { end(); s.look(o); }, { kind: 'line' }), o.net ? iconBtn('mute', `Hide, block or report ${o.name}`, () => { end(); care(s.app, o); }) : null), end = () => { d.close(); d.remove(); };
    const net = L.filter((o) => o.net), reg = L.filter((o) => !o.net), d = h('dialog.dlg.m-list', h('h2', 'At the meet'), n?.where ? h('p.m-where', n.where()) : null, net.map(row), n?.muted?.size ? btn(`Show ${n.muted.size} hidden`, () => { n.unmute(); end(); }, { kind: 'line' }) : null, h('h3', 'Regulars'), reg.map(row), h('div.dlg-b', btn('Close', () => end(), { kind: 'red', snd: 'back' })));
    d.addEventListener('cancel', (e) => { e.preventDefault(); end(); }); d.addEventListener('click', (e) => { if (e.target === d) end(); }); document.body.append(d); d.showModal(); this.dlg = d;
  }
  talk() { this.lines.hidden = !this.lines.hidden; }

  // ---------- the car next to you ----------
  acts(e) { const { s } = this; return [this.nodB = btn(e.nod ? 'Respected' : 'Respect', () => s.respect(e), { icon: 'fist', off: e.nod, kind: 'line' }), btn('Race', () => this.race(e), { icon: 'flag', kind: 'red' }), e.net ? iconBtn('mute', `Hide, block or report ${e.name}`, () => care(s.app, e)) : null].filter(Boolean); }
  card(e) { this.near.hidden = !e || !!this.s.eye; if (!e) return; const b = (x) => { x.addEventListener('pointerdown', (v) => v.stopPropagation()); return x; }; this.near.replaceChildren(h('div.m-ct', h('b', e.name), h('span', `${e.def.make} ${e.def.name}`), badge(rating(e.def, e.setup))), h('div.m-cb', b(btn('Look', () => this.s.look(e), { icon: 'eye', kind: 'line' })), this.acts(e).map(b))); }
  nod(e) { if (this.nodB && (this.s.near === e || this.s.eye?.e === e)) { this.nodB.disabled = true; set(this.nodB.querySelector('span'), 'Respected'); } }
  // Title page of the car the camera is circling.
  looking(e) {
    this.el.classList.toggle('eye', !!e); this.over.classList.toggle('eye', !!e); this.s.app.hudRoot.classList.toggle('eye', !!e); this.near.hidden = true; this.big.hidden = !e; this.lines.hidden = true; if (!e) { if (this.s.near) this.card(this.s.near); return; } const { s } = this, b = (x) => { x.addEventListener('pointerdown', (v) => v.stopPropagation()); return x; }, D = e.def;
    this.big.replaceChildren(h('div.m-bt', h('small', `${D.make}, ${D.year}`), h('h2', D.name), h('p', e.say ? `“${e.say[0]}”` : D.note), h('span', h('b', e.name), badge(rating(D, e.setup)))), h('div.m-bb', b(iconBtn('left', 'Previous car', () => s.step1(-1))), this.acts(e).map(b), b(iconBtn('right', 'Next car', () => s.step1(1)))), b(iconBtn('x', 'Back to your car', () => s.look(null), { kind: 'cl', snd: 'back' })));
  }
  shown(b) { if (b) this.say(`On show in bay ${b.id}. People will come to you.`, 4); }
  cash(n, why, cls) { const e = h('div.pop.m-pay' + (cls ? '.' + cls : ''), h('b', why), h('span', '+' + money(n))); this.pops.append(e); while (this.pops.children.length > 3) this.pops.firstChild.remove(); setTimeout(() => e.remove(), 2300); set(this.cash1, '+' + money(this.s.tonight)); }

  update(dt) {
    const s = this.s, c = s.me.car, o = s.app.opt; this.k++; const v = Math.abs(c.vx) < 0.3 && c.speed < 0.5 ? 0 : c.kmh * (o.unit === 'mph' ? 0.6214 : 1); set(this.spd, String(s.burn ? 0 : Math.round(v))); set(this.gear, c.reverse ? 'R' : s.rev ? 'N' : String(c.gear + 1)); const r = clamp(c.rpm / c.d.red, 0, 1); this.rev.style.transform = `scaleX(${r.toFixed(3)})`; this.dash.classList.toggle('red', r > 0.93); if (!this.nosb.hidden) this.nos.style.transform = `scaleX(${c.nos.toFixed(3)})`;
    const a = Math.abs(deg(c.beta)), on = a > 9 && a < 110 && c.speed > 4; this.dash.classList.toggle('drift', on); if (on) { set(this.ang, Math.round(a) + '°'); this.need.setAttribute('stroke-dasharray', `${clamp(a / 70, 0, 1) * 100} 100`); } this.hype.classList.toggle('on', s.run > 60); this.hype.firstChild.style.transform = `scaleX(${clamp(s.run / 900, 0, 1).toFixed(3)})`;
    if (this.k % 3 === 0) { for (const e of s.moving) this.dot(e.car, e); if (this.k % 60 === 3) for (const e of s.others) this.dot(e.car, e); this.meDot.setAttribute('transform', `translate(${X(c.x).toFixed(1)} ${Y(c.z).toFixed(1)}) rotate(${(-deg(c.psi)).toFixed(0)})`); } this.fade(dt); const idle = !s.eye && s.show?.t > 7; if (idle !== this.idle) { this.idle = idle; s.app.hudRoot.classList.toggle('rest', idle); }
  }
  gone(e) { this.dots.get(e)?.remove(); this.dots.delete(e); }
  // Where to race: one tap picks the place and sends the question.
  race(e) {
    const { s } = this, end = () => { d.close(); d.remove(); }, go = (m, tr) => { end(); if (e.away) { this.say(`${e.name} has gone`, 2.5); return; } s.app.challenge(e, { m, tr, la: LAPS[tr] ?? 2 }); }, opt = (m, t, sub) => h('button.m-tr', { type: 'button', onclick: () => go(m, t.id) }, h('img', { src: `img/tracks/${t.id}.webp`, alt: '', loading: 'lazy', draggable: false }), trackMap(t.id), h('span', h('b', t.name), h('small', sub)));
    const d = h('dialog.dlg.m-race', h('h2', `Race ${e.name}`), h('p', e.net ? 'They get to say yes or no.' : `${e.def.name} against your ${s.me.def.name}. ${e.name} will hold back enough to keep it close.`), h('div.m-trs', opt('drag', trackById.strip, '1/4 mile'), TRACKS.map((t) => opt('race', t, `${LAPS[t.id] ?? 2} ${LAPS[t.id] === 1 ? 'lap' : 'laps'}`))), h('div.dlg-b', btn('Not now', end, { kind: 'line', snd: 'back' }))); d.addEventListener('cancel', (x) => { x.preventDefault(); end(); }); d.addEventListener('click', (x) => { if (x.target === d) end(); }); document.body.append(d); d.showModal(); this.dlg = d;
  }
  // The question that is in the air right now, if there is one.
  deal() {
    const n = this.s.app.net, D = n?.duel, el = this.ask1, b = (x) => { x.addEventListener('pointerdown', (v) => v.stopPropagation()); return x; }; el.hidden = !D || !['ask', 'asked', 'yes'].includes(D.st); if (el.hidden) { el.replaceChildren(); return; } const t = trackById[D.o.tr], what = D.o.m === 'drag' ? `${t.name}, 1/4 mile` : `${t.name}, ${D.o.la} ${D.o.la === 1 ? 'lap' : 'laps'}`;
    el.replaceChildren(h('div', h('b', D.st === 'asked' ? `${D.p.name} wants to race` : D.st === 'ask' ? `Waiting for ${D.p.name}` : 'It is on'), h('span', what)), D.st === 'asked' ? h('div', b(btn('Not now', () => n.answer(false), { kind: 'line', snd: 'back' })), b(btn('Race', () => n.answer(true), { kind: 'red', icon: 'flag' }))) : D.st === 'ask' ? h('div', b(btn('Never mind', () => n.cancel(), { kind: 'line', snd: 'back' }))) : null);
  }
  // Closes whatever is open when the meet ends.
  shut() { for (const d of document.querySelectorAll('dialog.m-list,dialog.m-race')) { d.close(); d.remove(); } }
}
