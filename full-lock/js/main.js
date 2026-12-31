// Starts everything and swaps between the garage and the road.
import * as THREE from '../vendor/three.module.min.js';
import { store, CAR } from './store.js';
/*web*/import { Cloud } from './cloud.js';/*app import { APP } from './edition.js'; end*/
import { Sound } from './audio.js';
import { Input } from './input.js';
import { Stage } from './stage.js';
import { Session, CAMS } from './session.js';
import { DragSession } from './dragrace.js';
import { MeetSession } from './meet.js';
import { LabSession } from './lab.js';
import { RoamSession } from './roam.js';
import { DragDuel, RaceDuel } from './duel.js';
import { Net } from './net.js';
import { UI } from './ui.js';
import { paint, wait } from './dom.js';
import { btn } from './widgets.js';
import { Account } from './account.js';
import { clash } from './member.js';
import { clamp, lerp, money } from './util.js';
/*web*/import { Offline } from './offline.js';/*end*/

const PRESET = {
  low: { id: 'low', pr: 1.25, aa: false, small: true, cheap: true, tex: 0.5, stageTex: 0.75, world: { shadows: false, shadowMap: 512, trees: 0.55, chunk: 2, std: false, sky: 2048, air: 0.5 }, fx: { smoke: 200, marks: 700, rate: 0.6 } },
  med: { id: 'med', pr: 1.6, aa: true, small: false, cheap: false, tex: 0.75, stageTex: 1, world: { shadows: true, shadowMap: 1024, trees: 0.8, chunk: 1.6, std: true, sky: 0, air: 0.8 }, fx: { smoke: 320, marks: 1200, rate: 0.85 } },
  high: { id: 'high', pr: 2, aa: true, small: false, cheap: false, tex: 1, stageTex: 1, world: { shadows: true, shadowMap: 2048, trees: 1, std: true, sky: 0, air: 1 }, fx: { smoke: 460, marks: 1800, rate: 1 } },
};
const FONTS = ["500 16px 'Saira'", "700 16px 'Saira'", "700 40px 'Saira Tall'", "italic 900 40px 'Barlow Condensed'", "700 40px 'Barlow Condensed'", "40px 'Racing Sans One'", "40px 'Permanent Marker'", "40px 'Black Ops One'", "40px 'Dela Gothic One'", "40px 'Anton'", "40px 'Monoton'", "40px 'Press Start 2P'"];

/*web*/// Whether a headset was used in this tab before: then the picture is made on the graphics chip the headset hangs on.
const xrBefore = () => { try { return !!sessionStorage.getItem('fl-xr'); } catch { return false; } };/*end*/

class App {
  constructor() {
    this.store = store; this.canvas = document.getElementById('gl'); this.hudRoot = document.getElementById('hud'); this.session = null; this.world = null; this.scale = 1; this.ft = 1 / 60; this.held = false; this.dirty = true;
    this.demoted = 0; this.q = PRESET[this.pickQuality()]; let r; const P = globalThis.WebGL2RenderingContext?.prototype, ask = P?.getContextAttributes;
    // three.js reads once how the context was made. That note is kept, so a headset can have smooth edges even where the flat picture goes without.
    try { if (ask) P.getContextAttributes = function () { return (app.glA = ask.call(this)); }; const app = this; /*web*/if (xrBefore()) this.canvas.getContext('webgl2', { alpha: true, depth: true, stencil: false, antialias: this.q.aa, premultipliedAlpha: true, powerPreference: 'high-performance', xrCompatible: true }); /*end*/r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: this.q.aa, powerPreference: 'high-performance', stencil: false }); } catch { throw new Error('webgl'); } finally { if (ask) P.getContextAttributes = ask; }
    this.r = r; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.CustomToneMapping; r.info.autoReset = true;
    // Phones take the graphics chip away now and then, above all while another app is in front. Then the page starts afresh, where the player was.
    const again = () => { if (document.hidden) { document.addEventListener('visibilitychange', again, { once: true }); return; } this.mark(); location.reload(); }; this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!this.lost) setTimeout(again, 6000); this.lost = true; }); this.canvas.addEventListener('webglcontextrestored', again);
    this.snd = new Sound({ master: this.opt.master, engine: this.opt.engine, fx: this.opt.fx, music: this.opt.music }); this.snd.onSong = (s) => this.ui?.song(s); this.input = new Input(this.opt); this.net = new Net(this); this.lot = null;
    Object.assign(this.input.on, { camera: () => this.camera(), pause: () => { if (!this.held) this.pause(); else if (this.ui.cur?.name === 'pause') this.resume(); }, reset: () => this.session?.state === 'run' && this.session.recover(), up: () => this.shift(1), down: () => this.shift(-1), map: () => this.map(), traffic: () => this.live((s) => s.streets?.()), grip: () => this.live((s) => s.handling?.(!s.set.grip)), act: () => this.live((s) => s.jobs?.act()) });
  }
  get opt() { return store.opt; }
  // Notes where the player is, and finds the way back there after the page has started again.
  mark() {
    const c = this.session?.cfg, u = this.ui?.cur, at = c ? (c.event ? ['career', { id: c.event }] : c.test ? ['garage', { tab: CAR[c.test].bike ? 'moto' : 'shop', sel: c.test }] : c.lot || c.mode === 'meet' ? ['meet', {}] : c.mode === 'lab' ? ['home', {}] : c.mode === 'roam' ? ['roam', {}] : ['quick', {}]) : ['career', 'quick', 'garage', 'tune', 'paint', 'meet', 'roam', 'moto', 'settings'].includes(u?.name) ? [u.name, u.keep?.() ?? {}] : ['home', {}]; store.flush(); try { sessionStorage.setItem('fulllock.back', JSON.stringify([...at, !!c])); } catch {}
  }
  back() { let b; try { b = JSON.parse(sessionStorage.getItem('fulllock.back')); sessionStorage.removeItem('fulllock.back'); } catch {} if (!b) return; if (b[0] !== 'home') this.ui.go(b[0], b[1]); if (b[2]) this.ui.toast('The picture was gone for a moment. Start again when you are ready.'); }
  /*web*/// Whether a headset can be used here, and the part of the game that runs in it, fetched when its page is opened.
  async headset() { try { return !!(await navigator.xr?.isSessionSupported?.('immersive-vr')); } catch { return false; } }
  async readyVR() { const m = await import('./vr.js'); return (this.vr ??= new m.VR(this)); }/*end*/
  pickQuality() {
    const o = store.opt.quality; if (PRESET[o]) return o; const mem = /*web*/navigator.deviceMemory ?? 4/*app APP.ram end*/, cpu = navigator.hardwareConcurrency ?? 4, small = matchMedia('(pointer: coarse)').matches; if (store.d.seen.slow) return 'low'; if (mem <= 2 || cpu <= 2) return 'low'; return small/*web*//*app && mem < 7 end*/ ? 'med' : 'high';
  }
  setQuality() { /*web*/if (this.vr?.on) { this.detail(true); return; } /*end*/this.q = PRESET[this.pickQuality()]; this.scale = 1; this.cap = 1; this.world?.w.dispose(); this.world = null; const st = this.stage; if (st.view) { st.view.dispose(); st.view = null; } st.show(store.def, store.setup); this.resize(); }
  /*web*/// A headset draws everything twice and much faster, so it has levels of its own. The car you sit in keeps its full body.
  detail(on) {
    const pick = PRESET[this.pickQuality()], o = this.opt.quality, small = this.vr?.kind === 'phone' || matchMedia('(pointer: coarse)').matches || /Android|Quest|Pico|Mobile/i.test(navigator.userAgent), base = !on ? pick : PRESET[o] ? pick : small ? PRESET.low : pick, q = on ? { ...base, id: 'vr-' + base.id, small: false, tex: Math.max(0.75, base.tex), stageTex: Math.max(0.75, base.stageTex) } : base; if (this.q.id === q.id) return;
    this.q = q; const st = this.stage; if (st.view) { st.view.dispose(); st.view = null; } st.show(store.def, store.setup);
  }/*end*/
  async start() {
    const bar = document.getElementById('bar'), msg = document.getElementById('boot-msg'), step = async (p, t) => { bar.style.transform = `translateX(${(p * 100 - 100).toFixed(1)}%)`; if (t) msg.textContent = t; await paint(); };
    await step(0.15, 'Unpacking the paint'); await Promise.race([Promise.allSettled(FONTS.map((f) => document.fonts.load(f, 'FULL LOCK 86'))).then(() => document.fonts.load("40px 'FL Kanji'", '全開峠')), new Promise((r) => setTimeout(r, 6000))]);
    /*web*/if (Cloud.here) { await step(0.35, 'Looking for your garage'); const c = new Cloud(store), found = c.open().then((d) => (d ? this.adopt(d) : null), () => {}).then(() => c.start()); await Promise.race([found, wait(6000)]); addEventListener('pagehide', () => c.push()); document.addEventListener('visibilitychange', () => document.hidden && c.push()); }/*app store.sync = () => APP.keep('fulllock.v1', JSON.stringify(store.d)); end*/
    if (Account.can/*web*/ && !Cloud.here/*end*/) this.acct = new Account({ change: () => this.ui?.cur?.tick?.(), free: () => this.idle(), take: (d) => this.adopt(d), out: (t) => this.ui?.toast(t, 'bad'), clash: (there, here) => clash(this.ui, there, here) });
    await step(0.45, 'Rolling the car in'); this.stage = new Stage(this); await step(0.6); await Promise.all([this.stage.load(), this.stage.show(store.def, store.setup)]); if (!this.stage.view) throw new Error('no car'); this.resize(); await step(0.9, 'Lights on');
    this.ui = new UI(this); /*web*/Offline.ready = () => this.ui.fresh(); /*end*/this.stage.busy = (b) => this.ui.busy(b); this.stage.fail = (d) => this.ui.toast(`The ${d.name} would not load. /*web*/Check your connection and tap it again/*app Tap it again end*/.`, 'bad'); this.ui.go('home', {}, true); this.stage.frame(0, this.w, this.h); await this.warm(this.stage.scene, this.stage.cam, this.stage.scene, (k) => step(0.9 + 0.09 * Math.min(1, k))); await step(1);
    addEventListener('resize', () => this.resize()); addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250)); matchMedia('(orientation: portrait)').addEventListener?.('change', () => setTimeout(() => this.ui.cur?.shown?.(), 60)); document.addEventListener('visibilitychange', () => { if (this.vr?.on && this.vr.kind === 'xr') return; this.snd.suspend(document.hidden); if (document.hidden) this.pause(true);/*web*/ else Offline.look();/*end*/ }); addEventListener('blur', () => { if (this.session?.state === 'run' && !document.hasFocus() && !this.vr?.on) this.pause(true); });
    const wake = () => { this.snd.unlock(); this.tune(); }; for (const e of ['pointerup', 'keydown', 'touchend']) addEventListener(e, wake, { passive: true });
    /*web*/const code = new URLSearchParams(location.search).get('meet'); if (code) { try { history.replaceState(history.state, '', location.pathname); } catch {} this.ui.go('meet', { code }); } this.trap(); /*app APP.ready(this); wake(); end*/for (const t of ['gesturestart', 'dblclick']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
    document.getElementById('boot').classList.add('gone'); setTimeout(() => document.getElementById('boot').remove(), 500); this.last = performance.now(); requestAnimationFrame((t) => this.loop(t)); this.back(); this.garage();
    /*web*/if (isSecureContext && self === top && navigator.serviceWorker && document.querySelector('link[rel=manifest]')) navigator.serviceWorker.register('sw.js').then(() => { Offline.first(); Offline.auto(); }, () => {});/*end*/
  }
  // A newer save turned up. While the game is starting it simply loads; later it waits for the title screen.
  async adopt(d) {
    if (this.ui) await this.idle();
    store.adopt(d); this.input.opt = store.opt; this.input.build(); const { master, engine, fx, music } = store.opt; this.snd.setVol({ master, engine, fx, music }); if (!this.ui) { this.q = PRESET[this.pickQuality()]; return; } this.setQuality(); this.ui.go('home', {}, true); this.ui.toast('Your garage from last time is back.', 'good');
  }
  // Looks into the account at the start, and again when the player comes back after a while: another device may have been driving.
  garage() { const A = this.acct; if (!A) return; const look = () => A.sync().catch(() => {}); let left = 0; look(); addEventListener('online', look); document.addEventListener('visibilitychange', () => { if (document.hidden) { left = Date.now(); if (A.dirty()) A.push(true).catch(() => {}); } else if (left && Date.now() - left > 120000) look(); }); }
  // Waits until nothing would be interrupted.
  async idle() { while (this.session || this.loading || !['home', 'account'].includes(this.ui.cur?.name) || document.querySelector('dialog[open]')) await wait(400); }
  // Picks the songs that suit the moment. The menu song plays on while a race loads.
  tune() { if (this.loading) return; const s = this.session; this.snd.music(s ? s.cfg.mode === 'drag' || s.cfg.mode === 'meet' ? s.cfg.mode : ['race', 'time'].includes(s.cfg.mode) ? 'race' : 'drift' : 'menu'); }
  resize() {
    const w = Math.max(1, innerWidth), hh = Math.max(1, innerHeight); this.w = w; this.h = hh; if (this.vr?.on) { this.vr.board.dirty = true; if (this.vr.kind === 'xr') { this.ui?.layout(); this.ui?.cur?.resize?.(); return; } } const pr = Math.min(devicePixelRatio || 1, this.q.pr) * this.scale; this.r.setPixelRatio(pr); this.r.setSize(w, hh, false); this.wiped = true; this.session?.resize(w / hh); this.ui?.layout(); this.ui?.cur?.resize?.(); this.input.layout(); this.dirty = true;
  }
  loop(now) {
    requestAnimationFrame((t) => this.loop(t)); if (this.vr?.on) { this.last = now; return; } if (!this.beat(now) && !this.wiped) return; const raw = (now - this.last) / 1000; this.last = now; if (this.lost || this.loading || document.hidden) return; const dt = clamp(raw, 0, 0.09), s = this.session;
    if (!this.dirty && (s ? this.held && !s.online : this.ui.solid)) return; if (raw < 0.25) this.adapt(raw, now);
    if (s) { if (!this.held || s.online) s.frame(dt, this.h * this.r.getPixelRatio()); this.r.toneMappingExposure = s.exposure; this.r.render(s.scene, s.cam); }
    else { this.stage.frame(dt, this.w, this.h); this.r.toneMappingExposure = this.stage.exposure; this.r.render(this.stage.scene, this.stage.cam); }
    this.dirty = this.wiped = false;
  }
  // Leaves out screen refreshes to keep to the frame rate in Settings: 60 on a 120 Hz phone, or 30 to spare the battery.
  beat(now) {
    const gap = now - (this.tick ?? now); this.tick = now; if (gap > 2 && gap < 60) { const g = this.gaps ??= []; g.push(gap); if (g.length > 90) { this.hz = 1000 / g.sort((a, b) => a - b)[18]; this.gaps = []; } }
    const want = this.opt.fps, every = want ? Math.max(1, Math.floor((this.hz ?? 60) / want + 0.25)) : 1; this.goal = every / (this.hz ?? 60); this.nth = ((this.nth ?? 0) + 1) % every; return this.nth === 0;
  }
  // Trades resolution for frame rate, slowly, so the picture never pumps. A new size empties the picture, so this comes before the drawing.
  adapt(dt, now) {
    const goal = Math.max(this.goal, 1 / 60); this.ft += (dt - this.ft) * 0.04; if (now - (this.at ?? 0) < 1600) return; if (this.ft > goal * 1.28 && this.scale > 0.55) { this.scale = Math.max(0.55, this.scale * 0.87); this.cap = Math.min(this.cap ?? 1, this.scale * 1.08); this.at = now; this.resize(); }
    else if (this.ft < goal * 1.07 && this.scale < (this.cap ?? 1) - 0.01 && now - (this.at ?? 0) > 9000) { this.scale = Math.min(this.cap ?? 1, this.scale * 1.08); this.at = now; this.resize(); }
    else if (this.ft > goal * 1.76 && this.scale <= 0.56 && this.opt.quality === 'auto' && this.session && this.q.id !== 'low') { this.slow = (this.slow ?? 0) + 1; this.at = now; if (this.slow > 3) { store.d.seen.slow = 1; store.save(); } }
  }

  // ---------- going out on track ----------
  // Has the graphics chip learn the looks of a scene in batches, and then draws the scene in growing parts behind the loading page. All of it at once
  // can hold up a slow phone for so long that the system takes the chip away. part: the piece of the scene that is new. on(share): how far it is.
  async warm(scene, cam, part = scene, on = paint) {
    const { r } = this, seen = new Set(), L = []; part.traverse((o) => { if (!o.material) return; const k = [].concat(o.material).map((x) => x.uuid).join() + (o.isInstancedMesh ? 'i' : ''); if (!seen.has(k)) { seen.add(k); L.push(o); } }); const n = L.length * 2;
    // a batch is large enough to keep every core of the phone busy; asking after it costs time, so only the first ones still missing are asked for
    for (let i = 0; i < L.length; i += 14) { const M = new Set(); for (const o of L.slice(i, i + 14)) for (const x of r.compile(o, cam, scene)) M.add(x); for (;;) { let open = 0; for (const x of M) { if (r.properties.get(x).currentProgram?.isReady() !== false) M.delete(x); else if (++open > 1) break; } if (!M.size) break; await wait(20); } await on((i + 14) / n); }
    if (/*web*/this.vr?.on/*app false end*/) return; const S = r.shadowMap, was = S.autoUpdate, up = [], first = new Set(L); part.traverse((o) => { if (o.material && o.visible) up.push(o); }); const news = up.filter((o) => first.has(o)); for (const o of up) o.visible = false; S.autoUpdate = false; r.setViewport(0, 0, this.w / 8, this.h / 8); // small, because only the learning counts
    try { for (let i = 0; i < news.length; i += 12) { for (const o of news.slice(i, i + 12)) o.visible = true; r.render(scene, cam); await on(0.5 + (i + 12) / news.length / 2); } } finally { for (const o of up) o.visible = true; S.autoUpdate = was; r.setViewport(0, 0, this.w, this.h); }
  }
  async drive(cfg) {
    if (this.loading) return; this.loading = true; if (this.opt.wide && this.wide && self === top && this.input.touch && !document.fullscreenElement && !this.vr?.on) this.full(true); this.tune(); this.held = false; const step = this.step = this.ui.loader(cfg); await step(0.02, 'Signing the waiver'); if (this.session) { this.session.dispose(); this.session = null; } this.hudRoot.replaceChildren();
    if (store.d.seen.slow && this.opt.quality === 'auto' && this.q.id !== 'low' && !this.vr?.on) this.q = { ...PRESET.low, pr: this.q.pr }; const s = new ((cfg.duel ? { drag: DragDuel, race: RaceDuel } : { drag: DragSession, meet: MeetSession, lab: LabSession, roam: RoamSession })[cfg.mode] ?? Session)(this, cfg);
    try { await Promise.race([s.load(step), step.gone]); } catch (e) { if (!step.off) console.error(e); s.dispose(); this.loading = false; this.leave(cfg.event ? 'career' : cfg.lot || cfg.mode === 'meet' ? 'meet' : cfg.mode === 'roam' ? 'roam' : 'quick', cfg.event ? { id: cfg.event } : {}); if (!step.off) this.ui.toast(/*web*/'That track would not load. Check the connection and try again.'/*app 'That track would not load. Try again.' end*/, 'bad'); return; } finally { step.end(); }
    this.session = s; s.resize(this.w / this.h); this.input.opt = this.opt; this.input.kind = cfg.mode; this.input.bike = !!s.me.def.bike; this.input.build(); this.input.showNos(!!s.me.car.d.nitro); this.input.live = true; this.hudRoot.replaceChildren(s.hud.el, this.input.root, ...(s.hud.over ? [s.hud.over] : []), this.ui.pauseButtons()); this.hudRoot.className = 'on'; this.input.layout(); this.input.clear(); this.snd.unlock(); await step(1, 'Go'); if (s.tuned) this.ui.toast(`Best ${s.tuned} tune fitted`, 'good'); this.loading = false; this.last = performance.now(); this.tune(); this.ui.driving(); store.d.runs++; store.save(); this.awake(true);
  }
  // Whether this browser can fill the screen, which hides the address bar on Android. iPhones only do it for games on the Home Screen.
  get wide() { return /*web*/!!document.fullscreenEnabled && !Offline.installed()/*app false end*/; }
  full(on) { try { if (on) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch?.(() => {}); else document.exitFullscreen?.()?.catch?.(() => {}); } catch {} }
  // The back button or swipe goes back one page of the game, or pauses the drive, instead of leaving.
  trap() { if (self !== top) return; const set = () => { try { if (!history.state?.fl) history.pushState({ fl: 1 }, ''); } catch {} }; addEventListener('popstate', () => { if (this.loading) { this.step?.quit(); set(); return; } if (this.session && !this.held && this.session.state !== 'done') this.pause(); else if (this.ui.cur?.name !== 'home') this.ui.back(); if (this.ui.cur?.name !== 'home') set(); }); this.guard = set; }
  // Tilt drivers never touch the glass, so ask the phone not to dim.
  async awake(on) { /*web*/if (self !== top) return; try { if (!on) { this.lock?.release(); this.lock = null; } else if (!this.lock) { const l = await navigator.wakeLock?.request('screen'); if (l) { this.lock = l; l.addEventListener('release', () => { if (this.lock === l) this.lock = null; }); if (!this.session) this.awake(false); } } } catch {} /*app APP.awake(on); end*/}
  leave(to = 'home', arg) { this.net.leave(); this.lot = null; this.held = false; this.awake(false); const s = this.session; this.session = null; s?.dispose(); this.input.live = false; this.input.clear(); this.hudRoot.replaceChildren(); this.hudRoot.className = ''; this.stage.show(store.def, store.setup); this.dirty = true; this.tune(); this.ui.go(to, arg ?? {}, true); }
  // ---------- car meets ----------
  // In through the gate, or back to the lot after a race.
  async toMeet(msg, cfg) { if (cfg) this.lot = cfg; if (!this.lot) { this.leave('meet'); return; } this.net.cancel(); await this.drive(this.lot); if (msg && this.session) this.ui.toast(msg, 'good'); }
  // Asks somebody at the meet for a race. The regulars always say yes.
  challenge(e, { m, tr, la }) {
    if (e.net) { this.net.ask(e, { m, tr, la }); return; } const cfg = { mode: m, track: tr, laps: la, lot: true, rivals: [{ name: e.name, id: e.id, setup: e.setup, skill: e.skill, line: e.say?.[2] }] }; if (m === 'drag') Object.assign(cfg, { dist: 402.34, edge: lerp(1.06, 1, e.skill) }); else Object.assign(cfg, { match: true, band: 0.12 }); this.drive(cfg);
  }
  // Both players have said yes.
  duel(D) { if (this.loading || !this.lot) { this.net.cancel(); return; } const { p, o } = D, cfg = { mode: o.m, track: o.tr, laps: o.la, lot: true, duel: D, rivals: [{ name: p.name, id: p.car, setup: p.setup, skill: 0.7, net: true }] }; if (o.m === 'drag') cfg.dist = 402.34; this.drive(cfg); }
  // The other player left in the middle of it.
  walkover(won) { if (won) store.earn(1500); this.toMeet(won ? `${money(1500)} for turning up` : null); }
  retry() { this.held = false; this.awake(true); this.session.reset(); this.input.live = true; this.hudRoot.className = 'on'; this.ui.driving(); }
  pause(auto) { const s = this.session; if (!s || this.held || this.loading || s.state === 'done' || s.state === 'hold') return; this.held = true; this.input.clear(); s.hush(); this.ui.go('pause', { auto }, true); }
  live(f) { const s = this.session; if (s && !this.held && !this.loading && s.state === 'run') f(s); }
  // The big map of the open world, while everything stands still.
  map() { const s = this.session; if (this.held) { if (this.ui.cur?.name === 'map') this.ui.back(); return; } if (s?.cfg.mode !== 'roam' || this.loading || s.state !== 'run') return; this.held = true; this.input.clear(); s.hush(); this.ui.go('map', {}, true); }
  resume() { this.held = false; this.awake(true); this.last = performance.now(); this.ui.driving(); }
  camera() { const s = this.session; if (!s || this.held) return; if (this.vr?.on) { this.vr.cycle(); return; } if (s.look2) { s.look2(); this.snd.ui('tap'); return; } this.opt.cam = (this.opt.cam + 1) % CAMS.length; store.save(); s.hud.say(CAMS[this.opt.cam] + ' camera', 1.2); this.snd.ui('tap'); }
  shift(d) { const s = this.session; if (s?.tap) { if (d > 0 && !this.held && !this.loading) s.tap(); return; } if (s && this.opt.manual && s.state === 'run') s.me.car.shift?.(d); }
  onFinish(r) { this.input.live = false; this.hudRoot.className = 'over'; this.ui.go('results', { r }, true); }
  onPass(p) { this.hudRoot.className = 'over'; this.ui.go('pass', p, true); }
}

const boot = async () => {
  try { const app = new App(); globalThis.FL = app; await app.start(); } catch (e) { console.error(e); document.getElementById('boot-msg').textContent = e.message === 'webgl' ? /*web*/'This browser cannot draw 3D. Try Chrome or Safari with hardware acceleration on.' : navigator.onLine === false ? 'No connection. The game needs one the first time.'/*app 'This device cannot draw 3D right now.' end*/ : 'Something would not load.'; const b = document.getElementById('boot'); b.classList.add('bad'); if (e.message !== 'webgl') b.append(btn('Try again', () => location.reload(), { kind: 'line', icon: 'reset' })); }
};
boot();
