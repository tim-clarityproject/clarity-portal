// B188 (cycle 23, fixl; migration 154): a poll's own page (/poll/<key>) opens in the visitor's own zone, as Calendly
// and Doodle do, never the coach's. A person asked whose zone the coach never set (Dorrit) sees the times in her
// device's zone (Chicago); one whose zone is set (Wendell, Chicago) sees his, from a device in Tokyo too; the confirmed
// page says the time in her zone and offers the zone choice, and choosing Tokyo there changes the time.
// Local stand-in only (tests/scale/stack.mjs with 154), invented people, muted; every row it makes is taken out.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54930 APP_URL=http://127.0.0.1:4930 [SIZES=390,1280] [SHOTS=<dir>] \
//     node --import ./tests/scores/register.mjs tests/coach/poll-zone.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54930';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4930').replace(/\/$/, '');
if (!/127\.0\.0\.1|localhost/.test(API) || !/127\.0\.0\.1|localhost/.test(APP)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SIZES = (process.env.SIZES || '390,1280').split(',').map(Number);
const SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 240)}` : ''}`); } };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

const POLL = 'b1880000-0000-4000-8000-000000000001';
const OPT1 = 'b1880000-0000-4000-8000-000000000002';
const OPT2 = 'b1880000-0000-4000-8000-000000000003';
const DORRIT = 'b1880000-0000-4000-8000-000000000004';
const WENDELL = 'b1880000-0000-4000-8000-000000000005';
const COACH = "(select c.id from public.coaches c join auth.users u on u.id = c.user_id where u.email = 'local-coach-owner@example.com')";
// Two times a week ahead, on whole UTC hours: 16:30 and 18:00 in London are 10:30 and 12:00 in Chicago, 01:30 and 03:00
// the next day in Tokyo.
const day = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
const at = (hm) => `${day}T${hm}:00Z`;

const clean = () => exec(`delete from public.coach_polls where id = '${POLL}';`);
async function seed(status = 'open') {
  await clean();
  const r = await exec(`
    insert into public.coach_polls (id, coach_id, title, time_zone, status) values ('${POLL}', ${COACH}, 'Three-way with Fenwick Hale', 'Europe/London', 'open');
    insert into public.coach_poll_options (id, poll_id, coach_id, starts_at, ends_at, position) values
      ('${OPT1}', '${POLL}', ${COACH}, '${at('16:30')}', '${at('17:30')}', 0),
      ('${OPT2}', '${POLL}', ${COACH}, '${at('18:00')}', '${at('19:00')}', 1);
    insert into public.coach_poll_people (poll_id, coach_id, name, time_zone, vote_key) values
      ('${POLL}', ${COACH}, 'Dorrit Lanyon', null, '${DORRIT}'),
      ('${POLL}', ${COACH}, 'Wendell Ashgrove', 'America/Chicago', '${WENDELL}');
    ${status === 'confirmed' ? `update public.coach_polls set status = 'confirmed', confirmed_option_id = '${OPT1}' where id = '${POLL}';` : ''}`);
  if (r?.ok === false || r?.error) throw new Error(`the poll wasn't made: ${JSON.stringify(r).slice(0, 200)}`);
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
const words = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ');
async function open(width, key, timezoneId) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, isMobile: width < 600, hasTouch: width < 600, timezoneId, locale: 'en-GB' });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await page.goto(`${APP}/poll/${key}`, { waitUntil: 'domcontentloaded' });
  await page.getByText('Three-way with Fenwick Hale').first().waitFor({ timeout: 15000 });
  await sleep(600);
  return { ctx, page, errors };
}
const zoneBox = (page) => page.getByRole('combobox', { name: 'Your time zone' });

try {
  for (const width of SIZES) {
    await seed('open');
    const there = await sql(`select public.poll_page('${DORRIT}') ? 'person_zone' as there`);
    check(`${width}: 154 is on the stand-in (poll_page answers person_zone)`, there?.[0]?.there === true, JSON.stringify(there).slice(0, 120));
    // Dorrit: no zone of her own, her device in Chicago.
    let v = await open(width, DORRIT, 'America/Chicago');
    let w = await words(v.page);
    check(`${width}: Dorrit (no zone set, a device in Chicago) sees the times in Chicago time, never UK time`, /Chicago/.test(await zoneBox(v.page).inputValue()) && /10:30/.test(w) && /12:00/.test(w) && !/16:30/.test(w), `${await zoneBox(v.page).inputValue()} | ${w.slice(0, 300)}`);
    if (SHOTS) await v.page.screenshot({ path: `${SHOTS}/b188-open-nozone-${width}.png`, fullPage: true });
    check(`${width}: no page error`, v.errors.length === 0, v.errors.join(' | '));
    await v.ctx.close();
    // Wendell: Chicago set by the coach, his device in Tokyo: the coach's choice for him wins.
    v = await open(width, WENDELL, 'Asia/Tokyo');
    w = await words(v.page);
    check(`${width}: Wendell (Chicago set for him) sees Chicago time from a device in Tokyo`, /Chicago/.test(await zoneBox(v.page).inputValue()) && /10:30/.test(w), `${await zoneBox(v.page).inputValue()} | ${w.slice(0, 200)}`);
    await v.ctx.close();

    // Confirmed: Dorrit's page says the time in her zone, with the zone choice, and Tokyo changes it.
    await seed('confirmed');
    v = await open(width, DORRIT, 'America/Chicago');
    const line = async () => (await v.page.locator('.cc-book-done').innerText().catch(() => '')).replace(/\s+/g, ' ');
    check(`${width}: confirmed, Dorrit reads her time in Chicago (10:30), not UK time`, /10:30/.test(await line()) && !/16:30/.test(await line()), await line());
    check(`${width}: confirmed, the zone choice is there`, (await zoneBox(v.page).count()) === 1 && /Chicago/.test(await zoneBox(v.page).inputValue()));
    check(`${width}: confirmed, the page is on the column's left edge (a form, sign-in rule 49)`, (await v.page.locator('.cc-book--message').count()) === 0);
    if (SHOTS) await v.page.screenshot({ path: `${SHOTS}/b188-confirmed-chicago-${width}.png`, fullPage: true });
    await zoneBox(v.page).click();
    await zoneBox(v.page).fill('Tokyo');
    await sleep(900);
    await zoneBox(v.page).press('Enter');
    await sleep(700);
    check(`${width}: confirmed, choosing Tokyo shows the time there (01:30 the next day)`, /01:30/.test(await line()) && /Tokyo|Japan/.test(await zoneBox(v.page).inputValue()), `${await line()} | ${await zoneBox(v.page).inputValue()}`);
    check(`${width}: Add to calendar is still offered`, (await v.page.getByRole('button', { name: /Add to calendar/ }).count()) + (await v.page.getByRole('link', { name: /Add to calendar/ }).count()) > 0);
    if (SHOTS) await v.page.screenshot({ path: `${SHOTS}/b188-confirmed-tokyo-${width}.png`, fullPage: true });
    check(`${width}: confirmed, no page error`, v.errors.length === 0, v.errors.join(' | '));
    await v.ctx.close();
  }
} catch (e) {
  check('ran to its end', false, e.message.split('\n')[0]);
} finally {
  await clean().catch(() => {});
  await browser.close();
}
console.log(`Poll zone (B188): ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
