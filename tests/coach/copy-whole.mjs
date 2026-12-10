// One Copy that copies everything (build list CW; NEXT.md 7 Dec, 20:18), in the browser on the LOCAL STAND-IN only, at
// 1280 and 390. Done means the job was done (working rule 1): each Copy is pressed as a coach would, the clipboard is
// read back (Chromium's clipboard permissions granted), and then what was copied is used as the person receiving it
// would use it, in a fresh signed-out browser: the link opened, the code typed, the tool open.
//
//   1  Search › Send a tool › Someone new › Get unstuck (CM: Guests left the menu): "Copy link and code" puts "Get
//      unstuck, from Alex Morgan: <link> Your access code: ABC234" on the clipboard, the one Copy on the panel; "Email it
//      to Gwen" is the portal's own send now (tests/coach/cm-send-tool.mjs reads the email), never a mailto. Signed out,
//      the copied link with the copied code opens Get unstuck at its first question.
//   2  A Health Check partner (Rowan Pell) sends a Health Check: "Copy link and code" puts "Strategic Alignment Health
//      Check, from Rowan Pell: <link> Your access code: …" on the clipboard. Signed out, the link and code open its first
//      question.
//   3  Settings › Booking › Make a single-use link: Create the link copies "Book your Discovery call with Alex Morgan:
//      <link> It works once.", and Copy link copies the same. Signed out, the link offers times and books once.
//   4  A client's Links to send (Sam Carter): the invoice's Copy link copies the whole message with Stripe's link; the
//      agreement's Copy link copies the whole one-click address, which opens his agreement signed out.
//   5  Make new codes (Sign-in security, the authenticator stood in by tests/signin/coachWorld.mjs): Copy puts all ten
//      codes on the clipboard, in the order shown.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54650 APP_URL=http://127.0.0.1:4667 [SIZES=1280,390] [SHOTS=<folder>] \
//     node --import ./tests/scores/register.mjs tests/coach/copy-whole.mjs
//   (or through the runner: tests/suites/run-suites.mjs --only copy-whole)
// Everything it makes is for an address at copy-whole-suite.invalid (or the name "Jordan Copywell") and is deleted at
// the end. Prints page words and counts only, never a token, a code or a whole link.
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { invoiceShareText } from '../../src/lib/oneClick/share.js';
import { makeWorld, M26_KEY } from '../signin/coachWorld.mjs';
import { totp } from '../signin/totp.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54650';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4667').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) {
  console.error('The copy suite runs on the local stand-in only.');
  process.exit(2);
}
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const SHOTS = process.env.SHOTS || join(tmpdir(), 'clarity-copy-whole');
mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';
const PARTNER = 'local-partner@example.com';
const SAM = '5eed0600-0002-4000-8000-000000000001';
const DOMAIN = 'copy-whole-suite.invalid';
const VISITOR = 'Jordan Copywell';
const WEEK = JSON.stringify(Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri'].map((d) => [d, { from: '09:00', to: '17:00' }])));

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json();
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
let pass = 0; let fail = 0;
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`  ok ${name}`); } else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
// What is printed of a copied message: its shape, never the link's token or the code.
const shape = (t) => String(t || '').replace(/[0-9a-f]{32,}|[A-Za-z0-9_-]{30,}/g, '<token>').replace(/code: [A-Z2-9]{6}/, 'code: <code>');
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));

const owner = (await sql(`select c.id, c.full_name, c.display_first_name from public.coaches c join auth.users u on u.id = c.user_id where u.email = '${OWNER}' and c.role = 'owner'`))[0];
const partner = (await sql(`select c.id, c.full_name from public.coaches c join auth.users u on u.id = c.user_id where u.email = '${PARTNER}' and c.role = 'partner'`))[0];
if (!owner || !partner) { console.error('The stand-in needs seed parts 5 and 6 (Alex Morgan’s practice and the signed partner).'); process.exit(2); }
const cleanUp = () => exec(`delete from public.guest_link_attempts where link_id in (select id from public.guest_links where for_email like '%@${DOMAIN}');
  delete from public.guest_copy_sends where link_id in (select id from public.guest_links where for_email like '%@${DOMAIN}');
  delete from public.guest_items where link_id in (select id from public.guest_links where for_email like '%@${DOMAIN}');
  delete from public.guest_visits where link_id in (select id from public.guest_links where for_email like '%@${DOMAIN}');
  delete from public.guest_links where for_email like '%@${DOMAIN}';
  delete from public.alignment_sessions where respondent_email like '%@${DOMAIN}';
  delete from public.coach_bookings where link_id in (select id from public.coach_booking_links where for_name like '${VISITOR}%');
  delete from public.coach_booking_links where for_name like '${VISITOR}%';
  delete from public.coach_leads where email like '%@${DOMAIN}';`);
await cleanUp();
// The single-use link for someone who isn't a client offers the Open for calls times: a weekday week, nothing painted.
await exec(`update public.coach_settings set booking = coalesce(booking, '{}'::jsonb) || jsonb_build_object('open_hours', '${WEEK}'::jsonb) where coach_id = '${owner.id}';`);

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function contextFor(width, { email = null, world = null } = {}) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: 'Europe/London', locale: 'en-GB', serviceWorkers: 'block' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: APP });
  if (world) await world.attach(ctx, { signedOut: false, aal: 'aal2' });
  else if (email) {
    const s = await sessionOf(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(`${width}: ${String(e.message).slice(0, 160)}`));
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  const clear = () => page.evaluate(() => navigator.clipboard.writeText(''));
  return { ctx, page, clipboard, clear };
}
const linkIn = (words) => ((/(https?:\/\/\S+)/.exec(words) || [])[1] || '').replace(/[.,]$/, '');
const codeIn = (words) => (/Your access code: ([A-Z2-9]{6})$/.exec(words) || [])[1] || '';

try {
  for (const width of SIZES) {
    // ---------------------------------------------------------------- 1. a guest link from Guests
    {
      const { ctx, page, clipboard, clear } = await contextFor(width, { email: OWNER });
      await page.goto(`${APP}/coach`);
      await page.locator('#cc-main[data-first-screen="ready"]').waitFor({ timeout: 30000 }).catch(() => {});
      await settle(page);
      await page.getByRole('button', { name: 'Search', exact: true }).first().click();
      await page.getByRole('combobox', { name: 'Search everything' }).fill('Send a tool');
      await page.getByRole('option', { name: /^Send a tool/ }).first().click();
      const panel = page.getByRole('dialog').last();
      await panel.getByRole('button', { name: 'Make the link' }).waitFor();
      await panel.getByRole('radio', { name: 'Someone new' }).click();
      await panel.getByRole('radio', { name: /Get unstuck/ }).click();
      await panel.getByLabel('What’s their name?').fill('Gwen');
      await panel.getByLabel('What’s their email?').fill(`gwen.${width}@${DOMAIN}`);
      await panel.getByRole('button', { name: 'Make the link' }).click();
      await panel.locator('.ds-address').first().waitFor({ timeout: 15000 });
      const shown = (await panel.locator('.ds-address').first().innerText()).trim();
      const code = (await panel.getByText(/^[A-Z2-9]{6}$/).first().innerText().catch(() => '')).trim();
      check(`${width} guest link: one Copy on the panel, "Copy link and code"`, await panel.getByRole('button', { name: /^Copy/ }).count() === 1 && await panel.getByRole('button', { name: 'Copy link and code' }).count() === 1);
      await clear();
      await panel.getByRole('button', { name: 'Copy link and code' }).click();
      await page.waitForTimeout(400);
      const words = await clipboard();
      check(`${width} guest link: the clipboard holds the whole message, the tool and the coach named`, words === `Get unstuck, from ${owner.full_name}: ${shown} Your access code: ${code}` && code.length === 6, shape(words));
      check(`${width} guest link: "Email it to Gwen" is the portal's own send, never a mailto`, await panel.getByRole('button', { name: 'Email it to Gwen' }).count() === 1 && await panel.locator('[data-href^="mailto:"], a[href^="mailto:"]').count() === 0);
      await page.screenshot({ path: join(SHOTS, `cw-guest-copied-${width}.png`) });
      await ctx.close();

      // Signed out, as Gwen: the copied link and the copied code.
      const g = await contextFor(width);
      await g.page.goto(linkIn(words));
      await g.page.getByLabel('Access code').waitFor({ timeout: 20000 });
      await settle(g.page, 400);
      const filled = await g.page.getByLabel('Email').inputValue();
      if (!filled) await g.page.getByLabel('Email').fill(`gwen.${width}@${DOMAIN}`);
      await g.page.getByLabel('Access code').fill(codeIn(words));
      // A whole code moves on by itself (C7-T12); the button is pressed only if the form is still there.
      await g.page.waitForTimeout(400);
      if (await g.page.locator('form button[type=submit]').isVisible().catch(() => false)) await g.page.locator('form button[type=submit]').click().catch(() => null);
      const opened = await g.page.locator('.ds-guide-question, h2.ds-tool-q, .ds-guide .ds-guide-title, h2.ds-q').first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
      const q = opened ? (await g.page.locator('.ds-guide-question, h2.ds-tool-q, .ds-guide .ds-guide-title, h2.ds-q').first().innerText()).trim() : await g.page.locator('body').innerText().then((t) => t.slice(0, 200));
      check(`${width} guest link: signed out, the copied link and code open Get unstuck at its first question`, opened && new URL(g.page.url()).pathname.startsWith('/guest/'), q);
      await g.page.screenshot({ path: join(SHOTS, `cw-guest-opened-${width}.png`) });
      await g.ctx.close();
    }

    // ---------------------------------------------------------------- 2. a Health Check partner's link
    {
      const { ctx, page, clipboard, clear } = await contextFor(width, { email: PARTNER });
      await page.goto(`${APP}/coach/send`);
      await page.getByLabel('Which organisation is it for?').waitFor({ timeout: 20000 });
      await page.getByLabel('Which organisation is it for?').fill('Harbour Rowing');
      await page.getByLabel('What’s their first name?').fill('Hana');
      await page.getByLabel('What’s their email?').fill(`hana.${width}@${DOMAIN}`);
      await page.getByRole('button', { name: 'Send the Health Check' }).click();
      const made = await page.getByRole('button', { name: 'Copy link and code' }).waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
      check(`${width} partner link: the link is made, with one Copy`, made && await page.getByRole('button', { name: /^Copy/ }).count() === 1, await page.locator('main, body').first().innerText().then((t) => t.slice(0, 200)));
      const shown = made ? (await page.locator('.ds-address').first().innerText()).trim() : '';
      await clear();
      if (made) await page.getByRole('button', { name: 'Copy link and code' }).click();
      await page.waitForTimeout(400);
      const words = await clipboard();
      const code = codeIn(words);
      check(`${width} partner link: the clipboard holds the whole message, the Health Check and the partner named`, words === `Strategic Alignment Health Check, from ${partner.full_name}: ${shown} Your access code: ${code}` && (await page.locator('main').innerText()).includes(code), shape(words));
      await page.screenshot({ path: join(SHOTS, `cw-partner-copied-${width}.png`) });
      await ctx.close();

      const h = await contextFor(width);
      await h.page.goto(linkIn(words));
      await h.page.locator('.hc-out-t1, .hc-out-q').first().waitFor({ timeout: 20000 });
      const begin = h.page.getByRole('button', { name: 'Begin the Health Check' });
      if (await begin.isVisible().catch(() => false)) await begin.click();
      await h.page.getByLabel('Access code').waitFor();
      await h.page.getByLabel('Email').fill(`hana.${width}@${DOMAIN}`);
      await h.page.getByLabel('Access code').fill(code);
      // B314 (BUILD-LIST, cycle 28: "opens once the code is whole", as DocuSign's access code): a whole code opens it by
      // itself, so Start is pressed only if the form is still there.
      const start = h.page.locator('form button[type=submit]');
      if (await start.isVisible().catch(() => false)) await start.click({ timeout: 3000 }).catch(() => {});
      const opened = await h.page.locator('.ds-guide .ds-guide-question, .ds-guide .ds-guide-title').first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
      check(`${width} partner link: signed out, the copied link and code open the Health Check's first question`, opened, await h.page.locator('body').innerText().then((t) => t.slice(0, 200)));
      await h.page.screenshot({ path: join(SHOTS, `cw-partner-opened-${width}.png`) });
      await h.ctx.close();
    }

    // ---------------------------------------------------------------- 3. a single-use booking link
    {
      const { ctx, page, clipboard, clear } = await contextFor(width, { email: OWNER });
      await page.goto(`${APP}/coach/settings/booking`);
      await page.getByRole('button', { name: 'Make a single-use link' }).waitFor({ timeout: 20000 });
      await settle(page);
      await page.getByRole('button', { name: 'Make a single-use link' }).click();
      const panel = page.getByRole('dialog', { name: 'Single-use link' });
      await panel.getByRole('button', { name: 'Create the link' }).waitFor();
      await panel.getByLabel('Who is it for?').fill(`${VISITOR} ${width}`);
      await clear();
      await panel.getByRole('button', { name: 'Create the link' }).click();
      const address = panel.getByRole('textbox', { name: 'The link' });
      await address.waitFor({ timeout: 15000 });
      const url = (await address.inputValue()).trim();
      await page.waitForTimeout(400);
      const auto = await clipboard();
      const row = (await sql(`select call_name from public.coach_booking_links where for_name = '${VISITOR} ${width}'`))[0];
      const expected = `Book your ${row?.call_name} with ${owner.full_name}: ${url} It works once.`;
      check(`${width} booking link: Create the link copies the whole message`, auto === expected, shape(auto));
      await clear();
      await panel.getByRole('button', { name: 'Copy link', exact: true }).click();
      await page.waitForTimeout(400);
      check(`${width} booking link: Copy link copies the same whole message`, (await clipboard()) === expected);
      check(`${width} booking link: the link just made isn't offered a second Copy in the list under it`, await panel.getByRole('button', { name: `Copy the link for ${VISITOR} ${width}` }).count() === 0);
      await page.screenshot({ path: join(SHOTS, `cw-booking-copied-${width}.png`) });
      await ctx.close();

      // Signed out, as Jordan: the link offers times and books once.
      const v = await contextFor(width);
      await v.page.goto(linkIn(auto));
      const times = v.page.locator('.cc-book-time');
      const offered = await times.first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
      check(`${width} booking link: signed out, the copied link offers times`, offered, await v.page.locator('body').innerText().then((t) => t.slice(0, 200)));
      if (offered) {
        await times.first().click();
        await v.page.getByRole('button', { name: 'Continue' }).click();
        const name = v.page.getByRole('textbox', { name: /name/i }).first();
        if (!(await name.inputValue())) await name.fill(`${VISITOR} ${width}`);
        await v.page.getByRole('textbox', { name: /email/i }).first().fill(`jordan.${width}@${DOMAIN}`);
        await v.page.getByRole('button', { name: 'Book my call' }).click();
        const booked = await v.page.getByText('You’re booked').first().waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
        const used = (await sql(`select used_at is not null as used, booking_id is not null as booked from public.coach_booking_links where for_name = '${VISITOR} ${width}'`))[0];
        check(`${width} booking link: it books, and the link is used`, booked && used?.used === true && used?.booked === true, JSON.stringify(used));
        await v.page.screenshot({ path: join(SHOTS, `cw-booking-booked-${width}.png`) });
      }
      await v.ctx.close();
    }

    // ---------------------------------------------------------------- 4. a client's invoice and agreement links
    {
      const { ctx, page, clipboard, clear } = await contextFor(width, { email: OWNER });
      await page.goto(`${APP}/coach/clients/${SAM}`);
      const card = page.locator('.cc-links-card:not(.cc-tools-sent)');
      await card.waitFor({ timeout: 20000 });
      await settle(page);
      const invCopy = card.getByRole('button', { name: /^Copy the link to invoice/ });
      check(`${width} invoice link: Links to send has the invoice's one Copy link`, await invCopy.count() === 1, String(await invCopy.count()));
      await clear();
      await invCopy.first().click();
      await page.waitForTimeout(400);
      const invWords = await clipboard();
      const url = linkIn(invWords);
      const inv = url ? (await sql(`select * from public.invoices where profile_id = '${SAM}' and hosted_url = '${url.replace(/'/g, "''")}'`))[0] : null;
      const want = inv ? invoiceShareText(inv, { firstName: 'Sam', coachFirst: owner.display_first_name }) : null;
      check(`${width} invoice link: the clipboard holds the whole message with Stripe's link`, Boolean(want) && invWords === want && invWords.length > url.length + 20, invWords.slice(0, 200));
      const agrCopy = card.getByRole('button', { name: /^Copy the link to Sam.s agreement$/ });
      await clear();
      await agrCopy.click();
      await page.waitForTimeout(800);
      const agrWords = await clipboard();
      check(`${width} agreement link: the clipboard holds the whole one-click address`, new RegExp(`^${APP.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/l/[A-Za-z0-9_-]{20,}$`).test(agrWords), shape(agrWords));
      await page.screenshot({ path: join(SHOTS, `cw-client-links-${width}.png`) });
      await ctx.close();

      const s = await contextFor(width);
      await s.page.goto(agrWords);
      await settle(s.page, 1200);
      const text = await s.page.locator('body').innerText();
      // Sam has signed, so his agreement's link opens on "You've signed", with his copy to download.
      check(`${width} agreement link: signed out, it opens Sam's signed agreement`, /you’ve signed/i.test(text) && /download yours/i.test(text) && !/ended|isn’t working|no longer/i.test(text.slice(0, 300)), text.slice(0, 200));
      await s.page.screenshot({ path: join(SHOTS, `cw-agreement-opened-${width}.png`) });
      await s.ctx.close();
    }

    // ---------------------------------------------------------------- 5. recovery codes after Make new codes
    {
      const world = makeWorld({ factor: 'verified', codesLeft: 9, firstMake: 'random', live: true });
      const { ctx, page, clipboard, clear } = await contextFor(width, { world });
      await page.goto(`${APP}/coach/settings/sign-in-security`);
      await page.getByRole('button', { name: 'Make new codes' }).waitFor({ timeout: 20000 });
      await page.getByRole('button', { name: 'Make new codes' }).click();
      const box = page.getByRole('textbox', { name: 'Code', exact: true });
      await box.waitFor({ timeout: 15000 });
      await box.fill(totp(M26_KEY));
      await page.waitForURL((u) => u.pathname.endsWith('/recovery-codes'), { timeout: 20000 }).catch(() => null);
      await page.locator('.si-rc li').first().waitFor({ timeout: 15000 }).catch(() => null);
      const codes = (await page.locator('.si-rc li').allInnerTexts()).map((c) => c.trim());
      check(`${width} recovery codes: ten new codes show`, codes.length === 10, String(codes.length));
      check(`${width} recovery codes: one Copy on the page`, await page.getByRole('button', { name: /^Copy/ }).count() === 1);
      await clear();
      await page.getByRole('button', { name: 'Copy the codes' }).click();
      await page.waitForTimeout(400);
      const copied = (await clipboard()).split('\n').map((c) => c.trim());
      check(`${width} recovery codes: Copy puts all ten on the clipboard, in the order shown`, copied.length === 10 && copied.join() === codes.join(), `${copied.length} lines`);
      await page.screenshot({ path: join(SHOTS, `cw-codes-${width}.png`) });
      await ctx.close();
    }
  }
  check('the browser: no page error', errors.length === 0, errors.join(' | '));
} catch (e) {
  // A stop is a failure the log names (cycle 32: it used to leave "0 failed" with a FAIL exit and no line saying why).
  check('the walk ran to the end', false, String(e?.message || e).split('\n')[0]);
} finally {
  await browser.close();
  await cleanUp();
}
const left = (await sql(`select (select count(*) from public.guest_links where for_email like '%@${DOMAIN}') + (select count(*) from public.coach_booking_links where for_name like '${VISITOR}%') as n`))[0]?.n;
check('clean up: nothing the suite made is left', Number(left) === 0, String(left));
console.log(`One Copy copies everything: ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
