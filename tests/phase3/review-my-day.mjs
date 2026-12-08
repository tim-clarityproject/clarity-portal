// Phase 3 step 2 checks in the running app: Daily review (mock-up M5),
// signed in as the invented test client on the TEST database only (every
// other host and every email call is blocked).
//
//   node --import ./tests/scores/register.mjs tests/phase3/review-my-day.mjs [folder for screenshots]
//
// The seed is built around one fixed day and every browser's clock starts
// on it (tests/phase2/fixed-day.mjs), so nothing depends on the day or time
// the test runs (TEST_TODAY and TEST_TIME pick another). The morning's
// plan is written as the client: the way of being, two to-dos (one the
// highest priority) and two Strategies of the day; the habit chosen for
// the day is put on the device, where Daily plan keeps it.
//
// A full play-through from the first screen to Close my day (Work's done, Phase 4) at
// 1280px, 700px, 390px and 360px, in dark and light. On every screen: one
// coral button, 44px tap areas, no sideways scroll, the writing rules and
// the eye. At 1280px dark, the saved rows are checked too: the ticks
// (todos.done_on), the habit logs (a tick and the numbers screen), the
// review's row and its Strategies, the unplanned win and its Performance
// Evidence row; the sprint page and its score match src/lib/scores; a
// refresh mid-step restores the draft and the step; the next day's Plan my
// day lists the three things for tomorrow (the clock moved on a day); and
// a review just after midnight is the evening's own (the app's day). The seed is put
// back on the real today at the end.
import { accountsText, TEST_HOST as TARGET_HOST } from '../target.mjs';
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createClient } from '@supabase/supabase-js';
import { FIXED_TODAY, seedFixed, seedForReal, fixClock, fixedLabel, londonInstant } from '../phase2/fixed-day.mjs';
import { sprintPageView } from '../../src/lib/performance/sprintPage.js';

const APP = process.env.APP_URL || 'http://localhost:5173';
const TEST_REF = TARGET_HOST;
const TEST_HOST = TARGET_HOST;
const out = process.argv[2] || null;
if (out) mkdirSync(out, { recursive: true });
const results = [];
let failures = 0;
const pass = (name, ok, detail = '') => {
  if (!ok) failures += 1;
  results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? `: ${detail}` : ''}`);
};

const env = {};
for (const line of accountsText().split('\n')) {
  const m = /^([A-Z_]+)=(.*)$/.exec(line.trim());
  if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
}
if (!env.TEST_SUPABASE_URL?.includes(TEST_REF)) throw new Error('Not the test project.');
const db = createClient(env.TEST_SUPABASE_URL, env.TEST_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const { data: signIn, error: signInError } = await db.auth.signInWithPassword({ email: env.TEST_CLIENT_EMAIL, password: env.TEST_CLIENT_PASSWORD });
if (signInError) throw signInError;
const me = signIn.user.id;

console.log(`Fixed day: ${fixedLabel()}`);
const today = FIXED_TODAY;
const dayKey = (n, from = today) => {
  const [y, m, d] = from.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function until(fn, ms = 15000) {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) {
    v = await fn();
    if (v) return v;
    await sleep(300);
  }
  return v;
}

// ---------------------------------------------------------------- the data
seedFixed('--reset');
const DRAFT = 'Draft the trustees’ mandate proposal';
const SHORT = 'Shortlist seed investors for the fund';
const PHYSIO = 'Book a physio assessment';
const WIN = 'Ran a workshop that led to two referrals';
const THINGS = ['Call Evan before 09:00 about the referral', 'Send the Harbour proposal', 'Book the physio'];
const NOTE = 'Idea: a short workshop for the Harbour leadership team.';
await db.from('day_reviews').delete().eq('user_id', me);
await db.from('day_plans').delete().eq('user_id', me);
const sprint = (await db.from('sprints').select('*').eq('user_id', me).eq('status', 'running').single()).data;
const strategies = (await db.from('plan_strategies').select('id, name').eq('plan_id', sprint.plan_id).is('archived_at', null)).data;
const sid = (name) => strategies.find((s) => s.name === name).id;
const todoId = async (text) => (await db.from('todos').select('id').eq('user_id', me).eq('text', text).eq('sprint_id', sprint.id)).data[0].id;
const ids = { draft: await todoId(DRAFT), short: await todoId(SHORT), physio: await todoId(PHYSIO) };
const sprintHabits = (await db.from('sprint_habits').select('id, name').eq('sprint_id', sprint.id)).data;
const hid = (name) => sprintHabits.find((h) => h.name === name).id;

// The morning's plan, as Daily plan saves it.
const dayPlanId = (await db.from('day_plans').insert({ user_id: me, local_date: today, way_of_being: 'Calm under pressure', status: 'finished', finished_at: `${today}T08:00:00Z` }).select('id').single()).data.id;
await db.from('day_plan_todos').insert([
  { day_plan_id: dayPlanId, todo_id: ids.draft, user_id: me, is_top: true },
  { day_plan_id: dayPlanId, todo_id: ids.short, user_id: me, is_top: false },
]);
await db.from('day_plan_strategies').insert([
  { day_plan_id: dayPlanId, strategy_id: sid('Strengthen client relationships'), user_id: me },
  { day_plan_id: dayPlanId, strategy_id: sid('Sharpen my investment research'), user_id: me },
]);
const planLocal = { habits: [hid('Training sessions')], order: [`todo:${ids.draft}`, `todo:${ids.short}`, `habit:${hid('Training sessions')}`], top: `todo:${ids.draft}` };
const logsBefore = (await db.from('habit_logs').select('sprint_habit_id, local_date, value').eq('user_id', me).eq('local_date', today)).data;

async function cleanRun() {
  await db.from('day_reviews').delete().eq('user_id', me);
  await db.from('todos').update({ done_on: null }).in('id', Object.values(ids));
  await db.from('wins').delete().eq('user_id', me).eq('what', WIN);
  await db.from('habit_logs').delete().eq('user_id', me).eq('local_date', today);
  if (logsBefore.length) await db.from('habit_logs').insert(logsBefore.map((l) => ({ ...l, user_id: me })));
}

async function rowsNow() {
  const q = async (p) => (await p).data || [];
  const [objectives, strategyRows, links, shs, weekScores, recoveries, workingPatterns] = await Promise.all([
    q(db.from('outcome_objectives').select('id').eq('user_id', me).is('archived_at', null)),
    q(db.from('plan_strategies').select('id, name').eq('user_id', me).is('archived_at', null).order('sort_order')),
    q(db.from('strategy_objectives').select('strategy_id, objective_id').eq('user_id', me)),
    q(db.from('sprint_habits').select('id, sprint_id, habit_id, strategy_id, name, sort_order').eq('sprint_id', sprint.id).order('sort_order')),
    q(db.from('week_scores').select('sprint_id, sprint_week, week_end, score, eligible, final').eq('user_id', me)),
    q(db.from('recovery_periods').select('*').eq('user_id', me)),
    q(db.from('working_patterns').select('starts_on, days').eq('user_id', me)),
  ]);
  const hids = shs.map((h) => h.id);
  const [sprintSettings, logs, todos, todoMoves, wins, winLinks] = await Promise.all([
    q(db.from('sprint_habit_settings').select('*').in('sprint_habit_id', hids)),
    q(db.from('habit_logs').select('id, sprint_habit_id, local_date, value, to_confirm').in('sprint_habit_id', hids)),
    q(db.from('todos').select('*').eq('user_id', me).eq('sprint_id', sprint.id).is('deleted_at', null)),
    q(db.from('todo_moves').select('*').eq('user_id', me)),
    q(db.from('wins').select('*').eq('user_id', me).is('deleted_at', null)),
    q(db.from('win_strategies').select('win_id, strategy_id').eq('user_id', me)),
  ]);
  return { plan: { id: sprint.plan_id }, sprint, objectives, strategies: strategyRows, links, sprintHabits: shs, weekScores, recoveries, workingPatterns, sprintSettings, logs, todos, todoMoves, wins, winLinks, debriefs: [], personSettings: { units: 'metric' } };
}
const scoreBefore = sprintPageView(await rowsNow(), { today }).soFar;
const logOf = async (name, day = today) => (await db.from('habit_logs').select('value').eq('sprint_habit_id', hid(name)).eq('local_date', day)).data?.[0]?.value ?? null;
const trainBefore = await logOf('Training sessions');

// ---------------------------------------------------------------- the browser
const browser = await chromium.launch();
const CORAL = ['rgb(255, 111, 92)', 'rgb(194, 65, 46)', 'rgb(224, 83, 63)', 'rgb(255, 138, 122)'];

async function signedIn({ width, mode, clock, withPlanLocal = true }) {
  const phone = width < 769;
  const context = await browser.newContext({
    viewport: { width, height: phone ? 844 : 900 },
    hasTouch: phone,
    isMobile: phone,
    locale: 'en-GB',
    timezoneId: 'Europe/London',
    colorScheme: mode,
  });
  await fixClock(context, clock);
  await context.addInitScript(([m, key, local]) => {
    try {
      localStorage.setItem('clarity-colour-mode', m);
      if (key && !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(local));
    } catch { /* blocked */ }
  }, [mode, withPlanLocal ? `clarity-day-plan-local:${me}:${today}` : null, planLocal]);
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (/resend\.com|sendgrid|mailgun|postmarkapp|smtp/i.test(url)) return route.abort();
    if (/supabase\.co/.test(url) && !url.includes(TEST_HOST)) return route.abort();
    if (/\/functions\/v1\//.test(url)) return route.abort();
    return route.fallback();
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pass(`no page errors (${width}px ${mode})`, false, e.message));
  // A save refused as superseded shows this; one window alone must never see it.
  await page.exposeFunction('reportSuperseded', () => pass(`no save is refused as from another window (${width}px ${mode})`, false));
  await context.addInitScript(() => {
    new MutationObserver(() => {
      if (document.body?.innerText.includes('This was changed in another window')) window.reportSuperseded?.();
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto(`${APP}/auth/login`);
  await page.fill('input[type=email]', env.TEST_CLIENT_EMAIL);
  await page.fill('input[type=password]', env.TEST_CLIENT_PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/welcome/, { timeout: 30000 });
  return { context, page };
}

// The Daily plan runs on ToolFrame since Polish 1 (.ds-tool-q, its foot's main button); the review on GuidedTool.
const heading = async (page) => (await page.locator('.ds-guide-question, .ds-guide-title, .ds-tool-q').first().textContent()).trim();
const body = (page) => page.locator('.ds-guide-body');

// Next: tapped until the question changes (a tap in the first moment
// after a move is ignored on purpose, so it is tried again).
async function next(page) {
  const before = await heading(page);
  for (let i = 0; i < 6; i += 1) {
    await page.locator('.ds-guide-next, .ds-tool-foot .ds-btn--primary').first().click();
    const moved = await until(async () => (await heading(page)) !== before, 1200);
    if (moved) return;
  }
  throw new Error(`Next didn't move on from "${before}"`);
}

async function open(page, path) {
  await page.goto(`${APP}${path}`);
  await page.waitForSelector('.ds-guide-question, .ds-tool-q', { timeout: 30000 });
}

// One screen: one coral button, 44px tap areas, no sideways scroll, the writing rules, the eye.
async function checkScreen(page, tag, { eye = true, oneTap = false } = {}) {
  await page.mouse.move(1, 1);
  await page.evaluate(() => Promise.race([
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))),
    new Promise((r) => { setTimeout(r, 3000); }),
  ]));
  // Polish 1 (25 Nov reference): the one main button is solid in the text colour (--main-bg), never coral.
  await until(() => page.evaluate(() => [...document.querySelectorAll('.ds-guide-next')].some((b) => getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)')), 3000);
  const facts = await page.evaluate((coralList) => {
    const root = document.querySelector('.ds-guide');
    const shown = (el) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      if (el.closest('[aria-hidden="true"], .ds-seg-measure, [inert]')) return false;
      const s = getComputedStyle(el);
      return s.visibility !== 'hidden' && s.display !== 'none';
    };
    const all = [...root.querySelectorAll('*')].filter(shown);
    // The main button's fill (Polish 1: --main-bg, the text colour): buttons filled with it, leaving out
    // chosen answers and pressed days, which take the same fill by the reference's own rule.
    const probe = document.createElement('span');
    probe.style.background = 'var(--main-bg)';
    root.appendChild(probe);
    const mainBg = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const coral = all.filter((el) => el.matches('button, a') && !el.matches('[aria-pressed], [aria-checked], [role=radio], [role=checkbox]') && getComputedStyle(el).backgroundColor === mainBg).length;
    const coralText = all.filter((el) => el.matches('.ds-guide-page *') && !el.closest('button') && coralList.slice(0, 2).includes(getComputedStyle(el).color) && el.textContent.trim()).map((el) => el.textContent.trim().slice(0, 30));
    const small = [...root.querySelectorAll('button, [role=radio], [role=checkbox], [role=switch], input, textarea')]
      .filter(shown)
      .filter((el) => !el.closest('.ds-textbox-measure'))
      .map((el) => {
        const r = el.getBoundingClientRect();
        // A tap area made bigger than the look by an absolute ::after (the segmented pills).
        const a = getComputedStyle(el, '::after');
        const grow = (v) => (a.content !== 'none' && a.position === 'absolute' ? Math.max(0, -parseFloat(v) || 0) : 0);
        return { w: Math.round(r.width + grow(a.left) + grow(a.right)), h: Math.round(r.height + grow(a.top) + grow(a.bottom)), what: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 30) };
      })
      .filter((b) => b.w < 44 || b.h < 44);
    const page = root.querySelector('.ds-guide-page');
    // Sentences only: labels without a full stop are allowed (26 Oct rule 9).
    const lines = [...page.querySelectorAll('.ds-guide-question:not(.ds-guide-title), .ds-guide-nudge, .day-quiet p, .day-quiet-line, .rev-more p, .rev-week p, .rev-wins > p, .ds-note p, .ds-panel-note')]
      .filter(shown).map((el) => el.textContent.trim());
    // What a person sees (screen-reader words and what people typed left out).
    const copy = page.cloneNode(true);
    copy.querySelectorAll('.ds-sr, .ds-note-text, .ds-guide-summary-value, .ds-todo-text, textarea, input').forEach((el) => el.remove());
    document.body.appendChild(copy);
    copy.style.position = 'absolute';
    copy.style.left = '-99999px';
    const text = copy.innerText;
    copy.remove();
    return {
      coral,
      coralText,
      small,
      lines,
      text,
      sideways: document.documentElement.scrollWidth - window.innerWidth,
      scrollSideways: (() => { const s = root.querySelector('.ds-guide-scroll'); return s ? s.scrollWidth - s.clientWidth : 0; })(),
      // The eye alone (Tim, 5 Nov): its words are for screen readers and the pop-up.
      eye: [...root.querySelectorAll('.ds-who')].filter(shown).map((e) => (e.getAttribute('aria-label') || e.querySelector('[aria-label]')?.getAttribute('aria-label') || e.textContent).trim()),
    };
  }, CORAL);
  // A one-answer screen has no Next (Tim, 5 Nov), so no coral button there.
  if (oneTap) pass(`${tag}: no coral button on a one-answer screen`, facts.coral === 0, `${facts.coral}`);
  else pass(`${tag}: one coral button`, facts.coral === 1, `${facts.coral}`);
  pass(`${tag}: nothing coral is a label or a figure`, facts.coralText.length === 0, facts.coralText.join(' | '));
  pass(`${tag}: 44px tap areas`, facts.small.length === 0, JSON.stringify(facts.small));
  pass(`${tag}: no sideways scroll`, facts.sideways <= 0 && facts.scrollSideways <= 0, `${facts.sideways} ${facts.scrollSideways}`);
  const text = facts.text.replace(/\d{1,2}:\d{2}/g, '');
  pass(`${tag}: no colons or brackets in its words`, !/[:()[\]]/.test(text), (text.match(/.{0,20}[:()[\]].{0,20}/) || [''])[0]);
  pass(`${tag}: no banned words`, !/\bmissed\b|\bfail(ed)?\b|\bstep \d+ of\b|\babout \d+ minutes?\b|\btap\b|\bclick\b|\bpurpose\b|…/i.test(facts.text), facts.text.slice(0, 80));
  // "This was your day" is the summary's heading, word for word from the entry (Tim, 5 Nov).
  const bad = facts.lines.filter((l) => !/[.?!]$/.test(l) && l !== 'This was your day');
  pass(`${tag}: every sentence ends with a full stop or a question mark`, bad.length === 0, bad.join(' | '));
  if (eye) pass(`${tag}: the eye says Only you`, facts.eye.some((e) => /Only you/.test(e)), JSON.stringify(facts.eye));
}

const shot = async (page, name) => { if (out) await page.screenshot({ path: `${out}/${name}.png`, fullPage: false }); };
// The highest priority's box is named with ", most important" after it (Stage E, decision 11) (TodoRow, follow-up 1, 18 Nov).
const checkbox = (page, name) => page.getByRole('checkbox', { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(, most important)?(\\b|$)`) }).first();
async function tickAndWait(page, name) {
  await checkbox(page, name).click();
  await until(async () => (await checkbox(page, name).getAttribute('aria-checked')) === 'true', 5000);
}

// The whole tool, first screen to Close my day.
async function playThrough(page, tag, { deep = false } = {}) {
  await open(page, '/daily-review');
  // 1. Do
  pass(`${tag}: opens on today's to-dos, with no time on the first screen (10 Nov)`, (await heading(page)) === 'Which of today’s to‑dos did you do?' && !/~\d+ minutes/.test(await page.locator('.ds-guide').innerText()), await heading(page));
  pass(`${tag}: the % complete bar, never a step count`, await page.locator('.ds-guide-pct').isVisible());
  pass(`${tag}: the top bar has the tool's name only for today`, (await page.locator('.ds-guide-name').textContent()).trim() === 'Daily review');
  const first = (await page.locator('.ds-todo').first().innerText()).replace(/\s+/g, ' ');
  pass(`${tag}: the highest priority comes first, tagged`, first.includes(DRAFT) && /most important/i.test(first), first);
  pass(`${tag}: the habit chosen in the morning is on today's list`, (await page.locator('.ds-todo', { hasText: 'Training sessions' }).count()) === 1);
  await checkScreen(page, `${tag} do`);
  await tickAndWait(page, DRAFT);
  await tickAndWait(page, 'Training sessions');
  await page.getByRole('button', { name: 'Show this week’s list' }).click();
  await page.getByRole('button', { name: 'Hide this week’s list' }).waitFor();
  pass(`${tag}: this week's list opens with the rest of the week`, (await page.locator('.ds-todo', { hasText: PHYSIO }).count()) === 1 && (await page.locator('.ds-todo', { hasText: 'Rolled over from week 3' }).count()) >= 1);
  await tickAndWait(page, PHYSIO);
  await checkScreen(page, `${tag} do, with this week's list`);
  await shot(page, `${tag}-1-do`);
  await next(page);

  // 2. Be
  pass(`${tag}: Be names the way of being`, (await heading(page)) === 'How calm under pressure were you today?', await heading(page));
  await checkScreen(page, `${tag} be`);
  // Rated in the five words, never 1 to 10 (Tim, 10 Nov): "Very good" saves 8.
  pass(`${tag}: the rating is the five words, with no numbers`, (await page.getByRole('radiogroup').first().innerText()).replace(/\s+/g, ' ').trim() === 'Poor Fair Good Very good Excellent', await page.getByRole('radiogroup').first().innerText());
  await page.getByRole('radio', { name: 'Very good', exact: true }).click();
  await body(page).locator('textarea').first().fill('In the Harbour call, when the price question came up.');
  await shot(page, `${tag}-2-be`);
  await next(page);

  // 3. Numbers
  pass(`${tag}: Log today`, (await heading(page)) === 'Log today', await heading(page));
  const weekly = (await page.locator('.rev-week').innerText()).trim();
  // Tim's model sentence (5 Nov): "So far this week you’ve completed 2 out of 4 training sessions, …".
  pass(`${tag}: the weekly habits in one sentence`, /^So far this week you’ve .+\.\n?/.test(weekly) && weekly.includes('out of 4 training sessions'), weekly);
  await checkScreen(page, `${tag} numbers`);
  await page.getByRole('textbox', { name: 'Steps today' }).fill('9800');
  await page.getByRole('textbox', { name: 'Water today' }).fill('1.5');
  await page.getByRole('textbox', { name: 'Water today' }).blur();
  await page.getByRole('group', { name: 'Focus today' }).getByRole('button', { name: 'Very good', exact: true }).click();
  await page.getByRole('group', { name: 'Late finishes today' }).getByRole('button', { name: 'No', exact: true }).click();
  await shot(page, `${tag}-3-numbers`);
  await next(page);

  // 4. Went well, with an unplanned win
  pass(`${tag}: Went well`, (await heading(page)) === 'What went well today?');
  await body(page).locator('textarea').first().fill('The Harbour call landed and the proposal went out at 11:50.');
  await checkScreen(page, `${tag} went well`);
  await page.getByRole('button', { name: /^Add (an )?unplanned win$/ }).click(); // walk item 4: the card's add is named "Add an unplanned win"
  const panel = page.getByRole('dialog', { name: 'Add unplanned win' });
  await panel.locator('textarea').first().waitFor();
  await panel.locator('textarea').first().fill(WIN);
  await panel.getByRole('button', { name: 'Strengthen client relationships' }).click();
  await panel.getByRole('button', { name: 'Add my win' }).click();
  const winToast = await until(async () => (await page.getByText('Win added to Strengthen client relationships and your confidence bank.').count()) > 0, 10000);
  pass(`${tag}: the win's toast names its Strategy and Confidence Bank`, Boolean(winToast));
  pass(`${tag}: the win shows under the question, ticked`, (await page.locator('.ds-todo--win', { hasText: WIN }).count()) === 1);
  await shot(page, `${tag}-4-well`);
  await next(page);

  // 5. Differently
  pass(`${tag}: Differently`, (await heading(page)) === 'What will you do differently tomorrow?');
  await checkScreen(page, `${tag} differently`);
  await body(page).locator('textarea').first().fill('Leave ten minutes between calls.');
  if (deep) {
    // A refresh mid-step: the step and the typing come back.
    await page.reload();
    await page.waitForSelector('.ds-guide-question, .ds-tool-q', { timeout: 30000 });
    pass(`${tag}: a refresh mid-step stays on the step`, (await heading(page)) === 'What will you do differently tomorrow?', await heading(page));
    const kept = await until(async () => (await body(page).locator('textarea').first().inputValue()) === 'Leave ten minutes between calls.', 8000);
    pass(`${tag}: a refresh mid-step restores the draft`, Boolean(kept), await body(page).locator('textarea').first().inputValue());
  }
  await next(page);

  // 6. Strategies
  pass(`${tag}: Strategies`, (await heading(page)) === 'Which of your Strategies moved today?');
  const nudges = await page.locator('.ds-guide-nudge').allInnerTexts();
  pass(`${tag}: the morning's reminder names both Strategies`, nudges.includes('This morning you said today would serve Sharpen my investment research and Strengthen client relationships most.'), nudges.join(' | '));
  await page.getByRole('button', { name: 'Strengthen client relationships' }).click();
  await page.getByRole('radiogroup', { name: 'How much did “Strengthen client relationships” move?' }).getByRole('radio', { name: 'High' }).click();
  await checkScreen(page, `${tag} strategies`);
  await shot(page, `${tag}-6-strategies`);
  await next(page);

  // 7. Tomorrow, as rows
  pass(`${tag}: Tomorrow`, (await heading(page)) === 'What will you do first tomorrow?');
  // Three numbered rows, 1 to 3 (Tim, 5 Nov).
  for (let i = 0; i < 3; i += 1) await page.getByRole('textbox', { name: `Priority ${i + 1} for tomorrow` }).fill(THINGS[i]);
  pass(`${tag}: three numbered rows, 1 to 3`, (await page.locator('.ds-prio-n').allInnerTexts()).join(',') === '1,2,3');
  await page.getByRole('textbox', { name: 'What else is on your mind?' }).fill(NOTE);
  await checkScreen(page, `${tag} tomorrow`);
  await shot(page, `${tag}-7-tomorrow`);
  await next(page);

  // 8. The summary
  pass(`${tag}: the summary is "This was your day"`, (await heading(page)) === 'This was your day', await heading(page));
  await checkScreen(page, `${tag} summary`, { eye: false });
  await shot(page, `${tag}-8-summary`);
  const summary = await page.locator('.ds-guide-summary').innerText();
  for (const label of ['What you got done', 'How you showed up', 'What went well', 'What you’d do differently', 'How today aligned with your Strategies', 'Priorities for tomorrow', 'Anything else on your mind']) pass(`${tag}: the summary's label "${label}"`, summary.includes(label));
  for (const words of ['2 of 3 done', 'Plus 1 more from this week’s list.', 'Calm under pressure, Very good', 'In the Harbour call', 'The Harbour call landed', 'Plus 1 unplanned win.', 'Leave ten minutes between calls.', 'Strengthen client relationships, High', `1. ${THINGS[0]}`, `3. ${THINGS[2]}`, NOTE]) {
    pass(`${tag}: the summary shows "${words}"`, summary.includes(words), summary.slice(0, 300));
  }
  if (deep) {
    const v = sprintPageView(await rowsNow(), { today });
    const shown = (await page.locator('.day-score .ds-stat-value').textContent()).trim();
    pass(`${tag}: the summary's score is the sprint's (src/lib/scores)`, shown === `${v.soFar.value}%`, `${shown} vs ${v.soFar.value}%`);
    const good = await page.locator('.day-score .ds-stat-value').evaluate((el) => el.classList.contains('ds-stat-value--good'));
    pass(`${tag}: the score is mint only at or above the standard`, good === v.soFar.good);
  }
  // Phase 4 (M19): Next goes on to Close the day, and Close my day ends
  // with Work's done for today (it was Finish my review and a toast).
  const closing = await until(async () => {
    if ((await heading(page)) === 'Ready to close the day?') return true;
    await page.locator('.ds-guide-next').click({ timeout: 2000 }).catch(() => null);
    return (await heading(page)) === 'Ready to close the day?';
  }, 15000);
  pass(`${tag}: Next goes on to Close the day (M19)`, Boolean(closing));
  const done = await until(async () => {
    if ((await page.locator('.ds-end-title').count()) > 0) return true;
    await page.getByRole('button', { name: 'Close my day' }).click({ timeout: 2000 }).catch(() => null);
    return (await page.locator('.ds-end-title').count()) > 0;
  }, 15000);
  if (!done) throw new Error('Close my day did not close the day');
  pass(`${tag}: Close my day ends with Work’s done for today`, ((await page.locator('.ds-end-title').textContent()) || '').trim() === 'Work’s done for today');
  await page.getByRole('button', { name: 'Back to Home' }).click();
  pass(`${tag}: Back to Home goes Home`, Boolean(await until(async () => new URL(page.url()).pathname === '/welcome', 10000)));
  const row = await until(async () => {
    const r = (await db.from('day_reviews').select('*').eq('user_id', me).eq('local_date', today)).data?.[0];
    return r?.status === 'finished' ? r : null;
  });
  pass(`${tag}: the review is saved as finished`, Boolean(row?.finished_at));
  return row;
}

const sizes = [[1280, 'dark'], [1280, 'light'], [700, 'dark'], [700, 'light'], [390, 'dark'], [390, 'light'], [360, 'dark'], [360, 'light']];
// SIZES=1280-dark,390-light runs only those (while working on the page).
const only = process.env.SIZES ? process.env.SIZES.split(',') : null;
for (const [width, mode] of sizes.filter(([w, m]) => !only || only.includes(`${w}-${m}`))) {
  await cleanRun();
  const tag = `${width}px ${mode}`;
  const deep = width === 1280 && mode === 'dark';
  const { context, page } = await signedIn({ width, mode });
  try {
    const row = await playThrough(page, tag, { deep });
    if (deep) {
      pass('saved: the rating, where it showed, the answers and three things for tomorrow', row.way_of_being_rating === 8 && row.where_it_showed.startsWith('In the Harbour call')
        && row.went_well.startsWith('The Harbour call') && row.differently === 'Leave ten minutes between calls.' && JSON.stringify(row.tomorrow) === JSON.stringify(THINGS) && row.on_my_mind === NOTE, JSON.stringify(row));
      const drs = (await db.from('day_review_strategies').select('strategy_id, level').eq('day_review_id', row.id)).data;
      pass('saved: the Strategy that moved, High', drs.length === 1 && drs[0].strategy_id === sid('Strengthen client relationships') && drs[0].level === 3, JSON.stringify(drs));
      const done = (await db.from('todos').select('id, done_on').in('id', Object.values(ids))).data;
      const doneOn = (id) => done.find((t) => t.id === id)?.done_on;
      pass('the ticks are the sprint\'s own to-dos, done today', doneOn(ids.draft) === today && doneOn(ids.physio) === today && doneOn(ids.short) == null, JSON.stringify(done));
      // The habit logs: the tick (a count, one more) and the numbers screen.
      pass('a ticked count habit logs one more today', Number(await logOf('Training sessions')) === Number(trainBefore || 0) + 1, `${trainBefore} then ${await logOf('Training sessions')}`);
      pass('the numbers screen logs into the sprint', Number(await logOf('Steps')) === 9800 && Number(await logOf('Water')) === 1.5 && Number(await logOf('Focus')) === 4 && Number(await logOf('Late finishes')) === 0,
        `${await logOf('Steps')} ${await logOf('Water')} ${await logOf('Focus')} ${await logOf('Late finishes')}`);
      // The win, and its Confidence Bank row (the database's own trigger).
      const win = (await db.from('wins').select('id, local_date, impact').eq('user_id', me).eq('what', WIN)).data?.[0];
      const ws = win ? (await db.from('win_strategies').select('strategy_id').eq('win_id', win.id)).data : [];
      pass('the unplanned win is saved on today, on its Strategy', win?.local_date === today && ws.length === 1 && ws[0].strategy_id === sid('Strengthen client relationships'), JSON.stringify({ win, ws }));
      const ev = win ? (await db.from('performance_evidence').select('kind, text, local_date, deleted_at').eq('win_id', win.id)).data : [];
      pass('the win appears in Confidence Bank', ev.length === 1 && ev[0].kind === 'win' && ev[0].text === WIN && ev[0].local_date === today && !ev[0].deleted_at, JSON.stringify(ev));

      // The sprint page: the ticks and logs are there, and its score is src/lib/scores'.
      // (Since Phase 4 the review ends on Work's done, then Home.)
      await page.goto(`${APP}/performance-sprint`);
      await page.waitForSelector('.ds-sdial-big--score', { timeout: 30000 });
      const v = sprintPageView(await rowsNow(), { today });
      const centre = await until(async () => {
        const t = (await page.locator('.ds-sdial-big--score').textContent()).trim();
        return t === `${v.soFar.value}%` ? t : null;
      }, 10000);
      pass('the sprint\'s score matches src/lib/scores', Boolean(centre), `${centre} vs ${v.soFar.value}%`);
      pass('the review moved the sprint\'s score', v.soFar.value !== scoreBefore.value, `${scoreBefore.value} then ${v.soFar.value}`);
      const listed = (await page.locator('.ds-todos').first().innerText());
      pass('the sprint page shows the to-do ticked in the review as done', (await page.getByRole('checkbox', { name: DRAFT }).first().getAttribute('aria-checked')) === 'true', listed.slice(0, 120));

      // A finished review opens on its summary, still changeable.
      await open(page, '/daily-review');
      pass('a finished review opens on its summary', (await heading(page)) === 'This was your day', await heading(page));
      pass('its answers can still be changed', (await page.getByRole('button', { name: /^Edit (differently|what you’d do differently)/i }).count()) === 1);
    }
  } catch (e) {
    pass(`${tag}: the play-through finished`, false, e.message);
    await shot(page, `${tag}-error`);
  }
  await context.close();

  if (deep) {
    // ---------------------------------------- the next day's Daily plan (the clock moved on a day)
    const tomorrow = dayKey(1);
    const next1 = await signedIn({ width: 1280, mode: 'dark', clock: londonInstant(tomorrow, '08:30'), withPlanLocal: false });
    try {
      await open(next1.page, '/daily-plan');
      for (let i = 0; i < 3; i += 1) await next(next1.page);
      pass('the next day: Daily plan is on What will you do today?', (await heading(next1.page)) === 'What will you do today?', await heading(next1.page));
      const picks = await next1.page.locator('.ds-answer--pick').allInnerTexts();
      for (let i = 0; i < 3; i += 1) {
        const at = picks.findIndex((p) => p.includes(THINGS[i]));
        pass(`the next day: "${THINGS[i]}" is carried over from Daily review`, at === i && picks[i].includes('From your daily review'), picks.slice(0, 4).join(' | '));
      }
      pass('the next day: last night\'s note is a note', (await next1.page.locator('.ds-note').innerText()).includes(NOTE));
      await shot(next1.page, 'next-day-plan');
    } catch (e) {
      pass('the next day\'s Daily plan', false, e.message);
    }
    await next1.context.close();

    // ---------------------------------------- a review just after midnight
    // Thursday was planned and not reviewed; at 00:30 on Friday the review is Thursday's.
    const thursday = dayKey(1);
    const friday = dayKey(2);
    // An upsert: the next day's part above opened Thursday's Daily plan and stepped through it, which
    // saves its draft row as it goes, so a plain insert met the (user_id, local_date) row and quietly did nothing.
    const thu = await db.from('day_plans').upsert({ user_id: me, local_date: thursday, way_of_being: 'Patient', status: 'finished' }, { onConflict: 'user_id,local_date' });
    if (thu.error) pass('just after midnight: Thursday\'s plan is written', false, thu.error.message);
    const late = await signedIn({ width: 390, mode: 'dark', clock: londonInstant(friday, '00:30'), withPlanLocal: false });
    try {
      await open(late.page, '/daily-review');
      const name = (await late.page.locator('.ds-guide-name').textContent()).trim();
      // The app's day (Tim, 8 Dec 2026: 04:00 to 03:59 London): 00:30 on Friday is still Thursday, so it is today's review.
      pass('just after midnight: the review is the evening\'s own, with no date in the top bar (the app\'s day)', name === 'Daily review', name);
      await next(late.page);
      pass('just after midnight: it asks about the day before\'s way of being', (await heading(late.page)) === 'How patient were you today?', await heading(late.page));
      await late.page.getByRole('radio', { name: 'Good', exact: true }).click();
      const saved = await until(async () => (await db.from('day_reviews').select('local_date, way_of_being_rating').eq('user_id', me).eq('local_date', thursday)).data?.[0]?.way_of_being_rating === 6, 10000);
      pass('just after midnight: the answer is saved on the day before', Boolean(saved));
      const none = (await db.from('day_reviews').select('id').eq('user_id', me).eq('local_date', friday)).data;
      pass('just after midnight: nothing is saved on the new day', none.length === 0);
      // With Thursday reviewed, 00:30 on Friday is still Thursday (the app's day): it opens Thursday's review again and
      // nothing starts on Friday (before 8 Dec it started Friday's). tests/app-day/home.mjs walks the rest.
      await db.from('day_reviews').update({ status: 'finished', finished_at: `${thursday}T23:50:00Z` }).eq('user_id', me).eq('local_date', thursday);
      await open(late.page, '/daily-review');
      pass('just after midnight, with the day before reviewed: still the day before\'s, nothing on the new day', (await late.page.locator('.ds-guide-name').textContent()).trim() === 'Daily review'
        && ((await db.from('day_reviews').select('id').eq('user_id', me).eq('local_date', friday)).data || []).length === 0);
      await shot(late.page, 'after-midnight');
    } catch (e) {
      pass('a review just after midnight', false, e.message);
    }
    await late.context.close();
    await db.from('day_reviews').delete().eq('user_id', me).in('local_date', [thursday, friday]);
    await db.from('day_plans').delete().eq('user_id', me).in('local_date', [thursday, friday]);
  }
}

await browser.close();
await cleanRun();
await db.from('day_reviews').delete().eq('user_id', me);
await db.from('day_plans').delete().eq('user_id', me);
seedForReal('--reset');

console.log(results.join('\n'));
console.log(`\n${results.length - failures} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
