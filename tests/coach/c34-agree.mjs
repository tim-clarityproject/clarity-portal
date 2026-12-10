// Cycle 34, helper "agree" (NEXT.md 10 Dec 12:22, answer 1), in the browser, on the LOCAL STAND-IN only, as Alex
// Morgan (the seed's owner coach) with invented clients. One size a run (SIZES=1280 or 390), or both. WALKER names the
// coach walking it (c01 Rowan in London, c04 Joaquín in Chicago: DEVICE_ZONE=America/Chicago).
//
//   W  B453 + B452  Imogen Hartley (Leeds) buys a leadership workshop, £4,000, "A deposit, then the rest", 30%.
//                   "When is it?" starts empty (never today); Make their agreement pressed without it says "Choose the day
//                   of the workshop to carry on." on one coral line under the picker and goes nowhere; the day is picked
//                   (Fri 22 Jan 2027); the agreement's check says "£4,000: a deposit of £1,200 at signing, then the
//                   rest, £2,800, on Fri 22 Jan 2027" (never "in full, up front"); signed and sent; the client's Read by
//                   link says the same in Main points and Your investment; she signs; the PDF the server makes from the
//                   signed version (signedDocument, the live server's own code) says the same.
//   C  B452         Lakeshore Rowing Club (Chicago) funds Marisol Vance's team-day workshop, US$2,600, a 50% deposit
//                   then the rest: the check names the club's deposit and the rest's day; the person coached's Read and
//                   PDF have no money in them (Funded by Lakeshore Rowing Club), as agreements rule 12 says.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/c34-agree.mjs   (or run-suites --only c34-agree)
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { pickDay } from '../scenarios/drivers/next/booking.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55120').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4702').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle34-shots/agree');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = (process.env.PARTS || 'W,C').split(',');
const WHO = process.env.WALKER ? `${process.env.WALKER}-` : '';
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);
const DAY = '2027-01-22';
const quiet = { step() {}, note() {}, workaround() {}, blocked() {}, wrong() {} };

let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 500)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const headers = { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' };
const rest = async (path) => (await fetch(`${API}/rest/v1/${path}`, { headers })).json().catch(() => null);
const post = async (table, body) => { const r = await fetch(`${API}/rest/v1/${table}`, { method: 'POST', headers, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`POST ${table}: ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json(); };
const rpc = async (fn, body, token = SERVICE) => { const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { ...headers, Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }); return r.json().catch(() => null); };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, at) => page.screenshot({ path: join(SHOTS, `${WHO}${name}-${at}-r${RUN}.png`) }).catch(() => {});
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const radio = (page, field, name) => panel(page).locator(`[data-field="${field}"]`).getByRole('radio', { name, exact: true }).first();
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ');

/** The PDF the live server makes from the signed version (api/_agreementPdf.js's own signedDocument), as its words. */
async function pdfWords(versionId) {
  const src = await rpc('agreement_pdf_source', { p_version: versionId });
  if (!src?.ok) return `no source: ${JSON.stringify(src).slice(0, 200)}`;
  const { signedDocument } = await import('../../api/_agreementPdf.js');
  const { makeServerPdf } = await import('../../api/_pdfAssets.js');
  const made = await signedDocument({ ...src, business: {} });
  if (!made) return 'not signed';
  const { bytes } = await makeServerPdf(made.spec, { paper: made.paper });
  const file = join(tmpdir(), `c34-agree-${versionId}.pdf`);
  writeFileSync(file, Buffer.from(bytes));
  writeFileSync(join(SHOTS, `${WHO}pdf-${versionId.slice(0, 8)}-r${RUN}.pdf`), Buffer.from(bytes));
  return String(spawnSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' }).stdout || '').replace(/\s+/g, ' ');
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: process.env.DEVICE_ZONE || 'Europe/London' });
  if (email) {
    const s = await session(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  // c04 (Joaquín, in Chicago this week) keeps UK time for his practice when the laptop asks (ZoneAsk).
  if (email && process.env.DEVICE_ZONE && process.env.DEVICE_ZONE !== 'Europe/London') {
    await page.addLocatorHandler(page.locator('[data-zone-ask]').first(), async () => { await page.getByRole('button', { name: /^Keep UK time/ }).first().click(); });
  }
  return { ctx, page };
}

/** The coach's own signature (adopted once, typed), then the send; Sent opens. */
async function signAndSend(page) {
  await page.getByRole('button', { name: /^Sign and send/ }).first().click();
  await page.waitForURL(/\/(sign|sent)(\?|$)/, { timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(800);
  if (/\/sent(\?|$)/.test(page.url())) return;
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

/** The client signs on their one-click link: the tick, a signature (typed on a phone, drawn on a laptop), Sign my agreement. */
async function signByLink(page, phone) {
  await page.getByText('I’ve read this agreement and I agree to it.').click();
  const canvas = page.locator('canvas').first();
  await canvas.scrollIntoViewIfNeeded().catch(() => {});
  const pad = phone ? null : await canvas.boundingBox();
  if (phone) await page.getByRole('button', { name: 'Type it instead' }).first().click();
  else if (pad) {
    await page.mouse.move(pad.x + 20, pad.y + pad.height / 2); await page.mouse.down();
    for (let i = 0; i < 18; i += 1) await page.mouse.move(pad.x + 20 + i * 10, pad.y + pad.height / 2 + (i % 2 ? 10 : -10));
    await page.mouse.up();
  }
  await page.getByRole('button', { name: 'Sign my agreement' }).click();
  return until(async () => /YOU’VE SIGNED|You’ve signed/i.test(await page.innerText('body')), 15000);
}

async function walk({ width, part }) {
  const at = String(width);
  const club = part === 'C';
  const t = `${part} ${at}`;
  const who = club
    ? { name: `Marisol Vance ${tag}${at}`, email: `marisol.${tag}${at}@example.com`, place: 'Chicago', first: 'Marisol' }
    : { name: `Imogen Hartley ${tag}${at}`, email: `imogen.${tag}${at}@example.com`, place: 'Leeds', first: 'Imogen' };
  const orgName = `Lakeshore Rowing Club ${tag}${at}`;
  const [coach] = await rest('coaches?select=id,user_id&role=eq.owner&limit=1');
  if (club) await post('organisations', { id: randomUUID(), name: orgName, created_by: coach.user_id, billing_contact: 'Theo Marsh', billing_email: `accounts.${tag}${at}@example.com`, time_zone: 'America/Chicago' });
  const { ctx, page } = await pageAs(OWNER, width);
  await page.goto(`${APP}/coach/clients`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1200);
  await page.locator('.ds-addlink[aria-label="Add a client"]').first().click();
  await panel(page).locator('[data-step="who"]').waitFor();
  await panel(page).getByLabel('Name', { exact: true }).fill(who.name);
  await panel(page).getByLabel('Email', { exact: true }).fill(who.email);
  const zone = panel(page).getByRole('combobox', { name: 'Time zone' });
  await zone.click(); await zone.fill(who.place);
  await until(async () => (await page.locator('[role=listbox]:visible [role=option]').first().innerText()).startsWith(who.place));
  await zone.press('Enter');
  await panel(page).locator('[data-action="add-client"]').click();
  await until(async () => (await panel(page).locator('[data-step]').getAttribute('data-step')) === 'coaching');
  if (club) {
    await panel(page).locator('[data-field="funder"]').getByRole('radio', { name: 'An organisation' }).click();
    const box = panel(page).locator('[data-field="organisation"] input[role="combobox"]');
    await box.waitFor();
    await box.click(); await box.fill(orgName);
    const list = page.locator(`#${await box.getAttribute('aria-controls')}`);
    await until(async () => (await list.locator('[role="option"]').filter({ hasText: orgName }).count()) > 0, 8000);
    await list.locator('[role="option"]').filter({ hasText: orgName }).first().click();
  }
  await radio(page, 'kind', 'A workshop').click();
  await page.waitForTimeout(250);
  // B453: "When is it?" starts with no day (never today), as Google Calendar and Calendly ask an event's day.
  const starts = panel(page).locator('[data-field="starts"]');
  const startWords = await words(starts);
  check(`${t} B453: "When is it?" starts with no day picked`, /When is it\?/.test(startWords) && !/Wed 9 Dec|9 December|Thu 10 Dec|10 December/.test(startWords), startWords);
  await radio(page, 'invoicing', 'A deposit, then the rest').click();
  await panel(page).locator('[data-field="deposit"]').waitFor();
  await panel(page).locator('[data-field="deposit"]').getByRole('radio', { name: club ? '50%' : '30%', exact: true }).first().click();
  await panel(page).getByRole('textbox', { name: /^(Package price|Price of the workshop|Price)/ }).first().fill(club ? '2600' : '4000');
  await page.waitForTimeout(200);
  // Pressed without the day: one coral line under the picker, and nothing is made.
  await panel(page).locator('[data-action="make-agreement"]').click();
  await page.waitForTimeout(600);
  const said = await words(starts);
  const lines = await panel(page).locator('.cc-problem').allInnerTexts();
  check(`${t} B453: Make their agreement without the day says what's missing under the picker`, /Choose the day of the workshop to carry on\./.test(said) && lines.length === 1, `${said} | ${lines.join(' | ')}`);
  check(`${t} B453: nothing is made and the panel stays`, /\/coach\/clients/.test(page.url()) && await panel(page).isVisible());
  const color = await starts.locator('.cc-problem').first().evaluate((el) => getComputedStyle(el).color).catch(() => '');
  check(`${t} B453: the line is the mistake colour`, Boolean(color) && color !== 'rgb(0, 0, 0)', color);
  await starts.scrollIntoViewIfNeeded().catch(() => {});
  await shot(page, `${part.toLowerCase()}-workshop-no-day`, at);
  await starts.locator('button').first().click();
  check(`${t} B453: the day is picked from the calendar`, await pickDay(page, page, DAY, quiet), DAY);
  await page.waitForTimeout(300);
  check(`${t} B453: the coral line goes once the day is picked`, (await panel(page).locator('.cc-problem').count()) === 0);
  const rest2 = await words(panel(page).locator('[data-field="rest-due"]'));
  check(`${t} the rest is due on the workshop's day`, /22 Jan/.test(rest2), rest2);
  await shot(page, `${part.toLowerCase()}-workshop-day-picked`, at);
  await panel(page).locator('[data-action="make-agreement"]').click();
  await page.waitForURL(/\/coach\/agreements\/[0-9a-f-]{36}\/edit/, { timeout: 15000 }).catch(() => {});
  const q = await until(async () => (await page.locator('.ds-tool-q').first().innerText()).trim() || null, 15000);
  await settle(page, 800);
  const text = await words(page.locator('main'));
  check(`${t} its agreement opens at its check`, q === 'Does this read right?', q);
  const want = club
    ? 'US$2,600: a deposit of US$1,300 at signing, then the rest, US$1,300, on Fri 22 Jan 2027'
    : '£4,000: a deposit of £1,200 at signing, then the rest, £2,800, on Fri 22 Jan 2027';
  check(`${t} B452: the check says the deposit and the rest's day`, text.includes(want) && !/in full, up front|after the work/.test(text), text.slice(0, 900));
  check(`${t} the check says the workshop's day`, /On Fri 22 Jan 2027/.test(text), text.slice(0, 600));
  await shot(page, `${part.toLowerCase()}-agreement-check`, at);
  const [c] = await rest(`client_profiles?select=id&email=eq.${encodeURIComponent(who.email)}`) || [];
  const e = await until(async () => (await rest(`engagements?select=*&profile_id=eq.${c?.id}`))?.[0]);
  check(`${t} kept: a workshop on ${DAY}, a deposit then the rest`, e?.kind === 'workshop' && e?.starts_on === DAY && e?.invoicing === 'deposit' && Number(e?.deposit_percent) === (club ? 50 : 30) && e?.rest_due_on === DAY, JSON.stringify(e).slice(0, 400));
  await signAndSend(page);
  check(`${t} signed and sent`, /\/sent(\?|$)/.test(page.url()), page.url());
  const agreementId = /agreements\/([0-9a-f-]{36})/.exec(page.url())?.[1];
  const [v] = await until(async () => { const r = await rest(`agreement_versions?select=id,status,terms&agreement_id=eq.${agreementId}&order=version.desc&limit=1`); return r?.[0]?.status === 'sent' ? r : null; }) || [];
  check(`${t} the version is sent, settled "after" with the engagement's deposit`, v?.terms?.oneoff?.settle === 'after' && v?.terms?.oneoff?.depositMinor === (club ? 130000 : 120000) && v?.terms?.oneoff?.restOn === DAY, JSON.stringify(v?.terms?.oneoff));
  // The coach's own agreement page: Main points say it the same way.
  await page.goto(`${APP}/coach/agreements/${agreementId}`);
  await settle(page, 1200);
  const coachPage = await words(page.locator('main'));
  check(`${t} the coach's agreement page says the same`, coachPage.includes(want), coachPage.slice(0, 900));
  await shot(page, `${part.toLowerCase()}-coach-agreement-page`, at);
  await ctx.close();

  // The client's Read by their one-click link (073), signed out.
  const coachSession = await session(OWNER);
  const link = await rpc('link_make', { p_profile: c?.id, p_kind: 'agreement', p_target: v?.id }, coachSession.access_token);
  const { ctx: cctx, page: cp } = await pageAs(null, width);
  await cp.goto(`${APP}/l/${link?.token}`);
  await until(async () => /Main points|MAIN POINTS/.test(await cp.innerText('body')), 20000);
  await settle(cp, 800);
  await cp.getByRole('button', { name: /Your investment/ }).first().click().catch(() => {});
  await cp.waitForTimeout(300);
  const read = (await cp.innerText('body')).replace(/\s+/g, ' ');
  if (club) {
    check(`${t} B452: Marisol's Read has no money in it, funded by the club`, /Funded by/.test(read) && read.includes(orgName) && !/US\$|deposit/.test(read), read.slice(0, 900));
  } else {
    check(`${t} B452: the client's Read says the deposit and the rest's day, in Main points and Your investment`, read.split(want).length >= 3 && !/in full, up front|after the work/.test(read), read.slice(0, 1400));
    check(`${t} the Read says the deposit is settled at signing`, /The first £1,200 is settled when you sign/.test(read), read.slice(0, 1400));
  }
  await shot(cp, `${part.toLowerCase()}-client-read`, at);
  const signed = await signByLink(cp, width < 600);
  check(`${t} ${who.first} signs on the link`, Boolean(signed));
  await shot(cp, `${part.toLowerCase()}-client-signed`, at);
  await cctx.close();
  // The PDF the server makes from the signed version.
  const pdf = signed ? await pdfWords(v.id) : '';
  if (club) check(`${t} B452: the PDF has no money for the person coached`, /Funded by/.test(pdf) && !/US\$|deposit/.test(pdf), pdf.slice(0, 900));
  else check(`${t} B452: the PDF says the deposit and the rest's day`, pdf.includes('a deposit of £1,200 at signing, then the rest, £2,800, on Fri 22 Jan') && !/in full, up front/.test(pdf), pdf.slice(0, 1200));
}

try {
  for (const width of SIZES) for (const part of PARTS) await walk({ width, part });
} catch (e) {
  fail += 1;
  console.log(`FAIL stopped: ${String(e?.message || e).slice(0, 400)}`);
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
