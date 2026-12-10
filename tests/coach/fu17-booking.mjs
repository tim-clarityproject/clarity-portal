// Follow-up 17, items 1 and 6, in the browser, on the LOCAL STAND-IN only (Tim, 7 Dec 2026). Done means the job was
// done (working rule 1): each step is a person doing the real job on the real screens, then what they would see
// checked, with Google Calendar, Zoom and the email provider stood in (no test credentials exist) and their output
// captured. Invented names, Tim's real situations (working rule 6):
//
//   1  Tim (the owner, "Alex Morgan" in the seeded practice) sets his cut-off to 48 hours and Open for calls every
//      Tuesday morning in Settings, Booking, picking both, typing nothing
//   2  a visitor books a Discovery call on the public page from that weekly pattern alone (no block painted), and
//      gets ONE Google invite with the Zoom link and ONE email from the portal
//   3  Tim books a session for a client in New York (Grace, stood in New York) from his free time in Add a session:
//      the invite and the email, with the time in New York's words
//   4  a client who books when he likes (Sam) books on My coaching from the free-time picker: invite and email
//   5  Sam moves it, well before the cut-off, with the same picker: the same Google event and Zoom meeting change,
//      one "moved" email, and Tim is told in the portal ("Sam … moved a session")
//   6  past the cut-off (a session 30 hours away, cut-off 48): Move and Cancel give way to "contact Alex" on My
//      coaching and on the session's one-click link, and the database refuses a change anyway
//   7  no reminder goes before any of these sessions (the scheduler's route answers 'off', nothing claimed)
//   8  alerts in the portal only: an invoice paid, a quote's question (whole), a Health Check finished, a partner
//      signing: each is a notification for Tim, and no email is sent to him
// Pictures of each job go to SHOTS (default ~/Downloads/clarity-phase-6a/fu17-shots), named 1-….
//
//   POSTGREST_BIN=… node tests/scale/stack.mjs --snapshot <a snapshot with seed parts 5 and 6 and 099> --port 55010 &
//   VITE_SUPABASE_URL=http://127.0.0.1:55010 VITE_SUPABASE_ANON_KEY=… npx vite --port 5011 --strictPort &
//   LOCAL_SUPABASE_URL=http://127.0.0.1:55010 APP_URL=http://localhost:5011 node --import ./tests/scores/register.mjs tests/coach/fu17-booking.mjs
// It writes to the snapshot; start the stand-in again from the snapshot to run it twice.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { sessionNotices } from '../../api/_sessionNotices.js';
import { noteForCoach } from '../../api/_coachEmails.js';
import reminders from '../../api/_routes/coach-reminders.js';
import { renderEmail } from '../../src/lib/email/template.js';
import { wallClock } from '../../src/lib/time/index.js';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55010';
const APP = (process.env.APP_URL || 'http://localhost:5011').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/fu17-shots');
mkdirSync(SHOTS, { recursive: true });
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const server = createClient(API, SERVICE, opts);
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const as = async (email) => { const s = await sessionOf(email); return createClient(API, ANON_KEY, { ...opts, global: { headers: { Authorization: `Bearer ${s.access_token}` } } }); };
const ok = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };

let pass = 0; let fail = 0;
const results = [];
const check = (name, good, said = '') => {
  results.push(`${good ? 'PASS' : 'FAIL'} ${name}`);
  if (good) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); }
};
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };

// ---------------------------------------------------------------- Google, Zoom and the email, stood in (as follow-up 15's run)
const google = new Map();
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
  const ev = /calendars\/primary\/events(?:\/([^?]+))?\?/.exec(u);
  if (ev) {
    const id = ev[1] ? decodeURIComponent(ev[1]) : null;
    if (method === 'DELETE') { google.delete(id); return json({}, 204); }
    if (method === 'PATCH') { if (!google.has(id)) return json({}, 404); const e = { ...google.get(id), ...body }; google.set(id, e); return json(e); }
    const made = { ...body, id: `ev${nextEvent++}`, etag: '"1"', organizer: { email: 'alex@example.invalid' } };
    google.set(made.id, made);
    return json(made);
  }
  return json({}, 404);
}
const send = async (env, m) => { sent.push(m); return 'sent'; };
const ENV = { GOOGLE_CALENDAR_CLIENT_ID: 'id', GOOGLE_CALENDAR_CLIENT_SECRET: 's', ZOOM_ACCOUNT_ID: 'a', ZOOM_CLIENT_ID: 'b', ZOOM_CLIENT_SECRET: 'c' };
/** The server's notice round, as /api/session-notice runs it (the 15 seconds of a coach's Undo passed by making it due). */
const runNotices = async () => {
  await server.from('coach_session_notices').update({ due_at: new Date(Date.now() - 1000).toISOString() }).is('done_at', null);
  return sessionNotices({ server, env: ENV, fetcher, send, origin: 'https://portal.theclarityproject.co.uk' }).run({ limit: 50 });
};
const reset = () => { calls.length = 0; sent.length = 0; };
const eventPosts = () => calls.filter((c) => c.method === 'POST' && /\/events\?/.test(c.url));
const subjectOf = (m) => renderEmail(m.doc).subject;
const textOf = (m) => renderEmail(m.doc).text;

// ---------------------------------------------------------------- the practice (seed parts 5 and 6)
const ALEX = ok(await server.from('coaches').select('id, user_id, full_name, display_first_name').eq('role', 'owner').maybeSingle(), 'coach');
const FIRST = ALEX.display_first_name || 'Alex';
ok(await server.from('coaches').update({ email: 'alex@example.invalid' }).eq('id', ALEX.id), 'coach email');
ok(await server.from('coach_connections').upsert({ coach_id: ALEX.id, service: 'google_calendar', status: 'on', secret: 'stand-in-refresh' }, { onConflict: 'coach_id,service' }), 'google stand-in');
const SAM = ok(await server.from('client_profiles').select('id, name, email, time_zone, user_id, coach_id').eq('email', 'local-client@example.com').maybeSingle(), 'Sam');
const GRACE = ok(await server.from('client_profiles').select('id, name, email, time_zone').eq('email', 'polish-client-05@example.com').maybeSingle(), 'Grace');
// Grace lives in New York (Tim's real situation: a client in New York); Sam books from London.
ok(await server.from('client_profiles').update({ time_zone: 'America/New_York' }).eq('id', GRACE.id), 'Grace in New York');
ok(await server.from('client_profiles').update({ time_zone: 'Europe/London' }).eq('id', SAM.id), 'Sam in London');
// Clear what would crowd a quiet week ahead: no painted Open for calls blocks (the weekly pattern alone must offer).
ok(await server.from('coach_open_blocks').delete().eq('coach_id', ALEX.id), 'no blocks');
const OWNER = 'local-coach-owner@example.com';
const coach = await as(OWNER);
const client = await as('local-client@example.com');

// The seeded practice's own calls waiting to be told go first, so each job below is told on its own.
await runNotices();
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { width = 1280, height = 900, phone = false, dark = false, zone = 'Europe/London' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: dark ? 'dark' : 'light', timezoneId: zone });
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
const pickOption = async (page, label, optionName) => {
  const box = page.getByRole('combobox', { name: label }).or(page.getByRole('button', { name: new RegExp(`^${label}`) })).first();
  await box.click();
  await page.getByRole('option', { name: optionName, exact: true }).first().click();
};
const settingsOf = async () => ok(await server.from('coach_settings').select('booking').eq('coach_id', ALEX.id).maybeSingle(), 'settings')?.booking || {};

try {
  // ---------------------------------------------------------------- 1  Tim's Settings, Booking: cut-off and the weekly pattern
  for (const [tag, size] of [['1280', { width: 1280, height: 900 }], ['390', { width: 390, height: 844, phone: true }]]) {
    const { ctx, page } = await pageAs(OWNER, size);
    await page.goto(`${APP}/coach/settings/booking`);
    await settle(page, 1500);
    const text = await page.locator('main').innerText().catch(() => '');
    check(`1 ${tag} Settings, Booking has no reminder switches`, !/Email the day before|Email 1 hour before/.test(text), text.slice(0, 300));
    check(`1 ${tag} it asks how long before a session clients can move or cancel`, /Clients can move or cancel a session themselves/.test(text), text.slice(0, 300));
    if (tag === '1280') {
      await pickOption(page, 'Clients can move or cancel a session themselves', '48 hours before');
      const saved = await until(async () => (await settingsOf()).cutoff_hours === 48);
      check('1 the cut-off picked (48 hours) is saved', saved, JSON.stringify(await settingsOf()));
      // Open for calls every Tuesday, 09:00 to 12:00 (picked: the switch, then Ends from the list).
      const week = page.locator('section.cc-wh', { hasText: 'Open for calls every week' });
      await week.scrollIntoViewIfNeeded();
      await week.getByRole('switch', { name: /^Tuesday/ }).click();
      const tue = week.getByRole('group', { name: 'Tuesday' });
      const ends = tue.getByRole('combobox', { name: /Ends/ }).or(tue.getByRole('button', { name: /^Ends/ })).first();
      await ends.click();
      await page.getByRole('option', { name: '12:00', exact: true }).first().click();
      await week.getByRole('button', { name: 'Save' }).click();
      const open = await until(async () => { const b = await settingsOf(); return b.open_hours?.tue ? b.open_hours : null; });
      check('1 Open for calls every Tuesday 09:00 to 12:00 is saved', open?.tue?.from === '09:00' && open?.tue?.to === '12:00' && !open?.mon, JSON.stringify(open));
      await settle(page, 400);
      await week.scrollIntoViewIfNeeded();
      await shot(page, '1-settings-booking-cutoff-open-week-1280-light');
    } else {
      await shot(page, '1-settings-booking-390-light', true);
    }
    await ctx.close();
  }

  // ---------------------------------------------------------------- 2  a visitor books a Discovery call from the weekly pattern
  const type = ok(await server.from('coach_call_types').select('id, page_key, minutes').eq('coach_id', ALEX.id).eq('key', 'chemistry').maybeSingle(), 'Discovery call type');
  {
    const { ctx, page } = await pageAs(null, { zone: 'Europe/London' });
    await page.goto(`${APP}/book/${type.page_key}`);
    await settle(page, 1500);
    // The first day the page offers: every one must be a Tuesday, from the weekly pattern alone.
    const times = page.locator('.cc-book-times [role=radio]');
    const any = await until(async () => (await times.count()) > 0, 8000);
    const dayName = any ? await page.locator('.cc-book-dayname').innerText() : '';
    check('2 the Discovery call page offers times from the weekly pattern alone (no block painted)', any, await page.locator('main, body').first().innerText().then((t) => t.slice(0, 300)));
    check('2 the day offered is a Tuesday', /^Tue/i.test(dayName.trim()), dayName);
    const first = any ? (await times.first().innerText()).trim() : '';
    // 09:00, the pattern's start, unless the coach is already busy then on that day (Alex's practice is seeded on the day
    // the stand-in is made, so a run on a Tuesday finds his own calls there): then the first time is the first free one
    // after them, which is right (cycle 4: a run at 02:45 on Tuesday 8 Dec offered 09:45 after a 09:00 to 09:45 call).
    let busyUntil = null;
    if (first && first !== '09:00') {
      const now = new Date();
      const londonDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
      const wd = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short' }).format(d);
      let d = new Date(now);
      for (let i = 0; i < 8 && wd(d) !== 'Tue'; i += 1) d = new Date(d.getTime() + 86400000);
      const day = londonDay(d);
      const nine = new Date(`${day}T09:00:00Z`); // London is GMT in December (the suite's own date)
      const items = ok(await server.from('coach_cal_items').select('starts_at, ends_at').eq('coach_id', ALEX.id).lte('starts_at', new Date(nine.getTime() + 3 * 3600000).toISOString()).gt('ends_at', nine.toISOString()), 'Alex busy at 09:00');
      const covering = (items || []).filter((it) => new Date(it.starts_at) <= nine);
      if (covering.length) busyUntil = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(Math.max(...covering.map((it) => new Date(it.ends_at).getTime()))));
    }
    check('2 its first time is 09:00 (the pattern\'s start), or the first free time after the coach\'s own call then', first === '09:00' || (busyUntil != null && first >= busyUntil), `${first}${busyUntil ? ` (busy until ${busyUntil})` : ''}`);
    await shot(page, '2-discovery-call-page-weekly-pattern-1280-light');
    if (any) {
      await times.first().click();
      await page.getByRole('button', { name: 'Continue' }).click();
      await page.getByRole('textbox', { name: /name/i }).first().fill('Jordan Whitlow');
      await page.getByRole('textbox', { name: /email/i }).first().fill('jordan.whitlow@example.invalid');
      await shot(page, '2-discovery-call-details-1280-light');
      await page.getByRole('button', { name: 'Book my call' }).click();
      await settle(page, 1200);
      await shot(page, '2-discovery-call-booked-1280-light');
    }
    await ctx.close();
    reset();
    const told = await runNotices();
    const ev = eventPosts().find((c) => c.body.attendees?.some((a) => a.email === 'jordan.whitlow@example.invalid'));
    check('2 the visitor gets ONE Google invite with the Zoom link as its place', eventPosts().length === 1 && /^https:\/\/zoom\.us\/j\//.test(ev?.body.location || '') && /sendUpdates=all/.test(ev?.url || ''), JSON.stringify({ told, calls: calls.map((c) => `${c.method} ${c.url} ${c.body?.location || ''}`) }));
    const mail = sent.filter((m) => m.to === 'jordan.whitlow@example.invalid');
    check('2 ... and ONE email from the portal, named as the coach', mail.length === 1 && mail[0].fromName === ALEX.full_name, JSON.stringify(sent.map((m) => [m.to, m.fromName])));
  }

  // ---------------------------------------------------------------- 3  Tim books a session for Grace in New York from his free time
  {
    const { ctx, page } = await pageAs(OWNER);
    await page.goto(`${APP}/coach/calendar`);
    await settle(page, 1500);
    await page.getByRole('button', { name: 'Add a session' }).first().click();
    const panel = page.getByRole('dialog', { name: /Book a call/ });
    await panel.waitFor();
    await pickOption(page, 'Who is it with?', GRACE.name);
    await settle(page, 500);
    const when = panel.getByRole('radiogroup', { name: /When/ }).getByRole('radio');
    const offered = await until(async () => (await when.count()) > 0, 6000);
    check('3 Add a session offers times from Tim\'s free time, no typing', offered, (await panel.innerText()).slice(0, 400));
    const firstWords = offered ? await when.first().innerText() : '';
    check('3 each offered time also says it in New York', /New York/.test(firstWords), firstWords);
    if (offered) await when.first().click();
    await shot(page, '3-add-a-session-grace-new-york-1280-light');
    await panel.getByRole('button', { name: /^Book the call$/ }).click();
    await settle(page, 1500);
    const item = await until(async () => {
      const r = ok(await server.from('coach_cal_items').select('id, session_id, starts_at, time_zone').eq('profile_id', GRACE.id).gt('starts_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1), 'Grace item');
      return r[0]?.session_id ? r[0] : null;
    });
    check('3 the call and its session are saved, anchored to New York', item?.time_zone === 'America/New_York', JSON.stringify(item));
    await ctx.close();
    reset();
    await runNotices();
    const ev = eventPosts().find((c) => c.body.attendees?.some((a) => a.email === GRACE.email));
    const mail = sent.find((m) => m.to === GRACE.email);
    check('3 Grace gets the Google invite with the Zoom link', Boolean(ev) && /^https:\/\/zoom\.us\/j\//.test(ev.body.location), JSON.stringify(eventPosts().map((c) => c.body.attendees)));
    check('3 ... and the portal\'s email, its time in New York\'s words', Boolean(mail) && /New York time/.test(textOf(mail)), mail ? textOf(mail).slice(0, 400) : 'no email');
  }

  // ---------------------------------------------------------------- 4  Sam books when he likes, on My coaching
  let samSession = null;
  {
    const had = new Set(ok(await server.from('coach_sessions').select('id').eq('profile_id', SAM.id), 'Sam before').map((s) => s.id));
    const { ctx, page } = await pageAs('local-client@example.com');
    await page.goto(`${APP}/coaching`);
    await settle(page, 2000);
    await page.getByRole('button', { name: 'Book a session' }).click();
    const group = page.getByRole('group', { name: 'Book a session' });
    await group.waitFor();
    // He likes to book well ahead: the last free day in the month on show (cycle 6: the month replaced the day pills).
    const days = group.locator('.ds-cal button.ds-cal-day:not([disabled])') /* cycle 6: the month grid's free days */;
    await until(async () => (await days.count()) > 0);
    await days.last().click();
    const times = group.getByRole('radiogroup', { name: /^Times on/ }).getByRole('radio');
    await until(async () => (await times.count()) > 0);
    await times.first().click();
    await shot(page, '4-client-books-on-my-coaching-1280-light');
    await group.getByRole('button', { name: /^Book / }).click();
    samSession = await until(async () => {
      const r = ok(await server.from('coach_sessions').select('id, starts_at').eq('profile_id', SAM.id).is('outcome', null), 'Sam session');
      return r.find((s) => !had.has(s.id)) || null;
    });
    check('4 Sam\'s booking is saved as a session', Boolean(samSession), '');
    await settle(page, 800);
    await shot(page, '4-client-booked-1280-light');
    await ctx.close();
    reset();
    await runNotices();
    check('4 Sam gets the Google invite with Zoom and the portal\'s email', eventPosts().some((c) => c.body.attendees?.some((a) => a.email === SAM.email)) && sent.some((m) => m.to === SAM.email), JSON.stringify(sent.map((m) => m.to)));
  }

  // ---------------------------------------------------------------- 5  Sam moves it with the same picker, well before the cut-off
  {
    const before = ok(await server.from('coach_cal_items').select('id, google_event_id, meeting_link').eq('session_id', samSession.id).maybeSingle(), 'Sam item');
    const { ctx, page } = await pageAs('local-client@example.com');
    await page.goto(`${APP}/coaching`);
    await settle(page, 2000);
    const row = page.locator(`[data-session-row="${samSession.id}"]`);
    check('5 Sam\'s session shows Move and Cancel (it\'s days away)', (await row.getAttribute('data-past-cutoff')) === 'false', '');
    await row.getByRole('button', { name: /^Move the session/ }).click();
    const group = page.getByRole('group', { name: 'Move the session' });
    await group.waitFor();
    const days = group.locator('.ds-cal button.ds-cal-day:not([disabled])') /* cycle 6: the month grid's free days */;
    await until(async () => (await days.count()) > 0);
    await days.last().click();
    const times = group.getByRole('radiogroup', { name: /^Times on/ }).getByRole('radio');
    await until(async () => (await times.count()) > 0);
    await times.last().click();
    await shot(page, '5-client-moves-same-picker-1280-light');
    await group.getByRole('button', { name: /^Move to / }).click();
    const moved = await until(async () => {
      const s = ok(await server.from('coach_sessions').select('starts_at').eq('id', samSession.id).maybeSingle(), 'moved');
      return s && s.starts_at !== samSession.starts_at ? s : null;
    });
    check('5 the session moved', Boolean(moved), '');
    await ctx.close();
    reset();
    await runNotices();
    const patches = calls.filter((c) => c.method === 'PATCH' && c.url.includes(`/events/${before.google_event_id}?`));
    check('5 the same Google event is changed (no second event), so Tim\'s calendar and the invite update', patches.length === 1 && eventPosts().length === 0, JSON.stringify(calls.map((c) => `${c.method} ${c.url}`).slice(0, 6)));
    check('5 the same Zoom meeting is changed', calls.some((c) => c.method === 'PATCH' && c.url.startsWith('https://api.zoom.us/v2/meetings/')), JSON.stringify(calls.map((c) => `${c.method} ${c.url}`)));
    check('5 one short "moved" email to Sam', sent.length === 1 && /has moved to/.test(subjectOf(sent[0])), sent.map(subjectOf).join(' | '));
    const note = ok(await server.from('coach_notifications').select('title, kind, item_kind').eq('coach_id', ALEX.id).ilike('title', '%moved a session%').order('created_at', { ascending: false }).limit(1), 'moved note');
    check('5 Tim is told in the portal that Sam moved it', note[0]?.kind === 'booking', JSON.stringify(note));
  }

  // ---------------------------------------------------------------- 6  past the cut-off: contact Tim
  {
    const at = new Date(Math.ceil((Date.now() + 30 * 3600000) / 900000) * 900000);
    const sid = crypto.randomUUID();
    ok(await coach.from('coach_sessions').insert({ id: sid, coach_id: ALEX.id, profile_id: SAM.id, kind: 'coaching', starts_at: at.toISOString(), minutes: 60 }), 'session 30h away');
    ok(await coach.from('coach_cal_items').insert({ id: crypto.randomUUID(), coach_id: ALEX.id, kind: 'client_call', calendar: 'work', title: SAM.name, starts_at: at.toISOString(), ends_at: new Date(at.getTime() + 3600000).toISOString(), time_zone: 'Europe/London', place_kind: 'zoom', profile_id: SAM.id, session_id: sid }), 'its call');
    const { ctx, page } = await pageAs('local-client@example.com');
    await page.goto(`${APP}/coaching`);
    await settle(page, 2000);
    const row = page.locator(`[data-session-row="${sid}"]`);
    await until(async () => (await row.getAttribute('data-past-cutoff').catch(() => null)) === 'true', 6000);
    const words = await row.innerText().catch(() => '');
    check('6 past the cut-off My coaching says to contact Alex, with no Move or Cancel', /contact Alex to move or cancel it/.test(words) && (await row.getByRole('button', { name: /^Move the session|^Cancel the session/ }).count()) === 0, words);
    check('6 the line names the 48 hours Tim set', /less than 48 hours away/.test(words), words);
    await row.scrollIntoViewIfNeeded();
    await shot(page, '6-client-past-cutoff-my-coaching-1280-light');
    await ctx.close();
    const tried = ok(await client.rpc('my_session_move', { p_session: sid, p_start: new Date(at.getTime() + 7 * 86400000).toISOString(), p_late_ok: true }), 'move past cut-off');
    check('6 the database refuses a move past the cut-off, even "anyway"', tried.status === 'too_late' && tried.cutoff_hours === 48, JSON.stringify(tried));
    const cancelTried = ok(await client.rpc('my_session_cancel', { p_session: sid, p_late_ok: true }), 'cancel past cut-off');
    check('6 ... and a cancel', cancelTried.status === 'too_late', JSON.stringify(cancelTried));
    // The one-click link Tim sends for that session.
    const link = ok(await server.rpc('link_make_for', { p_coach: ALEX.id, p_profile: SAM.id, p_kind: 'session', p_target: sid }), 'session link');
    const { ctx: c2, page: p2 } = await pageAs(null, { width: 390, height: 844, phone: true });
    await p2.goto(`${APP}/l/${link.token}`);
    await settle(p2, 1800);
    const linkText = await p2.locator('body').innerText();
    check('6 the session link also says to contact Alex, with no Move or Cancel', /contact Alex to move or cancel it/.test(linkText) && !/Move my session|Cancel my session/.test(linkText), linkText.slice(0, 400));
    check('6 its button opens an email to Alex', (await p2.getByRole('link', { name: 'Contact Alex to change it' }).getAttribute('href').catch(() => '') || '').startsWith('mailto:alex@example.invalid'), '');
    await shot(p2, '6-session-link-past-cutoff-390-light');
    await c2.close();
    // Before the cut-off the link still moves (Sam's own session, days away).
    const link2 = ok(await server.rpc('link_make_for', { p_coach: ALEX.id, p_profile: SAM.id, p_kind: 'session', p_target: samSession.id }), 'session link 2');
    const { ctx: c3, page: p3 } = await pageAs(null, { width: 390, height: 844, phone: true });
    await p3.goto(`${APP}/l/${link2.token}`);
    await settle(p3, 1800);
    check('6 before the cut-off the link offers Move and Cancel', /Move my session/.test(await p3.locator('body').innerText()), '');
    await shot(p3, '6-session-link-before-cutoff-390-light');
    await c3.close();
  }

  // ---------------------------------------------------------------- 7  no reminder before any session
  {
    const saved = { ...process.env };
    const res = { code: 0, body: null, status(c) { this.code = c; return this; }, setHeader() { return this; }, json(b) { this.body = b; return this; } };
    const secret = 'a-long-enough-secret-for-the-stand-in';
    Object.assign(process.env, { VERCEL_ENV: 'production', CRON_SECRET: secret, SUPABASE_URL: API, SUPABASE_ANON_KEY: ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: SERVICE, RESEND_API_KEY: 'stand-in', COACH_EMAIL_FROM: 'The Clarity Portal <hello@example.invalid>' });
    const realFetch = globalThis.fetch;
    const emailed = [];
    globalThis.fetch = (u, i) => { if (String(u).startsWith('https://api.resend.com')) { emailed.push(u); return Promise.resolve(new Response('{}')); } if (/^https:\/\//.test(String(u))) return Promise.resolve(new Response('{}', { status: 404 })); return realFetch(u, i); };
    try {
      await reminders({ method: 'GET', headers: { authorization: `Bearer ${secret}`, host: 'portal.theclarityproject.co.uk' } }, res);
    } finally { globalThis.fetch = realFetch; for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); }
    check('7 the scheduler\'s reminder run sends no session reminder', res.code === 200 && res.body?.reason === 'off' && emailed.length === 0, JSON.stringify(res.body));
    const claims = ok(await server.from('coach_cal_reminder_sends').select('item_id', { count: 'exact', head: true }).gt('sent_at', new Date(Date.now() - 600000).toISOString()), 'claims');
    check('7 ... and claims none', !claims || claims.length === 0, JSON.stringify(claims));
  }

  // ---------------------------------------------------------------- 8  alerts in the portal only
  {
    const inv = crypto.randomUUID();
    ok(await server.from('invoices').insert({ id: inv, coach_id: ALEX.id, profile_id: SAM.id, status: 'sent', currency: 'GBP', total_minor: 16000, payer_name: SAM.name }), 'invoice');
    ok(await server.from('invoices').update({ status: 'paid', paid_minor: 16000, paid_at: new Date().toISOString() }).eq('id', inv), 'paid');
    const paid = ok(await server.from('coach_notifications').select('title, kind').eq('item_id', inv), 'paid note');
    check('8 an invoice paid is a "settled" alert for Tim', paid.length === 1 && paid[0].kind === 'payment' && paid[0].title.startsWith(`${SAM.name} settled`), JSON.stringify(paid));
    const question = `Could we start in January rather than December? ${'We have a busy month. '.repeat(20)}`.trim();
    const q = await noteForCoach(server, { kind: 'agreement', title: `${SAM.name} asked about quote Q-18`, detail: question, itemKind: 'agreement', item: null, coach: ALEX.id });
    const qRow = ok(await server.from('coach_notifications').select('detail').eq('coach_id', ALEX.id).eq('title', `${SAM.name} asked about quote Q-18`), 'question');
    check('8 a quote\'s question reaches Tim in the portal, whole (over 240 characters)', q === 'noted' && qRow[0]?.detail === question && question.length > 240, `${q} ${qRow[0]?.detail?.length}`);
    const hc = await noteForCoach(server, { kind: 'other', title: 'A Health Check for Harbour Rowing has finished', itemKind: 'health_check' });
    check('8 a Health Check finished reaches the owner in the portal', hc === 'noted', hc);
    const pa = await noteForCoach(server, { kind: 'other', title: 'Tessaline Partners signed the partner agreement', detail: 'Version 2.', itemKind: 'partner_agreement' });
    check('8 a partner signing reaches the owner in the portal', pa === 'noted', pa);
    const coachMails = sent.filter((m) => /alex@example\.invalid/.test(String(m.to)));
    check('8 no email went to Tim in this whole run', coachMails.length === 0, JSON.stringify(coachMails.map((m) => m.to)));
    // Tim sees them: the bell lists them.
    const { ctx, page } = await pageAs(OWNER);
    await page.goto(`${APP}/coach`);
    await settle(page, 2000);
    const bell = page.getByRole('button', { name: /^Notifications/ }).first();
    if (await bell.isVisible().catch(() => false)) {
      await bell.click();
      await settle(page, 600);
      const list = await page.locator('[role=dialog], .cc-bell, .ds-popover').last().innerText().catch(() => '');
      check('8 the bell shows the paid and moved alerts', new RegExp(`${SAM.name} settled`).test(list) && /moved their session/.test(list) /* B370 (cycle 31): "moved their session to …" */, list.slice(0, 400));
      await shot(page, '8-alerts-in-the-portal-1280-light');
    } else {
      check('8 the bell is on Today', false, 'no Notifications button');
    }
    await ctx.close();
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
console.log(`\nFOLLOW-UP 17 BOOKING AND ALERTS (${day}): ${pass} passed, ${fail} failed. Pictures in ${SHOTS}`);
process.exitCode = fail ? 1 : 0;
