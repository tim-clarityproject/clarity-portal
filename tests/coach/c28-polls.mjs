// Cycle 28 (NEXT.md 9 Dec 17:22, sweep slice 3 item 9; BUILD-LIST B308), in the browser, on the LOCAL STAND-IN only, at
// 1280 and 390 (SIZES), with invented people asked: Kwame Mensah (his device in Chicago) and Lena Brandt (hers in
// Dubai), neither with a zone of their own, as a poll made in the portal now saves them (B308: never the coach's).
//   visit    each opens their own link: the page is in their own zone, and a time outside 07:00 to 20:00 there says
//            so on their side ("3:00 am Chicago time, early for you", "22:00 Dubai time, late for you"); each sends
//            that they can't make the first time
//   confirm  the coach (c01 Rowan, London, at 1280; c04 Joaquín, Chicago, at 390) presses Confirm on that time: asked
//            once, "Kwame and Lena can't make this time. Confirm it anyway?"; Not now leaves it open; Confirm anyway
//            confirms it, and the toast says what really happened ("Confirmed. Everyone asked gets the calendar
//            invite, including Kwame and Lena." once 106 tells people; otherwise the plan's own words)
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<API> APP_URL=http://127.0.0.1:<APP> [SIZES=1280,390] [SHOTS=<dir>] \
//     node --import ./tests/scores/register.mjs tests/coach/c28-polls.mjs   (or tests/suites/run-suites.mjs --only c28-polls)
// Its rows are its own (ids c2800000-…) and are taken out at the end. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54635').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4635').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(APP)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const SHOTS = process.env.C28_SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle28-shots/zone');
mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const db = standIn(API);
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };

const POLL = 'c2800000-0000-4000-8000-000000000001';
const OPT1 = 'c2800000-0000-4000-8000-000000000002';
const OPT2 = 'c2800000-0000-4000-8000-000000000003';
const KWAME = 'c2800000-0000-4000-8000-000000000004';
const LENA = 'c2800000-0000-4000-8000-000000000005';
const COACH = "(select c.id from public.coaches c join auth.users u on u.id = c.user_id where u.email = 'local-coach-owner@example.com')";
// A Tuesday in January (no clock change near it): 09:00 UTC is 3:00 am in Chicago and 13:00 in Dubai; 18:00 UTC is
// 12:00 pm in Chicago and 22:00 in Dubai.
const DAY = '2027-01-12';
const at = (hm) => `${DAY}T${hm}:00Z`;
const clean = () => exec(`delete from public.coach_polls where id = '${POLL}';`);
async function seed() {
  await clean();
  const r = await exec(`
    insert into public.coach_polls (id, coach_id, title, time_zone, status) values ('${POLL}', ${COACH}, 'Board prep with Kwame and Lena', 'Europe/London', 'open');
    insert into public.coach_poll_options (id, poll_id, coach_id, starts_at, ends_at, position) values
      ('${OPT1}', '${POLL}', ${COACH}, '${at('09:00')}', '${at('10:00')}', 0),
      ('${OPT2}', '${POLL}', ${COACH}, '${at('18:00')}', '${at('19:00')}', 1);
    insert into public.coach_poll_people (poll_id, coach_id, name, email, time_zone, vote_key, position) values
      ('${POLL}', ${COACH}, 'Kwame Mensah', 'kwame.mensah@example.invalid', null, '${KWAME}', 0),
      ('${POLL}', ${COACH}, 'Lena Brandt', 'lena.brandt@example.invalid', null, '${LENA}', 1);`);
  if (r?.ok === false || r?.error) throw new Error(`the poll wasn't made: ${JSON.stringify(r).slice(0, 200)}`);
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function context(width, timezoneId, email = null) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId, locale: 'en-GB' });
  if (email) {
    const s = await db.session(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const text = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true }).catch(() => {});

async function visit(width, key, zone, who, want, notWant) {
  const { ctx, page } = await context(width, zone);
  await page.goto(`${APP}/poll/${key}`, { waitUntil: 'domcontentloaded' });
  const opened = await page.getByText('Board prep with Kwame and Lena').first().waitFor().then(() => true, () => false);
  if (!opened) throw new Error(`${who}'s page didn't open: ${(await text(page.locator('body'))).slice(0, 200)} ${errors.join(' | ')} ${(await page.content()).slice(0, 300)}`);
  await page.waitForTimeout(700);
  const box = page.getByRole('combobox', { name: 'Your time zone' });
  const w = await text(page.locator('body'));
  check(`${width} ${who}: the page opens in their own zone (${zone}), never UK time`, new RegExp(zone.split('/')[1]).test(await box.inputValue()), await box.inputValue());
  for (const words of want) check(`${width} ${who}: reads "${words}"`, w.includes(words), w.slice(0, 400));
  for (const words of notWant) check(`${width} ${who}: never "${words}"`, !w.includes(words));
  await shot(page, `polls-visitor-${who.toLowerCase()}-${width}`);
  // They can make the second time only.
  const ticks = page.locator('.cc-poll-ticks [role=checkbox]');
  await ticks.nth(1).click();
  await page.getByRole('button', { name: /Send my answers|Save my answers/ }).click();
  const thanks = await until(async () => (await page.getByText('Thank you. Your answers are in').count()) > 0, 10000);
  check(`${width} ${who}: their answers are in (can't make the first time)`, Boolean(thanks), String(await ticks.count()));
  await ctx.close();
}

try {
  for (const width of SIZES) {
    await seed();
    await visit(width, KWAME, 'America/Chicago', 'Kwame', ['3:00 am Chicago time, early for you', '12:00 pm Chicago time'], ['12:00 pm Chicago time, early', 'UK time']);
    await visit(width, LENA, 'Asia/Dubai', 'Lena', ['22:00 Dubai time, late for you', '13:00 Dubai time'], ['13:00 Dubai time, ']);
    const votes = await db.sql(`select count(*)::int as n from public.coach_poll_votes where option_id = '${OPT1}' and can = false`);
    check(`${width}: both said they can't make the first time`, votes?.[0]?.n === 2, JSON.stringify(votes));

    const coach = width < 600 ? { who: 'c04-joaquin', zone: 'America/Chicago' } : { who: 'c01-rowan', zone: 'Europe/London' };
    const { ctx, page } = await context(width, coach.zone, OWNER);
    await page.goto(`${APP}/coach/calendar/polls/${POLL}`);
    await page.waitForSelector('.cc-app');
    await page.getByText('Times offered').first().waitFor();
    await page.waitForTimeout(1200);
    // A coach whose laptop is in another zone is asked once (cycle 28's zone question): the poll is judged on their saved zone.
    const keep = page.getByRole('button', { name: /^Keep .* time$/ });
    if (await keep.isVisible().catch(() => false)) { await keep.click(); await page.waitForTimeout(500); }
    const confirmFirst = page.locator('.cc-poll-row').first().getByRole('button', { name: /^Confirm / });
    const tapped = await confirmFirst.click({ timeout: 8000 }).then(() => true, (e) => e.message.split('\n').slice(0, 6).join(' '));
    if (tapped !== true) { await shot(page, `polls-coach-debug-${width}`); throw new Error(`Confirm couldn't be pressed: ${tapped}`); }
    const ask = page.locator('[data-ask="confirm-anyway"]');
    await ask.waitFor({ timeout: 8000 }).catch(() => {});
    check(`${width} ${coach.who}: Confirm on a time two can't make asks once`, (await text(ask)).includes('Kwame and Lena can’t make this time. Confirm it anyway?'), await text(ask));
    await shot(page, `polls-coach-ask-${coach.who}-${width}`);
    await ask.getByRole('button', { name: 'Not now' }).click();
    await page.waitForTimeout(400);
    const still = await db.sql(`select status from public.coach_polls where id = '${POLL}'`);
    check(`${width} ${coach.who}: Not now leaves the poll open`, (await ask.count()) === 0 && still?.[0]?.status === 'open', JSON.stringify(still));
    await confirmFirst.click();
    await page.locator('[data-action="confirm-anyway"]').click();
    const done = await until(async () => { const r = await db.sql(`select status, confirmed_option_id from public.coach_polls where id = '${POLL}'`); return r?.[0]?.status === 'confirmed' ? r[0] : null; });
    check(`${width} ${coach.who}: Confirm anyway confirms that time`, done?.confirmed_option_id === OPT1, JSON.stringify(done));
    const toast = await until(async () => { const t = await text(page.locator('.ds-toast-region')); return /Confirmed/.test(t) ? t : null; }, 6000);
    const ready = await db.sql('select public.invite_notices_ready() as r').catch(() => null);
    const told = ready?.[0]?.r === true;
    check(`${width} ${coach.who}: the toast says what really happened${told ? ' (everyone asked gets the invite)' : ''}`,
      told ? String(toast).includes('Confirmed. Everyone asked gets the calendar invite, including Kwame and Lena.') : /Confirmed for/.test(String(toast)), toast);
    await shot(page, `polls-coach-confirmed-${coach.who}-${width}`);
    await ctx.close();
  }
  check('no page error', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('ran to its end', false, e.message.split('\n')[0]);
} finally {
  await clean().catch(() => {});
  await browser.close();
}
console.log(`Polls (cycle 28): ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
