// Cycle 25, agree: the smaller items of NEXT.md 9 Dec 09:22, in the browser, on the LOCAL STAND-IN only, as Alex Morgan
// (seed part 6). Invented names. Run once a size (SIZES=1280 or 390).
//
//   A1  B243: Away and cover's page line says what it's for; the foot reads "Ask each client before cover starts."
//   A2  B232: a time away over a booked session says "1 session is booked inside." with Move or cancel, which opens
//       that session's own panel on the calendar (its time to move it, and Cancel the session)
//   L1  B228: with no Open for calls times, a lead's Booking link says "You’ve no Open for calls times in the next 4
//       weeks." with "Set Open for calls", which opens Settings › Booking
//   L2  B227: a lead's Book a call starts with the lead invited (their email in Who's invited) and Discovery call chosen
//   W1  B230: Mark as won says "<first> is a client now." with "Make their agreement", which opens New agreement for them
//   C1  B245: a visitor's Discovery call (stored by name alone) reads "Discovery call: Søren" on the calendar
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/agree/c25-agree-small.mjs   (or run-suites --only c25-agree-small)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54640').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4364').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle25-shots/agree');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const OWNER = 'local-coach-owner@example.com';
const db = standIn(API);
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const words = async (page) => (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `small-${name}-${SIZE}.png`), fullPage: false }).catch(() => {});
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const coach = (await db.sql(`select id from public.coaches where role = 'owner' order by created_at limit 1`))[0];

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const session = await db.session(OWNER);
const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));

// A1, A2: a time away over the next coaching session booked for one of Alex's clients.
const next = (await db.sql(`select s.id, s.starts_at, (s.starts_at at time zone 'Europe/London')::date::text as day, p.name from public.coach_sessions s join public.client_profiles p on p.id = s.profile_id
  where s.coach_id = ${q(coach.id)} and s.starts_at > now() + interval '1 day' and s.outcome is null and coalesce(s.kind, 'coaching') = 'coaching' order by s.starts_at limit 1`))[0];
check('a coaching session ahead to sit inside the time away', Boolean(next), JSON.stringify(next));
await db.sql(`delete from public.coach_away where coach_id = ${q(coach.id)} returning id`);
await db.sql(`insert into public.coach_away (id, coach_id, starts_on, ends_on) values (gen_random_uuid(), ${q(coach.id)}, ${q(next.day)}, ${q(next.day)}) returning id`);
await page.goto(`${APP}/coach/settings/away`);
await until(async () => /booked inside/.test(await words(page)));
await settle(page);
await shot(page, 'away');
const away = await words(page);
// On a phone the section is its own page with its own line; on a laptop it sits beside the Settings list.
if (PHONE) check('A1 B243 the page line says what Away and cover is for', away.includes('Plan time away, and who covers your clients while you’re gone.'), away.slice(0, 300));
check('A1 B243 the foot reads "Ask each client before cover starts."', away.includes('Ask each client before cover starts.') && !away.includes('Each client agrees first'));
// The seed may book more than one session that day (it's dated to the day it's made): expect the day's own count.
const dayCount = Number((await db.sql(`select count(*)::int as n from public.coach_sessions where coach_id = ${q(coach.id)} and outcome is null and (starts_at at time zone 'Europe/London')::date = ${q(next.day)}::date`))[0]?.n ?? 0);
const insideWords = dayCount === 1 ? '1 session is booked inside.' : `${dayCount} sessions are booked inside.`;
check(`A2 B232 "${insideWords}" under the time away`, dayCount >= 1 && away.includes(insideWords), away.slice(0, 500));
const first = next.name.split(' ')[0];
const move = page.getByRole('button', { name: new RegExp(`^Move or cancel ${first}`) }).or(page.getByRole('link', { name: new RegExp(`^Move or cancel ${first}`) })).first();
check('A2 B232 the session has Move or cancel', await move.isVisible().catch(() => false));
await move.click();
const popped = await until(async () => /\/coach\/calendar/.test(page.url()) && (await page.locator('.ds-modal--shown, [role="dialog"]').count()) > 0);
await settle(page);
await shot(page, 'away-move');
check('A2 B232 it opens that session on the calendar, with its time to move and Cancel the session', Boolean(popped) && /Cancel the session/.test(await words(page)), page.url());

// L1, L2, W1 on an open lead with an email.
const lead = (await db.sql(`select l.id, l.name, l.email from public.coach_leads l left join public.coach_lead_stages s on s.id = l.stage_id
  where l.coach_id = ${q(coach.id)} and l.cold_at is null and l.merged_into is null and l.email is not null and coalesce(s.is_won, false) = false and l.quote_profile_id is null order by l.name limit 1`))[0];
check('an open lead with an email', Boolean(lead), JSON.stringify(lead));
await db.sql(`delete from public.coach_open_blocks where coach_id = ${q(coach.id)} returning id`);
await db.sql(`update public.coach_settings set booking = coalesce(booking, '{}'::jsonb) - 'open_hours' where coach_id = ${q(coach.id)} returning coach_id`).catch(() => null);
const openMore = async () => {
  await page.goto(`${APP}/coach/leads/${lead.id}`);
  const more = page.getByRole('button', { name: `More for ${lead.name}` });
  await more.waitFor();
  await settle(page);
  await more.click();
};
await openMore();
await shot(page, 'more');
await page.getByText('Booking link', { exact: true }).last().click();
const warned = await until(async () => /You’ve no Open for calls times in the next 4 weeks\./.test(await words(page)));
await settle(page, 400);
await shot(page, 'link-no-times');
check('L1 B228 the single-use link says it would offer no times', Boolean(warned), (await words(page)).slice(-400));
await page.getByRole('button', { name: 'Set Open for calls' }).or(page.getByText('Set Open for calls')).first().click();
check('L1 B228 "Set Open for calls" opens Settings › Booking', Boolean(await until(async () => /\/coach\/settings\/booking/.test(page.url()))), page.url());

await page.goto(`${APP}/coach/leads/${lead.id}`);
await page.getByText('Book a call', { exact: true }).first().click();
const invitedBox = await until(async () => { const t = await page.locator('textarea, input').evaluateAll((els) => els.map((e) => e.value).join(' ')); return t.includes(lead.email) && t; });
await settle(page, 400);
await shot(page, 'book-a-call');
check('L2 B227 Book a call starts with the lead invited', Boolean(invitedBox), lead.email);
check('L2 B227 and Discovery call chosen: its own 30 minutes to start', (await page.getByRole('radio', { name: '30 minutes' }).getAttribute('aria-checked').catch(() => null)) === 'true'
  || (await page.getByRole('button', { name: '30 minutes' }).getAttribute('aria-pressed').catch(() => null)) === 'true');
await page.keyboard.press('Escape').catch(() => {});

await openMore();
await page.getByText('Mark as won', { exact: true }).last().click();
const leadFirst = lead.name.split(' ')[0];
const toast = await until(async () => { const t = (await page.locator('.ds-toast-text').last().textContent().catch(() => '')) || ''; return t.includes(`${leadFirst} is a client now.`) && t; });
await shot(page, 'won');
check('W1 B230 "<first> is a client now." with no agreement claimed', Boolean(toast) && !/agreement ready/.test(await words(page)), String(toast));
const make = page.getByRole('button', { name: 'Make their agreement' });
check('W1 B230 the toast offers "Make their agreement"', await make.isVisible().catch(() => false));
await make.click().catch(() => {});
check('W1 B230 it opens New agreement for the new client', Boolean(await until(async () => /\/coach\/agreements\/new\?for=client:/.test(page.url()))), page.url());

// C1: a visitor's Discovery call, stored by their name alone, tomorrow at noon.
const tomorrow = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date(Date.now() + 86400000));
await db.sql(`insert into public.coach_cal_items (id, coach_id, kind, title, starts_at, ends_at, time_zone, busy) values (gen_random_uuid(), ${q(coach.id)}, 'chemistry', 'Søren', (${q(tomorrow)} || ' 12:00')::timestamp at time zone 'Europe/London', (${q(tomorrow)} || ' 12:30')::timestamp at time zone 'Europe/London', 'Europe/London', true) returning id`);
await page.goto(`${APP}/coach/calendar`);
await page.getByRole('radio', { name: 'Week' }).or(page.getByRole('button', { name: 'Week', exact: true })).first().click().catch(() => {});
const titled = await until(async () => (await page.getByText('Discovery call: Søren').count()) > 0);
await page.getByText('Discovery call: Søren').first().scrollIntoViewIfNeeded().catch(() => {});
await settle(page);
await shot(page, 'discovery-title');
check('C1 B245 the visitor’s call reads "Discovery call: Søren"', Boolean(titled));

check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
