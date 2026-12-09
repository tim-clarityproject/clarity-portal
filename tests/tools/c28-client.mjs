// Cycle 28 (client), on the LOCAL STAND-IN only. Invented people; nothing hosted, nothing live, no real email.
//
//   b244     a Health Check link works for 30 days from sending (169): Rowan Pell (the standing Health Check partner)
//            sees "Works until …" on a link sent today and "This link has ended." on one sent 31 days ago; the sent
//            link's page has "Send a new link", which opens Send with the organisation and email filled in; the guest's
//            page on the old link reads "This link has ended" and "Ask Rowan for a new one."
//   b257     Settings › Your details shows the email under "Email clients see" (no "Clients see:" line, answer 8, 9 Dec
//            20:22): the sign-in email while "Email clients see" is empty
//            (165's fallback), the email set once there is one. Alex Morgan, the owner coach.
//   monthly  the Monthly review's commit (sweep slice 3 answer 7) and its line (B312): with the commit empty only "Skip
//            this step" shows; once something is typed only Next shows. A client with two Strategies and a sprint.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 [PARTS=b244,b257,monthly] \
//     node --import ./tests/scores/register.mjs tests/tools/c28-client.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54640').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4640').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle28-shots/client');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const PARTS = new Set((process.env.PARTS || 'b244,b257,monthly').split(','));
const RUN = process.env.RUN || '1';
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json();
const dayIn = (zone, d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(d);
const mondayOf = (key) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageWith(session, zone = 'Europe/London') {
  const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  if (session) await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `c28-${name}-${SIZE}-r${RUN}.png`) }).catch(() => {});

// ---------------------------------------------------------------- B244
async function b244() {
  const partner = (await db.sql(`select id::text as id from auth.users where email = 'local-partner@example.com'`))[0];
  if (!partner) { check('b244: the stand-in has Rowan Pell', false); return; }
  const tag = `${RUN}${SIZE}`;
  const tOld = `c28b244old${tag}${'x'.repeat(40)}`;
  const tNew = `c28b244new${tag}${'y'.repeat(40)}`;
  await db.exec(`delete from public.alignment_sessions where token in (${q(tOld)}, ${q(tNew)});
    insert into public.alignment_sessions (token, access_code_hash, client_label, respondent_email, created_by, coach_name, coach_user_id, partner_owned, status, created_at, link_emailed_at) values
      (${q(tOld)}, extensions.crypt('K7MPQ2', extensions.gen_salt('bf')), 'Kestrel Foods ${tag}', 'imogen@kestrel.example', 'partner', 'Rowan Pell', ${q(partner.id)}, true, 'invited', now() - interval '33 days', now() - interval '31 days'),
      (${q(tNew)}, extensions.crypt('K7MPQ2', extensions.gen_salt('bf')), 'Morrow Health ${tag}', 'dev@morrow.example', 'partner', 'Rowan Pell', ${q(partner.id)}, true, 'invited', now() - interval '2 hours', now() - interval '1 hour');`);
  const { ctx, page } = await pageWith(await sessionOf('local-partner@example.com'));
  try {
    await page.goto(`${APP}/coach`);
    const rowNew = page.locator('.ds-li, [role="listitem"], li').filter({ hasText: `Morrow Health ${tag}` }).first();
    await until(() => rowNew.isVisible(), 20000);
    const newWords = flat(await rowNew.innerText());
    check('b244: a link sent today says "Works until …" 30 days on', /Sent today, not started yet\. Works until \w{3} \d{1,2} \w{3}( \d{4})?\./.test(newWords), newWords);
    const oldWords = flat(await page.locator('.ds-li, [role="listitem"], li').filter({ hasText: `Kestrel Foods ${tag}` }).first().innerText());
    check('b244: a link sent 31 days ago says it has ended', /not started yet\. This link has ended\./.test(oldWords), oldWords);
    await shot(page, 'b244-list');
    await rowNew.click();
    const until30 = page.locator('[data-works-until]');
    await until(() => until30.isVisible());
    check('b244: the link\'s page says how long it works', /^Works until /.test(flat(await until30.innerText())));
    await shot(page, 'b244-link');
    await page.getByRole('button', { name: 'Send a new link' }).click();
    const org = page.getByRole('textbox', { name: 'Which organisation is it for?' });
    await until(() => org.isVisible());
    check('b244: Send a new link opens Send with the organisation and email filled in', (await org.inputValue()) === `Morrow Health ${tag}` && (await page.getByRole('textbox', { name: 'What’s their email?' }).inputValue()) === 'dev@morrow.example');
    await shot(page, 'b244-send-new');
  } finally { await ctx.close(); }
  // The guest on the old link.
  const g = await pageWith(null);
  try {
    await g.page.goto(`${APP}/health-check/${tOld}`);
    await until(async () => /This link has ended/.test(await g.page.locator('body').innerText()), 20000);
    const words = flat(await g.page.locator('body').innerText());
    check('b244: the guest\'s old link reads "This link has ended. Ask Rowan for a new one."', /This link has ended/i.test(words) && /Ask Rowan for a new one\./.test(words), words.slice(0, 200));
    await shot(g.page, 'b244-guest-ended');
    await g.page.goto(`${APP}/health-check/${tNew}`);
    await g.page.waitForTimeout(2500);
    check('b244: the link sent today still opens', !/This link has ended/.test(await g.page.locator('body').innerText()));
  } finally { await g.ctx.close(); }
  await db.exec(`delete from public.alignment_sessions where token in (${q(tOld)}, ${q(tNew)});`);
}

// ---------------------------------------------------------------- B257
async function b257() {
  const email = 'local-coach-owner@example.com';
  await db.exec(`update public.coaches set email = null where user_id = (select id from auth.users where email = ${q(email)});`);
  const { ctx, page } = await pageWith(await sessionOf(email));
  try {
    await page.goto(`${APP}/coach/settings/you`);
    const seen = page.locator('[data-clients-see]').first();
    await until(() => seen.isVisible(), 20000);
    const row = flat(await seen.evaluate((el) => el.parentElement?.textContent || ''));
    check('b257: with "Email clients see" empty it shows the sign-in email clients really see, alone under its label (answer 8)', row.includes(email) && !row.includes('Clients see:'), row);
    await shot(page, 'b257-fallback');
    await db.exec(`update public.coaches set email = 'alex@morgan-coaching.example' where user_id = (select id from auth.users where email = ${q(email)});`);
    await page.reload();
    await until(() => seen.isVisible(), 20000);
    check('b257: once set, it shows the email set', flat(await seen.innerText()) === 'alex@morgan-coaching.example');
    await shot(page, 'b257-set');
  } finally {
    await db.exec(`update public.coaches set email = null where user_id = (select id from auth.users where email = ${q(email)});`);
    await ctx.close();
  }
}

// ---------------------------------------------------------------- the Monthly review's commit and its line
async function monthly(p) {
  const acct = await db.makeAccount({ ...p, plan: 'executive' }, `${RUN}c28m`);
  const uid = await until(async () => (await db.sql(`select id from public.profiles where email = ${q(acct)}`))[0]?.id);
  const zone = p.timeZone || 'Europe/London';
  await db.exec(`do $p$ declare u uuid := ${q(uid)}; pl uuid; begin
    insert into public.performance_plans (user_id, mission) values (u, ${q(p.ipp?.mission || 'Lead a calm, steady team')}) returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Protect the first two hours of every day', 0), (pl, u, 'Hand over what others can own', 1);
    insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, '${mondayOf(dayIn(zone))}', 6);
  end $p$;`);
  const { ctx, page } = await pageWith(await db.session(acct), zone);
  const t = `monthly ${p.id.slice(0, 3)} ${SIZE}`;
  try {
    await page.goto(`${APP}/monthly-review`);
    await page.locator('.ds-guide-question, .ds-guide').first().waitFor({ timeout: 20000 });
    const widths = [];
    const line = async () => Number(await page.locator('.ds-guide-pct').first().getAttribute('aria-valuenow').catch(() => '0')) || 0;
    let reached = false;
    for (let i = 0; i < 80 && !reached; i += 1) {
      await page.waitForTimeout(450);
      const qn = flat(await page.locator('.ds-guide-question').first().innerText().catch(() => ''));
      widths.push(await line());
      if (/What will you do first/i.test(qn)) { reached = true; break; }
      const next = page.locator('.ds-guide-next:visible').first();
      if (await next.isVisible().catch(() => false)) { await next.click(); continue; }
      const answer = page.locator('.ds-guide-body .ds-answer:visible, .ds-guide-body [role="radio"]:visible').first();
      if (await answer.count()) { await answer.click(); continue; }
      const skip = page.locator('.ds-guide-skip:visible').first();
      if (await skip.isVisible().catch(() => false)) { await skip.click(); continue; }
    }
    check(`${t}: walked to the commit`, reached, widths.join(','));
    let back = 0; for (let k = 1; k < widths.length; k += 1) if (widths[k] < widths[k - 1]) back += 1;
    check(`${t}: the progress line never moved back (B312)`, back === 0, widths.join(','));
    if (!reached) return;
    const nextShown = () => page.locator('.ds-guide-next:visible').count();
    const skipShown = () => page.locator('.ds-guide-skip:visible').count();
    check(`${t}: with nothing typed only "Skip this step" shows`, (await nextShown()) === 0 && (await skipShown()) === 1 && flat(await page.locator('.ds-guide-skip:visible').innerText()) === 'Skip this step');
    await shot(page, 'monthly-empty');
    const box = page.locator('.ds-guide-body textarea').first();
    await box.click();
    const writer = page.locator('.ds-focus textarea').last();
    if (await writer.isVisible().catch(() => false)) { await writer.fill('Block Monday mornings for the quarter plan'); await page.locator('.ds-focus-done').last().click(); } else await box.fill('Block Monday mornings for the quarter plan');
    await page.waitForTimeout(400);
    check(`${t}: once something is typed only Next shows`, (await nextShown()) === 1 && (await skipShown()) === 0);
    await page.locator('.ds-guide-next:visible').first().click();
    await page.waitForTimeout(600);
    const said = flat(await page.locator('.ds-guide-problem').innerText().catch(() => ''));
    check(`${t}: Next with no day says what's missing`, said.length > 0, said);
    check(`${t}: the day is the one commit-day control`, (await page.getByRole('button', { name: 'Another day' }).count()) === 1 && (await page.getByRole('radio', { name: 'Tomorrow' }).count()) === 1);
    await page.getByRole('radio', { name: 'Tomorrow' }).click();
    await page.waitForTimeout(300);
    const pick = page.locator('.ds-guide-body button.ds-dd').filter({ hasText: /Choose a Strategy/ });
    check(`${t}: the Strategy starts on "Choose a Strategy" (B272)`, (await pick.count()) === 1);
    await shot(page, 'monthly-typed');
    const before = await line();
    await pick.click();
    await page.getByRole('option', { name: 'Hand over what others can own' }).click();
    await page.locator('.ds-guide-next:visible').first().click();
    await page.waitForTimeout(900);
    check(`${t}: the last step's line is full and moved forward`, (await line()) === 100 && before < 100, `${before} then ${await line()}`);
    const rows = await until(async () => { const r = await db.sql(`select s.name from public.todos t join public.plan_strategies s on s.id = t.strategy_id where t.user_id = ${q(uid)} and t.deleted_at is null`); return r.length ? r : null; }, 8000) || [];
    check(`${t}: the first step is a to-do under the Strategy picked`, rows.length === 1 && rows[0].name === 'Hand over what others can own', JSON.stringify(rows));
    await shot(page, 'monthly-summary');
  } finally { await ctx.close(); }
}

try {
  if (PARTS.has('b244')) await b244().catch((e) => check('b244 ran to the end', false, e.message));
  if (PARTS.has('b257')) await b257().catch((e) => check('b257 ran to the end', false, e.message));
  if (PARTS.has('monthly')) {
    const people = loadPeople();
    for (const id of (PHONE ? ['p09', 'p13'] : ['p01', 'p05'])) {
      const p = people.find((x) => x.id.startsWith(id));
      await monthly(p).catch((e) => check(`monthly ${id} ran to the end`, false, e.message));
    }
  }
} finally { await browser.close(); }
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc28-client: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
