// Cycle 24 (tools): the inside Health Check ends with one small next step that lands (NEXT.md 9 Dec 07:22 §5 note C7;
// Action first rule 2), on the LOCAL STAND-IN only, at 1280 and 390. A person with a plan and a sprint opens a finished
// version's results: "Your next step" after Questions to start with; Save with nothing says what's missing under its
// box; "What will you do first, and when?" typed, a day picked, "Add it to my week" ticked; Save my next step says
// "Added to this week" and makes one to-do in todos on that day, linked to the version (source_id), the version keeping
// it (form_data.next_step); a reload shows it again, and a second Save edits the same to-do (never a second one). The
// example report has no next step.
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only c24-hc-next --api-port 54510 --app-port 4411
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54510 APP_URL=http://127.0.0.1:4411 [SIZES=1280,390] \
//     node --import ./tests/scores/register.mjs tests/healthcheck/c24-next-step.mjs
// Invented people from tests/personas/people (p11 at 1280, p20 at 390 by default; PEOPLE=p05,p13 for others).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54510').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4411').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle24-shots/tools');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PEOPLE = (process.env.PEOPLE || '').split(',').filter(Boolean);
const RUN = process.env.RUN || '1';
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sql = (s) => db.sql(s);
const exec = (s) => db.exec(s);
const dayIn = (zone, d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(d);
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const mondayOf = (key) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width, zone) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`) }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

// A person with a plan, one Strategy, a sprint this week, and one finished Health Check version for their team.
async function person(p) {
  const email = await db.makeAccount({ ...p, plan: 'executive' }, `${RUN}hc`);
  const uid = await until(async () => (await sql(`select id from public.profiles where email = ${q(email)}`))[0]?.id);
  const today = dayIn(p.timeZone || 'Europe/London');
  await exec(`do $p$ declare u uuid := ${q(uid)}; pl uuid; begin
    insert into public.performance_plans (user_id, mission) values (u, ${q(p.ipp?.mission || 'Lead a calm, steady team')}) returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, 'Get the leadership team pulling one way', 0);
    insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, '${mondayOf(today)}', 6);
  end $p$;`);
  const id = randomUUID();
  const team = { id: randomUUID(), name: 'Leadership team' };
  const csfs = ['Win and keep the right clients', 'A team with the right skills', 'Cash to invest ahead of growth'];
  const projects = [['Client review programme', [3, 2, 1], 2, 4], ['Hiring plan for next year', [1, 3, 1], 4, 3], ['New reporting pack', [1, 1, 2], 3, 2]];
  const form = {
    shape: 2, team, date: today, made: 'team', from: null, step: null, shared_with_coach: false,
    data: {
      objective: 'Grow repeat work by a third by next autumn while keeping every client relationship healthy.',
      csfs: csfs.map((text, i) => ({ id: `f${i}`, text, level: [3, 2, 2][i] })),
      projects: projects.map(([text], i) => ({ id: `p${i}`, text, started: '2026-09', due: '2027-06' })),
      ratings: { owner: Object.fromEntries(projects.map(([, c, pr, r], i) => [`p${i}`, { contrib: Object.fromEntries(c.map((x, k) => [`f${k}`, x])), progress: pr, resource: r }])) },
      importantLine: 50,
      completedAt: `${today}T09:30:00Z`,
    },
  };
  await exec(`insert into public.decisions (id, user_id, tool_type, title, status, draft, form_data) values (${q(id)}, ${q(uid)}, 'strategic-alignment', 'Leadership team', 'completed', false, ${q(JSON.stringify(form))}::jsonb)`);
  return { email, uid, today, id };
}

async function pickDay(page, scope, today, n) {
  // The one commit-day control (cycle 29): "Another day" opens the month picker.
  await scope.getByRole('button', { name: 'Another day' }).first().click();
  await page.waitForTimeout(300);
  const key = addDay(today, n);
  const on = new Date(`${key}T12:00:00Z`);
  const month = on.toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });
  for (let i = 0; i < 3; i += 1) {
    const day = page.getByRole('button', { name: new RegExp(`\\b${on.getUTCDate()}\\b.*${month}`) }).first();
    if (await day.count()) { await day.click(); break; }
    await page.getByRole('button', { name: /Next month/ }).first().click();
  }
  await page.waitForTimeout(250);
  return key;
}
async function typeInto(page, loc, w) {
  await loc.click();
  await page.waitForTimeout(200);
  const writer = page.locator('.ds-focus textarea').last();
  if (await writer.isVisible().catch(() => false)) { await writer.fill(w); await page.locator('.ds-focus-done').last().click(); } else await loc.fill(w);
  await page.waitForTimeout(200);
}

async function walk(p, width) {
  const t = `hc-next ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const me = await person(p);
  const { ctx, page } = await pageAs(me.email, width, p.timeZone || 'Europe/London');
  try {
    await page.goto(`${APP}/strategic-alignment/version/${me.id}`);
    const card = page.locator('.hc-in-next');
    await card.waitFor({ timeout: 25000 });
    await settle(page, 600);
    await shot(page, `${t}-1-results-top`);
    // The order: Questions to start with, then the next step, then Versions (rule 29ar: the page's own next steps last).
    const order = await page.evaluate(() => {
      const labels = [...document.querySelectorAll('.hc-card')].map((c) => (c.querySelector('.hc-card-label, .ds-card-label, h2, h3')?.textContent || c.className).trim());
      return labels;
    });
    const at = (w) => order.findIndex((x) => x.includes(w));
    check(`${t}: "Your next step" comes after Questions to start with and before Versions`, at('Your next step') > at('Questions to start with') && at('Your next step') < at('Versions') && at('Questions to start with') >= 0, JSON.stringify(order));
    await card.scrollIntoViewIfNeeded();
    check(`${t}: it asks "What will you do first, and when?"`, (await words(card)).includes('What will you do first, and when?'), await words(card));
    // Save with nothing: the mistake line under its box, nothing made.
    await card.getByRole('button', { name: 'Save my next step' }).click();
    await page.waitForTimeout(400);
    check(`${t}: Save with nothing says what's missing`, (await words(card.locator('.ds-error'))).includes('Type your next step to carry on.'));
    await typeInto(page, card.getByRole('textbox').first(), 'Book an hour with Priya to agree who owns the client review programme');
    await card.getByRole('button', { name: 'Save my next step' }).click();
    await page.waitForTimeout(400);
    check(`${t}: ... and then the day`, (await words(card.locator('.ds-error'))).includes('Choose the day to carry on.'));
    const day = await pickDay(page, card, me.today, 3);
    const tick = card.getByRole('checkbox', { name: 'Add it to my week' });
    await tick.waitFor({ timeout: 8000 }).catch(() => {});
    check(`${t}: "Add it to my week" is ticked once a day is picked`, (await tick.count()) === 1 && await tick.isChecked().catch(() => false));
    // The Strategy is picked by hand (B378 follow-on (d), NEXT.md 10 Dec 02:22 answer 6d: never pre-picked, one
    // Strategy included; with none the step stays on its own day off the sprint, 6b). This check is the sprint path.
    const dd = card.getByRole('combobox', { name: /Which Strategy/ }).first();
    check(`${t}: the Strategy question says it's optional, nothing picked`, (await dd.count()) === 1 && (await words(card)).includes('Which Strategy does it serve? (optional)'));
    if (await dd.count()) { await dd.click(); await page.waitForTimeout(250); await page.getByRole('option', { name: 'Get the leadership team pulling one way' }).first().click().catch(() => {}); await page.waitForTimeout(250); }
    await shot(page, `${t}-2-next-step`);
    await card.getByRole('button', { name: 'Save my next step' }).click();
    const toast = await until(async () => { const w = await words(page.locator('.ds-toast').last()); return /Added to|Saved/.test(w) ? w : null; }, 8000);
    check(`${t}: Save says "Added to this week"`, toast && /^Added to this week/.test(toast), toast);
    await shot(page, `${t}-3-added`);
    const rows = await until(async () => { const r = await sql(`select id::text, text, planned_on::text as d, source_id::text as s, sprint_id is not null as in_sprint from public.todos where user_id = ${q(me.uid)} and deleted_at is null`); return r.length ? r : null; }, 10000) || [];
    check(`${t}: one to-do in todos, on the day picked, in the sprint, linked to the version`, rows.length === 1 && rows[0].d === day && rows[0].in_sprint && rows[0].s === me.id && rows[0].text === 'Book an hour with Priya to agree who owns the client review programme', JSON.stringify(rows));
    const kept = await until(async () => { const r = await sql(`select form_data->'next_step' as n from public.decisions where id = ${q(me.id)}`); return r[0]?.n?.todo?.id ? r[0].n : null; }, 10000);
    check(`${t}: the version keeps its next step and the to-do's id`, kept && kept.date === day && rows[0] && kept.todo.id === rows[0].id, JSON.stringify(kept));
    // A reload shows it again; a second Save with a new day moves the same to-do.
    await page.reload();
    await card.waitFor({ timeout: 25000 });
    await settle(page, 800);
    check(`${t}: after a reload the next step is still there`, (await card.getByRole('textbox').first().inputValue()).startsWith('Book an hour with Priya'));
    const later = await pickDay(page, card, me.today, 4);
    await card.getByRole('button', { name: 'Save my next step' }).click();
    const moved = await until(async () => { const r = await sql(`select planned_on::text as d from public.todos where user_id = ${q(me.uid)} and deleted_at is null`); return r.length === 1 && r[0].d === later ? r : null; }, 10000);
    const all = await sql(`select planned_on::text as d from public.todos where user_id = ${q(me.uid)} and deleted_at is null`);
    check(`${t}: a second Save with a new day moves the same to-do, never a second`, Boolean(moved), JSON.stringify(all));
    await shot(page, `${t}-4-moved`);
    // The example report is read only: no next step.
    await page.goto(`${APP}/strategic-alignment/example`);
    await settle(page, 1200);
    check(`${t}: the example report has no next step`, (await page.locator('.hc-in-next').count()) === 0);
  } finally { await ctx.close(); }
}

const people = loadPeople();
for (const width of SIZES) {
  const p = people.find((x) => x.id.startsWith(PEOPLE[SIZES.indexOf(width)] || (width < 600 ? 'p20' : 'p11')));
  try { await walk(p, width); } catch (e) { check(`hc-next ${width}: ran to the end`, false, e.message); }
}
await browser.close();
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc24-hc-next: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
