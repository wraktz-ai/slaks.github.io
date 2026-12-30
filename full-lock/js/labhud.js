// The control desk of the crash lab: pick a test, set the speed, let go, read the instruments.
import { Calls } from './hud.js';
import { h, icon, set } from './dom.js';
import { TESTS } from './labplan.js';
import { RATES, VIEWS } from './lab.js';
import { clamp } from './util.js';

export class LabHud extends Calls {
  constructor(s) {
    super(); this.s = s; const mph = this.mph = s.app.opt.unit === 'mph', tap = (f) => ({ onclick: () => { s.app.snd.ui('tap'); f(); } }); this.k = 0;
    this.el = h('div.hud.m-lab', h('div.h-dash', h('div.h-rev', this.rev = h('i')), h('div.h-spd', this.gear = h('em', 'N'), this.spd = h('b', '0'), h('span', mph ? 'mph' : 'km/h'))), this.card = h('div.l-card', { hidden: true }), ...this.calls());
    this.chips = Object.entries(TESTS).map(([k, t]) => h('button.l-chip', { ...tap(() => s.set(k, t.drop ?? t.v)), 'data-k': k }, t.name)); this.free = h('button.l-chip', tap(() => s.roam()), 'Drive');
    this.range = h('input', { type: 'range', min: 10, max: 300, step: 5, 'aria-label': 'Speed', oninput: () => { s.set(s.test, +this.range.value); } }); this.val = h('b'); this.unit = h('span'); this.goB = h('button.l-go', { onclick: () => { s.app.snd.ui('tap'); if (s.ready) s.go(); else s.set(); } }, this.goT = h('b', 'Go'));
    this.rateB = h('button.l-sq', tap(() => { s.rate = RATES[(RATES.indexOf(s.rate) + 1) % RATES.length]; this.refresh(); })); this.viewB = h('button.l-sq', tap(() => { s.view1 = (s.view1 + 1) % VIEWS.length; s.camAt = null; s.orb = s.orbY = 0; this.refresh(); }));
    this.over = h('div.l-desk', h('div.l-side', this.viewB, this.rateB), h('div.l-row', this.free, ...this.chips), this.bar = h('div.l-bar', h('div.l-val', this.val, this.unit), this.range, this.goB), this.tip = h('div.l-tip')); this.refresh();
  }
  refresh() {
    const { s } = this, t = TESTS[s.test], drop = s.test === 'drop'; for (const c of this.chips) c.classList.toggle('on', !s.free && c.dataset.k === s.test); this.free.classList.toggle('on', s.free); this.bar.hidden = s.free; this.range.min = drop ? 2 : 10; this.range.max = drop ? t.max : 300; this.range.step = drop ? 1 : 5; this.range.value = s.kmh; set(this.val, String(Math.round(s.kmh * (this.mph && !drop ? 0.6214 : 1)))); set(this.unit, drop ? 'm high' : this.mph ? 'mph' : 'km/h'); set(this.goT, s.ready ? 'Go' : 'Reset'); this.over.classList.toggle('run', !s.ready && !s.free); set(this.tip, s.free ? 'Drive wherever you like. Ramps, walls and the cliff are all real.' : t.note); this.rateB.replaceChildren(icon('clock'), h('span', s.rate === 1 ? '1×' : `1/${Math.round(1 / s.rate)}`)); this.viewB.replaceChildren(icon('camera'), h('span', VIEWS[s.view1])); if (s.ready || s.free) this.card.hidden = true;
  }
  struck() { this.at = 1.6; }
  update(dt) {
    const { s } = this, c = s.me.car, v = c.kmh * (this.mph ? 0.6214 : 1); this.k++; set(this.spd, String(Math.round(v < 0.8 ? 0 : v))); set(this.gear, c.reverse ? 'R' : s.ready ? 'N' : String(c.gear + 1)); this.rev.style.transform = `scaleX(${clamp(c.rpm / c.d.red, 0, 1).toFixed(3)})`; this.fade(dt);
    if (this.at > 0 && (this.at -= dt * s.rate) <= 0) this.read(); if (s.ready !== this.was) { this.was = s.ready; this.refresh(); }
  }
  // The read-out after a blow.
  read() {
    const r = this.s.report(); if (!r) return; const cm = (m) => Math.round(m * 100) + ' cm', row = (k, v) => h('div', h('span', k), h('b', v)), side = [['Front', r.front], ['Rear', r.rear], ['Roof', r.roof]].filter(([, m]) => m > 0.03).sort((a, b) => b[1] - a[1]); this.card.hidden = false;
    this.card.replaceChildren(h('h4', 'Impact'), row('Speed', Math.round(r.v * (this.mph ? 0.6214 : 1)) + (this.mph ? ' mph' : ' km/h')), row('Peak', Math.round(r.g) + ' g'), row('Energy', Math.round(r.kj) + ' kJ'), ...side.slice(0, 2).map(([k, m]) => row(k + ' crushed', cm(m))), row('Engine', r.engine > 0.85 ? 'Runs' : r.engine > 0.15 ? 'Damaged' : 'Dead'), row('Wheels', `${r.wheels} of 4`), row('Parts lost', String(r.parts)));
  }
}
