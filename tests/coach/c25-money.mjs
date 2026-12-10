// Cycle 25 (money), in the browser, on the LOCAL STAND-IN only, at 1280 and 390 (SIZES; PARTS picks parts). Alex Morgan's
// practice (seed part 6) walked as Dr Rowan Ashby-Kerr (c01, London) at 1280 and Joaquín Hallorann (c04, Chicago) at
// 390, with invented clients and organisations. Every money job goes through the server's own code (stack.mjs runs
// api/_routes/coach-billing.js with Stripe and the email stood in).
//   org    B222: an organisation with no hourly rate, funding a per-session client, is previewed and sent its invoice;
//          B231: Finances' New invoice, the organisation picked, offers "Invoice the 1 session since the last invoice",
//          which opens its own invoice
//   part   B198: a £12,900 invoice; Add bank payment of £6,000 picked against it: "Payment added. … has £6,900 still to
//          pay.", the row reads "Part paid: £6,000 of £12,900, £6,900 still to pay"; the box fills "£6,900.00"; then
//          £6,900 settles it; more than is owed asks where the rest goes; B252: the client's My Account › Coaching row
//          carries Settle my invoice while it's open
//   warn   C24-F1 and B253: the cash warning is "Cash falls below your £… in <first month> (£…)." in one form on Cash
//          flow, Overview, Today and Close the gap
//   empty  C24-F2: no balance and no outgoing: only the line and Add your bank balance, no chart, rows or How far ahead;
//          B254: Add a recurring outgoing asks the name first, no group picked; B238: Close the gap with nothing to chase
//          offers New agreement and Open Leads (its own leads, invoices and one-offs put aside on the stand-in first)
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<API> APP_URL=http://127.0.0.1:<APP> [SIZES=1280,390] [PARTS=org,part,warn,empty] \
//     node --import ./tests/scores/register.mjs tests/coach/c25-money.mjs   (or tests/suites/run-suites.mjs --only c25-money)
// It writes to the stand-in: start it again from its snapshot to run it twice. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54620').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4362').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle25-shots/money');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'org,part,warn,empty').split(','));
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const CLIENT = 'local-client@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const db = standIn(API);
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);
// Each size is walked by its own test person (tests/personas/coaches): c01 in London at 1280, c04 in Chicago at 390.
// SWAP=1 walks the other way round (c04 at 1280, c01 at 390), so each person walks both sizes (rule 13).
const C01 = { who: 'c01 Rowan', zone: 'Europe/London' };
const C04 = { who: 'c04 Joaquín', zone: 'America/Chicago' };
const PERSON = process.env.SWAP === '1' ? { 1280: C04, 390: C01 } : { 1280: C01, 390: C04 };

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sql = (s) => db.sql(s);
const exec = (s) => db.exec(s);
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => null);
};

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width) {
  const phone = width < 600;
  const zone = (PERSON[width] || PERSON[1280]).zone;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`) }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const toastWords = (page) => words(page.locator('.ds-toast').last());
const coachPage = async (page, path) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app'); await settle(page, 1200); };

const owner = await db.session(OWNER);
const coach = (await sql(`select id from public.coaches where user_id = ${q(owner.user.id)}`))[0];
const asOwner = async (body) => (await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify(body) })).json();

// ---------------------------------------------------------------- org: B222 and B231
async function org(width) {
  const t = `org ${width} r${RUN}`;
  const name = width < 600 ? `Mississippi Bluffs Health Foundation ${tag}` : `Galena Rowing Trust ${tag}`;
  const o = (await rest('organisations', { method: 'POST', body: { name, created_by: owner.user.id, billing_contact: 'Dolores Ruiz-Haugen', billing_email: `accounts-${tag}@bluffs.example.org` } }))?.[0];
  // No hourly rate on its billing profile: every line is a per-session price.
  await rest('org_billing_profiles', { method: 'POST', body: { coach_id: coach.id, organisation_id: o.id, legal_name: name, invoices_email: `accounts-${tag}@bluffs.example.org`, hourly_rate_minor: null, currency: 'USD', terms_days: 30 } });
  const client = (await rest('client_profiles', { method: 'POST', body: { coach_id: coach.id, name: `Carla Díaz-Whitfield ${tag}${width}`, email: `carla-${tag}-${width}@example.invalid`, time_zone: 'America/Chicago', organisation_id: o.id } }))?.[0];
  await rest('engagements', { method: 'POST', body: { coach_id: coach.id, profile_id: client.id, kind: 'pay_as_you_go', organisation_id: o.id, price_minor: 15000, currency: 'USD', invoicing: 'organisation', status: 'active' } });
  const held = new Date(); held.setDate(held.getDate() - 2); held.setUTCHours(16, 0, 0, 0);
  await rest('coach_sessions', { method: 'POST', body: { coach_id: coach.id, profile_id: client.id, starts_at: held.toISOString(), minutes: 60, outcome: 'held' } });
  check(`${t}: set up (no hourly rate, a US$150 session held)`, Boolean(o?.id && client?.id));
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    // B231 first: Finances › New invoice, the organisation picked.
    await coachPage(page, '/coach/finances/invoices');
    await page.getByRole('button', { name: 'New invoice' }).first().click();
    const who = panel(page).getByRole('combobox', { name: 'Who is it for?' });
    await who.waitFor();
    await who.pressSequentially(name.slice(0, 10), { delay: 40 });
    await panel(page).getByRole('option', { name: new RegExp(name.split(' ')[0]) }).first().click();
    await page.waitForTimeout(400);
    const offer = panel(page).getByRole('button', { name: 'Invoice the 1 session since the last invoice' });
    check(`${t}: B231 New invoice offers "Invoice the 1 session since the last invoice"`, (await offer.count()) === 1, await words(panel(page)));
    await shot(page, `b231-offer-${width}`);
    await offer.click();
    await page.waitForURL(/\/coach\/organisations\/[^/]+\/invoices\/new/);
    await settle(page);
    check(`${t}: B231 it opens the organisation's own invoice with the session ticked`, /Coaching session with Carla/.test(await words(page.locator('.cc-money-ticks'))), await words(page.locator('.cc-money-ticks')));
    // B222: Preview and send, then Send, with no hourly rate anywhere.
    await page.getByRole('button', { name: 'Preview and send' }).click();
    const preview = panel(page);
    await preview.waitFor();
    await page.waitForTimeout(1200);
    const previewWords = await words(preview);
    check(`${t}: B222 Check the PDF opens with no "try again" and no hourly rate asked`, !/Try again in a moment|hourly rate/i.test(previewWords) && !/Try again in a moment|hourly rate/i.test(await words(page.locator('.cc-money-page'))), previewWords.slice(0, 300));
    await shot(page, `b222-preview-${width}`);
    await preview.getByRole('button', { name: `Send to ${name}` }).click();
    await page.waitForURL(/\/coach\/invoices\/[0-9a-f-]+/, { timeout: 20000 }).catch(() => {});
    const inv = await until(async () => (await sql(`select status, total_minor, currency from public.invoices where organisation_id = ${q(o.id)} and status = 'sent'`))[0], 15000);
    check(`${t}: B222 the invoice is sent, US$150 in dollars`, inv && inv.total_minor === 15000 && inv.currency === 'USD', JSON.stringify(inv));
    await settle(page);
    await shot(page, `b222-sent-${width}`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- part: B198, B252
async function part(width) {
  const t = `part ${width} r${RUN}`;
  const noor = (await sql(`select id, name from public.client_profiles where email = ${q(CLIENT)}`))[0];
  const made = await asOwner({ kind: 'one_off', profileId: noor.id, whatFor: `Leadership package ${tag}${width}`, currency: 'GBP', due: 'in_14', lines: [{ description: 'Leadership package', quantity: 1, unitMinor: 1290000 }], send: true });
  if (!made.ok) { check(`${t}: a £12,900 invoice is sent to start with`, false, made.message); return; }
  const inv = (await sql(`select id, stripe_number, number, total_minor from public.invoices where id = ${q(made.invoice.id)}`))[0];
  const number = inv.stripe_number || inv.number;
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    // The client's My Account › Coaching first (B252): Settle my invoice on the open invoice's row.
    {
      const c = await pageAs(CLIENT, width);
      await c.page.goto(`${APP}/my-account?tab=coaching`);
      await settle(c.page, 1500);
      const card = c.page.locator('.acct-invoices');
      const row = card.locator('.acct-inv', { hasText: String(number) });
      check(`${t}: B252 the client's invoice row carries Settle my invoice`, (await row.getByRole('button', { name: `Settle my invoice, ${number}` }).count()) === 1, await words(card));
      await shot(c.page, `b252-row-${width}`);
      await c.ctx.close();
    }
    const add = async (amount) => {
      await coachPage(page, '/coach/finances/money');
      await page.locator('[aria-label="Add a bank payment"]').first().click();
      const box = panel(page).getByRole('combobox', { name: 'Who’s it from?' });
      await box.waitFor();
      await box.pressSequentially(noor.name.slice(0, 4), { delay: 50 });
      await panel(page).getByRole('option', { name: new RegExp(noor.name) }).first().click();
      await page.waitForTimeout(300);
      const which = panel(page).getByRole('combobox', { name: 'Which invoice does it settle?' });
      if (!(await words(which)).includes(String(number))) {
        await which.click();
        await page.getByRole('option', { name: new RegExp(String(number)) }).first().click();
      }
      return panel(page).getByLabel('Amount', { exact: true });
    };
    let amount = await add();
    const filled = await amount.inputValue();
    check(`${t}: picking the invoice fills what it owes as "£12,900.00"`, filled === '£12,900.00', filled);
    // The drop-down's long line keeps to one line ("…"), never wrapping, at this size.
    const ddLines = await panel(page).getByRole('combobox', { name: 'Which invoice does it settle?' }).evaluate((el) => {
      const v = el.querySelector('.ds-dd-value') || el; const lh = parseFloat(getComputedStyle(v).lineHeight) || 24; return Math.round(v.getBoundingClientRect().height / lh);
    });
    check(`${t}: the invoice drop-down's line is one line`, ddLines <= 1, String(ddLines));
    await amount.fill('6000');
    await shot(page, `b198-part-filled-${width}`);
    await panel(page).getByRole('button', { name: 'Add payment' }).click();
    const said = await until(async () => { const w = await toastWords(page); return /Payment added/.test(w) ? w : null; }, 8000);
    check(`${t}: "Payment added. ${number} has £6,900 still to pay."`, String(said || '').startsWith(`Payment added. ${number} has £6,900 still to pay.`), said);
    const after = (await sql(`select status, paid_minor from public.invoices where id = ${q(inv.id)}`))[0];
    check(`${t}: the invoice stays open with £6,000 kept against it`, after.status === 'sent' && Number(after.paid_minor) === 600000, JSON.stringify(after));
    await coachPage(page, '/coach/finances/invoices');
    const listed = await words(page.locator('.cc-app'));
    check(`${t}: the invoice reads "Part paid: £6,000 of £12,900, £6,900 still to pay"`, listed.includes('Part paid: £6,000 of £12,900, £6,900 still to pay'), listed.slice(0, 600));
    await shot(page, `b198-part-listed-${width}`);
    // More than is owed asks where the rest goes.
    amount = await add();
    check(`${t}: the box now fills what's still owed, "£6,900.00"`, (await amount.inputValue()) === '£6,900.00', await amount.inputValue());
    await amount.fill('7000');
    await panel(page).getByRole('button', { name: 'Add payment' }).click();
    const askRest = await words(panel(page));
    check(`${t}: more than is owed asks where the other £100 goes`, /Where does the other £100 go\?/.test(askRest) && /Choose where the other £100 goes to carry on\./.test(askRest), askRest.slice(0, 500));
    await shot(page, `b198-over-${width}`);
    // The exact rest settles it.
    await amount.fill('6900');
    await panel(page).getByRole('button', { name: 'Add payment' }).click();
    const settled = await until(async () => { const w = await toastWords(page); return /is settled/.test(w) ? w : null; }, 8000);
    // B334 (cycle 29, approved 9 Dec 18:22): a payment that settles it carries Undo, so the toast's words end in its button.
    check(`${t}: "Payment added. ${number} is settled."`, new RegExp(`^Payment added\\. ${number} is settled\\.( Undo)?$`).test(String(settled || '')), settled);
    const paid = await until(async () => (await sql(`select status from public.invoices where id = ${q(inv.id)}`))[0]?.status === 'paid', 40000);
    check(`${t}: the second part settles it (after the 12 seconds' Undo)`, paid);
    const pays = await sql(`select amount_minor from public.payments where invoice_id = ${q(inv.id)} order by paid_at, created_at`);
    check(`${t}: two payments, £6,000 and £6,900`, pays.map((p) => Number(p.amount_minor)).sort((a, b) => a - b).join(',') === '600000,690000', JSON.stringify(pays));
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- warn: C24-F1 and B253
const WARN = /Cash falls below your £[\d,]+ in [A-Z][a-z]+ \(−?£[\d,]+\)\.( It goes below £0 in [A-Z][a-z]+\.)?( Nothing signed is expected in yet\.)?/;
async function warn(width) {
  const t = `warn ${width} r${RUN}`;
  // A tight practice: £3,000 in the bank today, keep above £999,000, so the next months dip.
  await exec(`update public.finance_settings set bank_balance_minor = 300000, bank_checked_at = now(), keep_above_minor = 99900000 where coach_id = ${q(coach.id)}`);
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    const seen = {};
    await coachPage(page, '/coach/finances/cash-flow');
    seen.cash = await words(page.locator('.fin-warn').first());
    await shot(page, `c24f1-cashflow-${width}`);
    await coachPage(page, '/coach/finances');
    seen.overview = (await words(page.locator('.cc-app'))).match(WARN)?.[0] || '';
    await shot(page, `c24f1-overview-${width}`);
    await coachPage(page, '/coach');
    seen.today = await words(page.locator('.cc-today-warn').first());
    await shot(page, `c24f1-today-${width}`);
    await page.locator('.cc-today-warn').first().click();
    seen.gap = await words(panel(page).locator('.fin-gap-line'));
    await shot(page, `c24f1-gap-${width}`);
    for (const [where, w] of Object.entries(seen)) check(`${t}: ${where} reads the one form "Cash falls below your … in <first month> (…)." with its stop`, WARN.test(w) && /\.$/.test(w), w);
    const forms = new Set(Object.values(seen).map((w) => (w.match(WARN) || [''])[0]));
    check(`${t}: B253 the same words on Cash flow, Overview, Today and Close the gap`, forms.size === 1, JSON.stringify(seen));
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- empty: C24-F2, B254, B238
async function empty(width) {
  const t = `empty ${width} r${RUN}`;
  await exec(`update public.finance_settings set bank_balance_minor = null, bank_checked_at = null, keep_above_minor = 570000 where coach_id = ${q(coach.id)};
    delete from public.finance_outgoings where coach_id = ${q(coach.id)};`);
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await coachPage(page, '/coach/finances/cash-flow');
    const part = page.locator('.cc-app');
    const all = await words(part);
    check(`${t}: C24-F2 the line and Add your bank balance show`, /Add your bank balance/.test(all), all.slice(0, 400));
    check(`${t}: C24-F2 no How far ahead, no chart, no rows of £0`, (await page.getByRole('radiogroup', { name: 'How far ahead' }).count()) === 0 && (await page.locator('.fin-table').count()) === 0 && (await page.locator('.fin-chart, .fin-cash-chart').count()) === 0);
    await shot(page, `c24f2-empty-${width}`);
    // B254: a recurring outgoing asks its name first, no group picked.
    await page.locator('[aria-label="Add a recurring outgoing"]').first().click();
    const p = panel(page);
    await p.waitFor();
    const labels = await p.locator('label, .ds-dd-label, [class*="label"]').allInnerTexts();
    const firstAsked = labels.map((l) => l.trim()).find((l) => /What is it\?|Amount|How often\?/.test(l));
    check(`${t}: B254 "What is it?" is asked first`, firstAsked === 'What is it?', JSON.stringify(labels.slice(0, 6)));
    const group = await words(p.getByRole('combobox', { name: 'Which group?' }));
    check(`${t}: B254 no group picked to start with`, /Pick a group/.test(group), group);
    await p.getByLabel('What is it?').fill(`Studio rent and Zoom 🏠 ${tag}`);
    await p.getByLabel('Amount', { exact: true }).fill('2850');
    await p.getByRole('button', { name: 'Add outgoing' }).click();
    check(`${t}: B254 nothing saves until a group is picked`, /Pick a group to carry on\./.test(await words(p)));
    await p.getByRole('combobox', { name: 'Which group?' }).click();
    await page.getByRole('option', { name: 'Rent' }).or(page.getByRole('option').first()).first().click();
    await p.getByRole('button', { name: 'Add outgoing' }).click();
    await settle(page, 1200);
    const row = await words(page.locator('.cc-app'));
    check(`${t}: B254 the row's title is the outgoing's own name`, row.includes(`Studio rent and Zoom 🏠 ${tag}`), row.slice(0, 800));
    // B238: a balance, the outgoing, and nothing to chase: Close the gap offers New agreement and Open Leads.
    // The practice's own chase list put aside on this throwaway stand-in: what's owed, leads to follow up, renewals.
    for (const s of [
      `update public.finance_settings set bank_balance_minor = 650000, bank_checked_at = now(), keep_above_minor = 99900000 where coach_id = ${q(coach.id)}`,
      `update public.invoices set status = 'void', voided_at = now() where coach_id = ${q(coach.id)} and status = 'sent'`,
      `update public.coach_leads set last_contact_on = null where coach_id = ${q(coach.id)}`,
      `update public.agreements set ends_on = (ends_on + interval '3 years')::date where coach_id = ${q(coach.id)} and ends_on is not null`,
      `update public.engagements set ends_on = (ends_on + interval '3 years')::date where coach_id = ${q(coach.id)} and ends_on is not null`,
    ]) await exec(s).catch((e) => console.log(`note: ${String(e.message).slice(0, 160)}`));
    await coachPage(page, '/coach/finances/cash-flow');
    await shot(page, `b238-cashflow-${width}`);
    const line = page.locator('.fin-warn').first();
    if (!(await line.count())) { check(`${t}: B238 the warning shows to open Close the gap`, false, (await words(page.locator('.cc-app'))).slice(0, 400)); return; }
    await line.click();
    const gap = panel(page);
    await gap.waitFor();
    const gw = await words(gap);
    const noWays = /so a new agreement is the way to close it|so raising what comes in is the way to close it/.test(gw);
    check(`${t}: B238 nothing to chase: New agreement and Open Leads under the line, never only Done`, !noWays || ((await gap.getByRole('button', { name: 'New agreement' }).count()) === 1 && (await gap.getByRole('button', { name: 'Open Leads' }).count()) === 1), gw.slice(0, 500));
    check(`${t}: B238 the stand-in reached the nothing-to-chase case`, noWays, gw.slice(0, 500));
    await shot(page, `b238-gap-${width}`);
    if (noWays) {
      await gap.getByRole('button', { name: 'New agreement' }).click();
      await page.waitForURL(/\/coach\/agreements\/new/);
      check(`${t}: B238 New agreement opens the agreement builder`, /\/coach\/agreements\/new/.test(page.url()));
    }
  } finally { await ctx.close(); }
}

try {
  for (const width of SIZES) {
    console.log(`\n${width}px, walked as ${(PERSON[width] || PERSON[1280]).who}`);
    if (PARTS.has('org')) await org(width).catch((e) => check(`org ${width}: ran`, false, String(e.message).replace(/\s+/g, " ")));
    if (PARTS.has('part')) await part(width).catch((e) => check(`part ${width}: ran`, false, String(e.message).replace(/\s+/g, " ")));
    if (PARTS.has('warn')) await warn(width).catch((e) => check(`warn ${width}: ran`, false, String(e.message).replace(/\s+/g, " ")));
    if (PARTS.has('empty')) await empty(width).catch((e) => check(`empty ${width}: ran`, false, String(e.message).replace(/\s+/g, " ")));
  }
} finally {
  await browser.close();
}
const own = errors.filter((e) => !/ResizeObserver|Failed to fetch|NetworkError|Load failed/.test(e));
check('no page errors', own.length === 0, own.slice(0, 5).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
