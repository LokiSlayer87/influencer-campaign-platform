// The public app: the real rules and screens, with a small stand-in for the server that keeps
// its records in the visitor's browser. Both portals share them, even in separate tabs.
import { root } from './urls.js';
import { createCore, ApiError, emailOf } from '../shared/core.js';
import { seed, SAMPLE_LOGINS } from '../shared/seed.js';
import { html, $, actions, app, confirmThen, setTransport, start } from '../public/js/ui.js';
import { teamPortal } from '../public/js/team.js';
import { clientPortal } from '../public/js/client.js';

const KEY = 'campaign-platform-3', SEEDED = 'campaign-platform-day', TOUCHED = 'campaign-platform-touched', WHO = 'campaign-platform-user', copy = (x) => JSON.parse(JSON.stringify(x));
const keep = (box, key, value) => { try { value == null ? box().removeItem(key) : box().setItem(key, value); } catch { /* Private windows may refuse. Records then last until the page closes. */ } };
const read = (box, key) => { try { return box().getItem(key); } catch { return null; } };
const local = () => localStorage, session = () => sessionStorage;

/* ---------- records ---------- */
let data = new Map(), saved = null, me = read(session, WHO);
const coll = (c) => data.get(c) ?? data.set(c, new Map()).get(c);
const load = () => { const raw = read(local, KEY); if (raw && raw !== saved) { data = new Map(Object.entries(JSON.parse(raw)).map(([k, rows]) => [k, new Map(rows.map((r) => [r.id, r]))])); saved = raw; } };
const save = () => { saved = JSON.stringify(Object.fromEntries([...data].map(([k, m]) => [k, [...m.values()]]))); keep(local, KEY, saved); };
const store = {
  all: (c) => [...coll(c).values()].map(copy), get: (c, id) => { const x = coll(c).get(id); return x && copy(x); },
  put: (c, x) => { coll(c).set(x.id, copy(x)); return x; }, del: (c, id) => { coll(c).delete(id); },
  tx(fn) { load(); const before = [...data].map(([k, m]) => [k, new Map(m)]); try { return fn(); } catch (e) { data = new Map(before); throw e; } },
};

/* ---------- sign-in ---------- */
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(''), random = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
async function derive(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256)));
}
const hashPassword = async (password) => { const salt = random(16); return `${salt}:${await derive(password, salt)}`; };
const matches = async (password, id) => { const [salt, hash] = store.get('secrets', id).hash.split(':'); return (await derive(String(password ?? ''), salt)) === hash; };
const newId = () => random(8), core = createCore(store, { newId, hashPassword, newPassword: () => `${random(2)}-${random(2)}-${random(2)}` });

async function answer(method, path, body = {}) {
  load();
  const url = new URL(path, 'http://app'), user = me && store.get('users', me);
  if (url.pathname === '/auth/login') {
    const email = emailOf(body.email), u = store.all('users').find((x) => x.email === email);
    if (!u?.active || !(await matches(body.password, u.id))) throw new ApiError(401, 'The email or password is not right.');
    if ((u.role === 'client') !== (body.portal === 'client')) throw new ApiError(403, u.role === 'client' ? 'This is the team sign-in. Please use the client portal.' : 'This is the client portal. Please use the team sign-in.');
    me = u.id; keep(session, WHO, me); store.put('users', { ...u, lastLogin: new Date().toISOString() });
    return core.userOut(u);
  }
  if (url.pathname === '/auth/logout') { me = null; keep(session, WHO, null); return { ok: true }; }
  if (!user?.active) throw new ApiError(401, 'Please sign in.');
  if (url.pathname === '/auth/me') return core.userOut(user);
  if (url.pathname === '/auth/password') {
    if (!(await matches(body.current, me))) throw new ApiError(400, 'Your current password is not right.');
    if (String(body.next).length < 10) throw new ApiError(400, 'Use at least 10 characters.');
    const hash = await hashPassword(body.next);
    load(); store.put('secrets', { id: me, hash }); store.put('users', { ...store.get('users', me), mustChange: false });
    return { ok: true };
  }
  if (user.mustChange) throw new ApiError(403, 'Choose your own password first.');
  return core.handle(user, method, url.pathname, { body, query: Object.fromEntries(url.searchParams) });
}
setTransport(async (method, path, body) => {
  try { const out = copy(await answer(method, path, body)); if (method !== 'GET') { save(); if (!path.startsWith('/auth/')) keep(local, TOUCHED, '1'); } return { status: 200, data: out }; } catch (e) { if (!(e instanceof ApiError)) throw e; return { status: e.status, data: { error: e.message, ...e.extra } }; }
});

/* ---------- front door ---------- */
const clientSide = document.body.dataset.portal === 'client', portal = clientSide ? clientPortal : teamPortal;
const fill = (key) => { const l = SAMPLE_LOGINS.find((x) => x.key === key); if (l && $('#login-email')) { $('#login-email').value = l.email; $('#login-password').value = l.password; } };
portal.door.extra = html`<div class="note" style="display:grid;gap:10px"><span>Pick a sample account, then sign in.</span><div style="display:grid;gap:8px">${SAMPLE_LOGINS.filter((l) => (l.role === 'client') === clientSide).map((l) => html`<button type="button" data-act="fill" data-key="${l.key}" class="sample"><b>${l.title} (${l.access})</b><small>${l.brand ?? l.name}</small></button>`)}</div>
  <small class="soft">Everything here is invented, and your changes stay in this browser. <a href="${root}">About this project</a></small><button type="button" class="plain small" style="justify-self:start;padding:0;min-height:32px" data-act="reset-data">Start again with fresh sample data</button></div>`;
actions.fill = ({ key }) => { fill(key); $('form button.main').focus(); };
actions['reset-data'] = () => confirmThen('Start again?', 'Everything you changed in this browser is replaced with fresh sample data.', 'Start again', async () => { for (const k of [KEY, TOUCHED]) keep(local, k, null); keep(session, WHO, null); location.reload(); });

for (const old of ['campaign-platform-1', 'campaign-platform-2']) keep(local, old, null); // earlier sample data
load();
// Sample dates count from today, so data nobody has changed is made afresh each day.
const day = new Date().toDateString();
if (!coll('users').size || (!read(local, TOUCHED) && read(local, SEEDED) !== day)) { data = new Map(); await seed(store, { newId, hashPassword }); save(); keep(local, SEEDED, day); keep(local, TOUCHED, null); }
const wanted = new URLSearchParams(location.search).get('as');
if (wanted) { me = null; keep(session, WHO, null); }
await start(portal);
if (wanted) { fill(wanted); history.replaceState(null, '', location.pathname + location.hash); }
// Another tab may have changed a shared record: show the latest when coming back to this one.
addEventListener('storage', (e) => { if (e.key === KEY && app.user && !$('#dialog[open]')) actions.retry(); });
navigator.serviceWorker?.register(`${root}sw.js`).catch(() => {});
