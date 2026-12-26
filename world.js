// 3D-världen: terräng, väg, sjöar, skog, byar, djur, publik, valv och himmel med norrsken.
import * as THREE from './vendor/three.module.min.js';
import { EffectComposer } from './vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from './vendor/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from './vendor/jsm/postprocessing/OutputPass.js';
import { FXAAShader } from './vendor/jsm/shaders/FXAAShader.js';
import * as R from './route.js?v=202612262213';
import * as D from './desert.js?v=202612262213';
import * as BD from './body.js?v=202612262213';
import * as MT from './mats.js?v=202612262213';
import * as SC from './scan.js?v=202612262213';
import * as LM from './landmarks.js?v=202612262213';

const { smooth } = R;
const V = () => new THREE.Vector3();

// ---------- brus ----------
function hash2(x, y) { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
function fbm(x, y, o = 5) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return s; }
function ridge(x, y) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < 4; i++) { s += a * (1 - Math.abs(vnoise(x * f + 31, y * f - 17))); f *= 2.1; a *= 0.5; } return s; }

// ---------- terränghöjd ----------
const COARSE = [];
for (let i = 0; i < R.NS; i += 25) COARSE.push([R.raw.PX[i], R.raw.PZ[i], R.raw.ELEV[i]]);
function baseField(x, z) { // mjukt fält av väghöjder (inverterat avstånd)
  let sw = 0, sh = 0;
  for (const c of COARSE) { const d2 = (c[0] - x) ** 2 + (c[1] - z) ** 2 + 2500; const w = 1 / (d2 * d2); sw += w; sh += w * c[2]; }
  return sh / sw;
}
let FLAT = 14;
const OK = R.GEOM_IS_OKEN;
// Ökenkusten: utjämnade zonvikter längs vägen (öken, stad) och vilken sida havet ligger på
const ZW = OK ? (() => {
  const n = R.NS, rd = new Float32Array(n), rc = new Float32Array(n), rr = new Float32Array(n), d = new Float32Array(n), c = new Float32Array(n), r = new Float32Array(n), sea = new Uint8Array(n), W = 60;
  for (let i = 0; i < n; i++) { const k = R.zoneAt(i * R.STEP).kind; rd[i] = k === 'desert' ? 1 : k === 'pyramid' ? 0.45 : k === 'canyon' || k === 'cliff' ? 0.12 : 0; rc[i] = k === 'city' || k === 'beach' ? 1 : 0; rr[i] = k === 'canyon' || k === 'cliff' ? 1 : k === 'pyramid' ? 0.35 : 0; const p = R.pos(i * R.STEP, -330); sea[i] = R.lakeDepth(p.x, p.z) > 0.5 ? 1 : 0; }
  let a = 0, b = 0, e = 0; for (let j = -W; j <= W; j++) { const k = (j + n) % n; a += rd[k]; b += rc[k]; e += rr[k]; }
  for (let i = 0; i < n; i++) { d[i] = a / (2 * W + 1); c[i] = b / (2 * W + 1); r[i] = e / (2 * W + 1); const o = (i - W + n) % n, q = (i + W + 1) % n; a += rd[q] - rd[o]; b += rc[q] - rc[o]; e += rr[q] - rr[o]; }
  return { d, c, r, sea };
})() : null;
const PADS = []; // plana ytor under pyramiderna
// Kanjonen: en djup ravin med röda klippväggar tvärs under vägen vid bron, ut mot havet till vänster
export const CAN = OK ? (() => {
  const s = R.CANYON_S, p = R.pos(s, 0), [tx, tz] = R.tangent(s);
  return { s, x: p.x, z: p.z, tx, tz, nx: -tz, nz: tx, floor: R.WATER - 3.5, w0: 36, half: 128 };
})() : null;
// Klippkusten: hur mycket av ett branta stup ner mot havet som ska finnas vid varje vägpunkt (0–1, mjukt längs vägen).
// Bara där havet verkligen finns på vänster sida en bit ut.
const CLW = OK ? (() => {
  const n = R.NS, a = new Float32Array(n), b = new Float32Array(n), P = new THREE.Vector3(), i0 = Math.floor(R.CLIFF[0] * n), i1 = Math.floor(R.CLIFF[1] * n);
  for (let i = i0; i < i1; i++) { R.pos(i * R.STEP, -150, P); a[i] = R.lakeDepth(P.x, P.z) > 0.6 ? 1 : 0; }
  const W = Math.round(250 / R.STEP); let sum = 0; for (let j = -W; j <= W; j++) sum += a[(j + n) % n];
  for (let i = 0; i < n; i++) { b[i] = sum / (2 * W + 1); sum += a[(i + W + 1) % n] - a[(i - W + n) % n]; }
  return b;
})() : null;
const CAN_PROF = [[0, 0], [12, 0.4], [26, 0.46], [40, 0.84], [60, 0.89], [70, 1]]; // avsatser i klippväggen (m från botten, andel av höjden)
function canyonProf(dd) { if (dd <= 0) return 0; for (let k = 1; k < CAN_PROF.length; k++) { const [d1, v1] = CAN_PROF[k], [d0, v0] = CAN_PROF[k - 1]; if (dd < d1) { const t = (dd - d0) / (d1 - d0); return v0 + (v1 - v0) * t * t * (3 - 2 * t); } } return 1; }
export function canyonCut(x, z) { // 0 = platå, 1 = kanjonens botten; .k och .w (bredd) för terrängen
  const C = CAN, rx = x - C.x, rz = z - C.z, al = rx * C.nx + rz * C.nz; // längs kanjonen (+ = inåt land, − = mot havet)
  if (al > 1300 || al < -1700) return 0;
  const far = Math.max(0, Math.abs(al) - 450), wide = 1 + far / 600; // vidgas långt från vägen så att den grova terrängen räcker till
  let ac = rx * C.tx + rz * C.tz - 70 * Math.sin(al / 380) * smooth(160, 700, Math.abs(al));
  const nz = Math.abs(al) < 140 ? 0 : (fbm(x * 0.018, z * 0.018, 2) * 9 + fbm(x * 0.06, z * 0.06, 2) * 3) * smooth(140, 300, Math.abs(al));
  const w = (C.w0 + 9 * Math.sin(al / 230) * smooth(140, 400, Math.abs(al))) * wide;
  const dd = (Math.abs(ac) - w + nz) / wide;
  return (1 - canyonProf(dd)) * (1 - smooth(950, 1250, al)); // inåt land grundas kanjonen upp och floden tar slut
}
function dunes(x, z) { // asymmetriska sanddyner: lång lovartsida, brant lä
  const w = fbm(x * 0.0009 + 7, z * 0.0009 - 3, 2) * 1.6;
  const u = (x * 0.82 + z * 0.57) / 290 + w, s = u - Math.floor(u);
  let p = s < 0.7 ? s / 0.7 : (1 - s) / 0.3; p = p * p * (3 - 2 * p);
  return p * (0.55 + 0.45 * vnoise(x * 0.0021, z * 0.0021));
}
// Avstånd till vägen långt bort, där rutnätet i route.js inte räcker till. Utan det blir åsarna en lodrät vägg.
let FARP = null;
function farDist(x, z) {
  if (!FARP) { FARP = []; for (let s = 0; s < R.L; s += 60) { const p = R.pos(s, 0); FARP.push(p.x, p.z); } }
  let b = 1e18; for (let i = 0; i < FARP.length; i += 2) { const a = FARP[i] - x, c = FARP[i + 1] - z, q = a * a + c * c; if (q < b) b = q; }
  return Math.sqrt(b);
}
export function terrainHeight(x, z, near) {
  const nr = near || R.nearest(x, z, 4);
  const road = nr.i >= 0 ? R.raw.ELEV[nr.i] : 30;
  const d = nr.i < 0 && !OK ? farDist(x, z) : nr.d;
  const base = d < 400 ? road + (baseField(x, z) - road) * smooth(0, 400, d) : baseField(x, z);
  let h;
  if (OK) {
    const zi = nr.i >= 0 ? nr.i : 0, dw = ZW.d[zi], cw = ZW.c[zi];
    h = base + fbm(x * 0.0016, z * 0.0016) * 18 * smooth(20, 260, d) * (1 - cw * 0.85)
      + dunes(x, z) * (10 + 26 * smooth(220, 1300, d)) * smooth(18, 170, d) * dw
      + (ridge(x * 0.0003, z * 0.0003) * 170 - 50) * smooth(700, 2600, d) * (1 - cw * 0.7);
  } else h = base + fbm(x * 0.0016, z * 0.0016) * 26 * smooth(20, 260, d)
    + (ridge(x * 0.0003, z * 0.0003) * 230 - 60) * smooth(600, 2600, d);
  const k = R.lakeDepth(x, z);
  if (k > 0) h = h + (R.WATER - 7 - h) * k;
  for (const p of PADS) { const dd = Math.hypot(x - p.x, z - p.z); if (dd < p.r1) h = p.h + (h - p.h) * smooth(p.r0, p.r1, dd); }
  let w = smooth(FLAT, FLAT + 100, d);
  if (OK) { const cut = canyonCut(x, z); if (cut > 0) { const fl = CAN.floor; w = Math.max(w, cut * smooth(CAN.half + 40, CAN.half, Math.abs(nr.i * R.STEP - CAN.s))); h = Math.min(h, fl + (h - fl) * (1 - cut)); } }
  let res = (road - 0.45) * (1 - w) + h * w;
  // klippkusten: stupet börjar 11–29 m från vägen och går i avsatser ner till havsbotten
  if (OK && nr.i >= 0 && CLW[nr.i] > 0) {
    const off = (x - R.raw.PX[nr.i]) * -R.raw.TZ[nr.i] + (z - R.raw.PZ[nr.i]) * R.raw.TX[nr.i];
    if (off < -8) {
      const edge = 20 + 9 * fbm(x * 0.011, z * 0.011, 2), prof = canyonProf(Math.max(0, -off - edge) * 70 / 30), bot = R.WATER - 7;
      res += (Math.min(res, bot + (road - 0.45 - bot) * (1 - prof)) - res) * CLW[nr.i];
    }
  }
  return res;
}

// Ökenkustens markfärg och materialvikter (sand, gräs, sten, plattor) för en terrängpunkt
const OKC = OK ? { sandA: new THREE.Color(0xe0b480), sandB: new THREE.Color(0xd29c64), sandC: new THREE.Color(0xb8784c), rockS: new THREE.Color(0xa06e48), lawn: new THREE.Color(0x6a9a3a), paving: new THREE.Color(0xcfc6b6), beach: new THREE.Color(0xf1e2bf), seabed: new THREE.Color(0xe6dcb4), sandRoad: new THREE.Color(0xc6a277), sandRed: new THREE.Color(0xcf8c5c),
  strata: [0xb5724a, 0xc98a5a, 0xa3633f, 0xd8a679, 0xbd7c50, 0x955a3c, 0xcf9766].map(h => new THREE.Color(h)) } : null;
const _sc = OK ? new THREE.Color() : null;
function okVert(x, y, z, slope, dist, c, nz) {
  const K = OKC, nr = R.nearest(x, z, 4), zi = nr.i >= 0 ? nr.i : 0, cw = ZW.c[zi], rw = ZW.r[zi];
  const sideSea = nr.i >= 0 && ZW.sea[zi] && ((x - R.raw.PX[zi]) * -R.raw.TZ[zi] + (z - R.raw.PZ[zi]) * R.raw.TX[zi]) < 0;
  const lk = R.LAKES[0];
  c.copy(K.sandA).lerp(K.sandB, 0.5 + nz * 0.5).lerp(K.sandC, smooth(0.06, 0.3, slope) * 0.55).lerp(K.sandRed, rw * 0.55);
  const dl = Math.hypot(x - lk.x, z - lk.z); c.lerp(K.lawn, smooth(620, 300, dl) * (0.75 + 0.25 * nz));
  if (cw > 0.01 && !sideSea && dist > 9 && y > R.WATER + 2) { const pat = fbm(x * 0.02, z * 0.02, 2); c.lerp(pat > 0 ? K.lawn : K.paving, cw * 0.8 * smooth(650, 300, dist)); }
  // röd sandsten i skikt i branterna (kanjonen, klippkusten och backen)
  const cut = canyonCut(x, z), steep = smooth(0.3, 0.62, slope), red = Math.max(rw * smooth(0.22, 0.45, slope), cut > 0.01 ? smooth(0.12, 0.38, slope) : 0); // skikten bara i riktiga branter
  c.lerp(K.rockS, steep * (1 - red));
  if (red > 0) { const t = y * 0.11 + fbm(x * 0.008, z * 0.008, 2) * 1.6, j = Math.floor(t), f = t - j, L = K.strata.length; _sc.copy(K.strata[((j % L) + L) % L]).lerp(K.strata[(((j + 1) % L) + L) % L], smooth(0.75, 1, f)); c.lerp(_sc, red); }
  if (sideSea && cw > 0.3) c.lerp(K.beach, 0.85);
  if (y < R.WATER + 4 && red < 0.5) c.lerp(K.beach, smooth(R.WATER + 4, R.WATER + 1.5, y));
  if (y < R.WATER - 0.3) c.lerp(K.seabed, smooth(R.WATER - 0.3, R.WATER - 5, y));
  if (dist < 9) c.lerp(K.sandRoad, 0.6);
  let wg = smooth(620, 300, dl), wp = 0;
  if (cw > 0.01 && !sideSea && dist > 9 && y > R.WATER + 2) { const k = cw * smooth(650, 300, dist); if (fbm(x * 0.02, z * 0.02, 2) > 0) wg = Math.max(wg, k); else wp = k; }
  if ((sideSea && cw > 0.3) || y < R.WATER + 4) { wg *= 0.2; wp *= 0.2; }
  const wr = Math.max(smooth(0.35, 0.65, slope), red), k = 1 - wr; wg *= k; wp *= k;
  return [Math.max(0, k - wg - wp), wg, wr, wp];
}

// ---------- hjälpare för geometri ----------
function colorize(geo, hex) {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo;
}
function merge(list) { // [geometry, color, matrix?, materiallager?]
  const det = list.some(e => e[3] != null); // något lager: alla delar får detalj-uv (lager -1 = inget)
  const parts = list.map(([g, col, m, lay]) => { let x = g.index ? g.toNonIndexed() : g.clone(); x.deleteAttribute('uv'); if (det) MT.boxUV(x, lay == null ? -1 : lay); if (m) x.applyMatrix4(m); if (col != null || !x.attributes.color) colorize(x, col ?? 0xffffff); return x; }); // färg null: behåll delens egna hörnfärger
  let n = 0; parts.forEach(p => n += p.attributes.position.count);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), duv = det ? new Float32Array(n * 2) : null, dl = det ? new Float32Array(n) : null; let o = 0;
  for (const p of parts) { const c = p.attributes.position.count; pos.set(p.attributes.position.array, o * 3); nor.set(p.attributes.normal.array, o * 3); col.set(p.attributes.color.array, o * 3); if (det) { duv.set(p.attributes.duv.array, o * 2); dl.set(p.attributes.dlay.array, o); } o += c; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (det) { g.setAttribute('duv', new THREE.BufferAttribute(duv, 2)); g.setAttribute('dlay', new THREE.BufferAttribute(dl, 1)); }
  return g;
}
const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const lambertVC = new THREE.MeshLambertMaterial({ vertexColors: true });

// ---------- hög grafik: fysikbaserade material och genererade texturer ----------
let HQ = true;
const STD_CACHE = new Map();
function toStd(m) {
  if (!m || !(m.isMeshLambertMaterial || m.isMeshPhongMaterial)) return m;
  if (STD_CACHE.has(m)) return STD_CACHE.get(m);
  const n = new THREE.MeshStandardMaterial({ color: m.color, map: m.map, vertexColors: m.vertexColors, side: m.side, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, emissive: m.emissive, roughness: 0.86, metalness: 0 });
  STD_CACHE.set(m, n); return n;
}
function upgradeMats(root) {
  if (!HQ) return;
  root.traverse(o => { if (!o.isMesh || o.userData.keepMat) return; o.material = Array.isArray(o.material) ? o.material.map(toStd) : toStd(o.material); });
}
// periodiskt brus för sömlösa texturer
function tnoise(x, y, P) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const w = a => ((a % P) + P) % P;
  const a = hash2(w(xi), w(yi)), b = hash2(w(xi + 1), w(yi)), c = hash2(w(xi), w(yi + 1)), d = hash2(w(xi + 1), w(yi + 1));
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function tfbm(x, y, P, o = 4) { let s = 0, a = 0.5, p = P; for (let i = 0; i < o; i++) { s += a * tnoise(x * (p / P), y * (p / P), p); p *= 2; a *= 0.5; } return s; }
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
function normalTex(w, h, hf, strength = 3) {
  const H = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[y * w + x] = hf(x, y);
  return canvasTex(w, h, (g) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = H[y * w + (x + 1) % w] - H[y * w + (x - 1 + w) % w], dy = H[((y + 1) % h) * w + x] - H[((y - 1 + h) % h) * w + x];
      let nx = -dx * strength, ny = -dy * strength, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      const i = (y * w + x) * 4; img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, false);
}
function jitter(geo, amt, seed, keepTop = true) {
  const r = R.rng(seed), p = geo.attributes.position; let top = -1e9; for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
  const memo = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = p.getX(i).toFixed(3) + ',' + p.getY(i).toFixed(3) + ',' + p.getZ(i).toFixed(3);
    if (keepTop && p.getY(i) >= top - 1e-4) continue;
    if (!memo.has(k)) memo.set(k, [(r() - 0.5) * amt, (r() - 0.5) * amt * 0.6, (r() - 0.5) * amt]);
    const d = memo.get(k); p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]);
  }
  geo.computeVertexNormals(); return geo;
}
// mörkare nära stammen och längst ner: ger djup åt träden
function shadeTree(geo, rMax, hMax) {
  const p = geo.attributes.position, c = geo.attributes.color;
  for (let i = 0; i < p.count; i++) { const rr = Math.hypot(p.getX(i), p.getZ(i)) / rMax, hh = p.getY(i) / hMax; const k = 0.55 + 0.45 * Math.min(1, rr * 0.9 + hh * 0.4); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); }
  return geo;
}

function textTexture(lines, { w = 512, h = 128, bg = '#111', fg = '#fff', font = 'bold 64px system-ui, sans-serif', border } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, w, h);
  if (border) { x.strokeStyle = border; x.lineWidth = 10; x.strokeRect(5, 5, w - 10, h - 10); }
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = font;
  const L = [].concat(lines); L.forEach((t, i) => x.fillText(t, w / 2, h / 2 + (i - (L.length - 1) / 2) * (h / (L.length + 0.4))));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
D.init({ SC, THREE, R, MT, merge, M4, lambertVC, canvasTex, normalTex, textTexture, jitter, tfbm, tnoise, hash2, fbm, smooth, terrainHeight, ZW, CAN, get HQ() { return HQ; } });
if (OK) LM.init({ SC, THREE, R, MT, merge, BD, glassesGeo, CAN, fbm, smooth, terrainHeight, get HQ() { return HQ; } });

// ---------- cyklist ----------
const SKIN = 0xe0ac84;
let BODY_MAT = null, BODY_HQ = null, HELMET_TEX = null; const LENS_MAT = new Map();
function helmetMat(color) {
  if (!HELMET_TEX) HELMET_TEX = canvasTex(256, 128, (x, w, h) => {
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.fillStyle = '#1a1c22';
    x.fillRect(0, h * 0.92, w, h * 0.08); // kanten
    const vent = (u, v0, v1, wd) => { x.beginPath(); x.ellipse(u * w, (v0 + v1) / 2 * h, wd * w, (v1 - v0) / 2 * h, 0, 0, 6.3); x.fill(); };
    for (const du of [-0.075, -0.035, 0.035, 0.075]) { vent(0.25 + du, 0.22, 0.62, 0.011); vent(0.75 + du, 0.25, 0.7, 0.012); }
    vent(0.25, 0.3, 0.58, 0.009); vent(0.75, 0.35, 0.72, 0.01);
    for (const u of [0.04, 0.46, 0.54, 0.96]) vent(u, 0.35, 0.62, 0.012);
  });
  return HQ ? new THREE.MeshStandardMaterial({ color, map: HELMET_TEX, roughness: 0.32, metalness: 0.05 }) : new THREE.MeshLambertMaterial({ color, map: HELMET_TEX });
}
// Scen under din åkare i garderoben och garaget: mörk platta med lysande kant
function makePodium() {
  const g = new THREE.Group(), W = 1.5, Lz = 2.5, H = 0.42;
  const slab = new THREE.Mesh(new THREE.BoxGeometry(W, H, Lz), new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.3, metalness: 0.7 }));
  slab.position.y = -H / 2; slab.receiveShadow = true; g.add(slab); // hjulen står på plattan
  const top = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.01, Lz - 0.2), new THREE.MeshStandardMaterial({ color: 0x10141c, roughness: 0.5, metalness: 0.2 }));
  top.position.y = 0.002; top.receiveShadow = true; g.add(top);
  const glow = new THREE.MeshBasicMaterial({ color: 0x7ff8ff });
  for (const y of [0.006, -0.14]) for (const [w, l, x, z] of [[W - 0.12, 0.025, 0, Lz / 2 - 0.07], [W - 0.12, 0.025, 0, -Lz / 2 + 0.07], [0.025, Lz - 0.12, W / 2 - 0.07, 0], [0.025, Lz - 0.12, -W / 2 + 0.07, 0]]) {
    if (y < 0) { const e = new THREE.Mesh(new THREE.BoxGeometry(x ? 0.01 : W + 0.01, 0.03, x ? Lz + 0.01 : 0.01), glow); e.position.set(x ? Math.sign(x) * W / 2 : 0, y, z ? Math.sign(z) * Lz / 2 : 0); g.add(e); }
    else { const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, l), glow); e.position.set(x, y, z); g.add(e); }
  }
  g.visible = false; return g;
}
function glassesGeo() {
  const g = new THREE.SphereGeometry(0.1, 22, 4, Math.PI / 2 - 1.0, 2.0, Math.PI / 2 - 0.2, 0.33), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (y < 0) { const ph = Math.atan2(x, z), d = Math.abs(ph); p.setY(i, y + (0.011 * Math.max(0, 1 - d / 0.3) + 0.008 * (d / 1.0) ** 2) * (-y / 0.0129)); } }
  g.computeVertexNormals(); return g;
}
function lensMat(c = 0x3a3f9a) { // spegelglas i vald färg
  const k = c + (HQ ? 'h' : 'l'); if (LENS_MAT.has(k)) return LENS_MAT.get(k);
  const col = new THREE.Color(c), m = HQ ? new THREE.MeshStandardMaterial({ color: col, roughness: 0.1, metalness: 0.85, emissive: col.clone().multiplyScalar(0.18) }) : new THREE.MeshLambertMaterial({ color: col.clone().multiplyScalar(0.75) });
  LENS_MAT.set(k, m); return m;
}
function bodyMat() { if (BODY_MAT && BODY_HQ === HQ) return BODY_MAT; BODY_HQ = HQ; return (BODY_MAT = HQ ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 }) : new THREE.MeshLambertMaterial({ vertexColors: true })); }
// Cykeltyper: geometri, hjul och sittställning. Alla är egna, påhittade modeller.
const BIKE_GEO = {
  road: { rF: 0.34, rR: 0.34, zF: 0.5, zR: -0.5, BB: [0.3, -0.05], SEAT: [0.8, -0.27], HEAD: [0.8, 0.4], BAR: [0.9, 0.47], HIP: [0.93, -0.27], SH: [1.33, 0.16], ELB: [0.19, 1.1, 0.3], HAND: [0.2, 0.92, 0.46], HEADP: [1.47, 0.29], crank: 0.17, wheel: 'spoke', hat: 'helmet' },
  retro: { rF: 0.34, rR: 0.34, zF: 0.5, zR: -0.5, BB: [0.3, -0.05], SEAT: [0.8, -0.27], HEAD: [0.82, 0.4], BAR: [0.88, 0.5], HIP: [0.93, -0.27], SH: [1.36, 0.12], ELB: [0.2, 1.12, 0.3], HAND: [0.2, 0.9, 0.49], HEADP: [1.5, 0.24], crank: 0.17, wheel: 'spoke', hat: 'cap', chrome: true },
  roadster: { rF: 0.36, rR: 0.36, zF: 0.52, zR: -0.52, BB: [0.3, -0.08], SEAT: [0.86, -0.32], HEAD: [0.86, 0.36], BAR: [1.06, 0.3], HIP: [0.99, -0.32], SH: [1.5, -0.2], ELB: [0.23, 1.24, 0.06], HAND: [0.25, 1.06, 0.28], HEADP: [1.66, -0.16], crank: 0.17, wheel: 'spoke', hat: 'flatcap', fender: true, basket: true },
  penny: { rF: 0.72, rR: 0.19, zF: 0.36, zR: -0.6, BB: [0.72, 0.36], SEAT: [1.46, 0.2], HEAD: [1.45, 0.34], BAR: [1.52, 0.42], HIP: [1.52, 0.17], SH: [1.94, 0.26], ELB: [0.21, 1.72, 0.34], HAND: [0.24, 1.53, 0.44], HEADP: [2.08, 0.3], crank: 0.13, wheel: 'spoke', hat: 'tophat', penny: true },
  aero: { rF: 0.34, rR: 0.34, zF: 0.5, zR: -0.5, BB: [0.3, -0.05], SEAT: [0.81, -0.25], HEAD: [0.78, 0.42], BAR: [0.86, 0.48], HIP: [0.94, -0.25], SH: [1.27, 0.22], ELB: [0.18, 1.04, 0.33], HAND: [0.2, 0.86, 0.47], HEADP: [1.4, 0.36], crank: 0.17, wheel: 'deep', hat: 'helmet' },
  tt: { rF: 0.34, rR: 0.34, zF: 0.52, zR: -0.5, BB: [0.3, -0.05], SEAT: [0.84, -0.18], HEAD: [0.76, 0.44], BAR: [0.8, 0.5], HIP: [0.97, -0.18], SH: [1.2, 0.34], ELB: [0.11, 1.0, 0.44], HAND: [0.06, 0.99, 0.66], HEADP: [1.3, 0.46], crank: 0.17, wheel: 'disc', hat: 'aero', tribar: true },
  neon: { rF: 0.36, rR: 0.36, zF: 0.52, zR: -0.5, BB: [0.32, -0.05], SEAT: [0.82, -0.22], HEAD: [0.78, 0.42], BAR: [0.82, 0.5], HIP: [0.95, -0.22], SH: [1.23, 0.3], ELB: [0.14, 1.02, 0.42], HAND: [0.1, 0.92, 0.6], HEADP: [1.34, 0.42], crank: 0.17, wheel: 'glow', hat: 'aero', tribar: true, glow: true },
  gravel: { rF: 0.35, rR: 0.35, zF: 0.52, zR: -0.5, BB: [0.3, -0.05], SEAT: [0.8, -0.28], HEAD: [0.84, 0.4], BAR: [0.92, 0.46], HIP: [0.93, -0.28], SH: [1.36, 0.14], ELB: [0.21, 1.12, 0.29], HAND: [0.23, 0.93, 0.45], HEADP: [1.5, 0.27], crank: 0.17, wheel: 'gravel', hat: 'helmet', flare: true },
  hover: { rF: 0.3, rR: 0.3, zF: 0.55, zR: -0.55, BB: [0.4, -0.05], SEAT: [0.86, -0.2], HEAD: [0.8, 0.44], BAR: [0.84, 0.52], HIP: [0.99, -0.2], SH: [1.25, 0.32], ELB: [0.13, 1.04, 0.44], HAND: [0.08, 0.95, 0.62], HEADP: [1.36, 0.44], crank: 0.17, wheel: 'hover', hat: 'aero', glow: true, hover: true },
};
export function makeRider(jersey = 0x3ff2e0, helmet = 0xffffff, bikeColor = 0x222831, type = 'road', opts = {}) {
  if (type === 'run' || type === 'ski') return makeAthlete(type, jersey, helmet, opts);
  const G0 = BIKE_GEO[type] || BIKE_GEO.road;
  const MU = opts.muscle ? 1.6 : 1;
  const g = new THREE.Group();
  const mat = (c, r = 0.7, m = 0) => HQ ? new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }) : new THREE.MeshLambertMaterial({ color: c });
  const glowM = c => new THREE.MeshBasicMaterial({ color: c });
  const mJ = mat(jersey, 0.55), mS = mat(0x15171c, 0.6), mK = mat(opts.skin ?? SKIN, 0.62), mW = mat(0x111111, 0.9), mH = mat(helmet, 0.35, 0.1), mC = mat(0xc9cbcf, 0.28, 0.9);
  const mB = G0.glow ? glowM(0x3ff2e0) : G0.chrome ? mat(0xd0d4da, 0.2, 1) : mat(bikeColor, 0.32, 0.35);
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 12), ball = new THREE.SphereGeometry(1, 12, 9);
  const sph = (m, r, p, sc) => { const o = new THREE.Mesh(ball, m); o.scale.set(r * (sc?.[0] ?? 1), r * (sc?.[1] ?? 1), r * (sc?.[2] ?? 1)); if (p) o.position.copy(p); o.castShadow = true; g.add(o); return o; };
  function limb(m, r) { const o = new THREE.Mesh(cyl, m); o.userData.r = r; o.castShadow = true; g.add(o); return o; }
  const up = new THREE.Vector3(0, 1, 0), tmp = V();
  function place(o, a, b) { tmp.subVectors(b, a); const l = tmp.length(); o.position.copy(a).addScaledVector(tmp, 0.5); o.scale.set(o.userData.r, l, o.userData.r); o.quaternion.setFromUnitVectors(up, tmp.normalize()); }
  const P = (x, y, z) => new THREE.Vector3(x, y, z), Q = (a, x = 0) => P(x, a[0], a[1]);
  // hjul
  const wheels = [];
  const mkWheel = (r, z, front) => {
    const w = new THREE.Group(); w.position.set(0, r, z); w.userData.k = front && G0.penny ? 1 : 2.6 * 0.34 / r;
    if (G0.wheel === 'hover') {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.8, 0.06, 20), glowM(front ? 0x3ff2e0 : 0xc03cff)); pad.position.y = -r + 0.12; w.add(pad);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.9, 0.02, 6, 24), glowM(0xffffff)); ring.rotation.x = Math.PI / 2; ring.position.y = -r + 0.09; w.add(ring);
      w.userData.k = 0; g.add(w); wheels.push(w); return;
    }
    const tm = G0.wheel === 'glow' ? glowM(front ? 0x3ff2e0 : 0xc03cff) : mW;
    const t = new THREE.Mesh(new THREE.TorusGeometry(r, G0.wheel === 'glow' ? 0.035 : G0.wheel === 'gravel' ? 0.04 : 0.026, 8, 40), tm); t.rotation.y = Math.PI / 2; t.castShadow = true; w.add(t);
    if (G0.wheel === 'gravel') { const wall = new THREE.Mesh(new THREE.TorusGeometry(r - 0.03, 0.016, 6, 40), mat(0x9a6a3a, 0.8)); wall.rotation.y = Math.PI / 2; w.add(wall); } // brunt sidoväggsdäck
    if (G0.wheel !== 'glow') { const rim = new THREE.Mesh(new THREE.TorusGeometry(r - 0.032, 0.012, 6, 40), mC); rim.rotation.y = Math.PI / 2; w.add(rim); const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.1, 10), mC); hub.rotation.z = Math.PI / 2; w.add(hub); }
    if (G0.wheel === 'spoke' || G0.wheel === 'gravel') { const n = 20, pts = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, side = i % 2 ? 0.035 : -0.035; pts.push(side, 0, 0, 0, Math.sin(a) * (r - 0.04), Math.cos(a) * (r - 0.04)); } const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); w.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x9a9ca0, transparent: true, opacity: 0.8 }))); }
    if (G0.wheel === 'deep' || (G0.wheel === 'disc' && front)) { const s = new THREE.Mesh(new THREE.RingGeometry(r * 0.62, r - 0.01, 24), new THREE.MeshLambertMaterial({ color: 0x1a1a1a, side: THREE.DoubleSide })); s.rotation.y = Math.PI / 2; w.add(s); const sp = new THREE.Mesh(new THREE.CircleGeometry(r * 0.62, 12), new THREE.MeshBasicMaterial({ color: 0x666666, transparent: true, opacity: 0.2, side: THREE.DoubleSide })); sp.rotation.y = Math.PI / 2; w.add(sp); }
    if (G0.wheel === 'disc' && !front) { const s = new THREE.Mesh(new THREE.CircleGeometry(r - 0.01, 24), new THREE.MeshLambertMaterial({ color: 0x202024, side: THREE.DoubleSide })); s.rotation.y = Math.PI / 2; w.add(s); const st = new THREE.Mesh(new THREE.RingGeometry(r * 0.45, r * 0.5, 24), new THREE.MeshBasicMaterial({ color: 0xff3b3b, side: THREE.DoubleSide })); st.rotation.y = Math.PI / 2; st.position.x = 0.002; w.add(st); }
    if (G0.wheel === 'glow') { const s = new THREE.Mesh(new THREE.RingGeometry(r * 0.8, r * 0.86, 28), glowM(0xffffff)); s.rotation.y = Math.PI / 2; s.material.side = THREE.DoubleSide; w.add(s); }
    g.add(w); wheels.push(w);
  };
  mkWheel(G0.rF, G0.zF, true); mkWheel(G0.rR, G0.zR, false);
  const BB = Q(G0.BB), SEAT = Q(G0.SEAT), HEAD = Q(G0.HEAD), BAR = Q(G0.BAR), RW = P(0, G0.rR, G0.zR), FW = P(0, G0.rF, G0.zF);
  const tube = G0.penny ? 0.024 : G0.wheel === 'disc' || G0.glow ? 0.026 : 0.018;
  if (G0.penny) {
    const mid = P(0, 1.2, -0.15);
    for (const [a, b] of [[HEAD, mid], [mid, RW], [HEAD, FW], [HEAD, BAR], [SEAT, P(0, 1.42, 0.12)]]) place(limb(mB, tube), a, b);
  } else if (G0.hover) {
    for (const [a, b] of [[BB, SEAT], [BB, HEAD], [SEAT, HEAD], [BB, P(0, 0.3, G0.zR)], [BB, P(0, 0.3, G0.zF)], [HEAD, BAR]]) place(limb(mB, tube), a, b);
  } else {
    for (const [a, b] of [[BB, SEAT], [BB, HEAD], [SEAT, HEAD], [BB, RW], [SEAT, RW], [HEAD, FW], [HEAD, BAR]]) place(limb(mB, tube), a, b);
  }
  const bw = G0.tribar ? 0.17 : G0.basket ? 0.27 : G0.flare ? 0.24 : 0.21;
  place(limb(mC, 0.014), P(-bw, BAR.y, BAR.z), P(bw, BAR.y, BAR.z));
  if (!G0.tribar && !G0.basket && !G0.penny && !G0.hover) for (const sx of [-bw, bw]) { const d = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.012, 6, 12, Math.PI), mW); d.position.set(sx, BAR.y - 0.065, BAR.z + 0.02); d.rotation.y = Math.PI / 2; d.rotation.z = Math.PI / 2; g.add(d); }
  if (!G0.hover) { const ring = new THREE.Mesh(new THREE.CylinderGeometry(G0.penny ? 0.06 : 0.1, G0.penny ? 0.06 : 0.1, 0.012, 24), mC); ring.rotation.z = Math.PI / 2; ring.position.set(0.06, BB.y, BB.z); g.add(ring); }
  if (G0.tribar) for (const sx of [-0.06, 0.06]) place(limb(mC, 0.012), P(sx, BAR.y + 0.08, BAR.z), P(sx, BAR.y + 0.13, BAR.z + 0.2));
  if (G0.fender) for (const [r, z] of [[G0.rF, G0.zF], [G0.rR, G0.zR]]) { const f = new THREE.Mesh(new THREE.TorusGeometry(r + 0.04, 0.03, 4, 16, Math.PI * 0.9), mB); f.rotation.y = Math.PI / 2; f.rotation.x = 0; f.position.set(0, r, z); f.rotation.z = 0; f.rotateX(-Math.PI * 0.05); g.add(f); }
  if (G0.basket) { const bk = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.26), mat(0xa0743c)); bk.position.set(0, 0.92, 0.58); g.add(bk); const br = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mat(0xe8b04a)); br.position.set(0.05, 1.04, 0.56); g.add(br); }
  const saddle = new THREE.Mesh(ball, G0.chrome || G0.basket || G0.penny ? mat(0x5a3418, 0.5) : mat(0x18191c, 0.45)); saddle.scale.set(G0.basket ? 0.11 : 0.07, 0.03, 0.14); saddle.position.set(0, SEAT.y + 0.03, SEAT.z); g.add(saddle);
  // kropp: anatomiska former med kläder, hud, ansikte och hår (body.js)
  const kit = G0.tribar ? 'tri' : 'cycle';
  const look = BD.makeLook(Object.assign({ jersey, accent: helmet, muscle: !!opts.muscle, kit, shoe: G0.penny ? 0x3b2416 : G0.chrome ? 0x18181a : G0.basket ? 0xeeeeee : 0xf4f4f4 }, opts.look || {}, opts.skin != null ? { skin: opts.skin } : {}));
  const BM = bodyMat(), MUl = opts.muscle ? 1.18 : 1, MUa = opts.muscle ? 1.3 : 1;
  const HIP = Q(G0.HIP), SH = Q(G0.SH), HP = Q(G0.HEADP);
  const shY = SH.y - 0.03, shZ = SH.z - 0.02, shX = opts.muscle ? 0.215 : 0.168;
  const parts = [];
  parts.push([BD.torsoGeo(look), BD.matB(HIP, SH, BD.torsoFwd(HIP, SH))]);
  { const n0 = SH.clone().add(P(0, 0.035, 0.0)), n1 = HP.clone().add(P(0, -0.075, -0.035)); parts.push([BD.neckGeo(look), BD.matB(n0, n1, BD.torsoFwd(n0, n1))]); }
  parts.push([BD.headGeo(look), new THREE.Matrix4().compose(HP, new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.08, 0, 0)), new THREE.Vector3(1, 1, 1))]);
  [-1, 1].forEach(sx => {
    const S0 = P(sx * shX, shY, shZ), E = P(sx * G0.ELB[0], G0.ELB[1], G0.ELB[2]), Hn = P(sx * G0.HAND[0], G0.HAND[1], G0.HAND[2]);
    parts.push([BD.upperArmGeo(look, -sx), BD.matB(S0, E, BD.limbFwd(S0, E).clone(), MUa)]);
    parts.push([BD.forearmGeo(look), BD.matB(E, Hn, BD.limbFwd(E, Hn).clone(), MUa)]);
    parts.push([BD.ballGeo(look.cSkin, 0.034 * MUa), new THREE.Matrix4().makeTranslation(E.x, E.y, E.z)]);
    const dir = Hn.clone().sub(E).normalize(); dir.y -= 0.55; dir.normalize();
    const Hf = Hn.clone().addScaledVector(dir, 0.1); parts.push([BD.handGeo(look), BD.matB(Hn, Hf, BD.limbFwd(Hn, Hf).clone())]);
  });
  const body = new THREE.Mesh(BD.mergeParts(parts), BM); body.castShadow = true; body.userData.keepMat = true; g.add(body);
  if (opts.muscle) [-1, 1].forEach(sx => { const dl = new THREE.Mesh(BD.ballGeo(look.cSkin, 0.07), BM); dl.position.set(sx * (shX + 0.02), shY + 0.01, shZ); dl.scale.set(1, 0.85, 1); g.add(dl); });
  if (G0.hat === 'helmet') { const hg = new THREE.SphereGeometry(0.1, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.56); const hp = hg.attributes.position; for (let i = 0; i < hp.count; i++) { const z = hp.getZ(i); if (z < 0) hp.setZ(i, z * (1.18 + 0.25 * Math.max(0, -hp.getY(i)) / 0.1)); } hg.computeVertexNormals(); const h = new THREE.Mesh(hg, helmetMat(helmet)); h.scale.set(1.04, 0.86, 1.22); h.position.set(0, HP.y + 0.042, HP.z - 0.012); h.rotation.x = -0.12; h.castShadow = true; h.userData.keepMat = true; g.add(h); }
  if (G0.hat === 'helmet' || G0.hat === 'aero') { const gl = new THREE.Mesh(glassesGeo(), lensMat(look.lens)); gl.scale.set(0.88, 1, 0.98); gl.position.set(0, HP.y + 0.004, HP.z + 0.002); gl.userData.keepMat = true; g.add(gl); }
  if (G0.hat === 'aero') { const h = new THREE.Mesh(new THREE.SphereGeometry(0.125, 18, 12), G0.glow ? glowM(0xc03cff) : mH); h.position.set(0, HP.y + 0.045, HP.z - 0.085); h.scale.set(0.76, 0.82, 1.72); h.rotation.x = 0.25; h.castShadow = true; g.add(h); const v = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 6, 0, Math.PI * 2, Math.PI / 2.4, Math.PI / 5), glowM(0x2a1a6a)); v.scale.set(0.9, 1, 1); v.position.set(0, HP.y + 0.012, HP.z + 0.008); g.add(v); }
  if (G0.hat === 'cap') { const h = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.2), mH); h.scale.set(0.86, 0.9, 1.02); h.position.set(0, HP.y + 0.04, HP.z - 0.005); g.add(h); const pk = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.008, 0.065), mH); pk.position.set(0, HP.y + 0.065, HP.z + 0.1); pk.rotation.x = -0.35; g.add(pk); }
  if (G0.hat === 'flatcap') { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.098, 0.05, 16), mat(0x5d5346)); h.scale.set(1, 1, 1.12); h.position.set(0, HP.y + 0.09, HP.z + 0.012); h.rotation.x = 0.15; g.add(h); }
  if (G0.hat === 'tophat') { const br = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.012, 18), mat(0x111111)); br.position.set(0, HP.y + 0.095, HP.z); g.add(br); const tp = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.2, 18), mat(0x111111)); tp.position.set(0, HP.y + 0.2, HP.z); g.add(tp); const bd = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.03, 18), mat(0xb3202a)); bd.position.set(0, HP.y + 0.12, HP.z); g.add(bd); }
  const shoeKind = G0.basket ? 'run' : 'cycle';
  const legs = [[-0.1, 0], [0.1, Math.PI]].map(([x, ph]) => {
    const sx = Math.sign(x), th = new THREE.Mesh(BD.thighGeo(look, -sx), BM), sh = new THREE.Mesh(BD.shinGeo(look, -sx), BM), kn = new THREE.Mesh(BD.ballGeo(look.cSkin, 0.05), BM), shoe = new THREE.Mesh(BD.shoeGeo(look, shoeKind), BM);
    for (const m of [th, sh, kn, shoe]) { m.castShadow = true; m.userData.keepMat = true; g.add(m); }
    kn.scale.setScalar(MUl);
    return { x, ph, th, sh, kn, shoe, crank: limb(mC, 0.012) };
  });
  if (opts.cigar) addCigar(g, HP);
  if (opts.horns) [-1, 1].forEach(sx => { const h = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.15, 8), mat(0xf2e6c8)); h.position.set(sx * 0.062, HP.y + 0.13, HP.z - 0.01); h.rotation.z = -sx * 0.5; g.add(h); const e = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffee00 })); e.position.set(sx * 0.031, HP.y + 0.004, HP.z + 0.088); g.add(e); });
  const hip = V(), knee = V(), pd = V(), ank = V();
  const ANK = [0.085, 0.105], beta = a => 0.27 - 0.13 * Math.cos(a - 0.3);
  const ankleAt = (a, x, out) => { const b = beta(a); pd.set(x, BB.y - Math.sin(a) * G0.crank, BB.z + Math.cos(a) * G0.crank); return out.set(x, pd.y + 0.012 + ANK[0] * Math.cos(b) + ANK[1] * Math.sin(b), pd.z + ANK[0] * Math.sin(b) - ANK[1] * Math.cos(b)); };
  let dMax = 0; for (let i = 0; i < 36; i++) { ankleAt(i / 36 * Math.PI * 2, 0, ank); dMax = Math.max(dMax, Math.hypot(ank.y - HIP.y, ank.z - HIP.z)); }
  const lLeg = dMax / 1.93;
  let angle = 0, tt = 0;
  g.userData.animate = (dAngle) => {
    angle += dAngle; tt += 0.016;
    wheels.forEach(w => (w.rotation.x += dAngle * w.userData.k));
    if (G0.hover) wheels.forEach((w, i) => { w.children[0].scale.setScalar(1 + 0.06 * Math.sin(tt * 9 + i)); });
    for (const L of legs) {
      const a = angle + L.ph;
      ankleAt(a, L.x, ank);
      place(L.crank, P(L.x, BB.y, BB.z), pd);
      L.shoe.position.set(L.x, pd.y + 0.012, pd.z); L.shoe.rotation.x = beta(a);
      hip.set(L.x, HIP.y, HIP.z);
      const dy = ank.y - hip.y, dz = ank.z - hip.z; let D = Math.hypot(dy, dz); const l = lLeg;
      if (D > 2 * l - 0.001) D = 2 * l - 0.001;
      const h = Math.sqrt(l * l - (D / 2) ** 2), my = hip.y + dy / 2, mz = hip.z + dz / 2, Dn = Math.hypot(dy, dz);
      let py = dz / Dn, pz = -dy / Dn; if (pz < 0) { py = -py; pz = -pz; }
      knee.set(L.x, my + py * h, mz + pz * h);
      BD.placeB(L.th, hip, knee, BD.limbFwd(hip, knee), MUl); BD.placeB(L.sh, knee, ank, BD.limbFwd(knee, ank), MUl); L.kn.position.copy(knee);
    }
  };
  g.userData.animate(0);
  if (opts.trophies) addTrophies(g, opts.trophies, SH, HP);
  upgradeMats(g);
  return g;
}

// Belöningar som syns på cyklisten
function addTrophies(g, t, SH, HP) {
  const gold = new THREE.MeshBasicMaterial({ color: 0xffd34d }), parts = [];
  if (t.half) {
    const crown = new THREE.Group(); crown.position.set(0, HP.y + 0.24, HP.z - 0.02);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.018, 6, 24), gold); ring.rotation.x = Math.PI / 2; crown.add(ring);
    for (let i = 0; i < 7; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.08, 5), gold); const a = i / 7 * Math.PI * 2; c.position.set(Math.cos(a) * 0.13, 0.04, Math.sin(a) * 0.13); crown.add(c); const gem = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), new THREE.MeshBasicMaterial({ color: [0xff3b5c, 0x3ff2e0, 0xc03cff][i % 3] })); gem.position.set(Math.cos(a) * 0.13, 0.085, Math.sin(a) * 0.13); crown.add(gem); }
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.24, 32), new THREE.MeshBasicMaterial({ color: 0xffe680, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); halo.rotation.x = Math.PI / 2; crown.add(halo);
    g.add(crown); parts.push(tt => { crown.rotation.y = tt * 0.8; halo.material.opacity = 0.25 + 0.15 * Math.sin(tt * 3); });
    // mantel
    const W = 0.42, H = 0.75, cg = new THREE.PlaneGeometry(W, H, 6, 10); cg.translate(0, -H / 2, 0);
    const cape = new THREE.Mesh(cg, new THREE.MeshLambertMaterial({ color: 0xb3122e, side: THREE.DoubleSide, emissive: 0x3a0610 }));
    cape.position.set(0, SH.y + 0.02, SH.z - 0.1); cape.rotation.x = 1.15; g.add(cape);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(W + 0.04, 0.03, 0.03), gold); trim.position.copy(cape.position); g.add(trim);
    const base = cg.attributes.position.array.slice();
    parts.push(tt => { const p = cg.attributes.position.array; for (let i = 0; i < p.length; i += 3) { const y = base[i + 1], k = -y / H; p[i + 2] = base[i + 2] + Math.sin(tt * 7 + y * 9 + base[i] * 4) * 0.06 * k; } cg.attributes.position.needsUpdate = true; });
  }
  if (t.full) {
    const wingMat = c => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.bezierCurveTo(0.35, 0.35, 0.9, 0.55, 1.35, 0.5); shape.bezierCurveTo(1.1, 0.3, 1.2, 0.15, 1.05, 0.05); shape.bezierCurveTo(0.95, -0.05, 1.0, -0.2, 0.8, -0.25); shape.bezierCurveTo(0.6, -0.3, 0.6, -0.45, 0.4, -0.45); shape.bezierCurveTo(0.2, -0.3, 0.1, -0.15, 0, 0);
    const wg = new THREE.ShapeGeometry(shape, 16), wings = [];
    for (const sx of [-1, 1]) {
      const piv = new THREE.Group(); piv.position.set(sx * 0.08, SH.y - 0.02, SH.z - 0.14);
      for (const [c, sc, z] of [[0x3ff2e0, 1, 0], [0xc03cff, 0.82, 0.01], [0xffd34d, 0.6, 0.02]]) { const m = new THREE.Mesh(wg, wingMat(c)); m.scale.set(sx * sc, sc, sc); m.position.z = -z; piv.add(m); }
      piv.rotation.x = -0.5; g.add(piv); wings.push([piv, sx]);
    }
    // glittrande spår
    const N = 40, pg = new THREE.BufferGeometry(), pos = new Float32Array(N * 3); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const sparks = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xffe680, size: 0.07, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending })); g.add(sparks);
    const seed = Array.from({ length: N }, () => [Math.random() * 2 - 1, Math.random(), Math.random()]);
    parts.push(tt => {
      wings.forEach(([p, sx]) => { p.rotation.y = sx * (-0.35 + 0.3 * Math.sin(tt * 2.2)); p.rotation.z = sx * 0.15 * Math.sin(tt * 2.2 + 0.5); });
      for (let i = 0; i < N; i++) { const [x, y, ph] = seed[i], f = (tt * 0.6 + ph) % 1; pos[i * 3] = x * 0.5 * (1 - f * 0.3); pos[i * 3 + 1] = 0.3 + y * 1.3 + f * 0.2; pos[i * 3 + 2] = -0.4 - f * 2.4; }
      pg.attributes.position.needsUpdate = true; sparks.material.opacity = 0.9;
    });
  }
  const prev = g.userData.animate; let tt = 0;
  g.userData.animate = d => { prev(d); tt += 0.016; parts.forEach(f => f(tt)); };
}
function addCigar(g, HP) {
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.13, 6), new THREE.MeshLambertMaterial({ color: 0x5a3418 }));
  c.rotation.x = Math.PI / 2 - 0.25; c.position.set(0.03, HP.y - 0.05, HP.z + 0.15); g.add(c);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.017, 6, 5), new THREE.MeshBasicMaterial({ color: 0xff5a1f })); tip.position.set(0.03, HP.y - 0.035, HP.z + 0.215); g.add(tip);
  g.userData.tip = tip;
}
// Löpare och skidåkare (rullskidor på vägen)
// ---------- publik ----------
// Vanliga människor i vardagskläder. Fjällen: långbyxor och långärmat, Ökenkusten: shorts och linne.
function spectatorLooks() {
  const H = BD.HAIR, warm = OK;
  const base = [
    { skin: 0xe8b894, hair: H.blond, hairStyle: 'short', jersey: 0x2a5bd7, shorts: 0x2c3e66 },
    { skin: 0xc68a5e, hair: H.dark, hairStyle: 'bun', female: true, jersey: 0xe8453c, shorts: 0x1d1f24 },
    { skin: 0x8d5a3b, hair: H.black, hairStyle: 'curly', jersey: 0xf2c230, shorts: 0x3a4f7a },
    { skin: 0xf0c8a8, hair: H.ginger, hairStyle: 'short', beard: 'full', jersey: 0x2f8f5b, shorts: 0x4a4038 },
    { skin: 0xd9a27a, hair: H.brown, hairStyle: 'bun', female: true, jersey: 0xf4f1ea, shorts: 0x2d3b5e },
    { skin: 0x6b4630, hair: H.black, hairStyle: 'bald', beard: 'stubble', jersey: 0xff7a1a, shorts: 0x22252b },
    { skin: 0xeec3a0, hair: H.grey, hairStyle: 'short', jersey: 0x7a2d8f, shorts: 0x34302c },
    { skin: 0xb27650, hair: H.dark, hairStyle: 'slick', female: true, jersey: 0x24b5a8, shorts: 0x1a2a44 },
  ];
  return base.map(b => BD.makeLook({ ...b, kit: warm ? 'run' : 'ski', accent: b.jersey, glove: b.skin, sock: warm ? b.skin : b.shorts, shoe: [0xf2f2f2, 0x2a2a2e, 0x6b4a32][Math.round(b.skin) % 3] }));
}
// pose 0: armarna rakt upp, pose 1: händerna ihop ovanför huvudet (de växlar så att publiken hejar)
function spectatorGeo(look, pose) {
  BD.setLOD(0.45);
  const P = (x, y, z) => new THREE.Vector3(x, y, z), parts = [];
  const add = (geo, a, b, fwd) => parts.push([geo, BD.matB(a, b, fwd)]);
  const ball = (c, r, p) => parts.push([BD.ballGeo(c, r, 8, 6), new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)]);
  for (const sx of [-1, 1]) {
    const hip = P(sx * 0.1, 0.92, 0), knee = P(sx * 0.105, 0.49, 0.025), ank = P(sx * 0.11, 0.09, 0);
    add(BD.thighGeo(look, -sx), hip, knee, BD.limbFwd(hip, knee).clone()); add(BD.shinGeo(look, -sx), knee, ank, BD.limbFwd(knee, ank).clone()); ball(look.kit === 'ski' ? look.cS : look.cSkin, 0.05, knee);
    const shoe = BD.shoeGeo(look, 'run'); parts.push([shoe, new THREE.Matrix4().makeTranslation(ank.x, ank.y - 0.075, ank.z + 0.1)]);
  }
  const hc = P(0, 0.92, 0), SH = P(0, 1.44, 0); add(BD.torsoGeo(look), hc, SH, BD.torsoFwd(hc, SH).clone());
  const hd = P(0, SH.y + 0.2, 0.04), n0 = P(0, SH.y + 0.03, 0), n1 = P(0, hd.y - 0.075, hd.z - 0.035);
  add(BD.neckGeo(look), n0, n1, BD.torsoFwd(n0, n1).clone());
  parts.push([BD.headGeo(look), new THREE.Matrix4().compose(hd, new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, 0, 0)), new THREE.Vector3(1, 1, 1))]);
  for (const sx of [-1, 1]) {
    const sh = P(sx * 0.168, SH.y - 0.035, -0.01);
    const el = pose === 0 ? P(sx * 0.27, SH.y + 0.21, 0.02) : P(sx * 0.3, SH.y + 0.12, 0.08);
    const hand = pose === 0 ? P(sx * 0.31, SH.y + 0.47, 0.05) : P(sx * 0.07, SH.y + 0.4, 0.12);
    add(BD.upperArmGeo(look, -sx), sh, el, P(0, 0, 1)); add(BD.forearmGeo(look), el, hand, P(0, 0, 1)); ball(look.kit === 'ski' ? look.cJ : look.cSkin, 0.034, el);
    const dir = hand.clone().sub(el).normalize(), hf = hand.clone().addScaledVector(dir, 0.085); add(BD.handGeo(look), hand, hf, P(0, 0, 1));
  }
  const g = BD.mergeParts(parts); BD.setLOD(1); return g;
}
// långt bort: en enkel figur med samma färger (cirka 150 trianglar)
function spectatorFarGeo(look) {
  const col = c => new THREE.Color(c[0], c[1], c[2]).getHex();
  const g = merge([
    [new THREE.BoxGeometry(0.13, 0.84, 0.15), col(look.cS), M4(-0.1, 0.5, 0)], [new THREE.BoxGeometry(0.13, 0.84, 0.15), col(look.cS), M4(0.1, 0.5, 0)],
    [new THREE.CylinderGeometry(0.19, 0.16, 0.56, 8), col(look.cJ), M4(0, 1.18, 0, 0, 0, 0, 1, 1, 0.62)],
    [new THREE.SphereGeometry(0.105, 8, 6), col(look.cSkin), M4(0, 1.62, 0.02, 0, 0, 0, 0.9, 1.1, 1)],
    [new THREE.SphereGeometry(0.11, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), col(look.cHair), M4(0, 1.645, 0.0)],
    [new THREE.CylinderGeometry(0.045, 0.04, 0.62, 6), col(look.cJ), M4(-0.27, 1.62, 0.02, 0, 0, 0.18)], [new THREE.CylinderGeometry(0.045, 0.04, 0.62, 6), col(look.cJ), M4(0.27, 1.62, 0.02, 0, 0, -0.18)],
  ]);
  return g;
}

function makeAthlete(kind, jersey, accent, opts = {}) {
  const g = new THREE.Group();
  const mat = c => new THREE.MeshLambertMaterial({ color: c }), mDark = mat(0x111111), mA = mat(accent);
  const look = BD.makeLook(Object.assign({ jersey, accent, kit: kind === 'ski' ? 'ski' : 'run', shorts: kind === 'ski' ? jersey : 0x15171c, sock: 0xf2f2f2, shoe: kind === 'ski' ? 0x15151a : accent, glove: 0x15151a }, opts.look || {}));
  const BM = bodyMat();
  const mesh = geo => { const m = new THREE.Mesh(geo, BM); m.castShadow = true; m.userData.keepMat = true; g.add(m); return m; };
  const torso = mesh(BD.torsoGeo(look)), neck = mesh(BD.neckGeo(look)), head = mesh(BD.headGeo(look));
  const gl = new THREE.Mesh(glassesGeo(), lensMat()); gl.userData.keepMat = true; gl.scale.set(0.88, 1, 0.98); gl.position.set(0, 0.004, 0.002); head.add(gl);
  if (kind === 'ski') { const hb = new THREE.Mesh(new THREE.CylinderGeometry(0.083, 0.083, 0.035, 20, 1, true), new THREE.MeshLambertMaterial({ color: accent, side: THREE.DoubleSide })); hb.scale.set(1, 1, 1.22); hb.position.set(0, 0.045, -0.005); hb.rotation.x = 0.12; head.add(hb); }
  const ball = (c, r) => mesh(BD.ballGeo(c, r));
  const legs = [0, 1].map(i => { const sx = i ? 1 : -1; return { kn: ball(kind === 'ski' ? look.cJ : look.cSkin, 0.05), th: mesh(BD.thighGeo(look, -sx)), sh: mesh(BD.shinGeo(look, -sx)), shoe: mesh(BD.shoeGeo(look, kind === 'ski' ? 'ski' : 'run')) }; });
  const arms = [0, 1].map(i => { const sx = i ? 1 : -1; return { u: mesh(BD.upperArmGeo(look, -sx)), f: mesh(BD.forearmGeo(look)), e: ball(kind === 'ski' ? look.cJ : look.cSkin, 0.034), h: mesh(BD.handGeo(look)) }; });
  let skis = [], poles = [];
  if (kind === 'ski') {
    skis = [0, 1].map(() => { const s = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.75), mat(0x222222)); b.position.y = 0.06; s.add(b); for (const z of [-0.3, 0.3]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 10), mA); w.rotation.z = Math.PI / 2; w.position.set(0, 0.04, z); s.add(w); } g.add(s); return s; });
    poles = [0, 1].map(() => { const o = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 6), mat(0xdddddd)); o.userData.r = 0.012; g.add(o); return o; });
  }
  const up = new THREE.Vector3(0, 1, 0), tmp = V();
  function place(o, a, b) { tmp.subVectors(b, a); const l = tmp.length(); o.position.copy(a).addScaledVector(tmp, 0.5); o.scale.set(o.userData.r, l, o.userData.r); o.quaternion.setFromUnitVectors(up, tmp.normalize()); }
  const P = (x, y, z) => new THREE.Vector3(x, y, z), hip = V(), knee = V(), foot = V(), sh = V(), el = V(), hand = V(), hf = V(), hc = V(), n0 = V(), n1 = V(), hd = V();
  const ANK = kind === 'ski' ? [0.08, 0.1] : [0.075, 0.1];
  let a = 0;
  function legIK(hp, ft, l, L, pitch) {
    const dy = ft.y - hp.y, dz = ft.z - hp.z; let D = Math.hypot(dy, dz); const Dn = D; if (D > 2 * l - 0.001) D = 2 * l - 0.001;
    const h = Math.sqrt(l * l - (D / 2) ** 2); let py = dz / Dn, pz = -dy / Dn; if (pz < 0) { py = -py; pz = -pz; }
    knee.set(ft.x, hp.y + dy / 2 + py * h, hp.z + dz / 2 + pz * h);
    BD.placeB(L.th, hp, knee, BD.limbFwd(hp, knee)); BD.placeB(L.sh, knee, ft, BD.limbFwd(knee, ft)); L.kn.position.copy(knee);
    L.shoe.rotation.x = pitch; L.shoe.position.set(ft.x, ft.y - ANK[0] * Math.cos(pitch) - ANK[1] * Math.sin(pitch), ft.z - ANK[0] * Math.sin(pitch) + ANK[1] * Math.cos(pitch));
  }
  g.userData.animate = d => {
    a += d * (kind === 'run' ? 1.35 : 0.5);
    const bob = kind === 'run' ? 0.05 * Math.cos(a * 2) : 0, lean = kind === 'ski' ? 0.28 + 0.1 * Math.sin(a * 2) : 0.16;
    const HIPY = (kind === 'ski' ? 0.9 : 0.92) + bob, hipZ = 0, twist = kind === 'run' ? 0.05 * Math.sin(a) : 0;
    const SHP = P(0, HIPY + 0.52 * Math.cos(lean), hipZ + 0.52 * Math.sin(lean));
    hc.set(0, HIPY, hipZ); BD.placeB(torso, hc, SHP, BD.torsoFwd(hc, SHP)); torso.rotateY(twist);
    hd.set(0, SHP.y + 0.2, SHP.z + 0.05); head.position.copy(hd); head.rotation.set(-0.05 - lean * 0.3, 0, 0);
    n0.set(0, SHP.y + 0.03, SHP.z); n1.set(0, hd.y - 0.075, hd.z - 0.035); BD.placeB(neck, n0, n1, BD.torsoFwd(n0, n1));
    [0, 1].forEach(i => {
      const ph = a + i * Math.PI, sx = i ? 0.1 : -0.1;
      hip.set(sx, HIPY, hipZ);
      let pitch = 0;
      if (kind === 'run') { // stöd: foten glider bakåt på marken, sving: hälen sparkas upp och knät drivs fram
        const st = Math.sin(ph) > 0; const sw = st ? 0 : -Math.sin(ph), back = Math.max(0, -Math.cos(ph));
        foot.set(sx, 0.085 + sw * (0.22 + back * 0.38), Math.cos(ph) * 0.42 + (st ? 0 : 0.06));
        pitch = st ? -0.08 + 0.25 * Math.max(0, -Math.cos(ph)) : 0.25 + 0.55 * sw * back;
      }
      else { foot.set(sx * 1.6 + (i ? 1 : -1) * Math.max(0, Math.sin(ph)) * 0.22, 0.165, Math.cos(ph) * 0.18 - 0.05); skis[i].position.set(foot.x, 0, foot.z - 0.06); skis[i].rotation.y = (i ? -1 : 1) * 0.22; }
      legIK(hip, foot, 0.47, legs[i], pitch);
      sh.set(i ? 0.168 : -0.168, SHP.y - 0.035, SHP.z - 0.01);
      if (kind === 'run') { const sw = Math.cos(ph + Math.PI); el.set(sh.x * 1.1, sh.y - 0.25, sh.z - 0.04 + sw * 0.2); hand.set(sh.x * 0.72, sh.y - 0.24 + Math.max(0, sw) * 0.12, sh.z + 0.15 + sw * 0.28); }
      else { const sw = Math.sin(a * 2); el.set(sh.x * 1.3, sh.y - 0.12, sh.z + 0.12 + sw * 0.12); hand.set(sh.x * 1.25, sh.y - 0.2 - sw * 0.15, sh.z + 0.32 + sw * 0.18); place(poles[i], hand, P(hand.x * 1.2, 0.02, hand.z - 0.55 - sw * 0.1)); }
      const A = arms[i];
      BD.placeB(A.u, sh, el, BD.limbFwd(sh, el)); BD.placeB(A.f, el, hand, BD.limbFwd(el, hand)); A.e.position.copy(el);
      tmp.subVectors(hand, el).normalize(); hf.copy(hand).addScaledVector(tmp, 0.085); if (kind === 'run') hf.y -= 0.02;
      BD.placeB(A.h, hand, hf, BD.limbFwd(hand, hf));
    });
  };
  g.userData.animate(0);
  upgradeMats(g);
  return g;
}

// ---------- himmel ----------
const SUN_DIR = OK ? new THREE.Vector3(0.359, 0.743, -0.565).normalize() : new THREE.Vector3(0.6, 0.35, -0.8).normalize();
const SUN_COL = OK ? 0xfff1df : 0xffc690, HEMI_SKY = OK ? 0xd2e2ff : 0xffe2c4, FOG_DAY = OK ? 0xb7cbde : 0xdccdbd;
function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uHQ: { value: 0 }, uAur: { value: OK ? 0 : 1 }, uDes: { value: OK ? 1 : 0 }, uPhase: { value: 0 }, uTime: { value: 0 }, uPhoto: { value: null }, uPOn: { value: 0 }, uPRot: { value: 0 }, uFogC: { value: new THREE.Color(FOG_DAY) }, uSun: { value: new THREE.Vector3(0.6, 0.12, -0.8).normalize() } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }`,
    fragmentShader: `
      varying vec3 vDir; uniform float uPhase; uniform float uTime; uniform vec3 uSun; uniform float uHQ; uniform float uAur; uniform float uDes; uniform sampler2D uPhoto; uniform float uPOn; uniform float uPRot; uniform vec3 uFogC;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec3 d = normalize(vDir); float y = max(d.y, -0.1);
        vec3 dayZ = mix(vec3(0.24,0.45,0.78), vec3(0.09,0.30,0.74), uDes), dayH = mix(vec3(1.0,0.72,0.47), vec3(0.74,0.84,0.95), uDes);
        vec3 ngtZ = mix(vec3(0.01,0.02,0.06), vec3(0.0025,0.006,0.02), uDes), ngtH = mix(vec3(0.05,0.10,0.22), vec3(0.014,0.024,0.052), uDes);
        float t = pow(clamp(y,0.,1.), 0.45);
        vec3 col = mix(mix(dayH, dayZ, t), mix(ngtH, ngtZ, t), uPhase);
        float sd = max(dot(d, normalize(uSun)), 0.);
        col += (1.-uPhase) * (vec3(1.,.8,.5)*pow(sd, 900.)*4. + mix(vec3(1.,.55,.25), vec3(1.,.93,.8), uDes)*pow(sd, 12.)*.45);
        // moln: ett lager stackmoln som driver sakta, belysta från solen och rosa i skymningen
        float cl = 0.;
        if (uPOn > 0.5) { // fotograferad himmel (Poly Haven, CC0), vriden så att solen står rätt; på natten skymtar bara molnen
          vec2 su = vec2(atan(d.x, -d.z) / 6.2831853 + uPRot, 1. - (1.5707963 - asin(clamp(d.y, -1., 1.))) / 1.5707963 / 1.0332);
          vec3 ph = pow(texture2D(uPhoto, vec2(fract(su.x), clamp(su.y, 0.001, 0.999))).rgb, vec3(2.2)) * 4.;
          float wh = smoothstep(0.55, 0.95, min(ph.r, ph.b) / max(max(ph.r, ph.b), 1e-3)) * smoothstep(0.35, 1.2, dot(ph, vec3(0.3333)));
          cl = wh * uPhase * 0.85 * (1. - uAur); // inga moln framför norrskenet, kanterna syns som streck
          col = mix(ph + vec3(1.,.95,.85) * pow(sd, 1800.) * 6., mix(col, vec3(0.045,0.05,0.085), cl), uPhase);
        } else if (y > 0.0) {
          vec2 cp = d.xz / (y + 0.06) * 0.55 + vec2(uTime * 0.004, uTime * 0.0015);
          float f = 0., amp = 0.5; vec2 q = cp;
          for (int i = 0; i < 5; i++) { f += amp * n(q); q = q * 2.03 + vec2(1.7, 9.2); amp *= 0.5; }
          float cov = mix(0.5, 0.53, uDes); // stackmoln, lite färre över öknen
          float c = smoothstep(cov, cov + 0.22, f) * smoothstep(0.0, 0.22, y);
          if (c > 0.001) {
            vec2 sq = cp + normalize(uSun.xz + 1e-4) * 0.12; float f2 = 0., a2 = 0.5;
            for (int i = 0; i < 3; i++) { f2 += a2 * n(sq); sq = sq * 2.03 + vec2(1.7, 9.2); a2 *= 0.5; }
            float lit = clamp(0.62 + (f - f2) * 3.2, 0.25, 1.15);
            vec3 cDay = mix(vec3(0.66,0.70,0.78), vec3(1.0,0.98,0.95), lit) + vec3(1.,.75,.45) * pow(sd, 6.) * 0.35;
            vec3 cDusk = mix(vec3(0.55,0.35,0.42), vec3(1.0,0.62,0.45), lit);
            vec3 cNgt = mix(vec3(0.03,0.035,0.06), vec3(0.12,0.12,0.16), lit) * (1. + uDes * 0.6);
            float dusk = smoothstep(0.0, 0.45, uPhase) * (1. - smoothstep(0.55, 0.9, uPhase));
            vec3 cc = mix(mix(cDay, cDusk, dusk), cNgt, smoothstep(0.5, 0.9, uPhase));
            cl = c * 0.92; col = mix(col, cc, cl);
          }
        }
        // stjärnor
        vec2 sp = vec2(atan(d.z,d.x)*260., d.y*260.);
        float st = step(0.993, h(floor(sp))) * smoothstep(0.32, 0.0, length(fract(sp)-0.5)) * smoothstep(0.02,0.25,y);
        col += st * uPhase * (1. - cl) * (0.5+0.5*sin(uTime*3.+h(floor(sp))*40.));
        // norrsken
        if (uDes > 0.5) { float md = max(dot(d, normalize(vec3(-0.55,0.3,0.78))), 0.); col += uPhase * (vec3(1.15,1.1,1.0) * smoothstep(0.99978, 0.99988, md) * 1.35 + vec3(0.30,0.36,0.5) * (pow(md, 400.) * 0.22 + pow(md, 40.) * 0.035)); }
        if (uAur > 0.5 && uPhase > 0.01 && y > 0.02) {
          float a = atan(d.z, d.x), a2 = a - 6.2831853, sm = smoothstep(2.4, 3.1415, a); // mjuk övergång där varvet går ihop
          float bands = 0.;
          for (int i=0;i<3;i++){
            float fi = float(i);
            float c = 0.22 + 0.08*fi + 0.06*sin(a*3. + uTime*0.15 + fi*2.) + 0.04*mix(n(vec2(a*6.+uTime*.3, fi)), n(vec2(a2*6.+uTime*.3, fi)), sm);
            float w = exp(-pow((y - c)*18., 2.));
            float curtain = 0.55 + 0.45*mix(n(vec2(a*40. + fi*13., uTime*0.4)), n(vec2(a2*40. + fi*13., uTime*0.4)), sm);
            bands += w * curtain * (0.7 - 0.15*fi);
          }
          vec3 ac = mix(vec3(0.2,1.0,0.55), vec3(0.85,0.3,1.0), smoothstep(0.25,0.45,y));
          col += ac * bands * uPhase * 0.9 * (1. - cl * 0.7);
        }
        if (uHQ > 0.5 && uPOn < 0.5) col = pow(max(col, 0.), vec3(1.3)) * 1.12; // mer djup före tonmappningen
        if (uPOn > 0.5) col = mix(col, uFogC, smoothstep(0.085, 0.0, d.y) * mix(0.92, 0.6, uPhase)); // diset vid horisonten har samma färg som i landskapet
        gl_FragColor = vec4(col, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), mat); m.frustumCulled = false; m.renderOrder = -1;
  return m;
}

// vilket grafikkort som ritar, och vilket kvalitetssteg det klarar från början
function gpuName(r) { try { const gl = r.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch (e) { return ''; } }
function startTier(g) {
  try { const sv = JSON.parse(localStorage.getItem('nrgfx') || 'null'); if (sv && sv.g === g && sv.t >= 0) return sv.t; } catch (e) { /* inget sparat */ }
  if (/RTX|GTX|Radeon RX|Radeon Pro|Arc\(TM\) A|Arc A\d|Apple M\d/i.test(g)) return 3; // eget grafikkort
  if (/Intel|Radeon\(TM\) Graphics|Radeon Graphics|Vega|UHD|Iris|SwiftShader|llvmpipe|Basic Render|Mali|Adreno|PowerVR/i.test(g)) return 1; // inbyggd grafik
  return 2; // iPhone och okända
}

// ---------- världen ----------
export class World {
  constructor(canvas, { quality = 'high' } = {}) {
    this.quality = quality; HQ = quality === 'high';
    // ingen kantutjämning på själva skärmen: i läget Hög sköter efterbehandlingen den, och annars sparar det kraft
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, quality === 'high' ? 2 : 1.25));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = quality === 'high'; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.3, 4500);
    // Ökenkusten: högt stående sol, vitt ljus, blå himmel och blågrått dis långt bort (som en klar dag vid havet).
    this.fog = this.scene.fog = OK ? new THREE.Fog(FOG_DAY, HQ ? 320 : 360, HQ ? 3600 : 3200) : new THREE.Fog(FOG_DAY, HQ ? 140 : 250, HQ ? 2100 : 2600);
    this.sky = makeSky(); this.sky.material.uniforms.uHQ.value = HQ ? 1 : 0; this.scene.add(this.sky);
    this.skyReady = new THREE.TextureLoader().loadAsync((OK ? 'assets/sky/dag.jpg' : 'assets/sky/kvall.jpg') + '?v=1').then(t => {
      t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.wrapS = THREE.RepeatWrapping; const u = this.sky.material.uniforms, d = u.uSun.value;
      u.uPhoto.value = t; u.uPRot.value = (OK ? 214.2 : 215.9) / 360 - Math.atan2(d.x, -d.z) / (2 * Math.PI); u.uPOn.value = 1; if (this.scene.environment) this.updateEnv(true);
    }).catch(() => {}); // utan foto ritas himlen som förut
    this.hemi = new THREE.HemisphereLight(HEMI_SKY, OK ? 0xb89a6c : 0x40502c, HQ ? 0.55 : 1.1); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(SUN_COL, 2.4);
    this.sunDir = SUN_DIR.clone(); this.sky.material.uniforms.uSun.value.copy(OK ? SUN_DIR : new THREE.Vector3(0.6, 0.12, -0.8).normalize());
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.radius = 3;
    const sc = this.sun.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 600;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.6;
    this.scene.add(this.sun, this.sun.target);
    this.sky.material.uniforms.uFogC.value = this.fog.color;
    this.windU = { value: 0 };
    if (HQ) {
      const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(r, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.28, 0.5, 1.15); this.composer.addPass(this.bloom);
      this.composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null }, uV: { value: 0.32 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: 'uniform sampler2D tDiffuse; uniform float uV; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 d = vUv-0.5; c.rgb *= 1.0 - uV*smoothstep(0.25, 0.85, dot(d,d)*2.2); c.rgb = mix(vec3(dot(c.rgb, vec3(0.299,0.587,0.114))), c.rgb, 1.22); c.rgb = 0.18 * pow(max(c.rgb, 0.) / 0.18, vec3(1.07)); gl_FragColor = c; }' }));
      this.composer.addPass(new OutputPass());
      this.fxaa = new ShaderPass(FXAAShader); this.fxaa.enabled = false; this.composer.addPass(this.fxaa);
      // Skärpa till sist (som AMD:s kontrastanpassade skärpning): tar tillbaka det kantutjämningen och den lägre
      // upplösningen suddar ut, utan att förstärka brus i redan skarpa kanter.
      this.sharpen = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uPx: { value: new THREE.Vector2(1 / 1280, 1 / 720) }, uAmt: { value: 0.16 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uPx; uniform float uAmt; varying vec2 vUv;
          void main() {
            vec3 c = texture2D(tDiffuse, vUv).rgb, n = texture2D(tDiffuse, vUv + vec2(0., uPx.y)).rgb, s = texture2D(tDiffuse, vUv - vec2(0., uPx.y)).rgb;
            vec3 e = texture2D(tDiffuse, vUv + vec2(uPx.x, 0.)).rgb, w = texture2D(tDiffuse, vUv - vec2(uPx.x, 0.)).rgb;
            vec3 mn = min(c, min(min(n, s), min(e, w))), mx = max(c, max(max(n, s), max(e, w)));
            vec3 amp = sqrt(clamp(min(mn, 1. - mx) / max(mx, vec3(1e-4)), 0., 1.)), k = -amp * uAmt;
            gl_FragColor = vec4(clamp((c + k * (n + s + e + w)) / (1. + 4. * k), 0., 1.), 1.);
          }` });
      this.composer.addPass(this.sharpen);
      // blom i lägre upplösning på svagare grafik
      // Blommans första steg läser bilden i lägre upplösning. Med en enda läsning per pixel föll små ljus
      // (ljusslingor, fönster, neon) in och ur mellan bilderna och blinkade som fyrkanter. Nu tas ett
      // medelvärde av 9 läsningar över hela ytan, där extremt ljusa pixlar väger mindre, och tröskeln är mjuk.
      const hp = this.bloom.materialHighPassFilter; hp.uniforms.uTx = { value: new THREE.Vector2(1 / 128, 1 / 128) };
      hp.fragmentShader = `uniform sampler2D tDiffuse; uniform float luminosityThreshold; uniform float smoothWidth; uniform vec2 uTx; varying vec2 vUv;
        void main() {
          vec3 sum = vec3(0.); float ws = 0.;
          for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
            vec3 c = texture2D(tDiffuse, vUv + vec2(float(i), float(j)) * uTx * 0.36).rgb;
            float w = 1. / (1. + dot(c, vec3(0.2126, 0.7152, 0.0722))); sum += c * w; ws += w;
          }
          vec3 c = sum / ws; float v = dot(c, vec3(0.2126, 0.7152, 0.0722));
          gl_FragColor = vec4(c * smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, v), 1.);
        }`;
      // Oskärpan i blommen kapades mitt i klockkurvan, så att skenet runt små lampor blev fyrkantigt. Nu går kurvan ner till noll.
      [7, 9, 11, 13, 13].forEach((n, i) => { const m = this.bloom.separableBlurMaterials[i], sg = n / 2.7; m.defines.KERNEL_RADIUS = n; m.uniforms.gaussianCoefficients.value = Array.from({ length: n }, (_, k) => Math.exp(-0.5 * k * k / (sg * sg))); m.needsUpdate = true; });
      this.bloom.radius = 0; this.bloom.compositeMaterial.uniforms.bloomFactors.value = [1.0, 0.9, 0.7, 0.45, 0.2];
      hp.needsUpdate = true; this.bloom.highPassUniforms.smoothWidth.value = 0.45;
      const bs = this.bloom.setSize.bind(this.bloom); this.bloomScale = 1;
      this.bloom.setSize = (w, h) => { bs(Math.max(32, Math.round(w * this.bloomScale)), Math.max(32, Math.round(h * this.bloomScale))); const t = this.bloom.renderTargetBright; hp.uniforms.uTx.value.set(1 / t.width, 1 / t.height); };
      this.gpu = gpuName(r); this.setTier(startTier(this.gpu));
      MT.load(r); this.detMat = MT.objectMat(); // riktiga material laddas medan världen byggs
    }
    this.scanReady = SC.load(r, HQ, OK ? 'plants' : 'forest'); // fotoskannade stenar och växter
    this.anim = []; // per-frame callbacks
    this.events = []; // {s, radius, kind, name}
    this.night = []; // ph => …, tänder neon och fönster
  }

  build(onProgress = () => {}) {
    const steps = [
      ['Terräng', () => this.buildTerrain()], ['Väg', () => this.buildRoad()], ['Sjöar', () => this.buildWater()],
      ['Skog', () => this.buildForest()], ['Byar', () => this.buildVillages()], ['Djur', () => this.buildAnimals()],
      ['Publik och valv', () => this.buildSegments()], ['Skyltar i kurvorna', () => this.buildChevrons()], ...(OK ? [['Pyramider', () => D.pyramids(this)], ['Kanjonbron och klipporna', () => LM.build(this)]] : []), ['Berg', () => this.buildFarMountains()], ['Båtar', () => this.buildBoats()], ['Gräs och blommor', () => this.buildGrass()], ['Snö', () => this.buildSnow()], ['Ljus och reflexer', () => { upgradeMats(this.scene); this.updateEnv(true); }], ['Optimerar', () => { this.chunkInstances(); this.buildReflection(); }],
    ];
    return steps.reduce((p, [name, fn], i) => p.then(() => new Promise(res => { onProgress(name, i / steps.length); setTimeout(() => { fn(); res(); }, 16); })), Promise.all([this.scanReady, this.skyReady]));
  }

  buildTerrain() {
    const B = R.BOUNDS, M = 2000;
    const x0 = B.x0 - M, x1 = B.x1 + M, z0 = B.z0 - M, z1 = B.z1 + M;
    if (OK && !PADS.length) PADS.push(...D.pads());
    const NX = this.quality === 'high' ? (OK ? 470 : 420) : 300, NZ = Math.round(NX * (z1 - z0) / (x1 - x0));
    FLAT = Math.max(14, (x1 - x0) / NX * 0.75);
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, NX, NZ); geo.rotateX(-Math.PI / 2); geo.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const p = geo.attributes.position, n = p.count, col = new Float32Array(n * 3), dist = new Float32Array(n), sp = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const x = p.getX(i), z = p.getZ(i); const nr = R.nearest(x, z, 4);
      dist[i] = nr.d; p.setY(i, terrainHeight(x, z, nr));
    }
    geo.computeVertexNormals();
    const nor = geo.attributes.normal, c = new THREE.Color();
    const grass = new THREE.Color(0x668040), grass2 = new THREE.Color(0x8c9650), forest = new THREE.Color(0x48552f), rock = new THREE.Color(0x6c706c), snow = new THREE.Color(0xf2f5fa), sand = new THREE.Color(0xb9a27a), gravel = new THREE.Color(0x8a8070), field = new THREE.Color(0xb6a24c);
    const sandA = new THREE.Color(0xe2c38f), sandB = new THREE.Color(0xd3a86f), sandC = new THREE.Color(0xc08a58), rockS = new THREE.Color(0xa06e48), lawn = new THREE.Color(0x6a9a3a), paving = new THREE.Color(0xcfc6b6), beach = new THREE.Color(0xf1e2bf), seabed = new THREE.Color(0xe6dcb4), sandRoad = new THREE.Color(0xc9ad83);
    const lk = R.LAKES[0];
    for (let i = 0; i < n; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), slope = 1 - nor.getY(i);
      const nz = fbm(x * 0.004, z * 0.004, 3);
      if (OK) { const w4 = okVert(x, y, z, slope, dist[i], c, nz); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; sp.set(w4, i * 4); continue; }
      c.copy(grass).lerp(grass2, 0.5 + nz * 0.5);
      const nr = R.nearest(x, z, 4); const zone = nr.i >= 0 ? R.zoneAt(nr.i * R.STEP).kind : 'forest';
      if (zone === 'forest' || zone === 'lake') c.lerp(forest, 0.55 * smooth(15, 60, dist[i]));
      if (zone === 'farm' && dist[i] > 14 && dist[i] < 300 && Math.sin(x * 0.02) * Math.cos(z * 0.017) > 0.1) c.lerp(field, 0.6);
      c.lerp(rock, smooth(0.3, 0.6, slope));
      if (y < R.WATER + 2.5) c.lerp(sand, smooth(R.WATER + 2.5, R.WATER + 0.5, y));
      c.lerp(snow, smooth(175, 215, y + nz * 25) * (1 - smooth(0.45, 0.7, slope) * 0.6));
      if (dist[i] < 9) c.lerp(gravel, 0.7);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      { // materialvikter: gräs, skogsmark, sten, snö (sand vid sjöar och grus vid vägen får ingen detalj)
        let wf = (zone === 'forest' || zone === 'lake') ? smooth(12, 45, dist[i]) * 0.85 : 0;
        const wr = smooth(0.3, 0.6, slope), wn = smooth(175, 215, y + nz * 25) * (1 - smooth(0.45, 0.7, slope) * 0.6);
        let rest = (1 - wr) * (1 - wn) * (1 - smooth(R.WATER + 2.5, R.WATER + 0.5, y)) * smooth(7, 10, dist[i]);
        sp.set([rest * (1 - wf), rest * wf, wr * (1 - wn), wn], i * 4);
      }
    }
    geo.setAttribute('dsp', new THREE.BufferAttribute(sp, 4));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    let tm;
    if (HQ) {
      const rep = new THREE.Vector2((x1 - x0) / 7, (z1 - z0) / 7);
      const map = OK ? canvasTex(512, 512, (g, w, h) => { // sandkorn och små vindrefflor
        const img = g.createImageData(w, h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = 0.88 + (tfbm(x / 64, y / 64, 8, 4) - 0.5) * 0.16 + (hash2(x, y) - 0.5) * 0.1; const i = (y * w + x) * 4; img.data[i] = 232 * k; img.data[i + 1] = 226 * k; img.data[i + 2] = 214 * k; img.data[i + 3] = 255; }
        g.putImageData(img, 0, 0);
      }) : canvasTex(512, 512, (g, w, h) => {
        g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, w, h);
        const img = g.getImageData(0, 0, w, h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = tfbm(x / 64, y / 64, 8, 4); const k = 0.82 + v * 0.3; const i = (y * w + x) * 4; img.data[i] *= k; img.data[i + 1] *= k * 1.02; img.data[i + 2] *= k * 0.95; }
        g.putImageData(img, 0, 0);
        const r = R.rng(77); for (let i = 0; i < 9000; i++) { const v = 150 + r() * 105 | 0, x = r() * w, y = r() * h, l = 3 + r() * 7; g.strokeStyle = `rgba(${v},${v + 8},${v - 20},0.55)`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y - l); g.stroke(); }
      });
      const nmap = OK ? normalTex(256, 256, (x, y) => tfbm(x / 32, y / 32, 8, 4) * 0.5, 2.2) : normalTex(256, 256, (x, y) => tfbm(x / 32, y / 32, 8, 4), 2.5);
      map.repeat.copy(rep); nmap.repeat.copy(rep);
      tm = new THREE.MeshStandardMaterial({ vertexColors: true, map, normalMap: nmap, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.95 });
      tm.userData.keep = true;
      MT.terrainMat(tm, OK ? [MT.L.sand, MT.L.grass, MT.L.rock, MT.L.paving] : [MT.L.grass, MT.L.forest, MT.L.rock, MT.L.snow]);
    } else tm = new THREE.MeshLambertMaterial({ vertexColors: true });
    const m = new THREE.Mesh(geo, tm); m.userData.keepMat = true;
    m.receiveShadow = true; this.scene.add(m); this.terrain = m;
    if (OK) { // avstånd till land för varje punkt i havet (till vattnets färg), räknat på terrängens rutnät
      const W = NX + 1, H = NZ + 1, d = new Float32Array(n).fill(1e6), q = (x1 - x0) / NX, dg = q * 1.414;
      for (let i = 0; i < n; i++) if (p.getY(i) > R.WATER - 0.4) d[i] = 0;
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i; let v = d[k]; if (i) v = Math.min(v, d[k - 1] + q); if (j) { v = Math.min(v, d[k - W] + q); if (i) v = Math.min(v, d[k - W - 1] + dg); if (i < NX) v = Math.min(v, d[k - W + 1] + dg); } d[k] = v; }
      for (let j = H - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) { const k = j * W + i; let v = d[k]; if (i < NX) v = Math.min(v, d[k + 1] + q); if (j < H - 1) { v = Math.min(v, d[k + W] + q); if (i) v = Math.min(v, d[k + W - 1] + dg); if (i < NX) v = Math.min(v, d[k + W + 1] + dg); } d[k] = v; }
      const px = new Uint8Array(n); for (let i = 0; i < n; i++) px[i] = Math.min(255, Math.sqrt(d[i] / 1400) * 255);
      const t = new THREE.DataTexture(px, W, H, THREE.RedFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
      this.shoreMap = { t, box: new THREE.Vector4(x0, z0, x1 - x0, z1 - z0) };
    }
    if (OK) this.buildDetailTerrain(geo, tm);
  }

  // Ökenkusten: finare terräng där den grova inte räcker till (kanjonen och klippkusten).
  // Den grova terrängen sänks under de fina bitarna så att de inte krockar.
  buildDetailTerrain(coarse, tm) {
    const C = CAN, cl = R.CLIFF, s0 = C.s - 700, s1 = cl[1] * R.L, P = V(); // kustbiten börjar där havet börjar, före bron
    // kanjonen: rak ram vid bron, v längs kanjonen, u tvärs över. Kolumnerna följer kanjonens slingor och ligger
    // tätt i klippväggarna (där avsatserna är) och glest på platån, så att väggarna blir skarpa utan trappsteg.
    const wideAt = v => 1 + Math.max(0, Math.abs(v) - 450) / 600, Uc = v => 115 * wideAt(v) + 100;
    const mid = v => 70 * Math.sin(v / 380) * smooth(160, 700, Math.abs(v));
    const vs = []; for (let v = -1300; v <= 1300; v += 5 * Math.min(2.6, Math.max(1, wideAt(v) ** 0.7))) vs.push(v);
    const DD = [0, 1.5, 3, 4.5, 6, 7.5, 9, 10.5, 12, 14, 17, 20, 23, 26, 27.5, 29, 30.5, 32, 33.5, 35, 36.5, 38, 40, 42, 45, 48, 51, 54, 57, 60, 61.5, 63, 64.5, 66, 67.5, 69, 70.5, 73];
    const FLOOR = [0.82, 0.55, 0.25], NP = 9;
    const acsAt = v => { // avstånd från kanjonens mitt, ena sidan (utan 0)
      const wd = wideAt(v), w = (C.w0 + 9 * Math.sin(v / 230) * smooth(140, 400, Math.abs(v))) * wd, U = Uc(v), A = w + 73 * wd, out = [];
      for (const f of FLOOR.slice().reverse()) out.push(w * (1 - f));
      for (const d of DD) out.push(w + d * wd);
      for (let k = 1; k <= NP; k++) out.push(A + (U - A) * (k / NP) ** 1.6);
      return out;
    };
    const NU = acsAt(0).length * 2 + 1, cliffA = Math.round((s1 - s0) / 4.5) + 1;
    const OFFS = []; for (let o = -340; o < -72; o += 9) OFFS.push(o); for (let o = -72; o <= -9; o += 2.25) OFFS.push(o); for (let o = -6; o <= 30; o += 3) OFFS.push(o); // ända in under vägen och lite på andra sidan
    const rowU = vs.map(v => { const a = acsAt(v), m = mid(v); return [...a.slice().reverse().map(x => m - x), m, ...a.map(x => m + x)]; });
    const strips = [
      { na: vs.length, nb: NU, pt: (a, b, o) => { const v = vs[a], u = rowU[a][b]; return o.set(C.x + C.tx * u + C.nx * v, 0, C.z + C.tz * u + C.nz * v); } },
      { na: cliffA, nb: OFFS.length, pt: (a, b, o) => R.pos(s0 + a * 4.5, OFFS[b], o), skip: true }, // klippkusten (följer vägen, havssidan): tätt vid stupet
    ];
    // sänk grova punkter som ligger helt inne i en fin bit
    const inCan = (x, z, M) => { const rx = x - C.x, rz = z - C.z, u = rx * C.tx + rz * C.tz, v = rx * C.nx + rz * C.nz; return v > vs[0] + M && v < vs[vs.length - 1] - M && Math.abs(u - mid(v)) < Uc(v) - M; };
    const p = coarse.attributes.position, M = 34;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      let inside = inCan(x, z, M);
      if (!inside) { const nr = R.nearest(x, z, 4); if (nr.i >= 0) { const sN = nr.i * R.STEP, off = (x - R.raw.PX[nr.i]) * -R.raw.TZ[nr.i] + (z - R.raw.PZ[nr.i]) * R.raw.TX[nr.i]; inside = sN > s0 + 42 && sN < s1 - 42 && off < -12 && off > -298; } } // en grov ruta (30 m) med en sänkt hörna ska ligga helt under den fina biten
      if (inside) p.setY(i, p.getY(i) - 45);
    }
    p.needsUpdate = true; coarse.computeVertexNormals();
    for (const st of strips) {
      const { na, nb } = st, n = na * nb;
      const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), sp = new Float32Array(n * 4), idx = [], c = new THREE.Color();
      const cov = st.skip ? new Uint8Array(n) : null; // kustbiten hoppar över det som kanjonbiten redan täcker
      for (let a = 0; a < na; a++) for (let b = 0; b < nb; b++) {
        st.pt(a, b, P); const k = a * nb + b;
        pos[k * 3] = P.x; pos[k * 3 + 1] = terrainHeight(P.x, P.z) + 0.25; pos[k * 3 + 2] = P.z;
        if (cov) cov[k] = inCan(P.x, P.z, 2) ? 1 : 0;
      }
      for (let a = 0; a < na - 1; a++) for (let b = 0; b < nb - 1; b++) { const k = a * nb + b; if (cov && cov[k] && cov[k + 1] && cov[k + nb] && cov[k + nb + 1]) continue; idx.push(k, k + 1, k + nb, k + 1, k + nb + 1, k + nb); }
      // framsidan uppåt oavsett hur ramen är vänd
      { const A = new THREE.Vector3(pos[0], 0, pos[2]), B = new THREE.Vector3(pos[3], 0, pos[5]), Cc = new THREE.Vector3(pos[nb * 3], 0, pos[nb * 3 + 2]); if (B.sub(A).cross(Cc.sub(A)).y < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      const nor = g.attributes.normal;
      for (let k = 0; k < n; k++) {
        const x = pos[k * 3], y = pos[k * 3 + 1] - 0.25, z = pos[k * 3 + 2], nr = R.nearest(x, z, 4);
        const w4 = okVert(x, y, z, 1 - nor.getY(k), nr.d, c, fbm(x * 0.004, z * 0.004, 3)); col.set([c.r, c.g, c.b], k * 3); sp.set(w4, k * 4);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('dsp', new THREE.BufferAttribute(sp, 4));
      const m = new THREE.Mesh(g, tm); m.receiveShadow = true; m.userData.keepMat = true; this.scene.add(m);
    }
  }

  buildRoad() {
    const W = HQ ? 512 : 256, Hh = W * 4, rr = R.rng(91);
    const tex = canvasTex(W, Hh, (x, w, h) => {
      x.fillStyle = R.ROUTE.night ? '#4a4b4f' : OK ? '#6e6a64' : '#64615c'; x.fillRect(0, 0, w, h);
      const img = x.getImageData(0, 0, w, h);
      for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) { const i = (y * w + xx) * 4, n = tfbm(xx / 40, y / 40, Math.round(w / 40), 3), grain = hash2(xx, y); const k = 0.78 + n * 0.32 + (grain - 0.5) * (HQ ? 0.06 : 0.28); /* i läget Hög kommer kornet från riktig asfalt */ img.data[i] *= k; img.data[i + 1] *= k; img.data[i + 2] *= k; }
      // slitna hjulspår
      for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) { const u = xx / w, k = 1 - 0.13 * (Math.exp(-((u - 0.3) ** 2) / 0.003) + Math.exp(-((u - 0.7) ** 2) / 0.003)); const i = (y * w + xx) * 4; img.data[i] *= k; img.data[i + 1] *= k; img.data[i + 2] *= k; }
      x.putImageData(img, 0, 0);
      // lagningar och sprickor
      for (let i = 0; i < 3; i++) { x.fillStyle = 'rgba(25,25,28,0.22)'; x.fillRect(rr() * w * 0.8, rr() * h, w * (0.1 + rr() * 0.2), h * (0.03 + rr() * 0.05)); }
      x.strokeStyle = 'rgba(18,18,20,0.55)'; x.lineWidth = Math.max(1, w / 400);
      for (let i = 0; i < 7; i++) { let px = rr() * w, py = rr() * h; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 8; k++) { px += (rr() - 0.5) * w * 0.08; py += rr() * h * 0.02; x.lineTo(px, py); } x.stroke(); }
      // linjer (lite slitna)
      const line = (x0, lw, y0, y1, col = '#e8e8df') => { x.fillStyle = col; x.fillRect(x0, y0, lw, y1 - y0); x.fillStyle = 'rgba(70,70,74,0.5)'; for (let i = 0; i < (y1 - y0) / 3; i++) x.fillRect(x0 + rr() * lw, y0 + rr() * (y1 - y0), 1 + rr() * 2, 1 + rr() * 3); };
      line(w * 0.055, w * 0.028, 0, h); line(w * 0.917, w * 0.028, 0, h);
      if (OK) { line(w * 0.468, w * 0.024, 0, h, '#e8b628'); line(w * 0.508, w * 0.024, 0, h, '#e8b628'); } // dubbla gula mittlinjer
      else line(w * 0.486, w * 0.03, 0, h / 3);
    });
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const roadNormal = HQ ? normalTex(256, 1024, (xx, y) => hash2(xx, y) * 0.6 + tnoise(xx / 6, y / 6, 256 / 6 | 0) * 0.4, 1.6) : null;
    const EG = OK ? '214,184,140' : '70,95,40';
    const gravel = canvasTex(256, 512, (x, w, h) => { x.fillStyle = OK ? '#b5a07d' : '#7d7466'; x.fillRect(0, 0, w, h); const r = R.rng(55); for (let i = 0; i < 7000; i++) { const v = 80 + r() * 110 | 0; x.fillStyle = `rgb(${v},${v - 6},${v - 16})`; const sz = 1 + r() * 3; x.fillRect(r() * w, r() * h, sz, sz * (0.6 + r() * 0.6)); } const g2 = x.createLinearGradient(0, 0, w, 0); g2.addColorStop(0, `rgba(${EG},0.55)`); g2.addColorStop(0.18, `rgba(${EG},0)`); g2.addColorStop(0.82, `rgba(${EG},0)`); g2.addColorStop(1, `rgba(${EG},0.55)`); x.fillStyle = g2; x.fillRect(0, 0, w, h); });
    const mk = (half, lift, uv) => {
      const n = R.NS + 1, pos = new Float32Array(n * 6), uvs = new Float32Array(n * 4), idx = [];
      const P = V(), Q = V();
      for (let i = 0; i < n; i++) {
        const s = i * R.STEP; R.pos(s, -half, P); R.pos(s, half, Q);
        pos.set([P.x, P.y + lift, P.z, Q.x, Q.y + lift, Q.z], i * 6);
        uvs.set([0, s / 18, 1, s / 18], i * 4);
        if (i < n - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals();
      return g;
    };
    // vägens uv: tvärs 0–1 över 6,6 m, längs 1 per 18 m. Asfaltfotot är 2 × 2 m.
    const road = new THREE.Mesh(mk(3.3, 0.08), HQ ? MT.roadMat(new THREE.MeshStandardMaterial({ map: tex, normalMap: roadNormal, normalScale: new THREE.Vector2(0.15, 0.15), roughness: 0.88 }), new THREE.Vector2(3.3, 9)) : new THREE.MeshLambertMaterial({ map: tex })); road.receiveShadow = true;
    if (HQ && OK && R.ROUTE.night && road.material.userData.U) { const m = road.material; m.userData.U.uWet.value = 1; m.envMapIntensity = 1.6; this.roadM = m; } // Neonnatten: våt, blank asfalt
    const sg = mk(4.7, 0.04);
    { const n = sg.attributes.position.count, c = new Float32Array(n * 3).fill(1); if (OK) for (let i = 0; i < n; i++) { const k = R.zoneAt((i >> 1) * R.STEP).kind; if (k === 'city' || k === 'beach') c.set([0.42, 0.49, 0.62], i * 3); } sg.setAttribute('color', new THREE.BufferAttribute(c, 3)); } // i staden är vägrenen grå hela vägen till trottoaren
    const shoulder = new THREE.Mesh(sg, HQ ? MT.uvMat(new THREE.MeshStandardMaterial({ map: gravel, vertexColors: true, roughness: 1 }), MT.L.gravel, new THREE.Vector2(9.4, 18), { fadeMap: 0.5 }) : new THREE.MeshLambertMaterial({ map: gravel })); shoulder.receiveShadow = true;
    this.scene.add(shoulder, road);
    if (OK) D.sidewalks(this);
    // km-stolpar
    const postG = new THREE.CylinderGeometry(0.05, 0.05, 1.3, 6), postM = new THREE.MeshLambertMaterial({ color: 0xffffff });
    for (let km = 1; km * 1000 < R.L; km++) {
      if (OK && Math.abs(km * 1000 - CAN.s) < CAN.half + 12) continue; // inte mitt på bron
      const p = R.pos(km * 1000, 6.2);
      const post = new THREE.Mesh(postG, postM); post.position.copy(p); post.position.y += 0.65; this.scene.add(post);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTexture(km + ' km', { w: 256, h: 128, bg: '#1d5fbf', font: 'bold 70px system-ui', border: '#fff' }) }));
      sp.position.copy(p); sp.position.y += 1.7; sp.scale.set(1.4, 0.7, 1); this.scene.add(sp);
    }
  }

  buildWater() {
    const B = R.BOUNDS;
    const g = new THREE.PlaneGeometry(B.x1 - B.x0 + 4000, B.z1 - B.z0 + 4000, 1, 1); g.rotateX(-Math.PI / 2); g.translate((B.x0 + B.x1) / 2, R.WATER, (B.z0 + B.z1) / 2);
    if (HQ) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]), 2));
      const wn = normalTex(256, 256, (x, y) => tfbm(x / 32, y / 32, 8, 4), 2.2), wn2 = wn.clone();
      const rp = (B.x1 - B.x0 + 4000) / 24; wn.repeat.set(rp, rp); wn2.repeat.set(rp * 0.37, rp * 0.37);
      this.waterMat = new THREE.MeshStandardMaterial({ color: OK ? 0x1c9db0 : 0x1a3f55, roughness: OK ? 0.05 : 0.06, metalness: 0.0, normalMap: wn, normalScale: new THREE.Vector2(0.28, 0.28), transparent: true, opacity: OK ? 0.86 : 0.93, envMapIntensity: OK ? 1.3 : 1.6 });
      this.anim.push(t => { wn.offset.set(t * 0.012, t * 0.008); });
      if (OK && this.shoreMap) { // hav: ljust turkost över sandbotten, djupblått längre ut, vita gäss på vågorna
        const wm = this.waterMat; Object.assign(wm, { roughness: 0.16, envMapIntensity: 0.62, opacity: 1 }); wm.color.set(0xffffff); wm.normalScale.set(0.42, 0.42);
        wm.onBeforeCompile = sh => {
          Object.assign(sh.uniforms, { uShore: { value: this.shoreMap.t }, uBox: { value: this.shoreMap.box }, uTime: this.windU });
          sh.vertexShader = 'varying vec2 vW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = position.xz;');
          sh.fragmentShader = 'varying vec2 vW; uniform sampler2D uShore; uniform vec4 uBox; uniform float uTime;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
            float sr = texture2D(uShore, (vW - uBox.xy) / uBox.zw).r, sd = sr * sr * 1400.0;
            float n1 = texture2D(normalMap, vW * 0.0021 + uTime * 0.0006).r - 0.5, n2 = texture2D(normalMap, vW * 0.011 - uTime * 0.002).g - 0.5;
            float dd = sd * (1.0 + n1 * 0.9);
            vec3 wc = mix(vec3(0.20, 0.62, 0.60), vec3(0.025, 0.36, 0.42), smoothstep(8.0, 90.0, dd));
            wc = mix(wc, vec3(0.006, 0.115, 0.235), smoothstep(80.0, 420.0, dd)); wc = mix(wc, vec3(0.004, 0.055, 0.15), smoothstep(400.0, 1300.0, dd));
            wc *= 1.0 + n2 * 0.55;
            float cap = smoothstep(0.17, 0.24, texture2D(normalMap, vW * vec2(0.021, 0.034) + vec2(uTime * 0.006, uTime * 0.003)).r - 0.5 + n2 * 0.35) * smoothstep(60.0, 200.0, sd);
            diffuseColor.rgb = mix(wc, vec3(0.85, 0.9, 0.92), cap * 0.55); diffuseColor.a = mix(0.62, 0.97, smoothstep(0.0, 70.0, sd));`);
        };
      }
    } else this.waterMat = new THREE.MeshPhongMaterial({ color: OK ? 0x22a5b5 : 0x1f4f6e, specular: 0xffd2a0, shininess: 90, transparent: true, opacity: 0.92 });
    const m = new THREE.Mesh(g, this.waterMat); m.receiveShadow = true; m.userData.keepMat = true; this.scene.add(m);
    if (OK) { this.buildSurf(); return; } // bryggan byggs vid stranden i staden
    // brygga och båt vid första sjön
    const sh = this.findShore(R.GEOM_IS_KUST ? 0.2 : R.LAKES[0].f); if (!sh) return;
    const { s, side, off } = sh; const shore = R.pos(s, side * off); const out = R.pos(s, side * (off + 80));
    const dir = new THREE.Vector3().subVectors(out, shore).setY(0).normalize(); const yaw = Math.atan2(dir.x, dir.z);
    const pier = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.25, 40), new THREE.MeshLambertMaterial({ color: 0x8a6a48 }));
    pier.position.set(shore.x + dir.x * 18, R.WATER + 0.6, shore.z + dir.z * 18); pier.rotation.y = yaw; pier.castShadow = true; this.scene.add(pier);
    const boat = new THREE.Mesh(merge([[new THREE.BoxGeometry(1.4, 0.5, 4), 0xc0392b], [new THREE.BoxGeometry(1.1, 0.1, 3.4), 0xeeeeee, M4(0, 0.28, 0)]]), lambertVC);
    boat.position.set(pier.position.x + dir.x * 40 + 4, R.WATER + 0.2, pier.position.z + dir.z * 40); boat.rotation.y = yaw + 0.5; this.scene.add(boat);
    this.anim.push(t => { boat.position.y = R.WATER + 0.2 + Math.sin(t * 1.3) * 0.08; boat.rotation.z = Math.sin(t * 0.9) * 0.04; });
  }

  scatter(count, filter, seed) { // slumpade platser längs vägen
    const rnd = R.rng(seed), out = [];
    let guard = 0;
    while (out.length < count && guard++ < count * 30) {
      const s = rnd() * R.L, side = rnd() < 0.5 ? -1 : 1;
      const off = side * (9 + Math.pow(rnd(), 1.6) * 520);
      const p = R.pos(s, off); const nr = R.nearest(p.x, p.z, 6);
      if (nr.d < 8.5) continue;
      const zone = R.zoneAt(nr.i * R.STEP);
      const y = terrainHeight(p.x, p.z, nr);
      if (y < R.WATER + 1) continue;
      if (y < R.WATER + 5 && rnd() < 0.85) continue;
      if (!filter(zone, nr.d, y, rnd)) continue;
      out.push([p.x, y, p.z, rnd(), nr.d]);
    }
    return out;
  }

  scatterNear(count, dMin, dMax, dens, seed) { // nära vägen, höjd från terrängen
    const rnd = R.rng(seed), out = []; let guard = 0;
    while (out.length < count && guard++ < count * 12) {
      const s = rnd() * R.L, side = rnd() < 0.5 ? -1 : 1, off = side * (dMin + Math.pow(rnd(), 1.4) * (dMax - dMin));
      const p = R.pos(s, off), z = R.zoneAt(s); if (rnd() > dens(z)) continue;
      const nr = R.nearest(p.x, p.z, 6); if (nr.d < dMin - 0.5) continue;
      const y = terrainHeight(p.x, p.z, nr); if (y < R.WATER + 1.2) continue;
      out.push([p.x, y, p.z, rnd(), nr.d]);
    }
    return out;
  }

  instanced(geo, mat, pts, scaleFn, { shadow = true, yaw = true, tint = null, scale3 = null } = {}) {
    const m = new THREE.InstancedMesh(geo, mat, pts.length); const mx = new THREE.Matrix4();
    if (tint && HQ) pts.forEach((p, i) => m.setColorAt(i, tint(p)));
    pts.forEach((p, i) => { const s = scaleFn(p); mx.compose(new THREE.Vector3(p[0], p[1], p[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, typeof yaw === 'function' ? yaw(p) : yaw ? p[3] * 6.283 : 0, 0)), scale3 ? new THREE.Vector3(...scale3(p, s)) : new THREE.Vector3(s, s, s)); m.setMatrixAt(i, mx); });
    m.castShadow = shadow && this.quality === 'high'; m.receiveShadow = true; this.scene.add(m); return m;
  }

  // Granar, björkar och buskar med riktiga grenar. Nära vägen full modell, längre bort en bild av samma träd.
  scannedForest(hi) {
    const pick = (l, k, n) => l.filter((p, i) => i % n === k), split = (l, d) => [l.filter(p => p[4] < d), l.filter(p => p[4] >= d)];
    const tint = (p, base = 1) => { const k = base * (0.92 + p[3] * 0.36); return new THREE.Color(k * (0.94 + ((p[3] * 7.3) % 1) * 0.16), k, k * (0.86 + ((p[3] * 3.1) % 1) * 0.16)); }, M = SC.leafMat;
    const S1 = SC.spruce('imp1'), S2 = SC.spruce('imp2'), BI = SC.birch(), F1 = SC.farTree('imp1'), F2 = SC.farTree('imp2'), FB = SC.farTree('impB');
    const sink = l => l.map(p => [p[0], p[1] - 0.15, p[2], p[3], p[4]]);
    const dens = { forest: 1, lake: 0.3, fjall: 0.18, farm: 0.12, village: 0.15 };
    const pines = sink(this.scatter(hi ? 6500 : 3500, (z, d, y, r) => r() < dens[z.kind] * (y > 200 ? 0.15 : 1) * (z.kind === 'farm' && d < 300 ? 0.2 : 1), 101));
    const birches = sink(this.scatter(hi ? 1900 : 900, (z, d, y, r) => y < 170 && r() < ({ forest: 0.4, lake: 1, fjall: 0.1, farm: 0.5, village: 0.6 })[z.kind], 202));
    if (hi) pines.push(...sink(this.scatter(5000, (z, d) => d > 125 && /forest|lake/.test(z.kind), 131))); // tätare skog en bit bort, där träden är bilder
    const size = p => 0.75 + Math.pow(p[3], 1.4) * 0.95, bsize = p => 0.65 + p[3] * 0.6;
    const [pn, pf] = split(pines, 120), [bn, bf] = split(birches, 120), edge = sink(this.scatterNear(hi ? 2600 : 900, 11, 55, z => ({ forest: 1, lake: 0.45, fjall: 0.15, farm: 0.08, village: 0.05 })[z.kind], 111));
    [[S1, 0], [S2, 1]].forEach(([g, k]) => { this.instanced(g, M, [...pick(pn, k, 2), ...pick(edge, k, 2)], size, { tint }); });
    this.instanced(BI, M, bn, bsize, { tint }); this.instanced(FB, M, bf, bsize, { tint: p => tint(p, 0.55), shadow: false });
    // unga granar, buskar, ormbunkar och ris i skogskanten
    const low = this.scatterNear(hi ? 4200 : 1300, 5.8, 34, z => ({ forest: 1, lake: 1, fjall: 0.4, farm: 0.35, village: 0.25 })[z.kind], 222), wood = z => /forest|lake/.test(z), kind = p => { const nr = R.nearest(p[0], p[2], 6); return nr.i >= 0 ? R.zoneAt(nr.i * R.STEP).kind : 'forest'; };
    const rc = R.rng(515), clump = []; // riset växer i klungor
    for (const p of low) { if (p[1] + fbm(p[0] * 0.004, p[2] * 0.004, 3) * 25 > 168) continue; const wd = wood(kind(p)), n = hi ? (wd ? 3 + (rc() * 3 | 0) : 1) : 2; for (let i = 0; i < n; i++) { const a = rc() * 6.283, r = i ? 0.5 + rc() * 2 : 0, x = p[0] + Math.cos(a) * r, z = p[2] + Math.sin(a) * r, nr = R.nearest(x, z, 6); if (nr.d < 5.6) continue; clump.push([x, terrainHeight(x, z, nr) - 0.03, z, rc(), nr.d, p[3]]); } }
    const W = clump.filter(p => wood(kind(p))), O = clump.filter(p => !wood(kind(p)));
    const put = (key, h, pts, f, planes = 3, sway = 0.3, shadow = false) => pts.length && this.instanced(SC.plant(key, h, planes, sway), M, pts, f, { tint: p => { const c = tint(p, 0.74); c.g *= 0.9; return c; }, shadow });
    const f7 = p => 0.7 + p[3] * 0.7; // en mängd per sort, så att det blir få ritanrop
    put('fernA', 0.68, [...pick(W, 0, 6), ...pick(W, 9, 18), ...pick(W, 15, 18)], f7); put('fernB', 0.58, [...pick(W, 1, 6), ...pick(O, 2, 3)], f7); put('lingon', 0.46, [...pick(W, 2, 6), ...pick(W, 4, 6)], f7);
    put('sapl', 2.1, pick(W, 3, 18), p => 0.5 + p[3] * 0.9, 4, 0.15, true); put('orn', 0.95, pick(O, 1, 3), f7);
    this.instanced(SC.bush(3), M, [...pick(W, 5, 24), ...pick(O, 0, 15)], p => 0.55 + p[3] * 0.8, { tint: p => tint(p, 0.85) });
    // glesare skog längre bort så att åsarna inte blir kala
    const far = [], rf = R.rng(808), B = R.BOUNDS;
    for (let i = 0; i < (hi ? 12000 : 4000); i++) {
      const x = B.x0 - 1500 + rf() * (B.x1 - B.x0 + 3000), z = B.z0 - 1500 + rf() * (B.z1 - B.z0 + 3000);
      const nr = R.nearest(x, z, 8); if (nr.d < 450) continue;
      const y = terrainHeight(x, z, nr); if (y < R.WATER + 1 || y > 230 || fbm(x * 0.002, z * 0.002, 2) < -0.1) continue;
      far.push([x, y - 0.3, z, rf(), nr.d, 1]);
    }
    [[F1, 0], [F2, 1]].forEach(([g, k]) => this.instanced(g, M, [...pick(pf, k, 2), ...pick(far, k, 2)], p => p[5] ? 1.15 + p[3] * 0.9 : size(p), { shadow: false, tint: p => tint(p, p[5] ? 1 : 1.2) }));
    // stenblock: samma skannade block som i öknen, grå som granit
    const rocks = this.scatter(hi ? 900 : 500, (z, d, y, r) => r() < (z.kind === 'fjall' ? 1 : 0.3), 303), grey = p => { const k = 0.82 + ((p[3] * 5.3) % 1) * 0.3; return new THREE.Color(k * 0.46, k * 0.84, k * 1.3); };
    ['boulder_02', 'boulder_03', 'boulder_04', 'boulder_05', 'boulder_06', 'rock_face_01'].forEach((n, k) => this.instanced(SC.rock(n), SC.rockMat, pick(rocks, k, 6).map(p => [p[0], p[1] - 0.12, p[2], p[3], p[4]]), p => [0.9, 0.8, 0.8, 1.6, 1.9, 0.5][k] * (0.5 + p[3] * p[3] * 2), { tint: grey }));
  }
  buildForest() {
    if (OK) return D.flora(this);
    const hi = this.quality === 'high';
    if (SC.ok) return this.scannedForest(hi);
    let pine, birch;
    if (hi) {
      const tiers = [[new THREE.CylinderGeometry(0.1, 0.3, 5, 7), 0x4a3526, M4(0, 2.5, 0)]];
      for (let i = 0; i < 8; i++) { const t = i / 7, r = 2.9 * (1 - t * 0.85) + 0.25, h = 2.4 - t * 0.7; const cg = jitter(new THREE.ConeGeometry(r, h, 11, 2, true), 0.55 * r, 900 + i); tiers.push([cg, [0x1c3420, 0x203b24, 0x24422a, 0x284a2d, 0x2b5030, 0x2f5634, 0x335b37, 0x386139][i], M4(0, 1.6 + i * 1.15 + h / 2, 0, 0, i * 0.7, 0)]); }
      pine = shadeTree(merge(tiers), 3, 11.5);
      const bparts = [[new THREE.CylinderGeometry(0.11, 0.2, 7.5, 8), 0xe8e5dc, M4(0, 3.75, 0)]];
      const br = R.rng(31);
      for (let i = 0; i < 14; i++) { const y = 0.6 + br() * 6.2, a = br() * 6.28, rad = 0.2 - y * 0.012; bparts.push([new THREE.BoxGeometry(0.16, 0.035 + br() * 0.05, 0.05), 0x2b2b2b, M4(Math.cos(a) * rad, y, Math.sin(a) * rad, 0, -a + Math.PI / 2, 0)]); }
      for (let i = 0; i < 4; i++) { const a = i * 1.6 + 0.4; bparts.push([new THREE.CylinderGeometry(0.03, 0.06, 2.2, 5), 0xd9d5ca, M4(Math.cos(a) * 0.6, 6.2 + i * 0.3, Math.sin(a) * 0.6, Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9)]); }
      for (let i = 0; i < 11; i++) { const a = br() * 6.28, d = 0.5 + br() * 1.3, sc = 0.9 + br() * 0.7; bparts.push([jitter(new THREE.IcosahedronGeometry(1, 2), 0.35, 600 + i, false), [0x557f2e, 0x6a9638, 0x4b7428, 0x7aa545][i % 4], M4(Math.cos(a) * d, 6.4 + br() * 2.6, Math.sin(a) * d, 0, 0, 0, sc, sc * 0.85, sc)]); }
      birch = shadeTree(merge(bparts), 2.2, 9.5);
    } else {
      pine = merge([
        [new THREE.CylinderGeometry(0.18, 0.3, 3, 5), 0x4a3424, M4(0, 1.5, 0)],
        [new THREE.ConeGeometry(2.6, 5.5, 7), 0x23422a, M4(0, 4.6, 0)],
        [new THREE.ConeGeometry(2.0, 4.5, 7), 0x2b4f30, M4(0, 7.0, 0)],
        [new THREE.ConeGeometry(1.3, 3.6, 7), 0x33593a, M4(0, 9.2, 0)],
      ]);
      birch = merge([
        [new THREE.CylinderGeometry(0.14, 0.2, 6, 5), 0xe8e6df, M4(0, 3, 0)],
        [new THREE.IcosahedronGeometry(2.3, 0), 0x6d9a3a, M4(0, 6.6, 0, 0, 0, 0, 1, 1.25, 1)],
        [new THREE.IcosahedronGeometry(1.6, 0), 0x86ad45, M4(0.9, 7.8, 0.4)],
      ]);
    }
    const tint = (p, base = 1) => { const k = base * (0.82 + p[3] * 0.3); return new THREE.Color(k * (0.95 + ((p[3] * 7.3) % 1) * 0.1), k, k * (0.92 + ((p[3] * 3.1) % 1) * 0.12)); };
    const rock = merge([[new THREE.DodecahedronGeometry(1, 0), 0x7d7b74, M4(0, 0.3, 0, 0, 0, 0, 1.2, 0.7, 1)]]);
    const dens = { forest: 1, lake: 0.3, fjall: 0.18, farm: 0.12, village: 0.15 };
    const pines = this.scatter(hi ? 6500 : 3500, (z, d, y, r) => r() < dens[z.kind] * (y > 200 ? 0.15 : 1) * (z.kind === 'farm' && d < 300 ? 0.2 : 1), 101);
    const birches = this.scatter(hi ? 1600 : 900, (z, d, y, r) => y < 170 && r() < ({ forest: 0.4, lake: 1, fjall: 0.1, farm: 0.5, village: 0.6 })[z.kind], 202);
    const rocks = this.scatter(hi ? 900 : 500, (z, d, y, r) => r() < (z.kind === 'fjall' ? 1 : 0.25), 303);
    this.instanced(pine, lambertVC, pines, p => 0.7 + p[3] * 0.75, { tint });
    this.instanced(birch, lambertVC, birches, p => 0.7 + p[3] * 0.6, { tint });
    if (hi) { // tätare skogskant och buskar närmast vägen
      const edge = this.scatterNear(2600, 12, 55, z => ({ forest: 1, lake: 0.45, fjall: 0.15, farm: 0.08, village: 0.05 })[z.kind], 111);
      this.instanced(pine, lambertVC, edge, p => 0.55 + p[3] * 0.8, { tint });
      const bush = shadeTree(merge([[jitter(new THREE.IcosahedronGeometry(1, 1), 0.5, 77, false), 0x3c6428, M4(0, 0.55, 0, 0, 0, 0, 1.3, 0.8, 1.3)], [jitter(new THREE.IcosahedronGeometry(0.7, 1), 0.4, 78, false), 0x4f7a30, M4(0.7, 0.5, 0.3)]]), 1.6, 1.4);
      const bushes = this.scatterNear(3200, 5.5, 30, z => ({ forest: 0.7, lake: 1, fjall: 0.35, farm: 0.4, village: 0.3 })[z.kind], 222);
      this.instanced(bush, lambertVC, bushes, p => 0.5 + p[3] * 0.9, { tint, shadow: false });
    }
    // glesare skog längre bort så att åsarna inte blir kala
    const far = []; const rf = R.rng(808); const B = R.BOUNDS;
    for (let i = 0; i < (hi ? 9000 : 4000); i++) {
      const x = B.x0 - 1500 + rf() * (B.x1 - B.x0 + 3000), z = B.z0 - 1500 + rf() * (B.z1 - B.z0 + 3000);
      const nr = R.nearest(x, z, 8); if (nr.d < 450) continue;
      const y = terrainHeight(x, z, nr); if (y < R.WATER + 1 || y > 230 || fbm(x * 0.002, z * 0.002, 2) < -0.1) continue;
      far.push([x, y, z, rf()]);
    }
    this.instanced(pine, lambertVC, far, p => 1.0 + p[3] * 0.8, { shadow: false, tint });
    this.instanced(rock, lambertVC, rocks, p => 0.6 + p[3] * 2.4, { shadow: false });
  }

  // Bränningar: ett band längs strandlinjen med vågor som rullar in, skum som drar sig tillbaka och blöt sand
  buildSurf() {
    const P = V(), Q = V(), NU = 12, pos = [], uv = [], idx = [], nor = [], hAt = (s, o) => { R.pos(s, -o, P); return terrainHeight(P.x, P.z) - R.WATER; };
    let prev = -1;
    for (let s = 0; s <= R.L; s += 7) {
      const i = Math.floor(s / R.STEP) % R.NS; let o = 0;
      if (ZW.sea[i] && Math.abs(s - CAN.s) > CAN.half + 60) for (let d = 22; d < 420; d += 11) if (hAt(s, d) < 0) { let a = d - 11, b = d; for (let k = 0; k < 5; k++) { const m = (a + b) / 2; if (hAt(s, m) < 0) b = m; else a = m; } o = (a + b) / 2; break; }
      if (!o) { prev = -1; continue; }
      const slope = Math.max(0.02, (hAt(s, o - 4) - hAt(s, o + 4)) / 8), inn = Math.min(15, 1.1 / slope), out = slope > 0.4 ? 16 : 46, base = pos.length / 3;
      for (let k = 0; k <= NU; k++) { const u = -inn + (inn + out) * (k / NU), h = hAt(s, o + u); pos.push(P.x, R.WATER + Math.max(h, 0) + 0.1, P.z); nor.push(0, 1, 0); uv.push(u, s); }
      if (prev >= 0) for (let k = 0; k < NU; k++) { const a = prev + k, b = base + k; idx.push(a, a + 1, b, a + 1, b + 1, b); }
      prev = base;
    }
    if (!idx.length) return;
    { const v = i => new THREE.Vector3(pos[i * 3], 0, pos[i * 3 + 2]), a = v(idx[0]), b = v(idx[1]).sub(a), c = v(idx[2]).sub(a); if (b.cross(c).y < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const fm = canvasTex(256, 256, (x, w, h) => { const im = x.createImageData(w, h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = tfbm(i / 32, j / 32, 8, 4), b = 1 - Math.abs(tfbm(i / 16 + 3, j / 16, 16, 3) * 2 - 1), k = (j * w + i) * 4; im.data[k] = a * 255; im.data[k + 1] = Math.pow(b, 3) * 255; im.data[k + 2] = hash2(i, j) * 255; im.data[k + 3] = 255; } x.putImageData(im, 0, 0); });
    fm.colorSpace = THREE.NoColorSpace; fm.wrapS = fm.wrapT = THREE.RepeatWrapping; fm.anisotropy = 4;
    const m = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { uTime: this.windU, uFm: { value: fm } });
      sh.vertexShader = 'varying vec2 vU;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vU = uv;');
      sh.fragmentShader = 'varying vec2 vU; uniform float uTime; uniform sampler2D uFm;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
        float u = vU.x, v = vU.y, big = texture2D(uFm, vec2(v * 0.0031, 0.3)).r - 0.5, mid = texture2D(uFm, vec2(v * 0.017, 0.7)).r - 0.5;
        vec2 fu = vec2(u * 0.07, v * 0.055); float lace = texture2D(uFm, fu + vec2(uTime * 0.004, 0.0)).g * 0.65 + texture2D(uFm, fu * 2.7).g * 0.45, foam = 0.0, crest = 0.0, reach = -99.0;
        for (int i = 0; i < 4; i++) {
          float ph = fract(uTime * 0.055 + float(i) * 0.25 + big * 1.1), amp = 0.75 + 0.5 * texture2D(uFm, vec2(v * 0.002 + float(i) * 0.37, 0.1)).r;
          float x = ph < 0.8 ? mix(44.0, -5.0 * amp, pow(ph / 0.8, 0.85)) : mix(-5.0 * amp, 2.0, (ph - 0.8) / 0.2); x += mid * 7.0 + big * 5.0; // in mot land, sedan tillbaka
          float brk = smoothstep(30.0, 12.0, x) * (1.0 - smoothstep(0.86, 1.0, ph)), b = u - x; // bryter när det blir grunt
          float edge = smoothstep(-0.35, 0.1, b) * smoothstep(2.4 + 3.0 * brk, 0.3, b), trail = smoothstep(0.0, 0.8, b) * smoothstep(15.0, 1.0, b);
          foam = max(foam, brk * max(edge * (0.55 + lace * 0.7), trail * smoothstep(0.42, 0.8, lace))); crest = max(crest, (1.0 - brk) * smoothstep(-3.0, 0.0, b) * smoothstep(5.0, 0.0, b)); reach = max(reach, -x);
        }
        float wet = smoothstep(-7.5, -4.0, u + mid * 5.0) * smoothstep(1.5, -0.5, u) * 0.42;
        float oa = clamp(foam * 1.15, 0.0, 1.0), sh2 = crest * smoothstep(46.0, 38.0, u) * 0.3;
        vec3 fc = mix(vec3(0.30, 0.21, 0.13), vec3(0.02, 0.30, 0.34), step(0.0, u)); float base = max(wet, sh2);
        diffuseColor = vec4(mix(fc, vec3(1.0), oa / max(oa + base * (1.0 - oa), 0.001)), oa + base * (1.0 - oa)); if (diffuseColor.a < 0.01) discard;`);
    };
    m.userData.keep = true;
    const o = new THREE.Mesh(g, m); o.userData.keepMat = true; o.receiveShadow = true; o.renderOrder = 2; o.frustumCulled = false; this.scene.add(o);
  }

  buildGrass() {
    const hi = HQ; const per = hi ? (OK ? 2.2 : 7) : 0.6; this.grassChunks = []; // tuvor per meter och sida
    const blade = (flowers) => canvasTex(SC.ok && hi ? 512 : 256, SC.ok && hi ? 512 : 256, (g, w, h) => {
      const r = R.rng(flowers ? 12 : 11);
      if (SC.ok) { // riktiga grästuvor, flera i bredd och djup
        const T = [['grassB', 0.72, 0.5], ['grassA', 0.8, 0.46], ['grassC', 0.62, 0.86], ['grassD', 0.6, 0.72], ['grassA', 0.7, 0.4], ['grassB', 0.66, 0.44]];
        T.forEach(([k, a, b], i) => { const ww = a * w, hh = b * h; SC.draw(g, k, [0.02, 0.2, 0.2, 0.38, 0, 0.32][i] * w, h - hh * 0.965, ww, hh, i % 2); });
        if (flowers) for (let i = 0; i < 11; i++) { const x = w * (0.15 + r() * 0.7), y = h * (0.2 + r() * 0.4), c = ['#f4f1e6', '#f1cf3f', '#9d7ad0', '#d9739b', '#6f9fe0'][i % 5], q = w * (0.012 + r() * 0.006); g.strokeStyle = '#5d7a35'; g.lineWidth = w * 0.005; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (r() - 0.5) * w * 0.05, (y + h) / 2, x + (r() - 0.5) * w * 0.08, h); g.stroke(); g.fillStyle = c; for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(x + Math.cos(k * 1.05) * q, y + Math.sin(k * 1.05) * q * 0.7, q * 0.75, q * 0.5, k * 1.05, 0, 7); g.fill(); } g.fillStyle = '#c98a1c'; g.beginPath(); g.arc(x, y, q * 0.5, 0, 7); g.fill(); }
        return;
      }
      for (let i = 0; i < 80; i++) {
        const x0 = w * (0.1 + r() * 0.8), lean = (r() - 0.5) * w * 0.35, top = h * (0.05 + r() * 0.45), bw = 3 + r() * 5;
        const gr = g.createLinearGradient(0, h, 0, top); const c1 = [48 + r() * 30, 80 + r() * 40, 24 + r() * 16], c2 = [110 + r() * 60, 150 + r() * 50, 50 + r() * 30];
        gr.addColorStop(0, `rgb(${c1.map(v => v | 0)})`); gr.addColorStop(1, `rgb(${c2.map(v => v | 0)})`); g.fillStyle = gr;
        g.beginPath(); g.moveTo(x0 - bw, h); g.quadraticCurveTo(x0 + lean * 0.3, (h + top) / 2, x0 + lean, top); g.quadraticCurveTo(x0 + lean * 0.3 + bw * 0.5, (h + top) / 2, x0 + bw, h); g.fill();
      }
      if (flowers) for (let i = 0; i < 9; i++) { const x = w * (0.15 + r() * 0.7), y = h * (0.08 + r() * 0.35), col = ['#ffffff', '#ffe14d', '#b78cff', '#ff7fa8', '#7fb2ff'][i % 5]; g.fillStyle = col; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + Math.cos(k * 1.26) * 5, y + Math.sin(k * 1.26) * 5, 4.5, 0, 7); g.fill(); } g.fillStyle = '#ffcc33'; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
    });
    const mkGeo = () => {
      const pos = [], uv = [], idx = []; const Wd = 1.2, Ht = 0.7;
      for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3, cx = Math.cos(a) * Wd / 2, cz = Math.sin(a) * Wd / 2, b = pos.length / 3;
        pos.push(-cx, 0, -cz, cx, 0, cz, cx, Ht, cz, -cx, Ht, -cz); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(idx); return g;
    };
    const geo = mkGeo(), windU = this.windU;
    const mkMat = map => { const m = hi ? new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95 }) : new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide });
      m.onBeforeCompile = sh => { sh.uniforms.uTime = windU; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vec4 ip = instanceMatrix * vec4(0.,0.,0.,1.); float hh = uv.y; transformed.x += sin(uTime*1.8 + ip.x*0.35 + ip.z*0.21) * 0.09 * hh; transformed.z += cos(uTime*1.4 + ip.z*0.3) * 0.06 * hh;');
      if (!OK && hi) { // tuvans fot får markens färg, så att gräset växer ihop med marken
        sh.vertexShader = 'attribute vec4 gnd; varying vec3 vGnd;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vGnd = gnd.rgb * gnd.rgb;');
        sh.fragmentShader = 'varying vec3 vGnd;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n float up = smoothstep(0.02, 0.7, vMapUv.y), lum = clamp(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)) / 0.1, 0.35, 2.2); vec3 fc = diffuseColor.rgb, tx = texture2D(map, vMapUv).rgb; diffuseColor.rgb = mix(vGnd * mix(1.0, lum, 0.55), mix(fc, vGnd * lum * 1.3, 0.6), up); if (tx.r > tx.g * 1.03 || tx.b > tx.g * 0.85) diffuseColor.rgb = fc;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
      } };
      m.userData.keep = true; return m; };
    const gA = new THREE.Color(0x668040), gB = new THREE.Color(0x8c9650), gF = new THREE.Color(0x48552f), gc = new THREE.Color();
    const matG = mkMat(blade(false)), matF = mkMat(blade(true));
    const GRN = OK ? new THREE.Color(1, 1, 1) : new THREE.Color(0.74, 0.92, 0.5);
    const DRY = SC.ok ? new THREE.Color(1.5, 1.08, 0.86) : new THREE.Color(3.0, 1.35, 0.5);
    const rnd = R.rng(4242), CH = 350, mx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), P = new THREE.Vector3(), col = new THREE.Color();
    for (let c0 = 0; c0 < R.L; c0 += CH) {
      const pts = [], fl = [];
      for (let s = c0; s < Math.min(R.L, c0 + CH); s += 1 / per) {
        const z = R.zoneAt(s).kind; if (z === 'village' && rnd() < 0.5) continue;
        const dry = OK && (z === 'desert' || z === 'pyramid' || z === 'canyon' || z === 'cliff'), town = OK && (z === 'city' || z === 'beach');
        if (OK && Math.abs(s - CAN.s) < CAN.half + 30) continue; // inget gräs i luften bredvid bron
        if (dry && rnd() < (z === 'canyon' || z === 'cliff' ? 0.9 : 0.8)) continue;
        for (const side of [-1, 1]) {
          const seaSide = OK && side < 0 && ZW.sea[Math.floor(s / R.STEP) % R.NS];
          if (seaSide && rnd() < 0.75) continue;
          const near = rnd() < 0.8, n0 = town ? 8.4 : 4.9, off = side * (near ? n0 + (OK ? rnd() : Math.pow(rnd(), 1.35)) * (OK ? 8.5 : 11) : 13.4 + Math.pow(rnd(), 1.5) * 26);
          const sj = s + rnd(); R.pos(sj, off, P);
          let y = P.y - 0.45 + 0.02;
          if (!near) { const nr = R.nearest(P.x, P.z, 4); y = terrainHeight(P.x, P.z, nr); }
          if (y < R.WATER + 0.8 || (!OK && y + fbm(P.x * 0.004, P.z * 0.004, 3) * 25 > 178)) continue;
          (!dry && !seaSide && rnd() < (z === 'farm' || z === 'lake' || z === 'oasis' ? 0.16 : 0.07) ? fl : pts).push([P.x, y, P.z, rnd(), dry || seaSide ? 1 : 0, z === 'forest' || z === 'lake', Math.abs(off)]);
        }
      }
      for (const [arr, mat] of [[pts, matG], [fl, matF]]) {
        if (!arr.length) continue;
        if (!OK) arr.sort((a, b) => a[3] - b[3]); // slumpad ordning, så att färre kan ritas på svagare datorer
        let gg = geo;
        if (!OK && hi) { gg = new THREE.BufferGeometry(); gg.setIndex(geo.index); for (const k in geo.attributes) gg.setAttribute(k, geo.attributes[k]); const u = new Uint8Array(arr.length * 4);
          arr.forEach((p, i) => { gc.copy(gA).lerp(gB, 0.5 + fbm(p[0] * 0.004, p[2] * 0.004, 3) * 0.5); if (p[5]) gc.lerp(gF, 0.55 * smooth(15, 60, p[6])); u.set([gc.r, gc.g, gc.b, 1].map(v => Math.min(255, Math.sqrt(v * 0.56) * 255)), i * 4); });
          gg.setAttribute('gnd', new THREE.InstancedBufferAttribute(u, 4, true)); }
        const m = new THREE.InstancedMesh(gg, mat, arr.length); m.userData.n = arr.length;
        arr.forEach((p, i) => { const k = 0.7 + (OK ? p[3] : (p[3] * 17) % 1) * 0.8; e.set(0, p[3] * 40, 0); q.setFromEuler(e); sc.set(k, k * (0.8 + ((p[3] * 13) % 1) * 0.5), k); mx.compose(P.set(p[0], p[1], p[2]), q, sc); m.setMatrixAt(i, mx); col.setRGB(0.85 + ((p[3] * 7) % 1) * 0.3, 0.9 + ((p[3] * 3) % 1) * 0.15, 0.75 + ((p[3] * 5) % 1) * 0.2); if (SC.ok) { col.multiplyScalar(OK ? 1.45 : 1.3); if (!p[4]) col.multiply(GRN); } if (p[4]) col.multiply(DRY); m.setColorAt(i, col); });
        m.computeBoundingSphere(); m.receiveShadow = hi; m.userData.keepMat = true; m.userData.s = c0 + CH / 2; this.grassChunks.push(m); this.scene.add(m);
      }
    }
  }

  updateEnv(force) {
    if (!HQ) return;
    this._envPh = this.phase || 0;
    const pm = this._pmrem || (this._pmrem = new THREE.PMREMGenerator(this.renderer));
    const sc = this._envScene || (this._envScene = new THREE.Scene());
    if (!this._envSky) { this._envSky = new THREE.Mesh(this.sky.geometry, this.sky.material); sc.add(this._envSky); }
    const rt = pm.fromScene(sc, 0.02, 1, 5000);
    if (this._envRT) this._envRT.dispose(); this._envRT = rt;
    this.scene.environment = rt.texture; this.scene.environmentIntensity = 0.75 - (this.phase || 0) * 0.4;
  }

  buildVillages() {
    if (OK) { D.oasisAndDesert(this); D.city(this); return; }
    // Hus i trä med stående panel, vita knutar, sadeltak med takfot, fönster med spröjs, dörr, trappsteg och skorsten.
    // Lagren (MT.L) ger riktiga material i läget Hög: träpanel, takpannor, puts, betong och tegel.
    const LW = MT.L, WHITE = 0xf1eee6, GLASS = 0x1c2730;
    const box = (sx, sy, sz, col, x, y, z, lay, M = null, rx = 0, ry = 0, rz = 0) => {
      const m = M4(x, y, z, rx, ry, rz); return [new THREE.BoxGeometry(sx, sy, sz), col, M ? M.clone().multiply(m) : m, lay];
    };
    const house = (wall, w = 6, d = 8, h = 3, roof = 0x34363b, door = 0x2f4a3a, barn = false) => {
      const P = [], base = 0.35, ov = 0.45, pit = barn ? 0.62 : 0.68, tp = Math.tan(pit), yr = base + h + (w / 2) * tp, rt = 0.16;
      P.push(box(w + 0.16, 0.65, d + 0.16, 0x8d8b85, 0, 0.025, 0, LW.concrete)); // grund
      P.push(box(w, h, d, wall, 0, base + h / 2, 0, LW.wood)); // väggar
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.push(box(0.17, h + 0.02, 0.17, WHITE, sx * w / 2, base + h / 2, sz * d / 2, LW.wood)); // knutar
      P.push(box(w + 0.06, 0.2, d + 0.06, WHITE, 0, base + h - 0.1, 0, LW.wood)); // list under takfoten
      // gavelspetsar
      const tri = new THREE.Shape(); tri.moveTo(-w / 2, 0); tri.lineTo(w / 2, 0); tri.lineTo(0, (w / 2) * tp); tri.closePath();
      for (const sz of [-1, 1]) P.push([new THREE.ShapeGeometry(tri), wall, M4(0, base + h, sz * d / 2, 0, sz > 0 ? 0 : Math.PI, 0), LW.wood]);
      // takfall med utstick, nock och vindskivor
      const sl = (w / 2 + ov) / Math.cos(pit), cx = (w / 2 + ov) / 2, cy = yr - cx * tp;
      for (const sx of [-1, 1]) {
        P.push(box(sl, rt, d + 2 * ov, roof, sx * (cx + Math.sin(pit) * rt / 2), cy + Math.cos(pit) * rt / 2, 0, LW.roof, null, 0, 0, -sx * pit));
        for (const sz of [-1, 1]) P.push(box(sl, 0.24, 0.06, WHITE, sx * (cx - Math.sin(pit) * 0.04), cy - Math.cos(pit) * 0.04, sz * (d / 2 + ov - 0.03), LW.wood, null, 0, 0, -sx * pit));
        P.push(box(0.06, 0.2, d + 2 * ov, WHITE, sx * (w / 2 + ov - 0.01), yr - (w / 2 + ov) * tp - 0.02, 0, LW.wood)); // takfotsbräda
      }
      P.push(box(0.34, 0.14, d + 2 * ov + 0.04, roof, 0, yr + rt * 0.9, 0, LW.roof)); // nock
      // fönster: karm, glas, spröjs och fönsterbleck; x pekar utåt
      const win = (M, ww = 1.0, wh = 1.2) => {
        P.push(box(0.1, wh + 0.18, ww + 0.18, WHITE, 0.02, 0, 0, LW.wood, M));
        P.push(box(0.04, wh, ww, GLASS, 0.06, 0, 0, LW.glass, M));
        P.push(box(0.06, wh, 0.07, WHITE, 0.09, 0, 0, LW.wood, M)); P.push(box(0.06, 0.07, ww, WHITE, 0.09, wh * 0.12, 0, LW.wood, M));
        P.push(box(0.2, 0.05, ww + 0.26, WHITE, 0.1, -wh / 2 - 0.1, 0, LW.wood, M));
      };
      const at = (x, y, z, ry) => M4(x, y, z, 0, ry, 0), wy = base + (barn ? 2.6 : 1.45);
      const zs = barn ? [-d * 0.33, d * 0.33] : d > 9 ? [-d * 0.33, -d * 0.12, d * 0.33] : [-d * 0.28, d * 0.28];
      for (const z of zs) { win(at(w / 2, wy, z, 0)); win(at(-w / 2, wy, z, Math.PI)); }
      if (!barn && d > 9) win(at(-w / 2, wy, d * 0.12, Math.PI));
      for (const sz of [-1, 1]) { win(at(0, wy, sz * d / 2, -sz * Math.PI / 2)); if (!barn) win(at(0, base + h + 0.75, sz * d / 2, -sz * Math.PI / 2), 0.6, 0.6); }
      // dörr med foder och trappsteg
      const dw = barn ? 3.2 : 1.0, dh = barn ? 3.2 : 2.05, dz = barn ? 0 : (d > 9 ? d * 0.12 : 0);
      P.push(box(0.08, dh + 0.12, dw + 0.2, WHITE, w / 2 + 0.02, base + dh / 2, dz, LW.wood));
      P.push(box(0.08, dh, dw, door, w / 2 + 0.05, base + dh / 2, dz, LW.wood));
      if (barn) for (const s of [-1, 1]) P.push(box(0.05, 0.14, Math.hypot(dw, dh) * 0.95, WHITE, w / 2 + 0.1, base + dh / 2, dz, LW.wood, null, s * Math.atan2(dh, dw), 0, 0));
      else { P.push(box(0.9, 0.32, 1.5, 0x9a978f, w / 2 + 0.45, 0.19, dz, LW.concrete)); P.push(box(0.05, 0.05, 0.12, 0xc9a640, w / 2 + 0.1, base + 1.0, dz + 0.36, null)); }
      if (!barn) { // skorsten i tegel med plåtkrage
        const chx = -w * 0.22, chy = yr - Math.abs(chx) * tp;
        P.push(box(0.56, 1.5, 0.56, 0x8b3a2b, chx, chy + 0.45, d * 0.18, LW.brick));
        P.push(box(0.7, 0.1, 0.7, 0x55575c, chx, chy + 1.23, d * 0.18, LW.concrete));
      }
      return merge(P);
    };
    const houses = [house(0x8e2a1e), house(0xa7321f, 6, 8, 3, 0x2b2c30, 0xf1eee6), house(0xe6d49c, 6, 8, 3, 0x7f3526), house(0xd9dde2, 6.5, 9, 3, 0x2f3135, 0x2a3f5f), house(0x8e2a1e, 7, 10, 3.4, 0x34363b, 0x6b2a20)];
    const barn = house(0x8a2418, 10, 16, 5, 0x2a2b2e, 0x7a2016, true);
    const rnd = R.rng(404), mx = new THREE.Matrix4(), list = houses.map(() => []), barns = [];
    const place = (s, side, off, arr) => {
      const p = R.pos(s, side * off), nr = R.nearest(p.x, p.z, 4); if (nr.d < 11) return;
      const y = terrainHeight(p.x, p.z, nr); if (y < R.WATER + 1) return;
      const [tx, tz] = R.tangent(s); const yaw = Math.atan2(tx, tz) + (side > 0 ? -Math.PI / 2 : Math.PI / 2) + Math.PI;
      arr.push(new THREE.Matrix4().compose(new THREE.Vector3(p.x, y - 0.2, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1)));
    };
    for (let s = 0; s < R.L; s += 26) {
      const z = R.zoneAt(s).kind;
      for (const side of [-1, 1]) {
        if (z === 'village' && rnd() < 0.75) place(s, side, 17 + rnd() * 40, list[Math.floor(rnd() * houses.length)]);
        else if (z === 'village' && rnd() < 0.5) place(s, side, 70 + rnd() * 60, list[Math.floor(rnd() * houses.length)]);
        else if (z === 'farm' && rnd() < 0.05) place(s, side, 40 + rnd() * 90, barns);
        else if ((z === 'lake' || z === 'farm') && rnd() < 0.04) place(s, side, 25 + rnd() * 80, list[Math.floor(rnd() * 2)]);
      }
    }
    const inst = (geo, arr) => { if (!arr.length) return; const m = new THREE.InstancedMesh(geo, this.detMat || lambertVC, arr.length); m.userData.keepMat = true; arr.forEach((a, i) => m.setMatrixAt(i, a)); m.castShadow = this.quality === 'high'; m.receiveShadow = true; this.scene.add(m); };
    houses.forEach((g, i) => inst(g, list[i])); inst(barn, barns);
    // kyrka vid spurtmålet
    const seg = R.SEGMENTS[0], cs = seg.b + 25, cp = R.pos(cs, 28), [tx, tz] = R.tangent(cs);
    const church = new THREE.Mesh(merge([
      [new THREE.BoxGeometry(9.3, 0.8, 20.3), 0x8d8b85, M4(0, 0.1, 0), LW.concrete],
      [new THREE.BoxGeometry(9, 7, 20), 0xf3f0e8, M4(0, 3.5, 0), LW.stucco],
      [new THREE.CylinderGeometry(0.01, 7.2, 4, 4, 1), 0x3b3e44, M4(0, 9, 0, 0, Math.PI / 4, 0, 1, 1, 2.0), LW.roof],
      [new THREE.BoxGeometry(5, 15, 5), 0xf3f0e8, M4(0, 7.5, 11), LW.stucco],
      [new THREE.ConeGeometry(3.8, 9, 4), 0x3b3e44, M4(0, 19.5, 11, 0, Math.PI / 4, 0), LW.roof],
      [new THREE.CylinderGeometry(0.06, 0.06, 2.5, 4), 0xd4af37, M4(0, 25, 11)],
      [new THREE.CircleGeometry(1, 16), 0x222222, M4(0, 12, 13.55)],
      ...[-6, -2, 2, 6].flatMap(z => [-1, 1].flatMap(sx => [[new THREE.BoxGeometry(0.12, 2.6, 1.2), 0xf8f6f0, M4(sx * 4.53, 3.6, z), LW.wood], [new THREE.BoxGeometry(0.06, 2.3, 0.95), GLASS, M4(sx * 4.57, 3.6, z), LW.glass]])),
      [new THREE.BoxGeometry(0.1, 2.6, 1.6), 0x5a3b26, M4(0, 1.3, 13.53, 0, Math.PI / 2, 0), LW.wood],
    ]), this.detMat || lambertVC); church.userData.keepMat = true;
    church.position.set(cp.x, terrainHeight(cp.x, cp.z) - 0.3, cp.z); church.rotation.y = Math.atan2(tx, tz) + Math.PI / 2; church.castShadow = true; this.scene.add(church);
    // staket i odlingslandskapet
    const post = [], rail = [];
    for (let s = 0; s < R.L; s += 3.2) {
      if (R.zoneAt(s).kind !== 'farm') continue;
      for (const side of [-1, 1]) {
        const a = R.pos(s, side * 9.5), b = R.pos(s + 3.2, side * 9.5);
        post.push(new THREE.Matrix4().makeTranslation(a.x, a.y + 0.5, a.z));
        const mid = a.clone().add(b).multiplyScalar(0.5), yaw = Math.atan2(b.x - a.x, b.z - a.z);
        rail.push(new THREE.Matrix4().compose(new THREE.Vector3(mid.x, mid.y + 0.75, mid.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, a.distanceTo(b))));
      }
    }
    const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 1.1, 0.12), new THREE.MeshLambertMaterial({ color: 0x8c6b4a }), post.length); post.forEach((m, i) => pm.setMatrixAt(i, m));
    const rm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.1, 1), new THREE.MeshLambertMaterial({ color: 0x9c7b5a }), rail.length); rail.forEach((m, i) => rm.setMatrixAt(i, m));
    this.scene.add(pm, rm);
  }

  buildAnimals() {
    if (OK) return D.animals(this);
    const brown = 0x4a3222, dark = 0x2e1f16, ant = 0xcbb894;
    const moose = () => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(merge([
        [new THREE.BoxGeometry(1.1, 1.2, 2.6), brown, M4(0, 1.95, 0)],
        [new THREE.BoxGeometry(1.15, 0.6, 0.9), brown, M4(0, 2.5, 0.7)],
        ...[[-0.38, 0.95], [0.38, 0.95], [-0.38, -0.95], [0.38, -0.95]].map(([x, z]) => [new THREE.BoxGeometry(0.2, 1.5, 0.2), dark, M4(x, 0.75, z)]),
      ]), lambertVC));
      const head = new THREE.Group(); head.position.set(0, 2.4, 1.3);
      head.add(new THREE.Mesh(merge([
        [new THREE.BoxGeometry(0.45, 0.45, 0.9), brown, M4(0, 0.1, 0.2, -0.6)],
        [new THREE.BoxGeometry(0.42, 0.55, 0.85), brown, M4(0, 0.25, 0.75, 0.3)],
        [new THREE.BoxGeometry(0.16, 0.5, 0.16), dark, M4(0, -0.25, 0.75)],
        [new THREE.BoxGeometry(1.0, 0.08, 0.5), ant, M4(-0.6, 0.65, 0.5, 0, 0, 0.35)],
        [new THREE.BoxGeometry(1.0, 0.08, 0.5), ant, M4(0.6, 0.65, 0.5, 0, 0, -0.35)],
      ]), lambertVC));
      g.add(head); g.userData.head = head;
      g.traverse(o => (o.castShadow = true));
      return g;
    };
    const cow = () => new THREE.Mesh(merge([
      [new THREE.BoxGeometry(0.9, 0.9, 1.9), 0xf5f5f5, M4(0, 1.05, 0)],
      [new THREE.BoxGeometry(0.92, 0.5, 0.6), 0x222222, M4(0, 1.2, 0.3)],
      [new THREE.BoxGeometry(0.5, 0.5, 0.6), 0x222222, M4(0, 1.25, 1.1)],
      ...[[-0.3, 0.7], [0.3, 0.7], [-0.3, -0.7], [0.3, -0.7]].map(([x, z]) => [new THREE.BoxGeometry(0.16, 0.7, 0.16), 0x333333, M4(x, 0.35, z)]),
    ]), lambertVC);
    const spots = R.MOOSE;
    spots.forEach((sp, i) => {
      const s = sp.f * R.L, p = R.pos(s, sp.off), m = moose();
      m.position.set(p.x, terrainHeight(p.x, p.z) - 0.1, p.z);
      const q = R.pos(s, 0); m.lookAt(q.x, m.position.y, q.z); m.rotateY(0.9 * (i % 2 ? 1 : -1));
      this.scene.add(m); const ph = i * 2;
      this.anim.push(t => { m.userData.head.rotation.x = Math.sin(t * 0.7 + ph) * 0.25 + 0.15; m.userData.head.rotation.y = Math.sin(t * 0.4 + ph) * 0.4; });
      this.events.push({ s, kind: 'moose', name: 'Älg vid vägkanten!' });
    });
    const rnd = R.rng(505);
    for (let i = 0; i < 18; i++) {
      const s = (R.COWS[0] + rnd() * (R.COWS[1] - R.COWS[0])) * R.L, side = rnd() < 0.5 ? -1 : 1, p = R.pos(s, side * (22 + rnd() * 70));
      const y = terrainHeight(p.x, p.z); if (y < R.WATER + 1) continue;
      const c = cow(); c.position.set(p.x, y, p.z); c.rotation.y = rnd() * 6.28; c.castShadow = true; this.scene.add(c);
    }
    this.events.push({ s: (R.COWS[0] + 0.05) * R.L, kind: 'cows', name: 'Korna tittar när du susar förbi' });
  }

  // Start och mål: en portal med neonlister som lyser upp i skymningen, rutig startlinje och flaggor.
  startGantry(title, sub) {
    const s = 0.5, g = new THREE.Group(), p = R.pos(s, 0), [tx, tz] = R.tangent(s);
    g.position.copy(p); g.rotation.y = Math.atan2(tx, tz);
    const [c1, c2] = OK ? [0xff3fa4, 0x35e0ff] : [0x3dffa0, 0xa06bff];
    const dark = 0x1c2430, W = 13.6, Hh = 7.4;
    const body = merge([
      ...[-1, 1].flatMap(sd => [
        [new THREE.BoxGeometry(1.0, Hh + 1.2, 1.0), dark, M4(sd * W / 2, (Hh + 1.2) / 2, 0)],
        [new THREE.BoxGeometry(1.5, 0.5, 1.5), 0x3a4452, M4(sd * W / 2, 0.25, 0)],
        [new THREE.BoxGeometry(1.2, 0.25, 1.2), 0x3a4452, M4(sd * W / 2, Hh + 1.32, 0)],
      ]),
      [new THREE.BoxGeometry(W + 1.0, 0.35, 1.1), dark, M4(0, Hh + 1.05, 0)],
      [new THREE.BoxGeometry(W + 1.0, 0.35, 1.1), dark, M4(0, Hh - 1.25, 0)],
    ]);
    const bm = new THREE.Mesh(body, lambertVC); bm.castShadow = true; g.add(bm);
    const tex = textTexture([title, sub], { w: 1024, h: 150, bg: '#101826', font: 'bold 56px system-ui' });
    for (const side of [0, 1]) { // läsbar från båda hållen
      const ban = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.2, 1.95), new THREE.MeshBasicMaterial({ map: tex }));
      ban.position.set(0, Hh - 0.1, side ? -0.01 : 0.01); ban.rotation.y = side ? 0 : Math.PI; g.add(ban);
    }
    // neonlister längs stolparna och över skylten
    const nA = new THREE.MeshBasicMaterial({ color: c1 }), nB = new THREE.MeshBasicMaterial({ color: c2 });
    const tube = (w, h, d, x, y, z, m) => { const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); t.position.set(x, y, z); t.userData.keepMat = true; t.userData.glow = true; g.add(t); };
    for (const z of [-0.58, 0.58]) {
      tube(W + 1.0, 0.09, 0.06, 0, Hh + 1.24, z, nA); tube(W + 1.0, 0.09, 0.06, 0, Hh - 1.44, z, nB);
      for (const sd of [-1, 1]) tube(0.07, Hh + 0.6, 0.07, sd * (W / 2 - 0.52), (Hh + 0.6) / 2 + 0.3, z, sd < 0 ? nA : nB);
    }
    this.night.push(ph => { const k = 0.75 + ph * 2.4; nA.color.set(c1).multiplyScalar(k); nB.color.set(c2).multiplyScalar(k); });
    // rutig start- och mållinje
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 32; const x = cv.getContext('2d');
    for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f4'; x.fillRect(i * 8, j * 8, 8, 8); }
    const ct = new THREE.CanvasTexture(cv); ct.colorSpace = THREE.SRGBColorSpace; ct.anisotropy = 4;
    const line = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 1.3), new THREE.MeshLambertMaterial({ map: ct, polygonOffset: true, polygonOffsetFactor: -4 }));
    line.rotation.x = -Math.PI / 2; line.position.set(0, 0.04, 0); line.receiveShadow = true; line.userData.keepMat = true; g.add(line);
    this.scene.add(g);
    // fjäderflaggor på båda sidor före och efter portalen
    const fl = [];
    for (const u of [-34, -22, 22, 34]) for (const sd of [-1, 1]) {
      const su = ((s + u) % R.L + R.L) % R.L, q = R.pos(su, sd * 8.2), y = OK && R.zoneAt(su).kind === 'city' ? R.elev(su) : terrainHeight(q.x, q.z);
      const [ax, az] = R.tangent(su), M = new THREE.Matrix4().makeRotationY(Math.atan2(ax, az) + (sd > 0 ? Math.PI : 0) + sd * 0.45); M.setPosition(q.x, y, q.z); fl.push([M, (u > 0) === (sd > 0) ? c1 : c2]); // seglet ut från vägen, vridet mot dig
    }
    const fg = new THREE.BufferGeometry(), P = [], C = [], col = new THREE.Color();
    for (const [M, c] of fl) {
      col.set(c); const v = new THREE.Vector3(), push = (a, b, z) => { v.set(a, b, z).applyMatrix4(M); P.push(v.x, v.y, v.z); C.push(col.r, col.g, col.b); };
      for (let k = 0; k < 6; k++) { // seglet: buktigt, smalnar av uppåt
        const t0 = k / 6, t1 = (k + 1) / 6, y0 = 1.2 + t0 * 3.6, y1 = 1.2 + t1 * 3.6, w0 = 0.95 * Math.sin(0.35 + t0 * 2.4), w1 = 0.95 * Math.sin(0.35 + t1 * 2.4), z0 = Math.sin(t0 * 3) * 0.12, z1 = Math.sin(t1 * 3) * 0.12;
        push(0, y0, 0); push(w0, y0, z0); push(w1, y1, z1); push(0, y0, 0); push(w1, y1, z1); push(0, y1, 0);
      }
    }
    fg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); fg.computeVertexNormals();
    const fm = new THREE.Mesh(fg, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); fm.userData.keepMat = true; this.scene.add(fm);
    const poles = merge(fl.map(([M]) => [new THREE.CylinderGeometry(0.035, 0.05, 4.9, 5), 0xd8dde4, M.clone().multiply(M4(0, 2.45, 0))]));
    this.scene.add(new THREE.Mesh(poles, lambertVC));
  }

  // Varningsskyltar med pilar i skarpa kurvor, på kurvans yttersida och vända mot dig.
  buildChevrons() {
    const n = Math.floor(R.L / 10), head = new Float32Array(n);
    for (let i = 0; i < n; i++) { const [tx, tz] = R.tangent(i * 10); head[i] = Math.atan2(tx, tz); }
    const turn = i => { let d = head[(i + 4) % n] - head[(i - 4 + n) % n]; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d / 80; }; // rad per meter
    const signs = [[], []]; let lastS = -1e9;
    for (let i = 0; i < n; i++) {
      const k = turn(i), s = i * 10; if (Math.abs(k) < 1 / 230 || s - lastS < 22) continue; // radie under 230 m
      if (OK && (Math.abs(s - CAN.s) < CAN.half + 20 || ['city', 'beach'].includes(R.zoneAt(s).kind))) continue;
      const sd = k > 0 ? 1 : -1; // yttersidan (vänsterkurva när riktningen vrids mot +x)
      const q = R.pos(s, sd * 7.4), y = terrainHeight(q.x, q.z); if (y < R.WATER + 0.3 || Math.abs(y - R.elev(s)) > 3) continue;
      const M = new THREE.Matrix4().makeRotationY(head[i] + Math.PI); M.setPosition(q.x, y, q.z); signs[k > 0 ? 0 : 1].push(M); lastS = s;
    }
    if (!signs[0].length && !signs[1].length) return;
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 160; const x = cv.getContext('2d');
    x.fillStyle = '#ffd21a'; x.fillRect(0, 0, 128, 160); x.fillStyle = '#111'; x.lineWidth = 0;
    for (const dy of [-34, 34]) { x.beginPath(); x.moveTo(30, 80 + dy - 34); x.lineTo(70, 80 + dy); x.lineTo(30, 80 + dy + 34); x.lineTo(52, 80 + dy + 34); x.lineTo(92, 80 + dy); x.lineTo(52, 80 + dy - 34); x.closePath(); x.fill(); }
    x.strokeStyle = '#111'; x.lineWidth = 8; x.strokeRect(4, 4, 120, 152);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const post = new THREE.CylinderGeometry(0.05, 0.05, 1.3, 5); post.translate(0, 0.65, 0);
    for (const [j, list] of signs.entries()) {
      if (!list.length) continue;
      const pg = new THREE.PlaneGeometry(0.72, 0.9); pg.translate(0, 1.7, 0.03); if (j === 0) { const uv = pg.attributes.uv; for (let a = 0; a < uv.count; a++) uv.setX(a, 1 - uv.getX(a)); }
      const pm = new THREE.InstancedMesh(pg, new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }), list.length);
      const sm = new THREE.InstancedMesh(post, new THREE.MeshLambertMaterial({ color: 0x9aa1a8 }), list.length);
      list.forEach((M, i) => { pm.setMatrixAt(i, M); sm.setMatrixAt(i, M); });
      pm.userData.keepMat = true; this.scene.add(pm, sm);
    }
  }

  buildSegments() {
    const arch = (s, title, color, sub) => {
      const g = new THREE.Group(); const p = R.pos(s, 0); const [tx, tz] = R.tangent(s);
      g.position.copy(p); g.rotation.y = Math.atan2(tx, tz);
      const pm = new THREE.MeshLambertMaterial({ color });
      for (const x of [-5.6, 5.6]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6, 0.5), pm); post.position.set(x, 3, 0); post.castShadow = true; g.add(post); }
      const tex = textTexture([title, sub], { w: 1024, h: 140, bg: color, font: 'bold 54px system-ui' });
      const ban = new THREE.Mesh(new THREE.BoxGeometry(11.7, 1.5, 0.3), [pm, pm, pm, pm, new THREE.MeshBasicMaterial({ map: tex }), new THREE.MeshBasicMaterial({ map: tex })]);
      ban.position.set(0, 6, 0); ban.castShadow = true; g.add(ban);
      this.scene.add(g);
    };
    for (const sg of R.SEGMENTS) {
      arch(sg.a, `${sg.name.toUpperCase()}`, sg.color, 'START');
      arch(sg.b, `${sg.name.toUpperCase()}`, sg.color, 'MÅL');
    }
    this.startGantry(R.ROUTE.name.toUpperCase(), `START / MÅL · ${(R.L / 1000).toFixed(1).replace('.', ',')} KM`);
    // publik på Vargbergets sista 700 m och vid spurten
    const people = [];
    const rnd = R.rng(606);
    const addCrowd = (a, b, step) => { for (let s = a; s < b; s += step) for (const side of [-1, 1]) if (rnd() < 0.8) people.push({ s: s + rnd() * step, lane: side * (5.2 + rnd() * 2.6), ph: rnd() * 6.28, col: new THREE.Color().setHSL(rnd(), 0.75, 0.5) }); };
    const climb = R.SEGMENTS[2], spr = R.SEGMENTS[0];
    addCrowd(climb.b - 700, climb.b + 30, 3.2); addCrowd(spr.b - 120, spr.b + 20, 3);
    // Publiken: riktiga människor (kroppsdelarna från body.js i lägre detaljnivå) i två hejarställningar
    // som växlar, så att armarna rör sig. Långt bort används en enkel figur.
    const looks = spectatorLooks(), N = looks.length, cap = 90;
    const near = looks.map(lk => [0, 1].map(pose => { const m = new THREE.InstancedMesh(spectatorGeo(lk, pose), bodyMat(), cap); m.count = 0; m.castShadow = true; m.frustumCulled = false; m.userData.dynamic = m.userData.keepMat = true; this.scene.add(m); return m; }));
    const far = looks.map(lk => { const m = new THREE.InstancedMesh(spectatorFarGeo(lk), bodyMat(), people.length); m.count = 0; m.frustumCulled = false; m.userData.dynamic = m.userData.keepMat = true; this.scene.add(m); return m; });
    const flags = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.6, 0.4), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), people.length);
    people.forEach((p, i) => {
      flags.setColorAt(i, new THREE.Color().setHSL((p.ph / 6.28 + 0.5) % 1, 0.9, 0.55)); p.base = R.pos(p.s, p.lane);
      const zk = R.zoneAt(p.s).kind; p.base.y = OK && (zk === 'city' || zk === 'beach') ? R.elev(p.s) + 0.16 : terrainHeight(p.base.x, p.base.z) + 0.02;
      const [tx, tz] = R.tangent(p.s), side = Math.sign(p.lane); p.yaw = Math.atan2(side * tz, -side * tx) + (rnd() - 0.5) * 0.7; // vända mot vägen
      p.v = i % N; p.flag = rnd() < 0.3; p.sc = 0.94 + rnd() * 0.12;
    });
    flags.userData.dynamic = true; flags.frustumCulled = false; flags.count = 0; this.scene.add(flags);
    const mx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pv = V(), sv = V(), hv = V();
    this.crowd = { update: (t, playerS) => {
      for (const a of near) { a[0].count = a[1].count = 0; } for (const m of far) m.count = 0; flags.count = 0;
      for (const p of people) {
        const ds = Math.abs(((p.s - playerS + R.L * 1.5) % R.L) - R.L / 2), close = ds < 70;
        const j = close ? Math.max(0, Math.sin(t * 9 + p.ph)) * 0.22 : Math.max(0, Math.sin(t * 1.5 + p.ph)) * 0.03;
        pv.set(p.base.x, p.base.y + j, p.base.z); e.set(0, p.yaw, 0); q.setFromEuler(e); sv.setScalar(p.sc); mx.compose(pv, q, sv);
        if (close) { const set = near[p.v], m = set[Math.sin(t * 7 + p.ph) > 0 ? 0 : 1]; if (m.count < cap) m.setMatrixAt(m.count++, mx); else far[p.v].setMatrixAt(far[p.v].count++, mx); }
        else far[p.v].setMatrixAt(far[p.v].count++, mx);
        if (p.flag && ds < 400) { // flagga i höger hand
          hv.set(0.3 * p.sc, 1.95 * p.sc, 0.05).applyQuaternion(q).add(pv);
          e.set(0, p.yaw + (close ? Math.sin(t * 6 + p.ph) * 0.9 : 0.4), 0); q.setFromEuler(e); mx.compose(hv, q, sv.setScalar(1)); flags.setMatrixAt(flags.count++, mx);
        }
      }
      for (const a of near) for (const m of a) m.instanceMatrix.needsUpdate = true;
      for (const m of far) m.instanceMatrix.needsUpdate = true;
      flags.instanceMatrix.needsUpdate = true;
    } };
    this.events.push({ s: climb.b - 650, kind: 'crowd', name: R.GEOM_ID === 'fjall' ? 'Publiken på Vargberget hejar på dig!' : `Publiken i ${climb.name} hejar på dig!` });
    if (OK) return D.climbTop(this, climb);
    if (R.GEOM_IS_KUST) return this.buildLighthouse(climb);
    // fjällstuga vid toppen
    const top = R.pos(climb.b + 40, -26);
    const hut = new THREE.Mesh(merge([[new THREE.BoxGeometry(5, 3, 6), 0x6b4a2e, M4(0, 1.5, 0)], [new THREE.CylinderGeometry(0.01, 4.4, 2.2, 4, 1), 0x2a2a2a, M4(0, 4.1, 0, 0, Math.PI / 4, 0, 1, 1, 1.2)]]), lambertVC);
    hut.position.set(top.x, terrainHeight(top.x, top.z) - 0.2, top.z); hut.castShadow = true; this.scene.add(hut);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), new THREE.MeshLambertMaterial({ map: textTexture('⛰', { w: 128, h: 80, bg: '#ff5a4f', font: '60px sans-serif' }), side: THREE.DoubleSide }));
    flag.position.set(top.x + 4, hut.position.y + 5, top.z); this.scene.add(flag);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 6), new THREE.MeshLambertMaterial({ color: 0xdddddd })); pole.position.set(top.x + 3.2, hut.position.y + 3, top.z); this.scene.add(pole);
    this.anim.push(t => { flag.rotation.y = Math.sin(t * 2) * 0.3; });
  }

  findShore(f) { // första vattnet från vägen, åt någotdera hållet
    for (const df of [0, 0.01, -0.01, 0.02, -0.02, 0.04]) for (const side of [-1, 1]) {
      const s = ((f + df + 1) % 1) * R.L;
      for (let off = 15; off < 700; off += 10) { const p = R.pos(s, side * off); if (terrainHeight(p.x, p.z) < R.WATER - 0.5) return { s, side, off }; }
    }
    return null;
  }

  buildLighthouse(climb) {
    const p = R.pos(climb.b + 30, -24), y = terrainHeight(p.x, p.z) - 0.2;
    const parts = []; for (let i = 0; i < 6; i++) parts.push([new THREE.CylinderGeometry(1.6 - i * 0.12, 1.7 - i * 0.12, 2.6, 14), i % 2 ? 0xc0392b : 0xf5f5f5, M4(0, 1.3 + i * 2.6, 0)]);
    parts.push([new THREE.CylinderGeometry(1.25, 1.25, 1.6, 10), 0x2b2b2b, M4(0, 17.2, 0)], [new THREE.ConeGeometry(1.5, 1.6, 10), 0xc0392b, M4(0, 18.8, 0)]);
    const tower = new THREE.Mesh(merge(parts), lambertVC); tower.position.set(p.x, y, p.z); tower.castShadow = true; this.scene.add(tower);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff2b0 })); lamp.position.set(p.x, y + 17.2, p.z); this.scene.add(lamp);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(6, 140, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    beam.geometry.translate(0, -70, 0); beam.geometry.rotateZ(Math.PI / 2); beam.position.copy(lamp.position); this.scene.add(beam);
    this.anim.push(t => { beam.rotation.y = t * 0.8; beam.material.opacity = 0.05 + 0.25 * (this.phase || 0); });
    this.events.push({ s: climb.b - 200, kind: 'lighthouse', name: 'Fyren på Fyrbacken!' });
  }

  buildBoats() {
    if (OK) return D.yachts(this);
    if (!R.GEOM_IS_KUST) return;
    const hull = merge([[new THREE.BoxGeometry(1.6, 0.7, 6), 0xffffff, M4(0, 0.2, 0)], [new THREE.CylinderGeometry(0.06, 0.06, 8, 5), 0x999999, M4(0, 4.4, 0.4)]]);
    const sailG = new THREE.BufferGeometry(); sailG.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0.9, 0.5, 0, 8.2, 0.5, 0, 0.9, -2.6]), 3)); sailG.computeVertexNormals();
    const rnd = R.rng(909);
    for (let i = 0; i < 9; i++) {
      const sh = this.findShore(0.08 + i * 0.033); if (!sh) continue;
      const p = R.pos(sh.s, sh.side * (sh.off + 120 + rnd() * 900));
      const g = new THREE.Group(); g.add(new THREE.Mesh(hull, lambertVC));
      g.add(new THREE.Mesh(sailG, new THREE.MeshLambertMaterial({ color: [0xffffff, 0xffe066, 0xff6b6b][i % 3], side: THREE.DoubleSide })));
      g.position.set(p.x, R.WATER, p.z); g.rotation.y = rnd() * 6.28; this.scene.add(g);
      const sp = 1 + rnd() * 2, ph = rnd() * 6;
      this.anim.push((t, dt) => { g.translateZ(sp * (dt || 0)); g.rotation.z = Math.sin(t + ph) * 0.06; g.position.y = R.WATER + Math.sin(t * 1.2 + ph) * 0.1; });
    }
    this.events.push({ s: 0.12 * R.L, kind: 'sea', name: 'Havet på vänster sida – segelbåtar ute!' });
  }

  buildFarMountains() {
    if (OK) return D.mesas(this);
    // Fjällkedja runt horisonten: åsar med raviner, barrskog längst ner, sten och snö. Ljuset är inbakat, diset läggs i dimmans färg.
    const B = R.BOUNDS, cx = (B.x0 + B.x1) / 2 * 0.1, cz = (B.z0 + B.z1) / 2 * 0.1, SEC = 8, NA = HQ ? 96 : 40, NR = HQ ? 40 : 12, sun = new THREE.Vector3(0.6, 0.45, -0.8).normalize();
    const rid = (x, y) => { let v = 0, a = 0.5, f = 1, p = 1; for (let i = 0; i < 5; i++) { const n = 1 - Math.abs(vnoise(x * f + 31, y * f - 17)); v += a * n * n * p; p = 0.35 + n * 0.75; f *= 2.07; a *= 0.5; } return v; };
    const H = (a, r) => { const x = Math.cos(a) * r, z = Math.sin(a) * r, k = smooth(2650, 3500, r) * (1 - smooth(3750, 4250, r) * 0.7), big = 0.55 + 0.45 * vnoise(Math.cos(a) * 2.2 + 9, Math.sin(a) * 2.2 - 4); return -70 + k * (120 + 980 * big * Math.pow(rid(x * 0.00085, z * 0.00085), 1.5)); };
    const cF = new THREE.Color(0x33432f), cR = new THREE.Color(0x5a6069), cS = new THREE.Color(0xf4f7fc), c = new THREE.Color(), nn = new THREE.Vector3(), grp = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
    mat.onBeforeCompile = sh => {
      sh.vertexShader = 'attribute float haze; varying float vHz;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vHz = haze;');
      sh.fragmentShader = 'varying float vHz;\n' + sh.fragmentShader.replace('#include <fog_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, vHz);');
    };
    for (let s = 0; s < SEC; s++) {
      const P = [], C = [], Z = [], I = [], a0 = s / SEC * 6.28319, da = 6.28319 / SEC / NA;
      for (let i = 0; i <= NA; i++) for (let j = 0; j <= NR; j++) {
        const a = a0 + i * da, r = 2650 + j / NR * 1500, h = H(a, r), e = 22, ca = Math.cos(a), sa = Math.sin(a);
        const dr = (H(a, r + e) - H(a, r - e)) / (2 * e), dt = (H(a + e / r, r) - H(a - e / r, r)) / (2 * e); nn.set(-dr * ca + dt * sa, 1, -dr * sa - dt * ca).normalize();
        const n1 = vnoise(ca * r * 0.012, sa * r * 0.012), n2 = vnoise(ca * r * 0.03 + 7, sa * r * 0.03);
        c.copy(cF).lerp(cR, smooth(130, 300, h + n1 * 90)); c.lerp(cS, smooth(330, 520, h + n1 * 130 + n2 * 60) * smooth(0.42, 0.7, nn.y + n2 * 0.12));
        c.multiplyScalar((0.42 + 0.72 * Math.max(0, nn.dot(sun))) * (0.92 + n2 * 0.2 + n1 * 0.1));
        P.push(cx + ca * r, h, cz + sa * r); C.push(c.r, c.g, c.b); Z.push(0.88 - 0.58 * smooth(-20, 430, h)); if (i < NA && j < NR) { const k = i * (NR + 1) + j; I.push(k, k + 1, k + NR + 1, k + 1, k + NR + 2, k + NR + 1); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('haze', new THREE.Float32BufferAttribute(Z, 1)); g.setIndex(I);
      const q = new THREE.Mesh(g, mat); q.userData.keepMat = true; grp.add(q);
    }
    mat.side = THREE.DoubleSide; const m = grp; m.material = mat; m.userData.keepMat = true;
    this.mountains = m; this.scene.add(m);
  }

  buildSnow() {
    const n = 1800, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) p.set([(Math.random() - 0.5) * 80, Math.random() * 40, (Math.random() - 0.5) * 80], i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.snow = new THREE.Points(g, new THREE.PointsMaterial({ color: OK ? 0xe6c993 : 0xffffff, size: OK ? 0.05 : 0.07, transparent: true, opacity: 0 }));
    this.snow.frustumCulled = false; this.scene.add(this.snow);
  }

  // Våt väg på natten: allt som lyser (neon, skyltar, fönster, lampor) ritas en gång till, spegelvänt under vägen, i låg
  // upplösning. Vägen läser bilden och drar ut den på höjden, så som ljus speglas i blöt asfalt.
  buildReflection() {
    const m = this.roadM; if (!HQ || !OK || !R.ROUTE.night || !m || !m.userData.U) return;
    const sc = new THREE.Scene(); this.scene.updateMatrixWorld(true);
    this.scene.traverse(o => {
      const g = o.userData.glow; if (!g || !o.isMesh) return; const mt = g === true ? o.material : g;
      const t = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, mt, o.count) : new THREE.Mesh(o.geometry, mt);
      if (o.isInstancedMesh) { t.instanceMatrix = o.instanceMatrix; t.instanceColor = o.instanceColor; t.boundingSphere = o.boundingSphere; }
      t.matrixAutoUpdate = t.matrixWorldAutoUpdate = false; t.matrixWorld = o.matrixWorld; sc.add(t);
    });
    const rt = new THREE.WebGLRenderTarget(448, 252, { type: THREE.HalfFloatType });
    this.refl = { sc, rt, cam: new THREE.PerspectiveCamera(), m: new THREE.Matrix4(), d: V() }; m.userData.U.uRfT.value = rt.texture; m.userData.U.uRfM.value = this.refl.m;
  }
  drawReflection(cam, h) {
    const { sc, rt, cam: c, m, d } = this.refl, r = this.renderer;
    c.position.set(cam.position.x, 2 * h - cam.position.y, cam.position.z); cam.getWorldDirection(d); d.y *= -1;
    c.up.set(0, 1, 0).applyQuaternion(cam.quaternion); c.up.y *= -1; c.lookAt(d.add(c.position)); c.updateMatrixWorld(); c.projectionMatrix.copy(cam.projectionMatrix); c.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    m.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    r.setRenderTarget(rt); r.clear(); r.render(sc, c); r.setRenderTarget(null);
  }

  // ---------- per bildruta ----------
  setPhase(ph) { // 0 = guldtimme, 1 = natt med norrsken
    this.phase = ph;
    this.sky.material.uniforms.uPhase.value = ph;
    const fogDay = new THREE.Color(FOG_DAY), fogNight = new THREE.Color(OK ? 0x111a2c : 0x0b1830);
    this.fog.color.copy(fogDay).lerp(fogNight, ph);
    this.sun.intensity = (OK ? 2.9 : 2.4) * (1 - ph) + 0.35 * ph; this.sun.color.set(SUN_COL).lerp(new THREE.Color(0x8fb4ff), ph);
    this.hemi.intensity = 1.1 * (1 - ph) + (OK ? 0.55 : 0.35) * ph; this.hemi.color.set(HEMI_SKY).lerp(new THREE.Color(OK ? 0x7d9cff : 0x5cffb0), ph * 0.5);
    this.mountains && this.mountains.material.color.setScalar(1 - ph * 0.75);
    this.waterMat && this.waterMat.specular && this.waterMat.specular.set(0xffd2a0).lerp(new THREE.Color(0x60ffb0), ph);
    for (const f of this.night) f(ph);
    if (this.bloom) { this.bloom.strength = 0.3 + ph * 0.55; this.bloom.threshold = 1.05 - ph * 0.15; }
    if (this._envPh == null || Math.abs(ph - this._envPh) > 0.08) this.updateEnv();
    this.renderer.toneMappingExposure = 1.05 + ph * 0.25;
  }

  // Kvalitetssteg i läget Hög. 3 = allt på, 2 = lite lättare, 1 = inbyggd grafik (t.ex. AMD Radeon Graphics), 0 = minsta.
  // Appen byter steg själv efter hur många bilder per sekund datorn orkar.
  setTier(t) {
    if (!this.composer) return false;
    t = Math.max(0, Math.min(3, t)); if (t === this.tier) return false; this.tier = t;
    const dpr = devicePixelRatio || 1;
    this.renderer.setPixelRatio(Math.min(dpr, [dpr >= 2 ? 1 : 0.8, 1, 1.5, 2][t]));
    const sm = t >= 2 ? 2048 : 1024, sh = this.sun.shadow;
    if (sh.mapSize.x !== sm) { sh.mapSize.set(sm, sm); if (sh.map) { sh.map.dispose(); sh.map = null; } }
    const ms = [0, 0, 2, 4][t];
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) if (rt.samples !== ms) { rt.samples = ms; rt.dispose(); }
    this.fxaa.enabled = ms === 0; // billig kantutjämning när den dyra är avstängd
    this.lodK = [0.45, 0.8, 1.2, 1.7][t]; // hur långt bort full detalj ritas
    this.sharpen.uniforms.uAmt.value = [0.24, 0.2, 0.15, 0.12][t]; // mer skärpa när bilden ritas i lägre upplösning eller med FXAA
    this.bloomScale = [0.35, 0.5, 0.75, 1][t];
    if (this._w) this.resize(this._w, this._h);
    return true;
  }

  resize(w, h) { this.renderer.setSize(w, h, false); this._w = w; this._h = h; if (this.composer) { const pr = this.renderer.getPixelRatio(); this.composer.setPixelRatio(pr); this.composer.setSize(w, h); this._pr = pr; this.fxaa.material.uniforms.resolution.value.set(1 / Math.max(1, Math.round(w * pr)), 1 / Math.max(1, Math.round(h * pr))); this.sharpen.uniforms.uPx.value.copy(this.fxaa.material.uniforms.resolution.value); } this.camera.aspect = w / h; this.camera.fov = w / h < 1 ? 72 : 58; this.camera.updateProjectionMatrix(); }

  // Delar upp stora instansgrupper (skog, buskar, palmer, hus) i rutor så att bara det som syns
  // framför kameran ritas, både i bilden och i skuggorna. Rutor bortom dimman släcks helt.
  chunkInstances(cell = 320) {
    const list = [], mx = new THREE.Matrix4(), p = new THREE.Vector3(), c = new THREE.Color();
    this.scene.traverse(o => { if (o.isInstancedMesh && !o.userData.dynamic && o.count > 16 && !(this.grassChunks || []).includes(o)) list.push(o); });
    this.chunks = []; if (!this.lodK) this.lodK = 1;
    for (const m of list) {
      const lod = m.geometry.userData.lod, cz = m.geometry.userData.cell || (lod ? cell / 2 : cell); // saker med två detaljnivåer delas i mindre rutor
      m.computeBoundingSphere(); if (!lod && (!m.boundingSphere || m.boundingSphere.radius < cell * 0.8)) { this.chunks.push(m); continue; }
      const groups = new Map();
      for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, mx); p.setFromMatrixPosition(mx); const k = Math.floor(p.x / cz) + ',' + Math.floor(p.z / cz); let g = groups.get(k); if (!g) groups.set(k, g = []); g.push(i); }
      if (!lod && groups.size < 2) { this.chunks.push(m); continue; }
      const parent = m.parent || this.scene;
      for (const idx of groups.values()) {
        const n = new THREE.InstancedMesh(m.geometry, m.material, idx.length);
        idx.forEach((i, j) => { m.getMatrixAt(i, mx); n.setMatrixAt(j, mx); if (m.instanceColor) { m.getColorAt(i, c); n.setColorAt(j, c); } });
        n.position.copy(m.position); n.quaternion.copy(m.quaternion); n.scale.copy(m.scale);
        n.castShadow = m.castShadow; n.receiveShadow = m.receiveShadow; n.renderOrder = m.renderOrder; n.layers.mask = m.layers.mask;
        n.customDepthMaterial = m.customDepthMaterial; n.customDistanceMaterial = m.customDistanceMaterial; n.userData = { ...m.userData };
        n.computeBoundingSphere(); parent.add(n); this.chunks.push(n);
        if (lod) { // förenklad modell längre bort, utan skugga
          const f = new THREE.InstancedMesh(lod, m.material, idx.length); f.instanceMatrix = n.instanceMatrix; f.instanceColor = n.instanceColor; f.receiveShadow = false; f.castShadow = false; f.visible = false;
          f.boundingSphere = n.boundingSphere; f.userData = { keepMat: true }; parent.add(f); n.userData.far = f; n.userData.lodD = m.geometry.userData.lodD;
        }
      }
      parent.remove(m);
    }
    for (const n of this.chunks) { // en sak som bara blir ett par bildpunkter stor behöver inte ritas
      const g = n.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); let k = 0; for (let i = 0; i < n.count; i++) { n.getMatrixAt(i, mx); k = Math.max(k, mx.getMaxScaleOnAxis()); }
      n.userData.maxD = Math.min(g.userData.maxD ?? 1e9, Math.max(180, 480 * g.boundingSphere.radius * k)); n.updateMatrixWorld(true); if (!n.boundingSphere) n.computeBoundingSphere(); n.userData.c = n.boundingSphere.center.clone().applyMatrix4(n.matrixWorld); n.userData.r = n.boundingSphere.radius * n.matrixWorld.getMaxScaleOnAxis(); }
  }

  update(t, dt, player, snowAmount) {
    this._ps = player.s;
    if (OK) { const zi = Math.floor(player.s / R.STEP) % R.NS; snowAmount = ZW.d[zi] * 0.45; } // sanddamm i öknen
    for (const f of this.anim) f(t, dt);
    this.windU.value = t; SC.wind.value = t;
    if (this.grassChunks) for (const m of this.grassChunks) { let d = Math.abs(m.userData.s - player.s) % R.L; d = Math.min(d, R.L - d); const t = this.tier ?? 2; m.visible = d < (OK ? 520 : [260, 380, 520, 700][t]); if (!OK) m.count = Math.ceil(m.userData.n * [0.45, 0.8, 1, 1][t]); } // gräs bara nära
    this.crowd && this.crowd.update(t, player.s);
    this.sky.material.uniforms.uTime.value = t;
    // kamera
    const cam = this.camera, portrait = cam.aspect < 1;
    const back = portrait ? 7.5 : 6.2, upY = portrait ? 2.9 : 2.3;
    let cp, look;
    if (this.orbit) { // garderoben och garaget: kameran runt din åkare
      const o = this.orbit, pp = player.obj.position; // står still; du vrider själv genom att dra (app.js)
      const fw = R.tangent(player.s), ang = Math.atan2(fw[0], fw[1]) + o.a;
      const rr = portrait ? o.r * 1.4 : o.r; cp = new THREE.Vector3(pp.x + Math.sin(ang) * rr, pp.y + o.h, pp.z + Math.cos(ang) * rr); look = pp.clone(); look.y += 0.85;
      // panelen täcker vänster del av skärmen: flytta blicken så att åkaren hamnar till höger (eller överst på mobil)
      const side = new THREE.Vector3().subVectors(look, cp).cross(new THREE.Vector3(0, 1, 0)).normalize();
      if (portrait) look.y -= 0.55; else look.addScaledVector(side, -0.9);
      if (!this.podium) this.podium = makePodium(), this.scene.add(this.podium);
      this.podium.visible = true; this.podium.position.copy(pp); this.podium.quaternion.copy(player.obj.quaternion);
    } else {
      cp = R.pos(player.s - back, player.lane * 0.6); look = R.pos(player.s + 14, player.lane * 0.3);
      cp.y = Math.max(cp.y, R.elev(player.s)) + upY; look.y += 1.0;
    }
    if (!this.orbit && this.podium) this.podium.visible = false;
    if (!this._cam) { this._cam = cp.clone(); this._look = look.clone(); }
    const k = this.orbit ? 1 - Math.exp(-dt * 10) : 1 - Math.exp(-dt * 4);
    this._cam.lerp(cp, k); this._look.lerp(look, k);
    cam.position.copy(this._cam); cam.lookAt(this._look);
    if (this.chunks) { const far = this.fog.far + 150; for (const n of this.chunks) {
      const d = n.userData.c.distanceTo(cam.position) - n.userData.r, f = n.userData.far, lim = Math.min(far, n.userData.maxD * this.lodK); if (!f) { n.visible = d < lim; continue; } // små saker behöver inte ritas långt bort
      const nr = d < n.userData.lodD * this.lodK; n.visible = nr; f.visible = !nr && d < lim;
    } }
    this.sky.position.copy(cam.position);
    this.mountains.position.set(cam.position.x * 0.9, 0, cam.position.z * 0.9);
    // skuggljus följer spelaren
    const pp = R.pos(player.s + (this.orbit || this.podium?.visible ? 0 : 38), 0);
    this.sun.position.copy(pp).addScaledVector(this.sunDir, 250); this.sun.target.position.copy(pp);
    // snö
    if (this.snow) {
      this.snow.material.opacity += (snowAmount * 0.9 - this.snow.material.opacity) * Math.min(1, dt);
      if (this.snow.material.opacity > 0.01) {
        const a = this.snow.geometry.attributes.position;
        if (OK) for (let i = 0; i < a.count; i++) { let x = a.getX(i) + dt * (5 + (i % 7)), y = a.getY(i) + Math.sin(t * 2 + i) * dt * 0.6; if (x > 40) x -= 80; if (y < 0) y += 6; if (y > 8) y -= 8; a.setX(i, x); a.setY(i, y); }
        else for (let i = 0; i < a.count; i++) { let y = a.getY(i) - dt * 2.2; if (y < 0) y += 40; a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(t + i) * dt * 0.3); }
        a.needsUpdate = true; this.snow.position.set(cam.position.x, cam.position.y - (OK ? 3 : 20), cam.position.z);
      }
    }
    updateTags(cam);
    if (this.refl && (this.phase || 0) > 0.3) this.drawReflection(cam, R.elev(player.s) + 0.08);
    if (this.composer) { if (this._pr !== this.renderer.getPixelRatio()) this.resize(this._w, this._h); this.composer.render(dt); }
    else this.renderer.render(this.scene, cam);
  }
}

const TAGS = [];
export function nameTag(text, color = '#ffffff') {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTexture(text, { w: 384, h: 96, bg: 'rgba(10,14,30,0.6)', fg: color, font: 'bold 50px system-ui' }), depthWrite: false, transparent: true, toneMapped: false, sizeAttenuation: false }));
  sp.material.color.setScalar(0.78); // under glödgränsen
  sp.scale.set(0.16, 0.04, 1); sp.position.y = 2.15; TAGS.push(sp); return sp;
}
const _tp = new THREE.Vector3();
function updateTags(cam) { // lagom storlek oavsett avstånd, tonas bort nära kameran och långt bort
  for (const sp of TAGS) { if (!sp.parent) continue; sp.getWorldPosition(_tp); const d = _tp.distanceTo(cam.position); const a = Math.min(1, Math.max(0, (d - 6) / 6)) * Math.min(1, Math.max(0, (160 - d) / 60)); sp.material.opacity = a; sp.visible = a > 0.02; }
}
export { THREE };
