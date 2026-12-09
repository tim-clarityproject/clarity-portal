// C56 (cycle 8, migration 151; sweep slice 2: a coach's saved recovery codes refused on a new device) and C54's bugs,
// walked as people do, in the browser, on the LOCAL STAND-IN only (its real 151 SQL behind PostgREST). Invented names.
//
//   N1  B140: the owner invites a coach (the real api/_routes/coach-invite.js in this process, nothing sent): Settings,
//       Coaches says "Invited <day>, not set up yet" with Send the invite again, which keeps a second invite email.
//   N2  B138, B139: the email's link says "<owner> has added you as a coach." and Set my password goes straight to Set
//       up your authenticator (never the client's Home); FC20: on a phone "Open in my authenticator" (the otpauth
//       address) sits above the QR code, and on a laptop it isn't shown.
//   N3  C56: the codes shown in the first tab are the codes in a second tab, after a reload and after another coach
//       page; nothing is in force until the tick; B159: the same buttons in both tabs.
//   N4  ticked in the SECOND tab; a new device signs in with the FIRST code the first tab showed: it works.
//   N5  Make new codes (another coach, Settings, Sign-in security): Done and Keep my old codes, the same set after a
//       reload; Keep my old codes leaves the old codes in force and says so; Settings, Coaches now says "Set up <day>".
//
// Run once a size (SIZES=1280 or SIZES=390). Pictures go to SHOTS.
//   POSTGREST_BIN=… node tests/scale/stack.mjs --snapshot <seeded> --port <api> &
//   node tests/phase4/serve-build.mjs <dist built for that port> <app> &
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/c56-codes.mjs
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54830';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4830').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle8-shots/c56');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map((s) => s.trim()).filter(Boolean);
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const OWNER = 'local-coach-owner@example.com';
const TWO = 'local-coach-two@example.com';
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();

let pass = 0; let fail = 0;
const check = (name, good, said = '') => {
  if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); }
};

Object.assign(process.env, { VERCEL_ENV: 'production', SUPABASE_URL: API, SUPABASE_ANON_KEY: ANON_KEY, SUPABASE_SERVICE_ROLE_KEY: SERVICE });
const { default: coachInvite } = await import('../../api/_routes/coach-invite.js');
async function runInvite(route) {
  const req = route.request();
  let body = {};
  try { body = JSON.parse(req.postData() || '{}'); } catch { /* empty */ }
  let status = 200; let out = null;
  const res = { status(s) { status = s; return res; }, setHeader() { return res; }, json(b) { out = b; return res; } };
  await coachInvite({ method: req.method(), headers: { ...req.headers(), host: '127.0.0.1' }, body }, res);
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(out ?? {}) });
}

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function contextFor(email, { width, phone }) {
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: 'Europe/London', serviceWorkers: 'block' });
  if (email) {
    const s = await sessionOf(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  await ctx.route('**/api/coach-invite', runInvite);
  const page = await newPage(ctx);
  return { ctx, page };
}
async function newPage(ctx) {
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return page;
}
const settle = (page, ms = 800) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `c56-test-${name}.png`), fullPage: false }).catch(() => {});
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 300)); } return v; };
const bodyText = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ');
const codesOn = async (page) => {
  await page.locator('.si-rc li').first().waitFor({ timeout: 20000 }).catch(() => {});
  return (await page.locator('.si-rc li').allInnerTexts()).map((c) => c.trim());
};
const pathOf = (page) => new URL(page.url()).pathname;
const mails = async (email) => (await (await fetch(`${API}/__auth_mail`)).json()).filter((m) => m.to === email && m.kind === 'invite');
const typeSix = async (page, digits) => {
  const box = page.locator('input[autocomplete="one-time-code"], input[inputmode="numeric"]').first();
  await box.click();
  await page.keyboard.type(digits);
};
const ownerFirst = (await sql("select display_first_name as n from public.coaches where role = 'owner' and active order by created_at limit 1"))?.[0]?.n || '';

for (const size of SIZES) {
  const width = Number(size);
  const phone = width < 600;
  const stamp = `${Date.now().toString(36)}-${size}`;
  const email = `c56-${stamp}@example.com`;
  const password = 'Harbour-Kestrels-2026!';
  const first = 'Tavita';

  // N1 the owner invites, sees "Invited …, not set up yet", and sends it again.
  const own = await contextFor(OWNER, { width, phone });
  await own.page.goto(`${APP}/coach/settings/coaches`);
  await settle(own.page, 1200);
  await own.page.getByRole('button', { name: 'Add a coach' }).click();
  await own.page.getByLabel('Full name').fill(`${first} Rønning-Achterberg`);
  const called = await until(async () => (await bodyText(own.page)).includes(`Emails will greet them as ${first}.`));
  await shot(own.page, `full-name-${size}`);
  check(`N1 ${size} FC14: one Full name box; the first name is its first word, said under it`, called && (await own.page.getByLabel('First name', { exact: true }).count()) === 0);
  await own.page.getByLabel('Email').fill(email);
  await own.page.getByRole('button', { name: 'Send the invite' }).click();
  await until(async () => (await bodyText(own.page)).includes(`The invite is on its way to ${email}`));
  const pending = await until(async () => { const t = (await own.page.locator('.cc-setrow').filter({ hasText: `${first} Rønning-Achterberg` }).first().innerText().catch(() => '')).replace(/\s+/g, ' '); return /invited [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}, not set up yet/.test(t) && t; });
  check(`N1 ${size} B140: the row says "invited <day>, not set up yet"`, Boolean(pending), (await bodyText(own.page)).slice(0, 400));
  const again = own.page.getByRole('button', { name: `Send the invite again to ${first} Rønning-Achterberg` });
  check(`N1 ${size} B140: Send the invite again while pending`, await again.isVisible().catch(() => false));
  await shot(own.page, `invited-${size}`);
  await again.click().catch(() => {});
  const two = await until(async () => (await mails(email)).length >= 2);
  check(`N1 ${size} B140: a second invite email is kept (nothing sent)`, Boolean(two), JSON.stringify((await mails(email)).length));

  // N2 the invite opens on the coach's own device.
  const mail = (await mails(email)).pop();
  const link = mail ? `${APP}${new URL(mail.link).pathname}${new URL(mail.link).search}` : `${APP}/auth/invite`;
  const { ctx, page: a } = await contextFor(null, { width, phone });
  await a.goto(link);
  await settle(a, 1500);
  const welcome = await until(async () => { const t = await bodyText(a); return /has added you as a coach|set up your account/.test(t) && t; });
  await shot(a, `invite-${size}`);
  check(`N2 ${size} B138: "${ownerFirst} has added you as a coach."`, String(welcome).includes(`${ownerFirst} has added you as a coach.`) && !/Your coach has set up/.test(String(welcome)), String(welcome).slice(0, 200));
  await a.getByLabel('Password', { exact: true }).fill(password);
  await a.getByRole('checkbox').first().check();
  await a.getByRole('button', { name: 'Set my password' }).click();
  await until(async () => /\/coach\/sign-in\/set-up/.test(a.url()));
  check(`N2 ${size} B139: Set my password goes straight to Set up your authenticator`, /\/coach\/sign-in\/set-up/.test(a.url()), a.url());
  await settle(a, 800);
  const open = a.locator('a.si-otp-open');
  const href = await open.getAttribute('href').catch(() => '');
  const shown = await open.isVisible().catch(() => false);
  const above = await a.evaluate(() => {
    const l = document.querySelector('.si-otp-open'); const q = document.querySelector('.si-qr');
    return Boolean(l && q && (l.compareDocumentPosition(q) & Node.DOCUMENT_POSITION_FOLLOWING));
  });
  check(`N2 ${size} FC20: "Open in my authenticator" ${phone ? 'shows above the QR code' : 'is for a phone only'}, the otpauth address`, /^otpauth:\/\/totp\//.test(href || '') && above && shown === phone, `${href?.slice(0, 30)} shown ${shown}`);
  await shot(a, `set-up-${size}`);
  await typeSix(a, '246810');
  await a.getByRole('button', { name: 'Turn it on' }).click().catch(() => {});
  await until(async () => /recovery-codes/.test(a.url()));

  // N3 the same set everywhere.
  const firstSet = await codesOn(a);
  await shot(a, `codes-tab1-${size}`);
  check(`N3 ${size} ten codes shown`, firstSet.length === 10, firstSet.join(' '));
  const b = await newPage(ctx);
  await b.goto(`${APP}/coach`);
  await until(async () => /recovery-codes/.test(b.url()));
  const tab2 = await codesOn(b);
  await shot(b, `codes-tab2-${size}`);
  check(`N3 ${size} a second tab shows the SAME codes`, tab2.join() === firstSet.join(), tab2.join(' '));
  const buttons = async (p) => [await p.getByRole('button', { name: 'Open the coach portal' }).count(), await p.getByRole('link', { name: 'Back' }).count(), await p.getByRole('button', { name: 'Done' }).count()].join('/');
  check(`N3 ${size} B159: the same buttons in both tabs`, (await buttons(a)) === (await buttons(b)) && (await buttons(a)) === '1/1/0', `${await buttons(a)} vs ${await buttons(b)}`);
  await a.reload();
  const reloaded = await codesOn(a);
  check(`N3 ${size} a reload shows the same codes`, reloaded.join() === firstSet.join(), reloaded.join(' '));
  await a.goto(`${APP}/coach/clients`);
  await until(async () => /recovery-codes/.test(a.url()));
  const otherPage = await codesOn(a);
  check(`N3 ${size} another coach page shows the same codes`, otherPage.join() === firstSet.join(), otherPage.join(' '));
  // NEXT.md 9 Dec 02:22 §3 (C56's lasting test): a dropped tab and the app's own update reload keep the same set.
  await a.close();
  const c = await newPage(ctx);
  await c.goto(`${APP}/coach`);
  await until(async () => /recovery-codes/.test(c.url()));
  const afterDrop = await codesOn(c);
  check(`N3 ${size} a dropped tab, then a new one: the same codes`, afterDrop.join() === firstSet.join(), afterDrop.join(' '));
  // The app's update reload (src/lib/appUpdate.js): a newer version.json, then the tab out of sight for a minute, and the
  // app reloads itself into the new version (no service worker in this context, so it is the plain reload).
  await c.route('**/version.json*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'c56-next-version' }) }));
  await c.reload();
  await codesOn(c);
  await c.evaluate(() => { window.__c56Before = true; });
  const reloadedByUpdate = c.waitForEvent('load', { timeout: 90000 }).then(() => true, () => false);
  await c.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const updated = await reloadedByUpdate;
  const afterUpdate = await codesOn(c);
  const fresh = await c.evaluate(() => !window.__c56Before).catch(() => false);
  check(`N3 ${size} the app's update reload: the same codes`, updated && fresh && afterUpdate.join() === firstSet.join(), `${updated}/${fresh} ${afterUpdate.join(' ')}`);
  await c.close();
  const db = (await sql(`select (select count(*) from public.coach_recovery_pending p join public.coaches c on c.user_id = p.user_id where c.email = '${email}')::int as waiting, (select count(*) from public.coach_recovery_codes r join public.coaches c on c.user_id = r.user_id where c.email = '${email}')::int as in_force`))?.[0];
  check(`N3 ${size} one set waits; none in force until the tick`, db?.waiting === 1 && db?.in_force === 0, JSON.stringify(db));

  // N4 ticked in the second tab, then the first set's first code on a new device.
  await b.getByRole('checkbox').first().check();
  await b.getByRole('button', { name: 'Open the coach portal' }).click();
  await until(async () => pathOf(b) === '/coach');
  check(`N4 ${size} ticked in the second tab: into the coach portal`, pathOf(b) === '/coach', b.url());
  await ctx.close();
  const nd = await contextFor(null, { width, phone });
  await nd.page.goto(`${APP}/coach/sign-in`);
  await settle(nd.page, 1000);
  await nd.page.getByLabel('Email').fill(email);
  await nd.page.getByLabel('Password', { exact: true }).fill(password);
  await nd.page.getByRole('button', { name: /^Sign in/ }).first().click();
  await until(async () => /\/coach\/sign-in\/code/.test(nd.page.url()));
  await nd.page.getByRole('link', { name: 'Lost your authenticator app?' }).click();
  await nd.page.getByLabel('Recovery code').fill(firstSet[0]);
  await nd.page.getByRole('button', { name: 'Sign in' }).click();
  await until(async () => /\/coach\/sign-in\/in$/.test(nd.page.url()));
  await settle(nd.page, 600);
  await shot(nd.page, `new-device-in-${size}`);
  check(`N4 ${size} a new device: the FIRST code the first tab showed gets the coach in`, /\/coach\/sign-in\/in$/.test(nd.page.url()) && /9 left/.test(await bodyText(nd.page)), `${nd.page.url()} ${(await bodyText(nd.page)).slice(0, 160)}`);
  await nd.ctx.close();

  // N5 Make new codes, then Keep my old codes (another coach, at aal2).
  const before = (await sql(`select string_agg(distinct r.set_id::text, ',') as s, count(*) filter (where r.used_at is null)::int as n from public.coach_recovery_codes r join public.coaches c on c.user_id = r.user_id where c.email = '${TWO}'`))?.[0];
  const t = await contextFor(TWO, { width, phone });
  await t.page.goto(`${APP}/coach/settings/sign-in-security`);
  await settle(t.page, 1200);
  await t.page.getByRole('button', { name: 'Make new codes' }).click();
  await typeSix(t.page, '135791');
  await t.page.getByRole('button', { name: /Carry on/ }).click().catch(() => {});
  await until(async () => /recovery-codes/.test(t.page.url()));
  const newSet = await codesOn(t.page);
  await shot(t.page, `make-new-${size}`);
  check(`N5 ${size} after Make new codes: Done, and Keep my old codes, no Back`, (await t.page.getByRole('button', { name: 'Done' }).count()) === 1 && (await t.page.getByRole('button', { name: 'Keep my old codes' }).count()) === 1 && (await t.page.getByRole('link', { name: 'Back' }).count()) === 0);
  await t.page.reload();
  const newAgain = await codesOn(t.page);
  check(`N5 ${size} the same new set after a reload, with the same buttons`, newSet.length === 10 && newAgain.join() === newSet.join() && (await t.page.getByRole('button', { name: 'Keep my old codes' }).count()) === 1, newAgain.join(' '));
  await t.page.getByRole('button', { name: 'Keep my old codes' }).click();
  await until(async () => /sign-in-security$/.test(t.page.url()));
  const kept = await until(async () => (await bodyText(t.page)).includes('Your old recovery codes still work.'));
  await shot(t.page, `kept-${size}`);
  const after = (await sql(`select string_agg(distinct r.set_id::text, ',') as s, count(*) filter (where r.used_at is null)::int as n, (select count(*) from public.coach_recovery_pending p join public.coaches c2 on c2.user_id = p.user_id where c2.email = '${TWO}')::int as waiting from public.coach_recovery_codes r join public.coaches c on c.user_id = r.user_id where c.email = '${TWO}'`))?.[0];
  check(`N5 ${size} Keep my old codes: the old set still in force, nothing waiting, and it says so`, kept && after?.s === before?.s && after?.n === before?.n && after?.waiting === 0, `${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
  await t.ctx.close();

  // B140 again: set up now.
  await own.page.reload();
  const rowOf = () => own.page.locator('.cc-setrow').filter({ hasText: `${first} Rønning-Achterberg` }).first();
  const setUp = await until(async () => { const t2 = (await rowOf().innerText().catch(() => '')).replace(/\s+/g, ' '); return /set up [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}/.test(t2) && !/invited/.test(t2) && t2; });
  check(`N5 ${size} B140: the owner's row now says "Set up <day>", with no Send the invite again`, Boolean(setUp) && (await own.page.getByRole('button', { name: `Send the invite again to ${first} Rønning-Achterberg` }).count()) === 0);
  await shot(own.page, `set-up-row-${size}`);
  await own.ctx.close();
}

check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
