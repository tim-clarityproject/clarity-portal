// Cycle 38, helper "client" (NEXT.md 10 Dec 22:22 answers 2 to 4; BUILD-LIST.md B507, B517, B518, B521, B522). Invented
// people only. Browser: tests/c38/client.mjs (suite c38-client).
//   B507  no "Log today" card on Home until the sprint has a habit (as B499); the Emotional wash's "Add a Strategy" in
//         place is labelled "(optional)", as CommitStrategyPick is
//   B517  with nothing logged, the debrief's Finish toast is "Week 2 debriefed." and Sprint details says "Your score starts
//         with your first log.", never a bare 0%
//   B518  the month picker's today is the app's day on the saved zone (04:00 to 03:59), the coach portal's on its own zone
//   B521  every PDF with no saved day is dated by the app's day, never the device's calendar day
//   B522  the Dashboard's span switch on a laptop never wraps a word (measured in the browser check)
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { showsLogToday } from '../../src/lib/performance/home.js';
import { finishToast } from '../../src/lib/performance/debrief.js';
import { sprintPageView } from '../../src/lib/performance/index.js';
import { FIRST_LOG_LINE } from '../../src/lib/performance/words.js';
import { setAppDayZone } from '../../src/lib/time/appDay.js';
import { setShownZone } from '../../src/lib/time/shownZone.js';
import { todayKey } from '../../src/components/design/dates.js';
import { feedbackPdf } from '../../src/lib/pdf/docs/feedback.js';
import { prepareConversationPdf } from '../../src/lib/pdf/docs/prepareConversation.js';
import { performancePlanPdf } from '../../src/lib/pdf/docs/performancePlan.js';
import { emotionalWashPdf } from '../../src/lib/pdf/docs/emotionalWash.js';
import { teamCheckPdf } from '../../src/lib/pdf/docs/teamCheck.js';
import { meetingEndTime } from '../../src/lib/pdf/docs/meetingPlan.js';
import { lastMonth } from '../../src/lib/teamCheck/model.js';
import { pdfName } from '../../src/lib/pdf/render.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- B507
test('B507: Home draws Log today only while a running sprint has a habit, never in Recovery', () => {
  assert.equal(showsLogToday({ state: 'running', habits: [] }, 'running'), false, 'no habits, no card');
  assert.equal(showsLogToday({ state: 'running', habits: [{ id: 'h1' }] }, 'running'), true);
  assert.equal(showsLogToday({ state: 'running', habits: [{ id: 'h1' }] }, 'recovery'), false);
  assert.equal(showsLogToday({ state: 'future', habits: [{ id: 'h1' }] }, 'new'), false);
  assert.equal(showsLogToday(null, 'new'), false);
  const home = read('src/pages/Home.jsx');
  assert.match(home, /const logCard = showsLogToday\(view, person\) \? \(/);
  assert.doesNotMatch(home, /This sprint has no habits to log\.<\/Empty>/, 'the empty card is gone');
  assert.match(home, /const logShown = showsLogToday\(view, person\);/);
});

test('B507: the Emotional wash\'s Add a Strategy in place says "(optional)", as CommitStrategyPick', () => {
  const wash = read('src/pages/emotionalWash/EmotionalWashTool.jsx');
  assert.match(wash, /<StrategyInPlace label=\{COMMIT_STRATEGY_OPTIONAL\} line=\{null\} onAdd=\{todo\.addStrategy\}/);
  assert.match(read('src/pages/toolFocus/CommitStrategyPick.jsx'), /label=\{none \? COMMIT_STRATEGY_OPTIONAL : COMMIT_STRATEGY\}/);
});

// ---------------------------------------------------------------- B517
test('B517: the debrief\'s Finish toast never says "at 0%"', () => {
  assert.equal(finishToast({ week: 2, score: { value: 0, good: false } }, false), 'Week 2 debriefed.');
  assert.equal(finishToast({ week: 2, score: { value: 0 }, coach: 'Alex' }, true), 'Week 2 debriefed. Shared with Alex.');
  assert.equal(finishToast({ week: 2, score: null }, false), 'Week 2 debriefed.');
  assert.equal(finishToast({ week: 3, score: { value: 82, good: false } }, false), 'Week 3 debriefed at 82%.');
});

// A two-week sprint from Mon 5 Oct 2026 with one habit, seen on Wed 14 Oct (week 1 finished).
function sprintData(logs) {
  return {
    plan: { id: 'p' },
    sprint: { id: 'sp', number: 1, status: 'running', start_on: '2026-10-05', length_weeks: 2, standard: 85, label: null },
    objectives: [{ id: 'o1' }],
    strategies: [{ id: 's1', name: 'Protect time for deep work' }],
    links: [{ strategy_id: 's1', objective_id: 'o1' }],
    workingPatterns: [], recoveries: [], personSettings: { units: 'metric' }, weekScores: [], debriefs: [],
    sprintHabits: [{ id: 'walk', strategy_id: 's1', name: 'Walk at lunch' }],
    sprintSettings: [{ id: 'a', sprint_habit_id: 'walk', from_week: 1, unit: null, target: 3, target_per: 'week', limit_value: null, limit_per: null, direction: null, top_number: null, measure: 'count', impact: 3 }],
    logs, todos: [], todoMoves: [], wins: [], winLinks: [],
  };
}
test('B517: Sprint details says "Your score starts with your first log." with nothing logged, never "0%"', () => {
  const none = sprintPageView(sprintData([]), { today: '2026-10-14' });
  assert.equal(none.weeks[0].score, 0);
  assert.equal(none.average.value, null);
  assert.equal(none.average.note, FIRST_LOG_LINE);
  // With a log the figure is back.
  const one = sprintPageView(sprintData([{ id: 'l1', sprint_habit_id: 'walk', local_date: '2026-10-06', value: 1, to_confirm: false }]), { today: '2026-10-14' });
  assert.match(one.average.value, /^\d+%$/);
  assert.equal(one.average.note, 'Week 1.');
  // Before a week is finished: the older line.
  assert.equal(sprintPageView(sprintData([]), { today: '2026-10-07' }).average.note, 'Your average appears after your first week.');
  assert.match(read('src/pages/performance/PerformanceSprint.jsx'), /\{view\.average\.value \? <span className="sprint-figure">\{view\.average\.value\}<\/span> : null\}/);
});

// ---------------------------------------------------------------- B518
test('B518: the month picker\'s today is the app\'s day on the saved zone, at 02:30 London and on a Hobart device', () => {
  try {
    // 02:30 London on Fri 11 Dec: the app's day is still Thu 10.
    mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-11T02:30:00Z') });
    setAppDayZone('Europe/London');
    assert.equal(todayKey(), '2026-12-10');
    // A London account on a Hobart device (13:30 there, Fri 11): the saved zone wins, Thu 10.
    assert.equal(todayKey(), '2026-12-10');
    // 04:10 London: Fri 11.
    mock.timers.setTime(Date.parse('2026-12-11T04:10:00Z'));
    assert.equal(todayKey(), '2026-12-11');
    // Another zone: a Chicago account at 02:30 Chicago on Fri 11 (08:30 UTC) is still Thu 10.
    setAppDayZone('America/Chicago');
    mock.timers.setTime(Date.parse('2026-12-11T08:30:00Z'));
    assert.equal(todayKey(), '2026-12-10');
    // The coach portal keeps its own zone's calendar day (time-zones rule 12): 02:30 London is Fri 11 there.
    setShownZone('Europe/London');
    mock.timers.setTime(Date.parse('2026-12-11T02:30:00Z'));
    assert.equal(todayKey(), '2026-12-11');
  } finally {
    setShownZone(null);
    setAppDayZone(null);
    mock.timers.reset();
  }
  const cal = read('src/components/design/Calendar.jsx');
  assert.match(cal, /const today = todayKey\(\);/);
  assert.match(cal, /aria-label=\{`\$\{fullDateLabel\(key\)\}\$\{key === today \? ', today' : ''\}`\}/);
  assert.match(read('src/components/design/dates.js'), /export const todayKey = \(\) => \(shownZoneIsSet\(\) \? todayIn\(\) : getAppDay\(\)\);/);
});

// ---------------------------------------------------------------- B521
test('B521: every PDF with no saved day is dated by the app\'s day (03:40 Tokyo on Fri 11 is Thu 10), heading and file name', () => {
  mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T18:40:00Z') });
  setAppDayZone('Asia/Tokyo');
  try {
    const specs = {
      feedback: feedbackPdf({ feedback: { who: 'Noor', what: 'The Thursday handover ran late again' } }),
      prepare: prepareConversationPdf({ plan: { who: 'Noor', outcome: 'Agree the handover time' } }),
      plan: performancePlanPdf({ rows: { plan: { mission: 'Lead a calm, safe ward' }, objectives: [{ name: 'Fewer late handovers' }] } }),
      wash: emotionalWashPdf({ wash: { thoughts: [{ id: 't1', text: 'I always let the team down' }] } }),
      team: teamCheckPdf({ check: { people: [{ id: 'p1', name: 'Noor Haddad', a: 4, u: 3 }] } }),
    };
    for (const [name, spec] of Object.entries(specs)) {
      const all = JSON.stringify(spec);
      assert.ok(all.includes('Thu 10 Dec 2026'), `${name}: ${JSON.stringify(spec.details)}`);
      assert.ok(!all.includes('Fri 11 Dec 2026'), `${name} is never dated by the calendar day`);
      assert.match(pdfName(spec, 'light').fileName, /, 10 Dec 2026\.pdf$/, name);
    }
    // After 04:00 Tokyo the app's day is Fri 11.
    mock.timers.setTime(Date.parse('2026-12-10T19:10:00Z'));
    assert.ok(JSON.stringify(feedbackPdf({ feedback: { who: 'Noor' } })).includes('Fri 11 Dec 2026'));
    // A saved day stays its own.
    assert.ok(JSON.stringify(emotionalWashPdf({ wash: { thoughts: [] }, createdAt: '2026-12-01' })).includes('Tue 1 Dec 2026'));
  } finally {
    setAppDayZone(null);
    mock.timers.reset();
  }
  // No PDF falls back to the device's date any more (sample.js is the design gallery's).
  for (const f of ['feedback', 'prepareConversation', 'performancePlan', 'emotionalWash', 'teamCheck', 'meetingPlan', 'getUnstuck']) {
    assert.doesNotMatch(read(`src/lib/pdf/docs/${f}.js`), /new Date\(\)/, f);
  }
});

test('B521: the meeting\'s end time is clock arithmetic, round midnight too, and the team check reads a day key\'s year', () => {
  assert.equal(meetingEndTime('09:30', [{ length: '20' }, { length: '25' }]), '10:15');
  assert.equal(meetingEndTime('23:30', [{ length: '45' }]), '00:15');
  assert.equal(meetingEndTime('', [{ length: '45' }]), '');
  assert.equal(lastMonth({ at: '2026-10-14T10:00:00Z' }, '2026-12-10'), 'October');
  assert.equal(lastMonth({ at: '2025-10-14T10:00:00Z' }, '2026-01-01'), 'October 2025');
  assert.equal(lastMonth({ at: '2026-10-14T10:00:00Z' }, '2027-01-01'), 'October 2026');
});

// ---------------------------------------------------------------- B522
test('B522: the Dashboard\'s span switch is one row of four equal boxes, or one per line, never three and one', () => {
  const dash = read('src/pages/performance/Dashboard.jsx');
  assert.match(dash, /function LaptopSpan\(\{ span, setSpan \}\)/);
  assert.match(dash, /setRows\(Math\.ceil\(widest\) \* parts\.length \+ gap \* \(parts\.length - 1\) > list\.clientWidth \+ 0\.5\);/);
  assert.match(dash, /className=\{`dash-span\$\{rows \? ' dash-span--rows' : ''\}`\}/);
  const css = read('src/pages/performance/dashboardCards.css');
  assert.match(css, /\.ui-root \.dash-page \.dash-span \.ds-choices \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); max-width: none; \}/);
  assert.match(css, /\.ui-root \.dash-page \.dash-span--rows \.ds-choices \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  // Box words never wrap (blocks.css), so a box too narrow would cut them: the measure keeps that from happening.
  assert.match(read('src/components/design/blocks.css'), /\.ui-root \.ds-choices \.ds-answer\.ds-answer--box \{[^}]*white-space: nowrap;/);
});
