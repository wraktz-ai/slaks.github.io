// reads the packed car files of the web game (same steps as js/carmesh.js, without three.js)
import { readFileSync } from 'node:fs';
import { MeshoptDecoder as D } from '../../../full-lock/vendor/meshopt_decoder.js';
await D.ready; export const DIR = new URL('../../../full-lock/cars/', import.meta.url).pathname;
export function unpack(name) {
  const f = readFileSync(DIR + name + '.bin'), buf = f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength), n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n, raw = ([o, l]) => new Uint8Array(buf, base + o, l);
  const arr = (o, k, size, T, filter) => { const out = new Uint8Array(o.v * size); D.decodeVertexBuffer(out, o.v, size, raw(o[k]), filter); return new T(out.buffer); };
  const geo = (o) => { const I = o.v < 65536 ? new Uint16Array(o.i) : new Uint32Array(o.i); D.decodeIndexBuffer(new Uint8Array(I.buffer), o.i, I.BYTES_PER_ELEMENT, raw(o.x)); return { v: o.v, i: I, p: arr(o, 'p', 8, Int16Array), n: arr(o, 'n', 8, Int16Array, 'OCTAHEDRAL'), c: o.c ? arr(o, 'c', 4, Uint8Array) : null, m: o.m ? arr(o, 'm', 4, Uint8Array) : null, t: o.t ? arr(o, 't', 4, Uint16Array) : null }; };
  if (h.lods) return { ...h, geo: h.lods.map(geo) }; const g = {}; for (const [k, o] of Object.entries(h.lod)) g[k] = geo(o); return { ...h, geo: g, tex: h.tex ? raw(h.tex) : null };
}
