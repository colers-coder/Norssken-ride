// Fotoskannade klippblock och växter (Poly Haven, CC0) och palmer med riktiga blad.
// Allt delar två atlaser (assets/scan), så att det blir få material och få ritanrop.
import * as THREE from './vendor/three.module.min.js';

const DIR = 'assets/scan/', V = 1, U = { t: { value: 0 } };
export let ok = false, rockMat = null, leafMat = null;
let FOREST = false; // skogens växtatlas är laddad (inte öknens)
export const wind = U.t;
let ROCKS = null, PL = null, bin = null, plImg = null;
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const rng = s => () => (s = Math.imul(s ^ s >>> 15, 1 | s), s ^= s + Math.imul(s ^ s >>> 7, 61 | s), ((s ^ s >>> 14) >>> 0) / 4294967296);

let loading = null;
// set: 'plants' (öknen: palmer, buskar) eller 'forest' (granar, björkar, ormbunkar). Gräset finns i båda.
export function load(renderer, hq, set = 'plants') {
  if (loading) return loading;
  const an = Math.min(8, renderer.capabilities.getMaxAnisotropy()), tl = new THREE.TextureLoader(), q = '?v=' + V;
  const tex = (f, srgb) => tl.loadAsync(DIR + f + q).then(t => { t.flipY = false; t.anisotropy = an; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; });
  const js = f => fetch(DIR + f + q).then(r => { if (!r.ok) throw new Error(f); return r; });
  return loading = Promise.all([js('rocks.json').then(r => r.json()), js('rocks.bin').then(r => r.arrayBuffer()), js(set + '.json').then(r => r.json()), tex('rocks_c.jpg', true), hq ? tex('rocks_n.jpg', false) : null, tex(set + '.webp', true)])
    .then(([m, b, p, rc, rn, pt]) => { ROCKS = new Map(m.map(x => [x.n, x])); bin = b; PL = p; plImg = pt.image; FOREST = set === 'forest'; mats(rc, rn, pt, hq, set === 'forest'); return ok = true; })
    .catch(e => { console.warn('Skannade modeller kunde inte laddas', e); return false; });
}

function mats(rc, rn, pt, hq, forest) {
  if (hq) {
    rockMat = new THREE.MeshStandardMaterial({ map: rc, normalMap: rn, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.92, side: THREE.DoubleSide });
    rockMat.onBeforeCompile = sh => { // normalkartan har x och y; z räknas ut och blått är skugga i springorna
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `
        vec3 nTex = texture2D(normalMap, vNormalMapUv).xyz; vec2 nxy = (nTex.xy * 2.0 - 1.0) * normalScale; normal = normalize(tbn * vec3(nxy, sqrt(max(0.05, 1.0 - dot(nxy, nxy)))));
        diffuseColor.rgb *= mix(0.55, 1.0, nTex.z);`);
    };
  } else rockMat = new THREE.MeshLambertMaterial({ map: rc });
  leafMat = new THREE.MeshLambertMaterial({ map: pt, side: THREE.DoubleSide, vertexColors: true, alphaTest: 0.45, alphaToCoverage: true });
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
        diffuseColor.a *= 1. + lod * LODA; diffuseColor.a = clamp((diffuseColor.a - 0.45) / max(fwidth(diffuseColor.a), 0.0001) + 0.5, 0., 1.); if (diffuseColor.a < 0.5) discard;`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  leafMat.defines = { LODA: forest ? '0.11' : '0.2' }; // granens barr får inte klumpa ihop sig på håll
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
  build() { const g = new THREE.BufferGeometry(), f = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); f('position', this.p, 3); f('normal', this.n, 3); f('uv', this.u, 2); f('color', this.c, 3); f('sway', this.w, 1); g.computeBoundingSphere(); return g; }
}
// korsade bilder av en skannad växt; h = höjd i meter
export function plant(key, h, planes = 3, sway = 0.4) {
  const [x, y, w, hh] = PL[key].r, W = h * w / hh, b = new LB();
  for (let k = 0; k < planes; k++) {
    const a = k * Math.PI / planes + 0.2, dx = Math.cos(a), dz = Math.sin(a), n = (sx, t) => v3(dx * sx * 0.45, 0.75 + t * 0.2, dz * sx * 0.45).normalize();
    const c = (sx, t) => [v3(dx * sx * W / 2, t * h - 0.03 * h, dz * sx * W / 2), n(sx, t), x + (sx + 1) / 2 * w, y + (1 - t) * hh, 1, t * sway];
    b.quad(c(-1, 0), c(1, 0), c(1, 1), c(-1, 1));
  }
  const g = b.build(); g.userData.maxD = h > 3 ? 700 : (FOREST ? 90 : 230) + h * 110; return g;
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

// ---------- skogen ----------
// Bild av ett helt träd på korsade ytor, för allt som står långt bort. Normalerna pekar utåt så att trädet får en ljus och en mörk sida.
function crossed(key, h, planes = 3) {
  const [x, y, w, hh] = PL[key].r, W = h * w / hh, b = new LB();
  for (let k = 0; k < planes; k++) {
    const a = k * Math.PI / planes, dx = Math.cos(a), dz = Math.sin(a);
    const c = (sx, t) => [v3(dx * sx * W / 2, t * h, dz * sx * W / 2), v3(dx * sx * 0.8, 0.55, dz * sx * 0.8).normalize(), x + 2 + (sx + 1) / 2 * (w - 4), y + 2 + (1 - t) * (hh - 4), 1, 0];
    b.quad(c(-1, 0), c(0, 0), c(0, 1), c(-1, 1)); b.quad(c(0, 0), c(1, 0), c(1, 1), c(0, 1));
  }
  return b.build();
}
function trunk(b, key, pts, rad, RAD, rep, dark = 1) { // stam eller gren med fotad bark, delad i bitar så att barken inte dras ut
  const bk = PL[key].r, N = pts.length - 1;
  for (let i = 0; i < N; i++) for (let k = 0; k < RAD; k++) {
    const q = (ii, kk) => { const a = kk / RAD * Math.PI * 2, n = v3(Math.cos(a), 0, Math.sin(a)), t = ii / N, u = kk * rep / RAD; return [pts[ii].clone().addScaledVector(n, rad(t)), n, bk[0] + 3 + (u > 1 ? 2 - u : u) * (bk[2] - 6), bk[1] + 3 + (ii === i ? 1 : 0) * (bk[3] - 6), dark, 0]; };
    b.quad(q(i, k), q(i + 1, k), q(i + 1, k + 1), q(i, k + 1));
  }
}
// Gran: kransar av grenar som hänger nedåt och pekar upp i spetsen, tätare och kortare mot toppen
export function spruceGeo({ h = 12, seed = 1, wide = 1 } = {}) {
  const r = rng(seed * 6151 + 3), b = new LB(), pts = []; for (let i = 0; i <= 8; i++) pts.push(v3(0, i / 8 * h * 0.97, 0));
  trunk(b, 'barkS', pts, t => 0.2 * h / 12 * (1 - t * 0.94) + 0.07 * Math.exp(-t * 26), 7, 2, 0.85);
  let y = h * 0.045, az = r() * 6;
  while (y < h * 0.985) {
    const t = y / h, L0 = wide * h * (0.028 + 0.15 * Math.pow(1 - t, 0.82)) * (t < 0.12 ? 0.8 + t * 1.6 : 1), n = t > 0.93 ? 4 : t > 0.6 ? 6 : 7;
    for (let k = 0; k < n; k++) {
      az += 6.283 / n + (r() - 0.5) * 0.5; const L = L0 * (0.68 + r() * 0.52), wd = L * (0.3 + r() * 0.1) + 0.08, y0 = y + (r() - 0.5) * 0.42, [fx, fy, fw, fh] = PL[r() < 0.5 ? 'bough1' : 'bough2'].r;
      const dir = v3(Math.cos(az), 0, Math.sin(az)), sd = v3(-Math.sin(az), 0, Math.cos(az)), e0 = -0.42 + t * 1.25 + (r() - 0.5) * 0.16, SG = 3, fold = 0.75 + r() * 0.5 - t * 0.6, rows = [];
      let px = 0.02, py = y0; for (let j = 0; j <= SG; j++) { const u = j / SG, e = e0 + (u - 0.35) * 0.42 * (1 - t); if (j) { px += Math.cos(e) * L / SG; py += Math.sin(e) * L / SG; } rows.push({ u, p: v3(dir.x * px, py, dir.z * px), up: v3(-Math.sin(e) * dir.x, Math.cos(e), -Math.sin(e) * dir.z) }); }
      const pt = (R, s) => { const p = R.p.clone().addScaledVector(sd, s * wd).addScaledVector(R.up, -Math.abs(s) * wd * fold), ao = (0.42 + 0.7 * Math.pow(R.u, 0.8)) * (0.82 + t * 0.22) * (s ? 0.94 : 1);
        return [p, v3(dir.x * 0.75 + sd.x * s * 0.35, 0.62 + t * 0.1, dir.z * 0.75 + sd.z * s * 0.35).normalize(), fx + 4 + (s + 1) / 2 * (fw - 8), fy + 4 + (1 - R.u) * (fh - 8), ao, R.u * R.u * 0.5 * (0.4 + t)]; };
      for (let j = 0; j < SG; j++) for (const [s0, s1] of [[-1, 0], [0, 1]]) b.quad(pt(rows[j], s0), pt(rows[j], s1), pt(rows[j + 1], s1), pt(rows[j + 1], s0));
    }
    y += h * (0.024 + 0.014 * (1 - t));
  }
  return b.build();
}
// Björk: vit stam som delar sig, och hängande kvistar runt en luftig krona
export function birchGeo({ h = 11, seed = 1, cards = 74, spread = 1 } = {}) {
  const r = rng(seed * 4177 + 9), b = new LB(), pts = [], lx = (r() - 0.5) * 0.9, lz = (r() - 0.5) * 0.9; for (let i = 0; i <= 7; i++) { const t = i / 7; pts.push(v3(lx * t * t + Math.sin(t * 5 + seed) * 0.07, t * h * 0.88, lz * t * t)); }
  trunk(b, 'barkB', pts, t => 0.15 * h / 11 * (1 - t * 0.86) + 0.05 * Math.exp(-t * 22), 8, 2);
  const ends = []; for (let k = 0; k < 9; k++) { const t = 0.32 + k * 0.062, a = k * 2.4 + r(), p = pts[Math.min(6, Math.floor(t * 7))].clone(); p.y = t * h * 0.88; const L = spread * (1.9 - t * 1.1) * (0.8 + r() * 0.4), e = p.clone().add(v3(Math.cos(a) * L, L * 0.95, Math.sin(a) * L)); trunk(b, 'barkB', [p, p.clone().lerp(e, 0.5).add(v3(0, -0.08, 0)), e], u => 0.045 * (1 - u * 0.75), 4, 1, 0.8); ends.push(e); }
  const C0 = v3(lx * 0.6, h * 0.66, lz * 0.6), A = 2.25 * spread, B = h * 0.36;
  for (let k = 0; k < cards; k++) { // jämnt spridda i kronans yttre halva
    const u = (k + 0.5) / cards, th = k * 2.39996, cy = 1 - 2 * u, sr = Math.sqrt(1 - cy * cy), q = 0.55 + 0.45 * Math.sqrt(r()), n = v3(Math.cos(th) * sr, cy, Math.sin(th) * sr), sh = cy < 0 ? 1 - cy * -0.12 : 1 - cy * 0.32;
    const P = v3(C0.x + n.x * A * q * sh, C0.y + n.y * B * q, C0.z + n.z * A * q * sh), S = (1.25 + r() * 0.7) * (0.8 + spread * 0.2), a = th + (r() - 0.5) * 1.6 + Math.PI / 2, dx = Math.cos(a), dz = Math.sin(a), [fx, fy, fw, fh] = PL[r() < 0.5 ? 'leaf1' : 'leaf2'].r;
    const nn = v3(n.x * 0.9, n.y * 0.5 + 0.55, n.z * 0.9).normalize(), ao = 0.5 + 0.5 * q * (0.72 + 0.28 * (n.y * 0.5 + 0.5)), til = (r() - 0.5) * 0.5;
    const c = (sx, t) => [v3(P.x + dx * sx * S / 2 + n.x * til * t * S, P.y + (t - 0.62) * S, P.z + dz * sx * S / 2 + n.z * til * t * S), nn, fx + 3 + (sx + 1) / 2 * (fw - 6), fy + 3 + (1 - t) * (fh - 6), ao * (0.82 + t * 0.18), 0.9 - t * 0.5];
    b.quad(c(-1, 0), c(1, 0), c(1, 1), c(-1, 1));
  }
  return b.build();
}
const withFar = (g, key, h, d) => { g.userData.lod = crossed(key, h); g.userData.lodD = d; return g; };
export const spruce = k => withFar(spruceGeo(TREES[k]), k, TREES[k].h, 60), birch = () => withFar(birchGeo(TREES.impB), 'impB', TREES.impB.h, 75);
export const TREES = { imp1: { h: 12, seed: 3 }, imp2: { h: 12, seed: 8, wide: 0.8 }, impB: { h: 11, seed: 4 } };
export const hasFar = () => !!(PL && PL.imp1);
export const farTree = key => { const g = crossed(key, TREES[key].h, 2); g.userData.cell = 1000; return g; }; // skogen långt från vägen
// Lövbuske: samma kvistar i en låg rund form
export function bush(seed, h = 1.5) { const r = rng(seed * 733 + 5), b = new LB(); for (let k = 0; k < 15; k++) { const a = k * 2.4, q = Math.sqrt((k + 0.5) / 15), P = v3(Math.cos(a) * q * h * 0.55, h * (0.98 - q * q * 0.5), Math.sin(a) * q * h * 0.55), S = h * (0.62 + r() * 0.25), t0 = a + Math.PI / 2 + (r() - 0.5), dx = Math.cos(t0), dz = Math.sin(t0), [fx, fy, fw, fh] = PL[k % 2 ? 'leaf1' : 'leaf2'].r, nn = v3(P.x, h * 0.8, P.z).normalize();
    const c = (sx, t) => [v3(P.x + dx * sx * S / 2 + Math.cos(a) * (1 - t) * 0.16 * h, Math.max(-0.04, P.y + (t - 1) * S), P.z + dz * sx * S / 2 + Math.sin(a) * (1 - t) * 0.16 * h), nn, fx + 3 + (sx + 1) / 2 * (fw - 6), fy + 3 + (1 - t) * (fh - 6), 0.42 + t * 0.55, t * 0.4]; b.quad(c(-1, 0), c(1, 0), c(1, 1), c(-1, 1)); }
  const g = b.build(); g.userData.maxD = 420; return g; }

// Ritar en skannad växt på en canvas (till grästuvorna som fyller vägkanterna).
export function draw(ctx, key, x, y, w, h, flip) { const [a, b, c, d] = PL[key].r; ctx.save(); ctx.translate(x + w / 2, y); if (flip) ctx.scale(-1, 1); ctx.drawImage(plImg, a, b, c, d, -w / 2, 0, w, h); ctx.restore(); }
