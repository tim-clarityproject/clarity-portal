// B177 and B233 (cycle 25; NEXT.md 9 Dec 07:22 and 09:22 item 3; Pipedrive's activities): a lead's next step with a
// day and a time shows on To-dos, Today and the Calendar, and a cold lead's check-in is a to-do on its day, linked to
// the lead (Today and To-dos), no separate Needs you row. In the browser, on the LOCAL STAND-IN only, as Alex Morgan
// (seed part 6). Invented names.
//
//   N1  a lead's page › Next step: words, today from Its day, 16:30 from Time, Save my edit: "Saved. The next step is on
//       your to-dos.", one to-do linked to the lead on today at 16:30
//   N2  it is on To-dos, on Today, and on the Calendar's week as a block
//   N3  the step edited to another time moves the same to-do (still one); taken away, its to-do goes
//   C1  a cold lead whose check-in is today (its check-in to-do as Mark as cold makes it, coldPlan) is on Today and
//       To-dos, linked to the lead; Needs you has no row for it
//   C2  Bring back takes its check-in to-do away
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> SIZES=1280|390 SHOTS=<folder> \
//     node --import ./tests/scores/register.mjs tests/agree/c25-lead-todos.mjs   (or run-suites --only c25-lead-todos)
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { standIn } from '../personas/lib/standin.mjs';
import { coldPlan } from '../../src/lib/coach/crm.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54640').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4364').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle25-shots/agree');
mkdirSync(SHOTS, { recursive: true });
const SIZE = Number((process.env.SIZES || '1280').split(',')[0]);
const PHONE = SIZE < 600;
const OWNER = 'local-coach-owner@example.com';
const db = standIn(API);

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 15000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 400)); } };
const words = async (page) => (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `b177-${name}-${SIZE}.png`), fullPage: false }).catch(() => {});
const settle = (page, ms = 700) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayTitle = (key) => `${DAYS[new Date(`${key}T12:00:00Z`).getUTCDay()]} ${Number(key.slice(8))} ${MONTHS[Number(key.slice(5, 7)) - 1]}`;

const coach = (await db.sql(`select id from public.coaches where role = 'owner' order by created_at limit 1`))[0];
// Two open leads of Alex's (never won, never cold): one for the next step, one to go cold.
const open = await db.sql(`select l.id, l.name from public.coach_leads l left join public.coach_lead_stages s on s.id = l.stage_id
  where l.coach_id = '${coach.id}' and l.cold_at is null and l.merged_into is null and coalesce(s.is_won, false) = false order by l.name limit 2`);
check('two open leads to work with', open.length === 2, JSON.stringify(open));
const [lead, other] = open;
// A step of its own, so the to-do is only this check's.
await db.sql(`update public.coach_leads set next_step = null, next_step_on = null, next_step_time = null where id in (${q(lead.id)}, ${q(other.id)}) returning id`);
const STEP = 'Send the programme outline in Spanish';

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
const session = await db.session(OWNER);
const ctx = await browser.newContext({ viewport: { width: SIZE, height: PHONE ? 844 : 900 }, isMobile: PHONE, hasTouch: PHONE, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'Europe/London' });
await ctx.addInitScript(({ v }) => { try { localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(session) });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
// Only this check's own to-dos (the seed links others to these leads).
const todosOf = async (id, title = STEP) => db.sql(`select id, title, planned_on::text as on, to_char(planned_time, 'HH24:MI') as at, done_at from public.coach_todos where lead_id = ${q(id)} and done_at is null and title = ${q(title)}`);

// N1
await page.goto(`${APP}/coach/leads/${lead.id}`);
await page.getByRole('button', { name: /^Next step/ }).first().waitFor();
await settle(page);
await page.getByRole('button', { name: /^Next step/ }).first().click();
const sheet = page.getByRole('dialog', { name: 'Next step' });
await sheet.waitFor();
await sheet.getByLabel('Next step', { exact: true }).fill(STEP);
await sheet.getByRole('button', { name: /Its day|Pick a date/ }).first().click().catch(() => {});
const pickBox = page.locator('.ds-cal-grid').last();
await pickBox.waitFor({ timeout: 5000 }).catch(() => {});
await pickBox.locator(`button[data-key="${TODAY}"]`).first().click();
const time = sheet.getByRole('combobox', { name: /^Time/ }).first();
await time.waitFor({ timeout: 5000 }).catch(() => {});
await time.fill('16:30').catch(() => {});
await time.press('Enter').catch(() => {});
await shot(page, 'sheet');
await sheet.getByRole('button', { name: 'Save my edit' }).click();
const saidN1 = await until(async () => /Saved\. The next step is on your to-dos\./.test(await words(page)));
check('N1 "Saved. The next step is on your to-dos."', Boolean(saidN1), (await words(page)).slice(0, 300));
const t1 = await until(async () => { const r = await todosOf(lead.id); return r.length && r; });
check('N1 one to-do, linked to the lead, today at 16:30', Array.isArray(t1) && t1.length === 1 && t1[0].title === STEP && t1[0].on === TODAY && t1[0].at === '16:30', JSON.stringify(t1));
await settle(page);
await shot(page, 'lead-after');

// N2
await page.goto(`${APP}/coach/todos`);
await until(async () => (await words(page)).includes(STEP));
await settle(page);
await shot(page, 'todos');
check('N2 it is on To-dos', (await words(page)).includes(STEP));
await page.goto(`${APP}/coach`);
await until(async () => (await words(page)).includes(STEP));
await settle(page);
await shot(page, 'today');
check('N2 it is on Today', (await words(page)).includes(STEP));
await page.goto(`${APP}/coach/calendar`);
// The week's grid (Google Calendar's week): the to-do as a block by its own words, at its time.
await page.getByRole('radio', { name: 'Week' }).or(page.getByRole('button', { name: 'Week', exact: true })).first().click().catch(() => {});
const onCal = await until(async () => (await page.getByText(STEP, { exact: true }).count()) > 0);
await page.getByText(STEP, { exact: true }).first().scrollIntoViewIfNeeded().catch(() => {});
await settle(page);
await shot(page, 'calendar');
check('N2 it is on the Calendar as a block', Boolean(onCal));

// N3
await page.goto(`${APP}/coach/leads/${lead.id}`);
await page.getByRole('button', { name: /^Next step/ }).first().click();
await sheet.waitFor();
const time2 = sheet.getByRole('combobox', { name: /^Time/ }).first();
await time2.fill('10:15').catch(() => {});
await time2.press('Enter').catch(() => {});
await sheet.getByRole('button', { name: 'Save my edit' }).click();
const t2 = await until(async () => { const r = await todosOf(lead.id); return r.length === 1 && r[0].at === '10:15' && r; });
check('N3 another time moves the same to-do (still one)', Boolean(t2) && t2[0].id === t1?.[0]?.id, JSON.stringify(await todosOf(lead.id)));
await settle(page);
await page.getByRole('button', { name: /^Next step/ }).first().click();
await sheet.waitFor();
await sheet.getByLabel('Next step', { exact: true }).fill('');
await sheet.getByRole('button', { name: 'Save my edit' }).click();
const gone = await until(async () => (await todosOf(lead.id)).length === 0);
check('N3 the step taken away takes its to-do', Boolean(gone), JSON.stringify(await todosOf(lead.id)));

// C1: the other lead marked cold with a check-in, as Mark as cold makes it (coldPlan), its check-in today.
const leadRow = (await db.sql(`select * from public.coach_leads where id = ${q(other.id)}`))[0];
const plan = coldPlan(leadRow, { reason: 'timing', check: '3m' }, { eventId: crypto.randomUUID(), todoId: crypto.randomUUID(), nowIso: new Date().toISOString(), todayKey: TODAY });
await db.sql(`update public.coach_leads set cold_at = now(), cold_reason = ${q(plan.lead.cold_reason)}, cold_check_on = ${q(TODAY)}, next_step = null where id = ${q(other.id)} returning id`);
await db.sql(`insert into public.coach_todos (id, coach_id, title, planned_on, first_planned_on, lead_id, someday) values (${q(plan.todo.id)}, ${q(coach.id)}, ${q(plan.todo.title)}, ${q(TODAY)}, ${q(TODAY)}, ${q(other.id)}, false) returning id`);
await page.goto(`${APP}/coach`);
const checkIn = `Check in with ${other.name}`;
await until(async () => (await words(page)).includes(checkIn));
await settle(page);
await shot(page, 'today-checkin');
const today = await words(page);
check('C1 the check-in is on Today', today.includes(checkIn), today.slice(0, 400));
check('C1 Needs you has no row of its own for it', !/Needs you[^.]*Check in with/i.test(today.replace(checkIn, '')) && (today.match(new RegExp(checkIn, 'g')) || []).length === 1);
await page.goto(`${APP}/coach/todos`);
await until(async () => (await words(page)).includes(checkIn));
check('C1 the check-in is on To-dos', (await words(page)).includes(checkIn));

// C2
await page.goto(`${APP}/coach/leads/${other.id}`);
await page.getByRole('button', { name: 'Bring back' }).first().click().catch(() => page.getByText('Bring back').first().click());
const back = await until(async () => (await todosOf(other.id, `Check in with ${other.name}`)).length === 0);
await settle(page);
await shot(page, 'brought-back');
check('C2 Bring back takes its check-in to-do away', Boolean(back), JSON.stringify(await todosOf(other.id, `Check in with ${other.name}`)));

check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
