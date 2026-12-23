// The career ladder, rival drivers and what each event pays.
import { CARS, CAR } from './cars.js';
import { BIKES } from './bikes.js';
import { stockSetup } from './carview.js';
import { defaultTune, partsOf, rating } from './physics.js';
import { DESIGNS, SPONSORS } from './livery.js';
import { clamp, lerp, rng } from './util.js';

// kind: race | drift | tandem | time | drag | stunt. r: recommended rating. pay: prize for three stars the first time. pace: how hard the field pushes.
export const SERIES = [
  { id: 'lot', pace: 0.8, name: 'Lot Rats', jp: '駐車場', track: 'park', blurb: 'Cones, cheap tyres and no witnesses.', boss: { name: 'Daiki', car: 'ae86', line: 'You park here now? Prove it.', look: { design: 'panda', colors: ['#f4f4f1', '#141518', '#e0102c', '#ffd400'], rim: ['m:ae86', '#e8e3d2'] } }, ev: [
    { name: 'First Smoke', kind: 'drift', r: 264, pay: 5000 }, { name: 'Trolley Dash', kind: 'race', laps: 3, n: 3, r: 270, pace: 0.78, pay: 6000 }, { name: 'Wrong Way Round', kind: 'drift', rev: 1, r: 285, pay: 7000 }, { name: 'Daiki’s Lot', kind: 'tandem', boss: 1, r: 295, skill: 0.25, pay: 10000 }] },
  { id: 'minami', pace: 0.84, name: 'Minami Cup', jp: 'ミナミ杯', track: 'minami', blurb: 'Your first real circuit. Kerbs, crowds and a stopwatch.', boss: { name: 'Rena', car: 's15', line: 'I set the lap record here. Twice.', look: { design: 'split', colors: ['#ffffff', '#e23a7a', '#14151a', '#7fe0ff'], rim: ['m:r34', '#f2f2ee'], wing: 'street', front: 'lip', sides: 'skirt' } }, ev: [
    { name: 'Club Race', kind: 'race', laps: 2, n: 4, r: 315, pay: 9000 }, { name: 'Kerb Appeal', kind: 'drift', r: 325, pay: 10000 }, { name: 'Against the Clock', kind: 'time', laps: 3, r: 340, pay: 11000 }, { name: 'Rena', kind: 'race', boss: 1, laps: 3, n: 1, r: 352, skill: 0.5, pay: 16000 }] },
  { id: 'sakura', pace: 0.86, name: 'Sakura Touge', jp: '桜峠', track: 'sakura', blurb: 'A mountain pass at dawn. The guardrail does not forgive.', boss: { name: 'Old Hoshi', car: 'rx7', line: 'Forty years on this road. Keep up.', look: { design: 'spine', colors: ['#f2c200', '#14151a', '#ffffff', '#e0102c'], rim: ['m:supra', '#d8b04a'], wing: 'duck', front: 'lip' } }, ev: [
    { name: 'Petal Storm', kind: 'drift', r: 365, pay: 14000 }, { name: 'Morning Delivery', kind: 'race', laps: 2, n: 3, r: 380, pay: 15000 }, { name: 'Downhill Special', kind: 'race', rev: 1, laps: 2, n: 4, r: 395, pay: 17000 }, { name: 'Old Hoshi', kind: 'tandem', boss: 1, r: 405, skill: 0.38, pay: 24000 }] },
  { id: 'harbor', pace: 0.87, name: 'Harbor Nights', jp: '港の夜', track: 'harbor', blurb: 'Containers on both sides. No runoff at all.', boss: { name: 'Volkov', car: 'm3', line: 'The walls here are mine. I put half the dents in them.', look: { design: 'camo', colors: ['#3b3f46', '#23262b', '#e0102c', '#8c9096'], rim: ['m:m3', '#c8a24a'], wing: 'gt', wide: 'wide', finish: 'matte' } }, ev: [
    { name: 'Night Shift', kind: 'race', laps: 3, n: 4, r: 420, pay: 20000 }, { name: 'Dockside Slide', kind: 'drift', rev: 1, r: 435, pay: 22000 }, { name: 'Customs Run', kind: 'time', laps: 3, r: 450, pay: 24000 }, { name: 'Volkov', kind: 'tandem', boss: 1, r: 470, skill: 0.62, pay: 34000 }] },
  { id: 'neon', pace: 0.88, name: 'Neon Expressway', jp: '首都高', track: 'neon', blurb: 'Raised road, tall towers, very long straights.', boss: { name: 'Kage', car: 'r34', line: 'Blink and I am a tail light.', look: { design: 'shards', colors: ['#101426', '#5b3df5', '#39d5ff', '#ffffff'], rim: ['m:r34', '#c9a24a'], wing: 'gt', front: 'split', sides: 'blade', rear: 'diff', glow: '#5b3df5', finish: 'pearl' } }, ev: [
    { name: 'Midnight Club', kind: 'race', laps: 2, n: 5, r: 490, pay: 28000 }, { name: 'Last Train Home', kind: 'time', laps: 2, r: 510, pay: 30000 }, { name: 'Light Trails', kind: 'drift', r: 525, pay: 33000 }, { name: 'Kage', kind: 'race', boss: 1, laps: 2, n: 1, r: 545, skill: 0.72, pay: 48000 }] },
  { id: 'canyon', pace: 0.83, name: 'Canyon Run', jp: '大峡谷', track: 'canyon', blurb: 'Desert heat, big power and bigger drops.', boss: { name: 'Dallas', car: 'hellcat', line: 'Where I come from we call that a warm-up lap.', look: { design: 'flames', colors: ['#14151a', '#ff5a1f', '#ffd400', '#e0102c'], rim: ['m:hellcat', '#4a4c52'], wing: 'none', hood: 'scoop', wide: 'bolt' } }, ev: [
    { name: 'High Noon', kind: 'race', laps: 2, n: 5, r: 570, pay: 38000 }, { name: 'Dust Devils', kind: 'drift', r: 585, pay: 42000 }, { name: 'Against the Sun', kind: 'race', rev: 1, laps: 2, n: 5, r: 605, pay: 46000 }, { name: 'Dallas', kind: 'race', boss: 1, laps: 2, n: 1, r: 625, skill: 0.8, pay: 65000 }] },
  { id: 'snow', pace: 0.7, name: 'Snow King', jp: '雪の王', track: 'snow', blurb: 'Half the grip. Twice the angle.', boss: { name: 'Freja', car: 'gt3', line: 'Do not brake. Never brake.', look: { design: 'sweep', colors: ['#e9f1f8', '#1c6fb8', '#ffffff', '#ff7a00'], rim: ['m:gt3', '#f2f2ee'], wing: 'swan', front: 'split' } }, ev: [
    { name: 'Powder Day', kind: 'drift', r: 640, pay: 52000 }, { name: 'Ice Age', kind: 'race', laps: 3, n: 5, r: 655, pay: 56000 }, { name: 'White Out', kind: 'time', rev: 1, laps: 3, r: 670, pay: 60000 }, { name: 'Freja', kind: 'tandem', boss: 1, r: 690, skill: 0.68, pay: 85000 }] },
  { id: 'final', pace: 0.8, name: 'Full Lock', jp: '全開', track: 'neon', blurb: 'Four nights. Four roads. One of you goes home with both keys.', boss: { name: 'Zero', car: 'svj', line: 'Win, and the bull is yours.', look: { design: 'endurance', colors: ['#14151a', '#e0102c', '#ff7a00', '#ffffff'], rim: ['m:huracan', '#e0102c'], wing: 'mega', front: 'split', sides: 'blade', rear: 'race', wide: 'wide', finish: 'satin' } }, ev: [
    { name: 'Mei', kind: 'tandem', track: 'sakura', rev: 1, r: 730, skill: 0.84, pay: 75000, who: { name: 'Mei', car: 'f40', look: { design: 'none', colors: ['#c8102e', '#14151a', '#ffffff', '#ffd400'], rim: ['m:hellcat', '#d8b04a'] } } }, { name: 'City on Fire', kind: 'race', track: 'neon', rev: 1, laps: 2, n: 5, r: 760, pay: 80000 }, { name: 'Walls Closing In', kind: 'drift', track: 'harbor', r: 780, pay: 90000 }, { name: 'Zero', kind: 'race', boss: 1, track: 'canyon', laps: 3, n: 1, r: 830, skill: 0.95, pace: 0.84, pay: 200000 }] },
  // The drag ladder stands apart from the main career: it is open from the first day and has its own order. d: distance in metres.
  { id: 'drag', side: 1, name: 'Strip Kings', jp: 'ゼロヨン', track: 'strip', blurb: 'Ten names on a wall. Beat one and yours moves up.', boss: { name: 'Kaminari', car: 'chiron', line: 'Nobody has seen my number light up second.', look: { design: 'sweep', colors: ['#0d1b3e', '#39d5ff', '#ffffff', '#ffd400'], rim: ['stock', '#c5ccd3'], finish: 'pearl', glow: '#39d5ff' } }, ev: [
    { name: 'Number Ten', kind: 'drag', d: 201.17, r: 264, skill: 0.1, pay: 4000, who: { name: 'Beans', car: 'ae86', line: 'Stock clutch, no fear.', look: { design: 'none', colors: ['#7a1f1f', '#14151a', '#ffffff', '#ffd400'], rim: ['m:ae86', '#c5ccd3'] } } },
    { name: 'Number Nine', kind: 'drag', d: 201.17, r: 325, skill: 0.22, pay: 7000, who: { name: 'Paolo', car: 's15', line: 'Eighth mile. Do not blink.', look: { design: 'split', colors: ['#1f55c8', '#f4f4f1', '#ffd400', '#14151a'], wing: 'gt' } } },
    { name: 'Number Eight', kind: 'drag', d: 402.34, r: 385, skill: 0.32, pay: 11000, who: { name: 'Marlene', car: 'mustang', line: 'Eight cylinders. You bring four, that is your problem.', look: { design: 'panda', colors: ['#1e5b3a', '#f3efe2', '#ffd400', '#14151a'], wing: 'none' } } },
    { name: 'Number Seven', kind: 'drag', d: 402.34, r: 430, skill: 0.42, pay: 16000, who: { name: 'Tess', car: 'rx7', line: 'Listen for the turbos. Then watch me go.', look: { design: 'shards', colors: ['#e23a7a', '#ffffff', '#14151a', '#7fe0ff'], wing: 'swan', wide: 'wide' } } },
    { name: 'Number Six', kind: 'drag', boss: 1, d: 402.34, r: 475, skill: 0.52, pay: 26000, who: { name: 'Big Sho', car: 'supra', line: 'Beat her and she is yours. Nobody has.', look: { design: 'none', colors: ['#f2f2ee', '#14151a', '#e0102c', '#ffd400'], rim: ['m:supra', '#d8b04a'], wing: 'street', front: 'split', hood: 'vent' } } },
    { name: 'Number Five', kind: 'drag', pro: 1, d: 402.34, r: 530, skill: 0.6, pay: 36000, who: { name: 'Dutch', car: 'hellcat', line: 'Pro tree from here on. Four tenths, amber to green.', look: { design: 'flames', colors: ['#ff7a00', '#14151a', '#ffffff', '#ffd400'], wing: 'none', hood: 'scoop' } } },
    { name: 'Number Four', kind: 'drag', pro: 1, d: 402.34, r: 590, skill: 0.68, pay: 48000, who: { name: 'Nadia', car: 'gt3', line: 'All four tyres. No drama.', look: { design: 'endurance', colors: ['#c5ccd3', '#e0102c', '#14151a', '#ffffff'], wing: 'swan' } } },
    { name: 'Number Three', kind: 'drag', pro: 1, d: 804.67, r: 650, skill: 0.75, pay: 64000, who: { name: 'Rico', car: 'huracan', line: 'Half a mile. Now it gets honest.', look: { design: 'spine', colors: ['#9acd1e', '#14151a', '#ffffff', '#ff7a00'], wing: 'gt' } } },
    { name: 'Number Two', kind: 'drag', pro: 1, d: 402.34, r: 730, skill: 0.84, pay: 90000, who: { name: 'Vesper', car: 'p720', line: 'You will be racing my tail lights.', look: { design: 'camo', colors: ['#14151a', '#5b3df5', '#39d5ff', '#ffffff'], wing: 'mega', finish: 'satin' } } },
    { name: 'Kaminari', kind: 'drag', boss: 1, pro: 1, d: 804.67, r: 830, skill: 0.92, pay: 180000 }] },
  // Two wheels: a ladder of its own for motorcycles, open from the first day too. lv: how far up it is, which sets how good the field is. par: the rival's time on the strip.
  { id: 'moto', side: 1, bike: 1, pace: 0.855, name: 'Two Wheels', jp: '単車', track: 'sakura', blurb: 'Leathers on, visor down. The same roads look narrower from up here.', boss: { name: 'Kaze', car: 'panigale' }, ev: [
    { name: 'Learner Plates', kind: 'stunt', track: 'park', r: 400, pay: 4000, who: { name: 'Uncle Taro', car: 'vespa', line: 'Front wheel up, head down. Then we talk about racing.' } },
    { name: 'Ton-Up Club', kind: 'race', track: 'minami', laps: 2, n: 3, r: 420, lv: 0, pace: 0.83, pay: 6000 },
    { name: 'Morning Post', kind: 'time', track: 'sakura', laps: 2, r: 440, pay: 8000 },
    { name: 'Container Hop', kind: 'stunt', track: 'harbor', r: 470, pay: 10000 },
    { name: 'Knee Down', kind: 'race', track: 'sakura', rev: 1, laps: 2, n: 4, r: 500, lv: 2, pay: 13000 },
    { name: 'Green Means Go', kind: 'drag', track: 'strip', d: 402.34, r: 535, par: 11.5, skill: 0.4, pay: 16000, who: { name: 'Hana', car: 'mt09', line: 'Three cylinders. Two wheels, sometimes one.', look: { colors: ['#ffd400', '#111214', '#ffffff', '#ffd400'], rim: ['stock', '#1a1b1e'], suit: '#23262c' } } },
    { name: 'Suki', kind: 'race', boss: 1, track: 'harbor', laps: 3, n: 1, r: 570, lv: 3, skill: 0.66, pace: 0.89, pay: 22000, who: { name: 'Suki', car: 'ssport', line: 'Beat me and she is yours. I will want her back.', look: { colors: ['#f2f2ee', '#111214', '#c8102e', '#e23a7a'], rim: ['stock', '#e23a7a'], suit: '#e8e9ec', finish: 'pearl' } } },
    { name: 'Sky Over Mojave', kind: 'stunt', track: 'canyon', r: 610, pay: 26000 },
    { name: 'Night Flight', kind: 'race', track: 'neon', laps: 2, n: 5, r: 650, lv: 5, pay: 32000 },
    { name: 'Desert Clock', kind: 'time', track: 'canyon', rev: 1, laps: 2, r: 690, pay: 36000 },
    { name: 'Half a Mile', kind: 'drag', pro: 1, track: 'strip', d: 804.67, r: 720, par: 15.5, skill: 0.7, pay: 42000, who: { name: 'Mateo', car: 'h2r', line: 'It has a blower. You have courage. Let us see which is quicker.', look: { colors: ['#c9ccd0', '#161616', '#2f7a00', '#37b400'], suit: '#101114' } } },
    { name: 'Full House', kind: 'race', track: 'canyon', laps: 2, n: 5, r: 750, lv: 6, pay: 50000 },
    { name: 'Kaze', kind: 'race', boss: 1, track: 'sakura', laps: 3, n: 1, r: 800, lv: 7, skill: 0.92, pay: 100000, who: { name: 'Kaze', car: 'panigale', line: 'Forty years they told me this road belongs to cars.', look: { colors: ['#14151a', '#c9a24a', '#c9a24a', '#c9a24a'], rim: ['stock', '#c9a24a'], suit: '#101114', finish: 'satin' } } }] },
];
export const EVENTS = SERIES.flatMap((s, si) => s.ev.map((e, i) => ({ ...e, id: `${s.id}${i + 1}`, series: s, si, i, track: e.track ?? s.track, rev: !!e.rev })));
export const EVENT = Object.fromEntries(EVENTS.map((e) => [e.id, e]));
export const MAIN = EVENTS.filter((e) => !e.series.side);
// The events that follow each other: the whole career, or one side ladder.
const chain = (e) => (e.series.side ? EVENTS.filter((x) => x.si === e.si) : MAIN);
export const after = (e) => { const c = chain(e); return c[c.indexOf(e) + 1]; };
// An event opens once the one before it has a star.
export const isOpen = (e, stars, all) => { if (all) return true; const c = chain(e), k = c.indexOf(e); return k === 0 || (stars[c[k - 1].id] ?? 0) > 0; };
export const nextEvent = (stars, L = MAIN) => L.find((e) => !(stars[e.id] > 0)) ?? L[L.length - 1];
export const payout = (e, got, had) => { const f = [0, 0.5, 0.75, 1], first = Math.max(0, f[got] - f[had]) * e.pay; return Math.round((first + (got ? f[got] * e.pay * (had ? 0.35 : 0) : e.pay * 0.12)) / 50) * 50; };

// Points for one, two and three stars, per lap, and how many laps a drift event runs.
const GOALS = { park: [5, 12, 25], minami: [9, 22, 44], sakura: [12, 28, 55], harbor: [11, 26, 50], neon: [10, 22, 40], canyon: [18, 40, 70], snow: [20, 45, 80] }, DLAPS = { park: 3, minami: 2, harbor: 2, snow: 2 };
export const driftLaps = (id) => DLAPS[id] ?? 1;
// The same for tricks on a motorcycle, measured with test riders who use a third, two thirds and nearly all of the straights.
const TRICKS = { park: [1000, 2500, 4500], minami: [3000, 7500, 14000], sakura: [4500, 10000, 17000], harbor: [3500, 9000, 18000], neon: [5000, 11000, 18000], canyon: [12000, 30000, 60000], snow: [2000, 4500, 7500] };
export const stuntGoals = (id, laps) => TRICKS[id].map((g) => Math.round(g * laps / 500) * 500);
export const driftGoals = (id, laps, k = 1) => GOALS[id].map((g) => Math.round(g * laps * k * 2) * 500);
export const KINDS = { race: { name: 'Race', jp: '勝負', icon: 'flag' }, drift: { name: 'Drift Run', jp: '単走', icon: 'wheel' }, tandem: { name: 'Tandem', jp: '追走', icon: 'swap' }, time: { name: 'Time Attack', jp: '計時', icon: 'clock' }, stunt: { name: 'Stunt Run', jp: '曲乗', icon: 'up' }, drag: { name: 'Drag', jp: 'ゼロヨン', icon: 'bolt' }, free: { name: 'Free Run', jp: '自由', icon: 'car' }, meet: { name: 'Car meet', jp: '集会', icon: 'car' }, roam: { name: 'Free roam', jp: '自由', icon: 'map' } };

// Turns a career event into the settings for one outing. Every loss in a row makes it a little kinder: rivals ease off, or the one-star mark comes closer.
export function eventCfg(e, lost = 0) {
  const n = EVENTS.indexOf(e), c = { mode: e.kind, track: e.track, rev: e.rev, event: e.id, seed: n + 1, ease: Math.min(5, lost) };
  if (e.kind === 'race') { c.laps = e.laps; const lv = e.lv ?? e.si; c.rivals = rivals(e.boss ? 0 : e.n, e.r, n + 1, 0.34 + 0.075 * lv, e.series.bike); c.band = lerp(0.26, 0.16, lv / 7); c.pace = e.pace ?? e.series.pace - (e.boss ? 0.015 : 0); if (e.boss) c.rivals.push(bossRival(e)); }
  if (e.kind === 'time') c.laps = e.laps;
  if (e.kind === 'drift' || e.kind === 'stunt') { c.laps = driftLaps(e.track); c.goals = (e.kind === 'stunt' ? stuntGoals : driftGoals)(e.track, c.laps); c.goals[0] = Math.round(c.goals[0] * (1 - 0.1 * c.ease) / 500) * 500; }
  if (e.kind === 'tandem') c.rivals = [bossRival(e)];
  // Motorcycles of one rating differ a lot on the strip, so there the rival waits a little for a slower one.
  if (e.kind === 'drag') { c.dist = e.d; c.pro = !!e.pro; c.par = e.par ?? parTime(e.r, e.d) * lerp(1.045, 1.012, e.skill); if (e.series.bike) { c.edge = lerp(1.045, 1.012, e.skill); c.give = 1.2; } c.boss = !!e.boss; const o = bossRival(e); o.boss = !!e.boss; c.rivals = [o]; }
  return c;
}
// Stars for a finished outing.
export function starsFor(r) {
  const c = r.cfg; if (c.mode === 'race') { const n = r.table.length; return n === 2 ? (r.place === 1 ? 3 : 0) : [3, 2, 1][r.place - 1] ?? 0; }
  if (c.mode === 'drift' || c.mode === 'stunt') return c.goals.filter((g) => r.score >= g).length;
  if (c.mode === 'tandem') return r.win ? (r.sumMe - r.sumOt > 12 * (r.me.length / 2) ? 3 : 2) : 0;
  if (c.mode === 'drag') { if (r.me.foul) return 0; if (!r.ot) return c.times.filter((t) => r.me.et <= t).length; const L = r.lengths / (r.bike ? 2 : 1); return !r.win ? 0 : c.boss || L >= 4 ? 3 : L >= 2 ? 2 : 1; }
  if (c.mode === 'time') return r.best ? c.times.filter((t) => r.best <= t).length : 0; return 0;
}

// What a well driven car of a given rating needs for the quarter mile, and how other distances compare.
const PAR = [[264, 16.5], [325, 14.3], [370, 13.2], [420, 12.45], [460, 11.9], [510, 11.4], [560, 10.8], [610, 10.3], [670, 9.9], [720, 9.5], [770, 9.25], [820, 9], [920, 8.4]];
export const parTime = (r, d = 402.34) => { let k = 1; while (k < PAR.length - 1 && PAR[k][0] < r) k++; const [a, x] = PAR[k - 1], [b, y] = PAR[k]; return lerp(x, y, clamp((r - a) / (b - a), 0, 1.4)) * (d < 300 ? 0.655 : d > 500 ? 1.55 : 1); };
export const MILES = { 201: '1/8 mile', 402: '1/4 mile', 805: '1/2 mile' };
const NAMES = ['Kenta', 'Yuki', 'Marco', 'Sasha', 'Jun', 'Priya', 'Theo', 'Aiko', 'Diego', 'Lena', 'Tariq', 'Noor', 'Haru', 'Bex', 'Ivan', 'Suki', 'Omar', 'Wes', 'Mina', 'Rico', 'Taro', 'Vik', 'Ziggy', 'Koji'];
const PAINT = [['#f4f4f1', '#e0102c', '#14151a', '#ffd400'], ['#14151a', '#ffd400', '#ffffff', '#e0102c'], ['#0c7a43', '#f3efe2', '#ffd400', '#14151a'], ['#1f55c8', '#ffffff', '#ffd400', '#14151a'], ['#ff7a00', '#14151a', '#ffffff', '#39d5ff'], ['#7b2fd0', '#39e0c0', '#ffffff', '#14151a'], ['#c5ccd3', '#1f55c8', '#e0102c', '#14151a'], ['#e23a7a', '#ffffff', '#14151a', '#7fe0ff'], ['#9acd1e', '#14151a', '#ffffff', '#ff7a00'], ['#7a1f1f', '#e8d9b0', '#14151a', '#ffffff'], ['#39a7c9', '#ff5a1f', '#ffffff', '#14151a'], ['#efe7d2', '#7a4a2a', '#c23a22', '#14151a']];


// Builds a rival's car up to a target rating, then dresses it.
const designs = Object.keys(DESIGNS), sponsors = Object.keys(SPONSORS);
export function rivalSetup(def, target, seed, look) {
  const r = rng(seed * 7919 + def.id.length * 31 + 11), s = stockSetup(def), pick = (a) => a[Math.floor(r() * a.length)], P = partsOf(def), keys = Object.keys(P).filter((k) => k !== 'angle' && k !== 'nitro'); s.tune = defaultTune(); s.parts = def.bike ? {} : { angle: 2, diff: 1 };
  for (let g = 0; g < 90 && rating(def, s) < target; g++) { const k = pick(keys); if ((s.parts[k] ?? 0) < P[k].lv.length - 1) s.parts = { ...s.parts, [k]: (s.parts[k] ?? 0) + 1 }; }
  if (def.bike) { const L = look ?? {}, c = L.colors ?? pick([def.livery.colors, ...PAINT]); s.livery = { ...s.livery, colors: [...c], finish: L.finish ?? pick(['gloss', 'gloss', 'metallic', 'pearl', 'matte']), decals: [] }; s.rim = { style: 'stock', color: L.rim?.[1] ?? pick([def.rimColor, '#1a1b1e', '#d8dade', '#c9a24a', c[3]]) }; s.rider = { suit: L.suit ?? pick(['#1b1c20', '#e8e9ec', '#23262c', ['#7a4a2a', '#e8d9b0'].includes(c[1]) ? c[2] : c[1]]), trim: c[3], helmet: L.helmet ?? pick([c[3], c[0], '#f4f4f1', '#14151a']) }; s.smoke = '#ffffff'; return s; }
  const L = look ?? {}, tier = clamp((target - 260) / 500, 0, 1); s.livery = { ...s.livery, design: L.design ?? pick(designs), colors: L.colors ?? pick(PAINT), finish: L.finish ?? pick(['gloss', 'gloss', 'metallic', 'pearl', 'matte'].slice(0, 2 + Math.round(tier * 3))), plate: String(Math.floor(10 + r() * 89)) + '-' + String(Math.floor(100 + r() * 899)), decals: [] };
  if (r() < 0.8) { const a = pick(sponsors), b = pick(sponsors); s.livery.decals.push({ k: 'spon', id: a, p: 'side', on: 3, x: 0.52, y: 0.3, s: 0.62, r: 0 }, { k: 'spon', id: b, p: 'side', on: 3, x: 0.2, y: 0.42, s: 0.3, r: 0 }); } if (r() < 0.6) s.livery.decals.push({ k: 'num', t: String(Math.floor(1 + r() * 98)), id: 'num', p: 'side', on: 3, x: 0.52, y: 0.52, s: 0.42, r: 0, c: '#14151a', bg: '#ffffff' });
  s.kit = { ...s.kit, front: L.front ?? (r() < 0.3 + tier * 0.5 ? pick(['lip', 'split']) : 'stock'), sides: L.sides ?? (r() < 0.3 + tier * 0.5 ? pick(['skirt', 'blade']) : 'stock'), rear: L.rear ?? (r() < tier ? pick(['diff', 'race']) : 'stock'), hood: L.hood ?? (r() < tier * 0.7 ? pick(['vent', 'carbon']) : 'stock'), wide: L.wide ?? (r() < tier * 0.5 ? pick(['wide', 'bolt']) : 'stock'), wing: L.wing ?? (r() < 0.25 + tier * 0.6 ? pick(['duck', 'street', 'gt', 'swan', 'mega']) : s.kit.wing) };
  s.rim = L.rim ? { style: L.rim[0], color: L.rim[1] } : { style: pick(['stock', 'stock', 'm:ae86', 'm:s15', 'm:r34', 'm:rx7', 'm:supra', 'm:m3', 'm:c8', 'm:gt3', 'm:hellcat', 'm:f40', 'm:huracan', 'm:p720', 'm:mx5', 'm:e30', 'm:s30', 'm:nsx', 'm:delta', 'm:gt3rs']), color: pick(['#d8dade', '#2a2c31', '#c9a24a', '#f2f2ee', '#5a5e66', '#e0102c']) }; s.stance = { height: 0.02 + r() * 0.035, camber: 1.5 + r() * 3.5, offset: r() * 0.03 }; s.glow = L.glow ?? null; s.smoke = pick(['#ffffff', '#ffffff', '#ffffff', '#ffb6d0', '#a9d8ff', '#ffe08a']); return s;
}
// Picks cars whose stock rating sits just under the target.
export function rivals(n, target, seed, skill, bikes) {
  const all = bikes ? BIKES : CARS.filter((d) => !d.lux), r = rng(seed * 131 + 7), near = all.map((d) => ({ d, k: rating(d, { parts: {}, tune: defaultTune() }) })).sort((a, b) => b.k - a.k), fits = near.filter((c) => c.k <= target + 12 && c.k > target - 260).slice(0, bikes ? 7 : 10), pool = fits.length ? fits : near.slice(-2), names = [...NAMES], out = [];
  let left = [...pool]; for (let i = 0; i < n; i++) { if (!left.length) left = [...pool]; const c = left.splice(Math.floor(r() * left.length), 1)[0] ?? { d: all[0] }; const name = names.splice(Math.floor(r() * names.length), 1)[0]; out.push({ name, id: c.d.id, setup: rivalSetup(c.d, target * lerp(0.95, 1.02, r()), seed * 17 + i + 1, null), skill: clamp(skill + (r() - 0.5) * 0.1, 0.1, 1) }); }
  return out;
}
export const bossRival = (e) => { const b = e.who ?? e.series.boss; return { name: b.name, id: b.car, setup: rivalSetup(CAR[b.car], e.r, 99, b.look), skill: e.skill ?? 0.8, boss: true, line: b.line }; };
