// Cycle 38, helper "money" (NEXT.md 10 Dec 22:22 answer 2; REPORT cycle 37 For Claude 1b; BUILD-LIST B516, B520, B524,
// B525), in the browser, on the LOCAL STAND-IN only, as Alex Morgan (the seed's owner coach) walked as c01 Rowan (London)
// or c04 Joaquín (Chicago; WALKER=c01|c04, DEVICE_ZONE=America/Chicago), with invented clients. One size a run (SIZES=1280
// or 390, touch on 390), or both.
//
//   V  B516  Samir Haddad, per session at £450, has a session held yesterday: Needs you says his invoice is ready; Alex
//            sends it from Needs you, then voids it with "Invoice them again later": Needs you shows Samir's £450 draft
//            again (the redraft keyed by the invoice it was released from), and his page says Ready to invoice.
//   H  1b    Dana Whitlock, per session at £150, had a session held last week that no invoice has yet. Alex sends her the
//            Leadership Sprint and she signs by link: her engagement follows the package and keeps the £150 it was held
//            at (202's held_before), and Needs you still has her £150 draft for the session held before the agreement.
//   F  B520  Finances › Invoices: a draft waiting to send for Sam Carter keeps his name on its row at 390 (and 1280).
//   N  B524  Harbour Rowing's New invoice: Supplier number and Their reference draw the row chevron, as Sent to does.
//   G  B525  Finances › Invoices: the search row sits 20px above the first card (card-gap).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 WALKER=c01|c04 \
//     node --import ./tests/scores/register.mjs tests/c38/money.mjs   (or run-suites --only c38-money)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { standIn } from '../personas/lib/standin.mjs';
import { dayIn } from '../../src/lib/time/index.js';
import { moneyText } from '../../src/lib/agreements/currency.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54760').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4415').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.C38_SHOTS || process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle38-shots/money');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = (process.env.PARTS || 'V,H,F,N,G').split(',');
const WHO = `${process.env.WALKER || 'c01'}-`;
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const HARBOUR = '5eed0600-0003-4000-8000-000000000002';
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
async function buildAndSend(page, name, t, at, slug, { packageFee = true } = {}) {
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
  if (packageFee) check(`${t}: the check's fee row is the package, ${moneyText(PKG, 'GBP')}`, fee.includes(`Package of 7 sessions, ${moneyText(PKG, 'GBP')}`), fee.slice(0, 600));
  else check(`${t}: the check's fee row keeps the engagement's own price, all up front, £1,050`, fee.includes('All up front, £1,050'), fee.slice(0, 600));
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

// ---------------------------------------------------------------- V: B516, void then invoiced again later
async function partV(width) {
  const at = String(width);
  const t = `V ${at}`;
  const name = `Samir Haddad ${tag}${at}`;
  const { id, engId } = await perSessionClient(name, `samir.${tag}${at}@example.com`, 45000);
  const sid = await holdSession(id, engId, '26 hours');
  const { ctx, page } = await pageAs(OWNER, width);
  let review = await openReady(page, name, width);
  check(`${t}: Needs you says Samir's invoice is ready, £450`, Boolean(review) && /£450/.test(await words(review)), review ? await words(review) : 'not listed');
  await shot(page, 'v-ready', at);
  if (!review) { await ctx.close(); return; }
  check(`${t}: its key is the session's own`, (await review.getAttribute('data-draft')) === `eng:${engId}:${sid}`, await review.getAttribute('data-draft'));
  await page.locator('[data-action="send-invoice"]:visible').last().click();
  const inv = await until(async () => (await sql(`select i.id, i.status, i.total_minor from public.invoices i join public.invoice_sources x on x.invoice_id = i.id where x.session_id = ${qv(sid)} and i.status = 'sent'`))?.[0]);
  check(`${t}: sent from Needs you, £450`, Number(inv?.total_minor) === 45000, JSON.stringify(inv));
  const [done] = await until(async () => { const r = await sql(`select state from public.needs_you_done where item_key = ${qv(`eng:${engId}:${sid}`)}`); return r?.length ? r : null; }) || [];
  check(`${t}: the send marks its item done`, done?.state === 'done', JSON.stringify(done));
  if (!inv) { await ctx.close(); return; }
  // The invoice's page: Void, "Invoice them again later".
  await page.goto(`${APP}/coach/invoices/${inv.id}`);
  await page.waitForSelector('.cc-money-page').catch(() => {});
  await settle(page, 1200);
  const voidRow = page.locator('.cc-money-page').getByRole('button', { name: /^Void this invoice/ }).first();
  await voidRow.scrollIntoViewIfNeeded().catch(() => {});
  await tap(voidRow, width);
  const box = page.locator('.cc-money-check');
  await box.getByRole('radio', { name: 'Invoice them again later' }).click();
  check(`${t}: the void says they go on the next invoice`, /They’ll be on the next invoice drafted for them\./.test(await words(box)));
  await shot(page, 'v-void-again', at);
  await box.getByRole('button', { name: 'Void this invoice' }).click();
  const v = await until(async () => { const [r] = await sql(`select status, waived_at from public.invoices where id = ${qv(inv.id)}`); return r?.status === 'void' ? r : null; }, 12000);
  check(`${t}: voided, not let go`, Boolean(v) && !v.waived_at, JSON.stringify(v));
  await settle(page, 800);
  await shot(page, 'v-voided', at);
  // B516: back in Needs you, at the same £450, keyed by the invoice it was released from.
  review = await openReady(page, name, width);
  check(`${t}: B516 Needs you shows Samir's £450 draft again`, Boolean(review) && /£450/.test(await words(review)), review ? await words(review) : 'not listed');
  check(`${t}: B516 … keyed by the voided invoice, so the first send's Done never hides it`, review && (await review.getAttribute('data-draft')) === `eng:${engId}:${sid}:again:${inv.id}`, review ? await review.getAttribute('data-draft') : '');
  await shot(page, 'v-back-in-needs-you', at);
  // His page says it too.
  await page.goto(`${APP}/coach/clients/${id}`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1500);
  const fold = page.getByRole('button', { name: /^Engagement/ }).first();
  await fold.scrollIntoViewIfNeeded().catch(() => {});
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await tap(fold, width);
  await until(async () => /Ready to invoice/.test(await words(page.locator('main'))), 8000);
  const pageWords = await words(page.locator('main'));
  check(`${t}: B516 Samir's page says Ready to invoice, £450`, /Ready to invoice/.test(pageWords) && /£450/.test(pageWords), pageWords.slice(0, 700));
  await page.getByText(/Ready to invoice/).first().scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(500);
  await shot(page, 'v-client-page', at);
  await ctx.close();
}

// ---------------------------------------------------------------- H: 1b, a session held before signing
async function partH(width) {
  const at = String(width);
  const t = `H ${at}`;
  const name = `Dana Whitlock ${tag}h${at}`;
  const { id, engId } = await perSessionClient(name, `dana.h.${tag}${at}@example.com`, 15000);
  const sid = await holdSession(id, engId, '7 days');
  const { ctx, page: bp } = await pageAs(OWNER, width);
  const { version } = await buildAndSend(bp, name, t, at, 'h-dana');
  await ctx.close();
  if (!version) { check(`${t}: the version was sent`, false); return; }
  const width0 = width;
  // Dana's one-click link: she reads it, picks the 3 monthly payments and signs.
  const coachSession = await session(OWNER);
  const link = await rpc('link_make', { p_profile: id, p_kind: 'agreement', p_target: version.id }, coachSession.access_token);
  const { ctx: cctx, page: cp } = await pageAs(null, width0);
  await cp.goto(`${APP}/l/${link?.token}`);
  await until(async () => /Main points|MAIN POINTS/.test(await cp.innerText('body')), 20000);
  await settle(cp, 800);
  const sw = cp.locator('.cl-switch [role="radio"]');
  if (await sw.count()) {
    const n = await sw.count();
    for (let i = 0; i < n; i += 1) { const l = await sw.nth(i).innerText(); if (!/up front|5%/i.test(l)) { await tap(sw.nth(i), width0); break; } }
  }
  await cp.waitForTimeout(400);
  await shot(cp, 'h-dana-read', at);
  await cp.getByText('I’ve read this agreement and I agree to it.').click();
  const canvas = cp.locator('canvas').first();
  await canvas.scrollIntoViewIfNeeded().catch(() => {});
  if (width0 < 600) await cp.getByRole('button', { name: 'Type it instead' }).first().click();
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
  check(`${t}: Dana signs on her link`, Boolean(signed));
  await shot(cp, 'h-dana-signed', at);
  await cctx.close();


  const e = await until(async () => { const [r] = await sql(`select price_minor, invoicing, follows_version_id, held_before from public.engagements where id = ${qv(engId)}`); return r?.follows_version_id ? r : null; }, 8000);
  check(`${t}: the engagement follows the package signed`, e?.follows_version_id === version.id && e?.invoicing === 'instalments', JSON.stringify(e));
  const held = typeof e?.held_before === 'string' ? JSON.parse(e.held_before) : e?.held_before;
  check(`${t}: 202 it keeps the price held at, £150 per session`, Number(held?.price_minor) === 15000 && held?.invoicing === 'per_session', JSON.stringify(held));
  const { ctx: c2, page } = await pageAs(OWNER, width0);
  const review = await openReady(page, name, width0);
  const said = review ? await words(review) : '';
  check(`${t}: 1b Needs you has Dana's draft for the session held before the agreement, at £150`, Boolean(review) && /£150/.test(said) && !/£5,840|£1,946/.test(said), said || 'not listed');
  check(`${t}: 1b … that one session only`, review && (await review.getAttribute('data-draft')) === `eng:${engId}:${sid}`, review ? await review.getAttribute('data-draft') : '');
  await shot(page, 'h-held-before-in-needs-you', at);
  await c2.close();
}

// ---------------------------------------------------------------- F: B520, the payer kept on a draft's row
async function partF(width) {
  const at = String(width);
  const t = `F ${at}`;
  const name = `Sam Carter ${tag}${at}`;
  const { id, engId } = await perSessionClient(name, `sam.${tag}${at}@example.com`, 15000);
  await sql(`insert into public.invoices (id, coach_id, profile_id, engagement_id, stripe_invoice_id, kind, status, currency, lines, total_minor, terms_days, settles_to, payer_name, payer_email, created_at)
    values (${qv(randomUUID())}, ${qv(owner.id)}, ${qv(id)}, ${qv(engId)}, ${qv(`in_standin_f${tag}${at}`)}, 'one_off', 'draft', 'GBP', '[{"description":"Coaching session","quantity":1,"unit_amount":15000,"amount":15000}]'::jsonb, 15000, 14, 'client', ${qv(name)}, ${qv(`sam.${tag}${at}@example.com`)}, now())`);
  const { ctx, page } = await pageAs(OWNER, width);
  await page.goto(`${APP}/coach/finances/invoices`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1500);
  const row = page.locator('.fin-row--go', { hasText: name }).first();
  await until(() => row.isVisible(), 15000);
  await row.scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(400);
  const parts = await row.locator('.fin-row-facts > span').evaluateAll((els) => els.map((s) => ({ text: s.textContent, shown: getComputedStyle(s).display !== 'none' && !s.dataset.trimmed })));
  const who = parts.find((p) => p.text.startsWith('Sam Carter'));
  check(`${t}: B520 Waiting to send keeps Sam Carter's name on his draft's row`, Boolean(who?.shown), JSON.stringify(parts));
  check(`${t}: B520 … beside when it's due`, parts.some((p) => /^Due /.test(p.text) && p.shown), JSON.stringify(parts));
  await shot(page, 'f-waiting-to-send', at);
  await ctx.close();
}

// ---------------------------------------------------------------- N: B524, the rows that open an edit draw the chevron
async function partN(width) {
  const at = String(width);
  const t = `N ${at}`;
  const { ctx, page } = await pageAs(OWNER, width);
  await page.goto(`${APP}/coach/organisations/${HARBOUR}/invoices/new`);
  await page.waitForSelector('.cc-money-page h1').catch(() => {});
  await settle(page, 1200);
  for (const [key, label] of [['supplier', 'Supplier number'], ['reference', 'Their reference']]) {
    const row = page.locator(`.cc-money-oninv [data-row="${key}"]`);
    await row.scrollIntoViewIfNeeded().catch(() => {});
    const placed = await row.evaluate((r) => {
      const c = r.querySelector('.ds-li-value [class*="chevron"]');
      const n = r.querySelector('.ds-li-name');
      if (!c || !n) return null;
      const cr = c.getBoundingClientRect(); const rr = r.getBoundingClientRect();
      return { right: Math.round(rr.right - cr.right), top: Math.round(cr.top - n.getBoundingClientRect().top) };
    }).catch(() => null);
    check(`${t}: B524 ${label} draws the row chevron`, Boolean(placed), await words(row));
    check(`${t}: B524 … at the right end, on the name's line`, placed && placed.right < 40 && placed.top < 30, JSON.stringify(placed));
  }
  await tap(page.locator('.cc-money-oninv [data-row="supplier"]'), width);
  check(`${t}: B524 Supplier number still opens its box`, await until(() => page.getByLabel('What’s your supplier number?').isVisible(), 5000));
  await shot(page, 'n-new-invoice-rows', at);
  await ctx.close();
}

// ---------------------------------------------------------------- G: B525, the search row 20px above the first card
async function partG(width) {
  const at = String(width);
  const t = `G ${at}`;
  const { ctx, page } = await pageAs(OWNER, width);
  await page.goto(`${APP}/coach/finances/invoices`);
  await page.waitForSelector('.fin-search').catch(() => {});
  await settle(page, 1500);
  const gap = await page.evaluate(() => {
    const s = document.querySelector('.fin-search');
    let n = s?.nextElementSibling;
    while (n && !n.matches('.ds-card')) n = n.nextElementSibling;
    if (!s || !n) return null;
    return Math.round((n.getBoundingClientRect().top - s.getBoundingClientRect().bottom) * 10) / 10;
  });
  check(`${t}: B525 the search row sits 20px above the first card`, gap != null && Math.abs(gap - 20) <= 1, String(gap));
  await shot(page, 'g-finances-invoices', at);
  await ctx.close();
}

try {
  for (const width of SIZES) {
    if (PARTS.includes('V')) await partV(width);
    if (PARTS.includes('H')) await partH(width);
    if (PARTS.includes('F')) await partF(width);
    if (PARTS.includes('N')) await partN(width);
    if (PARTS.includes('G')) await partG(width);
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
