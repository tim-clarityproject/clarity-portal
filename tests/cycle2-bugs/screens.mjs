// The bugs found in cycle 1 (BUILD-LIST.md B2, B3, B5 and B6), each job done in the browser as a person would, on the
// LOCAL STAND-IN only (working rules 1, 5, 6 and 8). Alex Morgan's seeded practice (invented names): an invoice due on
// Wed 6 Jan 2027, Sam Carter's instalment drafted from his agreement, a one-off draft edited, deleted and another sent,
// a Per session client's Close page, a session that ended this morning, and Sam's time audit.
//   B2  Finances' invoice list says "Due Wed 6 Jan 2027"
//   B3  the Close page reads "Per session", never "Pay as you go"
//   B5  a draft's own page reads "Draft invoice" with Send, Edit and Delete draft; Edit saves new words, Delete draft
//       takes it away, Send sends another; nothing on a draft says it was sent
//   B6  Join on Zoom is gone from a session that has ended and shown on one still to come; the time audit says
//       "2 hours a week" and "No time given", never "h/week"
// (B4, the one possessive, and the journal toast are proved by tests/performance/cycle2-bugs.test.mjs.)
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54410 APP_URL=http://127.0.0.1:4327 node --import ./tests/scores/register.mjs tests/cycle2-bugs/screens.mjs
// It writes to the stand-in: start it again from its snapshot to run it twice. Pictures go to SHOTS
// (default /tmp/cycle2-bugs/shots). Prints names and counts only, never a token.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54410';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4327').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || '/tmp/cycle2-bugs/shots';
mkdirSync(SHOTS, { recursive: true });
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const rest = async (method, path, body) => {
  for (let i = 0; i < 4; i += 1) {
    const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 503) { await new Promise((res) => setTimeout(res, 300)); continue; }
    const text = await r.text();
    if (!r.ok) throw new Error(`${method} ${path.split('?')[0]}: ${r.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  }
  throw new Error('the stand-in did not answer');
};
const sessionOf = async (email, aal2 = false) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}${aal2 ? '&aal=aal2' : ''}`)).json();

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`  pass ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, { coach = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', timezoneId: 'Europe/London' });
  const s = await sessionOf(email, coach);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 900) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
const textOf = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ');
const waitText = (page, re, ms = 15000) => until(async () => re.test(await textOf(page)), ms);

const OWNER = 'local-coach-owner@example.com';
const coach = (await rest('GET', 'coaches?select=id,user_id&role=eq.owner&active=eq.true&limit=1'))[0];
const { page } = await pageAs(OWNER, { coach: true });

try {
  // ---------------------------------------------------------------- B2
  console.log('B2: a due date next year keeps its year');
  const sent = (await rest('GET', `invoices?select=id&coach_id=eq.${coach.id}&status=eq.sent&paid_minor=eq.0&due_on=gte.${new Date().toISOString().slice(0, 10)}&order=due_on&limit=1`))[0];
  await rest('PATCH', `invoices?id=eq.${sent.id}`, { due_on: '2027-01-06' });
  await page.goto(`${APP}/coach/finances/invoices`);
  await settle(page);
  check('Finances lists "Due Wed 6 Jan 2027"', await waitText(page, /Due Wed 6 Jan 2027/), (await textOf(page)).slice(0, 300));
  check('and never "Due Wed 6 Jan" without its year', !/Due Wed 6 Jan(?! 2027)/.test(await textOf(page)));
  await shot(page, 'b2-finances-due-2027');

  // ---------------------------------------------------------------- B5
  console.log('B5: a draft invoice reads as a draft');
  const fromAgreement = (await rest('GET', `invoices?select=id&coach_id=eq.${coach.id}&status=eq.draft&agreement_id=not.is.null&limit=1`))[0];
  await page.goto(`${APP}/coach/invoices/${fromAgreement.id}`);
  await settle(page);
  await waitText(page, /Draft invoice/i);
  let words = await textOf(page);
  check('an agreement\'s draft is titled "Draft invoice"', /Draft invoice/i.test(words));
  check('its one main button is Send', await page.getByRole('button', { name: 'Send', exact: true }).count() === 1);
  check('nothing says it was sent or offers Send it again or Mark as settled', !/Invoice sent|Send it again|Mark as settled/i.test(words), words.slice(0, 400));
  // Cycle 5, DE (NEXT.md 7 Dec 21:25 item 5) replaced "it follows the agreement": Edit on every draft, its agreed prices
  // locked; a schedule's instalment offers Skip this invoice in place of Delete draft.
  check('it offers Edit, and Skip this invoice for a schedule’s instalment in place of Delete draft', /Edit/.test(words)
    && (/Skip this invoice/.test(words) ? !/Delete draft/.test(words) : /Delete draft/.test(words)), words.slice(0, 400));
  await shot(page, 'b5-draft-from-agreement');

  const client = (await rest('GET', `client_profiles?select=id,name,email&coach_id=eq.${coach.id}&merged_into=is.null&email=not.is.null&limit=1`))[0];
  const oneOff = async (what) => (await rest('POST', 'invoices', {
    coach_id: coach.id, profile_id: client.id, kind: 'one_off', status: 'draft', currency: 'GBP', total_minor: 60000, terms_days: 30, settles_to: 'client',
    payer_name: client.name, payer_email: client.email, stripe_invoice_id: `in_standin_${Math.random().toString(36).slice(2, 10)}`, stripe_customer_id: 'cus_standin_cycle2',
    lines: [{ description: what, quantity: 1, unit_amount: 60000, amount: 60000, what_for: what }],
  }))[0];
  const draft = await oneOff('Team workshop');
  await page.goto(`${APP}/coach/invoices/${draft.id}`);
  await settle(page);
  await waitText(page, /Draft invoice/i);
  words = await textOf(page);
  check('a one-off draft offers Edit and Delete draft', /Edit/.test(words) && /Delete draft/.test(words));
  check('it shows its line, total and due words', /Team workshop/.test(words) && /£600/.test(words) && /30 days after it’s sent/.test(words), words.slice(0, 400));
  await shot(page, 'b5-one-off-draft');
  // Edit: new words, saved through the server's own code.
  await page.getByRole('button', { name: /^Edit/ }).first().click();
  const panel = page.getByRole('dialog');
  await panel.getByLabel('What is it for?').fill('Team workshop and workbooks');
  await shot(page, 'b5-edit-panel');
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  const edited = await until(async () => { const r = (await rest('GET', `invoices?select=lines,stripe_invoice_id&id=eq.${draft.id}`))[0]; return r?.lines?.[0]?.what_for === 'Team workshop and workbooks' ? r : null; });
  check('Edit saved the new words', Boolean(edited));
  check('Edit made a fresh Stripe draft', edited && edited.stripe_invoice_id !== draft.stripe_invoice_id);
  // Delete draft: one check, then gone.
  await settle(page);
  await page.getByRole('button', { name: /^Delete draft/ }).first().click();
  check('Delete draft asks once', await waitText(page, /Delete this draft, for £600\?/));
  await shot(page, 'b5-delete-check');
  await page.getByRole('button', { name: 'Delete draft', exact: true }).last().click();
  const gone = await until(async () => (await rest('GET', `invoices?select=id&id=eq.${draft.id}`)).length === 0);
  check('Delete draft took it away', gone);
  check('and went back to Invoices', await until(async () => /\/coach\/finances\/invoices$/.test(page.url())));
  // Send: another draft goes.
  const toSend = await oneOff('Keynote');
  await page.goto(`${APP}/coach/invoices/${toSend.id}`);
  await settle(page);
  await waitText(page, /Draft invoice/i);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  const went = await until(async () => (await rest('GET', `invoices?select=status&id=eq.${toSend.id}`))[0]?.status === 'sent', 15000);
  check('Send sent it', went);
  check('and its page now says Invoice sent', await waitText(page, /Invoice sent/i));
  await shot(page, 'b5-after-send');

  // ---------------------------------------------------------------- B3
  console.log('B3: the Close page says Per session');
  const payg = (await rest('GET', `engagements?select=profile_id&coach_id=eq.${coach.id}&name=eq.Pay%20as%20you%20go&limit=1`))[0];
  await page.goto(`${APP}/coach/clients/${payg.profile_id}/close`);
  await settle(page);
  await waitText(page, /Close the engagement/);
  words = await textOf(page);
  check('the Close page reads "Per session"', /Per session/.test(words), words.slice(0, 300));
  check('and never "Pay as you go"', !/Pay as you go/i.test(words));
  await shot(page, 'b3-close-per-session');

  // ---------------------------------------------------------------- B6: Join on Zoom
  console.log('B6: Join on Zoom only until the session ends');
  const now = new Date().toISOString();
  let past = (await rest('GET', `coach_sessions?select=id,starts_at&coach_id=eq.${coach.id}&outcome=is.null&starts_at=lt.${encodeURIComponent(new Date(Date.now() - 2 * 3600000).toISOString())}&order=starts_at.desc&limit=1`))[0];
  const future = (await rest('GET', `coach_sessions?select=id,starts_at&coach_id=eq.${coach.id}&outcome=is.null&starts_at=gt.${encodeURIComponent(now)}&order=starts_at&limit=1`))[0];
  // A run just after midnight finds no session already over with nothing written up (the seed is dated to the day it is
  // made): then one of the coach's later sessions is moved to three hours ago, as the seed's own earlier ones are.
  if (!past) {
    const spare = (await rest('GET', `coach_sessions?select=id,starts_at&coach_id=eq.${coach.id}&outcome=is.null&starts_at=gt.${encodeURIComponent(now)}&order=starts_at&offset=1&limit=1`))[0];
    await rest('PATCH', `coach_sessions?id=eq.${spare.id}`, { starts_at: new Date(Date.now() - 3 * 3600000).toISOString() });
    past = spare;
  }
  for (const s of [past, future]) await rest('PATCH', `coach_sessions?id=eq.${s.id}`, { place: 'https://zoom.us/j/1234567890' });
  await page.goto(`${APP}/coach/sessions/${past.id}`);
  await settle(page);
  await waitText(page, /What happened|How long/);
  check('a session that has ended has no Join on Zoom', await page.getByRole('link', { name: 'Join on Zoom' }).count() === 0);
  await shot(page, 'b6-ended-session');
  await page.goto(`${APP}/coach/sessions/${future.id}`);
  await settle(page);
  check('one still to come keeps Join on Zoom', await until(async () => (await page.getByRole('link', { name: 'Join on Zoom' }).count()) > 0));
  await shot(page, 'b6-coming-session');

  // ---------------------------------------------------------------- B6: the time audit
  console.log('B6: the time audit in words');
  const { page: client2, ctx } = await pageAs('local-client@example.com');
  const sam = await sessionOf('local-client@example.com');
  const userId = sam?.user?.id;
  const audit = (await rest('POST', 'decisions', { user_id: userId, tool_type: 'stop_doing_audit', title: 'Reclaim my mornings', status: 'complete', draft: false,
    form_data: { items: [{ id: 'a', activity: 'Status meetings', action: 'Delegate', timePerWeek: '2' }, { id: 'b', activity: 'Inbox sorting', action: 'Drop', timePerWeek: '' }], firstAction: 'a' } }))[0];
  await client2.goto(`${APP}/welcome`);
  await settle(client2);
  await client2.evaluate((id) => { window.history.replaceState({ usr: { decisionId: id }, key: 'c2', idx: 0 }, '', '/time-audit/summary'); }, audit.id);
  await client2.reload();
  await settle(client2);
  check('the summary says "2 hours a week"', await waitText(client2, /Status meetings · Delegate · 2 hours a week/), (await textOf(client2)).slice(0, 300));
  words = await textOf(client2);
  check('a blank time says "No time given"', /Inbox sorting · Drop · No time given/.test(words));
  check('never "h/week" or a bare 0', !/h\/week|· 0\b/.test(words));
  check('its label says "Time audit, 2 hours a week to reclaim"', /Time audit, 2 hours a week to reclaim/i.test(words));
  await shot(client2, 'b6-time-audit');
  await ctx.close();
} catch (e) {
  fail += 1;
  console.log(`  FAIL stopped: ${String(e?.message || e).slice(0, 300)}`);
  await shot(page, 'stopped').catch(() => {});
}

await browser.close();
if (errors.length) console.log(`page errors: ${[...new Set(errors)].slice(0, 5).join(' | ')}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
