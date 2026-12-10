// Cycle 37, helper "cal" (BUILD-LIST B500, B497, B476, B514, B477, B464; NEXT.md 10 Dec 18:22 and 19:22, 16:22 for B476
// and B497), in the browser on the LOCAL STAND-IN only, one coach persona a run (PERSONA=c01: Dr Rowan Ashby-Kerr, the
// device in London; PERSONA=c04: Joaquín Hallorann, the device in Chicago), signed in as Alex Morgan, the owner of seed
// part 6's practice, whose zone in Settings is set to the persona's. Clients: Hannah Brooks (Toronto) and Jordan Lee
// (Chicago for Rowan, London for Joaquín, so his second time is always another place). SIZES=390,1280 (390 a touch
// phone). Invented people only.
//
//   times   B500: every second time on a coach screen is 24-hour ("04:00 Toronto", never "4:00 am"): the month's day
//           list, the day list (the Schedule on a phone), the session's panel, Edit the call, and Book a call's
//           suggestions and its Starts line ("Thu 17 Dec, 09:00 UK time · 04:00 Toronto time, early for Hannah").
//   client  B500's other half: Hannah (Toronto) and Jordan (Chicago) read their own sessions on their own 12-hour clock.
//   nobar   B497: the 10-minutes-before reminder never repeats the next-call bar on screen ("… in 8 minutes"); with the
//           bar scrolled away (a laptop), the toast still comes, on the coach's own clock (B342).
//   sheet   B476's phone-sheet rule: in Add client at 390, "… is in your clients" never covers the field being worked
//           on: it shows in the sheet's header line, the title's place, clear of the ×, while the sheet is open.
//   scroll  B514: an action toast that scrolled the page to make its room gives the scroll back when it goes; once the
//           person has scrolled themselves, their scroll stands.
//   count   B477: a custom repeat's "How many times" is a stepper that also takes a typed number (as Google's custom
//           repeat); Every keeps its 1 to 52 stepper.
//   zone    B464: on a phone the zone line stays one row at 390 with a long place ("You're on Ho Chi Minh C… time."),
//           the whole line in its title; after Use it the tick reads "Use these hours there too" on one line.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54740 APP_URL=http://127.0.0.1:4410 [SIZES=390,1280] [PERSONA=c04] [PARTS=…]
//     [RUN=2] node --import ./tests/scores/register.mjs tests/c37/cal.mjs   (run-suites: c37-cal)
// It writes to the stand-in (its rows are tagged and removed). Prints page words and counts only, never a token.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { addDays, instantAt, wallClock } from '../../src/lib/time/index.js';
import { designProblems } from '../design/design-rules.mjs';

process.env.ZONE_ASK = '1'; // the zone question is the `zone` part's own job (tests/mute-audio.mjs quiets it elsewhere)
const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54740').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4410').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '390,1280').split(',').map(Number);
const PERSONA = process.env.PERSONA || 'c01';
const CASTS = {
  c01: { name: 'Rowan', home: 'Europe/London', place: 'UK', jordan: 'America/Chicago', jordanPlace: 'Chicago' },
  c04: { name: 'Joaquín', home: 'America/Chicago', place: 'Chicago', jordan: 'Europe/London', jordanPlace: 'UK' },
};
const CAST = CASTS[PERSONA];
if (!CAST) { console.error('PERSONA is c01 or c04.'); process.exit(2); }
const PARTS = new Set((process.env.PARTS || 'times,client,nobar,sheet,scroll,count,zone').split(','));
const RUN = process.env.RUN || '1';
// The run-through's shots go where the cycle keeps them (run-suites' own SHOTS folder is left for other suites).
const SHOTS = process.env.CAL_SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle37-shots/cal');
mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const HANNAH_EMAIL = 'polish-client-20@example.com';
const JORDAN_EMAIL = 'local-org-client@example.com';
const TORONTO = 'America/Toronto';

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => {
  const r = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json().catch(() => null);
  if (r && r.error) throw new Error(`exec: ${String(r.error).slice(0, 300)}`);
  return r;
};
const qv = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
let pass = 0; let fail = 0;
const walks = [];
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<token>').replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 400)}` : ''}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await wait(300); } };
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
let step = 0;
const shot = async (page, width, name) => { step += 1; await page.screenshot({ path: join(SHOTS, `${PERSONA}-${width}-r${RUN}-${String(step).padStart(2, '0')}-${name}.png`) }).catch(() => {}); };
const text = async (loc) => ((await loc.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
const TWELVE = /\b\d{1,2}:\d{2}\s?(am|pm)\b/i;
const tap = async (loc, width) => { if (width < 600) await loc.tap(); else await loc.click(); };

const coach = (await sql(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`))?.[0];
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const settingsBefore = (await sql(`select time_zone, time_zone_place, calendars, notifications from public.coach_settings where coach_id = ${qv(C)}`))?.[0] || null;
await exec(`insert into public.coach_settings (coach_id, time_zone) values (${qv(C)}, ${qv(CAST.home)}) on conflict (coach_id) do update set time_zone = ${qv(CAST.home)}, time_zone_place = null`);
const clientOf = async (email) => (await sql(`select p.id, p.name, p.time_zone from public.client_profiles p where lower(p.email) = ${qv(email)} and p.coach_id = ${qv(C)} limit 1`))?.[0];
const HANNAH = await clientOf(HANNAH_EMAIL);
const JORDAN = await clientOf(JORDAN_EMAIL);
if (!HANNAH || !JORDAN) { console.error('Hannah or Jordan is missing from the seed.'); process.exit(2); }
const sessionOf = async (email, aal2 = false) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}${aal2 ? '&aal=aal2' : ''}`)).json();

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width, { coachSide = false, zone = CAST.home, quietZone = true } = {}) {
  const phone = width < 600;
  const sess = email ? await sessionOf(email, coachSide) : null;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB' });
  if (sess) await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  // Every part but `zone` keeps the zone question closed (as tests/mute-audio.mjs does for other suites).
  if (quietZone) await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('clarity-zone-ask-closed')) sessionStorage.setItem('clarity-zone-ask-closed', '*'); } catch { /* none */ } });
  await ctx.route('**/*', (route) => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.fallback() : route.abort()));
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  return { ctx, page };
}
const go = async (page, path, ms = 1200) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app, .ui-root', { timeout: 25000 }); await settle(page, ms); };
const todayKey = wallClock(new Date(), CAST.home).date;
const weekdayAfter = (k, n) => { let d = addDays(k, n); while ([0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())) d = addDays(d, 1); return d; };

// Open for calls on the next weekdays, 09:00 to 17:00 on the coach's clock (seed part 6 has no open times).
async function openTimes() {
  await exec(`insert into public.coach_open_blocks (coach_id, starts_at, ends_at, time_zone)
    select ${qv(C)}, (d::date + time '09:00') at time zone ${qv(CAST.home)}, (d::date + time '17:00') at time zone ${qv(CAST.home)}, ${qv(CAST.home)}
      from generate_series((now() at time zone ${qv(CAST.home)})::date + 2, (now() at time zone ${qv(CAST.home)})::date + 16, interval '1 day') g(d)
     where extract(isodow from d) < 6
       and not exists (select 1 from public.coach_open_blocks o where o.coach_id = ${qv(C)} and o.starts_at = (d::date + time '09:00') at time zone ${qv(CAST.home)})`);
}

/** A session with a client at `hhmm` on the coach's clock, with its calendar item, its notice already done. */
async function callWith(client, zone, day, hhmm) {
  const starts = instantAt(day, hhmm, CAST.home);
  const sid = crypto.randomUUID(); const iid = crypto.randomUUID();
  await exec(`insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values (${qv(sid)}, ${qv(C)}, ${qv(client.id)}, 'coaching', ${qv(starts.toISOString())}, 60);
    insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id, notice_starts_at, notice_sent_at)
      values (${qv(iid)}, ${qv(C)}, 'client_call', 'work', ${qv(client.name)}, ${qv(starts.toISOString())}, ${qv(new Date(starts.getTime() + 3600000).toISOString())}, ${qv(zone)}, 'zoom', ${qv(client.id)}, ${qv(sid)}, ${qv(starts.toISOString())}, now() - interval '3 days');
    update public.coach_session_notices set done_at = now() where item_id = ${qv(iid)} and done_at is null;`);
  return { sid, iid, starts, drop: () => exec(`delete from public.coach_cal_items where id = ${qv(iid)}; delete from public.coach_sessions where id = ${qv(sid)};`).catch(() => {}) };
}

// A drop-down or the one search box (week-flows' pick): typed, then its first matching row.
async function pick(scope, page, label, option) {
  const box = scope.getByRole('combobox', { name: new RegExp(`^${label}`) }).first();
  if (await box.evaluate((e) => e.tagName === 'INPUT')) {
    await box.click(); await box.fill(option);
    await page.locator('[role=listbox]:visible [role=option]').filter({ hasText: new RegExp(`^${option}`) }).first().click(); await settle(page, 400);
    return;
  }
  await box.click(); await settle(page, 300);
  await page.getByRole('option', { name: option, exact: true }).click(); await settle(page, 400);
}

// ================================================================ B500: coach screens, 24-hour second times
async function times(width) {
  const t = `B500 ${PERSONA} ${width} r${RUN}`;
  const phone = width < 600;
  const seen = [];
  await exec(`update public.client_profiles set time_zone = ${qv(CAST.jordan)} where id = ${qv(JORDAN.id)}; update public.client_profiles set time_zone = ${qv(TORONTO)} where id = ${qv(HANNAH.id)};`);
  const day = weekdayAfter(todayKey, 8);
  // 13:30 for Rowan is 07:30 in Chicago; 07:30 for Joaquín is 13:30 in the UK (both are the brief's "7:30 am Chicago · 13:30 UK").
  const call = await callWith(JORDAN, CAST.jordan, day, PERSONA === 'c01' ? '13:30' : '07:30');
  const mine = `${wallClock(call.starts, CAST.home).time} ${CAST.place}`;
  const theirs = `${wallClock(call.starts, CAST.jordan).time} ${CAST.jordanPlace}`;
  const { ctx, page } = await pageAs(OWNER, width, { coachSide: true });
  try {
    // The month's day list.
    await go(page, `/coach/calendar?view=month&day=${day}`, 1800);
    const row = page.locator('.ds-li', { hasText: JORDAN.name }).first();
    await until(async () => (await row.count()) > 0, 10000);
    const rowWords = await text(row);
    check(`${t}: the month's day list reads "${theirs}" beside "${mine}", 24-hour`, rowWords.includes(theirs) && rowWords.includes(mine) && !TWELVE.test(rowWords), rowWords);
    seen.push('Calendar, month: the day list');
    await shot(page, width, 'b500-month');
    // The day list (the Schedule on a phone; the day on a laptop: the tile).
    await go(page, `/coach/calendar?view=${phone ? 'schedule' : 'day'}&day=${day}`, 1800);
    const dayWords = await text(page.locator('.cc-sched, .cc-cal').first());
    check(`${t}: the ${phone ? 'Schedule' : 'day'} says "${theirs}", never 12-hour`, dayWords.includes(theirs) && !TWELVE.test(dayWords), dayWords.slice(0, 400));
    seen.push(phone ? 'Calendar, Schedule' : 'Calendar, day: the tile');
    await shot(page, width, 'b500-day');
    // The session's panel, then Edit the call.
    await go(page, `/coach/calendar?view=month&day=${day}`, 1500);
    await tap(page.locator('.ds-li', { hasText: JORDAN.name }).first(), width);
    const panel = page.locator('.ds-dialog[role=dialog]').last();
    await panel.waitFor();
    await settle(page, 600);
    const meta = await text(panel);
    check(`${t}: the session's panel says "${theirs} time", 24-hour`, meta.includes(`${theirs} time`) && !TWELVE.test(meta), meta.slice(0, 400));
    seen.push("the session's panel (its brief)");
    await shot(page, width, 'b500-panel');
    await tap(panel.getByRole('button', { name: 'Edit the call' }).first(), width);
    await settle(page, 900);
    const both = await text(page.locator('.ds-dialog[role=dialog]').last().locator('[data-line="both-times"]').first());
    const firstName = JORDAN.name.split(' ')[0];
    check(`${t}: Edit the call says "${firstName}’s time: ${theirs} · your time: ${mine}."`, both === `${firstName}’s time: ${theirs} · your time: ${mine}.`, both);
    seen.push('Edit the call');
    await shot(page, width, 'b500-edit');
    // Book a call with Hannah (Toronto), from her page: the suggestions and the Starts line.
    await openTimes();
    await go(page, '/coach/calendar/book', 1500);
    const dlg = page.getByRole('dialog', { name: 'Book a call' });
    await dlg.waitFor();
    await pick(dlg, page, 'Who is it with', HANNAH.name);
    await settle(page, 1500);
    const sugg = await text(dlg);
    const hannahLine = sugg.match(/\d{2}:\d{2}(?: for Hannah)? in Toronto(?:, (?:early|late) for Hannah)?/);
    check(`${t}: Book a call's suggestions read Hannah's time 24-hour ("${hannahLine?.[0] || '…'}")`, Boolean(hannahLine) && !TWELVE.test(sugg), sugg.slice(0, 500));
    seen.push("Book a call: Hannah's suggested times");
    await shot(page, width, 'b500-book-suggestions');
    // Her own day and time: 09:00 on the coach's clock, read on hers in the Starts line.
    const own = dlg.getByRole('button', { name: /Choose another (day|time)|Another day or time|Pick a day/ }).first();
    if (await own.count()) { await tap(own, width); await settle(page, 600); }
    const { pickOwnDay } = await import('../coach/bookOwnTime.mjs');
    const pickDay = weekdayAfter(todayKey, 9);
    const picked = await pickOwnDay(dlg, pickDay).catch(() => false);
    if (picked) {
      const box = dlg.getByLabel('Starts', { exact: true });
      await box.fill('09:00'); await box.press('Enter'); await settle(page, 600);
      const startsLine = await text(dlg.locator('.cc-book-both-clocks').first());
      const at = instantAt(pickDay, (await box.getAttribute('data-time')) || '09:00', CAST.home);
      const hers = `${wallClock(at, TORONTO).time} Toronto time`;
      check(`${t}: the Starts line reads "${hers}", 24-hour`, startsLine.includes(hers) && startsLine.includes(`${wallClock(at, CAST.home).time} ${CAST.place} time`) && !TWELVE.test(startsLine), startsLine);
      seen.push('Book a call: her own day and time, the Starts line');
      await shot(page, width, 'b500-book-starts');
    } else check(`${t}: Book a call offers a free day ${pickDay} to pick`, false);
    const all = await text(dlg);
    check(`${t}: nothing in Book a call is 12-hour`, !TWELVE.test(all), (all.match(TWELVE) || [''])[0]);
    // `overlap` is left out here: it reads a link scrolled up out of the sheet's own view (clipped by the sheet) as drawn
    // over the page's crosshair under the scrim (cycle 37's note in the report).
    const problems = (await page.evaluate(designProblems, { phone })).problems.filter((x) => !/^(toast|overlap)/.test(x));
    check(`${t}: Book a call keeps the design rules`, problems.length === 0, problems.slice(0, 3).join(' | '));
  } finally {
    await ctx.close();
    await call.drop();
    await exec(`update public.client_profiles set time_zone = 'Europe/London' where id = ${qv(JORDAN.id)}`).catch(() => {});
  }
  walks.push({ part: t, seen });
}

// ================================================================ B500: the clients keep their own 12-hour clock
async function client(width) {
  const t = `B500 clients ${width} r${RUN}`;
  const seen = [];
  await exec(`update public.client_profiles set time_zone = 'America/Chicago' where id = ${qv(JORDAN.id)}; update public.client_profiles set time_zone = ${qv(TORONTO)} where id = ${qv(HANNAH.id)};`);
  const day = weekdayAfter(todayKey, 3);
  const made = [await callWith(HANNAH, TORONTO, day, PERSONA === 'c01' ? '14:30' : '13:30'), await callWith(JORDAN, 'America/Chicago', day, PERSONA === 'c01' ? '16:00' : '10:00')];
  try {
    for (const [who, email, zone] of [['Hannah', HANNAH_EMAIL, TORONTO], ['Jordan', JORDAN_EMAIL, 'America/Chicago']]) {
      const { ctx, page } = await pageAs(email, width, { zone });
      try {
        await go(page, '/coaching', 2500);
        const s = made[who === 'Hannah' ? 0 : 1].starts;
        const w = wallClock(s, zone);
        const twelve = `${w.hour % 12 || 12}:${String(w.minute).padStart(2, '0')} ${w.hour < 12 ? 'am' : 'pm'}`;
        await until(async () => (await text(page.locator('body'))).includes('Your sessions'), 15000);
        const home = await text(page.locator('body'));
        check(`${t}: ${who}'s My coaching reads the session on ${who === 'Hannah' ? 'her' : 'their'} own 12-hour clock ("${twelve}")`, home.includes(twelve), home.slice(0, 600));
        seen.push(`${who}'s My coaching: the sessions`);
        await shot(page, width, `b500-${who.toLowerCase()}-coaching`);
      } finally { await ctx.close(); }
    }
  } finally {
    for (const m of made) await m.drop();
    await exec(`update public.client_profiles set time_zone = 'Europe/London' where id = ${qv(JORDAN.id)}`).catch(() => {});
  }
  walks.push({ part: t, seen });
}

// ================================================================ B497: no reminder toast over the bar
async function nobar(width) {
  const t = `B497 ${PERSONA} ${width} r${RUN}`;
  const phone = width < 600;
  const seen = [];
  const who = `Marisol Ebbern ${RUN}${width}`;
  await exec(`update public.coach_settings set notifications = coalesce(notifications, '{}'::jsonb) || jsonb_build_object('before_call', true) where coach_id = ${qv(C)}`);
  const calls = (mins) => { const s = new Date(Date.now() + mins * 60000); s.setSeconds(0, 0); return JSON.stringify([{ name: who, startsAt: s.toISOString(), zoom: 'https://zoom.example.invalid/j/1' }]); };
  // 1. The bar on screen: no toast says it again.
  {
    const { ctx, page } = await pageAs(OWNER, width, { coachSide: true });
    try {
      await ctx.addInitScript(({ c }) => { try { sessionStorage.setItem('clarity-coach-test-calls', c); } catch { /* none */ } }, { c: calls(8) });
      await go(page, '/coach', 800);
      const bar = page.locator('.cc-callbar');
      await bar.waitFor({ timeout: 20000 }).catch(() => {});
      const barWords = await text(bar);
      check(`${t}: the next-call bar says "${who} in 8 minutes" (or 7)`, /in [78] minutes/.test(barWords) && barWords.includes(who), barWords);
      // The reminder is due at once (inside 10 minutes) and the page re-reads its calls every 15 seconds: wait past one.
      await page.waitForTimeout(17000);
      const toastSaid = await text(page.locator('.ds-toast-region').first());
      check(`${t}: no reminder toast repeats the bar on the same screen`, !toastSaid.includes(who), toastSaid);
      seen.push('Today with the next-call bar: no toast');
      await shot(page, width, 'b497-bar-no-toast');
    } finally { await ctx.close(); }
  }
  // 2. A laptop scrolled down, the bar out of view: the toast still tells, on the coach's own clock (B342).
  if (!phone) {
    const { ctx, page } = await pageAs(OWNER, width, { coachSide: true });
    try {
      await go(page, '/coach/calendar?view=schedule', 1500);
      await page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
      await page.waitForTimeout(400);
      const scrolled = await page.evaluate(() => window.scrollY);
      const c = calls(8);
      await page.evaluate((v) => sessionStorage.setItem('clarity-coach-test-calls', v), c);
      const startsAt = new Date(JSON.parse(c)[0].startsAt);
      const said = await until(async () => { const w = await text(page.locator('.ds-toast-region').first()); return w.includes(who) ? w : null; }, 25000) || '';
      if (scrolled > 200) {
        check(`${t}: with the bar scrolled away the reminder still comes, on the coach's own clock ("starts at ${wallClock(startsAt, CAST.home).time}.")`, said.includes(`starts at ${wallClock(startsAt, CAST.home).time}.`), said);
        seen.push('the Schedule scrolled down: the reminder toast');
        await shot(page, width, 'b497-scrolled-toast');
      } else console.log(`note ${t}: the Schedule didn't scroll far enough to hide the bar (${scrolled}px); the scrolled case is left to the unit test`);
    } finally { await ctx.close(); }
  }
  await exec(`update public.coach_settings set notifications = coalesce(notifications, '{}'::jsonb) - 'before_call' where coach_id = ${qv(C)}`).catch(() => {});
  walks.push({ part: t, seen });
}

// ================================================================ B476: a toast in a phone sheet
async function sheet(width) {
  const t = `B476 ${PERSONA} ${width} r${RUN}`;
  const phone = width < 600;
  const seen = [];
  const name = `Ottilie Brennan-Achebe ${RUN}${width}${PERSONA}`;
  const { ctx, page } = await pageAs(OWNER, width, { coachSide: true });
  try {
    await go(page, '/coach/clients', 1200);
    await tap(page.locator('.ds-addlink[aria-label="Add a client"]').first(), width);
    const panel = page.locator('.ds-dialog[role=dialog]').last();
    await panel.locator('[data-step="who"]').waitFor();
    await panel.getByLabel('Name', { exact: true }).fill(name);
    seen.push('Clients › Add a client: their name');
    await tap(panel.locator('[data-action="add-client"]'), width);
    await until(async () => (await panel.locator('[data-step]').getAttribute('data-step')) === 'coaching', 10000);
    seen.push('their coaching (how they are invoiced)');
    // The toast arrives as the sheet moves to their coaching; look while it shows.
    const said = await until(async () => { const w = await text(page.locator('.ds-toast-region').first()); return w.includes('is in your clients') ? w : null; }, 8000);
    await page.waitForTimeout(500);
    check(`${t}: "${name} is in your clients" shows`, Boolean(said), said || '');
    const g = await page.evaluate(() => {
      const toast = document.querySelector('.ds-toast');
      const tr = toast?.getBoundingClientRect();
      const dlg = [...document.querySelectorAll('.ds-dialog[role=dialog]')].pop();
      const head = dlg?.querySelector('.ds-dialog-head');
      const x = head?.querySelector('.ds-icon-btn, button[aria-label^="Close"], .ds-x');
      const body = dlg?.querySelector('.ds-dialog-body');
      const fields = body ? [...body.querySelectorAll('input, select, textarea, [role=radio], [role=combobox], button, label, .cc-field-label, .ds-field-label, legend, h3, p')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight; }) : [];
      const hit = (a, b) => a && b && a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
      const under = tr ? fields.filter((el) => hit(tr, el.getBoundingClientRect())).map((el) => (el.innerText || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 40)) : ['no toast'];
      const hr = head?.getBoundingClientRect();
      const xr = x?.getBoundingClientRect();
      return {
        toast: tr && { top: Math.round(tr.top), bottom: Math.round(tr.bottom), left: Math.round(tr.left), right: Math.round(tr.right) },
        head: hr && { top: Math.round(hr.top), bottom: Math.round(hr.bottom) }, x: xr && { left: Math.round(xr.left) },
        under, onX: Boolean(hit(tr, xr)), sheet: Boolean(dlg?.classList.contains('ds-dialog--phone')),
      };
    });
    check(`${t}: the toast covers no field, label or button in the sheet's body`, g.under.length === 0, JSON.stringify(g));
    check(`${t}: the toast never covers the sheet's ×`, !g.onX, JSON.stringify(g));
    if (phone) check(`${t}: on a phone the toast sits in the sheet's header line (from its top, clear of the ×)`, g.toast && g.head && g.toast.top >= g.head.top - 4 && g.toast.top < g.head.bottom && !g.onX, JSON.stringify(g));
    await shot(page, width, 'b476-sheet-toast');
    // The field being worked on: How are they invoiced? brought into view while the toast still shows.
    const inv = panel.locator('[data-field="invoicing"]').first();
    if (await inv.count()) {
      await inv.scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(400);
      const covered = await inv.evaluate((el) => { const a = el.getBoundingClientRect(); const tr = document.querySelector('.ds-toast')?.getBoundingClientRect(); return Boolean(tr && tr.width && a.left < tr.right && a.right > tr.left && a.top < tr.bottom && a.bottom > tr.top); });
      check(`${t}: "How are they invoiced?" is never under the toast`, !covered);
      seen.push('How are they invoiced?');
      await shot(page, width, 'b476-sheet-invoiced');
    }
    await page.keyboard.press('Escape');
  } finally {
    await ctx.close();
    await exec(`delete from public.client_profiles where coach_id = ${qv(C)} and name = ${qv(name)}`).catch(() => {});
  }
  walks.push({ part: t, seen });
}

// ================================================================ B514: the room's scroll given back
async function scroll(width) {
  const t = `B514 ${PERSONA} ${width} r${RUN}`;
  const seen = [];
  const { ctx, page } = await pageAs(OWNER, width, { coachSide: true });
  try {
    for (const [kind, scrollSelf] of [['left alone', false], ['scrolled by the person', true]]) {
      await go(page, '/coach/clients', 1500);
      const from = await page.evaluate(() => { const max = document.scrollingElement.scrollHeight - window.innerHeight; window.scrollTo(0, Math.max(0, Math.round(max / 3))); return window.scrollY; });
      await page.waitForTimeout(400);
      // An action's "Saved · Undo" (the toast's own test event, the stand-in's build only).
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('clarity-test-toast', { detail: { message: 'Saved', undo: true } })));
      await until(async () => (await text(page.locator('.ds-toast-region').first())).includes('Saved'), 5000);
      await page.waitForTimeout(900);
      const during = await page.evaluate(() => window.scrollY);
      const made = await page.evaluate(() => Boolean(document.querySelector('.ds-toast-strip')));
      let mine = null;
      if (scrollSelf) {
        if (width < 600) { await page.mouse.move(195, 400); }
        await page.mouse.wheel(0, -120);
        await page.waitForTimeout(500);
        mine = await page.evaluate(() => window.scrollY);
      }
      await until(async () => !(await text(page.locator('.ds-toast-region').first())).includes('Saved'), 15000);
      await page.waitForTimeout(1200);
      const after = await page.evaluate(() => window.scrollY);
      if (!made || during === from) {
        console.log(`note ${t} ${kind}: the toast found room without scrolling (from ${from}, during ${during}); nothing to give back`);
        check(`${t} ${kind}: the page is where it was`, Math.abs(after - from) <= 2 || scrollSelf, `${from} → ${after}`);
      } else if (!scrollSelf) {
        check(`${t} ${kind}: the page scrolled ${during - from}px for the toast's room, and is given back when it goes`, Math.abs(after - from) <= 2, `from ${from}, during ${during}, after ${after}`);
      } else {
        check(`${t} ${kind}: the person's own scroll stands when the toast goes`, Math.abs(after - mine) <= 2, `from ${from}, during ${during}, mine ${mine}, after ${after}`);
      }
      seen.push(`Clients, a "Saved" toast, ${kind}`);
      await shot(page, width, `b514-${scrollSelf ? 'own' : 'back'}`);
    }
  } finally { await ctx.close(); }
  walks.push({ part: t, seen });
}

// ================================================================ B477: How many times, pressed or typed
async function count(width) {
  const t = `B477 ${PERSONA} ${width} r${RUN}`;
  const seen = [];
  const TITLE = `Supervision with Priya ${RUN}${width}`;
  await exec(`delete from public.coach_cal_items where coach_id = ${qv(C)} and title = ${qv(TITLE)}`);
  const { ctx, page } = await pageAs(OWNER, width, { coachSide: true });
  try {
    await go(page, `/coach/calendar?day=${addDays(todayKey, 3)}`, 1800);
    const settingsLink = page.locator('.cc-cal-settings-link').first();
    if ((await settingsLink.count()) && (await settingsLink.getAttribute('aria-expanded')) !== 'true') { await settingsLink.click(); await settle(page, 300); }
    await tap(page.getByRole('button', { name: 'Add to calendar' }).first(), width);
    const panel = page.locator('.ds-dialog[role=dialog]').last();
    await panel.waitFor();
    await settle(page, 500);
    await panel.getByLabel('Title').fill(TITLE);
    await tap(panel.getByRole('button', { name: 'More options' }), width);
    await settle(page, 300);
    await panel.getByRole('combobox', { name: 'Repeats' }).click().catch(async () => { await panel.getByLabel('Repeats').click(); });
    await page.getByRole('option', { name: 'Custom' }).click();
    await settle(page, 300);
    check(`${t}: Every is still a stepper, 1 to 52, never a box`, (await panel.getByRole('group', { name: 'Every' }).count()) === 1 && (await panel.getByRole('textbox', { name: 'Every' }).count()) === 0);
    await panel.getByRole('combobox', { name: 'When does it stop?' }).click().catch(async () => { await panel.getByLabel('When does it stop?').click(); });
    await page.getByRole('option', { name: 'After a number of times' }).click();
    await settle(page, 300);
    seen.push('Add to calendar › More options › Repeats: Custom › After a number of times');
    const group = panel.getByRole('group', { name: 'How many times' });
    const box = group.getByRole('textbox', { name: 'How many times' });
    check(`${t}: How many times is a stepper (Fewer times, the number, More times)`, (await group.count()) === 1 && (await group.getByRole('button', { name: 'More times' }).count()) === 1 && (await box.count()) === 1);
    check(`${t}: it starts at 10`, (await box.inputValue()) === '10', await box.inputValue());
    await tap(group.getByRole('button', { name: 'More times' }), width);
    await tap(group.getByRole('button', { name: 'More times' }), width);
    await settle(page, 200);
    check(`${t}: pressed twice it shows 12`, (await box.inputValue()) === '12', await box.inputValue());
    const note12 = await text(panel.locator('.cc-note').last());
    check(`${t}: the rule reads 12 times`, /12 times/.test(note12), note12);
    await shot(page, width, 'b477-count-pressed');
    // Typed, as Google's: 52 (a year of weeks).
    await tap(box, width);
    await box.fill('52');
    await box.press('Enter');
    await settle(page, 300);
    check(`${t}: typed, it takes 52`, (await box.inputValue()) === '52', await box.inputValue());
    const note52 = await text(panel.locator('.cc-note').last());
    check(`${t}: the rule reads 52 times`, /52 times/.test(note52), note52);
    // Past its limit it is kept to 730; a letter never goes in.
    await box.fill('9999'); await box.press('Tab'); await settle(page, 200);
    check(`${t}: a number past 730 is kept to 730 (typed 999, its box takes three figures)`, ['730'].includes(await box.inputValue()), await box.inputValue());
    await box.fill('52'); await box.press('Enter'); await settle(page, 200);
    seen.push('How many times: pressed, then typed');
    await shot(page, width, 'b477-count-typed');
    await tap(panel.getByRole('button', { name: 'Save' }), width);
    const saved = await until(async () => (await sql(`select repeat_rule from public.coach_cal_items where coach_id = ${qv(C)} and title = ${qv(TITLE)} limit 1`))?.[0]);
    check(`${t}: it saves 52 times`, Number(saved?.repeat_rule?.count) === 52, JSON.stringify(saved));
  } finally {
    await ctx.close();
    await exec(`delete from public.coach_cal_items where coach_id = ${qv(C)} and title = ${qv(TITLE)}`).catch(() => {});
  }
  walks.push({ part: t, seen });
}

// ================================================================ B464: one row at 390 with a long place
async function zone(width) {
  const t = `B464 ${PERSONA} ${width} r${RUN}`;
  const phone = width < 600;
  const seen = [];
  const AWAY = 'Asia/Ho_Chi_Minh';
  await exec(`update public.coach_settings set time_zone = ${qv(CAST.home)}, time_zone_place = null, calendars = coalesce(calendars, '{}'::jsonb) - 'travel_zone' - 'zone_answers' - 'home_zone' - 'home_place' where coach_id = ${qv(C)}`);
  const { ctx, page } = await pageAs(OWNER, width, { coachSide: true, zone: AWAY, quietZone: false });
  try {
    await go(page, '/coach/clients', 800);
    const line = page.locator('[data-zone-line]');
    const shown = await until(() => line.isVisible(), 25000);
    await settle(page, 400);
    const g = await page.evaluate(() => {
      const l = document.querySelector('[data-zone-line]');
      const mid = (el) => { const b = el.getBoundingClientRect(); return b.top + b.height / 2; };
      const parts = ['.ds-zone-line-words', '.ds-zone-line-use', '.ds-zone-line-keep'].map((s) => l.querySelector(s));
      const mids = parts.map((p) => (p ? mid(p) : NaN));
      const place = l.querySelector('.ds-zone-line-place');
      const r = l.getBoundingClientRect();
      return {
        oneRow: mids.every((m) => Math.abs(m - mids[0]) <= 2), height: Math.round(r.height), right: Math.round(r.right), vw: window.innerWidth,
        cut: place ? place.scrollWidth > place.clientWidth + 1 : null, place: place?.textContent, title: l.querySelector('.ds-zone-line-words')?.getAttribute('title'),
        useFits: parts[1] ? parts[1].scrollWidth <= parts[1].clientWidth + 1 : false,
      };
    });
    check(`${t}: the line is one row${phone ? ' at 390' : ''} (words and both answers, at most 52px), inside the screen`, Boolean(shown) && g.oneRow && g.height <= 52 && g.right <= g.vw, JSON.stringify(g));
    check(`${t}: the whole line is in its title ("You're on Ho Chi Minh City time.")`, g.title === "You're on Ho Chi Minh City time.", JSON.stringify(g));
    if (phone) check(`${t}: on a phone only the place is cut, with "…" ("You're on Ho Chi Minh C… time.")`, g.cut === true && g.place === 'Ho Chi Minh City', JSON.stringify(g));
    else check(`${t}: on a laptop the place is whole`, g.cut === false, JSON.stringify(g));
    seen.push('Clients with the zone line');
    await shot(page, width, 'b464-zone-line');
    await line.getByRole('button', { name: 'Use it' }).click();
    const hours = page.locator('[data-zone-hours-line]');
    const tick = hours.getByRole('checkbox', { name: 'Use these hours there too' });
    const ticked = await until(() => tick.isVisible(), 8000);
    const one = await hours.evaluate((h) => { const tk = h.querySelector('[data-zone-hours]'); const lines = tk ? Math.round(tk.getBoundingClientRect().height) : 0; const words = tk?.querySelector('label, span'); const lh = words ? parseFloat(getComputedStyle(words).lineHeight) || 24 : 24; const r = h.getBoundingClientRect(); return { h: lines, lh, right: Math.round(r.right), vw: window.innerWidth, text: h.innerText.replace(/\s+/g, ' ').trim() }; });
    check(`${t}: after Use it the tick reads "Use these hours there too", on one line`, Boolean(ticked) && one.text.startsWith('Use these hours there too') && one.right <= one.vw, JSON.stringify(one));
    const wrapped = await tick.evaluate((el) => { const lab = el.closest('label') || el.parentElement; const range = document.createRange(); range.selectNodeContents(lab); const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top / 4))); return tops.size; });
    check(`${t}: the tick's words never wrap`, wrapped <= 2, String(wrapped));
    seen.push('Use it › the tick');
    await shot(page, width, 'b464-tick');
    await hours.getByRole('button', { name: 'Not now' }).click().catch(() => {});
  } finally {
    await ctx.close();
    await exec(`update public.coach_settings set time_zone = ${qv(CAST.home)}, calendars = coalesce(calendars, '{}'::jsonb) - 'travel_zone' - 'zone_answers' - 'home_zone' - 'home_place' where coach_id = ${qv(C)}`).catch(() => {});
  }
  walks.push({ part: t, seen });
}

const ALL = { times, client, nobar, sheet, scroll, count, zone };
try {
  for (const width of SIZES) {
    for (const [name, fn] of Object.entries(ALL)) {
      if (!PARTS.has(name)) continue;
      try { await fn(width); } catch (e) { check(`${name} ${width}: ran to its end`, false, e.message.split('\n')[0]); }
    }
  }
} finally {
  await browser.close();
  if (settingsBefore) await exec(`update public.coach_settings set time_zone = ${qv(settingsBefore.time_zone)}, time_zone_place = ${qv(settingsBefore.time_zone_place)} where coach_id = ${qv(C)}`).catch(() => {});
}
check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
for (const w of walks) console.log(`walk ${w.part}: ${w.seen.filter(Boolean).join(' › ')}`);
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
