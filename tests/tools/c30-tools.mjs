// Cycle 30 (tools): the client-tool (a) bugs walked as people do them, on the local stand-in only, at 1280 and 390.
//   wash      B348  the Emotional wash's progress line moves on every screen, each thought's screens included (two
//                   thoughts acted on, one parked); B349 the step's when is the one commit-day control (Today,
//                   Tomorrow, Next Monday, Another day, then the optional Time): Tomorrow and 09:30, the summary says
//                   "On <day> at 09:30." (NEXT.md 10 Dec 00:22 answer 7), the to-do lands on that day at 09:30
//   peak      B365  a first-ever peak review: next_chance reaches the table (the day and time), without a second visit
//   gdf       B366  Give difficult feedback's saved page with no coaching questions: "No coaching questions chosen."
//                   starts on the column's left edge, as the rows above it
//   straight  B361  straight in from a coach's link (Get unstuck): "Only you see this until you save it." sits straight
//                   under the first question, before See an example; the end page shows the "What will you do?" answer
//                   the guest typed, not the option's words
//   prep      B364  a guest's Prepare for a difficult conversation from the coach's link, a day ahead at 14:30; the
//                   account with that email signs in: the to-do is on that day at 14:30 (183)
//   life      item 7  Life balance's first step is the one commit-day control; the to-do keeps the day and time
//   gfb       item 7  the guest Give difficult feedback's commit is the one commit-day control
//
//   node --import ./tests/scores/register.mjs tests/suites/run-suites.mjs --only c30-tools --api-port 54710 --app-port 4372
//   LOCAL_SUPABASE_URL=http://127.0.0.1:<api> APP_URL=http://127.0.0.1:<app> [SIZES=1280,390] [PARTS=wash,peak,…] \
//     node --import ./tests/scores/register.mjs tests/tools/c30-tools.mjs
// Invented people from tests/personas/people, each a fresh account. Muted; nothing hosted; no token is ever printed.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { loadPeople, standIn } from '../personas/lib/standin.mjs';

const API = (process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54711').replace(/\/$/, '');
const APP = (process.env.APP_URL || 'http://127.0.0.1:4372').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(APP)) { console.error('This suite runs on the local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle30-shots/tools');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const PARTS = (process.env.PARTS || 'wash,peak,gdf,straight,prep,life,gfb').split(',');
const RUN = process.env.RUN || '1';
const db = standIn(API);
const { ANON_KEY } = await import('../scale/local-keys.mjs'); // never printed

let pass = 0; let fail = 0;
const check = (name, good, said = '') => { if (good) { pass += 1; console.log(`ok   ${name}`); } else { fail += 1; console.log(`FAIL ${name}${said ? `: ${String(said).replace(/[0-9a-f]{32,}/g, '[hex]').slice(0, 300)}` : ''}`); } };
const until = async (fn, ms = 12000) => { const t = Date.now(); for (;;) { const v = await fn().catch(() => null); if (v || Date.now() - t > ms) return v; await new Promise((r) => setTimeout(r, 300)); } };
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const sql = (s) => db.sql(s);
const exec = (s) => db.exec(s);
// The app's day (time-zones rule 13: 04:00 to 03:59), as the page reads "today": the calendar day four hours ago in the
// zone, so a run between midnight and 04:00 expects what the portal shows (cycle 32: a test clock, never "run in daytime").
const dayIn = (zone, d = new Date(Date.now() - 4 * 3600000)) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(d);
const addDay = (key, n) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const mondayOf = (key) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const shortDay = (key) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const STRATS = ['Hold people to the standard, kindly', 'Give the team room to decide'];

const browser = await chromium.launch({ args: ['--mute-audio'] });
const errors = [];
async function pageAs(email, width, zone) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: zone || 'Europe/London' });
  if (email) {
    const s = await db.session(email);
    await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));
const shot = (page, name, full = false) => page.screenshot({ path: join(SHOTS, `${name.replace(/ /g, '-')}.png`), fullPage: full }).catch(() => {});
const words = async (loc) => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const question = (page) => words(page.locator('.ds-guide-question, .ds-tool-q').first());
const nextBtn = (page) => page.locator('.ds-guide-next:visible').first();
const pressNext = async (page) => { await page.waitForTimeout(450); await nextBtn(page).click(); await page.waitForTimeout(300); };
const lineWidth = (page) => page.locator('.ds-guide-pct').first().getAttribute('aria-valuenow').then(Number).catch(() => null);
const onQuestion = (page, start, ms = 12000) => until(async () => ((await question(page)).startsWith(start) ? 1 : null), ms);
async function typeInto(page, loc, w) {
  await loc.click();
  await page.waitForTimeout(200);
  const writer = page.locator('.ds-focus textarea').last();
  if (await writer.isVisible().catch(() => false)) { await writer.fill(w); await page.locator('.ds-focus-done').last().click(); } else await loc.fill(w);
  await page.waitForTimeout(150);
}
// Picked from the list, as people do: the box opened, the row pressed.
async function pickTime(page, box, time) {
  await box.click();
  await page.waitForTimeout(250);
  const row = page.locator(`.ds-tp-option[data-value="${time}"]`).first();
  if (await row.count()) { await row.scrollIntoViewIfNeeded().catch(() => {}); await row.dispatchEvent('mousedown'); } else { await box.fill(time); await box.press('Enter'); }
  await page.waitForTimeout(250);
}
// The month picker open: the day picked from the grid.
async function pickInCalendar(page, key) {
  const on = new Date(`${key}T12:00:00Z`);
  const label = `${on.getUTCDate()} ${MONTHS[on.getUTCMonth()]} ${on.getUTCFullYear()}`;
  for (let i = 0; i < 4; i += 1) {
    const b = page.getByRole('button', { name: new RegExp(`^${label}(, today)?$`) }).first();
    if (await b.count()) { await b.click(); break; }
    await page.getByRole('button', { name: /Next month/ }).last().click();
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(250);
}
// The one commit-day control in `scope`: its answers, "Another day", the optional Time; never the old date box.
async function isCommitDay(scope) {
  const answers = await scope.locator('.commit-days').first().innerText().catch(() => '');
  return /Today/.test(answers) && /Tomorrow/.test(answers) && /Next Monday/.test(answers) && (await scope.getByRole('button', { name: 'Another day' }).count()) === 1
    && (await scope.locator('button.ds-date').count()) === 0 && (await scope.getByRole('combobox', { name: /Time/ }).count()) >= 1;
}
const todosOf = (uid) => sql(`select t.text, t.planned_on::text as d, to_char(t.planned_time, 'HH24:MI') as at, t.source from public.todos t where t.user_id = ${q(uid)} and t.deleted_at is null`);

// A person with an Individual Performance Plan, two Strategies and a sprint running this week.
async function person(p, tag) {
  const email = await db.makeAccount({ ...p, plan: 'executive' }, `${RUN}c30${tag}`);
  const uid = await until(async () => (await sql(`select id from public.profiles where email = ${q(email)}`))[0]?.id);
  const today = dayIn(p.timeZone || 'Europe/London');
  await exec(`do $p$ declare u uuid := ${q(uid)}; pl uuid; begin
    insert into public.performance_plans (user_id, mission) values (u, ${q(p.ipp?.mission || 'Lead a calm, steady team')}) returning id into pl;
    insert into public.plan_strategies (plan_id, user_id, name, sort_order) values (pl, u, ${q(STRATS[0])}, 0), (pl, u, ${q(STRATS[1])}, 1);
    insert into public.sprints (user_id, plan_id, number, start_on, length_weeks) values (u, pl, 1, '${mondayOf(today)}', 6);
  end $p$;`);
  return { email, uid, today, zone: p.timeZone || 'Europe/London' };
}
async function chooseStrategy(page) {
  const dd = page.getByRole('combobox', { name: /Which Strategy/ }).first();
  if (await dd.count() && await dd.isVisible().catch(() => false)) {
    await dd.click(); await page.waitForTimeout(250);
    await page.getByRole('option', { name: STRATS[0] }).first().click().catch(() => {});
    await page.waitForTimeout(250);
  }
}

// ---------------------------------------------------------------- B348, B349: the Emotional wash
async function wash(p, width) {
  const t = `wash ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const me = await person(p, `w${width}`);
  const { ctx, page } = await pageAs(me.email, width, me.zone);
  const widths = [];
  const note = async (where) => { const w = await lineWidth(page); widths.push([where, w]); return w; };
  const choose = async (re) => { await page.waitForTimeout(450); await page.locator('.ds-guide-body .ds-answer', { hasText: re }).first().click(); await page.waitForTimeout(400); };
  try {
    await page.goto(`${APP}/emotional-wash`);
    await onQuestion(page, 'What happened?', 20000);
    await note('what');
    await typeInto(page, page.locator('.ds-guide-body textarea').first(), 'The ward manager moved my shift again without asking.');
    await pressNext(page);
    await onQuestion(page, 'Which of these is it closest to?'); await note('family');
    await choose(/^Angry/);
    await onQuestion(page, 'Which word fits best?'); await note('words');
    await choose(/Resentful/);
    await pressNext(page);
    await onQuestion(page, 'How strong'); await note('strength');
    await choose(/^Strong$/);
    await onQuestion(page, 'What are you telling yourself'); await note('story');
    await typeInto(page, page.locator('.ds-guide-body textarea').first(), 'Nobody checks with me before changing things.');
    await pressNext(page);
    await onQuestion(page, 'What other thoughts'); await note('others');
    const boxes = () => page.locator('.ds-guide-body .ds-rowlist textarea, .ds-guide-body .ds-rowlist input');
    await typeInto(page, boxes().first(), 'If I say something I’ll look difficult.');
    await pressNext(page);
    // Each thought's choice first (thought 1: act on it, thought 2: park it), then the step for the one acted on.
    await onQuestion(page, 'For “Nobody checks with me'); await note('d1');
    await choose(/I’ll act on it/);
    await onQuestion(page, 'For “If I say something'); await note('d2');
    await choose(/I’ll park it/);
    await onQuestion(page, 'What will you do about');
    await page.locator('.ew-commit').first().waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    const c1 = await note('c1');
    const body = page.locator('.ds-guide-body:has(.ew-commit)').first();
    check(`${t}: B349 the step's when is the one commit-day control`, await isCommitDay(body), await words(body));
    await typeInto(page, body.locator('.ew-commit textarea, .ew-commit input:not([role="combobox"])').first(), 'Ask for the rota a week ahead at Friday’s huddle');
    await page.waitForTimeout(600);
    await body.getByRole('radio', { name: 'Tomorrow' }).first().click();
    await pickTime(page, body.getByRole('combobox', { name: /Time/ }).first(), '09:30');
    await chooseStrategy(page);
    await shot(page, `${t}-commit`);
    await pressNext(page);
    await until(async () => ((await page.locator('.ds-guide-plan-row').count()) > 0 ? 1 : null), 15000);
    await note('summary');
    const seq = widths.map(([, w]) => w);
    const moving = seq.every((w, i) => i === 0 || (Number.isFinite(w) && w > seq[i - 1]));
    check(`${t}: B348 the progress line moves on every screen, each thought's included`, moving, JSON.stringify(widths));
    check(`${t}: B348 and is full on Your wash`, seq[seq.length - 1] === 100, String(seq[seq.length - 1]));
    check(`${t}: B348 each thought's screens move it (d1 ${widths.find(([k]) => k === 'd1')[1]}, d2 ${widths.find(([k]) => k === 'd2')[1]}, the step ${c1})`, c1 > widths.find(([k]) => k === 'd2')[1] && widths.find(([k]) => k === 'd2')[1] > widths.find(([k]) => k === 'd1')[1]);
    const tomorrow = addDay(me.today, 1);
    const sum = await words(page.locator('.ds-guide-page'));
    // NEXT.md 10 Dec 00:22 answer 7: "On <day> at 09:30." (never "By <day>, 09:30."); a step with no Strategy says its day
    // once, in its list line (02:22 answer 6b).
    check(`${t}: B349 Your wash says "On ${shortDay(tomorrow)} at 09:30."`, (sum.includes(`On ${shortDay(tomorrow)} at 09:30.`) || sum.includes(`It’s on your list for ${shortDay(tomorrow)} at 09:30.`)) && !sum.includes(`By ${shortDay(tomorrow)}, 09:30.`), sum.slice(0, 400));
    await shot(page, `${t}-summary`, true);
    const rows = await until(async () => { const r = (await todosOf(me.uid)).filter((x) => x.source === 'emotional_wash' || /rota/.test(x.text)); return r.length ? r : null; }, 10000) || [];
    check(`${t}: B349 its to-do lands on ${tomorrow} at 09:30`, rows.length === 1 && rows[0].d === tomorrow && rows[0].at === '09:30', JSON.stringify(rows));
    await page.waitForTimeout(450);
    await page.locator('.ds-guide-next').click();
    await page.waitForURL(/\/personal\/reset$/, { timeout: 15000 }).catch(() => {});
    const [row] = await until(async () => { const r = await sql(`select answers from public.tool_answers where user_id = ${q(me.uid)} and tool = 'emotional_wash'`); return r.length ? r : null; }) || [];
    const kept = (row?.answers?.thoughts || []).find((th) => th.choice === 'act');
    check(`${t}: B349 the saved wash keeps the step's day and time`, kept?.when === tomorrow && kept?.time === '09:30', JSON.stringify(kept));
  } catch (e) { await shot(page, `${t}-stuck`); throw e; } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B365: a first-ever peak review
async function peak(p, width) {
  const t = `peak ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const me = await person(p, `pk${width}`);
  const yesterday = addDay(me.today, -1);
  const [m] = await sql(`insert into public.peak_moments (user_id, name, area, kind, starts_on, ends_on) values (${q(me.uid)}, 'Night shift handover', 'work', 'perform', '${yesterday}', '${yesterday}') returning id::text as id`);
  const { ctx, page } = await pageAs(me.email, width, me.zone);
  try {
    const none = await sql(`select count(*)::int as n from public.peak_reviews where user_id = ${q(me.uid)}`);
    check(`${t}: a first-ever review (no review row yet)`, none[0]?.n === 0, JSON.stringify(none));
    // On the phone run the first send of the review meets a busy database once (503), so the review goes through the
    // offline queue and lands on its retry: the path B365's next chance used to miss.
    const queued = width < 600;
    let refusedOnce = false;
    if (queued) {
      await page.route('**/rest/v1/peak_reviews**', (route) => {
        if (!refusedOnce && route.request().method() === 'POST') { refusedOnce = true; return route.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"busy"}' }); }
        return route.continue();
      });
    }
    await page.goto(`${APP}/peak-moments`);
    await settle(page, 800);
    await page.goto(`${APP}/peak-moments/review/${m.id}/${yesterday}`);
    await page.locator('.ds-guide-question').waitFor({ timeout: 20000 });
    await settle(page, 700);
    await page.locator('.ds-guide-body .ds-answer').first().click();
    await page.waitForTimeout(500);
    await typeInto(page, page.getByRole('textbox', { name: /What helped/ }), 'Writing the handover notes before the last round');
    await pressNext(page);
    await typeInto(page, page.getByRole('textbox', { name: /What will you keep/ }), 'Keep the notes, drop the late coffee');
    await pressNext(page);
    const body = page.locator('.ds-guide-body').first();
    check(`${t}: the next chance is the one commit-day control`, await isCommitDay(body), await words(body));
    await page.waitForTimeout(600);
    await body.getByRole('radio', { name: 'Tomorrow' }).first().click();
    await pickTime(page, body.getByRole('combobox', { name: /Time/ }).first(), '09:30');
    await chooseStrategy(page);
    await pressNext(page);
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Save my review' }).click();
    const day = addDay(me.today, 1);
    // B365: the first review's answer reaches the table on its own, with no second visit or later move.
    const kept = await until(async () => { const [r] = await sql(`select coalesce(next_chance, '') as n from public.peak_reviews where user_id = ${q(me.uid)}`); return r?.n ? r : null; }, 25000);
    if (queued) check(`${t}: the review's first send was turned away once and went through the queue`, refusedOnce);
    check(`${t}: B365 the first review's next chance is saved ("${day} 09:30")`, kept?.n === `${day} 09:30`, JSON.stringify(kept));
    await shot(page, `${t}-saved`);
  } catch (e) { await shot(page, `${t}-stuck`); throw e; } finally { await ctx.close(); }
}


// ---------------------------------------------------------------- B366: Give difficult feedback's saved page
async function gdf(p, width) {
  const t = `gdf ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const me = await person(p, `g${width}`);
  const title = `Late handovers on the ward (${width})`;
  await exec(`insert into public.decisions (user_id, tool_type, title, status, draft, form_data) values (${q(me.uid)}, 'tough-conversation', ${q(title)}, 'completed', false,
    ${q(JSON.stringify({ success: 'Handovers start on time', observation: 'I’ve noticed the last three handovers started late', impact: 'the day team leaves late', need: 'start at 19:30', selectedQuestions: [], customQuestion: '', whenOn: '', whenTime: '', whenWhere: '' }))}::jsonb);`);
  const { ctx, page } = await pageAs(me.email, width, me.zone);
  try {
    await page.goto(`${APP}/my-plans`);
    const row = page.getByText(title, { exact: false }).first();
    await row.waitFor({ timeout: 20000 });
    await row.click();
    const none = page.getByText('No coaching questions chosen.', { exact: true }).first();
    await none.waitFor({ timeout: 15000 });
    // Where each value's words start (the text's own box, never its row's padding).
    const [a, b] = await page.evaluate(() => {
      const ink = (el) => { if (!el) return null; const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return { x: b.x, y: b.y }; };
      const none = [...document.querySelectorAll('.plan-none')].find((x) => x.textContent === 'No coaching questions chosen.');
      const values = [...document.querySelectorAll('.plan-sum-value')].filter((v) => !v.contains(none));
      return [ink(none), ink(values[0])];
    });
    check(`${t}: B366 "No coaching questions chosen." starts on the values' edge, as the row above's value does (${a && b ? Math.round(a.x - b.x) : '?'}px)`, a && b && Math.abs(a.x - b.x) <= 1, JSON.stringify({ a, b }));
    await none.scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, `${t}-saved`);
  } catch (e) { await shot(page, `${t}-stuck`); throw e; } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B361: straight in, Get unstuck
async function coachLink(tool) {
  const coach = await db.session('local-coach-owner@example.com');
  const r = await fetch(`${API}/rest/v1/rpc/coach_tool_links`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${coach.access_token}`, 'Content-Type': 'application/json' }, body: '{}' });
  const links = await r.json().catch(() => []);
  return (Array.isArray(links) ? links : []).find((l) => l.tool === tool)?.link_path || null;
}
async function straight(p, width) {
  const t = `straight ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const path = await coachLink('grow');
  if (!path) { check(`${t}: the coach's standing link`, false); return; }
  const { ctx, page } = await pageAs(null, width, p.timeZone);
  await page.route('**/api/guest-copy', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, sent: false }) }));
  const a = p.id.startsWith('p03')
    ? { goal: 'Get the assistant coaches running film sessions on their own by February', opt: 'Hand Jess the Tuesday film session', act: 'Give Jess the film checklist after Thursday practice' }
    : { goal: 'My team ships the API migration without weekend work', opt: 'Cut the scope to the three biggest customers first', act: 'Write the smaller scope and share it at Monday standup' };
  try {
    await page.goto(`${APP}${path}`, { waitUntil: 'networkidle' });
    await page.locator('.ds-guide-question').first().waitFor({ timeout: 20000 });
    const order = await page.evaluate(() => {
      const q = document.querySelector('.ds-guide-question');
      const only = document.querySelector('.ds-guide-only-you');
      const ex = document.querySelector('.ds-guide-example-link');
      const pos = (el) => (el ? el.getBoundingClientRect().top : null);
      return { q: pos(q), only: pos(only), ex: pos(ex), next: only ? only.previousElementSibling === q : false, text: only?.textContent || '' };
    });
    check(`${t}: B361 "Only you see this until you save it." is the first screen's one line, straight under the question`, order.text === 'Only you see this until you save it.' && order.next, JSON.stringify(order));
    check(`${t}: B361 and See an example comes after it`, order.ex == null || (order.only != null && order.ex > order.only), JSON.stringify(order));
    await shot(page, `${t}-1-first`);
    await typeInto(page, page.locator('.ds-guide-body .ds-text').first(), a.goal);
    await pressNext(page); await pressNext(page); await pressNext(page);
    await onQuestion(page, 'What could you do');
    await typeInto(page, page.locator('.ds-guide-body .ds-text').first(), a.opt);
    await pressNext(page);
    await page.waitForTimeout(300);
    await page.locator('.ds-guide-body .ds-answer').first().click();
    await pressNext(page);
    await onQuestion(page, 'What will you do?');
    const box = page.locator('.ds-guide-body .ds-text').first();
    // The guest writes the exact step over the option's words, as a person does (select all, type).
    await box.click(); await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A'); await page.keyboard.type(a.act);
    await page.waitForTimeout(600);
    await page.locator('.ds-guide-body').getByRole('radio', { name: 'Tomorrow' }).first().click();
    await shot(page, `${t}-2-commit`);
    await pressNext(page);
    await page.waitForTimeout(450);
    const finish = page.getByRole('button', { name: /^Finish/ }).first();
    if (await finish.count()) await finish.click();
    const end = await until(async () => ((await words(page.locator('body'))).includes('Email me a link to come back to this') ? 1 : null), 15000);
    const list = await words(page.locator('.ds-guest-list'));
    check(`${t}: B361 the end page shows the "What will you do?" answer`, Boolean(end) && list.includes(a.act), list);
    check(`${t}: B361 and not the option's words`, !list.includes(a.opt), list);
    await shot(page, `${t}-3-end`, true);
  } catch (e) { await shot(page, `${t}-stuck`); throw e; } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- B364: a guest's Prepare, then the account
async function cleanGuest(email) {
  await exec(`do $c$ declare g uuid; begin select id into g from public.guests where email = ${q(email)}; if g is not null then
    update public.guest_links set guest_id = null where guest_id = g; end if;
    delete from public.guest_link_attempts where link_id in (select id from public.guest_links where for_email = ${q(email)}); end $c$;`).catch(() => {});
}
async function guestLink(tool, email, first) {
  const coach = await db.session('local-coach-owner@example.com');
  const r = await fetch(`${API}/rest/v1/rpc/guest_link_make`, { method: 'POST', headers: { apikey: ANON_KEY, Authorization: `Bearer ${coach.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_tool: tool, p_email: email, p_name: first }) });
  const link = await r.json().catch(() => null);
  return r.ok && link?.link_path ? link : null;
}
async function openGuest(page, link, email, start) {
  await page.route('**/api/guest-copy', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, email }) }));
  await page.goto(`${APP}${link.link_path}`, { waitUntil: 'networkidle' });
  await page.getByLabel('Access code').fill(link.code);
  await page.waitForTimeout(400);
  const go = page.locator('form button[type="submit"]');
  if (await go.isVisible().catch(() => false)) await go.click().catch(() => null);
  await page.locator('.ds-guide-question, .ds-tool-q, .ds-guest-question').first().waitFor({ timeout: 20000 });
  const b = page.getByRole('button', { name: start });
  if (await b.isVisible().catch(() => false)) await b.click();
  await page.locator('.ds-guide-question').first().waitFor({ timeout: 20000 });
}
async function prep(p, width) {
  const t = `prep ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const email = await db.makeAccount(p, `${RUN}c30p${width}`);
  const link = await guestLink('prepare-conversation', email, p.name.split(' ')[0]);
  if (!link) { check(`${t}: a guest link is made`, false); return; }
  const day = addDay(dayIn(p.timeZone), 3);
  const { ctx, page } = await pageAs(null, width, p.timeZone);
  try {
    await openGuest(page, link, email, 'Start preparing');
    await typeInto(page, page.locator('.ds-guide-body textarea').first(), 'We agree a fair weekend rota for the next term');
    for (let i = 0; i < 14 && !(await page.locator('.ds-guide-body .commit-days').count()); i += 1) {
      const skip = page.locator('.ds-guide-skip:visible').first();
      await page.waitForTimeout(450);
      if (await skip.count()) await skip.click(); else await nextBtn(page).click();
      await page.waitForTimeout(350);
    }
    const body = page.locator('.ds-guide-body').first();
    check(`${t}: the commit is the one commit-day control`, await isCommitDay(body), await words(body));
    const where = body.locator('textarea, input:not([role="combobox"])').first();
    if (await where.count()) await typeInto(page, where, 'In the small office after the Thursday meeting');
    await page.waitForTimeout(500);
    await body.getByRole('button', { name: 'Another day' }).click();
    await page.waitForTimeout(400);
    await pickInCalendar(page, day);
    await pickTime(page, body.getByRole('combobox', { name: /Time/ }).first(), '14:30');
    await shot(page, `${t}-1-commit`);
    await pressNext(page);
    await page.waitForTimeout(450);
    await page.getByRole('button', { name: 'Save my plan' }).click();
    await until(async () => (/Create my free account|Plan this into your week/.test(await words(page.locator('body'))) ? 1 : null), 20000);
    await shot(page, `${t}-2-end`, true);
    await ctx.close();
    const signed = await pageAs(email, width, p.timeZone);
    await signed.page.goto(`${APP}/welcome`, { waitUntil: 'networkidle' });
    const rows = await until(async () => { const r = await sql(`select x.text, x.planned_on::text d, to_char(x.planned_time, 'HH24:MI') tm from public.todos x
      join auth.users u on u.id = x.user_id where u.email = ${q(email)} and x.deleted_at is null`); return r.length ? r : null; }, 20000) || [];
    check(`${t}: B364 after sign-up the conversation is a to-do on ${day} at 14:30`, rows.length === 1 && rows[0].d === day && rows[0].tm === '14:30', JSON.stringify(rows));
    await shot(signed.page, `${t}-3-claimed`);
    await signed.ctx.close();
  } catch (e) { await shot(page, `${t}-stuck`); throw e; } finally { await ctx.close().catch(() => {}); await cleanGuest(email); }
}

// ---------------------------------------------------------------- item 7: Life balance's first step
async function life(p, width) {
  const t = `life ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const me = await person(p, `l${width}`);
  const { ctx, page } = await pageAs(me.email, width, me.zone);
  try {
    await page.goto(`${APP}/life-balance-review/check-in`, { waitUntil: 'networkidle' });
    await page.locator('.ds-tool .ds-answer').first().waitFor({ timeout: 20000 });
    for (let n = 0; n < 20 && (await question(page)).startsWith('How’s'); n += 1) {
      const before = await question(page);
      await page.waitForTimeout(450);
      await page.locator('.ds-tool .ds-answer', { hasText: n % 3 ? /^Good$/ : /^Fair$/ }).first().click();
      await until(async () => ((await question(page)) !== before ? 1 : null), 5000);
    }
    const foot = page.locator('.ds-tool-foot .ds-btn--primary, .ds-tool-next').first();
    await page.waitForTimeout(450); await page.locator('.ds-tool .ds-answer').first().click(); await page.waitForTimeout(900);
    await page.waitForTimeout(450); await page.locator('.ds-tool .ds-answer').first().click(); await page.waitForTimeout(900);
    await page.locator('.ds-tool textarea').first().fill('A run before the late shifts');
    await page.waitForTimeout(450); await foot.click(); await page.waitForTimeout(700);
    await page.locator('.ds-tool textarea').first().fill('Sunday afternoons with nothing booked');
    await page.waitForTimeout(450); await foot.click(); await page.waitForTimeout(700);
    await page.waitForTimeout(450);
    if (await page.locator('.ds-tool-skip').isVisible().catch(() => false)) await page.locator('.ds-tool-skip').click(); else await foot.click();
    await page.waitForTimeout(700);
    check(`${t}: the first step`, (await question(page)) === 'What will you do first, and when?', await question(page));
    const tool = page.locator('.ds-tool').first();
    check(`${t}: item 7 its when is the one commit-day control`, await isCommitDay(tool), await words(tool));
    await page.locator('.ds-tool textarea').first().fill('Book Sunday afternoon off in the rota');
    await page.waitForTimeout(500);
    await tool.getByRole('radio', { name: 'Next Monday' }).first().click();
    await pickTime(page, tool.getByRole('combobox', { name: 'Time' }).first(), '07:15');
    const dd = page.getByRole('combobox', { name: 'Which Strategy does it serve?' });
    if (await dd.count()) { await dd.click(); await page.getByRole('option', { name: 'None of these' }).click(); }
    await shot(page, `${t}-1-first-step`, true);
    await page.waitForTimeout(450); await foot.click(); await page.waitForTimeout(900);
    const mon = (() => { const wd = new Date(`${me.today}T12:00:00Z`).getUTCDay(); return addDay(me.today, ((8 - wd) % 7) || 7); })();
    const when = (await page.locator('.wol-summary-when').first().innerText().catch(() => '')).trim();
    check(`${t}: Your review says "${shortDay(mon)}, 07:15"`, when === `${shortDay(mon)}, 07:15`, when || 'none');
    await shot(page, `${t}-2-review`);
    await page.waitForTimeout(450); await foot.click();
    const row = await until(async () => { const [x] = await sql(`select planned_on::text d, to_char(planned_time, 'HH24:MI') tm from public.todos where user_id = ${q(me.uid)} and text = 'Book Sunday afternoon off in the rota' and deleted_at is null`); return x || null; });
    check(`${t}: item 7 the to-do keeps the day and time`, row?.d === mon && row?.tm === '07:15', JSON.stringify(row));
  } catch (e) { await shot(page, `${t}-stuck`); throw e; } finally { await ctx.close(); }
}

// ---------------------------------------------------------------- item 7: the guest Give difficult feedback
async function gfb(p, width) {
  const t = `gfb ${p.id.slice(0, 3)} ${width} r${RUN}`;
  const email = await db.makeAccount(p, `${RUN}c30f${width}`);
  const link = await guestLink('give-feedback', email, p.name.split(' ')[0]);
  if (!link) { check(`${t}: a guest link is made`, false); return; }
  const day = addDay(dayIn(p.timeZone), 2);
  const { ctx, page } = await pageAs(null, width, p.timeZone);
  try {
    await openGuest(page, link, email, 'Start my script');
    for (let i = 0; i < 12 && !(await page.locator('.ds-guide-body .commit-days').count()); i += 1) {
      const box = page.locator('.ds-guide-body textarea:visible').first();
      if (await box.count() && !(await box.inputValue().catch(() => 'x'))) await typeInto(page, box, ['Stand-ups start on time', 'I’ve noticed stand-up started late three times this week', 'the testers wait and lose the morning', 'to start at 09:15 sharp'][i] || 'Yes');
      await pressNext(page);
    }
    const body = page.locator('.ds-guide-body').first();
    check(`${t}: item 7 the commit is the one commit-day control`, await isCommitDay(body), await words(body));
    await page.waitForTimeout(500);
    await body.getByRole('button', { name: 'Another day' }).click();
    await page.waitForTimeout(400);
    await pickInCalendar(page, day);
    await pickTime(page, body.getByRole('combobox', { name: /Time/ }).first(), '10:45');
    await shot(page, `${t}-1-commit`);
    await pressNext(page);
    const sum = await until(async () => { const w = await words(page.locator('.ds-guide-page')); return w.includes(shortDay(day)) ? w : null; });
    check(`${t}: item 7 the summary says the day and time`, Boolean(sum) && sum.includes('10:45'), (sum || await words(page.locator('.ds-guide-page'))).slice(0, 300));
    await shot(page, `${t}-2-summary`, true);
  } catch (e) { await shot(page, `${t}-stuck`); throw e; } finally { await ctx.close(); await cleanGuest(email); }
}

const people = loadPeople();
const pick = (id) => people.find((x) => x.id.startsWith(id));
// Grace (p05, a ward leader in Manchester, a phone between shifts) and Hywel-like Cardiff finance lead (p17, stressed,
// a laptop); the guests are Daniela (p03, Dubuque) and Tomasz (p15, London, English his second language).
const cast = {
  wash: { 1280: 'p17', 390: 'p05' }, peak: { 1280: 'p17', 390: 'p05' }, gdf: { 1280: 'p17', 390: 'p05' },
  straight: { 1280: 'p03', 390: 'p15' }, prep: { 1280: 'p03', 390: 'p15' }, life: { 1280: 'p17', 390: 'p05' }, gfb: { 1280: 'p15', 390: 'p03' },
};
const walks = { wash, peak, gdf, straight, prep, life, gfb };
for (const width of SIZES) {
  for (const name of PARTS) {
    if (!walks[name]) continue;
    try { await walks[name](pick(cast[name][width] || 'p05'), width); } catch (e) { check(`${name} ${width}: ran to the end`, false, e.message); }
  }
}
await browser.close();
const errs = [...new Set(errors)];
check('no page errors', errs.length === 0, errs.join(' | '));
console.log(`\nc30-tools: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
