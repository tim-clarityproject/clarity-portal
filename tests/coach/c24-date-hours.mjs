// Cycle 24 (B194 and B193; NEXT.md 9 Dec 07:22): date-specific hours, in the browser, on the LOCAL STAND-IN only, at
// 1280 or 390 (SIZES). Alex Morgan (the owner, in London) and Sam Carter, a client abroad who books when he likes,
// stood in New York (working rule 6). Invented names only; nothing is sent.
//   hours    Settings › Working hours › Clients' booking hours: "Add date-specific hours", a Thursday from the month
//            picker, Starts 12:00 and Ends 16:00 picked, Save: kept under booking_hours.dates (and the week kept)
//   b193     the Monday row's Ends list opens and Starts' box stays exactly where it was (both sizes)
//   book     Sam, in New York, opens Book a session on My coaching: that Thursday offers only 07:00 to 11:00 his time
//            (12:00 to 16:00 London), and the Wednesday before it still offers the week's earlier hours
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54520 APP_URL=http://127.0.0.1:4421 [SIZES=1280] \
//     node --import ./tests/scores/register.mjs tests/coach/c24-date-hours.mjs   (or run-suites --only c24-date-hours)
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
const SAM_EMAIL = 'local-client@example.com';
// Sam's zone (a persona walk gives its own: p11, the portfolio manager in Dubai, CLIENT_TZ=Asia/Dubai). The window
// 12:00 to 16:00 London is worked out on his clock.
const CLIENT_TZ = process.env.CLIENT_TZ || 'America/New_York';
const RUN = process.env.RUN || '1';
const minutesThere = (day, hhmm) => {
  const at = new Date(`${day}T${hhmm}:00Z`); // London is GMT in December and January (the suite's own dates)
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: CLIENT_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at).split(':').map(Number);
  return h * 60 + m;
};
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const sql = (s) => db.sql(s);
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekday = (key) => new Date(`${key}T12:00:00Z`).getUTCDay();
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayTitle = (key) => `${DAYS[weekday(key)]} ${Number(key.slice(8))} ${MONTHS[Number(key.slice(5, 7)) - 1]}`;
const monthTitle = (key) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
// The first Thursday at least 3 days on: past the 24-hour cut-off, with the Wednesday before it too, and inside the 14
// days a client is shown times for (MY_BOOKING_DAYS in src/lib/coach/calendar.js). Cycle 32 (C31-SUITES): "at least 8
// days on" made it 14 days on when the suite ran on a Thursday, at the window's very end, so it showed no times.
let D = addDay(TODAY, 3); while (weekday(D) !== 4) D = addDay(D, 1);
const D2 = addDay(D, -1); // the Wednesday before: the week's own hours (the Thursday after can fall on a holiday)
/** "7:00 am", "07:00" or "19:00" as minutes from midnight. */
const minutesOf = (w) => {
  const m = /(\d{1,2}):(\d{2})\s*(am|pm)?/i.exec(String(w));
  if (!m) return null;
  let h = Number(m[1]) % (m[3] ? 12 : 24);
  if (m[3] && m[3].toLowerCase() === 'pm') h += 12;
  return h * 60 + Number(m[2]);
};

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width, zone = 'Europe/London') {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`) }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
async function toMonth(box, key) {
  for (let i = 0; i < 14; i += 1) {
    const title = (await words(box.locator('.ds-calbar-title, .ds-calbar h2, .ds-freemonth-words').first())).replace(/\. Choose another month$/, '');
    if (title.includes(monthTitle(key))) return;
    const [m, y] = title.split(' ');
    const shown = `${y}-${String(MONTHS.indexOf(m) + 1).padStart(2, '0')}`;
    await box.getByRole('button', { name: shown < key.slice(0, 7) ? 'Next month' : 'Previous month', exact: true }).first().click();
  }
}
async function pickTime(box, value) {
  await box.click();
  await box.fill(value);
  await box.press('Enter');
}

async function hours(width) {
  const t = `${width} hours`;
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/settings/hours`);
    const section = page.locator('section.cc-wh').filter({ hasText: 'Clients’ booking hours' }).first();
    await section.waitFor();
    await settle(page, 800);

    // B193: open Monday's Ends list; Starts' box doesn't move.
    const monday = section.getByRole('group', { name: 'Monday' });
    const starts = monday.getByRole('combobox', { name: 'Starts' }).first();
    const ends = monday.getByRole('combobox', { name: 'Ends' }).first();
    // Measured against Ends' own box, since opening the list may scroll the page to show it.
    const gap = async () => { const a = await starts.boundingBox(); const b = await ends.boundingBox(); return a && b ? { dy: a.y - b.y, dx: a.x - b.x } : null; };
    const before = await gap();
    await ends.click();
    await page.waitForTimeout(400);
    const after = await gap();
    await shot(page, `b193-ends-open-${width}-r${RUN}`);
    check(`${width} b193: opening Ends' list leaves Starts beside it, where it was`, before && after && Math.abs(before.dy - after.dy) < 1 && Math.abs(before.dx - after.dx) < 1 && Math.abs(after.dy) < 1, `${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
    await page.keyboard.press('Escape');

    // B194: Add date-specific hours, the Thursday, 12:00 to 16:00, Save.
    await section.getByRole('button', { name: /^Add date-specific hours/ }).click();
    const picker = section.locator('.ds-datepick');
    await picker.waitFor();
    await toMonth(picker, D);
    await shot(page, `b194-picker-${width}-r${RUN}`);
    await picker.getByRole('button', { name: dayTitle(D), exact: true }).click();
    const dateRow = section.locator('.cc-wh-date').first();
    await dateRow.waitFor();
    const label = await dateRow.getAttribute('aria-label');
    await pickTime(dateRow.getByRole('combobox', { name: 'Starts' }), '12:00');
    await pickTime(dateRow.getByRole('combobox', { name: 'Ends' }), '16:00');
    await shot(page, `b194-date-row-${width}-r${RUN}`);
    await section.getByRole('button', { name: 'Save' }).click();
    const kept = await until(async () => {
      const [r] = await sql(`select s.booking_hours from public.coach_settings s join public.coaches c on c.id = s.coach_id join auth.users u on u.id = c.user_id where u.email = ${q(OWNER)}`);
      const v = r?.booking_hours?.dates?.[D];
      return Array.isArray(v) && v.length === 1 && v[0].from === '12:00' && v[0].to === '16:00' ? r.booking_hours : null;
    });
    check(`${t}: ${label} 12:00 to 16:00 is kept under the booking hours' dates`, Boolean(kept), '');
    check(`${t}: the week is kept with it`, Boolean(kept?.mon || kept?.thu), JSON.stringify(kept)?.slice(0, 200));
    await settle(page, 600);
    await page.reload();
    await section.waitFor();
    await settle(page, 800);
    const row = section.locator('.cc-wh-date').first();
    check(`${t}: after a reload the date shows with its own hours`, (await row.count()) === 1 && await row.getByRole('combobox', { name: 'Starts' }).inputValue() === '12:00', await words(section));
    await row.scrollIntoViewIfNeeded();
    await shot(page, `b194-saved-${width}-r${RUN}`);
  } finally { await ctx.close(); }
}

async function book(width) {
  const t = `${width} book`;
  // Sam is abroad: New York, on his record and his device.
  await db.exec(`update public.client_profiles set time_zone = ${q(CLIENT_TZ)} where email = ${q(SAM_EMAIL)}`);
  // Alex's practice is seeded relative to the day it is made, so whichever week this falls in may hold a two-day forum
  // or a morning of calls. Those two days are cleared, so what's measured is the date's own hours against the week's
  // (cycle 32, C31-SUITES: a driver fix; the seeded calendar, not the hours, emptied the Thursday).
  await db.exec(`delete from public.coach_cal_items i using public.coaches c join auth.users u on u.id = c.user_id
    where i.coach_id = c.id and u.email = ${q(OWNER)} and coalesce(i.starts_at, i.starts_on::timestamptz) < ${q(addDay(D, 1))}::timestamptz
      and coalesce(i.ends_at, (i.ends_on + 1)::timestamptz) > ${q(D2)}::timestamptz`);
  const { ctx, page } = await pageAs(SAM_EMAIL, width, CLIENT_TZ);
  try {
    await page.goto(`${APP}/coaching`);
    await settle(page, 2000);
    await shot(page, `b194-sam-coaching-${width}-r${RUN}`);
    await page.getByRole('button', { name: 'Book a session' }).first().click();
    const group = page.getByRole('group', { name: 'Book a session' });
    await group.waitFor();
    const timesOn = async (key) => {
      await toMonth(group, key);
      const btn = group.getByRole('button', { name: dayTitle(key), exact: true });
      if (await btn.isDisabled().catch(() => true)) return [];
      await btn.click();
      const radios = group.getByRole('radiogroup', { name: /^Times on/ }).getByRole('radio');
      await until(async () => (await radios.count()) > 0, 6000);
      return (await radios.allInnerTexts()).map((x) => x.trim());
    };
    const own = await timesOn(D);
    await shot(page, `b194-sam-books-${width}-r${RUN}`);
    const mins = own.map(minutesOf);
    check(`${t}: Sam sees times on ${D}`, own.length > 0, JSON.stringify(own));
    const lo = minutesThere(D, '12:00');
    const hi = minutesThere(D, '16:00');
    check(`${t}: every time on that Thursday is inside 12:00 to 16:00 London (${CLIENT_TZ})`, mins.length > 0 && mins.every((m) => m != null && m >= lo && m < hi), JSON.stringify(own));
    const weekly = await timesOn(D2);
    const early = weekly.map(minutesOf).filter((m) => m != null && m < minutesThere(D2, '12:00'));
    check(`${t}: the day before keeps the week's hours (times before 12:00 London)`, early.length > 0, JSON.stringify(weekly));
    await shot(page, `b194-sam-week-after-${width}-r${RUN}`);
  } finally { await ctx.close(); }
}

for (const width of SIZES) {
  for (const [name, fn] of [['hours', hours], ['book', book]]) {
    try { await fn(width); } catch (e) { check(`${name} ${width}: ran to the end`, false, e.message); }
  }
}
await browser.close();
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc24-date-hours: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
