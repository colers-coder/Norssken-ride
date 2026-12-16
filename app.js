// NORRSKEN Ride – logik: Bluetooth (FTMS), pass, fysik, cyklister, segment och händelser.
import * as R from './route.js';
import { World, makeRider, nameTag, THREE } from './world.js';
import { NOSLEEP_MP4 } from './nosleep-media.js';

const $ = id => document.getElementById(id);
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const now = () => performance.now();
const fmt = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const wrapD = d => ((d % R.L) + R.L * 1.5) % R.L - R.L / 2; // kortaste avstånd längs slingan

// ---------- logg (visas på startsidan, hjälper vid felsökning) ----------
const LOG = [];
function log(t) { LOG.push(new Date().toLocaleTimeString('sv-SE') + ' ' + t); if (LOG.length > 10) LOG.shift(); const d = $('dbg'); if (d) d.textContent = LOG.join('\n'); console.log(t); }

// ---------- inställningar ----------
const S = Object.assign({ ftp: 200, kg: 75, impct: 70, spdsrc: 'virt', quality: IOS ? 'high' : 'high' }, JSON.parse(localStorage.getItem('nr_settings') || '{}'));
const saveS = () => localStorage.setItem('nr_settings', JSON.stringify(S));
['ftp', 'kg', 'impct'].forEach(k => { $(k).value = S[k]; $(k).onchange = () => { S[k] = +$(k).value; saveS(); renderList(); }; });
['spdsrc', 'quality'].forEach(k => { $(k).value = S[k]; $(k).onchange = () => { S[k] = $(k).value; saveS(); if (k === 'quality') toast('Grafikläget gäller när du laddar om sidan'); }; });

// ---------- pass ----------
const W = (min, a, b, info) => [min * 60, a, b ?? a, info];
const CORE = `<h2>Nu: core/styrka 15–20 min</h2><ul class="st"><li>Planka 3 × 30–45 s, sidoplanka 2 × 30 s/sida</li><li>Höftlyft 3 × 12</li><li>Utfallssteg 2 × 10/ben</li><li>Rotatorkuff med gummiband 2 × 15/arm</li><li>Hoppa över övningar som gör ont eller skaver</li></ul>`;
const HC = { cad: [95, 100], txt: 'Hög kadens 95–100 rpm, lätt motstånd' };
const WORKOUTS = [
  { id: 'free', name: 'Fri åkning: Fjällsjörundan', desc: '19,5 km med klättring uppför Vargberget, spurt i Norrby och sjöleden. Cykeln känner av backarna.', free: true },
  { id: 'z2kad', name: 'Z2 + kadens 3×5', desc: '67 min jämn Z2 med 3 × 5 min hög kadens. Core efteråt.', after: CORE, segs: () => [W(10, .45, .55, { txt: 'Lugn uppvärmning i Z1' }), W(10, .66, .66, { txt: 'Jämn Z2, ca 85–90 rpm' }), W(5, .6, .6, HC), W(3, .55, .55, { txt: 'Lugnt' }), W(5, .6, .6, HC), W(3, .55, .55, { txt: 'Lugnt' }), W(5, .6, .6, HC), W(3, .55, .55, { txt: 'Lugnt' }), W(15, .68, .68, { txt: 'Jämn Z2 – sista biten' }), W(8, .55, .42, { txt: 'Varva ner' })] },
  { id: 'im', name: 'Ironman-tempo 3×15', desc: 'Lär kroppen din tävlingsfart. ~75 min.', segs: () => [W(10, .45, .65), W(15, S.impct / 100), W(5, .55), W(15, S.impct / 100), W(5, .55), W(15, S.impct / 100), W(10, .5, .4)] },
  { id: 'ss', name: 'Sweet spot 2×20', desc: 'Höjer FTP effektivt. ~65 min.', segs: () => [W(10, .45, .7), W(20, .9), W(5, .55), W(20, .9), W(10, .5, .4)] },
  { id: 'vo2', name: 'VO2max 5×4', desc: 'Tuff men kort. ~55 min.', segs: () => { const a = [W(12, .45, .75)]; for (let i = 0; i < 5; i++) a.push(W(4, 1.15), W(4, .5)); a.push(W(8, .5, .4)); return a; } },
  { id: 'z2', name: 'Lång Z2 90 min', desc: 'Aerob bas – Ironmans viktigaste byggsten.', segs: () => [W(10, .45, .65), W(70, .68), W(10, .6, .45)] },
  { id: 'rec', name: 'Återhämtning 30', desc: 'Lätt snurr, hög kadens.', segs: () => [W(30, .5)] },
  { id: 'ramp', name: 'Ramptest (FTP)', desc: '+20 W varje minut tills du inte orkar. Tryck Avsluta när du är slut. FTP = 75 % av bästa minuten.', ramp: true, segs: () => { const a = [W(5, .4)]; for (let i = 0; i < 40; i++) { const f = (100 + i * 20) / S.ftp; a.push([60, f, f]); } return a; } },
];

// ---------- Bluetooth ----------
const U = n => '0000' + n.toString(16).padStart(4, '0') + '-0000-1000-8000-00805f9b34fb';
const FTMS = U(0x1826), IBD = U(0x2ad2), CP = U(0x2ad9), FEAT = U(0x2acc), RESR = U(0x2ad6), HRS = U(0x180d), HRM = U(0x2a37), CPS = U(0x1818), CPM = U(0x2a63);
const OPT = [FTMS, HRS, CPS];
const errTxt = e => (e && (e.message || e.name)) || (typeof e === 'string' ? e : '') || 'okänt fel';
const withTimeout = (p, ms, what) => Promise.race([p, sleep(ms).then(() => { throw new Error('tidsgräns: ' + what); })]);
function setConn(t, ok) { $('conn').innerHTML = `<span class="${ok ? 'ok' : 'bad'}">${t}</span>`; }

const B = { dev: null, cp: null, feat: { power: false, sim: false, res: false }, resRange: [0, 32, 1], status: 'off', last: 0, pk: 0, rate: 0, manual: false, cmd: new Map(), busy: false, respRes: null, hrFromBike: 0, speed: 0 };
const H = { dev: null, status: 'off', last: 0, bpm: 0 };
const live = { p: 0, cad: 0 };

const noBT = () => setConn(IOS ? 'Safari på iPhone kan inte använda Bluetooth för webbsidor. Öppna adressen i appen <a href="https://apps.apple.com/app/id1492822055">Bluefy</a> i stället.' : 'Den här webbläsaren saknar Web Bluetooth. Använd Chrome eller Edge på datorn.', false);

async function cpWriteRaw(bytes) {
  const v = new Uint8Array(bytes);
  return B.cp.writeValueWithResponse ? B.cp.writeValueWithResponse(v) : B.cp.writeValue(v);
}
function cpSend(op, bytes) { // senaste kommandot per typ vinner, ett i taget
  if (!B.cp) return;
  B.cmd.delete(op); B.cmd.set(op, bytes); pump();
}
async function pump() {
  if (B.busy || !B.cp || !B.cmd.size) return;
  const [op, bytes] = B.cmd.entries().next().value; B.cmd.delete(op); B.busy = true;
  try { const wait = new Promise(r => (B.respRes = r)); await cpWriteRaw(bytes); await Promise.race([wait, sleep(1500)]); }
  catch (e) { log('Styrkommando ' + op.toString(16) + ' misslyckades: ' + errTxt(e)); }
  B.busy = false; setTimeout(pump, 150);
}
function onCP(e) {
  const v = e.target.value; if (v.byteLength < 3 || v.getUint8(0) !== 0x80) return;
  const op = v.getUint8(1), res = v.getUint8(2);
  if (res !== 1) {
    log(`Cykeln svarade ${res} på kommando ${op.toString(16)}`);
    if (res === 5) B.cmd = new Map([[0x00, [0x00]], ...B.cmd]); // ta kontroll igen
    if ((res === 2 || res === 3) && op === 0x11) { B.feat.sim = false; log('Backsimulering stöds inte – använder motståndsnivå'); }
    if ((res === 2 || res === 3) && op === 0x05) { B.feat.power = false; log('ERG stöds inte – använder motståndsnivå'); }
  }
  B.respRes && B.respRes(); B.respRes = null;
}
const setTargetPower = w => { const b = new DataView(new ArrayBuffer(3)); b.setUint8(0, 0x05); b.setInt16(1, Math.round(w), true); cpSend(0x05, [...new Uint8Array(b.buffer)]); };
const setGrade = g => { const b = new DataView(new ArrayBuffer(7)); b.setUint8(0, 0x11); b.setInt16(1, 0, true); b.setInt16(3, Math.round(g * 100), true); b.setUint8(5, 40); b.setUint8(6, 51); cpSend(0x11, [...new Uint8Array(b.buffer)]); };
const setResistance = lv => { const [mn, mx] = B.resRange; lv = Math.max(mn, Math.min(mx, lv)); const raw = mx * 10 <= 255 ? Math.round(lv * 10) : Math.round(lv); cpSend(0x04, [0x04, Math.max(0, Math.min(255, raw))]); };

function parseIBD(v) {
  const fl = v.getUint16(0, true); let o = 2;
  if (!(fl & 1)) { B.speed = v.getUint16(o, true) / 100; o += 2; }
  if (fl & 2) o += 2;
  if (fl & 4) { live.cad = v.getUint16(o, true) / 2; o += 2; }
  if (fl & 8) o += 2;
  if (fl & 16) o += 3;
  if (fl & 32) o += 2;
  if (fl & 64) { live.p = Math.max(0, v.getInt16(o, true)); o += 2; }
  if (fl & 128) o += 2;
  if (fl & 256) o += 5;
  if (fl & 512) { B.hrFromBike = v.getUint8(o); o += 1; }
  B.last = now(); B.pk++;
}
let cpmLast = null;
function parseCPM(v) {
  const fl = v.getUint16(0, true); live.p = Math.max(0, v.getInt16(2, true)); let o = 4;
  if (fl & 1) o += 1; if (fl & 4) o += 2; if (fl & 16) o += 6;
  if (fl & 32) { const r = v.getUint16(o, true), t = v.getUint16(o + 2, true); if (cpmLast) { const dr = (r - cpmLast[0] + 65536) % 65536, dt = ((t - cpmLast[1] + 65536) % 65536) / 1024; if (dt > 0) live.cad = dr / dt * 60; } cpmLast = [r, t]; }
  B.last = now(); B.pk++;
}
function parseHR(v) { const f = v.getUint8(0); H.bpm = (f & 1) ? v.getUint16(1, true) : v.getUint8(1); H.last = now(); }

async function bikeSetup(device) {
  const srv = await withTimeout(device.gatt.connect(), 15000, 'anslutning');
  let svc = null; try { svc = await srv.getPrimaryService(FTMS); } catch (e) { }
  B.cp = null; B.cmd.clear(); B.busy = false;
  if (svc) {
    try { const f = await (await svc.getCharacteristic(FEAT)).readValue(); const t = f.getUint32(4, true); B.feat = { res: !!(t & 4), power: !!(t & 8), sim: !!(t & (1 << 13)) }; }
    catch (e) { B.feat = { res: true, power: false, sim: true }; log('Kunde inte läsa cykelns funktioner, gissar'); }
    try { const r = await (await svc.getCharacteristic(RESR)).readValue(); B.resRange = [r.getInt16(0, true) / 10, r.getInt16(2, true) / 10, (r.getUint16(4, true) / 10) || 1]; } catch (e) { }
    const ibd = await svc.getCharacteristic(IBD);
    ibd.removeEventListener('characteristicvaluechanged', ibdH); ibd.addEventListener('characteristicvaluechanged', ibdH);
    await ibd.startNotifications();
    try {
      const cp = await svc.getCharacteristic(CP);
      cp.removeEventListener('characteristicvaluechanged', onCP); cp.addEventListener('characteristicvaluechanged', onCP);
      await cp.startNotifications(); B.cp = cp;
      cpSend(0x00, [0x00]); cpSend(0x07, [0x07]);
    } catch (e) { B.cp = null; B.feat = { res: false, power: false, sim: false }; log('Ingen styrning av motståndet: ' + errTxt(e)); }
  } else {
    const c = await (await srv.getPrimaryService(CPS)).getCharacteristic(CPM);
    c.removeEventListener('characteristicvaluechanged', cpmH); c.addEventListener('characteristicvaluechanged', cpmH);
    await c.startNotifications(); B.feat = { res: false, power: false, sim: false };
  }
  try { const h = await (await srv.getPrimaryService(HRS)).getCharacteristic(HRM); h.addEventListener('characteristicvaluechanged', e => { if (!H.dev) parseHR(e.target.value); }); await h.startNotifications(); } catch (e) { }
  B.last = now(); B.status = 'ok'; lastGrade = null;
  log(`Ansluten till ${device.name || 'cykeln'} (ERG ${B.feat.power ? 'ja' : 'nej'}, backar ${B.feat.sim ? 'ja' : 'nej'}, motstånd ${B.feat.res ? 'ja' : 'nej'} ${B.resRange.join('/')})`);
}
const ibdH = e => parseIBD(e.target.value), cpmH = e => parseCPM(e.target.value);

async function onBikeDisconnected() {
  B.cp = null; B.busy = false;
  if (B.manual || B.status === 'reconnecting') return;
  log('Cykeln kopplades bort'); B.status = 'reconnecting'; toast('Cykeln tappade anslutningen – återansluter …');
  for (let i = 0; i < 25 && B.status === 'reconnecting'; i++) {
    await sleep(Math.min(800 * (i + 1), 4000));
    try { await bikeSetup(B.dev); toast('✓ Cykeln är tillbaka'); if (ride.on) applyTarget(true); return; }
    catch (e) { log('Återanslutning ' + (i + 1) + ': ' + errTxt(e)); }
  }
  if (B.status === 'reconnecting') { B.status = 'lost'; log('Gav upp återanslutningen'); }
}

async function connectBike(showAll) {
  if (!navigator.bluetooth) return noBT();
  keepAwake();
  let step = 'välja cykel';
  try {
    const opts = showAll ? { acceptAllDevices: true, optionalServices: OPT }
      : { filters: [{ services: [FTMS] }, { services: [CPS] }, { namePrefix: 'BH' }, { namePrefix: 'Lyon' }, { namePrefix: 'LYON' }, { namePrefix: 'H91' }], optionalServices: OPT };
    const device = await navigator.bluetooth.requestDevice(opts);
    if (B.dev !== device) device.addEventListener('gattserverdisconnected', onBikeDisconnected);
    B.dev = device; B.manual = false; B.status = 'connecting';
    step = 'ansluta till ' + (device.name || 'cykeln'); setConn('Ansluter till ' + (device.name || 'cykeln') + ' …', true);
    await bikeSetup(device);
    sim.on = false;
    const f = [B.feat.power && 'ERG', B.feat.sim && 'backar', B.feat.res && 'motstånd'].filter(Boolean).join(', ');
    setConn(`✓ ${device.name || 'Cykel'} ansluten. Styrning: ${f || 'ingen (bara mätdata)'}.`, true);
  } catch (e) {
    B.status = B.dev && B.status === 'ok' ? 'ok' : 'off';
    const m = errTxt(e);
    const link = ` <a href="#" id="showAll">Visa alla Bluetooth-enheter</a>.`;
    if (/permissions policy/i.test(m)) setConn('Bluetooth är blockerat i den här förhandsvisningen. Öppna adressen direkt i webbläsaren.', false);
    else if (step === 'välja cykel') setConn('Ingen cykel valdes. Trampa några varv så att cykeln vaknar och stäng andra appar som är anslutna till den.' + link, false);
    else setConn(`Det gick inte att ${step}: ${m}.` + link, false);
    const a = $('showAll'); if (a) a.onclick = ev => { ev.preventDefault(); connectBike(true); };
    log('Anslutningsfel (' + step + '): ' + m);
  }
}
async function hrSetup(d) {
  const h = await (await (await withTimeout(d.gatt.connect(), 15000, 'pulsband')).getPrimaryService(HRS)).getCharacteristic(HRM);
  h.removeEventListener('characteristicvaluechanged', hrH); h.addEventListener('characteristicvaluechanged', hrH); await h.startNotifications();
  H.status = 'ok'; H.last = now();
}
const hrH = e => parseHR(e.target.value);
async function connectHR() {
  if (!navigator.bluetooth) return noBT();
  keepAwake();
  try {
    const d = await navigator.bluetooth.requestDevice({ filters: [{ services: [HRS] }] });
    if (H.dev !== d) d.addEventListener('gattserverdisconnected', async () => {
      H.status = 'reconnecting'; log('Pulsbandet kopplades bort');
      for (let i = 0; i < 20 && H.status === 'reconnecting'; i++) { await sleep(Math.min(1000 * (i + 1), 5000)); try { await hrSetup(d); log('Pulsbandet återanslutet'); return; } catch (e) { } }
      H.status = 'lost';
    });
    H.dev = d; await hrSetup(d);
    setConn(($('conn').textContent.startsWith('✓') ? $('conn').textContent + ' ' : '') + '❤ ' + (d.name || 'Pulsband') + ' anslutet.', true);
    log('Pulsband anslutet: ' + (d.name || ''));
  } catch (e) { setConn('Pulsband: ' + errTxt(e), false); log('Pulsband: ' + errTxt(e)); }
}
$('bBike').onclick = () => connectBike(false);
$('bHr').onclick = connectHR;
$('bSim').onclick = () => { sim.on = true; setConn('🎮 Simulatorläge. Välj en åktur och styr watten med reglaget.', true); };
setInterval(() => { B.rate = B.pk; B.pk = 0; }, 5000);

// ---------- håll skärmen vaken (Bluefy/iOS + Chrome) ----------
let wakeLock = null, vid = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => (wakeLock = null)); } } catch (e) { }
  try {
    if (!vid) { vid = document.createElement('video'); vid.setAttribute('playsinline', ''); vid.setAttribute('muted', ''); vid.muted = true; vid.loop = true; vid.src = NOSLEEP_MP4; vid.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none'; document.body.appendChild(vid); }
    await vid.play();
  } catch (e) { }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ride.on) keepAwake(); });

// ---------- fysik ----------
const G = 9.81, CRR = 0.004, RHO = 1.2;
function resist(v, g, mass, cda) { const th = Math.atan(g / 100); return mass * G * (CRR * Math.cos(th) + Math.sin(th)) + 0.5 * RHO * cda * v * v; }
function speedForPower(P, g, mass, cda = 0.32) { let lo = 0, hi = 30; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (resist(m, g, mass, cda) * m > P) hi = m; else lo = m; } return lo; }
function stepRider(r, P, dt, cda) {
  const g = R.grade(r.s); const F = resist(Math.max(r.v, 0.5), g, r.mass, cda);
  r.v = Math.max(0, r.v + (P / Math.max(r.v, 1) - F) / r.mass * dt);
  if (P < 1 && r.v < 0.3) r.v = 0;
  r.d += r.v * dt; r.s = ((r.d % R.L) + R.L) % R.L;
}

// ---------- värld och cyklister ----------
const world = new World($('world'), { quality: S.quality });
const scene = world.scene;
const player = { name: 'Du', s: 0, d: 0, v: 0, mass: S.kg + 9, lane: 1.0, obj: makeRider(0x3ff2e0, 0xffffff, 0x1b1f2a) };
scene.add(player.obj);
const BOTS = [
  ['Astrid', 2.6, 0xff6b6b], ['Oskar', 3.4, 0xffd84f], ['Linnea', 2.2, 0x7dff6a], ['Hugo', 3.9, 0x4fa8ff], ['Maja', 3.0, 0xff9a3c],
  ['Nils', 2.4, 0xb388ff], ['Freja', 3.6, 0xff4fd8], ['Erik', 2.8, 0xffffff],
].map(([name, wkg, col], i) => {
  const o = makeRider(col, i % 2 ? 0x222222 : 0xffffff, [0x8b0000, 0x0d47a1, 0x1b5e20, 0x212121][i % 4]);
  o.add(nameTag(name)); scene.add(o);
  return { name, wkg, s: 0, d: 0, v: 8, mass: 72, lane: [-1.6, -0.4, 0.8, 2.0][i % 4], ph: i * 1.7, obj: o, rel: 0 };
});
const ghost = { name: 'IM-tempo', s: 0, d: 0, v: 8, mass: S.kg + 9, lane: -2.2, obj: makeRider(0xff4fd8, 0xff4fd8, 0x3a0d33) };
ghost.obj.add(nameTag('IM-tempo', '#ff9ef0')); ghost.obj.traverse(o => { if (o.material && !o.isSprite) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.55; } }); scene.add(ghost.obj);

function placeBots(spread = true) {
  BOTS.forEach((b, i) => { b.d = player.d + (spread ? -120 + i * 110 : 0) + (i % 2 ? 30 : 0); b.s = ((b.d % R.L) + R.L) % R.L; b.v = 8; b.rel = Math.sign(wrapD(b.s - player.s)); });
  ghost.d = player.d; ghost.s = player.s; ghost.v = 8;
}
const tmpV = new THREE.Vector3(), tmpL = new THREE.Vector3();
function placeObj(r, dt, cadence) {
  R.pos(r.s, r.lane, tmpV); r.obj.position.copy(tmpV); r.obj.position.y += 0.08;
  R.pos(r.s + 3, r.lane, tmpL); tmpL.y += 0.08; r.obj.lookAt(tmpL);
  r.obj.userData.animate(dt * (cadence / 60) * Math.PI * 2);
}

// ---------- åktur ----------
const sim = { on: false, w: 150 };
const ride = { on: false, paused: false, t: 0, wk: null, segs: null, segIdx: 0, segT: 0, adj: 1, rec: [], maxMin: 0, segRes: [], passes: 0, fuel: 0, fuelMissed: 0, nextFuel: 20 * 60, segActive: {}, evDone: new Set(), lap: 0, zone: null, auroraToast: false, waiting: false, draft: false };
let lastGrade = null, lastGradeT = 0, lastErgT = 0;

function startRide(w) {
  if (B.status !== 'ok' && !sim.on) { pendingWk = w; $('nobike').classList.remove('hidden'); return; }
  keepAwake();
  player.mass = S.kg + 9; player.d = 0.5; player.s = 0.5; player.v = 0; world._cam = null;
  Object.assign(ride, { on: true, paused: false, t: 0, wk: w, segs: w.free ? null : w.segs(), segIdx: 0, segT: 0, adj: 1, rec: [], maxMin: 0, segRes: [], passes: 0, fuel: 0, fuelMissed: 0, nextFuel: 20 * 60, segActive: {}, evDone: new Set(), lap: 0, zone: null, auroraToast: false, waiting: false });
  minBuf = []; lastGrade = null; placeBots(true);
  ['start'].forEach(id => $(id).classList.add('hidden'));
  ['hud', 'ctrl', 'chips', 'riders', 'bottom'].forEach(id => $(id).classList.remove('hidden'));
  $('simbox').classList.toggle('hidden', !sim.on);
  $('wkbar').style.display = w.free ? 'none' : 'block';
  $('bSkip').classList.toggle('hidden', !!w.free);
  resize();
  if (ride.segs) applyTarget(true);
  toast(ride.segs && ride.segs[0][3]?.txt || w.name);
}
let pendingWk = null;
$('nbConn').onclick = async () => { $('nobike').classList.add('hidden'); await connectBike(false); if (B.status === 'ok' && pendingWk) startRide(pendingWk); };
$('nbSim').onclick = () => { $('nobike').classList.add('hidden'); sim.on = true; if (pendingWk) startRide(pendingWk); };
$('nbBack').onclick = () => $('nobike').classList.add('hidden');

function curTargetW() { if (!ride.segs) return 0; const s = ride.segs[ride.segIdx]; if (!s) return 0; return (s[1] + (s[2] - s[1]) * (ride.segT / s[0])) * S.ftp * ride.adj; }
function applyTarget(force) {
  if (!B.cp) return;
  const tw = curTargetW();
  if (B.feat.power) setTargetPower(tw);
  else if (B.feat.res && force) { const [mn, mx] = B.resRange; setResistance(mn + (mx - mn) * Math.min(1, tw / (S.ftp * 1.3))); }
}
function endRide() {
  if (!ride.on) return;
  ride.on = false; $('fuel').classList.add('hidden'); $('wait').classList.add('hidden'); $('seg').classList.add('hidden');
  ['hud', 'ctrl', 'chips', 'riders', 'bottom', 'simbox'].forEach(id => $(id).classList.add('hidden'));
  if (B.cp && B.feat.power) setTargetPower(80);
  else if (B.cp && B.feat.sim) setGrade(0);
  const r = ride.rec; if (r.length < 10) { $('start').classList.remove('hidden'); renderList(); return; }
  const ps = r.map(x => x.p), avg = ps.reduce((a, b) => a + b, 0) / ps.length;
  let roll = [], sum = 0, q = 0, n = 0; ps.forEach((p, i) => { roll.push(p); sum += p; if (roll.length > 30) sum -= roll.shift(); if (i >= 29) { q += Math.pow(sum / 30, 4); n++; } });
  const np = n ? Math.pow(q / n, 0.25) : avg, IF = np / S.ftp, tss = Math.round(r.length * np * IF / (S.ftp * 3600) * 100);
  const hrs = r.filter(x => x.hr > 0).map(x => x.hr), ahr = hrs.length ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : '–', mhr = hrs.length ? Math.max(...hrs) : '–';
  const kj = Math.round(ps.reduce((a, b) => a + b, 0) / 1000), km = r[r.length - 1].d / 1000;
  let extra = '';
  if (ride.wk.ramp && ride.maxMin > 0) { const nf = Math.round(ride.maxMin * 0.75); extra = `<p style="font-size:22px">Bästa minuten: <b>${Math.round(ride.maxMin)} W</b> → ny FTP <b style="color:var(--cy)">${nf} W</b></p>`; S.ftp = nf; $('ftp').value = nf; saveS(); }
  const imW = S.ftp * S.impct / 100, imH = 180 / (speedForPower(imW, 0, S.kg + 9) * 3.6);
  const segHtml = ride.segRes.length ? '<h2>Segment</h2><table>' + ride.segRes.map(x => `<tr><td>${x.icon} ${x.name}</td><td><b>${fmt(x.t)}</b></td><td>${x.pb ? '🥇 Nytt personbästa' : 'PB ' + fmt(x.best)}</td></tr>`).join('') + '</table>' : '';
  $('sumtxt').innerHTML = extra + (ride.wk.after || '') + `<table>
   <tr><td>Tid</td><td><b>${fmt(r.length)}</b></td><td>Distans</td><td><b>${km.toFixed(2)} km</b></td></tr>
   <tr><td>Snittwatt</td><td><b>${Math.round(avg)} W</b></td><td>Normaliserad (NP)</td><td><b>${Math.round(np)} W</b></td></tr>
   <tr><td>Snittpuls</td><td><b>${ahr}</b></td><td>Maxpuls</td><td><b>${mhr}</b></td></tr>
   <tr><td>Intensitet (IF)</td><td><b>${IF.toFixed(2)}</b></td><td>TSS</td><td><b>${tss}</b></td></tr>
   <tr><td>Energi</td><td><b>${kj} kJ</b></td><td>Omkörningar</td><td><b>${ride.passes}</b></td></tr>
   <tr><td>Energiintag</td><td><b>${ride.fuel} av ${ride.fuel + ride.fuelMissed}</b></td><td>Varv</td><td><b>${ride.lap}</b></td></tr></table>${segHtml}
   <p class="st">Ironman-prognos cykel: ${Math.round(imW)} W på plan väg ≈ ${imH.toFixed(1)} h för 180 km (grov uppskattning).</p>`;
  const h = JSON.parse(localStorage.getItem('nr_hist') || '[]');
  h.push({ date: new Date().toLocaleDateString('sv-SE'), name: ride.wk.name, sec: r.length, km: km.toFixed(1), avg: Math.round(avg), np: Math.round(np), tss });
  localStorage.setItem('nr_hist', JSON.stringify(h));
  $('sum').classList.remove('hidden');
}
$('bEnd').onclick = endRide;
$('bPause').onclick = () => { ride.paused = !ride.paused; $('bPause').textContent = ride.paused ? '▶ Fortsätt' : '⏸ Paus'; };
$('bFs').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
$('bErgUp').onclick = () => { ride.adj = +(ride.adj + 0.05).toFixed(2); toast(`Svårighet ${Math.round(ride.adj * 100)} %`); lastGrade = null; if (ride.segs) applyTarget(true); };
$('bErgDn').onclick = () => { ride.adj = +Math.max(0.3, ride.adj - 0.05).toFixed(2); toast(`Svårighet ${Math.round(ride.adj * 100)} %`); lastGrade = null; if (ride.segs) applyTarget(true); };
$('bSkip').onclick = () => { if (ride.segs) { ride.segIdx++; ride.segT = 0; if (ride.segIdx >= ride.segs.length) endRide(); else applyTarget(true); } };
$('bBack').onclick = () => { $('sum').classList.add('hidden'); $('start').classList.remove('hidden'); renderList(); };
$('simr').oninput = e => { sim.w = +e.target.value; $('simw').textContent = sim.w; };
addEventListener('keydown', e => { if (!sim.on) return; if (e.key === 'ArrowUp') sim.w = Math.min(600, sim.w + 10); if (e.key === 'ArrowDown') sim.w = Math.max(0, sim.w - 10); $('simr').value = sim.w; $('simw').textContent = sim.w; });
$('fuel').onclick = () => { ride.fuel++; $('fuel').classList.add('hidden'); toast('👍 Bra! Magen tränas för Ironman'); clearTimeout(fuelTimer); };
let fuelTimer = 0;

// ---------- händelser ----------
const crossed = (prev, cur, x) => Math.floor((cur - x) / R.L) > Math.floor((prev - x) / R.L);
const PB = JSON.parse(localStorage.getItem('nr_pb') || '{}');
function events(prevD) {
  const d = player.d;
  for (const sg of R.SEGMENTS) {
    if (crossed(prevD, d, sg.a)) { ride.segActive[sg.id] = { t0: ride.t }; toast(`${sg.icon} ${sg.name} – start!`); }
    if (crossed(prevD, d, sg.b) && ride.segActive[sg.id]) {
      const t = ride.t - ride.segActive[sg.id].t0; delete ride.segActive[sg.id];
      const best = PB[sg.id]; const pb = !best || t < best; if (pb) { PB[sg.id] = t; localStorage.setItem('nr_pb', JSON.stringify(PB)); }
      ride.segRes.push({ name: sg.name, icon: sg.icon, t, pb, best: best || t });
      toast(`${sg.icon} ${sg.name}: ${fmt(t)}${pb ? ' – 🥇 personbästa!' : ` (PB ${fmt(best)})`}`);
    }
  }
  if (crossed(prevD, d, 0.5) && d > 10) { ride.lap++; toast(`🏁 Varv ${ride.lap} klart!`); ride.evDone.clear(); }
  for (const ev of world.events) {
    const key = ev.kind + ev.s;
    if (!ride.evDone.has(key) && crossed(prevD, d, ev.s - 70)) { ride.evDone.add(key); toast((ev.kind === 'moose' ? '🫎 ' : ev.kind === 'crowd' ? '📣 ' : '🐄 ') + ev.name); }
  }
  const z = R.zoneAt(player.s); if (ride.zone !== z.name) { if (ride.zone) toast('Välkommen till ' + z.name); ride.zone = z.name; }
  if (!ride.auroraToast && ride.t > 25 * 60) { ride.auroraToast = true; toast('✨ Norrskenet tänds på himlen …'); }
  if (ride.t > ride.nextFuel) { ride.nextFuel += 20 * 60; $('fuel').classList.remove('hidden'); fuelTimer = setTimeout(() => { if (!$('fuel').classList.contains('hidden')) { ride.fuelMissed++; $('fuel').classList.add('hidden'); } }, 90000); }
  for (const b of BOTS) {
    const rel = Math.sign(wrapD(b.s - player.s));
    if (b.rel > 0 && rel < 0 && Math.abs(wrapD(b.s - player.s)) < 30) { ride.passes++; toast(`💪 Du körde om ${b.name}!`); }
    if (b.rel < 0 && rel > 0 && Math.abs(wrapD(b.s - player.s)) < 30) toast(`${b.name} körde om dig – häng på rulle!`);
    b.rel = rel;
  }
}

// ---------- simuleringssteg ----------
let minBuf = [], sampleAcc = 0, ergAcc = 0;
function bikeFresh() { return B.status === 'ok' && now() - B.last < 3000; }
function step(dt) {
  // indata
  if (sim.on) {
    const want = ride.segs ? curTargetW() + Math.sin(ride.t / 3) * 6 : sim.w;
    live.p += (want - live.p) * Math.min(1, dt * 3); live.cad = live.p > 5 ? (ride.segs?.[ride.segIdx]?.[3]?.cad ? 97 : 86) + Math.sin(ride.t / 7) * 3 : 0;
    const hrT = 60 + (live.p / S.ftp) * 110; H.bpm = H.bpm ? H.bpm + (hrT - H.bpm) * dt / 25 : 70; H.last = now();
  }
  const fresh = sim.on || bikeFresh();
  ride.waiting = !fresh;
  if (!fresh) { live.p *= Math.pow(0.2, dt); live.cad *= Math.pow(0.2, dt); }
  const P = live.p;
  // drafting
  ride.draft = false;
  for (const b of BOTS) { const gap = wrapD(b.s - player.s); if (gap > 0.8 && gap < 7 && Math.abs(b.lane - player.lane) < 1.1) ride.draft = true; }
  const cda = ride.draft ? 0.32 * 0.68 : 0.32;
  const prevD = player.d;
  if (S.spdsrc === 'bike' && !sim.on && fresh && B.speed > 0) { player.v += (B.speed / 3.6 - player.v) * Math.min(1, dt * 2); player.d += player.v * dt; player.s = ((player.d % R.L) + R.L) % R.L; }
  else stepRider(player, P, dt, cda);
  // omkörningsfil
  let block = false; for (const b of BOTS) { const gap = wrapD(b.s - player.s); if (gap > -2 && gap < 9 && b.v < player.v - 0.3 && Math.abs(b.lane - 1.0) < 1.2) block = true; }
  player.lane += ((block ? -2.4 : 1.0) - player.lane) * Math.min(1, dt * 1.2);
  // bottar och skugga
  for (const b of BOTS) {
    const g = R.grade(b.s);
    let bp = b.wkg * b.mass * (1 + 0.08 * Math.sin(ride.t / 37 + b.ph) + 0.04 * Math.sin(ride.t / 9 + b.ph * 3));
    if (g > 3) bp *= 1.12; if (g < -2.5) bp *= 0.35;
    stepRider(b, bp, dt, 0.33);
  }
  stepRider(ghost, S.ftp * S.impct / 100, dt, 0.32);
  // pass
  if (ride.segs && !ride.paused && !ride.waiting) {
    ride.segT += dt; const s = ride.segs[ride.segIdx];
    if (s && ride.segT >= s[0]) {
      ride.segIdx++; ride.segT = 0;
      if (ride.segIdx >= ride.segs.length) { toast('Passet klart! 🎉'); endRide(); return; }
      applyTarget(true); const n = ride.segs[ride.segIdx]; toast(`${n[3]?.txt ? n[3].txt + ' · ' : ''}${Math.round(n[1] * S.ftp * ride.adj)} W i ${fmt(n[0])}`);
    } else if (s && s[1] !== s[2]) { ergAcc += dt; if (ergAcc > 3) { ergAcc = 0; applyTarget(false); } }
  } else if (B.cp && !sim.on) { // fri åkning: skicka lutning
    const g = Math.round((R.grade(player.s) * ride.adj - (ride.draft ? 0.8 : 0)) * 10) / 10, t = now();
    if (t - lastGradeT > 2000 && (lastGrade === null || Math.abs(g - lastGrade) >= 0.4 || (t - lastGradeT > 8000 && g !== lastGrade))) {
      lastGradeT = t; lastGrade = g;
      if (B.feat.sim) setGrade(g);
      else if (B.feat.res) { const [mn, mx] = B.resRange; setResistance(mn + (mx - mn) * Math.max(0, Math.min(1, (g + 3) / 14))); }
    }
  }
  events(prevD);
}
function sample() {
  const hr = curHR();
  ride.rec.push({ ts: Date.now(), p: Math.round(live.p), c: Math.round(live.cad), hr: Math.round(hr) || 0, d: player.d, alt: R.elev(player.s) });
  minBuf.push(live.p); if (minBuf.length > 60) minBuf.shift(); if (minBuf.length === 60) ride.maxMin = Math.max(ride.maxMin, minBuf.reduce((a, b) => a + b, 0) / 60);
}
function curHR() {
  if (H.dev && H.status === 'ok' && now() - H.last < 5000) return H.bpm;
  if (sim.on) return H.bpm;
  if (B.hrFromBike > 0 && bikeFresh()) return B.hrFromBike;
  return 0;
}

// ---------- TCX ----------
$('bTcx').onclick = () => {
  const r = ride.rec; if (!r.length) return; const iso = t => new Date(t).toISOString();
  const tp = r.map(x => `<Trackpoint><Time>${iso(x.ts)}</Time><AltitudeMeters>${x.alt.toFixed(1)}</AltitudeMeters><DistanceMeters>${x.d.toFixed(1)}</DistanceMeters>${x.hr ? `<HeartRateBpm><Value>${x.hr}</Value></HeartRateBpm>` : ''}<Cadence>${x.c}</Cadence><Extensions><ns3:TPX><ns3:Watts>${x.p}</ns3:Watts></ns3:TPX></Extensions></Trackpoint>`).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8"?><TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2"><Activities><Activity Sport="Biking"><Id>${iso(r[0].ts)}</Id><Lap StartTime="${iso(r[0].ts)}"><TotalTimeSeconds>${r.length}</TotalTimeSeconds><DistanceMeters>${r[r.length - 1].d.toFixed(1)}</DistanceMeters><Calories>0</Calories><Intensity>Active</Intensity><TriggerMethod>Manual</TriggerMethod><Track>${tp}</Track></Lap><Notes>NORRSKEN Ride – ${ride.wk.name}</Notes></Activity></Activities></TrainingCenterDatabase>`;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }));
  a.download = `norrsken-${new Date(r[0].ts).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.tcx`; a.click();
};

// ---------- HUD ----------
let toastT = 0;
function toast(t) { const m = $('msg'); m.textContent = t; m.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => (m.style.opacity = 0), 2800); }
function zoneColor(f) { return f < .56 ? '#8aa0ff' : f < .76 ? '#3ff2e0' : f < .88 ? '#7dff6a' : f < 1.06 ? '#ffd84f' : f < 1.2 ? '#ff9a3c' : '#ff4f6d'; }
function chip(dot, txt, state, label) { $(dot).className = 'dot ' + state; $(txt).textContent = label; }
function hud() {
  const P = live.p, hr = curHR();
  $('pw').textContent = Math.round(P); $('cad').textContent = Math.round(live.cad); $('hr').textContent = hr ? Math.round(hr) : '–';
  $('hrs').textContent = H.dev && H.status === 'ok' ? 'pulsband' : B.hrFromBike && hr ? 'från cykeln' : '';
  $('spd').textContent = (player.v * 3.6).toFixed(1);
  $('spds').textContent = ride.draft ? '🌀 i rygg −32 % luft' : S.spdsrc === 'bike' ? 'cykelns' : B.speed && !sim.on ? `cykeln: ${B.speed.toFixed(1)}` : '';
  $('dist').textContent = (player.d / 1000).toFixed(2); $('lap').textContent = R.zoneAt(player.s).name;
  $('time').textContent = fmt(ride.t);
  const g = R.grade(player.s); $('grade').textContent = g.toFixed(1) + '%'; $('grade').style.color = g > 4 ? '#ff6b6b' : g > 1.5 ? '#ffd84f' : g < -1.5 ? '#3ff2e0' : '';
  const gap = wrapD(ghost.s - player.s); $('ghost').textContent = `IM-tempo ${gap > 0 ? '+' : ''}${Math.round(gap)} m`;
  if (ride.segs) {
    const tw = curTargetW(), s = ride.segs[ride.segIdx];
    $('target').textContent = `Mål ${Math.round(tw)} W${B.feat.power && B.cp ? ' · ERG' : ''}`;
    $('pw').style.color = Math.abs(P - tw) < tw * 0.08 ? '#7dff6a' : P < tw ? '#ffd84f' : '#ff7a7a';
    const ct = s && s[3] && s[3].cad; $('cad').style.color = ct ? (live.cad >= ct[0] && live.cad <= ct[1] + 3 ? '#7dff6a' : '#ffd84f') : ''; $('cadt').textContent = ct ? `mål ${ct[0]}–${ct[1]}` : (s && s[3]?.txt || '');
    $('intv').textContent = s ? `${ride.segIdx + 1}/${ride.segs.length} · ${fmt(s[0] - ride.segT)} kvar` : '';
    drawSegs($('wkbar'), ride.segs, ride.segs.slice(0, ride.segIdx).reduce((a, x) => a + x[0], 0) + ride.segT);
  } else { $('target').textContent = B.feat.sim && B.cp ? 'Backar på cykeln' : B.feat.res && B.cp ? 'Motstånd följer backar' : 'Fri åkning'; $('pw').style.color = ''; $('intv').textContent = ''; $('cadt').textContent = ''; }
  // status
  if (sim.on) chip('dBike', 'tBike', 'ok', 'Simulator');
  else if (B.status === 'ok') { const f = bikeFresh(); chip('dBike', 'tBike', f ? 'ok' : 'warn', f ? `Cykel · ${Math.round(B.rate / 5)} data/s` : 'Cykel · ingen data'); }
  else if (B.status === 'reconnecting' || B.status === 'connecting') chip('dBike', 'tBike', 'warn', 'Cykel · återansluter');
  else chip('dBike', 'tBike', 'bad', 'Cykel · ej ansluten');
  if (H.dev) chip('dHr', 'tHr', H.status === 'ok' && now() - H.last < 5000 ? 'ok' : 'warn', H.status === 'ok' ? 'Pulsband' : 'Puls · återansluter');
  else if (sim.on) chip('dHr', 'tHr', 'ok', 'Puls · simulerad');
  else chip('dHr', 'tHr', hr ? 'ok' : 'bad', hr ? 'Puls via cykel' : 'Puls · inget band');
  const w = $('wait');
  if (ride.waiting && ride.on) {
    w.classList.remove('hidden');
    w.innerHTML = B.status === 'lost' ? 'Cykeln är bortkopplad. <button id="reconn">Återanslut</button>' : B.status === 'reconnecting' ? 'Återansluter till cykeln … (pausat)' : 'Väntar på data från cykeln … trampa! (pausat)';
    const rb = $('reconn'); if (rb) rb.onclick = () => connectBike(false).then(() => {});
  } else w.classList.add('hidden');
  // segment
  const act = R.SEGMENTS.find(sg => ride.segActive[sg.id]);
  if (act) {
    const done = wrapD(player.s - act.a), len = act.b - act.a, left = Math.max(0, len - done), t = ride.t - ride.segActive[act.id].t0;
    $('seg').classList.remove('hidden'); $('seg').style.color = act.color; $('segN').textContent = `${act.icon} ${act.name}`;
    $('segT').textContent = `${fmt(t)} · ${(left / 1000).toFixed(2)} km kvar${PB[act.id] ? ' · PB ' + fmt(PB[act.id]) : ''}`; $('segB').style.width = Math.min(100, done / len * 100) + '%';
  } else $('seg').classList.add('hidden');
  // cyklister
  const list = BOTS.map(b => ({ n: b.name, g: wrapD(b.s - player.s) })).concat([{ n: 'IM-tempo', g: wrapD(ghost.s - player.s) }]).sort((a, b) => b.g - a.g);
  const ahead = list.filter(x => x.g > 0).slice(-2), behind = list.filter(x => x.g <= 0).slice(0, 2);
  $('riders').innerHTML = ahead.map(x => `<div><span>${x.n}</span><span>+${fmtGap(x.g)}</span></div>`).join('') + `<div class="me"><span>Du</span><span>${(player.v * 3.6).toFixed(0)} km/h</span></div>` + behind.map(x => `<div><span>${x.n}</span><span>−${fmtGap(-x.g)}</span></div>`).join('');
  drawProfile($('profile'));
}
const fmtGap = g => g < 1000 ? Math.round(g) + ' m' : (g / 1000).toFixed(1) + ' km';

function drawProfile(c) {
  const x = c.getContext('2d'), w = c.width, h = c.height; if (!w) return; x.clearRect(0, 0, w, h);
  if (!drawProfile.mm) { let mn = 1e9, mx = -1e9; for (let i = 0; i <= 300; i++) { const e = R.elev(i / 300 * R.L); mn = Math.min(mn, e); mx = Math.max(mx, e); } drawProfile.mm = [mn, mx]; }
  const [mn, mx] = drawProfile.mm, Y = e => h - 3 - (e - mn) / (mx - mn) * (h - 10);
  for (const sg of R.SEGMENTS) { x.fillStyle = sg.color + '33'; x.fillRect(sg.a / R.L * w, 0, (sg.b - sg.a) / R.L * w, h); }
  x.beginPath(); x.moveTo(0, h); for (let i = 0; i <= 300; i++) x.lineTo(i / 300 * w, Y(R.elev(i / 300 * R.L))); x.lineTo(w, h); x.closePath();
  const gg = x.createLinearGradient(0, 0, 0, h); gg.addColorStop(0, 'rgba(255,255,255,.55)'); gg.addColorStop(1, 'rgba(63,242,224,.12)'); x.fillStyle = gg; x.fill();
  for (const b of BOTS) { x.fillStyle = '#ffffffaa'; x.fillRect(b.s / R.L * w - 1, Y(R.elev(b.s)) - 3, 2, 6); }
  x.fillStyle = '#ff4fd8'; x.fillRect(ghost.s / R.L * w - 1.5, 0, 3, h);
  x.fillStyle = '#3ff2e0'; x.beginPath(); x.arc(player.s / R.L * w, Y(R.elev(player.s)), 5 * (devicePixelRatio > 1 ? 1.6 : 1), 0, 6.3); x.fill();
}
function drawSegs(c, segs, pos) {
  const x = c.getContext('2d'), w = c.width, h = c.height; if (!w) return; x.clearRect(0, 0, w, h);
  const tot = segs.reduce((a, s) => a + s[0], 0), mx = Math.max(...segs.map(s => Math.max(s[1], s[2]))) * 1.1; let t = 0;
  segs.forEach(s => { const x0 = t / tot * w, x1 = (t + s[0]) / tot * w; x.beginPath(); x.moveTo(x0, h); x.lineTo(x0, h - s[1] / mx * h); x.lineTo(x1, h - s[2] / mx * h); x.lineTo(x1, h); x.closePath(); x.fillStyle = zoneColor((s[1] + s[2]) / 2); x.globalAlpha = 0.85; x.fill(); x.globalAlpha = 1; t += s[0]; });
  if (pos >= 0) { const px = pos / tot * w; x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(0, 0, px, h); x.fillStyle = '#fff'; x.fillRect(px - 1, 0, 3, h); }
}
function renderList() {
  const g = $('wklist'); g.innerHTML = '';
  WORKOUTS.forEach(w => {
    const d = document.createElement('div'); d.className = 'wk';
    d.innerHTML = `<b>${w.name}</b><small>${w.desc}</small><canvas></canvas>`; d.onclick = () => startRide(w); g.appendChild(d);
    const c = d.querySelector('canvas'); requestAnimationFrame(() => { c.width = c.clientWidth * 2; c.height = c.clientHeight * 2; if (w.free) drawProfile(c); else drawSegs(c, w.segs(), -1); });
  });
  const h = JSON.parse(localStorage.getItem('nr_hist') || '[]');
  if (h.length) $('hist').innerHTML = '<table><tr><th>Datum</th><th>Åktur</th><th>Tid</th><th>km</th><th>Snitt W</th><th>NP</th><th>TSS</th></tr>' + h.slice(-12).reverse().map(r => `<tr><td>${r.date}</td><td>${r.name}</td><td>${fmt(r.sec)}</td><td>${r.km}</td><td>${r.avg}</td><td>${r.np}</td><td>${r.tss}</td></tr>`).join('') + '</table>';
  const pbs = R.SEGMENTS.filter(s => PB[s.id]).map(s => `${s.icon} ${s.name} ${fmt(PB[s.id])}`).join(' · ');
  if (pbs) $('hist').insertAdjacentHTML('beforeend', `<p>Personbästa: ${pbs}</p>`);
}

// ---------- storlek och loop ----------
function resize() {
  const w = innerWidth, h = innerHeight; world.resize(w, h);
  const D = Math.min(2, devicePixelRatio || 1);
  ['wkbar', 'profile'].forEach(id => { const c = $(id); c.width = c.clientWidth * D; c.height = c.clientHeight * D; });
}
addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 300));

let last = now(), acc = 0, hudAcc = 0, T = 0, fpsN = 0, fpsT = 0;
function loop() {
  const t = now(), dt = Math.min(0.1, (t - last) / 1000); last = t; T += dt;
  if (ride.on) {
    const run = !ride.paused && !ride.waiting;
    if (!ride.paused) step(dt);
    if (run) { ride.t += dt; acc += dt; if (acc >= 1) { acc -= 1; sample(); } }
  } else { // förhandsvisning på startsidan
    live.p = 0; player.d += 9 * dt; player.s = player.d % R.L; player.v = 9;
    for (const b of BOTS) stepRider(b, b.wkg * b.mass, dt, 0.33);
    stepRider(ghost, S.ftp * S.impct / 100, dt, 0.32);
  }
  placeObj(player, dt, ride.on ? live.cad : 80);
  for (const b of BOTS) placeObj(b, dt, b.v > 0.5 ? 85 : 0);
  placeObj(ghost, dt, 88);
  const phase = ride.on ? R.smooth(25 * 60, 35 * 60, ride.t) : 0.2 + 0.8 * R.smooth(0.3, 1, (Math.sin(T * 0.05) + 1) / 2) * 0;
  world.setPhase(phase);
  world.update(T, dt, player, R.elev(player.s) > 165 ? 1 : 0);
  hudAcc += dt; if (ride.on && hudAcc > 0.15) { hudAcc = 0; hud(); }
  // sänk upplösningen automatiskt om bildfrekvensen blir låg
  fpsN++; fpsT += dt;
  if (fpsT > 3) { const fps = fpsN / fpsT; fpsN = 0; fpsT = 0; const pr = world.renderer.getPixelRatio(); if (fps < 28 && pr > 1) { world.renderer.setPixelRatio(Math.max(1, pr - 0.25)); resize(); log('Sänkte upplösningen (' + Math.round(fps) + ' fps)'); } }
  requestAnimationFrame(loop);
}

// ---------- start ----------
(async () => {
  resize();
  await world.build((name, f) => { $('ltxt').textContent = 'Bygger världen: ' + name + ' …'; $('lbar').style.width = Math.round(f * 100) + '%'; });
  $('loader').classList.add('hidden'); $('start').classList.remove('hidden');
  placeBots(true); renderList();
  if (IOS && !navigator.bluetooth) setConn('På iPhone: öppna sidan i appen <a href="https://apps.apple.com/app/id1492822055">Bluefy</a> för att kunna ansluta cykeln. Simulatorn fungerar här.', false);
  else if (!navigator.bluetooth) setConn('Den här webbläsaren saknar Bluetooth. Använd Chrome/Edge på datorn eller Bluefy på iPhone.', false);
  requestAnimationFrame(loop);
  window.__nr = { ride, player, startRide, WORKOUTS, sim, step, sample, hud, world, BOTS }; // för test
})();
