// Cycle 28 (money; NEXT.md 9 Dec 17:22), in the browser, on the LOCAL STAND-IN only, at 1280 and 390 (SIZES; PARTS picks
// parts). Alex Morgan's practice (seed part 6) walked as Dr Rowan Ashby-Kerr (c01, London) at 1280 and Joaquín Hallorann
// (c04, Chicago) at 390 (SWAP=1 the other way round), on Harbour Rowing's page. Money goes through the server's own code
// (stack.mjs runs api/_routes/coach-billing.js with Stripe stood in; its /storage/v1 keeps the files).
//   toast   B131: the 97 settled invoices the practice opens with never toast; a payment that arrives while the coach
//           looks does, and nothing on the page is under it
//   invoice B305: the Invoices card's square add, "New invoice for Harbour Rowing", opens New invoice already for
//           Harbour Rowing in its own currency; typed and saved as a draft, the draft is the organisation's
//   pdf     B266/B267 bug a: an organisation's sent invoice's PDF says "Pay online" and the ways accepted; settled, it
//           reads "Amount paid" with neither
//   export  B311: Finances' Export to a spreadsheet (CSV) ends with "Paid by", each payment's way in words
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<API> APP_URL=http://127.0.0.1:<APP> [SIZES=1280,390] [PARTS=toast,invoice,pdf,export] \
//     node --import ./tests/scores/register.mjs tests/coach/c28-money.mjs   (or tests/suites/run-suites.mjs --only c28-money)
// It writes to the stand-in: start it again from its snapshot to run it twice. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';
import { designProblems } from '../design/design-rules.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54610').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4610').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle28-shots/money');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'toast,invoice,pdf,export').split(','));
const OWNER = 'local-coach-owner@example.com';
const HARBOUR = '5eed0600-0003-4000-8000-000000000002';
const C01 = { who: 'c01-rowan', zone: 'Europe/London' };
const C04 = { who: 'c04-joaquin', zone: 'America/Chicago' };
const PERSON = process.env.SWAP === '1' ? { 1280: C04, 390: C01 } : { 1280: C01, 390: C04 };
const db = standIn(API);
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const pdfWords = (path) => String(spawnSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' }).stdout || '').replace(/\s+/g, ' ');
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width) {
  const phone = width < 600;
  const zone = PERSON[width]?.zone || 'Europe/London';
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, acceptDownloads: true });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  // New invoice's Save as a draft through the server's own code (coach-billing.js on the stand-in, Stripe stood in).
  await ctx.route('**/api/coach-billing', async (r) => {
    const a = await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: r.request().headers().authorization || '' }, body: r.request().postData() || '{}' });
    await r.fulfill({ status: 200, contentType: 'application/json', body: await a.text() });
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`) }).catch(() => {});
const panel = (page) => page.locator('.ds-modal--shown .ds-dialog').last();
const coachPage = async (page, path) => { await page.goto(`${APP}${path}`); await page.waitForSelector('.cc-app'); await settle(page, 1200); };
const download = async (page, click) => {
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), click()]);
  return { name: d.suggestedFilename(), path: await d.path() };
};
// The words drawn under the toast that aren't the toast's own (B131: "a toast never covers content").
const underToast = (page) => page.evaluate(() => {
  const t = document.querySelector('.ds-toast--shown');
  if (!t) return null;
  const b = t.getBoundingClientRect();
  const hits = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim() || n.parentElement?.closest('.ds-portal')) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) {
      if (r.right > b.left + 1 && r.left < b.right - 1 && r.bottom > b.top + 1 && r.top < b.bottom - 1) {
        const top = document.elementFromPoint(Math.min(Math.max(r.left + 1, b.left + 1), b.right - 1), Math.min(Math.max(r.top + r.height / 2, b.top + 1), b.bottom - 1));
        if (top && (t.contains(top) || top.closest('.ds-portal'))) hits.push(n.textContent.trim().slice(0, 40));
      }
    }
  }
  return hits;
});

const coachId = (await db.sql(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where u.email = ${q(OWNER)}`))[0]?.id;

try {
  for (const width of SIZES) {
    const who = PERSON[width]?.who || 'c01-rowan';
    const t = `${width} ${who}`;
    const { ctx, page } = await pageAs(OWNER, width);

    if (PARTS.has('toast')) {
      await coachPage(page, `/coach/organisations/${HARBOUR}`);
      await page.waitForTimeout(3500);
      const early = await words(page.locator('.ds-toast--shown'));
      check(`${t}: B131 the 97 settled invoices from before the visit never toast`, !/settled invoice/.test(early), early);
      await shot(page, `${width}-${who}-org-no-burst`);
      await db.exec(`insert into public.coach_notifications (coach_id, kind, title, item_kind) values (${q(coachId)}, 'payment', 'Harbour Rowing settled invoice PRACTICE-0098', 'invoice')`);
      // The bell is read every so often and when the tab is shown: shown again, as the coach comes back to the tab.
      await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); });
      const said = await until(async () => { const w = await words(page.locator('.ds-toast--shown')); return /settled invoice PRACTICE-0098/.test(w) ? w : null; }, 75000);
      check(`${t}: B131 a payment arriving while the coach looks toasts once, alone`, Boolean(said) && !/more/.test(said || ''), said);
      if (said) {
        await page.waitForTimeout(900);
        // The design check's own toast-clear (tests/design/design-rules.mjs), as tests/design/toast-clear.mjs reads it: on a
        // laptop nothing under the toast; on a phone the page keeps room for it at its foot (a docked snackbar).
        const r = await page.evaluate(designProblems, { phone: width < 600 });
        const left = r.problems.filter((x) => x.startsWith('toast-clear'));
        check(`${t}: B131 the toast covers nothing`, left.length === 0, left.join('; '));
        if (width >= 1024) {
          const under = await underToast(page);
          check(`${t}: B131 no words of the page are under the toast`, Array.isArray(under) && under.length === 0, JSON.stringify(under));
        }
        await shot(page, `${width}-${who}-org-toast`);
      }
    }

    if (PARTS.has('invoice')) {
      await coachPage(page, `/coach/organisations/${HARBOUR}`);
      const add = page.getByRole('button', { name: 'New invoice for Harbour Rowing' });
      check(`${t}: B305 the Invoices card has New invoice for Harbour Rowing`, (await add.count()) === 1);
      await add.scrollIntoViewIfNeeded();
      await shot(page, `${width}-${who}-org-invoices-card`);
      await add.click();
      const p = panel(page);
      await p.waitFor();
      const whoBox = await p.getByLabel('Who is it for?').inputValue().catch(() => '');
      check(`${t}: B305 New invoice opens already for Harbour Rowing`, whoBox === 'Harbour Rowing', whoBox);
      const cur = await words(p.locator('[data-field="invoice-currency"]'));
      check(`${t}: B305 in the organisation's own currency`, /Pounds|GBP|£/.test(cur), cur);
      await p.getByLabel('What is it for?').fill('Squad leadership workshop, January');
      await p.getByLabel('Description').first().fill('Workshop day for the coaching staff');
      await p.getByLabel('Unit price').first().fill('1200');
      await shot(page, `${width}-${who}-org-new-invoice`);
      const before = Number((await db.sql(`select count(*)::int as n from public.invoices where organisation_id = ${q(HARBOUR)} and status = 'draft'`))[0]?.n || 0);
      await p.getByRole('button', { name: 'Save as a draft' }).click().catch(() => p.getByText('Save as a draft').click());
      const made = await until(async () => {
        const r = await db.sql(`select count(*)::int as n from public.invoices where organisation_id = ${q(HARBOUR)} and status = 'draft'`);
        return Number(r[0]?.n || 0) > before;
      }, 20000);
      check(`${t}: B305 the draft is Harbour Rowing's`, Boolean(made));
      await settle(page, 600);
      await shot(page, `${width}-${who}-org-invoice-saved`);
    }

    if (PARTS.has('pdf')) {
      const inv = (await db.sql(`select id, stripe_number from public.invoices where status = 'sent' and kind = 'org_hours' order by created_at limit 1`))[0];
      if (!inv) check(`${t}: an organisation's sent invoice to read`, false);
      else {
        await coachPage(page, `/coach/invoices/${inv.id}`);
        await shot(page, `${width}-${who}-invoice-sent`);
        const owed = await download(page, () => page.locator('[data-action="download-invoice"]').first().click());
        const w1 = pdfWords(owed.path);
        check(`${t}: bug a, the owed PDF says Pay online and the ways accepted`, /Pay online/.test(w1) && /Card and bank transfer are accepted through Pay online\./.test(w1), w1.slice(0, 300));
        await db.exec(`update public.invoices set status = 'paid', paid_minor = total_minor, paid_at = now() where id = ${q(inv.id)}`);
        await coachPage(page, `/coach/invoices/${inv.id}`);
        const paid = await download(page, () => page.locator('[data-action="download-invoice"]').first().click());
        const w2 = pdfWords(paid.path);
        check(`${t}: bug a and b, settled it reads Amount paid, with no Pay online or ways`, /Amount paid/i.test(w2) && !/Pay online/.test(w2) && !/Amount due/i.test(w2), w2.slice(0, 300));
        await shot(page, `${width}-${who}-invoice-paid`);
        // Put back for the other size.
        await db.exec(`update public.invoices set status = 'sent', paid_minor = 0, paid_at = null where id = ${q(inv.id)}`);
      }
    }

    if (PARTS.has('export')) {
      await coachPage(page, '/coach/finances/money');
      await page.getByText('Export to a spreadsheet', { exact: true }).first().click();
      const p = panel(page);
      await p.waitFor();
      await p.getByRole('radio', { name: 'CSV' }).click().catch(() => p.getByText('CSV', { exact: true }).click());
      await shot(page, `${width}-${who}-export`);
      const got = await download(page, () => p.getByRole('button', { name: 'Download' }).click());
      const csv = readFileSync(got.path, 'utf8').replace(/^﻿/, '');
      const [head, ...rows] = csv.trim().split(/\r?\n/);
      check(`${t}: B311 the export's last column is Paid by`, /,Paid by$/.test(head), head);
      check(`${t}: B311 each payment says how it was paid`, rows.length === 0 || rows.filter((r) => /,Payment,/.test(r)).every((r) => /,(Card|Bank transfer|Cheque|Cash|Other|Through Stripe)$/.test(r)), rows.slice(0, 3).join(' | '));
    }
    await ctx.close();
  }
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
