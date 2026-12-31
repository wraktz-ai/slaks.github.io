// Drag racing: how a car leaves the line, when to change gear, the drivers in the other lane, and what a run is worth.
import { clamp, lerp, smooth } from './util.js';
import { make, DT, derive } from './physics.js';

export const GRIP = 1.3; // glue on the start line makes the strip stickier than any road
export const DIST = [[201.17, '1/8 mile'], [402.34, '1/4 mile'], [804.67, '1/2 mile']];
export const MARKS = [18.29, 100.58, 201.17, 304.8, 402.34, 804.67]; // 60 ft, 330 ft, 1/8, 1000 ft, 1/4, 1/2 mile
export const HEAT = { cold: 30, lo: 84, hi: 106, max: 136 }; // tyre temperature in °C; best grip between lo and hi
const flag = () => ({ rl: 0, clutch: 0, spin: 0, bog: 0, pw: 1 });

// Engine speed for the best start, as a share of the redline. Big power on two wheels wants a gentle hand, small engines need every rev.
export function launchPoint(d) {
  const k = d.red * Math.PI / 30 / d.vg[0], push = d.nm * 1.06 * k * 0.88 / d.kg / 9.81, hold = d.bike ? d.hook / 9.81 : d.muR * GRIP * (d.awdF ? 0.98 : 0.66), x = push / hold;
  return clamp(0.8 - 0.3 * smooth(0.75, 2.4, x) + (d.turbo > 0.2 ? 0.03 : 0), 0.46, 0.8);
}
// Where the next gear starts to pull harder than this one.
export function shiftPoints(d) {
  return d.vg.slice(0, -1).map((v, g) => { const w = d.vg[g + 1]; for (let x = 0.6; x < 0.955; x += 0.005) if (d.torque(x) / v <= d.torque(x * v / w) / w) return x; return 0.955; });
}
export const HALF = { launch: [0.035, 0.09], shift: [0.022, 0.06] }; // half widths of the perfect and the good window

// Puts what the driver did into the car. rl: revs at the start, best: where they should have been.
export function launch(car, rl, best) {
  const S = car.strip, e = rl - best, over = clamp((e - HALF.launch[0]) / 0.22, 0, 1), under = clamp((-e - HALF.launch[0]) / 0.3, 0, 1);
  S.rl = rl * car.d.red; S.clutch = 1; S.spin = over > 0 ? 1.5 + over * 12 : 0; S.bog = under > 0 ? 0.18 + under * 0.52 : over > 0 ? 0.1 + over * 0.24 : 0; car.gear = 0; car.boost = Math.max(car.boost, smooth(0.3, 0.7, rl));
  return Math.abs(e) <= HALF.launch[0] ? 'perfect' : Math.abs(e) <= HALF.launch[1] ? 'good' : e > 0 ? 'spin' : 'bog';
}
// The trouble a bad start causes fades over the first two seconds.
export function settle(car, dt, warm = 1) {
  const S = car.strip; S.spin = Math.max(0, S.spin - dt * (2.2 + S.spin * 0.7)); S.bog = Math.max(0, S.bog - dt * 0.42); car.surf = GRIP * tyreGrip(warm) * (S.spin > 1 ? 0.9 : 1);
}
// Warm rubber sticks best; cold slides and cooked goes greasy.
export const tyreGrip = (w) => lerp(0.84, 1, smooth(0, 0.85, w)) * (1 - 0.1 * smooth(1.12, 1.4, w));
export function shiftUp(car, best) {
  const g = car.gear; if (g >= car.d.vg.length - 1 || car.shiftT > 0) return null; const x = car.rpm / car.d.red, e = x - best[g], a = Math.abs(e), how = a <= HALF.shift[0] || (e > 0 && x < 0.975) ? 'perfect' : a <= HALF.shift[1] ? 'good' : e > 0 ? 'late' : 'early';
  car.shift(1); car.shiftT = car.d.shift * { perfect: 0.55, good: 0.8, late: 1.15, early: 1 }[how]; return how;
}

// The driver in the other lane, also used to work out what a car can do.
// rt: reaction, lq: how far off the ideal revs, miss: how far off each change, nos: where the bottle opens
export class Pilot {
  constructor(car, { rt = 0, lq = 0, miss = () => 0 } = {}) { this.car = car; this.rt = rt; this.lq = lq; this.miss = miss; this.best = shiftPoints(car.d); this.lp = launchPoint(car.d); this.go = false; this.m = miss(0); }
  leave() { const c = this.car; this.go = true; return launch(c, clamp(this.lp + this.lq, 0.3, 0.99), this.lp); }
  think(dt) {
    const c = this.car, u = c.in; u.gas = 1; u.brake = 0; u.nos = c.d.nitro && c.gear >= 1 && c.nos > 0 ? 1 : 0; settle(c, dt, this.warm ?? 1);
    if (c.shiftT <= 0 && c.gear < c.d.vg.length - 1 && c.rpm / c.d.red >= Math.min(0.975, this.best[c.gear] + this.m)) { shiftUp(c, this.best); this.m = this.miss(c.gear); }
  }
}
// Drives a car down the strip on paper. Returns the time and speed at each mark.
export function run(def, setup, dist = 402.34, opt = {}) {
  const c = make(def, setup, false, { auto: false, tcs: true, assist: 0 }); c.strip = flag(); c.strip.pw = opt.pw ?? 1; const p = new Pilot(c, opt); p.warm = opt.warm ?? 1; p.leave(); let t = 0; const out = { at: {}, v: 0, et: 0 }, dt = opt.dt ?? DT;
  while (c.z < dist && t < 40) { p.think(dt); const z = c.z; c.step(dt); t += dt; for (const m of MARKS) if (z < m && c.z >= m && m <= dist + 1) out.at[m] = t - (c.z - m) / Math.max(1, c.vx); }
  out.et = t - (c.z - dist) / Math.max(1, c.vx); out.v = c.vx; return out;
}
export const fresh = flag; void derive;
