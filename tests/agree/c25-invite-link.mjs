// B224 (cycle 25; NEXT.md 9 Dec 09:22 item 2; Google Workspace's and Slack's invites): a coach's invite link is checked
// only at Set my password, so opening it, a reload or a mail scanner's check never uses it up, and Send the invite again
// works until a password is set. In the browser, on the LOCAL STAND-IN only; the server's own api/_routes/coach-invite.js
// runs in this process for the page's /api/coach-invite (as c54-invite-coach does), nothing sent. Invented names.
//
//   L1  the owner invites Bríd; her link opens "Welcome, Bríd" with her email filled in, and the account stays unconfirmed
//   L2  the same link opened again (a reload, or a scanner before her) still opens "Welcome, Bríd"
//   L3  the owner's Send the invite again works after those opens ("on its way to … again"), and a new link is kept
//   L4  the new link, opened twice, then a password and the tick: Set my password lets her in, on to the coach portal
//   L5  a used link says Link not working (it's spent only by Set my password)
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/agree/c25-invite-link.mjs   (or run-suites --only c25-invite-link)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54800';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4800').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle25-shots/agree');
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
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `b224-${name}.png`), fullPage: false }).catch(() => {});
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 300)); } return v; };
const bodyText = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ');


const mailsFor = async (email) => (await (await fetch(`${API}/__auth_mail`)).json()).filter((m) => m.to === email && m.kind === 'invite');
const local = (link) => `${APP}${new URL(link).pathname}${new URL(link).search}`;
const confirmed = async (email) => (await sql(`select email_confirmed_at is not null as c from auth.users where email = '${email}'`))?.[0]?.c;

for (const size of SIZES) {
  const width = Number(size);
  const phone = width < 600;
  const stamp = `${Date.now().toString(36)}-${size}`;
  const email = `b224-${stamp}@example.com`;
  const password = 'Harbour-Kestrel-2026!';

  // L1 the owner invites; the link opens without being used.
  const owner = await contextFor(OWNER, { width, phone });
  await owner.page.goto(`${APP}/coach/settings/coaches`);
  await settle(owner.page, 1200);
  await owner.page.getByRole('button', { name: 'Add a coach' }).click();
  await owner.page.getByLabel('Full name').fill('Bríd Ó Fearghail');
  await owner.page.getByLabel('Email').fill(email);
  await owner.page.getByRole('button', { name: 'Send the invite' }).click();
  check(`L1 ${size} the invite is on its way`, await until(async () => (await bodyText(owner.page)).includes(`The invite is on its way to ${email}`)));
  const first = (await mailsFor(email)).pop();
  check(`L1 ${size} the invite email was kept`, Boolean(first?.link));
  const { ctx, page } = await contextFor(null, { width, phone });
  await page.goto(local(first.link));
  await settle(page, 1500);
  await shot(page, `open-1-${size}`);
  const w1 = await bodyText(page);
  check(`L1 ${size} the link opens Welcome, Bríd`, /WELCOME, BRÍD/i.test(w1), w1.slice(0, 200));
  check(`L1 ${size} her email is filled in`, (await page.getByLabel('Email').inputValue().catch(() => '')) === email);
  check(`L1 ${size} opening it uses nothing: the account is still unconfirmed`, (await confirmed(email)) === false);

  // L2 opened again (a reload, or a mail scanner before her).
  await page.reload();
  await settle(page, 1500);
  const w2 = await bodyText(page);
  check(`L2 ${size} opened again, it still opens Welcome, Bríd`, /WELCOME, BRÍD/i.test(w2) && !/link not working/i.test(w2), w2.slice(0, 200));
  check(`L2 ${size} still unconfirmed`, (await confirmed(email)) === false);

  // L3 the owner sends it again after those opens.
  await owner.page.reload();
  await settle(owner.page, 1500);
  const again = owner.page.getByRole('button', { name: `Send the invite again to Bríd Ó Fearghail` }).or(owner.page.getByRole('link', { name: `Send the invite again to Bríd Ó Fearghail` })).first();
  check(`L3 ${size} Send the invite again is offered after the opens`, await again.isVisible().catch(() => false));
  await again.click().catch(() => {});
  const sentAgain = await until(async () => (await bodyText(owner.page)).includes(`The invite is on its way to ${email} again.`));
  await shot(owner.page, `again-${size}`);
  check(`L3 ${size} it goes again`, Boolean(sentAgain), (await bodyText(owner.page)).slice(0, 300));
  const second = (await mailsFor(email)).pop();
  check(`L3 ${size} a new link is kept`, Boolean(second?.link) && second.link !== first.link);
  await owner.ctx.close();

  // L4 the new link, opened twice, then Set my password.
  await page.goto(local(second.link));
  await settle(page, 1200);
  await page.reload();
  await settle(page, 1500);
  check(`L4 ${size} the new link, opened twice, still greets her`, /WELCOME, BRÍD/i.test(await bodyText(page)));
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('checkbox').first().check();
  await shot(page, `filled-${size}`);
  await page.getByRole('button', { name: 'Set my password' }).click();
  const inAt = await until(async () => /\/coach\/sign-in\/set-up/.test(page.url()) && page.url());
  await settle(page, 800);
  await shot(page, `in-${size}`);
  check(`L4 ${size} Set my password lets her in, on to the coach portal's set-up`, Boolean(inAt), page.url());
  check(`L4 ${size} the account is confirmed only now`, (await confirmed(email)) === true);
  await ctx.close();

  // L5 the used link is spent.
  const later = await contextFor(null, { width, phone });
  await later.page.goto(local(second.link));
  await settle(later.page, 1500);
  const w5 = await bodyText(later.page);
  check(`L5 ${size} a used link greets nobody`, !/WELCOME, BRÍD/i.test(w5), w5.slice(0, 200));
  await later.page.getByLabel('Password', { exact: true }).fill(password).catch(() => {});
  await later.page.getByRole('checkbox').first().check().catch(() => {});
  await later.page.getByRole('button', { name: 'Set my password' }).click().catch(() => {});
  const dead = await until(async () => /link not working/i.test(await bodyText(later.page)));
  await shot(later.page, `used-${size}`);
  check(`L5 ${size} pressing Set my password on a used link says Link not working`, Boolean(dead), (await bodyText(later.page)).slice(0, 200));
  await later.ctx.close();
}

check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
