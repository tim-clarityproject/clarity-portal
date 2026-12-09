// Cycle 6, Build your plan (NEXT.md 8 Dec 04:25 answers 1 and 2, 08:35 answer 4; BUILD-LIST C5-1 to C5-3, B69).
// The pure parts and the wiring; the browser walk is tests/ipp/build-plan.mjs (PARTS=cycle6) and the persona walk.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  emptyObjective,
  impactChip,
  objectiveKindChip,
  objectiveQuickDates,
  strategySections,
  objectiveStripFigure,
} from '../../src/lib/performance/index.js';
import { m9LowerIsBetter, m9Progress, m9Objective } from '../../src/lib/scores/index.js';
import { STRATEGY_EXAMPLES } from '../../src/content/planBuilder.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

test('item 5: the date quick picks are four chips, End of this year left out in December', () => {
  assert.deepEqual(objectiveQuickDates('2026-06-15').map((p) => [p.label, p.value]), [
    ['In 3 months', '2026-09-15'], ['In 6 months', '2026-12-15'], ['End of this year', '2026-12-31'], ['End of next year', '2027-12-31'],
  ]);
  assert.deepEqual(objectiveQuickDates('2026-12-08').map((p) => p.label), ['In 3 months', 'In 6 months', 'End of next year']);
  assert.equal(objectiveQuickDates('2026-11-30')[0].value, '2027-02-28', 'the 30th becomes the month’s last day');
});

test('item 5: the calendar has a month-and-year jump, used by the date sheet', () => {
  const cal = read('src/components/design/Calendar.jsx');
  assert.match(cal, /export function CalendarGrid\(\{ value, min, max, onPick, focusRef, jump = false(, openOn = null)? \}\)/);
  assert.match(cal, /className="ds-cal-title-jump"/);
  assert.match(cal, /aria-label="Next year"/);
  assert.match(read('src/pages/performance/PlanListParts.jsx'), /<CalendarGrid [^>]*jump \/>/);
});

test('item 6: a kind chip on each Objective row, and "Below zero" is a chip', () => {
  assert.equal(objectiveKindChip({ kind: 'number' }), 'Number');
  assert.equal(objectiveKindChip({ kind: 'milestone' }), 'Milestone');
  assert.equal(objectiveKindChip({ kind: 'rating' }), 'Poor to Excellent');
  assert.equal(objectiveKindChip(emptyObjective('o')), 'Number');
  const b = read('src/pages/performance/PlanBuilder.jsx');
  assert.match(b, /setOpened\(\{ kind: 'kind', id: o\.id \}\)/);
  const row = read('src/components/design/LoggingRow.jsx');
  assert.match(row, />\s*Below zero\s*</);
  assert.match(row, /aria-pressed=\{below\}/);
  assert.doesNotMatch(row, /'Make it (below|above) zero'/);
});

test('item 6: the Mission box keeps its neutral placeholder; the "so that" shape only in See an example', () => {
  const content = read('src/content/planBuilder.js');
  assert.match(content, /mission: 'e\.g\. The difference you want your work to make'/);
  assert.doesNotMatch(read('src/pages/performance/PlanBuilder.jsx'), /placeholder=\{?['"`][^'"`]*so that/);
});

test('item 2: one Strategies screen, a section per Objective, a row filed under its section', () => {
  const draft = {
    objectives: [{ id: 'a', name: 'Cash' }, { id: 'b', name: ' ' }, { id: 'c', name: 'People' }],
    strategies: [{ id: 's1', name: 'Bill weekly', objectiveIds: ['a'] }, { id: 's2', name: 'Hire well', objectiveIds: ['c', 'a'] }, { id: 's3', name: '', objectiveIds: ['a'] }],
  };
  const sec = strategySections(draft);
  assert.deepEqual(sec.map((x) => [x.objective.id, x.strategies.map((s) => s.id)]), [['a', ['s1', 's2']], ['c', ['s2']]]);
  const b = read('src/pages/performance/PlanBuilder.jsx');
  assert.match(b, /onAdd=\{\(name\) => addStrategy\(o\?\.id \|\| null, name\)\}/);
  assert.doesNotMatch(b, /strategies-\$\{o\.id\}/, 'no step per objective any more');
  assert.deepEqual(Object.keys(STRATEGY_EXAMPLES).sort(), ['ceo', 'coach', 'leader']);
});

test('item 2: "How much impact?" is a chip, Medium to start, changed in a sheet', () => {
  assert.equal(impactChip(undefined), 'Medium impact');
  assert.equal(impactChip(3), 'High impact');
  assert.equal(impactChip(1), 'Low impact');
  assert.match(read('src/pages/performance/PlanBuilder.jsx'), /impactAsChip/);
  assert.match(read('src/components/design/HabitEditor.jsx'), /impactAsChip \? \(/);
});

test('item 1: "Your first sprint" is one screen of four rows with Edit, each a sheet', () => {
  const b = read('src/pages/performance/PlanBuilder.jsx');
  assert.match(b, /question: 'Does your first sprint look right\?'/);
  for (const key of ['days', 'length', 'start', 'standard']) assert.match(b, new RegExp(`step: ${key === 'standard' ? "fixedStandard != null \\? null : 'standard'" : `'${key}'`}`));
  assert.doesNotMatch(b, /question: 'Which days do you work\?'/);
  assert.doesNotMatch(b, /question: 'How long is your first Performance Sprint\?'/);
  assert.match(read('src/pages/performance/PlanListParts.jsx'), /export function FirstSprintSheet/);
});

test('item 3: the first step is always asked when building, with "Add a Strategy" in place when there are none', () => {
  const b = read('src/pages/performance/PlanBuilder.jsx');
  assert.match(b, /\.\.\.\(building && \(!guest \|\| rows\.strategies\.length\) \? \[firstStep\] : \[\]\)/);
  assert.match(b, /<StrategyInPlace/);
  assert.match(b, /FIRST_STRATEGY_NEEDED/);
  assert.match(b, /fromFirstStep: true/, 'a Strategy added there never pushes a habits step in behind the person');
  assert.match(read('src/pages/performance/CommitTodo.jsx'), /<TimePick label="Time" optional/, '"Time, if it has one" becomes "Time" (04:25)');
});

test('C5-1: the saving tip is on the Mission step, and Saved never shows over an unsaved Objective', () => {
  const b = read('src/pages/performance/PlanBuilder.jsx');
  const mission = b.slice(b.indexOf('const missionStep = {'), b.indexOf('const objectiveChips'));
  assert.match(mission, /tip: \{ key: 'performance-plan-saves', text: 'Everything saves as you go\.' \}/);
  const objectives = b.slice(b.indexOf('const objectivesStep = {'), b.indexOf('// One Strategies screen'));
  assert.doesNotMatch(objectives, /tip:/);
  assert.match(b, /saveState=\{unsavedObjective && shownState === 'saved' \? null : shownState\}/);
});

test('B69: lower is better from the figures; progress from the start; the words', () => {
  assert.equal(m9LowerIsBetter({ kind: 'number', start: 12, target: 4 }), true);
  assert.equal(m9LowerIsBetter({ kind: 'number', start: 4, target: 12, direction: 'down' }), false, 'the figures win over an old saved direction');
  assert.equal(m9LowerIsBetter({ kind: 'number', start: 5, target: 5, direction: 'down' }), true, 'equal figures: the saved direction');
  assert.equal(m9LowerIsBetter({ kind: 'rating', start: 7.5, target: 5 }), true);
  assert.equal(m9Progress(12, 4, 7), 62.5);
  assert.equal(m9Progress(52, 75, 52), 0, 'Margaret on day one');
  assert.equal(m9Progress(-5, 10, 0), (5 / 15) * 100);
  assert.equal(m9Progress(-2, -10, -6), 50);
  assert.equal(m9Progress(8, 0, 2), 75);
  assert.equal(m9Progress(12, 4, 3), 100, 'overshoot held at 100');
  assert.equal(m9Progress(10, 20, 25), 100);
  assert.equal(m9Progress(12, 4, 14), 0, 'worse than the start held at 0');
  assert.equal(m9Progress(5, 5, 5), 100);
  assert.equal(m9Progress(null, 40, 31), 77.5, 'no start: from zero, as before');
  const r = m9Objective({ kind: 'number', start: 12, target: 4, startOn: '2026-12-01', byWhen: '2027-06-01', figures: [{ on: '2026-12-08', value: 7 }] }, { asOf: '2026-12-08' });
  assert.equal(r.direction, 'down');
  assert.equal(r.progress, 62.5);
  assert.equal(objectiveStripFigure({ kind: 'number', start: 12, target: 4 }, 7, false), '7, aiming for 4 (started at 12)');
  assert.doesNotMatch(objectiveStripFigure({ kind: 'number', start: 12, target: 4 }, 7, false), / of /);
});

test('C5-3: Home draws the count dot with CSS, so the page text reads "What needs you, 2"', () => {
  const home = read('src/pages/Home.jsx');
  assert.match(home, /<span className="home-count-dot" aria-hidden="true" \/>/);
  assert.match(read('src/pages/home.css'), /content: "\\00a0·\\00a0" \/ "";/);
});
