// C54 (cycle 7, h10): the owner invites an associate coach and the coach gets all the way in, as Google Workspace's
// "Add a user" does: the invite, the email's link, a password, the authenticator, the recovery codes, the coach portal.
// In the browser, on the LOCAL STAND-IN only. The server's own api/_routes/coach-invite.js runs in this process for
// the page's /api/coach-invite (as Vercel would, VERCEL_ENV production), against the stand-in's sign-in service,
// which keeps the invite email (GET /__auth_mail) and sends nothing. Invented names.
//
//   I1  Settings › Coaches › Add a coach: first name, full name, email, Send the invite: "The invite is on its way to …",
//       the coach listed, a coaches row (an associate, switched on) and an invited person in auth.users.
//   I2  The kept email's link opens "Welcome, <first name>", the email filled in; a password and the tick set it.
//   I3  From there the coach reaches the coach portal: the authenticator set up (six digits), the recovery codes
//       saved, then the coach portal's Today, with 053's "on" record kept.
//   I4  Signed out, the coach signs in again at the coaches' sign-in with their own password and a code.
//
// Run once a size (SIZES=1280 or SIZES=390; both by default). Pictures go to SHOTS.
//   POSTGREST_BIN=… node tests/scale/stack.mjs --snapshot <seeded> --port <api> &
//   node tests/phase4/serve-build.mjs <dist built for that port> <app> &
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/c54-invite-coach.mjs
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54800';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4800').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle7-shots/h10');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map((s) => s.trim()).filter(Boolean);
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const OWNER = 'local-coach-owner@example.com';
const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();

let pass = 0; let fail = 0;
const check = (name, good, said = '') => {
  if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); }
};

// The server's route, in this process: only the stand-in is reached (its URL and keys), and its emails are kept there.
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
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: 'Europe/London' });
  if (email) {
    const s = await sessionOf(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await page.route('**/api/coach-invite', runInvite);
  return { ctx, page };
}
const settle = (page, ms = 800) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `c54-test-${name}.png`), fullPage: false }).catch(() => {});
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 300)); } return v; };
const bodyText = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ');

for (const size of SIZES) {
  const width = Number(size);
  const phone = width < 600;
  const stamp = `${Date.now().toString(36)}-${size}`;
  const email = `c54-${stamp}@example.com`;
  const password = 'Fjord-Lanterns-2026!';

  // I1 the owner sends the invite.
  {
    const { ctx, page } = await contextFor(OWNER, { width, phone });
    await page.goto(`${APP}/coach/settings/coaches`);
    await settle(page, 1200);
    await page.getByRole('button', { name: 'Add a coach' }).click();
    // FC14 (cycle 8): one Full name box; the first name is its first word.
    await page.getByLabel('Full name').fill('Saoirse Achterberg-Nwosu');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Send the invite' }).click();
    const said = await until(async () => (await bodyText(page)).includes(`The invite is on its way to ${email}`));
    await shot(page, `sent-${size}`);
    check(`I1 ${size} the page says the invite is on its way`, said);
    const row = await until(async () => { const r = await sql(`select c.role, c.full_name, c.active, u.invited_at is not null as invited from public.coaches c join auth.users u on u.id = c.user_id where c.email = '${email}'`); return Array.isArray(r) && r[0]; });
    check(`I1 ${size} an associate coach, switched on, invited`, row && row.role === 'coach' && row.active === true && row.invited === true && row.full_name === 'Saoirse Achterberg-Nwosu', JSON.stringify(row));
    check(`I1 ${size} the coach is listed in Coaches`, await page.getByText('Saoirse Achterberg-Nwosu').first().isVisible().catch(() => false));
    await ctx.close();
  }

  // I2 the coach opens the kept email's link on their own device.
  const mail = (await (await fetch(`${API}/__auth_mail`)).json()).filter((m) => m.to === email && m.kind === 'invite').pop();
  check(`I2 ${size} the invite email was kept with its link`, Boolean(mail?.link), JSON.stringify(mail));
  const link = mail ? `${APP}${new URL(mail.link).pathname}${new URL(mail.link).search}` : `${APP}/auth/invite`;
  const { ctx, page } = await contextFor(null, { width, phone });
  await page.goto(link);
  await settle(page, 1500);
  const welcome = await bodyText(page);
  await shot(page, `invite-${size}`);
  check(`I2 ${size} the link opens Welcome with their first name`, /WELCOME, SAOIRSE/i.test(welcome), welcome.slice(0, 200));
  check(`I2 ${size} B138: it says the owner added them as a coach`, /has added you as a coach\./.test(welcome) && !/Your coach has set up/.test(welcome), welcome.slice(0, 200));
  check(`I2 ${size} their email is filled in`, (await page.getByLabel('Email').inputValue().catch(() => '')) === email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('checkbox').first().check();
  await page.getByRole('button', { name: 'Set my password' }).click();
  const inAt = await until(async () => !/\/auth\/invite/.test(page.url()) && page.url());
  check(`I2 ${size} Set my password lets them in`, Boolean(inAt), page.url());

  // I3 on to the coach portal: the authenticator, the codes, Today.
  await settle(page, 1200);
  // B139 (cycle 8): an invited coach goes straight on to the coach portal's stops, never the client's Home.
  check(`I3 ${size} Set my password goes straight on to the coach portal's set-up`, /\/coach\/sign-in\/set-up/.test(page.url()), page.url());
  if (!/\/coach/.test(page.url())) {
    // From their own Home the menu's "Coach portal" (follow-up 14's switch); on a phone the crosshair opens the menu.
    if (phone) await page.getByRole('button', { name: /menu/i }).first().click().catch(() => {});
    const toCoach = page.getByRole('link', { name: /Coach portal/i }).first();
    check(`I3 ${size} their Home offers the coach portal`, await toCoach.isVisible().catch(() => false));
    await toCoach.click().catch(() => page.goto(`${APP}/coach`));
  }
  await until(async () => /\/coach\/sign-in\/set-up/.test(page.url()));
  check(`I3 ${size} the coach portal asks them to set up the authenticator`, /\/coach\/sign-in\/set-up/.test(page.url()), page.url());
  await settle(page, 800);
  await shot(page, `set-up-${size}`);
  const digits = page.locator('input[autocomplete="one-time-code"], input[inputmode="numeric"]').first();
  await digits.click();
  await page.keyboard.type('246810');
  await page.getByRole('button', { name: 'Turn it on' }).click().catch(() => {});
  await until(async () => /recovery-codes/.test(page.url()));
  check(`I3 ${size} six digits turn it on and show the recovery codes`, /recovery-codes/.test(page.url()), page.url());
  const on = await sql(`select count(*)::int as n from public.coach_authenticators a join public.coaches c on c.user_id = a.user_id where c.email = '${email}'`);
  check(`I3 ${size} 053's on record is kept`, on?.[0]?.n === 1, JSON.stringify(on));
  await page.getByRole('checkbox').first().check();
  await page.getByRole('button', { name: /Open the coach portal|Done/ }).first().click();
  await until(async () => /\/coach\/?$/.test(new URL(page.url()).pathname));
  await settle(page, 1200);
  await shot(page, `today-${size}`);
  const today = await bodyText(page);
  check(`I3 ${size} they land on the coach portal's Today`, /\/coach\/?$/.test(new URL(page.url()).pathname) && /TODAY/i.test(today), page.url());
  check(`I3 ${size} an associate sees no Finances or Leads in their menu`, !/\bFinances\b/.test(today) && !/\bLeads\b/.test(today), today.slice(0, 300));
  await ctx.close();

  // I4 back another day: the coaches' sign-in with their own password, then a code.
  {
    const { ctx: c2, page: p2 } = await contextFor(null, { width, phone });
    await p2.goto(`${APP}/coach/sign-in`);
    await settle(p2, 1000);
    await p2.getByLabel('Email').fill(email);
    await p2.getByLabel('Password', { exact: true }).fill(password);
    await p2.getByRole('button', { name: /^Sign in/ }).first().click();
    await until(async () => /\/coach\/sign-in\/code/.test(p2.url()));
    check(`I4 ${size} their own password asks for the code`, /\/coach\/sign-in\/code/.test(p2.url()), p2.url());
    const box = p2.locator('input[autocomplete="one-time-code"], input[inputmode="numeric"]').first();
    await box.click();
    await p2.keyboard.type('135791');
    await p2.getByRole('button', { name: /^(Sign in|Carry on|Continue)/ }).first().click().catch(() => {});
    await until(async () => /\/coach\/?$/.test(new URL(p2.url()).pathname));
    check(`I4 ${size} the code lets them into the coach portal`, /\/coach\/?$/.test(new URL(p2.url()).pathname), p2.url());
    await c2.close();
  }
}

check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
