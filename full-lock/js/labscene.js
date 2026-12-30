// The look of the crash lab: tar, painted lanes, a concrete block, ramps, a crane and a cliff.
import * as THREE from '../vendor/three.module.min.js';
import { canvas, lin, noise, Mesher } from './world.js';
import { roadMaterial } from './surfaces.js';
import { containers, rockMat } from './props.js';
import { grow } from './plants.js';
import { EDGE, HIT, LANES, SOLID, TESTS, TOP, WIDE, cliff } from './labplan.js';
import { lerp, rng } from './util.js';

const WHITE = [0.62, 0.62, 0.6], YELLOW = [0.7, 0.42, 0.02], BLACK = [0.015, 0.015, 0.016], CONC = [0.95, 0.94, 0.9], over = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };

export function crashLab(w) {
  const X0 = -118, X1 = 214, Z0 = -160, Z1 = 132, plain = w.tex(canvas(8, 8, (g) => { g.fillStyle = 'rgb(0,128,0)'; g.fillRect(0, 0, 8, 8); }));
  // tar
  { const M = new Mesher(), c = 8, nx = Math.ceil((X1 - X0) / c), nz = Math.ceil((Z1 - Z0) / c); for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = lerp(X0, X1, i / nx), z = lerp(Z0, Z1, j / nz), v = 0.9 + noise(x * 0.05, z * 0.05) * 0.24; M.v(x, 0, z, 0, 1, 0, i / nx, j / nz, [v, v, v], null); } for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; M.i.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); } w.add(M.geometry(), w.roadMat = w.mat(roadMaterial(w, plain))); }
  // paint
  const P = new Mesher(), rect = (x0, z0, x1, z1, c, y = 0.011) => P.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], c), stripes = (x0, z0, x1, z1) => { const n = Math.round((x1 - x0) / 0.8); for (let k = 0; k < n; k++) { const a = lerp(x0, x1, k / n), b = lerp(x0, x1, (k + 1) / n), s = 0.5; P.quad([a, 0.012, z1], [b, 0.012, z1], [b - s, 0.012, z0], [a - s, 0.012, z0], k & 1 ? BLACK : YELLOW); } };
  const lanes = Object.entries(LANES).filter(([k]) => k !== 'cliff' && k !== 'drop'); for (const [k, x] of lanes) { const end = (TESTS[k].z ?? HIT) - 1.2; for (const s of [-3.3, 3.3]) rect(x + s - 0.07, -62, x + s + 0.07, end, WHITE); for (let m = 10; m <= 110; m += 10) if (end - m > -62) rect(x - 3.3, end - m - 0.06, x - 2.4, end - m + 0.06, WHITE); stripes(x - 3.2, end - 0.4, x + 3.2, end + 0.7); }
  { const x = LANES.drop; for (const [r, q, c] of [[5.2, 4.6, YELLOW], [3.4, 2.9, WHITE], [1.2, 0.02, YELLOW]]) { const n = 40; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, y = 0.012, V = (R, t) => [x + Math.cos(t) * R, y, Math.sin(t) * R]; P.quad(V(q, a), V(q, b), V(r, b), V(r, a), c); } } }
  w.add(P.geometry(), w.surface({ p: { vertexColors: true, side: THREE.DoubleSide, ...over } }));
  // names of the lanes, read from behind the wheel
  const names = Object.keys(TESTS), T = new Mesher(), sheet = w.tex(canvas(1024, 1280, (g) => { g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; names.forEach((k, i) => { g.font = "900 112px 'Barlow Condensed',sans-serif"; g.fillText(`${String(i + 1).padStart(2, '0')}  ${TESTS[k].name.toUpperCase()}`, 512, i * 128 + 68, 980); }); })); names.forEach((k, i) => { if (LANES[k] == null || k === 'cliff') return; const x = LANES[k], z = k === 'drop' ? -9 : (TESTS[k].z ?? HIT) - 14, v1 = 1 - i * 0.1 - 0.004, v0 = 1 - (i + 1) * 0.1 + 0.004; T.quad([x + 2.9, 0.013, z - 1.6], [x - 2.9, 0.013, z - 1.6], [x - 2.9, 0.013, z + 2.4], [x + 2.9, 0.013, z + 2.4], WHITE, [0, v0, 1, v1]); });
  w.add(T.geometry(), w.mat(new THREE.MeshLambertMaterial({ map: sheet, alphaTest: 0.4, vertexColors: true, side: THREE.DoubleSide, ...over })));
  // concrete, steel post and ramps
  const C = new Mesher(), S = w.solid, face = (a, b, c, d, W, H, col = CONC) => C.quad(a, b, c, d, col, [0, 0, W / 4.2, H / 4.2]);
  for (const s of SOLID) {
    if (s.k === 'box') { const a = s.x - s.hw, b = s.x + s.hw, f = s.z - s.hl, k = s.z + s.hl, h = s.h; face([b, 0, f], [a, 0, f], [a, h, f], [b, h, f], b - a, h); face([a, 0, k], [b, 0, k], [b, h, k], [a, h, k], b - a, h); face([a, 0, f], [a, 0, k], [a, h, k], [a, h, f], k - f, h); face([b, 0, k], [b, 0, f], [b, h, f], [b, h, k], k - f, h); face([a, h, k], [b, h, k], [b, h, f], [a, h, f], b - a, k - f, CONC.map((v) => v * 1.1)); const n = Math.round((b - a) / 0.5); for (let i = 0; i < n; i++) { const x = lerp(b, a, i / n), x2 = lerp(b, a, (i + 1) / n), q = 0.22; S.quad([x, h - 0.34, f - 0.006], [x2, h - 0.34, f - 0.006], [Math.max(a, x2 - q), h - 0.06, f - 0.006], [Math.max(a, x - q), h - 0.06, f - 0.006], i & 1 ? BLACK : YELLOW); } }
    else if (s.k === 'post') { for (let i = 0; i < 9; i++) { const g = new THREE.CylinderGeometry(s.r, s.r, s.h / 9, 20); g.translate(s.x, s.h * (i + 0.5) / 9, s.z); w.add(g, i & 1 ? (w._pk ??= w.surface({ std: true, p: { color: '#17181a', roughness: 0.5 } })) : (w._py ??= w.surface({ std: true, p: { color: '#d99a00', roughness: 0.45 } })), { cast: true }); } S.box(s.x, 0, s.z, 1.5, 0.06, 1.5, 0, lin('#8f9296')); }
    else { const { x, z, len, hw, h } = s, e = z + len, deck = lin('#5f6469'), side = lin('#c98d08'); S.quad([x + hw, 0.01, z], [x - hw, 0.01, z], [x - hw, h, e], [x + hw, h, e], deck); S.quad([x + hw, 0, e], [x + hw, 0.01, z], [x + hw, h, e], [x + hw, h, e], side); S.quad([x - hw, 0.01, z], [x - hw, 0, e], [x - hw, h, e], [x - hw, h, e], side); S.quad([x - hw, 0, e], [x + hw, 0, e], [x + hw, h, e], [x - hw, h, e], lin('#3b3e42')); for (let k = 1; k < Math.floor(len / 0.9); k++) { const u = k * 0.9 / len; S.quad([x + hw, h * u + 0.012, z + len * u], [x - hw, h * u + 0.012, z + len * u], [x - hw, h * (u + 0.06 / len) + 0.012, z + len * u + 0.06], [x + hw, h * (u + 0.06 / len) + 0.012, z + len * u + 0.06], lin('#8b9197')); } for (const m of [-1, 1]) S.quad([x + m * hw + 0.05, 0.014, z], [x + m * hw - 0.05, 0.014, z], [x + m * hw - 0.05, h + 0.014, e], [x + m * hw + 0.05, h + 0.014, e], lin('#e0a413')); }
  }
  w.add(C.geometry(), w.surface({ grime: 0.6, p: { map: w.art.wall_c, vertexColors: true } }), { cast: true });
  crane(w, LANES.drop); hill(w);
  // the edge of the place: stacked boxes and trees
  const r = rng(12), B = []; for (let x = X0 + 6; x < 96; x += 13) { if (r() < 0.8) { const h = 1 + Math.floor(r() * 2.6); for (let k = 0; k < h; k++) B.push([x, k * 2.6, Z1 - 5, 1.5708]); } } for (let z = Z0 + 10; z < Z1 - 12; z += 13) if (r() < 0.75) { const h = 1 + Math.floor(r() * 2.4); for (let k = 0; k < h; k++) B.push([X0 + 3, k * 2.6, z, 0]); } containers(w, B, { cast: true });
  const G = []; for (let k = 0; k < 170 * w.q.trees; k++) { const a = r() * Math.PI * 2, R = 190 + r() * 120, x = 40 + Math.cos(a) * R, z = Math.sin(a) * R * 0.95; if (x > X0 - 4 && x < X1 + 4 && z > Z0 - 4 && z < Z1 + 4) continue; G.push({ x, z, y: -0.1 }); } grow(w, G, [['jac', 0.6, 0.38, 0.66], ['isl1', 0.4, 1.5, 2.3]]);
}

// A lattice tower with a jib. Cars are let go from under its hook.
function crane(w, x) {
  const M = new Mesher(), Y = lin('#d79a10'), G = lin('#4b4e53'), H = 66, a = 1.1, cx = x - 9, bar = (p, q, t = 0.09, c = Y) => { const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...d), u = d.map((v) => v / l), s = Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], n = [u[1] * s[2] - u[2] * s[1], u[2] * s[0] - u[0] * s[2], u[0] * s[1] - u[1] * s[0]], nl = Math.hypot(...n), e = n.map((v) => v / nl * t), f = [(u[1] * e[2] - u[2] * e[1]), (u[2] * e[0] - u[0] * e[2]), (u[0] * e[1] - u[1] * e[0])], P = (o, i, j) => [o[0] + e[0] * i + f[0] * j, o[1] + e[1] * i + f[1] * j, o[2] + e[2] * i + f[2] * j]; for (const [i, j, k, m] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) M.quad(P(p, i, j), P(p, k, m), P(q, k, m), P(q, i, j), c); };
  for (const i of [-a, a]) for (const j of [-a, a]) bar([cx + i, 0, j], [cx + i, H, j], 0.11); for (let y = 0; y < H; y += 2.2) for (const s of [-a, a]) { const f = Math.round(y / 2.2) & 1 ? 1 : -1; bar([cx - a * f, y, s], [cx + a * f, y + 2.2, s], 0.05); bar([cx + s, y, -a * f], [cx + s, y + 2.2, a * f], 0.05); }
  for (const s of [-0.6, 0.6]) { bar([cx - 9, H, s], [x + 6, H, s], 0.09); } bar([cx - 9, H + 1.5, 0], [x + 6, H + 0.6, 0], 0.09); for (let k = 0; k < 14; k++) { const u = cx - 9 + k * (x + 15 - cx) / 14; bar([u, H, -0.6], [u + 0.9, H + 1.2, 0], 0.04); bar([u, H, 0.6], [u + 0.9, H + 1.2, 0], 0.04); } for (const s of [-0.06, 0.06]) bar([x + s, H, 0], [x + s, 61.6, 0], 0.012, BLACK); w.solid.box(x, 61, 0, 0.5, 0.7, 0.35, 0, Y); w.solid.box(cx - 8, H - 2.2, 0, 1.6, 2.2, 1.6, 0, G); w.solid.box(cx, 0, 0, 5, 0.8, 5, 0, lin('#8f8d86')); w.add(M.geometry(), w.surface({ p: { vertexColors: true, side: THREE.DoubleSide } }), { cast: true });
}

// The hill: rock with a road along the top that ends in mid-air.
function hill(w) {
  const x0 = LANES.cliff - WIDE - 18, x1 = LANES.cliff + WIDE + 18, z0 = -152, z1 = EDGE + 68, dx = 2.2, dz = 1.4, nx = Math.ceil((x1 - x0) / dx), nz = Math.ceil((z1 - z0) / dz), M = new Mesher(), h = (x, z) => Math.max(-0.4, cliff(x, z) - (cliff(x, z) > 0 ? 0 : 0.4)), r = rng(5);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + i * dx, z = z0 + j * dz, y = h(x, z), a = h(x + 0.5, z) - h(x - 0.5, z), b = h(x, z + 0.5) - h(x, z - 0.5), l = Math.hypot(a, 1, b), v = 0.8 + noise(x * 0.12, z * 0.12) * 0.4; M.v(x, y, z, -a / l, 1 / l, -b / l, x / 6, z / 6, [v, v * 0.98, v * 0.93], null); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; M.i.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); } w.add(M.geometry(), rockMat(w, 'cliff_c', 0.15, { strata: 0.35 }), { cast: true });
  const R = new Mesher(), y = TOP + 0.03, X = LANES.cliff; for (let k = 0; k < 26; k++) { const a = -108 + k * 4.8, b = Math.min(EDGE - 0.6, a + 4.8), v = 0.86 + r() * 0.1; if (a >= b) break; R.quad([X + 4.6, y, a], [X - 4.6, y, a], [X - 4.6, y, b], [X + 4.6, y, b], [0.075 * v, 0.075 * v, 0.079 * v]); for (const s of [-4.2, 4.2]) R.quad([X + s + 0.07, y + 0.01, a], [X + s - 0.07, y + 0.01, a], [X + s - 0.07, y + 0.01, b], [X + s + 0.07, y + 0.01, b], WHITE); if (k % 2) R.quad([X + 0.07, y + 0.01, a], [X - 0.07, y + 0.01, a], [X - 0.07, y + 0.01, a + 2.4], [X + 0.07, y + 0.01, a + 2.4], WHITE); }
  w.add(R.geometry(), w.surface({ p: { vertexColors: true, ...over } })); for (const s of [-1, 1]) w.solid.box(X + s * 5.4, TOP, EDGE - 1.2, 0.5, 1.1, 0.5, 0, YELLOW);
}
