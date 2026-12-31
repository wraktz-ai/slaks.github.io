// The skeleton under every body: points with mass, joined by struts. The crash physics in soft.js bends and tears it.
//
// A closed tube of points follows the skin from nose to tail. Each ring runs: floor (left to right), right flank, right shoulder, roof or bonnet
// (right to left), left shoulder, left flank. The engine and the four hubs hang inside. Positions are those of the car's own model: x left, y up, z ahead.
import { ENGINES } from './physics.js';
import { clamp, lerp, smooth } from './util.js';

const kept = new Map(), med = (a) => { a.sort((x, y) => x - y); return a[a.length >> 1]; };
export const ZONE = { nose: 0, front: 1, cabin: 2, rear: 3, tail: 4, engine: 5, hub: 6 };

// hi: the full skeleton, for the player's car. The light one has about a third of the struts.
export function frame(d, def, pr, hi = true) {
  const key = def.id + (hi ? '' : '~'); let F = kept.get(key); if (!F) kept.set(key, F = build(d, def, pr, hi)); return F;
}

function build(d, def, pr, hi) {
  const { L, FO, WB } = def, zF = d.size.hi[2], zB = d.size.lo[2], W2 = Math.min(def.W / 2, d.prof.HW), floor = clamp(d.size.lo[1] + 0.06, 0.12, 0.42), arch = def.arch ?? [def.tyre.rF + 0.035, def.tyre.rR + 0.035], sA = FO, sB = FO + WB, drop = def.drop ?? 0;
  // ---------- the car's shape, with the gaps and strays of the scan ironed out ----------
  const hw = (s) => clamp(med([-0.12, -0.05, 0.02, 0.09].map((o) => pr.f.hw(clamp(s + o, 0.3, L - 0.3)))), W2 * 0.8, W2), top = (s, x) => med([-0.05, 0, 0.05].map((o) => pr.topAt(clamp(s + o, 0.12, L - 0.08), x)));
  const flank = (s, y) => clamp(med([-0.07, 0, 0.07].map((o) => pr.sideAt(s, y + o))), hw(s) * 0.86, W2), nose = (x, y) => clamp(Math.max(...[-0.06, 0, 0.06].map((o) => pr.nose(x, y + o))), zF - 0.62, zF), tail = (x, y) => clamp(Math.min(...[-0.06, 0, 0.06].map((o) => pr.tail(x, y + o))), zB, zB + 0.62);
  const shoulder = (s) => clamp(top(s, hw(s) * 0.86), floor + 0.32, 1.25), cowl = shoulder(Math.max(0.5, def.ws[0] - 0.15)), deck = shoulder(Math.min(L - 0.35, def.rw[1] + 0.1)), belt = (s) => clamp(lerp(cowl, deck, clamp((s - def.ws[0]) / (def.rw[1] - def.ws[0]), 0, 1)) + 0.04, 0.6, 1.3);
  const cab = (s) => top(s, 0) > belt(s) + 0.16 && s > def.ws[0] - 0.05 && s < def.rw[1] + 0.4;
  // ---------- where the rings sit ----------
  const sW = Math.max(sA + arch[0] + 0.12, Math.min(def.ws[0], sA + arch[0] + 0.3)), sR = sB - arch[1] - 0.05, S = [0], split = (a, b, step) => { const n = Math.max(1, Math.round((b - a) / step)); for (let i = 1; i <= n; i++) S.push(lerp(a, b, i / n)); };
  S.push(0.36); split(0.36, sW, hi ? 0.27 : 0.5); split(sW, sR, hi ? 0.42 : 0.8); split(sR, L - 0.32, hi ? 0.3 : 0.55); S.push(L);
  const NR = S.length, col = hi ? [1, 0.5, 0, -0.5, -1] : [1, 0, -1], C = col.length, NP = C * 2 + 4, P = [], zone = [], weight = [], str = [], cw = [0.3, 0.75, 3.4, 0.95, 0.4, 6, 2.2], node = (p, z, w, k = 1) => { P.push(...p); zone.push(z); weight.push(w); str.push(cw[z] * k); return zone.length - 1; };
  const ring = [], zoneOf = (i) => (i === 0 ? ZONE.nose : i === NR - 1 ? ZONE.tail : S[i] < sW - 0.02 ? ZONE.front : S[i] <= sR + 0.02 ? ZONE.cabin : ZONE.rear);
  for (let i = 0; i < NR; i++) {
    const s = S[i], z = zF - s, r = [], k = zoneOf(i), end = i === 0 ? nose : i === NR - 1 ? tail : null, put = (x, y, w, f) => r.push(node([x, y, end ? clamp(end(x, y), zB, zF) : z], k, w, k === ZONE.cabin ? f : 1));
    if (end) { // bumper face: the ring is bent round the corners
      const q = i ? L - 0.36 : 0.36, h = top(q, 0), y1 = clamp(h * 0.72, floor + 0.34, 0.95), ym = (floor + 0.06 + y1) / 2; for (const c of col) put(c * W2 * 0.8, floor + 0.06, 0.5); put(-W2 * 0.9, ym, 0.6); put(-W2 * 0.84, y1, 0.5); for (const c of [...col].reverse()) put(c * W2 * 0.56, clamp(top(q, c * W2 * 0.56) * 0.9, y1 + 0.02, 1.1), 0.5); put(W2 * 0.84, y1, 0.5); put(W2 * 0.9, ym, 0.6);
    } else {
      const ax = Math.abs(s - sA) < arch[0] + 0.02 ? 0 : Math.abs(s - sB) < arch[1] + 0.02 ? 1 : -1, w = hw(s), wf = ax < 0 ? w * 0.86 : def.out[ax] - (ax ? def.tyre.wR : def.tyre.wF) - 0.09, on = cab(s), yb = on ? belt(s) : shoulder(s) - 0.01, ym = ax < 0 ? (floor + yb) / 2 : Math.min(yb - 0.15, (ax ? def.tyre.rR : def.tyre.rF) + drop + arch[ax] - 0.02), xb = on ? flank(s, yb - 0.04) : w * 0.88;
      // how wide the roof (or the bonnet) is here
      let e = w * 0.62; if (on) { const t0 = top(s, 0), dip = Math.max(0.1, (t0 - yb) * 0.3); e = 0.3; for (let x = 0.3; x < w; x += 0.03) if (top(s, x) > t0 - dip) e = x; e = Math.min(e, w * 0.82) - 0.02; }
      const body = k === ZONE.cabin ? 1.25 : 1; for (const c of col) put(c * wf, floor + (k === ZONE.cabin ? 0 : 0.05), 1.5 * body); put(-flank(s, ym), ym, 1, 0.24); put(-xb, yb, 0.8, 0.42); for (const c of [...col].reverse()) put(c * e, Math.max(top(s, c * e) - 0.012, yb + 0.03), on ? 0.7 : 0.6, on ? (Math.abs(c) === 1 ? 0.08 : 0.05) : Math.abs(c) === 1 ? 0.5 : 0.3); put(xb, yb, 0.8, 0.42); put(flank(s, ym), ym, 1, 0.24);
    }
    ring.push(r);
  }
  // ---------- struts ----------
  const B = [], seen = new Set(), len = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]), tie = (a, b, f, k = 1, snap = 0.34) => { if (a === b || len(a, b) < 0.07) return; const id = a < b ? a * 4096 + b : b * 4096 + a; if (seen.has(id)) return; seen.add(id); B.push([a, b, f * Math.sqrt(str[a] * str[b]), k, snap]); }, tris = [], at = (i, p) => ring[i][(p + NP) % NP];
  for (let i = 0; i < NR; i++) {
    const r = ring[i], F = r.slice(0, C), T = r.slice(C + 2, C * 2 + 2), [mr, br] = [r[C], r[C + 1]], [bl, ml] = [r[C * 2 + 2], r[C * 2 + 3]];
    for (let p = 0; p < NP; p++) { const rail = p < C ? 1.5 : p === C + 1 || p === C * 2 + 2 ? 1.35 : 1; tie(r[p], at(i, p + 1), 0.8); tie(r[p], at(i, p + 2), 0.35, 0.5); if (i < NR - 1) { tie(r[p], at(i + 1, p), rail); tie(r[p], at(i + 1, p + 1), 0.5); tie(at(i, p + 1), at(i + 1, p), 0.5); tris.push(r[p], at(i, p + 1), at(i + 1, p), at(i, p + 1), at(i + 1, p + 1), at(i + 1, p)); } if (i < NR - 2) tie(r[p], at(i + 2, p), 0.45 * rail, 0.5); }
    // across the inside: strong at the bulkheads, weak between them
    const wall = i === 0 || i === NR - 1 ? 0.7 : Math.abs(S[i] - sW) < 0.02 || Math.abs(S[i] - sR) < 0.02 ? 1.6 : 0.4; for (let c = 0; c < C; c++) { tie(F[c], T[C - 1 - c], 0.5 * wall, 0.6); if (c < C - 1) { tie(F[c], T[C - 2 - c], 0.3 * wall, 0.5); tie(F[c + 1], T[C - 1 - c], 0.3 * wall, 0.5); } }
    tie(ml, mr, 0.8 * wall); tie(bl, br, 0.8 * wall); tie(F[0], br, 0.5 * wall, 0.6); tie(F[C - 1], bl, 0.5 * wall, 0.6); tie(ml, T[0], 0.4 * wall, 0.6); tie(mr, T[C - 1], 0.4 * wall, 0.6);
    if (i < NR - 1) { const q = ring[i + 1]; for (let c = 0; c < C; c++) { tie(F[c], q[C + 2 + C - 1 - c], 0.3, 0.5); tie(T[C - 1 - c], q[c], 0.3, 0.5); } tie(ml, q[C], 0.25, 0.4); tie(mr, q[C * 2 + 3], 0.25, 0.4); }
  }
  // lids on both ends of the tube
  for (const i of [0, NR - 1]) { const r = ring[i], q = i ? NR - 2 : 1, y = P[r[C] * 3 + 1], xs = hi ? [0.45, 0, -0.45] : [0], m = xs.map((x) => node([x * W2, y, clamp((i ? tail : nose)(x * W2, y), zB, zF)], zoneOf(i), 0.7)); m.forEach((a, j) => { for (const b of r) { const dx = Math.abs(P[a * 3] - P[b * 3]); if (dx < W2 * (hi ? 0.62 : 1.1)) tie(a, b, 0.55); } if (j) tie(a, m[j - 1], 0.9); for (const b of ring[q]) if (Math.abs(P[a * 3] - P[b * 3]) < W2 * 0.55) tie(a, b, 0.5, 0.7); });
    const loop = [...r]; for (let p = 0; p < NP; p++) { const a = loop[p], b = loop[(p + 1) % NP], mx = (P[a * 3] + P[b * 3]) / 2, c = m.reduce((u, v) => (Math.abs(P[v * 3] - mx) < Math.abs(P[u * 3] - mx) ? v : u)); if (i) tris.push(a, b, c); else tris.push(b, a, c); } for (let j = 1; j < m.length; j++) { const a = m[j - 1], b = m[j], mx = (P[a * 3] + P[b * 3]) / 2, near = (from, n) => loop.slice(from, from + n).reduce((u, v) => (Math.abs(P[v * 3] - mx) < Math.abs(P[u * 3] - mx) ? v : u)), lo = near(0, C), up = near(C + 2, C); if (i) tris.push(a, lo, b, b, up, a); else tris.push(b, lo, a, a, up, b); } }
  // ---------- engine ----------
  const mid = def.spec.bal < 0.47, tailE = def.spec.bal < 0.41, eS = tailE ? sB + 0.32 : mid ? sB - 0.4 : sA + 0.08, eng = [], eKg = (ENGINES[def.spec.engine].kg ?? 180) + 70; for (const dz of [0.24, -0.24]) for (const [x, y] of [[0.2, floor + 0.12], [-0.2, floor + 0.12], [-0.17, floor + 0.44], [0.17, floor + 0.44]]) eng.push(node([x, Math.min(y, top(eS, 0) - 0.1), zF - eS + dz], ZONE.engine, 0));
  eng.forEach((a, j) => { for (let k = 0; k < j; k++) tie(a, eng[k], 1, 1, 9); const near = ring.flat().map((b) => [b, Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2])]).filter((q) => q[1] > 0.14).sort((p, q) => p[1] - q[1]).slice(0, 4); for (const [b] of near) tie(a, b, 0.22, 0.8, 0.8); });
  // ---------- hubs ----------
  const hubs = []; for (let w = 0; w < 4; w++) { const ax = w > 1 ? 1 : 0, side = w % 2 ? -1 : 1, r = ax ? def.tyre.rR : def.tyre.rF, tw = ax ? def.tyre.wR : def.tyre.wF, x = side * (def.out[ax] - tw / 2), z = ax ? -WB / 2 : WB / 2, h = node([x, r + drop, z], ZONE.hub, 0); hubs.push(h);
    // arms reach the frame inside the wheel; the leg goes up to the shoulder
    const c = ring.flat().filter((b) => P[b * 3] * side > -0.05).map((b) => { const dx = x - P[b * 3], dy = P[b * 3 + 1] - (r + drop), dz = P[b * 3 + 2] - z; return [b, Math.hypot(dx, dy, dz), dx * side, dz]; }).filter((q) => q[1] > 0.12); const ahead = c.filter((q) => q[3] >= 0).sort((p, q) => p[1] - q[1]).slice(0, hi ? 5 : 4), behind = c.filter((q) => q[3] < 0).sort((p, q) => p[1] - q[1]).slice(0, hi ? 5 : 4); for (const [b] of [...ahead, ...behind]) tie(h, b, 1, 1.5, 0.42); }
  // ---------- masses: the engine, four wheels, and the rest spread so that the car balances where it should ----------
  const n = zone.length, kg = def.spec.kg + 75, M = new Float64Array(n); eng.forEach((a) => { M[a] = eKg / 8; }); hubs.forEach((a) => { M[a] = 30; }); let m0 = eKg + 120, mz0 = 0; for (const a of [...eng, ...hubs]) mz0 += M[a] * P[a * 3 + 2]; const want = kg * WB * (def.spec.bal - 0.5), rest = kg - m0; let sw = 0, sz = 0, szz = 0; for (let a = 0; a < n; a++) { const w = weight[a], z = P[a * 3 + 2]; sw += w; sz += w * z; szz += w * z * z; }
  // w * (a + b z): total and balance both come out right
  const det = sw * szz - sz * sz, aa = (rest * szz - (want - mz0) * sz) / det, bb = ((want - mz0) * sw - rest * sz) / det; for (let a = 0; a < n; a++) if (weight[a]) M[a] = Math.max(kg / 480, weight[a] * (aa + bb * P[a * 3 + 2]));
  const half = (sR - sW) / 2 + 0.12, nose0 = ring[0], tail0 = ring[NR - 1];
  return { id: def.id, hi, n, half, P: Float64Array.from(P), M, zone: Uint8Array.from(zone), B, tris: Uint16Array.from(tris), ring, S, NR, NP, C, eng, hubs, core: ring.flatMap((r) => (zone[r[0]] === ZONE.cabin ? r : [])), str: Float64Array.from(str), sW, sR, floor, zF, zB, L, W2, mid, tailE, r: [def.tyre.rF, def.tyre.rF, def.tyre.rR, def.tyre.rR], tw: [def.tyre.wF, def.tyre.wF, def.tyre.wR, def.tyre.wR], drop, nose0, tail0, kg, smooth };
}
