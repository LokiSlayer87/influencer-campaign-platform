// Client portal: campaign cards, a campaign window that opens over them, and creator profiles over that.
// It only ever asks for /client/... data, which the server limits to the signed-in brand.
import { html, $, api, app, actions, forms, start, render, toast, openDialog, closeDialog, confirmThen, tag, figures, ranking, handle, compact, full, dates, date, when, plural, isoDay, daysBetween, account, download, urls } from './ui.js';
import { CLIENT_STATUS } from './const.js';

/* ---------- pieces ---------- */
const TONES = ['#ffd8a8', '#c9d6ff', '#ffc9de', '#bfeee2', '#e5d4ff', '#fff0a3'];
const tone = (name) => TONES[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % TONES.length];
const face = (name, big) => html`<span class="face ${big ? 'big' : ''}" style="background:${tone(name)}" aria-hidden="true">${name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('')}</span>`;
const PAST = ['completed', 'cancelled'], ASKING = ['in_review', 'changes', 'approved', 'live'];
const today = () => isoDay(new Date());
const timing = (c) => {
  if (c.status === 'completed') return `Ended ${date(c.end)}`;
  if (c.status === 'cancelled') return 'Cancelled';
  const now = today(), away = daysBetween(now, c.start);
  if (away > 0) return away === 1 ? 'Starts tomorrow' : `Starts in ${away} days`;
  return now > c.end ? `Ended ${date(c.end)}` : `Day ${1 - away} of ${daysBetween(c.start, c.end) + 1}`;
};
const elapsed = (c) => Math.max(0, Math.min(100, (daysBetween(c.start, today()) / Math.max(1, daysBetween(c.start, c.end))) * 100));
const outcome = (c) => (c.waiting ? html`<b class="todo">${c.waiting} to review</b>` : c.totals.posts ? html`<b>${compact(c.totals.reach)} reach</b>` : html`<span class="soft">${plural(c.influencers, 'creator')}</span>`);
const card = (c) => html`<li><a class="tile" href="#campaign-${c.id}"><span class="cover" style="background:${tone(c.name)}">${tag(c.status, CLIENT_STATUS)}<strong>${c.name}</strong></span>
  <span class="under"><span>${timing(c)}<small class="soft">${dates(c.start, c.end)}</small></span>${c.status === 'live' ? html`<span class="meter"><i style="width:${elapsed(c)}%"></i></span>` : ''}
  <span class="foot"><span class="faces">${c.people.slice(0, 4).map((n) => face(n))}${c.people.length > 4 ? html`<span class="face more">+${c.people.length - 4}</span>` : ''}</span>${outcome(c)}</span></span></a></li>`;
const cards = (list) => html`<ul class="tiles">${list.map(card)}</ul>`;
const group = (title, list, more) => (list.length ? html`<section><div class="head"><h2>${title}</h2>${more ?? ''}</div>${cards(list)}</section>` : '');
const nothing = html`<div class="empty"><h2>Nothing shared yet</h2><p>Your campaigns appear here as soon as the team sends you a creator list.</p></div>`;

/* ---------- the three pages ---------- */
async function load() {
  const d = await api('GET', '/client/home'), n = d.campaigns.reduce((a, c) => a + c.waiting, 0), badge = $('#todo');
  if (badge) { badge.textContent = n || ''; badge.hidden = !n; }
  return { ...d, waiting: d.campaigns.filter((c) => c.waiting), live: d.campaigns.filter((c) => c.status === 'live'), next: d.campaigns.filter((c) => !PAST.includes(c.status) && c.status !== 'live').reverse(), past: d.campaigns.filter((c) => PAST.includes(c.status)) };
}
async function home() {
  const d = await load(), n = d.waiting.reduce((a, c) => a + c.waiting, 0);
  return html`<div class="hello">${face(d.client, true)}<div><h1>${d.client}</h1><p class="soft">Hello ${app.user.name.split(' ')[0]}. ${n ? 'The agency needs a few decisions from you.' : 'You are all caught up.'}</p></div></div>
    ${d.campaigns.length ? '' : nothing}
    ${n ? html`<section class="need"><h2>${plural(n, 'creator')} waiting for you</h2><ul>${d.waiting.map((c) => html`<li><a href="#campaign-${c.id}"><span><b>${c.name}</b><small>${timing(c)}</small></span><span class="btn main">Review ${c.waiting}</span></a></li>`)}</ul></section>` : ''}
    ${group('Current campaigns', [...d.live, ...d.next])}${group('Recently finished', d.past.slice(0, 3), d.past.length > 3 ? html`<button class="plain" data-act="filter" data-k="past">See all ${d.past.length}</button>` : '')}`;
}
const FILTERS = [['all', 'All', () => true], ['review', 'To review', (c) => c.waiting], ['live', 'Running', (c) => c.status === 'live'], ['next', 'Coming up', (c) => !PAST.includes(c.status) && c.status !== 'live'], ['past', 'Past', (c) => PAST.includes(c.status)]];
let filter = 'all';
async function campaigns() {
  const d = await load(), [, , test] = FILTERS.find(([k]) => k === filter), list = d.campaigns.filter(test);
  return html`<div class="top"><div><h1>Campaigns</h1></div></div>${d.campaigns.length ? html`<div class="chips" role="group" aria-label="Show">${FILTERS.map(([k, label, t]) => html`<button data-act="filter" data-k="${k}" aria-pressed="${String(k === filter)}">${label} <span>${d.campaigns.filter(t).length}</span></button>`)}</div>${list.length ? cards(list) : html`<div class="empty"><p>No campaigns here right now.</p></div>`}` : nothing}`;
}
actions.filter = async ({ k }) => { filter = k; if (location.hash === '#campaigns') await render(); else location.hash = 'campaigns'; };
async function results() {
  const d = await load(), ran = d.campaigns.filter((c) => c.totals.posts).sort((a, b) => b.totals.reach - a.totals.reach);
  return html`<div class="top"><div><h1>Results</h1><p class="soft">${ran.length ? `Across ${plural(ran.length, 'campaign')}` : 'Numbers appear here as posts go out.'}</p></div></div>
    ${ran.length ? html`${figures([['Reach', compact(d.totals.reach)], ['Engagements', compact(d.totals.engagements)], ['Engagement rate', `${d.totals.rate}%`], ['Posts', full(d.totals.posts)]])}<section><h2>Reach by campaign</h2>${ranking(ran.map((c) => ({ name: c.name, href: `#campaign-${c.id}`, ...c.totals })))}</section>` : ''}`;
}

/* ---------- campaign window ---------- */
let current, back = 'home', view = {};
const pending = () => current.proposals.filter((p) => p.status === 'proposed' && ['in_review', 'live'].includes(current.campaign.status));
const main = (p) => p.profiles.reduce((a, b) => (b.followers > a.followers ? b : a));
const who = (p) => html`<button class="person" data-act="profile" data-id="${p.id}">${face(p.name)}<span><b>${p.name}</b><small class="soft">${[p.city, p.niches.join(', ')].filter(Boolean).join(' · ')}</small></span></button>`;
const choose = (p) => html`<div class="choice"><button data-act="decline" data-id="${p.id}">Decline</button><button class="main" data-act="approve" data-id="${p.id}">Approve</button></div>`;
const toReview = (p) => { const m = main(p); return html`<li class="creator">${who(p)}<p class="stats"><span><b>${compact(m.followers)}</b> followers</span>${m.engagement ? html`<span><b>${m.engagement}%</b> engagement</span>` : ''}</p>${p.pitch ? html`<p>${p.pitch}</p>` : ''}${choose(p)}</li>`; };
const decided = (p) => html`<li>${who(p)}<span class="side">${p.totals.posts ? html`<span><b>${compact(p.totals.reach)}</b> reach</span>` : ''}${p.canChange ? html`<button class="plain small" data-act="${p.status === 'approved' ? 'decline' : 'approve'}" data-id="${p.id}">Change to ${p.status === 'approved' ? 'declined' : 'approved'}</button>` : ''}</span></li>`;
const ASKED = { open: 'With the team', proposed: 'Ready for your decision', approved: 'Approved', rejected: 'You declined', declined: 'Not possible', closed: 'Closed' };

function creatorsTab(d) {
  const c = d.campaign, wait = pending(), by = (s) => d.proposals.filter((p) => p.status === s), yes = by('approved'), no = by('rejected'), ask = ASKING.includes(c.status);
  return html`${c.status === 'changes' ? html`<p class="note">The team is updating this list. New creators appear here once they are ready.</p>` : ''}
    ${wait.length ? html`<section><div class="head"><h2>${plural(wait.length, 'creator')} to review</h2>${wait.length > 1 ? html`<button class="plain" data-act="approve-all">Approve all</button>` : ''}</div><ul class="creators">${wait.map(toReview)}</ul></section>` : ''}
    ${yes.length ? html`<section><h2>Approved</h2><ul class="roster">${yes.map(decided)}</ul></section>` : ''}
    ${ask || d.requests.length ? html`<section class="ask"><div class="head"><h2>Want someone else?</h2>${ask ? html`<button data-act="request">Request a creator</button>` : ''}</div>${d.requests.length ? html`<ul class="roster">${d.requests.map((r) => html`<li><span class="asked"><b>${r.who}</b><small class="soft">${r.creator && r.creator !== r.who ? `The team proposed ${r.creator}` : r.reply || r.note}</small></span><span class="side">${tag(r.status === 'rejected' ? 'cancelled' : r.status, { ...ASKED, cancelled: ASKED.rejected })}</span></li>`)}</ul>` : html`<p class="soft">Name a creator, or describe the kind you have in mind. The team checks if they are free and sends them to you to approve.</p>`}</section>` : ''}
    ${no.length ? html`<section><h2>Declined</h2><ul class="roster">${no.map(decided)}</ul></section>` : ''}`;
}
const resultsTab = (d) => { const t = d.campaign.totals; return d.results.length ? html`<section><div class="head"><h2>What it delivered</h2><button data-act="csv">Download</button></div>${figures([['Reach', compact(t.reach)], ['Engagements', compact(t.engagements)], ['Engagement rate', `${t.rate}%`], ['Link clicks', compact(t.clicks)]])}</section><section><h2>By creator</h2>${ranking(d.byInfluencer)}</section>
  <section><h2>Posts</h2><ul class="roster">${d.results.map((r) => html`<li><span class="person">${face(r.name)}<span><b>${r.name}</b><small class="soft">${r.platform} ${r.format}, ${date(r.date, false)}</small></span></span><span class="side"><span><b>${compact(r.reach)}</b> reach, ${compact(r.engagements)} eng.</span>${r.url ? html`<a class="small" href="${r.url}" target="_blank" rel="noopener noreferrer">View post</a>` : ''}</span></li>`)}</ul></section>` : html`<div class="empty"><p>${d.campaign.status === 'live' ? 'Results appear here as posts go out.' : 'Results appear here once the campaign is running.'}</p></div>`; };
const briefTab = (d) => { const c = d.campaign; return html`<dl class="facts">${[['Objective', c.objective], ['Brief', c.brief], ['Deliverables', c.deliverables], ['Platforms', c.platforms.join(', ')], ['Dates', dates(c.start, c.end)]].filter((x) => x[1]).map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`; };
const activityTab = (d) => html`<ul class="log">${d.activity.map((a) => html`<li>${a.message}<small>${when(a.at)}</small></li>`)}</ul>`;
const TABS = [['creators', 'Creators', creatorsTab], ['results', 'Results', resultsTab], ['brief', 'Brief', briefTab], ['activity', 'Activity', activityTab]];

async function campaign(id) {
  const under = pages[back].show(), d = (current = await api('GET', `/client/campaigns/${id}`)), c = d.campaign, same = view.id === id && $('dialog.window');
  // Decisions redraw the window: keep the tab and the place the person was at.
  view = same ? { ...view, y: $('.win-body').scrollTop, fresh: false } : { id, y: 0, fresh: true, tab: c.status === 'completed' && d.results.length ? 'results' : 'creators' };
  return html`${await under}<dialog class="window ${view.fresh ? 'fresh' : ''}" aria-labelledby="win-title"><header style="background:${tone(c.name)}"><div class="win-top">${tag(c.status, CLIENT_STATUS)}<a class="btn" href="#${back}">Close</a></div><h1 id="win-title" tabindex="-1" autofocus>${c.name}</h1><p>${timing(c)} <span class="soft">${dates(c.start, c.end)}</span></p>
    <div class="tabs" role="group" aria-label="Campaign">${TABS.map(([k, label]) => html`<button data-act="tab" data-k="${k}" aria-pressed="${String(k === view.tab)}">${label}${k === 'creators' && pending().length ? html` <span class="count">${pending().length}</span>` : ''}</button>`)}</div></header>
    <div class="win-body">${TABS.map(([k, , show]) => html`<div class="panel" data-tab="${k}" ${k === view.tab ? '' : 'hidden'}>${show(d)}</div>`)}</div></dialog>`;
}
function openWindow() {
  const w = $('dialog.window'), leave = () => { location.hash = back; };
  w.showModal(); $('.win-body').scrollTop = view.y;
  w.addEventListener('cancel', (e) => { e.preventDefault(); leave(); });
  w.addEventListener('click', (e) => { if (e.target === w) leave(); });
}
actions.tab = ({ k }) => { view.tab = k; document.querySelectorAll('.window .panel').forEach((p) => { p.hidden = p.dataset.tab !== k; }); document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === k))); $('.win-body').scrollTop = 0; };

/* ---------- creator profile, decisions and requests ---------- */
const find = (id) => current.proposals.find((p) => p.id === id);
actions.profile = ({ id }) => {
  const p = find(id);
  openDialog(p.name, html`<div class="person">${face(p.name, true)}<span>${[p.city, p.niches.join(', ')].filter(Boolean).join(' · ')}</span></div>
    <ul class="handles">${p.profiles.map((x) => html`<li><span>${handle(x)} <small class="soft">${x.platform}</small></span><span class="nowrap"><b>${compact(x.followers)}</b>${x.engagement ? `, ${x.engagement}% engagement` : ''}</span></li>`)}</ul>
    <dl class="facts">${[['Why this creator', p.pitch], ['They will deliver', p.deliverables], ['Booked for', dates(p.start, p.end)], ['So far on this campaign', p.totals.posts ? `${plural(p.totals.posts, 'post')}, ${compact(p.totals.reach)} reach, ${p.totals.rate}% engagement` : ''], ['Your comment', p.comment]].filter((x) => x[1]).map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
    ${pending().includes(p) ? choose(p) : ''}`);
};
async function decide(decisions, message) {
  try { await api('POST', `/client/campaigns/${current.campaign.id}/review`, { decisions }); } catch (e) { if (e.status === 409) { closeDialog(); await render(); toast(e.message, true); return; } throw e; }
  closeDialog(); await render();
  toast(pending().length ? `${message}. ${pending().length} left to review.` : `${message}. The team has your decisions.`);
}
actions.approve = async ({ id }) => {
  const p = find(id), go = () => decide([{ id, decision: 'approved' }], `${p.name} approved`), last = pending().length === 1 && pending()[0] === p;
  // The last answer hands the list back to the team, so it gets a second look.
  if (last || current.campaign.status === 'live') confirmThen(`Approve ${p.name}?`, last ? 'This is your last decision. The team takes it from here.' : 'They join the running campaign.', 'Approve', go, { cls: 'main', no: 'Not yet' }); else await go();
};
actions['approve-all'] = () => { const all = pending(); confirmThen(`Approve all ${all.length}?`, `${all.map((p) => p.name).join(', ')}. The team takes it from here.`, 'Approve all', () => decide(all.map((p) => ({ id: p.id, decision: 'approved' })), `${all.length} creators approved`), { cls: 'main', no: 'Not yet' }); };
actions.decline = ({ id }) => { const p = find(id); openDialog(`Decline ${p.name}?`, html`<form data-form="decline" data-id="${id}" class="stackform"><label>What is not right? <small>Optional. It helps the team find a better fit.</small><textarea id="d-why" name="comment" maxlength="1000"></textarea></label><label>Who would you like instead? <small>Optional. A name, a handle, or a kind of creator.</small><input id="d-instead" name="who" maxlength="120"></label><p class="err" role="alert"></p><div class="acts"><button class="danger">Decline</button><button type="button" data-act="close">Keep as is</button></div></form>`); };
forms.decline = async (b, f) => {
  const p = find(f.dataset.id);
  // The request goes first: if it is refused, nothing has been declined yet.
  if (b.who.trim()) { await api('POST', `/client/campaigns/${current.campaign.id}/requests`, { who: b.who, note: `Instead of ${p.name}` }); }
  await decide([{ id: p.id, decision: 'rejected', comment: b.comment }], `${p.name} declined`);
};
actions.request = () => openDialog('Request a creator', html`<form data-form="request" class="stackform"><label>Who would you like? <small>A name, a handle, or a kind of creator</small><input id="r-who" name="who" maxlength="120" required></label><label>Anything the team should know? <small>Optional</small><textarea id="r-note" name="note" maxlength="500"></textarea></label><p class="err" role="alert"></p><div class="acts"><button class="main">Send request</button></div></form>`);
forms.request = async (b) => { await api('POST', `/client/campaigns/${current.campaign.id}/requests`, b); closeDialog(); await render(); toast('Request sent to the team'); };
actions.csv = () => download(`${current.campaign.name} results.csv`, [['Creator', 'Platform', 'Format', 'Posted', 'Reach', 'Impressions', 'Engagements', 'Clicks', 'Link'], ...current.results.map((r) => [r.name, r.platform, r.format, r.date, r.reach, r.impressions, r.engagements, r.clicks, r.url])]);

const page = (name, show) => ({ show, ready: () => { back = name; } });
const pages = { home: page('home', home), campaigns: page('campaigns', campaigns), results: page('results', results), campaign: { show: campaign, ready: openWindow, get under() { return back; } } };
const ICONS = { home: 'M3 11l9-8 9 8v10h-6v-6H9v6H3z', campaigns: 'M3 4h8v8H3zM13 4h8v8h-8zM3 14h8v6H3zM13 14h8v6h-8z', results: 'M4 20V11h4v9zM10 20V4h4v16zM16 20v-6h4v6z' };
export const clientPortal = {
  home: 'home', pages, keepScroll: () => !!$('dialog.window') || location.hash.startsWith('#campaign-'),
  door: { portal: 'client', line: 'Your creators, your call.', about: 'Review the creators proposed for your campaigns and see what each campaign delivered.', title: 'Client portal', help: 'Sign in with the account your agency set up for you.', other: 'Part of the agency team?', href: urls.team, link: 'Team sign-in' },
  shell: () => html`<div class="shell portal"><header class="rail"><a class="mark" href="#home">Influencer Campaign Platform</a><nav aria-label="Main">${[['home', 'Home'], ['campaigns', 'Campaigns'], ['results', 'Results']].map(([k, v]) => html`<a href="#${k}"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="${ICONS[k]}"/></svg>${v}${k === 'home' ? html`<span class="count" id="todo" hidden></span>` : ''}</a>`)}</nav>${account()}</header><main></main></div>`,
};
if (!globalThis.DEMO) start(clientPortal);
