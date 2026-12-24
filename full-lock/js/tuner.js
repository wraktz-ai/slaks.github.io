// The tuner: finds the set-up that suits a car best for drifting, racing or the drag strip, and what is worth buying next.
//
// Most sliders have one right answer for a job. Those were worked out beforehand with clumsy and with quick test drivers in cars of every kind.
// The gearing, and everything on the drag strip, depends on the car, so the tuner drives it: whole laps and runs in the real simulation, a few
// milliseconds at a time so the game keeps drawing.
import { Track, trackById } from './tracks.js';
import { DriftBot, guideFor, lineFor, timedLap } from './ai.js';
import { DIST, run } from './drag.js';
import { DriftScore } from './score.js';
import { Car, DT, ENGINES, G, PARTS, bikeLap, defaultTune, derive, partsOf } from './physics.js';

// What a kind of event asks of a car. Free runs and meets ask nothing.
export const goalOf = (mode) => ({ race: 'race', time: 'race', stunt: 'race', drag: 'drag', drift: 'drift', tandem: 'drift' })[mode] ?? null;
export const standard = (s) => ({ ...s, tune: defaultTune() });
const COURSES = ['minami', 'neon'], made = new Map(), course = (id) => { if (!made.has(id)) made.set(id, new Track(trackById[id])); return made.get(id); }, sum = (a) => a.reduce((x, y) => x + y, 0);

// ---------- working in short turns ----------
export const STOP = new Error('stopped');
const pipe = new MessageChannel(), due = []; pipe.port1.onmessage = () => due.shift()?.();
const turn = () => new Promise((r) => { due.push(r); pipe.port2.postMessage(0); });
let since = 0;
async function rest(o) { if (performance.now() - since < 7) return; await turn(); if (o.alive && !o.alive()) throw STOP; since = performance.now(); }
async function drive(g, o) { let r; while (!(r = g.next()).done) await rest(o); return r.value; }

// ---------- what to fit ----------
// The best of the parts you own. Grippy tyres hold a slide back, and an angle kit only slows a racing car down.
// P: the parts there are, which differ between cars and motorcycles.
export function fitted(s, goal, P = PARTS) {
  const own = (k) => Math.max(s.own?.parts?.[k] ?? 0, s.parts?.[k] ?? 0); return Object.fromEntries(Object.keys(P).map((k) => [k, goal === 'race' && k === 'angle' ? 0 : goal === 'drift' && k === 'tyres' ? Math.min(1, own(k)) : own(k)]));
}
// help: how much the driving aid does. Without it a calmer car is the quicker one.
export function sliders(def, s, goal, help = 1) {
  if (def.bike) return { ...defaultTune(), ...s.tune, gear: 0, bal: goal === 'drag' ? 1 : -1, steer: 0.5 }; // weight on the front wheel turns in best; off the line it belongs at the back
  const t = { ...defaultTune(), ...s.tune }, boost = s.parts?.turbo || ENGINES[s.swap ?? def.spec.engine].turbo ? 1 : t.boost; if (goal === 'race') return { gear: 0, bal: -1, bias: 1, steer: help < 1 ? 0 : 1, boost }; if (goal === 'drift') return { gear: 0, bal: help < 1 ? 0.5 : 1, bias: 0, steer: 0.5, boost };
  return { ...t, gear: 0, bal: def.spec.drive === 'RWD' ? -1 : 1, boost };
}
// As low as it goes corners best, and two degrees of camber grip best. On the strip some cars want their nose to lift, so there both ways are tried.
export const LOW = 0.07;
const stance = (s, goal) => ({ ...s.stance, height: LOW, camber: goal === 'drift' ? s.stance.camber : 2 });

// ---------- test drives ----------
// One lap in a slide, driven with the game's own controls. Returns the points for angle, speed and corners before the chain multiplies them.
function* slideLap(def, s, T, pace) {
  const c = new Car(def, s, true), b = new DriftBot(c, T, { ay: pace }), q = {}, S = new DriftScore(T), i0 = -Math.round(16 / T.step), p = T.fill({}, T.idx(i0)); c.reset(p.x, p.z, Math.atan2(p.tx, p.tz)); T.locate(p.x, p.z, q, true); let ls = q.s, lap = -1, t = 0, n = 0, pts = 0;
  while (t < 200 && lap < 1) {
    b.think(DT); T.locate(c.x, c.z, q); c.walls(q); const over = Math.abs(q.lat) - q.hw - 0.9, was = S.run; c.off = over > 0 && T.def.off < 0.9; c.surf = T.grip * (over > 0 ? T.def.off : 1); c.slope = q.slope * Math.cos(c.psi - Math.atan2(q.tx, q.tz)); c.guide = guideFor(T, b.line, c, q); c.step(DT); S.update(DT, c, q); S.ev.length = 0; if (lap === 0 && S.run > was) pts += S.run - was; c.hit = 0; t += DT;
    if (ls > T.len * 0.75 && q.s < T.len * 0.25) lap++; else if (ls < T.len * 0.25 && q.s > T.len * 0.75) lap--; ls = q.s; if (++n % 200 === 0) yield;
  }
  return pts;
}
const TESTS = {
  async race(def, was, now, o) {
    const T = o.tracks ?? COURSES.map(course), all = T.length * 9; let k = 0, best = null; const lap = async (s) => { const out = []; for (const t of T) { o.say?.(Math.min(1, k / all), k + 1); out.push(await drive(timedLap(def, s, t), o)); k++; } return out; }, w = await lap(was);
    // edge: how much quicker it has to be to be taken, in seconds
    const go = async (x, edge = 0.004) => { if (Math.abs(x.gear ?? 0) > 1 || (best && performance.now() > (o.until ?? Infinity))) return; const s = { ...(best?.s ?? now), tune: { ...(best?.s ?? now).tune, ...x } }, t = await lap(s); if (!best || sum(t) < sum(best.t) - edge) best = { t, s }; };
    // A stable car is easier to drive fast than the test driver knows, so a livelier one has to win by a clear margin.
    await go({ gear: 0 }); if ((o.help ?? 1) === 1) await go({ bal: -0.5 }, sum(best.t) * 0.004); for (const gear of [-0.5, 0.5, -1, 1]) await go({ gear }); const c = best.s.tune.gear; await go({ gear: c - 0.25 }); await go({ gear: c + 0.25 }); return { s: best.s, rows: T.map((t, i) => [t.def.name, w[i], best.t[i]]) };
  },
  // Slides never go the same way twice, so when the two are close more laps are driven before anything is said.
  async drift(def, was, now, o) {
    const T = o.tracks ?? COURSES.map(course), rows = T.map((t) => [t.def.name, 0, 0]), go = async (P) => { for (const [i, t] of T.entries()) for (const p of P) for (const [j, s] of [[1, was], [2, now]]) { o.say?.(k < all ? k / all * 0.7 : 0.7 + (k - all) / all * 0.3, k + 1); rows[i][j] += await drive(slideLap(def, s, t, p), o); k++; } laps += P.length; }, A = [6.5, 7.6, 9], B = [7, 8.2, 6]; let k = 0, laps = 0; const all = T.length * A.length * 2;
    await go(A); if (sum(rows.map((r) => r[2])) < sum(rows.map((r) => r[1])) * 1.03) await go(B); return { s: now, rows: rows.map(([n, a, b]) => [n, a / laps, b / laps]) };
  },
  // A clean run and a sloppy one count the same, so the answer also holds for a late shift.
  async drag(def, was, now, o) {
    const D = o.dist ?? 402.34, time = async (s) => { const t = run(def, s, D).et + run(def, s, D, { lq: -0.05, miss: () => 0.04 }).et; await rest(o); return t; }; let b = now, bt = await time(b), k = 0;
    const go = async (x) => { const { stance: st, ...tn } = x, s = { ...b, stance: { ...b.stance, ...st }, tune: { ...b.tune, ...tn } }; o.say?.(Math.min(1, k / 30), ++k); const t = await time(s); if (t < bt - 5e-4) { b = s; bt = t; } }, near = async (key, step, n) => { const c = b.tune[key]; for (let i = -n; i <= n; i++) { const v = Math.round((c + i * step) * 100) / 100; if (i && v >= -1 && v <= 1) await go({ [key]: v }); } };
    for (const v of [-1, -0.75, -0.5, -0.25, 0.25, 0.5, 0.75, 1]) await go({ gear: v }); for (const v of [-1, -0.5, 0, 0.5, 1]) await go({ bal: v }); await near('gear', 0.1, 4); await near('gear', 0.05, 1); await near('bal', 0.25, 2); if (o.stance && !def.bike) for (const height of [0, LOW / 2]) await go({ stance: { height } });
    if (bt >= await time(was) - 5e-4) b = was; return { s: b, rows: (o.dist ? DIST.filter((d) => d[0] === D) : DIST).map(([d, n]) => [n, run(def, was, d).et, run(def, b, d).et]) };
  },
};

// The best set-up of a car for a job, made of what its owner has. `own` is the car as it is and is never changed.
// o: { help, from: the set-up to compare with, stance: may change how the car sits, tracks, dist, until: a moment to be done by, blind: no test drives
//      where the answer is known, say(share, number of the test), alive() }
// Returns { goal, tune, parts, stance, rows: [[what, before, after]], gain, same: nothing beats the set-up it was compared with }.
export async function bestTune(def, own, goal, o = {}) {
  since = performance.now(); const was = o.from ?? own, base = { ...own, parts: fitted(own, goal, partsOf(def)), stance: o.stance && !def.bike ? stance(own, goal) : own.stance }, now = { ...base, tune: sliders(def, base, goal, o.help) }, out = (s, rows, gain, same) => ({ goal, tune: { ...s.tune }, parts: { ...s.parts }, stance: { ...s.stance }, rows, gain, same });
  if (o.blind && goal === 'drift') return out(now, [], 0, false);
  const r = await TESTS[goal](def, was, now, o), a = sum(r.rows.map((x) => x[1])), b = sum(r.rows.map((x) => x[2])), main = r.rows[Math.min(1, r.rows.length - 1)];
  // Half a per cent, or a two-hundredth of a second, is not worth touching the car for.
  const gain = goal === 'drift' ? b / Math.max(1, a) - 1 : goal === 'drag' ? main[1] - main[2] : (a - b) / r.rows.length; if (gain < 0.005) return out(was, r.rows.map((x) => [x[0], x[1], x[1]]), 0, true);
  return out(r.s, r.rows, gain, false);
}

// ---------- what to buy ----------
// A lap worked out from speed limits alone. Its constants were fitted to laps of the real simulation, and it ranks parts nearly the same way in a fraction of the time.
export function paperLap(def, s, T) {
  const d = derive(def, s), mu = d.mu * T.grip, pw = (d.hp + d.nosHp * (2.6 + d.nitro) / 90) * 745.7 * 0.73, gear = d.kg * 215 / pw, pull = pw * gear / (gear + d.shift), hook = mu * G * (d.awdF === 1 ? 0.46 : d.awdF ? 0.825 : 0.503);
  const v = T.speedProfile(lineFor(T).k, { ay: mu * G * 1.058, brake: G * Math.min(mu * 0.505, d.brake * 0.5), acc: (v) => Math.min(hook, Math.max(0.3, (pull / Math.max(v, 6) - d.drag * v * v * 2.33) / d.kg)), top: d.top }); let t = 0; for (let i = 0; i < T.n; i++) t += T.step / v[i]; return t;
}
// Drifting: per cent more points, measured with quick and clumsy test drivers. Power counts most in a weak car, then steering angle.
const slide = (d) => 0.6 * d.lock * 180 / Math.PI + 94 * (1 - Math.exp(-(d.hp / d.kg - 0.1) / 0.06)) + 1.6 * d.diff;
// How good a car is at a job, in per cent for drifting and in seconds below zero for the rest. The second number is the smallest gain worth paying for.
const WORTH = { drift: [(def, s) => slide(derive(def, s)), 0.5], race: [(def, s) => def.bike ? -bikeLap(def, s) : -sum(COURSES.map((id) => paperLap(def, s, course(id)))) / COURSES.length, 0.02], drag: [(def, s) => -run(def, s, 402.34, { dt: 1 / 60 }).et, 0.008] };
// Spends a budget where it helps the job most. cost(k, lv): what it takes to get from what you own to that level.
// Parts help each other (more power is worth little without grip), so it works from both ends: adding the best buy to the car as it is, and
// taking the worst buy off a car with everything. The better of the two is then improved by trading one part for another.
// Returns { list: [{ k, lv, cost, gain }] dearest gain first, total, gain, next: the best single step that is still too dear }.
export async function shopping(def, own, goal, cash, cost, o = {}) {
  since = performance.now(); const [mark, least] = WORTH[goal], P = partsOf(def), top = (k) => P[k].lv.length - 1, base = fitted(own, goal, P), keys = Object.keys(P).filter((k) => base[k] < top(k) && !(goal === 'race' && (k === 'angle' || k === 'diff')) && !(goal === 'drift' && ['nitro', 'tyres', 'gearbox', 'susp', 'brakes'].includes(k)) && !(goal === 'drag' && ['angle', 'diff', 'brakes'].includes(k))), seen = new Map();
  const worth = async (p) => { const id = keys.map((k) => p[k]).join(''); if (!seen.has(id)) { const x = { ...own, parts: p }; seen.set(id, mark(def, { ...x, tune: sliders(def, x, goal, o.help) })); await rest(o); } return seen.get(id); };
  const price = (p) => sum(keys.map((k) => (p[k] > base[k] ? cost(k, p[k]) : 0))), up = (p, k, n) => ({ ...p, [k]: p[k] + n }), rate = (g, c) => g / Math.max(c, 0.01);
  const add = async (p) => { for (;;) { const c0 = price(p), w = await worth(p); let b = null; for (const k of keys) for (let n = 1; p[k] + n <= top(k); n++) { const q = up(p, k, n), c = price(q); if (c > cash) break; const g = (await worth(q)) - w, r = rate(g, c - c0); if (g >= least * n && (!b || r > b.r)) b = { q, r }; } if (!b) return p; p = b.q; } };
  const strip = async () => { let p = { ...base }; for (const k of keys) p[k] = top(k); for (;;) { const c0 = price(p), w = await worth(p); let b = null; for (const k of keys) for (let n = 1; p[k] - n >= base[k]; n++) { const q = up(p, k, -n), g = w - (await worth(q)), save = c0 - price(q), r = rate(g, save); if ((c0 > cash || g < least * n) && (!b || r < b.r)) b = { q, r }; } if (!b) return p; p = b.q; } };
  const trade = async (p) => { for (let i = 0; i < 6; i++) { const w = await worth(p); let b = null; for (const k of keys) for (let n = 1; p[k] + n <= top(k); n++) for (const j of keys) for (let m = 1; j !== k && p[j] - m >= base[j]; m++) { const q = up(up(p, k, n), j, -m); if (price(q) > cash) continue; const g = (await worth(q)) - w; if (g > least && (!b || g > b.g)) b = { q, g }; } if (!b) return p; p = await add(b.q); } return p; };
  let p = await add(base); const other = await add(await strip()); if ((await worth(other)) > (await worth(p))) p = other; p = await trade(p);
  // What each part adds to the finished car, and what to save up for.
  const w = await worth(p), w0 = await worth(base), list = []; for (const k of keys) if (p[k] > base[k]) list.push({ k, lv: p[k], cost: cost(k, p[k]), gain: w - (await worth({ ...p, [k]: base[k] })) }); list.sort((a, b) => b.gain - a.gain);
  let next = null; for (const k of keys) if (p[k] < top(k)) { const q = up(p, k, 1), c = price(q) - price(p), g = (await worth(q)) - w; if (g >= least && (!next || rate(g, c) > rate(next.gain, next.cost))) next = { k, lv: q[k], cost: c, gain: g }; }
  return { list, next, total: price(p), gain: w - w0, parts: p };
}
