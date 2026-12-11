// Cycle 35, helper "book" (build list B467, B466, B477, B476; B470 is in tests/coach/time-pick.mjs), in the browser
// on the LOCAL STAND-IN only, one size a run (SIZES=1280 or 390). Invented people from the seed: Alex Morgan's practice
// (the owner, walked as c01 Rowan in London or c04 Joaquín in Chicago, PERSONA=c01|c04), Ava Lindqvist (paused, no end
// yet), Chloe Martin (a client the coach pauses here), Jordan Lee (a UK client).
//
//   pause  B467 (NEXT.md 10 Dec 15:22 answer 1; migration 195). Ava's one-click booking link and her My coaching say
//          "Coaching is paused. Ask Alex if you’d like a session." with no times; given an end, "Coaching is paused
//          until Fri 15 Jan. Ask Alex if you’d like a session before then."; the database refuses a booking inside the
//          pause by the link (link_book) and by her own (my_session_book) with 'paused', and books nothing.
//   c15    C15 walked: the coach pauses Chloe's agreement from its page (Pause coaching › from › until › Pause coaching),
//          then Chloe opens My coaching › Book a session and is told it's paused until the pause's last day, no times;
//          the coach then books Chloe in from the calendar (Add a session), which the pause never stops.
//   times  B466 (12:22): a call with a client in another zone names both places on the month's day list, the day list
//          (the Schedule on a phone) and the item: "16:00 UK" under the name and "10:00 Chicago" as its time; the item
//          "Jordan’s time: 16:00 UK · your time: 10:00 Chicago.", never a bare "10:00".
//   every  B477 (rule 2): Add to calendar › More options › Repeats: Custom; Every is a stepper (Repeat more often),
//          never a box to type in; Every 3 weeks reads "Every 3 weeks" and saves interval 3.
//   toast  B476: a toast over Settings' side list (laptop) and over Contacts' table (phone) covers nothing that's fixed
//          or stuck in place (tests/phase5/toasts.mjs's toastCovers), the toast's test event raised with real words.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:55100 APP_URL=http://127.0.0.1:4710 SIZES=1280|390 PERSONA=c01|c04 [PARTS=...]
//     [RUN=1] [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/c35/book.mjs   (run-suites: c35-book)
// It writes to the stand-in. Prints page words and counts only, never a token. Browsers are muted (register.mjs).
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { addDays, dayKeyWords, instantAt, wallClock } from '../../src/lib/time/index.js';
import { toastCovers } from '../phase5/toasts.mjs';
import { designProblems } from '../design/design-rules.mjs';
import { ANON_KEY } from '../scale/local-keys.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55100').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4710').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PERSONA = process.env.PERSONA || 'c01';
const PARTS = (process.env.PARTS || 'pause,c15,times,every,toast').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle35-shots/book');
mkdirSync(SHOTS, { recursive: true });
const CASTS = { c01: { coachFirst: 'Rowan', home: 'Europe/London' }, c04: { coachFirst: 'Joaquín', home: 'America/Chicago' } };
const CAST = CASTS[PERSONA];
if (!CAST) { console.error('PERSONA is c01 or c04.'); process.exit(2); }
const OWNER = 'local-coach-owner@example.com';

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => {
  const r = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json().catch(() => null);
  if (r && r.error) throw new Error(`exec: ${String(r.error).slice(0, 300)}`);
  return r;
};
const qv = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<token>').replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 400)}` : ''}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await wait(300); } };
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
let step = 0;
const shot = async (page, name) => { step += 1; await page.screenshot({ path: join(SHOTS, `${PERSONA}-${SIZE}-r${RUN}-${String(step).padStart(2, '0')}-${name}.png`) }).catch(() => {}); };
const text = async (loc) => ((await loc.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();

const coach = (await sql(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`))?.[0];
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const sessionOf = async (email, aal2 = false) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}${aal2 ? '&aal=aal2' : ''}`)).json();
const client = async (email) => (await sql(`select p.id, p.name, p.email, p.time_zone, (select a.id from public.agreements a where a.profile_id = p.id and a.kind = 'coaching' and a.status = 'signed' order by a.created_at desc limit 1) as agreement_id from public.client_profiles p where p.coach_id = '${C}' and lower(p.email) = ${qv(email)} limit 1`))?.[0];
const AVA = await client('polish-client-23@example.com');
const CHLOE = await client('polish-client-13@example.com');
const JORDAN = await client('local-org-client@example.com');
if (!AVA?.agreement_id || !CHLOE?.agreement_id || !JORDAN) { console.error('Ava, Chloe or Jordan is missing from the seed.'); process.exit(2); }

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { coachSide = false, zone = CAST.home } = {}) {
  const sess = email ? await sessionOf(email, coachSide) : null;
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB' });
  if (sess) await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  await ctx.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    return route.fallback();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  return { ctx, page };
}
const go = async (page, path, ms = 1200) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app, .ui-root', { timeout: 25000 }); await settle(page, ms); };
const today = wallClock(new Date(), 'Europe/London').date;
const fridayOnOrAfter = (k) => { let d = k; while (new Date(`${d}T12:00:00Z`).getUTCDay() !== 5) d = addDays(d, 1); return d; };
const asRest = async (path, body, token = null) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${token || ANON_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json().catch(() => null);
};
const bookLink = async (who) => (await sql(`select public.link_make_for('${C}', '${who.id}', 'book', null) ->> 'token' as token`))?.[0]?.token;
const timesShown = async (page) => page.locator('.ds-tp, [role=listbox], .cc-book-times, .cc-book-day, .ds-monthgrid, .coaching-times').count();
const clientFirst = 'Alex'; // the seed's owner as clients know him (display_first_name is set below per run for the coach's side)

try {
  await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', '${CAST.home}') on conflict (coach_id) do update set time_zone = '${CAST.home}', calendars = coalesce(public.coach_settings.calendars, '{}'::jsonb) - 'travel_zone'`);
  await exec(`update public.coaches set display_first_name = 'Alex' where id = '${C}'`);

  // ================================================================ B467: Ava, paused
  if (PARTS.includes('pause')) {
    await exec(`update public.agreements set paused_from = ${qv(addDays(today, -60))}, paused_to = null where id = '${AVA.agreement_id}';
      delete from public.coach_sessions where profile_id = '${AVA.id}' and starts_at > now();`);
    const token = await bookLink(AVA);
    const OPEN_ENDED = `Coaching is paused. Ask ${clientFirst} if you’d like a session.`;
    // The one-click booking link, signed out (as she opens it from her email).
    {
      const { ctx, page } = await pageAs(null, { zone: 'Europe/London' });
      await go(page, `/l/${token}`, 1500);
      const words = await text(page.locator('main, .ui-root').first());
      check(`B467 ${SIZE}: Ava's booking link says "${OPEN_ENDED}"`, words.includes(OPEN_ENDED), words.slice(0, 300));
      check(`B467 ${SIZE}: ... with no times and no Book button`, (await page.getByRole('button', { name: /^Book/ }).count()) === 0 && (await page.getByRole('option').count()) === 0 && !/Choose a day|Session \d+ of/.test(words), words.slice(0, 300));
      await shot(page, 'b467-link-open-ended');
      // Given an end: "until Fri …".
      const to = fridayOnOrAfter(addDays(today, 30));
      await exec(`update public.agreements set paused_to = ${qv(to)} where id = '${AVA.agreement_id}'`);
      await go(page, `/l/${token}`, 1500);
      const dated = `Coaching is paused until ${dayKeyWords(to, { year: true, today })}. Ask ${clientFirst} if you’d like a session before then.`;
      const w2 = await text(page.locator('main, .ui-root').first());
      check(`B467 ${SIZE}: with an end, "${dated}"`, w2.includes(dated), w2.slice(0, 300));
      await shot(page, 'b467-link-dated');
      await ctx.close();
      // The database refuses a booking inside the pause, by the link and by her own.
      const inside = instantAt(addDays(today, 5), '12:00', 'Europe/London').toISOString();
      const viaLink = await asRest('rpc/link_book', { p_token: token, p_start: inside, p_minutes: null });
      check(`B467 ${SIZE}: link_book inside the pause is refused with paused`, viaLink?.status === 'paused' && viaLink?.paused_to === to, JSON.stringify(viaLink));
      const ava = await sessionOf(AVA.email);
      const own = await asRest('rpc/my_session_book', { p_start: inside, p_minutes: null }, ava.access_token);
      check(`B467 ${SIZE}: my_session_book inside the pause is refused with paused`, own?.status === 'paused', JSON.stringify(own));
      const state = await asRest('rpc/my_booking_state', {}, ava.access_token);
      check(`B467 ${SIZE}: my_booking_state says paused until ${to}`, state?.status === 'paused' && state?.paused_to === to, JSON.stringify(state));
      const times = await asRest('rpc/link_times', { p_token: token, p_from: new Date().toISOString(), p_to: new Date(Date.now() + 28 * 864e5).toISOString(), p_minutes: null });
      check(`B467 ${SIZE}: the link offers no time inside the pause`, Array.isArray(times) && times.length === 0, JSON.stringify(times).slice(0, 200));
      const booked = (await sql(`select count(*)::int as n from public.coach_sessions where profile_id = '${AVA.id}' and starts_at > now()`))?.[0]?.n;
      check(`B467 ${SIZE}: nothing was booked`, booked === 0, String(booked));
    }
    // Her own My coaching › Book a session.
    {
      const { ctx, page } = await pageAs(AVA.email, { zone: 'Europe/London' });
      await go(page, '/coaching', 2000);
      const book = page.getByRole('button', { name: 'Book a session' }).first();
      if (await book.count()) { await book.click(); await settle(page, 1200); }
      const line = page.locator('[data-line="paused"]').first();
      const said = await text(line);
      const to = (await sql(`select paused_to::text as d from public.agreements where id = '${AVA.agreement_id}'`))?.[0]?.d;
      const dated = `Coaching is paused until ${dayKeyWords(to, { year: true, today })}. Ask ${clientFirst} if you’d like a session before then.`;
      check(`B467 ${SIZE}: My coaching › Book a session says "${dated}"`, said === dated, said || (await text(page.locator('.ui-root').first())).slice(0, 300));
      check(`B467 ${SIZE}: ... with no times and no Book my session`, (await page.getByRole('button', { name: /^Book my session|^Book .*\d{2}:\d{2}/ }).count()) === 0 && (await page.getByRole('option').count()) === 0, '');
      await shot(page, 'b467-my-coaching');
      await ctx.close();
    }
    await exec(`update public.agreements set paused_to = null where id = '${AVA.agreement_id}'`);
  }

  // ================================================================ C15: the coach pauses Chloe, Chloe tries to book
  if (PARTS.includes('c15')) {
    await exec(`update public.agreements set paused_from = null, paused_to = null, ending_on = null, ending_by = null where id = '${CHLOE.agreement_id}';
      delete from public.coach_sessions where profile_id = '${CHLOE.id}' and starts_at > now();`);
    let from = null; let to = null;
    {
      const { ctx, page } = await pageAs(OWNER, { coachSide: true });
      await go(page, `/coach/agreements/${CHLOE.agreement_id}`, 2000);
      await shot(page, 'c15-agreement');
      const open = page.getByRole('button', { name: /Pause coaching/ }).first();
      check(`C15 ${SIZE}: Chloe's agreement offers Pause coaching`, (await open.count()) > 0);
      await open.click();
      await settle(page, 700);
      // Pause from when? (one tap moves on), then Until when?
      for (const q of ['Pause from when?', 'Until when?']) {
        const group = page.getByRole('radiogroup', { name: q }).first();
        await group.waitFor({ timeout: 10000 });
        await group.getByRole('radio').first().click();
        await settle(page, 700);
      }
      await shot(page, 'c15-check');
      const go2 = page.getByRole('button', { name: 'Pause coaching' }).last();
      await go2.click();
      const row = await until(async () => { const r = (await sql(`select paused_from::text as f, paused_to::text as t from public.agreements where id = '${CHLOE.agreement_id}'`))?.[0]; return r?.f ? r : null; });
      from = row?.f; to = row?.t;
      check(`C15 ${SIZE}: the pause is kept (${from} to ${to})`, Boolean(from && to), JSON.stringify(row));
      await settle(page, 800);
      await shot(page, 'c15-paused');
      await ctx.close();
    }
    // Chloe tries to book while the pause runs (moved to start today so it's running now, as a coach's "from today" would).
    // B535 (cycle 39): "today" for a pause is the coach's day, not London's: an agreement's pause runs by the day on the
    // coach's clock (195's _client_pause_at, both days included). For c04 Joaquín in Chicago, near midnight London is
    // still yesterday there, so a pause moved to start on London's date hadn't started yet on the database's reading.
    const coachToday = wallClock(new Date(), CAST.home).date;
    if (from && to) {
      if (from > coachToday) await exec(`update public.agreements set paused_from = ${qv(coachToday)} where id = '${CHLOE.agreement_id}' and paused_to > ${qv(coachToday)}`);
      const { ctx, page } = await pageAs(CHLOE.email, { zone: 'Europe/London' });
      await go(page, '/coaching', 2000);
      // B547 (cycle 40): while paused, My coaching shows the paused line as it opens, with no Book a session to press.
      const bookAt = page.getByRole('button', { name: 'Book a session' }).first();
      if (await bookAt.count()) { await bookAt.click(); await settle(page, 1200); }
      const said = await text(page.locator('[data-line="paused"]').first());
      const want = `Coaching is paused until ${dayKeyWords(to, { year: true, today })}. Ask ${clientFirst} if you’d like a session before then.`;
      check(`C15 ${SIZE}: Chloe's Book a session says "${want}"`, said === want, said);
      check(`C15 ${SIZE}: ... and shows no times`, (await page.getByRole('option').count()) === 0 && (await page.getByRole('button', { name: /^Book my session/ }).count()) === 0);
      await shot(page, 'c15-client-paused');
      await ctx.close();
      // The coach can still book Chloe in (the host's choice, as Calendly): the coach's own save of a session inside the
      // pause, as the coach portal's Add a session saves it (signed in as the coach, under the row rules), goes in.
      const inside = instantAt(addDays(today, 2), '11:00', CAST.home).toISOString();
      const coachTok = (await sessionOf(OWNER, true)).access_token;
      const r = await fetch(`${API}/rest/v1/coach_sessions`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${coachTok}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ id: crypto.randomUUID(), coach_id: C, profile_id: CHLOE.id, kind: 'coaching', starts_at: inside, minutes: 60 }) });
      check(`C15 ${SIZE}: the coach can still book Chloe in during the pause`, r.status === 201, `${r.status} ${(await r.text()).slice(0, 200)}`);
      await exec(`delete from public.coach_sessions where profile_id = '${CHLOE.id}' and starts_at = ${qv(inside)}`);
    }
    await exec(`update public.agreements set paused_from = null, paused_to = null where id = '${CHLOE.agreement_id}'`);
  }

  // ================================================================ B466: both times name their place
  if (PARTS.includes('times')) {
    // A call with Jordan (UK) at 10:00 on the coach's clock; for a London coach, Jordan is given a Chicago home instead.
    const coachZone = CAST.home;
    const jordanZone = coachZone === 'Europe/London' ? 'America/Chicago' : 'Europe/London';
    await exec(`update public.client_profiles set time_zone = ${qv(jordanZone)} where id = '${JORDAN.id}'`);
    let day = addDays(today, 8);
    while ([0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay())) day = addDays(day, 1);
    const starts = instantAt(day, '10:00', coachZone);
    const sid = crypto.randomUUID(); const iid = crypto.randomUUID();
    await exec(`delete from public.coach_cal_items where coach_id = '${C}' and title = 'Jordan Lee' and starts_at::date = ${qv(day)};
      insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values ('${sid}', '${C}', '${JORDAN.id}', 'coaching', ${qv(starts.toISOString())}, 60);
      insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id, notice_starts_at, notice_sent_at)
        values ('${iid}', '${C}', 'client_call', 'work', 'Jordan Lee', ${qv(starts.toISOString())}, ${qv(new Date(starts.getTime() + 3600000).toISOString())}, ${qv(jordanZone)}, 'zoom', '${JORDAN.id}', '${sid}', ${qv(starts.toISOString())}, now() - interval '3 days');
      update public.coach_session_notices set done_at = now() where item_id = '${iid}' and done_at is null;`);
    const mine = `10:00 ${coachZone === 'Europe/London' ? 'UK' : 'Chicago'}`;
    const theirs = wallClock(starts, jordanZone);
    // B500 (cycle 37): every second time on a coach screen is 24-hour ("04:00 Chicago"), never "4:00 am".
    const theirsWords = jordanZone === 'America/Chicago' ? `${theirs.time} Chicago` : `${theirs.time} UK`;
    const { ctx, page } = await pageAs(OWNER, { coachSide: true });
    // The month's day list.
    await go(page, `/coach/calendar?view=month&day=${day}`, 1800);
    const row = page.locator('.ds-li', { hasText: 'Jordan Lee' }).first();
    await until(async () => (await row.count()) > 0, 10000);
    const rowWords = await text(row);
    check(`B466 ${PERSONA} ${SIZE}: the month's day list names both places ("${theirsWords}" and "${mine}")`, rowWords.includes(theirsWords) && rowWords.includes(mine), rowWords);
    check(`B466 ${PERSONA} ${SIZE}: ... never a bare 10:00`, !new RegExp(`10:00(?! ${mine.split(' ')[1]})`).test(rowWords), rowWords);
    await shot(page, 'b466-month');
    // The day list (the Schedule on a phone; the day's list on a laptop).
    await go(page, `/coach/calendar?view=${PHONE ? 'schedule' : 'day'}&day=${day}`, 1800);
    const words = await text(page.locator('.cc-sched, .cc-cal').first());
    check(`B466 ${PERSONA} ${SIZE}: the day view names the coach's place beside the client's`, words.includes(theirsWords) && words.includes(mine.split(' ')[1]), words.slice(0, 400));
    await shot(page, 'b466-day');
    // The item.
    await go(page, `/coach/calendar?view=month&day=${day}`, 1500);
    await page.locator('.ds-li', { hasText: 'Jordan Lee' }).first().click();
    const panel = page.locator('.ds-dialog[role=dialog]').last();
    await panel.waitFor();
    await settle(page, 500);
    // The session's panel (the brief): "Fri 18 Dec, 10:00 Chicago time" beside "16:00 UK time".
    const meta = await text(panel.locator('.cc-brief-meta').first());
    check(`B466 ${PERSONA} ${SIZE}: the session's panel names both places ("${mine} time" and "${theirsWords} time")`, meta.includes(`${mine} time`) && meta.includes(`${theirsWords} time`), meta);
    await shot(page, 'b466-brief');
    // Edit the call: "Jordan’s time: 16:00 UK · your time: 10:00 Chicago."
    await panel.getByRole('button', { name: 'Edit the call' }).first().click();
    await settle(page, 900);
    const both = await text(page.locator('.ds-dialog[role=dialog]').last().locator('[data-line="both-times"]').first());
    check(`B466 ${PERSONA} ${SIZE}: the call says "Jordan’s time: ${theirsWords} · your time: ${mine}."`, both === `Jordan’s time: ${theirsWords} · your time: ${mine}.`, both);
    await shot(page, 'b466-item');
    await ctx.close();
    await exec(`delete from public.coach_cal_items where id = '${iid}'; delete from public.coach_sessions where id = '${sid}'; update public.client_profiles set time_zone = 'Europe/London' where id = '${JORDAN.id}';`);
  }

  // ================================================================ B477: a custom repeat's Every is picked
  if (PARTS.includes('every')) {
    const TITLE = 'Supervision with Priya';
    await exec(`delete from public.coach_cal_items where coach_id = '${C}' and title = ${qv(TITLE)}`);
    const { ctx, page } = await pageAs(OWNER, { coachSide: true });
    await go(page, `/coach/calendar?day=${addDays(today, 3)}`, 1800);
    const settingsLink = page.locator('.cc-cal-settings-link').first();
    if ((await settingsLink.count()) && (await settingsLink.getAttribute('aria-expanded')) !== 'true') { await settingsLink.click(); await settle(page, 300); }
    await page.getByRole('button', { name: 'Add to calendar' }).first().click();
    const panel = page.locator('.ds-dialog[role=dialog]').last();
    await panel.waitFor();
    await settle(page, 500);
    await panel.getByLabel('Title').fill(TITLE);
    await panel.getByRole('button', { name: 'More options' }).click();
    await settle(page, 300);
    await panel.getByRole('combobox', { name: 'Repeats' }).click().catch(async () => { await panel.getByLabel('Repeats').click(); });
    await page.getByRole('option', { name: 'Custom' }).click();
    await settle(page, 300);
    check(`B477 ${SIZE}: Every is a stepper, never a box to type in`, (await panel.getByRole('group', { name: 'Every' }).count()) === 1 && (await panel.getByRole('textbox', { name: 'Every' }).count()) === 0);
    await panel.getByRole('button', { name: 'Repeat more often' }).click();
    await panel.getByRole('button', { name: 'Repeat more often' }).click();
    await settle(page, 200);
    const shown = await text(panel.locator('[data-field="every"] output').first());
    check(`B477 ${SIZE}: pressed twice, Every shows 3`, shown === '3', shown);
    const note = await text(panel.locator('.cc-note').last());
    check(`B477 ${SIZE}: the rule reads "Every 3 weeks …"`, /Every 3 weeks/.test(note), note);
    await shot(page, 'b477-every');
    await panel.getByRole('button', { name: 'Save' }).click();
    const saved = await until(async () => (await sql(`select repeat_rule from public.coach_cal_items where coach_id = '${C}' and title = ${qv(TITLE)} limit 1`))?.[0]);
    check(`B477 ${SIZE}: it saves every 3 weeks`, Number(saved?.repeat_rule?.interval) === 3 && saved?.repeat_rule?.every === 'week', JSON.stringify(saved));
    await ctx.close();
    await exec(`delete from public.coach_cal_items where coach_id = '${C}' and title = ${qv(TITLE)}`);
  }

  // ================================================================ B476: a toast never sits over what's stuck in place
  if (PARTS.includes('toast')) {
    const { ctx, page } = await pageAs(OWNER, { coachSide: true });
    const raise = (message, undo = false) => page.evaluate(([m, u]) => window.dispatchEvent(new CustomEvent('clarity-test-toast', { detail: { message: m, undo: u } })), [message, undo]);
    const places = PHONE
      ? [['/coach/network?tab=table', 'Saved.', true, 'contacts-table']]
      : [['/coach/settings/calendars', 'Your call with Sam Carter starts at 12:30.', false, 'settings-calendars'], ['/coach/settings/booking', 'Your call with Sam Carter starts at 12:30.', false, 'settings-booking']];
    for (const [path, words, undo, name] of places) {
      for (const where of ['top', 'end']) {
        await go(page, path, 1800);
        if (where === 'end') { await page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight)); await settle(page, 400); }
        await raise(words, undo);
        await settle(page, 1200);
        // toastCovers (the coach UI tester's own check: a control fixed or sticky under the toast), less what the page's
        // own strip already hides (a row that scrolled into the room the page keeps under the toast, as a docked
        // snackbar's page does), and the design check's toast-clear (content under the toast).
        const covered = await page.evaluate(toastCovers);
        const hidden = await page.evaluate(() => {
          const strip = document.querySelector('.ds-toast-strip')?.getBoundingClientRect();
          if (!strip) return [];
          const out = [];
          for (const el of document.querySelectorAll('a[href], button, [role=button], [role=link]')) {
            const r = el.getBoundingClientRect();
            if (r.width && r.height && r.top >= strip.top - 1 && r.bottom <= strip.bottom + 1 + r.height && r.top < strip.bottom && document.elementFromPoint(r.left + r.width / 2, Math.min(r.bottom - 1, strip.bottom - 1))?.closest('.ds-toast-strip, .ds-toast-region, .ds-toast-layer')) out.push(`"${(el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30)}"`);
          }
          return out;
        });
        const held = covered.filter((c) => !hidden.some((h) => c.endsWith(h)));
        const design = (await page.evaluate(designProblems, { phone: PHONE })).problems.filter((x) => x.startsWith('toast-clear'));
        const showing = await page.locator('.ds-toast-region .ds-toast').count();
        check(`B476 ${SIZE}: "${words}" on ${name} (page at its ${where}) covers nothing held in place, nothing to read`, showing > 0 && held.length === 0 && design.length === 0, [...held, ...design].slice(0, 4).join('; '));
        await shot(page, `b476-${name}-${where}`);
        await page.waitForTimeout(5500);
      }
    }
    await ctx.close();
  }
} catch (e) {
  check('the suite ran to its end', false, e.message);
}
await browser.close();
check(`no page errors (${SIZE})`, errors.length === 0, [...new Set(errors)].slice(0, 3).join(' | '));
console.log(`\nC35 BOOK ${PERSONA} ${SIZE} run ${RUN}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
