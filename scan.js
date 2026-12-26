// Fotoskannade klippblock och växter (Poly Haven, CC0) och palmer med riktiga blad.
// Allt delar två atlaser (assets/scan), så att det blir få material och få ritanrop.
import * as THREE from './vendor/three.module.min.js';

const DIR = 'assets/scan/', V = 1, U = { t: { value: 0 } };
export let ok = false, rockMat = null, leafMat = null;
export const wind = U.t;
let ROCKS = null, PL = null, bin = null, plImg = null;
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const rng = s => () => (s = Math.imul(s ^ s >>> 15, 1 | s), s ^= s + Math.imul(s ^ s >>> 7, 61 | s), ((s ^ s >>> 14) >>> 0) / 4294967296);

let loading = null;
export function load(renderer, hq) {
  if (loading) return loading;
  const an = Math.min(8, renderer.capabilities.getMaxAnisotropy()), tl = new THREE.TextureLoader(), q = '?v=' + V;
  const tex = (f, srgb) => tl.loadAsync(DIR + f + q).then(t => { t.flipY = false; t.anisotropy = an; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; });
  const js = f => fetch(DIR + f + q).then(r => { if (!r.ok) throw new Error(f); return r; });
  return loading = Promise.all([js('rocks.json').then(r => r.json()), js('rocks.bin').then(r => r.arrayBuffer()), js('plants.json').then(r => r.json()), tex('rocks_c.jpg', true), hq ? tex('rocks_n.jpg', false) : null, tex('plants.webp', true)])
    .then(([m, b, p, rc, rn, pt]) => { ROCKS = new Map(m.map(x => [x.n, x])); bin = b; PL = p; plImg = pt.image; mats(rc, rn, pt, hq); return ok = true; })
    .catch(e => { console.warn('Skannade modeller kunde inte laddas', e); return false; });
}

function mats(rc, rn, pt, hq) {
  if (hq) {
    rockMat = new THREE.MeshStandardMaterial({ map: rc, normalMap: rn, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.92, side: THREE.DoubleSide });
    rockMat.onBeforeCompile = sh => { // normalkartan har x och y; z räknas ut och blått är skugga i springorna
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `
        vec3 nTex = texture2D(normalMap, vNormalMapUv).xyz; vec2 nxy = (nTex.xy * 2.0 - 1.0) * normalScale; normal = normalize(tbn * vec3(nxy, sqrt(max(0.05, 1.0 - dot(nxy, nxy)))));
        diffuseColor.rgb *= mix(0.55, 1.0, nTex.z);`);
    };
  } else rockMat = new THREE.MeshLambertMaterial({ map: rc });
  leafMat = new THREE.MeshLambertMaterial({ map: pt, side: THREE.DoubleSide, alphaTest: 0.45, alphaToCoverage: true });
  leafMat.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.t;
    sh.vertexShader = 'uniform float uTime; attribute float sway;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec4 ip = instanceMatrix * vec4(0., 0., 0., 1.);
      #else
        vec4 ip = vec4(0.);
      #endif
      float wv = sin(uTime * 1.3 + ip.x * 0.21 + ip.z * 0.17 + position.x * 0.6) + 0.5 * sin(uTime * 2.9 + ip.x + position.z * 0.9);
      transformed.x += wv * sway * 0.09; transformed.y += wv * sway * 0.05; transformed.z += cos(uTime * 1.1 + ip.z * 0.3) * sway * 0.06;`);
    // Bladens täthet hålls även i små storlekar, kanten är en pixel bred, och baksidan får samma ljus som framsidan.
    sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `
        vec2 lx = dFdx(vMapUv) * 2048., ly = dFdy(vMapUv) * 2048.; float lod = max(0., 0.5 * log2(max(dot(lx, lx), dot(ly, ly))));
        diffuseColor.a *= 1. + lod * 0.2; diffuseColor.a = clamp((diffuseColor.a - 0.45) / max(fwidth(diffuseColor.a), 0.0001) + 0.5, 0., 1.); if (diffuseColor.a < 0.5) discard;`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  for (const m of [rockMat, leafMat]) m.userData.keep = true;
}

// ---------- stenar ----------
const RC = new Map();
export function rock(n) {
  if (RC.has(n)) return RC.get(n);
  const mk = l => {
    const g = new THREE.BufferGeometry(), P = new Uint16Array(bin, l.P, l.v * 3), p = new Float32Array(l.v * 3); for (let i = 0; i < p.length; i++) p[i] = l.mn[i % 3] + P[i] / 65535 * (l.mx[i % 3] - l.mn[i % 3]);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bin, l.N, l.v * 3), 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(bin, l.U, l.v * 2), 2, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, l.I, l.i), 1)); g.computeBoundingSphere(); return g;
  };
  const e = ROCKS.get(n), g = mk(e.lods[0]); g.userData.lod = mk(e.lods[1]); g.userData.lodD = n.startsWith('cliff') ? 170 : 70; if (!n.startsWith('cliff')) g.userData.maxD = 620; RC.set(n, g); return g;
}

// ---------- blad och växter ----------
const S = 2048;
class LB { // samlar trianglar med uv ur atlasen, normal, färg och hur mycket vinden tar
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.w = []; }
  v(p, n, u, v, c = 1, w = 0) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u / S, v / S); this.c.push(c, c, c); this.w.push(w); }
  quad(a, b, c, d) { for (const k of [a, b, c, a, c, d]) this.v(...k); }
  build() { const g = new THREE.BufferGeometry(), f = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); f('position', this.p, 3); f('normal', this.n, 3); f('uv', this.u, 2); f('sway', this.w, 1); g.computeBoundingSphere(); return g; }
}
// korsade bilder av en skannad växt; h = höjd i meter
export function plant(key, h, planes = 3, sway = 0.4) {
  const [x, y, w, hh] = PL[key].r, W = h * w / hh, b = new LB();
  for (let k = 0; k < planes; k++) {
    const a = k * Math.PI / planes + 0.2, dx = Math.cos(a), dz = Math.sin(a), n = (sx, t) => v3(dx * sx * 0.45, 0.75 + t * 0.2, dz * sx * 0.45).normalize();
    const c = (sx, t) => [v3(dx * sx * W / 2, t * h - 0.03 * h, dz * sx * W / 2), n(sx, t), x + (sx + 1) / 2 * w, y + (1 - t) * hh, 1, t * sway];
    b.quad(c(-1, 0), c(1, 0), c(1, 1), c(-1, 1));
  }
  const g = b.build(); g.userData.maxD = h > 3 ? 700 : 230 + h * 110; return g;
}
// palm: stam med fotad bark och krona av böjda, V-vikta blad
function palmGeo({ h, lean, fronds, seed, crown, thick }, far) {
  const r = rng(seed * 7919 + 13), b = new LB(), N = far ? 4 : 11, RAD = far ? 5 : 9, bk = PL.bark.r, pts = []; for (let i = 0; i <= N; i++) { const t = i / N; pts.push(v3(lean * h * Math.pow(t, 1.8), t * h, 0)); }
  const rad = t => thick * (0.17 - 0.05 * t + 0.13 * Math.exp(-t * 14) + 0.05 * Math.exp(-Math.pow((t - 0.98) / 0.05, 2)));
  for (let i = 0; i < N; i++) for (let k = 0; k < RAD; k++) {
    const q = (ii, kk) => { const a = kk / RAD * Math.PI * 2, n = v3(Math.cos(a), 0, Math.sin(a)), t = ii / N; return [pts[ii].clone().addScaledVector(n, rad(t)), n, bk[0] + 3 + (kk / RAD) * (bk[2] - 6), bk[1] + 3 + (ii === i ? 1 : 0) * (bk[3] - 6), 1, t * t * 0.25]; };
    b.quad(q(i, k), q(i + 1, k), q(i + 1, k + 1), q(i, k + 1));
  }
  const top = pts[N], F = far ? Math.round(fronds * 0.55) : fronds, SG = far ? 3 : 7;
  for (let f = 0; f < F; f++) {
    const u = f / F, az = f * 2.39996 + r() * 0.3, el = 1.25 - u * 1.75 + (r() - 0.5) * 0.2; // unga blad uppåt i mitten, gamla hänger
    const dead = u > 0.9, key = dead ? 'frond3' : f % 2 ? 'frond1' : 'frond2', [fx, fy, fw, fh] = PL[key].r;
    const L = crown * (dead ? 2.3 : 2.9 + r() * 0.8 + Math.sin(u * 3) * 0.5), wd = L * 0.19 * (far ? 1.5 : 1.12), bend = 0.75 + u * 0.6 + r() * 0.3;
    const dir = v3(Math.cos(az), 0, Math.sin(az)), side = v3(-Math.sin(az), 0, Math.cos(az)), fold = 0.42, tw = (r() - 0.5) * 0.5;
    const row = j => { const t = j / SG, e = el - bend * t * t * 1.25, P = top.clone(); // integrera bågen
      let x = 0.05, y = 0; const n = 8; for (let k = 0; k < n; k++) { const tt = (k + 0.5) / n * t, ee = el - bend * tt * tt * 1.25; x += Math.cos(ee) * L * t / n; y += Math.sin(ee) * L * t / n; }
      P.addScaledVector(dir, x); P.y += y; const up = v3(-Math.sin(e) * dir.x, Math.cos(e), -Math.sin(e) * dir.z), sd = side.clone().applyAxisAngle(dir, tw * t); return { P, up, sd, t }; };
    const pt = (R, s) => { const p = R.P.clone().addScaledVector(R.sd, s * wd).addScaledVector(R.up, -Math.abs(s) * wd * fold); const n = R.up.clone().multiplyScalar(0.8).addScaledVector(R.sd, s * 0.35).add(v3(dir.x * 0.25, 0.45, dir.z * 0.25)).normalize();
      return [p, n, fx + 6 + (s + 1) / 2 * (fw - 12), fy + 4 + (1 - R.t) * (fh - 8), 1, R.t * R.t * 1.6 + 0.25]; };
    let pv = row(0); for (let j = 1; j <= SG; j++) { const c = row(j); b.quad(pt(pv, -1), pt(pv, 0), pt(c, 0), pt(c, -1)); b.quad(pt(pv, 0), pt(pv, 1), pt(c, 1), pt(c, 0)); pv = c; }
  }
  return b.build();
}
export function palm(o) { const p = { h: 9, lean: 0.15, fronds: 28, seed: 1, crown: 1, thick: 1, ...o }, g = palmGeo(p, false); g.userData.lod = palmGeo(p, true); g.userData.lodD = 85; return g; }

// Ritar en skannad växt på en canvas (till grästuvorna som fyller vägkanterna).
export function draw(ctx, key, x, y, w, h, flip) { const [a, b, c, d] = PL[key].r; ctx.save(); ctx.translate(x + w / 2, y); if (flip) ctx.scale(-1, 1); ctx.drawImage(plImg, a, b, c, d, -w / 2, 0, w, h); ctx.restore(); }
