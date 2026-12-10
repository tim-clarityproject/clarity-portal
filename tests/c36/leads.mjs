// Cycle 36, helper "leads" (BUILD-LIST B485, B486, B498; NEXT.md 10 Dec 17:22 answers 1, 2 and 7, 18:22), in the browser
// on the LOCAL STAND-IN only, one coach persona a run (PERSONA=c01: Dr Rowan Ashby-Kerr, the device in London;
// PERSONA=c04: Joaquín Hallorann, the device in Chicago), signed in as Alex Morgan, the owner of seed part 6's practice.
// SIZES=390,1280 (390 is a touch phone). Invented people only.
//
//   lead   B485 (S35-1, B340 reopened): a lead with NO email › Book a call › Make a single-use link instead: the link
//          carries the lead (coach_booking_links.lead_id), the visitor books from another zone, the booking goes into
//          that lead, the lead's email is filled from the booking (198's part), no second lead is made, and Leads never
//          says "may be in here twice". Then a lead WITH an email: the same path, its own email kept.
//   away   B486 (S35-2): Settings › Away and cover › Add time away over a day with a booked Discovery call (a booking
//          from the public page) and a client session: "1 session and 1 call are booked inside." names both, each
//          with Move or cancel; the call's Move or cancel opens its own panel on the calendar.
//   today  B498 (S35-3): with the next-call bar showing, coach Today opens at the top (its date and title in view, and
//          the bell on a laptop), with the 10-minute reminder toast and without it (its switch off).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54820 APP_URL=http://127.0.0.1:4383 [SIZES=390,1280] [PERSONA=c04] [PARTS=…]
//     [RUN=2] node --import ./tests/scores/register.mjs tests/c36/leads.mjs   (run-suites: c36-leads)
// It writes to the stand-in (its rows are tagged and removed). Prints page words and counts only, never a token.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';
import { addDays, wallClock } from '../../src/lib/time/index.js';
import { designProblems } from '../design/design-rules.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54820').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4383').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const PERSONA = process.env.PERSONA || 'c01';
const coachP = JSON.parse(readFileSync(new URL(`../personas/coaches/${PERSONA === 'c04' ? 'c04-coach-abroad' : 'c01-owner-practice'}.json`, import.meta.url), 'utf8'));
const DEVICE = coachP.timeZone || 'Europe/London';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle36-shots/leads');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '390,1280').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'lead,away,today').split(','));
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const db = standIn(API);
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);

let pass = 0; let fail = 0;
const walks = [];
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<token>').slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sql = (s) => db.sql(s);
const exec = (s) => db.exec(s);

const [owner] = await sql(`select c.id, c.user_id from public.coaches c join auth.users u on u.id = c.user_id where u.email = ${q(OWNER)}`);
if (!owner?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
// The practice's zone in Settings: London for Rowan, Chicago for Joaquín (each walks on his own clock).
await exec(`insert into public.coach_settings (coach_id, time_zone) values (${q(owner.id)}, ${q(DEVICE)}) on conflict (coach_id) do update set time_zone = ${q(DEVICE)}`);
const COACH_TZ = DEVICE;

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width, zone = DEVICE) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB' });
  if (email) {
    const s = await db.session(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  await ctx.route('**/*', (route) => (['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname) ? route.fallback() : route.abort()));
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
let step = 0;
const shot = async (page, name) => { step += 1; await page.screenshot({ path: join(SHOTS, `${PERSONA}-r${RUN}-${String(step).padStart(2, '0')}-${name.replace(/[^\w-]+/g, '-')}.png`) }).catch(() => {}); };
const words = async (loc) => ((await loc.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
const tap = async (loc, width) => { if (width < 600) await loc.tap(); else await loc.click(); };

// Open for calls on the next weekdays, 09:00 to 17:00 on the coach's clock (seed part 6 has no open times).
async function openTimes() {
  await exec(`insert into public.coach_open_blocks (coach_id, starts_at, ends_at, time_zone)
    select ${q(owner.id)}, (d::date + time '09:00') at time zone ${q(COACH_TZ)}, (d::date + time '17:00') at time zone ${q(COACH_TZ)}, ${q(COACH_TZ)}
      from generate_series((now() at time zone ${q(COACH_TZ)})::date + 2, (now() at time zone ${q(COACH_TZ)})::date + 12, interval '1 day') g(d)
     where extract(isodow from d) < 6
       and not exists (select 1 from public.coach_open_blocks o where o.coach_id = ${q(owner.id)} and o.starts_at = (d::date + time '09:00') at time zone ${q(COACH_TZ)})`);
}

// ---------------------------------------------------------------- B485
const LEADS = [
  { name: 'Itzel Condori-Mamani', email: null, zone: 'America/Lima', typed: 'itzel.condori' },
  { name: 'Bartholomew Ngata', email: 'bart.ngata.typed', zone: 'Pacific/Auckland', typed: 'bart.ngata.booked' },
];
async function lead(width, who) {
  const t = `lead ${width} ${PERSONA} ${who.email ? 'with email' : 'no email'}`;
  const seen = [];
  const name = `${who.name} ${tag}${width}`;
  const ownEmail = who.email ? `${who.email}.${tag}${width}@example.invalid` : null;
  const bookedEmail = `${who.typed}.${tag}${width}@example.invalid`;
  const [l] = await sql(`insert into public.coach_leads (coach_id, name, email, source, created_at) values (${q(owner.id)}, ${q(name)}, ${ownEmail ? q(ownEmail) : 'null'}, 'other', now() - interval '2 days') returning id`);
  await openTimes();
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/leads/${l.id}`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1000);
    seen.push(`${who.name}'s lead`);
    await shot(page, `b485-${width}-${who.email ? 'email' : 'noemail'}-1-lead`);
    await tap(page.locator('[data-part="lead-actions"]').getByRole('button', { name: 'Book a call' }), width);
    const book = page.getByRole('dialog', { name: 'Book a call' });
    await book.waitFor();
    await settle(page, 500);
    seen.push('Book a call');
    const bookWords = await words(book);
    check(`${t}: Book a call opens on Someone else with the lead's name`, (await book.getByRole('textbox', { name: 'Their name' }).inputValue().catch(() => '')) === name, bookWords.slice(0, 200));
    await shot(page, `b485-${width}-${who.email ? 'email' : 'noemail'}-2-bookcall`);
    await tap(book.getByRole('button', { name: 'Make a single-use link instead' }), width);
    const panel = page.getByRole('dialog', { name: 'Single-use link' });
    await panel.getByRole('button', { name: 'Create the link' }).waitFor();
    seen.push('Make a single-use link instead');
    await shot(page, `b485-${width}-${who.email ? 'email' : 'noemail'}-3-linkpanel`);
    await tap(panel.getByRole('button', { name: 'Create the link' }), width);
    const address = panel.getByRole('textbox', { name: 'The link' });
    await address.waitFor({ timeout: 15000 });
    const url = (await address.inputValue()).trim();
    seen.push('Create the link');
    const [row] = await sql(`select lead_id from public.coach_booking_links where for_name = ${q(name)} order by created_at desc limit 1`);
    check(`${t}: the link made from Book a call carries the lead (B485)`, row?.lead_id === l.id, JSON.stringify(row));
    await shot(page, `b485-${width}-${who.email ? 'email' : 'noemail'}-4-made`);
    await page.keyboard.press('Escape').catch(() => {});
    // The visitor books in their own zone, on their own device.
    const v = await pageAs(null, width, who.zone);
    await v.page.goto(url.startsWith('http') ? url.replace(/^https?:\/\/[^/]+/, APP) : `${APP}${url}`);
    const times = v.page.locator('.cc-book-time');
    // Auckland: the coach's open hours are night there, so the page offers them behind "Show early and late times".
    const late = v.page.getByRole('button', { name: 'Show early and late times' });
    await Promise.race([times.first().waitFor({ timeout: 20000 }), late.waitFor({ timeout: 20000 })]).catch(() => {});
    if (await late.count()) { await shot(v.page, `b485-${width}-${who.email ? 'email' : 'noemail'}-5a-early-late`); await tap(late, width); }
    const offered = await times.first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
    check(`${t}: the visitor is offered times`, offered);
    if (offered) {
      await shot(v.page, `b485-${width}-${who.email ? 'email' : 'noemail'}-5-visitor`);
      await tap(times.nth(1), width);
      await tap(v.page.getByRole('button', { name: 'Continue' }), width);
      const nameBox = v.page.getByRole('textbox', { name: /name/i }).first();
      check(`${t}: the visitor's name is filled from the link`, (await nameBox.inputValue()).trim() === name, await nameBox.inputValue());
      const emailBox = v.page.getByRole('textbox', { name: /email/i }).first();
      await emailBox.fill(bookedEmail);
      await shot(v.page, `b485-${width}-${who.email ? 'email' : 'noemail'}-6-details`);
      await tap(v.page.getByRole('button', { name: 'Book my call' }), width);
      const booked = await v.page.getByText('You’re booked').first().waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
      check(`${t}: the visitor is booked`, booked);
      await shot(v.page, `b485-${width}-${who.email ? 'email' : 'noemail'}-7-booked`);
      const [bk] = await sql(`select b.lead_id from public.coach_bookings b join public.coach_booking_links k on k.booking_id = b.id where k.for_name = ${q(name)} order by b.created_at desc limit 1`);
      check(`${t}: the booking goes into the lead (B485)`, bk?.lead_id === l.id, JSON.stringify(bk));
      const [n] = await sql(`select count(*)::int n from public.coach_leads where coach_id = ${q(owner.id)} and name = ${q(name)}`);
      check(`${t}: no second lead is made`, n?.n === 1, JSON.stringify(n));
      const [after] = await sql(`select email, booking_id from public.coach_leads where id = ${q(l.id)}`);
      if (ownEmail) check(`${t}: the lead's own email is kept`, after?.email === ownEmail, JSON.stringify(after));
      else check(`${t}: the lead's empty email is filled from the booking (B485, 198)`, after?.email === bookedEmail, JSON.stringify(after));
      await page.goto(`${APP}/coach/leads`);
      await page.waitForSelector('.cc-app');
      await settle(page, 1500);
      const leadsWords = await words(page.locator('main'));
      check(`${t}: Leads never says "${who.name} … may be in here twice"`, !/may be in here twice/.test(leadsWords) || !leadsWords.includes(`${name} may be`), leadsWords.match(/[^.]*may be in here twice[^.]*/)?.[0] || '');
      const toast = await words(page.locator('.ds-toast-region').first());
      check(`${t}: no "may be in here twice" toast`, !/may be in here twice/.test(toast), toast);
      await shot(page, `b485-${width}-${who.email ? 'email' : 'noemail'}-8-leads`);
      seen.push('Leads');
      await page.goto(`${APP}/coach/leads/${l.id}`);
      await page.waitForSelector('.cc-app');
      await settle(page, 1200);
      const leadWords = await words(page.locator('main'));
      check(`${t}: the lead's page shows the email it has now`, leadWords.includes(ownEmail || bookedEmail), leadWords.slice(0, 300));
      await shot(page, `b485-${width}-${who.email ? 'email' : 'noemail'}-9-lead-after`);
      seen.push('the lead again');
    }
    await v.ctx.close();
  } finally {
    await ctx.close();
    if (!process.env.KEEP) await exec(`delete from public.coach_cal_items where id in (select b.item_id from public.coach_bookings b where b.lead_id = ${q(l.id)} or b.link_id in (select id from public.coach_booking_links where for_name = ${q(name)}));
      delete from public.coach_bookings where lead_id = ${q(l.id)} or link_id in (select id from public.coach_booking_links where for_name = ${q(name)});
      delete from public.coach_booking_links where for_name = ${q(name)};
      delete from public.coach_leads where coach_id = ${q(owner.id)} and name = ${q(name)};`).catch(() => {});
  }
  walks.push({ part: t, seen });
}

// ---------------------------------------------------------------- B486
async function pickDay(page, scope, label, key) {
  await scope.getByLabel(label).click();
  await page.waitForTimeout(250);
  const on = new Date(`${key}T12:00:00`);
  const name = new RegExp(`\\b${on.getDate()}\\b.*${on.toLocaleString('en-GB', { month: 'long' })}`);
  for (let i = 0; i < 4; i += 1) {
    const day = page.getByRole('button', { name }).first();
    if (await day.count()) { await day.click(); break; }
    await page.getByRole('button', { name: /Next month/ }).first().click();
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(200);
}
async function away(width) {
  const t = `away ${width} ${PERSONA}`;
  const seen = [];
  const today = wallClock(new Date(), COACH_TZ).date;
  // A weekday 8 to 14 days on, on the coach's clock.
  let day = addDays(today, 8);
  while ([0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay())) day = addDays(day, 1);
  const caller = `Saoirse Ní Bhriain ${tag}${width}`;
  const [client] = await sql(`select id, name from public.client_profiles where coach_id = ${q(owner.id)} and email = 'local-client@example.com' limit 1`);
  // A Discovery call booked from the public page (as booking_make writes it: a chemistry item and a booking), and a session.
  const [item] = await sql(`insert into public.coach_cal_items (coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind)
    values (${q(owner.id)}, 'chemistry', 'work', ${q(caller)}, (${q(day)}::date + time '14:15') at time zone ${q(COACH_TZ)}, (${q(day)}::date + time '14:45') at time zone ${q(COACH_TZ)}, 'Europe/Dublin', 'zoom') returning id`);
  await exec(`insert into public.coach_bookings (coach_id, item_id, name, email, time_zone, starts_at, ends_at, source)
    select coach_id, id, title, ${q(`saoirse.${tag}${width}@example.invalid`)}, 'Europe/Dublin', starts_at, ends_at, 'page' from public.coach_cal_items where id = ${q(item.id)}`);
  const [sess] = await sql(`insert into public.coach_sessions (coach_id, profile_id, kind, starts_at, minutes) values (${q(owner.id)}, ${q(client.id)}, 'coaching', (${q(day)}::date + time '10:00') at time zone ${q(COACH_TZ)}, 60) returning id`);
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/settings/away`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1200);
    seen.push('Settings › Away and cover');
    await tap(page.getByRole('button', { name: 'Add time away' }), width);
    await settle(page, 300);
    await pickDay(page, page, 'First day', day);
    await pickDay(page, page, 'Last day', day);
    await shot(page, `b486-${width}-1-picked`);
    await tap(page.getByRole('button', { name: 'Save', exact: true }), width);
    seen.push('Add time away › one day › Save');
    const box = page.locator('[data-away-inside]').first();
    const said = await until(async () => { const w = await words(box); return /call/.test(w) && w.includes(caller) ? w : null; }, 15000) || await words(box);
    // The practice's seed has its own sessions and calls that week too: the line counts them all, with at least ours.
    const m = said.match(/^(?:(\d+) sessions? )?(?:and )?(?:(\d+) calls? )?(?:is|are) booked inside\./);
    const nS = Number(m?.[1] || 0); const nC = Number(m?.[2] || 0);
    check(`${t}: one line, "N sessions and N calls are booked inside." (B486)`, Boolean(m) && nS >= 1 && nC >= 1, said.slice(0, 120));
    check(`${t}: the Discovery call is named, with its kind`, said.includes(caller) && said.includes('Discovery call'), said);
    check(`${t}: the client session is named`, said.includes(client.name), said);
    const links = box.getByRole('button', { name: /^Move or cancel/ });
    check(`${t}: each has Move or cancel, one row each (${nS} + ${nC})`, (await links.count()) === nS + nC, String(await links.count()));
    await box.scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(500); // the Saved toast places itself again once the page has stopped
    await shot(page, `b486-${width}-2-inside`);
    // The call's own panel, to move or cancel it.
    await tap(box.getByRole('button', { name: new RegExp(`^Move or cancel ${caller.split(' ')[0]}`) }), width);
    seen.push(`Move or cancel ${caller.split(' ')[0]}'s call`);
    const opened = await until(async () => {
      const d = page.getByRole('dialog').filter({ hasText: caller.split(' ')[0] }).first();
      return (await d.isVisible()) ? d : null;
    }, 15000);
    check(`${t}: the call's Move or cancel opens its own panel on the calendar`, Boolean(opened) && page.url().includes('/coach/calendar'), page.url());
    if (opened) {
      const pw = await words(opened);
      check(`${t}: the panel is the call's, with its time to move it and Delete to cancel it`, pw.includes(caller) && /Starts/.test(pw) && /\bDelete\b|Cancel/.test(pw), pw.slice(0, 300));
    }
    await shot(page, `b486-${width}-3-callpanel`);
  } finally {
    await ctx.close();
    await exec(`delete from public.coach_away where coach_id = ${q(owner.id)} and starts_on = ${q(day)};
      delete from public.coach_bookings where item_id = ${q(item.id)};
      delete from public.coach_cal_items where id = ${q(item.id)};
      delete from public.coach_sessions where id = ${q(sess.id)};`).catch(() => {});
  }
  walks.push({ part: t, seen });
}

// ---------------------------------------------------------------- B498
async function today(width, withToast) {
  const t = `today ${width} ${PERSONA} ${withToast ? 'with the toast' : 'no toast'}`;
  const phone = width < 600;
  const startsAt = new Date(Date.now() + 8 * 60 * 1000);
  startsAt.setSeconds(0, 0);
  const who = `Grace Okonkwo-Hale ${tag}`;
  await exec(`update public.coach_settings set notifications = coalesce(notifications, '{}'::jsonb) || jsonb_build_object('before_call', ${withToast ? 'true' : 'false'}) where coach_id = ${q(owner.id)}`);
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await ctx.addInitScript(({ calls }) => { try { sessionStorage.setItem('clarity-coach-test-calls', calls); } catch { /* none */ } }, { calls: JSON.stringify([{ name: who, startsAt: startsAt.toISOString(), zoom: 'https://zoom.example.invalid/j/1' }]) });
    await page.goto(`${APP}/coach`);
    await page.waitForSelector('.cc-app');
    await page.locator('.cc-callbar').waitFor({ timeout: 20000 }).catch(() => {});
    const measure = () => page.evaluate(() => {
      const r = (el) => (el ? el.getBoundingClientRect() : null);
      const title = r(document.querySelector('main h1'));
      const bellEl = document.querySelector('.cc-bell');
      const bell = bellEl && getComputedStyle(bellEl).display !== 'none' ? r(bellEl) : null;
      const bar = r(document.querySelector('.cc-callbar'));
      const toast = document.querySelector('.ds-toast-region')?.innerText || '';
      return { y: Math.round(window.scrollY), title: title && { top: Math.round(title.top), bottom: Math.round(title.bottom) }, bell: bell && bell.width > 0 ? Math.round(bell.top) : null, bar: bar && Math.round(bar.top), toast: toast.replace(/\s+/g, ' ').slice(0, 120), h: window.innerHeight };
    });
    const atTop = (look, when) => {
      check(`${t}: Today is at the top ${when} (scrollY 0) (B498)`, look.y === 0, JSON.stringify(look));
      check(`${t}: the title is in view ${when}, under the bar`, Boolean(look.title) && look.title.top >= 0 && look.title.bottom <= look.h && (look.bar == null || look.title.top > look.bar), JSON.stringify(look));
      if (!phone) check(`${t}: the bell is in view ${when}`, look.bell != null && look.bell >= 0, JSON.stringify(look));
    };
    if (withToast) {
      const seen = await until(async () => ((await words(page.locator('.ds-toast-region').first())).includes(who) ? true : null), 20000);
      check(`${t}: the reminder toast shows`, Boolean(seen));
      await page.waitForTimeout(700);
      const during = await measure();
      check(`${t}: the next-call bar shows with the toast`, during.bar != null, JSON.stringify(during));
      atTop(during, 'with the toast showing');
      // The toast still covers nothing a person can see (the page's room at the foot hides what is under it).
      const covers = (await page.evaluate(designProblems, { phone })).problems.filter((x) => x.startsWith('toast-clear'));
      check(`${t}: the toast covers nothing (toast-clear)`, covers.length === 0, covers.slice(0, 2).join(' | '));
      await shot(page, `b498-${width}-toast`);
      await until(async () => (!(await words(page.locator('.ds-toast-region').first())).includes(who) ? true : null), 15000);
      await page.waitForTimeout(600);
      atTop(await measure(), 'once the toast has gone');
      await shot(page, `b498-${width}-toast-gone`);
    } else {
      await settle(page, 4000);
      const look = await measure();
      check(`${t}: the next-call bar shows`, look.bar != null, JSON.stringify(look));
      check(`${t}: no reminder toast`, !look.toast.includes(who), look.toast);
      atTop(look, 'with no toast');
      await shot(page, `b498-${width}-notoast`);
    }
  } finally {
    await ctx.close();
    await exec(`update public.coach_settings set notifications = coalesce(notifications, '{}'::jsonb) - 'before_call' where coach_id = ${q(owner.id)}`).catch(() => {});
  }
  walks.push({ part: t, seen: ['Today', withToast ? 'the reminder toast' : 'no toast'] });
}

try {
  for (const width of SIZES) {
    if (PARTS.has('lead')) for (const who of LEADS) await lead(width, who);
    if (PARTS.has('away')) await away(width);
    if (PARTS.has('today')) { await today(width, false); await today(width, true); }
  }
} catch (e) {
  check('the suite ran to its end', false, e.message);
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
for (const w of walks) console.log(`walk: ${w.part}: ${w.seen.filter(Boolean).join(' › ')}`);
console.log(`C36 LEADS (${PERSONA}, ${SIZES.join(',')}, run ${RUN}): ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
