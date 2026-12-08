// Cycle 4, B12 and B26, in the browser, on the LOCAL STAND-IN only. The job done the way the coach does it, on Tim's
// situations with invented names:
//   A  (1280) Samir, a per-session client with sessions held every two weeks since February and Stripe invoices
//      imported to the end of September. Edit engagement, Per session, Save my edit: the engagement says "Invoiced
//      from" today; nothing held before today is drafted (no "Invoice ready for Samir" in Needs you); the one-time
//      offer lists only the sessions after Stripe's period, none ticked, with "Samir has settled £… since February, from
//      Stripe."; two ticked and "Invoice 2 sessions": exactly those two are ready to invoice, the offer gone.
//   B  (1280) Invoiced from moved with the date picker (never typed) to the 1st of this month: kept on the engagement.
//   C  (390) Harbour Rowing Club, billing an organisation for its client, £9,000 imported from Stripe up to ten days
//      ago. Edit engagement, Billed to the organisation: Invoiced from today; the offer lists only the sessions after
//      Stripe's period with "… has settled £9,000 since February, from Stripe."; nothing ticked, "Don't invoice these":
//      no draft, no offer, nothing to invoice; no sideways scroll. Its client's engagement is a set number of sessions
//      (20, every 4 weeks), whose price is a session's: since 131 ongoing coaching billed to an organisation is priced
//      by the month, and a month is never offered session by session (C2).
//   C2 (cycle 6, h12; 131 meets B12, 1280) an ongoing client of Harbour Rowing Club since February, a session's price
//      from before 131: Edit engagement, Billed to the organisation asks the Monthly price (the session's price never
//      carried over as a month's); £250 a month, Save my edit: Invoiced from today, no session offer, and only this
//      month is drafted (never one a month back to February).
//   H  (B26, 1280 and 390) the seeded Harbour Rowing: Coaching funded lists Elena, Marcus and Nina under the running
//      agreement; "Invoices go to" once; no second "Agreement" over the Agreements card; the two agreements told apart.
//
//   POSTGREST_BIN=… node tests/scale/stack.mjs --snapshot <seeded, parts 5 and 6> --port 54620 &
//   VITE_SUPABASE_URL=http://127.0.0.1:54620 VITE_SUPABASE_ANON_KEY=… npx vite --port 4637 --strictPort &
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54620 APP_URL=http://127.0.0.1:4637 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/b12-invoiced-from.mjs
// or through tests/suites/run-suites.mjs (--only b12-invoiced-from). It writes to the stand-in (two clients, an
// organisation, sessions and imported invoices); start it again from the snapshot to run it twice. Browsers are muted.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { addDays, dayIn } from '../../src/lib/time/index.js';
import { dayKeyWords } from '../../src/lib/time/index.js';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54620';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4637').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/b12-shots');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const ZONE = 'Europe/London';
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);
const TODAY = dayIn(ZONE, new Date());
const YEAR = TODAY.slice(0, 4);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

let pass = 0; let fail = 0;
const results = [];
const check = (name, ok, said = '') => { results.push(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j).slice(0, 300)}`);
  return j;
};
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const at = (day, hh = 10) => new Date(`${day}T${String(hh).padStart(2, '0')}:00:00Z`).toISOString();

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { width = 1280, height = 900, phone = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: ZONE });
  const s = await session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);

/** The client's page with its Engagement fold open. */
async function openEngagement(page, profileId) {
  await page.goto(`${APP}/coach/clients/${profileId}`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1500);
  const edit = page.locator('.cc-acts').getByRole('button', { name: 'Edit', exact: true });
  const fold = page.getByRole('button', { name: /^Engagement/ }).first();
  if (!(await page.locator('[data-field="invoiced-from"], .cc-eng-invoicing').first().isVisible().catch(() => false)) && !(await edit.first().isVisible().catch(() => false))) await fold.click();
  await settle(page, 400);
}
/** Edit engagement, how they're invoiced, Save my edit. */
async function switchOn(page, way) {
  await page.getByRole('button', { name: /^Engagement/ }).first().scrollIntoViewIfNeeded();
  const foldBody = page.locator('.cc-acts', { has: page.getByRole('button', { name: 'End this engagement' }) });
  await foldBody.getByRole('button', { name: 'Edit', exact: true }).click();
  await panel(page).locator('[data-field="invoicing"]').getByRole('radio', { name: way }).click();
  await panel(page).getByRole('button', { name: 'Save my edit' }).click();
  await panel(page).waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
  await settle(page, 1200);
}
const engagementOf = async (profileId) => (await rest(`engagements?select=*&profile_id=eq.${profileId}`))?.[0] || null;

try {
  const owner = (await rest('coaches?select=id,user_id&role=eq.owner'))[0];
  const makeClient = (name, email, extra = {}) => rest('client_profiles', { method: 'POST', body: { coach_id: owner.id, user_id: null, name, email, time_zone: ZONE, status: 'active', getting_started: {}, created_by: owner.user_id, ...extra } }).then((r) => r[0]);
  const hold = (profileId, engagementId, day) => rest('coach_sessions', { method: 'POST', body: { coach_id: owner.id, profile_id: profileId, engagement_id: engagementId, kind: 'coaching', starts_at: at(day), minutes: 60, outcome: 'held', written_up_at: new Date().toISOString() } });
  const imported = (body) => rest('invoices', { method: 'POST', body: { coach_id: owner.id, kind: 'one_off', source: 'stripe_history', status: 'paid', currency: 'GBP', terms_days: 14, ...body } });

  // ---------------------------------------------------------------- A  Samir: per session, sessions back to February
  const samir = await makeClient(`Samir Okafor ${tag}`, `samir.${tag}@example.com`);
  const eSam = (await rest('engagements', { method: 'POST', body: { coach_id: owner.id, profile_id: samir.id, kind: 'pay_as_you_go', default_minutes: 60, starts_on: `${YEAR}-02-02`, price_minor: 18000, currency: 'GBP', status: 'active' } }))[0];
  const samDays = [];
  for (let d = `${YEAR}-02-03`; d < TODAY; d = addDays(d, 14)) samDays.push(d);
  for (const d of samDays) await hold(samir.id, eSam.id, d);
  // Stripe invoices imported for Samir: February to the end of September, £1,800 in all.
  const covered = `${YEAR}-09-30`;
  await imported({ profile_id: samir.id, total_minor: 90000, paid_minor: 90000, issued_on: `${YEAR}-02-27`, lines: [{ description: 'Coaching, February to May', amount: 90000 }], payer_name: samir.name });
  await imported({ profile_id: samir.id, total_minor: 90000, paid_minor: 90000, issued_on: `${YEAR}-09-01`, lines: [{ description: 'Coaching, June to September', amount: 90000, period_end: covered }], payer_name: samir.name });
  const samAfter = samDays.filter((d) => d > covered);
  check('A Samir has sessions back to February, some after Stripe’s period', samDays.length >= 20 && samAfter.length >= 2, `${samDays.length} sessions, ${samAfter.length} after ${covered}`);
  {
    const { ctx, page } = await pageAs(OWNER);
    await openEngagement(page, samir.id);
    await switchOn(page, 'Per session');
    const e = await until(async () => { const x = await engagementOf(samir.id); return x?.invoicing === 'per_session' ? x : null; });
    check('A switching on Per session sets Invoiced from to today', String(e?.invoiced_from || '').slice(0, 10) === TODAY && e?.earlier_invoiced == null, JSON.stringify(e && { invoicing: e.invoicing, invoiced_from: e.invoiced_from, earlier: e.earlier_invoiced }));
    const box = page.locator('[data-field="invoiced-from"]');
    await box.waitFor({ timeout: 10000 }).catch(() => {});
    check('A the engagement shows Invoiced from today, as a date to pick', (await box.innerText().catch(() => '')).includes('Invoiced from') && (await box.locator('button.ds-date').innerText().catch(() => '')).includes(dayKeyWords(TODAY, { year: true, today: TODAY })), await box.innerText().catch(() => ''));
    const offer = page.locator('[data-part="earlier-offer"]');
    await offer.waitFor({ timeout: 10000 }).catch(() => {});
    const ticks = offer.getByRole('checkbox');
    const n = await ticks.count();
    check('A the one-time offer lists only the sessions after Stripe’s period', n === samAfter.length, `${n} offered, ${samAfter.length} expected`);
    const states = await ticks.evaluateAll((els) => els.map((el) => el.getAttribute('aria-checked')));
    check('A none is ticked', states.length > 0 && states.every((s) => s === 'false'), states.join(','));
    const first = dayKeyWords(samAfter[0], { year: true, today: TODAY });
    check('A each has its date', (await offer.innerText()).includes(`Coaching session, ${first}`), await offer.innerText());
    check('A it says what Stripe says Samir has settled', (await offer.locator('[data-line="stripe-paid"]').innerText().catch(() => '')) === 'Samir has settled £1,800 since February, from Stripe.', await offer.innerText());
    check('A nothing is waiting to be invoiced by itself', (await page.locator('[data-part="engagement-invoicing"]').innerText()).includes('Nothing is waiting to be invoiced.'));
    await shot(page, 'b12-a-offer-1280-light');
    // Needs you: no invoice drafted for Samir.
    {
      const p2 = await ctx.newPage();
      await p2.goto(`${APP}/coach`);
      await p2.waitForSelector('.cc-app');
      await settle(p2, 2500);
      check('A Needs you has no invoice drafted for Samir', !(await p2.getByText(new RegExp(`Invoice ready for ${samir.name}`)).count()));
      await p2.close();
    }
    // Tick the two most recent and invoice them.
    const last2 = samAfter.slice(-2).map((d) => `Coaching session, ${dayKeyWords(d, { year: true, today: TODAY })}`);
    for (const name of last2) await offer.getByRole('checkbox', { name }).click();
    const button = offer.locator('[data-action="answer-earlier"]');
    check('A the button says what it will do', (await button.innerText()) === 'Invoice 2 sessions', await button.innerText());
    await button.click();
    const e2 = await until(async () => { const x = await engagementOf(samir.id); return Array.isArray(x?.earlier_invoiced) ? x : null; });
    check('A the two ticked are kept on the engagement', e2?.earlier_invoiced?.length === 2, JSON.stringify(e2?.earlier_invoiced));
    await settle(page, 1200);
    check('A the offer goes once answered', !(await offer.isVisible().catch(() => false)));
    const ready = page.locator('[data-part="engagement-invoicing"]').getByRole('button', { name: /^Review the invoice/ });
    await until(async () => (await ready.count()) === 2, 8000);
    const readyText = (await ready.allInnerTexts()).join(' | ');
    check('A exactly those two are ready to invoice, £180 each', (await ready.count()) === 2 && last2.every((w) => readyText.includes(w)) && (readyText.match(/£180/g) || []).length === 2, readyText);
    await shot(page, 'b12-a-ready-two-1280-light');

    // ---------------------------------------------------------------- B  Invoiced from moved with the date picker
    const firstOfMonth = `${TODAY.slice(0, 8)}01`;
    await page.locator('[data-field="invoiced-from"] button.ds-date').click();
    const [y, m] = [Number(firstOfMonth.slice(0, 4)), Number(firstOfMonth.slice(5, 7))];
    await page.getByRole('gridcell').getByRole('button', { name: new RegExp(`^1 ${MONTHS[m - 1]} ${y}`) }).first().click()
      .catch(async () => { await page.locator(`button[aria-label^="1 ${MONTHS[m - 1]} ${y}"]`).first().click(); });
    const e3 = await until(async () => { const x = await engagementOf(samir.id); return String(x?.invoiced_from || '').slice(0, 10) === firstOfMonth ? x : null; });
    check('B Invoiced from is moved with the date picker, nothing typed', Boolean(e3), JSON.stringify((await engagementOf(samir.id))?.invoiced_from));
    check('B the page has no box to type a date in', (await page.locator('[data-field="invoiced-from"] input').count()) === 0);
    await settle(page, 800);
    await shot(page, 'b12-b-invoiced-from-moved-1280-light');
    await ctx.close();
  }

  // ---------------------------------------------------------------- C  Harbour Rowing Club, £9,000 from Stripe, at 390
  const orgName = `Harbour Rowing Club ${tag}`;
  const org = (await rest('organisations', { method: 'POST', body: { name: orgName, created_by: owner.user_id, billing_contact: 'Owen Pryce', billing_email: `accounts.${tag}@rowing.example.com` } }))[0];
  const ellis = await makeClient(`Ellis Varga ${tag}`, `ellis.${tag}@example.com`, { organisation_id: org.id });
  const eEl = (await rest('engagements', { method: 'POST', body: { coach_id: owner.id, profile_id: ellis.id, kind: 'sessions', sessions_total: 20, default_minutes: 60, every_weeks: 4, starts_on: `${YEAR}-02-02`, price_minor: 25000, currency: 'GBP', organisation_id: org.id, funded_by: orgName, status: 'active' } }))[0];
  const coveredOrg = addDays(TODAY, -10);
  const elDays = [];
  for (let d = `${YEAR}-02-10`; d <= coveredOrg; d = addDays(d, 28)) elDays.push(d);
  const elAfter = [addDays(TODAY, -6), addDays(TODAY, -3)];
  for (const d of [...elDays, ...elAfter]) await hold(ellis.id, eEl.id, d);
  // £9,000 in three invoices settled in Stripe: one on the organisation, two paired with Ellis by the import's map.
  await imported({ organisation_id: org.id, settles_to: 'organisation', total_minor: 300000, paid_minor: 300000, issued_on: `${YEAR}-02-27`, lines: [{ description: 'Squad programme, deposit', amount: 300000 }], payer_name: orgName });
  await imported({ profile_id: ellis.id, total_minor: 300000, paid_minor: 300000, issued_on: `${YEAR}-06-30`, lines: [{ description: 'Squad programme, second payment', amount: 300000 }], payer_name: orgName });
  await imported({ profile_id: ellis.id, total_minor: 300000, paid_minor: 300000, issued_on: addDays(coveredOrg, -20), lines: [{ description: 'Squad programme, third payment', amount: 300000, period_end: coveredOrg }], payer_name: orgName });
  {
    const { ctx, page } = await pageAs(OWNER, { width: 390, height: 844, phone: true });
    await openEngagement(page, ellis.id);
    await switchOn(page, 'Billed to the organisation');
    const e = await until(async () => { const x = await engagementOf(ellis.id); return x?.invoicing === 'organisation' ? x : null; });
    check('C billed to the organisation from today', String(e?.invoiced_from || '').slice(0, 10) === TODAY, JSON.stringify(e && { invoicing: e.invoicing, invoiced_from: e.invoiced_from }));
    const offer = page.locator('[data-part="earlier-offer"]');
    await offer.waitFor({ timeout: 10000 }).catch(() => {});
    const offered = (await offer.getByRole('checkbox').count());
    check('C the offer lists only the sessions after Stripe’s period', offered === elAfter.length, `${offered} offered, ${elAfter.length} expected: ${await offer.innerText().catch(() => '')}`);
    check('C it says what Stripe says Harbour Rowing Club has settled', (await offer.locator('[data-line="stripe-paid"]').innerText().catch(() => '')) === `${orgName} has settled £9,000 since February, from Stripe.`, await offer.innerText().catch(() => ''));
    check('C no sideways scroll at 390', !(await wide(page)));
    await shot(page, 'b12-c-offer-org-390-light');
    const button = offer.locator('[data-action="answer-earlier"]');
    check('C with nothing ticked the button says so', (await button.innerText()) === 'Don’t invoice these', await button.innerText());
    await button.click();
    const e2 = await until(async () => { const x = await engagementOf(ellis.id); return Array.isArray(x?.earlier_invoiced) ? x : null; });
    check('C answered with none: kept as none', Array.isArray(e2?.earlier_invoiced) && e2.earlier_invoiced.length === 0, JSON.stringify(e2?.earlier_invoiced));
    await settle(page, 1200);
    check('C the offer goes and nothing is drafted', !(await offer.isVisible().catch(() => false)) && (await page.locator('[data-part="engagement-invoicing"]').innerText()).includes('Nothing is waiting to be invoiced.'));
    await shot(page, 'b12-c-answered-390-light');
    await ctx.close();
  }

  // ---------------------------------------------------------------- C2  ongoing, monthly price, switched on today
  const isla = await makeClient(`Isla Mercer ${tag}`, `isla.${tag}@example.com`, { organisation_id: org.id });
  const eIs = (await rest('engagements', { method: 'POST', body: { coach_id: owner.id, profile_id: isla.id, kind: 'ongoing', default_minutes: 60, every_weeks: 4, starts_on: `${YEAR}-02-02`, price_minor: 25000, currency: 'GBP', organisation_id: org.id, funded_by: orgName, status: 'active' } }))[0];
  for (let d = `${YEAR}-02-12`; d < TODAY; d = addDays(d, 28)) await hold(isla.id, eIs.id, d);
  {
    const { ctx, page } = await pageAs(OWNER);
    await openEngagement(page, isla.id);
    await page.getByRole('button', { name: /^Engagement/ }).first().scrollIntoViewIfNeeded();
    const foldBody = page.locator('.cc-acts', { has: page.getByRole('button', { name: 'End this engagement' }) });
    await foldBody.getByRole('button', { name: 'Edit', exact: true }).click();
    await panel(page).locator('[data-field="invoicing"]').getByRole('radio', { name: 'Billed to the organisation' }).click();
    const monthBox = panel(page).getByRole('textbox', { name: 'Monthly price' });
    check('C2 billed to the organisation, ongoing coaching asks the Monthly price, empty (a session’s price is never kept as a month’s)', (await monthBox.count()) === 1 && (await monthBox.inputValue()) === '', String(await monthBox.inputValue().catch(() => 'no box')));
    await panel(page).getByRole('button', { name: 'Save my edit' }).click();
    check('C2 Save my edit without it says what’s missing', (await panel(page).innerText()).includes('Type the monthly price to carry on.'));
    await monthBox.fill('250');
    await shot(page, 'b12-c2-monthly-price-1280-light');
    await panel(page).getByRole('button', { name: 'Save my edit' }).click();
    await panel(page).waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
    await settle(page, 1500);
    const e = await until(async () => { const x = await engagementOf(isla.id); return x?.invoicing === 'organisation' ? x : null; });
    check('C2 billed to the organisation at £250 a month, Invoiced from today', e?.price_minor === 25000 && e?.price_per === 'month' && String(e?.invoiced_from || '').slice(0, 10) === TODAY, JSON.stringify(e && { p: e.price_minor, per: e.price_per, from: e.invoiced_from }));
    check('C2 no sessions are offered for a monthly price', !(await page.locator('[data-part="earlier-offer"]').isVisible().catch(() => false)));
    const part = page.locator('[data-part="engagement-invoicing"]');
    const ready = part.getByRole('button', { name: /^Review the invoice/ });
    await until(async () => (await ready.count()) >= 1, 10000);
    const words = (await ready.allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')).join(' | ');
    const month = MONTHS[Number(TODAY.slice(5, 7)) - 1];
    check('C2 only this month is drafted, never a month back to February', (await ready.count()) === 1 && words.includes(month) && /£250/.test(words), words);
    await shot(page, 'b12-c2-this-month-only-1280-light');
    await ctx.close();
  }

  // ---------------------------------------------------------------- H  B26: the seeded Harbour Rowing's page
  const hr = (await rest(`organisations?select=id&name=eq.${encodeURIComponent('Harbour Rowing')}`))[0];
  for (const [width, height, phone] of [[1280, 900, false], [390, 844, true]]) {
    const { ctx, page } = await pageAs(OWNER, { width, height, phone });
    await page.goto(`${APP}/coach/organisations/${hr.id}`);
    await page.waitForSelector('.cc-app');
    await settle(page, 2500);
    const text = await page.locator('.cc-main').innerText();
    const card = (label) => page.locator('section, .ds-card').filter({ has: page.getByText(label, { exact: true }) }).last();
    const funded = await card('Coaching funded').innerText().catch(() => '');
    check(`H ${width} Coaching funded lists Elena, Marcus and Nina under the running agreement`, ['Elena Vasquez', 'Marcus Bell', 'Nina Price'].every((n) => funded.includes(n)) && (funded.match(/Under CLARITY-AG-0022/g) || []).length === 3 && !text.includes('No engagement names Harbour Rowing'), funded);
    check(`H ${width} "Invoices go to" shows once`, (text.match(/Invoices go to/g) || []).length === 1, String((text.match(/Invoices go to/g) || []).length));
    check(`H ${width} no second "Agreement" over the Agreements card`, (await page.getByRole('heading', { name: 'Agreement', exact: true }).count()) === 0 && !text.includes('Version 1 is waiting'));
    check(`H ${width} the two agreements are told apart`, text.includes('CLARITY-AG-0022') && text.includes('CLARITY-AG-0023'));
    if (phone) check('H 390 no sideways scroll', !(await wide(page)));
    await shot(page, `b26-org-page-${width}-light`);
    await ctx.close();
  }
} catch (e) {
  check('the run finished', false, e.stack || e.message);
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
writeFileSync(join(SHOTS, 'b12-invoiced-from-results.txt'), `${results.join('\n')}\n${pass} passed, ${fail} failed\n`);
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
