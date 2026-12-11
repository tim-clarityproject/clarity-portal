// Cycle 41, helper "money" (NEXT.md 11 Dec 05:22 answers 1, 3 and 5 and Claude's call on "as we agree"; 03:22 answer 2;
// BUILD-LIST B571 with B540, B574, B573, B581, B560), in the browser, on the LOCAL STAND-IN only, as Alex Morgan (the
// seed's owner coach) walked as c01 Rowan (London) or c04 Joaquín (Chicago; WALKER=c01|c04, DEVICE_ZONE=America/Chicago),
// with invented clients. One size a run (SIZES=1280 or 390, touch on 390), or both. (B568's own browser check is
// tests/coach/cycle5-money.mjs's B70, whose words were brought up to B468's.)
//
//   U  B571  Ulric Underhill, 7 sessions at £150 booked when he likes (60 minutes), is sent the Leadership Sprint: the
//      B581  check says "7 sessions, at times you agree, the first 90 minutes, then 60" (never "(as we agree)"); he
//      B540  signs by link and his engagement books [60, 90], the usual length first; the agreement says it too.
//   P  B574  Priya Rao, ongoing at £600 a month, is offered the Leadership Sounding Board: its own £1,940 a month,
//            never the engagement's £600.
//   D  B573  Dana Whitlock signs the Sprint, then holds it as a deposit, then 5 payments: Invoiced reads "As the
//            agreement says", and the line above keeps the shape, once.
//   K  B560  Kit Calloway (Calder Wolfe Racing's driver coach client, paying himself), 2 sessions up front with extras at
//            £180, holds 3 before signing the Sprint: Needs you drafts the third as "Extra coaching session" at £180.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 WALKER=c01|c04 \
//     node --import ./tests/scores/register.mjs tests/c41/money.mjs   (or run-suites --only c41-money)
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
const SHOTS = process.env.C41_SHOTS || process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle41-shots/money');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = (process.env.PARTS || 'U,P,D,K').split(',');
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
async function buildAndSend(page, name, t, at, slug, { packageFee = true, deposit = false, pkgName = 'Leadership Sprint', onCheck = null } = {}) {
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
  await page.getByRole('radio', { name: new RegExp(`^${pkgName}`) }).first().click();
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
  if (onCheck) await onCheck(fee);
  else if (packageFee) check(`${t}: the check's fee row is the package, ${moneyText(PKG, 'GBP')}, never £1,050`, (fee.includes(`Package of 7 sessions, ${moneyText(PKG, 'GBP')}`) || fee.includes(`All up front, ${moneyText(Math.round(PKG * 0.95), 'GBP')} with 5% off`)) && !fee.includes('£1,050'), fee.slice(0, 600));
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


/** A client of Alex's (no account) with an engagement, from `e` (columns), and its id. */
async function clientWith(name, email, e) {
  const id = randomUUID();
  const engId = randomUUID();
  await sql(`insert into public.client_profiles (id, coach_id, user_id, name, email, time_zone, status, getting_started, created_by)
    values (${qv(id)}, ${qv(owner.id)}, null, ${qv(name)}, ${qv(email)}, 'Europe/London', 'active', '{}', ${qv(owner.user_id)})`);
  const cols = { id: engId, coach_id: owner.id, profile_id: id, ...e };
  const keys = Object.keys(cols);
  await sql(`insert into public.engagements (${keys.join(', ')}) values (${keys.map((k) => (cols[k] === null ? 'null' : /^\(|^now\(/.test(String(cols[k])) ? cols[k] : typeof cols[k] === 'number' ? cols[k] : qv(cols[k]))).join(', ')})`);
  return { id, engId };
}
/** The client page's Engagement fold, opened; its words. */
async function engagementFold(page, id, width) {
  await page.goto(`${APP}/coach/clients/${id}`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1200);
  const fold = page.getByRole('button', { name: /^Engagement/ }).first();
  await fold.scrollIntoViewIfNeeded().catch(() => {});
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await tap(fold, width);
  await until(async () => (await page.locator('[data-part="engagement-invoicing"], [data-part="engagement-follows"]').count()) > 0, 8000);
  return words(page.locator('main'));
}
const lengthsOf = (v) => (Array.isArray(v) ? v.map(Number) : String(v || '').replace(/[{}]/g, '').split(',').filter(Boolean).map(Number));

// ---------------------------------------------------------------- U: B571, B540 and B581, Ulric's Sprint keeps its 90 first
async function partU(width) {
  const at = String(width);
  const t = `U ${at}`;
  const name = `Ulric Underhill ${tag}u${at}`;
  const { id, engId } = await clientWith(name, `ulric.${tag}${at}@example.com`, { kind: 'sessions', sessions_total: 7, default_minutes: 60,
    starts_on: '(now() - interval \'2 days\')::date', price_minor: 15000, currency: 'GBP', invoicing: 'up_front', invoiced_from: '(now() - interval \'2 days\')::date', status: 'active' });
  const { ctx, page: bp } = await pageAs(OWNER, width);
  const { version } = await buildAndSend(bp, name, t, at, 'u-ulric', { onCheck: async (fee) => {
    check(`${t}: B571 the check says the Sprint's own lengths, "the first 90 minutes, then 60"`, /7 sessions, at times you agree, the first 90 minutes, then 60/.test(fee), fee.slice(0, 600));
    check(`${t}: B581 no "(as we agree)" on the check`, !/as we agree/i.test(fee), fee.slice(0, 600));
    check(`${t}: B539 the fee is the package's own, never £1,050`, !fee.includes('£1,050') && (fee.includes(moneyText(PKG, 'GBP')) || fee.includes(moneyText(Math.round(PKG * 0.95), 'GBP'))), fee.slice(0, 600));
  } });
  await ctx.close();
  if (!version) { check(`${t}: the version was sent`, false); return; }
  check(`${t}: B571 the version sent keeps the blocks 1 × 90, then 6 × 60`, JSON.stringify((version.terms?.blocks || []).map((b) => [Number(b.n), Number(b.minutes)])) === '[[1,90],[6,60]]', JSON.stringify(version.terms?.blocks));
  check(`${t}: B581 the version's rhythm stays "As we agree" (said as "at times you agree")`, version.terms?.rhythm === 'As we agree', version.terms?.rhythm);
  await signByLink(id, version, width, 'u-ulric', at, t, 'Ulric');
  const e = await until(async () => { const [r] = await sql(`select session_lengths, default_minutes, price_minor, price_per, follows_version_id from public.engagements where id = ${qv(engId)}`); return r?.follows_version_id ? r : null; }, 10000);
  check(`${t}: B540 Ulric's engagement books [60, 90], the usual length first`, JSON.stringify(lengthsOf(e?.session_lengths)) === '[60,90]' && Number(e?.default_minutes) === 60, JSON.stringify(e));
  const { ctx: c2, page } = await pageAs(OWNER, width);
  const main = await engagementFold(page, id, width);
  check(`${t}: B540 his page's Booked as names both lengths`, /Booked as[^.]*60[^.]*90|Booked as[^.]*90[^.]*60/.test(main), main.slice(0, 900));
  await page.getByText(/^Booked as$/).first().evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => {});
  await page.waitForTimeout(300);
  await shot(page, 'u-ulric-booked-as', at);
  // The signed agreement itself says it the same way (its Main points, as the client read it).
  await page.goto(`${APP}/coach/agreements/${version.agreement_id || (await sql(`select agreement_id from public.agreement_versions where id = ${qv(version.id)}`))[0].agreement_id}`);
  await settle(page, 1500);
  const doc = await words(page.locator('main'));
  check(`${t}: B581 the agreement page never says "as we agree"`, !/as we agree/i.test(doc), doc.slice(0, 600));
  await shot(page, 'u-ulric-agreement', at);
  await c2.close();
}

// ---------------------------------------------------------------- P: B574, an ongoing engagement's monthly price gives way
async function partP(width) {
  const at = String(width);
  const t = `P ${at}`;
  const name = `Priya Rao ${tag}p${at}`;
  const [sb] = await sql(`select personal_price_minor as p from public.pricing_packages where name = 'Leadership Sounding Board' limit 1`);
  const SB = Number(sb?.p) || 194000;
  await clientWith(name, `priya.${tag}${at}@example.com`, { kind: 'ongoing', default_minutes: 60, starts_on: '(now() - interval \'2 days\')::date', price_minor: 60000,
    currency: 'GBP', invoicing: 'monthly', invoiced_from: '(now() - interval \'2 days\')::date', status: 'active' });
  const { ctx, page } = await pageAs(OWNER, width);
  await buildAndSend(page, name, t, at, 'p-priya', { pkgName: 'Leadership Sounding Board', onCheck: async (fee) => {
    check(`${t}: B574 the Sounding Board is its own ${moneyText(SB, 'GBP')}/month, never £600`, fee.includes(`${moneyText(SB, 'GBP')}/month`) && !fee.includes('£600'), fee.slice(0, 600));
  } });
  await ctx.close();
}

// ---------------------------------------------------------------- D: B573, Invoiced reads "As the agreement says"
async function partD(width) {
  const at = String(width);
  const t = `D ${at}`;
  const name = `Dana Whitlock ${tag}d${at}`;
  const { id, engId } = await clientWith(name, `dana.${tag}${at}@example.com`, { kind: 'pay_as_you_go', name: 'Per session', default_minutes: 60,
    starts_on: '(now() - interval \'30 days\')::date', price_minor: 15000, currency: 'GBP', invoicing: 'per_session', invoiced_from: '(now() - interval \'30 days\')::date', status: 'active' });
  const { ctx, page: bp } = await pageAs(OWNER, width);
  const { version } = await buildAndSend(bp, name, t, at, 'd-dana', { onCheck: async () => {} });
  await ctx.close();
  if (!version) { check(`${t}: the version was sent`, false); return; }
  await signByLink(id, version, width, 'd-dana', at, t, 'Dana');
  await until(async () => { const [r] = await sql(`select follows_version_id from public.engagements where id = ${qv(engId)}`); return r?.follows_version_id; }, 10000);
  // Signed before M28 v6 dropped it: a deposit, then 5 payments (as c39's part D seeds it).
  await exec(`set session_replication_role = replica; update public.agreement_versions set terms = jsonb_set(terms, '{settle}', '"deposit"') where id = ${qv(version.id)}; set session_replication_role = origin;`);
  await sql(`update public.engagements set invoicing = 'deposit', instalments = null, deposit_minor = 180000 where id = ${qv(engId)}`);
  const { ctx: c2, page } = await pageAs(OWNER, width);
  const main = await engagementFold(page, id, width);
  check(`${t}: B573 Invoiced reads "As the agreement says"`, /Invoiced As the agreement says/.test(main), main.slice(0, 900));
  check(`${t}: B573 never "Invoiced A deposit, then 5 instalments" or "…then the rest"`, !/Invoiced A deposit/.test(main), main.slice(0, 900));
  const line = await words(page.locator('[data-part="engagement-approx"]'));
  check(`${t}: B573 the line keeps the shape, once`, /: a deposit, then 5 instalments\.$/.test(line) && main.split('a deposit, then 5 instalments').length === 2, `${line} | ${main.split('a deposit, then 5 instalments').length - 1}`);
  await page.getByText(/^Invoiced$/).first().evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => {});
  await page.waitForTimeout(300);
  await shot(page, 'd-dana-invoiced', at);
  await c2.close();
}

// ---------------------------------------------------------------- K: B560, an extra held before signing is drafted
async function partK(width) {
  const at = String(width);
  const t = `K ${at}`;
  const name = `Kit Calloway ${tag}k${at}`;
  const { id, engId } = await clientWith(name, `kit.${tag}${at}@example.com`, { kind: 'sessions', name: 'Two sessions', sessions_total: 2, default_minutes: 60,
    starts_on: '(now() - interval \'40 days\')::date', price_minor: 15000, currency: 'GBP', invoicing: 'up_front', extra_price_minor: 18000,
    invoiced_from: '(now() - interval \'40 days\')::date', status: 'active' });
  // The package was invoiced up front and settled before.
  await sql(`insert into public.invoices (id, coach_id, profile_id, engagement_id, engagement_part, kind, status, currency, total_minor, terms_days, settles_to, payer_name, lines)
    values (${qv(randomUUID())}, ${qv(owner.id)}, ${qv(id)}, ${qv(engId)}, 'package', 'one_off', 'paid', 'GBP', 30000, 14, 'client', ${qv(name)}, '[]'::jsonb)`);
  const sids = [];
  for (const ago of ['30 days', '20 days', '10 days']) {
    const sid = randomUUID();
    sids.push(sid);
    await sql(`insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes, place, outcome)
      values (${qv(sid)}, ${qv(owner.id)}, ${qv(id)}, ${qv(engId)}, 'coaching', now() - interval '${ago}', 60, 'Zoom', 'held')`);
  }
  const extra = sids[2];
  const { ctx, page: bp } = await pageAs(OWNER, width);
  const before = await openReady(bp, name, width);
  check(`${t}: before signing, the third session waits as an extra at £180`, Boolean(before) && /£180/.test(await words(before)), before ? await words(before) : 'not listed');
  const { version } = await buildAndSend(bp, name, t, at, 'k-kit', { onCheck: async () => {} });
  await ctx.close();
  if (!version) { check(`${t}: the version was sent`, false); return; }
  await signByLink(id, version, width, 'k-kit', at, t, 'Kit');
  const e = await until(async () => { const [r] = await sql(`select held_before, follows_version_id from public.engagements where id = ${qv(engId)}`); return r?.follows_version_id ? r : null; }, 10000);
  check(`${t}: B560 the extra's own price is kept with what it was held at`, Number(e?.held_before?.extra_price_minor) === 18000, JSON.stringify(e?.held_before));
  const { ctx: c2, page } = await pageAs(OWNER, width);
  const detail = await openReady(page, name, width);
  const said = detail ? await words(detail) : '';
  check(`${t}: B560 after signing, Needs you still drafts the extra held before, at £180`, /Extra coaching session/.test(said) && /£180/.test(said), said || 'not listed');
  check(`${t}: B560 … never at the package's price, nor the package's own sessions`, !/£5,|£150\b/.test(said), said);
  await shot(page, 'k-kit-extra-after-signing', at);
  // Once drafted and sent it is on one invoice; nothing is drafted twice.
  const send = page.locator('[data-action="send-invoice"]:visible').last();
  if (detail && (await send.isVisible().catch(() => false))) {
    await send.scrollIntoViewIfNeeded();
    await tap(send, width);
    const on = await until(async () => { const r = await sql(`select count(*)::int as n from public.invoice_sources where session_id = ${qv(extra)} and released_at is null`); return Number(r?.[0]?.n) === 1 ? r : null; }, 15000);
    check(`${t}: B560 sent, the extra is on one invoice`, Boolean(on));
    await page.goto(`${APP}/coach/needs-you`); await settle(page, 1500);
    check(`${t}: B560 … and isn't drafted again`, !(await page.getByRole('button', { name: new RegExp(`Invoice ready for ${name}`) }).count()));
  } else check(`${t}: B560 the draft has Send`, false);
  await c2.close();
}

try {
  for (const width of SIZES) {
    if (PARTS.includes('U')) await partU(width);
    if (PARTS.includes('P')) await partP(width);
    if (PARTS.includes('D')) await partD(width);
    if (PARTS.includes('K')) await partK(width);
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
