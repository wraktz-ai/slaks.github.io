// The crash lab: what stands where, and the tests that can be run. Used by the picture (labscene.js) and by the physics (lab.js) alike.
// Every test drives towards +z. x: the lane it is on. Lengths in metres.
import { clamp, smooth } from './util.js';

export const HIT = 60; // where things to run into stand
export const LANES = { wall: 0, pole: -20, offset: -38, jump: 24, roll: 44, side: 64, head: -58, pile: 86, drop: -80, cliff: 150 };
export const TOP = 38, EDGE = 20, WIDE = 34; // height of the cliff, where it falls away, and half its width
const STEP = [[0, 0], [7, 11], [14, 11.6], [20, 20], [28, 20.8], [35, 31], [44, 32], [56, 38], [60, 38]]; // how far it has fallen so many metres past the edge
export const cliff = (x, z) => { // height of the hill at a point, 0 where there is none
  const u = Math.abs(x - LANES.cliff); if (u > WIDE + 16 || z < -150 || z > EDGE + 66) return 0; const d = z - EDGE + Math.sin(x * 0.31) * 1.1 + Math.sin(x * 0.83 + 2) * 0.5; let f = 0; if (d > 0) for (let i = 1; i < STEP.length; i++) if (d <= STEP[i][0] || i === STEP.length - 1) { const [a, p] = STEP[i - 1], [b, q] = STEP[i]; f = p + (q - p) * clamp((d - a) / (b - a), 0, 1); break; } return (TOP - f) * (1 - smooth(WIDE, WIDE + 16, u)) * smooth(-150, -112, z);
};
// Solid things. box: middle, half length along z, half width along x, height. post: middle and radius. wedge: rises along +z from its foot.
export const SOLID = [
  { k: 'box', x: LANES.wall, z: HIT + 1, hl: 1, hw: 5, h: 1.7 }, { k: 'post', x: LANES.pole, z: HIT + 0.2, r: 0.17, h: 5.2 }, { k: 'box', x: LANES.offset + 1.1, z: HIT + 0.9, hl: 0.9, hw: 1.0, h: 1.5 },
  { k: 'wedge', x: LANES.jump, z: 22, len: 15, hw: 2.6, h: 2.7 }, { k: 'wedge', x: LANES.roll + 1.0, z: 26, len: 9, hw: 0.55, h: 1.25 },
];
// Cars that stand about: [make up of the test]: lane offset, z, heading.
export const TESTS = {
  wall: { name: 'Wall', note: 'Head-on into 60 tons of concrete', v: 80, gap: 22 },
  pole: { name: 'Pole', note: 'A steel post, 34 cm thick', v: 60, gap: 22 },
  offset: { name: 'Offset', note: 'Only half the front takes the blow', v: 64, gap: 22 },
  side: { name: 'Side hit', note: 'Into the doors of another car', v: 70, gap: 22, cars: [[0, HIT + 0.9, Math.PI / 2]] },
  head: { name: 'Head-on', note: 'Two cars, one lane, same speed', v: 80, gap: 30, cars: [[0.35, HIT + 26, Math.PI, 1]], z: HIT },
  pile: { name: 'Traffic jam', note: 'Five parked cars and no brakes', v: 130, gap: 24, cars: [[-1.0, HIT + 2.2, 0.06], [1.5, HIT + 2.6, -0.1], [-0.6, HIT + 8.2, 0.02], [1.9, HIT + 8.8, 0.14], [0.4, HIT + 14.6, -0.05]] },
  jump: { name: 'Jump', note: 'Up the ramp and over a row of cars', v: 100, gap: 26, z: 20, cars: [[0, HIT - 8, Math.PI / 2], [0, HIT - 5.4, Math.PI / 2], [0, HIT - 2.8, Math.PI / 2]] },
  roll: { name: 'Barrel roll', note: 'One side goes up, the other does not', v: 90, gap: 22, z: 26 },
  drop: { name: 'Drop', note: 'Let go high above the ground', v: 0, drop: 14, max: 60 },
  cliff: { name: 'Cliff', note: 'Off the edge and down the steps', v: 60, gap: 34, z: EDGE - 4, y: TOP },
};
