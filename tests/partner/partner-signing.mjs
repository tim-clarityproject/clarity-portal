// The Health Check partner agreement, signed in the Portal (Tim, 3 Dec: partner-agreement-signing.md; migration 092), on
// the local stand-in only (it clears the standing partner Sasha Quill's signature first, so it can run again).
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54910 APP_URL=http://localhost:5910 \
//     node --import ./tests/scores/register.mjs tests/partner/partner-signing.mjs
//
// 1. Before signing: every partner page is "Your partner agreement" (the full text, filled with her details), the menu
//    holds only that, and the database refuses her a link or her list, called straight.
// 2. Sign says what's missing (the tick, then the full name), in the agreement Sign step's coral line.
// 3. The break-it tester: two tabs press Sign at the same moment; one record is made, and both tabs go on to Health Checks.
// 4. The record keeps the evidence: the exact text and its SHA-256, the name, the browser, the version.
// 5. After signing: she sends a link, it is listed, and Settings has My partner agreement with "Signed …" and a PDF.
// 6. The gate at 390 dark and 1280 light passes the design check's rules for its look (run separately: see the report).
// Prints page words and counts only, never a token, a code or an email address.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54910';
const APP = process.env.APP_URL || 'http://localhost:5910';
if (!/127\.0\.0\.1|localhost/.test(API)) { console.error('The partner signing suite runs on the local stand-in only.'); process.exit(2); }
const WHO = 'local-partner-new@example.com';

// The stand-in answers its own SQL on the connection its PostgREST shares: asked while the browser's requests are in
// flight, it can find their role for a moment, so a refusal is asked again.
const sql = async (q) => {
  for (let i = 0; ; i += 1) {
    const r = await (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
    if (!(r && r.error && /permission denied/.test(r.error)) || i >= 10) return r;
    await new Promise((ok) => { setTimeout(ok, 300); });
  }
};
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${said}` : ''}`); } };

const coach = (await sql(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where u.email = '${WHO}' and c.role = 'partner'`))[0]?.id;
if (!coach) { console.error('The stand-in has no unsigned partner (run tests/scale/seed/05-standing-accounts.sql after 092).'); process.exit(2); }
// Start unsigned: the record is kept for 6 years in real life, so only the clean-up's own switch lets this go.
const cleared = await exec(`select set_config('clarity.partner_agreement_cleanup', 'on', false); delete from public.partner_agreement_signatures where coach_id = '${coach}'; select set_config('clarity.partner_agreement_cleanup', '', false);`);
check('setup: her earlier signature is cleared', cleared.ok === true, JSON.stringify(cleared).slice(0, 120));

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
try {
  const session = await sessionOf(WHO);
  const anonKey = session.anon_key || process.env.LOCAL_ANON_KEY || '';
  const headers = { Authorization: `Bearer ${session.access_token}`, ...(anonKey ? { apikey: anonKey } : {}), 'Content-Type': 'application/json' };
  const rpc = (fn, body = {}) => fetch(`${API}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(body) });

  // ---------------------------------------------------------------- 1. before signing
  const made = await rpc('partner_hc_create', { p_label: 'Harbour Rowing', p_email: 'sam.signing-suite@example.invalid' });
  check('the API: no link before signing', made.status === 403 || made.status === 401 || made.status === 400, String(made.status));
  const list = await rpc('partner_hc_list');
  check('the API: no list before signing', !list.ok, String(list.status));

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light', acceptDownloads: true });
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 120)));
  const title = async () => (await page.locator('h1').first().innerText()).trim();
  for (const p of ['/coach', '/coach/send', '/coach/settings', '/coach/health-checks/abc']) {
    await page.goto(`${APP}${p}`, { waitUntil: 'networkidle' });
    await page.locator('h1').first().waitFor();
    check(`before signing: ${p} shows Your partner agreement`, /your partner agreement/i.test(await title()), await title());
  }
  const words = await page.locator('.pa-text').innerText();
  check('the text is filled with her details', words.includes('Quill Example Partners Ltd') && words.includes('acting through Sasha') && words.includes('The Partner signs through its director, Sasha Quill'));
  check('the text has no placeholders', !/\{\{/.test(words));
  check('the full text is there, section 1 to 10', words.includes('1. Who this agreement is between') && words.includes('10. Signing'));
  const menu = (await page.locator('nav a, nav button').allInnerTexts()).map((t) => t.trim()).filter(Boolean);
  check('the menu holds only the agreement', JSON.stringify(menu) === JSON.stringify(['Your partner agreement', 'Sign out', 'Privacy']), JSON.stringify(menu));
  check('the tick names her company', (await page.getByText('I have read this agreement and agree to it on behalf of Quill Example Partners Ltd').count()) === 1);

  // ---------------------------------------------------------------- 2. what's missing
  await page.getByRole('button', { name: 'Sign', exact: true }).click();
  check('Sign with nothing: "Tick the box to carry on."', (await page.getByText('Tick the box to carry on.').count()) === 1);
  await page.getByText(/I have read this agreement/).click();
  await page.getByRole('button', { name: 'Sign', exact: true }).click();
  check('Sign with no name: "Type your full name to carry on."', (await page.getByText('Type your full name to carry on.').count()) === 1);

  // ---------------------------------------------------------------- 3. two tabs at once
  const tab2 = await ctx.newPage();
  await tab2.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
  await tab2.locator('.pa-text').waitFor();
  for (const t of [page, tab2]) {
    if (!(await t.getByRole('checkbox').first().isChecked().catch(() => false))) await t.getByText(/I have read this agreement/).click();
    await t.getByLabel('Your full name').fill('Sasha Quill');
  }
  await Promise.all([page, tab2].map((t) => t.getByRole('button', { name: 'Sign', exact: true }).click()));
  for (const [i, t] of [page, tab2].entries()) {
    await t.waitForFunction(() => /health checks/i.test(document.querySelector('h1')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
    check(`two tabs: tab ${i + 1} goes on to Health Checks`, /health checks/i.test(await t.locator('h1').first().innerText()));
  }
  const rows = await sql(`select count(*)::int as n from public.partner_agreement_signatures where coach_id = '${coach}'`);
  check('two tabs: one record', rows[0]?.n === 1, JSON.stringify(rows));

  // ---------------------------------------------------------------- 4. the evidence
  const rec = (await sql(`select signed_name, version, text_sha256, encode(sha256(convert_to(signed_text, 'UTF8')), 'hex') = text_sha256 as same, user_agent is not null as agent,
    signed_text like '%Quill Example Partners Ltd%' as filled, signed_for from public.partner_agreement_signatures where coach_id = '${coach}'`))[0] || {};
  check('the evidence: her name', rec.signed_name === 'Sasha Quill');
  check('the evidence: the SHA-256 of the exact text', rec.same === true && /^[0-9a-f]{64}$/.test(rec.text_sha256 || ''));
  check('the evidence: the browser', rec.agent === true);
  check('the evidence: the text as filled', rec.filled === true);
  check('the evidence: Tim’s side', rec.signed_for === 'Signed for The Clarity Project LTD by Dr Tim Dutton, Director');
  const mine = await (await rpc('partner_agreement_mine')).json();
  check('the agreement reads signed, its hash the same', mine.signed === true && mine.sha256 === rec.text_sha256 && createHash('sha256').update(mine.text, 'utf8').digest('hex') === rec.text_sha256);
  await tab2.close();

  // ---------------------------------------------------------------- 5. after signing
  const menuAfter = (await page.locator('nav a, nav button').allInnerTexts()).map((t) => t.trim()).filter(Boolean);
  check('after: the menu holds Health Checks, My own portal and Settings', JSON.stringify(menuAfter) === JSON.stringify(['Health Checks', 'My own portal', 'Settings', 'Sign out', 'Privacy']), JSON.stringify(menuAfter));
  await page.getByRole('button', { name: 'Send a Health Check' }).click();
  await page.getByLabel('Which organisation is it for?').fill('Harbour Rowing');
  await page.getByLabel('What’s their first name?').fill('Sam');
  await page.getByLabel('What’s their email?').fill('sam.signing-suite@example.invalid');
  const seen = [];
  const onResp = (r) => { if (/rpc|\/api\//.test(r.url())) seen.push(`${r.status()} ${new URL(r.url()).pathname.split('/').pop()}`); };
  page.on('response', onResp);
  await page.getByRole('button', { name: 'Send the Health Check' }).click();
  await page.waitForTimeout(3000);
  page.off('response', onResp);
  if (process.env.DEBUG_SEND) console.log('SEND', seen.join(', '));
  await page.waitForFunction(() => /their link|sent/i.test(document.querySelector('h1')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
  check('after: she sends a link (Their link)', /their link|^sent$/i.test((await page.locator('h1').first().innerText()).trim()), await page.locator('h1').first().innerText());
  const sentRows = await sql(`select count(*)::int as n from public.alignment_sessions s where s.coach_user_id = (select id from auth.users where email = '${WHO}')`);
  check('after: the link is saved', sentRows[0]?.n > 0, JSON.stringify(sentRows) + ' ' + (await page.locator('main').innerText()).replace(/\s+/g, ' ').replace(/[A-Za-z0-9_-]{30,}/g, '…').replace(/\b[A-Z2-9]{6}\b/g, '……').slice(0, 200));
  await page.goto(`${APP}/coach`, { waitUntil: 'networkidle' });
  await page.getByText('Harbour Rowing').first().waitFor({ timeout: 15000 }).catch(() => {});
  check('after: the link is listed', (await page.getByText('Harbour Rowing').count()) > 0, (await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 200));
  await page.goto(`${APP}/coach/settings`, { waitUntil: 'networkidle' });
  await page.locator('h1').first().waitFor();
  check('Settings: My partner agreement', (await page.getByText('My partner agreement').count()) === 1);
  const signedRow = await page.locator('.ds-li, .ds-row, [class*="row"]').filter({ hasText: 'Version 1' }).first().innerText().catch(() => '');
  check('Settings: "Signed …" on version 1', /Signed \d{1,2} [A-Z][a-z]{2} \d{4}, \d{2}:\d{2}/.test(signedRow), signedRow.replace(/\s+/g, ' ').slice(0, 80));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }).catch(() => null), page.getByRole('button', { name: 'Download version 1' }).click()]);
  const name = dl ? dl.suggestedFilename() : '';
  check('Settings: Download gives the PDF', /\.pdf$/.test(name), name);
  if (dl) {
    const path = await dl.path();
    const { readFileSync } = await import('node:fs');
    const head = readFileSync(path).subarray(0, 5).toString('latin1');
    check('Settings: the file is a PDF', head === '%PDF-', head);
  }
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
} finally {
  await browser.close();
}
console.log(`The partner agreement, signed in the Portal: ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
