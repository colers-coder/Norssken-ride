// Klockkoppling: skriv FIT-filer (för Garmin Connect) och läs pass från klockan (FIT, TCX, GPX, Strava).
// Importerade pass hamnar i historiken så att kondition/trötthet räknar med löpning och simning också.

// ---------- FIT: gemensamt ----------
const CRC_T = [0x0000, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401, 0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400];
function crc16(bytes, crc = 0) {
  for (const b of bytes) {
    let t = CRC_T[crc & 0xF]; crc = (crc >> 4) & 0x0FFF; crc = crc ^ t ^ CRC_T[b & 0xF];
    t = CRC_T[crc & 0xF]; crc = (crc >> 4) & 0x0FFF; crc = crc ^ t ^ CRC_T[(b >> 4) & 0xF];
  }
  return crc;
}
const FIT_EPOCH = 631065600; // 1989-12-31 i unix-sekunder
const fitTime = ms => Math.round(ms / 1000) - FIT_EPOCH;

// ---------- FIT: skriv ----------
// Bastyper: [kod, storlek, ogiltigt värde]
const T = { enum: [0x00, 1, 0xFF], u8: [0x02, 1, 0xFF], u16: [0x84, 2, 0xFFFF], u32: [0x86, 4, 0xFFFFFFFF], u32z: [0x8C, 4, 0] };
class FitWriter {
  constructor() { this.buf = []; this.defs = {}; }
  u8(v) { this.buf.push(v & 0xFF); }
  put(v, size) { for (let i = 0; i < size; i++) this.buf.push((v / 2 ** (8 * i)) & 0xFF); }
  // fields: [[fältnummer, typ, värde], ...]  (värde null = ogiltigt)
  msg(local, global, fields) {
    const sig = global + ':' + fields.map(f => f[0] + f[1]).join(',');
    if (this.defs[local] !== sig) {
      this.u8(0x40 | local); this.u8(0); this.u8(0); this.put(global, 2); this.u8(fields.length);
      for (const [n, t] of fields) { this.u8(n); this.u8(T[t][1]); this.u8(T[t][0]); }
      this.defs[local] = sig;
    }
    this.u8(local);
    for (const [, t, v] of fields) {
      const [, size, inv] = T[t];
      let x = v == null || !isFinite(v) ? inv : Math.round(v);
      if (x !== inv) x = Math.max(0, Math.min(x, inv - 1));
      this.put(x, size);
    }
  }
  bytes() {
    const data = new Uint8Array(this.buf), h = new Uint8Array(14);
    h[0] = 14; h[1] = 0x10; h[2] = 2132 & 0xFF; h[3] = 2132 >> 8;
    h[4] = data.length & 0xFF; h[5] = (data.length >> 8) & 0xFF; h[6] = (data.length >> 16) & 0xFF; h[7] = (data.length >>> 24) & 0xFF;
    h[8] = 46; h[9] = 70; h[10] = 73; h[11] = 84; // ".FIT"
    const hc = crc16(h.subarray(0, 12)); h[12] = hc & 0xFF; h[13] = hc >> 8;
    const out = new Uint8Array(14 + data.length + 2); out.set(h); out.set(data, 14);
    const c = crc16(out.subarray(0, 14 + data.length)); out[out.length - 2] = c & 0xFF; out[out.length - 1] = c >> 8;
    return out;
  }
}

// rec: [{ts, p, c, hr, d, alt}] en per sekund. s: {np, tss, ifac, ftp, kj}
export function buildFIT(rec, s) {
  if (!rec.length) return null;
  const w = new FitWriter(), t0 = fitTime(rec[0].ts), tEnd = fitTime(rec[rec.length - 1].ts), dur = rec.length;
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const hrs = rec.map(r => r.hr).filter(h => h > 0), ps = rec.map(r => r.p), cs = rec.map(r => r.c).filter(c => c > 0);
  const dist = rec[rec.length - 1].d;
  w.msg(0, 0, [[0, 'enum', 4], [1, 'u16', 255], [2, 'u16', 1], [3, 'u32z', 20261216], [4, 'u32', t0]]); // file_id
  w.msg(1, 21, [[253, 'u32', t0], [0, 'enum', 0], [1, 'enum', 0]]); // event: timer start
  let prevD = rec[0].d;
  rec.forEach(r => {
    const spd = Math.max(0, r.d - prevD); prevD = r.d;
    w.msg(2, 20, [[253, 'u32', fitTime(r.ts)], [5, 'u32', r.d * 100], [2, 'u16', (r.alt + 500) * 5], [6, 'u16', spd * 1000], [3, 'u8', r.hr || null], [4, 'u8', r.c], [7, 'u16', r.p]]);
  });
  w.msg(1, 21, [[253, 'u32', tEnd], [0, 'enum', 0], [1, 'enum', 4]]); // event: timer stop_all
  const common = [[2, 'u32', t0], [7, 'u32', dur * 1000], [8, 'u32', dur * 1000], [9, 'u32', dist * 100]];
  w.msg(3, 19, [[253, 'u32', tEnd], ...common, [0, 'enum', 9], [1, 'enum', 1], [15, 'u8', avg(hrs)], [16, 'u8', hrs.length ? Math.max(...hrs) : null], [17, 'u8', avg(cs)], [19, 'u16', avg(ps)], [20, 'u16', Math.max(...ps)], [25, 'enum', 2], [39, 'enum', 6]]); // lap
  w.msg(4, 18, [[253, 'u32', tEnd], ...common, [0, 'enum', 8], [1, 'enum', 1], [5, 'enum', 2], [6, 'enum', 6], [11, 'u16', s.kj], [16, 'u8', avg(hrs)], [17, 'u8', hrs.length ? Math.max(...hrs) : null], [18, 'u8', avg(cs)], [20, 'u16', avg(ps)], [21, 'u16', Math.max(...ps)], [25, 'u16', 0], [26, 'u16', 1], [34, 'u16', s.np], [35, 'u16', s.tss * 10], [36, 'u16', s.ifac * 1000], [45, 'u16', s.ftp]]); // session
  const tzOff = -new Date(rec[0].ts).getTimezoneOffset() * 60;
  w.msg(5, 34, [[253, 'u32', tEnd], [0, 'u32', dur * 1000], [1, 'u16', 1], [2, 'enum', 0], [3, 'enum', 26], [4, 'enum', 1], [5, 'u32', tEnd + tzOff]]); // activity
  return w.bytes();
}

// ---------- FIT: läs (bara sessionssammanfattningar) ----------
const SPORT = { 0: 'other', 1: 'run', 2: 'ride', 5: 'swim', 11: 'walk', 17: 'hike' };
export function parseFIT(buf) {
  const d = new DataView(buf), hs = d.getUint8(0), size = d.getUint32(4, true);
  if (String.fromCharCode(d.getUint8(8), d.getUint8(9), d.getUint8(10), d.getUint8(11)) !== '.FIT') throw new Error('Inte en FIT-fil');
  let p = hs; const end = Math.min(hs + size, buf.byteLength - 2), defs = {}, out = [];
  while (p < end) {
    const h = d.getUint8(p++);
    if (h & 0x80) { // komprimerad tidsstämpel: datameddelande
      const def = defs[(h >> 5) & 3]; if (!def) throw new Error('Trasig FIT-fil'); p = readMsg(def, p); continue;
    }
    const local = h & 0x0F;
    if (h & 0x40) {
      p++; const le = d.getUint8(p++) === 0, glob = d.getUint16(p, le); p += 2; const n = d.getUint8(p++), fields = [];
      for (let i = 0; i < n; i++) { fields.push([d.getUint8(p), d.getUint8(p + 1), d.getUint8(p + 2)]); p += 3; }
      let dev = 0; if (h & 0x20) { const nd = d.getUint8(p++); for (let i = 0; i < nd; i++) { dev += d.getUint8(p + 1); p += 3; } }
      defs[local] = { le, glob, fields, dev };
    } else { const def = defs[local]; if (!def) throw new Error('Trasig FIT-fil'); p = readMsg(def, p); }
  }
  function readMsg(def, p) {
    const v = {};
    for (const [num, sz, bt] of def.fields) {
      const base = bt & 0x1F;
      if (sz === 1) v[num] = d.getUint8(p); else if (sz === 2 && (base === 4 || base === 3 || base === 11)) v[num] = d.getUint16(p, def.le); else if (sz === 4 && (base === 6 || base === 5 || base === 12)) v[num] = d.getUint32(p, def.le);
      p += sz;
    }
    p += def.dev;
    if (def.glob === 18) out.push(v);
    return p;
  }
  const ok = (x, inv) => x != null && x !== inv ? x : null;
  return out.map(v => ({
    start: (v[2] + FIT_EPOCH) * 1000, sport: SPORT[v[5]] || 'other', sec: Math.round((ok(v[8], 0xFFFFFFFF) ?? ok(v[7], 0xFFFFFFFF) ?? 0) / 1000),
    km: (ok(v[9], 0xFFFFFFFF) || 0) / 100000, hr: ok(v[16], 0xFF), avg: ok(v[20], 0xFFFF), np: ok(v[34], 0xFFFF), tss: ok(v[35], 0xFFFF) != null ? v[35] / 10 : null,
  })).filter(s => s.sec > 0);
}

// ---------- TCX / GPX ----------
const hav = (a, b) => { const R = 6371000, r = Math.PI / 180, dl = (b[0] - a[0]) * r, dn = (b[1] - a[1]) * r; const x = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
const byTag = (el, name) => [...el.getElementsByTagName('*')].filter(e => e.localName === name);
const num = (el, name) => { const e = byTag(el, name)[0]; return e ? parseFloat(e.textContent) : null; };
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const sportOf = s => { s = (s || '').toLowerCase(); return /run|löp/.test(s) ? 'run' : /swim|sim/.test(s) ? 'swim' : /bik|cycl|ride/.test(s) ? 'ride' : /walk|hik/.test(s) ? 'walk' : 'other'; };
export function parseTCX(txt) {
  const doc = new DOMParser().parseFromString(txt, 'application/xml');
  return byTag(doc, 'Activity').map(a => {
    const laps = byTag(a, 'Lap'), sec = laps.reduce((s, l) => s + (num(l, 'TotalTimeSeconds') || 0), 0), m = laps.reduce((s, l) => s + (num(l, 'DistanceMeters') || 0), 0);
    const hr = byTag(a, 'HeartRateBpm').map(e => num(e, 'Value')).filter(x => x > 0), w = byTag(a, 'Watts').map(e => parseFloat(e.textContent)).filter(x => x >= 0);
    const id = byTag(a, 'Id')[0]?.textContent || laps[0]?.getAttribute('StartTime');
    return { start: Date.parse(id), sport: sportOf(a.getAttribute('Sport')), sec: Math.round(sec), km: m / 1000, hr: mean(hr), avg: mean(w), np: null, tss: null, name: byTag(a, 'Notes')[0]?.textContent };
  }).filter(s => s.sec > 0 && isFinite(s.start));
}
export function parseGPX(txt) {
  const doc = new DOMParser().parseFromString(txt, 'application/xml');
  return byTag(doc, 'trk').map(trk => {
    const pts = byTag(trk, 'trkpt'), ts = pts.map(p => Date.parse(byTag(p, 'time')[0]?.textContent)).filter(isFinite);
    let m = 0; for (let i = 1; i < pts.length; i++) m += hav([+pts[i - 1].getAttribute('lat'), +pts[i - 1].getAttribute('lon')], [+pts[i].getAttribute('lat'), +pts[i].getAttribute('lon')]);
    const hr = byTag(trk, 'hr').map(e => parseFloat(e.textContent)).filter(x => x > 0), w = byTag(trk, 'power').map(e => parseFloat(e.textContent)).filter(x => x >= 0);
    const type = byTag(trk, 'type')[0]?.textContent || byTag(trk, 'name')[0]?.textContent;
    return { start: ts[0], sport: sportOf(type), sec: ts.length > 1 ? Math.round((ts[ts.length - 1] - ts[0]) / 1000) : 0, km: m / 1000, hr: mean(hr), avg: mean(w), np: null, tss: null, name: byTag(trk, 'name')[0]?.textContent };
  }).filter(s => s.sec > 0 && isFinite(s.start));
}
export async function parseFile(file) {
  const n = file.name.toLowerCase();
  if (n.endsWith('.fit')) return parseFIT(await file.arrayBuffer());
  if (n.endsWith('.tcx')) return parseTCX(await file.text());
  if (n.endsWith('.gpx')) return parseGPX(await file.text());
  throw new Error('Okänt filformat: ' + file.name + ' (använd .fit, .tcx eller .gpx)');
}

// ---------- Strava-aktivitet → samma form ----------
export function fromStrava(a) {
  return { start: Date.parse(a.start_date), sport: sportOf(a.sport_type || a.type), sec: a.moving_time, km: (a.distance || 0) / 1000, hr: a.average_heartrate || null, avg: a.average_watts || null, np: a.weighted_average_watts || null, tss: null, name: a.name, sid: a.id, trainer: !!a.trainer };
}

// ---------- Belastning (TSS) ----------
// Med watt: vanlig TSS. Annars pulsbaserad uppskattning. Annars schablon per sport.
export function estimateTSS(s, S) {
  if (s.tss) return Math.round(s.tss);
  const h = s.sec / 3600;
  if (s.sport === 'ride' && (s.np || s.avg) && S.ftp) { const np = s.np || s.avg * 1.05, f = np / S.ftp; return Math.round(h * f * f * 100); }
  if (s.hr && S.maxhr) { const f = Math.min(1.15, s.hr / (0.9 * S.maxhr)); return Math.round(h * f * f * 100); }
  return Math.round(h * ({ run: 60, swim: 50, ride: 50, walk: 25 }[s.sport] ?? 40));
}
export const SPORT_ICON = { ride: '🚴', run: '🏃', swim: '🏊', walk: '🚶', other: '💪' };
const SPORT_NAME = { ride: 'Cykel', run: 'Löpning', swim: 'Simning', walk: 'Promenad', other: 'Träning' };

// Lägg till importerade pass i historiken utan dubbletter. Returnerar antal nya.
export function mergeIntoHistory(list, S, src) {
  const h = JSON.parse(localStorage.getItem('nr_hist') || '[]');
  let added = 0;
  for (const s of list) {
    if (s.sid && h.some(r => r.sid === s.sid)) continue;
    const date = new Date(s.start).toLocaleDateString('sv-SE');
    const key = Math.round(s.start / 60000);
    if (h.some(r => r.key && Math.abs(r.key - key) <= 2)) continue;
    // Hoppa över appens egna pass som kommit tillbaka via Strava/Garmin
    if (s.sport === 'ride' && h.some(r => !r.src && r.date === date && Math.abs(r.sec - s.sec) < 180)) continue;
    h.push({ date, key, name: s.name || SPORT_NAME[s.sport], sport: s.sport, src, sid: s.sid, sec: s.sec, km: s.km.toFixed(1), avg: s.avg ? Math.round(s.avg) : '–', np: s.np ? Math.round(s.np) : '–', hr: s.hr ? Math.round(s.hr) : null, tss: estimateTSS(s, S) });
    added++;
  }
  h.sort((a, b) => (a.key || Date.parse(a.date + 'T12:00') / 60000) - (b.key || Date.parse(b.date + 'T12:00') / 60000));
  localStorage.setItem('nr_hist', JSON.stringify(h));
  return added;
}
