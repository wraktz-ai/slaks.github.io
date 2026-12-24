// Steering and pedals from touch, tilt, keyboard or gamepad, blended into one set of controls.
import { clamp } from './util.js';
import { h, icon } from './dom.js';

const PEDALS = ['gas', 'brake', 'hand', 'nos'], NEAR = 26, OPEN = new Set(['meet', 'roam']); // OPEN: places to stop and stand, so the car never drives off by itself

// ---------- the buttons on the glass ----------
// Builds them for a kind of race: { el, knob, wheel, nos }
export function pads(o, kind, bike) {
  const b = (c, label, ic, t) => h('div.k.k-' + c, { 'data-c': c, role: 'button', 'aria-label': label }, icon(ic), t ? h('span', t) : null), L = h('div.side.s-l'), R = h('div.side.s-r'), out = { nos: b('nos', 'Nitro', 'nitro') }, el = out.el = h('div.ctl' + (kind === 'drag' ? '.drag' : '') + (o.side ? '.flip' : ''), L, R);
  if (kind === 'drag') { L.append(b('up', 'Launch and shift up', 'up', 'SHIFT')); R.append(h('div.drv', h('div.col', out.nos), h('div.row', o.autogas ? null : b('gas', 'Gas', 'pedal', 'GAS')))); }
  else {
    if (o.steer === 'pads') L.append(b('left', 'Steer left', 'left'), b('right', 'Steer right', 'right')); else if (o.steer === 'stick') L.append(h('div.stick', { 'data-c': 'stick', 'aria-label': 'Steering slider' }, h('i', icon('left')), out.knob = h('b'), h('i', icon('right')))); else if (o.steer === 'wheel') L.append(out.wheel = h('div.wheel', { 'data-c': 'wheel', 'aria-label': 'Steering wheel' }, icon('wheel')));
    if (o.manual) R.append(h('div.shift', b('down', 'Shift down', 'minus'), b('up', 'Shift up', 'plus'))); R.append(h('div.drv', h('div.col', out.nos, b('hand', bike ? 'Wheelie' : 'Handbrake', bike ? 'up' : 'hand')), h('div.row', b('brake', 'Brake', 'pedal', 'BRAKE'), o.autogas && !OPEN.has(kind) ? null : b('gas', 'Gas', 'pedal', 'GAS'))));
  }
  el.style.setProperty('--see', o.see); return out;
}
// Each player's own arrangement is kept per direction of the phone. A button's entry is [right, down, size], in shares of the screen.
export const plan = (o, kind) => (innerWidth > innerHeight ? 'l' : 'p') + (o.side ? 'f' : '') + (kind === 'drag' ? 'd' : '');
export function arrangePads(el, o, kind) {
  const m = o.lay?.[plan(o, kind)] ?? {}, W = innerWidth, H = innerHeight; el.style.setProperty('--ks', o.size);
  for (const k of el.querySelectorAll('[data-c]')) {
    const [x = 0, y = 0, s = 1] = m[k.dataset.c] ?? []; k.style.scale = s === 1 ? '' : s; k.style.translate = x || y ? `${(x * W).toFixed(1)}px ${(y * H).toFixed(1)}px` : ''; if (!x && !y && s === 1) continue;
    // a plan made on another screen must not push a button off this one
    const r = k.getBoundingClientRect(); if (!r.width) continue; const dx = r.left < 0 ? -r.left : r.right > W ? W - r.right : 0, dy = r.top < 0 ? -r.top : r.bottom > H ? H - r.bottom : 0; if (dx || dy) k.style.translate = `${(x * W + dx).toFixed(1)}px ${(y * H + dy).toFixed(1)}px`;
  }
}

export class Input {
  constructor(opt) {
    this.opt = opt; this.steer = 0; this.gas = this.brake = this.hand = this.nos = 0; this.keys = new Set(); this.ptr = new Map(); this.on = {}; this.tiltV = 0; this.look = { x: 0, y: 0, held: false }; this.pad = {}; this.touch = matchMedia('(pointer: coarse)').matches; this.wheelA = 0; this.live = false; this.root = h('div.ctl-r'); this.build();
    const L = (t, e, f, o) => t.addEventListener(e, f, o); this.kd = (e) => { if (!this.live || e.metaKey || e.ctrlKey || e.altKey) return; const k = e.code; if (/^(Arrow|Space)/.test(k)) e.preventDefault(); if (e.repeat) return; this.keys.add(k); const m = { KeyC: 'camera', KeyR: 'reset', Escape: 'pause', KeyP: 'pause', KeyE: 'up', KeyQ: 'down', ...(this.kind === 'drag' ? { Space: 'up', ArrowRight: 'up', Enter: 'up' } : this.kind === 'roam' ? { KeyM: 'map', KeyT: 'traffic', KeyG: 'grip', KeyF: 'act', Enter: 'act' } : null) }[k]; if (m) this.on[m]?.(); if (k === 'Escape') e.stopImmediatePropagation(); this.used('keys'); }; this.ku = (e) => this.keys.delete(e.code); L(window, 'keydown', this.kd); L(window, 'keyup', this.ku); L(window, 'blur', () => { this.keys.clear(); this.ptr.clear(); this.paint(); });
    const R = this.root; L(R, 'pointerdown', (e) => this.down(e)); L(R, 'pointermove', (e) => this.move(e)); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) L(R, t, (e) => this.up(e)); L(R, 'contextmenu', (e) => e.preventDefault()); L(R, 'touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    // How far the right edge of the screen dips below level. It holds for a phone flat on a table, upright or overhead.
    this.ori = (e) => { const a = screen.orientation?.angle ?? window.orientation ?? 0; if (e.beta == null || e.gamma == null) return; const r = Math.PI / 180, y = Math.sin(e.beta * r), x = Math.cos(e.beta * r) * Math.sin(e.gamma * r); this.tiltV = Math.asin(clamp(a === 90 ? y : a === -90 || a === 270 ? -y : a === 180 ? -x : x, -1, 1)) / r; };
    if (self === top) L(window, 'deviceorientation', (e) => this.opt.steer === 'tilt' && this.ori(e));
  }
  used(k) { const t = k === 'touch'; if (this.touch === t) return; this.touch = t; this.el.classList.toggle('off', !t); }
  // iOS asks for permission before it shares tilt, and only from a tap.
  // Other browsers may have the event but no sensor, so wait for a real reading. Framed pages never get one.
  static async askTilt() { try { const D = window.DeviceOrientationEvent; if (!D || self !== top) return false; if (D.requestPermission && (await D.requestPermission()) !== 'granted') return false; return await new Promise((ok) => { const f = (e) => { if (e.beta == null) return; end(true); }, end = (v) => { clearTimeout(t); removeEventListener('deviceorientation', f); ok(v); }, t = setTimeout(end, 900, false); addEventListener('deviceorientation', f); }); } catch { return false; } }

  build() { const p = pads(this.opt, this.kind, this.bike); this.el = p.el; this.knob = p.knob; this.wheel = p.wheel; this.nosEl = p.nos; this.nosEl.hidden = !this.nosOn; this.el.classList.toggle('off', !this.touch); this.root.replaceChildren(this.el); this.layout(); }
  layout() { arrangePads(this.el, this.opt, this.kind); }
  showNos(on) { this.nosOn = on; this.nosEl.hidden = !on; }
  // The closest button within reach of a finger. Thumbs miss, and the slanted corners would swallow taps.
  hit(x, y, group, reach = 14) {
    let best = null, d0 = reach; for (const k of this.el.querySelectorAll('[data-c]')) { const c = k.dataset.c; if (k.hidden || (group && !group.includes(c))) continue; const r = k.getBoundingClientRect(); if (!r.width) continue; const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)), mid = Math.hypot(x - (r.left + r.right) / 2, y - (r.top + r.bottom) / 2) * 0.001; if (d + mid < d0) { d0 = d + mid; best = k; } } return best;
  }
  down(e) {
    this.used('touch'); const x = e.clientX, y = e.clientY, k = this.hit(x, y, null, NEAR), o = this.opt; try { this.root.setPointerCapture(e.pointerId); } catch {}
    let c = k?.dataset.c ?? 'look'; const p = { x, y, x0: x }, r = k?.getBoundingClientRect(); if (c === 'up' || c === 'down') this.on[c]?.();
    // The slider works from wherever the thumb lands on its half of the screen.
    if (c === 'look' && o.steer === 'stick' && this.kind !== 'drag' && y > innerHeight * 0.3 && (o.side ? x > innerWidth * 0.55 : x < innerWidth * 0.45)) { c = 'stick'; p.w = this.knob.parentNode.getBoundingClientRect().width * 0.36; } else if (c === 'stick') { p.x0 = r.left + r.width / 2; p.w = r.width * 0.36; }
    if (c === 'wheel') { p.cx = r.left + r.width / 2; p.cy = r.top + r.height / 2; p.a = Math.atan2(y - p.cy, x - p.cx); } p.c = p.from = c; this.ptr.set(e.pointerId, p); if (o.buzz && c !== 'look' && c !== 'stick' && c !== 'wheel') navigator.vibrate?.(8); this.paint();
  }
  move(e) {
    const p = this.ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; const to = (g) => this.hit(p.x, p.y, g)?.dataset.c ?? p.c;
    if (p.c === 'left' || p.c === 'right') p.c = to(['left', 'right']); else if (PEDALS.includes(p.c)) p.c = to(PEDALS); else if (p.c === 'wheel') { const a = Math.atan2(p.y - p.cy, p.x - p.cx); let d = a - p.a; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; p.a = a; this.wheelA = clamp(this.wheelA + d, -2.1, 2.1); } else if (p.c === 'look') { this.look.x += dx; this.look.y += dy; }
    this.paint();
  }
  up(e) { if (this.ptr.delete(e.pointerId)) this.paint(); }
  // A thumb that slides from the gas to the handbrake or the nitro keeps the gas down.
  has(c) { for (const p of this.ptr.values()) if (p.c === c || (c === 'gas' && p.from === 'gas' && (p.c === 'hand' || p.c === 'nos'))) return true; return false; }
  paint() { for (const k of this.el.querySelectorAll('.k')) k.classList.toggle('on', this.has(k.dataset.c)); this.look.held = this.has('look'); }

  // + steer = left, like the physics.
  read(dt) {
    const K = (...a) => a.some((k) => this.keys.has(k)), o = this.opt; let dig = (K('ArrowLeft', 'KeyA') || this.has('left') ? 1 : 0) - (K('ArrowRight', 'KeyD') || this.has('right') ? 1 : 0), ana = null; let nos = K('ShiftLeft', 'ShiftRight', 'KeyN') || this.has('nos') ? 1 : 0, gas = K('ArrowUp', 'KeyW') || this.has('gas') || (nos && this.nosOn) ? 1 : 0, brake = K('ArrowDown', 'KeyS') || this.has('brake') ? 1 : 0, hand = K('Space') || this.has('hand') ? 1 : 0;
    for (const p of this.ptr.values()) if (p.c === 'stick') ana = -clamp((p.x - p.x0) / p.w, -1, 1);
    if (o.steer === 'wheel') { if (!this.has('wheel')) this.wheelA *= Math.exp(-9 * dt); if (Math.abs(this.wheelA) > 0.01 || this.has('wheel')) ana = -clamp(this.wheelA / 1.9, -1, 1); if (this.wheel) this.wheel.firstChild.style.transform = `rotate(${this.wheelA}rad)`; }
    if (o.steer === 'tilt' && this.touch) { const v = this.tiltV * (o.tilt ?? 1), d = Math.abs(v) < 1.5 ? 0 : (Math.abs(v) - 1.5) * Math.sign(v); ana = -clamp(d / 21, -1, 1); }
    const g = navigator.getGamepads ? [...navigator.getGamepads()].find((q) => q && q.connected && q.mapping === 'standard') : null;
    if (g) { const x = g.axes[0], B = (i) => g.buttons[i]?.value ?? 0; if (Math.abs(x) > 0.12) { ana = -Math.sign(x) * Math.pow((Math.abs(x) - 0.12) / 0.88, 1.3); this.used('pad'); } if (B(7) > 0.05) { gas = Math.max(gas, B(7)); this.used('pad'); } if (B(6) > 0.05) brake = Math.max(brake, B(6)); if (B(0) > 0.5) hand = 1; if (B(2) > 0.5) nos = 1; for (const [i, m] of [[3, 'camera'], [9, 'pause'], [5, 'up'], [4, 'down'], [8, 'reset'], ...(this.kind === 'drag' ? [[0, 'up']] : [])]) { const v = B(i) > 0.5; if (v && !this.pad[i]) this.on[m]?.(); this.pad[i] = v; } }
    // triggers, sticks and hands of a headset
    const X = this.xr; if (X) { if (X.steer != null) { ana = X.steer; dig = 0; } gas = Math.max(gas, X.gas); brake = Math.max(brake, X.brake); hand = Math.max(hand, X.hand); nos = Math.max(nos, X.nos); if (X.nos && this.nosOn) gas = 1; }
    if (ana != null && !dig) { const r = 14 * dt; this.steer += clamp(ana - this.steer, -r, r); } else { const same = dig * this.steer >= 0, r = (dig ? (same ? 3.9 : 8) : 6.5) * dt; this.steer += clamp(dig - this.steer, -r, r); }
    if (this.knob) this.knob.style.transform = `translateX(${(-this.steer * 100).toFixed(1)}%)`;
    if (o.autogas && !OPEN.has(this.kind) && !brake) gas = 1; const ramp = (a, b, u, d) => a + clamp(b - a, -d * dt, u * dt); this.gas = ramp(this.gas, gas, 9, 14); this.brake = ramp(this.brake, brake, 7, 14); this.hand = hand; this.nos = nos; this.raw = { gas, brake }; return this;
  }
  clear() { this.keys.clear(); this.ptr.clear(); this.steer = this.gas = this.brake = this.hand = this.nos = this.wheelA = 0; this.look.x = this.look.y = 0; this.paint(); }
}
