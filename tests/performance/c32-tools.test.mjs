// Cycle 32 (tools): the lasting checks for the client-tool items of NEXT.md 10 Dec 02:22 and 00:22.
//   B378 follow-ons (02:22 answer 6): (a) "Which Strategy does it serve? (optional)"; (b) a step with no Strategy says
//     "It’s on your list for Sat 12 Dec."; (c) optional in Quick add (Home, the Daily plan) and ToolTodoPanel, nothing
//     pre-picked, no "Choose a Strategy to carry on."; (d) one Strategy still shows the choice; (e) the held plan
//     screens stay as they are.
//   B395: the After-action review's Time is picked, never typed.
//   00:22 answer 7: Get unstuck's step starts empty (the option's words above it); "On Thu 10 Dec at 09:30." and
//     "By Thu 10 Dec.".
//   00:22 answer 6: straight-in saves are titled by the tool, the objective under it; "For Ava Lindqvist." with ×, no
//     "Anyone"; the Health Check's "One small next step" (kept, filed on claim by 191, in the PDF unsaved).
//   B375 (02:22 answer 12): a failed rate says "The pound figure isn’t available right now."
// The browser checks are tests/tools/c32-tools.mjs. Run with npm run test:performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMMIT_STRATEGY, COMMIT_STRATEGY_OPTIONAL, ownDayLine, stepWhenLine } from '../../src/lib/performance/commitQuestions.js';
import { commitStrategyOf } from '../../src/lib/draft6Tools/commitTodo.js';
import { NEXT_STEP_LABEL, cleanNextStep, nextStepWhen } from '../../src/lib/guest/hcNextStep.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const { summaryRows: washRows, tidyWash, withTodo } = await import('../../src/lib/emotionalWash/model.js');
const { healthCheckPdf } = await import('../../src/lib/pdf/docs/healthCheck.js');

test('B378 (a): the optional Strategy question says so, as Time is; the held screens keep the plain question', () => {
  assert.equal(COMMIT_STRATEGY_OPTIONAL, 'Which Strategy does it serve? (optional)');
  assert.equal(COMMIT_STRATEGY, 'Which Strategy does it serve?');
  for (const f of ['src/pages/toolFocus/CommitStrategyPick.jsx', 'src/pages/wheelOfLife/WheelCheckIn.jsx', 'src/pages/emotionalWash/EmotionalWashTool.jsx',
    'src/pages/Home.jsx', 'src/pages/performance/PlanMyDay.jsx', 'src/components/design/TodoPanels.jsx', 'src/pages/toolFocus/CommitStrategyPick.jsx']) {
    assert.match(src(f), /COMMIT_STRATEGY_OPTIONAL/, `${f} marks the Strategy optional`);
  }
  // (e) Build your plan and Start a sprint pass no `none`, so they keep their own question. The weekly debrief's commit
  // is optional since B434 (cycle 33; NEXT.md 10 Dec 06:22 answer 6: only its pre-pick changes): tests/performance/c33-day.
  assert.match(src('src/pages/performance/WeeklyDebrief.jsx').slice(src('src/pages/performance/WeeklyDebrief.jsx').indexOf('<CommitTodo')), /^[\s\S]*?\bnone\b/, 'the weekly debrief is optional (B434)');
  for (const f of ['src/pages/performance/PlanBuilder.jsx', 'src/pages/performance/SprintStart.jsx']) {
    const s = src(f);
    const at = s.indexOf('<CommitTodo');
    assert.ok(at > 0, f);
    assert.doesNotMatch(s.slice(at, s.indexOf('/>', at)), /\bnone\b/, `${f} is held as it is`);
  }
  assert.match(src('src/pages/performance/CheckIn.jsx').slice(src('src/pages/performance/CheckIn.jsx').indexOf('<CommitTodo')), /^[\s\S]*?\bnone\b/, 'the Monthly review is optional');
  assert.match(src('src/pages/performance/CommitTodo.jsx'), /<CommitStrategyPick none=\{none\}/, 'CommitTodo hands `none` on');
});

test('B378 (b): a step with no Strategy names its own day’s list, once', () => {
  assert.equal(ownDayLine('2026-12-12', () => 'Sat 12 Dec'), 'It’s on your list for Sat 12 Dec.');
  assert.equal(ownDayLine('2026-12-12', () => 'Sat 12 Dec', '09:30'), 'It’s on your list for Sat 12 Dec at 09:30.');
  assert.equal(ownDayLine(''), '');
  // The Emotional wash: a step filed with no Strategy (kept in the Backlog's rows with its day) says its day, never
  // "It’s in your backlog.", and its when isn't said a second time.
  const today = new Date(2026, 11, 10);
  let wash = tidyWash({ thoughts: [{ id: 'story', text: 'x' }, { id: 't1', text: 'I’ll let the team down', choice: 'act', step: 'Ask Priya for the rota', when: '2026-12-12', time: '09:30' }] });
  wash = withTodo(wash, 't1', { id: 'td1', text: 'Ask Priya for the rota', where: 'backlog', strategyId: null, when: '2026-12-12', time: '09:30' });
  const sub = washRows(wash, today).find((r) => r.key === 'act:t1').lines[0].sub;
  assert.equal(sub, 'It’s on your list for Sat 12 Dec at 09:30.');
  // With a Strategy and no week it is in the Backlog, as before.
  wash = withTodo(wash, 't1', { id: 'td1', text: 'Ask Priya for the rota', where: 'backlog', strategyId: 's1', when: '2026-12-12', time: '09:30' });
  assert.equal(washRows(wash, today).find((r) => r.key === 'act:t1').lines[0].sub, 'On Sat 12 Dec at 09:30. It’s in your backlog.');
  // The Time audit's summary says its day the same way.
  const audit = src('src/pages/StopDoingAuditSummary.jsx');
  assert.match(audit, /auditOwnDayLine\(data\.commitTodo, data\.when\) \|\|/);
});

test('B378 (c): Quick add and the tool’s to-do panel never ask for a Strategy, nor pre-pick one', () => {
  const home = src('src/pages/Home.jsx');
  assert.match(home, /if \(!form\.text\.trim\(\)\) \{ setQuickNeeds\(true\); return; \}/);
  assert.doesNotMatch(home, /TODO_NEEDS\.strategy/);
  const day = src('src/pages/performance/PlanMyDay.jsx');
  assert.match(day, /if \(!form\.text\.trim\(\)\) \{ setQuickNeeds\(true\); return; \}/);
  assert.doesNotMatch(day, /TODO_NEEDS\.strategy/);
  assert.doesNotMatch(day, /strategyId: firstStrategy/, 'nothing pre-picked');
  const panel = src('src/components/design/ToolTodoPanel.jsx');
  assert.doesNotMatch(panel, /todo\.strategies\[0\]/, 'the tool panel never starts on the first Strategy');
  assert.match(panel, /strategyOptional/);
  assert.match(panel, /own: !strategyId/);
  // The sprint's own add: a to-do with no Strategy goes on its day outside the sprint's weeks (134).
  assert.match(src('src/pages/performance/sprintActions.js'), /return addOwnTodo\(id, form, backlog\)/);
});

test('B378 (d): one Strategy is still a choice, never pre-picked', () => {
  assert.equal(commitStrategyOf(null, [{ value: 's1' }], true), null);
  assert.match(src('src/pages/toolFocus/CommitStrategyPick.jsx'), /strategies\.length < \(none \? 1 : 2\)/);
  assert.match(src('src/pages/emotionalWash/EmotionalWashTool.jsx'), /todo\.strategies\.length > 0 &&/);
  assert.doesNotMatch(src('src/pages/emotionalWash/EmotionalWashTool.jsx'), /todo\.strategies\.length === 1 \? todo\.strategies\[0\]\.value/);
});

test('B395: the After-action review’s Time is picked, never typed, as the Time audit’s', () => {
  const aar = src('src/pages/afterAction/AfterActionTool.jsx');
  const at = aar.indexOf('<BoxAndWhen');
  assert.match(aar.slice(at, aar.indexOf('/>', at)), /\bpickOnly\b/);
  assert.match(src('src/pages/toolFocus/Draft6Parts.jsx'), /pickOnly=\{pickOnly\}/);
});

test('00:22 answer 7: a step’s when reads "On Thu 10 Dec at 09:30." or "By Thu 10 Dec."', () => {
  assert.equal(stepWhenLine('Thu 10 Dec', '09:30'), 'On Thu 10 Dec at 09:30.');
  assert.equal(stepWhenLine('Thu 10 Dec', '9:30 am'), 'On Thu 10 Dec at 9:30 am.', 'the reader’s own clock');
  assert.equal(stepWhenLine('Thu 10 Dec'), 'By Thu 10 Dec.');
  assert.equal(stepWhenLine(''), '');
  // Get unstuck shows the option's words above an empty box.
  const tool = src('src/pages/getUnstuck/GetUnstuckTool.jsx');
  assert.match(tool, /from=\{optionWords\(plan, a\)\}/);
  assert.match(src('src/components/design/NextSteps.jsx'), /className="ds-nextstep-from"/);
});

test('00:22 answer 6: straight-in saves are titled by the tool, the objective under it', async () => {
  // savedRowWords lives in a JSX module; read its rule from the source and run it on a row.
  const s = src('src/pages/coach/toolSaves.jsx');
  assert.match(s, /const name = s\.tool_label \|\| 'Saved work';/);
  assert.match(s, /<PageOpening label=\{w\.who \|\| undefined\} title=\{w\.name\} line=\{privateLine \|\| w\.objective \|\| undefined\}/);
  const tools = src('src/pages/coach/Tools.jsx');
  assert.doesNotMatch(tools, />Anyone</, 'no "Anyone"');
  assert.match(tools, /`For \$\{forClient\.name\}\.`/);
  assert.match(tools, /<IconButton className="cc-tools-clear" label=\{`Clear \$\{forClient\.name\}`\}/);
});

test('00:22 answer 6: the Health Check’s one small next step', () => {
  assert.equal(NEXT_STEP_LABEL, 'One small next step');
  assert.deepEqual(cleanNextStep({ text: '  Ask Priya   for the shortlist', on: '2026-12-11', time: '09:30' }), { text: 'Ask Priya for the shortlist', on: '2026-12-11', time: '09:30' });
  assert.deepEqual(cleanNextStep({ text: 'x', on: '11 Dec', time: '09:30' }), { text: 'x', on: '', time: '' }, 'a time only with a real day');
  assert.deepEqual(cleanNextStep(null), { text: '', on: '', time: '' });
  assert.equal(cleanNextStep({ text: 'a'.repeat(400) }).text.length, 300);
  assert.equal(nextStepWhen({ text: 'x', on: '2026-12-11', time: '09:30' }, { dayWords: () => 'Fri 11 Dec' }), 'On Fri 11 Dec at 09:30.');
  assert.equal(nextStepWhen({ text: 'x', on: '2026-12-11' }, { dayWords: () => 'Fri 11 Dec' }), 'By Fri 11 Dec.');
  // In the PDF while unsaved: after the questions, its words and its when.
  const draft = { objective: 'Open three new bakery sites by June', csfs: [], projects: [], ratings: {} };
  const doc = healthCheckPdf({ draft, nextStep: { text: 'Ask Priya for the site shortlist', when: 'On Fri 11 Dec at 09:30.' } });
  const last = doc.sections[doc.sections.length - 1];
  assert.equal(last.title, 'One small next step');
  assert.deepEqual(last.blocks.map((b) => b.text), ['Ask Priya for the site shortlist', 'On Fri 11 Dec at 09:30.']);
  assert.equal(doc.sections[doc.sections.length - 2].title, 'Questions to start with');
  assert.ok(!healthCheckPdf({ draft }).sections.some((x) => x.title === 'One small next step'), 'none with an empty box');
  // Kept with the saved results; 191 files it on claim.
  const page = src('src/pages/guest/StraightHealthCheck.jsx');
  assert.match(page, /p_form: step\.text \? \{ \.\.\.data, nextStep: step \} : data/);
  const mig = src('supabase/migrations/191_claim_files_health_check_step.sql');
  assert.match(mig, /v_data -> 'nextStep'/);
  assert.match(mig, /select public\.record_migration\(191, '191_claim_files_health_check_step'\);/);
});

test('B375: a failed rate says one grey line; a slow one says nothing', () => {
  const b = src('src/pages/coach/agreements/Builder.jsx');
  assert.match(b, /The pound figure isn’t available right now\./);
  assert.match(b, /if \(rates == null && !failed && r\.source !== 'typed'\) return null;/);
  const parts = src('src/pages/coach/agreements/builderParts.jsx');
  assert.match(parts, /export const ratesDidFail = \(\) => ratesFailed;/);
  assert.match(parts, /\.catch\(\(\) => \{ ratesFailed = true; return null; \}\)/);
});
