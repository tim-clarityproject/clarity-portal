// Item 61 and S15/FM2, and SC6 (cycle 5, 8 Dec 2026; migration 118), in the browser, on the LOCAL STAND-IN only.
// Done means the job was done (working rule 1): each step is a person doing the real job on the real screens, then
// what they'd see checked, with Google Calendar, Zoom and the email stood in and their output captured. Invented
// names, Tim's real situations (working rule 6):
//
//   1  Alex (the owner) sets Sam's engagement to 45 minutes, with 90 minutes too, by phone on his number, in the
//      engagement's own form (picked, the number typed once)
//   2  Alex books Sam from Sam's page with Book a call: How long? offers exactly 45 and 90, Where? is By phone with
//      Sam's number already there; the call is a phone call with no Zoom, and the invite and the email say who calls
//      which number
//   3  SC6: Book a call offers a Discovery call and a group session (Calendly's event types); each books, neither
//      counts against Sam's engagement
//   4  Sam books on My coaching (390 and 1280): How long? 45 or 90, "Alex will call you on …", a 90-minute phone call
//   5  Robin, a client whose engagement is 120 minutes in person, books on My coaching: 120 minutes only, the place said
//   6  Grace books by her one-click link: 60 or 120 minutes, in person, a 120-minute call made at the place
// Pictures go to SHOTS (default ~/Downloads/clarity-phase-6a/cycle5-shots/h10-booking).
//
//   POSTGREST_BIN=… node tests/scale/stack.mjs --snapshot <seed parts 5 and 6, with 118> --port 54700 &
//   node tests/phase4/serve-build.mjs <a build against it> 4800 &
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54700 APP_URL=http://127.0.0.1:4800 node --import ./tests/scores/register.mjs tests/coach/item61-booking.mjs
// It writes to the snapshot; start the stand-in again from the snapshot to run it twice.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { sessionNotices } from '../../api/_sessionNotices.js';
import { renderEmail } from '../../src/lib/email/template.js';
import { wallClock } from '../../src/lib/time/index.js';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54700';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4800').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle5-shots/h10-booking');
mkdirSync(SHOTS, { recursive: true });
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const server = createClient(API, SERVICE, opts);
const anon = createClient(API, ANON_KEY, opts);
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const ok = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };

let pass = 0; let fail = 0;
const results = [];
const check = (name, good, said = '') => {
  results.push(`${good ? 'PASS' : 'FAIL'} ${name}`);
  if (good) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); }
};
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };

// ---------------------------------------------------------------- Google, Zoom and the email, stood in
const calls = [];
const sent = [];
let nextEvent = 1;
let nextMeeting = 7000;
async function fetcher(url, init = {}) {
  const u = String(url);
  const body = typeof init.body === 'string' && init.body.startsWith('{') ? JSON.parse(init.body) : null;
  const method = init.method || 'GET';
  calls.push({ url: u, method, body });
  const json = (j, status = 200) => ({ ok: status < 300, status, json: async () => j, text: async () => JSON.stringify(j) });
  if (u.startsWith('https://zoom.us/oauth')) return json({ access_token: 'z' });
  if (u.startsWith('https://oauth2.googleapis.com')) return json({ access_token: 'g' });
  if (u === 'https://api.zoom.us/v2/users/me/meetings') { nextMeeting += 1; return json({ id: nextMeeting, join_url: `https://zoom.us/j/${nextMeeting}` }); }
  if (u.startsWith('https://api.zoom.us/v2/meetings/')) return json({}, 204);
  if (/calendars\/primary\/events/.test(u)) return json({ ...body, id: `ev${nextEvent++}`, etag: '"1"', organizer: { email: 'alex@example.invalid' } });
  return json({}, 404);
}
const send = async (env, m) => { sent.push(m); return 'sent'; };
const ENV = { GOOGLE_CALENDAR_CLIENT_ID: 'id', GOOGLE_CALENDAR_CLIENT_SECRET: 's', ZOOM_ACCOUNT_ID: 'a', ZOOM_CLIENT_ID: 'b', ZOOM_CLIENT_SECRET: 'c' };
const runNotices = async () => {
  await server.from('coach_session_notices').update({ due_at: new Date(Date.now() - 1000).toISOString() }).is('done_at', null);
  return sessionNotices({ server, env: ENV, fetcher, send, origin: 'https://portal.theclarityproject.co.uk' }).run({ limit: 50 });
};
const reset = () => { calls.length = 0; sent.length = 0; };
const textOf = (m) => renderEmail(m.doc).text;
const eventFor = (email) => calls.find((c) => c.method === 'POST' && /\/events\?/.test(c.url) && c.body?.attendees?.some((a) => a.email === email));

// ---------------------------------------------------------------- the practice (seed parts 5 and 6)
const ALEX = ok(await server.from('coaches').select('id, user_id, full_name, display_first_name').eq('role', 'owner').maybeSingle(), 'coach');
const FIRST = ALEX.display_first_name || 'Alex';
ok(await server.from('coaches').update({ email: 'alex@example.invalid' }).eq('id', ALEX.id), 'coach email');
ok(await server.from('coach_connections').upsert({ coach_id: ALEX.id, service: 'google_calendar', status: 'on', secret: 'stand-in-refresh' }, { onConflict: 'coach_id,service' }), 'google stand-in');
const profileOf = async (email) => ok(await server.from('client_profiles').select('id, name, email, time_zone, user_id').eq('email', email).maybeSingle(), email);
const SAM = await profileOf('local-client@example.com');
const ROBIN = await profileOf('local-new-client@example.com');
const GRACE = await profileOf('polish-client-05@example.com');
const SAM_PHONE = '+447700900123';
// One running engagement each, as Tim's set-up would leave it; Sam's is then edited on screen (job 1).
const engagementFor = async (p, row) => {
  ok(await server.from('engagements').update({ status: 'ended' }).eq('profile_id', p.id).eq('status', 'active'), 'end the old');
  // Nothing booked ahead, so a booking link books the next session and My coaching starts clean.
  ok(await server.from('coach_sessions').delete().eq('profile_id', p.id).is('outcome', null).gt('starts_at', new Date().toISOString()), 'clear ahead');
  return ok(await server.from('engagements').insert({ coach_id: ALEX.id, profile_id: p.id, kind: 'pay_as_you_go', status: 'active', starts_on: wallClock(new Date(), 'Europe/London').date, ...row }).select('*').single(), 'engagement');
};
const SAM_E = await engagementFor(SAM, { default_minutes: 60 });
await engagementFor(ROBIN, { default_minutes: 120, place_kind: 'in_person', place: 'Harbour Rowing boathouse, Saltash' });
await engagementFor(GRACE, { default_minutes: 60, session_lengths: [60, 120], place_kind: 'in_person', place: 'Calder Wolfe Racing, Bay 4' });
const OWNER = 'local-coach-owner@example.com';
await runNotices();

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, { width = 1280, height = 900, phone = false, zone = 'Europe/London' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  if (email) {
    const s = await sessionOf(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, fullPage = false) => page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage });
const pickOption = async (page, scope, label, optionName) => {
  const box = scope.getByRole('combobox', { name: label }).or(scope.getByRole('button', { name: new RegExp(`^${label}`) })).first();
  await box.click();
  await page.getByRole('option', { name: optionName, exact: true }).first().click();
};
// The client page's "Book a coaching session": the empty card's button, or the row of that name once sessions are held.
const openBook = async (page) => {
  const target = page.getByRole('button', { name: /^Book a coaching session/ }).or(page.getByRole('link', { name: /^Book a coaching session/ })).or(page.getByText('Book a coaching session', { exact: true })).first();
  await target.click();
};
const radios = async (scope, group) => (await scope.getByRole('radiogroup', { name: group }).getByRole('radio').allInnerTexts()).map((t) => t.trim());
const latestCall = async (profileId) => ok(await server.from('coach_cal_items').select('id, session_id, place_kind, location, meeting_link, starts_at, ends_at').eq('profile_id', profileId).gt('starts_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1), 'call')[0] || null;
const sessionRow = async (id) => ok(await server.from('coach_sessions').select('id, kind, minutes, engagement_id, place').eq('id', id).maybeSingle(), 'session');

try {
  // ---------------------------------------------------------------- 1  Alex sets Sam's engagement: 45 or 90 minutes, by phone
  {
    const { ctx, page } = await pageAs(OWNER);
    await page.goto(`${APP}/coach/clients/${SAM.id}`);
    await settle(page, 1500);
    const fold = page.getByRole('button', { name: /^Engagement/ }).first();
    if ((await fold.getAttribute('aria-expanded').catch(() => 'true')) === 'false') await fold.click();
    // Since cycle 7 (NEXT.md 8 Dec 12:45) an engagement's values open its form where they show; there's no Edit link.
    await page.getByRole('button', { name: /\. Edit the engagement$/ }).first().click();
    const panel = page.getByRole('dialog', { name: 'Edit engagement' });
    await panel.waitFor();
    await panel.locator('[data-field="minutes"]').getByRole('radio', { name: '45 min' }).click();
    await panel.getByRole('button', { name: 'They can book other lengths too' }).click();
    await panel.locator('[data-field="also"]').getByText('90 minutes', { exact: true }).click();
    await panel.locator('[data-field="place"]').getByRole('radio', { name: 'By phone' }).click();
    await panel.getByLabel('Their phone number').fill(SAM_PHONE);
    await shot(page, '1-sam-engagement-45-or-90-by-phone-1280-light');
    await panel.getByRole('button', { name: 'Save my edit' }).click();
    const saved = await until(async () => {
      const e = ok(await server.from('engagements').select('default_minutes, session_lengths, place_kind, place').eq('id', SAM_E.id).maybeSingle(), 'Sam e');
      return e?.place_kind === 'phone' ? e : null;
    });
    check('1 the engagement keeps 45 minutes, with 90 too, by phone on Sam\'s number', saved && saved.default_minutes === 45 && JSON.stringify(saved.session_lengths) === '[45,90]' && saved.place === SAM_PHONE, JSON.stringify(saved));
    await settle(page, 600);
    const booked = await page.getByText(/Booked as/).first().locator('..').innerText().catch(() => '');
    check('1 Sam\'s page says how his sessions are booked', /45 or 90 minutes, by phone, on \+447700900123/.test(booked), booked);
    await ctx.close();
  }

  // ---------------------------------------------------------------- 2  Alex books Sam with Book a call
  {
    const { ctx, page } = await pageAs(OWNER);
    await page.goto(`${APP}/coach/clients/${SAM.id}`);
    await settle(page, 1500);
    await openBook(page);
    const dlg = page.getByRole('dialog', { name: 'Book a call' });
    await dlg.waitFor();
    await settle(page, 500);
    check('2 How long? offers exactly the engagement\'s 45 and 90 minutes', JSON.stringify(await radios(dlg, /How long/)) === '["45 minutes","90 minutes"]', JSON.stringify(await radios(dlg, /How long/)));
    // The one-box Where? (cycle 29; NEXT.md 9 Dec 18:22): the engagement's phone call and Sam's number in the one box.
    check('2 Where? is By phone, from the engagement', /^By phone, you call them on /.test(await dlg.getByRole('combobox', { name: 'Where?' }).inputValue()));
    check('2 ... with Sam\'s number already there', (await dlg.getByRole('combobox', { name: 'Where?' }).inputValue()) === `By phone, you call them on ${SAM_PHONE}`);
    const when = dlg.getByRole('radiogroup', { name: /When/ }).getByRole('radio');
    const offered = await until(async () => (await when.count()) > 0, 8000);
    if (offered) await when.first().click();
    await shot(page, '2-book-a-call-sam-phone-45-1280-light');
    reset();
    await dlg.getByRole('button', { name: /^Book the call|^Book \d/ }).click();
    await until(async () => !(await dlg.isVisible()), 6000);
    const call = await until(async () => { const c = await latestCall(SAM.id); return c?.place_kind === 'phone' ? c : null; });
    const s = call ? await sessionRow(call.session_id) : null;
    check('2 the call is a 45-minute phone call carrying Sam\'s number', call && call.location === SAM_PHONE && s?.minutes === 45 && (new Date(call.ends_at) - new Date(call.starts_at)) === 45 * 60000, JSON.stringify({ call, s }));
    await runNotices();
    const ev = eventFor(SAM.email);
    check('2 no Zoom is made for a phone call', !calls.some((c) => /zoom\.us/.test(c.url)), calls.map((c) => c.url).join(' '));
    check('2 the invite carries the number and says who calls', ev?.body.location === SAM_PHONE && /Alex will call you on \+447700900123|will call you on \+447700900123/.test(ev?.body.description || ''), JSON.stringify(ev?.body || {}).slice(0, 300));
    const mail = sent.filter((m) => m.to === SAM.email);
    check('2 ONE email, by phone, saying who calls which number', mail.length === 1 && /by phone/.test(textOf(mail[0])) && new RegExp(`${FIRST} will call you on \\+447700900123`).test(textOf(mail[0])), mail.map(textOf).join(' | ').slice(0, 400));
    await ctx.close();
  }

  // ---------------------------------------------------------------- 3  SC6: a Discovery call and a group session from Book a call
  for (const [kind, label] of [['chemistry', 'Discovery call'], ['group', 'Group session']]) {
    // Sam has a session booked now, so this is the calendar's Add a session, Sam picked as who it's with.
    const { ctx, page } = await pageAs(OWNER);
    await page.goto(`${APP}/coach/calendar`);
    await settle(page, 1500);
    await page.getByRole('button', { name: 'Add a session' }).first().click();
    const dlg = page.getByRole('dialog', { name: /Book a call/ });
    await dlg.waitFor();
    await pickOption(page, dlg, 'Who is it with?', SAM.name);
    await settle(page, 400);
    await dlg.getByRole('radio', { name: label, exact: true }).click(); // cycle 6: the six kinds are answer boxes
    await settle(page, 400);
    const lengths = await radios(dlg, /How long/);
    check(`3 a ${label} offers the usual lengths, not the engagement's`, lengths.includes('30 minutes') && lengths.includes('120 minutes'), JSON.stringify(lengths));
    if (kind === 'group') {
      const box = dlg.locator('textarea').first();
      check('3 a group session asks who else is invited', await box.count() > 0);
      if (await box.count()) await box.fill('Pat Thistlewood pat.thistlewood@example.invalid');
    }
    const when = dlg.getByRole('radiogroup', { name: /When/ }).getByRole('radio');
    if (await until(async () => (await when.count()) > 1, 8000)) await when.nth(kind === 'group' ? 2 : 1).click();
    await shot(page, `3-book-a-call-${kind}-1280-light`);
    await dlg.getByRole('button', { name: /^Book the call|^Book \d/ }).click();
    await until(async () => !(await dlg.isVisible()), 6000);
    const made = await until(async () => ok(await server.from('coach_sessions').select('id, kind, engagement_id, minutes').eq('profile_id', SAM.id).eq('kind', kind).is('outcome', null).limit(1), kind)[0] || null);
    check(`3 the ${label} is booked as its own kind, outside Sam's engagement`, made && made.engagement_id === null, JSON.stringify(made));
    await ctx.close();
  }
  reset();
  await runNotices();

  // ---------------------------------------------------------------- 4  Sam books on My coaching, 90 minutes by phone (390, then 1280)
  for (const [tag, size] of [['390', { width: 390, height: 844, phone: true }], ['1280', { width: 1280, height: 900 }]]) {
    // A clean start each time: nothing of Sam's booked ahead.
    ok(await server.from('coach_sessions').delete().eq('profile_id', SAM.id).is('outcome', null).gt('starts_at', new Date().toISOString()), 'clear');
    const { ctx, page } = await pageAs(SAM.email, size);
    await page.goto(`${APP}/coaching`);
    await settle(page, 1800);
    await page.getByRole('button', { name: 'Book a session' }).click();
    await settle(page, 1200);
    const lens = await radios(page, /How long/);
    check(`4 ${tag} Sam is offered exactly 45 or 90 minutes`, JSON.stringify(lens) === '["45 minutes","90 minutes"]', JSON.stringify(lens));
    const line = await page.locator('.coaching-book').innerText().catch(() => '');
    check(`4 ${tag} ... and told ${FIRST} will call him on his number`, new RegExp(`${FIRST} will call you on \\+447700900123`).test(line), line.slice(0, 300));
    await page.getByRole('radiogroup', { name: /How long/ }).getByRole('radio', { name: '90 minutes' }).click();
    await settle(page, 1200);
    const time = page.locator('.coaching-book [role=radio]').filter({ hasText: /\d\d?:\d\d/ });
    if (await until(async () => (await time.count()) > 0, 8000)) await time.first().click();
    await shot(page, `4-sam-books-90-by-phone-${tag}-light`, tag === '390');
    reset();
    await page.locator('.coaching-book').getByRole('button', { name: /^Book/ }).click();
    await settle(page, 1200);
    const call = await until(async () => { const c = await latestCall(SAM.id); return c?.place_kind === 'phone' && (new Date(c.ends_at) - new Date(c.starts_at)) === 90 * 60000 ? c : null; });
    check(`4 ${tag} a 90-minute phone call is made with Sam's number, no Zoom link`, call && call.location === SAM_PHONE && !call.meeting_link, JSON.stringify(call));
    const listed = await page.locator('.coaching-sessions').innerText().catch(() => '');
    check(`4 ${tag} his session list says ${FIRST} will call him`, /will call you on/.test(listed), listed.slice(0, 200));
    await runNotices();
    const mail = sent.filter((m) => m.to === SAM.email && /booked/i.test(renderEmail(m.doc).subject));
    check(`4 ${tag} his email says by phone and the number, with no Zoom`, mail.length === 1 && /will call you on \+447700900123/.test(textOf(mail[0])) && !/Join on Zoom/.test(textOf(mail[0])) && !calls.some((c) => /zoom\.us/.test(c.url)), mail.map(textOf).join(' | ').slice(0, 300));
    await ctx.close();
  }

  // ---------------------------------------------------------------- 5  Robin: 120 minutes in person, one length
  for (const [tag, size] of [['390', { width: 390, height: 844, phone: true }], ['1280', { width: 1280, height: 900 }]]) {
    ok(await server.from('coach_sessions').delete().eq('profile_id', ROBIN.id).is('outcome', null).gt('starts_at', new Date().toISOString()), 'clear');
    const { ctx, page } = await pageAs(ROBIN.email, size);
    await page.goto(`${APP}/coaching`);
    await settle(page, 1800);
    const book = page.getByRole('button', { name: 'Book a session' });
    if (!(await book.count())) { check(`5 ${tag} Robin can book on My coaching`, false, (await page.locator('main').innerText()).slice(0, 300)); await ctx.close(); continue; }
    await book.click();
    await settle(page, 1200);
    const area = await page.locator('.coaching-book').innerText().catch(() => '');
    check(`5 ${tag} one length (120 minutes) asks nothing, and the place is said`, !(await page.getByRole('radiogroup', { name: /How long/ }).count()) && /It’s at Harbour Rowing boathouse, Saltash\./.test(area), area.slice(0, 300));
    const time = page.locator('.coaching-book [role=radio]').filter({ hasText: /\d\d?:\d\d/ });
    if (await until(async () => (await time.count()) > 0, 8000)) await time.first().click();
    await shot(page, `5-robin-books-120-in-person-${tag}-light`, tag === '390');
    reset();
    await page.locator('.coaching-book').getByRole('button', { name: /^Book/ }).click();
    const call = await until(async () => { const c = await latestCall(ROBIN.id); return c?.place_kind === 'in_person' ? c : null; });
    check(`5 ${tag} a 120-minute call in person at the boathouse`, call && call.location === 'Harbour Rowing boathouse, Saltash' && (new Date(call.ends_at) - new Date(call.starts_at)) === 120 * 60000, JSON.stringify(call));
    await runNotices();
    // The booked email (the 390 run's call, cleared for this one, may be told as cancelled in the same round).
    const mail = sent.filter((m) => m.to === ROBIN.email && /booked/i.test(renderEmail(m.doc).subject));
    check(`5 ${tag} the email says where, with no Zoom`, mail.length === 1 && /It’s at Harbour Rowing boathouse, Saltash\./.test(textOf(mail[0])) && !calls.some((c) => /zoom\.us/.test(c.url)), mail.map(textOf).join(' | ').slice(0, 300));
    await ctx.close();
  }

  // ---------------------------------------------------------------- 6  Grace books by her one-click link: 60 or 120, in person
  {
    const link = ok(await server.rpc('link_make_for', { p_coach: ALEX.id, p_profile: GRACE.id, p_kind: 'book', p_target: null }), 'link');
    const opened = ok(await anon.rpc('link_open', { p_token: link.token }), 'open');
    check('6 the link tells its page the lengths and the place', JSON.stringify(opened?.book?.lengths) === '[60,120]' && opened?.book?.place_kind === 'in_person', JSON.stringify(opened?.book || {}).slice(0, 300));
    for (const [tag, size] of [['390', { width: 390, height: 844, phone: true }]]) {
      const { ctx, page } = await pageAs(null, { ...size, zone: GRACE.time_zone || 'Europe/London' });
      await page.goto(`${APP}/l/${link.token}`);
      await settle(page, 1800);
      const text = await page.locator('body').innerText();
      check(`6 ${tag} the link page says in person, and where`, /in person/.test(text) && /It’s at Calder Wolfe Racing, Bay 4\./.test(text), text.slice(0, 300));
      const lens = await radios(page, /How long/);
      check(`6 ${tag} How long? offers 60 or 120 minutes`, JSON.stringify(lens) === '["60 minutes","120 minutes"]', JSON.stringify(lens));
      await page.getByRole('radiogroup', { name: /How long/ }).getByRole('radio', { name: '120 minutes' }).click();
      await settle(page, 1200);
      const time = page.locator('.cc-book-time');
      if (await until(async () => (await time.count()) > 0, 8000)) await time.first().click();
      await shot(page, `6-grace-link-120-in-person-${tag}-light`, true);
      reset();
      await page.getByRole('button', { name: /^Book/ }).last().click();
      const call = await until(async () => { const c = await latestCall(GRACE.id); return c?.place_kind === 'in_person' ? c : null; });
      check(`6 ${tag} a 120-minute call in person at the place`, call && call.location === 'Calder Wolfe Racing, Bay 4' && (new Date(call.ends_at) - new Date(call.starts_at)) === 120 * 60000, JSON.stringify(call));
      await settle(page, 800);
      await shot(page, `6-grace-link-booked-${tag}-light`);
      await ctx.close();
    }
  }
} catch (e) {
  fail += 1;
  console.error('STOPPED:', e.stack?.split('\n').slice(0, 3).join(' '));
} finally {
  await browser.close();
}
const day = wallClock(new Date(), 'Europe/London').date;
console.log(results.join('\n'));
if (errors.length) console.log(`page errors: ${[...new Set(errors)].slice(0, 5).join(' | ')}`);
console.log(`\nITEM 61 AND SC6, BOOKING LENGTHS, PLACES AND KINDS (${day}): ${pass} passed, ${fail} failed. Pictures in ${SHOTS}`);
process.exitCode = fail ? 1 : 0;
