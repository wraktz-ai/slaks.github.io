// Sky painted once into a texture, then reused as the backdrop and as the reflection map for paintwork.
import * as THREE from '../vendor/three.module.min.js';

const c3 = (h) => new THREE.Color(h);
const FRAG = /* glsl */`
precision highp float; varying vec2 vUv;
uniform vec3 top, mid, low, gnd, sunD, sunC, cloudA, cloudB, r1, r2, r3; uniform float glow, disc, cover, stars, kind, env, seed, lights;
float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i=0;i<6;i++){ s += a*vn(p); p = p*2.03 + 17.1; a *= .5; } return s; }
#define AA(h) smoothstep(h + .0022, h - .0022, y)
float ridge(vec2 q, float f){ return fbm(q*f + seed); }
void main(){
  float az = (vUv.x-.5)*6.2831853, el = (vUv.y-.5)*3.14159265; vec3 d = vec3(cos(el)*cos(az), sin(el), cos(el)*sin(az)); float y = d.y; vec2 q = vec2(cos(az), sin(az));
  vec3 c = mix(low, mid, smoothstep(0., .22, y)); c = mix(c, top, smoothstep(.12, .7, y));
  float s = max(dot(d, sunD), 0.); c += sunC*(pow(s, 6.)*.14 + pow(s, 40.)*.3)*glow;
  if (stars > 0. && y > .02) { vec2 g = vec2(az*95./3.14159, el*95.); vec2 id = floor(g); float r = h2(id+seed); if (r > .955) { vec2 o = fract(g)-.5-.6*(vec2(h2(id+3.1), h2(id+7.7))-.5); c += vec3(.9,.95,1.)*smoothstep(.055,.0,length(o*vec2(cos(el),1.)))*stars*2.*(.2+.8*h2(id+9.))*smoothstep(.02,.3,y); } }
  if (cover > 0. && y > 0.) { vec2 p = d.xz/(y+.16)*1.15 + seed; float n = fbm(p + .6*fbm(p*1.7)), m = smoothstep(1.-cover, 1.-cover+.24, n + .12)*smoothstep(.015,.16,y); float lit = smoothstep(.25,.9, fbm(p*1.6 + sunD.xz*.35) + .2); c = mix(c, mix(cloudB, cloudA, lit) + sunC*pow(s, 10.)*.2*glow, m*.92); }
  c += sunC*disc*(smoothstep(.99935,.99975,s)*6. + pow(s, 900.)*1.2);
  if (kind > .5) {
    if (kind < 1.5) { // rolling hills
      float a = .035 + .11*ridge(q, 2.4), b = .012 + .085*ridge(q+3., 4.2), e = -.004 + .055*ridge(q+7., 8.);
      c = mix(c, r1, AA(a)); c = mix(c, mix(r2, r1, .15), AA(b)); c = mix(c, r3, AA(e));
    } else if (kind < 2.5) { // mesas
      float n = ridge(q, 3.2), a = .012 + .10*smoothstep(.47,.52,n) + .035*smoothstep(.58,.61,n) + .01*vn(q*60.), m = ridge(q+5., 6.), b = .004 + .055*smoothstep(.5,.54,m) + .012*vn(q*40.);
      c = mix(c, mix(r1, r1*.8, .5+.5*sin(y*190.+vn(q*9.)*5.)), AA(a)); c = mix(c, r2, AA(b));
    } else { // city skyline
      for (int k=0;k<3;k++){ float N = k==0 ? 150. : k==1 ? 96. : 62., u = (az/6.2831853+.5)*N, id = floor(u), r = h2(vec2(id, float(k)*7.+seed)), H = (k==0?.03:.012) + (k==0?.13:k==1?.10:.065)*r*r*(.35+1.1*ridge(q+float(k),2.));
        if (y < H && fract(u) > .06) { vec3 w = k==0 ? r1 : k==1 ? r2 : r3; vec2 g = vec2(fract(u)*7., y*620.*(1.-.18*float(k))); float on = step(.62, h2(floor(g)+id*3.7+float(k)))*step(.22,fract(g.x))*step(.35,fract(g.y)); c = w + on*lights*mix(vec3(1.,.78,.45), vec3(.65,.85,1.), step(.7,h2(vec2(id,4.))))*(.35+.65*h2(floor(g)*1.3)); } }
    }
  }
  if (y < 0.) c = mix(mix(low, gnd, .65), gnd, smoothstep(0., -.12, y));
  if (env > .5) { // soft boxes so paintwork always has something to reflect
    float strip = smoothstep(.035,.0,abs(abs(d.x)-.36))*smoothstep(.45,.7,y)*env; c += vec3(1.,.97,.92)*strip*2.2*lights; c += low*.0;
  }
  if (env < .5) c = sqrt(clamp(c*.5, 0., 1.)) + (h2(vUv*917.)-.5)*.008; gl_FragColor = vec4(max(c, 0.), 1.); // 8-bit backdrop is stored as a square root
}`;

export class Sky {
  constructor(renderer, e, size = 1024) {
    const sun = new THREE.Vector3(...e.sun).normalize(), [r1, r2, r3] = e.ridge ?? [e.low, e.low, e.low], lin = (h) => { const c = c3(h); return new THREE.Vector3(c.r, c.g, c.b); };
    const U = { top: lin(e.top), mid: lin(e.mid), low: lin(e.low), gnd: lin(e.gnd ?? e.low), sunD: sun, sunC: lin(e.sunC), cloudA: lin(e.cloudA ?? '#ffffff'), cloudB: lin(e.cloudB ?? '#b9c6d3'), r1: lin(r1), r2: lin(r2), r3: lin(r3), glow: e.glow ?? 1, disc: e.disc ?? 1, cover: e.cloud ?? 0, stars: e.stars ?? 0, kind: { hills: 1, mesa: 2, city: 3 }[e.kind] ?? 0, env: 0, seed: e.seed ?? 3, lights: e.lights ?? 0 };
    const mat = new THREE.ShaderMaterial({ uniforms: Object.fromEntries(Object.entries(U).map(([k, value]) => [k, { value }])), vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), sc = new THREE.Scene(), cam = new THREE.Camera(); quad.frustumCulled = false; sc.add(quad);
    const draw = (w, env) => { const rt = new THREE.WebGLRenderTarget(w, w / 2, { type: env ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); rt.texture.wrapS = THREE.RepeatWrapping; mat.uniforms.env.value = env; const tm = renderer.toneMapping, old = renderer.getRenderTarget(); renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(rt); renderer.render(sc, cam); renderer.setRenderTarget(old); renderer.toneMapping = tm; return rt; };
    this.rt = draw(size, 0); const e2 = draw(512, 1); e2.texture.mapping = THREE.EquirectangularReflectionMapping;
    const pm = new THREE.PMREMGenerator(renderer); this.env = pm.fromEquirectangular(e2.texture); pm.dispose(); e2.dispose(); mat.dispose(); quad.geometry.dispose();
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({ uniforms: { map: { value: this.rt.texture } }, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
      fragmentShader: 'varying vec3 vD; uniform sampler2D map; void main(){ vec3 d = normalize(vD); vec2 u = vec2(atan(d.z, d.x)*.15915494 + .5, asin(clamp(d.y, -1., 1.))*.31830989 + .5); vec3 c = textureGrad(map, u, vec2(0.), vec2(0.)).rgb; gl_FragColor = vec4(c*c*2., 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -10;
  }
  dispose() { this.rt.dispose(); this.env.dispose(); this.dome.geometry.dispose(); this.dome.material.dispose(); }
}
