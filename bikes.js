// Cykelgaraget: cyklar som låses upp ju mer och ju snabbare man cyklar.
// cda = luftmotstånd (vanlig racer 0.32), kg = extra vikt jämfört med en vanlig racer.
export const BIKES = [
  { id: 'road', name: 'Norrsken Basic', icon: '🚲', era: 'Nutid', desc: 'En pålitlig racer i kolfiber. Här börjar alla.', cda: 0.32, kg: 0, km: 0, spd: 0, color: 0x1b1f2a },
  { id: 'retro', name: 'Krom-Racern 1978', icon: '🪞', era: 'Retro', desc: 'Blanka stålrör, tygmössa och växelreglage på ramen.', cda: 0.33, kg: 2, km: 30, spd: 0, color: 0xd0d4da },
  { id: 'roadster', name: 'Postcykeln 1952', icon: '📮', era: 'Veteran', desc: 'Upprätt, tung och med korg full av bullar. Långsam men mysig.', cda: 0.42, kg: 9, km: 60, spd: 0, color: 0x1f5130 },
  { id: 'aero', name: 'Vindklyvaren', icon: '💨', era: 'Nutid', desc: 'Aerodynamisk racer med höga fälgar.', cda: 0.29, kg: -0.5, km: 100, spd: 28, color: 0xb3202a },
  { id: 'gravel', name: 'Ökenutforskaren', icon: '🏜️', era: 'Grus', desc: 'Grusracer med breda däck och utsvängt styre för sand, grus och kuststigar.', cda: 0.35, kg: 1.5, km: 150, spd: 0, color: 0xb8a27a },
  { id: 'penny', name: 'Höghjulingen 1885', icon: '🎩', era: 'Antik', desc: 'Jättehjul fram, hög hatt och noll växlar. Ren utmaning!', cda: 0.45, kg: 6, km: 200, spd: 0, color: 0x222222 },
  { id: 'tt', name: 'Tempomaskinen', icon: '⏱️', era: 'Ironman', desc: 'Tempocykel med skivhjul, aerobågar och droppformad hjälm.', cda: 0.25, kg: 0, km: 300, spd: 32, color: 0x101418 },
  { id: 'neon', name: 'Norrsken X', icon: '🌌', era: 'Framtid', desc: 'Navlösa lysande hjul och en ram som glöder som norrsken.', cda: 0.23, kg: -1, km: 500, spd: 34, color: 0x3ff2e0 },
  { id: 'hover', name: 'Svävaren 2099', icon: '🛸', era: 'Framtid', desc: 'Inga hjul alls. Svävar på magnetfält ovanför vägen.', cda: 0.20, kg: -2, km: 1000, spd: 36, color: 0xc03cff },
];
// Garagets avdelningar
export const CATS = [['road', 'Landsväg', ['road', 'aero']], ['tt', 'Tempo', ['tt']], ['gravel', 'Grus', ['gravel']], ['classic', 'Klassiker', ['retro', 'roadster', 'penny']], ['concept', 'Framtid', ['neon', 'hover']]];
export const byId = id => BIKES.find(b => b.id === id) || BIKES[0];
// Statistik från appens egna åkturer (inte importerade pass)
export function stats() {
  const h = JSON.parse(localStorage.getItem('nr_hist') || '[]').filter(r => !r.src);
  let km = 0, best = 0;
  for (const r of h) { const k = parseFloat(r.km) || 0; km += k; if (r.sec >= 600) best = Math.max(best, k / (r.sec / 3600)); }
  return { km, best };
}
export const unlocked = (b, st, all) => all || (st.km >= b.km && st.best >= b.spd);
