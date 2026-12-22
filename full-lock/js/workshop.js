// The workshop around the car: a photo split into an empty hall and upright cut-outs of posts and parked cars, laid over simple walls and a floor.
import * as THREE from '../vendor/three.module.min.js';
import { canvas, texture } from './world.js';
import { photo, picture, skyPicture } from './look.js';
import { Sky, READ } from './sky.js';
import { TAU } from './util.js';

const EYE = 1.55, PW = 4096, PH = 2048, AW = 1024, AH = 676;
// light measured in the photo, with the picture turned by az
export const ROOM = { M: 2.2, hot: 2.4, az: 0, low: -90, tint: [1.07, 0.975, 1.03], amb: [3.0, 3.13, 3.2], gnd: [0.335, 0.31, 0.27] };
// where the walls meet the floor: x, y in the photo
const WALLS = [[0, 1118], [62, 1117], [146, 1112], [200, 1103], [250, 1084], [281, 1064], [600, 1060], [800, 1062], [860, 1064], [975, 1082], [1112, 1083], [1195, 1104], [1490, 1106], [1510, 1092], [1597, 1150], [1641, 1151], [1965, 1117], [2000, 1112], [2135, 1101], [2400, 1099], [2600, 1097], [2645, 1104], [2740, 1100], [2830, 1096], [2862, 1101], [3040, 1100], [3112, 1082], [3213, 1070], [3325, 1068], [3362, 1089], [3540, 1089], [3692, 1088], [3820, 1082], [3893, 1098], [3975, 1120]];
// x, y, width, height in the photo, place in the cut-out sheet, where it touches the floor
const CARDS = [[3093, 687, 125, 552, 2, 2, 1231], [3890, 687, 113, 522, 131, 2, 1201], [186, 719, 46, 462, 248, 2, 1172], [2701, 739, 113, 397, 298, 2, 1132], [1091, 767, 81, 381, 415, 2, 1142], [484, 773, 40, 370, 500, 2, 1137], [796, 812, 82, 297, 544, 2, 1104], [2265, 1014, 149, 120, 630, 2, 1129], [3291, 1032, 300, 113, 2, 558, 1139], [2103, 1029, 171, 100, 306, 558, 1123], [1446, 1047, 46, 77, 481, 558, 1120], [211, 718, 290, 63, 531, 558, 0], [219, 1144, 30, 59, 825, 558, 1198], [1323, 1073, 33, 56, 859, 558, 1125]];

const az = (x) => (x / PW - 0.5) * TAU + ROOM.az, foot = (x, y) => { const r = EYE / Math.tan((y / PH - 0.5) * Math.PI), a = az(x); return [Math.cos(a) * r, Math.sin(a) * r]; };
const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n gl_FragColor.rgb += (fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5)/160.;';

// Paint on the floor: a bay for the car and the shop's name.
const marks = (an) => { const P = 1024, U = P / 11; return texture(canvas(P, P, (g) => {
  g.translate(P / 2, P / 2); g.rotate(-Math.PI / 2); g.strokeStyle = '#d9d6cc'; g.lineWidth = 0.1 * U; const L = 2.75 * U, W = 1.5 * U; g.strokeRect(-L, -W, L * 2, W * 2);
  g.fillStyle = '#a5101c'; g.fillRect(-L, W + 0.35 * U, L * 2, 0.86 * U); g.fillStyle = '#e4e1d8'; g.font = `italic 900 ${0.92 * U}px 'Barlow Condensed',sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('FULL LOCK', 0, W + 0.81 * U);
  g.fillStyle = '#a5101c'; for (let i = 0; i < 7; i++) { g.beginPath(); const x = -L + i * 0.8 * U, y = -W - 0.85 * U; g.moveTo(x, y); g.lineTo(x + 0.4 * U, y); g.lineTo(x + 0.75 * U, y + 0.5 * U); g.lineTo(x + 0.35 * U, y + 0.5 * U); g.fill(); }
}), false, an); };

export async function workshop(renderer, q) {
  const [pic, cut, dirt] = await Promise.all([skyPicture('garage', q.world.sky), picture('sky/garage_p.webp'), photo('conc_d')]), S = new Sky(renderer, pic, ROOM), G = new THREE.Group(), mark = marks(q.cheap ? 4 : 8);
  const sheet = new THREE.Texture(cut); sheet.colorSpace = THREE.NoColorSpace; sheet.flipY = false; sheet.generateMipmaps = false; sheet.minFilter = sheet.magFilter = THREE.LinearFilter; sheet.premultiplyAlpha = false; sheet.needsUpdate = true;
  // hall: e runs from 0 under the car to 1 at the foot of the wall and on to 4 outside it; walls have e = -1
  const P = [], E = [], tri = (a, b, c) => { for (const [x, y, z, e] of [a, b, c]) { P.push(x, y, z); E.push(e); } }, F = WALLS.map(([x, y]) => foot(x, y)), n = F.length;
  for (let i = 0; i < n; i++) {
    const a = F[i], b = F[(i + 1) % n], at = (p, k, e) => [p[0] * k, 0, p[1] * k, e], up = (p) => [p[0], EYE + Math.hypot(...p) * 1.45, p[1], -1], ga = [a[0], 0, a[1], -1], gb = [b[0], 0, b[1], -1], top = [0, 46, 0, -1];
    tri([0, 0, 0, 0], at(b, 1, 1), at(a, 1, 1)); tri(at(a, 1, 1), at(b, 1, 1), at(b, 4, 4)); tri(at(a, 1, 1), at(b, 4, 4), at(a, 4, 4)); tri(ga, gb, up(b)); tri(ga, up(b), up(a)); tri(up(a), up(b), top);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('e', new THREE.Float32BufferAttribute(E, 1));
  const hall = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...S.u, dirt: { value: dirt }, mark: { value: mark } }, vertexShader: 'attribute float e; varying vec3 vW; varying float vE; void main(){ vW = position; vE = e; gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.); }', fragmentShader: /* glsl */`varying vec3 vW; varying float vE; uniform sampler2D dirt, mark; ${READ}
void main(){
  vec3 p = vW - vec3(0., ${EYE}, 0.), c;
  if (vE < -.5) c = sky(normalize(p));
  else { // beyond the walls, where only the camera ever stands, the floor inside is mirrored
    float o = vE > 1. ? 1. - abs(mod(vE - 1. + .5, 1.) - .5) : vE; p.xz *= o/max(vE, 1e-4); c = sky(normalize(p)); vec2 q = vW.xz; float g = texture2D(dirt, q*.31).g, near = 1. - smoothstep(4., 9., length(cameraPosition.xz - q)*.55 + length(q)*.45); c *= mix(1., g*2., .6*near);
    if (abs(q.x) < 5.4 && abs(q.y) < 5.4) { vec4 m = texture2D(mark, vec2(q.x, -q.y)/11. + .5); float w = smoothstep(.22, .46, g + texture2D(dirt, q*.083).r*.4 - .1); c *= mix(vec3(1.), m.rgb/.36, m.a*w*.9); } }
  gl_FragColor = vec4(c, 1.);${OUT} }` })); hall.renderOrder = 1; G.add(hall);
  // cut-outs: each stands on the floor where the photo shows its foot
  const CP = [], CO = [], quad = (a, b, c, d, o) => { for (const v of [a, b, c, a, c, d]) { CP.push(...v); CO.push(...o); } }, lift = [foot(212, 1172), foot(501, 1137)], deep = (c) => 1 / ((c[6] || 1150) - 1024);
  for (const [x, y, w, h, u, v, f] of [...CARDS].sort((a, b) => deep(b) - deep(a))) { let nx, nz, k; if (f) { const a = az(x + w / 2), [fx, fz] = foot(x + w / 2, f); nx = Math.cos(a); nz = Math.sin(a); k = Math.hypot(fx, fz); } else { const [a, b] = lift; nx = b[1] - a[1]; nz = a[0] - b[0]; k = a[0] * nx + a[1] * nz; } const at = (px, py) => { const a = az(px), t = k / (Math.cos(a) * nx + Math.sin(a) * nz); return [Math.cos(a) * t, EYE + t * Math.tan((0.5 - py / PH) * Math.PI), Math.sin(a) * t]; }; quad(at(x, y + h), at(x + w, y + h), at(x + w, y), at(x, y), [x - u, y - v]); }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(CP, 3)); cg.setAttribute('o', new THREE.Float32BufferAttribute(CO, 2));
  const cards = new THREE.Mesh(cg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...S.u, sheet: { value: sheet } }, vertexShader: 'attribute vec2 o; varying vec3 vW; varying vec2 vO; void main(){ vW = position; vO = o; gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.); }', fragmentShader: /* glsl */`varying vec3 vW; varying vec2 vO; uniform sampler2D sheet; uniform vec4 look; uniform vec3 tint;
void main(){ vec3 d = normalize(vW - vec3(0., ${EYE}, 0.)); vec2 u = vec2(fract(atan(d.z, d.x)*.15915494 - look.y + .5)*${PW}., (.5 - asin(d.y)*.31830989)*${PH}.) - vO; vec4 c = texture2D(sheet, u/vec2(${AW}., ${AH}.)); gl_FragColor = vec4(c.rgb*c.rgb*look.x*tint, c.a);${OUT} }` })); cards.renderOrder = 0.5; G.add(cards);
  return { group: G, env: S.env.texture };
}
