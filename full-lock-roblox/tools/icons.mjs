// Turns the web game's icons (SVG strokes on a 24 grid) into control points for Path2D, so Roblox can draw them without any uploaded picture.
// Run: node tools/icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const src = readFileSync(new URL('../../full-lock/js/dom.js', import.meta.url), 'utf8'), P = new Function(`return {${src.split('const P = {')[1].split('\n};')[0]}}`)();
const SKIP = new Set(['full', 'share', 'vr', 'undo', 'redo', 'copy', 'flip', 'image', 'text', 'shape', 'bike', 'helmet', 'siren', 'down', 'eye', 'mute', 'fist']);
const attr = (s, k) => s.match(new RegExp(`${k}="([^"]*)"`))?.[1], num = (s) => (s.match(/-?(?:\d*\.\d+|\d+)(?:e-?\d+)?/gi) ?? []).map(Number);
// An arc as cubic curves.
function arc(x0, y0, rx, ry, rot, large, sweep, x, y) {
  if (!rx || !ry || (x0 === x && y0 === y)) return [[x0, y0, x, y, x, y]]; const p = rot * Math.PI / 180, c = Math.cos(p), s = Math.sin(p), dx = (x0 - x) / 2, dy = (y0 - y) / 2, a = c * dx + s * dy, b = -s * dx + c * dy, l = a * a / rx / rx + b * b / ry / ry; if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
  const q = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * b * b - ry * ry * a * a) / (rx * rx * b * b + ry * ry * a * a))), u = q * rx * b / ry, v = -q * ry * a / rx, cx = c * u - s * v + (x0 + x) / 2, cy = s * u + c * v + (y0 + y) / 2, t0 = Math.atan2((b - v) / ry, (a - u) / rx); let d = Math.atan2((-b - v) / ry, (-a - u) / rx) - t0; if (sweep && d < 0) d += 2 * Math.PI; if (!sweep && d > 0) d -= 2 * Math.PI;
  const n = Math.ceil(Math.abs(d) / 1.58), out = [], k = 4 / 3 * Math.tan(d / n / 4), at = (t) => [cx + c * rx * Math.cos(t) - s * ry * Math.sin(t), cy + s * rx * Math.cos(t) + c * ry * Math.sin(t)], dt = (t) => [-c * rx * Math.sin(t) - s * ry * Math.cos(t), -s * rx * Math.sin(t) + c * ry * Math.cos(t)];
  for (let i = 0; i < n; i++) { const t = t0 + d * i / n, e = t0 + d * (i + 1) / n, A = at(t), B = at(e), D = dt(t), E = dt(e); out.push([A[0] + k * D[0], A[1] + k * D[1], B[0] - k * E[0], B[1] - k * E[1], ...B]); } return out;
}
// d -> [{ closed, pts: [[x, y, left x, left y, right x, right y]] }], tangents relative
function path(d) {
  const out = []; let cur = null, x = 0, y = 0, sx = 0, sy = 0; const start = () => { cur = { closed: false, pts: [[x, y, 0, 0, 0, 0]] }; out.push(cur); }, line = (X, Y) => { cur ?? start(); cur.pts.push([X, Y, 0, 0, 0, 0]); x = X; y = Y; }, cub = (a, b, c, e, X, Y) => { cur ?? start(); const l = cur.pts.at(-1); l[4] = a - x; l[5] = b - y; cur.pts.push([X, Y, c - X, e - Y, 0, 0]); x = X; y = Y; };
  for (const [, c, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    let n = num(rest); const r = c === c.toLowerCase(), C = c.toUpperCase(); if (C === 'A') { const t = rest.replace(/,/g, ' ').trim(); n = []; const re = /(-?[\d.]+)\s*(-?[\d.]+)\s*(-?[\d.]+)\s*([01])\s*([01])\s*(-?(?:\d*\.\d+|\d+))\s*(-?(?:\d*\.\d+|\d+))/g; for (const m of t.matchAll(re)) n.push(...m.slice(1).map(Number)); }
    if (C === 'Z') { cur.closed = true; const p = cur.pts, l = p.at(-1), f = p[0]; if (Math.hypot(l[0] - f[0], l[1] - f[1]) < 1e-3) { f[2] = l[2]; f[3] = l[3]; p.pop(); } x = sx; y = sy; cur = null; continue; }
    const w = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, A: 7 }[C]; if (!w) throw new Error('unknown command ' + c); for (let i = 0; i < n.length; i += w) { const a = n.slice(i, i + w), ox = r ? x : 0, oy = r ? y : 0; if (C === 'M') { if (i) line(ox + a[0], oy + a[1]); else { x = sx = ox + a[0]; y = sy = oy + a[1]; cur = null; start(); } } else if (C === 'L') line(ox + a[0], oy + a[1]); else if (C === 'H') line(ox + a[0], y); else if (C === 'V') line(x, oy + a[0]); else if (C === 'S') { const l = cur.pts.at(-1); cub(x - l[2], y - l[3], ox + a[0], oy + a[1], ox + a[2], oy + a[3]); } else if (C === 'C') cub(ox + a[0], oy + a[1], ox + a[2], oy + a[3], ox + a[4], oy + a[5]); else for (const q of arc(x, y, a[0], a[1], a[2], a[3], a[4], ox + a[5], oy + a[6])) cub(...q); }
  } return out;
}
const circle = (cx, cy, r) => { const k = 0.5523 * r; return { closed: true, pts: [[cx + r, cy, 0, -k, 0, k], [cx, cy + r, k, 0, -k, 0], [cx - r, cy, 0, k, 0, -k], [cx, cy - r, -k, 0, k, 0]] }; };
const f = (v) => String(+(v / 24).toFixed(4)), L = [];
for (const [name, svg] of Object.entries(P)) {
  if (SKIP.has(name)) continue; const strokes = [];
  for (const [e] of svg.matchAll(/<(?:path|circle)[^>]*>/g)) {
    const w = +(attr(e, 'stroke-width') ?? 1.8), T = attr(e, 'transform') ?? '', [tx = 0, ty = 0] = num(T.match(/translate\(([^)]*)\)/)?.[1] ?? ''), [k = 1] = num(T.match(/scale\(([^)]*)\)/)?.[1] ?? ''), full = /fill="currentColor"/.test(e);
    for (const s of e.startsWith('<circle') ? [circle(+attr(e, 'cx'), +attr(e, 'cy'), +attr(e, 'r'))] : path(attr(e, 'd'))) {
      s.pts = s.pts.map(([x, y, a, b, c, d]) => [x * k + tx, y * k + ty, a * k, b * k, c * k, d * k]); if (s.pts.length === 2 && Math.hypot(s.pts[0][0] - s.pts[1][0], s.pts[0][1] - s.pts[1][1]) < 1e-3) { strokes.push([w / 2, circle(s.pts[0][0], s.pts[0][1], w / 4)]); continue; }
      if (!full) { strokes.push([w * k, s]); continue; }
      // a filled shape is drawn as rings, one inside the other
      const xs = s.pts.map((p) => p[0]), ys = s.pts.map((p) => p[1]), mx = name === 'play' || name === 'skip' ? xs.reduce((a, b) => a + b) / xs.length : (Math.min(...xs) + Math.max(...xs)) / 2, my = name === 'star' ? 12.6 : ys.reduce((a, b) => a + b) / ys.length, R = Math.max(...s.pts.map((p) => Math.hypot(p[0] - mx, p[1] - my))), n = Math.max(1, Math.round(R / 2.2)); for (let i = 0; i < n; i++) { const q = 1 - (i + 0.35) / n; strokes.push([R / n * 1.12, { closed: true, pts: s.pts.map(([x, y, a, b, c, d]) => [mx + (x - mx) * q, my + (y - my) * q, a * q, b * q, c * q, d * q]) }]); }
    }
  }
  L.push(`\t${/^\w+$/.test(name) && !['end'].includes(name) ? name : `["${name}"]`} = { ${strokes.map(([w, s]) => `{ ${f(w)}, ${s.closed}, { ${s.pts.map((p) => p.map(f).join(', ')).join(', ')} } }`).join(', ')} },`);
}
writeFileSync(new URL('../src/client/Icons.luau', import.meta.url), `--!strict\n-- Icons as strokes: { thickness, closed, { x, y, left tangent x, y, right tangent x, y, … } }, all as shares of the icon's size.\n-- Made by tools/icons.mjs from the web game.\nreturn {\n${L.join('\n')}\n} :: { [string]: { any } }\n`); console.log(L.length, 'icons');
