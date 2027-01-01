// Invented people, brands and numbers, for trying the platform out. The campaigns are created through the
// real rules with the clock wound back, so the sample data can never break them.
import { createCore } from './core.js';

export const SAMPLE_LOGINS = [
  { key: 'admin', title: 'CEO', access: 'Admin', email: 'admin@sample.test', password: 'sample-admin-1', role: 'admin', name: 'Aditi Rao' },
  { key: 'editor', title: 'Campaign Manager', access: 'Editor', email: 'editor@sample.test', password: 'sample-editor-1', role: 'editor', name: 'Rohan Mehta' },
  { key: 'viewer', title: 'Intern', access: 'Read only', email: 'viewer@sample.test', password: 'sample-viewer-1', role: 'viewer', name: 'Neha Iyer' },
  { key: 'client', title: 'Marketing Head', access: 'Client', email: 'client@sample.test', password: 'sample-client-1', role: 'client', name: 'Kabir Shah', client: 0, brand: 'Tasty Bowl Restaurants' },
  { key: 'client2', title: 'Brand Manager', access: 'Client', email: 'client2@sample.test', password: 'sample-client-2', role: 'client', name: 'Tara Menon', client: 1, brand: 'Holiday Nest Hotels' },
];
// Invented brands whose names say what they sell.
const CLIENTS = [['Tasty Bowl Restaurants', 'Restaurant chain', 'Kabir Shah'], ['Holiday Nest Hotels', 'Hotels', 'Tara Menon'], ['Denim Street Jeans', 'Fashion', 'Ira Bose'], ['Daily Glow Skincare', 'Skincare', 'Anand Pillai'], ['Zip Electric Scooters', 'Electric scooters', 'Divya Nair']];
const PEOPLE = [
  ['Meera Krishnan', 'Bengaluru', 'Food,Lifestyle', 'meera.eats', 412000, 3.9, 85000], ['Arjun Sethi', 'Mumbai', 'Travel,Photography', 'arjunwanders', 688000, 2.8, 140000],
  ['Zoya Farooqui', 'Hyderabad', 'Fashion,Beauty', 'zoyaedit', 934000, 2.4, 190000], ['Nikhil D’Souza', 'Goa', 'Food,Travel', 'nikhil.onaplate', 156000, 5.2, 42000],
  ['Ananya Hegde', 'Bengaluru', 'Beauty,Wellness', 'ananyaglows', 287000, 4.4, 68000], ['Dev Malhotra', 'Delhi', 'Tech,Auto', 'devdrives', 521000, 3.1, 110000],
  ['Ritika Sen', 'Kolkata', 'Fashion,Lifestyle', 'ritika.sen', 98000, 6.1, 28000], ['Farhan Qureshi', 'Hyderabad', 'Food', 'biryanibyfarhan', 342000, 4.8, 72000],
  ['Lavanya Reddy', 'Bengaluru', 'Travel,Lifestyle', 'lavanya.outthere', 219000, 4.1, 55000], ['Kunal Bhatt', 'Mumbai', 'Comedy,Lifestyle', 'kunalkindof', 1480000, 3.3, 320000],
  ['Ishita Varma', 'Pune', 'Beauty', 'ishita.skin', 64000, 7.2, 19000], ['Sameer Joshi', 'Mumbai', 'Tech', 'sameerunboxed', 805000, 2.6, 165000],
  ['Priyanka Das', 'Bengaluru', 'Food,Lifestyle', 'plateful.priya', 131000, 5.7, 36000], ['Vikram Nambiar', 'Kochi', 'Travel,Photography', 'vikramframes', 174000, 4.6, 47000],
  ['Aisha Khan', 'Delhi', 'Fashion', 'aishaunfolds', 563000, 2.9, 120000], ['Tanmay Kulkarni', 'Pune', 'Auto,Tech', 'torquetanmay', 248000, 4.2, 60000],
  ['Sneha Thomas', 'Chennai', 'Wellness,Lifestyle', 'slowlysneha', 89000, 6.4, 25000], ['Rahul Chawla', 'Delhi', 'Food,Comedy', 'rahulhungryhai', 712000, 3.5, 150000],
  ['Maya Fernandes', 'Goa', 'Lifestyle,Wellness', 'mayabythesea', 203000, 4.9, 52000], ['Aarav Gupta', 'Bengaluru', 'Photography,Fashion', 'aaravonfilm', 77000, 6.8, 22000],
  ['Pooja Shetty', 'Mangaluru', 'Food,Travel', 'coastalpooja', 145000, 5.5, 38000], ['Yash Oberoi', 'Mumbai', 'Fashion,Lifestyle', 'yashwears', 396000, 3.2, 88000],
  ['Diya Ramesh', 'Chennai', 'Beauty,Fashion', 'diya.daily', 318000, 3.8, 74000], ['Imran Sheikh', 'Hyderabad', 'Auto,Travel', 'imranrides', 267000, 4.0, 62000],
  ['Gaurav Pawar', 'Nagpur', 'Auto,Tech', 'gauravonwheels', 183000, 4.5, 46000], ['Nandini Rao', 'Bengaluru', 'Tech,Lifestyle', 'nandinitries', 241000, 4.1, 59000],
  ['Harpreet Gill', 'Chandigarh', 'Food,Travel', 'harpreeteats', 376000, 4.3, 80000], ['Leela Mathew', 'Kochi', 'Food,Lifestyle', 'leelacooks', 158000, 5.4, 41000],
];
const PITCH = { Food: 'Audience is mostly local diners who save and share restaurant posts.', Travel: 'Strong saves on stay and itinerary content, with a premium leaning audience.', Fashion: 'Styling-led content with a loyal 18 to 30 audience.', Beauty: 'Trusted for honest routines; comments read like recommendations.', Tech: 'Explains products clearly and holds attention past the first minute.', Auto: 'Ride reviews with an audience that is actively shopping.', Lifestyle: 'Warm day-in-the-life storytelling that feels native to the brand.', Photography: 'Visual quality that can be reused across owned channels.' };
// client, name, objective, start and end in days from today, niches, creators, final state
const PLAN = [
  [0, 'Weekday dinner menu', 'Fill weekday dinner tables', -176, -150, 'Food', 5, 'completed'], [1, 'Kochi hotel opening', 'Launch the new Kochi hotel', -140, -112, 'Travel,Photography', 4, 'completed'],
  [2, 'New jeans launch', 'Sell out the first batch', -120, -98, 'Fashion', 5, 'completed'], [0, 'Festive gift hampers', 'Pre-orders for the gifting season', -92, -66, 'Food,Lifestyle', 6, 'completed'],
  [3, 'Face cream launch', 'Get first-time buyers to try it', -75, -50, 'Beauty', 4, 'completed'], [1, 'Weekend staycations', 'Weekend bookings from Bengaluru', -58, -32, 'Travel,Lifestyle', 5, 'completed'],
  [4, 'Scooter test rides', 'Book test rides in four cities', -18, 12, 'Auto,Tech', 4, 'live'], [0, 'Weekend brunch launch', 'Fill tables for the new weekend brunch', -9, 16, 'Food,Lifestyle', 4, 'live'],
  [3, 'Everyday sunscreen', 'Make SPF a daily habit', 10, 34, 'Beauty,Wellness', 4, 'approved'], [0, 'New menu tasting', 'Get people talking about the new menu', 20, 44, 'Food,Lifestyle', 5, 'in_review'],
  [1, 'Long weekend getaways', 'Bookings for the next long weekend', 24, 52, 'Travel,Lifestyle', 4, 'changes'], [2, 'Jeans repair pop-up', 'Bring people to the repair pop-up', 18, 40, 'Fashion,Lifestyle', 4, 'in_review'],
  [4, 'How far can it go?', 'Show real-world scooter range', 38, 62, 'Auto,Tech', 2, 'draft'],
];
const WHY = ['Lovely content, but the audience skews outside our cities.', 'We worked together last year and would like someone new.'];

export async function seed(store, { newId, hashPassword, today = new Date() }) {
  let clock = new Date(today), n = 7;
  const rand = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const at = (days, hours = 0) => new Date(+today + days * 864e5 + hours * 36e5), iso = (days) => at(days).toISOString().slice(0, 10);
  const core = createCore(store, { now: () => clock, newId, hashPassword, newPassword: () => '' });
  const call = (user, method, path, body, query) => core.handle(user, method, path, { body, query });
  const clients = [], team = { id: 'sample', role: 'admin', name: 'Rohan Mehta' };
  clock = at(-200);
  for (const [name, industry, contact] of CLIENTS) clients.push(await call(team, 'POST', '/clients', { name, industry, contact, email: `${contact.split(' ')[0].toLowerCase()}@example.com` }));
  for (const [name, city, niches, handle, followers, engagement, rate] of PEOPLE) {
    const own = `${handle}_demo`, profiles = [{ platform: 'Instagram', handle: own, followers, engagement }];
    if (rand() > 0.5) profiles.push({ platform: 'YouTube', handle: own, followers: Math.round(followers * (0.2 + rand() * 0.5)), engagement: engagement + 0.8 });
    await call(team, 'POST', '/influencers', { name, city, niches, profiles, rate, email: `${handle.replace(/\W/g, '')}@example.com`, phone: '+91 555 010 0000', notes: '' });
  }
  for (const l of SAMPLE_LOGINS) {
    const user = store.put('users', { id: newId(), name: l.name, title: l.title, email: l.email, role: l.role, clientId: l.client == null ? null : clients[l.client].id, active: true, mustChange: false, createdAt: clock.toISOString() });
    store.put('secrets', { id: user.id, hash: await hashPassword(l.password) });
  }
  // Running campaigns have two more creators waiting for the client, and a request from the client waiting for the team.
  async function grow(c, listed, wanted, client) {
    const open = (await call(team, 'GET', '/influencers', {}, { start: iso(0), end: c.end })).filter((i) => !i.busy && !listed.some((p) => p.influencerId === i.id)), fit = open.filter((i) => i.niches.some((x) => wanted.includes(x)));
    clock = at(0, -20);
    for (const i of fit.slice(0, 2)) await call(team, 'POST', `/campaigns/${c.id}/proposals`, { influencerId: i.id, start: iso(0), deliverables: '1 Reel', fee: i.rate, pitch: PITCH[i.niches.find((x) => wanted.includes(x))] });
    await call(team, 'POST', `/campaigns/${c.id}/send`);
    clock = at(0, -4);
    const wish = open.filter((i) => !fit.slice(0, 2).includes(i) && !i.niches.includes('Beauty')).at(client.name === 'Kabir Shah' ? -1 : -2);
    await call(client, 'POST', `/client/campaigns/${c.id}/requests`, { who: wish.name, note: 'Our team follows them and thinks they would be a great fit.' });
  }
  for (const [ci, name, objective, from, to, niches, size, state] of PLAN) {
    const made = Math.min(from - 22, -6) - rand() * 2;
    clock = at(made);
    const c = await call(team, 'POST', '/campaigns', { name, clientId: clients[ci].id, objective, start: iso(from), end: iso(to), platforms: ['Instagram', 'YouTube'],
      brief: `${objective}. Creators visit or use the product first, then tell the story in their own format. Keep the brand mention in the first five seconds and tag the brand account.`, deliverables: '1 Reel and 2 Stories per creator', budget: size * (state === 'live' ? 210000 : 110000) });
    const wanted = niches.split(','), spare = PEOPLE.slice(-4).map((x) => x[0]), free = (await call(team, 'GET', '/influencers', {}, { start: c.start, end: c.end })).filter((i) => !i.busy && !(state === 'live' && spare.includes(i.name)) && i.niches.some((x) => wanted.includes(x)));
    const pick = free.sort((a, b) => wanted.indexOf(a.niches.find((x) => wanted.includes(x))) - wanted.indexOf(b.niches.find((x) => wanted.includes(x))) || rand() - 0.5).slice(0, size);
    for (const i of pick) await call(team, 'POST', `/campaigns/${c.id}/proposals`, { influencerId: i.id, deliverables: '1 Reel, 2 Stories', fee: i.rate, pitch: PITCH[i.niches.find((x) => wanted.includes(x))] ?? PITCH.Lifestyle });
    if (state === 'draft') continue;
    clock = state === 'in_review' ? at(-1 - rand() * 2) : at(made, 20 + rand() * 30);
    await call(team, 'POST', `/campaigns/${c.id}/send`);
    if (state === 'in_review') continue;
    clock = new Date(+clock + (14 + rand() * 30) * 36e5);
    const pending = store.all('proposals').filter((p) => p.campaignId === c.id), no = state === 'changes' ? 2 : 0;
    await call({ role: 'client', name: CLIENTS[ci][2], clientId: clients[ci].id }, 'POST', `/client/campaigns/${c.id}/review`, { decisions: pending.map((p, k) => ({ id: p.id, decision: k < no ? 'rejected' : 'approved', comment: k < no ? WHY[k] : '' })) });
    if (!['live', 'completed'].includes(state)) continue;
    clock = at(from);
    await call(team, 'POST', `/campaigns/${c.id}/start`);
    for (const p of pending) for (const format of ['Reel', 'Story']) {
      const posted = from + 2 + Math.floor(rand() * (Math.min(to, 0) - from - 3));
      if (state === 'live' && format === 'Reel' && rand() < 0.3) continue; // still to come
      const i = store.get('influencers', p.influencerId), base = i.profiles[0], reach = Math.round(base.followers * (format === 'Reel' ? 0.35 + rand() * 0.5 : 0.08 + rand() * 0.07));
      await call(team, 'POST', `/campaigns/${c.id}/results`, { influencerId: i.id, platform: 'Instagram', format, date: iso(posted), url: '', reach, impressions: Math.round(reach * (1.2 + rand() * 0.3)), engagements: Math.round(reach * (base.engagement / 100) * (0.9 + rand() * 0.6)), clicks: Math.round(reach * 0.004 * (1 + rand())) });
    }
    if (state === 'live') await grow(c, pending, wanted, { role: 'client', name: CLIENTS[ci][2], clientId: clients[ci].id });
    if (state === 'completed') { clock = at(to + 1); await call(team, 'POST', `/campaigns/${c.id}/complete`); }
  }
}
