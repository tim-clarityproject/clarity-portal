// Cycle 33, agree helper: B411 in the browser, on the LOCAL STAND-IN only (193 run), as Alex Morgan (seed part 6) walked as
// c01 Rowan (London) or c04 Joaquín (Chicago; WALKER=c01|c04), with Sam (the standing client, who books when he likes).
// One size a run (SIZES=1280 or 390).
//
//   B411  Calendly's "max events per day" takes any number, or none. A day with 7 calls already:
//         1  with nothing set (5 a day) Sam's booking month has that day greyed;
//         2  the coach opens Settings › Booking, "Calls a day, at most" offers 1 to 12 and No limit (no 15 or 20), and
//            picks 8 calls, typing nothing;
//         3  Sam books the 8th call on that day on My coaching, from the free-time picker;
//         4  with 8 calls the day is greyed again (no 9th);
//         5  the coach picks No limit, and the day opens again for Sam.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 WALKER=c01|c04 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/c33-calls-a-day.mjs   (or run-suites --only c33-calls-a-day)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54710').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4711').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle33-shots/agree');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const WALKER = process.env.WALKER || 'c01';
const COACH_ZONE = WALKER === 'c04' ? 'America/Chicago' : 'Europe/London';
const db = standIn(API);
// "Wednesday 16 December", as MonthGrid's day buttons are named (Blocks.jsx dayTitle).
const dayTitle = (k) => { const d = new Date(`${k}T12:00:00Z`); return `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getUTCDay()]} ${d.getUTCDate()} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getUTCMonth()]}`; };
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `b411-${WALKER}-${name}-${SIZE}${process.env.RUN ? `-run${process.env.RUN}` : ''}.png`) }).catch(() => {});

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, zone) {
  const s = await db.session(email);
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}

const coach = (await db.sql(`select id, user_id from public.coaches where role = 'owner' limit 1`))[0];
const sam = (await db.sql(`select id from public.client_profiles where email = 'local-client@example.com' limit 1`))[0];
const zone = (await db.sql(`select public._cal_coach_zone(${q(coach.id)}) as z`))[0].z;
const callsOn = async (day) => Number((await db.sql(`select count(*)::int as n from public._cal_occurrences(${q(coach.id)}, (${q(day)}::date - 1)::timestamp at time zone 'UTC', (${q(day)}::date + 2)::timestamp at time zone 'UTC') o
  where o.busy and o.is_call and (o.starts_at at time zone ${q(zone)})::date = ${q(day)}::date`))[0].n);
const perDay = async () => (await db.sql(`select booking ->> 'per_day' as v from public.coach_settings where coach_id = ${q(coach.id)}`))[0]?.v ?? null;

// The weekly hours: Monday to Friday 08:00 to 18:00 in the coach's own zone, room for every call below.
const week = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri'].map((d) => [d, { from: '08:00', to: '18:00' }]));
await db.exec(`update public.coach_settings set booking_hours = ${q(JSON.stringify(week))}::jsonb,
  booking = coalesce(booking, '{}'::jsonb) - 'per_day' where coach_id = ${q(coach.id)}`);

// The day: a weekday 3 to 20 days ahead in this month or the next, with 7 calls or fewer already, filled to 7.
const today = (await db.sql(`select (now() at time zone ${q(zone)})::date::text as d`))[0].d;
const addDays = (k, n) => { const d = new Date(`${k}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
let DAY = null;
for (let n = 3; n <= 20 && !DAY; n += 1) {
  const k = addDays(today, n);
  const dow = new Date(`${k}T12:00:00Z`).getUTCDay();
  if (dow === 0 || dow === 6) continue;
  if (await callsOn(k) <= 7) DAY = k;
}
const have = await callsOn(DAY);
const hours = ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00'];
for (let i = 0; i < 7 - have; i += 1) {
  await db.exec(`insert into public.coach_cal_items (coach_id, kind, title, starts_at, ends_at, time_zone)
    values (${q(coach.id)}, 'client_call', 'Coaching with Grace', (${q(`${DAY} ${hours[i]}`)}::timestamp at time zone ${q(zone)}), (${q(`${DAY} ${hours[i]}`)}::timestamp at time zone ${q(zone)}) + interval '30 minutes', ${q(zone)})`);
}
console.log(`the day: ${DAY} (${zone}), ${await callsOn(DAY)} calls`);

/** Sam's booking month: is the day there to pick? Opens Book a session and leaves it open. */
async function samSees(page) {
  await page.goto(`${APP}/coaching`);
  await settle(page, 1500);
  await page.getByRole('button', { name: 'Book a session' }).click();
  const group = page.getByRole('group', { name: 'Book a session' });
  await group.waitFor();
  await until(async () => (await group.locator('.ds-cal button.ds-cal-day:not([disabled])').count()) > 0, 10000);
  const label = dayTitle(DAY);
  for (let i = 0; i < 2; i += 1) {
    const btn = group.locator(`.ds-cal button.ds-cal-day[aria-label^="${label}"]`);
    if (await btn.count()) return { group, btn, open: !(await btn.first().isDisabled()) };
    const nextMonth = group.getByRole('button', { name: 'Next month' });
    if (!(await nextMonth.count())) break;
    await nextMonth.first().click();
    await page.waitForTimeout(800);
  }
  return { group, btn: null, open: false };
}

/** The coach picks a value for "Calls a day, at most" in Settings › Booking; returns the options' words. */
let lastNoLimitInView = null;
async function coachPicks(optionName, tag) {
  const { ctx, page } = await pageAs('local-coach-owner@example.com', COACH_ZONE);
  await page.goto(`${APP}/coach/settings/booking`);
  await settle(page, 1500);
  const field = page.locator('[data-limit="per_day"]');
  await field.scrollIntoViewIfNeeded();
  const box = field.getByRole('combobox', { name: /Calls a day, at most/ }).or(field.getByRole('button', { name: /^Calls a day, at most/ })).first();
  await box.click();
  await page.getByRole('option', { name: optionName, exact: true }).first().waitFor();
  const opts = await page.getByRole('option').allInnerTexts();
  // B482 point n (cycle 35): No limit first, in view as the list opens (never below the fold at 390).
  const noLimit = await page.getByRole('option', { name: 'No limit', exact: true }).first().evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }).catch(() => false);
  lastNoLimitInView = noLimit;
  await shot(page, `${tag}-options`);
  await page.getByRole('option', { name: optionName, exact: true }).first().click();
  await settle(page, 600);
  await shot(page, `${tag}-picked`);
  await ctx.close();
  return opts.map((o) => o.trim());
}

try {
  // 1  nothing set: 5 a day, so the day with 7 calls isn't offered
  {
    const { ctx, page } = await pageAs('local-client@example.com', 'Europe/London');
    const seen = await samSees(page);
    check('1 the day is in Sam’s booking month', Boolean(seen.btn), DAY);
    check('1 with nothing set (5 a day) the day with 7 calls is greyed', seen.btn && !seen.open);
    await shot(page, '1-client-day-greyed-at-5');
    await ctx.close();
  }

  // 2  the coach picks 8 calls, typing nothing
  const opts = await coachPicks('8 calls', '2-coach');
  check('2 the picker offers 1 to 12 calls', ['1 call', '5 calls', '8 calls', '12 calls'].every((o) => opts.includes(o)), opts.join(', '));
  check('2 … and No limit, first (B482 n)', opts[0] === 'No limit', opts.join(', '));
  check(`2 No limit is in view as the list opens at ${SIZE}`, lastNoLimitInView === true);
  check('2 … and nothing over 12', !opts.some((o) => /^(1[3-9]|20) calls$/.test(o)), opts.join(', '));
  check('2 8 is saved', String(await until(async () => (String(await perDay()) === '8' ? '8' : null), 8000)) === '8', String(await perDay()));

  // 3  Sam books the 8th call that day
  {
    const had = Number((await db.sql(`select count(*)::int as n from public.coach_sessions where profile_id = ${q(sam.id)}`))[0].n);
    const { ctx, page } = await pageAs('local-client@example.com', 'Europe/London');
    const seen = await samSees(page);
    check('3 with 8 a day the day opens for Sam', seen.btn && seen.open);
    if (seen.btn && seen.open) {
      await seen.btn.first().click();
      const times = seen.group.getByRole('radiogroup', { name: /^Times on/ }).getByRole('radio');
      await until(async () => (await times.count()) > 0);
      check('3 it offers times that day', (await times.count()) > 0);
      await times.last().click();
      await shot(page, '3-client-picks-8th');
      await seen.group.getByRole('button', { name: /^Book / }).click();
      const booked = await until(async () => Number((await db.sql(`select count(*)::int as n from public.coach_sessions where profile_id = ${q(sam.id)}`))[0].n) > had, 10000);
      check('3 Sam’s 8th call is booked', Boolean(booked));
      await settle(page, 1000);
      await shot(page, '3-client-booked');
      check('3 the day now has 8 calls', await callsOn(DAY) === 8, String(await callsOn(DAY)));
    }
    await ctx.close();
  }

  // 4  no 9th
  {
    const { ctx, page } = await pageAs('local-client@example.com', 'Europe/London');
    const seen = await samSees(page);
    check('4 with 8 calls the day is greyed again (no 9th)', seen.btn && !seen.open);
    await shot(page, '4-client-no-9th');
    await ctx.close();
  }

  // 5  No limit
  await coachPicks('No limit', '5-coach');
  check('5 No limit is saved as none', await until(async () => (await perDay()) === 'none', 8000));
  {
    const { ctx, page } = await pageAs('local-client@example.com', 'Europe/London');
    const seen = await samSees(page);
    check('5 with No limit the day opens again', seen.btn && seen.open);
    await shot(page, '5-client-no-limit');
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check('5 no sideways scroll', !wide);
    await ctx.close();
  }
} catch (e) {
  fail += 1;
  console.log(`FAIL the walk stopped: ${String(e?.message || e).slice(0, 300)}`);
}
check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
