// Every business rule lives here, independent of HTTP and of where records are kept.
// `store` offers all / get / put / del / tx. All checks and writes inside one tx are
// synchronous, so two people saving at once cannot both pass the same check.
import { PLATFORMS, FORMATS, ROLES, STATUS } from '../public/js/const.js';

export class ApiError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}
const fail = (status, message, extra) => { throw new ApiError(status, message, extra); };

/* ---------- input checks ---------- */
const text = (v, label, { required = false, max = 200 } = {}) => {
  const s = v == null ? '' : String(v).trim();
  if (required && !s) fail(400, `${label} is required.`);
  if (s.length > max) fail(400, `${label} is too long (${max} characters at most).`);
  return s;
};
const count = (v, label) => {
  if (v === '' || v == null) return 0;
  const n = Number(String(v).replace(/,/g, ''));
  if (!Number.isFinite(n) || n < 0 || n > 1e12) fail(400, `${label} must be a number, zero or more.`);
  return Math.round(n);
};
const percent = (v, label) => {
  if (v === '' || v == null) return 0;
  const n = Number(String(v).replace('%', ''));
  if (!Number.isFinite(n) || n < 0 || n > 100) fail(400, `${label} must be between 0 and 100.`);
  return Math.round(n * 100) / 100;
};
const day = (v, label) => {
  const s = text(v, label, { required: true });
  const d = new Date(`${s}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(+d) || d.toISOString().slice(0, 10) !== s) fail(400, `${label} is not a valid date.`);
  return s;
};
const range = (b) => {
  const start = day(b.start, 'Start date'), end = day(b.end, 'End date');
  if (end < start) fail(400, 'The end date is before the start date.');
  return { start, end };
};
const oneOf = (v, list, label) => (list.includes(v) ? v : fail(400, `${label} is not one of the choices.`));
const link = (v) => {
  const s = text(v, 'Link', { max: 500 });
  if (s && !/^https?:\/\/\S+$/i.test(s)) fail(400, 'The link must start with http:// or https://.');
  return s;
};
export const emailOf = (v) => {
  const s = text(v, 'Email', { required: true }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) fail(400, 'That email address does not look right.');
  return s;
};

/** One spelling per handle: "@Name", "name/" and a pasted profile link are the same account. */
export function cleanHandle(raw) {
  let s = String(raw ?? '').trim().replace(/^https?:\/\//i, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
  if (s.includes('/')) s = s.split('/').filter((p) => !['in', 'c', 'user', 'channel', 'company'].includes(p))[1] ?? '';
  s = s.replace(/^@+/, '').toLowerCase();
  return /^(www\.|m\.)?(instagram|youtube|linkedin|facebook|twitter|x)\.com$/.test(s) ? '' : s;
}
const reachOf = (i) => Math.max(0, ...i.profiles.map((p) => p.followers));
const sum = (rows) => {
  const t = { posts: rows.length, reach: 0, impressions: 0, engagements: 0, clicks: 0 };
  for (const r of rows) for (const k of ['reach', 'impressions', 'engagements', 'clicks']) t[k] += r[k];
  t.rate = t.reach ? Math.round((t.engagements / t.reach) * 1000) / 10 : 0;
  return t;
};
const byStartDesc = (a, b) => (a.start < b.start ? 1 : a.start > b.start ? -1 : 0);

export function createCore(store, { now = () => new Date(), newId, hashPassword, newPassword, onPasswordReset = () => {} }) {
  const stamp = () => now().toISOString();
  const need = (coll, id, label) => store.get(coll, id) ?? fail(404, `${label} not found.`);
  const where = (coll, test) => store.all(coll).filter(test);
  const log = (campaignId, user, message, client = false) =>
    store.put('activity', { id: newId(), campaignId, at: stamp(), by: user.name, message, client });

  /* ---------- who may do what ---------- */
  const isTeam = (u) => ['admin', 'editor', 'viewer'].includes(u.role);
  const team = (u) => isTeam(u) || fail(403, 'This area is for the agency team.');
  const edit = (u) => { team(u); if (u.role === 'viewer') fail(403, 'Your access is read only. Ask an admin if you need to edit.'); };
  const admin = (u) => u.role === 'admin' || fail(403, 'Only an admin can manage access.');
  const clientOnly = (u) => (u.role === 'client' && u.clientId) || fail(403, 'This area is for clients.');

  /* ---------- bookings ---------- */
  function clashes(influencerId, start, end, exceptId) {
    return where('proposals', (p) => p.influencerId === influencerId && p.id !== exceptId && p.status !== 'rejected' && p.start <= end && p.end >= start)
      .map((p) => ({ p, c: store.get('campaigns', p.campaignId) }))
      .filter(({ c }) => c && c.status !== 'cancelled')
      .map(({ p, c }) => ({ campaignId: c.id, campaign: c.name, start: p.start, end: p.end }));
  }
  function mustBeFree(influencer, start, end, exceptId) {
    const hit = clashes(influencer.id, start, end, exceptId);
    if (hit.length) fail(409, `${influencer.name} is already booked on ${hit[0].campaign}, ${hit[0].start} to ${hit[0].end}.`, { code: 'booked', clashes: hit });
  }

  /* ---------- influencers ---------- */
  function readInfluencer(b) {
    const profiles = [];
    for (const p of Array.isArray(b.profiles) ? b.profiles : []) {
      const handle = cleanHandle(p.handle);
      if (!handle) continue;
      if (!/^[\p{L}\p{N}_.\-]{1,100}$/u.test(handle)) fail(400, `"${text(p.handle, 'Handle')}" is not a valid handle.`);
      const platform = oneOf(p.platform, PLATFORMS, 'Platform');
      if (profiles.some((x) => x.platform === platform && x.handle === handle)) continue;
      profiles.push({ platform, handle, followers: count(p.followers, 'Followers'), engagement: percent(p.engagement, 'Engagement rate') });
    }
    if (!profiles.length) fail(400, 'Add at least one social handle. It is how duplicates are caught.');
    const niches = [...new Set((Array.isArray(b.niches) ? b.niches : String(b.niches ?? '').split(/[,;|]/)).map((n) => text(n, 'Niche', { max: 40 })).filter(Boolean))].slice(0, 12);
    return {
      name: text(b.name, 'Name', { required: true, max: 120 }), city: text(b.city, 'City', { max: 80 }), niches, profiles,
      email: text(b.email, 'Email'), phone: text(b.phone, 'Phone', { max: 40 }),
      rate: count(b.rate, 'Usual fee'), notes: text(b.notes, 'Notes', { max: 2000 }),
    };
  }
  function findDuplicate(profiles, exceptId) {
    for (const i of store.all('influencers')) {
      if (i.id === exceptId) continue;
      const same = i.profiles.find((a) => profiles.some((b) => a.platform === b.platform && a.handle === b.handle));
      if (same) return { existing: i, same };
    }
  }
  function saveInfluencer(data, id) {
    const dup = findDuplicate(data.profiles, id);
    if (dup) fail(409, `@${dup.same.handle} on ${dup.same.platform} is already in the database as ${dup.existing.name}.`, { code: 'duplicate', existingId: dup.existing.id });
    const old = id ? need('influencers', id, 'Influencer') : { id: newId(), createdAt: stamp() };
    return store.put('influencers', { ...old, ...data, updatedAt: stamp() });
  }

  /* ---------- campaigns ---------- */
  function readCampaign(b) {
    need('clients', String(b.clientId ?? ''), 'Client');
    const platforms = (Array.isArray(b.platforms) ? b.platforms : [b.platforms]).filter(Boolean);
    platforms.forEach((p) => oneOf(p, PLATFORMS, 'Platform'));
    return {
      name: text(b.name, 'Campaign name', { required: true, max: 120 }), clientId: b.clientId, ...range(b), platforms,
      objective: text(b.objective, 'Objective', { max: 300 }), brief: text(b.brief, 'Brief', { max: 4000 }),
      deliverables: text(b.deliverables, 'Deliverables', { max: 500 }), budget: count(b.budget, 'Budget'),
      notes: text(b.notes, 'Internal notes', { max: 4000 }),
    };
  }
  const listOf = (campaignId) => where('proposals', (p) => p.campaignId === campaignId);
  // A running campaign can still gain creators. Each one waits for the client like any other.
  const openList = (c) => ['draft', 'changes', 'live'].includes(c.status) || fail(409, `The list is locked while the campaign is "${STATUS[c.status]}". Reopen it to make changes.`);
  const withClient = (p) => p.status === 'proposed' && !!p.sharedAt;
  const requestsOf = (campaignId) => where('requests', (r) => r.campaignId === campaignId).sort((a, b) => (a.at < b.at ? 1 : -1));
  const setStatus = (c, status, extra = {}) => store.put('campaigns', { ...c, status, ...extra, updatedAt: stamp() });

  function campaignRow(c, proposals, clients, requests) {
    const own = proposals.filter((p) => p.campaignId === c.id && p.status !== 'rejected');
    return { id: c.id, code: c.code, name: c.name, clientId: c.clientId, client: clients.get(c.clientId)?.name ?? 'Unknown', start: c.start, end: c.end, status: c.status,
      listed: own.length, approved: own.filter((p) => p.status === 'approved').length, sentAt: c.sentAt ?? null,
      waiting: own.filter(withClient).length, requests: requests.filter((r) => r.campaignId === c.id && r.status === 'open').length };
  }
  const clientMap = () => new Map(store.all('clients').map((c) => [c.id, c]));
  const campaignRows = () => {
    const proposals = store.all('proposals'), clients = clientMap(), requests = store.all('requests');
    return store.all('campaigns').map((c) => campaignRow(c, proposals, clients, requests)).sort(byStartDesc);
  };
  function resultsBy(rows, influencers) {
    const ids = [...new Set(rows.map((r) => r.influencerId))];
    return ids.map((id) => ({ influencerId: id, name: influencers.get(id)?.name ?? 'Removed', ...sum(rows.filter((r) => r.influencerId === id)) })).sort((a, b) => b.reach - a.reach);
  }
  const influencerMap = () => new Map(store.all('influencers').map((i) => [i.id, i]));

  function campaignDetail(id) {
    const c = need('campaigns', id, 'Campaign'), people = influencerMap(), rows = where('results', (r) => r.campaignId === id);
    return {
      campaign: { ...c, client: store.get('clients', c.clientId)?.name ?? 'Unknown' },
      proposals: listOf(id).map((p) => { const i = people.get(p.influencerId); return { ...p, influencer: { id: i.id, name: i.name, city: i.city, niches: i.niches, profiles: i.profiles } }; }),
      results: rows.map((r) => ({ ...r, name: people.get(r.influencerId)?.name ?? 'Removed' })).sort((a, b) => (a.date < b.date ? 1 : -1)),
      totals: sum(rows), byInfluencer: resultsBy(rows, people), requests: requestsOf(id),
      activity: where('activity', (a) => a.campaignId === id).sort((a, b) => (a.at < b.at ? 1 : -1)),
    };
  }

  /* ---------- what a client may see: built field by field, never by copying a record ---------- */
  const shared = (c, user) => c && c.clientId === user.clientId && !!c.firstSentAt;
  function clientCard(c, results, proposals, people) {
    const own = proposals.filter((p) => p.campaignId === c.id && p.sharedAt);
    return { id: c.id, name: c.name, objective: c.objective, start: c.start, end: c.end, status: c.status, platforms: c.platforms,
      waiting: ['in_review', 'live'].includes(c.status) ? own.filter(withClient).length : 0,
      people: own.filter((p) => p.status !== 'rejected').map((p) => people.get(p.influencerId).name),
      influencers: own.filter((p) => p.status === 'approved').length, totals: sum(results.filter((r) => r.campaignId === c.id)) };
  }
  function clientDetail(user, id) {
    const c = store.get('campaigns', id);
    if (!shared(c, user)) fail(404, 'Campaign not found.');
    const people = influencerMap(), rows = where('results', (r) => r.campaignId === id), proposals = listOf(id).filter((p) => p.sharedAt);
    return {
      campaign: { ...clientCard(c, rows, proposals, people), brief: c.brief, deliverables: c.deliverables },
      proposals: proposals.map((p) => { const i = people.get(p.influencerId); return {
        id: p.id, name: i.name, city: i.city, niches: i.niches, profiles: i.profiles, start: p.start, end: p.end,
        deliverables: p.deliverables, pitch: p.pitch, status: p.status, comment: p.comment, decidedAt: p.decidedAt,
        canChange: c.status === 'in_review' && p.sharedAt === c.sentAt, totals: sum(rows.filter((r) => r.influencerId === p.influencerId)) }; }),
      // A match the team has not sent yet stays "open" here, so nobody is revealed early.
      requests: requestsOf(id).map((r) => { const p = proposals.find((x) => x.id === r.proposalId); return { id: r.id, who: r.who, note: r.note, reply: r.reply, at: r.at, status: p ? p.status : r.status === 'matched' ? 'open' : r.status, creator: p ? people.get(p.influencerId).name : null }; }),
      results: rows.map((r) => ({ name: people.get(r.influencerId)?.name ?? 'Removed', platform: r.platform, format: r.format, date: r.date, url: r.url, reach: r.reach, impressions: r.impressions, engagements: r.engagements, clicks: r.clicks })).sort((a, b) => (a.date < b.date ? 1 : -1)),
      byInfluencer: resultsBy(rows, people).map(({ influencerId, ...r }) => r),
      activity: where('activity', (a) => a.campaignId === id && a.client).map((a) => ({ at: a.at, message: a.message })).sort((a, b) => (a.at < b.at ? 1 : -1)),
    };
  }

  /* ---------- people with access ---------- */
  const userOut = (u) => ({ id: u.id, name: u.name, title: u.title ?? '', email: u.email, role: u.role, clientId: u.clientId ?? null, active: u.active, mustChange: !!u.mustChange, lastLogin: u.lastLogin ?? null });
  function readUser(b, id) {
    const role = oneOf(b.role, Object.keys(ROLES), 'Access'), email = emailOf(b.email);
    if (where('users', (u) => u.email === email && u.id !== id).length) fail(409, `${email} already has an account.`);
    const clientId = role === 'client' ? need('clients', String(b.clientId ?? ''), 'Client').id : null;
    return { name: text(b.name, 'Name', { required: true, max: 120 }), title: text(b.title, 'Job title', { max: 80 }), email, role, clientId, active: b.active !== false };
  }

  /* ---------- routes ---------- */
  const routes = [];
  const on = (method, path, guard, run) => routes.push({ method, parts: path.split('/').filter(Boolean), guard, run });

  on('GET', '/overview', team, () => {
    const rows = campaignRows(), since = new Date(+now() - 90 * 864e5).toISOString(), all = store.all('campaigns');
    const hours = (list) => (list.length ? Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10 : null);
    const names = new Map(all.map((c) => [c.id, c.name]));
    const rounds = all.flatMap((c) => c.rounds ?? []).filter((r) => r.decidedAt && r.decidedAt >= since);
    return {
      campaigns: rows.filter((c) => !['completed', 'cancelled'].includes(c.status)),
      setupHours: hours(all.filter((c) => c.firstSentAt && c.firstSentAt >= since).map((c) => (new Date(c.firstSentAt) - new Date(c.createdAt)) / 36e5)),
      approvalHours: hours(rounds.map((r) => (new Date(r.decidedAt) - new Date(r.sentAt)) / 36e5)),
      influencers: store.all('influencers').length,
      activity: store.all('activity').sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 12).map((a) => ({ ...a, campaign: names.get(a.campaignId) })),
    };
  });

  on('GET', '/influencers', team, (u, _, q) => {
    const window = q.start && q.end ? range(q) : null, results = store.all('results');
    const busy = new Map();
    if (window) {
      const names = new Map(store.all('campaigns').filter((c) => c.status !== 'cancelled').map((c) => [c.id, c.name]));
      for (const p of store.all('proposals')) if (p.status !== 'rejected' && names.has(p.campaignId) && p.start <= window.end && p.end >= window.start) busy.set(p.influencerId, { campaign: names.get(p.campaignId), campaignId: p.campaignId, start: p.start, end: p.end });
    }
    const posts = new Map();
    for (const r of results) posts.set(r.influencerId, (posts.get(r.influencerId) ?? 0) + 1);
    return store.all('influencers').map((i) => ({ ...i, posts: posts.get(i.id) ?? 0, busy: busy.get(i.id) ?? null })).sort((a, b) => reachOf(b) - reachOf(a));
  });
  on('GET', '/influencers/:id', team, (u, _, q, id) => {
    const i = need('influencers', id, 'Influencer'), clients = clientMap();
    const results = where('results', (r) => r.influencerId === id);
    return { influencer: i, totals: sum(results), bookings: where('proposals', (p) => p.influencerId === id).map((p) => { const c = store.get('campaigns', p.campaignId);
      return { id: p.id, campaignId: c.id, campaign: c.name, client: clients.get(c.clientId)?.name, campaignStatus: c.status, status: p.status, start: p.start, end: p.end, fee: p.fee, totals: sum(results.filter((r) => r.campaignId === c.id)) }; }).sort(byStartDesc) };
  });
  on('POST', '/influencers', edit, (u, b) => saveInfluencer(readInfluencer(b)));
  on('PUT', '/influencers/:id', edit, (u, b, q, id) => { need('influencers', id, 'Influencer'); return saveInfluencer(readInfluencer(b), id); });
  on('DELETE', '/influencers/:id', edit, (u, b, q, id) => {
    const i = need('influencers', id, 'Influencer');
    if (where('proposals', (p) => p.influencerId === id).length) fail(409, `${i.name} has campaign history, so the record has to stay.`);
    store.del('influencers', id);
    return { ok: true };
  });
  on('POST', '/influencers/import', edit, (u, b) => {
    const rows = Array.isArray(b.rows) ? b.rows : [];
    if (!rows.length) fail(400, 'No rows found to import.');
    if (rows.length > 5000) fail(400, 'Import 5,000 rows at a time at most.');
    const out = { added: 0, duplicates: [], errors: [] };
    const seen = new Map();
    for (const i of store.all('influencers')) for (const p of i.profiles) seen.set(`${p.platform} ${p.handle}`, i.name);
    rows.forEach((row, n) => {
      try {
        const data = readInfluencer(row), hit = data.profiles.find((p) => seen.has(`${p.platform} ${p.handle}`));
        if (hit) { out.duplicates.push({ row: n + 2, name: data.name, existing: seen.get(`${hit.platform} ${hit.handle}`) }); return; }
        store.put('influencers', { id: newId(), createdAt: stamp(), updatedAt: stamp(), ...data });
        for (const p of data.profiles) seen.set(`${p.platform} ${p.handle}`, data.name);
        out.added++;
      } catch (e) { if (!(e instanceof ApiError)) throw e; out.errors.push({ row: n + 2, message: e.message }); }
    });
    return out;
  });

  on('GET', '/campaigns', team, () => campaignRows());
  on('GET', '/campaigns/:id', team, (u, b, q, id) => campaignDetail(id));
  on('POST', '/campaigns', edit, (u, b) => {
    const data = readCampaign(b), last = Math.max(0, ...store.all('campaigns').map((c) => Number(c.code.slice(3)) || 0));
    const c = store.put('campaigns', { id: newId(), code: `IC-${String(last + 1).padStart(4, '0')}`, ...data, status: 'draft', ownerId: u.id, owner: u.name, createdAt: stamp(), updatedAt: stamp(), rounds: [] });
    log(c.id, u, 'Campaign created');
    return c;
  });
  on('PUT', '/campaigns/:id', edit, (u, b, q, id) => {
    const c = need('campaigns', id, 'Campaign'), data = readCampaign(b);
    if (['completed', 'cancelled'].includes(c.status)) fail(409, `This campaign is ${STATUS[c.status].toLowerCase()} and can no longer be edited.`);
    if (data.clientId !== c.clientId && c.firstSentAt) fail(409, 'The client cannot change once a list has been shared.');
    if (data.start !== c.start || data.end !== c.end) {
      if (listOf(id).some(withClient)) fail(409, 'The client is reviewing these dates. Wait for their decision, or take the list back first.');
      for (const p of listOf(id).filter((x) => x.status !== 'rejected')) {
        const i = store.get('influencers', p.influencerId), whole = p.start === c.start && p.end === c.end;
        const next = whole ? { start: data.start, end: data.end } : p;
        if (next.start < data.start || next.end > data.end) fail(409, `${i.name} is booked ${p.start} to ${p.end}, outside the new dates. Change that booking first.`);
        mustBeFree(i, next.start, next.end, p.id);
        if (whole) store.put('proposals', { ...p, ...next });
      }
      log(id, u, `Dates moved to ${data.start} to ${data.end}`, !!c.firstSentAt);
    }
    return store.put('campaigns', { ...c, ...data, updatedAt: stamp() });
  });

  const readBooking = (b, c, i) => {
    const today = stamp().slice(0, 10), first = c.status === 'live' && today > c.start && today <= c.end ? today : c.start;
    const r = range({ start: b.start || first, end: b.end || c.end });
    if (r.start < c.start || r.end > c.end) fail(400, `The booking must fall within the campaign dates, ${c.start} to ${c.end}.`);
    return { ...r, deliverables: text(b.deliverables, 'Deliverables', { max: 500 }), pitch: text(b.pitch, 'Why this creator', { max: 1000 }), fee: count(b.fee ?? i.rate, 'Fee') };
  };
  on('POST', '/campaigns/:id/proposals', edit, (u, b, q, id) => {
    const c = need('campaigns', id, 'Campaign'); openList(c);
    const i = need('influencers', String(b.influencerId ?? ''), 'Influencer'), data = readBooking(b, c, i);
    if (listOf(id).some((p) => p.influencerId === i.id && p.status !== 'rejected')) fail(409, `${i.name} is already on this list.`);
    mustBeFree(i, data.start, data.end);
    const asked = b.requestId ? need('requests', String(b.requestId), 'Request') : null;
    if (asked && (asked.campaignId !== id || asked.status !== 'open')) fail(409, 'That request has already been answered.');
    const p = store.put('proposals', { id: newId(), campaignId: id, influencerId: i.id, ...data, status: 'proposed', sharedAt: null, comment: '', decidedAt: null, createdAt: stamp() });
    if (asked) store.put('requests', { ...asked, status: 'matched', proposalId: p.id });
    log(id, u, `${i.name} added to the list`);
    return p;
  });
  on('PUT', '/proposals/:id', edit, (u, b, q, id) => {
    const p = need('proposals', id, 'Booking'), c = need('campaigns', p.campaignId, 'Campaign'); openList(c);
    if (p.status !== 'proposed') fail(409, 'The client has already decided on this creator. Remove them and add them again to change the booking.');
    if (p.sharedAt) fail(409, 'The client is deciding on this creator. Remove them and add them again to change the booking.');
    const i = need('influencers', p.influencerId, 'Influencer'), data = readBooking(b, c, i);
    mustBeFree(i, data.start, data.end, id);
    return store.put('proposals', { ...p, ...data });
  });
  on('DELETE', '/proposals/:id', edit, (u, b, q, id) => {
    const p = need('proposals', id, 'Booking'), c = need('campaigns', p.campaignId, 'Campaign'); openList(c);
    if (p.status === 'rejected') fail(409, 'A declined creator stays on record. They no longer hold a booking.');
    if (c.status === 'live' && p.status === 'approved') fail(409, 'This creator is approved and the campaign is running, so they stay on the list.');
    store.del('proposals', id);
    for (const r of requestsOf(c.id)) if (r.proposalId === id) store.put('requests', { ...r, status: 'open', proposalId: null });
    log(c.id, u, `${store.get('influencers', p.influencerId).name} removed from the list`, !!p.sharedAt);
    return { ok: true };
  });

  on('POST', '/campaigns/:id/send', edit, (u, b, q, id) => {
    const c = need('campaigns', id, 'Campaign'); openList(c);
    const list = listOf(id), pending = list.filter((p) => p.status === 'proposed' && !p.sharedAt), live = c.status === 'live', ok = list.filter((p) => p.status === 'approved');
    if (!pending.length && !ok.length) fail(400, 'Add at least one creator before sending the list.');
    if (live && !pending.length) fail(400, 'There is no one new to send.');
    if (!pending.length) { log(id, u, 'List confirmed with the creators already approved', true); return setStatus(c, 'approved'); }
    const at = stamp();
    pending.forEach((p) => store.put('proposals', { ...p, sharedAt: at }));
    log(id, u, `${pending.length} ${pending.length === 1 ? 'creator' : 'creators'} sent for review`, true);
    const rounds = c.rounds ?? [], waiting = rounds.some((r) => !r.decidedAt);
    return setStatus(c, live ? 'live' : 'in_review', { sentAt: at, firstSentAt: c.firstSentAt ?? at, rounds: waiting ? rounds : [...rounds, { sentAt: at, decidedAt: null }] });
  });
  on('POST', '/campaigns/:id/reopen', edit, (u, b, q, id) => {
    const c = need('campaigns', id, 'Campaign');
    if (!['in_review', 'approved'].includes(c.status)) fail(409, 'Only a list that is with the client or approved can be reopened.');
    listOf(id).filter((p) => p.status === 'proposed').forEach((p) => store.put('proposals', { ...p, sharedAt: null }));
    log(id, u, 'List reopened for changes', true);
    return setStatus(c, 'changes', { rounds: (c.rounds ?? []).filter((r) => r.decidedAt) });
  });
  const step = (name, from, to, message) => on('POST', `/campaigns/:id/${name}`, edit, (u, b, q, id) => {
    const c = need('campaigns', id, 'Campaign');
    if (!from.includes(c.status)) fail(409, `A campaign that is "${STATUS[c.status]}" cannot move to "${STATUS[to]}".`);
    const undecided = listOf(id).filter((p) => p.status === 'proposed');
    if (to === 'completed' && undecided.length) fail(409, `${undecided.length === 1 ? 'One creator has' : `${undecided.length} creators have`} no client decision yet. Wait for it, or remove them first.`);
    if (['completed', 'cancelled'].includes(to)) for (const r of requestsOf(id)) if (r.status === 'open') store.put('requests', { ...r, status: 'closed' });
    log(id, u, message, !!c.firstSentAt);
    return setStatus(c, to);
  });
  step('start', ['approved'], 'live', 'Campaign went live');
  step('complete', ['live'], 'completed', 'Campaign completed');
  step('cancel', ['draft', 'in_review', 'changes', 'approved', 'live'], 'cancelled', 'Campaign cancelled, bookings released');

  on('POST', '/requests/:id/decline', edit, (u, b, q, id) => {
    const r = need('requests', id, 'Request');
    if (r.status !== 'open') fail(409, 'That request has already been answered.');
    log(r.campaignId, u, `Request for ${r.who} answered: not possible`, true);
    return store.put('requests', { ...r, status: 'declined', reply: text(b.reply, 'Reply', { max: 500 }) });
  });

  const readResult = (b, c) => {
    if (!['live', 'completed'].includes(c.status)) fail(409, 'Results can be added once the campaign is live.');
    if (!listOf(c.id).some((p) => p.influencerId === b.influencerId && p.status === 'approved')) fail(400, 'Pick a creator who was approved for this campaign.');
    return { influencerId: b.influencerId, platform: oneOf(b.platform, PLATFORMS, 'Platform'), format: oneOf(b.format, FORMATS, 'Format'), date: day(b.date, 'Date posted'), url: link(b.url),
      reach: count(b.reach, 'Reach'), impressions: count(b.impressions, 'Impressions'), engagements: count(b.engagements, 'Engagements'), clicks: count(b.clicks, 'Clicks') };
  };
  on('POST', '/campaigns/:id/results', edit, (u, b, q, id) => store.put('results', { id: newId(), campaignId: id, ...readResult(b, need('campaigns', id, 'Campaign')), createdAt: stamp() }));
  on('PUT', '/results/:id', edit, (u, b, q, id) => { const r = need('results', id, 'Result'); return store.put('results', { ...r, ...readResult(b, need('campaigns', r.campaignId, 'Campaign')) }); });
  on('DELETE', '/results/:id', edit, (u, b, q, id) => { need('results', id, 'Result'); store.del('results', id); return { ok: true }; });

  on('GET', '/calendar', team, (u, b, q) => {
    const { start, end } = range(q), campaigns = new Map(store.all('campaigns').map((c) => [c.id, c])), people = influencerMap(), rows = new Map();
    for (const p of store.all('proposals')) {
      const c = campaigns.get(p.campaignId);
      if (p.status === 'rejected' || c.status === 'cancelled' || p.start > end || p.end < start) continue;
      if (!rows.has(p.influencerId)) rows.set(p.influencerId, { id: p.influencerId, name: people.get(p.influencerId).name, bookings: [] });
      rows.get(p.influencerId).bookings.push({ campaignId: c.id, campaign: c.name, start: p.start, end: p.end, status: p.status });
    }
    return [...rows.values()].sort((a, b2) => a.name.localeCompare(b2.name));
  });

  const readClient = (b, id) => {
    const name = text(b.name, 'Client name', { required: true, max: 120 });
    if (where('clients', (c) => c.name.toLowerCase() === name.toLowerCase() && c.id !== id).length) fail(409, `${name} is already a client.`);
    return { name, industry: text(b.industry, 'Industry', { max: 80 }), contact: text(b.contact, 'Main contact', { max: 120 }), email: text(b.email, 'Email') };
  };
  on('GET', '/clients', team, () => {
    const campaigns = store.all('campaigns'), users = store.all('users');
    return store.all('clients').map((c) => ({ ...c, campaigns: campaigns.filter((x) => x.clientId === c.id).length, active: campaigns.filter((x) => x.clientId === c.id && !['completed', 'cancelled'].includes(x.status)).length, logins: users.filter((x) => x.clientId === c.id && x.active).length })).sort((a, b) => a.name.localeCompare(b.name));
  });
  on('POST', '/clients', edit, (u, b) => store.put('clients', { id: newId(), createdAt: stamp(), ...readClient(b) }));
  on('PUT', '/clients/:id', edit, (u, b, q, id) => store.put('clients', { ...need('clients', id, 'Client'), ...readClient(b, id) }));

  on('GET', '/users', admin, () => store.all('users').map(userOut).sort((a, b) => a.name.localeCompare(b.name)));
  on('PUT', '/users/:id', admin, (u, b, q, id) => {
    const old = need('users', id, 'Person'), data = readUser(b, id);
    const stillAdmin = data.role === 'admin' && data.active;
    if (!stillAdmin && !where('users', (x) => x.id !== id && x.role === 'admin' && x.active).length) fail(409, 'At least one active admin is needed.');
    return userOut(store.put('users', { ...old, ...data }));
  });

  on('GET', '/client/home', clientOnly, (u) => {
    const results = store.all('results'), proposals = store.all('proposals'), people = influencerMap();
    const list = store.all('campaigns').filter((c) => shared(c, u)).sort(byStartDesc), ids = new Set(list.map((c) => c.id));
    return { client: store.get('clients', u.clientId).name, campaigns: list.map((c) => clientCard(c, results, proposals, people)), totals: sum(results.filter((r) => ids.has(r.campaignId))) };
  });
  on('GET', '/client/campaigns/:id', clientOnly, (u, b, q, id) => clientDetail(u, id));
  on('POST', '/client/campaigns/:id/review', clientOnly, (u, b, q, id) => {
    const c = store.get('campaigns', id);
    if (!shared(c, u)) fail(404, 'Campaign not found.');
    // Clients decide one creator at a time or several at once, and can change their mind until the whole list is decided.
    const may = listOf(id).filter((p) => (['in_review', 'live'].includes(c.status) && withClient(p)) || (c.status === 'in_review' && p.sharedAt && p.sharedAt === c.sentAt));
    const sent = Array.isArray(b.decisions) ? b.decisions : [], at = stamp(), names = { approved: [], rejected: [] };
    if (!sent.length) fail(400, 'Approve or decline at least one creator.');
    if (new Set(sent.map((d) => d?.id)).size !== sent.length || sent.some((d) => !may.some((p) => p.id === d?.id))) fail(409, 'This list changed while you were reviewing it. Here is the latest version.');
    for (const d of sent) {
      const p = may.find((x) => x.id === d.id), i = store.get('influencers', p.influencerId);
      oneOf(d.decision, ['approved', 'rejected'], 'Decision');
      if (p.status === 'rejected' && d.decision === 'approved' && clashes(i.id, p.start, p.end, p.id).length) fail(409, `${i.name} has since been booked elsewhere on these dates. You can request them for another campaign.`);
      store.put('proposals', { ...p, status: d.decision, comment: text(d.comment, 'Comment', { max: 1000 }), decidedAt: at, decidedBy: u.name });
      names[d.decision].push(i.name);
    }
    log(id, u, `Client ${Object.entries(names).filter(([, n]) => n.length).map(([k, n]) => `${k === 'approved' ? 'approved' : 'declined'} ${n.join(', ')}`).join('; ')}`, true);
    const list = listOf(id);
    if (!list.some(withClient)) {
      const declined = list.some((p) => p.status === 'rejected' && p.sharedAt === c.sentAt);
      setStatus(c, c.status === 'live' ? 'live' : declined ? 'changes' : 'approved', { rounds: c.rounds.map((r) => (r.decidedAt ? r : { ...r, decidedAt: at })) });
    }
    return clientDetail(u, id);
  });
  on('POST', '/client/campaigns/:id/requests', clientOnly, (u, b, q, id) => {
    const c = store.get('campaigns', id);
    if (!shared(c, u)) fail(404, 'Campaign not found.');
    if (!['in_review', 'changes', 'approved', 'live'].includes(c.status)) fail(409, `This campaign is ${STATUS[c.status].toLowerCase()}, so creators can no longer be added.`);
    if (requestsOf(id).filter((r) => r.status === 'open').length >= 10) fail(409, 'Ten requests are already with the team. Please wait for an answer first.');
    const who = text(b.who, 'Who you would like', { required: true, max: 120 });
    store.put('requests', { id: newId(), campaignId: id, who, note: text(b.note, 'Note', { max: 500 }), status: 'open', reply: '', proposalId: null, at: stamp(), by: u.name });
    log(id, u, `Client requested ${who}`, true);
    return clientDetail(u, id);
  });

  /* Passwords are hashed before the transaction opens, so its checks and writes stay together. */
  async function withPassword(user, save) {
    admin(user);
    const password = newPassword(), hash = await hashPassword(password);
    const person = store.tx(() => { const p = save(); store.put('secrets', { id: p.id, hash }); return p; });
    onPasswordReset(person.id);
    return { user: userOut(person), password };
  }
  const addUser = (user, b) => withPassword(user, () => store.put('users', { id: newId(), createdAt: stamp(), ...readUser(b), mustChange: true }));
  const resetUser = (user, id) => withPassword(user, () => store.put('users', { ...need('users', id, 'Person'), mustChange: true }));

  return {
    userOut,
    async handle(user, method, path, { body = {}, query = {} } = {}) {
      const parts = path.split('/').filter(Boolean);
      if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'The request was not understood.');
      if (method === 'POST' && path === '/users') return addUser(user, body);
      if (method === 'POST' && parts[0] === 'users' && parts[2] === 'reset' && parts.length === 3) return resetUser(user, parts[1]);
      const fits = (r) => r.method === method && r.parts.length === parts.length && r.parts.every((p, i) => p[0] === ':' || p === parts[i]);
      // Exact paths win over ":id" ones, so /influencers/import is never read as an id.
      const r = routes.filter(fits).sort((a, b) => a.parts.filter((p) => p[0] === ':').length - b.parts.filter((p) => p[0] === ':').length)[0];
      if (!r) fail(404, 'Not found.');
      r.guard(user);
      const id = parts[r.parts.findIndex((p) => p[0] === ':')];
      return store.tx(() => r.run(user, body, query, id));
    },
  };
}
