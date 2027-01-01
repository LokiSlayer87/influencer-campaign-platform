// Client portal. It only ever asks for /client/... data, which the server limits to the signed-in brand.
import { html, $, put, api, app, actions, forms, inputs, start, render, toast, tag, figures, ranking, handle, compact, full, dates, date, when, plural, account, download, urls } from './ui.js';
import { CLIENT_STATUS } from './const.js';

const row = (c) => html`<tr><td><a href="#campaign-${c.id}">${c.name}</a><span class="soft">${c.objective}</span></td><td data-l="Status">${tag(c.status, CLIENT_STATUS)}</td><td data-l="Dates" class="nowrap">${dates(c.start, c.end)}</td><td data-l="Creators" class="num">${c.waiting ? `${c.waiting} to review` : c.influencers}</td><td data-l="Reach" class="num">${c.totals.posts ? compact(c.totals.reach) : ''}</td><td data-l="Engagement" class="num">${c.totals.posts ? `${c.totals.rate}%` : ''}</td></tr>`;
const table = (list) => html`<div class="scroll"><table class="stack"><thead><tr><th>Campaign</th><th>Status</th><th>Dates</th><th class="num">Creators</th><th class="num">Reach</th><th class="num">Engagement</th></tr></thead><tbody>${list.map(row)}</tbody></table></div>`;

async function home() {
  const { client, campaigns, totals } = await api('GET', '/client/home');
  const waiting = campaigns.filter((c) => c.waiting), past = campaigns.filter((c) => ['completed', 'cancelled'].includes(c.status)), now = campaigns.filter((c) => !past.includes(c)), ran = past.filter((c) => c.totals.posts);
  return html`<div class="top"><div><h1>${client}</h1><p class="soft">${plural(now.length, 'current campaign')}, ${past.length} past</p></div></div>
    ${waiting.map((c) => html`<div class="call"><div><h2>${plural(c.waiting, 'creator')} to review for ${c.name}</h2><p>${c.objective}. Planned for ${dates(c.start, c.end)}.</p></div><a class="btn main" href="#campaign-${c.id}">Review the list</a></div>`)}
    ${totals.posts ? figures([['Reach to date', compact(totals.reach)], ['Engagements', compact(totals.engagements)], ['Engagement rate', `${totals.rate}%`], ['Posts published', full(totals.posts)]]) : ''}
    ${campaigns.length ? '' : html`<div class="empty"><h2>Nothing shared yet</h2><p>Your campaigns appear here as soon as the team sends you a creator list.</p></div>`}
    ${now.length ? html`<section><h2>Current campaigns</h2>${table(now)}</section>` : ''}
    ${ran.length > 1 ? html`<section><h2>How past campaigns compare</h2>${ranking(ran.map((c) => ({ name: c.name, href: `#campaign-${c.id}`, ...c.totals })).sort((a, b) => b.reach - a.reach))}</section>` : ''}
    ${past.length ? html`<section><h2>Past campaigns</h2>${table(past)}</section>` : ''}`;
}

const creator = (p, choose) => html`<li class="creator"><div><h3>${p.name}</h3><p class="soft">${[p.city, p.niches.join(', ')].filter(Boolean).join(' · ')}</p></div>
  <ul class="handles">${p.profiles.map((x) => html`<li><span>${handle(x)} <small class="soft">${x.platform}</small></span><span class="nowrap">${compact(x.followers)}${x.engagement ? `, ${x.engagement}% eng.` : ''}</span></li>`)}</ul>
  ${p.pitch ? html`<p>${p.pitch}</p>` : ''}<p class="small soft">${[p.deliverables, dates(p.start, p.end)].filter(Boolean).join('. ')}</p>
  ${choose ? html`<div class="choice"><div class="seg" role="radiogroup" aria-label="Your decision on ${p.name}"><label><input type="radio" id="ok-${p.id}" name="d-${p.id}" value="approved" data-input="tally">Approve</label><label><input type="radio" id="no-${p.id}" name="d-${p.id}" value="rejected" data-input="tally">Decline</label></div><label>Comment <small>Optional. A reason helps the team find a better fit.</small><input id="c-${p.id}" name="c-${p.id}" maxlength="1000"></label></div>` : p.comment ? html`<p class="quote">You said: ${p.comment}</p>` : ''}</li>`;

let current;
async function campaign(id) {
  const d = (current = await api('GET', `/client/campaigns/${id}`)), c = d.campaign, by = (s) => d.proposals.filter((p) => p.status === s), pending = c.status === 'in_review' ? by('proposed') : [], yes = by('approved'), no = by('rejected');
  return html`<div class="top"><div><a href="#home" class="small">All campaigns</a><h1>${c.name}</h1><p>${tag(c.status, CLIENT_STATUS)} <span class="soft">${dates(c.start, c.end)}${c.platforms.length ? `, on ${c.platforms.join(' and ')}` : ''}</span></p></div>${d.results.length ? html`<button data-act="csv">Download results</button>` : ''}</div>
    ${['changes', 'draft'].includes(c.status) ? html`<p class="note">The team is updating this list. You will see new creators here once it is ready.</p>` : ''}
    ${pending.length ? html`<form data-form="review" data-id="${c.id}"><section><div class="head"><h2>${plural(pending.length, 'creator')} to review</h2><button type="button" class="plain" data-act="all">Approve all</button></div><ul class="creators">${pending.map((p) => creator(p, true))}</ul><p class="err" role="alert"></p><div class="send"><span id="tally">Nothing decided yet</span><button class="main">Send review</button></div></section></form>` : ''}
    ${d.results.length ? html`<section><h2>Results</h2>${figures([['Reach', compact(c.totals.reach)], ['Impressions', compact(c.totals.impressions)], ['Engagements', compact(c.totals.engagements)], ['Engagement rate', `${c.totals.rate}%`], ['Link clicks', compact(c.totals.clicks)]])}${ranking(d.byInfluencer)}</section>
    <section><h2>Posts</h2><div class="scroll"><table class="stack"><thead><tr><th>Creator</th><th>Format</th><th>Posted</th><th class="num">Reach</th><th class="num">Engagements</th><th class="num">Clicks</th><th>Link</th></tr></thead><tbody>${d.results.map((r) => html`<tr><td><b>${r.name}</b></td><td data-l="Format">${r.platform} ${r.format}</td><td data-l="Posted" class="nowrap">${date(r.date)}</td><td data-l="Reach" class="num">${full(r.reach)}</td><td data-l="Engagements" class="num">${full(r.engagements)}</td><td data-l="Clicks" class="num">${full(r.clicks)}</td><td data-l="Link">${r.url ? html`<a href="${r.url}" target="_blank" rel="noopener noreferrer">View post</a>` : html`<span class="soft">None</span>`}</td></tr>`)}</tbody></table></div></section>` : c.status === 'live' ? html`<p class="note">Results appear here as posts go out.</p>` : ''}
    ${yes.length ? html`<section><h2>Approved creators</h2><ul class="creators">${yes.map((p) => creator(p))}</ul></section>` : ''}
    <div class="two"><section><h2>About this campaign</h2><dl class="facts">${[['Objective', c.objective], ['Brief', c.brief], ['Deliverables', c.deliverables]].filter((x) => x[1]).map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
    ${no.length ? html`<h3>Declined</h3><ul class="log">${no.map((p) => html`<li>${p.name}${p.comment ? html`<small>${p.comment}</small>` : ''}</li>`)}</ul>` : ''}</section>
    <section><h2>Timeline</h2><ul class="log">${d.activity.map((a) => html`<li>${a.message}<small>${when(a.at)}</small></li>`)}</ul></section></div>`;
}
inputs.tally = () => { const n = document.querySelectorAll('.seg input:checked').length, all = document.querySelectorAll('.seg').length, no = document.querySelectorAll('.seg input[value=rejected]:checked').length; $('#tally').textContent = `${n} of ${all} decided${no ? `, ${no} declined` : ''}`; };
actions.all = () => { document.querySelectorAll('.seg').forEach((s) => { if (!$('input:checked', s)) $('input', s).checked = true; }); inputs.tally(); };
forms.review = async (b, f) => {
  const pending = current.proposals.filter((p) => p.status === 'proposed'), missing = pending.find((p) => !b[`d-${p.id}`]);
  if (missing) { $(`#ok-${missing.id}`).focus(); throw new Error(`Approve or decline ${missing.name} before sending your review.`); }
  await api('POST', `/client/campaigns/${f.dataset.id}/review`, { decisions: pending.map((p) => ({ id: p.id, decision: b[`d-${p.id}`], comment: b[`c-${p.id}`] })) });
  scrollTo(0, 0); toast('Review sent. Thank you.'); await render();
};
actions.csv = () => download(`${current.campaign.name} results.csv`, [['Creator', 'Platform', 'Format', 'Posted', 'Reach', 'Impressions', 'Engagements', 'Clicks', 'Link'], ...current.results.map((r) => [r.name, r.platform, r.format, r.date, r.reach, r.impressions, r.engagements, r.clicks, r.url])]);

export const clientPortal = {
  home: 'home', label: 'Client', pages: { home: { show: home }, campaign: { show: campaign, under: 'home' } },
  door: { portal: 'client', line: 'Your creators, your call.', about: 'Review the creators proposed for your campaigns and see what each campaign delivered.', title: 'Client portal', help: 'Sign in with the account your agency set up for you.', other: 'Part of the agency team?', href: urls.team, link: 'Team sign-in' },
  shell: () => html`<div class="portal"><header class="bar-top"><a class="mark" href="#home">Influencer Campaign Platform</a>${account()}</header><main></main></div>`,
};
if (!globalThis.DEMO) start(clientPortal);
