// Cycle 29 (money), in the browser, on the LOCAL STAND-IN only, at 1280 and 390 (SIZES; PARTS picks parts). Alex Morgan's
// practice (seed part 6) walked as Dr Rowan Ashby-Kerr (c01, London) at 1280 and Joaquín Hallorann (c04, Chicago) at
// 390 (SWAP=1 the other way round), with invented names.
//   elena    C27-ELENA (176): Elena's engagement switched to "Billed to the organisation" while CLARITY-AG-0022 names her:
//            the save records that she left it today; Harbour Rowing's page and the agreement's page say "Left
//            CLARITY-AG-0022 on …, billed per session."; her December sessions before today are never drafted to Harbour
//   invoice  invoicing 0021/0048, 0035, 0014: New invoice's "Add “…” as a new organisation" (saved as a draft, the
//            organisation made with its billing profile), an empty line always ready at the foot (no "Add a line"), and
//            a currency suggested from where an organisation is, said on one line ("Currency: USD · Edit", 10 Dec 02:22)
//   partrow  a part-settled invoice's row on a phone keeps its number; the amount wraps
//   yourpay  an old Your pay outgoing opens with no group picked and "Your pay isn’t a group any more. Choose where this goes."
//   payment  B334: Add bank payment closes with "Payment added. …" and Undo; Undo takes the payment back
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<API> APP_URL=http://127.0.0.1:<APP> [SIZES=1280,390] [PARTS=…] \
//     node --import ./tests/scores/register.mjs tests/coach/c29-money.mjs   (or tests/suites/run-suites.mjs --only c29-money)
// It writes to the stand-in and puts Elena back after each size. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54610').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4610').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle29-shots/money');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'elena,invoice,partrow,yourpay,payment').split(','));
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const db = standIn(API);
const C01 = { who: 'c01-rowan', zone: 'Europe/London' };
const C04 = { who: 'c04-joaquin', zone: 'America/Chicago' };
const PERSON = process.env.SWAP === '1' ? { 1280: C04, 390: C01 } : { 1280: C01, 390: C04 };
const ELENA = '5eed0600-0002-4000-8000-000000000006';
const ELENA_ENG = '5eed0600-0004-4000-8000-000000000006';
const HARBOUR = '5eed0600-0003-4000-8000-000000000002';
const AG22 = '5eed0600-0009-4000-8000-000000000016';
const tag = Date.now().toString(36).slice(-4);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => null);
};

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(width) {
  const phone = width < 600;
  const zone = (PERSON[width] || PERSON[1280]).zone;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  const s = await db.session(OWNER);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  // New invoice asks /api/coach-billing straight (financeActions.js's coachBilling); the served build has no /api, so
  // it goes to the stand-in's own run of the server's code (stack.mjs's /standin/v1/billing), as askClient's asks do.
  await ctx.route('**/api/coach-billing', async (route) => {
    const r = await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: route.request().headers().authorization || '' }, body: route.request().postData() || '{}' });
    await route.fulfill({ status: r.status, contentType: 'application/json', body: await r.text() });
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, width) => page.screenshot({ path: join(SHOTS, `${name}-${(PERSON[width] || PERSON[1280]).who}-${width}-r${RUN}.png`), fullPage: false }).catch(() => {});
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const coachPage = async (page, path) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app'); await settle(page, 1200); };
const resetElena = () => db.sql(`update engagements set organisation_id = null, funded_by = null, funding_agreement_id = null, invoicing = null, price_minor = null, currency = null, invoiced_from = null, left_agreement_id = null, left_agreement_on = null where id = '${ELENA_ENG}'`);

for (const width of SIZES) {
  const who = (PERSON[width] || PERSON[1280]).who;
  // ---------------------------------------------------------------- elena
  if (PARTS.has('elena')) {
    await resetElena();
    const { ctx, page } = await pageAs(width);
    await coachPage(page, `/coach/clients/${ELENA}`);
    const edit = page.getByRole('button', { name: /\. Edit the engagement$/ });
    if (!(await edit.first().isVisible().catch(() => false))) await page.getByRole('button', { name: /^Engagement/ }).first().click().catch(() => {});
    await settle(page, 400);
    await edit.first().click();
    await panel(page).waitFor();
    await panel(page).getByRole('radio', { name: 'An organisation' }).click();
    const fundedBy = panel(page).getByRole('combobox', { name: 'Funded by' });
    if (!(await panel(page).locator('[data-line="covered-by"]').count())) {
      await fundedBy.click(); await fundedBy.fill('Harbour');
      await until(async () => (await page.locator('[role=listbox]:visible [role=option]').allInnerTexts()).some((t) => t.startsWith('Harbour Rowing')));
      await page.locator('[role=listbox]:visible [role=option]').filter({ hasText: /^Harbour Rowing/ }).first().click();
    }
    await page.waitForTimeout(500);
    await panel(page).locator('[data-field="invoicing"]').getByRole('radio', { name: 'Billed to the organisation' }).click();
    const price = panel(page).getByRole('textbox', { name: /^Price of a session/ });
    if (await price.count()) await price.first().fill('150');
    const warn = (await panel(page).locator('[data-line="already-covered"]').innerText().catch(() => '')).trim();
    check(`${width} elena: the switch says the agreement already covers her first`, warn === 'Harbour Rowing’s agreement already covers Elena’s sessions.', warn);
    await shot(page, 'elena-switch', width);
    await panel(page).getByRole('button', { name: 'Save my edit' }).click();
    const row = await until(async () => { const [e] = await rest(`engagements?id=eq.${ELENA_ENG}&select=left_agreement_id,left_agreement_on,invoicing,funding_agreement_id`); return e?.left_agreement_id ? e : null; });
    check(`${width} elena: the save records that she left CLARITY-AG-0022 today, and the agreement link is dropped`, row?.left_agreement_id === AG22 && Boolean(row?.left_agreement_on) && row?.funding_agreement_id == null && row?.invoicing === 'organisation', JSON.stringify(row || (await panel(page).locator('.cc-problem').innerText().catch(() => ''))));
    const [ver] = await rest(`agreement_versions?agreement_id=eq.${AG22}&status=eq.signed&select=terms`);
    check(`${width} elena: the signed agreement still names her (never rewritten)`, JSON.stringify(ver?.terms?.team?.people || []).includes(ELENA));
    await coachPage(page, `/coach/organisations/${HARBOUR}`);
    const orgLine = await until(async () => { const t = await page.locator('main, .cc-app').first().innerText(); return /Left CLARITY-AG-0022 on [^,]+, billed per session\./.test(t) ? t.match(/Left CLARITY-AG-0022 on [^,]+, billed per session\./)[0] : null; });
    check(`${width} elena: Harbour Rowing's page says "Left CLARITY-AG-0022 on …, billed per session."`, Boolean(orgLine), orgLine);
    await page.getByText(/Left CLARITY-AG-0022 on/).first().scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, 'elena-org-page', width);
    await coachPage(page, `/coach/agreements/${AG22}`);
    const agLine = (await page.locator('[data-line="left-agreement"]').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    check(`${width} elena: the agreement's page shows the same line under its people`, Boolean(orgLine) && agLine.includes(orgLine) && agLine.startsWith('Elena Vasquez'), agLine);
    await page.locator('[data-line="left-agreement"]').first().scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, 'elena-agreement-page', width);
    // Nothing drafted to Harbour for the sessions the team settled before today (Needs you and her page).
    await coachPage(page, `/coach/clients/${ELENA}`);
    const body = await page.locator('.cc-app').innerText();
    check(`${width} elena: no invoice drafted to Harbour for her sessions before she left`, !/Harbour Rowing[^\n]*£450|£450[^\n]*Harbour/.test(body), body.match(/.{0,80}£\d+.{0,80}/)?.[0]);
    await shot(page, 'elena-client-page', width);
    await ctx.close();
    await resetElena();
  }

  // ---------------------------------------------------------------- invoice
  if (PARTS.has('invoice')) {
    const bayou = `Invented Bayou Rowing ${tag}${width}`;
    await rest('organisations', { method: 'POST', body: { name: bayou, country: 'US' } });
    const { ctx, page } = await pageAs(width);
    await coachPage(page, '/coach/finances/invoices');
    await page.getByRole('button', { name: 'New invoice' }).first().click();
    const dlg = page.getByRole('dialog', { name: 'New invoice' }).last();
    await dlg.waitFor();
    const newName = `Fenwick Lantern Trust ${tag}${width}`;
    await dlg.getByLabel('Who is it for?').fill(newName);
    const add = dlg.locator('[data-option="new-org"]').first();
    await until(async () => (await add.count()) > 0, 4000);
    check(`${width} invoice: Who is it for? offers “Add … as a new organisation”`, (await add.innerText().catch(() => '')).trim() === `Add “${newName}” as a new organisation`, await add.innerText().catch(() => ''));
    await shot(page, 'invoice-new-org-offer', width);
    await add.click();
    await dlg.getByLabel('What is it for?').fill('A leadership workshop day');
    check(`${width} invoice: no "Add a line" to press`, (await dlg.getByRole('button', { name: 'Add a line' }).count()) === 0);
    await dlg.locator('.fin-line').first().getByLabel('Unit price').fill('1200');
    await page.waitForTimeout(200);
    check(`${width} invoice: an empty line is ready at the foot once the first has a price`, (await dlg.locator('.fin-line').count()) === 2);
    await dlg.locator('.fin-line').nth(1).getByLabel('Description').fill('Travel');
    await dlg.locator('.fin-line').nth(1).getByLabel('Unit price').fill('85');
    await page.waitForTimeout(200);
    check(`${width} invoice: and another after the second is typed`, (await dlg.locator('.fin-line').count()) === 3);
    await dlg.locator('.fin-line').nth(2).scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, 'invoice-ready-line', width);
    await dlg.getByRole('button', { name: 'Save as a draft' }).click();
    const org = await until(async () => (await rest(`organisations?name=eq.${encodeURIComponent(newName)}&select=id,currency`))?.[0]);
    const inv = org ? await until(async () => (await rest(`invoices?organisation_id=eq.${org.id}&select=id,status,total_minor,lines`))?.[0]) : null;
    const prof = org ? (await rest(`org_billing_profiles?organisation_id=eq.${org.id}&select=currency`))?.[0] : null;
    check(`${width} invoice: the organisation is made with its billing profile and invoiced, the ready line never sent`, Boolean(org) && prof?.currency === 'GBP' && inv?.status === 'draft' && inv?.total_minor === 128500 && (inv?.lines || []).length === 2, JSON.stringify({ org, prof, inv }));
    // 0014: an organisation with no billing currency, in the US: US dollars suggested, and said.
    await page.getByRole('button', { name: 'New invoice' }).first().click();
    await dlg.waitFor();
    await dlg.getByLabel('Who is it for?').fill(bayou);
    const hit = dlg.getByRole('option').filter({ hasText: bayou }).filter({ hasNotText: 'as a new organisation' }).first();
    await until(async () => (await hit.count()) > 0, 4000);
    await hit.click();
    await page.waitForTimeout(300);
    // NEXT.md 10 Dec 02:22 answer 3 (cycle 32): the currency is said on one line, "Currency: USD · Edit", which
    // replaces 18:22's line under the box ("Suggested from where they are: …").
    const line = (await dlg.locator('[data-line="invoice-currency"]').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    check(`${width} invoice: a US organisation with no billing currency opens in US dollars, said on one line with where it is (B441)`, /^Currency: US dollars \(USD\), as .+ is in .+ · Edit$/.test(line), line);
    await shot(page, 'invoice-currency-suggested', width);
    await page.keyboard.press('Escape');
    await ctx.close();
  }

  // ---------------------------------------------------------------- partrow (the phone's row; at 1280 it shows all anyway)
  if (PARTS.has('partrow')) {
    const [inv] = await rest('invoices?status=eq.sent&settles_to=eq.client&currency=eq.GBP&stripe_number=eq.PRACTICE-0002&select=id,stripe_number,total_minor');
    if (inv) await db.sql(`update invoices set paid_minor = ${Math.round(inv.total_minor / 3)} where id = '${inv.id}'`);
    const { ctx, page } = await pageAs(width);
    await coachPage(page, '/coach/finances/invoices');
    await page.getByLabel('Search invoices').fill('PRACTICE-0002').catch(() => {});
    await page.waitForTimeout(500);
    const row = page.locator('.fin-row').filter({ hasText: 'Part paid' }).first();
    await row.scrollIntoViewIfNeeded().catch(() => {});
    const shown = await row.locator('.fin-row-facts > span:visible').allInnerTexts().catch(() => []);
    check(`${width} partrow: the part-settled row keeps its invoice number, and its amounts`, shown.some((t) => t.includes('PRACTICE-0002')) && shown.some((t) => /^Part paid: /.test(t)), JSON.stringify(shown));
    await shot(page, 'partrow', width);
    await ctx.close();
    if (inv) await db.sql(`update invoices set paid_minor = 0 where id = '${inv.id}'`);
  }

  // ---------------------------------------------------------------- yourpay
  if (PARTS.has('yourpay')) {
    const { ctx, page } = await pageAs(width);
    await coachPage(page, '/coach/finances/cash-flow');
    await page.locator('.fin-row').filter({ hasText: 'Your pay' }).first().click();
    await panel(page).waitFor();
    await panel(page).getByRole('button', { name: /Your salary/ }).first().click();
    await page.waitForTimeout(500);
    const dlg = panel(page);
    const line = (await dlg.locator('[data-line="retired-group"]').innerText().catch(() => '')).trim();
    const group = (await dlg.getByRole('combobox', { name: 'Which group?' }).first().innerText().catch(() => '')).trim();
    check(`${width} yourpay: no group picked, and the reason said`, line === 'Your pay isn’t a group any more. Choose where this goes.' && !/Your pay/.test(group), `${line} | ${group}`);
    await shot(page, 'yourpay', width);
    const [o] = await rest('finance_outgoings?name=eq.Your%20salary&select=group_name');
    check(`${width} yourpay: nothing was moved for the coach`, o?.group_name === 'Your pay', JSON.stringify(o));
    await ctx.close();
  }

  // ---------------------------------------------------------------- payment
  if (PARTS.has('payment')) {
    const { ctx, page } = await pageAs(width);
    await coachPage(page, '/coach/finances/money');
    await page.getByRole('button', { name: 'Add a bank payment' }).first().click();
    const dlg = page.getByRole('dialog', { name: 'Add bank payment' }).last();
    await dlg.waitFor();
    const payer = `Invented Pemberley Books ${tag}${width}`;
    await dlg.getByLabel('Who’s it from?').fill(payer);
    await dlg.getByLabel('Amount').fill('250');
    await dlg.getByRole('button', { name: 'Add payment' }).click();
    const toast = page.locator('.ds-toast').filter({ hasText: 'Payment added' }).first();
    const seen = await until(async () => (await toast.isVisible()) ? toast : null, 6000);
    check(`${width} payment: Add payment closes with "Payment added" and Undo`, Boolean(seen) && (await toast.getByRole('button', { name: /Undo/ }).count()) > 0, await toast.innerText().catch(() => ''));
    await shot(page, 'payment-toast', width);
    const made = await until(async () => (await rest(`payments?payer_name=eq.${encodeURIComponent(payer)}&select=id`))?.[0]);
    await toast.getByRole('button', { name: /Undo/ }).click().catch(() => {});
    const gone = await until(async () => ((await rest(`payments?payer_name=eq.${encodeURIComponent(payer)}&select=id`)) || []).length === 0, 8000);
    check(`${width} payment: Undo takes the payment back`, Boolean(made) && Boolean(gone), JSON.stringify(made));
    await ctx.close();
  }
}

await browser.close();
if (errors.length) console.log(`page errors: ${[...new Set(errors)].slice(0, 5).join(' | ')}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
