'use strict';
/* Bullet-hell engine. Two hazard types:
   orb  - circle that moves; hit test circle/circle
   zone - rectangle with a visible warning time before it becomes live; hit test circle/rect
   Attacks are functions (arena, difficultySpeed) that register timed spawners. */

const HEART_R = 3.5;

function makeArena(w = 230, h = 170, cy = 312) {
  return {
    box: { x: 320 - w / 2, y: cy - h / 2, w, h },
    heart: { x: 320, y: cy, inv: 0 },
    orbs: [], zones: [], jobs: [], t: 0, dur: 8, sfx: () => {}, shake: () => {},
    orb(o) { const b = Object.assign({ vx: 0, vy: 0, ax: 0, ay: 0, r: 7, t: 0, warn: 0, life: 9, kind: 'fire', grazed: false }, o); this.orbs.push(b); return b; },
    zone(z) { const q = Object.assign({ warn: 0.7, active: 0.4, t: 0, vx: 0, vy: 0, kind: 'bolt', grazed: false }, z); this.zones.push(q); return q; },
    // run fn(i) at `start`, then every `every` seconds until `until`
    every(every, fn, start = 0.2, until = this.dur - 1.2) { this.jobs.push({ next: start, every, fn, until, i: 0 }); },
    at(time, fn) { this.every(1e9, fn, time, time); }
  };
}

function stepArena(A, dt) {
  A.t += dt;
  for (const j of A.jobs) while (j.next <= A.t && j.next <= j.until) { j.fn(j.i++); j.next += j.every; }
  for (const b of A.orbs) {
    b.t += dt;
    if (b.t < b.warn) continue;
    if (b.update) b.update(b, dt);
    else { b.vx += b.ax * dt; b.vy += b.ay * dt; b.x += b.vx * dt; b.y += b.vy * dt; }
  }
  for (const z of A.zones) {
    const was = z.t;
    z.t += dt;
    if (was < z.warn && z.t >= z.warn && z.onStrike) z.onStrike(z);
    if (z.t >= z.warn) { z.x += z.vx * dt; z.y += z.vy * dt; }
  }
  A.orbs = A.orbs.filter(b => !b.dead && b.t < b.life + b.warn && b.x > -80 && b.x < W + 80 && b.y > -80 && b.y < H + 80);
  A.zones = A.zones.filter(z => z.t < z.warn + z.active);
}

const orbLive = b => b.t >= b.warn;
const zoneLive = z => z.t >= z.warn;
// distance from the heart to a hazard's edge; <= 0 means touching
function gapTo(h, o, isZone) {
  if (!isZone) return Math.hypot(h.x - o.x, h.y - o.y) - o.r - HEART_R;
  return Math.hypot(h.x - clamp(h.x, o.x, o.x + o.w), h.y - clamp(h.y, o.y, o.y + o.h)) - HEART_R;
}

/* ---------- attacks ---------- */
const mouth = () => ({ x: dragonMouth.x, y: dragonMouth.y });
const aim = (from, to, speed) => { const a = Math.atan2(to.y - from.y, to.x - from.x); return { vx: Math.cos(a) * speed, vy: Math.sin(a) * speed }; };

const ATTACKS = {
  rain: { name: 'FIRE RAIN', run(A, s) {
    const b = A.box;
    A.every(0.2 / s, () => {
      const x = rand(b.x + 6, b.x + b.w - 6);
      A.orb({ x, y: b.y - 34, vy: 85 * s, ay: 70, r: 6 });
      A.sfx('fire');
    });
  } },
  aimed: { name: 'HUNTING FLAME', run(A, s) {
    A.every(0.85 / s, i => {
      const n = 3 + (i % 2) * 2, m = mouth(), base = Math.atan2(A.heart.y - m.y, A.heart.x - m.x);
      for (let k = 0; k < n; k++) {
        const q = base + (k - (n - 1) / 2) * 0.24;
        A.orb({ x: m.x, y: m.y, vx: Math.cos(q) * 135 * s, vy: Math.sin(q) * 135 * s, r: 7 });
      }
      A.sfx('fire');
    }, 0.4);
  } },
  breath: { name: 'FIRE BREATH', mouth: true, run(A, s) {
    const b = A.box, lane = b.h / 3;
    let prev = -1;
    A.every(1.7 / s, () => {
      const safe = pick([0, 1, 2].filter(n => n !== prev));
      prev = safe;
      const fromLeft = Math.random() < 0.5;
      A.sfx('warn');
      for (let n = 0; n < 3; n++) {
        if (n === safe) continue;
        A.zone({ x: b.x, y: b.y + n * lane + 2, w: b.w, h: lane - 4, warn: 0.85 / s, active: 0.55, kind: 'breath', left: fromLeft,
          onStrike: () => { A.sfx('breath'); A.shake(4); } });
      }
    }, 0.3, A.dur - 2);
  } },
  ring: { name: 'CINDER WHEEL', run(A, s) {
    const b = A.box, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    A.every(2.1 / s, i => {
      const n = 26, gap = rand(0, TAU), spin = (i % 2 ? -1 : 1) * 0.55 * s;
      for (let k = 0; k < n; k++) {
        const q = gap + k / n * TAU;
        if (k < 5) continue; // the way out
        A.orb({ x: cx + Math.cos(q) * 175, y: cy + Math.sin(q) * 175, r: 6, warn: 0, q, rad: 175, life: 2.6 / s,
          update(o, dt) { o.q += spin * dt; o.rad -= 72 * s * dt; o.x = cx + Math.cos(o.q) * o.rad; o.y = cy + Math.sin(o.q) * o.rad; if (o.rad < 8) o.dead = true; } });
      }
      A.sfx('fire');
    }, 0.3, A.dur - 2.6);
  } },
  lightning: { name: 'SKY SPLITTER', run(A, s) {
    const b = A.box;
    A.every(0.8 / s, () => {
      const cols = [clamp(A.heart.x + rand(-14, 14), b.x + 15, b.x + b.w - 15), rand(b.x + 15, b.x + b.w - 15)];
      for (const x of cols) A.zone({ x: x - 14, y: b.y, w: 28, h: b.h, warn: 0.72 / s, active: 0.22, kind: 'bolt',
        onStrike: () => { A.sfx('zap'); A.shake(5); } });
      A.sfx('warn');
    }, 0.3, A.dur - 1.6);
  } },
  claws: { name: 'TALON RUSH', claw: true, run(A, s) {
    const b = A.box;
    let n = 0;
    A.every(1.15 / s, () => {
      const left = n++ % 2 === 0, h = 58;
      const y = clamp(A.heart.y - h / 2 + rand(-12, 12), b.y, b.y + b.h - h);
      const w = b.w * 0.7, speed = 620 * s;
      A.sfx('warn');
      A.zone({ x: left ? b.x - w : b.x + b.w, y, w, h, warn: 0.75 / s, active: w / speed + 0.18, kind: 'claw', left, warnX: left ? b.x : b.x + b.w - w,
        onStrike: z => { z.vx = (left ? 1 : -1) * speed; A.sfx('claw'); A.shake(4); } });
    }, 0.3, A.dur - 1.6);
  } },
  waves: { name: 'SERPENT WAVES', run(A, s) {
    const b = A.box;
    A.every(0.2 / s, i => {
      for (const [off, dir] of [[-46, 1], [46, -1]]) {
        const base = b.y + b.h / 2 + off;
        A.orb({ x: dir > 0 ? b.x - 20 : b.x + b.w + 20, y: base, vx: dir * 105 * s, r: 6, kind: 'soul', ph: i * 0.55,
          update(o, dt) { o.x += o.vx * dt; o.y = base + Math.sin(o.t * 4 + o.ph) * 24; } });
      }
    }, 0.2, A.dur - 2);
  } },
  meteors: { name: 'METEORFALL', run(A, s) {
    const b = A.box;
    A.every(1.15 / s, () => {
      const tx = clamp(A.heart.x + rand(-55, 55), b.x + 20, b.x + b.w - 20), ty = b.y + b.h - 14;
      A.zone({ x: tx - 16, y: ty - 16, w: 32, h: 30, warn: 0.8 / s, active: 0.001, kind: 'mark' });
      A.orb({ x: tx, y: b.y - 90, r: 15, kind: 'meteor', warn: 0.25 / s, life: 3,
        vy: (ty - (b.y - 90)) / (0.55 / s),
        update(o, dt) {
          o.y += o.vy * dt;
          if (o.y >= ty) {
            o.dead = true; A.sfx('boom'); A.shake(8);
            for (let k = 0; k <= 6; k++) { const q = Math.PI + k / 6 * Math.PI; A.orb({ x: o.x, y: ty, vx: Math.cos(q) * 95 * s, vy: Math.sin(q) * 95 * s, ay: 60, r: 5 }); }
          }
        } });
    }, 0.2, A.dur - 1.8);
  } },
  expand: { name: 'NOVA RINGS', run(A, s) {
    const b = A.box;
    A.every(1.5 / s, i => {
      const cx = i % 2 ? b.x + b.w + 14 : b.x - 14, cy = rand(b.y + 30, b.y + b.h - 30);
      const toward = Math.atan2(A.heart.y - cy, A.heart.x - cx), hole = toward + pick([-1, 1]) * rand(0.2, 0.4);
      A.zone({ x: cx - 9, y: cy - 9, w: 18, h: 18, warn: 0.55 / s, active: 0.05, kind: 'mark',
        onStrike: () => {
          A.sfx('boom');
          for (let k = 0; k < 36; k++) {
            const q = k / 36 * TAU;
            if (Math.abs(Math.atan2(Math.sin(q - hole), Math.cos(q - hole))) < 0.27) continue;
            A.orb({ x: cx, y: cy, vx: Math.cos(q) * 90 * s, vy: Math.sin(q) * 90 * s, r: 5, kind: 'soul', life: 4 });
          }
        } });
    }, 0.3, A.dur - 2.2);
  } },
  safezone: { name: 'NARROW PASSAGE', run(A, s) {
    const b = A.box;
    let gx = b.x + b.w / 2, dir = pick([-1, 1]);
    A.zone({ x: gx - 25, y: b.y, w: 50, h: b.h, warn: 1, active: 0.001, kind: 'safe' });
    A.every(0.17, () => {
      gx += dir * 9 * s;
      if (gx < b.x + 40 || gx > b.x + b.w - 40 || Math.random() < 0.07) { dir = -dir; gx = clamp(gx, b.x + 40, b.x + b.w - 40); }
      for (let x = b.x + 6; x < b.x + b.w; x += 14)
        if (Math.abs(x - gx) > 30) A.orb({ x, y: b.y - 30, vy: 115 * s, r: 6 });
    }, 0.9, A.dur - 1.8);
  } },
  chaos: { name: 'DRAGON STORM', run(A, s) {
    const b = A.box;
    A.every(0.34 / s, () => {
      const side = irand(0, 3);
      const from = side === 0 ? { x: rand(b.x, b.x + b.w), y: b.y - 24 } : side === 1 ? { x: rand(b.x, b.x + b.w), y: b.y + b.h + 24 }
        : side === 2 ? { x: b.x - 24, y: rand(b.y, b.y + b.h) } : { x: b.x + b.w + 24, y: rand(b.y, b.y + b.h) };
      A.orb({ x: from.x, y: from.y, ...aim(from, { x: A.heart.x + rand(-45, 45), y: A.heart.y + rand(-35, 35) }, rand(75, 125) * s),
        r: irand(5, 8), warn: 0.35, kind: pick(['fire', 'soul']) });
    });
    A.every(1.9 / s, () => {
      const x = rand(b.x + 20, b.x + b.w - 20);
      A.zone({ x: x - 12, y: b.y, w: 24, h: b.h, warn: 0.8 / s, active: 0.2, onStrike: () => A.sfx('zap') });
    }, 1.2);
  } },
  spiral: { name: 'HELIX OF RUIN', run(A, s) {
    const b = A.box, cx = b.x + b.w / 2, cy = b.y + 18;
    A.zone({ x: cx - 12, y: cy - 12, w: 24, h: 24, warn: 0.6, active: 0.001, kind: 'mark' });
    A.every(0.13 / s, i => {
      for (let k = 0; k < 3; k++) {
        const q = i * 0.23 + k * TAU / 3;
        A.orb({ x: cx, y: cy, vx: Math.cos(q) * 82 * s, vy: Math.sin(q) * 82 * s, r: 5, kind: 'soul', life: 3.5 });
      }
      if (i % 4 === 0) A.sfx('fire');
    }, 0.65);
  } },
  final: { name: 'WORLD-ENDING FLAME', mouth: true, claw: true, run(A, s) {
    const b = A.box;
    const part = (from, to, key, speed) => {
      // schedule one of the other attacks inside a time window
      const sub = Object.create(A);
      sub.dur = to + 1.2;
      sub.every = (every, fn, start = 0.2, until = sub.dur - 1.2) => A.every(every, fn, from + start, Math.min(from + until, to));
      ATTACKS[key].run(sub, speed);
    };
    part(0, 5.5, 'rain', s * 0.8);
    part(1.5, 5.5, 'lightning', s * 0.85);
    part(6, 11.5, 'breath', s * 1.05);
    part(12, 16.5, 'claws', s);
    part(17, 23, 'spiral', s);
    A.at(23.8, () => A.sfx('roar'));
    // last wall: three closing walls of flame, each with one gap close to the previous one
    let gap = b.y + b.h / 2;
    A.every(1.1, i => {
      gap = clamp(gap + rand(-40, 40), b.y + 34, b.y + b.h - 34);
      const left = i % 2 === 0;
      for (let y = b.y + 6; y < b.y + b.h; y += 13)
        if (Math.abs(y - gap) > 27) A.orb({ x: left ? b.x - 16 : b.x + b.w + 16, y, vx: (left ? 1 : -1) * 120 * s, r: 6, kind: 'soul' });
      A.sfx('boom'); A.shake(6);
    }, 24, 29);
  } }
};

// Which attacks each phase draws from; `combo` = how many run at once.
const PHASE_ATTACKS = [
  { pool: ['rain', 'aimed', 'waves'], combo: 1, speed: 0.92, dmg: 14 },
  { pool: ['breath', 'aimed', 'ring', 'claws', 'waves', 'rain'], combo: 1, speed: 1.12, dmg: 16 },
  { pool: ['meteors', 'lightning', 'expand', 'safezone', 'chaos', 'claws', 'breath'], combo: 2, speed: 1.08, dmg: 17 },
  { pool: ['spiral', 'chaos', 'safezone', 'lightning', 'claws', 'expand', 'meteors', 'ring'], combo: 2, speed: 1.26, dmg: 19 }
];
// pairs that would leave no fair path when layered
const NO_PAIR = ['breath', 'safezone', 'ring', 'spiral'];
const SUPPORT = { rain: 2.2, aimed: 1.7, lightning: 1.7, chaos: 2.2 }; // thinned out when used as the second layer

/* ---------- hazard drawing ---------- */
function drawOrb(b, t) {
  if (b.t < b.warn) { ctx.globalAlpha = 0.35 + 0.3 * Math.sin(t * 30); }
  const x = Math.round(b.x), y = Math.round(b.y), r = b.r;
  const disc = (color, rr, ox = 0, oy = 0) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x + ox, y + oy, rr, 0, TAU); ctx.fill(); };
  if (b.kind === 'meteor') {
    for (let i = 3; i > 0; i--) { ctx.globalAlpha = 0.25; disc('#ff7a1a', r - i * 2, Math.sin(t * 20 + i) * 3, -i * 13); }
    ctx.globalAlpha = 1;
    disc('#ff5a1f', r + 2); disc('#5a2a20', r - 2); disc('#8a4a30', r / 2, -3, -3);
  } else if (b.kind === 'soul') {
    disc('#c44bff', r + 1); disc('#fff', r - 2.5);
  } else {
    const f = Math.sin(t * 25 + x) * 1.2;
    disc('#e8361c', r + 1 + f * 0.5); disc('#ff9d1f', r - 1.5, 0, 1); disc('#fff2a8', Math.max(1.5, r - 4), 0, 1.5);
    ctx.fillStyle = '#e8361c'; ctx.fillRect(x - 2, y - r - 4 - f, 4, 5);
  }
  ctx.globalAlpha = 1;
}

function drawZone(z, t) {
  const x = Math.round(z.x), y = Math.round(z.y), w = Math.round(z.w), h = Math.round(z.h);
  if (z.t < z.warn) {
    const blink = Math.floor(t * 12) % 2;
    const color = z.kind === 'safe' ? '#3cff7a' : blink ? '#ff2a2a' : '#ffdd33';
    const wx = z.warnX != null ? Math.round(z.warnX) : x;
    ctx.globalAlpha = 0.16 + 0.12 * (z.t / z.warn);
    ctx.fillStyle = color; ctx.fillRect(wx, y, w, h);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.strokeRect(wx + 1, y + 1, w - 2, h - 2);
    if (z.kind !== 'safe') text(z.kind === 'claw' ? (z.left ? '>>>' : '<<<') : '!', wx + w / 2, y + h / 2 - 7, color, 2, 'center');
    return;
  }
  if (z.kind === 'bolt') {
    ctx.fillStyle = '#9fd8ff'; ctx.globalAlpha = 0.45; ctx.fillRect(x, y, w, h); ctx.globalAlpha = 1;
    let px = x + w / 2;
    for (let yy = y; yy < y + h; yy += 14) {
      const nx = x + rand(5, w - 5);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(px, yy); ctx.lineTo(nx, Math.min(yy + 14, y + h)); ctx.stroke();
      px = nx;
    }
  } else if (z.kind === 'breath') {
    for (const [c, inset] of [['#d92b12', 0], ['#ff8c1a', 6], ['#ffe06a', 15]]) {
      ctx.fillStyle = c;
      for (let xx = 0; xx < w; xx += 8) {
        const wob = Math.sin(t * 30 + xx * 0.13 * (z.left ? -1 : 1)) * 3;
        ctx.fillRect(x + xx, y + inset + wob, 8, Math.max(2, h - inset * 2));
      }
    }
  } else if (z.kind === 'claw') {
    const tipDir = z.left ? 1 : -1, tip = z.left ? x + w : x;
    ctx.fillStyle = '#4d1a5e'; ctx.fillRect(x, y + 6, w, h - 12);
    ctx.fillStyle = '#7b2f8f'; ctx.fillRect(x, y + 12, w, h - 30);
    ctx.fillStyle = '#f0e6c8';
    for (let i = 0; i < 3; i++) {
      const cy = y + 4 + i * (h - 8) / 3;
      ctx.beginPath(); ctx.moveTo(tip - tipDir * 30, cy); ctx.lineTo(tip, cy + 9); ctx.lineTo(tip - tipDir * 30, cy + 15); ctx.fill();
    }
  }
}
