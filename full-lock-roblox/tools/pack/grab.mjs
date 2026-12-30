// bolt-on parts, number plates, wheel wells and the small pictures of every car, taken from the running web game
import { open, end } from './game.mjs'; import { writeFileSync, mkdirSync } from 'node:fs'; mkdirSync('grab', { recursive: true });
const g = await open({ w: 300, h: 200, q: 'low', touch: false }), P = g.page; await g.manual();
const ids = await P.evaluate(async () => { const { CARS } = await import('./js/cars.js'); return CARS.map((c) => c.id); });
for (const id of ids) {
  const r = await P.evaluate(async (id) => {
    const { loadCar, stockSetup } = await import('./js/carview.js'), M = await import('./js/carmesh.js'), C = await import('./js/carparts.js'), { Soup, ATLAS, ppmOf } = await import('./js/carbody.js'), { CAR } = await import('./js/cars.js'); const def = CAR[id]; await loadCar(id, stockSetup(def), false);
    const d = M.body(id, false), stock = { front: 'stock', sides: 'stock', rear: 'stock', hood: 'stock', wide: 0 }, see = !!d.geo.inner;
    const b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }, soup = (S) => Object.fromEntries(Object.entries(S).filter(([, s]) => !s.empty).map(([k, s]) => [k, { p: b64(Float32Array.from(s.p)), n: b64(Float32Array.from(s.n)), c: b64(Float32Array.from(s.c)), u: b64(Float32Array.from(s.uv)) }]));
    const make = (f, wide = 0) => { const S = { paint: new Soup(), trim: new Soup(), chrome: new Soup(), plate: new Soup() }; f(S, M.outline(d, def, wide)); return soup(S); }, o = {};
    for (const [k, v] of [['front', 'lip'], ['front', 'split'], ['sides', 'skirt'], ['sides', 'blade'], ['rear', 'diff'], ['rear', 'race'], ['hood', 'scoop']]) o[`${k}_${v}`] = make((S, pr) => C.addAero(S, def, pr, { ...stock, [k]: v }));
    o.wide_bolt = make((S, pr) => C.addAero(S, def, pr, { ...stock, wide: 1.35 }), 1.35); for (const w of ['duck', 'street', 'gt', 'swan', 'mega']) o[`wing_${w}`] = make((S, pr) => C.addWing(S, def, pr, w, 0)); o.plate = make((S, pr) => C.addPlate(S, def, pr)); o.core = make((S, pr) => C.addCore(S, def, pr, see, false)); o.core_s = make((S, pr) => C.addCore(S, def, pr, false, true));
    const pr = M.outline(d, def, 0), pic = d.map ? (() => { const im = d.map.image, c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); return { w: im.width, h: im.height, d: b64(x.getImageData(0, 0, im.width, im.height).data) }; })() : null;
    return { id, parts: o, pic, see, wing: d.wing, size: d.size, lamps: d.lamps, ppm: ppmOf(def), atlas: [ATLAS.w, ATLAS.h, ATLAS.ppm], pr: { zF: pr.zF, zB: pr.zB, arch: pr.arch, cy: pr.cy } };
  }, id); writeFileSync(`grab/${id}.json`, JSON.stringify(r)); console.log(id, Object.entries(r.parts).map(([k, v]) => k + ' ' + Object.entries(v).map(([m, x]) => m[0] + Math.round(x.p.length * 0.75 / 36)).join('/')).join(', ').slice(0, 330), r.pic ? `${r.pic.w}x${r.pic.h}` : '');
}
console.log(g.errs.slice(0, 5)); await end();
