// Tyre smoke, dust, sparks, flames, skid marks, lamp glows and contact shadows.
import * as THREE from '../vendor/three.module.min.js';
import { TAU, clamp, lerp, rng, hex2rgb } from './util.js';
import { canvas, texture, noise } from './world.js';

let puffTex, sparkTex, markTex;
const cloud = () => puffTex ??= (() => {
  const N = 128, d = new Uint8Array(N * N * 4), h = (x, y) => { let v = 0; for (const [a, b, r] of [[0, 0, 0.62], [-0.32, -0.22, 0.42], [0.34, -0.18, 0.44], [0.12, 0.32, 0.46], [-0.26, 0.26, 0.4]]) v = Math.max(v, 1 - Math.hypot(x - a, y - b) / r); return v; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i / N * 2 - 1, y = j / N * 2 - 1, n = noise(x * 2.6 + 4, y * 2.6 + 9) - 0.5, n2 = noise(x * 6 + 1, y * 6 + 3) - 0.5, v = h(x + n * 0.35, y + n2 * 0.25), a = clamp((v + n * 0.35) * 1.7, 0, 1) * clamp((1 - Math.hypot(x, y)) * 3.2, 0, 1), k = (j * N + i) * 4, l = clamp(0.8 + (h(x, y - 0.1) - h(x, y + 0.1)) * -0.9 + y * 0.2 + n2 * 0.28, 0, 1);
    d[k] = d[k + 1] = d[k + 2] = l * 255; d[k + 3] = a * a * (3 - 2 * a) * 255;
  }
  const t = new THREE.DataTexture(d, N, N); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
})();
const spark = () => sparkTex ??= texture(canvas(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 1, 32, 32, 31); r.addColorStop(0, '#fff'); r.addColorStop(0.25, 'rgba(255,255,255,.75)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }));

// Billboards animated on the GPU: a particle only stores how it was born, so nothing is uploaded after that.
export class Puffs {
  constructor(n, fire = false) {
    this.n = n; this.k = 0; this.t = 0; this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(n * 16), 16, 1); this.buf.setUsage(THREE.DynamicDrawUsage); this.buf.array.fill(-99);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n; for (let i = 0; i < 4; i++) g.setAttribute('a' + i, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4));
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: fire ? THREE.AdditiveBlending : THREE.NormalBlending, defines: fire ? { FIRE: 1 } : {}, uniforms: { t: { value: 0 }, map: { value: fire ? spark() : cloud() }, drag: { value: fire ? 0.9 : 1.7 }, rise: { value: fire ? -4.9 : 0.42 } },
      vertexShader: `attribute vec4 a0, a1, a2, a3; uniform float t, drag, rise; varying vec2 vU; varying vec4 vC; varying float vH;
void main(){ float T = t - a0.w, k = T/a1.w; if (k < 0. || k > 1. || a0.w < 0.) { gl_Position = vec4(3., 3., 3., 1.); return; }
 float s = mix(a2.x, a2.y, 1. - (1.-k)*(1.-k)); vec3 p = a0.xyz + a1.xyz*(1. - exp(-drag*T))/drag; p.y += rise*T*${fire ? 'T' : '1.'};
 vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vec2 q = position.xy;
#ifdef FIRE
 if (a2.z > 0.) { vec3 v = a1.xyz*exp(-drag*T); v.y += 2.*rise*T; vec2 d = (viewMatrix*vec4(v, 0.)).xy; float l = length(d); d = l > .01 ? d/l : vec2(0., 1.); q = vec2(-d.y*q.x + d.x*q.y*(1. + l*a2.z), d.x*q.x + d.y*q.y*(1. + l*a2.z)); }
#else
 float r = a2.z*(1. + k*.7), c = cos(r), z = sin(r); q = vec2(c*q.x - z*q.y, z*q.x + c*q.y);
#endif
 p += (R*q.x + U*q.y)*s; vH = p.y - a3.w; vU = position.xy*.5 + .5; vec4 mv = viewMatrix*vec4(p, 1.); gl_Position = projectionMatrix*mv;
 vC = vec4(a3.rgb, a2.w*${fire ? '(1. - k*k)' : 'smoothstep(0., .07, k)*pow(1. - k, 1.35)'}*smoothstep(.5, 2.6, -mv.z)); }`,
      fragmentShader: `uniform sampler2D map; varying vec2 vU; varying vec4 vC; varying float vH;
void main(){ vec4 c = texture2D(map, vU);
#ifdef FIRE
 gl_FragColor = vec4(vC.rgb*c.a*vC.a, 1.);
#else
 float a = c.a*vC.a*smoothstep(-.03, .5, vH); if (a < .004) discard; gl_FragColor = vec4(vC.rgb*(.62 + .42*c.r), a);
#endif
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}` });
    this.mesh = new THREE.Mesh(g, this.m); this.mesh.frustumCulled = false; this.mesh.renderOrder = fire ? 8 : 7;
  }
  add(x, y, z, vx, vy, vz, life, s0, s1, a, r, g, b, ground, turn = Math.random() * TAU) { const o = this.k * 16; this.buf.array.set([x, y, z, this.t, vx, vy, vz, life, s0, s1, turn, a, r, g, b, ground], o); this.buf.addUpdateRange(o, 16); this.buf.needsUpdate = true; this.k = (this.k + 1) % this.n; }
  update(dt) { this.t += dt; this.m.uniforms.t.value = this.t; if (this.t > 3000) { this.t -= 3000; const a = this.buf.array; for (let i = 3; i < a.length; i += 16) a[i] -= 3000; this.buf.clearUpdateRanges(); this.buf.needsUpdate = true; } }
  clear() { this.buf.array.fill(-99); this.buf.clearUpdateRanges(); this.buf.needsUpdate = true; }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.m.dispose(); }
}

// One long ring of rubber laid behind the wheels.
export class Skids {
  constructor(n, color = '#0a0a0c') {
    this.n = n; this.k = 0; const g = this.g = new THREE.BufferGeometry(), ix = new Uint32Array(n * 6), uv = new Float32Array(n * 8);
    for (let i = 0; i < n; i++) { const v = i * 4; ix.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], i * 6); uv.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8); }
    this.p = new THREE.BufferAttribute(new Float32Array(n * 12), 3).setUsage(THREE.DynamicDrawUsage); this.c = new THREE.BufferAttribute(new Float32Array(n * 16), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.p); g.setAttribute('color', this.c); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(ix, 1));
    markTex ??= texture(canvas(64, 8, (c) => { const r = rng(4); for (let x = 0; x < 64; x++) { const e = Math.min(1, Math.min(x, 63 - x) / 7), a = e * (0.62 + r() * 0.38) * (x > 20 && x < 44 ? 0.8 : 1); c.fillStyle = `rgba(255,255,255,${a})`; c.fillRect(x, 0, 1, 8); } }));
    this.m = new THREE.MeshBasicMaterial({ map: markTex, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, fog: true }); this.mesh = new THREE.Mesh(g, this.m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.rgb = new THREE.Color(color);
  }
  // t: a wheel's track record. Lays a strip from its last spot when the wheel is slipping by amount a.
  lay(t, x, y, z, sx, sz, w, a) {
    const lx = x + sx * w, lz = z + sz * w, rx = x - sx * w, rz = z - sz * w;
    if (t.on && a > 0.02) {
      const d = Math.hypot(x - t.x, z - t.z); if (d < 0.32) return; if (d > 6) { t.on = false; return; }
      const o = this.k * 4, { r, g, b } = this.rgb; this.p.array.set([t.lx, t.y, t.lz, t.rx, t.y, t.rz, lx, y, lz, rx, y, rz], o * 3); this.c.array.set([r, g, b, t.a, r, g, b, t.a, r, g, b, a, r, g, b, a], o * 4); this.p.addUpdateRange(o * 3, 12); this.c.addUpdateRange(o * 4, 16); this.p.needsUpdate = this.c.needsUpdate = true; this.k = (this.k + 1) % this.n;
    }
    Object.assign(t, { on: a > 0.02, x, y, z, lx, lz, rx, rz, a });
  }
  dispose() { this.mesh.removeFromParent(); this.g.dispose(); this.m.dispose(); }
}

// Shadow of the open sky under a car. For every spot of ground it looks up in all directions and counts how much of the sky the car covers.
let bake = null;
const baker = () => {
  if (bake) return bake; const Q = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const deep = new THREE.ShaderMaterial({ side: THREE.DoubleSide, toneMapped: false, vertexShader: 'varying float vY; void main(){ vec4 p = vec4(position, 1.);\n#ifdef USE_INSTANCING\np = instanceMatrix*p;\n#endif\np = modelMatrix*p; vY = p.y; gl_Position = projectionMatrix*viewMatrix*p; }', fragmentShader: 'varying float vY; void main(){ gl_FragColor = vec4(vec3(clamp(vY*.5, 0., .996)), 1.); }' });
  const look = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { lo: { value: null }, hi: { value: null }, size: { value: new THREE.Vector2() } }, vertexShader: Q, fragmentShader: `varying vec2 vUv; uniform sampler2D lo, hi; uniform vec2 size;
void main(){ vec2 p = (vUv - .5)*size*vec2(1., -1.); float dark = 0.; for (int i = 0; i < 20; i++) for (int j = 0; j < 5; j++) { float a = (float(i) + float(j)*.37)*.31415927, h = sqrt((float(j) + .5)/5.), s = h/sqrt(1. - h*h); vec2 d = vec2(cos(a), sin(a))*s; for (int k = 0; k < 12; k++) { float y = 1.4*pow((float(k) + .6)/12., 1.6); vec2 q = (p + d*y)/size + .5; if (q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) break; float l = texture2D(lo, q).r*2.; if (l < 1.95 && l <= y + .012 && texture2D(hi, vec2(1. - q.x, q.y)).r*2. >= y) { dark += .01; break; } } }
  vec2 e = min(vUv, 1. - vUv)*size; gl_FragColor = vec4(0., 0., 0., dark*smoothstep(0., .35, min(e.x, e.y))); }` });
  const sc = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), look), qs = new THREE.Scene(); quad.frustumCulled = false; qs.add(quad); sc.overrideMaterial = deep; return (bake = { sc, qs, look, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 4) });
};
// share: how much of the light on open ground comes from the sky rather than the sun
export function groundShadow(r, view, share = 0.9) {
  const { def, group: G } = view, B = baker(), W = def.W + 2.6, L = def.L + 2.6, mid = def.WB / 2 + def.FO - def.L / 2, rt = (w, h) => new THREE.WebGLRenderTarget(w, h, { depthBuffer: w === 128 }), lo = rt(128, 256), hi = rt(128, 256), out = rt(96, 192), man = view.rider?.group; if (man) man.visible = false;
  const at = G.position.clone(), turn = G.quaternion.clone(), home = G.parent, tm = r.toneMapping, was = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), sm = r.shadowMap.autoUpdate; G.position.set(0, 0, 0); G.quaternion.identity(); B.sc.add(G); r.toneMapping = THREE.NoToneMapping; r.shadowMap.autoUpdate = false;
  const c = B.cam; Object.assign(c, { left: -W / 2, right: W / 2, top: L / 2, bottom: -L / 2 }); c.updateProjectionMatrix();
  // from below (car's left on the right), then from above (mirrored); nose up in both
  c.up.set(0, 0, 1); c.position.set(0, -0.5, mid); c.lookAt(0, 1, mid); r.setClearColor(0xffffff, 1); r.setRenderTarget(lo); r.clear(); r.render(B.sc, c); c.position.set(0, 3, mid); c.lookAt(0, 0, mid); r.setClearColor(0x000000, 1); r.setRenderTarget(hi); r.clear(); r.render(B.sc, c);
  B.look.uniforms.lo.value = lo.texture; B.look.uniforms.hi.value = hi.texture; B.look.uniforms.size.value.set(W, L); r.setRenderTarget(out); r.render(B.qs, c); r.setRenderTarget(was); r.setClearColor(cc, ca); r.toneMapping = tm; r.shadowMap.autoUpdate = sm; lo.dispose(); hi.dispose(); G.removeFromParent(); home?.add(G); G.position.copy(at); G.quaternion.copy(turn); if (man) man.visible = true;
  const g = new THREE.PlaneGeometry(W, L); g.rotateX(-Math.PI / 2); const m = new THREE.ShadowMaterial({ depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), u = { dark: { value: out.texture }, share: { value: share } };
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vU;').replace('void main() {', 'void main() { vU = uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vU; uniform sampler2D dark; uniform float share;').replace('opacity * ( 1.0 - getShadowMask() )', 'texture2D(dark, vU).a*mix(1., share, getShadowMask())'); };
  const o = new THREE.Mesh(g, m); o.position.set(0, 0.015, mid); o.renderOrder = 4; o.receiveShadow = true; o.userData.free = () => { out.dispose(); m.dispose(); }; return o;
}

const LAMP = { v: 'attribute float size; attribute vec3 color; varying vec3 vC; uniform float H; uniform vec2 lv; void main(){ vec4 mv = modelViewMatrix*vec4(position, 1.); vec3 n = normalize(normalMatrix*vec3(0., 0., position.z > 0. ? 1. : -1.)); float f = clamp(dot(n, normalize(-mv.xyz))*1.35, 0., 1.); vC = color*f*(position.z > 0. ? lv.x : lv.y); gl_Position = projectionMatrix*mv; vec4 nr = projectionMatrix*vec4(mv.xyz*max(.2, 1. - .7/length(mv.xyz)), 1.); gl_Position.z = nr.z/nr.w*gl_Position.w; gl_PointSize = clamp(size*H*projectionMatrix[1][1]*.5/max(-mv.z, 1.), 1., 260.); }', f: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5)*2.; float a = pow(max(0., 1. - r), 2.6)*.8 + smoothstep(.16, .04, r)*.7; gl_FragColor = vec4(vC*a, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' };
// Halos on a car's head and tail lights, placed from the lamp meshes themselves.
export class LampGlow {
  constructor(view, lamp = '#fff4dc') {
    const p = [], c = [], s = [], find = (name, col, size) => { const h = name === 'head', D = view.def, X = D.W * 0.36, Y = D.H * 0.44, a = view.d.lamps[name] ?? D.lamp?.[name] ?? (view.bike ? null : [X, Y, h ? view.pr.nose(X, Y) : view.pr.tail(X, Y)]); if (!a) return; for (const k of a[0] < 0.045 ? [0] : [1, -1]) { p.push(k * a[0], a[1], a[2] + (h ? 0.12 : -0.1)); c.push(...col); s.push(size); } };
    const B = view.bike; find('head', new THREE.Color(lamp).multiplyScalar(B ? 0.62 : 1).toArray(), B ? 0.7 : 1.5); find('tail', [1, 0.05, 0.03], B ? 0.6 : 0.8);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('size', new THREE.Float32BufferAttribute(s, 1));
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { H: { value: 800 }, lv: { value: new THREE.Vector2(1, 1) } }, vertexShader: LAMP.v, fragmentShader: LAMP.f }); this.mesh = new THREE.Points(g, this.m); this.mesh.renderOrder = 6; this.mesh.frustumCulled = false; this.mesh.userData.free = () => { g.dispose(); this.m.dispose(); }; view.body.add(this.mesh);
  }
  set(H, on, brake) { this.m.uniforms.H.value = H; this.m.uniforms.lv.value.set(+on, brake ? 1.35 : on ? 0.42 : 0); }
  // Lamp k is broken: 0 and 1 at the front, 2 and 3 at the back, left one first. Without k all of them shine again.
  kill(k) { const a = this.mesh.geometry.attributes.size; this.full ??= a.array.slice(); if (k == null) a.array.set(this.full); else a.array[k] = 0; a.needsUpdate = true; }
}

// Underglow: a coloured pool of light on the road.
export function underglow(def, color) {
  const g = new THREE.PlaneGeometry(def.W * 2.3, def.L * 1.5); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: texture(canvas(64, 128, (c) => { const im = c.createImageData(64, 128); for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) { const u = Math.abs(x / 31.5 - 1), v = Math.abs(y / 63.5 - 1), q = Math.pow(Math.pow(u, 2.6) + Math.pow(v, 3.4), 0.36), a = clamp(1 - q, 0, 1) * clamp(Math.max((u - 0.3) / 0.14, (v - 0.56) / 0.12), 0, 1); const k = (y * 64 + x) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = 255 * Math.min(1, a * a * 2.9); im.data[k + 3] = 255; } c.putImageData(im, 0, 0); })), color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }));
  m.material.color.multiplyScalar(1.5); m.position.set(0, 0.02, def.WB / 2 + def.FO - def.L / 2); m.renderOrder = 5; m.userData.free = () => { m.material.map.dispose(); m.material.dispose(); }; return m;
}

// Everything a moving car throws off. One Trail per car; the pools are shared.
export class Effects {
  constructor(scene, world, { smoke = 260, marks = 1700 } = {}) {
    this.w = world; this.smoke = new Puffs(smoke); this.fire = new Puffs(120, true); this.skids = new Skids(marks, world.track.def.env === 'snow' ? '#5d6f86' : '#08080a'); scene.add(this.smoke.mesh, this.fire.mesh, this.skids.mesh);
    const n = world.night; this.air = n ? [0.2, 0.21, 0.27] : [0.92, 0.93, 0.95]; this.dust = hex2rgb({ grass: '#8a7a55' }[world.e.verge] ?? world.e.verge ?? '#8d8d88').map((v) => Math.pow(v / 255, 2.2) * 1.5); this.snow = world.track.def.env === 'snow';
  }
  light(x, y, z, i) { const g = this.w.glow(x, y, z, i) ?? [0, 0, 0]; return [this.air[0] + g[0] * 0.32, this.air[1] + g[1] * 0.32, this.air[2] + g[2] * 0.32]; }
  sparks(x, y, z, vx, vz, n, col = [1, 0.62, 0.2]) { for (let i = 0; i < n; i++) this.fire.add(x, y, z, vx * (0.4 + Math.random() * 0.5) + (Math.random() - 0.5) * 6, 1 + Math.random() * 4, vz * (0.4 + Math.random() * 0.5) + (Math.random() - 0.5) * 6, 0.25 + Math.random() * 0.45, 0.035, 0.012, 1, col[0] * 3, col[1] * 3, col[2] * 3, 0, 0.35); }
  update(dt) { this.smoke.update(dt); this.fire.update(dt); }
  clear() { this.smoke.clear(); this.fire.clear(); }
  dispose() { this.smoke.dispose(); this.fire.dispose(); this.skids.dispose(); }
}

export class Trail {
  constructor(fx, car, view, { smoke = '#ffffff', marks = true, rate = 1 } = {}) { this.fx = fx; this.car = car; this.view = view; this.w = [{}, {}, {}, {}]; this.acc = [0, 0, 0, 0]; this.marks = marks; this.rate = rate; this.tint(smoke); this.ex = car.def.exhaust ?? [[0.5, 0.3]]; this.pop = 0; this.gear = 0; this.fl = 0; }
  tint(h) { const c = hex2rgb(h).map((v) => Math.pow(v / 255, 2.2)), m = Math.max(...c, 0.02); this.col = c.map((v) => lerp(v / m, 1, 0.06)); }
  // q: place on track. Slipping wheels smoke and mark the road; loose ground throws dust.
  update(dt, q, far) {
    const c = this.car, { fx, view: v } = this, s = Math.sin(c.psi), k = Math.cos(c.psi), sp = c.speed, W = c.def.tyre, hB = c.d.WB / 2; this.dens = 0;
    for (let i = 0; i < 4; i++) {
      const rear = i > 1, side = i & 1 ? -1 : 1; if (v.bike && side < 0) continue; const lx = v.bike ? 0 : side * (v.half[rear ? 1 : 0] - 0.1), lz = rear ? -hB : hB, x = c.x + k * lx + s * lz, z = c.z - s * lx + k * lz, y = q.y + (q.slope ?? 0) * ((x - q.x) * q.tx + (z - q.z) * q.tz), sl = rear ? c.slipR : c.slipF * 0.55, dirt = c.off, a = this.air?.[i] ? 0 : clamp((sl - 2.2) / 7, 0, 1) * clamp(sp / 3 + (rear ? Math.abs(c.wr) / 14 : 0), 0, 1); // air: wheels off the ground after a crash
      if (this.marks) fx.skids.lay(this.w[i], x, y + 0.012, z, k, -s, (rear ? W.wR : W.wF) * 0.46, dirt || !a ? 0 : (fx.snow ? 0.55 : 0.28 + a * 0.5) * (rear ? 1 : 0.7));
      if (far || this.air?.[i]) continue; let em = dirt ? clamp(sp / 16, 0, 1) * 0.8 : a * (rear ? 1 : 0.35); if (fx.snow) em = Math.max(em * 0.75, clamp(sp / 45, 0, 0.3)); if (rear) this.dens = Math.max(this.dens, a);
      this.acc[i] += em * dt * (rear ? 34 : 22) * this.rate; let n = 0;
      while (this.acc[i] >= 1 && n++ < 3) {
        this.acc[i]--; const L = fx.light(x, y + 0.8, z, q.i ?? q.fi), r = Math.random, out = rear ? -1 : 0, spin = rear ? clamp(c.wr - c.vx, 0, 16) : 0, bx = c.wx * 0.3 - s * spin * 0.22, bz = c.wz * 0.3 - k * spin * 0.22;
        const loose = dirt || fx.snow, C = fx.snow ? [1.3, 1.32, 1.36] : dirt ? fx.dust : this.col, big = loose ? 0.75 : 1; fx.smoke.add(x + (r() - 0.5) * 0.3, y + 0.16, z + (r() - 0.5) * 0.3, bx + (r() - 0.5) * 1.9 + k * side * 0.7, 0.35 + r() * (loose ? 1.6 : 0.9), bz + (r() - 0.5) * 1.9 - s * side * 0.7, (loose ? 0.6 : 1.3) + r() * (loose ? 0.6 : 1.3) * (0.6 + em * 0.6), 0.26, (1.2 + r() * 1.3 + em * 1.25) * big, (loose ? 0.42 : 0.24 + em * 0.28), L[0] * C[0], L[1] * C[1], L[2] * C[2], y);
      }
    }
    if (far) return;
    // exhaust: flames on nitro, pops on the overrun and between gears
    this.pop -= dt; const shift = c.gear > this.gear && c.d.hp > (v.bike ? 90 : 220), lift = c.in.gas < 0.1 && this.gas > 0.7 && c.rpm > c.d.red * 0.6; this.gear = c.gear; this.gas = lerp(this.gas ?? 0, c.in.gas, 0.3); let bang = 0; if ((shift || (lift && Math.random() < 0.2)) && this.pop < 0) { bang = 1; this.pop = 0.3; this.bang = true; }
    if (bang || c.nosOn) for (const e of this.ex) { const lz = e[3] ?? -(c.def.L - c.def.FO - c.d.WB / 2) + 0.02, tl = v.bike ? c.lean : 0, lx = e[0] * Math.cos(tl) + e[1] * Math.sin(tl), x = c.x + k * lx + s * lz, z = c.z - s * lx + k * lz, y = q.y + e[1] * Math.cos(tl) - e[0] * Math.sin(tl) - c.pitch * lz * -1; for (let j = 0; j < (bang ? 5 : 2); j++) { const u = 2.5 + Math.random() * (c.nosOn ? 6 : 3), hot = c.nosOn && !bang ? [0.35, 0.75, 2.6] : [2.6, 1.05, 0.28]; fx.fire.add(x, y, z, c.wx - s * u, 0.4, c.wz - k * u, 0.07 + Math.random() * 0.08, 0.1, 0.17, 0.9, ...hot, 0, 0.12); } }
  }
}
