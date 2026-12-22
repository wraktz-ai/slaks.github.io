// The rest area where car meets are held: where everything stands, shared by the scenery and by the driving.
// x runs from the parapet (-) to the shops (+), z along the rows of bays. Angles are headings of a car parked nose out.
const Q = Math.PI / 2, row = (row, x, a, z0, gap, n) => Array.from({ length: n }, (_, k) => ({ id: row + (k + 1), row, x, z: z0 + k * gap, a, gap }));

// The tar: square corners on the shop side, round ones (radius r) along the parapet.
export const EDGE = { x0: -29, x1: 30, z: 58, r: 12 };
export const BAY = { len: 6.3 };
// A: show row in front of the shops. B and C: both sides of the middle island. D: along the parapet.
export const BAYS = [...row('A', 26.75, -Q, -12, 3.4, 17), ...row('B', 6.35, Q, 10.2, 3.3, 11), ...row('C', -2.35, -Q, 10.2, 3.3, 11), ...row('D', -25.75, Q, -8.6, 3.4, 16)];
// Raised islands (centre and half sizes). Cars cannot cross them.
export const ISLANDS = [{ x: 2, z: 26.7, hx: 1.1, hz: 19 }, { x: 2, z: 6.5, hx: 7.4, hz: 1.25 }, { x: 2, z: 46.9, hx: 7.4, hz: 1.25 }];
export const PAD = { x: 0.5, z: -30, r: 16 };
// Where drivers roll in: both lanes, looking up the rows.
export const SPAWN = [[17, -2.5], [-13, -2.5], [12.6, -8], [-17.4, -8], [21, -9.5], [-9, -9.5], [16.4, -15.5], [-13.6, -15.5]];
// Street lights: foot x, z, head x, z, strength, height.
export const LAMPS = [
  ...[-46, -24, -2, 20, 42].flatMap((z) => [[31.3, z, 27.4, z, 6.2], [-30.1, z, -26.2, z, 6.2]]),
  ...[8.4, 26.7, 45].flatMap((z) => [[2, z, 5.6, z, 5.5], [2, z, -1.6, z, 5.5]]), [0.5, 59.3, 0.5, 55.4, 6], [0.5, -59.3, 0.5, -54.6, 8, 12],
];
// People watch from here, out of reach of the cars: [x0, z0, x1, z1, how many, facing]. Loud driving close by excites them.
export const WATCH = [[30.8, -50, 32.4, -16, 22, -Q], [30.7, -12, 33.4, 44, 26, -Q], [-30.7, -46, -31.3, -14, 12, Q], [-4.6, 6, 8.6, 7.2, 5, Math.PI], [1.4, 12, 2.6, 42, 7, null], [-4.6, 46.4, 8.6, 47.6, 4, 0]];

// How far a point is beyond the edge of the tar, and which way leads back in. Returns 0 inside.
export function beyond(x, z, n) {
  const { x0, x1, z: e, r } = EDGE;
  if (x < x0 + r && Math.abs(z) > e - r) { const cz = Math.sign(z) * (e - r), dx = x - x0 - r, dz = z - cz, d = Math.hypot(dx, dz) - r; if (d > 0) { n[0] = -dx / (d + r); n[1] = -dz / (d + r); return d; } return 0; }
  let d = 0; if (x > x1) { d = x - x1; n[0] = -1; n[1] = 0; } else if (x < x0) { d = x0 - x; n[0] = 1; n[1] = 0; } const k = Math.abs(z) - e; if (k > d) { d = k; n[0] = 0; n[1] = -Math.sign(z); } return d;
}
export const near = (x, z) => { let best = 1e9; for (const [a, b, c, d] of WATCH) { const dx = Math.max(Math.min(a, c) - x, 0, x - Math.max(a, c)), dz = Math.max(b - z, 0, z - d); best = Math.min(best, Math.hypot(dx, dz)); } return best; };
