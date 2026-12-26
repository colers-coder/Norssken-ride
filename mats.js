// Riktiga material i läget Hög: fotoskannade texturer från Poly Haven (CC0, polyhaven.com)
// läggs som detalj ovanpå appens egna färger. Färgen kommer från modellen, strukturen,
// ojämnheten och glansen från fotot. Allt laddas i bakgrunden, så världen syns direkt.
import * as THREE from './vendor/three.module.min.js';

// lager i assets/tex/detail_*.jpg (512 px vardera, staplade på höjden)
export const L = { grass: 0, forest: 1, rock: 2, sand: 3, snow: 4, wood: 5, roof: 6, stucco: 7, concrete: 8, brick: 9, paving: 10, gravel: 11, glass: 12 };
const TILE = [2.4, 2.6, 3.5, 2.2, 3, 1.4, 3, 2, 3, 1.1, 1.6, 2, 1]; // meter per upprepning
const MEAN = [[0.3176, 0.2336, 0.1044], [0.2902, 0.2467, 0.1183], [0.2316, 0.1449, 0.0832], [0.3815, 0.3057, 0.1619], [0.3788, 0.3783, 0.3883], [0.0562, 0.0333, 0.0262], [0.1256, 0.1126, 0.0786], [0.6796, 0.6508, 0.6293], [0.0932, 0.0943, 0.0891], [0.1534, 0.0982, 0.0817], [0.4065, 0.3314, 0.2387], [0.3233, 0.1729, 0.0854], [1, 1, 1]];
const ASPH_MEAN = [0.0596, 0.0619, 0.0622];
const VER = '1';

function blankArray() { const t = new THREE.DataArrayTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, 1); t.needsUpdate = true; return t; }
function blank2D() { const t = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); t.needsUpdate = true; return t; }

// delade uniforms: alla material uppdateras när texturerna har laddats, utan att shadrarna byggs om
export const U = {
  uDetC: { value: blankArray() }, uDetN: { value: blankArray() }, uDetOn: { value: 0 }, uDetNS: { value: 1 },
  uTile: { value: TILE }, uMean: { value: MEAN.map(m => new THREE.Vector3(...m)) },
  uAsC: { value: blank2D() }, uAsN: { value: blank2D() }, uAsMean: { value: new THREE.Vector3(...ASPH_MEAN) },
};

const HEAD = /* glsl */`
uniform sampler2DArray uDetC; uniform sampler2DArray uDetN;
uniform float uDetOn; uniform float uDetNS; uniform float uTile[13]; uniform vec3 uMean[13];
mat3 detTBN(vec3 p, vec3 n, vec2 uv) { // tangentram från derivator (ingen tangent behövs)
  vec3 q0 = dFdx(p), q1 = dFdy(p); vec2 s0 = dFdx(uv), s1 = dFdy(uv);
  vec3 q1p = cross(q1, n), q0p = cross(n, q0);
  vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
  float d = max(dot(T, T), dot(B, B)); float sc = d == 0.0 ? 0.0 : inversesqrt(d);
  return mat3(T * sc, B * sc, n);
}
vec3 detN(vec2 rg, float k) { vec2 xy = (rg * 2.0 - 1.0) * vec2(1.0, -1.0) * k; return vec3(xy, sqrt(max(0.001, 1.0 - dot(xy, xy)))); }
`;

// medelfärgen (linjär) i en canvastextur: den gamla texturen tonas mot den nära kameran, så att ljusheten inte hoppar
export function texMean(tex) {
  const img = tex && tex.image; if (!img || !img.width) return new THREE.Vector3(1, 1, 1);
  const cv = document.createElement('canvas'); cv.width = cv.height = 16; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 16, 16);
  const d = g.getImageData(0, 0, 16, 16).data, m = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += d[i + k];
  const lin = v => { v /= 255 * 256; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return tex.colorSpace === THREE.SRGBColorSpace ? new THREE.Vector3(lin(m[0]), lin(m[1]), lin(m[2])) : new THREE.Vector3(m[0], m[1], m[2]).divideScalar(255 * 256);
}

function patch(mat, key, fn) {
  mat.onBeforeCompile = sh => { Object.assign(sh.uniforms, U, mat.userData.U || {}); fn(sh); };
  mat.customProgramCacheKey = () => key;
  mat.userData.keepMat = true; return mat;
}

// Hus, murar och annat byggt med merge(): attributen dlay (lager + 1, 0 = inget) och duv (meter).
export function objectMat(opts = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0, ...opts });
  m.userData.U = { uDetFar: { value: 220 } };
  return patch(m, 'nr-det-obj', sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float dlay; attribute vec2 duv; flat varying float vDL; varying vec2 vDUv; varying float vDZ;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDL = dlay; vDUv = duv; vDZ = -mvPosition.z;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + HEAD + 'uniform float uDetFar; flat varying float vDL; varying vec2 vDUv; varying float vDZ;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        int dL = int(vDL + 0.5) - 1; float dk = 0.0; vec4 dNr = vec4(0.5, 0.5, 0.8, 1.0);
        vec2 dgx = dFdx(vDUv), dgy = dFdy(vDUv);
        if (uDetOn > 0.5 && dL >= 0 && dL < 12) {
          dk = 1.0 - smoothstep(uDetFar * 0.55, uDetFar, vDZ);
          if (dk > 0.0) {
            float t = 1.0 / uTile[dL]; vec3 uvw = vec3(vDUv * t, float(dL));
            diffuseColor.rgb *= mix(vec3(1.0), textureGrad(uDetC, uvw, dgx * t, dgy * t).rgb / uMean[dL], dk);
            dNr = textureGrad(uDetN, uvw, dgx * t, dgy * t);
          }
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (dk > 0.0) roughnessFactor = mix(roughnessFactor, 0.25 + dNr.b * 0.75, dk);
        if (dL == 12) roughnessFactor = 0.07;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        mat3 dTB = detTBN(-vViewPosition, normal, vDUv);
        if (dk > 0.0) normal = normalize(dTB * detN(dNr.rg, uDetNS * dk));`);
  });
}

// Mark: upp till fyra lager per punkt (attributet dsp = vikter), lagren väljs med uTL.
export function terrainMat(mat, layers, far = 170) {
  mat.userData.U = { uTL: { value: new THREE.Vector4(...layers) }, uDetFar: { value: far }, uFadeTo: { value: texMean(mat.map) } };
  return patch(mat, 'nr-det-ter', sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 dsp; varying vec4 vSp; varying vec3 vDP; varying float vDZ;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSp = dsp; vDP = (modelMatrix * vec4(transformed, 1.0)).xyz; vDZ = -mvPosition.z;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + HEAD + 'uniform vec4 uTL; uniform float uDetFar; uniform vec3 uFadeTo; varying vec4 vSp; varying vec3 vDP; varying float vDZ;')
      .replace('#include <map_fragment>', `
        float dk = uDetOn > 0.5 ? 1.0 - smoothstep(uDetFar * 0.5, uDetFar, vDZ) : 0.0;
        #ifdef USE_MAP
          diffuseColor *= mix(texture2D(map, vMapUv), vec4(uFadeTo, 1.0), dk * 0.85); // den gamla kornigheten tonas ut nära
        #endif`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // branta väggar (klippor, kanjoner): texturen läggs från sidan i stället för uppifrån, så att den inte dras ut
        #ifdef FLAT_SHADED
          vec3 dwn = abs(normalize(cross(dFdx(vDP), dFdy(vDP))));
        #else
          vec3 dwn = abs(inverseTransformDirection(normalize(vNormal), viewMatrix)); // mjuk normal: bytet följer jämna kurvor
        #endif
        vec2 vDUv = dwn.y > 0.55 ? vDP.xz : (dwn.x > dwn.z ? vDP.zy : vDP.xy);
        vec2 dgx = dFdx(vDUv), dgy = dFdy(vDUv); vec3 dc = vec3(0.0); vec4 dn = vec4(0.0); float ws = 0.0;
        if (dk > 0.0) {
          // två skalor av samma foto blandas i mjuka fläckar, så att mönstret inte upprepar sig
          float mb = smoothstep(0.35, 0.65, 0.5 + 0.28 * sin(vDUv.x * 0.071 + 2.1 * sin(vDUv.y * 0.043)) + 0.28 * sin(vDUv.y * 0.093 + 1.7 * sin(vDUv.x * 0.057)));
          mb = max(mb, smoothstep(20.0, 80.0, vDZ)); // längre bort bara den stora skalan
          for (int i = 0; i < 4; i++) {
            float w = vSp[i];
            if (w > 0.03) {
              int Li = int(uTL[i] + 0.5); float t = 1.0 / uTile[Li], t2 = t * 0.37; vec3 uvw = vec3(vDUv * t, float(Li)), uv2 = vec3(mat2(0.8, 0.6, -0.6, 0.8) * vDUv * t2, float(Li));
              vec3 c1 = vec3(0.0); vec4 m1 = vec4(0.0); // bara den skala som syns läses
              if (mb < 0.98) { c1 += (1.0 - mb) * textureGrad(uDetC, uvw, dgx * t, dgy * t).rgb; m1 += (1.0 - mb) * textureGrad(uDetN, uvw, dgx * t, dgy * t); }
              if (mb > 0.02) { c1 += mb * textureGrad(uDetC, uv2, dgx * t2, dgy * t2).rgb; m1 += mb * textureGrad(uDetN, uv2, dgx * t2, dgy * t2); }
              float cs = (mb < 0.98 ? 1.0 - mb : 0.0) + (mb > 0.02 ? mb : 0.0); dc += w * c1 / cs / uMean[Li]; dn += w * m1 / cs; ws += w;
            }
          }
          diffuseColor.rgb *= mix(vec3(1.0), dc + vec3(1.0 - ws), dk);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (ws > 0.0) roughnessFactor = mix(roughnessFactor, 0.3 + dn.b / ws * 0.7, dk * ws);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        mat3 dTB = detTBN(-vViewPosition, normal, vDUv);
        if (ws > 0.0) normal = normalize(dTB * detN(dn.rg / ws, uDetNS * dk * ws));`);
  });
}

// Ytor med egna uv (vägren, trottoar): ett lager, uv * rep ger meter. fadeMap tonar ut den gamla texturen nära.
export function uvMat(mat, layer, rep, { fadeMap = 0, far = 200 } = {}) {
  mat.userData.U = { uLay: { value: layer }, uRep: { value: rep }, uFade: { value: fadeMap }, uDetFar: { value: far }, uFadeTo: { value: texMean(mat.map) } };
  return patch(mat, 'nr-det-uv', sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vDZ;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDZ = -mvPosition.z;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + HEAD + 'uniform float uLay; uniform vec2 uRep; uniform float uFade; uniform float uDetFar; uniform vec3 uFadeTo; varying float vDZ;')
      .replace('#include <map_fragment>', `
        float dk = uDetOn > 0.5 ? 1.0 - smoothstep(uDetFar * 0.5, uDetFar, vDZ) : 0.0;
        vec2 dUv = vMapUv * uRep; vec2 dgx = dFdx(dUv), dgy = dFdy(dUv); int dL = int(uLay + 0.5);
        float t = 1.0 / uTile[dL]; vec3 uvw = vec3(dUv * t, float(dL)); vec4 dNr = vec4(0.5, 0.5, 0.8, 1.0);
        diffuseColor *= mix(texture2D(map, vMapUv), vec4(uFadeTo, 1.0), dk * uFade);
        if (dk > 0.0) {
          diffuseColor.rgb *= mix(vec3(1.0), textureGrad(uDetC, uvw, dgx * t, dgy * t).rgb / uMean[dL], dk);
          dNr = textureGrad(uDetN, uvw, dgx * t, dgy * t);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (dk > 0.0) roughnessFactor = mix(roughnessFactor, 0.3 + dNr.b * 0.7, dk);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        mat3 dTB = detTBN(-vViewPosition, normal, dUv);
        if (dk > 0.0) normal = normalize(dTB * detN(dNr.rg, uDetNS * dk));`);
  });
}

// Vägen: riktig asfalt i 1024 px. Linjer, lagningar och hjulspår kommer från appens egen textur.
export function roadMat(mat, rep) {
  mat.userData.U = { uRep: { value: rep }, uWet: { value: 0 }, uRfT: { value: null }, uRfM: { value: new THREE.Matrix4() } }; // uWet: våt asfalt på natten (0–1)
  return patch(mat, 'nr-det-road', sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vRf; varying vec3 vRw; uniform mat4 uRfM;').replace('#include <project_vertex>', '#include <project_vertex>\nvRw = (modelMatrix * vec4(transformed, 1.0)).xyz; vRf = uRfM * vec4(vRw, 1.0);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + HEAD + 'uniform sampler2D uAsC; uniform sampler2D uAsN; uniform vec3 uAsMean; uniform vec2 uRep; uniform float uWet; uniform sampler2D uRfT; varying vec4 vRf; varying vec3 vRw;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 aUv = vMapUv * uRep; vec4 aN = vec4(0.5, 0.5, 0.8, 1.0);
        if (uDetOn > 0.5) { diffuseColor.rgb *= pow(texture(uAsC, aUv).rgb / uAsMean, vec3(1.35)); aN = texture(uAsN, aUv); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (uDetOn > 0.5) roughnessFactor = 0.35 + aN.b * 0.65;
        // våt väg: mörkare och blank (pölar där asfalten är slätast)
        if (uWet > 0.0) { float pud = smoothstep(0.45, 0.75, aN.b); roughnessFactor = mix(roughnessFactor, mix(0.22, 0.06, pud), uWet); diffuseColor.rgb *= mix(1.0, 0.55, uWet); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        mat3 aTB = detTBN(-vViewPosition, normal, aUv);
        if (uDetOn > 0.5) { vec2 xy = (aN.rg * 2.0 - 1.0) * uDetNS * 1.4; normal = normalize(aTB * vec3(xy, sqrt(max(0.001, 1.0 - dot(xy, xy))))); }`)
      // speglingen av neon och lampor: utdragen på höjden, krusad av asfaltens korn och starkast i pölarna
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uWet > 0.0 && vRf.w > 0.0) {
          vec3 vd = normalize(cameraPosition - vRw); float fr = 0.05 + 0.75 * pow(1.0 - max(vd.y, 0.0), 4.0);
          float pn = sin(vRw.x * 0.31 + 1.7 * sin(vRw.z * 0.23)) * sin(vRw.z * 0.37 + 1.3 * sin(vRw.x * 0.19)), pool = smoothstep(-0.15, 0.55, pn);
          vec2 ruv = vRf.xy / vRf.w, rip = (aN.rg - 0.5) * mix(vec2(0.075, 0.12), vec2(0.012, 0.02), pool); float ln = mix(0.06, 0.02, pool); vec3 rf = vec3(0.0); float rw = 0.0;
          for (int i = -3; i <= 3; i++) { float k = float(i), w = exp(-k * k * 0.16); vec3 q = texture2D(uRfT, ruv + rip + vec2(rip.y * 0.08 * k, k * ln)).rgb; rf += min(q, vec3(4.0)) * w; rw += w; }
          totalEmissiveRadiance += rf / rw * fr * mix(0.75, 1.25, pool) * uWet;
        }`);
  });
}

// ---------- geometri: lager och detalj-uv ----------
// Lådprojektion i delens egna koordinater (före flytt och vridning), så att paneler står upp
// och takpannorna följer taket. Ger meter.
export function boxUV(geo, layer) {
  const p = geo.attributes.position, n = p.count, uv = new Float32Array(n * 2), dl = new Float32Array(n).fill(layer + 1);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), f = new THREE.Vector3();
  for (let i = 0; i + 2 < n; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    f.subVectors(b, a).cross(c.clone().sub(a)); const ax = Math.abs(f.x), ay = Math.abs(f.y), az = Math.abs(f.z);
    for (let k = 0; k < 3; k++) {
      const x = p.getX(i + k), y = p.getY(i + k), z = p.getZ(i + k);
      const [u, v] = ay >= ax && ay >= az ? [z, x] : ax >= az ? [z, y] : [x, y];
      uv[(i + k) * 2] = u; uv[(i + k) * 2 + 1] = v;
    }
  }
  geo.setAttribute('duv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('dlay', new THREE.BufferAttribute(dl, 1));
  return geo;
}

// ---------- laddning ----------
let loading = null;
async function pixels(url, w, h) {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0); bmp.close && bmp.close();
  return new Uint8Array(g.getImageData(0, 0, w, h).data.buffer);
}
export function load(renderer) {
  if (loading) return loading;
  const an = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const arr = (data, srgb) => {
    const t = new THREE.DataArrayTexture(data, 512, 512, 12);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true; t.anisotropy = an; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
  };
  const tl = new THREE.TextureLoader();
  const tex2 = (url, srgb) => tl.loadAsync(url).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = an; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; });
  loading = Promise.all([
    pixels('assets/tex/detail_c.jpg?v=' + VER, 512, 512 * 12), pixels('assets/tex/detail_n.jpg?v=' + VER, 512, 512 * 12),
    tex2('assets/tex/asphalt_c.jpg?v=' + VER, true), tex2('assets/tex/asphalt_n.jpg?v=' + VER, false),
  ]).then(([c, n, ac, anrm]) => {
    U.uDetC.value = arr(c, true); U.uDetN.value = arr(n, false); U.uAsC.value = ac; U.uAsN.value = anrm; U.uDetOn.value = 1;
    return true;
  }).catch(e => { console.warn('Texturer kunde inte laddas', e); return false; });
  return loading;
}
