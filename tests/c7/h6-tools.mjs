// Cycle 7, helper h6: the client tools' fixes done in the browser as people would, on the LOCAL STAND-IN only
// (working rules 1, 5, 6, 8 and 13), at 1280 and 390, as test people from tests/personas/people (a fresh account
// each run):
//
//   audit  B133 and B134: the Time audit ends on its commit. "How specifically will you take action on this?", the day
//          picked ("Which day?"; Finish without one says "Pick the day to carry on.") and, with a plan, "Add to my
//          to-dos" ticked: Finish saves at once with no "Name this audit" panel, named by the activity acted on first; the summary
//          says when and where the to-do went; one to-do (source 'other_tool', source_id the audit) on that day.
//          Edited and finished again with a new day, it is still one to-do, moved to the new day. With no plan there is
//          no tick and no to-do, and the audit still saves.
//   feedback  B134: Give difficult feedback saves on Finish with no naming panel, named from what was noticed.
//   wash   B132: two washes the same day read "Today’s wash, 09:05" and "Today’s wash, 18:40" in My plans.
//   breathe  C6-6 (390): My coaching's Book a session opens its month with the last week above the Breathe button.
//   ep4    C6-EP4: Alex gives Sam's retainer (Ongoing, monthly) 60 minutes with 30 and 90 too by item 61's picker, and
//          Sam books 90 minutes on My coaching.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54760 APP_URL=http://127.0.0.1:4760 [SIZES=1280,390] [PARTS=audit,feedback,wash]
//     [PEOPLE=p07,p17] [RUNS=1] [SHOTS=<folder>] node --import ./tests/scores/register.mjs tests/c7/h6-tools.mjs
//   (or tests/suites/run-suites.mjs --only c7-h6-tools)
// Writes only to the stand-in. Prints names and counts only, never a token.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';
import { getAppDay } from '../../src/lib/time/appDay.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54760').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4760').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle7-shots/h6');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'audit,feedback,wash,breathe,ep4').split(','));
const WANT = (process.env.PEOPLE || 'p07,p17').split(',');
const RUNS = Number(process.env.RUNS || 1);
const db = standIn(API);
const people = loadPeople().filter((p) => WANT.some((w) => p.id.startsWith(w)));

let pass = 0; let fail = 0;
const check = (name, good, said = '') => {
  if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); }
};
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const retry = async (fn) => {
  for (let i = 0; ; i += 1) {
    try { return await fn(); } catch (e) { if (i >= 5 || !/read-only/.test(e.message)) throw e; await new Promise((r) => setTimeout(r, 400)); }
  }
};
const exec = (s) => retry(() => db.exec(s));
const sql = (s) => retry(() => db.sql(s));
const uidOf = async (email) => { const id = await until(async () => (await sql(`select id from public.profiles where email = ${q(email)}`))[0]?.id); if (!id) throw new Error(`no account for ${email}`); return id; };

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, width, zone = 'Europe/London', aal2 = false) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: zone });
  const s = aal2 ? await (await fetch(`${API}/__session?email=${encodeURIComponent(email)}&aal=aal2`)).json() : await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(25000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 500) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`), fullPage: true }).catch(() => {});
const text = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const nextIn = async (page) => { await page.waitForTimeout(450); await page.locator('.ds-guide-next, .ds-tool-foot .ds-btn--primary').first().click(); };
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
function thisMonday() { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }

async function pickDay(page, label, n) {
  const dateBox = page.locator('.ds-choice', { hasText: label }).locator('button.ds-date').last();
  // The one commit-day control (cycle 28): "Another day" opens the month picker.
  const box = (await dateBox.count()) ? dateBox : page.getByRole('button', { name: 'Another day' }).last();
  await box.click();
  await page.waitForTimeout(300);
  const on = addDays(n);
  const month = on.toLocaleString('en-GB', { month: 'long' });
  for (let i = 0; i < 3; i += 1) {
    const day = page.getByRole('button', { name: new RegExp(`\\b${on.getDate()}\\b.*${month}`) }).first();
    if (await day.count()) { await day.click(); break; }
    await page.getByRole('button', { name: /Next month/ }).first().click();
  }
  await page.waitForTimeout(250);
  return text(box);
}
async function typeInto(page, loc, words) {
  await loc.click();
  await page.waitForTimeout(250);
  const writer = page.locator('.ds-focus textarea').last();
  if (await writer.isVisible().catch(() => false)) {
    await writer.fill(words);
    await page.locator('.ds-focus-done').last().click();
  } else {
    await loc.fill(words);
  }
  await page.waitForTimeout(200);
}

/** A plan with one Strategy and a sprint that began this Monday, so a to-do has a Strategy to serve and a week. */
async function seedPlan(uid, p) {
  await exec(`do $p$ declare u uuid := ${q(uid)}; pl uuid; begin
    insert into public.performance_plans (user_id, mission) values (u, ${q(p.ipp?.mission || 'Lead a calm, steady team')}) returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Protect deep work', 0);
    insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, '${dayKey(thisMonday())}', 6);
  end $p$;`);
}

const ACTS = {
  p07: [['Internal status meetings', 3, 'Delegate it'], ['Reformatting other people’s decks', 2, 'Stop it']],
  p17: [['Chasing expense approvals', 2, 'Automate it'], ['Month-end spreadsheet tidy', 4, 'Do it later']],
};

// ---------------------------------------------------------------- audit
async function audit(p, width, run, withPlan) {
  const tag = `audit ${p.id.slice(0, 3)} ${width} r${run}${withPlan ? '' : ' no-plan'}`;
  const email = await retry(() => db.makeAccount(p, run));
  const uid = await uidOf(email);
  if (withPlan) await seedPlan(uid, p);
  const acts = ACTS[p.id.slice(0, 3)] || ACTS.p07;
  const { ctx, page } = await pageAs(email, width, p.timeZone);
  try {
    await page.goto(`${APP}/time-audit`);
    const first = page.getByRole('textbox', { name: 'Activity 1' });
    await first.waitFor();
    for (let i = 0; i < acts.length; i += 1) {
      const [name, hours] = acts[i];
      if (i > 0) { await page.getByRole('button', { name: 'Add activity' }).click(); await page.waitForTimeout(200); }
      await page.getByRole('textbox', { name: `Activity ${i + 1}` }).fill(name);
      for (let h = 0; h < hours; h += 1) await page.getByRole('button', { name: 'More hours' }).nth(i).click();
    }
    for (const [name, , choice] of acts) await page.getByRole('radiogroup', { name: `Action for ${name}` }).getByRole('radio', { name: choice, exact: true }).click();
    const firstPick = page.getByRole('combobox', { name: /Which one will you take action on first/ }).first();
    await firstPick.click();
    await page.getByRole('option').filter({ hasText: acts[0][0] }).first().click();
    await typeInto(page, page.getByRole('textbox', { name: 'What will you do with the time instead?' }), 'Two hours a week on the client pitch');
    const how = `Ask ${p.id.startsWith('p07') ? 'Priya' : 'Owen'} to run ${acts[0][0].toLowerCase()} from next week`;
    await typeInto(page, page.getByRole('textbox', { name: 'How specifically will you take action on this?' }), how);
    // Finish without a day: the commit can't be skipped.
    await page.getByRole('button', { name: 'Finish' }).click();
    await page.waitForTimeout(400);
    const need = await text(page.locator('[data-field="ta-commit"] [role=alert]'));
    check(`${tag}: Finish without a day says what's missing`, need === 'Pick the day to carry on.', need);
    await pickDay(page, 'Which day?', 3);
    const tick = page.getByRole('checkbox', { name: 'Add to my to-dos' });
    if (withPlan) check(`${tag}: "Add to my to-dos" ticked once the day is picked`, (await tick.count()) === 1 && (await tick.isChecked()));
    else check(`${tag}: with no Strategy, no tick (the audit saves alone)`, (await tick.count()) === 0);
    await shot(page, `${tag}-1-commit`);
    await page.getByRole('button', { name: 'Finish' }).click();
    await page.waitForTimeout(600);
    check(`${tag} B134: no "Name this audit" panel`, (await page.getByRole('dialog', { name: /Name this/ }).count()) === 0);
    await page.waitForURL(/time-audit\/summary/, { timeout: 20000 }).catch(() => {});
    check(`${tag}: Finish goes straight to the summary`, /time-audit\/summary/.test(page.url()), page.url());
    await page.locator('[data-field="ta-when"]').waitFor({ timeout: 15000 }).catch(() => {});
    await settle(page, 300);
    const when = await text(page.locator('[data-field="ta-when"]'));
    const want = addDays(3);
    const dayWords = `${want.getDate()} ${want.toLocaleString('en-GB', { month: 'short' })}`;
    // Nothing is pre-picked, so the step has no Strategy and is on its own day's list (B378 follow-ons (b) and (d),
    // NEXT.md 10 Dec 02:22 answers 6b and 6d: "It's on your list for Sat 12 Dec.", never "It's in your backlog.").
    check(`${tag}: the summary says the day${withPlan ? ' and that it’s on that day’s list' : ''}`, when.includes(dayWords) && (withPlan ? /It’s on your list for /.test(when) && !/backlog/.test(when) : !/It’s (in|on)/.test(when)), when);
    const title = await text(page.locator('.plan-summary-head h1, .plan-summary-head .ds-title').first());
    check(`${tag}: named from the activity acted on first`, title.toLowerCase() === acts[0][0].toLowerCase(), title);
    await shot(page, `${tag}-2-summary`);
    const [row] = await until(async () => { const r = await sql(`select id, title, form_data->'commitTodo'->>'id' as todo from public.decisions where user_id = ${q(uid)} and tool_type = 'stop_doing_audit'`); return r.length ? r : null; }) || [];
    check(`${tag}: one audit saved, titled by the activity acted on first`, Boolean(row) && row.title === acts[0][0], JSON.stringify(row));
    const todos = await sql(`select id, text, source, source_id::text as sid, planned_on::text as d from public.todos where user_id = ${q(uid)}`);
    if (withPlan) {
      check(`${tag}: one to-do, its words what they'll do, on the day, linked to the audit`, todos.length === 1 && todos[0].text === how && todos[0].source === 'other_tool' && todos[0].sid === row?.id && todos[0].d === dayKey(want) && row?.todo === todos[0].id, JSON.stringify(todos));
      // Edited: a new day moves the same to-do; never a second.
      await page.getByRole('button', { name: 'Edit audit' }).click();
      await page.getByRole('textbox', { name: 'Activity 1' }).waitFor();
      await settle(page, 400);
      await pickDay(page, 'Which day?', 5);
      await page.getByRole('button', { name: 'Finish' }).click();
      await page.waitForURL(/time-audit\/summary/, { timeout: 20000 }).catch(() => {});
      const moved = await until(async () => { const t = await sql(`select id, planned_on::text as d from public.todos where user_id = ${q(uid)}`); return t.length === 1 && t[0].d === dayKey(addDays(5)) ? t : null; });
      check(`${tag}: edited with a new day, still one to-do, on the new day`, Boolean(moved), JSON.stringify(await sql(`select planned_on::text as d from public.todos where user_id = ${q(uid)}`)));
      const audits = (await sql(`select count(*)::int as n from public.decisions where user_id = ${q(uid)} and tool_type = 'stop_doing_audit'`))[0].n;
      check(`${tag}: still one audit`, audits === 1, audits);
    } else {
      check(`${tag}: no to-do without a Strategy`, todos.length === 0, JSON.stringify(todos));
    }
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- feedback
async function feedback(p, width, run) {
  const tag = `feedback ${p.id.slice(0, 3)} ${width} r${run}`;
  const email = await retry(() => db.makeAccount({ ...p, plan: 'executive' }, run));
  const uid = await uidOf(email);
  const { ctx, page } = await pageAs(email, width, p.timeZone);
  try {
    await page.goto(`${APP}/give-difficult-feedback`);
    const success = page.getByRole('textbox', { name: 'What would success look like for you?' });
    await success.waitFor();
    await typeInto(page, success, 'We agree a deadline and both keep it');
    await nextIn(page);
    const noticed = 'the client notes have gone out a day late three times this month';
    await typeInto(page, page.getByRole('textbox', { name: 'What have you noticed?' }), noticed);
    await typeInto(page, page.getByRole('textbox', { name: 'What do you need from them?' }), 'the notes out by Thursday at five');
    await nextIn(page);
    await page.getByText('Coaching questions').first().waitFor();
    await nextIn(page);
    await page.getByText('Which day?').first().waitFor();
    await pickDay(page, 'Which day?', 2);
    await nextIn(page);
    await page.waitForTimeout(600);
    check(`${tag} B134: no naming panel, and nothing says "My decisions"`, (await page.getByRole('dialog', { name: /Name this/ }).count()) === 0 && (await page.getByText('My decisions').count()) === 0);
    await page.waitForURL(/give-difficult-feedback\/summary/, { timeout: 20000 }).catch(() => {});
    check(`${tag}: Finish goes straight to the summary`, /give-difficult-feedback\/summary/.test(page.url()), page.url());
    await page.locator('.tc-script').waitFor({ timeout: 15000 }).catch(() => {});
    await settle(page, 300);
    const [row] = await sql(`select title from public.decisions where user_id = ${q(uid)} and tool_type = 'tough-conversation'`);
    check(`${tag}: named from what was noticed, cut at a whole word`, Boolean(row) && noticed.startsWith(row.title.replace(/…$/, '')) && row.title.length <= 60, JSON.stringify(row));
    check(`${tag}: with a script, Copy script is the main button`, /ds-btn--primary/.test(await page.getByRole('button', { name: 'Copy script' }).getAttribute('class').catch(() => '')));
    await shot(page, `${tag}-summary`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- wash
async function wash(p, width, run) {
  const tag = `wash ${p.id.slice(0, 3)} ${width} r${run}`;
  const email = await retry(() => db.makeAccount(p, run));
  const uid = await uidOf(email);
  // Both on the app's own today (its day runs 04:00 to 03:59 London, time-zones.md rule 13), at 09:05 and 18:40 London
  // time: before 04:00 the calendar's date is already the app's tomorrow, whose washes are named by their weekday.
  const today = getAppDay();
  const at = (h, m) => {
    const guess = Date.parse(`${today}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00Z`);
    const london = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(guess));
    const [lh, lm] = london.split(':').map(Number);
    return new Date(guess - ((lh * 60 + lm) - (h * 60 + m)) * 60000).toISOString();
  };
  await exec(`insert into public.tool_answers (user_id, tool, title, status, answers, finished_at, created_at, updated_at) values
    (${q(uid)}, 'emotional_wash', 'Your wash', 'completed', '{}'::jsonb, ${q(at(9, 5))}, ${q(at(9, 5))}, ${q(at(9, 5))}),
    (${q(uid)}, 'emotional_wash', 'Your wash', 'completed', '{}'::jsonb, ${q(at(18, 40))}, ${q(at(18, 40))}, ${q(at(18, 40))})`);
  const { ctx, page } = await pageAs(email, width, p.timeZone);
  try {
    await page.goto(`${APP}/my-plans`);
    await page.getByText(/Today’s wash/).first().waitFor({ timeout: 20000 }).catch(() => {});
    await settle(page, 300);
    const body = await text(page.locator('main, .plan-page').first());
    // The page reads times in the person's own zone, and days by the app's day (London), so two washes on one app day
    // carry their times wherever the person is.
    const seen = (body.match(/(Today|Yesterday)’s wash(, \d{2}:\d{2})?/g) || []);
    check(`${tag} B132: two washes on one app day are told apart by their times`, seen.length === 2 && seen[0] !== seen[1] && seen.every((x) => /^Today’s wash, \d\d:\d\d$/.test(x)), body.slice(0, 400));
    check(`${tag}: never "Your wash" as a row's name`, !/Your wash/.test(body), body.slice(0, 400));
    await shot(page, `${tag}-my-plans`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- breathe (C6-6)
async function breathe(width, run) {
  if (width >= 1024) return; // nothing floats on a laptop
  const tag = `breathe ${width} r${run}`;
  const { ctx, page } = await pageAs('local-client@example.com', width);
  try {
    await page.goto(`${APP}/coaching`);
    const book = page.getByRole('button', { name: 'Book a session', exact: true });
    await book.waitFor({ timeout: 20000 });
    await book.scrollIntoViewIfNeeded();
    await book.click();
    await page.getByRole('group', { name: 'Book a session' }).waitFor();
    await page.waitForTimeout(1200);
    const at = await page.evaluate(() => {
      const orb = document.querySelector('.ds-orb--fixed')?.getBoundingClientRect();
      const group = document.querySelector('.coaching-book');
      const days = [...(group?.querySelectorAll('button') || [])].filter((b) => /^\d{1,2}$/.test(b.textContent.trim()));
      const last = days[days.length - 1]?.getBoundingClientRect();
      return { orb: orb && Math.round(orb.top), last: last && Math.round(last.bottom), groupTop: group && Math.round(group.getBoundingClientRect().top) };
    });
    check(`${tag} C6-6: the month's last week opens above the Breathe button, its top still in view`, Boolean(at.orb && at.last) && at.last <= at.orb && at.groupTop >= 0, JSON.stringify(at));
    await shot(page, `${tag}-book`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- ep4 (C6-EP4): a retainer's lengths, picked
// Alex (the owner) gives Sam's ongoing coaching (a retainer, invoiced monthly) 60 minutes with 30 and 90 too, in the
// engagement's own form with item 61's picker ("They can book other lengths too"), at the coach's width; then Sam books
// a 90-minute session on My coaching, as Calendly offers several durations.
async function ep4(width, run) {
  const tag = `ep4 ${width} r${run}`;
  const [sam] = await sql(`select id, user_id, email from public.client_profiles where email = 'local-client@example.com'`);
  const [alex] = await sql(`select id from public.coaches where role = 'owner' and active limit 1`);
  await exec(`update public.engagements set status = 'ended' where profile_id = ${q(sam.id)} and status = 'active';
    delete from public.coach_sessions where profile_id = ${q(sam.id)} and outcome is null and starts_at > now();
    insert into public.engagements (coach_id, profile_id, kind, status, starts_on, every_weeks, default_minutes, invoicing, price_minor, currency, price_per)
      values (${q(alex.id)}, ${q(sam.id)}, 'ongoing', 'active', current_date, 2, 60, 'monthly', 120000, 'GBP', 'month');`);
  const [eng] = await sql(`select id from public.engagements where profile_id = ${q(sam.id)} and status = 'active'`);
  {
    const { ctx, page } = await pageAs('local-coach-owner@example.com', width, 'Europe/London', true);
    try {
      await page.goto(`${APP}/coach/clients/${sam.id}`);
      await settle(page, 1500);
      const fold = page.getByRole('button', { name: /^Engagement/ }).first();
      if ((await fold.getAttribute('aria-expanded').catch(() => 'true')) === 'false') await fold.click();
      // Since cycle 7 (NEXT.md 8 Dec 12:45) an engagement's values open its form where they show.
      await page.getByRole('button', { name: /\. Edit the engagement$/ }).first().click();
      const panel = page.getByRole('dialog', { name: 'Edit engagement' });
      await panel.waitFor();
      const kind = await panel.locator('[data-field="kind"] [aria-checked="true"]').innerText().catch(() => '');
      check(`${tag}: the edit opens on Ongoing, as saved`, /Ongoing/.test(kind), kind);
      check(`${tag}: its usual length is 60 min, picked`, (await panel.locator('[data-field="minutes"]').getByRole('radio', { name: '60 min' }).getAttribute('aria-checked')) === 'true');
      await panel.getByRole('button', { name: 'They can book other lengths too' }).click();
      const also = panel.locator('[data-field="also"]');
      await also.waitFor();
      const offered = (await also.innerText()).replace(/\s+/g, ' ');
      check(`${tag}: the picker offers other lengths, never the usual one again`, /30 minutes/.test(offered) && /90 minutes/.test(offered) && !/\b60 minutes/.test(offered), offered);
      await also.getByText('30 minutes', { exact: true }).click();
      await also.getByText('90 minutes', { exact: true }).click();
      await shot(page, `${tag}-1-lengths`);
      await panel.getByRole('button', { name: 'Save my edit' }).click();
      const saved = await until(async () => { const [e] = await sql(`select kind, default_minutes, session_lengths, invoicing, price_per from public.engagements where id = ${q(eng.id)}`); return Array.isArray(e?.session_lengths) && e.session_lengths.length === 3 ? e : null; });
      check(`${tag}: kept as a retainer, 60 minutes with 30 and 90 too, still invoiced monthly`, saved?.kind === 'ongoing' && saved?.default_minutes === 60 && JSON.stringify([...saved.session_lengths].sort((a, b) => a - b)) === '[30,60,90]' && saved?.invoicing === 'monthly' && saved?.price_per === 'month', JSON.stringify(saved));
      await settle(page, 600);
      const booked = await text(page.getByText(/Booked as/).first().locator('..'));
      check(`${tag}: Sam's page says how he books`, /30, 60 or 90 minutes|60, 30 or 90 minutes|60 minutes, or 30 or 90/.test(booked) || (/30/.test(booked) && /90/.test(booked)), booked);
      await shot(page, `${tag}-2-client-page`);
    } finally { await ctx.close(); }
  }
  {
    const { ctx, page } = await pageAs('local-client@example.com', width);
    try {
      await page.goto(`${APP}/coaching`);
      const book = page.getByRole('button', { name: 'Book a session', exact: true });
      await book.waitFor({ timeout: 20000 });
      await book.click();
      await settle(page, 1200);
      const lens = (await page.getByRole('radiogroup', { name: /How long/ }).getByRole('radio').allInnerTexts().catch(() => [])).map((t) => t.trim());
      check(`${tag}: Sam is offered 30, 60 or 90 minutes`, lens.length === 3 && ['30 minutes', '60 minutes', '90 minutes'].every((x) => lens.includes(x)), JSON.stringify(lens));
      await page.getByRole('radiogroup', { name: /How long/ }).getByRole('radio', { name: '90 minutes' }).click();
      await settle(page, 1200);
      const time = page.locator('.coaching-book [role=radio]').filter({ hasText: /\d\d?:\d\d/ });
      if (await until(async () => (await time.count()) > 0, 8000)) await time.first().click();
      await shot(page, `${tag}-3-sam-books-90`);
      await page.locator('.coaching-book').getByRole('button', { name: /^Book/ }).click();
      const call = await until(async () => { const [c] = await sql(`select starts_at, ends_at from public.coach_cal_items where profile_id = ${q(sam.id)} and starts_at > now() order by created_at desc limit 1`); return c && (new Date(c.ends_at) - new Date(c.starts_at)) === 90 * 60000 ? c : null; });
      check(`${tag}: a 90-minute session is booked`, Boolean(call), JSON.stringify(call));
    } finally { await ctx.close(); }
  }
}

try {
  if (PARTS.has('ep4')) for (const width of SIZES) await ep4(width, 1);
  if (PARTS.has('breathe')) for (const width of SIZES) await breathe(width, 1);
  for (let run = 1; run <= RUNS; run += 1) {
    for (const width of SIZES) {
      for (const p of people) {
        if (PARTS.has('audit')) { await audit(p, width, run, true); await audit(p, width, run + 100, false); }
        if (PARTS.has('feedback')) await feedback(p, width, run);
        if (PARTS.has('wash')) await wash(p, width, run);
      }
    }
  }
} catch (e) {
  fail += 1;
  console.log(`FAIL the walk stopped: ${String(e.message).split('\n')[0].slice(0, 300)}`);
} finally {
  await browser.close();
}
check('no page error on the way', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
