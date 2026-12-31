// Points for tricks on a motorcycle: wheelies, stoppies, a knee on the ground, slides and flips.
// Speaks the same language as DriftScore, so the dials, the results and free roam can use either.
import { DriftScore } from './score.js';
import { clamp, deg } from './util.js';

const STEPS = [0, 3, 7, 12, 18]; // seconds of tricks in one chain needed for x1..x5
const NAME = { up: 'wheelie', nose: 'stoppie', knee: 'knee', slide: 'slide' };

// How much of a show a motorcycle is putting on right now, on the scale of a drift angle.
export const showOf = (c) => { if (c.down > 0) return 0; const l = Math.abs(deg(c.lean)); return Math.min(60, Math.max(Math.abs(deg(c.beta)), c.up > 0.15 ? deg(c.up) * 1.05 : c.up < -0.12 ? -deg(c.up) * 1.9 : 0, l > 30 ? (l - 30) * 1.1 + 10 : 0)); };

export class StuntScore extends DriftScore {
  constructor(track) { super(track); this.wheel = 0; this.lean = 0; this.flips = 0; this.falls = 0; this.kind = null; this.kt = 0; this.kd = 0; this.last = null; this.stunt = true; }
  drop() { super.drop(); this.last = null; }
  // Something that happened to the rider: over in a jump, or off the bike.
  flip(n, back) { this.flips += n; this.t += 2 * n; this.gap = 0; this.say('flip', (back ? 1000 : 1400) * n * n, { n, back }); }
  fall() { this.falls++; this.kind = null; const had = this.pending; this.drop(); this.ev.push({ type: 'fall', pts: had > 50 ? -had : 0 }); }
  update(dt, c, q, hit = 0) {
    this.runT += dt; if (c.down > 0) { this.on = false; return; } const v = c.speed, up = deg(c.up), a = Math.abs(deg(c.lean)), b = Math.abs(deg(c.beta)); if (hit > 4 && this.gap < 2) { const had = this.pending; this.drop(); if (had > 200) this.ev.push({ type: 'crash', pts: -had }); }
    const kind = c.fly ? null : up > 9 && v > 2 ? 'up' : up < -7 && v > 1 ? 'nose' : b > 11 && v > 5 ? 'slide' : a > deg(c.d.lean) * 0.84 && v > 8 && !c.off ? 'knee' : null;
    if (kind !== this.kind) { this.end(); this.kind = kind; this.kt = this.kd = 0; if (kind && this.last && this.last !== kind && this.gap < 1.5) this.say('combo', 250); if (kind) this.last = kind; }
    this.on = !!kind; this.angle = kind === 'up' ? up : a; this.lean = Math.max(this.lean, a);
    if (kind) {
      this.kt += dt; this.kd += v * dt; if (kind !== 'knee' || this.kt > 0.35) { this.t += dt; this.gap = 0; } const s = clamp(v / 18, 0.3, 2.2); this.run += dt * (kind === 'up' ? 190 * clamp(up / 38, 0.35, 1.35) * s : kind === 'nose' ? 420 * clamp(-up / 24, 0.4, 1.4) * s : kind === 'slide' ? 170 * clamp(b / 24, 0.4, 1.5) * s : 95 * s * (this.kt > 0.35 ? 1 : 0));
      if (kind === 'up') this.wheel = Math.max(this.wheel, this.kt); let m = 1; while (m < 5 && this.t >= STEPS[m]) m++; if (m > this.mult) { this.mult = m; this.ev.push({ type: 'mult', pts: 0, extra: m }); } this.long = Math.max(this.long, this.t);
    } else if (this.gap < 9) { this.gap += dt; if (this.gap > 2) this.bank(); }
  }
  // A trick brought back down safely counts once more.
  end() { const { kind, kt, kd } = this; if (!kind) return; const min = { up: 1.2, nose: 0.7, knee: 1.1, slide: 1 }[kind]; if (kt < min) return; this.top = Math.max(this.top, kt); this.say(NAME[kind], Math.round(Math.min(2500, (kind === 'up' ? 90 : kind === 'nose' ? 260 : 80) * kt + kd * 0.8) / 10) * 10, { s: kt, m: kd }); }
  finish() { this.end(); this.kind = null; return super.finish(); }
}
