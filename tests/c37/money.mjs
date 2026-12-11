// Cycle 37, helper "money" (NEXT.md 10 Dec 18:22 answer 5, 16:22 answer 3e; BUILD-LIST B492, B510, B511, B415), in the
// browser, on the LOCAL STAND-IN only, as Alex Morgan (the seed's owner coach) walked as c01 Rowan (London) or c04
// Joaquín (Chicago; WALKER=c01|c04, DEVICE_ZONE=America/Chicago), with invented clients. One size a run (SIZES=1280 or
// 390, touch on 390), or both.
//
//   S  B492  Dana Whitlock books when she likes at £150 a session; one session held last week sits in Finances as a kept
//            draft. Alex makes her agreement, picks the Leadership Sprint (7 sessions, £5,840) and sends it; Dana signs by
//            her one-click link, in 3 monthly payments. Her engagement is now the package: 7 sessions, Package price
//            £5,840, in instalments, its days the agreement's, with "Updated from the agreement signed …"; nothing is
//            drafted from it at £150; the agreement's own first invoice is the signed first payment, dated today; the
//            draft for the session held before the agreement stays at £150 (it was held at that price).
//   U  B492  Ulric Underhill was set up as a package of 7 at £150 up front, the £1,050 package kept as a draft in
//            Finances before anything was signed. His agreement is made from it (all up front at the package's own price
//            since B539, cycle 39; £1,050 before) and he signs it in the portal: the engagement follows what was signed, and the £1,050 draft made
//            before is redrafted (gone: the agreement's own first invoice bills it, so it's never billed twice).
//   I  B510 + B415  Harbour Rowing's New invoice: Sent to and Addressed to draw the row chevron; with no invoices email
//            on its billing details and Tobias Wren's billing email on its record, the server's Send goes to Tobias (never
//            refused); Finances › Invoices' Search and Filter are 44px high at 1280 and 390.
//   W  B511  Add a client: a workshop at The Calls Hotel, Leeds, for a client in Leeds: the check says the town once.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 WALKER=c01|c04 \
//     node --import ./tests/scores/register.mjs tests/c37/money.mjs   (or run-suites --only c37-money)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { pickDay } from '../scenarios/drivers/next/booking.mjs';
import { standIn } from '../personas/lib/standin.mjs';
import { addDays, dayIn, dayKeyWords } from '../../src/lib/time/index.js';
import { moneyText } from '../../src/lib/agreements/currency.js';
import { equalParts } from '../../src/lib/coach/engagementInvoice.js';
import { agreementSchedule, agreementTotal } from '../../src/lib/agreements/settling.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54760').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4415').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.C37_SHOTS || process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle37-shots/money');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = (process.env.PARTS || 'S,U,I,W').split(',');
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
  // B539 (cycle 39, NEXT.md 11 Dec 01:22 answer 1a): on a set-sessions engagement the package's own price wins, all up
  // front with 5% off as the engagement was up front, never 7 × £150 (cycle 37 checked the old £1,050 here).
  else check(`${t}: B539 the check's fee row is the package's own price, all up front, never £1,050`, fee.includes(`All up front, ${moneyText(Math.round(PKG * 0.95), 'GBP')} with 5% off`) && !fee.includes('£1,050'), fee.slice(0, 600));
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

/** The coach's view of the client's engagement (the Engagement fold opened), its words. */
async function engagementCard(page, profileId, width) {
  await page.goto(`${APP}/coach/clients/${profileId}`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1200);
  const fold = page.getByRole('button', { name: /^Engagement/ }).first();
  await fold.scrollIntoViewIfNeeded().catch(() => {});
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await tap(fold, width);
  await until(async () => (await page.locator('[data-part="engagement-follows"], [data-part="engagement-invoicing"]').count()) > 0, 8000);
  await page.waitForTimeout(400);
  const line = page.locator('[data-part="engagement-follows"]');
  await (await line.count() ? line : fold).scrollIntoViewIfNeeded().catch(() => {});
  // The fold's own content (the line's parent), else the page's.
  const inner = (await line.count()) ? line.locator('xpath=..') : page.locator('main');
  return words(inner);
}

/** The engagement row as kept. */
const engagementOf = async (id) => (await sql(`select kind, sessions_total, price_minor, price_per, currency, invoicing, instalments, starts_on::text as starts_on, ends_on::text as ends_on, follows_version_id, follows_signed_at from public.engagements where id = ${qv(id)}`))?.[0];

// ---------------------------------------------------------------- S: Dana signs by link (B492)
async function partS(width) {
  const at = String(width);
  const t = `S ${at}`;
  const id = randomUUID();
  const engId = randomUUID();
  const name = `Dana Whitlock ${tag}${at}`;
  const email = `dana.${tag}${at}@example.com`;
  await sql(`insert into public.client_profiles (id, coach_id, user_id, name, email, time_zone, status, getting_started, created_by)
    values (${qv(id)}, ${qv(owner.id)}, null, ${qv(name)}, ${qv(email)}, 'Europe/London', 'active', '{}', ${qv(owner.user_id)})`);
  await sql(`insert into public.engagements (id, coach_id, profile_id, kind, name, default_minutes, starts_on, price_minor, currency, invoicing, invoiced_from, status)
    values (${qv(engId)}, ${qv(owner.id)}, ${qv(id)}, 'pay_as_you_go', 'Per session', 60, (now() - interval '30 days')::date, 15000, 'GBP', 'per_session', (now() - interval '30 days')::date, 'active')`);
  // One session held last week, kept as a draft in Finances at £150 before anything was signed.
  const sid = randomUUID();
  await sql(`insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes, place, outcome)
    values (${qv(sid)}, ${qv(owner.id)}, ${qv(id)}, ${qv(engId)}, 'coaching', now() - interval '7 days', 60, 'Zoom', 'held')`);
  const invId = randomUUID();
  await sql(`insert into public.invoices (id, coach_id, profile_id, engagement_id, stripe_invoice_id, kind, status, currency, lines, total_minor, terms_days, settles_to, payer_name, payer_email, created_at)
    values (${qv(invId)}, ${qv(owner.id)}, ${qv(id)}, ${qv(engId)}, ${qv(`in_standin_${tag}${at}`)}, 'one_off', 'draft', 'GBP', '[{"description":"Coaching session","quantity":1,"unit_amount":15000,"amount":15000}]'::jsonb, 15000, 14, 'client', ${qv(name)}, ${qv(email)}, now() - interval '6 days')`);
  await sql(`insert into public.invoice_sources (coach_id, invoice_id, session_id, minutes) values (${qv(owner.id)}, ${qv(invId)}, ${qv(sid)}, 60)`);

  const { ctx, page: bp } = await pageAs(OWNER, width);
  const { agreementId, version } = await buildAndSend(bp, name, t, at, 's-dana');
  await ctx.close();
  if (!version) { check(`${t}: the version was sent`, false); return; }

  // Dana's one-click link: she reads it, picks the 3 monthly payments and signs.
  const coachSession = await session(OWNER);
  const link = await rpc('link_make', { p_profile: id, p_kind: 'agreement', p_target: version.id }, coachSession.access_token);
  const { ctx: cctx, page: cp } = await pageAs(null, width);
  await cp.goto(`${APP}/l/${link?.token}`);
  await until(async () => /Main points|MAIN POINTS/.test(await cp.innerText('body')), 20000);
  await settle(cp, 800);
  const sw = cp.locator('.cl-switch [role="radio"]');
  if (await sw.count()) {
    const n = await sw.count();
    for (let i = 0; i < n; i += 1) { const l = await sw.nth(i).innerText(); if (!/up front|5%/i.test(l)) { await tap(sw.nth(i), width); break; } }
  }
  await cp.waitForTimeout(400);
  await shot(cp, 's-dana-read', at);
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
  check(`${t}: Dana signs on her link`, Boolean(signed));
  await shot(cp, 's-dana-signed', at);
  await cctx.close();

  const [sv] = await sql(`select status, settle_choice, terms->>'startsOn' as starts, terms->>'endsOn' as ends from public.agreement_versions where id = ${qv(version.id)}`);
  check(`${t}: signed in 3 monthly payments`, sv?.status === 'signed' && sv?.settle_choice === 'plan', JSON.stringify(sv));
  const e = await until(async () => { const r = await engagementOf(engId); return r?.follows_version_id ? r : null; }, 8000) || await engagementOf(engId);
  check(`${t}: B492 the engagement is the package: a set number, 7 sessions`, e?.kind === 'sessions' && Number(e?.sessions_total) === 7, JSON.stringify(e));
  check(`${t}: B492 … at the signed price, ${moneyText(PKG, 'GBP')} for the package`, Number(e?.price_minor) === PKG && e?.price_per === 'package' && e?.currency === 'GBP', JSON.stringify(e));
  check(`${t}: B492 … invoiced as signed, in 3 instalments`, e?.invoicing === 'instalments' && Number(e?.instalments) === 3, JSON.stringify(e));
  check(`${t}: B492 … from the agreement's own days`, e?.starts_on === (sv?.starts && sv.starts > today ? sv.starts : today) && (!sv?.ends || e?.ends_on === sv.ends), `${JSON.stringify(e)} ${JSON.stringify(sv)}`);
  check(`${t}: B492 … and it follows the version signed`, e?.follows_version_id === version.id && Boolean(e?.follows_signed_at), JSON.stringify(e));
  const [kept] = await sql(`select status, total_minor from public.invoices where id = ${qv(invId)}`);
  check(`${t}: B492 the draft for the session held before the agreement stays at £150`, kept?.status === 'draft' && Number(kept?.total_minor) === 15000, JSON.stringify(kept));

  // The coach's page: the engagement says it, and nothing is drafted from it at the old price.
  const { ctx: c2, page } = await pageAs(OWNER, width);
  const card = await engagementCard(page, id, width);
  const signedWords = dayKeyWords(today, { year: true, today });
  check(`${t}: B492 the engagement says "Updated from the agreement signed ${signedWords}."`, card.includes(`Updated from the agreement signed ${signedWords}.`), card.slice(0, 700));
  check(`${t}: B492 … Package price ${moneyText(PKG, 'GBP')}, 7 sessions, A package in instalments`, card.includes(`Package price ${moneyText(PKG, 'GBP')}`) && /7 sessions/.test(card) && card.includes('A package in instalments') && !/£150\b/.test(card), card.slice(0, 900));
  check(`${t}: B492 … nothing drafted from it at £150`, /Nothing is waiting to be invoiced\./.test(card) && !/Ready to invoice/.test(card), card.slice(0, 900));
  await shot(page, 's-dana-engagement', at);

  // Every new draft is the agreement's, at the signed price and days: the schedule the server drafts from (settling.js's
  // agreementSchedule, coach-billing's `draft`), its first payment at signing, then a month apart; none from the engagement.
  const versions = await sql(`select id, version, status, terms, settle_choice, client_signed_at, sponsor_signed_at, total_minor, currency, funded_by from public.agreement_versions where agreement_id = ${qv(agreementId)}`);
  const plan = agreementSchedule(versions, { zone: 'Europe/London' });
  const parts = equalParts(PKG, 3);
  check(`${t}: B492 every draft to come is the agreement's: ${parts.map((x) => moneyText(x, 'GBP')).join(', ')}, from today a month apart`,
    plan.length === 3 && plan.every((x, i) => x.amount === parts[i]) && plan[0].day === today && plan.reduce((a, x) => a + x.amount, 0) === PKG, JSON.stringify(plan.map((x) => [x.n, x.day, x.amount])));
  const drafts = await sql(`select total_minor from public.invoices where profile_id = ${qv(id)} and status in ('draft', 'sent') and id <> ${qv(invId)}`);
  check(`${t}: B492 … and no draft from the engagement at £150`, drafts.every((d) => Number(d.total_minor) !== 15000), JSON.stringify(drafts));
  // The agreement's page, its Main points (the coach's view of what was signed).
  await page.goto(`${APP}/coach/agreements/${agreementId}`);
  await settle(page, 1200);
  const points = await words(page.locator('main'));
  check(`${t}: B492 the agreement's Main points say ${moneyText(PKG, 'GBP')}, in 3 monthly payments`, points.includes(moneyText(PKG, 'GBP')) && /3 monthly/.test(points), points.slice(0, 900));
  await shot(page, 's-dana-agreement', at);
  await c2.close();
}

// ---------------------------------------------------------------- U: Ulric signs in the portal, up front (B492)
async function partU(width) {
  const at = String(width);
  const t = `U ${at}`;
  const id = randomUUID();
  const engId = randomUUID();
  const name = `Ulric Underhill ${tag}${at}`;
  const email = `ulric.${tag}${at}@example.com`;
  await exec(`
    insert into auth.users (id, email, aud, role, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
      values (md5(${qv(email)})::uuid, ${qv(email)}, 'authenticated', 'authenticated', now() - interval '3 days', now() - interval '3 days', now(), '{"provider":"email"}', '{}');
    insert into public.profiles (id, first_name, last_name, email, terms_accepted, created_at, updated_at)
      values (md5(${qv(email)})::uuid, 'Ulric', ${qv(`Underhill ${tag}${at}`)}, ${qv(email)}, true, now() - interval '3 days', now())
      on conflict (id) do update set first_name = excluded.first_name, last_name = excluded.last_name, terms_accepted = true;
    select set_config('clarity.linking', 'on', false);
    insert into public.client_profiles (id, coach_id, user_id, name, email, time_zone, status, getting_started, created_by)
      values (${qv(id)}, ${qv(owner.id)}, md5(${qv(email)})::uuid, ${qv(name)}, ${qv(email)}, 'Europe/London', 'active', '{}', ${qv(owner.user_id)});
    select set_config('clarity.linking', '', false);
  `);
  await sql(`insert into public.engagements (id, coach_id, profile_id, kind, name, sessions_total, default_minutes, starts_on, price_minor, currency, invoicing, invoiced_from, status)
    values (${qv(engId)}, ${qv(owner.id)}, ${qv(id)}, 'sessions', null, 7, 60, (now() - interval '2 days')::date, 15000, 'GBP', 'up_front', (now() - interval '2 days')::date, 'active')`);
  // The package of 7 at £150, drafted from the engagement and kept as a draft before anything was signed.
  const invId = randomUUID();
  await sql(`insert into public.invoices (id, coach_id, profile_id, engagement_id, engagement_part, stripe_invoice_id, kind, status, currency, lines, total_minor, terms_days, settles_to, payer_name, payer_email, created_at)
    values (${qv(invId)}, ${qv(owner.id)}, ${qv(id)}, ${qv(engId)}, 'package', ${qv(`in_standin_u${tag}${at}`)}, 'one_off', 'draft', 'GBP', '[{"description":"7 coaching sessions","quantity":7,"unit_amount":15000,"amount":105000}]'::jsonb, 105000, 14, 'client', ${qv(name)}, ${qv(email)}, now() - interval '1 day')`);

  const { ctx, page: bp } = await pageAs(OWNER, width);
  const { version } = await buildAndSend(bp, name, t, at, 'u-ulric', { packageFee: false });
  await ctx.close();
  if (!version) { check(`${t}: the version was sent`, false); return; }

  // Ulric in the portal: reads, ticks, signs (typed), choosing up front.
  const { ctx: uctx, page: up } = await pageAs(email, width);
  await up.goto(`${APP}/coaching/agreement/${version.id}`);
  await settle(up, 1500);
  const next = () => up.locator('.ds-tool-foot .ds-btn--primary, .ds-tool-foot button.ds-btn--primary').last();
  let signedIn = false;
  for (let i = 0; i < 12 && !signedIn; i += 1) {
    const body = await words(up.locator('body'));
    if (/You’ve signed|YOU’VE SIGNED|How would you like to settle\?|You’re all set|Signed/i.test(body) && !/I’ve read this agreement and I agree to it\./.test(body)) { signedIn = true; break; }
    const sw = up.locator('.cl-switch [role="radio"]');
    if (await sw.count()) {
      const n = await sw.count();
      for (let k = 0; k < n; k += 1) { const l = await sw.nth(k).innerText(); if (/up front|5%/i.test(l) && (await sw.nth(k).getAttribute('aria-checked')) !== 'true') { await tap(sw.nth(k), width); break; } }
    }
    const tick = up.getByText('I’ve read this agreement and I agree to it.');
    if (await tick.isVisible().catch(() => false)) {
      const box = up.getByRole('checkbox', { name: /I’ve read this agreement/ }).first();
      if (!(await box.isChecked().catch(() => false))) await tick.click();
      const typeIt = up.getByText('Type it instead');
      if (await typeIt.isVisible().catch(() => false)) await typeIt.click();
      const typed = up.locator('main input[type="text"]').first();
      if (await typed.isVisible().catch(() => false) && !(await typed.inputValue()).trim()) await typed.fill(`Ulric Underhill`);
      await shot(up, 'u-ulric-sign', at);
    }
    const n = next();
    if (await n.isVisible().catch(() => false)) await n.click(); else break;
    await up.waitForTimeout(900);
  }
  const [sv] = await until(async () => { const r = await sql(`select status, settle_choice from public.agreement_versions where id = ${qv(version.id)}`); return r?.[0]?.status === 'signed' ? r : null; }, 10000) || [];
  check(`${t}: Ulric signs in the portal`, sv?.status === 'signed', `${JSON.stringify(sv)} ${(await words(up.locator('main'))).slice(0, 300)}`);
  await shot(up, 'u-ulric-signed', at);
  await uctx.close();

  const [signedV] = await sql(`select terms, settle_choice from public.agreement_versions where id = ${qv(version.id)}`);
  const want = agreementTotal(signedV.terms, signedV.settle_choice || 'plan');
  const e = await until(async () => { const r = await engagementOf(engId); return r?.follows_version_id ? r : null; }, 8000) || await engagementOf(engId);
  check(`${t}: B492 the engagement is up front at what was signed, ${moneyText(want, 'GBP')} (the agreement's own total)`, e?.invoicing === 'up_front' && Number(e?.price_minor) === want && e?.price_per === 'package' && Number(e?.sessions_total) === 7, JSON.stringify(e));
  const [old] = await sql(`select count(*)::int as n from public.invoices where id = ${qv(invId)}`);
  check(`${t}: B492 the £1,050 package drafted before the signing is redrafted (gone; the agreement bills it)`, Number(old?.n) === 0, JSON.stringify(old));
  const { ctx: c2, page } = await pageAs(OWNER, width);
  const card = await engagementCard(page, id, width);
  check(`${t}: B492 Ulric's engagement says it, Package price ${moneyText(want, 'GBP')}, A package up front`, /Updated from the agreement signed /.test(card) && card.includes(`Package price ${moneyText(want, 'GBP')}`) && card.includes('A package up front') && /Nothing is waiting to be invoiced\./.test(card), card.slice(0, 900));
  await shot(page, 'u-ulric-engagement', at);
  await page.goto(`${APP}/coach/finances/invoices`);
  await settle(page, 1200);
  const fin = await words(page.locator('main'));
  check(`${t}: B492 Finances lists no draft for Ulric any more`, !fin.includes(name), fin.slice(0, 400));
  await shot(page, 'u-finances', at);
  await c2.close();
}

// ---------------------------------------------------------------- I: B510 chevrons, B415 44px
async function partI(width) {
  const at = String(width);
  const t = `I ${at}`;
  const { ctx, page } = await pageAs(OWNER, width);
  await page.goto(`${APP}/coach/organisations/${HARBOUR}/invoices/new`);
  await page.waitForSelector('.cc-money-page h1').catch(() => {});
  await settle(page, 1200);
  const sentTo = page.locator('[data-row="sent-to"]');
  const addressed = page.locator('.ds-li', { hasText: 'Addressed to' }).first();
  await sentTo.scrollIntoViewIfNeeded().catch(() => {});
  const chev = async (row) => (await row.locator('.ds-li-value .ds-chevron, .ds-li-value [class*="chevron"]').count()) > 0;
  check(`${t}: B510 Sent to draws the row chevron`, await sentTo.count() > 0 && await chev(sentTo), await words(sentTo));
  check(`${t}: B510 Addressed to draws the row chevron`, await addressed.count() > 0 && await chev(addressed), await words(addressed));
  // The chevron sits at the row's right end on the name's line (chevron-line).
  const placed = await page.evaluate(() => {
    const out = [];
    for (const row of document.querySelectorAll('.ds-li--go')) {
      if (!/Sent to|Addressed to/.test(row.textContent)) continue;
      const c = row.querySelector('.ds-li-value [class*="chevron"]');
      const n = row.querySelector('.ds-li-name');
      if (!c || !n) { out.push(false); continue; }
      const cr = c.getBoundingClientRect(); const rr = row.getBoundingClientRect();
      out.push(rr.right - cr.right < 40 && cr.top < n.getBoundingClientRect().top + 30);
    }
    return out;
  });
  check(`${t}: B510 … at the right end, on the name's line`, placed.length === 2 && placed.every(Boolean), JSON.stringify(placed));
  await shot(page, 'i-new-invoice-rows', at);
  // B510's server: Harbour Rowing's billing details say no invoices email, its record has Tobias Wren's billing email.
  // Send goes to Tobias (orgBillTo's order, on the server too), never "Add Harbour Rowing's invoices email first."
  const [profileWas] = await sql(`select invoices_email from public.org_billing_profiles where organisation_id = ${qv(HARBOUR)} and coach_id = ${qv(owner.id)}`);
  const [orgWas] = await sql(`select billing_email from public.organisations where id = ${qv(HARBOUR)}`);
  const tobias = `tobias.${tag}${at}@harbour-rowing.example`;
  await sql(`update public.org_billing_profiles set invoices_email = null where organisation_id = ${qv(HARBOUR)} and coach_id = ${qv(owner.id)}`);
  await sql(`update public.organisations set billing_email = ${qv(tobias)} where id = ${qv(HARBOUR)}`);
  const [elena] = await sql(`select e.id as eng, e.profile_id as pid, e.organisation_id, e.price_minor, e.price_per, e.currency, e.invoicing, e.split_percent from public.engagements e where e.profile_id = '5eed0600-0002-4000-8000-000000000006' limit 1`);
  await sql(`update public.engagements set organisation_id = ${qv(HARBOUR)}, price_minor = 15000, price_per = null, currency = 'GBP', invoicing = 'per_session', split_percent = null,
    left_agreement_id = '5eed0600-0009-4000-8000-000000000016', left_agreement_on = (now() - interval '20 days')::date where id = ${qv(elena.eng)}`);
  const sid = randomUUID();
  await sql(`insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes, place, outcome) values (${qv(sid)}, ${qv(owner.id)}, ${qv(elena.pid)}, ${qv(elena.eng)}, 'coaching', now() - interval '3 hours', 60, 'Zoom', 'held')`);
  const coachTok = (await session(OWNER)).access_token;
  const sent = await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${coachTok}` },
    body: JSON.stringify({ kind: 'org_invoice_send', organisationId: HARBOUR, sessionIds: [sid], entryIds: [], evidenceIds: [], sessionPriceMinor: 15000 }) }).then((r) => r.json()).catch((e) => ({ ok: false, message: String(e) }));
  const [made] = await sql(`select i.payer_email, i.status from public.invoice_sources x join public.invoices i on i.id = x.invoice_id where x.session_id = ${qv(sid)}`);
  check(`${t}: B510 the server sends Harbour Rowing's invoice to the record's billing email (Tobias Wren)`, sent?.ok === true && made?.status === 'sent' && made?.payer_email === tobias, `${JSON.stringify(sent).slice(0, 300)} ${JSON.stringify(made)}`);
  await sql(`update public.org_billing_profiles set invoices_email = ${profileWas?.invoices_email ? qv(profileWas.invoices_email) : 'null'} where organisation_id = ${qv(HARBOUR)} and coach_id = ${qv(owner.id)}`);
  await sql(`update public.organisations set billing_email = ${orgWas?.billing_email ? qv(orgWas.billing_email) : 'null'} where id = ${qv(HARBOUR)}`);
  await page.goto(`${APP}/coach/finances/invoices`);
  await settle(page, 1200);
  const box = page.getByRole('searchbox', { name: 'Search invoices' }).or(page.getByLabel('Search invoices')).first();
  await box.waitFor().catch(() => {});
  const h = await box.evaluate((el) => el.getBoundingClientRect().height).catch(() => 0);
  const filter = page.locator('.fin-search .ds-filter > .ds-btn').first();
  const fh = await filter.evaluate((el) => el.getBoundingClientRect().height).catch(() => 0);
  check(`${t}: B415 Search invoices is 44px high`, Math.round(h) === 44, String(h));
  check(`${t}: B415 Filter beside it is 44px high`, Math.round(fh) === 44, String(fh));
  await shot(page, 'i-finances-search', at);
  await ctx.close();
}

// ---------------------------------------------------------------- W: B511, the town said once
async function partW(width) {
  const at = String(width);
  const t = `W ${at}`;
  const who = { name: `Ulric Underhill ${tag}w${at}`, email: `ulric.w.${tag}${at}@example.com` };
  const DAY = [45, 46, 47].map((n) => addDays(today, n)).find((d) => ![0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()));
  const { ctx, page } = await pageAs(OWNER, width);
  await page.goto(`${APP}/coach/clients`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1200);
  await page.locator('.ds-addlink[aria-label="Add a client"]').first().click();
  await panel(page).locator('[data-step="who"]').waitFor();
  await panel(page).getByLabel('Name', { exact: true }).fill(who.name);
  await panel(page).getByLabel('Email', { exact: true }).fill(who.email);
  const zone = panel(page).getByRole('combobox', { name: 'Time zone' });
  await zone.click(); await zone.fill('Leeds');
  await until(async () => (await page.locator('[role=listbox]:visible [role=option]').first().innerText()).startsWith('Leeds'));
  await zone.press('Enter');
  await panel(page).locator('[data-action="add-client"]').click();
  await until(async () => (await panel(page).locator('[data-step]').getAttribute('data-step')) === 'coaching');
  await radio(page, 'kind', 'A workshop').click();
  await page.waitForTimeout(250);
  const placeField = panel(page).locator('[data-field="place"]');
  await placeField.getByRole('radio', { name: 'In person', exact: true }).click();
  await page.waitForTimeout(200);
  await placeField.getByLabel('Where is it?').fill('The Calls Hotel, Leeds');
  await radio(page, 'invoicing', 'A package up front').click();
  await panel(page).getByRole('textbox', { name: /^(Package price|Price of the workshop|Price)/ }).first().fill('900');
  await page.waitForTimeout(200);
  await panel(page).locator('[data-field="starts"]').locator('button').first().click();
  check(`${t}: the workshop's day is picked from the calendar`, await pickDay(page, page, DAY, quiet), DAY);
  await page.waitForTimeout(300);
  await panel(page).locator('[data-action="make-agreement"]').click();
  await page.waitForURL(/\/coach\/agreements\/[0-9a-f-]{36}\/edit/, { timeout: 15000 }).catch(() => {});
  await until(async () => (await page.locator('.ds-tool-q').first().innerText()).trim() === 'Does this read right?', 15000);
  await settle(page, 800);
  const said = await words(page.locator('main'));
  const line = `On ${dayKeyWords(DAY, { year: true, today })}, in person at The Calls Hotel, Leeds`;
  check(`${t}: B511 the check says "${line}"`, said.includes(line), said.slice(0, 700));
  const when = said.slice(said.indexOf('On '), said.indexOf(' Edit', said.indexOf('On ')));
  check(`${t}: B511 … with the town once (no ", Leeds time" after it)`, !/Leeds time/.test(when) && (when.match(/Leeds/g) || []).length === 1, when);
  await shot(page, 'w-workshop-check', at);
  await ctx.close();
}

try {
  for (const width of SIZES) {
    if (PARTS.includes('S')) await partS(width);
    if (PARTS.includes('U')) await partU(width);
    if (PARTS.includes('I')) await partI(width);
    if (PARTS.includes('W')) await partW(width);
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
