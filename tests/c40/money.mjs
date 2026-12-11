// Cycle 40, helper "money" (NEXT.md 11 Dec 04:22; BUILD-LIST B551, B552, B554, B555), in the browser, on the LOCAL
// STAND-IN only (tests/scale/stack.mjs with STANDIN_SENT), as Alex Morgan (the seed's owner coach) walked as c01 Rowan
// (London) or c04 Joaquín (Chicago; WALKER=c01|c04, DEVICE_ZONE=America/Chicago), with invented clients. One size a run
// (SIZES=1280 or 390, touch on 390), or both.
//
//   E  B551  Kit Calloway's coaching is funded by Calder Wolfe Racing (settles in 14 days) and Tamsin Ferrar's by
//            Tessaline Partners (set to 60): each engagement's drafted invoice opens "In 14 days" / "In 60 days" (its
//            own choice, first). Tamsin's is kept as a draft, saved with 60 days' terms.
//   K  B552  That 60-day draft's Edit opens on "In 60 days", with no second "In 60 days"; saved, it stays 60 days.
//   B  B554  Add bank payment from Jo Pemberton, the sector left as shown: the payment saved has the sector shown.
//   X  B555  Priya Shah's running agreement extended: the stand-in keeps the server's email to Priya (her address, the
//            new end date, "As we agreed, your coaching now runs to …"), and the toast says "Priya has an email.",
//            never "let Priya know".
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> STANDIN_SENT=<file> SIZES=1280|390 \
//     WALKER=c01|c04 node --import ./tests/scores/register.mjs tests/c40/money.mjs   (or run-suites --only c40-money)
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55120').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4811').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SENT = process.env.STANDIN_SENT;
if (!SENT) { console.error('Give STANDIN_SENT: the stand-in and this suite share it.'); process.exit(2); }
const SHOTS = process.env.C40_SHOTS || process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle40-shots/money');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = (process.env.PARTS || 'E,K,B,X').split(',');
const WHO = `${process.env.WALKER || 'c01'}-`;
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const TESSALINE = '5eed0600-0003-4000-8000-000000000001';
const CALDER = '5eed0600-0003-4000-8000-000000000003';
const PRIYA_AGREEMENT = '5eed0600-0009-4000-8000-000000000003';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 600)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const db = standIn(API);
const sql = (q) => db.sql(q);
const qv = (s) => `'${String(s).replace(/'/g, "''")}'`;
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`, { headers: { apikey: ANON_KEY } })).json();
const sent = () => { try { return JSON.parse(readFileSync(SENT, 'utf8')); } catch { return []; } };
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, at) => page.screenshot({ path: join(SHOTS, `${WHO}${name}-${at}-r${RUN}.png`), fullPage: false }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const tap = (loc, width) => (width < 600 ? loc.tap() : loc.click());
const toastWords = (page) => words(page.locator('.ds-toast').last());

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

const [owner] = await sql(`select id, user_id from public.coaches where role = 'owner' limit 1`);

/** A client of Alex's funded by `org`, per session at `price`, with one session held 3 days ago (so one draft waits). */
async function fundedClient(name, email, org, price) {
  const id = randomUUID();
  const engId = randomUUID();
  await sql(`insert into public.client_profiles (id, coach_id, user_id, name, email, time_zone, status, getting_started, created_by, organisation_id)
    values (${qv(id)}, ${qv(owner.id)}, null, ${qv(name)}, ${qv(email)}, 'Europe/London', 'active', '{}', ${qv(owner.user_id)}, ${qv(org)})`);
  await sql(`insert into public.engagements (id, coach_id, profile_id, kind, name, default_minutes, starts_on, price_minor, currency, invoicing, invoiced_from, status, organisation_id)
    values (${qv(engId)}, ${qv(owner.id)}, ${qv(id)}, 'pay_as_you_go', 'Per session', 60, (now() - interval '30 days')::date, ${price}, 'GBP', 'per_session', (now() - interval '30 days')::date, 'active', ${qv(org)})`);
  await sql(`insert into public.coach_sessions (id, coach_id, profile_id, engagement_id, kind, starts_at, minutes, place, outcome)
    values (${qv(randomUUID())}, ${qv(owner.id)}, ${qv(id)}, ${qv(engId)}, 'coaching', now() - interval '3 days', 60, 'Zoom', 'held')`);
  return { id, engId };
}

/** The client's page, its one drafted invoice opened for review. Returns the review's element, or null. */
async function openReview(page, id, width) {
  await page.goto(`${APP}/coach/clients/${id}`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1500);
  // The Engagement fold, opened as the coach opens it.
  const fold = page.getByRole('button', { name: /^Engagement/ }).first();
  await until(() => fold.isVisible(), 15000);
  await fold.scrollIntoViewIfNeeded().catch(() => {});
  if ((await fold.getAttribute('aria-expanded')) !== 'true') await tap(fold, width);
  const row = page.locator('[data-part="engagement-invoicing"]').getByRole('button', { name: /^Review the invoice/ }).first();
  if (!(await until(() => row.isVisible(), 20000))) return null;
  await row.scrollIntoViewIfNeeded().catch(() => {});
  await tap(row, width);
  const review = panel(page).locator('[data-review="engagement-invoice"]');
  return (await until(() => review.isVisible(), 10000)) ? review : null;
}
const dueState = async (scope, field) => {
  const due = scope.locator(`[data-field="${field}"]`).first();
  await until(() => due.isVisible(), 8000);
  return {
    picked: (await due.getByRole('radio', { checked: true }).first().innerText().catch(() => '')).trim(),
    all: (await due.getByRole('radio').allInnerTexts().catch(() => [])).map((x) => x.trim()),
    due,
  };
};

let tamsinDraft = null;

// ---------------------------------------------------------------- E: B551
async function partE(width) {
  const at = String(width);
  const t = `E ${at}`;
  await sql(`update public.org_billing_profiles set terms_days = 60 where organisation_id = ${qv(TESSALINE)}`);
  await sql(`update public.org_billing_profiles set terms_days = 14 where organisation_id = ${qv(CALDER)}`);
  const { ctx, page } = await pageAs(OWNER, width);
  for (const [org, orgName, person, want] of [[CALDER, 'Calder Wolfe Racing', 'Kit Calloway', 'In 14 days'], [TESSALINE, 'Tessaline Partners', 'Tamsin Ferrar', 'In 60 days']]) {
    const name = `${person} ${tag}${at}`;
    const { id, engId } = await fundedClient(name, `${person.split(' ')[0].toLowerCase()}.${tag}${at}@example.com`, org, 40000);
    const review = await openReview(page, id, width);
    check(`${t}: ${person}'s drafted invoice (funded by ${orgName}) opens for review`, Boolean(review));
    if (!review) {
      const part = await words(page.locator('[data-part="engagement-invoicing"]'));
      const rows = await sql(`select e.id, e.invoicing, e.organisation_id, (select count(*) from public.coach_sessions s where s.engagement_id = e.id) as held from public.engagements e where e.profile_id = ${qv(id)}`);
      console.log(`  (engagement invoicing: "${part.slice(0, 300)}"; rows ${JSON.stringify(rows)})`);
      await shot(page, `e-${person.split(' ')[0].toLowerCase()}-no-review`, at); continue;
    }
    const s = await dueState(review, 'due');
    check(`${t}: B551 ${orgName} settles in ${want.replace('In ', '')}: the engagement draft starts "${want}"`, s.picked === want, `${s.picked} | ${s.all.join(', ')}`);
    check(`${t}: B551 … "${want}" is the first choice${org === TESSALINE ? ' (its own, added)' : ''}`, s.all[0] === want, s.all.join(', '));
    check(`${t}: B551 … "In 60 days" offered only where the terms are 60`, s.all.includes('In 60 days') === (org === TESSALINE), s.all.join(', '));
    await s.due.scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, `e-${person.split(' ')[0].toLowerCase()}-review`, at);
    if (org === TESSALINE) {
      await panel(page).locator('[data-action="keep-draft"]').click();
      const said = await until(async () => { const w = await toastWords(page); return /Kept as a draft/.test(w) ? w : null; }, 10000);
      check(`${t}: B551 Tamsin's kept as a draft ("Kept as a draft in Finances, under Drafts.")`, Boolean(said), await toastWords(page));
      const row = await until(async () => (await sql(`select id, terms_days, status, settles_to from public.invoices where engagement_id = ${qv(engId)} order by created_at desc limit 1`))[0], 10000);
      check(`${t}: B551 … saved with Tessaline's 60 days' terms, to the organisation`, Number(row?.terms_days) === 60 && row?.status === 'draft' && row?.settles_to === 'organisation', JSON.stringify(row));
      tamsinDraft = row?.id || null;
    } else {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
    }
  }
  await ctx.close();
}

// ---------------------------------------------------------------- K: B552
async function partK(width) {
  const at = String(width);
  const t = `K ${at}`;
  if (!tamsinDraft) { check(`${t}: B552 a 60-day draft to edit (part E made none)`, false); return; }
  const { ctx, page } = await pageAs(OWNER, width);
  await page.goto(`${APP}/coach/invoices/${tamsinDraft}`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1500);
  const edit = page.getByRole('button', { name: /^Edit/ }).filter({ hasText: /^Edit/ }).first();
  await until(() => edit.isVisible(), 15000);
  await edit.scrollIntoViewIfNeeded().catch(() => {});
  await tap(edit, width);
  await until(async () => /Edit the draft/.test(await words(panel(page))), 10000);
  const dueBox = panel(page).getByRole('radiogroup', { name: 'When is it due?' }).first();
  await until(() => dueBox.isVisible(), 8000);
  const picked = (await dueBox.getByRole('radio', { checked: true }).first().innerText().catch(() => '')).trim();
  const all = (await dueBox.getByRole('radio').allInnerTexts().catch(() => [])).map((x) => x.trim());
  check(`${t}: B552 Edit the draft opens Tamsin's 60-day draft on "In 60 days"`, picked === 'In 60 days', `${picked} | ${all.join(', ')}`);
  check(`${t}: B552 … "In 60 days" once, first`, all.filter((x) => x === 'In 60 days').length === 1 && all[0] === 'In 60 days', all.join(', '));
  await dueBox.scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, 'k-edit-draft-60', at);
  await panel(page).locator('[data-action="save-draft-edit"]').click();
  await until(async () => !(await panel(page).isVisible().catch(() => false)), 10000);
  const row = (await sql(`select terms_days, status from public.invoices where id = ${qv(tamsinDraft)}`))[0];
  check(`${t}: B552 … saved untouched, it stays 60 days`, Number(row?.terms_days) === 60 && row?.status === 'draft', JSON.stringify(row));
  await ctx.close();
}

// ---------------------------------------------------------------- B: B554
async function partB(width) {
  const at = String(width);
  const t = `B ${at}`;
  const name = `Jo Pemberton ${tag}${at}`;
  const { ctx, page } = await pageAs(OWNER, width);
  await page.goto(`${APP}/coach/finances/money`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1500);
  const add = page.locator('[aria-label="Add a bank payment"]').first();
  await until(() => add.isVisible(), 15000);
  await add.scrollIntoViewIfNeeded().catch(() => {});
  await tap(add, width);
  const who = panel(page).getByRole('combobox', { name: 'Who’s it from?' });
  await who.waitFor();
  await who.fill(name);
  await page.waitForTimeout(400);
  // A name that isn't a client or an organisation: "Use …" (anyName), or Enter.
  const use = page.getByRole('option', { name: new RegExp(name) }).first();
  if (await use.isVisible().catch(() => false)) await use.click(); else await who.press('Enter');
  await page.waitForTimeout(300);
  await panel(page).getByLabel('Amount', { exact: true }).fill('250');
  const sectorBox = panel(page).getByRole('combobox', { name: 'Which sector?' });
  await sectorBox.scrollIntoViewIfNeeded().catch(() => {});
  const shown = (await words(sectorBox)).replace(/^Which sector\??\s*/, '').trim();
  check(`${t}: B554 Add bank payment shows a sector before one is picked`, /^(Business|Sport|Medicine|Personal|\S.*)$/.test(shown) && shown.length > 0, shown);
  await shot(page, 'b-bank-payment-sector', at);
  await panel(page).getByRole('button', { name: 'Add payment' }).click();
  const said = await until(async () => { const w = await toastWords(page); return /Payment added/.test(w) ? w : null; }, 10000);
  check(`${t}: B554 "Payment added"`, Boolean(said), await toastWords(page));
  const row = await until(async () => (await sql(`select sector, payer_name from public.payments where payer_name = ${qv(name)} limit 1`))[0], 10000);
  check(`${t}: B554 the payment saved has the sector shown ("${shown}"), never null`, row?.sector === shown, JSON.stringify(row));
  await ctx.close();
}

// ---------------------------------------------------------------- X: B555
async function partX(width) {
  const at = String(width);
  const t = `X ${at}`;
  const { ctx, page } = await pageAs(OWNER, width);
  const before = sent().length;
  await page.goto(`${APP}/coach/agreements/${PRIYA_AGREEMENT}`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1500);
  const open = page.locator('.cc-page').getByText('Extend the end date').first();
  await until(() => open.isVisible(), 15000);
  await open.scrollIntoViewIfNeeded().catch(() => {});
  await tap(open, width);
  await settle(page, 600);
  await shot(page, 'x-extend-question', at);
  const first = page.locator('.ds-answer, [role=radio]').first();
  await tap(first, width);
  await settle(page, 900);
  const go = page.getByRole('button', { name: /^Extend to/ });
  await until(() => go.isVisible(), 8000);
  const check1 = await words(page.locator('main'));
  check(`${t}: B555 Extend's check says Priya gets an email`, /so it applies straight away and Priya gets an email\./.test(check1), check1.slice(0, 500));
  await shot(page, 'x-extend-check', at);
  await tap(go, width);
  const said = await until(async () => { const w = await toastWords(page); return /^Extended to/.test(w) ? w : null; }, 10000);
  check(`${t}: B555 the toast says "Priya has an email."`, /Priya has an email\./.test(String(said)), said || await toastWords(page));
  check(`${t}: B555 … and never tells the coach to let Priya know`, Boolean(said) && !/let Priya know|No email went/.test(said), said);
  await shot(page, 'x-extended-toast', at);
  const [a] = await sql(`select ends_on from public.agreements where id = ${qv(PRIYA_AGREEMENT)}`);
  const ends = String(a?.ends_on || '').slice(0, 10);
  const mail = sent().slice(before).find((m) => m.kind === 'extended');
  check(`${t}: B555 one email to Priya (polish-client-03@example.com), the new end ${ends}`, mail?.to === 'polish-client-03@example.com' && mail?.endsOn === ends, JSON.stringify(mail || sent().slice(before)).slice(0, 400));
  check(`${t}: B555 … in the server's words ("As we agreed, your coaching now runs to …", subject "Your coaching now runs to …")`,
    /^Your coaching now runs to /.test(mail?.subject || '') && (mail?.words || []).some((w) => /^As we agreed, your coaching now runs to .+\.$/.test(w)) && (mail?.words || []).includes('Nothing else in your agreement changes.'), JSON.stringify(mail || {}).slice(0, 400));
  check(`${t}: B555 … the new end in the email is the one the toast and the agreement say`, Boolean(mail) && said.replace(/^Extended to /, '').split('.')[0].split(' ').every((w) => (mail.subject || '').includes(w)), `${said} | ${mail?.subject}`);
  await ctx.close();
}

try {
  for (const width of SIZES) {
    if (PARTS.includes('E')) await partE(width);
    if (PARTS.includes('K')) await partK(width);
    if (PARTS.includes('B')) await partB(width);
    if (PARTS.includes('X')) await partX(width);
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
