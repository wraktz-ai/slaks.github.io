// Looking after each other at a meet: who you have blocked, who has been shut out, and telling the makers about somebody.
import { store } from './store.js';
import { h, icon } from './dom.js';
import { btn } from './widgets.js';
import { foul } from './words.js';
import { cleanName } from './share.js';
import { APP, BANS, SUPPORT } from './edition.js';

// A number of its own for this device, so that a block still holds tomorrow. It says nothing about who is holding it.
export const uid = () => { const o = store.opt; if (!o.uid) { o.uid = Array.from(crypto.getRandomValues(new Uint8Array(14)), (v) => 'abcdefghjkmnpqrstuvwxyz23456789'[v % 31]).join(''); store.save(); } return o.uid; };
export const blocked = (u) => !!u && Object.hasOwn(store.opt.block ?? {}, u);
export const blocks = () => Object.entries(store.opt.block ?? {}).sort((a, b) => b[1].t - a[1].t);
export function block(u, name) { if (!u) return; const L = { ...store.opt.block, [u]: { n: name, t: Date.now() } }, K = Object.keys(L); while (K.length > 300) delete L[K.shift()]; store.opt.block = L; store.save(); }
export function unblock(u) { const L = { ...store.opt.block }; delete L[u]; store.opt.block = L; store.save(); }
// Everyone who has been shut out for breaking the house rules. Without a connection to the list nobody is.
export async function bans() { if (!BANS) return new Set(); try { const c = new AbortController(), t = setTimeout(() => c.abort(), 4000), r = await fetch(BANS, { cache: 'no-cache', signal: c.signal }), L = r.ok ? await r.json() : []; clearTimeout(t); return new Set(Array.isArray(L) ? L.filter((x) => typeof x === 'string') : []); } catch { return new Set(); } }

// Takes over what somebody typed as their name. Returns false when it had to be changed for the others' sake.
export function setName(text) { const ok = !foul(text); store.opt.name = cleanName(text); store.save(); return ok; }

const REASONS = ['The name', 'Words or pictures on the car', 'Ruining races on purpose', 'Something else'];
// What to do about another player: nothing, hide them, block them, or report them as well.
export function care(app, e) {
  const n = app.net, end = () => { d.close(); d.remove(); }, opt = (ic, t, sub, f) => h('button.m-op', { type: 'button', onclick: () => { app.snd.ui('tap'); end(); f(); } }, icon(ic), h('span', h('b', t), h('small', sub))), gone = (why) => { app.session?.hud?.say?.(why, 2.5); };
  const d = h('dialog.dlg.m-care', h('h2', e.name), opt('mute', 'Hide', 'Until you leave this meet.', () => { n.mute(e.id2); gone(`${e.name} is hidden`); }), opt('lock', 'Block', 'You will not see this player again, at any meet.', () => { n.block(e.id2); gone(`${e.name} is blocked`); }), SUPPORT ? opt('flag', 'Report and block', 'Tells the makers of the game what happened.', () => report(app, e)) : null, h('div.dlg-b', btn('Cancel', end, { kind: 'line', snd: 'back' })));
  d.addEventListener('cancel', (x) => { x.preventDefault(); end(); }); d.addEventListener('click', (x) => { if (x.target === d) end(); }); document.body.append(d); d.showModal();
}
async function report(app, e) {
  const n = app.net, where = n.where(), u = n.idOf(e.id2) ?? 'unknown', car = `${e.def.make} ${e.def.name}`; n.block(e.id2); let why = 0; const more = h('textarea.code.m-why', { rows: 3, maxLength: 400, placeholder: 'What happened?', 'aria-label': 'What happened?' }), list = h('div.m-rs', { role: 'radiogroup', 'aria-label': 'Reason' }, REASONS.map((t, i) => h('button' + (i ? '' : '.on'), { type: 'button', role: 'radio', 'aria-checked': String(!i), onclick: (x) => { why = i; for (const b of list.children) { const on = b === x.currentTarget; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); } } }, t)));
  if (!(await app.ui.ask({ title: `Report ${e.name}`, text: 'They are blocked already. What was wrong?', body: h('div', list, more), yes: 'Write the report' }))) return;
  const body = [`Reason: ${REASONS[why]}`, more.value.trim() ? `What happened: ${more.value.trim()}` : null, '', `Player: ${e.name}`, `Player number: ${u}`, `Car: ${car}`, `Where: ${where}`, `When: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`].filter((x) => x != null).join('\n'); mail(app, `Full Lock report: ${REASONS[why].toLowerCase()}`, body);
}
// Opens a letter to the makers. Where there is no mail program the text can be copied.
export async function mail(app, subject, body = '') {
  if (APP ? await APP.mail(SUPPORT, subject, body) : (location.href = `mailto:${SUPPORT}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`)) return; const t = h('textarea.code', { readOnly: true, rows: 6, 'aria-label': 'Message' }); t.value = `${SUPPORT}\n${subject}\n\n${body}`.trim(); if (!(await app.ui.ask({ title: 'Write to us', text: `Send this to ${SUPPORT}.`, body: t, yes: 'Copy', no: 'Close' }))) return; try { await navigator.clipboard.writeText(t.value); app.ui.toast('Copied', 'good'); } catch { app.ui.toast('Copying is blocked here.', 'bad'); }
}
