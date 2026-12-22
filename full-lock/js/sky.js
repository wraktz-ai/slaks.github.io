// Photographed skies. One picture stands behind the scene, colours the reflections and sets the light.
import * as THREE from '../vendor/three.module.min.js';

// Pictures are stored as square roots with the sun in the middle column, from straight up to 8 degrees below the horizon.
export const READ = /* glsl */`
uniform sampler2D map; uniform vec4 look; uniform vec3 tint, gnd; // look: brightest value, sun direction / 2pi, bottom of the picture in degrees, strength of colour
vec3 sky(vec3 d) { float el = asin(clamp(d.y, -1., 1.))*57.29578; vec2 u = vec2(atan(d.z, d.x)*.15915494 - look.y + .5, (90. - max(el, look.z + .3))/(90. - look.z)); vec3 c = texture2D(map, u).rgb; c *= c; return mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, look.w)*look.x*tint; }`;

export class Sky {
  // e: { M: brightest value, az: sun direction, low: bottom of the picture, tint, gnd: light coming off the ground, lamps, hot: extra strength of the brightest spots }
  constructor(renderer, map, e) {
    this.map = map; const u = { map: { value: map }, look: { value: new THREE.Vector4(e.M, e.az / (Math.PI * 2), e.low ?? -8, e.sat ?? 1) }, tint: { value: new THREE.Vector3(...(e.tint ?? [1, 1, 1])) }, gnd: { value: new THREE.Vector3(...e.gnd) } }; this.u = u;
    // reflections: a small copy of the picture with the ground below it, blurred for every roughness
    const mat = new THREE.ShaderMaterial({ uniforms: { ...u, lamps: { value: new THREE.Vector4(...(e.lamps ?? [0, 0, 0, 0])) }, hot: { value: e.hot ?? 0 } }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `precision highp float; varying vec2 vUv; uniform vec4 lamps; uniform float hot; ${READ}
void main(){ vec3 c = vec3(0.); vec3 d;
  for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) { vec2 q = vUv + (vec2(float(i), float(j)) - 1.5)*vec2(.25/512., .25/256.); float az = (q.x - .5)*6.2831853, el = (q.y - .5)*3.14159265; d = vec3(cos(el)*cos(az), sin(el), cos(el)*sin(az)); vec3 s = sky(d); s *= 1. + hot*smoothstep(.7, .97, max(s.r, max(s.g, s.b))/look.x); c += mix(gnd, s, smoothstep(-.1, -.005, d.y)); } c /= 16.;
  if (lamps.w > 0.) { float el = asin(d.y)*57.29578, az = atan(d.z, d.x)*57.29578; for (int k = 0; k < 2; k++) { float E = k == 0 ? 38. : 14., n = k == 0 ? 6. : 14., a = (fract(az/360.*n + float(k)*.37) - .5)*360./n*cos(el/57.29578); c += lamps.rgb*lamps.w*(k == 0 ? 1. : .35)*exp(-(a*a + (el - E)*(el - E))/(k == 0 ? 9. : 3.)); } }
  gl_FragColor = vec4(c, 1.); }` });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), sc = new THREE.Scene(), rt = new THREE.WebGLRenderTarget(512, 256, { type: THREE.HalfFloatType, depthBuffer: false }); quad.frustumCulled = false; sc.add(quad); rt.texture.mapping = THREE.EquirectangularReflectionMapping; rt.texture.wrapS = THREE.RepeatWrapping;
    const tm = renderer.toneMapping, old = renderer.getRenderTarget(); renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(rt); renderer.render(sc, new THREE.Camera()); renderer.setRenderTarget(old); renderer.toneMapping = tm;
    const pm = new THREE.PMREMGenerator(renderer); this.env = pm.fromEquirectangular(rt.texture); pm.dispose(); rt.dispose(); mat.dispose(); quad.geometry.dispose();
    // backdrop, drawn after everything solid so hidden parts cost nothing
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 vD; ${READ} float n1(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056, .00583715)))); }
void main(){ vec3 d = normalize(vD), c = sky(d); c = mix(gnd, c, smoothstep(-.115, -.03, d.y)); gl_FragColor = vec4(c, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n gl_FragColor.rgb += (n1(gl_FragCoord.xy) - .5)/160.; }` }));
    this.dome.frustumCulled = false; this.dome.renderOrder = 1;
  }
  dispose() { this.map.dispose(); this.env.dispose(); this.dome.geometry.dispose(); this.dome.material.dispose(); }
}
