// Cycle 37, helper "client" (NEXT.md 10 Dec 19:22 and 18:22). Invented people only. Browser: tests/c37/client.mjs.
//   B460  whether 197 has run is learnt with one read at sign-in (select planned_week_of, limit 0), never a write, so a
//         person with no to-dos keeps a later week's Quick add as "Week of Mon 14 Dec" with no day
//   B502  with the Strategy optional, Add a Strategy in place has no "Every to-do serves one of your Strategies…" line
//   B504  the guest's Get unstuck PDF is dated by the app's day on the guest's clock, heading and file name
//   B509  the Time audit closes saying where its to-do went ("Added to Fri 11 Dec."), "Saved." only when none was made
//   B508  a stacked Home has its cards in the page in the order they're drawn (Today, What needs you, Upcoming, Log today)
//   B479  the Monthly review's lines make no claim its research notes don't source
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ownTodoWhen } from '../../src/lib/performance/weekOf.js';
import { getUnstuckPdf } from '../../src/lib/pdf/docs/getUnstuck.js';
import { pdfName } from '../../src/lib/pdf/render.js';
import { setAppDayZone } from '../../src/lib/time/appDay.js';
import { commitCloseToast } from '../../src/lib/draft6Tools/commitTodo.js';
import { dayKeyWords } from '../../src/lib/time/words.js';
import { OPTIONS, TIPS, whyLines } from '../../src/lib/performance/checkin.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- B460
test('B460: 197 is learnt with a read at sign-in (no rows asked for), never a write', () => {
  const r = read('src/lib/performance/weekOfRead.js');
  assert.match(r, /supabase\.from\('todos'\)\.select\('planned_week_of'\)\.limit\(0\)/);
  assert.doesNotMatch(r, /\.(insert|update|upsert|delete)\(/, 'a read only');
  assert.match(r, /markColumns\(WEEK_OF_KEY\)/);
  const app = read('src/App.jsx');
  assert.match(app, /useEffect\(\(\) => \{ if \(user\?\.id && !ownPart\) learnWeekOf\(\); \}, \[user\?\.id, ownPart\]\);/);
  const add = read('src/pages/performance/sprintActions.js');
  assert.match(add, /const ready = weekStart && weekStart > today \? await weekOfKnownSoon\(\) : false;/);
  assert.match(add, /ownTodoWhen\(\{ weekStart, today, ready \}\)/);
});

test('B460: with 197 known, a later week keeps the week and no day; without it, the old safe day (nothing refused)', () => {
  assert.deepEqual(ownTodoWhen({ weekStart: '2026-12-14', today: '2026-12-10', ready: true }), { plannedOn: null, plannedWeekOf: '2026-12-14' });
  assert.deepEqual(ownTodoWhen({ weekStart: '2026-12-14', today: '2026-12-10', ready: false }), { plannedOn: '2026-12-14', plannedWeekOf: null });
  assert.deepEqual(ownTodoWhen({ weekStart: null, today: '2026-12-10', ready: true }), { plannedOn: '2026-12-10', plannedWeekOf: null });
  // The refusal a database before 197 gives the read (42703) is one app_errors expects, so nothing is recorded.
  assert.match(read('src/lib/appErrors/requests.js'), /'42703'/);
});

// ---------------------------------------------------------------- B502
test('B502: with the Strategy optional, Add a Strategy in place has no "Every to-do serves…" line', () => {
  const p = read('src/components/design/TodoPanels.jsx');
  assert.match(p, /<StrategyInPlace label=\{strategyOptional \? COMMIT_STRATEGY_OPTIONAL : 'Which Strategy does it serve\?'\} line=\{strategyOptional \? null : undefined\}/);
  const s = read('src/components/design/StrategyInPlace.jsx');
  assert.match(s, /\{line && <p className="ds-panel-note">\{line\}<\/p>\}/, 'line={null} draws no line');
  assert.match(s, /line = STRATEGY_IN_PLACE\.line/, 'undefined keeps the line where a Strategy is needed');
});

// ---------------------------------------------------------------- B504
test('B504: a guest at 03:40 Tokyo gets "Thu 10 Dec 2026" on the PDF and in its file name, the step on Fri 11 Dec', () => {
  // 03:40 on Fri 11 Dec in Tokyo is 18:40 on Thu 10 Dec in UTC: the app's day (04:00 to 03:59) is Thu 10 Dec.
  mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T18:40:00Z') });
  setAppDayZone('Asia/Tokyo');
  try {
    const plan = {
      goal: 'Open the Osaka office by April', cons: ['No lease signed yet'], opps: [''], opts: ['Take the serviced floor first'],
      acts: [{ id: 'a1', option: 0, text: 'Call the agent about the serviced floor', on: '2026-12-11', time: '', where: null, todoId: null, strategyId: null, placed: null }],
    };
    const spec = getUnstuckPdf({ plan, guest: true });
    assert.ok(spec.details.includes('Thu 10 Dec 2026'), JSON.stringify(spec.details));
    assert.ok(!JSON.stringify(spec).includes('Fri 11 Dec 2026'), 'never dated by the calendar day');
    const { fileName } = pdfName(spec, 'light');
    assert.match(fileName, /, 10 Dec 2026\.pdf$/);
    const steps = spec.sections.find((s) => s.title === 'Your next steps').blocks[0].items;
    assert.match(steps[0], /Fri 11 Dec/);
    assert.doesNotMatch(JSON.stringify(spec), /Tomorrow/);
    // After 04:00 Tokyo the app's day is Fri 11 Dec.
    mock.timers.setTime(Date.parse('2026-12-10T19:10:00Z'));
    assert.ok(getUnstuckPdf({ plan, guest: true }).details.includes('Fri 11 Dec 2026'));
    // A saved plan keeps its own date.
    assert.ok(getUnstuckPdf({ plan, guest: true, createdAt: '2026-12-01' }).details.includes('Tue 1 Dec 2026'));
  } finally {
    setAppDayZone(null);
    mock.timers.reset();
  }
});

// ---------------------------------------------------------------- B509
test('B509: the Time audit closes saying where its to-do went; "Saved." only when this visit made none', () => {
  const page = read('src/pages/StopDoingAudit.jsx');
  assert.match(page, /const added = commitCloseToast\(todoRef\.current, \{ startId: startTodo\.current, today, dayWords: \(k\) => dayKeyWords\(k, \{ year: true, today \}\) \}\);/);
  assert.match(page, /navigate\('\/time-audit\/summary', \{ state: \{ decisionId: savedId, toast: added \|\| 'Saved\.' \} \}\);/);
  assert.match(page, /startTodo\.current = cleanTodo\(formData\.commitTodo\)\?\.id \|\| null;/);
  const today = '2026-12-10';
  const dayWords = (k) => dayKeyWords(k, { year: true, today });
  assert.equal(commitCloseToast({ id: 't1', text: 'Drop the Friday status call', date: '2026-12-11', week: 2 }, { today, dayWords }), 'Added to Fri 11 Dec.');
  assert.equal(commitCloseToast({ id: 't1', text: 'Drop it', date: today }, { today, dayWords }), 'Added to today.');
  assert.equal(commitCloseToast({ id: 't1', text: 'Drop it', date: '2026-12-11' }, { startId: 't1', today, dayWords }), null, 'an edit of a saved audit\'s to-do');
  assert.equal(commitCloseToast({ id: null, add: false, text: '' }, { today, dayWords }), null);
});

// ---------------------------------------------------------------- B508
test('B508: a stacked Home has its cards in the page in the drawn order, the columns in theirs', () => {
  const home = read('src/pages/Home.jsx');
  assert.match(home, /const \[colsRef, stacked\] = useStackedCols\(\);/);
  const stackedOrder = home.match(/\{stacked \? \[([\s\S]*?)\] : \[([\s\S]*?)\]\}/);
  assert.ok(stackedOrder, 'two orders');
  const keys = (s) => [...s.matchAll(/key="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(keys(stackedOrder[1]), ['today', 'needs', 'upcoming', 'log']);
  assert.deepEqual(keys(stackedOrder[2]), ['log', 'today']);
  assert.match(home, /\{!stacked && needsCard\}\s*\{!stacked && upcomingCard\}/);
  // The same widths as home.css's B442 rules and blocks.css's container query.
  assert.match(home, /const STACK_VIEWPORT = 1024;/);
  assert.match(home, /const STACK_CONTAINER = 924;/);
  const css = read('src/pages/home.css');
  assert.match(css, /@container \(max-width: 923\.98px\)/);
  assert.match(css, /@media \(max-width: 1023px\)/);
});

// ---------------------------------------------------------------- B479
const CLAIMS = /fastest|quickest|most reliable|more than one|lifts? (your )?(mood|energy)|makes it easier|helps you|keeps (your|the|you)|sets your body clock|can keep sleep|stops them|affects|shape how/i;
test('B479: no line in the Monthly review claims what its research notes don\'t source', () => {
  const lines = [
    ...Object.values(TIPS).flat(),
    ...Object.values(OPTIONS).flat().map((o) => o.reason),
    ...['alcohol', 'mood', 'health'].flatMap((k) => whyLines(k, 'Alex')),
  ];
  for (const l of lines) assert.doesNotMatch(l, CLAIMS, l);
  assert.equal(OPTIONS.mood_energy[0].reason, 'Small, regular pleasures are worth planning in.');
  // What the register sources stays: the movement tip's 150 minutes (C21).
  assert.ok(TIPS.movement.includes('That gets you most of the way to 150 minutes.'));
});
