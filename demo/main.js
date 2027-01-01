// The live demo: the real rules and screens, with records kept in the visitor's browser instead of on a server.
import { createCore, ApiError } from '../shared/core.js';
import { seed, SAMPLE_LOGINS } from '../shared/seed.js';
import { html, put, actions, app, closeDialog, setTransport, start, toast } from '../public/js/ui.js';
import { teamPortal } from '../public/js/team.js';
import { clientPortal } from '../public/js/client.js';

const data = new Map(), coll = (c) => data.get(c) ?? data.set(c, new Map()).get(c), copy = (x) => JSON.parse(JSON.stringify(x));
const store = { all: (c) => [...coll(c).values()].map(copy), get: (c, id) => { const x = coll(c).get(id); return x && copy(x); }, put: (c, x) => { coll(c).set(x.id, copy(x)); return x; }, del: (c, id) => { coll(c).delete(id); },
  tx(fn) { const before = [...data].map(([k, m]) => [k, new Map(m)]); try { return fn(); } catch (e) { data.clear(); before.forEach(([k, m]) => data.set(k, m)); throw e; } } };
const newId = () => Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join(''), hashPassword = async (p) => p;
const core = createCore(store, { newId, hashPassword, newPassword: () => `demo-${newId().slice(0, 8)}` });
let me = null;
async function answer(method, path, body = {}) {
  const url = new URL(path, 'http://demo'), user = me && store.get('users', me);
  if (url.pathname === '/auth/login') {
    const u = store.all('users').find((x) => x.email === String(body.email).trim().toLowerCase());
    if (!u || !u.active || store.get('secrets', u.id).hash !== body.password) throw new ApiError(401, 'The email or password is not right.');
    if ((u.role === 'client') !== (body.portal === 'client')) throw new ApiError(403, u.role === 'client' ? 'This is the team sign-in. Please use the client portal.' : 'This is the client portal. Please use the team sign-in.');
    me = u.id; store.put('users', { ...u, lastLogin: new Date().toISOString() }); return core.userOut(u);
  }
  if (url.pathname === '/auth/logout') { me = null; return { ok: true }; }
  if (!user?.active) throw new ApiError(401, 'Please sign in.');
  if (url.pathname === '/auth/me') return core.userOut(user);
  if (url.pathname === '/auth/password') { if (store.get('secrets', me).hash !== body.current) throw new ApiError(400, 'Your current password is not right.'); store.put('secrets', { id: me, hash: body.next }); store.put('users', { ...user, mustChange: false }); return { ok: true }; }
  return core.handle(user, method, url.pathname, { body, query: Object.fromEntries(url.searchParams) });
}
setTransport(async (method, path, body) => { try { return { status: 200, data: copy(await answer(method, path, body)) }; } catch (e) { if (!(e instanceof ApiError)) throw e; return { status: e.status, data: { error: e.message, ...e.extra } }; } });

actions.link = () => toast('Use the bar at the top to open the client’s view.');

/* The bar above the app: see the same data as each kind of user. */
const strip = document.createElement('div');
strip.className = 'strip';
document.body.prepend(strip);
const as = (key) => SAMPLE_LOGINS.find((l) => l.key === key);
async function enter(key) {
  const login = as(key) ?? SAMPLE_LOGINS[0], portal = login.role === 'client' ? clientPortal : teamPortal;
  closeDialog(); app.user = null; me = store.all('users').find((u) => u.email === login.email).id;
  if (location.hash) location.hash = '';
  put(strip, html`<a href="../">Greenlit demo</a><span class="tip">Invented data. Changes carry across views and reset on reload.</span><div role="group" aria-label="View as">${SAMPLE_LOGINS.map((l) => html`<button data-act="view" data-key="${l.key}" aria-pressed="${String(l === login)}">${l.what}</button>`)}</div>`);
  scrollTo(0, 0);
  await start(portal);
}
actions.view = ({ key }) => enter(key);
const extra = (client) => html`<div class="note" style="display:grid;gap:8px"><span>This is a demo. Enter as:</span>${SAMPLE_LOGINS.filter((l) => (l.role === 'client') === client).map((l) => html`<button type="button" data-act="view" data-key="${l.key}">${l.what}</button>`)}</div>`;
Object.assign(teamPortal.door, { extra: extra(false), href: '#door-client' }); Object.assign(clientPortal.door, { extra: extra(true), href: '#door-team' });
document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="#door-"]'); if (a) { e.preventDefault(); start(a.hash === '#door-client' ? clientPortal : teamPortal); } });
await seed(store, { newId, hashPassword });
await enter(new URLSearchParams(location.search).get('as'));
