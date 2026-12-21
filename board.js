// Topplista per bana: bästa varvet för varje profil på den här enheten.
// Sparas gemensamt för alla profiler (inte per profil), så att alla som cyklar hemma tävlar mot varandra.
// Varje rad har ett spår (tid var 25:e meter) så att varvet kan köras igen som en skuggåkare.
const KEY = 'nrlb';
export const STEP = 25; // meter mellan punkterna i spåret

const all = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
// En bana identifieras av sin geometri och längd, så att en ombyggd bana får en ny lista.
export const courseKey = (geomId, L) => geomId + ':' + Math.round(L);

// Alla bästa varv på banan, snabbast först. { id, who, t, date, w, kmh, bike, kit, tr }
export function list(ck) {
  const b = all()[ck] || {};
  return Object.entries(b).map(([id, e]) => ({ id, ...e })).sort((a, b) => a.t - b.t);
}

// Lägg in ett varv. Sparas bara om det slår profilens tidigare bästa på banan.
export function submit(ck, id, entry) {
  const A = all(), b = A[ck] || (A[ck] = {}), prev = b[id];
  const pb = !prev || entry.t < prev.t;
  if (pb) {
    b[id] = entry;
    try { localStorage.setItem(KEY, JSON.stringify(A)); }
    catch (e) { // fullt: spara utan spår hellre än inte alls
      for (const c of Object.values(A)) for (const x of Object.values(c)) if (x !== entry) delete x.tr;
      try { localStorage.setItem(KEY, JSON.stringify(A)); } catch (e2) { }
    }
  }
  const l = list(ck);
  return { pb, prev: prev ? prev.t : null, rank: l.findIndex(x => x.id === id) + 1, n: l.length };
}

// För "släng passet": läget före åkturen
export const snapshot = () => localStorage.getItem(KEY);
export const restore = s => s == null ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, s);

// Hur långt (meter in på varvet) en skugga har kommit efter el sekunder
export function posAt(tr, el) {
  if (!tr || tr.length < 2 || el <= 0) return 0;
  let lo = 0, hi = tr.length - 1;
  if (el >= tr[hi]) return hi * STEP;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tr[m] <= el) lo = m; else hi = m; }
  return (lo + (el - tr[lo]) / Math.max(0.05, tr[hi] - tr[lo])) * STEP;
}
