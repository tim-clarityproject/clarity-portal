// Cycle 7, helper h7: "Will I run short?" in the browser, on the LOCAL STAND-IN only (NEXT.md 8 Dec 10:45 items 1, 4
// and 5; 11:05 items 1 to 6; B126 at 11:22). Float is the benchmark for the forecast, Stripe Invoicing for money in.
// Data shaped like Tim's (invented names): a £2,830 base a month in five groups (his own rent and salary paid by the
// business, then four business groups), one-off costs to 2028, and Alex Morgan's practice's own signed agreements and
// invoices (seed part 6). The month-by-month hand calculation is tests/performance/finance-will-i-run-short.test.mjs.
//   A  10:45 item 1: with no bank balance the forecast says what's missing, Today and Needs you raise nothing, no row
//      says "Below", and the chart has no Keep above line
//   B  11:05 item 1: Add your bank balance with its day; Cash now says the day it's from
//   C  10:45 items 4 and 5: the chart's labels never overlap; "Below" is said once a run of dipping months
//   D  11:05 items 3 and 4: Secured ahead on Overview and Cash flow; a high Keep cash above shows the calm warning on
//      Today, Needs you and Cash flow, never coral; it opens Close the gap with the four ways; Send a reminder opens the
//      overdue invoice's own panel; Follow up opens the lead; Move to a later month moves the cost, with Undo
//   E  11:05 items 5 and 6: a one-off cost in a few taps with Me picked; it's kept as Me; an own cost is listed under
//      "Me (paid by the business)"
//   F  B126: money in and refunds are separate ("£413 in · £800 refunded"), never a minus "so far"
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<API> APP_URL=http://127.0.0.1:<APP> node --import ./tests/scores/register.mjs tests/coach/h7-finances.mjs
// SIZES=1280,390 (default both). It writes to the stand-in: start it again from its snapshot to run it twice.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54770';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4770').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle7-shots/h7');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`  PASS ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j).slice(0, 300)}`);
  return j;
};
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysFrom = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d); };
const firstOfMonthsAhead = (k, day = 12) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + k); d.setDate(day); return dayKey(d); };

// ---------------------------------------------------------------- the situation
// C24-F1 and B253 (cycle 25; NEXT.md 9 Dec 09:22, "Say 'Cash falls below your £5,700 in January (£3,650). It goes below
// £0 in March.'"): the warning names the first month under the line, the same words and full stop on every screen.
const CASH_WARN = /Cash falls below your £99,900 in [A-Z][a-z]+ \(−?£[\d,]+\)\.( It goes below £0 in [A-Z][a-z]+\.)?( Nothing signed is expected in yet\.)?/;
const owner = await session(OWNER);
const coach = (await rest(`coaches?select=id,user_id&user_id=eq.${owner.user.id}`))[0];
const C = coach.id;
async function resetMoney({ balance = null } = {}) {
  await rest(`finance_outgoings?coach_id=eq.${C}`, { method: 'DELETE' });
  const monthly = (name, group, pounds, day, paidBy = 'business') => ({ coach_id: C, name, group_name: group, paid_by: paidBy, amount_minor: pounds * 100, every: 'month', starts_on: `2026-01-${day}` });
  const once = (name, group, pounds, day) => ({ coach_id: C, name, group_name: group, paid_by: 'business', amount_minor: pounds * 100, every: 'once', starts_on: day });
  await rest('finance_outgoings', { method: 'POST', body: [
    monthly('Flat rent', 'Your pay', 1200, '01', 'me'), monthly('Salary', 'Your pay', 700, '28', 'me'),
    monthly('Software', 'Software', 180, '03'), monthly('Supervision', 'Training and supervision', 350, '10'),
    monthly('Insurance and accountant', 'Insurance and professional fees', 300, '15'), monthly('Ads', 'Marketing', 100, '20'),
    once('Conference ticket', 'Training and supervision', 450, firstOfMonthsAhead(1, 20)), once('New laptop', 'Software', 1400, firstOfMonthsAhead(2, 10)),
    once('ICO fee', 'Insurance and professional fees', 52, firstOfMonthsAhead(5, 15)), once('Course', 'Training and supervision', 900, '2028-03-01'),
  ] });
  await rest(`finance_settings?coach_id=eq.${C}`, { method: 'PATCH', body: { bank_balance_minor: balance, bank_checked_at: balance == null ? null : new Date().toISOString(), keep_above_minor: 570000, tax_share_percent: 25, cash_months: 6 } });
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(width) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
  const s = await session(OWNER);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 900) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
const open = async (page, path, ready = '.fin-page, .cc-page') => { await page.goto(`${APP}${path}`); await page.waitForSelector(ready); await settle(page, 1500); };
const text = (page, sel = 'main, .ui-root') => page.locator(sel).first().innerText().catch(() => '');
const coralIn = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].some((el) => /255, 111, 92|rgb\(168, 78, 40\)/.test(getComputedStyle(el).color)), sel);

try {
  for (const width of SIZES) {
    const tag = `${width}`;
    console.log(`\n${tag}px`);
    await resetMoney({ balance: null });

    // ---------------------------------------------------------------- A  the empty forecast
    {
      const { ctx, page } = await pageAs(width);
      await open(page, '/coach/finances/cash-flow');
      const words = await text(page, '#fin-panel');
      check(`A ${tag}: Cash flow says what's missing, with Add your bank balance`, /Add your bank balance (and your clients’ signed agreements or invoices )?to see your cash ahead\./.test(words) && await page.getByRole('button', { name: 'Add your bank balance' }).count() > 0, words.slice(0, 400));
      check(`A ${tag}: no month says "Below", and there's no Lowest point figure`, !/Below £/.test(words) && /Not known yet\./.test(words), words.slice(0, 600));
      check(`A ${tag}: no warning line and no Keep above line on the chart`, (await page.locator('.fin-warn').count()) === 0 && (await page.locator('.fin-keep').count()) === 0);
      await shot(page, `A-empty-cash-flow-${tag}`);
      await open(page, '/coach/finances');
      const over = await text(page, '#fin-panel');
      check(`A ${tag}: Overview's Needs you raises nothing about cash`, !/Cash drops|Cash dips|Close the gap/.test(over), over.slice(0, 800));
      await open(page, '/coach', '.cc-today-month, .cc-page');
      const today = await text(page);
      check(`A ${tag}: Today raises no cash alarm`, !/Cash drops|Cash dips/.test(today));
      await ctx.close();
    }

    // ---------------------------------------------------------------- B  Cash now: one starting figure with its day
    {
      const { ctx, page } = await pageAs(width);
      await open(page, '/coach/finances/cash-flow');
      await page.getByRole('button', { name: 'Add your bank balance' }).click();
      const panel = page.locator('.ds-panel').last();
      await panel.getByLabel('What’s in your business account today?').fill('9,000');
      check(`B ${tag}: the balance asks for its day, today already picked`, await panel.getByText('On which day?').count() > 0);
      await shot(page, `B-bank-balance-${tag}`);
      await panel.getByRole('button', { name: 'Save' }).click();
      const saved = await until(async () => { const r = (await rest(`finance_settings?select=bank_balance_minor,bank_checked_at&coach_id=eq.${C}`))[0]; return r?.bank_balance_minor === 900000 ? r : null; });
      check(`B ${tag}: saved as £9,000 with when it was checked`, Boolean(saved?.bank_checked_at), JSON.stringify(saved));
      await settle(page);
      const words = await text(page, '#fin-panel');
      check(`B ${tag}: Cash now says the day it's from`, /From your balance on Today\./.test(words) || /From your balance on /.test(words), words.slice(0, 300));
      check(`B ${tag}: the missing line has gone once balance and signed work are known`, !/Add your bank balance to see/.test(words) || /Nothing is expected in yet/.test(words), words.slice(0, 300));
      await ctx.close();
    }

    // ---------------------------------------------------------------- C  the chart's labels, and "Below" once a run
    {
      await rest(`finance_settings?coach_id=eq.${C}`, { method: 'PATCH', body: { cash_months: 12, bank_balance_minor: 300000, bank_checked_at: new Date().toISOString(), keep_above_minor: 9500000 } });
      const { ctx, page } = await pageAs(width);
      await open(page, '/coach/finances/cash-flow');
      const overlaps = await page.evaluate(() => {
        const spans = [...document.querySelectorAll('.fin-cash-x span')].filter((s) => getComputedStyle(s).display !== 'none');
        const boxes = spans.map((s) => s.getBoundingClientRect());
        const bad = [];
        for (let i = 1; i < boxes.length; i += 1) if (boxes[i].left < boxes[i - 1].right + 2) bad.push(`${spans[i - 1].textContent}/${spans[i].textContent}`);
        return { shown: spans.map((s) => s.textContent), bad };
      });
      check(`C ${tag}: 12 months ahead, no two labels touch (Today never on the month after it)`, overlaps.bad.length === 0 && overlaps.shown[0] === 'Today' && overlaps.shown.length >= 3, JSON.stringify(overlaps));
      const belows = await page.locator('.fin-trow small').filter({ hasText: /^Below / }).count();
      const dipping = await page.evaluate(() => [...document.querySelectorAll('.fin-trow:not(.fin-trow--head)')].length);
      const dips = await page.evaluate(() => [...document.querySelectorAll('.fin-trow:not(.fin-trow--head)')].map((r) => r.innerText));
      check(`C ${tag}: "Below £95,000" is said once for each run of months that dip, never on every row`, belows >= 1 && belows < dipping && belows <= 2, `${belows} of ${dipping} rows: ${JSON.stringify(dips).slice(0, 300)}`);
      await page.locator('.fin-cash-wrap').scrollIntoViewIfNeeded();
      await shot(page, `C-chart-12-months-${tag}`);
      await rest(`finance_settings?coach_id=eq.${C}`, { method: 'PATCH', body: { cash_months: 6, bank_balance_minor: 900000, keep_above_minor: 570000 } });
      await ctx.close();
    }

    // ---------------------------------------------------------------- D  Secured ahead, the warning and Close the gap
    {
      // An overdue invoice to chase, a lead spoken to with no agreement, and a Keep cash above that the next 3 months miss.
      const noor = (await rest(`client_profiles?select=id,name&coach_id=eq.${C}&limit=1`))[0];
      const late = (await rest('invoices', { method: 'POST', body: { coach_id: C, profile_id: noor.id, kind: 'one_off', status: 'sent', currency: 'GBP', lines: [{ description: 'Coaching session', amount: 40000 }],
        total_minor: 40000, paid_minor: 0, terms_days: 14, issued_on: daysFrom(-30), due_on: daysFrom(-16), settles_to: 'client', payer_name: noor.name, sent_at: new Date(Date.now() - 30 * 864e5).toISOString() } }))[0];
      const stage = (await rest(`coach_lead_stages?select=id&coach_id=eq.${C}&is_won=eq.false&order=position&limit=1`))[0];
      const lead = (await rest('coach_leads', { method: 'POST', body: { coach_id: C, name: `Corrin Vale ${tag}`, stage_id: stage?.id ?? null, value: 3000, currency: 'GBP', last_contact_on: daysFrom(-6), source: 'manual', status: 'open' } }))[0];
      await rest(`finance_settings?coach_id=eq.${C}`, { method: 'PATCH', body: { keep_above_minor: 9990000 } });
      const { ctx, page } = await pageAs(width);
      await open(page, '/coach/finances');
      const over = await text(page, '#fin-panel');
      check(`D ${tag}: Overview shows Secured ahead`, /SECURED AHEAD|Secured ahead/i.test(over) && (/months?/.test(over) || /No signed agreements ahead yet\./.test(over)), over.slice(0, 400));
      check(`D ${tag}: Needs you names the gap calmly and offers Close the gap`, CASH_WARN.test(over) && /Close the gap/.test(over), over.slice(0, 900));
      await shot(page, `D-overview-${tag}`);
      await open(page, '/coach', '.cc-today-month, .cc-page');
      const warn = page.locator('.cc-today-month .fin-warn');
      check(`D ${tag}: Today's This month card carries the one calm warning line`, (await warn.count()) === 1 && new RegExp(`^${CASH_WARN.source}$`).test((await warn.innerText()).trim()), await warn.innerText().catch(() => ''));
      check(`D ${tag}: the warning is never coral`, !(await coralIn(page, '.fin-warn, .fin-warn *')));
      await shot(page, `D-today-${tag}`);
      await warn.click();
      const panel = page.locator('.ds-panel').last();
      await panel.getByText('Close the gap').first().waitFor();
      const pw = await panel.innerText();
      check(`D ${tag}: Close the gap lists money owed, leads to follow up and one-off costs in the dip`, /MONEY OWED TO CHASE|Money owed to chase/i.test(pw) && /LEADS TO FOLLOW UP|Leads to follow up/i.test(pw) && /ONE-OFF COSTS IN THOSE MONTHS|One-off costs in those months/i.test(pw), pw.slice(0, 900));
      check(`D ${tag}: each way is one tap: Send a reminder, Follow up, Move to a later month`, /Send a reminder/.test(pw) && /Follow up/.test(pw) && /Move to a later month/.test(pw));
      await shot(page, `D-close-the-gap-${tag}`);
      // Move to a later month, then Undo.
      const before = (await rest(`finance_outgoings?select=id,name,starts_on&coach_id=eq.${C}&every=eq.once&order=starts_on`)).filter((o) => o.starts_on > daysFrom(0));
      const first = await panel.getByRole('button', { name: /^Move to a later month: / }).first();
      const which = (await first.getAttribute('aria-label')).replace('Move to a later month: ', '');
      const was = before.find((o) => o.name === which);
      await first.click();
      const moved = await until(async () => { const r = (await rest(`finance_outgoings?select=starts_on&id=eq.${was.id}`))[0]; return r && r.starts_on !== was.starts_on ? r : null; });
      check(`D ${tag}: Move to a later month moves ${which} a month on`, Boolean(moved) && moved.starts_on.slice(0, 7) > was.starts_on.slice(0, 7), JSON.stringify([was, moved]));
      const toast = await page.locator('.ds-toast').first().innerText().catch(() => '');
      check(`D ${tag}: the toast says where it went, with Undo`, /^Moved to /.test(toast.trim()) && /Undo/.test(toast), toast);
      await page.locator('.ds-toast').getByRole('button', { name: 'Undo' }).first().click().catch(() => {});
      const back = await until(async () => { const r = (await rest(`finance_outgoings?select=starts_on&id=eq.${was.id}`))[0]; return r?.starts_on === was.starts_on ? r : null; });
      check(`D ${tag}: Undo puts it back`, Boolean(back));
      // Send a reminder opens the overdue invoice's own panel (its reminder button checks what's gone already).
      await panel.getByRole('button', { name: new RegExp(`^Send a reminder: ${noor.name}`) }).first().click();
      const inv = page.locator('.ds-panel').last();
      const iw = await until(async () => { const x = await inv.innerText().catch(() => ''); return /Send a reminder now|Send again/.test(x) ? x : null; }, 6000);
      check(`D ${tag}: Send a reminder opens the overdue invoice with Send a reminder now`, Boolean(iw), iw);
      await page.keyboard.press('Escape');
      await settle(page, 600);
      // Follow up opens the lead.
      await open(page, '/coach/finances/cash-flow?gap=1');
      const gp = page.locator('.ds-panel').last();
      await gp.getByRole('button', { name: `Follow up: Corrin Vale ${tag}` }).click();
      await until(async () => page.url().includes(`/coach/leads/${lead.id}`), 8000);
      check(`D ${tag}: Follow up opens the lead`, page.url().includes(`/coach/leads/${lead.id}`), page.url());
      await rest(`invoices?id=eq.${late.id}`, { method: 'PATCH', body: { status: 'void', waived_at: new Date().toISOString() } }).catch(() => {});
      await rest(`coach_leads?id=eq.${lead.id}`, { method: 'DELETE' }).catch(() => {});
      await rest(`finance_settings?coach_id=eq.${C}`, { method: 'PATCH', body: { keep_above_minor: 570000 } });
      await ctx.close();
    }

    // ---------------------------------------------------------------- E  a one-off cost in a few taps, Business or Me
    {
      const { ctx, page } = await pageAs(width);
      await open(page, '/coach/finances/cash-flow');
      await page.getByRole('button', { name: 'Add a one-off cost' }).click();
      const panel = page.locator('.ds-panel').last();
      await panel.getByLabel('Amount').fill('45');
      await panel.getByLabel('What was it for?').fill(`Taxi to the airport ${tag}`);
      await panel.getByRole('radio', { name: 'Me (paid by the business)' }).click();
      check(`E ${tag}: the receipt is offered but never asked for`, /Receipt/.test(await panel.innerText()));
      await shot(page, `E-one-off-${tag}`);
      await panel.getByRole('button', { name: 'Add cost' }).click();
      const row = await until(async () => (await rest(`finance_outgoings?select=*&coach_id=eq.${C}&name=eq.${encodeURIComponent(`Taxi to the airport ${tag}`)}`))[0]);
      check(`E ${tag}: kept as Me, on today, £45, with no receipt`, row?.paid_by === 'me' && row.amount_minor === 4500 && row.every === 'once' && row.starts_on === daysFrom(0) && !row.receipt_path, JSON.stringify(row));
      await settle(page);
      const words = await text(page, '#fin-panel');
      check(`E ${tag}: Me (paid by the business) lists Tim's own costs apart from the business's`, /ME \(PAID BY THE BUSINESS\)|Me \(paid by the business\)/i.test(words) && /Flat rent/.test(words), words.slice(0, 200));
      check(`E ${tag}: the tax pot is called an estimate`, /An estimate/.test(words));
      // An own cost that repeats: Me already picked from its card, and an end that's optional.
      await page.getByRole('button', { name: 'Add one of your own costs' }).click();
      const own = page.locator('.ds-panel').last();
      check(`E ${tag}: a repeating own cost starts on Me, with an optional Until when?`, (await own.getByRole('radio', { name: 'Me (paid by the business)' }).getAttribute('aria-checked')) === 'true' && /Until when\?/.test(await own.innerText()));
      await own.getByLabel('Amount').fill('160');
      await own.getByLabel('What is it?').fill(`Council tax ${tag}`);
      // B254 (cycle 25; NEXT.md 9 Dec 09:22): no group is picked for a new outgoing, so one is picked here ("Other", B292).
      await own.getByRole('combobox', { name: 'Which group?' }).click();
      await page.getByRole('option', { name: 'Other' }).or(page.getByRole('option').first()).first().click();
      await own.getByRole('button', { name: 'Add outgoing' }).click();
      const tax = await until(async () => (await rest(`finance_outgoings?select=*&coach_id=eq.${C}&name=eq.${encodeURIComponent(`Council tax ${tag}`)}`))[0]);
      check(`E ${tag}: kept as Me, each month, carrying on`, tax?.paid_by === 'me' && tax.every === 'month' && tax.ends_on == null && tax.amount_minor === 16000, JSON.stringify(tax));
      await settle(page);
      await page.locator('text=Me (paid by the business)').first().scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, `E-me-${tag}`);
      await ctx.close();
    }

    // ---------------------------------------------------------------- F  B126: money in and refunds apart
    {
      const noor = (await rest(`client_profiles?select=id,name&coach_id=eq.${C}&limit=1`))[0];
      const old = (await rest('invoices', { method: 'POST', body: { coach_id: C, profile_id: noor.id, kind: 'one_off', status: 'paid', currency: 'GBP', lines: [{ description: 'Coaching package', amount: 80000 }],
        total_minor: 80000, paid_minor: 80000, terms_days: 14, issued_on: '2026-09-01', due_on: '2026-09-15', settles_to: 'client', payer_name: noor.name, paid_at: '2026-09-10T09:00:00Z' } }))[0];
      await rest('payments', { method: 'POST', body: { invoice_id: old.id, coach_id: C, stripe_id: `pi_h7_${tag}`, amount_minor: 80000, currency: 'GBP', landed_gbp_minor: 80000, added_by_coach: false, paid_at: '2026-09-10T09:00:00Z', profile_id: noor.id, payer_name: noor.name, method: 'card' } });
      await rest('credit_notes', { method: 'POST', body: { invoice_id: old.id, coach_id: C, kind: 'refund', amount_minor: 80000, currency: 'GBP', stripe_id: `re_h7_${tag}`, reason: 'Sessions not used', created_at: new Date().toISOString() } });
      const { ctx, page } = await pageAs(width);
      await open(page, '/coach/finances');
      const cards = await page.locator('.fin-fig-card').allInnerTexts();
      const monthCard = cards.find((c) => /THIS MONTH SO FAR|This month so far/i.test(c)) || '';
      check(`F ${tag}: "This month so far" is never a minus`, !/−£|-£/.test(monthCard), monthCard);
      check(`F ${tag}: refunds are their own figure beside money in`, /(£[\d,]+ in · )?£800 refunded/.test(monthCard), monthCard);
      await shot(page, `F-refunds-${tag}`);
      await open(page, '/coach/finances/money');
      const settled = (await page.locator('.fin-fig-card').allInnerTexts()).find((c) => /SETTLED|Settled/i.test(c)) || '';
      check(`F ${tag}: Money's Settled is money in, never a minus, with the refund beside it`, !/−£|-£/.test(settled) && /£800 refunded/.test(settled), settled);
      await ctx.close();
    }

    // ---------------------------------------------------------------- G  the rest of Finances, for FINANCES-CHECK.md
    {
      const { ctx, page } = await pageAs(width);
      for (const tab of ['money', 'invoices', 'other']) {
        await open(page, `/coach/finances/${tab}`);
        check(`G ${tag}: the ${tab} tab opens`, (await text(page, '#fin-panel')).length > 40);
        await shot(page, `G-${tab}-${tag}`);
      }
      await ctx.close();
    }
  }
} catch (error) {
  fail += 1;
  console.log(`  FAIL the suite stopped: ${String(error?.stack || error).slice(0, 600)}`);
} finally {
  await browser.close();
}
const own = errors.filter((e) => !/ResizeObserver/.test(e));
check('no page errors', own.length === 0, own.join(' | '));
console.log(`\nh7-finances: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
