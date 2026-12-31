// Bolt-on parts: wheels, wings, splitters, skirts, arches, number plate and driver.
import * as THREE from '../vendor/three.module.min.js';
import { rgb, mat, CHARTS, ATLAS, FLAT_UV } from './carbody.js';
import { lerp, clamp, TAU } from './util.js';

const V2 = (x, y) => new THREE.Vector2(x, y);

// ---------- wheels ----------
// Every rim is the wheel of one of the cars. "stock" is the car's own.
export const RIMS = {
  stock: { name: 'Factory', price: 0 },
  'm:ae86': { name: 'Eight Spoke', price: 900 }, 'm:s15': { name: 'Broad Five', price: 700 }, 'm:r34': { name: 'Forged Six', price: 1400 }, 'm:rx7': { name: 'Deep Mesh', price: 1900 }, 'm:supra': { name: 'Deep Dish Six', price: 1800 },
  'm:m3': { name: 'Split Mesh', price: 1700 }, 'm:c8': { name: 'Twin Five', price: 1600 }, 'm:gt3': { name: 'Ten Spoke', price: 2400 }, 'm:mustang': { name: 'Petal', price: 1500 }, 'm:hellcat': { name: 'Forked Seven', price: 1600 },
  'm:f40': { name: 'Three-Piece Mesh', price: 2600 }, 'm:huracan': { name: 'Forged Y', price: 3200 }, 'm:p720': { name: 'Split Blade', price: 3400 }, 'm:svj': { name: 'Phone Dial', price: 4200 }, 'm:chiron': { name: 'Wire Star', price: 5200 },
  'm:sl300': { name: 'Classic Cap', price: 1200 }, 'm:g63': { name: 'Broad Star', price: 2400 }, 'm:mcs': { name: 'Forked Five', price: 2600 }, 'm:s600': { name: 'Double Blade', price: 2800 }, 'm:urus': { name: 'Open Five', price: 3400 }, 'm:sarthe': { name: 'Fan Blade', price: 3600 },
  'm:mx5': { name: 'Daisy', price: 600 }, 'm:r32': { name: 'Plain Five', price: 900 }, 'm:ek9': { name: 'Club Six', price: 1100 }, 'm:delta': { name: 'Rally Fifteen', price: 1500 }, 'm:e30': { name: 'Cross Mesh', price: 1500 }, 'm:evo9': { name: 'Paired Six', price: 1500 }, 'm:camaro': { name: 'Twin Mesh', price: 1800 }, 'm:testa': { name: 'Star Five', price: 1900 },
  'm:s30': { name: 'Black Lace', price: 2000 }, 'm:nsx': { name: 'Fine Lace', price: 2200 }, 'm:r35': { name: 'Knife Seven', price: 2200 }, 'm:diablo': { name: 'Five Hole', price: 2300 }, 'm:rs5': { name: 'Cut Five', price: 2400 }, 'm:gt3rs': { name: 'Centre Lock', price: 2800 }, 'm:sv': { name: 'Star Mesh', price: 3600 }, 'm:p1': { name: 'Ultralight Ten', price: 4200 },
  'm:db11': { name: 'Razor Ten', price: 3800 }, 'm:ghost': { name: 'Grand Seven', price: 4400 }, 'm:wraith': { name: 'Monolith', price: 4800 }, 'm:sian': { name: 'Snowflake', price: 5800 }, 'm:phantom': { name: 'Coach Disc', price: 6400 }, 'm:huayra': { name: 'Turbine', price: 6800 },
};

// Tyre cross-section from the inner bead over the tread to the outer bead: [radius share, width share, texture row].
const SECT = [[0, -0.86, 0], [0.12, -0.95, 0.03], [0.42, -1.04, 0.13], [0.72, -1.03, 0.22], [0.9, -0.965, 0.28], [0.968, -0.9, 0.315], [0.992, -0.8, 0.35], [1, -0.55, 0.42], [1, 0, 0.5], [1, 0.55, 0.58], [0.992, 0.8, 0.65], [0.968, 0.9, 0.685], [0.9, 0.965, 0.72], [0.72, 1.03, 0.78], [0.42, 1.04, 0.87], [0.12, 0.95, 0.97], [0, 0.86, 1]];
export function buildTyre(r, Rr, w, seg = 44) {
  const p = [], uv = [], ix = [], m = SECT.length; for (let i = 0; i <= seg; i++) { const a = i / seg * TAU, c = Math.cos(a), s = Math.sin(a); for (const [k, x, v] of SECT) { const q = lerp(Rr - 0.006, r, k); p.push(x * w / 2, s * q, c * q); uv.push(i / seg * 2, v); } }
  for (let i = 0; i < seg; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + m; ix.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); const n = g.attributes.normal, e = seg * m, v = new THREE.Vector3(), u = new THREE.Vector3(); for (let j = 0; j < m; j++) { v.fromBufferAttribute(n, j).add(u.fromBufferAttribute(n, e + j)).normalize(); n.setXYZ(j, v.x, v.y, v.z); n.setXYZ(e + j, v.x, v.y, v.z); } return g;
}
// Rubber: tread blocks, shoulder cuts and raised lettering, as one colour map and one relief map shared by every tyre.
let rubber = null;
export function tyreMaps() {
  if (rubber) return rubber; const W = 1024, H = 512, cv = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; }, hc = cv(), g = hc.getContext('2d', { willReadFrequently: true }), Y = (v) => (1 - v) * H; g.fillStyle = '#808080'; g.fillRect(0, 0, W, H);
  for (const [a, b] of [[0.05, 0.075], [0.925, 0.95]]) { g.fillStyle = '#9a9a9a'; g.fillRect(0, Y(b), W, (b - a) * H); } g.fillStyle = '#6a6a6a'; for (const v of [0.235, 0.765]) g.fillRect(0, Y(v) - 2, W, 4);
  // tread: four long grooves, slanted cuts between them and blocks on the shoulders
  g.fillStyle = '#c0c0c0'; g.fillRect(0, Y(0.69), W, 0.38 * H); g.strokeStyle = g.fillStyle = '#262626'; for (const v of [0.405, 0.468, 0.532, 0.595]) g.fillRect(0, Y(v) - 5, W, 10); g.lineCap = 'butt'; for (let i = 0; i < 40; i++) { const x = i * W / 40; g.lineWidth = 6; for (const s of [1, -1]) { const y = (v) => Y(0.5 + s * v); for (const o of [0, W]) { g.beginPath(); g.moveTo(x - o + 30, y(0.19)); g.quadraticCurveTo(x - o + 26, y(0.13), x - o + 8, y(0.095)); g.stroke(); g.lineWidth = 3.5; g.beginPath(); g.moveTo(x - o + 14, y(0.088)); g.lineTo(x - o - 4, y(0.04)); g.stroke(); g.lineWidth = 6; } } }
  // sidewall lettering
  const word = (t, x, v, s, f) => { g.save(); g.translate(x, Y(v)); g.scale(f, 1); g.font = `italic 900 ${s}px 'Barlow Condensed','Arial Narrow',sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f0f0f0'; g.fillText(t, 0, 0); g.restore(); }; for (const [v, up] of [[0.845, 1], [0.155, 1]]) { g.save(); void up; word('FULL LOCK', W * 0.25, v, 44, 2.1); word('GRIP R', W * 0.72, v, 34, 2); word('265/35 ZR19', W * 0.5, v + 0.004, 17, 1.7); word('98Y  XL', W * 0.93, v, 17, 1.7); g.restore(); }
  const src = g.getImageData(0, 0, W, H).data, cc = cv(), x = cc.getContext('2d'), ci = x.createImageData(W, H), nc = cv(), y = nc.getContext('2d'), ni = y.createImageData(W, H), hgt = (i, j) => src[(((j + H) % H) * W + (i + W) % W) * 4] / 255; let sd = 7; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = (j * W + i) * 4, h = hgt(i, j), dx = (hgt(i + 1, j) - hgt(i - 1, j)) * 2.2, dy = (hgt(i, j + 1) - hgt(i, j - 1)) * 2.2, l = Math.hypot(dx, dy, 1), v = 1 - j / H, tread = v > 0.31 && v < 0.69, c = (tread ? (h > 0.5 ? 40 : 12) : h > 0.75 ? 44 : 27) + (rnd() - 0.5) * 6; ci.data[k] = c; ci.data[k + 1] = c; ci.data[k + 2] = c + 1; ci.data[k + 3] = 255; ni.data[k] = (-dx / l * 0.5 + 0.5) * 255; ni.data[k + 1] = (dy / l * 0.5 + 0.5) * 255; ni.data[k + 2] = (1 / l * 0.5 + 0.5) * 255; ni.data[k + 3] = 255; }
  x.putImageData(ci, 0, 0); y.putImageData(ni, 0, 0); const tex = (c, s) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (s) t.colorSpace = THREE.SRGBColorSpace; return t; }; return (rubber = { map: tex(cc, true), normalMap: tex(nc, false) });
}
// Brake disc: a vented, drilled rotor on a dark hat, painted once.
let discTex = null;
export function discMap() {
  if (discTex) return discTex; const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), R = S / 2; g.fillStyle = '#8f9195'; g.fillRect(0, 0, S, S); for (let r = R; r > 0; r -= 1.5) { const v = 128 + ((r * 7919) % 46); g.strokeStyle = `rgba(${v},${v},${v + 3},.55)`; g.lineWidth = 1.5; g.beginPath(); g.arc(R, R, r, 0, 7); g.stroke(); }
  g.fillStyle = '#17181a'; for (let i = 0; i < 24; i++) for (let k = 0; k < 3; k++) { const a = (i + k * 0.33) / 24 * TAU, r = R * (0.68 + k * 0.11); g.beginPath(); g.arc(R + Math.cos(a) * r, R + Math.sin(a) * r, 5, 0, 7); g.fill(); } g.fillStyle = '#26272a'; g.beginPath(); g.arc(R, R, R * 0.56, 0, 7); g.fill(); g.strokeStyle = '#4a4c51'; g.lineWidth = 5; g.stroke(); g.fillStyle = '#6d7077'; for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; g.beginPath(); g.arc(R + Math.cos(a) * R * 0.5, R + Math.sin(a) * R * 0.5, 7, 0, 7); g.fill(); }
  discTex = new THREE.CanvasTexture(c); discTex.colorSpace = THREE.SRGBColorSpace; discTex.anisotropy = 4; return discTex;
}
export function buildDisc(R) { const g = new THREE.CylinderGeometry(R, R, 0.026, 40, 1), u = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, 0.5 + p.getX(i) / R * 0.49, 0.5 + p.getZ(i) / R * 0.49); g.rotateZ(-Math.PI / 2); return g; }
// Caliper sits still while the disc spins, so it lives apart.
export function buildCaliper(R) {
  const sh = new THREE.Shape(), a = 0.52, r0 = R * 0.62, r1 = R * 1.07; sh.absarc(0, 0, r1, -a, a, false); sh.absarc(0, 0, r0, a * 0.86, -a * 0.86, true); sh.closePath(); const g = new THREE.ExtrudeGeometry(sh, { depth: 0.062, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2, curveSegments: 10 }); g.translate(0, 0, -0.031); g.rotateY(Math.PI / 2); g.rotateX(-0.12); return g;
}

// ---------- aero ----------
export const WINGS = {
  none: { name: 'None', price: 0 },
  stock: { name: 'Factory', price: 0 },
  duck: { name: 'Ducktail', price: 700 },
  street: { name: 'Street Pedestal', price: 1200 },
  gt: { name: 'GT Wing', price: 2600 },
  swan: { name: 'Swan Neck', price: 3800 },
  mega: { name: 'Time Attack', price: 5200 },
};
const wingUV = (z0, chord) => (x, y, z) => { const c = CHARTS.wing; return [(c.x + c.w / 2 + x * ATLAS.ppm) / ATLAS.w, 1 - (c.y + c.h * 0.5 + (z0 - z) / chord * c.h * 0.8) / ATLAS.h]; };

function foil(paint, w, chord, x0, y, z, tilt, thick = 0.032, curveDown = 0) {
  // aerofoil section swept across the car, optionally drooping at the tips
  const sec = [[0.5, 0.004], [0.42, 0.4], [0.2, 0.75], [-0.1, 0.7], [-0.5, 0.05], [-0.48, -0.06], [-0.1, -0.1], [0.25, -0.35], [0.45, -0.25]].map(([a, b]) => [a * chord, b * thick]);
  const N = 12, pos = [], idx = [], m = sec.length, ct = Math.cos(tilt), st = Math.sin(tilt);
  for (let i = 0; i <= N; i++) { const t = i / N * 2 - 1, d = -curveDown * t * t * t * t; for (const [a, b] of sec) pos.push(x0 + t * w / 2, y + b * ct + a * -st + d, z + a * ct + b * st); }
  for (let i = 0; i < N; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m, c = a + m, d = b + m; idx.push(a, c, b, b, c, d); }
  for (const e of [0, N]) for (let j = 1; j < m - 1; j++) idx.push(e * m, e * m + (e ? j : j + 1), e * m + (e ? j + 1 : j));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const f = g.toNonIndexed(); f.computeVertexNormals();
  paint.add(f, [1, 1, 1], null, wingUV(z, chord * 1.1));
}
const plate = (soup, pts, x, th, col, uv) => { // flat panel in the y/z plane
  const sh = new THREE.Shape(pts.map(([z, y]) => V2(-z, y))), g = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: false });
  soup.add(g, col, mat(x - th / 2, 0, 0, 0, Math.PI / 2), uv);
};

export function addWing(S, def, pr, style, wide = 0) {
  if (!style || style === 'none' || style === 'stock') return;
  const L = def.L, W = def.W, deckS = def.deck ?? L - 0.22, y0 = pr.yTop(deckS, 0), z = pr.zF - deckS, dark = [0.018, 0.018, 0.02];
  if (style === 'duck') { foil(S.paint, W * 0.74, 0.2, 0, y0 + 0.045, z - 0.02, -0.42, 0.05, 0.03); return; }
  if (style === 'street') {
    foil(S.paint, W * 0.78, 0.2, 0, y0 + 0.17, z - 0.03, -0.12, 0.034, 0.02);
    for (const s of [1, -1]) plate(S.paint, [[z + 0.07, y0 - 0.03], [z - 0.1, y0 - 0.03], [z - 0.1, y0 + 0.17], [z + 0.03, y0 + 0.17]], s * W * 0.34, 0.03, [1, 1, 1], FLAT_UV);
    return;
  }
  const big = style === 'mega', sw = style === 'swan', w = W * (big ? 0.98 : 0.9) + wide * 0.08, h = big ? 0.42 : sw ? 0.3 : 0.27, chord = big ? 0.34 : 0.27, zc = z - (big ? 0.14 : 0.06), y = y0 + h;
  foil(S.paint, w, chord, 0, y, zc, -0.16, 0.036);
  if (big) foil(S.paint, w, 0.12, 0, y + 0.075, zc - chord * 0.5, -0.5, 0.02);
  for (const s of [1, -1]) {
    plate(S.paint, [[zc + chord * 0.62, y - 0.07], [zc - chord * 0.72, y - 0.09], [zc - chord * 0.78, y + (big ? 0.15 : 0.09)], [zc + chord * 0.35, y + 0.07]], s * w / 2, 0.012, [1, 1, 1], FLAT_UV);
    const x = s * W * (big ? 0.3 : 0.26);
    if (sw) { plate(S.trim, [[zc + 0.26, y0 - 0.02], [zc + 0.12, y0 - 0.04], [zc + 0.16, y + 0.03], [zc + 0.04, y + 0.075], [zc - 0.03, y + 0.02], [zc + 0.02, y + 0.012], [zc + 0.06, y + 0.045], [zc + 0.12, y + 0.10], [zc + 0.24, y + 0.03]], x, 0.012, dark); }
    else plate(S.trim, [[zc + 0.11, y0 - 0.04], [zc - 0.07, y0 - 0.04], [zc - 0.05, y + 0.005], [zc + 0.05, y + 0.005]], x, 0.014, dark);
  }
}

// Extends the bumper hem outwards as a thin blade (splitter, lip or diffuser).
function blade(S, pts, out, th, drop, col, soup = 'trim', taper = 1) {
  const n = pts.length, edge = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let nx = b[2] - a[2], nz = -(b[0] - a[0]); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    if (nx * pts[i][0] + nz * pts[i][2] < 0) { nx = -nx; nz = -nz; }
    if (i === 0) { nx = 0; nz = Math.sign(nz) || 1; }
    const k = lerp(1, taper, i / (n - 1));
    edge.push([pts[i][0] + nx * out * k, pts[i][1] - drop, pts[i][2] + nz * out * k, nx, nz]);
  }
  const quad = (a, b, c, d, m) => { for (const s of [1, -1]) { const f = (p) => ({ x: p[0] * s, y: p[1], z: p[2], nx: m[0] * s, ny: m[1], nz: m[2] }); S[soup].tri(f(a), f(b), f(c), col, [FLAT_UV, FLAT_UV, FLAT_UV]); S[soup].tri(f(a), f(c), f(d), col, [FLAT_UV, FLAT_UV, FLAT_UV]); } };
  for (let i = 0; i < n - 1; i++) {
    const p = pts[i], q = pts[i + 1], a = edge[i], b = edge[i + 1], lo = (v) => [v[0], v[1] - th, v[2]];
    const ip = [p[0] * 0.9, p[1] - drop, p[2] - Math.sign(p[2]) * 0.06], iq = [q[0] * 0.9, q[1] - drop, q[2] - Math.sign(q[2]) * 0.06];
    quad(ip, iq, b, a, [0, 1, 0]); quad(a, b, lo(b), lo(a), [a[3], 0, a[4]]);
  }
}

export const KITS = {
  front: { stock: { name: 'Stock', price: 0 }, lip: { name: 'Street Lip', price: 800 }, split: { name: 'Splitter + Canards', price: 2200 } },
  sides: { stock: { name: 'Stock', price: 0 }, skirt: { name: 'Side Skirts', price: 900 }, blade: { name: 'Carbon Blades', price: 2000 } },
  rear: { stock: { name: 'Stock', price: 0 }, diff: { name: 'Diffuser', price: 1100 }, race: { name: 'Race Diffuser', price: 2600 } },
  hood: { stock: { name: 'Stock', price: 0 }, vent: { name: 'Vented', price: 900 }, carbon: { name: 'Carbon Vented', price: 2100 }, scoop: { name: 'Ram Scoop', price: 1500 } },
  wide: { stock: { name: 'Stock', price: 0, w: 0 }, wide: { name: 'Wide Arches', price: 4500, w: 1 }, bolt: { name: 'Bolt-on Widebody', price: 7800, w: 1.35 } },
};

export function addAero(S, def, pr, kit) {
  const dark = [0.016, 0.016, 0.018], paint = [1, 1, 1];
  if (kit.front && kit.front !== 'stock') {
    const race = kit.front === 'split', pts = pr.hem(0, 0.42);
    blade(S, pts, race ? 0.085 : 0.035, race ? 0.014 : 0.03, 0.012, race ? dark : dark, 'trim', 0.25);
    if (race) for (const s of [1, -1]) for (const [ss, y] of [[0.34, 0.33], [0.42, 0.45]]) {
      const x = pr.map(ss / def.L, 0.35, 1).x, z = pr.zF - ss;
      const g = new THREE.BoxGeometry(0.1, 0.008, 0.2); S.trim.add(g, dark, mat(s * (x + 0.02), y, z - 0.05, 0.28, s * 0.35, s * -0.1));
    }
  }
  if (kit.sides && kit.sides !== 'stock') {
    const race = kit.sides === 'blade', a = pr.axF + pr.arch[0] + 0.05, b = pr.axR - pr.arch[1] - 0.05, n = 12, sm = (f) => { const v = Array.from({ length: 25 }, (_, i) => f(lerp(a, b, i / 24))).sort((p, q) => p - q), m = v[12]; return (q) => { let t = 0, k = 0; for (let d = -3; d <= 3; d++) { const e = f(clamp(q + d * 0.09, a, b)); if (Math.abs(e - m) < 0.07) { t += e; k++; } } return k ? t / k : m; }; }, low = sm(pr.f.bot), out = sm((q) => pr.f.hw(q) - pr.f.sin(q));
    for (const s of [1, -1]) for (let i = 0; i < n; i++) {
      const s0 = lerp(a, b, i / n), s1 = lerp(a, b, (i + 1) / n), P = (q) => { const y = low(q), x = out(q) + pr.flareAt(q, y) * 0.55; return [x, y]; };
      const [x0, y0] = P(s0), [x1, y1] = P(s1), o = race ? 0.075 : 0.045, h = race ? 0.012 : 0.07, up = race ? 0 : 0.03, z0 = pr.zF - s0, z1 = pr.zF - s1, soup = race ? S.trim : S.paint, col = race ? dark : paint, U = [FLAT_UV, FLAT_UV, FLAT_UV];
      const q = (A, B, C, D, m) => { const f = (p) => ({ x: p[0] * s, y: p[1], z: p[2], nx: m[0] * s, ny: m[1], nz: m[2], k: m[3] ?? 1 }); soup.tri(f(A), f(B), f(C), col, U); soup.tri(f(A), f(C), f(D), col, U); };
      q([x0 - 0.05, y0 + up + 0.03, z0], [x1 - 0.05, y1 + up + 0.03, z1], [x1 + o, y1 + up, z1], [x0 + o, y0 + up, z0], [0.25, 0.97, 0]);
      q([x0 + o, y0 + up, z0], [x1 + o, y1 + up, z1], [x1 + o * 0.8, y1 + up - h, z1], [x0 + o * 0.8, y0 + up - h, z0], [1, 0, 0, 0.8]);
    }
  }
  if (kit.rear && kit.rear !== 'stock') {
    const race = kit.rear === 'race', pts = pr.hem(1, 0.28), flat = pts.filter((p) => p[0] < def.W * 0.34); blade(S, pts, race ? 0.05 : 0.025, 0.014, 0.002, dark, 'trim', 0.1);
    const zt = Math.min(...flat.map((p) => p[2])) - (race ? 0.045 : 0.02), yt = flat.reduce((m, p) => m + p[1], 0) / Math.max(1, flat.length) - 0.004, z0 = zt + (race ? 0.46 : 0.34), y0 = Math.max(0.085, yt - (race ? 0.1 : 0.07)), w = def.W * (race ? 0.36 : 0.3), n = race ? 3 : 2;
    { const f = (x, y, z, k = 1) => ({ x, y, z, nx: 0, ny: -0.97, nz: -0.25, k }), U = [FLAT_UV, FLAT_UV, FLAT_UV], q = (p, r, s, t) => { S.trim.tri(p, r, s, dark, U); S.trim.tri(p, s, t, dark, U); }; q(f(-w, y0, z0), f(w, y0, z0), f(w, yt - 0.006, zt), f(-w, yt - 0.006, zt)); }
    for (let i = 0; i < n; i++) for (const s of [1, -1]) plate(S.trim, [[z0, y0 - 0.004], [zt + 0.02, y0 - (race ? 0.022 : 0.01)], [zt - 0.004, y0], [zt, yt], [z0, y0 + 0.004]], s * (i + 0.5) * w / n * 0.98, 0.007, dark);
  }
  if (kit.hood === 'scoop') { // ram scoop, open at the front and faired into the bonnet at the back
    const e = def.ws[0] - 0.13, n = Math.min(0.66, e * 0.45), a = e - n, h = 0.095, y = (s, x) => pr.yTop(s, Math.min(1, Math.abs(x) / pr.f.hw(s))), P = (s, x, d, m, k = 1) => ({ x, y: y(s, x) + d, z: pr.zF - s, nx: m[0], ny: m[1], nz: m[2], k }), U = [FLAT_UV, FLAT_UV, FLAT_UV], w0 = 0.23, w1 = 0.28, N = 6, up = [0, 0.99, -0.14], quad = (S2, A, B, C, D, c, u) => { S2.tri(A, B, C, c, u); S2.tri(A, C, D, c, u); };
    const H = (t) => h * (1 - t * t * 0.55 - t * 0.45) + 0.004; for (let i = 0; i < N; i++) { const t0 = i / N, t1 = (i + 1) / N, s0 = a + n * t0, s1 = a + n * t1, q0 = lerp(w0, w1, t0), q1 = lerp(w0, w1, t1); for (const [f0, f1] of [[-1, 0], [0, 1]]) quad(S.paint, P(s0, f0 * q0, H(t0), up), P(s0, f1 * q0, H(t0), up), P(s1, f1 * q1, H(t1), up), P(s1, f0 * q1, H(t1), up), paint, U); for (const s of [1, -1]) quad(S.paint, P(s0, s * q0, H(t0), [s, 0.25, 0]), P(s0, s * (q0 + 0.03), -0.01, [s, 0.25, 0], 0.8), P(s1, s * (q1 + 0.03), -0.01, [s, 0.25, 0], 0.8), P(s1, s * q1, H(t1), [s, 0.25, 0]), paint, U); }
    const fr = [0, 0, 1]; quad(S.trim, P(a, -w0, H(0), fr), P(a, w0, H(0), fr), P(a, w0 + 0.03, -0.01, fr), P(a, -w0 - 0.03, -0.01, fr), [0.004, 0.004, 0.005]); for (const s of [-0.5, 0, 0.5]) S.trim.add(new THREE.BoxGeometry(0.008, h * 0.85, 0.01), [0.1, 0.1, 0.1], mat(s * w0, y(a, s * w0) + h * 0.45, pr.zF - a + 0.004));
  }
  if (kit.wide > 1.2) { // riveted arch rings
    for (const i of [0, 1]) for (const s of [1, -1]) {
      const ax = i ? pr.axR : pr.axF, R = pr.arch[i], N = 22, ring = [];
      for (let k = 0; k <= N; k++) {
        const a = lerp(-0.2, Math.PI + 0.2, k / N), y = pr.cy + Math.sin(a) * (R + 0.075), ss = ax - Math.cos(a) * (R + 0.075), t = clamp((y - pr.f.bot(ss)) / (pr.f.sh(ss) - pr.f.bot(ss)), 0, 1);
        const m = pr.map(clamp(ss / def.L, 0.02, 0.98), t, 1), xi = m.x + 0.004, xo = xi + 0.028;
        ring.push([[xi, y, pr.zF - ss], [xo, pr.cy + Math.sin(a) * (R + 0.012), pr.zF - (ax - Math.cos(a) * (R + 0.012))], [xo - 0.05, pr.cy + Math.sin(a) * (R - 0.004), pr.zF - (ax - Math.cos(a) * (R - 0.004))], a]);
      }
      const U = [FLAT_UV, FLAT_UV, FLAT_UV];
      for (let k = 0; k < N; k++) {
        const p = ring[k], q = ring[k + 1], am = (p[3] + q[3]) / 2, nn = [0.8, Math.sin(am) * 0.6, Math.cos(am) * 0.6], f = (v, m, kk = 1) => ({ x: v[0] * s, y: v[1], z: v[2], nx: m[0] * s, ny: m[1], nz: m[2], k: kk });
        S.paint.tri(f(p[0], nn), f(q[0], nn), f(q[1], nn), paint, U); S.paint.tri(f(p[0], nn), f(q[1], nn), f(p[1], nn), paint, U);
        const m2 = [0, -Math.sin(am), -Math.cos(am)]; S.trim.tri(f(p[1], m2), f(q[1], m2), f(q[2], m2), dark); S.trim.tri(f(p[1], m2), f(q[2], m2), f(p[2], m2), dark);
        if (k % 3 === 1) S.chrome.add(new THREE.SphereGeometry(0.009, 6, 4), [0.5, 0.5, 0.5], mat((p[0][0] * 0.65 + p[1][0] * 0.35 + 0.004) * s, p[0][1] * 0.65 + p[1][1] * 0.35, p[0][2] * 0.65 + p[1][2] * 0.35));
      }
    }
  }
}

// What shows through the gaps: dark wheel housings, and a dark cabin behind windows too dark to see through. A housing is shaded as if it faced whoever looks into it, or seen edge-on it would mirror the lights.
export function addCore(S, def, pr, see, small) {
  const C = S.core ?? S.trim, dark = [0.008, 0.008, 0.009], U = [FLAT_UV, FLAT_UV, FLAT_UV], quad = (a, b, c, d, m, s = 1) => { const f = (p) => ({ x: p[0] * s, y: p[1], z: p[2], nx: m[0] * s, ny: m[1], nz: m[2] }); C.tri(f(a), f(b), f(c), dark, U); C.tri(f(a), f(c), f(d), dark, U); }, dy = def.drop ?? 0;
  // never through the skin: how high the body is over a spot, and how wide it is around a height (a hollow in the flank, a nose that narrows)
  const near = [-0.04, 0, 0.04], lid = (z, xs) => Math.min(...near.flatMap((d) => xs.map((x) => pr.topAt(pr.zF - z + d, x)))), flank = (z, y, w = 1) => Math.min(...near.flatMap((d) => near.map((e) => pr.sideAt(pr.zF - z + d * w, y + e))));
  for (const ax of [0, 1]) { const R = pr.arch[ax] + 0.035, z0 = ax ? -def.WB / 2 : def.WB / 2, x1 = def.out[ax] - 0.045 + pr.amp[ax], x0 = x1 - 0.44, r = ax ? def.tyre.rR : def.tyre.rF, cy = r + dy, n = small ? 7 : 12, axS = ax ? pr.axR : pr.axF, end = (d) => clamp(Math.asin(clamp((pr.f.bot(axS + d * (R + 0.06)) + 0.02 - cy) / R, -1, 1)), -0.42, 0.5), a0 = end(-1), a1 = Math.PI - end(1), P = (i, x) => { const a = lerp(a0, a1, i / n), c = Math.cos(a), z = z0 + R * c, y = Math.min(cy + R * Math.sin(a), Math.max(lid(z, [x0, x0 + 0.1, x0 + 0.2, x0 + 0.27, x0 + 0.34, x1 - 0.04, x]) - 0.015, cy + Math.sqrt(Math.max(0, (r + 0.005) ** 2 - (R * c) ** 2)))); return [x < x1 || Math.abs(c) < 0.5 ? x : Math.min(x, Math.max(x0 + 0.1, flank(z + Math.sign(c) * 0.06, y) - 0.02)), y, z]; }; for (const s of [1, -1]) for (let i = 0; i < n; i++) { const a = lerp(a0, a1, (i + 0.5) / n), p = P(i, x0), q = P(i + 1, x0); for (const o of [1, -1]) { /* seen from the wheel, and from outside through a lamp or a grille */ quad(P(i, x1), P(i + 1, x1), q, p, [o > 0 ? 0.85 : 0, -Math.sin(a) * o * 0.53, -Math.cos(a) * o * 0.53], s); quad([x0, cy - 0.1, z0], p, q, [x0, cy - 0.1, z0], [o, 0, 0], s); } } }
  const far = small && !see; addHull(quad, def, pr, far); if (far) return;
  if (see) { const z = pr.zF - def.ws[0] - 0.12; for (const s of [1, -1]) quad([0, 0.16, z], [0, def.ws[2] ?? 0.72, z], [0.72, def.ws[2] ?? 0.72, z - 0.1], [0.72, 0.16, z - 0.1], [0, 0, 1], s); return; }
  const N = 12, X = [0, 0.22, 0.4, 0.54, 0.66, 0.78], a = def.ws[0] + 0.14, b = def.rw[1] - 0.08, V = (i, j) => { const s = lerp(a, b, i / N), x = X[j] * Math.min(1, def.W / 1.9), y = pr.topAt(s, x) - 0.075; return [Math.min(x, flank(pr.zF - s, y) - 0.03, flank(pr.zF - s, y, 2.8) - 0.03), y, pr.zF - s]; };
  for (const s of [1, -1]) for (let i = 0; i < N; i++) for (let j = 0; j < X.length - 1; j++) quad(V(i, j), V(i + 1, j), V(i + 1, j + 1), V(i, j + 1), [0.2 * j, 1 - 0.15 * j, 0], s);
}
// Closes the view through grilles and cracks. Every car gets a dark wall and tray behind each bumper. The simplified model, with hairline cracks between its panels, also gets a whole dark hull a hand's breadth inside the body.
function addHull(quad, def, pr, small) {
  const { L, axF, axR } = pr, Z = (s) => pr.zF - s, hem = [0, 1].map((e) => pr.hem(e, 0.5)), rim = (e, x) => hem[e].reduce((a, p) => (Math.abs(p[0] - x) < Math.abs(a[0] - x) ? p : a)), low = (e, x) => rim(e, x)[1];
  // how far the face of a bumper sits behind the car's very end (null: nothing there; a big number: a grille you can look through), how wide it is at a height, and the lowest height where it is a proper face: across the car, and at one spot (or just above the lip under a grille)
  const deep = (e, x, y) => { const d = e ? pr.tail(x, y) - pr.zB : pr.zF - pr.nose(x, y); return d === 0 ? null : d; }, span = (e, y) => { let m = 0; for (let x = 0; x <= 1.1; x += 0.05) { const d = deep(e, x, y); if (d != null && (d < 0.35 || d > 0.9)) m = x; } return m; };
  const foot = [0, 1].map((e) => { let y = low(e, 0.3) + 0.04; for (let i = 0; i < 9 && span(e, y) < 0.5; i++) y += 0.03; return y; }), under = (e, s, y) => Math.max(y, Math.min(pr.f.bot(s) + 0.03, y + 0.35)), cover = (e, x) => { const at = (y) => deep(e, x, y) ?? 9, r = rim(e, x); if (at(foot[e]) > 0.35 && r[1] < foot[e] + 0.01 && Math.abs(r[0] - x) < 0.1) return [foot[e], Math.max(0, e ? r[2] - pr.zB : pr.zF - r[2])]; for (let y = foot[e]; y < foot[e] + 0.36; y += 0.02) if (at(y) < 0.35) return [y, Math.max(...[-0.12, -0.06, 0, 0.06, 0.12].flatMap((i) => [0, 0.02].map((j) => deep(e, Math.max(0, x + i), y + j) ?? 0)).filter((v) => v < 0.5))]; return null; };
  // climbs from y0 towards y for as long as the body reaches past this spot at both ends, so it stops below a wing
  const climb = (s, x, y0, y) => { let v = y0; for (let t = y0 + 0.03; t <= y; t += 0.03) { if ([-0.08, 0, 0.08].some((d) => pr.tail(Math.max(0, x + d), t) > Z(s) + 0.02 || pr.nose(Math.max(0, x + d), t) < Z(s) - 0.02)) break; v = t; } return v; };
  // stays clear of the skin and the lamps, but not of what shows through a hole
  const keep = (s, x, y, gap) => { let z = Z(s); for (const i of [-0.07, 0, 0.07]) for (const j of [-0.06, 0, 0.06]) { const a = pr.tail(Math.max(0, x + i), y + j) + gap, b = pr.nose(Math.max(0, x + i), y + j) - gap; if (a > z && a < Z(s) + 0.45) z = a; if (b < z && b > Z(s) - 0.45) z = b; } return z; };
  for (const e of [0, 1]) { // where the wall would have to go back past the edge of a wheel housing it stops at that edge, or beside the housing if the bumper is too close; the tray ends in front of it, no lower than the bumper that hides it
    const s = e ? axR + pr.arch[1] + 0.09 : axF - pr.arch[0] - 0.09, n = 3, dir = [0, 0, e ? -1 : 1], w = Math.min(0.9, pr.f.hw(s) - 0.12), zi = pr.zF - (e ? axR + pr.arch[1] + 0.04 : axF - pr.arch[0] - 0.04), in_ = def.out[e] + pr.amp[e] - 0.4, F = [], C = [0, 0.25, 0.5, 0.74, 1].map((k) => { const x = w * k, y0 = Math.max(under(e, s, low(e, x) + (e ? 0.12 : 0.03)), (cover(e, x)?.[0] ?? 0) + 0.06), y1 = climb(s, x, y0 + 0.1, Math.max(y0 + 0.1, pr.topAt(s, x) - 0.08)); return Array.from({ length: n + 1 }, (_, k) => { const y = lerp(y0, y1, k / n), z = keep(s, x, y, 0.24), past = x > in_ && (e ? z > zi : z < zi); if (!k) F.push([x, y, past ? zi : z]); if (!past) return [x, y, z]; const t = keep(s, x, y, 0.07); return y < pr.cy + pr.arch[e] && (e ? t <= zi : t >= zi) ? [x, y, zi] : [in_, y, z]; }); });
    for (const m of [1, -1]) for (let i = 0; i < C.length - 1; i++) { for (let k = 0; k < n; k++) quad(C[i][k], C[i + 1][k], C[i + 1][k + 1], C[i][k + 1], dir, m); const E = [F[i + 1], F[i]].map(([x]) => { const c = cover(e, x); return c && [x, c[0], e ? Math.min(zi, pr.zB + c[1] + 0.05) : Math.max(zi, pr.zF - c[1] - 0.05)]; }); if (E[0] && E[1]) quad(F[i], F[i + 1], ...E, [0, 0.5, e ? -0.87 : 0.87], m); }
  }
  if (!small) return;
  const end = 0.17, ss = [], arc = [axF, axR].map((a, i) => [a, pr.arch[i] + 0.06]); for (const [a, r] of arc) ss.push(a - r - 0.015, a - r, a + r, a + r + 0.015); const free = (s) => s > end + 0.05 && s < L - end - 0.05 && !arc.some(([a, r]) => Math.abs(s - a) < r + 0.06); for (let i = 1; i < 16; i++) if (free(L * i / 16)) ss.push(L * i / 16);
  const S = [end, ...ss.filter((s) => s > end + 0.03 && s < L - end - 0.03), L - end].sort((a, b) => a - b), roof = def.open ? def.ws[2] ?? def.H * 0.6 : 9, R = S.map((s) => {
    const e = s < axF - arc[0][1] ? 0 : s > axR + arc[1][1] ? 1 : -1, yb = e < 0 ? Math.max(0.2, pr.f.bot(s) + 0.05) : under(e, s, foot[e]), sh = Math.max(yb + 0.12, pr.f.sh(s) - 0.09), i = arc.findIndex(([a, r]) => Math.abs(s - a) <= r + 1e-6), hw = pr.f.hw(s);
    const P = [0, 0.5, 1].map((k) => { const y = yb + (sh - yb) * k; let x = pr.sideAt(s, y) - 0.08; if (i >= 0 && y < pr.cy + pr.arch[i] + 0.06) x = Math.min(x, def.out[i] + pr.amp[i] - 0.5); if (e >= 0 && (e ? L - s : s) < 0.35) x = Math.min(x, span(e, y) - 0.04); return [Math.max(0.1, x), y]; });
    // bonnet and boot are taken at their lowest, so nothing reaches up into a scoop, a wing or its feet
    const y0 = Math.min(P[2][1], yb + 0.1), lid = (x) => climb(s, x, y0, Math.min(roof, pr.topAt(s, x)) - 0.08), flat = s < 0.6 || s > Math.min(def.rw[1], L - 0.6) ? Math.min(...[0, 0.2, 0.4, 0.55, 0.7].map((k) => lid(hw * k))) : 9; if (flat < 9) P[2][1] = Math.max(yb + 0.1, Math.min(P[2][1], flat));
    for (const k of [0.7, 0.42, 0]) { const x = Math.min(hw * k, P[2][0] * (k + 0.2)); P.push([x, Math.min(flat, lid(x))]); } if (s === S[0] || s === S[S.length - 1]) { let d = 0; for (let x = 0; x <= P[2][0]; x += 0.12) for (let y = yb; y <= P[2][1] + 0.01; y += 0.07) { const v = deep(e, x, y) ?? 0; if (v < 0.45) d = Math.max(d, v); } const z = e ? pr.zB + d + 0.07 : pr.zF - d - 0.07; return P.map(([x, y]) => [x, y, z]); }
    // under a low nose this can move a point back into the space of a wheel, where it has to stay as narrow as the hull is there
    return P.map(([x, y]) => { const z = keep(s, x, y, 0.07), q = arc.findIndex(([a, r]) => Math.abs(pr.zF - z - a) < r); return [q >= 0 && y < pr.cy + pr.arch[q] + 0.06 ? Math.min(x, def.out[q] + pr.amp[q] - 0.5) : x, y, z]; });
  });
  for (const m of [1, -1]) { for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < R[i].length - 1; j++) quad(R[i][j], R[i + 1][j], R[i + 1][j + 1], R[i][j + 1], j < 2 ? [1, 0, 0] : [0.3, 0.95, 0], m); for (const [P, n] of [[R[0], 1], [R[R.length - 1], -1]]) for (let j = 0; j < P.length - 1; j++) quad([0, P[0][1], P[0][2]], P[j], P[j + 1], [0, P[0][1], P[0][2]], [0, 0, n], m); }
}
export const PLATE = { x: 1400, y: 1444, w: 360, h: 84 };
// Number plate, textured from its own corner of the atlas.
export function addPlate(S, def, pr) {
  const p = def.plate; if (!p) return; const x = p.x ?? 0, w = p.w ?? 0.33, h = w / 2, z = p.z != null ? p.z : Math.min(...[-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => pr.tail(x + i * w * 0.4, p.y + j * h * 0.35)))) - 0.012 - (p.back ?? 0), tilt = p.tilt ?? 0, g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (PLATE.x + uv.getX(i) * PLATE.w) / ATLAS.w, 1 - (PLATE.y + (1 - uv.getY(i)) * PLATE.h) / ATLAS.h);
  const gg = g.toNonIndexed(), q = [], pos = gg.attributes.position; for (let i = 0; i < pos.count; i++) q.push([gg.attributes.uv.getX(i), gg.attributes.uv.getY(i)]); let k = 0; S.plate.add(gg, [1, 1, 1], mat(x, p.y, z, tilt, Math.PI, 0), () => q[k++]); S.trim.add(new THREE.BoxGeometry(w + 0.014, h + 0.014, 0.014), [0.02, 0.02, 0.02], mat(x, p.y, z + 0.009, -tilt));
}
// Whoever is at the wheel, for cars with a cabin you can see into. `def.sit` = [x, helmet height, z].
export function addDriver(S, def, opt = {}) {
  if (!def.sit) return; const T = S.man ?? S.trim, [x, hy, z] = def.sit, suit = rgb(opt.suit ?? '#c8102e'), hel = rgb(opt.helmet ?? '#f4f4f4'), wx = x, wy = hy - 0.27, wz = z + 0.42;
  T.add(new THREE.CapsuleGeometry(0.17, 0.26, 4, 12), suit, mat(x, hy - 0.4, z - 0.02, -0.16, 0, 0, 1.1, 1, 0.75));
  for (const s of [1, -1]) { const A = new THREE.Vector3(x + s * 0.2, hy - 0.26, z), B = new THREE.Vector3(wx + s * 0.14, wy, wz), d = B.clone().sub(A); T.add(new THREE.CapsuleGeometry(0.05, d.length() - 0.08, 3, 8), suit, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1))); }
  // legs, for when a door is missing
  const limb = (A, B, r) => { const d = B.clone().sub(A); T.add(new THREE.CapsuleGeometry(r, Math.max(0.05, d.length() - r), 3, 8), suit, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1))); }; for (const s of [1, -1]) { const h = new THREE.Vector3(x + s * 0.09, hy - 0.64, z + 0.04), k = new THREE.Vector3(x + s * 0.13, hy - 0.56, z + 0.42), f = new THREE.Vector3(x + s * 0.11, hy - 0.8, z + 0.74); limb(h, k, 0.075); limb(k, f, 0.058); }
  T.add(new THREE.SphereGeometry(0.135, 18, 14), hel, mat(x, hy, z, 0, 0, 0, 0.94, 1.02, 1.06)); T.add(new THREE.SphereGeometry(0.136, 16, 6, Math.PI * 0.14, Math.PI * 0.72, Math.PI * 0.36, Math.PI * 0.2), [0.01, 0.012, 0.02], mat(x, hy, z + 0.006, 0, 0, 0, 0.95, 1.03, 1.07));
}
