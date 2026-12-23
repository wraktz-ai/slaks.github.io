// The open world as numbers: roads, junctions, heights, walls and plots. Nothing is drawn here, so it can be tested by itself.
// Places are written as [east, north] in metres. In the world x points west and z north.
import { clamp, lerp, smooth, rng, wrapPi } from './util.js';
import Delaunator from '../vendor/delaunator.min.js';

// hw: half width. lanes: lane centres from the middle, for each direction. v: speed of the traffic in km/h. walk: pavement. reach: verge.
export const ROAD = {
  ave: { hw: 7.4, lanes: [1.9, 5.3], v: 52, walk: 4.2, r: 7, main: 3 }, st: { hw: 4.6, lanes: [2.2], v: 42, walk: 3.2, r: 6, main: 1 },
  exp: { hw: 8.8, lanes: [2.6, 6.2], v: 92, deck: 1, r: 14, main: 5 }, ramp: { hw: 4, lanes: [0], one: 1, v: 55, deck: 1, r: 10, main: 0 },
  coast: { hw: 4.7, lanes: [2.25], v: 62, reach: 14, r: 9, main: 3 }, touge: { hw: 4.3, lanes: [2.1], v: 46, reach: 14, r: 9, main: 2 }, rural: { hw: 4.3, lanes: [2.1], v: 56, reach: 14, r: 9, main: 2 },
  dock: { hw: 5.6, lanes: [2.7], v: 42, reach: 4, r: 9, main: 1 }, strip: { hw: 14, lanes: [], v: 60, reach: 8, r: 9, main: 1 },
};
const CE = [-270, -135, 0, 135, 270], CN = [-200, -70, 60, 200], CITY = 4, HARB = 2.4, DECK = 13.2;
// name: [east, north, height?]
const NODES = {
  XE: [470, 80, DECK], XN: [60, 335, DECK], XW: [-470, -230, DECK], XS: [470, -330, DECK],
  h0: [-300, -330], h1: [0, -330], h2: [300, -330], q1: [0, -440],
  W0: [-640, 60], WN: [-770, 470], F: [20, 480], S: [-150, 1060], ME: [760, 740], C0: [620, 60], C2: [720, -440], AN: [980, 160], AS: [980, -420],
};
CE.forEach((e, i) => CN.forEach((n, j) => { NODES[`c${i}${j}`] = [e, n, CITY]; }));
// [from, to, kind, points between, heights as [share of the way, height]]
const ROADS = [
  ['c23', 'F', 'ave', [[0, 260], [0, 335], [4, 400], [18, 440]]], ['c42', 'C0', 'coast', [[330, 60], [420, 60], [520, 60], [570, 60]]], ['c02', 'W0', 'coast', [[-330, 60], [-420, 60], [-540, 60], [-590, 60]]], ['c20', 'h1', 'ave', [[0, -265]]],
  ['c00', 'h0', 'dock', [[-270, -235], [-286, -270], [-300, -298]]], ['c40', 'h2', 'dock', [[270, -235], [286, -270], [300, -298]]],
  ['h0', 'h1', 'dock', []], ['h1', 'h2', 'dock', []], ['h1', 'q1', 'dock', []], ['h0', 'q1', 'dock', [[-300, -370], [-300, -400], [-298, -422], [-285, -436], [-262, -440], [-200, -440], [-60, -440]]], ['h2', 'q1', 'dock', [[300, -370], [300, -400], [298, -422], [285, -436], [262, -440], [200, -440], [60, -440]]],
  // the loop: up the east side, west across the north, down the west side and over the bay
  ['XE', 'XN', 'exp', [[470, 130], [470, 180], [470, 225], [455.3, 280], [415, 320.3], [360, 335], [250, 335], [170, 335], [110, 335]]],
  ['XN', 'XW', 'exp', [[10, 335], [-90, 335], [-230, 335], [-360, 335], [-415, 320.3], [-455.3, 280], [-470, 225], [-470, 120], [-470, 0], [-470, -110], [-470, -180]]],
  ['XW', 'XS', 'exp', [[-470, -280], [-470, -350], [-470, -430], [-437.8, -550], [-350, -637.8], [-230, -670], [-110, -670], [0, -670], [110, -670], [230, -670], [350, -637.8], [437.8, -550], [470, -430], [470, -380]], [[0, DECK], [0.2, 15], [0.34, 23], [0.5, 27], [0.66, 23], [0.8, 15], [1, DECK]]],
  ['XS', 'XE', 'exp', [[470, -280], [470, -200], [470, -60], [470, 30]]],
  // slip roads: 1 leaves the loop, 2 joins it
  ['XN', 'c13', 'ramp', [[10, 316], [-40, 297], [-92, 277], [-126, 254], [-135, 230]]], ['c01', 'XW', 'ramp', [[-305, -70], [-345, -72], [-398, -92], [-434, -138], [-452, -180]]],
  ['XS', 'c40', 'ramp', [[452, -280], [434, -240], [400, -212], [350, -200], [305, -200]]], ['c41', 'XE', 'ramp', [[305, -70], [345, -68], [398, -50], [434, -8], [452, 32]]],
  // the coast
  ['W0', 'h0', 'coast', [[-690, 58], [-738, 20], [-742, -60], [-716, -140], [-728, -230], [-690, -312], [-600, -350], [-500, -372], [-420, -352], [-345, -330]]], ['W0', 'WN', 'coast', [[-662, 108], [-704, 176], [-764, 238], [-792, 326], [-780, 412]]],
  // the mountain: south climb with hairpins, east and west descents
  ['F', 'S', 'touge', [[24, 512], [48, 556], [106, 590], [196, 604], [262, 622], [288, 660], [256, 696], [180, 700], [80, 694], [-20, 706], [-112, 716], [-168, 742], [-172, 788], [-122, 812], [-30, 806], [70, 816], [160, 838], [218, 868], [222, 914], [172, 938], [80, 926], [-20, 934], [-100, 962], [-142, 1006], [-150, 1034]]],
  ['S', 'ME', 'touge', [[-128, 1082], [-70, 1122], [20, 1150], [120, 1140], [200, 1092], [290, 1062], [390, 1084], [480, 1072], [540, 1012], [528, 940], [494, 880], [518, 820], [590, 798], [668, 800], [724, 776]]],
  ['S', 'WN', 'touge', [[-174, 1082], [-230, 1118], [-320, 1118], [-396, 1072], [-468, 1012], [-478, 940], [-424, 890], [-430, 830], [-500, 796], [-590, 782], [-634, 730], [-624, 660], [-668, 600], [-738, 572], [-770, 520]]],
  ['F', 'WN', 'rural', [[-14, 480], [-70, 478], [-170, 500], [-290, 520], [-400, 500], [-500, 470], [-600, 462], [-690, 470], [-735, 470]]], ['F', 'ME', 'rural', [[54, 480], [110, 482], [210, 500], [320, 520], [430, 560], [520, 632], [620, 684], [700, 716]]],
  // the country and the old airfield
  ['C0', 'ME', 'rural', [[620, 94], [634, 150], [690, 226], [760, 300], [772, 390], [728, 470], [730, 560], [772, 640], [764, 706]]], ['C0', 'C2', 'rural', [[620, 26], [630, -40], [690, -110], [712, -200], [668, -290], [676, -370], [712, -412]]],
  ['C2', 'h2', 'rural', [[686, -440], [610, -446], [530, -410], [450, -366], [380, -334], [338, -330]]], ['C0', 'AN', 'rural', [[654, 60], [720, 64], [800, 110], [880, 156], [944, 160]]], ['C2', 'AS', 'rural', [[754, -440], [820, -452], [890, -438], [944, -420]]], ['AN', 'AS', 'strip', [[980, 60], [980, -60], [980, -200], [980, -320]]],
];
for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) ROADS.push([`c${i}${j}`, `c${i + 1}${j}`, j === 2 ? 'ave' : 'st', []]);
for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) ROADS.push([`c${i}${j}`, `c${i}${j + 1}`, i === 2 ? 'ave' : 'st', []]);

// The shore, land on the left when walking along it.
const COAST = [[-1150, 1450], [-900, 1150], [-880, 800], [-858, 600], [-862, 400], [-868, 260], [-826, 130], [-806, 0], [-812, -140], [-794, -290], [-724, -400], [-600, -452], [-480, -480], [-440, -478], [440, -478], [480, -484], [620, -560], [800, -600], [1000, -620], [1250, -640]];
export const QUAY = { e: 440, n: -478 };
export const EDGE = { e0: -1130, e1: 1230, n0: -860, n1: 1430 };
// Traffic lights: 2 go, 1 amber, 0 stop. ax: 0 for roads running north and south, 1 for east and west.
export const ROUND = 30; export const signal = (N, ax, t) => { const u = ((t / ROUND + N.phase) % 1 + 1) % 1 * ROUND, v = ax ? (u + ROUND / 2) % ROUND : u; return v < 11 ? 2 : v < 13.2 ? 1 : 0; };
export const ZONES = [['Downtown', 0, 0, 330, 260], ['Pier 7', 0, -385, 440, 95], ['Bay Bridge', 0, -650, 480, 90, 1], ['Old Airfield', 1000, -130, 130, 380], ['Hayase Country', 740, 200, 260, 620], ['Coast Road', -740, 60, 180, 520], ['Mt. Kaminari', 0, 880, 900, 340], ['Kaminari Heights', 0, 430, 800, 130]];

// smooth value noise, 0..1
const NT = (() => { const r = rng(4711), g = new Float32Array(4096); for (let i = 0; i < 4096; i++) g[i] = r(); return g; })();
export const wave = (x, y) => { const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), g = (i, j) => NT[(((X + i) & 63) << 6) | ((Y + j) & 63)]; return lerp(lerp(g(0, 0), g(1, 0), a), lerp(g(0, 1), g(1, 1), a), b); };
const bump = (e, n, a, b) => Math.exp(-(e * e / (a * a) + n * n / (b * b)));
// distance from the shore, positive on land
export function shore(e, n) {
  let best = 1e12, sg = 1; for (let i = 0; i < COAST.length - 1; i++) { const [a, b] = COAST[i], [c, d] = COAST[i + 1], ux = c - a, uy = d - b, t = clamp(((e - a) * ux + (n - b) * uy) / (ux * ux + uy * uy), 0, 1), dx = e - a - ux * t, dy = n - b - uy * t, q = dx * dx + dy * dy; if (q < best) { best = q; sg = ux * (n - b) - uy * (e - a) >= 0 ? 1 : -1; } }
  return Math.sqrt(best) * sg;
}
// The land before any road was built.
export function land(e, n) {
  const town = smooth(520, 340, Math.abs(e)) * smooth(410, 270, n) * smooth(-330, -245, n), harb = smooth(520, 455, Math.abs(e)) * smooth(-245, -300, n), w = wave(e * 0.0062 + 9, n * 0.0062 + 3), w2 = wave(e * 0.013 + 31, n * 0.013 + 17);
  let h = 5 + smooth(420, 700, e) * (3 + 8 * w) + smooth(-460, -640, e) * (6 + 5 * w) + smooth(300, 460, n) * (4 + 4 * w) + (w2 - 0.5) * 3.2;
  h += 128 * bump(e + 110, n - 1100, 440, 330) + 86 * bump(e - 430, n - 1180, 330, 270) + 66 * bump(e + 580, n - 1020, 270, 250) + 120 * bump(e, n - 1560, 1100, 230) + 58 * bump(e - 1290, n - 520, 210, 520) + 26 * bump(e - 960, n - 900, 220, 240);
  h += (wave(e * 0.018 + 5, n * 0.018 + 40) - 0.5) * 9 * smooth(560, 760, n); const air = smooth(1130, 1050, Math.abs(e - 980) + 1000) * smooth(300, 190, n) * smooth(-560, -470, n); h = lerp(h, 9, air);
  h = lerp(h, CITY, town); h = lerp(h, HARB, harb); const sd = shore(e, n), quay = smooth(470, 445, Math.abs(e)) * smooth(-300, -400, n);
  return lerp(lerp(-9, h, smooth(-34, 20, sd)), sd > -1 ? HARB : -9, quay);
}

// Even points along a smooth line through P (centripetal Catmull-Rom), about `gap` apart.
function thread(P, gap) {
  const E = [[2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1]], ...P, [2 * P.at(-1)[0] - P.at(-2)[0], 2 * P.at(-1)[1] - P.at(-2)[1]]], out = [[...P[0]]];
  for (let k = 1; k < E.length - 2; k++) {
    const [a, b, c, d] = [E[k - 1], E[k], E[k + 1], E[k + 2]], D = (p, q) => Math.max(1e-4, Math.sqrt(Math.hypot(q[0] - p[0], q[1] - p[1]))), t1 = D(a, b), t2 = t1 + D(b, c), t3 = t2 + D(c, d), m = Math.max(4, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1])));
    for (let j = 1; j <= m; j++) { const t = lerp(t1, t2, j / m), q = [0, 0]; for (let x = 0; x < 2; x++) { const A1 = lerp(a[x], b[x], t / t1), A2 = lerp(b[x], c[x], (t - t1) / (t2 - t1)), A3 = lerp(c[x], d[x], (t - t2) / (t3 - t2)), B1 = lerp(A1, A2, t / t2), B2 = lerp(A2, A3, (t - t1) / (t3 - t1)); q[x] = lerp(B1, B2, (t - t1) / (t2 - t1)); } out.push(q); }
  }
  let Q = even(out, 1); if (P.length > 2) for (let p = 0; p < 90; p++) { const o = Q.map((v) => [...v]); for (let i = 1; i < Q.length - 1; i++) for (const x of [0, 1]) Q[i][x] = (o[i - 1][x] + 2 * o[i][x] + o[i + 1][x]) / 4; }
  return even(Q, gap);
}
// The same line with points spread evenly.
function even(P, gap, s0 = 0, s1 = 0) {
  const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const L = cum.at(-1) - s0 - s1, n = Math.max(2, Math.round(L / gap)), out = []; let j = 0;
  for (let i = 0; i <= n; i++) { const s = s0 + L * i / n; while (j < P.length - 2 && cum[j + 1] < s) j++; const f = clamp((s - cum[j]) / (cum[j + 1] - cum[j] || 1), 0, 1); out.push(P[j].map((v, x) => lerp(v, P[j + 1][x], f))); } out.len = L; return out;
}

const CELL = 24, key = (i, j) => (i + 512) * 4096 + (j + 512);
class Hash { constructor(c = CELL) { this.c = c; this.m = new Map(); } put(x, z, v) { const k = key(Math.floor(x / this.c), Math.floor(z / this.c)), a = this.m.get(k); if (a) a.push(v); else this.m.set(k, [v]); } at(x, z) { return this.m.get(key(Math.floor(x / this.c), Math.floor(z / this.c))); } each(x, z, r, f) { const a = Math.floor((x - r) / this.c), b = Math.floor((x + r) / this.c), c = Math.floor((z - r) / this.c), d = Math.floor((z + r) / this.c); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const l = this.m.get(key(i, j)); if (l) for (const v of l) f(v); } } box(x0, z0, x1, z1, v) { for (let i = Math.floor(x0 / this.c); i <= Math.floor(x1 / this.c); i++) for (let j = Math.floor(z0 / this.c); j <= Math.floor(z1 / this.c); j++) { const k = key(i, j), a = this.m.get(k); if (a) a.push(v); else this.m.set(k, [v]); } } }
export const inPoly = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [a, b] = P[i], [d, e] = P[j]; if ((b > z) !== (e > z) && x < (d - a) * (z - b) / (e - b) + a) c = !c; } return c; };
// Makes given edges part of a triangulation by flipping the ones that cross them. Gives how many could not be made, because two of them cross each other.
function force(D, xy, keep) {
  const { triangles: T, halfedges: E } = D, n = xy.length / 2, M = new Map(), V = new Int32Array(n).fill(-1), key = (a, b) => a * n + b, next = (e) => (e % 3 === 2 ? e - 2 : e + 1), prev = (e) => (e % 3 ? e - 1 : e + 2), note = (e) => { M.set(key(T[e], T[next(e)]), e); V[T[e]] = e; }, link = (a, b) => { E[a] = b; if (b >= 0) E[b] = a; };
  const side = (a, b, c) => (xy[b * 2] - xy[a * 2]) * (xy[c * 2 + 1] - xy[a * 2 + 1]) - (xy[b * 2 + 1] - xy[a * 2 + 1]) * (xy[c * 2] - xy[a * 2]), cross = (a, b, u, v) => u !== a && u !== b && v !== a && v !== b && side(a, b, u) * side(a, b, v) < 0 && side(u, v, a) * side(u, v, b) < 0, has = (a, b) => M.has(key(a, b)) || M.has(key(b, a)); for (let e = 0; e < T.length; e++) note(e);
  // the edge across from point a that the line to b goes through
  const first = (a, b) => { const s = V[a]; let e = s, back = false; for (;;) { if (cross(a, b, T[next(e)], T[prev(e)])) return next(e); if (!back) { const h = E[prev(e)]; if (h >= 0) { e = h; if (e === s) return -1; continue; } back = true; e = s; } const h = E[e]; if (h < 0) return -1; e = next(h); } };
  const fix = new Set(keep.flatMap(([a, b]) => [key(a, b), key(b, a)])); let bad = 0; for (const [a, b] of keep) {
    if (has(a, b)) continue; let e = first(a, b); if (e < 0) { bad++; continue; } const Q = []; let stop = false; for (let c = 0; c < 400; c++) { const u = T[e], v = T[next(e)]; if (fix.has(key(u, v))) stop = true; Q.push([u, v]); const h = E[e]; if (h < 0) { stop = true; break; } const r = T[prev(h)]; if (r === b) break; if (cross(a, b, T[next(h)], r)) e = next(h); else if (cross(a, b, r, T[h])) e = prev(h); else { stop = true; break; } }
    if (stop) { bad++; continue; } for (let c = Q.length * 60; Q.length && c > 0; c--) {
      const [u, v] = Q.shift(), h = M.get(key(u, v)), t = E[h], h0 = h - h % 3, t0 = t - t % 3, ar = prev(h), bl = prev(t), p = T[ar], q = T[bl]; if (!cross(p, q, u, v)) { Q.push([u, v]); continue; }
      M.delete(key(u, v)); M.delete(key(v, u)); T[h] = q; T[t] = p; const x = E[bl], y = E[ar]; link(h, x); link(t, y); link(ar, bl); for (let k = 0; k < 3; k++) { note(h0 + k); note(t0 + k); } if (cross(a, b, p, q)) Q.push([p, q]);
    } if (!has(a, b)) bad++;
  } return bad;
}


export class CityMap {
  constructor() { this.roads(); this.corners(); this.lines(); this.index(); this.slopes(); this.verges(); this.ground(); this.rails(); this.plots(); this.wood(); }
  // ---------- network ----------
  roads() {
    this.nodes = Object.entries(NODES).map(([id, [e, n, h]], k) => ({ k, id, x: -e, z: n, y: h ?? land(e, n), arms: [], city: id[0] === 'c' })); this.node = Object.fromEntries(this.nodes.map((n) => [n.id, n]));
    this.edges = ROADS.map(([a, b, kind, via, hs], k) => { const R = ROAD[kind], A = this.node[a], B = this.node[b], P = thread([[A.x, A.z], ...via.map(([e, n]) => [-e, n]), [B.x, B.z]], 1); return { k, kind, R, hw: R.hw, deck: !!R.deck, a: A, b: B, P, hs }; });
    for (const e of this.edges) { const P = e.P, n = P.length - 1, dir = (i, j) => { const x = P[j][0] - P[i][0], z = P[j][1] - P[i][1], l = Math.hypot(x, z); return [x / l, z / l]; }; e.a.arms.push({ e, end: 0, d: dir(0, 12) }); e.b.arms.push({ e, end: 1, d: dir(n, n - 12) }); }
  }
  // Works out how far each junction reaches and the rounded kerbs between neighbouring arms.
  corners() {
    for (const N of this.nodes) {
      const A = N.arms; for (const a of A) a.g = Math.atan2(a.d[0], a.d[1]); A.sort((p, q) => p.g - q.g); N.gaps = []; for (const a of A) { a.cut = 2; a.ax = Math.abs(a.d[0]) > Math.abs(a.d[1]) ? 1 : 0; }
      A.forEach((a, i) => { const b = A[(i + 1) % A.length]; let f = b.g - a.g; if (f <= 1e-6) f += Math.PI * 2; const g = { a, b, f, ta: 2, tb: 2, r: 0 }, wa = a.e.hw, wb = b.e.hw; if (f < 2.88) { const r = Math.min(a.e.R.r, b.e.R.r) * (f < 0.9 ? 0.35 : 1), o = r / Math.tan(f / 2); g.r = r; g.t = (wa * Math.cos(f) + wb) / Math.sin(f); g.ta = g.t + o; g.tb = (wb * Math.cos(f) + wa) / Math.sin(f) + o; } a.cut = Math.max(a.cut, g.ta + 0.4); b.cut = Math.max(b.cut, g.tb + 0.4); N.gaps.push(g); });
    }
  }
  // Final centre lines between the junctions, with their heights.
  lines() {
    const spot = (e, end) => (end ? e.b : e.a).arms.find((a) => a.e === e && a.end === end);
    for (const e of this.edges) {
      e.ca = spot(e, 0).cut; e.cb = spot(e, 1).cut; const gap = e.a.city && e.b.city && !e.deck ? 5 : 4, Q = even(e.P, gap, e.ca, e.cb), n = e.n = Q.length; e.len = Q.len; e.step = Q.len / (n - 1); const mk = () => new Float32Array(n); Object.assign(e, { X: mk(), Z: mk(), Y: mk(), TX: mk(), TZ: mk(), K: mk(), SL: mk() });
      for (let i = 0; i < n; i++) { e.X[i] = Q[i][0]; e.Z[i] = Q[i][1]; } const end = (i, j, q) => { const x = e.X[j] - e.X[i], z = e.Z[j] - e.Z[i], l = Math.hypot(x, z); e.TX[q] = x / l; e.TZ[q] = z / l; };
      for (let i = 0; i < n; i++) end(Math.max(0, i - 1), Math.min(n - 1, i + 1), i); const da = spot(e, 0).d, db = spot(e, 1).d; e.TX[0] = da[0]; e.TZ[0] = da[1]; e.TX[n - 1] = -db[0]; e.TZ[n - 1] = -db[1];
      for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); e.K[i] = Math.asin(clamp(e.TZ[a] * e.TX[b] - e.TX[a] * e.TZ[b], -1, 1)) / ((b - a) * e.step); }
    }
    for (const e of this.edges) {
      const n = e.n, ya = e.a.y, yb = e.b.y, flat = Math.ceil(5 / e.step), H = e.Y, deck = e.deck; let hs = e.hs ?? [[0, ya], [1, yb]]; for (let i = 0; i < n; i++) { const u = i / (n - 1); if (deck) { let k = 0; while (k < hs.length - 2 && u > hs[k + 1][0]) k++; H[i] = lerp(hs[k][1], hs[k + 1][1], smooth(hs[k][0], hs[k + 1][0], u)); } else H[i] = Math.max(land(-e.X[i], e.Z[i]), 1.6); }
      const pin = () => { for (let i = 0; i < flat; i++) { H[i] = ya; H[n - 1 - i] = yb; } }, soft = (m) => { for (let p = 0; p < m; p++) { let o = H[0]; for (let i = 1; i < n - 1; i++) { const v = H[i]; H[i] = (o + 2 * v + H[i + 1]) / 4; o = v; } pin(); } }, g = (deck ? 0.075 : 0.115) * e.step; pin(); soft(deck ? 40 : 60);
      for (let p = 0; p < 60; p++) { for (let i = 1; i < n; i++) H[i] = clamp(H[i], H[i - 1] - g, H[i - 1] + g); pin(); for (let i = n - 2; i >= 0; i--) H[i] = clamp(H[i], H[i + 1] - g, H[i + 1] + g); pin(); } soft(26);
      for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); e.SL[i] = (H[b] - H[a]) / ((b - a) * e.step); }
    }
    // outlines of the junctions: from the left kerb of one arm round to the right kerb of the next
    for (const N of this.nodes) {
      const rim = (a, s) => { const e = a.e, i = a.end ? e.n - 1 : 0, o = a.end ? -s : s; return [e.X[i] + e.TZ[i] * e.hw * o, e.Z[i] - e.TX[i] * e.hw * o]; }; N.out = []; N.rad = 0;
      for (const g of [...N.gaps].sort((p, q) => q.r - p.r)) {
        const { a, b, r } = g, A0 = rim(a, 1), B0 = rim(b, -1), pts = [A0]; if (r) {
          const la = [a.d[1], -a.d[0]], w = a.e.hw, C = [N.x + la[0] * w + a.d[0] * g.t, N.z + la[1] * w + a.d[1] * g.t], m = [a.d[0] + b.d[0], a.d[1] + b.d[1]], l = Math.hypot(...m), c = [C[0] + m[0] / l * r / Math.sin(g.f / 2), C[1] + m[1] / l * r / Math.sin(g.f / 2)], s0 = Math.atan2(la[0], la[1]) + Math.PI, sw = g.f - Math.PI, k = Math.max(3, Math.round(-r * sw / 1.7)); g.c = c;
          for (let i = 0; i <= k; i++) { const t = s0 + sw * i / k; pts.push([c[0] + Math.sin(t) * r, c[1] + Math.cos(t) * r]); }
        } else if (g.f > 3.5 && N.arms.length === 2) { const c = N.gaps.find((o) => o.r).c, t0 = Math.atan2(A0[0] - c[0], A0[1] - c[1]), sw = wrapPi(Math.atan2(B0[0] - c[0], B0[1] - c[1]) - t0), R = Math.hypot(A0[0] - c[0], A0[1] - c[1]), k = Math.max(4, Math.round(R * Math.abs(sw) / 2.4)); for (let i = 1; i < k; i++) pts.push([c[0] + Math.sin(t0 + sw * i / k) * R, c[1] + Math.cos(t0 + sw * i / k) * R]);
        } else { const k = Math.max(1, Math.round(Math.hypot(B0[0] - A0[0], B0[1] - A0[1]) / 4)); for (let i = 1; i < k; i++) pts.push([lerp(A0[0], B0[0], i / k), lerp(A0[1], B0[1], i / k)]); }
        pts.push(B0); g.pts = pts;
      }
      for (const g of N.gaps) N.out.push(...g.pts);
      for (const [x, z] of N.out) N.rad = Math.max(N.rad, Math.hypot(x - N.x, z - N.z)); N.deck = N.arms.some((a) => a.e.kind === 'exp');
      // lights where streets cross in the city
      N.lights = N.city && N.arms.length >= 3 ? 1 : 0; N.phase = ((N.x + N.z) * 0.021 % 1 + 1) % 1;
    }
  }
  index() {
    this.hE = new Hash(); this.hN = new Hash(); for (const e of this.edges) for (let i = 0; i < e.n; i++) this.hE.put(e.X[i], e.Z[i], [e, i]); for (const n of this.nodes) this.hN.box(n.x - n.rad - 9, n.z - n.rad - 9, n.x + n.rad + 9, n.z + n.rad + 9, n);
  }
  slopes() { this.total = this.edges.reduce((a, e) => a + e.len, 0); }
  // The junction under a point, or null.
  cross(x, z, y = null) { const L = this.hN.at(x, z); if (L) for (const n of L) if ((y === null ? !n.deck : Math.abs(n.y - y) < 3.4) && (x - n.x) ** 2 + (z - n.z) ** 2 < n.rad * n.rad && inPoly(n.out, x, z)) return n; return null; }
  // Nearest point on a road. y picks the level when roads pass over each other; r is how far to look.
  near(x, z, y = null, r = 30, out = {}, skip = null) {
    let bd = 1e12, be = null, bi = 0; this.hE.each(x, z, r, (v) => { const e = v[0], i = v[1]; if (skip?.(e)) return; if (y === null ? e.deck : Math.abs(e.Y[i] - y) > 3.6) return; const dx = e.X[i] - x, dz = e.Z[i] - z, d = dx * dx + dz * dz - e.hw * e.hw * 0.5; if (d < bd) { bd = d; be = e; bi = i; } });
    if (!be) return null; return this.on(be, bi, x, z, out);
  }
  // Fills q with the place on edge e closest to a point, starting from sample i.
  on(e, i, x, z, q = {}) {
    let fi = i; for (let p = 0; p < 3; p++) { this.fill(q, e, fi); q.lat = (x - q.x) * q.tz - (z - q.z) * q.tx; q.al = (x - q.x) * q.tx + (z - q.z) * q.tz; const f = clamp(fi + q.al / e.step / Math.max(0.25, 1 - q.k * q.lat), 0, e.n - 1); if (Math.abs(f - fi) < 0.004) break; fi = f; } q.d = Math.hypot(x - q.x, z - q.z); return q;
  }
  fill(q, e, fi) {
    const i = Math.min(e.n - 2, Math.floor(fi)), u = fi - i, j = i + 1, L = (A) => A[i] + (A[j] - A[i]) * u; q.e = e; q.fi = fi; q.i = Math.round(fi); q.s = fi * e.step; let tx = L(e.TX), tz = L(e.TZ); const l = Math.hypot(tx, tz) || 1; q.tx = tx / l; q.tz = tz / l;
    q.x = L(e.X); q.z = L(e.Z); q.y = L(e.Y); q.k = L(e.K); q.slope = L(e.SL); q.hw = e.hw; q.wl = e.hw + (e.deck ? 0.3 : 3); q.wr = q.wl; return q;
  }
  // ---------- the ground ----------
  // Height of the shaped ground: road level beside a road, easing out into the land.
  shape(x, z) {
    if (this.hard(x, z)) return z > -240 ? CITY + 0.13 : HARB - 0.03; // blocks and quays are flat
    let sw = 0, sh = 0, dm = 1e9; const by = new Map(); this.hE.each(x, z, 42, ([e, i]) => { if (e.deck) return; const dx = x - e.X[i], dz = z - e.Z[i], al = dx * e.TX[i] + dz * e.TZ[i], la = Math.abs(dx * e.TZ[i] - dz * e.TX[i]), w = e.step * (0.55 + 0.6 * Math.abs(e.K[i]) * la); if (Math.abs(al) > w && i && i < e.n - 1) return; const o = Math.max(0, Math.abs(al) - w), d = Math.hypot(Math.max(0, la - e.hw), o), k = e.k * 256 + (i >> 4), p = by.get(k); if (!p || d < p[0]) by.set(k, [d, e.Y[i] + e.SL[i] * clamp(al, -e.step, e.step)]); });
    this.hN.each(x, z, 34, (n) => { if (n.deck) return; let d = 1e9; if (inPoly(n.out, x, z)) d = 0; else for (const [a, b] of n.out) d = Math.min(d, Math.hypot(a - x, b - z)); by.set(-1 - n.k, [d, n.y]); });
    const B = land(-x, z); for (const [d, h] of by.values()) { const w = 1 / (d * d + 0.02) ** 1.5; sw += w; sh += w * h; dm = Math.min(dm, d); } if (dm > 60) return B; const R = sh / sw, reach = 11 + clamp(Math.abs(R - B) * 1.5, 0, 30); return lerp(R - 0.05 - 0.16 * smooth(0.6, 2.6, dm), B, smooth(1.4, reach, dm));
  }
  // Strips beside the roads: pavement in town, grass or gravel outside. Each side keeps its own reach and, for five points across, how far out they are (O) and how high (H).
  // Where a strip meets the rounded corner of a junction both use the same five points, so no gap can open between them.
  verges() {
    const J = this.J = [0, 0.07, 0.24, 0.52, 1], m = 5, KERB = [0, 0.122, 0.13, 0.13, 0.13], top = (g) => (g.r ? g.r - 0.8 : 9), row = (walk, w) => (walk ? [0, 0.02, 0.2, w / 2, w] : J.map((t) => t * w));
    for (const e of this.edges) e.lim = [[9, 9], [9, 9]]; for (const N of this.nodes) for (const g of N.gaps) { g.a.e.lim[g.a.end][g.a.end] = top(g); g.b.e.lim[1 - g.b.end][g.b.end] = top(g); }
    for (const e of this.edges) {
      if (e.deck) continue; const R = e.R, n = e.n; e.side = [1, -1].map((s, side) => {
        const reach = new Float32Array(n), O = new Float32Array(n * m), H = new Float32Array(n * m), [l0, l1] = e.lim[side]; for (let i = 0; i < n; i++) {
          const a = i * e.step, b = (n - 1 - i) * e.step, k = e.K[i] * s; let r = Math.min(R.walk ?? Math.min(R.reach, 3.4 + Math.min(a, b) * 0.55), l0 + a * 0.55, l1 + b * 0.55, k > 1e-3 ? Math.max(1, 0.8 / k - e.hw) : 99);
          if (!R.walk) for (let d = 2; d < r + 2; d += 1.5) { const o = e.hw + d * 2, x = e.X[i] + e.TZ[i] * o * s, z = e.Z[i] - e.TX[i] * o * s; if (this.close(x, z, e, i, d)) { r = Math.min(r, Math.max(1.6, d - 1.2)); break; } } reach[i] = r;
        }
        for (let p = 0; p < 3; p++) for (let i = 1; i < n; i++) { reach[i] = Math.min(reach[i], reach[i - 1] + e.step * 0.7); const k = n - 1 - i; reach[k] = Math.min(reach[k], reach[k + 1] + e.step * 0.7); }
        for (let i = 0; i < n; i++) row(R.walk, reach[i]).forEach((q, j) => { O[i * m + j] = q; const o = (e.hw + O[i * m + j]) * s; H[i * m + j] = R.walk ? e.Y[i] + KERB[j] : j ? this.shape(e.X[i] + e.TZ[i] * o, e.Z[i] - e.TX[i] * o) : e.Y[i]; }); return { s, reach, O, H };
      });
    }
    // rounded pavements and verges at the junctions: g.L[j][i] = [x, height, z, metres from the road], point j across, i along
    const cross = (a, side, w) => { const e = a.e, i = a.end ? e.n - 1 : 0, s = side ? -1 : 1, S = e.side?.[side]; return (S ? Array.from(S.O.subarray(i * m, i * m + m)) : [0, 0.2, w * 0.35, w * 0.65, w]).map((q, j) => { const o = (e.hw + q) * s, x = e.X[i] + e.TZ[i] * o, z = e.Z[i] - e.TX[i] * o; return [x, S ? S.H[i * m + j] : j ? this.shape(x, z) : e.Y[i], z, q]; }); };
    for (const N of this.nodes) {
      if (N.deck) continue; for (const g of N.gaps) {
        const P = g.pts, n = P.length, cap = top(g), A = cross(g.a, g.a.end, Math.min(3.4, cap)), B = cross(g.b, 1 - g.b.end, Math.min(3.4, cap)), la = g.a.d, lb = g.b.d; g.walk = !!(g.a.e.R.walk && g.b.e.R.walk);
        g.nx = P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z) || 1; return [z / l, -x / l]; }); g.nx[0] = [la[1], -la[0]]; g.nx[n - 1] = [-lb[1], lb[0]]; if (inPoly(N.out, P[n >> 1][0] + g.nx[n >> 1][0], P[n >> 1][1] + g.nx[n >> 1][1])) for (let i = 1; i < n - 1; i++) g.nx[i] = [-g.nx[i][0], -g.nx[i][1]];
        g.w = []; g.L = J.map(() => []); for (let i = 0; i < n; i++) {
          const E = i ? (i < n - 1 ? null : B) : A; if (E) { P[i][0] = E[0][0]; P[i][1] = E[0][2]; E.forEach((p, j) => g.L[j].push(p)); g.w.push(E[4][3]); continue; }
          const u = i / (n - 1), w = lerp(A[4][3], B[4][3], u), k = Math.min(1, cap / w); g.w.push(w * k); for (let j = 0; j < m; j++) { const o = g.walk && j < 3 ? row(1, 1)[j] : lerp(A[j][3], B[j][3], u) * k, x = P[i][0] + g.nx[i][0] * o, z = P[i][1] + g.nx[i][1] * o; g.L[j].push([x, g.walk ? N.y + KERB[j] : j ? this.shape(x, z) : N.y, z, o]); }
        }
      }
    }
  }
  // Is another stretch of road nearer than d to this spot?
  close(x, z, e, i, d) { let r = false; this.hE.each(x, z, d + 9, ([f, j]) => { if (r || f.deck || (f === e && Math.abs(i - j) * e.step < d * 2.4 + 16)) return; if ((f.X[j] - x) ** 2 + (f.Z[j] - z) ** 2 < (d + f.hw) ** 2) r = true; }); return r; }
  // Triangles over all land that is not road or verge. The outlines of roads, corners and slip roads are kept exactly as they are, so everything fits together without gaps.
  ground() {
    const P = [], ids = new Map(), keep = [], hole = new Hash(16), feet = [], m = 5, add = (x, z, h) => { const k = `${Math.fround(x)},${Math.fround(z)}`; let i = ids.get(k); if (i === undefined) { ids.set(k, (i = P.length / 3)); P.push(x, z, h); } return i; };
    const chain = (L) => { let o = -1; for (const [x, h, z] of L) { const i = add(x, z, h); if (o >= 0 && i !== o) keep.push([o, i]); o = i; } }, cut = (q) => { const X = q.map((p) => p[0]), Z = q.map((p) => p[1]); hole.box(Math.min(...X), Math.min(...Z), Math.max(...X), Math.max(...Z), q); }, gone = (x, z) => (hole.at(x, z) ?? []).some((q) => inPoly(q, x, z));
    const band = (A, B, n) => { chain(A); chain(B); const f = ([x, , z]) => [x, z]; for (let i = 0; i < n; i++) cut([f(A[i]), f(A[i + 1]), f(B[i + 1]), f(B[i])]); };
    for (const e of this.edges) {
      if (!e.deck) { band(...e.side.map(({ s, O, H }) => Array.from({ length: e.n }, (_, i) => { const o = (e.hw + O[i * m + 4]) * s; return [e.X[i] + e.TZ[i] * o, H[i * m + 4], e.Z[i] - e.TX[i] * o]; })), e.n - 1); continue; }
      // a slip road starts at street level: no land over it until it is high enough to pass above
      for (const end of [0, 1]) { if ((end ? e.b : e.a).deck) continue; const at = (k, o) => { const i = end ? e.n - 1 - k : k, x = e.X[i] + e.TZ[i] * o, z = e.Z[i] - e.TX[i] * o; return [x, this.shape(x, z), z]; }; let k = 1; while (k < e.n - 2 && e.Y[end ? e.n - 1 - k : k] - Math.max(...[-1, 0, 1].map((u) => at(k, u * e.hw)[1])) < 0.25) k++; const side = (s) => Array.from({ length: k + 1 }, (_, i) => at(i, (e.hw + 0.2) * s)), A = side(1), B = side(-1); band(A, B, k); chain([A[k], B[k]]); for (let i = 0; i <= k; i++) feet.push(at(i, 0)); }
    }
    for (const N of this.nodes) if (!N.deck) { cut(N.out); for (const g of N.gaps) { const n = g.pts.length; g.h = g.L[4].map((p) => p[1]); chain(g.L[4]); if (g.a.e.deck) chain(g.L.slice(1).map((r) => r[0])); if (g.b.e.deck) chain(g.L.slice(1).map((r) => r[n - 1])); for (let i = 0; i < n - 1; i++) cut([g.pts[i], g.pts[i + 1], [g.L[4][i + 1][0], g.L[4][i + 1][2]], [g.L[4][i][0], g.L[4][i][2]]]); } }
    const r = rng(99), G = 17; for (let e = EDGE.e0; e <= EDGE.e1 + 1; e += G) for (let n = EDGE.n0; n <= EDGE.n1 + 1; n += G) {
      const edge = e < EDGE.e0 + 1 || n < EDGE.n0 + 1 || e > EDGE.e1 - G || n > EDGE.n1 - G, I = Math.round((e - EDGE.e0) / G), J = Math.round((n - EDGE.n0) / G), jx = edge ? 0 : (r() - 0.5) * 7, jz = edge ? 0 : (r() - 0.5) * 7, x = -e + jx, z = n + jz, sd = shore(-x, z), q = this.near(x, z, null, 40, this._g ??= {}); if (!edge && (sd < -60 || (!q && Math.abs(sd) > 60)) && (I % 2 || J % 2)) continue;
      if ((q && q.d < q.hw + 26 && this.inside(x, z, 6)) || feet.some((p) => Math.hypot(p[0] - x, p[2] - z) < 8)) continue; add(x, z, this.shape(x, z)); }
    // the quay is a sharp edge
    for (let e = -QUAY.e; e <= QUAY.e; e += 11) { add(-e, QUAY.n + 0.6, HARB); add(-e, QUAY.n - 0.6, -9); }
    const n = P.length / 3, xy = new Float64Array(n * 2); for (let i = 0; i < n; i++) { xy[i * 2] = P[i * 3]; xy[i * 2 + 1] = P[i * 3 + 1]; } const D = new Delaunator(xy), T = D.triangles, tri = []; this.torn = force(D, xy, keep); for (let k = 0; k < T.length; k += 3) { const a = T[k], b = T[k + 1], c = T[k + 2]; if (!gone((P[a * 3] + P[b * 3] + P[c * 3]) / 3, (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3)) tri.push(a, b, c); }
    this.pt = Float32Array.from(P); this.tri = Uint32Array.from(tri); this.stone = Uint8Array.from({ length: tri.length / 3 }, (_, k) => { const [a, b, c] = [0, 1, 2].map((j) => tri[k * 3 + j] * 3); return this.hard((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3) ? 1 : 0; }); this.hT = new Hash(20); for (let k = 0; k < tri.length; k += 3) { const X = [0, 1, 2].map((j) => P[tri[k + j] * 3]), Z = [0, 1, 2].map((j) => P[tri[k + j] * 3 + 1]); this.hT.box(Math.min(...X), Math.min(...Z), Math.max(...X), Math.max(...Z), k); }
  }
  // Inside a road, junction or its verge, with m metres to spare.
  inside(x, z, m = 0) {
    const n = this.hN.at(x, z); if (n) for (const N of n) { if (N.deck) continue; if (inPoly(N.out, x, z)) return true; for (const g of N.gaps) for (let i = 0; i < g.pts.length - 1; i++) { const a = g.pts[i], b = g.pts[i + 1], na = g.nx[i], nb = g.nx[i + 1], w0 = g.w[i] + m, w1 = g.w[i + 1] + m; if (w0 > 0 && inPoly([a, b, [b[0] + nb[0] * w1, b[1] + nb[1] * w1], [a[0] + na[0] * w0, a[1] + na[1] * w0]], x, z)) return true; } }
    let r = false; this.hE.each(x, z, 34, ([e, i]) => { if (r || e.deck) return; const dx = x - e.X[i], dz = z - e.Z[i], al = dx * e.TX[i] + dz * e.TZ[i], l = dx * e.TZ[i] - dz * e.TX[i]; if (Math.abs(al) > e.step * (0.55 + 0.6 * Math.abs(e.K[i] * l))) return; if ((i === 0 && al < 0) || (i === e.n - 1 && al > 0)) return; const S = e.side[l > 0 ? 0 : 1], j = clamp(i + Math.sign(al), 0, e.n - 1), w = lerp(S.reach[i], S.reach[j], Math.abs(al) / e.step); if (Math.abs(l) < e.hw + w + m) r = true; }); return r;
  }
  // ---------- where the wheels are ----------
  // Fills o = { h, kind, grip, q, n } for the surface under a point, for something at height y.
  under(x, z, y, o = {}) {
    o.n = null; o.kind = 'road'; o.grip = 1; const n = this.cross(x, z, y) ?? null; if (n) { o.n = n; o.h = n.y; return this.bump(x, z, o); }
    const q = this.near(x, z, y, 30, o.q ??= {}); o.has = !!q; if (q) {
      const a = Math.abs(q.lat), e = q.e, past = (q.fi < 0.02 || q.fi > e.n - 1.02) && Math.abs(q.al) > 0.3; if (a <= q.hw + (e.deck ? 0.6 : 0) && !past) { o.h = q.y; return this.bump(x, z, o); }
      if (!e.deck && !past) { const S = e.side[q.lat > 0 ? 0 : 1], i = Math.min(e.n - 2, Math.floor(q.fi)), u = q.fi - i, w = lerp(S.reach[i], S.reach[i + 1], u), t = (a - e.hw) / w; if (t <= 1) { if (e.R.walk) o.h = q.y + 0.13 * clamp((a - e.hw) / 0.3, 0, 1); else { const T = this.J, m = T.length; let j = 0; while (j < m - 2 && t > T[j + 1]) j++; const v = (t - T[j]) / (T[j + 1] - T[j]), H = S.H, at = (r) => lerp(H[r * m + j], H[r * m + j + 1], v); o.h = lerp(at(i), at(i + 1), u); } o.kind = e.R.walk ? 'walk' : e.kind === 'dock' ? 'conc' : 'verge'; o.grip = e.R.walk ? 0.97 : o.kind === 'conc' ? 0.96 : 0.74; return this.bump(x, z, o); } }
    }
    if (this.corner(x, z, o)) return this.bump(x, z, o); return this.bump(x, z, this.floor(x, z, o));
  }
  // Is there a bridge or slip road under something at height y? Decks further overhead do not count.
  over(x, z, y, o) {
    o.n = null; o.kind = 'road'; o.grip = 1; const N = this.hN.at(x, z); if (N) for (const n of N) if (n.deck && n.y < y + 1.1 && n.y > y - 9 && (x - n.x) ** 2 + (z - n.z) ** 2 < n.rad * n.rad && inPoly(n.out, x, z)) { o.n = n; o.h = n.y; o.has = false; return true; }
    let bd = 1e12, be = null, bi = 0; this.hE.each(x, z, 13, (v) => { const e = v[0], i = v[1], Y = e.Y[i]; if (!e.deck || Y > y + 1.1 || Y < y - 9) return; const dx = e.X[i] - x, dz = e.Z[i] - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; be = e; bi = i; } }); if (!be) return false;
    const q = this.on(be, bi, x, z, o.q ??= {}); if (Math.abs(q.lat) > be.hw + 0.6 || ((q.fi < 0.02 || q.fi > be.n - 1.02) && Math.abs(q.al) > 0.3)) return false; o.has = true; o.h = q.y; return true;
  }
  // What a wheel at height y rests on. Same answer as `under`, but it never jumps up to a deck overhead or falls through one.
  stand(x, z, y, o = {}) { return this.over(x, z, y, o) ? this.bump(x, z, o) : this.under(x, z, null, o); }
  // The nearest spot in a lane, facing along it: { x, z, y, psi, e }. psi picks the direction, y the level.
  spot(x, z, psi = null, y = null, r = 60) {
    let q = null; for (let k = r; k < 1600 && !q; k *= 2) q = this.near(x, z, y, k, {}, (e) => e.kind === 'ramp'); if (!q) return null; const e = q.e; let d = psi === null || Math.sin(psi) * q.tx + Math.cos(psi) * q.tz >= 0 ? 1 : -1; this.fill(q, e, clamp(q.fi, 1.5, e.n - 2.5)); const lat = d * (e.R.lanes.at(-1) ?? 0); return { x: q.x + q.tz * lat, z: q.z - q.tx * lat, y: q.y, psi: Math.atan2(d * q.tx, d * q.tz), e, d, fi: q.fi };
  }
  // The pavement or verge that wraps round a junction corner. False when the point is not on one.
  corner(x, z, o) {
    const L = this.hN.at(x, z); if (L) for (const N of L) if (!N.deck && (y => Math.abs(x - N.x) < y && Math.abs(z - N.z) < y)(N.rad + 9)) for (const g of N.gaps) for (let i = 0; i < g.pts.length - 1; i++) {
      const a = g.pts[i], b = g.pts[i + 1], A = g.nx[i], B = g.nx[i + 1], w0 = g.w[i], w1 = g.w[i + 1]; if (!inPoly([a, b, [b[0] + B[0] * w1, b[1] + B[1] * w1], [a[0] + A[0] * w0, a[1] + A[1] * w0]], x, z)) continue;
      const ex = b[0] - a[0], ez = b[1] - a[1], ll = ex * ex + ez * ez || 1; let u = 0.5, t = 0; for (let p = 0; p < 4; p++) { const w = lerp(w0, w1, u), nx = lerp(A[0], B[0], u) * w, nz = lerp(A[1], B[1], u) * w, dx = x - a[0] - ex * u, dz = z - a[1] - ez * u; t = (dx * nx + dz * nz) / (nx * nx + nz * nz); u = clamp(u + ((dx - nx * t) * ex + (dz - nz * t) * ez) / ll, 0, 1); }
      t = clamp(t, 0, 1); o.kind = g.walk ? 'walk' : this.hard(x, z) ? 'conc' : 'verge'; o.grip = g.walk ? 0.97 : o.kind === 'conc' ? 0.96 : 0.74; const d = t * lerp(w0, w1, u), at = (r, q) => { let j = 0; while (j < 3 && q > g.L[j + 1][r][3]) j++; const a = g.L[j][r], b = g.L[j + 1][r]; return lerp(a[1], b[1], clamp((q - a[3]) / (b[3] - a[3]), 0, 1)); }; o.h = g.walk ? N.y + 0.13 * clamp(d / 0.3, 0, 1) : Math.min(lerp(at(i, t * w0), at(i + 1, t * w1), u), N.y + d * 0.5); return true; }
    return false;
  }
  floor(x, z, o) {
    const L = this.hT.at(x, z), P = this.pt, T = this.tri; o.kind = 'land'; o.grip = 0.7; if (L) for (const k of L) {
      const a = T[k] * 3, b = T[k + 1] * 3, c = T[k + 2] * 3, d = (P[b + 1] - P[c + 1]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 1] - P[c + 1]), u = ((P[b + 1] - P[c + 1]) * (x - P[c]) + (P[c] - P[b]) * (z - P[c + 1])) / d, v = ((P[c + 1] - P[a + 1]) * (x - P[c]) + (P[a] - P[c]) * (z - P[c + 1])) / d;
      if (u > -0.002 && v > -0.002 && u + v < 1.002) { o.h = u * P[a + 2] + v * P[b + 2] + (1 - u - v) * P[c + 2]; if (this.stone[k / 3]) { o.kind = 'conc'; o.grip = 0.96; } else if (o.h < 2.2 && shore(-x, z) < 26) { o.kind = 'sand'; o.grip = 0.6; } return o; } }
    // junction corners and slivers between strips
    o.h = this.shape(x, z); if (this.hard(x, z)) { o.kind = 'conc'; o.grip = 0.96; } return o;
  }
  // Concrete ground: the town blocks and the harbour.
  hard(x, z) { const e = Math.abs(x); if (x > 0 && x < 135 && z > -70 && z < 60) return false; return (e < 296 && z > -232 && z < 226) || (e < 446 && z > QUAY.n && z < -286); }
  // Stunt ramps sit on top of whatever is below.
  bump(x, z, o) { const L = this.ramps; if (L) for (const r of L) { const dx = x - r.x, dz = z - r.z, f = dx * r.s + dz * r.c, l = dx * r.c - dz * r.s; if (f < 0 || f > r.len || Math.abs(l) > r.w / 2) continue; const u = f / r.len, h = r.y + r.h * u * u * (1.6 - 0.6 * u); if (h > o.h) { o.h = h; o.kind = 'ramp'; o.grip = 1; } } return o; }
  // ---------- barriers ----------
  // Straight pieces of wall, two-sided: { x0, z0, x1, z1, y, h }.
  rails() {
    this.walls = []; this.hW = new Hash(16); const wall = (a, b, ya, yb, h, kind) => { const w = { x0: a[0], z0: a[1], x1: b[0], z1: b[1], ya, yb, h, kind }; this.walls.push(w); this.hW.box(Math.min(a[0], b[0]) - 1, Math.min(a[1], b[1]) - 1, Math.max(a[0], b[0]) + 1, Math.max(a[1], b[1]) + 1, w); }; this.wall = wall;
    for (const e of this.edges) {
      e.rail = [1, -1].map((s) => { const on = new Uint8Array(e.n); if (e.deck) { on.fill(1); return on; } if (e.kind === 'coast' || e.kind === 'touge' || e.kind === 'rural') { const S = e.side[s > 0 ? 0 : 1], T = this.J.length; for (let i = 0; i < e.n; i++) { const drop = e.Y[i] - S.H[i * T + T - 1], o = (e.hw + 30) * s, far = e.Y[i] - this.shape(e.X[i] + e.TZ[i] * o, e.Z[i] - e.TX[i] * o); if (drop > 1.5 || far > 6) on[i] = 1; }
        // no stubs and no one-post gaps
        const run = (v, min) => { for (let i = 0; i < e.n;) { let j = i; while (j < e.n && on[j] === on[i]) j++; if (on[i] === v && (j - i) * e.step < min && (v || (i && j < e.n))) on.fill(1 - v, i, j); i = j; } }; run(0, 34); run(1, 26); } return on; });
      const off = e.deck ? 0.3 : 0.85, h = e.deck ? 1.05 : 0.8; [1, -1].forEach((s, k) => { const on = e.rail[k]; for (let i = 0; i < e.n - 1; i++) if (on[i] && on[i + 1]) { const P = (j) => [e.X[j] + e.TZ[j] * (e.hw + off) * s, e.Z[j] - e.TX[j] * (e.hw + off) * s]; wall(P(i), P(i + 1), e.Y[i], e.Y[i + 1], h, e.deck ? 'deck' : 'rail'); } });
    }
    for (const N of this.nodes) if (N.deck) for (const g of N.gaps) { g.nx = g.pts.map((p, i) => { const a = g.pts[Math.max(0, i - 1)], b = g.pts[Math.min(g.pts.length - 1, i + 1)], x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z) || 1; return [z / l, -x / l]; }); const m = g.pts.length >> 1; if (inPoly(N.out, g.pts[m][0] + g.nx[m][0], g.pts[m][1] + g.nx[m][1])) g.nx = g.nx.map(([a, b]) => [-a, -b]); g.rim = g.pts.map(([x, z], i) => [x + g.nx[i][0] * 0.3, z + g.nx[i][1] * 0.3]); for (let i = 0; i < g.rim.length - 1; i++) wall(g.rim[i], g.rim[i + 1], N.y, N.y, 1.05, 'deck'); }
    // loose ends: where no other piece carries on
    const at = new Map(), id = (x, z, y) => `${Math.round(x * 20)},${Math.round(z * 20)},${Math.round(y)}`; for (const w of this.walls) for (const k of [id(w.x0, w.z0, w.ya), id(w.x1, w.z1, w.yb)]) at.set(k, (at.get(k) ?? 0) + 1); for (const w of this.walls) { w.e0 = at.get(id(w.x0, w.z0, w.ya)) === 1; w.e1 = at.get(id(w.x1, w.z1, w.yb)) === 1; }
  }
  // ---------- plots ----------
  // Boxes that stop a car: { x, z, r (turn), w (across), d (deep), h, y, ... }.
  plots() {
    const r = rng(2024), B = this.build = [], out = this.boxes = []; this.hB = new Hash(20); this.solid = (b) => { out.push(b); const R = Math.hypot(b.w, b.d) / 2; this.hB.box(b.x - R, b.z - R, b.x + R, b.z + R, b); return b; };
    const open = new Set(['1,1', '3,0']); this.parks = []; // blocks without towers: a park and a car park
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const w0 = i === 2 ? 11.6 : 7.8, w1 = i === 1 ? 11.6 : 7.8, s0 = j === 2 ? 11.6 : 7.8, s1 = j === 1 ? 11.6 : 7.8, e0 = CE[i] + w0, e1 = CE[i + 1] - w1, n0 = CN[j] + s0, n1 = CN[j + 1] - s1, core = 1 - clamp(Math.hypot((e0 + e1) / 2, (n0 + n1) / 2 - 10) / 260, 0, 1);
      if (open.has(`${i},${j}`)) { this.parks.push({ e0, e1, n0, n1, kind: i === 1 ? 'green' : 'cars' }); continue; }
      // rows along the west and east streets first, then the gaps along the other two
      const dep = () => 15 + r() * 7, D = [dep(), dep(), dep(), dep()], put = (e, n, w, d, turn, front) => { const tall = Math.pow(r(), 2.1), h = Math.round((11 + 12 * r() + (26 + 74 * core) * tall) * 10) / 10; B.push(this.solid({ x: -e, z: n, r: turn, w, d, h, y: CITY, front, core })); };
      const row = (a, b, f) => { let p = a; while (b - p > 9) { let w = 12 + r() * 15; if (b - p - w < 10) w = b - p; f(p + w / 2, w); p += w + (r() < 0.25 ? 1.6 : 0.15); } };
      row(n0, n1, (n, w) => put(e0 + D[0] / 2, n, w, D[0], Math.PI / 2, 1)); row(n0, n1, (n, w) => put(e1 - D[1] / 2, n, w, D[1], -Math.PI / 2, 1)); row(e0 + D[0] + 1, e1 - D[1] - 1, (e, w) => put(e, n0 + D[2] / 2, w, D[2], Math.PI, 1)); row(e0 + D[0] + 1, e1 - D[1] - 1, (e, w) => put(e, n1 - D[3] / 2, w, D[3], 0, 1));
      if (core > 0.2) { const ce = (e0 + D[0] + e1 - D[1]) / 2, cn = (n0 + D[2] + n1 - D[3]) / 2, s = 20 + r() * 10; B.push(this.solid({ x: -ce, z: cn, r: 0, w: s, d: s * (0.8 + r() * 0.4), h: Math.round(55 + core * 110 * (0.6 + 0.4 * r())), y: CITY, front: 0, core })); }
    }
    // the car park: two double rows of bays. bays: [x, z, turn]; lines2: [east, north, east, north]
    this.bays = []; this.lines2 = []; { const P = this.parks.find((p) => p.kind === 'cars'); for (const c of [lerp(P.n0, P.n1, 0.27), lerp(P.n0, P.n1, 0.73)]) { const e0 = P.e0 + 14, e1 = P.e1 - 14, k = Math.floor((e1 - e0) / 2.8); this.lines2.push([e0, c, e0 + k * 2.8, c]); for (let i = 0; i <= k; i++) this.lines2.push([e0 + i * 2.8, c - 5.2, e0 + i * 2.8, c + 5.2]); for (let i = 0; i < k; i++) for (const s of [1, -1]) this.bays.push([-(e0 + (i + 0.5) * 2.8), c + s * 2.6, s > 0 ? Math.PI : 0]); } }
    // outer town: lower blocks between the grid and the expressway, clear of every road
    for (let k = 0; k < 900 && this.outer !== 70; k++) { const a = r(), side = r() < 0.5 ? 1 : -1, e = side * (300 + r() * 145), n = -215 + r() * 510, w = 12 + r() * 16, d = 11 + r() * 9, turn = r() < 0.5 ? 0 : Math.PI / 2; if (!this.free(-e, n, Math.hypot(w, d) / 2 + 3)) continue; const b = this.solid({ x: -e, z: n, r: turn, w, d, h: a < 0.7 ? 6 + r() * 9 : 14 + r() * 20, y: CITY - 0.4, front: 0, core: 0, outer: 1 }); B.push(b); this.outer = (this.outer ?? 0) + 1; }
    for (let k = 0; k < 400; k++) { const e = -290 + r() * 580, n = 232 + r() * 78, w = 12 + r() * 18, d = 11 + r() * 8; if (!this.free(-e, n, Math.hypot(w, d) / 2 + 2.5)) continue; B.push(this.solid({ x: -e, z: n, r: 0, w, d, h: 7 + r() * 16, y: CITY - 0.4, front: 0, core: 0, outer: 1 })); }
    // harbour: warehouses along the north side, container stacks between the dock roads
    this.sheds = []; this.stacks = []; for (const [e, n, w, d] of [[-215, -280, 60, 24], [-85, -280, 58, 24], [85, -280, 58, 24], [215, -280, 60, 24], [-385, -290, 40, 24], [385, -290, 40, 24]]) if (this.free(-e, n, 12, Math.max(w, d) / 2)) this.sheds.push(this.solid({ x: -e, z: n, r: 0, w, d, h: 9.5, y: HARB - 0.1 }));
    for (const [e0, e1] of [[-272, -160], [-140, -34]]) for (let n = -418; n < -350; n += 14.4) for (let e = e0 + 6; e < e1; e += 13.4) { const t = r() < 0.12 ? 0 : 1 + Math.floor(r() * 2.6); if (!t || !this.free(-e, n, 6.4)) continue; this.solid({ x: -e, z: n, r: 0, w: 12.4, d: 5.2, h: 2.6 * t, y: HARB }); for (let q = 0; q < t; q++) for (const o of [-1.3, 1.3]) if (r() < 0.93) this.stacks.push([-e, HARB + q * 2.6, n + o, Math.PI / 2]); }
    // quay cranes, the big wheel and the tower in the park
    this.cranes = [-330, -205, -78]; for (const e of this.cranes) for (const a of [-8, 8]) for (const b of [-6, 6]) this.solid({ x: -e + b, z: -468 + a, r: 0, w: 1.3, d: 1.3, h: 28, y: HARB }); this.wheel = { x: -372, z: -410, y: HARB, r: 25 }; this.solid({ x: -372, z: -410, r: 0, w: 15, d: 8, h: 7, y: HARB });
    const G = this.parks.find((p) => p.kind === 'green'); this.mast = { x: -(G.e0 + G.e1) / 2, z: (G.n0 + G.n1) / 2, y: CITY - 0.1 }; for (const a of [-10, 10]) for (const b of [-10, 10]) this.solid({ x: this.mast.x + a, z: this.mast.z + b, r: 0, w: 2.6, d: 2.6, h: 9, y: CITY - 0.3 });
    for (let e = -420; e < 420; e += 13.4) if (Math.abs(e) > 150 && !this.cranes.some((c) => Math.abs(c - e) < 16) && r() < 0.42) { const t = 1 + Math.floor(r() * 2); if (!this.free(-e, -463, 6.4)) continue; this.solid({ x: -e, z: -463, r: 0, w: 12.4, d: 2.6, h: 2.6 * t, y: HARB }); for (let q = 0; q < t; q++) this.stacks.push([-e, HARB + q * 2.6, -463, Math.PI / 2]); }
    // pillars under the loop, never on a road
    this.pillars = []; for (const e of this.edges) if (e.deck) { const st = Math.round(30 / e.step); for (let i = Math.round(st / 2); i < e.n; i += st) { const y = e.Y[i]; if (y < 7.5) continue; let k = -1; for (const o of [0, 2, -2, 4, -4]) { const j = clamp(i + o, 0, e.n - 1); if (this.free(e.X[j], e.Z[j], 2.6, 2.6, 1)) { k = j; break; } } if (k < 0) continue; const g = Math.min(land(-e.X[k], e.Z[k]), 3.6), p = { x: e.X[k], z: e.Z[k], r: Math.atan2(e.TX[k], e.TZ[k]), w: e.kind === 'exp' ? 3.2 : 2, d: 2, h: y - 1.6 - g, y: g, e, i: k }; this.pillars.push(p); if (land(-p.x, p.z) > 0) this.solid(p); } }
    // stunt ramps: x, z, heading, length, width, height
    const kick = (e, n, deg, len, w, h) => { const a = deg * Math.PI / 180, x = -e, z = n, o = this.under(x, z, land(e, n) + 1, {}); return { x, z, s: -Math.sin(a), c: Math.cos(a), psi: -a, len, w, h, y: o.h }; };
    this.ramps = [kick(120, -372, 90, 13, 6, 2.3), kick(236, -400, -90, 13, 6, 2.3), kick(980, -20, 0, 14, 7, 1.9), kick(980, -250, 180, 14, 7, 1.9), kick(1040, -130, 0, 17, 8, 3.6), kick(560, 300, 60, 13, 6, 2.6), kick(-560, 300, -20, 13, 6, 2.8), kick(800, -260, 40, 13, 6, 2.6), kick(420, -455, -90, 12, 5, 1.8)];
    for (const k of this.ramps) { const P = (u, o) => [k.x + k.s * u * k.len + k.c * o, k.z + k.c * u * k.len - k.s * o], H = (u) => k.h * u * u * (1.6 - 0.6 * u), w = k.w / 2; for (const s of [1, -1]) for (let i = 2; i < 7; i++) this.wall(P(i / 7, w * s), P((i + 1) / 7, w * s), k.y, k.y, H((i + 0.5) / 7) - 0.12, 'ramp'); this.wall(P(1, w), P(1, -w), k.y, k.y, k.h - 0.2, 'ramp'); this.walls.at(-1).nook = 1; }
  }
  // Trees stand in a fixed order, so slower phones can leave out the end of the list. Trunks stop a car.
  wood() {
    const r = rng(616), L = this.trees = [], hs = new Hash(12), E = this.edges.filter((e) => !e.deck && !e.R.walk && e.kind !== 'dock' && e.kind !== 'strip'), sum = E.reduce((a, e) => a + e.len, 0); this.hP = new Hash(12);
    const put = (x, z, kind, s, solid = 1) => { let ok = true; hs.each(x, z, 4, (p) => { if (Math.hypot(p.x - x, p.z - z) < 3.6) ok = false; }); if (!ok) return false; const t = { x, z, y: this.under(x, z, land(-x, z) + 1, {}).h, kind, s, k: L.length, rad: solid ? 0.36 : 0 }; L.push(t); hs.put(x, z, t); if (solid) this.hP.put(x, z, t); return true; };
    const fits = (x, z) => { const e = -x; if (e < EDGE.e0 + 12 || e > EDGE.e1 - 12 || z > EDGE.n1 - 12 || z < -470) return false; if (shore(e, z) < 14 || (Math.abs(e - 980) < 75 && z > -470 && z < 215) || this.hard(x, z) || this.inside(x, z, 1.3)) return false; if (e > -500 && e < 500 && z > -300 && z < 350) return false; let ok = true; this.hB.each(x, z, 14, (b) => { if (Math.hypot(b.x - x, b.z - z) < Math.hypot(b.w, b.d) / 2 + 2) ok = false; }); if (ok) for (const q of this.ramps) { const dx = x - q.x, dz = z - q.z, f = dx * q.s + dz * q.c; if (f > -30 && f < q.len + 45 && Math.abs(dx * q.c - dz * q.s) < 7) ok = false; } return ok; };
    for (let k = 0; k < 14000 && L.length < 3300; k++) {
      let x, z; if (r() < 0.7) { let u = r() * sum, m = 0; while (m < E.length - 1 && (u -= E[m].len) > 0) m++; const e = E[m], i = Math.floor(r() * e.n), s = r() < 0.5 ? 1 : -1, o = (e.hw + e.side[s > 0 ? 0 : 1].reach[i] + 1.6 + r() ** 1.7 * 30) * s; x = e.X[i] + e.TZ[i] * o; z = e.Z[i] - e.TX[i] * o; } else { x = -(EDGE.e0 + r() * (EDGE.e1 - EDGE.e0)); z = EDGE.n0 + r() * (EDGE.n1 - EDGE.n0); }
      if (!fits(x, z)) continue; const high = land(-x, z) > 24 || z > 560, a = r(); put(x, z, high ? (a < 0.5 ? 'firA' : 'firB') : a < 0.44 ? 'jac' : a < 0.8 ? 'isl1' : 'firB', r());
    }
    // the park, and trees along the avenues
    const G = this.parks.find((p) => p.kind === 'green'); this.street = []; const row = (e, gap, from) => { for (let i = Math.round(from / e.step); i < e.n - 3; i += Math.round(gap / e.step)) for (const s of [1, -1]) { const o = (e.hw + 1.25) * s; this.street.push({ x: e.X[i] + e.TZ[i] * o, z: e.Z[i] - e.TX[i] * o, y: e.Y[i] + 0.13, s: r(), kind: 'jac' }); } }; for (const e of this.edges) if (e.kind === 'ave' && e.a.city && e.b.city) row(e, 25, 14); for (const t of this.street) { t.rad = 0.16; this.hP.put(t.x, t.z, t); }
    this.garden = []; for (let k = 0; k < 400 && this.garden.length < 46; k++) { const e = lerp(G.e0 + 5, G.e1 - 5, r()), n = lerp(G.n0 + 5, G.n1 - 5, r()), ce = (G.e0 + G.e1) / 2, cn = (G.n0 + G.n1) / 2; if (Math.hypot(e - ce, n - cn) < 25 || Math.abs(e - ce) < 5 || Math.abs(n - cn) < 5 || this.garden.some((p) => Math.hypot(p.x + e, p.z - n) < 6)) continue; const t = { x: -e, z: n, y: this.floor(-e, n, {}).h, s: r(), kind: r() < 0.7 ? 'jac' : 'isl1', rad: 0.36 }; this.garden.push(t); this.hP.put(t.x, t.z, t); }
  }
  // Is there room for something of radius r here? Keeps off roads, junctions and other boxes.
  free(x, z, r, r2 = r, deck = 0) {
    const R = Math.max(r, r2); let ok = true; this.hE.each(x, z, R + 14, ([e, i]) => { if (!ok || (e.deck && deck)) return; const m = e.deck ? 1.5 : (e.R.walk ?? 1.2); if ((e.X[i] - x) ** 2 + (e.Z[i] - z) ** 2 < (e.hw + m + r) ** 2) ok = false; }); if (!ok) return false;
    this.hN.each(x, z, R + 12, (n) => { if (ok && !(n.deck && deck) && Math.hypot(n.x - x, n.z - z) < n.rad + r - 2) ok = false; }); if (!ok) return false; if (!deck) this.hB?.each(x, z, R + 12, (b) => { if (ok && Math.hypot(b.x - x, b.z - z) < Math.hypot(b.w, b.d) / 2 * 0.86 + r) ok = false; }); return ok;
  }
  // A name for the part of the map someone is in.
  zone(x, z, y) { const e = -x; if (y > 9.5) { const q = this.near(x, z, y, 24, this._z ??= {}); if (q?.e.deck) return z < -520 ? 'Bay Bridge' : 'Kaminari Loop'; } for (const [n, ce, cn, a, b, up] of ZONES) if (!up && Math.abs(e - ce) < a && Math.abs(z - cn) < b) return n; return 'Kaminari Bay'; }
}
