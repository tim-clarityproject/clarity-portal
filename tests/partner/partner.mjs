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
import { worksUntilLine } from '../../src/pages/coach/partnerLines.js';
import { mkdirSync } from 'node:fs';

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
// 092: a partner works once they've signed the current partner agreement, so this partner signs it (invented details,
// kept: a signed record is never deleted, and the row is theirs again on the next run).
await exec(`do $s$ begin if to_regclass('public.partner_agreement_signatures') is null then return; end if;
  insert into public.partner_details (coach_id, party_name, registered_address, signer_name, signer_role)
    select c.id, 'Collins Example Ltd', '3 Example Lane, Exampletown, EX3 3CC', 'Maya Collins', 'Director' from public.coaches c
     where c.user_id = (select id from auth.users where email = '${WHO}') on conflict (coach_id) do nothing;
  insert into public.partner_agreement_signatures (coach_id, user_id, version, party_name, registered_address, signer_name, signer_role,
      signed_name, signed_text, text_sha256, published_at, signed_for)
    select d.coach_id, c.user_id, v.version, d.party_name, d.registered_address, d.signer_name, d.signer_role, d.signer_name,
           public._partner_agreement_fill(v.body, d), public._partner_sha256(public._partner_agreement_fill(v.body, d)), v.published_at, v.signed_for
      from public.partner_details d join public.coaches c on c.id = d.coach_id
      cross join (select * from public.partner_agreement_versions order by version desc limit 1) v
     where c.user_id = (select id from auth.users where email = '${WHO}')
    on conflict (coach_id, version) do nothing; end $s$;`);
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
  // FP3 (7 Dec): a partner's pages ask for nothing a partner is refused (coach_first_screen_lean answered 403 on every
  // visit, and 100's error log would fill with them). Every 4xx the browser gets from the database, counted by name.
  const refused = [];
  ctx.on('response', (r) => { if (r.status() >= 400 && r.status() < 500 && /\/(rest|auth)\/v1\//.test(r.url())) refused.push(`${r.status()} ${r.url().split(/\/(?:rest|auth)\/v1\//)[1].split('?')[0]}`); });
  await page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
  await page.locator('h1').first().waitFor();
  check('the browser: Health Checks opens', /health checks/i.test(await page.locator('h1').first().innerText()));
  const menu = (await page.locator('nav a, nav button').allInnerTexts()).map((t) => t.trim()).filter(Boolean);
  // Settings holds My partner agreement since 092.
  check('the browser: the menu holds Health Checks, My own portal and Settings', JSON.stringify(menu) === JSON.stringify(['Health Checks', 'My own portal', 'Settings', 'Sign out', 'Privacy']), JSON.stringify(menu));
  for (const p of ['/coach/clients', '/coach/finances', '/coach/calendar', '/coach/leads', '/coach/business']) {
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
  // NEXT.md 9 Dec 20:22, answer 8: "Sent today, not started yet." (replacing C5-10's "Link made today"), never the old words.
  const harbourRow = () => page.locator('main').locator('button, a, [role="button"]', { hasText: 'Harbour Rowing' }).first().innerText().catch(() => '');
  const rowWords = await harbourRow();
  // NEXT.md 10 Dec 00:22, answer 5: a link not emailed wasn't sent: "Link copied today, not started yet."
  check('the browser: a new link reads "Link copied today, not started yet." and never "Link made today"', rowWords.includes('Link copied today, not started yet.') && !(await page.locator('main').innerText()).includes('Link made today'), rowWords);
  await exec(`update public.alignment_sessions set link_emailed_at = now() where token = '${token}'`);
  await page.reload({ waitUntil: 'networkidle' });
  const emailedWords = await harbourRow();
  check('the browser: once the server marks it emailed (132), it reads "Sent today"', emailedWords.includes('Sent today, not started yet.'), emailedWords);

  // NEXT.md 9 Dec 20:22, answer 7 (B244's change): a link sent 40 days ago that was waiting when 169 ran (its
  // link_works_from set to that day, here yesterday) still works: 30 days from 169's day, on the list, at 1280 and 390,
  // and for the guest (the welcome below still names the sender, which an ended link never does).
  await exec(`update public.alignment_sessions set link_emailed_at = now() - interval '40 days', link_works_from = now() - interval '1 day' where token = '${token}'`);
  const graceRow = (await sql(`select status, created_at, link_emailed_at as emailed_at, link_works_from as works_from from public.alignment_sessions where token = '${token}'`))[0];
  const wantUntil = worksUntilLine({ ...graceRow, status: 'invited' });
  const shots = process.env.SHOTS || null;
  if (shots) mkdirSync(shots, { recursive: true });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: width < 769 ? 844 : 900 });
    await page.reload({ waitUntil: 'networkidle' });
    const words = await harbourRow();
    check(`answer 7 (${width}): a link sent 40 days ago, waiting when 169 ran, still works for 30 days from that day`, /^Works until /.test(wantUntil || '') && words.includes(wantUntil) && !words.includes('This link has ended'), `${words} | want ${wantUntil}`);
    if (shots) await page.screenshot({ path: `${shots}/partner-b244-grace-${width}.png` }).catch(() => null);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  const graceEnded = (await sql(`select public.alignment_link_ended('${token}') as r`))[0]?.r;
  check('answer 7: the server agrees the link has not ended', graceEnded && graceEnded.ended === false, JSON.stringify(graceEnded));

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

  // ---------------------------------------------------------------- 2b. their own pages (the Friday pack, part 1)
  // A partner may open their own Home and My Account: only their own data, never a coach's, a client's or anyone else's.
  const names = (await sql(`select distinct name from public.client_profiles where coalesce(name, '') <> '' union select distinct display_first_name from public.coaches where user_id <> (select id from auth.users where email = '${WHO}') and coalesce(display_first_name, '') <> ''`))
    .map((r) => r.name || r.display_first_name).filter((n) => n && n.length > 2);
  const own = await ctx.newPage();
  const ownErrors = []; own.on('pageerror', (e) => ownErrors.push(String(e.message).slice(0, 120)));
  const coachAsks = []; own.on('request', (r) => { if (/\/rest\/v1\/(rpc\/(coach_|my_coach|is_coach|partner_)|coach_|client_profiles|coaches\b)/.test(r.url())) coachAsks.push(r.url().split('/rest/v1/')[1].split('?')[0]); });
  for (const p of ['/welcome', '/my-account', '/my-account?tab=coaching', '/my-account?tab=settings']) {
    await own.goto(`${APP}${p}`, { waitUntil: 'networkidle' });
    await own.locator('h1').first().waitFor({ timeout: 20000 }).catch(() => {});
    const text = (await own.locator('body').innerText()).replace(/\s+/g, ' ');
    const seen = names.filter((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text));
    check(`their own pages: ${p} opens and names nobody else`, (await own.locator('h1').count()) > 0 && seen.length === 0, seen.slice(0, 5).join(', '));
    check(`their own pages: ${p} stays where it is`, new URL(own.url()).pathname === p.split('?')[0], own.url());
  }
  // No Coaching tab, and no line about coaching: a partner has no coach (the UI tester).
  await own.goto(`${APP}/my-account?tab=coaching`, { waitUntil: 'networkidle' });
  await own.locator('h1').first().waitFor({ timeout: 20000 }).catch(() => {});
  const tabsShown = (await own.locator('[role="tab"]').allInnerTexts()).map((t) => t.trim());
  const pageText = (await own.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ');
  check('their own pages: My Account has no Coaching tab and says nothing of a coach', tabsShown.length > 0 && !tabsShown.includes('Coaching') && !/your coach|coaching agreement/i.test(pageText), `${tabsShown.join(', ')} | ${pageText.slice(0, 160)}`);
  check('their own pages: no page error', ownErrors.length === 0, ownErrors.join(' | '));
  // What the client side asked that a coach's would (each answers a partner nothing: section 1 proves it table by table).
  console.log(`  their own pages asked: ${[...new Set(coachAsks)].sort().join(', ') || 'nothing of the coach side'}`);
  await own.close();

  check('FP3: a partner\'s pages make no refused request (no 4xx from the database)', refused.length === 0, [...new Set(refused)].join(', '));
  ctx.removeAllListeners('response');

  // ---------------------------------------------------------------- 3. switched off (076; the Friday pack, part 1)
  // Two more links: one the guest starts, one nobody starts; then the owner switches the partner off.
  const make = async (label, email) => (await fetch(`${API}/rest/v1/rpc/partner_hc_create`, { method: 'POST', headers, body: JSON.stringify({ p_label: label, p_email: email }) })).json();
  const fresh = await make('Calder Wolfe', 'fresh.partner-suite@example.invalid');
  const later = await make('Tessaline', 'later.partner-suite@example.invalid');
  const started = await make('Harbour Rowing Two', 'started.partner-suite@example.invalid');
  check('the API: the partner makes three more links', [fresh, later, started].every((l) => typeof l?.token === 'string' && l.token.length >= 40));
  await exec(`update public.alignment_sessions set status = 'in_progress', data = '${JSON.stringify(dataFromDraft(EXAMPLE.draft)).replace(/'/g, "''")}'::jsonb where token = '${started.token}'`);
  const offGuest = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await offGuest.route(/\/health-check\/[A-Za-z0-9_-]+$/, async (route) => route.fulfill({ response: await route.fetch({ url: `${APP}/health-check.html` }) }));
  const op = await offGuest.newPage();
  op.on('pageerror', (e) => errors.push(String(e.message).slice(0, 120)));
  // The later guest has the welcome open before the switch, and types their details after it.
  await op.goto(`${APP}/health-check/${later.token}`, { waitUntil: 'networkidle' });
  await op.locator('.hc-out-sender').waitFor({ timeout: 15000 }).catch(() => {});
  check('the guest: before the switch, the welcome names the partner', await op.locator('.hc-out-sender').count() === 1);
  const switchedOff = await exec(`update public.coaches set active = false where user_id = (select id from auth.users where email = '${WHO}')`);
  check('switching the partner off', switchedOff.ok === true, JSON.stringify(switchedOff));
  try {
    await op.getByRole('button', { name: 'Begin the Health Check' }).click();
    await op.getByLabel('Email').fill('later.partner-suite@example.invalid');
    await op.getByLabel('Access code').fill(later.access_code);
    // B314 (cycle 28): a whole code opens it by itself, as guest links do; press Start only if it's still there.
    await op.waitForTimeout(800);
    const start = op.getByRole('button', { name: 'Start the Health Check' });
    if (await start.count()) await start.click({ timeout: 3000 }).catch(() => {});
    await op.locator('.hc-out-ended').waitFor({ timeout: 15000 }).catch(() => {});
    const saidLater = (await op.locator('.hc-out-ended').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    check('the guest: details typed after the switch reach the run-out page', saidLater.toLowerCase() === `this link has ended ask ${first} for a new one.`.toLowerCase(), saidLater);
    // A fresh visit to a link nobody started: the run-out page straight away, naming the partner, nothing to type.
    await op.goto(`${APP}/health-check/${fresh.token}`, { waitUntil: 'networkidle' });
    await op.locator('.hc-out-ended').waitFor({ timeout: 15000 }).catch(() => {});
    const said = (await op.locator('.hc-out-ended').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    check('the guest: an unstarted link has ended, with the partner\'s first name', said.toLowerCase() === `this link has ended ask ${first} for a new one.`.toLowerCase(), said);
    check('the guest: nothing to type and no sender line on it', await op.locator('input').count() === 0 && await op.locator('.hc-out-sender').count() === 0);
    check('the guest: its heading is the page\'s one h1', await op.locator('h1').count() === 1);
    // The started guest carries on.
    await op.goto(`${APP}/health-check/${started.token}`, { waitUntil: 'networkidle' });
    await op.locator('.hc-out-sender, .hc-out-ended').first().waitFor({ timeout: 15000 }).catch(() => {});
    check('the guest: a started link still opens, naming the partner', await op.locator('.hc-out-ended').count() === 0 && await op.locator('.hc-out-sender').count() === 1);
    const ak = anonKey || (await import('../scale/local-keys.mjs')).ANON_KEY; // never printed
    const anon = { apikey: ak, Authorization: `Bearer ${ak}`, 'Content-Type': 'application/json' };
    const opened = await (await fetch(`${API}/rest/v1/rpc/alignment_open`, { method: 'POST', headers: anon, body: JSON.stringify({ p_token: started.token, p_email: 'started.partner-suite@example.invalid', p_code: started.access_code }) })).json();
    check('the API: the started guest opens their answers', opened?.ok === true && !!opened?.data);
    const saved = await (await fetch(`${API}/rest/v1/rpc/alignment_save`, { method: 'POST', headers: anon, body: JSON.stringify({ p_token: started.token, p_email: 'started.partner-suite@example.invalid', p_code: started.access_code, p_data: opened.data, p_current_step: null, p_expected_version: opened.version, p_complete: true }) })).json();
    check('the API: ... and finishes', saved?.status === 'complete', JSON.stringify(saved).slice(0, 120));
    // Switched off, their own My Account still has no Coaching tab (the functionality tester).
    const offOwn = await ctx.newPage();
    await offOwn.goto(`${APP}/my-account?tab=coaching`, { waitUntil: 'networkidle' });
    await offOwn.locator('[role="tab"]').first().waitFor({ timeout: 20000 }).catch(() => {});
    await offOwn.waitForTimeout(800);
    const offTabs = (await offOwn.locator('[role="tab"]').allInnerTexts()).map((t) => t.trim());
    check('their own pages, switched off: still no Coaching tab', offTabs.length > 0 && !offTabs.includes('Coaching'), offTabs.join(', '));
    await offOwn.close();
  } finally {
    await exec(`update public.coaches set active = true where user_id = (select id from auth.users where email = '${WHO}')`);
  }
  // Switched back on, the unstarted link works again.
  await op.goto(`${APP}/health-check/${fresh.token}`, { waitUntil: 'networkidle' });
  await op.locator('.hc-out-sender').waitFor({ timeout: 15000 }).catch(() => {});
  check('the guest: switched back on, the link works again', await op.locator('.hc-out-ended').count() === 0 && await op.locator('.hc-out-sender').count() === 1);
  await offGuest.close();
  await exec(`delete from public.alignment_sessions where token in ('${fresh.token}', '${later.token}', '${started.token}')`);

  check('the browser: no page error', errors.length === 0, errors.join(' | '));
  await exec(`delete from public.alignment_sessions where token = '${token}'`);
  await ctx.close();
} finally {
  await browser.close();
  await exec(`update public.coaches set active = true where user_id = (select id from auth.users where email = '${WHO}')`);
  await setRole(restore);
}
console.log(`Health Check partners: ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
