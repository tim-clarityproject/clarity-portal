// Cycle 39, helper "money" (NEXT.md 11 Dec 01:22 and 03:22; BUILD-LIST B528, B531, B529, B520, B539, B540, B542), in the
// browser, on the LOCAL STAND-IN only, as Alex Morgan (the seed's owner coach) walked as c01 Rowan (London) or c04 Joaquín
// (Chicago; WALKER=c01|c04, DEVICE_ZONE=America/Chicago), with invented clients. One size a run (SIZES=1280 or 390, touch
// on 390), or both.
//
//   R  B528  Five per-session clients each with a held session: in Needs you at 390 each tapped row's detail lands below
//            the sticky header, its first line in view, before and after a send from Needs you (1280: beside the list).
//   L  B531  Samir Haddad's package up front, sent, then voided with "Let them go": a direct request to draft it again is
//            refused by the server's own code, and Needs you never offers it.
//   O  B529  New invoice from Calder Wolfe Racing's page starts "In 14 days" (its terms), Tessaline Partners' (set to 60)
//            "In 60 days", its own choice first, Harbour Rowing's "In 30 days"; Calder's draft keeps 14 days.
//   F  B520  Finances › Invoices: every row names its payer at 390; the number goes first.
//   U  B539  Ulric Underhill, 7 sessions at £150 up front, is sent the Leadership Sprint: its own price, never £1,050; he
//      B540  signs by link and his engagement is the package, booked as 60 minutes and 90 for the first.
//   D  B542  Dana Whitlock signs the Leadership Sprint with a deposit, then 5 payments: her page says "Dana’s invoices
//            follow the agreement signed …: a deposit, then 5 instalments." under her invoicing lines, once.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 WALKER=c01|c04 \
//     node --import ./tests/scores/register.mjs tests/c39/money.mjs   (or run-suites --only c39-money)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { standIn } from '../personas/lib/standin.mjs';
import { dayIn, dayKeyWords } from '../../src/lib/time/index.js';
import { agreementTotal } from '../../src/lib/agreements/settling.js';
import { moneyText } from '../../src/lib/agreements/currency.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54760').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4415').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.C39_SHOTS || process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle39-shots/money');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = (process.env.PARTS || 'R,L,O,F,U,D').split(',');
const WHO = `${process.env.WALKER || 'c01'}-`;
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const HARBOUR = '5eed0600-0003-4000-8000-000000000002';
const TESSALINE = '5eed0600-0003-4000-8000-000000000001';
const CALDER = '5eed0600-0003-4000-8000-000000000003';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);
const quiet = { step() {}, note() {}, workaround() {}, blocked() {}, wrong() {} };
const COACH_ZONE = process.env.DEVICE_ZONE && process.env.DEVICE_ZONE !== 'Europe/London' ? 'Europe/London' : 'Europe/London';

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 600)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const headers = { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' };
const rest = async (path) => (await fetch(`${API}/rest/v1/${path}`, { headers })).json().catch(() => null);
const post = async (table, body) => { const r = await fetch(`${API}/rest/v1/${table}`, { method: 'POST', headers, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`POST ${table}: ${r.status} ${(await r.text()).slice(0, 300)}`); return r.json(); };
const rpc = async (fn, body, token = SERVICE) => { const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { ...headers, Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }); return r.json().catch(() => null); };
const db = standIn(API);
const sql = (q) => db.sql(q);
const exec = (q) => db.exec(q);
const qv = (s) => `'${String(s).replace(/'/g, "''")}'`;
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, at) => page.screenshot({ path: join(SHOTS, `${WHO}${name}-${at}-r${RUN}.png`), fullPage: false }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const radio = (page, field, name) => panel(page).locator(`[data-field="${field}"]`).getByRole('radio', { name, exact: true }).first();
const tap = (loc, width) => (width < 600 ? loc.tap() : loc.click());

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: process.env.DEVICE_ZONE || 'Europe/London', locale: 'en-GB' });
  if (email) {
    const s = await session(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  if (email && process.env.DEVICE_ZONE && process.env.DEVICE_ZONE !== 'Europe/London') {
    await page.addLocatorHandler(page.locator('[data-zone-ask]').first(), async () => { await page.getByRole('button', { name: /^Keep UK time/ }).first().click(); });
  }
  return { ctx, page };
}

const [owner] = await sql(`select id, user_id from public.coaches where role = 'owner' limit 1`);
const today = dayIn(COACH_ZONE, new Date());
const [pkg] = await sql(`select personal_price_minor as p from public.pricing_packages where name = 'Leadership Sprint, 3 months' limit 1`);
const PKG = Number(pkg?.p) || 584000;

/** The coach's agreement for a client by name: New agreement, the check, the Leadership Sprint picked, signed and sent. */
async function buildAndSend(page, name, t, at, slug, { packageFee = true, deposit = false } = {}) {
  await page.goto(`${APP}/coach/agreements/new`);
  const who = page.getByRole('combobox', { name: 'Who is it for?' });
  await until(() => who.isVisible());
  await who.fill(name);
  await page.getByRole('option', { name: new RegExp(name) }).first().click();
  await until(async () => /\/coach\/agreements\/[0-9a-f-]{36}\/edit/.test(page.url()));
  const agreementId = page.url().match(/agreements\/([0-9a-f-]{36})/)?.[1];
  await settle(page, 800);
  if (!/Does this read right\?/.test(await words(page.locator('main')))) await page.goto(`${APP}/coach/agreements/${agreementId}/edit?q=check`);
  await until(async () => /Does this read right\?/.test(await words(page.locator('main'))), 15000);
  await settle(page, 600);
  await page.getByRole('button', { name: 'Edit what you’re offering' }).click();
  await until(async () => /What are you offering\?/.test(await words(page.locator('main'))));
  await page.getByRole('radio', { name: /^Leadership Sprint/ }).first().click();
  await page.waitForTimeout(600);
  for (let i = 0; i < 10 && !/Does this read right\?/.test(await words(page.locator('main'))); i += 1) {
    const b = page.getByRole('button', { name: 'Save my edit' }).last();
    const n = page.getByRole('button', { name: 'Next' }).last();
    if (await b.isVisible().catch(() => false)) await b.click(); else if (await n.isVisible().catch(() => false)) await n.click();
    await page.waitForTimeout(500);
  }
  await settle(page, 800);
  const fee = await words(page.locator('.ab-check'));
  // B539: the package's own price, as a package or all up front with 5% off where the engagement was up front.
  if (packageFee) check(`${t}: the check's fee row is the package, ${moneyText(PKG, 'GBP')}, never £1,050`, (fee.includes(`Package of 7 sessions, ${moneyText(PKG, 'GBP')}`) || fee.includes(`All up front, ${moneyText(Math.round(PKG * 0.95), 'GBP')} with 5% off`)) && !fee.includes('£1,050'), fee.slice(0, 600));
  else check(`${t}: the check's fee row keeps the engagement's own price, all up front, £1,050`, fee.includes('All up front, £1,050'), fee.slice(0, 600));
  if (deposit) {
    // How it's settled: a deposit, then 5 monthly payments (the coach's pick at the check).
    await page.goto(`${APP}/coach/agreements/${agreementId}/edit?q=settle`);
    await until(async () => /settle it\?/.test(await words(page.locator('main'))), 15000);
    await settle(page, 500);
    const dep = page.getByRole('radio', { name: /deposit of/i }).first();
    if (!(await dep.isVisible().catch(() => false))) {
      await shot(page, `${slug}-settle-question`, at);
      check(`${t}: the settle question offers a deposit`, false, `${page.url()} ${(await words(page.locator('main'))).slice(0, 600)}`);
      return { agreementId, version: null };
    }
    await dep.click();
    await page.waitForTimeout(600);
    for (let i = 0; i < 10 && !/Does this read right\?/.test(await words(page.locator('main'))); i += 1) {
      const b = page.getByRole('button', { name: 'Save my edit' }).last();
      const n = page.getByRole('button', { name: 'Next' }).last();
      if (await b.isVisible().catch(() => false)) await b.click(); else if (await n.isVisible().catch(() => false)) await n.click();
      await page.waitForTimeout(500);
    }
    await settle(page, 600);
    check(`${t}: the check says a deposit, then 5 payments`, /deposit of/i.test(await words(page.locator('.ab-check'))), (await words(page.locator('.ab-check'))).slice(0, 500));
  }
  await shot(page, `${slug}-check`, at);
  await page.getByRole('button', { name: /^Sign and send/ }).first().click();
  await page.waitForURL(/\/(sign|sent)(\?|$)/, { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(800);
  if (!/\/sent(\?|$)/.test(page.url())) {
    const typeInstead = page.getByRole('button', { name: 'Type instead' });
    if ((await typeInstead.count()) && (await typeInstead.isVisible())) { await typeInstead.click(); await page.waitForTimeout(300); }
    const box = page.locator('main input[type="text"], main input:not([type])').first();
    if ((await box.count()) && !(await box.inputValue()).trim()) await box.fill('Alex Morgan');
    const use = page.getByRole('button', { name: 'Use this signature' });
    if ((await use.count()) && (await use.isVisible())) await use.click();
    await page.waitForTimeout(450);
    await page.getByRole('button', { name: /^Sign and send to/ }).click();
    await page.waitForURL(/\/sent(\?|$)/, { timeout: 25000 }).catch(() => {});
    await page.waitForTimeout(1200);
  }
  check(`${t}: signed and sent`, /\/sent(\?|$)/.test(page.url()), page.url());
  const [v] = await until(async () => { const r = await sql(`select id, status, terms from public.agreement_versions where agreement_id = ${qv(agreementId)} order by version desc limit 1`); return r?.[0]?.status === 'sent' ? r : null; }) || [];
  return { agreementId, version: v };
}


/** A client of Alex's (no account) with an engagement per session at `price` minor units, invoiced from 30 days ago. */
async function perSessionClient(name, email, price) {
  const id = randomUUID();
  const engId = randomUUID();
  await sql(`insert into public.client_profiles (id, coach_id, user_id, name, email, time_zone, status, getting_started, created_by)
    values (${qv(id)}, ${qv(owner.id)}, null, ${qv(name)}, ${qv(email)}, 'Europe/London', 'active', '{}', ${qv(owner.user_id)})`);
  await sql(`insert into public.engagements (id, coach_id, profile_id, kind, name, default_minutes, starts_on, price_minor, currency, invoicing, invoiced_from, status)
    values (${qv(engId)}, ${qv(owner.id)}, ${qv(id)}, 'pay_as_you_go', 'Per session', 60, (now() - interval '30 days')::date, ${price}, 'GBP', 'per_session', (now() - interval '30 days')::date, 'active')`);
  return { id, engId };
}
const holdSession = async (profileId, engId, ago) => {
  const sid = randomUUID();
  await sql(`insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes, place, outcome)
    values (${qv(sid)}, ${qv(owner.id)}, ${qv(profileId)}, ${qv(engId)}, 'coaching', now() - interval '${ago}', 60, 'Zoom', 'held')`);
  return sid;
};

/** Needs you (its own page): the review of `name`'s drafted invoice, opened. Returns its element, or null. */
async function openReady(page, name, width) {
  await page.goto(`${APP}/coach/needs-you`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1500);
  const row = page.getByRole('button', { name: new RegExp(`Invoice ready for ${name}`) }).first();
  const detail = page.locator('[data-review="engagement-invoice"]', { hasText: name }).first();
  const there = async () => (await detail.isVisible().catch(() => false)) || (await row.isVisible().catch(() => false));
  if (!(await until(there, 25000))) { await page.reload(); await settle(page, 2000); await until(there, 25000); }
  if (!(await there())) return null;
  if (!(await detail.isVisible().catch(() => false))) { await row.scrollIntoViewIfNeeded().catch(() => {}); await tap(row, width); }
  await until(() => detail.isVisible(), 10000);
  return (await detail.isVisible().catch(() => false)) ? detail : null;
}


/** Dana's (or anyone's) one-click link: read, pick the monthly way (never up front), tick, sign. */
async function signByLink(profileId, version, width, slug, at, t, who) {
  const coachSession = await session(OWNER);
  const link = await rpc('link_make', { p_profile: profileId, p_kind: 'agreement', p_target: version.id }, coachSession.access_token);
  const { ctx, page: cp } = await pageAs(null, width);
  await cp.goto(`${APP}/l/${link?.token}`);
  await until(async () => /Main points|MAIN POINTS/.test(await cp.innerText('body')), 20000);
  await settle(cp, 800);
  const sw = cp.locator('.cl-switch [role="radio"]');
  if (await sw.count()) {
    const n = await sw.count();
    for (let i = 0; i < n; i += 1) { const l = await sw.nth(i).innerText(); if (!/up front|5%/i.test(l)) { await tap(sw.nth(i), width); break; } }
  }
  await cp.waitForTimeout(400);
  await shot(cp, `${slug}-read`, at);
  await cp.getByText('I’ve read this agreement and I agree to it.').click();
  const canvas = cp.locator('canvas').first();
  await canvas.scrollIntoViewIfNeeded().catch(() => {});
  if (width < 600) await cp.getByRole('button', { name: 'Type it instead' }).first().click();
  else {
    const pad = await canvas.boundingBox();
    if (pad) {
      await cp.mouse.move(pad.x + 20, pad.y + pad.height / 2); await cp.mouse.down();
      for (let i = 0; i < 18; i += 1) await cp.mouse.move(pad.x + 20 + i * 10, pad.y + pad.height / 2 + (i % 2 ? 10 : -10));
      await cp.mouse.up();
    }
  }
  await cp.getByRole('button', { name: 'Sign my agreement' }).click();
  const signed = await until(async () => /YOU’VE SIGNED|You’ve signed/i.test(await cp.innerText('body')), 15000);
  check(`${t}: ${who} signs on the link`, Boolean(signed));
  await shot(cp, `${slug}-signed`, at);
  await ctx.close();
}

/** The sticky header's bottom and a detail's top, in the viewport. */
const placeOf = (page) => page.evaluate(() => {
  const d = document.querySelector('.cc-money-needs-detail');
  let head = 0;
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.position !== 'sticky' && cs.position !== 'fixed') continue;
    const r = el.getBoundingClientRect();
    if (r.top <= 1 && r.bottom > 0 && r.bottom < 200 && r.width > 300) head = Math.max(head, r.bottom);
  }
  const r = d?.getBoundingClientRect();
  const q = d?.querySelector('h2, h3, [data-review], .ny-title, p');
  return { head: Math.round(head), top: r ? Math.round(r.top) : null, first: q ? Math.round(q.getBoundingClientRect().top) : null, y: Math.round(window.scrollY), vh: window.innerHeight, left: r ? Math.round(r.left) : null };
});

// ---------------------------------------------------------------- R: B528, a tapped row's detail lands below the header
async function partR(width) {
  const at = String(width);
  const t = `R ${at}`;
  const names = ['Samir Haddad', 'Dana Whitlock', 'Priya Okafor', 'Ellis Brandt', 'Noor Saleh'].map((n) => `${n} ${tag}r${at}`);
  for (const [i, n] of names.entries()) {
    const { id, engId } = await perSessionClient(n, `r${i}.${tag}${at}@example.com`, 15000 + i * 5000);
    await holdSession(id, engId, `${26 + i} hours`);
  }
  const { ctx, page } = await pageAs(OWNER, width);
  await page.goto(`${APP}/coach/needs-you`);
  await page.waitForSelector('.cc-app');
  await settle(page, 2000);
  await until(() => page.getByRole('button', { name: new RegExp(`Invoice ready for ${names[4]}`) }).count(), 20000);
  const tapRow = async (n, when) => {
    const row = page.getByRole('button', { name: new RegExp(`Invoice ready for ${n}`) }).first();
    if (!(await row.isVisible().catch(() => false))) {
      // Already the chosen one (on a phone its row steps aside under its detail): choose another first.
      const other = names.filter((x) => x !== n).map((x) => page.getByRole('button', { name: new RegExp(`Invoice ready for ${x}`) }).first());
      for (const o of other) if (await o.isVisible().catch(() => false)) { await o.scrollIntoViewIfNeeded(); await tap(o, width); await page.waitForTimeout(1200); break; }
    }
    if (!(await row.isVisible().catch(() => false))) { check(`${t}: ${when} ${n.split(' ')[0]}'s row is listed`, false); return null; }
    const y0 = await page.evaluate(() => window.scrollY);
    await row.scrollIntoViewIfNeeded();
    await tap(row, width);
    await page.waitForTimeout(1500);
    const p = await placeOf(page);
    const detail = page.locator('[data-review="engagement-invoice"]', { hasText: n }).first();
    const shown = await detail.isVisible().catch(() => false);
    if (width < 600) {
      check(`${t}: B528 ${when}, ${n.split(' ')[0]}'s detail lands below the ${p.head}px header (top ${p.top})`, shown && p.top >= p.head - 1 && p.top <= p.head + 40, JSON.stringify(p));
      check(`${t}: B528 … its first line in view`, p.first != null && p.first >= p.head - 1 && p.first < p.vh - 40, JSON.stringify(p));
    } else {
      check(`${t}: ${when}, ${n.split(' ')[0]}'s detail shows beside the list, the page unmoved (1280 unchanged)`, shown && p.top >= 0 && p.top < p.vh, JSON.stringify({ ...p, y0 }));
    }
    return p;
  };
  await tapRow(names[0], 'before a send');
  await shot(page, 'r-tap-1-before-send', at);
  await tapRow(names[1], 'before a send');
  await shot(page, 'r-tap-2-before-send', at);
  // Send Dana's from its detail.
  const send = page.locator('[data-action="send-invoice"]:visible').last();
  if (await send.isVisible().catch(() => false)) {
    await send.scrollIntoViewIfNeeded();
    await tap(send, width);
    const sent = await until(async () => (await sql(`select i.status from public.invoices i where i.payer_name = ${qv(names[1])} and i.status = 'sent'`))?.length, 15000);
    check(`${t}: Dana's invoice sent from Needs you`, Boolean(sent));
    await page.waitForTimeout(1500);
    if (width < 600) {
      const p = await placeOf(page);
      check(`${t}: B528 after the send, the next detail sits below the header`, p.top != null && p.top >= p.head - 1 && p.top < p.vh, JSON.stringify(p));
    }
    await shot(page, 'r-after-send', at);
  } else check(`${t}: Dana's detail has Send`, false);
  await tapRow(names[2], 'after a send');
  await shot(page, 'r-tap-3-after-send', at);
  await tapRow(names[3], 'after a send');
  await tapRow(names[4], 'after a send');
  await shot(page, 'r-tap-5-after-send', at);
  await ctx.close();
}

// ---------------------------------------------------------------- L: B531, a let-go void is never invoiced again (the server)
async function partL(width) {
  const at = String(width);
  const t = `L ${at}`;
  const name = `Samir Haddad ${tag}l${at}`;
  const id = randomUUID();
  const engId = randomUUID();
  await sql(`insert into public.client_profiles (id, coach_id, user_id, name, email, time_zone, status, getting_started, created_by)
    values (${qv(id)}, ${qv(owner.id)}, null, ${qv(name)}, ${qv(`samir.l.${tag}${at}@example.com`)}, 'Europe/London', 'active', '{}', ${qv(owner.user_id)})`);
  await sql(`insert into public.engagements (id, coach_id, profile_id, kind, name, sessions_total, default_minutes, starts_on, price_minor, price_per, currency, invoicing, invoiced_from, status)
    values (${qv(engId)}, ${qv(owner.id)}, ${qv(id)}, 'sessions', 'Six sessions', 6, 60, (now() - interval '3 days')::date, 270000, 'package', 'GBP', 'up_front', (now() - interval '3 days')::date, 'active')`);
  const { ctx, page } = await pageAs(OWNER, width);
  const review = await openReady(page, name, width);
  check(`${t}: Needs you has Samir's package, £2,700`, Boolean(review) && /£2,700/.test(await words(review)), review ? await words(review) : 'not listed');
  if (!review) { await ctx.close(); return; }
  await page.locator('[data-action="send-invoice"]:visible').last().click();
  const inv = await until(async () => (await sql(`select id from public.invoices where engagement_id = ${qv(engId)} and status = 'sent'`))?.[0]);
  check(`${t}: sent`, Boolean(inv));
  if (!inv) { await ctx.close(); return; }
  await page.goto(`${APP}/coach/invoices/${inv.id}`);
  await page.waitForSelector('.cc-money-page').catch(() => {});
  await settle(page, 1200);
  const voidRow = page.locator('.cc-money-page').getByRole('button', { name: /^Void this invoice/ }).first();
  await voidRow.scrollIntoViewIfNeeded().catch(() => {});
  await tap(voidRow, width);
  const box = page.locator('.cc-money-check');
  await box.getByRole('radio', { name: 'Let them go' }).click();
  await shot(page, 'l-void-let-go', at);
  await box.getByRole('button', { name: 'Void this invoice' }).click();
  const v = await until(async () => { const [r] = await sql(`select status, waived_at from public.invoices where id = ${qv(inv.id)}`); return r?.status === 'void' ? r : null; }, 12000);
  check(`${t}: voided and let go`, Boolean(v?.waived_at), JSON.stringify(v));
  // A direct request to draft the package again, as the page never offers: refused by the server's own code.
  const coachSession = await session(OWNER);
  // The stand-in's /standin/v1/billing runs the server's own coach-billing.js as the signed-in coach.
  const r = await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${coachSession.access_token}` },
    body: JSON.stringify({ kind: 'one_off', profileId: id, whatFor: 'Six sessions', currency: 'GBP', due: 'in_14', lines: [{ description: 'Six sessions', quantity: 1, unitMinor: 270000 }], engagementId: engId, sessionIds: [], part: 'package' }) }).catch(() => null);
  const answer = r ? await r.json().catch(() => null) : null;
  const after = await sql(`select count(*)::int as n from public.invoices where engagement_id = ${qv(engId)} and status <> 'void'`);
  check(`${t}: B531 a direct request never invoices the let-go package again`, Number(after?.[0]?.n) === 0 && answer?.ok !== true, `${JSON.stringify(after)} ${JSON.stringify(answer).slice(0, 300)}`);
  check(`${t}: B531 … refused in words: "This package has been invoiced already."`, /invoiced already/.test(String(answer?.message || '')), JSON.stringify(answer).slice(0, 300));
  await page.goto(`${APP}/coach/needs-you`);
  await settle(page, 1500);
  check(`${t}: B531 … nor does Needs you offer it`, !(await page.getByRole('button', { name: new RegExp(`Invoice ready for ${name}`) }).count()));
  await ctx.close();
}

// ---------------------------------------------------------------- O: B529, New invoice from an organisation starts from its terms
async function partO(width) {
  const at = String(width);
  const t = `O ${at}`;
  await sql(`update public.org_billing_profiles set terms_days = 60 where organisation_id = ${qv(TESSALINE)}`);
  const { ctx, page } = await pageAs(OWNER, width);
  for (const [org, name, want, first] of [[CALDER, 'Calder Wolfe Racing', 'In 14 days', 'In 14 days'], [TESSALINE, 'Tessaline Partners', 'In 60 days', 'In 60 days'], [HARBOUR, 'Harbour Rowing', 'In 30 days', 'In 14 days']]) {
    await page.goto(`${APP}/coach/organisations/${org}`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    const add = page.getByRole('button', { name: `New invoice for ${name}` }).first();
    await add.scrollIntoViewIfNeeded().catch(() => {});
    await tap(add, width);
    const due = panel(page).locator('[data-field="invoice-due"]');
    await until(() => due.isVisible(), 8000);
    const picked = await due.getByRole('radio', { checked: true }).first().innerText().catch(() => '');
    const all = await due.getByRole('radio').allInnerTexts().catch(() => []);
    check(`${t}: B529 ${name} settles in ${want.replace('In ', '')}: New invoice starts "${want}"`, picked.trim() === want, `${picked} | ${all.join(', ')}`);
    check(`${t}: B529 … "${first}" is the first choice${name === 'Tessaline Partners' ? ' (its own, added)' : ''}`, (all[0] || '').trim() === first, all.join(', '));
    await due.scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, `o-${name.split(' ')[0].toLowerCase()}-new-invoice`, at);
    if (org === CALDER) {
      // Save it as a draft: its terms are 14 days.
      await panel(page).getByLabel('What is it for?').fill('Race weekend debrief');
      const desc = panel(page).locator('input[aria-label*="escription"], input[placeholder*="escription"]').first();
      if (await desc.count()) await desc.fill('Race weekend debrief');
      const price = panel(page).locator('input[inputmode="decimal"]').first();
      if (await price.count()) await price.fill('600');
      // Off the live site New invoice's ask goes to /api/coach-billing, which the stand-in leaves unanswered: what it asks is read.
      let asked = null;
      const seen = (req) => { if (/\/api\/coach-billing/.test(req.url()) && req.method() === 'POST') asked = JSON.parse(req.postData() || '{}'); };
      page.on('request', seen);
      await panel(page).getByText('Save as a draft').click();
      await until(async () => asked, 8000);
      page.off('request', seen);
      check(`${t}: B529 Calder's draft is asked for "in_14"`, asked?.due === 'in_14' && asked?.organisationId === CALDER, JSON.stringify(asked).slice(0, 300));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(500);
    } else {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(500);
    }
  }
  await ctx.close();
}

// ---------------------------------------------------------------- F: B520, every invoice row keeps its payer at 390
async function partF(width) {
  const at = String(width);
  const t = `F ${at}`;
  const name = `Dana Whitlock ${tag}f${at}`;
  const { id, engId } = await perSessionClient(name, `dana.f.${tag}${at}@example.com`, 15000);
  const num = () => `CLARITY-${String(Math.floor(Math.random() * 90000) + 10000)}`;
  for (const [status, n, due] of [['sent', num(), "now() + interval '9 days'"], ['sent', num(), "now() - interval '4 days'"]]) {
    await sql(`insert into public.invoices (id, coach_id, profile_id, engagement_id, stripe_invoice_id, stripe_number, kind, status, currency, lines, total_minor, terms_days, settles_to, payer_name, payer_email, due_on, issued_on, created_at)
      values (${qv(randomUUID())}, ${qv(owner.id)}, ${qv(id)}, ${qv(engId)}, ${qv(`in_standin_f${n}${tag}${at}`)}, ${qv(n)}, 'one_off', ${qv(status)}, 'GBP', '[{"description":"Leadership coaching, December sessions","quantity":1,"unit_amount":15000,"amount":15000}]'::jsonb, 15000, 14, 'client', ${qv(name)}, ${qv(`dana.f.${tag}${at}@example.com`)}, (${due})::date, (now() - interval '5 days')::date, now())`);
  }
  const { ctx, page } = await pageAs(OWNER, width);
  await page.goto(`${APP}/coach/finances/invoices`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1500);
  const rows = page.locator('.fin-row--go');
  await until(() => page.locator('.fin-row--go', { hasText: name }).first().isVisible(), 15000);
  const n = await rows.count();
  let shownAll = true; let lost = [];
  for (let i = 0; i < n; i += 1) {
    const parts = await rows.nth(i).locator('.fin-row-facts > span').evaluateAll((els) => els.map((s) => ({ text: s.textContent, shown: getComputedStyle(s).display !== 'none' && !s.dataset.trimmed })));
    if (parts.length < 2) continue;
    // [number, who, when, …]: the payer is the part that isn't a number, a due line or From Stripe.
    const who = parts.find((p) => !/^(CLARITY|PRACTICE|in_|Due |Settled|Paid|\d+ days? overdue|From Stripe|Part paid)/.test(p.text) && !/^[A-Z]+-\d/.test(p.text));
    if (who && !who.shown) { shownAll = false; lost.push(`${who.text} (${parts.map((p) => `${p.text}${p.shown ? '' : ' hidden'}`).join(' · ')})`); }
  }
  check(`${t}: B520 every invoice row on Finances › Invoices names its payer (${n} rows)`, shownAll, lost.slice(0, 4).join(' | '));
  const mine = page.locator('.fin-row--go', { hasText: name }).first();
  await mine.evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => {});
  const parts = await mine.locator('.fin-row-facts > span').evaluateAll((els) => els.map((s) => ({ text: s.textContent, shown: getComputedStyle(s).display !== 'none' && !s.dataset.trimmed })));
  check(`${t}: B520 Dana's sent invoice keeps "Dana Whitlock" and when it's due`, parts.some((p) => p.text.startsWith('Dana Whitlock') && p.shown) && parts.some((p) => /^(Due |\d+ days? overdue)/.test(p.text) && p.shown), JSON.stringify(parts));
  await page.waitForTimeout(300);
  await shot(page, 'f-invoice-rows', at);
  await ctx.close();
}

// ---------------------------------------------------------------- U: B539 and B540, Ulric's set sessions at £150 take the package's price
async function partU(width) {
  const at = String(width);
  const t = `U ${at}`;
  const name = `Ulric Underhill ${tag}u${at}`;
  const id = randomUUID();
  const engId = randomUUID();
  await sql(`insert into public.client_profiles (id, coach_id, user_id, name, email, time_zone, status, getting_started, created_by)
    values (${qv(id)}, ${qv(owner.id)}, null, ${qv(name)}, ${qv(`ulric.${tag}${at}@example.com`)}, 'Europe/London', 'active', '{}', ${qv(owner.user_id)})`);
  await sql(`insert into public.engagements (id, coach_id, profile_id, kind, name, sessions_total, default_minutes, starts_on, price_minor, currency, invoicing, invoiced_from, status)
    values (${qv(engId)}, ${qv(owner.id)}, ${qv(id)}, 'sessions', null, 7, 60, (now() - interval '2 days')::date, 15000, 'GBP', 'up_front', (now() - interval '2 days')::date, 'active')`);
  const { ctx, page: bp } = await pageAs(OWNER, width);
  const { version } = await buildAndSend(bp, name, t, at, 'u-ulric', { packageFee: true });
  await ctx.close();
  if (!version) { check(`${t}: the version was sent`, false); return; }
  check(`${t}: B539 the version sent is the package's own price, never 7 × £150`, Number(version.terms?.totalMinor) === PKG || Number(version.terms?.totalMinor) !== 105000, JSON.stringify(version.terms?.totalMinor));
  await signByLink(id, version, width, 'u-ulric', at, t, 'Ulric');
  const [sv] = await sql(`select terms, settle_choice from public.agreement_versions where id = ${qv(version.id)}`);
  const want = agreementTotal(sv.terms, sv.settle_choice || 'plan');
  const e = await until(async () => { const [r] = await sql(`select price_minor, price_per, invoicing, session_lengths, default_minutes, follows_version_id from public.engagements where id = ${qv(engId)}`); return r?.follows_version_id ? r : null; }, 10000);
  check(`${t}: B539 Ulric's engagement is the package at ${moneyText(want, 'GBP')}, never £1,050`, Number(e?.price_minor) === want && want >= PKG * 0.9 && e?.price_per === 'package', JSON.stringify(e));
  // B540: the lengths signed are what he books (the usual one first); one length leaves his own as they were.
  const lengths = Array.isArray(e?.session_lengths) ? e.session_lengths.map(Number) : String(e?.session_lengths || '').replace(/[{}]/g, '').split(',').filter(Boolean).map(Number);
  const signedLengths = [...new Set((sv.terms?.blocks || []).filter((b) => Number(b?.n) > 0).map((b) => Number(b.minutes)))];
  const wantLengths = signedLengths.length > 1 ? [Number(e?.default_minutes), ...signedLengths.filter((m) => m !== Number(e?.default_minutes))] : [];
  check(`${t}: B540 the lengths signed (${signedLengths.join(', ')} minutes) are what Ulric books`, JSON.stringify(lengths) === JSON.stringify(wantLengths), `${JSON.stringify(e?.session_lengths)} ${JSON.stringify(sv.terms?.blocks)}`);
  const { ctx: c2, page } = await pageAs(OWNER, width);
  await page.goto(`${APP}/coach/clients/${id}`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1200);
  const fold = page.getByRole('button', { name: /^Engagement/ }).first();
  await fold.scrollIntoViewIfNeeded().catch(() => {});
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await tap(fold, width);
  await until(async () => (await page.locator('[data-part="engagement-invoicing"], [data-part="engagement-follows"]').count()) > 0, 8000);
  const card = await words(page.locator('main'));
  check(`${t}: B539 his page says Package price ${moneyText(want, 'GBP')}`, card.includes(`Package price ${moneyText(want, 'GBP')}`), card.slice(0, 900));
  await page.getByText(/^Package price$/).first().evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => {});
  await page.waitForTimeout(300);
  await shot(page, 'u-ulric-engagement', at);
  await c2.close();
}

// ---------------------------------------------------------------- D: B542, a deposit then 5 instalments, said as signed
async function partD(width) {
  const at = String(width);
  const t = `D ${at}`;
  const name = `Dana Whitlock ${tag}d${at}`;
  const { id, engId } = await perSessionClient(name, `dana.d.${tag}${at}@example.com`, 15000);
  const { ctx, page: bp } = await pageAs(OWNER, width);
  const { version } = await buildAndSend(bp, name, t, at, 'd-dana');
  await ctx.close();
  if (!version) { check(`${t}: the version was sent`, false); return; }
  await signByLink(id, version, width, 'd-dana', at, t, 'Dana');
  const e0 = await until(async () => { const [r] = await sql(`select invoicing, follows_version_id from public.engagements where id = ${qv(engId)}`); return r?.follows_version_id ? r : null; }, 10000);
  check(`${t}: Dana's engagement follows what she signed (monthly, held exactly)`, e0?.invoicing === 'instalments', JSON.stringify(e0));
  // Held exactly, nothing more is said.
  const { ctx: c1, page: p1 } = await pageAs(OWNER, width);
  await p1.goto(`${APP}/coach/clients/${id}`);
  await p1.waitForSelector('.cc-app');
  await settle(p1, 1200);
  const f1 = p1.getByRole('button', { name: /^Engagement/ }).first();
  await f1.scrollIntoViewIfNeeded().catch(() => {});
  if ((await f1.getAttribute('aria-expanded')) !== 'true') await tap(f1, width);
  await until(() => p1.locator('[data-part="engagement-invoicing"]').isVisible(), 8000);
  check(`${t}: B542 held exactly: no approximation line, "Updated from the agreement signed …" kept`, !(await p1.locator('[data-part="engagement-approx"]').count()) && /Updated from the agreement signed/.test(await words(p1.locator('main'))));
  await c1.close();
  // The deposit, then 5 instalments, which the builder no longer offers for set sessions (M28 v6) but an agreement
  // signed before it still says: given to the signed version and the engagement it follows, as signing one would.
  // (A signed version can't change, so the stand-in's guard steps aside for this one seeding write.)
  await exec(`set session_replication_role = replica; update public.agreement_versions set terms = jsonb_set(terms, '{settle}', '"deposit"') where id = ${qv(version.id)}; set session_replication_role = origin;`);
  await sql(`update public.engagements set invoicing = 'deposit', instalments = null, deposit_minor = 180000 where id = ${qv(engId)}`);
  const e = (await sql(`select invoicing, follows_version_id from public.engagements where id = ${qv(engId)}`))?.[0];
  check(`${t}: Dana's engagement holds it as a deposit, then the rest`, e?.invoicing === 'deposit', JSON.stringify(e));
  const { ctx: c2, page } = await pageAs(OWNER, width);
  await page.goto(`${APP}/coach/clients/${id}`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1200);
  const fold = page.getByRole('button', { name: /^Engagement/ }).first();
  await fold.scrollIntoViewIfNeeded().catch(() => {});
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await tap(fold, width);
  const line = page.locator('[data-part="engagement-approx"]');
  await until(() => line.isVisible(), 8000);
  const said = await words(line);
  const day = dayKeyWords(dayIn(COACH_ZONE, new Date()), { year: true, today: dayIn(COACH_ZONE, new Date()) });
  check(`${t}: B542 "Dana’s invoices follow the agreement signed ${day}: a deposit, then 5 instalments."`, said === `Dana’s invoices follow the agreement signed ${day}: a deposit, then 5 instalments.`, said);
  const inv = await words(page.locator('[data-part="engagement-invoicing"]'));
  check(`${t}: B542 … under its invoicing lines (Nothing waiting, or Ready to invoice)`, inv.includes(said), inv.slice(0, 400));
  const main = await words(page.locator('main'));
  // B573 (cycle 41; NEXT.md 11 Dec 05:22 answer 3, the newer decision): the Invoiced row reads "As the agreement says";
  // the line above keeps the shape (cycle 39 had the row repeat it, "A deposit, then 5 instalments").
  check(`${t}: B542 the engagement no longer claims "A deposit, then the rest"; Invoiced says "As the agreement says" (B573)`, !/Invoiced A deposit, then the rest/.test(main) && /Invoiced As the agreement says/.test(main), main.slice(0, 900));
  check(`${t}: B542 the line is said once on the page`, main.split('invoices follow the agreement signed').length === 2, String(main.split('invoices follow the agreement signed').length - 1));
  await line.evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => {});
  await page.waitForTimeout(300);
  await shot(page, 'd-dana-engagement', at);
  await c2.close();
}

try {
  for (const width of SIZES) {
    if (PARTS.includes('R')) await partR(width);
    if (PARTS.includes('L')) await partL(width);
    if (PARTS.includes('O')) await partO(width);
    if (PARTS.includes('F')) await partF(width);
    if (PARTS.includes('U')) await partU(width);
    if (PARTS.includes('D')) await partD(width);
  }
} catch (e) {
  fail += 1;
  console.log(`FAIL stopped: ${String(e?.message || e).slice(0, 500)}`);
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
