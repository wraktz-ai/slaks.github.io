// The web game's tracks, lines, lap times and drivers: node course.mjs > file.json
const u = (f) => new URL('../../../full-lock/js/' + f, import.meta.url);
const { Track, TRACKS, STRIP, MEET } = await import(u('tracks.js')), A = await import(u('ai.js')), { Car, DT } = await import(u('physics.js')), { CAR } = await import(u('cars.js'));
const out = []; const pick = (a, n) => Array.from({ length: 40 }, (_, i) => a[Math.floor(i * n / 40)]);
for (const def of [...TRACKS, STRIP, MEET]) for (const rev of [false, true]) {
  if (rev && !def.seg) continue; const t = new Track(def, rev), o = { id: def.id, rev, n: t.n, len: t.len, step: t.step, corners: t.corners.map((c) => [c.i0, c.i1, c.apex, c.dir, c.R, c.turn, c.len]), arr: ['X', 'Z', 'Y', 'TX', 'TZ', 'K', 'SL', 'WL', 'WR'].map((k) => pick(t[k], t.n)) };
  if (def.seg) { const L = A.lineFor(t), D = A.driftLine(t); o.line = [pick(L.e, t.n), pick(L.k, t.n), pick(D.e, t.n), pick(D.b, t.n), pick(D.v, t.n)]; o.lap = [A.refLap(CAR.ae86, {}, t), A.refLap(CAR.huracan, { parts: { tyres: 3, engine: 2 } }, t)];
    const c = new Car(CAR.s15, { parts: { angle: 3, engine: 2 } }, true), b = new A.DriftBot(c, t), s = t.fill({}, 0), q = {}; c.reset(s.x, s.z, Math.atan2(s.tx, s.tz), 0); const dl = A.driftLine(t); o.bot = []; for (let i = 0; i < 120 * 25; i++) { b.think(DT); t.locate(c.x, c.z, q); c.walls(q); const over = Math.abs(q.lat) - q.hw - 0.9; c.off = over > 0 && def.off < 0.9; c.surf = t.grip * (over > 0 ? def.off : 1); c.slope = q.slope * Math.cos(c.psi - Math.atan2(q.tx, q.tz)); c.guide = A.guideFor(t, dl, c, q); c.step(DT); c.hit = 0; if (i % 100 === 99) o.bot.push([c.x, c.z, c.psi, c.vx, c.vy]); }
    const x = new Car(CAR.m3, {}), T = new A.Tandem(x, t, { skill: 0.6 }); T.place(3); o.tan = []; for (let i = 0; i < 120 * 20; i++) { if (i < 1200) T.lead(DT, true); else T.chase(DT, { fi: (T.fi + 6) % t.n, lat: 1, hw: t.w }, 15, 0.4, 9); if (i % 100 === 99) o.tan.push([x.x, x.z, x.psi, x.vx, x.vy, x.delta, x.rpm]); } }
  const q = t.locate(t.X[5] + 3, t.Z[5] + 2, {}), a = t.at(77.7); o.q = [q.i, q.fi, q.lat, q.s, q.x, q.z, q.y, q.k, a.x, a.z, a.tx, a.tz, a.slope]; out.push(o);
}
console.log(JSON.stringify(out));
