// The rest area for car meets: tar and painted bays, shops along one side, an expressway going round, the city beyond.
import * as THREE from '../vendor/three.module.min.js';
import { canvas, lin, noise, Mesher } from './world.js';
import { roadMaterial } from './surfaces.js';
import { crowd, towers, shops, vending } from './props.js';
import { grow } from './plants.js';
import { SPONSORS, drawDecal } from './livery.js';
import { clamp, lerp, smooth, rng, TAU, mix } from './util.js';
import { EDGE, BAYS, BAY, ISLANDS, PAD, WATCH } from './lotplan.js';

const Q = Math.PI / 2, JP = "'FL Kanji','Dela Gothic One','Hiragino Sans','Noto Sans JP',sans-serif", EN = "'Barlow Condensed',sans-serif", WHITE = [0.78, 0.78, 0.75], YELLOW = [0.66, 0.4, 0.04];
const over = { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 };
const flat = (M, x0, z0, x1, z1, y, c, lamp, uv) => M.quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], c, uv, lamp);

// A level sheet with light from the lamps at every corner of its cells.
function sheet(w, x0, z0, x1, z1, y, cell, mat, uv, col, o) {
  const nx = Math.max(1, Math.round((x1 - x0) / cell)), nz = Math.max(1, Math.round((z1 - z0) / cell)), M = new Mesher(); for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = lerp(x0, x1, i / nx), z = lerp(z0, z1, j / nz); M.v(x, y, z, 0, 1, 0, ...uv(x, z), col(x, z), w.glow(x, y, z, 0)); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1; M.i.push(a, c, b, b, c, c + 1); } return w.add(M.geometry(), mat, o);
}

// ---------- the tar ----------
// Painted like the roads are: red = paint, green = tone of the tar (half = unchanged), blue = yellow paint.
function tarPaint(w, X0, Z0, W, H, m) {
  const r = rng(31), px = (x) => (x - X0) * m, pz = (z) => (z - Z0) * m, tone = (v) => (v > 0 ? `rgba(0,255,0,${v})` : `rgba(0,0,0,${-v})`), c = canvas(W, H, (g) => {
    g.fillStyle = 'rgb(0,128,0)'; g.fillRect(0, 0, W, H); g.lineCap = g.lineJoin = 'round';
    const spot = (x, z, a, k, b = a) => { g.save(); g.translate(px(x), pz(z)); g.scale(1, b / a); const q = g.createRadialGradient(0, 0, 0, 0, 0, a * m); q.addColorStop(0, tone(k)); q.addColorStop(0.55, tone(k * 0.55)); q.addColorStop(1, k > 0 ? 'rgba(0,255,0,0)' : 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(-a * m, -a * m, a * 2 * m, a * 2 * m); g.restore(); };
    for (let i = 0; i < 90; i++) spot(lerp(EDGE.x0, EDGE.x1, r()), lerp(-EDGE.z, EDGE.z, r()), 2 + r() * 7, (r() - 0.56) * 0.2);
    // strips the paver left, patches, cracks and poured tar
    g.fillStyle = tone(-0.26); for (let x = EDGE.x0 + 4.4; x < EDGE.x1; x += 5.1) g.fillRect(px(x), 0, Math.max(1.4, 0.05 * m), H); for (const z of [-41.5, -7.4, 23.2, 51.4]) g.fillRect(0, pz(z), W, Math.max(1.4, 0.05 * m));
    for (let i = 0; i < 9; i++) { const x = lerp(-26, 26, r()), z = lerp(-55, 55, r()), a = 1 + r() * 2.6, b = 1.4 + r() * 5; g.fillStyle = tone(-0.13 - r() * 0.12); g.fillRect(px(x), pz(z), a * m, b * m); g.strokeStyle = tone(-0.32); g.lineWidth = 0.09 * m; g.strokeRect(px(x), pz(z), a * m, b * m); }
    for (let i = 0; i < 46; i++) { let x = px(lerp(-28, 29, r())), z = pz(lerp(-57, 57, r())), a = r() * TAU; const fat = r() < 0.3; g.strokeStyle = tone(fat ? -0.42 : -0.34); g.lineWidth = (fat ? 0.12 : 0.05) * m; g.beginPath(); g.moveTo(x, z); for (let k = 0; k < 9 + r() * 20; k++) { a += (r() - 0.5) * 0.9; x += Math.cos(a) * 0.45 * m; z += Math.sin(a) * 0.45 * m; g.lineTo(x, z); } g.stroke(); }
    // where cars have stood for years: drips under the engine, two worn tyre tracks
    for (const b of BAYS) { const n = Math.sin(b.a); spot(b.x + n * 1.3, b.z + (r() - 0.5) * 0.4, 0.75 + r() * 0.5, -0.24 - r() * 0.3); if (r() < 0.6) spot(b.x - n * 1.2, b.z, 0.4 + r() * 0.3, -0.3); }
    // rubber: rings on the skid pad, streaks where people pull away
    const arc = (cx, cz, a, from, len, wd, k) => { g.strokeStyle = tone(-k); g.lineWidth = wd * m; g.beginPath(); g.arc(px(cx), pz(cz), a * m, from, from + len); g.stroke(); };
    spot(PAD.x, PAD.z, 17, -0.2); for (let i = 0; i < 230; i++) { const a = 3 + Math.pow(r(), 0.8) * 10.5, f = r() * TAU, l = 0.5 + Math.pow(r(), 2) * 4.6, k = 0.05 + r() * 0.15, ox = PAD.x + (r() - 0.5) * 5, oz = PAD.z + (r() - 0.5) * 5; arc(ox, oz, a, f, l, 0.2 + r() * 0.08, k); arc(ox, oz, a + 1.35 + r() * 0.3, f + (r() - 0.5) * 0.12, l * 0.92, 0.2 + r() * 0.06, k * 0.8); }
    for (let i = 0; i < 26; i++) { const x = (r() < 0.5 ? 16.5 : -14) + (r() - 0.5) * 9, z = lerp(-10, 44, r()), l = 2 + r() * 9, b = (r() - 0.5) * 1.6; for (const o of [-0.74, 0.74]) { const q = g.createLinearGradient(0, pz(z), 0, pz(z + l)); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(0.15, tone(-0.26)); q.addColorStop(1, 'rgba(0,0,0,0)'); g.strokeStyle = q; g.lineWidth = 0.21 * m; g.beginPath(); g.moveTo(px(x + o), pz(z)); g.quadraticCurveTo(px(x + o), pz(z + l / 2), px(x + o + b), pz(z + l)); g.stroke(); } }
    g.globalCompositeOperation = 'lighter'; g.strokeStyle = 'rgb(200,0,200)'; g.lineWidth = 0.16 * m; g.setLineDash([1.4 * m, 0.9 * m]); g.beginPath(); g.arc(px(PAD.x), pz(PAD.z), PAD.r * m, 0, TAU); g.stroke(); g.setLineDash([]); g.lineCap = 'butt'; for (const a of [0, Q]) { g.beginPath(); g.moveTo(px(PAD.x - Math.cos(a) * 0.9), pz(PAD.z - Math.sin(a) * 0.9)); g.lineTo(px(PAD.x + Math.cos(a) * 0.9), pz(PAD.z + Math.sin(a) * 0.9)); g.stroke(); }
    g.globalCompositeOperation = 'multiply'; for (let i = 0; i < 2600; i++) { const v = 60 + r() * 150 | 0; g.fillStyle = `rgb(${v},255,${v})`; g.fillRect(r() * W, r() * H, 1 + r() * 4, 1 + r() * 4); }
  }), t = new THREE.CanvasTexture(c); t.anisotropy = 8; w.texs.push(t); return t;
}

// Words and arrows on the tar, worn by tyres. Each entry of the sheet: [left, top, width, height] in 128ths.
const MARKS = { slow: [0, 0, 32, 64], up: [32, 0, 24, 64], turn: [56, 0, 40, 64], p: [96, 0, 32, 40], name: [0, 64, 128, 26], pad: [0, 90, 128, 26] };
const markSheet = (w) => w.tex(canvas(1024, 1024, (g) => {
  g.fillStyle = g.strokeStyle = '#d9d9d4'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `400 224px ${JP}`; g.fillText('徐', 128, 128); g.fillText('行', 128, 384);
  g.beginPath(); g.moveTo(352, 20); g.lineTo(436, 200); g.lineTo(376, 200); g.lineTo(376, 492); g.lineTo(328, 492); g.lineTo(328, 200); g.lineTo(268, 200); g.fill();
  g.beginPath(); g.moveTo(748, 160); g.lineTo(612, 40); g.lineTo(612, 116); g.quadraticCurveTo(480, 130, 480, 300); g.lineTo(480, 492); g.lineTo(532, 492); g.lineTo(532, 300); g.quadraticCurveTo(532, 206, 612, 200); g.lineTo(612, 280); g.fill();
  g.font = `italic 900 330px ${EN}`; g.fillText('P', 896, 170); g.font = `italic 900 190px ${EN}`; g.fillText('KAMINARI MEET', 512, 622); g.fillText('SKID PAD', 512, 830);
  g.globalCompositeOperation = 'destination-out'; const r = rng(8); for (let i = 0; i < 7000; i++) { g.globalAlpha = 0.2 + r() * 0.7; g.beginPath(); g.ellipse(r() * 1024, r() * 1024, 0.4 + r() * r() * 3.4, 0.4 + r() * r() * 1.9, r() * 3, 0, 7); g.fill(); }
}), false, 8);

function ground(w) {
  const X0 = EDGE.x0 - 0.7, X1 = EDGE.x1 + 0.1, Z0 = -EDGE.z - 0.7, Z1 = EDGE.z + 0.7, m = w.q.std ? 16 : 8, map = tarPaint(w, X0, Z0, Math.round((X1 - X0) * m), Math.round((Z1 - Z0) * m), m);
  sheet(w, X0, Z0, X1, Z1, 0, 1.7, w.roadMat = w.mat(roadMaterial(w, map)), (x, z) => [(x - X0) / (X1 - X0), 1 - (z - Z0) / (Z1 - Z0)], (x, z) => { const v = 0.94 + noise(x * 0.09, z * 0.09) * 0.16; return [v, v, v]; });
  const M = new Mesher(), gl = (x, z) => w.glow(x, 0, z, 0), rect = (x0, z0, x1, z1, c, y = 0.012) => flat(M, Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), y, c, gl((x0 + x1) / 2, (z0 + z1) / 2)), stops = [];
  // bays: a line either side, wheel stops at the back
  for (const b of BAYS) { const n = Math.sin(b.a), x0 = b.x - BAY.len / 2, z = b.z - b.gap / 2; for (const zz of b.id.endsWith('1') && b.id.length === 2 ? [z, z + b.gap] : [z + b.gap]) for (let k = 0; k < 3; k++) rect(x0 + k * BAY.len / 3, zz - 0.06, x0 + (k + 1) * BAY.len / 3, zz + 0.06, WHITE); for (const s of [-0.82, 0.82]) stops.push([b.x - n * (BAY.len / 2 - 0.62), 0, b.z + s, 0, 1]); }
  { const g = new THREE.BoxGeometry(0.17, 0.11, 0.6); g.translate(0, 0.055, 0); w.instances(g, w.mat(new THREE.MeshLambertMaterial({ color: '#b9b9b2', emissive: '#4a4843', emissiveIntensity: 0.5 })), stops); }
  // stop lines, a crossing to the shops, hatching at the corners
  for (const [x, z] of [[16.4, -13.6], [-14, 50]]) for (let k = 0; k < 4; k++) rect(x - 5.6 + k * 2.8, z, x - 2.8 + k * 2.8, z + 0.3, WHITE); for (let k = 0; k < 8; k++) rect(23.6 - k * 1.7, 46.6, 24.45 - k * 1.7, 50.4, WHITE);
  for (let k = 0; k < 9; k++) { const x = 21.4 + k * 1.05, z = 51.6; M.quad([x, 0.012, z], [x + 2, 0.012, z + 5.4], [x + 2.45, 0.012, z + 5.4], [x + 0.45, 0.012, z], YELLOW, undefined, gl(x + 1, z + 2.7)); }
  w.add(M.geometry(), w.surface({ p: { vertexColors: true, ...over } }));
  const T = new Mesher(), mark = (k, x, z, wd, turn) => { const [u, v, a, b] = MARKS[k], h = wd * b / a / 2, c = Math.cos(turn), s = Math.sin(turn), P = (i, j) => [x + c * i * wd / 2 + s * j * h, 0.014, z - s * i * wd / 2 + c * j * h]; T.quad(P(1, -1), P(-1, -1), P(-1, 1), P(1, 1), [1, 1, 1], [u / 128 + 0.002, 1 - (v + b) / 128, (u + a) / 128 - 0.002, 1 - v / 128], gl(x, z)); };
  // read by drivers going up lane one and down lane two
  mark('slow', 16.5, 5, 2.2, 0); mark('up', 16.5, 26, 1.7, 0); mark('turn', 13.4, 38, 2.6, 0); mark('slow', -14, 38, 2.2, Math.PI); mark('up', -14, 18, 1.7, Math.PI); mark('up', 24.6, -30, 1.7, 0); mark('up', -23, -32, 1.7, Math.PI); mark('name', 16.4, -6.6, 11, 0); mark('pad', 0.5, -10.6, 8, 0);
  w.add(T.geometry(), w.surface({ p: { map: markSheet(w), vertexColors: true, transparent: true, depthWrite: false, ...over } }), { order: 1 });
}

// ---------- pavement, islands, parapet ----------
// A raised block with a pale kerb round it. sides: which edges show a kerb.
function raised(w, x0, z0, x1, z1, y, sides = 'nesw') {
  const S = w.solid, K = lin('#a9a8a2'), k = 0.2, run = (a, b, f) => { const n = Math.max(1, Math.round((b - a) / 3.4)); for (let i = 0; i < n; i++) { const p = lerp(a, b, (i + 0.5) / n); f(p, (b - a) / n - 0.015); } }, box = (x, z, a, b) => S.box(x, -0.1, z, a, y + 0.115, b, 0, noise(x * 3, z * 3) > 0.5 ? K : K.map((v) => v * 0.93), false, w.glow(x, y, z, 0));
  if (sides.includes('w')) run(z0, z1, (z, l) => box(x0 + k / 2, z, k, l)); if (sides.includes('e')) run(z0, z1, (z, l) => box(x1 - k / 2, z, k, l)); if (sides.includes('s')) run(x0, x1, (x, l) => box(x, z0 + k / 2, l, k)); if (sides.includes('n')) run(x0, x1, (x, l) => box(x, z1 - k / 2, l, k));
  sheet(w, x0, z0, x1, z1, y, 1.8, w.groundMat, () => [0.12, 0.1], (x, z) => { const v = 1.5 + noise(x * 0.7, z * 0.7) * 0.3; return [v, v, v]; });
}
const rim = (step = 2) => {
  const { x0, x1, z: e, r } = EDGE, P = [], line = (ax, az, bx, bz, nx, nz) => { const l = Math.hypot(bx - ax, bz - az), n = Math.round(l / step); for (let i = 0; i < n; i++) P.push([lerp(ax, bx, i / n), lerp(az, bz, i / n), nx, nz]); }, arc = (cx, cz, a) => { const n = Math.round(r * Q / step); for (let i = 0; i < n; i++) { const t = a + i / n * Q; P.push([cx + Math.cos(t) * r, cz + Math.sin(t) * r, Math.cos(t), Math.sin(t)]); } };
  line(x1 + 11, e, x0 + r, e, 0, 1); arc(x0 + r, e - r, Q); line(x0, e - r, x0, -e + r, -1, 0); arc(x0 + r, -e + r, Math.PI); line(x0 + r, -e, x1 + 11, -e, 0, -1); P.push([x1 + 11, -e, 0, -1]); let s = 0; P.forEach((p, i) => { if (i) s += Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]); p.push(s); }); return P;
};
function parapet(w) {
  const P = rim(), prof = [[0, 0], [0.13, 0.28], [0.2, 0.84], [0.44, 0.84], [0.5, 0]], M = new Mesher(), R = new Mesher(), st = lin('#9aa0a5'), L = [0]; prof.forEach(([a, h], k) => k && L.push(L[k - 1] + Math.hypot(a - prof[k - 1][0], h - prof[k - 1][1])));
  for (let i = 1; i < P.length; i++) { const A = P[i - 1], B = P[i], at = (p, [a, h]) => [p[0] + p[2] * a, h - 0.02, p[1] + p[3] * a], mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2, g = w.glow(mx - A[2] * 0.5, 0.5, mz - A[3] * 0.5, 0), v = 1.16 + noise(i * 0.4, 2) * 0.2; for (let k = 0; k < prof.length - 1; k++) M.quad(at(B, prof[k]), at(A, prof[k]), at(A, prof[k + 1]), at(B, prof[k + 1]), k === 0 ? [v * 0.8, v * 0.8, v * 0.8] : [v, v, v], [B[4] / 4.2, L[k] / 4.2, A[4] / 4.2, L[k + 1] / 4.2], g);
    const ry = Math.atan2(B[0] - A[0], B[1] - A[1]), len = Math.hypot(B[0] - A[0], B[1] - A[1]) + 0.02, ox = (A[2] + B[2]) / 2 * 0.32, oz = (A[3] + B[3]) / 2 * 0.32; R.box(mx + ox, 1.1, mz + oz, 0.075, 0.075, len, ry, st, true, g); R.box(A[0] + A[2] * 0.32, 0.8, A[1] + A[3] * 0.32, 0.06, 0.32, 0.06, ry, st, false, g); }
  w.add(M.geometry(), w.surface({ grime: 0.7, p: { map: w.art.wall_c, vertexColors: true, side: THREE.DoubleSide } }), { recv: false }); w.add(R.geometry(), w.surface({ p: { vertexColors: true } }), { recv: false });
}
// Sponsor boards hung on the inside of the parapet behind the far row, and round the skid pad.
function boards(w) {
  const ids = Object.keys(SPONSORS), N = ids.length, tex = w.tex(canvas(512, 96 * N, (g) => ids.forEach((id, i) => { const sp = SPONSORS[id]; g.fillStyle = sp.bg ?? '#f4f4f0'; g.fillRect(0, i * 96, 512, 96); g.save(); g.translate(256, i * 96 + 48); g.scale(290, 290); g.beginPath(); g.rect(-0.9, -0.165, 1.8, 0.33); g.clip(); drawDecal(g, { k: 'spon', id }); g.restore(); })), false, 6), M = new Mesher(); let k = 0;
  const put = (x, z, nx, nz, len = 5) => { const T = [nz, -nx], H = len / 2, p = (d, y) => [x + T[0] * d + nx * lerp(0.1, -0.06, y), 0.12 + y * 0.68, z + T[1] * d + nz * lerp(0.1, -0.06, y)], id = k++ % N; M.quad(p(-H, 0), p(H, 0), p(H, 1), p(-H, 1), [1, 1, 1], [0, 1 - (id + 1) / N + 0.004, 1, 1 - id / N - 0.004], w.glow(x + nx, 0.5, z + nz, 0)); };
  for (let z = -42; z <= 42; z += 6.8) put(EDGE.x0, z, 1, 0); for (let x = -13; x <= 26; x += 6.8) { put(x, -EDGE.z, 0, 1); put(x, EDGE.z, 0, -1); }
  w.add(M.geometry(), w.mat(new THREE.MeshLambertMaterial({ map: tex, emissive: '#fff', emissiveMap: tex, emissiveIntensity: 0.3, side: THREE.DoubleSide })), { recv: false });
}

// ---------- the shops ----------
const SHOPS = [['拉麺', '#b3121d', '#fff6df'], ['24H', '#0c7a43', '#ffffff'], ['BOOSTLAB', '#111214', '#ff5a1f'], ['居酒屋', '#1a1030', '#ffb545'], ['OCTANE', '#b3121d', '#fff4dc'], ['改造車', '#081c2c', '#39d5ff'], ['HOSHI', '#ffd400', '#111214'], ['KANSEI', '#0c7a43', '#ffffff'], ['タイヤ', '#ffd400', '#111214'], ['NIGHT TOFU', '#f5f3ee', '#d11f2b'], ['夜風', '#160a26', '#e2b3ff'], ['NEKO', '#f7a1c4', '#5b1136'], ['REST AREA', '#0b3aa8', '#ffffff'], ['SLIDE CO', '#6a2bd9', '#ffffff'], ['駐車場', '#0b3aa8', '#ffffff'], ['TORQUE CAFE', '#2b1a12', '#ffcf8a']];
const FRONT = 40.4, SZ = [-33, 57.4];
function shopRow(w) {
  const r = rng(12), n = 15, band = w.tex(canvas(2048, 320, (g) => SHOPS.forEach(([tx, bg, ink], k) => { const x = (k % 4) * 512, y = Math.floor(k / 4) * 80; g.fillStyle = bg; g.fillRect(x, y, 512, 80); g.fillStyle = ink; g.fillRect(x, y + 71, 512, 3); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = /[^\x00-\x7f]/.test(tx) ? `400 56px ${JP}` : `italic 900 62px ${EN}`; g.fillText(tx, x + 256, y + 38, 480); })), false, 4), L = [], step = (SZ[1] - SZ[0]) / n, dark = lin('#2b2d33'), mid = (SZ[0] + SZ[1]) / 2, len = SZ[1] - SZ[0];
  for (let k = 0; k < n; k++) L.push({ p: [FRONT, 0.14, SZ[0] + (k + 0.012) * step], q: [FRONT, 0.14, SZ[0] + (k + 0.988) * step], n: [-1, 0], h: 4.1, room: Math.floor(r() * 7), sign: k % 16 }); shops(w, L, band);
  towers(w, [{ x: FRONT + 8.1, y: 0, z: mid, r: 0, w: 16, h: 9.6, d: len, k: 0 }], [['#8d8f94', 4.6, 4.9, [0.04, 0.96, 0.2, 0.86], 0.7, 0.7, 0]]);
  const S = w.solid; S.box(FRONT - 0.95, 4.28, mid, 2.1, 0.22, len, 0, dark, true, [0.05, 0.045, 0.04]); S.box(FRONT + 8.1, 9.6, mid, 16.6, 0.5, len + 0.6, 0, lin('#6d7076'), true); for (let k = 0; k <= n; k++) S.box(FRONT - 1.85, 0.1, SZ[0] + k * step, 0.14, 4.2, 0.14, 0, dark, false, w.glow(FRONT - 2, 2, SZ[0] + k * step, 0)); for (const [x, z] of [[46, -20], [50, 6], [47, 30], [51, 48]]) S.box(x, 10.1, z, 3.4, 1.5, 2.6, 0, lin('#85888d'));
  // the name on the roof, in tubes of light
  const sign = w.tex(canvas(2048, 256, (g) => { g.fillStyle = '#07070b'; g.fillRect(0, 0, 2048, 256); g.textBaseline = 'middle'; const tube = (t, x, px, room, col) => { if ('letterSpacing' in g) g.letterSpacing = '5px'; do g.font = `italic 900 ${px}px ${EN}`; while (g.measureText(t).width > room && (px -= 4) > 60); g.lineJoin = 'round'; for (const [lw, a] of [[26, 0.16], [15, 0.26], [8, 1]]) { g.globalAlpha = a; g.strokeStyle = col; g.lineWidth = lw; g.strokeText(t, x, 134); } g.globalAlpha = 1; g.strokeStyle = '#fff'; g.lineWidth = 2.6; g.strokeText(t, x, 134); }; tube('KAMINARI', 62, 212, 780, '#ff2f5e'); g.fillStyle = '#d99a12'; g.fillRect(888, 28, 200, 200); g.fillStyle = '#120a02'; g.font = `400 168px ${JP}`; if ('letterSpacing' in g) g.letterSpacing = '0px'; g.textAlign = 'center'; g.fillText('雷', 988, 132); g.textAlign = 'left'; tube('PARKING AREA', 1144, 176, 842, '#25d3ff'); }), false, 8), G = new Mesher(), sx = FRONT - 0.3, z0 = -6, z1 = 34, y0 = 10.5, y1 = 15.5; G.quad([sx, y0, z0], [sx, y0, z1], [sx, y1, z1], [sx, y1, z0], [1, 1, 1]); w.add(G.geometry(), w.mat(new THREE.MeshBasicMaterial({ map: sign, color: new THREE.Color(1.7, 1.7, 1.7), side: THREE.DoubleSide })), { recv: false });
  S.box(sx + 0.25, y0 - 0.2, (z0 + z1) / 2, 0.3, y1 - y0 + 0.4, z1 - z0 + 0.5, 0, [0.012, 0.012, 0.016], true); for (let z = z0 + 2; z < z1; z += 6) S.box(sx + 1.3, 9.6, z, 0.16, 5, 0.16, 0, dark); for (const [z, c] of [[2, '#ff2f5e'], [12.5, '#ffd23a'], [24, '#25d3ff']]) w.flares.push([sx - 0.8, 13, z, lin(c).map((v) => v * 0.45), 13]);
  // drinks machines, benches, bins, tactile paving
  const V = []; for (let k = 0; k < 6; k++) V.push([FRONT - 0.62, 0.15, 3.6 + k * 1.16, -Q, k % 2]); for (const z of [-28.4, -27.2, 44, 45.2]) V.push([FRONT - 0.62, 0.15, z, -Q, z < 0 ? 1 : 0]); vending(w, V); const wd = lin('#7a5a3c'); for (const z of [-22, -14, 14, 22, 36]) { const g = w.glow(36, 0.5, z, 0); S.box(35.6, 0.42, z, 0.46, 0.07, 1.8, 0, wd, true, g); for (const s of [-0.7, 0.7]) S.box(35.6, 0.14, z + s, 0.4, 0.3, 0.08, 0, dark, false, g); }
  const T = new Mesher(); for (let z = -57; z < 57; z += 3) flat(T, 32.6, z, 32.9, z + 3, 0.175, [0.6, 0.38, 0.03], w.glow(32.7, 0.2, z + 1.5, 0)); for (let z = -57; z < 57; z += 1.5) flat(T, 30.3, z, 38.6, z + 0.03, 0.17, [0.05, 0.05, 0.05]); w.add(T.geometry(), w.surface({ p: { vertexColors: true, ...over } }));
}

// ---------- the expressway ----------
// Box girders on piers, following a smooth line through the points given.
function viaduct(w, pts, { wd = 11, gap = 31 } = {}) {
  const C = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal'), N = Math.round(C.getLength() / 6), P = C.getSpacedPoints(N), S = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(N, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z); return [(b.z - a.z) / l, -(b.x - a.x) / l]; }), h = wd / 2, prof = [[-h, 1.05], [-h, -0.5], [-h * 0.45, -1.9], [h * 0.45, -1.9], [h, -0.5], [h, 1.05], [h - 0.3, 1.05], [h - 0.3, 0], [-h + 0.3, 0], [-h + 0.3, 1.05]], M = new Mesher(), c = lin('#8b8c92'), st = lin('#4a4d54');
  for (let i = 1; i <= N; i++) for (let k = 0; k < prof.length - 1; k++) { const at = (j, [a, y]) => [P[j].x + S[j][0] * a, P[j].y + y, P[j].z + S[j][1] * a], A = at(i - 1, prof[k]), g = w.glow(A[0], A[1] - 3, A[2], 0), u = k === 2 ? 0.55 : k === 7 ? 0.3 : 1, up = k === 7 ? [0.05, 0.045, 0.04] : [0.012 + g[0] * 0.5, 0.011 + g[1] * 0.5, 0.013 + g[2] * 0.5]; M.quad(at(i - 1, prof[k]), at(i, prof[k]), at(i, prof[k + 1]), at(i - 1, prof[k + 1]), c.map((v) => v * u), undefined, up); }
  const every = Math.max(1, Math.round(gap / 6)); for (let i = 2; i < N; i += every) { const p = P[i], ry = Math.atan2(S[i][0], S[i][1]) + Q, y = p.y - 1.9, g = w.glow(p.x, 3, p.z, 0).map((v) => v * 0.6 + 0.004); w.solid.box(p.x, -0.1, p.z, 2.3, y - 1.1, 2.1, ry, c, false, g); w.solid.box(p.x, y - 1.2, p.z, wd * 0.62, 1.2, 2.1, ry, c, true, g);
    const s = (i / every) & 1 ? 1 : -1, lx = p.x + S[i][0] * h * s, lz = p.z + S[i][1] * h * s, tx = p.x + S[i][0] * (h - 2) * s, tz = p.z + S[i][1] * (h - 2) * s; w.solid.box(lx, p.y + 0.9, lz, 0.16, 7.6, 0.16, 0, st); w.solid.box((lx + tx) / 2, p.y + 8.4, (lz + tz) / 2, 2.2, 0.1, 0.12, ry, st, true); w.flares.push([tx, p.y + 8.35, tz, lin('#ffd9a0'), 1.7]); }
  w.add(M.geometry(), w.surface({ p: { vertexColors: true, side: THREE.DoubleSide } }), { recv: false }); return C;
}
// Headlamps and tail lamps gliding along the expressways.
function traffic(w, roads, n = 34) {
  const r = rng(3), T = roads.map((C) => { const N = Math.round(C.getLength() / 4); return { P: C.getSpacedPoints(N), N }; }), cars = Array.from({ length: n }, (_, i) => { const d = i & 1 ? 1 : -1; return { k: i % roads.length, d, u: r(), v: (19 + r() * 9) / 4, lane: d * (1.6 + (r() < 0.4 ? 2.4 : 0)) }; }), p = new Float32Array(n * 6), c = new Float32Array(n * 6), s = new Float32Array(n * 2), g = new THREE.BufferGeometry(), A = new THREE.BufferAttribute(p, 3); A.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', A);
  cars.forEach((q, i) => { const front = lin(r() < 0.6 ? '#fff1d6' : '#dfeaff'), back = [1, 0.05, 0.03]; for (let j = 0; j < 2; j++) { c.set(j ? back : front, (i * 2 + j) * 3); s[i * 2 + j] = j ? 0.75 : 1.35; } }); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('size', new THREE.BufferAttribute(s, 1));
  const move = (t) => { cars.forEach((q, i) => { const { P, N } = T[q.k]; for (let j = 0; j < 2; j++) { let f = (((q.u * N + t * q.v * q.d - j * q.d * 1.05) % (N - 1)) + N - 1) % (N - 1); const a = Math.floor(f), b = P[a], e = P[a + 1]; f -= a; const dx = e.x - b.x, dz = e.z - b.z, l = Math.hypot(dx, dz) || 1, o = (i * 2 + j) * 3; p[o] = b.x + dx * f + dz / l * q.lane; p[o + 1] = b.y + (e.y - b.y) * f + 1.25; p[o + 2] = b.z + dz * f - dx / l * q.lane; } }); A.needsUpdate = true; }; move(0); (w.anim ??= []).push(move);
  return () => { const o = new THREE.Points(g, w.flareMat); o.frustumCulled = false; o.renderOrder = 5; w.group.add(o); };
}

// ---------- further out ----------
function city(w, keep) {
  const r = rng(77), B = []; for (let k = 0; k < 520 && B.length < 190; k++) { const a = r() * TAU, d = 74 + Math.pow(r(), 0.8) * 180, x = Math.cos(a) * d * 0.96, z = Math.sin(a) * d * 1.12; if (Math.abs(x) < 62 && Math.abs(z) < 86) continue; const W = 13 + r() * 17, D = 13 + r() * 17; if (B.some((b) => Math.abs(b.x - x) < (b.w + W) / 2 + 1.5 && Math.abs(b.z - z) < (b.d + D) / 2 + 1.5) || keep(x, z, Math.hypot(W, D) / 2)) continue; B.push({ x, y: -0.1, z, r: 0, w: W, d: D, h: 12 + Math.pow(r(), 2.1) * 105 * smooth(60, 190, d) + r() * 18, k: Math.floor(r() * 5) }); }
  towers(w, B, [['#3d4149', 1.6, 3.6, [0.05, 0.95, 0.14, 0.9], 0.34, 0.35, 0], ['#6e6a63', 3.4, 3, [0.16, 0.84, 0.3, 0.86], 0.42, 0.85], ['#5b504c', 2.6, 3.3, [0.2, 0.8, 0.26, 0.84], 0.4, 0.7], ['#4a4c52', 5.5, 3.7, [0.02, 0.98, 0.36, 0.86], 0.32, 0.3], ['#7d766c', 3, 3.1, [0.3, 0.7, 0.2, 0.84], 0.46, 0.9]]);
  for (const b of B) if (b.h > 58) for (const s of [1, -1]) w.flares.push([b.x + s * b.w * 0.4, b.h + 0.8, b.z + s * b.d * 0.4, lin('#ff2a2a'), 2]);
}
// The big wheel across the bay: every lamp on it is one point, coloured by where it is.
function bigWheel(w, x, y, z, R, turn) {
  const p = [], rim = 96; for (let k = 0; k < rim; k++) for (const e of [1, 0.965]) p.push(k / rim * TAU, e, e === 1 ? 1 : 0.55); for (let k = 0; k < 16; k++) for (let j = 1; j < 9; j++) p.push(k / 16 * TAU, j / 9, 0.6); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const m = w.mat(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, H: w.flareH ??= { value: 800 }, at: { value: new THREE.Vector4(x, y, z, R) }, tn: { value: turn } }, vertexShader: 'uniform float t, H, tn; uniform vec4 at; varying vec3 vC; void main(){ float a = position.x + t*.035, r = position.y*at.w; vec3 q = vec3(cos(a)*r*cos(tn), sin(a)*r, cos(a)*r*sin(tn)) + at.xyz; float k = position.x/6.2831853; vC = (.5 + .5*cos(6.2831853*(k*2. - t*.12 + position.y*.6 + vec3(0., .33, .67))))*position.z; vC = mix(vC, vec3(.95, .97, 1.), .18); vec4 mv = viewMatrix*vec4(q, 1.); gl_Position = projectionMatrix*mv; gl_PointSize = clamp(2.6*H*projectionMatrix[1][1]*.5/max(-mv.z, 1.), 2., 24.); }', fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5)*2.; gl_FragColor = vec4(vC*(pow(max(0., 1. - r), 2.)*.6 + smoothstep(.45, .15, r))*1.5, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
  const o = new THREE.Points(g, m); o.renderOrder = 4; w.group.add(o); (w.anim ??= []).push((t) => { m.uniforms.t.value = t % 5000; if (w.flareMat) m.uniforms.H.value = w.flareMat.uniforms.H.value; }); const c = lin('#4b4f58'); for (const s of [1, -1]) w.solid.box(x + Math.cos(turn) * R * 0.3 * s, -0.1, z + Math.sin(turn) * R * 0.3 * s, 2, y, 2, 0, c);
}
// Green expressway sign over the way out.
function exitSign(w) {
  const t = w.tex(canvas(1024, 384, (g) => { g.fillStyle = '#0a6a3c'; g.fillRect(0, 0, 1024, 384); g.strokeStyle = '#f2f5f0'; g.lineWidth = 9; g.strokeRect(16, 16, 992, 352); g.fillStyle = '#f2f5f0'; g.textBaseline = 'middle'; g.font = `400 104px ${JP}`; g.fillText('湾岸線', 70, 116); g.font = `italic 700 74px ${EN}`; g.fillText('BAYSHORE ROUTE', 440, 122); g.font = `400 84px ${JP}`; g.fillText('出口', 70, 268); g.font = `italic 700 84px ${EN}`; g.fillText('EXIT', 268, 274); g.beginPath(); g.moveTo(880, 206); g.lineTo(952, 274); g.lineTo(880, 342); g.lineTo(880, 298); g.lineTo(690, 298); g.lineTo(690, 250); g.lineTo(880, 250); g.fill(); }), false, 6), M = new Mesher(), x0 = -20, x1 = -9, z = EDGE.z + 0.9, y = 5.4, h = 4.1; M.quad([x1, y, z], [x0, y, z], [x0, y + h, z], [x1, y + h, z], [1, 1, 1]); w.add(M.geometry(), w.mat(new THREE.MeshBasicMaterial({ map: t, color: '#b9b9b9', side: THREE.DoubleSide })), { recv: false }); const c = lin('#83888e'); w.solid.box((x0 + x1) / 2, y - 0.1, z + 0.12, x1 - x0 + 0.3, h + 0.2, 0.12, 0, c); for (const x of [x0 + 1.6, x1 - 1.6]) w.solid.box(x, -0.1, z + 0.36, 0.34, y + h, 0.34, 0, c, false, w.glow(x, 3, z, 0));
}

export function parkingArea(w) {
  const r = rng(6); w.flares ??= []; w.extraGlow = []; for (let k = 0; k < 15; k++) w.extraGlow.push({ x: FRONT - 1.4, y: 2.6, z: lerp(SZ[0], SZ[1], (k + 0.5) / 15), c: mix(SHOPS[k][1], '#ffe9c8', 0.72).match(/\w\w/g) ? lin(mix(SHOPS[k][1], '#ffe9c8', 0.72)) : [1, 0.9, 0.7], I: 4.6 });
  ground(w); raised(w, EDGE.x1, -EDGE.z, FRONT + 0.4, EDGE.z, 0.16, 'w'); for (const s of ISLANDS) raised(w, s.x - s.hx, s.z - s.hz, s.x + s.hx, s.z + s.hz, 0.18, s.hz > 5 ? 'ew' : 'nesw'); parapet(w); boards(w); shopRow(w); exitSign(w);
  const A = viaduct(w, [[-190, 10.5, -250], [-84, 11, -120], [-52, 11.5, -52], [-47, 11.5, 0], [-50, 12, 52], [-28, 12.5, 88], [26, 13, 98], [84, 13.5, 84], [118, 14, 30], [140, 14.5, -60], [230, 15, -190]]), B = viaduct(w, [[250, 21, 150], [120, 20, 128], [30, 19, 122], [-60, 18.5, 128], [-130, 18, 96], [-168, 18, 10], [-240, 18, -90]], { gap: 38 }), show = traffic(w, [A, B], w.q.std ? 40 : 24), near = [A, B].flatMap((C) => C.getSpacedPoints(70)); bigWheel(w, -34, 66, 330, 58, 0.25);
  city(w, (x, z, R) => near.some((p) => Math.hypot(p.x - x, p.z - z) < R + 9) || (z > 90 && Math.abs(x + 34 * z / 330) < 34 + R * 0.6 && z < 330));
  // people, and green on the islands
  const P = [], sit = []; for (const [x0, z0, x1, z1, n, a] of WATCH) for (let k = 0; k < n; k++) { const x = lerp(x0, x1, r()), z = lerp(z0, z1, (k + 0.15 + r() * 0.7) / n), y = x > 0 || Math.abs(x) < 9 ? 0.17 : -0.05; P.push([x, y, z, (a ?? (r() < 0.5 ? Q : -Q)) + (r() - 0.5) * 1.1, Math.floor(r() * 12), 0.95 + r() * 0.1]); }
  for (let k = 0; k < 26; k++) { const x = 34 + r() * 5, z = lerp(-34, 52, r()); P.push([x, 0.16, z, r() * TAU, Math.floor(r() * 12), 0.95 + r() * 0.1]); if (k % 2) P.push([x + 0.5 + r() * 0.3, 0.16, z + 0.5, r() * TAU, Math.floor(r() * 12), 0.95 + r() * 0.1]); } for (const z of [-22, -14, 14, 22, 36]) for (const s of [-0.45, 0.42]) if (r() < 0.75) sit.push([35.55, 0.02, z + s, -Q, Math.floor(r() * 12), 1]);
  crowd(w, 'std', P, { cheer: 0.035 }); crowd(w, 'sit', sit); const G = []; for (const s of ISLANDS.slice(1)) for (let k = 0; k < 7; k++) G.push({ x: s.x - s.hx + 0.9 + k * (2 * s.hx - 1.8) / 6, z: s.z + (r() - 0.5) * 0.7, y: 0.15 }); for (let z = -56; z <= 56; z += 1.9) G.push({ x: EDGE.x0 - 1.7 - r() * 0.8, z, y: -0.1 }); grow(w, G, [['luc', 1, 0.34, 0.58]], { cast: false, lit: 1.1 });
  w.after = show;
}
