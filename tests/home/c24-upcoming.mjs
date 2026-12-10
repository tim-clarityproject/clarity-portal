// Cycle 24 (tools): B205, peak moments and travel plans in Home's Upcoming (NEXT.md 9 Dec 07:22: accepted as
// recommended), on the LOCAL STAND-IN only, at 1280 and 390. A person with a regatta final 10 days away, a board
// meeting today and a trip (out today at 18:05 to New York, home in five days): Upcoming lists "Today: Board meeting",
// "Today: Flight to New York", the regatta with its day and the flight home, soonest first; never "Nothing in the next
// few weeks." With the regatta moved to today it reads "Today: World Rowing Cup regatta final".
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only c24-upcoming --api-port 54510 --app-port 4411
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54510 APP_URL=http://127.0.0.1:4411 [SIZES=1280,390] \
//     node --import ./tests/scores/register.mjs tests/home/c24-upcoming.mjs
// Invented people from tests/personas/people (p10 at 1280, p03 at 390 by default; PEOPLE=… for others). Browsers muted.
import { getAppDay } from '../../src/lib/time/appDay.js';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54510').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4411').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle24-shots/tools');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PEOPLE = (process.env.PEOPLE || '').split(',').filter(Boolean);
const RUN = process.env.RUN || '1';
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dayWords = (key) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`), fullPage: true }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

async function walk(p, width) {
  const t = `upcoming ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const zone = p.timeZone || 'Europe/London';
  const email = await db.makeAccount({ ...p, plan: 'executive' }, `${RUN}up`);
  const uid = await until(async () => (await db.sql(`select id from public.profiles where email = ${q(email)}`))[0]?.id);
  // The app's day, on the person's own clock (Home's today).
  // 04:00 to 03:59 on their own clock (time-zones.md rule 13, 163; cycle 32: a run after midnight read tomorrow's date).
  const today = getAppDay(new Date(), zone);
  const regatta = randomUUID();
  const plan = randomUUID();
  await db.exec(`
    insert into public.peak_moments (id, user_id, name, area, kind, starts_on, ends_on, place_city, place_zone)
      values (${q(regatta)}, ${q(uid)}, 'World Rowing Cup regatta final', 'work', 'perform', '${addDay(today, 10)}', '${addDay(today, 10)}', 'Luzern', 'Europe/Zurich'),
             (gen_random_uuid(), ${q(uid)}, 'Board meeting', 'work', 'present', '${today}', '${today}', null, null);
    insert into public.travel_plans (id, user_id, title) values (${q(plan)}, ${q(uid)}, 'New York trip');
    insert into public.travel_flights (user_id, plan_id, leg, departs_on, departs_at, from_city, from_zone, arrives_on, arrives_at, to_city, to_zone)
      values (${q(uid)}, ${q(plan)}, 'out', '${today}', '18:05', 'London', 'Europe/London', '${today}', '21:10', 'New York', 'America/New_York'),
             (${q(uid)}, ${q(plan)}, 'home', '${addDay(today, 5)}', '19:30', 'New York', 'America/New_York', '${addDay(today, 6)}', '07:35', 'London', 'Europe/London');
  `);
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  try {
    await page.goto(`${APP}/welcome`);
    const card = page.locator('.home-upcoming');
    await card.waitFor({ timeout: 25000 });
    const text = await until(async () => { const w = await words(card); return /regatta/.test(w) && /Flight to London/.test(w) ? w : null; }, 15000) || await words(card);
    await card.scrollIntoViewIfNeeded();
    await shot(page, `${t}-1-home`);
    check(`${t}: Upcoming shows today's peak moment as "Today: …"`, text.includes('Today: Board meeting'), text);
    // In the person's own clock, as the flight home is read: p03 lives in Dubuque, so a US zone's 12 hours (time-zones.md;
    // cycle 32, C31-SUITES: the check read 24 hours only, a driver fix).
    check(`${t}: ... today's flight as "Today: Flight to New York" with its time`, /Today: Flight to New York (18:05|6:05 pm)/.test(text), text);
    check(`${t}: ... the regatta 10 days away with its day`, text.includes(`World Rowing Cup regatta final ${dayWords(addDay(today, 10))}`), text);
    check(`${t}: ... and the flight home with its day and time`, /Flight to London \w{3} \d{1,2} \w{3}, (7:30 pm|19:30)/.test(text), text);
    check(`${t}: never "Nothing in the next few weeks."`, !text.includes('Nothing in the next few weeks.'), text);
    const order = ['Today: Board meeting', 'Flight to London', 'World Rowing Cup'].map((w) => text.indexOf(w));
    check(`${t}: soonest first`, order.every((n, i) => n >= 0 && (i === 0 || n > order[i - 1])), JSON.stringify(order));
    // On the regatta's own day.
    await db.exec(`update public.peak_moments set starts_on = '${today}', ends_on = '${today}' where id = ${q(regatta)}`);
    await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/peak/i.test(k)) localStorage.removeItem(k); });
    await page.reload();
    await card.waitFor({ timeout: 25000 });
    const onDay = await until(async () => { const w = await words(card); return w.includes('Today: World Rowing Cup regatta final') ? w : null; }, 15000) || await words(card);
    check(`${t}: on the day it reads "Today: World Rowing Cup regatta final"`, onDay.includes('Today: World Rowing Cup regatta final'), onDay);
    await card.scrollIntoViewIfNeeded();
    await shot(page, `${t}-2-on-the-day`);
  } finally { await ctx.close(); }
}

const people = loadPeople();
for (const width of SIZES) {
  const p = people.find((x) => x.id.startsWith(PEOPLE[SIZES.indexOf(width)] || (width < 600 ? 'p03' : 'p10')));
  try { await walk(p, width); } catch (e) { check(`upcoming ${width}: ran to the end`, false, e.message); }
}
await browser.close();
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc24-upcoming: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
