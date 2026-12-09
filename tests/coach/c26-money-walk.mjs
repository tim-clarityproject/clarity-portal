// Cycle 26 (money): the client side's run-through (working rule 13), on the LOCAL STAND-IN only, at 1280 and 390, two
// test people each, every screen shot to ~/Downloads/clarity-phase-6a/cycle26-shots/money. The coach side's walk is
// tests/coach/c26-money.mjs (c01 and c04, both sizes, SWAP=1 the other way round).
//   plan     B275: the plan pop-up, Monthly first with the saving, Yearly picked, Start to Checkout (stood in) asking for
//            the year; opened again, Monthly; Not now. p01 Margaret Thornbury (CEO, Leeds) at 1280 and p03 (head coach,
//            Dubuque, Chicago time) at 390, on Robin's standing account (no coaching link, put back after).
//   invoice  B266/B267: the client's My Account › Invoices, Download on a sent one-off (its "What is it for?" words),
//            then on it once settled ("Amount paid"). p02 at 1280 and p05 at 390, on Sam's standing account.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54730').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4730').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This walk runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle26-shots/money');
mkdirSync(SHOTS, { recursive: true });
const db = standIn(API);
const ROBIN = 'local-new-client@example.com';
const SAM = 'local-client@example.com';
const OWNER = 'local-coach-owner@example.com';
const persona = (id) => JSON.parse(readFileSync(new URL(`../personas/people/${id}.json`, import.meta.url), 'utf8'));
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const uid = (email) => `(select id from auth.users where email = ${q(email)})`;
let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`) }).catch(() => {});

const browser = await chromium.launch({ args: ['--mute-audio'] });
async function pageAs(email, width, zone) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: zone, acceptDownloads: true });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  await ctx.route('**/api/plan', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, url: 'https://checkout.stripe.com/c/pay/cs_test_walk' }) }));
  await ctx.route('https://checkout.stripe.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>Stripe Checkout (test stand-in)</p>' }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  return { ctx, page };
}
const dialog = (page) => page.locator('[role=dialog]').filter({ has: page.locator('[data-plan-offer]') });

const before = (await db.sql(`select ended_at from public.coach_clients where client_id = ${uid(ROBIN)}`))[0];
const role = (await db.sql(`select describes_you from public.person_settings where user_id = ${uid(ROBIN)}`))[0]?.describes_you ?? null;
await db.exec(`update public.coach_clients set ended_at = now() where client_id = ${uid(ROBIN)};`);

try {
  // ---------------------------------------------------------------- plan: B275
  for (const [width, id, describes] of [[1280, 'p01-ceo-logistics', 'ceo_executive'], [390, 'p03-head-coach-dubuque', 'other']]) {
    const p = persona(id);
    await db.exec(`update public.person_settings set describes_you = ${q(describes)} where user_id = ${uid(ROBIN)}`);
    const { ctx, page } = await pageAs(ROBIN, width, p.timeZone);
    const asked = [];
    page.on('request', (r) => { if (r.url().includes('/api/plan') && r.method() === 'POST') asked.push(JSON.parse(r.postData() || '{}')); });
    const t = `plan ${width} ${id}`;
    let presses = 0;
    await page.goto(`${APP}/interpersonal`);
    await page.waitForSelector('.ds-hub-tile .ds-plan-tag');
    await shot(page, `b275-hub-${width}`);
    await page.getByRole('link', { name: 'Meeting planner, on the Executive plan, opens a plan offer' }).click(); presses += 1;
    await dialog(page).waitFor();
    await page.waitForTimeout(400);
    await shot(page, `b275-popup-monthly-${width}`);
    const m = await words(dialog(page));
    check(`${t}: Monthly first, £49/month, the saving under it`, m.includes('£49/month') && m.includes('Yearly gives you two months free'), m);
    await dialog(page).getByRole('button', { name: 'Yearly', exact: true }).click(); presses += 1;
    await page.waitForTimeout(300);
    await shot(page, `b275-popup-yearly-${width}`);
    const y = await words(dialog(page));
    check(`${t}: Yearly reads £490/year, Two months free`, y.includes('£490/year') && y.includes('Two months free'), y);
    await Promise.all([page.waitForURL(/checkout\.stripe\.com/).catch(() => {}), dialog(page).getByRole('button', { name: /^Start Executive/ }).click()]); presses += 1;
    await shot(page, `b275-checkout-${width}`);
    check(`${t}: Start asked Checkout for the year, in 3 presses (Stripe's pricing page: plan, interval, subscribe)`, asked[0]?.interval === 'year' && presses === 3, JSON.stringify(asked));
    await page.goto(`${APP}/interpersonal`);
    await page.waitForSelector('.ds-hub-tile .ds-plan-tag');
    await page.getByRole('link', { name: 'Meeting planner, on the Executive plan, opens a plan offer' }).click();
    await dialog(page).waitFor();
    check(`${t}: opened again, Monthly`, (await words(dialog(page).locator('.cl-offer-price'))) === '£49/month');
    await dialog(page).getByRole('button', { name: 'Not now' }).click();
    await page.waitForTimeout(400);
    check(`${t}: Not now leaves them on the hub`, (await dialog(page).count()) === 0 && new URL(page.url()).pathname === '/interpersonal');
    await ctx.close();
  }

  // ---------------------------------------------------------------- invoice: B266, B267 on the client's side
  const owner = await db.session(OWNER);
  const asOwner = async (body) => (await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify(body) })).json();
  const sam = (await db.sql(`select id from public.client_profiles where email = ${q(SAM)}`))[0];
  for (const [width, id] of [[1280, 'p02-founder-fintech'], [390, 'p05-ward-leader']]) {
    const p = persona(id);
    const t = `invoice ${width} ${id}`;
    const what = `Offsite facilitation ${width}`;
    const made = await asOwner({ kind: 'one_off', profileId: sam.id, whatFor: what, currency: 'GBP', due: 'in_14', lines: [{ description: 'Facilitation day', quantity: 1, unitMinor: 95000 }], send: true });
    const number = made.invoice?.stripe_number || made.invoice?.number;
    const { ctx, page } = await pageAs(SAM, width, p.timeZone);
    await page.goto(`${APP}/my-account/invoices`);
    await page.waitForSelector('.cl-rows, .cl-hint');
    await page.waitForTimeout(800);
    await shot(page, `b266-client-invoices-${width}`);
    const row = page.locator('.cl-inv', { hasText: String(number) });
    const [d] = await Promise.all([page.waitForEvent('download'), row.getByRole('button', { name: /^Download/ }).click()]);
    const text = String(spawnSync('pdftotext', ['-layout', await d.path(), '-'], { encoding: 'utf8' }).stdout || '').replace(/\s+/g, ' ');
    check(`${t}: the client's PDF carries "${what}" and Amount due`, text.includes(what) && text.includes('Amount due'), text.slice(0, 300));
    const today = (await db.sql(`select to_char(now() at time zone 'Europe/London', 'YYYY-MM-DD') as d`))[0].d;
    await asOwner({ kind: 'paid_by_hand', invoiceId: made.invoice.id, paidOn: today, method: 'bank_transfer', zone: 'Europe/London' });
    await until(async () => (await db.sql(`select status from public.invoices where id = ${q(made.invoice.id)}`))[0]?.status === 'paid', 40000);
    await page.reload();
    await page.waitForSelector('.cl-rows');
    await page.waitForTimeout(800);
    await shot(page, `b267-client-settled-${width}`);
    const settledRow = page.locator('li', { hasText: String(number) }).first();
    const [d2] = await Promise.all([page.waitForEvent('download'), settledRow.click()]);
    const text2 = String(spawnSync('pdftotext', ['-layout', await d2.path(), '-'], { encoding: 'utf8' }).stdout || '').replace(/\s+/g, ' ');
    check(`${t}: settled, the client's PDF reads Amount paid and Paid …`, text2.includes('Amount paid') && /Paid \w{3} \d+ \w{3} \d{4}/.test(text2) && !text2.includes('Amount due'), text2.slice(0, 300));
    await ctx.close();
  }
} catch (e) {
  check('the walk ran to its end', false, e.message);
} finally {
  await db.exec(`update public.coach_clients set ended_at = ${before?.ended_at ? q(before.ended_at) : 'null'} where client_id = ${uid(ROBIN)};
    update public.person_settings set describes_you = ${role ? q(role) : 'null'} where user_id = ${uid(ROBIN)};`);
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
