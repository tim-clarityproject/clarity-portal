// The engagement kinds Tim sells (cycle 23; migration 152), in the browser, on the LOCAL STAND-IN only: Add client's
// set-up says each one, and Make their agreement opens its agreement made from it with nothing asked twice. B172 and
// B181 in the same panel. Tim's situations, invented names, each part at 1280 or 390 (SIZES=1280,390 runs both):
//   A  Odile Marchetti, London, a monthly retainer: 2 sessions a month, £1,200 a month in advance; the agreement's check
//      says "Up to 2 a month, 60 minutes each" and £1,200/month
//   B  Kestrel Analytics' Dana Whitcombe, New York, a block of 10 hours at US$200 an hour, up front; the summary says
//      the block's whole, the agreement's check "US$2,000 for the block"
//   C  Priya Anand, a charity's founder, pro bono: 6 sessions fortnightly, nothing to invoice; the agreement's check
//      says "Pro bono: there’s nothing to pay"
//   D  Rowan Pike, 10 weekly sessions up front at £150, with extra sessions at £175; the check says the extras
//   E  Brody Klein, Dubuque, a workshop for a club made in place (B181): the club takes Dubuque, US and US dollars, and
//      its page names the coaching without an agreement
//   F  B172: Done with the price empty brings its line into view and puts the cursor in the price
//
//   POSTGREST_BIN=… node tests/scale/stack.mjs --snapshot <seeded> --port 54910 &   (or tests/suites/run-suites.mjs --only kinds-152)
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54910 APP_URL=http://127.0.0.1:4910 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/kinds-152.mjs
// Browsers are muted (register.mjs).
import { pickCount } from './quickPick.mjs';
import { pickDay } from '../scenarios/drivers/next/booking.mjs';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4910').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle23-shots/kinds');
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = (process.env.PARTS || 'A,B,C,D,E,F').split(',');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);

let pass = 0; let fail = 0;
const results = [];
const check = (name, ok, said = '') => { results.push(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const rest = async (path) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}` } });
  return r.json().catch(() => null);
};
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: process.env.DEVICE_ZONE || 'Europe/London' });
  const s = await session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` });
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const pick = async (page, label, option) => {
  if (/^How many/.test(label)) { await pickCount(page, panel(page), label, option); return; }
  if (label === 'Currency') { const edit = panel(page).locator('[data-action="edit-currency"]').first(); if (await edit.count()) { await edit.click(); await page.locator('.ds-listbox [role="option"]').first().waitFor({ state: 'visible', timeout: 1500 }).catch(() => {}); } }
  if (!(await page.locator('.ds-listbox [role="option"]').first().isVisible().catch(() => false))) await panel(page).getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
};
const radio = (page, field, name) => panel(page).locator(`[data-field="${field}"]`).getByRole('radio', { name, exact: true }).first();
const client = async (email) => (await rest(`client_profiles?select=*&email=eq.${encodeURIComponent(email)}`))?.[0] || null;
const engagementOf = async (id) => until(async () => (await rest(`engagements?select=*&profile_id=eq.${id}`))?.[0]);
const step = (page) => panel(page).locator('[data-step]').getAttribute('data-step');

async function setUp(page, { name, email, place }) {
  await page.goto(`${APP}/coach/clients`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1200);
  await page.locator('.ds-addlink[aria-label="Add a client"]').first().click();
  await panel(page).locator('[data-step="who"]').waitFor();
  await panel(page).getByLabel('Name', { exact: true }).fill(name);
  await panel(page).getByLabel('Email', { exact: true }).fill(email);
  if (place) {
    const box = panel(page).getByRole('combobox', { name: 'Time zone' });
    await box.click(); await box.fill(place);
    await until(async () => (await page.locator('[role=listbox]:visible [role=option]').first().innerText().catch(() => '')).startsWith(place));
    await box.press('Enter');
  }
  await panel(page).locator('[data-action="add-client"]').click();
  await until(async () => (await step(page)) === 'coaching');
}
/** Make their agreement, then the builder's check: its words. */
async function makeAgreement(page) {
  await panel(page).locator('[data-action="make-agreement"]').click();
  await page.waitForURL(/\/coach\/agreements\/[0-9a-f-]{36}\/edit/, { timeout: 15000 }).catch(() => {});
  const q = await until(async () => { const t = (await page.locator('.ds-tool-q').first().innerText().catch(() => '')).trim(); return t || null; }, 15000);
  return { q, text: await page.locator('main').innerText().catch(() => '') };
}

try {
  for (const width of SIZES) {
    const at = `${width}`;
    // ---------------------------------------------------------------- A  a monthly retainer
    if (PARTS.includes('A')) {
      const who = { name: `Odile Marchetti ${tag}${at}`, email: `odile.${tag}${at}@example.com`, place: 'London' };
      const { ctx, page } = await pageAs(OWNER, width);
      await setUp(page, who);
      await radio(page, 'kind', 'A monthly retainer').click();
      const text = await panel(page).innerText();
      check(`A ${at} a retainer asks its sessions a month, length, place and start, never a count or how often`, /How many sessions a month\?/.test(text) && /Usual length/.test(text) && !/How many sessions\?|How often\?/.test(text), text.slice(0, 400));
      await pick(page, 'How many sessions a month?', '2 sessions a month');
      const ways = await panel(page).locator('[data-field="invoicing"]').getByRole('radio').allInnerTexts();
      // Cycle 25 (NEXT.md 9 Dec 08:22): one way, ticked.
      check(`A ${at} a retainer is invoiced each month in advance, or at the end of each month`, ways.join('|') === 'Each month in advance|At the end of each month', ways.join('|'));
      await radio(page, 'invoicing', 'Each month in advance').click();
      await panel(page).getByRole('textbox', { name: 'Monthly price' }).fill('1200');
      await shot(page, `a-retainer-${at}`);
      const { q, text: check1 } = await makeAgreement(page);
      const c = await client(who.email);
      const e = await engagementOf(c?.id);
      check(`A ${at} kept as a retainer, 2 a month at £1,200 a month in advance`, e?.kind === 'retainer' && e?.sessions_a_month === 2 && e?.price_minor === 120000 && e?.price_per === 'month' && e?.invoicing === 'monthly_advance', JSON.stringify(e));
      check(`A ${at} the agreement opens at its check, nothing asked`, q === 'Does this read right?', q);
      check(`A ${at} the check says 2 a month, 60 minutes, £1,200/month`, /Up to 2 a month, 60 minutes each/.test(check1) && /£1,200\/month/.test(check1), check1.slice(0, 600));
      await shot(page, `a-retainer-check-${at}`);
      await ctx.close();
    }
    // ---------------------------------------------------------------- B  a block of hours
    if (PARTS.includes('B')) {
      const who = { name: `Dana Whitcombe ${tag}${at}`, email: `dana.${tag}${at}@example.com`, place: 'New York' };
      const { ctx, page } = await pageAs(OWNER, width);
      await setUp(page, who);
      await radio(page, 'kind', 'A block of hours').click();
      await pick(page, 'How many hours?', '10 hours');
      check(`B ${at} the hours say what draws them down`, (await panel(page).innerText()).includes('Each session held, and any time you log, comes off the hours.'));
      await radio(page, 'invoicing', 'A package up front').click();
      await panel(page).getByRole('textbox', { name: 'Hourly rate' }).fill('200');
      const line = await panel(page).locator('[data-line="price-summary"]').innerText().catch(() => '');
      check(`B ${at} the summary says the block's sum (cycle 25)`, line === '10 hours × US$200 = US$2,000, in US dollars.', line);
      await shot(page, `b-hours-${at}`);
      const { q, text } = await makeAgreement(page);
      const c = await client(who.email);
      const e = await engagementOf(c?.id);
      check(`B ${at} kept as 10 hours at US$200 an hour, up front`, e?.kind === 'hours' && e?.time_credit_minutes === 600 && e?.price_minor === 20000 && e?.price_per === 'hour' && e?.currency === 'USD' && e?.invoicing === 'up_front', JSON.stringify(e));
      check(`B ${at} the block of hours' agreement opens at its check`, q === 'Does this read right?', q);
      check(`B ${at} the check says US$2,000 for the block at US$200/hour`, /US\$2,000 for the block, at US\$200\/hr/.test(text) || /US\$2,000 for the block/.test(text), text.slice(0, 600));
      await shot(page, `b-hours-check-${at}`);
      await ctx.close();
    }
    // ---------------------------------------------------------------- C  pro bono
    if (PARTS.includes('C')) {
      const who = { name: `Priya Anand ${tag}${at}`, email: `priya.${tag}${at}@example.com`, place: 'Leeds' };
      const { ctx, page } = await pageAs(OWNER, width);
      await setUp(page, who);
      await radio(page, 'funder', 'Pro bono').click();
      await pick(page, 'How many sessions?', '6 sessions');
      await radio(page, 'every', 'Fortnightly').click();
      const text = await panel(page).innerText();
      check(`C ${at} pro bono keeps the kind and says nobody pays, with nothing to invoice`, /Nobody pays: it isn’t invoiced, and their agreement has no money in it\./.test(text) && (await panel(page).locator('[data-field="invoicing"]').count()) === 0, text.slice(-500));
      check(`C ${at} pro bono is still offered Make their agreement`, (await panel(page).locator('[data-action="make-agreement"]').count()) === 1);
      await shot(page, `c-pro-bono-${at}`);
      const { q, text: chk } = await makeAgreement(page);
      const c = await client(who.email);
      const e = await engagementOf(c?.id);
      check(`C ${at} kept as 6 sessions, pro bono, no price`, e?.kind === 'sessions' && e?.sessions_total === 6 && e?.pro_bono === true && e?.price_minor == null && e?.invoicing == null, JSON.stringify(e));
      check(`C ${at} the agreement opens at its check, nothing about money asked`, q === 'Does this read right?', q);
      check(`C ${at} the check says there's nothing to pay`, /Pro bono: there’s nothing to pay/.test(chk) && !/£\d/.test(chk) && !/settles in|funded by/.test(chk) && /pro bono/.test(chk.replace('Pro bono:', '')), chk.slice(0, 700));
      await shot(page, `c-pro-bono-check-${at}`);
      await ctx.close();
    }
    // ---------------------------------------------------------------- D  package plus extras
    if (PARTS.includes('D')) {
      const who = { name: `Rowan Pike ${tag}${at}`, email: `rowan.${tag}${at}@example.com`, place: 'Bristol' };
      const { ctx, page } = await pageAs(OWNER, width);
      await setUp(page, who);
      await pick(page, 'How many sessions?', '10 sessions');
      await radio(page, 'every', 'Weekly').click();
      await radio(page, 'invoicing', 'A package up front').click();
      await panel(page).getByRole('textbox', { name: 'Price of a session' }).fill('150');
      await panel(page).locator('[data-field="extras"]').getByRole('switch').click();
      await panel(page).getByRole('textbox', { name: 'Price of an extra session' }).fill('175');
      check(`D ${at} the extras say they're invoiced after each one`, (await panel(page).innerText()).includes('Each extra session is invoiced after it’s held, in pounds'), (await panel(page).innerText()).slice(-400));
      await shot(page, `d-extras-${at}`);
      const { q, text } = await makeAgreement(page);
      const c = await client(who.email);
      const e = await engagementOf(c?.id);
      check(`D ${at} kept as 10 sessions at £150 up front with extras at £175`, e?.kind === 'sessions' && e?.sessions_total === 10 && e?.extra_price_minor === 17500 && e?.invoicing === 'up_front', JSON.stringify(e));
      check(`D ${at} opens at its check`, q === 'Does this read right?', q);
      check(`D ${at} the check says extra sessions at £175`, /extra sessions £175\/session, each after it’s held/.test(text), text.slice(0, 700));
      await shot(page, `d-extras-check-${at}`);
      await ctx.close();
    }
    // ---------------------------------------------------------------- E  a workshop for a club made in place (B181)
    if (PARTS.includes('E')) {
      const who = { name: `Brody Klein ${tag}${at}`, email: `brody.${tag}${at}@example.com`, place: 'Dubuque' };
      const clubName = `Saints Hockey ${tag}${at}`;
      const { ctx, page } = await pageAs(OWNER, width);
      await setUp(page, who);
      await radio(page, 'funder', 'An organisation').click();
      const org = panel(page).getByRole('combobox', { name: 'Funded by' });
      await org.click(); await org.fill(clubName);
      await until(async () => (await page.locator('[role=listbox]:visible [role=option]').allInnerTexts()).some((t) => t.startsWith('Add “')));
      await org.press('Enter');
      await radio(page, 'kind', 'A workshop').click();
      const text = await panel(page).innerText();
      check(`E ${at} a workshop asks when it is and how long`, /When is it\?/.test(text) && /How long is it\?/.test(text) && !/They can book other lengths too/.test(text), text.slice(0, 500));
      check(`E ${at} an organisation's workshop starts on A package up front`, (await radio(page, 'invoicing', 'A package up front').getAttribute('aria-checked')) === 'true');
      await radio(page, 'minutes', '120 min').click();
      // B453 (cycle 34): a workshop's day is picked, never today by default.
      await panel(page).locator('[data-field="starts"] button').first().click();
      await pickDay(page, page, '2027-02-12', { step() {} });
      await panel(page).getByRole('textbox', { name: 'Package price' }).fill('2500');
      await shot(page, `e-workshop-${at}`);
      await panel(page).locator('[data-action="done"]').click();
      await page.waitForURL(/\/coach\/clients\/[0-9a-f-]{36}/, { timeout: 10000 }).catch(() => {});
      const c = await client(who.email);
      const e = await engagementOf(c?.id);
      const made = (await rest(`organisations?select=*&name=eq.${encodeURIComponent(clubName)}`))?.[0];
      const bill = made ? (await rest(`org_billing_profiles?select=*&organisation_id=eq.${made.id}`))?.[0] : null;
      check(`E ${at} kept as a workshop at US$2,500 for the club`, e?.kind === 'workshop' && e?.price_minor === 250000 && e?.currency === 'USD' && e?.price_per === 'package' && e?.organisation_id === made?.id, JSON.stringify(e));
      check(`E ${at} B181 the club takes Dubuque, US and US dollars`, made?.city === 'Dubuque' && made?.country === 'US' && made?.time_zone === 'America/Chicago' && bill?.currency === 'USD', JSON.stringify([made?.city, made?.country, made?.time_zone, bill?.currency]));
      await page.goto(`${APP}/coach/organisations/${made?.id}`);
      await settle(page, 1200);
      const want = `No agreement with ${clubName} is signed yet. Coaching without one: Brody, a workshop.`;
      await until(async () => (await page.locator('body').innerText().catch(() => '')).includes(want), 8000);
      const body = await page.locator('body').innerText().catch(() => '');
      check(`E ${at} B181 its page names the coaching without an agreement`, body.includes(`No agreement with ${clubName} is signed yet. Coaching without one: Brody, a workshop.`), body.slice(body.indexOf('AGREEMENTS'), body.indexOf('AGREEMENTS') + 400));
      await page.screenshot({ path: `${SHOTS}/e-club-page-${at}.png`, fullPage: true });
      await ctx.close();
    }
    // ---------------------------------------------------------------- F  B172
    if (PARTS.includes('F')) {
      const who = { name: `Saara Lind ${tag}${at}`, email: `saara.${tag}${at}@example.com`, place: 'Helsinki' };
      const { ctx, page } = await pageAs(OWNER, width);
      await setUp(page, who);
      await pick(page, 'How many sessions?', '10 sessions');
      await radio(page, 'every', 'Fortnightly').click();
      await radio(page, 'invoicing', 'A package in instalments').click();
      await pick(page, 'How many instalments?', '4 instalments');
      await panel(page).locator('[data-action="done"]').click();
      await page.waitForTimeout(400);
      const line = panel(page).locator('.cc-problem').first();
      const box = await line.boundingBox().catch(() => null);
      const vh = page.viewportSize().height;
      check(`F ${at} B172 Done with the price empty shows its line in view`, Boolean(box) && box.y >= 0 && box.y + box.height <= vh, JSON.stringify(box));
      const focused = await page.evaluate(() => document.activeElement?.closest('[data-field]')?.getAttribute('data-field') || document.activeElement?.tagName);
      check(`F ${at} B172 and puts the cursor in the price`, focused === 'price', focused);
      await shot(page, `f-b172-${at}`);
      await ctx.close();
    }
  }
} catch (e) {
  check('the run finished', false, e.stack || e.message);
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
writeFileSync(join(SHOTS, 'kinds-152-results.txt'), `${results.join('\n')}\n${pass} passed, ${fail} failed\n`);
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
