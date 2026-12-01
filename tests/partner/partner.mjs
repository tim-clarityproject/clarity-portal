// Health Check partners (fix list 2, part B; migration 075), on the local stand-in only (never a hosted project: it
// changes a standing account's role for the run and puts it back).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54910 APP_URL=http://127.0.0.1:5910 \
//     node --import ./tests/scores/register.mjs tests/partner/partner.mjs
//
// 1. The API, straight: signed in as the partner (with the code), every table the app can read answers no row but the
//    partner's own coaches row, and the coach functions give nothing; the owner can't read the partner's guest's answers.
// 2. The browser: the menu holds Health Checks alone; a coach page's address goes back to it; Send makes a link; the
//    list shows it; the guest's welcome says who sent it; a finished, shared Health Check shows its results.
// Prints page words and counts only, never a token, a code or an email.
import { chromium } from 'playwright';
import { dataFromDraft } from '../../src/pages/alignment/alignmentFlow.js';
import { EXAMPLE } from '../../src/health-check/example.js';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = process.env.APP_URL || 'http://127.0.0.1:5910';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('The partner suite runs on the local stand-in only.'); process.exit(2); }
const WHO = 'local-coach-two@example.com';

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${said}` : ''}`); } };

const before = (await sql(`select role from public.coaches where user_id = (select id from auth.users where email = '${WHO}')`))[0]?.role;
if (!before) { console.error('The stand-in has no second coach account.'); process.exit(2); }
// The standing account is an associate coach; it is put back as one even if an earlier run stopped part-way.
const restore = before === 'partner' ? 'coach' : before;
const setRole = (role) => exec(`alter table public.coaches disable trigger coaches_partner_075; update public.coaches set role = '${role}' where user_id = (select id from auth.users where email = '${WHO}'); alter table public.coaches enable trigger coaches_partner_075;`);
await setRole('partner');
const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
try {
  const session = await sessionOf(WHO);
  const anonKey = session.anon_key || process.env.LOCAL_ANON_KEY || '';
  const headers = { Authorization: `Bearer ${session.access_token}`, ...(anonKey ? { apikey: anonKey } : {}), 'Content-Type': 'application/json' };

  // ---------------------------------------------------------------- 1. the API
  const tables = (await sql(`select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind in ('r','v') and has_table_privilege('authenticated', c.oid, 'select') order by 1`)).map((r) => r.relname);
  const stranger = await sessionOf('local-new-client@example.com');
  const strangerHeaders = { ...headers, Authorization: `Bearer ${stranger.access_token}` };
  const more = [];
  for (const t of tables) {
    const [mine, theirs] = await Promise.all([headers, strangerHeaders].map(async (h) => {
      const r = await fetch(`${API}/rest/v1/${t}?select=*&limit=200`, { headers: h });
      const rows = r.ok ? await r.json() : [];
      return Array.isArray(rows) ? rows.length : 0;
    }));
    // Their own coaches row and their own authenticator are theirs (as every coach's); nothing else.
    if (mine > theirs + (['coaches', 'coach_authenticators'].includes(t) ? 1 : 0)) more.push(`${t} (${mine} against ${theirs})`);
  }
  check('the API: no table shows a partner more than a signed-in client', more.length === 0, more.join(', '));
  check('the API: the tables were read', tables.length > 50, String(tables.length));
  for (const fn of ['coach_list', 'coach_client_list']) {
    const r = await fetch(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: '{}' });
    const body = r.ok ? await r.json() : null;
    check(`the API: ${fn} gives a partner nothing`, !r.ok || (Array.isArray(body) && body.length === 0) || body == null, `${r.status}`);
  }
  const lead = await fetch(`${API}/rest/v1/coach_leads`, { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ name: 'Lee' }) });
  check('the API: a partner adds no lead', !lead.ok, String(lead.status));

  // ---------------------------------------------------------------- 2. the browser
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 120)));
  await page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
  await page.locator('h1').first().waitFor();
  check('the browser: Health Checks opens', /health checks/i.test(await page.locator('h1').first().innerText()));
  const menu = (await page.locator('nav a, nav button').allInnerTexts()).map((t) => t.trim()).filter(Boolean);
  check('the browser: the menu holds Health Checks alone', JSON.stringify(menu) === JSON.stringify(['Health Checks', 'Sign out', 'Privacy']), JSON.stringify(menu));
  for (const p of ['/coach/clients', '/coach/finances', '/coach/calendar', '/coach/leads', '/coach/settings']) {
    await page.goto(`${APP}${p}`, { waitUntil: 'networkidle' });
    check(`the browser: ${p} goes back to Health Checks`, new URL(page.url()).pathname === '/coach');
  }
  await page.getByRole('button', { name: 'Send a Health Check' }).click();
  await page.getByLabel('Which organisation is it for?').fill('Harbour Rowing');
  await page.getByLabel('What’s their first name?').fill('Sam');
  await page.getByLabel('What’s their email?').fill('sam.partner-suite@example.invalid');
  await page.getByRole('button', { name: 'Send the Health Check' }).click();
  await page.getByText('Their link', { exact: false }).first().waitFor();
  const link = await page.locator('.ds-address').first().innerText();
  check('the browser: Send makes a link', /\/health-check\/[A-Za-z0-9_-]{40,}$/.test(link.trim()));
  const token = link.trim().split('/').pop();
  await page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
  check('the browser: the list shows it', (await page.locator('main').innerText()).includes('Harbour Rowing'));

  // The guest's welcome says who sent it.
  const guest = await browser.newContext({ viewport: { width: 390, height: 844 } });
  // The Health Check's own page, as Vercel serves it for /health-check/* (vercel.json).
  await guest.route(/\/health-check\/[A-Za-z0-9_-]+$/, async (route) => route.fulfill({ response: await route.fetch({ url: `${APP}/health-check.html` }) }));
  const gp = await guest.newPage();
  await gp.goto(`${APP}/health-check/${token}`, { waitUntil: 'networkidle' });
  const sender = await gp.locator('.hc-out-sender').innerText({ timeout: 15000 }).catch(() => '');
  const first = (await sql(`select display_first_name from public.coaches where user_id = (select id from auth.users where email = '${WHO}')`))[0]?.display_first_name;
  check('the guest: the welcome names who sent it', sender === `${first} sent you this.`, sender);
  await guest.close();

  // Finished and shared: the partner sees the results.
  await exec(`update public.alignment_sessions set status = 'complete', completed_at = now(), shared_with_coach = true, data = '${JSON.stringify(dataFromDraft(EXAMPLE.draft)).replace(/'/g, "''")}'::jsonb where token = '${token}'`);
  await page.goto(`${APP}/coach/health-checks/${encodeURIComponent(token)}`, { waitUntil: 'networkidle' });
  await page.locator('.hc-in--cards').first().waitFor({ timeout: 15000 }).catch(() => {});
  check('the browser: a finished, shared Health Check shows its results', await page.locator('.hc-in--cards').count() > 0);
  // The owner can't read it.
  const owner = await sessionOf('local-coach-owner@example.com');
  const r = await fetch(`${API}/rest/v1/rpc/alignment_coach_answers`, { method: 'POST', headers: { ...headers, Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify({ p_token: token }) });
  const ans = r.ok ? await r.json() : null;
  check('the API: the owner can\'t read the partner\'s guest\'s answers', ans?.error === 'invalid' && !ans?.data);
  check('the browser: no page error', errors.length === 0, errors.join(' | '));
  await exec(`delete from public.alignment_sessions where token = '${token}'`);
  await ctx.close();
} finally {
  await browser.close();
  await setRole(restore);
}
console.log(`Health Check partners: ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
