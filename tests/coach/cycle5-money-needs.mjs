// Cycle 5, helper h4, in the browser, on the LOCAL STAND-IN only (BUILD-LIST.md rows 22a, 22b and DE; NEXT.md 7 Dec
// 21:25 items 5 and 6; the sweep's B35; Stripe Invoicing is the benchmark). Every job goes through the server's own code
// (stack.mjs runs api/_routes/coach-billing.js with Stripe and the email stood in, tests/coach/billing-standin.mjs).
// Invented people: Alex Morgan's practice (the owner test coach), with Noor Haddad as the client.
//   A 1280  22a: a sent invoice's Mark as settled opens one check: the day (Today to start with) on the date picker, an
//           earlier day picked, Cheque picked; Mark as settled shows it settled at once with Undo; Undo leaves it sent in
//           the database (Stripe never asked). Again with Cash and today: after the Undo's time it's paid, the payment
//           kept as cash on the day picked, and nothing emailed. Steps counted against Stripe's (open, pick, confirm).
//   B 390   22a at a phone's width: Bank transfer by default, an earlier day, the page then reads "by bank transfer".
//   C 390   22b: an agreement's sent invoice offers Void; the check asks "What happens to its sessions?"; Void with
//           nothing picked is refused under it; "Let them go": voided and waived, its session still invoiced.
//   D 1280  22b: a one-off drawn from a session: "Invoice them again later": voided, the session released.
//   E 1280  DE: an engagement's draft: Edit shows "Set by the engagement" in place of its price and currency; its words,
//           what it's for, a new line and a note change; the agreed price stays, the total grows, the note is kept.
//   F 390   DE: a signed schedule's draft offers Skip this invoice (no Delete draft); skipped: void and waived.
//   G 1280  DE: an engagement's draft with a session: Delete draft frees the session.
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only cycle5-money-needs --api-port <API> --app-port <APP>
// It writes to the snapshot; start the stand-in again to rerun.
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { SENT_FILE } from './billing-standin.mjs';
import { SETTLE_UNDO_MS } from '../../src/lib/billing/settleByHand.js';
import { parseDbTimestamp } from '../../src/lib/dateFormatter.js';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54640';
const APP = (process.env.APP_URL || 'http://localhost:4740').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle5-shots/h4-money-needs');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
mkdirSync(SHOTS, { recursive: true });
writeFileSync(SENT_FILE, '[]');
const OWNER = 'local-coach-owner@example.com';
const CLIENT = 'local-client@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
// PERSONA=2: the same jobs as another invented coach, Jordan Okafor, working from New York, whose client is Sam
// Whitfield (a second run-through, working rule 13); the default is Alex Morgan with Noor Haddad in London.
const PERSONA = process.env.PERSONA === '2' ? { coach: 'Jordan Okafor', client: 'Sam Whitfield', zone: 'America/New_York', tag: '-jordan' }
  : { coach: 'Alex Morgan', client: 'Noor Haddad', zone: 'Europe/London', tag: '' };
const RUN = `${PERSONA.tag}${process.env.RUN_TAG || ''}`;

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`  PASS ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => null);
};
const sent = () => (existsSync(SENT_FILE) ? JSON.parse(readFileSync(SENT_FILE, 'utf8')) : []);
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return dayKey(d); };

// ---------------------------------------------------------------- the situation, through the server's own code
const owner = await session(OWNER);
const coach = (await rest(`coaches?select=id,user_id&user_id=eq.${owner.user.id}`))[0];
const noor = (await rest(`client_profiles?select=*&email=eq.${encodeURIComponent(CLIENT)}`))[0];
await rest(`client_profiles?id=eq.${noor.id}`, { method: 'PATCH', body: { name: PERSONA.client, time_zone: PERSONA.zone } });
await rest(`coaches?id=eq.${coach.id}`, { method: 'PATCH', body: { full_name: PERSONA.coach, display_first_name: PERSONA.coach.split(' ')[0] } });
const asOwner = async (body) => (await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify(body) })).json();
const oneOff = async (what, unitMinor, send = true) => {
  const made = await asOwner({ kind: 'one_off', profileId: noor.id, whatFor: what, currency: 'GBP', due: 'in_14', lines: [{ description: what, quantity: 1, unitMinor }], send });
  if (!made.ok) throw new Error(`one-off not made: ${made.message}`);
  return made.invoice;
};
const patch = async (inv, body) => (await rest(`invoices?id=eq.${inv.id}`, { method: 'PATCH', body }))?.[0];
const row = async (inv) => (await rest(`invoices?select=*&id=eq.${inv.id}`))?.[0];
const numberOf = (inv) => inv.stripe_number || String(inv.number || '');

// An agreement and an engagement of Alex's to hang invoices on; a held session of Noor's.
const agreement = (await rest(`agreements?select=id,profile_id&coach_id=eq.${coach.id}&status=eq.signed&limit=1`))?.[0]
  || (await rest(`agreements?select=id,profile_id&coach_id=eq.${coach.id}&limit=1`))?.[0];
const engagement = (await rest(`engagements?select=id,profile_id&profile_id=eq.${noor.id}&limit=1`))?.[0]
  || (await rest('engagements?select=id,profile_id&limit=1'))?.[0];
// Sessions no invoice holds yet (065's one live invoice each), so this walk's own sources never clash with the seed's.
const freeSessions = await (async () => {
  const all = (await rest(`coach_sessions?select=id&coach_id=eq.${coach.id}&order=starts_at&limit=80`)) || [];
  const held = new Set(((await rest('invoice_sources?select=session_id,released_at&released_at=is.null')) || []).map((s) => s.session_id));
  return all.filter((s) => !held.has(s.id));
})();
const sessionOf = async (n) => freeSessions[n] || null;
check('setup: an agreement, an engagement and sessions to use', Boolean(agreement?.id && engagement?.id && (await sessionOf(0))?.id), JSON.stringify([agreement, engagement]));

const toSettle = await oneOff('Coaching session, settled by cheque', 30000);
await patch(toSettle, { issued_on: daysAgo(10) });
const toSettlePhone = await oneOff('Coaching session, settled by transfer', 18000);
await patch(toSettlePhone, { issued_on: daysAgo(6) });
const agreed = await oneOff('Coaching, instalment 7 of 12', 50000);
await patch(agreed, { agreement_id: agreement.id, kind: 'instalment', instalment_n: 20 + Math.floor(Math.random() * 15) });
const s1 = await sessionOf(0);
await rest('invoice_sources', { method: 'POST', body: { coach_id: coach.id, invoice_id: agreed.id, session_id: s1.id, minutes: 60 } });
const drawn = await oneOff('Coaching session, 1 December', 15000);
const s2 = await sessionOf(1);
await rest('invoice_sources', { method: 'POST', body: { coach_id: coach.id, invoice_id: drawn.id, session_id: s2.id, minutes: 60 } });
const engDraft = await oneOff('December coaching', 15000, false);
await patch(engDraft, { engagement_id: engagement.id, lines: [{ description: 'Coaching session', quantity: 2, unit_amount: 15000, amount: 30000, what_for: 'December coaching' }], total_minor: 30000 });
const schedDraft = await oneOff('Coaching, instalment 8 of 12', 50000, false);
await patch(schedDraft, { agreement_id: agreement.id, kind: 'instalment', instalment_n: 40 + Math.floor(Math.random() * 15) });
const delDraft = await oneOff('Coaching session, 3 December', 15000, false);
await patch(delDraft, { engagement_id: engagement.id });
const s3 = await sessionOf(2);
await rest('invoice_sources', { method: 'POST', body: { coach_id: coach.id, invoice_id: delDraft.id, session_id: s3.id, minutes: 60 } });
check('setup: the agreement’s invoice and the schedule’s draft are on the agreement (065: instalments 1 to 60)', (await row(agreed))?.agreement_id === agreement.id && (await row(schedDraft))?.instalment_n != null);
check('setup: invoices sent and drafts made', [toSettle, toSettlePhone, agreed, drawn].every((i) => i?.status === 'sent') && [engDraft, schedDraft, delDraft].every((i) => i?.status === 'draft'));
writeFileSync(SENT_FILE, '[]');

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
let lastPage = null;
async function pageAs(email, { width = 1280, height = 900 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: PERSONA.zone });
  const s = await session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  lastPage = page;
  return { ctx, page };
}
const settle = (page, ms = 800) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}${RUN}.png`, fullPage: true });
const openInvoice = async (page, id) => { await page.goto(`${APP}/coach/invoices/${id}`); await page.waitForSelector('.cc-money-page h1'); await settle(page); };
const toastText = (page) => page.locator('.ds-toast').first().innerText().catch(() => '');
// The date picker: open it and pick a day by its label ("4 December 2026").
const pickDay = async (page, label, key) => {
  await page.getByRole('button', { name: new RegExp(label) }).first().click();
  const d = new Date(`${key}T12:00:00`);
  const name = `${d.getDate()} ${d.toLocaleString('en-GB', { month: 'long' })} ${d.getFullYear()}`;
  const grid = page.locator('.ds-cal-grid').last();
  await grid.waitFor();
  await page.waitForTimeout(300);
  if ((await grid.getByRole('button', { name: new RegExp(`^${name}`) }).count()) === 0) await page.getByRole('button', { name: 'Previous month' }).last().click();
  await grid.getByRole('button', { name: new RegExp(`^${name}`) }).first().click();
};

try {
  // ---------------------------------------------------------------- A  22a at 1280: the check, Undo, then settled
  {
    const { ctx, page } = await pageAs(OWNER);
    await openInvoice(page, toSettle.id);
    let steps = 0;
    await page.locator('[data-action="mark-settled"]').click(); steps += 1;
    // B410 (cycle 33; NEXT.md 10 Dec 10:22 answer 4): the check is a panel over the invoice, as Stripe's "Mark invoice as paid".
    const box = page.getByRole('dialog').filter({ has: page.locator('[data-check="mark-settled"]') });
    await box.waitFor();
    const words = await box.innerText();
    check('A the check names the invoice and its amount', new RegExp(`Mark ${numberOf(toSettle)} as settled`, 'i').test(words) && words.includes('This marks the £300 still owed as settled.'), words);
    check('A the day starts as Today, on the date picker', /When was it settled\?[\s\S]*Today/.test(words) && (await box.locator('input[type="date"], input[type="text"][name*="date"]').count()) === 0, words);
    check('A the four ways, Bank transfer chosen to start', ['Bank transfer', 'Cash', 'Cheque', 'Other'].every((w) => words.includes(w))
      && (await box.getByRole('radio', { name: 'Bank transfer' }).getAttribute('aria-checked')) === 'true');
    // B410 (cycle 33; NEXT.md 10 Dec 10:22 answer 4): the panel is its own layer, with its one main button.
    const opener = page.locator('[data-action="mark-settled"]');
    check('A the panel has one main button, its own Mark as settled (one action, once)', (await opener.getAttribute('aria-haspopup')) === 'dialog'
      && (await box.locator('.ds-btn--primary').count()) === 1 && (await box.locator('[data-action="settle-yes"]').count()) === 1);
    await shot(page, 'A-check-1280');
    const earlier = daysAgo(4);
    await pickDay(page, 'When was it settled', earlier); steps += 1;
    await box.getByRole('radio', { name: 'Cheque' }).click(); steps += 1;
    await box.locator('[data-action="settle-yes"]').click(); steps += 1;
    const t = await until(async () => { const x = await toastText(page); return /Marked as settled/.test(x) ? x : null; }, 5000);
    check('A the toast says the day and the way, with Undo', /^Marked as settled: \w{3} \d{1,2} \w{3}, by cheque\./.test(String(t || '')) && /Undo/.test(String(t || '')), t);
    check('A the page reads settled at once', /Settled/.test(await page.locator('.cc-money-page').innerText()) && (await page.locator('[data-action="mark-settled"]').count()) === 0);
    await shot(page, 'A-settled-with-undo-1280');
    // B458 (cycle 34): the Undo is held to the real state, not a fixed 14 s. The mark's moment is the server's
    // (invoices.settle_due_at, 127); Undo clears it, and a row with no moment is never settled (billing-settle.js reads
    // only rows with one). So: wait for the row's moment to clear and Mark as settled to come back, then wait out the
    // moment the server would have settled it (the row's own, or SETTLE_UNDO_MS from the press when Undo beat the mark
    // to the server), and only then read it.
    const marked = await row(toSettle);
    const undoAt = Date.now();
    await page.locator('.ds-toast').getByRole('button', { name: /Undo/ }).click();
    const dueAt = marked?.settle_due_at ? parseDbTimestamp(marked.settle_due_at).getTime() : undoAt + SETTLE_UNDO_MS;
    const cleared = await until(async () => { const r = await row(toSettle); return r && !r.settle_due_at && !r.settle_pending ? r : null; }, SETTLE_UNDO_MS + 8000);
    check('A Undo: the mark taken back on the server (no settle moment left)', Boolean(cleared), JSON.stringify(await row(toSettle)));
    const offered = await until(async () => (await page.locator('[data-action="mark-settled"]').count()) === 1, 10000);
    check('A Undo: Mark as settled is offered again', offered);
    const left = Math.min(dueAt + 1500 - Date.now(), SETTLE_UNDO_MS + 3000); // never past the Undo's whole time
    if (left > 0) await page.waitForTimeout(left);
    const after = await row(toSettle);
    check('A Undo: still sent in the database after the Undo’s time, Stripe never asked', after?.status === 'sent' && !after?.paid_at, JSON.stringify([after?.status, after?.paid_at]));
    check('A four steps from the invoice page (Stripe: Mark as paid, pick the day, pick the way, confirm)', steps === 4, String(steps));
    // Again, this time left to go.
    await page.locator('[data-action="mark-settled"]').click();
    await pickDay(page, 'When was it settled', earlier);
    await box.getByRole('radio', { name: 'Cheque' }).click();
    await box.locator('[data-action="settle-yes"]').click();
    const paid = await until(async () => { const r = await row(toSettle); return r?.status === 'paid' ? r : null; }, 20000);
    check('A without Undo, settled in the database after the Undo’s time', Boolean(paid), JSON.stringify(await row(toSettle)));
    const [pay] = (await rest(`payments?select=*&invoice_id=eq.${toSettle.id}`)) || [];
    check('A the payment is kept as a cheque, added by the coach', pay?.method === 'cheque' && pay?.added_by_coach === true, JSON.stringify(pay));
    check('A on the day picked', String(pay?.paid_at || '').startsWith(earlier), pay?.paid_at);
    // The page refreshes from the server's copy quietly; it is waited for, as a coach would see it arrive.
    const page2 = await until(async () => { const x = await page.locator('.cc-money-page').innerText(); return /Settled[\s\S]*by cheque/.test(x) ? x : null; }, 15000)
      || await page.locator('.cc-money-page').innerText();
    check('A the page reads the day and "· Cheque"', /Settled[\s\S]*\d{1,2} [A-Z][a-z]{2}( \d{4})? · Cheque/.test(page2), page2.slice(0, 600)); // B468 (cycle 35)
    check('A nothing was emailed', sent().length === 0, JSON.stringify(sent().map((m) => m.subject)));
    await shot(page, 'A-settled-1280');
    await ctx.close();
  }

  // ---------------------------------------------------------------- B  22a at 390
  {
    const { ctx, page } = await pageAs(OWNER, { width: 390, height: 844 });
    await openInvoice(page, toSettlePhone.id);
    await page.locator('[data-action="mark-settled"]').click();
    const box = page.getByRole('dialog').filter({ has: page.locator('[data-check="mark-settled"]') });
    await box.waitFor();
    await pickDay(page, 'When was it settled', daysAgo(2));
    await shot(page, 'B-check-390');
    await box.locator('[data-action="settle-yes"]').click();
    const paid = await until(async () => { const r = await row(toSettlePhone); return r?.status === 'paid' ? r : null; }, 20000);
    const [pay] = (await rest(`payments?select=*&invoice_id=eq.${toSettlePhone.id}`)) || [];
    check('B 390: settled by bank transfer (the way to start with) on the day picked', Boolean(paid) && pay?.method === 'bank_transfer' && String(pay?.paid_at || '').startsWith(daysAgo(2)), JSON.stringify(pay));
    await settle(page, 1500);
    check('B 390: the page reads "· Bank transfer"', / · Bank transfer/.test(await page.locator('.cc-money-page').innerText())); // B468 (cycle 35)
    const wide = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    check('B 390: nothing runs off the side', wide);
    await shot(page, 'B-settled-390');
    await ctx.close();
  }

  // ---------------------------------------------------------------- C  22b at 390: an agreement's invoice, let go
  {
    const { ctx, page } = await pageAs(OWNER, { width: 390, height: 844 });
    await openInvoice(page, agreed.id);
    const voidRow = page.locator('.cc-money-page').getByRole('button', { name: /^Void this invoice/ }).first();
    check('C an agreement’s sent invoice offers Void', (await voidRow.count()) > 0, (await page.locator('.cc-money-page').innerText()).slice(0, 500));
    await voidRow.click();
    const box = page.locator('.cc-money-check');
    check('C the check asks what happens to its sessions', /What happens to its sessions\?/.test(await box.innerText()) && (await box.getByRole('radio', { name: 'Invoice them again later' }).count()) === 1 && (await box.getByRole('radio', { name: 'Let them go' }).count()) === 1, await box.innerText());
    await box.getByRole('button', { name: 'Void this invoice' }).click();
    check('C Void with nothing picked is refused under it', /Choose what happens to its sessions to carry on\./.test(await box.innerText()));
    check('C …and nothing changed', (await row(agreed))?.status === 'sent');
    await box.getByRole('radio', { name: 'Let them go' }).click();
    check('C the line under says what that means', /They won’t be invoiced again\./.test(await box.innerText()));
    await shot(page, 'C-void-agreement-390');
    await box.getByRole('button', { name: 'Void this invoice' }).click();
    const v = await until(async () => { const r = await row(agreed); return r?.status === 'void' ? r : null; }, 12000);
    check('C voided and waived (the schedule never drafts it again)', Boolean(v?.waived_at), JSON.stringify([v?.status, v?.waived_at]));
    const [src] = (await rest(`invoice_sources?select=*&invoice_id=eq.${agreed.id}`)) || [];
    check('C its session stays invoiced', src && !src.released_at, JSON.stringify(src));
    check('C the void email went to Noor', sent().some((m) => /is cancelled/.test(m.subject || '') && m.to === CLIENT), JSON.stringify(sent().map((m) => m.subject)));
    await shot(page, 'C-voided-390');
    await ctx.close();
  }

  // ---------------------------------------------------------------- D  22b at 1280: one drawn from a session, again later
  {
    const { ctx, page } = await pageAs(OWNER);
    await openInvoice(page, drawn.id);
    await page.locator('.cc-money-page').getByRole('button', { name: /^Void this invoice/ }).first().click();
    const box = page.locator('.cc-money-check');
    await box.getByRole('radio', { name: 'Invoice them again later' }).click();
    check('D the line under says they go on the next invoice', /They’ll be on the next invoice drafted for them\./.test(await box.innerText()));
    await box.getByRole('checkbox').first().uncheck().catch(() => {});
    await box.getByRole('button', { name: 'Void this invoice' }).click();
    const v = await until(async () => { const r = await row(drawn); return r?.status === 'void' ? r : null; }, 12000);
    check('D voided, not waived', Boolean(v) && !v.waived_at, JSON.stringify([v?.status, v?.waived_at]));
    const [src] = (await rest(`invoice_sources?select=*&invoice_id=eq.${drawn.id}`)) || [];
    check('D its session is released for the next invoice', Boolean(src?.released_at), JSON.stringify(src));
    await shot(page, 'D-voided-again-1280');
    await ctx.close();
  }

  // ---------------------------------------------------------------- E  DE at 1280: Edit an engagement's draft
  {
    const { ctx, page } = await pageAs(OWNER);
    await openInvoice(page, engDraft.id);
    await page.locator('.cc-money-page').getByRole('button', { name: /^Edit/ }).first().click();
    const panel = page.getByRole('dialog').last();
    await panel.waitFor();
    // The form fills in once the panel has opened, so the words are waited for. Cycle 29 (invoicing 0035; NEXT.md 9 Dec
    // 18:22 answer 5, "there's always one empty line ready at the foot, as Stripe does") puts one Unit price box on the
    // ready line, so the agreed line's own price box is what must be missing: one box in all, the ready line's.
    await panel.getByText('Set by the engagement').first().waitFor({ timeout: 8000 }).catch(() => {});
    const text = await panel.innerText();
    check('E the agreed line shows "Set by the engagement", with no price box', /Set by the engagement/.test(text) && (await panel.getByLabel('Unit price').count()) === 1, text.slice(0, 500));
    check('E the currency is shown, not a drop-down', (await panel.locator('[data-field="invoice-currency"]').count()) === 0);
    await panel.getByLabel('What is it for?').fill('December coaching, two sessions');
    await panel.getByLabel('Description').first().fill('Coaching session, December');
    // Cycle 29 (invoicing 0035): an empty line is always ready at the foot, so the next line is typed straight in.
    check('E an empty line is ready at the foot, and no "Add a line"', (await panel.getByRole('button', { name: 'Add a line' }).count()) === 0);
    // The ready line is the second Description (the agreed line's has no price box). Typing in it adds a new ready line
    // under it, so the price is the first Unit price box, never "last", which by then is the new ready line's (driver
    // fix, cycle 32: the price went into the new line and the typed one was refused for having none).
    await panel.getByLabel('Description').nth(1).fill('Room hire');
    await panel.getByLabel('Unit price').first().fill('40');
    await panel.getByLabel('Note on the invoice').fill('With thanks, Alex.');
    await shot(page, 'E-edit-locked-1280');
    await panel.locator('[data-action="save-draft-edit"]').click();
    const r = await until(async () => { const x = await row(engDraft); return x?.note ? x : null; }, 12000);
    check('E the agreed price stays: 2 × £150', r?.lines?.[0]?.unit_amount === 15000 && r?.lines?.[0]?.quantity === 2, JSON.stringify(r?.lines));
    check('E the words changed and the new line is there', r?.lines?.[0]?.description === 'Coaching session, December' && r?.lines?.[1]?.description === 'Room hire', JSON.stringify(r?.lines));
    check('E the total is £340', Number(r?.total_minor) === 34000, r?.total_minor);
    check('E the note is kept', r?.note === 'With thanks, Alex.', r?.note);
    await settle(page, 1200);
    check('E the draft page shows the note', /With thanks, Alex\./.test(await page.locator('.cc-money-page').innerText()));
    await shot(page, 'E-edited-1280');
    await ctx.close();
  }

  // ---------------------------------------------------------------- F  DE at 390: Skip this invoice
  {
    const { ctx, page } = await pageAs(OWNER, { width: 390, height: 844 });
    await openInvoice(page, schedDraft.id);
    const acts = await page.locator('.cc-money-page').innerText();
    check('F a schedule’s draft offers Skip this invoice and Edit, never Delete draft', /Skip this invoice/.test(acts) && /Edit/.test(acts) && !/Delete draft/.test(acts), acts.slice(0, 500));
    await page.locator('.cc-money-page').getByRole('button', { name: /^Skip this invoice/ }).first().click();
    await shot(page, 'F-skip-check-390');
    await page.locator('[data-action="skip-draft-yes"]').click();
    const r = await until(async () => { const x = await row(schedDraft); return x?.status === 'void' ? x : null; }, 12000);
    check('F skipped: void and waived', Boolean(r?.waived_at), JSON.stringify([r?.status, r?.waived_at]));
    await page.waitForURL(/\/coach\/finances\/invoices/, { timeout: 10000 }).catch(() => {});
    check('F back on Invoices, where it isn’t listed', !(await page.locator('main').innerText()).includes('instalment 8 of 12'));
    await ctx.close();
  }

  // ---------------------------------------------------------------- G  DE at 1280: Delete draft frees its session
  {
    const { ctx, page } = await pageAs(OWNER);
    await openInvoice(page, delDraft.id);
    await page.locator('.cc-money-page').getByRole('button', { name: /^Delete draft/ }).first().click();
    check('G the check says its sessions can go on another invoice', /its sessions can go on another invoice/.test(await page.locator('.cc-money-page').innerText()));
    await page.locator('[data-action="delete-draft-yes"]').click();
    const gone = await until(async () => ((await rest(`invoices?select=id&id=eq.${delDraft.id}`)) || []).length === 0, 12000);
    check('G the draft is gone', gone);
    const srcs = (await rest(`invoice_sources?select=*&session_id=eq.${s3.id}`)) || [];
    check('G its session is free (no invoice holds it)', srcs.filter((x) => !x.released_at).length === 0, JSON.stringify(srcs));
    await ctx.close();
  }
} catch (e) {
  fail += 1;
  console.log(`  FAIL the walk stopped: ${e.message.split('\n').slice(0, 3).join(' ')}`);
  await lastPage?.screenshot({ path: `${SHOTS}/stopped${RUN}.png`, fullPage: true }).catch(() => {});
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`\ncycle5-money-needs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
