// Cycle 33, r2walk (rule 13 run-through of B375; NEXT.md 10 Dec 09:22 "Not passing yet"): c04 Joaquín (Chicago) builds
// an agreement for a client who settles in another currency while today's rates can't be read (the stand-in's
// coach_fx_rates answered with a 500, as a failed rate service). On the LOCAL STAND-IN only, one size a run.
//
//   The check reads the client's own figure with no pound figure, and one grey line under the fee: "The pound figure
//   isn't available right now." with "Type today's rate". The draft never saves the client's figure as pounds (B375's
//   cause: C$265 saved as gbpMinor 26500). Typing today's rate gives "(your £…)" and "Typed by you, …", with Edit the
//   rate. Send stays open. With the rate service back (a reload), the line goes.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 [CURRENCY=USD|CAD]
//     [CLIENT="Dale Kristofferson"] [PRICE=225] [RATE=1.27] [RUN=1] [SHOTS=<dir>] [RECORD=<file.json>]
//     node --import ./tests/scores/register.mjs tests/c33/r2walk-b375.mjs
// Prints page words and counts only, never a token.
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54710').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4711').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle33-shots/r2walk/B375');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const RUN = process.env.RUN || '1';
const CURRENCY = process.env.CURRENCY || 'USD';
const PRICE = Number(process.env.PRICE || 225);
const RATE = process.env.RATE || '1.27';
const SIGN = { USD: 'US\\$', CAD: 'C\\$' }[CURRENCY] || CURRENCY;
const db = standIn(API);
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const words = async (page) => (await page.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ');
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);
const NAME = `${process.env.CLIENT || 'Dale Kristofferson'} ${tag}`;
const FIRST = NAME.split(' ')[0];
const record = [];
const shot = async (page, step) => {
  await page.screenshot({ path: join(SHOTS, `c04-joaquin-${SIZE}-run${RUN}-${step}.png`), fullPage: PHONE }).catch(() => {});
  record.push({ step, words: (await words(page)).slice(0, 1500) });
};
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const session = await db.session('local-coach-owner@example.com');
const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'America/Chicago' });
await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
// The rate service is off: every ask for today's rates fails (what the stand-in answers when it is down).
let ratesOff = true;
let asked = 0;
await ctx.route('**/rest/v1/rpc/coach_fx_rates*', (route) => { asked += 1; return ratesOff ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"rate service down"}' }) : route.continue(); });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));

const owner = (await db.sql(`select id, user_id from public.coaches where role = 'owner' limit 1`))[0];
const zoneWas = (await db.sql(`select time_zone from public.coach_settings where coach_id = ${q(owner.id)}`))?.[0]?.time_zone ?? null;
const client = { id: randomUUID() };
let agreementId = null;
try {
  await db.exec(`update public.coach_settings set time_zone = 'America/Chicago' where coach_id = ${q(owner.id)}`);
  await db.exec(`insert into public.client_profiles (id, coach_id, user_id, name, email, time_zone, status, getting_started, created_by)
    values (${q(client.id)}, ${q(owner.id)}, null, ${q(NAME)}, ${q(`${FIRST.toLowerCase()}.${tag}@example.com`)}, 'America/Chicago', 'active', '{}', ${q(owner.user_id)})`);
  await db.exec(`insert into public.engagements (coach_id, profile_id, kind, default_minutes, starts_on, price_minor, currency, invoicing, status)
    values (${q(owner.id)}, ${q(client.id)}, 'pay_as_you_go', 60, (now() at time zone 'America/Chicago')::date, ${Math.round(PRICE * 100)}, ${q(CURRENCY)}, 'per_session', 'active')`);

  await page.goto(`${APP}/coach/agreements/new`);
  const who = page.getByRole('combobox', { name: 'Who is it for?' });
  await until(() => who.isVisible());
  await who.fill(NAME);
  await page.getByRole('option', { name: new RegExp(NAME) }).first().click();
  await until(async () => /\/coach\/agreements\/[0-9a-f-]{36}\/edit/.test(page.url()));
  agreementId = page.url().match(/agreements\/([0-9a-f-]{36})/)?.[1];
  await until(async () => /Does this read right\?/.test(await words(page)));
  await until(async () => /pound figure isn’t available/.test(await words(page)), 8000);
  await settle(page, 800);
  let t = await words(page);
  check('the rate was asked and failed', asked > 0, String(asked));
  check(`the fee reads the client's own figure (${CURRENCY}), with no pound figure`, new RegExp(`${SIGN}${PRICE}/session`).test(t) && !/\(your £/.test(t), t.slice(0, 700));
  check('one grey line: "The pound figure isn’t available right now." with "Type today’s rate"', /The pound figure isn’t available right now\. Type today’s rate/.test(t) && (t.match(/pound figure isn’t available/g) || []).length === 1, t.slice(0, 900));
  check('nothing coral on the check (it is not a mistake)', (await page.locator('.ab-check .ds-error, .ab-check [role="alert"]').count()) === 0);
  const line = page.locator('[data-line="rate-failed"]');
  await line.scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, '1-check-rate-off');
  const v1 = await until(async () => (await db.sql(`select terms->>'gbpMinor' as gbp, terms->>'currency' as cur from public.agreement_versions where agreement_id = ${q(agreementId)} order by version desc limit 1`))?.[0], 6000);
  check(`the draft never saves ${CURRENCY} ${PRICE} as £${PRICE} (B375's cause)`, Number(v1?.gbp || 0) !== PRICE * 100, JSON.stringify(v1));
  const send = page.getByRole('button', { name: new RegExp(`^Sign and send to ${FIRST}`) });
  check('sending is never blocked by the missing rate', await send.isEnabled().catch(() => false));

  // Type today's rate (as a coach would from their bank's app).
  await page.locator('[data-action="type-rate"]').click();
  const box = page.getByRole('textbox', { name: /to £1 today\?/ });
  check('Type today’s rate opens one box asking how many to £1', await box.isVisible().catch(() => false), (await words(page)).slice(0, 400));
  await page.getByRole('button', { name: 'Keep this rate' }).click();
  t = await words(page);
  check('kept empty, it says what to type, under the box', /Type the rate as a number, such as 1\.27\./.test(t));
  await shot(page, '2-type-rate-empty');
  await box.fill(RATE);
  await page.getByRole('button', { name: 'Keep this rate' }).click();
  await until(async () => /Typed by you/.test(await words(page)), 8000);
  await settle(page, 600);
  t = await words(page);
  const gbp = Math.round((PRICE / Number(RATE)) * 100) / 100;
  check(`with the rate typed the pound figure shows (your £${gbp.toFixed(2)}) and the line goes`, t.includes(`(your £${gbp.toFixed(2)}/session)`) && !/pound figure isn’t available/.test(t), t.slice(0, 900));
  check('where the rate came from is said, with Edit the rate', /Typed by you/.test(t) && (await page.getByRole('button', { name: 'Edit the rate' }).count()) === 1, t.slice(0, 900));
  await page.locator('[data-part="check-rate"]').first().scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, '3-rate-typed');

  // The rate service is back: a reload reads today's rates; the typed rate stays the version's own (B148).
  ratesOff = false;
  await page.reload();
  await until(async () => /Does this read right\?/.test(await words(page)));
  await settle(page, 1200);
  t = await words(page);
  check('with the rate service back, no "isn’t available" line', !/pound figure isn’t available/.test(t), t.slice(0, 700));
  await shot(page, '4-rates-back');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check('no sideways scroll', !wide);

  // The other screen with a pound figure for another currency: Finances' one-off cost paid in dollars (B210), with the
  // rate service off again. It records what the coach is told; the save is the coach's own choice.
  ratesOff = true;
  await page.goto(`${APP}/coach/finances/cash-flow?add=cost`);
  const amount = page.getByRole('textbox', { name: 'Amount' });
  await until(() => amount.isVisible());
  await page.getByRole('button', { name: /^Edit the currency/ }).first().click();
  await page.waitForTimeout(500);
  const opt = page.getByRole('option', { name: CURRENCY, exact: true }).first();
  await until(() => opt.isVisible(), 5000);
  await page.screenshot({ path: join(SHOTS, `c04-joaquin-${SIZE}-run${RUN}-5a-currency-list.png`) }).catch(() => {});
  await opt.click();
  await amount.fill('45');
  await page.waitForTimeout(500);
  const costLine = await page.locator('[data-line="paid-in-pounds"], [data-line="no-rate"]').innerText().catch(() => '');
  record.push({ step: '5-cost-line', words: costLine });
  console.log(`note the one-off cost's line with the rate off: "${costLine}"`);
  check('the one-off cost says plainly the rate isn’t available (not a bare £0)', /rate isn’t available/.test(costLine) && !/£0\b/.test(costLine), costLine);
  await page.locator('[data-line="paid-in-pounds"], [data-line="no-rate"]').scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, '5-cost-rate-off');
} catch (e) {
  fail += 1;
  console.log(`FAIL the walk stopped: ${String(e?.message || e).slice(0, 1200)}`);
  await shot(page, 'stopped');
} finally {
  if (agreementId) await db.exec(`delete from public.agreement_versions where agreement_id = ${q(agreementId)}; delete from public.agreements where id = ${q(agreementId)};`).catch(() => {});
  await db.exec(`delete from public.engagements where profile_id = ${q(client.id)}; delete from public.client_profiles where id = ${q(client.id)};`).catch(() => {});
  await db.exec(`update public.coach_settings set time_zone = ${zoneWas == null ? 'null' : q(zoneWas)} where coach_id = ${q(owner.id)}`).catch(() => {});
}
if (process.env.RECORD) writeFileSync(process.env.RECORD, JSON.stringify({ size: SIZE, run: RUN, currency: CURRENCY, record }, null, 1));
check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\nR2WALK B375 ${SIZE} run${RUN}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
