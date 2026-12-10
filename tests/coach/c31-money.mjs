// Cycle 31 (money; NEXT.md 9 Dec 23:22), in the browser, on the LOCAL STAND-IN only, at 1280 and 390 (SIZES; PARTS picks
// parts). Alex Morgan's practice (seed part 6) as Dr Rowan Ashby-Kerr (c01, London) at 1280 and Joaquín Hallorann (c04,
// Chicago) at 390 (SWAP=1 the other way round), with invented names.
//   refusal  B371: Send on New invoice with "What is it for?" empty (scrolled to the lines, at the sheet's foot) brings
//            "Type what it's for to carry on." into view and puts the cursor in its box, as Stripe does; the same for
//            Record a one-off cost (its name), Add client (a wrong email) and Book a call (nobody chosen: in view)
//   payer    B377: Nina Price's own one-off (billed to Nina, though she rows for Harbour Rowing) reads "Nina Price" in
//            Finances › Invoices, its panel and the invoice page's Attached file; its switch reads "Pause reminders for
//            Nina", and turning it on keys the pause by Nina, so Harbour Rowing's own invoice stays unpaused
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<API> APP_URL=http://127.0.0.1:<APP> [SIZES=1280,390] [PARTS=…] \
//     node --import ./tests/scores/register.mjs tests/coach/c31-money.mjs   (or tests/suites/run-suites.mjs --only c31-money)
// It writes two invoices to the stand-in and removes them (and any pause it made) after each size. Browsers are muted.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54710').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4710').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle31-shots/money');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'refusal,payer').split(','));
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const db = standIn(API);
const C01 = { who: 'c01-rowan', zone: 'Europe/London' };
const C04 = { who: 'c04-joaquin', zone: 'America/Chicago' };
const PERSON = process.env.SWAP === '1' ? { 1280: C04, 390: C01 } : { 1280: C01, 390: C04 };
const NINA = '5eed0600-0002-4000-8000-000000000008';
const HARBOUR = '5eed0600-0003-4000-8000-000000000002';
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(width) {
  const phone = width < 600;
  const zone = (PERSON[width] || PERSON[1280]).zone;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  const s = await db.session(OWNER);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  // New invoice asks /api/coach-billing straight; the served build has no /api, so it goes to the stand-in's own run of
  // the server's code (stack.mjs's /standin/v1/billing), as c29-money does.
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
// The refusal line is drawn where it can be seen: inside the window, not under the panel's foot, and the topmost thing at
// its middle (nothing covers it).
const seen = (loc) => loc.evaluate((el) => {
  const r = el.getBoundingClientRect();
  const foot = el.closest('.ds-dialog')?.querySelector('.cc-panel-foot, [class*="foot"]')?.getBoundingClientRect();
  const bottom = Math.min(window.innerHeight, foot && foot.top > r.top ? foot.top : window.innerHeight);
  const hit = document.elementFromPoint(r.left + Math.min(20, r.width / 2), r.top + r.height / 2);
  return r.height > 0 && r.top >= 0 && r.bottom <= bottom + 1 && Boolean(hit && (hit === el || el.contains(hit)));
}).catch(() => false);
const focused = (loc) => loc.evaluate((el) => el === document.activeElement).catch(() => false);

for (const width of SIZES) {
  const t = `${width}`;
  // ---------------------------------------------------------------- refusal (B371)
  if (PARTS.has('refusal')) {
    const { ctx, page } = await pageAs(width);
    // New invoice: who it's for and a line, "What is it for?" left empty, the sheet scrolled to its lines, then Send.
    await coachPage(page, '/coach/finances/invoices');
    await page.getByRole('button', { name: 'New invoice' }).first().click();
    await panel(page).waitFor();
    const who = panel(page).getByRole('combobox', { name: 'Who is it for?' });
    await who.click(); await who.pressSequentially('Nina', { delay: 40 });
    await until(async () => (await page.getByRole('option', { name: /^Nina Price/ }).count()) > 0);
    await page.getByRole('option', { name: /^Nina Price/ }).first().click();
    await panel(page).getByLabel('Unit price').first().fill('450');
    await panel(page).locator('.fin-lines').last().evaluate((el) => el.scrollIntoView({ block: 'end' }));
    await page.waitForTimeout(300);
    const whatBox = panel(page).getByLabel('What is it for?');
    check(`${t} refusal: before Send, the "What is it for?" box is out of view (the case B371 is about)`, width >= 600 || !(await seen(whatBox)), 'the box was already in view');
    await panel(page).getByRole('button', { name: 'Send in Stripe' }).click();
    const line = panel(page).locator('.cc-problem[role="alert"]').first();
    await until(async () => (await line.count()) > 0 && seen(line), 3000);
    check(`${t} refusal: New invoice's "Type what it’s for to carry on." is in view after Send`, (await line.innerText().catch(() => '')).startsWith('Type what it’s for') && await seen(line), await line.innerText().catch(() => 'no line'));
    check(`${t} refusal: the cursor is in "What is it for?"`, await until(() => focused(whatBox), 2000), await page.evaluate(() => document.activeElement?.outerHTML?.slice(0, 160)));
    await shot(page, 'b371-new-invoice-refused', width);
    // Typing clears it; then Send goes, as C17 does (the job done end to end).
    const what = `Pre-season testing day ${width}-${RUN}`;
    await whatBox.fill(what);
    check(`${t} refusal: typing clears the line`, (await panel(page).locator('.cc-problem[role="alert"]').count()) === 0);
    await panel(page).getByRole('button', { name: 'Send in Stripe' }).click();
    const toast = await until(async () => (await page.getByText('Sent in Stripe. It shows under Sent and due.').count()) > 0, 15000);
    check(`${t} refusal: once it's filled in, Send sends it ("Sent in Stripe. It shows under Sent and due.")`, Boolean(toast), await panel(page).locator('.cc-problem').allInnerTexts().catch(() => []));
    await shot(page, 'c17-sent-after-refusal', width);
    const sent = await until(async () => (await db.sql(`select status, payer_name, total_minor from public.invoices where profile_id = ${q(NINA)} and lines::text like ${q(`%${what}%`)}`))[0], 8000);
    check(`${t} refusal: the invoice is kept, sent to Nina for £450`, sent?.status === 'sent' && sent?.payer_name === 'Nina Price' && Number(sent?.total_minor) === 45000, JSON.stringify(sent));
    await db.exec(`delete from public.invoices where profile_id = ${q(NINA)} and lines::text like ${q(`%${what}%`)}`).catch(() => {});
    if (await page.locator('.ds-modal--shown').count()) { await page.keyboard.press('Escape'); await settle(page, 400); }

    // Record a one-off cost: an amount, the name left empty, Add cost from the foot.
    await coachPage(page, '/coach/finances');
    const addCost = page.locator('[aria-label="Add a one-off cost"]').first();
    if (await until(async () => (await addCost.count()) > 0, 8000)) {
      await addCost.click();
      await panel(page).waitFor();
      await panel(page).getByLabel('Amount').fill('38.50');
      await panel(page).getByRole('button', { name: 'Add cost' }).click();
      const cl = panel(page).locator('.cc-problem[role="alert"]').first();
      await until(async () => (await cl.count()) > 0, 3000);
      const nameBox = panel(page).getByLabel('What was it for?');
      check(`${t} refusal: Record a one-off cost's "Type what it is to carry on." sits under its box and is in view`, (await cl.innerText().catch(() => '')).startsWith('Type what it is') && await seen(cl)
        && await cl.evaluate((el) => Boolean(el.parentElement?.querySelector('input'))), await cl.innerText().catch(() => 'no line'));
      check(`${t} refusal: the cursor is in "What was it for?"`, await until(() => focused(nameBox), 2000));
      await shot(page, 'b371-one-off-cost-refused', width);
      await page.keyboard.press('Escape'); await settle(page, 400);
    } else check(`${t} refusal: Finances has "Add a one-off cost"`, false);

    // Add client: a name and a wrong email, Add client pressed.
    await coachPage(page, '/coach/clients');
    await page.locator('.ds-addlink[aria-label="Add a client"]').first().click();
    await panel(page).waitFor();
    await panel(page).getByLabel('Name', { exact: true }).fill('Tamsin Okoro-Vale');
    const email = panel(page).getByLabel(/^Email/).first();
    await email.fill('tamsin.okoro-vale@example');
    await panel(page).getByRole('button', { name: 'Add client', exact: true }).click();
    const al = panel(page).locator('.cc-problem[role="alert"]').first();
    await until(async () => (await al.count()) > 0, 3000);
    check(`${t} refusal: Add client's wrong email line is in view`, (await al.innerText().catch(() => '')).startsWith('That email doesn’t look right') && await seen(al), await al.innerText().catch(() => 'no line'));
    check(`${t} refusal: the cursor is in the email box`, await until(() => focused(email), 2000));
    await shot(page, 'b371-add-client-refused', width);
    await page.keyboard.press('Escape'); await settle(page, 400);

    // Book a call with nobody chosen: the line is in view where it was pressed.
    await coachPage(page, '/coach/calendar/book');
    const dlg = page.getByRole('dialog', { name: 'Book a call' });
    if (await until(async () => dlg.isVisible(), 8000)) {
      await dlg.locator('.ds-panel-go').first().click();
      const bl = dlg.locator('.cc-problem[role="alert"]').first();
      await until(async () => (await bl.count()) > 0, 3000);
      check(`${t} refusal: Book a call's "Choose who it’s with" is in view`, (await bl.innerText().catch(() => '')).startsWith('Choose who it’s with') && await seen(bl), await bl.innerText().catch(() => 'no line'));
      await shot(page, 'b371-book-call-refused', width);
    } else check(`${t} refusal: /coach/calendar/book opens Book a call`, false);
    await ctx.close();
  }

  // ---------------------------------------------------------------- payer (B377)
  if (PARTS.has('payer')) {
    const coach = (await db.sql(`select c.id::text as id from public.coaches c join auth.users u on u.id = c.user_id where u.email = ${q(OWNER)}`))[0].id;
    const ninaInv = randomUUID();
    const harbourInv = randomUUID();
    const tag = `${width}${RUN}${Date.now().toString(36).slice(-3)}`;
    const ninaNo = `CLARITY-8${tag.replace(/\D/g, '').slice(0, 4).padEnd(4, '1')}`;
    const harbourNo = `${ninaNo}9`;
    const row = (id, no, settles, name, email, what) => `(${q(id)}, ${q(coach)}, ${q(NINA)}, ${q(HARBOUR)}, 'one_off', 'sent', 'GBP', ${q(JSON.stringify([{ description: what, quantity: 1, unitMinor: 90000 }]))}::jsonb, 90000, 30, ${q(settles)}, ${q(name)}, ${q(email)}, 'Europe/London', ${q(no)}, current_date - 40, current_date - 10, 'https://invoice.stripe.com/i/test_${id.slice(0, 8)}')`;
    await db.exec(`delete from public.invoice_reminder_pauses where coach_id = ${q(coach)} and (profile_id = ${q(NINA)} or organisation_id = ${q(HARBOUR)});
      insert into public.invoices (id, coach_id, profile_id, organisation_id, kind, status, currency, lines, total_minor, terms_days, settles_to, payer_name, payer_email, payer_zone, stripe_number, issued_on, due_on, hosted_url) values
      ${row(ninaInv, ninaNo, 'client', 'Nina Price', 'polish-client-08@example.com', 'Strength testing day, Henley')},
      ${row(harbourInv, harbourNo, 'organisation', 'Harbour Rowing', 'accounts@harbour-rowing.example.com', 'Squad workshop, Henley')}`);
    const { ctx, page } = await pageAs(width);
    try {
      await coachPage(page, '/coach/finances/invoices');
      const listed = page.locator('main').getByText(ninaNo, { exact: false }).first();
      await until(async () => (await listed.count()) > 0, 15000);
      const rowEl = page.locator('main button, main [role="button"], main a').filter({ hasText: ninaNo }).first();
      const rowText = (await rowEl.innerText().catch(() => '')).replace(/\s+/g, ' ');
      check(`${t} payer: the Finances row names Nina Price, not Harbour Rowing`, rowText.includes('Nina Price') && !rowText.includes('Harbour'), rowText);
      await rowEl.scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, 'b377-finances-row', width);
      await rowEl.click();
      await panel(page).waitFor();
      await settle(page, 400);
      const meta = (await panel(page).locator('.fin-meta').first().innerText().catch(() => '')).trim();
      check(`${t} payer: the panel names Nina Price`, meta.startsWith('Nina Price') && !meta.includes('Harbour'), meta);
      const sw = panel(page).getByRole('switch', { name: /^Pause reminders for/ });
      const swName = (await sw.getAttribute('aria-label').catch(() => null)) || (await panel(page).getByText(/^Pause reminders for/).first().innerText().catch(() => ''));
      check(`${t} payer: the switch reads "Pause reminders for Nina"`, /Pause reminders for Nina\b/.test(swName) || (await panel(page).getByText('Pause reminders for Nina', { exact: true }).count()) === 1, swName);
      await shot(page, 'b377-panel', width);
      await (await sw.count() ? sw.first() : panel(page).getByText('Pause reminders for Nina', { exact: true })).click();
      const pause = await until(async () => (await db.sql(`select profile_id::text as p, organisation_id::text as o from public.invoice_reminder_pauses where coach_id = ${q(coach)} and (profile_id = ${q(NINA)} or organisation_id = ${q(HARBOUR)})`))[0], 8000);
      check(`${t} payer: the pause is keyed by Nina, never Harbour Rowing`, pause?.p === NINA && pause?.o == null, JSON.stringify(pause));
      await page.keyboard.press('Escape'); await settle(page, 600);
      // Harbour Rowing's own invoice: its switch is still off.
      const hRow = page.locator('main button, main [role="button"], main a').filter({ hasText: harbourNo }).first();
      if (await until(async () => (await hRow.count()) > 0, 8000)) {
        await hRow.click(); await panel(page).waitFor(); await settle(page, 400);
        const hMeta = (await panel(page).locator('.fin-meta').first().innerText().catch(() => '')).trim();
        const hSw = panel(page).getByRole('switch').first();
        const on = await hSw.getAttribute('aria-checked').catch(() => null);
        check(`${t} payer: Harbour Rowing's own invoice still names Harbour Rowing and stays unpaused`, hMeta.startsWith('Harbour Rowing') && on === 'false', `${hMeta} / ${on}`);
        await shot(page, 'b377-harbour-panel', width);
        await page.keyboard.press('Escape'); await settle(page, 400);
      } else check(`${t} payer: Harbour Rowing's invoice is listed`, false);
      // The invoice page: Attached names Nina's file, and Back goes to Nina.
      await coachPage(page, `/coach/invoices/${ninaInv}`);
      await page.waitForSelector('.cc-money-page h1');
      const attached = (await page.locator('.cc-money-page').getByText(/^Invoice .*\.pdf, one file/).first().innerText().catch(() => '')).trim();
      check(`${t} payer: the invoice page's Attached file is "Invoice …, Nina Price, ….pdf"`, attached.includes('Nina Price') && !attached.includes('Harbour'), attached);
      const back = (await page.locator('.cc-money-page').locator('a, button').first().innerText().catch(() => '')).trim();
      check(`${t} payer: Back goes to Nina Price`, back.includes('Nina Price'), back);
      await shot(page, 'b377-invoice-page', width);
    } finally {
      await ctx.close();
      await db.exec(`delete from public.invoice_reminder_pauses where coach_id = ${q(coach)} and (profile_id = ${q(NINA)} or organisation_id = ${q(HARBOUR)});
        delete from public.invoice_reminders where invoice_id in (${q(ninaInv)}, ${q(harbourInv)});
        delete from public.invoices where id in (${q(ninaInv)}, ${q(harbourInv)})`).catch(() => {});
    }
  }
}

check('nothing in the console', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
