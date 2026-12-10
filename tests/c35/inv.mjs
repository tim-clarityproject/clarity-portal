// Cycle 35, helper "inv" (NEXT.md 10 Dec 12:22 e, f, g, h, s; 15:22 point 2), in the browser, on the LOCAL STAND-IN
// only, as Alex Morgan (the seed's owner coach), walked by Dr Rowan Ashby-Kerr (c01, London) or Joaquín Hallorann (c04,
// Chicago, WALKER=c04 with DEVICE_ZONE=America/Chicago), at 1280 and 390 (SIZES), in the set week (Wed 9 Dec 2026).
//   S  B468 + B482 g  PRACTICE-0036 (Chloe Martin's instalment 5 of 6) still owed shows its Due row; Mark as settled's
//                     panel reads "This marks the £1,746.66 still owed as settled." under "Mark PRACTICE-0036 as
//                     settled"; settled by bank transfer it has no Due row, "Settled" reads "Wed 9 Dec · Bank transfer"
//                     (a date, never "Today") and the page line "Here's where it went and when it was settled."; a
//                     voided invoice of Noor's reads "Here's where it went and that nothing is owed." with no Due row.
//   W  B461           Ulric Underhill (Leeds) books a workshop on Wed 10 Mar 2027, £4,500 in 3 instalments: the first is
//                     ready today, kept as a draft; the second is then for Sat 9 Jan 2027 and the third Tue 9 Feb 2027
//                     (a month apart from the first payment, never from the workshop's day). Tamsin Rhodes (Leeds), the
//                     same workshop made into an agreement: the check and her Read say "starting at signing"; signed,
//                     the coach's page and the PDF name Wed 9 Dec 2026, Sat 9 Jan 2027 and Tue 9 Feb 2027.
//   F  B462           Elena Vasquez, funded 60% by Harbour Rowing at £150 a session: Harbour's New invoice charges £90,
//                     "(60% of £150)", sent for the club's share only; Elena's own 40% (£60) is still ready to invoice.
//   C  B482 s         Finances' one-off cost in Canadian dollars with the rate service down: "Type today's rate", 1.72
//                     typed, "C$45 is £26.16 at the rate you typed.", kept on the row.
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only c35-inv --api-port <API> --app-port <APP>
// It writes to the stand-in: run it on a fresh one each time. Browsers are muted (register.mjs).
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { pickDay } from '../scenarios/drivers/next/booking.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55140').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4720').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle35-shots/inv');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = (process.env.PARTS || 'S,W,F,C').split(',');
const WHO = `${process.env.WALKER || 'c01'}-`;
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const CLIENT = 'local-client@example.com';
const P36 = '5eed0600-0007-4000-8000-000000000024';
const ELENA = '5eed0600-0002-4000-8000-000000000006';
const ELENA_ENG = '5eed0600-0004-4000-8000-000000000006';
const HARBOUR = '5eed0600-0003-4000-8000-000000000002';
const TEAM = '5eed0600-0009-4000-8000-000000000016';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);
const WORKSHOP = '2027-03-10';
const quiet = { step() {}, note() {}, workaround() {}, blocked() {}, wrong() {} };

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 600)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const headers = { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' };
const rest = async (path) => (await fetch(`${API}/rest/v1/${path}`, { headers })).json().catch(() => null);
const post = async (table, body) => { const r = await fetch(`${API}/rest/v1/${table}`, { method: 'POST', headers, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`POST ${table}: ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json(); };
const patch = async (path, body) => { const r = await fetch(`${API}/rest/v1/${path}`, { method: 'PATCH', headers, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`PATCH ${path}: ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json(); };
const del = (path) => fetch(`${API}/rest/v1/${path}`, { method: 'DELETE', headers }).catch(() => null);
const rpc = async (fn, body, token = SERVICE) => { const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { ...headers, Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }); return r.json().catch(() => null); };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, at) => page.screenshot({ path: join(SHOTS, `${WHO}${name}-${at}-r${RUN}.png`) }).catch(() => {});
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const radio = (page, field, name) => panel(page).locator(`[data-field="${field}"]`).getByRole('radio', { name, exact: true }).first();
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

async function pdfWords(versionId) {
  const src = await rpc('agreement_pdf_source', { p_version: versionId });
  if (!src?.ok) return `no source: ${JSON.stringify(src).slice(0, 200)}`;
  const { signedDocument } = await import('../../api/_agreementPdf.js');
  const { makeServerPdf } = await import('../../api/_pdfAssets.js');
  const made = await signedDocument({ ...src, business: {} });
  if (!made) return 'not signed';
  const { bytes } = await makeServerPdf(made.spec, { paper: made.paper });
  const file = join(tmpdir(), `c35-inv-${versionId}.pdf`);
  writeFileSync(file, Buffer.from(bytes));
  writeFileSync(join(SHOTS, `${WHO}pdf-${versionId.slice(0, 8)}-r${RUN}.pdf`), Buffer.from(bytes));
  return String(spawnSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' }).stdout || '').replace(/\s+/g, ' ');
}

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

const owner = await session(OWNER);
const [coach] = await rest(`coaches?select=id,user_id&user_id=eq.${owner.user.id}`);
const asOwner = async (body) => (await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify(body) })).json();
const [noor] = await rest(`client_profiles?select=id,name&email=eq.${encodeURIComponent(CLIENT)}`);

// ---------------------------------------------------------------- S: B468, B482 g
async function partS(width) {
  const at = String(width);
  const t = `S ${at}`;
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    const [before] = await rest(`invoices?select=status&id=eq.${P36}`);
    await page.goto(`${APP}/coach/invoices/${P36}`);
    await page.waitForSelector('.cc-money-facts');
    await settle(page, 1000);
    if (before?.status === 'sent') {
      const facts = await words(page.locator('.cc-money-facts'));
      check(`${t}: PRACTICE-0036 still owed shows its Due row`, /\bDue\b/.test(facts), facts.slice(0, 400));
      check(`${t}: and the page line says when it's due`, /when it’s due/.test(await words(page.locator('main'))));
      await shot(page, 's1-p36-owed', at);
      await page.locator('[data-action="mark-settled"]').first().click();
      const dlg = page.getByRole('dialog').filter({ has: page.locator('[data-check="mark-settled"]') });
      await dlg.waitFor();
      await page.waitForTimeout(400);
      const said = await words(dlg);
      check(`${t}: B482 g the check reads "This marks the £1,746.66 still owed as settled."`, said.includes('This marks the £1,746.66 still owed as settled.') && !/is marked as settled/.test(said), said.slice(0, 300));
      check(`${t}: B482 g its title is kept, "Mark PRACTICE-0036 as settled"`, (await words(dlg.locator('.ds-dialog-title'))).toLowerCase() === 'mark practice-0036 as settled'); // drawn in spaced capitals
      await dlg.getByRole('radio', { name: 'Bank transfer' }).click();
      await shot(page, 's2-p36-settle-panel', at);
      await dlg.locator('[data-action="settle-yes"]').click();
      const paid = await until(async () => { const [r] = await rest(`invoices?select=status&id=eq.${P36}`); return r?.status === 'paid' ? r : null; }, 40000);
      check(`${t}: PRACTICE-0036 is settled on the server after Undo's time`, Boolean(paid));
    }
    await page.reload();
    await page.waitForSelector('.cc-money-facts');
    await settle(page, 1200);
    const facts = await words(page.locator('.cc-money-facts'));
    check(`${t}: B468 settled, PRACTICE-0036 has no Due row`, !/\bDue\b/.test(facts), facts.slice(0, 400));
    const settledRow = /Settled ((Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2}( \d{4})?) · Bank transfer/.exec(facts);
    check(`${t}: B468 "Settled" reads the day as a date and the way, "Wed 9 Dec · Bank transfer"`, Boolean(settledRow) && !/Settled Today/.test(facts), facts.slice(0, 400));
    const main = await words(page.locator('main'));
    check(`${t}: B468 the page line drops "when it's due"`, main.includes('Here’s where it went and when it was settled.') && !/when it’s due/.test(main), main.slice(0, 300));
    await shot(page, 's3-p36-settled', at);

    // A void: one of Noor's, sent, then voided.
    const made = await asOwner({ kind: 'one_off', profileId: noor.id, whatFor: `Coaching session ${tag}${at}`, currency: 'GBP', due: 'in_30', lines: [{ description: `Coaching session ${tag}${at}`, quantity: 1, unitMinor: 30000 }], send: true });
    check(`${t}: Noor's invoice is sent`, made?.ok, JSON.stringify(made).slice(0, 200));
    if (made?.ok) {
      await patch(`invoices?id=eq.${made.invoice.id}`, { status: 'void', voided_at: new Date().toISOString() });
      await page.goto(`${APP}/coach/invoices/${made.invoice.id}`);
      await page.waitForSelector('.cc-money-facts');
      await settle(page, 1000);
      const v = await words(page.locator('main'));
      check(`${t}: B468 a void reads "Here's where it went and that nothing is owed."`, v.includes('Here’s where it went and that nothing is owed.') && !/when it’s due/.test(v), v.slice(0, 300));
      check(`${t}: and has no Due row`, !/\bDue\b/.test(await words(page.locator('.cc-money-facts'))));
      await shot(page, 's4-void', at);
    }
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- W: B461
const readyLines = async (page) => words(page.locator('[data-part="engagement-invoicing"]'));
/** The client page's Engagement fold, opened (its invoicing lines live in it). */
async function openEngagement(page) {
  await page.waitForSelector('.cc-app');
  await settle(page, 1000);
  if (await page.locator('[data-part="engagement-invoicing"]').count()) return;
  const fold = page.getByRole('button', { name: /^Engagement\b/ }).first();
  await fold.scrollIntoViewIfNeeded().catch(() => {});
  await fold.click();
  await page.waitForSelector('[data-part="engagement-invoicing"]');
  await page.locator('[data-part="engagement-invoicing"]').scrollIntoViewIfNeeded().catch(() => {});
}
async function partW(width) {
  const at = String(width);
  const t = `W ${at}`;
  // 1. Ulric's engagement, made as Add client keeps it, drafted from the client's page.
  const pid = randomUUID();
  await post('client_profiles', { id: pid, coach_id: coach.id, name: `Ulric Underhill ${tag}${at}`, email: `ulric.${tag}${at}@example.com`, time_zone: 'Europe/London', status: 'active' });
  await post('engagements', { id: randomUUID(), coach_id: coach.id, profile_id: pid, kind: 'workshop', name: 'Leadership workshop', status: 'active', starts_on: WORKSHOP, default_minutes: 180,
    price_minor: 450000, price_per: 'package', currency: 'GBP', invoicing: 'instalments', instalments: 3 });
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/clients/${pid}`);
    await openEngagement(page);
    const one = await readyLines(page);
    check(`${t}: B461 the first instalment is ready now`, /Instalment 1 of 3 for workshop on Wed 10 Mar 2027, £1,500/.test(one) && !/, for /.test(one), one);
    await page.locator('[data-part="engagement-invoicing"] .ds-li, [data-part="engagement-invoicing"] [role="button"], [data-part="engagement-invoicing"] button').filter({ hasText: 'Instalment 1 of 3' }).first().click();
    await panel(page).locator('[data-review="engagement-invoice"]').waitFor();
    await shot(page, 'w1-instalment-1-review', at);
    await panel(page).locator('[data-action="keep-draft"]').click();
    const two = await until(async () => { const x = await readyLines(page); return /Instalment 2 of 3/.test(x) ? x : null; }, 15000);
    check(`${t}: B461 the second is for Sat 9 Jan 2027, a month after the first payment (never 10 Apr)`, /Instalment 2 of 3 for workshop on Wed 10 Mar 2027, £1,500, to send Sat 9 Jan 2027/.test(two || ''), two);
    await shot(page, 'w2-instalment-2-next', at);
    await page.locator('[data-part="engagement-invoicing"] .ds-li, [data-part="engagement-invoicing"] [role="button"], [data-part="engagement-invoicing"] button').filter({ hasText: 'Instalment 2 of 3' }).first().click();
    await panel(page).locator('[data-review="engagement-invoice"]').waitFor();
    await panel(page).locator('[data-action="keep-draft"]').click();
    const three = await until(async () => { const x = await readyLines(page); return /Instalment 3 of 3/.test(x) ? x : null; }, 15000);
    check(`${t}: B461 the third is for Tue 9 Feb 2027`, /Instalment 3 of 3 for workshop on Wed 10 Mar 2027, £1,500, to send Tue 9 Feb 2027/.test(three || ''), three);
    const kept = await rest(`invoices?select=engagement_part,status,total_minor&profile_id=eq.${pid}&order=engagement_part`);
    check(`${t}: two drafts kept, one for each instalment`, (kept || []).map((r) => `${r.engagement_part}:${r.total_minor}`).join() === 'instalment:1:150000,instalment:2:150000', JSON.stringify(kept));
    await shot(page, 'w3-instalment-3-next', at);
  } finally { await ctx.close(); }

  // 2. Tamsin's, made into an agreement from Add client, signed by link.
  const who = { name: `Tamsin Rhodes ${tag}${at}`, email: `tamsin.${tag}${at}@example.com`, place: 'Leeds' };
  const { ctx: c2, page: p2 } = await pageAs(OWNER, width);
  let v = null;
  let agreementId = null;
  try {
    await p2.goto(`${APP}/coach/clients`);
    await p2.waitForSelector('.cc-app');
    await settle(p2, 1200);
    await p2.locator('.ds-addlink[aria-label="Add a client"]').first().click();
    await panel(p2).locator('[data-step="who"]').waitFor();
    await panel(p2).getByLabel('Name', { exact: true }).fill(who.name);
    await panel(p2).getByLabel('Email', { exact: true }).fill(who.email);
    const zone = panel(p2).getByRole('combobox', { name: 'Time zone' });
    await zone.click(); await zone.fill(who.place);
    await until(async () => (await p2.locator('[role=listbox]:visible [role=option]').first().innerText()).startsWith(who.place));
    await zone.press('Enter');
    await panel(p2).locator('[data-action="add-client"]').click();
    await until(async () => (await panel(p2).locator('[data-step]').getAttribute('data-step')) === 'coaching');
    await radio(p2, 'kind', 'A workshop').click();
    await p2.waitForTimeout(250);
    await panel(p2).locator('[data-field="invoicing"]').getByRole('radio', { name: /instalments/ }).first().click();
    await panel(p2).locator('[data-field="instalments"]').waitFor();
    await panel(p2).locator('[data-field="instalments"]').getByRole('radio', { name: '3', exact: true }).first().click();
    const line = await words(panel(p2).locator('[data-field="invoicing"]'));
    check(`${t}: B461 the way's line says one a month after the first`, /the first drafted now and one a month after it/.test(line) && !/after the day/.test(line), line);
    await panel(p2).getByRole('textbox', { name: /^(Package price|Price of the workshop|Price)/ }).first().fill('4500');
    const starts = panel(p2).locator('[data-field="starts"]');
    await starts.locator('button').first().click();
    check(`${t}: the workshop's day is picked`, await pickDay(p2, p2, WORKSHOP, quiet), WORKSHOP);
    await p2.waitForTimeout(300);
    await shot(p2, 'w4-setup-instalments', at);
    await panel(p2).locator('[data-action="make-agreement"]').click();
    await p2.waitForURL(/\/coach\/agreements\/[0-9a-f-]{36}\/edit/, { timeout: 15000 }).catch(() => {});
    await until(async () => (await p2.locator('.ds-tool-q').first().innerText()).trim() === 'Does this read right?', 15000);
    await settle(p2, 800);
    const text = await words(p2.locator('main'));
    const want = '£4,500, in 3 monthly instalments of £1,500, starting at signing';
    check(`${t}: B461 the check says the first at signing, then monthly`, text.includes(want), text.slice(0, 900));
    await p2.getByText(want).first().scrollIntoViewIfNeeded().catch(() => {});
    await shot(p2, 'w5-agreement-check', at);
    await p2.getByRole('button', { name: /^Sign and send/ }).first().click();
    await p2.waitForURL(/\/(sign|sent)(\?|$)/, { timeout: 25000 }).catch(() => {});
    await p2.waitForTimeout(800);
    if (!/\/sent(\?|$)/.test(p2.url())) {
      const typeInstead = p2.getByRole('button', { name: 'Type instead' });
      if ((await typeInstead.count()) && (await typeInstead.isVisible())) { await typeInstead.click(); await p2.waitForTimeout(300); }
      const box = p2.locator('main input[type="text"], main input:not([type])').first();
      if ((await box.count()) && !(await box.inputValue()).trim()) await box.fill('Alex Morgan');
      const use = p2.getByRole('button', { name: 'Use this signature' });
      if ((await use.count()) && (await use.isVisible())) await use.click();
      await p2.waitForTimeout(450);
      await p2.getByRole('button', { name: /^Sign and send to/ }).click();
      await p2.waitForURL(/\/sent(\?|$)/, { timeout: 25000 }).catch(() => {});
      await p2.waitForTimeout(1200);
    }
    agreementId = /agreements\/([0-9a-f-]{36})/.exec(p2.url())?.[1];
    [v] = await until(async () => { const r = await rest(`agreement_versions?select=id,status,terms&agreement_id=eq.${agreementId}&order=version.desc&limit=1`); return r?.[0]?.status === 'sent' ? r : null; }) || [];
    check(`${t}: sent, settled in 3 equal instalments`, v?.terms?.oneoff?.settle === 'equal' && Number(v?.terms?.oneoff?.instalments) === 3, JSON.stringify(v?.terms?.oneoff));
  } finally { await c2.close(); }
  if (!v) return;
  const [c] = await rest(`client_profiles?select=id&email=eq.${encodeURIComponent(who.email)}`) || [];
  const link = await rpc('link_make', { p_profile: c?.id, p_kind: 'agreement', p_target: v.id }, (await session(OWNER)).access_token);
  const { ctx: c3, page: cp } = await pageAs(null, width);
  let signed = false;
  try {
    await cp.goto(`${APP}/l/${link?.token}`);
    await until(async () => /Main points|MAIN POINTS/.test(await cp.innerText('body')), 20000);
    await settle(cp, 800);
    const read = (await cp.innerText('body')).replace(/\s+/g, ' ');
    check(`${t}: B461 Tamsin's Read says the same before she signs`, read.includes('£4,500, in 3 monthly instalments of £1,500, starting at signing'), read.slice(0, 1200));
    await shot(cp, 'w6-client-read', at);
    await cp.getByText('I’ve read this agreement and I agree to it.').click();
    const canvas = cp.locator('canvas').first();
    await canvas.scrollIntoViewIfNeeded().catch(() => {});
    if (width < 600) await cp.getByRole('button', { name: 'Type it instead' }).first().click();
    else {
      const pad = await canvas.boundingBox();
      await cp.mouse.move(pad.x + 20, pad.y + pad.height / 2); await cp.mouse.down();
      for (let i = 0; i < 18; i += 1) await cp.mouse.move(pad.x + 20 + i * 10, pad.y + pad.height / 2 + (i % 2 ? 10 : -10));
      await cp.mouse.up();
    }
    await cp.getByRole('button', { name: 'Sign my agreement' }).click();
    signed = Boolean(await until(async () => /YOU’VE SIGNED|You’ve signed/i.test(await cp.innerText('body')), 15000));
    check(`${t}: Tamsin signs on the link`, signed);
  } finally { await c3.close(); }
  if (!signed) return;
  const days = /on Wed 9 Dec 2026, Sat 9 Jan 2027 and Tue 9 Feb 2027/;
  const { ctx: c4, page: p4 } = await pageAs(OWNER, width);
  try {
    await p4.goto(`${APP}/coach/agreements/${agreementId}`);
    await settle(p4, 1500);
    const page = await words(p4.locator('main'));
    check(`${t}: B461 signed, the coach's page names the three days`, days.test(page), page.slice(0, 900));
    await shot(p4, 'w7-coach-agreement-signed', at);
  } finally { await c4.close(); }
  const pdf = await pdfWords(v.id);
  // pdftotext's layout can run the next column's heading into a long Main points line, so each day is looked for.
  check(`${t}: B461 the signed PDF names the same three days`, /£4,500, in 3 monthly instalments of £1,500, on Wed 9 Dec 2026, Sat 9 Jan 2027/.test(pdf) && /Tue 9 Feb 2027/.test(pdf), pdf.slice(0, 1200));
}

// ---------------------------------------------------------------- F: B462
async function partF(width) {
  const at = String(width);
  const t = `F ${at}`;
  const [was] = await rest(`engagements?select=organisation_id,price_minor,currency,invoicing,split_percent,left_agreement_id,left_agreement_on&id=eq.${ELENA_ENG}`);
  await patch(`engagements?id=eq.${ELENA_ENG}`, { organisation_id: HARBOUR, price_minor: 15000, price_per: 'session', currency: 'GBP', invoicing: 'per_session', split_percent: 60,
    left_agreement_id: TEAM, left_agreement_on: new Date(Date.now() - 20 * 86400000).toISOString().slice(0, 10) });
  const [s] = await post('coach_sessions', { coach_id: coach.id, profile_id: ELENA, engagement_id: ELENA_ENG, kind: 'coaching', starts_at: new Date(Date.now() - 3 * 3600000).toISOString(), minutes: 60, place: 'Zoom', outcome: 'held' });
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/organisations/${HARBOUR}/invoices/new`);
    await page.waitForSelector('.cc-money-page h1');
    await settle(page, 1000);
    await until(async () => /Elena Vasquez/.test(await words(page.locator('.cc-money-ticks'))), 12000);
    // Only this session ticked, so the total is the one session.
    const card = await words(page.locator('.cc-money-page'));
    check(`${t}: B462 Harbour is charged its 60% share: "Harbour Rowing pays 60%: £90 of £150." under Elena's row`, /Harbour Rowing pays 60%: £90 of £150\./.test(card) && /Total 1 session, £90\b/.test(card), card.slice(0, 900));
    await page.locator('[data-share]').first().scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, 'f1-harbour-new-invoice', at);
    await page.getByRole('button', { name: 'Preview and send' }).click();
    const sendButton = page.getByRole('button', { name: /^Send to Harbour Rowing/ });
    await sendButton.waitFor({ timeout: 25000 });
    await settle(page, 600);
    await shot(page, 'f2-harbour-preview', at);
    await sendButton.click();
    const made = await until(async () => (await rest(`invoice_sources?select=share,invoice_id,invoices(total_minor,status,lines)&session_id=eq.${s.id}`))?.find((x) => x.invoices?.status === 'sent'), 30000);
    check(`${t}: B462 sent for the club's share only: the session claimed for 'organisation'`, made?.share === 'organisation', JSON.stringify(made).slice(0, 300));
    check(`${t}: B462 and its lines say "(60% of £150)"`, JSON.stringify(made?.invoices?.lines || []).includes('(60% of £150)'), JSON.stringify(made?.invoices?.lines).slice(0, 300));
    await page.goto(`${APP}/coach/clients/${ELENA}`);
    await openEngagement(page);
    const ready = await readyLines(page);
    check(`${t}: B462 Elena's own 40% is still ready to invoice, £60`, /£60, Elena’s 40%/.test(ready), ready.slice(0, 600));
    check(`${t}: B462 and never the club's share a second time, nor the whole £150`, !/£90, Harbour/.test(ready) && !/, £150\b/.test(ready), ready.slice(0, 600));
    await shot(page, 'f3-elena-own-share', at);
  } finally {
    await ctx.close();
    if (was) await patch(`engagements?id=eq.${ELENA_ENG}`, was).catch(() => {});
  }
}

// ---------------------------------------------------------------- C: B482 s
async function partC(width) {
  const at = String(width);
  const t = `C ${at}`;
  const { ctx, page } = await pageAs(OWNER, width);
  await ctx.route('**/rest/v1/rpc/coach_fx_rates*', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"rate service down"}' }));
  const name = `Conference ticket ${tag}${at}`;
  try {
    await page.goto(`${APP}/coach/finances/cash-flow`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    await page.getByRole('button', { name: 'Add a one-off cost' }).first().click();
    const dlg = page.getByRole('dialog', { name: 'Add one-off cost' });
    await dlg.waitFor();
    await dlg.getByRole('textbox', { name: 'Amount' }).fill('45');
    await dlg.locator('[data-field="cost-currency"] [data-action="edit-currency"]').click();
    await page.getByRole('option', { name: 'CAD', exact: true }).click();
    const none = await until(async () => (await words(dlg.locator('[data-line="no-rate"]'))) || null, 8000);
    check(`${t}: B482 s no rate: "Today's rate isn't available for this currency. Type today's rate"`, /Today’s rate isn’t available for this currency\. Type today’s rate/.test(none || '') && !/pounds for now/.test(await words(dlg)), none);
    await shot(page, 'c1-cost-no-rate', at);
    await dlg.getByRole('textbox', { name: 'What was it for?' }).fill(name);
    await dlg.getByRole('button', { name: 'Add cost' }).click();
    await page.waitForTimeout(500);
    const asked = dlg.getByRole('textbox', { name: 'How many C$ to £1 today?' });
    check(`${t}: B482 s Add cost with no rate opens the rate box and says what to do`, await asked.isVisible() && /Type today’s rate to carry on\./.test(await words(dlg)), (await words(dlg)).slice(0, 400));
    await asked.fill('1.72');
    await dlg.getByRole('button', { name: 'Keep this rate' }).click();
    const line = await until(async () => (await words(dlg.locator('[data-line="paid-in-pounds"]'))) || null, 5000);
    check(`${t}: B482 s "C$45 is £26.16 at the rate you typed." with Edit the rate`, /^C\$45 is £26\.16 at the rate you typed\. Edit the rate$/.test(line || ''), line);
    await shot(page, 'c2-cost-rate-typed', at);
    await dlg.getByRole('button', { name: 'Add cost' }).click();
    const row = await until(async () => (await rest(`finance_outgoings?select=*&name=eq.${encodeURIComponent(name)}`))?.[0], 12000);
    check(`${t}: B482 s kept: C$45 paid, £26.16, at 1.72`, row?.paid_minor === 4500 && row?.paid_currency === 'CAD' && Number(row?.amount_minor) === 2616 && Number(row?.fx_units_per_gbp) === 1.72, JSON.stringify(row).slice(0, 300));
  } finally {
    await ctx.close();
    await del(`finance_outgoings?name=eq.${encodeURIComponent(name)}`);
  }
}

try {
  for (const width of SIZES) {
    for (const part of PARTS) {
      try {
        if (part === 'S') await partS(width);
        if (part === 'W') await partW(width);
        if (part === 'F') await partF(width);
        if (part === 'C') await partC(width);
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
console.log(`\nC35 INV ${SIZES.join(',')} ${WHO}r${RUN}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
