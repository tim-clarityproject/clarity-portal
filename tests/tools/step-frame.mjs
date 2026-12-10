// The step frame on every guided tool (NEXT.md 8 Dec 00:00, items 3 and 6; 00:35, answer 6), done in the browser the
// way a person would (working rules 1, 5, 6, 8 and 13), at 1280 and 390, on the LOCAL STAND-IN only.
//
// Three test people (invented names; Tim's real situations), each with their own answers:
//   Sam Okafor     local-client             portfolio manager, finance, London; quick on a phone; upbeat. Sam's plan and
//                                           a running Performance Sprint (scripts/seed-test-plan.mjs --reset).
//   Jordan Reyes   local-org-client         head of sales, Dubuque (Iowa); a stressful week; one Strategy behind
//                                           (seed-test-plan.mjs --second --reset).
//   Elena Vasquez  polish-client-06         head coach at Harbour Rowing (the club funds her coaching); Sydney; English
//                                           her second language; no plan or sprint yet.
// Each walks the Daily plan, the Daily review, the weekly debrief, Get unstuck and the Health Check from the first screen
// to the last, answering every question, and presses Back at the top once on the way. On every screen:
//   - no step counter is drawn ("Step 6 of 11"), no Back at the foot, and never Next with a skip on a step that can be
//     left empty (the design check's tool-frame, tests/design/design-rules.mjs);
//   - from the second screen on, Back is the chevron at the top left beside the tool's name, and it goes back;
//   - the progress line (a progressbar with "n% done") never shows less after a move on, and is full on the last screen;
//   - no dead-end step: Elena, with no plan, never meets a step that only says "Build your plan, and they show here."
// At 390 each person also finishes the tool (Finish, Start my day and the like), so the job is done end to end.
// EXTRA=1 also walks every other guided tool once as Sam (item 6): the Emotional wash, After-action review, Prepare for a
// difficult conversation, Meeting planner, Pre-mortem, Pressure plan, Time audit, Give difficult feedback, Life balance
// review, Peak moments, Monthly review, Sleep wind down, Team performance check, Travel plan and the Journal.
//
//   LOCAL_SUPABASE_URL=http://127.0.0.1:54720 APP_URL=http://127.0.0.1:4727 node --import ./tests/scores/register.mjs tests/tools/step-frame.mjs
// SIZES=1280,390 (default both), PEOPLE=sam,jordan,elena, TOOLS=daily-plan,... (default the five), EXTRA=1. It seeds
// Sam's and Jordan's plans itself through scripts/seed-test-plan.mjs and writes to the stand-in: start it again from its
// snapshot to run it twice. Screens and a record of each walk (what each screen asked, its foot, its line) go to SHOTS
// (default ~/Downloads/clarity-phase-6a/cycle4-shots/step-frame). Prints names and counts only, never a token.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { designProblems } from '../design/design-rules.mjs';
import { standIn } from '../personas/lib/standin.mjs';

const API = process.env.LOCAL_SUPABASE_URL || 'http://127.0.0.1:54720';
const APP = (process.env.APP_URL || 'http://127.0.0.1:4727').replace(/\/$/, '');
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) { console.error('The local stand-in only.'); process.exit(2); }
const SHOTS = process.env.SHOTS || join(homedir(), 'Downloads/clarity-phase-6a/cycle4-shots/step-frame');
mkdirSync(SHOTS, { recursive: true });
const SIZES = (process.env.SIZES || '1280,390').split(',').map(Number);
const list = (v, d) => String(v || d).split(',').map((x) => x.trim()).filter(Boolean);

const PEOPLE = {
  sam: {
    name: 'Sam Okafor', email: 'local-client@example.com', seed: ['--reset'],
    words: ['Close the Q4 rebalancing note before the investment committee', 'A clear hour with the risk team', 'Calm and decisive', 'The committee pack runs late again', 'Block 7:30 to 9:00 for the pack and say no to the 8:00 call', 'Got the pack to Priya a day early', 'Ask Priya to review the liquidity section by Thursday'],
  },
  jordan: {
    name: 'Jordan Reyes', email: 'local-org-client@example.com', seed: ['--second', '--reset'],
    words: ['Hit the Midwest renewals number without burning the team out', 'My kids made breakfast without being asked', 'Patient with the team', 'Two reps out sick and the fund launch slipping', 'Move the pipeline review to Wednesday and cover Dana’s calls myself', 'Closed the Cedar Rapids renewal', 'Call the Des Moines account lead before Friday’s forecast'],
  },
  elena: {
    name: 'Elena Vasquez', email: 'polish-client-06@example.com', seed: null,
    words: ['Get the women’s eight ready for the state championships', 'A quiet row on the harbour at sunrise', 'Steady and kind', 'The club board wants the budget before selection', 'Send the board the budget on Monday and keep Tuesday for selection', 'The novice crew held their rate for the full piece', 'Book the ergo test for the eight next Saturday'],
  },
};
const FIVE = {
  'daily-plan': { name: 'Daily plan', path: '/daily-plan' },
  'daily-review': { name: 'Daily review', path: '/daily-review' },
  debrief: { name: 'Weekly performance debrief', path: '/performance-sprint/debrief', needsSprint: true },
  'get-unstuck': { name: 'Get unstuck', path: '/get-unstuck' },
  'health-check': { name: 'Strategic Alignment Health Check', path: '/strategic-alignment', start: 'Start a Health Check' },
};
const EXTRAS = {
  'emotional-wash': { name: 'Emotional wash', path: '/emotional-wash' },
  'after-action': { name: 'After-action review', path: '/after-action-review' },
  'prepare-conversation': { name: 'Prepare for a difficult conversation', path: '/prepare-for-a-difficult-conversation' },
  'meeting-planner': { name: 'Meeting planner', path: '/plan-meeting' },
  'pre-mortem': { name: 'Pre-mortem', path: '/pre-mortem' },
  'pressure-plan': { name: 'Pressure plan', path: '/pressure-plan' },
  'time-audit': { name: 'Time audit', path: '/time-audit' },
  'difficult-feedback': { name: 'Give difficult feedback', path: '/give-difficult-feedback' },
  'life-balance': { name: 'Life balance review', path: '/life-balance-review/check-in' },
  'peak-moments': { name: 'Peak moments', path: '/peak-moments', start: /^Add (my first|a) peak moment$/ },
  'monthly-review': { name: 'Monthly review', path: '/monthly-review' },
  // Its question, then the breathing and Sleep well (screens of its own, with no question or Back).
  'sleep-wind-down': { name: 'Sleep wind down', path: '/sleep-wind-down', endsOwn: true },
  'team-check': { name: 'Team performance check', path: '/team-performance-check' },
  'travel-plan': { name: 'Travel plan', path: '/travel-plan', start: 'Plan my trip', words: ['Singapore', 'London', 'Singapore'] },
  journal: { name: 'Journal', path: '/daily-journal' },
};
const toolsAsked = list(process.env.TOOLS, Object.keys(FIVE).join(','));
const peopleAsked = list(process.env.PEOPLE, 'sam,jordan,elena');

let pass = 0; let fail = 0;
const failures = [];
const check = (name, good, said = '') => { if (good) pass += 1; else { fail += 1; failures.push(name); console.log(`  FAIL ${name}${said ? `: ${String(said).slice(0, 300)}` : ''}`); } };
const sessionOf = async (email) => (await fetch(`${API}/__session?email=${encodeURIComponent(email)}`)).json();

// Sam's and Jordan's plans and running sprints, the app's own writes (scripts/seed-test-plan.mjs on the stand-in).
for (const key of peopleAsked) {
  const p = PEOPLE[key];
  if (!p?.seed) continue;
  execFileSync('node', ['--import', './tests/scores/register.mjs', 'scripts/seed-test-plan.mjs', ...p.seed], { stdio: 'pipe', env: { ...process.env, LOCAL_SUPABASE_URL: API } });
}

const browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
const errors = [];
async function pageAs(email, width) {
  const phone = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce', timezoneId: 'Europe/London' });
  const s = await sessionOf(email);
  await ctx.addInitScript(({ v }) => { try { if (!localStorage.getItem('clarity-portal-auth')) localStorage.setItem('clarity-portal-auth', v); } catch { /* none */ } }, { v: JSON.stringify(s) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  return { ctx, page };
}
const settle = (page, ms = 600) => page.waitForLoadState('networkidle').catch(() => {}).then(() => page.waitForTimeout(ms));

/** What the screen shows: its question, the top row, the foot, the line and the frame's problems. */
async function screen(page, phone) {
  const r = await page.evaluate(() => {
    const vis = (el) => { if (!el) return false; const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
    const q = [...document.querySelectorAll('.ds-guide-question, .ds-tool-q, h2.ds-q')].filter(vis).map((h) => h.innerText.replace(/\s+/g, ' ').trim())[0] || '';
    const bar = [...document.querySelectorAll('.ds-tool-bar')].find(vis);
    const back = bar ? [...bar.querySelectorAll('button[aria-label="Back"]')].find(vis) : null;
    const foot = [...document.querySelectorAll('.ds-tool-foot')].find(vis);
    const footWords = foot ? [...foot.querySelectorAll('button, a[href]')].filter(vis).map((b) => `${b.innerText.trim()}${b.dataset.skip ? ` [${b.dataset.skip}]` : ''}`) : [];
    const line = [...document.querySelectorAll('[role=progressbar]')].find(vis);
    return {
      q,
      name: bar ? (bar.querySelector('.ds-tool-name')?.innerText || '').trim() : '',
      back: Boolean(back),
      close: Boolean(bar && bar.querySelector('.ds-tool-x')),
      foot: footWords,
      line: line ? Number(line.getAttribute('aria-valuenow')) : null,
      lineSaid: line ? line.getAttribute('aria-valuetext') : null,
    };
  });
  const d = await page.evaluate(designProblems, { phone });
  r.frame = d.problems.filter((p) => p.startsWith('tool-frame'));
  return r;
}

/** Answers what the screen asks with the person's own words: boxes, one answer per group, the first to-do or answer. */
async function answer(page, words, n) {
  // The Emotional wash's "what will you do" (B378, cycle 31): Sam acts on a thought, so its commit makes a to-do.
  const act = page.locator('.ds-guide-page :is([role=radio], .ds-answer):visible', { hasText: 'I’ll act on it.' }).first();
  if (await act.count() && (await act.getAttribute('aria-checked').catch(() => null)) !== 'true' && (await act.getAttribute('aria-pressed').catch(() => null)) !== 'true') { await act.click().catch(() => {}); return; }
  const boxes = page.locator('.ds-tool textarea:visible, .ds-tool input[type=text]:visible:not(.ds-tp-box), .ds-tool input:not([type]):visible, .ds-guide textarea:visible, .ds-guide input[type=text]:visible:not(.ds-tp-box)');
  const count = await boxes.count();
  for (let k = 0; k < count; k += 1) {
    const b = boxes.nth(k);
    if ((await b.inputValue().catch(() => 'x')) || (await b.isDisabled().catch(() => true))) continue;
    await b.fill(words[(n + k) % words.length].slice(0, 60)).catch(() => {});
  }
  // When a flight leaves and lands (the Travel plan's own date-and-time boxes).
  const stamps = page.locator('input[type=datetime-local]:visible');
  for (let k = 0; k < await stamps.count(); k += 1) {
    if (await stamps.nth(k).inputValue().catch(() => 'x')) continue;
    // The flight home a week after the flight out (later screens are later flights).
    const at = new Date(Date.now() + (12 + 7 * Math.min(n, 6) + k) * 86400000);
    // London to Singapore: away at 09:30, landing at 07:30 the next morning, local time.
    await stamps.nth(k).fill(`${at.toISOString().slice(0, 10)}T${k ? '07:30' : '09:30'}`).catch(() => {});
  }
  // When a flight leaves and lands since B77 (cycle 5): each day from the one date picker (its time from the time
  // picker, below). The flight out 12 days ahead, landing the next day; later screens are later flights.
  const dayBoxes = page.locator('.ds-tool button.ds-date.ds-dd--empty:visible, .ds-guide button.ds-date.ds-dd--empty:visible');
  for (let k = 0; k < 4 && await dayBoxes.count(); k += 1) {
    const box = dayBoxes.first();
    if (!/^(Leaves|Lands|Day)\b/.test(await box.getAttribute('aria-label').catch(() => '') || await box.evaluate((b) => b.closest('.ds-choice')?.innerText || '').catch(() => ''))) break;
    await box.click().catch(() => {});
    await page.waitForTimeout(300);
    const on = new Date(Date.now() + (12 + 7 * Math.min(n, 6) + k) * 86400000);
    const num = String(on.getDate());
    for (let i = 0; i < 2; i += 1) {
      const day = page.getByRole('button', { name: new RegExp(`\\b${num}\\b.*${on.toLocaleString('en-GB', { month: 'long' })}|^${num}$`) }).first();
      if (await day.count()) { await day.click().catch(() => {}); break; }
      await page.getByRole('button', { name: /Next month/ }).first().click().catch(() => {});
    }
    await page.waitForTimeout(250);
  }
  // The people on a list (the Team performance check's "Who reports to you?"): two, each with a role.
  const addPerson = page.getByRole('button', { name: /^Add person$/ }).first();
  if (await addPerson.count() && !(await page.locator('.ds-tool, .ds-guide-page').first().innerText().catch(() => '')).includes('Priya')) {
    for (const [who, role] of [['Priya Nair', 'Head of risk'], ['Tom Ellery', 'Analyst']]) {
      // B386 (cycle 31): the first person's panel closing still counted as visible, so Tom's name went into it and
      // the second panel stayed open on "Type their name to carry on." (1280). One panel at a time, as a person sees it.
      await page.locator('[role=dialog]:visible').first().waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {});
      await addPerson.click().catch(() => {});
      const panel = page.locator('[role=dialog]:visible').filter({ has: page.getByRole('button', { name: 'Add this person' }) }).last();
      await panel.waitFor({ timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(350);
      const fields = panel.locator('input:visible, textarea:visible');
      if (await fields.count()) await fields.nth(0).fill(who).catch(() => {});
      if (await fields.count() > 1) await fields.nth(1).fill(role).catch(() => {});
      await panel.getByRole('button', { name: 'Add this person' }).click().catch(() => {});
      await page.locator('[role=dialog]:visible').first().waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(300);
    }
  }
  // On a phone a long answer opens in its writing view (rule 18's focus mode): Done brings the step back.
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    for (const b of document.querySelectorAll('button')) {
      if (b.innerText.trim() === 'Done' && !b.closest('.ds-tool-foot') && b.getBoundingClientRect().width > 0) b.click();
    }
  });
  // A place typed into a search: its first result, as a person picks it.
  await page.waitForTimeout(300);
  const option = page.locator('[role=option]:visible').first();
  if (await option.count()) await option.click().catch(() => {});
  const clock = page.locator('input[type=time]:visible, input.ds-tp-box:visible');
  for (let k = 0; k < await clock.count(); k += 1) {
    if (await clock.nth(k).inputValue().catch(() => 'x')) continue;
    // A flight away at 09:30, landing at 07:30 the next morning, local time (the Travel plan's time pickers since B77).
    await clock.nth(k).fill(k === 0 && (await clock.count()) > 1 ? '09:30' : '07:30').catch(() => {});
    await clock.nth(k).press('Enter').catch(() => {});
  }
  for (const sel of await page.locator('select:visible').all()) {
    const opts = await sel.locator('option').count();
    if (opts > 1 && !(await sel.inputValue().catch(() => 'x'))) await sel.selectOption({ index: Math.min(2, opts - 1) }).catch(() => {});
  }
  // A day to pick (the commit question's "When?"): ten days from now, in the one date picker.
  const when = page.getByRole('button', { name: /^(Pick a date|When|By when\?|Which day\?)/ }).first();
  if (await when.count() && /Pick a date/i.test(await when.innerText().catch(() => ''))) {
    await when.click().catch(() => {});
    await page.waitForTimeout(300);
    const on = new Date(Date.now() + 10 * 86400000);
    const num = String(on.getDate());
    for (let i = 0; i < 2; i += 1) {
      const day = page.getByRole('button', { name: new RegExp(`\\b${num}\\b.*${on.toLocaleString('en-GB', { month: 'long' })}|^${num}$`) }).first();
      if (await day.count()) { await day.click().catch(() => {}); break; }
      await page.getByRole('button', { name: /Next month/ }).first().click().catch(() => {});
    }
  }
  // The commit's Strategy (B162; B378, cycle 31, NEXT.md 9 Dec 22:22 rule 9 point 3): nothing is pre-filled and it is
  // optional, so the person leaves it on "Choose a Strategy" and every tool still walks on to its end with none.
  const groups = page.locator('[role=radiogroup]:visible');
  for (let g = 0; g < await groups.count(); g += 1) {
    const grp = groups.nth(g);
    if (await grp.locator('[aria-checked=true]').count()) continue;
    const radios = grp.getByRole('radio');
    const many = await radios.count();
    // A middle answer, as most people give ("7" out of 10, "Good").
    if (many) await radios.nth(Math.min(many - 1, Math.floor(many * 0.6))).click().catch(() => {});
  }
}

const NEXTISH = /^(Next|Save my edit)$/;
async function footButton(page, re) {
  const b = page.locator('.ds-tool-foot button:visible').filter({ hasText: re }).first();
  return (await b.count()) ? b : null;
}

/** One tool, start to finish, as one person at one size. Returns the record of screens. */
async function walk(person, key, tool, width, { finish }) {
  const phone = width < 600;
  const tag = `${key} ${person.name.split(' ')[0]} ${width}`;
  const { ctx, page } = await pageAs(person.email, width);
  const record = [];
  try {
    await page.goto(`${APP}${tool.path}`);
    await settle(page, 1500);
    if (tool.start) {
      const start = page.getByRole('button', { name: tool.start }).first();
      await start.waitFor({ timeout: 6000 }).catch(() => {});
      if (await start.count()) { await start.click(); await settle(page, 900); }
    }
    let s = await screen(page, phone);
    if (!s.q && !s.name) {
      // Not open to this person (no sprint yet for the debrief): said, not counted as the frame's fault.
      const words = (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 160);
      record.push({ q: '(the tool did not open)', said: words });
      console.log(`  ${tag}: the tool did not open (${words.slice(0, 80)})`);
      await page.screenshot({ path: join(SHOTS, `${key}-${person.name.split(' ')[0]}-${width}-closed.png`) });
      check(`${tag}: a tool that doesn't open needs a sprint, nothing else`, Boolean(tool.needsSprint), words);
      return record;
    }
    let shown = null; // the line after the last move on
    let backTried = false;
    let afterBack = false;
    let stuck = 0;
    let lastQ = '';
    for (let n = 0; n < 60; n += 1) {
      s = await screen(page, phone);
      // The tool has closed on its results (the inside Health Check's results are a page of their own): the walk's end,
      // reached from a full line.
      if (!s.q && !s.name) {
        record.push({ n, q: '(results)', line: null, after: (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 120) });
        await page.screenshot({ path: join(SHOTS, `${key}-${person.name.split(' ')[0]}-${width}-results.png`) });
        check(`${tag}: the last question's line was full before the results`, shown === 100, String(shown));
        break;
      }
      // A screen of the tool's own with no question (Sleep wind down's breathing): the questions are over.
      if (!s.q && s.name && tool.endsOwn) { record.push({ n, q: '(the tool\'s own screen)', name: s.name }); await page.screenshot({ path: join(SHOTS, `${key}-${person.name.split(' ')[0]}-${width}-own.png`) }); break; }
      record.push({ n, q: s.q, name: s.name, back: s.back, foot: s.foot, line: s.line, lineSaid: s.lineSaid, frame: s.frame });
      await page.screenshot({ path: join(SHOTS, `${key}-${person.name.split(' ')[0]}-${width}-${String(n).padStart(2, '0')}.png`) });
      check(`${tag} #${n}: the frame keeps the rules`, s.frame.length === 0, `${s.q}: ${s.frame.join('; ')}`);
      // No dead-end step (items 1 and 6): never a screen whose only answer is to go and do something elsewhere.
      check(`${tag} #${n}: never a step that only says to build a plan elsewhere`, !(await page.getByText('Build your plan, and they show here.').count()), s.q);
      check(`${tag} #${n}: the tool's name and × are in the top row`, s.name.length > 0 && s.close, JSON.stringify(s));
      if (s.line != null) check(`${tag} #${n}: screen readers hear how far along, never a step count`, /^\d+% done$/.test(s.lineSaid || ''), s.lineSaid);
      if (n > 0 && s.q && s.q !== record[0].q) check(`${tag} #${n}: Back is at the top left beside the name`, s.back, s.q);
      if (shown != null && s.line != null) check(`${tag} #${n}: the line never shows less after a move on`, s.line >= shown, `${shown} then ${s.line} at ${s.q}`);
      // B386 (cycle 31): the team check's line moves on with every Next, the first one after the list included (it held
      // 17, 17 once two people were added), and is full on its last screen (the Guided tool frame, 8 Dec 04:25 answer 13).
      if (key === 'team-check' && shown != null && s.line != null && !afterBack && record[record.length - 2]?.q !== s.q) check(`${tag} #${n}: the team check's line moves on`, s.line > shown, `${shown} then ${s.line} at ${s.q}`);
      afterBack = false;
      if (s.line != null) shown = s.line;
      // A one-screen tool (the Journal, the Time audit) has no line: nothing to go through.
      if (n === 0 && s.line == null && s.q && !(await footButton(page, NEXTISH))) {
        record.push({ oneScreen: true });
        check(`${tag}: a one-screen tool has no Back and no line`, !s.back);
        break;
      }
      const last = s.line === 100;
      // The last screen: full. The Health Check's last question is full too, and Next there opens the results.
      if (last && !(await footButton(page, NEXTISH)) && !(tool.start && !(await page.locator('.ds-tool-foot .ds-btn--primary:visible').count()))) {
        check(`${tag}: the last screen's line is full`, true);
        if (finish) {
          const done = page.locator('.ds-tool-foot .ds-btn--primary:visible').first();
          if (await done.count()) { const label = (await done.innerText()).trim(); await done.click().catch(() => {}); await settle(page, 1500); record.push({ finished: label, after: (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 120) }); }
          await page.screenshot({ path: join(SHOTS, `${key}-${person.name.split(' ')[0]}-${width}-finished.png`) });
        }
        break;
      }
      // Back once, from the second question: the first question comes back, then Next carries on.
      if (!backTried && n >= 1 && s.back && s.q !== record[0].q) {
        backTried = true;
        const before = s.q;
        // A tap inside 400ms of a move is ignored by design (the double-tap guard): a person reads the screen first.
        await page.waitForTimeout(500);
        await page.locator('.ds-tool-bar button[aria-label="Back"]:visible').first().click();
        await settle(page, 500);
        const was = await screen(page, phone);
        check(`${tag}: Back at the top goes back`, was.q !== before && was.q.length > 0, `${before} then ${was.q}`);
        // Back shows the earlier step's own share; the next move on starts from there.
        shown = was.line;
        afterBack = true;
        continue;
      }
      await answer(page, person.words, n);
      await page.waitForTimeout(350);
      // A one-tap answer has already moved the tool on: the next screen is recorded as it is.
      // B386 (cycle 31): a screen is its question and its line, since the Monthly review's Software screens all ask "How
      // often was this true?" (their statements differ): a one-tap answer that moved on was read as stuck.
      const here = (x) => `${x.q}|${x.line}`;
      if (here(await screen(page, phone)) !== here(s)) { lastQ = here(s); stuck = 0; continue; }
      const next = await footButton(page, NEXTISH);
      if (next) {
        await next.click().catch(() => {});
      } else {
        // A one-tap answer (no Next): the person's pick moves on by itself.
        const opts = page.locator('.ds-tool .ds-answer:visible, .ds-guide-page .ds-answer:visible, .ds-guide-page [role=radio]:visible[aria-checked=false]');
        const opt = opts.nth(Math.floor((await opts.count()) * 0.6));
        const first = page.locator('.ds-tool .ds-answer:visible, .ds-guide-page .ds-answer:visible').first();
        if (await opt.count()) await opt.click().catch(() => {});
        else if (await first.count()) await first.click().catch(() => {});
        else {
          const onward = page.locator('.ds-tool-foot .ds-btn--primary:visible, .ds-guide-foot-own button:visible').first();
          if (await onward.count()) await onward.click().catch(() => {});
        }
      }
      await settle(page, 450);
      const now = here(await screen(page, phone));
      if (now === lastQ && now === here(s)) stuck += 1; else stuck = 0;
      lastQ = here(s);
      if (stuck >= 2) {
        // Still blocked: a to-do to pick or a row to tick first.
        const pick = page.locator('.ds-tool [role=checkbox][aria-checked=false]:visible, .ds-guide-page [role=checkbox][aria-checked=false]:visible, .ds-tool .ds-answer[aria-pressed=false]:visible').first();
        if (await pick.count()) { await pick.click().catch(() => {}); stuck = 0; continue; }
        check(`${tag}: never stuck on a screen`, false, `${s.q} | foot ${s.foot.join(', ')} | ${(await page.locator('[role=alert]').allInnerTexts().catch(() => [])).join(' ')}`);
        break;
      }
    }
    const lines = record.filter((r) => r.line != null).map((r) => r.line);
    if (record.some((r) => r.oneScreen) || (tool.endsOwn && record.some((r) => /own screen/.test(r.q || '')))) return record;
    check(`${tag}: walked to the last screen`, lines[lines.length - 1] === 100, lines.join(','));
    check(`${tag}: the line reached 100 only on the last screen`, lines.indexOf(100) >= lines.length - 2, lines.join(','));
  } finally {
    writeFileSync(join(SHOTS, `${key}-${person.name.split(' ')[0]}-${width}.json`), JSON.stringify(record, null, 2));
    await ctx.close();
  }
  return record;
}

// The commit tools whose step-frame walk ends on a commit that makes its to-do before the summary (B378).
const NO_STRATEGY_COMMITS = list(process.env.NO_STRATEGY_COMMITS, 'emotional-wash,after-action,prepare-conversation,meeting-planner,pre-mortem,pressure-plan,monthly-review,team-check');
const db = standIn(API.replace(/\/$/, ''));
const noStrategyTodos = async (email) => Number((await db.sql(`select count(*)::int as n from public.todos t join public.profiles p on p.id = t.user_id where p.email = '${email.replace(/'/g, "''")}' and t.strategy_id is null and t.deleted_at is null`))[0]?.n || 0);

const summary = [];
try {
  for (const width of SIZES) {
    for (const who of peopleAsked) {
      const person = PEOPLE[who];
      for (const key of toolsAsked) {
        const tool = FIVE[key] || EXTRAS[key];
        if (!tool) continue;
        console.log(`${tool.name}: ${person.name} at ${width}`);
        const rec = await walk(tool.words ? { ...person, words: tool.words } : person, key, tool, width, { finish: width < 600 });
        summary.push({ tool: tool.name, person: person.name, width, screens: rec.filter((r) => r.q).length, finished: rec.find((r) => r.finished)?.finished || null });
      }
    }
    if (process.env.EXTRA === '1') {
      for (const [key, tool] of Object.entries(EXTRAS)) {
        console.log(`${tool.name}: Sam Okafor at ${width} (item 6)`);
        const before = NO_STRATEGY_COMMITS.includes(key) ? await noStrategyTodos(PEOPLE.sam.email) : null;
        const rec = await walk(tool.words ? { ...PEOPLE.sam, words: tool.words } : PEOPLE.sam, key, tool, width, { finish: false });
        // B378 (cycle 31): Sam leaves the commit's Strategy on "Choose a Strategy" (Sam has several), and the commit still
        // makes its to-do, with no Strategy.
        if (before != null) {
          await new Promise((r) => setTimeout(r, 1500));
          const after = await noStrategyTodos(PEOPLE.sam.email);
          check(`${key} Sam ${width}: the commit saved its to-do with no Strategy (B378)`, after > before, `${before} then ${after}`);
        }
        summary.push({ tool: tool.name, person: 'Sam Okafor', width, screens: rec.filter((r) => r.q).length, finished: null });
      }
    }
  }
} finally {
  await browser.close();
}
writeFileSync(join(SHOTS, `summary-${SIZES.join('-')}-${peopleAsked.join('-')}${process.env.EXTRA === '1' ? '-extra' : ''}.json`), JSON.stringify({ summary, failures }, null, 2));
check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\nstep-frame: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
