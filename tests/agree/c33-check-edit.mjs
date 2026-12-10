// Cycle 33, agree helper: B412 in the browser, on the LOCAL STAND-IN only, as Alex Morgan (seed part 6) walked as c01
// Rowan (London) or c04 Joaquín (Chicago; WALKER=c01|c04), with an invented client. One size a run (SIZES=1280 or 390).
//
//   B412  Rule 29am, the edit pattern: a question opened by Edit on "Does this read right?" saves with "Save my edit" and
//         returns to the check. Priya Raman books when she likes; her agreement picks the Leadership Sprint package, so
//         the check says "Invoicing changes from after each session" with its Edit. That Edit opens "How will Priya settle it?" with
//         "Save my edit" (never Next), and both pressing it and tapping another answer go straight back to the check,
//         never on to "Any discount?". Edit when (a line that sums up the When group) still walks its questions,
//         Next on each, "Save my edit" on the last, then the check.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 WALKER=c01|c04 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/agree/c33-check-edit.mjs   (or run-suites --only c33-check-edit)
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54710').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4711').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle33-shots/agree');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const db = standIn(API);
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const words = async (page) => (await page.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ');
const WALKER = process.env.WALKER || 'c01';
const WHO = `${WALKER}-`;
const ZONE = WALKER === 'c04' ? 'America/Chicago' : 'Europe/London';
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `b412-${WHO}${name}-${SIZE}${process.env.RUN ? `-run${process.env.RUN}` : ''}.png`) }).catch(() => {});
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);
const NAME = `Priya Raman ${tag}`;
// The package's own way: the Leadership Sprint on the stand-in is billed in monthly instalments (up front reads "billed
// for a package up front", tests/performance/c32-b143-package-invoicing.test.mjs).
// B482 r (NEXT.md 10 Dec 12:22): the change line says what it changes from; the fee row names the new way.
const CHANGED = /Invoicing changes from after each session/;

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const session = await db.session('local-coach-owner@example.com');
const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: ZONE });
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
  await db.exec(`insert into public.client_profiles (id, coach_id, user_id, name, email, time_zone, status, getting_started, created_by)
    values (${q(priya.id)}, ${q(owner.id)}, null, ${q(NAME)}, ${q(`priya.${tag}@example.com`)}, 'Europe/London', 'active', '{}', ${q(owner.user_id)})`);
  await db.exec(`insert into public.engagements (coach_id, profile_id, kind, default_minutes, starts_on, price_minor, currency, invoicing, status)
    values (${q(owner.id)}, ${q(priya.id)}, 'pay_as_you_go', 60, (now() at time zone 'Europe/London')::date, 18000, 'GBP', 'per_session', 'active')`);

  await page.goto(`${APP}/coach/agreements/new`);
  const who = page.getByRole('combobox', { name: 'Who is it for?' });
  await until(() => who.isVisible());
  await who.fill(NAME);
  await page.getByRole('option', { name: new RegExp(NAME) }).first().click();
  await until(async () => /\/coach\/agreements\/[0-9a-f-]{36}\/edit/.test(page.url()));
  const agreementId = page.url().match(/agreements\/([0-9a-f-]{36})/)?.[1];
  await until(async () => /Does this read right\?/.test(await words(page)));
  await settle(page, 800);
  await shot(page, '1-check');

  // The Leadership Sprint package, so the check has its own "Invoicing changes from after each session" line.
  await page.getByRole('button', { name: 'Edit what you’re offering' }).click();
  await until(async () => /What are you offering\?/.test(await words(page)));
  await page.getByRole('radio', { name: /^Leadership Sprint/ }).first().click();
  await page.waitForTimeout(600);
  check('B412 the package pick comes back to the check', await toCheck(), (await words(page)).slice(0, 300));
  await settle(page, 800);
  check('B412 the check has the invoicing line', CHANGED.test(await words(page)), (await words(page)).slice(0, 600));

  // Saw a question's words while on the way back to the check.
  const seen = [];
  const watch = setInterval(async () => { const t = await words(page).catch(() => ''); const m = /(Any discount\?|How will [^?]+ settle it\?|Which currency[^?]*\?)/.exec(t); if (m) seen.push(m[1]); }, 120);

  // 1. Edit how it's invoiced: the one question, "Save my edit", never Next.
  const edit = page.getByRole('button', { name: 'Edit how it’s invoiced' });
  await edit.scrollIntoViewIfNeeded().catch(() => {});
  await edit.click();
  await until(async () => /settle it\?/.test(await words(page)));
  await settle(page, 500);
  const saveEdit = page.getByRole('button', { name: 'Save my edit' });
  check('B412 Edit how it’s invoiced opens "How will … settle it?" with "Save my edit"', await saveEdit.last().isVisible().catch(() => false), (await words(page)).slice(0, 400));
  check('B412 and no Next on it', (await page.getByRole('button', { name: 'Next', exact: true }).count()) === 0);
  check('B412 the address says it came from the check and asks only settle', /from=check/.test(page.url()) && /ask=settle(&|$)/.test(page.url()), page.url());
  await shot(page, '2-settle-save-my-edit');
  await saveEdit.last().click();
  check('B412 "Save my edit" returns straight to the check', Boolean(await until(async () => /Does this read right\?/.test(await words(page)), 6000)), (await words(page)).slice(0, 300));
  check('B412 … never on to "Any discount?"', !seen.includes('Any discount?'), seen.join(' | '));
  await settle(page, 600);
  await shot(page, '3-back-on-check');

  // 2. A one-tap answer changed from the check: straight back, the line saying the new way.
  seen.length = 0;
  await page.getByRole('button', { name: 'Edit how it’s invoiced' }).click();
  await until(async () => /settle it\?/.test(await words(page)));
  const other = page.getByRole('radio', { name: /^(Monthly|All up front|Invoiced monthly|Invoiced up front)/ });
  const pickedWas = await page.getByRole('radio', { checked: true }).first().innerText().catch(() => '');
  const n = await other.count();
  let picked = '';
  for (let i = 0; i < n; i += 1) { const r = other.nth(i); const tx = await r.innerText().catch(() => ''); if (!(await r.isChecked().catch(() => false)) && tx) { picked = tx; await r.click(); break; } }
  check('B412 a different answer was there to tap', Boolean(picked), `was ${pickedWas}`);
  check('B412 tapping it goes back to the check', Boolean(await until(async () => /Does this read right\?/.test(await words(page)), 6000)), (await words(page)).slice(0, 300));
  check('B412 … never on to "Any discount?"', !seen.includes('Any discount?'), seen.join(' | '));
  await settle(page, 800);
  const t2 = await words(page);
  check('B412 the check says the new way', CHANGED.test(t2) && /Package of \d+ sessions, [^\s]+, (all up front|[^\s]+\/month, invoiced monthly)/.test(t2), t2.slice(0, 700));
  await shot(page, '4-after-tap');

  // 3. The browser's Back from a question opened by Edit is the check again.
  await page.getByRole('button', { name: 'Edit how it’s invoiced' }).click();
  await until(async () => /settle it\?/.test(await words(page)));
  await page.goBack();
  check('B412 the browser’s Back returns to the check', Boolean(await until(async () => /Does this read right\?/.test(await words(page)), 6000)));

  // 4. Edit when: a line that sums up the When group walks its questions, then "Save my edit". (The fee's Edit opens
  // Priya's record here, as her engagement holds the price.)
  clearInterval(watch);
  await page.getByRole('button', { name: 'Edit when' }).click();
  await until(async () => !/Does this read right\?/.test(await words(page)));
  const labels = [];
  for (let i = 0; i < 12; i += 1) {
    await page.waitForTimeout(500);
    if (/Does this read right\?/.test(await words(page))) break;
    const q1 = ((await page.locator('.ds-tool-q').first().innerText().catch(() => '')) || '').trim();
    const nextB = page.getByRole('button', { name: 'Next', exact: true }).last();
    const saveB = page.getByRole('button', { name: 'Save my edit' }).last();
    if (await saveB.isVisible().catch(() => false)) { labels.push(`${q1} → Save my edit`); if (i === 0) await shot(page, '5-when-walk'); await saveB.click(); } else if (await nextB.isVisible().catch(() => false)) { labels.push(`${q1} → Next`); if (i === 0) await shot(page, '5-when-walk'); await nextB.click(); } else break;
  }
  await page.waitForTimeout(600);
  check('B412 Edit when walks the When questions, the last saying "Save my edit"', labels.length >= 2 && /Save my edit$/.test(labels[labels.length - 1]) && labels.slice(0, -1).every((l) => /Next$/.test(l)), labels.join(' | '));
  check('B412 … and ends on the check', /Does this read right\?/.test(await words(page)), (await words(page)).slice(0, 300));
  await shot(page, '6-when-walk-done');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check('B412 no sideways scroll', !wide);
  console.log(`walk: ${labels.join(' | ')}`);

  // Tidy: the draft and the invented client go.
  await db.exec(`delete from public.agreement_versions where agreement_id = ${q(agreementId)}; delete from public.agreements where id = ${q(agreementId)};
    delete from public.engagements where profile_id = ${q(priya.id)}; delete from public.client_profiles where id = ${q(priya.id)};`).catch((e) => console.log('tidy:', String(e?.message || e).slice(0, 200)));
} catch (e) {
  fail += 1;
  console.log(`FAIL the walk stopped: ${String(e?.message || e).slice(0, 300)}`);
  await shot(page, 'stopped');
}
check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
