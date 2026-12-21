// Bolt-on parts: wheels, wings, splitters, mirrors, interior and driver.
import * as THREE from '../vendor/three.module.min.js';
import { Soup, rgb, mat, hem, roundPoly, chartPx, CHARTS, ATLAS, FLAT_UV } from './carbody.js';
import { lerp, clamp, TAU } from './util.js';

const V2 = (x, y) => new THREE.Vector2(x, y);

// ---------- wheels ----------
export const RIMS = {
  te: { name: 'Forged Six', spokes: { n: 6, w: [0.062, 0.05] }, dish: 0.025, price: 0 },
  star: { name: 'Star Five', spokes: { n: 5, w: [0.075, 0.045] }, dish: 0.03, price: 900 },
  split: { name: 'Split Ten', spokes: { n: 5, w: [0.03, 0.022], split: 0.17 }, dish: 0.03, price: 1200 },
  mesh: { name: 'Mesh Classic', mesh: 12, dish: 0.045, lip: 1, price: 1500 },
  wata: { name: 'Eight Spoke', spokes: { n: 8, w: [0.036, 0.05], ri: 0.42 }, dish: 0.07, lip: 1, price: 1100 },
  dish: { name: 'Deep Dish', spokes: { n: 5, w: [0.07, 0.055] }, dish: 0.11, lip: 1, price: 1800 },
  multi: { name: 'Blade Twelve', spokes: { n: 12, w: [0.024, 0.017] }, dish: 0.035, price: 1600 },
  wye: { name: 'Y-Forged', spokes: { n: 7, w: [0.04, 0.06], fork: 0.5 }, dish: 0.04, price: 2400 },
  turbine: { name: 'Turbine', spokes: { n: 10, w: [0.03, 0.03], twist: 0.35 }, dish: 0.04, price: 2600 },
  fan: { name: 'Aero Disc', fan: 20, dish: 0.012, price: 3000 },
};

export function rimHoles(st, Rr) {
  const holes = [], arc = (r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return [Math.cos(a) * r, Math.sin(a) * r]; });
  if (st.spokes) {
    const { n, w, split, ri = 0.3, fork, twist = 0 } = st.spokes, angs = [];
    for (let i = 0; i < n; i++) { const a = i / n * TAU; if (split) angs.push(a - split, a + split); else angs.push(a); }
    const r0 = ri * Rr, r1 = Rr * 0.93, half = (r) => Math.asin(clamp(lerp(w[0], w[1], (r - r0) / (r1 - r0)) / r, -0.95, 0.95)) * 0.9;
    for (let i = 0; i < angs.length; i++) {
      const a0 = angs[i], a1 = angs[(i + 1) % angs.length] + (i === angs.length - 1 ? TAU : 0), tw = (r) => twist * ((r - r0) / (r1 - r0));
      if (a1 - a0 < half(r0) * 2 + 0.05) { // too tight at the hub: start further out
        let r = r0; while (r < r1 * 0.9 && a1 - a0 < half(r) * 2 + 0.06) r += 0.004;
        const pts = [[Math.cos((a0 + a1) / 2) * r, Math.sin((a0 + a1) / 2) * r], ...arc(r1, a0 + half(r1), a1 - half(r1), 3)];
        holes.push(roundPoly(pts, 0.012, 2)); continue;
      }
      const rm = (r0 + r1) / 2;
      const pts = [
        ...[r0, rm].map((r) => arc(r, a0 + half(r) + tw(r), 0, 0)[0]),
        ...arc(r1, a0 + half(r1) + tw(r1), a1 - half(r1) + tw(r1), 4),
        ...[rm, r0].map((r) => arc(r, a1 - half(r) + tw(r), 0, 0)[0]),
      ];
      holes.push(roundPoly(pts, 0.014, 2));
    }
    if (fork) for (const a of angs) { const rf = lerp(r0, r1, fork), h = half(r1) * 0.62; holes.push(roundPoly([[Math.cos(a) * rf, Math.sin(a) * rf], ...arc(r1, a - h, a + h, 2)], 0.008, 2)); }
  } else if (st.mesh) {
    const n = st.mesh, d = TAU / n;
    const rows = [[0.3, 0.42, 0.55, 0.026], [0.5, 0.66, 0.84, 0.028]];
    for (const [k, [a, b, c, g]] of rows.entries()) for (let i = 0; i < n; i++) {
      const t = (i + k * 0.5) * d, wv = d / 2 - g / (b * Rr) * 0.6;
      holes.push(roundPoly([[a, 0], [b, wv], [c, 0], [b, -wv]].map(([r, q]) => [Math.cos(t + q) * r * Rr, Math.sin(t + q) * r * Rr]), 0.006, 1));
    }
    for (let i = 0; i < n; i++) { const t = i * d, h = d * 0.32; holes.push(roundPoly([[0.76, 0], [0.92, h], [0.92, -h]].map(([r, q]) => [Math.cos(t + q) * r * Rr, Math.sin(t + q) * r * Rr]), 0.006, 1)); }
  } else if (st.fan) {
    for (let i = 0; i < st.fan; i++) { const t = i / st.fan * TAU; holes.push(roundPoly([[0.76, -0.05], [0.9, 0.0], [0.9, 0.1], [0.76, 0.05]].map(([r, q]) => [Math.cos(t + q) * r * Rr, Math.sin(t + q) * r * Rr]), 0.005, 1)); }
  }
  return holes;
}

const toX = new THREE.Matrix4().makeRotationZ(-Math.PI / 2); // lathe axis (y) -> car axis (x)
// Unit wheel: outer radius r, rim radius Rr, width w; outward face is +x.
export function buildWheel(style, r, Rr, w) {
  const st = RIMS[style] ?? RIMS.te, rim = new Soup(), tyre = new Soup(), hub = new Soup();
  const h = w / 2;
  const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([a, b]) => V2(a, b)), seg);
  // tyre
  const prof = [[Rr - 0.004, -h + 0.012], [Rr + 0.012, -h - 0.004], [(r + Rr) / 2, -h - 0.012], [r - 0.028, -h - 0.004], [r - 0.006, -h + 0.018], [r, -h + 0.045], [r, h - 0.045], [r - 0.006, h - 0.018], [r - 0.028, h + 0.004], [(r + Rr) / 2, h + 0.012], [Rr + 0.012, h + 0.004], [Rr - 0.004, h - 0.012]];
  tyre.add(lathe(prof, 30), [0.02, 0.02, 0.022], toX);
  // sidewall ring, so a turning wheel reads as turning
  for (let i = 0; i < 4; i++) tyre.add(new THREE.RingGeometry((r + Rr) / 2 - 0.007, (r + Rr) / 2 + 0.009, 7, 1, i * TAU / 4, 0.62), [0.42, 0.42, 0.42], mat(h + 0.0135, 0, 0, 0, Math.PI / 2));
  // barrel and lip
  const lip = st.lip ? 0.012 : 0.006;
  rim.add(lathe([[Rr - 0.03, -h + 0.01], [Rr - 0.026, h * 0.2], [Rr - 0.022, h - 0.03], [Rr - lip - 0.004, h - 0.012], [Rr - 0.002, h - 0.006], [Rr + 0.006, h + 0.002], [Rr + 0.008, h - 0.012]].reverse(), 40), [1, 1, 1], toX);
  // face
  const shape = new THREE.Shape(); shape.absarc(0, 0, Rr * 0.975, 0, TAU, false);
  for (const hole of rimHoles(st, Rr)) { const p = new THREE.Path(); hole.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); shape.holes.push(p); }
  const face = new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 1, curveSegments: 10 });
  const pos = face.attributes.position, dish = Math.min(st.dish, w * 0.42), v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const q = clamp(Math.hypot(v.x, v.y) / Rr, 0, 1); pos.setZ(i, v.z - dish * (1 - Math.pow(q, 1.6)) - 0.006 - (st.lip ? 0.02 : 0)); }
  face.computeVertexNormals();
  rim.add(face, [1, 1, 1], mat(h - 0.032, 0, 0, 0, Math.PI / 2));
  const xh = h - 0.038 - dish - (st.lip ? 0.02 : 0);
  rim.add(new THREE.CylinderGeometry(0.03, 0.036, 0.03, 14), [0.55, 0.55, 0.55], mat(xh + 0.034, 0, 0, 0, 0, -Math.PI / 2));
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.3; rim.add(new THREE.CylinderGeometry(0.009, 0.009, 0.02, 6), [0.25, 0.25, 0.25], mat(xh + 0.034, Math.cos(a) * 0.056, Math.sin(a) * 0.056, 0, 0, -Math.PI / 2)); }
  // brake disc
  hub.add(new THREE.CylinderGeometry(Rr * 0.74, Rr * 0.74, 0.024, 28), [0.32, 0.32, 0.34], mat(-0.005, 0, 0, 0, 0, Math.PI / 2));
  hub.add(new THREE.CylinderGeometry(Rr * 0.4, Rr * 0.4, 0.05, 16), [0.06, 0.06, 0.06], mat(0.005, 0, 0, 0, 0, Math.PI / 2));
  return { rim: rim.geometry(), tyre: tyre.geometry(), hub: hub.geometry() };
}
// Caliper sits still while the disc spins, so it lives apart.
export function buildCaliper(Rr) {
  const s = new Soup(), g = new THREE.BoxGeometry(0.07, Rr * 0.36, Rr * 0.62, 1, 1, 4), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i) / (Rr * 0.31); p.setY(i, p.getY(i) - z * z * Rr * 0.12); }
  g.computeVertexNormals();
  return s.add(g, [1, 1, 1], mat(0.01, Rr * 0.6, 0)).geometry();
}

// ---------- aero ----------
export const WINGS = {
  none: { name: 'None', price: 0 },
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
  if (!style || style === 'none') return;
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
    const race = kit.front === 'split', pts = hem(pr, 0, 0.02, 0.42);
    blade(S, pts, race ? 0.085 : 0.035, race ? 0.014 : 0.03, 0.012, race ? dark : dark, 'trim', 0.25);
    if (race) for (const s of [1, -1]) for (const [ss, y] of [[0.34, 0.33], [0.42, 0.45]]) {
      const x = pr.map(ss / def.L, 0.35, 1).x, z = pr.zF - ss;
      const g = new THREE.BoxGeometry(0.1, 0.008, 0.2); S.trim.add(g, dark, mat(s * (x + 0.02), y, z - 0.05, 0.28, s * 0.35, s * -0.1));
    }
  }
  if (kit.sides && kit.sides !== 'stock') {
    const race = kit.sides === 'blade', a = pr.axF + pr.arch[0] + 0.03, b = pr.axR - pr.arch[1] - 0.03, n = 8;
    for (const s of [1, -1]) for (let i = 0; i < n; i++) {
      const s0 = lerp(a, b, i / n), s1 = lerp(a, b, (i + 1) / n), P = (q) => { const y = pr.f.bot(q), x = pr.f.hw(q) - pr.f.sin(q) + pr.flareAt(q, y); return [x, y]; };
      const [x0, y0] = P(s0), [x1, y1] = P(s1), o = race ? 0.075 : 0.045, h = race ? 0.012 : 0.07, up = race ? 0 : 0.03, z0 = pr.zF - s0, z1 = pr.zF - s1, soup = race ? S.trim : S.paint, col = race ? dark : paint, U = [FLAT_UV, FLAT_UV, FLAT_UV];
      const q = (A, B, C, D, m) => { const f = (p) => ({ x: p[0] * s, y: p[1], z: p[2], nx: m[0] * s, ny: m[1], nz: m[2], k: m[3] ?? 1 }); soup.tri(f(A), f(B), f(C), col, U); soup.tri(f(A), f(C), f(D), col, U); };
      q([x0 - 0.05, y0 + up + 0.03, z0], [x1 - 0.05, y1 + up + 0.03, z1], [x1 + o, y1 + up, z1], [x0 + o, y0 + up, z0], [0.25, 0.97, 0]);
      q([x0 + o, y0 + up, z0], [x1 + o, y1 + up, z1], [x1 + o * 0.8, y1 + up - h, z1], [x0 + o * 0.8, y0 + up - h, z0], [1, 0, 0, 0.8]);
    }
  }
  if (kit.rear && kit.rear !== 'stock') {
    const race = kit.rear === 'race', pts = hem(pr, 1, 0.02, 0.28);
    blade(S, pts, race ? 0.09 : 0.03, 0.02, 0.0, dark, 'trim', 0.2);
    const y = pr.map(1, 0.02, 0).y, z = pr.zF - pr.map(1, 0.02, 0).s, n = race ? 4 : 2;
    for (let i = 0; i < n; i++) { const x = (i + 0.5) * def.W * 0.32 / n; for (const s of [1, -1]) plate(S.trim, [[z + 0.24, y - 0.045], [z - (race ? 0.09 : 0.03), y - 0.05], [z - (race ? 0.09 : 0.03), y + (race ? 0.09 : 0.06)], [z + 0.05, y + 0.06]], s * x, 0.01, dark); }
  }
  if (kit.hood === 'scoop') { // ram scoop, open at the front and faired into the bonnet at the back
    const e = def.cab.ws[0] - 0.13, n = Math.min(0.66, e * 0.45), a = e - n, h = 0.095, y = (s, x) => pr.yTop(s, Math.min(1, Math.abs(x) / pr.f.hw(s))), P = (s, x, d, m, k = 1) => ({ x, y: y(s, x) + d, z: pr.zF - s, nx: m[0], ny: m[1], nz: m[2], k }), U = [FLAT_UV, FLAT_UV, FLAT_UV], w0 = 0.23, w1 = 0.28, N = 6, up = [0, 0.99, -0.14], quad = (S2, A, B, C, D, c, u) => { S2.tri(A, B, C, c, u); S2.tri(A, C, D, c, u); };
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

// How far back the tail panel is at a given height and distance from the centre line.
const tailS = (pr, x, y) => { const s = pr.L - 0.03, y0 = pr.f.bot(s), B = clamp((y - y0) / (pr.yTop(s, 0) - y0), 0.02, 0.98); return pr.map(1, B, clamp(Math.abs(x) / pr.f.hw(s), 0, 1)).s; };
export const PLATE = { x: 1400, y: 1444, w: 360, h: 84 };

// ---------- mirrors, exhausts, interior ----------
export function addDetails(S, def, pr, opt = {}) {
  const g = def.cab, zF = pr.zF;
  // door mirrors
  if (def.mirror !== false) {
    const m = def.mirror ?? {}, s0 = m.s ?? lerp(g.ws[0], g.ws[1], 0.62) + 0.12, y = m.y ?? pr.f.sh(s0) + 0.09, x = m.x ?? pr.edgeX(s0) + 0.07, geo = new THREE.SphereGeometry(1, 12, 8), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i); if (z < -0.15) p.setZ(i, -0.15); const c = p.getX(i); p.setX(i, Math.sign(c) * Math.pow(Math.abs(c), 0.7)); const yy = p.getY(i); p.setY(i, Math.sign(yy) * Math.pow(Math.abs(yy), 0.75)); }
    geo.computeVertexNormals();
    for (const s of [1, -1]) {
      S.paint.add(geo, [1, 1, 1], mat(s * x, y, zF - s0, 0, s * -0.12, 0, m.w ?? 0.095, m.h ?? 0.062, 0.085), FLAT_UV);
      S.chrome.add(new THREE.PlaneGeometry(0.15, 0.09), [0.55, 0.6, 0.65], mat(s * x, y, zF - s0 - 0.0145, 0, Math.PI - s * 0.12, 0));
      S.trim.add(new THREE.BoxGeometry(0.14, 0.03, 0.06), [0.02, 0.02, 0.02], mat(s * (x - 0.085), y - 0.045, zF - s0, 0, 0, s * 0.4));
    }
  }
  if (def.bigWing) { // rear wing moulded into the bodywork
    const { y, s, chord } = def.bigWing, z = zF - s, xw = pr.f.hw(s) - 0.02;
    foil(S.paint, xw * 2, chord, 0, y, z, -0.1, 0.045);
    for (const k of [1, -1]) { const y0 = pr.f.sh(s) - 0.12; plate(S.paint, [[z + 0.42, y0 + 0.1], [z - chord * 0.55, y0], [z - chord * 0.62, y + 0.012], [z + chord * 0.34, y + 0.022]], k * (xw - 0.012), 0.036, [1, 1, 1], (x, yy, zz) => { const q = chartPx('left', zF - zz, yy, def.L); return [q[0] / ATLAS.w, 1 - q[1] / ATLAS.h]; }); }
  }
  // number plate: a real plate standing just off the tail, textured from its own corner of the atlas
  if (def.plate !== false) {
    const p = def.plate ?? { y: 0.62 }, z0 = zF - tailS(pr, 0, p.y - 0.07), z1 = zF - tailS(pr, 0, p.y + 0.07), z = Math.min(z0, z1) - 0.014, g2 = new THREE.PlaneGeometry(0.33, 0.165), uv = g2.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (PLATE.x + uv.getX(i) * PLATE.w) / ATLAS.w, 1 - (PLATE.y + (1 - uv.getY(i)) * PLATE.h) / ATLAS.h);
    const m = mat(p.x ?? 0, p.y, z, 0, Math.PI, 0), gg = g2.toNonIndexed(), pos = gg.attributes.position, q = [];
    for (let i = 0; i < pos.count; i++) q.push([gg.attributes.uv.getX(i), gg.attributes.uv.getY(i)]);
    let k = 0; S.paint.add(gg, [1, 1, 1], m, () => q[k++]);
    S.trim.add(new THREE.BoxGeometry(0.345, 0.18, 0.03), [0.02, 0.02, 0.02], mat(p.x ?? 0, p.y, z + 0.017));
  }
  // exhaust tips
  for (const e of def.exhaust ?? []) {
    const [x, y, r, , col = '#9a9a9f'] = e, sIn = def.L - tailS(pr, x, y) - 0.05, out = new THREE.CylinderGeometry(r, r, 0.16, 16, 1, true), inn = new THREE.CircleGeometry(r * 0.96, 16);
    for (const s of x === 0 ? [1] : [1, -1]) {
      S.chrome.add(out, rgb(col), mat(s * x, y, zF - def.L + sIn + 0.09, Math.PI / 2)); S.trim.add(inn, [0.004, 0.004, 0.004], mat(s * x, y, zF - def.L + sIn + 0.05, 0, Math.PI));
      S.chrome.add(new THREE.TorusGeometry(r, r * 0.1, 6, 16), rgb(col), mat(s * x, y, zF - def.L + sIn + 0.01));
    }
  }
  // interior
  const yb = pr.yTop(g.ws[0] + 0.3, 0) - 0.02, zD = zF - g.ws[0] - 0.42, w = pr.wB(g.ws[1]) - 0.06, dk = [0.03, 0.03, 0.033], seatC = opt.seat ?? [0.05, 0.05, 0.055], sf = 0.22;
  S.trim.add(new THREE.BoxGeometry(w * 2, 0.18, 0.42), dk, mat(0, yb - 0.1, zD));
  S.trim.add(new THREE.BoxGeometry(w * 2, 0.04, g.rw[1] - g.ws[0] - 0.3), dk, mat(0, sf, zF - (g.ws[0] + g.rw[1]) / 2 - 0.05));
  S.trim.add(new THREE.BoxGeometry(0.2, 0.26, 1.0), dk, mat(0, sf + 0.12, zD - 0.62));
  const seatS = def.seat ?? g.ws[1] + 0.52, driverX = (def.rhd ? -1 : 1) * Math.min(0.37, w * 0.56);
  for (const s of [1, -1]) {
    const x = s * Math.abs(driverX);
    S.trim.add(new THREE.BoxGeometry(0.44, 0.14, 0.5), seatC, mat(x, sf + 0.12, zF - seatS + 0.22, -0.12));
    S.trim.add(new THREE.BoxGeometry(0.44, 0.62, 0.12), seatC, mat(x, sf + 0.42, zF - seatS - 0.1, -0.24));
    S.trim.add(new THREE.BoxGeometry(0.26, 0.17, 0.1), seatC, mat(x, sf + 0.78, zF - seatS - 0.19, -0.2));
  }
  S.trim.add(new THREE.TorusGeometry(0.17, 0.016, 6, 20), [0.02, 0.02, 0.02], mat(driverX, yb - 0.02, zD - 0.3, -0.35));
  // rear bulkhead stops you looking straight through the shell into the wheel wells
  S.trim.add(new THREE.BoxGeometry(w * 1.9, 0.5, 0.05), dk, mat(0, sf + 0.26, zF - (def.bulk ?? seatS + 0.62)));
  if (opt.cage) for (const s of [1, -1]) {
    const top = pr.roof(g.ws[1] + 0.4) - 0.08, c = [0.75, 0.75, 0.78], r = 0.02, xr = pr.wR(g.ws[1] + 0.4) - 0.06, xb = w - 0.02, z1 = zF - g.ws[1] - 0.05, z2 = zF - seatS - 0.28;
    const bar = (a, b) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()); S.trim.add(new THREE.CylinderGeometry(r, r, d.length(), 6), c, new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1))); };
    bar([s * xb, sf, z2], [s * xr, top, z2]); bar([s * xr, top, z2], [s * xr, top, z1]); bar([s * xr, top, z1], [s * xb, yb, zD]);
    bar([s * xr, top, z2], [s * xb * 0.8, yb - 0.1, zF - g.rw[1] + 0.3]); if (s > 0) { bar([xr, top, z2], [-xr, top, z2]); bar([xr, top, z2], [-xb, sf, z2]); bar([xr, top, z1], [-xr, top, z1]); }
  }
  if (opt.driver !== false) {
    const suit = rgb(opt.suit ?? '#c8102e'), hel = rgb(opt.helmet ?? '#f4f4f4'), z = zF - seatS + 0.02, roofY = pr.roof(clamp(seatS, g.ws[1], g.rw[0])), hy = Math.min(roofY - 0.2, sf + 0.86);
    const body = new THREE.CapsuleGeometry(0.17, 0.26, 3, 10); S.trim.add(body, suit, mat(driverX, hy - 0.4, z, -0.16, 0, 0, 1.1, 1, 0.75));
    for (const s of [1, -1]) { const A = new THREE.Vector3(driverX + s * 0.2, hy - 0.26, z), B = new THREE.Vector3(driverX + s * 0.13, yb + 0.02, zD - 0.27), d = B.clone().sub(A); S.trim.add(new THREE.CapsuleGeometry(0.05, d.length() - 0.08, 2, 6), suit, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1))); }
    S.trim.add(new THREE.SphereGeometry(0.142, 14, 10), hel, mat(driverX, hy, z + 0.02, 0, 0, 0, 0.94, 1.02, 1.06));
    S.trim.add(new THREE.SphereGeometry(0.143, 12, 5, Math.PI * 0.14, Math.PI * 0.72, Math.PI * 0.36, Math.PI * 0.2), [0.01, 0.012, 0.02], mat(driverX, hy, z + 0.026, 0, 0, 0, 0.95, 1.03, 1.07));
  }
}
