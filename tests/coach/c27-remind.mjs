// Cycle 27, helper "remind" (NEXT.md 9 Dec 16:22; sweep slice 2's C18), in the browser, on the LOCAL STAND-IN only.
// The job, done as the coach does it (working rules 1, 6 and 13): chase a client's overdue invoice, press Send a
// reminder now "to be sure", and see what the client is sent. Played by a coach persona with a client persona:
//   PERSONA=c01  Dr Rowan Ashby-Kerr (owner, London), chasing Callum Ferrie (p09, Glasgow, London's clock);
//   PERSONA=c04  Joaquín Hallorann (owner, Chicago: the coach's own zone set to Chicago), chasing Marcus Deverell (p13,
//                Chicago), so the days overdue are counted on Marcus's clock and the question's time on Joaquín's.
// Checks:
//   B280  the panel's line is whole sentences: "None sent yet. The 3-day reminder is ready to send.", then
//         "Sent …. The next one goes on …."; never "the last one", never run together
//   B282  a second press within 24 hours asks once, "You sent Callum a reminder at 15:28. Send another?" (the coach's
//         own clock); Not now sends nothing; Send another resends the same 3-day reminder; a double press sends one;
//         only the 3-day reminder ever exists before day 7
//   B281  every email states the true days overdue: at 9 days the 7-day reminder says "now 9 days past its due date"
//   B291  Which group? never offers Your pay (the owner's own list from 062 still holds it)
//   B292  Premises and office and Other are offered, and a recurring outgoing is kept under Premises and office
// Prints page and email words and counts only, never a token.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> STANDIN_SENT=<file> WIDTH=390 PERSONA=c04 \
//     [RUN=1] [SHOTS=<dir>] node --import ./tests/scores/register.mjs tests/coach/c27-remind.mjs
// or tests/suites/run-suites.mjs --only c27-remind. Browsers are muted.
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54510';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4410').replace(/\/$/, '');
const WIDTH = Number(process.env.WIDTH || 1280);
const PERSONA = process.env.PERSONA || 'c01';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle27-shots/remind');
const SENT = process.env.STANDIN_SENT || join(tmpdir(), 'clarity-standin-sent.json');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const CAST = {
  c01: { coachZone: 'Europe/London', client: { first: 'Callum', name: 'Callum Ferrie', zone: 'Europe/London', country: 'GB' } },
  c04: { coachZone: 'America/Chicago', client: { first: 'Marcus', name: 'Marcus Deverell', zone: 'America/Chicago', country: 'US' } },
}[PERSONA];
if (!CAST) { console.error('PERSONA is c01 or c04.'); process.exit(2); }

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => {
  const r = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json().catch(() => null);
  if (r && r.error) throw new Error(`exec: ${String(r.error).slice(0, 200)}`);
  return r;
};
const qv = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await wait(300); } };
const dayIn = (z, at = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
const addDays = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const clockIn = (z, at) => new Intl.DateTimeFormat('en-GB', { timeZone: z, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at));
const tag = `${PERSONA}-${WIDTH}-run${RUN}`;
const shot = (page, step) => page.screenshot({ path: `${SHOTS}/${tag}-${step}.png`, fullPage: WIDTH < 600 });
const readSent = () => { try { return existsSync(SENT) ? JSON.parse(readFileSync(SENT, 'utf8')) : []; } catch { return []; } };

const coach = (await sql(`select c.id, c.user_id from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`))?.[0];
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const stamp = `${Date.now().toString(36)}${PERSONA}${WIDTH}`;
const email = `${CAST.client.first.toLowerCase()}.${stamp}@example.com`;
const profileId = (await sql('select gen_random_uuid() as id'))[0].id;
const invoiceId = (await sql('select gen_random_uuid() as id'))[0].id;
const number = `PRACTICE-${String(9000 + (Date.now() % 900)).padStart(4, '0')}`;
const payerToday = dayIn(CAST.client.zone);
const before = (await sql(`select time_zone from public.coach_settings where coach_id = '${C}'`))?.[0] || null;
const cleanup = [
  `delete from public.invoice_reminders where invoice_id = '${invoiceId}'`,
  `delete from public.invoices where id = '${invoiceId}'`,
  `delete from public.client_profiles where id = '${profileId}'`,
  `delete from public.finance_outgoings where coach_id = '${C}' and name like 'Studio rent ${stamp}%'`,
  before ? `update public.coach_settings set time_zone = ${qv(before.time_zone)} where coach_id = '${C}'` : `delete from public.coach_settings where coach_id = '${C}' and false`,
];

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs() {
  const phone = WIDTH < 600;
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}&aal=aal2`)).json();
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: CAST.coachZone });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  return { ctx, page };
}
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const panelWords = async (page) => (await panel(page).innerText().catch(() => '')).replace(/\s+/g, ' ');
const mine = () => readSent().filter((m) => m.to === email);
const remindersNow = async () => (await sql(`select stage, sent_at from public.invoice_reminders where invoice_id = '${invoiceId}' order by stage`)) || [];
async function openReminders(page) {
  await page.goto(`${APP}/coach/invoices/${invoiceId}`, { waitUntil: 'networkidle' });
  await page.locator('[data-action="send-reminder"]').first().waitFor({ timeout: 20000 });
  await wait(800);
  await page.locator('[data-action="send-reminder"]').first().click();
  await panel(page).waitFor();
  await wait(500);
}

try {
  // The coach's own zone, the client, and the client's invoice: due 4 days ago on the client's own clock, nothing sent.
  await exec(`insert into public.coach_settings (coach_id, time_zone) values ('${C}', '${CAST.coachZone}') on conflict (coach_id) do update set time_zone = '${CAST.coachZone}'`);
  await exec(`insert into public.client_profiles (id, coach_id, name, email, time_zone, country, status, created_by)
    values ('${profileId}', '${C}', ${qv(CAST.client.name)}, '${email}', '${CAST.client.zone}', '${CAST.client.country}', 'active', '${coach.user_id}')`);
  await exec(`insert into public.invoices (id, coach_id, profile_id, kind, status, currency, lines, total_minor, terms_days, issued_on, due_on, settles_to, payer_name, payer_email, payer_zone, hosted_url, stripe_number, sent_at)
    values ('${invoiceId}', '${C}', '${profileId}', 'one_off', 'sent', 'GBP', '[{"description":"Coaching, November","quantity":1,"unitMinor":60000}]'::jsonb, 60000, 14,
      '${addDays(payerToday, -18)}', '${addDays(payerToday, -4)}', 'client', ${qv(CAST.client.name)}, '${email}', '${CAST.client.zone}', 'https://invoice.stripe.com/i/acct_c27/test_${stamp}', '${number}', now() - interval '18 days')`);

  const { ctx, page } = await pageAs();
  // ---------------------------------------------------------------- B280: the line before anything is sent
  await openReminders(page);
  let said = await panelWords(page);
  check(`B280 ${tag} "None sent yet. The 3-day reminder is ready to send."`, said.includes('None sent yet. The 3-day reminder is ready to send.'), said);
  check(`B280 ${tag} never "the last one", never run together`, !/last one|yet[A-Z]|send[A-Z]|\.[A-Z]/.test(said), said);
  await shot(page, '1-none-sent');

  // ---------------------------------------------------------------- the first press: the 3-day reminder
  await panel(page).locator('[data-action="send-reminder-now"]').click();
  await until(async () => mine().length >= 1, 12000);
  const first = mine();
  check(`B282 ${tag} the first press sends one reminder`, first.length === 1, first.length);
  check(`B281 ${tag} it says when it was due, no false count`, /was due on/.test(first[0]?.subject || '') && !/days past|overdue/.test((first[0]?.words || []).join(' ')), JSON.stringify(first[0]?.subject));
  await page.waitForTimeout(1200);
  await shot(page, '2-sent-toast');

  // ---------------------------------------------------------------- a second press "to be sure": the question first
  await openReminders(page);
  said = await panelWords(page);
  check(`B280 ${tag} after one: "Sent …. The next one goes on …."`, /Sent [^.]+\. The next one goes on [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}( \d{4})?\./.test(said), said);
  await panel(page).locator('[data-action="send-reminder-now"]').click();
  await wait(600);
  const sentAt = (await remindersNow())[0]?.sent_at;
  const want = `You sent ${CAST.client.first} a reminder at ${clockIn(CAST.coachZone, sentAt)}. Send another?`;
  said = await panelWords(page);
  check(`B282 ${tag} it asks once: "${want}"`, said.includes(want), said);
  check(`B282 ${tag} nothing more sent before the answer`, mine().length === 1, mine().length);
  await shot(page, '3-send-another');
  await panel(page).getByRole('button', { name: 'Not now' }).click();
  await wait(400);
  check(`B282 ${tag} Not now: the question goes and nothing is sent`, !(await panelWords(page)).includes('Send another?') && mine().length === 1);
  await panel(page).locator('[data-action="send-reminder-now"]').click();
  await panel(page).locator('[data-action="send-another"]').waitFor();
  await panel(page).locator('[data-action="send-another"]').click();
  await until(async () => mine().length >= 2, 12000);
  const second = mine()[1];
  check(`B282 ${tag} Send another resends the same 3-day reminder`, mine().length === 2 && /was due on/.test(second?.subject || ''), JSON.stringify(second?.subject));
  check(`B281 ${tag} never "7 days" or "14 days" at 4 days overdue`, !/7 days|14 days/.test((second?.words || []).join(' ') + (second?.subject || '')), (second?.words || []).join(' | '));
  check(`B282 ${tag} still only the 3-day reminder`, JSON.stringify((await remindersNow()).map((r) => r.stage)) === '[3]', JSON.stringify(await remindersNow()));

  // ---------------------------------------------------------------- a day on: a double press sends one
  await exec(`update public.invoice_reminders set sent_at = now() - interval '25 hours' where invoice_id = '${invoiceId}'`);
  await openReminders(page);
  await panel(page).locator('[data-action="send-reminder-now"]').dblclick();
  await until(async () => mine().length >= 3, 12000);
  await wait(2000);
  check(`B282 ${tag} a double press sends one reminder`, mine().length === 3, mine().length);
  check(`B282 ${tag} … and no harsher one`, JSON.stringify((await remindersNow()).map((r) => r.stage)) === '[3]', JSON.stringify(await remindersNow()));

  // ---------------------------------------------------------------- B281: 9 days overdue, the 7-day reminder, the true count
  await exec(`update public.invoices set due_on = '${addDays(payerToday, -9)}' where id = '${invoiceId}'`);
  await exec(`update public.invoice_reminders set sent_at = now() - interval '25 hours' where invoice_id = '${invoiceId}'`);
  await openReminders(page);
  said = await panelWords(page);
  check(`B280 ${tag} "The 7-day reminder is ready to send." as its own sentence`, /Sent [^.]+\. The 7-day reminder is ready to send\./.test(said), said);
  await shot(page, '4-seven-ready');
  await panel(page).locator('[data-action="send-reminder-now"]').click();
  await until(async () => mine().length >= 4, 12000);
  const seven = mine()[3];
  check(`B281 ${tag} the 7-day reminder says the true 9 days`, (seven?.words || []).some((w) => /is now 9 days past its due date\./.test(w)), (seven?.words || []).join(' | '));
  check(`B281 ${tag} the 3-day and 7-day reminders, no 14-day one`, JSON.stringify((await remindersNow()).map((r) => r.stage)) === '[3,7]', JSON.stringify(await remindersNow()));

  // ---------------------------------------------------------------- B291 and B292: the outgoing groups
  await page.goto(`${APP}/coach/finances/cash-flow`, { waitUntil: 'networkidle' });
  await wait(1500);
  await page.getByRole('button', { name: 'Add a recurring outgoing' }).first().click();
  await panel(page).waitFor();
  await panel(page).getByRole('textbox', { name: 'What is it?' }).fill(`Studio rent ${stamp}`);
  await panel(page).getByRole('textbox', { name: 'Amount' }).fill('850');
  await panel(page).getByRole('combobox', { name: 'Which group?' }).click();
  await wait(300);
  const options = (await page.locator('[role="option"]').allInnerTexts()).map((t) => t.trim());
  check(`B291 ${tag} Which group? never offers Your pay`, options.length > 0 && !options.includes('Your pay'), options.join(', '));
  check(`B292 ${tag} Premises and office and Other are offered, Other last`, options.includes('Premises and office') && options.at(-1) === 'Other', options.join(', '));
  await shot(page, '5-groups');
  await page.getByRole('option', { name: 'Premises and office', exact: true }).click();
  await panel(page).getByRole('button', { name: 'Add outgoing' }).click();
  const row = await until(async () => (await sql(`select group_name, amount_minor from public.finance_outgoings where coach_id = '${C}' and name = 'Studio rent ${stamp}'`))?.[0]);
  check(`B292 ${tag} studio rent is kept under Premises and office`, row?.group_name === 'Premises and office' && Number(row?.amount_minor) === 85000, JSON.stringify(row));
  await wait(800);
  await shot(page, '6-premises-kept');
  check(`${tag} no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
  await ctx.close();
  check(`${tag} no page error`, errors.length === 0, errors.join(' | '));
} finally {
  for (const q of cleanup) await exec(q).catch(() => {});
  await browser.close();
}
console.log(`Cycle 27 reminders and outgoing groups (${tag}): ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
