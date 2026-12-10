// Cycle 36, helper "inv" (NEXT.md 10 Dec 17:22 answers 5 and 6; BUILD-LIST B360, B489, B493), in the browser, on the
// LOCAL STAND-IN only, as Alex Morgan (the seed's owner coach), walked by Dr Rowan Ashby-Kerr (c01, London) or Joaquín
// Hallorann (c04, Chicago, WALKER=c04 with DEVICE_ZONE=America/Chicago), at 1280 and 390 (SIZES), in the set week.
//   O  B360   Harbour Rowing with no billing email (1280: the email emptied; 390: no billing details at all). Preview
//             and send says "Choose who this goes to." under the Sent to row and puts the coach on it; Sent to opens
//             "Who does this go to?" with their contacts with an email (an invented finance contact, Tobias Wren,
//             first) and "Add an email" at the foot. Run 1 picks Tobias; run 2 adds an email typed. "Saved to their
//             billing details.", the email is on their billing details, and the invoice is previewed (B344: "It goes
//             from Alex Morgan, and replies come to you.") and sent to it, never leaving the New invoice page.
//   G  B489   Sam's Tools sent: a Get unstuck link emailed, then "Send it again" in the panel and on its row.
//   D  B493   Ulric's workshop in 3 instalments: the second draft reads "…, £1,500, to send Sat 9 Jan 2027", with "for"
//             once.
//   P  B493   Finances › Pricing › Update all prices: one help line ("Clients keep their price until they renew."), the
//             rounding rule behind its ⓘ.
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only c36-inv --api-port <API> --app-port <APP>
// It writes to the stand-in: run it on a fresh one each time. Browsers are muted (register.mjs).
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54830').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4385').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle36-shots/inv');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = (process.env.PARTS || 'O,G,D,P').split(',');
const WHO = `${process.env.WALKER || 'c01'}-`;
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const ELENA = '5eed0600-0002-4000-8000-000000000006';
const ELENA_ENG = '5eed0600-0004-4000-8000-000000000006';
const HARBOUR = '5eed0600-0003-4000-8000-000000000002';
const SAM = '5eed0600-0002-4000-8000-000000000001';
const TEAM = '5eed0600-0009-4000-8000-000000000016';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 600)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const headers = { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' };
const rest = async (path) => (await fetch(`${API}/rest/v1/${path}`, { headers })).json().catch(() => null);
const post = async (table, body) => { const r = await fetch(`${API}/rest/v1/${table}`, { method: 'POST', headers, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`POST ${table}: ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json(); };
const patch = async (path, body) => { const r = await fetch(`${API}/rest/v1/${path}`, { method: 'PATCH', headers, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`PATCH ${path}: ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json(); };
const del = (path) => fetch(`${API}/rest/v1/${path}`, { method: 'DELETE', headers }).catch(() => null);
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, at) => page.screenshot({ path: join(SHOTS, `${WHO}${name}-${at}-r${RUN}.png`) }).catch(() => {});
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: process.env.DEVICE_ZONE || 'Europe/London', locale: 'en-GB' });
  const s = await session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  if (process.env.DEVICE_ZONE && process.env.DEVICE_ZONE !== 'Europe/London') {
    await page.addLocatorHandler(page.locator('[data-zone-ask]').first(), async () => { await page.getByRole('button', { name: /^Keep UK time/ }).first().click(); });
  }
  return { ctx, page };
}
const tap = (loc, width) => (width < 600 ? loc.tap() : loc.click());

const owner = await session(OWNER);
const [coach] = await rest(`coaches?select=id,user_id,full_name&user_id=eq.${owner.user.id}`);

// ---------------------------------------------------------------- O: B360 and B344
async function partO(width) {
  const at = String(width);
  const t = `O ${at}`;
  const adding = RUN === '2';
  const [profileWas] = await rest(`org_billing_profiles?select=*&organisation_id=eq.${HARBOUR}&coach_id=eq.${coach.id}`);
  const [orgWas] = await rest(`organisations?select=billing_email,billing_contact&id=eq.${HARBOUR}`);
  const [engWas] = await rest(`engagements?select=organisation_id,price_minor,price_per,currency,invoicing,split_percent,left_agreement_id,left_agreement_on&id=eq.${ELENA_ENG}`);
  // 1280: their billing details are there but say nowhere to send; 390: none at all.
  if (width < 600) await del(`org_billing_profiles?organisation_id=eq.${HARBOUR}&coach_id=eq.${coach.id}`);
  else await patch(`org_billing_profiles?organisation_id=eq.${HARBOUR}&coach_id=eq.${coach.id}`, { invoices_email: null });
  await patch(`organisations?id=eq.${HARBOUR}`, { billing_email: null, billing_contact: null }).catch(() => {});
  const [finance] = await post('organisation_contacts', { organisation_id: HARBOUR, name: `Tobias Wren ${tag}${at}`, email: `tobias.${tag}${at}@harbour-rowing.example`, job_title: 'Finance manager', roles: ['invoices'] });
  await patch(`engagements?id=eq.${ELENA_ENG}`, { organisation_id: HARBOUR, price_minor: 15000, price_per: 'session', currency: 'GBP', invoicing: 'per_session', split_percent: null,
    left_agreement_id: TEAM, left_agreement_on: new Date(Date.now() - 20 * 86400000).toISOString().slice(0, 10) });
  const [s] = await post('coach_sessions', { coach_id: coach.id, profile_id: ELENA, engagement_id: ELENA_ENG, kind: 'coaching', starts_at: new Date(Date.now() - 3 * 3600000).toISOString(), minutes: 60, place: 'Zoom', outcome: 'held' });
  const typed = `ledger.${tag}${at}@harbour-rowing.example`;
  const want = adding ? typed : finance.email;
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    const url = `${APP}/coach/organisations/${HARBOUR}/invoices/new`;
    await page.goto(url);
    await page.waitForSelector('.cc-money-page h1');
    await settle(page, 1000);
    const listed0 = await until(async () => /Elena Vasquez/.test(await words(page.locator('.cc-money-ticks'))), 12000);
    check(`${t}: Elena's held session is there to invoice`, listed0, await words(page.locator('.cc-money-ticks')));
    const sentTo = page.locator('[data-row="sent-to"]');
    check(`${t}: the Sent to row says "Not set yet" and can be pressed`, /Not set yet/.test(await words(sentTo)) && (await sentTo.evaluate((el) => el.tagName)) === 'BUTTON');
    // 1. Preview and send with nowhere to send it: the line under Sent to, the coach moved there, no PDF made.
    await tap(page.getByRole('button', { name: 'Preview and send' }), width);
    const line = page.locator('[data-row="sent-to"] + .cc-problem[role="alert"]');
    await line.waitFor({ timeout: 8000 }).catch(() => {});
    check(`${t}: B360 the refusal reads "Choose who this goes to." straight under the Sent to row`, (await words(line)) === 'Choose who this goes to.', await words(page.locator('.cc-money-page')));
    check(`${t}: B360 no line with no way on`, !/Add where their invoices go first|so the invoice knows where to go/.test(await words(page.locator('.cc-money-page'))));
    await page.waitForTimeout(400);
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('data-row'));
    const inView = await sentTo.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; });
    check(`${t}: B360 and moves the coach to the Sent to row (in view, focused)`, focused === 'sent-to' && inView, `${focused} ${inView}`);
    check(`${t}: and no preview opened`, await page.getByRole('button', { name: /^Send to Harbour Rowing/ }).count() === 0);
    await shot(page, 'o1-choose-who', at);
    // 2. The picker.
    await tap(sentTo, width);
    const pick = panel(page);
    await pick.getByText('Who does this go to?').first().waitFor();
    const listed = await words(pick);
    check(`${t}: B360 the picker lists their contacts with an email, the finance contact first`, /Tobias Wren/.test(listed) && /Margaret Hale/.test(listed)
      && (await pick.locator('[data-sent-to]').first().getAttribute('data-sent-to')) === finance.email, listed.slice(0, 400));
    check(`${t}: B360 with "Add an email" at the foot`, await pick.getByRole('button', { name: 'Add an email' }).count() === 1);
    await shot(page, 'o2-picker', at);
    if (adding) {
      await tap(pick.getByRole('button', { name: 'Add an email' }), width);
      const box = pick.getByLabel('What’s their email?');
      await box.fill('ledger@');
      await tap(pick.getByRole('button', { name: 'Use this email' }), width);
      check(`${t}: B360 a half-typed email is refused under its box`, /Type an email address like finance@company.com/.test(await words(pick)));
      await box.fill(typed);
      await shot(page, 'o3-add-email', at);
      await tap(pick.getByRole('button', { name: 'Use this email' }), width);
    } else {
      await tap(pick.locator(`[data-sent-to="${finance.email}"]`), width);
    }
    const toast = await until(async () => /Saved to their billing details\./.test(await words(page.locator('.ds-toast-region'))), 8000);
    check(`${t}: B360 "Saved to their billing details."`, toast, await words(page.locator('.ds-toast-region')));
    const kept = await until(async () => (await rest(`org_billing_profiles?select=invoices_email&organisation_id=eq.${HARBOUR}&coach_id=eq.${coach.id}`))?.[0]?.invoices_email === want, 8000);
    check(`${t}: B360 the email is now on their billing details`, kept, JSON.stringify(await rest(`org_billing_profiles?select=invoices_email&organisation_id=eq.${HARBOUR}`)));
    check(`${t}: B360 the Sent to row shows it, the line gone`, (await words(sentTo)).includes(want) && await page.locator('[data-row="sent-to"] + .cc-problem').count() === 0, await words(sentTo));
    check(`${t}: still on the New invoice page`, page.url() === url, page.url());
    await shot(page, 'o4-sent-to-set', at);
    // 3. Preview (B344) and send.
    await tap(page.getByRole('button', { name: 'Preview and send' }), width);
    const sendButton = page.getByRole('button', { name: /^Send to Harbour Rowing/ });
    await sendButton.waitFor({ timeout: 25000 });
    await panel(page).locator('.ny-say').waitFor({ timeout: 25000 }).catch(() => {});
    const say = await words(panel(page).locator('.ny-say'));
    check(`${t}: B344 the preview says "It goes from ${coach.full_name}, and replies come to you."`, say.endsWith(`It goes from ${coach.full_name}, and replies come to you.`) && !/your own email/.test(say), say);
    await shot(page, 'o5-preview', at);
    await tap(sendButton, width);
    const made = await until(async () => (await rest(`invoice_sources?select=invoice_id,invoices(status,payer_email)&session_id=eq.${s.id}`))?.find((x) => x.invoices?.status === 'sent'), 30000);
    check(`${t}: B360 sent from the New invoice page, to the email chosen`, made?.invoices?.payer_email === want, JSON.stringify(made).slice(0, 300));
    await page.waitForURL(/\/coach\/invoices\//, { timeout: 15000 }).catch(() => {});
    await settle(page, 600);
    await shot(page, 'o6-sent', at);
  } finally {
    await ctx.close();
    if (engWas) await patch(`engagements?id=eq.${ELENA_ENG}`, engWas).catch(() => {});
    await del(`organisation_contacts?id=eq.${finance.id}`);
    if (orgWas) await patch(`organisations?id=eq.${HARBOUR}`, orgWas).catch(() => {});
    if (profileWas) {
      const { stripe_customer_id: a, bank_details: b, ...back } = profileWas;
      const [now] = await rest(`org_billing_profiles?select=id&organisation_id=eq.${HARBOUR}&coach_id=eq.${coach.id}`);
      if (now) await patch(`org_billing_profiles?id=eq.${now.id}`, { ...back, id: now.id }).catch(() => {});
      else await post('org_billing_profiles', back).catch(() => {});
    }
  }
}

// ---------------------------------------------------------------- G: B489 (S35-9)
async function partG(width) {
  const at = String(width);
  const t = `G ${at}`;
  const { ctx, page } = await pageAs(OWNER, width);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: APP }).catch(() => {});
  try {
    await page.goto(`${APP}/coach/clients/${SAM}`);
    const card = page.locator('.cc-tools-sent');
    await card.waitFor({ timeout: 30000 });
    await settle(page);
    await tap(card.getByRole('button', { name: 'Add a tool to send' }), width);
    const p1 = panel(page);
    await p1.getByRole('button', { name: 'Make the link' }).waitFor();
    await tap(p1.getByRole('radio', { name: /Get unstuck/ }), width);
    await tap(p1.getByRole('button', { name: 'Make the link' }), width);
    await p1.locator('.ds-address').first().waitFor({ timeout: 15000 });
    const emailIt = p1.getByRole('button', { name: /^Email it to Sam/ });
    check(`${t}: the first send reads "Email it to Sam"`, await emailIt.count() === 1);
    await tap(emailIt, width);
    const again = await until(async () => (await p1.getByRole('button', { name: 'Send it again' }).count()) === 1, 15000);
    check(`${t}: B489 once emailed, the panel offers "Send it again"`, again, await words(p1));
    check(`${t}: B489 never "Email it to Sam again"`, !/Email it to Sam again/.test(await words(p1)));
    await shot(page, 'g1-send-again-panel', at);
    await tap(p1.getByRole('button', { name: 'Done' }), width);
    await card.getByText(/Emailed /).first().waitFor({ timeout: 10000 }).catch(() => {});
    const row = await words(card);
    check(`${t}: B489 the Tools sent row says "Send it again" too`, await card.getByRole('button', { name: /^Send it again, Get unstuck/ }).count() >= 1 && !/Email it to Sam again/.test(row), row.slice(0, 300));
    await card.scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, 'g2-send-again-row', at);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- D: B493 (one "for")
async function partD(width) {
  const at = String(width);
  const t = `D ${at}`;
  const pid = randomUUID();
  await post('client_profiles', { id: pid, coach_id: coach.id, name: `Ulric Underhill ${tag}${at}`, email: `ulric.${tag}${at}@example.com`, time_zone: 'Europe/London', status: 'active' });
  await post('engagements', { id: randomUUID(), coach_id: coach.id, profile_id: pid, kind: 'workshop', name: 'Leadership workshop', status: 'active', starts_on: '2027-03-10', default_minutes: 180,
    price_minor: 450000, price_per: 'package', currency: 'GBP', invoicing: 'instalments', instalments: 3 });
  const { ctx, page } = await pageAs(OWNER, width);
  const lines = () => words(page.locator('[data-part="engagement-invoicing"]'));
  try {
    await page.goto(`${APP}/coach/clients/${pid}`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1000);
    if (!(await page.locator('[data-part="engagement-invoicing"]').count())) {
      const fold = page.getByRole('button', { name: /^Engagement\b/ }).first();
      await fold.scrollIntoViewIfNeeded().catch(() => {});
      await tap(fold, width);
      await page.waitForSelector('[data-part="engagement-invoicing"]');
    }
    const rowsOf = page.locator('[data-part="engagement-invoicing"] .ds-li, [data-part="engagement-invoicing"] button');
    await tap(rowsOf.filter({ hasText: 'Instalment 1 of 3' }).first(), width);
    await panel(page).locator('[data-review="engagement-invoice"]').waitFor();
    await tap(panel(page).locator('[data-action="keep-draft"]'), width);
    const two = await until(async () => { const x = await lines(); return /Instalment 2 of 3/.test(x) ? x : null; }, 15000);
    const row = (String(two || '').match(/Instalment 2 of 3[^]*?(?:2027|$)/) || [''])[0];
    check(`${t}: B493 the second reads "Instalment 2 of 3 for workshop on Wed 10 Mar 2027, £1,500, to send Sat 9 Jan 2027"`, row === 'Instalment 2 of 3 for workshop on Wed 10 Mar 2027, £1,500, to send Sat 9 Jan 2027'
      || /Instalment 2 of 3 for workshop on Wed 10 Mar 2027, £1,500, to send Sat 9 Jan 2027/.test(two || ''), two);
    check(`${t}: B493 "for" once in the row`, !/, for (Mon|Tue|Wed|Thu|Fri|Sat|Sun) /.test(two || ''), two);
    await page.waitForTimeout(4500); // the "Kept as a draft" toast goes, so the row shows
    await rowsOf.filter({ hasText: 'Instalment 2 of 3' }).first().evaluate((el) => el.scrollIntoView({ block: 'center' })).catch(() => {});
    await shot(page, 'd1-instalment-2', at);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- P: B493 (one help line)
async function partP(width) {
  const at = String(width);
  const t = `P ${at}`;
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/finances/pricing`);
    await page.getByRole('button', { name: 'Update all prices' }).waitFor();
    await settle(page, 600);
    await tap(page.getByRole('button', { name: 'Update all prices' }), width);
    const p1 = panel(page);
    const note = p1.locator('[data-help="price-rounding"]');
    await note.waitFor();
    const one = await note.evaluate((el) => { const lh = parseFloat(getComputedStyle(el).lineHeight) || 20; return Math.round(el.getBoundingClientRect().height / lh); });
    check(`${t}: B493 one help line, "Clients keep their price until they renew."`, (await words(note)).startsWith('Clients keep their price until they renew.') && one === 1, `${await words(note)} (${one} lines)`);
    const helps = await p1.evaluate((root) => [...root.querySelectorAll('.cc-note, .ds-hint, .ds-panel-note')].filter((e) => e.offsetParent).length);
    check(`${t}: B493 and no second help line`, helps === 1, String(helps));
    await note.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await shot(page, 'p1-update-prices', at);
    await tap(note.getByRole('button').first(), width);
    const why = await until(async () => { const x = await words(page.locator('.ds-explain-panel, .ds-modal--shown').last()); return /Prices round to an ending of 20, 30, 40, 60, 70 or 80/.test(x) ? x : null; }, 6000);
    check(`${t}: B493 the rounding rule behind its ⓘ`, Boolean(why), await words(page.locator('body')));
    await shot(page, 'p2-rounding-rule', at);
  } finally { await ctx.close(); }
}

try {
  for (const width of SIZES) {
    for (const part of PARTS) {
      try {
        if (part === 'O') await partO(width);
        if (part === 'G') await partG(width);
        if (part === 'D') await partD(width);
        if (part === 'P') await partP(width);
      } catch (e) {
        fail += 1;
        console.log(`FAIL ${part} ${width} stopped: ${String(e?.message || e).slice(0, 500)}`);
      }
    }
  }
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
console.log(`\nC36 INV ${SIZES.join(',')} ${WHO}r${RUN}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
