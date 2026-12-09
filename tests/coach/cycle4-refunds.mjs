// Cycle 4 of the refine loop, in the browser, on the LOCAL STAND-IN only (BUILD-LIST B23, B24, B25a; NEXT.md 7 Dec,
// 21:25: R1, R2, the refund email's subject, and a Stripe credit note for every refund). Tim's situations with invented
// names: Noor Haddad in Dubai, settling in UAE dirhams. Each job is done as the coach would, through the server's own
// code (stack.mjs runs api/_routes/coach-billing.js with Stripe and the email provider stood in,
// tests/coach/billing-standin.mjs; each email it would send is written to STANDIN_SENT and read back here):
//   A 1280  B24 + B25a: Noor settled AED 450 of AED 900 by card; the invoice page offers Refund, its one amount box
//           filled with AED 450.00; 150 typed, Refund AED 150: "Invoice part refunded", the credit note kept, the email
//           "Your refund for invoice CLARITY-…" to Noor with its PDF. Three steps after opening, as Stripe's four.
//   B 390   B23 + R1: Finances › Invoices, a settled invoice paid by bank transfer: its panel offers Refund; the line
//           says their bank, never card or a credit note Stripe keeps; refunded in full; Stripe's credit note number on
//           the note and the email, which says "by bank transfer"
//   C 1280  B23: Finances › Invoices, an unsettled invoice: Void from its panel with the tick, the email to Noor
//   D 390   by card on the invoice page, all of it: "Invoice refunded", Stripe's credit note number (CLARITY-…-CN-01)
//   E 390 and 1280  R2: Noor's My Account › Invoices: "AED 900, settled … · AED 900 refunded", the part-settled one
//           "· AED 150 refunded", each credit note under its invoice
//   F 1280  B25 (NEXT.md 8 Dec 00:35, answer 2): an unsettled AED 900 invoice's page offers Lower what's owed (and no
//           Refund); its box is filled with AED 900.00; all of it is refused (void instead); AED 300 with "A discount
//           agreed": Stripe's credit note (CN-01), the page reads "AED 900, lowered by AED 300" and Amount due AED 600,
//           the email "Invoice CLARITY-… is now AED 600" with its PDF. Four steps after opening, as Stripe's.
//   G 390   B25 from Finances › Invoices' panel on a part-settled one (AED 450 of 900 by card): the rest, AED 450, comes
//           off; it's settled; the email says nothing more to settle; Refund then still offers the AED 450 settled
//   H 390 and 1280  B25 on Noor's Invoices: "AED 600, due …" with its credit note under it ("Lowered by AED 300, …"),
//           and the lowered-then-settled one "AED 450, settled …"; the invoice PDF downloads
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only cycle4-refunds --api-port <API> --app-port <APP>
// or by hand as tests/coach/refund-void-tell.mjs says. It writes to the snapshot; start the stand-in again to rerun.
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { SENT_FILE } from './billing-standin.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54420';
const APP = (process.env.APP_URL || 'http://localhost:4337').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle4-shots');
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
const escape = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------------------------------------------------------------- the situation, made through the server's own code
const owner = await session(OWNER);
const coach = (await rest(`coaches?select=id,user_id&user_id=eq.${owner.user.id}`))[0];
await rest(`coaches?id=eq.${coach.id}`, { method: 'PATCH', body: { full_name: 'Dr Alex Morgan', email: 'alex.clients@example.com' } });
const noor = (await rest(`client_profiles?select=*&email=eq.${encodeURIComponent(CLIENT)}`))[0];
await rest(`client_profiles?id=eq.${noor.id}`, { method: 'PATCH', body: { name: 'Noor Haddad', time_zone: 'Asia/Dubai' } });

const asOwner = async (body) => (await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify(body) })).json();
const oneOff = async (what, unitMinor) => {
  const made = await asOwner({ kind: 'one_off', profileId: noor.id, whatFor: what, currency: 'AED', due: 'in_14', lines: [{ description: what, quantity: 1, unitMinor }], send: true });
  if (!made.ok) throw new Error(`one-off not made: ${made.message}`);
  return made.invoice;
};
// A payment as Stripe's webhook would record it: by card (the invoice's own charge) or by bank transfer.
const paidBy = async (inv, minor, method = null) => {
  const at = new Date().toISOString();
  await rest('payments', { method: 'POST', body: { invoice_id: inv.id, coach_id: coach.id, stripe_id: `pi_standin_${inv.id.slice(0, 8)}`, amount_minor: minor, currency: 'AED', added_by_coach: false, paid_at: at, profile_id: noor.id, payer_name: 'Noor Haddad', method } });
  const whole = minor >= Number(inv.total_minor);
  await rest(`invoices?id=eq.${inv.id}`, { method: 'PATCH', body: { paid_minor: minor, ...(whole ? { status: 'paid', paid_at: at } : {}) } });
};
const partly = await oneOff('Three coaching sessions', 90000);
await paidBy(partly, 45000, 'card');
const byTransfer = await oneOff('Leadership day', 90000);
await paidBy(byTransfer, 90000, 'customer_balance');
const unsettled = await oneOff('Extra session', 30000);
const byCard = await oneOff('Board pack review', 60000);
await paidBy(byCard, 60000, 'card');
// B25: one still owed in full, and one with half settled by card.
const toLower = await oneOff('Leadership coaching, December', 90000);
const partLower = await oneOff('Team workshop', 90000);
await paidBy(partLower, 45000, 'card');
const numberOf = (inv) => inv.stripe_number || String(inv.number || '');
check('setup: six invoices sent and numbered', [partly, byTransfer, unsettled, byCard, toLower, partLower].every((i) => i?.status === 'sent' && numberOf(i)), JSON.stringify([partly?.status, byTransfer?.status]));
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
const title = (page) => page.locator('.cc-money-page h1').first().textContent().then((t) => String(t || '').trim()).catch(() => '');
const openInvoice = async (page, id) => { await page.goto(`${APP}/coach/invoices/${id}`); await page.waitForSelector('.cc-money-page h1'); await settle(page); };
const notesOf = async (inv) => (await rest(`credit_notes?select=*&invoice_id=eq.${inv.id}&order=created_at`)) || [];
const mailAfter = (before, re) => until(() => sent().slice(before).find((m) => re.test(m.subject || '')), 10000);
// Finances › Invoices, the row for one invoice opened into its panel.
const openInPanel = async (page, inv) => {
  await page.goto(`${APP}/coach/finances/invoices`);
  await settle(page);
  // The row that holds the number. On a phone a part-settled row's grey line leads with what's settled and drops the
  // number when it wraps (cycle 25, 7cad729a; coach rule 49's trimmed line), so the row is found by the number it holds,
  // never by the number's own span, which is hidden there (C26-L1).
  const row = page.locator('main button.fin-row', { has: page.getByText(numberOf(inv), { exact: false }) }).first();
  await until(async () => (await row.count()) > 0, 12000);
  await row.click();
  const panel = page.getByRole('dialog').last();
  await panel.waitFor();
  return panel;
};

try {
  // ---------------------------------------------------------------- A  B24 + B25a: a part payment refunded in part
  {
    const { ctx, page } = await pageAs(OWNER);
    await openInvoice(page, partly.id);
    const offer = page.locator('.cc-money-page').getByRole('button', { name: /^Refund/ }).first();
    await until(async () => (await offer.count()) > 0, 10000);
    check('A B24: a part-settled invoice offers Refund', (await offer.count()) > 0, await page.locator('.cc-money-page').innerText());
    let steps = 0;
    await offer.click(); steps += 1;
    const box = page.getByLabel('How much should go back?');
    check('A B25a: one amount box, filled with what was settled (AED 450.00)', (await box.inputValue()) === '450.00', await box.inputValue());
    check('A B25a: no "Part of it" to pick first', (await page.getByRole('radio', { name: 'Part of it' }).count()) === 0);
    await box.fill('500');
    await page.locator('.cc-money-check').getByRole('button', { name: /^Refund AED/ }).click();
    check('A more than was settled is refused under the box', /more than is left to give back \(AED 450\)/.test(await page.locator('.cc-money-check').innerText()), await page.locator('.cc-money-check').innerText());
    await box.fill('150'); steps += 1;
    await shot(page, 'A-part-payment-refund-1280');
    const before = sent().length;
    await page.locator('.cc-money-check').getByRole('button', { name: /^Refund AED\s?150/ }).click(); steps += 1;
    await until(async () => (await title(page)) === 'Invoice part refunded', 12000);
    check('A the title is Invoice part refunded', (await title(page)) === 'Invoice part refunded', await title(page));
    check('A three steps after opening the invoice (Stripe takes four)', steps === 3, String(steps));
    const [note] = await notesOf(partly);
    check('A the credit note keeps AED 150', Number(note?.amount_minor) === 15000 && note?.currency === 'AED', JSON.stringify(note));
    const mail = await mailAfter(before, /refund/i);
    check('A the email’s subject names the invoice', mail?.subject === `Your refund for invoice ${numberOf(partly)}`, mail?.subject);
    check('A to Noor, with the credit note PDF', mail?.to === CLIENT && (mail?.files || []).some((f) => /\.pdf$/i.test(f)), JSON.stringify([mail?.to, mail?.files]));
    check('A it names the credit note kept', (mail?.words || []).includes(`Credit note ${note?.number} is attached for your records.`), JSON.stringify(mail?.words));
    await shot(page, 'A-part-refunded-1280');
    await ctx.close();
  }

  // ---------------------------------------------------------------- B  B23 + R1: Finances › Invoices, paid by bank transfer
  {
    const { ctx, page } = await pageAs(OWNER, { width: 390, height: 844 });
    const panel = await openInPanel(page, byTransfer);
    const refundRow = panel.getByRole('button', { name: /^Refund/ }).first();
    check('B B23: the Finances panel offers Refund', (await refundRow.count()) > 0, (await panel.innerText()).slice(0, 400));
    await refundRow.click();
    const line = await panel.locator('.cc-money-check .cc-quiet').first().innerText();
    check('B R1: the line says it goes back to their bank', /bank transfer, so Stripe sends it back to their bank/.test(line), line);
    check('B R1: never card, never a credit note Stripe keeps', !/card/.test(line) && !/Stripe[^.]*keeps a credit note/.test(line), line);
    check('B the box is filled with all of it (AED 900.00)', (await panel.getByLabel('How much should go back?').inputValue()) === '900.00');
    await shot(page, 'B-finances-refund-390');
    const before = sent().length;
    await panel.locator('.cc-money-check').getByRole('button', { name: /^Refund AED\s?900/ }).click();
    const [note] = await until(async () => { const n = await notesOf(byTransfer); return n.length ? n : null; }, 12000) || [];
    check('B refunded in full, AED 900', Number(note?.amount_minor) === 90000, JSON.stringify(note));
    check('B Stripe’s credit note number on the note', note?.number === `${numberOf(byTransfer)}-CN-01`, note?.number);
    const mail = await mailAfter(before, /refund/i);
    const words = (mail?.words || []).join(' ');
    check('B the email says by bank transfer, never card', /refunded AED\s?900(\.00)? of invoice CLARITY-\d+ by bank transfer\./.test(words) && !/card/.test(words), words);
    check('B the email names Stripe’s credit note', words.includes(`Credit note ${note?.number} is attached`), words);
    await ctx.close();
  }

  // ---------------------------------------------------------------- C  B23: Void from the Finances panel
  {
    const { ctx, page } = await pageAs(OWNER);
    const panel = await openInPanel(page, unsettled);
    const voidRow = panel.getByRole('button', { name: /^Void this invoice/ }).first();
    check('C B23: the Finances panel offers Void', (await voidRow.count()) > 0, (await panel.innerText()).slice(0, 400));
    await voidRow.click();
    const tick = panel.getByRole('checkbox', { name: 'Tell Noor they don’t need to settle this' });
    check('C "Tell Noor …" is ticked', (await tick.getAttribute('aria-checked')) === 'true');
    await shot(page, 'C-finances-void-1280');
    const before = sent().length;
    await panel.locator('.cc-money-check').getByRole('button', { name: 'Void this invoice' }).click();
    const after = await until(async () => { const [r] = await rest(`invoices?select=status&id=eq.${unsettled.id}`); return r?.status === 'void' ? r : null; }, 12000);
    check('C voided', after?.status === 'void', JSON.stringify(after));
    const mail = await mailAfter(before, /cancelled/);
    check('C the void email went to Noor', mail?.to === CLIENT, JSON.stringify(mail));
    await ctx.close();
  }

  // ---------------------------------------------------------------- D  by card, all of it, on the invoice page
  {
    const { ctx, page } = await pageAs(OWNER, { width: 390, height: 844 });
    await openInvoice(page, byCard.id);
    await page.locator('.cc-money-page').getByRole('button', { name: /^Refund/ }).first().click();
    const line = await page.locator('.cc-money-check .cc-quiet').first().innerText();
    check('D R1: the line says the way it was paid', /^Stripe sends it back the way it was paid\./.test(line), line);
    await page.locator('.cc-money-check').getByRole('button', { name: /^Refund AED\s?600/ }).click();
    await until(async () => (await title(page)) === 'Invoice refunded', 12000);
    check('D the title is Invoice refunded', (await title(page)) === 'Invoice refunded', await title(page));
    const [note] = await notesOf(byCard);
    check('D Stripe’s credit note number (CLARITY-…-CN-01)', note?.number === `${numberOf(byCard)}-CN-01`, note?.number);
    const shown = page.locator('.cc-money-page').getByText(`Credit note ${note?.number}`, { exact: false }).first();
    check('D the row shows that number', await until(async () => shown.isVisible().catch(() => false), 6000), await page.locator('.cc-money-page').innerText());
    await shot(page, 'D-card-refunded-390');
    await ctx.close();
  }

  // ---------------------------------------------------------------- F  B25: Lower what's owed on the invoice page
  {
    const { ctx, page } = await pageAs(OWNER);
    await openInvoice(page, toLower.id);
    const money = page.locator('.cc-money-page');
    const offer = money.getByRole('button', { name: /^Lower what’s owed/ }).first();
    await until(async () => (await offer.count()) > 0, 10000);
    check('F B25: an unsettled invoice offers Lower what’s owed', (await offer.count()) > 0, await money.innerText());
    check('F nothing settled, so no Refund', (await money.getByRole('button', { name: /^Refund/ }).count()) === 0);
    let steps = 0;
    await offer.click(); steps += 1;
    const box = page.getByLabel('How much should come off?');
    check('F one amount box, filled with all that’s owed (AED 900.00)', (await box.inputValue()) === '900.00', await box.inputValue());
    const check0 = page.locator('.cc-money-check');
    // Cycle 6 (04:25 answer 4): all of it says void instead, with Void right there in the same check, never a dead end.
    check('F all of it: void it instead, with Void right there', /That’s all of it, so void the invoice instead\./.test(await check0.innerText()) && (await check0.locator('[data-action="void-instead"]').count()) === 1, await check0.innerText());
    await box.fill('300'); steps += 1;
    const why = page.getByRole('radiogroup', { name: /Why is it coming off/ });
    check('F why, by picking: four answers', (await why.getByRole('radio').count()) === 4, String(await why.getByRole('radio').count()));
    await why.getByRole('radio', { name: 'A discount agreed' }).click(); steps += 1;
    const tick = page.getByRole('checkbox', { name: 'Email Noor the credit note' });
    check('F "Email Noor the credit note" is ticked by default', (await tick.getAttribute('aria-checked')) === 'true');
    const line = await check0.locator('.cc-quiet').first().innerText();
    check('F the line says it comes off what’s owed, never a refund', /comes off what’s still owed/.test(line) && !/refund|back the way/i.test(line), line);
    await shot(page, 'F-lower-check-1280');
    const before = sent().length;
    await check0.getByRole('button', { name: /^Take off AED\s?300/ }).click(); steps += 1;
    const amountDue = money.getByText(/^AED\s?600$/).first();
    check('F the page shows Amount due AED 600', await until(async () => amountDue.isVisible().catch(() => false), 12000), await money.innerText());
    const pageText = (await money.innerText()).replace(/\s+/g, ' ');
    check('F the amount reads "AED 900, lowered by AED 300"', /AED\s?900, lowered by AED\s?300/.test(pageText), pageText);
    check('F Stripe’s four steps after opening', steps === 4, String(steps));
    const [note] = await notesOf(toLower);
    check('F the credit note is kept as lowered, AED 300, Stripe’s number', note?.kind === 'lowered' && Number(note?.amount_minor) === 30000 && note?.number === `${numberOf(toLower)}-CN-01` && /^cn_standin_/.test(note?.stripe_id || ''), JSON.stringify(note));
    check('F its row reads "Lowered by AED 300"', /Lowered by AED\s?300/.test(pageText) && pageText.includes(`Credit note ${note?.number}, A discount agreed`), pageText);
    const [row] = await rest(`invoices?select=status,lowered_minor,paid_minor&id=eq.${toLower.id}`);
    check('F the invoice is still sent, lowered by AED 300 (111)', row?.status === 'sent' && Number(row?.lowered_minor) === 30000 && Number(row?.paid_minor) === 0, JSON.stringify(row));
    const mail = await mailAfter(before, /is now/);
    const words = (mail?.words || []).join(' | ');
    check('F the email’s subject: "Invoice CLARITY-… is now AED 600"', new RegExp(`^Invoice ${escape(numberOf(toLower))} is now AED\\s?600$`).test(mail?.subject || ''), mail?.subject);
    check('F to Noor, with the credit note PDF', mail?.to === CLIENT && (mail?.files || []).some((f) => /\.pdf$/i.test(f)) && (mail?.fileBytes || [0])[0] > 1000, JSON.stringify([mail?.to, mail?.files, mail?.fileBytes]));
    check('F it says what came off, what’s left and by when, why, and the settle button', words.includes(`I’ve taken AED 300 off invoice ${numberOf(toLower)}.`) && /AED\s?600 is left to settle, by [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}\./.test(words)
      && words.includes('It’s the discount we agreed.') && words.includes('Settle my invoice') && words.includes(`Credit note ${note?.number} is attached for your records.`), words);
    check('F never refund or pay in the email', !/refund|\bpay\b/i.test(words), words);
    check('F the Void row is still there', (await money.getByRole('button', { name: /^Void this invoice/ }).count()) > 0);
    await shot(page, 'F-lowered-1280');
    await ctx.close();
  }

  // ---------------------------------------------------------------- G  B25 from the Finances panel, part settled
  {
    const { ctx, page } = await pageAs(OWNER, { width: 390, height: 844 });
    const panel = await openInPanel(page, partLower);
    const offer = panel.getByRole('button', { name: /^Lower what’s owed/ }).first();
    check('G the Finances panel offers Lower what’s owed beside Refund', (await offer.count()) > 0 && (await panel.getByRole('button', { name: /^Refund/ }).count()) > 0, (await panel.innerText()).slice(0, 500));
    await offer.click();
    const box = panel.getByLabel('How much should come off?');
    check('G the box is filled with what’s still owed (AED 450.00)', (await box.inputValue()) === '450.00', await box.inputValue());
    await shot(page, 'G-finances-lower-390');
    const before = sent().length;
    await panel.locator('.cc-money-check').getByRole('button', { name: /^Take off AED\s?450/ }).click();
    const row = await until(async () => { const [r] = await rest(`invoices?select=status,lowered_minor,paid_minor&id=eq.${partLower.id}`); return r?.status === 'paid' ? r : null; }, 12000);
    check('G the rest came off and it’s settled, with what was settled kept (AED 450)', row?.status === 'paid' && Number(row?.lowered_minor) === 45000 && Number(row?.paid_minor) === 45000, JSON.stringify(row));
    const mail = await mailAfter(before, /nothing more to settle/);
    check('G the email says there’s nothing more to settle, no settle button', mail?.to === CLIENT && (mail?.words || []).includes('There’s nothing more to settle on it.') && !(mail?.words || []).includes('Settle my invoice'), JSON.stringify(mail?.words));
    await ctx.close();
    const again = await pageAs(OWNER, { width: 390, height: 844 });
    await openInvoice(again.page, partLower.id);
    await again.page.locator('.cc-money-page').getByRole('button', { name: /^Refund/ }).first().click();
    check('G Refund then offers the AED 450 settled, never what was lowered', (await again.page.getByLabel('How much should go back?').inputValue()) === '450.00', await again.page.getByLabel('How much should go back?').inputValue());
    check('G no Lower what’s owed once it’s settled', (await again.page.locator('.cc-money-page').getByRole('button', { name: /^Lower what’s owed/ }).count()) === 0);
    await again.page.screenshot({ path: `${SHOTS}/G-after-390.png` });
    await again.ctx.close();
  }

  // ---------------------------------------------------------------- E  R2: Noor's own Invoices
  for (const [width, height] of [[390, 844], [1280, 900]]) {
    const { ctx, page } = await pageAs(CLIENT, { width, height });
    await page.goto(`${APP}/my-account/invoices`);
    await settle(page, 1500);
    const list = page.locator('.cl-page .ds-list').first();
    const typeOf = async (inv) => {
      const row = list.locator('li').filter({ hasText: numberOf(inv) }).first();
      return String(await row.locator('.ds-row-type').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
    };
    await until(async () => /refunded/.test(await typeOf(byTransfer)), 10000);
    const full = await typeOf(byTransfer);
    check(`E ${width} R2: a refunded invoice reads "AED 900, settled … · AED 900 refunded"`, /^AED 900, settled .+ · AED 900 refunded$/.test(full), full);
    const part = await typeOf(partly);
    check(`E ${width} R2: the part-settled one reads "… · AED 150 refunded"`, /· AED 150 refunded$/.test(part), part);
    const order = await list.locator('.ds-row-title').allInnerTexts();
    const [cn] = await notesOf(partly);
    const at = order.findIndex((t) => t === numberOf(partly));
    check(`E ${width} the credit note sits under its invoice`, at >= 0 && order[at + 1] === `Credit note ${cn?.number}`, JSON.stringify(order));
    await shot(page, `E-client-invoices-${width}`);
    await ctx.close();
  }

  // ---------------------------------------------------------------- H  B25 on Noor's own Invoices
  for (const [width, height] of [[390, 844], [1280, 900]]) {
    const { ctx, page } = await pageAs(CLIENT, { width, height });
    await page.goto(`${APP}/my-account/invoices`);
    await settle(page, 1500);
    const list = page.locator('.cl-page .ds-list').first();
    const typeOf = async (inv) => String(await list.locator('li').filter({ hasText: numberOf(inv) }).first().locator('.ds-row-type').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
    await until(async () => /AED/.test(await typeOf(toLower)), 10000);
    const owed = await typeOf(toLower);
    check(`H ${width} the lowered invoice reads "AED 600, due …"`, /^AED\s?600, due [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/.test(owed), owed);
    const done = await typeOf(partLower);
    check(`H ${width} the lowered-then-settled one reads "AED 450, settled …"`, /^AED\s?450, settled /.test(done), done);
    const order = await list.locator('.ds-row-title').allInnerTexts();
    const [cn] = await notesOf(toLower);
    const at = order.findIndex((t) => t === numberOf(toLower));
    check(`H ${width} its credit note sits under it`, at >= 0 && order[at + 1] === `Credit note ${cn?.number}`, JSON.stringify(order));
    const cnType = String(await list.locator('li').filter({ hasText: `Credit note ${cn?.number}` }).first().locator('.ds-row-type').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
    check(`H ${width} the credit note reads "Lowered by AED 300, …"`, /^Lowered by AED\s?300, /.test(cnType), cnType);
    if (width === 1280) {
      const pdf = await fetch(`${API}/standin/v1/settle`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${(await session(CLIENT)).access_token}` }, body: JSON.stringify({ kind: 'invoice_pdf', invoiceId: toLower.id }) }).then((r) => r.json()).catch(() => null);
      check('H the invoice PDF is made for Noor', Boolean(pdf?.ok && String(pdf?.pdf || '').length > 1000), JSON.stringify(pdf)?.slice(0, 200));
      // Kept beside the shots, to read its words (pdfminer: "Credit note CLARITY-…-CN-01", "−AED 300.00", "AED 600.00").
      if (pdf?.ok) writeFileSync(`${SHOTS}/H-lowered-invoice.pdf`, Buffer.from(pdf.pdf, 'base64'));
    }
    await shot(page, `H-client-invoices-${width}`);
    await ctx.close();
  }
} catch (e) {
  fail += 1;
  console.log(`  FAIL the walk stopped: ${e.message.split('\n')[0]}`);
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`\ncycle4-refunds: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
