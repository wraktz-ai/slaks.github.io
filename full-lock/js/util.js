// Small maths helpers shared by every module.
export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const box = (x, a, b, f) => smooth(a - f, a + f, x) * (1 - smooth(b - f, b + f, x));
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const wrapPi = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const deg = (r) => r * 180 / Math.PI;
export const rad = (d) => d * Math.PI / 180;

// Seeded random numbers, so scenery is the same on every visit.
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Monotone cubic through [x, y] points. A truthy third element makes that point a hard corner.
export function curve(pts) {
  if (typeof pts === 'number') return () => pts;
  const n = pts.length;
  if (n === 1) return () => pts[0][1];
  const X = pts.map((p) => p[0]), Y = pts.map((p) => p[1]), d = [], mL = [], mR = [];
  for (let i = 0; i < n - 1; i++) d[i] = (Y[i + 1] - Y[i]) / (X[i + 1] - X[i]);
  for (let i = 0; i < n; i++) {
    if (i === 0) mL[i] = mR[i] = d[0];
    else if (i === n - 1) mL[i] = mR[i] = d[n - 2];
    else if (pts[i][2]) { mL[i] = d[i - 1]; mR[i] = d[i]; }
    else {
      const a = d[i - 1], b = d[i];
      if (a * b <= 0) mL[i] = mR[i] = 0;
      else {
        const h0 = X[i] - X[i - 1], h1 = X[i + 1] - X[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
        mL[i] = mR[i] = (w1 + w2) / (w1 / a + w2 / b);
      }
    }
  }
  return (x) => {
    if (x <= X[0]) return Y[0];
    if (x >= X[n - 1]) return Y[n - 1];
    let i = 0; while (x > X[i + 1]) i++;
    const h = X[i + 1] - X[i], t = (x - X[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * Y[i] + (t3 - 2 * t2 + t) * h * mR[i] + (-2 * t3 + 3 * t2) * Y[i + 1] + (t3 - t2) * h * mL[i + 1];
  };
}

export const fmt = (n) => Math.round(n).toLocaleString('en-US');
export const money = (n) => '$' + fmt(n);
export const lapTime = (t) => { if (t == null || !isFinite(t)) return '--:--.--'; const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; };
export const ordinal = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

// Colour helpers for canvas painting.
export const hex2rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
export const rgb2hex = (r, g, b) => '#' + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const p = hex2rgb(a), q = hex2rgb(b); return rgb2hex(lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)); };
export const alpha = (h, a) => { const [r, g, b] = hex2rgb(h); return `rgba(${r},${g},${b},${a})`; };
export const luma = (h) => { const [r, g, b] = hex2rgb(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
// Phone connections drop now and then, so every download gets three tries.
export const tries = async (get, n = 3) => { for (let k = 1; ; k++) { try { return await get(); } catch (e) { if (k >= n) throw e; await new Promise((r) => setTimeout(r, 450 * k * k)); } } };
export const bytes = (url) => tries(() => fetch(url).then((r) => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); }));
// Meshes. Some servers do not pass on .bin files, so a copy of the game made by tools/artifact.mjs carries them as empty WebAssembly modules with the mesh in a custom section.
const WRAP = globalThis.document?.querySelector('meta[name="mesh-files"]')?.content === 'wasm';
export const mesh = async (path) => {
  if (!WRAP) return bytes(path + '.bin'); const b = await bytes(path + '.wasm'), u = new Uint8Array(b); let p = 9; const leb = () => { let n = 0, s = 0, c; do { c = u[p++]; n |= (c & 127) << s; s += 7; } while (c & 128); return n; };
  const size = leb(), end = p + size, skip = leb(); return b.slice(p + skip, end);
};
