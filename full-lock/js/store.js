// The player's save: money, cars, parts, liveries, records and settings. Kept in this browser only.
import { CARS, CAR } from './cars.js';
import { stockSetup } from './carview.js';
import { defaultTune, PARTS, partPrice, SWAPS, rating } from './physics.js';
import { RIMS, WINGS, KITS } from './carparts.js';
import { FINISHES } from './livery.js';

const KEY = 'fulllock.v1';
export const OPT = { steer: 'pads', side: 0, assist: 1, autogas: false, manual: false, autotune: false, goal: 'drift', unit: 'kmh', cam: 0, master: 0.9, engine: 0.8, fx: 0.8, music: 0.5, quality: 'auto', shake: true, damage: 'full', slowmo: true, buzz: true, size: 1, see: 0.5, lay: {}, fps: 60, wide: true, sandbox: false, tilt: 1, name: 'DRIVER', plain: false, block: null, uid: null, vrv: 0, vrq: 1, vrc: 1, vrs: 1, vrh: 0 };
export const newSetup = (def) => ({ ...stockSetup(def), ...(def.bike ? { rider: {} } : {}), tune: defaultTune(), own: { items: [], parts: {}, swaps: [] } });
const fresh = () => ({ v: 1, cash: 5000, cars: { ae86: newSetup(CAR.ae86) }, cur: 'ae86', stars: {}, lost: {}, best: {}, saved: [], opt: { ...OPT }, seen: {}, runs: 0, earned: 0 });

/*web*/// The first version drew its own wheels and wings. Those saves move to the nearest real wheel, and get the car's own wing back.
const OLD = { te: 'm:r34', star: 'm:hellcat', split: 'm:supra', mesh: 'm:m3', wata: 'm:ae86', dish: 'm:rx7', multi: 'm:gt3', wye: 'm:huracan', turbine: 'm:svj', fan: 'm:f40' }, OLDWING = { supra: 'street', r34: 'street', mustang: 'duck', hellcat: 'duck', c8: 'duck', gt3: 'swan', svj: 'gt' };/*end*/
const modern = (def, m, b, now) => {
  /*web*/if (!now) { const old = m.rim.style; m.rim = m.own.items.includes(`rim:${old}`) && OLD[old] ? { style: OLD[old], color: m.rim.color } : { ...b.rim }; if (m.kit.wing === OLDWING[def.id] && !m.own.items.includes(`wing:${m.kit.wing}`)) m.kit.wing = b.kit.wing; }
  m.own.items = m.own.items.map((k) => (k.startsWith('rim:') && OLD[k.slice(4)] ? 'rim:' + OLD[k.slice(4)] : k)); /*end*/if (!RIMS[m.rim.style]) m.rim = { ...b.rim }; if (!WINGS[m.kit.wing] || (m.kit.wing === 'stock' && !def.stockWing)) m.kit.wing = b.kit.wing; delete m.popup;
};
/*web*/// Number plates the cars came with under their earlier names.
const PLATE = { '13-954': 'SZ 16', 'RR 1': 'WB 1', 'RR 100': 'WB 100', 'RR 7': 'WB 7', 'RR 624': 'WB 624', 'LS 12': 'LX 12', 'S 600': 'KZ 600', 'G 63': 'ZGL 8', 'DB 11': 'PB 11', 'SL 1955': 'MV 1955', 'FKP 37': 'SA 19' };/*end*/
// Fills gaps left by older saves so new fields always exist. other: cars that only another edition of the game has. They wait there untouched.
const heal = (d) => {
  const f = fresh(), o = { ...f, ...d, opt: { ...OPT, ...d.opt } }; o.cars = {}; if (!o.opt.lay || typeof o.opt.lay !== 'object') o.opt.lay = {}; if (!o.lost || typeof o.lost !== 'object') o.lost = {};
  for (const [id, s] of Object.entries({ ...d.other, ...d.cars })) { if (!CAR[id]) { (o.other = { ...o.other })[id] = s; continue; } if (o.other?.[id]) { o.other = { ...o.other }; delete o.other[id]; } const b = newSetup(CAR[id]), m = { ...b, ...s }; for (const k of ['kit', 'rim', 'stance', 'tune', 'livery']) m[k] = { ...b[k], ...s[k] }; m.own = { items: s.own?.items ?? [], parts: s.own?.parts ?? { ...s.parts }, swaps: s.own?.swaps ?? [] }; m.livery.colors = b.livery.colors.map((c, i) => s.livery?.colors?.[i] ?? c); m.livery.decals = Array.isArray(m.livery.decals) ? m.livery.decals : []; /*web*/if (PLATE[m.livery.plate] && PLATE[m.livery.plate] === b.livery.plate) m.livery.plate = b.livery.plate; /*end*/if (b.rider) m.rider = { ...s.rider }; modern(CAR[id], m, b, !!RIMS[s.rim?.style] || !s.rim); o.cars[id] = m; }
  if (!Object.keys(o.cars).some((k) => !CAR[k].bike)) o.cars = { ...f.cars, ...o.cars }; if (!o.cars[o.cur]) o.cur = Object.keys(o.cars)[0]; if (!isFinite(o.cash)) o.cash = 5000; return o;
};

class Store {
  constructor() { let d = null; try { d = JSON.parse(localStorage.getItem(KEY)); } catch {} this.d = d ? heal(d) : fresh(); this.first = !d; this.t = 0; this.at0 = this.d.at ?? 0; this.last = this.text(); }
  // Everything but the time stamp, to tell whether something really changed.
  text() { return JSON.stringify({ ...this.d, at: 0 }); }
  save() { clearTimeout(this.t); this.t = setTimeout(() => this.flush(), 250); }
  flush() { clearTimeout(this.t); const s = this.text(); if (s === this.last && !this.full) return; this.last = s; this.d.at = Date.now(); this.write(); this.sync?.(); }
  write() { try { localStorage.setItem(KEY, JSON.stringify(this.d)); this.full = false; } catch (e) { this.full = e?.name === 'QuotaExceededError'; } }
  // Takes over a newer save from somewhere else.
  adopt(d) { this.d = heal(d); this.last = this.text(); this.first = false; this.write(); }
  reset() { const opt = this.d.opt; this.d = fresh(); this.d.opt = opt; this.flush(); }
  // Sandbox is a try-out: what is bought, won or sold in it is not kept. The save from before is put back when it is turned off.
  // The settings and the save object stay the same, so the screens that hold on to them keep working.
  setSandbox(on) {
    const o = this.d.opt; if (!!o.sandbox === !!on) return;
    if (on) { const keep = { ...this.d }; delete keep.opt; delete keep.real; this.d.real = structuredClone(keep); o.sandbox = true; }
    else { const real = this.d.real; if (real) { for (const k of Object.keys(this.d)) delete this.d[k]; Object.assign(this.d, real, { opt: o }); } o.sandbox = false; }
    this.save();
  }
  get opt() { return this.d.opt; } get cash() { return this.d.cash; } get def() { return CAR[this.d.cur]; } get setup() { return this.d.cars[this.d.cur]; }
  // The car and the motorcycle used last. There is always a car; the other one is null until the first motorcycle is bought.
  kind(bike) { const own = Object.keys(this.d.cars).filter((k) => !!CAR[k].bike === !!bike), last = !!this.def?.bike === !!bike ? this.d.cur : this.d[bike ? 'lastBike' : 'lastCar']; return own.includes(last) ? last : own[0] ?? null; }
  owned(id) { return !!this.d.cars[id]; }
  // Money. In sandbox mode everything is free.
  can(n) { return this.opt.sandbox || this.d.cash >= n; }
  spend(n) { if (this.opt.sandbox || !n) return true; if (this.d.cash < n) return false; this.d.cash -= n; this.save(); return true; }
  earn(n) { this.d.cash += Math.round(n); this.d.earned += Math.round(n); this.save(); }
  buyCar(id, setup) { if (this.owned(id) || !this.spend(CAR[id].price)) return false; this.addCar(id, setup); return true; }
  // A car won with parts on it keeps them.
  addCar(id, setup, use = true) { this.d.cars[id] = setup ? { ...newSetup(CAR[id]), ...structuredClone(setup), ...(CAR[id].bike ? { rider: {} } : {}), own: { items: [...Object.entries(setup.kit).map(([g, k]) => `${g}:${k}`), `rim:${setup.rim.style}`, `finish:${setup.livery.finish}`, ...(setup.glow ? ['glow:on'] : [])], parts: { ...setup.parts }, swaps: [] } } : newSetup(CAR[id]); if (use) this.use(id); this.save(); }
  use(id) { for (const k of [this.d.cur, id]) if (CAR[k]) this.d[CAR[k].bike ? 'lastBike' : 'lastCar'] = k; this.d.cur = id; }
  pick(id) { if (this.owned(id)) { this.use(id); this.save(); } }
  sellPrice(id) { const s = this.d.cars[id]; if (!s) return 0; let v = CAR[id].price * 0.6; for (const [k, l] of Object.entries(s.own.parts)) for (let i = 1; i <= l; i++) v += partPrice(CAR[id], k, i) * 0.4; return Math.round(v / 50) * 50; }
  // The last car stays, so there is always something with a roof. Motorcycles can all go.
  canSell(id) { return this.owned(id) && (!!CAR[id].bike || Object.keys(this.d.cars).filter((k) => !CAR[k].bike).length > 1); }
  sell(id) { if (!this.canSell(id)) return 0; const v = this.sellPrice(id), b = !!CAR[id].bike; delete this.d.cars[id]; if (this.d.cur === id) this.use(this.kind(b) ?? this.kind(false)); this.earn(v); return v; }
  // Parts stay in the garage once bought, so levels can be swapped freely.
  partLevel(k) { return this.setup.parts[k] ?? 0; } partOwned(k) { return this.setup.own.parts[k] ?? 0; }
  partCost(k, lv) { let c = 0; for (let l = this.partOwned(k) + 1; l <= lv; l++) c += partPrice(this.def, k, l); return c; }
  fitPart(k, lv) { if (!this.spend(this.partCost(k, lv))) return false; const s = this.setup; s.own.parts[k] = Math.max(this.partOwned(k), lv); s.parts = { ...s.parts, [k]: lv }; this.save(); return true; }
  itemCost(key) { const i = key.indexOf(':'), g = key.slice(0, i), k = key.slice(i + 1), s = this.setup, st = stockSetup(this.def); if (s.own.items.includes(key)) return 0; if (g === 'rim') return st.rim.style === k ? 0 : RIMS[k].price; if (g === 'wing') return st.kit.wing === k ? 0 : WINGS[k].price; if (g === 'swap') return k === 'stock' ? 0 : SWAPS[k]; if (g === 'finish') return FINISHES[k].price; if (g === 'glow') return 1200; if (g === 'roof') return k === 'carbon' ? 1800 : 0; return KITS[g]?.[k]?.price ?? 0; }
  buyItem(key) { const c = this.itemCost(key); if (!this.spend(c)) return false; if (c || !this.setup.own.items.includes(key)) this.setup.own.items.push(key); this.save(); return true; }
  rating(id = this.d.cur) { return rating(CAR[id], this.d.cars[id]); }
  // Records of cars and of motorcycles are kept apart.
  key(mode, what, rev, bike = this.def.bike) { return `${mode}:${what}${rev ? 'r' : ''}${bike && mode !== 'stunt' ? '/b' : ''}`; }
  // Records: lower is better for times, higher for scores. Returns true for a new best.
  record(key, val, low, extra) { const b = this.d.best[key]; if (b && (low ? b.v <= val : b.v >= val)) return false; this.d.best[key] = { v: val, car: this.d.cur, ...extra }; this.save(); return true; }
}
export const store = new Store();
addEventListener('pagehide', () => store.flush()); document.addEventListener('visibilitychange', () => { if (document.hidden) store.flush(); });
export { CARS, CAR, PARTS };
