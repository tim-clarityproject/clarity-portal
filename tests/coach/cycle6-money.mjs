// Cycle 6, helper h2-money, in the browser, on the LOCAL STAND-IN only (BUILD-LIST 22a, B55, B89, C5-15; NEXT.md 8 Dec
// 08:35 answers 1, 2 and 6, 04:25 answers 4 and 5 and its small things; Stripe Invoicing is the benchmark). Every money
// job goes through the server's own code (stack.mjs runs api/_routes/coach-billing.js with Stripe and the email stood in;
// its 2-second job settles pending marks as 127's pg_cron job asks /api/billing-settle on Supabase).
// Invented people: Alex Morgan's practice (the owner test coach) with Noor Haddad as the client, or (PERSONA=2) Jordan
// Okafor in New York with Sam Whitfield; Tomás Ortega, funded by Iowa Rowing Association at US$150 a session.
//   A  22a: Mark as settled by cheque, then the tab is closed at once: the server settles it after the 12 seconds; the
//      page opened again says "Settled" once with its day and way, offers Refund and Download the PDF, and never says a
//      bank transfer is matched by Stripe
//   B  22a: Undo inside the 12 seconds leaves it sent, with nothing waiting
//   C  5 and 6: Lower what's owed on an AED invoice nobody has settled: the box shows AED; all of it says void instead,
//      with Void right there (the tell ticked); a lower amount's Take off is the one black button; all of it voids it
//   D  7: a part refund on an open AED invoice says "They’ll owe AED 600 again."; with "Also take it off what’s owed" a
//      refund and a lowering are kept, each with its own Stripe id, and AED 400 is still owed
//   E  B89: Iowa Rowing Association's invoice for Tomás's session is US$150 in dollars, with no hourly rate asked
//   F  B55: opening Today and Needs you asks the server to make nothing
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<API> APP_URL=http://127.0.0.1:<APP> node --import ./tests/scores/register.mjs tests/coach/cycle6-money.mjs
// SIZES=1280,390 (default both). It writes to the stand-in: start it again from its snapshot to run it twice.
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { SENT_FILE } from './billing-standin.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54610';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4610').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle6-shots/h2-money');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const OWNER = 'local-coach-owner@example.com';
const CLIENT = 'local-client@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const PERSONA = process.env.PERSONA === '2' ? { coach: 'Jordan Okafor', client: 'Sam Whitfield', zone: 'America/New_York', tag: '-jordan' }
  : { coach: 'Alex Morgan', client: 'Noor Haddad', zone: 'Europe/London', tag: '' };
const RUN = `${PERSONA.tag}${process.env.RUN_TAG || ''}`;

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`  PASS ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const session = async (email, aal2 = true) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}${aal2 ? '&aal=aal2' : ''}`)).json();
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
const oneOff = async (what, unitMinor, currency = 'GBP') => {
  const made = await asOwner({ kind: 'one_off', profileId: noor.id, whatFor: what, currency, due: 'in_14', lines: [{ description: what, quantity: 1, unitMinor }], send: true });
  if (!made.ok) throw new Error(`one-off not made: ${made.message}`);
  await rest(`invoices?id=eq.${made.invoice.id}`, { method: 'PATCH', body: { issued_on: daysAgo(10) } });
  return made.invoice;
};
const row = async (inv) => (await rest(`invoices?select=*&id=eq.${inv.id}`))?.[0];
const numberOf = (inv) => inv.stripe_number || String(inv.number || '');

// B89's organisation: Iowa Rowing Association, billed at £175 an hour on its billing page, funding Tomás Ortega per
// session at US$150 (his engagement), with one session held last week.
const iowa = (await rest('organisations', { method: 'POST', body: { name: `Iowa Rowing Association${RUN}`, created_by: owner.user.id, billing_contact: 'Dolores Ruiz-Haugen', billing_email: 'accounts@iowarowing.example.org' } }))?.[0];
await rest('org_billing_profiles', { method: 'POST', body: { coach_id: coach.id, organisation_id: iowa.id, legal_name: iowa.name, invoices_email: 'accounts@iowarowing.example.org', hourly_rate_minor: 17500, currency: 'GBP', terms_days: 30 } });
const tomas = (await rest('client_profiles', { method: 'POST', body: { coach_id: coach.id, name: 'Tomás Ortega', email: `tomas${RUN}@example.invalid`, time_zone: 'America/Chicago', organisation_id: iowa.id } }))?.[0];
await rest('engagements', { method: 'POST', body: { coach_id: coach.id, profile_id: tomas.id, kind: 'pay_as_you_go', organisation_id: iowa.id, price_minor: 15000, currency: 'USD', invoicing: 'organisation', status: 'active' } });
const held = new Date(); held.setDate(held.getDate() - 2); held.setUTCHours(16, 0, 0, 0);
await rest('coach_sessions', { method: 'POST', body: { coach_id: coach.id, profile_id: tomas.id, starts_at: held.toISOString(), minutes: 60, outcome: 'held' } });
check('setup: Iowa Rowing Association funds Tomás at US$150 a session, with a session held', Boolean(iowa?.id && tomas?.id));
writeFileSync(SENT_FILE, '[]');

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
let lastPage = null;
async function pageAs(email, width) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: PERSONA.zone });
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
const pageText = (page) => page.locator('.cc-money-page').innerText().catch(() => '');
// Main buttons on screen (the one black button), outside the frame's own menu.
const blackButtons = (page) => page.locator('.cc-money-page .ds-btn--primary:visible');

try {
  for (const width of SIZES) {
    const tag = `${width}`;
    console.log(`\n${tag}px`);

    // ---------------------------------------------------------------- A  Mark as settled, the tab closed at once
    {
      const inv = await oneOff('Coaching session, settled by cheque', 30000);
      const { ctx, page } = await pageAs(OWNER, width);
      await openInvoice(page, inv.id);
      await page.locator('[data-action="mark-settled"]').click();
      // B410 (cycle 33): the check is a panel over the invoice, its own layer with its one black button.
      const box = page.getByRole('dialog').filter({ has: page.locator('[data-check="mark-settled"]') });
      await box.waitFor();
      check(`A ${tag}: the check's Mark as settled is the one black button`, (await box.locator('.ds-btn--primary').count()) === 1 && (await box.locator('[data-action="settle-yes"]').getAttribute('class')).includes('ds-btn--primary'));
      await box.getByRole('radio', { name: 'Cheque' }).click();
      await box.locator('[data-action="settle-yes"]').click();
      const t = await until(async () => { const x = await toastText(page); return /Marked as settled/.test(x) ? x : null; }, 6000);
      check(`A ${tag}: the toast says the day and the way, with Undo`, /Marked as settled: Today, by cheque\./.test(String(t || '')) && /Undo/.test(String(t || '')), t);
      await page.waitForTimeout(500);
      // A toast never covers content: the Settled row, with its day and way, stays clear of it.
      const covered = await page.evaluate(() => {
        const t = document.querySelector('.ds-toast')?.getBoundingClientRect();
        const name = [...document.querySelectorAll('.cc-money-facts *')].find((el) => el.children.length === 0 && (el.textContent || '').trim() === 'Settled');
        const r = name?.closest('.ds-li, [class*="fact"]')?.getBoundingClientRect() || name?.getBoundingClientRect();
        if (!t || !r) return null;
        return !(r.bottom <= t.top || r.top >= t.bottom);
      });
      check(`A ${tag}: the toast doesn't cover the Settled row`, covered === false, String(covered));
      const pending = await until(async () => { const r = await row(inv); return r?.settle_due_at ? r : null; }, 4000);
      check(`A ${tag}: the server keeps the pending mark at once (127)`, Boolean(pending) && pending.status === 'sent' && pending.settle_pending?.method === 'cheque', JSON.stringify([pending?.status, pending?.settle_pending]));
      const words = await pageText(page);
      check(`A ${tag}: the page reads settled at once, "Settled" said once`, (words.match(/\bSettled\b/g) || []).length === 1 && / · Cheque\b/.test(words), words.slice(0, 500)); // B468 (cycle 35)
      check(`A ${tag}: while it waits, no bank-transfer line and no second card of actions`, !/matched to this invoice by Stripe/.test(words) && !/WHAT YOU CAN DO|What you can do/.test(words), words.slice(0, 500));
      await shot(page, `A-pending-${tag}`);
      // The coach closes the tab straight away, inside the 12 seconds.
      await ctx.close();
      const paid = await until(async () => { const r = await row(inv); return r?.status === 'paid' ? r : null; }, 30000);
      check(`A ${tag}: closing the tab inside the 12 seconds still settles it, on the server`, Boolean(paid) && paid.settle_due_at == null, JSON.stringify(await row(inv)));
      const pays = (await rest(`payments?select=*&invoice_id=eq.${inv.id}`)) || [];
      check(`A ${tag}: one payment, by cheque, added by the coach`, pays.length === 1 && pays[0].method === 'cheque' && pays[0].added_by_coach === true, JSON.stringify(pays));
      const again = await pageAs(OWNER, width);
      await openInvoice(again.page, inv.id);
      const after = await until(async () => { const x = await pageText(again.page); return /Refund/.test(x) ? x : null; }, 12000) || await pageText(again.page);
      check(`A ${tag}: "Settled" once, with its day and way`, (after.match(/\bSettled\b/g) || []).length === 1 && /\b\d{1,2} [A-Z][a-z]{2}( \d{4})? · Cheque\b/.test(after), after.slice(0, 600)); // B468 (cycle 35): a date and the way
      check(`A ${tag}: What you can do offers Refund and Download the PDF`, /Refund/.test(after) && /Download the PDF/.test(after), after.slice(0, 600));
      check(`A ${tag}: no bank-transfer line after a cheque`, !/matched to this invoice by Stripe/.test(after));
      check(`A ${tag}: nothing emailed`, sent().filter((m) => String(m.subject || '').includes(numberOf(inv))).length === 0);
      const download = again.page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
      await again.page.locator('[data-action="download-invoice"]').first().click();
      const file = await download;
      check(`A ${tag}: Download the PDF gives the invoice's PDF`, Boolean(file) && /\.pdf$/i.test(file?.suggestedFilename() || ''), file?.suggestedFilename());
      await shot(again.page, `A-settled-${tag}`);
      await again.ctx.close();
    }

    // ---------------------------------------------------------------- B  Undo inside the 12 seconds
    {
      const inv = await oneOff('Coaching session, marked by mistake', 18000);
      const { ctx, page } = await pageAs(OWNER, width);
      await openInvoice(page, inv.id);
      await page.locator('[data-action="mark-settled"]').click();
      await page.getByRole('dialog').locator('[data-action="settle-yes"]').click();
      await until(async () => /Undo/.test(await toastText(page)), 5000);
      await page.locator('.ds-toast').getByRole('button', { name: /Undo/ }).click();
      await page.waitForTimeout(16000);
      const r = await row(inv);
      check(`B ${tag}: Undo inside the 12 seconds leaves it sent, nothing waiting, no payment`, r?.status === 'sent' && r?.settle_due_at == null
        && ((await rest(`payments?select=id&invoice_id=eq.${inv.id}`)) || []).length === 0, JSON.stringify([r?.status, r?.settle_due_at]));
      check(`B ${tag}: Mark as settled is offered again`, await until(async () => (await page.locator('[data-action="mark-settled"]').count()) === 1, 8000));
      await shot(page, `B-undone-${tag}`);
      await ctx.close();
    }

    // ---------------------------------------------------------------- C  Lower what's owed: AED, all of it is a void
    {
      const inv = await oneOff('Coaching sessions in Dubai', 90000, 'AED');
      const { ctx, page } = await pageAs(OWNER, width);
      await openInvoice(page, inv.id);
      await page.locator('.cc-money-page').getByRole('button', { name: /^Lower what’s owed/ }).first().click();
      const box = page.getByLabel('How much should come off?');
      await box.waitFor();
      const cur = await page.locator('.cc-amount-cur').first().innerText().catch(() => '');
      check(`C ${tag}: the amount box shows its currency`, cur.trim() === 'AED', cur);
      const check1 = await page.locator('.cc-money-check').innerText();
      check(`C ${tag}: all of it says void instead, with Void right there`, /That’s all of it, so void the invoice instead\./.test(check1) && (await page.locator('[data-action="void-instead"]').count()) === 1, check1);
      const tick = page.getByRole('checkbox', { name: /they don’t need to settle this/ });
      check(`C ${tag}: "Tell … they don’t need to settle this" is ticked`, (await tick.getAttribute('aria-checked').catch(() => null)) === 'true' || await tick.isChecked().catch(() => false));
      await shot(page, `C-void-instead-${tag}`);
      await box.fill('300');
      const take = page.locator('.cc-money-check').getByRole('button', { name: /^Take off AED/ });
      check(`C ${tag}: a lower amount's Take off is the one black button`, (await take.getAttribute('class')).includes('ds-btn--primary') && (await blackButtons(page).count()) === 1, await take.getAttribute('class'));
      check(`C ${tag}: and the void line goes`, !/That’s all of it/.test(await page.locator('.cc-money-check').innerText()));
      await shot(page, `C-take-off-${tag}`);
      await box.fill('900');
      await page.locator('[data-action="void-instead"]').click();
      const voided = await until(async () => { const r = await row(inv); return r?.status === 'void' ? r : null; }, 12000);
      check(`C ${tag}: Void from the same check voids it`, Boolean(voided));
      check(`C ${tag}: the page says voided`, await until(async () => /voided/i.test(await pageText(page)), 10000));
      await ctx.close();
    }

    // ---------------------------------------------------------------- D  a part refund on an open invoice
    {
      const inv = await oneOff('Coaching block, part settled', 100000, 'AED');
      await rest(`invoices?id=eq.${inv.id}`, { method: 'PATCH', body: { paid_minor: 60000 } });
      await rest('payments', { method: 'POST', body: { invoice_id: inv.id, coach_id: coach.id, amount_minor: 60000, currency: 'AED', stripe_id: `pi_c6_${tag}_${Date.now()}`, method: 'card', added_by_coach: false, paid_at: new Date(Date.now() - 86400000).toISOString() } });
      const { ctx, page } = await pageAs(OWNER, width);
      await openInvoice(page, inv.id);
      await page.locator('.cc-money-page').getByRole('button', { name: /^Refund/ }).first().click();
      const box = page.getByLabel('How much should go back?');
      await box.waitFor();
      await box.fill('600');
      const line = await until(async () => { const x = await page.locator('[data-line="owed-again"]').innerText().catch(() => ''); return x || null; }, 4000);
      check(`D ${tag}: before confirming, one line says what's owed again`, line === 'They’ll owe AED 600 again.', line);
      await page.getByRole('checkbox', { name: 'Also take it off what’s owed' }).click();
      await shot(page, `D-refund-open-${tag}`);
      await page.locator('.cc-money-check').getByRole('button', { name: /^Refund AED/ }).click();
      // Both kept, each with Stripe's id (written a moment after the note itself).
      const notes = await until(async () => {
        const n = (await rest(`credit_notes?select=*&invoice_id=eq.${inv.id}`)) || [];
        return n.length >= 2 && n.find((x) => x.kind === 'lowered')?.stripe_credit_note_id && n.find((x) => x.kind === 'refund')?.stripe_refund_id ? n : null;
      }, 15000) || (await rest(`credit_notes?select=*&invoice_id=eq.${inv.id}`)) || [];
      const refund = notes.find((n) => n.kind === 'refund');
      const lowered = notes.find((n) => n.kind === 'lowered');
      check(`D ${tag}: a refund and a lowering are kept`, Boolean(refund && lowered), JSON.stringify(notes.map((n) => n.kind)));
      check(`D ${tag}: the refund's id and the credit note's id each in its own field (128)`, /^re_/.test(refund?.stripe_refund_id || '') && /^cn_/.test(lowered?.stripe_credit_note_id || ''), JSON.stringify([refund?.stripe_refund_id, lowered?.stripe_credit_note_id]));
      const r = await row(inv);
      check(`D ${tag}: AED 400 is still owed`, Number(r.total_minor) - Number(r.paid_minor) - Number(r.lowered_minor || 0) + Number(r.owed_back_minor || 0) === 40000, JSON.stringify([r.total_minor, r.paid_minor, r.lowered_minor, r.owed_back_minor]));
      const words = await until(async () => { const x = await pageText(page); return /Amount due[\s\S]{0,40}AED\s?400/.test(x) ? x : null; }, 10000) || await pageText(page);
      check(`D ${tag}: the page's Amount due says AED 400`, /Amount due[\s\S]{0,40}AED\s?400/.test(words), words.slice(0, 600));
      await shot(page, `D-refunded-${tag}`);
      await ctx.close();
    }

    // ---------------------------------------------------------------- E  B89: the engagement's price wins
    if (width === SIZES[0]) {
      const { ctx, page } = await pageAs(OWNER, width);
      await page.goto(`${APP}/coach/organisations/${iowa.id}/invoices/new`);
      await page.waitForSelector('.cc-money-page h1');
      await settle(page, 1200);
      const words = await until(async () => { const x = await pageText(page); return /Tomás Ortega/.test(x) ? x : null; }, 12000) || await pageText(page);
      check(`E ${tag}: Tomás's session is listed`, /Coaching session with Tomás Ortega/.test(words), words.slice(0, 600));
      check(`E ${tag}: the total is US$150, never £175`, /Total[\s\S]{0,40}US\$150/.test(words) && !/£175/.test(words), words.slice(0, 800));
      check(`E ${tag}: no hourly rate asked, as the engagement has its price`, !/Hourly rate/.test(words));
      await shot(page, `E-new-invoice-${tag}`);
      await page.getByRole('button', { name: 'Preview and send' }).click();
      const sendButton = page.getByRole('button', { name: new RegExp(`^Send to ${iowa.name}`) });
      await sendButton.waitFor({ timeout: 20000 });
      await settle(page, 800);
      await sendButton.click();
      // Sent once Stripe has numbered it and the PDF is made (the row is a draft for a moment before).
      const made = await until(async () => ((await rest(`invoices?select=*&organisation_id=eq.${iowa.id}&status=eq.sent`)) || [])[0], 30000)
        || ((await rest(`invoices?select=*&organisation_id=eq.${iowa.id}`)) || [])[0];
      check(`E ${tag}: sent in dollars at US$150`, made?.currency === 'USD' && Number(made?.total_minor) === 15000 && made?.status === 'sent', JSON.stringify([made?.currency, made?.total_minor, made?.status]));
      await settle(page, 1200);
      await shot(page, `E-sent-${tag}`);
      await ctx.close();
    }

    // ---------------------------------------------------------------- F  B55: opening a page makes nothing
    {
      const { ctx, page } = await pageAs(OWNER, width);
      const asked = [];
      page.on('request', (q) => { if (q.method() === 'POST' && /\/standin\/v1\/billing|\/api\/coach-billing/.test(q.url())) asked.push(q.postData() || ''); });
      await page.goto(`${APP}/coach`);
      await settle(page, 1500);
      await page.goto(`${APP}/coach/needs-you`);
      await settle(page, 1500);
      check(`F ${tag}: opening Today and Needs you asks the server to make nothing`, asked.length === 0, asked.join(' | ').slice(0, 300));
      await ctx.close();
    }
  }
} catch (e) {
  fail += 1;
  console.log(`  FAIL the walk stopped: ${e.message.split('\n').slice(0, 3).join(' ')}`);
  await lastPage?.screenshot({ path: `${SHOTS}/stopped${RUN}.png`, fullPage: true }).catch(() => {});
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`\ncycle6-money: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
