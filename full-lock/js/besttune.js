// The "Best tune" page of the tuning shop: one button that sets the car up for a job, and the parts most worth their money.
import { h, set } from './dom.js';
import { btn, seg, toggle } from './widgets.js';
import { store } from './store.js';
import { partsOf } from './physics.js';
import { stockSetup } from './carview.js';
import { LOW, STOP, bestTune, shopping } from './tuner.js';
import { fmt, lapTime, money } from './util.js';

const ALL = [['drift', 'Drift', 'wheel'], ['race', 'Race', 'flag'], ['drag', 'Drag', 'bolt']], JOB = { drift: 'drifting', race: 'racing', drag: 'drag racing' };
const sgn = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v * 100)), pc = (v) => String(Math.round(v * 100));
const SLIDERS = [['gear', 'Gearing', sgn], ['bal', 'Balance', sgn], ['bias', 'Brake bias', sgn], ['steer', 'Steering speed', pc], ['boost', 'Boost', pc]];
const worth = (goal, g) => (goal === 'drift' ? `about ${Math.max(1, Math.round(g))}% more points` : goal === 'race' ? `about ${Math.max(0.1, g).toFixed(1)} s a lap` : `about ${Math.max(0.01, g).toFixed(2)} s quicker`);
const snap = (s) => ({ ...s, parts: { ...s.parts }, tune: { ...s.tune }, stance: { ...s.stance } });

// o: { def, S(): the car's set-up, free(): sandbox, goal, done(before): show a changed car }
export function bestPage(ui, o) {
  const { app } = ui, { def, S, free } = o, opt = store.opt, B = !!def.bike, it = B ? 'bike' : 'car', PARTS = partsOf(def), GOALS = B ? ALL.filter((g) => g[0] !== 'drift') : ALL, st0 = stockSetup(def).stance, near = (a, b) => Math.abs(a - b) < 1e-6; let goal = GOALS.some((g) => g[0] === (o.goal ?? opt.goal)) ? o.goal ?? opt.goal : GOALS[0][0], run = null, seek = null, res = null, buys = null;
  // Lowering the car is on from the start, unless somebody has set the stance by hand.
  let pick = null; const low = () => !B && (pick ?? (near(S().stance.height, LOW) || (near(S().stance.height, st0.height) && near(S().stance.camber, st0.camber))));
  const top = h('div.bt'), list = h('section.og.bt-buy'), put = (s) => { const s0 = { ...S() }; Object.assign(S(), { parts: { ...s.parts }, tune: { ...s.tune }, stance: { ...s.stance } }); store.save(); o.done(s0); };

  // ---------- the tuner ----------
  // bought: the set-up from before a purchase, to show what the new parts and the tune do together.
  const tune = async (bought = null) => {
    const from = bought ?? snap(S());
    stop(); const me = run = {}, bar = h('i'), msg = h('b', 'Warming up'), what = goal === 'drag' ? 'Test run' : 'Test lap'; res = buys = null; shop(); top.replaceChildren(h('div.bt-run', h('span', msg, btn('Stop', () => { stop(); draw(); }, { kind: 'line', snd: 'back' })), h('div.bt-bar', { role: 'progressbar', 'aria-label': 'Test drive' }, bar)));
    let r; try { r = await bestTune(def, S(), goal, { help: opt.assist, stance: low(), from, alive: () => run === me, say: (k, n) => { bar.style.transform = `scaleX(${k})`; set(msg, `${what} ${n}`); } }); } catch (e) { if (e === STOP) return; run = null; draw(); throw e; }
    if (run !== me) return; run = null; if (r.same && bought) return tune(); res = { ...r, from }; app.snd.ui(r.same ? 'tap' : 'fit'); put(r);
  };
  const stop = () => { run = null; seek = null; };
  const change = () => {
    const a = res.from, b = S(), L = []; for (const [k, n, f] of SLIDERS) if (!(B && (k === 'bias' || k === 'boost')) && f(a.tune[k]) !== f(b.tune[k])) L.push([n, f(a.tune[k]), f(b.tune[k])]); for (const [k, P] of Object.entries(PARTS)) if ((a.parts[k] ?? 0) !== (b.parts[k] ?? 0)) L.push([P.name, P.lv[a.parts[k] ?? 0], P.lv[b.parts[k] ?? 0]]);
    if (!near(a.stance.height, b.stance.height)) L.push(['Ride height', `−${Math.round(a.stance.height * 1000)} mm`, `−${Math.round(b.stance.height * 1000)} mm`]); if (!near(a.stance.camber, b.stance.camber)) L.push(['Camber', `−${a.stance.camber.toFixed(1)}°`, `−${b.stance.camber.toFixed(1)}°`]); return L;
  };
  const table = (rows) => h('dl.bt-l', rows.map(([n, a, b]) => [h('dt', n), h('dd', h('span', a), h('b', b))]));
  const result = () => {
    const L = change(), num = (v) => (goal === 'drift' ? fmt(v) : goal === 'race' ? lapTime(v) : v.toFixed(2) + ' s'); if (res.same || !L.length) return h('div.bt-res', h('p.bt-n', h('b', 'Spot on')), h('p', `Nothing beats the set-up this ${it} already has for ${JOB[goal]}.`));
    const g = res.gain, big = goal === 'drift' ? `+${Math.round(g * 100)}%` : `−${g.toFixed(2)} s`;
    return h('div.bt-res', h('p.bt-n', h('b', big), h('span', goal === 'drift' ? 'drift points' : goal === 'race' ? 'a lap' : 'over the quarter mile')), table(res.rows.map(([n, a, b]) => [n, num(a), num(b)])), h('p.fine', `${goal === 'drag' ? 'Runs' : 'Laps'} by the test ${B ? 'rider' : 'driver'}, before and after. Yours will differ.`), h('h3', 'What changed'), table(L), btn('Put the old set-up back', () => { const s = res.from; res = null; put(s); app.snd.ui('tap'); }, { kind: 'line', icon: 'undo', snd: 'none' }));
  };

  // ---------- what to buy ----------
  const look = async () => {
    const me = seek = {}, cash = free() ? Infinity : store.cash; buys = null; shop(); let r; try { r = await shopping(def, S(), goal, cash, (k, lv) => (free() ? 0 : store.partCost(k, lv)), { help: opt.assist, alive: () => seek === me }); } catch (e) { if (e === STOP) return; throw e; } if (seek !== me) return; seek = null; buys = r; shop();
  };
  const fit = (L) => { const s0 = { ...S() }, before = snap(S()); let c = 0; for (const e of L) { c += free() ? 0 : store.partCost(e.k, e.lv); if (!store.fitPart(e.k, e.lv)) { ui.broke(store.partCost(e.k, e.lv)); break; } } app.snd.ui(c ? 'buy' : 'fit'); ui.money(); return { s0, before }; };
  const all = async () => {
    const { list: L, total } = buys, left = store.cash - total; if (total && !free() && !(await ui.ask({ title: `Buy ${L.length} parts?`, text: `They cost ${money(total)} together. That leaves you ${money(left)}.`, yes: 'Buy them' }))) return; if (!top.isConnected || run) return;
    const { before } = fit(L); app.stage.apply(S()); buys = null; shop(); tune(before);
  };
  const shop = () => {
    const head = h('h2', free() ? 'Best parts' : 'Best parts for your cash', free() ? null : h('small', money(store.cash))); if (!buys) { list.replaceChildren(head, h('p.lead', run ? 'Up next, after the test drive.' : 'Working out what is worth the money.')); return; }
    const { list: L, next, total, gain } = buys, level = (e) => `${PARTS[e.k].name}: ${PARTS[e.k].lv[e.lv]}`;
    list.replaceChildren(...[head, L.length ? h('p.lead', `Together ${worth(goal, gain)}${goal === 'race' ? ' quicker' : ''}.`) : h('p.lead', next ? `Nothing you can afford helps right now. Save up for ${level(next)}, ${money(next.cost)}.` : `Nothing left to buy. This ${it} has the best parts for ${JOB[goal]}.`),
      ...L.map((e) => h('div.pt', h('div.pt-h', h('span.pt-n', h('b', PARTS[e.k].name), h('small', `${PARTS[e.k].lv[e.lv]}, ${worth(goal, e.gain)}`))), btn(e.cost && !free() ? money(e.cost) : 'Fit', () => { const { s0 } = fit([e]); if (res) res.from.parts[e.k] = S().parts[e.k]; o.done(s0); }, { kind: 'line', snd: 'none', aria: `${level(e)}${e.cost && !free() ? `, buy for ${money(e.cost)}` : ', fit'}` }))),
      L.length > 1 ? btn(free() || !total ? `Fit all ${L.length} and tune` : `Buy all ${L.length} and tune, ${money(total)}`, all, { snd: 'none', icon: 'cash' }) : null, L.length && next ? h('p.fine', `Then save up for ${level(next)}, ${money(next.cost)}.`) : null].filter(Boolean));
  };

  // ---------- the page ----------
  const draw = () => {
    const name = GOALS.find((g) => g[0] === goal)[1].toLowerCase(); if (!run) top.replaceChildren(...[btn(`Get the best ${name} tune`, () => tune(), { kind: 'red', icon: 'gauge', snd: 'none' }), res ? result() : h('p.lead', `Free. A test ${B ? 'rider' : 'driver'} takes your ${def.name} out and sets every slider for ${JOB[goal]}, with the best parts you own.`),
      B ? null : toggle('Lower the car too', low(), (v) => { pick = v; }, 'A little quicker, but it changes the look.'), toggle('Best tune in every event', opt.autotune, (v) => { opt.autotune = v; store.save(); }, 'Fits it by itself for each track. The set-up in your garage stays as it is.')].filter(Boolean));
    if (!run) look();
  };
  const jobs = seg(GOALS, goal, (v) => { if (v === goal) return; stop(); goal = opt.goal = v; res = null; store.save(); draw(); }, 'What the tune is for');
  return { nodes: () => { draw(); return [jobs, top, list]; }, stop };
}
