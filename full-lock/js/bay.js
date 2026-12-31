// What lies under the skin: engine, radiator, bumper beams, rails and boot. Only drawn once a car is damaged and parts of the body may be missing.
import * as THREE from '../vendor/three.module.min.js';
import { Soup } from './carbody.js';
import { ENGINES } from './physics.js';
import { clamp, lerp, rng } from './util.js';

const K = [0.012, 0.012, 0.013], IRON = [0.055, 0.056, 0.06], ALU = [0.42, 0.43, 0.45], STEEL = [0.2, 0.205, 0.215], WHITE = [0.55, 0.55, 0.5];
const COVER = { '4AGE': [0.35, 0.02, 0.02], SR20: [0.3, 0.03, 0.03], '13B': [0.1, 0.1, 0.11], S54: [0.02, 0.02, 0.022], '2JZ': [0.03, 0.03, 0.034], RB26: [0.32, 0.03, 0.03], COYOTE: [0.02, 0.05, 0.2], HEMI: [0.4, 0.09, 0.01], V10: [0.04, 0.04, 0.045], V12: [0.5, 0.5, 0.5], F120: [0.45, 0.02, 0.02], F136: [0.45, 0.02, 0.02], M158: [0.03, 0.03, 0.03], B16B: [0.42, 0.03, 0.03], '4G63': [0.4, 0.05, 0.03], VR38: [0.34, 0.03, 0.03], F2L: [0.4, 0.4, 0.4], LT1: [0.42, 0.12, 0.01], C30A: [0.35, 0.35, 0.35], F113: [0.45, 0.02, 0.02], L24: [0.3, 0.3, 0.3], S14: [0.35, 0.35, 0.35] };

// F: the crash skeleton, for the car's measures. Everything is built in the car's own frame, like the bolt-on parts.
export function bay(def, pr, F) {
  const S = new Soup(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), put = (g, c, x, y, z, rx = 0, ry = 0, rz = 0) => { E.set(rx, ry, rz); M.compose(new THREE.Vector3(x, y, z), Q.setFromEuler(E), new THREE.Vector3(1, 1, 1)); S.add(g, c, M); }, box = (w, h, d, c, x, y, z, rx, ry, rz) => put(new THREE.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz), rod = (r, l, c, x, y, z, rx, ry, rz, n = 10) => put(new THREE.CylinderGeometry(r, r, l, n), c, x, y, z, rx, ry, rz), both = (f) => { f(1); f(-1); };
  const zF = pr.zF, L = def.L, W = F.W2, fl = F.floor, body = [0.085, 0.088, 0.092], // bare primer, whatever the car is painted
     roof = (s, x = 0) => pr.topAt(clamp(s, 0.15, L - 0.12), x) - 0.07, r = rng(def.id.length * 7 + def.L * 100);
  // ---------- ahead of the cabin ----------
  const sw = F.sW - 0.04, nose = zF - Math.max(...[0, 0.3].map((x) => pr.nose(x, 0.45))) + 0.17, beamY = clamp(fl + 0.28, 0.38, 0.6), front = !F.mid;
  box(W * 1.3, 0.1, 0.05, ALU, 0, beamY, zF - nose - 0.04); both((s) => box(W * 0.2, 0.1, 0.05, ALU, s * W * 0.72, beamY, zF - nose - 0.08, 0, s * 0.4)); both((s) => box(0.09, 0.12, sw - nose - 0.1, IRON, s * 0.46, beamY - 0.02, zF - (sw + nose) / 2)); box(W * 1.24, 0.025, sw - nose - 0.12, K, 0, fl + 0.03, zF - (sw + nose) / 2 - 0.06); box(W * 1.7, clamp(roof(sw) - fl, 0.2, 1), 0.03, body, 0, (roof(sw) + fl) / 2, zF - sw);
  both((s) => { // inner wings and spring towers
    const a = nose + 0.32, hgt = (q) => clamp(roof(q, W * 0.62) - 0.06, beamY + 0.05, 1.2); for (let i = 0; i < 3; i++) { const q = lerp(a, sw, (i + 0.5) / 3), h = hgt(q) - beamY; box(0.02, h, (sw - a) / 3, body, s * W * 0.64, beamY + h / 2, zF - q); } const t = hgt(def.FO) - 0.03; rod(0.11, 0.05, IRON, s * W * 0.56, t, zF - def.FO); rod(0.04, 0.06, STEEL, s * W * 0.56, t + 0.03, zF - def.FO);
  });
  if (front) {
    const rh = clamp(roof(nose + 0.24) - fl - 0.1, 0.28, 0.5), rz = zF - nose - 0.24; box(W * 1.02, rh, 0.045, [0.02, 0.02, 0.022], 0, fl + 0.07 + rh / 2, rz); for (let i = 0; i < 7; i++) box(W * 1.0, 0.008, 0.05, [0.12, 0.12, 0.13], 0, fl + 0.1 + rh * i / 7, rz); both((s) => box(0.05, rh, 0.06, ALU, s * W * 0.52, fl + 0.07 + rh / 2, rz)); put(new THREE.TorusGeometry(0.16, 0.012, 6, 18), K, 0.2, fl + 0.08 + rh / 2, rz - 0.06); put(new THREE.TorusGeometry(0.16, 0.012, 6, 18), K, -0.2, fl + 0.08 + rh / 2, rz - 0.06); box(W * 1.3, 0.05, 0.08, body, 0, clamp(roof(nose + 0.2) - 0.02, fl + rh + 0.05, 1.1), rz);
    motor(0, zF - def.FO - 0.1, clamp(roof(def.FO + 0.1), 0.55, 1.1), 1); // small things round the engine
    const y = (q, x) => clamp(roof(q, x) - 0.12, beamY + 0.08, 1.1); { const q = sw - 0.22; box(0.22, 0.17, 0.17, K, W * 0.42, y(q, 0.4) - 0.09, zF - q); box(0.23, 0.02, 0.18, [0.3, 0.02, 0.02], W * 0.42, y(q, 0.4), zF - q); rod(0.05, 0.1, WHITE, -W * 0.45, y(q, 0.4) - 0.02, zF - q); } { const q = nose + 0.55; box(0.24, 0.16, 0.26, K, -W * 0.4, y(q, 0.4) - 0.08, zF - q, 0, 0.2); rod(0.045, 0.4, K, -W * 0.2, y(q, 0.2) - 0.05, zF - q - 0.05, Math.PI / 2, 0, 0.9); box(0.12, 0.14, 0.18, WHITE, W * 0.44, y(q, 0.4) - 0.09, zF - q); }
  } else { const a = nose + 0.4, w = W * 1.05, h = clamp(roof((a + sw) / 2) - fl - 0.12, 0.2, 0.55); box(w, 0.02, sw - a, K, 0, fl + 0.12, zF - (a + sw) / 2); both((s) => box(0.02, h, sw - a, K, s * w / 2, fl + 0.12 + h / 2, zF - (a + sw) / 2)); box(w, h, 0.02, K, 0, fl + 0.12 + h / 2, zF - a); box(0.3, 0.12, 0.2, IRON, 0.2, fl + 0.2, zF - sw + 0.2); box(W * 0.9, 0.3, 0.05, [0.02, 0.02, 0.022], 0, fl + 0.24, zF - nose - 0.2); }
  // ---------- behind it ----------
  const sr = F.sR + 0.1, tail = L - (Math.min(...[0, 0.3].map((x) => pr.tail(x, 0.5))) - (zF - L)) - 0.16, ty = clamp(fl + 0.36, 0.42, 0.72); box(W * 1.3, 0.1, 0.05, ALU, 0, ty, zF - tail + 0.02); both((s) => box(0.09, 0.12, tail - sr - 0.05, IRON, s * 0.46, ty - 0.03, zF - (sr + tail) / 2)); box(W * 1.2, 0.025, tail - sr - 0.05, K, 0, fl + 0.05, zF - (sr + tail) / 2);
  { const h = clamp(roof(tail - 0.12) - fl - 0.1, 0.2, 0.75); box(W * 1.34, h, 0.02, body, 0, fl + 0.08 + h / 2, zF - tail + 0.12); }
  if (F.mid) motor(0, zF - (F.tailE ? def.FO + def.WB + 0.3 : def.FO + def.WB - 0.4), clamp(roof(F.tailE ? def.FO + def.WB + 0.3 : def.FO + def.WB - 0.4) - 0.04, 0.55, 1.1), -1); else { const h = clamp(roof((sr + tail) / 2) - fl - 0.3, 0.12, 0.5); box(W * 1.3, 0.03, tail - sr - 0.1, K, 0, fl + 0.26, zF - (sr + tail) / 2); both((s) => box(0.02, h, tail - sr - 0.1, K, s * W * 0.64, fl + 0.26 + h / 2, zF - (sr + tail) / 2)); }
  rod(0.1, 0.55, ALU, 0, fl + 0.12, zF - tail + 0.3, 0, 0, Math.PI / 2, 12); for (const e of def.exhaust ?? []) if (e.length < 4) rod(e[2] * 0.8, 0.3, ALU, e[0] * 0.8, fl + 0.12, zF - tail + 0.2, Math.PI / 2, 0, 0, 8);
  return S.geometry();

  // An engine with its top at height t; way: which way its belts point.
  function motor(x, z, t, way) {
    const eng = def.spec.engine, col = COVER[eng] ?? [0.05, 0.05, 0.055], kind = ENGINES[eng].name, vee = /\bV\d|W1|Flat/.test(kind), len = /V12|W1|Flat T/.test(kind) ? 0.66 : 0.54, y0 = fl + 0.1, h = Math.max(0.24, t - y0 - 0.06); box(0.36, h * 0.72, len, IRON, x, y0 + h * 0.36, z); box(0.3, 0.1, len * 0.9, STEEL, x, y0 + 0.02, z);
    if (vee) both((s) => { box(0.17, 0.11, len * 0.96, col, x + s * 0.17, y0 + h * 0.86, z, 0, 0, -s * 0.5); for (let i = 0; i < 4; i++) rod(0.018, 0.2, STEEL, x + s * 0.3, y0 + h * 0.6, z + (i - 1.5) * len * 0.22, 0, 0, s * 1.1, 6); }); else { box(0.24, 0.11, len * 0.98, col, x, y0 + h * 0.94, z); for (let i = 0; i < 6; i++) rod(0.018, 0.16, STEEL, x + 0.2, y0 + h * 0.66, z + (i - 2.5) * len * 0.16, 0, 0, 1.0, 6); }
    box(vee ? 0.2 : 0.09, 0.08, len * 0.7, ALU, vee ? x : x - 0.2, y0 + h * (vee ? 0.92 : 0.8), z); rod(0.04, 0.3, ALU, x - 0.16, y0 + h * 0.8, z + way * len * 0.4, 0, 0, 1.2, 8); rod(0.085, 0.04, IRON, x, y0 + h * 0.25, z + way * (len / 2 + 0.03), Math.PI / 2, 0, 0, 14); rod(0.05, 0.04, STEEL, x + 0.14, y0 + h * 0.55, z + way * (len / 2 + 0.03), Math.PI / 2, 0, 0, 12); rod(0.05, 0.04, STEEL, x - 0.14, y0 + h * 0.6, z + way * (len / 2 + 0.03), Math.PI / 2, 0, 0, 12); if (def.spec.engine && r() < 2) rod(0.075, 0.09, ALU, x - 0.25, y0 + h * 0.5, z + way * 0.05, 0, 0, Math.PI / 2, 12);
  }
}
