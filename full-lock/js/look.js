// How light becomes a picture: film response, haze, ambient light, and loading of photographed surfaces.
import * as THREE from '../vendor/three.module.min.js';
import { tries } from './util.js';

const C = THREE.ShaderChunk, swap = (k, a, b) => { if (!C[k].includes(a)) throw new Error('look: ' + k); C[k] = C[k].replace(a, b); };

// Film curve: straight through the middle tones, soft at both ends. Very bright light loses some colour, as in a photograph.
const M = 0.22, L = 0.4, POW = 1.33, S0 = M + (1 - M) * L, K = 1 / (1 - S0);
swap('tonemapping_pars_fragment', 'vec3 CustomToneMapping( vec3 color ) { return color; }', /* glsl */`
vec3 CustomToneMapping( vec3 x ) {
  x *= toneMappingExposure; float l = dot( x, vec3( .2126, .7152, .0722 ) ); x = mix( x, vec3( l ), smoothstep( .7, 7., l ) * .4 );
  vec3 lo = 1. - smoothstep( 0., ${M}, x ), hi = step( ${S0.toFixed(4)}, x );
  return clamp( ${M} * pow( max( x, 1e-5 ) / ${M}, vec3( ${POW} ) ) * lo + x * ( 1. - lo - hi ) + ( 1. - ${(1 - S0).toFixed(4)} * exp( ${(-K).toFixed(4)} * ( x - ${S0.toFixed(4)} ) ) ) * hi, 0., 1. );
}`);
export const film = (c, exposure = 1) => { let x = c.map((v) => v * exposure); const l = x[0] * 0.2126 + x[1] * 0.7152 + x[2] * 0.0722, sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, d = sm(0.7, 7, l) * 0.4; x = x.map((v) => v + (l - v) * d); return x.map((v) => { const lo = 1 - sm(0, M, v); return v >= S0 ? 1 - (1 - S0) * Math.exp(-K * (v - S0)) : M * Math.pow(Math.max(v, 1e-5) / M, POW) * lo + v * (1 - lo); }); };

// Ambient light comes from the sky light alone; the reflection picture is only used for shine.
swap('lights_fragment_maps', 'iblIrradiance += getIBLIrradiance( geometryNormal );', '');

// Haze thickens smoothly with distance and glows towards the sun.
C.fog_fragment = /* glsl */`
#ifdef USE_FOG
  float fogFactor = 1. - exp( - 2.6 * max( vFogDepth - fogNear, 0. ) / ( fogFar - fogNear ) ); vec3 fogC = fogColor;
  #if ( defined( STANDARD ) || defined( LAMBERT ) ) && NUM_DIR_LIGHTS > 0
    float fogS = max( dot( normalize( - vViewPosition ), directionalLights[ 0 ].direction ), 0. ); fogS *= fogS; fogS *= fogS;
    fogC = 1. - ( 1. - fogC ) * ( 1. - min( directionalLights[ 0 ].color * .055, vec3( .55 ) ) * fogS );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogC, fogFactor );
#endif`;

// ---------- pictures ----------
export const picture = (url) => tries(() => new Promise((ok, no) => { const i = new Image(); i.onload = () => { const p = i.decode?.(); if (p) p.then(() => ok(i), () => ok(i)); else ok(i); }; i.onerror = () => no(new Error('missing ' + url)); i.src = url; }));
const shrink = (i, max) => { if (!max || i.width <= max) return i; const c = document.createElement('canvas'), k = max / i.width; c.width = max; c.height = Math.round(i.height * k); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height); return c; };
// A repeating surface. Colour pictures are in sRGB; grey detail and bump pictures are plain numbers.
export async function photo(name, { max = 0, an = 4, color = /_c$/.test(name) } = {}) { const t = new THREE.Texture(shrink(await picture(`tex/${name}.webp`), max)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = an; t.needsUpdate = true; return t; }
export async function skyPicture(name, max = 0) { const t = new THREE.Texture(shrink(await picture(`sky/${name}.webp`), max)); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; }
