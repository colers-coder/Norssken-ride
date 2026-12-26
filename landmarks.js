// Ökenkustens landmärken efter banskissen: hängbron över kanjonen, valvbågen och klippor i havet,
// de jättelika huvudena i klippan med flaskan, vägräcken och luftballonger.
// Allt är egna, påhittade former (inga kopior av verkliga platser eller personer).
let H, THREE, R;
export function init(h) { H = h; THREE = h.THREE; R = h.R; }

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const km = k => k / 29.1 * R.L;
// ram vid vägen: x längs vägen, y upp, z åt höger
function rf(s, off = 0, y) {
  const p = R.pos(s, off), [tx, tz] = R.tangent(s);
  const m = new THREE.Matrix4().makeBasis(v3(tx, 0, tz), v3(0, 1, 0), v3(-tz, 0, tx));
  m.setPosition(p.x, y ?? p.y, p.z); return m;
}
const T = (M, x, y, z) => M.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
function cyl(a, b, r0, r1 = r0, n = 8) { // cylinder från punkt a till punkt b
  const d = new THREE.Vector3().subVectors(b, a), l = d.length(), g = new THREE.CylinderGeometry(r1, r0, l, n, 1);
  g.translate(0, l / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), d.normalize())); g.translate(a.x, a.y, a.z); return g;
}
// sandstensskikt efter höjd
const STRATA = [0xb4522e, 0xcf7442, 0x9a4026, 0xe0a070, 0xc26238, 0x86391f, 0xd88a55];
function strataColors(g, scale = 0.11, noise = 0, pal = STRATA) {
  const p = g.attributes.position, n = p.count, col = new Float32Array(n * 3), c = new THREE.Color(), c2 = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const t = p.getY(i) * scale + (noise ? H.fbm(p.getX(i) * 0.02, p.getZ(i) * 0.02, 2) * noise : 0), j = Math.floor(t), f = t - j, L = pal.length;
    c.set(pal[((j % L) + L) % L]).lerp(c2.set(pal[(((j + 1) % L) + L) % L]), H.smooth(0.75, 1, f));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
}
function rockify(g, amp, f = 0.05, seed = 0) { // knöligt berg: flytta hörnen längs normalen med brus
  g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals();
  const p = g.attributes.position, nn = g.attributes.normal;
  // samma position ska få samma förskjutning så att ytan hänger ihop
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = (H.fbm(x * f + seed, z * f - seed + y * f * 0.7, 3) - 0.1) * amp + H.fbm(x * f * 4, y * f * 4 + z * f * 4, 2) * amp * 0.25;
    const l = Math.hypot(x, z) || 1; p.setXYZ(i, x + x / l * d, y + d * 0.3, z + z / l * d);
  }
  g.computeVertexNormals(); return g;
}

export function build(world) {
  bridge(world);
  seaArch(world);
  carvedHeads(world);
  guardrails(world);
  balloons(world);
}

// ---------- hängbron över kanjonen ----------
function bridge(world) {
  const C = H.CAN, s0 = C.s, half = C.half, ut = C.w0 + 82, parts = [], L = H.MT.L;
  const conc = 0xc9c1b2, steel = 0x59606b, rail = 0xb8bec6, dark = 0x2c3038;
  const ry = s => R.elev(s);
  // brobana: lådbalk under vägen
  for (let u = -half - 4; u < half + 4; u += 6) { const s = s0 + u + 3, M = rf(s, 0, ry(s)); parts.push([new THREE.BoxGeometry(6.1, 2.4, 10.6), steel, T(M, 0, -1.45, 0), null]); parts.push([new THREE.BoxGeometry(6.1, 0.5, 11.2), conc, T(M, 0, -0.2, 0), L.concrete]); }
  // räcken
  for (const v of [-5.4, 5.4]) {
    for (let u = -half; u <= half; u += 2.5) { const s = s0 + u, M = rf(s, v, ry(s)); parts.push([new THREE.BoxGeometry(0.09, 1.1, 0.09), rail, T(M, 0, 0.55, 0), null]); }
    for (let u = -half; u < half; u += 6) { const s = s0 + u + 3, M = rf(s, v, ry(s)); parts.push([new THREE.BoxGeometry(6.05, 0.12, 0.14), rail, T(M, 0, 1.1, 0), null]); parts.push([new THREE.BoxGeometry(6.05, 0.08, 0.08), rail, T(M, 0, 0.6, 0), null]); }
  }
  // pyloner vid kanjonens kanter
  const top = Math.max(ry(s0 - ut), ry(s0 + ut)) + 58, legs = [];
  for (const u of [-ut, ut]) {
    const s = s0 + u, y0 = ry(s) - 9;
    for (const v of [-7, 7]) { const M = rf(s, v, y0); const hh = top - y0; const g = new THREE.CylinderGeometry(1.15, 1.75, hh, 4, 1); g.rotateY(Math.PI / 4); g.translate(0, hh / 2, 0); parts.push([g, conc, M, L.concrete]); legs.push(M); }
    for (const [dy, hh] of [[ry(s) - 3.2 - y0, 2.2], [top - y0 - 30, 2.6], [top - y0 - 4, 3.4]]) { const M = rf(s, 0, y0 + dy); parts.push([new THREE.BoxGeometry(2.6, hh, 15.2), conc, M, L.concrete]); }
    const M = rf(s, 0, top); parts.push([new THREE.BoxGeometry(3.4, 1.2, 16.4), conc, M, L.concrete]);
  }
  // bärkablar och hängare
  const cableY = u => { const a = Math.abs(u); if (a <= ut) { const low = ry(s0) + 2.6; return low + (top - 1 - low) * (u / ut) ** 2; } const t = (a - ut) / 75; return top - 1 + (ry(s0 + Math.sign(u) * (ut + 75)) - 1 - (top - 1)) * t; };
  const lights = [];
  for (const v of [-6.6, 6.6]) {
    let prev = null;
    for (let u = -ut - 75; u <= ut + 75; u += 5) { const s = s0 + u, p = R.pos(s, v); p.y = cableY(u); if (prev) parts.push([cyl(prev, p, 0.42, 0.42, 6), dark, null, null]); prev = p; if (Math.abs(u) <= ut && Math.round(u) % 15 === 0) lights.push(p.clone()); }
    for (let u = -ut + 6; u < ut - 3; u += 6) { const s = s0 + u, a = R.pos(s, v), b = a.clone(); a.y = ry(s) + 0.4; b.y = cableY(u); parts.push([cyl(a, b, 0.07, 0.07, 4), dark, null, null]); }
    for (const sg of [-1, 1]) { const s = s0 + sg * (ut + 75), M = rf(s, v, ry(s) - 3); parts.push([new THREE.BoxGeometry(9, 5, 5), conc, M, L.concrete]); } // förankring
  }
  const m = new THREE.Mesh(H.merge(parts), world.detMat); m.castShadow = H.HQ; m.receiveShadow = true; world.scene.add(m);
  // lampor längs kablarna (tänds på natten)
  const lm = new THREE.MeshBasicMaterial({ color: 0xfff0c8 }), lg = new THREE.SphereGeometry(0.85, 8, 6), li = new THREE.InstancedMesh(lg, lm, lights.length);
  lights.forEach((p, i) => li.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y + 0.5, p.z))); li.userData.keepMat = true; world.scene.add(li);
  world.night.push(ph => lm.color.set(0x8a8070).lerp(new THREE.Color(0xfff0c8).multiplyScalar(3.5), ph));
  world.events.push({ s: s0 - 420, kind: 'bridge', name: `Kanjonbron! ${Math.round((R.elev(s0) - R.WATER) / 10) * 10} meter ner till floden` });
}

// ---------- valvbågen och klippor i havet ----------
function shoreAt(s) { for (let o = 12; o < 600; o += 4) { const p = R.pos(s, -o); if (H.terrainHeight(p.x, p.z) < R.WATER - 1) return o; } return 0; }
function seaArch(world) {
  const parts = [], rnd = R.rng(4242), L = H.MT.L;
  // valvbåge: tjock, knölig båge av röd sandsten som står i vattnet
  const sA = km(18.0), so = shoreAt(sA) || 60, pA = R.pos(sA, -(so + 95)), q = R.pos(sA - 650, 0);
  // valvets öppning vänds mot dig när du kommer längs kusten, så att du ser igenom bågen
  const yaw = Math.atan2(q.x - pA.x, q.z - pA.z), M0 = new THREE.Matrix4().compose(v3(pA.x, R.WATER - 6, pA.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), v3(1, 1, 1));
  { const span = 95, hgt = 78, n = 22, pts = [];
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI; pts.push(v3(-Math.cos(a) * span / 2, Math.sin(a) * hgt, 0)); }
    const curve = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(curve, 40, 17, 12, false);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < 0) p.setY(i, y * 0.2); } // fötterna ner i vattnet
    const r = rockify(g, 9, 0.035, 3); r.applyMatrix4(M0); r.translate(0, 0, 0); strataColors(r, 0.09, 1.2); parts.push([r, null, null, L.rock]);
    // fötter breddas ner mot vattnet
    for (const x of [-span / 2, span / 2]) { const f = rockify(new THREE.CylinderGeometry(19, 26, 34, 10, 4), 7, 0.05, x); f.translate(x, 10, 0); f.applyMatrix4(M0); strataColors(f, 0.09, 1.2); parts.push([f, null, null, L.rock]); }
  }
  // fristående klippor (pelare) längs kusten
  for (let k = 0; k < 9; k++) {
    const s = km(16.4 + k * 0.42 + rnd() * 0.2), o = shoreAt(s); if (!o) continue;
    const hh = 18 + rnd() * 34, rr = 7 + rnd() * 10, M = rf(s, -(o + 30 + rnd() * 120), R.WATER - 6);
    const g = rockify(new THREE.CylinderGeometry(rr * 0.7, rr, hh + 6, 8, 5), rr * 0.35, 0.07, k * 7); g.translate(0, (hh + 6) / 2, 0); g.applyMatrix4(M); strataColors(g, 0.1, 1); parts.push([g, null, null, L.rock]);
  }
  const g = H.merge(parts);
  const m = new THREE.Mesh(g, world.detMat); m.castShadow = H.HQ; m.receiveShadow = true; world.scene.add(m);
  world.events.push({ s: sA - 300, kind: 'arch', name: 'Klippbågen ute i havet!' });
}

// ---------- jättelika huvuden i klippan och flaskan ----------
function stoneHead(look, extra) {
  const g = H.BD.headGeo(H.BD.makeLook(look)), parts = [[g]];
  if (extra.helmet) { const hg = new THREE.SphereGeometry(0.1, 26, 12, 0, Math.PI * 2, 0, Math.PI * 0.56); const hp = hg.attributes.position; for (let i = 0; i < hp.count; i++) { const z = hp.getZ(i); if (z < 0) hp.setZ(i, z * (1.18 + 0.25 * Math.max(0, -hp.getY(i)) / 0.1)); } hg.scale(1.04, 0.86, 1.22); hg.rotateX(-0.12); hg.translate(0, 0.042, -0.012); parts.push([hg]);
    for (const x of [-0.035, 0, 0.035]) parts.push([new THREE.BoxGeometry(0.012, 0.012, 0.16), new THREE.Matrix4().makeTranslation(x, 0.128, -0.01)]); } // ventilationsåsar
  if (extra.glasses) { const gl = H.glassesGeo(); gl.scale(0.9, 1.2, 1.0); gl.translate(0, 0.004, 0.004); parts.push([gl]); }
  const out = [];
  for (const [p, m] of parts) { const x = p.index ? p.toNonIndexed() : p; if (m) x.applyMatrix4(m); x.deleteAttribute('uv'); if (!x.attributes.color) { const n = x.attributes.position.count; x.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.5), 3)); } out.push(x); }
  return out;
}
function toStone(g, base, k = 0.35) { // färgerna blir sten, ljusa och mörka partier finns kvar som skuggning
  const c = g.attributes.color, b = new THREE.Color(base);
  for (let i = 0; i < c.count; i++) { const l = 0.3 * c.getX(i) + 0.55 * c.getY(i) + 0.15 * c.getZ(i), f = 0.82 + (l - 0.5) * k; c.setXYZ(i, b.r * f, b.g * f, b.b * f); }
  return g;
}
const SANDSTONE = [0xb96f48, 0xcc8b5f, 0xa65d3c, 0xdcae82, 0xc07a52, 0x94553a, 0xd59a6c];
function carvedHeads(world) {
  // klippan står till höger efter oasen och vänds mot vägen en bit före, så att du ser ansiktena när du närmar dig
  const s = km(8.45), parts = [], L = H.MT.L, stone = 0xc99a6c;
  const p0 = R.pos(s, 400), y0 = H.terrainHeight(p0.x, p0.z) - 6, q = R.pos(km(7.95), 0);
  const yaw = Math.atan2(q.x - p0.x, q.z - p0.z), B = new THREE.Matrix4().compose(v3(p0.x, y0, p0.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), v3(1, 1, 1));
  const rnd = R.rng(808), zb = H.SC.ok ? -20 : 0; // de skannade klipporna (desert.js) täcker framsidan
  const add = (g, sc = 0.075, nz = 1.3) => { g.applyMatrix4(B); strataColors(g, sc, nz, SANDSTONE); parts.push([g, null, null, L.rock]); };
  // klippväggen bakom huvudena: bred, knölig och lite bakåtlutad, med platt topp
  { const g = new THREE.BoxGeometry(200, 104, 60, 24, 12, 5), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 52, z = p.getZ(i); p.setZ(i, z - y * 0.12 + (z > 0 ? 0 : -6)); } // lutar bakåt
    const r = rockify(g, 7, 0.045, 3); r.translate(0, 50, -48 + zb); add(r); }
  // buttar och en platå runt omkring
  for (const [x, z, rt, rb, h] of [[-128, -62, 34, 50, 92], [130, -58, 38, 54, 98], [-188, -86, 24, 40, 64], [190, -84, 22, 38, 58], [0, -150, 120, 150, 84], [-95, -130, 60, 80, 76], [100, -135, 62, 84, 80]]) {
    const g = rockify(new THREE.CylinderGeometry(rt, rb, h + 12, 18, 9), Math.min(rt, 26) * 0.32, 0.05, x * 0.1 + z); g.translate(x, (h + 12) / 2 - 12, z + zb); add(g);
  }
  // rasbranter (stenblock) vid foten
  for (let k = 0; k < (H.SC.ok ? 0 : 16); k++) {
    const x = -175 + k * 23 + (rnd() - 0.5) * 12, r0 = 8 + rnd() * 12, g = rockify(new THREE.IcosahedronGeometry(r0, 2), r0 * 0.35, 0.09, k * 3);
    g.scale(1.3, 0.55, 1); g.translate(x, 0, -10 + (Math.abs(x) < 85 ? -6 : 8) + rnd() * 10); add(g, 0.12, 0.6);
  }
  // två huvuden ur klippan: ett med långt hår, ett med skägg, hjälm och solglasögon (påhittade ansikten)
  const S = 200; // 0,24 m huvud → ca 48 m
  const heads = [[{ hairStyle: 'long', beard: 'stubble', skin: 0xffffff, hair: 0xb8b8b8 }, {}, -46], [{ hairStyle: 'short', beard: 'full', skin: 0xffffff, hair: 0x8a8a8a }, { helmet: true, glasses: true }, 44]];
  for (const [look, ex, x] of heads) {
    for (const g of stoneHead(look, ex)) { g.scale(S, S, S); g.translate(x, 62, -2); g.applyMatrix4(B); toStone(g, stone); parts.push([g, null, null, L.rock]); }
    // hals och axlar som går in i berget
    const n = rockify(new THREE.CylinderGeometry(14, 34, 38, 12, 4), 3, 0.06, x); n.translate(x, 22, -14); n.applyMatrix4(B); toStone(strataColors(n, 0.05, 0, SANDSTONE), stone, 0.6); parts.push([n, null, null, L.rock]);
  }
  // flaskan som står på klippan
  const prof = [[0, 0], [7.5, 0], [8, 1], [8, 26], [7.2, 30], [4, 36], [3, 40], [3, 50], [3.6, 51], [3.6, 53], [0, 53]].map(([r, y]) => new THREE.Vector2(r, y));
  const bt = new THREE.LatheGeometry(prof, 18); bt.translate(-128, 78, -62); bt.applyMatrix4(B); const bc = new Float32Array(bt.attributes.position.count * 3); const cs = new THREE.Color(stone); for (let i = 0; i < bc.length; i += 3) bc.set([cs.r, cs.g, cs.b], i); bt.setAttribute('color', new THREE.BufferAttribute(bc, 3)); parts.push([bt, null, null, L.rock]);
  const g = H.merge(parts);
  const m = new THREE.Mesh(g, world.detMat); m.castShadow = H.HQ; m.receiveShadow = true; world.scene.add(m);
  world.events.push({ s: km(7.7), kind: 'heads', name: 'Jättarna i klippan tittar ner på dig!' });
}

// ---------- vägräcken i backen, kanjonen och längs klippkusten ----------
function guardrails(world) {
  const C = H.CAN, a = km(10.6), b = km(20.3), posts = [], P = v3(), Q = v3();
  const pos = [], nor = [], col = [], c = new THREE.Color(0xb9c0c8), dk = new THREE.Color(0x7b828c);
  for (const side of [-1, 1]) {
    let prev = null;
    for (let s = a; s <= b; s += 4) {
      const skip = Math.abs(s - C.s) < C.half + 6 || (s > km(12.2) && s < km(13.75)); // bron har egna räcken; toppen har publik och ruiner
      if (skip) { prev = null; continue; }
      R.pos(s, side * 5.7, P); const y = R.elev(s);
      if (prev) { // två band: övre och undre kant av räcket
        for (const [h0, h1, cc] of [[0.55, 0.76, c], [0.76, 0.86, dk]]) {
          const a0 = v3(prev.x, prev.y + h0, prev.z), a1 = v3(P.x, y + h0, P.z), b1 = v3(P.x, y + h1, P.z), b0 = v3(prev.x, prev.y + h1, prev.z);
          const n = new THREE.Vector3().subVectors(a1, a0).cross(new THREE.Vector3().subVectors(b0, a0)).normalize();
          for (const flip of [1, -1]) { const tri = flip > 0 ? [a0, a1, b1, a0, b1, b0] : [a0, b1, a1, a0, b0, b1]; for (const v of tri) { pos.push(v.x, v.y, v.z); nor.push(n.x * flip, n.y * flip, n.z * flip); col.push(cc.r, cc.g, cc.b); } }
        }
      }
      prev = v3(P.x, y, P.z);
      if (Math.round(s) % 2 === 0) posts.push(new THREE.Matrix4().makeTranslation(P.x, y + 0.4, P.z));
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = H.HQ ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.35, side: THREE.DoubleSide }) : new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const m = new THREE.Mesh(g, mat); m.userData.keepMat = true; m.receiveShadow = true; world.scene.add(m);
  const pm = H.HQ ? new THREE.MeshStandardMaterial({ color: 0x8a919b, metalness: 0.6, roughness: 0.5 }) : new THREE.MeshLambertMaterial({ color: 0x8a919b });
  const pi = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.85, 0.12), pm, posts.length); posts.forEach((M, i) => pi.setMatrixAt(i, M)); pi.userData.keepMat = true; pi.receiveShadow = true; world.scene.add(pi);
}

// ---------- luftballonger över kanjonen ----------
function balloons(world) {
  const C = H.CAN, rnd = R.rng(5151);
  const schemes = [[0xff4f4f, 0xffd23f, 0xff9a3c], [0x3fd2c7, 0xffffff, 0x2f7de0], [0xa04bff, 0xff4fd8, 0xffd23f], [0x58d68d, 0xfff0a8, 0x2fa8e0], [0xff6fa8, 0xffffff, 0x7a6cff], [0xffb347, 0xd32f2f, 0xfff0a8]];
  const prof = []; for (let i = 0; i <= 16; i++) { const t = i / 16, a = t * Math.PI; prof.push(new THREE.Vector2(Math.max(0.6, Math.sin(a * 0.92 + 0.15) * 9 * (t < 0.3 ? 0.55 + t * 1.5 : 1)), -9 + t * 21)); }
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), list = [];
  for (let k = 0; k < 8; k++) {
    const sc = schemes[k % schemes.length], env = new THREE.LatheGeometry(prof, 24).toNonIndexed(), p = env.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const a = (Math.atan2(p.getZ(i), p.getX(i)) / (Math.PI * 2) + 1) % 1, gore = Math.floor(a * 12 + 0.001), band = p.getY(i) > 4 && p.getY(i) < 6.5; c.set(band ? sc[2] : sc[gore % 2]); col.set([c.r, c.g, c.b], i * 3); }
    env.setAttribute('color', new THREE.BufferAttribute(col, 3)); env.deleteAttribute('uv');
    const bask = new THREE.BoxGeometry(2.2, 1.6, 2.2).toNonIndexed(); bask.translate(0, -13.5, 0); bask.deleteAttribute('uv'); const bc = new Float32Array(bask.attributes.position.count * 3); const cb = new THREE.Color(0x7a5230); for (let i = 0; i < bc.length; i += 3) bc.set([cb.r, cb.g, cb.b], i); bask.setAttribute('color', new THREE.BufferAttribute(bc, 3));
    const ropes = []; for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const rn = cyl(v3(x, -12.7, z), v3(x * 2.6, -8.6, z * 2.6), 0.06).toNonIndexed(); rn.setAttribute('color', new THREE.BufferAttribute(new Float32Array(rn.attributes.position.count * 3).fill(0.3), 3)); ropes.push(rn); }
    const merged = mergeVC([env, bask, ...ropes]);
    const m = new THREE.Mesh(merged, mat); m.castShadow = false; world.scene.add(m);
    const along = (rnd() - 0.5) * 1300, side = (rnd() - 0.5) * 700, h = R.elev(C.s) + 40 + rnd() * 170;
    list.push({ m, x: C.x + C.nx * along + C.tx * side, z: C.z + C.nz * along + C.tz * side, h, ph: rnd() * 6.28, r: 40 + rnd() * 80, w: (rnd() < 0.5 ? -1 : 1) * (0.01 + rnd() * 0.015) });
  }
  world.anim.push(t => { for (const b of list) { const a = b.ph + t * b.w; b.m.position.set(b.x + Math.cos(a) * b.r, b.h + Math.sin(t * 0.3 + b.ph) * 4, b.z + Math.sin(a) * b.r); b.m.rotation.y = a * 0.5; } });
  world.events.push({ s: C.s - 900, kind: 'balloon', name: 'Luftballonger svävar över kanjonen' });
}
function mergeVC(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (let g of list) { if (!g.attributes.normal) g.computeVertexNormals(); const c = g.attributes.position.count; pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); col.set(g.attributes.color.array, o * 3); o += c; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
}
