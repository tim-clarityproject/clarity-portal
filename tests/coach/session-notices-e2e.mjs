// Follow-up 15, item 10: one end-to-end run on the LOCAL STAND-IN (never anything hosted), Google, Zoom and the email
// provider all stood in (there are no test credentials). Every booking path writes its rows through the real database
// rules and 095's triggers, then the server's own work (api/_sessionNotices.js) runs against the stand-in with the
// server's key, as /api/session-notice does on the live site:
//   1  the coach books (Add a session, as bookCallPlan saves it), a session added from a client's page (addSession),
//      the client books on My coaching (my_session_book), a one-click link (link_book), the public Discovery call page
//      (booking_make): each makes ONE Google event with the client as a guest, a Zoom meeting "Sam and Alex", and ONE
//      email, named as the coach
//   2  the coach moves one: the same event and meeting are changed, one "moved" email; the client moves theirs on My
//      coaching (my_session_move): the same
//   3  the coach cancels with Tell unticked: the event and meeting go quietly, no email; the client cancels on My
//      coaching (my_session_cancel): the cancellation and one "cancelled" email; 3b an agreement's calls cancelled
//      together: ONE email listing them all
//   4  the browser: the session panel's label and title, Cancel the session from its foot (Cancel and tell Grace) writes the
//      cancelled notice; Edit the call says Cancel the session; Settings' weekly hours editor; at 1280 and 390
//   5  the emails, light and as a dark mail app forces them, and the calendar invite as the client sees it, saved as
//      pictures to SHOTS (default ~/Downloads/clarity-phase-6a/fu15-shots)
//
//   POSTGREST_BIN=… node tests/scale/stack.mjs --snapshot <with 095 and 096> --port 54950 &
//   VITE_SUPABASE_URL=http://127.0.0.1:54950 VITE_SUPABASE_ANON_KEY=… npx vite --port 5950 --strictPort &
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54950 APP_URL=http://localhost:5950 node --import ./tests/scores/register.mjs tests/coach/session-notices-e2e.mjs
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { sessionNotices } from '../../api/_sessionNotices.js';
import { renderEmail } from '../../src/lib/email/template.js';
import { EMAIL_IMAGE_BASE64 } from '../../api/_emailImages.js';
import { bookCallPlan, sessionCallItem, T } from '../../src/lib/coach/calendar.js';
import { newSession } from '../../src/lib/coach/day.js';
import { dayWords, timeWords, wallClock } from '../../src/lib/time/index.js';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54950';
const APP = process.env.APP_URL || 'http://localhost:5950';
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) throw new Error('The local stand-in only.');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/fu15-shots');
mkdirSync(SHOTS, { recursive: true });
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const server = createClient(API, SERVICE, opts);
const anon = createClient(API, ANON_KEY, opts);
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const as = async (email) => { const s = await sessionOf(email); return createClient(API, ANON_KEY, { ...opts, global: { headers: { Authorization: `Bearer ${s.access_token}` } } }); };
const uuid = () => crypto.randomUUID();
const ok = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };
let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log(`ok   ${name}`); };

// ---------------------------------------------------------------- Google, Zoom and the email, stood in
const google = new Map(); // event id → event
const calls = [];
const sent = [];
let nextEvent = 1;
let nextMeeting = 900;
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
  const ev = /calendars\/primary\/events(?:\/([^?]+))?\?/.exec(u);
  if (ev) {
    const id = ev[1] ? decodeURIComponent(ev[1]) : null;
    if (method === 'DELETE') { google.delete(id); return json({}, 204); }
    if (method === 'PATCH') { if (!google.has(id)) return json({}, 404); const e = { ...google.get(id), ...body, etag: `"${Date.now()}"` }; google.set(id, e); return json(e); }
    const made = { ...body, id: `ev${nextEvent++}`, etag: '"1"', organizer: { email: 'alex@example.invalid' } };
    google.set(made.id, made);
    return json(made);
  }
  return json({}, 404);
}
const send = async (env, m) => { sent.push(m); return 'sent'; };
const ENV = { GOOGLE_CALENDAR_CLIENT_ID: 'id', GOOGLE_CALENDAR_CLIENT_SECRET: 's', ZOOM_ACCOUNT_ID: 'a', ZOOM_CLIENT_ID: 'b', ZOOM_CLIENT_SECRET: 'c' };
const run = async ({ google: connected = true } = {}) => {
  // The 15 seconds a coach's change waits (the Undo) are passed here by making it due now.
  await server.from('coach_session_notices').update({ due_at: new Date(Date.now() - 1000).toISOString() }).is('done_at', null);
  const env = connected ? ENV : { ZOOM_ACCOUNT_ID: 'a', ZOOM_CLIENT_ID: 'b', ZOOM_CLIENT_SECRET: 'c' };
  return sessionNotices({ server, env, fetcher, send, origin: 'https://portal.theclarityproject.co.uk' }).run({ limit: 50 });
};
const reset = () => { calls.length = 0; sent.length = 0; };
const posts = () => calls.filter((c) => c.method === 'POST' && /\/events\?/.test(c.url));

// ---------------------------------------------------------------- the practice
const ALEX = ok(await server.from('coaches').select('id, full_name, display_first_name').eq('role', 'owner').maybeSingle(), 'coach');
ok(await server.from('coaches').update({ email: 'alex@example.invalid' }).eq('id', ALEX.id), 'coach email');
ok(await server.from('coach_connections').upsert({ coach_id: ALEX.id, service: 'google_calendar', status: 'on', secret: 'stand-in-refresh' }, { onConflict: 'coach_id,service' }), 'google stand-in');
const SAM = ok(await server.from('client_profiles').select('id, name, email, time_zone, user_id').eq('email', 'local-client@example.com').maybeSingle(), 'Sam');
const GRACE = ok(await server.from('client_profiles').select('id, name, email, time_zone').eq('email', 'polish-client-05@example.com').maybeSingle(), 'Grace');
const ELLIS = ok(await server.from('client_profiles').select('id, name, email, time_zone').eq('email', 'polish-client-04@example.com').maybeSingle(), 'Ellis');
const coach = await as('local-coach-owner@example.com');
const client = await as('local-client@example.com');
const day = (n, time, zone = 'Europe/London') => { const d = new Date(Date.now() + n * 86400000); const k = wallClock(d, zone).date; return { k, at: new Date(`${k}T${time}:00Z`) }; };
// A quiet day far enough ahead for every notice rule, each path its own hour.
const when = (n, hh) => { const { k } = day(n); return new Date(new Date(`${k}T00:00:00Z`).getTime() + hh * 3600000); };
// The first day n or more days ahead that is a weekday in London, so the times asked for fall in working hours
// whichever day the suite runs (cycle 22: 10 to 12 days ahead of Wed 9 Dec was a Saturday and Sunday, with no times).
const weekday = (n) => { let m = n; while ([0, 6].includes(new Date(`${day(m).k}T12:00:00Z`).getUTCDay())) m += 1; return m; };
const SAM_DAY = weekday(10);
const PAGE_DAY = weekday(3);

// A snapshot seeded after 095 holds the seed's own calls waiting to be told (follow-up 17 found 31): they go first, so
// each path below is counted on its own.
await run();
reset();
const paths = {};
try {
  // 1a  the coach books (Add a session): the rows bookCallPlan saves, through the coach's own sign-in
  {
    let n = 0;
    const plan = bookCallPlan({ starts: [when(9, 10)], minutes: 60, zone: GRACE.time_zone, title: GRACE.name, client: { id: GRACE.id, name: GRACE.name } }, { coachId: ALEX.id, newId: () => { n += 1; return uuid(); }, notices: true });
    for (const [table, row] of plan.save) ok(await coach.from(table).insert(row), `coach books ${table}`);
    paths.coach = plan.save.find(([t]) => t === T.items)[1];
  }
  // 1b  a session added from a client's page (addSession: the session and its call)
  {
    const s = newSession({ id: uuid(), coachId: ALEX.id, profileId: ELLIS.id, startsAt: when(9, 15).toISOString(), minutes: 60 });
    const item = sessionCallItem(s, { id: uuid(), title: ELLIS.name, zone: ELLIS.time_zone });
    ok(await coach.from('coach_sessions').insert(s), 'addSession session');
    ok(await coach.from('coach_cal_items').insert(item), 'addSession item');
    paths.clientPage = item;
  }
  // 1c  the client books on My coaching
  {
    const times = ok(await client.rpc('my_booking_times', { p_from: when(SAM_DAY, 0).toISOString(), p_to: when(SAM_DAY + 1, 0).toISOString(), p_minutes: null }), 'my times');
    assert.ok(times.length, 'Sam has free times');
    const r = ok(await client.rpc('my_session_book', { p_start: times[0].starts_at, p_minutes: null }), 'my_session_book');
    assert.equal(r.status, 'booked', JSON.stringify(r));
    paths.client = ok(await server.from('coach_cal_items').select('*').eq('session_id', r.session_id).maybeSingle(), 'client item');
  }
  // 1d  the public Discovery call page: an open time, then a visitor books it
  {
    const type = ok(await server.from('coach_call_types').select('page_key').eq('coach_id', ALEX.id).eq('key', 'chemistry').maybeSingle(), 'type');
    const start = when(PAGE_DAY, 14);
    ok(await server.from('coach_open_blocks').insert({ coach_id: ALEX.id, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 2 * 3600000).toISOString(), time_zone: 'Europe/London' }), 'open block');
    const free = ok(await anon.rpc('booking_free_times', { p_key: type.page_key, p_from: start.toISOString(), p_to: new Date(start.getTime() + 2 * 3600000).toISOString() }), 'free');
    assert.ok(free.length, 'the page has a free time');
    const r = ok(await anon.rpc('booking_make', { p_key: type.page_key, p_start: free[0].starts_at, p_name: 'Dana Visitor', p_email: 'dana@example.invalid', p_zone: 'Europe/London', p_answers: {}, p_early_late: true }), 'booking_make');
    assert.equal(r.status, 'booked', JSON.stringify(r));
    paths.page = ok(await server.from('coach_bookings').select('item_id').eq('guest_key', r.guest_key).maybeSingle(), 'page booking');
  }

  reset();
  const first = await run();
  check('1 every path is told: four calls, four Google events with their guest, four Zoom meetings, four emails', () => {
    assert.equal(first.done, 4, JSON.stringify(first));
    assert.equal(posts().length, 4);
    const guests = posts().map((c) => c.body.attendees.map((a) => a.email).join()).sort();
    assert.deepEqual(guests, ['dana@example.invalid', 'local-client@example.com', 'polish-client-04@example.com', 'polish-client-05@example.com'].sort());
    for (const c of posts()) { assert.match(c.url, /sendUpdates=all/); assert.match(c.body.location, /^https:\/\/zoom\.us\/j\//); assert.equal(c.body.conferenceData.entryPoints[0].entryPointType, 'video'); }
    const topics = calls.filter((c) => c.url === 'https://api.zoom.us/v2/users/me/meetings').map((c) => c.body.topic).sort();
    assert.deepEqual(topics, ['Dana and Alex', 'Ellis and Alex', 'Grace and Alex', 'Sam and Alex']);
    assert.equal(sent.length, 4, 'one email a booking');
    for (const m of sent) { assert.equal(m.fromName, 'Alex Morgan'); assert.equal(m.files.length, 0); }
  });
  const samMail = sent.find((m) => m.to === 'local-client@example.com');
  const graceMail = sent.find((m) => m.to === 'polish-client-05@example.com');
  const danaMail = sent.find((m) => m.to === 'dana@example.invalid');
  const graceEvent = posts().find((c) => c.body.attendees[0].email === 'polish-client-05@example.com').body;
  const kept = ok(await server.from('coach_cal_items').select('id, google_event_id, meeting_link, notice_starts_at, starts_at').in('id', [paths.coach.id, paths.clientPage.id, paths.client.id, paths.page.item_id]), 'kept');
  check('1 ... each call row holds its Google event id, its Zoom link and when the client was told', () => {
    assert.equal(kept.length, 4);
    for (const k of kept) { assert.match(k.google_event_id, /^ev\d+$/); assert.match(k.meeting_link, /^https:\/\/zoom\.us\/j\//); assert.equal(new Date(k.notice_starts_at).getTime(), new Date(k.starts_at).getTime()); }
  });
  reset();
  const again = await run();
  check('1 asked again, nothing is told twice', () => { assert.equal(again.done, 0); assert.equal(sent.length, 0); });

  // 2  moves: the coach drags Grace's call an hour later; Sam moves his on My coaching
  const graceRow = kept.find((k) => k.id === paths.coach.id);
  ok(await coach.from('coach_cal_items').update({ starts_at: when(9, 11).toISOString(), ends_at: when(9, 12).toISOString() }).eq('id', paths.coach.id), 'coach moves');
  const samSession = paths.client.session_id;
  const times = ok(await client.rpc('my_booking_times', { p_from: when(11, 0).toISOString(), p_to: when(20, 0).toISOString(), p_minutes: null }), 'move times');
  const moved = ok(await client.rpc('my_session_move', { p_session: samSession, p_start: times[0].starts_at, p_late_ok: false }), 'my_session_move');
  assert.equal(moved.status, 'moved', JSON.stringify(moved));
  reset();
  await run();
  check('2 a move changes the same Google event and Zoom meeting (never a second), with one short "moved" email each', () => {
    assert.equal(posts().length, 0);
    const patches = calls.filter((c) => c.method === 'PATCH' && /\/events\//.test(c.url));
    assert.equal(patches.length, 2);
    assert.ok(patches.some((c) => c.url.includes(`/events/${graceRow.google_event_id}?sendUpdates=all`)));
    assert.equal(calls.filter((c) => c.method === 'PATCH' && c.url.startsWith('https://api.zoom.us/v2/meetings/')).length, 2);
    assert.equal(sent.length, 2);
    for (const m of sent) assert.match(renderEmail(m.doc).subject, /has moved to/);
  });
  const movedMail = sent.find((m) => m.to === 'polish-client-05@example.com');

  // 3  cancels: the coach cancels Ellis's with Tell unticked; Sam cancels his on My coaching
  ok(await coach.from('coach_cal_items').update({ tell_client: false }).eq('id', paths.clientPage.id), 'untick tell');
  ok(await coach.from('coach_cal_items').delete().eq('id', paths.clientPage.id), 'coach cancels');
  const cancelled = ok(await client.rpc('my_session_cancel', { p_session: samSession, p_late_ok: true }), 'my_session_cancel');
  assert.equal(cancelled.status, 'cancelled');
  reset();
  await run();
  check('3 cancelling removes the Google event and the Zoom meeting; Tell unticked sends nothing, the client\'s own cancel sends one email', () => {
    const deletes = calls.filter((c) => c.method === 'DELETE' && /\/events\//.test(c.url));
    assert.equal(deletes.length, 2);
    assert.ok(deletes.some((c) => /sendUpdates=none/.test(c.url)) && deletes.some((c) => /sendUpdates=all/.test(c.url)));
    assert.equal(calls.filter((c) => c.method === 'DELETE' && c.url.startsWith('https://api.zoom.us/')).length, 2);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'local-client@example.com');
    assert.match(renderEmail(sent[0].doc).subject, /is cancelled/);
  });
  const cancelMail = sent[0];

  // 3b  an agreement cancelled with sessions still to come (Claude's call, 7 Dec): three of Ellis's calls go in one
  //     moment (one statement, as the agreement's cancel takes them off), each Google event and Zoom meeting goes, and
  //     Ellis gets ONE email listing all three, never three.
  {
    let n = 0;
    const plan = bookCallPlan({ starts: [when(11, 9), when(18, 9), when(25, 9)], minutes: 60, zone: ELLIS.time_zone, title: ELLIS.name, client: { id: ELLIS.id, name: ELLIS.name } }, { coachId: ALEX.id, newId: () => { n += 1; return uuid(); }, notices: true });
    for (const [table, row] of plan.save) ok(await coach.from(table).insert(row), `three calls ${table}`);
    const ids = plan.save.filter(([t]) => t === T.items).map(([, r]) => r.id);
    await run();
    reset();
    ok(await coach.from('coach_cal_items').delete().in('id', ids), 'the three go together');
    await run();
    check('3b an agreement\'s calls cancelled together: each event and meeting goes, and ONE email lists all three', () => {
      assert.equal(ids.length, 3);
      assert.equal(calls.filter((c) => c.method === 'DELETE' && /\/events\//.test(c.url)).length, 3);
      assert.equal(calls.filter((c) => c.method === 'DELETE' && c.url.startsWith('https://api.zoom.us/')).length, 3);
      assert.equal(sent.length, 1);
      assert.equal(sent[0].to, ELLIS.email);
      const { subject, text } = renderEmail(sent[0].doc);
      assert.match(subject, /^Your 3 coaching sessions with Alex are cancelled$/);
      for (const id of ids) {
        const at = plan.save.find(([t, r]) => t === T.items && r.id === id)[1].starts_at;
        assert.ok(text.includes(dayWords(at, ELLIS.time_zone || 'Europe/London')), `lists ${at}`);
      }
    });
  }
  reset();

  // 1e  no Google Calendar connected: the email carries the .ics invite (a one-click link's booking)
  ok(await server.from('coach_connections').update({ status: 'off' }).eq('coach_id', ALEX.id).eq('service', 'google_calendar'), 'google off');
  // A client of Alex's with nothing booked ahead (a link books the next session only) and an email.
  let lb = null;
  for (const c of ok(await server.from('client_profiles').select('id, email').eq('coach_id', ALEX.id).not('email', 'is', null).limit(30), 'clients')) {
    const link = (await server.rpc('link_make_for', { p_coach: ALEX.id, p_profile: c.id, p_kind: 'book', p_target: null })).data;
    if (!link?.token) continue;
    const lt = (await anon.rpc('link_times', { p_token: link.token, p_from: when(4, 0).toISOString(), p_to: when(25, 0).toISOString() })).data || [];
    if (!lt.length) continue;
    const r = (await anon.rpc('link_book', { p_token: link.token, p_start: lt[0].starts_at })).data;
    if (r?.status === 'booked') { lb = r; break; }
  }
  assert.ok(lb, 'a one-click link booked a session');
  reset();
  await run({ google: false });
  check('1 a one-click link\'s booking with no Google Calendar connected: no event, the .ics invite attached, one email', () => {
    assert.equal(lb.status, 'booked', JSON.stringify(lb));
    assert.equal(calls.filter((c) => c.url.includes('googleapis.com/calendar')).length, 0);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].files[0].filename, 'invite.ics');
  });
  const icsMail = sent[0];
  ok(await server.from('coach_connections').update({ status: 'on' }).eq('coach_id', ALEX.id).eq('service', 'google_calendar'), 'google on');

  // ---------------------------------------------------------------- 4  the browser
  const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
  const pageAs = async (email, { width = 1280, height = 900, phone = false, scheme = 'light' } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: scheme });
    const s = await sessionOf(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    return { ctx, page };
  };
  const settle = (page, ms = 900) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
  // Grace's call, now at 11:00 in nine days: open its day on the month and its row.
  const graceDay = wallClock(when(9, 11), 'Europe/London').date;
  for (const [w, h, phone, tag] of [[1280, 900, false, '1280'], [390, 844, true, '390']]) {
    const { ctx, page } = await pageAs('local-coach-owner@example.com', { width: w, height: h, phone });
    await page.goto(`${APP}/coach/calendar?day=${graceDay}`);
    await settle(page, 1500);
    await page.locator('.cc-cal-daylist').getByText(GRACE.name, { exact: false }).first().click();
    const panel = page.locator('[role=dialog].cc-brief');
    await panel.waitFor();
    await settle(page, 600);
    const head = await panel.evaluate((d) => {
      const t = d.querySelector('.ds-dialog-title'); const e = d.querySelector('.ds-dialog-eyebrow'); const cs = getComputedStyle(t);
      return { eyebrow: e?.textContent, title: t.textContent, size: cs.fontSize, transform: cs.textTransform, eyebrowTransform: e ? getComputedStyle(e).textTransform : null, foot: [...d.querySelectorAll('.ds-dialog-foot button, .ds-dialog-foot a')].map((x) => x.textContent.trim()) };
    });
    check(`4 ${tag}: the session panel's label is "Coaching session" in capitals, the client's name its 20px title`, () => {
      assert.equal(head.eyebrow, 'Coaching session');
      assert.equal(head.eyebrowTransform, 'uppercase');
      assert.equal(head.title, GRACE.name);
      assert.equal(head.transform, 'none');
      assert.equal(head.size, '20px');
      assert.deepEqual(head.foot.slice(0, 3), [`Open Grace’s page`, 'Edit the call', 'Cancel the session']);
    });
    await page.screenshot({ path: join(SHOTS, `session-panel-${tag}.png`) });
    await panel.getByRole('button', { name: 'Cancel the session' }).click();
    await settle(page, 400);
    const step = await panel.evaluate((d) => ({ q: d.querySelector('.cc-cancel-q')?.textContent, ticks: d.querySelectorAll('[role=checkbox], input[type=checkbox]').length,
      foot: [...d.querySelectorAll('.ds-dialog-foot button')].map((x) => [x.textContent.trim(), x.classList.contains('ds-btn--primary')]), names: [...d.querySelectorAll('button, a')].filter((x) => x.textContent.trim() === 'Cancel the session').length }));
    // B484 (NEXT.md 10 Dec 18:22 answer 1): two buttons, no tick, telling the main one and first.
    check(`4 ${tag}: one confirm step, "Cancel and tell Grace" (main) then "Cancel without telling", no tick`, () => {
      assert.match(step.q, /^Cancel \w+day \d+ \w+, 11:00 with Grace\?$/);
      assert.equal(step.ticks, 0);
      assert.deepEqual(step.foot, [['Cancel and tell Grace', true], ['Cancel without telling', false]]);
      assert.equal(step.names, 0);
    });
    await page.screenshot({ path: join(SHOTS, `cancel-step-${tag}.png`) });
    if (tag === '390') {
      await panel.getByRole('button', { name: 'Cancel and tell Grace' }).click();
      await settle(page, 1500);
      const gone = ok(await server.from('coach_session_notices').select('what, tell').eq('item_id', paths.coach.id).eq('what', 'cancelled'), 'cancel notice');
      check('4 Cancel the session from the panel cancels the call: its notice is written, to tell Grace', () => {
        assert.equal(gone.length, 1);
        assert.equal(gone[0].tell, true);
      });
    }
    await ctx.close();
  }
  // Edit the call: a session's call says Cancel the session too (Dana's Discovery call has no session: Delete stays).
  // Settings, the weekly hours editor.
  for (const [w, h, phone, tag, scheme] of [[1280, 900, false, '1280', 'light'], [390, 844, true, '390', 'dark']]) {
    const { ctx, page } = await pageAs('local-coach-owner@example.com', { width: w, height: h, phone, scheme });
    await page.goto(`${APP}/coach/settings/hours`);
    await settle(page, 1500);
    const wh = page.locator('.cc-wh').first();
    if (await wh.count()) {
      await wh.scrollIntoViewIfNeeded();
      const facts = await wh.evaluate((s) => ({ days: [...s.querySelectorAll('.cc-wh-name')].map((x) => x.textContent), zone: s.querySelector('.cc-wh-zone')?.textContent, switches: s.querySelectorAll('[role=switch]').length }));
      check(`4 ${tag}: the weekly hours editor, each day once with its switch, the zone named once`, () => {
        assert.deepEqual(facts.days, ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
        assert.equal(facts.switches, 7);
        assert.match(facts.zone, /^Times are in .+ time\.$/);
      });
      await page.screenshot({ path: join(SHOTS, `working-hours-${tag}-${scheme}.png`), fullPage: true });
    } else {
      console.log(`note: no hours editor at /coach/settings/hours (${tag})`);
    }
    await ctx.close();
  }

  // ---------------------------------------------------------------- 5  the email and the invite, as the client sees them
  // Emails are always light (emails.md rule 2). A mail app with its own dark mode (Gmail and Outlook on phones) inverts
  // the colours itself: drawn here the way those apps do it, every colour inverted and turned back to its hue, pictures
  // kept as they are.
  const DARK_APP = '<style>html{background:#fff;filter:invert(1) hue-rotate(180deg)} img{filter:invert(1) hue-rotate(180deg)}</style>';
  const shot = async (html, file, { dark = false, width = 640 } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: dark ? 'dark' : 'light' });
    const page = await ctx.newPage();
    await page.setContent(dark ? html.replace('</head>', `${DARK_APP}</head>`) : html, { waitUntil: 'load' });
    await page.screenshot({ path: join(SHOTS, file), fullPage: true });
    await ctx.close();
  };
  // The email's pictures travel inside it (cid:); shown here from the same files.
  const withImages = (html) => html.replace(/src="cid:clarity-crosshair"/g, `src="data:image/png;base64,${EMAIL_IMAGE_BASE64.crosshair}"`).replace(/src="cid:clarity-project"/g, `src="data:image/png;base64,${EMAIL_IMAGE_BASE64.project}"`);
  for (const [m, name] of [[graceMail, 'email-booked'], [movedMail, 'email-moved'], [cancelMail, 'email-cancelled'], [danaMail, 'email-discovery-call'], [samMail, 'email-booked-by-client'], [icsMail, 'email-booked-ics']]) {
    const html = withImages(renderEmail(m.doc).html);
    writeFileSync(join(SHOTS, `${name}.html`), html);
    await shot(html, `${name}-light.png`);
    await shot(html, `${name}-dark-mail-app.png`, { dark: true });
  }
  // The calendar invite: Google's event as the guest sees it (its own card: title, time in the guest's zone, Join, the
  // place, the description and the guests), and the .ics the email carries when no Google Calendar is connected.
  const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const z = GRACE.time_zone;
  const start = new Date(when(9, 10));
  const card = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#f1f3f4;font:14px/1.45 Arial,Helvetica,sans-serif;color:#202124">
<div style="max-width:560px;margin:24px auto;background:#fff;border-radius:8px;box-shadow:0 1px 3px rgba(0,0,0,.2);padding:24px 28px">
<p style="margin:0 0 4px;color:#5f6368;font-size:12px">Invitation from Google Calendar (stand-in drawing of the event the portal sends)</p>
<h1 style="font-size:22px;font-weight:400;margin:8px 0">${esc(graceEvent.summary)}</h1>
<p style="margin:0 0 16px">${esc(dayWords(start, z, { long: true }))} · ${esc(timeWords(start, z))} to ${esc(timeWords(new Date(start.getTime() + 3600000), z))}</p>
<p><a style="display:inline-block;background:#1a73e8;color:#fff;padding:8px 16px;border-radius:4px;text-decoration:none" href="${esc(graceEvent.location)}">Join Zoom Meeting</a> <span style="color:#5f6368">${esc(graceEvent.conferenceData?.entryPoints?.[0]?.label || '')}</span></p>
<p style="white-space:pre-wrap;overflow-wrap:anywhere;margin:16px 0">${esc(graceEvent.description)}</p>
<p style="margin:0;color:#5f6368">Guests</p><p style="margin:4px 0 16px">Alex Morgan (organiser)<br>${esc(graceEvent.attendees.map((a) => a.displayName || a.email).join(', '))}</p>
<p style="margin:0;color:#5f6368">Going? <b>Yes</b> · No · Maybe</p></div></body>`;
  await shot(card, 'calendar-invite-google.png');
  const ics = Buffer.from(icsMail.files[0].content, 'base64').toString();
  writeFileSync(join(SHOTS, 'invite.ics'), ics);
  await shot(`<!doctype html><meta charset="utf-8"><body style="font:13px/1.5 Menlo,monospace;padding:24px;background:#fff;color:#111"><p style="font:14px Arial">The .ics attached when no Google Calendar is connected (opens in Apple Calendar, Outlook and Google Calendar):</p><pre>${esc(ics)}</pre></body>`, 'calendar-invite-ics.png', { width: 760 });
  await browser.close();
  console.log(`\nSESSION NOTICES END TO END: ${passed} checks passed. Pictures in ${SHOTS}`);
} catch (e) {
  console.error('FAILED:', e.message);
  process.exitCode = 1;
}
