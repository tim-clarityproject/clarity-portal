// Errors recorded for the owner, the whole job in a browser (full sweep item 3, Tim, 7 Dec 2026; migration 100).
//
// Sam, a client, has a bad morning on The Clarity Portal:
//   1. My Account crashes as it draws (a faulty build of its page, planted for the test), and the crash screen shows;
//   2. a to-do he typed is refused by the database (its words are over the 300-character limit), through the app's
//      own offline queue, which won't try it again;
//   3. a request the database refuses (a function for the owner only), through the app's own database client.
// Nothing is mocked after the browser: the real crash screen, queue, client, capture and app_error_report on the local
// stand-in. Then Alex, the owner, opens Today: Needs you has an "Errors" row counting them by page, which opens to the
// pages and the newest messages, at 1280 and 390, light and dark; none of Sam's words or ids are kept; Done hides the
// row; and while the device is offline nothing is recorded.
//
// Local stand-in only (tests/scale/README.md "The browser suites' stand-in", migration 100 on its snapshot), the app on
// Vite's dev server (the planted page is a dev-server module). Screenshots go to SHOTS.
//
// Run: LOCAL_SUPABASE_URL=http://127.0.0.1:55130 APP_URL=http://localhost:5131 \
//      node --import ./tests/scores/register.mjs tests/app-errors/browser.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { ANON_KEY } from '../scale/local-keys.mjs';
import { isHostedTarget } from '../hosted-guard.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54400').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://localhost:5910').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/errors-shots');
if (isHostedTarget(API) || isHostedTarget(APP)) { console.log('Local stand-in only: this test never runs on a hosted project.'); process.exit(1); }
mkdirSync(SHOTS, { recursive: true });

const CLIENT = 'local-client@example.com';
const OWNER = 'local-coach-owner@example.com';
const PRIVATE_WORDS = 'Sam private words: I am worried about telling Jordan at work';
// The page's crash isn't ours: the test only plants a faulty My Account; any crash elsewhere is a real finding.

let passed = 0; let failed = 0;
const check = (ok, what) => { if (ok) { passed += 1; console.log(`  ok  ${what}`); } else { failed += 1; console.log(`  NOT ${what}`); } };

async function sessionFor(email, aal) {
  const r = await fetch(`${API}/__session?email=${encodeURIComponent(email)}${aal ? `&aal=${aal}` : ''}`);
  if (!r.ok) throw new Error(`no session for ${email.split('@')[0]}`);
  return r.json();
}
async function summary(ownerSession) {
  const r = await fetch(`${API}/rest/v1/rpc/app_errors_summary`, {
    method: 'POST',
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${ownerSession.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_days: 7 }),
  });
  if (!r.ok) throw new Error(`the owner's summary answered ${r.status}`);
  return r.json();
}
const waitFor = async (fn, ms = 15000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 400));
  }
};

const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const owner = await sessionFor(OWNER, 'aal2');
  const client = await sessionFor(CLIENT);
  const before = await summary(owner);
  const pageCount = (s, page) => (s.pages || []).find((p) => p.page === page)?.count || 0;
  console.log(`Before: ${before.total} errors in the last 7 days.`);

  // ---------------------------------------------------------------- Sam's morning
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript((s) => { try { localStorage.setItem('clarity-portal-auth', JSON.stringify(s)); } catch { /* */ } }, client);
  const page = await ctx.newPage();
  const reports = [];
  page.on('request', (req) => { if (req.url().includes('/rpc/app_error_report')) reports.push(req.postDataJSON()); });

  // 1. The crash: My Account's page is a faulty build that throws as it draws.
  await page.route('**/src/pages/MyAccount.jsx*', (route) => route.fulfill({
    status: 200,
    contentType: 'application/javascript',
    body: "export default function MyAccount() { const rows = undefined; return rows.map((r) => r); }\n",
  }));
  await page.goto(`${APP}/my-account`, { waitUntil: 'domcontentloaded' });
  const crashed = await waitFor(() => page.getByText('This page hit a problem').isVisible().catch(() => false));
  check(crashed, 'My Account crashed and the calm crash screen shows');
  await page.screenshot({ path: join(SHOTS, '1-client-crash-screen-1280.png') });
  await waitFor(() => reports.length > 0, 8000);
  check(reports.some((r) => (r.p_reports || []).some((x) => x.kind === 'crash' && x.page === '/my-account')), 'the crash was sent, kind crash, page /my-account');
  await page.unroute('**/src/pages/MyAccount.jsx*');

  // 2. The refused save, through the app's own queue (the same modules the page runs).
  await page.goto(`${APP}/welcome`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  const saveAnswer = await page.evaluate(async ({ words, strategy }) => {
    const q = await import('/src/lib/syncQueue.js');
    const { supabase } = await import('/src/lib/supabase.js');
    const { data } = await supabase.auth.getSession();
    const me = data?.session?.user?.id;
    try {
      const r = await q.saveOrQueue(me, { table: 'todos', kind: 'upsert', values: { id: q.newId(), user_id: me, strategy_id: strategy, text: `${words} `.repeat(8) } });
      return `answered ${r?.status}`;
    } catch (e) {
      return `refused ${e?.code || ''}`;
    }
  }, { words: PRIVATE_WORDS, strategy: randomUUID() });
  check(/^refused [0-9A-Z]{5}$/.test(saveAnswer), `the to-do was refused by the database (${saveAnswer})`);

  // 3. The refused request, through the app's own database client.
  const reqAnswer = await page.evaluate(async () => {
    const { supabase } = await import('/src/lib/supabase.js');
    const { error } = await supabase.rpc('agreements_waiting_approval');
    return error?.code || 'no error';
  });
  check(reqAnswer === '42501', `a request for the owner's agreements was refused (${reqAnswer})`);
  await page.waitForTimeout(3500);

  // 4. Offline: nothing is recorded.
  const sentBefore = reports.length;
  // The page's own reporter, fetched while online (a module isn't fetched once the device is offline).
  await page.evaluate(async () => { window.__reporter = await import('/src/lib/appErrors/report.js'); });
  await ctx.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await page.evaluate(async () => {
    const { reportAppError, pendingReports } = window.__reporter;
    reportAppError({ kind: 'error', message: 'While offline: Failed to fetch' });
    window.__pendingOffline = pendingReports().length;
  });
  check(await page.evaluate(() => window.__pendingOffline) === 0, 'while offline nothing is kept to send');
  await ctx.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(3000);
  check(reports.slice(sentBefore).every((r) => !(r.p_reports || []).some((x) => /While offline/.test(x.message))), 'and nothing from the offline time was sent later');
  check(reports.every((r) => !JSON.stringify(r).includes('Jordan') && !JSON.stringify(r).includes(client.user.id)), 'no report the browser sent holds Sam’s words or id');
  await ctx.close();

  const after = await waitFor(async () => {
    const s = await summary(owner);
    return s.total >= before.total + 3 ? s : null;
  }, 10000) || await summary(owner);
  const newest = after.newest || [];
  console.log(`After: ${after.total} errors; pages ${JSON.stringify(after.pages)}`);
  check(pageCount(after, '/my-account') > pageCount(before, '/my-account'), 'the crash is counted on /my-account');
  check(newest.some((e) => e.kind === 'crash' && e.role === 'client' && /Cannot read properties of undefined/.test(e.message)), 'the crash reads "Cannot read properties of undefined…", for a client');
  check(newest.some((e) => e.kind === 'save' && e.role === 'client' && /A save was refused, upsert todos \([0-9A-Z]{5}\)/.test(e.message)), 'the refused save reads "A save was refused, upsert todos (code)…"');
  check(newest.some((e) => e.kind === 'request' && /rpc agreements_waiting_approval answered 403 \(42501\)/.test(e.message)), 'the refused request reads "POST rest rpc agreements_waiting_approval answered 403 (42501)"');
  check(!JSON.stringify(after).includes('Jordan') && !JSON.stringify(after).includes('worried') && !JSON.stringify(after).includes(client.user.id), 'none of Sam’s words, nor his id, was kept');
  check(newest.every((e) => /^[A-Za-z ]+ \d+, [A-Za-z]+$|^Unknown$|^Server$/.test(e.browser)), 'the browser is its family and system only');

  // ---------------------------------------------------------------- Alex, the owner, opens Today
  for (const [width, scheme] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark']]) {
    const oc = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
    await oc.addInitScript((s) => { try { localStorage.setItem('clarity-portal-auth', JSON.stringify(s)); } catch { /* */ } }, owner);
    const op = await oc.newPage();
    const tag = `${width} ${scheme}`;
    // Today's Needs you card shows its first five; with a busy practice the Errors row is further down, so it's looked for
    // on Today first and, when it isn't among the five, on the Needs you page (the card's View all), which lists every one.
    await op.goto(`${APP}/coach`, { waitUntil: 'domcontentloaded' });
    let row = op.locator('.ny-section .ds-li', { hasText: 'Errors' }).first();
    let shown = await waitFor(() => row.isVisible().catch(() => false), 15000);
    if (!shown) {
      await op.goto(`${APP}/coach/needs-you`, { waitUntil: 'domcontentloaded' });
      row = op.locator('.cc-money-needs-list .ds-li:visible, .ny-section .ds-li', { hasText: 'Errors' }).first();
      shown = await waitFor(() => row.isVisible().catch(() => false), 25000);
    }
    check(shown, `${tag}: Needs you has an Errors row`);
    if (!shown) { await op.screenshot({ path: join(SHOTS, `x-no-row-${width}-${scheme}.png`) }); await oc.close(); continue; }
    const words = (await row.innerText()).replace(/\s+/g, ' ');
    check(new RegExp(`${after.total} errors in the last 7 days, most on /`).test(words), `${tag}: it reads "${words}"`);
    const colours = await row.evaluate((el) => [...el.querySelectorAll('*')].concat(el).map((n) => getComputedStyle(n).color + getComputedStyle(n).backgroundColor).join(' '));
    check(!/255, 111, 92|rgb\(255, 111/.test(colours), `${tag}: no coral in the row`);
    await op.screenshot({ path: join(SHOTS, `2-owner-needs-you-${width}-${scheme}.png`) });
    await row.click();
    const panel = op.locator('.ds-panel, [role="dialog"], .ny-detail').filter({ hasText: 'Errors in the last 7 days' }).first();
    check(await waitFor(() => panel.isVisible().catch(() => false), 8000), `${tag}: the row opens "Errors in the last 7 days"`);
    const text = (await panel.innerText()).replace(/\s+/g, ' ');
    check(/by page/i.test(text) && /\/my-account/.test(text) && /\/welcome/.test(text), `${tag}: it counts by page (/my-account, /welcome)`);
    check(/Page crash for a client/.test(text) && /Refused save for a client/.test(text) && /Failed request for a client/.test(text), `${tag}: the newest say what, for which role`);
    await op.waitForTimeout(500);
    await op.screenshot({ path: join(SHOTS, `3-owner-errors-panel-${width}-${scheme}.png`) });
    await oc.close();
  }

  // The Needs you page lists it too, its detail beside the list.
  {
    const oc = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await oc.addInitScript((s) => { try { localStorage.setItem('clarity-portal-auth', JSON.stringify(s)); } catch { /* */ } }, owner);
    const op = await oc.newPage();
    await op.goto(`${APP}/coach/needs-you`, { waitUntil: 'domcontentloaded' });
    // With one item the page shows its detail alone (the list isn't repeated above it); with more, the row opens it.
    const row = op.locator('.cc-money-needs-list .ds-li:visible', { hasText: 'Errors' }).first();
    const detail = op.locator('.ny-detail', { hasText: 'Errors in the last 7 days' });
    await waitFor(async () => (await detail.isVisible().catch(() => false)) || row.isVisible().catch(() => false), 25000);
    if (await row.isVisible().catch(() => false)) await row.click();
    check(await waitFor(() => detail.isVisible().catch(() => false), 8000), 'the Needs you page shows Errors, its pages and newest');
    check(/by page/i.test(await detail.innerText()), 'with its pages');
    await op.screenshot({ path: join(SHOTS, '4-owner-needs-you-page-1280-light.png') });

    // Done hides the row until a newer error comes.
    await op.locator('.ny-detail').getByRole('button', { name: 'Done' }).click();
    await op.waitForTimeout(1500);
    await op.goto(`${APP}/coach`, { waitUntil: 'domcontentloaded' });
    await waitFor(() => op.locator('.ny-section .ny-rows, .ny-section .cc-quiet').first().isVisible().catch(() => false), 25000);
    await op.waitForTimeout(2500);
    check(!(await op.locator('.ny-section .ds-li', { hasText: 'Errors' }).count()), 'Done hides the Errors row');
    await op.locator('.ny-section').screenshot({ path: join(SHOTS, '5-owner-after-done-1280-light.png') });
    await oc.close();
  }
  // The owner's own walk made no error: anything recorded for the owner now is a real fault in Today or Needs you.
  const last = await summary(owner);
  const ownerErrors = (last.newest || []).filter((e) => e.role === 'owner');
  check(!ownerErrors.length, `the owner's walk recorded no error${ownerErrors.length ? `: ${ownerErrors.map((e) => e.message).join('; ')}` : ''}`);
} finally {
  await browser.close();
}
console.log(`\n${passed} passed, ${failed} failed. Screenshots in ${SHOTS}`);
process.exit(failed ? 1 : 0);
