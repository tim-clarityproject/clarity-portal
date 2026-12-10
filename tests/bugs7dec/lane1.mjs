// The seven bugs of 7 Dec (BUILD-LIST items 54 to 60, lane 1), each job done in the browser as a person would, on the
// LOCAL STAND-IN only (working rules 1, 5, 6 and 8). The seeded practice's own people (Tim's real situations, invented
// names): Samir Patel books when he likes (Per session), Chloe Martin's instalment is 4 days overdue and numbered by
// Stripe only, Priya Shah's paid invoices are numbered by Stripe only, Alex Morgan is the owner.
//
//   54  Samir books a second and a third session on My coaching, and one more from his one-click booking link; Chloe,
//       whose 12 sessions are all booked or used, is told so before any times are shown
//   55  Chloe's overdue invoice is in Who needs attention on Today, in Needs you once its reminder is drafted, and its
//       own page says "4 days overdue"; Priya's agreement offers Give money back
//   56  Samir's paid one-off is part refunded (Refund, £150 in the one amount box, one check), then another, sent, is voided
//   57  a step picked for Thu 17 Dec goes into that week (week 3), not this week, in the Emotional wash, the
//       After-action review and Prepare for a difficult conversation; the Meeting planner, Pre-mortem and Pressure plan
//       keep their picked day when saved, and their last step makes one to-do in that week ("Add to my to-dos", ticked),
//       moved by a new day unless the person moved it, deleted or kept as the person says when the plan is deleted
//   58  a double and a triple click on Add to-do save one to-do each
//   59  Settings has no Email section, and its address goes back to Settings
// (60, a partner's pages asking nothing refused, is in tests/partner/partner.mjs.)
// Pictures of each job go to SHOTS (default ~/Downloads/clarity-phase-6a/bugs-shots). ONLY=54,56 runs some parts.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:55070 APP_URL=http://127.0.0.1:5071 node --import ./tests/scores/register.mjs tests/bugs7dec/lane1.mjs
// It writes to the stand-in: start it again from its snapshot to run it twice. The stand-in must serve /__sql and
// /__exec and run migration 103. Prints names and counts only, never a token.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:55070';
const APP = (process.env.APP_URL || 'http://127.0.0.1:5071').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/bugs-shots');
mkdirSync(SHOTS, { recursive: true });
const ONLY = new Set(String(process.env.ONLY || '54,55,56,57,58,59').split(',').map((s) => s.trim()));
const sql = async (q) => { const r = await (await fetch(`${API}/__sql`, { method: 'POST', body: q })).json(); if (r?.error) throw new Error(r.error); return r; };
const exec = async (q) => { const r = await (await fetch(`${API}/__exec`, { method: 'POST', body: q })).json(); if (r?.error) throw new Error(r.error); return r; };
const sessionOf = async (email, aal2 = false) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}${aal2 ? '&aal=aal2' : ''}`)).json();
const one = async (q) => (await sql(q))[0] || null;

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) pass += 1; else { fail += 1; console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 10000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 250)); } };

const OWNER = 'local-coach-owner@example.com';
const SAMIR = 'polish-client-18@example.com';
const CHLOE = 'polish-client-13@example.com';
const uid = (email) => `(select id from auth.users where email = '${email}')`;
const prof = (email) => `(select id from public.client_profiles where email = '${email}' and merged_into is null limit 1)`;

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, { width = 1280, height = 900, phone = false, coach = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: 'Europe/London' });
  if (email) {
    const s = await sessionOf(email, coach);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, fullPage = false) => page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage });
const textOf = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ');

/** Picks a later free day in the month and its first time in My coaching's booking card, then books it. Resolves the new session. */
async function bookOnMyCoaching(page, profileEmail, pickDay = -1) {
  const had = new Set((await sql(`select id from public.coach_sessions where profile_id = ${prof(profileEmail)}`)).map((r) => r.id));
  await page.getByRole('button', { name: 'Book a session' }).click();
  const group = page.getByRole('group', { name: 'Book a session' });
  await group.waitFor();
  const days = group.locator('.ds-cal button.ds-cal-day:not([disabled])') /* cycle 6: the month grid's free days */;
  await until(async () => (await days.count()) > 0);
  const n = await days.count();
  await days.nth(pickDay < 0 ? n + pickDay : Math.min(pickDay, n - 1)).click();
  const times = group.getByRole('radiogroup', { name: /^Times on/ }).getByRole('radio');
  await until(async () => (await times.count()) > 0);
  await times.first().click();
  await group.getByRole('button', { name: /^Book / }).click();
  return until(async () => (await sql(`select id, starts_at from public.coach_sessions where profile_id = ${prof(profileEmail)} and outcome is null`)).find((s) => !had.has(s.id)) || null);
}

try {
  // ---------------------------------------------------------------- 54  Samir books when he likes
  if (ONLY.has('54')) {
    const before = await one(`select e.kind, e.sessions_total, e.sessions_held from public.engagements e where e.profile_id = ${prof(SAMIR)} and e.status = 'active'`);
    check('54 Samir is Per session, with the old form\'s count filled in', before?.kind === 'pay_as_you_go' && before.sessions_total != null, JSON.stringify(before));
    // His one-click booking link first (one session waiting at a time there): the one already booked is held.
    await exec(`update public.coach_sessions set outcome = 'held' where profile_id = ${prof(SAMIR)} and outcome is null and starts_at > now()`);
    const coachId = (await one(`select coach_id from public.client_profiles where email = '${SAMIR}'`)).coach_id;
    const link = (await one(`select public.link_make_for('${coachId}', ${prof(SAMIR)}, 'book', null) as l`)).l;
    {
      const { ctx, page } = await pageAs(null, { width: 390, height: 844, phone: true });
      await page.goto(`${APP}/l/${link.token}`);
      await settle(page, 1500);
      const words = await textOf(page);
      check('54 the link offers times, never "every session is booked or used"', !/booked or used/.test(words) && /book a session/i.test(words), words.slice(0, 300));
      // The first free day is open; its first time.
      const times = page.getByRole('radiogroup', { name: /^Times on/ }).getByRole('radio');
      if (await until(async () => (await times.count()) > 0)) {
        await times.first().click();
        await shot(page, '54-samir-link-picks-a-time-390');
        await page.getByRole('button', { name: 'Book my session' }).click();
        await page.getByText('You’re booked').first().waitFor({ timeout: 15000 }).catch(() => {});
      }
      const booked = await textOf(page);
      check('54 Samir books from his one-click link', /You’re booked/i.test(booked), booked.slice(0, 300));
      await shot(page, '54-samir-link-booked-390');
      await ctx.close();
    }
    {
      const { ctx, page } = await pageAs(SAMIR);
      await page.goto(`${APP}/coaching`);
      await settle(page, 2000);
      const second = await bookOnMyCoaching(page, SAMIR, -1);
      await settle(page, 800);
      check('54 Samir books another session on My coaching', Boolean(second), await textOf(page));
      const third = await bookOnMyCoaching(page, SAMIR, -2);
      await settle(page, 800);
      check('54 ... and another, never "Your sessions are all booked or used."', Boolean(third) && !/all booked or used/.test(await textOf(page)), (await textOf(page)).slice(0, 400));
      await shot(page, '54-samir-booked-two-more-on-my-coaching-1280', true);
      await ctx.close();
    }
    // Chloe: a set of 12, every one held or booked. Told before the times.
    const state = await one(`select e.sessions_total, e.sessions_held, (select count(*) from public.coach_sessions s where s.engagement_id = e.id and s.outcome is null)::int as booked from public.engagements e where e.profile_id = ${prof(CHLOE)} and e.status = 'active'`);
    const short = Number(state.sessions_total) - Number(state.sessions_held) - Number(state.booked);
    if (short > 0) await exec(`update public.engagements set sessions_held = sessions_held + ${short} where profile_id = ${prof(CHLOE)} and status = 'active'`);
    {
      const { ctx, page } = await pageAs(CHLOE, { width: 390, height: 844, phone: true });
      await page.goto(`${APP}/coaching`);
      await settle(page, 2000);
      await page.getByRole('button', { name: 'Book a session' }).click();
      const group = page.getByRole('group', { name: 'Book a session' });
      await group.waitFor();
      await settle(page, 600);
      const words = (await group.innerText()).replace(/\s+/g, ' ');
      check('54 Chloe is told her sessions are all booked or used before any times', /Your sessions are all booked or used\./.test(words), words);
      check('54 ... with no days or times to choose and no Book button', (await group.getByRole('radiogroup').count()) === 0 && (await group.getByRole('button', { name: /^Book/ }).count()) === 0);
      await shot(page, '54-chloe-told-before-the-times-390');
      await ctx.close();
    }
  }

  // ---------------------------------------------------------------- 55  Stripe's numbers: overdue, Needs you, refunds
  if (ONLY.has('55')) {
    const inv = await one(`select i.id, i.stripe_number, i.number, i.due_on::text as due from public.invoices i where i.profile_id = ${prof(CHLOE)} and i.status = 'sent' order by i.due_on limit 1`);
    check('55 Chloe\'s invoice has only Stripe\'s number', inv?.stripe_number && inv.number == null, JSON.stringify(inv));
    const { ctx, page } = await pageAs(OWNER, { coach: true });
    await page.goto(`${APP}/coach`);
    await settle(page, 2500);
    const today = await textOf(page);
    check('55 Today\'s Who needs attention has Chloe\'s overdue invoice', /Who needs attention/i.test(today) && /Chloe Martin/.test(today) && /days? overdue/.test(today), today.slice(0, 600));
    await shot(page, '55-today-who-needs-attention-1280');
    // Its reminder drafted (the nightly round's job): Needs you lists it.
    await exec(`insert into public.invoice_reminders (invoice_id, coach_id, stage, drafted_at) select id, coach_id, 3, now() from public.invoices where id = '${inv.id}' and not exists (select 1 from public.invoice_reminders where invoice_id = '${inv.id}')`);
    await page.goto(`${APP}/coach/needs-you`);
    await settle(page, 2500);
    const needs = await textOf(page);
    check('55 Needs you has Chloe\'s reminder', /Reminder ready for Chloe/.test(needs) && new RegExp(inv.stripe_number).test(needs), needs.slice(0, 600));
    await shot(page, '55-needs-you-1280');
    await page.goto(`${APP}/coach/invoices/${inv.id}`);
    await settle(page, 2000);
    const own = await textOf(page);
    const days = Math.round((Date.parse(new Date().toISOString().slice(0, 10)) - Date.parse(inv.due)) / 86400000);
    check(`55 the invoice page says "${days} days overdue"`, own.includes(`${days} ${days === 1 ? 'day' : 'days'} overdue`), own.slice(0, 600));
    await shot(page, '55-invoice-page-overdue-1280');
    // Priya's agreement: her paid invoices, Stripe's numbers only, can be given money back.
    const ag = await one(`select a.id from public.agreements a where a.profile_id = (select id from public.client_profiles where email = 'polish-client-03@example.com') and exists (select 1 from public.invoices i where i.agreement_id = a.id and i.status = 'paid') limit 1`);
    if (ag) {
      await page.goto(`${APP}/coach/agreements/${ag.id}`);
      await settle(page, 2500);
      const agText = await textOf(page);
      check('55 Priya\'s agreement offers Give money back', /Give money back/.test(agText), agText.slice(0, 600));
      await shot(page, '55-priya-give-money-back-1280');
    } else check('55 Priya has a paid agreement invoice to refund', false);
    await ctx.close();
  }

  // ---------------------------------------------------------------- 56  Refund and Void a one-off
  if (ONLY.has('56')) {
    const paid = await one(`select i.id, i.stripe_number, i.total_minor from public.invoices i join public.payments p on p.invoice_id = i.id where i.profile_id = ${prof(SAMIR)} and i.kind = 'one_off' and i.status = 'paid' and p.stripe_id is not null and not p.added_by_coach and not exists (select 1 from public.credit_notes c where c.invoice_id = i.id) order by i.paid_at desc limit 1`);
    check('56 Samir has a one-off settled by card', Boolean(paid), '');
    const { ctx, page } = await pageAs(OWNER, { coach: true });
    await page.goto(`${APP}/coach/invoices/${paid.id}`);
    await settle(page, 2000);
    await page.getByRole('button', { name: /^Refund/ }).first().click();
    const check1 = page.getByRole('group', { name: `Refund ${paid.stripe_number}` });
    await check1.waitFor();
    // Cycle 4, B25a: one amount box, filled with all of it; a lower amount is a part refund.
    await check1.getByLabel('How much should go back?').fill('150');
    await shot(page, '56-refund-part-check-1280');
    const before = Number((await one(`select count(*)::int as n from public.credit_notes where invoice_id = '${paid.id}'`)).n);
    await check1.getByRole('button', { name: 'Refund £150' }).click();
    const note = await until(async () => one(`select kind, amount_minor, stripe_id from public.credit_notes where invoice_id = '${paid.id}'`));
    check('56 part refunded: one credit note of £150, refunded through Stripe', note?.kind === 'refund' && Number(note.amount_minor) === 15000 && /^(re|cn)_standin_/.test(note.stripe_id || '') && before === 0, JSON.stringify(note));
    await settle(page, 1200);
    check('56 ... and the toast says so', /Refunded £150\b/.test(await textOf(page)), (await textOf(page)).slice(0, 300));
    await shot(page, '56-refunded-part-1280');
    // Another, sent and not settled: voided.
    const voidId = (await one(`insert into public.invoices (coach_id, profile_id, kind, status, currency, lines, total_minor, paid_minor, terms_days, issued_on, due_on, settles_to, payer_name, payer_email, payer_zone, stripe_invoice_id, stripe_number, sent_at, source)
      select coach_id, id, 'one_off', 'sent', 'GBP', '[{"amount":30000,"description":"Board pack review"}]'::jsonb, 30000, 0, 14, current_date, current_date + 14, 'client', name, email, 'Europe/London', 'in_standin_void_samir', 'PRACTICE-0901', now(), 'portal'
      from public.client_profiles where email = '${SAMIR}' returning id`)).id;
    await page.goto(`${APP}/coach/invoices/${voidId}`);
    await settle(page, 2000);
    await page.getByRole('button', { name: /^Void this invoice/ }).click();
    const check2 = page.getByRole('group', { name: 'Void PRACTICE-0901' });
    await check2.waitFor();
    check('56 Void asks once, naming the invoice and its amount', /Void PRACTICE-0901, for £300\?/.test(await check2.innerText()));
    await shot(page, '56-void-check-1280');
    await check2.getByRole('button', { name: 'Void this invoice' }).click();
    const gone = await until(async () => { const r = await one(`select status, voided_at from public.invoices where id = '${voidId}'`); return r?.status === 'void' ? r : null; });
    check('56 voided: the invoice is void', Boolean(gone?.voided_at), JSON.stringify(gone));
    await settle(page, 1500);
    const after = await textOf(page);
    check('56 ... and its page says so, with nothing more to send or settle', /Invoice voided/i.test(after) && !/Mark as settled|Send it again/.test(after), after.slice(0, 400));
    await shot(page, '56-voided-1280');
    await ctx.close();
  }

  // ---------------------------------------------------------------- 57  a picked day goes into its own week
  if (ONLY.has('57')) {
    // Samir's plan, with one Strategy, and his sprint: week 2 runs now, so Thu 17 Dec is in week 3.
    const monday = new Date(); monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7) - 7);
    const start = monday.toISOString().slice(0, 10);
    await exec(`do $p$ declare u uuid := ${uid(SAMIR)}; pl uuid; begin
      if not exists (select 1 from public.performance_plans where user_id = u and status = 'active') then
        insert into public.performance_plans (user_id, mission) values (u, 'Lead the team through the merger calmly') returning id into pl;
        insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Protect time for deep work', 0);
        insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, '${start}', 4);
      end if; end $p$;`);
    const pick = new Date(monday); pick.setUTCDate(pick.getUTCDate() + 17); // week 3's Thursday
    const dayKey = pick.toISOString().slice(0, 10);
    const dayNum = String(pick.getUTCDate());
    const todoIn = async (source) => until(async () => one(`select planned_week, sprint_id is not null as planned from public.todos where user_id = ${uid(SAMIR)} and source = '${source}' and deleted_at is null order by created_at desc limit 1`), 8000);
    // The one commit-day control (C28-COMMIT-DAY, cycle 28: Today, Tomorrow, Next Monday, "Another day" opening the
    // month picker); older forms had a "When"/"Which day?" button (cycle 32, C31-SUITES: the walk found neither, so no
    // day was picked and the step went into this week).
    const anotherDay = (page) => page.locator('button.ds-answer:visible', { hasText: /^Another day$/ }).last();
    const pickDate = async (page, on = pick) => {
      const another = anotherDay(page);
      if (await another.count()) {
        await another.click(); await page.waitForTimeout(300);
        if ((await another.getAttribute('aria-expanded')) !== 'true') { await another.click(); await page.waitForTimeout(300); }
      } else await page.getByRole('button', { name: /Pick a date|^(When|By when\?|Which day\?)/ }).first().click();
      await page.waitForTimeout(300);
      const num = String(on.getUTCDate());
      // Move the calendar on to the day's month when it isn't showing.
      for (let i = 0; i < 2; i += 1) {
        const day = page.getByRole('button', { name: new RegExp(`\\b${num}\\b.*${on.toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' })}|^${num}$`) }).first();
        if (await day.count()) { await day.click(); return; }
        await page.getByRole('button', { name: /Next month/ }).first().click().catch(() => {});
      }
    };
    /** A guided tool walked as a person would: each step answered (boxes typed, a first answer chosen, the day picked), Next. */
    async function walk(page, { until: stop, words = 'Ask Zoë for her answer on the O’Brien renewal', max = 45, onStep = null }) {
      let last = '';
      for (let i = 0; i < max; i += 1) {
        if (await stop()) return true;
        const q = (await page.locator('h2:visible, .ds-guide-q:visible, legend:visible').allInnerTexts().catch(() => [])).join(' / ').slice(0, 120);
        if (process.env.DEBUG) console.log(`    step ${i}: ${q}`);
        if (onStep && (await onStep(page))) continue;
        // The one time picker (TimePick, cycle 4) is a text box too: it is given a time, never words.
        const boxes = page.locator('textarea:visible, input[type=text]:visible:not(.ds-tp-box), input:not([type]):visible');
        for (let k = 0; k < await boxes.count(); k += 1) { const b = boxes.nth(k); if (!(await b.inputValue().catch(() => 'x')) && !(await b.isDisabled().catch(() => true))) await b.fill(`${words} ${k + 1}`).catch(() => {}); }
        if (await page.getByRole('button', { name: /Pick a date/ }).count()) await pickDate(page).catch(() => {});
        const clock = page.locator('input[type=time]:visible, input.ds-tp-box:visible');
        for (let k = 0; k < await clock.count(); k += 1) {
          if (await clock.nth(k).inputValue().catch(() => 'x')) continue;
          await clock.nth(k).fill('07:30').catch(() => {});
          if (await clock.nth(k).evaluate((el) => el.classList.contains('ds-tp-box')).catch(() => false)) await clock.nth(k).press('Enter').catch(() => {});
        }
        // The commit's Strategy, picked by hand: it is never pre-picked, one Strategy included (B378 follow-on (d), NEXT.md
        // 10 Dec 02:22 answer 6d), and with none the step stays on its own day off the sprint (6b). Item 57 checks the
        // sprint week, so the walk picks Samir's Strategy as he would.
        const strat = page.getByRole('combobox', { name: /Which Strategy/ }).last();
        if (await strat.isVisible().catch(() => false) && /Choose/.test(await strat.innerText().catch(() => ''))) {
          await strat.click().catch(() => {}); await page.waitForTimeout(250);
          await page.getByRole('option').filter({ hasNotText: 'None of these' }).first().click().catch(() => {});
          await page.waitForTimeout(250);
        }
        const groups = page.locator('[role=radiogroup]:visible');
        for (let g = 0; g < await groups.count(); g += 1) { const grp = groups.nth(g); if (!(await grp.locator('[aria-checked=true]').count())) await grp.getByRole('radio').first().click().catch(() => {}); }
        const next = page.getByRole('button', { name: /^(Next|Finish my wash|Save my review|Save my plan|Save my pre-mortem|See my plan|Finish)$/ }).last();
        if (await next.count()) await next.click().catch(() => {});
        else if (q === last) {
          // A one-tap step with no radiogroup: its first answer.
          const opt = page.locator('[role=radio]:visible, .ds-answer:visible, [role=checkbox]:visible').first();
          if (await opt.count()) await opt.click().catch(() => {});
        } else {
          const opt = page.locator('.ds-answer:visible, [role=radio]:visible').first();
          if (await opt.count()) await opt.click().catch(() => {});
        }
        last = q;
        await settle(page, 450);
      }
      return stop();
    }
    // The Emotional wash: the step to act on, by Thu 17 Dec, This week chosen. It goes into week 3.
    {
      const { ctx, page } = await pageAs(SAMIR, { width: 390, height: 844, phone: true });
      await page.goto(`${APP}/emotional-wash`);
      await settle(page, 1500);
      let picked = false;
      const done = await walk(page, {
        until: async () => Boolean(await one(`select 1 as x from public.todos where user_id = ${uid(SAMIR)} and source = 'other_tool' and text like 'Ask Zoë%' and deleted_at is null`)),
        onStep: async (p) => {
          // The commit screen: "What will you do, and when?" with its day.
          if (!picked && (await anotherDay(p).count() || await p.getByRole('button', { name: /^When/ }).count())) { await pickDate(p); picked = true; await p.waitForTimeout(300); await shot(p, '57-wash-step-by-17-dec-390'); return false; }
          // Act on it (the thought's choice), when asked.
          const act = p.getByRole('radio', { name: /act on/i }).first();
          if (await act.count() && !(await act.getAttribute('aria-checked').catch(() => null))?.includes('true')) { await act.click().catch(() => {}); }
          return false;
        },
      });
      const t = await todoIn('other_tool');
      check('57 the Emotional wash\'s step goes into week 3, the week of its day, never this week', done && t?.planned_week === 3, JSON.stringify(t));
      await settle(page, 600);
      await shot(page, '57-wash-added-to-week-3-390', true);
      await ctx.close();
    }
    // The After-action review and Prepare for a difficult conversation. Their summary's "Add to this week" is gone: every
    // tool ends on the one commit step (Stage D's commit question; C28-COMMIT-DAY, the one commit-day control), so the
    // step is given week 3's Thursday there and must land in week 3 (cycle 32, C31-SUITES: the walk waited for a button
    // that no tool has any more).
    for (const [path, source, name] of [['/after-action-review', 'after_action_review', 'aar'], ['/prepare-for-a-difficult-conversation', 'other_tool', 'prep']]) {
      const { ctx, page } = await pageAs(SAMIR);
      await page.goto(`${APP}${path}`);
      await settle(page, 1500);
      const before = Number((await one(`select count(*)::int as n from public.todos where user_id = ${uid(SAMIR)} and deleted_at is null`)).n);
      let picked = false;
      const added = async () => Number((await one(`select count(*)::int as n from public.todos where user_id = ${uid(SAMIR)} and deleted_at is null`)).n) > before;
      const done = await walk(page, {
        until: added,
        onStep: async (p) => {
          if (!picked && await anotherDay(p).count()) { await pickDate(p); picked = true; await p.waitForTimeout(300); await shot(p, `57-${name}-step-by-17-dec-1280`); }
          return false;
        },
      });
      const t = done ? await one(`select planned_week, source from public.todos where user_id = ${uid(SAMIR)} and deleted_at is null order by created_at desc limit 1`) : null;
      check(`57 ${name}: the step by ${dayKey} goes into week 3`, picked && t?.planned_week === 3 && [source, 'other_tool'].includes(t?.source), JSON.stringify({ picked, ...t }));
      await settle(page, 800);
      await shot(page, `57-${name}-in-week-3-1280`, true);
      await ctx.close();
    }
    // The Meeting planner, Pre-mortem and Pressure plan: the picked day is kept with the saved plan, and their last
    // step makes one to-do in that day's week, linked to the plan (NEXT.md 19:25 item 2). A new day moves the same
    // to-do; once the person has moved it themselves their move wins; deleting the plan asks whether to keep it.
    const week4 = new Date(monday); week4.setUTCDate(week4.getUTCDate() + 24); // week 4's Thursday
    const week4Key = week4.toISOString().slice(0, 10);
    const commitTodos = async (decision) => sql(`select id, planned_week, source, deleted_at is not null as gone from public.todos where user_id = ${uid(SAMIR)} and source_id = '${decision}'`);
    const tools = [
      ['/plan-meeting', 'plan_meeting', 'meeting', 'meeting_plan', '/meeting-summary', 'Before the meeting'],
      ['/pre-mortem', 'inversion', 'premortem', 'pre_mortem', '/pre-mortem/summary', 'Your first step'],
      ['/pressure-plan', 'if_then_planning', 'pressure', 'other_tool', '/pressure-plan/summary', 'When you’ll rehearse'],
    ];
    for (const [path, type, name, source, , rowLabel] of tools) {
      const { ctx, page } = await pageAs(SAMIR);
      await page.goto(`${APP}${path}`);
      await settle(page, 1500);
      const saved = async () => one(`select id, form_data::text as f from public.decisions where user_id = ${uid(SAMIR)} and tool_type = '${type}' and form_data::text like '%${dayKey}%' order by updated_at desc limit 1`);
      let ticked = null;
      await walk(page, {
        until: async () => Boolean(await saved()) || /summary/.test(page.url()),
        onStep: async (p) => {
          // The commit step, once its day is picked: the tick, ticked by default.
          const tick = p.getByRole('checkbox', { name: 'Add to my to-dos' });
          if (ticked == null && await tick.count()) {
            const box = p.locator('textarea:visible').first();
            if (await box.count() && !(await box.inputValue())) await box.fill('Send Ines the board pack');
            if (await anotherDay(p).count() || await p.getByRole('button', { name: /Pick a date/ }).count()) { await pickDate(p).catch(() => {}); await p.waitForTimeout(300); }
            ticked = await tick.getAttribute('aria-checked');
            await shot(p, `57-${name}-last-step-tick-1280`);
          }
          return false;
        },
      });
      const row = await until(saved, 6000);
      check(`57 ${name}: the day picked (${dayKey}) is kept with the saved plan`, Boolean(row), page.url());
      check(`57 ${name}: "Add to my to-dos" is ticked once the day is picked`, ticked === 'true', String(ticked));
      const made = row ? await until(async () => { const r = await commitTodos(row.id); return r.length ? r : null; }, 8000) : null;
      check(`57 ${name}: its last step is one to-do in week 3, linked to the plan`, made?.length === 1 && made[0].planned_week === 3 && made[0].source === source && !made[0].gone, JSON.stringify(made));
      await shot(page, `57-${name}-saved-1280`, true);
      if (!row || made?.length !== 1) { await ctx.close(); continue; }
      // A new day, week 4's Thursday: the same to-do moves to week 4, never a second one.
      const reopenAndMoveDay = async (on) => {
        await page.goto(`${APP}${path}?id=${row.id}`);
        await settle(page, 1500);
        await page.getByRole('button', { name: new RegExp(`^Edit ${rowLabel}`, 'i') }).first().click();
        await settle(page, 400);
        await pickDate(page, on);
        await page.waitForTimeout(300);
        await page.getByRole('button', { name: /^(Save my edit|Next)$/ }).last().click();
        await settle(page, 800);
        await page.getByRole('button', { name: /^Save my (plan|pre-mortem)$/ }).last().click();
        await settle(page, 1200);
      };
      await reopenAndMoveDay(week4);
      const moved = await until(async () => { const r = await commitTodos(row.id); return r.length === 1 && r[0].planned_week === 4 ? r : null; }, 8000) || await commitTodos(row.id);
      check(`57 ${name}: a new day (${week4Key}) moves the same to-do to week 4`, moved.length === 1 && moved[0].id === made[0].id && moved[0].planned_week === 4, JSON.stringify(moved));
      if (name === 'meeting') {
        // Samir moves it to his Backlog himself; a later new day leaves it there (his move wins).
        await exec(`update public.todos set sprint_id = null, planned_week = null where id = '${made[0].id}'`);
        await reopenAndMoveDay(pick);
        await page.waitForTimeout(1500);
        const kept = await commitTodos(row.id);
        check('57 meeting: once Samir moved it to his Backlog, a new day leaves it there', kept.length === 1 && kept[0].planned_week === null, JSON.stringify(kept));
      }
      // Deleting the plan from My plans asks about the to-do.
      await page.goto(`${APP}/my-plans`);
      await settle(page, 1500);
      const title = await one(`select title from public.decisions where id = '${row.id}'`);
      await page.getByText(title.title, { exact: false }).first().click();
      await settle(page, 1500);
      await page.getByRole('button', { name: 'Delete', exact: true }).click();
      const ask = page.getByRole('dialog', { name: 'Keep the to-do it made?' });
      const asked = await ask.waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
      check(`57 ${name}: deleting the plan asks whether to keep the to-do`, asked && /Keep the to-do/.test(await ask.innerText()) && /Delete it too/.test(await ask.innerText()));
      if (asked) {
        await shot(page, `57-${name}-delete-asks-1280`);
        const alsoTodo = name !== 'premortem';
        await ask.getByRole('button', { name: alsoTodo ? 'Delete it too' : 'Keep the to-do' }).click();
        const after = await until(async () => (await one(`select count(*)::int as n from public.decisions where id = '${row.id}'`)).n === 0, 6000);
        const left = await commitTodos(row.id);
        check(`57 ${name}: the plan is deleted and its to-do ${alsoTodo ? 'with it' : 'kept'}`, after && left.length === 1 && left[0].gone === alsoTodo, JSON.stringify(left));
      }
      await ctx.close();
    }
  }

  // ---------------------------------------------------------------- 58  Add to-do: one per press
  if (ONLY.has('58')) {
    await exec(`do $p$ declare u uuid := ${uid(SAMIR)}; pl uuid; begin
      if not exists (select 1 from public.performance_plans where user_id = u and status = 'active') then
        insert into public.performance_plans (user_id, mission) values (u, 'Lead the team through the merger calmly') returning id into pl;
        insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Protect time for deep work', 0);
        insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, current_date - 7, 4);
      end if; end $p$;`);
    for (const [clicks, size] of [[2, { width: 390, height: 844, phone: true }], [3, { width: 1280, height: 900 }]]) {
      const { ctx, page } = await pageAs(SAMIR, size);
      await page.goto(`${APP}/performance-sprint`);
      await settle(page, 2000);
      const words = `Call Siobhán O’Neill about the renewal, ${clicks} clicks`;
      await page.getByRole('button', { name: /^Add a to-do|^Add$|^Add to-do/ }).first().click();
      const panel = page.getByRole('dialog');
      await panel.waitFor();
      await panel.getByRole('textbox').first().fill(words);
      const strat = panel.getByRole('combobox').first();
      if (await strat.count()) { await strat.click().catch(() => {}); await page.getByRole('option').first().click().catch(() => {}); }
      for (const g of await panel.getByRole('radiogroup').all()) { if (!(await g.locator('[aria-checked=true]').count())) await g.getByRole('radio').first().click().catch(() => {}); }
      await panel.getByRole('button', { name: 'Add to-do' }).click({ clickCount: clicks, delay: 40 });
      await settle(page, 1500);
      const n = Number((await one(`select count(*)::int as n from public.todos where user_id = ${uid(SAMIR)} and text = '${words.replace(/'/g, "''")}' and deleted_at is null`)).n);
      check(`58 a ${clicks === 2 ? 'double' : 'triple'} click on Add to-do saves one to-do`, n === 1, `${n} saved`);
      await shot(page, `58-${clicks}-clicks-one-todo-${size.width}`);
      await ctx.close();
    }
  }

  // ---------------------------------------------------------------- 59  Settings, Email hidden
  if (ONLY.has('59')) {
    const { ctx, page } = await pageAs(OWNER, { coach: true });
    await page.goto(`${APP}/coach/settings`);
    await settle(page, 2000);
    const nav = (await page.getByRole('navigation', { name: 'Settings sections' }).innerText()).split('\n').map((s) => s.trim());
    check('59 Settings has no Email section', !nav.includes('Email') && nav.includes('Business'), nav.join(', '));
    await shot(page, '59-settings-no-email-1280');
    await page.goto(`${APP}/coach/settings/email`);
    await settle(page, 1500);
    check('59 its old address goes back to Settings', new URL(page.url()).pathname === '/coach/settings' && !/Connect Gmail|copy-in address/i.test(await textOf(page)), page.url());
    await ctx.close();
  }
} catch (e) {
  fail += 1;
  console.log(`  FAIL stopped: ${String(e.message || e).slice(0, 400)}`);
} finally {
  await browser.close();
}
if (errors.length) console.log(`  page errors: ${[...new Set(errors)].slice(0, 5).join(' | ')}`);
console.log(`Lane 1 bugs (7 Dec): ${pass} passed, ${fail} failed.`);
process.exit(fail ? 1 : 0);
