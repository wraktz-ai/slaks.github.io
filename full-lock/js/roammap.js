// Pictures of the open world from above: the little map beside the speed, and the big one to look at and point on.
import { EDGE, shore } from './citymap.js';
import { icon } from './dom.js';
import { clamp } from './util.js';

export const INK = '#0b0d0e', SEA = '#142029', LAND = '#282d30', TOWN = '#343a3d', ROAD = '#dde2e1', LOOPC = '#ffb733', PARK = '#2c4436', HUTS = '#495154', WAY = '#5cb8ff', AMB = '#ffb733', NDL = '#ff4b27';
const WIDE = { ave: 15, st: 10, exp: 15, ramp: 8, coast: 11, touge: 10, rural: 10, dock: 11, strip: 26 };
// Map metres: right is east, down is south.
export const E = (x) => -x - EDGE.e0, N = (z) => EDGE.n1 - z, X = (e) => -(e + EDGE.e0), Z = (n) => EDGE.n1 - n, SIZE = [EDGE.e1 - EDGE.e0, EDGE.n1 - EDGE.n0];

// Draws one of the menu's icons on a canvas, with its middle at x, y.
const GL = {};
export function glyph(g, name, x, y, size, col) {
  const L = (GL[name] ??= [...icon(name).children].map((c) => { const p = c.tagName === 'circle' ? new Path2D() : new Path2D(c.getAttribute('d')); if (c.tagName === 'circle') p.arc(+c.getAttribute('cx'), +c.getAttribute('cy'), +c.getAttribute('r'), 0, 7); return { p, w: +(c.getAttribute('stroke-width') ?? 2), f: c.getAttribute('fill') === 'currentColor' }; }));
  g.save(); g.translate(x - size / 2, y - size / 2); g.scale(size / 24, size / 24); g.strokeStyle = g.fillStyle = col; g.lineCap = 'butt'; g.lineJoin = 'round'; for (const { p, w, f } of L) { if (f) g.fill(p); g.lineWidth = w * 1.25; g.stroke(p); } g.restore();
}

// The whole map as shapes, worked out once.
let kept = null;
export function shapes(map) {
  if (kept?.map === map) return kept; const line = (e) => { const p = new Path2D(); p.moveTo(E(e.a.x), N(e.a.z)); for (let i = 0; i < e.n; i++) p.lineTo(E(e.X[i]), N(e.Z[i])); p.lineTo(E(e.b.x), N(e.b.z)); return p; }, S = { map, roads: [], loop: [], land: new Path2D(), huts: new Path2D(), parks: new Path2D(), town: new Path2D() };
  for (const e of map.edges) (e.deck ? S.loop : S.roads).push([line(e), WIDE[e.kind]]);
  // the coast, found by walking down every column until the sea begins
  const st = 14; S.land.moveTo(0, 0); for (let e = EDGE.e0; e <= EDGE.e1 + 1; e += st) { let a = EDGE.n0, b = EDGE.n1; for (let k = 0; k < 14; k++) { const m = (a + b) / 2; if (shore(e, m) > 0) b = m; else a = m; } S.land.lineTo(e - EDGE.e0, EDGE.n1 - (a + b) / 2); } S.land.lineTo(SIZE[0], 0); S.land.closePath();
  const box = (p, x, z, r, w, d) => { const s = Math.sin(r), c = Math.cos(r), P = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [x + (c * i * w + s * j * d) / 2, z + (c * j * d - s * i * w) / 2]); P.forEach(([a, b], i) => (i ? p.lineTo(E(a), N(b)) : p.moveTo(E(a), N(b)))); p.closePath(); };
  for (const b of [...map.build, ...map.sheds]) box(S.huts, b.x, b.z, b.r, b.w, b.d); for (const p of map.parks) (p.kind === 'green' ? S.parks : S.town).rect(p.e0 - EDGE.e0, EDGE.n1 - p.n1, p.e1 - p.e0, p.n1 - p.n0); return (kept = S);
}
// Draws the map with whatever scale and turn the canvas already has. thin: how much wider roads become on small pictures.
export function drawPlan(g, map, thin = 1) {
  const S = shapes(map); g.lineCap = g.lineJoin = 'round'; g.fillStyle = LAND; g.fill(S.land); g.fillStyle = PARK; g.fill(S.parks); g.fillStyle = HUTS; g.fill(S.huts);
  g.strokeStyle = INK; for (const [p, w] of S.roads) { g.lineWidth = w * thin + 7; g.stroke(p); } g.strokeStyle = ROAD; for (const [p, w] of S.roads) { g.lineWidth = w * thin; g.stroke(p); } g.strokeStyle = INK; for (const [p, w] of S.loop) { g.lineWidth = w * thin + 7; g.stroke(p); } g.strokeStyle = LOOPC; for (const [p, w] of S.loop) { g.lineWidth = w * thin; g.stroke(p); }
}
let pic = null; const PX = 0.56;
export function picture(map) { if (pic?.map === map) return pic; const c = document.createElement('canvas'); c.width = Math.round(SIZE[0] * PX); c.height = Math.round(SIZE[1] * PX); const g = c.getContext('2d'); g.scale(PX, PX); drawPlan(g, map, 1.15); return (pic = { map, c, k: PX }); }

// The little map. It turns with the car, and pins outside it wait at its edge.
export class MiniMap {
  constructor(s, px = 134) { this.s = s; const r = Math.min(2, window.devicePixelRatio || 1); this.el = document.createElement('canvas'); this.el.className = 'r-map'; this.el.width = this.el.height = Math.round(px * r); this.g = this.el.getContext('2d'); this.z = 0.4; this.k = r; }
  draw() {
    const { g, s, el } = this, n = el.width, P = picture(s.map), G = s.me.view.group, x = G.position.x, z = G.position.z, a = G.rotation.y, want = (s.me.car.speed > 34 ? 0.27 : 0.4) * this.k; this.z += (want - this.z) * 0.06; const k = this.z, cy = n * 0.62, sn = Math.sin(a), cs = Math.cos(a);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.fillStyle = SEA; g.fillRect(0, 0, n, n); g.setTransform(cs * k / P.k, sn * k / P.k, -sn * k / P.k, cs * k / P.k, n / 2, cy); g.drawImage(P.c, -E(x) * P.k, -N(z) * P.k); g.setTransform(1, 0, 0, 1, 0, 0);
    // from metres to this picture
    const to = (px, pz) => { const u = (x - px) * k, v = (z - pz) * k; return [n / 2 + cs * u - sn * v, cy + sn * u + cs * v]; }; const W = s.way?.line; if (W?.length > 1) { g.beginPath(); W.forEach(([a1, b1], i) => { const [u, v] = to(a1, b1); if (i) g.lineTo(u, v); else g.moveTo(u, v); }); g.lineWidth = 4.4 * this.k; g.strokeStyle = WAY; g.lineJoin = 'round'; g.stroke(); }
    const dot = (u, v, r, c, line = INK) => { g.beginPath(); g.arc(u, v, r * this.k, 0, 7); g.fillStyle = c; g.fill(); g.lineWidth = 1.2 * this.k; g.strokeStyle = line; g.stroke(); };
    s.traffic?.each?.((c) => { const [u, v] = to(c.x, c.z); if (u > 0 && v > 0 && u < n && v < n) dot(u, v, c.cop ? 3.2 : 1.7, c.cop ? '#3f8cff' : '#b9bec6'); }); for (const o of s.others) if (!o.away && !o.rail) { const [u, v] = to(o.car.x, o.car.z); dot(clamp(u, 6, n - 6), clamp(v, 6, n - 6), 3.4, o.cop ? '#3f8cff' : AMB); }
    for (const p of s.pins?.() ?? []) { let [u, v] = to(p.x, p.z); const m = 9 * this.k, out = u < m || v < m || u > n - m || v > n - m; if (out && !p.keep) continue; u = clamp(u, m, n - m); v = clamp(v, m, n - m); dot(u, v, p.icon ? 7.6 : p.keep ? 5.4 : 4, p.col ?? '#fff'); if (p.icon) glyph(g, p.icon, u, v, 10.5 * this.k, p.ink ?? INK); }
    g.save(); g.translate(n / 2, cy); g.beginPath(); const q = this.k; g.moveTo(0, -7.5 * q); g.lineTo(5.6 * q, 6 * q); g.lineTo(0, 3.2 * q); g.lineTo(-5.6 * q, 6 * q); g.closePath(); g.fillStyle = NDL; g.fill(); g.lineWidth = 1.6 * q; g.strokeStyle = '#fff'; g.lineJoin = 'round'; g.stroke(); g.restore();
  }
}
