// The game's pages inside a headset: a curved board to point at, a keyboard, and small panes with the race dials.
import * as THREE from '../vendor/three.module.min.js';
import { drawPage, late } from './page.js';
import { h, icon } from './dom.js';
import { clamp } from './util.js';

const RAD = Math.PI / 180, PEN = 71, CLICK = 'button,a,input,textarea,select,label,summary,[role=switch],[role=button]', ROUND = document.documentElement;
// Pixels come from the page as they are: no light, no tone curve, and see-through where the page is.
export const flat = (map, extra = {}) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, depthTest: extra.depth ?? true, side: THREE.DoubleSide, toneMapped: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  uniforms: { map: { value: map }, op: { value: 1 }, hot: { value: new THREE.Vector4(-1, -1, -1, -1) }, px: { value: new THREE.Vector2(1, 1) }, dn: { value: 0 } },
  vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }',
  fragmentShader: `varying vec2 vU; uniform sampler2D map; uniform float op, dn; uniform vec4 hot; uniform vec2 px;
void main(){ vec4 c = texture2D(map, vU); if (hot.z > hot.x) { vec2 a = (vU - hot.xy)/px, b = (hot.zw - vU)/px; float d = min(min(a.x, a.y), min(b.x, b.y)); if (d > -.5) { float e = 1. - smoothstep(2.6, 3.4, d); c.rgb = mix(c.rgb*(1. - .1*dn) + c.a*.05*(1. - dn), vec3(.878, .063, .173), e*smoothstep(-.5, .5, d)); c.a = max(c.a, e*smoothstep(-.5, .5, d)); } } gl_FragColor = c*op; }`,
});
export function sheet(w, h1, mips = true) { const c = document.createElement('canvas'); c.width = w; c.height = h1; const g = c.getContext('2d'), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true; t.generateMipmaps = mips; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.anisotropy = mips ? 4 : 1; return { c, g, t }; }

// ---------- the board ----------
export class Board {
  // R: how far away it stands. Its middle is straight ahead of its own frame, at the height of the eyes.
  constructor(vr) {
    this.vr = vr; this.R = 1.75; this.group = new THREE.Group(); this.group.visible = false; this.dirty = true; this.at = 0; this.cost = 12; this.ptr = null; this.roots = () => [document.getElementById('ui')]; this.skip = null; this.size();
    this.mesh.onBeforeRender = (r) => { if (this.vr.over) r.clearDepth(); };
    this.watch = new MutationObserver((L) => { for (const m of L) if (!m.target.closest || !m.target.closest('.vr-cover')) { this.dirty = true; return; } }); this.on = false; this.poke = () => { this.dirty = true; };
  }
  // Fits the board to the page's size: about fifteen page pixels to a degree, never wider than comfortable.
  size() {
    const W = innerWidth, H = innerHeight, k = Math.min(1.5, 2048 / Math.max(W, H)), deg = Math.min(0.068, 92 / W, 58 / H); if (this.W === W && this.H === H) return false; this.W = W; this.H = H; this.k = k; this.deg = deg; this.mesh?.geometry.dispose(); this.tex?.t.dispose(); const S = this.tex = sheet(Math.round(W * k), Math.round(H * k)), A = W * deg * RAD, y = H * deg * RAD * this.R / 2, n = 40, P = [], U = [], I = [];
    for (let i = 0; i <= n; i++) { const a = (i / n - 0.5) * A; for (const v of [0, 1]) { P.push(Math.sin(a) * this.R, (v * 2 - 1) * y, -Math.cos(a) * this.R); U.push(i / n, v); } if (i) { const b = i * 2; I.push(b - 2, b, b - 1, b - 1, b, b + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); if (!this.mesh) { this.mat = flat(S.t); this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 900; this.group.add(this.mesh); } else { this.mesh.geometry = g; this.mat.uniforms.map.value = S.t; } this.mat.uniforms.px.value.set(1 / W, 1 / H); this.dirty = true; return true;
  }
  listen(on) {
    if (on === this.on) return; this.on = on; if (on) { this.watch.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true }); addEventListener('scroll', this.poke, true); addEventListener('input', this.poke, true); addEventListener('change', this.poke, true); late.on = this.poke; } else { this.watch.disconnect(); removeEventListener('scroll', this.poke, true); removeEventListener('input', this.poke, true); removeEventListener('change', this.poke, true); late.on = null; }
  }
  // What the page is made of right now, from back to front.
  layers() { const D = [...document.querySelectorAll('dialog[open]')]; return [...this.roots(), ...(this.vr.app.ui?.wait ? [this.vr.app.ui.wait] : []), document.querySelector('.toasts'), ...D, this.keys?.el]; }
  // Draws the page again if something on it has changed. Never more than a quarter of the time goes into this.
  paint(now, force) {
    if (!this.group.visible && !force) return; this.size(); if (!this.dirty || (!force && now - this.at < Math.max(50, this.cost * 4))) return; this.dirty = false; this.at = now; const t = performance.now(); drawPage(this.tex.g, this.layers(), { w: this.W, h: this.H, k: this.k, skip: this.skip }); this.tex.t.needsUpdate = true; this.cost += (performance.now() - t - this.cost) * 0.3; if (this.ptr) this.hover(this.ptr);
  }
  show(on) { if (on && !this.group.visible) this.dirty = true; this.group.visible = on; if (!on) this.lose(); }

  // ---------- pointing ----------
  // Where a ray in world space meets the board: page pixels and distance. Beyond the edges the numbers simply run on.
  hit(o, d) {
    const M = this._m ??= new THREE.Matrix4(), a = this._a ??= new THREE.Vector3(), b = this._b ??= new THREE.Vector3(); M.copy(this.group.matrixWorld).invert(); a.copy(o).applyMatrix4(M); b.copy(d).transformDirection(M); const A = b.x * b.x + b.z * b.z, B = a.x * b.x + a.z * b.z, C = a.x * a.x + a.z * a.z - this.R * this.R, D = B * B - A * C; if (A < 1e-5 || D < 0) return null; const t = (-B + Math.sqrt(D)) / A; if (t <= 0) return null; const x = a.x + b.x * t, y = a.y + b.y * t, z = a.z + b.z * t, al = Math.atan2(x, -z); if (Math.abs(al) > 2.2) return null;
    const px = this.W / 2 + al / RAD / this.deg, py = this.H / 2 - y / this.R / RAD / this.deg; return { x: px, y: py, t, in: px >= 0 && px < this.W && py >= 0 && py < this.H };
  }
  // The page element under a point, or the 3D view behind the page.
  under(p) { if (!p?.in) return this.vr.app.canvas; const e = document.elementFromPoint(p.x, p.y); return !e || e === ROUND || e === document.body ? this.vr.app.canvas : e; }
  solid(p) { return !!p?.in && this.under(p) !== this.vr.app.canvas; }
  mark(e) { const u = this.mat.uniforms.hot.value, r = e?.isConnected && !e.disabled ? e.getBoundingClientRect() : null; if (r?.width) u.set(r.left / this.W, 1 - r.bottom / this.H, r.right / this.W, 1 - r.top / this.H); else u.set(-1, -1, -1, -1); }
  hover(p) { this.ptr = p; if (this.dn) return; const e = p?.in ? this.under(p).closest?.(CLICK) : null; if (e !== this.hot) { this.hot = e; if (e && !e.disabled) this.vr.feel(0.12, 8); } this.mark(e); }
  lose() { this.ptr = null; if (this.dn) this.up(null); this.hot = null; this.mark(null); }
  fire(e, type, p) { if (!e) return; const o = { bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y, pointerId: PEN, pointerType: 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }; e.dispatchEvent(type === 'click' ? new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y, view: window }) : new PointerEvent(type, o)); }
  scroller(e, dx, dy) { for (; e && e !== ROUND; e = e.parentElement) { const s = getComputedStyle(e); if (dy && e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(s.overflowY)) return e; if (dx && e.scrollWidth > e.clientWidth + 2 && /auto|scroll/.test(s.overflowX)) return e; } return null; }
  down(p) {
    if (!p) return; const e = this.under(p), b = e.closest?.(CLICK) ?? null; this.dn = { e, b, x: p.x, y: p.y, x0: p.x, y0: p.y, far: false }; this.mat.uniforms.dn.value = 1; if (b?.matches('input[type=range]')) { this.dn.range = b; this.slide(b, p.x); } this.fire(e, 'pointerdown', p); this.vr.feel(0.3, 14);
  }
  move(p) {
    if (!p) return; const D = this.dn; if (!D) { this.hover(p); return; } const dx = p.x - D.x, dy = p.y - D.y; D.x = p.x; D.y = p.y; if (D.range) { this.slide(D.range, p.x); return; } if (!D.far && Math.hypot(p.x - D.x0, p.y - D.y0) > 14) { D.far = true; if (D.e !== this.vr.app.canvas) D.sc = this.scroller(D.e, Math.abs(p.x - D.x0), Math.abs(p.y - D.y0)); if (D.sc) this.mark(null); } if (D.sc) { D.sc.scrollTop -= dy; D.sc.scrollLeft -= dx; } this.ptr = p; this.fire(D.e, 'pointermove', p);
  }
  up(p) {
    const D = this.dn; if (!D) return; this.dn = null; this.mat.uniforms.dn.value = 0; const q = p ?? { x: D.x, y: D.y, in: true }; if (D.range) { D.range.dispatchEvent(new Event('change', { bubbles: true })); return; } this.fire(D.e, 'pointerup', q); if (!p || D.sc || D.e === this.vr.app.canvas) return; const b = this.under(p).closest?.(CLICK); if (b && b === D.b) this.press(b, q); else if (!b && !D.b && D.e.tagName === 'DIALOG' && this.under(p) === D.e) this.fire(D.e, 'click', q); this.hover(p);
  }
  press(b, p) {
    if (b.disabled) return; const app = this.vr.app; if (b.tagName === 'A') { app.ui.toast('Links open outside VR.'); return; } const f = b.matches('input[type=file]') ? b : b.tagName === 'LABEL' ? b.querySelector('input[type=file]') : null; if (f) { app.ui.toast('Pick your pictures before you put the headset on.', 'bad'); return; } if (b.matches('textarea') || b.matches('input:not([type]),input[type=text],input[type=number]')) { if (!b.readOnly) (this.keys ??= new Keys(this)).open(b); return; } this.fire(b, 'click', p); this.dirty = true;
  }
  slide(b, x) { const r = b.getBoundingClientRect(), w = b.classList.contains('hsv') ? 16 : 20, a = +b.min || 0, z = b.max === '' ? 100 : +b.max, st = +b.step || 1, v = a + (z - a) * clamp((x - r.left - w / 2) / Math.max(1, r.width - w), 0, 1), s = String(+(a + Math.round((v - a) / st) * st).toFixed(6)); if (b.value === s) return; b.value = s; b.dispatchEvent(new Event('input', { bubbles: true })); }
  // The stick rolls whatever list the pointer is on.
  roll(d) { const e = this.scroller(this.ptr?.in ? this.under(this.ptr) : null, 1, 1) ?? this.first(); if (!e) return false; if (e.scrollHeight > e.clientHeight + 2) e.scrollTop += d; else e.scrollLeft += d; return true; }
  first() { const e = document.querySelector('dialog[open] .scroll') ?? this.roots().map((r) => r?.querySelector?.('.scroll')).find((s) => s && s.scrollHeight > s.clientHeight + 2); return e ?? null; }
  back() { if (this.keys?.on) { this.keys.close(true); return; } const d = [...document.querySelectorAll('dialog[open]')].pop(); if (d) { if (!d.dispatchEvent(new Event('cancel', { cancelable: true }))) return; d.close(); return; } this.vr.app.ui.back(); }
  dispose() { this.listen(false); this.keys?.close(false); this.keys?.el.remove(); this.mesh.geometry.dispose(); this.mat.dispose(); this.tex.t.dispose(); this.group.removeFromParent(); }
}

// ---------- typing ----------
class Keys {
  constructor(board) { this.board = board; this.el = h('div.vkb', { role: 'group', 'aria-label': 'Keyboard' }); this.out = h('b.vkb-t'); this.on = false; }
  open(input) {
    this.close(false); this.on = true; this.in = input; this.keep = input.value; const num = input.type === 'number' || input.inputMode === 'numeric', b = (t, f, c = '') => h('button' + c, { type: 'button', onclick: f }, t), row = (s) => h('div', [...s].map((c) => b(c, () => this.type(c))));
    this.el.replaceChildren(h('div.vkb-h', this.out, b(icon('x'), () => this.close(false)), b('Done', () => this.close(true), '.red')), ...(num ? ['123', '456', '789', '-0.'].map(row) : ['1234567890', 'QWERTYUIOP', "ASDFGHJKL'", 'ZXCVBNM-.#'].map(row)), h('div', b('Space', () => this.type(' '), '.wide'), b('Delete', () => { this.in.value = this.in.value.slice(0, -1); this.put(); }, '.wide'))); (document.querySelector('dialog[open]') ?? document.body).append(this.el); this.put();
  }
  type(c) { const i = this.in, m = i.maxLength > 0 ? i.maxLength : 99; if (i.value.length >= m) return; i.value += i.value && /[a-z]$/i.test(i.value) && i.autocapitalize !== 'characters' ? c.toLowerCase() : c; this.put(); }
  put() { this.out.textContent = this.in.value || ' '; this.in.dispatchEvent(new Event('input', { bubbles: true })); this.board.dirty = true; }
  close(ok) { if (!this.on) return; this.on = false; this.el.remove(); if (!ok) this.in.value = this.keep; this.in.dispatchEvent(new Event('input', { bubbles: true })); this.in.dispatchEvent(new Event('change', { bubbles: true })); this.board.dirty = true; }
}

// ---------- small panes ----------
// Shows one piece of the page on its own little sheet. `get` finds the piece, `deg` is the size of a page pixel in degrees.
export class Pane {
  constructor({ get, w = 512, h: hh = 256, k = 2, deg = 0.075, hz = 8, depth = true, pad = 6 }) { this.get = get; this.k = k; this.deg = deg; this.gap = 1000 / hz; this.pad = pad; this.s = sheet(w, hh, false); this.mat = flat(this.s.t, { depth }); this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat); this.mesh.renderOrder = 60; this.mesh.visible = false; this.at = 0; this.key = null; this.on = false; this.w = this.h = 0; }
  // Draws the piece if it is due. Returns true when it did, so that only one pane is drawn in a frame.
  paint(now) {
    const e = this.get(); if (!e || !e.isConnected) { this.on = false; return false; } if (now - this.at < this.gap) return false; const r = e.getBoundingClientRect(); this.on = r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden'; if (!this.on) return false; this.at = now;
    const c = this.s.c, p = this.pad, w = r.width + p * 2, h1 = r.height + p * 2, k = Math.min(this.k, c.width / w, c.height / h1); drawPage(this.s.g, [e], { x: r.left - p, y: r.top - p, w: c.width / k, h: c.height / k, k }); this.s.t.needsUpdate = true; this.w = w; this.h = h1; const u = w * k / c.width, v = h1 * k / c.height, U = this.mesh.geometry.attributes.uv; U.setXY(0, 0, 1); U.setXY(1, u, 1); U.setXY(2, 0, 1 - v); U.setXY(3, u, 1 - v); U.needsUpdate = true; return true;
  }
  // Hangs in the air: az and el in degrees from straight ahead, d metres away, turned towards the eyes at `o`.
  hang(o, yaw, az, el, d, s = 1, op = 1) { const m = this.mesh; m.visible = this.on && op > 0.01; if (!m.visible) return; const a = yaw - az * RAD, e = el * RAD, c = Math.cos(e); m.position.set(o.x - Math.sin(a) * c * d, o.y + Math.sin(e) * d, o.z - Math.cos(a) * c * d); m.rotation.set(e, a, 0, 'YXZ'); const q = this.deg * RAD * d * s; m.scale.set(this.w * q, this.h * q, 1); this.mat.uniforms.op.value = op; }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mat.dispose(); this.s.t.dispose(); }
}
