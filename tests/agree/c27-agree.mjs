// Cycle 27, agree (NEXT.md 9 Dec 16:22): the six items on the real screens, in the browser, on the LOCAL STAND-IN only,
// as Alex Morgan (seed part 6) with invented clients. One size a run (SIZES=1280 or 390). The page's send takes the
// stand-in answer (a local build serves no api/), as the builder's own rule 18 says.
//
//   W  B290: /coach/agreements/new with nobody chosen asks "Who is it for?" (New invoice's search); picking Hannah Brooks
//      carries on into her agreement's questions. Close the gap's New agreement, where the panel shows it, lands there too
//   R  B279: with no kept rate for Canadian dollars, the check's money row offers "Type today's rate" in place; typed,
//      it reads "C$1.75 to £1. Typed by you, <today>." and the version keeps fxSource { kind: 'typed', day }
//   S  B278: Sign and send leaves no draft Version 2; the agreement page reads "Version 1, not signed yet" and offers Send
//      a reminder now and Withdraw this agreement
//   N  B293: Samir's Edit engagement Name box reads "Per session", never "Pay as you go"
//   F  B295: an engagement fold reads "12 sessions of 60 minutes, every 2 weeks" (never "12 of 60 minutes")
//   P  B294: Finances › Pricing labels each price on a phone ("Organisations", "Personally"), the heads on a laptop
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/agree/c27-agree.mjs   (or run-suites --only c27-agree)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54520').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4420').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle27-shots/agree');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const db = standIn(API);
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 400)}` : ''}`); } };
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const words = async (page) => (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const WHO = process.env.WALKER ? `${process.env.WALKER}-` : '';
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `c27-${WHO}${name}-${SIZE}.png`) }).catch(() => {});
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const only = (process.env.ONLY || 'W,R,N,F,P').split(',');

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const session = await db.session('local-coach-owner@example.com');
const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: process.env.TZ_ID || 'Europe/London' });
await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
const today = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' }).format(new Date()).replace(',', '');

try {
  const hannah = (await db.sql(`select id from public.client_profiles where name = 'Hannah Brooks' limit 1`))[0];
  // No kept rate for Canadian dollars (B279's own case), and no draft of Hannah's left from before.
  await db.exec(`delete from public.fx_reference_rates where currency = 'CAD';
    delete from public.agreement_versions where agreement_id in (select id from public.agreements where profile_id = ${q(hannah.id)} and status = 'draft');
    delete from public.agreements where profile_id = ${q(hannah.id)} and status = 'draft';
    -- B141 (cycle 30; NEXT.md 10 Dec 00:22 answer 3): a session's price comes from the engagement only, never a
    -- package's fee, so the seed's unpriced Hannah would (rightly) be refused at Sign and send ("Add the price of a
    -- session."). She settles in Canadian dollars, so her engagement carries C$780 a session (the sweep's own figure),
    -- as a coach who has priced her would have it.
    update public.engagements set price_minor = 78000, currency = 'CAD' where profile_id = ${q(hannah.id)} and status = 'active';`).catch((e) => console.log('setup:', String(e?.message || e).slice(0, 200)));

  let agreementId = null;
  if (only.includes('W')) {
    // W: Close the gap's New agreement where the Overview shows it, else the address itself.
    await page.goto(`${APP}/coach/finances`);
    await settle(page, 1500);
    const gap = page.getByRole('button', { name: /Close the gap/ }).first();
    let viaGap = false;
    if (await gap.isVisible().catch(() => false)) {
      await gap.click();
      const na = page.getByRole('button', { name: 'New agreement' }).last();
      if (await until(() => na.isVisible(), 4000)) { await shot(page, 'gap-panel'); await na.click(); viaGap = true; }
    }
    if (!viaGap) await page.goto(`${APP}/coach/agreements/new`);
    console.log(`     (W opened ${viaGap ? 'from Close the gap' : 'by its address'})`);
    const who = page.getByRole('combobox', { name: 'Who is it for?' });
    check('W New agreement with nobody chosen asks "Who is it for?"', Boolean(await until(() => who.isVisible())), (await words(page)).slice(0, 300));
    await settle(page, 300);
    await shot(page, 'who');
    check('W its line says what to do, never a dead end', /Find the client or organisation it’s for/.test(await words(page)));
    await who.fill('Hann');
    const opt = page.getByRole('option', { name: /Hannah Brooks/ });
    await until(() => opt.isVisible());
    await shot(page, 'who-found');
    await opt.click();
    const at = await until(async () => /\/coach\/agreements\/[0-9a-f-]{36}\/edit/.test(page.url()) && page.url());
    check('W picking Hannah carries on into her agreement’s questions', Boolean(at), page.url());
    agreementId = String(at || '').match(/agreements\/([0-9a-f-]{36})/)?.[1] || null;
    await settle(page, 1200);
    await shot(page, 'carried-on');
    check('W the questions are Hannah’s', /Hannah/.test(await words(page)), (await words(page)).slice(0, 200));
  }

  if (only.includes('R') && agreementId) {
    // R: the check, with no kept rate for Canadian dollars.
    await page.goto(`${APP}/coach/agreements/${agreementId}/edit?q=check`);
    await until(async () => /Does this read right\?/.test(await words(page)));
    await settle(page, 1200);
    const typeRate = page.getByRole('button', { name: 'Type today’s rate' });
    check('R with no kept rate, the money row offers "Type today’s rate"', Boolean(await until(() => typeRate.isVisible(), 6000)), (await words(page)).slice(0, 600));
    await typeRate.scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, 'rate-missing');
    check('R the check never sends the coach to a currency question', !/currency question/.test(await words(page)));
    await typeRate.click();
    const box = page.getByLabel(/How many C\$ to £1 today\?/);
    await until(() => box.isVisible());
    await box.fill('1.75');
    await shot(page, 'rate-typing');
    await page.getByRole('button', { name: 'Keep this rate' }).click();
    const said = await until(async () => { const t = await words(page); return /C\$1\.75 to £1\. Typed by you, /.test(t) && t; });
    check(`R it reads "C$1.75 to £1. Typed by you, ${today}."`, Boolean(said) && String(said).includes(`Typed by you, ${today}.`), (await words(page)).slice(0, 600));
    await settle(page, 1500);
    await shot(page, 'rate-typed');
    // The fee: a package priced in pounds has no Canadian figure until a rate is here; the fee question shows it now.
    let fee = (await words(page)).match(/C\$[\d,]+/);
    check('R the price is in Canadian dollars at the rate typed', Boolean(fee), (await words(page)).slice(0, 600));

    // S: Sign and send, then the agreement's page.
    const send = page.getByRole('button', { name: /^Sign and send/ }).first();
    await send.click();
    await page.waitForURL(/\/(sign|sent)(\?|$)/, { timeout: 10000 }).catch(() => {});
    if (/\/sign(\?|$)/.test(page.url())) {
      await settle(page, 600);
      const typeInstead = page.getByRole('button', { name: 'Type instead' });
      if (await typeInstead.isVisible().catch(() => false)) { await typeInstead.click(); await page.waitForTimeout(300); }
      const sig = page.locator('main input[type="text"], main input:not([type])').first();
      if ((await sig.count()) && !(await sig.inputValue()).trim()) await sig.fill('Alex Morgan');
      const use = page.getByRole('button', { name: 'Use this signature' });
      if (await use.isVisible().catch(() => false)) { await use.click(); await page.waitForTimeout(400); }
      await page.getByRole('button', { name: /^Sign and send/ }).first().click();
      await page.waitForURL(/\/sent(\?|$)/, { timeout: 10000 }).catch(() => {});
    }
    check('S Sign and send opens Sent', /\/sent(\?|$)/.test(page.url()), `${page.url()} ${(await words(page)).slice(0, 300)}`);
    await settle(page, 2500);
    await shot(page, 'sent');
    const vs = await until(async () => { const r = await db.sql(`select version, status, terms->'fxSource' as src from public.agreement_versions where agreement_id = ${q(agreementId)} order by version`); return r?.some((v) => v.status === 'sent') && r; });
    check('S the send leaves no draft Version 2', Array.isArray(vs) && vs.length === 1 && vs[0].status === 'sent', JSON.stringify(vs));
    const src = vs?.[0]?.src;
    check('R the version keeps where its rate came from (typed, with its day)', src?.kind === 'typed' && /^\d{4}-\d{2}-\d{2}$/.test(String(src?.day || '')), JSON.stringify(src));
    await page.goto(`${APP}/coach/agreements/${agreementId}`);
    await until(async () => /Changes/i.test(await words(page)));
    await settle(page, 1500);
    await shot(page, 'agreement');
    const t = await words(page);
    check('S the page reads Version 1, not signed yet', /Version 1, not signed yet/i.test(t) && !/Version 2/i.test(t), t.slice(0, 300));
    check('S it offers Send a reminder now', await page.getByRole('button', { name: 'Send a reminder now' }).first().isVisible().catch(() => false));
    check('S it offers Withdraw this agreement', await page.getByRole('button', { name: 'Withdraw this agreement' }).first().isVisible().catch(() => false));
    // A reload of the builder's address after the send goes to the agreement's page, never making a draft.
    await page.goto(`${APP}/coach/agreements/${agreementId}/edit`);
    await until(async () => !/\/edit/.test(page.url()), 10000);
    await settle(page, 1200);
    const after = await db.sql(`select count(*)::int as n from public.agreement_versions where agreement_id = ${q(agreementId)} and status = 'draft'`);
    check('S the builder’s address opened later makes no draft and shows the agreement', after?.[0]?.n === 0 && /agreements\/[0-9a-f-]{36}$/.test(page.url()), `${page.url()} ${JSON.stringify(after)}`);
  }

  if (only.includes('N')) {
    const samir = (await db.sql(`select id from public.client_profiles where name = 'Samir Patel' limit 1`))[0];
    await page.goto(`${APP}/coach/clients/${samir.id}`);
    const eng = page.getByRole('button', { name: /^Engagement/ }).first();
    await until(() => eng.isVisible());
    if ((await eng.getAttribute('aria-expanded')) !== 'true') await eng.click();
    const cell = page.getByRole('button', { name: /^Name, .*Edit the engagement/ }).first();
    await until(() => cell.isVisible());
    check('N the fold names it "Per session"', /^Name, Per session\./.test(await cell.getAttribute('aria-label') || ''), await cell.getAttribute('aria-label'));
    await cell.click();
    const name = page.getByLabel('Name', { exact: true });
    await until(() => name.isVisible());
    await settle(page, 400);
    await shot(page, 'engagement-name');
    check('N Edit engagement’s Name box reads "Per session"', (await name.inputValue()) === 'Per session', await name.inputValue());
    // Saved as shown (the sweep's recommendation): the stored name becomes "Per session", and the fold still says it.
    // The seed's Samir has no price yet, which the form asks for first (as the sweep's coach typed £450).
    const price = page.getByLabel('Price of a session');
    if (await price.isVisible().catch(() => false) && !(await price.inputValue()).trim()) await price.fill('450');
    await page.getByRole('button', { name: 'Save my edit' }).click();
    const stored = await until(async () => { const r = await db.sql(`select name from public.engagements where profile_id = ${q(samir.id)} and status = 'active' limit 1`); return r?.[0]?.name === 'Per session' && r[0].name; }, 8000);
    check('N Save my edit keeps it as shown, "Per session"', stored === 'Per session', String(stored));
    await settle(page, 600);
    await shot(page, 'engagement-saved');
  }

  if (only.includes('F')) {
    const rows = await db.sql(`select p.id, p.name, e.every_weeks, e.default_minutes from public.engagements e join public.client_profiles p on p.id = e.profile_id where e.kind = 'sessions' and e.status = 'active' and coalesce(e.every_weeks, 0) > 1 and p.name = 'Elena Vasquez' limit 1`);
    const who = rows?.[0] || (await db.sql(`select p.id, p.name, e.every_weeks, e.default_minutes from public.engagements e join public.client_profiles p on p.id = e.profile_id where e.kind = 'sessions' and e.status = 'active' and coalesce(e.every_weeks, 0) > 0 limit 1`))?.[0];
    await page.goto(`${APP}/coach/clients/${who.id}`);
    const eng = page.getByRole('button', { name: /^Engagement/ }).first();
    await until(() => eng.isVisible());
    if ((await eng.getAttribute('aria-expanded')) !== 'true') await eng.click();
    const cell = page.getByRole('button', { name: /^Coaching sessions, / }).first();
    await until(() => cell.isVisible());
    await cell.scrollIntoViewIfNeeded().catch(() => {});
    await settle(page, 400);
    await shot(page, 'engagement-fold');
    const label = (await cell.innerText()).trim();
    check(`F ${who.name}'s fold reads "N sessions of ${who.default_minutes} minutes, every …"`, new RegExp(`^\\d+ sessions? of ${who.default_minutes} minutes, every (week|\\d+ weeks)$`).test(label), label);
  }

  if (only.includes('P')) {
    await page.goto(`${APP}/coach/finances/pricing`);
    await until(async () => /Update all prices/.test(await words(page)));
    await settle(page, 1200);
    await shot(page, 'pricing');
    const row = page.locator('.fin-price-row').first();
    const labels = await row.locator('.fin-price-label').evaluateAll((els) => els.map((e) => getComputedStyle(e).display));
    const head = await page.locator('.fin-price-head').first().evaluate((e) => getComputedStyle(e).display).catch(() => 'none');
    if (PHONE) {
      check('P on a phone each price carries its own label', labels.length === 2 && labels.every((d) => d !== 'none') && head === 'none', JSON.stringify({ labels, head }));
      const apart = await row.evaluate((r) => { const [a, b] = [...r.querySelectorAll('.fin-price')].map((e) => e.getBoundingClientRect()); return a && b ? Math.round(b.top - a.bottom) : null; });
      check('P the two labelled prices sit together, one under the other', apart != null && apart >= 0 && apart <= 12, String(apart));
      const empty = await page.locator('.fin-price-row .fin-price--none').evaluateAll((els) => els.map((e) => getComputedStyle(e).display));
      check('P a package with one price leaves no empty line', empty.every((d) => d === 'none'), JSON.stringify(empty));
      const gap = await page.evaluate(() => { const b = document.querySelector('.fin-ctl--pricing'); const c = b?.nextElementSibling; return b && c ? Math.round(c.getBoundingClientRect().top - b.getBoundingClientRect().bottom) : null; });
      check('P Update all prices stands 20px or more above the first card', gap != null && gap >= 20, String(gap));
    } else {
      check('P on a laptop the column heads label the prices', head !== 'none' && labels.every((d) => d === 'none'), JSON.stringify({ labels, head }));
    }
  }
} catch (e) {
  fail += 1;
  console.log(`FAIL the walk stopped: ${String(e?.message || e).slice(0, 300)}`);
  await shot(page, 'stopped');
}
check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
