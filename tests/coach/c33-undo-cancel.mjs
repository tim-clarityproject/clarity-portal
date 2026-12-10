// Cycle 33, helper r2cal, in the browser on the LOCAL STAND-IN only (194 run), as the seed's owner walked as c01 Rowan
// (London) or c04 Joaquín (Chicago; PERSONA=c01|c04), with clients Jordan Lee and Sam Carter (invented). One size a run
// (SIZES=1280 or 390).
//
//   B443  (NEXT.md 10 Dec 10:22 answer 1; sweep slice 3's S33-1; Google Calendar's Undo puts the event back and tells
//         nobody) for a call with its session, a guest and a Zoom link:
//         told   Cancel the session › "Cancel and tell Jordan" (B484), then Undo: the session, the call, its guest and its Zoom
//                link are back in the database and after a reload; nothing of the call waits to be told; the stand-in's
//                notices round (/__notices) emails nobody
//         quiet  the same with "Cancel without telling" (Sam)
//         (NO194=1: the same before 194 runs, the cancel and the call put back told as nothing by 095's notices)
//         refused  the Undo's write is refused (403, as RLS refused it before the fix): the page says "That couldn't be
//                undone. The call is still cancelled.", and after a reload the call is still gone (the screen was true)
//   B418  the view switch is Day, Week, Month, and the day view shows Day chosen
//   B417  a Discovery call's panel: the label "Discovery call", the title the person alone (Lucy Fairbairn)
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 PERSONA=c01|c04 [RUN=1]
//     [SHOTS=<folder>] STANDIN_SENT=<file> node --import ./tests/scores/register.mjs tests/coach/c33-undo-cancel.mjs
//     (or run-suites --only c33-undo-cancel)
// It writes to the stand-in. Prints page words and counts only, never a token. Browsers are muted (register.mjs).
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { addDays, instantAt, wallClock } from '../../src/lib/time/index.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55100').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:55110').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PERSONA = process.env.PERSONA || 'c01';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle33-shots/r2cal');
mkdirSync(SHOTS, { recursive: true });
const SENT = process.env.STANDIN_SENT || join(tmpdir(), 'clarity-standin-sent.json');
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
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 400)}` : ''}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await wait(300); } };
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const sentNow = () => { try { return JSON.parse(readFileSync(SENT, 'utf8')); } catch { return []; } };
let step = 0;
const shot = async (page, name) => { step += 1; await page.screenshot({ path: join(SHOTS, `${PERSONA}-${SIZE}-r${RUN}-${String(step).padStart(2, '0')}-${name}.png`) }).catch(() => {}); };

const coach = (await sql(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`))?.[0];
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
// NO194=1: as live before Tim runs 194 (the function gone): the Undo still tells nobody (095's noticeJobs read the
// cancel and the call put back as the same time).
if (process.env.NO194) await exec(`drop function if exists public.coach_withdraw_call_notices(uuid); delete from public.migration_log where number = 194;`);
const has194 = Number((await sql(`select count(*)::int as n from public.migration_log where number = 194`))?.[0]?.n || 0) === 1;
const session = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}&aal=aal2`)).json();
const client = async (email) => (await sql(`select id, name, email, time_zone from public.client_profiles where coach_id = '${C}' and lower(email) = ${qv(email)} limit 1`))?.[0];
const JORDAN = await client('local-org-client@example.com');
const SAM = await client('local-client@example.com');
if (!JORDAN || !SAM) { console.error('Jordan Lee or Sam Carter is missing from the seed.'); process.exit(2); }

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAt() {
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: CAST.home, locale: 'en-GB' });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  return { ctx, page };
}
const go = async (page, path, ms = 1200) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app, .ui-root', { timeout: 25000 }); await settle(page, ms); };

// A weekday 6 or more days ahead (in the coach's zone) with nothing of these clients on it, a call an hour each.
const today = wallClock(new Date(), CAST.home).date;
async function quietDay(from) {
  for (let n = from; n < from + 30; n += 1) {
    const k = addDays(today, n);
    const dow = new Date(`${k}T12:00:00Z`).getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const busy = (await sql(`select count(*)::int as n from public.coach_cal_items where coach_id = '${C}' and starts_at >= ${qv(instantAt(k, '00:00', CAST.home).toISOString())} and starts_at < ${qv(instantAt(addDays(k, 1), '00:00', CAST.home).toISOString())}`))?.[0]?.n || 0;
    if (!busy) return k;
  }
  return addDays(today, from);
}
let zoomN = 8100000000 + Math.floor(Math.random() * 90000000);
/** A coaching call with its session, one guest and a Zoom link, told to its client long ago (its booked notice done). */
async function seedCall(person, day, time) {
  const sid = crypto.randomUUID();
  const iid = crypto.randomUUID();
  const starts = instantAt(day, time, CAST.home);
  const ends = new Date(starts.getTime() + 60 * 60000);
  zoomN += 1;
  const link = `https://zoom.us/j/${zoomN}`;
  await exec(`insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values ('${sid}', '${C}', '${person.id}', 'coaching', ${qv(starts.toISOString())}, 60);
    insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id, meeting_link, meeting_id, notice_starts_at, notice_sent_at)
      values ('${iid}', '${C}', 'client_call', 'work', ${qv(person.name)}, ${qv(starts.toISOString())}, ${qv(ends.toISOString())}, ${qv(person.time_zone || 'Europe/London')}, 'zoom', '${person.id}', '${sid}', ${qv(link)}, '${zoomN}', ${qv(starts.toISOString())}, now() - interval '3 days');
    insert into public.coach_cal_guests (coach_id, item_id, name, email, position) values ('${C}', '${iid}', 'Priya Shah', 'priya.shah.r2cal@example.com', 0);
    update public.coach_session_notices set done_at = now(), created_at = now() - interval '3 days' where item_id = '${iid}' and done_at is null;`);
  return { sid, iid, link, starts };
}
const rowsOf = async (call) => (await sql(`select
  (select count(*)::int from public.coach_sessions where id = '${call.sid}') as sessions,
  (select count(*)::int from public.coach_cal_items where id = '${call.iid}') as items,
  (select meeting_link from public.coach_cal_items where id = '${call.iid}') as link,
  (select session_id::text from public.coach_cal_items where id = '${call.iid}') as session_id,
  (select count(*)::int from public.coach_cal_guests where item_id = '${call.iid}') as guests,
  (select count(*)::int from public.coach_session_notices where item_id = '${call.iid}' and done_at is null) as waiting`))?.[0] || {};

/** Opens a call from the day's list (the month view's list of the chosen day) and answers its panel. */
async function openCall(page, day, name) {
  await go(page, `/coach/calendar?day=${day}`, 1500);
  const row = page.locator('.cc-cal-daylist').getByText(name, { exact: false }).first();
  await until(async () => (await row.count()) > 0, 15000);
  await row.click();
  const panel = page.locator('.ds-dialog[role=dialog]').last();
  await panel.waitFor();
  await settle(page, 500);
  return panel;
}

async function cancelThenUndo({ person, tell, tag, refuse = false }) {
  const day = await quietDay(tag === 'told' ? 6 : tag === 'quiet' ? 8 : 10);
  const call = await seedCall(person, day, '10:00');
  const first = person.name.split(' ')[0];
  const sentBefore = sentNow().length;
  const { ctx, page } = await pageAt();
  try {
    const panel = await openCall(page, day, person.name);
    await shot(page, `${tag}-panel`);
    await panel.getByRole('button', { name: 'Cancel the session' }).first().click();
    await settle(page, 400);
    // B484: the check answers with two buttons, no tick: "Cancel and tell …" (main) or "Cancel without telling", one press.
    const answer = panel.getByRole('button', { name: tell ? `Cancel and tell ${first}` : 'Cancel without telling', exact: true });
    check(`B443 ${tag} ${SIZE}: the check asks with "Cancel and tell ${first}" and "Cancel without telling", no tick`, (await answer.count()) === 1 && (await panel.getByRole('checkbox').count()) === 0
      && (await panel.getByRole('button', { name: `Cancel and tell ${first}`, exact: true }).count()) === 1 && (await panel.getByRole('button', { name: 'Cancel without telling', exact: true }).count()) === 1);
    await shot(page, `${tag}-check`);
    await answer.click();
    const undoBtn = page.locator('.ds-toast-undo', { hasText: 'Undo' }).first();
    await undoBtn.waitFor({ timeout: 10000 });
    const cancelled = await rowsOf(call);
    check(`B443 ${tag} ${SIZE}: the cancel takes the call, its session and guest away, and a cancellation waits`, cancelled.items === 0 && cancelled.sessions === 0 && cancelled.guests === 0 && cancelled.waiting === 1, JSON.stringify(cancelled));
    await shot(page, `${tag}-cancelled`);
    if (refuse) {
      await page.route('**/rest/v1/coach_cal_items*', (route) => (route.request().method() === 'POST'
        ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: '42501', message: 'new row violates row-level security policy for table "coach_cal_items"', details: null, hint: null }) })
        : route.continue()));
    }
    await undoBtn.click();
    if (refuse) {
      const said = await until(async () => { const t = await page.locator('.ds-toast-text').allInnerTexts(); return t.find((x) => /couldn’t be undone/.test(x)) || null; }, 10000);
      check(`B443 refused ${SIZE}: a refused Undo says so in one sentence`, said === 'That couldn’t be undone. The call is still cancelled.', said);
      await shot(page, `${tag}-refused`);
      await page.unroute('**/rest/v1/coach_cal_items*');
      await settle(page, 1500);
      const after = await rowsOf(call);
      check(`B443 refused ${SIZE}: the database is as the cancel left it (no call, no session, no guest)`, after.items === 0 && after.sessions === 0 && after.guests === 0, JSON.stringify(after));
      await go(page, `/coach/calendar?day=${day}`, 2000);
      const shown = await page.locator('.cc-cal-daylist').getByText(person.name, { exact: false }).count();
      check(`B443 refused ${SIZE}: after a reload the call is still cancelled on the screen`, shown === 0, `${shown} shown`);
      await shot(page, `${tag}-refused-reload`);
      return;
    }
    const back = await until(async () => { const r = await rowsOf(call); return r.items === 1 && r.sessions === 1 && r.guests === 1 ? r : null; }, 10000);
    check(`B443 ${tag} ${SIZE}: Undo puts back the session, the call (pointing at its session) and its guest`, Boolean(back) && back.session_id === call.sid, JSON.stringify(back || await rowsOf(call)));
    check(`B443 ${tag} ${SIZE}: the Zoom link is back`, back?.link === call.link, back?.link);
    if (has194) check(`B443 ${tag} ${SIZE}: nothing of the call waits to be told (194 took the cancellation back)`, back?.waiting === 0, JSON.stringify(back));
    const toastWords = (await page.locator('.ds-toast-text').allInnerTexts().catch(() => [])).join(' | ');
    check(`B443 ${tag} ${SIZE}: no refusal is said`, !/couldn’t be undone/.test(toastWords), toastWords);
    await shot(page, `${tag}-undone`);
    // After a reload: the call is there with its Zoom link.
    const panel2 = await openCall(page, day, person.name);
    const words = (await panel2.innerText()).replace(/\s+/g, ' ');
    const join = await panel2.locator(`a[href="${call.link}"]`).count();
    check(`B443 ${tag} ${SIZE}: after a reload the call opens with Join on Zoom (its own link)`, /Join on Zoom/.test(words) && join > 0, words.slice(0, 300));
    await shot(page, `${tag}-reload`);
    // The notices round, as the server runs it (anything waiting made due now): nobody is emailed.
    await exec(`update public.coach_session_notices set due_at = now() - interval '1 second' where item_id = '${call.iid}' and done_at is null`);
    const round = await (await fetch(`${API}/__notices`, { method: 'POST' })).json().catch(() => null);
    const mails = sentNow().slice(sentBefore).filter((m) => JSON.stringify(m).toLowerCase().includes(String(person.email).toLowerCase()) || JSON.stringify(m).includes('priya.shah.r2cal'));
    check(`B443 ${tag} ${SIZE}: the notices round emails nobody (${person.email.split('@')[0]}, the guest)`, mails.length === 0, JSON.stringify(mails.map((m) => m.subject || m.doc?.subject)).slice(0, 300) + JSON.stringify(round).slice(0, 120));
    const still = await rowsOf(call);
    check(`B443 ${tag} ${SIZE}: after the round the call is still there with its Zoom link`, still.items === 1 && still.link === call.link, JSON.stringify(still));
  } finally {
    await ctx.close();
  }
}

try {
  await exec(`update public.coaches set display_first_name = ${qv(CAST.coachFirst)} where id = '${C}'`);
  await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', '${CAST.home}') on conflict (coach_id) do update set time_zone = '${CAST.home}', calendars = coalesce(public.coach_settings.calendars, '{}'::jsonb) - 'travel_zone'`);
  console.log(`194 on the stand-in: ${has194 ? 'yes' : 'no'}`);
  // Anything the seed left waiting is told first, so this suite counts only its own.
  await exec(`update public.coach_session_notices set due_at = now() - interval '1 second' where done_at is null`);
  await fetch(`${API}/__notices`, { method: 'POST' }).catch(() => null);

  await cancelThenUndo({ person: JORDAN, tell: true, tag: 'told' });
  await cancelThenUndo({ person: SAM, tell: false, tag: 'quiet' });
  await cancelThenUndo({ person: SAM, tell: true, tag: 'refused', refuse: true });

  // ------------------------------------------------------------------ B418
  {
    const { ctx, page } = await pageAt();
    const day = addDays(today, 7);
    await go(page, `/coach/calendar?view=day&day=${day}`, 1500);
    const sw = page.getByRole('group', { name: 'Show' }).first();
    const parts = (await sw.locator('button').allInnerTexts()).map((x) => x.trim());
    const chosen = (await sw.locator('button[aria-pressed="true"]').allInnerTexts()).map((x) => x.trim());
    check(`B418 ${SIZE}: the switch reads Day, Week, Month`, JSON.stringify(parts) === '["Day","Week","Month"]', JSON.stringify(parts));
    check(`B418 ${SIZE}: the day view shows Day chosen`, JSON.stringify(chosen) === '["Day"]', JSON.stringify(chosen));
    const sizes = await sw.locator('button').evaluateAll((bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), wraps: (() => { const g = document.createRange(); g.selectNodeContents(b); return new Set([...g.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size > 1; })() }; }));
    check(`B418 ${SIZE}: equal parts, no word wrapped, nothing sideways`, new Set(sizes.map((s) => s.w)).size === 1 && sizes.every((s) => !s.wraps) && (await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)), JSON.stringify(sizes));
    await shot(page, 'b418-day');
    await sw.getByRole('button', { name: 'Week' }).click();
    await settle(page, 800);
    check(`B418 ${SIZE}: Week chooses the week`, /view=week/.test(page.url()) || !/view=/.test(page.url()), page.url().replace(APP, ''));
    check(`B418 ${SIZE}: ... and shows Week chosen`, (await sw.locator('button[aria-pressed="true"]').allInnerTexts()).map((x) => x.trim()).join() === 'Week');
    await sw.getByRole('button', { name: 'Month' }).click();
    await settle(page, 800);
    await sw.getByRole('button', { name: 'Day' }).click();
    await settle(page, 800);
    check(`B418 ${SIZE}: Day from the month opens the day view`, /view=day/.test(page.url()), page.url().replace(APP, ''));
    await shot(page, 'b418-day-again');
    await ctx.close();
  }

  // ------------------------------------------------------------------ B417
  {
    const day = await quietDay(12);
    const id = crypto.randomUUID();
    const starts = instantAt(day, '15:00', CAST.home);
    await exec(`insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind)
      values ('${id}', '${C}', 'chemistry', 'work', 'Lucy Fairbairn', ${qv(starts.toISOString())}, ${qv(new Date(starts.getTime() + 30 * 60000).toISOString())}, 'Europe/London', 'zoom');
      update public.coach_session_notices set done_at = now() where item_id = '${id}' and done_at is null;`);
    const { ctx, page } = await pageAt();
    const panel = await openCall(page, day, 'Lucy Fairbairn');
    const head = await panel.evaluate((d) => ({ eyebrow: d.querySelector('.ds-dialog-eyebrow')?.textContent?.trim() || null, title: d.querySelector('.ds-dialog-title')?.textContent?.trim() || null }));
    check(`B417 ${SIZE}: the Discovery panel's label says Discovery call`, head.eyebrow === 'Discovery call', JSON.stringify(head));
    check(`B417 ${SIZE}: its title is the person alone`, head.title === 'Lucy Fairbairn', JSON.stringify(head));
    await shot(page, 'b417-discovery');
    await ctx.close();
  }
} catch (e) {
  check('the suite ran to its end', false, e.message);
} finally {
  await browser.close();
}
check(`no page errors (${SIZE})`, errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
