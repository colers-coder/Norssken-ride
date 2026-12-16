// Användarprofiler för en delad cykel hemma.
// Varje profil har egna inställningar, historik, personbästa, egna pass, autospar, bana och Strava.
// Allt sparas lokalt i den här webbläsaren. Profilen "filip" är admin och kan hantera de andra.
// Modulen måste laddas före alla andra moduler: den styr om nr_*-nycklarna till aktiv profil.

const P_KEYS = new Set(['nr_settings', 'nr_hist', 'nr_pb', 'nr_pbtrace', 'nr_custom', 'nr_autosave', 'nr_strava', 'nr_route']);
const LIST = 'nr_profiles', ACTIVE = 'nr_active';
const SP = Storage.prototype;
const raw = { get: SP.getItem, set: SP.setItem, del: SP.removeItem };
const ls = window.localStorage;
const rget = k => raw.get.call(ls, k), rset = (k, v) => raw.set.call(ls, k, v), rdel = k => raw.del.call(ls, k);
const nsKey = (id, k) => `nrp:${id}:${k}`;

const load = () => { try { return JSON.parse(rget(LIST) || 'null'); } catch (e) { return null; } };
const store = a => rset(LIST, JSON.stringify(a));

// Första start: skapa admin "filip" och flytta in all data som redan finns.
let profiles = load();
if (!profiles || !profiles.length) {
  profiles = [{ id: 'filip', name: 'filip', admin: true, pin: null, created: Date.now() }];
  for (const k of P_KEYS) { const v = rget(k); if (v != null) { rset(nsKey('filip', k), v); rdel(k); } }
  store(profiles);
  rset(ACTIVE, 'filip');
}
if (!profiles.some(p => p.admin)) { const f = profiles.find(p => p.id === 'filip') || profiles[0]; f.admin = true; store(profiles); }
let activeId = rget(ACTIVE);
if (!profiles.some(p => p.id === activeId)) { activeId = profiles[0].id; rset(ACTIVE, activeId); }

function wrap(name, fn) {
  SP[name] = function (k, ...rest) {
    if (this === ls && typeof k === 'string' && P_KEYS.has(k)) k = nsKey(activeId, k);
    return fn.call(this, k, ...rest);
  };
}
wrap('getItem', raw.get); wrap('setItem', raw.set); wrap('removeItem', raw.del);

export const active = () => profiles.find(p => p.id === activeId);
export const list = () => profiles.slice();

async function hashPin(id, pin) {
  const data = new TextEncoder().encode('norrsken:' + id + ':' + pin);
  if (crypto.subtle) { const b = await crypto.subtle.digest('SHA-256', data); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
  let h = 0; for (const c of data) h = (h * 31 + c) | 0; return 'x' + h; // reserv utan https
}
const slug = n => n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'anv';

let resolveReady; export const ready = new Promise(r => (resolveReady = r));
function switchTo(id) {
  sessionStorage.setItem('nr_chosen', '1');
  if (id === activeId) { hide(); resolveReady(); return; }
  rset(ACTIVE, id); location.reload();
}

// ---------- UI ----------
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ov = $('prof');

function show(view) { ov.classList.remove('hidden'); view(); }
function hide() { ov.classList.add('hidden'); }

function pickView() {
  const me = active();
  $('profBody').innerHTML = `
    <h1>Vem cyklar?</h1>
    <div class="profgrid">${profiles.map(p => `<button class="profbtn${p.id === me.id ? ' cur' : ''}" data-id="${esc(p.id)}"><span class="av">${esc(p.name[0].toUpperCase())}</span>${esc(p.name)}${p.admin ? '<small>admin</small>' : ''}${p.pin ? '<small>🔒</small>' : ''}</button>`).join('')}
    <button class="profbtn add" id="pAdd"><span class="av">+</span>Skapa konto</button></div>
    <p class="st" id="pMsg"></p>
    <div id="pPin" class="hidden row"><label>PIN <input type="password" inputmode="numeric" id="pPinIn" maxlength="8" style="width:7em"></label><button class="pri" id="pPinOk">Logga in</button></div>
    <div class="row" style="margin-top:12px">${sessionStorage.getItem('nr_chosen') ? '<button id="pClose">Stäng</button>' : ''}</div>`;
  ov.querySelectorAll('.profbtn[data-id]').forEach(b => b.onclick = () => choose(b.dataset.id));
  $('pAdd').onclick = createView;
  if ($('pClose')) $('pClose').onclick = hide;
}

function choose(id) {
  const p = profiles.find(x => x.id === id);
  if (!p.pin) return switchTo(id);
  $('pPin').classList.remove('hidden'); $('pMsg').textContent = `Ange PIN för ${p.name}.`;
  const inp = $('pPinIn'); inp.value = ''; inp.focus();
  const go = async () => { if (await hashPin(p.id, inp.value) === p.pin) switchTo(id); else { $('pMsg').textContent = 'Fel PIN.'; inp.value = ''; } };
  $('pPinOk').onclick = go; inp.onkeydown = e => { if (e.key === 'Enter') go(); };
}

function createView() {
  $('profBody').innerHTML = `
    <h1>Skapa konto</h1>
    <div class="row"><label>Namn <input id="cName" maxlength="20" style="width:10em"></label>
    <label>PIN (valfri) <input type="password" inputmode="numeric" id="cPin" maxlength="8" style="width:7em"></label></div>
    <div class="row" style="margin-top:8px"><label>FTP <input type="number" id="cFtp" value="150" min="60" max="500" style="width:5em"> W</label>
    <label>Vikt <input type="number" id="cKg" value="70" min="25" max="200" style="width:5em"> kg</label>
    <label>Maxpuls <input type="number" id="cHr" value="190" min="140" max="220" style="width:5em"></label></div>
    <p class="st">Vet du inte din FTP? Låt den stå och kör rampttestet första gången. PIN behövs bara om du inte vill att någon annan ska kunna öppna ditt konto.</p>
    <p class="st" id="cMsg"></p>
    <div class="row"><button class="pri" id="cOk">Skapa och börja</button><button id="cBack">Tillbaka</button></div>`;
  $('cBack').onclick = pickView;
  $('cOk').onclick = async () => {
    const name = $('cName').value.trim();
    if (!name) return $('cMsg').textContent = 'Skriv ett namn.';
    if (profiles.some(p => p.name.toLowerCase() === name.toLowerCase())) return $('cMsg').textContent = 'Det namnet finns redan.';
    let id = slug(name); while (profiles.some(p => p.id === id)) id += Math.floor(Math.random() * 10);
    const pin = $('cPin').value.trim();
    const p = { id, name, admin: false, pin: pin ? await hashPin(id, pin) : null, created: Date.now() };
    const num = (el, d) => { const v = +$(el).value; return v > 0 ? v : d; };
    rset(nsKey(id, 'nr_settings'), JSON.stringify({ ftp: num('cFtp', 150), kg: num('cKg', 70), maxhr: num('cHr', 190) }));
    profiles.push(p); store(profiles); switchTo(id);
  };
  $('cName').focus();
}

function adminView() {
  const me = active();
  const isAdmin = me.admin;
  const rows = (isAdmin ? profiles : [me]).map(p => {
    let n = 0; try { n = JSON.parse(rget(nsKey(p.id, 'nr_hist')) || '[]').length; } catch (e) { }
    return `<tr><td><b>${esc(p.name)}</b>${p.admin ? ' <small>admin</small>' : ''}</td><td>${n} pass</td><td>${p.pin ? '🔒 PIN' : 'ingen PIN'}</td>
      <td class="row" style="gap:6px"><button data-pin="${esc(p.id)}">${p.pin ? 'Byt/ta bort PIN' : 'Sätt PIN'}</button>
      ${isAdmin && !p.admin ? `<button data-mk="${esc(p.id)}">Gör till admin</button>` : ''}
      ${isAdmin && p.id !== me.id ? `<button class="dang" data-del="${esc(p.id)}">Ta bort</button>` : ''}</td></tr>`;
  }).join('');
  $('profBody').innerHTML = `
    <h1>${isAdmin ? 'Hantera konton' : 'Mitt konto'}</h1>
    <table class="proftab">${rows}</table>
    <p class="st" id="aMsg">${isAdmin ? 'Som admin kan du ta bort konton och nollställa andras PIN. Kontona sparas i den här webbläsaren på den här enheten.' : ''}</p>
    <div class="row"><button id="aBack">Klar</button></div>`;
  $('aBack').onclick = hide;
  ov.querySelectorAll('[data-pin]').forEach(b => b.onclick = async () => {
    const p = profiles.find(x => x.id === b.dataset.pin);
    const v = prompt(`Ny PIN för ${p.name} (lämna tomt för ingen PIN):`, '');
    if (v === null) return;
    p.pin = v.trim() ? await hashPin(p.id, v.trim()) : null; store(profiles); adminView();
  });
  ov.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => {
    const p = profiles.find(x => x.id === b.dataset.mk);
    if (confirm(`Ge ${p.name} admin-behörighet?`)) { p.admin = true; store(profiles); adminView(); }
  });
  ov.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
    const p = profiles.find(x => x.id === b.dataset.del);
    if (!confirm(`Ta bort ${p.name} och all hens historik, personbästa och pass? Det går inte att ångra.`)) return;
    for (const k of P_KEYS) rdel(nsKey(p.id, k));
    profiles = profiles.filter(x => x.id !== p.id); store(profiles); adminView();
  });
}

// Profilrad överst på startsidan
function bar() {
  const me = active(), el = $('profbar');
  if (!el) return;
  el.innerHTML = `<span class="av">${esc(me.name[0].toUpperCase())}</span><b>${esc(me.name)}</b>${me.admin ? ' <small>admin</small>' : ''}
    <button id="pbSwitch">Byt användare</button><button id="pbAdmin">${me.admin ? 'Hantera konton' : 'Mitt konto'}</button>`;
  $('pbSwitch').onclick = () => show(pickView);
  $('pbAdmin').onclick = () => show(adminView);
}
bar();

// Fråga vem som cyklar när appen öppnas, om det finns fler än ett konto.
const fromStrava = /[?&](code|error)=/.test(location.search);
// Välj användare innan världen byggs (en gång per gång appen öppnas).
if (!sessionStorage.getItem('nr_chosen') && !fromStrava) show(pickView);
else { sessionStorage.setItem('nr_chosen', '1'); resolveReady(); }
