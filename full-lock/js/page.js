// Draws the game's own pages onto a canvas, for places where the browser itself cannot show them: inside a headset.
// It knows the pieces the pages are made of: boxes, slanted corners, gradients, pictures, icons, text, sliders and scrolling lists.
const num = parseFloat, styles = new WeakMap(), css = (e) => { let s = styles.get(e); if (!s) styles.set(e, s = getComputedStyle(e)); return s; };
const images = new Map(), paths = new Map(), SHAPES = new Set(['path', 'circle', 'line', 'rect', 'ellipse', 'polyline', 'polygon']);
// Set by the owner: called when something that was still on its way has arrived and the page should be drawn again.
export const late = { on: null };

// ---------- reading styles ----------
// Splits a list at the top level only, so the commas inside brackets stay together.
function split(s, by) { const out = []; let d = 0, a = 0; for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === '(') d++; else if (c === ')') d--; else if (!d && (by === ',' ? c === ',' : /\s/.test(c))) { if (i > a) out.push(s.slice(a, i).trim()); a = i + 1; } } if (a < s.length) out.push(s.slice(a).trim()); return out.filter(Boolean); }
// A length with shares of `full` in it: 5px, 40%, calc(100% - 5px).
function len(s, full) { let v = 0, sign = 1; for (const m of s.replace(/calc|[()]/g, ' ').matchAll(/([+-](?=\s))|(-?[\d.]+(?:e-?\d+)?)(px|%)?/g)) { if (m[1]) { sign = m[1] === '-' ? -1 : 1; continue; } v += sign * m[2] * (m[3] === '%' ? full / 100 : 1); sign = 1; } return v; }
const see = (c) => c && c !== 'transparent' && !/^rgba\(.*, 0\)$/.test(c);
const picture = (url) => { let i = images.get(url); if (!i) { i = new Image(); i.onload = () => late.on?.(); i.src = url; images.set(url, i); } return i.complete && i.naturalWidth ? i : null; };

function gradient(g, s, x, y, w, h) {
  const rep = s.startsWith('repeating'), p = split(s.slice(s.indexOf('(') + 1, s.lastIndexOf(')')), ','); let a = Math.PI, k = 0; const f = p[0];
  if (/^-?[\d.]+deg/.test(f)) { a = num(f) * Math.PI / 180; k = 1; } else if (f.startsWith('to ')) { const X = /right/.test(f) - /left/.test(f), Y = /top/.test(f) - /bottom/.test(f); a = X && Y ? Math.atan2(X * h, Y * w) : Math.atan2(X, Y); k = 1; }
  // a round one spreads from its middle to the corner farthest away
  const round = s.startsWith('radial'), [mx = '50%', my = '50%'] = round && / ?\bat /.test(f) ? split(f.split(/\bat /)[1], ' ') : []; if (round && /^(circle|ellipse|at |closest|farthest)/.test(f)) k = 1;
  const cx = x + (round ? len(mx, w) : w / 2), cy = y + (round ? len(my, h) : h / 2), L = round ? Math.hypot(Math.max(cx - x, x + w - cx), Math.max(cy - y, y + h - cy)) : Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)), dx = Math.sin(a) * L / 2, dy = -Math.cos(a) * L / 2, stops = []; if (rep || !L) return null;
  for (const t of p.slice(k)) { const q = split(t, ' '), col = q[0], at = q.slice(1); if (!at.length) stops.push([col, null]); else for (const v of at) stops.push([col, len(v, L) / L]); }
  if (!stops.length) return null; stops[0][1] ??= 0; stops[stops.length - 1][1] ??= 1; for (let i = 1; i < stops.length; i++) if (stops[i][1] == null) { let j = i; while (stops[j][1] == null) j++; const p0 = stops[i - 1][1]; for (let q = i; q < j; q++) stops[q][1] = p0 + (stops[j][1] - p0) * (q - i + 1) / (j - i + 1); }
  const G = round ? g.createRadialGradient(cx, cy, 0, cx, cy, L) : g.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy); let last = 0; try { for (const [c, v] of stops) { last = Math.max(last, Math.min(1, Math.max(0, v))); G.addColorStop(last, c === 'transparent' ? 'rgba(0,0,0,0)' : c); } } catch { return null; } return G; // a kind of colouring this drawing does not know is left out
}
// Even stripes, as on a tick scale: every colour runs from one length to the next, and the last length is where it starts again.
function stripes(g, t, x, y, w, h) {
  const p = split(t.slice(t.indexOf('(') + 1, t.lastIndexOf(')')), ','), a = num(p[0]) || 0, along = a % 180 !== 0, L = along ? w : h, S = p.slice(1).flatMap((q) => { const [c, ...at] = split(q, ' '); return at.map((v) => [c, len(v, L)]); }), step = S.at(-1)?.[1]; if (!(step > 0.5)) return; for (let o = 0; o < L; o += step) for (let i = 1; i < S.length; i++) { const [c, from] = S[i - 1], to = S[i][1]; if (!see(c) || S[i][0] !== c) continue; const d = Math.min(to, L - o) - from; if (d <= 0) continue; g.fillStyle = c; if (along) g.fillRect(x + o + from, y, d, h); else g.fillRect(x, y + h - o - from - d, w, d); }
}
// One layer of a background, in its own place and size.
function layer(g, t, size, pos, x, y, w, h) {
  const [a = 'auto', b = 'auto'] = split(size ?? 'auto', ' '), W = a === 'auto' ? w : len(a, w), H = b === 'auto' ? h : len(b, h), [p = '0%', q = '0%'] = split(pos ?? '0% 0%', ' '), X = x + (p.endsWith('%') ? (w - W) * num(p) / 100 : num(p)), Y = y + (q.endsWith('%') ? (h - H) * num(q) / 100 : num(q)); if (t.startsWith('repeating')) { stripes(g, t, X, Y, W, H); return; } const G = gradient(g, t, X, Y, W, H); if (G) { g.fillStyle = G; g.fillRect(X, Y, W, H); }
}
function shape(g, s, x, y, w, h) {
  const c = s.clipPath, r = num(s.borderTopLeftRadius) * (s.borderTopLeftRadius.includes('%') ? Math.min(w, h) / 100 : 1); g.beginPath();
  if (c.startsWith('polygon')) { split(c.slice(8, -1), ',').forEach((p, i) => { const [a, b] = split(p, ' '); g[i ? 'lineTo' : 'moveTo'](x + len(a, w), y + len(b, h)); }); g.closePath(); return 1; }
  if (r > 0.5) { const q = Math.min(r, w / 2, h / 2); g.moveTo(x + q, y); g.arcTo(x + w, y, x + w, y + h, q); g.arcTo(x + w, y + h, x, y + h, q); g.arcTo(x, y + h, x, y, q); g.arcTo(x, y, x + w, y, q); g.closePath(); return 1; } g.rect(x, y, w, h); return 0;
}
function cover(g, i, x, y, w, h, fit, px = 0.5, py = 0.5) { const W = i.naturalWidth || i.width, H = i.naturalHeight || i.height; if (!W || !H) return; if (fit === 'fill') { g.drawImage(i, x, y, w, h); return; } const k = fit === 'contain' || fit === 'scale-down' ? Math.min(w / W, h / H) : Math.max(w / W, h / H), iw = W * k, ih = H * k; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.drawImage(i, x + (w - iw) * px, y + (h - ih) * py, iw, ih); g.restore(); }

// ---------- one box ----------
function box(g, s, x, y, w, h) {
  const bg = s.backgroundColor, im = s.backgroundImage, sh = s.boxShadow, shadows = sh !== 'none' ? split(sh, ',').map((t) => { const i = t.search(/-?[\d.]+px/), c = (t.slice(0, i) + t.slice(i).replace(/-?[\d.]+px|inset/g, '')).trim(), n = (t.slice(i).match(/-?[\d.]+px/g) ?? []).map(num); return { c, n, in: /inset/.test(t) }; }) : null;
  if (shadows && s.clipPath === 'none') for (const { c, n, in: q } of [...shadows].reverse()) { if (q || !see(c)) continue; g.fillStyle = c; if (n[2]) { g.save(); g.shadowColor = c; g.shadowBlur = n[2] * 1.5; g.shadowOffsetX = n[0]; g.shadowOffsetY = n[1]; shape(g, s, x, y, w, h); g.fill(); g.restore(); } else { const e = n[3] ?? 0; shape(g, s, x + n[0] - e, y + n[1] - e, w + e * 2, h + e * 2); g.fill(); } }
  if (see(bg) || im !== 'none') { shape(g, s, x, y, w, h); if (see(bg)) { g.fillStyle = bg; g.fill(); }
    if (im !== 'none') { const Z = split(s.backgroundSize, ','), P = split(s.backgroundPosition, ','); g.save(); shape(g, s, x, y, w, h); g.clip(); split(im, ',').map((t, i) => [t, Z[i % Z.length], P[i % P.length]]).reverse().forEach(([t, z, p]) => { if (!t.startsWith('url')) { layer(g, t, z, p, x, y, w, h); return; } const i = picture(t.slice(4, -1).replace(/^["']|["']$/g, '')); if (!i) return; const [a = '50%', b = '50%'] = split(p, ' '); cover(g, i, x, y, w, h, z.includes('contain') ? 'contain' : 'cover', num(a) / 100, num(b) / 100); }); g.restore(); } }
  const bt = num(s.borderTopWidth), br = num(s.borderRightWidth), bb = num(s.borderBottomWidth), bl = num(s.borderLeftWidth); if (bt || br || bb || bl) { if (num(s.borderTopLeftRadius) > 0.5) { g.strokeStyle = s.borderTopColor; g.lineWidth = bt; shape(g, s, x + bt / 2, y + bt / 2, w - bt, h - bt); if (see(s.borderTopColor)) g.stroke(); } else for (const [t, c, a, b, p, q] of [[bt, s.borderTopColor, x, y, w, bt], [bb, s.borderBottomColor, x, y + h - bb, w, bb], [bl, s.borderLeftColor, x, y, bl, h], [br, s.borderRightColor, x + w - br, y, br, h]]) if (t && see(c)) { g.fillStyle = c; g.fillRect(a, b, p, q); } }
  if (shadows) for (const { c, n, in: q } of [...shadows].reverse()) { if (!q || !see(c)) continue; const [dx = 0, dy = 0, , e = 0] = n; g.save(); shape(g, s, x, y, w, h); g.clip(); g.fillStyle = c; g.beginPath(); g.rect(x - 1, y - 1, w + 2, h + 2); g.rect(x + e + dx, y + e + dy, w - e * 2, h - e * 2); g.fill('evenodd'); g.restore(); }
}

// ---------- text ----------
const fontOf = (s) => `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`, up = (s, t) => (s.textTransform === 'uppercase' ? t.toUpperCase() : s.textTransform === 'capitalize' ? t.replace(/\b\w/g, (c) => c.toUpperCase()) : t), range = document.createRange();
function words(g, s, t, r) {
  if (!t || !r.width) return; const m = g.measureText(t), A = m.fontBoundingBoxAscent ?? r.height * 0.8, D = m.fontBoundingBoxDescent ?? r.height * 0.2, y = r.top + (r.height - A - D) / 2 + A, gap = r.width - m.width; // figures of one width are not on offer here, so the letters are spread to fit
  if (Math.abs(gap) > 0.7 && t.length > 1 && 'letterSpacing' in g) { const keep = g.letterSpacing; g.letterSpacing = `${num(keep) + gap / t.length}px`; g.fillText(t, r.left, y); g.letterSpacing = keep; } else g.fillText(t, r.left, y);
}
function text(g, n, s) {
  const d = n.data; if (!/\S/.test(d)) return; range.selectNodeContents(n); const R = [...range.getClientRects()].filter((r) => r.width > 0.1); if (!R.length || !see(s.color)) return;
  g.font = fontOf(s); g.fillStyle = s.color; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; if ('letterSpacing' in g) g.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing; const sh = s.textShadow; if (sh !== 'none') { const i = sh.search(/-?[\d.]+px/), v = (sh.slice(i).match(/-?[\d.]+px/g) ?? []).map(num); g.shadowColor = sh.slice(0, i).trim() || 'rgba(0,0,0,.6)'; g.shadowOffsetX = (v[0] ?? 0) * g._k; g.shadowOffsetY = (v[1] ?? 0) * g._k; g.shadowBlur = (v[2] ?? 0) * g._k; }
  if (R.length === 1 || Math.max(...R.map((r) => r.bottom)) - Math.min(...R.map((r) => r.top)) < R[0].height * 1.4) {
    let t = up(s, d.replace(/\s+/g, ' ').trim()); const r = { left: R[0].left, top: R[0].top, height: R[0].height, width: R[R.length - 1].right - R[0].left }, p = n.parentElement; if (s.textOverflow === 'ellipsis' && p.scrollWidth > p.clientWidth + 1) { const b = p.getBoundingClientRect(), room = b.right - r.left - num(s.paddingRight); if (r.width > room) { while (t.length > 1 && g.measureText(t + '…').width > room) t = t.slice(0, -1); t = t.trimEnd() + '…'; r.width = Math.min(room, g.measureText(t).width); } } words(g, s, t, r);
  } else { // several lines: find which words share one
    let line = null; const flush = () => { if (line) words(g, s, up(s, line.t), line); }; for (const m of d.matchAll(/\S+/g)) { range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length); const r = range.getBoundingClientRect(); if (!r.width) continue; if (line && Math.abs(r.top - line.top) < 3) { line.t += ' ' + m[0]; line.width = r.right - line.left; } else { flush(); line = { t: m[0], left: r.left, top: r.top, width: r.width, height: r.height }; } } flush();
  }
  g.shadowColor = 'transparent'; g.shadowBlur = g.shadowOffsetX = g.shadowOffsetY = 0;
}

// ---------- icons, maps and gauges ----------
function drawing(g, e, r) {
  const v = e.viewBox?.baseVal, vw = v?.width || r.width, vh = v?.height || r.height, k = Math.min(r.width / vw, r.height / vh); g.save(); g.translate(r.left + (r.width - vw * k) / 2 - (v?.x ?? 0) * k, r.top + (r.height - vh * k) / 2 - (v?.y ?? 0) * k); g.scale(k, k);
  const walk = (n) => { for (const c of n.children) {
    const s = css(c), t = c.tagName; if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') continue; g.save(); g.globalAlpha *= +s.opacity; const tr = c.transform?.baseVal; if (tr?.numberOfItems) { const m = tr.consolidate().matrix; g.transform(m.a, m.b, m.c, m.d, m.e, m.f); }
    if (t === 'g' || t === 'svg' || t === 'a') walk(c); else if (t === 'text') { g.font = fontOf(s); g.fillStyle = s.fill === 'none' ? s.color : s.fill; g.textAlign = { middle: 'center', end: 'right' }[s.textAnchor] ?? 'left'; g.textBaseline = 'alphabetic'; g.fillText(c.textContent, num(c.getAttribute('x') ?? 0), num(c.getAttribute('y') ?? 0)); } else if (SHAPES.has(t)) {
      const A = (n) => c[n].baseVal.value; let p; if (t === 'path') { const d = c.getAttribute('d'); p = paths.get(d); if (!p) { if (paths.size > 400) paths.clear(); paths.set(d, p = new Path2D(d)); } } else { p = new Path2D(); if (t === 'circle') p.arc(A('cx'), A('cy'), A('r'), 0, 7); else if (t === 'ellipse') p.ellipse(A('cx'), A('cy'), A('rx'), A('ry'), 0, 0, 7); else if (t === 'rect') p.rect(A('x'), A('y'), A('width'), A('height')); else if (t === 'line') { p.moveTo(A('x1'), A('y1')); p.lineTo(A('x2'), A('y2')); } else { const q = (c.getAttribute('points') ?? '').trim().split(/[\s,]+/).map(Number); for (let i = 0; i < q.length; i += 2) p[i ? 'lineTo' : 'moveTo'](q[i], q[i + 1]); if (t === 'polygon') p.closePath(); } }
      if (s.fill !== 'none' && see(s.fill)) { const a = g.globalAlpha; g.globalAlpha = a * s.fillOpacity; g.fillStyle = s.fill; g.fill(p, s.fillRule); g.globalAlpha = a; }
      if (s.stroke !== 'none' && see(s.stroke)) { const a = g.globalAlpha; g.globalAlpha = a * s.strokeOpacity; g.strokeStyle = s.stroke; g.lineWidth = num(s.strokeWidth) / (s.vectorEffect === 'non-scaling-stroke' ? k : 1); g.lineCap = s.strokeLinecap; g.lineJoin = s.strokeLinejoin; const da = s.strokeDasharray; if (da && da !== 'none') { const P = c.pathLength?.baseVal || 0, q = P ? (c._len ??= c.getTotalLength()) / P : 1, D = da.split(/[\s,]+/).map((x) => num(x) * q); if (D.some((x) => x)) g.setLineDash(D); } if (!(da && da !== 'none' && num(da) === 0 && t === 'path' && c.pathLength?.baseVal)) g.stroke(p); g.setLineDash([]); g.globalAlpha = a; }
    } g.restore(); } }; walk(e); g.restore();
}

// ---------- form fields ----------
function field(g, e, s, r) {
  if (e.type === 'range') {
    const f = (e.value - e.min) / ((e.max - e.min) || 1), hsv = e.classList.contains('hsv'), v = (n, d) => s.getPropertyValue(n).trim() || d, tw = hsv ? 16 : 22, y = r.top + r.height / 2, x = r.left + tw / 2 + f * (r.width - tw);
    if (hsv) { g.fillStyle = gradient(g, v('--t', 'linear-gradient(90deg,#888,#888)').replace(/linear-gradient\(\s*90deg/, 'linear-gradient(90deg'), r.left, y - 12, r.width, 24) ?? '#888'; g.fillRect(r.left, y - 12, r.width, 24); g.fillStyle = '#000'; g.fillRect(x - 9, y - 17, 18, 34); g.fillStyle = '#fff'; g.fillRect(x - 8, y - 16, 16, 32); g.fillStyle = v('--c', '#fff'); g.fillRect(x - 5, y - 13, 10, 26); }
    else { const red = v('--ndl', '#ff4b27'); g.fillStyle = 'rgba(238,241,240,.5)'; for (let i = 0; i < 10; i++) g.fillRect(r.left + r.width * i / 10, y - 6, 1, 12); g.fillStyle = v('--line', '#363c3f'); g.fillRect(r.left, y + 4, r.width, 2); g.fillStyle = red; g.fillRect(r.left, y + 4, x - r.left, 2); g.fillRect(x - 2, y - 15, 4, 30); } return;
  }
  const t = e.value || e.placeholder; if (!t || e.type === 'checkbox' || e.type === 'file') return; g.font = fontOf(s); if ('letterSpacing' in g) g.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing; g.fillStyle = s.color; if (!e.value) g.globalAlpha *= 0.55; g.textBaseline = 'middle'; const mid = s.textAlign === 'center'; g.textAlign = mid ? 'center' : 'left'; g.save(); g.beginPath(); g.rect(r.left, r.top, r.width, r.height); g.clip(); g.fillText(up(s, t), mid ? r.left + r.width / 2 : r.left + num(s.paddingLeft) + num(s.borderLeftWidth), r.top + r.height / 2 + 1); g.restore();
}

// ---------- the walk through the page ----------
// Decorations that exist only in the style sheet.
function extra(g, e, which, r, ps) {
  const s = getComputedStyle(e, which); if (s.content === 'none' || s.content === 'normal' || s.display === 'none') return; const t = s.content.replace(/^"|"$/g, ''); if (t) return; // an arrow in front of a name is all the text there is, and the page reads well without it
  if (s.position !== 'absolute') return; const w = num(s.width), h = num(s.height); if (!w || !h) return; const x = r.left + num(ps.borderLeftWidth) + num(s.left), y = r.top + num(ps.borderTopWidth) + num(s.top); g.save(); g.globalAlpha *= +s.opacity; if (s.transform !== 'none') { const m = s.transform.match(/-?[\d.e-]+/g).map(Number), cx = x + w / 2, cy = y + h / 2; if (m.length === 6) { g.translate(cx, cy); g.transform(...m); g.translate(-cx, -cy); } } box(g, s, x, y, w, h); g.restore();
}
// Children from back to front, as [element, height in the pile].
const order = (e) => { let hard = false; const L = [...e.children].map((c, i) => { const s = css(c), v = s.position === 'static' ? -0.5 : s.zIndex === 'auto' ? 0 : +s.zIndex; if (v !== -0.5) hard = true; return [c, v, i]; }); return hard ? L.sort((a, b) => a[1] - b[1] || a[2] - b[2]) : L; };
function node(g, e, clip, skip, top) {
  const s = css(e); if (s.display === 'none' || (skip && skip(e))) return; const op = top ? 1 : +s.opacity; if (op < 0.02) return; const tag = e.tagName, r = e.getBoundingClientRect(), hid = s.visibility === 'hidden', open = s.display === 'contents' || (!r.width && !r.height);
  if (!open && (r.right < clip[0] || r.left > clip[2] || r.bottom < clip[1] || r.top > clip[3]) && s.overflow !== 'visible') return;
  g.save(); if (op < 1) g.globalAlpha *= op; let c = clip;
  if (!hid && !open) {
    const tf = s.transform; let done = false; if (tf !== 'none' && tf.startsWith('matrix(')) { const m = tf.match(/-?[\d.e-]+/g).map(Number); if (Math.abs(m[1]) > 1e-3 || Math.abs(m[2]) > 1e-3) { const w = e.offsetWidth || r.width, h = e.offsetHeight || r.height, cx = r.left + r.width / 2, cy = r.top + r.height / 2; g.save(); g.translate(cx, cy); g.transform(m[0], m[1], m[2], m[3], 0, 0); box(g, s, -w / 2, -h / 2, w, h); g.restore(); done = true; } }
    if (!done) box(g, s, r.left, r.top, r.width, r.height); if (s.clipPath !== 'none') { shape(g, s, r.left, r.top, r.width, r.height); g.clip(); }
    if (tag === 'svg') { drawing(g, e, r); g.restore(); return; }
    if (tag === 'IMG') { if (e.complete && e.naturalWidth) cover(g, e, r.left, r.top, r.width, r.height, s.objectFit === 'none' ? 'fill' : s.objectFit); else { if (e.loading === 'lazy') e.loading = 'eager'; if (!e._late) { e._late = 1; e.addEventListener('load', () => late.on?.(), { once: true }); } } g.restore(); return; }
    if (tag === 'CANVAS') { if (e.width && e.height) g.drawImage(e, r.left, r.top, r.width, r.height); g.restore(); return; } if (tag === 'INPUT' || tag === 'TEXTAREA') { field(g, e, s, r); g.restore(); return; }
    if (s.overflowX !== 'visible' || s.overflowY !== 'visible') { c = [Math.max(clip[0], r.left), Math.max(clip[1], r.top), Math.min(clip[2], r.right), Math.min(clip[3], r.bottom)]; if (c[2] <= c[0] || c[3] <= c[1]) { g.restore(); return; } g.beginPath(); g.rect(c[0], c[1], c[2] - c[0], c[3] - c[1]); g.clip(); }
    extra(g, e, '::before', r, s);
  }
  if (!hid) for (const n of e.childNodes) if (n.nodeType === 3) text(g, n, s); let aft = !hid && !open; if (e.children.length) for (const [k, z] of order(e)) { if (aft && z > 0) { extra(g, e, '::after', r, s); aft = false; } node(g, k, c, skip); } if (aft) extra(g, e, '::after', r, s);
  // how far a list has been scrolled
  if (!hid && e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(s.overflowY)) { const H = r.height, L = Math.max(24, H * H / e.scrollHeight), y = r.top + (H - L) * e.scrollTop / (e.scrollHeight - e.clientHeight); g.fillStyle = 'rgba(238,241,240,.35)'; g.fillRect(r.right - 4, y, 3, L); }
  g.restore();
}
// Draws `roots` as they stand in the window. x, y: the window point in the corner of the canvas; k: canvas pixels per window pixel.
export function drawPage(g, roots, { x = 0, y = 0, w = innerWidth, h = innerHeight, k = 1, skip = null } = {}) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height); g.setTransform(k, 0, 0, k, -x * k, -y * k); g._k = k; g.globalAlpha = 1; g.imageSmoothingQuality = 'medium';
  for (const e of roots) { if (!e || !e.isConnected) continue; if (e.tagName === 'DIALOG') { g.fillStyle = 'rgba(5,6,7,.72)'; g.fillRect(x, y, w, h); } node(g, e, [x, y, x + w, y + h], skip, true); }
}
