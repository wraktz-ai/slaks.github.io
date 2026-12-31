// Only in the copy of the game that tools/artifact.mjs makes: there every folder of small pictures is one file, <folder>.wasm, with a section per picture.
import { bytes } from './util.js';

const packs = new Map(), text = new TextDecoder();
const open = async (dir) => {
  const u = new Uint8Array(await bytes(dir + '.wasm')), all = new Map(); let p = 8; const leb = () => { let n = 0, s = 0, c; do { c = u[p++]; n |= (c & 127) << s; s += 7; } while (c & 128); return n; };
  while (p < u.length) { p++; const size = leb(), end = p + size, n = leb(), name = text.decode(u.subarray(p, p + n)); all.set(name, URL.createObjectURL(new Blob([u.subarray(p + n, end)], { type: 'image/webp' }))); p = end; } return all;
};
const pack = (dir) => { let p = packs.get(dir); if (!p) { p = open(dir); packs.set(dir, p); p.catch(() => packs.delete(dir)); } return p; };
// Gives an image its source. Whoever waits for it hears about a failure the usual way.
export function still(im, src) { const [, dir, name] = /^(img\/\w+)\/([\w-]+\.webp)$/.exec(src) ?? []; if (dir) pack(dir).then((all) => { im.src = all.get(name) ?? src; }, () => im.dispatchEvent(new Event('error'))); else im.src = src; }
// The ones nearly everybody looks at come in quietly once the game is up.
setTimeout(() => { for (const d of ['img/cars', 'img/tracks']) pack(d).catch(() => {}); }, 6000);
