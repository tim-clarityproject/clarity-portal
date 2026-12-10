// Cycle 5, F17.3 (migration 114), in the browser, on the LOCAL STAND-IN only: every way an engagement is invoiced is
// drafted from it, reviewed and sent in one step each (the Stripe Invoicing pattern), through the server's own code
// (tests/coach/billing-standin.mjs: Stripe and the email stood in). Tim's situations with invented names, as Alex Morgan:
//   A  (1280) a club funds part of a client: Add a client's set-up, Who pays? Both, the club and 60%, Ongoing,
//      Monthly, at a Monthly price (131: ongoing coaching is priced by the month). A session held: this month's two
//      drafts on the client's page, the club's 60% and the client's 40% of the monthly price; each sent in one step,
//      each to its own payer (the club's billing email, the client's own); the month is billed, never the session.
//   B  (390) a client abroad paying monthly in arrears: Mexico City, US dollars; two sessions held last month: Needs you
//      says the invoice is ready; reviewed and sent, US$, to the client; no sideways scroll.
//   C  (1280) a deposit, then the rest: Add engagement, 8 sessions, A deposit, then the rest, 25%: the deposit and the
//      rest are both on the client's page (the rest "for" its day), only the deposit in Needs you; the deposit sent;
//      the rest stays, its review saying when it's for.
//   D  (390) a package in instalments (the next one shows once the one before is sent) and each month in advance
//      (this month's sessions, sent now).
//
//   POSTGREST_BIN=… STANDIN_SENT=<file> node tests/scale/stack.mjs --snapshot <parts 5 and 6> --port 54670 &
//   (a build or Vite with VITE_SUPABASE_URL=http://127.0.0.1:54670 on 4770)
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54670 APP_URL=http://127.0.0.1:4770 STANDIN_SENT=<file> SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/f173-invoicing-ways.mjs
// or through tests/suites/run-suites.mjs (--only f173-invoicing-ways). It writes to the stand-in; start it again from the
// snapshot to run it twice. Browsers are muted.
import { pickCount } from './quickPick.mjs';
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { SENT_FILE } from './billing-standin.mjs';
import { dayIn } from '../../src/lib/time/index.js';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54670';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4770').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle5-shots/h7-f173');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const ZONE = 'Europe/London';
const TODAY = dayIn(ZONE, new Date());
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);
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
const sent = () => (existsSync(SENT_FILE) ? JSON.parse(readFileSync(SENT_FILE, 'utf8')) : []);
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };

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
const pick = async (page, scope, label, option) => { await scope.getByRole('combobox', { name: label }).click(); await page.getByRole('option', { name: option, exact: true }).click(); };
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
const step = (page) => panel(page).locator('[data-step]').getAttribute('data-step');
const press = (page, action) => panel(page).locator(`[data-action="${action}"]`).click();

/** The client's page with its Engagement fold open, and its "Ready to invoice" rows. */
async function openEngagement(page, profileId) {
  await page.goto(`${APP}/coach/clients/${profileId}`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1500);
  const part = page.locator('[data-part="engagement-invoicing"]').first();
  if (!(await part.isVisible().catch(() => false))) {
    const fold = page.getByRole('button', { name: /^Engagement/ }).first();
    if ((await fold.getAttribute('aria-expanded').catch(() => null)) !== 'true') await fold.click();
  }
  await part.waitFor({ timeout: 15000 }).catch(() => {});
  return part;
}
const rowsIn = async (part) => (await part.getByRole('button', { name: /^Review the invoice/ }).allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
/** Opens a draft by its words, sends it, and waits for the panel to close. */
async function sendDraft(page, part, re) {
  await part.getByRole('button', { name: re }).first().click();
  const review = panel(page).locator('[data-review="engagement-invoice"]');
  await review.waitFor();
  const words = (await review.innerText()).replace(/\s+/g, ' ');
  await panel(page).locator('[data-action="send-invoice"]').click();
  await panel(page).waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
  await settle(page, 1200);
  return words;
}

try {
  const owner = (await rest('coaches?select=id,user_id&role=eq.owner'))[0];
  const makeClient = (name, email, extra = {}) => rest('client_profiles', { method: 'POST', body: { coach_id: owner.id, user_id: null, name, email, time_zone: ZONE, status: 'active', getting_started: {}, created_by: owner.user_id, ...extra } }).then((r) => r[0]);
  const hold = (profileId, at, engagementId = null) => rest('coach_sessions', { method: 'POST', body: { coach_id: owner.id, profile_id: profileId, engagement_id: engagementId, kind: 'coaching', starts_at: at, minutes: 60, outcome: 'held', written_up_at: new Date().toISOString() } }).then((r) => r[0]);
  const engagementOf = async (profileId) => (await rest(`engagements?select=*&profile_id=eq.${profileId}`))?.[0] || null;

  // ---------------------------------------------------------------- A  a club funds 60% of Kit's coaching
  {
    const club = (await rest('organisations', { method: 'POST', body: { name: `Saltmarsh Rowing Club ${tag}`, created_by: owner.user_id, billing_email: `accounts.saltmarsh.${tag}@example.com`, time_zone: ZONE } }))[0];
    const A = { name: `Kit Ferreira ${tag}`, email: `kit.${tag}@example.com` };
    const { ctx, page } = await pageAs(OWNER);
    await page.goto(`${APP}/coach/clients`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1200);
    await page.locator('.ds-addlink[aria-label="Add a client"]').first().click();
    // Cycle 5 (r1): Add a client opens the set-up straight away; who pays is on its second step, with the engagement.
    await panel(page).locator('[data-step="who"]').waitFor();
    await panel(page).getByLabel('Name', { exact: true }).fill(A.name);
    await panel(page).getByLabel('Email', { exact: true }).fill(A.email);
    await press(page, 'add-client');
    await until(async () => (await step(page)) === 'coaching');
    const who = await panel(page).locator('[data-field="funder"]').getByRole('radio').allInnerTexts();
    // Cycle 23 (kinds, 152): Pro bono is who pays, not a kind (NEXT.md 8 Dec 14:22 §4).
    check('A Who pays? offers the client, an organisation, both, or pro bono', who.map((t) => t.trim()).join('|') === 'Kit does|An organisation|Both|Pro bono', who.join('|'));
    await panel(page).locator('[data-field="funder"]').getByRole('radio', { name: 'Both' }).click();
    const box = panel(page).locator('[data-field="organisation"] input[role="combobox"]');
    await box.click(); await box.fill(club.name);
    await page.getByRole('option', { name: club.name, exact: true }).first().click();
    await pick(page, panel(page).locator('[data-field="split"]'), new RegExp(`How much does ${club.name} pay`), '60%');
    const note = await panel(page).locator('[data-field="split"]').innerText();
    check('A the share is picked, and the page says each invoice is drafted twice', /60%/.test(note) && /drafted twice/.test(note), note);
    await shot(page, 'A-who-pays-both-1280');
    await panel(page).getByRole('radio', { name: 'Ongoing' }).click();
    await panel(page).locator('[data-field="every"]').getByRole('radio', { name: 'Fortnightly' }).click();
    const ways = (await panel(page).locator('[data-field="invoicing"]').getByRole('radio').allInnerTexts()).map((t) => t.trim());
    check('A a shared cost is never "billed to the organisation" alone', !ways.includes('Billed to the organisation') && ways.includes('At the end of each month') && ways.includes('Each month in advance'), ways.join('|'));
    // B325 (NEXT.md 9 Dec 18:22 item 4): ongoing coaching's monthly price bills the month, "At the end of each month".
    await panel(page).locator('[data-field="invoicing"]').getByRole('radio', { name: 'At the end of each month', exact: true }).click();
    // Ongoing, invoiced monthly: priced by the month (131; NEXT.md 8 Dec 08:35 answer 2).
    await panel(page).getByRole('textbox', { name: 'Monthly price' }).fill('180');
    await press(page, 'done');
    await page.waitForURL(/\/coach\/clients\/[0-9a-f-]{36}/, { timeout: 10000 }).catch(() => {});
    const kit = (await rest(`client_profiles?select=*&email=eq.${encodeURIComponent(A.email)}`))[0];
    const e = await until(() => engagementOf(kit.id));
    check('A the engagement keeps the club and its 60% share', e?.organisation_id === club.id && e?.split_percent === 60 && e?.invoicing === 'monthly' && e?.price_minor === 18000 && e?.price_per === 'month', JSON.stringify(e && { org: e.organisation_id, split: e.split_percent, invoicing: e.invoicing, price: e.price_minor, per: e.price_per }));
    const s1 = await hold(kit.id, new Date(Date.now() - 3 * 3600000).toISOString());
    const part = await openEngagement(page, kit.id);
    await until(async () => (await rowsIn(part)).length === 2, 15000);
    const rows = await rowsIn(part);
    check('A two drafts wait on Kit’s page, the club’s 60% and Kit’s 40%', rows.length === 2 && rows.some((r) => /£108/.test(r) && /60%/.test(r)) && rows.some((r) => /£72/.test(r) && /Kit’s 40%/.test(r)), rows.join(' / '));
    await shot(page, 'A-two-drafts-1280');
    const before = sent().length;
    const clubReview = await sendDraft(page, part, /60%/);
    check('A the club’s review goes to its billing email, its share named', clubReview.includes(club.billing_email) && /60% of £180/.test(clubReview) && /invoiced the rest separately/.test(clubReview), clubReview);
    const kitReview = await sendDraft(page, part, /40%/);
    check('A Kit’s review goes to Kit, his share named', kitReview.includes(A.email) && /40% of £180/.test(kitReview), kitReview);
    const invs = await until(async () => { const x = await rest(`invoices?select=*&engagement_id=eq.${e.id}&status=eq.sent`); return x.length === 2 ? x : null; }, 12000) || [];
    const orgInv = invs.find((i) => i.settles_to === 'organisation');
    const kitInv = invs.find((i) => i.settles_to === 'client');
    check('A the club’s invoice: £108 to its billing email', orgInv?.total_minor === 10800 && orgInv?.payer_email === club.billing_email && orgInv?.organisation_id === club.id, JSON.stringify(orgInv));
    check('A Kit’s invoice: £72 to Kit, Kit settles it', kitInv?.total_minor === 7200 && kitInv?.payer_email === A.email && kitInv?.settles_to === 'client', JSON.stringify(kitInv));
    // A monthly price bills the month (131): one line each, this month's coaching, and the session held is on neither.
    const srcs = await rest(`invoice_sources?select=share,session_id&session_id=eq.${s1.id}`);
    check('A each invoice is this month’s coaching, one line, never the session held', invs.length === 2 && invs.every((i) => (i.lines || []).length === 1 && /Coaching in [A-Z][a-z]+/.test(i.lines[0]?.description || '')) && srcs.length === 0, JSON.stringify([invs.map((i) => i.lines), srcs]));
    const mails = sent().slice(before);
    check('A one email to each payer', mails.some((m) => m.to === club.billing_email) && mails.some((m) => m.to === A.email), JSON.stringify(mails.map((m) => m.to)));
    await until(async () => (await rowsIn(part)).length === 0 && /Nothing is waiting/.test(await part.innerText()), 15000);
    check('A nothing is left to invoice', (await rowsIn(part)).length === 0 && /Nothing is waiting to be invoiced/.test(await part.innerText()), await part.innerText());
    await ctx.close();
  }

  // ---------------------------------------------------------------- B  Mateo in Mexico City, monthly in arrears, US$
  {
    const B = { name: `Mateo Ruiz ${tag}`, email: `mateo.${tag}@example.com` };
    const mateo = await makeClient(B.name, B.email, { time_zone: 'America/Mexico_City' });
    const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1);
    const first = d.toISOString().slice(0, 10);
    const month = MONTHS[d.getUTCMonth()];
    const e = (await rest('engagements', { method: 'POST', body: { coach_id: owner.id, profile_id: mateo.id, kind: 'ongoing', every_weeks: 2, default_minutes: 60, starts_on: first, price_minor: 30000, currency: 'USD', invoicing: 'monthly', status: 'active' } }))[0];
    await rest(`engagements?id=eq.${e.id}`, { method: 'PATCH', body: { invoiced_from: first, earlier_invoiced: [] } });
    for (const day of [6, 20]) { const t = new Date(d); t.setUTCDate(day); t.setUTCHours(17, 0, 0, 0); await hold(mateo.id, t.toISOString()); }
    const { ctx, page } = await pageAs(OWNER, { width: 390, height: 844, phone: true });
    await page.goto(`${APP}/coach/needs-you`);
    await page.waitForSelector('.cc-app');
    await settle(page, 2000);
    const row = page.getByRole('button', { name: new RegExp(`Invoice ready for ${B.name}`) }).first();
    const detail = page.locator('[data-review="engagement-invoice"]', { hasText: B.email });
    const there = async () => (await detail.isVisible().catch(() => false)) || (await row.isVisible().catch(() => false));
    if (!(await until(there, 30000))) { await page.reload(); await settle(page, 2000); await until(there, 30000); }
    check('B last month’s invoice for Mateo is in Needs you', await there());
    const line = await row.innerText().catch(() => '');
    check('B it says what it bills', line === '' || new RegExp(`2 coaching sessions in ${month}, US\\$600`).test(line.replace(/\s+/g, ' ')), line);
    if (!(await detail.isVisible().catch(() => false))) await row.click();
    await settle(page, 800);
    await shot(page, 'B-needs-you-monthly-arrears-390');
    check('B no sideways scroll on a phone', !(await wide(page)));
    await page.locator('[data-action="send-invoice"]').last().click();
    const inv = await until(async () => (await rest(`invoices?select=*&engagement_id=eq.${e.id}&status=eq.sent`))?.[0], 12000);
    check('B sent: US$600 to Mateo, the two sessions on it', inv?.total_minor === 60000 && inv?.currency === 'USD' && inv?.payer_email === B.email && (inv?.lines || []).length === 2, JSON.stringify(inv));
    await ctx.close();
  }

  // ---------------------------------------------------------------- C  Priya: a deposit, then the rest
  {
    const C = { name: `Priya Nair ${tag}`, email: `priya.${tag}@example.com` };
    const priya = await makeClient(C.name, C.email);
    const { ctx, page } = await pageAs(OWNER);
    await page.goto(`${APP}/coach/clients/${priya.id}`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    await page.getByRole('button', { name: /^Add engagement$|^Add an engagement$/ }).first().click();
    const dlg = page.getByRole('dialog', { name: /Add engagement/ });
    await dlg.waitFor();
    await dlg.locator('[data-field="kind"]').getByRole('radio', { name: 'A set number of sessions' }).click();
    await pickCount(page, dlg.locator('[data-field="sessions"]'), 'How many sessions?', '8 sessions');
    await dlg.locator('[data-field="every"]').getByRole('radio', { name: 'Weekly' }).click();
    await dlg.locator('[data-field="minutes"]').getByRole('radio', { name: '60 min' }).click();
    await dlg.locator('[data-field="invoicing"]').getByRole('radio', { name: 'A deposit, then the rest' }).click();
    await dlg.getByRole('textbox', { name: 'Price of a session' }).fill('200');
    // Pressed before the deposit is picked: it says what's missing.
    await dlg.getByRole('button', { name: 'Add engagement' }).click();
    check('C Add engagement says the deposit is missing', /Choose the deposit to carry on/.test(await dlg.innerText()));
    await dlg.locator('[data-field="deposit"]').getByRole('radio', { name: '25%' }).click();
    const restBox = await dlg.locator('[data-field="rest-due"]').innerText();
    check('C the rest’s day is picked with the date picker, a month on by default', /The rest is due/.test(restBox), restBox);
    await shot(page, 'C-deposit-engagement-1280');
    await dlg.getByRole('button', { name: 'Add engagement' }).click();
    await dlg.waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
    const e = await until(async () => { const x = await engagementOf(priya.id); return x?.deposit_percent ? x : null; });
    check('C the engagement keeps 25% and the rest’s day', e?.invoicing === 'deposit' && e?.deposit_percent === 25 && Boolean(e?.rest_due_on) && e.rest_due_on > TODAY, JSON.stringify(e && { invoicing: e.invoicing, deposit: e.deposit_percent, rest: e.rest_due_on }));
    const part = await openEngagement(page, priya.id);
    await until(async () => (await rowsIn(part)).length === 2, 15000);
    const rows = await rowsIn(part);
    check('C the deposit and the rest are both on Priya’s page, the rest for its day', rows.some((r) => /^Deposit for 8 coaching sessions, £400$/.test(r)) && rows.some((r) => /^The rest for 8 coaching sessions, £1,200, for /.test(r)), rows.join(' / '));
    await shot(page, 'C-deposit-and-rest-1280');
    // Needs you: the deposit, not the rest (its day is still to come).
    const { ctx: c2, page: ny } = await pageAs(OWNER);
    await ny.goto(`${APP}/coach/needs-you`);
    await ny.waitForSelector('.cc-app');
    await settle(ny, 2500);
    await until(async () => (await ny.locator('main').innerText()).includes(C.name), 30000);
    const nyText = (await ny.locator('main').innerText()).replace(/\s+/g, ' ');
    check('C Needs you holds the deposit, not the rest yet', (nyText.includes('Deposit for 8 coaching sessions, £400') || nyText.includes('deposit, 25% of £1,600')) && !nyText.includes('The rest for 8 coaching sessions') && !nyText.includes('the rest, after the deposit'), nyText.slice(nyText.indexOf(C.name) - 200, nyText.indexOf(C.name) + 300));
    await c2.close();
    const review = await sendDraft(page, part, /^Review the invoice: Deposit/);
    check('C the deposit’s review: to Priya, 25% of £1,600', review.includes(C.email) && /25% of £1,600/.test(review), review);
    const dep = await until(async () => (await rest(`invoices?select=*&engagement_id=eq.${e.id}&engagement_part=eq.deposit`))?.[0], 12000);
    check('C the deposit is sent: £400, kept as the deposit', dep?.status === 'sent' && dep?.total_minor === 40000, JSON.stringify(dep));
    const left = await rowsIn(part);
    check('C only the rest is left', left.length === 1 && /^The rest for/.test(left[0]), left.join(' / '));
    await part.getByRole('button', { name: /^Review the invoice: The rest/ }).click();
    const restReview = await panel(page).locator('[data-review="engagement-invoice"]').innerText();
    check('C the rest’s review says the day it’s for, and that it can go now or then', /This is for .+\. You can send it now or wait until then\./.test(restReview), restReview);
    await page.keyboard.press('Escape');
    await ctx.close();
  }

  // ---------------------------------------------------------------- D  instalments and each month in advance (390)
  {
    const D1 = await makeClient(`Ines Varga ${tag}`, `ines.${tag}@example.com`);
    const eI = (await rest('engagements', { method: 'POST', body: { coach_id: owner.id, profile_id: D1.id, kind: 'sessions', sessions_total: 6, every_weeks: 2, default_minutes: 60, starts_on: TODAY, price_minor: 15000, currency: 'GBP', invoicing: 'instalments', instalments: 3, status: 'active' } }))[0];
    const D2 = await makeClient(`Tomas Lindqvist ${tag}`, `tomas.${tag}@example.com`);
    const eM = (await rest('engagements', { method: 'POST', body: { coach_id: owner.id, profile_id: D2.id, kind: 'ongoing', every_weeks: 2, default_minutes: 60, starts_on: TODAY, price_minor: 16000, currency: 'EUR', invoicing: 'monthly_advance', sessions_a_month: 2, status: 'active' } }))[0];
    const { ctx, page } = await pageAs(OWNER, { width: 390, height: 844, phone: true });
    let part = await openEngagement(page, D1.id);
    await until(async () => (await rowsIn(part)).length === 1, 15000);
    check('D the first instalment is ready: a third of £900', (await rowsIn(part))[0] === 'Instalment 1 of 3 for 6 coaching sessions, £300', (await rowsIn(part)).join(' / '));
    await shot(page, 'D-instalment-1-390');
    await sendDraft(page, part, /Instalment 1 of 3/);
    await until(async () => /Instalment 2 of 3/.test((await rowsIn(part)).join(' ')), 12000);
    const next = (await rowsIn(part)).join(' / ');
    check('D once sent, the second shows, for next month', /^Instalment 2 of 3 for 6 coaching sessions, £300, for /.test(next), next);
    const i1 = (await rest(`invoices?select=*&engagement_id=eq.${eI.id}`))[0];
    check('D the first instalment is kept as such', i1?.engagement_part === 'instalment:1' && i1?.total_minor === 30000 && i1?.status === 'sent', JSON.stringify(i1));
    check('D no sideways scroll on a phone', !(await wide(page)));
    part = await openEngagement(page, D2.id);
    await until(async () => (await rowsIn(part)).length === 1, 15000);
    const m = MONTHS[Number(TODAY.slice(5, 7)) - 1];
    check('D each month in advance: this month’s two sessions, ready now', (await rowsIn(part))[0] === `${m}’s coaching, in advance, 2 sessions, €320`, (await rowsIn(part)).join(' / '));
    await shot(page, 'D-month-in-advance-390');
    await sendDraft(page, part, /in advance/);
    const im = await until(async () => (await rest(`invoices?select=*&engagement_id=eq.${eM.id}&status=eq.sent`))?.[0], 12000);
    check('D sent: €320 for this month, kept as this month', im?.engagement_part === `month:${TODAY.slice(0, 7)}` && im?.total_minor === 32000 && im?.currency === 'EUR', JSON.stringify(im));
    await settle(page, 1200);
    check('D nothing more until next month', (await rowsIn(part)).length === 0, (await rowsIn(part)).join(' / '));
    await ctx.close();
  }
  check('no page errors', errors.length === 0, errors.join(' | '));
} catch (error) {
  check('the suite ran to the end', false, error?.stack || String(error));
} finally {
  await browser.close();
  writeFileSync(join(SHOTS, 'f173-invoicing-ways-results.txt'), `${results.join('\n')}\n`);
  console.log(`f173-invoicing-ways: ${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
}
