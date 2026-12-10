// Cycle 34, helper fixa (build list B447), in the browser on the LOCAL STAND-IN only, as the seed's owner walked as
// c01 Rowan (London) or c04 Joaquín (Chicago; PERSONA=c01|c04), with clients Jordan Lee and Sam Carter (invented). One
// size a run (SIZES=1280 or 390).
//
//   B447  (time-zones.md rules 12 and 19; the coach portal's own clock times are 24-hour) the cancel check names the
//         call's time exactly as the session panel and the calendar draw it, "Cancel Tuesday 15 December, 10:00 with
//         Jordan?", never "10:00 am", for a UK coach and a Chicago coach alike, and for an afternoon call ("15:30"):
//         panel  a call's panel (the brief) › Cancel the session
//         edit   the brief › Edit the call › Cancel the session
//         The coach then cancels the afternoon one for real (Cancel and tell Sam): it's gone from the day and a cancellation waits
//         to be told; the morning one is left as it was.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 PERSONA=c01|c04 [RUN=1]
//     [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/coach/c34-fixa-cancel.mjs
//     (or run-suites --only c34-fixa-cancel)
// It writes to the stand-in. Prints page words and counts only, never a token. Browsers are muted (register.mjs).
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { addDays, instantAt, wallClock } from '../../src/lib/time/index.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55100').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4701').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PERSONA = process.env.PERSONA || 'c01';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle34-shots/fixa');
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
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 400)}` : ''}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await wait(300); } };
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
let step = 0;
const shot = async (page, name) => { step += 1; await page.screenshot({ path: join(SHOTS, `${PERSONA}-${SIZE}-r${RUN}-${String(step).padStart(2, '0')}-${name}.png`) }).catch(() => {}); };

const coach = (await sql(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`))?.[0];
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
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
let zoomN = 8300000000 + Math.floor(Math.random() * 90000000);
/** A coaching call with its session and a Zoom link, told to its client long ago (its booked notice done). */
async function seedCall(person, day, time) {
  const sid = crypto.randomUUID();
  const iid = crypto.randomUUID();
  const starts = instantAt(day, time, CAST.home);
  const ends = new Date(starts.getTime() + 60 * 60000);
  zoomN += 1;
  await exec(`insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values ('${sid}', '${C}', '${person.id}', 'coaching', ${qv(starts.toISOString())}, 60);
    insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id, meeting_link, meeting_id, notice_starts_at, notice_sent_at)
      values ('${iid}', '${C}', 'client_call', 'work', ${qv(person.name)}, ${qv(starts.toISOString())}, ${qv(ends.toISOString())}, ${qv(person.time_zone || 'Europe/London')}, 'zoom', '${person.id}', '${sid}', ${qv(`https://zoom.us/j/${zoomN}`)}, '${zoomN}', ${qv(starts.toISOString())}, now() - interval '3 days');
    update public.coach_session_notices set done_at = now(), created_at = now() - interval '3 days' where item_id = '${iid}' and done_at is null;`);
  return { sid, iid, starts };
}
const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayLong = (k) => { const d = new Date(`${k}T12:00:00Z`); return `${LONG_DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${LONG_MONTHS[d.getUTCMonth()]}${k.slice(0, 4) === today.slice(0, 4) ? '' : ` ${k.slice(0, 4)}`}`; };

/** Opens a call from the day's list and answers its panel (the brief). */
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

async function askedWords(panel) {
  const q = panel.locator('.cc-cancel-q').first();
  await q.waitFor({ timeout: 8000 });
  return ((await q.textContent()) || '').trim();
}

try {
  await exec(`update public.coaches set display_first_name = ${qv(CAST.coachFirst)} where id = '${C}'`);
  await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', '${CAST.home}') on conflict (coach_id) do update set time_zone = '${CAST.home}', calendars = coalesce(public.coach_settings.calendars, '{}'::jsonb) - 'travel_zone'`);
  const day = await quietDay(6);
  const morning = await seedCall(JORDAN, day, '10:00');
  const afternoon = await seedCall(SAM, day, '15:30');
  const { ctx, page } = await pageAt();
  try {
    // The panel's own Cancel the session (the morning call with Jordan).
    let panel = await openCall(page, day, JORDAN.name);
    const panelWords = (await panel.innerText()).replace(/\s+/g, ' ');
    check(`B447 ${PERSONA} ${SIZE}: the call's panel draws 10:00 (the coach portal's 24-hour clock)`, /\b10:00\b/.test(panelWords) && !/\b10:00 ?am\b/i.test(panelWords), panelWords.slice(0, 200));
    await shot(page, 'panel');
    await panel.getByRole('button', { name: 'Cancel the session' }).first().click();
    await settle(page, 400);
    let said = await askedWords(panel);
    check(`B447 ${PERSONA} ${SIZE}: from the panel, "Cancel ${dayLong(day)}, 10:00 with Jordan?"`, said === `Cancel ${dayLong(day)}, 10:00 with Jordan?`, said);
    check(`B447 ${PERSONA} ${SIZE}: never "am" or "pm" in the check`, !/\b(am|pm)\b/.test(said), said);
    await shot(page, 'panel-check');
    await page.keyboard.press('Escape');
    await settle(page, 400);
    await page.keyboard.press('Escape');
    await settle(page, 400);

    // Edit the call › Cancel the session (the afternoon call with Sam).
    panel = await openCall(page, day, SAM.name);
    const edit = panel.getByRole('button', { name: 'Edit the call' }).first();
    check(`B447 ${PERSONA} ${SIZE}: the brief offers Edit the call`, (await edit.count()) === 1);
    await edit.click();
    await settle(page, 700);
    panel = page.locator('.ds-dialog[role=dialog]').last();
    await shot(page, 'edit');
    await panel.getByRole('button', { name: 'Cancel the session' }).first().click();
    await settle(page, 400);
    said = await askedWords(panel);
    check(`B447 ${PERSONA} ${SIZE}: from Edit the call, "Cancel ${dayLong(day)}, 15:30 with Sam?"`, said === `Cancel ${dayLong(day)}, 15:30 with Sam?`, said);
    // B484: two buttons, no tick; telling is the main one.
    const tellBtn = panel.getByRole('button', { name: 'Cancel and tell Sam', exact: true });
    check(`B484 ${PERSONA} ${SIZE}: "Cancel and tell Sam" is the main button, "Cancel without telling" beside it, no tick`,
      (await tellBtn.count()) === 1 && /ds-btn--primary/.test(await tellBtn.getAttribute('class')) && (await panel.getByRole('button', { name: 'Cancel without telling', exact: true }).count()) === 1 && (await panel.getByRole('checkbox').count()) === 0);
    await shot(page, 'edit-check');
    // The job done: cancelled, told.
    await tellBtn.click();
    await page.locator('.ds-toast-text').first().waitFor({ timeout: 10000 }).catch(() => null);
    const toast = (await page.locator('.ds-toast-text').allInnerTexts().catch(() => [])).join(' | ');
    check(`B447 ${PERSONA} ${SIZE}: the toast says Sam is told`, /Cancelled\. Sam gets an email and the calendar cancellation\./.test(toast), toast);
    const gone = await until(async () => {
      const r = (await sql(`select (select count(*)::int from public.coach_cal_items where id = '${afternoon.iid}') as items, (select count(*)::int from public.coach_session_notices where item_id = '${afternoon.iid}' and done_at is null and what = 'cancelled' and tell) as told, (select count(*)::int from public.coach_cal_items where id = '${morning.iid}') as kept`))?.[0];
      return r && r.items === 0 ? r : null;
    }, 10000);
    check(`B447 ${PERSONA} ${SIZE}: the afternoon call is gone, its cancellation waits to be told, the morning one stays`, gone?.items === 0 && gone?.told === 1 && gone?.kept === 1, JSON.stringify(gone));
    await shot(page, 'cancelled');
  } finally {
    await ctx.close();
  }
  check(`B447 ${PERSONA} ${SIZE}: no page errors`, errors.length === 0, errors.join(' | '));
} catch (e) {
  check(`B447 ${PERSONA} ${SIZE}: the walk ran`, false, e.message);
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
