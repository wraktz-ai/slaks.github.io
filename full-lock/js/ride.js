// A car that somebody else is driving. We only hear where it is and how it moves; everything the picture and the sound
// need on top of that (wheels, lean, gears, lights, smoke) is filled in here.
import { clamp, damp } from './util.js';

// Flags that travel with every position. The gear sits above them.
export const FLAG = { brake: 1, gas: 2, horn: 4, flash: 8, back: 16, nos: 32 }, GEAR = 6;

// A motorcycle also says how far it leans, how high a wheel is and whether it lies on the ground, all in one whole number. A car says 0.
const q10 = (a) => clamp(Math.round((a || 0) * 180) + 512, 0, 1023);
export const poseOf = (c) => (c.d.bike ? 1 + q10(c.lean) + q10(c.up) * 1024 + (c.down > 0.5 ? 1 : c.down > 0 ? 2 : 0) * 1048576 : 0);
export const readPose = (n) => { const k = clamp(Math.round(n), 0, 4194304) - 1; return k > 0 ? { ln: ((k & 1023) - 512) / 180, up: ((k >> 10 & 1023) - 512) / 180, dn: k >> 20 } : null; };
// Puts a motorcycle at the angles its rider reported. Without a report the lean follows from the bend.
export function tip(c, m, ax, dt) {
  const dn = m.dn ?? 0; c.lean = damp(c.lean, m.ln ?? Math.atan(c.vx * c.r / 9.81) * 1.1, 22, dt); c.up = damp(c.up, m.up ?? 0, 22, dt); if (dn && !(c.down > 0)) { c.why = 'hit'; c.side = Math.sign(c.lean) || 1; c.spill = 2; } c.down = dn === 1 ? 1.5 : dn ? 0.3 : 0;
  c.dive = c.up > 0.03 ? -0.03 : clamp(0.012 - ax * 0.0025, -0.02, 0.05); c.rise = c.up < -0.03 ? -0.03 : clamp(0.012 + ax * 0.0015, -0.02, 0.04);
}
// m: { vx, vy, r, d: steering, rpm, slip, f: flags, and for a motorcycle ln, up, dn }
export function ride(c, x, z, psi, m, dt) {
  const { vx, vy, r } = m, f = m.f | 0, ax = dt ? clamp((vx - c.vx) / dt, -14, 14) : 0, v = Math.hypot(vx, vy); c.px = c.x = x; c.pz = c.z = z; c.ppsi = c.psi = psi; c.vx = vx; c.vy = vy; c.r = r; c.delta = m.d; c.rpm = damp(c.rpm, m.rpm, 18, dt); c.slipR = m.slip; c.slipF = 0; c.wf = vx; c.wr = vx + (vx < -0.5 ? -1 : 1) * m.slip;
  c.gear = clamp(f >> GEAR, 0, c.d.vg.length - 1); c.reverse = !!(f & FLAG.back); c.nosOn = !!(f & FLAG.nos); c.in.gas = f & FLAG.gas ? 1 : 0; c.in.brake = f & FLAG.brake; c.beta = v > 1 && vx > -v * 0.5 ? Math.atan2(-vy, Math.max(0.01, vx)) : 0;
  c.dist += v * dt; c.angF += vx / c.def.tyre.rF * dt; c.angR += c.wr / c.def.tyre.rR * dt; c.boost = damp(c.boost, c.in.gas * 0.6, 3, dt); c.roll = damp(c.roll, clamp(-vx * r * 0.004, -0.06, 0.06), 6, dt); c.pitch = damp(c.pitch, clamp(ax * 0.003, -0.03, 0.03), 5, dt); if (c.d.bike) tip(c, m, ax, dt);
}
// A car that tumbles comes with its height and the way it lies, a and b being two messages in a row and u the way between them.
export function tumble(e, a, b, u) {
  if (!a) { e.lies = null; return; } const q = a.q, z = b?.q ?? q, d = q.reduce((s, v, i) => s + v * z[i], 0) < 0 ? -1 : 1, m = q.map((v, i) => v + (z[i] * d - v) * u), l = Math.hypot(...m) || 1; e.lies = { y: a.y + ((b?.y ?? a.y) - a.y) * u, q: m.map((v) => v / l) };
}
// Whether a list from outside is nothing but plain numbers.
export const numbers = (f, lo, hi) => Array.isArray(f) && f.length >= lo && f.length <= hi && f.every(Number.isFinite);
