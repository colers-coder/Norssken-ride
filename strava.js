// Strava: koppling och uppladdning direkt från webbläsaren.
// Personen skapar en egen Strava API-app; Client ID/Secret sparas bara i den här webbläsaren.
const K = 'nr_strava';
export const cfg = () => JSON.parse(localStorage.getItem(K) || '{}');
const save = c => localStorage.setItem(K, JSON.stringify(c));
const redirect = () => location.origin + location.pathname;
export const connected = () => !!cfg().refresh;
export function setApp(id, secret) { const c = cfg(); c.id = String(id).trim(); c.secret = String(secret).trim(); save(c); }
export function authorize() {
  const c = cfg();
  location.href = `https://www.strava.com/oauth/authorize?client_id=${encodeURIComponent(c.id)}&redirect_uri=${encodeURIComponent(redirect())}&response_type=code&approval_prompt=auto&scope=activity:write,activity:read_all,read`;
}
async function tokenCall(params) {
  const r = await fetch('https://www.strava.com/oauth/token', { method: 'POST', body: new URLSearchParams(params) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || ('HTTP ' + r.status));
  const c = cfg(); c.access = j.access_token; c.refresh = j.refresh_token; c.exp = j.expires_at; if (j.athlete) c.athlete = j.athlete.firstname || ''; save(c);
  return c;
}
export async function handleRedirect() {
  const u = new URL(location.href);
  const code = u.searchParams.get('code'), err = u.searchParams.get('error');
  if (!code && !err) return null;
  history.replaceState(null, '', redirect());
  if (err) return { error: 'Strava nekade åtkomst (' + err + ')' };
  const c = cfg(); c.scope = u.searchParams.get('scope') || ''; save(c);
  try { const n = await tokenCall({ client_id: c.id, client_secret: c.secret, code, grant_type: 'authorization_code' }); return { ok: true, name: n.athlete }; }
  catch (e) { return { error: e.message }; }
}
async function token() {
  const c = cfg(); if (!c.refresh) throw new Error('Strava är inte kopplat');
  if (c.exp * 1000 > Date.now() + 60000) return c.access;
  return (await tokenCall({ client_id: c.id, client_secret: c.secret, refresh_token: c.refresh, grant_type: 'refresh_token' })).access;
}
export async function upload(xml, name, description) {
  const t = await token();
  const fd = new FormData();
  fd.append('file', new Blob([xml], { type: 'application/xml' }), 'norrsken.tcx');
  fd.append('data_type', 'tcx'); fd.append('name', name); fd.append('description', description); fd.append('trainer', '1');
  const r = await fetch('https://www.strava.com/api/v3/uploads', { method: 'POST', headers: { Authorization: 'Bearer ' + t }, body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || j.error || ('HTTP ' + r.status));
  for (let i = 0; i < 12; i++) {
    await new Promise(res => setTimeout(res, 2500));
    const s = await fetch('https://www.strava.com/api/v3/uploads/' + j.id, { headers: { Authorization: 'Bearer ' + t } });
    const sj = await s.json().catch(() => ({}));
    if (sj.activity_id) return { url: 'https://www.strava.com/activities/' + sj.activity_id };
    if (sj.error) throw new Error(sj.error);
  }
  return { url: null };
}
export const canRead = () => /activity:read/.test(cfg().scope || '');
// Hämta aktiviteter (alla sporter) efter en viss tid, max ~300 st.
export async function activities(afterSec) {
  const t = await token(), all = [];
  for (let page = 1; page <= 3; page++) {
    const r = await fetch(`https://www.strava.com/api/v3/athlete/activities?after=${afterSec}&per_page=100&page=${page}`, { headers: { Authorization: 'Bearer ' + t } });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error((j && j.message) || ('HTTP ' + r.status));
    all.push(...j); if (j.length < 100) break;
  }
  return all;
}
export function disconnect() { const c = cfg(); delete c.access; delete c.refresh; delete c.exp; save(c); }
