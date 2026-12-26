// Ökenkusten: sanddyner, en oas, pyramider och en kuststad med pastellhotell, skyskrapor, palmer och neon.
// Alla modeller är egna och påhittade (inga kopior av verkliga byggnader eller märken).
let H, THREE, R;
let _fp;
export function init(h) { H = h; THREE = h.THREE; R = h.R; _fp = new THREE.Vector3(); }

const C = hex => new THREE.Color(hex);
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const PASTEL = [0xf7b8c9, 0xa8e6cf, 0xfff0a8, 0xcbb8f0, 0xffc8a2, 0xa9d8f5, 0xf5f3ec, 0xffd6e5, 0xb5ead7, 0xf9e0b0];
const ACCENT = [0x3fd2c7, 0xff6fa8, 0x7a6cff, 0xffb347, 0x2fa8e0, 0xffffff, 0x58d68d];
const NEON = [0xff3fb4, 0x2ff3ff, 0xa04bff, 0x3dff8a, 0xffd23f, 0xff5a3d, 0x4f8bff];
const GLASS = [0xffffff, 0xd8f0ff, 0xc8ffe6, 0xffe2c0, 0xe8e8ff];
const NAMES = ['HOTEL KORALL', 'PALMA', 'OCEANO', 'SOLVIK', 'MARINA', 'AURORA', 'LAGUNEN', 'BLÅ VÅG'];
const NCOL = ['#ff4fd8', '#3ff2e0', '#ffd23f', '#a77bff', '#ff6b4a', '#4fa8ff', '#5dff9a', '#ff8fc8'];

// ---------- samlar trianglar (färg och ev. uv) i en geometri ----------
class GB {
  constructor(uv = false) { this.p = []; this.n = []; this.c = []; this.uv = uv ? [] : null; }
  add(geo, hex, m, uvf) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); if (m) g.applyMatrix4(m);
    const col = hex && hex.isColor ? hex : C(hex);
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    for (let i = 0; i < P.count; i++) {
      this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); this.c.push(col.r, col.g, col.b);
      if (this.uv) { if (uvf) { const t = uvf(i, U ? U.getX(i) : 0, U ? U.getY(i) : 0); this.uv.push(t[0], t[1]); } else this.uv.push(0.004, 0.004); }
    }
    g.dispose(); geo.dispose(); return this;
  }
  tri(a, b, c, col) {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    for (const v of [a, b, c]) { this.p.push(v.x, v.y, v.z); this.n.push(n.x, n.y, n.z); this.c.push(col.r, col.g, col.b); if (this.uv) this.uv.push(0.004, 0.004); }
  }
  vtx(p, n, c, u = 0.004, v = 0.004) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.c.push(c.r, c.g, c.b); if (this.uv) this.uv.push(u, v); }
  quad(a, b, c, d, col, want, uvs) { // a-b-c-d runt kanten; vänds så att normalen pekar mot want
    let n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize();
    let P = [a, b, c, d], U = uvs || [[0.004, 0.004], [0.004, 0.004], [0.004, 0.004], [0.004, 0.004]];
    if (want && n.dot(want) < 0) { P = [a, d, c, b]; U = [U[0], U[3], U[2], U[1]]; n.negate(); }
    for (const k of [0, 1, 2, 0, 2, 3]) this.vtx(P[k], n, col, U[k][0], U[k][1]);
  }
  get empty() { return !this.p.length; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere(); return g;
  }
}
function segGeo(a, b, r0, r1, n = 7) { // cylinder från a (radie r0) till b (radie r1)
  const d = new THREE.Vector3().subVectors(b, a), l = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, l, n, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), d.normalize()));
  const m = a.clone().add(b).multiplyScalar(0.5); g.translate(m.x, m.y, m.z); return g;
}
function boxAt(x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) { const g = new THREE.BoxGeometry(w, h, d); g.applyMatrix4(H.M4(0, 0, 0, rx, ry, rz)); g.translate(x, y + h / 2, z); return g; }
// lokal ram vid vägen: x längs vägen, +z vänd mot vägen (byggnadens framsida)
function frame(s, off, side, y) {
  const p = R.pos(s, off), [tx, tz] = R.tangent(s);
  const m = new THREE.Matrix4().makeBasis(v3(-side * tx, 0, -side * tz), v3(0, 1, 0), v3(side * tz, 0, -side * tx));
  m.setPosition(p.x, y ?? p.y, p.z); return m;
}
const at = (M, x, y, z) => M.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
const wrapS = s => ((s % R.L) + R.L) % R.L;
const OKF = k => k / 29.1, KM = k => OKF(k) * R.L; // km-punkter på Ökenkustens banskiss
const zoneK = s => R.zoneAt(s).kind;
const inCity = s => { const k = zoneK(s); return k === 'city' || k === 'beach'; };
const seaLeft = s => H.ZW.sea[Math.floor(wrapS(s) / R.STEP) % R.NS] > 0;
function footprint(M, w, d, minD) { // lägsta markhöjd under huset, eller null om det hamnar i vägen eller vattnet
  let ymin = 1e9;
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0], [0, 1], [0, -1]]) {
    _fp.set(a * w / 2, 0, b * d / 2).applyMatrix4(M); const nr = R.nearest(_fp.x, _fp.z, 7);
    if (nr.d < minD) return null;
    const y = H.terrainHeight(_fp.x, _fp.z, nr); if (y < R.WATER + 1.2) return null; ymin = Math.min(ymin, y);
  }
  return ymin;
}
function around(cx, cz, r0, r1, n, seed, minRoad = 9) {
  const r = R.rng(seed), out = []; let g = 0;
  while (out.length < n && g++ < n * 25) {
    const a = r() * 6.283, d = r0 + Math.pow(r(), 0.8) * (r1 - r0), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    const nr = R.nearest(x, z, 7); if (nr.d < minRoad) continue;
    const y = H.terrainHeight(x, z, nr); if (y < R.WATER + 0.6) continue; out.push([x, y, z, r(), nr.d]);
  }
  return out;
}
function instM(geo, mat, mats, shadow = true) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, mats.length)); m.count = mats.length;
  mats.forEach((a, i) => m.setMatrixAt(i, a)); m.castShadow = shadow && H.HQ; m.receiveShadow = true; return m;
}

// ---------- växter ----------
function palmGeo({ h = 9, lean = 0.2, fronds = 13, seed = 1, fruit = 'coco', crown = 1 } = {}) {
  const r = R.rng(seed), gb = new GB(), N = 10, RAD = 7, pts = [];
  for (let i = 0; i <= N; i++) { const t = i / N; pts.push(v3(lean * h * t * t, t * h, 0)); }
  const cA = C(0x8d6f4d), cB = C(0x5c4430);
  const rad = t => 0.24 * (1 - t * 0.3) + 0.2 * Math.max(0, 1 - t * 6);
  for (let i = 0; i < N; i++) {
    const a = pts[i], b = pts[i + 1], ra = rad(i / N), rb = rad((i + 1) / N);
    for (let k = 0; k < RAD; k++) {
      const t0 = k / RAD * 6.2832, t1 = (k + 1) / RAD * 6.2832, n0 = v3(Math.cos(t0), 0, Math.sin(t0)), n1 = v3(Math.cos(t1), 0, Math.sin(t1));
      const p00 = a.clone().addScaledVector(n0, ra), p01 = a.clone().addScaledVector(n1, ra), p10 = b.clone().addScaledVector(n0, rb), p11 = b.clone().addScaledVector(n1, rb);
      gb.vtx(p00, n0, cA); gb.vtx(p10, n0, cB); gb.vtx(p11, n1, cB); gb.vtx(p00, n0, cA); gb.vtx(p11, n1, cB); gb.vtx(p01, n1, cA);
    }
  }
  const top = pts[N], k = h / 9 * crown;
  gb.add(new THREE.SphereGeometry(0.36, 8, 6), 0x5d6a2c, H.M4(top.x, top.y - 0.15, top.z, 0, 0, 0, 1, 1.4, 1));
  for (let f = 0; f < fronds; f++) {
    const az = f / fronds * 6.2832 + r() * 0.45, young = f % 4 === 0;
    const el = young ? 0.85 + r() * 0.4 : -0.2 + r() * 0.8, Lf = (young ? 2.4 : 3.7 + r() * 1.5) * k;
    const dir = v3(Math.cos(az), 0, Math.sin(az)), side = v3(-Math.sin(az), 0, Math.cos(az));
    const old = el < 0.05 && !young, base = C(old ? 0x8a8338 : 0x355f22), tip = C(old ? 0xa8994e : 0x6c9a3a);
    const S = 9; let prev = null;
    for (let j = 0; j <= S; j++) {
      const t = j / S;
      const P = top.clone().addScaledVector(dir, Lf * t * Math.cos(el) + 0.2); P.y += Lf * (Math.sin(el) * t - 0.5 * t * t);
      const wd = 0.8 * k * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.04 + 0.03)), 0.7) * (j % 2 ? 1 : 0.58), drop = wd * 0.5;
      const Lp = P.clone().addScaledVector(side, wd), Rp = P.clone().addScaledVector(side, -wd); Lp.y -= drop; Rp.y -= drop;
      const col = base.clone().lerp(tip, t);
      if (prev) { gb.tri(prev.P, P, Lp, col); gb.tri(prev.P, Lp, prev.L, col); gb.tri(prev.P, prev.R, Rp, col); gb.tri(prev.P, Rp, P, col); }
      prev = { P, L: Lp, R: Rp };
    }
  }
  if (fruit === 'coco') for (let i = 0; i < 4; i++) { const a = i * 1.7; gb.add(new THREE.IcosahedronGeometry(0.17, 0), 0x5a4220, H.M4(top.x + Math.cos(a) * 0.32, top.y - 0.45, top.z + Math.sin(a) * 0.32)); }
  else for (let i = 0; i < 5; i++) { const a = i * 1.3 + 0.3; gb.add(new THREE.ConeGeometry(0.16, 0.55, 6), 0xa8561c, H.M4(top.x + Math.cos(a) * 0.38, top.y - 0.55, top.z + Math.sin(a) * 0.38, Math.PI)); }
  return gb.build();
}
let PALMS = null;
function palms() {
  if (PALMS) return PALMS;
  if (H.SC.ok) { // riktiga palmblad och fotad bark
    const p = H.SC.palm; return PALMS = { mat: H.SC.leafMat, scan: true, tall: p({ h: 12.5, lean: 0.07, seed: 4, fronds: 30, crown: 1.05 }), bent: p({ h: 9, lean: 0.26, seed: 3, fronds: 28, crown: 1 }), date: p({ h: 7, lean: 0.05, seed: 5, fronds: 34, crown: 1.15, thick: 1.5 }) };
  }
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  PALMS = { mat, tall: palmGeo({ h: 12.5, lean: 0.12, seed: 4, fronds: 15 }), bent: palmGeo({ h: 9, lean: 0.3, seed: 3 }), date: palmGeo({ h: 6.5, lean: 0.08, seed: 5, fruit: 'date', crown: 1.2 }) };
  return PALMS;
}
const leafTint = p => { const k = 0.9 + p[3] * 0.25; return new THREE.Color(k * (0.96 + ((p[3] * 7.1) % 1) * 0.14), k, k * (0.9 + ((p[3] * 3.7) % 1) * 0.1)); };
const palmTint = p => { const k = 0.86 + p[3] * 0.28; return new THREE.Color(k * (0.98 + ((p[3] * 7.1) % 1) * 0.06), k, k * 0.94); };
function cactusGeo(seed) { // pelarkaktus med räfflor, armar som böjer av uppåt och rundade toppar
  const r = R.rng(seed), gb = new GB(), RB = 11, hi = C(0x7c9a62), lo = C(0x3a5230), dry = C(0x9a8a62), hh = 3.6 + r() * 2.2;
  const tube = (pts, rad) => { // pts: mittlinje; räfflorna ligger i tvärsnittet
    const N = pts.length, M = RB * 2, rows = [];
    let ref = v3(0, 0, 1);
    for (let i = 0; i < N; i++) {
      const T = pts[Math.min(N - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize(), X = v3(0, 0, 0).crossVectors(ref, T).normalize(), Z = v3(0, 0, 0).crossVectors(T, X), row = [];
      for (let k = 0; k <= M; k++) { const a = k / M * Math.PI * 2, rib = k % 2 ? 0.8 : 1.06, d = X.clone().multiplyScalar(Math.cos(a)).addScaledVector(Z, Math.sin(a)), end = i > N - 5 ? T.clone().multiplyScalar((i - N + 5) * 0.32) : v3(0, 0, 0);
        const t = i / (N - 1); row.push({ p: pts[i].clone().addScaledVector(d, rad(t) * rib), n: d.clone().add(end).normalize(), c: (k % 2 ? lo : hi).clone().lerp(dry, Math.max(0, 0.55 - pts[i].y * 0.7)) }); }
      rows.push(row);
    }
    for (let i = 0; i < N - 1; i++) for (let k = 0; k < M; k++) { const A = rows[i][k], B = rows[i + 1][k], C2 = rows[i + 1][k + 1], D = rows[i][k + 1]; for (const q of [A, B, C2, A, C2, D]) gb.vtx(q.p, q.n, q.c); }
  };
  const cap = (R0, t0) => t => R0 * (0.86 + 0.14 * Math.sin(Math.min(1, t * 2.2) * 1.57)) * (t > t0 ? Math.sqrt(Math.max(0.0004, 1 - ((t - t0) / (1 - t0)) ** 2)) : 1);
  const line = [], n = 14; for (let i = 0; i <= n; i++) { const t = i / n; line.push(v3(Math.sin(t * 2 + seed) * 0.05, -0.2 + (i > n - 4 ? hh - (n - i) ** 2 * 0.045 : (hh - 0.4) * i / (n - 3)), 0)); }
  tube(line, cap(0.3, 0.8));
  for (const sx of [-1, 1]) {
    if (r() < 0.25) continue;
    const y = 1.3 + r() * 1.4, out = 0.62 + r() * 0.25, up = 0.9 + r() * 1.4, arm = [], zz = (r() - 0.5) * 0.4;
    for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; arm.push(v3(sx * (0.12 + Math.sin(a) * out), y + (1 - Math.cos(a)) * out * 0.7, zz * Math.sin(a))); }
    for (let i = 1; i <= 6; i++) arm.push(v3(sx * (0.12 + out), y + out * 0.7 + (i > 3 ? up - (6 - i) ** 2 * 0.035 : up * 0.8 * i / 3 * 0.85), zz));
    tube(arm, cap(0.17, 0.8));
  }
  return gb.build();
}
function shrubGeo(seed, dry) {
  const gb = new GB();
  gb.add(H.jitter(new THREE.IcosahedronGeometry(0.8, 1), 0.55, seed, false), dry ? 0x8c7548 : 0x6f7a3c, H.M4(0, 0.35, 0, 0, 0, 0, 1.3, 0.65, 1.2));
  gb.add(H.jitter(new THREE.IcosahedronGeometry(0.55, 1), 0.4, seed + 1, false), dry ? 0x9c8656 : 0x7f8a46, H.M4(0.6, 0.35, 0.2, 0, 0, 0, 1, 0.7, 1));
  return gb.build();
}
function rockGeo(seed) {
  const gb = new GB(), r = R.rng(seed);
  for (let i = 0; i < 3; i++) gb.add(H.jitter(new THREE.DodecahedronGeometry(1, 1), 0.35, seed + i * 7, false), [0xb07c52, 0xa06d47, 0xc08c5f][i], H.M4((r() - 0.5) * 0.8, 0.25 + i * 0.55, (r() - 0.5) * 0.8, 0, r() * 3, 0, 1.5 - i * 0.3, 0.55, 1.3 - i * 0.25));
  return gb.build();
}

// [från km, till km, sida (1 = höger), avstånd från vägen, höjdskala]
const WALLS = [[1.7, 2.3, 1, 34, 2.3], [3.05, 3.6, -1, 30, 2.4], [4.5, 5.5, 1, 32, 3], [5.0, 5.6, -1, 44, 2.6], [9.2, 9.9, -1, 34, 2.6], [10.2, 11.3, 1, 30, 2.8], [11.5, 12.1, -1, 36, 2.4], [15.4, 16.6, 1, 28, 3], [17.0, 18.3, 1, 26, 3.2], [18.7, 19.6, 1, 32, 2.6]];
// Öknen med fotoskannade buskar, kokerträd, stenar och klippor
function scannedDesert(world, hi, dry) {
  const SC = H.SC, r = R.rng(4711), rk = n => SC.rock(n), pick = (l, k, n) => l.filter((p, i) => i % n === k);
  const put = (key, h, pts, f, o = {}) => pts.length && world.instanced(SC.plant(key, h, o.planes || 3, o.sway ?? 0.35), SC.leafMat, pts, f, { tint: leafTint, shadow: o.shadow ?? false });
  const shr = world.scatterNear(hi ? 2600 : 1100, 6, 80, z => ({ desert: 0.9, pyramid: 0.7, canyon: 0.6, cliff: 0.6, oasis: 0.5, beach: 0.05, city: 0.04 })[z.kind] || 0, 64);
  const isDry = p => { const nr = R.nearest(p[0], p[2], 7); return nr.i >= 0 && dry(R.zoneAt(nr.i * R.STEP)); }, D1 = shr.filter(isDry), D2 = shr.filter(p => !isDry(p));
  put('rooiA', 0.95, pick(D1, 0, 5), p => 0.6 + p[3] * 0.9); put('rooiB', 1.1, pick(D1, 1, 5), p => 0.6 + p[3] * 0.8); put('searM', 1.7, pick(D1, 2, 5), p => 0.55 + p[3] * 0.8, { shadow: true });
  put('grassC', 0.75, pick(D1, 3, 5), p => 0.6 + p[3] * 0.8); put('searL', 2.1, pick(D1, 4, 5), p => 0.5 + p[3] * 0.8, { shadow: true });
  put('othA', 1.7, pick(D2, 0, 2), p => 0.6 + p[3] * 0.7, { shadow: true }); put('othg', 0.8, pick(D2, 1, 2), p => 0.7 + p[3] * 0.7);
  const q = world.scatter(hi ? 260 : 120, (z, d, y, r) => dry(z) && d > 11 && d < 260 && r() < 0.8, 163);
  put('quiver1', 5.2, pick(q, 0, 2), p => 0.75 + p[3] * 0.5, { shadow: true, sway: 0.06 }); put('quiver2', 3.2, pick(q, 1, 2), p => 0.75 + p[3] * 0.5, { shadow: true, sway: 0.04 });
  // stenar: småsten och block vid vägen, stora block längre ut, klipphällar i grupper
  const sink = (l, k) => l.map(p => [p[0], p[1] - k * (0.5 + p[3]), p[2], p[3], p[4]]), red = p => { const k = 0.92 + ((p[3] * 5.3) % 1) * 0.22; return new THREE.Color(k * 1.36, k * 1.13, k * 0.95); }; // sandsten, varmare än fotot
  const rocks = world.scatter(hi ? 1500 : 700, (z, d, y, r) => dry(z) && d > 7 && r() < 0.95, 65), kinds = ['boulder_02', 'boulder_03', 'boulder_04', 'boulder_05', 'boulder_06', 'rock_face_01'];
  kinds.forEach((n, k) => world.instanced(rk(n), SC.rockMat, sink(pick(rocks, k, 6), 0.08), p => [0.9, 0.7, 0.7, 1.2, 1.5, 0.5][k] * (0.35 + Math.pow((p[3] * 9.7) % 1, 2) * 2.6 * H.smooth(8, 45, p[4])), { tint: red }));
  const out = [], P = v3(0, 0, 0); // hällar: en stor klippa med några block runt om
  for (let s = 0; s < R.L; s += 105) {
    if (!dry(R.zoneAt(s)) || r() < 0.25 || (H.CAN && Math.abs(s - H.CAN.s) < 420)) continue; const side = r() < 0.5 ? -1 : 1, off = side * (26 + Math.pow(r(), 1.5) * 150);
    R.pos(s + r() * 60, off, P); const nr = R.nearest(P.x, P.z, 7); if (nr.d < 24) continue; const y = H.terrainHeight(P.x, P.z, nr); if (y < R.WATER + 2) continue;
    out.push([P.x, y - 1.2, P.z, r(), nr.d]);
  }
  world.instanced(rk('cliff_02'), SC.rockMat, pick(out, 0, 2), p => 0.75 + H.smooth(24, 120, p[4]) * (0.6 + p[3] * 1.2), { tint: red });
  world.instanced(rk('cliff_01'), SC.rockMat, pick(out, 1, 2), p => 0.9 + H.smooth(24, 120, p[4]) * (1 + p[3] * 1.8), { tint: red });
  const around2 = []; for (const o of out) for (let i = 0; i < 5; i++) { const a = r() * 6.283, d = 5 + r() * 14, x = o[0] + Math.cos(a) * d, z = o[2] + Math.sin(a) * d, nr = R.nearest(x, z, 7); if (nr.d < 11) continue; around2.push([x, H.terrainHeight(x, z, nr) - 0.25, z, r(), nr.d]); }
  ['boulder_03', 'boulder_04', 'boulder_06'].forEach((n, k) => world.instanced(rk(n), SC.rockMat, pick(around2, k, 3), p => (k === 2 ? 1.8 : 0.8) * (0.5 + p[3] * 1.3), { tint: red }));
  // klippväggar av röd sandsten längs vägen: skannade block sida vid sida i tre rader, med rasbrant framför
  const wall = [[], []], foot = [], big = [], km = k => k / 29.1 * R.L;
  for (const [a, b, side, o0, hgt] of WALLS) {
    const len = km(b) - km(a), n = Math.round(len / 24);
    for (let i = 0; i <= n; i++) for (let row = 0; row < 3; row++) {
      const t = (i + (row % 2) * 0.5) / n, env = H.smooth(0, 0.2, t) * H.smooth(1, 0.8, t), s = km(a) + t * len; if (t > 1 || (row && env < 0.25)) continue;
      const off = side * (o0 + 10 * Math.sin(s * 0.021) + 7 * Math.sin(s * 0.057 + 1) + row * 17 + (1 - env) * 22 + r() * 5); R.pos(s, off, P);
      const nr = R.nearest(P.x, P.z, 7); if (nr.d < o0 * 0.6) continue; const y = H.terrainHeight(P.x, P.z, nr); if (y < R.WATER + 2) continue;
      const Q = R.pos(s, 0), sc = hgt * (0.45 + 0.55 * env) * (0.8 + r() * 0.45) * (1 + row * 0.42);
      wall[(i + row) % 3 ? 0 : 1].push([P.x, y - sc * (1.1 + 1.6 * (1 - env)), P.z, r(), nr.d, Math.atan2(Q.x - P.x, Q.z - P.z) + (r() - 0.5) * 0.5, sc]);
      if (!row) for (let k = 0; k < 3; k++) { const d = side * (Math.abs(off) - 5 - r() * 13), S = s + (r() - 0.5) * 24; R.pos(S, d, P); const n2 = R.nearest(P.x, P.z, 7); if (n2.d > 10) foot.push([P.x, H.terrainHeight(P.x, P.z, n2) - 0.35, P.z, r(), n2.d]); }
    }
  }
  // klippan med de uthuggna jättarna: skannad sandsten i våningar bakom och bredvid huvudena, med stora block vid foten
  { const p0 = R.pos(km(8.45), 400), y0 = H.terrainHeight(p0.x, p0.z) - 6, q = R.pos(km(7.95), 0), yaw = Math.atan2(q.x - p0.x, q.z - p0.z), c = Math.cos(yaw), sn = Math.sin(yaw), put2 = (l, x, y, z, sc, j) => l.push([p0.x + x * c + z * sn, y0 + y, p0.z - x * sn + z * c, r(), 400, yaw + j, sc]);
    for (let row = 0; row < 4; row++) for (let x = -205 + row * 14; x <= 205 - row * 14; x += 34) { const nearHead = Math.abs(Math.abs(x) - 45) < 34, sc = 3.6 + r() * 1.3; put2(wall[row % 2], x + (r() - 0.5) * 10, -6 + row * 23 + r() * 5, (nearHead ? -20 : -12) - row * 3 - Math.max(0, Math.abs(x) - 110) * 0.32, row % 2 ? sc * 0.9 : sc, (r() - 0.5) * 0.45); }
    for (let k = 0; k < 46; k++) { const x = -200 + r() * 400, z = 14 + r() * 46, X = p0.x + x * c + z * sn, Z = p0.z - x * sn + z * c; big.push([X, H.terrainHeight(X, Z) - 1.4, Z, r(), 400]); }
  }
  ['boulder_03', 'boulder_04', 'boulder_06'].forEach((n, k) => world.instanced(rk(n), SC.rockMat, pick(big, k, 3), p => (k === 2 ? 14 : 4.6) * (0.45 + p[3] * p[3] * 1.5), { tint: red }));
  const wo = { yaw: p => p[5], tint: red };
  world.instanced(rk('cliff_02'), SC.rockMat, wall[0], p => p[6], { ...wo, scale3: (p, k) => [k * 0.95, k * (0.95 + p[3] * 0.5), k] });
  world.instanced(rk('cliff_01'), SC.rockMat, wall[1], p => p[6] * 1.9, { ...wo, scale3: (p, k) => [k * 1.1, k * (0.8 + p[3] * 0.4), k] });
  ['boulder_03', 'boulder_04', 'boulder_06', 'boulder_02'].forEach((n, k) => world.instanced(rk(n), SC.rockMat, pick(foot, k, 4), p => (k === 2 ? 2 : 0.9) * (0.4 + Math.pow(p[3], 2) * 2.2), { tint: red }));
  // stora klippformationer långt ut i öknen
  const far = [], rf = R.rng(812), B = R.BOUNDS;
  for (let i = 0; i < (hi ? 900 : 400); i++) {
    const x = B.x0 - 1500 + rf() * (B.x1 - B.x0 + 3000), z = B.z0 - 1500 + rf() * (B.z1 - B.z0 + 3000);
    const nr = R.nearest(x, z, 8); if (nr.d < 330 || (nr.i >= 0 && H.ZW.d[nr.i] < 0.25)) continue;
    const y = H.terrainHeight(x, z, nr); if (y < R.WATER + 1) continue; far.push([x, y - 3, z, rf(), nr.d]);
  }
  ['cliff_02', 'cliff_01'].forEach((n, k) => world.instanced(rk(n), SC.rockMat, pick(far, k, 2), p => (k ? 3 : 1.8) * (1 + p[3] * 2.4), { shadow: false, tint: red }));
}

export function flora(world) {
  const hi = world.quality === 'high', P = palms(), lk = R.LAKES[0];
  const oas = around(lk.x, lk.z, 20, 440, hi ? 560 : 260, 61);
  world.instanced(P.date, P.mat, oas.filter((p, i) => i % 2 === 0), p => 0.85 + p[3] * 0.5, { tint: P.scan ? leafTint : palmTint });
  world.instanced(P.tall, P.mat, oas.filter((p, i) => i % 4 === 1), p => 0.75 + p[3] * 0.4, { tint: P.scan ? leafTint : palmTint });
  world.instanced(P.bent, P.mat, oas.filter((p, i) => i % 4 === 3), p => 0.8 + p[3] * 0.4, { tint: P.scan ? leafTint : palmTint });
  const cityP = world.scatter(hi ? 650 : 300, (z, d, y, r) => (z.kind === 'city' || z.kind === 'beach') && d > 14 && d < 300 && r() < 0.7, 62);
  world.instanced(P.bent, P.mat, cityP, p => 0.8 + p[3] * 0.45, { tint: P.scan ? leafTint : palmTint });
  const dry = (z) => z.kind === 'desert' || z.kind === 'pyramid' || z.kind === 'canyon' || z.kind === 'cliff';
  const cac = world.scatter(hi ? 420 : 200, (z, d, y, r) => dry(z) && r() < 0.85, 63);
  [cactusGeo(7), cactusGeo(8)].forEach((g, i) => world.instanced(g, H.lambertVC, cac.filter((p, j) => j % 2 === i), p => 0.7 + p[3] * 0.6, { tint: palmTint }));
  if (H.SC.ok) scannedDesert(world, hi, dry); else {
  const shr = world.scatterNear(hi ? 2400 : 1000, 6, 70, z => ({ desert: 0.9, pyramid: 0.7, canyon: 0.5, cliff: 0.45, oasis: 0.6, beach: 0.06, city: 0.05 })[z.kind] || 0, 64);
  world.instanced(shrubGeo(91, true), H.lambertVC, shr.filter((p, i) => i % 3), p => 0.5 + p[3] * 0.9, { tint: palmTint, shadow: false });
  world.instanced(shrubGeo(93, false), H.lambertVC, shr.filter((p, i) => !(i % 3)), p => 0.5 + p[3] * 0.8, { tint: palmTint, shadow: false });
  const rocks = world.scatter(hi ? 900 : 450, (z, d, y, r) => dry(z) && r() < 0.9, 65);
  // stora block bara en bit från vägen
  world.instanced(rockGeo(11), H.lambertVC, rocks.filter((p, i) => i % 2), p => 0.6 + Math.pow(p[3], 2) * 4 * H.smooth(12, 70, p[4]), { tint: palmTint });
  world.instanced(rockGeo(23), H.lambertVC, rocks.filter((p, i) => !(i % 2)), p => 0.6 + Math.pow(p[3], 2) * 3 * H.smooth(12, 70, p[4]), { tint: palmTint });
  // stora klippformationer långt ut i öknen
  const far = [], rf = R.rng(812), B = R.BOUNDS;
  for (let i = 0; i < (hi ? 1400 : 600); i++) {
    const x = B.x0 - 1500 + rf() * (B.x1 - B.x0 + 3000), z = B.z0 - 1500 + rf() * (B.z1 - B.z0 + 3000);
    const nr = R.nearest(x, z, 8); if (nr.d < 350 || (nr.i >= 0 && H.ZW.d[nr.i] < 0.25)) continue;
    const y = H.terrainHeight(x, z, nr); if (y < R.WATER + 1) continue; far.push([x, y - 1, z, rf()]);
  }
  world.instanced(rockGeo(37), H.lambertVC, far, p => 3 + p[3] * 9, { shadow: false, tint: palmTint });
  }
  tumbleweeds(world);
}
function tumbleweeds(world) {
  const geo = H.jitter(new THREE.IcosahedronGeometry(0.55, 1), 0.25, 5, false);
  const solid = new THREE.MeshLambertMaterial({ color: 0x8a6a40 }), wire = new THREE.MeshLambertMaterial({ color: 0xa88654, wireframe: true });
  const list = [0, 1].map(() => { const g = new THREE.Group(); g.add(new THREE.Mesh(geo, solid)); const w = new THREE.Mesh(geo, wire); w.scale.setScalar(1.35); g.add(w); g.visible = false; world.scene.add(g); return { g, on: false, s: 0, u: 0, dir: 1 }; });
  const r = R.rng(99);
  world.anim.push((t, dt) => {
    dt = dt || 0; const ps = world._ps || 0;
    for (const T of list) {
      if (!T.on) { if (zoneK(ps + 60) === 'desert' && r() < dt * 0.04) { T.on = true; T.s = ps + 40 + r() * 40; T.dir = r() < 0.5 ? -1 : 1; T.u = -36; T.g.visible = true; } continue; }
      T.u += dt * (4 + Math.sin(t) * 0.8); const p = R.pos(T.s + T.u * 0.25, T.dir * T.u); const y = H.terrainHeight(p.x, p.z);
      T.g.position.set(p.x, y + 0.6 + Math.abs(Math.sin(T.u * 0.9)) * 0.5, p.z); T.g.rotation.x += dt * 5; T.g.rotation.z += dt * 2;
      if (T.u > 36) { T.on = false; T.g.visible = false; }
    }
  });
}

// ---------- texturer ----------
const FC = 128, FN = 8; // rutor i fasadbilden: 8 × 8 fönster à 128 px
let GLD = [0, 0], GLL = [0, 0]; // uv mitt i en ruta som är mörk respektive tänd på natten (till räcken och skyltfönster)
// Alfakanalen säger vad som är vägg (255, får husets färg) och vad som är fönster (128, behåller sin färg och speglar).
function facadeTex() {
  const cell = FC, N = FN, W = cell * N, rr = R.rng(4711), lit = [], lit2 = [];
  for (let i = 0; i < N * N; i++) { lit.push(rr()); lit2.push(rr()); }
  const px = (cx, cy, x, y) => [(cx * cell + x) / W, 1 - (cy * cell + y) / W], iD = lit.findIndex(v => v > 0.6), iL = lit.findIndex(v => v < 0.4);
  GLD = px(iD % N, Math.floor(iD / N), 30, 62); GLL = px(iL % N, Math.floor(iL / N), 88, 62);
  const grain = H.canvasTex(256, 256, g => { const im = g.createImageData(256, 256); for (let i = 0; i < 65536; i++) { const x = i % 256, y = i >> 8, v = 255 * (0.9 + H.tfbm(x / 32, y / 32, 8, 4) * 0.1 + (H.hash2(x, y) - 0.5) * 0.04); im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; } g.putImageData(im, 0, 0); }).image;
  const withMask = (g, mask) => { const c = document.createElement('canvas'); c.width = c.height = W; const m = c.getContext('2d', { willReadFrequently: true }); m.fillStyle = '#fff'; m.fillRect(0, 0, W, W); m.fillStyle = '#000'; mask(m);
    const im = g.getImageData(0, 0, W, W), md = m.getImageData(0, 0, W, W).data; for (let i = 0; i < W * W; i++) im.data[i * 4 + 3] = 128 + (md[i * 4] >> 1); g.putImageData(im, 0, 0); };
  const each = f => { for (let cy = 0; cy < N; cy++) for (let cx = 0; cx < N; cx++) f(cx * cell, cy * cell, cy * N + cx); };
  const pane = (g, x, y, w, h, t, q) => { // en ruta: mörkt rum, gardiner eller persienn, spegling och skugga från smygen
    const gr = g.createLinearGradient(0, y, 0, y + h), k = 0.85 + t * 0.3, c = (r, gg, b) => `rgb(${r * k | 0},${gg * k | 0},${b * k | 0})`; gr.addColorStop(0, c(92, 112, 124)); gr.addColorStop(0.55, c(66, 86, 98)); gr.addColorStop(1, c(48, 62, 72)); g.fillStyle = gr; g.fillRect(x, y, w, h);
    if (q < 0.55) { const cw = w * (0.16 + q * 0.5); for (const [a, d] of [[x, cw], [x + w - cw * 0.7, cw * 0.7]]) for (let i = 0; i < d; i += 3) { const v = 178 + Math.sin(i * 1.1) * 26 | 0; g.fillStyle = `rgba(${v},${v - 5},${v - 18},0.72)`; g.fillRect(a + i, y, 3, h); } }
    else if (q > 0.86) for (let i = 0; i < h * 0.55; i += 4) { g.fillStyle = 'rgba(196,192,180,0.8)'; g.fillRect(x, y + i, w, 2.6); }
    const sh = g.createLinearGradient(0, y, 0, y + 12); sh.addColorStop(0, 'rgba(0,0,0,0.6)'); sh.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = sh; g.fillRect(x, y, w, 12);
  };
  const HW = [18, 34, 92, 72], TW = [5, 2, 118, 98];
  const hotel = H.canvasTex(W, W, g => {
    g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, W, W); g.globalCompositeOperation = 'multiply'; for (let i = 0; i < 16; i++) g.drawImage(grain, (i % 4) * 256, (i >> 2) * 256); g.globalCompositeOperation = 'source-over';
    each((x0, y0, i) => {
      const [wx, wy, ww, wh] = HW, x = x0 + wx, y = y0 + wy;
      g.fillStyle = 'rgba(0,0,0,0.10)'; g.fillRect(x0, y0 + 20, cell, 3); g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(x0, y0 + 17, cell, 3);
      g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x - 5, y + wh + 9, ww + 14, 5); g.fillRect(x + ww + 5, y - 2, 4, wh + 12); // skugga av karmen
      g.fillStyle = '#eceae4'; g.fillRect(x - 5, y - 5, ww + 10, wh + 10); g.fillStyle = '#fbfaf6'; g.fillRect(x - 8, y + wh + 4, ww + 16, 6);
      pane(g, x, y, ww / 2 - 2, wh, lit2[i], lit2[(i * 7 + 3) % 64]); pane(g, x + ww / 2 + 2, y, ww / 2 - 2, wh, lit2[i], lit2[(i * 7 + 3) % 64]);
    });
    withMask(g, m => each((x0, y0) => m.fillRect(x0 + HW[0] - 5, y0 + HW[1] - 5, HW[2] + 10, HW[3] + 10)));
  });
  const glow = (cols, th, src, [wx, wy, ww, wh]) => H.canvasTex(W / 2, W / 2, g => { g.scale(0.5, 0.5); g.fillStyle = '#000'; g.fillRect(0, 0, W, W);
    each((x0, y0, i) => { const v = src[i]; if (v > th) return; g.fillStyle = cols[Math.floor(v * 11) % cols.length]; g.fillRect(x0 + wx, y0 + wy, ww, wh); const gr = g.createLinearGradient(0, y0 + wy, 0, y0 + wy + wh); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.5)'); g.fillStyle = gr; g.fillRect(x0 + wx, y0 + wy, ww, wh); g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x0 + wx, y0 + wy, ww * (0.12 + ((v * 37) % 1) * 0.3), wh); g.fillStyle = '#000'; g.fillRect(x0 + wx + ww / 2 - 2, y0 + wy, 4, wh); }); });
  const hotelE = glow(['#ffd59a', '#ffc9a8', '#fff1cf', '#ffe0b0', '#d6ecff'], 0.45, lit, HW), towerE = glow(['#ffe2b4', '#d4e4ff', '#ffeccb'], 0.36, lit, TW);
  const tower = H.canvasTex(W, W, g => {
    g.fillStyle = '#e4e4e0'; g.fillRect(0, 0, W, W);
    each((x0, y0, i) => {
      const [wx, wy, ww, wh] = TW; pane(g, x0 + wx, y0 + wy, ww, wh, lit2[i], lit2[(i * 5 + 9) % 64]); g.fillStyle = '#8d969d'; g.fillRect(x0 + cell / 2 - 1.5, y0 + wy, 3, wh);
      g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(x0, y0 + 100, cell, 5); g.fillRect(x0 + 123, y0, 2, cell); g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(x0, y0 + 112, cell, 16);
    });
    withMask(g, m => each((x0, y0) => m.fillRect(x0 + TW[0], y0 + TW[1], TW[2], TW[3])));
  });
  return { hotel, hotelE, tower, towerE };
}
// Väggen får husets färg, rutorna behåller sin och speglar himlen.
function glassy(m, key, tintGlass) {
  const f = m.onBeforeCompile, std = !!m.isMeshStandardMaterial;
  m.onBeforeCompile = (sh, r) => {
    if (f) f.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `float wall = clamp(diffuseColor.a * 2.0 - 1.0, 0.0, 1.0), glz = (1.0 - wall) * smoothstep(0.62, 0.3, dot(diffuseColor.rgb, vec3(0.3333)));
        diffuseColor.a = 1.0; diffuseColor.rgb *= mix(mix(vec3(1.0), vColor, ${tintGlass.toFixed(2)}), vColor, wall);`);
    if (std) sh.fragmentShader = sh.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.07, glz); metalnessFactor = mix(metalnessFactor, 0.72, glz); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 2.1 + 0.05, glz);');
  };
  m.customProgramCacheKey = () => key; m.userData.keepMat = true; return m;
}
// Samma som GB, men uppdelad i rutor på 300 m så att bara det som syns ritas.
class CGB {
  constructor() { this.m = new Map(); }
  at(M) { const k = Math.floor(M.elements[12] / 300) + ',' + Math.floor(M.elements[14] / 300); let g = this.m.get(k); if (!g) this.m.set(k, g = new GB(true)); return g; }
  add(geo, col, M, uvf) { this.at(M).add(geo, col, M, uvf); return this; }
}
let SA = null;
function signAtlas() {
  if (SA) return SA; const ws = [];
  const tex = H.canvasTex(1024, 1024, g => {
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 80px "Trebuchet MS", system-ui, sans-serif';
    NAMES.forEach((n, i) => {
      const y = i * 128 + 64; ws.push(Math.min(1000, g.measureText(n).width + 60));
      g.shadowColor = NCOL[i]; g.shadowBlur = 24; g.fillStyle = NCOL[i]; g.fillText(n, 512, y); g.shadowBlur = 8; g.fillText(n, 512, y);
      g.shadowBlur = 0; g.lineWidth = 2.5; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.strokeText(n, 512, y);
    });
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; SA = { tex, ws }; return SA;
}
function signQuad(gb, M, x, y, z, hq, i) {
  const wq = hq * SA.ws[i] / 128, u0 = 0.5 - SA.ws[i] / 2048, u1 = 0.5 + SA.ws[i] / 2048, v0 = 1 - (i + 1) / 8, v1 = 1 - i / 8;
  const g = new THREE.PlaneGeometry(wq, hq); g.translate(x, y, z);
  gb.add(g, 0xffffff, M, (k, u, v) => [u0 + u * (u1 - u0), v0 + v * (v1 - v0)]); return wq;
}
function stoneTex() { // kalkstensblock i skift för pyramiderna
  const W = 512, rows = 8, rh = W / rows, r = R.rng(2024), lay = [];
  for (let y = 0; y < rows; y++) { const xs = [0]; let x = r() * 40; while (x < W) { xs.push(x); x += 52 + r() * 46; } xs.push(W); lay.push(xs.map(v => Math.min(W, v))); }
  const edge = (px, py) => { const row = Math.min(rows - 1, Math.floor(py / rh)), fy = py - row * rh; const xs = lay[row]; let dx = 1e9; for (const x of xs) dx = Math.min(dx, Math.abs(px - x)); return [Math.min(fy, rh - fy), dx, row]; };
  const map = H.canvasTex(W, W, g => {
    const img = g.createImageData(W, W);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const [ey, ex, row] = edge(x, y); const xs = lay[row]; let bi = 0; while (bi < xs.length - 1 && xs[bi + 1] <= x) bi++;
      const bv = H.hash2(bi * 7 + row * 131, row) - 0.5, n = H.tfbm(x / 24, y / 24, 21, 3) - 0.5, grain = H.hash2(x, y) - 0.5;
      let k = 1 + bv * 0.16 + n * 0.22 + grain * 0.08;
      const fy = y - row * rh; k *= 0.82 + 0.26 * Math.min(1, fy / (rh * 0.5)); // ljusare överkant, mörkare underkant
      if (ey < 2.5 || ex < 2) k *= 0.55;
      const i = (y * W + x) * 4; img.data[i] = Math.min(255, 206 * k); img.data[i + 1] = Math.min(255, 173 * k); img.data[i + 2] = Math.min(255, 124 * k); img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
  const nor = H.HQ ? H.normalTex(256, 256, (x, y) => { const [ey, ex] = edge(x * 2, y * 2); const fy = (y * 2) % rh; return Math.min(1, Math.min(ey, ex) / 6) * 0.6 + (1 - fy / rh) * 0.5 + H.tnoise(x / 8, y / 8, 32) * 0.15; }, 2.4) : null;
  return { map, nor };
}
function sandSign(lines, bg = '#1e6fb8') { return H.textTexture(lines, { w: 512, h: 256, bg, font: 'bold 66px system-ui', border: '#ffffff' }); }

// ---------- trottoarer i staden ----------
export function sidewalks(world) {
  const tex = H.canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#d6cfc2'; g.fillRect(0, 0, w, h); const r = R.rng(5);
    for (let i = 0; i < 3000; i++) { const v = 180 + r() * 60 | 0; g.fillStyle = `rgba(${v},${v - 4},${v - 12},0.5)`; g.fillRect(r() * w, r() * h, 2, 2); }
    g.fillStyle = '#ada597'; for (let k = 0; k <= 4; k++) { g.fillRect(0, k * 64 - 1, w, 2); } g.fillRect(0, 0, 2, h); g.fillRect(w / 2 - 1, 0, 2, h);
  });
  const gb = new GB(true), top = C(0xffffff), curb = C(0xc9c3b8), up = v3(0, 1, 0);
  for (const side of [-1, 1]) for (let i = 0; i < R.NS; i++) {
    const s = i * R.STEP; if (!inCity(s) || !inCity(s + R.STEP)) continue;
    const a0 = R.pos(s, side * 4.7), a1 = R.pos(s, side * 8.2), b0 = R.pos(s + R.STEP, side * 4.7), b1 = R.pos(s + R.STEP, side * 8.2);
    const lift = (p, h) => v3(p.x, p.y + h, p.z), out = v3(a1.x - a0.x, 0, a1.z - a0.z).normalize();
    const v0 = s / 2, v1 = (s + R.STEP) / 2;
    gb.quad(lift(a0, 0.16), lift(a1, 0.16), lift(b1, 0.16), lift(b0, 0.16), top, up, [[0, v0], [1.7, v0], [1.7, v1], [0, v1]]);
    const cu = [[v0, 0.01], [v0, 0.08], [v1, 0.08], [v1, 0.01]]; // kantsten: egna uv så att materialet inte blir en enda färgprick
    gb.quad(lift(a0, 0.03), lift(a0, 0.16), lift(b0, 0.16), lift(b0, 0.03), curb, out.clone().negate(), cu);
    gb.quad(lift(a1, -0.6), lift(a1, 0.16), lift(b1, 0.16), lift(b1, -0.6), curb, out, cu);
  }
  // i läget Hög: riktiga betongplattor (uv 1 ≈ 2 m)
  const mat = H.HQ ? H.MT.uvMat(new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.9 }), H.MT.L.paving, new THREE.Vector2(2.06, 2), { fadeMap: 1 }) : new THREE.MeshLambertMaterial({ map: tex, vertexColors: true });
  const m = new THREE.Mesh(gb.build(), mat); m.receiveShadow = true; m.userData.keepMat = true; world.scene.add(m);
}

// ---------- staden: hotell, skyskrapor, palmallé, lyktor, bilar och strand ----------
export function city(world) {
  const hi = world.quality === 'high', r = R.rng(1301), sc = world.scene, pick = a => a[Math.floor(r() * a.length)];
  const TX = facadeTex(); signAtlas();
  const gH = new CGB(), gT = new CGB(), gN = new GB(), gS = new GB(true), gB = new GB(), gR = new GB(), gW = new GB(true);
  const T_H = [32, 27.2], T_T = [24, 28.8];
  const boxU = (gb, M, x, y, z, w, h, d, col, T, ou = 0, ov = 0) => gb.add(boxAt(x, y, z, w, h, d), col, M, T ? (i, u, v) => { const f = Math.floor(i / 6); if (f === 2 || f === 3) return [0.004, 0.004]; return [u * (f < 2 ? d : w) / T[0] + ou, v * h / T[1] + ov]; } : null);
  const boxN = (M, x, y, z, w, h, d, col) => gN.add(boxAt(x, y, z, w, h, d), col, M);
  const wh = C(0xf4f1ea), glD = () => GLD, glL = () => GLL, cream = C(0xf6efe2);
  const glass = (gb, M, x, y, z, w, h, d, on) => gb.add(boxAt(x, y, z, w, h, d), 0xffffff, M, on ? glL : glD);
  // våningsvisa balkonger: platta, räcke av glas eller puts, och skiljeväggar mellan rummen
  function balconies(gb, M, w, d, fl, f0, fh, style, col) {
    const D = 1.3, W = w * 0.96, n = Math.max(2, Math.round(W / 8));
    for (let f = f0; f < fl; f++) {
      const y = f * fh; boxU(gb, M, 0, y - 0.12, d / 2 + D / 2, W, 0.2, D, wh);
      if (style === 0) { glass(gb, M, 0, y + 0.12, d / 2 + D - 0.04, W, 0.88, 0.04); boxU(gb, M, 0, y + 1.0, d / 2 + D - 0.04, W, 0.06, 0.08, wh); }
      else boxU(gb, M, 0, y + 0.08, d / 2 + D - 0.05, W, 0.72, 0.1, style === 1 ? wh : col);
      for (let k = 0; k <= n; k++) boxU(gb, M, -W / 2 + k * W / n, y + 0.08, d / 2 + D / 2, 0.14, k % n ? fh - 0.4 : 0.95, D * 0.92, wh);
    }
  }
  function hotel(s, side, front, w, d, fl, sign, shops) {
    const off = side * (front + d / 2), M = frame(s, off, side, 0);
    const y = footprint(M, w + 2, d + 2, 11); if (y == null) return false; M.elements[13] = y - 0.6;
    const h = fl * 3.4, col = C(pick(PASTEL)).lerp(cream, 0.28 + r() * 0.3), acc = C(pick(ACCENT)), ou = Math.floor(r() * 8) / 8, ov = Math.floor(r() * 8) / 8, neon = C(pick(NEON));
    boxU(gH, M, 0, 0, 0, w, h, d, col, T_H, ou, ov);
    boxU(gH, M, 0, h, 0, w + 0.6, 0.9, d + 0.6, wh);
    const bs = r();
    if (shops && bs < 0.62) balconies(gH, M, w, d, fl, 1, 3.4, bs < 0.28 ? 0 : bs < 0.45 ? 1 : 2, col);
    else for (let f = 1; f < fl; f++) boxU(gH, M, 0, f * 3.4 - 0.62, d / 2 + 0.4, w * 0.985, 0.16, 0.8, wh);
    if (shops) { // skyltfönster och markiser i gatuplan
      const W = w * 0.94; glass(gH, M, 0, 0.95, d / 2 + 0.05, W, 2.0, 0.16, true); boxU(gH, M, 0, 0.55, d / 2 + 0.06, W, 0.4, 0.22, wh);
      for (let k = 0, n = Math.round(W / 2.6); k <= n; k++) boxU(gH, M, -W / 2 + k * W / n, 0.6, d / 2 + 0.1, 0.12, 2.4, 0.2, wh);
      const n = Math.round(W / 0.9), hue = acc.clone().lerp(C(0x7a6a5a), 0.15); if (r() < 0.75) for (let k = 0; k < n; k++) { if (Math.floor(k / 8) % 3 === 2) continue; gH.add(boxAt(0, 0, 0, W / n, 0.05, 1.5, 0.42), k % 2 ? hue : cream, at(M, -W / 2 + (k + 0.5) * W / n, 2.72, d / 2 + 1.55)); }
    }
    boxU(gH, M, 0, 3.0, d / 2 + 1.5, Math.min(w * 0.5, 10), 0.16, 3.0, acc);
    boxN(M, 0, h + 0.45, d / 2 + 0.32, w + 0.5, 0.14, 0.14, neon);
    const n2 = C(pick(NEON)), wash = (x, y, W, Hh, z, c) => { const g = new THREE.PlaneGeometry(W, Hh); g.translate(x, y, z); gW.add(g, c, M, (i, u, v) => [u, v]); };
    if (shops && r() < 0.6) { // neonrör längs våningarna och runt fasaden, med sken på putsen
      const top = r() < 0.5; for (let f = top ? fl - 1 : 1; f < fl; f++) boxN(M, 0, f * 3.4 + 0.02, d / 2 + 1.36, w * 0.96, 0.09, 0.09, f % 2 ? neon : n2);
      if (r() < 0.6) for (const sx of [-1, 1]) boxN(M, sx * (w / 2 - 0.1), 3.2, d / 2 + 0.12, 0.12, h - 2.6, 0.12, n2);
      wash(0, h * 0.62, w * 1.25, h * 1.15, d / 2 + 1.42, neon);
    }
    if (shops) { boxN(M, 0, 3.02, d / 2 + 0.95, w * 0.94, 0.1, 0.1, n2); wash(0, 2.6, w * 1.2, 5.2, d / 2 + 2.45, n2); }
    let topY = h + 0.9, tw = 0;
    if (r() < 0.7) { // art deco-torn mitt på fasaden
      tw = Math.min(7, w * 0.28); const th = h + 3 + r() * 5;
      boxU(gH, M, 0, 0, d / 2 + 0.6, tw, th, 1.8, acc.clone().lerp(wh, 0.55));
      boxU(gH, M, 0, th, d / 2 + 0.6, tw + 0.4, 0.5, 2.2, wh);
      if (!sign) boxU(gH, M, 0, th + 0.5, d / 2 + 0.3, 0.6, 3 + r() * 3, 1.2, wh);
      for (const sx of [-1, 1]) boxN(M, sx * (tw / 2 + 0.05), 3.4, d / 2 + 1.55, 0.14, th - 3.4, 0.14, neon);
      topY = th + 0.5;
    }
    if (r() < 0.35) { // rundat hörn
      const sx = r() < 0.5 ? -1 : 1, cr = Math.min(3.6, d * 0.25), cx = sx * (w / 2 - cr * 0.5), cz = d / 2 - cr * 0.5;
      const cg = new THREE.CylinderGeometry(cr, cr, h, 18, 1, true); cg.translate(cx, h / 2, cz); gH.add(cg, col, M, (i, u, v) => [u * 6.283 * cr / T_H[0] + ou, v * h / T_H[1] + ov]);
      const cap = new THREE.CylinderGeometry(cr + 0.3, cr + 0.3, 0.9, 18); cap.translate(cx, h + 0.45, cz); gH.add(cap, wh, M);
    }
    if (sign) { const i = Math.floor(r() * NAMES.length), hq = Math.min(2.8, 1.3 + fl * 0.2); signQuad(gS, M, 0, topY + hq / 2 + 0.15, d / 2 + (tw ? 1.6 : 0.4), hq, i); }
    return true;
  }
  function tower(x, z, yaw, w, d, h, style) {
    const M = new THREE.Matrix4().makeRotationY(yaw); M.setPosition(x, 0, z);
    const y = footprint(M, w, d, 24); if (y == null) return false; M.elements[13] = y - 1;
    const tint = C(pick(GLASS)), ou = Math.floor(r() * 8) / 8, ov = Math.floor(r() * 8) / 8, ty = style ?? r(), wall = C([0xf3efe6, 0xe6e4de, 0xd9cdb8, 0xc9d0d4, 0xece2d0][Math.floor(r() * 5)]);
    h = Math.round(h / 3.6) * 3.6; let tw = w, td = d;
    if (ty < 0.42) { // bostadstorn: glas bakom ljusa balkongband runt om
      boxU(gT, M, 0, 0, 0, w, h, d, wall, T_T, ou, ov); const core = r() < 0.5;
      for (let f = 2; f * 3.6 < h; f++) { const y = f * 3.6; boxU(gT, M, 0, y - 0.32, 0, w + 2.6, 0.36, d + 2.6, wall); glass(gT, M, 0, y + 0.04, d / 2 + 1.24, w + 2.5, 0.95, 0.06); glass(gT, M, 0, y + 0.04, -d / 2 - 1.24, w + 2.5, 0.95, 0.06); if (f % 2) { glass(gT, M, w / 2 + 1.24, y + 0.04, 0, 0.06, 0.95, d + 2.5); glass(gT, M, -w / 2 - 1.24, y + 0.04, 0, 0.06, 0.95, d + 2.5); } }
      if (core) for (const sx of [-0.27, 0.27]) boxU(gT, M, sx * w, 0, 0, w * 0.13, h + 1.2, d + 3, wall); else boxU(gT, M, 0, 0, 0, w * 0.2, h + 1.6, d + 3.1, wall);
    }
    else if (ty < 0.78) {
      const h1 = Math.round(h * 0.6 / 3.6) * 3.6, h2 = Math.round(h * 0.25 / 3.6) * 3.6, h3 = h - h1 - h2;
      boxU(gT, M, 0, 0, 0, w, h1, d, tint, T_T, ou, ov); boxU(gT, M, 0, h1, 0, w * 0.78, h2, d * 0.78, tint, T_T, ou, ov); boxU(gT, M, 0, h1 + h2, 0, w * 0.56, h3, d * 0.56, tint, T_T, ou, ov);
      tw = w * 0.56; td = d * 0.56;
    } else {
      const cr = w / 2, cg = new THREE.CylinderGeometry(cr, cr, h, 28, 1, true); cg.translate(0, h / 2, 0);
      gT.add(cg, tint, M, (i, u, v) => [u * 6.283 * cr / T_T[0] + ou, v * h / T_T[1] + ov]);
      const cap = new THREE.CylinderGeometry(cr, cr, 0.6, 28); cap.translate(0, h + 0.3, 0); gT.add(cap, C(0x8a96a3), M); tw = td = w * 0.7;
    }
    boxU(gT, M, 0, h, 0, tw * 0.45, 2.6, td * 0.45, C(0x8f9aa6));
    if (r() < 0.55) { gB.add(new THREE.CylinderGeometry(0.18, 0.35, 14, 6), 0xa4adb6, at(M, 0, h + 2.6 + 7, 0)); gR.add(new THREE.SphereGeometry(0.55, 8, 6), 0xff2a2a, at(M, 0, h + 2.6 + 14.4, 0)); }
    if (r() < 0.55) { const neon = C(pick(NEON)), seg = Math.min(h, 22 + r() * 30); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) boxN(M, a * tw / 2, h - seg, b * td / 2, 0.3, seg, 0.3, neon); boxN(M, 0, h - 0.3, td / 2, tw, 0.3, 0.3, neon); boxN(M, 0, h - 0.3, -td / 2, tw, 0.3, 0.3, neon); }
    return true;
  }
  // första raden: pastellhotell med neonskyltar
  for (const side of [-1, 1]) {
    let s = 0;
    while (s < R.L) {
      if (!inCity(s) || (side < 0 && seaLeft(s))) { s += 12; continue; }
      const w = 16 + r() * 18, d = 13 + r() * 9, k = zoneK(s), fl = 3 + Math.floor(r() * (k === 'city' ? 7 : 5));
      hotel(s + w / 2, side, 17 + r() * 5, w, d, fl, r() < 0.55, true);
      s += w + 4 + r() * 9;
    }
  }
  // andra raden: lägenhetshus och höga bostadstorn
  const towers = [];
  for (const side of [-1, 1]) {
    let s = 0;
    while (s < R.L) {
      if (!inCity(s) || (side < 0 && seaLeft(s))) { s += 14; continue; }
      const w = 18 + r() * 16, d = 15 + r() * 8, fl = 5 + Math.floor(r() * 8);
      if (zoneK(s) === 'city' && r() < 0.42) { const q = R.pos(s + w / 2, side * (68 + r() * 10)), [tx, tz] = R.tangent(s + w / 2); if (tower(q.x, q.z, Math.atan2(-side * tz, side * tx) + Math.PI / 2, Math.min(w, 26), Math.min(d, 20), 42 + r() * 62, r() < 0.75 ? 0.1 : 0.6)) towers.push({ x: q.x, z: q.z, r: 20 }); }
      else if (r() < 0.8) hotel(s + w / 2, side, 58 + r() * 14, w, d, fl, false);
      s += w + 7 + r() * 14;
    }
  }
  // skyskrapor, tätast i centrum
  for (const side of [-1, 1]) for (let s = 0; s < R.L; s += 24) {
    if (!inCity(s) || (side < 0 && seaLeft(s))) continue;
    const f = s / R.L, dc = Math.min(Math.abs(f - 0.87), 1 - Math.abs(f - 0.87)), dens = Math.exp(-((dc / 0.05) ** 2));
    if (r() > 0.25 + dens * 0.6) continue;
    const off = side * (125 + Math.pow(r(), 1.2) * (dens > 0.3 ? 430 : 300)), p = R.pos(s, off);
    const w = 20 + r() * 16, d = 18 + r() * 14, h = 40 + r() * 60 + dens * r() * 130;
    if (towers.some(t => Math.hypot(t.x - p.x, t.z - p.z) < t.r + Math.max(w, d) * 0.72 + 8)) continue;
    const [tx, tz] = R.tangent(s);
    if (tower(p.x, p.z, Math.atan2(tx, tz), w, d, h)) towers.push({ x: p.x, z: p.z, r: Math.max(w, d) * 0.72 });
  }
  // stor skylt vid infarten
  { const s = KM(23.3), M = frame(s, 13, 1); M.elements[13] = R.elev(s);
    gB.add(boxAt(-5, 0, 0, 0.4, 7, 0.4), 0x333a44, M).add(boxAt(5, 0, 0, 0.4, 7, 0.4), 0x333a44, M);
    const tex = H.textTexture(['VÄLKOMMEN TILL', 'PALMSTADEN'], { w: 1024, h: 420, bg: '#14102a', fg: '#ff6fd8', font: 'bold 130px system-ui', border: '#3ff2e0' });
    const bb = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.9), new THREE.MeshBasicMaterial({ map: tex })); bb.applyMatrix4(at(M, 0, 8.5, 0.25)); sc.add(bb); world.night.push(ph => bb.material.color.setScalar(0.85 + ph * 1.6));
    gB.add(boxAt(0, 5.95, 0, 12.4, 5.3, 0.3), 0x1d2230, M);
  }
  // material och nattbelysning
  const mk = (map, emi, std) => H.HQ ? new THREE.MeshStandardMaterial({ map, emissiveMap: emi, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, ...std }) : new THREE.MeshLambertMaterial({ map, emissiveMap: emi, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true });
  const mH = mk(TX.hotel, TX.hotelE, { roughness: 0.82 }), mT = mk(TX.tower, TX.towerE, { roughness: 0.75, envMapIntensity: 1.1 });
  if (H.HQ) H.MT.uvMat(mH, H.MT.L.stucco, new THREE.Vector2(T_H[0], T_H[1]), { far: 260 }); // riktig puts på hotellen (uv × T_H = meter)
  glassy(mH, 'nr-hotel', 0); glassy(mT, 'nr-tower', 0.5);
  { const wt = H.canvasTex(64, 64, (g, a, b) => { const im = g.createImageData(a, b); for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const x = i / 31.5 - 1, y = j / 31.5 - 1, v = 255 * Math.pow(Math.max(0, 1 - x * x), 1.2) * Math.pow(Math.max(0, 1 - y * y), 1.2), k = (j * a + i) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = v; im.data[k + 3] = 255; } g.putImageData(im, 0, 0); });
    const wm = new THREE.MeshBasicMaterial({ map: wt, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), w = new THREE.Mesh(gW.build(), wm); w.userData.keepMat = w.userData.glow = true; w.renderOrder = 3; sc.add(w);
    world.night.push(ph => { wm.color.setScalar(ph * 0.085); w.visible = ph > 0.05; }); }
  const rH = new THREE.MeshBasicMaterial({ map: TX.hotelE, color: new THREE.Color(1.1, 1.1, 1.1) }), rT = new THREE.MeshBasicMaterial({ map: TX.towerE });
  for (const [cg, mat] of [[gH, mH], [gT, mT]]) for (const gb of cg.m.values()) { const m = new THREE.Mesh(gb.build(), mat); m.castShadow = H.HQ; m.receiveShadow = true; m.userData.keepMat = true; m.userData.glow = mat === mH ? rH : rT; sc.add(m); }
  const mN = new THREE.MeshBasicMaterial({ vertexColors: true }), mS = new THREE.MeshBasicMaterial({ map: SA.tex, transparent: true, depthWrite: false }), mR = new THREE.MeshBasicMaterial({ vertexColors: true });
  for (const [gb, mat, shadow] of [[gN, mN, false], [gS, mS, false], [gB, H.lambertVC, true], [gR, mR, false]]) {
    if (gb.empty) continue; const m = new THREE.Mesh(gb.build(), mat); m.castShadow = shadow && H.HQ; m.receiveShadow = shadow; m.userData.keepMat = mat !== H.lambertVC; m.userData.glow = mat === mN || mat === mS; sc.add(m);
  }
  world.night.push(ph => { mH.emissiveIntensity = ph * 1.25; mT.emissiveIntensity = ph * 1.15; mN.color.setScalar(0.62 + ph * 1.7); mS.color.setScalar(0.9 + ph * 1.8); });
  world.anim.push(t => { const ph = world.phase || 0, k = 0.5 + 0.5 * Math.sin(t * 1.6); mR.color.setScalar((0.35 + ph * 1.4) * (0.3 + 0.7 * k * k)); }); // varningsljusen på tornen pulserar mjukt i stället för att blinka
  boulevard(world, r);
  beach(world, r);
  boardwalk(world);
  outdoorGym(world);
  monorail(world);
  cafes(world);
  if (R.ROUTE.night) stringLights(world);
}

function boulevard(world, r) {
  const sc = world.scene, P = palms();
  // palmallé
  const pa = [], pb = [];
  for (const side of [-1, 1]) for (let s = 0; s < R.L; s += 17) {
    if (!inCity(s)) continue; const prom = side < 0 && seaLeft(s) && onPromenade(s); // träpromenaden: palmerna står utanför den
    const p = R.pos(s + r() * 2, side * ((prom ? 13.4 : 11) + r() * 0.8)), y = H.terrainHeight(p.x, p.z); if (y < R.WATER + 0.5) continue;
    (r() < 0.6 ? pa : pb).push([p.x, y - 0.1, p.z, r()]);
  }
  world.instanced(P.tall, P.mat, pa, p => 0.85 + p[3] * 0.3, { tint: P.scan ? leafTint : palmTint });
  world.instanced(P.bent, P.mat, pb, p => 0.9 + p[3] * 0.3, { tint: P.scan ? leafTint : palmTint });
  // gatlyktor med ljuspölar
  const lg = new GB(), grey = C(0x3a3f45);
  lg.add(new THREE.CylinderGeometry(0.07, 0.12, 7.4, 7), grey, H.M4(0, 3.7, 0)).add(new THREE.BoxGeometry(0.08, 0.08, 2.0), grey, H.M4(0, 7.3, 0.95)).add(new THREE.BoxGeometry(0.45, 0.16, 0.85), grey, H.M4(0, 7.32, 1.9));
  const head = new THREE.BoxGeometry(0.36, 0.05, 0.7); head.translate(0, 7.22, 1.9);
  const lamps = [], pools = [];
  for (const side of [-1, 1]) for (let s = 8; s < R.L; s += 34) {
    if (!inCity(s)) continue; lamps.push(frame(s, side * 8.0, side, R.elev(s) + 0.16));
    const q = R.pos(s, side * 6.1); pools.push(new THREE.Matrix4().compose(v3(q.x, q.y + 0.22, q.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), v3(1, 1, 1)));
  }
  sc.add(instM(lg.build(), H.lambertVC, lamps));
  const hm = new THREE.MeshBasicMaterial({ color: 0xfff0c8 }); const hmesh = instM(head, hm, lamps, false); hmesh.userData.keepMat = hmesh.userData.glow = true; sc.add(hmesh);
  const ptex = H.canvasTex(128, 128, (g, w, h) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,226,184,1)'); gr.addColorStop(0.5, 'rgba(255,208,156,0.4)'); gr.addColorStop(1, 'rgba(255,190,130,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const pm = new THREE.MeshBasicMaterial({ map: ptex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const pmesh = instM(new THREE.PlaneGeometry(11, 11), pm, pools, false); pmesh.receiveShadow = false; pmesh.userData.keepMat = true; pmesh.userData.dynamic = true; sc.add(pmesh);
  world.night.push(ph => { hm.color.setRGB(1, 0.94, 0.78).multiplyScalar(0.7 + ph * 3.2); pm.opacity = ph * 0.2; pmesh.visible = ph > 0.02; });
  // parkerade bilar längs kanten
  const cols = [0xb4bac0, 0xb0121b, 0x1b1d22, 0xe3a90a, 0x7fc4c9, 0x17478f], lists = cols.map(() => []);
  for (const side of [-1, 1]) for (let s = 0; s < R.L; s += 6.5) {
    if (zoneK(s) !== 'city' && !(zoneK(s) === 'beach' && side > 0)) continue; if (r() > 0.2) continue;
    lists[Math.floor(r() * cols.length)].push(frame(s, side * 4.3, side, R.elev(s) + 0.04));
  }
  const paint = H.HQ ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.3, envMapIntensity: 1.25 }) : H.lambertVC; paint.userData.keep = true;
  cols.forEach((c, i) => { if (!lists[i].length) return; const m = instM(i === 4 ? carGeo(c) : sportsCarGeo(c), paint, lists[i]); m.userData.keepMat = true; sc.add(m); });
}
// Låg, kilformad sportbil (påhittad form) längs lokal x
// Mjuk bilkaross: tvärsnitt längs bilen (lokal x, fronten mot +x) med rundade sidor och kupé,
// rutor i glasfärg och utjämnade normaler. o: L längd, W halv bredd, belt(t), roof(t) 0–1, top(t), open = cabriolet.
function loftBody(gb, col, o) {
  const c = C(col), glass = C(0x16222e), sill = C(0x1b1d22), inside = C(0x2a2320), NI = 34, L = o.L;
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const rows = [], kinds = [];
  for (let i = 0; i <= NI; i++) {
    const t = i / NI, x = -L / 2 + L * t, e = Math.abs(t - 0.5) * 2;
    const w = o.W * (1 - 0.2 * Math.pow(e, 3)) * (t > 0.5 ? 1 - 0.1 * sm(0.75, 1, t) : 1), zb = 0.2 + 0.1 * Math.pow(e, 4), zs = o.belt(t), r = o.roof(t), zt = zs + 0.035 + r * (o.top(t) - zs - 0.035);
    const wg = w * (0.96 - 0.1 * r), wr = w * (0.96 - 0.26 * r);
    const half = [[0, zb], [w * 0.9, zb], [w, zb + 0.13], [w * 1.0, zs - 0.12], [w * 0.97, zs - 0.01], [wg, zs + 0.02], [wr, zt - 0.05], [wr * 0.75, zt - 0.005], [0, zt]];
    const kd = ['s', 's', 'b', 'b', 'b', o.open && r > 0.3 ? 'i' : r > 0.35 ? 'g' : 'b', r > 0.2 && r < 0.92 && !o.open ? 'g' : o.open && r > 0.3 ? 'i' : 'b', o.open && r > 0.3 ? 'i' : r > 0.2 && r < 0.92 ? 'g' : 'b', 'b'];
    const ring = [], kr = [];
    for (let j = 0; j < half.length; j++) { ring.push(v3(x, half[j][1], half[j][0])); kr.push(kd[j]); }
    for (let j = half.length - 2; j >= 0; j--) { ring.push(v3(x, half[j][1], -half[j][0])); kr.push(kd[j]); }
    const H8 = half.length - 1; for (let m = 0; m < kr.length; m++) kr[m] = m < H8 ? kd[m] : kd[2 * H8 - 1 - m]; // sorten gäller sträckan m → m+1
    rows.push(ring); kinds.push(kr);
  }
  const NJ = rows[0].length, nrm = rows.map(() => []), a = v3(0, 0, 0), b = v3(0, 0, 0);
  for (let i = 0; i <= NI; i++) for (let j = 0; j < NJ; j++) {
    const P = rows[i], jp = Math.min(NJ - 1, j + 1), jm = Math.max(0, j - 1), ip = Math.min(NI, i + 1), im = Math.max(0, i - 1);
    a.subVectors(P[jp], P[jm]); b.subVectors(rows[ip][j], rows[im][j]); const n = new THREE.Vector3().crossVectors(b, a).normalize();
    const out = v3(0, P[j].y - 0.55, P[j].z); if (n.dot(out) < 0) n.negate(); nrm[i].push(n);
  }
  const colOf = k => k === 'g' ? glass : k === 's' ? sill : k === 'i' ? inside : c;
  for (let i = 0; i < NI; i++) for (let j = 0; j < NJ - 1; j++) {
    const k = kinds[i][j] === kinds[i + 1][j] ? kinds[i][j] : 'b', cc = colOf(k), q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
    const t0 = rows[i][j], t1 = rows[i + 1][j], t2 = rows[i + 1][j + 1], fn = v3(0, 0, 0).subVectors(t1, t0).cross(v3(0, 0, 0).subVectors(t2, t0));
    const ord = fn.dot(nrm[i][j]) > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const n of ord) { const [ii, jj] = q[n]; gb.vtx(rows[ii][jj], nrm[ii][jj], cc); }
  }
  for (const [i, sgn] of [[0, -1], [NI, 1]]) { // nos och bakände
    const P = rows[i], ctr = P.reduce((m, v) => m.add(v), v3(0, 0, 0)).multiplyScalar(1 / NJ); ctr.x += sgn * 0.06;
    for (let j = 0; j < NJ - 1; j++) { const n = v3(0, 0, 0).subVectors(P[j + 1], P[j]).cross(v3(0, 0, 0).subVectors(ctr, P[j])); gb.tri(...(n.x * sgn > 0 ? [P[j], P[j + 1], ctr] : [P[j + 1], P[j], ctr]), c); }
  }
}
function wheels(gb, xs, z, r = 0.34) {
  const dark = C(0x15171b), rim = C(0xc9ced4);
  for (const x of xs) for (const sz of [-z, z]) { gb.add(new THREE.CylinderGeometry(r, r, 0.26, 16), dark, H.M4(x, r, sz, Math.PI / 2)); gb.add(new THREE.CylinderGeometry(r * 0.64, r * 0.64, 0.28, 12), rim, H.M4(x, r, sz, Math.PI / 2)); }
}
function sportsCarGeo(col) {
  const gb = new GB(), sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  loftBody(gb, col, { L: 4.4, W: 0.96, belt: t => 0.56 + 0.2 * sm(1.0, 0.62, t) + 0.04 * sm(0.3, 0.0, t) - 0.02 * sm(0.12, 0, t), roof: t => sm(0.16, 0.36, t) * sm(0.7, 0.52, t), top: t => 1.2 - 0.25 * Math.pow((t - 0.42) / 0.3, 2) });
  wheels(gb, [-1.38, 1.35], 0.8);
  for (const z of [-0.5, 0.5]) gb.add(boxAt(2.08, 0.5, z, 0.14, 0.06, 0.3, 0, 0, -0.35), 0xfff6d8).add(boxAt(-2.18, 0.74, z, 0.06, 0.07, 0.42), 0xff2a2a);
  gb.add(boxAt(-2.05, 0.92, 0, 0.3, 0.05, 1.7), C(col)).add(boxAt(-2.05, 0.84, -0.55, 0.1, 0.14, 0.06), 0x15171b).add(boxAt(-2.05, 0.84, 0.55, 0.1, 0.14, 0.06), 0x15171b); // vinge bak
  return gb.build();
}
function carGeo(col) { // klassisk cabriolet med mjuka former, fronten mot +x
  const gb = new GB(), sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  loftBody(gb, col, { L: 4.6, W: 0.92, open: true, belt: t => 0.74 + 0.08 * sm(0.0, 0.25, t) * sm(1, 0.7, t) + 0.06 * sm(0.2, 0, t), roof: t => sm(0.2, 0.3, t) * sm(0.62, 0.55, t), top: t => 0.6 });
  wheels(gb, [-1.45, 1.4], 0.77);
  const seat = C(0xc9a77c), chrome = C(0xd9dde2);
  gb.add(boxAt(0.62, 1.0, 0, 0.04, 0.38, 1.5, 0, 0, 0.45), C(0x9cc0d4)).add(boxAt(-0.15, 0.82, 0, 0.42, 0.4, 1.4), seat).add(boxAt(-0.85, 0.82, 0, 0.42, 0.4, 1.4), seat);
  for (const x of [-2.33, 2.33]) gb.add(boxAt(x, 0.36, 0, 0.1, 0.14, 1.7), chrome);
  for (const z of [-0.6, 0.6]) gb.add(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 10), 0xfff6d8, H.M4(2.3, 0.64, z, 0, 0, Math.PI / 2));
  return gb.build();
}
function umbrellaGeo(c) {
  const g = new GB(), a = C(c), w = C(0xfafafa), n = 10; g.add(new THREE.CylinderGeometry(0.03, 0.03, 2.5, 5), 0xcccccc, H.M4(0, 1.25, 0));
  for (let k = 0; k < n; k++) { const t0 = k / n * 6.283, t1 = (k + 1) / n * 6.283; g.tri(v3(0, 2.55, 0), v3(Math.cos(t1) * 1.4, 2.05, Math.sin(t1) * 1.4), v3(Math.cos(t0) * 1.4, 2.05, Math.sin(t0) * 1.4), k % 2 ? w : a); }
  return g.build();
}
function shoreOff(s) { for (let o = 14; o < 440; o += 4) { const p = R.pos(s, -o); if (H.terrainHeight(p.x, p.z) < R.WATER + 0.15) return o; } return 0; }
function beach(world, r) {
  const sc = world.scene, um = [[], [], [], []], towels = [], gb = new GB(), umC = [0xff5a7a, 0x3fd2c7, 0xffd23f, 0x6f8bff];
  const umbrella = umbrellaGeo;
  const lifeguard = (M, col, stripe) => {
    const W = C(0xf7f7f2), D = C(0x1d2a33);
    for (const [x, z] of [[-1.2, -1.2], [1.2, -1.2], [1.2, 1.2], [-1.2, 1.2]]) gb.add(boxAt(x, 0, z, 0.16, 2.3, 0.16), W, M);
    gb.add(boxAt(0, 2.3, 0.3, 3.6, 0.16, 4.0), W, M).add(boxAt(0, 2.46, 2.25, 3.6, 0.7, 0.08), W, M);
    gb.add(boxAt(0, 2.46, -0.2, 2.6, 2.1, 2.6), col, M).add(boxAt(0, 3.1, -0.2, 2.64, 0.35, 2.64), stripe, M).add(boxAt(0, 3.3, 1.12, 1.8, 0.7, 0.04), D, M);
    gb.add(boxAt(0, 4.56, -0.2, 3.3, 0.2, 3.5, -0.1), stripe, M).add(boxAt(0, 0.05, -3.35, 1.1, 0.1, 4.6, -Math.atan2(2.3, 4.1)), W, M);
    gb.add(boxAt(1.4, 4.6, 1.4, 0.06, 2.2, 0.06), W, M).add(boxAt(1.8, 6.2, 1.4, 0.8, 0.5, 0.02), 0xff3b3b, M);
  };
  let lastLG = -1e9, lastNet = -1e9, pierDone = false;
  for (let s = 0; s < R.L; s += 6) {
    if (!inCity(s) || !seaLeft(s)) continue;
    const so = shoreOff(s); if (so < 34) continue;
    if (r() < 0.5) { const o = 16 + r() * Math.min(so - 26, 120), p = R.pos(s, -o), y = H.terrainHeight(p.x, p.z); um[Math.floor(r() * 4)].push([p.x, y - 0.05, p.z, r()]); const q = R.pos(s + 1.6, -(o + 1.4)); towels.push([q.x, H.terrainHeight(q.x, q.z) + 0.02, q.z, r()]); }
    if (s - lastLG > 380) { lastLG = s; const M = frame(s, -so * 0.55, 1); M.elements[13] = H.terrainHeight(M.elements[12], M.elements[14]) - 0.1; lifeguard(M, C(PASTEL[Math.floor(r() * PASTEL.length)]), C(ACCENT[Math.floor(r() * ACCENT.length)])); }
    if (s - lastNet > 900 && so > 60) { lastNet = s; const M = frame(s + 120, -so * 0.38, 1); M.elements[13] = H.terrainHeight(M.elements[12], M.elements[14]); for (const x of [-4.6, 4.6]) gb.add(boxAt(x, 0, 0, 0.1, 2.5, 0.1), 0xdddddd, M); gb.add(boxAt(0, 1.55, 0, 9.2, 0.9, 0.03), 0xf4f4f4, M);
      for (const z of [-8, 8]) gb.add(boxAt(0, 0.01, z, 8.1, 0.04, 0.07), 0x2f6fb8, M); for (const x of [-4, 4]) gb.add(boxAt(x, 0.01, 0, 0.07, 0.04, 16), 0x2f6fb8, M); // planens linjer
      gb.add(new THREE.IcosahedronGeometry(0.11, 1), 0xffd23f, at(M, 1.4, 0.11, 3.2)); }
    if (!pierDone && s > KM(21.4) && so > 50) { pierDone = true; pier(world, s, so); }
  }
  um.forEach((list, i) => world.instanced(umbrella(umC[i]), H.lambertVC, list, () => 1, { shadow: true }));
  world.instanced(new THREE.BoxGeometry(0.9, 0.04, 1.9), new THREE.MeshLambertMaterial({ color: 0xffffff }), towels, () => 1, { shadow: false, tint: p => new THREE.Color().setHSL(p[3], 0.75, 0.6) });
  if (!gb.empty) { const m = new THREE.Mesh(gb.build(), H.lambertVC); m.castShadow = H.HQ; m.receiveShadow = true; sc.add(m); }
}
function pier(world, s, so) {
  const gb = new GB(), M = frame(s, -(so + 70), 1, R.WATER + 1.5), wood = C(0x9a7652), post = C(0x6b513a);
  gb.add(boxAt(0, 0, 0, 4.2, 0.3, 180), wood, M);
  for (let z = -88; z <= 88; z += 8) for (const x of [-1.9, 1.9]) { gb.add(boxAt(x, -6, z, 0.3, 6, 0.3), post, M); gb.add(boxAt(x, 0.3, z, 0.12, 1.0, 0.12), wood, M); }
  for (const x of [-1.95, 1.95]) gb.add(boxAt(x, 1.2, 0, 0.1, 0.1, 176), wood, M);
  gb.add(boxAt(0, 0.3, 92, 9, 3.2, 7), C(0xa9d8f5), M).add(boxAt(0, 3.5, 92, 10, 0.3, 8), C(0xf7f5ef), M);
  const m = new THREE.Mesh(gb.build(), H.lambertVC); m.castShadow = H.HQ; m.receiveShadow = true; world.scene.add(m);
  const nm = new THREE.MeshBasicMaterial({ color: 0x2ff3ff }), n = new THREE.Mesh(boxAt(0, 3.85, 96.1, 9.6, 0.16, 0.16), nm); n.applyMatrix4(M); world.scene.add(n); world.night.push(ph => nm.color.set(0x2ff3ff).multiplyScalar(0.6 + ph * 2.4));
}

// ---------- strandpromenad av trä (stranden och promenaden in mot mål) ----------
const onPromenade = s => { const k = zoneK(s); return k === 'beach' || (k === 'city' && (s > KM(26.9) || s < KM(0.5))); };
function boardwalk(world) {
  const tex = H.canvasTex(128, 256, (g, w, h) => { g.fillStyle = '#c9a477'; g.fillRect(0, 0, w, h); const r = R.rng(8);
    for (let y = 0; y < h; y += 16) { const v = 0.85 + r() * 0.3; g.fillStyle = `rgba(${150 * v | 0},${112 * v | 0},${72 * v | 0},0.55)`; g.fillRect(0, y, w, 14); g.fillStyle = 'rgba(60,40,25,0.8)'; g.fillRect(0, y + 14, w, 2); }
    for (let i = 0; i < 600; i++) { g.fillStyle = 'rgba(90,60,35,0.18)'; g.fillRect(r() * w, r() * h, 1 + r() * 18, 1); } });
  const gb = new GB(true), top = C(0xffffff), side = C(0x8a6a48), up = v3(0, 1, 0), posts = [], rails = new GB(), balusters = [];
  for (let i = 0; i < R.NS; i++) {
    const s = i * R.STEP; if (!onPromenade(s) || !onPromenade(s + R.STEP) || !seaLeft(s)) continue;
    const a0 = R.pos(s, -8.3), a1 = R.pos(s, -11.6), b0 = R.pos(s + R.STEP, -8.3), b1 = R.pos(s + R.STEP, -11.6), ya = R.elev(s) + 0.24, yb = R.elev(s + R.STEP) + 0.24;
    const L = (p, y) => v3(p.x, y, p.z), v0 = s / 3.3, v1 = (s + R.STEP) / 3.3;
    gb.quad(L(a0, ya), L(a1, ya), L(b1, yb), L(b0, yb), top, up, [[0, v0], [1, v0], [1, v1], [0, v1]]);
    gb.quad(L(a1, ya - 0.9), L(a1, ya), L(b1, yb), L(b1, yb - 0.9), side, v3(a1.x - a0.x, 0, a1.z - a0.z));
    if (i % 2 === 0) { const q = R.pos(s, -11.9); posts.push(new THREE.Matrix4().makeTranslation(q.x, ya - 0.4, q.z)); }
    // vit balustrad längs promenaden in mot mål
    if (zoneK(s) === 'city') { const q0 = R.pos(s, -11.45), q1 = R.pos(s + R.STEP, -11.45); rails.add(segGeo(v3(q0.x, ya + 0.95, q0.z), v3(q1.x, yb + 0.95, q1.z), 0.07, 0.07, 6), 0xf4f1e8).add(segGeo(v3(q0.x, ya + 0.12, q0.z), v3(q1.x, yb + 0.12, q1.z), 0.06, 0.06, 6), 0xf4f1e8);
      for (let k = 0; k < 4; k++) { const t = k / 4, q = R.pos(s + t * R.STEP, -11.45); balusters.push(new THREE.Matrix4().makeTranslation(q.x, ya + 0.12 + (yb - ya) * t, q.z)); } }
  }
  if (gb.empty) return;
  const mat = H.HQ ? H.MT.uvMat(new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.85 }), H.MT.L.wood, new THREE.Vector2(3.3, 3.3), { fadeMap: 0.4 }) : new THREE.MeshLambertMaterial({ map: tex, vertexColors: true });
  const m = new THREE.Mesh(gb.build(), mat); m.receiveShadow = true; m.userData.keepMat = true; world.scene.add(m);
  world.scene.add(instM(new THREE.CylinderGeometry(0.12, 0.12, 1.4, 6), new THREE.MeshLambertMaterial({ color: 0x6b513a }), posts, false));
  if (!rails.empty) { world.scene.add(new THREE.Mesh(rails.build(), H.lambertVC));
    const bp = [[0, 0], [0.07, 0], [0.07, 0.06], [0.04, 0.12], [0.075, 0.38], [0.04, 0.68], [0.06, 0.76], [0.06, 0.83], [0, 0.83]].map(([r, y]) => new THREE.Vector2(r, y));
    world.scene.add(instM(new THREE.LatheGeometry(bp, 6), new THREE.MeshLambertMaterial({ color: 0xf4f1e8 }), balusters, false)); }
}

// ---------- utegymmet Muskelstranden ----------
function outdoorGym(world) {
  let s = KM(21.3), so = 0; for (let k = 0; k < 30 && so < 40; k++) { so = shoreOff(s); if (so < 40) s += 25; } if (so < 40) return;
  const off = -Math.min(24, so * 0.45), M = frame(s, off, -1, 0), y = footprint(M, 16, 9, 10); if (y == null) return; M.elements[13] = y;
  const gb = new GB(), teal = C(0x3fd2c7), white = C(0xf2f2f2), dark = C(0x2b2f36), steel = C(0xb8bec6), black = C(0x17191d);
  gb.add(boxAt(0, -0.05, 0, 17, 0.17, 10), dark, M); // gummigolv
  // räcke för chins i tre höjder
  for (const x of [-7, -4.6, -2.2]) gb.add(boxAt(x, 0, -2.6, 0.14, 2.7, 0.14), teal, M);
  for (const [x0, x1, h] of [[-7, -4.6, 2.6], [-4.6, -2.2, 2.25]]) gb.add(boxAt((x0 + x1) / 2, h, -2.6, x1 - x0, 0.06, 0.06), steel, M);
  for (let k = 0; k < 5; k++) gb.add(boxAt(-6.6 + k * 0.48, 1.1 + k * 0.28, -2.6, 0.05, 0.05, 0.9), steel, M); // stege
  // barr och dipsställning
  for (const z of [-0.3, 0.3]) { gb.add(boxAt(1.5, 1.15, z, 2.6, 0.06, 0.06), steel, M); for (const x of [0.4, 2.6]) gb.add(boxAt(x, 0, z, 0.1, 1.2, 0.1), teal, M); }
  for (const x of [4.2, 5.4]) gb.add(boxAt(x, 0, -2.6, 0.1, 1.3, 0.1), teal, M).add(boxAt(x, 1.3, -2.85, 0.06, 0.06, 0.6), steel, M);
  // bänkar och skivstångsställ
  for (const [x, z] of [[4.8, 1.2], [1.2, 2.8]]) gb.add(boxAt(x, 0.38, z, 1.7, 0.1, 0.42), black, M).add(boxAt(x - 0.6, 0, z, 0.08, 0.38, 0.3), steel, M).add(boxAt(x + 0.6, 0, z, 0.08, 0.38, 0.3), steel, M);
  for (const x of [-6.6, -4.6]) gb.add(boxAt(x, 0, 2.4, 0.12, 1.5, 0.12), teal, M);
  for (const h of [0.9, 1.4]) { gb.add(new THREE.CylinderGeometry(0.025, 0.025, 2.2, 6), steel, at(M, -5.6, h, 2.3).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)));
    for (const x of [-6.45, -4.75]) gb.add(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 14), black, at(M, x, h, 2.3).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2))); }
  for (let k = 0; k < 4; k++) { const x = -2.6 + k * 0.6; gb.add(new THREE.SphereGeometry(0.15 + k * 0.02, 10, 8), black, at(M, x, 0.17, 3.4)).add(new THREE.TorusGeometry(0.08, 0.02, 5, 10), black, at(M, x, 0.36 + k * 0.02, 3.4)); }
  // skylt
  for (const x of [-3.2, 3.2]) gb.add(boxAt(x, 0, -4.6, 0.16, 3.6, 0.16), white, M);
  const m = new THREE.Mesh(gb.build(), H.lambertVC); m.castShadow = H.HQ; m.receiveShadow = true; world.scene.add(m);
  const tex = H.textTexture(['MUSKELSTRANDEN'], { w: 1024, h: 160, bg: '#0f1a3a', fg: '#3ff2e0', font: 'bold 104px system-ui', border: '#ff6fd8' });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 1.06), new THREE.MeshBasicMaterial({ map: tex })); sign.applyMatrix4(at(M, 0, 3.15, -4.5)); sign.userData.keepMat = true; world.scene.add(sign);
  world.night.push(ph => sign.material.color.setScalar(0.85 + ph * 1.4));
  world.events.push({ s: s - 250, kind: 'gym', name: 'Muskelstranden – utegymmet vid vattnet!' });
}

// ---------- monorail över trottoaren genom Palmstaden ----------
function monorail(world) {
  const a = KM(23.45), b = KM(26.85), OFF = 6.4, H0 = 9.2, gb = new GB(), con = C(0xe4e1da), dk = C(0x9aa0a8);
  const P = (s, o, dy) => { const p = R.pos(s, o); p.y = R.elev(s) + dy; return p; };
  for (let s = a; s < b; s += 4) { // balken
    const s1 = Math.min(b, s + 4), A = [P(s, OFF - 0.45, H0), P(s, OFF + 0.45, H0), P(s, OFF + 0.45, H0 + 1.3), P(s, OFF - 0.45, H0 + 1.3)], B = [P(s1, OFF - 0.45, H0), P(s1, OFF + 0.45, H0), P(s1, OFF + 0.45, H0 + 1.3), P(s1, OFF - 0.45, H0 + 1.3)];
    for (let k = 0; k < 4; k++) { const k1 = (k + 1) % 4, mid = A[k].clone().add(A[k1]).multiplyScalar(0.5), cen = P(s, OFF, H0 + 0.65); gb.quad(A[k], A[k1], B[k1], B[k], k === 0 ? dk : con, mid.sub(cen)); }
  }
  for (let s = a + 12; s < b - 6; s += 38) { // pelare, inte i lyktstolparna
    const ls = ((s - 8) % 34 + 34) % 34, ss = ls < 5 ? s + 6 : ls > 29 ? s - 6 : s, M = frame(ss, OFF, 1, R.elev(ss) + 0.16);
    gb.add(new THREE.CylinderGeometry(0.42, 0.55, H0 - 0.16, 10), con, at(M, 0, (H0 - 0.16) / 2, 0)).add(boxAt(0, H0 - 1.1, 0, 2.2, 1.1, 1.3), con, M);
  }
  const beam = new THREE.Mesh(gb.build(), H.lambertVC); beam.castShadow = H.HQ; beam.receiveShadow = true; world.scene.add(beam);
  // tåget: tre vagnar, vitt med turkos fönsterband
  const car = (nose) => { const g = new GB(), w = C(0xf4f6f8), t = C(0x2fb8c8);
    g.add(boxAt(0, 0, 0, 2.5, 2.5, 10.4), w).add(boxAt(0, 0.12, 0, 2.54, 0.22, 10.44), t).add(boxAt(0, -0.35, 0, 1.1, 0.5, 9.0), C(0x8a9098));
    if (nose) g.add(new THREE.SphereGeometry(1.25, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), w, H.M4(0, 1.25, 5.2, Math.PI / 2, 0, 0, 1, 1.5, 1));
    return g.build(); };
  const winMat = new THREE.MeshBasicMaterial({ color: 0x24394a }), winGeo = boxAt(0, 1.2, 0, 2.56, 0.85, 9.6);
  const train = new THREE.Group(), cars = [];
  for (let k = 0; k < 3; k++) { const g = new THREE.Group(); g.add(new THREE.Mesh(car(k === 0), H.lambertVC)); const wm = new THREE.Mesh(winGeo, winMat); wm.userData.keepMat = wm.userData.glow = true; g.add(wm); g.children[0].castShadow = H.HQ; train.add(g); cars.push(g); }
  world.scene.add(train); world.monorail = { get s() { return st; } };
  world.night.push(ph => winMat.color.set(0x24394a).lerp(new THREE.Color(0xfff2c8).multiplyScalar(1.6), ph));
  let st = a + 40, dir = 1, wait = 0; const V = 13;
  world.anim.push((t, dt = 0.016) => {
    if (wait > 0) wait -= dt; else { st += dir * V * Math.min(dt, 0.1); if (st > b - 8) { st = b - 8; dir = -1; wait = 5; } if (st < a + 30) { st = a + 30; dir = 1; wait = 5; } }
    cars.forEach((g, k) => { const s = st - dir * k * 10.9, p = R.pos(s, OFF), [tx, tz] = R.tangent(s); g.position.set(p.x, R.elev(s) + H0 + 1.45, p.z); g.rotation.y = Math.atan2(tx, tz) + (dir < 0 ? Math.PI : 0); });
  });
  world.events.push({ s: a - 200, kind: 'monorail', name: 'Monorailen susar fram över gatan i Palmstaden' });
}

// ---------- kaféer med parasoller i centrum ----------
function cafes(world) {
  const r = R.rng(919), gb = new GB(), um = [[], [], [], []], cols = [0xff5a7a, 0x3fd2c7, 0xffd23f, 0x7a6cff], wood = C(0x7a5534), white = C(0xf2f2f2);
  for (const side of [-1, 1]) for (let s = KM(24.0); s < KM(26.6); s += 60 + r() * 50) {
    if (side < 0 && seaLeft(s)) continue;
    for (let k = 0; k < 3; k++) {
      const ss = s + k * 4.2, off = side * (13.2 + r() * 1.6), M = frame(ss, off, side, 0), y = footprint(M, 3, 3, 9.5); if (y == null) continue; M.elements[13] = y;
      gb.add(new THREE.CylinderGeometry(0.45, 0.45, 0.04, 14), white, at(M, 0, 0.74, 0)).add(new THREE.CylinderGeometry(0.04, 0.05, 0.74, 6), C(0x333333), at(M, 0, 0.37, 0));
      for (const x of [-0.75, 0.75]) gb.add(boxAt(x, 0.44, 0, 0.42, 0.05, 0.42), wood, M).add(boxAt(x + Math.sign(x) * 0.2, 0.44, 0, 0.04, 0.45, 0.42), wood, M).add(boxAt(x, 0, 0, 0.04, 0.44, 0.04), C(0x333333), M);
      const p = v3(0, 0, 0).applyMatrix4(M); um[Math.floor(r() * 4)].push([p.x, y, p.z, r()]);
    }
  }
  if (!gb.empty) { const m = new THREE.Mesh(gb.build(), H.lambertVC); m.castShadow = H.HQ; m.receiveShadow = true; world.scene.add(m); }
  um.forEach((list, i) => list.length && world.instanced(umbrellaGeo(cols[i]), H.lambertVC, list, () => 0.95, { shadow: true }));
}

// ---------- Neonnatten: ljusslingor i sicksack över gatan ----------
function stringLights(world) {
  const pts = [], wires = [], cols = [0xffd27a, 0xff6fd8, 0x3ff2e0, 0xffd27a, 0xa77bff];
  for (let s = 8; s < R.L; s += 34) {
    if (!inCity(s) || !inCity(s + 34)) continue;
    const A = R.pos(s, -8.0), B = R.pos(s + 17, 8.0), Cc = R.pos(s + 34, -8.0);
    for (const [p, q] of [[A, B], [B, Cc]]) {
      const ya = R.elev(s) + 6.6, n = 14; let prev = null;
      for (let i = 0; i <= n; i++) { const t = i / n, x = p.x + (q.x - p.x) * t, z = p.z + (q.z - p.z) * t, y = ya - Math.sin(Math.PI * t) * 1.3; const v = v3(x, y, z);
        if (prev) wires.push(prev.x, prev.y, prev.z, x, y, z); prev = v; if (i > 0 && i < n) pts.push(v); }
    }
  }
  if (!pts.length) return;
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  world.scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x1a1a1a })));
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff }), im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 6, 5), mat, pts.length), c = new THREE.Color();
  pts.forEach((p, i) => { im.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y - 0.12, p.z)); im.setColorAt(i, c.set(cols[i % cols.length]).multiplyScalar(2.2)); });
  im.userData.keepMat = im.userData.glow = true; world.scene.add(im);
}

// ---------- oasen och ökenmiljön ----------
export function oasisAndDesert(world) {
  const sc = world.scene, r = R.rng(707), gb = new GB(), lk = R.LAKES[0];
  const mud = [0xd8b98a, 0xcfae7f, 0xe3c9a0, 0xf2ece0], wood = C(0x6b4f34);
  const house = (M, w, d, h, col) => {
    gb.add(boxAt(0, 0, 0, w, h, d), col, M).add(boxAt(0, h, 0, w + 0.3, 0.5, d + 0.3), C(col).multiplyScalar(0.92), M);
    gb.add(boxAt(0, 0, d / 2 + 0.02, 1.1, 2.1, 0.06), wood, M);
    for (const x of [-w / 3, w / 3]) gb.add(boxAt(x, 1.6, d / 2 + 0.02, 0.8, 0.8, 0.06), 0x2a2016, M);
    if (r() < 0.35) gb.add(new THREE.SphereGeometry(Math.min(w, d) * 0.32, 12, 6, 0, 6.283, 0, Math.PI / 2), 0xf4f0e6, at(M, 0, h + 0.5, 0));
  };
  for (let s = KM(6.3); s < KM(8.8); s += 11) for (const side of [-1, 1]) {
    if (r() > 0.42) continue; const w = 5 + r() * 4, d = 5 + r() * 4, off = side * (16 + r() * 50 + d / 2), M = frame(s, off, side, 0);
    const y = footprint(M, w, d, 10); if (y == null) continue; M.elements[13] = y - 0.3; house(M, w, d, 3 + r() * 2.5, mud[Math.floor(r() * mud.length)]);
  }
  // randiga tält och marknadsstånd
  const tent = (M, a, b, R0 = 3.2, h = 3) => { const n = 8, A = C(a), B = C(b); for (let k = 0; k < n; k++) { const t0 = k / n * 6.283, t1 = (k + 1) / n * 6.283; const p0 = v3(Math.cos(t0) * R0, 0.9, Math.sin(t0) * R0).applyMatrix4(M), p1 = v3(Math.cos(t1) * R0, 0.9, Math.sin(t1) * R0).applyMatrix4(M), ap = v3(0, h, 0).applyMatrix4(M); gb.tri(ap, p1, p0, k % 2 ? A : B); const q0 = v3(Math.cos(t0) * R0, 0, Math.sin(t0) * R0).applyMatrix4(M), q1 = v3(Math.cos(t1) * R0, 0, Math.sin(t1) * R0).applyMatrix4(M); gb.quad(q0, q1, p1, p0, k % 2 ? A : B, v3(Math.cos(t0 + 0.39), 0, Math.sin(t0 + 0.39))); } };
  for (let i = 0; i < 7; i++) { const s = KM(6.55 + i * 0.3), M = frame(s, -(13 + r() * 10), -1, 0); const y = footprint(M, 7, 7, 9); if (y == null) continue; M.elements[13] = y - 0.1; tent(M, [0xd8433c, 0x2f6fb8, 0x2e9b6b, 0xe0a030][i % 4], 0xf3ead8); }
  // brunn
  { const p = R.pos(KM(7.3), -12), M = new THREE.Matrix4().makeTranslation(p.x, H.terrainHeight(p.x, p.z), p.z); gb.add(new THREE.CylinderGeometry(1.3, 1.4, 1.0, 14), 0xbfa27a, at(M, 0, 0.5, 0)); for (const x of [-1.2, 1.2]) gb.add(boxAt(x, 0, 0, 0.15, 2.6, 0.15), wood, M); gb.add(boxAt(0, 2.5, 0, 2.6, 0.15, 0.15), wood, M); }
  // elstolpar längs ökenvägen
  const poles = [], wires = [], pg = new GB();
  pg.add(new THREE.CylinderGeometry(0.11, 0.15, 8, 6), 0x6b5038, H.M4(0, 4, 0)).add(boxAt(0, 7.2, 0, 0.12, 0.12, 2.4), 0x6b5038).add(boxAt(0, 7.3, -1.0, 0.1, 0.18, 0.1), 0xdddddd).add(boxAt(0, 7.3, 1.0, 0.1, 0.18, 0.1), 0xdddddd).add(boxAt(0, 7.3, 0, 0.1, 0.18, 0.1), 0xdddddd);
  let prev = null;
  for (let s = 0; s < R.L; s += 55) {
    const k = zoneK(s); if (k !== 'desert' && k !== 'pyramid') { prev = null; continue; }
    const M = frame(s, 13, 1); const y = H.terrainHeight(M.elements[12], M.elements[14]); M.elements[13] = y - 0.2; poles.push(M);
    const tops = [-1, 0, 1].map(z => v3(0, 7.45, z).applyMatrix4(M));
    if (prev) for (let w = 0; w < 3; w++) { const a = prev[w], b = tops[w]; for (let j = 0; j < 6; j++) { const t0 = j / 6, t1 = (j + 1) / 6, sag = t => Math.sin(Math.PI * t) * 1.1; wires.push(a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0 - sag(t0), a.z + (b.z - a.z) * t0, a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1 - sag(t1), a.z + (b.z - a.z) * t1); } }
    prev = tops;
  }
  if (poles.length) sc.add(instM(pg.build(), H.lambertVC, poles));
  if (wires.length) { const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)); sc.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x2a2a2a, transparent: true, opacity: 0.7 }))); }
  // vägskyltar
  const sign = (s, side, tex, w = 2.6, h = 1.3) => { const M = frame(s, side * 7.4, side, R.elev(s)); gb.add(boxAt(0, 0, -w * 0.35, 0.1, 2.6, 0.1), 0x9aa0a6, M).add(boxAt(0, 0, w * 0.35, 0.1, 2.6, 0.1), 0x9aa0a6, M).add(boxAt(-side * 0.04, 2.55, 0, 0.04, h + 0.1, w + 0.1), 0x8a9096, M); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex })); m.applyMatrix4(at(M, side * 0.02, 2.6 + h / 2, 0).multiply(new THREE.Matrix4().makeRotationY(side * Math.PI / 2))); sc.add(m); };
  sign(KM(2.0), 1, sandSign(['OASEN', '4 km'], '#2e8b57'));
  sign(KM(5.0), 1, sandSign(['PYRAMIDERNA', '8 km']));
  sign(KM(10.0), 1, sandSign(['FARAOS BACKE', '2,5 km · 100 hm'], '#b5562c'));
  sign(KM(17.0), 1, sandSign(['PALMSTADEN', '6 km'], '#c2185b'));
  const camelTex = H.canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(128, 14); g.lineTo(246, 236); g.lineTo(10, 236); g.closePath(); g.fill();
    g.strokeStyle = '#d32f2f'; g.lineWidth = 20; g.lineJoin = 'round'; g.beginPath(); g.moveTo(128, 26); g.lineTo(234, 228); g.lineTo(22, 228); g.closePath(); g.stroke();
    g.fillStyle = '#111'; g.beginPath(); g.ellipse(120, 160, 42, 22, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(112, 138, 20, 18, 0, 0, 7); g.fill();
    g.fillRect(156, 112, 12, 46); g.beginPath(); g.ellipse(170, 110, 14, 8, 0, 0, 7); g.fill(); for (const x of [88, 100, 136, 148]) g.fillRect(x, 170, 7, 40);
  });
  for (const sp of R.MOOSE) sign(sp.f * R.L - 220, sp.off > 0 ? 1 : -1, camelTex, 1.5, 1.5);
  const m = new THREE.Mesh(gb.build(), H.lambertVC); m.castShadow = H.HQ; m.receiveShadow = true; sc.add(m);
  world.events.push({ s: KM(6.3), kind: 'oasis', name: 'Oasen: palmer, flamingos och svalt vatten' });
}

// ---------- djur: kameler och flamingos ----------
let CAMEL = null;
function camelParts() {
  if (CAMEL) return CAMEL;
  const c = C(0xc39a66), dk = C(0x6b4f33), body = col => { const g = new GB();
    g.add(new THREE.SphereGeometry(1, 12, 9), col, H.M4(0, 2.05, 0, 0, 0, 0, 0.6, 0.62, 1.2)).add(new THREE.SphereGeometry(0.6, 10, 8), col, H.M4(0, 2.62, -0.1, 0, 0, 0, 0.95, 0.9, 1.15));
    g.add(segGeo(v3(0, 2.35, 0.95), v3(0, 2.05, 1.75), 0.32, 0.2, 8), col).add(segGeo(v3(0, 2.05, 1.75), v3(0, 3.0, 2.12), 0.2, 0.15, 8), col);
    g.add(boxAt(0, 2.93, 2.38, 0.28, 0.3, 0.72, 0.15), col).add(boxAt(0, 2.86, 2.74, 0.22, 0.2, 0.25), dk);
    for (const x of [-0.12, 0.12]) g.add(boxAt(x, 3.2, 2.15, 0.06, 0.16, 0.08), dk);
    g.add(segGeo(v3(0, 2.2, -1.15), v3(0, 1.4, -1.35), 0.06, 0.03, 5), dk);
    return g.build(); };
  const leg = new GB(); leg.add(segGeo(v3(0, 0, 0), v3(0, -0.95, 0.05), 0.15, 0.1, 6), c).add(segGeo(v3(0, -0.95, 0.05), v3(0, -1.8, 0), 0.09, 0.08, 6), c).add(boxAt(0, -1.85, 0.04, 0.22, 0.08, 0.3), dk);
  const blanket = new GB(); blanket.add(boxAt(0, 2.95, -0.1, 1.35, 0.12, 1.5), 0xc0392b).add(boxAt(0, 2.85, -0.1, 1.4, 0.1, 0.3), 0xf1c40f).add(boxAt(0, 2.85, 0.5, 1.4, 0.1, 0.25), 0x2e86c1);
  CAMEL = { body: body(c), body2: body(C(0xd8b07a)), leg: leg.build(), blanket: blanket.build() };
  return CAMEL;
}
function camel(saddle, light) {
  const P = camelParts(), g = new THREE.Group(); g.add(new THREE.Mesh(light ? P.body2 : P.body, H.lambertVC)); if (saddle) g.add(new THREE.Mesh(P.blanket, H.lambertVC));
  const legs = [[-0.32, 0.85], [0.32, 0.85], [-0.3, -0.85], [0.3, -0.85]].map(([x, z]) => { const L = new THREE.Group(); L.position.set(x, 1.88, z); L.add(new THREE.Mesh(P.leg, H.lambertVC)); g.add(L); return L; });
  g.userData.legs = legs; g.traverse(o => { o.castShadow = true; }); return g;
}
function flamingoGeo() {
  const gb = new GB(), pk = C(0xff8fb1), pk2 = C(0xff6f9c), bk = C(0x222222), lg = C(0xe86a8e), pale = C(0xf3d9c8);
  gb.add(new THREE.SphereGeometry(0.26, 10, 8), pk, H.M4(0, 1.05, 0, 0, 0, 0, 0.85, 0.75, 1.35)).add(new THREE.ConeGeometry(0.12, 0.35, 6), pk2, H.M4(0, 1.08, -0.42, -Math.PI / 2 - 0.3));
  gb.add(segGeo(v3(0, 1.12, 0.26), v3(0, 1.45, 0.34), 0.05, 0.04), pk).add(segGeo(v3(0, 1.45, 0.34), v3(0, 1.7, 0.2), 0.04, 0.035), pk).add(segGeo(v3(0, 1.7, 0.2), v3(0, 1.86, 0.3), 0.035, 0.035), pk);
  gb.add(new THREE.SphereGeometry(0.07, 8, 6), pk, H.M4(0, 1.88, 0.33)).add(segGeo(v3(0, 1.88, 0.38), v3(0, 1.83, 0.47), 0.03, 0.022, 5), pale).add(segGeo(v3(0, 1.83, 0.47), v3(0, 1.76, 0.52), 0.022, 0.01, 5), bk);
  gb.add(segGeo(v3(0.05, 0.95, 0), v3(0.05, 0.5, 0.02), 0.02, 0.018, 5), lg).add(segGeo(v3(0.05, 0.5, 0.02), v3(0.05, 0, 0), 0.018, 0.016, 5), lg);
  gb.add(segGeo(v3(-0.05, 0.95, 0), v3(-0.05, 0.62, -0.15), 0.02, 0.018, 5), lg).add(segGeo(v3(-0.05, 0.62, -0.15), v3(-0.05, 0.78, 0.04), 0.018, 0.016, 5), lg);
  return gb.build();
}
export function animals(world) {
  R.MOOSE.forEach((sp, i) => {
    const s0 = sp.f * R.L, caravan = i === 1, n = caravan ? 5 : 2;
    for (let k = 0; k < n; k++) {
      const cm = camel(caravan, k % 2 === 1); world.scene.add(cm);
      if (caravan) {
        const st = { s: s0 - 70 + k * 4.4 };
        world.anim.push((t, dt) => {
          st.s += (dt || 0) * 1.0; if (st.s > s0 + 150) st.s -= 220;
          const p = R.pos(st.s, sp.off + Math.sin(st.s * 0.02) * 2), q = R.pos(st.s + 2, sp.off + Math.sin((st.s + 2) * 0.02) * 2);
          cm.position.set(p.x, H.terrainHeight(p.x, p.z) - 0.05, p.z); cm.lookAt(q.x, cm.position.y, q.z);
          const ph = st.s * 2.2; cm.userData.legs.forEach((L, j) => { L.rotation.x = Math.sin(ph + (j === 0 || j === 3 ? 0 : Math.PI)) * 0.32; }); cm.position.y += Math.abs(Math.sin(ph)) * 0.06;
        });
      } else {
        const p = R.pos(s0 + k * 7, sp.off + k * 3); cm.position.set(p.x, H.terrainHeight(p.x, p.z) - 0.05, p.z);
        const q = R.pos(s0, 0); cm.lookAt(q.x, cm.position.y, q.z); cm.rotateY(0.8 * (k ? 1 : -1) + i);
        const ph = i * 3 + k; world.anim.push(t => { cm.rotation.z = Math.sin(t * 0.8 + ph) * 0.015; });
      }
    }
    world.events.push({ s: s0, kind: caravan ? 'caravan' : 'camel', name: caravan ? 'En kamelkaravan vandrar genom öknen!' : 'Kameler vid vägkanten!' });
  });
  // flamingos i oasens grunda vatten
  const lk = R.LAKES[0], pts = [], rr = R.rng(66);
  for (let i = 0; i < 40 && pts.length < 18; i++) {
    const a = 2.2 + rr() * 2.2;
    for (let q = 1.12; q > 0.6; q -= 0.02) {
      const u = Math.cos(a) * q, v = Math.sin(a) * q, x = lk.x + u * lk.ra * lk.tx - v * lk.rb * lk.tz, z = lk.z + u * lk.ra * lk.tz + v * lk.rb * lk.tx;
      const y = H.terrainHeight(x, z); if (y < R.WATER - 0.25 && y > R.WATER - 1.4) { pts.push([x, R.WATER - 0.3, z, rr()]); break; }
    }
  }
  world.instanced(flamingoGeo(), H.lambertVC, pts, p => 0.9 + p[3] * 0.2, { shadow: true });
}

// ---------- pyramider, lejonstaty, obelisker och ruiner ----------
let SITES = null;
export function sites() {
  if (SITES) return SITES;
  // vid toppen av Faraos backe (km 12,3–13,5 på banskissen)
  const want = [{ f: OKF(12.95), off: 250, S: 200, k: 0.64, cap: true }, { f: OKF(13.5), off: 225, S: 160, k: 0.64 }, { f: OKF(12.75), off: -190, S: 90, k: 0.62 }, { f: OKF(12.35), off: -120, S: 30, k: 0.6 }, { f: OKF(12.45), off: -118, S: 27, k: 0.6 }, { f: OKF(12.55), off: -122, S: 24, k: 0.6 }];
  const list = want.map(w => { let off = w.off, p; for (let t = 0; t < 40; t++) { p = R.pos(w.f * R.L, off); if (R.nearest(p.x, p.z, 8).d > w.S * 0.72 + 26) break; off += Math.sign(off) * 12; } return { x: p.x, z: p.z, S: w.S, Hh: w.S * w.k, cap: w.cap }; });
  const sp = R.pos(KM(12.25), 66), q = R.pos(KM(12.25), 0); list.sphinx = { x: sp.x, z: sp.z, yaw: Math.atan2(q.x - sp.x, q.z - sp.z) };
  SITES = list; return list;
}
export function pads() {
  const S = sites(), out = [];
  for (const p of S) { p.y = H.terrainHeight(p.x, p.z); out.push({ x: p.x, z: p.z, h: p.y, r0: p.S * 0.78, r1: p.S * 1.3 + 40 }); }
  const sx = S.sphinx; sx.y = H.terrainHeight(sx.x, sx.z); out.push({ x: sx.x, z: sx.z, h: sx.y, r0: 36, r1: 80 });
  return out;
}
function pyramidGeo(S, Hh, T = 12) {
  const h = S / 2, A = [v3(-h, 0, h), v3(h, 0, h), v3(h, 0, -h), v3(-h, 0, -h)], top = v3(0, Hh, 0), pos = [], nor = [], uv = [];
  for (let i = 0; i < 4; i++) {
    const a = A[i], b = A[(i + 1) % 4], n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(top, a)).normalize();
    for (const v of [a, b, top]) { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); }
    uv.push(0, 0, S / T, 0, S / 2 / T, Hh / T);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}
function sphinxGeo() {
  const gb = new GB(), c1 = C(0xcfa46c), c2 = C(0xbf955f), c3 = C(0x9c7346), dk = C(0x5a4128);
  gb.add(boxAt(0, 0, 0, 14, 2, 38), c3).add(new THREE.CapsuleGeometry(4.2, 14, 4, 14), c1, H.M4(0, 6.4, -2.5, Math.PI / 2, 0, 0, 1, 1, 0.85));
  gb.add(new THREE.SphereGeometry(4.6, 14, 10), c1, H.M4(0, 6.0, -10, 0, 0, 0, 1, 0.92, 1.1));
  for (const x of [-3.7, 3.7]) { gb.add(boxAt(x, 2, -8.5, 2.2, 3.2, 8), c2).add(boxAt(x * 0.75, 2, 9.5, 2.5, 2.8, 11), c2).add(boxAt(x * 0.75, 2, 15.6, 2.9, 1.8, 2.6), c1); }
  gb.add(boxAt(0, 3, 6, 8.2, 8.2, 5.5), c1).add(boxAt(0, 10.8, 7.4, 3.9, 4.4, 3.9), c1);
  gb.add(boxAt(0, 13.4, 6.9, 5.0, 2.6, 4.4), c2).add(boxAt(0, 15.9, 6.9, 4.4, 0.6, 4.0), c2);
  for (const x of [-2.25, 2.25]) gb.add(boxAt(x, 9.6, 8.1, 0.8, 4.2, 1.8, 0, 0, x > 0 ? -0.06 : 0.06), c2);
  for (let k = 0; k < 6; k++) gb.add(boxAt(0, 13.6 + k * 0.4, 9.12, 5.02, 0.12, 0.04), c3);
  gb.add(boxAt(0, 11.8, 9.35, 0.6, 1.0, 0.6), c2);
  for (const x of [-0.85, 0.85]) gb.add(boxAt(x, 12.9, 9.36, 0.75, 0.32, 0.08), dk);
  gb.add(boxAt(0, 11.15, 9.36, 1.3, 0.2, 0.08), dk).add(boxAt(4.3, 2, -14, 0.8, 0.6, 9, 0, 0.2), c2);
  return gb.build();
}
export function pyramids(world) {
  const sc = world.scene, S = sites(), st = stoneTex();
  const mat = H.HQ ? new THREE.MeshStandardMaterial({ map: st.map, normalMap: st.nor, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.93, emissive: 0x6a4420, emissiveIntensity: 0 }) : new THREE.MeshLambertMaterial({ map: st.map, emissive: 0x6a4420, emissiveIntensity: 0 });
  const gold = H.HQ ? new THREE.MeshStandardMaterial({ color: 0xffc94a, metalness: 1, roughness: 0.25, emissive: 0xffa020, emissiveIntensity: 0 }) : new THREE.MeshLambertMaterial({ color: 0xffc94a, emissive: 0xffa020, emissiveIntensity: 0 });
  for (const p of S) {
    const m = new THREE.Mesh(pyramidGeo(p.S, p.Hh), mat); m.position.set(p.x, p.y - 1.5, p.z); m.castShadow = true; m.receiveShadow = true; m.userData.keepMat = true; sc.add(m);
    if (p.cap) { const capH = p.Hh * 0.07, cg = new THREE.ConeGeometry(p.S * capH / p.Hh / Math.SQRT2 * 1.06, capH * 1.06, 4); cg.rotateY(Math.PI / 4); const cm = new THREE.Mesh(cg, gold); cm.position.set(p.x, p.y - 1.5 + p.Hh - capH * 0.97 + capH * 0.53, p.z); cm.userData.keepMat = true; sc.add(cm); }
  }
  world.night.push(ph => { mat.emissiveIntensity = ph * 0.55; gold.emissiveIntensity = ph * 0.9; });
  // lejonstatyn
  const sx = S.sphinx, sp = new THREE.Mesh(sphinxGeo(), H.lambertVC); sp.position.set(sx.x, sx.y - 0.8, sx.z); sp.rotation.y = sx.yaw; sp.scale.setScalar(1.5); sp.castShadow = true; sp.receiveShadow = true; sc.add(sp);
  // obelisker vid backens start och topp, pelarruiner på platån
  const gb = new GB(), c2 = C(0xcdb48e), c3 = C(0xb09a7a), au = C(0xe0b040);
  const climb = R.SEGMENTS[2];
  for (const s of [climb.a + 14, climb.b + 14]) for (const side of [-1, 1]) {
    const M = frame(s, side * 9, side, R.elev(s) - 0.4);
    gb.add(boxAt(0, 0, 0, 2.6, 1.2, 2.6), c3, M).add(new THREE.CylinderGeometry(0.55, 0.9, 13, 4), c2, at(M, 0, 7.7, 0).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 4)));
    gb.add(new THREE.ConeGeometry(0.62, 1.4, 4), au, at(M, 0, 14.9, 0).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 4)));
  }
  const r = R.rng(321);
  for (let s = climb.b - 260; s < climb.b + 300; s += 15) for (const side of [-1, 1]) { // pelargång över toppen
    if (r() < 0.25) continue; const M = frame(s, side * (17 + r() * 3), side, 0), y = H.terrainHeight(M.elements[12], M.elements[14]); M.elements[13] = y - 0.3;
    const broken = r() < 0.4, h = broken ? 1.5 + r() * 3.5 : 7.5 + r() * 1.5;
    gb.add(boxAt(0, 0, 0, 2.2, 0.7, 2.2), c3, M).add(new THREE.CylinderGeometry(0.75, 0.85, h, 12), c2, at(M, 0, 0.7 + h / 2, 0));
    if (!broken) gb.add(boxAt(0, 0.7 + h, 0, 2.1, 0.8, 2.1), c3, M);
    else gb.add(new THREE.CylinderGeometry(0.75, 0.75, 2.2, 12), c2, at(M, 2.4, 0.7, 1.5).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)));
  }
  const m = new THREE.Mesh(gb.build(), H.lambertVC); m.castShadow = H.HQ; m.receiveShadow = true; sc.add(m);
  world.events.push({ s: KM(11.6), kind: 'pyramid', name: 'Pyramiderna reser sig vid toppen!' });
  world.events.push({ s: KM(12.1), kind: 'sphinx', name: 'Lejonstatyn vaktar Faraos backe' });
}
export function climbTop(world, climb) { // tältkafé med lyktor på toppen
  const gb = new GB(), M = frame(climb.b + 45, -30, -1, 0), y = H.terrainHeight(M.elements[12], M.elements[14]); M.elements[13] = y - 0.1;
  const n = 10, A = C(0xc0392b), B = C(0xf6ecd6), R0 = 6, h = 5;
  for (let k = 0; k < n; k++) { const t0 = k / n * 6.283, t1 = (k + 1) / n * 6.283; gb.tri(v3(0, h, 0).applyMatrix4(M), v3(Math.cos(t1) * R0, 2.6, Math.sin(t1) * R0).applyMatrix4(M), v3(Math.cos(t0) * R0, 2.6, Math.sin(t0) * R0).applyMatrix4(M), k % 2 ? A : B); }
  for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; gb.add(boxAt(Math.cos(a) * 5.6, 0, Math.sin(a) * 5.6, 0.12, 2.7, 0.12), 0x6b4f34, M); }
  for (let k = 0; k < 4; k++) gb.add(new THREE.CylinderGeometry(0.6, 0.6, 0.08, 12), 0x8a6a48, at(M, (k % 2 - 0.5) * 4, 0.8, (Math.floor(k / 2) - 0.5) * 4)).add(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 5), 0x6b4f34, at(M, (k % 2 - 0.5) * 4, 0.4, (Math.floor(k / 2) - 0.5) * 4));
  const m = new THREE.Mesh(gb.build(), H.lambertVC); m.castShadow = H.HQ; world.scene.add(m);
  const lm = new THREE.MeshBasicMaterial({ color: 0xffb35a }), lanterns = [];
  for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283 + 0.2; lanterns.push(at(M, Math.cos(a) * 6.1, 2.4, Math.sin(a) * 6.1)); }
  const lmesh = instM(new THREE.SphereGeometry(0.22, 8, 6), lm, lanterns, false); lmesh.userData.keepMat = true; world.scene.add(lmesh);
  world.night.push(ph => lm.color.set(0xffb35a).multiplyScalar(0.7 + ph * 3));
}

// ---------- havet: jakter och segelbåtar ----------
export function yachts(world) {
  const sc = world.scene, r = R.rng(919);
  const sh = new THREE.Shape(); sh.moveTo(-1.3, 5); sh.lineTo(1.3, 5); sh.lineTo(1.4, -2); sh.lineTo(0, -6.2); sh.lineTo(-1.4, -2); sh.closePath();
  const hull = new THREE.ExtrudeGeometry(sh, { depth: 1.4, bevelEnabled: false }); hull.rotateX(-Math.PI / 2); hull.translate(0, -0.45, 0);
  const band = new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: false }); band.rotateX(-Math.PI / 2); band.scale(1.02, 1, 1.01); band.translate(0, 0.25, 0);
  const yg = new GB(); yg.add(hull, 0xfafafa).add(band, 0x1d3557).add(boxAt(0, 0.95, -0.8, 2.1, 0.95, 4.8), 0xf4f4f4).add(boxAt(0, 1.2, -0.6, 2.14, 0.38, 4.2), 0x223040).add(boxAt(0, 1.9, -1.4, 1.8, 0.55, 2.4), 0xffffff).add(boxAt(0, 2.45, -1.7, 0.08, 1.6, 0.08), 0xcccccc);
  const yacht = yg.build();
  const sailG = new GB(); sailG.add(new THREE.BoxGeometry(1.5, 0.6, 5.5), 0xffffff, H.M4(0, 0.15, 0)).add(new THREE.CylinderGeometry(0.06, 0.06, 8, 5), 0x999999, H.M4(0, 4.4, 0.4));
  sailG.tri(v3(0, 0.9, 0.5), v3(0, 8.2, 0.5), v3(0, 0.9, -2.4), C(0xffffff)); sailG.tri(v3(0, 0.9, 0.5), v3(0, 0.9, -2.4), v3(0, 8.2, 0.5), C(0xffffff));
  const sail = sailG.build();
  let n = 0;
  for (let i = 0; i < 80 && n < 18; i++) {
    const s = (0.7 + r() * 0.26) * R.L; if (!seaLeft(s)) continue; const so = shoreOff(s); if (!so) continue;
    const p = R.pos(s, -(so + 230 + r() * 700)); if (H.terrainHeight(p.x, p.z) > R.WATER - 3) continue;
    const g = new THREE.Mesh(r() < 0.6 ? yacht : sail, H.lambertVC); g.position.set(p.x, R.WATER, p.z); g.rotation.y = r() * 6.28; g.castShadow = H.HQ; sc.add(g); n++;
    const sp = 1 + r() * 2, w = (r() < 0.5 ? -1 : 1) * sp / (180 + r() * 200), ph = r() * 6;
    world.anim.push((t, dt) => { dt = dt || 0; g.rotation.y += w * dt; g.translateZ(sp * dt); g.rotation.z = Math.sin(t + ph) * 0.04; g.position.y = R.WATER + Math.sin(t * 1.1 + ph) * 0.12; });
  }
  world.events.push({ s: KM(20.6), kind: 'sea', name: 'Turkost hav och vita jakter ute på vattnet!' });
}

// ---------- avlägsna mesaberg och sanddyner ----------
export function mesas(world) {
  const rnd = R.rng(717), B = R.BOUNDS, cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2, parts = [];
  const seaAng = []; for (let i = 0; i < R.NS; i += 20) { const f = i / R.NS; if (f > OKF(14.6) && f < 0.99) seaAng.push(Math.atan2(R.raw.PZ[i] - cz, R.raw.PX[i] - cx)); }
  const nearSea = a => seaAng.some(b => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.25);
  for (let i = 0; i < 54; i++) {
    const a = i / 54 * 6.283 + rnd() * 0.1; if (nearSea(a)) continue;
    const rr = Math.max(B.x1 - B.x0, B.z1 - B.z0) * 0.5 + 2600 + rnd() * 1300, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
    if (rnd() < 0.5) { const h = 140 + rnd() * 240, w = 450 + rnd() * 700; parts.push([new THREE.CylinderGeometry(w * 0.62, w, h, 7, 1), 0xb27a50, H.M4(x, h / 2 - 60, z, 0, rnd() * 3, 0)]); parts.push([new THREE.CylinderGeometry(w * 0.63, w * 0.66, h * 0.12, 7, 1), 0xd29a68, H.M4(x, h * 0.88 - 60, z, 0, rnd() * 3, 0)]); }
    else { const h = 90 + rnd() * 140, w = 1100 + rnd() * 900; parts.push([new THREE.ConeGeometry(w, h, 5, 1), 0xd8b07a, H.M4(x, h / 2 - 50, z, 0, rnd() * 3, 0, 1, 1, 0.5)]); }
  }
  const m = new THREE.Mesh(H.merge(parts), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })); world.mountains = m; world.scene.add(m);
}
