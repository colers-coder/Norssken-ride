// Ljud med Web Audio: vind efter fart, publik, pip och fanfar. Inga ljudfiler behövs.
let ctx = null, master = null, windG = null, windF = null;
let on = JSON.parse(localStorage.getItem('nr_sound') ?? 'true');
export const sound = { get on() { return on; }, toggle() { on = !on; localStorage.setItem('nr_sound', JSON.stringify(on)); if (master) master.gain.value = on ? 1.4 : 0; return on; } };
function noise(seconds, brown) {
  const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate), d = b.getChannelData(0); let last = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
  let mx = 0; for (let i = 0; i < d.length; i++) mx = Math.max(mx, Math.abs(d[i])); if (mx > 0) for (let i = 0; i < d.length; i++) d[i] *= 0.9 / mx; // normalisera så att det hörs
  return b;
}
let white = null, roadG = null, roadF = null, unlockEl = null;
// Tyst WAV som spelas i en <audio>-tagg: får iPhone att räkna ljudet som media (spelas även med ljudlös-knappen på).
function silentWav() {
  const n = 8000, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, s) => [...s].forEach((c, i) => b[o + i] = c.charCodeAt(0));
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44);
  let bin = ''; b.forEach(x => bin += String.fromCharCode(x)); return 'data:audio/wav;base64,' + btoa(bin);
}
function unlock() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { }
  if (!unlockEl) { unlockEl = new Audio(silentWav()); unlockEl.loop = true; unlockEl.setAttribute('playsinline', ''); }
  unlockEl.play().catch(() => { });
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => { });
}
// Webbläsare pausar ljudet tills man trycker: väck det vid varje tryck.
['pointerdown', 'touchend', 'keydown'].forEach(ev => document.addEventListener(ev, () => { if (ctx) unlock(); }, { passive: true }));
// Röst via webbläsarens talsyntes (engelska, djup och hård)
let voice = null;
function pickVoice() { const vs = speechSynthesis.getVoices(); voice = vs.find(v => /^en-US/.test(v.lang) && /male|daniel|fred|alex|aaron|guy/i.test(v.name)) || vs.find(v => /^en/.test(v.lang)) || null; }
if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
const langVoice = l => { const vs = speechSynthesis.getVoices(), p = l.slice(0, 2); return vs.find(v => v.lang.replace('_', '-').startsWith(l)) || vs.find(v => v.lang.startsWith(p)) || (p === 'nb' || p === 'no' ? vs.find(v => /^(nb|no|nn)/.test(v.lang)) || vs.find(v => v.lang.startsWith('sv')) : null); };
// opt: lang ('en' standard, 'sv-SE', 'nb-NO'), pitch, rate, queue (vänta på föregående i stället för att avbryta)
export function say(text, opt = {}) {
  if (!on || !window.speechSynthesis) return;
  const u = new SpeechSynthesisUtterance(text);
  const v = opt.lang ? langVoice(opt.lang) : voice; if (v) u.voice = v; u.lang = v ? v.lang : (opt.lang || 'en-US');
  u.pitch = opt.pitch ?? 0.45; u.rate = opt.rate ?? 0.85; u.volume = 1;
  if (!opt.queue) speechSynthesis.cancel(); speechSynthesis.speak(u);
}
let an = null;
export function level() { if (!ctx) return 0; if (!an) { an = ctx.createAnalyser(); an.fftSize = 2048; master.connect(an); } const d = new Float32Array(an.fftSize); an.getFloatTimeDomainData(d); let q = 0; for (const x of d) q += x * x; return Math.sqrt(q / d.length); }
export const state = () => ctx ? ctx.state : 'inte startat';
export function initAudio() {
  unlock();
  try { if (window.speechSynthesis && !ctx) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } } catch (e) { } // låser upp talet på iPhone
  if (ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC(); master = ctx.createGain(); master.gain.value = on ? 1.4 : 0;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6; master.connect(comp).connect(ctx.destination);
  white = noise(3, false);
  const src = ctx.createBufferSource(); src.buffer = noise(4, true); src.loop = true;
  windF = ctx.createBiquadFilter(); windF.type = 'lowpass'; windF.frequency.value = 400;
  windG = ctx.createGain(); windG.gain.value = 0;
  src.connect(windF).connect(windG).connect(master); src.start();
  // däckens rullande brus mot vägen
  const rs = ctx.createBufferSource(); rs.buffer = noise(3, true); rs.loop = true;
  roadF = ctx.createBiquadFilter(); roadF.type = 'bandpass'; roadF.frequency.value = 180; roadF.Q.value = 0.9;
  roadG = ctx.createGain(); roadG.gain.value = 0;
  rs.connect(roadF).connect(roadG).connect(master); rs.start();
  ctx.resume().catch(() => { });
}
// fåglar i skogen då och då
export function bird() {
  if (!ctx || !on) return; const t = ctx.currentTime, base = 2600 + Math.random() * 1800, n = 2 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    const o = ctx.createOscillator(), g = ctx.createGain(), s = t + i * (0.12 + Math.random() * 0.08);
    o.type = 'sine'; o.frequency.setValueAtTime(base, s); o.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.5), s + 0.07);
    g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.05, s + 0.01); g.gain.exponentialRampToValueAtTime(0.001, s + 0.1);
    o.connect(g).connect(master); o.start(s); o.stop(s + 0.12);
  }
}
export function wind(v) { if (!ctx) return; const k = Math.min(1, v / 14), t = ctx.currentTime; windG.gain.setTargetAtTime(0.05 + 0.3 * k * k, t, 0.4); windF.frequency.setTargetAtTime(300 + k * 1300, t, 0.4); roadG.gain.setTargetAtTime(0.18 * Math.min(1, v / 8), t, 0.3); roadF.frequency.setTargetAtTime(120 + v * 12, t, 0.3); }
export function beep(f = 880, d = 0.12, vol = 0.45, when = 0) {
  if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + when;
  o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + d);
  o.connect(g).connect(master); o.start(t); o.stop(t + d + 0.05);
}
export function chime() { [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.4, 0.4, i * 0.11)); }
export function cheer(sec = 5) {
  if (!ctx) return; const t = ctx.currentTime;
  const src = ctx.createBufferSource(); src.buffer = white; src.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 0.6;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.8); g.gain.setValueAtTime(0.16, t + sec - 1.2); g.gain.linearRampToValueAtTime(0, t + sec);
  const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 3.3; lg.gain.value = 0.05; lfo.connect(lg).connect(g.gain); lfo.start(t); lfo.stop(t + sec);
  src.connect(bp).connect(g).connect(master); src.start(t); src.stop(t + sec);
  for (let i = 0; i < 7; i++) { // "hejja!"-rop
    const o = ctx.createOscillator(), og = ctx.createGain(), s = t + 0.4 + Math.random() * (sec - 1.5), f = 420 + Math.random() * 380;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f, s); o.frequency.linearRampToValueAtTime(f * 1.5, s + 0.35);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1600;
    og.gain.setValueAtTime(0, s); og.gain.linearRampToValueAtTime(0.035, s + 0.05); og.gain.exponentialRampToValueAtTime(0.001, s + 0.45);
    o.connect(lp).connect(og).connect(master); o.start(s); o.stop(s + 0.5);
  }
}
export function whoosh() {
  if (!ctx) return; const t = ctx.currentTime, src = ctx.createBufferSource(); src.buffer = white;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(2500, t + 0.5);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.15); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
  src.connect(f).connect(g).connect(master); src.start(t); src.stop(t + 0.8);
}
