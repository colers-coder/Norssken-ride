// NORRSKEN Ride – logik: Bluetooth (FTMS), pass, fysik, cyklister, segment och händelser.
import * as Prof from './profile.js?v=202612262213'; // måste vara först: väljer profil för all lagring
import * as R from './route.js?v=202612262213';
import { World, makeRider, nameTag, THREE } from './world.js?v=202612262213';
import { NOSLEEP_MP4 } from './nosleep-media.js?v=202612262213';
import { PLAN } from './plan.js?v=202612262213';
import * as Strava from './strava.js?v=202612262213';
import * as A from './audio.js?v=202612262213';
import * as Sync from './sync.js?v=202612262213';
import * as LB from './board.js?v=202612262213';
import * as Bikes from './bikes.js?v=202612262213';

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
const S = Object.assign({ ftp: 200, kg: 75, impct: 70, carbs: 80, maxhr: 190, ctrl: 'all', spdsrc: 'virt', quality: 'high', stravaAuto: false }, JSON.parse(localStorage.getItem('nr_settings') || '{}'));
const saveS = () => localStorage.setItem('nr_settings', JSON.stringify(S));
['ftp', 'kg', 'impct', 'carbs', 'maxhr'].forEach(k => { $(k).value = S[k]; $(k).onchange = () => { S[k] = +$(k).value; saveS(); renderList(); }; });
// bana
Object.entries(R.ROUTES).forEach(([id, r]) => $('route').insertAdjacentHTML('beforeend', `<option value="${id}">${r.name}</option>`));
$('route').value = R.ROUTE.id; $('routeDesc').textContent = R.ROUTE.desc;
$('route').onchange = () => { localStorage.setItem('nr_route', $('route').value); location.reload(); };
['spdsrc', 'quality', 'ctrl'].forEach(k => { const el = $(k === 'ctrl' ? 'ctrlmode' : k); el.value = S[k]; el.onchange = () => { S[k] = el.value; saveS(); if (k === 'quality') toast('Grafikläget gäller när du laddar om sidan'); if (k === 'ctrl') applyCtrlMode(); }; });

// ---------- pass ----------
const W = (min, a, b, info) => [min * 60, a, b ?? a, info];
const CORE = `<h2>Nu: core/styrka 15–20 min</h2><ul class="st"><li>Planka 3 × 30–45 s, sidoplanka 2 × 30 s/sida</li><li>Höftlyft 3 × 12</li><li>Utfallssteg 2 × 10/ben</li><li>Rotatorkuff med gummiband 2 × 15/arm</li><li>Hoppa över övningar som gör ont eller skaver</li></ul>`;
const HC = { cad: [95, 100], txt: 'Hög kadens 95–100 rpm, lätt motstånd' };
const WORKOUTS = [
  { id: 'free', name: 'Fri åkning: ' + R.ROUTE.name, desc: R.ROUTE.desc + ' Cykeln känner av backarna.', free: true },
  { id: 'im90', name: 'Halv-Ironman 90 km', desc: 'Långpass i Ironman-tempo med energiplan och löppåminnelse efteråt. Bäst på Kustvägen.', free: true, dist: 90000, im: true },
  { id: 'im180', name: 'Ironman 180 km', desc: 'Hela cykeldistansen. Tävlingstempo, ät och drick var 20:e minut, spring direkt efteråt.', free: true, dist: 180000, im: true },
  { id: 'im60', name: 'IM-tempo 60 km', desc: 'Kortare generalrepetition i Ironman-tempo med energiplan.', free: true, dist: 60000, im: true },
  { id: 'hrz2_60', name: 'Z2 på puls 60 min', desc: 'Appen justerar watten så att pulsen ligger i Z2. Kräver pulsband.', segs: () => [W(10, .45, .6, { txt: 'Uppvärmning' }), W(45, .65, .65, { txt: 'Håll pulsen i Z2', hrz: 2 }), W(5, .5, .42, { txt: 'Varva ner' })] },
  { id: 'hrz2_90', name: 'Z2 på puls 90 min', desc: 'Lång aerob bas styrd på puls – watten anpassas efter dagsformen.', segs: () => [W(10, .45, .6, { txt: 'Uppvärmning' }), W(75, .65, .65, { txt: 'Håll pulsen i Z2', hrz: 2 }), W(5, .5, .42, { txt: 'Varva ner' })] },
  { id: 'z1_45', name: 'Lätt cykel 45 min', desc: 'Återhämtning i Z1–2 med lätt motstånd.', segs: () => [W(5, .42, .5, { txt: 'Mjuk start' }), W(35, .55, .55, { txt: 'Lätt Z1–2, ca 85–90 rpm' }), W(5, .5, .42, { txt: 'Varva ner' })] },
  { id: 'z2kad', name: 'Z2 + kadens 3×5', desc: '67 min jämn Z2 med 3 × 5 min hög kadens. Core efteråt.', after: CORE, segs: () => [W(10, .45, .55, { txt: 'Lugn uppvärmning i Z1' }), W(10, .66, .66, { txt: 'Jämn Z2, ca 85–90 rpm' }), W(5, .6, .6, HC), W(3, .55, .55, { txt: 'Lugnt' }), W(5, .6, .6, HC), W(3, .55, .55, { txt: 'Lugnt' }), W(5, .6, .6, HC), W(3, .55, .55, { txt: 'Lugnt' }), W(15, .68, .68, { txt: 'Jämn Z2 – sista biten' }), W(8, .55, .42, { txt: 'Varva ner' })] },
  { id: 'im', name: 'Ironman-tempo 3×15', desc: 'Lär kroppen din tävlingsfart. ~75 min.', segs: () => [W(10, .45, .65), W(15, S.impct / 100), W(5, .55), W(15, S.impct / 100), W(5, .55), W(15, S.impct / 100), W(10, .5, .4)] },
  { id: 'ss', name: 'Sweet spot 2×20', desc: 'Höjer FTP effektivt. ~65 min.', segs: () => [W(10, .45, .7), W(20, .9), W(5, .55), W(20, .9), W(10, .5, .4)] },
  { id: 'vo2', name: 'VO2max 5×4', desc: 'Tuff men kort. ~55 min.', segs: () => { const a = [W(12, .45, .75)]; for (let i = 0; i < 5; i++) a.push(W(4, 1.15), W(4, .5)); a.push(W(8, .5, .4)); return a; } },
  { id: 'z2', name: 'Lång Z2 90 min', desc: 'Aerob bas – Ironmans viktigaste byggsten.', segs: () => [W(10, .45, .65), W(70, .68), W(10, .6, .45)] },
  { id: 'rec', name: 'Återhämtning 30', desc: 'Lätt snurr, hög kadens.', segs: () => [W(30, .5)] },
  { id: 'ramp', name: 'Ramptest (FTP)', desc: '+20 W varje minut tills du inte orkar. Tryck Avsluta när du är slut. FTP = 75 % av bästa minuten.', ramp: true, segs: () => { const a = [W(5, .4)]; for (let i = 0; i < 40; i++) { const f = (100 + i * 20) / S.ftp; a.push([60, f, f]); } return a; } },
];

// ---------- egna pass ----------
const CUSTOM_KEY = 'nr_custom';
const loadCustom = () => JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]');
const saveCustom = a => localStorage.setItem(CUSTOM_KEY, JSON.stringify(a));
const customToWk = c => {
  const min = c.rows.reduce((a, r) => a + (+r[0] || 0), 0);
  return { id: c.id, name: c.name, custom: true, rows: c.rows, desc: `Eget pass · ${Math.round(min)} min · ${c.rows.length} steg`, segs: () => c.rows.filter(r => +r[0] > 0).map(r => W(+r[0], (+r[1] || 50) / 100, (+(r[2] || r[1]) || 50) / 100)) };
};
const allWorkouts = () => [...WORKOUTS, ...loadCustom().map(customToWk)];

// ---------- pulszoner ----------
const HRZ = [0, 0.65, 0.8, 0.87, 0.93, 1.1]; // andel av maxpuls: Z1 <65 %, Z2 65–80, Z3 80–87, Z4 87–93, Z5 >93
const HRZC = ['#9aa', '#8aa0ff', '#3ff2e0', '#ffd84f', '#ff9a3c', '#ff4f6d'];
function hrZone(hr) { if (!hr) return 0; const f = hr / S.maxhr; for (let z = 1; z <= 5; z++) if (f < HRZ[z]) return z; return 5; }
const zoneBpm = z => [Math.round(HRZ[z - 1] * S.maxhr), Math.round(HRZ[z] * S.maxhr)];

// ---------- Bluetooth ----------
const U = n => '0000' + n.toString(16).padStart(4, '0') + '-0000-1000-8000-00805f9b34fb';
const FTMS = U(0x1826), IBD = U(0x2ad2), CP = U(0x2ad9), FMS = U(0x2ada), FEAT = U(0x2acc), RESR = U(0x2ad6), HRS = U(0x180d), HRM = U(0x2a37), CPS = U(0x1818), CPM = U(0x2a63);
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
    if (res === 5) { B.cmd = new Map([[0x00, [0x00]], ...B.cmd]); lastGrade = null; } // ta kontroll igen; cykeln kan ha nollställt motståndet, så skicka läget igen
    if ((res === 2 || res === 3) && op === 0x11) { B.feat.sim = false; log('Backsimulering stöds inte – använder motståndsnivå'); }
    if ((res === 2 || res === 3) && op === 0x05) { B.feat.power = false; log('ERG stöds inte – använder motståndsnivå'); }
  }
  B.respRes && B.respRes(); B.respRes = null;
}
// Cykelns egna besked (FTMS-status): nollställd, tappad styrning, paus och start på cykeln.
function onStatus(e) {
  const v = e.target.value; if (!v.byteLength) return; const op = v.getUint8(0);
  if (op === 0x01 || op === 0xff) { log(op === 1 ? 'Cykeln nollställde motståndet – skickar det igen' : 'Cykeln tog tillbaka styrningen – tar den igen'); kickBike(true); }
  else if (op === 0x02) { log('Cykeln: stoppad/pausad'); if (ride.on && !ride.paused && !sim.on && ride.cd <= 0) autoPause(); }
  else if (op === 0x04) { if (ride.autoPaused) autoResume(); }
  else if (op === 0x07 && v.byteLength > 1) log('Cykeln: nivå ' + v.getUint8(1) / 10);
}
// Ta kontroll och starta cykeln igen och skicka motståndet på nytt (efter stopp, nollställning eller tappad styrning).
function kickBike(control) {
  if (!B.cp || S.ctrl === 'off' || sim.on) return;
  if (control) cpSend(0x00, [0x00]);
  cpSend(0x07, [0x07]); lastGrade = null;
  if (ride.on && ride.segs) setTimeout(() => applyTarget(true), 500);
}
function autoPause() { ride.paused = ride.autoPaused = true; btn('bPause', '▶', 'Fortsätt'); toast('⏸ Pausat – börja trampa så fortsätter du'); }
function autoResume() { ride.paused = ride.autoPaused = false; ride.zero = 0; btn('bPause', '⏸', 'Paus'); toast('▶ Nu kör vi igen!'); kickBike(false); }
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
  if (fl & 32) { B.lvl = v.getInt16(o, true); o += 2; } // nivån cykeln själv säger att den står på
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
      if (S.ctrl !== 'off') { cpSend(0x00, [0x00]); cpSend(0x07, [0x07]); }
      try { const st = await svc.getCharacteristic(FMS); st.removeEventListener('characteristicvaluechanged', onStatus); st.addEventListener('characteristicvaluechanged', onStatus); await st.startNotifications(); } catch (e) { }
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
function stepRider(r, P, dt, cda, maxAcc = Infinity) {
  const g = R.grade(r.s); const F = resist(Math.max(r.v, 0.5), g, r.mass, cda);
  r.v = Math.max(0, r.v + Math.min(maxAcc * dt, (P / Math.max(r.v, 1) - F) / r.mass * dt));
  if (P < 1 && r.v < 0.3) r.v = 0;
  r.d += r.v * dt; r.s = ((r.d % R.L) + R.L) % R.L;
}

// ---------- värld och cyklister ----------
const world = new World($('world'), { quality: S.quality });
document.body.classList.toggle('lite', world.tier == null || world.tier <= 1); // lättare paneler på svagare grafik
const scene = world.scene;
const bikeOK = id => Bikes.unlocked(Bikes.byId(id), Bikes.stats(), S.allBikes);
if (!bikeOK(S.bike || 'road')) S.bike = 'road';
let BIKE = Bikes.byId(S.bike);
// Din åkares kläder och utseende (garderoben). Sparas per profil i inställningarna.
const KIT0 = { jersey: 0x3ff2e0, accent: 0xffffff, helmet: 0xffffff, shorts: 0x15171c, sock: 0xf2f2f2, shoe: 0xf4f4f4, glove: 0x1b1b1f, design: 'band', hem: false, lens: 0x3a3f9a, skin: 0xe0ac84, hair: 0x4a3222, hairStyle: 'short', beard: null, female: false };
const kitOf = k => Object.assign({}, KIT0, k || {});
function riderFrom(kit, bikeId, opts = {}) {
  const k = kitOf(kit), bk = Bikes.byId(bikeId) || Bikes.byId('road');
  const look = { accent: k.accent, shorts: k.shorts, sock: k.sock, shoe: k.shoe, glove: k.glove, design: k.design, hem: k.hem, lens: k.lens, skin: k.skin, hair: k.hair, hairStyle: k.hairStyle, beard: k.beard, female: k.female };
  return makeRider(k.jersey, k.helmet, bk.color, bk.id, Object.assign({ look }, opts));
}
const player = { name: Prof.active().name, s: 0, d: 0, v: 0, mass: S.kg + 9 + BIKE.kg, lane: 1.0, obj: riderFrom(S.kit, BIKE.id, { trophies: S.tro }) };
scene.add(player.obj);
function setBike(id) {
  BIKE = Bikes.byId(id); S.bike = BIKE.id; saveS();
  rebuildPlayer(S.kit);
  player.mass = S.kg + 9 + BIKE.kg;
}
function rebuildPlayer(kit) {
  const old = player.obj; player.obj = riderFrom(kit, BIKE.id, { trophies: S.tro });
  player.obj.position.copy(old.position); player.obj.quaternion.copy(old.quaternion); scene.remove(old); scene.add(player.obj);
}
// Cyklisterna: förebilder och finurliga gubbar. pass = när du kör om dem, by = när de kör om dig.
const pick = a => a[Math.floor(Math.random() * a.length)];
const BOTS = [
  { name: 'David Goggins', look: { skin: 0x5a3826, hairStyle: 'bald', beard: 'stubble', hair: 0x141010, eyes: 0x1a120c },  passVoice: { t: "Who's gonna carry the boats?", pitch: 0.45, rate: 0.85 }, tag: '💀 Goggins', shout: 'Stay hard', wkg: 3.5, col: 0x222222, pass: ['Du körde om David Goggins! Han ser glad ut, nu har han någon att jaga.', 'Goggins blir omkörd. Han skriver upp det i sin dagbok.'], by: ['David Goggins drar förbi. Han har inte ens börjat bli trött.', 'Goggins körde om dig. Hans blick säger: ett varv till.'] },
  { name: 'Andreas Almgren', look: { skin: 0xeec4a2, hair: 0xd8b673, eyes: 0x3d6a8a },  byVoice: { t: 'Hej då!', lang: 'sv-SE', pitch: 1.1, rate: 1.1 }, passVoice: { t: 'Snyggt kört!', lang: 'sv-SE', pitch: 1.1, rate: 1.05 }, tag: '🏃 Almgren', kind: 'run', vBase: 22, k: 0.05, col: 0xffd84f, pass: ['Du körde om Andreas Almgren! Fast han springer, så det är inte helt rättvist.', 'Almgren blir omkörd. Han spurtar nog ikapp på nästa varv.'], by: ['Andreas Almgren springer om dig! Till fots. I 22 km/h.', 'Almgren springer förbi med lätta steg. Han har inte ens en cykel.', 'Almgren sprang om dig. Det säger en del om farten idag.'] },
  { name: 'Johannes Høsflot Klæbo', look: { skin: 0xebc09c, hair: 0x6b4a2e, eyes: 0x4a6a7a },  byVoice: { t: 'Ha det bra!', lang: 'nb-NO', pitch: 1.1, rate: 1.05 }, passVoice: { t: 'Imponerende!', lang: 'nb-NO', pitch: 1.1, rate: 1 }, tag: '⛷️ Klæbo', kind: 'ski', vBase: 27, k: 0.035, col: 0xd32f2f, acc: 0x0d47a1, pass: ['Du körde om Johannes Høsflot Klæbo! Han glömde nog valla rullskidorna.', 'Klæbo blir omkörd. Han sparar sig till spurten.'], by: ['Johannes Høsflot Klæbo stakar förbi på rullskidor!', 'Klæbo springer uppför på skidorna och drar ifrån.', 'Klæbo körde om dig. Ingen spurtar som han.'] },
  { name: 'Kristian Blummenfelt', look: { skin: 0xe6b993, hair: 0x5a3d26, beard: 'stubble', eyes: 0x4a5a6a },  byVoice: { t: 'Heia heia!', lang: 'nb-NO', pitch: 0.8, rate: 1.05 }, passVoice: { t: 'Wow, strong!', pitch: 0.8, rate: 0.95 }, tag: '🇳🇴 Blummenfelt', wkg: 4.36, cda: 0.25, bike: 'tt', col: 0xd32f2f, pass: ['Du körde om Kristian Blummenfelt?! Han måste ha punkterat.', 'Blummenfelt blir omkörd. Han höjer watten direkt.'], by: ['Kristian Blummenfelt dundrar förbi i 44 km/h på sin tempocykel.', 'Blummenfelt susar förbi i full Ironman-utrustning. Försök hänga på!', 'Det blåser till. Blummenfelt körde om dig i över 40 km/h.'] },
  { name: 'Arnold Schwarzenegger', look: { skin: 0xc98d62, hair: 0x2a1c14, hairStyle: 'slick', eyes: 0x3a2a1c, sleeveless: true },  byVoice: { t: 'Come on! Pump it up!', pitch: 0.6, rate: 0.8 }, tag: '💪 Arnold', passShout: "I'll be back", voice: { pitch: 0.6, rate: 0.75 }, wkg: 2.9, mass: 112, muscle: true, cigar: true, col: 0x2e7d32, pass: ['Du körde om Arnold Schwarzenegger! Musklerna väger mer än cykeln.', 'Arnold blir omkörd och tuggar irriterat på cigarren.'], by: ['Arnold Schwarzenegger trampar förbi med cigarren i munnen. Varenda muskel jobbar.', 'Arnold körde om dig. Vaderna är större än ditt huvud.'] },
  { name: 'Mjölksyre-Monstret', look: { hairStyle: 'bald', eyes: 0xffee00, sleeveless: true },  byVoice: { t: 'Bränner det i låren?', lang: 'sv-SE', pitch: 0.1, rate: 0.7 }, passVoice: { t: 'Neeeej!', lang: 'sv-SE', pitch: 0.1, rate: 0.6 }, tag: '👹 Mjölksyran', wkg: 3.2, giant: 1.35, col: 0xb71c1c, pass: ['Du körde om Mjölksyre-Monstret! Benen bränner men du vann.', 'Mjölksyre-Monstret blir omkört och vrålar av ilska.'], by: ['Mjölksyre-Monstret kommer ikapp. Känner du hur det bränner i låren?', 'Mjölksyre-Monstret körde om dig. Det är dags att ta tillbaka kontrollen!'] },
  { name: 'Älg-Åke', look: { skin: 0xe8b996, hair: 0xc8c4bc, beard: 'full', eyes: 0x4a6a8a },  byVoice: { t: 'Pling pling! Släpp förbi gubben!', lang: 'sv-SE', pitch: 0.7, rate: 0.9 }, passVoice: { t: 'Ojsan, där for du!', lang: 'sv-SE', pitch: 0.7, rate: 0.9 }, tag: '🫎 Älg-Åke', wkg: 2.3, col: 0x8d6e63, pass: ['Du körde om Älg-Åke. Han har cyklat sedan 1974 och tänker inte sluta.', 'Älg-Åke blir omkörd och tutar med sin gamla ringklocka.'], by: ['Älg-Åke drar förbi på sin 30 år gamla stålcykel. Pinsamt!'] },
  { name: 'Tant Turbo', look: { skin: 0xf0c8ac, hair: 0xdedad4, hairStyle: 'bun', female: true, eyes: 0x5a7a9a },  byVoice: { t: 'Lite mer fart, gubben!', lang: 'sv-SE', pitch: 1.6, rate: 1.15 }, passVoice: { t: 'Fusk! Du har motor!', lang: 'sv-SE', pitch: 1.6, rate: 1.15 }, tag: '👵 Tant Turbo', wkg: 2.7, col: 0xff4fd8, pass: ['Du körde om Tant Turbo! Hon ropar att hon bara värmer upp.'], by: ['Tant Turbo, 78 år, körde om dig. Med en korg full av bullar.', 'Tant Turbo susar förbi. "Lite mer fart, gubben!"'] },
  { name: 'Kaffe-Kjell', look: { skin: 0xd9a27c, hair: 0x3a2618, beard: 'mustache' },  byVoice: { t: 'Fika sen?', lang: 'sv-SE', pitch: 0.9, rate: 0.95 }, passVoice: { t: 'Nej! Jag spillde kaffet!', lang: 'sv-SE', pitch: 0.9, rate: 1 }, tag: '☕ Kaffe-Kjell', wkg: 2.0, col: 0x6d4c41, pass: ['Du körde om Kaffe-Kjell. Han stannar ändå snart för en fika.', 'Kaffe-Kjell blir omkörd och spiller lite kaffe.'], by: ['Kaffe-Kjell körde om dig. Han har druckit sin fjärde kopp.'] },
  { name: 'Robot-Rolf', look: { skin: 0xa8b2bf, hairStyle: 'bald', eyes: 0x3ff2e0 },  byVoice: { t: 'Bip bop. Omkörning slutförd.', lang: 'sv-SE', pitch: 1.8, rate: 1.2 }, passVoice: { t: 'Fel. Fel. Fel.', lang: 'sv-SE', pitch: 1.8, rate: 1.1 }, tag: '🤖 Robot-Rolf', wkg: 3.0, col: 0x9aa4b2, acc: 0x3ff2e0, pass: ['Du körde om Robot-Rolf! Han piper förvirrat och startar om sig själv.', 'Robot-Rolf blir omkörd. FEL 404: farten hittades inte.'], by: ['Robot-Rolf rullar förbi med exakt samma watt som alltid. Bip bop.', 'Robot-Rolf körde om dig. Han behöver varken mat eller vila.'] },
  { name: 'Pannkaks-Pelle', look: { skin: 0xf2c9a8, hair: 0xb0542c, hairStyle: 'curly', eyes: 0x4a7a5a },  byVoice: { t: 'Pannkakskraft!', lang: 'sv-SE', pitch: 1.2, rate: 1.05 }, passVoice: { t: 'Vänta på mig!', lang: 'sv-SE', pitch: 1.2, rate: 1.05 }, tag: '🥞 Pannkaks-Pelle', wkg: 2.5, col: 0xff9a3c, pass: ['Du körde om Pannkaks-Pelle. Han lovar att komma ikapp efter nästa pannkaka.'], by: ['Pannkaks-Pelle körde om dig. Kolhydratladdning fungerar tydligen!'] },
].map((b, i) => {
  const o = makeRider(b.col, b.acc || (b.bike === 'tt' ? 0xd32f2f : i % 2 ? 0x222222 : 0xffffff), b.bike === 'tt' ? 0x101418 : b.giant ? 0x111111 : [0x8b0000, 0x0d47a1, 0x1b5e20, 0x212121][i % 4], b.kind || b.bike || 'road', { muscle: b.muscle || b.giant, cigar: b.cigar, skin: b.giant ? 0x9c2b2b : undefined, horns: b.giant, look: b.look });
  if (b.giant) o.scale.setScalar(b.giant);
  o.add(nameTag(b.tag)); scene.add(o);
  return { ...b, s: 0, d: 0, v: 8, mass: b.mass || 72, lane: [-1.6, -0.4, 0.8, 2.0][i % 4], ph: i * 1.7, obj: o, rel: 0 };
});
const ghost = { name: 'IM-tempo', s: 0, d: 0, v: 8, mass: S.kg + 9, lane: -2.2, obj: makeRider(0xff4fd8, 0xff4fd8, 0x3a0d33) };
ghost.obj.add(nameTag('IM-tempo', '#ff9ef0')); ghost.obj.traverse(o => { if (o.material && !o.isSprite) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.55; } }); scene.add(ghost.obj);

const pbGhost = { name: 'Ditt PB', s: 0, d: 0, v: 0, lane: -1.3, obj: makeRider(0xffd700, 0xffd700, 0x5a4500) };
pbGhost.obj.add(nameTag('Ditt PB', '#ffe680')); pbGhost.obj.traverse(o => { if (o.material && !o.isSprite) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.5; } });
pbGhost.obj.visible = false; scene.add(pbGhost.obj);
const PBT = JSON.parse(localStorage.getItem('nr_pbtrace') || '{}');
const pbKey = sg => R.PB_PREFIX + sg.id;

function placeBots(spread = true) {
  // alla står på startlinjen: två och två i ett startfält precis framför dig
  BOTS.forEach((b, i) => { b.d = player.d + 2 + Math.floor(i / 2) * 2.4 + (i % 2) * 0.8; b.v = 0; b.s = ((b.d % R.L) + R.L) % R.L; b.lane = i % 2 ? -1.5 : 2.0; b.rel = Math.sign(wrapD(b.s - player.s)); });
  ghost.d = player.d; ghost.s = player.s; ghost.v = 0;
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

const HUD_IDS = ['dash', 'left', 'mapbox', 'riders', 'ctrl', 'chips', 'bottom'];
let troSnap = null, pbSnap = null, lbSnap = null, lastHistKey = null, lastStats = null;
function startRide(w, resume) {
  if (B.status !== 'ok' && !sim.on) { pendingWk = w; pendingResume = resume || null; $('nobike').classList.remove('hidden'); return; }
  keepAwake(); A.initAudio();
  player.mass = S.kg + 9 + BIKE.kg; player.d = 0.5; player.s = 0.5; player.v = 0; world._cam = null;
  Object.assign(ride, { on: true, paused: false, t: 0, wk: w, segs: w.free ? null : w.segs(), segIdx: 0, segT: 0, adj: 1, rec: [], maxMin: 0, segRes: [], passes: 0, fuel: 0, fuelMissed: 0, nextFuel: 20 * 60, segActive: {}, evDone: new Set(), lap: 0, zone: null, auroraToast: false, waiting: false, brickToast: false, beepIdx: -1, tiz: [0, 0, 0, 0, 0, 0], hrOff: 0, hrCtlT: 0, band: null, bandCand: null, bandSince: 0, lapSt: { t: 0, d: player.d, rec: 0 }, lapTr: [0], lapRes: [] });
  ride.st = newStats(); btn('bPause', '⏸', 'Paus');
  ride.cd = resume ? 0 : 3; if (!resume) { $('cd').classList.add('hidden'); }
  minBuf = []; lastGrade = null; pbSnap = { pb: JSON.stringify(PB), pbt: JSON.stringify(PBT) }; lbSnap = LB.snapshot();
  if (resume) {
    const k = resume, rc = k.rec;
    ride.rec = rc.ts.map((t, i) => ({ ts: k.ts0 + t * 1000, p: rc.p[i], c: rc.c[i], hr: rc.hr[i], d: rc.d[i], alt: rc.alt[i] }));
    Object.assign(ride, { t: k.t, segIdx: k.segIdx, segT: k.segT, adj: k.adj, lap: k.lap, segRes: k.segRes, passes: k.passes, fuel: k.fuel, fuelMissed: k.fuelMissed, nextFuel: k.nextFuel, maxMin: k.maxMin, tiz: k.tiz || ride.tiz, hrOff: k.hrOff || 0, auroraToast: k.t > 25 * 60, brickToast: !!k.brickToast });
    player.d = k.d; player.s = ((k.d % R.L) + R.L) % R.L; ride.rec.forEach(x => accStats(ride.st, x));
    ride.lapSt = null; // mitt i ett varv: topplistan räknar från nästa passering av mållinjen
    log('Fortsätter avbruten åktur från ' + (k.d / 1000).toFixed(1) + ' km');
  }
  placeBots(true); buildShadows();
  ['start'].forEach(id => $(id).classList.add('hidden'));
  HUD_IDS.forEach(id => $(id).classList.remove('hidden')); mapPrep(); leftN = 0;
  $('simbox').classList.toggle('hidden', !sim.on);
  $('wkbar').style.display = w.free ? 'none' : 'block';
  $('bSkip').classList.toggle('hidden', !!w.free);
  resize();
  if (ride.segs) applyTarget(true);
  toast(ride.segs && ride.segs[0][3]?.txt || w.name);
}
let pendingWk = null, pendingResume = null;
$('nbConn').onclick = async () => { $('nobike').classList.add('hidden'); await connectBike(false); if (B.status === 'ok' && pendingWk) startRide(pendingWk, pendingResume); };
$('nbSim').onclick = () => { $('nobike').classList.add('hidden'); sim.on = true; if (pendingWk) startRide(pendingWk, pendingResume); };
$('nbBack').onclick = () => $('nobike').classList.add('hidden');

// Motståndslägen och lutningsgränser (%). Lättaste läget är en svag nedförsbacke (-1,5 %), inte -3 %:
// annars släpper cykeln till nivå 1 och det känns som att trampa i luften.
const BANDS = [-1.5, 0, 2.5, 4.5, 6.5], BAND_EDGES = [-2.5, 1.8, 4, 6];
const bandIdx = g => { let i = 0; while (i < BAND_EDGES.length && g >= BAND_EDGES[i]) i++; return i; };
// Fasta nivåer i fri åkning: lätt nedför, lagom på platten och tyngre ju brantare backen är.
// Aldrig lägsta nivån. Med cykelns egen backsimulering släppte den till nivå 1 i nedförsbackar och svackor.
// Svårighetsknapparna flyttar alla nivåer: +5 % ≈ en nivå tyngre (på en cykel med 32 nivåer).
function bandLevel(band) {
  const [mn, mx, inc] = B.resRange, st = inc > 0 ? inc : 1, f = Math.max(0.16, Math.min(1, (band + 4) / 16 + (ride.adj - 1) * 0.65));
  return Math.min(mx, Math.max(mn, Math.round((mn + (mx - mn) * f) / st) * st));
}
const lvlShown = lv => Math.round(B.resRange[1] < 5 ? lv * 10 : lv); // som cykeln visar nivån
function sendBand(band) {
  ride.band = band; const g = Math.round(band * ride.adj * 10) / 10; lastGrade = g; lastGradeT = now();
  const useLvl = B.feat.res && (S.ctrl !== 'sim' || !B.feat.sim);
  if (useLvl) { ride.lvl = bandLevel(band); setResistance(ride.lvl); log('Motstånd: nivå ' + lvlShown(ride.lvl) + ' (backe ' + g + ' %)'); }
  else if (B.feat.sim) { ride.lvl = null; setGrade(g); log('Motstånd: backe ' + g + ' %'); }
}
function curTargetW() { if (!ride.segs) return 0; const s = ride.segs[ride.segIdx]; if (!s) return 0; return Math.max(40, (s[1] + (s[2] - s[1]) * (ride.segT / s[0])) * S.ftp * ride.adj + (s[3]?.hrz ? ride.hrOff : 0)); }
function applyCtrlMode() { // släpp eller ta kontroll över motståndet
  if (!B.cp) return;
  if (S.ctrl === 'off') { cpSend(0x01, [0x01]); log('Appen styr inte motståndet – du växlar själv'); }
  else { cpSend(0x00, [0x00]); cpSend(0x07, [0x07]); lastGrade = null; }
}
function applyTarget(force) {
  if (!B.cp || S.ctrl === 'off') return;
  const tw = curTargetW();
  if (B.feat.power) setTargetPower(tw);
  else if (B.feat.res && force) { const [mn, mx] = B.resRange; setResistance(mn + (mx - mn) * Math.min(1, tw / (S.ftp * 1.3))); }
}
function endRide() {
  if (!ride.on) return;
  ride.on = false; A.wind(0); $('fuel').classList.add('hidden'); $('wait').classList.add('hidden'); $('seg').classList.add('hidden');
  [...HUD_IDS, 'simbox'].forEach(id => $(id).classList.add('hidden'));
  if (S.ctrl === 'off') { }
  else if (B.cp && B.feat.power) setTargetPower(80);
  else if (B.cp && B.feat.sim) setGrade(0);
  localStorage.removeItem(SAVE_KEY);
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
  const lapHtml = ride.lapRes.length ? '<h2>🏆 Topplistan</h2><table>' + ride.lapRes.map(x => `<tr><td>Varv ${x.lap}</td><td><b>${fmt(x.t)}</b></td><td>${x.pb ? (x.prev ? '🥇 Nytt bästa varv' : 'Första varvet på listan') : 'Ditt bästa ' + fmt(x.prev)}</td><td>plats ${x.rank} av ${x.n}</td></tr>`).join('') + '</table>' : '';
  const brick = ride.wk.im ? `<h2>🏃 Brick-pass nu</h2><p class="st">Byt till löparskor direkt och spring 15–20 min lugnt (Z2). Benen ska vänja sig vid att springa på trötta cykelben – precis som på Ironman.</p>` : '';
  const fuelTxt = ride.wk.im ? `<p class="st">Energi: ${ride.fuel} intag av ${ride.fuel + ride.fuelMissed} påminnelser ≈ ${Math.round(ride.fuel * S.carbs / 3)} g kolhydrater (mål ${S.carbs} g/h).</p>` : '';
  $('sumtxt').innerHTML = extra + brick + (ride.wk.after || '') + fuelTxt + `<table>
   <tr><td>Tid</td><td><b>${fmt(r.length)}</b></td><td>Distans</td><td><b>${km.toFixed(2)} km</b></td></tr>
   <tr><td>Snittwatt</td><td><b>${Math.round(avg)} W</b></td><td>Normaliserad (NP)</td><td><b>${Math.round(np)} W</b></td></tr>
   <tr><td>Snittpuls</td><td><b>${ahr}</b></td><td>Maxpuls</td><td><b>${mhr}</b></td></tr>
   <tr><td>Intensitet (IF)</td><td><b>${IF.toFixed(2)}</b></td><td>TSS</td><td><b>${tss}</b></td></tr>
   <tr><td>Energi</td><td><b>${kj} kJ</b></td><td>Omkörningar</td><td><b>${ride.passes}</b></td></tr>
   <tr><td>Energiintag</td><td><b>${ride.fuel} av ${ride.fuel + ride.fuelMissed}</b></td><td>Varv</td><td><b>${ride.lap}</b></td></tr></table>${segHtml}${lapHtml}
   ${ride.tiz.slice(1).some(x => x) ? '<h2>Tid i pulszoner</h2><table><tr>' + [1, 2, 3, 4, 5].map(z => `<td style="color:${HRZC[z]}">Z${z}<br><b>${fmt(ride.tiz[z])}</b></td>`).join('') + '</tr></table>' : ''}
   <p class="st">Ironman-prognos cykel: ${Math.round(imW)} W på plan väg ≈ ${imH.toFixed(1)} h för 180 km (grov uppskattning).</p>`;
  const unlockedBefore = Bikes.BIKES.filter(b => bikeOK(b.id)).map(b => b.id), kitsBefore = KITS.filter(kitOK).map(k => k.id);
  const h = JSON.parse(localStorage.getItem('nr_hist') || '[]');
  lastHistKey = Math.round(r[0].ts / 60000); lastStats = { np: Math.round(np), tss, ifac: IF, ftp: S.ftp, kj };
  h.push({ key: lastHistKey, sport: 'ride', date: new Date().toLocaleDateString('sv-SE'), name: ride.wk.name, route: R.ROUTE.name, sec: r.length, km: km.toFixed(1), avg: Math.round(avg), np: Math.round(np), tss, ftp: S.ftp });
  localStorage.setItem('nr_hist', JSON.stringify(h));
  const tro0 = JSON.stringify(S.tro || {}); troSnap = tro0;
  S.tro = Object.assign({}, S.tro); if (km >= 89.5) S.tro.half = true; if (km >= 179.5) S.tro.full = true;
  if (JSON.stringify(S.tro) !== tro0) {
    saveS(); setBike(BIKE.id);
    const big = S.tro.full && !JSON.parse(tro0).full;
    $('sumtxt').insertAdjacentHTML('afterbegin', `<div class="reveal"><div class="rv1">${big ? '🏆🔥🏆' : '🏅✨'}</div><div class="rv2">${big ? 'HELDISTANS KLAR' : 'HALVDISTANS KLAR'}</div><div class="rv3">${big ? '180 km på cykeln. Titta på din cyklist nästa gång du kör.' : '90 km på cykeln. Titta på din cyklist nästa gång du kör.'}</div></div>`);
    setTimeout(() => { A.chime(); setTimeout(() => A.cheer(5), 600); }, 300);
  }
  const newKits = KITS.filter(k => kitOK(k) && !kitsBefore.includes(k.id));
  if (newKits.length) $('sumtxt').insertAdjacentHTML('afterbegin', newKits.map(k => `<p style="font-size:20px">🔓 Nytt kit i garderoben: <b style="color:var(--cy)">👕 ${k.name}</b></p>`).join(''));
  const newBikes = Bikes.BIKES.filter(b => bikeOK(b.id) && !unlockedBefore.includes(b.id));
  if (newBikes.length) { $('sumtxt').insertAdjacentHTML('afterbegin', newBikes.map(b => `<p style="font-size:20px">🔓 Ny cykel upplåst: <b style="color:var(--cy)">${b.icon} ${b.name}</b>. Välj den i garaget!</p>`).join('')); setTimeout(() => A.chime(), 400); }
  lastSummary = { name: `${ride.wk.name} – ${R.ROUTE.name}`, desc: `NORRSKEN Ride · ${km.toFixed(1)} km · NP ${Math.round(np)} W · TSS ${tss}${ride.segRes.filter(x => x.pb).length ? ' · ' + ride.segRes.filter(x => x.pb).map(x => '🥇 ' + x.name + ' ' + fmt(x.t)).join(', ') : ''}` };
  $('bStrava').disabled = false; $('bStrava').textContent = '🟧 Ladda upp till Strava';
  $('stravaRes').innerHTML = 'Du kan också ladda ner filen och ladda upp den på strava.com → Ladda upp aktivitet → Fil.';
  $('sum').classList.remove('hidden');
  if (S.stravaAuto && Strava.connected()) uploadStrava();
}
// Avsluta: fråga först, med möjlighet att fortsätta cykla. Åkturen står still medan du väljer.
$('bEnd').onclick = () => {
  if (!ride.on) return;
  ride.endWasPaused = ride.paused; ride.paused = true; ride.autoPaused = false; btn('bPause', '▶', 'Fortsätt');
  $('endqTxt').textContent = `${(player.d / 1000).toFixed(1).replace('.', ',')} km på ${fmt(ride.t)}. Åkturen är pausad medan du bestämmer dig.`;
  $('endq').classList.remove('hidden');
};
$('eqBack').onclick = () => { $('endq').classList.add('hidden'); ride.paused = !!ride.endWasPaused; btn('bPause', ride.paused ? '▶' : '⏸', ride.paused ? 'Fortsätt' : 'Paus'); };
$('eqSave').onclick = () => { $('endq').classList.add('hidden'); endRide(); };
$('eqDrop').onclick = () => { $('endq').classList.add('hidden'); endRide(); if (!$('sum').classList.contains('hidden')) discardRide(false); };
$('bPause').onclick = () => { ride.paused = !ride.paused; ride.autoPaused = false; btn('bPause', ride.paused ? '▶' : '⏸', ride.paused ? 'Fortsätt' : 'Paus'); };
$('bFs').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
$('bErgUp').onclick = () => { ride.adj = +(ride.adj + 0.05).toFixed(2); toast(`Svårighet ${Math.round(ride.adj * 100)} %`); lastGrade = null; if (ride.segs) applyTarget(true); };
$('bErgDn').onclick = () => { ride.adj = +Math.max(0.3, ride.adj - 0.05).toFixed(2); toast(`Svårighet ${Math.round(ride.adj * 100)} %`); lastGrade = null; if (ride.segs) applyTarget(true); };
$('bSkip').onclick = () => { if (ride.segs) { ride.segIdx++; ride.segT = 0; if (ride.segIdx >= ride.segs.length) endRide(); else applyTarget(true); } };
$('bBack').onclick = () => { $('sum').classList.add('hidden'); $('start').classList.remove('hidden'); renderList(); };
$('simr').oninput = e => { sim.w = +e.target.value; $('simw').textContent = sim.w; };
addEventListener('keydown', e => { if (!sim.on) return; if (e.key === 'ArrowUp') sim.w = Math.min(600, sim.w + 10); if (e.key === 'ArrowDown') sim.w = Math.max(0, sim.w - 10); $('simr').value = sim.w; $('simw').textContent = sim.w; });
const btn = (id, ic, lb) => { $(id).innerHTML = `${ic}<span class="lb"> ${lb}</span>`; };
btn('bSound', A.sound.on ? '🔊' : '🔇', 'Ljud');
$('bSndTest').onclick = async () => {
  A.initAudio(); if (!A.sound.on) { A.sound.toggle(); btn('bSound', '🔊', 'Ljud'); }
  A.chime(); A.say('Sound check');
  await sleep(500); const l = A.level();
  $('sndRes').textContent = `Ljudet är ${A.state() === 'running' ? 'igång' : 'inte igång (' + A.state() + ')'}. ${l > 0.01 ? 'Hörde du fanfaren? Om inte: kolla volymen och att rätt högtalare är vald.' : 'Ingen signal ut, tryck igen.'}`;
};
$('bSound').onclick = () => { A.initAudio(); const on = A.sound.toggle(); btn('bSound', on ? '🔊' : '🔇', 'Ljud'); if (on) A.chime(); log('Ljud: ' + (on ? 'på' : 'av') + ' (' + A.state() + ')'); };
$('fuel').onclick = () => { ride.fuel++; $('fuel').classList.add('hidden'); toast('👍 Bra! Magen tränas för Ironman'); clearTimeout(fuelTimer); };
let fuelTimer = 0;

// ---------- händelser ----------
const crossed = (prev, cur, x) => Math.floor((cur - x) / R.L) > Math.floor((prev - x) / R.L);
const PB = JSON.parse(localStorage.getItem('nr_pb') || '{}');
function events(prevD) {
  const d = player.d;
  for (const sg of R.SEGMENTS) {
    if (crossed(prevD, d, sg.a)) { ride.segActive[sg.id] = { t0: ride.t, trace: [0] }; toast(`${sg.icon} ${sg.name} – start!${PBT[pbKey(sg)] ? ' Jaga ditt PB!' : ''}`); A.beep(988, 0.25); }
    const act = ride.segActive[sg.id];
    if (act) { const done = wrapD(player.s - sg.a); while (act.trace.length * 10 <= done && done < sg.b - sg.a + 5) act.trace.push(Math.round((ride.t - act.t0) * 10) / 10); }
    if (crossed(prevD, d, sg.b) && ride.segActive[sg.id]) {
      const t = ride.t - ride.segActive[sg.id].t0, trace = ride.segActive[sg.id].trace; delete ride.segActive[sg.id];
      const k = pbKey(sg), best = PB[k]; const pb = !best || t < best;
      if (pb) { PB[k] = t; localStorage.setItem('nr_pb', JSON.stringify(PB)); PBT[k] = trace; try { localStorage.setItem('nr_pbtrace', JSON.stringify(PBT)); } catch (e) { } A.chime(); }
      ride.segRes.push({ name: sg.name, icon: sg.icon, t, pb, best: best || t });
      toast(`${sg.icon} ${sg.name}: ${fmt(t)}${pb ? ' – 🥇 personbästa!' : ` (PB ${fmt(best)})`}`);
    }
  }
  if (ride.lapSt) { const done = d - ride.lapSt.d; while (ride.lapTr.length * LB.STEP <= done && done < R.L + 5) ride.lapTr.push(Math.round((ride.t - ride.lapSt.t) * 10) / 10); }
  if (crossed(prevD, d, 0.5) && d > 10) { ride.lap++; ride.evDone.clear(); lapDone(); }
  for (const ev of world.events) {
    const key = ev.kind + ev.s;
    if (!ride.evDone.has(key) && crossed(prevD, d, ev.s - 70)) {
      ride.evDone.add(key); toast((({ moose: '🫎 ', crowd: '📣 ', cows: '🐄 ', lighthouse: '🗼 ', sea: '⛵ ', camel: '🐪 ', caravan: '🐫 ', pyramid: '🔺 ', sphinx: '🦁 ', oasis: '🌴 ' })[ev.kind] || '✨ ') + ev.name);
      if (ev.kind === 'crowd') { A.cheer(7); setTimeout(() => A.cheer(6), 6500); crowdShout(); }
    }
  }
  const z = R.zoneAt(player.s); if (ride.zone !== z.name) { if (ride.zone) toast('Välkommen till ' + z.name); ride.zone = z.name; }
  if (!ride.auroraToast && ride.t > 25 * 60) { ride.auroraToast = true; toast(R.GEOM_IS_OKEN ? '🌙 Solen går ner – neonljusen tänds i Palmstaden …' : '✨ Norrskenet tänds på himlen …'); }
  if (ride.t > ride.nextFuel) { ride.nextFuel += 20 * 60; $('fuel').textContent = `🍌 Dags att äta: ca ${Math.round(S.carbs / 3)} g kolhydrater + drick. Tryck när du gjort det`; $('fuel').classList.remove('hidden'); A.beep(660, 0.15); A.beep(880, 0.2, 0.22, 0.18); fuelTimer = setTimeout(() => { if (!$('fuel').classList.contains('hidden')) { ride.fuelMissed++; $('fuel').classList.add('hidden'); } }, 90000); }
  for (const b of BOTS) {
    const rel = Math.sign(wrapD(b.s - player.s));
    if (ride.t < 25) { b.rel = rel; continue; } // inga omkörningsrop i startklungan
    if (b.rel > 0 && rel < 0 && Math.abs(wrapD(b.s - player.s)) < 30) { ride.passes++; if (b.passShout) { toast('💪 "' + b.passShout + '" ' + pick(b.pass)); setTimeout(() => A.say(b.passShout, b.voice), 500); } else { toast('💪 ' + pick(b.pass)); if (b.passVoice) setTimeout(() => A.say(b.passVoice.t, b.passVoice), 400); } A.whoosh(); A.cheer(2.2); }
    if (b.rel < 0 && rel > 0 && Math.abs(wrapD(b.s - player.s)) < 30) { A.whoosh(); if (b.shout) { toast('💀 ' + b.shout.toUpperCase() + '! ' + pick(b.by)); A.say(b.shout); } else { toast(pick(b.by) + ' Häng på rulle!'); if (b.byVoice) A.say(b.byVoice.t, b.byVoice); } }
    b.rel = rel;
  }
}

// Ett helt varv klart: in på topplistan (bara med riktig cykel, och bara hela varv)
function lapDone() {
  const st = ride.lapSt, tr = ride.lapTr;
  ride.lapSt = { t: ride.t, d: player.d, rec: ride.rec.length }; ride.lapTr = [0];
  if (!st) return toast(`🏁 Varv ${ride.lap} klart!`);
  const t = ride.t - st.t;
  if (sim.on) return toast(`🏁 Varv ${ride.lap} på ${fmt(t)} (simulatorvarv räknas inte till topplistan)`);
  const recs = ride.rec.slice(st.rec), w = recs.length ? Math.round(recs.reduce((a, x) => a + x.p, 0) / recs.length) : 0, me = Prof.active();
  const res = LB.submit(CK, me.id, { who: me.name, t: Math.round(t * 10) / 10, date: Date.now(), w, kmh: +(R.L / t * 3.6).toFixed(1), bike: BIKE.id, kit: kitOf(S.kit), tr });
  ride.lapRes.push({ lap: ride.lap, t, ...res });
  toast(`🏁 Varv ${ride.lap} på ${fmt(t)}${res.pb ? (res.prev ? ' – nytt bästa varv!' : '') : ` (ditt bästa ${fmt(res.prev)})`} · plats ${res.pb ? res.rank : LB.list(CK).findIndex(x => x.id === me.id) + 1} av ${res.n} på topplistan`);
  if (res.pb) { A.chime(); buildShadows(); }
}
// ---------- skuggåkare: topplistans bästa varv cyklar med dig ----------
const CK = LB.courseKey(R.GEOM_ID, R.L);
let shadows = [];
function buildShadows() {
  for (const g of shadows) scene.remove(g.obj);
  shadows = [];
  const me = Prof.active().id, l = LB.list(CK).filter(e => e.tr && e.tr.length > 10);
  const sel = l.filter(e => e.id !== me).slice(0, 3), mine = l.find(e => e.id === me); if (mine) sel.push(mine);
  sel.forEach((e, i) => {
    const own = e.id === me, obj = riderFrom(e.kit, e.bike), name = own ? 'Ditt bästa varv' : e.who;
    const sm = new THREE.MeshStandardMaterial({ color: 0x0b0c1c, roughness: 0.45, metalness: 0.3, emissive: own ? 0x0b5a58 : 0x34206e, emissiveIntensity: 0.9, transparent: true, opacity: 0.62 });
    obj.traverse(o => { if (o.isSprite) return; o.castShadow = false; if (o.material) o.material = sm; });
    obj.add(nameTag('👻 ' + name + ' ' + fmt(e.t), own ? '#9ff7ec' : '#cbbcff'));
    obj.visible = false; scene.add(obj);
    shadows.push({ e, own, name, obj, s: 0, d: 0, x: 0, v: 0, lane: [-2.7, -2.05, -1.4, -0.75][i] });
  });
}
function stepShadows(dt) {
  for (const g of shadows) {
    const el = ride.on && ride.lapSt ? ride.t - ride.lapSt.t : -1;
    if (el < 0 || el > g.e.t + 8) { g.obj.visible = false; g.on = false; continue; }
    const x = Math.min(LB.posAt(g.e.tr, el), R.L);
    g.v = dt > 0 ? (x - g.x) / dt : 0; g.x = x; g.d = ride.lapSt.d + x; g.s = ((g.d % R.L) + R.L) % R.L;
    g.on = true; g.obj.visible = true; placeObj(g, dt, el < g.e.t && !ride.paused ? 88 : 0);
  }
}

// ---------- simuleringssteg ----------
let minBuf = [], sampleAcc = 0, ergAcc = 0;
function bikeFresh() { return B.status === 'ok' && now() - B.last < 3000; }
// Nedräkning 3-2-1-KÖR innan alla får rulla iväg
function countdown(dt) {
  const before = Math.ceil(ride.cd); ride.cd -= dt; const n = Math.ceil(ride.cd);
  const el = $('cd');
  if (ride.cd <= 0) { el.textContent = 'KÖR!'; el.className = 'go'; A.beep(1318, 0.5, 0.55); A.say('Go', { pitch: 0.9, rate: 1 }); setTimeout(() => el.classList.add('hidden'), 900); return; }
  if (n !== before || el.classList.contains('hidden')) { el.textContent = n; el.className = 'n'; void el.offsetWidth; el.className = 'n pop'; A.beep(660, 0.25, 0.5); }
}
// Publiken hejar med röst
function crowdShout() {
  const n = player.name, L = [`Heja ${n}!`, `Kör ${n}, kör!`, 'Heja heja heja!', `Snyggt ${n}!`, 'Ge allt nu!', 'Bra jobbat!'];
  [0, 1600, 3300, 5200].forEach((ms, i) => setTimeout(() => { if (ride.on) A.say(pick(L), { lang: 'sv-SE', pitch: 0.8 + Math.random() * 0.9, rate: 1 + Math.random() * 0.25, queue: true }); }, ms + i * 100));
}
function step(dt) {
  // indata
  if (sim.on) {
    const want = ride.segs ? curTargetW() + Math.sin(ride.t / 3) * 6 : sim.w;
    live.p += (want - live.p) * Math.min(1, dt * 3); live.cad = live.p > 5 ? (ride.segs?.[ride.segIdx]?.[3]?.cad ? 97 : 86) + Math.sin(ride.t / 7) * 3 : 0;
    const hrT = Math.min(182, 60 + (live.p / S.ftp) * 110); H.bpm = H.bpm ? H.bpm + (hrT - H.bpm) * dt / 25 : 70; H.last = now();
  }
  const fresh = sim.on || bikeFresh();
  ride.waiting = !fresh;
  // Slutar du trampa pausas åkturen efter 3 s, och den fortsätter när du trampar igen.
  // Har cykeln stått still en stund startas den om och får motståndet på nytt (annars kan den ligga kvar på nivå 1).
  if (!sim.on) {
    if (!fresh || (live.cad < 1 && live.p < 1)) ride.zero = (ride.zero || 0) + dt;
    else { if (ride.zero > 2) kickBike(false); ride.zero = 0; }
    if (fresh && ride.zero > 3 && ride.t > 5 && !ride.paused) autoPause();
  }
  if (!fresh) { live.p *= Math.pow(0.2, dt); live.cad *= Math.pow(0.2, dt); }
  const P = live.p;
  // drafting
  ride.draft = false;
  for (const b of BOTS) { const gap = wrapD(b.s - player.s); if (gap > 0.8 && gap < 7 && Math.abs(b.lane - player.lane) < 1.1) ride.draft = true; }
  const cda = BIKE.cda * (ride.draft ? 0.68 : 1);
  const prevD = player.d;
  if (S.spdsrc === 'bike' && !sim.on && fresh && B.speed > 0) { player.v += (B.speed / 3.6 - player.v) * Math.min(1, dt * 2); player.d += player.v * dt; player.s = ((player.d % R.L) + R.L) % R.L; }
  else stepRider(player, P, dt, cda);
  // omkörningsfil
  let block = false; for (const b of BOTS) { const gap = wrapD(b.s - player.s); if (gap > -2 && gap < 9 && b.v < player.v - 0.3 && Math.abs(b.lane - 1.0) < 1.2) block = true; }
  player.lane += ((block ? -2.4 : 1.0) - player.lane) * Math.min(1, dt * 1.2);
  // bottar och skugga
  for (const b of BOTS) {
    const g = R.grade(b.s);
    const ramp = Math.min(1, 0.3 + ride.t / 75); // mjuk start: klungan rullar igång tillsammans
    if (b.vBase) { const tgt = ramp * b.vBase / 3.6 * Math.max(0.35, 1 - b.k * Math.max(g, 0)) * (1 + Math.min(0.25, Math.max(-g, 0) * 0.04)) * (1 + 0.04 * Math.sin(ride.t / 23 + b.ph)); b.v += Math.max(-1.5 * dt, Math.min(0.5 * dt, (tgt - b.v) * Math.min(1, dt * 0.6))); b.d += b.v * dt; b.s = ((b.d % R.L) + R.L) % R.L; continue; }
    let bp = ramp * b.wkg * b.mass * (1 + 0.08 * Math.sin(ride.t / 37 + b.ph) + 0.04 * Math.sin(ride.t / 9 + b.ph * 3));
    if (g > 3) bp *= 1.12; if (g < -2.5) bp *= 0.35;
    b.pw = bp; stepRider(b, bp, dt, b.cda || 0.33, 0.6);
  }
  stepRider(ghost, S.ftp * S.impct / 100, dt, 0.32);
  // pass
  if (ride.segs && !ride.paused && !ride.waiting) {
    ride.segT += dt; const s = ride.segs[ride.segIdx];
    if (s && ride.segT >= s[0]) {
      ride.segIdx++; ride.segT = 0;
      if (ride.segIdx >= ride.segs.length) { toast('Passet klart! 🎉'); endRide(); return; }
      applyTarget(true); A.beep(1046, 0.35, 0.25); const n = ride.segs[ride.segIdx]; toast(`${n[3]?.txt ? n[3].txt + ' · ' : ''}${Math.round(n[1] * S.ftp * ride.adj)} W i ${fmt(n[0])}`);
    } else if (s && s[1] !== s[2]) { ergAcc += dt; if (ergAcc > 3) { ergAcc = 0; applyTarget(false); } }
  } else if (B.cp && !sim.on && (S.ctrl === 'all' || S.ctrl === 'sim')) { // fri åkning: lutningen i lägen, bara riktiga backar
    // Lutningen där du cyklar just nu (80 m bakom till 40 m fram), inte nedförsbacken efter krönet.
    // Tyngre direkt när backen börjar (3 s), lättare först när det har planat ut en stund (8 s).
    // Lättare läge kräver att lutningen ligger klart under gränsen (0,8 %), så att en backe som pendlar
    // runt en gräns inte hoppar mellan två lägen.
    let avg = 0; for (let k = -4; k <= 2; k++) avg += R.grade(player.s + k * 20); avg /= 7;
    const ci = BANDS.indexOf(ride.band), up = bandIdx(avg), dn = bandIdx(avg + 0.8);
    const band = BANDS[ci < 0 ? up : up > ci ? up : dn < ci ? dn : ci];
    if (band !== ride.bandCand) { ride.bandCand = band; ride.bandSince = ride.t; }
    const held = ride.t - ride.bandSince, since = (now() - lastGradeT) / 1000, cur = ride.band;
    const change = cur == null || (band > cur ? held > 3 && since > 4 : band < cur && held > 8 && since > 10);
    if (change && band !== cur) sendBand(band);
    else if (lastGrade === null && since > 2) sendBand(cur == null ? band : cur); // efter ändrad svårighet eller ny anslutning
    else if (cur != null && (since > 45 || (ride.lvl && B.lvl != null && B.lvl < lvlShown(ride.lvl) - 2 && B.lvl <= Math.max(1, lvlShown(B.resRange[0])) && since > 6)))
      sendBand(cur); // påminn cykeln om läget ibland, och direkt om den själv har släppt till lägsta nivån
  }
  // pulsstyrning: justera watten var 10:e sekund så att pulsen hamnar i zonen
  const cs = ride.segs && ride.segs[ride.segIdx];
  if (cs && cs[3]?.hrz && !ride.waiting) {
    const hr = curHR(); ride.hrCtlT += dt;
    if (hr && ride.hrCtlT > 10 && ride.segT > 90) {
      ride.hrCtlT = 0; const [lo, hi] = zoneBpm(cs[3].hrz), loT = lo + 4, hiT = hi - 5;
      const old = ride.hrOff;
      if (hr > hiT) ride.hrOff -= hr > hi ? 8 : 4; else if (hr < loT) ride.hrOff += 4;
      ride.hrOff = Math.max(-0.35 * S.ftp, Math.min(0.25 * S.ftp, ride.hrOff));
      if (ride.hrOff !== old) applyTarget(true);
    }
  }
  events(prevD);
  if (ride.wk && ride.wk.dist) {
    const left = ride.wk.dist - player.d;
    if (!ride.brickToast && left < 2000) { ride.brickToast = true; toast('2 km kvar – ställ fram löparskorna för brick-passet!'); }
    if (left <= 0) { toast('🏁 ' + (ride.wk.dist / 1000) + ' km klart!'); A.chime(); endRide(); return; }
  }
  if (ride.segs) { // pip 3-2-1 före intervallbyte
    const s = ride.segs[ride.segIdx]; if (s) { const left = s[0] - ride.segT, n = Math.ceil(left); if (left < 3.05 && n !== ride.beepIdx && n > 0) { ride.beepIdx = n; A.beep(660, 0.12); } if (left > 3.1) ride.beepIdx = -1; }
  }
}
function sample() {
  const hr = curHR();
  const x = { ts: Date.now(), p: Math.round(live.p), c: Math.round(live.cad), hr: Math.round(hr) || 0, d: player.d, alt: R.elev(player.s) };
  ride.rec.push(x); accStats(ride.st, x);
  const z = hrZone(hr); if (z) ride.tiz[z]++;
  minBuf.push(live.p); if (minBuf.length > 60) minBuf.shift(); if (minBuf.length === 60) ride.maxMin = Math.max(ride.maxMin, minBuf.reduce((a, b) => a + b, 0) / 60);
}
function curHR() {
  if (H.dev && H.status === 'ok' && now() - H.last < 5000) return H.bpm;
  if (sim.on) return H.bpm;
  if (B.hrFromBike > 0 && bikeFresh()) return B.hrFromBike;
  return 0;
}

// ---------- autospara ----------
const SAVE_KEY = 'nr_autosave';
function autosave() {
  if (!ride.on || ride.rec.length < 5) return;
  const r = ride.rec, ts0 = r[0].ts;
  const pack = { v: 1, at: Date.now(), route: R.ROUTE.id, wk: ride.wk.id, name: ride.wk.name, t: ride.t, segIdx: ride.segIdx, segT: ride.segT, adj: ride.adj, d: player.d, lap: ride.lap,
    segRes: ride.segRes, passes: ride.passes, fuel: ride.fuel, fuelMissed: ride.fuelMissed, nextFuel: ride.nextFuel, maxMin: ride.maxMin, tiz: ride.tiz, hrOff: ride.hrOff, brickToast: ride.brickToast, sim: sim.on, ts0,
    rec: { ts: r.map(x => Math.round((x.ts - ts0) / 1000)), p: r.map(x => x.p), c: r.map(x => x.c), hr: r.map(x => x.hr), d: r.map(x => Math.round(x.d * 10) / 10), alt: r.map(x => Math.round(x.alt * 10) / 10) } };
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(pack)); } catch (e) { log('Autospara misslyckades: ' + errTxt(e)); }
}
setInterval(autosave, 10000);
addEventListener('pagehide', autosave);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') autosave(); });
function renderResume() {
  const el = $('resume'); el.innerHTML = '';
  let k = null; try { k = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { }
  if (!k || Date.now() - k.at > 24 * 3600e3) return;
  const w = allWorkouts().find(x => x.id === k.wk);
  if (!w) { localStorage.removeItem(SAVE_KEY); return; }
  const rn = (R.ROUTES[k.route] || {}).name || '';
  el.innerHTML = `<div class="wk"><b>⏯ Avbruten åktur: ${k.name}</b><small>${rn} · ${(k.d / 1000).toFixed(1)} km · ${fmt(k.t)} · sparad ${new Date(k.at).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })}</small>
    <div class="row" style="margin-top:8px"><button class="pri" id="rsGo">Fortsätt där du var</button><button id="rsEnd">Avsluta och spara</button><button id="rsDel">Släng</button></div></div>`;
  $('rsGo').onclick = () => {
    if (k.route !== R.ROUTE.id) { localStorage.setItem('nr_route', k.route); location.reload(); return; }
    if (k.sim) sim.on = true; startRide(w, k);
  };
  $('rsEnd').onclick = () => { if (k.route !== R.ROUTE.id) { localStorage.setItem('nr_route', k.route); location.reload(); return; } sim.on = true; startRide(w, k); setTimeout(() => { endRide(); sim.on = false; }, 50); };
  $('rsDel').onclick = () => { if (confirm('Släng den avbrutna åkturen?')) { localStorage.removeItem(SAVE_KEY); renderResume(); } };
}

// ---------- egna pass: redigerare ----------
let edId = null, edRows = [];
function openEditor(c) {
  edId = c ? c.id : null; edRows = c ? c.rows.map(r => [...r]) : [[10, 45, 65], [20, 75, ''], [5, 50, '']];
  $('edName').value = c ? c.name : 'Mitt pass'; $('edDel').classList.toggle('hidden', !c);
  $('edInt').classList.add('hidden'); drawEditor(); $('editor').classList.remove('hidden');
}
function drawEditor() {
  const box = $('edRows'); box.innerHTML = '';
  edRows.forEach((r, i) => {
    const d = document.createElement('div'); d.className = 'edrow';
    d.innerHTML = `<span style="width:22px;opacity:.6">${i + 1}.</span><input type="number" step="0.25" min="0.25" value="${r[0]}"> min <input type="number" min="20" max="250" value="${r[1]}"> % <span style="opacity:.6">→</span> <input type="number" min="20" max="250" value="${r[2]}" placeholder="slut"> % <button>✕</button>`;
    const [a, b, c] = d.querySelectorAll('input');
    a.oninput = () => { r[0] = a.value; prev(); }; b.oninput = () => { r[1] = b.value; prev(); }; c.oninput = () => { r[2] = c.value; prev(); };
    d.querySelector('button').onclick = () => { edRows.splice(i, 1); drawEditor(); };
    box.appendChild(d);
  });
  prev();
}
function prev() {
  const c = $('edPrev'), D = Math.min(2, devicePixelRatio || 1); c.width = c.clientWidth * D; c.height = c.clientHeight * D;
  const w = customToWk({ id: 'x', name: '', rows: edRows }); const segs = w.segs();
  if (segs.length) drawSegs(c, segs, -1); else c.getContext('2d').clearRect(0, 0, c.width, c.height);
  const min = segs.reduce((a, x) => a + x[0], 0) / 60;
  let tss = 0; segs.forEach(x => { const f = (x[1] + x[2]) / 2; tss += x[0] / 3600 * f * f * 100; });
  $('edSum').textContent = segs.length ? `${Math.round(min)} min · ca ${Math.round(tss)} TSS · snitt ca ${Math.round(segs.reduce((a, x) => a + x[0] * (x[1] + x[2]) / 2, 0) / Math.max(1, min * 60) * S.ftp)} W med FTP ${S.ftp} W` : 'Lägg till minst ett steg.';
}
function saveEditor() {
  const rows = edRows.filter(r => +r[0] > 0 && +r[1] > 0).map(r => [+r[0], +r[1], r[2] === '' || r[2] == null ? '' : +r[2]]);
  if (!rows.length) { toast('Lägg till minst ett steg'); return null; }
  const all = loadCustom(), c = { id: edId || 'c' + Date.now(), name: ($('edName').value || 'Mitt pass').slice(0, 60), rows };
  const i = all.findIndex(x => x.id === c.id); if (i >= 0) all[i] = c; else all.push(c);
  saveCustom(all); $('editor').classList.add('hidden'); renderList(); toast('Passet sparat'); return c;
}
$('bNewWk').onclick = () => openEditor(null);
$('edAdd').onclick = () => { edRows.push([5, 60, '']); drawEditor(); };
$('edIntBtn').onclick = () => $('edInt').classList.toggle('hidden');
$('iGo').onclick = () => { const n = Math.max(1, Math.min(30, +$('iN').value || 1)); for (let i = 0; i < n; i++) { edRows.push([+$('iW').value || 1, +$('iWp').value || 90, '']); if (+$('iR').value > 0 && i < n - 1) edRows.push([+$('iR').value, +$('iRp').value || 55, '']); } $('edInt').classList.add('hidden'); drawEditor(); };
$('edSave').onclick = saveEditor;
$('edStart').onclick = () => { const c = saveEditor(); if (c) startRide(customToWk(c)); };
$('edDel').onclick = () => { if (!confirm('Ta bort passet?')) return; saveCustom(loadCustom().filter(x => x.id !== edId)); $('editor').classList.add('hidden'); renderList(); };
$('edCancel').onclick = () => $('editor').classList.add('hidden');

// ---------- TCX ----------
function buildTCX() {
  const r = ride.rec; if (!r.length) return null; const iso = t => new Date(t).toISOString();
  const tp = r.map(x => `<Trackpoint><Time>${iso(x.ts)}</Time><AltitudeMeters>${x.alt.toFixed(1)}</AltitudeMeters><DistanceMeters>${x.d.toFixed(1)}</DistanceMeters>${x.hr ? `<HeartRateBpm><Value>${x.hr}</Value></HeartRateBpm>` : ''}<Cadence>${x.c}</Cadence><Extensions><ns3:TPX><ns3:Watts>${x.p}</ns3:Watts></ns3:TPX></Extensions></Trackpoint>`).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8"?><TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:ns3="http://www.garmin.com/xmlschemas/ActivityExtension/v2"><Activities><Activity Sport="Biking"><Id>${iso(r[0].ts)}</Id><Lap StartTime="${iso(r[0].ts)}"><TotalTimeSeconds>${r.length}</TotalTimeSeconds><DistanceMeters>${r[r.length - 1].d.toFixed(1)}</DistanceMeters><Calories>0</Calories><Intensity>Active</Intensity><TriggerMethod>Manual</TriggerMethod><Track>${tp}</Track></Lap><Notes>NORRSKEN Ride – ${ride.wk.name}</Notes></Activity></Activities></TrainingCenterDatabase>`;
  return xml;
}
function downloadTCX() {
  const xml = buildTCX(); if (!xml) return; const r = ride.rec;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }));
  a.download = `norrsken-${new Date(r[0].ts).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.tcx`; a.click();
}
$('bTcx').onclick = downloadTCX;
function downloadFIT() {
  const r = ride.rec, bytes = Sync.buildFIT(r, lastStats || { np: 0, tss: 0, ifac: 0, ftp: S.ftp, kj: 0 }); if (!bytes) return;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  a.download = `norrsken-${new Date(r[0].ts).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.fit`; a.click();
}
$('bFit').onclick = downloadFIT;
// Släng ett testpass: bort ur historiken och personbästa återställs
$('bDiscard').onclick = () => discardRide(true);
function discardRide(ask) {
  if (ask && !confirm('Släng det här passet? Det tas bort ur historiken och eventuella nya personbästa räknas inte.')) return;
  if (ride.lapRes?.length) { LB.restore(lbSnap); buildShadows(); } // varven från passet ut ur topplistan
  const h = JSON.parse(localStorage.getItem('nr_hist') || '[]').filter(x => x.key !== lastHistKey);
  localStorage.setItem('nr_hist', JSON.stringify(h));
  if (pbSnap) {
    for (const k of Object.keys(PB)) delete PB[k]; Object.assign(PB, JSON.parse(pbSnap.pb));
    for (const k of Object.keys(PBT)) delete PBT[k]; Object.assign(PBT, JSON.parse(pbSnap.pbt));
    localStorage.setItem('nr_pb', JSON.stringify(PB)); try { localStorage.setItem('nr_pbtrace', JSON.stringify(PBT)); } catch (e) { }
  }
  if (troSnap != null && JSON.stringify(S.tro || {}) !== troSnap) { S.tro = JSON.parse(troSnap); saveS(); setBike(BIKE.id); }
  troSnap = null;
  const up = $('bStrava').textContent.startsWith('✓');
  $('sum').classList.add('hidden'); $('start').classList.remove('hidden'); renderList();
  toast(up ? 'Passet är slängt här. Det finns kvar på Strava, ta bort det där om du vill.' : 'Passet är slängt och sparades inte.');
}
let lastSummary = null;
async function uploadStrava() {
  const out = $('stravaRes'), btn = $('bStrava');
  if (!Strava.connected()) { out.innerHTML = 'Strava är inte kopplat än. Gå till start och följ stegen under <b>Strava</b>.'; return; }
  const xml = buildTCX(); if (!xml) return;
  btn.disabled = true; btn.textContent = 'Laddar upp …';
  try {
    const res = await Strava.upload(xml, lastSummary.name, lastSummary.desc);
    btn.textContent = '✓ Uppladdad';
    out.innerHTML = res.url ? `✓ Klart! <a href="${res.url}" target="_blank" rel="noopener">Öppna aktiviteten på Strava</a>` : '✓ Uppladdad. Strava behandlar den fortfarande – den dyker upp om en stund.';
    log('Strava: uppladdad');
  } catch (e) {
    btn.disabled = false; btn.textContent = '🟧 Försök igen';
    const m = errTxt(e);
    out.innerHTML = /Failed to fetch|Load failed|NetworkError/i.test(m)
      ? 'Webbläsaren fick inte kontakt med Strava. Kontrollera internet och försök igen, eller ladda ner filen och ladda upp den på strava.com.'
      : `Strava svarade: ${m}. Du kan ladda ner filen och ladda upp den själv.`;
    log('Strava-fel: ' + m);
  }
}
$('bStrava').onclick = uploadStrava;

// ---------- HUD ----------
let toastT = 0;
function toast(t) { const m = $('msg'); m.textContent = t; m.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => (m.style.opacity = 0), 2800); }
function zoneColor(f) { return f < .56 ? '#8aa0ff' : f < .76 ? '#3ff2e0' : f < .88 ? '#7dff6a' : f < 1.06 ? '#ffd84f' : f < 1.2 ? '#ff9a3c' : '#ff4f6d'; }
function chip(dot, txt, state, label) { $(dot).className = 'dot ' + state; $(txt).textContent = label; }
// ---- dina siffror för åkturen (räknas löpande varje sekund) ----
function newStats() { return { n: 0, sp: 0, mx: 0, shr: 0, nhr: 0, mhr: 0, roll: [], rs: 0, q: 0, nq: 0, asc: 0, la: null }; }
function accStats(st, x) {
  st.n++; st.sp += x.p; st.mx = Math.max(st.mx, x.p);
  if (x.hr > 0) { st.shr += x.hr; st.nhr++; st.mhr = Math.max(st.mhr, x.hr); }
  st.roll.push(x.p); st.rs += x.p; if (st.roll.length > 30) st.rs -= st.roll.shift();
  if (st.roll.length === 30) { st.q += (st.rs / 30) ** 4; st.nq++; }
  if (st.la != null && x.alt > st.la) st.asc += x.alt - st.la; st.la = x.alt;
}
const hexCol = c => '#' + c.toString(16).padStart(6, '0');
const gradeCol = g => g > 6 ? '#ff4f6d' : g > 3.5 ? '#ff9a3c' : g > 1.5 ? '#ffd84f' : g < -1.5 ? '#3ff2e0' : '#ffffff';
const durTxt = s => s < 60 ? Math.round(s) + ' s' : s % 60 ? fmt(s) : s >= 3600 && s % 3600 === 0 ? (s / 3600) + ' h' : (s / 60) + ' min';
const fmtSec = s => { const a = Math.abs(Math.round(s)); return a < 60 ? a + ' s' : fmt(a); };
let leftN = 0;
function hud() {
  const P = live.p, hr = curHR(), g = R.grade(player.s), st = ride.st || newStats();
  // överst: fart, sträcka, höjdmeter, tid
  $('spd').textContent = (player.v * 3.6).toFixed(1);
  $('dist').textContent = (player.d / 1000).toFixed(2);
  $('asc').textContent = Math.round(st.asc);
  $('time').textContent = fmt(ride.t);
  // watt, W/kg, puls, kadens
  $('pw').textContent = Math.round(P); $('wkg').textContent = (P / S.kg).toFixed(1) + ' W/kg';
  $('cad').textContent = Math.round(live.cad); $('hr').textContent = hr ? Math.round(hr) : '–';
  const hz = hrZone(hr); $('hr').style.color = hz ? HRZC[hz] : '';
  const ht = $('heart'); if (hr) { ht.classList.add('beat'); ht.style.setProperty('--hb', (60 / hr).toFixed(2) + 's'); } else ht.classList.remove('beat');
  $('hrs').textContent = hz ? `Z${hz}` + (H.dev && H.status === 'ok' ? ' · band' : B.hrFromBike && !sim.on ? ' · cykel' : '') : 'puls';
  $('spds').textContent = ride.draft ? '🌀 i rygg −32 % luft' : S.spdsrc === 'bike' ? 'cykelns fart' : '';
  $('lap').textContent = `Varv ${ride.lap + 1} · ${R.zoneAt(player.s).name}`;
  const gap = wrapD(ghost.s - player.s); $('ghost').textContent = ride.t > 5 ? `IM-tempo ${gap > 0 ? '+' : ''}${Math.round(gap)} m` : '';
  // målrutan och förloppsstapeln
  let tL, tW, tT, tc, prog;
  if (ride.segs) {
    const tw = curTargetW(), s = ride.segs[ride.segIdx];
    const f = s ? (s[1] + (s[2] - s[1]) * (ride.segT / s[0])) : 0.5;
    if (s && s[3]?.hrz) { const [lo, hi] = zoneBpm(s[3].hrz); tL = `Puls Z${s[3].hrz}`; tW = `${lo}–${hi}`; tT = `≈ ${Math.round(tw)} W${hr ? '' : ' · inget band'}`; tc = HRZC[s[3].hrz]; }
    else { tL = 'Håll'; tW = `${Math.round(tw)} W`; tT = s ? `i ${fmt(s[0] - ride.segT)}` : ''; tc = zoneColor(f); }
    $('pw').style.color = Math.abs(P - tw) < tw * 0.08 ? '#7dff6a' : P < tw ? '#ffd84f' : '#ff7a7a';
    const ct = s && s[3] && s[3].cad; $('cad').style.color = ct ? (live.cad >= ct[0] && live.cad <= ct[1] + 3 ? '#7dff6a' : '#ffd84f') : ''; $('cadt').textContent = ct ? `mål ${ct[0]}–${ct[1]}` : 'kadens';
    $('intv').textContent = s ? `Steg ${ride.segIdx + 1}/${ride.segs.length}` : '';
    prog = s ? ride.segT / s[0] : 1;
    drawSegs($('wkbar'), ride.segs, ride.segs.slice(0, ride.segIdx).reduce((a, x) => a + x[0], 0) + ride.segT);
  } else if (ride.wk && ride.wk.im) {
    const tw = S.ftp * S.impct / 100, left = Math.max(0, ride.wk.dist - player.d);
    tL = 'IM-tempo'; tW = `${Math.round(tw)} W`; tT = `${(left / 1000).toFixed(1)} km kvar`; tc = '#ff4fd8';
    $('pw').style.color = Math.abs(P - tw) < tw * 0.07 ? '#7dff6a' : P < tw ? '#ffd84f' : '#ff7a7a';
    $('intv').textContent = ''; $('cadt').textContent = 'kadens'; $('cad').style.color = '';
    prog = player.d / ride.wk.dist;
  } else {
    tL = 'Lutning'; tW = `${g >= 0 ? '' : '−'}${Math.abs(g).toFixed(1)} %`; tc = gradeCol(g) === '#ffffff' ? '#7dff6a' : gradeCol(g);
    tT = S.ctrl !== 'all' && S.ctrl !== 'sim' ? 'du växlar själv' : (B.feat.sim || B.feat.res) && B.cp ? (ride.band == null ? 'känns i cykeln' : ride.lvl ? 'cykeln: nivå ' + lvlShown(ride.lvl) : 'cykeln: ' + (ride.band > 0 ? 'backe ' + String(Math.round(ride.band * ride.adj * 10) / 10).replace('.', ',') + ' %' : ride.band < 0 ? 'nedför' : 'plant')) : 'fri åkning';
    $('pw').style.color = P > 5 ? zoneColor(P / S.ftp) : ''; $('intv').textContent = ''; $('cadt').textContent = 'kadens'; $('cad').style.color = '';
    prog = player.s / R.L;
  }
  $('tgtL').textContent = tL; $('tgtW').textContent = tW; $('tgtT').textContent = tT; $('tgtBox').style.setProperty('--tc', tc);
  $('progB').style.width = (Math.max(0, Math.min(1, prog)) * 100).toFixed(1) + '%';
  // lutning på kartan
  const ge = $('grade'); ge.textContent = `${g >= 0 ? '' : '−'}${Math.abs(g).toFixed(1)} %`; ge.style.color = gradeCol(g); ge.style.borderColor = gradeCol(g) + '88';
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
    const tr = PBT[pbKey(act)], i = Math.floor(done / 10);
    const vs = tr && tr[i] != null ? (t - tr[i]) : null;
    $('segT').innerHTML = `${fmt(t)} · ${(left / 1000).toFixed(2)} km kvar${vs != null ? ` · <b style="color:${vs <= 0 ? '#7dff6a' : '#ff8a8a'}">${vs <= 0 ? '−' : '+'}${Math.abs(vs).toFixed(1)} s mot PB</b>` : PB[pbKey(act)] ? ' · PB ' + fmt(PB[pbKey(act)]) : ''}`; $('segB').style.width = Math.min(100, done / len * 100) + '%';
  } else $('seg').classList.add('hidden');
  riderList(P);
  if (leftN++ % 3 === 0) { leftPanel(st); const dh = $('dash').offsetHeight; if (dh && dh !== hud.dh) { hud.dh = dh; document.documentElement.style.setProperty('--dashH', dh + 'px'); } }
  drawMap($('map'));
  drawProfile($('profile'));
}
const fmtGap = g => g < 1000 ? Math.round(g) + ' m' : (g / 1000).toFixed(1) + ' km';
// ---- åkare nära dig: tidsavstånd, namn och W/kg ----
function riderList(P) {
  const mob = innerWidth < 700 || innerHeight < 500, N = mob ? 2 : innerHeight < 800 ? 3 : 4, v = Math.max(player.v, 3);
  const list = BOTS.map(b => ({ n: b.tag, c: hexCol(b.col), g: wrapD(b.s - player.s), r: b.vBase ? `${(b.v * 3.6).toFixed(0)}<small>km/h</small>` : `${((b.pw || 0) / b.mass).toFixed(1)}<small>W/kg</small>` }))
    .concat([{ n: '👻 IM-tempo', c: '#ff4fd8', g: wrapD(ghost.s - player.s), r: `${(S.ftp * S.impct / 100 / S.kg).toFixed(1)}<small>W/kg</small>` }])
    .concat(shadows.filter(x => x.on).map(x => ({ n: '👻 ' + x.name, c: x.own ? '#9ff7ec' : '#cbbcff', g: x.d - player.d, r: `${fmt(x.e.t)}` }))).sort((a, b) => b.g - a.g);
  const ahead = list.filter(x => x.g > 0).slice(-N), behind = list.filter(x => x.g <= 0).slice(0, N);
  const row = x => { const s = x.g / v; return `<div class="rr" style="--rc:${x.c}"><span class="rg ${s > 0 ? 'a' : 'b'}">${s > 0 ? '+' : '−'}${fmtSec(s)}</span><span class="rn">${x.n}</span><span class="rw">${x.r}</span></div>`; };
  $('rlist').innerHTML = ahead.map(row).join('') + `<div class="rr me"><span class="rg">●</span><span class="rn">${player.name || 'Du'}</span><span class="rw">${(P / S.kg).toFixed(1)}<small>W/kg</small></span></div>` + behind.map(row).join('');
}
// ---- vänsterpanelen: passets steg, segment eller Ironman-plan + dina siffror ----
function leftPanel(st) {
  const mob = innerWidth < 700 || innerHeight < 500, el = [];
  let name = ride.wk?.name || '', sub = '', prog = 0;
  if (ride.segs) {
    const segs = ride.segs, tot = segs.reduce((a, x) => a + x[0], 0), done = segs.slice(0, ride.segIdx).reduce((a, x) => a + x[0], 0) + ride.segT, F = S.ftp * ride.adj;
    prog = done / tot; sub = `Klart om ${fmt(tot - done)} · steg ${Math.min(ride.segIdx + 1, segs.length)}/${segs.length}`;
    const maxR = innerHeight < 420 ? 3 : mob ? 4 : 8, i0 = Math.max(0, ride.segIdx - 1), i1 = Math.min(segs.length, i0 + maxR);
    for (let i = i0; i < i1; i++) {
      const s = segs[i], f = (s[1] + s[2]) / 2, info = s[3] || {};
      const w = info.hrz ? `Z${info.hrz} puls` : s[1] !== s[2] ? `${Math.round(s[1] * F)}→${Math.round(s[2] * F)} W` : `${Math.round(s[1] * F)} W`;
      const c = info.hrz ? HRZC[info.hrz] : zoneColor(f);
      if (i === ride.segIdx) el.push(`<div class="sr cur" style="--zc:${c}"><span>${fmt(s[0] - ride.segT)} kvar</span><b>${w}</b>${info.txt || info.cad ? `<em>${info.txt || ''}</em>` : ''}<i class="fill" style="width:${(ride.segT / s[0] * 100).toFixed(1)}%"></i></div>`);
      else el.push(`<div class="sr${i < ride.segIdx ? ' done' : ''}" style="--zc:${c}"><span>${durTxt(s[0])}</span><b>${w}</b></div>`);
    }
    if (i1 < segs.length) el.push(`<div class="sr more">+ ${segs.length - i1} steg till</div>`);
  } else if (ride.wk?.im) {
    const left = Math.max(0, ride.wk.dist - player.d), avgV = ride.t > 30 ? player.d / ride.t : Math.max(player.v, 1);
    prog = player.d / ride.wk.dist; sub = `${(left / 1000).toFixed(1)} km kvar · ca ${fmt(left / Math.max(1, avgV))}`;
    const nf = ride.nextFuel - ride.t;
    el.push(`<div class="sr cur" style="--zc:#ffb02e"><span>🍌 Nästa energi</span><b>${fmt(nf)}</b><em>${ride.fuel} av ${ride.fuel + ride.fuelMissed} intag · ${S.carbs} g/h</em></div>`);
    const gg = wrapD(ghost.s - player.s);
    el.push(`<div class="sr" style="--zc:#ff4fd8"><span>IM-tempo-skuggan</span><b>${gg > 0 ? '+' : ''}${Math.round(gg)} m</b></div>`);
    el.push(`<div class="sr" style="--zc:#3ff2e0"><span>Prognos ${ride.wk.dist / 1000} km</span><b>${fmt(ride.wk.dist / Math.max(1, avgV))}</b></div>`);
  } else {
    name = R.ROUTE.name; prog = player.s / R.L;
    sub = `Varv ${ride.lap + 1} · ${(player.s / 1000).toFixed(1)} av ${(R.L / 1000).toFixed(1)} km`;
  }
  if (!ride.segs) { // segmenten på banan: avstånd eller pågående tid, och ditt PB
    const segs = R.SEGMENTS.map(sg => ({ sg, to: ((sg.a - player.s) % R.L + R.L) % R.L })).sort((a, b) => (ride.segActive[b.sg.id] ? 1 : 0) - (ride.segActive[a.sg.id] ? 1 : 0) || a.to - b.to);
    for (const { sg, to } of segs.slice(0, mob ? (ride.wk?.im ? 1 : 3) : 3)) {
      const a = ride.segActive[sg.id], pb = PB[pbKey(sg)];
      el.push(`<div class="sr${a ? ' cur' : ''}" style="--zc:${sg.color}"><span>${sg.icon} ${sg.name}</span><b>${a ? fmt(ride.t - a.t0) : (to / 1000).toFixed(1) + ' km'}</b>${a ? `<em>${pb ? 'PB ' + fmt(pb) : 'Inget PB än'}</em>` : ''}</div>`);
    }
  }
  $('wkName').textContent = name; $('wkSub').textContent = sub; $('wkProg').style.width = (Math.min(1, prog) * 100).toFixed(1) + '%';
  $('steps').innerHTML = el.join('');
  const np = st.nq ? Math.pow(st.q / st.nq, 0.25) : st.n ? st.sp / st.n : 0;
  const cells = [[st.n ? Math.round(st.sp / st.n) : 0, 'snitt W'], [Math.round(np), 'NP W'], [Math.round(st.mx), 'max W'], [ride.t > 5 ? (player.d / ride.t * 3.6).toFixed(1) : '0.0', 'snittfart'], [st.nhr ? Math.round(st.shr / st.nhr) : '–', 'snittpuls'], [Math.round(st.sp / 1000), 'kJ']];
  $('stats').innerHTML = cells.map(([v, l]) => `<div><b>${v}</b><small>${l}</small></div>`).join('');
}
// ---- minikarta: hela banan uppifrån, eller nära med färdriktningen uppåt ----
const MAP = { mode: localStorage.getItem('nr_mapmode') || 'all', bg: null, pts: null, box: null };
function mapPrep() {
  if (MAP.pts) return;
  const { PX, PZ } = R.raw, n = R.NS, k = Math.max(1, Math.floor(n / 1200)), B0 = R.BOUNDS;
  MAP.pts = []; for (let i = 0; i < n; i += k) MAP.pts.push([PX[i], PZ[i], i * R.STEP]); MAP.pts.push([PX[0], PZ[0], R.L]);
  const pad = Math.max(B0.x1 - B0.x0, B0.z1 - B0.z0) * 0.12, box = { x0: B0.x0 - pad, x1: B0.x1 + pad, z0: B0.z0 - pad, z1: B0.z1 + pad }; MAP.box = box;
  // bakgrund: vatten och land, ritas en gång
  const N = 220, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), img = x.createImageData(N, N);
  const land = R.GEOM_IS_OKEN ? [46, 38, 52] : [18, 36, 52], water = [22, 110, 168];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const wx = box.x0 + (i + 0.5) / N * (box.x1 - box.x0), wz = box.z0 + (j + 0.5) / N * (box.z1 - box.z0);
    const w = R.lakeDepth(wx, wz), q = Math.min(1, w * 2.2), o = (j * N + i) * 4, shore = q > 0.05 && q < 0.6 ? 26 : 0;
    for (let ch = 0; ch < 3; ch++) img.data[o + ch] = land[ch] + (water[ch] - land[ch]) * q + shore;
    img.data[o + 3] = 255;
  }
  x.putImageData(img, 0, 0); MAP.bg = c;
  const box2 = $('mapbox'); box2.onclick = () => { MAP.mode = MAP.mode === 'all' ? 'near' : 'all'; localStorage.setItem('nr_mapmode', MAP.mode); drawMap($('map')); };
}
function drawMap(c) {
  if (!MAP.pts) return;
  const x = c.getContext('2d'), w = c.width, h = c.height; if (!w) return;
  const box = MAP.box, D = Math.min(2, devicePixelRatio || 1), near = MAP.mode === 'near';
  $('mapLbl').textContent = near ? 'Nära ⤢' : 'Hela banan ⤢';
  x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#0b1530'; x.fillRect(0, 0, w, h);
  const me = R.pos(player.s, player.lane, tmpV2), [tx, tz] = R.tangent(player.s);
  let sc;
  if (near) { sc = Math.min(w, h) / 900; x.translate(w / 2, h * 0.6); x.rotate(-Math.PI / 2 - Math.atan2(tz, tx)); x.scale(sc, sc); x.translate(-me.x, -me.z); }
  else { sc = Math.min(w / (box.x1 - box.x0), h / (box.z1 - box.z0)); x.translate(w / 2, h / 2); x.scale(sc, sc); x.translate(-(box.x0 + box.x1) / 2, -(box.z0 + box.z1) / 2); }
  x.imageSmoothingEnabled = true; x.drawImage(MAP.bg, box.x0, box.z0, box.x1 - box.x0, box.z1 - box.z0);
  const lw = px => px * D / sc, P = MAP.pts;
  const path = (a, b) => { x.beginPath(); let first = true; for (const p of P) { if (p[2] < a || p[2] > b) continue; if (first) { x.moveTo(p[0], p[1]); first = false; } else x.lineTo(p[0], p[1]); } };
  x.lineJoin = x.lineCap = 'round';
  path(0, R.L); x.strokeStyle = 'rgba(0,0,0,.55)'; x.lineWidth = lw(near ? 9 : 6); x.stroke();
  x.strokeStyle = 'rgba(235,242,255,.78)'; x.lineWidth = lw(near ? 5 : 3); x.stroke();
  for (const sg of R.SEGMENTS) { path(sg.a, sg.b); x.strokeStyle = sg.color; x.lineWidth = lw(near ? 5 : 3.2); x.stroke(); }
  path(0, player.s); x.strokeStyle = 'rgba(63,242,224,.9)'; x.lineWidth = lw(near ? 3 : 2); x.stroke();
  // start/mål
  const st0 = R.pos(0.5, 0, tmpV3); x.fillStyle = '#fff'; x.fillRect(st0.x - lw(4), st0.z - lw(4), lw(8), lw(8)); x.fillStyle = '#111'; x.fillRect(st0.x - lw(4), st0.z - lw(4), lw(4), lw(4)); x.fillRect(st0.x, st0.z, lw(4), lw(4));
  const dot = (s, lane, col, r) => { const p = R.pos(s, lane, tmpV3); x.beginPath(); x.arc(p.x, p.z, lw(r), 0, 6.283); x.fillStyle = col; x.fill(); x.lineWidth = lw(1.2); x.strokeStyle = '#061024'; x.stroke(); };
  for (const b of BOTS) dot(b.s, b.lane, hexCol(b.col), near ? 4 : 3);
  dot(ghost.s, ghost.lane, '#ff4fd8', near ? 4 : 3);
  for (const g of shadows) if (g.on) dot(g.s, g.lane, g.own ? '#9ff7ec' : '#cbbcff', near ? 4 : 3);
  // du: pil i färdriktningen med glöd
  x.save(); x.translate(me.x, me.z); x.rotate(Math.atan2(tz, tx) + Math.PI / 2);
  x.shadowColor = '#3ff2e0'; x.shadowBlur = 14 * D; x.fillStyle = '#3ff2e0'; x.strokeStyle = '#fff'; x.lineWidth = lw(1.5);
  const a = lw(near ? 9 : 7); x.beginPath(); x.moveTo(0, -a); x.lineTo(a * 0.7, a * 0.75); x.lineTo(0, a * 0.35); x.lineTo(-a * 0.7, a * 0.75); x.closePath(); x.fill(); x.shadowBlur = 0; x.stroke(); x.restore();
  x.setTransform(1, 0, 0, 1, 0, 0);
}
const tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3();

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
const DAYS = ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag'];
function renderToday() {
  const el = $('today'), today = new Date().toLocaleDateString('sv-SE');
  const p = PLAN.find(x => x.date === today) || PLAN.filter(x => x.date > today).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!p) { el.innerHTML = '<p class="st">Ingen kommande cykeldag i träningsplanen just nu.</p>'; return; }
  const w = WORKOUTS.find(x => x.id === p.wk); const d = new Date(p.date + 'T12:00');
  const when = p.date === today ? '<span style="color:var(--cy)">IDAG</span>' : `NÄSTA CYKELPASS · ${DAYS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
  el.innerHTML = `<div class="wk"><b>📅 ${when} · ${p.title}</b><small>${p.note}${w ? ' Tryck för att starta.' : ''}</small><canvas></canvas></div>`;
  const card = el.querySelector('.wk'); if (w) card.onclick = () => startRide(w);
  const c = el.querySelector('canvas'); requestAnimationFrame(() => { c.width = c.clientWidth * 2; c.height = c.clientHeight * 2; if (w && w.segs) drawSegs(c, w.segs(), -1); else drawProfile(c); });
}
function renderStrava() {
  const el = $('strava'), c = Strava.cfg();
  if (Strava.connected()) {
    el.innerHTML = `<span class="ok">✓ Kopplad till Strava${c.athlete ? ' (' + c.athlete + ')' : ''}.</span> <label><input type="checkbox" id="stAuto" ${S.stravaAuto ? 'checked' : ''}> Ladda upp automatiskt efter varje åktur</label> <a href="#" id="stOff">Koppla bort</a>`;
    $('stAuto').onchange = e => { S.stravaAuto = e.target.checked; saveS(); };
    $('stOff').onclick = e => { e.preventDefault(); Strava.disconnect(); renderStrava(); };
    return;
  }
  el.innerHTML = `Engångsinställning, ca 3 minuter:
   <ol><li>Öppna <a href="https://www.strava.com/settings/api" target="_blank" rel="noopener">strava.com/settings/api</a> och skapa en app. Namn: <b>Norrsken Ride</b>, kategori: Training, webbplats: <b>${location.origin + location.pathname}</b>, <b>Authorization Callback Domain: ${location.hostname}</b>.</li>
   <li>Kopiera <b>Client ID</b> och <b>Client Secret</b> hit. De sparas bara i den här webbläsaren.</li></ol>
   <div class="row"><input id="stId" placeholder="Client ID" value="${c.id || ''}" inputmode="numeric"><input id="stSec" placeholder="Client Secret" value="${c.secret || ''}" type="password"><button class="pri" id="stGo">Koppla Strava</button></div>`;
  $('stGo').onclick = () => { const id = $('stId').value, sec = $('stSec').value; if (!id || !sec) return toast('Fyll i både Client ID och Client Secret'); Strava.setApp(id, sec); Strava.authorize(); };
}
// ---------- cykelgaraget: din cykel på en lysande scen, sorterad i avdelningar ----------
function renderGarage() { // startsidan: vald cykel + knapp
  const st = Bikes.stats();
  $('garage').innerHTML = `<div id="wardrobeBtn"><button class="pri" id="bGarage">🚲 Öppna garaget</button><span class="st">Du kör <b>${BIKE.icon} ${BIKE.name}</b>. Du har cyklat <b>${st.km.toFixed(0)} km</b> i appen, bästa snittfart ${st.best.toFixed(1)} km/h. Nya cyklar låses upp ju mer och snabbare du cyklar.</span></div>`;
  $('bGarage').onclick = openGarage;
}
let gCat = null, gBike0 = null;
// Garderoben och garaget: kameran står still. Håll in och dra (mus eller finger) för att vrida runt åkaren,
// dra upp/ner för att se högre/lägre, och skrolla för att zooma.
{
  const cv = $('world'); let drag = null;
  cv.addEventListener('pointerdown', e => { if (!world.orbit) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; });
  cv.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id || !world.orbit) return;
    const o = world.orbit; o.a -= (e.clientX - drag.x) * 0.008; o.h = Math.min(2.4, Math.max(0.4, o.h + (e.clientY - drag.y) * 0.005));
    drag.x = e.clientX; drag.y = e.clientY;
  });
  const end = e => { if (drag && e.pointerId === drag.id) { drag = null; cv.style.cursor = world.orbit ? 'grab' : ''; } };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.addEventListener('wheel', e => { if (!world.orbit) return; e.preventDefault(); world.orbit.r = Math.min(6, Math.max(2.2, world.orbit.r * (e.deltaY > 0 ? 1.08 : 1 / 1.08))); }, { passive: false });
}
function orbitOn(o) { world.orbit = o; const cv = $('world'); cv.style.cursor = 'grab'; cv.style.touchAction = 'none'; }
function orbitOff() { world.orbit = null; world._cam = null; const cv = $('world'); cv.style.cursor = ''; cv.style.touchAction = ''; }
function openGarage() {
  gBike0 = BIKE.id; gCat = (Bikes.CATS.find(c => c[2].includes(BIKE.id)) || Bikes.CATS[0])[0];
  renderGarageView(); $('start').classList.add('hidden'); $('garageView').classList.remove('hidden');
  orbitOn({ a: 1.2, r: 3.6, h: 1.1 });
}
function closeGarage(keep) {
  if (!keep && BIKE.id !== gBike0) setBike(gBike0);
  orbitOff();
  $('garageView').classList.add('hidden'); $('start').classList.remove('hidden'); renderGarage();
  if (keep) toast(BIKE.icon + ' ' + BIKE.name + ' vald');
}
function renderGarageView() {
  const st = Bikes.stats(), admin = Prof.active().admin, pct = (v, m) => m ? Math.min(100, v / m * 100) : 100;
  $('gvTabs').innerHTML = Bikes.CATS.map(([id, n]) => `<button data-c="${id}" class="${id === gCat ? 'on' : ''}">${n}</button>`).join('');
  $('gvTabs').querySelectorAll('button').forEach(b => b.onclick = () => { gCat = b.dataset.c; renderGarageView(); const first = Bikes.CATS.find(c => c[0] === gCat)[2].find(id => bikeOK(id)); if (first && first !== BIKE.id) setBike(first); });
  const ids = Bikes.CATS.find(c => c[0] === gCat)[2];
  $('gvList').innerHTML = `<p class="st" style="margin:8px 0">Du har cyklat <b>${st.km.toFixed(0)} km</b>. Bästa snittfart på ett pass (minst 10 min): <b>${st.best.toFixed(1)} km/h</b>. Cykeln påverkar den virtuella farten, inte watten du trampar.</p>
   <div class="garage">${ids.map(id => Bikes.byId(id)).map(b => {
     const ok = bikeOK(b.id), cur = b.id === BIKE.id;
     const eff = Math.round((b.cda / 0.32 - 1) * 100), effTxt = eff ? `Luftmotstånd ${eff > 0 ? '+' : ''}${eff} %` : 'Standard';
     const req = ok ? '' : `<div class="req">🔒 ${b.km} km${b.spd ? ` och snitt ${b.spd} km/h` : ''}<div class="pbar"><i style="width:${Math.min(pct(st.km, b.km), b.spd ? pct(st.best, b.spd) : 100)}%"></i></div></div>`;
     return `<div class="bike${ok ? '' : ' locked'}${cur ? ' cur' : ''}" data-id="${b.id}"><div class="bi">${b.icon}</div><b>${b.name}</b><small>${b.era} · ${effTxt}${b.kg ? ` · ${b.kg > 0 ? '+' : ''}${b.kg} kg` : ''}</small><span>${b.desc}</span>${req}${cur ? '<em>✓ På scenen</em>' : ''}</div>`;
   }).join('')}</div>
   ${admin ? `<label style="font-size:13px;opacity:.75"><input type="checkbox" id="allBikes" ${S.allBikes ? 'checked' : ''}> Lås upp alla cyklar och kit (admin, för test)</label>` : ''}`;
  $('gvList').querySelectorAll('.bike').forEach(d => d.onclick = () => { if (!bikeOK(d.dataset.id)) return toast('🔒 Den cykeln är inte upplåst än'); setBike(d.dataset.id); renderGarageView(); });
  if ($('allBikes')) $('allBikes').onchange = e => { S.allBikes = e.target.checked; saveS(); if (!bikeOK(BIKE.id)) setBike('road'); renderGarageView(); };
}
$('gvDone').onclick = () => closeGarage(true);
$('gvCancel').onclick = () => closeGarage(false);

// ---------- topplistan på startsidan ----------
const escH = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function renderBoard() {
  const el = $('board'), l = LB.list(CK), me = Prof.active().id, km = (R.L / 1000).toFixed(1).replace('.', ',');
  if (!l.length) { el.innerHTML = `Inga varv på ${R.ROUTE.name} än. Kör ett helt varv (${km} km) med cykeln ansluten så hamnar du här. Nästa gång cyklar ditt bästa varv bredvid dig som en skugga.`; return; }
  const day = ts => new Date(ts).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' });
  el.innerHTML = `Bästa varvet på ${R.ROUTE.name} (${km} km) för alla profiler på den här enheten. De tre snabbaste och ditt eget bästa varv cyklar med som skuggor 👻.
   <table class="lb">${l.slice(0, 10).map((e, i) => `<tr class="${e.id === me ? 'me' : ''}"><td>${['🥇', '🥈', '🥉'][i] || i + 1}</td><td><b>${escH(e.who)}</b></td><td><b>${fmt(e.t)}</b></td><td>${String(e.kmh).replace('.', ',')} <small>km/h</small></td><td>${e.w} <small>W</small></td><td><small>${day(e.date)}</small></td></tr>`).join('')}</table>`;
}

// ---------- garderoben ----------
const PAL = [0x3ff2e0, 0x1fa2ff, 0x1546a8, 0x0d1b3d, 0x7b3fe4, 0xff4fd8, 0xd32f2f, 0xff7a1a, 0xffd600, 0x9be22d, 0x2e7d32, 0xf4f4f4, 0x8a8f99, 0x18191c];
const SKINS = [0xf6d3bd, 0xeec4a2, 0xe0ac84, 0xd9a27c, 0xc98d62, 0xa86e48, 0x7a4b30, 0x5a3826, 0x3e2619];
const HAIRS = [0xe6d19a, 0xd2b072, 0xb0542c, 0x4a3222, 0x2a1c14, 0x0f0c0b, 0xc2beb8, 0xeeeeee];
const DESIGNS = [['band', 'Smal rand'], ['chest', 'Bred bröstrand'], ['hoops', 'Ränder'], ['diagonal', 'Snett band'], ['zigzag', 'Sicksack'], ['lower', 'Tvåfärgad'], ['shoulders', 'Färgade axlar'], ['sides', 'Sidpaneler'], ['split', 'Delad'], ['stripe', 'Mittrand'], ['plain', 'Enfärgad']];
const LENSES = [0x3a3f9a, 0x2bd97c, 0xff6a3d, 0xff4fd8, 0xffd600, 0x1fa2ff, 0x18191c, 0x8a5a2a];
const KITS = [
  { id: 'norrsken', name: 'Norrsken', km: 0, k: { jersey: 0x3ff2e0, accent: 0xffffff, helmet: 0xffffff, shorts: 0x15171c, sock: 0xf2f2f2, shoe: 0xf4f4f4, glove: 0x1b1b1f, design: 'band' } },
  { id: 'pro', name: 'Norrsken Pro', km: 0, k: { jersey: 0xf2f4f6, accent: 0x3ff2e0, helmet: 0xf4f4f4, shorts: 0xf2f4f6, sock: 0xf4f4f4, shoe: 0xf4f4f4, glove: 0x18191c, design: 'sides', hem: true, lens: 0x2bd97c } },
  { id: 'neonretro', name: 'Neonretro', km: 0, k: { jersey: 0x7b3fe4, accent: 0xff4fd8, helmet: 0xff4fd8, shorts: 0x7b3fe4, sock: 0x3ff2e0, shoe: 0xff4fd8, glove: 0xff4fd8, design: 'zigzag', hem: true, lens: 0xff6a3d } },
  { id: 'klattraren', name: 'Klättraren', km: 0, k: { jersey: 0x1b2a4a, accent: 0xff6a3d, helmet: 0x1b2a4a, shorts: 0x1b2a4a, sock: 0x1b2a4a, shoe: 0x18191c, glove: 0x1b2a4a, design: 'diagonal', hem: true, lens: 0xff6a3d } },
  { id: 'okenkust', name: 'Ökenkust', km: 0, k: { jersey: 0xc0573e, accent: 0xd9c39a, helmet: 0xb8ad8a, shorts: 0x5a5c3a, sock: 0xc8b48a, shoe: 0x8a6a48, glove: 0x8a6a48, design: 'lower', hem: false, lens: 0x8a5a2a } },
  { id: 'lingon', name: 'Lingon', km: 0, k: { jersey: 0xc62828, accent: 0xffffff, helmet: 0xffffff, shorts: 0x15171c, sock: 0xffffff, shoe: 0xf4f4f4, glove: 0x1b1b1f, design: 'hoops' } },
  { id: 'polarnatt', name: 'Polarnatt', km: 0, k: { jersey: 0x0d1b3d, accent: 0x3ff2e0, helmet: 0x0d1b3d, shorts: 0x0d1b3d, sock: 0x0d1b3d, shoe: 0x18191c, glove: 0x0d1b3d, design: 'chest' } },
  { id: 'isbjorn', name: 'Isbjörn', km: 0, k: { jersey: 0xf4f4f4, accent: 0x1fa2ff, helmet: 0xf4f4f4, shorts: 0x15171c, sock: 0xf4f4f4, shoe: 0xf4f4f4, glove: 0x1fa2ff, design: 'sides' } },
  { id: 'midsommar', name: 'Midsommar', km: 50, k: { jersey: 0x1546a8, accent: 0xffd600, helmet: 0xffd600, shorts: 0x0d1b3d, sock: 0xffd600, shoe: 0xf4f4f4, glove: 0x1546a8, design: 'chest' } },
  { id: 'glod', name: 'Glöd', km: 100, k: { jersey: 0xff7a1a, accent: 0x18191c, helmet: 0x18191c, shorts: 0x18191c, sock: 0xff7a1a, shoe: 0x18191c, glove: 0x18191c, design: 'split' } },
  { id: 'neonnatt', name: 'Neonnatt', km: 200, k: { jersey: 0x18191c, accent: 0xff4fd8, helmet: 0xff4fd8, shorts: 0x18191c, sock: 0xff4fd8, shoe: 0x18191c, glove: 0xff4fd8, design: 'stripe' } },
  { id: 'aurora', name: 'Aurora', km: 400, k: { jersey: 0x2bd97c, accent: 0x7b3fe4, helmet: 0x7b3fe4, shorts: 0x0d1b3d, sock: 0x2bd97c, shoe: 0xf4f4f4, glove: 0x7b3fe4, design: 'shoulders' } },
  { id: 'guld', name: 'Guldkalaset', km: 750, k: { jersey: 0xd4a52a, accent: 0x18191c, helmet: 0xd4a52a, shorts: 0x18191c, sock: 0xd4a52a, shoe: 0x18191c, glove: 0x18191c, design: 'band' } },
];
const COLS = [['jersey', 'Tröja'], ['accent', 'Tröjans andra färg'], ['helmet', 'Hjälm'], ['shorts', 'Byxor'], ['sock', 'Strumpor'], ['shoe', 'Skor'], ['glove', 'Handskar']];
const hex6 = c => '#' + c.toString(16).padStart(6, '0');
const kitOK = k => k.km <= Bikes.stats().km || S.allBikes;
let wDraft = null;
function openWardrobe() {
  wDraft = kitOf(S.kit); renderWardrobe();
  $('start').classList.add('hidden'); $('wardrobe').classList.remove('hidden');
  orbitOn({ a: 0.6, r: 3.4, h: 1.25 });
}
function closeWardrobe(save) {
  if (save) { S.kit = wDraft; saveS(); toast('👕 Sparat i garderoben'); } else rebuildPlayer(S.kit);
  orbitOff(); wDraft = null;
  $('wardrobe').classList.add('hidden'); $('start').classList.remove('hidden');
}
let wTimer = 0;
function wSet(o) { Object.assign(wDraft, o); renderWardrobe(); clearTimeout(wTimer); wTimer = setTimeout(() => wDraft && rebuildPlayer(wDraft), 30); }
function renderWardrobe() {
  const k = wDraft, st = Bikes.stats();
  const same = (kk) => COLS.every(([f]) => kk.k[f] === k[f]) && kk.k.design === k.design && !!kk.k.hem === !!k.hem;
  $('wKits').innerHTML = KITS.map(kk => { const ok = kitOK(kk); return `<button class="kit${ok ? '' : ' locked'}${same(kk) ? ' on' : ''}" data-id="${kk.id}"><i style="background:linear-gradient(180deg,${hex6(kk.k.jersey)} 0 45%,${hex6(kk.k.accent)} 45% 62%,${hex6(kk.k.jersey)} 62% 80%,${hex6(kk.k.shorts)} 80%)"></i>${kk.name}${ok ? '' : `<small>🔒 ${kk.km} km</small>`}</button>`; }).join('');
  $('wKits').querySelectorAll('.kit').forEach(b => b.onclick = () => { const kk = KITS.find(x => x.id === b.dataset.id); if (!kitOK(kk)) return toast(`🔒 Låses upp när du cyklat ${kk.km} km (du har ${st.km.toFixed(0)} km)`); wSet({ hem: false, lens: KIT0.lens, ...kk.k }); });
  const chips = (id, list, field) => { $(id).innerHTML = list.map(([v, n]) => `<button data-v="${v}" class="${String(k[field]) === String(v) ? 'on' : ''}">${n}</button>`).join(''); $(id).querySelectorAll('button').forEach(b => b.onclick = () => { const v = b.dataset.v; wSet({ [field]: v === 'null' ? null : v === 'true' ? true : v === 'false' ? false : v }); }); };
  chips('wDesign', DESIGNS, 'design');
  $('wDesign').insertAdjacentHTML('beforeend', `<button id="wHem" class="${k.hem ? 'on' : ''}">${k.hem ? '✓' : '+'} Kant på byxorna</button>`); $('wHem').onclick = () => wSet({ hem: !k.hem });
  chips('wBody', [['false', 'Man'], ['true', 'Kvinna']], 'female');
  chips('wHairStyle', [['short', 'Kort hår'], ['curly', 'Lockigt'], ['slick', 'Bakåtkammat'], ['bun', 'Knut'], ['bald', 'Inget hår']], 'hairStyle');
  chips('wBeard', [['null', 'Inget skägg'], ['stubble', 'Skäggstubb'], ['mustache', 'Mustasch'], ['full', 'Helskägg']], 'beard');
  const sw = (field, label, pal) => `<h3>${label}</h3><div class="sw" data-f="${field}">${pal.map(c => `<button data-c="${c}" class="${k[field] === c ? 'on' : ''}" style="background:${hex6(c)}" title="${hex6(c)}"></button>`).join('')}<input type="color" value="${hex6(k[field])}" title="Egen färg"></div>`;
  $('wCols').innerHTML = COLS.map(([f, n]) => sw(f, n, PAL)).join('') + sw('lens', 'Solglasögon', LENSES);
  $('wLooks').innerHTML = sw('skin', 'Hudton', SKINS) + sw('hair', 'Hårfärg', HAIRS);
  for (const box of $('wardrobe').querySelectorAll('.sw')) {
    const f = box.dataset.f;
    box.querySelectorAll('button').forEach(b => b.onclick = () => wSet({ [f]: +b.dataset.c }));
    box.querySelector('input').onchange = e => wSet({ [f]: parseInt(e.target.value.slice(1), 16) });
  }
}
$('bWardrobe').onclick = openWardrobe;
$('wDone').onclick = () => closeWardrobe(true);
$('wCancel').onclick = () => closeWardrobe(false);

function renderWatch() {
  const el = $('watch');
  const st = !Strava.connected() ? '<p>Koppla Strava ovan först, så kan appen hämta passen automatiskt från Garmin och Apple Watch.</p>'
    : Strava.canRead() ? '<button class="pri" id="wStrava">⟳ Hämta pass från Strava</button>'
    : '<button class="pri" id="wReauth">Ge appen lov att läsa dina Strava-pass</button> <span>(en gång, Strava frågar om lov)</span>';
  el.innerHTML = `<p>Låt Garmin och Apple Watch synka till Strava, så hämtar appen dina löp-, sim- och cykelpass därifrån. De räknas in i kondition och trötthet nedan.</p>
   <div class="row">${st}<label class="filebtn"><input type="file" id="wFile" accept=".fit,.tcx,.gpx" multiple hidden><span>📂 Importera fil (.fit/.tcx/.gpx)</span></label></div>
   <p id="wRes"></p>`;
  if ($('wReauth')) $('wReauth').onclick = () => Strava.authorize();
  if ($('wStrava')) $('wStrava').onclick = importStrava;
  $('wFile').onchange = async e => {
    let n = 0, errs = [];
    for (const f of e.target.files) { try { n += Sync.mergeIntoHistory(await Sync.parseFile(f), S, 'fil'); } catch (er) { errs.push(errTxt(er)); } }
    renderList(); $('wRes').textContent = `${n} nya pass importerade.` + (errs.length ? ' Fel: ' + errs.join('; ') : '');
  };
}
async function importStrava() {
  const out = $('wRes'), btn = $('wStrava'); btn.disabled = true; btn.textContent = 'Hämtar …';
  try {
    const last = +(localStorage.getItem('nr_hist_sync') || 0), after = last ? last - 2 * 86400 : Math.floor(Date.now() / 1000) - 90 * 86400;
    const acts = await Strava.activities(after);
    const n = Sync.mergeIntoHistory(acts.map(Sync.fromStrava), S, 'strava');
    localStorage.setItem('nr_hist_sync', String(Math.floor(Date.now() / 1000)));
    renderList(); $('wRes').textContent = `Klart: ${n} nya pass av ${acts.length} från Strava.`;
  } catch (e) { out.textContent = 'Kunde inte hämta från Strava: ' + errTxt(e); btn.disabled = false; btn.textContent = '⟳ Hämta pass från Strava'; }
}
function renderForm() {
  const h = JSON.parse(localStorage.getItem('nr_hist') || '[]'), c = $('formc');
  const D = Math.min(2, devicePixelRatio || 1); c.width = c.clientWidth * D; c.height = c.clientHeight * D;
  const x = c.getContext('2d'), w = c.width, hh = c.height; x.clearRect(0, 0, w, hh);
  if (!h.length) { $('formtxt').textContent = 'Kurvan fylls på efter dina första åkturer.'; return; }
  const day = s => Math.floor(new Date(s + 'T12:00').getTime() / 864e5), today = day(new Date().toLocaleDateString('sv-SE'));
  const N = 90, tss = new Float32Array(N + 1); h.forEach(r => { const i = day(r.date) - (today - N); if (i >= 0 && i <= N) tss[i] += r.tss || 0; });
  let ctl = 0, atl = 0; const C = [], Aa = [], F = [];
  for (let i = 0; i <= N; i++) { F.push(ctl - atl); ctl += (tss[i] - ctl) / 42; atl += (tss[i] - atl) / 7; C.push(ctl); Aa.push(atl); }
  const mx = Math.max(20, ...C, ...Aa) * 1.15, Y = v => hh * 0.62 - v / mx * hh * 0.55, X = i => i / N * w;
  x.strokeStyle = 'rgba(255,255,255,.1)'; x.beginPath(); x.moveTo(0, Y(0)); x.lineTo(w, Y(0)); x.stroke();
  F.forEach((f, i) => { x.fillStyle = f >= 0 ? 'rgba(125,255,106,.45)' : 'rgba(255,138,138,.45)'; const y0 = hh * 0.82, sc = hh * 0.15 / Math.max(10, mx * 0.5); x.fillRect(X(i), y0, Math.max(1, w / N - 1), -f * sc); });
  const line = (arr, col) => { x.strokeStyle = col; x.lineWidth = 2 * D; x.beginPath(); arr.forEach((v, i) => i ? x.lineTo(X(i), Y(v)) : x.moveTo(X(i), Y(v))); x.stroke(); };
  line(C, '#4fa8ff'); line(Aa, '#ff4fd8');
  const ftps = h.filter(r => r.ftp); x.fillStyle = '#ffd84f'; x.font = `${11 * D}px system-ui`;
  let lastF = 0; ftps.forEach(r => { const i = day(r.date) - (today - N); if (i >= 0 && r.ftp !== lastF) { x.fillText(r.ftp + ' W', Math.min(w - 40 * D, X(i)), 12 * D); lastF = r.ftp; } });
  const tsb = F[N];
  $('formtxt').innerHTML = `<span style="color:#4fa8ff">■ Kondition (CTL) ${C[N].toFixed(0)}</span> · <span style="color:#ff4fd8">■ Trötthet (ATL) ${Aa[N].toFixed(0)}</span> · <span style="color:${tsb >= 0 ? '#7dff6a' : '#ff8a8a'}">■ Form (TSB) ${tsb.toFixed(0)}</span> · <span style="color:#ffd84f">FTP ${S.ftp} W</span><br>Senaste 90 dagarna, cykelpass i appen plus pass du hämtat från klockan. Form över 0 = utvilad, under −20 = tungt belastad.`;
}
function renderList() {
  renderResume(); renderToday(); renderStrava(); renderWatch(); renderGarage(); renderBoard(); setTimeout(renderForm, 50);
  const g = $('wklist'); g.innerHTML = '';
  allWorkouts().forEach(w => {
    const d = document.createElement('div'); d.className = 'wk';
    const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    d.innerHTML = `${w.custom ? '<button class="edit">✏️ Ändra</button>' : ''}<b>${esc(w.name)}</b><small>${w.desc}</small><canvas></canvas>`; d.onclick = () => startRide(w); g.appendChild(d);
    if (w.custom) d.querySelector('.edit').onclick = e => { e.stopPropagation(); openEditor(loadCustom().find(x => x.id === w.id)); };
    const c = d.querySelector('canvas'); requestAnimationFrame(() => { c.width = c.clientWidth * 2; c.height = c.clientHeight * 2; if (w.free) drawProfile(c); else drawSegs(c, w.segs(), -1); });
  });
  const h = JSON.parse(localStorage.getItem('nr_hist') || '[]');
  if (h.length) $('hist').innerHTML = '<table><tr><th>Datum</th><th>Åktur</th><th>Tid</th><th>km</th><th>Snitt W</th><th>NP</th><th>TSS</th></tr>' + h.slice(-12).reverse().map(r => `<tr><td>${r.date}</td><td>${Sync.SPORT_ICON[r.sport || 'ride'] || ''} ${String(r.name).replace(/[<>&]/g, '')}${r.src ? ' <small style="opacity:.6">' + r.src + '</small>' : ''}</td><td>${fmt(r.sec)}</td><td>${r.km}</td><td>${r.avg}</td><td>${r.np}</td><td>${r.tss}</td></tr>`).join('') + '</table>';
  const pbs = R.SEGMENTS.filter(s => PB[pbKey(s)]).map(s => `${s.icon} ${s.name} ${fmt(PB[pbKey(s)])}`).join(' · ');
  if (pbs) $('hist').insertAdjacentHTML('beforeend', `<p>Personbästa: ${pbs}</p>`);
}

// ---------- storlek och loop ----------
function resize() {
  const w = innerWidth, h = innerHeight; world.resize(w, h);
  const D = Math.min(2, devicePixelRatio || 1);
  ['wkbar', 'profile', 'map'].forEach(id => { const c = $(id), cw = Math.round(c.clientWidth * D), ch = Math.round(c.clientHeight * D); if (c.width !== cw) c.width = cw; if (c.height !== ch) c.height = ch; });
  const dh = $('dash').offsetHeight; if (dh) document.documentElement.style.setProperty('--dashH', dh + 'px');
  if (ride.on) hud(); // rita om direkt så att kartan och profilen inte blinkar till tomma
}
addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 300));

let last = now(), acc = 0, hudAcc = 0, T = 0, fpsN = 0, fpsT = 0;
let fpsNew = 0;
function loop() {
  if (fpsNew) { const f = fpsNew; fpsNew = 0; gfxAdapt(f); } // före ritningen: att byta upplösning tömmer bilden, och efteråt blev det en svart ruta
  const t = now(), dt = Math.min(0.1, (t - last) / 1000); last = t; T += dt;
  if (ride.on) {
    if (ride.autoPaused && ride.paused && bikeFresh() && (live.cad > 10 || live.p > 15)) autoResume();
    const run = !ride.paused && !ride.waiting;
    if (ride.cd > 0) { countdown(dt); }
    else {
    // Kommer det ingen data från cykeln står allt still (efter 2 s), i stället för att du och de andra rullar vidare.
    const dataOk = sim.on || bikeFresh(); ride.waitT = dataOk ? 0 : (ride.waitT || 0) + dt;
    if (!ride.paused && ride.waitT < 2) step(dt); else if (!dataOk) ride.waiting = true;
    if (run) { ride.t += dt; acc += dt; if (acc >= 1) { acc -= 1; sample(); } }
    }
  } else { // förhandsvisning på startsidan
    live.p = 0; if (!world.orbit) { player.d += 9 * dt; player.s = player.d % R.L; player.v = 9; } // står still i garderoben
    for (const b of BOTS) { if (b.vBase) { b.v = b.vBase / 3.6; b.d += b.v * dt; b.s = ((b.d % R.L) + R.L) % R.L; } else stepRider(b, b.wkg * b.mass, dt, b.cda || 0.33); }
    stepRider(ghost, S.ftp * S.impct / 100, dt, 0.32);
  }
  placeObj(player, dt, ride.on ? live.cad : 80); if (world.orbit) player.obj.position.y += 0.34; // upp på scenen
  for (const b of BOTS) { b.obj.visible = !world.orbit; placeObj(b, dt, b.v > 0.5 ? 85 : 0); } // garderoben: bara du på scenen
  ghost.obj.visible = !world.orbit; placeObj(ghost, dt, 88);
  stepShadows(dt);
  // spökåkare från ditt PB på aktivt segment
  const actSeg = ride.on && R.SEGMENTS.find(sg => ride.segActive[sg.id] && PBT[pbKey(sg)]);
  if (actSeg) {
    const tr = PBT[pbKey(actSeg)], el = ride.t - ride.segActive[actSeg.id].t0;
    let i = 0; while (i < tr.length - 1 && tr[i + 1] <= el) i++;
    const f = i < tr.length - 1 ? (el - tr[i]) / Math.max(0.1, tr[i + 1] - tr[i]) : 0;
    pbGhost.s = ((actSeg.a + Math.min(actSeg.b - actSeg.a, (i + Math.min(1, f)) * 10)) % R.L + R.L) % R.L;
    pbGhost.obj.visible = true; placeObj(pbGhost, dt, 90);
  } else pbGhost.obj.visible = false;
  if (ride.on) { A.wind(ride.paused || ride.waiting ? 0 : player.v); if (!ride.paused && player.v > 3 && Math.random() < 0.0012) A.bird(); }
  const phase = R.ROUTE.night ? 1 : ride.on ? R.smooth(25 * 60, 35 * 60, ride.t) : 0;
  world.setPhase(phase);
  world.update(T, dt, player, R.elev(player.s) > 165 ? 1 : 0);
  hudAcc += dt; if (ride.on && hudAcc > 0.15) { hudAcc = 0; hud(); }
  // anpassa grafiken efter datorn
  fpsN++; fpsT += dt;
  if (fpsT > 2) { const fps = fpsN / fpsT; fpsN = 0; fpsT = 0; fpsNew = fps; }
  requestAnimationFrame(loop);
}

// Sänk kvaliteten direkt när det hackar, och prova försiktigt att höja igen när det flyter.
// Ett steg som fick det att hacka provas inte igen under samma körning.
const GFX = { low: 0, up: 0, lastUp: -1e9, max: 3 };
function setTier(t, fps) {
  if (!world.setTier(t)) return;
  document.body.classList.toggle('lite', world.tier <= 1); resize();
  log('Grafiksteg ' + world.tier + ' (' + Math.round(fps) + ' bilder/s)');
  localStorage.setItem('nrgfx', JSON.stringify({ g: world.gpu, t: world.tier }));
}
function gfxAdapt(fps) {
  if (document.hidden || !$('loader').classList.contains('hidden')) return;
  if (world.tier == null) { // läget Snabb: bara upplösningen
    const pr = world.renderer.getPixelRatio(); if (fps < 28 && pr > 1) { world.renderer.setPixelRatio(Math.max(1, pr - 0.25)); resize(); log('Sänkte upplösningen (' + Math.round(fps) + ' bilder/s)'); }
    return;
  }
  if (fps < 45) {
    GFX.up = 0;
    if (++GFX.low >= 2 || fps < 25) { GFX.low = 0; if (world.tier > 0) { if (T - GFX.lastUp < 40) GFX.max = world.tier - 1; setTier(world.tier - 1, fps); } }
  } else {
    GFX.low = 0;
    if (fps > 56 && world.tier < GFX.max) { GFX.up += 2; if (GFX.up >= 20) { GFX.up = 0; GFX.lastUp = T; setTier(world.tier + 1, fps); } }
    else GFX.up = 0;
  }
}

// ---------- start ----------
(async () => {
  resize();
  $('ltxt').textContent = 'Välj användare …';
  await Prof.ready;
  await world.build((name, f) => { $('ltxt').textContent = 'Bygger världen: ' + name + ' …'; $('lbar').style.width = Math.round(f * 100) + '%'; });
  $('loader').classList.add('hidden'); $('start').classList.remove('hidden');
  placeBots(true); renderList();
  const sr = await Strava.handleRedirect();
  if (sr) { if (sr.ok) { toast('✓ Strava kopplat' + (sr.name ? ' – hej ' + sr.name + '!' : '')); log('Strava kopplat'); } else { toast('Strava: ' + sr.error); log('Strava: ' + sr.error); } renderStrava(); }
  if (IOS && !navigator.bluetooth) setConn('På iPhone: öppna sidan i appen <a href="https://apps.apple.com/app/id1492822055">Bluefy</a> för att kunna ansluta cykeln. Simulatorn fungerar här.', false);
  else if (!navigator.bluetooth) setConn('Den här webbläsaren saknar Bluetooth. Använd Chrome/Edge på datorn eller Bluefy på iPhone.', false);
  requestAnimationFrame(loop);
  window.__nr = { live, L: R.L, pos: R.pos, THREE, ride, player, startRide, WORKOUTS, sim, step, sample, hud, world, BOTS, B, R, live }; // för test
})();
