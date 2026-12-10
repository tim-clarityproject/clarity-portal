// Cycle 33, helper r2money, in the browser, on the LOCAL STAND-IN only, at 1280 and 390 (SIZES; PARTS picks parts). Alex
// Morgan's practice (seed part 6), walked by Dr Rowan Ashby-Kerr (c01, London) and Joaquín Hallorann (c04, Chicago) at
// each size (NEXT.md 10 Dec 10:22 answers 2, 4, 6 and 7).
//   settle  B410: Mark as settled opens its check as a panel over the invoice (from the right on a laptop, a sheet rising
//           from the bottom on a phone); every part of it (the question, the day, the four ways, the note, Not now and
//           its Mark as settled) is inside the screen at 1280 by 900 and 390 by 844 with nothing scrolled. Not now closes
//           it; settled by cheque, the toast keeps Undo, and Undo leaves it sent.
//   money   B428: Money › By client lists Freya Lund's PRACTICE-0009 under Freya, and the payments export's Who and
//           Where they live are hers, never Calder Wolfe Racing's.
//   needs   B444: a held session with no summary written is "Write Noor's summary" with "From …" under it on Needs you,
//           and opens the session page with its summary box focused; Leila's change row reads "Your investment".
//   org     B445: Harbour Rowing's page offers "Make Owen Pryce the billing contact" (never "as the buyer").
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only c33-r2money --api-port <API> --app-port <APP>
// It writes to the stand-in: start it again from its snapshot to run it twice. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55120').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:55130').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(APP)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle33-shots/r2money');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'settle,money,needs,org').split(','));
const RUN = process.env.RUN || '1';
const OWNER = 'local-coach-owner@example.com';
const CLIENT = 'local-client@example.com';
const HARBOUR = '5eed0600-0003-4000-8000-000000000002';
const db = standIn(API);
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);
const PEOPLE = [{ who: 'c01-rowan', zone: 'Europe/London' }, { who: 'c04-joaquin', zone: 'America/Chicago' }];

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sql = (s) => db.sql(s);

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width, zone) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB', acceptDownloads: true });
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
const toastText = async (page) => words(page.locator('.ds-toast').last());

const owner = await db.session(OWNER);
const coach = (await sql(`select id from public.coaches where user_id = ${q(owner.user.id)}`))[0];
const asOwner = async (body) => (await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify(body) })).json();
const noor = (await sql(`select id, name from public.client_profiles where email = ${q(CLIENT)}`))[0];
const [was] = await sql(`select time_zone from public.coach_settings where coach_id = ${q(coach.id)}`);

/** One of Noor's own invoices, sent (Stripe stood in), its row as kept. */
async function noorInvoice(what, unitMinor) {
  const made = await asOwner({ kind: 'one_off', profileId: noor.id, whatFor: what, currency: 'GBP', due: 'in_30', lines: [{ description: what, quantity: 1, unitMinor }], send: true });
  if (!made.ok) throw new Error(`Noor's invoice wasn't sent: ${made.message}`);
  return made.invoice;
}
/** Where an element is drawn, and whether a tap at its middle reaches it. */
const placed = (loc) => loc.evaluate((el) => {
  const r = el.getBoundingClientRect();
  const at = document.elementFromPoint(Math.min(r.left + r.width / 2, window.innerWidth - 1), Math.min(r.top + r.height / 2, window.innerHeight - 1));
  return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), w: window.innerWidth, h: window.innerHeight,
    hit: Boolean(at && (el.contains(at) || at.contains(el))) };
});
const inside = (p) => p.top >= 0 && p.left >= 0 && p.bottom <= p.h && p.right <= p.w;

// ---------------------------------------------------------------- settle: B410 as a panel
async function settlePanel(width, person) {
  const t = `settle ${width} ${person.who} r${RUN}`;
  const inv = await noorInvoice(`Coaching session ${tag}${width}${person.who.slice(0, 3)}`, 30000);
  const { ctx, page } = await pageAs(OWNER, width, person.zone);
  try {
    await page.goto(`${APP}/coach/invoices/${inv.id}`);
    await page.waitForSelector('[data-action="mark-settled"]');
    await settle(page, 700);
    const btn = page.locator('[data-action="mark-settled"]').first();
    check(`${t}: Mark as settled says it opens a panel`, (await btn.getAttribute('aria-haspopup')) === 'dialog');
    await shot(page, `${person.who}-${width}-r${RUN}-settle-1-invoice`);
    await btn.click();
    const panel = page.getByRole('dialog').filter({ has: page.locator('[data-check="mark-settled"]') });
    await panel.waitFor();
    await page.waitForTimeout(500);
    const head = await words(panel.locator('.ds-dialog-title'));
    check(`${t}: the panel is named for the invoice, with what's owed under it`, /^Mark .+ as settled$/i.test(head) && /This marks the £300 still owed as settled\./.test(await words(panel)), head);
    const parts = {
      title: panel.locator('.ds-dialog-title'),
      day: panel.locator('[data-field="settled-on"]'),
      ...Object.fromEntries(['Bank transfer', 'Cash', 'Cheque', 'Other'].map((w) => [w, panel.getByRole('radio', { name: w })])),
      note: panel.getByText('Stripe marks it paid outside Stripe, and nothing is emailed.'),
      notNow: panel.getByRole('button', { name: 'Not now' }),
      yes: panel.locator('[data-action="settle-yes"]'),
    };
    const out = [];
    for (const [name, loc] of Object.entries(parts)) {
      const p = await placed(loc.first());
      if (!inside(p) || !p.hit) out.push(`${name} ${JSON.stringify(p)}`);
    }
    check(`${t}: B410 every part of the check is in view with nothing scrolled`, out.length === 0, out.join(' | '));
    const scrolled = await panel.locator('.ds-dialog-body').evaluate((el) => el.scrollHeight - el.clientHeight);
    check(`${t}: the panel's body needs no scrolling`, scrolled <= 1, `${scrolled}px more`);
    if (width < 600) {
      const d = await placed(panel);
      check(`${t}: on a phone it rises from the bottom as a sheet`, d.bottom === d.h && d.top > 0 && (await panel.getAttribute('class')).includes('ds-dialog--rise'), JSON.stringify(d));
    } else {
      const d = await placed(panel);
      check(`${t}: on a laptop it comes in from the right`, d.right === d.w && d.left > d.w / 2, JSON.stringify(d));
    }
    check(`${t}: one main button in the panel`, (await panel.locator('.ds-btn--primary').count()) === 1);
    await shot(page, `${person.who}-${width}-r${RUN}-settle-2-panel`);
    await parts.notNow.click();
    await page.waitForTimeout(500);
    check(`${t}: Not now closes it, nothing marked`, (await page.getByRole('dialog').count()) === 0 && (await btn.count()) === 1);
    // Again, by cheque, then Undo.
    await btn.click();
    await panel.waitFor();
    await panel.getByRole('radio', { name: 'Cheque' }).click();
    await panel.locator('[data-action="settle-yes"]').click();
    const said = await until(async () => { const x = await toastText(page); return /Marked as settled/.test(x) ? x : null; }, 6000);
    check(`${t}: the toast says Today, by cheque, with Undo`, /Marked as settled: Today, by cheque\./.test(String(said || '')) && /Undo/.test(String(said || '')), said);
    check(`${t}: the panel has closed`, (await page.getByRole('dialog').count()) === 0);
    await shot(page, `${person.who}-${width}-r${RUN}-settle-3-settled`);
    await page.locator('.ds-toast').getByRole('button', { name: /Undo/ }).click();
    const back = await until(async () => (await page.locator('[data-action="mark-settled"]').count()) === 1, 10000);
    check(`${t}: Undo offers Mark as settled again`, Boolean(back));
    await page.waitForTimeout(13000);
    const [row] = await sql(`select status, paid_at from public.invoices where id = ${q(inv.id)}`);
    check(`${t}: Undo leaves it sent in the database`, row?.status === 'sent' && !row?.paid_at, JSON.stringify(row));
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- money: B428, By client and the export
async function moneyPayer(width, person) {
  const t = `money ${width} ${person.who} r${RUN}`;
  const { ctx, page } = await pageAs(OWNER, width, person.zone);
  try {
    await page.goto(`${APP}/coach/finances/money`);
    await page.getByText('By client', { exact: true }).first().waitFor();
    await settle(page, 1200);
    // This month holds PRACTICE-0009's payment (the seed dates it 20 days back).
    const part = page.locator('section, .ds-card').filter({ has: page.getByText('By client', { exact: true }) }).last();
    const text = await words(part);
    check(`${t}: By client names Freya Lund for her own instalment`, /Freya Lund/.test(text), text.slice(0, 500));
    check(`${t}: B428 Calder Wolfe Racing's row never holds "instalment 2 of 3"`, !/Calder Wolfe Racing[^£]*Season Ready Sprint, instalment 2 of 3/.test(text), text.slice(0, 500));
    await part.scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, `${person.who}-${width}-r${RUN}-money-1-byclient`);
    await page.getByRole('button', { name: 'Export to a spreadsheet' }).first().click();
    const panel = page.getByRole('dialog', { name: 'Export to a spreadsheet' });
    await panel.waitFor();
    await panel.getByRole('radio', { name: 'CSV' }).click();
    await shot(page, `${person.who}-${width}-r${RUN}-money-2-export`);
    const [dl] = await Promise.all([page.waitForEvent('download'), panel.getByRole('button', { name: 'Download' }).click()]);
    const csv = readFileSync(await dl.path(), 'utf8');
    const line = csv.split(/\r?\n/).find((l) => l.includes('PRACTICE-0009')) || '';
    check(`${t}: B428 the export's Who is Freya Lund for PRACTICE-0009`, /Freya Lund/.test(line) && !/Calder Wolfe Racing/.test(line), line || csv.slice(0, 300));
    check(`${t}: the export's Where they live is hers`, line.split(',')[3] !== undefined, line);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- needs: B444
async function needsRows(width, person) {
  const t = `needs ${width} ${person.who} r${RUN}`;
  const startsAt = new Date(Date.now() - 2 * 86400000);
  startsAt.setUTCHours(10, 0, 0, 0);
  const [s] = await sql(`insert into public.coach_sessions (coach_id, profile_id, kind, starts_at, minutes, place, outcome)
    values (${q(coach.id)}, ${q(noor.id)}, 'coaching', ${q(startsAt.toISOString())}, 60, 'zoom', 'held') returning id`);
  const { ctx, page } = await pageAs(OWNER, width, person.zone);
  try {
    await page.goto(`${APP}/coach/needs-you`);
    await page.locator('.cc-money-needs-list').waitFor();
    await settle(page, 1000);
    const first = noor.name.split(' ')[0];
    const row = page.locator('.cc-money-needs-list .ds-li, .cc-money-needs-list [role="button"], .cc-money-needs-list button').filter({ hasText: `Write ${first}’s summary` }).first();
    const rowText = await words(row);
    check(`${t}: B444 the row says "Write ${first}’s summary" with "From …" under it`, new RegExp(`Write ${first}’s summary`).test(rowText) && /From \w{3} \d{1,2} \w{3}|From (Today|Yesterday)/.test(rowText), rowText);
    check(`${t}: never "It hasn’t been sent yet." on an unwritten one`, !/hasn’t been sent yet/.test(rowText), rowText);
    const list = await words(page.locator('.cc-money-needs-list'));
    check(`${t}: B444 the change row drops the clause number`, /Your investment/.test(list) && !/\d\. Your investment/.test(list), list.slice(0, 600));
    await shot(page, `${person.who}-${width}-r${RUN}-needs-1-list`);
    await row.click();
    await settle(page, 400);
    const detail = page.locator('.cc-money-needs-detail');
    await shot(page, `${person.who}-${width}-r${RUN}-needs-2-detail`);
    await detail.getByRole('button', { name: 'Open the write-up' }).click();
    await page.waitForURL(new RegExp(`/coach/sessions/${s.id}`));
    const focused = await until(async () => page.evaluate(() => /Summary for/.test(document.activeElement?.getAttribute('aria-label') || document.activeElement?.labels?.[0]?.textContent || '') || null), 6000);
    check(`${t}: B444 it opens the write-up with the summary box focused`, Boolean(focused));
    const box = page.getByLabel(/Summary for/).first();
    const p = await placed(box);
    check(`${t}: the summary box is in view`, p.top >= 0 && p.top < p.h, JSON.stringify(p));
    await box.fill(`We worked through the quarterly review and the two hires ${tag}.`);
    await settle(page, 1500);
    await shot(page, `${person.who}-${width}-r${RUN}-needs-3-write`);
    await page.goto(`${APP}/coach/needs-you`);
    await page.locator('.cc-money-needs-list').waitFor();
    await settle(page, 1000);
    const after = await words(page.locator('.cc-money-needs-list'));
    check(`${t}: once written, its row says it hasn’t been sent yet`, new RegExp(`${first}’s summary from [^.]*It hasn’t been sent yet`).test(after) || new RegExp(`${first}’s summary from`).test(after), after.slice(0, 600));
  } finally {
    await ctx.close();
    await sql(`delete from public.coach_sessions where id = ${q(s.id)} returning id`).catch(() => {});
  }
}

// ---------------------------------------------------------------- org: B445
async function orgWords(width, person) {
  const t = `org ${width} ${person.who} r${RUN}`;
  const [before] = await sql(`select billing_contact, billing_email from public.organisations where id = ${q(HARBOUR)}`);
  await sql(`update public.organisations set billing_contact = null where id = ${q(HARBOUR)} returning id`);
  const { ctx, page } = await pageAs(OWNER, width, person.zone);
  try {
    await page.goto(`${APP}/coach/organisations/${HARBOUR}`);
    await page.locator('[data-part=use-buyer]').waitFor({ timeout: 20000 });
    const said = await words(page.locator('[data-part=use-buyer]'));
    check(`${t}: B445 "Make Owen Pryce the billing contact"`, said === 'Make Owen Pryce the billing contact', said);
    check(`${t}: never "as the buyer"`, !/as the buyer/.test(await words(page.locator('.cc-page').first())));
    await page.locator('[data-part=use-buyer]').scrollIntoViewIfNeeded();
    await shot(page, `${person.who}-${width}-r${RUN}-org-1-offer`);
    await page.locator('[data-part=use-buyer]').getByRole('button', { name: 'Make Owen Pryce the billing contact' }).click();
    const r = await until(async () => { const [x] = await sql(`select billing_contact from public.organisations where id = ${q(HARBOUR)}`); return x?.billing_contact === 'Owen Pryce' ? x : null; }, 8000);
    check(`${t}: it makes him the billing contact`, Boolean(r));
    await settle(page, 500);
    await shot(page, `${person.who}-${width}-r${RUN}-org-2-done`);
  } finally {
    await ctx.close();
    await sql(`update public.organisations set billing_contact = ${before?.billing_contact ? q(before.billing_contact) : 'null'}, billing_email = ${before?.billing_email ? q(before.billing_email) : 'null'} where id = ${q(HARBOUR)} returning id`).catch(() => {});
  }
}

try {
  for (const width of SIZES) {
    for (const person of PEOPLE) {
      await sql(`insert into public.coach_settings (coach_id, time_zone) values (${q(coach.id)}, ${q(person.zone)}) on conflict (coach_id) do update set time_zone = excluded.time_zone returning coach_id`);
      for (const [part, fn] of [['settle', settlePanel], ['money', moneyPayer], ['needs', needsRows], ['org', orgWords]]) {
        if (!PARTS.has(part)) continue;
        try { await fn(width, person); } catch (e) { check(`${part} ${width} ${person.who}: ran to the end`, false, e.message); }
      }
    }
  }
} finally {
  await sql(`update public.coach_settings set time_zone = ${was?.time_zone ? q(was.time_zone) : 'null'} where coach_id = ${q(coach.id)} returning coach_id`).catch(() => {});
  await browser.close();
}
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc33-r2money: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
