// The bugs found in cycle 2 (BUILD-LIST.md B10, B13, B14, B17 and B18), each job done in the browser as a person would,
// at 1280 and 390, on the LOCAL STAND-IN only (working rules 1, 5, 6 and 8). Alex Morgan's seeded practice (seed parts 5
// and 6, invented names) and the standing client:
//   B10  Today's reminder row for Chloe Martin's overdue invoice ("Reminder ready for Chloe Martin", drafted by the
//        scheduled job since cycle 6's B55) opens its panel, whose View the invoice opens that invoice's own page (C5-15)
//   B13  Elena Vasquez's coaching billed to Harbour Rowing is drafted as "Invoice ready for Harbour Rowing", its review
//        titled by Harbour Rowing, its lines naming Elena as who was coached
//   B14  a £200 part refund of Samir Patel's one-off shows its refund and credit note after a reload; the refund step
//        never says "card" for a bank transfer; a voided invoice never says its bank transfer is matched
//   B17  Book a call opened from a day suggests times from that day, and Choose my own time opens on it
//   B18  (moot since 8 Dec: no step count) the Life balance review's progress line only moves forward and ends full
// (B15 and B20 are proved by tests/performance/cycle3-bugs.test.mjs.)
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:55100 APP_URL=http://127.0.0.1:4401 node --import ./tests/scores/register.mjs tests/cycle3-bugs/screens.mjs
// It writes to the stand-in: start it again from its snapshot to run it twice. SIZES=1280,390 (default both). Pictures go
// to SHOTS (default /tmp/cycle3-bugs/shots). Prints names and counts only, never a token.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55100';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4401').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || '/tmp/cycle3-bugs/shots';
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const rest = async (method, path, body) => {
  for (let i = 0; i < 4; i += 1) {
    const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 503) { await new Promise((res) => setTimeout(res, 300)); continue; }
    const text = await r.text();
    if (!r.ok) throw new Error(`${method} ${path.split('?')[0]}: ${r.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  }
  throw new Error('the stand-in did not answer');
};
const sessionOf = async (email, aal2 = false) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}${aal2 ? '&aal=aal2' : ''}`)).json();

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`  pass ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, width, { coach = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: 'reduce', timezoneId: 'Europe/London' });
  const s = await sessionOf(email, coach);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 900) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
const textOf = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ');
const waitText = (page, re, ms = 15000) => until(async () => re.test(await textOf(page)), ms);
const dialog = (page) => page.locator('.ds-modal--shown .ds-dialog').last();

const OWNER = 'local-coach-owner@example.com';
const CLIENT = 'local-client@example.com';
const coach = (await rest('GET', 'coaches?select=id,user_id&role=eq.owner&active=eq.true&limit=1'))[0];
const harbour = (await rest('GET', 'organisations?select=id,name&name=eq.Harbour%20Rowing'))[0];
const elena = (await rest('GET', 'client_profiles?select=id,name&name=eq.Elena%20Vasquez'))[0];
const samir = (await rest('GET', 'client_profiles?select=id,name,email&name=eq.Samir%20Patel'))[0];

// B13's set-up, once: Elena's engagement is billed to Harbour Rowing, per session at £450, with two sessions held in
// November (the coach chose this in Edit engagement; nothing is sent).
const eng = (await rest('GET', `engagements?select=id&profile_id=eq.${elena.id}&status=eq.active&limit=1`))[0];
// Cycle 4, B12 (105): switching invoicing on starts it today; the coach has moved Invoiced from back to the start of
// the year (its date picker; tests/coach/b12-invoiced-from.mjs does it in the browser), so every month held is drafted as
// before, and answered the one-time offer.
// C27-ELENA (cycle 29, BUILD-LIST C27-ELENA; NEXT.md 9 Dec 18:22 option b; 176): while Harbour Rowing's team agreement
// (CLARITY-AG-0022) names Elena, its fee settles her sessions and her engagement never bills them too. Edit engagement
// records the day she leaves it when her billing changes (c29-money walks that); here she left it on 1 November, so her
// sessions held since are the organisation's per session, drafted as before.
const AG22 = (await rest('GET', 'agreements?select=id&id=eq.5eed0600-0009-4000-8000-000000000016'))[0]?.id || null;
await rest('PATCH', `engagements?id=eq.${eng.id}`, { organisation_id: harbour.id, invoicing: 'organisation', price_minor: 45000, currency: 'GBP', invoiced_from: '2026-01-01', earlier_invoiced: [],
  ...(AG22 ? { left_agreement_id: AG22, left_agreement_on: '2026-11-01' } : {}) });
const engRow = (await rest('GET', `engagements?select=id,starts_on,kind,sessions_total&id=eq.${eng.id}`))[0];
console.log(`set up: Elena's engagement (${engRow.kind}) billed to Harbour Rowing`);

// B14's invoices: Samir's paid one-offs (one a size), the newest paid by bank transfer through Stripe; and a sent
// one-off with nothing settled to void (one a size).
const samirPaid = await rest('GET', `invoices?select=id,stripe_number,total_minor&profile_id=eq.${samir.id}&status=eq.paid&kind=eq.one_off&agreement_id=is.null&order=stripe_number.desc&limit=2`);
for (const inv of samirPaid) await rest('PATCH', `payments?invoice_id=eq.${inv.id}`, { method: 'customer_balance' });
const toVoid = [];
for (const w of SIZES) {
  toVoid.push((await rest('POST', 'invoices', {
    coach_id: coach.id, profile_id: samir.id, kind: 'one_off', status: 'sent', currency: 'GBP', total_minor: 30000, terms_days: 14, settles_to: 'client', due_on: '2026-12-21',
    payer_name: samir.name, payer_email: samir.email, stripe_invoice_id: `in_standin_c3_${w}_${Math.random().toString(36).slice(2, 8)}`, stripe_customer_id: 'cus_standin_cycle3',
    stripe_number: `PRACTICE-09${String(w).slice(0, 2)}`, sent_at: new Date().toISOString(),
    lines: [{ description: 'Workshop materials', quantity: 1, unit_amount: 30000, amount: 30000, what_for: 'Workshop materials' }],
  }))[0]);
}

try {
  for (const [n, width] of SIZES.entries()) {
    const tag = `${width}`;
    console.log(`\n${tag}px`);
    const { ctx, page } = await pageAs(OWNER, width, { coach: true });

    // ---------------------------------------------------------------- B10
    console.log('B10: View the invoice opens the invoice');
    const overdue = (await rest('GET', `invoices?select=id,stripe_number&coach_id=eq.${coach.id}&status=eq.sent&stripe_number=eq.PRACTICE-0036`))[0];
    // C5-15 (cycle 6): the scheduled reminders job drafts the owed reminder (B55: a page never does), so Today lists it
    // as Needs you's "Reminder ready for Chloe Martin · PRACTICE-0036, £1,746.66, N days overdue"; its panel's View the
    // invoice opens that invoice's own page, as B10 asked.
    if (n === 0) {
      const owner = await sessionOf(OWNER, true);
      const job = await (await fetch(`${API}/standin/v1/scheduled`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify({ reminders: true }) })).json();
      check('the scheduled job drafted the owed reminders', job?.ok === true && Number(job.reminders) >= 1, JSON.stringify({ ok: job?.ok, reminders: job?.reminders }));
    }
    await page.goto(`${APP}/coach`);
    await settle(page);
    check(`${tag}: Today lists Chloe's reminder, ready, with her invoice overdue`, await waitText(page, /Reminder ready for Chloe Martin[\s\S]{0,40}PRACTICE-0036, £1,746\.66, \d+ days overdue/), (await textOf(page)).slice(0, 400));
    check(`${tag}: and not twice (never also in Who needs attention)`, !/An invoice for £1,746\.66 is \d+ days overdue\./.test(await textOf(page)));
    await shot(page, `b10-today-${tag}`);
    await page.getByText('Reminder ready for Chloe Martin', { exact: false }).first().click();
    await settle(page, 600);
    const view = page.locator('[data-action="view-invoice"]').first();
    check(`${tag}: the reminder's panel offers View the invoice`, await until(async () => view.isVisible().catch(() => false)));
    await shot(page, `b10-reminder-${tag}`);
    await view.click();
    check(`${tag}: it opens /coach/invoices/<that invoice>`, await until(async () => page.url().endsWith(`/coach/invoices/${overdue.id}`)), page.url());
    // The reminder's panel names the invoice too, so wait for the invoice's own page (its Mark as settled) first.
    const ownPage = await until(async () => (await page.locator('.cc-money-page [data-action="mark-settled"]').count()) > 0, 15000);
    check(`${tag}: the invoice's own page, with its number and Mark as settled`, ownPage && /PRACTICE-0036/.test(await page.locator('.cc-money-page').innerText()));
    check(`${tag}: never the client's history search`, !/results? for|Search Chloe/.test(await textOf(page)));
    await shot(page, `b10-invoice-${tag}`);

    // ---------------------------------------------------------------- B13
    console.log('B13: a draft billed to Harbour Rowing is Harbour Rowing\'s');
    await page.goto(`${APP}/coach/needs-you`);
    await settle(page);
    // The first item is chosen when the page opens, and where its detail stacks above the list its row isn't repeated
    // (CLAUDE.md, Polish 1 Stage E UI tester's fixes: "the chosen row not repeated where the detail stacks above it"):
    // Harbour Rowing's draft, drafted first, is then shown as its detail, titled by the organisation.
    const harbourShown = await waitText(page, /Invoice ready for Harbour Rowing|Harbour Rowing’s invoice/i);
    const chosenHarbour = await page.locator('.cc-money-chosen').filter({ hasText: 'Invoice ready for Harbour Rowing' }).count() > 0
      || /Harbour Rowing’s invoice/i.test(await page.locator('.cc-money-needs-detail').innerText().catch(() => ''));
    check(`${tag}: Needs you holds "Invoice ready for Harbour Rowing"`, harbourShown && (chosenHarbour || await page.locator('text=Invoice ready for Harbour Rowing >> visible=true').count() > 0), (await textOf(page)).slice(0, 400));
    check(`${tag}: and never "Invoice ready for Elena Vasquez"`, !/Invoice ready for Elena Vasquez/.test(await textOf(page)));
    if (!chosenHarbour) await page.locator('text=Invoice ready for Harbour Rowing >> visible=true').first().click();
    await settle(page, 700);
    const review = await until(async () => { const t = await textOf(page); return /Harbour Rowing’s invoice/i.test(t) ? t : null; });
    check(`${tag}: the review is titled by Harbour Rowing`, Boolean(review), (await textOf(page)).slice(0, 400));
    check(`${tag}: its lines name Elena as who was coached`, /Elena Vasquez: Coaching session/.test(review || ''));
    check(`${tag}: Elena never sees the money`, /Elena never sees the money\./.test(review || ''));
    await shot(page, `b13-review-${tag}`);

    // ---------------------------------------------------------------- B14
    console.log('B14: a part refund shows after a reload, in the right words');
    const paid = samirPaid[n];
    if (!paid) { check(`${tag}: Samir has a paid one-off to refund`, false); } else {
      await page.goto(`${APP}/coach/invoices/${paid.id}`);
      await settle(page);
      await waitText(page, new RegExp(paid.stripe_number));
      await page.getByRole('button', { name: /^Refund/ }).first().click();
      await settle(page, 400);
      const words = await textOf(page);
      check(`${tag}: the amount's choice has its question shown`, /How much should go back\?/.test(words));
      check(`${tag}: a bank transfer's refund goes back to their bank, never "card"`, /paid by bank transfer, so Stripe sends it back to their bank/.test(words) && !/to their card/.test(words), words.slice(0, 500));
      // Cycle 4, B25a: one amount box, filled with all of it; a lower amount is a part refund.
      await page.getByLabel('How much should go back?').fill('200');
      await shot(page, `b14-refund-check-${tag}`);
      await page.getByRole('button', { name: 'Refund £200', exact: true }).click();
      const kept = await until(async () => (await rest('GET', `credit_notes?select=id,number,amount_minor&invoice_id=eq.${paid.id}`)).find((c) => c.amount_minor === 20000));
      check(`${tag}: the refund kept its credit note`, Boolean(kept));
      await page.reload();
      await settle(page, 1200);
      const after = await until(async () => { const t = await textOf(page); return /Refunded £200/.test(t) ? t : null; });
      check(`${tag}: after a reload the page shows "Refunded £200"`, Boolean(after), (await textOf(page)).slice(0, 500));
      // Read again: the credit note takes Stripe's own number a moment after it's kept (the portal's first).
      const keptNow = kept ? (await rest('GET', `credit_notes?select=id,number&id=eq.${kept.id}`))[0] : null;
      check(`${tag}: and its credit note`, keptNow && new RegExp(`Credit note ${keptNow.number}`).test(after || ''), keptNow?.number);
      check(`${tag}: titled part refunded`, /Invoice part refunded/i.test(after || ''));
      check(`${tag}: a settled invoice says nothing about matching a transfer`, !/bank transfer is matched/.test(after || ''));
      await shot(page, `b14-after-reload-${tag}`);
    }
    // Void a sent one-off: afterwards nothing says its bank transfer is matched.
    const v = toVoid[n];
    await page.goto(`${APP}/coach/invoices/${v.id}`);
    await settle(page);
    // Cycle 6 (NEXT.md 8 Dec 08:35): a client's invoice offers card and bank transfer, so it never says a transfer is
    // matched; only an invoice due by bank transfer (an organisation's) does (tests/coach/cycle6-money.mjs).
    await waitText(page, /Mark as settled/);
    check(`${tag}: a client's sent invoice says nothing about matching a transfer`, !/bank transfer is matched/.test(await textOf(page)));
    await page.getByRole('button', { name: /^Void this invoice/ }).first().click();
    await settle(page, 300);
    await page.getByRole('button', { name: 'Void this invoice', exact: true }).last().click();
    const voided = await until(async () => (await rest('GET', `invoices?select=status,voided_at&id=eq.${v.id}`))[0]?.status === 'void');
    check(`${tag}: Void voided it`, Boolean(voided));
    await page.reload();
    await settle(page, 1200);
    await waitText(page, /Voided|Invoice voided/);
    check(`${tag}: a voided invoice never says its bank transfer is matched`, !/bank transfer is matched/.test(await textOf(page)), (await textOf(page)).slice(0, 400));
    await shot(page, `b14-voided-${tag}`);

    // ---------------------------------------------------------------- B17
    console.log('B17: Book a call from a day');
    const DAY = '2026-12-22';
    await page.goto(`${APP}/coach/calendar/book?day=${DAY}`);
    await settle(page);
    const box = dialog(page).getByRole('combobox', { name: /^Who is it with/ }).first();
    await box.click(); await settle(page, 300);
    await page.getByRole('option', { name: 'Elena Vasquez', exact: true }).click();
    await settle(page, 600);
    const labels = await dialog(page).locator('.ds-answer:not(.ds-answer--box)').allInnerTexts();
    const days = labels.map((l) => Number((/\b(\d{1,2}) (Dec|Jan)\b/.exec(l) || [])[1] ? `${/Jan/.test(l) ? 100 : 0}` : NaN) + Number((/\b(\d{1,2}) (Dec|Jan)\b/.exec(l) || [])[1]));
    check(`${tag}: suggestions start on Tue 22 Dec or later`, labels.length > 0 && days.every((d) => d >= 22), labels.slice(0, 3).join(' | '));
    // The first free time on or after the opened day (22 Dec may have no free hour for Elena's zone): never weeks later.
    check(`${tag}: the first suggestion is within two days of Tue 22 Dec`, days.length > 0 && days[0] >= 22 && days[0] <= 24, labels[0]);
    await shot(page, `b17-suggested-${tag}`);
    // Cycle 6: the month under the suggestions opens on the day's own month (Choose my own time is gone: the month is always there).
    await dialog(page).locator('.cc-book-own[data-known="true"]').waitFor({ timeout: 15000 });
    check(`${tag}: the month to pick a day opens on December 2026`, /^December 2026\./.test((await dialog(page).locator('.cc-book-own .ds-freemonth-title').getAttribute('aria-label')) || ''), (await dialog(page).locator('.cc-book-own').innerText()).slice(0, 200));
    await shot(page, `b17-own-time-${tag}`);
    await ctx.close();

    // ---------------------------------------------------------------- B18
    // B18 is moot since NEXT.md 8 Dec 00:00, item 3 (00:35, answer 6): no step count is drawn. What's held now: the
    // progress line only moves forward through the review and is full on the last screen, whichever questions show.
    console.log('B18: the Life balance review\'s progress line only moves forward and ends full');
    const c = await pageAs(CLIENT, width);
    await c.page.goto(`${APP}/life-balance-review/check-in`);
    await settle(c.page);
    const lineNow = async () => Number(await c.page.locator('.ds-tool-prog[role=progressbar]').first().getAttribute('aria-valuenow').catch(() => null));
    const seen = [];
    let counters = 0;
    for (let k = 0; k < 30; k += 1) {
      const q = await c.page.locator('h2').first().innerText().catch(() => '');
      const w = await lineNow();
      if (!Number.isFinite(w)) break;
      seen.push(w);
      if (/^(step|question) \d+ of \d+/im.test(await c.page.locator('.ds-tool-bar').first().innerText().catch(() => ''))) counters += 1;
      if (w === 100) break;
      const choice = c.page.locator('.ds-answer, [role=radio]').filter({ hasText: /^(Fair)$/ }).first();
      if (await choice.count()) { await choice.click(); await c.page.waitForTimeout(600); continue; }
      const row = c.page.locator('.ds-answer, [role=radio], [role=option]').first();
      if (/going best|matters most/.test(q) && await row.count()) { await row.click(); await c.page.waitForTimeout(600); continue; }
      if (/What will you do first/.test(q)) { await c.page.locator('textarea').first().fill('Book a long walk on Saturday morning'); }
      if (k === 0 || seen.length === 13) await shot(c.page, `b18-step-${seen.length}-${tag}`);
      // Type an answer on the area questions, so they count as seen; Next moves on (no Skip beside it any more).
      const ta = c.page.locator('textarea').first();
      if (await ta.count() && !(await ta.inputValue().catch(() => 'x'))) await ta.fill('A steady routine');
      await c.page.getByRole('button', { name: /^(Next|Save my review)$/ }).first().click();
      await c.page.waitForTimeout(500);
    }
    check(`${tag}: it went through the questions`, seen.length >= 10, seen.join(','));
    check(`${tag}: no step count is drawn`, counters === 0, String(counters));
    check(`${tag}: the progress line only moves forward`, seen.every((x, i) => i === 0 || x >= seen[i - 1]), seen.join(','));
    check(`${tag}: the last screen's line is full`, seen[seen.length - 1] === 100, seen.join(','));
    check(`${tag}: the area to lift's questions were asked`, seen.length >= 12, String(seen.length));
    await shot(c.page, `b18-last-${tag}`);
    await c.ctx.close();
  }
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\ncycle3-bugs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
