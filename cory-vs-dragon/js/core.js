'use strict';
// Canvas, pixel font, input and small helpers.
const W = 640, H = 480;
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
ctx.imageSmoothingEnabled = false;

const rand = (a, b) => a + Math.random() * (b - a);
const irand = (a, b) => Math.floor(rand(a, b + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = irand(0, i); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* ---------- 5x7 bitmap font (ASCII 32-90, column bytes) ---------- */
const FONT = ('0000000000 00005F0000 0007000700 147F147F14 242A7F2A12 2313086462 3649552250 0005030000 001C224100 ' +
  '0041221C00 14083E0814 08083E0808 0050300000 0808080808 0060600000 2010080402 3E5149453E 00427F4000 4261514946 ' +
  '2141454B31 1814127F10 2745454539 3C4A494930 0171090503 3649494936 064949291E 0036360000 0056360000 0814224100 ' +
  '1414141414 0041221408 0201510906 324979413E 7E1111117E 7F49494936 3E41414122 7F4141221C 7F49494941 7F09090901 ' +
  '3E4149497A 7F0808087F 00417F4100 2040413F01 7F08142241 7F40404040 7F020C027F 7F0408107F 3E4141413E 7F09090906 ' +
  '3E4151215E 7F09192946 4649494931 01017F0101 3F4040403F 1F2040201F 3F4038403F 6314081463 0708700807 6151494543').split(' ');
const glyphCache = new Map();

function glyphs(color) {
  let c = glyphCache.get(color);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = FONT.length * 6; c.height = 8;
  const g = c.getContext('2d');
  g.fillStyle = color;
  FONT.forEach((hex, n) => {
    for (let x = 0; x < 5; x++) {
      const col = parseInt(hex.substr(x * 2, 2), 16);
      for (let y = 0; y < 7; y++) if (col >> y & 1) g.fillRect(n * 6 + x, y, 1, 1);
    }
  });
  glyphCache.set(color, c);
  return c;
}

const textWidth = (s, size = 2) => String(s).length * 6 * size - size;

function text(s, x, y, color = '#fff', size = 2, align = 'left') {
  s = String(s).toUpperCase();
  if (align === 'center') x -= textWidth(s, size) / 2;
  else if (align === 'right') x -= textWidth(s, size);
  x = Math.round(x); y = Math.round(y);
  const sheet = glyphs(color);
  for (let i = 0; i < s.length; i++) {
    let n = s.charCodeAt(i) - 32;
    if (n < 0 || n >= FONT.length) n = 31; // '?'
    if (n) ctx.drawImage(sheet, n * 6, 0, 5, 7, x + i * 6 * size, y, 5 * size, 7 * size);
  }
}

function wrap(s, max) {
  const out = [];
  for (const para of String(s).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      if (line && (line + ' ' + word).length > max) { out.push(line); line = word; }
      else line = line ? line + ' ' + word : word;
    }
    out.push(line);
  }
  return out;
}

function panel(x, y, w, h, border = '#fff', fill = '#000') {
  ctx.fillStyle = border; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#000'; ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
  ctx.fillStyle = border; ctx.fillRect(x + 5, y + 5, w - 10, h - 10);
  ctx.fillStyle = fill; ctx.fillRect(x + 6, y + 6, w - 12, h - 12);
  ctx.fillStyle = '#000';
  for (const [cx, cy] of [[x, y], [x + w - 3, y], [x, y + h - 3], [x + w - 3, y + h - 3]]) ctx.fillRect(cx, cy, 3, 3);
}

const heartShape = ['.##...##.', '####.####', '#########', '#########', '.#######.', '..#####..', '...###...', '....#....'];
function drawHeart(x, y, color = '#ff1744', s = 2) {
  ctx.fillStyle = color;
  heartShape.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row[i] === '#') ctx.fillRect(Math.round(x + (i - 4.5) * s), Math.round(y + (j - 4) * s), s, s);
  });
}

/* ---------- input ---------- */
const Input = {
  held: {}, hit: {}, pointer: null, hover: null, drag: { x: 0, y: 0 }, axis: { x: 0, y: 0 }, dirs: {},
  press(k) { if (!this.held[k]) this.hit[k] = true; this.held[k] = true; },
  release(k) { this.held[k] = false; },
  endFrame() { this.hit = {}; this.pointer = this.hover = null; this.drag.x = this.drag.y = 0; },
  clear() { this.held = {}; this.dirs = {}; this.axis.x = this.axis.y = 0; this.endFrame(); },
  // analog stick (-1..1): moves the soul by amount, and presses directions for the menus
  stick(x, y) {
    let m = Math.hypot(x, y);
    if (m < 0.22) x = y = m = 0; // dead zone
    else if (m > 1) { x /= m; y /= m; }
    this.axis.x = x; this.axis.y = y;
    const want = { left: x < -0.55, right: x > 0.55, up: y < -0.55, down: y > 0.55 };
    for (const k in want) if (want[k] !== !!this.dirs[k]) { this.dirs[k] = want[k]; if (want[k]) this.hit[k] = true; }
  }
};
const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  KeyZ: 'ok', Enter: 'ok', Space: 'ok', KeyX: 'back', Backspace: 'back', ShiftLeft: 'focus', ShiftRight: 'focus', KeyP: 'pause', Escape: 'pause'
};
addEventListener('keydown', e => {
  const k = KEYMAP[e.code];
  if (!k) return;
  e.preventDefault();
  if (!e.repeat) Input.press(k);
});
addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (k) { e.preventDefault(); Input.release(k); } });
addEventListener('blur', () => Input.clear());

let lastTouch = null;
function canvasPos(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
cv.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') { desktop(); if (e.button === 2) { Input.press('back'); Input.press('focus'); } if (e.button !== 0) return; }
  Input.pointer = lastTouch = canvasPos(e);
  cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') Input.hover = canvasPos(e);
  if (!lastTouch) return;
  const p = canvasPos(e);
  Input.drag.x += p.x - lastTouch.x; Input.drag.y += p.y - lastTouch.y; // drag to steer the soul
  lastTouch = p;
});
for (const ev of ['pointerup', 'pointercancel']) cv.addEventListener(ev, () => { lastTouch = null; });

/* ---------- desktop: right click = back / slow, F = fullscreen ---------- */
cv.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mouseup', e => { if (e.button === 2) { Input.release('back'); Input.release('focus'); } });
function desktop() { if (document.body.classList.contains('touch')) { document.body.classList.remove('touch'); fit(); } }
function toggleFullscreen() {
  const el = document.documentElement;
  const done = document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen && el.requestFullscreen();
  if (done) done.catch(() => {}); // the browser may refuse; the game just stays windowed
}
addEventListener('keydown', e => {
  if (KEYMAP[e.code]) desktop();
  if (e.code === 'KeyF' && !e.repeat && !e.ctrlKey && !e.metaKey) toggleFullscreen();
});

document.querySelectorAll('#pad button').forEach(b => {
  const k = b.dataset.k;
  b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('on'); Input.press(k); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, () => { b.classList.remove('on'); Input.release(k); });
});

/* ---------- on-screen joystick ---------- */
const stickEl = document.getElementById('stick'), knob = document.getElementById('knob');
let stickId = null;
function moveStick(e) {
  const r = stickEl.getBoundingClientRect(), reach = r.width * 0.34;
  let x = (e.clientX - r.left - r.width / 2) / reach, y = (e.clientY - r.top - r.height / 2) / reach;
  const m = Math.hypot(x, y);
  if (m > 1) { x /= m; y /= m; }
  knob.style.transform = `translate(${x * reach}px,${y * reach}px)`;
  Input.stick(x, y);
}
stickEl.addEventListener('pointerdown', e => { e.preventDefault(); stickId = e.pointerId; stickEl.setPointerCapture(stickId); moveStick(e); });
stickEl.addEventListener('pointermove', e => { if (e.pointerId === stickId) moveStick(e); });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) stickEl.addEventListener(ev, e => {
  if (e.pointerId !== stickId) return;
  stickId = null; knob.style.transform = ''; Input.stick(0, 0);
});

/* ---------- physical controllers (Gamepad API) ---------- */
const PADMAP = { 0: 'ok', 1: 'back', 2: 'focus', 4: 'focus', 5: 'focus', 9: 'pause', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const padHeld = {};
let padStick = false, padBlocked = false;
function readPad() {
  if (padBlocked || !navigator.getGamepads) return null;
  // embedded pages can forbid controllers; the call then throws, so stop asking
  try { return [...navigator.getGamepads()].find(Boolean); } catch { padBlocked = true; return null; }
}
function pollGamepad() {
  const pad = readPad();
  const now = {};
  if (pad) for (const i in PADMAP) if (pad.buttons[i] && pad.buttons[i].pressed) now[PADMAP[i]] = true;
  for (const k of new Set(Object.values(PADMAP))) {
    if (!!now[k] === !!padHeld[k]) continue; // only report changes, so keys and touch are left alone
    padHeld[k] = !!now[k];
    if (now[k]) { Input.press(k); Sound.init(); } else Input.release(k);
  }
  const x = pad ? pad.axes[0] || 0 : 0, y = pad ? pad.axes[1] || 0 : 0;
  if (Math.hypot(x, y) >= 0.22) { padStick = true; Input.stick(x, y); }
  else if (padStick) { padStick = false; Input.stick(0, 0); }
}

function fit() {
  const padH = document.body.classList.contains('touch') && innerHeight > innerWidth ? 150 : 0;
  let s = Math.min(innerWidth / W, (innerHeight - padH) / H);
  const dpr = devicePixelRatio || 1, whole = Math.floor(s * dpr) / dpr;
  if (whole >= s * 0.85) s = whole; // whole-number pixel scaling keeps the art even, when it costs little size
  cv.style.width = Math.floor(W * s) + 'px';
  cv.style.height = Math.floor(H * s) + 'px';
}
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
addEventListener('touchstart', () => { document.body.classList.add('touch'); fit(); }, { once: true, passive: true });
addEventListener('resize', fit);
fit();
