import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../server/store.js';
import { backup } from '../server/backup.js';
import { createApp } from '../server/app.js';
import { hashPassword, newId } from '../server/auth.js';
import { cleanHandle } from '../shared/core.js';
import { seed, SAMPLE_LOGINS } from '../shared/seed.js';
import { parseCsv, readNumber, toInfluencers } from '../public/js/team.js';

let store, server, base; const jar = {};
const call = async (who, method, path, body, headers = {}) => {
  const res = await fetch(base + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(jar[who] ? { Cookie: jar[who] } : {}), ...headers }, body: body && JSON.stringify(body) });
  const cookie = res.headers.get('set-cookie')?.split(';')[0];
  return { status: res.status, data: await res.json().catch(() => null), cookie };
};
const login = async (who, email, password, portal = 'team') => { const r = await call('nobody', 'POST', '/api/auth/login', { email, password, portal }); if (r.status === 200) jar[who] = r.cookie; return r; };
const ok = async (...a) => { const r = await call(...a); assert.equal(r.status, 200, `${a[1]} ${a[2]}: ${JSON.stringify(r.data)}`); return r.data; };
const day = (n) => new Date(Date.UTC(2031, 0, 1 + n)).toISOString().slice(0, 10);
let n = 0;
const person = (extra = {}) => ok('editor', 'POST', '/api/influencers', { name: `Person ${++n}`, niches: 'Food', rate: 5000, email: 'secret@example.com', phone: '12345', notes: 'private remark', profiles: [{ platform: 'Instagram', handle: `test.person.${n}`, followers: 1000 }], ...extra });
const campaign = (extra = {}) => ok('editor', 'POST', '/api/campaigns', { name: `Test ${++n}`, clientId: brand, start: day(0), end: day(20), platforms: ['Instagram'], budget: 777777, notes: 'internal only remark', ...extra });
const add = (c, i, extra = {}) => call('editor', 'POST', `/api/campaigns/${c.id}/proposals`, { influencerId: i.id, fee: 424242, ...extra });
let brand, otherBrand;

before(async () => {
  store = openStore(':memory:'); await seed(store, { newId, hashPassword });
  server = createApp(store); await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`;
  for (const l of SAMPLE_LOGINS) assert.equal((await login(l.email.split('@')[0], l.email, l.password, l.role === 'client' ? 'client' : 'team')).status, 200);
  [brand, otherBrand] = ['Tasty Bowl Restaurants', 'Holiday Nest Hotels'].map((name) => store.all('clients').find((c) => c.name === name).id);
});
after(() => { server.close(); server.closeAllConnections(); store.close(); });

test('sign-in: each portal only admits its own people', async () => {
  const [a, , , c] = SAMPLE_LOGINS;
  assert.equal((await login('x', a.email, a.password, 'client')).status, 403);
  assert.equal((await login('x', c.email, c.password, 'team')).status, 403);
  assert.equal((await login('x', a.email, 'wrong')).status, 401);
  assert.equal((await call('nobody', 'GET', '/api/campaigns')).status, 401);
});
test('sign-in: repeated wrong passwords are blocked, even in parallel', async () => {
  const all = await Promise.all(Array.from({ length: 20 }, () => login('x', 'guess@example.com', 'nope')));
  assert.equal(all.filter((r) => r.status === 401).length, 8); assert.equal(all.filter((r) => r.status === 429).length, 12);
});
test('read-only people can open every internal page and change nothing', async () => {
  const c = await campaign(), i = await person(), p = (await add(c, i)).data, result = store.all('results')[0], client = store.all('clients')[0];
  for (const path of ['overview', 'campaigns', `campaigns/${c.id}`, 'influencers', `influencers/${i.id}`, 'clients', `calendar?start=${day(0)}&end=${day(40)}`]) await ok('viewer', 'GET', `/api/${path}`);
  const writes = [['POST', 'influencers'], ['PUT', `influencers/${i.id}`], ['DELETE', `influencers/${i.id}`], ['POST', 'influencers/import'], ['POST', 'campaigns'], ['PUT', `campaigns/${c.id}`], ['POST', `campaigns/${c.id}/proposals`], ['PUT', `proposals/${p.id}`], ['DELETE', `proposals/${p.id}`],
    ...['send', 'reopen', 'start', 'complete', 'cancel', 'results'].map((s) => ['POST', `campaigns/${c.id}/${s}`]), ['PUT', `results/${result.id}`], ['DELETE', `results/${result.id}`], ['POST', 'clients'], ['PUT', `clients/${client.id}`], ['POST', 'users'], ['PUT', 'users/x'], ['POST', 'users/x/reset']];
  const before = JSON.stringify(['influencers', 'campaigns', 'proposals', 'results', 'clients'].map((k) => store.all(k)));
  for (const [m, path] of writes) assert.equal((await call('viewer', m, `/api/${path}`, m === 'DELETE' ? undefined : {})).status, 403, `${m} ${path}`);
  assert.equal(JSON.stringify(['influencers', 'campaigns', 'proposals', 'results', 'clients'].map((k) => store.all(k))), before);
});
test('only admins manage access', async () => { for (const who of ['editor', 'viewer', 'client']) assert.equal((await call(who, 'GET', '/api/users')).status, 403); });

test('clients reach no internal page and no other brand', async () => {
  for (const path of ['overview', 'campaigns', 'influencers', 'clients', 'users', `calendar?start=${day(0)}&end=${day(9)}`, `campaigns/${store.all('campaigns')[0].id}`, `influencers/${store.all('influencers')[0].id}`]) assert.equal((await call('client', 'GET', `/api/${path}`)).status, 403, path);
  for (const c of store.all('campaigns').filter((x) => x.clientId !== brand)) { assert.equal((await call('client', 'GET', `/api/client/campaigns/${c.id}`)).status, 404); assert.equal((await call('client', 'POST', `/api/client/campaigns/${c.id}/review`, { decisions: [] })).status, 404); }
  const home = await ok('client', 'GET', '/api/client/home'), mine = new Set(store.all('campaigns').filter((c) => c.clientId === brand).map((c) => c.id));
  assert.ok(home.campaigns.length); assert.ok(home.campaigns.every((c) => mine.has(c.id)));
});
test('clients never receive contacts, fees, budgets, notes or unsent creators', async () => {
  const c = await campaign(), sent = await person(), later = await person();
  await add(c, sent);
  assert.equal((await call('client', 'GET', `/api/client/campaigns/${c.id}`)).status, 404, 'hidden until sent');
  await ok('editor', 'POST', `/api/campaigns/${c.id}/send`, {}); await ok('editor', 'POST', `/api/campaigns/${c.id}/reopen`, {});
  assert.equal((await ok('client', 'GET', `/api/client/campaigns/${c.id}`)).proposals.length, 0, 'withdrawn on reopen');
  await ok('editor', 'POST', `/api/campaigns/${c.id}/send`, {});
  const d = await ok('client', 'GET', `/api/client/campaigns/${c.id}`), raw = JSON.stringify(d) + JSON.stringify(await ok('client', 'GET', '/api/client/home'));
  assert.equal(d.proposals.length, 1);
  for (const secret of ['secret@example.com', '12345', 'private remark', '424242', '777777', 'internal only remark', later.name, sent.id, '"fee"', '"rate":5000', '"budget"', '"notes"', 'added to the list']) assert.ok(!raw.includes(secret), secret);
});

test('duplicates are stopped however the handle is written', async () => {
  const i = await person({ profiles: [{ platform: 'Instagram', handle: 'https://www.instagram.com/One.Name/?hl=en', followers: 5 }] });
  for (const handle of ['one.name', '@ONE.NAME', 'instagram.com/one.name/']) { const r = await call('editor', 'POST', '/api/influencers', { name: 'Again', profiles: [{ platform: 'Instagram', handle }] }); assert.equal(r.status, 409); assert.equal(r.data.existingId, i.id); }
  await person({ profiles: [{ platform: 'YouTube', handle: 'one.name' }] });
  for (const [raw, want] of [['https://youtube.com/@Chan', 'chan'], ['https://youtube.com/channel/UC1', 'uc1'], ['https://linkedin.com/in/some-one/', 'some-one'], [' @a_b ', 'a_b'], ['https://instagram.com/', '']]) assert.equal(cleanHandle(raw), want);
});
test('overlapping bookings are refused, neighbouring ones are fine', async () => {
  const i = await person(), a = await campaign(), b = await campaign({ start: day(20), end: day(30) }), c = await campaign({ start: day(21), end: day(30) });
  assert.equal((await add(a, i)).status, 200);
  const clash = await add(b, i); assert.equal(clash.status, 409); assert.equal(clash.data.code, 'booked');
  const next = await add(c, i); assert.equal(next.status, 200);
  assert.equal((await call('editor', 'PUT', `/api/campaigns/${a.id}`, { ...a, end: day(25) })).status, 409, 'moving dates into a clash');
  assert.equal(store.get('campaigns', a.id).end, day(20)); assert.equal((await add(a, i)).status, 409, 'twice on one list');
  await ok('editor', 'POST', `/api/campaigns/${a.id}/cancel`, {});
  assert.equal((await add(b, i)).status, 409, 'still booked on the third');
  await ok('editor', 'DELETE', `/api/proposals/${next.data.id}`); assert.equal((await add(b, i)).status, 200, 'released');
});
test('two people booking the same creator at once: one wins', async () => {
  const i = await person(), list = await Promise.all([campaign(), campaign(), campaign()]);
  assert.deepEqual((await Promise.all(list.map((c) => add(c, i)))).map((r) => r.status).sort(), [200, 409, 409]);
});
test('a campaign runs from setup to results', async () => {
  const c = await campaign(), [x, y, z] = [await person(), await person(), await person()], at = `/api/campaigns/${c.id}`;
  assert.equal((await call('editor', 'POST', `${at}/send`, {})).status, 400); assert.equal((await call('editor', 'POST', `${at}/start`, {})).status, 409);
  await add(c, x); await add(c, y); await ok('editor', 'POST', `${at}/send`, {});
  assert.equal((await add(c, z)).status, 409, 'locked during review');
  const view = await ok('client', 'GET', `/api/client/campaigns/${c.id}`), review = (decisions) => call('client', 'POST', `/api/client/campaigns/${c.id}/review`, { decisions });
  assert.equal((await review([])).status, 400); assert.equal((await review([{ id: view.proposals[0].id, decision: 'maybe' }])).status, 400);
  assert.equal((await review([{ id: view.proposals[0].id, decision: 'approved' }, { id: 'x', decision: 'approved' }])).status, 409);
  assert.ok(store.all('proposals').filter((p) => p.campaignId === c.id).every((p) => p.status === 'proposed'), 'a refused review saves nothing');
  await review([{ id: view.proposals.find((p) => p.name === x.name).id, decision: 'approved' }]); assert.equal(store.get('campaigns', c.id).status, 'in_review', 'one decision at a time');
  const [no, yes] = [view.proposals.find((p) => p.name === x.name), view.proposals.find((p) => p.name === y.name)];
  assert.equal((await review([{ id: no.id, decision: 'rejected', comment: 'Not a fit' }, { id: yes.id, decision: 'approved' }])).status, 200);
  assert.equal(store.get('campaigns', c.id).status, 'changes'); assert.equal((await add(await campaign(), x)).status, 200, 'declined creator is free again');
  assert.equal((await add(c, z)).status, 200); await ok('editor', 'POST', `${at}/send`, {});
  assert.equal((await review([{ id: yes.id, decision: 'approved' }])).status, 409, 'stale list');
  const again = (await ok('client', 'GET', `/api/client/campaigns/${c.id}`)).proposals.filter((p) => p.status === 'proposed'); assert.equal(again.length, 1);
  await review([{ id: again[0].id, decision: 'approved' }]); assert.equal(store.get('campaigns', c.id).status, 'approved');
  const post = { influencerId: y.id, platform: 'Instagram', format: 'Reel', date: day(3), reach: 1000, impressions: 1500, engagements: 50, clicks: 4 };
  assert.equal((await call('editor', 'POST', `${at}/results`, post)).status, 409, 'not live yet');
  await ok('editor', 'POST', `${at}/start`, {}); await ok('editor', 'POST', `${at}/results`, post);
  assert.equal((await call('editor', 'POST', `${at}/results`, { ...post, influencerId: x.id })).status, 400, 'declined creators have no results');
  assert.equal((await call('editor', 'POST', `${at}/results`, { ...post, url: 'javascript:alert(1)' })).status, 400);
  await ok('editor', 'POST', `${at}/complete`, {}); const end = await ok('client', 'GET', `/api/client/campaigns/${c.id}`);
  assert.equal(end.campaign.status, 'completed'); assert.equal(end.campaign.totals.reach, 1000); assert.equal(end.campaign.totals.rate, 5);
});

test('a running campaign can gain creators, each with the client’s approval', async () => {
  const c = await campaign(), at = `/api/campaigns/${c.id}`, mine = `/api/client/campaigns/${c.id}`, [a, b, d] = [await person(), await person(), await person()], see = () => ok('client', 'GET', mine), decide = (id, decision) => call('client', 'POST', `${mine}/review`, { decisions: [{ id, decision }] });
  await add(c, a); await ok('editor', 'POST', `${at}/send`, {}); await decide((await see()).proposals[0].id, 'approved'); await ok('editor', 'POST', `${at}/start`, {});
  assert.equal((await call('editor', 'POST', `${at}/send`, {})).status, 400, 'no one new');
  const more = (await add(c, b)).data; assert.equal((await see()).proposals.length, 1, 'hidden until sent');
  await ok('editor', 'POST', `${at}/send`, {}); let v = await see(); assert.equal(v.campaign.status, 'live'); assert.equal(v.campaign.waiting, 1);
  const last = (await add(c, d)).data; assert.equal((await call('editor', 'POST', `${at}/complete`, {})).status, 409, 'undecided creators');
  assert.equal((await call('editor', 'PUT', `/api/proposals/${more.id}`, {})).status, 409, 'the client is deciding'); assert.equal((await decide(last.id, 'approved')).status, 409, 'not sent yet');
  assert.equal((await decide(more.id, 'rejected')).status, 200); assert.equal(store.get('campaigns', c.id).status, 'live'); assert.ok(store.get('campaigns', c.id).rounds.every((r) => r.decidedAt));
  assert.equal((await decide(more.id, 'approved')).status, 409, 'final once the list is decided');
  const first = store.all('proposals').find((p) => p.campaignId === c.id && p.influencerId === a.id); assert.equal((await call('editor', 'DELETE', `/api/proposals/${first.id}`)).status, 409, 'approved creators stay');
  await ok('editor', 'DELETE', `/api/proposals/${last.id}`); await ok('editor', 'POST', `${at}/complete`, {});
});
test('clients can change a decision until the list is decided, unless the creator has been booked', async () => {
  const c = await campaign(), [a, b] = [await person(), await person()], decide = (id, decision) => call('client', 'POST', `/api/client/campaigns/${c.id}/review`, { decisions: [{ id, decision }] });
  const [p, q] = [(await add(c, a)).data, (await add(c, b)).data]; await ok('editor', 'POST', `/api/campaigns/${c.id}/send`, {});
  for (const d of ['rejected', 'approved', 'rejected']) assert.equal((await decide(p.id, d)).status, 200);
  await add(await campaign(), a); assert.equal((await decide(p.id, 'approved')).status, 409, 'booked elsewhere');
  assert.equal((await decide(q.id, 'approved')).status, 200); assert.equal(store.get('campaigns', c.id).status, 'changes');
});
test('clients can request a creator and see only what has been sent', async () => {
  const c = await campaign(), [a, b] = [await person(), await person()], mine = `/api/client/campaigns/${c.id}`, ask = (who) => call('client', 'POST', `${mine}/requests`, { who, note: 'Please' }), seen = async () => (await ok('client', 'GET', mine)).requests;
  assert.equal((await ask('Someone')).status, 404, 'nothing shared yet'); await add(c, a); await ok('editor', 'POST', `/api/campaigns/${c.id}/send`, {});
  assert.equal((await ask('')).status, 400); assert.equal((await ask('@wanted')).status, 200); assert.equal((await call('client2', 'POST', `${mine}/requests`, { who: 'x' })).status, 404); assert.equal((await call('editor', 'POST', `${mine}/requests`, { who: 'x' })).status, 403);
  await ok('editor', 'POST', `/api/campaigns/${c.id}/reopen`, {}); const [r] = await seen(), p = (await add(c, b, { requestId: r.id })).data;
  assert.ok(!JSON.stringify(await ok('client', 'GET', mine)).includes(b.name), 'the match is hidden until sent'); assert.equal((await seen())[0].status, 'open');
  assert.equal((await add(c, await person(), { requestId: r.id })).status, 409, 'answered once');
  await ok('editor', 'DELETE', `/api/proposals/${p.id}`); await add(c, b, { requestId: r.id }); await ok('editor', 'POST', `/api/campaigns/${c.id}/send`, {});
  assert.deepEqual([(await seen())[0].status, (await seen())[0].creator], ['proposed', b.name]);
  await ask('Second'); const next = (await seen()).find((x) => x.who === 'Second'); assert.equal((await call('viewer', 'POST', `/api/requests/${next.id}/decline`, {})).status, 403); assert.equal((await call('client', 'POST', `/api/requests/${next.id}/decline`, {})).status, 403);
  await ok('editor', 'POST', `/api/requests/${next.id}/decline`, { reply: 'Booked until May' }); assert.equal((await seen()).find((x) => x.who === 'Second').reply, 'Booked until May');
});

test('accounts: one-time password, forced change, switch-off and last admin', async () => {
  const made = await ok('admin', 'POST', '/api/users', { name: 'New', email: 'New@Example.com', role: 'viewer' });
  assert.equal((await login('new', 'new@example.com', made.password)).status, 200); assert.equal((await call('new', 'GET', '/api/campaigns')).data.code, 'must_change');
  const changed = await call('new', 'POST', '/api/auth/password', { current: made.password, next: 'a better password' }); assert.equal(changed.status, 200);
  assert.equal((await call('new', 'GET', '/api/auth/me')).status, 401, 'old session ended'); jar.new = changed.cookie; await ok('new', 'GET', '/api/campaigns');
  await ok('admin', 'PUT', `/api/users/${made.user.id}`, { name: 'New', email: 'new@example.com', role: 'viewer', active: false }); assert.equal((await call('new', 'GET', '/api/campaigns')).status, 401);
  const me = (await ok('admin', 'GET', '/api/users')).find((u) => u.role === 'admin'); assert.equal((await call('admin', 'PUT', `/api/users/${me.id}`, { ...me, role: 'editor' })).status, 409);
  assert.equal((await call('admin', 'POST', '/api/users', { name: 'C', email: 'c@example.com', role: 'client' })).status, 404, 'a client login needs a client');
  assert.ok(!JSON.stringify(await ok('admin', 'GET', '/api/users')).includes('hash'));
});
test('requests from other sites and stray files are refused', async () => {
  assert.equal((await call('editor', 'POST', '/api/clients', { name: 'Evil' }, { Origin: 'https://evil.example' })).status, 403);
  for (const p of ['/../package.json', '/%2e%2e/package.json', '/..%2fserver%2fauth.js', '/fonts/LICENSE-Geist.txt', '/%zz']) assert.ok([400, 404].includes((await call('nobody', 'GET', p)).status), p);
  assert.equal((await fetch(`${base}/client`)).status, 200);
});
test('import reads a messy spreadsheet and skips duplicates', async () => {
  const rows = toInfluencers(parseCsv('\ufeffInfluencer Name,Instagram Link,Followers,Engagement,City,Category,Commercials\r\n"Rao, Asha",https://instagram.com/asha.rao/,1.2M,3.4%,Pune,"Food, Travel","₹45,000"\r\nTwin,@ASHA.RAO,10K,,,,\r\nNo Handle,,5,,,,\r\n'));
  assert.equal(rows.length, 3); assert.equal(rows[0].profiles[0].followers, '1200000'); assert.equal(rows[0].rate, '45000');
  const r = await ok('editor', 'POST', '/api/influencers/import', { rows }); assert.equal(r.added, 1); assert.equal(r.duplicates.length, 1); assert.equal(r.errors[0].row, 4);
  for (const [a, b] of [['159K', '159000'], ['1,59,000', '159000'], ['2.5 lakh', '250000'], ['', '']]) assert.equal(readNumber(a), b);
  assert.throws(() => toInfluencers([['City'], ['Pune']]), /name column/);
});
test('hosting: the limit follows the real visitor address, and good sign-ins do not use it up', async () => {
  const own = createApp(store, { ipHeader: 'cf-connecting-ip' }); await new Promise((r) => own.listen(0, '127.0.0.1', r));
  const [, editor] = SAMPLE_LOGINS, go = (ip, email, password, more = {}) => fetch(`http://127.0.0.1:${own.address().port}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...more }, body: JSON.stringify({ email, password, portal: 'team' }) }).then((r) => r.status);
  try {
    for (let i = 0; i < 45; i += 5) assert.deepEqual(await Promise.all(Array.from({ length: 5 }, () => go('10.0.0.1', editor.email, editor.password))), [200, 200, 200, 200, 200], `office sign-ins from ${i}`);
    const guesses = []; for (let i = 0; i < 42; i++) guesses.push(go('10.0.0.2', `guess${i}@example.com`, 'nope', { 'X-Forwarded-For': `1.1.1.${i}` }));
    assert.equal((await Promise.all(guesses)).filter((s) => s === 429).length, 2, 'a forged X-Forwarded-For does not help');
    assert.equal(await go('10.0.0.3', editor.email, editor.password), 200, 'other visitors are not affected');
  } finally { own.close(); own.closeAllConnections(); }
});
test('hosting: a daily backup opens as a full database and old ones are cleared', () => {
  const folder = mkdtempSync(join(tmpdir(), 'platform-'));
  try {
    for (let d = 1; d <= 16; d++) backup(store, folder, { day: `2031-01-${String(d).padStart(2, '0')}` });
    const files = readdirSync(folder); assert.equal(files.length, 14); assert.ok(!files.includes('platform-2031-01-02.db'));
    const copy = openStore(join(folder, 'platform-2031-01-16.db')); assert.deepEqual(copy.all('campaigns'), store.all('campaigns')); copy.close();
  } finally { rmSync(folder, { recursive: true }); }
});
