// What a crash looks like: a bent body, scraped paint, cracked glass, dead lamps, and parts that hang loose or come off.
// The numbers come from the soft body in soft.js; the bending itself happens on the graphics chip (see BENT in carmesh.js).
import * as THREE from '../vendor/three.module.min.js';
import { SCALE, bendy, skins } from './carmesh.js';
import { ZONE } from './frame.js';
import { back } from './soft.js';
import { bay } from './bay.js';
import { clamp, lerp } from './util.js';

export const BONNET = 1, BOOT = 2, FRONT = 3, REAR = 4, DOOR_L = 5, DOOR_R = 6, MIRROR_L = 7, MIRROR_R = 8, WING = 9;
const half = THREE.DataUtils.toHalfFloat, V3 = THREE.Vector3;

// ---------- the grid of shifts ----------
// Weights that carry the movement of the skeleton's points over to a regular grid round the car. Worked out once per car.
function gridOf(F, H) {
  if (F.grid) return F.grid; const N = F.hi ? [11, 9, 30] : [7, 6, 18], lo = [-F.W2 - 0.3, -0.12, F.zB - 0.35], up = [F.W2 + 0.3, H + 0.5, F.zF + 0.35], cell = N.map((n, k) => (up[k] - lo[k]) / (n - 1)), K = 10, n = N[0] * N[1] * N[2], idx = new Uint16Array(n * K), wt = new Float32Array(n * K), sh = new Float32Array(n * K), pts = []; for (let i = 0; i < F.n; i++) if (F.zone[i] < ZONE.engine) pts.push(i);
  const d2 = new Float64Array(pts.length), best = new Int32Array(K);
  for (let z = 0, g = 0; z < N[2]; z++) for (let y = 0; y < N[1]; y++) for (let x = 0; x < N[0]; x++, g++) {
    const gx = lo[0] + x * cell[0], gy = lo[1] + y * cell[1], gz = lo[2] + z * cell[2]; let c = 0;
    for (let j = 0; j < pts.length; j++) { const i = pts[j] * 3, d = (F.P[i] - gx) ** 2 + (F.P[i + 1] - gy) ** 2 + (F.P[i + 2] - gz) ** 2; d2[j] = d; let k = K - 1; if (c < K) k = c++; else if (d >= d2[best[k]]) continue; while (k > 0 && d2[best[k - 1]] > d) { best[k] = best[k - 1]; k--; } best[k] = j; }
    // a local straight-line fit, so that turning and shearing carry over exactly; far from the skeleton it fades to a plain average
    let s = 0, sx = 0, sy = 0, sz = 0, xx = 0, yy = 0, zz = 0, xy = 0, xz = 0, yz = 0; const w = [], D = []; for (let k = 0; k < K; k++) { const i = pts[best[k]] * 3, a = F.P[i] - gx, b = F.P[i + 1] - gy, e = F.P[i + 2] - gz, q = 1 / (d2[best[k]] + 0.012) ** 2; w.push(q); D.push([a, b, e]); s += q; sx += q * a; sy += q * b; sz += q * e; xx += q * a * a; yy += q * b * b; zz += q * e * e; xy += q * a * b; xz += q * a * e; yz += q * b * e; } const r = s * 0.02;
    const c4 = solve4([[s, sx, sy, sz], [sx, xx + r, xy, xz], [sy, xy, yy + r, yz], [sz, xz, yz, zz + r]]); let m = 0; const f = w.map((q, k) => q * (c4[0] + c4[1] * D[k][0] + c4[2] * D[k][1] + c4[3] * D[k][2])); for (const v of f) m = Math.max(m, Math.abs(v)); for (let k = 0; k < K; k++) { idx[g * K + k] = pts[best[k]]; sh[g * K + k] = w[k] / s; wt[g * K + k] = m > 1.4 ? w[k] / s : f[k]; }
  }
  return F.grid = { N, lo, cell, K, n, idx, wt, sh };
}
function solve4(m) { const a = m.map((r, i) => [...r, i ? 0 : 1]); for (let c = 0; c < 4; c++) { let p = c; for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r; [a[c], a[p]] = [a[p], a[c]]; const d = a[c][c] || 1e-12; for (let r = 0; r < 4; r++) if (r !== c) { const f = a[r][c] / d; for (let k = c; k < 5; k++) a[r][k] -= f * a[c][k]; } } return [0, 1, 2, 3].map((i) => a[i][4] / (a[i][i] || 1e-12)); }

// ---------- loose parts ----------
// Where bonnet, lids, bumpers, doors and mirrors begin and end on this car. s: metres from the nose.
function regions(view, F) {
  if (F.reg) return F.reg; const { def, d, pr } = view, zF = F.zF, L = def.L, arch = def.arch ?? [def.tyre.rF + 0.035, def.tyre.rR + 0.035], sA = def.FO, sB = def.FO + def.WB, lampY = (kind, end) => { let lo = 9, n = 0; for (const g of [d.geo.detail, d.geo.lens]) { if (!g) continue; const p = g.attributes.position, m = g.attributes.aM.array, ys = []; for (let i = 0; i < p.count; i++) if (m[i * 4 + 2] === kind && p.getZ(i) * end > 0 && Math.abs(p.getX(i)) * SCALE > 0.35) ys.push(p.getY(i) * SCALE); if (ys.length > 8) { ys.sort((a, b) => a - b); lo = Math.min(lo, ys[Math.floor(ys.length * 0.08)]); n += ys.length; } } return n ? lo : 0.56; };
  const hood = def.hood, h0 = hood[0][0], h1 = Math.max(...hood.map((p) => p[0])), ya = pr.topAt(h0 + 0.12, 0.3) - 0.13, yb = pr.topAt(h1 - 0.25, 0.3) - 0.13, k = (yb - ya) / (h1 - h0 - 0.37), belt = F.P[F.ring[Math.min(F.NR - 2, F.S.findIndex((s) => s > F.sW + 0.3))][F.C + 1] * 3 + 1], xb = Math.abs(F.P[F.ring[Math.min(F.NR - 2, F.S.findIndex((s) => s > F.sW + 0.3))][F.C + 1] * 3]);
  const d0 = Math.max(sA + arch[0] + 0.13, def.ws[0] - 0.1), d1 = Math.min(d0 + 1.22, sB - arch[1] - 0.05), b0 = def.rw[1] + 0.02, b1 = L - 0.12, bootOk = b1 - b0 > 0.22, by = bootOk ? Math.min(pr.topAt(b0 + 0.06, 0.2), pr.topAt(b1 - 0.1, 0.2)) - 0.12 : 9;
  const hd = []; for (let i = 0; i < 12; i++) hd.push(hood[Math.min(i, hood.length - 1)]);
  const R = { rg: [[xb + 0.045, belt - 0.06, def.ws[0] - 0.15, def.ws[1] + 0.35], [sA - arch[0] - 0.03, clamp(lampY(1, 1) - 0.015, 0.36, 0.72), sB + arch[1] + 0.03, clamp(lampY(2, -1) - 0.015, 0.42, 0.85)], [b0, b1, F.W2 * 0.72, by], [d0, d1, F.floor + 0.13, belt + 0.01], [ya - k * (h0 + 0.12), h1 + 0.02, k, zF]], hd, gz: [def.ws[1] + 0.14, def.rw[0] - 0.14], hinge: { 1: [0, pr.topAt(h1 - 0.12, 0.3) - 0.02, zF - h1 + 0.1], 2: [0, by + 0.12, zF - b0], 5: [F.W2 - 0.12, 0, zF - d0], 6: [-F.W2 + 0.12, 0, zF - d0] }, d0, d1, h0, h1 };
  R.at = (x, y, z, wing, pad = 0) => { if (wing) return WING; const s = zF - z, a = Math.abs(x), g = R.rg; if (a > g[0][0] - pad && y > g[0][1] - pad && s > g[0][2] - pad && s < g[0][3] + pad) return x > 0 ? 7 : 8; if (s < g[1][0] + pad && y < g[1][1] + pad) return 3; if (s > g[1][2] - pad && y < g[1][3] + pad) return 4; if (s > g[2][0] - pad && s < g[2][1] + pad && a < g[2][2] + pad && y > g[2][3] - pad) return 2; if (s < g[4][1] + pad && y > g[4][0] + g[4][2] * s - pad) { let c = false; for (let i = 0, j = 11; i < 12; j = i++) if ((hd[i][1] > a) !== (hd[j][1] > a) && s < (hd[j][0] - hd[i][0]) * (a - hd[i][1]) / (hd[j][1] - hd[i][1] + 1e-5) + hd[i][0]) c = !c; if (c) return 1; } if (s > g[3][0] - pad && s < g[3][1] + pad && y > g[3][2] - pad && y < g[3][3] + pad && a > 0.55 - pad) return x > 0 ? 5 : 6; return 0; };
  // the same with some room round it, for picking triangles: is the point in or near part k?
  R.near = (k, x, y, z, wing) => { if (k === WING || wing) return k === WING && !!wing; const s = zF - z, a = Math.abs(x), g = R.rg, p = 0.1; switch (k) { case 1: return s > h0 - p && s < h1 + p && a < F.W2 * 0.95 && y > g[4][0] + g[4][2] * s - p; case 2: return s > g[2][0] - p && s < g[2][1] + p && a < g[2][2] + p && y > g[2][3] - p; case 3: return s < g[1][0] + p && y < g[1][1] + p; case 4: return s > g[1][2] - p && y < g[1][3] + p; case 5: case 6: return (k === 5 ? x > 0.45 : x < -0.45) && s > g[3][0] - p && s < g[3][1] + p && y > g[3][2] - p && y < g[3][3] + p; default: return (k === 7 ? x > 0 : x < 0) && a > g[0][0] - p && y > g[0][1] - p && s > g[0][2] - p && s < g[0][3] + p; } };
  return F.reg = R;
}

// How far every knot of the grid has moved along with the skeleton, and how hard the metal round it has been worked.
export class Shifts {
  constructor(F, H) { this.F = F; const G = (this.G = gridOf(F, H)); this.shift = new Float32Array(G.n * 4); this.Q = new Float64Array(F.n * 3); this.dm = new Float32Array(F.n); this.worst = 0; }
  carry(soft) {
    const { F, G, Q, dm, shift } = this, { idx, wt, sh, K, n } = G, P0 = soft.P0, o = [0, 0, 0], X = soft.X, live = soft.on; for (let i = 0; i < F.n; i++) { const j = i * 3; if (live) { back(soft.q, X[j] - soft.t[0], X[j + 1] - soft.t[1], X[j + 2] - soft.t[2], o); Q[j] = o[0] - P0[j]; Q[j + 1] = o[1] - P0[j + 1]; Q[j + 2] = o[2] - P0[j + 2]; } else { Q[j] = soft.P[j] - P0[j]; Q[j + 1] = soft.P[j + 1] - P0[j + 1]; Q[j + 2] = soft.P[j + 2] - P0[j + 2]; } dm[i] = Math.min(1, soft.S[i] / 0.3); }
    let top = 0; for (let g = 0; g < n; g++) { let x = 0, y = 0, z = 0, w = 0; for (let k = g * K, e = k + K; k < e; k++) { const i = idx[k], j = i * 3, f = wt[k]; x += Q[j] * f; y += Q[j + 1] * f; z += Q[j + 2] * f; w += dm[i] * sh[k]; } const q = g * 4; shift[q] = x; shift[q + 1] = y; shift[q + 2] = z; shift[q + 3] = w; if (w > top) top = w; } this.worst = top; return top;
  }
  // The shift at any point of the car.
  at(x, y, z, o = [0, 0, 0, 0]) {
    const { N, lo, cell } = this.G, S = this.shift, u = clamp((x - lo[0]) / cell[0], 0, N[0] - 1.001), v = clamp((y - lo[1]) / cell[1], 0, N[1] - 1.001), w = clamp((z - lo[2]) / cell[2], 0, N[2] - 1.001), i = u | 0, j = v | 0, k = w | 0, a = u - i, b = v - j, c = w - k; o[0] = o[1] = o[2] = o[3] = 0; for (let q = 0; q < 8; q++) { const g = (((k + (q >> 2)) * N[1] + j + ((q >> 1) & 1)) * N[0] + i + (q & 1)) * 4, f = (q & 1 ? a : 1 - a) * (q & 2 ? b : 1 - b) * (q & 4 ? c : 1 - c); o[0] += S[g] * f; o[1] += S[g + 1] * f; o[2] += S[g + 2] * f; o[3] += S[g + 3] * f; } return o;
  }
}

// ---------- one car's damage on screen ----------
export class Wreck extends Shifts {
  constructor(view, F) {
    super(F, view.def.H); this.view = view; const G = this.G, R = this.R = regions(view, F), [a, b, c] = G.N, tex = (data, type, f) => { const t = new THREE.Data3DTexture(data, a, b, c); t.format = THREE.RGBAFormat; t.type = type; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 4; t.generateMipmaps = false; t.needsUpdate = true; void f; return t; };
    this.lat = tex(new Uint16Array(G.n * 4), THREE.HalfFloatType); this.scf = tex(new Uint8Array(G.n * 4), THREE.UnsignedByteType); this.on = false; this.loose = new Map(); this.gone = 0; this.panes = [0, 0, 0, 0]; this.lit = [1, 1, 1, 1];
    const v = (x, y, z, w) => new THREE.Vector4(x, y, z, w), x = this.x = { uLat: { value: this.lat }, uScf: { value: this.scf }, uLo: { value: new V3(...G.lo.map((q, k) => q - G.cell[k] / 2)) }, uLs: { value: new V3(...G.cell.map((q, k) => 1 / (q * G.N[k]))) }, uRg: { value: R.rg.map((q) => v(...q)) }, uHd: { value: R.hd.map((q) => new THREE.Vector2(...q)) }, uGone: { value: 0 }, uOnly: { value: 0 }, uGz: { value: new THREE.Vector2(...R.gz) }, uPn: { value: v(0, 0, 0, 0) }, uPc: { value: [0, 1, 2, 3].map(() => new V3()) }, uLit: { value: v(1, 1, 1, 1) } };
    this.u = { ...view.skins.u, ...x }; this.mats = this.dress(this.u);
    if (!view.opt.small || F.hi) { const m = this.bay = new THREE.Mesh(F.bay ??= bay(view.def, view.pr, F), this.mats.guts); m.name = 'bay'; m.userData.shared = true; m.visible = false; view.body.add(m); }
  }
  // A set of materials for the bent body, or for one part of it.
  dress(u) {
    const { view } = this, S = skins(view.d, view.def, view.opt.cheap, u), M = view.mats, out = { under: S.under }; for (const k of ['detail', 'inner', 'glass', 'lens', 'skin', 'depth']) { const m = S[k], o = M[k]; for (const p of ['roughness', 'metalness', 'clearcoat', 'clearcoatRoughness', 'envMapIntensity', 'opacity', 'sheen', 'sheenRoughness']) if (o[p] !== undefined) m[p] = o[p]; if (o.color) m.color.copy(o.color); if (o.sheenColor) m.sheenColor.copy(o.sheenColor); if (o.map) m.map = o.map; out[k] = m; }
    for (const k of ['paint', 'trim', 'chrome', 'plate']) for (const w of [0, 1]) out[k + (w || '')] = bendy(M[k], { ...u, uWgP: { value: w } }, k + (view.opt.cheap ? 'c' : '')); out.guts = bendy(M.trim, { ...u, uWgP: { value: 0 }, uGone: { value: 0 } }, 'trim' + (view.opt.cheap ? 'c' : '')); out.guts.roughness = 0.55; return out;
  }
  // Swaps the whole car over to its bent version, or back.
  show(on) {
    if (on === this.on) return; this.on = on; const skin = this.view.body.children.find((m) => m.name === 'skin'); if (on && skin) { const b = this.back = new THREE.Mesh(skin.geometry, this.mats.under); b.name = 'under'; b.scale.copy(skin.scale); b.userData.shared = true; this.view.body.add(b); } else { this.back?.removeFromParent(); this.back = null; } if (this.bay && !on) this.bay.visible = false; const { view, mats } = this, to = (m) => { if (on) { m.userData.own ??= m.material; m.material = mats[(m.name === 'core' || m.name === 'man' ? 'trim' : m.name) + (m.userData.wing ? '1' : '')] ?? m.material; if (m.customDepthMaterial) { m.userData.dep ??= m.customDepthMaterial; m.customDepthMaterial = mats.depth; } } else { if (m.userData.own) m.material = m.userData.own; if (m.userData.dep) m.customDepthMaterial = m.userData.dep; } };
    for (const m of view.body.children) if (m.isMesh && !['shade', 'bay', 'under'].includes(m.name)) to(m); for (const m of view.bolts.children) to(m);
  }
  // Moves the grid along with the skeleton, for the graphics chip as well.
  update(soft) { const top = this.carry(soft), { shift: S } = this, D = this.lat.image.data; for (let q = 0; q < S.length; q += 4) { D[q] = half(clamp(S[q], -9, 9)); D[q + 1] = half(clamp(S[q + 1], -9, 9)); D[q + 2] = half(clamp(S[q + 2], -9, 9)); D[q + 3] = half(S[q + 3]); } this.lat.needsUpdate = true; if (this.bay) this.bay.visible = this.on && (this.gone > 0 || top > 0.35); return top; }
  // Scrapes the paint round a point of the unbent car.
  scrape(x, y, z, amount, r = 0.24) {
    const { N, lo, cell } = this.G, D = this.scf.image.data, a = [x, y, z].map((v, k) => Math.max(0, Math.ceil((v - r - lo[k]) / cell[k]))), b = [x, y, z].map((v, k) => Math.min(N[k] - 1, Math.floor((v + r - lo[k]) / cell[k]))); let any = false;
    const put = (i, j, k, w) => { const g = ((k * N[1] + j) * N[0] + i) * 4, v = Math.min(255, D[g] + w * 255 * amount); if (v > D[g] + 0.5) { D[g] = v; any = true; } }; for (let k = a[2]; k <= b[2]; k++) for (let j = a[1]; j <= b[1]; j++) for (let i = a[0]; i <= b[0]; i++) { const d = Math.hypot(lo[0] + i * cell[0] - x, lo[1] + j * cell[1] - y, lo[2] + k * cell[2] - z) / r; if (d < 1) put(i, j, k, 1 - d * d); }
    // always reaches at least the nearest point of the grid
    const c = [x, y, z].map((v, k) => clamp(Math.round((v - lo[k]) / cell[k]), 0, N[k] - 1)); put(c[0], c[1], c[2], 0.7); if (any) this.scf.needsUpdate = true;
  }
  crack(pane, amount, x, y, z) { const u = this.x; if (amount <= this.panes[pane]) return false; if (this.panes[pane] === 0) u.uPc.value[pane].set(x, y, z); this.panes[pane] = amount; u.uPn.value.setComponent(pane, amount); return true; }
  lampOut(k) { if (!this.lit[k]) return false; this.lit[k] = 0; this.x.uLit.value.setComponent(k, 0); return true; }

  // ---------- parts ----------
  // Cuts part k out of the body as things of its own, sharing the car's points. It keeps the dents it has now.
  part(k) {
    const { view, R } = this, frozen = this.lat.clone(); frozen.image = { ...this.lat.image, data: this.lat.image.data.slice() }; frozen.needsUpdate = true; const u = { ...this.u, uOnly: { value: k }, uGone: { value: 0 }, uLat: { value: frozen } }, mats = this.dress(u), g = new THREE.Group(), box = new THREE.Box3(), p = new V3(), s = [0, 0, 0, 0]; let n = 0;
    const take = (m, scale, wing) => {
      const geo = m.geometry, P = geo.attributes.position, A = geo.attributes.aM?.array, I = geo.index, cnt = I ? I.count : P.count, keep = [], ok = new Int8Array(P.count).fill(-1), test = (i) => { if (ok[i] < 0) { const x = P.getX(i) * scale, y = P.getY(i) * scale, z = P.getZ(i) * scale, w = wing || (A && scale !== 1 && A[i * 4 + 3] > 127); ok[i] = R.near(k, x, y, z, w) ? 1 : 0; if (ok[i] && R.at(x, y, z, w) === k) { this.at(x, y, z, s); box.expandByPoint(p.set(x + s[0], y + s[1], z + s[2])); } } return ok[i]; };
      for (let t = 0; t < cnt; t += 3) { const a = I ? I.getX(t) : t, b = I ? I.getX(t + 1) : t + 1, c = I ? I.getX(t + 2) : t + 2; if (test(a) + test(b) + test(c)) keep.push(a, b, c); } if (!keep.length) return; const q = new THREE.BufferGeometry(); for (const [key, at] of Object.entries(geo.attributes)) q.setAttribute(key, at); q.setIndex(P.count < 65536 ? new THREE.Uint16BufferAttribute(keep, 1) : new THREE.Uint32BufferAttribute(keep, 1)); q.boundingSphere = new THREE.Sphere(new V3(), 6); const o = new THREE.Mesh(q, mats[m.name + (wing ? '1' : '')] ?? mats.trim); o.scale.setScalar(scale); o.name = m.name; o.castShadow = m.castShadow; if (m.name === 'skin' || m.name === 'detail') o.customDepthMaterial = mats.depth; o.renderOrder = m.renderOrder; g.add(o); n += keep.length / 3; if (m.name === 'skin') { const b = new THREE.Mesh(q, mats.under); b.scale.copy(o.scale); g.add(b); }
    };
    for (const m of view.body.children) if (['skin', 'detail', 'lens'].includes(m.name)) take(m, SCALE, false); for (const m of view.bolts.children) if (m.name !== 'core' && m.name !== 'man') take(m, 1, !!m.userData.wing); if (!n || box.isEmpty()) { frozen.dispose(); for (const m of Object.values(mats)) m.dispose(); return null; }
    const mid = box.getCenter(new V3()), size = box.getSize(new V3()); return { k, g, mats, tex: frozen, mid, size, free: () => { g.removeFromParent(); for (const o of g.children) { const q = o.geometry; q.setIndex(null); for (const a of Object.keys(q.attributes)) q.deleteAttribute(a); q.dispose(); } for (const m of Object.values(mats)) m.dispose(); frozen.dispose(); } };
  }
  hide(k) { if (this.bay) this.bay.visible = this.on; this.gone |= 1 << k; this.x.uGone.value = this.gone; }
  mend() { this.shift.fill(0); this.lat.image.data.fill(0); this.scf.image.data.fill(0); this.lat.needsUpdate = this.scf.needsUpdate = true; this.gone = 0; this.x.uGone.value = 0; this.panes.fill(0); this.x.uPn.value.set(0, 0, 0, 0); this.lit.fill(1); this.x.uLit.value.set(1, 1, 1, 1); this.show(false); }
  dispose() { this.bay?.removeFromParent(); this.lat.dispose(); this.scf.dispose(); for (const m of Object.values(this.mats)) m.dispose(); }
}
export { lerp, gridOf };
