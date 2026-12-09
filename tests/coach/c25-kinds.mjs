// Cycle 25, the engagement kinds finished, in the browser, on the LOCAL STAND-IN only (NEXT.md 9 Dec 08:22, "Answers" 2
// and 4). Tim's situations, invented names, each part at 1280 and 390 (SIZES=1280,390):
//   A  Joaquín Reyes (Chicago) buys a 6-hour block in US dollars: three sessions marked held from the calendar come off
//      at their own lengths (60, 90, 30); a fourth cancelled late never asks its length and comes off at its booked 60
//      (the standard late-cancel term); "2 of 6 hours left" on his page and in Clients; Needs you says "Joaquín has 2
//      hours left. Offer a new block?" and opens his page
//   B  a block priced as the block: up front, instalments or a deposit (never per session), "One invoice for the whole
//      block", "Price for the block" US$4,000 for 20 hours, the sum "20 hours × US$200 = US$4,000"; kept as the block
//   C  a retainer: "Each month in advance" ticked already ("At the end of each month" the other way, never "Monthly"); saved, its first month is drafted on his page
//   D  extras: the note in US dollars for a US$ package; a fixed period offers extras only with a number a month
//   E  a workshop funded 60% by Harbour Rowing (Both) with a deposit: the organisation's and the client's deposits drafted
//   F  the one Length menu on a session's page: the engagement's lengths, 30 to 120 minutes, Other… (B179)
//
//   tests/suites/run-suites.mjs --only c25-kinds   (or LOCAL_SUPABASE_URL=… APP_URL=… node --import ./tests/scores/register.mjs tests/coach/c25-kinds.mjs)
// Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { pickCount } from './quickPick.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54630';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4363').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle25-shots/kinds');
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = (process.env.PARTS || 'A,B,C,D,E,F').split(',');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const md5uuid = (s) => createHash('md5').update(s).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
const ALEX = md5uuid('standing-coachrow-owner');
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);

let pass = 0; let fail = 0;
const results = [];
const check = (name, ok, said = '') => { results.push(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const H = { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}` };
const rest = async (path) => (await fetch(`${API}/rest/v1/${path}`, { headers: H })).json().catch(() => null);
const post = async (table, row) => {
  const r = await fetch(`${API}/rest/v1/${table}`, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify(row) });
  const out = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${table}: ${r.status} ${JSON.stringify(out).slice(0, 200)}`);
  return Array.isArray(out) ? out[0] : out;
};
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const dayAgo = (days, hour = 15) => { const d = new Date(Date.now() - days * 86400000); d.setUTCHours(hour, 0, 0, 0); return d.toISOString(); };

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
const step = (page) => panel(page).locator('[data-step]').getAttribute('data-step');
const radio = (page, field, name) => panel(page).locator(`[data-field="${field}"]`).getByRole('radio', { name, exact: true }).first();
const client = async (email) => (await rest(`client_profiles?select=*&email=eq.${encodeURIComponent(email)}`))?.[0] || null;
const engagementOf = async (id, ok = () => true) => until(async () => { const r = (await rest(`engagements?select=*&profile_id=eq.${id}`))?.[0]; return r && ok(r) ? r : null; });
const go = async (page, path) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app'); await settle(page, 1200); };

async function setUp(page, { name, email, place }) {
  await go(page, '/coach/clients');
  await page.locator('.ds-addlink[aria-label="Add a client"]').first().click();
  await panel(page).locator('[data-step="who"]').waitFor();
  await panel(page).getByLabel('Name', { exact: true }).fill(name);
  await panel(page).getByLabel('Email', { exact: true }).fill(email);
  const box = panel(page).getByRole('combobox', { name: 'Time zone' });
  await box.click(); await box.fill(place);
  await until(async () => (await page.locator('[role=listbox]:visible [role=option]').first().innerText().catch(() => '')).startsWith(place));
  await box.press('Enter');
  await panel(page).locator('[data-action="add-client"]').click();
  await until(async () => (await step(page)) === 'coaching');
}
async function seeded(width, part, engagement) {
  const id = randomUUID();
  await post('client_profiles', { id, coach_id: ALEX, user_id: null, name: `${part.name} ${tag}${width}`, email: `${part.mail}.${tag}${width}@example.com`, time_zone: part.zone, status: 'active', getting_started: {}, created_by: md5uuid('standing-coach-owner') });
  const e = await post('engagements', { id: randomUUID(), coach_id: ALEX, profile_id: id, status: 'active', default_minutes: 60, starts_on: new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10), ...engagement });
  return { id, e };
}
async function hoursOnPage(page, id) {
  await go(page, `/coach/clients/${id}`);
  const card = page.locator('[data-part="block-left"]').first();
  await card.waitFor({ timeout: 15000 }).catch(() => {});
  return (await card.innerText().catch(() => '')).replace(/\s+/g, ' ');
}

try {
  for (const width of SIZES) {
    const at = `${width}`;
    // ---------------------------------------------------------------- A  the draw-down
    if (PARTS.includes('A')) {
      const { id } = await seeded(width, { name: 'Joaquín Reyes', mail: 'joaquin', zone: 'America/Chicago' }, { kind: 'hours', time_credit_minutes: 360, currency: 'USD', price_minor: 20000, price_per: 'hour', invoicing: 'up_front' });
      const lengths = [60, 90, 30];
      const sessions = [];
      for (const [i, m] of lengths.entries()) sessions.push(await post('coach_sessions', { id: randomUUID(), coach_id: ALEX, profile_id: id, kind: 'coaching', starts_at: dayAgo(6 - i), minutes: m, place: 'Zoom' }));
      const late = await post('coach_sessions', { id: randomUUID(), coach_id: ALEX, profile_id: id, kind: 'coaching', starts_at: dayAgo(2), minutes: 60, place: 'Zoom' });
      const { ctx, page } = await pageAs(OWNER, width);
      let text = await hoursOnPage(page, id);
      check(`A ${at} the block starts at 6 of 6 hours left`, /6 of 6 hours left/.test(text), text);
      let left = 360;
      for (const [i, s] of sessions.entries()) {
        await go(page, `/coach/calendar?item=${s.id}`);
        const happened = panel(page).getByRole('radio', { name: 'It happened', exact: true });
        await happened.waitFor({ timeout: 15000 });
        if (i === 0) await shot(page, `a-what-happened-${at}`);
        await happened.click();
        await until(async () => (await rest(`coach_sessions?select=outcome&id=eq.${s.id}`))?.[0]?.outcome === 'held');
        left -= lengths[i];
        text = await hoursOnPage(page, id);
        const want = left % 60 === 0 ? `${left / 60} of 6 hours left` : `${Math.floor(left / 60)} hours ${left % 60} minutes of 6 hours left`;
        check(`A ${at} held session ${i + 1} (${lengths[i]} minutes) comes off at its length: "${want}"`, text.includes(want), text);
      }
      await shot(page, `a-after-three-${at}`);
      // The fourth, cancelled late on its own page: no length asked; the standard term counts it at its booked 60.
      await go(page, `/coach/sessions/${late.id}`);
      const what = page.getByRole('combobox', { name: /^What happened/ }).first();
      await what.click(); await page.waitForTimeout(250);
      await page.getByRole('option', { name: /^Cancelled with under 24 hours/ }).click();
      await page.waitForTimeout(400);
      check(`A ${at} a late cancellation never asks its length`, (await page.locator('[data-field="session-length"]').count()) === 0);
      await shot(page, `a-late-cancel-${at}`);
      await page.getByRole('button', { name: 'Save', exact: true }).first().click();
      await until(async () => (await rest(`coach_sessions?select=outcome&id=eq.${late.id}`))?.[0]?.outcome === 'late_cancel');
      text = await hoursOnPage(page, id);
      check(`A ${at} the late cancellation comes off at its booked hour: "2 of 6 hours left"`, text.includes('2 of 6 hours left'), text);
      await shot(page, `a-two-left-${at}`);
      // Needs you (its page lists every row; Today shows the first five).
      await go(page, '/coach/needs-you');
      const row = page.getByText('Joaquín has 2 hours left. Offer a new block?').first();
      check(`A ${at} Needs you: "Joaquín has 2 hours left. Offer a new block?"`, Boolean(await until(async () => (await row.count()) > 0, 15000)));
      await shot(page, `a-needs-you-${at}`);
      if (await row.count()) {
        await row.click();
        await page.waitForTimeout(500);
        // The page shows the row's detail beside the list (Today's card opens the client's page straight away).
        const open = page.getByRole('button', { name: 'Open their page' }).first();
        if (!page.url().includes(`/coach/clients/${id}`) && await open.count()) { await shot(page, `a-needs-you-detail-${at}`); await open.click(); }
        check(`A ${at} the row opens his page`, Boolean(await until(async () => page.url().includes(`/coach/clients/${id}`), 8000)), page.url());
      }
      // Clients.
      await go(page, '/coach/clients');
      const search = page.getByRole('searchbox').first();
      if (await search.count()) { await search.fill(`Joaquín Reyes ${tag}${width}`); await page.waitForTimeout(600); }
      const list = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
      check(`A ${at} Clients says "2 of 6 hours left"`, list.includes('2 of 6 hours left'), list.slice(0, 400));
      await shot(page, `a-clients-${at}`);
      await ctx.close();
      // Ended, so the next size's Joaquín is the only one Needs you names.
      await fetch(`${API}/rest/v1/engagements?profile_id=eq.${id}`, { method: 'PATCH', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'ended' }) });
    }
    // ---------------------------------------------------------------- B  the block's price
    if (PARTS.includes('B')) {
      const who = { name: `Marisol Duarte ${tag}${at}`, email: `marisol.${tag}${at}@example.com`, place: 'Chicago' };
      const { ctx, page } = await pageAs(OWNER, width);
      await setUp(page, who);
      await radio(page, 'kind', 'A block of hours').click();
      await pickCount(page, panel(page), 'How many hours?', '20 hours');
      const ways = await panel(page).locator('[data-field="invoicing"]').getByRole('radio').allInnerTexts();
      check(`B ${at} a block is paid for in advance, never per session`, ways.join('|') === 'A package up front|A package in instalments|A deposit, then the rest', ways.join('|'));
      await radio(page, 'invoicing', 'A package up front').click();
      check(`B ${at} "One invoice for the whole block"`, (await panel(page).innerText()).includes('One invoice for the whole block'));
      const by = await panel(page).locator('[data-field="block-price-by"]').getByRole('radio').allInnerTexts();
      check(`B ${at} the two-way pick: Hourly rate or Price for the block`, by.join('|') === 'Hourly rate|Price for the block', by.join('|'));
      await radio(page, 'block-price-by', 'Price for the block').click();
      await panel(page).getByRole('textbox', { name: 'Price for the block' }).fill('4000');
      const line = await until(async () => (await panel(page).locator('[data-line="price-summary"]').innerText().catch(() => '')) || null, 4000);
      check(`B ${at} the sum: "20 hours × US$200 = US$4,000"`, line === '20 hours × US$200 = US$4,000, in US dollars.', line);
      // Switched back to the rate, the price carries across.
      await radio(page, 'block-price-by', 'Hourly rate').click();
      const rate = await panel(page).getByRole('textbox', { name: 'Hourly rate' }).inputValue().catch(() => '');
      check(`B ${at} switching to Hourly rate works out US$200`, /^(US\$)?200(\.00)?$/.test(rate.trim()), rate);
      await radio(page, 'block-price-by', 'Price for the block').click();
      await shot(page, `b-block-price-${at}`);
      await panel(page).locator('[data-action="done"]').first().click();
      const c = await until(() => client(who.email));
      const e = await engagementOf(c?.id, (r) => r.invoicing);
      check(`B ${at} kept as 20 hours, US$4,000 for the block, up front`, e?.time_credit_minutes === 1200 && e?.price_minor === 400000 && e?.price_per === 'package' && e?.invoicing === 'up_front' && e?.currency === 'USD', JSON.stringify(e).slice(0, 300));
      await ctx.close();
    }
    // ---------------------------------------------------------------- C  the retainer
    if (PARTS.includes('C')) {
      const who = { name: `Odile Marchetti ${tag}${at}`, email: `odile.${tag}${at}@example.com`, place: 'London' };
      const { ctx, page } = await pageAs(OWNER, width);
      await setUp(page, who);
      await radio(page, 'kind', 'A monthly retainer').click();
      await radio(page, 'perMonth', '2').click();
      const ways = await panel(page).locator('[data-field="invoicing"]').getByRole('radio').allInnerTexts();
      const ticked = await radio(page, 'invoicing', 'Each month in advance').getAttribute('aria-checked');
      check(`C ${at} a retainer's "Each month in advance" is ticked, and billing after reads "At the end of each month", never "Monthly"`, ways.join('|') === 'Each month in advance|At the end of each month' && ticked === 'true', `${ways.join('|')} ${ticked}`);
      await panel(page).getByRole('textbox', { name: 'Monthly price' }).fill('1200');
      await shot(page, `c-retainer-${at}`);
      await panel(page).locator('[data-action="done"]').first().click();
      const c = await until(() => client(who.email));
      const e = await engagementOf(c?.id, (r) => r.invoicing);
      check(`C ${at} kept as each month in advance at £1,200`, e?.invoicing === 'monthly_advance' && e?.price_minor === 120000 && e?.price_per === 'month', JSON.stringify(e).slice(0, 300));
      await go(page, `/coach/clients/${c?.id}`);
      const head = page.getByRole('button', { name: /^Engagement/ }).first();
      if ((await head.getAttribute('aria-expanded').catch(() => 'true')) !== 'true') await head.click();
      const drafted = await until(async () => (await page.locator('[data-part="engagement-invoicing"]').innerText().catch(() => '')).replace(/\s+/g, ' ') || null, 15000);
      check(`C ${at} this month's invoice is drafted from the engagement by itself`, /in advance/i.test(drafted || ''), drafted);
      await shot(page, `c-retainer-drafted-${at}`);
      await ctx.close();
    }
    // ---------------------------------------------------------------- D  extras
    if (PARTS.includes('D')) {
      const who = { name: `Teodoro Vance ${tag}${at}`, email: `teo.${tag}${at}@example.com`, place: 'Chicago' };
      const { ctx, page } = await pageAs(OWNER, width);
      await setUp(page, who);
      await pickCount(page, panel(page), 'How many sessions?', '10 sessions');
      await radio(page, 'every', 'Weekly').click();
      await radio(page, 'invoicing', 'A package up front').click();
      await panel(page).getByRole('textbox', { name: 'Price of a session' }).fill('175');
      await panel(page).locator('[data-field="extras"]').getByRole('switch').click();
      await panel(page).getByRole('textbox', { name: 'Price of an extra session' }).fill('200');
      const txt = await panel(page).innerText();
      check(`D ${at} the extras' note is in US dollars, never pounds`, txt.includes('Each extra session is invoiced after it’s held, in US dollars.') && !txt.includes('held, in pounds'), txt.slice(-400));
      await shot(page, `d-extras-usd-${at}`);
      // A fixed period: no extras with no number a month; offered with each month in advance's number.
      await radio(page, 'kind', 'A fixed period').click();
      await page.waitForTimeout(200);
      check(`D ${at} a fixed period with no number a month offers no extras`, (await panel(page).locator('[data-field="extras"]').count()) === 0);
      await radio(page, 'invoicing', 'Each month in advance').click();
      await page.waitForTimeout(200);
      check(`D ${at} a fixed period with a number a month offers extras`, (await panel(page).locator('[data-field="extras"]').count()) === 1);
      await shot(page, `d-fixed-extras-${at}`);
      await ctx.close();
    }
    // ---------------------------------------------------------------- E  a workshop split, a deposit then the rest
    if (PARTS.includes('E')) {
      // Harbour Rowing, a standing organisation of Alex Morgan's practice (the seed's part 6).
      const orgId = '5eed0600-0003-4000-8000-000000000002';
      const { id } = await seeded(width, { name: 'Brody Klein', mail: 'brody', zone: 'America/Chicago' }, {
        kind: 'workshop', default_minutes: 180, starts_on: new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10), organisation_id: orgId, funded_by: 'Harbour Rowing', split_percent: 60,
        invoicing: 'deposit', deposit_percent: 30, price_minor: 300000, price_per: 'package', currency: 'USD', rest_due_on: new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10),
      });
      const { ctx, page } = await pageAs(OWNER, width);
      await go(page, `/coach/clients/${id}`);
      const head = page.getByRole('button', { name: /^Engagement/ }).first();
      if ((await head.getAttribute('aria-expanded').catch(() => 'true')) !== 'true') await head.click();
      const inv = await until(async () => { const t = (await page.locator('[data-part="engagement-invoicing"]').innerText().catch(() => '')).replace(/\s+/g, ' '); return /60%/.test(t) && /40%/.test(t) ? t : null; }, 15000);
      check(`E ${at} the workshop's deposit is drafted to Harbour Rowing (60%) and to Brody (40%)`, Boolean(inv), inv);
      // Edit engagement shows Both and the deposit.
      await page.locator('[data-action="edit-engagement"]').first().click();
      await panel(page).waitFor();
      check(`E ${at} Edit engagement keeps Both and the deposit`, (await radio(page, 'funder', 'Both').getAttribute('aria-checked')) === 'true' && (await radio(page, 'invoicing', 'A deposit, then the rest').getAttribute('aria-checked')) === 'true');
      await shot(page, `e-workshop-split-${at}`);
      await ctx.close();
    }
    // ---------------------------------------------------------------- F  the one Length menu
    if (PARTS.includes('F')) {
      const { id, e: eng } = await seeded(width, { name: 'Ines Galvan', mail: 'ines', zone: 'America/Chicago' }, { kind: 'sessions', sessions_total: 6, session_lengths: [45, 60], default_minutes: 45 });
      const s = await post('coach_sessions', { id: randomUUID(), coach_id: ALEX, profile_id: id, engagement_id: eng.id, kind: 'coaching', starts_at: dayAgo(1), minutes: 45, place: 'Zoom' });
      const { ctx, page } = await pageAs(OWNER, width);
      await go(page, `/coach/sessions/${s.id}`);
      const box = page.getByRole('combobox', { name: /^Length/ }).first();
      check(`F ${at} one "Length" drop-down`, (await box.count()) === 1 && (await page.locator('[data-field="session-length"] [role=radio]').count()) === 0);
      await box.click(); await page.waitForTimeout(300);
      const opts = await page.getByRole('option').allInnerTexts();
      check(`F ${at} the engagement's lengths first, then 30 to 120 minutes, then Other…`, opts.join('|') === '45 minutes|1 hour|30 minutes|1 hour 15 minutes|1 hour 30 minutes|2 hours|Other…', opts.join('|'));
      await shot(page, `f-length-menu-${at}`);
      await page.getByRole('option', { name: 'Other…', exact: true }).click();
      await page.waitForTimeout(300);
      await page.getByRole('combobox', { name: /^Other length/ }).click();
      await page.getByRole('option', { name: '1 hour 45 minutes', exact: true }).click();
      const kept = await until(async () => (await rest(`coach_sessions?select=minutes&id=eq.${s.id}`))?.[0]?.minutes === 105, 8000);
      check(`F ${at} Other… picks 105 minutes in 15-minute steps, never typed`, Boolean(kept) && (await page.locator('[data-field="session-length"] input[type=number], [data-field="session-length"] input[type=text]').count()) === 0);
      await ctx.close();
    }
  }
} catch (e) {
  check('the run finished', false, e.stack || e.message);
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
writeFileSync(join(SHOTS, 'c25-kinds-results.txt'), `${results.join('\n')}\n${pass} passed, ${fail} failed\n`);
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
