// Cycle 24 (C15, NEXT.md 9 Dec 07:22 item 4): Extend, Pause and End early on a running agreement, in the browser, on the
// LOCAL STAND-IN only, at 1280 and 390 (SIZES). Alex Morgan's practice (seed part 6), Priya Shah's CLARITY-AG-0003.
//   extend  the quick Fridays stay, "Another date" opens the month picker, a Wednesday is picked and kept
//   pause   From a quick Monday (one tap), Until from Another date (a Wednesday), the pause kept as picked
//   end     with that pause waiting, What's the last day? says "Priya’s pause starts on …. Ending early cancels it.", a
//           day before the pause is picked from Another date, and one press ends early and cancels the pause: the
//           pause's days cleared, the end back where it was before the pause, the early end kept
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54520 APP_URL=http://127.0.0.1:4421 [SIZES=1280,390] \
//     node --import ./tests/scores/register.mjs tests/coach/c24-agreement-dates.mjs   (or run-suites --only c24-agreement-dates)
// It writes to the stand-in: start it again from its snapshot to run it twice. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54520').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4421').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle24-shots/booking');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280').split(',').map(Number);
const OWNER = 'local-coach-owner@example.com';
const AG = '5eed0600-0009-4000-8000-000000000003';
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const sql = (s) => db.sql(s);
const londonDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const TODAY = londonDay();
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekday = (key) => new Date(`${key}T12:00:00Z`).getUTCDay(); // 0 Sunday
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayTitle = (key) => `${DAYS[weekday(key)]} ${Number(key.slice(8))} ${MONTHS[Number(key.slice(5, 7)) - 1]}`;
const monthTitle = (key) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
const nextWednesdayFrom = (key) => { let d = addDay(key, 1); while (weekday(d) !== 3) d = addDay(d, 1); return d; };

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`), fullPage: false }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const agreement = async () => (await sql(`select coalesce(a.ends_on, (v.terms->>'endsOn')::date)::text as ends_on, ending_on::text as ending_on, ending_by, paused_from::text as paused_from, paused_to::text as paused_to from public.agreements a join public.agreement_versions v on v.agreement_id = a.id and v.version = a.current_version where a.id = '${AG}'`))[0];

async function openChange(page, kind) {
  await page.goto(`${APP}/coach/agreements/${AG}?change=${kind}`);
  await page.waitForSelector('.ap-flow');
  await settle(page, 500);
}
/** Press "Another date", then the day in the month picker, moving month by month to it. */
async function pickAnother(page, key) {
  await page.getByRole('radio', { name: 'Another date' }).click();
  const box = page.locator('.ds-datepick');
  await box.waitFor();
  for (let i = 0; i < 14; i += 1) {
    const title = await words(box.locator('.ds-calbar-title'));
    if (title.includes(monthTitle(key))) break;
    const [m, y] = title.split(' ');
    const shown = `${y}-${String(MONTHS.indexOf(m) + 1).padStart(2, '0')}`;
    await box.getByRole('button', { name: shown < key.slice(0, 7) ? 'Next month' : 'Previous month' }).click();
  }
  await box.getByRole('button', { name: dayTitle(key), exact: true }).click();
}
const next = async (page) => { await page.waitForTimeout(500); return page.locator('.ds-tool-foot button, .ds-stepfoot button').filter({ hasText: /^Next$/ }).first().click(); };
const finish = async (page, re) => { await page.waitForTimeout(700); await page.getByRole('button', { name: re }).last().click(); };

async function run(width) {
  const t = `${width}`;
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    const start = await agreement();
    if (!start?.ends_on || start.paused_from || start.ending_on) { check(`${t}: AG-0003 is running with no pause or early end`, false, JSON.stringify(start)); return; }

    // ---- Extend: Another date, a Wednesday after the end (the quick list holds only Fridays).
    await openChange(page, 'extend');
    const quick = await page.getByRole('radio').count();
    check(`${t} extend: the quick Fridays stay, with Another date after them`, quick === 5 && await page.getByRole('radio', { name: 'Another date' }).count() === 1, `radios ${quick}`);
    const newEnd = nextWednesdayFrom(addDay(start.ends_on, 10));
    await pickAnother(page, newEnd);
    await shot(page, `c15-extend-another-${width}`);
    await next(page);
    await page.getByText(/^It ends on .* instead of/).first().waitFor();
    await shot(page, `c15-extend-check-${width}`);
    await finish(page, /^Extend to /);
    const ext = await until(async () => { const a = await agreement(); return a.ends_on === newEnd ? a : null; });
    await shot(page, `c15-extended-${width}`);
    check(`${t} extend: the picked Wednesday is the new end`, Boolean(ext), `${JSON.stringify(await agreement())} ${await words(page.locator('.ds-toast').last())} ${await words(page.locator('.ap-flow').first())}`);
    await settle(page, 800);

    // ---- Pause: From a quick Monday (one tap moves on), Until from Another date.
    await openChange(page, 'pause');
    const fromRadio = page.getByRole('radio').first();
    const fromLabel = await words(fromRadio);
    await fromRadio.click();
    await page.waitForTimeout(800);
    await shot(page, `c15-pause-from-${width}`);
    await page.getByText('Until when?').first().waitFor();
    const from = await until(async () => {
      // The From picked is the first Monday after today (pauseFromOptions).
      let d = addDay(TODAY, 1); while (weekday(d) !== 1) d = addDay(d, 1); return d;
    });
    const to = addDay(from, 16); // a Wednesday, which the quick Fridays never offer
    await pickAnother(page, to);
    await shot(page, `c15-pause-another-${width}`);
    await next(page);
    await page.getByText(/^It starts again after/).first().waitFor();
    await shot(page, `c15-pause-check-${width}`);
    await finish(page, /^Pause coaching$/);
    const p1 = await until(async () => { const a = await agreement(); return a.paused_from === from && a.paused_to === to ? a : null; });
    check(`${t} pause: kept from ${fromLabel} to the Wednesday picked`, Boolean(p1), JSON.stringify(await agreement()));
    await settle(page, 800);

    // ---- End early while that pause waits: one step, the pause cancelled.
    await openChange(page, 'end');
    await page.getByRole('radio').first().click(); // Priya asked
    await page.getByText('What’s the last day?').first().waitFor();
    const hint = await words(page.locator('.ds-tool-hint'));
    const fromWords = await until(async () => (await sql(`select to_char(date '${from}', 'Dy FMDD Mon') as w`))[0]?.w);
    check(`${t} end: the question says the pause waits and ending early cancels it`, hint.startsWith('Priya’s pause starts on ') && hint.endsWith('. Ending early cancels it.') && hint.includes(fromWords), hint);
    const last = addDay(from, -2) >= TODAY ? addDay(from, -2) : addDay(from, 3);
    await pickAnother(page, last);
    await shot(page, `c15-end-another-${width}`);
    await next(page);
    await page.getByText(/^Coaching no longer pauses from/).first().waitFor();
    await shot(page, `c15-end-check-${width}`);
    await finish(page, /^End on /);
    const done = await until(async () => { const a = await agreement(); return a.ending_on === last && !a.paused_from ? a : null; });
    check(`${t} end: one press ends early on the day picked and clears the pause`, Boolean(done), JSON.stringify(await agreement()));
    check(`${t} end: the end goes back to where it was before the pause`, done?.ends_on === newEnd, JSON.stringify(done));
    const toast = await words(page.locator('.ds-toast').last());
    check(`${t} end: the toast says the pause is cancelled`, /The pause is cancelled\. It ends on /.test(toast), toast);
    await settle(page, 800);
    await shot(page, `c15-ended-${width}`);
    const pageWords = await words(page.locator('main, .cc-app').first());
    check(`${t} end: the page offers Cancel the early end and no pause change`, pageWords.includes('Cancel the early end') && !pageWords.includes('Cancel the pause'), pageWords.slice(0, 200));
  } finally { await ctx.close(); }
}

for (const width of SIZES) {
  try { await run(width); } catch (e) { check(`${width}: ran to the end`, false, e.message); }
}
await browser.close();
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc24-agreement-dates: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
