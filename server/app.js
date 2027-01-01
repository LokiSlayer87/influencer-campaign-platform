import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ApiError, createCore } from '../shared/core.js';
import { createAuth, hashPassword, newId, newPassword } from './auth.js';

const PUBLIC = fileURLToPath(new URL('../public', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
};
const MAX_BODY = 4 * 1024 * 1024;

async function readBody(req) {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new ApiError(415, 'Send JSON.');
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > MAX_BODY) throw new ApiError(413, 'That is too much data for one request.'); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString() || '{}') ?? {}; } catch { throw new ApiError(400, 'The request was not understood.'); }
}

export function createApp(store, { secure = false, ipHeader = '' } = {}) {
  const auth = createAuth(store);
  const core = createCore(store, { newId, hashPassword, newPassword, onPasswordReset: auth.revokeAll });
  const cookie = (token, age) => `platform_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure ? '; Secure' : ''}`;

  async function api(req, res, url) {
    const path = url.pathname.slice(4), method = req.method;
    const token = /(?:^|;\s*)platform_session=([0-9a-f]{64})/.exec(req.headers.cookie ?? '')?.[1];
    // Only a header the host's own proxy writes can be believed. In a list, that is the last entry.
    const ip = (ipHeader && String(req.headers[ipHeader] ?? '').split(',').pop().trim()) || req.socket.remoteAddress;
    if (method !== 'GET' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new ApiError(403, 'Request refused.');
    const body = method === 'POST' || method === 'PUT' ? await readBody(req) : {};
    if (path === '/auth/login' && method === 'POST') {
      const { token: fresh, user } = await auth.login(body, ip);
      res.setHeader('Set-Cookie', cookie(fresh, auth.maxAge));
      return core.userOut(user);
    }
    if (path === '/auth/logout' && method === 'POST') { auth.logout(token); res.setHeader('Set-Cookie', cookie('', 0)); return { ok: true }; }
    const user = auth.userFor(token);
    if (!user) throw new ApiError(401, 'Please sign in.');
    if (path === '/auth/me' && method === 'GET') return core.userOut(user);
    if (path === '/auth/password' && method === 'POST') {
      res.setHeader('Set-Cookie', cookie(await auth.changePassword(user, body), auth.maxAge));
      return { ok: true };
    }
    if (user.mustChange) throw new ApiError(403, 'Choose your own password first.', { code: 'must_change' });
    return core.handle(user, method, path, { body, query: Object.fromEntries(url.searchParams) });
  }

  async function page(req, res, url) {
    if (!['GET', 'HEAD'].includes(req.method)) throw new ApiError(405, 'Not allowed.');
    let path = decodeURIComponent(url.pathname);
    if (path === '/') path = '/index.html';
    if (path === '/client' || path === '/client/') path = '/client.html';
    const file = normalize(join(PUBLIC, path));
    if (!file.startsWith(PUBLIC + sep) || !TYPES[extname(file)]) throw new ApiError(404, 'Not found.');
    const data = await readFile(file).catch(() => { throw new ApiError(404, 'Not found.'); });
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)], 'Cache-Control': extname(file) === '.woff2' ? 'public, max-age=31536000' : 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : data);
  }

  return createServer(async (req, res) => {
    for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
    if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/healthz') { store.get('users', 'health'); res.end('ok'); return; }
      if (!url.pathname.startsWith('/api/')) return await page(req, res, url);
      const data = await api(req, res, url);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    } catch (e) {
      const known = e instanceof ApiError, status = known ? e.status : e instanceof URIError || e.code === 'ERR_INVALID_URL' ? 400 : 500;
      if (status === 500) console.error(e);
      if (res.headersSent) { res.destroy(); return; }
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(status === 413 ? { Connection: 'close' } : {}) });
      res.end(JSON.stringify({ error: known ? e.message : 'Something went wrong. Please try again.', ...(known ? e.extra : {}) }));
    }
  });
}
