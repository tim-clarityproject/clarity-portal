// Cycle 33 (NEXT.md 10 Dec 09:22, answer 4k): the coach suites' set week (tests/clock-shift.mjs). Run by
// tests/suites/run-suites.mjs, which puts every clock at Wednesday 9 Dec 2026, 09:30 London: the stand-in's database,
// the suite's Node and the coach's page all read that week, and seed part 6 is laid out as written (BASE moved by
// whole weeks), whatever day the suites run. On the LOCAL STAND-IN only, as Alex Morgan (seed part 6). One size a run.
//
//   W1  the database, Node and the page agree on the set day and time, to within a minute
//   W2  coach Today is "Wednesday 9 December" with the seed's three sessions of the day (Priya 08:30, Grace 10:00,
//       Elena 14:30), Priya's already past and Grace's 10:00 offered as Join on Zoom
//   W3  the calendar's week opens on Monday 7 December
//
//   LOCAL_SUPABASE_URL=… APP_URL=… SIZES=1280|390 SHOTS=<folder> CLARITY_CLOCK_OFFSET_MS=… \
//     node --import ./tests/scores/register.mjs tests/coach/c33-set-week.mjs   (or run-suites --only c33-set-week)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { standIn } from '../personas/lib/standin.mjs';
import { SET_DAY, SUITE_CLOCK, clockOffset } from '../clock-shift.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54720').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4720').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle33-shots/r2seed');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const db = standIn(API);
let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const flat = (t) => String(t || '').replace(/\s+/g, ' ');
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `c33-set-week-${name}-${SIZE}.png`) }).catch(() => {});

if (!clockOffset()) { console.log('FAIL the set week: run it from tests/suites/run-suites.mjs (CLARITY_CLOCK_OFFSET_MS is not set)'); console.log('0 passed, 1 failed'); process.exit(1); }
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
  const session = await db.session('local-coach-owner@example.com');
  await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);

  // W1
  const [row] = await db.sql(`select extract(epoch from now()) * 1000 as ms, to_char(now() at time zone 'Europe/London', 'YYYY-MM-DD') as day`);
  await page.goto(`${APP}/coach`);
  const pageNow = await page.evaluate(() => Date.now());
  const near = (ms) => Math.abs(ms - SUITE_CLOCK) < 10 * 60 * 1000 && ms >= SUITE_CLOCK - 1000;
  check(`W1 ${SIZE}: the database reads the set day (${SET_DAY})`, row.day === SET_DAY && near(Number(row.ms)), row.day);
  check(`W1 ${SIZE}: the suite's Node reads the set week`, near(Date.now()));
  check(`W1 ${SIZE}: the page reads the same moment as the database, to within a minute`, near(pageNow) && Math.abs(pageNow - Number(row.ms)) < 60000, new Date(pageNow).toISOString());

  // W2
  const today = await until(async () => { const t = flat(await page.locator('main').first().innerText()); return /COACHING SESSIONS/i.test(t) && /Elena Vasquez/.test(t) ? t : null; });
  await shot(page, 'today');
  check(`W2 ${SIZE}: Today is Wednesday 9 December`, /Wednesday 9 December/i.test(today || ''), (today || '').slice(0, 120));
  for (const [who, at] of [['Priya Shah', '08:30'], ['Grace Adeyemi', '10:00'], ['Elena Vasquez', '14:30']]) {
    check(`W2 ${SIZE}: the seed's ${at} session with ${who} is on Today`, new RegExp(`${at} ${who}`).test(today || ''), (today || '').slice(0, 400));
  }
  const join = await page.getByRole('link', { name: /Join on Zoom/ }).or(page.getByRole('button', { name: /Join on Zoom/ })).count();
  check(`W2 ${SIZE}: a coming session today offers Join on Zoom`, join >= 1, join);

  // W3
  await page.goto(`${APP}/coach/calendar?view=${PHONE ? 'day' : 'week'}&day=${SET_DAY}`);
  const cal = await until(async () => { const t = flat(await page.locator('main').first().innerText()); return /Priya|Grace|Elena/.test(t) ? t : null; });
  await shot(page, 'calendar');
  check(`W3 ${SIZE}: the calendar opens in the set week`, PHONE ? /9 Dec|Wednesday 9|Wed 9/i.test(cal || '') : /7\s*(Dec|December)|Mon\s*7|7 – 13|7–13/i.test(cal || ''), (cal || '').slice(0, 200));
  await ctx.close();
} catch (e) {
  check('stopped', false, e.message);
} finally {
  await browser.close();
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
