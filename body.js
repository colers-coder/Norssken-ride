// Människokroppar för cyklister, löpare och skidåkare: anatomiska former (lår, vader, axlar,
// bål, huvud med ansikte och hår) byggda som mjuka "loft"-ytor med färgade kläder och hud.
import * as THREE from './vendor/three.module.min.js';

const PI = Math.PI;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bump = (t, c, w) => Math.exp(-(((t - c) / w) ** 2));
const lerp = (a, b, t) => a + (b - a) * t;
const pos0 = x => Math.max(0, x);
// mjuk kurva genom nyckelvärden [[t, v], ...]
const curve = keys => t => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [t0, v0] = keys[i - 1], [t1, v1] = keys[i]; return lerp(v0, v1, sm(0, 1, (t - t0) / (t1 - t0))); }
  return keys[keys.length - 1][1];
};
const C = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// Detaljnivå: 1 = full (åkarna), lägre för publiken (färre ringar och hörn per ring)
let LOD = 1;
export function setLOD(k) { LOD = k; }

// Loft: tvärsnitt längs lokal y (-0,5 vid t = 0 till 0,5 vid t = 1). Samma t två gånger = skarp färgkant.
// shape(t, a) -> [x, z], center(t) -> [x, z] (mot den krymper ändlocken), color(t, a) -> [r, g, b]
function loft({ ts, seg = 16, shape, center = () => [0, 0], color, cap0 = 0.07, cap1 = 0.07 }) {
  const P = [], Cc = [], I = [], rings = [];
  if (LOD < 1) { // behåll var n:te ring och alla färgkanter
    const step = Math.max(1, Math.round(1 / LOD));
    ts = ts.filter((t, i) => i === 0 || i === ts.length - 1 || i % step === 0 || ts[i - 1] === t || ts[i + 1] === t);
    seg = Math.max(6, Math.round(seg * LOD / 2) * 2);
  }
  const ring = (t, y, k, seam) => {
    const start = P.length / 3, [cx, cz] = center(t);
    for (let j = 0; j < seg; j++) {
      const a = j / seg * PI * 2, [x, z] = shape(t, a), c = color(t, a);
      P.push(cx + (x - cx) * k, y - 0.5, cz + (z - cz) * k); Cc.push(c[0], c[1], c[2]);
    }
    rings.push({ start, seam });
  };
  const CAP = LOD < 1 ? [[0.75, 0.6]] : [[0.92, 0.38], [0.7, 0.72], [0.4, 0.93]];
  if (cap0 > 0) for (const [k, f] of CAP.slice().reverse()) ring(0, -cap0 * f, k, false);
  ts.forEach((t, i) => ring(t, t, 1, i > 0 && t === ts[i - 1]));
  if (cap1 > 0) for (const [k, f] of CAP) ring(1, 1 + cap1 * f, k, false);
  for (let r = 1; r < rings.length; r++) {
    if (rings[r].seam) continue;
    const A = rings[r - 1].start, B = rings[r].start;
    for (let j = 0; j < seg; j++) { const j1 = (j + 1) % seg; I.push(A + j, A + j1, B + j1, A + j, B + j1, B + j); }
  }
  const apex = (t, y, first) => {
    const [cx, cz] = center(t), c = color(t, 0), n = P.length / 3; P.push(cx, y - 0.5, cz); Cc.push(c[0], c[1], c[2]);
    const R0 = first ? rings[0].start : rings[rings.length - 1].start;
    for (let j = 0; j < seg; j++) { const j1 = (j + 1) % seg; if (first) I.push(n, R0 + j1, R0 + j); else I.push(n, R0 + j, R0 + j1); }
  };
  apex(0, cap0 > 0 ? -cap0 : 0, true); apex(1, cap1 > 0 ? 1 + cap1 : 1, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); g.setIndex(I);
  g.computeVertexNormals(); return g;
}
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
// t-värden med extra ringar runt färgkanter
function tsWith(n, seams = []) { const s = range(0, 1, n).filter(t => !seams.some(x => Math.abs(t - x) < 0.5 / n)); for (const x of seams) s.push(x, x); return s.sort((a, b) => a - b); }

// enkla former med enfärgade hörn
function ellipsoid(c, sx, sy, sz, w = 10, h = 8) { if (LOD < 1) { w = Math.max(5, Math.round(w * LOD)); h = Math.max(4, Math.round(h * LOD)); } const g = new THREE.SphereGeometry(1, w, h); g.scale(sx, sy, sz); return paint(g, c); }
function paint(g, c) { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); return g; }
// slår ihop delar till en geometri (position, normal, färg)
export function mergeParts(parts) {
  let nv = 0, ni = 0; const list = parts.map(([g, m]) => { const x = (g.index ? g : g.toNonIndexed ? g : g).clone(); if (m) x.applyMatrix4(m); if (!x.index) { const n = x.attributes.position.count; x.setIndex(Array.from({ length: n }, (_, i) => i)); } nv += x.attributes.position.count; ni += x.index.count; return x; });
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), Cc = new Float32Array(nv * 3), I = new Uint32Array(ni); let o = 0, oi = 0;
  for (const x of list) { const n = x.attributes.position.count; P.set(x.attributes.position.array, o * 3); N.set(x.attributes.normal.array, o * 3); Cc.set(x.attributes.color.array, o * 3); const idx = x.index.array; for (let i = 0; i < idx.length; i++) I[oi + i] = idx[i] + o; o += n; oi += idx.length; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(Cc, 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
  return g;
}

// Placering av en lem mellan två punkter. fwd = vart lemmens framsida (lokal +z) ska peka.
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _q = new THREE.Quaternion();
function basis(a, b, fwd) {
  _y.subVectors(b, a); const l = _y.length() || 1e-6; _y.divideScalar(l);
  _z.copy(fwd).addScaledVector(_y, -fwd.dot(_y)); if (_z.lengthSq() < 1e-8) _z.set(0, 0, 1).addScaledVector(_y, -_y.z); _z.normalize();
  _x.crossVectors(_y, _z); return l;
}
export function placeB(o, a, b, fwd, r = 1) {
  const l = basis(a, b, fwd); _m.makeBasis(_x, _y, _z); o.quaternion.setFromRotationMatrix(_m);
  o.position.copy(a).addScaledVector(_y, l * 0.5); o.scale.set(r, l, r);
}
export function matB(a, b, fwd, r = 1, rz = r) {
  const l = basis(a, b, fwd); _m.makeBasis(_x, _y, _z); _q.setFromRotationMatrix(_m);
  return new THREE.Matrix4().compose(a.clone().addScaledVector(_y, l * 0.5), _q.clone(), _s.set(r, l, rz).clone());
}
// framsidan för ben och armar i sidoplanet (knät och armbågen böjs framåt)
const _f = new THREE.Vector3();
export function limbFwd(a, b) { const dy = b.y - a.y, dz = b.z - a.z; return _f.set(0, dz, -dy); }
export function torsoFwd(a, b) { const dy = b.y - a.y, dz = b.z - a.z; return _f.set(0, -dz, dy); }

// ---------------- utseende ----------------
export const HAIR = { blond: 0xd2b072, brown: 0x4a3222, dark: 0x1e1610, grey: 0xc2beb8, ginger: 0xb0542c, black: 0x0f0c0b };
// look: { skin, hair, hairStyle: short|bald|bun|curly|slick, beard: full|mustache|stubble, eyes, female, muscle,
//         kit: cycle|tri|run|ski, jersey, accent, shorts, sock, shoe, glove }
export function makeLook(o = {}) {
  const L = Object.assign({ skin: 0xe0ac84, hair: HAIR.brown, hairStyle: 'short', beard: null, eyes: 0x3a2a1c, female: false, muscle: false, kit: 'cycle', jersey: 0x3ff2e0, accent: 0xffffff, shorts: 0x15171c, sock: 0xf2f2f2, shoe: 0xf4f4f4, glove: 0x1b1b1f }, o);
  L.cSkin = C(L.skin); L.cHair = C(L.hair); L.cJ = C(L.jersey); L.cA = C(L.accent); L.cS = C(L.shorts); L.cSock = C(L.sock); L.cShoe = C(L.shoe); L.cGlove = C(L.glove);
  L.cLip = mix(L.cSkin, C(0x9a4a44), 0.45); L.cBrow = mix(L.cHair, C(0x000000), L.hairStyle === 'bald' ? 0.75 : 0.25);
  return L;
}

// ---------------- kroppsdelar ----------------
// Lår: höft (t = 0) till knä (t = 1). lat = vilket håll (lokal x) som är utsidan.
export function thighGeo(L, lat) {
  const kit = L.kit, end = kit === 'ski' ? 1.2 : kit === 'run' ? 0.42 : 0.76; // shortsens längd
  const M = L.muscle ? 1.12 : 1;
  return loft({
    ts: tsWith(14, end < 1 ? [L.hem ? end - 0.09 : null, end, Math.min(0.99, end + 0.05)].filter(x => x != null) : []), seg: 18, cap0: 0.06, cap1: 0.08,
    shape: (t, a) => {
      const c = Math.cos(a), s = Math.sin(a), v = c * 0.7 - lat * s * 0.7;
      let r = 0.084 - 0.031 * sm(0.05, 1, t);
      r += M * (0.017 * bump(t, 0.42, 0.3) * c * c * (c > 0) + 0.012 * bump(t, 0.82, 0.12) * pos0(v) ** 2 + 0.007 * bump(t, 0.5, 0.35) * pos0(lat * s) + 0.011 * bump(t, 0.32, 0.3) * (c < 0) * c * c);
      if (t < end) r += 0.003; // tyget sitter utanpå
      return [s * r, c * r * 0.97];
    },
    color: (t) => t < end ? (L.hem && t > end - 0.09 && kit !== 'run' ? L.cA : L.cS) : t < end + 0.05 ? mul(L.hem && kit !== 'run' ? L.cA : L.cS, 0.55) : L.cSkin,
  });
}
// Underben: knä (0) till fotled (1)
export function shinGeo(L, lat) {
  const sock = L.kit === 'ski' ? -1 : L.kit === 'run' ? 0.9 : 0.8, M = L.muscle ? 1.15 : 1, tight = L.kit === 'ski';
  return loft({
    ts: tsWith(16, sock > 0 ? [sock] : []), seg: 16, cap0: 0.07, cap1: 0.05,
    shape: (t, a) => {
      const c = Math.cos(a), s = Math.sin(a);
      let r = 0.05 - 0.019 * sm(0.3, 0.95, t);
      r += M * (0.024 * bump(t, 0.3, 0.2) * pos0(-c) ** 1.4 * (1 + 0.3 * pos0(-lat * s)) + 0.004 * bump(t, 0.35, 0.25) * pos0(c));
      if (t > 0.85) r += 0.004 * sm(0.85, 1, t);
      return [s * r, c * r * (c > 0 ? 0.9 : 1)];
    },
    color: t => tight ? L.cS : t >= sock ? L.cSock : L.cSkin,
  });
}
// Överarm: axel (0) till armbåge (1)
export function upperArmGeo(L, lat) {
  const sl = L.kit === 'run' || L.sleeveless ? -1 : L.kit === 'ski' ? 2 : 0.55, M = L.muscle ? 1.25 : 1;
  return loft({
    ts: tsWith(12, sl > 0 && sl < 1 ? [sl - 0.07, sl] : []), seg: 14, cap0: 0.1, cap1: 0.08,
    shape: (t, a) => {
      const c = Math.cos(a), s = Math.sin(a);
      let r = 0.046 - 0.012 * sm(0.1, 1, t);
      r += M * (0.016 * bump(t, 0.06, 0.16) * (0.5 + 0.5 * pos0(lat * s)) + 0.011 * bump(t, 0.55, 0.25) * pos0(c) ** 2 + 0.009 * bump(t, 0.4, 0.3) * pos0(-c) ** 2);
      if (t < sl) r += 0.003;
      return [s * r, c * r];
    },
    color: t => t < sl - 0.07 ? (L.design === 'shoulders' || L.design === 'split' && lat < 0 ? L.cA : L.cJ) : t < sl ? (L.design === 'shoulders' ? L.cJ : L.cA) : L.cSkin,
  });
}
// Underarm: armbåge (0) till handled (1)
export function forearmGeo(L) {
  const M = L.muscle ? 1.2 : 1, suit = L.kit === 'ski';
  return loft({
    ts: tsWith(10), seg: 12, cap0: 0.08, cap1: 0.04,
    shape: (t, a) => { const c = Math.cos(a), s = Math.sin(a); let r = 0.04 - 0.016 * sm(0.15, 0.95, t) + M * 0.009 * bump(t, 0.22, 0.22); return [s * r, c * r * (t > 0.6 ? lerp(1, 0.72, sm(0.6, 1, t)) : 1)]; },
    color: () => suit ? L.cJ : L.cSkin,
  });
}
// Hand (handske): handled (0) till fingrar (1), bakad längd 0,1 m
export function handGeo(L) {
  const g = loft({
    ts: tsWith(6), seg: 12, cap0: 0.05, cap1: 0.35,
    shape: (t, a) => { const c = Math.cos(a), s = Math.sin(a); const rx = lerp(0.026, 0.042, sm(0, 0.6, t)), rz = lerp(0.019, 0.024, t); return [s * rx, c * rz]; },
    color: () => L.kit === 'run' ? L.cSkin : L.cGlove,
  });
  return g;
}
// Tröjans mönster: tvärränder (t-intervall på bålen) per mönster. sides/split/stripe är längsgående.
export const DESIGN_BANDS = { band: [[0.6, 0.68]], plain: [], chest: [[0.7, 0.86]], hoops: [[0.32, 0.39], [0.5, 0.57], [0.68, 0.75]], shoulders: [[0.84, 9]], lower: [[0, 0.48]], sides: [], split: [], stripe: [], diagonal: [], zigzag: [] };
// Bål: höftled (0) till axellinjen (1). Bröstkorg, midja, skulderblad och svank.
export function torsoGeo(L) {
  const f = L.female, M = L.muscle, kit = L.kit;
  const RX = curve(f ? [[0, 0.178], [0.2, 0.17], [0.4, 0.128], [0.62, 0.14], [0.82, 0.152], [1, 0.158]] : M ? [[0, 0.17], [0.2, 0.165], [0.4, 0.15], [0.62, 0.18], [0.82, 0.215], [1, 0.235]] : [[0, 0.165], [0.2, 0.16], [0.4, 0.14], [0.62, 0.155], [0.82, 0.175], [1, 0.185]]);
  const RF = curve(M ? [[0, 0.11], [0.2, 0.105], [0.4, 0.1], [0.62, 0.115], [0.82, 0.14], [1, 0.1]] : [[0, 0.11], [0.2, 0.104], [0.4, 0.094], [0.62, 0.104], [0.82, 0.118], [1, 0.09]]);
  const RB = curve([[0, 0.132], [0.14, 0.12], [0.3, 0.1], [0.45, 0.09], [0.62, 0.1], [0.82, M ? 0.12 : 0.11], [1, 0.085]]);
  const hem = kit === 'ski' ? -1 : kit === 'tri' ? 0.16 : kit === 'run' ? 0.17 : 0.2;
  const D = kit === 'cycle' || kit === 'tri' ? (L.design || (kit === 'cycle' ? 'band' : 'plain')) : null; // tröjans mönster (garderoben)
  const bands = kit === 'run' ? [[0.7, 0.74]] : D ? DESIGN_BANDS[D] || [] : [];
  const cz = t => -0.022 * Math.sin(PI * t);
  const seams = [hem > 0 ? hem : null, ...bands.flat().filter(x => x < 1)].filter(x => x != null);
  return loft({
    ts: tsWith(20, seams), seg: 22, cap0: 0.1, cap1: f ? 0.14 : 0.16,
    center: t => [0, cz(t)],
    shape: (t, a) => {
      const c = Math.cos(a), s = Math.sin(a);
      const rx = RX(t), rz = c > 0 ? RF(t) : RB(t);
      let k = 1;
      if (c > 0) k += (M ? 0.18 : 0.08) * bump(t, 0.8, 0.1) * c * c * (1 - 0.4 * bump(s, 0, 0.18)) + (f ? 0.16 * bump(t, 0.74, 0.09) * c * c : 0);
      else k += 0.06 * bump(t, 0.05, 0.1) * c * c + 0.05 * bump(t, 0.82, 0.12) * c * c * (1 - bump(s, 0, 0.2));
      // lite fyrkantigare bröstkorg
      const sx = Math.sign(s) * Math.abs(s) ** 0.85, szc = Math.sign(c) * Math.abs(c) ** 0.9;
      return [sx * rx * k, cz(t) + szc * rz * k];
    },
    color: (t, a) => {
      const sa = Math.sin(a), s = Math.abs(sa);
      if (t < hem) return L.cS;
      let col = L.cJ;
      if (bands.some(b => t >= b[0] && t < b[1])) col = L.cA;
      if (D === 'sides' && s > 0.72 || D === 'split' && sa > 0 || D === 'stripe' && s < 0.2) col = L.cA;
      if (D === 'diagonal') { const u = t - 0.32 * sa; if (u > 0.36 && u < 0.62) col = L.cA; } // snett band från axel till höft
      if (D === 'zigzag') { const tri = Math.abs(((a / PI * 3 + 10) % 2) - 1); if (Math.abs(t - (0.5 + 0.16 * tri)) < 0.05) col = L.cA; }
      if (s > 0.86) col = mul(col, kit === 'ski' ? 1 : 0.72);
      if (kit === 'ski' && s > 0.9) col = L.cA;
      if (t > 1.0 && kit === 'cycle' && !L.sleeveless) col = L.cA;
      if (L.sleeveless && t > 0.86 && s > 0.62) col = L.cSkin;
      return col;
    },
  });
}
export function neckGeo(L) {
  const M = L.muscle ? 1.3 : 1;
  return loft({ ts: tsWith(4), seg: 12, cap0: 0, cap1: 0, shape: (t, a) => { const r = (0.056 - 0.006 * t) * M; return [Math.sin(a) * r, Math.cos(a) * r * 0.95]; }, color: () => L.kit === 'ski' && false ? L.cJ : L.cSkin });
}
// Huvud: haka (t = 0) till hjässa (t = 1), höjd 0,24 m, centrum i (0, 0, 0), ansiktet mot +z.
export function headGeo(L) {
  const H = 0.24, st = L.hairStyle, bald = st === 'bald', f = L.female;
  const RX = curve([[0, 0.028], [0.06, 0.042], [0.22, 0.058], [0.4, 0.073], [0.58, 0.078], [0.75, 0.074], [0.9, 0.058], [1, 0.024]]);
  const RF = curve([[0, 0.05], [0.06, 0.086], [0.14, 0.082], [0.26, 0.086], [0.38, 0.089], [0.5, 0.088], [0.6, 0.094], [0.75, 0.088], [0.9, 0.066], [1, 0.024]]);
  const RB = curve([[0, 0.01], [0.08, 0.02], [0.22, 0.045], [0.38, 0.08], [0.52, 0.098], [0.64, 0.104], [0.78, 0.096], [0.9, 0.07], [1, 0.024]]);
  const hairLine = a => { const c = Math.cos(a); return c > 0 ? 0.74 + 0.08 * c : 0.74 + 0.33 * c; }; // bak: ner till nacken
  const long = st === 'long'; // långt hår ner till hakan på sidorna och bak
  const isHair = (t, a) => !bald && (t > hairLine(a) - (Math.abs(Math.sin(a)) > 0.9 && Math.cos(a) < 0.3 ? 0.18 : 0) || long && Math.cos(a) < 0.3 && t > 0.1);
  const beard = L.beard;
  const isBeard = (t, a) => { const c = Math.cos(a); if (!beard) return false; if (beard === 'mustache') return t > 0.3 && t < 0.345 && Math.abs(a) < 0.5; return t < 0.42 && c > -0.15 && !(t > 0.22 && t < 0.31 && Math.abs(a) < 0.42) && !(t > 0.31 && c > 0.55); };
  const vol = st === 'curly' ? 0.013 : st === 'bun' ? 0.007 : st === 'slick' ? 0.005 : long ? 0.011 : 0.006;
  const g = loft({
    ts: range(0, 1, 26), seg: 30, cap0: 0, cap1: 0,
    shape: (t, a) => {
      const c = Math.cos(a), s = Math.sin(a);
      let rx = RX(t) * (f ? 0.96 : 1), rz = c > 0 ? RF(t) : RB(t);
      // platt ansikte fram, ögonhålor, kindben
      const ce = c > 0 ? Math.sign(c) * Math.abs(c) ** 0.6 : c;
      let x = s * rx, z = ce * rz;
      if (c > 0) { const eye = bump(t, 0.5, 0.05) * bump(Math.abs(a), 0.4, 0.17); z -= 0.007 * eye; const ck = bump(t, 0.42, 0.07) * bump(Math.abs(a), 0.8, 0.25); x += Math.sign(s) * 0.003 * ck; z += 0.003 * ck; z += 0.004 * bump(t, 0.6, 0.035) * bump(Math.abs(a), 0.35, 0.3); }
      let d = 0;
      if (isHair(t, a)) d += long && t < hairLine(a) ? vol * (1 + 0.8 * sm(0.6, 0.15, t)) * sm(0.1, 0.16, t) * (1 + 0.15 * Math.sin(a * 11)) : vol * sm(0, 0.05, t - hairLine(a) + 0.18 * 0) * (st === 'curly' ? 1 + 0.35 * Math.sin(a * 9) * Math.sin(t * 40) : 1);
      if (beard && beard !== 'stubble' && isBeard(t, a)) d += beard === 'mustache' ? 0.004 : 0.008 * sm(0.42, 0.3, t);
      if (d) { const l = Math.hypot(x, z) || 1; x += x / l * d; z += z / l * d; }
      return [x, z];
    },
    color: (t, a) => {
      const c = Math.cos(a);
      if (isHair(t, a)) return L.cHair;
      if (beard && isBeard(t, a)) return beard === 'stubble' ? mix(L.cSkin, L.cHair, 0.45) : L.cHair;
      if (c > 0.6 && t > 0.585 && t < 0.62 && Math.abs(a) > 0.12 && Math.abs(a) < 0.62) return L.cBrow;
      if (c > 0.8 && t > 0.24 && t < 0.29 && Math.abs(a) < 0.34) return L.cLip;
      let k = L.cSkin;
      if (c > 0.2 && t > 0.33 && t < 0.47 && Math.abs(a) > 0.45 && Math.abs(a) < 1.1) k = mix(k, C(0xd2786a), 0.16); // kinder
      if (c > 0.5 && t > 0.47 && t < 0.56) k = mul(k, 0.86); // skugga under pannan
      if (t < 0.14) k = mul(k, 0.82 + t); // under hakan
      if (c > 0.85 && t > 0.6 && t < 0.8) k = mul(k, 1.05); // panna
      return k;
    },
  });
  g.scale(1, H, 1);
  const parts = [[g]];
  // näsa
  const nP = [[0, 0.022, 0.084], [-0.011, 0.002, 0.083], [0.011, 0.002, 0.083], [0, -0.026, 0.112], [-0.017, -0.036, 0.092], [0.017, -0.036, 0.092], [0, -0.04, 0.098]];
  const nI = [0, 1, 3, 0, 3, 2, 1, 4, 3, 3, 5, 2, 4, 6, 3, 3, 6, 5];
  const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(nP.flat(), 3)); ng.setIndex(fixWinding(nP, nI, [0, -0.015, 0.07])); ng.computeVertexNormals(); paint(ng, mul(L.cSkin, 0.97)); parts.push([ng]);
  // öron
  for (const sx of [-1, 1]) { const e = ellipsoid(mul(L.cSkin, 0.93), 0.012, 0.031, 0.021, 8, 6); parts.push([e, new THREE.Matrix4().compose(new THREE.Vector3(sx * 0.074, -0.008, -0.012), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, sx * 0.35, 0)), new THREE.Vector3(1, 1, 1))]); }
  // ögon: vitan och iris
  for (const sx of [-1, 1]) {
    parts.push([ellipsoid(C(0xece6dc), 0.0125, 0.0075, 0.007, 8, 6), new THREE.Matrix4().makeTranslation(sx * 0.031, 0.002, 0.079)]);
    parts.push([ellipsoid(C(L.eyes), 0.0058, 0.0058, 0.004, 8, 6), new THREE.Matrix4().makeTranslation(sx * 0.031, 0.002, 0.0855)]);
  }
  if (st === 'bun') parts.push([ellipsoid(L.cHair, 0.04, 0.036, 0.036, 10, 8), new THREE.Matrix4().makeTranslation(0, 0.085, -0.075)]);
  return mergeParts(parts);
}
function fixWinding(P, I, c) {
  const out = [], v = (i) => new THREE.Vector3(...P[i]), cc = new THREE.Vector3(...c);
  for (let i = 0; i < I.length; i += 3) {
    const a = v(I[i]), b = v(I[i + 1]), d = v(I[i + 2]), n = b.clone().sub(a).cross(d.clone().sub(a)), m = a.clone().add(b).add(d).divideScalar(3).sub(cc);
    if (n.dot(m) < 0) out.push(I[i], I[i + 2], I[i + 1]); else out.push(I[i], I[i + 1], I[i + 2]);
  }
  return out;
}
// Skor: hälen bak, tån fram (+z), sulan vid y = 0. kind: cycle | run | ski. Fotens boll vid origo.
export function shoeGeo(L, kind = 'cycle') {
  const len = kind === 'ski' ? 0.29 : 0.275, ball = 0.68;
  const W = curve([[0, 0.03], [0.15, 0.036], [0.45, 0.04], [ball, 0.047], [0.88, 0.038], [1, 0.016]]);
  const Hh = curve(kind === 'ski' ? [[0, 0.13], [0.35, 0.14], [0.55, 0.075], [0.8, 0.055], [1, 0.03]] : kind === 'run' ? [[0, 0.09], [0.3, 0.095], [0.5, 0.07], [0.8, 0.052], [1, 0.03]] : [[0, 0.085], [0.3, 0.09], [0.5, 0.062], [0.8, 0.045], [1, 0.024]]);
  const sole = kind === 'run' ? 0.026 : kind === 'ski' ? 0.018 : 0.011;
  const strap = kind === 'cycle' ? [0.42, 0.5] : kind === 'run' ? [0.3, 0.34] : [0.3, 0.36];
  const g = loft({
    ts: tsWith(14, strap), seg: 16, cap0: 0.05, cap1: 0.06,
    center: t => [0, -Hh(t) * 0.45],
    shape: (t, a) => { const c = Math.cos(a), s = Math.sin(a), h = Hh(t), w = W(t); const yy = h / 2 * (1 - Math.sign(c) * Math.abs(c) ** 0.55); return [w * Math.sign(s) * Math.abs(s) ** 0.6, -yy]; },
    color: (t, a) => { const c = Math.cos(a), h = Hh(t), yy = h / 2 * (1 - Math.sign(c) * Math.abs(c) ** 0.55); if (yy < sole) return kind === 'run' ? C(0xf5f5f5) : C(0x1a1a1c); if (t >= strap[0] && t < strap[1]) return L.cA; if (kind === 'run' && Math.abs(Math.sin(a)) > 0.8 && t > 0.2 && t < 0.7) return L.cA; return L.cShoe; },
  });
  g.scale(1, len, 1); g.rotateX(PI / 2); g.translate(0, 0, -(ball - 0.5) * len);
  g.computeVertexNormals(); return g;
}
export function ballGeo(c, r, w = 10, h = 8) { return ellipsoid(c, r, r, r, w, h); }
