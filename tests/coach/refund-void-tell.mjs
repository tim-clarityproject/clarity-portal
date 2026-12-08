// Refund and Void, told (NEXT.md 19:25 item 1, 7 Dec 2026), and B1, in the browser, on the LOCAL STAND-IN only. Tim's
// situations with invented names: Noor Haddad in Dubai, settling in UAE dirhams, and Harbour Rowing funding Ellis's
// coaching (its billing contact, Priya Shah). Through the server's own code (stack.mjs runs api/_routes/coach-billing.js
// with Stripe and the email provider stood in, tests/coach/billing-standin.mjs; each email it would send is written to
// STANDIN_SENT):
//   A  Noor's one-off, settled by card: part refunded (AED 150) with "Session not held" picked and "Email Noor the
//      credit note" left ticked: the title reads "Invoice part refunded" (B1), the row "Refunded AED 150.00, …" with its
//      CLARITY-CN- number and Download; the email went to Noor with the credit note PDF
//   B  Noor's second, sent and not settled: voided with "Tell Noor they don't need to settle this" ticked: the email
//   C  Harbour Rowing's invoice for Ellis: voided with the tick, the email to its billing contact, never Ellis
//   D  Noor in My Account › Invoices: the credit note under its invoice, with Download PDF
//
//   POSTGREST_BIN=… STANDIN_SENT=<file> node tests/scale/stack.mjs --snapshot <seeds 5 and 6> --port 54420 &
//   (build the app against http://127.0.0.1:54420 without VERCEL_ENV, serve it with tests/phase4/serve-build.mjs on 4337)
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54420 APP_URL=http://localhost:4337 STANDIN_SENT=<file> SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/refund-void-tell.mjs
//
// It writes to the snapshot (renames the standing client Sam Carter to Noor Haddad in Dubai, adds invoices); start the
// stand-in again from the snapshot to run it twice. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { SENT_FILE } from './billing-standin.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54420';
const APP = (process.env.APP_URL || 'http://localhost:4337').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle2-shots');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
mkdirSync(SHOTS, { recursive: true });
writeFileSync(SENT_FILE, '[]');
const OWNER = 'local-coach-owner@example.com';
const CLIENT = 'local-client@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`  PASS ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => null);
};
const sent = () => (existsSync(SENT_FILE) ? JSON.parse(readFileSync(SENT_FILE, 'utf8')) : []);
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };

// ---------------------------------------------------------------- the situation, made through the server's own code
const owner = await session(OWNER);
const coach = (await rest(`coaches?select=id,user_id&user_id=eq.${owner.user.id}`))[0];
await rest(`coaches?id=eq.${coach.id}`, { method: 'PATCH', body: { full_name: 'Dr Alex Morgan', email: 'alex.clients@example.com' } });
const noor = (await rest(`client_profiles?select=*&email=eq.${encodeURIComponent(CLIENT)}`))[0];
await rest(`client_profiles?id=eq.${noor.id}`, { method: 'PATCH', body: { name: 'Noor Haddad', time_zone: 'Asia/Dubai' } });
const harbour = (await rest('organisations?select=*&name=eq.Harbour%20Rowing'))[0];
await rest(`organisations?id=eq.${harbour.id}`, { method: 'PATCH', body: { billing_contact: 'Priya Shah', billing_email: 'priya.accounts@harbour.example.com' } });
const ellis = (await rest('client_profiles?select=*&email=eq.local-org-client%40example.com'))[0];
// Where Harbour Rowing's invoices go (orgBillTo): its billing profile's invoices email first, else the record's.
const profile = (await rest(`org_billing_profiles?select=*&organisation_id=eq.${harbour.id}&coach_id=eq.${coach.id}`))?.[0] || null;
const BILLING = profile?.invoices_email || 'priya.accounts@harbour.example.com';

const asOwner = async (body) => (await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify(body) })).json();
const oneOff = async (who, what, currency, unitMinor) => {
  const made = await asOwner({ kind: 'one_off', ...who, whatFor: what, currency, due: 'in_14', lines: [{ description: what, quantity: 1, unitMinor }], send: true });
  if (!made.ok) throw new Error(`one-off not made: ${made.message}`);
  return made.invoice;
};
const paid = await oneOff({ profileId: noor.id }, 'Three coaching sessions', 'AED', 90000);
const unsettled = await oneOff({ profileId: noor.id }, 'Extra session', 'AED', 30000);
const orgInv = await oneOff({ profileId: ellis.id, organisationId: harbour.id }, 'Team day', 'GBP', 120000);
check('setup: three invoices sent and numbered', [paid, unsettled, orgInv].every((i) => i?.status === 'sent' && (i.stripe_number || i.number)), JSON.stringify([paid?.status, unsettled?.status, orgInv?.status]));
check('setup: Harbour Rowing’s invoice went to its billing contact', orgInv?.payer_email === BILLING && orgInv?.payer_email !== ellis.email, orgInv?.payer_email);
// Noor settles the first by card, as Stripe's invoice.paid would record it.
const at = new Date().toISOString();
await rest('payments', { method: 'POST', body: { invoice_id: paid.id, coach_id: coach.id, stripe_id: `pi_standin_${paid.id.slice(0, 8)}`, amount_minor: 90000, currency: 'AED', added_by_coach: false, paid_at: at, profile_id: noor.id, payer_name: 'Noor Haddad', method: 'card' } });
await rest(`invoices?id=eq.${paid.id}`, { method: 'PATCH', body: { status: 'paid', paid_minor: 90000, paid_at: at } });
writeFileSync(SENT_FILE, '[]');

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { width = 1280, height = 900 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London', acceptDownloads: true });
  const s = await session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 800) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
// The title's own words (drawn in Nekst capitals, so innerText would read them upper case).
const title = (page) => page.locator('.cc-money-page h1').first().textContent().then((t) => String(t || '').trim()).catch(() => '');
const openInvoice = async (page, id) => { await page.goto(`${APP}/coach/invoices/${id}`); await page.waitForSelector('.cc-money-page h1'); await settle(page); };

try {
  // ---------------------------------------------------------------- A  part refund, told, with a reason
  {
    const { ctx, page } = await pageAs(OWNER);
    await openInvoice(page, paid.id);
    check('A the settled invoice opens as Invoice settled', (await title(page)) === 'Invoice settled', await title(page));
    await page.getByRole('button', { name: /^Refund/ }).first().click();
    // Cycle 4, B25a: one amount box, filled with all of it; a lower amount is a part refund.
    const box = page.getByLabel('How much should go back?');
    check('A the amount box is filled with all that can go back', (await box.inputValue()) === '900.00', await box.inputValue());
    await box.fill('150');
    const why = page.getByRole('radiogroup', { name: /Why is it going back/ });
    check('A the check asks why, by picking: four answers', (await why.getByRole('radio').count()) === 4, String(await why.getByRole('radio').count()));
    await why.getByRole('radio', { name: 'Session not held' }).click();
    const tick = page.getByRole('checkbox', { name: 'Email Noor the credit note' });
    check('A "Email Noor the credit note" is ticked by default', (await tick.getAttribute('aria-checked')) === 'true');
    await shot(page, 'refund-check-1280-light');
    await page.getByRole('button', { name: /^Refund AED/ }).click();
    await until(async () => (await title(page)) === 'Invoice part refunded', 12000);
    check('A B1: after a part refund the title is Invoice part refunded', (await title(page)) === 'Invoice part refunded', await title(page));
    const note = (await rest(`credit_notes?select=*&invoice_id=eq.${paid.id}`))?.[0];
    // Cycle 4: Stripe keeps the credit note too, and its number is the one the portal shows.
    check('A the credit note is kept with the reason picked, numbered by Stripe', note?.reason === 'Session not held' && /^CLARITY-\d+-CN-\d{2}$/.test(note?.number || ''), JSON.stringify(note));
    const row = page.locator('.cc-money-page').getByText(/^Refunded AED\s?150/).first();
    check('A the invoice shows "Refunded AED 150…" with its day', await row.isVisible().catch(() => false), await page.locator('.cc-money-page').innerText());
    const pageText = await page.locator('.cc-money-page').innerText();
    check('A the row names the credit note and offers Download', pageText.includes(`Credit note ${note?.number}`) && /Download/.test(pageText), pageText.slice(0, 600));
    check('A never "Refunded in full" for a part refund', !pageText.includes('Refunded in full'));
    await shot(page, 'refund-row-1280-light');
    const download = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
    await page.getByRole('button', { name: new RegExp(`^Refunded AED`) }).first().click();
    const file = await download;
    check('A Download gives the credit note PDF', Boolean(file) && /\.pdf$/i.test(file?.suggestedFilename() || ''), file?.suggestedFilename());
    const mail = await until(() => sent().find((m) => /refund/i.test(m.subject || '')), 8000);
    check('A the credit note email went to Noor', mail?.to === CLIENT, JSON.stringify(mail));
    check('A from the coach’s full name, Reply-To the coach', mail?.fromName === 'Dr Alex Morgan' && mail?.replyTo === 'alex.clients@example.com', JSON.stringify([mail?.fromName, mail?.replyTo]));
    check('A with the credit note PDF attached', (mail?.files || []).length === 1 && /\.pdf$/i.test(mail.files[0]) && (mail.fileBytes?.[0] || 0) > 2000, JSON.stringify([mail?.files, mail?.fileBytes]));
    const words = (mail?.words || []).join(' ');
    check('A it says what was refunded, to which card, and when it shows', /refunded AED\s?150(\.00)? of invoice CLARITY-\d+ to your card ending 4242/.test(words) && /5 to 10 working days/.test(words), words);
    check('A it says why', words.includes('It’s for a session that wasn’t held.'), words);
    await ctx.close();
  }

  // ---------------------------------------------------------------- B  void, told
  {
    const { ctx, page } = await pageAs(OWNER);
    await openInvoice(page, unsettled.id);
    await page.getByRole('button', { name: /^Void this invoice/ }).first().click();
    const tick = page.getByRole('checkbox', { name: 'Tell Noor they don’t need to settle this' });
    check('B "Tell Noor they don’t need to settle this" is ticked by default', (await tick.getAttribute('aria-checked')) === 'true');
    await shot(page, 'void-check-1280-light');
    const before = sent().length;
    await page.locator('.cc-money-check').getByRole('button', { name: 'Void this invoice' }).click();
    await until(async () => (await title(page)) === 'Invoice voided', 12000);
    check('B the title is Invoice voided', (await title(page)) === 'Invoice voided', await title(page));
    const mail = await until(() => sent().slice(before).find((m) => /cancelled/.test(m.subject || '')), 8000);
    check('B the void email went to Noor', mail?.to === CLIENT, JSON.stringify(mail));
    check('B it says there’s nothing to settle, with nothing attached', /nothing to settle/.test((mail?.words || []).join(' ')) && (mail?.files || []).length === 0, JSON.stringify(mail?.words));
    await ctx.close();
  }

  // ---------------------------------------------------------------- C  an organisation's, told to its billing contact
  {
    const { ctx, page } = await pageAs(OWNER, { width: 390, height: 844 });
    await openInvoice(page, orgInv.id);
    await page.getByRole('button', { name: /^Void this invoice/ }).first().click();
    check('C the tick names the organisation', await page.getByRole('checkbox', { name: 'Tell Harbour Rowing they don’t need to settle this' }).isVisible());
    const before = sent().length;
    await page.locator('.cc-money-check').getByRole('button', { name: 'Void this invoice' }).click();
    const mail = await until(() => sent().slice(before).find((m) => /cancelled/.test(m.subject || '')), 12000);
    check('C the email went to the billing contact, never the client', mail?.to === BILLING && mail?.to !== ellis.email, JSON.stringify(mail));
    check('C it greets the contact and names whose coaching it was', (mail?.words || [])[0] === 'Hi Priya,' && (mail?.words || []).some((w) => /Jordan Lee’s coaching/.test(w)), JSON.stringify(mail?.words));
    await ctx.close();
  }

  // ---------------------------------------------------------------- D  Noor's My Account › Invoices
  {
    const { ctx, page } = await pageAs(CLIENT);
    await page.goto(`${APP}/my-account/invoices`);
    await settle(page, 1500);
    const note = (await rest(`credit_notes?select=*&invoice_id=eq.${paid.id}`))?.[0];
    const row = page.getByRole('button', { name: new RegExp(`Credit note ${note?.number}`) });
    await until(async () => row.isVisible().catch(() => false), 10000);
    check('D the credit note shows in My Account › Invoices', await row.isVisible().catch(() => false), await page.locator('.cl-page').innerText().catch(() => ''));
    const order = await page.locator('.cl-page .ds-list').first().locator('.ds-row-title').allInnerTexts();
    const at = order.findIndex((t) => t === (paid.stripe_number || String(paid.number)));
    check('D under its own invoice', at >= 0 && order[at + 1] === `Credit note ${note?.number}`, JSON.stringify(order));
    check('D it says what came back', /Refunded AED\s?150/.test(await row.innerText()), await row.innerText());
    await shot(page, 'client-credit-note-1280-light');
    const download = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
    await row.click();
    const file = await download;
    check('D Download gives its PDF', Boolean(file) && /\.pdf$/i.test(file?.suggestedFilename() || ''), file?.suggestedFilename());
    await ctx.close();
  }
} catch (e) {
  fail += 1;
  console.log(`  FAIL the walk stopped: ${e.message.split('\n')[0]}`);
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`\nrefund-void-tell: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
