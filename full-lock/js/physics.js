// How a car drives. Planar rigid body on two axles with combined-slip tyres, engine, gearbox and driver aids.
// Body frame: vx forward, vy left, r = yaw rate (left positive). Runs at a fixed 120 steps a second and needs no DOM.
import { clamp, lerp, smooth, damp, curve, rad, wrapPi } from './util.js';
import { BIKE_ENGINES, BIKE_PARTS, bikeClass, deriveBike } from './bike.js';

export const G = 9.81, DT = 1 / 120;

// red = redline, cyl/cross/flat drive the engine sound, turbo = share of torque that arrives with boost.
// voice: whose recording it speaks with. hush: how much of it stays under the bonnet, 0 to 1.
export const ENGINES = {
  '4AGE': { name: '1.6 Twin Cam Four', cyl: 4, hp: 128, nm: 149, red: 7800, turbo: 0, kg: 125 },
  SR20: { name: '2.0 Turbo Four', cyl: 4, hp: 247, nm: 275, red: 7300, turbo: 0.32, kg: 150 },
  '13B': { name: 'Twin Rotor Turbo', cyl: 2, rotary: 1, hp: 276, nm: 314, red: 8200, turbo: 0.3, kg: 130 },
  S54: { name: '3.2 Straight Six', cyl: 6, hp: 338, nm: 365, red: 8100, turbo: 0, kg: 175 },
  '2JZ': { name: '3.0 Twin Turbo Six', cyl: 6, hp: 326, nm: 441, red: 7000, turbo: 0.35, kg: 230 },
  RB26: { name: '2.6 Twin Turbo Six', cyl: 6, hp: 327, nm: 392, red: 8200, turbo: 0.33, kg: 220 },
  COYOTE: { name: '5.0 V8', cyl: 8, cross: 1, hp: 460, nm: 569, red: 7500, turbo: 0, kg: 200 },
  HEMI: { name: '6.2 Supercharged V8', cyl: 8, cross: 1, blower: 1, hp: 717, nm: 881, red: 6400, turbo: 0, kg: 290 },
  FLAT6: { name: '3.7 Twin Turbo Flat Six', cyl: 6, flat: 1, hp: 640, nm: 800, red: 7200, turbo: 0.32, kg: 205 },
  LT2: { name: '6.2 V8', cyl: 8, cross: 1, hp: 495, nm: 637, red: 6700, turbo: 0, kg: 210 },
  V10: { name: '5.2 V10', cyl: 10, hp: 631, nm: 600, red: 8600, turbo: 0, kg: 225 },
  V12: { name: '6.5 V12 Hybrid', cyl: 12, hp: 803, nm: 758, red: 8700, turbo: 0, kg: 269 },
  F120: { name: '2.9 Twin Turbo V8', cyl: 8, hp: 471, nm: 577, red: 7800, turbo: 0.42, kg: 180 },
  M840: { name: '4.0 Twin Turbo V8', cyl: 8, hp: 710, nm: 770, red: 8300, turbo: 0.3, kg: 170 },
  W16: { name: '8.0 Quad Turbo W16', cyl: 16, hp: 1479, nm: 1600, red: 6900, turbo: 0.3, kg: 400 },
  N73: { name: '6.75 V12', cyl: 12, hp: 453, nm: 720, red: 5900, turbo: 0, kg: 280, voice: 'V12', hush: 0.7 },
  N74: { name: '6.6 Twin Turbo V12', cyl: 12, hp: 624, nm: 800, red: 6500, turbo: 0.24, kg: 290, voice: 'V12', hush: 0.6 },
  N74S: { name: '6.75 Twin Turbo V12', cyl: 12, hp: 563, nm: 850, red: 6200, turbo: 0.24, kg: 290, voice: 'V12', hush: 0.6 },
  W12: { name: '6.0 Twin Turbo W12', cyl: 12, hp: 626, nm: 820, red: 6300, turbo: 0.28, kg: 280, voice: 'W16', hush: 0.25 },
  M279: { name: '6.0 Twin Turbo V12', cyl: 12, hp: 523, nm: 830, red: 6100, turbo: 0.26, kg: 285, voice: 'V12', hush: 0.5 },
  M157: { name: '5.5 Twin Turbo V8', cyl: 8, cross: 1, hp: 536, nm: 760, red: 6500, turbo: 0.28, kg: 215, voice: 'LT2' },
  EA825: { name: '4.0 Twin Turbo V8', cyl: 8, cross: 1, hp: 641, nm: 850, red: 6900, turbo: 0.3, kg: 220, voice: 'LT2' },
  AE31: { name: '5.2 Twin Turbo V12', cyl: 12, hp: 600, nm: 700, red: 7000, turbo: 0.26, kg: 270, voice: 'V12', hush: 0.15 },
  F136: { name: '4.7 V8', cyl: 8, cross: 1, hp: 454, nm: 520, red: 7500, turbo: 0, kg: 178, voice: 'COYOTE' },
  M198: { name: '3.0 Straight Six', cyl: 6, hp: 212, nm: 275, red: 6200, turbo: 0, kg: 250, voice: 'S54', hush: 0.1 },
  M158: { name: '6.0 Twin Turbo V12', cyl: 12, hp: 720, nm: 1000, red: 6600, turbo: 0.32, kg: 260, voice: 'V12' },
  F140: { name: '6.3 V12 Hybrid', cyl: 12, hp: 950, nm: 900, red: 9200, turbo: 0, kg: 265, voice: 'V12' },
  C30A: { name: '3.0 Twin Cam V6', cyl: 6, hp: 270, nm: 284, red: 8000, turbo: 0, kg: 160, voice: 'S54' },
  B6: { name: '1.6 Four', cyl: 4, hp: 115, nm: 135, red: 7200, turbo: 0, kg: 110, voice: '4AGE' },
  L24: { name: '2.4 Straight Six', cyl: 6, hp: 151, nm: 198, red: 6800, turbo: 0, kg: 190, voice: 'S54', hush: 0.1 },
  S14: { name: '2.3 Four', cyl: 4, hp: 195, nm: 240, red: 7300, turbo: 0, kg: 130, voice: '4AGE' },
  F2L: { name: '2.0 16-valve Turbo', cyl: 4, hp: 210, nm: 298, red: 6700, turbo: 0.36, kg: 150, voice: 'SR20' },
  B16B: { name: '1.6 High-rev Four', cyl: 4, hp: 182, nm: 160, red: 8600, turbo: 0, kg: 120, voice: '4AGE' },
  LT1: { name: '5.7 V8', cyl: 8, cross: 1, hp: 360, nm: 515, red: 6500, turbo: 0, kg: 240, voice: 'COYOTE' },
  '4G63': { name: '2.0 Rally Turbo', cyl: 4, hp: 286, nm: 392, red: 7200, turbo: 0.36, kg: 155, voice: 'SR20' },
  EA839: { name: '2.9 Twin Turbo V6', cyl: 6, hp: 450, nm: 600, red: 6800, turbo: 0.26, kg: 182, voice: 'RB26', hush: 0.15 },
  VR38: { name: '3.8 Twin Turbo V6', cyl: 6, hp: 545, nm: 632, red: 7100, turbo: 0.3, kg: 276, voice: 'RB26' },
  F113: { name: '4.9 Flat Twelve', cyl: 12, hp: 385, nm: 490, red: 6900, turbo: 0, kg: 250, voice: 'V12' },
  MA176: { name: '4.0 Flat Six', cyl: 6, flat: 1, hp: 493, nm: 460, red: 8800, turbo: 0, kg: 190, voice: 'FLAT6' },
  L522: { name: '5.7 V12', cyl: 12, hp: 510, nm: 580, red: 7500, turbo: 0, kg: 262, voice: 'V12' },
  L539: { name: '6.5 V12', cyl: 12, hp: 740, nm: 690, red: 8500, turbo: 0, kg: 235, voice: 'V12' },
  M838: { name: '3.8 Twin Turbo V8 Hybrid', cyl: 8, hp: 903, nm: 900, red: 8300, turbo: 0.24, kg: 200, voice: 'M840' },
};
Object.assign(ENGINES, BIKE_ENGINES); for (const k in ENGINES) { ENGINES[k].id = k; ENGINES[k].voice ??= k; }
// Engines that can be fitted to any car, with the crate price.
export const SWAPS = { SR20: 9000, '13B': 14000, '2JZ': 24000, RB26: 26000, COYOTE: 28000, HEMI: 60000, N74: 95000, V10: 110000, V12: 160000 };

export const PARTS = {
  engine: { name: 'Engine', fx: 'Power', cost: 0.05, base: 900, lv: ['Stock', 'Cams + Head', 'Forged Internals', 'Stroker', 'Full Race'] },
  turbo: { name: 'Turbo', fx: 'Power, boost lag', cost: 0.06, base: 1400, lv: ['Stock', 'Bigger Turbo', 'Big Single', 'Anti-lag Monster'] },
  ecu: { name: 'ECU + Exhaust', fx: 'Power, louder', cost: 0.022, base: 450, lv: ['Stock', 'Cat-back', 'Straight Pipe', 'Race Map'] },
  gearbox: { name: 'Gearbox', fx: 'Shift speed', cost: 0.025, base: 600, lv: ['Stock', 'Short Shift', 'Dogbox', 'Sequential'] },
  weight: { name: 'Weight Cut', fx: 'Lighter, faster changes', cost: 0.035, base: 700, lv: ['Stock', 'Strip Interior', 'Carbon Panels', 'Full Shell + Cage'] },
  tyres: { name: 'Tyres', fx: 'Grip', cost: 0.03, base: 500, lv: ['Street', 'Sport', 'Semi-slick', 'Slick', 'Race Slick'] },
  susp: { name: 'Suspension', fx: 'Grip, less body roll', cost: 0.028, base: 650, lv: ['Stock', 'Springs', 'Coilovers', 'Pro Coilovers'] },
  brakes: { name: 'Brakes', fx: 'Stopping power', cost: 0.02, base: 400, lv: ['Stock', 'Pads', 'Big Brake Kit', 'Carbon'] },
  angle: { name: 'Steering Angle Kit', fx: 'More drift angle', cost: 0.02, base: 800, lv: ['Stock 40°', '47°', '54°', 'Full Lock 62°'] },
  diff: { name: 'Differential', fx: 'Traction, easier slides', cost: 0.025, base: 600, lv: ['Stock', '1.5-way', '2-way', 'Welded'] },
  nitro: { name: 'Nitro', fx: 'Boost button', cost: 0.03, base: 900, lv: ['None', '50 Shot', '100 Shot', '200 Shot'] },
};
// The parts that fit a car or a motorcycle.
export const partsOf = (def) => (def.bike ? BIKE_PARTS : PARTS);
export const partPrice = (def, key, lv) => { const p = partsOf(def)[key]; if (!p) return 0; return Math.round((p.base + p.cost * Math.min(def.price, 400000)) * [0, 1, 2.1, 3.8, 6.2][lv] / 50) * 50; };
export const defaultTune = () => ({ gear: 0, bal: 0, bias: 0, steer: 0.5, boost: 0.5 });

const HP = [1, 1.12, 1.26, 1.42, 1.62], TB = [1, 1.12, 1.27, 1.46], EC = [1, 1.04, 1.085, 1.14], KG = [1, 0.95, 0.9, 0.84];

// Turns a car and its setup into the numbers the simulation runs on.
export function derive(def, setup = {}, drift = false) {
  if (def.bike) return deriveBike(def, setup, { ...defaultTune(), ...(setup.tune ?? {}) }, ENGINES);
  const p = setup.parts ?? {}, t = { ...defaultTune(), ...(setup.tune ?? {}) }, lv = (k) => p[k] ?? 0, sp = def.spec, st = setup.stance ?? {};
  const eng = ENGINES[setup.swap ?? sp.engine], base = setup.swap ? eng : sp, stockE = ENGINES[sp.engine];
  const mul = HP[lv('engine')] * TB[lv('turbo')] * EC[lv('ecu')] * lerp(0.96, 1.04, lv('turbo') || eng.turbo ? t.boost : 0.5);
  const hp = base.hp * mul, nm = base.nm * mul, help = drift ? 1 + 0.35 * clamp(1 - hp / sp.kg / 0.24, 0, 1) : 1.06, kgFix = setup.swap ? eng.kg - stockE.kg : 0;
  const kg = (sp.kg + kgFix) * KG[lv('weight')] + 75, turbo = clamp((eng.turbo ?? 0) + lv('turbo') * 0.1, 0, 0.6);
  const bal = clamp(sp.bal + (def.spec.bal > 0.48 ? kgFix / 9000 : -kgFix / 9000), 0.38, 0.6);
  const wing = { none: 0, stock: 0.18, duck: 0.12, street: 0.22, gt: 0.55, swan: 0.65, mega: 0.95 }[setup.kit?.wing ?? 'none'] ?? 0;
  const frontAero = { stock: 0, lip: 0.12, split: 0.4 }[setup.kit?.front ?? 'stock'] ?? 0, wide = { stock: 0, wide: 0.02, bolt: 0.03 }[setup.kit?.wide ?? 'stock'] ?? 0;
  const tierGrip = 0.98 + (def.tier - 1) * 0.045, mu = tierGrip + [0, 0.07, 0.14, 0.21, 0.3][lv('tyres')] + lv('susp') * 0.022 + wide - Math.abs((st.camber ?? 1.5) - 2) * 0.006;
  // A race setup with worn stock parts still needs somewhere to go: top speed follows the cube root of power.
  const top = sp.top / 3.6 * Math.cbrt(hp / sp.hp), red = eng.red + lv('engine') * 120, w = red * Math.PI / 30;
  const n = sp.gears ?? (def.tier >= 4 ? 7 : def.year < 1995 ? 5 : 6), v1 = lerp(16.5, 21, clamp((top - 55) / 50, 0, 1)), vg = [];
  for (let i = 0; i < n; i++) vg.push(v1 * Math.pow(top * 1.06 / v1, Math.pow(i / (n - 1), 0.92)) * (1 + t.gear * 0.14));
  const Tmax = nm, Tp = Math.min(Tmax * 1.02, hp * 745.7 / (0.9 * w)), xt = eng.turbo ? 0.5 : 0.62;
  const Tq = Math.min(Tp, Tmax) * help, Tm = Tmax * help, torque = curve([[0, Tm * 0.45], [0.18, Tm * 0.66], [xt, Tm], [0.9, Tq], [1, Tq * 0.9], [1.05, 0]]);
  const muF = drift ? 1.08 + (mu - 1) * 0.55 : mu, muR = drift ? 0.92 + (mu - 1) * 0.4 : mu * 1.06;
  return {
    hp, nm, kg, bal, drive: sp.drive, engine: setup.swap ?? sp.engine, eng, turbo, red, idle: 900, vg, torque, top,
    a: def.WB * (1 - bal), b: def.WB * bal, WB: def.WB, h: 0.46 + (def.H - 1.2) * 0.3 - (st.height ?? 0) * 0.5, L: def.L, W: def.W, FO: def.FO,
    mu, muF: muF * (1 + t.bal * 0.03), muR: muR * (1 - t.bal * 0.03), lock: rad([40, 47, 54, 62][lv('angle')]), drag: hp * 745.7 * 0.86 / Math.pow(top, 3), downF: 0.25 + frontAero, downR: 0.3 + wing,
    shift: [0.26, 0.19, 0.12, 0.06][lv('gearbox')], brake: (drift ? 1.0 : 1.1) + lv('brakes') * 0.16, bias: 0.6 + t.bias * 0.08, diff: lv('diff'), susp: lv('susp'),
    nitro: [0, 1, 1.5, 2.2][lv('nitro')], nosHp: [0, 70, 130, 230][lv('nitro')], steer: t.steer, drift, awdF: sp.drive === 'AWD' ? (drift ? 0.05 : 0.38) : sp.drive === 'FWD' && !drift ? 1 : 0, stiff: lv('susp') / 3, spin: 1.14 + 0.3 * clamp(hp / kg / 0.42, 0, 1) + 0.02 * lv('diff'),
  };
}

// Motorcycles have a scale of their own, fitted to laps of the simulation: the quicker one round a track has the higher number.
const bikePace = (def, d) => { const g = Math.log(d.mu), pw = d.hp / d.kg * 1000; return 124 + 554 * g + 383 * g * g + 443 * pw / (pw + 50) + 88 * Math.log(d.top / 60) + (d.brake - 0.74 - def.tier * 0.022) * 80 + (0.22 - d.shift) * 50 + d.nosHp * 0.4; };
// Seconds for a lap, the mean of the two test courses, straight from that number.
export const bikeLap = (def, setup) => { const r = bikePace(def, derive(def, setup)) / 1000; return (Math.exp(4.1605 - 0.9948 * r + 0.2933 * r * r) + Math.exp(4.5325 - 1.2008 * r + 0.4288 * r * r)) / 2; };
// One number for how quick a car is, used for matchmaking and the class badge.
export function rating(def, setup) {
  const d = derive(def, setup), pw = d.hp / d.kg * 1000;
  if (def.bike) return Math.round(clamp(bikePace(def, d), 100, 999));
  return Math.round(clamp((100 + 260 * Math.log(1 + pw / 130) + (d.mu - 1) * 520 + (d.brake - 1.1) * 90 + (d.downF + d.downR - 0.55) * 28 + (d.drive === 'AWD' ? 18 : 0) + d.nosHp * 0.12) * (d.drive === 'FWD' ? 0.9 : 1), 100, 999)); // laps of the simulation: pulling with the steered wheels costs two per cent
}
export const CLASSES = [['D', 0], ['C', 360], ['B', 440], ['A', 530], ['S', 640], ['X', 780]];
export const klass = (r) => { let c = 'D'; for (const [k, v] of CLASSES) if (r >= v) c = k; return c; };
export function stats(def, setup) {
  const d = derive(def, setup);
  return { power: d.hp, weight: d.kg - 75, top: d.top * 3.6, zero: sprint(def, setup), grip: d.mu, lock: d.lock * 180 / Math.PI, rating: rating(def, setup), brake: d.brake, nm: d.nm, lean: (d.lean ?? 0) * 180 / Math.PI, quick: d.quick ?? 0, drift: clamp((d.lock / rad(62)) * 55 + clamp(d.hp / d.kg / 0.35, 0, 1) * 30 + d.diff * 5 + (d.drive === 'AWD' ? -12 : d.drive === 'FWD' ? -20 : 0) + (d.bal > 0.48 ? 5 : 0), 5, 100) };
}
// Tyre force from slip, as a share of load. Peaks at a normalised slip of 1 and falls away gently so slides can be held.
const grip = (s, fall) => (s < 1 ? s * (2 - s) : 1 - fall * (1 - 1 / (1 + (s - 1) * 0.4)));

// Seconds to 100 km/h, taken from the real simulation.
const runs = new Map();
export function sprint(def, setup = {}) {
  const key = JSON.stringify([def.id, setup.parts, setup.swap, setup.tune, setup.kit?.wing, setup.kit?.wide]); if (runs.has(key)) return runs.get(key);
  const c = make(def, setup); let t = 0; c.in.gas = 1; while (c.kmh < 100 && t < 25) { c.step(); t += DT; } if (runs.size > 200) runs.clear(); runs.set(key, t); return t;
}

let ID = 0; const FULL = [0, 0, 0, 0]; // metres a wreck has lost in front, behind, left and right
export class Car {
  constructor(def, setup, drift = false, opt = {}) {
    this.id = ++ID; this.def = def; this.opt = { assist: 1, tcs: true, abs: true, auto: true, ...opt };
    this.retune(def, setup, drift);
    this.in = { steer: 0, gas: 0, brake: 0, hand: 0, nos: 0 }; this.hurt = null; this.crush = null; this.mud = 1; // how much loose ground holds the car back
    this.reset(0, 0, 0);
  }
  retune(def, setup, drift) { this.d = derive(def, setup, drift); this.I = this.d.kg * this.d.a * this.d.b * (0.98 - this.d.stiff * 0.06) + 60; }
  reset(x, z, psi, v = 0) {
    Object.assign(this, { x, z, psi, y: 0, vx: v, vy: 0, r: 0, wf: v, wr: v, delta: 0, s: 0, gear: 0, rpm: this.d.idle, shiftT: 0, boost: 0, nos: 1, nosOn: false, ax: 0, ay: 0, beta: 0, dbeta: 0, aF: 0, aR: 0, slipR: 0, slipF: 0, roll: 0, pitch: 0, rollV: 0, pitchV: 0, surf: 1, off: false, hit: 0, hitX: 0, hitZ: 0, reverse: false, rev: 0, limiter: false, rub: 0, touch: 0, angF: 0, angR: 0, heave: 0, slope: 0, bank: 0, loadF: 0, scrub: 0, stall: 0, bov: 0, dist: 0, px: x, pz: z, ppsi: psi, cut: 0, guide: null, sliding: 0, strip: null });
    while (this.gear < this.d.vg.length - 1 && v > this.d.vg[this.gear] * 0.8) this.gear++;
  }
  get speed() { return Math.hypot(this.vx, this.vy); }
  get kmh() { return this.speed * 3.6; }
  get dirX() { return Math.sin(this.psi); }
  get dirZ() { return Math.cos(this.psi); }
  // World velocity
  get wx() { return Math.sin(this.psi) * this.vx + Math.cos(this.psi) * this.vy; }
  get wz() { return Math.cos(this.psi) * this.vx - Math.sin(this.psi) * this.vy; }
  setWorldVel(x, z) { const s = Math.sin(this.psi), c = Math.cos(this.psi); this.vx = s * x + c * z; this.vy = c * x - s * z; }

  step(dt = DT) {
    const d = this.d, u = this.in, m = d.kg, o = this.opt, v = this.speed, A = o.assist;
    this.px = this.x; this.pz = this.z; this.ppsi = this.psi;
    // ---- pedals and direction ----
    let gas = clamp(u.gas, 0, 1), brk = clamp(u.brake, 0, 1), dir = 1;
    if (this.reverse) { if (gas > 0.1 && this.vx > -1.5) this.reverse = false; else { const g = gas; gas = brk; brk = g; dir = -1; } }
    else if (brk > 0.2 && gas < 0.1 && this.vx < 0.6 && v < 1.5) { this.rev += dt; if (this.rev > 0.18) this.reverse = true; } else this.rev = 0;
    const hand = u.hand > 0.3;

    // ---- slip angle of the whole car ----
    const moving = smooth(2.5, 7, v), beta = v > 1 && this.vx > -v * 0.5 ? Math.atan2(-this.vy, Math.max(0.01, this.vx)) : 0; // + = sliding right / pointing left of travel
    this.dbeta = this.beta === undefined ? 0 : lerp(this.dbeta, clamp(wrapPi(beta - this.beta) / dt, -9, 9), 0.25); this.beta = beta;
    const ab = Math.abs(beta), sliding = smooth(rad(9), rad(20), ab) * moving;
    this.sliding = sliding;

    // ---- steering: the front wheels trail towards the direction of travel, the player adds slip on top ----
    this.s = clamp(u.steer, -1, 1);
    const apF = d.drift ? 0.185 : 0.165, vf = Math.atan2(this.vy + d.a * this.r, Math.max(Math.abs(this.vx), 3)) * (this.vx < -1 ? -1 : 1);
    let ask = this.s * (apF * (d.drift ? 1.12 : 1.02) + 0.62 * Math.pow(1 - clamp(v / 15, 0, 1), 2)) * lerp(0.94, 1.08, d.steer);
    // In a slide the driver aid steers for a target angle: full steer into the drift = big stable angle, released = straighten up, opposite = switch sides.
    const bMax = d.lock * 0.98, sg = Math.sign(beta) || 1, NF0 = m * G * d.bal, hold1 = A * sliding;
    if (hold1 > 0.01) {
      const into = this.s * sg, big = Math.min(bMax, rad(56)), goal = sg * (into > 0 ? lerp(rad(d.drift ? 7 * gas : 0), big, Math.pow(into, 0.8)) : big * into);
      const acc = clamp((goal - beta) * 17 - this.dbeta * 6.5, -14, 14), q = clamp((this.I * acc + d.b * (this.Fyr ?? 0)) / (d.a * d.muF * this.surf * NF0), -1, 1);
      ask = lerp(ask, Math.sign(q) * apF * (1 - Math.sqrt(1 - Math.abs(q))), hold1);
    }
    const trail = A > 0 ? lerp(0.55, 1, A) : 0.45, fade = smooth(1.5, 5, v);
    let want = vf * trail * fade + ask;
    if (this.vx < -1) want = this.s * 0.5;
    const hurt = this.hurt; if (hurt) want = want * hurt.lock + hurt.toe; // see crash.js
    want = clamp(want, -d.lock, d.lock);
    const rate = (d.drift ? 9 : 6.5) * dt; this.delta += clamp(want - this.delta, -rate, rate);

    // ---- loads ----
    const v2 = this.vx * this.vx, aero = 0.6 * v2, wt = m * G;
    const shiftL = clamp(m * this.ax * d.h / d.WB, -wt * 0.28, wt * 0.28);
    const NF = Math.max(wt * d.bal - shiftL + aero * d.downF, wt * 0.08), NR = Math.max(wt * (1 - d.bal) + shiftL + aero * d.downR, wt * 0.08);

    // ---- engine and gearbox ----
    if (this.shiftT > 0) this.shiftT -= dt;
    const vg = d.vg[this.gear], wd = d.awdF ? lerp(this.wr, this.wf, d.awdF) : this.wr, x = Math.abs(wd) / vg;
    const S = this.strip, free = !S && this.shiftT > 0 || hand; let hang = 0; // S: a standing start on the drag strip, see drag.js
    if (S && S.clutch > 0) { hang = S.rl * S.clutch; S.clutch = Math.max(0, S.clutch - dt / 1.05); }
    const target = free ? d.idle + (d.red - d.idle) * gas * 0.9 : clamp(Math.max(x * d.red, hang, d.idle + gas * 1900 * (1 - smooth(0, 9, Math.abs(wd)))), d.idle, d.red * 1.03);
    this.rpm = damp(this.rpm, target, free ? 9 : 34, dt);
    const xr = this.rpm / d.red; this.limiter = xr > 0.985 && !free;
    if (this.limiter) this.cut = 0.035; else if (this.cut > 0) this.cut -= dt;
    const spool = gas * smooth(0.25, 0.6, xr), pb = this.boost; this.boost = damp(this.boost, spool, spool > this.boost ? 3.2 - d.turbo * 2.2 : 6, dt);
    if (pb > 0.45 && gas < 0.2 && this.lastGas > 0.5 && d.turbo) this.bov = pb; this.lastGas = gas; // the sound code clears bov
    let T = d.torque(Math.max(xr, 0.12)) * gas * (1 - d.turbo * (1 - this.boost) * 0.75);
    this.nosOn = false;
    if (u.nos > 0.3 && d.nitro && this.nos > 0 && gas > 0.3 && !this.reverse) { this.nosOn = true; this.nos = Math.max(0, this.nos - dt / (2.6 + d.nitro)); T += d.nosHp * 745.7 / Math.max(this.rpm * Math.PI / 30, 350); }
    if (S) T *= S.pw * (1 - S.bog); if (hurt) T *= hurt.power; if (this.cut > 0 || hand) T = 0; else if (this.shiftT > 0) T *= sliding * 0.6;
    const k = (d.red * Math.PI / 30) / vg * (this.reverse ? 1.2 : 1), engBrake = gas < 0.05 && !free ? d.nm * 0.13 * xr * k : 0;
    let drive = T * k * 0.88 * dir;

    // ---- contact patch velocities ----
    const cd = Math.cos(this.delta), sd = Math.sin(this.delta), vyf = this.vy + d.a * this.r, vyr = this.vy - d.b * this.r;
    const vlf = this.vx * cd + vyf * sd, vtf = -this.vx * sd + vyf * cd, vlr = this.vx, vtr = vyr;

    // ---- traction control: hold a useful amount of wheelspin instead of lighting the tyres up ----
    const surf = this.surf, muF = d.muF * surf * (hurt ? hurt.gripF : 1), kick = d.drift ? 1 - 0.13 * Math.abs(this.s) * gas * smooth(4, 10, v) * (1 - sliding) * (1 + d.diff * 0.12) : 1;
    const muR = d.muR * surf * kick * (hand ? 0.86 : 1) * (hurt ? hurt.gripR : 1);
    const hold = v / Math.max(0.42, Math.cos(beta)); // wheel speed that keeps a slide going at constant pace
    if (o.tcs && gas > 0) {
      const spin = S ? Math.abs(vlr) * 1.05 + 0.75 + S.spin : d.drift ? lerp(Math.abs(vlr) * 1.1 + 2.4, hold * (d.spin + 0.35 * (1 - smooth(7, 19, v))) + 1.4, Math.max(sliding, 0.35 * Math.abs(this.s))) : lerp(Math.abs(vlr) * 1.12 + 1.5, hold * 1.12 + 1, sliding);
      const over = Math.abs(this.wr) - spin; if (over > -0.6) drive *= clamp(1 - (over + 0.6) * 0.9, 0.02, 1);
      if (d.awdF) { const of = Math.abs(this.wf) - Math.abs(vlf) * 1.1 - 1.2; if (of > 0) drive *= clamp(1 - of * 0.5, 0.1, 1); }
    }

    // ---- wheels: semi-implicit so stiff tyres stay stable ----
    const kpR = d.drift ? 0.17 : 0.13, apR = d.drift ? 0.165 : 0.135, fallR = d.drift ? 0.1 : S ? 0.34 : 0.16, fallF = 0.1, kpF = 0.13;
    const Me = 0.16 * (d.nm > 700 ? 1.8 : 1) * k * k * (hand || (free && !sliding) ? 0 : 1), brakeF = m * G * d.brake * 1.05 * brk;
    const tyre = (w, vl, vt, N, mu, kp, ap, fall, out) => { const vr = Math.max(Math.abs(vl), 2.6), sx = (w - vl) / vr / kp, sy = -vt / vr / ap, s = Math.hypot(sx, sy), f = s > 1e-6 ? mu * N * grip(s, fall) / s : 0; out[0] = sx * f * LX; out[1] = sy * f; out[2] = s; };
    const LX = d.drift ? 1 : 1.16, o1 = this._a ??= [0, 0, 0], o2 = this._b ??= [0, 0, 0];
    const spin = (w, F, Fb, vl, vt, N, mu, kp, ap, fall, M, lockable) => {
      tyre(w, vl, vt, N, mu, kp, ap, fall, o1); tyre(w + 0.05, vl, vt, N, mu, kp, ap, fall, o2);
      const K = Math.max(0, (o2[0] - o1[0]) / 0.05), D = M + dt * K; let nw = w + dt * (F - o1[0]) / D;
      if (Fb > 0) { const dv = dt * Fb / D; nw = Math.abs(nw) <= dv ? 0 : nw - Math.sign(nw) * dv; if (!lockable && Math.abs(vl) > 3) { const lim = vl * (1 - kp * 1.15); if (vl > 0 ? nw < lim : nw > lim) nw = lim; } }
      return nw;
    };
    const brakeAmt = (sh) => brakeF * sh, absOn = o.abs;
    this.wf = spin(this.wf, drive * d.awdF, brakeAmt(d.bias) + (d.awdF === 1 ? engBrake : 0) + 30, vlf, vtf, NF, muF, kpF, apF, fallF, 30 + Me * d.awdF, !absOn);
    this.wr = spin(this.wr, drive * (1 - d.awdF), brakeAmt(1 - d.bias) + (d.awdF === 1 ? 0 : engBrake) + (hand ? m * 26 : 0) + 30, vlr, vtr, NR, muR, kpR, apR, fallR, 34 + Me * (1 - d.awdF), hand || !absOn);
    if (d.awdF && d.awdF < 1 && !hand && !brk) { const c = (this.wr - this.wf) * dt * 6 * d.awdF; this.wf += c; this.wr -= c * 0.5; }
    tyre(this.wf, vlf, vtf, NF, muF, kpF, apF, fallF, o1); tyre(this.wr, vlr, vtr, NR, muR, kpR, apR, fallR, o2);
    this.Fyr = o2[1]; const Fxf = o1[0] * cd - o1[1] * sd, Fyf = o1[0] * sd + o1[1] * cd, Fxr = o2[0], Fyr = o2[1];
    this.slipF = Math.hypot(this.wf - vlf, vtf); this.slipR = Math.hypot(this.wr - vlr, vtr); this.aF = o1[2]; this.aR = o2[2]; this.loadR = NR; this.loadF = NF;

    // ---- body ----
    const dragF = d.drag * v + (this.off ? m * (d.drift ? 0.2 : 0.4) * this.mud : 0) + (v < 0.5 ? m * 0.6 : 0) + (hurt ? m * hurt.drag : 0), roll = 0.012 * wt * Math.sign(this.vx) * smooth(0, 1, Math.abs(this.vx));
    let gx = Fxf + Fxr, gy = Fyf + Fyr;
    if (d.drift && A > 0 && sliding > 0.05 && v > 5) {
      // Line control: in a slide, more steering into the bend tightens the arc and less lets the car float wide.
      // guide is the sideways acceleration that would follow the road; the aid leans towards it but never invents grip.
      const ux = this.vx / v, uy = this.vy / v, al = gx * ux + gy * uy, pe = -gx * uy + gy * ux, into = clamp(this.s * sg, -0.2, 1), f = lerp(0.62, 1.14, smooth(-0.1, 1, into));
      let q = pe * f; if (this.guide !== null) { const g = clamp(this.guide * m, Math.min(pe * 0.1, pe * 1.32), Math.max(pe * 0.1, pe * 1.32)); q = lerp(q, g, 0.62 * A); }
      q = lerp(pe, q, sliding * A); gx = al * ux - q * uy; gy = al * uy + q * ux;
    }
    const Fx = gx - dragF * this.vx - roll - wt * this.slope, Fy = gy - dragF * this.vy + wt * this.bank;
    let Mz = d.a * Fyf - d.b * Fyr;
    if (A > 0) { // catch the last few degrees before a spin, and settle the car when it is nearly straight
      const over = ab - bMax * 1.02; if (over > 0) Mz -= Math.sign(beta) * this.I * A * moving * (over * 26 + Math.max(0, Math.sign(beta) * this.dbeta) * 3.2);
      Mz -= this.I * A * this.r * (d.drift ? 0.55 : 0.9) * (1 - sliding) * smooth(6, 20, v);
    }
    const axn = Fx / m, ayn = Fy / m; this.fx = Fx; this.fy = Fy; this.mz = Mz;
    this.vx += (axn + this.r * this.vy) * dt; this.vy += (ayn - this.r * this.vx) * dt; this.r += Mz / this.I * dt;
    if (v < 1.2 && !gas) { this.r *= 1 - 6 * dt; }
    this.r = clamp(this.r, -5.5, 5.5);
    this.psi += this.r * dt; const s = Math.sin(this.psi), c = Math.cos(this.psi);
    this.x += (s * this.vx + c * this.vy) * dt; this.z += (c * this.vx - s * this.vy) * dt; this.dist += v * dt;
    this.ax = damp(this.ax, axn, 12, dt); this.ay = damp(this.ay, ayn, 14, dt);
    this.angF += this.wf / this.def.tyre.rF * dt; this.angR += this.wr / this.def.tyre.rR * dt;

    // ---- automatic gearbox works from road speed so wheelspin does not cause hunting ----
    if (o.auto && this.shiftT <= 0 && !this.reverse) {
      const ref = Math.max(Math.abs(this.vx), d.drift ? hold * sliding * 1.02 : Math.min(Math.abs(wd), Math.abs(this.vx) * 1.12)), up = d.vg[this.gear] * (d.drift ? 0.86 : lerp(0.8, 0.965, gas));
      if (ref > up && this.gear < d.vg.length - 1) this.shift(1); else if (this.gear > 0 && ref < d.vg[this.gear - 1] * (d.drift ? 0.66 : 0.72)) this.shift(-1);
    }
    if (this.reverse) this.gear = 0;

    // ---- body movement for the eye: sprung roll and pitch ----
    const kS = lerp(95, 190, d.stiff), cS = lerp(9, 17, d.stiff), rT = clamp(this.ay * lerp(0.0105, 0.0055, d.stiff), -0.1, 0.1), pT = clamp(-this.ax * lerp(0.0062, 0.0035, d.stiff), -0.06, 0.06);
    this.rollV += ((rT - this.roll) * kS - this.rollV * cS) * dt; this.roll += this.rollV * dt;
    this.pitchV += ((pT - this.pitch) * kS - this.pitchV * cS) * dt; this.pitch += this.pitchV * dt;
  }
  // Steering that gives a wanted pull to the side: used by the computer drivers and the steering help.
  ask(ay, grip = 1, most = 1) { const x = clamp(ay / (this.d.muF * grip * G), -most, most); return Math.sign(x) * (1 - Math.sqrt(1 - Math.abs(x))) * 0.98; }
  shift(n) { const g = clamp(this.gear + n, 0, this.d.vg.length - 1); if (g === this.gear || (n < 0 && Math.abs(this.vx) > this.d.vg[g] * 1.02)) return false; this.gear = g; this.shiftT = this.d.shift * (n > 0 ? 1 : 0.6); this.shifted = n; return true; }

  // Impulse at a world point. n points away from the obstacle; other is a second car or null for a wall.
  impulse(px, pz, nx, nz, e, mu, other = null) {
    // A motorcycle that is touched by another one is shoved aside; it does not spin round like a car.
    const vel = (c) => { const arm = other && c.d.bike ? 0.12 : 1, rx = (px - c.x) * arm, rz = (pz - c.z) * arm; return [c.wx + c.r * rz, c.wz - c.r * rx, rx, rz]; }; // v + r x (y-up)
    const [ax, az, rx, rz] = vel(this); let bx = 0, bz = 0, qx = 0, qz = 0; if (other) [bx, bz, qx, qz] = vel(other);
    const rvx = ax - bx, rvz = az - bz, vn = rvx * nx + rvz * nz; if (vn >= 0) return 0;
    const cr = rz * nx - rx * nz, cq = qz * nx - qx * nz, im = 1 / this.d.kg + (other ? 1 / other.d.kg : 0), k = im + cr * cr / (this.I * 1.6) + (other ? cq * cq / (other.I * 1.6) : 0);
    const j = -(1 + e) * vn / k, tx = -nz, tz = nx, vt = rvx * tx + rvz * tz, jt = clamp(-vt / (im * 2.5), -mu * j, mu * j), ix = nx * j + tx * jt, iz = nz * j + tz * jt;
    const push = (c, sx, sz, ox, oz) => { c.setWorldVel(c.wx + sx / c.d.kg, c.wz + sz / c.d.kg); c.r += (oz * sx - ox * sz) / (c.I * 1.6); };
    push(this, ix, iz, rx, rz); if (other) push(other, -ix, -iz, qx, qz);
    const h = -vn; if (h > this.hit) { this.hit = h; this.hitX = px; this.hitZ = pz; } if (other && h > other.hit) { other.hit = h; other.hitX = px; other.hitZ = pz; }
    return h;
  }
  // Keeps the car between the barriers. q is where the car is on the track: {lat, tx, tz, k, wl, wr}.
  walls(q) {
    const nx = q.tz, nz = -q.tx, s = Math.sin(this.psi), c = Math.cos(this.psi), u = this.crush ?? FULL, hw = this.d.W / 2, f0 = this.d.WB / 2 + this.d.FO, f = f0 - u[0], b = this.d.L - f0 - u[1];
    if (q.lat + 3.4 < q.wl && q.lat - 3.4 > -q.wr) return;
    for (const [ex, ez] of [[hw - u[2], f], [u[3] - hw, f], [hw - u[2], -b], [u[3] - hw, -b]]) {
      const ox = c * ex + s * ez, oz = -s * ex + c * ez, al = ox * q.tx + oz * q.tz, lat = q.lat + ox * nx + oz * nz - 0.5 * q.k * al * al;
      const pen = lat > q.wl ? lat - q.wl : lat < -q.wr ? lat + q.wr : 0;
      if (pen) { this.touch = 1; const sg = Math.sign(pen); this.x -= nx * pen; this.z -= nz * pen; q.lat -= pen; this.impulse(this.x + ox, this.z + oz, -nx * sg, -nz * sg, 0.12, 0.12); }
    }
  }
}

export const Bike = bikeClass(Car);
// Whatever a definition stands for: a car, or a motorcycle.
export const make = (def, setup, drift, opt) => new (def.bike ? Bike : Car)(def, setup, drift, opt);

// Boxes seen from above: centre, forward and left directions, half length and half width.
export const block = (x, z, psi, hl, hw) => { const s = Math.sin(psi), k = Math.cos(psi); return { cx: x, cz: z, f: [s, k], l: [k, -s], hl, hw }; };
export const boxOf = (c) => { const s = Math.sin(c.psi), k = Math.cos(c.psi), u = c.crush ?? FULL, off = c.d.WB / 2 + c.d.FO - c.d.L / 2 + (u[1] - u[0]) / 2, sd = (u[3] - u[2]) / 2; return { cx: c.x + s * off + k * sd, cz: c.z + k * off - s * sd, f: [s, k], l: [k, -s], hl: c.d.L / 2 - 0.06 - (u[0] + u[1]) / 2, hw: c.d.W / 2 - (u[2] + u[3]) / 2 }; };
// Where two boxes overlap (separating axis test): { n: direction from b to a, d: depth, px, pz: contact point }, or null.
export function overlap(a, b) {
  const rx = b.cx - a.cx, rz = b.cz - a.cz; let best = 1e9, n = null;
  for (const ax of [a.f, a.l, b.f, b.l]) {
    const p = rx * ax[0] + rz * ax[1], R = (q) => q.hl * Math.abs(q.f[0] * ax[0] + q.f[1] * ax[1]) + q.hw * Math.abs(q.l[0] * ax[0] + q.l[1] * ax[1]), o = R(a) + R(b) - Math.abs(p);
    if (o <= 0) return null; if (o < best) { best = o; const g = p < 0 ? 1 : -1; n = [ax[0] * g, ax[1] * g]; }
  }
  // contact point: average of the corners of each box that lie inside the other
  let px = 0, pz = 0, k = 0;
  const inside = (q, x, z) => { const ux = x - q.cx, uz = z - q.cz; return Math.abs(ux * q.f[0] + uz * q.f[1]) <= q.hl + 0.05 && Math.abs(ux * q.l[0] + uz * q.l[1]) <= q.hw + 0.05; };
  for (const [p, q] of [[a, b], [b, a]]) for (const i of [1, -1]) for (const j of [1, -1]) { const x = p.cx + p.f[0] * p.hl * i + p.l[0] * p.hw * j, z = p.cz + p.f[1] * p.hl * i + p.l[1] * p.hw * j; if (inside(q, x, z)) { px += x; pz += z; k++; } }
  if (k) { px /= k; pz /= k; } else { px = (a.cx + b.cx) / 2; pz = (a.cz + b.cz) / 2; } return { n, d: best, px, pz };
}
// Pushes two overlapping cars apart.
export function collide(A, B) {
  const dx = B.x - A.x, dz = B.z - A.z, R = (A.d.L + B.d.L) / 2 + 1; if (dx * dx + dz * dz > Math.max(30, R * R)) return 0; const o = overlap(boxOf(A), boxOf(B)); if (!o) return 0;
  const { n, d } = o, mt = A.d.kg + B.d.kg, sa = d * B.d.kg / mt, sb = d * A.d.kg / mt; A.x += n[0] * sa; A.z += n[1] * sa; B.x -= n[0] * sb; B.z -= n[1] * sb;
  return A.impulse(o.px, o.pz, n[0], n[1], 0.1, 0.12, B);
}
// Pushes a car out of something that never moves.
export function hitBlock(A, b) {
  const dx = b.cx - A.x, dz = b.cz - A.z, r = b.hl + b.hw + 3.4; if (dx * dx + dz * dz > r * r) return 0; const o = overlap(boxOf(A), b); if (!o) return 0;
  A.x += o.n[0] * o.d; A.z += o.n[1] * o.d; A.touch = 1; return A.impulse(o.px, o.pz, o.n[0], o.n[1], 0.1, 0.12);
}
