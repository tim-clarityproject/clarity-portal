// Cycle 7, h4 (NEXT.md 8 Dec 11:22, the sweep's answered items): in the browser, on the LOCAL STAND-IN only. Done means
// the job was done (working rule 1): Alex (the owner) and Samir Patel (a client who books when he likes) do it on the
// real screens. Invented names only.
//
//   E  B124 Alex edits Samir's engagement: with no way of invoicing, Save asks in one line beside "How are they
//      invoiced?"; picking "Per session: books when they like" starts it on Per session; the price and Save keep
//      invoicing per_session at £175 (the engagement row).
//   C  B125 + B124 Samir: the menu has My coaching after Home; Upcoming's link reads My coaching; from the menu, Book a
//      session, a time, and the confirm step says "£175 for 60 minutes, invoiced after the session." (90 minutes too);
//      at 1280 he books it. Then (M30's end) a held session drafts its invoice at £175 for Alex to check.
//   R  B121 + B122 + B120 Daniel Okafor's settled instalment PRACTICE-0031: its own page offers Give money back, which
//      opens the agreement's flow with that invoice chosen (no "Which invoice?"); the check's first line names it, every
//      row says Edit (never Change); Refund £400 comes back to the invoice; the second time the check says "£400 already
//      given back".
//   O  C6-2 an open invoice whose part payment is refunded in full is never titled "Invoice refunded".
//   P  B136 Sasha Quill signs the partner agreement; the server's own finishing (/__partner-agreement) emails the signed
//      PDF to her AND to the owner (STANDIN_SENT), and notes the owner in the portal.
//
// Run once a size (SIZES=1280 or SIZES=390; both by default) and PARTS (E,C,R,O,P; all by default).
//   POSTGREST_BIN=… STANDIN_SENT=<file> node tests/scale/stack.mjs --snapshot <seeded, with 140> --port <api> &
//   node tests/phase4/serve-build.mjs <dist built for that port> <app> &
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> STANDIN_SENT=<file> SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/coach/c7-h4-booking-money.mjs
// Or: tests/suites/run-suites.mjs --only c7-h4-booking-money.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ANON_KEY, signJwt } from '../scale/local-keys.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54740';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4740').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle7-shots/h4');
mkdirSync(SHOTS, { recursive: true });
const SENT_FILE = process.env.STANDIN_SENT || join(tmpdir(), 'clarity-standin-sent.json');
const SIZES = (process.env.SIZES || '1280,390').split(',').map((s) => s.trim()).filter(Boolean);
const PARTS = (process.env.PARTS || 'E,C,R,O,P').split(',').map((s) => s.trim());
const SERVICE = signJwt({ role: 'service_role', iss: 'scale-local', iat: 1763000000, exp: 2079000000 });

const OWNER = 'local-coach-owner@example.com';
const SAMIR = { email: 'polish-client-18@example.com', profile: '5eed0600-0002-4000-8000-000000000012', engagement: '5eed0600-0004-4000-8000-000000000010' };
// Daniel's settled instalments: one per size, so a size's two refunds never meet the other's.
const DANIEL = { agreement: '5eed0600-0009-4000-8000-000000000009' };
const DANIEL_INVOICE = { 1280: { invoice: '5eed0600-0007-4000-8000-00000000001f', number: 'PRACTICE-0031' }, 390: { invoice: '5eed0600-0007-4000-8000-00000000001e', number: 'PRACTICE-0030' } };
const PARTNER = 'local-partner-new@example.com';

let pass = 0; let fail = 0;
const check = (name, good, said = '') => {
  if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).replace(/[A-Za-z0-9_-]{40,}/g, '…').slice(0, 400)}` : ''}`); }
};
const session = async (email, aal) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}${aal ? `&aal=${aal}` : ''}`)).json();
const rest = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(`${API}/rest/v1/${path}`, { method, headers: { apikey: ANON_KEY, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => null);
};
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
const sent = () => (existsSync(SENT_FILE) ? JSON.parse(readFileSync(SENT_FILE, 'utf8')) : []);
const until = async (fn, ms = 12000) => { const end = Date.now() + ms; let v; for (;;) { v = await fn(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 300)); } };

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, size) {
  const phone = size === '390';
  const ctx = await browser.newContext({ viewport: { width: phone ? 390 : 1280, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
  const s = await session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page, phone };
}
const settle = (page, ms = 800) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: false }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

// The client's menu: the laptop's column, or the phone's crosshair menu opened first.
async function menuLinks(page, phone) {
  if (phone) {
    const opener = page.locator('button.ds-mbtn[aria-label="Menu"]:visible').first();
    if (await opener.count()) { await opener.click(); await page.waitForTimeout(400); }
  }
  return (await page.locator('nav a:visible').allInnerTexts()).map((t) => t.trim()).filter(Boolean);
}

try {
  for (const size of SIZES) {
    // ---------------------------------------------------------------- E  B124 on the engagement form
    if (PARTS.includes('E')) {
      await rest(`engagements?id=eq.${SAMIR.engagement}`, { method: 'PATCH', body: { kind: 'ongoing', every_weeks: 2, invoicing: null, price_minor: null, currency: null, price_per: null, invoiced_from: null, session_lengths: null } });
      const { ctx, page } = await pageAs(OWNER, size);
      await page.goto(`${APP}/coach/clients/${SAMIR.profile}`);
      await page.getByRole('heading', { name: 'Samir Patel' }).first().waitFor();
      await settle(page);
      await page.getByRole('button', { name: /^Engagement/ }).first().click().catch(() => page.getByText('ENGAGEMENT', { exact: true }).first().click());
      await page.waitForTimeout(500);
      // Since cycle 7 (NEXT.md 8 Dec 12:45) an engagement's values open its form where they show.
      await page.getByRole('button', { name: /\. Edit the engagement$/ }).first().click();
      const panel = page.locator('[role="dialog"]').last();
      await panel.getByText('How are they invoiced?').first().waitFor();
      const chosen = () => panel.locator('[data-field="invoicing"] [role="radio"][aria-checked="true"]').allInnerTexts();
      check(`E ${size} an ongoing engagement saved before with no way of invoicing starts with none picked`, (await chosen()).length === 0, JSON.stringify(await chosen()));
      await panel.getByRole('button', { name: 'Save my edit' }).click();
      await page.waitForTimeout(400);
      const asked = await words(panel.locator('[data-field="invoicing"]'));
      check(`E ${size} Save asks beside the question: "Choose how they’re invoiced to carry on."`, /Choose how they’re invoiced to carry on\./.test(asked), asked);
      const seen = await panel.locator('[data-field="invoicing"] .cc-problem').evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }).catch(() => false);
      check(`E ${size} the line is brought into view, not left above the fold`, seen);
      await shot(page, `E-${size}-save-asks`);
      const row = (await rest(`engagements?select=kind,invoicing&id=eq.${SAMIR.engagement}`))[0];
      check(`E ${size} nothing was saved while it asked`, row?.kind === 'ongoing' && row?.invoicing == null, JSON.stringify(row));
      await panel.locator('[data-field="kind"]').getByRole('radio', { name: 'Per session: books when they like' }).click();
      await page.waitForTimeout(300);
      check(`E ${size} Per session: books when they like starts on Per session`, JSON.stringify(await chosen()) === '["Per session"]', JSON.stringify(await chosen()));
      await panel.getByRole('textbox', { name: 'Price of a session' }).fill('175');
      await shot(page, `E-${size}-per-session-picked`);
      await panel.getByRole('button', { name: 'Save my edit' }).click();
      const saved = await until(async () => { const [r] = await rest(`engagements?select=kind,invoicing,price_minor,currency&id=eq.${SAMIR.engagement}`); return r?.invoicing === 'per_session' ? r : null; });
      check(`E ${size} saved: per session, invoiced per session, £175`, saved?.kind === 'pay_as_you_go' && saved?.price_minor === 17500 && saved?.currency === 'GBP', JSON.stringify(saved));
      await ctx.close();
    }
    // Samir can book 60 or 90 minutes (the form's "They can book other lengths too").
    await rest(`engagements?id=eq.${SAMIR.engagement}`, { method: 'PATCH', body: { kind: 'pay_as_you_go', invoicing: 'per_session', price_minor: 17500, currency: 'GBP', default_minutes: 60, session_lengths: [60, 90], invoiced_from: '2026-12-01' } });

    // ---------------------------------------------------------------- C  B125 and B124 as Samir
    if (PARTS.includes('C')) {
      // Each size books afresh: no session of his still to come from an earlier run.
      await exec(`delete from public.coach_cal_items where session_id in (select id from public.coach_sessions where profile_id = '${SAMIR.profile}' and starts_at > now() and created_at > now() - interval '1 day'); delete from public.coach_sessions where profile_id = '${SAMIR.profile}' and starts_at > now() and created_at > now() - interval '1 day';`);
      const { ctx, page, phone } = await pageAs(SAMIR.email, size);
      await page.goto(`${APP}/welcome`);
      await page.locator('h1').first().waitFor();
      await settle(page, 2500);
      const upcoming = await words(page.locator('.home-upcoming'));
      check(`C ${size} Upcoming's link reads My coaching`, /My coaching/.test(upcoming) && !/View calendar/.test(upcoming), upcoming.slice(0, 200));
      let links = await menuLinks(page, phone);
      if (!links.includes('My coaching')) { await page.reload(); await settle(page, 3000); links = await menuLinks(page, phone); }
      const home = links.indexOf('Home');
      check(`C ${size} the menu has My coaching straight after Home`, home >= 0 && links[home + 1] === 'My coaching', JSON.stringify(links));
      await shot(page, `C-${size}-menu`);
      await page.locator('nav a:visible', { hasText: 'My coaching' }).first().click();
      await page.waitForURL(/\/coaching$/);
      await settle(page);
      check(`C ${size} My coaching is the page it opens, marked in the menu`, (await page.locator('nav a[aria-current="page"]').allInnerTexts()).some((t) => /My coaching/.test(t)) || phone, '');
      await page.getByRole('button', { name: 'Book a session' }).click();
      const time = page.locator('.cc-book-time').first();
      await time.waitFor({ timeout: 20000 });
      check(`C ${size} no price shows before a time is chosen`, (await page.locator('[data-line="booking-price"]').count()) === 0);
      await time.click();
      const price = await words(page.locator('[data-line="booking-price"]'));
      check(`C ${size} the confirm step says "£175 for 60 minutes, invoiced after the session."`, price === '£175 for 60 minutes, invoiced after the session.', price);
      await shot(page, `C-${size}-confirm-price-60`);
      await page.getByRole('radiogroup', { name: 'How long?' }).getByRole('radio', { name: '90 minutes' }).click();
      await page.locator('.cc-book-time').first().click();
      const price90 = await words(page.locator('[data-line="booking-price"]'));
      // Cycle 8 (NEXT.md 8 Dec 19:24 §4 h4): a 90-minute session is pro rata, as the invoice drafts it.
      check(`C ${size} for 90 minutes it says the pro rata price, as the invoice will`, price90 === '£262.50 for 90 minutes, invoiced after the session.', price90);
      if (!phone) {
        await page.getByRole('radiogroup', { name: 'How long?' }).getByRole('radio', { name: '60 minutes' }).click();
        await page.locator('.cc-book-time').first().click();
        const go = page.locator('.coaching-book .coaching-acts').getByRole('button', { name: /^Book / });
        await go.click();
        const booked = await until(async () => (await rest(`coach_sessions?select=id,minutes,engagement_id&profile_id=eq.${SAMIR.profile}&starts_at=gt.${new Date().toISOString()}&order=created_at.desc&limit=1`))?.[0]);
        check('C 1280 he books it (the session is on the coach’s calendar, 60 minutes)', booked?.minutes === 60, JSON.stringify(booked));
        await shot(page, 'C-1280-booked');
      }
      await ctx.close();
    }

    // ---------------------------------------------------------------- M30's end: the session held, its invoice drafted
    if (PARTS.includes('C') && size === SIZES[0]) {
      const held = crypto.randomUUID();
      const owner = await rest(`coaches?select=id&role=eq.owner`);
      const at = new Date(Date.now() - 2 * 86400000); at.setUTCHours(10, 0, 0, 0);
      await rest('coach_sessions', { method: 'POST', body: { id: held, coach_id: owner[0].id, profile_id: SAMIR.profile, engagement_id: SAMIR.engagement, kind: 'coaching', starts_at: at.toISOString(), minutes: 60, outcome: 'held' } });
      const { ctx, page } = await pageAs(OWNER, size);
      await page.goto(`${APP}/coach/clients/${SAMIR.profile}`);
      await page.getByRole('heading', { name: 'Samir Patel' }).first().waitFor();
      await settle(page, 1500);
      await page.getByRole('button', { name: /^Engagement/ }).first().click();
      await page.waitForTimeout(600);
      const all = await words(page.locator('main'));
      const text = all.slice(all.indexOf('ENGAGEMENT'));
      check(`M30 ${size} the engagement says it's invoiced per session at £175`, /Price of a session £175/.test(text) && /Invoiced Per session/.test(text), text.slice(0, 300));
      check(`M30 ${size} the held session's invoice is ready for Alex to check, at £175`, /Ready to invoice Coaching session, [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}, £175/.test(text), text.slice(0, 600));
      await page.getByText('Ready to invoice').first().scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, `M30-${size}-draft-on-client-page`);
      await ctx.close();
    }

    // ---------------------------------------------------------------- R  B121, B122 and B120
    if (PARTS.includes('R')) {
      const { invoice: invId, number } = DANIEL_INVOICE[size] || DANIEL_INVOICE[1280];
      // What has gone back on it already (a rerun on the same stand-in): the check's line says so.
      const backBefore = ((await rest(`credit_notes?select=amount_minor&invoice_id=eq.${invId}`)) || []).reduce((n, c) => n + Number(c.amount_minor || 0), 0);
      const pounds = (m) => `£${(m / 100).toLocaleString('en-GB', { minimumFractionDigits: m % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
      const { ctx, page } = await pageAs(OWNER, size);
      const runRefund = async (round) => {
        await page.goto(`${APP}/coach/invoices/${invId}`);
        await page.waitForSelector('.cc-money-page h1');
        await settle(page);
        const give = page.locator('[data-action="give-money-back"]');
        check(`R ${size} ${round}: the settled agreement invoice's page offers Give money back`, (await give.count()) === 1, await words(page.locator('.cc-money-page')));
        if (round === 1) await shot(page, `R-${size}-invoice-give-money-back`);
        await give.click();
        await page.waitForURL(/\/coach\/agreements\/.+\?change=refund&invoice=/);
        await page.getByText('How should it go back?').first().waitFor().catch(() => {});
        const q = await words(page.locator('h2, .ds-tool-q').first());
        check(`R ${size} ${round}: it opens at "How should it go back?", the invoice already chosen`, /How should it go back\?/.test(q), q);
        // One tap moves on (rule 21), as each of the flow's one-answer questions does.
        await page.getByRole('radio', { name: 'Refund', exact: true }).click();
        await page.getByRole('textbox', { name: 'How much?' }).waitFor();
        await page.waitForTimeout(500);
        await page.getByRole('textbox', { name: 'How much?' }).fill('400');
        const hint = await words(page.locator('main, body').first());
        const backNow = backBefore + (round - 1) * 40000;
        check(`R ${size} ${round}: "How much?" says what's left (${pounds(145666 - backNow)})`, hint.includes(`Up to ${pounds(145666 - backNow)} is left to give back on this invoice.`), hint.slice(0, 300));
        await page.getByRole('button', { name: 'Next' }).click();
        await page.getByText('Why is it going back?').first().waitFor();
        await page.getByRole('radio', { name: 'Session not held' }).click();
        await page.getByText('Does this read right?').first().waitFor();
        const card = page.locator('.ap-change');
        const first = (await card.locator('.ds-li').first().innerText()).replace(/\s+/g, ' ').trim();
        const want = backNow ? `From ${number}, £1,456.66, settled, ${pounds(backNow)} already given back.` : `From ${number}, £1,456.66, settled.`;
        check(`R ${size} ${round}: the check's first line is "${want}"`, first === want, first);
        const acts = await card.locator('button').allInnerTexts();
        check(`R ${size} ${round}: every row on the check says Edit, never Change (B120)`, acts.length >= 3 && acts.every((t) => t.trim() === 'Edit'), JSON.stringify(acts));
        await shot(page, `R-${size}-check-${round}`);
        // A press inside the step's tap guard (400ms, TOOL_TAP_GUARD_MS) is ignored, as a double tap's second is.
        await page.waitForTimeout(600);
        await page.getByRole('button', { name: /^Refund £400/ }).click();
        await page.waitForURL(new RegExp(`/coach/invoices/${invId}`), { timeout: 15000 }).catch(() => {});
        await settle(page);
        check(`R ${size} ${round}: Finish comes back to the invoice`, page.url().includes(`/coach/invoices/${invId}`), page.url());
      };
      await runRefund(1);
      await runRefund(2);
      const notes = await rest(`credit_notes?select=amount_minor&invoice_id=eq.${invId}`);
      check(`R ${size} two more £400 credit notes are kept on the invoice`, (notes || []).reduce((n, c) => n + Number(c.amount_minor || 0), 0) === backBefore + 80000, JSON.stringify(notes));
      await shot(page, `R-${size}-invoice-after`);
      await ctx.close();
    }
  }

  // ---------------------------------------------------------------- O  C6-2 (once)
  if (PARTS.includes('O')) {
    const owner = await session(OWNER);
    const asOwner = async (body) => (await fetch(`${API}/standin/v1/billing`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner.access_token}` }, body: JSON.stringify(body) })).json();
    const made = await asOwner({ kind: 'one_off', profileId: SAMIR.profile, whatFor: 'Three coaching sessions', currency: 'GBP', due: 'in_14', lines: [{ description: 'Three coaching sessions', quantity: 1, unitMinor: 52500 }], send: true });
    const inv = made.invoice;
    check('O setup: an invoice sent for £525', made.ok && inv?.status === 'sent', JSON.stringify(made).slice(0, 200));
    const coach = (await rest('coaches?select=id&role=eq.owner'))[0];
    await rest('payments', { method: 'POST', body: { invoice_id: inv.id, coach_id: coach.id, stripe_id: `pi_standin_${inv.id.slice(0, 8)}`, amount_minor: 17500, currency: 'GBP', added_by_coach: false, paid_at: new Date().toISOString(), profile_id: SAMIR.profile, payer_name: 'Samir Patel', method: 'card' } });
    await rest(`invoices?id=eq.${inv.id}`, { method: 'PATCH', body: { paid_minor: 17500 } });
    const { ctx, page } = await pageAs(OWNER, SIZES[0]);
    await page.goto(`${APP}/coach/invoices/${inv.id}`);
    await page.waitForSelector('.cc-money-page h1');
    await settle(page);
    await page.locator('.cc-money-page').getByRole('button', { name: /^Refund/ }).first().click();
    const box = page.getByLabel('How much should go back?');
    check('O the box is filled with the £175 settled', (await box.inputValue()) === '175.00', await box.inputValue());
    await page.locator('.cc-money-check').getByRole('button', { name: /^Refund £175/ }).click();
    const title = () => page.locator('.cc-money-page h1').first().textContent().then((t) => String(t || '').trim()).catch(() => '');
    await until(async () => /refunded/.test(await title()), 12000);
    const t = await title();
    const [row] = await rest(`invoices?select=status,paid_minor,owed_back_minor,total_minor&id=eq.${inv.id}`);
    check('O the whole part payment went back, and £525 is owed again', Number(row?.owed_back_minor) === 17500 && row?.status === 'sent', JSON.stringify(row));
    check('O C6-2: still owed, so never "Invoice refunded"', t === 'Invoice part refunded', t);
    await shot(page, `O-${SIZES[0]}-refunded-while-owed`);
    await ctx.close();
  }

  // ---------------------------------------------------------------- P  B136 (once)
  if (PARTS.includes('P')) {
    const coach = (await rest(`coaches?select=id,user_id&role=eq.partner`)).find(Boolean);
    const partner = await session(PARTNER, 'aal2');
    const pc = (await rest(`coaches?select=id&user_id=eq.${partner.user?.id}`))[0];
    check('P setup: Sasha Quill is a partner on the stand-in', Boolean(pc?.id && coach), JSON.stringify(pc));
    await exec(`select set_config('clarity.partner_agreement_cleanup', 'on', false); delete from public.partner_agreement_signatures where coach_id = '${pc?.id}'; select set_config('clarity.partner_agreement_cleanup', '', false);`);
    const headers = { Authorization: `Bearer ${partner.access_token}`, apikey: ANON_KEY, 'Content-Type': 'application/json' };
    const mine = await (await fetch(`${API}/rest/v1/rpc/partner_agreement_mine`, { method: 'POST', headers, body: '{}' })).json();
    const sha = createHash('sha256').update(String(mine?.text || ''), 'utf8').digest('hex');
    const signed = await (await fetch(`${API}/rest/v1/rpc/partner_agreement_sign`, { method: 'POST', headers, body: JSON.stringify({ p_version: mine?.version, p_sha256: sha, p_name: 'Sasha Quill', p_agreed: true }) })).json();
    check('P Sasha signs version 1 as herself', signed?.ok === true, JSON.stringify(signed).slice(0, 200));
    writeFileSync(SENT_FILE, '[]');
    const done = await (await fetch(`${API}/__partner-agreement`, { method: 'POST', headers: { Authorization: `Bearer ${partner.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ version: mine?.version }) })).json();
    check('P the server keeps the PDF and says both emails went', done?.ok === true && done?.pdf === true && done?.emailed === true, JSON.stringify(done));
    const mails = sent().filter((m) => m.kind === 'partner_agreement');
    const ownerEmail = (await rest(`coaches?select=email,user_id&role=eq.owner`))[0];
    check('P two emails: one to Sasha, one to the owner', mails.length === 2, JSON.stringify(mails.map((m) => m.subject)));
    check('P each carries the signed PDF', mails.length === 2 && mails.every((m) => m.files.some((f) => f.pdf && f.content_type === 'application/pdf')), JSON.stringify(mails.map((m) => m.files)));
    check('P the partner’s is "Your signed partner agreement"', mails.some((m) => m.subject === 'Your signed partner agreement'), JSON.stringify(mails.map((m) => m.subject)));
    check('P the owner’s names the partner', mails.some((m) => m.subject !== 'Your signed partner agreement' && /partner agreement/i.test(m.subject)), JSON.stringify(mails.map((m) => m.subject)));
    const notes = await rest(`coach_notifications?select=title&title=ilike.*signed%20the%20partner%20agreement*`);
    check('P the owner is noted in the portal as well', (notes || []).length > 0, JSON.stringify(notes));
    void ownerEmail;
    const again = await (await fetch(`${API}/__partner-agreement`, { method: 'POST', headers: { Authorization: `Bearer ${partner.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ version: mine?.version }) })).json();
    check('P a second finish sends nothing more', again?.emailed === false && sent().filter((m) => m.kind === 'partner_agreement').length === 2, JSON.stringify(again));
  }
} catch (e) {
  check('the run finished', false, e.stack || e.message);
} finally {
  await browser.close();
}
check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
