// Cycle 5, round 3 (helper r3-sweep-client): the sweep's client bugs of 8 Dec (sweep-slice0-cycle5.md).
//   B102 the plan builder never drops a named Outcome Objective silently: Next and Start wait, saying what's missing;
//   B91  a peak moment's review after is in What needs you, and a Past row opens it;
//   B92  the review's "When's your next chance to use that?" is a picked day (and time), kept as next_chance;
//   B100 Give difficult feedback's when is a picked day and time, with where as its own box;
//   B101 its script never says "Not answered", and its summary's day has no year this year;
//   B81  Away and cover's days are the date picker, never the browser's own date box;
//   B105 the travel plan's "Pick all that apply." only over a list;
//   B107 a sprint not started yet takes a to-do (week 1 first, any week, or the Backlog).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { emptyObjective, unfinishedObjectivesProblem, objectiveMissingLine } from '../../src/lib/performance/builder.js';
import { homeNeeds } from '../../src/lib/performance/homeCards.js';
import {
  NEXT_CHANCE_NEEDED, nextChanceParts, nextChanceText, reviewNeeds, reviewRows, homeCard,
} from '../../src/lib/peakMoments/model.js';
import {
  WHEN_NEEDED, emptyFeedback, feedbackForm, feedbackRows, scriptText, tidyFeedback, whenLine, whenMissing,
} from '../../src/lib/feedback/model.js';
import { feedbackPdf } from '../../src/lib/pdf/docs/feedback.js';
import { sprintPageView } from '../../src/lib/performance/sprintPage.js';

const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- B102

test('B102: an objective typed with no target or date stops the step and Start, naming what it needs', () => {
  const a = { ...emptyObjective('o1'), name: 'Win the regional league', kind: 'number' };
  const b = { ...emptyObjective('o2'), name: 'Launch the new ward rota', kind: 'milestone' };
  const line = unfinishedObjectivesProblem({ objectives: [a, b] });
  assert.equal(line, 'Add the figure now, a target and a date to “Win the regional league”, or remove it. One more objective needs finishing too.');
  assert.equal(unfinishedObjectivesProblem({ objectives: [b] }), 'Add a date to “Launch the new ward rota”, or remove it.');
});

test('B102: complete, empty and unnamed objectives never stop the plan', () => {
  const done = { ...emptyObjective('o1'), name: 'Excess return', kind: 'number', start: '-40', target: '200', date: '2027-06-30' };
  const blank = emptyObjective('o2');
  assert.equal(unfinishedObjectivesProblem({ objectives: [done, blank] }), null);
  assert.equal(unfinishedObjectivesProblem({ objectives: [] }), null);
  assert.equal(objectiveMissingLine(done), null);
});

test('B102: a rating out of range still needs its figures; three unfinished say "2 more"', () => {
  const r = { ...emptyObjective('o1'), name: 'Team trust', kind: 'rating', start: '14', target: '8', date: '2027-03-01' };
  assert.equal(unfinishedObjectivesProblem({ objectives: [r] }), 'Add the figure now to “Team trust”, or remove it.');
  const n = (id) => ({ ...emptyObjective(id), name: `Objective ${id}`, kind: 'milestone' });
  assert.match(unfinishedObjectivesProblem({ objectives: [n('a'), n('b'), n('c')] }), /2 more objectives need finishing too\.$/);
});

test('B102: the builder checks it on the Objectives step and on Ready', () => {
  const src = read('src/pages/performance/PlanBuilder.jsx');
  assert.equal((src.match(/check: \(\) => unfinishedObjectivesProblem\(draft\)/g) || []).length, 2);
});

// ---------------------------------------------------------------- B91

const hannahsMoment = { id: 'm1', name: 'Board pitch', kind: 'perform', area: 'work', startsOn: '2026-12-09', endsOn: '2026-12-09', repeat: null };

test('B91: a due review after is a What needs you row, unless it is already the one suggestion', () => {
  const rows = reviewNeeds([hannahsMoment], [], '2026-12-10');
  assert.deepEqual(rows, [{ key: 'peak-review:m1:2026-12-09', name: 'Review “Board pitch”', value: '~2 minutes', to: '/peak-moments/review/m1/2026-12-09' }]);
  const card = homeCard([hannahsMoment], [], '2026-12-10');
  assert.equal(card.key, 'review:m1:2026-12-09');
  assert.deepEqual(reviewNeeds([hannahsMoment], [], '2026-12-10', card.key), []);
  // Reviewed: nothing waits.
  assert.deepEqual(reviewNeeds([hannahsMoment], { 'm1:2026-12-09': { momentId: 'm1', occursOn: '2026-12-09', answer: 'yes' } }, '2026-12-10'), []);
});

test('B91: Home lists it beside a waiting first check-in', () => {
  const needs = homeNeeds({
    checkin: { first: true, action: { to: '/monthly-review/first' }, time: '~10 minutes' },
    peakReviews: reviewNeeds([hannahsMoment], [], '2026-12-10'),
    today: '2026-12-10',
    zone: 'America/Toronto',
  });
  assert.deepEqual(needs.map((n) => n.name), ['Your first check-in', 'Review “Board pitch”']);
  assert.equal(needs[1].to, '/peak-moments/review/m1/2026-12-09');
});

test('B91: a Past row opens its review; Home passes the suggestion’s key', () => {
  const page = read('src/pages/peakMoments/PeakMoments.jsx');
  assert.match(page, /navigate\(reviewPath\(o\), \{ state: \{ from: PATH \} \}\)/);
  const home = read('src/pages/Home.jsx');
  assert.match(home, /peakReviews: peakReviewNeeds\(peak\.moments, peak\.reviews, today, card\?\.peak \? card\.key : null\)/);
});

// ---------------------------------------------------------------- B92

test('B92: the next chance is a picked day, with a time if it has one', () => {
  assert.equal(nextChanceText('2027-01-14', '09:00'), '2027-01-14 09:00');
  assert.equal(nextChanceText('2027-01-14', ''), '2027-01-14');
  assert.equal(nextChanceText('', '09:00'), '');
  assert.deepEqual(nextChanceParts('2027-01-14 09:00'), { day: '2027-01-14', time: '09:00' });
  assert.deepEqual(nextChanceParts('2027-01-14'), { day: '2027-01-14', time: '' });
  assert.equal(nextChanceParts('At the next board meeting'), null, 'an answer typed before the pickers stays as written');
  assert.equal(NEXT_CHANCE_NEEDED, 'Pick the day of your next chance to carry on.');
});

test('B92: the review summary shows the picked day in words, an older answer as typed', () => {
  const words = (d, t) => `${d}${t ? ` at ${t}` : ''}`;
  const picked = reviewRows('perform', { answer: '', nextChance: '2027-01-14 09:00' }, [], { nextWords: words }).rows.find((r) => r.key === 'nextChance');
  assert.equal(picked.lines[0].text, '2027-01-14 at 09:00');
  const typed = reviewRows('perform', { answer: '', nextChance: 'Next quarter’s review' }, [], { nextWords: words }).rows.find((r) => r.key === 'nextChance');
  assert.equal(typed.lines[0].text, 'Next quarter’s review');
  const page = read('src/pages/peakMoments/PeakMoments.jsx');
  assert.doesNotMatch(page, /<TextBox ariaLabel=\{REVIEW_NEXT_CHANCE\}/, 'no typed box for the next chance');
});

// ---------------------------------------------------------------- B100 and B101

test('B100: when is a picked day and time, where its own words, kept in the form', () => {
  const f = { ...emptyFeedback(), whenOn: '2026-12-10', whenTime: '14:00', whenWhere: 'the small meeting room' };
  assert.equal(whenLine(f, '2026-12-08'), 'Thu 10 Dec, 14:00, the small meeting room');
  assert.equal(whenLine({ ...f, whenOn: '2027-01-05' }, '2026-12-08'), 'Tue 5 Jan 2027, 14:00, the small meeting room');
  assert.equal(whenLine({ whenWhere: 'Over coffee on Friday' }, '2026-12-08'), 'Over coffee on Friday', 'an older typed answer reads as typed');
  assert.equal(whenMissing(f), null);
  assert.equal(whenMissing({ ...f, whenOn: '' }), WHEN_NEEDED);
  assert.equal(WHEN_NEEDED, 'Pick the day to carry on.');
  const form = feedbackForm(f);
  assert.equal(form.whenOn, '2026-12-10');
  assert.equal(form.whenTime, '14:00');
  assert.equal(tidyFeedback({ whenOn: 'next week', whenTime: '25:00' }).whenOn, '');
  assert.equal(tidyFeedback({ whenTime: '14:00' }).whenTime, '', 'no time without a day');
  const row = feedbackRows(f, '2026-12-08').find((r) => r.key === 'when');
  assert.equal(row.lines[0].text, 'Thu 10 Dec, 14:00, the small meeting room');
  const pdf = feedbackPdf({ feedback: f, today: new Date('2026-12-08T09:00:00Z') });
  assert.ok(pdf.sections.find((s) => s.title === 'When and where').blocks[0].text.startsWith('Thu 10 Dec, 14:00'));
});

test('B100: the signed-in and guest screens pick the day and time', () => {
  // The guest's screen keeps the date picker; the signed-in one is the one commit-day control since cycle 29
  // (C28-COMMIT-DAY: Today, Tomorrow, Next Monday, Another day, and the optional Time).
  const guest = read('src/pages/guest/GuestFeedbackTool.jsx');
  // Since cycle 30 (item 7) the guest's day and time are the one commit-day control, as the signed-in tool's.
  assert.match(guest, /<CommitDay label=\{WHEN_LABELS\.day\}[^\n]*timeLabel=\{WHEN_LABELS\.time\}/);
  assert.match(read('src/pages/ToughConversationStep2Coaching.jsx'), /<CommitDay label=\{WHEN_LABELS\.day\}[^\n]*onTime=\{setWhenTime\} timeLabel=\{WHEN_LABELS\.time\}/);
});

test('B101: a skipped part never puts "Not answered" into the script', () => {
  assert.equal(scriptText({ observation: 'the reports came in late three times', impact: '', need: 'them on Fridays by noon' }),
    'I’ve noticed the reports came in late three times. So, what I need from you is them on Fridays by noon.');
  assert.equal(scriptText({}), '');
  const src = read('src/pages/ToughConversationSummary.jsx');
  assert.ok(!src.includes("|| 'Not answered'"), 'no filler words in the script');
  assert.doesNotMatch(src, /formatUkDate/, 'the summary label’s day has no year this year');
});

// ---------------------------------------------------------------- B81

test('B81: Away and cover take days from the date picker', () => {
  const src = read('src/pages/coach/Settings.jsx');
  assert.doesNotMatch(src, /type="date"/);
  assert.equal((src.match(/<DatePicker label="(First|Last) day"/g) || []).length, 4);
});

// ---------------------------------------------------------------- B105

test('B105: "Pick all that apply." shows only over a list to pick from', () => {
  const src = read('src/pages/travelPlan/TravelPlan.jsx');
  assert.match(src, /nudges: inTrip\.length > 0 \? \['Pick all that apply\.'\] : \[\]/);
});

// ---------------------------------------------------------------- B107

test('B107: a sprint not started yet offers every week (week 1 first, none "This week") and the Backlog', () => {
  const d = {
    sprint: { id: 'sp', number: 1, start_on: '2026-12-14', length_weeks: 4, standard: 85 },
    strategies: [{ id: 's1', name: 'Board rhythm' }],
    todos: [],
    backlogTodos: [],
    recoveries: [],
  };
  const v = sprintPageView(d, { today: '2026-12-08' });
  assert.equal(v.state, 'future');
  assert.equal(v.addWeek, 1);
  assert.deepEqual(v.weekOptions.map((o) => o.value), [1, 2, 3, 4, 'backlog']);
  assert.ok(v.weekOptions[0].label.startsWith('Week 1, '));
  assert.ok(!v.weekOptions.some((o) => /This week/.test(o.label)));
  const home = read('src/pages/Home.jsx');
  assert.match(home, /const canAdd = running \|\| view\?\.state === 'future';/);
  assert.match(home, /add=\{canAdd \?/);
  const page = read('src/pages/performance/PerformanceSprint.jsx');
  assert.match(page, /weeks=\{view\.weekOptions\}\n\s+onAdd=\{addTodo\}/);
});
