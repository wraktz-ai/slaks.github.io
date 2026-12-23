// Motorcycle mode: the page it starts from, the paint booth with the rider's leathers, and small pictures of a motorcycle in its own colours.
import { h, icon } from './dom.js';
import { badge, btn, carPic, colours, seg } from './widgets.js';
import { store, CAR } from './store.js';
import { BIKES } from './bikes.js';
import { EVENTS, SERIES, nextEvent } from './career.js';
import { bars, garage, heading } from './screens.js';
import { FINISHES } from './livery.js';
import { money } from './util.js';

// ---------- pictures ----------
// A white motorcycle from the studio is tinted part by part. The mask holds its three painted parts, one below the other.
const shots = new Map(), shot = (src) => { let p = shots.get(src); if (!p) { p = new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => { shots.delete(src); res(null); }; i.src = src; }); shots.set(src, p); } return p; };
export function bikeThumb(def, s) {
  const C = s.livery.colors; if (C.slice(0, 3).every((x, i) => x === def.livery.colors[i])) return carPic(def.id);
  const W = 400, H = 160, sheet = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')]; }, [c, x] = sheet(); c.className = 'pic';
  Promise.all([shot(`img/side/${def.id}.webp`), shot(`img/side/${def.id}-m.webp`)]).then(([lit, mask]) => {
    if (!lit || !mask) return; const [t, g] = sheet(); for (let k = 0; k < 3; k++) { g.globalCompositeOperation = 'copy'; g.drawImage(mask, 0, k * H, W, H, 0, 0, W, H); g.globalCompositeOperation = 'source-in'; g.fillStyle = C[k]; g.fillRect(0, 0, W, H); x.drawImage(t, 0, 0); }
    x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'multiply'; x.drawImage(lit, 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(lit, 0, 0); c.dataset.on = 1;
  }); return c;
}

// ---------- the page motorcycle mode starts from ----------
export function moto(ui, a) {
  if (!store.kind(true)) return garage(ui, { tab: 'moto', sel: 'cb500' }); // none in the garage yet
  const { app } = ui, mine = BIKES.filter((b) => store.owned(b.id)), si = SERIES.findIndex((s) => s.bike), ev = EVENTS.filter((e) => e.si === si), got = ev.reduce((n, e) => n + (store.d.stars[e.id] ?? 0), 0), nx = nextEvent(store.d.stars, ev), all = ev.every((e) => store.d.stars[e.id] > 0);
  let id = mine.some((b) => b.id === a.id) ? a.id : store.kind(true); const info = h('div.info'), row = h('div.mo-b', { role: 'radiogroup', 'aria-label': 'Your motorcycles' });
  // Looking around changes nothing: the motorcycle is taken once something is chosen.
  const take = (f) => () => { store.pick(id); f(); }, quick = (m) => take(() => { store.d.quick = { ...store.d.quick, bmode: m }; store.save(); ui.go('quick'); }), show = () => app.stage.show(CAR[id], store.d.cars[id]);
  const draw = () => { info.replaceChildren(h('div.info-h', heading(CAR[id]), badge(store.rating(id))), bars(CAR[id], store.d.cars[id])); row.replaceChildren(...mine.map((b) => h('button.mo-p' + (b.id === id ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': String(b.id === id), 'aria-label': `${b.make} ${b.name}`, onclick: () => { id = b.id; show(); draw(); } }, bikeThumb(b, store.d.cars[b.id]), h('span', b.name)))); };
  const go = (ic, t, sub, f, end) => h('button.mo', { type: 'button', onclick: f }, icon(ic), h('span', h('b', t), h('small', sub)), end ?? icon('right'));
  const el = h('div', info, h('aside.sheet', ui.bar('Motorcycles', '単車'), h('div.scroll.mo-l', mine.length > 1 ? row : null,
    go('map', 'Ride the bay', 'City, mountain and coast. Ramps for backflips', take(() => ui.go('roam'))), go('star', SERIES[si].name, all ? 'Every event won' : `Next: ${nx.name}`, take(() => ui.go('career', { si })), h('span.mo-s', h('b', String(got)), `/${ev.length * 3}`)),
    go('up', 'Stunt run', 'Wheelies, stoppies, knee-downs and air for points', quick('stunt')), go('flag', 'Race', 'Up to five other riders', quick('race')), go('clock', 'Time attack', 'You, the clock and your own ghost', quick('time')), go('bolt', 'Drag strip', 'Quarter mile with the front wheel in the air', quick('drag')),
    go('cash', 'Motorcycle dealer', `${BIKES.length - mine.length ? `${BIKES.length - mine.length} more to ride` : 'You own them all'}`, () => ui.go('garage', { tab: 'moto', sel: BIKES.find((b) => !store.owned(b.id))?.id ?? id })), h('p.fine', app.input.touch ? 'Hold the arrow button and the gas for a wheelie, with the brake for a stoppie. In the air the same button turns you over: gas for a backflip, brake for a front flip.' : 'Hold Space and the gas for a wheelie, with the brake for a stoppie. In the air Space turns you over: gas for a backflip, brake for a front flip.')),
  h('div.foot', btn('Paint', take(() => ui.go('paint')), { icon: 'paint' }), btn('Tune', take(() => ui.go('tune')), { kind: 'red', icon: 'wrench' }))));
  draw(); show(); return { el, shot: 'home', keep: () => ({ id }), leave: () => { if (store.d.cur !== id) app.stage.show(store.def, store.setup); }, shown: () => row.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' }) };
}

// ---------- the paint booth ----------
// Ready-made schemes: the painted parts from the largest to the smallest, then stripes and helmet.
const SCHEMES = [['#101114', '#c9a24a', '#c9a24a', '#c9a24a'], ['#f2f2ee', '#e0102c', '#14151a', '#e0102c'], ['#14151a', '#39e06a', '#14151a', '#39e06a'], ['#1f55c8', '#ffd400', '#f2f2ee', '#ffd400'], ['#ff7a00', '#14151a', '#14151a', '#ff7a00'], ['#5b3df5', '#39d5ff', '#14151a', '#39d5ff'], ['#0c5a36', '#efe7d2', '#14151a', '#efe7d2'], ['#8c9096', '#ff5a1f', '#23262b', '#ff5a1f'], ['#e23a7a', '#ffffff', '#14151a', '#7fe0ff']];
const SUITS = ['#e8e9ec', '#8d9298', '#3a4150', '#23262c', '#101114', '#46512f', '#c8102e', '#ff7a00', '#ffd400', '#0c7a43', '#1f6fd6', '#123aa8', '#5b3df5', '#e23a7a'], RIMS = ['#f2f2ee', '#c4c7cc', '#8d9298', '#4a4d54', '#1a1b1e', '#c9a24a', '#8a5a2b', '#e0102c', '#ff7a00', '#ffd400', '#0c7a43', '#1f6fd6', '#5b3df5', '#e23a7a'];
export function bikePaint(ui, a) {
  const { app } = ui, def = store.def, s = store.setup, L = s.livery, stock = def.livery, st = app.stage; let tab = a.tab ?? 'paint', t = 0; s.rider ??= {};
  const body = h('div.scroll.tn'), put = (done) => { st.apply(s, !done); if (done) { clearTimeout(t); t = setTimeout(() => store.save(), 150); } }, sec = (title, el, sub) => h('section.og', h('h2', title, sub ?? null), el);
  const ink = (i) => (c, done) => { L.colors = L.colors.map((x, k) => (k === i ? c : x)); put(done); }, wear = (k) => (c, done) => { s.rider = { ...s.rider, [k]: c }; if (!c) delete s.rider[k]; put(done); };
  // Finishes are bought once per motorcycle, as with a car.
  const finish = async (k) => { const c = store.opt.sandbox ? 0 : store.itemCost(`finish:${k}`), was = L.finish; L.finish = k; put(false); if (c) { const no = () => { L.finish = was; put(true); draw(); }; if (!store.can(c)) { no(); ui.broke(c); return; } if (!(await ui.ask({ title: `${FINISHES[k].name} paint?`, text: `${money(c)}, yours for this motorcycle from now on.`, yes: `Pay ${money(c)}` }))) { no(); return; } store.buyItem(`finish:${k}`); app.snd.ui('buy'); ui.money(); } else app.snd.ui('spray'); put(true); draw(); };
  const scheme = (C, rim) => { L.colors = L.colors.map((x, i) => (i > 2 || def.zones[i] ? C[i] : x)); if (def.zones.filter(Boolean).length < 2 && C[3] === C[0]) L.colors[3] = C[1]; s.rim = { ...s.rim, color: rim }; app.snd.ui('spray'); put(true); draw(); };
  const chip = (C, name, on) => h('button.sch' + (on ? '.on' : ''), { type: 'button', 'aria-label': name, 'data-snd': 'none', onclick: () => scheme(C, name === 'Factory colours' ? def.rimColor : C[3]) }, C.filter((_, i) => i > 2 || def.zones[i]).slice(0, 3).map((c) => h('i', { style: { background: c } })));
  const views = {
    paint: () => { const same = (C) => def.zones.every((z, i) => !z || C[i] === L.colors[i]) && C[3] === L.colors[3]; return [sec('Ready-made', h('div.schs', chip(stock.colors, 'Factory colours', same(stock.colors)), SCHEMES.map((C, i) => chip(C, `Scheme ${i + 1}`, same(C))))), ...def.zones.map((z, i) => (z ? sec(z, colours({ label: z, val: L.colors[i], on: ink(i) })) : null)), sec('Wheels', colours({ label: 'Wheel colour', val: s.rim.color, on: (c, done) => { s.rim = { ...s.rim, color: c }; put(done); }, list: RIMS })),
      sec('Finish', h('div.os', { role: 'radiogroup', 'aria-label': 'Finish' }, Object.entries(FINISHES).map(([k, f]) => { const c = store.opt.sandbox ? 0 : store.itemCost(`finish:${k}`), on = L.finish === k; return h('button.oo' + (on ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': String(on), 'data-snd': 'none', onclick: () => finish(k) }, h('span', f.name), h('small' + (on ? '.fit' : c ? '.cost' : ''), on ? 'On the bike' : c ? money(c) : 'Owned')); })))]; },
    rider: () => { const R = s.rider; return [sec('Leathers', colours({ label: 'Leathers', val: R.suit ?? null, none: 'Standard leathers', on: wear('suit'), list: SUITS })), sec('Stripes', colours({ label: 'Stripes', val: R.trim ?? null, none: 'Same as the bike', on: wear('trim') })), sec('Helmet', colours({ label: 'Helmet', val: R.helmet ?? null, none: 'Same as the bike', on: wear('helmet') })), sec('Matching colour', colours({ label: 'Matching colour', val: L.colors[3], on: ink(3) }), h('small', 'Stripes and helmet left on “same as the bike” wear this one'))]; },
  };
  const draw = () => { const y = body.scrollTop; body.replaceChildren(...views[tab]().filter(Boolean)); body.scrollTop = y; }, look = () => { st.man(tab === 'rider'); st.focus(tab === 'rider' ? 'rider' : 'home'); };
  const el = h('div', h('div.info.bare', heading(def)), h('aside.sheet', ui.bar('Paint', '塗装'), h('div.tabs', seg([['paint', 'Bike', 'bike'], ['rider', 'Rider', 'helmet']], tab, (v) => { tab = v; body.scrollTop = 0; draw(); look(); }, 'What to paint')), body, h('div.foot', btn('Done', () => ui.back(), { kind: 'red', icon: 'check', snd: 'none' }))));
  st.show(def, s); draw(); return { el, shot: tab === 'rider' ? 'rider' : 'home', shown: look, keep: () => ({ tab }), leave: () => { clearTimeout(t); store.save(); st.man(false); } };
}
