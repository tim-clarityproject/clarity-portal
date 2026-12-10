// Cycle 26 (money), in the browser, on the LOCAL STAND-IN only, at 1280 and 390 (SIZES; PARTS picks parts). Alex Morgan's
// practice (seed part 6) walked as Dr Rowan Ashby-Kerr (c01, London) at 1280 and Joaquín Hallorann (c04, Chicago) at
// 390 (SWAP=1 the other way round), with invented clients. Every money job goes through the server's own code
// (stack.mjs runs api/_routes/coach-billing.js with Stripe and the email stood in; its /storage/v1 keeps the files).
//   pdf     B266: a one-off sent; its PDF kept at Send (pdf_path, in the stand-in's file store) and attached to the
//           email; the invoice page's Download the PDF gives that very file (byte for byte, twice), with "What is it
//           for?" under the title; the client's own Download (My Account › Invoices' server ask) is the same file.
//           B267: settled, the PDF reads "Amount paid" and "Paid …", never "Amount due"; a part refund adds
//           "Refunded … · …"; a part payment on another reads "Paid … · Still to pay …"
//   panel   B269: Finances › Invoices, the row's panel has Download the PDF (the kept file) and Open the invoice
//   back    B268 (1280 and 390): Finances › Invoices › New invoice › typed › the browser's Back closes the panel, the
//           tab and address unchanged; reopened, "Draft restored"
//   restore B270: New invoice, a client picked and words typed, closed with ×, reopened: the client shows as picked, no
//           suggestion list, and Save as a draft takes it
//   search  B263: a calendar item next year reads its year in the coach's search; this year's doesn't
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<API> APP_URL=http://127.0.0.1:<APP> [SIZES=1280,390] [PARTS=pdf,panel,back,restore,search] \
//     node --import ./tests/scores/register.mjs tests/coach/c26-money.mjs   (or tests/suites/run-suites.mjs --only c26-money)
// It writes to the stand-in: start it again from its snapshot to run it twice. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54730').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4730').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle26-shots/money');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'pdf,panel,back,restore,search').split(','));
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const CLIENT = 'local-client@example.com';
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });
const db = standIn(API);
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);
const C01 = { who: 'c01 Rowan', zone: 'Europe/London' };
const C04 = { who: 'c04 Joaquín', zone: 'America/Chicago' };
const PERSON = process.env.SWAP === '1' ? { 1280: C04, 390: C01 } : { 1280: C01, 390: C04 };

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sql = (s) => db.sql(s);
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => null);
};
const sha = (b) => createHash('sha256').update(b).digest('hex');
const pdfWords = (path) => String(spawnSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' }).stdout || '').replace(/\s+/g, ' ');

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width) {
  const phone = width < 600;
  const zone = (PERSON[width] || PERSON[1280]).zone;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, acceptDownloads: true });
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
const coachPage = async (page, path) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app'); await settle(page, 1200); };
const download = async (page, click) => {
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), click()]);
  const path = await d.path();
  return { name: d.suggestedFilename(), bytes: readFileSync(path), path };
};

const owner = await db.session(OWNER);
const coach = (await sql(`select id from public.coaches where user_id = ${q(owner.user.id)}`))[0];
const asOwner = async (body) => (await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify(body) })).json();
const noor = (await sql(`select id, name from public.client_profiles where email = ${q(CLIENT)}`))[0];
const sendOneOff = async (what, minor, lines = null) => asOwner({ kind: 'one_off', profileId: noor.id, whatFor: what, currency: 'GBP', due: 'in_14',
  lines: lines || [{ description: what, quantity: 1, unitMinor: minor }], send: true });
const invRow = async (id) => (await sql(`select id, status, paid_minor, pdf_path, stripe_number, number from public.invoices where id = ${q(id)}`))[0];

// ---------------------------------------------------------------- pdf: B266, B267
async function pdf(width) {
  const t = `pdf ${width} ${PERSON[width].who} r${RUN}`;
  const what = width < 600 ? `Board offsite prep, Lisbon ${tag}` : `Team day, Galena ${tag}`;
  const made = await sendOneOff(what, null, [{ description: 'Workshop day', quantity: 2, unitMinor: 72833 }]);
  if (!made.ok) { check(`${t}: a one-off is sent`, false, made.message); return; }
  const id = made.invoice.id;
  const row = await invRow(id);
  const number = row.stripe_number || row.number;
  check(`${t}: B266 the PDF is kept at Send (pdf_path in the coach's own folder)`, String(row.pdf_path || '').startsWith(`${owner.user.id}/invoices/${id}/`), JSON.stringify(row));
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/invoices/${id}`);
    await page.waitForSelector('.cc-money-page h1');
    await settle(page, 900);
    await shot(page, `b266-page-${width}`);
    const pdfRow = page.locator('[data-action="download-invoice"]').first();
    const one = await download(page, () => pdfRow.click());
    const two = await download(page, () => pdfRow.click());
    check(`${t}: B266 Download gives the kept file, the same bytes each time`, one.bytes.length > 1000 && sha(one.bytes) === sha(two.bytes), `${one.bytes.length} ${two.bytes.length}`);
    check(`${t}: B266 the file is named for the invoice`, one.name.startsWith(`Invoice ${number}, `), one.name);
    const w1 = pdfWords(one.path);
    check(`${t}: B266 the coach's copy carries "What is it for?" under the title`, w1.includes(what), w1.slice(0, 400));
    check(`${t}: B267 still due, it reads Amount due`, w1.includes('Amount due') && !w1.includes('Amount paid'), w1.slice(0, 400));
    // The client's own Download is the same kept file (agreement-settle's clientMoneyApi through the stand-in).
    const cs = await db.session(CLIENT);
    const theirs = await (await fetch(`${API}/standin/v1/settle`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cs.access_token}` }, body: JSON.stringify({ kind: 'invoice_pdf', invoiceId: id }) })).json();
    check(`${t}: B266 the client's Download is the same file`, theirs.ok && sha(Buffer.from(theirs.pdf, 'base64')) === sha(one.bytes), theirs.message || '');

    // B267: settled by hand on Mon 23 Nov 2026 … well, today (the stand-in's round settles it after the 12 seconds).
    const today = (await sql(`select to_char(now() at time zone ${q(PERSON[width].zone)}, 'YYYY-MM-DD') as d`))[0].d;
    // B392 (cycle 32): for the coach in Chicago the invoice is dated as Send dates it after London midnight, the London
    // day after the coach's today, at any hour the suite runs (a set clock for the issue day). Today must still settle it.
    if (PERSON[width].zone !== 'Europe/London') {
      await sql(`update public.invoices set issued_on = (${q(today)}::date + 1), sent_at = now() where id = ${q(id)}`);
    }
    const marked = await asOwner({ kind: 'paid_by_hand', invoiceId: id, paidOn: today, method: 'bank_transfer', zone: PERSON[width].zone });
    check(`${t}: Mark as settled is asked`, marked.ok, marked.message);
    const paid = await until(async () => (await invRow(id))?.status === 'paid', 40000);
    check(`${t}: settled by the round`, Boolean(paid));
    await page.reload();
    await page.waitForSelector('.cc-money-page h1');
    await settle(page, 900);
    const three = await download(page, () => page.locator('[data-action="download-invoice"]').first().click());
    const w3 = pdfWords(three.path);
    check(`${t}: B267 settled, it reads Amount paid £1,456.66 and Paid …`, /Amount paid/.test(w3) && w3.includes('£1,456.66') && /Paid (Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d+ \w{3} \d{4}/.test(w3) && !w3.includes('Amount due'), w3.slice(0, 500));
    check(`${t}: B266 made again once settled, the kept path moved on`, String((await invRow(id)).pdf_path || '').includes('/paid-p145666'), (await invRow(id)).pdf_path);
    // A part refund adds its own line.
    // Settled to the bank, so given back from the bank: a credit note with fromBank (agreements rule 36).
    const back = await asOwner({ kind: 'credit', invoiceId: id, amount: 40000, reasonCode: 'requested', tell: false, fromBank: true });
    check(`${t}: a £400 refund is made`, back.ok, back.message);
    await page.reload();
    await page.waitForSelector('.cc-money-page h1');
    await settle(page, 900);
    const four = await download(page, () => page.locator('[data-action="download-invoice"]').first().click());
    const w4 = pdfWords(four.path);
    check(`${t}: B267 a part refund adds "Refunded £400.00 · …"`, /Refunded £400\.00 · (Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d+ \w{3} \d{4}/.test(w4) && /Amount paid/.test(w4), w4.slice(0, 500));
    await shot(page, `b267-refunded-page-${width}`);

    // A part payment on another invoice: "Paid £600.00 · Still to pay £856.66".
    const other = await sendOneOff(`Coaching block ${tag}${width}`, 145666);
    const arrived = await asOwner({ kind: 'bank_payment', amount: 60000, arrivedOn: today, profileId: noor.id, invoiceId: other.invoice.id });
    check(`${t}: £600 of £1,456.66 arrives`, arrived.ok, arrived.message);
    const part = await until(async () => Number((await invRow(other.invoice.id))?.paid_minor) === 60000, 40000);
    check(`${t}: kept against the invoice`, Boolean(part));
    await page.goto(`${APP}/coach/invoices/${other.invoice.id}`);
    await page.waitForSelector('.cc-money-page h1');
    await settle(page, 900);
    const five = await download(page, () => page.locator('[data-action="download-invoice"]').first().click());
    const w5 = pdfWords(five.path);
    check(`${t}: B267 a part payment reads "Paid £600.00 · Still to pay £856.66"`, w5.includes('Paid £600.00 · Still to pay £856.66') && w5.includes('Amount due'), w5.slice(0, 500));
    // What the email carried at Send: the kept file's name, one attachment.
    const sentFile = process.env.STANDIN_SENT;
    if (sentFile) {
      const mails = JSON.parse(readFileSync(sentFile, 'utf8'));
      const mail = mails.reverse().find((m) => (m.files || []).some((f) => f.startsWith(`Invoice ${number}, `)));
      check(`${t}: B266 the invoice email carried the kept PDF`, Boolean(mail) && mail.files.length === 1, JSON.stringify(mails.slice(0, 2)).slice(0, 300));
    }
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- panel: B269
async function panelPart(width) {
  const t = `panel ${width} ${PERSON[width].who} r${RUN}`;
  const made = await sendOneOff(`Panel check ${tag}${width}`, 30000);
  const row = await invRow(made.invoice.id);
  const number = row.stripe_number || row.number;
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await coachPage(page, '/coach/finances/invoices');
    const listed = page.locator('main').getByText(number, { exact: false }).first();
    await until(async () => (await listed.count()) > 0, 12000);
    await listed.click();
    const p = page.getByRole('dialog').last();
    await p.waitFor();
    await settle(page, 500);
    await shot(page, `b269-panel-${width}`);
    const openRow = p.locator('[data-action="open-invoice"]');
    const pdfRow = p.locator('[data-action="download-invoice"]');
    check(`${t}: B269 the panel has Open the invoice and Download the PDF`, (await openRow.count()) === 1 && (await pdfRow.count()) === 1, await words(p));
    const got = await download(page, () => pdfRow.click());
    check(`${t}: B269 its Download is the kept PDF`, got.name.startsWith(`Invoice ${number}, `) && got.bytes.length > 1000, got.name);
    await openRow.click();
    await page.waitForURL(new RegExp(`/coach/invoices/${made.invoice.id}`));
    await page.waitForSelector('.cc-money-page h1');
    check(`${t}: B269 Open the invoice opens its page, the panel gone`, (await page.locator('.ds-modal--shown').count()) === 0);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- back: B268
async function back(width) {
  const t = `back ${width} ${PERSON[width].who} r${RUN}`;
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await coachPage(page, '/coach/finances');
    await coachPage(page, '/coach/finances/invoices');
    const before = new URL(page.url()).pathname;
    await page.getByRole('button', { name: 'New invoice' }).first().click();
    await panel(page).waitFor();
    await panel(page).getByLabel('What is it for?').fill(`Back check ${tag}`);
    await page.waitForTimeout(600);
    await page.goBack();
    await page.waitForTimeout(900);
    const after = new URL(page.url()).pathname;
    check(`${t}: B268 Back closes New invoice`, (await page.locator('.ds-modal--shown').count()) === 0, await words(page.locator('.ds-modal--shown')));
    check(`${t}: B268 the tab under it never changes (${before})`, after === before, after);
    await shot(page, `b268-after-back-${width}`);
    await page.getByRole('button', { name: 'New invoice' }).first().click();
    await panel(page).waitFor();
    await settle(page, 800);
    check(`${t}: reopened, the words are kept`, (await panel(page).getByLabel('What is it for?').inputValue()) === `Back check ${tag}`);
    // A second Back closes it again and still stays.
    await page.goBack();
    await page.waitForTimeout(900);
    check(`${t}: B268 a second Back closes it again, on the same tab`, (await page.locator('.ds-modal--shown').count()) === 0 && new URL(page.url()).pathname === before, page.url());
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- restore: B270
async function restore(width) {
  const t = `restore ${width} ${PERSON[width].who} r${RUN}`;
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await coachPage(page, '/coach/finances/invoices');
    await page.getByRole('button', { name: 'New invoice' }).first().click();
    await panel(page).waitFor();
    const who = panel(page).getByRole('combobox', { name: 'Who is it for?' });
    await who.pressSequentially(noor.name.slice(0, 4), { delay: 50 });
    await panel(page).getByRole('option', { name: new RegExp(noor.name) }).first().click();
    await panel(page).getByLabel('What is it for?').fill(`Restored pick ${tag}${width}`);
    await panel(page).locator('[data-field]').first().waitFor().catch(() => {});
    const price = panel(page).getByLabel(/Unit price|Price/).first();
    if (await price.count()) await price.fill('120');
    await page.waitForTimeout(700);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(700);
    await page.getByRole('button', { name: 'New invoice' }).first().click();
    await panel(page).waitFor();
    await settle(page, 1200);
    await shot(page, `b270-reopened-${width}`);
    check(`${t}: the client's name is back in the box`, (await who.inputValue()) === noor.name, await who.inputValue());
    check(`${t}: B270 no suggestion list is left open`, (await panel(page).getByRole('listbox').count()) === 0, await words(panel(page)));
    // Save as a draft asks the server with the pick (New invoice's own draft isn't stood in on the stand-in, so what is
    // checked is that the form holds the client: no "Choose who it's for" under the box).
    await panel(page).getByText('Save as a draft', { exact: true }).click();
    await page.waitForTimeout(1200);
    const said = await words(panel(page));
    check(`${t}: B270 the restored pick is the pick: Save as a draft never asks who it's for`, !said.includes('Choose who it’s for'), said);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- search: B263
async function search(width) {
  const t = `search ${width} ${PERSON[width].who} r${RUN}`;
  const zone = PERSON[width].zone;
  const year = Number((await sql(`select extract(year from now() at time zone ${q(zone)})::int as y`))[0].y);
  const name = `Elena Vasquez-${tag}${width}`;
  await rest('coach_cal_items', { method: 'POST', body: { id: randomUUID(), coach_id: coach.id, kind: 'admin', calendar: 'work', title: name, starts_at: `${year + 1}-01-06T14:30:00Z`, ends_at: `${year + 1}-01-06T15:30:00Z`, time_zone: zone, busy: true } });
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await coachPage(page, '/coach');
    await page.locator('.cc-glass-btn:visible').first().click();
    const box = page.getByRole('combobox', { name: 'Search everything' });
    await box.waitFor();
    await box.fill(name);
    await page.waitForTimeout(1500);
    const found = await words(page.locator('.cc-jump'));
    await shot(page, `b263-search-${width}`);
    check(`${t}: B263 next year's calendar item reads its year`, new RegExp(`Wed 6 Jan ${year + 1}|Tue 6 Jan ${year + 1}|\\w{3} 6 Jan ${year + 1}`).test(found), found.slice(0, 400));
  } finally { await ctx.close(); }
}

try {
  for (const width of SIZES) {
    if (PARTS.has('pdf')) await pdf(width);
    if (PARTS.has('panel')) await panelPart(width);
    if (PARTS.has('back')) await back(width);
    if (PARTS.has('restore')) await restore(width);
    if (PARTS.has('search')) await search(width);
  }
} catch (e) {
  check('the suite ran to its end', false, e.message);
} finally {
  await browser.close();
}
const own = errors.filter((e) => !/ResizeObserver|Failed to fetch|Load failed/.test(e));
check('no page errors', own.length === 0, own.join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
