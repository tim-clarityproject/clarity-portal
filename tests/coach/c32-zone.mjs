// Cycle 32, zone (NEXT.md 10 Dec 00:22, answer 5; (a), J10: a wrong time): dragging working hours on the calendar while
// travelling with "Move my booking hours" unticked. The calendar is drawn on the travel clock; the hours are saved on
// Settings' own zone (185). The handles must stand at the hours' travel-clock times and a drag must save the matching
// home time: what's dragged is what's saved. On the LOCAL STAND-IN only, at 1280 and 390 (SIZES), as one of two test
// coaches from tests/personas/coaches, signed in as Alex Morgan (the owner of seed part 6's practice):
//   PERSONA=c01  Dr Rowan Ashby-Kerr: Settings on UK time, in Chicago (calendars.travel_zone, the device in Chicago).
//                Monday 09:00 to 17:00 UK stands at 03:00 to 11:00; Finish dragged an hour later reads "Finish 12:00",
//                Done saves 18:00, and Settings › Working hours shows Monday ending 18:00 with "Times are in UK time".
//   PERSONA=c04  Joaquín Hallorann: Settings on Chicago time, in London. Monday 09:00 to 17:00 Chicago stands at 15:00 to
//                23:00 UK; Finish dragged an hour earlier reads "Finish 22:00", Done saves 16:00 Chicago.
// Each run puts the owner's settings back as they were. Invented people only; nothing is sent.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54760 APP_URL=http://127.0.0.1:4761 [SIZES=1280,390] [PERSONA=c04] [RUN=1]
//     node --import ./tests/scores/register.mjs tests/coach/c32-zone.mjs     (or run-suites --only c32-zone)
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';
import { wallClock } from '../../src/lib/time/index.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54760').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4761').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const PERSONA = process.env.PERSONA || 'c01';
const coachP = JSON.parse(readFileSync(new URL(`../personas/coaches/${PERSONA === 'c04' ? 'c04-coach-abroad' : 'c01-owner-practice'}.json`, import.meta.url), 'utf8'));
const FIRST = coachP.name.replace(/^Dr /, '').split(' ')[0];
// c01: home London, away in Chicago; c04: home Chicago, away in London.
const HOME = PERSONA === 'c04' ? 'America/Chicago' : 'Europe/London';
const AWAY = PERSONA === 'c04' ? 'Europe/London' : 'America/Chicago';
const HOME_WORDS = PERSONA === 'c04' ? 'Chicago time' : 'UK time';
// Monday 09:00 to 17:00 at home; on the away clock (December: London is 6 hours ahead of Chicago).
const SHOWN_START = PERSONA === 'c04' ? '15:00' : '03:00';
const SHOWN_FINISH = PERSONA === 'c04' ? '23:00' : '11:00';
const DRAG_MIN = PERSONA === 'c04' ? -60 : 60;
const WANT_SHOWN = PERSONA === 'c04' ? '22:00' : '12:00';
const WANT_SAVED = PERSONA === 'c04' ? '16:00' : '18:00';
const SHOTS = join(process.env.C32_SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle32-shots/zone'));
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const [owner] = await db.sql(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where u.email = ${q(OWNER)}`);
const [before] = await db.sql(`select time_zone, working_hours, booking_hours, calendars from public.coach_settings where coach_id = ${q(owner.id)}`);
const WEEK = { mon: { from: '09:00', to: '17:00' }, tue: { from: '09:00', to: '17:00' }, wed: { from: '09:00', to: '17:00' }, thu: { from: '09:00', to: '17:00' }, fri: { from: '09:00', to: '17:00' } };
const setAway = () => db.exec(`update public.coach_settings set time_zone = ${q(HOME)}, working_hours = ${q(JSON.stringify(WEEK))}::jsonb,
  calendars = coalesce(calendars, '{}'::jsonb) - 'home_zone' - 'home_place' || ${q(JSON.stringify({ travel_zone: AWAY, zone_answers: { [AWAY]: 'use' } }))}::jsonb
  where coach_id = ${q(owner.id)};`);
const putBack = () => db.exec(`update public.coach_settings set time_zone = ${q(before.time_zone)}, working_hours = ${before.working_hours ? `${q(JSON.stringify(before.working_hours))}::jsonb` : 'null'},
  calendars = ${before.calendars ? `${q(JSON.stringify(before.calendars))}::jsonb` : 'null'} where coach_id = ${q(owner.id)};`);

const today = wallClock(new Date(), AWAY).date;
const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
const MONDAY = addDay(today, ((8 - dow) % 7) || 7); // next Monday

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: AWAY, locale: 'en-GB' });
  const s = await db.session(OWNER);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, width, step) => page.screenshot({ path: join(SHOTS, `zone-${PERSONA}-${FIRST.toLowerCase()}-${width}-r${RUN}-${step}.png`) }).catch(() => {});

async function walk(width) {
  const t = `${PERSONA} ${width}`;
  await setAway();
  const { ctx, page } = await pageAs(width);
  try {
    await page.goto(`${APP}/coach/calendar?day=${MONDAY}`);
    await settle(page, 900);
    await page.getByRole('button', { name: /Calendar settings/ }).click();
    await page.getByRole('button', { name: 'Working hours', exact: true }).click();
    const col = page.locator(`.cc-cal--hours [data-cal-day="${MONDAY}"]`);
    await col.waitFor({ state: 'visible' });
    await settle(page, 400);
    const start = col.locator('.cc-cal-handle--from');
    const finish = col.locator('.cc-cal-handle--to');
    await finish.scrollIntoViewIfNeeded();
    check(`${t}: Monday's start stands at ${SHOWN_START} on the ${AWAY} clock`, (await start.getAttribute('aria-valuetext')) === `Start ${SHOWN_START}`, await start.getAttribute('aria-valuetext'));
    check(`${t}: Monday's finish stands at ${SHOWN_FINISH}`, (await finish.getAttribute('aria-valuetext')) === `Finish ${SHOWN_FINISH}`, await finish.getAttribute('aria-valuetext'));
    // The handle is drawn where its words say: level with that hour on the grid's own time column.
    const hours = await page.locator('.cc-cal--hours .cc-cal-col').first().locator('.cc-cal-hl').count();
    const box = await col.boundingBox();
    const fb = await finish.boundingBox();
    const perMin = box.height / (hours * 60);
    const labels = await page.locator('.cc-cal--hours .cc-cal-times').nth(1).locator('.cc-cal-hour').allInnerTexts();
    const fromHour = Number(String(labels[0]).slice(0, 2));
    const atMin = fromHour * 60 + (fb.y + fb.height / 2 - box.y) / perMin;
    const [fh, fm] = SHOWN_FINISH.split(':').map(Number);
    check(`${t}: the finish handle is drawn at ${SHOWN_FINISH} on the grid (within 10 minutes)`, Math.abs(atMin - (fh * 60 + fm)) <= 10, `${Math.round(atMin)} minutes`);
    await shot(page, width, '1-handles');

    // Drag the finish an hour (later for c01, earlier for c04), watching its words.
    const x = fb.x + fb.width / 2; const y0 = fb.y + fb.height / 2;
    await page.mouse.move(x, y0);
    await page.mouse.down();
    // Moves in 5-minute steps and stops as soon as the words read the hour (the page may scroll under the pointer on a
    // phone, so the distance is never trusted alone); it never goes past an hour and a half.
    let during = null;
    for (let i = 1; i <= 18; i += 1) {
      await page.mouse.move(x, y0 + Math.sign(DRAG_MIN) * 5 * perMin * i);
      await page.waitForTimeout(30);
      during = await finish.getAttribute('aria-valuetext');
      if (during === `Finish ${WANT_SHOWN}`) break;
    }
    await page.mouse.up();
    check(`${t}: dragged an hour, the handle reads Finish ${WANT_SHOWN}`, during === `Finish ${WANT_SHOWN}`, during);
    await shot(page, width, '2-dragged');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    const saved = await until(async () => { const [r] = await db.sql(`select working_hours from public.coach_settings where coach_id = ${q(owner.id)}`); return r?.working_hours?.mon?.to === WANT_SAVED ? r : null; });
    const [now] = await db.sql(`select working_hours, time_zone, calendars from public.coach_settings where coach_id = ${q(owner.id)}`);
    check(`${t}: Done saves Monday ending ${WANT_SAVED} ${HOME_WORDS} (what's dragged is what's saved)`, Boolean(saved), JSON.stringify(now?.working_hours?.mon));
    check(`${t}: Monday's start is unchanged at 09:00`, now?.working_hours?.mon?.from === '09:00', JSON.stringify(now?.working_hours?.mon));
    check(`${t}: Settings' zone stays ${HOME} and the travel zone ${AWAY}`, now?.time_zone === HOME && now?.calendars?.travel_zone === AWAY, JSON.stringify({ z: now?.time_zone, t: now?.calendars?.travel_zone }));
    await shot(page, width, '3-done');

    // Settings › Working hours: Monday ends at the matching home time, said in the home zone.
    await page.goto(`${APP}/coach/settings/hours`);
    await settle(page, 900);
    const day = page.locator('.cc-wh').first().locator('.cc-wh-day').filter({ hasText: 'Monday' }).first();
    await day.waitFor({ state: 'visible' });
    const dayWords = (await day.locator('input').evaluateAll((els) => els.map((e) => e.value))).join(' ');
    check(`${t}: Settings shows Monday 09:00 to ${WANT_SAVED}`, dayWords.includes('09:00') && dayWords.includes(WANT_SAVED), dayWords);
    const pageWords = (await page.locator('main, .cc-page').first().innerText()).replace(/\s+/g, ' ');
    check(`${t}: Settings says the hours are in ${HOME_WORDS}`, pageWords.includes(HOME_WORDS), pageWords.slice(0, 300));
    await day.scrollIntoViewIfNeeded();
    await shot(page, width, '4-settings');

    // Back on the calendar the handle stands where it was dropped.
    await page.goto(`${APP}/coach/calendar?day=${MONDAY}`);
    await settle(page, 900);
    await page.getByRole('button', { name: /Calendar settings/ }).click();
    await page.getByRole('button', { name: 'Working hours', exact: true }).click();
    const again = page.locator(`.cc-cal--hours [data-cal-day="${MONDAY}"] .cc-cal-handle--to`);
    await again.waitFor({ state: 'visible' });
    check(`${t}: opened again, the finish reads Finish ${WANT_SHOWN}`, (await again.getAttribute('aria-valuetext')) === `Finish ${WANT_SHOWN}`, await again.getAttribute('aria-valuetext'));
    // The arrow key moves it 15 minutes on the same clock, and saves 15 minutes on the home clock too.
    await again.focus();
    await page.keyboard.press('ArrowUp');
    const [wh, wm] = WANT_SHOWN.split(':').map(Number);
    const up = `${String(wh - (wm === 0 ? 1 : 0)).padStart(2, '0')}:${String((wm + 45) % 60).padStart(2, '0')}`;
    check(`${t}: ArrowUp reads Finish ${up}`, (await again.getAttribute('aria-valuetext')) === `Finish ${up}`, await again.getAttribute('aria-valuetext'));
    await shot(page, width, '5-again');
  } finally {
    await ctx.close();
    await putBack();
  }
}

try {
  for (const w of SIZES) await walk(w);
} finally {
  await browser.close();
  await putBack();
}
check(`no page errors (${PERSONA})`, errors.length === 0, errors.join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
