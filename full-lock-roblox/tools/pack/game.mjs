// Drives the real game in a browser. export open(opts) -> {page, step, shot, errs, close}
import { createRequire } from 'module'; import { serve } from './shot.mjs';
const require = createRequire('/opt/node22/lib/node_modules/'); let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire(import.meta.url)('playwright')); }
let br, srv;
export async function open({ w = 844, h = 390, touch = true, q = 'low', save, dpr = 1, sw = false, init, ctx, url = '/full-lock/index.html' } = {}) {
  srv ??= serve(); srv = await srv; br ??= chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] }); br = await br;
  const cx = ctx ?? await br.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, deviceScaleFactor: dpr, serviceWorkers: sw ? 'allow' : 'block' }), page = await cx.newPage(), errs = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver|swiftshader|AudioContext was not allowed|Service Worker registration blocked/i.test(m.text())) errs.push(m.type() + ': ' + m.text().slice(0, 400)); }); page.on('pageerror', (e) => errs.push('PAGE ' + (e.stack ?? e.message).slice(0, 600))); page.on('requestfailed', (r) => errs.push('REQ ' + r.url())); page.on('response', (r) => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); });
  await page.addInitScript(({ q, save }) => {
    if (sessionStorage.getItem('fl-kept')) {} else if (save) localStorage.setItem('fulllock.v1', JSON.stringify(save)); else if (q) localStorage.setItem('fulllock.v1', JSON.stringify({ v: 1, opt: { quality: q } }));
    const real = window.requestAnimationFrame.bind(window); window.__auto = true; window.__q = []; window.requestAnimationFrame = (f) => (window.__auto ? real((t) => (window.__auto ? f(t) : window.__q.push(f))) : window.__q.push(f));
    // runs n frames of dt seconds by hand; only the last is drawn
    window.__step = (n, dt = 1 / 60, draw = true) => { const r = FL.r, keep = r.render; window.__t = window.__t ?? performance.now(); FL.last = window.__t; for (let i = 0; i < n; i++) { r.render = draw && i === n - 1 ? keep : () => {}; window.__t += dt * 1000; const L = window.__q; window.__q = []; for (const f of L) f(window.__t); FL.at = window.__t; } r.render = keep; };
  }, { q, save });
  if (init) await init(page);
  const t0 = Date.now(); await page.goto(`http://localhost:${srv.address().port}${url}`); await page.waitForFunction(() => window.FL?.ui?.cur || document.querySelector('.boot.bad'), null, { timeout: 90000 }); const boot = Date.now() - t0; await page.waitForTimeout(700);
  const api = { cx, page, errs, boot, manual: () => page.evaluate(() => { window.__auto = false; }), auto: () => page.evaluate(() => { window.__auto = true; const L = window.__q; window.__q = []; for (const f of L) requestAnimationFrame(f); }), step: (n, dt, d) => page.evaluate(([n, dt, d]) => window.__step(n, dt, d), [n, dt ?? 1 / 60, d ?? true]), shot: (f) => page.screenshot({ path: `${import.meta.dirname}/shots/g/${f}.png` }), close: () => cx.close() }; return api;
}
export const end = async () => { await br?.close(); srv?.close?.(); process.exit(0); };
