// Screen switching, loading page, dialogs and touch gestures on the garage view.
import { h, icon, modal, paint, set } from './dom.js';
import { btn, iconBtn, trackMap } from './widgets.js';
import { trackById } from './tracks.js';
import { KINDS, EVENT } from './career.js';
import { store, CAR } from './store.js';
import { money } from './util.js';
import * as MAIN from './screens.js';
import { tuneScreen } from './tune.js';
import { paintScreen } from './editor.js';
import { arrange } from './arrange.js';
import { meet } from './lobby.js';
import { account } from './member.js';
/*web*//*app import { doc } from './pages.js'; end*/
import { roam, map } from './roampage.js';
import { moto } from './moto.js';

const SCREENS = { ...MAIN, tune: tuneScreen, paint: paintScreen, arrange, meet, roam, map, moto, account/*web*//*app , doc end*/ };
const TIPS = ['Best tune in the tuning shop sets up your car at one press.', 'Tap the handbrake as you turn in. It kicks the tail out.', 'Steer into the slide and stay on the gas. The car will hold the angle.', 'Long slides build the chain. Links between corners keep it alive.', 'Brush the yellow poles for clipping points.', 'Swing from one side to the other for a switch bonus.', 'Riding close to the wall pays. Hitting it does not.', 'In a tandem chase, copy the angle of the car ahead and stay on its door.', 'Drag anywhere on the road view to look around the car.', 'A steering angle kit is the cheapest way to hold bigger slides.', 'Two or three laps of the park pay for your first set of tyres.', 'Lift off the gas to tighten your line. Add gas to widen it.', 'A diff makes the rear wheels spin together. Slides start sooner.'];

const LABTIPS = ['Slow time down with the clock button and watch the metal fold.', 'Crash speed counts double: at twice the speed there is four times the energy.', 'Half a wall is worse than a whole one. Only one side of the car takes the blow.', 'Drag the picture to look around the wreck.'];
const MEETTIPS = ['Park tidily in a free bay and people come to look at your car.', 'Hold the brake and floor it to light up the tyres on the spot.', 'Handbrake up and gas: the whole lot hears your engine.', 'Stop next to a car to look at it, give respect or ask for a race.', 'The skid pad at the far end is there to be used.', 'The crowd gets tired of the same trick. Park up for a while and come back.', 'Regulars never turn down a race.'];
const ROAMTIPS = ['Tap the little map to open the big one. Pick a place and follow the blue line.', 'Traffic can be turned off, or up to rush hour, on the pause page.', 'Grip or Drift: one button changes how the car handles, even while you drive.', 'Pass close to other cars at speed for near-miss points.', 'Speed traps, drift zones, jumps and street races each pay for three stars.', 'Twenty-four red dolls are hidden around the bay. Some hang in the air.', 'Stop in a red ring to start a street race. The traffic clears off for it.', 'Take a ramp straight and level. Sideways landings end the jump.', 'Swimming is not a good idea, but the car comes back dry.', 'The reset button puts you back on the nearest road, in a car that is whole again.', 'Everything bends out here: your car, the traffic and the police.', 'A wrecked police car is out of the chase. So are you, if it is yours.'];
const DRAGTIPS = ['Warm tyres grip best between 84 and 106 degrees.', 'Too many revs on the line and the tyres spin. Too few and the engine bogs down.', 'Watch the last amber. The green comes half a second later.', 'On a pro tree all three ambers light at once. Green follows in four tenths.', 'The needle climbs fastest in first gear. Be ready early.', 'Save the nitro for second gear, when the tyres can take it.', 'Tyres and weight win the first 60 feet. Power wins the rest.'];
const BIKETIPS = ['Hold the arrow button and the gas for a wheelie. Ease off before you go over.', 'The arrow button and the brake lift the back wheel for a stoppie.', 'In the air the arrow button turns you over. Land with both wheels down.', 'A motorcycle needs a moment to tip in. Start the bend a little early.', 'Brake upright, then lean. A leaning tyre has little grip left for the brakes.', 'Better tyres let you lean further, and that is worth more than power.', 'Gas in the middle of a bend pushes you wide. Wait until you see the way out.', 'Fallen off? The rider is back on after a moment.', 'Knee down in a long bend builds the stunt chain as well as any wheelie.', 'A motocrosser hardly slows down on dirt and grass.'];
export class UI {
  constructor(app) {
    this.app = app; this.root = document.getElementById('ui'); this.cur = null; this.stack = []; this.live = h('div.toasts', { role: 'status', 'aria-live': 'polite' }); document.body.append(this.live);
    this.root.addEventListener('click', (e) => { const b = e.target.closest('button,[role=switch]'); if (!b || b.disabled) return; const k = b.dataset.snd; if (k !== 'none') app.snd.ui(k ?? 'tap'); });
    addEventListener('keydown', (e) => { if (e.key !== 'Escape' || document.querySelector('dialog[open]') || (app.session && !app.held)) return; if (e.target.matches?.('input[type=text]')) { e.target.blur(); return; } if (this.cur) { e.preventDefault(); this.back(); } }); this.gestures();
  }
  get solid() { return !!this.cur?.solid; }
  // Opens a screen. fresh clears the way back.
  go(name, arg = {}, fresh = false) {
    if (this.cur?.leave?.() === false) return; if (fresh) this.stack = []; else if (this.cur && !this.cur.transient) this.stack.push([this.cur.name, this.cur.keep?.() ?? this.cur.arg]); if (name === 'paint') this.app.snd.ui('can'); if (name !== 'home') this.app.guard?.(); this.mount(name, arg);
  }
  mount(name, arg) {
    const s = SCREENS[name](this, arg); s.name = name; s.arg = arg; this.cur = s; s.el.classList.add('screen', 's-' + name); this.root.replaceChildren(s.el); this.root.className = s.solid ? 'solid' : ''; if (s.shot && !this.app.session) this.app.stage.focus(s.shot); this.layout(); this.app.dirty = true; const f = s.el.querySelector('[autofocus]'); f?.focus?.({ preventScroll: true }); s.shown?.();
  }
  back() {
    const c = this.cur; if (!c) return; if (c.back) { if (c.back() !== true) return; } if (c.leave?.() === false) return; const p = this.stack.pop(); this.app.snd.ui('back'); this.cur = null; if (p) this.mount(p[0], p[1]); else if (!this.app.session) this.mount('home', {});
  }
  refresh(arg) { const c = this.cur, top = c.el.querySelector('.scroll')?.scrollTop; this.mount(c.name, arg ?? c.keep?.() ?? c.arg); const s = this.cur.el.querySelector('.scroll'); if (s && top) s.scrollTop = top; }
  driving() { this.cur = null; this.stack = []; this.root.replaceChildren(); this.root.className = 'drive'; document.activeElement?.blur?.(); }
  // Tells the garage camera which part of the window is free.
  layout() {
    const a = this.app; if (!a.stage || !this.cur || this.cur.solid) return; const W = innerWidth, H = innerHeight, land = W > H, s = this.cur.el.querySelector('.sheet')?.getBoundingClientRect(), i = { l: 0, t: land ? 44 : 60, r: 0, b: 0 }; const n = this.cur.el.querySelector('.info')?.getBoundingClientRect(); if (s && s.width) { if (land) i.r = W - s.left - 14; else i.b = H - s.top - 8; } if (n && n.height) { if (land) { i.b = H - n.top - 6; i.t = 16; } else i.t = n.bottom - 6; } const o = this.cur.inset?.(land, W, H); a.stage.inset({ ...i, ...o });
  }
  bar(title, o = {}) { this.cashEl = h('span.cash', store.opt.sandbox ? 'Sandbox' : money(store.cash)); return h('header.bar', iconBtn('back', 'Back', () => this.back(), { kind: 'bk', snd: 'none' }), h('h1', title), h('div.bar-r', o.right ?? null, o.cash === false ? null : this.cashEl)); }
  money() { if (this.cashEl) { set(this.cashEl, store.opt.sandbox ? 'Sandbox' : money(store.cash)); this.cashEl.classList.remove('bump'); void this.cashEl.offsetWidth; this.cashEl.classList.add('bump'); } }
  toast(t, k = '') { const e = h('div.toast' + (k ? '.' + k : ''), t); this.live.append(e); while (this.live.children.length > 2) this.live.firstChild.remove(); setTimeout(() => e.classList.add('out'), 2400); setTimeout(() => e.remove(), 2800); }
  // A car is still on its way into the garage.
  busy(b) { this.wait ??= h('div.wait', { 'aria-hidden': 'true' }, h('i'), 'Rolling it in'); if (b) { this.wait.style.top = `${(this.app.stage.inN?.t ?? 50) + 12}px`; document.body.append(this.wait); } else this.wait.remove(); }
  // Asks a question in the page and resolves to the chosen value, or null.
  ask({ title, text, body, yes = 'OK', no = 'Cancel', kind = 'red' }) {
    return new Promise((res) => { const end = (v) => { d.close(); d.remove(); res(v); }, d = h('dialog.dlg', h('h2', title), text ? h('p', text) : null, body, h('div.dlg-b', no ? btn(no, () => end(null), { kind: 'line', snd: 'back' }) : null, btn(yes, () => end(true), { kind }))); d.addEventListener('cancel', (e) => { e.preventDefault(); end(null); }); d.addEventListener('click', (e) => { if (e.target === d) end(null); else if (e.target.closest('button')) this.app.snd.ui('tap'); }); modal(d); });
  }
  /*web*/// A newer version has arrived. The title screen has the button for it, the other menu pages mention it.
  fresh() { const c = this.cur; if (c?.fresh) c.fresh(); else if (c && !this.app.session && !this.app.loading) this.toast('A new version is ready. Update on the title screen.', 'good'); }
  /*end*/  // A new song has started, or the radio has stopped.
  song(s) { for (const e of document.querySelectorAll('.song')) e.put?.(s); const a = this.app; if (!s || !a.session || a.held || a.loading) return; this.air?.remove(); const e = this.air = h('div.h-song', icon('note'), h('span', h('b', s.title), s.artist ? h('small', s.artist) : null)); a.hudRoot.append(e); setTimeout(() => e.remove(), 5000); }
  broke(n) { this.app.snd.ui('no'); this.toast(`You need ${money(n - store.cash)} more. Race for it, or sell a car.`, 'bad'); }

  // ---------- on the road ----------
  pauseButtons() { const a = this.app, b = (n, l, f) => { const e = iconBtn(n, l, f); e.addEventListener('pointerdown', (x) => x.stopPropagation()); return e; }; const m = a.session?.cfg.mode, r = m === 'drag' ? null : b('reset', m === 'lab' ? 'Set the test up again' : 'Put the car back on the road', () => a.input.on.reset()); r?.classList.add('fix'); return h('div.h-tr', m === 'lab' ? a.session.hud.clock : null, r, b('cam', 'Change camera', () => a.camera()), b('pause', 'Pause', () => a.pause())); }
  loader(cfg) {
    const t = trackById[cfg.track], e = cfg.event ? EVENT[cfg.event] : null, bar = h('i'), msg = h('p.ld-m'), k = KINDS[cfg.mode], line = cfg.rivals?.find((r) => r.line)?.line, foot = h('div.ld-b', h('div.ld-bar', bar), msg); let late = 0, quit; this.cur = { solid: true, el: h('div'), name: 'load' }; this.root.className = 'solid';
    this.root.replaceChildren(h('div.ld', h('div.ld-map', trackMap(cfg.track, cfg.rev)), h('div.ld-t', h('p.ld-k', e ? `${e.series.name}: ${e.name}` : k.name), h('h1', t.name), h('p.ld-p', `${t.place}${cfg.rev ? ', reversed' : ''}`), h('p.ld-tip', line ? `“${line}”` : ((T) => T[Math.floor(Math.random() * T.length)])(cfg.mode === 'drag' ? DRAGTIPS : cfg.mode === 'meet' ? MEETTIPS : cfg.mode === 'lab' ? LABTIPS : CAR[cfg.car ?? store.d.cur].bike && (cfg.mode !== 'roam' || Math.random() < 0.5) ? BIKETIPS : cfg.mode === 'roam' ? ROAMTIPS : TIPS), line ? h('small', cfg.rivals.find((r) => r.line).name) : null)), foot));
    // On a poor connection the page says so and offers a way out; the back button always works.
    const step = async (p, m) => { if (step.off) throw new Error('stopped'); clearTimeout(late); late = setTimeout(() => { set(msg, /*web*/'Slow connection. Still trying.'/*app 'Still loading.' end*/); if (foot.children.length < 3) foot.append(btn('Go back', quit, { kind: 'line', icon: 'back' })); }, 10000); bar.style.transform = `translateX(${(p * 100 - 100).toFixed(1)}%)`; if (m) set(msg, m); await paint(); };
    step.gone = new Promise((_, no) => { step.quit = quit = () => { step.off = true; no(new Error('stopped')); }; }); step.gone.catch(() => {}); step.end = () => clearTimeout(late); return step;
  }

  // ---------- gestures on the 3D view ----------
  gestures() {
    const c = this.app.canvas, P = new Map(); let pin = 0, ang = 0, own = false; const two = () => { const [a, b] = [...P.values()]; return [Math.hypot(a.x - b.x, a.y - b.y), Math.atan2(b.y - a.y, b.x - a.x), (a.x + b.x) / 2, (a.y + b.y) / 2]; };
    c.addEventListener('pointerdown', (e) => { if (this.app.session || !this.cur) return; if (document.activeElement?.matches?.('input')) document.activeElement.blur(); try { c.setPointerCapture(e.pointerId); } catch {} P.set(e.pointerId, { x: e.clientX, y: e.clientY }); const T = this.cur.touch; if (P.size === 1) own = !!T?.down?.(e.clientX, e.clientY); if (P.size === 2) { [pin, ang] = two(); T?.two?.(own); } });
    c.addEventListener('pointermove', (e) => { const p = P.get(e.pointerId); if (!p) { return; } const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; const T = this.cur?.touch; if (P.size === 1) { if (own) T?.move?.(p.x, p.y); else this.app.stage.drag(dx, dy); } else if (P.size === 2) { const [d, a] = two(); let da = a - ang; if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2; if (!T?.pinch?.(d / Math.max(1, pin), da)) this.app.stage.zoom(d / Math.max(1, pin)); pin = d; ang = a; } });
    const up = (e) => { if (!P.delete(e.pointerId)) return; if (!P.size) { this.cur?.touch?.up?.(); own = false; } }; for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, up); c.addEventListener('wheel', (e) => { if (this.app.session || !this.cur) return; e.preventDefault(); const k = Math.exp(-e.deltaY * 0.0012); if (!this.cur.touch?.wheel?.(k, e)) this.app.stage.zoom(k); }, { passive: false }); c.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}
