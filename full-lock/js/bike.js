// How a motorcycle rides. Same clock and same calls as a car, so sessions, rivals and the ground can use either.
//
// Steering asks for a pull to the side; the bike has to tip over before it gets it. Hard gas lifts the front wheel, hard braking the rear one.
// lean: + to the left. up: + nose in the air (wheelie), - tail in the air (stoppie). flip: turning over in a jump. down: seconds left on the ground after a fall.
import { clamp, curve, damp, lerp, rad, smooth, wrapPi } from './util.js';

const G = 9.81, WIDE = 1.1; // a wide tyre has to lean a little further than a thin one
export const BIKE_ENGINES = {
  V150: { name: '150 Single', cyl: 1, hp: 8, nm: 11, red: 5800, turbo: 0, kg: 20, moto: 1, voice: 'vespa' }, YZ2T: { name: '250 Two-stroke', cyl: 1, two: 1, hp: 48, nm: 48, red: 9200, turbo: 0, kg: 24, moto: 1, voice: 'two' }, CB5: { name: '471 Parallel Twin', cyl: 2, flat: 1, hp: 47, nm: 43, red: 9000, turbo: 0, kg: 53, moto: 1, voice: 'twin' },
  R3: { name: '321 Parallel Twin', cyl: 2, flat: 1, hp: 42, nm: 30, red: 12500, turbo: 0, kg: 49, moto: 1, voice: 'twin' }, NC30: { name: '399 V4', cyl: 4, vee: 1, hp: 59, nm: 39, red: 14500, turbo: 0, kg: 62, moto: 1, voice: 'vee4' }, XL883: { name: '880 V-twin', cyl: 2, vee: 1, hp: 50, nm: 73, red: 6000, turbo: 0, kg: 90, moto: 1, voice: 'harley' },
  CP3: { name: '847 Triple', cyl: 3, hp: 115, nm: 88, red: 11200, turbo: 0, kg: 60, moto: 1, voice: 'triple' }, Z1K: { name: '1043 Inline Four', cyl: 4, hp: 140, nm: 111, red: 11500, turbo: 0, kg: 75, moto: 1, voice: 'moto4' }, GSXR: { name: '750 Inline Four', cyl: 4, hp: 148, nm: 86, red: 15000, turbo: 0, kg: 60, moto: 1, voice: 'moto4' },
  L937: { name: '937 L-twin', cyl: 2, vee: 1, hp: 110, nm: 93, red: 10500, turbo: 0, kg: 64, moto: 1, voice: 'ltwin' }, R1: { name: '998 Crossplane Four', cyl: 4, vee: 1, hp: 197, nm: 112, red: 14500, turbo: 0, kg: 65, moto: 1, voice: 'cross4' }, L1262: { name: '1262 L-twin', cyl: 2, vee: 1, hp: 156, nm: 129, red: 10000, turbo: 0, kg: 70, moto: 1, voice: 'ltwin' },
  DV4: { name: '1103 V4', cyl: 4, vee: 1, hp: 214, nm: 124, red: 14500, turbo: 0, kg: 65, moto: 1, voice: 'vee4' }, L750: { name: '748 L-twin', cyl: 2, vee: 1, hp: 84, nm: 75, red: 9200, turbo: 0, kg: 68, moto: 1, voice: 'ltwin' }, H2: { name: '998 Supercharged Four', cyl: 4, blower: 1, hp: 310, nm: 165, red: 14000, turbo: 0, kg: 78, moto: 1, voice: 'moto4' },
};
// What can be bought for a motorcycle. Same keys as the car parts where they do the same job.
export const BIKE_PARTS = {
  engine: { name: 'Engine', jp: 'エンジン', fx: 'Power', cost: 0.12, base: 500, lv: ['Stock', 'Cams + Head', 'Big Bore', 'Race Engine', 'Superbike Engine'] }, ecu: { name: 'Exhaust + ECU', jp: '排気', fx: 'Power, louder', cost: 0.05, base: 250, lv: ['Stock', 'Slip-on', 'Full System', 'Race Map'] },
  gearbox: { name: 'Gearbox', jp: '変速機', fx: 'Shift speed', cost: 0.05, base: 300, lv: ['Stock', 'Quickshifter', 'Race Shift', 'Seamless Box'] }, weight: { name: 'Weight Cut', jp: '軽量化', fx: 'Lighter, tips in faster', cost: 0.08, base: 350, lv: ['Stock', 'Light Battery', 'Carbon Bodywork', 'Magnesium Wheels'] },
  tyres: { name: 'Tyres', jp: 'タイヤ', fx: 'Grip, more lean', cost: 0.05, base: 250, lv: ['Street', 'Sport', 'Supersport', 'Slick', 'Race Slick'] }, susp: { name: 'Suspension', jp: '足回り', fx: 'Steadier, quicker to turn', cost: 0.06, base: 350, lv: ['Stock', 'Fork Kit', 'Race Shock', 'Factory Set-up'] },
  brakes: { name: 'Brakes', jp: 'ブレーキ', fx: 'Stopping power', cost: 0.04, base: 200, lv: ['Stock', 'Pads', 'Big Discs', 'Carbon'] }, nitro: { name: 'Nitro', jp: 'ニトロ', fx: 'Boost button', cost: 0.08, base: 600, lv: ['None', '15 Shot', '30 Shot', '60 Shot'] },
};
const HP = [1, 1.1, 1.22, 1.36, 1.52], EC = [1, 1.04, 1.08, 1.13], KG = [1, 0.965, 0.92, 0.87], STEER = rad(33);

// A motorcycle and its setup as numbers. Same names as for a car, so ratings, bars and rivals work on both.
export function deriveBike(def, setup, tune, ENGINES) {
  const p = setup.parts ?? {}, t = tune, lv = (k) => p[k] ?? 0, sp = def.spec, R = def.ride, eng = ENGINES[sp.engine], mul = HP[lv('engine')] * EC[lv('ecu')], hp = sp.hp * mul, nm = sp.nm * mul, kg = sp.kg * KG[lv('weight')] + 75, WB = def.WB;
  const more = [0, 0.05, 0.1, 0.16, 0.23][lv('tyres')], mu = Math.tan(rad(R.lean) / WIDE) + more + lv('susp') * 0.015, rubber = Math.max(1.02, mu * 0.94) + more * 0.4, top = sp.top / 3.6 * Math.cbrt(hp / sp.hp), red = eng.red + lv('engine') * 200, n = sp.gears ?? 6, w = red * Math.PI / 30;
  const v1 = top * { sport: 0.4, naked: 0.36, cruiser: 0.36, scooter: 0.36, cross: 0.34 }[R.kind], vg = []; for (let i = 0; i < n; i++) vg.push(v1 * Math.pow(top * 1.05 / v1, Math.pow(i / (n - 1), 0.86)) * (1 + t.gear * 0.14));
  const Tp = Math.min(nm * 1.02, hp * 745.7 / (0.9 * w)), torque = curve([[0, nm * 0.5], [0.18, nm * 0.72], [0.66, nm], [0.9, Math.min(Tp, nm)], [1, Math.min(Tp, nm) * 0.9], [1.05, 0]]), b = WB * (0.5 + t.bal * 0.03), a = WB - b, h = R.cg;
  return { bike: true, hp, nm, kg, bal: b / WB, drive: 'RWD', engine: sp.engine, eng, turbo: 0, red, idle: eng.cyl < 3 ? 1100 : 1300, vg, torque, top, a, b, WB, h, L: def.L, W: 0.72, FO: def.FO, mu, muF: mu, muR: mu, rubber, lock: STEER, drag: hp * 745.7 * 0.86 / Math.pow(top, 3), downF: 0.1, downR: 0.1,
    shift: [0.22, 0.13, 0.08, 0.04][lv('gearbox')], brake: 0.74 + def.tier * 0.022 + lv('brakes') * 0.05, bias: 0.7, diff: 0, susp: lv('susp'), nitro: [0, 1, 1.5, 2.2][lv('nitro')], nosHp: [0, 15, 30, 60][lv('nitro')], steer: t.steer, drift: false, awdF: 0, stiff: lv('susp') / 3, spin: 1.1,
    lean: Math.atan(mu) * WIDE, quick: R.quick * (1 + lv('susp') * 0.05) * (1 + (1 - KG[lv('weight')]) * 1.2) * lerp(0.9, 1.1, t.steer), hook: G * b / h * 0.98, stop: Math.min(G * a / h * 0.96, rubber * G), even: Math.atan2(b, h), arm: Math.hypot(b, h), dirt: R.kind === 'cross' ? 1 : R.kind === 'naked' ? 0.25 : 0 };
}

export const bikeClass = (Car) => class Bike extends Car {
  retune(def, setup, drift) { super.retune(def, setup, false); this.I = this.d.kg * 0.34 * this.d.WB * this.d.WB * 0.5 + 20; }
  reset(x, z, psi, v = 0) { Object.assign(this, { lean: 0, leanV: 0, up: 0, upV: 0, flip: 0, flipV: 0, down: 0, side: 1, fly: false, flown: 0, wob: 0, dive: 0.012, rise: 0.012, held: 0, tale: null, spill: 0, safe: 1 }); super.reset(x, z, psi, v); this.safe = 1; }
  // A knock hard enough throws the rider off. Whoever hits us sets this too.
  get hit() { return this.hit_ ?? 0; } set hit(h) { this.hit_ = h; if (h > 1.2) this.wob = Math.max(this.wob ?? 0, Math.min(1, h / 5)); if (h > 5.5 + (this.opt?.assist ?? 1) * 1.6) this.fall('hit', h); }
  // Steering for a given pull to the side: used by the computer riders and the steering help.
  ask(ay, grip = 1, most = 1) { return clamp(ay / Math.max(0.5, this.pull(this.speed, grip)), -most, most); }
  // Largest pull to the side at speed v: what the tyres hold, or how tight the bars turn at walking pace.
  pull(v, grip = 1) { return Math.min(this.d.mu * grip * G, v * v * Math.tan(STEER) / this.d.WB); }
  fall(why, h = 0) { if (this.down > 0 || this.safe > 0) return; this.down = 2.7; this.why = why; this.side = Math.sign(this.lean) || (Math.random() < 0.5 ? 1 : -1); this.spill = h; this.flipV = 0; this.r += (Math.random() - 0.5) * 3; this.tale = { t: 'fall', why }; this.thrown = Math.min(9, this.speed * 0.35 + h * 0.4); }

  step(dt = 1 / 120) {
    const d = this.d, u = this.in, m = d.kg, A = this.opt.assist; this.px = this.x; this.pz = this.z; this.ppsi = this.psi; const v = this.speed; if (this.safe > 0) this.safe -= dt; if (this.down > 0) { this.slide(dt, v); return; }
    let gas = clamp(u.gas, 0, 1), brk = clamp(u.brake, 0, 1), back = 0; const trick = u.hand > 0.3, fly = this.fly;
    // feet push it backwards at a walking pace
    if (this.reverse) { if (gas > 0.1 || brk < 0.1) this.reverse = false; else { back = brk; brk = 0; } } else if (brk > 0.2 && gas < 0.1 && Math.abs(this.vx) < 0.3 && !fly) { this.rev += dt; if (this.rev > 0.3) this.reverse = true; } else this.rev = 0;
    // ---- tipping over ----
    const S = this.strip; let hang = 0; // S: a standing start on the drag strip, see drag.js
    if (S && S.clutch > 0) { hang = S.rl * S.clutch; S.clutch = Math.max(0, S.clutch - dt / 1.05); }
    this.s = clamp(u.steer, -1, 1); const surf = this.off ? lerp(this.surf, Math.max(this.surf, 0.85), d.dirt * 0.85) : this.surf, grip = d.mu * surf, hug = d.rubber * surf, most = this.pull(v, surf), pushed = clamp(Math.abs(this.ax) / Math.max(1, hug * G * 1.1), 0, 0.98), room = Math.sqrt(1 - pushed * pushed * 0.8), lifted = clamp(Math.abs(this.up) / 0.25, 0, 1);
    const want = fly ? 0 : this.s * most * room * lerp(1, 0.3, lifted), tip = fly ? this.s * 0.55 + this.lean * 0 : Math.atan(want / G) * WIDE * smooth(1.2, 4.5, v), w0 = 7.4 * d.quick * lerp(1, 0.72, smooth(18, 75, v)) * (fly ? 0.45 : 1), wb = this.wob > 0.01 ? Math.sin(this.dist * 0.9 + (this.wt = (this.wt ?? 0) + dt * 34)) * this.wob * 0.09 : 0; this.wob *= 1 - 2.6 * dt;
    this.leanV += ((tip + wb - this.lean) * w0 * w0 - this.leanV * 1.9 * w0) * dt; this.lean = clamp(this.lean + this.leanV * dt, -1.35, 1.35);
    // ---- engine and gearbox ----
    if (this.shiftT > 0) this.shiftT -= dt; const vg = d.vg[this.gear], x = Math.abs(this.wr) / vg, free = this.shiftT > 0, target = free ? d.idle + (d.red - d.idle) * gas * 0.8 : clamp(Math.max(x * d.red, hang, d.idle + gas * (d.red * 0.36) * (1 - smooth(0, 9, Math.abs(this.wr)))), d.idle, d.red * 1.03);
    this.rpm = damp(this.rpm, target, free ? 11 : 40, dt); const xr = this.rpm / d.red; this.limiter = xr > 0.985 && !free; if (this.limiter) this.cut = 0.03; else if (this.cut > 0) this.cut -= dt; this.boost = 0; this.lastGas = gas;
    let T = d.torque(Math.max(xr, 0.12)) * gas; this.nosOn = false; if (u.nos > 0.3 && d.nitro && this.nos > 0 && gas > 0.3 && !fly) { this.nosOn = true; this.nos = Math.max(0, this.nos - dt / (2.6 + d.nitro)); T += d.nosHp * 745.7 / Math.max(this.rpm * Math.PI / 30, 350); } if (S) T *= S.pw * (1 - S.bog); if (this.cut > 0 || this.shiftT > 0) T = 0;
    const k = (d.red * Math.PI / 30) / vg, eb = gas < 0.05 && !free ? d.nm * 0.07 * xr * k : 0; let F = T * k * 0.9;
    // ---- what the rear tyre can take while the bike is leaned over ----
    const ayN = Math.abs(this.ay) / Math.max(1, grip * G), left = Math.sqrt(Math.max(0.06, 1 - Math.min(1, ayN) ** 2)), cu = Math.cos(this.up), su = Math.sin(this.up), xg = d.b * cu - d.h * su, yg = d.h * cu + d.b * su; // where the weight is, seen from the rear wheel
    const hold = m * hug * G * left * clamp(d.a / d.WB + Math.max(0, this.ax) * d.h / (G * d.WB), 0.4, 1) * (this.up > 0.03 ? 1.15 : 1), raw = F; let spin = 0; if (F > hold) { spin = (F - hold) / m; F = this.opt.tcs ? hold : hold * 0.86; } if (this.opt.tcs) spin *= 0.12;
    // the front wheel comes up when the push is stronger than the weight; the rider's aid keeps it on the road unless the button is held
    const level = m * G * Math.max(0.05, xg) / yg, pop = trick && gas > 0.12 && v > 1.2 && !fly, nose = trick && brk > 0.25 && gas < 0.3 && (v > 4 || this.up < -0.08) && !fly; if (!pop && this.up < 0.02 && A > 0) F = Math.min(F, lerp(F, level * 0.99, Math.min(1, A * 1.6)));
    // on the strip the rider keeps the front wheel just off the ground; too many revs and it climbs
    if (S) { F = Math.min(F, level * (0.99 - 0.04 * Math.min(3, S.spin))); this.up = damp(this.up, v > 0.5 ? clamp((S.spin - 0.3) * 0.055, 0, 0.42) + (gas > 0.5 && raw > level ? 0.03 : 0) : 0, 7, dt); this.upV = 0; }
    // ---- wheelie and stoppie ----
    if (fly) { const roll = trick ? (gas - brk) * 7.2 : (gas - brk) * 0.8; this.flipV = damp(this.flipV, trick ? roll : roll - wrapPi(this.flip) * 3.2, trick ? 7 : 5, dt); this.flip += this.flipV * dt; this.up = damp(this.up, 0, 3, dt); this.upV = 0; this.flown += dt; }
    else {
      if (this.flown > 0) { const e = wrapPi(this.flip), n = Math.round((this.flip - e) / (Math.PI * 2)); if (this.flown > 0.35 && (Math.abs(e) > rad(58) || Math.abs(this.lean) > 0.95)) { this.fall(e > 0 ? 'back' : 'front', 3); } else if (n) this.tale = { t: 'flip', n: Math.abs(n), back: n > 0 }; if (this.flown > 0.3) this.up = clamp(e, -0.3, 0.9); this.flip = this.flipV = this.flown = 0; if (this.down > 0) return; }
      const I = d.arm * d.arm + 0.16; let acc = 0; if (S) acc = 0; else if (pop || this.up > 0.001) { const free0 = (F / m * yg - G * xg) / I + (pop ? 9 * gas * (1 - smooth(0.05, 0.5, this.up)) : 0), aim = pop ? lerp(rad(14), d.even - rad(2.5) + Math.sin(this.dist * 0.05) * rad(2.5), Math.sqrt(gas)) : 0, held = (aim - this.up) * (pop ? 20 : 34) - this.upV * (pop ? 8 : 11); acc = lerp(free0 - this.upV * 1.6, held, clamp(A * (brk > 0.2 ? 0.8 : 1), 0, 1)) - brk * 9; }
      else if (nose || this.up < -0.001) { const goal = nose ? -rad(30) * Math.min(1, brk * 1.15) * smooth(1.5, 6, v) : 0, free1 = (-brk * d.stop * 1.12 * d.h + G * d.a) / I * -1 * -1; acc = lerp(-(brk * d.stop * 1.15 * d.h - G * d.a) / I * (nose ? 1.5 : 1), (goal - this.up) * 26 - this.upV * 9, clamp(A, 0.35, 1)) + free1 * 0; }
      const was = this.up; this.upV += acc * dt; this.up += this.upV * dt; if (S) this.upV = 0; else if (was > 0 && this.up <= 0 || was < 0 && this.up >= 0 || (!pop && !nose && Math.abs(this.up) < 0.004)) { if (Math.abs(this.upV) > 1.1) this.thud = Math.abs(this.upV); this.up = this.upV = 0; }
      if (this.up > rad(82)) { this.fall('loop', 2); return; } if (this.up < -rad(62)) { this.fall('over', 4); return; }
      if (this.up > 0.06 && !S) { const calm = G * Math.max(-0.1, xg) / yg + 1.2; F = Math.min(F, m * calm); }
    }
    this.held = this.up > rad(9) ? this.held + dt : this.up < -rad(7) ? this.held - dt : 0;
    // ---- brakes ----
    const bite = Math.min(d.stop, hug * G * 0.98) * d.brake * lerp(1, 0.62, ayN * ayN), B = fly ? 0 : m * bite * brk * (nose ? 0.92 : 1), roll = fly ? 0 : 0.014 * m * G * Math.sign(this.vx) * smooth(0, 1, Math.abs(this.vx)), mud = this.off && !fly ? m * lerp(0.42, 0.12, d.dirt) * this.mud : 0; if (fly) F = 0;
    const res = d.drag * v + mud + (v < 0.4 && !gas ? m * 0.8 : 0), old = this.vx; let ax = (F - res * this.vx - roll - (fly ? 0 : eb * smooth(0.5, 3, v)) - m * G * this.slope * (fly ? 0 : 1)) / m; this.vx += ax * dt; if (B > 0) { const q = B / m * dt; this.vx = Math.abs(this.vx) <= q ? 0 : this.vx - Math.sign(this.vx) * q; }
    if (this.reverse) this.vx = damp(this.vx, -1.7 * back, 5, dt); else if (this.vx < 0 && !fly) this.vx = Math.min(0, this.vx + 5 * dt);
    // ---- the line it takes ----
    const slow = 1 - smooth(3, 7.5, v), bar = this.s * STEER * lerp(1, 0.5, smooth(0, 7, v)), pull = G * Math.tan(clamp(this.lean / WIDE, -1.2, 1.2)), turn = fly ? this.r * 0.4 : lerp(pull / Math.max(v, 2), this.vx * Math.tan(bar) / d.WB, slow);
    // too much gas in a bend, or loose ground: the back steps out
    const step = this.opt.tcs && !d.dirt ? 0 : clamp(spin * 0.028 + (this.off ? d.dirt * gas * 0.16 : 0), 0, 0.5) * Math.sign(this.lean) * smooth(4, 10, v) * smooth(0.12, 0.4, Math.abs(this.lean)), b0 = this.beta; this.beta = damp(this.beta, step, 4, dt); if (Math.abs(this.beta) > 0.44 && A < 0.4) { this.fall('slide', 2); return; }
    const aim = -Math.tan(this.beta) * this.vx, lim = grip * G * (fly ? 0 : 1.1) * dt; this.vy += clamp(aim - this.vy, -lim, lim); this.r = damp(this.r, turn + (this.beta - b0) / dt, fly ? 1 : 16, dt); this.r = clamp(this.r, -4, 4);
    this.psi += this.r * dt; const s = Math.sin(this.psi), c = Math.cos(this.psi); this.x += (s * this.vx + c * this.vy) * dt; this.z += (c * this.vx - s * this.vy) * dt; this.dist += v * dt; ax = (this.vx - old) / dt; this.ax = damp(this.ax, ax, 12, dt); this.ay = damp(this.ay, this.r * this.vx, 14, dt);
    // ---- wheels, bars and springs, for the eye, the ear and the smoke ----
    const burn = brk > 0.5 && gas > 0.6 && v < 1.5 ? 9 : 0; this.wr = damp(this.wr, fly ? this.vx + gas * 9 : brk > 0.9 && !this.opt.abs && v > 2 ? this.vx * 0.3 : this.vx + spin * 0.9 + burn, 14, dt); this.wf = this.up > 0.02 || fly ? this.wf * (1 - 0.35 * dt) : this.vx; this.slipR = Math.abs(this.wr - this.vx) + Math.abs(this.vy) * 0.8; this.slipF = Math.abs(this.ay) > grip * G * 0.93 ? 0.8 : 0; this.sliding = smooth(0.1, 0.35, Math.abs(this.beta)); this.aR = this.slipR * 0.3; this.aF = ayN;
    this.angF += this.wf / this.def.tyre.rF * dt; this.angR += this.wr / this.def.tyre.rR * dt; const lowBar = this.s * STEER * (1 - smooth(1, 7, v)), dt0 = lerp(Math.atan(d.WB * this.r / Math.max(v, 4)) * 1.1 - this.leanV * 0.035, lowBar, slow); this.delta = damp(this.delta, fly ? -this.lean * 0.3 : dt0 + (this.wob > 0.02 ? wb * 2 : 0), 14, dt);
    const nf = clamp((d.b / d.WB - this.ax * d.h / (G * d.WB)) / (d.b / d.WB), 0, 2.2), nr = clamp((d.a / d.WB + this.ax * d.h / (G * d.WB)) / (d.a / d.WB), 0, 2.2), squat = 1 / Math.max(0.5, Math.cos(this.lean)); this.dive = fly ? -0.035 : this.up > 0.03 ? -0.03 : (nf - 1) * 0.034 + 0.012 * squat; this.rise = fly ? -0.03 : this.up < -0.03 ? -0.03 : (nr - 1) * 0.022 + 0.012 * squat; this.loadR = m * G * nr * 0.5; this.loadF = m * G * nf * 0.5;
    // ---- gears ----
    if (this.opt.auto && this.shiftT <= 0 && !this.reverse && !fly) { const ref = Math.abs(this.vx) + Math.min(2, spin * 0.3); if (ref > d.vg[this.gear] * lerp(0.62, 0.975, gas) && this.gear < d.vg.length - 1) this.shift(1); else if (this.gear > 0 && ref < d.vg[this.gear - 1] * lerp(0.5, 0.74, gas)) this.shift(-1); } if (this.reverse) this.gear = 0; this.raw = raw;
  }
  // On its side: the machine scrapes to a stop, then the rider picks it up again.
  slide(dt, v) {
    this.down -= dt; const drop = Math.min(v, (this.fly ? 0 : (this.off ? 8.5 : 6.2)) * dt), k = v > 0.01 ? (v - drop) / v : 0; this.vx *= k; this.vy *= k; const cs = Math.cos(this.r * dt), sn = Math.sin(this.r * dt), x = this.vx, y = this.vy; this.vx = x * cs + y * sn; this.vy = y * cs - x * sn; this.r *= 1 - 1.4 * dt; this.psi += this.r * dt;
    const s = Math.sin(this.psi), c = Math.cos(this.psi); this.x += (s * this.vx + c * this.vy) * dt; this.z += (c * this.vx - s * this.vy) * dt; this.lean = damp(this.lean, this.side * 1.36, 8, dt); this.leanV = 0; this.up = damp(this.up, 0, 7, dt); this.flip = damp(wrapPi(this.flip), 0, 6, dt); this.delta = damp(this.delta, this.side * 0.4, 3, dt); this.wr *= 1 - 0.8 * dt; this.wf *= 1 - 0.8 * dt; this.angF += this.wf / this.def.tyre.rF * dt; this.angR += this.wr / this.def.tyre.rR * dt;
    this.rpm = damp(this.rpm, this.d.idle * 0.7, 3, dt); this.ax = this.ay = 0; this.beta = 0; this.slipR = this.slipF = 0; this.dive = this.rise = -0.02; this.nosOn = false; this.limiter = false; this.s = 0; if (this.down <= 0) this.stand();
  }
  // Back on its wheels, ready to go, with a moment in which nothing can knock it over.
  stand() { const psi = this.speed > 1 ? Math.atan2(this.wx, this.wz) : this.psi; Object.assign(this, { down: 0, lean: 0, leanV: 0, up: 0, upV: 0, flip: 0, flipV: 0, vx: 0, vy: 0, r: 0, wf: 0, wr: 0, gear: 0, psi, delta: 0, wob: 0, safe: 1.6, tale: { t: 'up' }, reverse: false }); }
};
