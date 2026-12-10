// Cycle 5, round 3, helper r3-sweep-client: the sweep's client bugs of 8 Dec (sweep-slice0-cycle5.md), done in the
// browser as people would, on the LOCAL STAND-IN only (working rules 1, 5, 6, 8 and 13), at 1280 and 390, as test people
// from tests/personas/people (fresh accounts each run) and Alex Morgan (seed part 6's owner):
//
//   b102  Build your plan: an Outcome Objective typed with no target or date. Next stays on the step and says what it
//         needs ("Add the figure now, a target and a date to “…”, or remove it."); once the chips give it a target and
//         a date, Next moves on and outcome_objectives has the row (it was dropped at Start without a word).
//   b91   A peak moment yesterday, with Home's suggestion held by something else: What needs you lists "Review “…”",
//         which opens the review; Peak moments' Past row opens it too.
//   b92   The review's "When's your next chance to use that?": a day picked (Next without one says "Pick the day of your
//         next chance to carry on.") and a time; the summary reads the day in words; peak_reviews.next_chance keeps
//         "YYYY-MM-DD HH:MM".
//   b100  Give difficult feedback's "When and where": Finish without a day says "Pick the day to carry on."; the day and
//         time picked, where typed; decisions.form_data keeps whenOn and whenTime.
//   b101  Its summary: the script holds only what was typed (no "Not answered"), the day has no year this year.
//   b81   Coach Settings › Away and cover: First day and Last day are the date picker (no input[type=date]); Save keeps
//         the range in coach_away.
//   b107  A sprint that starts next Monday: the sprint page's Week 1 has Add (into week 1 by default), and Home's Today
//         has Add a to-do; each lands in todos for the sprint's week 1.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54630 APP_URL=http://127.0.0.1:4730 [SIZES=1280,390]
//     [PARTS=b102,b91,b100,b81,b107] [PEOPLE=p03,p17] [SHOTS=<folder>]
//     node --import ./tests/scores/register.mjs tests/cycle5/r3-sweep-client.mjs
//   (or tests/suites/run-suites.mjs --only r3-sweep-client)
// Writes only to the stand-in. Prints names and counts only, never a token.
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';
import { addAppDays, getAppDay } from '../../src/lib/time/appDay.js';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54630').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4730').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle5-shots/r3-sweep-client');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = new Set((process.env.PARTS || 'b102,b91,b100,b81,b107').split(','));
const WANT = (process.env.PEOPLE || 'p03,p17').split(',');
const OWNER = 'local-coach-owner@example.com';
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
const makeAccount = (p, run) => retry(() => db.makeAccount(p, run));
const exec = (s) => retry(() => db.exec(s));
const sql = (s) => retry(() => db.sql(s));
// A fresh account's id, asked again while the stand-in is still answering another request.
const uidOf = async (email) => { const id = await until(async () => (await sql(`select id from public.profiles where email = ${q(email)}`))[0]?.id); if (!id) throw new Error(`no account for ${email}`); return id; };

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, width, zone = 'Europe/London') {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: zone });
  const s = await db.session(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(25000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 500) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name) => page.screenshot({ path: join(SHOTS, `${name}.png`) }).catch(() => {});
const text = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const nextIn = async (page) => { await page.waitForTimeout(450); await page.locator('.ds-guide-next, .ds-tool-foot .ds-btn--primary').first().click(); };
const problemOf = (page) => text(page.locator('.ds-guide-problem, .ds-tool-need, .ds-error').first());
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };

/** Picks a day in the date picker under `label`, n days from today, from its calendar (next month when needed). */
async function pickDay(page, label, n) {
  const dateBox = page.locator('.ds-choice', { hasText: label }).locator('button.ds-date').last();
  // The one commit-day control (cycle 29): "Another day" opens the month picker.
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
  // The commit-day control shows the day picked as its own chosen answer ("Fri 18 Dec").
  if (!(await dateBox.count())) return text(page.locator('.commit-days [role="radio"][aria-checked="true"]').last());
  return text(box);
}
async function pickTime(page, label, time) {
  const box = page.getByRole('combobox', { name: label }).last();
  await box.click();
  await box.fill(time);
  await box.press('Enter');
  await page.waitForTimeout(200);
  return box.inputValue();
}
/** A phone's TextBox may open the full-screen writing mode: type, then Done. */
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

// ---------------------------------------------------------------- b102
async function b102(p, width, run) {
  const tag = `b102 ${p.id} ${width}`;
  const email = await makeAccount(p, run);
  const uid = await uidOf(email);
  const { ctx, page } = await pageAs(email, width, p.timeZone);
  try {
    await page.goto(`${APP}/performance-plan/build`);
    await page.getByRole('textbox', { name: 'My Mission' }).waitFor();
    await page.getByRole('textbox', { name: 'My Mission' }).fill(p.ipp?.mission || 'Lead a calm, steady team');
    await nextIn(page);
    await page.locator('#plan-objective-new').waitFor();
    const name = p.ipp?.objectives?.[0]?.name || 'Win the regional league';
    await page.locator('#plan-objective-new').fill(name);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await nextIn(page);
    await page.waitForTimeout(400);
    const q1 = await text(page.locator('.ds-guide-question'));
    const said = await problemOf(page);
    check(`${tag}: Next stays on the Objectives step`, /What 2 to 4 results/.test(q1), q1);
    check(`${tag}: and says what the objective needs`, said.includes(`Add the figure now, a target and a date to “${name}”, or remove it.`), said);
    await shot(page, `${tag.replace(/ /g, '-')}-1-stopped`);
    // The chips: the target (two figures) and the date (a quick pick), as a person does.
    const row = page.locator('.ds-lrows-list .ds-lrow').first();
    // Cycle 6: the kind chip comes first, then the target chip, then the date chip.
    await row.locator('.ds-lrow-chip').nth(1).click();
    const sheet = page.getByRole('dialog', { name });
    await sheet.waitFor();
    const inputs = sheet.locator('input');
    await inputs.nth(0).fill(String(p.ipp?.objectives?.[0]?.start ?? 4));
    await inputs.nth(1).fill(String(p.ipp?.objectives?.[0]?.target ?? 10));
    await sheet.getByRole('button', { name: 'Done' }).click();
    await sheet.waitFor({ state: 'hidden' });
    await row.locator('.ds-lrow-chip').last().click();
    const dates = page.getByRole('dialog', { name });
    await dates.waitFor();
    await dates.getByRole('button', { name: /^End of next year, / }).click(); // cycle 6's quick-pick chips
    await dates.waitFor({ state: 'hidden' });
    const saved = await until(async () => (await sql(`select count(*)::int as n from public.outcome_objectives where user_id = ${q(uid)}`))[0].n === 1);
    check(`${tag}: once finished, the objective is saved`, Boolean(saved));
    await nextIn(page);
    await page.waitForTimeout(400);
    const q2 = await text(page.locator('.ds-guide-question'));
    check(`${tag}: and Next moves on to its Strategies`, /How will you achieve (this|each of these)\?/.test(q2), q2);
    await shot(page, `${tag.replace(/ /g, '-')}-2-moved-on`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- b91 and b92
async function b91(p, width, run) {
  const tag = `b91 ${p.id} ${width}`;
  const email = await makeAccount(p, run);
  const uid = await uidOf(email);
  // The app's yesterday (its day runs 04:00 to 03:59 London, time-zones.md rule 13): at 02:00 the calendar's yesterday
  // is still the app's today, and a moment that ends today has nothing to review yet.
  // On the person's own clock (163: the app's day is the person's own zone's; cycle 32 triage: at 08:20 London it is
  // 02:20 in Dubuque, so London's yesterday was still Dubuque's app today, with nothing to review yet).
  const yesterday = addAppDays(getAppDay(new Date(), p.timeZone || 'Europe/London'), -1);
  const name = p.id.startsWith('p03') ? 'Conference opener against Loras' : 'Quarter-end board pack review';
  await exec(`insert into public.peak_moments (user_id, name, area, kind, starts_on, ends_on) values (${q(uid)}, ${q(name)}, 'work', 'perform', '${yesterday}', '${yesterday}')`);
  const { ctx, page } = await pageAs(email, width, p.timeZone);
  try {
    await page.goto(`${APP}/welcome`);
    const card = page.locator('.home-needs');
    await card.waitFor();
    const row = card.getByRole('button', { name: new RegExp(`Review “${name}”`) });
    await row.waitFor({ timeout: 25000 }).catch(() => {});
    check(`${tag}: What needs you lists the review`, (await row.count()) === 1, await text(card));
    await shot(page, `${tag.replace(/ /g, '-')}-1-home`);
    if (await row.count()) {
      await row.click();
      await page.waitForURL(/\/peak-moments\/review\//);
      check(`${tag}: and it opens the review`, page.url().includes(`/peak-moments/review/`) && page.url().endsWith(yesterday), page.url());
    }
    // The Past row opens it too.
    await page.goto(`${APP}/peak-moments`);
    const past = page.locator('.peak-section', { hasText: 'Past' }).getByRole('button', { name: new RegExp(name) }).first();
    await past.waitFor();
    check(`${tag}: the Past row says it isn't reviewed yet`, /Not reviewed yet/.test(await text(past)), await text(past));
    await past.click();
    await page.waitForURL(/\/peak-moments\/review\//);
    check(`${tag}: the Past row opens the review`, page.url().endsWith(yesterday), page.url());
    // b92: the review, to its next chance.
    await page.locator('.ds-guide-question').waitFor();
    // A step that has only just appeared takes no tap on its answers (B223).
    await page.waitForTimeout(700);
    await page.locator('.ds-guide-body button').first().click();
    await page.waitForTimeout(500);
    await typeInto(page, page.getByRole('textbox', { name: /What helped/ }), 'Sleep by ten and a walk before it');
    await nextIn(page);
    await typeInto(page, page.getByRole('textbox', { name: /What will you keep/ }), 'Keep the walk, change the late emails');
    await nextIn(page);
    await page.waitForTimeout(400);
    check(`${tag} b92: no typed box for the next chance`, (await page.getByRole('textbox', { name: /next chance/i }).count()) === 0);
    await nextIn(page);
    await page.waitForTimeout(300);
    const need = await problemOf(page);
    check(`${tag} b92: Next without a day asks for one`, need.includes('Pick the day of your next chance to carry on.'), need);
    const day = await pickDay(page, 'Which day?', 9);
    const time = await pickTime(page, 'Time', '07:30');
    check(`${tag} b92: the day and time are picked`, /\d/.test(day) && time === '07:30', `${day} ${time}`);
    await shot(page, `${tag.replace(/ /g, '-')}-2-next-chance`);
    await nextIn(page);
    await page.waitForTimeout(400);
    const summary = await text(page.locator('.ds-guide'));
    const want = addDays(9);
    const dayWord = `${want.getDate()} ${want.toLocaleString('en-GB', { month: 'short' })}`;
    check(`${tag} b92: the summary reads the day in words`, summary.includes(dayWord) && summary.includes('07:30'), summary.slice(0, 300));
    await shot(page, `${tag.replace(/ /g, '-')}-3-summary`);
    await page.getByRole('button', { name: 'Save my review' }).click();
    const kept = await until(async () => (await sql(`select next_chance from public.peak_reviews where user_id = ${q(uid)}`))[0]?.next_chance);
    check(`${tag} b92: next_chance keeps the day and time`, kept === `${dayKey(want)} 07:30`, kept);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- b100 and b101
async function b100(p, width, run) {
  const tag = `b100 ${p.id} ${width}`;
  const email = await makeAccount({ ...p, plan: 'executive' }, run);
  const uid = await uidOf(email);
  const { ctx, page } = await pageAs(email, width, p.timeZone);
  try {
    await page.goto(`${APP}/give-difficult-feedback`);
    await page.getByRole('textbox', { name: 'What would success look like for you?' }).waitFor();
    await typeInto(page, page.getByRole('textbox', { name: 'What would success look like for you?' }), 'We agree the Friday deadline and keep it');
    await nextIn(page);
    // Only what they've noticed and what they need: the impact is left empty (B101).
    await typeInto(page, page.getByRole('textbox', { name: 'What have you noticed?' }), 'the film breakdowns came in late three weeks running');
    await typeInto(page, page.getByRole('textbox', { name: 'What do you need from them?' }), 'them in my inbox by Friday noon');
    await nextIn(page);
    await page.getByText('Coaching questions').first().waitFor();
    await nextIn(page);
    await page.getByText('Which day?').first().waitFor();
    check(`${tag}: no typed box for when`, (await page.locator('input[type=date]:visible, input[type=time]:visible').count()) === 0);
    await nextIn(page);
    await page.waitForTimeout(300);
    const need = await text(page.locator('.ft-need').first());
    check(`${tag}: Finish without a day asks for one`, need.includes('Pick the day to carry on.'), need.slice(0, 200));
    const day = await pickDay(page, 'Which day?', 2);
    const time = await pickTime(page, 'Time', '14:00');
    await page.getByRole('textbox', { name: /Where, if you know/ }).fill('The film room');
    await shot(page, `${tag.replace(/ /g, '-')}-1-when`);
    check(`${tag}: the day and time are picked`, /\d/.test(day) && time === '14:00', `${day} ${time}`);
    await nextIn(page);
    // B134 (cycle 7): Finish saves at once, named from the answers: no naming panel.
    check(`${tag} b134: no naming panel after Finish`, (await page.getByRole('dialog', { name: /Name this/ }).count()) === 0);
    await page.waitForURL(/give-difficult-feedback\/summary/);
    await page.locator('.tc-script').waitFor();
    await settle(page, 300);
    const body = await text(page.locator('.plan-page'));
    check(`${tag} b101: the script holds only what was typed`, !/Not answered/.test(body) && body.includes('I’ve noticed the film breakdowns came in late three weeks running. So, what I need from you is them in my inbox by Friday noon.'), body.slice(0, 400));
    const want = addDays(2);
    check(`${tag}: When and where reads the day, time and place`, body.includes(`${want.getDate()} ${want.toLocaleString('en-GB', { month: 'short' })}, 14:00, The film room`), body.slice(0, 500));
    const year = String(new Date().getFullYear());
    const label = await text(page.locator('.plan-summary-head'));
    check(`${tag} b101: the summary's day has no year this year`, !label.includes(year), label);
    await shot(page, `${tag.replace(/ /g, '-')}-2-summary`);
    const [row] = await sql(`select form_data->>'whenOn' as d, form_data->>'whenTime' as t from public.decisions where user_id = ${q(uid)} and tool_type = 'tough-conversation' order by updated_at desc limit 1`);
    check(`${tag}: the day and time are kept`, row?.d === dayKey(want) && row?.t === '14:00', JSON.stringify(row));
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- b81
async function b81(width) {
  const tag = `b81 ${width}`;
  const [{ id: coachId }] = await sql(`select c.id from public.coaches c join public.profiles p on p.id = c.user_id where p.email = ${q(OWNER)}`);
  await exec(`delete from public.coach_away where coach_id = ${q(coachId)} and starts_on >= current_date + 20`);
  const { ctx, page } = await pageAs(OWNER, width);
  try {
    await page.goto(`${APP}/coach/settings/away`);
    const add = page.getByRole('button', { name: 'Add time away' });
    await add.waitFor({ timeout: 30000 });
    await add.click();
    await page.waitForTimeout(300);
    check(`${tag}: no browser date box`, (await page.locator('input[type=date]:visible').count()) === 0);
    const first = await pickDay(page, 'First day', 30);
    const last = await pickDay(page, 'Last day', 34);
    check(`${tag}: the days are picked`, /\d/.test(first) && /\d/.test(last), `${first} / ${last}`);
    await shot(page, `${tag.replace(/ /g, '-')}-1-away`);
    await page.getByRole('button', { name: 'Save', exact: true }).first().click();
    const kept = await until(async () => (await sql(`select starts_on::text as a, ends_on::text as b from public.coach_away where coach_id = ${q(coachId)} and starts_on = '${dayKey(addDays(30))}'`))[0]);
    check(`${tag}: Save keeps the range`, kept?.b === dayKey(addDays(34)), JSON.stringify(kept));
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- b107
function nextMonday() { const d = new Date(); const w = (d.getDay() + 6) % 7; d.setDate(d.getDate() + (7 - w)); return d; }
async function b107(p, width, run) {
  const tag = `b107 ${p.id} ${width}`;
  const email = await makeAccount(p, run);
  const uid = await uidOf(email);
  const start = dayKey(nextMonday());
  await exec(`do $p$ declare u uuid := ${q(uid)}; pl uuid; st uuid; begin
    insert into public.performance_plans (user_id, mission) values (u, ${q(p.ipp?.mission || 'Lead a calm, steady team')}) returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, ${q(p.ipp?.objectives?.[0]?.name ? `Weekly focus on ${p.ipp.objectives[0].name.toLowerCase()}` : 'Weekly one-to-ones')}, 0) returning id into st;
    insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, '${start}', 6);
  end $p$;`);
  const { ctx, page } = await pageAs(email, width, p.timeZone);
  try {
    await page.goto(`${APP}/performance-sprint`);
    const sect = page.locator('section, .ds-section, .ipp-section').filter({ hasText: 'Week 1' }).first();
    const add = page.getByRole('button', { name: 'Add a to-do' }).first();
    await add.waitFor({ timeout: 30000 });
    check(`${tag}: the sprint page offers Add before the first day`, (await add.count()) === 1, await text(sect));
    await add.click();
    const dlg = page.getByRole('dialog').last();
    await dlg.waitFor();
    const words = p.id.startsWith('p03') ? 'Book film sessions with the guards' : 'Draft the cash-flow note for Gwen';
    await dlg.getByRole('textbox').first().fill(words);
    const strat = dlg.locator('.ds-choice', { hasText: /Strategy/ }).locator('button').first();
    if (await strat.count()) { await strat.click(); await page.getByRole('option').first().click().catch(() => {}); }
    const weekBox = await text(dlg.locator('.ds-choice', { hasText: 'Which week?' }));
    check(`${tag}: week 1 is chosen, and nothing says "This week"`, /Week 1/.test(weekBox) && !/This week/.test(weekBox), weekBox);
    await shot(page, `${tag.replace(/ /g, '-')}-1-add`);
    await dlg.getByRole('button', { name: /^Add/ }).last().click();
    const kept = await until(async () => (await sql(`select planned_week from public.todos where user_id = ${q(uid)} and text = ${q(words)}`))[0]);
    check(`${tag}: it's saved into week 1 of the sprint`, kept?.planned_week === 1, JSON.stringify(kept));
    await settle(page, 400);
    check(`${tag}: and shows under Week 1`, (await page.getByText(words).count()) >= 1);
    // Home's Today has Add a to-do too.
    await page.goto(`${APP}/welcome`);
    const homeAdd = page.locator('.home-today').getByRole('button', { name: 'Add a to-do' });
    await homeAdd.waitFor({ timeout: 25000 });
    await homeAdd.click();
    const second = 'Call the athletic director about travel';
    await page.locator('#home-quick-add .ds-qa-box').fill(second);
    const homeStrat = page.locator('#home-quick-add .ds-choice', { hasText: /Strategy/ }).locator('button').first();
    if (await homeStrat.count()) { await homeStrat.click(); await page.getByRole('option').first().click().catch(() => {}); }
    await page.locator('#home-quick-add .ds-qa-box').press('Enter');
    const kept2 = await until(async () => (await sql(`select planned_week from public.todos where user_id = ${q(uid)} and text = ${q(second)}`))[0]);
    check(`${tag}: Home's Add a to-do saves into week 1 too`, kept2?.planned_week === 1, JSON.stringify(kept2));
    await shot(page, `${tag.replace(/ /g, '-')}-2-home`);
  } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- run
for (const width of SIZES) {
  for (let i = 0; i < people.length; i += 1) {
    const p = people[i];
    const run = `${width}${i}`;
    if (PARTS.has('b102')) await b102(p, width, `a${run}`).catch((e) => check(`b102 ${p.id} ${width}: ran`, false, e.message));
    if (PARTS.has('b91')) await b91(p, width, `b${run}`).catch((e) => check(`b91 ${p.id} ${width}: ran`, false, e.message));
    if (PARTS.has('b100')) await b100(p, width, `c${run}`).catch((e) => check(`b100 ${p.id} ${width}: ran`, false, e.message));
    if (PARTS.has('b107')) await b107(p, width, `d${run}`).catch((e) => check(`b107 ${p.id} ${width}: ran`, false, e.message));
  }
  if (PARTS.has('b81')) await b81(width).catch((e) => check(`b81 ${width}: ran`, false, e.message));
}
await browser.close();
if (errors.length) console.log(`page errors: ${errors.length} (${[...new Set(errors)].slice(0, 3).join(' | ')})`);
check('no page errors', errors.length === 0, [...new Set(errors)].slice(0, 3).join(' | '));
console.log(`\nr3-sweep-client: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
