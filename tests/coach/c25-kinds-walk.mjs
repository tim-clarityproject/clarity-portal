// Cycle 25's run-through of the engagement kinds (working rule 13; NEXT.md 9 Dec 08:22: "the kinds rows stay partly
// until the Chicago US$ test person walks them a second time"), on the LOCAL STAND-IN only. A coach persona from
// tests/personas/coaches (PERSONA=c04: Joaquín Hallorann, Chicago, US dollars, the device in Chicago; PERSONA=c01: the
// owner's London practice, pounds) sets up one client of each kind through Add client as a coach would, start to finish:
// a monthly retainer, a block of hours priced as the block, pro bono, a package plus extras, and a workshop shared with an
// organisation; then opens the client's page. Every screen is kept (full page) with the taps counted, and what each
// screen said is written to walk-<persona>.json beside the shots, for the report's run-through table.
//
//   tests/suites/run-suites.mjs --only c25-kinds-walk
// Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { pickCount } from './quickPick.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54630';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4363').replace(/\/$/, '');
const PERSONA = process.env.PERSONA || 'c04';
const SHOTS = join(process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle25-shots/kinds'), `walk-${PERSONA}`);
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This walk runs on the local stand-in only.'); process.exit(2); }
mkdirSync(SHOTS, { recursive: true });
const persona = JSON.parse(readFileSync(new URL(`../personas/coaches/${PERSONA === 'c04' ? 'c04-coach-abroad' : 'c01-owner-practice'}.json`, import.meta.url), 'utf8'));
const US = PERSONA === 'c04';
const ZONE = US ? 'America/Chicago' : 'Europe/London';
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);
const rest = async (path) => (await fetch(`${API}/rest/v1/${path}`, { headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}` } })).json().catch(() => null);
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };

const walk = { persona: persona.name, kind: persona.kind, zone: ZONE, runs: [] };
let fail = 0;
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: ZONE });
  const s = await (await fetch(`${API}/__session?email=${encodeURIComponent(OWNER)}`)).json();
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const radio = (page, field, name) => panel(page).locator(`[data-field="${field}"]`).getByRole('radio', { name, exact: true }).first();

async function oneKind(width, kind, fill) {
  const run = { kind, width, taps: 0, screens: [], kept: null };
  const { ctx, page } = await pageAs(width);
  const tap = async (loc) => { await loc.click(); run.taps += 1; await page.waitForTimeout(200); };
  const type = async (loc, v) => { await loc.fill(v); run.taps += 1; };
  const screen = async (name) => {
    const file = `${kind}-${name}-${width}.png`;
    await page.screenshot({ path: join(SHOTS, file), fullPage: true });
    run.screens.push({ name, file, said: (await panel(page).innerText().catch(() => page.locator('main').innerText().catch(() => ''))).replace(/\s+/g, ' ').slice(0, 900) });
  };
  try {
    const person = { retainer: 'Odile Marchetti', block: 'Marisol Duarte', probono: 'Priya Anand', extras: 'Rowan Pike', workshop: 'Brody Klein' }[kind];
    const email = `${kind}.${PERSONA}.${tag}${width}@example.com`;
    await page.goto(`${APP}/coach/clients`);
    await page.waitForSelector('.cc-app');
    await page.waitForTimeout(1200);
    await tap(page.locator('.ds-addlink[aria-label="Add a client"]').first());
    await panel(page).locator('[data-step="who"]').waitFor();
    await type(panel(page).getByLabel('Name', { exact: true }), `${person} ${tag}${width}`);
    await type(panel(page).getByLabel('Email', { exact: true }), email);
    const place = US ? (kind === 'workshop' ? 'Dubuque' : 'Chicago') : 'London';
    const box = panel(page).getByRole('combobox', { name: 'Time zone' });
    await tap(box); await type(box, place);
    await until(async () => (await page.locator('[role=listbox]:visible [role=option]').first().innerText().catch(() => '')).startsWith(place));
    await box.press('Enter'); run.taps += 1;
    await screen('who');
    await tap(panel(page).locator('[data-action="add-client"]'));
    await until(async () => (await panel(page).locator('[data-step]').getAttribute('data-step')) === 'coaching');
    await fill(page, { tap, type, screen });
    await screen('coaching');
    await tap(panel(page).locator('[data-action="done"]').first());
    await page.waitForTimeout(1200);
    const problem = await panel(page).locator('.cc-problem').first().innerText().catch(() => '');
    if (problem) { run.stoppedAt = problem; fail += 1; }
    const c = await until(async () => (await rest(`client_profiles?select=id&email=eq.${encodeURIComponent(email)}`))?.[0]);
    const e = c ? await until(async () => (await rest(`engagements?select=*&profile_id=eq.${c.id}`))?.[0]) : null;
    run.kept = e ? { kind: e.kind, invoicing: e.invoicing, price_minor: e.price_minor, price_per: e.price_per, currency: e.currency, pro_bono: e.pro_bono, extra: e.extra_price_minor, split: e.split_percent, hours: e.time_credit_minutes } : null;
    if (c) {
      await page.goto(`${APP}/coach/clients/${c.id}`);
      await page.waitForSelector('.cc-app');
      await page.waitForTimeout(1500);
      const head = page.getByRole('button', { name: /^Engagement/ }).first();
      if ((await head.getAttribute('aria-expanded').catch(() => 'true')) !== 'true') await head.click().catch(() => {});
      await page.waitForTimeout(800);
      await screen('client-page');
    }
  } catch (err) {
    run.error = String(err.message || err).slice(0, 300);
    fail += 1;
  }
  walk.runs.push(run);
  await ctx.close();
}

const money = (us, gb) => (US ? us : gb);
try {
  for (const width of SIZES) {
    await oneKind(width, 'retainer', async (page, { tap, type }) => {
      await tap(radio(page, 'kind', 'A monthly retainer'));
      await tap(radio(page, 'perMonth', '2'));
      await type(panel(page).getByRole('textbox', { name: 'Monthly price' }), money('1500', '1200'));
    });
    await oneKind(width, 'block', async (page, { tap, type, screen }) => {
      await tap(radio(page, 'kind', 'A block of hours'));
      await pickCount(page, panel(page), 'How many hours?', '20 hours');
      await tap(radio(page, 'invoicing', 'A package up front'));
      await screen('block-rate');
      await tap(radio(page, 'block-price-by', 'Price for the block'));
      await type(panel(page).getByRole('textbox', { name: 'Price for the block' }), money('4000', '3000'));
    });
    await oneKind(width, 'probono', async (page, { tap }) => {
      await tap(radio(page, 'funder', 'Pro bono'));
      await pickCount(page, panel(page), 'How many sessions?', '6 sessions');
      await tap(radio(page, 'every', 'Fortnightly'));
    });
    await oneKind(width, 'extras', async (page, { tap, type }) => {
      await pickCount(page, panel(page), 'How many sessions?', '10 sessions');
      await tap(radio(page, 'every', 'Weekly'));
      await tap(radio(page, 'invoicing', 'A package up front'));
      await type(panel(page).getByRole('textbox', { name: 'Price of a session' }), money('200', '150'));
      await tap(panel(page).locator('[data-field="extras"]').getByRole('switch'));
      await type(panel(page).getByRole('textbox', { name: 'Price of an extra session' }), money('225', '175'));
    });
    await oneKind(width, 'workshop', async (page, { tap, type, screen }) => {
      await tap(radio(page, 'funder', 'Both'));
      const org = panel(page).getByRole('combobox', { name: 'Funded by' });
      await tap(org); await type(org, 'Harbour Rowing');
      await until(async () => (await page.locator('[role=listbox]:visible [role=option]').allInnerTexts()).some((t) => t.startsWith('Harbour Rowing')));
      await tap(page.locator('[role=listbox]:visible [role=option]', { hasText: 'Harbour Rowing' }).first());
      await tap(radio(page, 'kind', 'A workshop'));
      await tap(radio(page, 'minutes', '120 min'));
      await tap(radio(page, 'invoicing', 'A deposit, then the rest'));
      await tap(radio(page, 'deposit', '30%'));
      await type(panel(page).getByRole('textbox', { name: 'Package price' }), money('3000', '2500'));
      await screen('workshop-split');
    });
  }
} finally {
  await browser.close();
}
walk.pageErrors = errors;
writeFileSync(join(SHOTS, `walk-${PERSONA}.json`), JSON.stringify(walk, null, 2));
for (const r of walk.runs) console.log(`${r.kind} ${r.width}: ${r.taps} taps${r.stoppedAt ? `, stopped: ${r.stoppedAt}` : ''}${r.error ? `, error: ${r.error}` : ''}, kept ${JSON.stringify(r.kept)}`);
console.log(`${walk.runs.length - fail} walked, ${fail} stopped; ${errors.length} page errors`);
process.exit(fail || errors.length ? 1 : 0);
