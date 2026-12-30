// How old somebody is, asked once and in the same words for everybody. The birthday itself is not kept: only a yes, or the month in
// which it becomes one. In the app the App Store answers instead where the law wants it to.
import { h } from './dom.js';
import { store } from './store.js';
import { AGE, APP } from './edition.js';

const month = () => { const d = new Date(); return d.getFullYear() * 12 + d.getMonth(); };
const closed = async (ui, text) => { await ui.ask({ title: 'Not open to you yet', text, yes: 'OK', no: null }); return false; };
// text: what to say to somebody who is too young. Resolves to true or false.
export async function grown(ui, text) {
  const o = store.opt, said = await APP?.age(); if (said && said.min >= AGE) return true; if (said && said.max != null && said.max < AGE) return closed(ui, text); if (o.of === 1 || (o.of > 1 && month() >= o.of)) return true; if (o.of > 1) return closed(ui, text);
  const pick = (label, L) => h('select.txt', { 'aria-label': label }, h('option', { value: '' }, label), L.map(([v, t]) => h('option', { value: v }, t))), Y = new Date().getFullYear(), m = pick('Month', Array.from({ length: 12 }, (_, i) => [i, new Date(2001, i, 1).toLocaleString('en', { month: 'long' })])), y = pick('Year', Array.from({ length: 110 }, (_, i) => [Y - i, Y - i]));
  for (;;) { if (!(await ui.ask({ title: 'When were you born?', text: 'This is asked once. Your answer stays on this device, and the date is not kept.', body: h('div.two.when', m, y), yes: 'Continue' }))) return false; if (m.value !== '' && y.value !== '') break; ui.toast('Please pick a month and a year.', 'bad'); }
  const t = (+y.value + AGE) * 12 + +m.value + 1; o.of = month() >= t ? 1 : t; store.save(); return o.of === 1 ? true : closed(ui, text);
}
