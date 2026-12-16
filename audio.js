// Ljud med Web Audio: vind efter fart, publik, pip och fanfar. Inga ljudfiler behövs.
let ctx = null, master = null, windG = null, windF = null;
let on = JSON.parse(localStorage.getItem('nr_sound') ?? 'true');
export const sound = { get on() { return on; }, toggle() { on = !on; localStorage.setItem('nr_sound', JSON.stringify(on)); if (master) master.gain.value = on ? 0.9 : 0; return on; } };
function noise(seconds, brown) {
  const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate), d = b.getChannelData(0); let last = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
  return b;
}
let white = null;
export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC(); master = ctx.createGain(); master.gain.value = on ? 0.9 : 0; master.connect(ctx.destination);
  white = noise(3, false);
  const src = ctx.createBufferSource(); src.buffer = noise(4, true); src.loop = true;
  windF = ctx.createBiquadFilter(); windF.type = 'lowpass'; windF.frequency.value = 400;
  windG = ctx.createGain(); windG.gain.value = 0;
  src.connect(windF).connect(windG).connect(master); src.start();
}
export function wind(v) { if (!ctx) return; const k = Math.min(1, v / 16); windG.gain.setTargetAtTime(0.22 * k * k, ctx.currentTime, 0.4); windF.frequency.setTargetAtTime(250 + k * 1100, ctx.currentTime, 0.4); }
export function beep(f = 880, d = 0.12, vol = 0.22, when = 0) {
  if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + when;
  o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + d);
  o.connect(g).connect(master); o.start(t); o.stop(t + d + 0.05);
}
export function chime() { [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.4, 0.18, i * 0.11)); }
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
