// C25-POLL-ZONE (cycle 26, close; NEXT.md 9 Dec 08:22 answer 5; migration 165): a visitor's zone choice on a poll is
// saved with their answer (on their own row, so the coach sees it and the next visit opens in it) and remembered in the
// browser for their next visit, as Calendly and Doodle do; the zone box is never the whole column on a laptop.
// Local stand-in only (tests/scale/stack.mjs with 165), invented people, muted; every row it makes is taken out.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=390|1280 [SHOTS=<dir>] \
//     node --import ./tests/scores/register.mjs tests/coach/poll-zone-saved.mjs   (or run-suites --only poll-zone-saved)
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54720').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4720').replace(/\/$/, '');
if (!/127\.0\.0\.1|localhost/.test(API) || !/127\.0\.0\.1|localhost/.test(APP)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle26-shots/close');
mkdirSync(SHOTS, { recursive: true });
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 240)}` : ''}`); } };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await sleep(400); } };

const P1 = 'c2500000-0000-4000-8000-000000000001';
const P2 = 'c2500000-0000-4000-8000-000000000011';
const OPT1 = 'c2500000-0000-4000-8000-000000000002';
const OPT2 = 'c2500000-0000-4000-8000-000000000012';
const MARGIT = 'c2500000-0000-4000-8000-000000000004'; // asked on the first poll
const MARGIT2 = 'c2500000-0000-4000-8000-000000000014'; // the same visitor, asked again on a second poll
const COACH = "(select c.id from public.coaches c join auth.users u on u.id = c.user_id where u.email = 'local-coach-owner@example.com')";
// 16:30 UK a week ahead: 10:30 am in Chicago, 01:30 the next day in Tokyo.
const day = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
const clean = () => exec(`delete from public.coach_polls where id in ('${P1}', '${P2}');`);
await clean();
const made = await exec(`
  insert into public.coach_polls (id, coach_id, title, time_zone, status) values ('${P1}', ${COACH}, 'Three-way with Margit Ostrander', 'Europe/London', 'open'),
    ('${P2}', ${COACH}, 'Follow-up with Margit Ostrander', 'Europe/London', 'open');
  insert into public.coach_poll_options (id, poll_id, coach_id, starts_at, ends_at, position) values
    ('${OPT1}', '${P1}', ${COACH}, '${day}T16:30:00Z', '${day}T17:30:00Z', 0), ('${OPT2}', '${P2}', ${COACH}, '${day}T16:30:00Z', '${day}T17:30:00Z', 0);
  insert into public.coach_poll_people (poll_id, coach_id, name, time_zone, vote_key) values
    ('${P1}', ${COACH}, 'Margit Ostrander', null, '${MARGIT}'), ('${P2}', ${COACH}, 'Margit Ostrander', null, '${MARGIT2}');`);
check('the polls are made', made?.ok === true, JSON.stringify(made));

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
// One browser (one context) for the visitor's two visits, her device in Chicago.
const ctx = await browser.newContext({ viewport: { width: SIZE, height: SIZE < 600 ? 844 : 900 }, isMobile: SIZE < 600, hasTouch: SIZE < 600, timezoneId: 'America/Chicago', locale: 'en-GB' });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
const zoneBox = () => page.getByRole('combobox', { name: 'Your time zone' });
const words = async () => (await page.locator('body').innerText()).replace(/\s+/g, ' ');
try {
  await page.goto(`${APP}/poll/${MARGIT}`);
  await until(async () => /Three-way with Margit/i.test(await words()));
  await sleep(600);
  check('her first visit opens in her device’s zone (Chicago)', /Chicago/.test(await zoneBox().inputValue()) && /10:30/.test(await words()));
  if (SIZE >= 1024) {
    const box = await page.locator('.cc-book-zone').boundingBox();
    const col = await page.locator('.cc-book-col').boundingBox();
    check('the zone box isn’t the whole column on a laptop', box && col && box.width <= 342 && box.width < col.width - 40, `${box?.width} of ${col?.width}`);
  }
  await zoneBox().click();
  await zoneBox().fill('Tokyo');
  await sleep(900);
  await zoneBox().press('Enter');
  await sleep(600);
  check('choosing Tokyo shows the time there (01:30)', /01:30/.test(await words()) && /Tokyo|Japan/.test(await zoneBox().inputValue()), await zoneBox().inputValue());
  await page.locator('.cc-poll-ticks [role=checkbox], .cc-poll-ticks input[type=checkbox]').first().click();
  await page.getByRole('button', { name: 'Send my answers' }).click();
  await until(async () => /Your answers are in/.test(await words()));
  await page.screenshot({ path: join(SHOTS, `poll-zone-saved-${SIZE}.png`) }).catch(() => {});
  const row = await until(async () => { const r = await sql(`select time_zone from public.coach_poll_people where vote_key = '${MARGIT}'`); return r?.[0]?.time_zone === 'Asia/Tokyo' ? r[0] : null; });
  check('her zone is saved with her answer, on her own row (the coach sees it)', Boolean(row));
  // Next visit to the same poll: her saved zone.
  await page.reload();
  await until(async () => /Three-way with Margit/i.test(await words()));
  await sleep(600);
  check('the next visit to the poll opens in Tokyo', /Tokyo|Japan/.test(await zoneBox().inputValue()), await zoneBox().inputValue());
  // A second poll, nothing saved for her there: this browser remembers Tokyo.
  await page.goto(`${APP}/poll/${MARGIT2}`);
  await until(async () => /Follow-up with Margit/i.test(await words()));
  await sleep(600);
  check('a second poll opens in the zone this browser chose (Tokyo), not the device’s', /Tokyo|Japan/.test(await zoneBox().inputValue()) && /01:30/.test(await words()), await zoneBox().inputValue());
  await page.screenshot({ path: join(SHOTS, `poll-zone-remembered-${SIZE}.png`) }).catch(() => {});
} catch (e) {
  check('ran to its end', false, e.message.split('\n')[0]);
} finally {
  await clean().catch(() => {});
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
