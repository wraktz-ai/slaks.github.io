// Every menu page apart from the tuning shop and the paint booth.
import { h, icon, set } from './dom.js';
import { btn, iconBtn, seg, slider, toggle, badge, stars, trackMap, trackPath, carPic, songBar } from './widgets.js';
import { CREDITS, LICENCE } from './credits.js';
import { store, CARS, CAR } from './store.js';
import { SERIES, EVENTS, EVENT, MAIN, MILES, KINDS, after, isOpen, nextEvent, payout, eventCfg, starsFor, rivals, rivalSetup, driftGoals, driftLaps } from './career.js';
import { TRACKS, trackById } from './tracks.js';
import { stats, rating, klass, ENGINES } from './physics.js';
import { CAMS, /*web*/VIEWS, /*end*/medal } from './session.js';
import { Input } from './input.js';
/*web*/import { Cloud } from './cloud.js';
import { Offline } from './offline.js';/*end*/
import { stockSetup } from './carview.js';
import { designThumb } from './livery.js';
import { fitted, goalOf } from './tuner.js';
import { blocks, setName, unblock } from './safe.js';
import { clamp, fmt, lapTime, lerp, money, ordinal } from './util.js';
/*web*//*app import { about } from './pages.js'; end*/

const total = () => EVENTS.reduce((a, e) => a + (store.d.stars[e.id] ?? 0), 0);
const kph = (v) => (store.opt.unit === 'mph' ? `${Math.round(v * 0.6214)} mph` : `${Math.round(v)} km/h`);
export const heading = (def) => h('div.np-t', h('span', def.make), h('b', def.name));

// ---------- home ----------
export function home(ui) {
  const { app } = ui, d = store.def, e = nextEvent(store.d.stars), done = MAIN.every((x) => store.d.stars[x.id] > 0), strip = SERIES.findIndex((x) => x.id === 'drag'), slab = (t, sub, f, o = {}) => h('button.slab' + (o.first ? '.a' : ''), { type: 'button', onclick: f }, h('b', t), o.fresh ? h('em', 'New') : null, h('small', sub));
  /*web*/const vb = iconBtn('vr', 'Play in VR', () => ui.go('vr')); vb.hidden = true; app.headset().then((ok) => { vb.hidden = !ok; });
  const fs = app.wide || document.fullscreenElement ? iconBtn('full', 'Full screen', () => app.full(!document.fullscreenElement)) : null;/*end*/
  const el = h('div', h('header.mast', h('h1', 'FULL LOCK')), h('div.corner', songBar(app), h('span.cash', store.opt.sandbox ? 'Sandbox' : money(store.cash)), /*web*/Cloud.here ? h('claude-share', { hidden: true }, iconBtn('share', 'Share', () => {})) : null, vb, fs, /*end*/app.acct ? iconBtn('user', app.acct.in ? `Account, signed in as ${app.acct.mail}` : 'Account', () => ui.go('account'), { on: app.acct.in }) : null, iconBtn('gear', 'Settings', () => ui.go('settings'))),
    h('div.cover', h('nav', { 'aria-label': 'Drive' }, slab('Career', done ? `${total()} of ${EVENTS.length * 3} stars` : `Next: ${e.name}, ${e.series.name}`, () => ui.go('career'), { first: true }), slab('Quick race', 'Any track, any mode', () => ui.go('quick')), slab('Car meet', store.d.rep ? `Respected by ${store.d.rep} ${store.d.rep === 1 ? 'player' : 'players'}` : 'Show off and race other players', () => ui.go('meet')), slab('Drag strip', 'Quarter-mile duels', () => ui.go('career', { si: strip })), slab('Crash lab', 'Walls, ramps and a cliff', () => { store.d.seen.lab = 1; store.save(); tilt(ui); app.drive({ mode: 'lab', track: 'lab' }); }, { fresh: !store.d.seen.lab })), h('div.trio', btn('Garage', () => ui.go('garage'), { icon: 'car' }), btn('Tune', () => ui.go('tune'), { icon: 'wrench' }), btn('Paint', () => ui.go('paint'), { icon: 'paint' }))),
    /*web*/navigator.standalone === false && self === top && !store.d.seen.home ? h('div.tipc', h('p', h('b', 'Playing on an iPhone?'), ' For full screen, tap Share, then Add to Home Screen. Do it before you start: that copy keeps its own garage.'), iconBtn('x', 'Close', (e) => { store.d.seen.home = 1; store.save(); e.currentTarget.parentNode.remove(); })) : null,/*end*/
    h('button.np', { type: 'button', 'aria-label': `Your car: ${d.make} ${d.name}. Open garage.`, onclick: () => ui.go('garage') }, heading(d), badge(store.rating())));
  return { el, shot: 'home', inset: (land, W, H) => (land ? { l: Math.min(430, W * 0.43), r: 0, t: 30, b: 30 } : { t: 64, b: H - el.querySelector('.np').offsetTop + 6 }), back: () => false, drag: app };
}

// ---------- career ----------
const goalText = (e) => {
  if (e.kind === 'drag') { const b = e.who ?? e.series.boss; return e.boss ? [[3, store.owned(b.car) ? `Beat ${b.name}` : `Beat ${b.name} and take the ${CAR[b.car].name}`]] : [[3, 'Win by 4 car lengths'], [2, 'Win by 2 car lengths'], [1, `Beat ${b.name}`]]; }
  if (e.kind === 'race') { if (e.boss) { const b = e.series.boss; return [[3, store.owned(b.car) ? `Beat ${b.name}` : `Beat ${b.name} and take the ${CAR[b.car].name}`]]; } return [[3, 'Win'], [2, 'Finish 2nd'], [1, 'Finish 3rd']]; }
  const lost = store.d.lost[e.id] ?? 0; if (e.kind === 'drift') return eventCfg(e, lost).goals.map((g, i) => [i + 1, `${fmt(g)} points`]).reverse();
  if (e.kind === 'tandem') return [[3, 'Win by 12 or more'], [2, 'Win on the judges’ cards']]; return [[3, 'Match the reference lap'], [2, `Within ${Math.round((medal(1) - 1) * 100)}%`], [1, `Within ${Math.round((medal(0, Math.min(5, lost)) - 1) * 100)}%`]];
};
const metaText = (e) => { if (e.kind === 'drag') { const b = e.who ?? e.series.boss; return [`${b.name}, ${CAR[b.car].name}`, MILES[Math.round(e.d)], e.pro ? 'Pro tree' : null].filter(Boolean).join(' · '); } const L = e.kind === 'drift' ? driftLaps(e.track) : e.laps, t = trackById[e.track].name + (e.rev ? ', reversed' : ''); return [KINDS[e.kind].name, L ? `${L} lap${L > 1 ? 's' : ''}` : null, e.kind === 'race' && !e.boss ? `${e.n + 1} cars` : null, e.track !== e.series.track || e.rev ? t : null].filter(Boolean).join(' · '); };
export function career(ui, a) {
  const st = store.d.stars, all = store.opt.sandbox, nx = nextEvent(st), mine = (i) => EVENTS.filter((e) => e.si === i), si = a.si ?? (a.id ? EVENT[a.id].si : nx.si), S = SERIES[si]; let open = a.id ?? EVENTS.filter((e) => e.si === si).find((e) => isOpen(e, st, all) && !(st[e.id] > 0))?.id ?? null; const my = store.rating();
  const nav = h('nav.ser', { 'aria-label': 'Series' }, SERIES.map((s, i) => { const ev = mine(i), n = ev.reduce((x, e) => x + (st[e.id] ?? 0), 0), lock = !isOpen(ev[0], st, all); return h('button' + (i === si ? '.on' : ''), { type: 'button', 'aria-current': i === si ? 'page' : null, onclick: () => ui.refresh({ si: i }) }, h('b', s.name), lock ? icon('lock') : h('span', `${n}/${ev.length * 3}`)); }));
  const list = h('div.evs'), draw = () => list.replaceChildren(...EVENTS.filter((e) => e.si === si).map((e) => {
    const ok = isOpen(e, st, all), on = open === e.id, got = st[e.id] ?? 0, low = my < e.r - 14, row = h('div.ev' + (on ? '.on' : '') + (e.boss ? '.boss' : '') + (ok ? '' : '.no'), h('button.ev-h', { type: 'button', disabled: !ok, 'aria-expanded': String(on), onclick: () => { open = on ? null : e.id; draw(); } }, h('span.ev-i', icon(ok ? KINDS[e.kind].icon : 'lock')), h('span.ev-n', h('b', e.name), h('small', metaText(e))), stars(got), h('span.ev-p', money(e.pay))));
    if (on && ok) row.append(h('div.ev-b', S.side && e.who ? h('blockquote', carPic(e.who.car), h('p', `“${e.who.line}”`, h('cite', `${e.who.name}, ${CAR[e.who.car].make} ${CAR[e.who.car].name}`))) : null, h('ul', goalText(e).map(([n, t]) => h('li', stars(n), h('span', t)))), h('div.ev-r', h('p' + (low ? '.low' : ''), `Suggested rating ${e.r}. Yours is ${my}.`), low ? btn('Upgrade', () => ui.go('tune', { goal: goalOf(e.kind) }), { kind: 'line' }) : null), btn('Start', () => start(ui, e), { kind: 'go' }))); return row;
  }));
  draw(); const el = h('div', ui.bar('Career', { right: h('span.allst', icon('star', 'on'), `${total()}/${EVENTS.length * 3}`) }), h('div.car-g', nav, h('section.spread.scroll', h('header', h('div', h('h2', S.name), h('p', S.blurb)), h('div.sp-map', trackMap(S.track))), S.side ? null : h('blockquote', carPic(S.boss.car), h('p', `“${S.boss.line}”`, h('cite', `${S.boss.name}, ${CAR[S.boss.car].make} ${CAR[S.boss.car].name}`))), list)));
  return { el, solid: true, keep: () => ({ si, id: open }), shown: () => { nav.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' }); } };
}
function start(ui, e) { const c = eventCfg(e, store.d.lost[e.id]); tilt(ui); if (e.kind === 'drift' && !store.d.seen.tut) { c.tips = lessons(ui.app.input.touch, store.opt); c.taught = () => { store.d.seen.tut = 1; store.save(); }; } ui.app.drive(c); }
// iOS forgets the permission between visits, so ask again on the tap that starts a drive.
const tilt = async (ui) => { if (store.opt.steer !== 'tilt' || (await Input.askTilt())) return; store.opt.steer = 'pads'; store.save(); ui.app.input.build(); ui.toast('No tilt sensor here, so the arrows are back.', 'bad'); };

// The first drift run explains itself one step at a time.
const lessons = (touch, o) => {
  const hb = touch ? 'the handbrake' : 'Space'; let held = 0; return [
    { t: o.autogas ? 'The car drives itself forward. You steer.' : touch ? 'Hold GAS to pull away.' : 'Hold the up arrow to pull away.', done: (s) => s.me.car.speed > 9 },
    { t: `Steer into the bend and tap ${hb}.`, max: 40, done: (s) => Math.abs(s.me.car.beta) > 0.4 && s.me.car.speed > 6 },
    { t: 'Stay on the gas and keep steering into the bend to hold the slide.', max: 45, done: (s) => { const on = Math.abs(s.me.car.beta) > 0.25 && s.me.car.speed > 6; held = on ? held + 1 : 0; return held > 100; } },
    { t: 'Yellow poles are clipping points. Slide past as close as you dare.', max: 14, done: (s) => s.score.clips > 0 }, { t: 'Straighten up for a moment to bank your points.', max: 12, done: (s) => s.score.total > 0 }];
};

// ---------- quick race ----------
const LEVELS = { easy: { name: 'Easy', k: 0.93, s: 0.35, t: 0.2, b: 0.26, p: 0.82 }, medium: { name: 'Medium', k: 1, s: 0.6, t: 0.5, b: 0.18, p: 0.92 }, hard: { name: 'Hard', k: 1.05, s: 0.92, t: 0.88, b: 0.06, p: 1 } };
export function quick(ui) {
  const q = (store.d.quick = { mode: 'race', track: 'minami', rev: false, laps: 0, n: 4, lv: 'medium', dist: 402.34, pro: false, dlv: 'medium', ...store.d.quick }), body = h('div.q-opt.scroll'), grid = h('div.q-tr', { role: 'radiogroup', 'aria-label': 'Track' }), save = () => store.save();
  const strip = () => { const t = trackById.strip; grid.replaceChildren(h('div.tr.on', h('img', { src: 'img/tracks/strip.webp', alt: '', draggable: false }), trackMap('strip'), h('span.tr-n', h('b', t.name), h('small', t.place))), h('dl.recs', ...DISTS.flatMap(([d, n]) => { const b = store.d.best[`drag:${Math.round(d)}`]; return [h('dt', n), h('dd', b ? `${b.v.toFixed(3)} s` : 'No run yet', b && CAR[b.car] ? h('small', CAR[b.car].name) : null)]; }))); };
  const map = () => { if (q.mode === 'drag') { strip(); return; } grid.replaceChildren(...TRACKS.map((t) => { const p = trackPath(t.id), b = store.d.best[`${q.mode}:${t.id}${q.rev ? 'r' : ''}`]; return h('button.tr' + (t.id === q.track ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': String(t.id === q.track), onclick: () => { q.track = t.id; q.laps = 0; save(); map(); opts(); } }, h('img', { src: `img/tracks/${t.id}.webp`, alt: '', loading: 'lazy', draggable: false }), trackMap(t.id, q.rev), h('span.tr-n', h('b', t.name), h('small', `${t.kind}, ${(p.len / 1000).toFixed(1)} km`)), b ? h('span.tr-b', icon('star', 'on'), q.mode === 'time' || q.mode === 'race' ? lapTime(b.v) : fmt(b.v)) : null); })); };
  const dl = () => (q.mode === 'drift' ? driftLaps(q.track) : trackById[q.track].laps), step = (label, v, lo, hi, on) => { const o = h('b', String(v)), set = (x) => { v = clamp(x, lo, hi); o.textContent = v; a.disabled = v <= lo; b.disabled = v >= hi; on(v); }, a = iconBtn('minus', `Fewer ${label}`, () => set(v - 1)), b = iconBtn('plus', `More ${label}`, () => set(v + 1)); a.disabled = v <= lo; b.disabled = v >= hi; return h('div.stp', h('span', label), a, o, b); };
  const opts = () => { const m = q.mode, laps = q.laps || dl(); if (m === 'drag') { body.replaceChildren(h('div.q-row', seg(DISTS, q.dist, (v) => { q.dist = v; save(); }, 'Distance')), h('div.q-row', seg([['solo', 'Solo'], ...Object.entries(LEVELS).map(([k, l]) => [k, l.name])], q.dlv, (v) => { q.dlv = v; save(); opts(); }, 'Rival')), h('div.q-row', seg([[false, 'Sportsman tree'], [true, 'Pro tree']], q.pro, (v) => { q.pro = v; save(); }, 'Light tree')), h('p.q-tip', q.dlv === 'solo' ? 'You against the clock, for the best time your car can do.' : 'Warm the tyres, leave on green and hit every shift.')); return; } body.replaceChildren(...[
    h('div.q-row', seg([[false, 'Forward'], [true, 'Reverse']], q.rev, (v) => { q.rev = v; save(); map(); }, 'Direction')), m === 'race' || m === 'drift' || m === 'time' ? h('div.q-n', step('laps', laps, 1, 9, (v) => { q.laps = v; save(); }), m === 'race' ? step('rivals', q.n, 1, 5, (v) => { q.n = v; save(); }) : null) : null, m === 'race' || m === 'tandem' ? h('div.q-row', seg(Object.entries(LEVELS).map(([k, l]) => [k, l.name]), q.lv, (v) => { q.lv = v; save(); }, 'Difficulty')) : null,
    h('p.q-tip', { race: 'First over the line. Grip driving, no drift points.', drift: 'Hold slides, link corners and brush the poles for points.', tandem: 'Lead one pass, chase the next. Judges score both.', time: 'Beat the reference lap set for your car. Your best run comes back as a ghost.', free: 'No clock, no rivals. Drive until you have had enough.' }[m])].filter(Boolean)); };
  const el = h('div', ui.bar('Quick race'), h('div.q-m', seg(Object.entries(KINDS).filter(([k]) => k !== 'meet' && k !== 'lab').map(([k, v]) => [k, v.name, v.icon]), q.mode, (v) => { q.mode = v; q.laps = 0; save(); map(); opts(); }, 'Mode')), h('div.q-g', h('div.scroll.q-l', grid), h('div.q-s', body, h('div.q-go', h('button.np.mini', { type: 'button', onclick: () => ui.go('garage') }, heading(store.def), badge(store.rating())), btn('Start', () => { tilt(ui); ui.app.drive(quickCfg(q)); }, { kind: 'go' })))));
  map(); opts(); return { el, solid: true, shown: () => grid.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' }) };
}
const DISTS = [[201.17, '1/8 mile'], [402.34, '1/4 mile'], [804.67, '1/2 mile']];
// Rivals are picked to match the car as it will be driven.
const myRating = (mode) => { const g = store.opt.autotune && goalOf(mode); return g ? rating(store.def, { ...store.setup, parts: fitted(store.setup, g) }) : store.rating(); };
function quickCfg(q) {
  if (q.mode === 'drag') { const c = { mode: 'drag', track: 'strip', dist: q.dist, pro: q.pro, quick: q.dlv }, l = LEVELS[q.dlv]; if (l) { c.rivals = rivals(1, myRating('drag'), Math.floor(Math.random() * 1e6), l.s); c.edge = { easy: 1.07, medium: 1.03, hard: 1.004 }[q.dlv]; } return c; }
  const l = LEVELS[q.lv], r = myRating(q.mode), seed = Math.floor(Math.random() * 1e6), laps = q.laps || (q.mode === 'drift' ? driftLaps(q.track) : trackById[q.track].laps), c = { mode: q.mode, track: q.track, rev: q.rev, laps, quick: q.lv }; if (q.mode === 'race') { c.rivals = rivals(q.n, r * l.k, seed, l.s); c.band = l.b; c.pace = l.p; } if (q.mode === 'drift') c.goals = driftGoals(q.track, laps);
  if (q.mode === 'tandem') { const v = rivals(1, r, seed, l.t)[0]; v.skill = l.t; c.rivals = [v]; } return c;
}

// ---------- garage and dealer ----------
export function bars(def, setup, was) {
  const s = stats(def, setup), o = was ? stats(def, was) : null, mph = store.opt.unit === 'mph', row = (t, v, max, txt, old, up = 1) => { const d = old == null ? 0 : (v - old) * up; return h('div.bar-s', h('span', t), h('div', h('i', { style: { transform: `scaleX(${clamp((up > 0 ? v : max - v) / (up > 0 ? max : max), 0.03, 1)})` } })), h('b' + (Math.abs(d) < 1e-3 ? '' : d > 0 ? '.up' : '.low'), txt)); };
  return h('div.bars', row('Power', s.power, 1500, `${Math.round(s.power)} hp`, o?.power), row('Weight', s.weight, 2600, `${fmt(s.weight)} kg`, o?.weight, -1), row(mph ? '0–60' : '0–100', s.zero, 10.5, `${(mph ? s.zero * 0.955 : s.zero).toFixed(1)} s`, o?.zero, -1), row('Top speed', s.top, 440, kph(s.top), o?.top), row('Grip', s.grip - 0.6, 0.95, `${s.grip.toFixed(2)} g`, o ? o.grip - 0.6 : null), row('Drift', s.drift, 100, String(Math.round(s.drift)), o?.drift));
}
export function garage(ui, a) {
  const { app } = ui, mine = () => CARS.filter((c) => store.owned(c.id)); let tab = a.tab ?? 'mine', sel = a.sel ?? store.d.cur, timer = 0; const list = h('div.cl.scroll', { role: 'radiogroup', 'aria-label': 'Cars' }), info = h('div.info'), foot = h('div.foot');
  // Your own cars show their own paint.
  const pics = new Map(), own = (c) => { let p = pics.get(c.id); if (!p) { const lv = store.d.cars[c.id].livery; p = designThumb(lv.design, lv, c, 106, 42, 5); p.className = 'pic'; pics.set(c.id, p); } return p; };
  const setup = (id) => store.d.cars[id] ?? stockSetup(CAR[id]), show = () => { clearTimeout(timer); timer = setTimeout(() => { if (ui.cur?.el === el) app.stage.show(CAR[sel], setup(sel)); }, 30); };
  const pick = (id) => { sel = id; if (store.owned(id) && tab === 'mine') store.pick(id); show(); draw(); };
  const draw = () => {
    const L = tab === 'mine' ? mine() : [...CARS].sort((x, y) => x.price - y.price), d = CAR[sel], s = setup(sel), have = store.owned(sel), top = list.scrollTop;
    list.replaceChildren(...L.map((c) => { const o = store.owned(c.id), rr = rating(c, setup(c.id)); return h('button.cr' + (c.id === sel ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': String(c.id === sel), onclick: () => pick(c.id) }, tab === 'mine' ? own(c) : carPic(c.id), h('span.cr-n', h('small', c.make), h('b', c.name)), badge(rr), h('span.cr-p', tab === 'mine' ? (c.id === store.d.cur ? 'Driving' : '') : o ? 'Owned' : money(c.price))); })); list.scrollTop = top;
    info.replaceChildren(h('div.info-h', heading(d), h('p.spec', h('b', `${d.year}, ${ENGINES[s.swap ?? d.spec.engine].name}, ${d.spec.drive}`), d.note)), bars(d, s));
    foot.replaceChildren(...(have ? [tab === 'mine' ? btn('Sell', () => sell(sel), { kind: 'line', off: mine().length < 2 }) : null, btn('Paint', () => { store.pick(sel); ui.go('paint'); }, { icon: 'paint' }), btn('Tune', () => { store.pick(sel); ui.go('tune'); }, { kind: 'red', icon: 'wrench' })] : [btn('Test drive', () => { tilt(ui); app.drive({ mode: 'free', track: 'park', car: sel, setup: stockSetup(d), test: sel }); }, { icon: 'wheel' }), btn(store.opt.sandbox ? 'Add to garage' : `Buy ${money(d.price)}`, () => buy(sel), { kind: 'red', snd: 'none', icon: 'cash' })]).filter(Boolean));
  };
  const sell = async (id) => { const v = store.sellPrice(id); if (!(await ui.ask({ title: `Sell the ${CAR[id].name}?`, text: `You get ${money(v)}. Its parts and paint go with it.`, yes: `Sell for ${money(v)}` }))) return; store.sell(id); app.snd.ui('buy'); ui.money(); sel = store.d.cur; show(); draw(); ui.toast(`Sold for ${money(v)}`); };
  const buy = async (id) => { const d = CAR[id]; if (!store.can(d.price)) { ui.broke(d.price); return; } if (!store.opt.sandbox && !(await ui.ask({ title: `Buy the ${d.name}?`, text: `${money(d.price)} out of ${money(store.cash)}.`, yes: 'Buy it' }))) return; store.buyCar(id); app.snd.ui('buy'); ui.money(); tab = 'mine'; tabs.pick('mine'); ui.toast(`The ${d.name} is yours`, 'good'); draw(); app.stage.focus('home'); };
  const tabs = seg([['mine', `Your cars (${mine().length})`], ['shop', 'Dealer']], tab, (v) => { tab = v; if (v === 'mine' && !store.owned(sel)) { sel = store.d.cur; show(); } draw(); }, 'List');
  const el = h('div', info, h('aside.sheet', ui.bar('Garage'), h('div.tabs', tabs), list, foot)); draw(); if (sel !== store.d.cur || app.stage.view?.def.id !== sel) show();
  return { el, shot: 'home', keep: () => ({ tab, sel }), leave: () => { clearTimeout(timer); if (!store.owned(sel) || sel !== store.d.cur) app.stage.show(store.def, store.setup); }, shown: () => list.querySelector('.on')?.scrollIntoView({ block: 'center' })};
}

// ---------- settings ----------
export function settings(ui) {
  const { app } = ui, o = store.opt, save = (k) => (v) => { o[k] = v; store.save(); }, vol = (k, t) => slider({ label: t, val: o[k], fmt: (v) => Math.round(v * 100), on: (v) => { o[k] = v; app.snd.setVol({ master: o.master, engine: o.engine, fx: o.fx, music: o.music }); }, end: () => store.save() }), sec = (t, ...k) => h('section', h('h2', t), ...k), lab = (t, x) => h('div.fld', h('b', t), x);
  const name = h('input.txt', { type: 'text', maxLength: 12, value: o.name, autocomplete: 'off', spellcheck: false, 'aria-label': 'Driver name', onchange: (e) => { if (!setName(e.target.value)) ui.toast('Please pick another name.', 'bad'); e.target.value = o.name; } }), ts = slider({ label: 'Tilt sensitivity', min: 0.5, max: 2, step: 0.05, val: o.tilt, fmt: (v) => v.toFixed(2), on: save('tilt') }); ts.hidden = o.steer !== 'tilt';
  const el = h('div', ui.bar('Settings'), h('div.scroll.set', h('div.set-g', sec('Driving', lab('Steering', steerSeg(ui, (v) => { ts.hidden = v !== 'tilt'; })), ts, lab('Driving help', seg([[1, 'Full'], [0.5, 'Half'], [0, 'Off']], o.assist, save('assist'), 'Driving help')), h('p.fine', 'Full catches slides for you, follows the road in races and brakes for corners.'), toggle('Automatic gas', o.autogas, save('autogas'), 'The car accelerates by itself. You steer and brake.'), toggle('Best tune in every event', o.autotune, save('autotune'), 'Sets your car up for each track by itself. Free runs keep your own set-up.'), toggle('Manual gears', o.manual, save('manual'), 'Adds shift buttons. E and Q on a keyboard.'), toggle('Swap sides', !!o.side, (v) => { save('side')(v ? 1 : 0); app.input.build(); }, 'Pedals on the left, steering on the right.'), app.input.touch ? btn('Move and resize the buttons', () => ui.go('arrange'), { kind: 'line', icon: 'hand' }) : null),
    sec('Crashes', lab('Damage', seg([['off', 'Off'], ['light', 'Light'], ['full', 'Full']], o.damage, save('damage'), 'Damage')), h('p.fine', 'Full bends the car and what is under it: engine, steering, wheels. Light only bends the bodywork. Off keeps every car in one piece.'), toggle('Slow motion', o.slowmo, save('slowmo'), 'Slows time down for a moment in a big crash.')),
    sec('Sound', vol('master', 'Volume'), vol('engine', 'Engine'), vol('fx', 'Tyres and hits'), vol('music', 'Music'), songBar(app, 'wide')), sec('Picture', lab('Detail', seg([['auto', 'Auto'], ['low', 'Low'], ['med', 'Medium'], ['high', 'High']], o.quality, (v) => { o.quality = v; delete store.d.seen.slow; store.save(); app.setQuality(); }, 'Detail')), lab('Frame rate', seg([[60, '60'], [30, '30, saves battery'], [0, 'As fast as it goes']], o.fps, save('fps'), 'Frame rate')), /*web*/(app.wide || document.fullscreenElement) && self === top && app.input.touch ? toggle('Full screen races', o.wide, save('wide'), 'Hides the browser bars when a race starts.') : null,/*end*/ lab('Speed in', seg([['kmh', 'km/h'], ['mph', 'mph']], o.unit, save('unit'), 'Speed unit')), lab('Camera', seg(CAMS.map((c, i) => [i, c]), o.cam, save('cam'), 'Camera')), toggle('Camera shake', o.shake, save('shake')), 'vibrate' in navigator ? toggle('Vibration', o.buzz, save('buzz')) : null),
    /*web*/sec('Virtual reality', btn('Play in VR', () => ui.go('vr'), { kind: 'line', icon: 'vr' })),/*end*/
    sec('Online', toggle('Plain paint for strangers', o.plain, save('plain'), 'Leaves the stickers off other players’ cars at a meet.'), btn('Blocked players', () => shut(ui), { kind: 'line', icon: 'mute' })),
    sec('Game', app.acct ? lab('Account', btn(app.acct.in ? app.acct.mail : 'Create or sign in', () => ui.go('account'), { kind: 'line', icon: 'user' })) : null, lab('Driver name', name), toggle('Sandbox', o.sandbox, (v) => { store.setSandbox(v); ui.money(); }, 'Everything is free and every event is open. Nothing bought, won or sold in it is kept when it is turned off.'), h('div.fld', h('b', 'Save file'), h('div.two', btn('Start over', async () => { if (await ui.ask({ title: 'Start over?', text: `This erases your cars, cash, liveries and records on this device${app.acct?.in ? ' and in your account' : ''}. It cannot be undone.`, yes: 'Erase everything' })) { store.reset(); app.stage.show(store.def, store.setup); ui.go('home', {}, true); ui.toast('Fresh start'); } }, { kind: 'line', icon: 'trash' }))), h('p.fine', 'Keyboard: arrows or WASD to drive, Space for the handbrake, Shift for nitro, C for camera, R to reset, Esc to pause. Gamepads work too.'), /*web*/Offline.can ? offline() : null, h('div.fld', btn('Credits', () => ui.go('credits'), { kind: 'line', icon: 'star' })), h('p.fine', 'Car names belong to their makers. Full Lock is a fan-made game and is not connected to them.'))/*app ), about(ui) end*/)));
  return { el, solid: true };
}
const steerSeg = (ui, then) => { let n = 0; const el = seg([['pads', 'Arrows'], ['stick', 'Slider'], ['wheel', 'Wheel'], ...(self === top ? [['tilt', 'Tilt']] : [])], store.opt.steer, async (v) => { const k = ++n, ok = v !== 'tilt' || (await Input.askTilt()); if (k !== n) return; if (!ok) { el.pick(store.opt.steer); ui.toast('This device does not share its tilt sensor here.', 'bad'); return; } store.opt.steer = v; store.save(); then?.(v); if (ui.app.session) ui.app.input.build(); }, 'Steering'); return el; };

// Everyone who has been blocked, with a way back.
function shut(ui) {
  const list = h('div'), draw = () => { const L = blocks(); list.replaceChildren(...(L.length ? L.map(([u, b]) => h('div.m-row', h('span', h('b', b.n)), btn('Unblock', () => { unblock(u); draw(); }, { kind: 'line' }))) : [h('p.fine', 'Nobody. You can block a player from the list at a meet.')])); }; draw(); ui.ask({ title: 'Blocked players', body: list, yes: 'Done', no: null });
}

/*web*/// ---------- virtual reality ----------
const viewSeg = (app) => h('div.fld', h('b', 'View'), seg(VIEWS.map((c, i) => [i, c]), (store.opt.vrv ?? 0) % VIEWS.length, (v) => { store.opt.vrv = v; store.save(); if (app.vr) app.vr.cyaw = null; }, 'View'));
const feelSeg = () => h('div.fld', h('b', 'Steering'), seg([[0, 'Calm'], [1, 'Normal'], [2, 'Quick']], store.opt.vrs ?? 1, (v) => { store.opt.vrs = v; store.save(); }, 'Steering'));
export function vr(ui) {
  const { app } = ui, o = store.opt, on = !!app.vr?.on, save = (k) => (v) => { o[k] = v; store.save(); }, sec = (t, ...k) => h('section', h('h2', t), ...k), keys = (t, x) => h('div.fld', h('b', t), h('p.fine', x));
  // the press itself has to start the headset, so everything is fetched before the button works
  const note = h('p.lead', on ? 'The game is running in your headset.' : 'Looking for a headset.'), go = btn(on ? 'Leave VR' : 'Start VR', () => (app.vr?.on ? app.vr.stop() : app.vr?.enter()), { kind: 'red', icon: 'vr' }); go.disabled = !on;
  const look = async () => { if (app.vr?.on) return; let ok = await app.headset(), t = ok ? 'Headset found. Put it on and press Start VR.' : self !== top ? 'VR does not start inside this viewer. Open the game on its website, in the browser of your headset.' : 'No headset found. Open this page in the browser of your headset, or connect a headset to this computer and wake it up.'; if (ok) try { await app.readyVR(); } catch { ok = false; t = 'The VR part did not load. Check the connection and open this page again.'; } if (app.vr?.on) return; go.disabled = !ok; set(note, t); };
  const el = h('div', ui.bar('Virtual reality', { cash: false }), h('div.scroll.set', h('div.set-g', sec('Headset', note, h('div.fld', go), viewSeg(app), feelSeg(), h('p.fine', 'How far the wheel has to turn, and how quickly the car answers to the stick.'), h('div.fld', h('b', 'Arms'), seg([[0, 'On the wheel'], [1, 'Follow mine'], [2, 'Hidden']], o.vrh ?? 0, save('vrh'), 'Arms')), h('div.fld', h('b', 'Shade in turns'), seg([[0, 'Off'], [1, 'Normal'], [2, 'Strong']], o.vrc ?? 1, save('vrc'), 'Shade in turns')), h('p.fine', 'Darkens the edge of your sight while the car swings round. It helps if VR makes you feel sick.'), h('div.fld', h('b', 'Sharpness'), seg([[0.8, 'Faster'], [1, 'Normal'], [1.25, 'Sharper']], o.vrq || 1, save('vrq'), 'Sharpness')), h('p.fine', 'Takes effect the next time you start VR.')),
    sec('Controllers', keys('Drive', 'Right trigger is the gas, left trigger the brake, left stick steers. Or put your hands on the wheel, squeeze the grips and turn it.'), keys('Buttons', 'A is the handbrake, B the nitro, or the horn at a car meet. X changes the view, Y pauses.'), keys('Sticks', 'Press the left stick to sit straight again, the right one to put the car back on the road. With manual gears, push the right stick up or down to shift.'), keys('Drag strip', 'A launches and shifts.')),
    sec('Bare hands', keys('Drive', 'Hold both hands up as if on a wheel and tip them to steer. The car goes by itself.'), keys('Pinch', 'Left hand brakes, right hand pulls the handbrake, or shifts on the drag strip.'), keys('Pause', 'Hold up your left thumb for a second.')))));
  if (!on) { look(); const x = navigator.xr, f = () => (el.isConnected ? look() : x.removeEventListener('devicechange', f)); x?.addEventListener?.('devicechange', f); } return { el, solid: true };
}

// Keeps every car, track and song on the device.
function offline() {
  const note = h('p.fine', 'Cars and tracks you have used already work without a connection.'), b = btn('Save it all for offline', async () => { b.disabled = true; const ok = await Offline.save((k) => { b.lastChild.textContent = `Saving, ${Math.floor(k * 100)}%`; }); b.disabled = ok; b.lastChild.textContent = ok ? 'Saved on this device' : 'Try again'; }, { kind: 'line', icon: 'down' });
  Offline.missing().then((m) => { if (!m) return; const mb = m.reduce((a, x) => a + x[1], 0) / 1000; if (!m.length) { b.disabled = true; b.lastChild.textContent = 'Saved on this device'; } else b.lastChild.textContent = `Save it all for offline (${Math.max(1, Math.round(mb))} MB)`; }); return h('div.fld', h('b', 'Play without a connection'), b, note);
}

/*end*/// Everyone whose work is in the game, with the page it came from.
export function credits(ui) {
  const el = h('div', ui.bar('Credits', { cash: false }), h('div.scroll.crd', CREDITS.map(([t, note, rows]) => h('section', h('h2', t), h('p.fine', note), h('ul', rows.map(([name, who, l, url]) => h('li', h('a', { href: 'https://' + url, target: '_blank', rel: 'noopener' }, name), h('small', `${who}, ${LICENCE[l][0]}`))))))));
  return { el, solid: true };
}

// ---------- pause ----------
export function pause(ui) {
  const { app } = ui, s = app.session, o = store.opt, V = /*web*/!!app.vr?.on/*app false end*/, e = s.cfg.event ? EVENT[s.cfg.event] : null, bk = () => { app.resume(); };
  const el = h('div', h('aside.sheet.ps', h('header.bar', h('h1', 'Paused')), h('div.scroll', h('p.ps-w', s.online ? `Racing ${s.foe.name}. The race goes on while this is open.` : e ? `${e.series.name}: ${e.name}` : `${KINDS[s.cfg.mode].name}, ${s.track.def.name}`), h('div.ps-b', btn('Resume', bk, { kind: 'red', icon: 'play' }), s.cfg.mode === 'meet' || s.online ? null : btn('Restart', () => app.retry(), { icon: 'reset' }), btn(s.online ? 'Give up' : s.cfg.mode === 'meet' ? 'Leave the meet' : s.cfg.lot ? 'Back to the meet' : s.cfg.mode === 'free' ? 'Finish' : 'Quit', () => quit(ui), { icon: 'x' })),
    /*web*/V ? h('div.two', btn('Recentre', () => app.vr.centre(), { kind: 'line', icon: 'reset' }), btn('Leave VR', () => app.vr.stop(), { kind: 'line', icon: 'vr' })) : null, /*end*/V || s.cfg.mode === 'drag' ? null : h('div.fld', h('b', 'Steering'), steerSeg(ui)), s.cfg.mode === 'drag' ? null : h('div.fld', h('b', 'Driving help'), seg([[1, 'Full'], [0.5, 'Half'], [0, 'Off']], o.assist, (v) => { o.assist = v; Object.assign(s.me.car.opt ?? {}, { assist: v, tcs: v > 0, abs: v > 0 }); store.save(); }, 'Driving help')), /*web*/V ? feelSeg() : null, V ? viewSeg(app) : /*end*/h('div.fld', h('b', 'Camera'), seg(CAMS.map((c, i) => [i, c]), o.cam % CAMS.length, (v) => { o.cam = v; store.save(); }, 'Camera')), V || !app.input.touch ? null : btn('Move and resize the buttons', () => ui.go('arrange'), { kind: 'line', icon: 'hand' }), slider({ label: 'Volume', val: o.master, fmt: (v) => Math.round(v * 100), on: (v) => { o.master = v; app.snd.setVol({ master: v }); }, end: () => store.save() }), slider({ label: 'Music', val: o.music, fmt: (v) => Math.round(v * 100), on: (v) => { o.music = v; app.snd.setVol({ music: v }); }, end: () => store.save() }), songBar(app, 'wide'))));
  return { el, back: () => { bk(); return false; } };
}
function quit(ui) { const { app } = ui, c = app.session.cfg; if (c.lot) { app.toMeet(); return; } if (c.mode === 'meet') { app.leave('meet'); return; } if (c.mode === 'free') { const v = freePay(app.session); if (v) { store.earn(v); ui.toast(`${money(v)} for the show`, 'good'); } } app.leave(c.test ? 'garage' : c.event ? 'career' : c.mode === 'free' || c.quick ? 'quick' : 'home', c.test ? { tab: 'shop', sel: c.test } : c.event ? { id: c.event } : {}); }
const freePay = (s) => (s.cfg.test ? 0 : Math.min(4000, Math.round(s.score.total / 25 / 50) * 50));

// ---------- between tandem passes ----------
export function pass(ui, p) {
  const { app } = ui, s = app.session, o = s.others[0], go = () => { app.hudRoot.className = 'on'; app.input.live = true; ui.driving(); s.nextPass(); if (s.state === 'done') app.hudRoot.className = 'over'; }, lead = p.role === 'lead', d = p.me - p.ot;
  const el = h('div', h('aside.sheet.rs', h('header.bar', h('h1', lead ? 'Lead pass' : 'Chase pass')), h('div.scroll', h('div.vs', h('div' + (d >= 0 ? '.w' : ''), h('small', store.opt.name), h('b', p.me.toFixed(1))), h('div' + (d < 0 ? '.w' : ''), h('small', o.name), h('b', p.ot.toFixed(1)))), h('p.rs-n', p.omt ? 'Too close to call. The judges want one more time.' : p.next === 'pass' ? (lead ? `Now ${o.name} leads. Stay on the door and copy the angle.` : 'Now you lead. Set the pace and hold the angle.') : 'Both passes are in. Over to the judges.')), h('div.foot', btn(p.next === 'pass' ? 'Next pass' : 'See the result', go, { kind: 'red', icon: 'flag' }))));
  return { el, back: () => false };
}

// ---------- results ----------
const quickPay = (n, r, laps) => Math.round([250, 900, 1500, 2300][n] * (1 + r / 320) * clamp(laps / 2, 0.6, 2) / 50) * 50;
export function results(ui, { r }) {
  const { app } = ui, c = r.cfg, e = c.event ? EVENT[c.event] : null, lot = !!c.lot, won = lot && (c.mode === 'drag' ? r.win : r.place === 1), n = r.n ??= lot ? (won ? 3 : 0) : starsFor(r); let pay = 0, had = 0, prize = null, news = [];
  if (!r.paid) { // the first showing banks the reward
    r.paid = true; if (e) { had = store.d.stars[e.id] ?? 0; pay = payout(e, n, Math.min(had, 3)); if (n > had) store.d.stars[e.id] = n; if (n && !had && (e.boss)) { const b = c.rivals.find((x) => x.boss); if (store.owned(b.id)) { const v = Math.round(CAR[b.id].price * 0.35 / 500) * 500 || 5000; pay += v; news.push(`You already own a ${CAR[b.id].name}, so ${b.name} paid ${money(v)} instead.`); } else prize = b; } } else if (lot) { pay = c.duel ? (won ? 3000 : 750) : won ? Math.round(lerp(900, 2200, c.rivals[0].skill) / 50) * 50 : 200; if (c.duel && won) { store.d.wins = (store.d.wins ?? 0) + 1; news.push(store.d.wins === 1 ? 'Your first win against another player.' : `${store.d.wins} wins against other players.`); } } else if (c.mode !== 'free') pay = quickPay(n, store.rating(), c.mode === 'drag' ? 1 : c.laps ?? 2);
    if (c.mode === 'drag' && r.me.et) { const key = `drag:${Math.round(r.dist)}`; if (store.record(key, r.me.et, true)) news.push(`Your quickest ${MILES[Math.round(r.dist)]} yet.`); if (r.perfect > r.shifts) { const v = 250 * r.perfect; pay += v; news.push(`Every shift perfect. ${money(v)} extra.`); } }
    if (e) { const L = store.d.lost; if (n) delete L[e.id]; else if (!r.me?.foul) { L[e.id] = Math.min(5, (L[e.id] ?? 0) + 1); news.push(e.kind === 'drift' || e.kind === 'time' ? 'One star is a little easier next time.' : `${c.rivals.length > 1 ? 'The others' : c.rivals[0].name} will ease off a little next time.`); } r.goals = c.goals; Object.assign(c, eventCfg(e, L[e.id])); }
    if (pay) store.earn(pay); const key = `${c.mode}:${c.track}${c.rev ? 'r' : ''}`; if (r.best && (c.mode === 'time' || c.mode === 'race') && store.record(key, r.best, true)) news.push('New best lap on this track.'); if (r.score && c.mode === 'drift' && store.record(key, r.score, false)) news.push('Your highest score on this track.'); Object.assign(r, { pay, had, prize, news }); store.save();
  } else ({ pay, had, prize, news } = r);
  const title = c.mode === 'drag' ? (r.me.foul ? 'Red light' : !r.ot ? (n ? ['', 'Bronze', 'Silver', 'Gold'][n] : 'Time slip') : r.win ? 'Winner' : 'Beaten') : c.mode === 'race' ? (r.place === 1 ? 'Winner' : ordinal(r.place)) : c.mode === 'tandem' ? (r.win ? 'Battle won' : 'Battle lost') : c.mode === 'time' ? (n ? ['', 'Bronze', 'Silver', 'Gold'][n] : 'No medal') : (n === 3 ? 'Full lock' : n ? 'Nice run' : 'Run over'), nx = e && after(e), can = nx && isOpen(nx, store.d.stars, store.opt.sandbox); let body;
  if (c.mode === 'drag') body = timeSlip(r, n);
  else if (c.mode === 'race') body = h('ol.tbl', r.table.map((x, i) => h('li' + (x.me ? '.me' : ''), h('b', i + 1), h('span', x.name, h('small', CAR[x.id].name)), h('i', i ? '+' + (x.t - r.table[0].t).toFixed(2) : lapTime(x.t)))));
  else if (c.mode === 'tandem') body = h('table.jd', h('thead', h('tr', h('th', ''), r.me.map((_, i) => h('th', i % 2 ? 'Chase' : 'Lead')), h('th', 'Total'))), h('tbody', [[store.opt.name, r.me, r.sumMe], [c.rivals[0].name, r.ot, r.sumOt]].map(([t, a, s], k) => h('tr' + (k ? '' : '.me'), h('th', t), a.map((v) => h('td', v.toFixed(1))), h('td', h('b', s.toFixed(1)))))));
  else if (c.mode === 'time') body = h('div.kv', h('p.big', lapTime(r.best)), h('dl', ...['Gold', 'Silver', 'Bronze'].flatMap((t, i) => [h('dt', t), h('dd', lapTime(c.times[2 - i]))]), ...r.laps.flatMap((t, i) => [h('dt', `Lap ${i + 1}`), h('dd', lapTime(t))])));
  else body = h('div.kv', h('p.big', fmt(r.score)), h('dl', ...(n < 3 ? [h('dt', 'Next star'), h('dd', fmt((r.goals ?? c.goals)[n]))] : []), h('dt', 'Best chain'), h('dd', fmt(r.chain)), h('dt', 'Biggest angle'), h('dd', Math.round(r.top) + '°'), h('dt', 'Longest slide'), h('dd', r.long.toFixed(1) + ' s'), h('dt', 'Clipping points'), h('dd', String(r.clips))));
  const again = btn('Again', () => { if (c.mode === 'race' && !e) { /* same grid */ } app.retry(); }, { icon: 'reset' }), back = lot ? btn('Back to the meet', () => app.toMeet(), { kind: 'red', icon: 'car' }) : null, out = btn(e ? 'Career' : 'Menu', () => app.leave(e ? 'career' : 'quick', e ? { id: can ? nx.id : e.id } : {}), { kind: 'line' });
  const el = h('div', h('aside.sheet.rs', h('header.bar', h('h1', title)), h('div.scroll', c.mode === 'free' ? null : h('div.rs-s', lot ? null : stars(n, 3, 'big'), h('span.cash.won', '+' + money(pay))), body, news.map((t) => h('p.rs-n', t))), h('div.foot', prize ? btn(`Take ${prize.name}’s keys`, () => app.leave('prize', { b: prize, id: can ? nx.id : e.id }), { kind: 'red', icon: 'car' }) : lot ? [c.duel ? null : again, back] : [out, again, can && n ? btn('Next', () => app.leave('career', { id: nx.id }), { kind: 'red', icon: 'right' }) : null])));
  app.snd.ui(n || r.win ? 'win' : 'lose'); return { el, back: () => { if (lot) app.toMeet(); else if (!prize) app.leave(e ? 'career' : 'quick', e ? { id: e.id } : {}); return false; } };
}

// The printed slip every driver gets at the end of the strip.
function timeSlip(r, n) {
  const mph = store.opt.unit === 'mph', c = r.cfg, S = [r.me, r.ot].filter(Boolean), f = (v, k = 3) => (v == null || !isFinite(v) ? '–' : v.toFixed(k)), ROW = [[18.29, '60 ft'], [100.58, '330 ft'], [201.17, '1/8 mile'], [304.8, '1000 ft'], [402.34, '1/4 mile'], [804.67, '1/2 mile']].filter(([m]) => m <= r.dist + 1), row = (t, v, cls = '') => h('tr' + cls, h('th', t), v.map((x) => h('td', x)));
  if (r.me.foul) return h('div.kv', h('p.rs-n', 'You left before the green. Wait for the light, then tap.'));
  const note = r.ot?.foul ? `${r.ot.name} left before the green.` : r.ot && r.gap == null ? (r.win ? `${r.ot.name} has gone.` : '') : r.ot ? (r.win ? `Won by ${r.gap.toFixed(3)} s, about ${r.lengths < 1.5 ? 'a car length' : `${Math.round(r.lengths)} car lengths`}.` : `Lost by ${(-r.gap).toFixed(3)} s.`) : n < 3 ? `${['Bronze', 'Silver', 'Gold'][n]} needs ${c.times[n].toFixed(3)}.` : 'As good as this car gets. Time for more power.', lost = r.me.et - r.ideal;
  return h('div', h('table.jd.slip', h('thead', h('tr', h('th', ''), h('th', store.opt.name), r.ot ? h('th', r.ot.name) : null)), h('tbody', row('Reaction', S.map((x) => f(x.rt))), ROW.map(([m, t]) => { const v = S.map((x) => x.at[m]); return Math.abs(m - r.dist) < 1 ? row(t, S.map((x) => h('b', f(x.et))), '.me') : row(t, v.map((x) => f(x))); }), row(mph ? 'mph' : 'km/h', S.map((x) => f(x.v * (mph ? 2.23694 : 3.6), 1))))), h('p.rs-n', note + (lost > 0.12 ? ` Launch and shifts cost you ${lost.toFixed(2)} s.` : '')));
}

// ---------- winning a car ----------
export function prize(ui, { b, id }) {
  const { app } = ui, d = CAR[b.id]; if (!store.owned(b.id)) store.addCar(b.id, b.setup, false); const all = !EVENT[id]?.series.side && MAIN.every((x) => store.d.stars[x.id] > 0); app.stage.show(d, store.d.cars[b.id]);
  const el = h('div', h('div.pz', h('p', all ? 'Last race, last set of keys. The road is yours.' : `${b.name} keeps a promise.`), h('h1', d.name), h('p.note', d.note), h('div.two', btn('Keep my car', () => { app.stage.show(store.def, store.setup); ui.go('career', { id }, true); }, { kind: 'line' }), btn('Drive this one', () => { store.pick(b.id); ui.go('career', { id }, true); }, { kind: 'red', icon: 'car' }))));
  return { el, shot: 'home', inset: (land, W, H) => (land ? { l: W * 0.4, t: 20, b: 20 } : { b: H * 0.4, t: 60 }), back: () => { app.stage.show(store.def, store.setup); ui.go('career', { id }, true); return false; } };
}
void rivalSetup; void klass;
