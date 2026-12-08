// Phase 3 step 1 checks in the running app: Daily plan (mock-up M5),
// signed in as the invented test client on the TEST database only (every
// other host and every email call is blocked).
//
//   node --import ./tests/scores/register.mjs tests/phase3/plan-my-day.mjs [folder for screenshots]
//
// The seed is built around one fixed day and every browser's clock starts
// on it (tests/phase2/fixed-day.mjs), so nothing depends on the day or time
// the test runs (TEST_TODAY and TEST_TIME pick another). Last night's
// Daily review is written as the client (its list and its note), and an
// earlier plan's way of being, so "recently" has something.
//
// A full play-through from the first screen to Finish at 1280px,
// 700px, 390px and 360px, in dark and light. Since Polish 1 (25 Nov) the
// tool is in focus mode (src/pages/performance/StepFrame.jsx on ToolFrame;
// example-pages-25nov.html "Tool: Plan my day"): × and "Step n of m" in
// the bar, the black main button (coral is for mistakes only), Finish on
// the summary, controls 40px on a laptop and 44px on a phone. On every
// screen: one main
// button, 44px tap areas, no sideways scroll, the writing rules and the
// eye. At 1280px dark, the saved rows are checked too: the day's row, its
// to-dos (one from last night's list, one added in the panel) and the top,
// its Strategies, the habit kept on the device; the to-dos then show on
// /performance-sprint and its score changes, matching src/lib/scores; a
// refresh mid-step restores the draft and the step; a set plan opens on
// its summary. The seed is put back on the real today at the end.
import { accountsText, TEST_HOST as TARGET_HOST } from '../target.mjs';
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createClient } from '@supabase/supabase-js';
import { FIXED_TODAY, seedFixed, seedForReal, fixClock, fixedLabel } from '../phase2/fixed-day.mjs';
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
const dayKey = (n) => {
  const [y, m, d] = today.split('-').map(Number);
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
const NIGHT = 'Call Evan before 09:00 about the referral';
const NOTE = 'Idea: a short workshop for the Harbour leadership team.';
const PANEL_TODO = 'Ring the Harbour team about the workshop';
await db.from('day_reviews').delete().eq('user_id', me);
await db.from('day_plans').delete().eq('user_id', me);
const reviewId = (await db.from('day_reviews').insert({
  user_id: me, local_date: dayKey(-1), status: 'finished', finished_at: `${dayKey(-1)}T20:30:00Z`, tomorrow: [NIGHT], on_my_mind: NOTE,
}).select('id').single()).data.id;
await db.from('day_plans').insert({ user_id: me, local_date: dayKey(-2), way_of_being: 'Calm under pressure', status: 'finished' });
const sprint = (await db.from('sprints').select('*').eq('user_id', me).eq('status', 'running').single()).data;

async function cleanToday() {
  await db.from('day_plans').delete().eq('user_id', me).eq('local_date', today);
  await db.from('todos').delete().eq('user_id', me).in('source', ['review_my_day', 'plan_my_day']);
  // Since 039 the habits chosen for the day are kept in day_plan_habits: last width's picks go too.
  await db.from('day_plan_habits').delete().eq('user_id', me).eq('local_date', today);
}

async function rowsNow() {
  const q = async (p) => (await p).data || [];
  const [objectives, strategies, links, sprintHabits, weekScores, recoveries, workingPatterns] = await Promise.all([
    q(db.from('outcome_objectives').select('id').eq('user_id', me).is('archived_at', null)),
    q(db.from('plan_strategies').select('id, name').eq('user_id', me).is('archived_at', null).order('sort_order')),
    q(db.from('strategy_objectives').select('strategy_id, objective_id').eq('user_id', me)),
    q(db.from('sprint_habits').select('id, sprint_id, habit_id, strategy_id, name, sort_order').eq('sprint_id', sprint.id).order('sort_order')),
    q(db.from('week_scores').select('sprint_id, sprint_week, week_end, score, eligible, final').eq('user_id', me)),
    q(db.from('recovery_periods').select('*').eq('user_id', me)),
    q(db.from('working_patterns').select('starts_on, days').eq('user_id', me)),
  ]);
  const ids = sprintHabits.map((h) => h.id);
  const [sprintSettings, logs, todos, todoMoves, wins, winLinks] = await Promise.all([
    q(db.from('sprint_habit_settings').select('*').in('sprint_habit_id', ids)),
    q(db.from('habit_logs').select('id, sprint_habit_id, local_date, value, to_confirm').in('sprint_habit_id', ids)),
    q(db.from('todos').select('*').eq('user_id', me).eq('sprint_id', sprint.id).is('deleted_at', null)),
    q(db.from('todo_moves').select('*').eq('user_id', me)),
    q(db.from('wins').select('*').eq('user_id', me).is('deleted_at', null)),
    q(db.from('win_strategies').select('win_id, strategy_id').eq('user_id', me)),
  ]);
  return { plan: { id: sprint.plan_id }, sprint, objectives, strategies, links, sprintHabits, weekScores, recoveries, workingPatterns, sprintSettings, logs, todos, todoMoves, wins, winLinks, debriefs: [], personSettings: { units: 'metric' } };
}
const scoreBefore = sprintPageView(await rowsNow(), { today }).soFar;

// ---------------------------------------------------------------- the browser
const browser = await chromium.launch();
const CORAL = ['rgb(255, 111, 92)', 'rgb(194, 65, 46)', 'rgb(224, 83, 63)', 'rgb(255, 138, 122)'];

async function signedIn({ width, mode }) {
  const phone = width < 769;
  const context = await browser.newContext({
    viewport: { width, height: phone ? 844 : 900 },
    hasTouch: phone,
    isMobile: phone,
    locale: 'en-GB',
    timezoneId: 'Europe/London',
    colorScheme: mode,
  });
  await fixClock(context);
  await context.addInitScript((m) => {
    try { localStorage.setItem('clarity-colour-mode', m); } catch { /* blocked */ }
  }, mode);
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (/resend\.com|sendgrid|mailgun|postmarkapp|smtp/i.test(url)) return route.abort();
    if (/supabase\.co/.test(url) && !url.includes(TEST_HOST)) return route.abort();
    if (/\/functions\/v1\//.test(url)) return route.abort();
    return route.fallback();
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pass(`no page errors (${width}px ${mode})`, false, e.message));
  await page.goto(`${APP}/auth/login`);
  await page.fill('input[type=email]', env.TEST_CLIENT_EMAIL);
  await page.fill('input[type=password]', env.TEST_CLIENT_PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL(/welcome/, { timeout: 30000 });
  return { context, page };
}

// The question's own words (the eye beside it is left out).
const heading = async (page) => page.locator('.ds-tool-q').first().evaluate((el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim());
const body = (page) => page.locator('.ds-tool-step-body');

// Next: tapped until the question changes (a tap in the first moment
// after a move is ignored on purpose, so it is tried again).
async function next(page) {
  const before = await heading(page);
  for (let i = 0; i < 6; i += 1) {
    await page.locator('.ds-tool-foot .ds-btn--primary').click();
    const moved = await until(async () => (await heading(page)) !== before, 1200);
    if (moved) return;
  }
  throw new Error(`Next didn't move on from "${before}"`);
}

async function openPlan(page, path = '/daily-plan') {
  await page.goto(`${APP}${path}`);
  await page.waitForSelector('.ds-tool-q', { timeout: 30000 });
}

// One screen: one main button (no coral but a mistake), 40px controls (44px on a phone), no sideways scroll, the writing rules, the eye.
async function checkScreen(page, tag, { eye = true, oneTap = false } = {}) {
  // Away from any button, and once any hover fade has settled.
  await page.mouse.move(1, 1);
  // The step slides in from the side: measure once it has arrived.
  await page.evaluate(() => Promise.race([
    Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))),
    new Promise((r) => { setTimeout(r, 3000); }),
  ]));
  const facts = await page.evaluate(() => {
    const root = document.querySelector('.ds-tool');
    const phone = window.innerWidth < 600;
    const shown = (el) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      if (el.closest('[aria-hidden="true"], .ds-seg-measure, [inert]')) return false;
      const s = getComputedStyle(el);
      return s.visibility !== 'hidden' && s.display !== 'none';
    };
    const all = [...root.querySelectorAll('*')].filter(shown);
    const coral = all.filter((el) => ['rgb(255, 111, 92)', 'rgb(194, 65, 46)', 'rgb(224, 83, 63)', 'rgb(255, 138, 122)'].includes(getComputedStyle(el).backgroundColor)).length;
    const mains = all.filter((el) => el.matches('.ds-btn--primary')).length;
    const coralText = all.filter((el) => el.matches('.ds-tool *') && !el.closest('button') && ['rgb(255, 111, 92)', 'rgb(194, 65, 46)'].includes(getComputedStyle(el).color) && el.textContent.trim()).map((el) => el.textContent.trim().slice(0, 30));
    const small = [...root.querySelectorAll('button, [role=radio], [role=checkbox], [role=switch], input, textarea')]
      .filter(shown)
      // A counter's minus and plus sit inside its 40px (44px) box: the box is the control (the reference's .count).
      .filter((el) => !el.closest('.ds-textbox-measure, .ds-count'))
      // Walk item 4: a card's add is the 32px square with an invisible 44 by 44 tap area (.ds-addsq), not a 40px control.
      .filter((el) => !el.matches('.ds-addsq, .ds-addsq *') && !el.querySelector('.ds-addsq'))
      .map((el) => {
        const r = el.getBoundingClientRect();
        // A button's tap area may be wider than its look (padding or ::before); measure the element, or its invisible
        // absolutely placed ::after where it draws one round itself ("Move to top" on a phone, Stage D; as calm-rules reads it).
        const after = getComputedStyle(el, '::after');
        const h = after.content !== 'none' && after.position === 'absolute' ? Math.max(r.height, parseFloat(after.height) || 0) : r.height;
        return { w: Math.round(r.width), h: Math.round(h), what: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 30) };
      })
      .filter((b) => b.h < (phone ? 44 : 40) - 0.5);
    const page = root.querySelector('.ds-tool-step-body');
    // Sentences only: labels without a full stop are allowed (26 Oct rule 9).
    const lines = [...page.querySelectorAll('.ds-tool-q, .ds-tool-hint, .day-sgh, .day-quiet p, .day-quiet-line, .ds-note p, .day-confirm p, .ds-panel-note')]
      .filter(shown).map((el) => el.textContent.trim());
    // What a person sees (screen-reader words such as "Who can see this:" left out).
    const copy = page.cloneNode(true);
    copy.querySelectorAll('.ds-sr, .ds-note-text, .ds-guide-summary-value, .ds-pick-name').forEach((el) => el.remove()); // and what people typed
    document.body.appendChild(copy);
    copy.style.position = 'absolute';
    copy.style.left = '-99999px';
    const text = copy.innerText;
    copy.remove();
    return {
      coral,
      mains,
      coralText,
      small,
      lines,
      text,
      sideways: document.documentElement.scrollWidth - window.innerWidth,
      scrollSideways: 0,
      // The eye alone (Tim, 5 Nov): its words are for screen readers and the pop-up.
      eye: [...root.querySelectorAll('.ds-who')].filter(shown).map((e) => (e.getAttribute('aria-label') || e.querySelector('[aria-label]')?.getAttribute('aria-label') || e.textContent).trim()),
    };
  });
  // A one-answer screen has no Next (Tim, 5 Nov), so no main button there. Nothing is coral (Polish 1: coral is for mistakes).
  pass(`${tag}: nothing coral`, facts.coral === 0, `${facts.coral}`);
  if (oneTap) pass(`${tag}: no main button on a one-answer screen`, facts.mains === 0, `${facts.mains}`);
  else pass(`${tag}: one main button`, facts.mains === 1, `${facts.mains}`);
  pass(`${tag}: nothing coral is a label or a figure`, facts.coralText.length === 0, facts.coralText.join(' | '));
  pass(`${tag}: controls 40px (44px on a phone)`, facts.small.length === 0, JSON.stringify(facts.small));
  pass(`${tag}: no sideways scroll`, facts.sideways <= 0 && facts.scrollSideways <= 0, `${facts.sideways} ${facts.scrollSideways}`);
  const text = facts.text.replace(/\d{1,2}:\d{2}/g, '');
  pass(`${tag}: no colons or brackets in its words`, !/[:()[\]]/.test(text), (text.match(/.{0,20}[:()[\]].{0,20}/) || [''])[0]);
  pass(`${tag}: no banned words`, !/\bmissed\b|\bfail(ed)?\b|\babout \d+ minutes?\b|\btap\b|\bclick\b|\bpurpose\b|…/i.test(facts.text), facts.text.slice(0, 80));
  // "This was your plan" is the summary's heading, as the review's "This was your day" (part 5, 10 Nov).
  const bad = facts.lines.filter((l) => !/[.?!]$/.test(l) && l !== 'This was your plan');
  pass(`${tag}: every sentence ends with a full stop or a question mark`, bad.length === 0, bad.join(' | '));
  if (eye) pass(`${tag}: the eye says Only you`, facts.eye.some((e) => /Only you/.test(e)), JSON.stringify(facts.eye));
}

const shot = async (page, name) => { if (out) await page.screenshot({ path: `${out}/${name}.png`, fullPage: false }); };

// The whole tool, first screen to Set my day.
async function playThrough(page, tag, { deep = false } = {}) {
  await openPlan(page);
  // 1. Sleep
  pass(`${tag}: opens on Sleep, with no time on the first screen (10 Nov)`, (await heading(page)) === 'How did you sleep last night?' && !/~\d+ minutes/.test(await page.locator('.ds-tool').innerText()));
  // The step frame (NEXT.md 8 Dec 00:00, item 3): the progress line, and the tool's name in the top row, no step count.
  pass(`${tag}: the progress line and the name, no step count`, await page.locator('.ds-tool-prog').isVisible() && (await page.locator('.ds-tool-name').innerText()).trim().toLowerCase() === 'daily plan' && !/step \d/i.test(await page.locator('.ds-tool-bar').innerText()));
  pass(`${tag}: How many hours? and How well?`, (await page.getByText('How many hours?', { exact: true }).count()) > 0 && (await page.getByText('How well?', { exact: true }).count()) > 0);
  await checkScreen(page, `${tag} sleep`);
  await shot(page, `${tag}-1-sleep`);
  // Empty, the counter shows the sleep target's middle (7 to 9 hours: 8), in half hours (Polish 1).
  pass(`${tag}: the empty counter shows the sleep target`, (await page.locator('.ds-count span').first().textContent()).trim() === '8');
  // Stage D, Q1 (question rule 9): nothing under the question, so no line about the target.
  pass(`${tag}: no line under the sleep question`, (await page.locator('.sf-note').count()) === 0 && !/sleep target is/i.test(await page.locator('.ds-tool').innerText()));
  await page.getByRole('button', { name: 'Half an hour more' }).click();
  pass(`${tag}: the first press adds half an hour to the target`, (await page.locator('.ds-count span').first().textContent()).trim() === '8½');
  // Sleep quality is the five words (Tim, 10 Nov): "Very good" saves the key 'good', as "Good" did.
  await page.getByRole('radio', { name: 'Very good', exact: true }).click();
  await next(page);

  // 2. Gratitude
  pass(`${tag}: Gratitude`, (await heading(page)) === 'What’s one thing you’re grateful for today?');
  await checkScreen(page, `${tag} gratitude`);
  await body(page).locator('textarea').first().fill('Breakfast with my daughter before school.');
  if (deep) {
    // A refresh mid-step: the step and the typing come back.
    await page.reload();
    await page.waitForSelector('.ds-tool-q', { timeout: 30000 });
    pass(`${tag}: a refresh mid-step stays on the step`, (await heading(page)) === 'What’s one thing you’re grateful for today?', await heading(page));
    const kept = await until(async () => (await body(page).locator('textarea').first().inputValue()) === 'Breakfast with my daughter before school.', 8000);
    pass(`${tag}: a refresh mid-step restores the draft`, Boolean(kept), await body(page).locator('textarea').first().inputValue());
  }
  await shot(page, `${tag}-2-gratitude`);
  await next(page);

  // 3. Be
  pass(`${tag}: Be`, (await heading(page)) === 'How do you want to be today?');
  // Stage E, decision 10: the recent ones sit behind a quiet link under the question, "Use a recent one", opening in place.
  pass(`${tag}: recent ways of being are hidden until asked`, (await page.getByRole('radio', { name: 'Calm under pressure' }).count()) === 0 && (await page.getByText('You’ve used these recently.').count()) === 0);
  const recentLink = page.getByRole('button', { name: 'Use a recent one' });
  pass(`${tag}: "Use a recent one" says it opens something in place`, (await recentLink.getAttribute('aria-expanded')) === 'false');
  await recentLink.click();
  pass(`${tag}: a way of being used recently is offered`, await page.getByRole('radio', { name: 'Calm under pressure' }).isVisible() && (await page.getByRole('button', { name: 'Hide the recent ones' }).getAttribute('aria-expanded')) === 'true');
  await checkScreen(page, `${tag} be`);
  // Stage D, Q1 (question rules 9 and 10): the suggestions are behind "See an example", all three at once.
  pass(`${tag}: no suggestions under the question until asked`, (await page.getByRole('radio', { name: 'Decisive' }).count()) === 0 && (await page.getByText('Try one of these.').count()) === 0);
  await page.getByRole('button', { name: 'See an example' }).click();
  pass(`${tag}: See an example shows the three suggestions together`, (await page.locator('.sf-example-text li').allInnerTexts()).join('|') === 'Curious, not defensive|Decisive|Patient', (await page.locator('.sf-example-text li').allInnerTexts()).join('|'));
  await body(page).locator('textarea').first().fill('Decisive');
  await next(page);

  // 4. Do
  pass(`${tag}: Do`, (await heading(page)) === 'What will you do today?');
  pass(`${tag}: last night's thing is first, carried over from Daily review`, ((await page.locator('.ds-answer--pick').first().textContent()) || '').includes(NIGHT) && ((await page.locator('.ds-answer--pick').first().textContent()) || '').includes('From your daily review'));
  pass(`${tag}: last night's note is a note, not a task`, (await page.locator('.ds-note').textContent()).includes(NOTE) && (await page.locator('.ds-note button, .ds-note [role=checkbox]').count()) === 0);
  await checkScreen(page, `${tag} do`);
  const pick = (name) => page.locator('.ds-answer--pick', { hasText: name }).first();
  await pick(NIGHT).click();
  await until(async () => (await page.locator('.ds-answer--pick[aria-pressed="true"]', { hasText: NIGHT }).count()) === 1, 10000);
  await pick('Draft the trustees’ mandate proposal').click();
  await pick('Training sessions').click();
  // No limit of three (Tim, 16 Nov): nothing greys out and there is no count or nudge.
  pass(`${tag}: three chosen, nothing greys out, no nudge or count`, (await page.locator('.ds-answer--pick[aria-pressed="true"]').count()) === 3 && !(await page.locator('.ds-answer--pick', { hasText: 'Investment notes' }).isDisabled())
    && (await page.locator('.ds-tool-hint, .ds-pick-count').count()) === 0);
  await shot(page, `${tag}-4-do`);
  // Add a to-do from Quick add (Stage E, decision 5): no "Which week?", and it joins today too (no limit).
  await page.getByRole('button', { name: 'Add a to-do' }).click(); // walk item 4: the card's add is named "Add a to-do"
  const panel = page.locator('#day-quick-add');
  pass(`${tag}: the add opens Quick add, not the side panel`, (await panel.locator('input.ds-qa-box').count()) === 1 && (await page.locator('.ds-slide-panel, [role=dialog][aria-label="Add to-do"]').count()) === 0);
  await panel.locator('input.ds-qa-box').fill(PANEL_TODO);
  pass(`${tag}: Quick add has no Which week`, (await panel.getByText('Which week?').count()) === 0);
  await panel.getByRole('button', { name: 'Add', exact: true }).click();
  const toast = await until(async () => (await page.getByText('Added to today and this week.').count()) > 0, 10000);
  pass(`${tag}: a to-do added with three chosen joins today as well`, Boolean(toast) && (await page.locator('.ds-answer--pick[aria-pressed="true"]').count()) === 4);
  // Stage D, Draft 11 (Tim's answer 5): no priority screen. The first chosen is the most
  // important, with a small grey "Most important"; "Move to top" on the others; no stars.
  const mostOn = async (name) => (await page.locator('.ds-pick-wrap, .ds-answer--pick', { hasText: name }).first().innerText()).includes('Most important');
  pass(`${tag}: the first chosen says Most important`, await mostOn(NIGHT) && (await page.getByText('Most important', { exact: true }).count()) === 1);
  pass(`${tag}: Move to top on each of the others`, (await page.getByRole('button', { name: /^Move “.*” to the top$/ }).count()) === 3);
  await page.getByRole('button', { name: 'Move “Draft the trustees’ mandate proposal” to the top' }).click();
  pass(`${tag}: Move to top makes it the most important, numbered 1`, Boolean(await until(async () => mostOn('Draft the trustees’ mandate proposal'), 4000))
    && ((await page.locator('.ds-answer--pick', { hasText: 'Draft the trustees’ mandate proposal' }).first().locator('.ds-pick-mark').innerText()).trim() === '1'));
  await checkScreen(page, `${tag} do, most important`);
  await next(page);

  // 5. Strategy (Stage D, Draft 11: their plan named)
  pass(`${tag}: Strategy`, (await heading(page)) === 'Which of your Strategies does today move forward?', await heading(page));
  await page.getByRole('button', { name: 'Strengthen client relationships' }).click();
  await page.getByRole('button', { name: 'Sharpen my investment research' }).click();
  pass(`${tag}: two Strategies at most`, await page.getByRole('button', { name: 'Prepare the fund launch' }).isDisabled());
  await checkScreen(page, `${tag} strategy`);
  await next(page);

  // 6. Risk, with the commit question under it on one screen (experience rule 48); the screen
  // as a whole can be skipped (Tim, Stage E, decision 3), and Next with a risk typed asks for its answer.
  pass(`${tag}: Risk`, (await heading(page)) === 'What’s most likely to knock today off course?', await heading(page));
  pass(`${tag}: the risk screen can be skipped as a whole`, (await page.getByRole('button', { name: 'Skip this step' }).count()) === 1);
  await checkScreen(page, `${tag} risk`);
  await body(page).locator('textarea').nth(0).fill('Back-to-back calls run over and the proposal slips.');
  pass(`${tag}: the commit quotes their answer`, (await page.getByText('If “Back-to-back calls run over and the proposal slips” happens, what will you do?', { exact: true }).count()) === 1);
  await page.locator('.ds-tool-foot .ds-btn--primary').click();
  pass(`${tag}: Next with no commit says what's missing and stays`, Boolean(await until(async () => (await page.getByText('Type what you’ll do to carry on.').count()) === 1, 4000))
    && (await heading(page)) === 'What’s most likely to knock today off course?');
  await body(page).locator('textarea').nth(1).fill('Block 11:00 to 12:00 and move the 11:30 call.');
  await next(page);

  // 8. The summary
  pass(`${tag}: the summary is headed "This was your plan" (10 Nov)`, (await heading(page)) === 'This was your plan', await heading(page));
  await checkScreen(page, `${tag} summary`, { eye: false });
  await shot(page, `${tag}-8-summary`);
  const summary = await page.locator('.ds-guide-summary').innerText();
  for (const words of ['8.5 hours, very good', 'Breakfast with my daughter before school.', 'Decisive', '1. Draft the trustees’ mandate proposal', NIGHT, 'Training sessions', 'Strengthen client relationships', 'If it happens, block 11:00 to 12:00']) {
    pass(`${tag}: the summary shows "${words}"`, summary.includes(words));
  }
  // The first to-do is numbered 1 with a small grey "Most important", as the Do step shows it (Draft 11; the Stage E
  // UI tester's polish 9), never the old box.
  pass(`${tag}: the first to-do reads "Most important", with no box`, (await page.locator('.ds-guide-summary .day-sum-most').count()) === 1 && (await page.locator('.ds-guide-summary .ds-important-mark').count()) === 0);
  if (deep) {
    const v = sprintPageView(await rowsNow(), { today });
    const shown = (await page.locator('.day-score .ds-stat-value').textContent()).trim();
    pass(`${tag}: the summary's score is the sprint's (src/lib/scores)`, shown === `${v.soFar.value}%`, `${shown} vs ${v.soFar.value}%`);
    const good = await page.locator('.day-score .ds-stat-value').evaluate((el) => el.classList.contains('ds-stat-value--good'));
    pass(`${tag}: the score is mint only at or above the standard`, good === v.soFar.good);
  }
  // Finish (Polish 1; it was Set my day): tapped until it goes (a tap in the first moment after a move is ignored on purpose).
  const gone = await until(async () => {
    if (/performance-sprint/.test(page.url())) return true;
    await page.getByRole('button', { name: 'Finish' }).click({ timeout: 2000 }).catch(() => null);
    return /performance-sprint/.test(page.url()) || page.waitForURL(/performance-sprint/, { timeout: 1500 }).then(() => true, () => false);
  }, 15000);
  if (!gone) throw new Error('Finish did not go back');
  const set = await until(async () => (await page.getByText('Your day is set, and your to-dos are in this week’s sprint.').count()) > 0, 8000);
  pass(`${tag}: Finish says so and goes back`, Boolean(set));
  const row = await until(async () => {
    const r = (await db.from('day_plans').select('*').eq('user_id', me).eq('local_date', today)).data?.[0];
    return r?.status === 'finished' ? r : null;
  });
  pass(`${tag}: the day is saved as set`, Boolean(row?.finished_at));
  return row;
}

const sizes = [[1280, 'dark'], [1280, 'light'], [700, 'dark'], [700, 'light'], [390, 'dark'], [390, 'light'], [360, 'dark'], [360, 'light']];
for (const [width, mode] of sizes) {
  await cleanToday();
  const tag = `${width}px ${mode}`;
  const deep = width === 1280 && mode === 'dark';
  const { context, page } = await signedIn({ width, mode });
  try {
    const row = await playThrough(page, tag, { deep });
    if (deep) {
      pass('saved: sleep, gratitude, way of being and risk', Number(row.sleep_hours) === 8.5 && row.sleep_quality === 'good' && row.grateful_for === 'Breakfast with my daughter before school.'
        && row.way_of_being === 'Decisive' && row.biggest_risk.startsWith('Back-to-back') && row.risk_response.startsWith('Block 11:00'), JSON.stringify(row));
      const todos = (await db.from('todos').select('*').eq('user_id', me).in('source', ['review_my_day', 'plan_my_day'])).data;
      const night = todos.find((t) => t.text === NIGHT);
      const added = todos.find((t) => t.text === PANEL_TODO);
      pass('last night\'s thing became a sprint to-do when chosen', night?.source === 'review_my_day' && night.source_id === reviewId && night.sprint_id === sprint.id && night.planned_week === 4, JSON.stringify(night));
      pass('the panel\'s to-do is in this week of the sprint, from this plan', added?.source === 'plan_my_day' && added.source_id === row.id && added.sprint_id === sprint.id && added.planned_week === 4, JSON.stringify(added));
      const dpt = (await db.from('day_plan_todos').select('todo_id, is_top').eq('day_plan_id', row.id)).data;
      const draft = (await db.from('todos').select('id').eq('user_id', me).eq('text', 'Draft the trustees’ mandate proposal')).data[0];
      pass('the day holds three to-dos, the panel’s included (the habit is kept with the day)', dpt.length === 3 && dpt.some((t) => t.todo_id === night?.id) && dpt.some((t) => t.todo_id === added?.id), JSON.stringify(dpt));
      pass('the highest priority is marked', dpt.filter((t) => t.is_top).length === 1 && dpt.find((t) => t.is_top).todo_id === draft.id, JSON.stringify(dpt));
      const dps = (await db.from('day_plan_strategies').select('strategy_id').eq('day_plan_id', row.id)).data;
      pass('two Strategies of the day', dps.length === 2);
      const kept = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('day-plan-local')).map((k) => localStorage.getItem(k)).join(''));
      pass('the habit chosen for the day is kept on the device', kept.includes('"habits":[') && !kept.includes('"habits":[]'), kept.slice(0, 120));

      // The sprint page: the to-dos show and its score moved, as src/lib/scores says.
      await page.waitForSelector('.ds-sdial-big--score', { timeout: 30000 });
      const list = await until(async () => {
        const t = await page.locator('.ds-todos').first().innerText();
        return t.includes(NIGHT) && t.includes(PANEL_TODO) ? t : null;
      }, 15000);
      pass('the sprint page lists the day\'s new to-dos', Boolean(list));
      const v = sprintPageView(await rowsNow(), { today });
      const centre = (await page.locator('.ds-sdial-big--score').textContent()).trim();
      pass('the sprint\'s score matches src/lib/scores', centre === `${v.soFar.value}%`, `${centre} vs ${v.soFar.value}%`);
      pass('an open to-do doesn\'t count until done (M5 so far)', v.soFar.value === scoreBefore.value, `${scoreBefore.value} then ${v.soFar.value}`);
      // Ticked on the sprint page, the day's to-do changes the score, as src/lib/scores says.
      await page.getByRole('checkbox', { name: NIGHT }).click();
      const ticked = await until(async () => (await db.from('todos').select('done_on').eq('id', night.id)).data?.[0]?.done_on === today, 10000);
      pass('ticked on the sprint page, the day\'s to-do is done today', Boolean(ticked));
      const after = sprintPageView(await rowsNow(), { today });
      const centre2 = await until(async () => {
        const t = (await page.locator('.ds-sdial-big--score').textContent()).trim();
        return t === `${after.soFar.value}%` ? t : null;
      }, 8000);
      pass('the sprint\'s score changed with the day\'s to-do, matching src/lib/scores', Boolean(centre2) && after.soFar.value !== scoreBefore.value, `${scoreBefore.value} then ${after.soFar.value}, page ${centre2}`);

      // A set plan opens on its summary, still changeable.
      await openPlan(page);
      pass('a set plan opens on its summary', (await heading(page)) === 'This was your plan', await heading(page));
      pass('its answers can still be changed', (await page.getByRole('button', { name: 'Edit gratitude' }).count()) === 1);
    }
  } catch (e) {
    pass(`${tag}: the play-through finished`, false, e.message);
    await shot(page, `${tag}-error`);
  }
  await context.close();
}

await browser.close();
await cleanToday();
await db.from('day_reviews').delete().eq('user_id', me);
await db.from('day_plans').delete().eq('user_id', me);
seedForReal('--reset');

console.log(results.join('\n'));
console.log(`\n${results.length - failures} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
