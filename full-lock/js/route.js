// Finding the way through the open world, and turning a way into something the racing drivers can follow.
import { Track } from './tracks.js';
import { lerp } from './util.js';

const armOf = (N, e, end) => N.arms.find((a) => a.e === e && a.end === end);
// Every way out of a junction: { e, d: 1 forwards or -1 backwards, to }. Slip roads only go one way.
export const outs = (N) => N.arms.filter((a) => !(a.e.R.one && a.end)).map((a) => ({ e: a.e, d: a.end ? -1 : 1, to: a.end ? a.e.a : a.e.b }));

// The quickest way from a place on edge e (sample fi) to a place on another: a list of { e, d }. dir: the way the car is pointing (0: either).
export function find(map, from, to, dir = 0) {
  const cost = (e, m = e.len) => m / Math.max(8, e.R.v / 3.6 * (e.kind === 'touge' ? 0.9 : 1)), best = new Map(), Q = [], put = (N, c, was, leg) => { const b = best.get(N); if (b && b.c <= c) return; const o = { N, c, was, leg }; best.set(N, o); Q.push(o); };
  if (from.e === to.e && !from.e.R.one) { const d = to.fi >= from.fi ? 1 : -1; if (!dir || d === dir) return [{ e: from.e, d }]; }
  const start = (d, extra) => put(d > 0 ? from.e.b : from.e.a, cost(from.e, (d > 0 ? from.e.n - 1 - from.fi : from.fi) * from.e.step) + extra, null, { e: from.e, d }); if (!from.e.R.one) start(-1, dir > 0 ? 6 : 0); start(1, dir < 0 && !from.e.R.one ? 6 : 0);
  const done = new Set(); let end = null; while (Q.length) { let k = 0; for (let i = 1; i < Q.length; i++) if (Q[i].c < Q[k].c) k = i; const o = Q.splice(k, 1)[0]; if (done.has(o.N)) continue; done.add(o.N); if (end && end.c <= o.c) break; for (const w of outs(o.N)) { if (w.e === o.leg.e && w.d === -o.leg.d) continue; if (w.e === to.e) { const c = o.c + cost(w.e, (w.d > 0 ? to.fi : w.e.n - 1 - to.fi) * w.e.step); if (!end || c < end.c) end = { c, was: o, leg: w }; } put(w.to, o.c + cost(w.e) + 1, o, w); } }
  if (!end) return null; const L = []; for (let o = end; o; o = o.was) L.unshift({ e: o.leg.e, d: o.leg.d }); return L;
}
// The curve across a junction from one leg to the next, as points [x, z, y, half width].
function bend(A, B) {
  const a = A.d > 0 ? A.e.n - 1 : 0, b = B.d > 0 ? 0 : B.e.n - 1, p = [A.e.X[a], A.e.Z[a], A.e.Y[a]], q = [B.e.X[b], B.e.Z[b], B.e.Y[b]], u = [A.e.TX[a] * A.d, A.e.TZ[a] * A.d], v = [B.e.TX[b] * B.d, B.e.TZ[b] * B.d], L = Math.hypot(q[0] - p[0], q[1] - p[1]), k = L * 0.39, n = Math.max(2, Math.round(L / 2)), out = [];
  for (let i = 1; i < n; i++) { const t = i / n, s = 1 - t, w = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]; out.push([w[0] * p[0] + w[1] * (p[0] + u[0] * k) + w[2] * (q[0] - v[0] * k) + w[3] * q[0], w[0] * p[1] + w[1] * (p[1] + u[1] * k) + w[2] * (q[1] - v[1] * k) + w[3] * q[1], lerp(p[2], q[2], t), lerp(A.e.hw, B.e.hw, t)]); } return out;
}
// All points of a way, road middle. i0, i1: samples where the first leg starts and the last one ends.
export function points(legs, i0 = null, i1 = null, close = false) {
  const P = []; legs.forEach((L, k) => { const { e, d } = L; let a = d > 0 ? 0 : e.n - 1, b = d > 0 ? e.n - 1 : 0; if (!k && i0 !== null) a = i0; if (k === legs.length - 1 && i1 !== null) b = i1; for (let i = a; d > 0 ? i <= b : i >= b; i += d) P.push([e.X[i], e.Z[i], e.Y[i], e.hw]); const next = legs[k + 1] ?? (close ? legs[0] : null); if (next) P.push(...bend(L, next)); }); return P;
}
// The legs between junctions given by name.
export const legs = (map, names) => names.slice(1).map((n, i) => { const w = outs(map.node[names[i]]).find((o) => o.to === map.node[n]); if (!w) throw new Error(`no road ${names[i]} to ${n}`); return { e: w.e, d: w.d }; });
// The same points every two metres, with the corners taken off.
export function smoothed(P, close, gap = 2, soft = 5) {
  const Q = close ? [...P, P[0]] : P, cum = [0]; for (let i = 1; i < Q.length; i++) cum.push(cum[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1])); const L = cum.at(-1), n = Math.max(8, Math.round(L / gap)), out = []; let j = 0; for (let i = 0; i < (close ? n : n + 1); i++) { const s = L * i / n; while (j < Q.length - 2 && cum[j + 1] < s) j++; const f = (s - cum[j]) / (cum[j + 1] - cum[j] || 1); out.push(Q[j].map((v, x) => lerp(v, Q[j + 1][x], f))); }
  const m = out.length; for (let p = 0; p < soft; p++) { const o = out.map((v) => [...v]); for (let i = close ? 0 : 1; i < (close ? m : m - 1); i++) for (const x of [0, 1, 2]) out[i][x] = (o[(i + m - 1) % m][x] + 2 * o[i][x] + o[(i + 1) % m][x]) / 4; } return out;
}
// A road race course. Open ones run on past both ends, so nobody brakes for a line on the ground.
export function course(map, names, { close = false, grip = 1, margin = 0.6 } = {}) {
  const L = legs(map, names), P = smoothed(points(L, null, null, close), close).map(([x, z, y, w]) => [x, z, y, w - margin]); let lead = 0; if (!close) { lead = 40; const far = (a, b) => Array.from({ length: lead }, (_, i) => a.map((v, x) => (x < 3 ? v + (a[x] - b[x]) * (i + 1) : v))); P.unshift(...far(P[0], P[1]).reverse()); P.push(...far(P.at(-1), P.at(-2))); }
  const t = new Track({ id: 'way', points: P, ends: !close, grip }); t.lead = lead; return t;
}
