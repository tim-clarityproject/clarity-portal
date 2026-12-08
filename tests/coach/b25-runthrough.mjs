// B25's run-through (working rule 13; NEXT.md 8 Dec 00:02 and 00:08): three invented coaches each do the job twice, on a
// phone (390) and a laptop (1280), deciding between Lower what's owed and Refund the way a coach would. LOCAL STAND-IN
// only, through the server's own code (stack.mjs with Stripe and the email stood in; tests/coach/billing-standin.mjs).
// It records each screen (what it asks, the words on it, a screenshot) to RUN_OUT/runthrough.json, for the report's
// Run-throughs and Motivation sections; the judging is written by hand from what it records. It checks only that each
// job ended as the coach meant (the database and the email read back).
//
//   Alex Morgan   executive coach, London; at ease with tech; calm. Noor (Dubai, AED) missed a session: AED 300 off an
//                 unsettled AED 1,200 invoice (1280), then a further AED 150 discount (390): two credit notes, AED 750 due.
//   Sam Okafor    performance coach, Dubuque, Iowa; low tech comfort; on a phone between sessions, a bit flustered.
//                 Harbour Rowing's US$2,000 invoice: one of four sessions wasn't held, types "$500" in the Finances panel
//                 (390). Then a settled one where a session wasn't held: Refund, not lower (1280).
//   Jen Walsh     coach in Sydney; middling tech comfort; tired at the end of the day. Noor settled A$600 of A$1,200 and
//                 Jen agreed to waive the rest: lowers A$600 (390), which settles it. Then tries to take all of an
//                 unsettled A$800 off (1280), is told to void it, and voids it.
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only b25-runthrough --api-port <API> --app-port <APP>
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { SENT_FILE } from './billing-standin.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54420';
const APP = (process.env.APP_URL || 'http://localhost:4337').replace(/\/$/, '');
const OUT = process.env.RUN_OUT || process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle4-shots/B25/runthrough');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This run-through is on the local stand-in only.'); process.exit(2); }
mkdirSync(OUT, { recursive: true });
writeFileSync(SENT_FILE, '[]');
const OWNER = 'local-coach-owner@example.com';
const CLIENT = 'local-client@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`  PASS ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => null);
};
const sent = () => (existsSync(SENT_FILE) ? JSON.parse(readFileSync(SENT_FILE, 'utf8')) : []);
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };

const owner = await session(OWNER);
const coach = (await rest(`coaches?select=id&user_id=eq.${owner.user.id}`))[0];
await rest(`coaches?id=eq.${coach.id}`, { method: 'PATCH', body: { full_name: 'Dr Alex Morgan', email: 'alex.clients@example.com' } });
const noor = (await rest(`client_profiles?select=*&email=eq.${encodeURIComponent(CLIENT)}`))[0];
await rest(`client_profiles?id=eq.${noor.id}`, { method: 'PATCH', body: { name: 'Noor Haddad', time_zone: 'Asia/Dubai' } });
const harbour = (await rest(`organisations?select=id,name&name=eq.${encodeURIComponent('Harbour Rowing')}`))?.[0] || null;
const asOwner = async (body) => (await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify(body) })).json();
const oneOff = async ({ what, minor, currency, org = null }) => {
  const made = await asOwner({ kind: 'one_off', ...(org ? { organisationId: org.id } : { profileId: noor.id }), whatFor: what, currency, due: 'in_14', lines: [{ description: what, quantity: 1, unitMinor: minor }], send: true });
  if (!made.ok) throw new Error(`one-off not made: ${made.message}`);
  return made.invoice;
};
const paidBy = async (inv, minor) => {
  const at = new Date().toISOString();
  await rest('payments', { method: 'POST', body: { invoice_id: inv.id, coach_id: coach.id, stripe_id: `pi_standin_${inv.id.slice(0, 8)}`, amount_minor: minor, currency: inv.currency, added_by_coach: false, paid_at: at, method: 'card' } });
  await rest(`invoices?id=eq.${inv.id}`, { method: 'PATCH', body: { paid_minor: minor, ...(minor >= Number(inv.total_minor) ? { status: 'paid', paid_at: at } : {}) } });
};
const numberOf = (inv) => inv.stripe_number || String(inv.number || '');
const invNow = async (inv) => (await rest(`invoices?select=status,total_minor,paid_minor,lowered_minor,voided_at&id=eq.${inv.id}`))?.[0];

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const record = [];
async function pageAs(email, width) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
  const s = await session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 800) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
// One screen recorded: who, which run, the screen's name, what it asks (its words), and a viewport screenshot.
const screen = async (page, who, run, name, scope) => {
  const file = `${who.split(' ')[0]}-${run}-${record.filter((r) => r.who === who && r.run === run).length + 1}-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
  await page.screenshot({ path: join(OUT, file) });
  const words = String(await (scope || page.locator('main')).innerText().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 900);
  record.push({ who, run, screen: name, width: page.viewportSize().width, words, shot: file });
};
const openInvoice = async (page, inv) => { await page.goto(`${APP}/coach/invoices/${inv.id}`); await page.waitForSelector('.cc-money-page h1'); await settle(page); };
const openInPanel = async (page, inv) => {
  await page.goto(`${APP}/coach/finances/invoices`);
  await settle(page);
  const row = page.locator('main').getByText(numberOf(inv), { exact: false }).first();
  await until(async () => (await row.count()) > 0, 12000);
  await row.click();
  const panel = page.getByRole('dialog').last();
  await panel.waitFor();
  return panel;
};
const mailAfter = (before, re) => until(() => sent().slice(before).find((m) => re.test(m.subject || '')), 10000);

try {
  // ---------------------------------------------------------------- Alex, run 1 (1280) and run 2 (390)
  {
    const who = 'Alex Morgan';
    const inv = await oneOff({ what: 'Executive coaching, December', minor: 120000, currency: 'AED' });
    let { ctx, page } = await pageAs(OWNER, 1280);
    await openInvoice(page, inv);
    await screen(page, who, 1, 'invoice page, unsettled', page.locator('.cc-money-page'));
    await page.locator('.cc-money-page').getByRole('button', { name: /^Lower what’s owed/ }).click();
    await screen(page, who, 1, 'lower check opened', page.locator('.cc-money-check'));
    await page.getByLabel('How much should come off?').fill('300');
    await page.getByRole('radiogroup', { name: /Why is it coming off/ }).getByRole('radio', { name: 'Session not held' }).click();
    let before = sent().length;
    await page.locator('.cc-money-check').getByRole('button', { name: /^Take off AED/ }).click();
    await until(async () => Number((await invNow(inv))?.lowered_minor) === 30000, 12000);
    await page.waitForTimeout(600);
    await screen(page, who, 1, 'after: toast and rows', page.locator('.cc-money-page'));
    let mail = await mailAfter(before, /is now/);
    check('Alex 1: AED 300 off, AED 900 due, Noor emailed', Number((await invNow(inv))?.lowered_minor) === 30000 && /is now AED\s?900$/.test(mail?.subject || ''), JSON.stringify([await invNow(inv), mail?.subject]));
    record.push({ who, run: 1, screen: 'email', words: [mail?.subject, ...(mail?.words || [])].join(' | ') });
    await ctx.close();
    ({ ctx, page } = await pageAs(OWNER, 390));
    await openInvoice(page, inv);
    await screen(page, who, 2, 'invoice page on the phone', page.locator('.cc-money-page'));
    await page.locator('.cc-money-page').getByRole('button', { name: /^Lower what’s owed/ }).click();
    await screen(page, who, 2, 'lower check: box filled with AED 900.00', page.locator('.cc-money-check'));
    await page.getByLabel('How much should come off?').fill('150');
    await page.getByRole('radiogroup', { name: /Why is it coming off/ }).getByRole('radio', { name: 'A discount agreed' }).click();
    before = sent().length;
    await page.locator('.cc-money-check').getByRole('button', { name: /^Take off AED/ }).click();
    await until(async () => Number((await invNow(inv))?.lowered_minor) === 45000, 12000);
    await page.waitForTimeout(600);
    await screen(page, who, 2, 'after: two credit notes', page.locator('.cc-money-page'));
    mail = await mailAfter(before, /is now/);
    check('Alex 2: a second credit note, AED 750 due', Number((await invNow(inv))?.lowered_minor) === 45000 && /is now AED\s?750$/.test(mail?.subject || ''), mail?.subject);
    await ctx.close();
  }

  // ---------------------------------------------------------------- Sam, run 1 (390, Finances panel, an organisation) and run 2 (1280, Refund)
  if (harbour) {
    const who = 'Sam Okafor';
    const inv = await oneOff({ what: 'Four performance sessions, December', minor: 200000, currency: 'USD', org: harbour });
    let { ctx, page } = await pageAs(OWNER, 390);
    let panel = await openInPanel(page, inv);
    await screen(page, who, 1, 'Finances panel, the club’s invoice', panel);
    await panel.getByRole('button', { name: /^Lower what’s owed/ }).click();
    await screen(page, who, 1, 'lower check in the panel', panel);
    // Cycle 6: filled with all of it, the check offers Void in place; a lower amount is the lowering, with its tick.
    await panel.getByLabel('How much should come off?').fill('$500');
    const tickName = (await panel.getByRole('checkbox', { name: 'Email Harbour Rowing the credit note' }).count()) > 0 ? 'Email Harbour Rowing the credit note' : '';
    await panel.getByRole('radiogroup', { name: /Why is it coming off/ }).getByRole('radio', { name: 'Session not held' }).click();
    const before = sent().length;
    await panel.locator('.cc-money-check').getByRole('button', { name: /^Take off/ }).click();
    await until(async () => Number((await invNow(inv))?.lowered_minor) === 50000, 12000);
    await page.waitForTimeout(600);
    await screen(page, who, 1, 'after: back on Finances', null);
    const mail = await mailAfter(before, /is now/);
    check('Sam 1: "$500" read as US$500; the club’s billing contact is emailed', Number((await invNow(inv))?.lowered_minor) === 50000 && Boolean(mail?.to) && mail?.to !== CLIENT && /Email Harbour Rowing the credit note/.test(tickName), JSON.stringify([mail?.to, tickName]));
    record.push({ who, run: 1, screen: 'email', words: [mail?.to, mail?.subject, ...(mail?.words || [])].join(' | ') });
    await ctx.close();
    const settled = await oneOff({ what: 'Two performance sessions, November', minor: 100000, currency: 'USD', org: harbour });
    await paidBy(settled, 100000);
    ({ ctx, page } = await pageAs(OWNER, 1280));
    await openInvoice(page, settled);
    await screen(page, who, 2, 'a settled invoice: Refund only', page.locator('.cc-money-page'));
    check('Sam 2: a settled invoice offers Refund and no Lower', (await page.locator('.cc-money-page').getByRole('button', { name: /^Lower what’s owed/ }).count()) === 0
      && (await page.locator('.cc-money-page').getByRole('button', { name: /^Refund/ }).count()) > 0);
    await page.locator('.cc-money-page').getByRole('button', { name: /^Refund/ }).click();
    await page.getByLabel('How much should go back?').fill('500');
    await screen(page, who, 2, 'refund check', page.locator('.cc-money-check'));
    await page.locator('.cc-money-check').getByRole('button', { name: /^Refund/ }).click();
    const n = await until(async () => { const r = await rest(`credit_notes?select=kind,amount_minor&invoice_id=eq.${settled.id}`); return r?.length ? r[0] : null; }, 12000);
    check('Sam 2: refunded US$500 as a refund, never a lowering', n?.kind === 'refund' && Number(n?.amount_minor) === 50000, JSON.stringify(n));
    await page.waitForTimeout(600);
    await screen(page, who, 2, 'after the refund', page.locator('.cc-money-page'));
    await ctx.close();
  } else {
    check('Sam: Harbour Rowing is in the seed', false);
  }

  // ---------------------------------------------------------------- Jen, run 1 (390, waive the rest) and run 2 (1280, all of it: void)
  {
    const who = 'Jen Walsh';
    const part = await oneOff({ what: 'Coaching, November', minor: 120000, currency: 'AUD' });
    await paidBy(part, 60000);
    let { ctx, page } = await pageAs(OWNER, 390);
    await openInvoice(page, part);
    await screen(page, who, 1, 'part settled: Refund and Lower side by side', page.locator('.cc-money-page'));
    await page.locator('.cc-money-page').getByRole('button', { name: /^Lower what’s owed/ }).click();
    await screen(page, who, 1, 'lower check: A$600.00', page.locator('.cc-money-check'));
    await page.getByRole('radiogroup', { name: /Why is it coming off/ }).getByRole('radio', { name: 'A discount agreed' }).click();
    const before = sent().length;
    await page.locator('.cc-money-check').getByRole('button', { name: /^Take off/ }).click();
    await until(async () => (await invNow(part))?.status === 'paid', 12000);
    await page.waitForTimeout(800);
    await screen(page, who, 1, 'after: settled', page.locator('.cc-money-page'));
    const mail = await mailAfter(before, /nothing more to settle/);
    const row = await invNow(part);
    check('Jen 1: the rest waived, settled at A$600 paid', row?.status === 'paid' && Number(row?.paid_minor) === 60000 && Number(row?.lowered_minor) === 60000 && Boolean(mail), JSON.stringify([row, mail?.subject]));
    record.push({ who, run: 1, screen: 'email', words: [mail?.subject, ...(mail?.words || [])].join(' | ') });
    await ctx.close();
    const whole = await oneOff({ what: 'Coaching, December', minor: 80000, currency: 'AUD' });
    ({ ctx, page } = await pageAs(OWNER, 1280));
    await openInvoice(page, whole);
    await page.locator('.cc-money-page').getByRole('button', { name: /^Lower what’s owed/ }).click();
    await screen(page, who, 2, 'all of it: void instead, right there', page.locator('.cc-money-check'));
    // Cycle 6 (04:25 answer 4): all of an unsettled one says void instead, with Void in the same check, never a dead end.
    check('Jen 2: all of an unsettled one says "void the invoice instead", with Void right there', /void the invoice instead/.test(await page.locator('.cc-money-check').innerText())
      && (await page.locator('[data-action="void-instead"]').count()) === 1);
    await page.locator('[data-action="void-instead"]').click();
    await until(async () => (await invNow(whole))?.status === 'void', 12000);
    await page.waitForTimeout(600);
    await screen(page, who, 2, 'voided', page.locator('.cc-money-page'));
    check('Jen 2: voided', (await invNow(whole))?.status === 'void');
    await ctx.close();
  }
} catch (e) {
  fail += 1;
  console.log(`  FAIL the run-through stopped: ${e.message.split('\n')[0]}`);
} finally {
  await browser.close();
}
writeFileSync(join(OUT, 'runthrough.json'), JSON.stringify(record, null, 1));
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`\nb25-runthrough: ${pass} passed, ${fail} failed (${record.length} screens recorded in ${OUT})`);
process.exit(fail ? 1 : 0);
