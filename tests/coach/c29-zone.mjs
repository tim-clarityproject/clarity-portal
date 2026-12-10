// Cycle 29, zone (NEXT.md 9 Dec 18:22): B326, B324, B320 with B309 and the Calendar week's weekend, in the browser, on
// the LOCAL STAND-IN only, at 1280 and 390 (SIZES; PARTS picks parts), as one of two test coaches from
// tests/personas/coaches (PERSONA=c01: Dr Rowan Ashby-Kerr, the device in London, offering to p13 Marcus Deverell in
// Chicago; PERSONA=c04: Joaquín Hallorann, the device in Chicago, offering to p08 Tamsin Rourke in Sydney), signed in as
// Alex Morgan, the owner of seed part 6's practice, whose zone in Settings is London. Invented people only.
//   offer    B326: Offer times to the reader: the grid's first column is the reader's zone (its hours on the reader's
//            clock), the coach's own (UK) second; B324: a time at night for them is picked, its tile says ", early for
//            Marcus" (or late), and Email the times asks once ("3:00 am is night for Marcus in Chicago. Send it
//            anyway?"), nothing sent; the second press sends it (STANDIN_SENT)
//   weekend  NEXT.md 18:22 answer 4: with Show weekends off, a week with a Saturday regatta shows its weekend; a week with
//            nothing on its weekend shows five days
//   plan     B320: "Train to Leeds" (a travel item, 10:00 to 12:00 the coach's time) is in Plan my day's Your day and no
//            to-do is offered a time on it; a time after it is
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54630 APP_URL=http://127.0.0.1:4630 STANDIN_SENT=<file> [SIZES=1280,390]
//     [PARTS=offer,weekend,plan] [PERSONA=c04] node --import ./tests/scores/register.mjs tests/coach/c29-zone.mjs
//   (or run-suites --only c29-zone). It writes to the stand-in (its rows are tagged). Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';
import { instantAt, wallClock, zonePlace } from '../../src/lib/time/index.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54630').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4630').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const PERSONA = process.env.PERSONA || 'c01';
const coachP = JSON.parse(readFileSync(new URL(`../personas/coaches/${PERSONA === 'c04' ? 'c04-coach-abroad' : 'c01-owner-practice'}.json`, import.meta.url), 'utf8'));
const reader = JSON.parse(readFileSync(new URL(`../personas/people/${PERSONA === 'c04' ? 'p08-sales-director-sydney' : 'p13-time-poor-vp-us'}.json`, import.meta.url), 'utf8'));
const DEVICE = coachP.timeZone || 'Europe/London';
const READER_TZ = reader.timeZone;
const READER_FIRST = reader.name.split(' ')[0];
const SHOTS = join(process.env.C29_SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle29-shots/zone'), PERSONA);
mkdirSync(SHOTS, { recursive: true });
const SENT = process.env.STANDIN_SENT || join(tmpdir(), 'clarity-standin-sent.json');
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'offer,weekend,plan').split(','));
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const db = standIn(API);
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);

let pass = 0; let fail = 0;
const walk = [];
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sql = (s) => db.sql(s);
const exec = (s) => db.exec(s);
const sent = () => { try { return JSON.parse(readFileSync(SENT, 'utf8')); } catch { return []; } };
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const mondayOf = (key) => { const d = new Date(`${key}T12:00:00Z`); return addDay(key, -((d.getUTCDay() + 6) % 7)); };

const [owner] = await sql(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where u.email = ${q(OWNER)}`);
const [set] = await sql(`select time_zone from public.coach_settings where coach_id = ${q(owner.id)}`);
const COACH_TZ = set?.time_zone || DEVICE; // the coach portal reads Settings' zone (time-zones.md rule 12)
const TODAY = wallClock(new Date(), COACH_TZ).date;

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: DEVICE });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}-r${RUN}.png`) }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();

// ---------------------------------------------------------------- B326 and B324
async function offer(width) {
  const phone = width < 600;
  const t = `offer ${width} ${PERSONA}`;
  const seen = ['Calendar'];
  const person = { name: `${reader.name} ${tag}${width}`, email: `${reader.name.toLowerCase().replace(/[^a-z]+/g, '.')}.${tag}${width}@example.invalid` };
  await exec(`insert into public.coach_leads (coach_id, name, email, source, time_zone) values (${q(owner.id)}, ${q(person.name)}, ${q(person.email)}, 'other', ${q(READER_TZ)})`);
  const before = sent().length;
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/calendar`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    await page.locator('.cc-cal-opening-acts').getByRole('button', { name: 'Offer times by email' }).click();
    seen.push('Offer times by email');
    const bar = page.getByRole('group', { name: 'Offer times by email' });
    await bar.waitFor();
    await bar.getByRole('searchbox', { name: 'Who’s it for?' }).or(bar.getByRole('textbox', { name: 'Who’s it for?' })).first().fill(reader.name.split(' ')[0]);
    await bar.getByRole('listitem').filter({ hasText: person.name }).first().click();
    seen.push(`Picked ${READER_FIRST}`);
    for (let i = 0; i < (phone ? 2 : 1); i += 1) await page.getByRole('button', { name: phone ? 'Next day' : 'Next week' }).first().click();
    await settle(page, 800);
    // B326: the reader's zone heads the first column, the coach's own the second.
    const heads = await page.locator('.cc-cal-head .cc-cal-zone').allInnerTexts();
    check(`${t}: the first time column is ${zonePlace(READER_TZ)}, the coach's ${zonePlace(COACH_TZ)} second (B326)`, heads[0]?.trim() === zonePlace(READER_TZ) && heads[1]?.trim() === zonePlace(COACH_TZ), JSON.stringify(heads));
    const firstDay = await page.locator('[data-cal-day]').first().getAttribute('data-cal-day');
    const cols = page.locator('.cc-cal-body .cc-cal-times');
    const theirs = (await cols.nth(0).locator('.cc-cal-hour').allInnerTexts()).map((s) => s.trim());
    const mine = (await cols.nth(1).locator('.cc-cal-hour').allInnerTexts()).map((s) => s.trim());
    const want = mine.map((m) => wallClock(instantAt(firstDay, m, COACH_TZ), READER_TZ).time);
    check(`${t}: each row's first column is that hour on ${READER_FIRST}'s clock, so no zone sums`, mine.length > 0 && JSON.stringify(theirs) === JSON.stringify(want), JSON.stringify({ theirs: theirs.slice(0, 4), want: want.slice(0, 4) }));
    await shot(page, `${t}-1-columns`);
    seen.push('The week with their zone first');
    // B324: pick a time at night for the reader: the first coach hour shown whose start is 22:00 to 06:00 for them.
    // The middle of the night hours shown (Chicago's 3:00 am is UK 09:00), clear of the grid's sticky head on a phone.
    const nights = mine.filter((m) => { const h = wallClock(instantAt(firstDay, m, COACH_TZ), READER_TZ).hour; return h >= 22 || h < 6; });
    const night = nights[Math.floor(nights.length / 2)];
    let tileWords = '';
    if (!night) console.log(`note ${t}: no hour on the grid is night for ${READER_FIRST}`);
    else {
      const label = cols.nth(1).locator('.cc-cal-hour').nth(mine.indexOf(night));
      const days = page.locator('[data-cal-day]');
      for (let round = 0; round < (phone ? 5 : 1) && !tileWords; round += 1) {
        if (round > 0) { await page.getByRole('button', { name: 'Next day' }).first().click(); await settle(page, 500); }
        const n = await days.count();
        for (let c = 0; c < n && !tileWords; c += 1) {
          await label.evaluate((el) => el.scrollIntoView({ block: 'center' }));
          await page.waitForTimeout(150);
          const lb = await label.boundingBox();
          const col = await days.nth(c).boundingBox();
          if (!lb || !col) continue;
          await page.mouse.click(col.x + col.width / 2, lb.y + 4);
          await page.waitForTimeout(300);
          const tile = page.locator('[data-cal-day] .cc-cal-tile', { hasText: /(early|late) for / }).first();
          if (await tile.count()) tileWords = await words(tile);
        }
      }
    }
    check(`${t}: the picked tile says it's early or late for ${READER_FIRST} (B324, B256's words)`, new RegExp(`in ${zonePlace(READER_TZ)}, (early|late) for ${READER_FIRST}`).test(tileWords), tileWords || await words(bar));
    await shot(page, `${t}-2-picked`);
    seen.push('A night time picked');
    if (tileWords) {
      const clock = tileWords.split(' in ')[0].replace(/^.*?(\d{1,2}:\d\d( am| pm)?)$/, '$1');
      await bar.getByRole('button', { name: 'Email the times' }).click();
      await settle(page, 400);
      const ask = await words(bar.locator('[data-night-ask]'));
      check(`${t}: Email the times asks once first (B324)`, ask === `${clock} is night for ${READER_FIRST} in ${zonePlace(READER_TZ)}. Send it anyway?`, ask || await words(bar));
      check(`${t}: nothing is sent before the answer`, sent().slice(before).filter((m) => m.to === person.email).length === 0);
      const again = bar.getByRole('button', { name: 'Send it anyway' });
      check(`${t}: the main button says Send it anyway`, (await again.count()) === 1, await words(bar));
      await bar.scrollIntoViewIfNeeded();
      await shot(page, `${t}-3-ask`);
      seen.push('The night ask');
      await again.click();
      const mail = await until(async () => sent().slice(before).find((m) => m.kind === 'offer_times' && m.to === person.email), 10000);
      check(`${t}: the second press sends it, never refused`, Boolean(mail), JSON.stringify(sent().slice(before)).slice(0, 200));
      const toast = await words(page.locator('.ds-toast').last());
      check(`${t}: the toast says where they went`, toast.includes(`The times are on their way to ${READER_FIRST}`), toast);
      await shot(page, `${t}-4-sent`);
      seen.push('Sent');
    }
    walk.push({ item: 'B326, B324', width, screens: seen });
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- the week's weekend
async function weekend(width) {
  const phone = width < 600;
  const t = `weekend ${width} ${PERSONA}`;
  const busyWeek = mondayOf(addDay(TODAY, 14));
  const sat = addDay(busyWeek, 5);
  // The quiet week: the first week after the busy one whose weekend has nothing on it. The practice seed is dated from
  // the day it is made, so a fixed "next week" can hold a seeded Saturday session (cycle 32 triage: on Thu 10 Dec the
  // week of 28 Dec had Ellis Grant's Saturday call, and rightly showed seven days).
  const weekendBusy = async (monday) => {
    const from = instantAt(addDay(monday, 5), '00:00', COACH_TZ).toISOString();
    const to = instantAt(addDay(monday, 7), '00:00', COACH_TZ).toISOString();
    const [r] = await sql(`select (select count(*) from public.coach_cal_items where coach_id = ${q(owner.id)} and coalesce(starts_at, starts_on::timestamptz) < ${q(to)} and coalesce(ends_at, ends_on::timestamptz + interval '1 day', starts_at) > ${q(from)})
      + (select count(*) from public.coach_sessions where coach_id = ${q(owner.id)} and starts_at >= ${q(from)} and starts_at < ${q(to)})::int as n`);
    return Number(r?.n) > 0;
  };
  let quietWeek = addDay(busyWeek, 7);
  for (let i = 0; i < 12 && await weekendBusy(quietWeek); i += 1) quietWeek = addDay(quietWeek, 7);
  const title = `Harbour Rowing regatta ${tag}${width}`;
  await exec(`update public.coach_settings set calendars = jsonb_set(calendars, '{weekends}', 'false'::jsonb) where coach_id = ${q(owner.id)};
    insert into public.coach_cal_items (coach_id, kind, title, starts_at, ends_at, time_zone, calendar, busy)
      values (${q(owner.id)}, 'event', ${q(title)}, ${q(instantAt(sat, '10:00', COACH_TZ).toISOString())}, ${q(instantAt(sat, '12:00', COACH_TZ).toISOString())}, ${q(COACH_TZ)}, 'work', true);`);
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/calendar?view=week&day=${busyWeek}`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    if (phone) {
      const list = await words(page.locator('.cc-cal-main'));
      check(`${t}: the phone's week lists the Saturday regatta with Show weekends off`, list.includes(title), list.slice(0, 300));
    } else {
      const days = await page.locator('.cc-cal-head .cc-cal-day').count();
      const tile = await page.locator('[data-cal-day] .cc-cal-tile', { hasText: title }).count();
      check(`${t}: with Show weekends off, the week with a Saturday regatta shows its weekend`, days === 7 && tile === 1, JSON.stringify({ days, tile }));
      check(`${t}: Show weekends stays the setting`, (await page.getByText('Show weekends', { exact: true }).count()) >= 1);
    }
    await shot(page, `${t}-1-busy-weekend`);
    await page.goto(`${APP}/coach/calendar?view=week&day=${quietWeek}`);
    await settle(page, 1200);
    if (!phone) {
      const days = await page.locator('.cc-cal-head .cc-cal-day').count();
      check(`${t}: a week with nothing on its weekend shows five days`, days === 5, String(days));
    }
    await shot(page, `${t}-2-quiet-weekend`);
    walk.push({ item: 'Week view weekend', width, screens: ['Calendar week with a Saturday regatta', 'The next week'] });
  } finally {
    await ctx.close();
    await exec(`delete from public.coach_cal_items where title = ${q(title)};`);
  }
}

// ---------------------------------------------------------------- B320
async function plan(width) {
  const t = `plan ${width} ${PERSONA}`;
  const train = `Train to Leeds ${tag}${width}`;
  const todo = `Write up the Harbour Rowing notes ${tag}${width}`;
  const wd = new Date(`${TODAY}T12:00:00Z`).getUTCDay();
  if (wd === 0 || wd === 6) { console.log(`note ${t}: today is a weekend, so Plan my day isn't offered; skipped`); return; }
  await exec(`delete from public.coach_days where coach_id = ${q(owner.id)} and day = '${TODAY}';
    insert into public.coach_cal_items (coach_id, kind, title, starts_at, ends_at, time_zone, calendar, busy)
      values (${q(owner.id)}, 'travel', ${q(train)}, ${q(instantAt(TODAY, '10:00', COACH_TZ).toISOString())}, ${q(instantAt(TODAY, '12:00', COACH_TZ).toISOString())}, ${q(COACH_TZ)}, 'work', true);
    insert into public.coach_todos (coach_id, title, planned_on, someday, position, minutes) values (${q(owner.id)}, ${q(todo)}, '${TODAY}', false, 9960, 60);`);
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    // The coach's morning, never ahead of the real clock (sign-in rule 46).
    const morning = instantAt(TODAY, '08:30', COACH_TZ);
    if (morning > new Date()) { console.log(`note ${t}: it isn't 08:30 yet on the coach's clock; skipped`); return; }
    await page.clock.setFixedTime(morning);
    await page.goto(`${APP}/coach`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    const link = page.locator('.cc-today-offerlink');
    if (await link.count()) await link.first().click(); else await page.getByRole('button', { name: 'Plan my day' }).first().click();
    await panel(page).waitFor();
    await settle(page, 400);
    const seen = ['Today', 'Plan my day: What carried over'];
    for (let i = 0; i < 3 && !/Put them between calls/.test(await words(panel(page))); i += 1) {
      await panel(page).getByRole('button', { name: 'Next' }).click(); await settle(page, 300);
      seen.push(/Pick today/.test(await words(panel(page))) ? 'Pick today’s to-dos' : 'Put them between calls');
    }
    const day = await words(panel(page).getByRole('list', { name: 'Your day, in time order' }));
    check(`${t}: Your day shows the train at 10:00 (B320)`, day.includes(`10:00 ${train}`), day.slice(0, 300));
    await shot(page, `${t}-1-your-day`);
    await panel(page).getByRole('button', { name: `Add a time for “${todo}”` }).click(); await settle(page, 300);
    await panel(page).getByRole('combobox', { name: 'When will you do it?' }).click(); await settle(page, 300);
    const options = (await page.getByRole('option').allInnerTexts()).map((s) => s.trim()).filter((s) => /^\d\d:\d\d$/.test(s));
    const onTrain = options.filter((o) => o >= '09:15' && o < '12:00'); // a 60-minute to-do from 09:15 on would run into it
    check(`${t}: no time on the train is offered for an hour's to-do`, options.length > 0 && onTrain.length === 0, JSON.stringify(onTrain));
    check(`${t}: 12:00, straight after it, is offered`, options.includes('12:00') || options.some((o) => o > '12:00'), JSON.stringify(options.slice(0, 12)));
    await shot(page, `${t}-2-times`);
    await page.keyboard.press('Escape');
    seen.push('A time for the to-do');
    walk.push({ item: 'B320', width, screens: seen });
  } finally {
    await ctx.close();
    await exec(`delete from public.coach_cal_items where title = ${q(train)}; delete from public.coach_todos where title = ${q(todo)};`);
  }
}

for (const width of SIZES) {
  for (const [name, fn] of [['offer', offer], ['weekend', weekend], ['plan', plan]]) {
    if (!PARTS.has(name)) continue;
    try { await fn(width); } catch (e) { check(`${name} ${width}: ran to the end`, false, e.message); }
  }
}
await browser.close();
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`walk ${JSON.stringify(walk)}`);
console.log(`\nc29-zone: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
