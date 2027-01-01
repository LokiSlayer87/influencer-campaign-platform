// Small toolkit used by both portals: safe templates, requests, routing, dialogs and sign-in.
import { ROLES } from './const.js';

class Raw { constructor(s) { this.s = s; } }
const escape = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const out = (v) => (v == null || v === false || v === true ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(out).join('') : escape(v));
/** Everything placed in a template is escaped unless it is itself a template. */
export const html = (s, ...v) => new Raw(s.reduce((a, c, i) => a + c + (i < v.length ? out(v[i]) : ''), ''));
export const $ = (q, el = document) => el.querySelector(q);
export const put = (el, view) => { el.innerHTML = out(view); };

/* ---------- formats ---------- */
const short = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }), whole = new Intl.NumberFormat('en-IN');
export const compact = (n) => short.format(n || 0), full = (n) => whole.format(n || 0), money = (n) => `₹${whole.format(n || 0)}`;
const utc = (s) => new Date(`${s}T00:00:00Z`);
export const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDays = (s, n) => new Date(+utc(s) + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export const date = (s, year = true) => utc(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
export const dates = (a, b) => `${date(a, a.slice(0, 4) !== b.slice(0, 4))} to ${date(b)}`;
export const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const hours = (h) => (h == null ? 'No data' : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 2.4) / 10} days`);
export const plural = (n, one, many = `${one}s`) => `${full(n)} ${n === 1 ? one : many}`;
const SITES = { Instagram: 'https://www.instagram.com/', YouTube: 'https://www.youtube.com/@', X: 'https://x.com/', LinkedIn: 'https://www.linkedin.com/in/', Facebook: 'https://www.facebook.com/' };
export const handle = (p) => globalThis.DEMO ? html`@${p.handle}` : html`<a href="${SITES[p.platform]}${encodeURIComponent(p.handle)}" target="_blank" rel="noopener noreferrer">@${p.handle}</a>`;

/* ---------- requests ---------- */
let transport = async (method, path, body) => {
  const res = await fetch(`/api${path}`, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
};
export const setTransport = (t) => { transport = t; };
export async function api(method, path, body) {
  let r;
  try { r = await transport(method, path, method === 'POST' || method === 'PUT' ? body ?? {} : undefined); } catch { throw Object.assign(new Error('Could not reach the platform. Check your connection and try again.'), { offline: true }); }
  if (r.status < 400) return r.data;
  if (r.status === 401 && app.user) { app.user = null; closeDialog(); signIn('Your session ended. Please sign in again.'); }
  throw Object.assign(new Error(r.data.error), r.data, { status: r.status });
}

/* ---------- page shell ---------- */
const origin = globalThis.location?.origin ?? '';
/** Where each portal lives. The browser-only version puts them elsewhere. */
export const urls = globalThis.DEMO_URLS ?? { team: `${origin}/`, client: `${origin}/client` };
export const app = { user: null, config: null };
export const actions = {}, forms = {}, inputs = {};
let toastTimer;
export function toast(message, bad = false) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); t.popover = 'manual'; document.body.append(t); }
  t.textContent = message; t.className = bad ? 'bad' : ''; if (t.hidePopover) { t.hidePopover(); t.showPopover(); } /* above any open window */ clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.textContent = ''; t.hidePopover?.(); }, bad ? 7000 : 3500);
}
export function openDialog(title, view, wide = false) {
  let d = $('#dialog');
  if (!d) { d = document.createElement('dialog'); d.id = 'dialog'; document.body.append(d); }
  d.className = wide ? 'wide' : ''; d.setAttribute('aria-labelledby', 'dlg-title');
  put(d, html`<div class="dlg"><div class="head"><h2 id="dlg-title">${title}</h2><button class="plain" data-act="close">Close</button></div>${view}</div>`);
  if (!d.open) d.showModal();
  return d;
}
export const closeDialog = () => $('#dialog')?.close();
actions.close = closeDialog;
let onYes;
export function confirmThen(title, message, yes, run, { cls = 'danger', no = 'Keep as is' } = {}) {
  onYes = run;
  openDialog(title, html`<p>${message}</p><p class="err" role="alert"></p><div class="acts"><button class="${cls}" data-act="yes">${yes}</button><button data-act="close">${no}</button></div>`);
}
actions.yes = async () => { await onYes(); closeDialog(); };
export const tag = (status, names) => html`<span class="tag ${status}">${names[status]}</span>`;
export const option = (value, label, chosen) => html`<option value="${value}" ${value === chosen ? 'selected' : ''}>${label}</option>`;
export const figures = (list) => html`<dl class="figs">${list.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`;
export const ranking = (rows) => { const top = Math.max(1, ...rows.map((r) => r.reach)); return html`<ul class="rank">${rows.map((r) => html`<li><span>${r.href ? html`<a href="${r.href}">${r.name}</a>` : r.name}</span><span><i style="width:${(r.reach / top) * 100}%"></i></span><span class="num">${compact(r.reach)} <small class="soft">reach, ${r.rate}% eng.</small></span></li>`)}</ul>`; };
export const values = (form) => { const o = {}; for (const [k, v] of new FormData(form)) o[k] = k in o ? [].concat(o[k], v) : v; return o; };
export function download(name, rows) {
  // A leading = + - or @ would run as a formula when the file is opened in a spreadsheet.
  const cell = (v) => { let s = String(v ?? ''); if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const a = Object.assign(document.createElement('a'), { download: name, href: URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })) });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

let turn = 0;
export async function render() {
  if (!app.user) return;
  const mine = ++turn, [name, id] = (location.hash.slice(1) || app.config.home).split('-'), page = app.config.pages[name] ?? app.config.pages[app.config.home];
  const main = $('main');
  document.querySelectorAll('nav a').forEach((a) => (a.hash.slice(1) === (page.under ?? name) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  try { const view = await page.show(id); if (mine === turn && app.user) { put(main, view); page.ready?.(); } } catch (e) {
    if (mine !== turn || !app.user) return;
    put(main, html`<div class="empty"><h2>${e.status === 404 ? 'That page is not here' : 'This page did not load'}</h2><p>${e.message}</p><button data-act="retry">Try again</button></div>`);
  }
}
actions.retry = render;
/** "CEO (Admin)", or just the access level when no job title is set. */
export const roleOf = (u) => (u.title ? `${u.title} (${ROLES[u.role].name})` : ROLES[u.role].name);
export const account = () => html`<div class="who"><span><b>${app.user.name}</b><br>${roleOf(app.user)}</span><div><button data-act="password">Password</button><button data-act="logout">Sign out</button></div></div>`;

const passwordForm = (first) => html`<form data-form="password" class="dlg" style="padding:0"><p>${first ? 'You signed in with a one-time password. Set your own to continue.' : 'This signs you out everywhere else.'}</p>
  <label>Current password<input id="pw-now" name="current" type="password" autocomplete="current-password" required></label><label>New password <small>10 characters or more</small><input id="pw-new" name="next" type="password" autocomplete="new-password" minlength="10" required></label><p class="err" role="alert"></p><button class="main">Save password</button></form>`;
actions.password = () => openDialog('Change password', passwordForm(false));
forms.password = async (b) => { await api('POST', '/auth/password', b); closeDialog(); toast('Password saved'); await boot(); };
actions.logout = async () => { await api('POST', '/auth/logout'); app.user = null; if (location.hash) location.hash = ''; signIn(); };

export function signIn(message = '') {
  const c = app.config.door;
  put($('#app'), html`<div class="door ${c.portal}"><div class="say"><span class="mark">Influencer Campaign Platform</span><p class="big">${c.line}</p><p>${c.about}</p></div>
    <form data-form="login"><h1>${c.title}</h1><p class="soft">${c.help}</p><label>Email<input id="login-email" name="email" type="email" autocomplete="username" required></label><label>Password<input id="login-password" name="password" type="password" autocomplete="current-password" required></label>
    <p class="err" role="alert">${message}</p><button class="main">Sign in</button><p class="small soft">${c.other} <a href="${c.href}">${c.link}</a></p>${c.extra}</form></div>`);
}
forms.login = async (b) => { app.user = await api('POST', '/auth/login', { ...b, portal: app.config.door.portal }); await boot(app.user); };

export async function boot(known) {
  try { app.user = known ?? await api('GET', '/auth/me'); } catch (e) { if (e.status === 401) return signIn(); put($('#app'), html`<main><div class="empty"><h2>The platform did not load</h2><p>${e.message}</p></div></main>`); return; }
  if ((app.user.role === 'client') !== (app.config.door.portal === 'client')) { app.user = null; return signIn(); }
  if (app.user.mustChange) { put($('#app'), html`<main style="max-width:480px;margin:auto"><h1>Choose your password</h1>${passwordForm(true)}</main>`); return; }
  put($('#app'), app.config.shell());
  await render();
}

async function run(fn, button, place) {
  const err = place && $('.err', place);
  if (err) err.textContent = '';
  if (button) button.disabled = true;
  try { await fn(); } catch (e) {
    if (!e.message || e instanceof TypeError) { console.error(e); e.message = 'Something went wrong. Please try again.'; }
    if (err?.isConnected) { err.textContent = e.message; if (e.existingId) err.insertAdjacentHTML('beforeend', ` <a href="#influencer-${encodeURIComponent(e.existingId)}" data-act="close">Open the existing record</a>`); } else if (app.user) toast(e.message, true);
  } finally { if (button?.isConnected) button.disabled = false; }
}
let listening = false;
export function start(config) {
  app.config = config;
  if (!listening) {
    listening = true;
    document.addEventListener('click', (e) => { const el = e.target.closest('[data-act]'); if (el && actions[el.dataset.act]) run(() => actions[el.dataset.act](el.dataset, el), el.tagName === 'BUTTON' ? el : null, el.closest('dialog')); });
    document.addEventListener('submit', (e) => { const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault(); run(() => forms[f.dataset.form](values(f), f), e.submitter, f); });
    for (const type of ['input', 'change']) document.addEventListener(type, (e) => { const el = e.target.closest('[data-input]'); if (el) run(() => inputs[el.dataset.input](el, type)); });
    addEventListener('hashchange', () => { closeDialog(); if (!app.config.keepScroll?.()) scrollTo(0, 0); render(); });
  }
  return boot();
}
