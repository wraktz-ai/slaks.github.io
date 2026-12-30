// Pages that only the app has: the small print, and what has to be agreed to before somebody goes online for the first time.
import { h, icon } from './dom.js';
import { btn } from './widgets.js';
import { store } from './store.js';
import { mail } from './safe.js';
import { grown } from './age.js';
import { TEXT } from './legal.js';
import { APP, RULES, SOURCE, VERSION } from './edition.js';

// Turns addresses inside a sentence into links.
const line = (app, t) => t.split(/(https:\/\/[^\s]+[^\s.,]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/).map((s, i) => (i % 2 ? h('a', s.includes('://') ? { href: s, target: '_blank', rel: 'noopener' } : { href: 'mailto:' + s, onclick: (e) => { e.preventDefault(); mail(app, 'Full Lock'); } }, s) : s));
const body = (app, page) => TEXT[page][1].map(([head, ...parts]) => h('section', head ? h('h2', head) : null, parts.map((p) => (Array.isArray(p) ? h('ul', p.map((x) => h('li', line(app, x)))) : h('p', line(app, p))))));
export const doc = (ui, { page }) => ({ el: h('div', ui.bar(TEXT[page][0], null, { cash: false }), h('div.scroll.doc', body(ui.app, page))), solid: true });
export const read = (ui, page) => ui.ask({ title: TEXT[page][0], body: h('div.doc.in', body(ui.app, page)), yes: 'Close', no: null });

// The last part of Settings.
export function about(ui) {
  const row = (ic, t, f) => btn(t, f, { kind: 'line', icon: ic }), wipe = async () => {
    if (!(await ui.ask({ title: 'Delete all my data?', text: 'This erases everything the game has kept on this device: cars, cash, liveries, records, settings, your name and the players you have blocked. It cannot be undone.' + (ui.app.acct?.in ? ' It signs you out. The account itself stays; you can delete that on the Account page.' : ''), yes: 'Delete everything' }))) return; store.flush = store.write = () => {}; await APP.forget(); try { localStorage.clear(); sessionStorage.clear(); } catch {} location.reload();
  };
  return h('section', h('h2', 'About'), h('div.fld.abt', row('talk', 'Help and contact', () => ui.go('doc', { page: 'help' })), row('flag', 'House rules', () => ui.go('doc', { page: 'rules' })), row('lock', 'Privacy policy', () => ui.go('doc', { page: 'privacy' })), row('star', 'Credits', () => ui.go('credits')), row('trash', 'Delete all my data', wipe)), h('p.fine', `Full Lock ${VERSION}. The cars, their makers and all the drivers in this game are made up.`));
}

// The end of the credits: the full licence texts, and where everything can be had without copy protection.
export function licences() {
  const pre = h('pre.lic'); const b = btn('Licence texts', async () => { b.remove(); pre.textContent = await fetch('licences.txt').then((r) => r.text()).catch(() => 'The text would not load.'); }, { kind: 'line' }); return h('section', h('h2', 'Licences'), h('p.fine', 'The pictures, models and recordings above were changed for this game: cut, resized, recoloured or mixed. The changed files that are under a Creative Commons licence are also available without copy protection at ', h('a', { href: SOURCE, target: '_blank', rel: 'noopener' }, SOURCE.replace('https://', '')), '.'), h('div.fld', b), pre);
}

// ---------- before going online ----------
export async function gate(ui) {
  if (!(await grown(ui, 'Online meets are not open to you at the moment. The regulars at the offline meet are always up for a race.'))) return false; const o = store.opt; if (o.rules === RULES) return true;
  const list = [['people', 'Your device connects directly to the other players. They can see your driver name, your car, how you drive, and your IP address.'], ['share', 'Relay servers help the devices find each other. They see your IP address too.'], ['flag', 'No hateful, sexual, violent or bullying names or paintwork, and no harassing anyone. We do not tolerate it. Who does it anyway is shut out.'], ['mute', 'You can hide, block or report anyone at the meet.']];
  const ok = await ui.ask({ title: 'Before you go online', body: h('div.pact', h('ul', list.map(([i, t]) => h('li', icon(i), h('span', t)))), h('p.fine', 'Under 16? Ask a parent first.'), h('div.two', btn('House rules', () => read(ui, 'rules'), { kind: 'line' }), btn('Privacy policy', () => read(ui, 'privacy'), { kind: 'line' }))), yes: 'I agree', no: 'Not now' }); if (!ok) return false; o.rules = RULES; store.save(); return true;
}
