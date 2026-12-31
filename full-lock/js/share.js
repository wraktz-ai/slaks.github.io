// Turns liveries and whole cars into short pieces of text and back: for share codes, and for showing your car to other players.
import { CAR } from './cars.js';
import { stockSetup } from './carview.js';
import { DESIGNS, FINISHES, FONTS, SHAPES, SPONSORS, defaultLivery } from './livery.js';
import { KITS, RIMS, WINGS } from './carparts.js';
import { SWAPS, partsOf } from './physics.js';
import { clamp } from './util.js';
import { foul } from './words.js';

export const MAX = 80, copy = (o) => JSON.parse(JSON.stringify(o));
const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }, un64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const pipe = async (u, T) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(T)).arrayBuffer());
export const squash = async (o) => { const u = new TextEncoder().encode(JSON.stringify(o)); try { return 'FL1.' + b64(await pipe(u, new CompressionStream('deflate-raw'))); } catch { return 'FL0.' + b64(u); } };
// max: how long the text may be. room: how much it may unfold to.
export const unsquash = async (code, max, room = 400000) => { const m = /FL([01])\.([\w-]+)/.exec(String(code).slice(0, max * 2).replace(/\s+/g, '')); if (!m || m[2].length > max) return null; try { let u = un64(m[2]); if (m[1] === '1') u = await pipe(u, new DecompressionStream('deflate-raw')); return u.length > room ? null : JSON.parse(new TextDecoder().decode(u)); } catch { return null; } };

// ---------- liveries ----------
export const encode = (lv) => squash({ ...copy(lv), decals: lv.decals.filter((d) => d.k !== 'img').map((d) => { const e = copy(d); for (const k of ['x', 'y', 's', 'w', 'r', 'o']) if (e[k] != null) e[k] = Math.round(e[k] * 1000) / 1000; return e; }) });
export const decode = async (code) => { const L = clean(await unsquash(code, 60000)); if (L) L.decals = L.decals.filter(kind); return L; };
// Words on other people's cars have to be fit to read.
const kind = (d) => d.k !== 'text' || !foul(d.t);
// Accepts only what the painter understands, whoever wrote the code.
const has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
const hex = (c, f) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : f), num = (v, a, b, f) => (typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : f);
export function clean(o) {
  if (!o || typeof o !== 'object') return null; const d = defaultLivery(), L = { ...d, design: has(DESIGNS, o.design) ? o.design : 'none', finish: has(FINISHES, o.finish) ? o.finish : 'gloss', colors: d.colors.map((c, i) => hex(o.colors?.[i], c)), wing: hex(o.wing, null), plate: String(o.plate ?? 'FL 86').slice(0, 9), decals: [] };
  for (const s of Array.isArray(o.decals) ? o.decals.slice(0, MAX) : []) {
    if (!s || !['shape', 'spon', 'text', 'num', 'img'].includes(s.k)) continue; if ((s.k === 'shape' && !has(SHAPES, s.id)) || (s.k === 'spon' && !has(SPONSORS, s.id))) continue; if (s.k === 'img' && !/^data:image\/(png|jpeg|webp);base64,/.test(s.src ?? '')) continue; const p = ['side', 'top', 'front', 'rear', 'wing'].includes(s.p) ? s.p : 'side';
    const e = { k: s.k, id: String(s.id ?? s.k).slice(0, 20), p, x: num(s.x, -1.2, 1.2, 0.5), y: num(s.y, -1.2, 1.2, 0.4), s: num(s.s, 0.05, 3, 0.4), r: num(s.r, -9, 9, 0), w: num(s.w, 0.2, 4, 1), o: num(s.o, 0.1, 1, 1) }; if (p === 'side') e.on = [1, 2, 3].includes(s.on) ? s.on : 3; if (s.m) e.m = 1; if (s.fx) e.fx = true; const c = hex(s.c, null); if (c) e.c = c; else if (s.k !== 'spon' && s.k !== 'img') e.c = '#14151a';
    if (s.k === 'text' || s.k === 'num') { e.t = String(s.t ?? '').slice(0, s.k === 'num' ? 3 : 18); e.f = has(FONTS, s.f) ? s.f : 'race'; if (hex(s.ol, null)) e.ol = hex(s.ol); if (hex(s.bg, null)) e.bg = hex(s.bg); } if (s.k === 'img') e.src = s.src; L.decals.push(e);
  } return L;
}

// ---------- whole cars ----------
const LV = (id) => Object.keys(partsOf(CAR[id])), WEAR = ['suit', 'trim', 'helmet'], KIT = ['front', 'sides', 'rear', 'hood', 'wide'], KIND = ['shape', 'spon', 'num', 'text'], SIDE = ['side', 'top', 'front', 'rear', 'wing'], k3 = (v) => Math.round((v ?? 0) * 1000);
const small = (d) => { const a = [KIND.indexOf(d.k), d.id === d.k ? 0 : d.id, SIDE.indexOf(d.p), (d.on ?? 0) | (d.m ? 4 : 0) | (d.fx ? 8 : 0), k3(d.x), k3(d.y), k3(d.s), k3(d.r), k3(d.w ?? 1), k3(d.o ?? 1), d.c ?? 0, d.t ?? 0, d.f ?? 0, d.ol ?? 0, d.bg ?? 0]; while (a.length > 10 && !a[a.length - 1]) a.pop(); return a; };
const big = (a) => (Array.isArray(a) ? { k: KIND[a[0]], id: a[1] || KIND[a[0]], p: SIDE[a[2]], on: a[3] & 3, m: a[3] & 4, fx: a[3] & 8, x: a[4] / 1000, y: a[5] / 1000, s: a[6] / 1000, r: a[7] / 1000, w: a[8] / 1000, o: a[9] / 1000, c: a[10], t: a[11] || '', f: a[12], ol: a[13], bg: a[14] } : null);
// The text stays under max characters: the smallest stickers are left out first. Picture stickers never leave the device.
export async function packCar(id, s, max = 3000) {
  const L = s.livery, plate = foul(L.plate) ? 'FL 86' : L.plate; let D = L.decals.filter((d) => d.k !== 'img' && kind(d)); for (;;) {
    const t = await squash([id, LV(id).map((k) => s.parts[k] ?? 0).join(''), s.swap ?? 0, [...KIT.map((k) => s.kit[k]), s.kit.wing, s.kit.roof], [s.rim.style, s.rim.color], s.caliper, [s.stance.height, s.stance.camber, s.stance.offset].map(k3), s.tint, s.lamp, s.smoke, s.glow ?? 0, [L.design, L.colors, L.finish, L.wing ?? 0, plate], D.map(small), ...(s.rider ? [WEAR.map((k) => s.rider[k] ?? 0)] : [])]);
    if (t.length <= max || !D.length) return t; const by = D.map((d) => d.s * d.s * (d.w ?? 1)).sort((a, b) => a - b), cut = by[Math.floor(D.length * 0.2)]; D = D.filter((d) => d.s * d.s * (d.w ?? 1) > cut);
  }
}
// open: the car of a stranger, so words they wrote themselves are left out. bare: no stickers at all.
export async function readCar(code, open, bare) {
  const o = await unsquash(code, 9000); if (!Array.isArray(o) || !has(CAR, o[0])) return null; const def = CAR[o[0]], PT = partsOf(def), s = stockSetup(def), a = (v) => (Array.isArray(v) ? v : []), K = a(o[3]), R = a(o[4]), T = a(o[6]), P = a(o[11]);
  LV(o[0]).forEach((k, i) => { const v = +String(o[1])[i]; if (v > 0) s.parts[k] = Math.min(v, PT[k].lv.length - 1); });
  // a motorcycle has no kits or rims to choose, but a rider with leathers and a helmet
  if (def.bike) { s.rider = {}; WEAR.forEach((k, i) => { const c = hex(a(o[13])[i], null); if (c) s.rider[k] = c; }); s.rim.color = hex(R[1], s.rim.color); s.lamp = hex(o[8], s.lamp); s.smoke = hex(o[9], s.smoke); s.glow = hex(o[10], null); s.livery = clean({ design: 'none', colors: a(P[1]), finish: P[2] }); return { id: o[0], setup: s }; }
  if (has(SWAPS, o[2])) s.swap = o[2]; KIT.forEach((k, i) => { if (has(KITS[k], K[i])) s.kit[k] = K[i]; }); if (has(WINGS, K[5]) && (K[5] !== 'stock' || CAR[o[0]].stockWing)) s.kit.wing = K[5]; if (K[6] === 'carbon') s.kit.roof = 'carbon';
  if (has(RIMS, R[0])) s.rim.style = R[0]; s.rim.color = hex(R[1], s.rim.color); s.caliper = hex(o[5], s.caliper); s.stance = { height: num(T[0] / 1000, 0, 0.07, 0), camber: num(T[1] / 1000, 0, 8, 1), offset: num(T[2] / 1000, 0, 0.05, 0) }; s.tint = num(o[7], 0, 1, 0.55); s.lamp = hex(o[8], s.lamp); s.smoke = hex(o[9], s.smoke); s.glow = hex(o[10], null);
  s.livery = clean({ design: P[0], colors: a(P[1]), finish: P[2], wing: P[3], plate: String(P[4] ?? '').replace(/[^\p{L}\p{N} .-]/gu, ''), decals: a(o[12]).map(big) }); if (foul(s.livery.plate)) s.livery.plate = 'FL 86'; s.livery.decals = bare ? [] : s.livery.decals.filter((d) => d.k !== 'img' && !(open && d.k === 'text') && kind(d)); for (const d of s.livery.decals) if (d.k === 'num') d.t = d.t.replace(/[^\d]/g, ''); return { id: o[0], setup: s };
}
// Names of players: letters, digits and a few signs, short, and nothing rude.
export const cleanName = (n) => (foul(n) ? '' : String(n ?? '')).normalize('NFC').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12).toUpperCase() || 'DRIVER';
