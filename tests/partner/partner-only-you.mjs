// Partners and "Only you" (Thursday 3 Dec, part 3; Tim's 2 Dec decision that a Health Check partner always sees their
// guests' answers), in a browser on the local stand-in only (it changes a standing account's role for the run and puts
// it back, as tests/partner/partner.mjs does):
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54910 APP_URL=http://127.0.0.1:5910 \
//     node --import ./tests/scores/register.mjs tests/partner/partner-only-you.mjs
//
// For a partner's link and an owner's link, at 1280 and 390: the guest opens the outside Health Check with the email
// and code; on a partner's link the eye offers no choice (no panel, no "Only you", no "Edit who can see this") and its
// pop-up says "Your answers go to <first name>, who sent you this link."; an Only you kept on the device from before
// is dropped, never sent; called straight, the database keeps it shared (091); on the owner's link the eye's panel still offers Only you or You and <owner>. The Vite dev
// server has no /api, so /api/alignment-email is answered by the real handler (api/_routes/alignment-email.js) in this
// process, reading the stand-in with its own made-up server key; any send kind answers "not sent", as a preview does.
// Prints page words and counts only, never a token, a code or an email.
import { chromium } from 'playwright';
import { randomBytes } from 'node:crypto';
import { signJwt, ANON_KEY } from '../scale/local-keys.mjs';
import handler from '../../api/_routes/alignment-email.js';
import { designProblems } from '../design/design-rules.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = process.env.APP_URL || 'http://127.0.0.1:5910';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const PARTNER = 'local-coach-two@example.com';
const OWNER = 'local-coach-owner@example.com';
const CODE = 'K7M3QX';

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${said}` : ''}`); } };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

// The real handler, reading the stand-in (never sending: no VERCEL_ENV, so maySend is false).
process.env.SUPABASE_URL = API;
process.env.SUPABASE_ANON_KEY = ANON_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = signJwt({ role: 'service_role', iss: 'supabase', exp: Math.floor(Date.now() / 1000) + 3600 });
delete process.env.VERCEL_ENV;
async function api(route) {
  let status = 200; let body = {};
  const res = { setHeader() {}, status(s) { status = s; return this; }, json(b) { body = b; } };
  let req = {};
  try { req = JSON.parse(route.request().postData() || '{}'); } catch { /* none */ }
  await handler({ method: 'POST', body: req, headers: {} }, res);
  if (process.env.DEBUG_WHO) console.log('  api', req.kind, status, JSON.stringify(body));
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

const userOf = async (email) => (await sql(`select id from auth.users where email = '${email}'`))[0]?.id;
const before = (await sql(`select role from public.coaches where user_id = (select id from auth.users where email = '${PARTNER}')`))[0]?.role;
if (!before) { console.error('The stand-in has no second coach account.'); process.exit(2); }
const restore = before === 'partner' ? 'coach' : before;
const setRole = (role) => exec(`alter table public.coaches disable trigger coaches_partner_075; update public.coaches set role = '${role}' where user_id = (select id from auth.users where email = '${PARTNER}'); alter table public.coaches enable trigger coaches_partner_075;`);
await setRole('partner');
const partnerId = await userOf(PARTNER);
const ownerId = await userOf(OWNER);
const partnerFirst = (await sql(`select display_first_name from public.coaches where user_id = '${partnerId}'`))[0]?.display_first_name;
const ownerFirst = (await sql(`select display_first_name from public.coaches where user_id = '${ownerId}'`))[0]?.display_first_name;
const tokens = [];
async function makeLink({ coachId, coachName, partner }) {
  const token = randomBytes(36).toString('base64url');
  tokens.push(token);
  await exec(`insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, created_by, coach_name, coach_user_id, partner_owned, shared_with_coach)
    values ('${token}', extensions.crypt('${CODE}', extensions.gen_salt('bf')), 'Harbour Rowing', 'guest.only-you@example.invalid', 'suite', '${coachName}', '${coachId}', ${partner}, true)`);
  return token;
}
const sharedOf = async (token) => (await sql(`select shared_with_coach from public.alignment_sessions where token = '${token}'`))[0]?.shared_with_coach;

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
async function open(token, width, { keptOnlyYou = false, theme = 'light' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, colorScheme: theme, deviceScaleFactor: 1 });
  await ctx.route(/\/health-check\/[A-Za-z0-9_-]+$/, async (route) => route.fulfill({ response: await route.fetch({ url: `${APP}/health-check.html` }) }));
  await ctx.route('**/api/alignment-email', api);
  if (keptOnlyYou) await ctx.addInitScript(({ k }) => { try { localStorage.setItem(k, JSON.stringify({ shared: false, sent: false })); } catch { /* none */ } }, { k: `clarity-share:hc:${token}` });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 120)));
  await page.goto(`${APP}/health-check/${token}`, { waitUntil: 'networkidle' });
  const begin = page.getByRole('button', { name: 'Begin the Health Check' });
  if (await begin.isVisible().catch(() => false)) await begin.click();
  await page.getByLabel('Email').fill('guest.only-you@example.invalid');
  await page.getByLabel('Access code').fill(CODE);
  await page.locator('form button[type=submit]').click();
  await page.locator('.ds-guide .ds-guide-question, .ds-guide .ds-guide-title').first().waitFor({ timeout: 15000 });
  await sleep(600);
  return { ctx, page, errors };
}
const eye = (page) => page.locator('.ds-who--eye:visible').last();

try {
  const partnerLink = await makeLink({ coachId: partnerId, coachName: partnerFirst, partner: true });
  const ownerLink = await makeLink({ coachId: ownerId, coachName: ownerFirst, partner: false });
  const PARTNER_LINE = `Your answers go to ${partnerFirst}, who sent you this link.`;

  for (const width of [1280, 390]) {
    // ---- a partner's link
    {
      const tag = `partner's link ${width}`;
      const { ctx, page, errors } = await open(partnerLink, width);
      const label = await eye(page).getAttribute('aria-label');
      check(`${tag}: the eye says the one sentence`, label === PARTNER_LINE, label);
      check(`${tag}: the eye opens no panel`, (await eye(page).getAttribute('aria-haspopup')) == null);
      await eye(page).click();
      await sleep(400);
      const pop = (await page.locator('.ds-infopop-line:visible').allInnerTexts()).join(' | ');
      check(`${tag}: its pop-up says it in words`, pop === PARTNER_LINE, pop);
      check(`${tag}: no Who can see this? panel`, (await page.locator('[role=dialog]:not(.ds-guide):visible').count()) === 0);
      const text = await page.locator('body').innerText();
      check(`${tag}: no "Only you" and no "Edit who can see this" anywhere`, !/Only you/.test(text) && !/Edit who can see this/i.test(text) && !/Edit who can see this/i.test(label || ''));
      check(`${tag}: the answers still go to the partner`, (await sharedOf(partnerLink)) === true);
      check(`${tag}: no page errors`, errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
    // ---- a partner's link with an Only you kept on the device from before (never sent)
    {
      const tag = `partner's link, Only you kept on the device, ${width}`;
      const { ctx, page } = await open(partnerLink, width, { keptOnlyYou: true });
      const label = await eye(page).getAttribute('aria-label');
      check(`${tag}: the eye says the answers go to the partner`, label === PARTNER_LINE, label);
      await sleep(800);
      check(`${tag}: nothing was sent`, (await sharedOf(partnerLink)) === true);
      const kept = await page.evaluate((k) => localStorage.getItem(k), `clarity-share:hc:${partnerLink}`);
      check(`${tag}: the kept Only you is gone`, !kept || JSON.parse(kept).shared === true, kept);
      await ctx.close();
    }
    // ---- the owner's (Tim's) link: as before
    {
      const tag = `owner's link ${width}`;
      const { ctx, page, errors } = await open(ownerLink, width);
      const label = await eye(page).getAttribute('aria-label');
      check(`${tag}: the eye says You and ${ownerFirst}, editable`, label === `You and ${ownerFirst} can see this. Edit who can see this.`, label);
      await eye(page).click();
      const sheet = page.locator('[role=dialog]:not(.ds-guide)').last();
      await sheet.waitFor({ timeout: 5000 });
      await sleep(300);
      const options = await sheet.locator('[role=radio]').allInnerTexts();
      check(`${tag}: the panel offers Only you or You and ${ownerFirst}`, options.join('|') === `Only you|You and ${ownerFirst}`, options.join('|'));
      check(`${tag}: no page errors`, errors.length === 0, errors.join(' | '));
      await ctx.close();
    }
  }

  // ---- the design check on the step with the eye, a partner's link and the owner's, 1280 and 390, light and dark
  for (const width of [1280, 390]) {
    for (const theme of ['light', 'dark']) {
      for (const [kind, token] of [['partner', partnerLink], ['owner', ownerLink]]) {
        const { ctx, page } = await open(token, width, { theme });
        await page.addStyleTag({ content: '* { transition: none !important; animation-duration: 0s !important; }' }).catch(() => {});
        const r = await page.evaluate(designProblems, { phone: width < 600, scale: 1, route: '/health-check' });
        check(`design ${kind}'s link ${width} ${theme}`, r.problems.length === 0, r.problems.slice(0, 4).join(' | '));
        await ctx.close();
      }
    }
  }

  // ---- the database, called straight (what the page no longer sends)
  const anon = { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}`, 'Content-Type': 'application/json' };
  const r = await (await fetch(`${API}/rest/v1/rpc/alignment_set_sharing`, { method: 'POST', headers: anon, body: JSON.stringify({ p_token: partnerLink, p_email: 'guest.only-you@example.invalid', p_code: CODE, p_shared: false }) })).json();
  // 091: the database keeps a partner's link shared, with no new code, whatever the guest's request says.
  check('the database: Only you on a partner\'s link is answered as shared, with no new code', r?.ok === true && r.shared_with_coach === true && r.new_code === false, JSON.stringify({ ok: r?.ok, shared: r?.shared_with_coach, newCode: r?.new_code }));
  check('the database: the row stays shared', (await sharedOf(partnerLink)) === true);
} finally {
  if (tokens.length) await exec(`delete from public.alignment_sessions where token in (${tokens.map((t) => `'${t}'`).join(', ')})`);
  await setRole(restore);
  await browser.close();
}
console.log(`Partners and Only you: ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
