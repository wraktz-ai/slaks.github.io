'use strict';
// Original pixel art: Cory, the dragon and the arena. Replace CORY to reskin the hero.

/* ---------- Cory (20x30 sprite, drawn at 3x) ----------
   To use your own image instead, set CORY_IMAGE to a file path (transparent PNG). */
const CORY_IMAGE = null;
const CORY_PAL = {
  k: '#14090a', s: '#7a4a30', d: '#5c3522', h: '#23130f', w: '#ffffff', t: '#d9d9e6',
  r: '#d9232f', R: '#96121f', p: '#3a4a7a', P: '#27325a', b: '#eeeeee', g: '#f2c94c', m: '#3a1712'
};
const CORY = [
  '.......kkkkkk.......',
  '.....kkhhhhhhkk.....',
  '....khhhshhhhhhk....',
  '...khhssssssshhhk...',
  '...khsssssssssshk...',
  '..kkhskkssssskkhkk..',
  '..kdsswksssswkssdk..',
  '..kdsssssddsssssdk..',
  '...kssssssssssssk...',
  '...kssmwwwwwwmssk...',
  '....kssmmmmmmssk....',
  '.....kksssssskk.....',
  '.......kwwwwk.......',
  '....kkrrkwwkrrkk....',
  '...krrrrrkkrrrrrk...',
  '..krrrrrrrgrrrrrrk..',
  '..krrRrrrrrrrrRrrk..',
  '.krrRkrrrrgrrrkRrrk.',
  '.kRRRkrrrrrrrrkRRRk.',
  '.kssskrrrrrrrrksssk.',
  '.kssskRRRRRRRRksssk.',
  '..kk.kppppppppk.kk..',
  '.....kppppppppk.....',
  '.....kpppPPpppk.....',
  '.....kpppkkpppk.....',
  '.....kppPk.kPppk....',
  '.....kpppk.kpppk....',
  '....kbbbbk.kbbbbk...',
  '....krbbbk.kbbbrk...',
  '....kkkkkk.kkkkkk...'
];
const coryImg = CORY_IMAGE ? Object.assign(new Image(), { src: CORY_IMAGE }) : null;

function drawCory(x, y, o = {}) {
  const s = o.scale || 3, t = o.t || 0;
  const bob = o.down ? 0 : Math.round(Math.sin(t * 3)) * s / 1.5;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  if (o.down) { ctx.translate(30, -8); ctx.rotate(Math.PI / 2); }
  if (o.flash && Math.floor(t * 20) % 2) ctx.globalAlpha = 0.35;
  if (coryImg && coryImg.complete && coryImg.naturalWidth) {
    ctx.drawImage(coryImg, -10 * s, -30 * s + bob, 20 * s, 30 * s);
  } else {
    CORY.forEach((row, j) => {
      const dy = j < 27 ? bob : 0;
      for (let i = 0; i < row.length; i++) {
        const c = CORY_PAL[row[i]];
        if (c) { ctx.fillStyle = c; ctx.fillRect((i - 10) * s, (j - 30) * s + dy, s, s); }
      }
    });
    if (o.sword !== false) { // a simple blade, raised while attacking
      ctx.translate(9 * s, -10 * s + bob);
      ctx.rotate(o.swing != null ? -1.2 + o.swing * 3 : 0.45);
      ctx.fillStyle = '#14090a'; ctx.fillRect(-4, -46, 8, 50);
      ctx.fillStyle = '#cfe8ff'; ctx.fillRect(-2, -44, 4, 38);
      ctx.fillStyle = '#f2c94c'; ctx.fillRect(-8, -8, 16, 4);
    }
  }
  ctx.restore();
}

/* ---------- dragon: rasterised to a half-resolution buffer for chunky pixels ---------- */
const DW = 320, DH = 220;
const dragonCv = document.createElement('canvas');
dragonCv.width = DW; dragonCv.height = DH;
const dg = dragonCv.getContext('2d');

function poly(color, pts) { // hard-edged scanline fill
  dg.fillStyle = color;
  let top = Infinity, bot = -Infinity;
  for (const p of pts) { top = Math.min(top, p[1]); bot = Math.max(bot, p[1]); }
  for (let y = Math.floor(top); y <= bot; y++) {
    const xs = [], cy = y + 0.5;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= cy) !== (b[1] <= cy)) xs.push(a[0] + (cy - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
    }
    xs.sort((m, n) => m - n);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const x0 = Math.round(xs[i]), x1 = Math.round(xs[i + 1]);
      if (x1 > x0) dg.fillRect(x0, y, x1 - x0, 1);
    }
  }
}
function limb(color, pts, widths) { // tapered chain of segments
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const len = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / len, ny = (bx - ax) / len;
    const wa = widths[i] / 2, wb = widths[i + 1] / 2;
    poly(color, [[ax + nx * wa, ay + ny * wa], [bx + nx * wb, by + ny * wb], [bx - nx * wb, by - ny * wb], [ax - nx * wa, ay - ny * wa]]);
  }
}

const SKINS = [
  { body: '#5b2a86', dark: '#2e1150', light: '#8b4fc0', belly: '#c9a06a', wing: '#7a1f4e', eye: '#ffe14d', horn: '#e8dcc0' },
  { body: '#9c2440', dark: '#4d0d24', light: '#d6475a', belly: '#e0a060', wing: '#b5402a', eye: '#fff17a', horn: '#f2dfb8' },
  { body: '#3a2230', dark: '#190b14', light: '#7a3b3b', belly: '#ff7a2a', wing: '#5a1010', eye: '#ff5a1f', horn: '#b9a79a' },
  { body: '#e8f4ff', dark: '#5a7ab8', light: '#ffffff', belly: '#46e0ff', wing: '#2b3fae', eye: '#ff2e63', horn: '#ffd700' }
];

// o: {t, phase, mouth 0..1, expr, hurt, claw 0..1, roar, spared}
function renderDragon(o) {
  const t = o.t, C = SKINS[o.phase], breathe = Math.sin(t * 1.8);
  const flap = Math.sin(t * (o.roar ? 9 : 2.2 + o.phase * 0.5));
  const bob = breathe * 3, claw = o.claw || 0;
  dg.clearRect(0, 0, DW, DH);

  // wings
  for (const s of [-1, 1]) {
    const P = (x, y) => [160 + s * x, y + bob];
    const sh = P(34, 105), el = P(90, 55 - flap * 22), tip = P(158, 30 - flap * 26);
    const f1 = P(150, 105 - flap * 18), f2 = P(122, 138 - flap * 10), f3 = P(82, 148 - flap * 4);
    poly(C.wing, [sh, el, tip, P(134, 82 - flap * 20), f1, P(120, 108 - flap * 10), f2, P(92, 122 - flap * 5), f3, P(46, 135)]);
    limb(C.dark, [sh, el, tip], [13, 9, 2]);
    for (const f of [f1, f2, f3]) limb(C.dark, [el, f], [6, 1]);
    poly(C.horn, [[el[0], el[1] - 4], [el[0] + s * 5, el[1] - 16], [el[0] + s * 8, el[1] - 2]]);
  }
  // tail
  const sway = Math.sin(t * 1.3) * 8;
  limb(C.body, [[195, 175], [245, 200], [284, 188 + sway], [298, 160 + sway]], [34, 22, 12, 5]);
  poly(C.horn, [[298, 146 + sway], [310, 166 + sway], [296, 164 + sway]]);
  // legs and torso
  for (const s of [-1, 1]) {
    limb(C.dark, [[160 + s * 40, 160 + bob], [160 + s * 66, 185], [160 + s * 54, 208]], [34, 24, 18]);
    for (let i = -1; i <= 1; i++) poly(C.horn, [[160 + s * 54 + i * 9 - 4, 206], [160 + s * 54 + i * 9 + 4, 206], [160 + s * 54 + i * 12, 218]]);
  }
  const bw = 52 + breathe * 3;
  poly(C.body, [[160 - bw, 110 + bob], [160 - 30, 88 + bob], [190, 88 + bob], [160 + bw, 110 + bob], [208, 178], [180, 200], [140, 200], [112, 178]]);
  poly(C.belly, [[143, 108 + bob], [177, 108 + bob], [186 + breathe * 2, 150], [176, 196], [144, 196], [134 - breathe * 2, 150]]);
  for (let y = 120; y < 195; y += 12) limb(C.dark, [[141, y + bob / 2], [160, y + 4 + bob / 2], [179, y + bob / 2]], [2, 2, 2]);
  // arms
  for (const s of [-1, 1]) {
    const reach = s > 0 ? claw : claw * 0.4;
    const sh = [160 + s * 46, 115 + bob], el = [160 + s * (76 - reach * 10), 148 - reach * 40 + bob];
    const hand = [160 + s * (62 + reach * 30), 168 - reach * 75 + bob * 1.5];
    limb(C.body, [sh, el, hand], [24, 17, 14]);
    for (let i = -1; i <= 1; i++) poly(C.horn, [[hand[0] + i * 7 - 3, hand[1] + 2], [hand[0] + i * 7 + 3, hand[1] + 2], [hand[0] + i * 11 + s * 3, hand[1] + 18]]);
  }
  // neck and head
  const hx = 160 + Math.sin(t * 0.9) * 7 + (o.hurt ? rand(-5, 5) : 0);
  const hy = 62 + Math.sin(t * 1.8 + 1) * 4 - (o.roar ? 12 : 0) + (o.spared ? 14 : 0);
  limb(C.body, [[160, 108 + bob], [150, 88], [hx, hy + 8]], [46, 34, 32]);
  for (let i = 0; i < 4; i++) poly(C.horn, [[146 + i, 100 - i * 9], [130, 92 - i * 10], [146 + i, 90 - i * 9]]);
  const open = (o.mouth || 0) * 22;
  const H = (x, y) => [hx + x, hy + y];
  for (const s of [-1, 1]) {
    limb(C.horn, [H(s * 18, -16), H(s * 36, -36), H(s * 34, -54)], [12, 7, 1]);
    limb(C.horn, [H(s * 24, -6), H(s * 46, -14)], [7, 1]);
  }
  if (open > 1) { // mouth interior and glow
    poly('#1a0308', [H(-20, 16), H(20, 16), H(16, 26 + open), H(-16, 26 + open)]);
    poly('#ff7a1a', [H(-11, 20 + open * 0.3), H(11, 20 + open * 0.3), H(7, 22 + open * 0.8), H(-7, 22 + open * 0.8)]);
    poly('#ffe27a', [H(-5, 21 + open * 0.45), H(5, 21 + open * 0.45), H(0, 23 + open * 0.7)]);
  }
  poly(C.body, [H(-17, 20 + open), H(17, 20 + open), H(12, 32 + open), H(-12, 32 + open)]); // jaw
  poly(C.body, [H(-24, -20), H(-8, -28), H(8, -28), H(24, -20), H(30, 0), H(20, 8), H(19, 20), H(-19, 20), H(-20, 8), H(-30, 0)]);
  poly(C.light, [H(-8, -26), H(8, -26), H(5, 4), H(-5, 4)]);
  for (let i = -16; i <= 12; i += 7) poly('#fff', [H(i, 19), H(i + 5, 19), H(i + 2.5, 25)]);
  if (open > 3) for (let i = -13; i <= 9; i += 7) poly('#fff', [H(i, 21 + open), H(i + 5, 21 + open), H(i + 2.5, 15 + open)]);
  poly(C.dark, [H(-9, 8), H(-4, 8), H(-6, 13)]);
  poly(C.dark, [H(9, 8), H(4, 8), H(6, 13)]);

  // eyes and brows: the face carries the mood
  const expr = o.spared ? 'happy' : o.hurt ? 'hurt' : o.expr || 'calm';
  const blink = expr === 'calm' && t % 4.2 < 0.12;
  const lookX = Math.round(Math.sin(t * 0.7) * 2);
  for (const s of [-1, 1]) {
    const ex = s * 15, P = (x, y) => H(ex + s * x, y - 7);
    if (expr === 'hurt') { limb('#fff', [P(-6, -4), P(5, 0), P(-6, 4)], [3, 3, 3]); continue; }
    if (expr === 'happy') { limb(C.eye, [P(-7, 3), P(0, -3), P(7, 3)], [3, 4, 3]); continue; }
    if (blink) { limb(C.dark, [P(-7, 0), P(8, 0)], [3, 3]); continue; }
    const narrow = expr === 'angry' ? 4 : expr === 'rage' ? 7 : 6;
    poly(C.eye, [P(-7, -1), P(0, -narrow), P(9, -narrow + 1), P(8, 3), P(0, narrow - 1)]);
    poly('#12020a', [H(ex + lookX - 1, -12), H(ex + lookX + 2, -12), H(ex + lookX + 1, -3), H(ex + lookX, -3)]);
    const slant = expr === 'calm' ? 0 : expr === 'sad' ? -5 : 7;
    limb(C.dark, [P(-8, -narrow - 2 + slant), P(11, -narrow - 4)], [5, 5]);
  }
  if (o.phase === 3) { // crown of light
    for (let i = -2; i <= 2; i++) {
      const y = -46 - Math.abs(i) * -3 + Math.sin(t * 4 + i) * 2;
      poly('#ffd700', [H(i * 11 - 4, y), H(i * 11, y - 11), H(i * 11 + 4, y), H(i * 11, y + 4)]);
    }
  }
  return { mx: hx, my: hy + 24 + open / 2 };
}

let dragonMouth = { x: 320, y: 190 };
function drawDragon(x, y, o, scale = 2) {
  const m = renderDragon(o);
  const left = Math.round(x - DW * scale / 2), top = Math.round(y);
  dragonMouth = { x: left + m.mx * scale, y: top + m.my * scale };
  if (o.flash) ctx.filter = 'brightness(3)';
  ctx.drawImage(dragonCv, left, top, DW * scale, DH * scale);
  ctx.filter = 'none';
}

/* ---------- arena ---------- */
const embers = Array.from({ length: 70 }, () => ({ x: rand(0, W), y: rand(0, H), v: rand(12, 55), s: irand(1, 3) }));
const SKY = [['#05040f', '#1c1240', '#7f6ad0'], ['#140308', '#46101c', '#ff6a3a'], ['#0b0405', '#57200a', '#ffb02e'], ['#01030f', '#0c2458', '#6af0ff']];

function drawArena(t, phase, beat) {
  const [a, b, accent] = SKY[phase];
  const bands = 16;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i < 5 ? a : b;
    ctx.globalAlpha = i < 5 ? 1 : (i - 4) / 12;
    if (i >= 5) { ctx.fillStyle = a; ctx.globalAlpha = 1; ctx.fillRect(0, i * H / bands, W, H / bands + 1); ctx.fillStyle = b; ctx.globalAlpha = (i - 4) / 12; }
    ctx.fillRect(0, i * H / bands, W, H / bands + 1);
  }
  ctx.globalAlpha = 1;
  // moon / sigil that pulses with the music
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    ctx.globalAlpha = 0.14 + beat * 0.2;
    ctx.beginPath();
    const r = 100 + i * 34 + beat * 8, n = 4 + i + phase, rot = t * (i % 2 ? -0.2 : 0.15);
    for (let k = 0; k <= n * 2; k++) {
      const q = rot + k * Math.PI / n, rr = k % 2 ? r * 0.72 : r;
      ctx[k ? 'lineTo' : 'moveTo'](320 + Math.cos(q) * rr, 130 + Math.sin(q) * rr);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // pillars; they crack and float once the arena is destroyed
  for (let i = 0; i < 6; i++) {
    const x = [8, 72, 132, 472, 538, 600][i];
    const float = phase >= 2 ? Math.sin(t * 1.4 + i) * 10 : 0;
    const h = 150 + (i % 3) * 35;
    ctx.fillStyle = '#0a0612';
    ctx.fillRect(x, 318 - h + float, 30, phase >= 2 ? h * 0.55 : h);
    ctx.fillRect(x - 5, 318 - h + float, 40, 8);
    if (phase >= 2) ctx.fillRect(x + 4, 318 - h * 0.35 - float, 26, h * 0.3);
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.5 + beat * 0.5;
    ctx.fillRect(x + 13, 318 - h + 24 + float, 4, 10);
    ctx.globalAlpha = 1;
  }
  // floor
  ctx.fillStyle = '#07040c';
  ctx.fillRect(0, 312, W, H - 312);
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.25;
  ctx.beginPath();
  for (let i = -8; i <= 8; i++) { ctx.moveTo(320 + i * 30, 312); ctx.lineTo(320 + i * 130, H); }
  for (let i = 0; i < 6; i++) { const y = 312 + Math.pow((i + (t * (phase >= 2 ? 0.8 : 0.2)) % 1) / 6, 2) * 170; ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = accent;
  for (const e of embers) {
    const y = ((e.y - t * e.v * (1 + phase * 0.5)) % H + H) % H;
    ctx.globalAlpha = 0.25 + (e.s / 6);
    ctx.fillRect(Math.round(e.x + Math.sin(t + e.y) * 8), Math.round(y), e.s, e.s);
  }
  ctx.globalAlpha = 1;
}
