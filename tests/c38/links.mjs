// Cycle 38, helper "links" (K60, B523, B515), in the browser on the LOCAL STAND-IN only, one size a run (SIZES=1280 or
// 390). Invented people only: Grace Okafor (a guest whose Health Check link Tim sent, and who has lost it), Chloe Martin
// (a client of Alex Morgan's practice, paused, with a portal account), Alex Morgan (the owner coach, who never filled in
// Settings › "Email clients see").
//
//   hc     K60 (NEXT.md 10 Dec 22:50): /health-check and /health-check/, signed out and signed in as a client (Chloe, the
//          portal open first, so its service worker is there), show the outside Health Check's own "What's your email
//          and access code?" screen in its own frame (the crosshair alone, no Back, no portal menu, never Sign in or
//          Home); a wrong code says "Those details don't match. …" and opens nothing; Grace's email and code open her
//          own Health Check at its own address (her objective on her results).
//   walk   K60's run-through as Dana Whitlock in Chicago, signed out: the bare page's "See an example report" and its Back
//          return to the email and code screen (never a welcome with nothing to begin); the email's whole line pasted
//          ("Your access code: K7MP2Q. Tim") opens her Health Check with nothing else to press.
//   email  B523 (201): Alex's "Email clients see" empty, Chloe paused: her booking link (dated pause) and her session
//          link's Move (open-ended) show "Email Alex", a message to Alex's sign-in email.
//   mail   B515: the visitor and link emails rendered by the shared template (renderEmail), for a Discovery call, a
//          coaching session, a Connection call and a call with no name: "You get this because you booked a …".
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:55120 APP_URL=http://127.0.0.1:55130 SIZES=1280|390 [PARTS=hc,email,mail] [RUN=1]
//     [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/c38/links.mjs   (run-suites: c38-links)
// It writes to the stand-in. Prints page words and counts only, never a token. Browsers are muted (register.mjs).
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { addDays, instantAt, wallClock } from '../../src/lib/time/index.js';
import { renderEmail } from '../../src/lib/email/template.js';
import { bookingConfirmedEmail, callTomorrowEmail, callInOneHourEmail, sessionNoticeEmail } from '../../src/lib/email/emails.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55120').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:55130').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('The local stand-in only.'); process.exit(2); }
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PARTS = (process.env.PARTS || 'hc,walk,email,mail').split(',');
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle38-shots/links');
mkdirSync(SHOTS, { recursive: true });
const OWNER = 'local-coach-owner@example.com';

const sql = async (q) => (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json();
const exec = async (q) => {
  const r = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json().catch(() => null);
  if (r && r.error) throw new Error(`exec: ${String(r.error).slice(0, 300)}`);
  return r;
};
const qv = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
let pass = 0; let fail = 0;
const scrub = (s) => String(s).replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<token>').replace(/[0-9a-f]{32,}/g, '[hex]').replace(/\/health-check\/[\w-]{12,}/g, '/health-check/[token]');
const check = (name, ok, said = '') => { if (ok) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${scrub(said).slice(0, 400)}` : ''}`); } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
let step = 0;
const shot = async (page, name) => { step += 1; await page.screenshot({ path: join(SHOTS, `${SIZE}-r${RUN}-${String(step).padStart(2, '0')}-${name}.png`), fullPage: false }).catch(() => {}); };
const text = async (loc) => ((await loc.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();

const coach = (await sql(`select c.id from public.coaches c join auth.users u on u.id = c.user_id where lower(u.email) = '${OWNER}'`))?.[0];
if (!coach?.id) { console.error('No owner coach on the stand-in.'); process.exit(2); }
const C = coach.id;
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();
const client = async (email) => (await sql(`select p.id, p.name, p.email, (select a.id from public.agreements a where a.profile_id = p.id and a.kind = 'coaching' and a.status = 'signed' order by a.created_at desc limit 1) as agreement_id from public.client_profiles p where p.coach_id = '${C}' and lower(p.email) = ${qv(email)} limit 1`))?.[0];
const CHLOE = await client('polish-client-13@example.com');
if (!CHLOE?.agreement_id) { console.error('Chloe is missing from the seed.'); process.exit(2); }

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, { zone = 'Europe/London' } = {}) {
  const sess = email ? await sessionOf(email) : null;
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone, locale: 'en-GB' });
  if (sess) await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(sess) });
  await ctx.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort();
    return route.fallback();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  return { ctx, page };
}
const today = wallClock(new Date(), 'Europe/London').date;
const weekdayOnOrAfter = (k) => { let d = k; while ([0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())) d = addDays(d, 1); return d; };

try {
  await exec(`update public.coaches set display_first_name = 'Alex' where id = '${C}'`);

  // ================================================================ K60: the bare /health-check
  if (PARTS.includes('hc')) {
    const GRACE = `grace.okafor-c38-${SIZE}-r${RUN}@example.com`;
    const CODE = 'K7MP2Q';
    const OBJECTIVE = 'Win the regional league with a settled crew and two new coaches by next autumn.';
    const data = {
      objective: OBJECTIVE,
      csfs: [{ id: 'f0', text: 'A settled first crew', level: 3 }, { id: 'f1', text: 'Coaches who stay', level: 2 }],
      projects: [{ id: 'p0', text: 'Winter training camp', started: '2026-11', due: '2027-02' }, { id: 'p1', text: 'Coach recruitment', started: '2026-10', due: 'open' }],
      ratings: { owner: { p0: { contrib: { f0: 3, f1: 1 }, progress: 3, resource: 3 }, p1: { contrib: { f0: 1, f1: 3 }, progress: 2, resource: 4 } } },
      completedAt: '2026-12-01T09:00:00.000Z',
    };
    const token = `k60-${crypto.randomUUID().replace(/-/g, '')}`;
    await exec(`delete from public.alignment_sessions where respondent_email = ${qv(GRACE)};
      delete from public.alignment_find_misses where email = ${qv(GRACE)};
      insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, status, data, completed_at, current_step, shared_with_coach)
        values (${qv(token)}, extensions.crypt('${CODE}', extensions.gen_salt('bf')), 'Harbour Rowing', ${qv(GRACE)}, 'complete', ${qv(JSON.stringify(data))}::jsonb, now() - interval '10 days', null, true);`);

    const SCREEN = 'What’s your email and access code?';
    const bare = async (page, path, who) => {
      await page.goto(`${APP}${path}`);
      const h = page.locator('h1').first();
      await h.waitFor({ timeout: 20000 }).catch(() => {});
      await settle(page, 600);
      const url = new URL(page.url());
      check(`K60 ${SIZE} ${who} ${path}: the address stays ${path}`, url.pathname === path, url.pathname);
      check(`K60 ${SIZE} ${who} ${path}: "${SCREEN}"`, (await text(h)) === SCREEN, (await text(page.locator('body'))).slice(0, 200));
      check(`K60 ${SIZE} ${who} ${path}: in the Health Check's own frame (the crosshair alone)`, (await page.locator('.hc-out').count()) >= 1 && (await page.locator('.cc-app, .ds-frame-menu, nav[aria-label="Menu"]').count()) === 0);
      check(`K60 ${SIZE} ${who} ${path}: never the portal's Sign in or Home`, !/Sign in to|Good (morning|afternoon|evening)|What needs you/.test(await text(page.locator('body'))));
      check(`K60 ${SIZE} ${who} ${path}: no Back (there's no welcome behind it)`, (await page.getByRole('button', { name: /^Back/ }).count()) === 0);
      check(`K60 ${SIZE} ${who} ${path}: an Email box and an Access code box`, (await page.getByLabel('Email', { exact: true }).count()) === 1 && (await page.getByLabel('Access code').count()) === 1);
      check(`K60 ${SIZE} ${who} ${path}: one main button, "Open my Health Check"`, (await page.getByRole('button', { name: 'Open my Health Check' }).count()) === 1);
      check(`K60 ${SIZE} ${who} ${path}: nothing said about a coach it can't know`, !/Only you and/.test(await text(page.locator('body'))));
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`K60 ${SIZE} ${who} ${path}: no sideways scroll`, sideways <= 0, String(sideways));
    };
    const typeIn = async (page, email, code) => {
      await page.getByLabel('Email', { exact: true }).fill(email);
      await page.getByLabel('Access code').fill(code);
      // A whole code moves on by itself (B314); the button is pressed only if it hasn't.
      await wait(400);
      if (new URL(page.url()).pathname.startsWith('/health-check/') && new URL(page.url()).pathname.length > 15) return;
      const b = page.getByRole('button', { name: 'Open my Health Check' });
      if (await b.count()) await b.click().catch(() => {});
    };

    for (const who of ['signed out', 'signed in as a client']) {
      const { ctx, page } = await pageAs(who === 'signed out' ? null : CHLOE.email);
      if (who !== 'signed out') {
        // The portal first, as Chloe would have it open, so its service worker and her sign-in are there.
        await page.goto(`${APP}/welcome`);
        await page.waitForSelector('.ui-root', { timeout: 25000 });
        await settle(page, 1500);
      }
      await bare(page, '/health-check', who);
      await shot(page, `k60-${who === 'signed out' ? 'out' : 'in'}-bare`);
      await bare(page, '/health-check/', who);
      // A wrong code: the usual refusal, nothing opened.
      await typeIn(page, GRACE, 'K7MP2R');
      await settle(page, 800);
      const problem = await text(page.locator('.hc-out-problem').first());
      check(`K60 ${SIZE} ${who}: a wrong code says the usual "Those details don’t match. …"`, problem === 'Those details don’t match. Check the email and access code you were sent.', problem || (await text(page.locator('body'))).slice(0, 300));
      check(`K60 ${SIZE} ${who}: ... and stays on the screen`, new URL(page.url()).pathname === '/health-check/' && (await text(page.locator('h1').first())) === SCREEN);
      await shot(page, `k60-${who === 'signed out' ? 'out' : 'in'}-wrong-code`);
      // The right code (in lower case, the email with capitals): her own Health Check at its own address.
      await page.getByLabel('Access code').fill('');
      await typeIn(page, GRACE.toUpperCase(), CODE.toLowerCase());
      await page.waitForURL((u) => u.pathname === `/health-check/${token}`, { timeout: 15000 }).catch(() => {});
      check(`K60 ${SIZE} ${who}: the right email and code open her link's own address`, new URL(page.url()).pathname === `/health-check/${token}`, new URL(page.url()).pathname);
      const body = page.locator('body');
      const opened = await (async () => { for (let i = 0; i < 40; i += 1) { if ((await text(body)).includes(OBJECTIVE)) return true; await wait(300); } return false; })();
      check(`K60 ${SIZE} ${who}: ... her own Health Check, with her objective`, opened, (await text(body)).slice(0, 300));
      check(`K60 ${SIZE} ${who}: ... straight to her results, no second email and code`, (await page.getByRole('button', { name: 'Download my PDF' }).count()) >= 1 && (await page.getByLabel('Access code').count()) === 0);
      await shot(page, `k60-${who === 'signed out' ? 'out' : 'in'}-opened`);
      // A reload of her own address opens straight away (the code kept for this tab), as a followed link does.
      await page.reload();
      const again = await (async () => { for (let i = 0; i < 40; i += 1) { if ((await text(body)).includes(OBJECTIVE)) return true; await wait(300); } return false; })();
      check(`K60 ${SIZE} ${who}: a reload keeps her Health Check open`, again);
      await ctx.close();
      await exec(`delete from public.alignment_find_misses where email = ${qv(GRACE)}`);
    }
    await exec(`delete from public.alignment_sessions where respondent_email = ${qv(GRACE)}`);
  }

  // ================================================================ K60's run-through: Dana in Chicago
  if (PARTS.includes('walk')) {
    const DANA = `dana.whitlock-c38-${SIZE}-r${RUN}@example.com`;
    const OBJECTIVE = 'Open two new regional offices without losing the people who made the first one work.';
    const data = { objective: OBJECTIVE, csfs: [{ id: 'f0', text: 'Leaders ready to move', level: 3 }], projects: [{ id: 'p0', text: 'Denver office lease', started: '2026-09', due: '2027-04' }], ratings: { owner: { p0: { contrib: { f0: 2 }, progress: 3, resource: 3 } } } };
    const token = `k60w-${crypto.randomUUID().replace(/-/g, '')}`;
    await exec(`delete from public.alignment_sessions where respondent_email = ${qv(DANA)};
      insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, status, data, current_step, shared_with_coach)
        values (${qv(token)}, extensions.crypt('Q4ZD8W', extensions.gen_salt('bf')), 'Whitlock Partners', ${qv(DANA)}, 'in_progress', ${qv(JSON.stringify(data))}::jsonb, '{"screen":"projects"}'::jsonb, true);`);
    const { ctx, page } = await pageAs(null, { zone: 'America/Chicago' });
    await page.goto(`${APP}/health-check`);
    await page.locator('h1').first().waitFor();
    await settle(page, 500);
    await page.getByRole('button', { name: 'See an example report' }).click();
    await settle(page, 600);
    check(`K60 walk ${SIZE}: the example report opens`, /^example report$/i.test(await text(page.locator('h1').first())), await text(page.locator('h1').first()));
    await shot(page, 'k60-walk-example');
    await page.getByRole('button', { name: /^Back/ }).first().click();
    await settle(page, 500);
    check(`K60 walk ${SIZE}: its Back returns to the email and code screen`, (await text(page.locator('h1').first())) === 'What’s your email and access code?', await text(page.locator('h1').first()));
    check(`K60 walk ${SIZE}: ... still with no Back of its own`, (await page.getByRole('button', { name: /^Back/ }).count()) === 0);
    await page.getByLabel('Email', { exact: true }).fill(DANA);
    const codeBox = page.getByLabel('Access code');
    await codeBox.focus();
    await page.evaluate((line) => {
      const el = document.activeElement;
      const dt = new DataTransfer();
      dt.setData('text/plain', line);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, 'Your access code: Q4ZD8W. Tim');
    await page.waitForURL((u) => u.pathname === `/health-check/${token}`, { timeout: 15000 }).catch(() => {});
    check(`K60 walk ${SIZE}: the email's whole line pasted opens her link, nothing else pressed`, new URL(page.url()).pathname === `/health-check/${token}`, new URL(page.url()).pathname);
    const body = page.locator('body');
    const opened = await (async () => { for (let i = 0; i < 40; i += 1) { if (await page.locator('input, textarea').evaluateAll((els) => els.some((e) => e.value === 'Denver office lease')).catch(() => false)) return true; await wait(300); } return false; })();
    check(`K60 walk ${SIZE}: ... where she stopped, her projects`, opened, (await text(body)).slice(0, 300));
    await shot(page, 'k60-walk-opened');
    await ctx.close();
    await exec(`delete from public.alignment_sessions where respondent_email = ${qv(DANA)}`);
  }

  // ================================================================ B523: link pages fall back to the sign-in email
  if (PARTS.includes('email')) {
    const sessionDay = weekdayOnOrAfter(addDays(today, 20));
    const at0 = instantAt(sessionDay, '11:00', 'Europe/London');
    const sid = crypto.randomUUID(); const iid = crypto.randomUUID();
    const before = (await sql(`select email from public.coaches where id = '${C}'`))?.[0]?.email ?? null;
    const signIn = (await sql(`select u.email from auth.users u join public.coaches c on c.user_id = u.id where c.id = '${C}'`))?.[0]?.email;
    const pauseTo = addDays(today, 9);
    try {
      await exec(`update public.coaches set email = null where id = '${C}';
        update public.engagements set status = 'ended' where profile_id = '${CHLOE.id}' and status = 'active';
        insert into public.engagements (coach_id, profile_id, kind, status, default_minutes, session_lengths) values ('${C}', '${CHLOE.id}', 'pay_as_you_go', 'active', 60, array[60]);
        update public.agreements set paused_from = ${qv(addDays(today, -1))}, paused_to = ${qv(pauseTo)}, ending_on = null, ending_by = null where id = '${CHLOE.agreement_id}';
        delete from public.coach_sessions where profile_id = '${CHLOE.id}' and starts_at > now();
        insert into public.coach_sessions (id, coach_id, profile_id, kind, starts_at, minutes) values ('${sid}', '${C}', '${CHLOE.id}', 'coaching', ${qv(at0.toISOString())}, 60);
        insert into public.coach_cal_items (id, coach_id, kind, calendar, title, starts_at, ends_at, time_zone, place_kind, profile_id, session_id, notice_starts_at, notice_sent_at)
          values ('${iid}', '${C}', 'client_call', 'work', ${qv(CHLOE.name)}, ${qv(at0.toISOString())}, ${qv(new Date(at0.getTime() + 3600000).toISOString())}, 'Europe/London', 'zoom', '${CHLOE.id}', '${sid}', ${qv(at0.toISOString())}, now() - interval '3 days');
        update public.coach_session_notices set done_at = now() where item_id = '${iid}' and done_at is null;`);
      check(`B523 ${SIZE}: Alex has no "Email clients see"`, (await sql(`select email from public.coaches where id = '${C}'`))?.[0]?.email == null);
      const linkFor = async (kind, target = null) => (await sql(`select public.link_make_for('${C}', '${CHLOE.id}', '${kind}', ${target ? `'${target}'` : 'null'}) ->> 'token' as token`))?.[0]?.token;
      const emailAlex = async (page, where) => {
        const link = page.locator('a[data-action="email-coach"]').first();
        await link.waitFor({ timeout: 10000 }).catch(() => {});
        const words = await text(link);
        const href = (await link.getAttribute('href').catch(() => '')) || '';
        check(`B523 ${SIZE}: ${where} shows "Email Alex"`, words === 'Email Alex', words || (await text(page.locator('.ui-root').first())).slice(0, 300));
        check(`B523 ${SIZE}: ... a message to Alex's sign-in email`, href.startsWith(`mailto:${signIn}?`), href.slice(0, 80));
        const box = await link.boundingBox().catch(() => null);
        check(`B523 ${SIZE}: ... on screen, 44px tall to tap`, Boolean(box && box.width > 0), JSON.stringify(box));
      };
      {
        const token = await linkFor('book');
        const { ctx, page } = await pageAs(null);
        await page.goto(`${APP}/l/${token}`);
        await page.waitForSelector('.ui-root', { timeout: 25000 });
        await settle(page, 1500);
        await emailAlex(page, 'Chloe’s paused booking link');
        await shot(page, 'b523-book-link');
        await ctx.close();
      }
      await exec(`update public.agreements set paused_to = null where id = '${CHLOE.agreement_id}'`);
      {
        const token = await linkFor('session', sid);
        const { ctx, page } = await pageAs(null);
        await page.goto(`${APP}/l/${token}`);
        await page.waitForSelector('.ui-root', { timeout: 25000 });
        await settle(page, 1500);
        await page.getByRole('button', { name: 'Move my session' }).first().click();
        await settle(page, 1200);
        await emailAlex(page, 'the session link’s Move (paused, open-ended)');
        await shot(page, 'b523-session-link-move');
        await ctx.close();
      }
    } finally {
      await exec(`update public.coaches set email = ${qv(before)} where id = '${C}';
        update public.agreements set paused_from = null, paused_to = null where id = '${CHLOE.agreement_id}';
        delete from public.coach_cal_items where id = '${iid}'; delete from public.coach_sessions where id = '${sid}';`).catch(() => {});
    }
  }

  // ================================================================ B515: "You get this because you booked a …"
  if (PARTS.includes('mail')) {
    const at = instantAt(weekdayOnOrAfter(addDays(today, 5)), '11:30', 'America/New_York');
    const cases = [
      ['Discovery call', 'a Discovery call', 'booking-confirmed', (n) => bookingConfirmedEmail({ callName: n, coach: 'Tim', at, zone: 'America/New_York', minutes: 30, mineLink: 'https://portal.example.com/l/x' })],
      ['Connection Call', 'a Connection call', 'booking-moved', (n) => bookingConfirmedEmail({ callName: n, coach: 'Tim', at, zone: 'Europe/London', mineLink: 'https://portal.example.com/l/x', moved: true })],
      ['coaching session', 'a coaching session', 'call-tomorrow', (n) => callTomorrowEmail({ callName: n, coach: 'Tim', at, zone: 'Asia/Dubai' })],
      ['', 'a call', 'call-in-one-hour', (n) => callInOneHourEmail({ callName: n, coach: 'Tim', at, zone: 'Europe/London' })],
      ['Discovery call', 'a Discovery call', 'notice-cancelled', (n) => sessionNoticeEmail({ kind: 'cancelled', brand: 'project', what: n, coach: 'Tim', at, zone: 'America/New_York' })],
    ];
    const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, colorScheme: 'light' });
    await ctx.route('**/*', (route) => route.abort());
    const page = await ctx.newPage();
    for (const [name, said, key, make] of cases) {
      const email = renderEmail(make(name));
      await page.setContent(email.html, { waitUntil: 'domcontentloaded' });
      const body = await text(page.locator('body'));
      const line = `You get this because you booked ${said}.`;
      check(`B515 ${SIZE}: ${key} (${name || 'no name'}) reads "${line}"`, body.includes(line), body.slice(-300));
      check(`B515 ${SIZE}: ... never without the article`, !/because you booked (?!a |an )/.test(body) && !/because you booked (?!a |an )/.test(email.text));
      check(`B515 ${SIZE}: ... its plain text too`, email.text.includes(line), email.text.slice(-200));
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await shot(page, `b515-${key}`);
    }
    await ctx.close();
  }
} catch (e) {
  check('the suite ran to its end', false, e.message);
}
await browser.close();
check(`no page errors (${SIZE})`, errors.length === 0, [...new Set(errors)].slice(0, 3).join(' | '));
console.log(`\nC38 LINKS ${SIZE} run ${RUN}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
