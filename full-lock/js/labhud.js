// The control desk of the crash lab: pick a test, set the speed, let go, read the instruments.
import { Calls } from './hud.js';
import { Dash } from './dash.js';
import { btn, iconBtn } from './widgets.js';
import { h, set } from './dom.js';
import { TESTS } from './labplan.js';
import { RATES } from './lab.js';

export class LabHud extends Calls {
  constructor(s) {
    super(); this.s = s; this.mph = s.app.opt.unit === 'mph'; const { snd } = s.app, still = (e) => { e.addEventListener('pointerdown', (x) => x.stopPropagation()); return e; }, tap = (f) => () => { snd.ui('tap'); f(); }, pick = (t, f) => { const b = h('button', { type: 'button', role: 'radio', onclick: tap(f) }, t); return b; };
    this.dash = new Dash(s); this.el = h('div.hud.m-lab', this.dash.el, ...this.calls()); this.clock = still(iconBtn('clock', 'Slow motion', tap(() => { s.rate = RATES[(RATES.indexOf(s.rate) + 1) % RATES.length]; this.refresh(); }), { text: '1×' }));
    this.tests = Object.entries(TESTS).map(([k, t]) => { const b = pick(t.name, () => s.set(k, t.drop ?? t.v)); b._k = k; return b; });
    this.range = h('input', { type: 'range', 'aria-label': 'Speed', oninput: () => s.set(s.test, +this.range.value) }); this.val = h('b'); this.unit = h('span');
    this.desk = h('div.l-desk', h('div.l-tests', { role: 'radiogroup', 'aria-label': 'Test' }, this.tests, pick('Drive around', () => s.roam())), h('div.l-spd', h('div', this.val, this.unit), this.range), btn('Go', () => s.go(), { kind: 'go' }));
    this.note1 = h('p'); this.out = btn('Back to the tests', tap(() => s.set())); this.tl = h('div.l-tl', h('h1', 'Crash lab'), this.note1, this.out); this.card = h('div.l-card', { hidden: true, role: 'status' }); this.over = h('div.l-over', this.tl, this.card, this.desk); for (const e of [this.desk, this.out, this.card]) still(e); this.refresh();
  }
  refresh() {
    const { s } = this, t = TESTS[s.test], drop = t.drop != null, lo = drop ? 2 : 10, hi = drop ? t.max : 300; this.el.classList.toggle('ready', s.ready); this.desk.hidden = !s.ready; this.tl.hidden = !s.ready && !s.free; this.out.hidden = !s.free; if (s.ready || s.free) { this.card.hidden = true; this.at = 0; }
    for (const b of this.tests) { const on = b._k === s.test; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); if (on && this.sel !== b) { this.sel = b; b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); } }
    Object.assign(this.range, { min: lo, max: hi, step: drop ? 1 : 5 }); this.range.value = s.kmh; this.range.style.setProperty('--p', `${(s.kmh - lo) / (hi - lo) * 100}%`); set(this.val, String(Math.round(s.kmh * (this.mph && !drop ? 0.6214 : 1)))); set(this.unit, drop ? 'm high' : this.mph ? 'mph' : 'km/h');
    set(this.note1, s.free ? 'Ramps, walls and the cliff are all real.' : `${t.note}.`); set(this.clock.lastChild, s.rate === 1 ? '1×' : `1/${Math.round(1 / s.rate)}×`); this.clock.setAttribute('aria-label', s.rate === 1 ? 'Slow motion' : `Slow motion, ${Math.round(1 / s.rate)} times slower`);
  }
  struck() { this.at = 1.6; }
  update(dt) {
    const { s } = this, c = s.me.car; this.dash.update(c.reverse ? 'R' : s.ready ? 'N' : String(c.gear + 1), c.kmh < 0.8 ? 0 : c.kmh); this.fade(dt); if (this.at > 0 && (this.at -= dt * s.rate) <= 0) this.read(); if (s.ready !== this.was) { this.was = s.ready; this.refresh(); }
  }
  // The read-out after a blow.
  read() {
    const { s } = this, r = s.report(); if (!r) return; const { snd } = s.app, cm = (m) => `${Math.round(m * 100)} cm`, row = (k, v) => [h('dt', k), h('dd', v)], ends = [['Front crushed', r.front], ['Rear crushed', r.rear], ['Roof crushed', r.roof]].filter(([, m]) => m > 0.03).sort((a, b) => b[1] - a[1]).slice(0, 2), b = (t, f, kind) => btn(t, () => { snd.ui('tap'); f(); }, { kind }); this.card.hidden = false;
    this.card.replaceChildren(h('h2', 'Impact'), h('dl', ...row('Speed', `${Math.round(r.v * (this.mph ? 0.6214 : 1))} ${this.mph ? 'mph' : 'km/h'}`), ...row('Peak', `${Math.round(r.g)} g`), ...row('Energy', `${Math.round(r.kj)} kJ`), ...ends.flatMap(([k, m]) => row(k, cm(m))), ...row('Engine', r.engine > 0.85 ? 'Runs' : r.engine > 0.15 ? 'Damaged' : 'Dead'), ...row('Wheels', `${r.wheels} of 4`), ...row('Parts lost', String(r.parts))), h('div.two', b('New test', () => s.set()), b('Again', () => s.set(s.test, s.kmh, true), 'red')));
  }
}
