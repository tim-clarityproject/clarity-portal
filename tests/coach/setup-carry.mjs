// SU, the set-up carries (cycle 3 C-setup, finished in cycle 4; Claude's rule 9 catch of 7 Dec, 20:35), in the browser,
// on the LOCAL STAND-IN only. Tim's own situations, invented names:
//   X  at 1280: Layla Farouk, in Dubai, works at one company and is funded by a club made in place (its billing email),
//      her assistant copied on her emails; Ongoing, every 2 weeks, billed to the club at AED 900 a session.
//      New agreement on her page is made from that engagement and linked to it (104's engagement_id): it never asks
//      who funds, which organisation, where she is or the currency again, and the fee is asked in UAE dirhams. Her
//      session held last month drafts the club's first invoice in dirhams, to the club's billing email.
//   Y  at 390: Harriet Penrose, in London, pays for herself, her assistant copied; Ongoing, weekly, invoiced monthly at
//      £150. New agreement is made from her engagement (self-funded, pounds, never asked who funds); her first invoice
//      is in pounds, to her, with her assistant copied.
//
//   POSTGREST_BIN=… STANDIN_SENT=<file> node tests/scale/stack.mjs --snapshot <parts 5 and 6> --port 54600 &
//   (a build against http://127.0.0.1:54600 served by tests/phase4/serve-build.mjs on 4617)
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54600 APP_URL=http://127.0.0.1:4617 STANDIN_SENT=<file> SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/setup-carry.mjs
// Or through the suite runner: tests/suites/run-suites.mjs --only setup-carry.
//
// It writes to the snapshot (two clients, three organisations, sessions, an agreement, invoices); start the stand-in
// again from the snapshot to run it twice. Browsers are muted (register.mjs).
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
  await page.locator('.ds-addlink[aria-label="Add a client"]').first().click();
  await page.locator('#cc-add-client .ds-qa-box').fill(name);
  await page.getByRole('button', { name: 'Add their details too', exact: true }).click();
  await panel(page).locator('[data-step="who"]').waitFor();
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
  await panel(page).getByRole('combobox', { name: 'Currency' }).click();
  await page.getByRole('option', { name: code, exact: true }).click();
}

/**
 * New agreement from the client's page, walked to "Does this read right?" pressing Next on what the engagement filled
 * in, as a coach checking it would. Returns { id, questions, check, feeQuestion }.
 */
async function newAgreement(page, profileId, { fee }) {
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
    } else if (/purchase order/.test(now)) {
      await page.getByRole('radio', { name: /^No/ }).first().click();
    } else if (/^Who’s the sponsor at|^Who signs for/.test(now)) {
      await page.getByLabel('Their name').fill('Samira Qadri');
      await page.getByLabel('Their role').fill('Head of performance');
      const em = page.getByLabel('Their email');
      if (await em.count()) await em.fill(`samira.${tag}@falcons.example.com`);
    }
    if ((await q()) === now) {
      await page.getByRole('button', { name: /^Next$/ }).last().click();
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

const owner = (await rest('coaches?select=id&role=eq.owner'))[0];
const hold = async (who, at) => {
  const e = (await rest(`engagements?select=id&profile_id=eq.${who.id}`))[0];
  return (await rest('coach_sessions', { method: 'POST', body: { coach_id: owner.id, profile_id: who.id, engagement_id: e.id, kind: 'coaching', starts_at: at, minutes: 60, outcome: 'held', written_up_at: new Date().toISOString() } }))?.[0];
};
const lastMonth = (() => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); d.setUTCDate(12); d.setUTCHours(10, 0, 0, 0); return d.toISOString(); })();
const earlierToday = () => new Date(Date.now() - 3 * 3600000).toISOString().replace(/:\d{2}\.\d{3}Z$/, ':00.000Z');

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
    await press(page, 'add-client');
    await until(async () => (await step(page)) === 'where');
    check('X Add client moves on to Where are they?', (await step(page)) === 'where');
    await zone(page, 'Dubai');
    await press(page, 'next');
    await until(async () => (await step(page)) === 'pays');
    await panel(page).getByRole('radio', { name: 'An organisation' }).click();
    const funded = panel(page).getByRole('combobox', { name: 'Funded by' });
    check('X who pays starts from where she works', (await funded.inputValue()) === X.employer, await funded.inputValue());
    await makeOrg(page, funded, X.club);
    await panel(page).getByRole('textbox', { name: 'Billing email' }).fill(X.billing);
    await shot(page, 'x-step3-funded-by-the-club-1280');
    await press(page, 'next');
    await until(async () => (await step(page)) === 'kind');
    await panel(page).getByRole('radio', { name: 'Ongoing' }).click();
    await panel(page).getByRole('radio', { name: 'Fortnightly' }).click();
    await press(page, 'next');
    await until(async () => (await step(page)) === 'invoicing');
    await panel(page).getByRole('radio', { name: 'Billed to the organisation' }).click();
    await panel(page).getByRole('textbox', { name: 'Price of a session' }).fill('900');
    await pickCurrency(page, 'AED');
    await press(page, 'done');
    await page.waitForURL(/\/coach\/clients\/[0-9a-f-]{36}/, { timeout: 10000 }).catch(() => {});
    layla = await client(X.email);
    employer = (await rest(`organisations?select=*&name=eq.${encodeURIComponent(X.employer)}`))?.[0];
    club = (await rest(`organisations?select=*&name=eq.${encodeURIComponent(X.club)}`))?.[0];
    engX = await until(async () => (await rest(`engagements?select=*&profile_id=eq.${layla?.id}`))?.[0]);
    check('X her zone is Dubai', layla?.time_zone === 'Asia/Dubai', layla?.time_zone);
    check('X Copy emails to keeps her assistant’s address', layla?.cc_email === X.assistant, layla?.cc_email);
    check('X Works at is the company, apart from Funded by (the club)', Boolean(employer && club) && layla?.organisation_id === employer.id && engX?.organisation_id === club.id && employer.id !== club.id, JSON.stringify([layla?.organisation_id, engX?.organisation_id]));
    check('X the engagement is billed to the club in AED, AED 900 a session, every 2 weeks', engX?.invoicing === 'organisation' && engX?.currency === 'AED' && engX?.price_minor === 90000 && engX?.every_weeks === 2, JSON.stringify(engX));
    check('X the club keeps its billing email', club?.billing_email === X.billing, JSON.stringify(club));

    const ag = await newAgreement(page, layla.id, { fee: 4500 });
    check('X New agreement opens its first question (it didn’t for an organisation’s client before cycle 4)', ag.opened, ag.stuck);
    check('X the questions run to Does this read right?', /^Does this read right\?/.test(ag.questions[ag.questions.length - 1] || ''), `${ag.stuck || ''} ${ag.questions.join(' | ')}`);
    check('X never asked again: who funds, which organisation, where she is, the currency, pounds first', neverAsked(ag.questions).length === 0, neverAsked(ag.questions).join(' | '));
    check('X the fee is asked in UAE dirhams', /in UAE dirhams\?$/.test(ag.feeQuestion), ag.feeQuestion);
    check('X the check reads in dirhams, from Dubai, funded by the club', /AED/.test(ag.check) && /Dubai/.test(ag.check) && ag.check.includes(X.club), ag.check.slice(0, 900));
    await shot(page, 'x-agreement-check-1280');
    const [agRow] = rows(await rest(`agreements?select=*&id=eq.${ag.id}`));
    const [ver] = rows(await rest(`agreement_versions?select=*&agreement_id=eq.${ag.id}&order=version.desc&limit=1`));
    check('X the agreement is linked to her engagement and names the club', agRow?.engagement_id === engX?.id && agRow?.organisation_id === club?.id && agRow?.profile_id === layla.id, JSON.stringify(agRow));
    const money = NO_RATES ? ver?.currency === 'GBP' && ver?.fx_rate == null && ver?.terms?.currency === 'AED' : ver?.currency === 'AED' && Number(ver?.fx_rate) > 0;
    check(NO_RATES ? 'X with no rate yet, the version keeps pounds in its columns and AED in its terms' : 'X the version is in AED with today’s rate, her zone and the club as funder', money && ver?.terms?.clientZone === 'Asia/Dubai' && ver?.terms?.funder === 'org' && ver?.funded_by === X.club, JSON.stringify({ c: ver?.currency, fx: ver?.fx_rate, tc: ver?.terms?.currency, z: ver?.terms?.clientZone, f: ver?.terms?.funder, by: ver?.funded_by }));
    await ctx.close();
  }

  // The club's first invoice: her session last month, drafted from the engagement, reviewed and sent.
  {
    await hold(layla, lastMonth);
    const { ctx, page } = await pageAs(OWNER);
    await page.goto(`${APP}/coach/needs-you`);
    await page.waitForSelector('.cc-app');
    await settle(page, 2000);
    const row = page.getByRole('button', { name: new RegExp(`Invoice ready for (${X.club}|${X.name})`) }).first();
    const detail = page.locator('[data-review="engagement-invoice"]', { hasText: X.billing });
    const there = async () => (await detail.isVisible().catch(() => false)) || (await row.isVisible().catch(() => false));
    if (!(await until(there, 30000))) { await page.reload(); await settle(page, 2000); await until(there, 30000); }
    check('X the club’s draft is in Needs you', await there());
    if (!(await detail.isVisible().catch(() => false))) await row.click();
    await settle(page, 800);
    const t = await page.locator('[data-review="engagement-invoice"]').last().innerText().catch(() => '');
    check('X the review is in dirhams, to the club’s billing email', /AED/.test(t) && t.includes(X.billing), t);
    await shot(page, 'x-first-invoice-review-1280');
    await page.locator('[data-action="send-invoice"]').last().click();
    const inv = await until(async () => (await rest(`invoices?select=*&organisation_id=eq.${club.id}&status=eq.sent`))?.[0], 15000);
    check('X the first invoice is the club’s, in AED, for her coaching', inv?.currency === 'AED' && inv?.settles_to === 'organisation' && inv?.payer_email === X.billing && inv?.profile_id === layla.id && inv?.total_minor === 90000, JSON.stringify(inv));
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
    await press(page, 'add-client');
    await until(async () => (await step(page)) === 'where');
    await zone(page, 'London');
    await press(page, 'next');
    await until(async () => (await step(page)) === 'pays');
    check('Y who pays is Harriet by default', (await panel(page).getByRole('radio', { name: /Harriet does/ }).getAttribute('aria-checked')) === 'true');
    await press(page, 'next');
    await until(async () => (await step(page)) === 'kind');
    await panel(page).getByRole('radio', { name: 'Ongoing' }).click();
    await panel(page).getByRole('radio', { name: 'Weekly' }).click();
    await press(page, 'next');
    await until(async () => (await step(page)) === 'invoicing');
    await panel(page).locator('[data-field="invoicing"]').getByRole('radio', { name: 'Monthly' }).click();
    await panel(page).getByRole('textbox', { name: 'Price of a session' }).fill('150');
    await press(page, 'done');
    await page.waitForURL(/\/coach\/clients\/[0-9a-f-]{36}/, { timeout: 10000 }).catch(() => {});
    harriet = await client(Y.email);
    engY = await until(async () => (await rest(`engagements?select=*&profile_id=eq.${harriet?.id}`))?.[0]);
    check('Y her zone is London, her assistant copied, no organisation', harriet?.time_zone === 'Europe/London' && harriet?.cc_email === Y.assistant && !harriet?.organisation_id, JSON.stringify([harriet?.time_zone, harriet?.cc_email, harriet?.organisation_id]));
    check('Y the engagement is hers, in pounds, invoiced monthly at £150', !engY?.organisation_id && engY?.currency === 'GBP' && engY?.price_minor === 15000 && engY?.invoicing === 'monthly', JSON.stringify(engY));

    const ag = await newAgreement(page, harriet.id, { fee: 600 });
    check('Y New agreement opens on a phone', ag.opened, ag.stuck);
    check('Y the questions run to Does this read right?', /^Does this read right\?/.test(ag.questions[ag.questions.length - 1] || ''), `${ag.stuck || ''} ${ag.questions.join(' | ')}`);
    check('Y never asked again: who funds, where she is, the currency', neverAsked(ag.questions, true).length === 0, neverAsked(ag.questions, true).join(' | '));
    check('Y the check reads in pounds, from London', /£/.test(ag.check) && /London/.test(ag.check), ag.check.slice(0, 900));
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check('Y no sideways scroll at 390', !wide);
    await shot(page, 'y-agreement-check-390');
    const [agRow] = rows(await rest(`agreements?select=*&id=eq.${ag.id}`));
    const [ver] = rows(await rest(`agreement_versions?select=*&agreement_id=eq.${ag.id}&order=version.desc&limit=1`));
    check('Y the agreement is linked to her engagement, self-funded, no organisation', agRow?.engagement_id === engY?.id && !agRow?.organisation_id && ver?.terms?.funder === 'self' && !ver?.funded_by, JSON.stringify({ e: agRow?.engagement_id, o: agRow?.organisation_id, f: ver?.terms?.funder }));
    check('Y the version is in pounds, in her zone', ver?.currency === 'GBP' && ver?.terms?.clientZone === 'Europe/London', JSON.stringify({ c: ver?.currency, z: ver?.terms?.clientZone }));
    await ctx.close();
  }

  // Her first invoice: this month's session, the month's draft on her page, sent to her with her assistant copied.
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
    check('Y the review is £150, to Harriet', t.includes('£150') && t.includes(Y.email), t);
    await shot(page, 'y-first-invoice-review-390');
    await panel(page).locator('[data-action="send-invoice"]').click();
    const inv = await until(async () => (await rest(`invoices?select=*&profile_id=eq.${harriet.id}&status=eq.sent`))?.[0], 15000);
    check('Y the first invoice is hers, in GBP, £150', inv?.currency === 'GBP' && inv?.settles_to === 'client' && inv?.total_minor === 15000 && Boolean(inv?.engagement_id), JSON.stringify(inv));
    const mail = sent().find((m) => m.to === Y.email);
    check('Y the invoice email went to Harriet with her assistant copied', mail?.cc === Y.assistant, JSON.stringify(mail || sent().slice(-2)));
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
