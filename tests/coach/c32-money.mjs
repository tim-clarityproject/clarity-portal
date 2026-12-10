// Cycle 32 (money), in the browser, on the LOCAL STAND-IN only, at 1280 and 390 (SIZES; PARTS picks parts). Alex
// Morgan's practice (seed part 6), walked by Joaquín Hallorann (c04, the coach in Chicago) and Dr Rowan Ashby-Kerr (c01,
// London) at each size, with an invented client. Every money job goes through the server's own code (stack.mjs runs
// api/_routes/coach-billing.js with Stripe and the email stood in).
//   settle  B392: the coach's own zone is saved (coach_settings.time_zone; time-zones.md rule 12). A one-off is sent;
//           for the coach in Chicago its issue day is set to the London day after the coach's today, as Send dates it
//           between London midnight and Chicago's (a set clock for the issue day, so it holds at any hour). On the
//           invoice's page Mark as settled opens with Today, and Mark as settled is kept with no refusal; the round
//           settles it on the coach's today; a £100 refund from the bank is then made.
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only c32-money --api-port <API> --app-port <APP>
// It writes to the stand-in: start it again from its snapshot to run it twice. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54700').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4701').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle32-shots/money');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'settle').split(','));
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const CLIENT = 'local-client@example.com';
const db = standIn(API);
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);
const PEOPLE = [{ who: 'c04-joaquin', zone: 'America/Chicago' }, { who: 'c01-rowan', zone: 'Europe/London' }];

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sql = (s) => db.sql(s);

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width, zone) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`) }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

const owner = await db.session(OWNER);
const coach = (await sql(`select id from public.coaches where user_id = ${q(owner.user.id)}`))[0];
const asOwner = async (body) => (await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify(body) })).json();
const noor = (await sql(`select id, name from public.client_profiles where email = ${q(CLIENT)}`))[0];
const [was] = await sql(`select time_zone from public.coach_settings where coach_id = ${q(coach.id)}`);

// ---------------------------------------------------------------- settle: B392
async function settleToday(width, person) {
  const t = `settle ${width} ${person.who} r${RUN}`;
  await sql(`insert into public.coach_settings (coach_id, time_zone) values (${q(coach.id)}, ${q(person.zone)}) on conflict (coach_id) do update set time_zone = excluded.time_zone returning coach_id`);
  const what = `Board pack review ${tag}${width}${person.who.slice(0, 3)}`;
  const made = await asOwner({ kind: 'one_off', profileId: noor.id, whatFor: what, currency: 'GBP', due: 'in_14', lines: [{ description: what, quantity: 1, unitMinor: 60000 }], send: true });
  if (!made.ok) { check(`${t}: a one-off is sent`, false, made.message); return; }
  const id = made.invoice.id;
  const today = (await sql(`select to_char(now() at time zone ${q(person.zone)}, 'YYYY-MM-DD') as d`))[0].d;
  if (person.zone !== 'Europe/London') {
    // As Send dates it between London midnight and Chicago's: the London day after the coach's today.
    await sql(`update public.invoices set issued_on = (${q(today)}::date + 1), sent_at = now() where id = ${q(id)} returning id`);
  }
  const { ctx, page } = await pageAs(OWNER, width, person.zone);
  try {
    await page.goto(`${APP}/coach/invoices/${id}`);
    await page.waitForSelector('.cc-money-page h1');
    await settle(page, 900);
    await shot(page, `${person.who}-${width}-r${RUN}-1-invoice`);
    await page.locator('[data-action="mark-settled"]').first().click();
    const box = page.locator('[data-check="mark-settled"]');
    await box.waitFor();
    const asked = await words(box);
    check(`${t}: Mark as settled opens with Today picked`, /When was it settled\?/.test(asked) && /Today/.test(asked), asked.slice(0, 300));
    await shot(page, `${person.who}-${width}-r${RUN}-2-check`);
    await page.locator('[data-action="settle-yes"]').click();
    await page.waitForTimeout(900);
    const after = await words(page.locator('.cc-money-page'));
    check(`${t}: B392 no "Pick a day from when the invoice was sent."`, !/Pick a day from when the invoice was sent/.test(after), after.slice(0, 300));
    const toast = await until(async () => { const w = await words(page.locator('.ds-toast').last()); return /Marked as settled/.test(w) ? w : null; }, 8000);
    check(`${t}: "Marked as settled: Today, by bank transfer."`, /^Marked as settled: Today, by bank transfer\./.test(String(toast || '')), toast);
    await shot(page, `${person.who}-${width}-r${RUN}-3-marked`);
    const paid = await until(async () => { const r = (await sql(`select status from public.invoices where id = ${q(id)}`))[0]; return r?.status === 'paid'; }, 40000);
    check(`${t}: settled by the round`, Boolean(paid));
    const [pay] = await sql(`select to_char(paid_at at time zone ${q(person.zone)}, 'YYYY-MM-DD') as d, method from public.payments where invoice_id = ${q(id)}`);
    check(`${t}: the payment is on the coach's today, by bank transfer`, pay?.d === today && pay?.method === 'bank_transfer', JSON.stringify(pay));
    const back = await asOwner({ kind: 'credit', invoiceId: id, amount: 10000, reasonCode: 'requested', tell: false, fromBank: true });
    check(`${t}: B392 a £100 refund is made once settled`, back.ok, back.message);
    await page.reload();
    await page.waitForSelector('.cc-money-page h1');
    await settle(page, 900);
    await shot(page, `${person.who}-${width}-r${RUN}-4-settled-refunded`);
  } finally { await ctx.close(); }
}

try {
  for (const width of SIZES) {
    for (const person of PEOPLE) {
      if (!PARTS.has('settle')) continue;
      try { await settleToday(width, person); } catch (e) { check(`settle ${width} ${person.who}: ran to the end`, false, e.message); }
    }
  }
} finally {
  await sql(`update public.coach_settings set time_zone = ${was?.time_zone ? q(was.time_zone) : 'null'} where coach_id = ${q(coach.id)} returning coach_id`).catch(() => {});
  await browser.close();
}
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc32-money: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
