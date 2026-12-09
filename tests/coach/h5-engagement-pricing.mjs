// Cycle 6, h5: package prices, deposits, ongoing's monthly price and the per-session agreement (NEXT.md 8 Dec 08:35
// answer 2; 04:25 answer 3, SU), walked in the browser as the owner coach would, on the LOCAL STAND-IN only. Tim's own
// situations, invented names, at 1280 and 390 (SIZES), each walked twice in a run (RUNS, default 2):
//   F  Odile Marchetti, in Leeds: a fixed period of 6 months at a package price of £3,000, a deposit of £500 (Other,
//      an amount), the rest later. Her page drafts the deposit and the rest; the agreement made from it says £3,000.
//   O  Tobias Wrenfield, in Toronto: ongoing, every 2 weeks, C$900 a month, each month in advance. His page drafts the
//      month's invoice at C$900, one line, nothing about sessions; the agreement's fee is C$900/month.
//   P  Inés Calloway, in Madrid: per session (books when she likes), 90 minutes, €180 a session, invoiced per session.
//      The agreement made from it says no fixed term and nothing "in all", is never 6-month terms, and asks nothing.
//
//   POSTGREST_BIN=… STANDIN_SENT=<file> node tests/scale/stack.mjs --snapshot <parts 5 and 6> --port <api> &
//   (a build against that stand-in served by tests/phase4/serve-build.mjs on <app>)
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/h5-engagement-pricing.mjs
// Or through the suite runner: tests/suites/run-suites.mjs --only h5-engagement-pricing. Browsers are muted.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54600';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4617').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || join(tmpdir(), 'h5-engagement-pricing-shots');
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const RUNS = Number(process.env.RUNS || 2);
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });

let pass = 0; let fail = 0;
const walked = [];
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).replace(/\s+/g, ' ').slice(0, 400)}` : ''}`); } };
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
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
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
const listed = (page) => page.locator('[role=listbox]:visible [role=option]');
const radio = (page, field, name) => panel(page).locator(`[data-field="${field}"]`).getByRole('radio', { name, exact: true }).first();

async function setUp(page, who) {
  await page.goto(`${APP}/coach/clients`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1200);
  await page.locator('.ds-addlink[aria-label="Add a client"]').first().click();
  await panel(page).locator('[data-step="who"]').waitFor();
  await panel(page).getByLabel('Name', { exact: true }).fill(who.name);
  await panel(page).getByLabel('Email', { exact: true }).fill(who.email);
  const box = panel(page).getByRole('combobox', { name: 'Time zone' });
  await box.click(); await box.fill(who.place);
  await until(async () => (await listed(page).first().innerText().catch(() => '')).startsWith(who.place));
  await box.press('Enter');
  await panel(page).locator('[data-action="add-client"]').click();
  await until(async () => (await panel(page).locator('[data-step]').first().getAttribute('data-step')) === 'coaching');
}
async function money(page, field, figure, currency) {
  const scope = panel(page).locator(`[data-field="${field}"]`).first();
  await scope.locator('input').first().fill(String(figure));
  const shown = (await panel(page).locator('[data-field="currency"]').first().getAttribute('data-currency').then((v) => v || '').catch(() => '')).trim();
  if (!shown.includes(currency)) {
    // M30 (cycle 8): the currency shows as "US$ · Edit"; Edit opens the list.
    const edit = panel(page).locator('[data-action="edit-currency"]').first();
    if (await edit.count()) { await edit.click(); await page.locator('.ds-listbox [role="option"]').first().waitFor({ state: 'visible', timeout: 1500 }).catch(() => {}); }
    if (!(await page.locator('.ds-listbox [role="option"]').first().isVisible().catch(() => false))) await panel(page).getByRole('combobox', { name: 'Currency' }).first().click();
    await page.getByRole('option', { name: currency, exact: true }).click();
  }
}
/** Make their agreement, then Next to the check (as a coach checking it would); the questions asked and the check. */
async function toCheck(page) {
  await panel(page).locator('[data-action="make-agreement"]').click();
  const q = async () => (await page.locator('.ds-tool-q').first().innerText().catch(() => '')).trim();
  await until(async () => Boolean(await q()), 15000);
  const asked = [];
  for (let guard = 0; guard < 20; guard += 1) {
    const now = await q();
    if (!now) { await page.waitForTimeout(300); continue; }
    if (asked[asked.length - 1] === now) break;
    asked.push(now);
    await page.waitForTimeout(450);
    if (/^Does this read right\?/.test(now)) return { asked, check: await page.locator('main').innerText() };
    await page.getByRole('button', { name: /^(Next|Back to the check)$/ }).last().click();
    await until(async () => (await q()) !== now, 4000);
  }
  return { asked, check: '' };
}
async function draftsOn(page, profileId) {
  await page.goto(`${APP}/coach/clients/${profileId}`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1200);
  const head = page.getByRole('button', { name: /^Engagement/ }).first();
  if (await head.count() && (await head.getAttribute('aria-expanded')) !== 'true') await head.click();
  const part = page.locator('[data-part="engagement-invoicing"]').first();
  await until(async () => (await part.count()) > 0, 10000);
  return (await part.innerText().catch(() => '')).replace(/\s+/g, ' ');
}
const profileOf = async (email) => (await rest(`client_profiles?select=id&email=eq.${encodeURIComponent(email)}`))?.[0]?.id || null;
const engagementOf = async (id) => (await rest(`engagements?select=*&profile_id=eq.${id}&order=created_at.desc&limit=1`))?.[0] || null;

try {
  for (const width of SIZES) {
    for (let run = 1; run <= RUNS; run += 1) {
      const tag = `${Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4)}${run}`;
      const at = `${width}-run${run}`;
      const { ctx, page } = await pageAs(OWNER, width);
      // ---------------------------------------------------------------- F  a fixed period at a package price, deposit Other
      {
        const who = { name: `Odile Marchetti ${tag}`, email: `odile.${tag}@example.com`, place: 'Leeds' };
        await setUp(page, who);
        await panel(page).getByRole('radio', { name: 'A fixed period' }).click();
        await radio(page, 'runs', '6 months').click();
        await radio(page, 'invoicing', 'A deposit, then the rest').click();
        const label = (await panel(page).locator('[data-field="price"] label').first().innerText()).trim();
        check(`F ${at} the price is asked as the package price`, /^Package price/.test(label), label);
        const deposits = (await panel(page).locator('[data-field="deposit"]').getByRole('radio').allInnerTexts()).map((t) => t.trim());
        check(`F ${at} deposits are 20, 25, 30, 50% and Other`, deposits.join(',') === '20%,25%,30%,50%,Other', deposits.join(','));
        await money(page, 'price', 3000, 'GBP');
        await radio(page, 'deposit', 'Other').click();
        await panel(page).locator('[data-field="deposit-amount"] input').first().fill('500');
        check(`F ${at} the deposit amount has no second currency picker`, (await panel(page).locator('[data-field="deposit-amount"] [data-field="currency"]').count()) === 0);
        await shot(page, `F-${at}-package-price-deposit-other`);
        const id = await (async () => { const r = await toCheck(page); walked.push(`F ${at}: asked ${r.asked.join(' | ')}`); check(`F ${at} the agreement asks only how often (a fixed period doesn't say), then the check`, r.asked.join(' | ') === 'How often will you meet? | Does this read right?', r.asked.join(' | ')); check(`F ${at} the check says the package's £3,000`, /£3,000/.test(r.check), r.check); await shot(page, `F-${at}-agreement-check`); return profileOf(who.email); })();
        const e = await engagementOf(id);
        check(`F ${at} the engagement keeps the package and the deposit amount`, e && e.price_per === 'package' && Number(e.price_minor) === 300000 && Number(e.deposit_minor) === 50000 && e.deposit_percent == null, JSON.stringify(e && { per: e.price_per, p: e.price_minor, dm: e.deposit_minor, dp: e.deposit_percent }));
        const drafts = await draftsOn(page, id);
        check(`F ${at} the client page drafts the £500 deposit and the £2,500 rest`, /£500/.test(drafts) && /£2,500/.test(drafts), drafts);
        const main = await page.locator('main').innerText().catch(() => '');
        check(`F ${at} the engagement says Package price, never Price of a session`, /Package price/.test(main) && !/Price of a session/.test(main), main.slice(0, 300));
        await shot(page, `F-${at}-client-page-drafts`);
      }
      // ---------------------------------------------------------------- O  ongoing at a monthly price, in advance
      {
        const who = { name: `Tobias Wrenfield ${tag}`, email: `tobias.${tag}@example.com`, place: 'Toronto' };
        await setUp(page, who);
        await panel(page).getByRole('radio', { name: 'Ongoing' }).click();
        await radio(page, 'every', 'Fortnightly').click();
        await radio(page, 'minutes', '60 min').click();
        const ways = (await panel(page).locator('[data-field="invoicing"]').getByRole('radio').allInnerTexts()).map((t) => t.trim());
        check(`O ${at} ongoing is never offered a package way`, !ways.some((w) => /package|deposit/i.test(w)), ways.join(', '));
        await radio(page, 'invoicing', 'Each month in advance').click();
        const label = (await panel(page).locator('[data-field="price"] label').first().innerText()).trim();
        check(`O ${at} the price is asked as the monthly price, with no sessions a month`, /^Monthly price/.test(label) && (await panel(page).locator('[data-field="month-count"]').count()) === 0, label);
        await money(page, 'price', 900, 'CAD');
        await shot(page, `O-${at}-monthly-price`);
        const r = await toCheck(page);
        walked.push(`O ${at}: asked ${r.asked.join(' | ')}`);
        check(`O ${at} the agreement's fee is C$900/month`, /C\$900\/month/.test(r.check), r.check);
        await shot(page, `O-${at}-agreement-check`);
        const id = await profileOf(who.email);
        const e = await engagementOf(id);
        check(`O ${at} the engagement keeps a month's price`, e && e.price_per === 'month' && Number(e.price_minor) === 90000 && e.sessions_a_month == null, JSON.stringify(e && { per: e.price_per, p: e.price_minor, n: e.sessions_a_month }));
        const drafts = await draftsOn(page, id);
        check(`O ${at} the month's invoice is drafted at C$900, nothing about sessions`, /coaching, in advance, C\$900/.test(drafts) && !/session/.test(drafts.match(/in advance[^.]*/)?.[0] || ''), drafts);
        await shot(page, `O-${at}-client-page-drafts`);
      }
      // ---------------------------------------------------------------- P  per session: no count, no term
      {
        const who = { name: `Inés Calloway ${tag}`, email: `ines.${tag}@example.com`, place: 'Madrid' };
        await setUp(page, who);
        await panel(page).getByRole('radio', { name: 'Per session: books when they like' }).click();
        await radio(page, 'minutes', '90 min').click();
        await money(page, 'price', 180, 'EUR');
        await radio(page, 'invoicing', 'Per session').click();
        await shot(page, `P-${at}-per-session`);
        const r = await toCheck(page);
        walked.push(`P ${at}: asked ${r.asked.join(' | ')}`);
        check(`P ${at} the agreement asks nothing: the check`, r.asked.length === 1, r.asked.join(' | '));
        check(`P ${at} booked when she likes, 90 minutes, with no fixed term`, /Booked when Inés likes, 90 minutes each/.test(r.check) && /no fixed term/.test(r.check), r.check);
        check(`P ${at} never 6-month terms, nothing in all`, !/6-month terms|in all/.test(r.check), r.check);
        check(`P ${at} €180/session, invoiced after each session, ended with notice`, /€180\/session, invoiced after each session/.test(r.check) && /end it with 30 days’ notice/.test(r.check), r.check);
        await shot(page, `P-${at}-agreement-check`);
      }
      await ctx.close();
    }
  }
} catch (err) {
  fail += 1;
  console.log(`  FAIL stopped: ${String(err.message || err).slice(0, 300)}`);
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(walked.join('\n'));
console.log(`h5-engagement-pricing: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
