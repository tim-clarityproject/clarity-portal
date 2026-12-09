// Cycle 6, h4: booking never makes people hunt or retry, and "Who calls?" (NEXT.md 8 Dec 08:35 answers 2 and 3;
// BUILD-LIST C5-7, C5-8, C5-9). A lasting browser test and the run-through's own walk, on the local stand-in only
// (seed parts 5 and 6: Alex Morgan's practice; invented people only), at 1280 and 390:
//   A  the coach, Alex: Book a call waits for the calendar's busy times ("Checking your calendar."), then shows the
//      suggestions first and the month under them; a day gone or taken up by a busy time is greyed; any month is one tap
//      from the month's name; a busy time typed into Starts is taken as the next free one, so Book never refuses a clash.
//   B  "Who calls?": Sam's engagement is By phone, They call you, Alex's mobile in Settings: Book a call shows it chosen
//      with "They'll call you on …", and the call is kept with who_calls 'client' and Alex's number.
//   C  the client, Sam (in London) and Jordan (abroad, in Chicago): My coaching's Book a session is the month with free
//      days (no strip of day pills, nothing cut at 390: C5-9), and Sam reads "Call Alex on …".
// Run: POSTGREST_BIN=… node tests/suites/run-suites.mjs --only booking-hunt (or LOCAL_SUPABASE_URL and APP_URL by hand).
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { signJwt } from '../scale/local-keys.mjs';
import { addDays, instantAt, wallClock } from '../../src/lib/time/index.js';
import { pickOwnDay, shownMonth, untilKnown } from './bookOwnTime.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54630';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4630').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle6-shots/h4-booking');
mkdirSync(SHOTS, { recursive: true });
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const server = createClient(API, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const ok = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };
const OWNER = 'local-coach-owner@example.com';
const SAM = { email: 'local-client@example.com', id: '5eed0600-0002-4000-8000-000000000001' };
const JORDAN = { email: 'local-org-client@example.com', id: '5eed0600-0002-4000-8000-000000000002' };
const MOBILE = '+447700900321';
const LON = 'Europe/London';
const ONLY = new Set((process.env.PARTS || 'A,B,C,D').split(','));

const results = [];
const errors = [];
const check = (name, good, said = '') => { results.push({ name, good: Boolean(good) }); console.log(`${good ? 'PASS' : 'FAIL'}  ${name}${good || !said ? '' : `  (${String(said).slice(0, 220)})`}`); };
const browser = await chromium.launch({ args: ['--mute-audio'] });
async function pageAs(email, { width = 1280, height = 900, phone = false, zone = LON } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: zone });
  const s = await sessionOf(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`) });
const coach = ok(await server.from('coaches').select('id').eq('role', 'owner').limit(1).maybeSingle(), 'owner');
const today = wallClock(new Date(), LON).date;
// A weekday 10 to 16 days ahead: the day the busy times go on.
let busyDay = addDays(today, 10);
while ([0, 6].includes(new Date(`${busyDay}T12:00:00Z`).getUTCDay())) busyDay = addDays(busyDay, 1);
const clashDay = addDays(busyDay, 1);

async function bookCall(page) {
  // Book a call from the calendar, with Sam picked (his client page offers it only while nothing is booked).
  await page.goto(`${APP}/coach/calendar/book`);
  await settle(page, 1500);
  const dlg = page.getByRole('dialog', { name: 'Book a call' });
  await dlg.waitFor();
  await dlg.getByRole('combobox', { name: /^Who is it with/ }).first().click(); await settle(page, 300);
  await page.getByRole('option', { name: 'Sam Carter', exact: true }).click(); await settle(page, 400);
  return dlg;
}

try {
  // Google busy times on two days: one taking the whole of the coach's day (06:00 to 22:00), one hour on the next.
  const cal = ok(await server.from('coach_google_calendars').upsert({ coach_id: coach.id, google_id: 'family.h4@group.calendar.example', name: 'Family', busy_on: true }, { onConflict: 'coach_id,google_id' }).select().single(), 'calendar');
  await server.from('coach_busy_times').delete().eq('calendar_id', cal.id);
  ok(await server.from('coach_busy_times').insert([
    { coach_id: coach.id, calendar_id: cal.id, event_id: 'h4-whole-day', title: 'Away day', starts_at: instantAt(busyDay, '05:00', LON).toISOString(), ends_at: instantAt(busyDay, '23:00', LON).toISOString() },
    { coach_id: coach.id, calendar_id: cal.id, event_id: 'h4-hour', title: 'School run', starts_at: instantAt(clashDay, '10:00', LON).toISOString(), ends_at: instantAt(clashDay, '11:00', LON).toISOString() },
  ]), 'busy');

  if (ONLY.has('A')) {
    for (const [tag, size] of [['1280', {}], ['390', { width: 390, height: 844, phone: true }]]) {
      const { ctx, page } = await pageAs(OWNER, size);
      const dlg = await bookCall(page);
      await untilKnown(dlg);
      const text = await dlg.innerText();
      const order = text.indexOf('When?') >= 0 && text.indexOf('Or pick a day') > text.indexOf('When?');
      check(`A ${tag}: the suggestions come first, the month to pick a day under them`, order, text.slice(0, 300));
      check(`A ${tag}: there is no "Choose my own time" step`, !/Choose my own time/.test(text));
      await shot(page, `A-book-call-${tag}`);
      const own = dlg.locator('.cc-book-own');
      const yesterday = own.locator(`.ds-cal button.ds-cal-day[aria-label^="${new Date(`${addDays(today, -1)}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(',', '')}"]`);
      if (await yesterday.count()) check(`A ${tag}: a day gone is greyed`, await yesterday.isDisabled());
      check(`A ${tag}: a day the coach's Google calendar takes up is greyed, so it can't be picked`, (await pickOwnDay(dlg, busyDay)) === false, busyDay);
      await shot(page, `A-busy-day-greyed-${tag}`);
      // Any month one tap from its name.
      const before = await shownMonth(dlg);
      await own.locator('.ds-freemonth-title').click();
      const months = await own.getByRole('group', { name: 'Choose a month' }).getByRole('button').count();
      check(`A ${tag}: the month's name lists every month in reach (two years)`, months >= 24, String(months));
      await shot(page, `A-months-${tag}`);
      const far = await own.getByRole('group', { name: 'Choose a month' }).getByRole('button').nth(5).getAttribute('aria-label');
      await own.getByRole('group', { name: 'Choose a month' }).getByRole('button').nth(5).click();
      await untilKnown(dlg);
      check(`A ${tag}: one tap on a month shows it`, (await shownMonth(dlg)) !== before && far.startsWith((await own.locator('.ds-freemonth-title').getAttribute('aria-label')).split('.')[0]), far);
      // Back to the clash day: 10:00 is busy, so typed it's taken as the next free time; Book saves at once.
      check(`A ${tag}: the day after the busy one can be picked`, await pickOwnDay(dlg, clashDay), clashDay);
      const box = dlg.getByLabel('Starts', { exact: true });
      await box.click();
      const listed = await page.locator('.ds-tp-list [role="option"]').allInnerTexts();
      check(`A ${tag}: Starts offers only free times: none from 10:00 to 10:45`, listed.length > 10 && !listed.some((t) => /^10:(00|15|30|45)$/.test(t)), listed.slice(10, 20).join(' '));
      await box.fill('10:00'); await box.press('Enter');
      const took = await box.getAttribute('data-time');
      // The next one listed at or after 10:00, never inside the school run (10:00 to 11:00). Which one it is depends on
      // what else the seed has booked that day (cycle 22: 14:15 on Tue 22 Dec), so it's read from the list, not fixed.
      const next = listed.find((t) => t >= '10:00');
      check(`A ${tag}: 10:00 typed is taken as the next free time (${next})`, Boolean(next) && took === next && next >= '11:00', `${took} ${next}`);
      await shot(page, `A-clash-taken-as-next-${tag}`);
      if (tag === '1280') {
        const had = ok(await server.from('coach_cal_items').select('id').eq('profile_id', SAM.id), 'before').length;
        await dlg.getByRole('button', { name: /^Book the call|^Book \d/ }).click();
        await settle(page, 1500);
        const items = ok(await server.from('coach_cal_items').select('id, starts_at').eq('profile_id', SAM.id), 'after');
        check(`A ${tag}: Book saves the call at ${took}, first time, no retry`, items.length === had + 1 && items.some((i) => wallClock(i.starts_at, LON).time === took && wallClock(i.starts_at, LON).date === clashDay), `${had} -> ${items.length}`);
      }
      await ctx.close();
    }
  }

  if (ONLY.has('B') || ONLY.has('C') || ONLY.has('D')) {
    ok(await server.from('coaches').update({ mobile: MOBILE }).eq('id', coach.id), 'mobile');
    ok(await server.from('engagements').update({ place_kind: 'phone', place: null, who_calls: 'client' }).eq('profile_id', SAM.id).eq('status', 'active'), 'engagement');
  }
  if (ONLY.has('B')) {
    for (const [tag, size] of [['1280', {}], ['390', { width: 390, height: 844, phone: true }]]) {
      const { ctx, page } = await pageAs(OWNER, size);
      const dlg = await bookCall(page);
      await untilKnown(dlg);
      // The one-box Where? (cycle 29): who calls is in the box's words.
      const chosen = await dlg.getByRole('combobox', { name: 'Where?' }).inputValue().catch(() => '');
      check(`B ${tag}: Book a call's Where? has the engagement's "they call you"`, chosen === 'By phone, they call you', chosen);
      check(`B ${tag}: and says the number they'll ring`, (await dlg.innerText()).includes(`They'll call you on ${MOBILE}, your number in Settings.`));
      check(`B ${tag}: with no box for their number`, (await dlg.getByLabel('Their phone number').count()) === 0);
      await shot(page, `B-who-calls-${tag}`);
      if (tag === '1280') {
        await dlg.getByRole('radio').filter({ hasText: /\d\d:\d\d/ }).first().click();
        await dlg.getByRole('button', { name: /^Book the call|^Book \d/ }).click();
        await settle(page, 1500);
        const item = ok(await server.from('coach_cal_items').select('who_calls, location, place_kind').eq('profile_id', SAM.id).eq('place_kind', 'phone').order('created_at', { ascending: false }).limit(1).maybeSingle(), 'item');
        check('B 1280: the call is kept as theirs to make, with Alex\'s number', item?.who_calls === 'client' && item?.location === MOBILE, JSON.stringify(item));
      }
      await ctx.close();
    }
  }

  if (ONLY.has('D')) {
    // D  "Who calls?" in Add engagement: Robin, a new client with none, Per session by phone.
    const ROBIN = '5eed0600-0002-4000-8000-00000000001c';
    for (const [tag, size] of [['1280', {}], ['390', { width: 390, height: 844, phone: true }]]) {
      await server.from('engagements').delete().eq('profile_id', ROBIN);
      const { ctx, page } = await pageAs(OWNER, size);
      await page.goto(`${APP}/coach/clients/${ROBIN}`);
      await settle(page, 1500);
      const add = page.getByRole('button', { name: /^(Add engagement|Add an engagement)$/ }).first();
      if (!(await add.isVisible().catch(() => false))) await page.getByRole('button', { name: /^Engagement/ }).first().click().catch(() => {});
      await page.getByRole('button', { name: /^(Add engagement|Add an engagement)$/ }).first().click();
      const panel = page.getByRole('dialog', { name: 'Add engagement' });
      await panel.waitFor();
      await panel.getByRole('radio', { name: 'Per session: books when they like' }).click();
      // B124 (cycle 7): Per session starts on Per session invoicing, which needs the price of a session.
      await panel.getByRole('textbox', { name: 'Price of a session' }).fill('175');
      await panel.getByRole('radio', { name: '60 min' }).click();
      await panel.getByRole('radio', { name: 'By phone' }).click();
      const who = panel.getByRole('radiogroup', { name: 'Who calls?' });
      check(`D ${tag}: By phone asks "Who calls?", starting on "You call them", with their number's box`, (await who.locator('[aria-checked="true"]').innerText().catch(() => '')) === 'You call them' && (await panel.getByLabel('Their phone number').count()) === 1);
      await who.getByRole('radio', { name: 'They call you' }).click();
      check(`D ${tag}: They call you says the coach's own number, and asks for none`, (await panel.innerText()).includes(`They'll call you on ${MOBILE}, your number in Settings.`) && (await panel.getByLabel('Their phone number').count()) === 0);
      await shot(page, `D-add-engagement-who-calls-${tag}`);
      await panel.getByRole('button', { name: 'Add engagement' }).click();
      await settle(page, 1500);
      const e = ok(await server.from('engagements').select('place_kind, who_calls, place').eq('profile_id', ROBIN).maybeSingle(), 'robin');
      check(`D ${tag}: the engagement is kept By phone, the client calling`, e?.place_kind === 'phone' && e?.who_calls === 'client' && e?.place == null, JSON.stringify(e));
      await ctx.close();
    }
  }

  if (ONLY.has('C')) {
    for (const [who, zone] of [[SAM, LON], [JORDAN, 'America/Chicago']]) {
      for (const [tag, size] of [['390', { width: 390, height: 844, phone: true }], ['1280', {}]]) {
        const name = who === SAM ? 'sam' : 'jordan';
        const { ctx, page } = await pageAs(who.email, { ...size, zone });
        await page.goto(`${APP}/coaching`);
        await settle(page, 2000);
        const button = page.getByRole('button', { name: 'Book a session', exact: true });
        if (!(await button.count())) { check(`C ${name} ${tag}: My coaching offers Book a session`, false, (await page.locator('body').innerText()).slice(0, 200)); await ctx.close(); continue; }
        await button.click();
        const group = page.getByRole('group', { name: 'Book a session' });
        await group.waitFor();
        await group.locator('.ds-freemonth').waitFor({ timeout: 20000 }).catch(() => {});
        await settle(page, 600);
        check(`C ${name} ${tag}: the days are a month, not a strip of day pills`, (await group.locator('.ds-freemonth .ds-cal').count()) === 1 && (await group.getByRole('radiogroup', { name: 'Day' }).count()) === 0);
        const cut = await group.evaluate((el) => [...el.querySelectorAll('button, .ds-q, .ds-cal-day')].filter((b) => b.offsetParent && b.innerText.trim() && b.scrollWidth > b.clientWidth + 1).map((b) => b.innerText).slice(0, 4));
        check(`C ${name} ${tag}: nothing in it is cut (C5-9)`, cut.length === 0, cut.join(' | '));
        const enabled = group.locator('.ds-cal button.ds-cal-day:not([disabled])');
        const greyed = group.locator('.ds-cal button.ds-cal-day.ds-cal-day--off');
        check(`C ${name} ${tag}: days with free times can be picked and the rest are greyed`, (await enabled.count()) > 0 && (await greyed.count()) > 0, `${await enabled.count()} free, ${await greyed.count()} greyed`);
        const times = group.getByRole('radiogroup', { name: /^Times on/ }).getByRole('radio');
        check(`C ${name} ${tag}: the first free day's times show at once`, (await times.count()) > 0);
        if (who === SAM) check(`C sam ${tag}: Sam reads who calls: "Call Alex on …"`, (await group.innerText()).includes(`Call Alex on ${MOBILE}.`), (await group.innerText()).slice(0, 200));
        if (who === JORDAN) check(`C jordan ${tag}: the times are in Jordan's own zone`, /The times are in [^.]*(Chicago|Central)/.test(await group.innerText()), (await group.innerText()).slice(0, 160));
        await shot(page, `C-${name}-my-coaching-${tag}`);
        if (tag === '1280') {
          // The job done end to end: a later free day, its first time, Book; the session is kept, first time.
          const had = ok(await server.from('coach_sessions').select('id').eq('profile_id', who.id), 'had').length;
          await enabled.nth(Math.min(2, (await enabled.count()) - 1)).click();
          await times.first().click();
          await group.getByRole('button', { name: /^Book / }).click();
          await settle(page, 1500);
          const now = ok(await server.from('coach_sessions').select('id').eq('profile_id', who.id), 'now').length;
          check(`C ${name} ${tag}: picking a free day and a time books it at once, with no retry`, now === had + 1, `${had} -> ${now}`);
          await shot(page, `C-${name}-booked-${tag}`);
        }
        await ctx.close();
      }
    }
  }
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.good);
console.log(`\nbooking-hunt: ${results.length - failed.length} of ${results.length} passed${errors.length ? `; page errors: ${[...new Set(errors)].slice(0, 3).join(' | ')}` : ''}`);
process.exit(failed.length || errors.length ? 1 : 0);
