// B44 (cycle 6, h9 item 7; NEXT.md 8 Dec 04:25 answer 11; migration 136): a lead stays a lead when sent a quote, as
// HubSpot's deals do, and accepting the quote offers "Make [name] a client". In the browser, on the LOCAL STAND-IN only.
// Done means the job was done (working rule 1): Alex does it on the real screens. Invented names.
//
//   Q1  Alex opens a lead and presses "Send [name] a quote": the builder opens titled as a quote ("New quote for …"),
//       never "New agreement", and nothing asks him to make them a client first.
//   Q2  The lead stays a lead: not won, its quote carried on a client record named on the lead (quote_profile_id).
//   Q3  Clients doesn't list them; their client page, if opened, is the lead's page.
//   Q4  The lead's page says where the quote stands ("Your quote for … isn't sent yet.", Carry on the quote), then
//       sent, then accepted (the accept itself is the server's quote_accept; on the stand-in the quote row is set as it
//       would set it).
//   Q5  Accepted: "Make [name] a client" is the page's main button; one press makes them a client on the SAME record
//       (no second client), the agreement stays theirs, and Clients lists them.
//
// Run once a size (SIZES=1280 or SIZES=390; both by default). Pictures go to SHOTS.
//   POSTGREST_BIN=… node tests/scale/stack.mjs --snapshot <seeded, with 136> --port <api> &
//   node tests/phase4/serve-build.mjs <dist built for that port> <app> &
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/b44-lead-quote.mjs
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54680';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4680').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle6-shots/h9-small-jobs');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map((s) => s.trim()).filter(Boolean);
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const server = createClient(API, SERVICE, opts);
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const ok = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };

let pass = 0; let fail = 0;
const check = (name, good, said = '') => {
  if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); }
};

const ALEX = ok(await server.from('coaches').select('id, user_id').eq('role', 'owner').maybeSingle(), 'coach');
const OWNER = 'local-coach-owner@example.com';
const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { width, phone }) {
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: 'Europe/London' });
  const s = await sessionOf(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 800) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `b44-${name}.png`), fullPage: false }).catch(() => {});
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 300)); } return v; };

try {
  for (const size of SIZES) {
    const phone = size === '390';
    const width = phone ? 390 : 1280;
    const u = `${size}-${Date.now().toString(36)}`;
    const first = phone ? 'Ottilie' : 'Maren';
    // A surname of its own each run, so an earlier run's client never stands in for this one in Clients.
    const tag = Date.now().toString(36).replace(/[0-9]/g, (d) => 'abcdefghij'[Number(d)]).slice(-5);
    const name = `${first} Quill${tag}`;
    const email = `${first.toLowerCase()}-${u}@example.invalid`;
    const leadId = crypto.randomUUID();
    ok(await server.from('coach_leads').insert({ id: leadId, coach_id: ALEX.id, name, email, job_title: 'Chief operating officer', time_zone: 'America/Chicago' }), 'lead');

    const { ctx, page } = await pageAs(OWNER, { width, phone });
    // Q1
    await page.goto(`${APP}/coach/leads/${leadId}`);
    await page.getByRole('heading', { name }).first().waitFor();
    await settle(page);
    await shot(page, `Q1-${size}-lead`);
    // Cycle 7, h3 (12:40 item 4): Send a quote is in the lead page's one row of actions.
    await page.locator('[data-part="lead-actions"]').getByText('Send a quote', { exact: true }).click();
    await page.waitForURL(/\/coach\/agreements\/[^/]+\/edit/, { timeout: 30000 }).catch(() => {});
    await settle(page, 1200);
    const body1 = await page.locator('body').innerText();
    check(`Q1 ${size} the builder opens for the quote`, /\/coach\/agreements\/[^/]+\/edit/.test(page.url()), page.url());
    // On a phone the builder's label is the person and the group only (Tim's walk of Stage B, item 9), so it names no kind.
    check(`Q1 ${size} titled as a quote, never "New agreement"`, (phone || /New quote/i.test(body1)) && !/New agreement/i.test(body1), body1.slice(0, 300));
    check(`Q1 ${size} nothing asks to make them a client first`, !/Make .* a client/.test(body1) && !/is now a client/.test(body1));
    await shot(page, `Q1-${size}-builder`);

    // Q2
    const lead = await until(async () => { const r = ok(await server.from('coach_leads').select('won_at, won_profile_id, quote_profile_id').eq('id', leadId).maybeSingle(), 'lead'); return r?.quote_profile_id ? r : null; });
    check(`Q2 ${size} the lead stays a lead, its quote on a named record`, Boolean(lead?.quote_profile_id) && !lead.won_at && !lead.won_profile_id, JSON.stringify(lead));
    const pid = lead?.quote_profile_id;
    const ag = pid ? ok(await server.from('agreements').select('id, profile_id').eq('profile_id', pid), 'agreements') : [];
    check(`Q2 ${size} the quote's agreement is on that record`, ag.length === 1, JSON.stringify(ag));

    // Q3
    await page.goto(`${APP}/coach/clients`);
    await settle(page, 1500);
    check(`Q3 ${size} Clients doesn't list them`, !(await page.locator('body').innerText()).includes(name));
    await page.goto(`${APP}/coach/clients/${pid}`);
    await page.waitForURL(new RegExp(`/coach/leads/${leadId}`), { timeout: 15000 }).catch(() => {});
    check(`Q3 ${size} their client page is the lead's page`, page.url().includes(`/coach/leads/${leadId}`), page.url());

    // Q4: a draft, then sent, then accepted
    await settle(page);
    check(`Q4 ${size} draft: the line and Carry on the quote`, await page.getByText(`Your quote for ${first} isn't sent yet.`).count() > 0 && await page.getByText('Carry on the quote').count() > 0);
    const v = ok(await server.from('agreement_versions').select('id').eq('agreement_id', ag[0].id).maybeSingle(), 'version');
    const qid = crypto.randomUUID();
    ok(await server.from('agreement_quotes').insert({ id: qid, coach_id: ALEX.id, agreement_id: ag[0].id, version_id: v.id, status: 'sent', sent_at: new Date().toISOString() }), 'quote sent');
    await page.reload();
    await page.getByText(`${first} hasn't accepted your quote yet.`).first().waitFor({ timeout: 20000 }).catch(() => {});
    check(`Q4 ${size} sent: the line and Open the quote`, await page.getByText(`${first} hasn't accepted your quote yet.`).count() > 0 && await page.getByText('Open the quote').count() > 0);
    await shot(page, `Q4-${size}-sent`);
    ok(await server.from('agreement_quotes').update({ status: 'accepted', accepted_at: new Date().toISOString() }).eq('id', qid), 'quote accepted');
    await page.reload();
    const make = page.getByRole('button', { name: `Make ${first} a client` });
    await make.first().waitFor({ timeout: 20000 }).catch(() => {});
    check(`Q5 ${size} accepted: "Make ${first} a client" is the main button`, await make.count() === 1 && await page.getByText(`${first} accepted your quote.`).count() > 0);
    check(`Q5 ${size} Mark as won isn't offered twice`, await page.getByText('Mark as won').count() === 0);
    await shot(page, `Q5-${size}-accepted`);

    // Q5: one press
    await make.first().click();
    await page.waitForURL(new RegExp(`/coach/clients/${pid}`), { timeout: 20000 }).catch(() => {});
    await settle(page, 1200);
    check(`Q5 ${size} one press opens their client page`, page.url().includes(`/coach/clients/${pid}`), page.url());
    await shot(page, `Q5-${size}-client`);
    const after = await until(async () => { const r = ok(await server.from('coach_leads').select('won_at, won_profile_id').eq('id', leadId).maybeSingle(), 'lead'); return r?.won_at ? r : null; });
    check(`Q5 ${size} won on the same record`, after?.won_profile_id === pid, JSON.stringify(after));
    const same = ok(await server.from('client_profiles').select('id').eq('coach_id', ALEX.id).eq('email', email), 'profiles');
    check(`Q5 ${size} one client, never two`, same.length === 1, JSON.stringify(same));
    const agAfter = ok(await server.from('agreements').select('id').eq('profile_id', pid), 'agreements after');
    check(`Q5 ${size} the agreement stays theirs`, agAfter.length === 1);
    await page.goto(`${APP}/coach/clients`);
    await settle(page, 1500);
    check(`Q5 ${size} Clients lists them now`, (await page.locator('body').innerText()).includes(name));
    await ctx.close();
  }
} catch (e) {
  fail += 1;
  console.log(`  FAIL stopped: ${String(e?.message || e).slice(0, 400)}`);
} finally {
  await browser.close();
}
if (errors.length) { fail += 1; console.log(`  FAIL page errors: ${errors.slice(0, 3).join(' | ')}`); }
console.log(`\nB44 lead quote: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
