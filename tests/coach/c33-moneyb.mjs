// Cycle 33, helper moneyb, in the browser, on the LOCAL STAND-IN only, at 1280 and 390 (SIZES; PARTS picks parts). Alex
// Morgan's practice (seed part 6), walked by Dr Rowan Ashby-Kerr (c01, London) and Joaquín Hallorann (c04, Chicago) at
// each size, with an invented club, Wrenfield Netball Club, funding Noor's coaching (its billing contact, Hattie Brook).
// Every money job goes through the server's own code (stack.mjs runs api/_routes/coach-billing.js with Stripe and the
// email stood in; what it would email is written to STANDIN_SENT).
//   refund  B420: the club's invoice, settled by card, part refunded from its page with "Email … the credit note" ticked:
//           one email, to the billing contact, with the credit note's PDF; the title reads "Invoice part refunded" at
//           once, with every read of the database held back for 15 seconds (no "Invoice settled" 12 seconds on).
//   lower   B420: another of the club's invoices, Lower what's owed with the tick: one email, to the billing contact,
//           with the PDF, naming the credit note the page shows.
//   words   B436: an invoice 4 days overdue: "Settled" reads "Not yet" and the Due row says "4 days overdue"; once
//           settled, nothing on its page says overdue. B435: one voided from its page shows no due date at all.
//   list    B431: Finances › Invoices keeps "Due …" and "4 days overdue" on each row's second line (checked at 390 too).
//   settle  B410: on the invoice's page Mark as settled opens its check and the check comes into view (at 390 the check
//           was below the fold); the button stays, outlined, aria-expanded="true", aria-controls naming the check.
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only c33-moneyb --api-port <API> --app-port <APP>
// It writes to the stand-in: start it again from its snapshot to run it twice. Browsers are muted (register.mjs).
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55120').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:55130').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)/.test(APP)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle33-shots/moneyb');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'refund,lower,words,list,settle').split(','));
const RUN = process.env.RUN || '1';
const SENT = process.env.STANDIN_SENT || join(tmpdir(), 'clarity-standin-sent.json');
const OWNER = 'local-coach-owner@example.com';
const CLIENT = 'local-client@example.com';
const db = standIn(API);
const tag = Date.now().toString(26).replace(/[0-9]/g, (d) => 'qrstuvwxyz'[d]).slice(-4);
const PEOPLE = [{ who: 'c01-rowan', zone: 'Europe/London' }, { who: 'c04-joaquin', zone: 'America/Chicago' }];

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sql = (s) => db.sql(s);
const sentNow = () => { try { return JSON.parse(readFileSync(SENT, 'utf8')); } catch { return []; } };

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width, zone) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB' });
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
// The title's own words (drawn in Nekst capitals by CSS, so innerText would read them in capitals).
const title = async (page) => String(await page.locator('.cc-money-page h1').first().textContent().catch(() => '')).replace(/\s+/g, ' ').trim();

const owner = await db.session(OWNER);
const coach = (await sql(`select id from public.coaches where user_id = ${q(owner.user.id)}`))[0];
const asOwner = async (body) => (await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify(body) })).json();
const noor = (await sql(`select id, name from public.client_profiles where email = ${q(CLIENT)}`))[0];
const [was] = await sql(`select time_zone from public.coach_settings where coach_id = ${q(coach.id)}`);
const BILLING = `accounts.wrenfield.${tag}@example.com`;
const club = (await sql(`insert into public.organisations (name, created_by, billing_contact, billing_email, time_zone)
  values (${q(`Wrenfield Netball Club ${tag}`)}, ${q(owner.user.id)}, 'Hattie Brook', ${q(BILLING)}, 'Europe/London') returning id, name`))[0];

/** One of the club's invoices for Noor's coaching, sent (Stripe stood in), its row as kept. */
async function clubInvoice(what, unitMinor, due = 'in_30') {
  const made = await asOwner({ kind: 'one_off', profileId: noor.id, organisationId: club.id, whatFor: what, currency: 'GBP', due, lines: [{ description: what, quantity: 1, unitMinor }], send: true });
  if (!made.ok) throw new Error(`the club's invoice wasn't sent: ${made.message}`);
  return made.invoice;
}
/** Settled by card, as Stripe's webhook records it (the stand-in has no Stripe): the payment its refund goes back to. */
async function paidByCard(inv) {
  await sql(`update public.invoices set status = 'paid', paid_minor = total_minor, paid_at = now() where id = ${q(inv.id)} returning id`);
  await sql(`insert into public.payments (invoice_id, coach_id, stripe_id, amount_minor, currency, added_by_coach, paid_at, profile_id, payer_name, method)
    values (${q(inv.id)}, ${q(coach.id)}, ${q(`pi_c33_${inv.id.slice(0, 12)}`)}, ${Number(inv.total_minor)}, 'GBP', false, now(), ${q(noor.id)}, ${q(inv.payer_name || '')}, 'card') returning id`);
}
const mailsSince = (before, re) => sentNow().slice(before).filter((m) => String(m.to).toLowerCase() === BILLING.toLowerCase() && re.test(String(m.subject || '')));

// ---------------------------------------------------------------- refund: B420
async function refundPart(width, person) {
  const t = `refund ${width} ${person.who} r${RUN}`;
  const inv = await clubInvoice(`Team coaching day ${tag}${width}${person.who.slice(0, 3)}`, 60000);
  await paidByCard(inv);
  const { ctx, page } = await pageAs(OWNER, width, person.zone);
  try {
    await page.goto(`${APP}/coach/invoices/${inv.id}`);
    await page.waitForSelector('.cc-money-page h1');
    await until(async () => (await title(page)) === 'Invoice settled', 10000);
    check(`${t}: opens "Invoice settled"`, (await title(page)) === 'Invoice settled', await title(page));
    await page.locator('.cc-money-page').getByRole('button', { name: /^Refund/ }).first().click();
    const box = page.getByLabel('How much should go back?');
    await box.fill('300.00');
    const tick = page.getByRole('checkbox', { name: /^Email .+ the credit note$/ });
    check(`${t}: "Email … the credit note" ticked`, (await tick.getAttribute('aria-checked')) === 'true');
    await shot(page, `${person.who}-${width}-r${RUN}-refund-1-check`);
    const before = sentNow().length;
    // Every read of the database held back for 15 seconds from the press: the title must turn from the answer alone.
    await page.route('**/rest/v1/**', async (route) => { if (route.request().method() === 'GET') await new Promise((r) => setTimeout(r, 15000)); await route.continue().catch(() => {}); });
    const pressed = Date.now();
    await page.locator('.cc-money-check').getByRole('button', { name: /^Refund/ }).click();
    const turned = await until(async () => (await title(page)) === 'Invoice part refunded', 6000);
    const took = Date.now() - pressed;
    check(`${t}: "Invoice part refunded" at once, never "Invoice settled" on (${took} ms)`, Boolean(turned) && took < 6000, await title(page));
    const row = await until(async () => /Refunded £300/.test(await words(page.locator('.cc-money-facts'))), 4000);
    check(`${t}: its credit note row shows at once`, Boolean(row), await words(page.locator('.cc-money-facts')));
    await page.unroute('**/rest/v1/**');
    await shot(page, `${person.who}-${width}-r${RUN}-refund-2-done`);
    const mails = await until(async () => { const m = mailsSince(before, /refund/i); return m.length ? m : null; }, 8000) || [];
    check(`${t}: one email, to the billing contact`, mails.length === 1, JSON.stringify(sentNow().slice(before).map((m) => [m.to, m.subject])));
    check(`${t}: with the credit note's PDF`, mails.length === 1 && (mails[0].files || []).length === 1 && /^Credit note .+\.pdf$/i.test(mails[0].files[0]) && mails[0].fileBytes?.[0] > 1000, JSON.stringify(mails[0]?.files));
    const [note] = await sql(`select number from public.credit_notes where invoice_id = ${q(inv.id)}`);
    check(`${t}: the email names the credit note kept`, mails.length === 1 && note?.number && mails[0].files[0].includes(note.number), `${note?.number} / ${mails[0]?.files?.[0]}`);
    const toOthers = sentNow().slice(before).filter((m) => /noor|local-client/i.test(String(m.to)));
    check(`${t}: nothing to Noor`, toOthers.length === 0, JSON.stringify(toOthers.map((m) => m.to)));
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- lower: B420
async function lowerOwed(width, person) {
  const t = `lower ${width} ${person.who} r${RUN}`;
  const inv = await clubInvoice(`Board coaching ${tag}${width}${person.who.slice(0, 3)}`, 90000);
  const { ctx, page } = await pageAs(OWNER, width, person.zone);
  try {
    await page.goto(`${APP}/coach/invoices/${inv.id}`);
    await page.waitForSelector('.cc-money-page h1');
    await settle(page, 600);
    await page.locator('.cc-money-page').getByRole('button', { name: /^Lower what’s owed/ }).first().click();
    await page.getByLabel('How much should come off?').fill('300.00');
    await page.getByRole('radiogroup', { name: /Why is it coming off/ }).getByRole('radio', { name: 'A discount agreed' }).click();
    await shot(page, `${person.who}-${width}-r${RUN}-lower-1-check`);
    const before = sentNow().length;
    await page.getByRole('button', { name: /^Take off/ }).first().click();
    const shown = await until(async () => { const w = await words(page.locator('.cc-money-facts')); return /Lowered by £300/.test(w) ? w : null; }, 6000);
    check(`${t}: the credit note shows on the invoice at once`, Boolean(shown), await words(page.locator('.cc-money-facts')));
    await shot(page, `${person.who}-${width}-r${RUN}-lower-2-done`);
    const mails = await until(async () => { const m = mailsSince(before, /is now/i); return m.length ? m : null; }, 8000) || [];
    check(`${t}: one email, to the billing contact`, mails.length === 1, JSON.stringify(sentNow().slice(before).map((m) => [m.to, m.subject])));
    check(`${t}: with the credit note's PDF`, mails.length === 1 && (mails[0].files || []).length === 1 && /^Credit note .+\.pdf$/i.test(mails[0].files[0]), JSON.stringify(mails[0]?.files));
    const [note] = await sql(`select number from public.credit_notes where invoice_id = ${q(inv.id)}`);
    const pageNumber = /Credit note (\S+?)[,\s]/.exec(String(shown || ''))?.[1] || '';
    check(`${t}: the page, the kept note and the email name one credit note`, Boolean(note?.number) && pageNumber === note.number && mails[0]?.files?.[0]?.includes(note.number), `${pageNumber} / ${note?.number} / ${mails[0]?.files?.[0]}`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- words: B436 and B435
async function wordsRight(width, person) {
  const t = `words ${width} ${person.who} r${RUN}`;
  const late = await clubInvoice(`Late season review ${tag}${width}${person.who.slice(0, 3)}`, 40000);
  await sql(`update public.invoices set due_on = (now() at time zone 'Europe/London')::date - 4 where id = ${q(late.id)} returning id`);
  const voidMe = await clubInvoice(`Spring camp ${tag}${width}${person.who.slice(0, 3)}`, 50000);
  const { ctx, page } = await pageAs(OWNER, width, person.zone);
  try {
    await page.goto(`${APP}/coach/invoices/${late.id}`);
    await page.waitForSelector('.cc-money-page h1');
    await settle(page, 800);
    const facts = await words(page.locator('.cc-money-facts'));
    check(`${t}: B436 the Due row says how late it is`, /Due .*4 days overdue/.test(facts), facts);
    check(`${t}: B436 Settled reads "Not yet"`, /Settled Not yet/.test(facts) && !/Settled \S* ?4 days overdue/.test(facts), facts);
    await shot(page, `${person.who}-${width}-r${RUN}-words-1-overdue`);
    await sql(`update public.invoices set status = 'paid', paid_minor = total_minor, paid_at = now() where id = ${q(late.id)} returning id`);
    await page.reload();
    await page.waitForSelector('.cc-money-page h1');
    await until(async () => (await title(page)) === 'Invoice settled', 10000);
    const paidWords = await words(page.locator('.cc-money-page'));
    check(`${t}: B436 settled, nothing on its page says overdue`, !/overdue/i.test(paidWords), paidWords);
    await shot(page, `${person.who}-${width}-r${RUN}-words-2-settled`);
    await page.goto(`${APP}/coach/invoices/${voidMe.id}`);
    await page.waitForSelector('.cc-money-page h1');
    await settle(page, 600);
    const dueBefore = await words(page.locator('.cc-money-facts'));
    check(`${t}: before the void it shows its due day`, /\bDue\b/.test(dueBefore), dueBefore);
    await page.locator('.cc-money-page').getByRole('button', { name: /^Void this invoice/ }).first().click();
    await page.locator('.cc-money-check').getByRole('button', { name: 'Void this invoice' }).click();
    await until(async () => (await title(page)) === 'Invoice voided', 10000);
    const after = await words(page.locator('.cc-money-facts'));
    check(`${t}: B435 voided, no due date`, (await title(page)) === 'Invoice voided' && !/\bDue\b/.test(after), after);
    check(`${t}: B435 it says nothing is owed`, /Voided, nothing is owed/.test(after), after);
    const toast = await until(async () => { const w = await words(page.locator('.ds-toast').last()); return /Voided/.test(w) ? w : null; }, 5000);
    check(`${t}: the void's toast says the club was told, once`, /has been told by email\./.test(String(toast || '')) && !/email saying so by email/.test(String(toast || '')), toast);
    await shot(page, `${person.who}-${width}-r${RUN}-words-3-voided`);
    await page.reload();
    await page.waitForSelector('.cc-money-page h1');
    await settle(page, 600);
    const reread = await words(page.locator('.cc-money-facts'));
    check(`${t}: B435 still no due date after a reload`, !/\bDue\b/.test(reread), reread);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- list: B431
async function listKeepsDue(width, person) {
  const t = `list ${width} ${person.who} r${RUN}`;
  const soon = await clubInvoice(`Coach education evening ${tag}${width}${person.who.slice(0, 3)}`, 35000, 'in_14');
  const late = await clubInvoice(`Umpire workshop ${tag}${width}${person.who.slice(0, 3)}`, 45000);
  await sql(`update public.invoices set due_on = (now() at time zone 'Europe/London')::date - 4 where id = ${q(late.id)} returning id`);
  const { ctx, page } = await pageAs(OWNER, width, person.zone);
  try {
    await page.goto(`${APP}/coach/finances/invoices`);
    await page.waitForSelector('.fin-row');
    await settle(page, 900);
    const rowOf = (what) => page.locator('.fin-row').filter({ hasText: what }).first();
    // What a person sees: the grey line's parts still drawn (a part left out is display: none).
    const seen = (what) => rowOf(what).locator('.fin-row-facts > span').evaluateAll((spans) => spans.filter((s) => s.offsetParent !== null && getComputedStyle(s).display !== 'none').map((s) => s.textContent));
    const soonSeen = await until(async () => { const s = await seen(`Coach education evening ${tag}`); return s.length ? s : null; }, 8000) || [];
    const lateSeen = await seen(`Umpire workshop ${tag}`);
    check(`${t}: B431 a row due soon keeps "Due …"`, soonSeen.some((s) => /^Due \w{3} \d{1,2} \w{3}$/.test(s)), JSON.stringify(soonSeen));
    check(`${t}: B431 an overdue row keeps "4 days overdue"`, lateSeen.includes('4 days overdue'), JSON.stringify(lateSeen));
    // At 390 a long payer's name ("Wrenfield Netball Club …") is left out before the due date (B431); a short one stays (c31-money).
    if (width >= 600) check(`${t}: B377 the payer stays beside it`, soonSeen.some((s) => /Wrenfield Netball Club/.test(s)) && lateSeen.some((s) => /Wrenfield Netball Club/.test(s)), JSON.stringify([soonSeen, lateSeen]));
    if (width < 600) {
      const lines = await rowOf(`Coach education evening ${tag}`).locator('.fin-row-facts').evaluate((el) => Math.round(el.getBoundingClientRect().height / (parseFloat(getComputedStyle(el).lineHeight) || 19)));
      check(`${t}: B431 on a phone the row is still two lines (its title, one grey line)`, lines <= 1, `${lines} grey lines`);
    }
    await rowOf(`Coach education evening ${tag}`).scrollIntoViewIfNeeded();
    await shot(page, `${person.who}-${width}-r${RUN}-list-1-invoices`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- settle: B410
async function settleInView(width, person) {
  const t = `settle ${width} ${person.who} r${RUN}`;
  const inv = await clubInvoice(`Captains' session ${tag}${width}${person.who.slice(0, 3)}`, 30000);
  const { ctx, page } = await pageAs(OWNER, width, person.zone);
  try {
    await page.goto(`${APP}/coach/invoices/${inv.id}`);
    await page.waitForSelector('[data-action="mark-settled"]');
    await settle(page, 700);
    const btn = page.locator('[data-action="mark-settled"]').first();
    check(`${t}: Mark as settled says it opens something`, (await btn.getAttribute('aria-expanded')) === 'false' && Boolean(await btn.getAttribute('aria-controls')));
    await shot(page, `${person.who}-${width}-r${RUN}-settle-1-before`);
    await btn.click();
    await page.waitForTimeout(700);
    const box = page.locator('[data-check="mark-settled"]');
    const inView = await box.evaluate((el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), h: window.innerHeight }; });
    check(`${t}: B410 the check comes into view`, inView.top < inView.h - 120, JSON.stringify(inView));
    check(`${t}: the button stays, aria-expanded="true", naming the check`, (await btn.getAttribute('aria-expanded')) === 'true' && (await btn.getAttribute('aria-controls')) === await box.getAttribute('id'));
    const mains = await page.locator('.cc-money-page .ds-btn--primary:visible').count();
    check(`${t}: one main button while the check is open`, mains === 1, `${mains} main buttons`);
    const question = await words(box);
    check(`${t}: the check asks when, with Today`, /When was it settled\?/.test(question) && /Today/.test(question), question.slice(0, 200));
    await shot(page, `${person.who}-${width}-r${RUN}-settle-2-open`);
    // Pressed again, it moves to the check, so the check's own Mark as settled is in view too, never a press that does nothing.
    await btn.click();
    await page.waitForTimeout(500);
    // In view and not under the phone's bottom bar: what is drawn at its middle is the button itself.
    const yes = await page.locator('[data-action="settle-yes"]').evaluate((el) => { const r = el.getBoundingClientRect(); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { bottom: Math.round(r.bottom), h: window.innerHeight, hit: Boolean(at && el.contains(at)) }; });
    check(`${t}: B410 pressed again, the check's own button is in view`, yes.bottom <= yes.h && yes.hit, JSON.stringify(yes));
    check(`${t}: pressed again, the check stays open`, (await box.count()) === 1 && (await btn.getAttribute('aria-expanded')) === 'true');
    await shot(page, `${person.who}-${width}-r${RUN}-settle-3-again`);
    await box.getByRole('button', { name: 'Not now' }).click().catch(async () => { await box.getByText('Not now').click(); });
    await page.waitForTimeout(300);
    check(`${t}: Not now closes it; the button is main again`, (await btn.getAttribute('aria-expanded')) === 'false' && (await btn.getAttribute('class')).includes('ds-btn--primary'));
  } finally { await ctx.close(); }
}

try {
  for (const width of SIZES) {
    for (const person of PEOPLE) {
      await sql(`insert into public.coach_settings (coach_id, time_zone) values (${q(coach.id)}, ${q(person.zone)}) on conflict (coach_id) do update set time_zone = excluded.time_zone returning coach_id`);
      for (const [part, fn] of [['refund', refundPart], ['lower', lowerOwed], ['words', wordsRight], ['list', listKeepsDue], ['settle', settleInView]]) {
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
console.log(`\nc33-moneyb: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
