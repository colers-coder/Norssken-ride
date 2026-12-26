// Fjällsjörundan: en påhittad, sluten slinga på ca 20 km genom by, sjöstrand, skog, fjäll och odlingslandskap.
import * as THREE from './vendor/three.module.min.js';

export function rng(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- banor ----
export const ROUTES = {
  fjall: { name: 'Fjällsjörundan', desc: '19,5 km: by, sjöar, skog och klättringen Vargberget.', geom: 'fjall', night: false },
  natt: { name: 'Norrskensnatten', desc: 'Fjällsjörundan i natt med norrsken från start.', geom: 'fjall', night: true },
  kust: { name: 'Kustvägen', desc: '≈32 km platt och snabb längs havet. Bra för Ironman-tempo och långpass.', geom: 'kust', night: false },
  oken: { name: 'Ökenkusten', desc: '29 km: sanddyner, oasen, Faraos backe upp till pyramiderna, kanjonbron, röda klippkusten, stranden och Palmstaden.', geom: 'oken', night: false },
  neon: { name: 'Neonnatten', desc: 'Ökenkusten på natten: stjärnhimmel, månsken och neonljus i Palmstaden.', geom: 'oken', night: true },
};
let rid = 'fjall'; try { rid = localStorage.getItem('nr_route') || 'fjall'; } catch (e) { }
if (!ROUTES[rid]) rid = 'fjall';
export const ROUTE = { id: rid, ...ROUTES[rid] };
const GEOM = ROUTE.geom;
export const GEOM_IS_KUST = GEOM === 'kust';
export const GEOM_IS_OKEN = GEOM === 'oken';
export const GEOM_ID = GEOM;
const HAS_SEA = GEOM === 'kust' || GEOM === 'oken';

// ---- vägens form i planet ----
const R = rng(GEOM === 'kust' ? 23 : GEOM === 'oken' ? 37 : 11);
const ctrl = [];
const NC = { kust: 30, oken: 26 }[GEOM] || 22, RX = { kust: 5800, oken: 5000 }[GEOM] || 3500, RZ = { kust: 4100, oken: 3400 }[GEOM] || 2500, JIT = { kust: 0.16, oken: 0.2 }[GEOM] || 0.24;
for (let i = 0; i < NC; i++) {
  const a = (i / NC) * Math.PI * 2;
  const rr = 1 + (R() - 0.5) * JIT;
  ctrl.push(new THREE.Vector3(Math.cos(a) * RX * rr, 0, Math.sin(a) * RZ * rr));
}
const curve = new THREE.CatmullRomCurve3(ctrl, true, 'centripetal');
export const L = curve.getLength();

export const STEP = 4; // m mellan vägpunkter
export const NS = Math.floor(L / STEP);
const PX = new Float32Array(NS), PZ = new Float32Array(NS), TX = new Float32Array(NS), TZ = new Float32Array(NS);
{
  const pts = curve.getSpacedPoints(NS);
  for (let i = 0; i < NS; i++) { PX[i] = pts[i].x; PZ[i] = pts[i].z; }
  for (let i = 0; i < NS; i++) {
    const a = (i + 1) % NS, b = (i - 1 + NS) % NS;
    let tx = PX[a] - PX[b], tz = PZ[a] - PZ[b]; const l = Math.hypot(tx, tz) || 1;
    TX[i] = tx / l; TZ[i] = tz / l;
  }
}

// ---- höjdprofil (andel av varvet, meter över havet) ----
const KN_FJALL = [
  [0, 22], [0.04, 22], [0.085, 23], [0.12, 24], [0.16, 18], [0.2, 17], [0.24, 19], [0.28, 25], [0.32, 20],
  [0.36, 40], [0.395, 60], [0.42, 68], [0.46, 112], [0.5, 158], [0.535, 203], [0.565, 232], [0.585, 228],
  [0.62, 182], [0.66, 132], [0.7, 88], [0.73, 62], [0.76, 67], [0.8, 52], [0.84, 69], [0.88, 47], [0.92, 38], [0.96, 26],
];
const KN_KUST = [
  [0, 18], [0.05, 19], [0.1, 24], [0.14, 20], [0.2, 17], [0.26, 18], [0.32, 22], [0.37, 19], [0.42, 26], [0.45, 45], [0.48, 68], [0.5, 80],
  [0.53, 58], [0.58, 30], [0.64, 24], [0.7, 30], [0.76, 22], [0.82, 26], [0.88, 20], [0.94, 19],
];
// Ökenkusten efter deras banskiss (km på varvet): dyner 0–6, oas 6–9, Faraos backe 9–13 (topp ca 240 m),
// kanjonen med bron 13–16, klippkusten 16–20, stranden 20–23, staden 23–27, strandpromenaden 27–29.
const OKM = 29.1;
const KN_OKEN = [
  // Faraos backe: 2,5 km i ca 4 % (efter provturen 2026-12-26 var den gamla för lång och nedförsbacken för brant)
  [0, 17], [0.4, 17], [1.5, 22], [2.6, 30], [3.5, 24], [4.4, 33], [5.2, 27], [6, 22], [7, 20], [7.9, 21], [8.5, 20], [9, 22], [10, 24],
  [10.5, 25], [11.1, 48], [11.8, 76], [12.5, 104], [13.0, 122], [13.2, 125], [13.5, 124], [14.0, 116], [14.45, 111],
  [14.75, 110], [15.05, 108], [15.6, 98], [16.3, 84], [16.9, 66], [17.5, 74], [18.2, 58], [18.9, 66], [19.6, 48], [20.1, 32], [20.7, 18],
  [21.5, 16.5], [23.3, 17], [26.2, 17], [28, 17],
].map(([k, h]) => [k / OKM, h]);
const KN = GEOM === 'kust' ? KN_KUST : GEOM === 'oken' ? KN_OKEN : KN_FJALL;
const ELEV = new Float32Array(NS);
{
  const n = KN.length;
  const k = i => { const j = ((i % n) + n) % n; const w = Math.floor(i / n); return [KN[j][0] + w, KN[j][1]]; };
  for (let i = 0; i < NS; i++) {
    const f = i / NS;
    let j = 0; while (j < n - 1 && KN[j + 1][0] <= f) j++;
    const p0 = k(j - 1), p1 = k(j), p2 = k(j + 1), p3 = k(j + 2);
    const t = (f - p1[0]) / (p2[0] - p1[0]);
    // Catmull-Rom med ojämna knutar (approx via tangenter)
    const m1 = (p2[1] - p0[1]) / (p2[0] - p0[0]) * (p2[0] - p1[0]);
    const m2 = (p3[1] - p1[1]) / (p3[0] - p1[0]) * (p2[0] - p1[0]);
    const t2 = t * t, t3 = t2 * t;
    ELEV[i] = (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
  }
  // lätt utjämning
  const tmp = new Float32Array(NS);
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < NS; i++) { let s = 0; for (let d = -6; d <= 6; d++) s += ELEV[(i + d + NS) % NS]; tmp[i] = s / 13; }
    ELEV.set(tmp);
  }
}

const wrap = s => ((s % L) + L) % L;
function idx(s) { const f = wrap(s) / STEP; const i = Math.floor(f); return [i % NS, (i + 1) % NS, f - i]; }
export function elev(s) { const [a, b, t] = idx(s); return ELEV[a] + (ELEV[b] - ELEV[a]) * t; }
export function grade(s) { return (elev(s + 15) - elev(s - 15)) / 30 * 100; }
export function pos(s, lane = 0, out = new THREE.Vector3()) {
  const [a, b, t] = idx(s);
  const x = PX[a] + (PX[b] - PX[a]) * t, z = PZ[a] + (PZ[b] - PZ[a]) * t;
  const tx = TX[a] + (TX[b] - TX[a]) * t, tz = TZ[a] + (TZ[b] - TZ[a]) * t; const l = Math.hypot(tx, tz) || 1;
  // höger normal = (-tz, tx)
  return out.set(x + (-tz / l) * lane, elev(s), z + (tx / l) * lane);
}
export function tangent(s) { const [a] = idx(s); return [TX[a], TZ[a]]; }
export const raw = { PX, PZ, TX, TZ, ELEV };

// ---- zoner, sjöar och segment ----
const km = k => k / OKM; // andel av varvet för en km-punkt på Ökenkustens skiss
export const ZONES = GEOM === 'oken' ? [
  { name: 'Strandpromenaden', kind: 'city', a: km(27), b: km(0.45) },
  { name: 'Sanddynerna', kind: 'desert', a: km(0.45), b: km(6) },
  { name: 'Oasen', kind: 'oasis', a: km(6), b: km(9) },
  { name: 'Faraos backe', kind: 'pyramid', a: km(9), b: km(13.6) },
  { name: 'Kanjonen', kind: 'canyon', a: km(13.6), b: km(16.1) },
  { name: 'Klippkusten', kind: 'cliff', a: km(16.1), b: km(20.2) },
  { name: 'Stranden', kind: 'beach', a: km(20.2), b: km(23) },
  { name: 'Palmstaden', kind: 'city', a: km(23), b: km(27) },
] : GEOM === 'kust' ? [
  { name: 'Hamnbyn', kind: 'village', a: 0.96, b: 0.06 },
  { name: 'Strandvägen', kind: 'lake', a: 0.06, b: 0.38 },
  { name: 'Tallheden', kind: 'forest', a: 0.38, b: 0.6 },
  { name: 'Slätten', kind: 'farm', a: 0.6, b: 0.96 },
] : [
  { name: 'Norrby', kind: 'village', a: 0.955, b: 0.10 },
  { name: 'Sjöleden', kind: 'lake', a: 0.10, b: 0.36 },
  { name: 'Granskogen', kind: 'forest', a: 0.36, b: 0.50 },
  { name: 'Vargberget', kind: 'fjall', a: 0.50, b: 0.62 },
  { name: 'Älgdalen', kind: 'forest', a: 0.62, b: 0.75 },
  { name: 'Ängarna', kind: 'farm', a: 0.75, b: 0.955 },
];
export function zoneAt(s) {
  const f = wrap(s) / L;
  for (const z of ZONES) { if (z.a < z.b ? f >= z.a && f < z.b : f >= z.a || f < z.b) return z; }
  return ZONES[0];
}
// ordning: [spurt, tempo, klättring]
export const SEGMENTS = GEOM === 'oken' ? [
  { id: 'oken_spurt', name: 'Neonspurten', kind: 'sprint', a: km(25.6) * L, b: km(26.1) * L, color: '#ff4fd8', icon: '⚡' },
  { id: 'oken_tt', name: 'Klippkusten', kind: 'tt', a: km(16.3) * L, b: km(21.3) * L, color: '#3ff2e0', icon: '⏱' },
  { id: 'oken_klatt2', name: 'Faraos backe', kind: 'climb', a: km(10.5) * L, b: km(13.1) * L, color: '#ffb02e', icon: '⛰' },
] : GEOM === 'kust' ? [
  { id: 'kust_spurt', name: 'Hamnspurten', kind: 'sprint', a: 0.025 * L, b: 0.037 * L, color: '#3ddc84', icon: '⚡' },
  { id: 'kust_tt', name: 'Strand-TT 10 km', kind: 'tt', a: 0.07 * L, b: 0.07 * L + 10000, color: '#4fa8ff', icon: '⏱' },
  { id: 'kust_klatt', name: 'Fyrbacken', kind: 'climb', a: 0.42 * L, b: 0.5 * L, color: '#ff5a4f', icon: '⛰' },
] : [
  { id: 'spurt', name: 'Kyrkspurten', kind: 'sprint', a: 0.068 * L, b: 0.086 * L, color: '#3ddc84', icon: '⚡' },
  { id: 'sjo', name: 'Sjöleden', kind: 'tt', a: 0.13 * L, b: 0.35 * L, color: '#4fa8ff', icon: '⏱' },
  { id: 'varg', name: 'Vargberget', kind: 'climb', a: 0.415 * L, b: 0.565 * L, color: '#ff5a4f', icon: '⛰' },
];
// sjöar: centrum längs vägen (andel), sidoförskjutning (m, + = höger), halvaxlar längs/tvärs
export const LAKES = GEOM === 'oken' ? [
  { f: km(7.4), off: 140, ra: 230, rb: 110 },
] : GEOM === 'kust' ? [
  { f: 0.75, off: 650, ra: 600, rb: 300 },
] : [
  { f: 0.21, off: 330, ra: 1100, rb: 260 },
  { f: 0.29, off: -520, ra: 700, rb: 300 },
  { f: 0.865, off: 380, ra: 650, rb: 260 },
];
// djur och händelser (andel av varvet, sidoförskjutning)
export const MOOSE = GEOM === 'oken' ? [{ f: km(2.2), off: 30 }, { f: km(4.6), off: -34 }, { f: km(8.6), off: 28 }] : GEOM === 'kust' ? [{ f: 0.45, off: 16 }, { f: 0.57, off: -18 }] : [{ f: 0.385, off: 15 }, { f: 0.685, off: -17 }, { f: 0.79, off: 22 }];
export const COWS = GEOM === 'kust' ? [0.62, 0.92] : GEOM === 'oken' ? null : [0.77, 0.94];
// Ökenkusten: kanjonbron (vägens s) och klippkusten där havet möter branta klippor
export const CANYON_S = GEOM === 'oken' ? km(14.6) * L : -1;
export const CLIFF = GEOM === 'oken' ? [km(14.9), km(20.25)] : null;
export const PB_PREFIX = GEOM === 'fjall' ? '' : GEOM + ':';
for (const lk of LAKES) {
  const s = lk.f * L; const p = pos(s, lk.off); const [tx, tz] = tangent(s);
  lk.x = p.x; lk.z = p.z; lk.tx = tx; lk.tz = tz;
}
// havet (Kustvägen): allt utanför vägen inom en vinkelsektor
const SEA = HAS_SEA ? (() => {
  let cx = 0, cz = 0; for (let i = 0; i < NS; i++) { cx += PX[i]; cz += PZ[i]; } cx /= NS; cz /= NS;
  const NB = 720, rad = new Float32Array(NB).fill(0);
  const ang = (x, z) => ((Math.atan2(z - cz, x - cx) / (Math.PI * 2)) % 1 + 1) % 1;
  for (let i = 0; i < NS; i++) { const b = Math.floor(ang(PX[i], PZ[i]) * NB) % NB; rad[b] = Math.max(rad[b], Math.hypot(PX[i] - cx, PZ[i] - cz)); }
  for (let pass = 0; pass < 3; pass++) for (let b = 0; b < NB; b++) if (!rad[b]) rad[b] = Math.max(rad[(b + 1) % NB], rad[(b - 1 + NB) % NB]);
  // Ökenkusten: havet börjar före bron så att floden mynnar i det
  const [f0, f1] = GEOM === 'oken' ? [km(13.9), km(28.9)] : [0.06, 0.38]; const i0 = Math.floor(f0 * NS), i1 = Math.floor(f1 * NS);
  // klippkusten: havet börjar tätt intill vägen (brant stup) i stället för en lång strand
  const sharp = new Float32Array(NB);
  if (CLIFF) { for (let i = Math.floor(CLIFF[0] * NS); i < Math.floor(CLIFF[1] * NS); i++) sharp[Math.floor(ang(PX[i], PZ[i]) * NB) % NB] = 1;
    for (let pass = 0; pass < 4; pass++) { const t = sharp.slice(); for (let b = 0; b < NB; b++) sharp[b] = (t[(b + NB - 1) % NB] + t[b] * 2 + t[(b + 1) % NB]) / 4; } }
  return { cx, cz, NB, rad, ang, sharp, a0: ang(PX[i0], PZ[i0]), a1: ang(PX[i1], PZ[i1]) };
})() : null;
function seaDepth(x, z) {
  const S = SEA, a = S.ang(x, z);
  let span = (S.a1 - S.a0 + 1) % 1, rel = (a - S.a0 + 1) % 1;
  if (rel > span + 0.08 && rel < 1 - 0.08) return 0;
  const edge = rel <= span ? Math.min(rel, span - rel) : -Math.min(rel - span, 1 - rel);
  const w = smooth(-0.04, 0.03, edge);
  // mjuk övergång mellan vinkelfacken (annars blir kustlinjen tandad)
  const fb = a * S.NB - 0.5, b0 = ((Math.floor(fb) % S.NB) + S.NB) % S.NB, b1 = (b0 + 1) % S.NB, t = fb - Math.floor(fb);
  const r = Math.hypot(x - S.cx, z - S.cz), rr = S.rad[b0] + (S.rad[b1] - S.rad[b0]) * t;
  const sh = S.sharp[b0] + (S.sharp[b1] - S.sharp[b0]) * t;
  return w * smooth(rr + 50 - 18 * sh, rr + 300 - 225 * sh, r);
}
export function lakeDepth(x, z) { // 0 utanför, 1 mitt i
  let k = SEA ? seaDepth(x, z) : 0;
  for (const lk of LAKES) {
    const dx = x - lk.x, dz = z - lk.z;
    const u = (dx * lk.tx + dz * lk.tz) / lk.ra, v = (dx * -lk.tz + dz * lk.tx) / lk.rb;
    const r = Math.sqrt(u * u + v * v);
    if (r < 1.25) k = Math.max(k, 1 - smooth(0.7, 1.15, r));
  }
  return k;
}
export const WATER = 12;
export function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

// ---- närmaste vägpunkt (för terräng och utplacering) ----
const CELL = 100;
const grid = new Map();
for (let i = 0; i < NS; i += 2) {
  const k = Math.floor(PX[i] / CELL) + ',' + Math.floor(PZ[i] / CELL);
  if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i);
}
export function nearest(x, z, maxR = 3) {
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  let best = 1e18, bi = -1;
  for (let r = 0; r <= maxR; r++) {
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      const a = grid.get((cx + i) + ',' + (cz + j)); if (!a) continue;
      for (const n of a) { const d = (PX[n] - x) ** 2 + (PZ[n] - z) ** 2; if (d < best) { best = d; bi = n; } }
    }
    if (bi >= 0 && Math.sqrt(best) < r * CELL) break;
  }
  return bi < 0 ? { d: 1e9, i: -1 } : { d: Math.sqrt(best), i: bi };
}
export const BOUNDS = (() => {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < NS; i++) { x0 = Math.min(x0, PX[i]); x1 = Math.max(x1, PX[i]); z0 = Math.min(z0, PZ[i]); z1 = Math.max(z1, PZ[i]); }
  return { x0, x1, z0, z1 };
})();
