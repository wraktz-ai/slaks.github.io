// Writes the packed meshes as text the place file can hold: base64, cut into pieces a StringValue can take.
// Run: node tools/chunk.mjs <folder with .bin files>
import { readdirSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs'; const src = process.argv[2], out = new URL('../data/cars/', import.meta.url), MAX = 180000; rmSync(out, { recursive: true, force: true }); let n = 0, t = 0;
for (const f of readdirSync(src).filter((f) => f.endsWith('.bin'))) { const s = readFileSync(`${src}/${f}`).toString('base64'), d = new URL(f.slice(0, -4).replace('.', '_') + '/', out); mkdirSync(d, { recursive: true }); for (let i = 0, k = 1; i < s.length; i += MAX, k++) { writeFileSync(new URL(`${k}.txt`, d), s.slice(i, i + MAX)); n++; } t += s.length; }
console.log(n, 'pieces', Math.round(t / 1024), 'KB');
// what the game must know before a mesh is loaded: lamps, wheel openings, rim sizes; x to the right and z backwards, in metres
import { lua } from './data.mjs'; const I = JSON.parse(readFileSync(`${src}/info.json`, 'utf8')), r = (v) => Math.round(v * 1e4) / 1e4, cars = {}, rims = {}; const { CARS } = await import(new URL('../../full-lock/js/cars.js', import.meta.url));
for (const c of CARS) { const o = I[c.id], L = o.lamps ?? {}, f = (p) => p && [r(p[0]), r(p[1]), r(-p[2])]; cars[c.id] = { head: f(L.head) ?? [c.W * 0.36, 0.62, -(o.size.hi[2] - 0.12)], tail: f(L.tail) ?? [c.W * 0.36, 0.72, -(o.size.lo[2] + 0.08)], see: !!o.see, nose: r(-o.size.hi[2]), back: r(-o.size.lo[2]), top: r(o.size.hi[1]), cy: r(o.pr.cy), wing: !!o.wing }; }
for (const [k, v] of Object.entries(I)) if (k.startsWith('rim_')) rims[k.slice(4)] = { rim: r(v.rim), wid: r(v.wid) };
writeFileSync(new URL('../src/shared/Data/CarInfo.luau', import.meta.url), `--!strict\n-- Lamps, wheel openings and rim sizes read off the car models. Made by tools/chunk.mjs.\nreturn {\n\tCARS = ${lua(cars, '\t')} :: { [string]: any },\n\tRIMS = ${lua(rims, '\t')} :: { [string]: any },\n}\n`);
