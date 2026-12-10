// Cycle 32, setup helper (NEXT.md 10 Dec 00:22 answer 2): B143 in the browser, on the LOCAL STAND-IN only, as Alex Morgan
// (seed part 6) with an invented client. One size a run (SIZES=1280 or 390).
//
//   B143  Priya Raman books when she likes (pay as you go, £180 a session, invoiced after each). Her new agreement opens
//         at the check, invoiced after each session, with no change line. Edit what you're offering, pick the Leadership
//         Sprint package: back on the check one line reads "Invoicing changes from after each session" (B482 r; the fee row names the package and its own way) with
//         its Edit, and the fee never says "invoiced after each session". That Edit opens how it's settled; "After each
//         session" takes it back, and the line goes (both ways).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/agree/c32-setup.mjs   (or run-suites --only c32-setup)
// Cycle 33 (r2walk, rule 13): the same walk played by other coaches. COACH_ZONE (the browser's and the coach's zone,
// e.g. America/Chicago for c04 Joaquín), CLIENT (an invented name), CLIENT_ZONE, CURRENCY (GBP or USD) and PRICE (major
// units). RECORD=<file.json> keeps every screen's words. The defaults are the suite's own (Alex, Priya, London, £180).
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54710').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4711').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle32-shots/setup');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const db = standIn(API);
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const words = async (page) => (await page.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ');
const WHO = process.env.WALKER ? `${process.env.WALKER}-` : '';
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `c32-${WHO}${name}-${SIZE}.png`) }).catch(() => {});
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);
const COACH_ZONE = process.env.COACH_ZONE || 'Europe/London';
const CLIENT_ZONE = process.env.CLIENT_ZONE || 'Europe/London';
const CURRENCY = process.env.CURRENCY || 'GBP';
const PRICE = Number(process.env.PRICE || 180);
const FIRST = (process.env.CLIENT || 'Priya Raman').split(' ')[0].toLowerCase();
const NAME = `${process.env.CLIENT || 'Priya Raman'} ${tag}`;
const SIGN = { GBP: '£', USD: '\\$', EUR: '€' }[CURRENCY] || '';
const record = [];
const note = async (page, step) => { record.push({ step, words: (await words(page)).slice(0, 1500) }); };
// The package's own way: the Leadership Sprint on the stand-in is billed in monthly instalments (up front reads "billed
// for a package up front", tests/performance/c32-b143-package-invoicing.test.mjs).
// B482 r (NEXT.md 10 Dec 12:22): the change line says what it changes from; the fee row names the package, its own price and the new way.
const CHANGED = /Invoicing changes from after each session/;
const PACKAGE_FEE = /Package of \d+ sessions, [^\d\s]*[\d,]+(\.\d\d)?, (all up front|invoiced up front|[^\s]+\/month, invoiced monthly)/;

const restore = [];
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const session = await db.session('local-coach-owner@example.com');
const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: COACH_ZONE });
await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));

/** Back to the check (Save my edit) from a question opened by an Edit there. */
async function toCheck() {
  for (let i = 0; i < 8; i += 1) {
    if (/Does this read right\?/.test(await words(page))) return true;
    const back = page.getByRole('button', { name: 'Save my edit' }).last();
    const next = page.getByRole('button', { name: 'Next' }).last();
    if (await back.isVisible().catch(() => false)) await back.click();
    else if (await next.isVisible().catch(() => false)) await next.click();
    await page.waitForTimeout(500);
  }
  return /Does this read right\?/.test(await words(page));
}

try {
  const owner = (await db.sql(`select id, user_id from public.coaches where role = 'owner' limit 1`))[0];
  const priya = { id: randomUUID() };
  const zoneWas = (await db.sql(`select time_zone from public.coach_settings where coach_id = ${q(owner.id)}`))?.[0]?.time_zone ?? null;
  if (process.env.COACH_ZONE) await db.exec(`update public.coach_settings set time_zone = ${q(COACH_ZONE)} where coach_id = ${q(owner.id)}`);
  restore.push(() => db.exec(`update public.coach_settings set time_zone = ${zoneWas == null ? 'null' : q(zoneWas)} where coach_id = ${q(owner.id)}`));
  await db.exec(`insert into public.client_profiles (id, coach_id, user_id, name, email, time_zone, status, getting_started, created_by)
    values (${q(priya.id)}, ${q(owner.id)}, null, ${q(NAME)}, ${q(`${FIRST}.${tag}@example.com`)}, ${q(CLIENT_ZONE)}, 'active', '{}', ${q(owner.user_id)})`);
  await db.exec(`insert into public.engagements (coach_id, profile_id, kind, default_minutes, starts_on, price_minor, currency, invoicing, status)
    values (${q(owner.id)}, ${q(priya.id)}, 'pay_as_you_go', 60, (now() at time zone 'Europe/London')::date, ${Math.round(PRICE * 100)}, ${q(CURRENCY)}, 'per_session', 'active')`);

  await page.goto(`${APP}/coach/agreements/new`);
  const who = page.getByRole('combobox', { name: 'Who is it for?' });
  await until(() => who.isVisible());
  await who.fill(NAME);
  await page.getByRole('option', { name: new RegExp(NAME) }).first().click();
  await until(async () => /\/coach\/agreements\/[0-9a-f-]{36}\/edit/.test(page.url()));
  const agreementId = page.url().match(/agreements\/([0-9a-f-]{36})/)?.[1];
  await until(async () => /Does this read right\?/.test(await words(page)));
  await settle(page, 800);
  let t = await words(page);
  check('B143 the per-session start opens at the check, invoiced after each session', new RegExp(`${SIGN}${PRICE}/session, invoiced after each session`).test(t), t.slice(0, 600));
  check('B143 with nothing picked, there is no change line', !t.includes('Invoicing changes'));
  await shot(page, 'b143-start'); await note(page, 'b143-start');

  // Pick the Leadership Sprint package (Edit what you're offering).
  await page.getByRole('button', { name: 'Edit what you’re offering' }).click();
  await until(async () => /What are you offering\?/.test(await words(page)));
  const sprint = page.getByRole('radio', { name: /^Leadership Sprint/ }).first();
  check('B143 the packages are there to pick', Boolean(await until(() => sprint.isVisible(), 6000)), (await words(page)).slice(0, 400));
  await sprint.click();
  await page.waitForTimeout(600);
  check('B143 after the pick it comes back to the check', await toCheck(), (await words(page)).slice(0, 300));
  await settle(page, 800);
  t = await words(page);
  check('B143 the check says "Invoicing changes from after each session" on one line', CHANGED.test(t), t.slice(0, 900));
  check('B482 r the fee row says the package at its own price and the way', PACKAGE_FEE.test(t), t.slice(0, 900));
  check('B482 r the up-front choice is said once', (t.match(/up front/g) || []).length <= 1, t.slice(0, 900));
  const fee = await page.locator('.ab-check .ds-row, .ab-check [class*="row"]').filter({ hasText: /\/month|in all|up front/ }).first().innerText().catch(() => '');
  check('B143 the package is never "invoiced after each session"', !/invoiced after each session/.test(t), t.slice(0, 900));
  const edit = page.getByRole('button', { name: 'Edit how it’s invoiced' });
  check('B143 the line has its Edit', await edit.isVisible().catch(() => false));
  await edit.scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, 'b143-changed'); await note(page, 'b143-changed');
  const v = await until(async () => { const r = await db.sql(`select terms->>'settle' as settle, terms->'carried'->>'settleWas' as was from public.agreement_versions where agreement_id = ${q(agreementId)} order by version desc limit 1`); return ['full', 'equal'].includes(r?.[0]?.settle) && r[0]; }, 8000);
  check('B143 the draft keeps the package’s own way, never after each session', ['full', 'equal'].includes(v?.settle) && v?.was === 'delivered', JSON.stringify(v) + fee);

  // The other way: Edit opens how it's settled; After each session takes it back.
  await edit.click();
  await until(async () => /settle it\?/.test(await words(page)));
  const after = page.getByRole('radio', { name: /^After each session/ }).first();
  check('B143 Edit opens how it’s settled, with After each session to pick', Boolean(await until(() => after.isVisible(), 6000)), (await words(page)).slice(0, 400));
  await shot(page, 'b143-settle'); await note(page, 'b143-settle');
  await after.click();
  await page.waitForTimeout(600);
  await toCheck();
  await settle(page, 800);
  t = await words(page);
  check('B143 picked back, the change line goes and it is invoiced after each session', !t.includes('Invoicing changes') && /invoiced after each session/.test(t), t.slice(0, 900));
  await shot(page, 'b143-back'); await note(page, 'b143-back');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check('B143 no sideways scroll', !wide);

  // Tidy: the draft and the invented client go.
  await db.exec(`delete from public.agreement_versions where agreement_id = ${q(agreementId)}; delete from public.agreements where id = ${q(agreementId)};
    delete from public.engagements where profile_id = ${q(priya.id)}; delete from public.client_profiles where id = ${q(priya.id)};`).catch((e) => console.log('tidy:', String(e?.message || e).slice(0, 200)));
} catch (e) {
  fail += 1;
  console.log(`FAIL the walk stopped: ${String(e?.message || e).slice(0, 300)}`);
  await shot(page, 'stopped');
}
for (const r of restore) await r().catch(() => {});
if (process.env.RECORD) writeFileSync(process.env.RECORD, JSON.stringify({ size: SIZE, zone: COACH_ZONE, client: NAME, currency: CURRENCY, record }, null, 1));
check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
