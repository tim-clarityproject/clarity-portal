// SU, the set-up carries (cycle 3 C-setup, finished in cycle 4; Claude's rule 9 catch of 7 Dec, 20:35), in the browser,
// on the LOCAL STAND-IN only. Tim's own situations, invented names:
//   X  at 1280: Layla Farouk, in Dubai, works at one company and is funded by a club made in place (its billing email),
//      her assistant copied on her emails; Ongoing, every 2 weeks, billed to the club at AED 1,800 a month
//      (131: ongoing coaching takes a Monthly price).
//      New agreement on her page is made from that engagement and linked to it (104's engagement_id): it never asks
//      who funds, which organisation, where she is or the currency again, and the fee is asked in UAE dirhams. The
//      club's first invoice is this month's, the monthly price in dirhams (never one per held session), to its billing email.
//   Y  at 390: Harriet Penrose, in London, pays for herself, her assistant copied; Ongoing, weekly, invoiced monthly at
//      £600 a month (131). New agreement is made from her engagement (self-funded, pounds, never asked who funds); her first invoice
//      is in pounds, to her, with her assistant copied.
//   Cycle 4 (NEXT.md 8 Dec 00:35, answer 1; B29, B30, B31): X's set-up starts on Billed to the organisation in dirhams
//      (the club made in place takes her zone), its last step's Make their agreement opens the agreement at the one thing
//      the engagement doesn't say (the sessions a month), then the check, priced from the engagement (its monthly price,
//      AED 1,800 a month, 131), whose Edit changes her record's price there and then. Y's Done finishes on her page; her
//      agreement asks only the sessions a month; the check's Edit moves her to Paris on her record. Z at 1280: Wren
//      Halloway in Dubuque, funded by a rowing club made in place (it takes Dubuque's zone), starts on Billed to the
//      organisation in US dollars; with no price yet the agreement asks the fee once, in US dollars, then the check.
//
//   POSTGREST_BIN=… STANDIN_SENT=<file> node tests/scale/stack.mjs --snapshot <parts 5 and 6> --port 54600 &
//   (a build against http://127.0.0.1:54600 served by tests/phase4/serve-build.mjs on 4617)
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54600 APP_URL=http://127.0.0.1:4617 STANDIN_SENT=<file> SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/setup-carry.mjs
// Or through the suite runner: tests/suites/run-suites.mjs --only setup-carry.
//
// It writes to the snapshot (two clients, three organisations, sessions, an agreement, invoices); start the stand-in
// again from the snapshot to run it twice. Browsers are muted (register.mjs).
import { pickCount } from './quickPick.mjs';
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { SENT_FILE } from './billing-standin.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54600';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4617').replace(/\/$/, '');
const SHOTS = process.env.SHOTS || join(tmpdir(), 'setup-carry-shots');
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
mkdirSync(SHOTS, { recursive: true });
writeFileSync(SENT_FILE, '[]');
const OWNER = 'local-coach-owner@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
// Letters only in names a page title may show (the design check's nekst).
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);
const X = { name: `Layla Farouk ${tag}`, email: `layla.${tag}@example.com`, assistant: `office.layla.${tag}@example.com`,
  employer: `Halvorsen Analytics ${tag}`, club: `Qasr Falcons Club ${tag}`, billing: `accounts.${tag}@falcons.example.com` };
const Y = { name: `Harriet Penrose ${tag}`, email: `harriet.${tag}@example.com`, assistant: `pa.harriet.${tag}@example.com` };
const Z = { name: `Wren Halloway ${tag}`, email: `wren.${tag}@example.com`, club: `Dubuque Rowing Club ${tag}` };

let pass = 0; let fail = 0;
const results = [];
const check = (name, ok, said = '') => { results.push(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const session = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => null);
};
const sent = () => (existsSync(SENT_FILE) ? JSON.parse(readFileSync(SENT_FILE, 'utf8')) : []);
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const refused = [];
async function pageAs(email, { width = 1280, height = 900, phone = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
  const s = await session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  // A database refusal is the bug this suite was written for (an agreement version in AED with no rate): kept to say.
  page.on('response', async (r) => { if (r.status() >= 400 && r.url().includes('/rest/v1/') && r.request().method() !== 'GET') refused.push(`${r.status()} ${r.url().replace(/\?.*/, '').replace(/^.*\/rest\/v1\//, '')} ${(await r.text().catch(() => '')).slice(0, 200)}`); });
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` });
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const rows = (r) => (Array.isArray(r) ? r : []);
const client = async (email) => (await rest(`client_profiles?select=*&email=eq.${encodeURIComponent(email)}`))?.[0] || null;
const step = (page) => panel(page).locator('[data-step]').first().getAttribute('data-step');
const press = (page, action) => panel(page).locator(`[data-action="${action}"]`).click();
const listed = (page) => page.locator('[role=listbox]:visible [role=option]');

async function openSetUp(page, name) {
  await page.goto(`${APP}/coach/clients`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1200);
  // Cycle 5 (r1): Add a client opens the set-up straight away, its first box the name.
  await page.locator('.ds-addlink[aria-label="Add a client"]').first().click();
  await panel(page).locator('[data-step="who"]').waitFor();
  await panel(page).getByLabel('Name', { exact: true }).fill(name);
}
/** An organisation search box: type the name and make it in place ("Add “…”"). */
async function makeOrg(page, box, name) {
  await box.click(); await box.fill(name);
  await until(async () => (await listed(page).allInnerTexts()).some((t) => t.startsWith('Add “')));
  await box.press('Enter');
}
async function zone(page, place) {
  const box = panel(page).getByRole('combobox', { name: 'Time zone' });
  await box.click(); await box.fill(place);
  await until(async () => (await listed(page).first().innerText().catch(() => '')).startsWith(place));
  await box.press('Enter');
}
async function pickCurrency(page, code) {
  // M30 (cycle 8): the currency shows as "US$ · Edit"; Edit opens the list.
  const edit = panel(page).locator('[data-action="edit-currency"]').first();
  if (await edit.count()) { await edit.click(); await page.locator('.ds-listbox [role="option"]').first().waitFor({ state: 'visible', timeout: 1500 }).catch(() => {}); }
  if (!(await page.locator('.ds-listbox [role="option"]').first().isVisible().catch(() => false))) await panel(page).getByRole('combobox', { name: 'Currency' }).click();
  await page.getByRole('option', { name: code, exact: true }).click();
}

/**
 * New agreement from the client's page, walked to "Does this read right?" pressing Next on what the engagement filled
 * in, as a coach checking it would. Returns { id, questions, check, feeQuestion }.
 */
async function newAgreement(page, profileId, { fee, rsess = null }) {
  await page.goto(`${APP}/coach/clients/${profileId}`);
  await page.waitForSelector('.cc-app');
  await settle(page, 1500);
  await page.getByRole('button', { name: 'New agreement' }).first().click();
  const opened = await page.locator('.ds-tool-q').first().waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  const out = { id: page.url().match(/agreements\/([0-9a-f-]{36})/)?.[1] || null, opened, questions: [], check: '', feeQuestion: '' };
  if (!opened) { out.stuck = (await page.locator('main').innerText().catch(() => '')).slice(0, 300); return out; }
  const q = async () => (await page.locator('.ds-tool-q').first().innerText().catch(() => '')).trim();
  for (let guard = 0; guard < 30; guard += 1) {
    const now = await q();
    if (!now) { await page.waitForTimeout(300); continue; }
    if (out.questions[out.questions.length - 1] === now) { out.stuck = `${now} ${await page.locator('.ds-mistake, [role="alert"]').first().innerText().catch(() => '')}`; break; }
    out.questions.push(now);
    await page.waitForTimeout(450); // ToolFrame ignores a second press within 400ms of a move
    if (/^Does this read right\?/.test(now)) { out.check = await page.locator('main').innerText(); break; }
    if (/^What’s your fee each month|^What’s the programme’s total|^What’s the fee for the work/.test(now)) {
      out.feeQuestion = now;
      await page.locator('main input').first().fill(String(fee));
    } else if (/^How many coaching sessions a month\?/.test(now) && rsess) {
      await page.getByRole('radio', { name: rsess }).first().click();
      await until(async () => (await q()) !== now, 2500);
    } else if (/purchase order/.test(now)) {
      await page.getByRole('radio', { name: /^No/ }).first().click();
    } else if (/^Who’s the sponsor at|^Who signs for/.test(now)) {
      await page.getByLabel('Their name').fill('Samira Qadri');
      await page.getByLabel('Their role').fill('Head of performance');
      const em = page.getByLabel('Their email');
      if (await em.count()) await em.fill(`samira.${tag}@falcons.example.com`);
    }
    if ((await q()) === now) {
      await page.getByRole('button', { name: /^(Next|Back to the check)$/ }).last().click();
      await until(async () => (await q()) !== now, 4000);
    }
  }
  out.id = page.url().match(/agreements\/([0-9a-f-]{36})/)?.[1] || out.id;
  return out;
}
// "In pounds?" is right for a client who settles in pounds; for anyone else it is the old pounds-first step.
const neverAsked = (questions, inPounds = false) => questions.filter((x) => /^Who’s funding|^Which organisation\?|based\?$|^Which currency will/.test(x) || (!inPounds && /in pounds\?$/.test(x)));
// NO_RATES=1: the stand-in has no reference rates today (tests/suites/run-suites.mjs runs it both ways).
const NO_RATES = process.env.NO_RATES === '1';
// Driver fix (cycle 32): since cycle 27 the seed writes today's reference rates (004c75f1, NEXT.md 9 Dec 16:22 item 11),
// so the no-rates run takes them away itself, as the stand-in had none when this run was written.
if (NO_RATES) {
  await rest('fx_reference_rates?currency=neq.XXX', { method: 'DELETE' });
  const left = await rest('fx_reference_rates?select=currency');
  if (Array.isArray(left) && left.length) console.log(`  (no-rates: ${left.length} reference rates could not be removed)`);
}

const owner = (await rest('coaches?select=id&role=eq.owner'))[0];
const hold = async (who, at) => {
  const e = (await rest(`engagements?select=id&profile_id=eq.${who.id}`))[0];
  return (await rest('coach_sessions', { method: 'POST', body: { coach_id: owner.id, profile_id: who.id, engagement_id: e.id, kind: 'coaching', starts_at: at, minutes: 60, outcome: 'held', written_up_at: new Date().toISOString() } }))?.[0];
};
// A session held earlier today, never yesterday: invoicing switched on today starts today (105's Invoiced from, B12), so
// a session from before it is never drafted. Just after midnight "3 hours ago" was yesterday (the cycle 4 driver
// artefact), so it is a few minutes past midnight then (UTC midnight is the London day in winter and summer alike).
const earlierToday = () => {
  const now = Date.now();
  const midnight = Date.parse(`${new Date(now).toISOString().slice(0, 10)}T00:00:00Z`);
  const at = Math.max(now - 3 * 3600000, Math.min(midnight + 60000, now - 60000));
  return new Date(at).toISOString().replace(/\.\d{3}Z$/, '.000Z');
};

try {
  // ---------------------------------------------------------------- X  Dubai, works at one company, funded by a club
  let layla; let club; let employer; let engX;
  {
    const { ctx, page } = await pageAs(OWNER);
    await openSetUp(page, X.name);
    const who = panel(page);
    check('X step 1 has Copy emails to and Works at', (await who.locator('[data-field="cc-email"] input').count()) === 1 && (await who.locator('[data-field="employer"] input[role="combobox"]').count()) === 1);
    await who.getByLabel('Email', { exact: true }).fill(X.email);
    await who.locator('[data-field="cc-email"] input').fill(X.email);
    await press(page, 'add-client');
    check('X Copy emails to refuses their own email, under its box', (await who.locator('[data-field="cc-email"]').innerText()).includes('That’s their own email.'), await who.locator('[data-field="cc-email"]').innerText());
    await who.locator('[data-field="cc-email"] input').fill(X.assistant);
    await makeOrg(page, who.locator('[data-field="employer"] input[role="combobox"]'), X.employer);
    await shot(page, 'x-step1-assistant-and-works-at-1280');
    await zone(page, 'Dubai');
    await press(page, 'add-client');
    await until(async () => (await step(page)) === 'coaching');
    await panel(page).getByRole('radio', { name: 'An organisation' }).click();
    const funded = panel(page).getByRole('combobox', { name: 'Funded by' });
    check('X who pays starts from where she works', (await funded.inputValue()) === X.employer, await funded.inputValue());
    await makeOrg(page, funded, X.club);
    await panel(page).getByRole('textbox', { name: 'Billing email' }).fill(X.billing);
    await shot(page, 'x-step3-funded-by-the-club-1280');
    await panel(page).getByRole('radio', { name: 'Ongoing' }).click();
    await panel(page).getByRole('radio', { name: 'Fortnightly' }).click();
    await panel(page).locator('[data-field="minutes"]').getByRole('radio', { name: '60 min' }).click(); // item 61: every kind asks its length
    // B29: funded by an organisation, it starts on Billed to the organisation; the other ways stay pickable.
    const billed = panel(page).locator('[data-field="invoicing"]').getByRole('radio', { name: 'Billed to the organisation' });
    check('X B29 a client funded by the club starts on Billed to the organisation', (await billed.getAttribute('aria-checked')) === 'true');
    // B325 (NEXT.md 9 Dec 18:22 item 4, words approved): ongoing coaching's monthly price bills the month, so its
    // billing-after way reads "At the end of each month", never "Monthly".
    check('X B29 the other ways are still there to pick', (await panel(page).locator('[data-field="invoicing"]').getByRole('radio', { name: 'At the end of each month', exact: true }).count()) === 1);
    // B30: the price starts in the payer's own currency (a club made in place from a Dubai client is in Dubai: B31).
    const curShown = await panel(page).locator('[data-field="currency"]').first().getAttribute('data-currency').then((v) => v || '').catch(() => '');
    check('X B30 the price starts in UAE dirhams, the club’s own', /AED/.test(curShown), curShown);
    // Ongoing coaching is priced by the month (131; NEXT.md 8 Dec 08:35 answer 2): AED 1,800 a month.
    check('X ongoing billed to the club asks a Monthly price, never the price of a session', (await panel(page).getByRole('textbox', { name: 'Price of a session' }).count()) === 0);
    await panel(page).getByRole('textbox', { name: 'Monthly price' }).fill('1800');
    // The last step offers the next job: Make their agreement (the main button), Done beside it.
    const make = panel(page).locator('[data-action="make-agreement"]');
    check('X the last step offers Make their agreement, with Done beside it', (await make.isVisible()) && (await panel(page).locator('[data-action="done"]').isVisible()) && /ds-btn--primary|primary/.test(await make.getAttribute('class') || ''), await make.getAttribute('class'));
    await shot(page, 'x-step5-make-their-agreement-1280');
    await make.click();
    await page.waitForURL(/\/coach\/agreements\/[0-9a-f-]{36}\/edit/, { timeout: 15000 }).catch(() => {});
    const qNow = async () => (await page.locator('.ds-tool-q').first().innerText().catch(() => '')).trim();
    const q1 = await until(qNow, 15000);
    // Ongoing says every 2 weeks and, since item 61 (cycle 5), how long and where: nothing is left to ask, so the
    // agreement opens at its check, saying 2 a month, 60 minutes each, on Zoom.
    check('X Make their agreement opens the agreement at its check: the engagement says everything', /^Does this read right\?/.test(q1 || ''), q1);
    await shot(page, 'x-agreement-opens-at-the-check-1280');
    const q2 = await until(async () => { const v = await qNow(); return /^Does this read right\?/.test(v) ? v : null; }, 8000);
    const firstCheck = await page.locator('main').innerText().catch(() => '');
    check('X then the check, nothing else asked again, saying 2 a month, 60 minutes each, on Zoom', Boolean(q2) && /Up to 2 a month, 60 minutes each/.test(firstCheck) && /on Zoom/.test(firstCheck), firstCheck.slice(0, 400));
    layla = await client(X.email);
    employer = (await rest(`organisations?select=*&name=eq.${encodeURIComponent(X.employer)}`))?.[0];
    club = (await rest(`organisations?select=*&name=eq.${encodeURIComponent(X.club)}`))?.[0];
    engX = await until(async () => (await rest(`engagements?select=*&profile_id=eq.${layla?.id}`))?.[0]);
    check('X her zone is Dubai', layla?.time_zone === 'Asia/Dubai', layla?.time_zone);
    check('X Copy emails to keeps her assistant’s address', layla?.cc_email === X.assistant, layla?.cc_email);
    check('X Works at is the company, apart from Funded by (the club)', Boolean(employer && club) && layla?.organisation_id === employer.id && engX?.organisation_id === club.id && employer.id !== club.id, JSON.stringify([layla?.organisation_id, engX?.organisation_id]));
    check('X the engagement is billed to the club in AED, AED 1,800 a month, every 2 weeks', engX?.invoicing === 'organisation' && engX?.currency === 'AED' && engX?.price_minor === 180000 && engX?.price_per === 'month' && engX?.every_weeks === 2, JSON.stringify(engX));
    check('X the club keeps its billing email', club?.billing_email === X.billing, JSON.stringify(club));
    check('X B31 the club made in place takes her zone as its own', club?.time_zone === 'Asia/Dubai', JSON.stringify([club?.time_zone, club?.time_zone_place]));
    check('X B31 the company she works at, made in place, takes her zone too', employer?.time_zone === 'Asia/Dubai', employer?.time_zone);
    await settle(page, 800);
    let checkText = await page.locator('main').innerText();
    check('X the check reads in dirhams, from Dubai, funded by the club', /AED/.test(checkText) && /Dubai/.test(checkText) && checkText.includes(X.club), checkText.slice(0, 900));
    check('X the check shows the record: where she is and who settles, in what', checkText.includes('Based in Dubai') && checkText.includes(`${X.club} settles in UAE dirhams.`), checkText.slice(0, 900));
    check('X the price is the engagement’s monthly price as it is: AED 1,800 a month', /AED 1,800\/month/.test(checkText), checkText.match(/[^\n]*\/month[^\n]*/)?.[0]);
    await shot(page, 'x-agreement-check-1280');
    // Edit on the record: the sheet over the check, the price changed there, the record and the check both follow.
    await page.locator('[data-action="edit-record"]').click();
    const sheet = panel(page);
    await sheet.locator('[data-field="zone"]').waitFor();
    check('X Edit opens where she is, who pays, how she’s invoiced and the price in one sheet', (await sheet.locator('[data-field="funder"]').count()) === 1 && (await sheet.locator('[data-field="invoicing"]').count()) === 1 && (await sheet.locator('[data-field="price"]').count()) === 1);
    await shot(page, 'x-record-sheet-1280');
    // As a person edits a figure already there: into the box, select it, type the new one.
    const priceBox = sheet.getByRole('textbox', { name: 'Monthly price' });
    await priceBox.click();
    await page.waitForTimeout(200);
    await priceBox.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await priceBox.pressSequentially('1900');
    check('X the price box holds the new figure as typed', (await priceBox.inputValue()).replace(/,/g, '') === '1900', await priceBox.inputValue());
    await sheet.locator('[data-action="save-record"]').click();
    await until(async () => !(await sheet.isVisible().catch(() => false)), 6000);
    const back = (await page.locator('.ds-tool-q').first().innerText().catch(() => '')).trim();
    checkText = await page.locator('main').innerText();
    check('X saving comes back to the check, its price following the record', /^Does this read right\?/.test(back) && /AED 1,900\/month/.test(checkText), `${back} ${checkText.match(/[^\n]*\/month[^\n]*/)?.[0]}`);
    const engX2 = await until(async () => { const r = (await rest(`engagements?select=*&id=eq.${engX?.id}`))?.[0]; return r?.price_minor === 190000 ? r : null; }, 8000);
    check('X the edit changed her record (the engagement’s monthly price)', engX2?.price_minor === 190000 && engX2?.price_per === 'month' && engX2?.currency === 'AED', JSON.stringify(engX2));
    const agId = page.url().match(/agreements\/([0-9a-f-]{36})/)?.[1];
    await settle(page, 1200);
    const [agRow] = rows(await rest(`agreements?select=*&id=eq.${agId}`));
    const [ver] = rows(await rest(`agreement_versions?select=*&agreement_id=eq.${agId}&order=version.desc&limit=1`));
    check('X the agreement is linked to her engagement and names the club', agRow?.engagement_id === engX?.id && agRow?.organisation_id === club?.id && agRow?.profile_id === layla.id, JSON.stringify(agRow));
    const money = NO_RATES ? ver?.currency === 'GBP' && ver?.fx_rate == null && ver?.terms?.currency === 'AED' : ver?.currency === 'AED' && Number(ver?.fx_rate) > 0;
    check(NO_RATES ? 'X with no rate yet, the version keeps pounds in its columns and AED in its terms' : 'X the version is in AED with today’s rate, her zone and the club as funder', money && ver?.terms?.clientZone === 'Asia/Dubai' && ver?.terms?.funder === 'org' && ver?.funded_by === X.club, JSON.stringify({ c: ver?.currency, fx: ver?.fx_rate, tc: ver?.terms?.currency, z: ver?.terms?.clientZone, f: ver?.terms?.funder, by: ver?.funded_by }));
    check('X the version keeps the engagement’s monthly price as the retainer’s fee: AED 1,900 a month', ver?.terms?.kind === 'retainer' && ver?.terms?.retainer?.feeMinor === 190000, JSON.stringify(ver?.terms?.retainer));
    await ctx.close();
  }
  // The club's first invoice: this month's, the monthly price (131), drafted from the engagement, reviewed and sent. Her
  // session earlier today is held too, to show a monthly price never becomes one invoice per session.
  {
    await hold(layla, earlierToday());
    const { ctx, page } = await pageAs(OWNER);
    // This month's draft waits on her page (Needs you lists a month's once the month is over: engagementInvoice.js's `over`).
    await page.goto(`${APP}/coach/clients/${layla.id}`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    if (!(await page.locator('[data-part="engagement-invoicing"]').isVisible().catch(() => false))) await page.getByRole('button', { name: /^Engagement/ }).first().click();
    const part = page.locator('[data-part="engagement-invoicing"]');
    const there = await part.getByRole('button', { name: /Review the invoice/ }).first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
    check('X the club’s draft waits on her page', there);
    await part.getByRole('button', { name: /Review the invoice/ }).first().click();
    const review = panel(page).locator('[data-review="engagement-invoice"]');
    await review.waitFor();
    const t = await review.innerText();
    check('X the review is in dirhams, to the club’s billing email, for this month’s coaching', /AED/.test(t) && t.includes(X.billing) && /Coaching in [A-Z][a-z]+/.test(t), t);
    await shot(page, 'x-first-invoice-review-1280');
    await panel(page).locator('[data-action="send-invoice"]').click();
    const inv = await until(async () => (await rest(`invoices?select=*&organisation_id=eq.${club.id}&status=eq.sent`))?.[0], 15000);
    check('X the first invoice is the club’s, in AED, for her coaching', inv?.currency === 'AED' && inv?.settles_to === 'organisation' && inv?.payer_email === X.billing && inv?.profile_id === layla.id && inv?.total_minor === 190000, JSON.stringify(inv));
    check('X the first invoice is one month at the monthly price, never a line per session', (inv?.lines || []).length === 1, JSON.stringify(inv?.lines));
    check('X its email went to the club, never to Layla', sent().some((m) => m.to === X.billing) && sent().every((m) => m.to !== X.email));
    await ctx.close();
  }

  // ---------------------------------------------------------------- Y  London, pays for herself, at 390
  let harriet; let engY;
  {
    const { ctx, page } = await pageAs(OWNER, { width: 390, height: 844, phone: true });
    await openSetUp(page, Y.name);
    await panel(page).getByLabel('Email', { exact: true }).fill(Y.email);
    await panel(page).locator('[data-field="cc-email"] input').fill(Y.assistant);
    await shot(page, 'y-step1-assistant-390');
    await zone(page, 'London');
    await press(page, 'add-client');
    await until(async () => (await step(page)) === 'coaching');
    check('Y who pays is Harriet by default', (await panel(page).getByRole('radio', { name: /Harriet does/ }).getAttribute('aria-checked')) === 'true');
    await panel(page).getByRole('radio', { name: 'Ongoing' }).click();
    await panel(page).getByRole('radio', { name: 'Weekly' }).click();
    await panel(page).locator('[data-field="minutes"]').getByRole('radio', { name: '45 min' }).click(); // item 61: every kind asks its length (hers is 45 minutes)
    check('Y paying herself, nothing is picked for how she’s invoiced', (await panel(page).locator('[data-field="invoicing"] [role="radio"][aria-checked="true"]').count()) === 0);
    await panel(page).locator('[data-field="invoicing"]').getByRole('radio', { name: 'At the end of each month', exact: true }).click(); // B325 (9 Dec 18:22 item 4)
    check('Y B30 her price starts in pounds (London)', /GBP/.test(await panel(page).locator('[data-field="currency"]').first().getAttribute('data-currency').then((v) => v || '').catch(() => '')));
    // Ongoing, invoiced monthly: a Monthly price (131), £600 a month.
    await panel(page).getByRole('textbox', { name: 'Monthly price' }).fill('600');
    const foot = panel(page).locator('.cc-setup-foot');
    const footFits = await foot.evaluate((el) => [...el.querySelectorAll('button')].every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth && b.scrollWidth <= b.clientWidth + 1; }));
    check('Y at 390 the foot’s Done and Make their agreement fit, their words whole', footFits);
    await shot(page, 'y-step5-done-and-make-390');
    // Done finishes the set-up too: her page.
    await press(page, 'done');
    await page.waitForURL(/\/coach\/clients\/[0-9a-f-]{36}/, { timeout: 10000 }).catch(() => {});
    harriet = await client(Y.email);
    engY = await until(async () => (await rest(`engagements?select=*&profile_id=eq.${harriet?.id}`))?.[0]);
    check('Y Done finishes the set-up on her page', /\/coach\/clients\//.test(page.url()), page.url());
    check('Y her zone is London, her assistant copied, no organisation', harriet?.time_zone === 'Europe/London' && harriet?.cc_email === Y.assistant && !harriet?.organisation_id, JSON.stringify([harriet?.time_zone, harriet?.cc_email, harriet?.organisation_id]));
    check('Y the engagement is hers, in pounds, invoiced monthly at £600 a month', !engY?.organisation_id && engY?.currency === 'GBP' && engY?.price_minor === 60000 && engY?.price_per === 'month' && engY?.invoicing === 'monthly', JSON.stringify(engY));

    const ag = await newAgreement(page, harriet.id, { fee: 600, rsess: /^Up to 4 a month, 45 minutes each/ });
    check('Y New agreement opens on a phone', ag.opened, ag.stuck);
    // Item 61 (cycle 5): her engagement says weekly and 45 minutes, so the agreement has nothing left to ask.
    check('Y New agreement from her page asks nothing her engagement says: it opens at the check', ag.questions.length === 1 && /^Does this read right\?/.test(ag.questions[0] || ''), ag.questions.join(' | '));
    check('Y never asked again: who funds, where she is, the currency, the fee', neverAsked(ag.questions, true).length === 0 && !ag.feeQuestion, neverAsked(ag.questions, true).join(' | '));
    check('Y the check reads in pounds, from London, her monthly price £600 a month', /£600\/month/.test(ag.check) && /45 minutes/.test(ag.check) && /London/.test(ag.check) && ag.check.includes('Harriet settles in pounds.'), ag.check.slice(0, 900));
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check('Y no sideways scroll at 390', !wide);
    await shot(page, 'y-agreement-check-390');
    // Edit on the record at 390: she moves to Paris; her record and the check follow, the pounds stay (her engagement's).
    await page.locator('[data-action="edit-record"]').click();
    const sheet = panel(page);
    await sheet.locator('[data-field="zone"]').waitFor();
    const zbox = sheet.getByRole('combobox', { name: 'Time zone' });
    await zbox.click(); await zbox.fill('Paris');
    await until(async () => (await listed(page).first().innerText().catch(() => '')).startsWith('Paris'));
    await zbox.press('Enter');
    await shot(page, 'y-record-sheet-390');
    const sheetWide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check('Y the record sheet has no sideways scroll at 390', !sheetWide);
    await sheet.locator('[data-action="save-record"]').click();
    await until(async () => !(await sheet.isVisible().catch(() => false)), 6000);
    const t2 = await page.locator('main').innerText();
    check('Y back on the check, it says Paris, still in pounds', /^Does this read right\?/m.test(t2) && t2.includes('Based in Paris') && /£600\/month/.test(t2), t2.slice(0, 600));
    const moved = await until(async () => { const r = await client(Y.email); return r?.time_zone === 'Europe/Paris' ? r : null; }, 8000);
    check('Y the edit changed her record (her zone)', moved?.time_zone === 'Europe/Paris', moved?.time_zone);
    await settle(page, 1200);
    const [agRow] = rows(await rest(`agreements?select=*&id=eq.${ag.id}`));
    const [ver] = rows(await rest(`agreement_versions?select=*&agreement_id=eq.${ag.id}&order=version.desc&limit=1`));
    check('Y the agreement is linked to her engagement, self-funded, no organisation', agRow?.engagement_id === engY?.id && !agRow?.organisation_id && ver?.terms?.funder === 'self' && !ver?.funded_by, JSON.stringify({ e: agRow?.engagement_id, o: agRow?.organisation_id, f: ver?.terms?.funder }));
    check('Y the version is in pounds, in her new zone', ver?.currency === 'GBP' && ver?.terms?.clientZone === 'Europe/Paris', JSON.stringify({ c: ver?.currency, z: ver?.terms?.clientZone }));
    // Put her back in London for the invoice below (its email words don't depend on it; her record does).
    await rest(`client_profiles?id=eq.${harriet.id}`, { method: 'PATCH', body: { time_zone: 'Europe/London', time_zone_place: 'London, UK' } });
    await ctx.close();
  }
  // Her first invoice: this month's, at her monthly price, on her page, sent to her with her assistant copied.
  {
    await hold(harriet, earlierToday());
    const { ctx, page } = await pageAs(OWNER, { width: 390, height: 844, phone: true });
    await page.goto(`${APP}/coach/clients/${harriet.id}`);
    await page.waitForSelector('.cc-app');
    await settle(page, 1500);
    if (!(await page.locator('[data-part="engagement-invoicing"]').isVisible().catch(() => false))) await page.getByRole('button', { name: /^Engagement/ }).first().click();
    const part = page.locator('[data-part="engagement-invoicing"]');
    await part.waitFor();
    await part.getByRole('button', { name: /Review the invoice/ }).first().click();
    const review = panel(page).locator('[data-review="engagement-invoice"]');
    await review.waitFor();
    const t = await review.innerText();
    check('Y the review is £600, to Harriet', t.includes('£600') && t.includes(Y.email), t);
    await shot(page, 'y-first-invoice-review-390');
    await panel(page).locator('[data-action="send-invoice"]').click();
    const inv = await until(async () => (await rest(`invoices?select=*&profile_id=eq.${harriet.id}&status=eq.sent`))?.[0], 15000);
    check('Y the first invoice is hers, in GBP, £600', inv?.currency === 'GBP' && inv?.settles_to === 'client' && inv?.total_minor === 60000 && Boolean(inv?.engagement_id), JSON.stringify(inv));
    const mail = sent().find((m) => m.to === Y.email);
    check('Y the invoice email went to Harriet with her assistant copied', mail?.cc === Y.assistant, JSON.stringify(mail || sent().slice(-2)));
    await ctx.close();
  }

  // ---------------------------------------------------------------- Z  Dubuque, Iowa, funded by a rowing club, no price yet
  // B29, B30 and B31 together: a club made in place from a Dubuque client is in Dubuque, its client starts on Billed to the
  // organisation in US dollars; with no price yet, the agreement asks it once, in US dollars, then goes back to the check.
  {
    const { ctx, page } = await pageAs(OWNER);
    await openSetUp(page, Z.name);
    await panel(page).getByLabel('Email', { exact: true }).fill(Z.email);
    await zone(page, 'Dubuque');
    await press(page, 'add-client');
    await until(async () => (await step(page)) === 'coaching');
    await panel(page).getByRole('radio', { name: 'An organisation' }).click();
    await makeOrg(page, panel(page).getByRole('combobox', { name: 'Funded by' }), Z.club);
    await pickCount(page, panel(page), 'How many sessions?', '10 sessions');
    await panel(page).getByRole('radio', { name: 'Fortnightly' }).click();
    await panel(page).getByRole('radio', { name: '60 min' }).click();
    check('Z B29 funded by the club, it starts on Billed to the organisation', (await panel(page).locator('[data-field="invoicing"]').getByRole('radio', { name: 'Billed to the organisation' }).getAttribute('aria-checked')) === 'true');
    const cur = await panel(page).locator('[data-field="currency"]').first().getAttribute('data-currency').then((v) => v || '').catch(() => '');
    check('Z B30 a club in Iowa starts on US dollars', /USD/.test(cur), cur);
    await shot(page, 'z-step5-billed-to-the-club-in-usd-1280');
    // No price agreed yet: Done saves the engagement as it is, with no way of invoicing (cycle 6: Skip for now went).
    await panel(page).locator('[data-action="done"]').click();
    await page.waitForURL(/\/coach\/clients\/[0-9a-f-]{36}/, { timeout: 10000 }).catch(() => {});
    const wren = await until(() => client(Z.email));
    const theClub = (await rest(`organisations?select=*&name=eq.${encodeURIComponent(Z.club)}`))?.[0];
    check('Z B31 the club made in place from a Dubuque client takes her zone', theClub?.time_zone === 'America/Chicago' && /Dubuque/.test(theClub?.time_zone_place || ''), JSON.stringify([theClub?.time_zone, theClub?.time_zone_place]));
    const engZ = await until(async () => (await rest(`engagements?select=*&profile_id=eq.${wren?.id}`))?.[0]);
    check('Z the engagement holds no price, funded by the club', engZ?.organisation_id === theClub?.id && engZ?.price_minor == null, JSON.stringify(engZ));
    const ag = await newAgreement(page, wren.id, { fee: 3200 });
    check('Z with no price, the agreement asks the fee once, in US dollars', ag.questions[0] && /^What’s your fee each month, in US dollars\?$/.test(ag.questions[0]) && ag.questions.filter((x) => /fee/.test(x)).length === 1, ag.questions.join(' | '));
    check('Z it never asks who funds, where she is or the currency', neverAsked(ag.questions).length === 0, neverAsked(ag.questions).join(' | '));
    check('Z then it is back at the check, in US dollars, 10 sessions every 2 weeks', /^Does this read right\?/.test(ag.questions[ag.questions.length - 1] || '') && /US\$/.test(ag.check) && /10 sessions \(every 2 weeks\)/.test(ag.check) && ag.check.includes(`${Z.club} settles in US dollars.`), `${ag.questions.join(' | ')} ${ag.check.slice(0, 700)}`);
    await shot(page, 'z-agreement-check-1280');
    await ctx.close();
  }
} catch (e) {
  check('the run finished', false, e.stack || e.message);
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
check('the database refused nothing the pages sent', refused.length === 0, refused.join(' | '));
writeFileSync(join(SHOTS, 'setup-carry-results.txt'), `${results.join('\n')}\n${pass} passed, ${fail} failed\n`);
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
