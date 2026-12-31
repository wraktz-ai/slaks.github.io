// The web game's answer for a set of drives: node drive.mjs > file.json
const W = '/../../../full-lock/js/'; const u = (f) => new URL('../../../full-lock/js/' + f, import.meta.url);
const { Car, DT, collide, hitBlock, block, stats, partPrice, PARTS } = await import(u('physics.js')), { CAR, CARS } = await import(u('cars.js')); void W;
export const SETUPS = [undefined, { parts: { engine: 2, turbo: 1, tyres: 3, angle: 3, diff: 2, susp: 2, nitro: 2, gearbox: 2, brakes: 2, weight: 1, ecu: 1 }, tune: { gear: 0.3, bal: -0.4, bias: 0.2, steer: 0.8, boost: 0.9 }, kit: { wing: 'gt', front: 'split', wide: 'wide' }, stance: { camber: 3, height: 0.03 } }, { swap: '2JZ', parts: { turbo: 3 }, kit: {}, tune: {} }];
// what the driver does at time t, for drive k
export const DRIVE = [(t) => ({ steer: 0, gas: 1, brake: 0, hand: 0, nos: t > 3 ? 1 : 0 }), (t) => ({ steer: Math.sin(t * 1.3) * 0.7, gas: 0.8, brake: t % 5 > 4.2 ? 0.7 : 0, hand: 0, nos: 0 }), (t) => ({ steer: t < 2 ? 0 : t < 6 ? 0.9 : -0.8, gas: 1, brake: 0, hand: t > 2 && t < 2.4 ? 1 : 0, nos: 0 }), (t) => ({ steer: 0.4, gas: t < 3 ? 1 : 0, brake: t > 3 ? 1 : 0, hand: 0, nos: 0 })];
const out = []; const S = (c) => [c.x, c.z, c.psi, c.vx, c.vy, c.r, c.wf, c.wr, c.rpm, c.gear, c.delta, c.roll, c.pitch, c.boost, c.nos, c.slipR];
if (process.argv[1].endsWith('drive.mjs')) {
  for (const def of CARS) for (let s = 0; s < 3; s++) for (let k = 0; k < 4; k++) { const drift = k === 2 || (k === 1 && s === 1), c = new Car(def, SETUPS[s], drift, k === 3 ? { assist: 0, tcs: false, abs: false } : {}); const rows = []; for (let i = 0; i < 120 * 8; i++) { Object.assign(c.in, DRIVE[k](i / 120)); c.guide = drift ? 4 : null; c.step(); if (i % 60 === 59) rows.push(S(c)); } out.push({ id: def.id, s, k, drift, rows }); }
  const hits = []; for (let i = 0; i < 12; i++) { const a = new Car(CARS[i], {}), b = new Car(CARS[i + 9], {}); a.reset(0, 0, 0.1 * i, 20); b.reset(0.5 + i * 0.1, 3.2, 1 + i * 0.4, 8); const h = collide(a, b), w = hitBlock(a, block(1, 2, 0.4 * i, 2, 1)); const q = { lat: 5.2, tx: 0.6, tz: 0.8, k: 0.01, wl: 5.6, wr: 7 }; a.walls(q); hits.push([h, w, a.x, a.z, a.vx, a.vy, a.r, b.x, b.z, b.vx, b.vy, b.r, a.hit, q.lat]); }
  const st = CARS.map((d) => { const s = stats(d, SETUPS[1]); return [s.power, s.weight, s.top, s.zero, s.grip, s.lock, s.rating, s.brake, s.nm, s.drift, ...Object.keys(PARTS).map((k) => partPrice(d, k, 2))]; });
  console.log(JSON.stringify({ out, hits, st }));
}
