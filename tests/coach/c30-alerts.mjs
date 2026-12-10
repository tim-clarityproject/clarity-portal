// Cycle 30, alerts (sweep slice 0, BUILD-LIST B340 to B347 but B344), in the browser, on the LOCAL STAND-IN only, at
// 1280 and 390 (SIZES; PARTS picks parts), as one of two test coaches from tests/personas/coaches (PERSONA=c01: Dr Rowan
// Ashby-Kerr, the device in London; PERSONA=c04: Joaquín Hallorann, the device in Chicago), signed in as Alex Morgan,
// the owner of seed part 6's practice, whose zone in Settings is London. Invented people only.
//   link      B340: two leads share one name; a single-use link made from the second lead's page (More › Booking link)
//             is booked by the visitor (typing the first lead's email): the booking is the second lead's, no third lead
//             is made, Leads never says "may be in here twice"; B341: the coach's "booked" toast, with the coach's page
//             open on a device in another zone, reads the coach's own clock (as the lead's line does)
//   bookcall  B343: a lead named like a client ("Priya Shah"): Book a call opens on "Someone else" with the lead's
//             name, a Discovery call, never the client
//   remind    B342: a test call 8 minutes ahead: "Your call with … starts at HH:MM." on the coach's own clock (on a
//             laptop with the bar scrolled away: B497, cycle 37, never a toast over the bar); on a phone the next-call
//             bar stays in view under the header, no toast repeating it, and after scrolling
//   invite    B345: Ellis Varley (invited, a password set, no authenticator) reads "password set …, authenticator not on
//             yet" on Settings › Coaches, with no Send the invite again (184's agreed_at)
//   home      B347: a client's Home, Upcoming with a flight from New York among sessions: one clock setting for every
//             row (all 24-hour for a UK reader, all 12-hour for a Chicago one)
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54700 APP_URL=http://127.0.0.1:4371 [SIZES=1280,390] [PARTS=…] [PERSONA=c04]
//     node --import ./tests/scores/register.mjs tests/coach/c30-alerts.mjs   (or run-suites --only c30-alerts)
//   It writes to the stand-in (its rows are tagged and removed). Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';
import { wallClock } from '../../src/lib/time/index.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54700').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4371').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const PERSONA = process.env.PERSONA || 'c01';
const coachP = JSON.parse(readFileSync(new URL(`../personas/coaches/${PERSONA === 'c04' ? 'c04-coach-abroad' : 'c01-owner-practice'}.json`, import.meta.url), 'utf8'));
const DEVICE = coachP.timeZone || 'Europe/London';
const SHOTS = join(process.env.C30_SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle30-shots/alerts'), PERSONA);
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'link,bookcall,remind,invite,home').split(','));
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const CLIENT = 'local-client@example.com';
const db = standIn(API);
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);

let pass = 0; let fail = 0;
const walks = [];
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sql = (s) => db.sql(s);
const exec = (s) => db.exec(s);

const [owner] = await sql(`select c.id, c.user_id from public.coaches c join auth.users u on u.id = c.user_id where u.email = ${q(OWNER)}`);
const [set] = await sql(`select time_zone from public.coach_settings where coach_id = ${q(owner.id)}`);
const COACH_TZ = set?.time_zone || DEVICE;

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width, zone = DEVICE) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  if (email) {
    const s = await db.session(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}-r${RUN}.png`) }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const toastWords = async (page) => words(page.locator('.ds-toast-region').first());

// ---------------------------------------------------------------- B340, B341
async function link(width) {
  const t = `link ${width} ${PERSONA}`;
  const seen = [];
  const name = `Wilhelmina Quarrie ${tag}${width}`;
  const firstEmail = `w.quarrie.${tag}${width}@example.invalid`;
  const [a] = await sql(`insert into public.coach_leads (coach_id, name, email, source, created_at) values (${q(owner.id)}, ${q(name)}, ${q(firstEmail)}, 'other', now() - interval '3 days') returning id`);
  const [b] = await sql(`insert into public.coach_leads (coach_id, name, source, created_at) values (${q(owner.id)}, ${q(name)}, 'other', now() - interval '1 day') returning id`);
  // Open for calls on the next weekdays, 09:00 to 17:00 on the coach's clock (seed part 6 has no open times).
  await exec(`insert into public.coach_open_blocks (coach_id, starts_at, ends_at, time_zone)
    select ${q(owner.id)}, (d::date + time '09:00') at time zone ${q(COACH_TZ)}, (d::date + time '17:00') at time zone ${q(COACH_TZ)}, ${q(COACH_TZ)}
      from generate_series((now() at time zone ${q(COACH_TZ)})::date + 2, (now() at time zone ${q(COACH_TZ)})::date + 9, interval '1 day') g(d)
     where extract(isodow from d) < 6
       and not exists (select 1 from public.coach_open_blocks o where o.coach_id = ${q(owner.id)} and o.starts_at = (d::date + time '09:00') at time zone ${q(COACH_TZ)})`);
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/leads/${b.id}`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1000);
    seen.push('The second lead');
    await page.getByRole('button', { name: `More for ${name}` }).click();
    await page.getByRole('menuitem', { name: 'Booking link' }).click();
    seen.push('More › Booking link');
    const panel = page.getByRole('dialog', { name: 'Single-use link' });
    await panel.getByRole('button', { name: 'Create the link' }).waitFor();
    await panel.getByRole('button', { name: 'Create the link' }).click();
    const address = panel.getByRole('textbox', { name: 'The link' });
    await address.waitFor({ timeout: 15000 });
    const url = (await address.inputValue()).trim();
    seen.push('Create the link');
    const [row] = await sql(`select lead_id from public.coach_booking_links where for_name = ${q(name)} order by created_at desc limit 1`);
    check(`${t}: the link carries the second lead's id (B340, 184)`, row?.lead_id === b.id, JSON.stringify(row));
    await shot(page, `${t}-1-link`);
    // The coach goes to Today and keeps it open; the visitor books in another browser, in Dublin.
    await page.keyboard.press('Escape').catch(() => {});
    await page.goto(`${APP}/coach`);
    await settle(page, 2500);
    const v = await pageAs(null, width, 'Europe/Dublin');
    await v.page.goto(url.startsWith('http') ? url.replace(/^https?:\/\/[^/]+/, APP) : `${APP}${url}`);
    const times = v.page.locator('.cc-book-time');
    const offered = await times.first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
    check(`${t}: the visitor is offered times`, offered);
    if (offered) {
      await times.first().click();
      await v.page.getByRole('button', { name: 'Continue' }).click();
      const nameBox = v.page.getByRole('textbox', { name: /name/i }).first();
      if (!(await nameBox.inputValue())) await nameBox.fill(name);
      await v.page.getByRole('textbox', { name: /email/i }).first().fill(firstEmail);
      await v.page.getByRole('button', { name: 'Book my call' }).click();
      const booked = await v.page.getByText('You’re booked').first().waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
      check(`${t}: the visitor is booked`, booked);
      await shot(v.page, `${t}-2-booked`);
      const [bk] = await sql(`select b.lead_id, b.starts_at from public.coach_bookings b join public.coach_booking_links l on l.booking_id = b.id where l.for_name = ${q(name)} order by b.created_at desc limit 1`);
      check(`${t}: the booking is the second lead's, by its id, though the first lead's email was typed (B340)`, bk?.lead_id === b.id, JSON.stringify(bk));
      const [n] = await sql(`select count(*)::int n from public.coach_leads where coach_id = ${q(owner.id)} and name = ${q(name)}`);
      check(`${t}: no third lead is made`, n?.n === 2, JSON.stringify(n));
      const [first] = await sql(`select booking_id from public.coach_leads where id = ${q(a.id)}`);
      check(`${t}: the first lead is untouched`, first && first.booking_id == null, JSON.stringify(first));
      // B341: the coach's open page hears of it (the portal reads again when the connection is back, as when the tab is
      // shown) and says the time on the coach's own clock.
      if (bk?.starts_at) {
        const at = new Date(bk.starts_at);
        const coachClock = wallClock(at, COACH_TZ).time;
        const deviceClock = wallClock(at, DEVICE).time;
        let said = '';
        await until(async () => {
          await page.evaluate(() => window.dispatchEvent(new Event('online')));
          await page.waitForTimeout(1200);
          said = await toastWords(page);
          return said.includes(name) ? said : null;
        }, 20000);
        check(`${t}: the booked toast reads ${coachClock}, the coach's own clock (B341; the device's is ${deviceClock})`, said.includes(name) && said.includes(coachClock) && (coachClock === deviceClock || !said.includes(deviceClock)), said);
        await shot(page, `${t}-3-toast`);
        seen.push('Today: the booked toast');
      }
      await page.goto(`${APP}/coach/leads`);
      await settle(page, 1500);
      await shot(page, `${t}-4-leads`);
      seen.push('Leads');
    }
    await v.ctx.close();
  } finally {
    await ctx.close();
    await exec(`delete from public.coach_bookings where lead_id in (${q(a.id)}, ${q(b.id)}) or link_id in (select id from public.coach_booking_links where for_name = ${q(name)});
      delete from public.coach_booking_links where for_name = ${q(name)};
      delete from public.coach_leads where id in (${q(a.id)}, ${q(b.id)});`).catch(() => {});
  }
  walks.push({ part: t, seen });
}

// ---------------------------------------------------------------- B343
async function bookcall(width) {
  const t = `bookcall ${width} ${PERSONA}`;
  const [c] = await sql(`select p.name from public.client_profiles p where p.coach_id = ${q(owner.id)} and p.name = 'Priya Shah' limit 1`);
  const name = c?.name || 'Priya Shah';
  const [lead] = await sql(`insert into public.coach_leads (coach_id, name, email, source) values (${q(owner.id)}, ${q(name)}, ${q(`priya.lead.${tag}${width}@example.invalid`)}, 'other') returning id`);
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/leads/${lead.id}`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1000);
    await page.locator('[data-part="lead-actions"]').getByRole('button', { name: 'Book a call' }).click();
    const panel = page.getByRole('dialog').last();
    await panel.getByText('Who is it with?').first().waitFor();
    await settle(page, 600);
    const who = await words(panel.locator('.cc-field').filter({ hasText: 'Who is it with?' }).first());
    check(`${t}: Book a call from a lead named like a client opens on "Someone else", never the client (B343)`, /Someone else/.test(who), who);
    const typed = await panel.getByLabel('Their name').inputValue().catch(() => '');
    check(`${t}: with the lead's own name, ready to invite`, typed === name, typed);
    await shot(page, `${t}-1-panel`);
  } finally {
    await ctx.close();
    await exec(`delete from public.coach_leads where id = ${q(lead.id)}`).catch(() => {});
  }
  walks.push({ part: t, seen: ['Lead "Priya Shah"', 'Book a call'] });
}

// ---------------------------------------------------------------- B342
async function remind(width) {
  const t = `remind ${width} ${PERSONA}`;
  const phone = width < 600;
  const startsAt = new Date(Date.now() + 8 * 60 * 1000);
  startsAt.setSeconds(0, 0);
  const who = `Marisol Ebbern ${tag}`;
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    const calls = JSON.stringify([{ name: who, startsAt: startsAt.toISOString(), zoom: 'https://zoom.example.invalid/j/1' }]);
    const coachClock = wallClock(startsAt, COACH_TZ).time;
    const deviceClock = wallClock(startsAt, DEVICE).time;
    // B497 (cycle 37): the reminder toast comes only when the next-call bar isn't on screen. On a laptop the bar scrolls
    // with the page, so the Schedule is scrolled down first and the call is given to the page then; on a phone the bar
    // stays under the header, so no toast repeats it.
    if (!phone) {
      await page.goto(`${APP}/coach/calendar?view=schedule`);
      await page.waitForSelector('.cc-app');
      await settle(page, 1200);
      await page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
      await page.waitForTimeout(400);
      await page.evaluate((v) => sessionStorage.setItem('clarity-coach-test-calls', v), calls);
      const said = await until(async () => { const w = await toastWords(page); return w.includes(who) ? w : null; }, 25000) || '';
      check(`${t}: the reminder says ${coachClock}, the coach's own clock (B342; the device's is ${deviceClock})`, said.includes(`starts at ${coachClock}.`), said);
      await page.evaluate(() => window.scrollTo(0, 0));
    } else {
      await ctx.addInitScript(({ c }) => { try { sessionStorage.setItem('clarity-coach-test-calls', c); } catch { /* none */ } }, { c: calls });
      await page.goto(`${APP}/coach`);
      await page.waitForSelector('.cc-app');
      await settle(page, 17000);
      const said = await toastWords(page);
      check(`${t}: the bar on screen is the reminder: no toast repeats it (B497)`, !said.includes(who), said);
    }
    await page.waitForTimeout(900);
    const inView = async () => page.evaluate(() => {
      const bar = document.querySelector('.cc-callbar');
      if (!bar) return 'no bar';
      const r = bar.getBoundingClientRect();
      const head = document.querySelector('.cc-header--frame');
      const h = head && getComputedStyle(head).display !== 'none' ? head.getBoundingClientRect() : null;
      return r.bottom > 0 && r.top < window.innerHeight && (!h || r.top >= h.bottom - 1) ? 'yes' : `top ${Math.round(r.top)}, head ${h ? Math.round(h.bottom) : '-'}`;
    });
    const first = await inView();
    check(`${t}: the next-call bar is in view${phone ? '' : ' at the top of the page'}`, first === 'yes', first);
    await shot(page, `${t}-1-toast`);
    if (phone) {
      await page.evaluate(() => window.scrollBy(0, 500));
      await page.waitForTimeout(400);
      const after = await inView();
      check(`${t}: scrolled down, the bar stays under the header (B342)`, after === 'yes', after);
      await shot(page, `${t}-2-scrolled`);
    }
  } finally { await ctx.close(); }
  walks.push({ part: t, seen: ['Today', 'the reminder toast', phone ? 'scrolled' : ''] });
}

// ---------------------------------------------------------------- B345
async function invite(width) {
  const t = `invite ${width} ${PERSONA}`;
  const [ellis] = await sql(`select c.id, c.user_id, u.raw_user_meta_data meta, u.invited_at from public.coaches c join auth.users u on u.id = c.user_id where u.email = 'local-coach-new@example.com'`);
  if (!ellis) { check(`${t}: Ellis Varley is seeded`, false); return; }
  await exec(`update auth.users set invited_at = now() - interval '2 days', raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('terms_accepted', true, 'terms_accepted_at', (now() - interval '1 day')::text) where id = ${q(ellis.user_id)}`);
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/settings/coaches`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    const row = page.locator('main').getByText(/Ellis/).first();
    await row.waitFor().catch(() => {});
    const body = await words(page.locator('main'));
    const line = (body.match(/Ellis[^.]{0,160}/) || [''])[0];
    check(`${t}: Ellis reads "Password set …. Authenticator not on yet." (B345; NEXT.md 10 Dec 00:22, answer 11)`, /[Pp]assword set [^.]+\. Authenticator not on yet\./.test(body) && !/Ellis[^]*?not set up yet/.test(line), line);
    check(`${t}: no Send the invite again for Ellis`, await page.getByRole('button', { name: /^Send the invite again to Ellis/ }).count() === 0);
    await shot(page, `${t}-1-coaches`);
  } finally {
    await ctx.close();
    await exec(`update auth.users set raw_user_meta_data = ${ellis.meta ? `${q(JSON.stringify(ellis.meta))}::jsonb` : 'null'}, invited_at = ${ellis.invited_at ? `${q(ellis.invited_at)}::timestamptz` : 'null'} where id = ${q(ellis.user_id)}`).catch(() => {});
  }
  walks.push({ part: t, seen: ['Settings › Coaches'] });
}

// ---------------------------------------------------------------- B347
async function home(width) {
  const t = `home ${width} ${PERSONA}`;
  const [me] = await sql(`select id from auth.users where email = ${q(CLIENT)}`);
  const plan = (await sql(`insert into public.travel_plans (user_id, title) values (${q(me.id)}, ${q(`Leeds trip ${tag}`)}) returning id`))[0];
  const day = wallClock(new Date(Date.now() + 5 * 864e5), 'America/New_York').date;
  const back = wallClock(new Date(Date.now() + 9 * 864e5), 'America/New_York').date;
  await exec(`insert into public.travel_flights (user_id, plan_id, leg, sort_order, departs_on, departs_at, from_city, from_zone, arrives_on, arrives_at, to_city, to_zone) values
    (${q(me.id)}, ${q(plan.id)}, 'out', 0, ${q(day)}, '17:30', 'New York', 'America/New_York', ${q(day)}, '23:55', 'Manchester', 'Europe/London'),
    (${q(me.id)}, ${q(plan.id)}, 'home', 1, ${q(back)}, '09:05', 'Manchester', 'Europe/London', ${q(back)}, '12:10', 'New York', 'America/New_York')`);
  const { ctx, page } = await pageAs(CLIENT, width);
  try {
    await page.goto(`${APP}/welcome`);
    const card = page.locator('.ds-card').filter({ hasText: /^Upcoming/i }).first();
    const got = await until(async () => { const w = await words(page.locator('body')); return /Flight to Manchester/.test(w) ? w : null; }, 20000) || '';
    check(`${t}: Upcoming lists the flight`, /Flight to Manchester/.test(got), got.slice(0, 300));
    const up = (await words(card)) || got;
    const clocks = up.match(/\b\d{1,2}:\d{2}(?: ?[ap]m)?/g) || [];
    const twelve = clocks.filter((c) => /[ap]m$/.test(c)).length;
    check(`${t}: every time in Upcoming has one clock setting (B347): ${clocks.join(', ')}`, clocks.length > 0 && (twelve === 0 || twelve === clocks.length), up.slice(0, 300));
    await card.scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, `${t}-1-upcoming`);
  } finally {
    await ctx.close();
    await exec(`delete from public.travel_plans where id = ${q(plan.id)}`).catch(() => {});
  }
  walks.push({ part: t, seen: ['Home', 'Upcoming'] });
}

for (const width of SIZES) {
  for (const [part, fn] of [['link', link], ['bookcall', bookcall], ['remind', remind], ['invite', invite], ['home', home]]) {
    if (!PARTS.has(part)) continue;
    try { await fn(width); } catch (e) { check(`${part} ${width} ${PERSONA}: ran to the end`, false, e.message); }
  }
}
await browser.close();
const real = errors.filter((e) => !/ResizeObserver|Failed to fetch|Load failed|NetworkError/.test(e));
check('no page errors', real.length === 0, real.slice(0, 3).join(' | '));
console.log(`walks: ${JSON.stringify(walks)}`);
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
