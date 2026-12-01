// The whole coach portal reads the coach's own time zone (the Friday pack, part 1; Tim, 1 Dec 2026): Settings' zone,
// else the device's until one is set. On the local stand-in only (never a hosted project), with the browser's own
// clock in another zone (Playwright's timezoneId):
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54930 APP_URL=http://127.0.0.1:5930 \
//     node --import ./tests/scores/register.mjs tests/coach/coach-zone.mjs
//
// The coach (the standing owner account) is put on Kiritimati's clock (UTC+14) and the device on Pago Pago's (UTC-11),
// so the coach's day is always a day or two ahead of the device's. Today's date, a session's day and its clock time,
// the bell's and the activity log's "Today, 10:00" all follow the coach; with no zone saved, the device's. Everything
// it changes is put back.
import { chromium } from 'playwright';
import { dayIn, instantAt, addDays } from '../../src/lib/time/index.js';
// "Wednesday 25 November", as the design's dayTitle draws Today's label.
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayTitle = (key) => { const [y, m, d] = key.split('-').map(Number); const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); return `${WEEKDAYS[(w + 6) % 7]} ${d} ${MONTHS[m - 1]}`; };

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = process.env.APP_URL || 'http://127.0.0.1:5910';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('The coach zone suite runs on the local stand-in only.'); process.exit(2); }
const WHO = 'local-coach-owner@example.com';
const COACH_ZONE = 'Pacific/Kiritimati';
const DEVICE_ZONE = 'Pacific/Pago_Pago';
const SESSION_ID = '5eed0600-7a7a-4000-8000-00000000f001';

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${said}` : ''}`); } };

const coach = (await sql(`select c.id, cs.time_zone from public.coaches c join auth.users u on u.id = c.user_id left join public.coach_settings cs on cs.coach_id = c.id where u.email = '${WHO}'`))[0];
if (!coach?.id) { console.error('The stand-in has no owner account.'); process.exit(2); }
const client = (await sql(`select id from public.client_profiles where coach_id = '${coach.id}' and merged_into is null and coalesce(status, '') <> 'past' limit 1`))[0];
if (!client?.id) { console.error('The stand-in owner has no client.'); process.exit(2); }
const before = coach.time_zone;
const setZone = (z) => exec(`insert into public.coach_settings (coach_id, time_zone) values ('${coach.id}', ${z ? `'${z}'` : 'null'}) on conflict (coach_id) do update set time_zone = excluded.time_zone`);

const now = new Date();
const coachToday = dayIn(COACH_ZONE, now);
const deviceToday = dayIn(DEVICE_ZONE, now);
// 23:30 on the coach's clock today: late enough to be still to come whenever the suite runs.
const startsAt = instantAt(coachToday, '23:30', COACH_ZONE).toISOString();

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
try {
  check('the coach\'s day and the device\'s differ', coachToday !== deviceToday && coachToday > deviceToday, `${coachToday} ${deviceToday}`);
  const made = await exec(`delete from public.coach_sessions where id = '${SESSION_ID}'; insert into public.coach_sessions (id, coach_id, profile_id, starts_at, minutes, kind) values ('${SESSION_ID}', '${coach.id}', '${client.id}', '${startsAt}', 60, 'coaching')`);
  check('a session today on the coach\'s clock', made.ok === true, JSON.stringify(made).slice(0, 200));
  const session = await sessionOf(WHO);
  const open = async (zoneSaved) => {
    await setZone(zoneSaved);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: DEVICE_ZONE });
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
    await page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
    await page.locator('.ds-open-label').first().waitFor({ timeout: 30000 });
    return { ctx, page, errors };
  };

  // ---------------------------------------------------------------- the coach's zone saved
  {
    const { ctx, page, errors } = await open(COACH_ZONE);
    check('the device really is in Pago Pago', await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone) === DEVICE_ZONE);
    const label = (await page.locator('.ds-open-label').first().innerText()).trim();
    check('Today is the coach\'s day', label.toLowerCase() === dayTitle(coachToday).toLowerCase(), `${label} (the coach's ${dayTitle(coachToday)}, the device's ${dayTitle(deviceToday)})`);
    await page.locator('.cc-today-calls').first().waitFor({ timeout: 15000 }).catch(() => {});
    const calls = (await page.locator('.cc-today-calls').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
    check('Today\'s session is listed, at the coach\'s 23:30', calls.includes('23:30'), calls.slice(0, 200));
    // The session's own page: its day and time on the coach's calendar and clock, never the device's.
    const short = (key) => { const d = dayTitle(key).split(' '); return `${d[0].slice(0, 3)} ${d[1]} ${d[2].slice(0, 3)}`; };
    await page.goto(`${APP}/coach/sessions/${SESSION_ID}`, { waitUntil: 'networkidle' });
    await page.locator('h1').first().waitFor({ timeout: 20000 });
    await page.waitForTimeout(600);
    const text = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    check('the session\'s page: the coach\'s day and 23:30', (text.includes(short(coachToday)) || /\btoday\b/i.test(text)) && text.includes('23:30') && !text.includes(short(deviceToday)), text.slice(0, 240));
    // The owner's activity log: "Today, 10:05" on the coach's clock.
    const marker = `Coach zone suite ${Date.now()}`;
    await exec(`insert into public.activity_log (kind, summary, created_at) values ('other', '${marker}', now())`);
    const at = new Date();
    const clocks = [0, 60000, -60000].map((d) => new Intl.DateTimeFormat('en-GB', { timeZone: COACH_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at.getTime() + d)));
    await page.goto(`${APP}/coach/settings/log`, { waitUntil: 'networkidle' });
    await page.getByText(marker).first().waitFor({ timeout: 20000 }).catch(() => {});
    const log = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    const around = log.slice(Math.max(0, log.indexOf(marker) - 60), log.indexOf(marker) + marker.length + 60);
    check('the activity log says "Today" at the coach\'s clock time', clocks.some((c) => around.includes(`Today, ${c}`)), around);
    await exec(`delete from public.activity_log where summary = '${marker}'`);
    // The calendar opens on the coach's today.
    await page.goto(`${APP}/coach/calendar`, { waitUntil: 'networkidle' });
    await page.locator('h1').first().waitFor({ timeout: 20000 });
    const cal = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    check('the calendar shows the session at 23:30', cal.includes('23:30'), cal.slice(0, 160));
    check('no page error', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // ---------------------------------------------------------------- no zone saved: the device's
  {
    const { ctx, page, errors } = await open(null);
    const label = (await page.locator('.ds-open-label').first().innerText()).trim();
    check('with no zone saved, Today is the device\'s day', label.toLowerCase() === dayTitle(deviceToday).toLowerCase(), `${label} (the device's ${dayTitle(deviceToday)})`);
    const calls = (await page.locator('.cc-today-calls').count()) ? await page.locator('.cc-today-calls').first().innerText() : '';
    check('... and the coach\'s session (tomorrow or later there) isn\'t today\'s', !calls.includes('23:30') || addDays(deviceToday, 0) === coachToday);
    check('no page error with no zone', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
} finally {
  await browser.close();
  await exec(`delete from public.coach_sessions where id = '${SESSION_ID}'`);
  await setZone(before || null);
}
console.log(`Coach time zone: ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
