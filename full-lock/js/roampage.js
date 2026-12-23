// Pages of free roam: where to start and what the streets are like, and the big map.
import { h, icon } from './dom.js';
import { btn, iconBtn, seg, badge, stars } from './widgets.js';
import { store } from './store.js';
import { AT, DOLLS, DOORS, JOBS, LOOP, ROADS, SKIES, SORTS, STARTS, TIMES, TRAFFIC, roamSet, starsOf } from './roamplan.js';
import { E, INK, N, SEA, SIZE, X, Z, drawPlan, glyph } from './roammap.js';
import { goalText, value } from './jobs.js';
import { clamp, money } from './util.js';

const row = (t, el) => h('div.r-row', h('b', t), el);
// The choices, for the start page and for the pause page. on(key) is called after each change.
export function choices(m, on, all = true) {
  const S = (t, k, L, f = (v) => v) => row(t, seg(L, f(m[k]), (v) => { m[k] = v; store.save(); on(k); }, t));
  return [S('Traffic', 'cars', TRAFFIC), S('Police', 'cops', [[true, 'On patrol'], [false, 'Off']]), S('Time', 'time', TIMES), S('Weather', 'sky', SKIES), all ? S('Handling', 'grip', [[true, 'Grip'], [false, 'Drift']]) : null];
}

// ---------- before the drive ----------
export function roam(ui) {
  const { app } = ui, m = roamSet(store.d), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('aria-hidden', 'true'); svg.innerHTML = `<path class="a" d="${ROADS}"/><path class="b" d="${ROADS}"/><path class="a" d="${LOOP}"/><path class="c" d="${LOOP}"/>`;
  const places = STARTS.map(([id, name, at, , , side]) => [id, name, at, side]); if (m.last?.length === 4) places.push(['last', 'Last spot', [-m.last[0], m.last[1]], m.last[0] < -450 ? 'l' : '']); else if (m.from === 'last') m.from = 'town';
  const pins = places.map(([id, name, at, side]) => { const [x, y] = AT(...at); return h('button.r-pin' + (side ? '.' + side : '') + (id === 'last' ? '.x' : ''), { type: 'button', style: { left: x + '%', top: y + '%' }, 'aria-pressed': String(m.from === id), onclick: () => { m.from = id; store.save(); mark(); } }, icon('pin'), h('span', name)); }), mark = () => pins.forEach((p, i) => { const on = places[i][0] === m.from; p.classList.toggle('on', on); p.setAttribute('aria-pressed', String(on)); });
  const n = starsOf(m), el = h('div', ui.bar('Free Roam', '自由'), h('div.q-g', h('div.q-l.r-l', h('figure.r-chart', h('div', svg, pins), h('figcaption', h('span', icon('star'), h('b', String(n)), ` of ${JOBS.length * 3}`), h('span', h('i.r-doll'), h('b', String(m.got.length)), ` of ${DOLLS.length} dolls`)))), h('div.q-s', h('div.q-opt.scroll', choices(m, () => {}, !store.def.bike)), h('div.q-go', h('button.np.mini', { type: 'button', onclick: () => ui.go('garage') }, h('div.np-t', h('span', store.def.make), h('b', store.def.name)), badge(store.rating())), btn('Hit the road', () => app.drive({ mode: 'roam', track: 'roam', rivals: [] }), { kind: 'red', icon: store.def.bike ? 'bike' : 'car' })))));
  mark(); return { el, solid: true, keep: () => ({}) };
}

// ---------- the big map ----------
export function map(ui, a = {}) {
  const { app } = ui, s = app.session; if (!s?.map) return roam(ui); // the big map belongs to a drive
  const M = s.map, m = s.set, cv = h('canvas', { 'aria-label': 'Map of Kaminari Bay' }), g = cv.getContext('2d'), c = s.me.car, box = h('div.r-map-b', cv), side = h('aside.r-side', { hidden: true }); let W = 1, H = 1, D = 1, k = 0.4, cx = E(c.x), cy = N(c.z), sel = null, raf = 0, dead = false;
  const least = () => Math.min(W / SIZE[0], H / SIZE[1]) * 0.92, go = () => { app.resume(); }, close = () => { if (ui.stack.length) return true; go(); return false; };
  const P = [...JOBS.map((j) => ({ j: s.jobs.list.find((o) => o.id === j.id), S: SORTS[j.kind] })).map(({ j, S }) => ({ kind: 'job', j, x: j.x, z: j.z, y: j.y, name: j.name, icon: S.icon, col: S.col, ink: S.ink, r: 11 })), ...DOORS.map((d) => ({ kind: 'door', d, x: -d.at[0], z: d.at[1], name: d.name, icon: d.icon, col: '#f4f1e8', ink: INK, r: 12 })), ...STARTS.map(([id, name, [e, n], deg, y]) => ({ kind: 'start', id, x: -e, z: n, y, psi: -deg * Math.PI / 180, name, icon: 'pin', col: '#39d5ff', ink: INK, r: 11 }))];
  const draw = () => { if (!raf && !dead) raf = requestAnimationFrame(paint); }, px = (x, z) => [W / 2 + (E(x) - cx) * k, H / 2 + (N(z) - cy) * k];
  function paint() {
    raf = 0; if (dead) return; k = clamp(k, least(), 2.2); const hw = W / 2 / k, hh = H / 2 / k; cx = SIZE[0] > 2 * hw ? clamp(cx, hw * 0.7, SIZE[0] - hw * 0.7) : SIZE[0] / 2; cy = SIZE[1] > 2 * hh ? clamp(cy, hh * 0.7, SIZE[1] - hh * 0.7) : SIZE[1] / 2;
    g.setTransform(D, 0, 0, D, 0, 0); g.fillStyle = SEA; g.fillRect(0, 0, W, H); g.setTransform(k * D, 0, 0, k * D, (W / 2 - cx * k) * D, (H / 2 - cy * k) * D); drawPlan(g, M, clamp(0.42 / k, 0.75, 1.5)); g.setTransform(D, 0, 0, D, 0, 0);
    // names of the parts of the bay
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `italic 900 ${clamp(15 + k * 12, 16, 27)}px 'Barlow Condensed',sans-serif`; for (const [n, e, o] of [['MT. KAMINARI', -330, 860], ['HAYASE COUNTRY', 900, 640], ['COAST ROAD', -820, 200], ['KAMINARI HEIGHTS', -330, 440], ['DOWNTOWN', 0, -30], ['PIER 7', 0, -400], ['OLD AIRFIELD', 1080, -120]]) { const [x, y] = px(-e, o); g.fillStyle = 'rgba(244,241,232,.5)'; g.fillText(n, x, y); }
    const L = s.way?.line; if (L?.length > 1) { g.beginPath(); L.forEach(([x, z], i) => { const p = px(x, z); if (i) g.lineTo(...p); else g.moveTo(...p); }); g.lineJoin = g.lineCap = 'round'; g.lineWidth = 7; g.strokeStyle = INK; g.stroke(); g.lineWidth = 4.4; g.strokeStyle = '#39d5ff'; g.stroke(); }
    const z1 = clamp(k / 0.42, 0.72, 1.15); for (const p of P) { const [x, y] = px(p.x, p.z), r = p.r * z1 * (p === sel ? 1.35 : 1); if (x < -40 || y < -40 || x > W + 40 || y > H + 40) continue; g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = p.col; g.fill(); g.lineWidth = p === sel ? 3.4 : 2; g.strokeStyle = p === sel ? '#fff' : INK; g.stroke(); glyph(g, p.icon, x, y, r * 1.32, p.ink); const n = p.kind === 'job' ? m.stars[p.j.id] ?? 0 : 0; if (n) for (let i = 0; i < n; i++) { g.beginPath(); g.arc(x + (i - (n - 1) / 2) * 6.4 * z1, y + r + 5 * z1, 2.6 * z1, 0, 7); g.fillStyle = '#ffd400'; g.fill(); g.lineWidth = 1; g.strokeStyle = INK; g.stroke(); } if (k > 0.75 || p === sel) { g.font = "700 14px 'Barlow Condensed',sans-serif"; const w = g.measureText(p.name).width; g.fillStyle = 'rgba(20,21,26,.8)'; g.fillRect(x - w / 2 - 5, y - r - 21, w + 10, 17); g.fillStyle = '#fff'; g.fillText(p.name, x, y - r - 12); } }
    if (s.way && !P.some((p) => p === sel && p.x === s.way.x)) { const [x, y] = px(s.way.x, s.way.z); g.beginPath(); g.arc(x, y, 12, 0, 7); g.fillStyle = '#39d5ff'; g.fill(); g.lineWidth = 2.4; g.strokeStyle = '#fff'; g.stroke(); glyph(g, 'pin', x, y, 16, INK); }
    const [x, y] = px(c.x, c.z); g.save(); g.translate(x, y); g.rotate(-c.psi); g.beginPath(); g.moveTo(0, -13); g.lineTo(9.5, 10); g.lineTo(0, 5); g.lineTo(-9.5, 10); g.closePath(); g.fillStyle = '#e0102c'; g.fill(); g.lineWidth = 2.6; g.strokeStyle = '#fff'; g.lineJoin = 'round'; g.stroke(); g.restore();
  }
  // ---- what is under the finger ----
  const route = (p) => { s.wayTo({ x: p.x, z: p.z, y: p.y, name: p.name, r: p.j?.kind === 'race' ? 7 : 16 }); draw(); }, jump = (p) => { const t = p.kind === 'job' ? s.jobs.spot(p.j) : (() => { const q = M.spot(p.x, p.z, p.psi ?? null, p.y ?? null); return [q.x, q.z, q.psi, q.y]; })(); s.travel(...t); go(); };
  const enter = (p) => { const id = p.d.id; s.keep(); m.from = 'last'; if (id === 'strip') (store.d.quick ??= {})[s.bike ? 'bmode' : 'mode'] = 'drag'; store.save(); app.leave(id === 'strip' ? 'quick' : id, {}); };
  const show = (p) => {
    sel = p; side.hidden = !p; draw(); if (!p) return; const j = p.j, hot = s.police?.hot, b = j && store.d.best['roam:' + j.id], shut = iconBtn('x', 'Close', () => show(null));
    side.replaceChildren(...[h('div.r-sh', h('small', j ? SORTS[j.kind].name : p.kind === 'door' ? 'Place' : p.kind === 'start' ? 'Part of the bay' : 'Your pin'), h('b', p.name), shut), j ? h('div.r-st', stars(m.stars[j.id] ?? 0, 3), h('span', b ? `Best ${value(j, b.v)}` : 'Not tried yet')) : null, h('p', j ? SORTS[j.kind].tip : p.d?.tip ?? 'Set off from here, or follow the line to it.'), j ? h('ol.r-goals', goalText(j).map((t, i, L) => h('li', stars(i + 1 + 3 - L.length, 3), t))) : null, j?.kind === 'race' ? h('p.r-pay', [j.loop ? `${j.laps} laps` : 'Sprint', j.n > 1 ? `${j.n} rivals` : 'One on one', `${money(j.pay)} for the win`].join(' · ')) : null,
      h('div.r-sb', p.kind === 'door' ? btn('Go in', () => enter(p), { kind: 'red', icon: p.icon, disabled: hot }) : p.kind === 'free' ? null : btn('Go there', () => jump(p), { kind: 'red', icon: 'bolt', disabled: hot }), s.way && s.way.x === p.x && s.way.z === p.z ? btn('Clear the line', () => { s.wayTo(null); if (p.kind === 'free') show(null); else show(p); }, { kind: 'line', icon: 'x' }) : btn('Show the way', () => { route(p); go(); }, { kind: 'line', icon: 'map' })), hot ? h('p', 'Lose the police first.') : null].filter(Boolean));
  };
  const tap = (x, y) => { let b = null, d0 = 24; for (const p of P) { const [u, v] = px(p.x, p.z), d = Math.hypot(u - x, v - y); if (d < d0) { d0 = d; b = p; } } if (b) { show(b); return; } const q = M.near(X(cx + (x - W / 2) / k), Z(cy + (y - H / 2) / k), null, 90, {}); if (!q) { show(null); return; } const p = { kind: 'free', x: q.x, z: q.z, y: q.y, name: M.zone(q.x, q.z, q.y), icon: 'pin' }; route(p); show(p); };
  const T = new Map(); let moved = 0, pin = 0; const zoom = (f, x = W / 2, y = H / 2) => { const o = k; k = clamp(k * f, least(), 2.2); cx += (x - W / 2) * (1 / o - 1 / k); cy += (y - H / 2) * (1 / o - 1 / k); draw(); }, at = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('pointerdown', (e) => { try { cv.setPointerCapture(e.pointerId); } catch {} T.set(e.pointerId, at(e)); if (T.size === 1) moved = 0; else { moved = 99; const [p, q] = [...T.values()]; pin = Math.hypot(p[0] - q[0], p[1] - q[1]); } });
  cv.addEventListener('pointermove', (e) => { const o = T.get(e.pointerId); if (!o) return; const p = at(e); T.set(e.pointerId, p); if (T.size === 1) { moved += Math.hypot(p[0] - o[0], p[1] - o[1]); if (moved > 6) { cx -= (p[0] - o[0]) / k; cy -= (p[1] - o[1]) / k; draw(); } } else { const [q, r] = [...T.values()], d = Math.hypot(q[0] - r[0], q[1] - r[1]); zoom(d / Math.max(1, pin), (q[0] + r[0]) / 2, (q[1] + r[1]) / 2); pin = d; } });
  for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, (e) => { if (!T.delete(e.pointerId)) return; if (t === 'pointerup' && !T.size && moved <= 6) tap(...at(e)); if (T.size === 1) moved = 99; }); cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0014), ...at(e)); }, { passive: false });
  const size = () => { const r = box.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height); D = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(W * D); cv.height = Math.round(H * D); draw(); };
  const n = starsOf(m), el = h('div', ui.bar('Map', '地図', { right: h('span.r-cnt', icon('star'), `${n}/${JOBS.length * 3}`, h('i.r-doll'), `${m.got.length}/${DOLLS.length}`) }), box, h('div.r-zoom', iconBtn('plus', 'Closer', () => zoom(1.5)), iconBtn('minus', 'Further', () => zoom(1 / 1.5)), iconBtn('target', 'Where you are', () => { cx = E(c.x); cy = N(c.z); k = Math.max(k, 0.55); draw(); })), side); box.append(side);
  return { el, solid: true, resize: size, shown: () => { size(); k = Math.max(least(), W < 700 ? 0.34 : 0.42); draw(); requestAnimationFrame(size); }, leave: () => { dead = true; cancelAnimationFrame(raf); }, back: close, keep: () => a };
}

// ---------- on the pause page ----------
export function pauseRows(ui, s) {
  const { app } = ui, m = s.set, sky = (k) => k === 'time' || k === 'sky'; return [h('div.r-rows', choices(m, (k) => { if (sky(k)) void app.drive({ ...s.cfg, at: s.here, paid: s.paid }); else if (k === 'cars') s.traffic?.fill(); else if (k === 'cops') s.police?.set?.(m.cops); else if (k === 'grip') s.handling(m.grip); }, !s.bike))];
}
