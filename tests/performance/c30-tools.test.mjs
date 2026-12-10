// Cycle 30 (tools): the lasting unit checks for the client-tool (a) bugs. The browser walk is tests/tools/c30-tools.mjs.
//   B348  the Emotional wash's progress line moves on every screen: no fixed place by kind of screen, and GuidedTool's
//         line goes by its forward share (lineForward), so screens added ahead never hold it still
//   B349  the wash's step takes a day and an optional time: kept, saved, read back, on its to-do and in its words
//   B361  straight in: "Only you see this until you save it." is drawn straight under the question, inside StepHead
//   B364  183 reads Prepare's when_time as well as Give difficult feedback's whenTime
//   B365  a first review's next chance waiting for 070 is followed through the queue and sent after a refresh
//   B366  the "No coaching questions chosen." line never takes the list's indent
//   item 7  Life balance's first step and the guest Give difficult feedback use the one commit-day control
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lineForward } from '../../src/components/design/stepFrame.js';
import {
  sameTodo, savedAnswers, summaryRows, tidyWash, timeOf, wantedTodo, washFrom, whenWords,
} from '../../src/lib/emotionalWash/model.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('B348: the wash sets no fixed place by kind of screen', () => {
  const tool = src('src/pages/emotionalWash/EmotionalWashTool.jsx');
  assert.ok(!/place:\s*\{\s*n/.test(tool), 'no step.place in the wash');
  assert.ok(!/SCREENS\s*=/.test(tool));
});

test('B348: GuidedTool draws a step-mode line by its forward share', () => {
  const g = src('src/components/design/GuidedTool.jsx');
  assert.match(g, /lineAt\.current\.shown \/ 100\) \* \(100 - firstShare\)/);
  // Thoughts' screens added ahead while on "Other thoughts": every later screen still moves the line on.
  let at = lineForward(null, 0, 8);
  for (let i = 1; i <= 5; i += 1) at = lineForward(at, i, 8);
  const before = at.shown;
  at = lineForward(at, 5, 11); // three screens appear ahead while on step 5
  assert.equal(at.shown, before);
  const seen = [];
  for (let i = 6; i <= 10; i += 1) { at = lineForward(at, i, 11); seen.push(at.shown); }
  assert.ok(seen.every((w, i) => w > (i ? seen[i - 1] : before)), JSON.stringify(seen));
  assert.equal(seen[seen.length - 1], 100);
});

test('B349: a step’s time is kept only with a day, and only as HH:MM', () => {
  assert.equal(timeOf('09:30', '2026-12-10'), '09:30');
  assert.equal(timeOf('09:30:00', '2026-12-10'), '09:30');
  assert.equal(timeOf('25:00', '2026-12-10'), '');
  assert.equal(timeOf('09:30', ''), '');
  assert.equal(timeOf(null, '2026-12-10'), '');
});

const act = { id: 't1', text: 'Nobody checks with me', choice: 'act', step: 'Ask for the rota a week ahead', when: '2026-12-10', time: '09:30', where: 'week', strategyId: 's1' };

test('B349: the to-do wanted carries the day and the time, and a new time makes a new to-do', () => {
  const w = wantedTodo(act);
  assert.deepEqual({ when: w.when, time: w.time }, { when: '2026-12-10', time: '09:30' });
  assert.equal(wantedTodo({ ...act, time: '' }).time, null);
  const made = { id: 'td1', text: w.text, where: 'week', strategyId: 's1', when: '2026-12-10', time: '09:30' };
  assert.ok(sameTodo(made, w));
  assert.ok(!sameTodo(made, wantedTodo({ ...act, time: '10:00' })));
  // A to-do made before times were kept (no `time`) stays as it is.
  const { time, ...older } = made;
  assert.ok(sameTodo(older, w));
});

test('B349: the time is saved and read back, and a damaged one reads as none', () => {
  const wash = tidyWash({ thoughts: [{ id: 'story', text: 'x' }, act], todos: { t1: { id: 'td1', text: act.step, where: 'week', strategyId: 's1', when: '2026-12-10', time: '09:30' } } });
  const saved = savedAnswers(wash);
  const th = saved.thoughts.find((x) => x.id === 't1');
  assert.equal(th.time, '09:30');
  assert.equal(saved.todos.t1?.time, undefined, 'tidyWash keeps no to-do time (as its day), so nothing is claimed');
  const back = washFrom(saved);
  assert.equal(back.thoughts.find((x) => x.id === 't1').time, '09:30');
  assert.equal(tidyWash({ thoughts: [{ ...act, time: 'soon' }] }).thoughts.find((x) => x.id === 't1').time, '');
  // Parked or let go: no time is saved.
  assert.equal(savedAnswers(tidyWash({ thoughts: [{ ...act, choice: 'park' }] })).thoughts.find((x) => x.id === 't1').time, null);
});

test('B349: the summary says the day and the time ("On Thu 10 Dec at 09:30.", 00:22 answer 7)', () => {
  const today = new Date(2026, 11, 9);
  assert.equal(whenWords('2026-12-10', today, '09:30'), 'Thu 10 Dec, 09:30');
  assert.equal(whenWords('2026-12-10', today, ''), 'Thu 10 Dec');
  assert.equal(whenWords('2026-12-10', today, '21:00', (t) => (t === '21:00' ? '9:00 pm' : t)), 'Thu 10 Dec, 9:00 pm');
  const rows = summaryRows(tidyWash({ thoughts: [{ id: 'story', text: 'x' }, act] }), today);
  const row = rows.find((r) => r.key === 'act:t1');
  // NEXT.md 10 Dec 00:22 answer 7: "On … at …" with a time, "By …" for a day alone, never "By Thu 10 Dec, 09:30.".
  assert.match(row.lines[0].sub, /^On Thu 10 Dec at 09:30\./);
  const dayOnly = summaryRows(tidyWash({ thoughts: [{ id: 'story', text: 'x' }, { ...act, time: '' }] }), today).find((r) => r.key === 'act:t1');
  assert.match(dayOnly.lines[0].sub, /^By Thu 10 Dec\./);
});

test('B349: the wash’s commit is the one commit-day control, never the old date box', () => {
  const tool = src('src/pages/emotionalWash/EmotionalWashTool.jsx');
  assert.match(tool, /<CommitDay/);
  assert.ok(!/<DatePicker/.test(tool));
  assert.match(tool, /time: wanted\.time/);
});

test('B361: the straight-in line sits inside StepHead, straight under the question', () => {
  const g = src('src/components/design/GuidedTool.jsx');
  const head = g.slice(g.indexOf('function StepHead'), g.indexOf('export const ONE_TAP_MS'));
  const heading = head.indexOf('</Heading>');
  const only = head.indexOf('{onlyYou && <p className="ds-guide-only-you">');
  const example = head.indexOf("'See an example'");
  assert.ok(heading > 0 && only > heading && example > only, 'the question, then the line, then See an example');
  assert.match(g, /onlyYou=\{straightIn && position === 0\}/);
  assert.equal((g.match(/ds-guide-only-you/g) || []).length, 1, 'drawn in one place only');
});

test('B364: 183 reads Prepare’s when_time as well as whenTime, and records itself', () => {
  const m = src('supabase/migrations/183_guest_prepare_when_time.sql');
  assert.match(m, /nullif\(d\.form_data ->> 'whenTime', ''\), nullif\(d\.form_data ->> 'when_time', ''\)/);
  assert.ok(!/d\.tool_type = 'tough-conversation' and coalesce\(d\.form_data ->> 'whenTime'/.test(m), 'no longer feedback only');
  assert.match(m, /select public\.record_migration\(183, '183_guest_prepare_when_time'\);\s*$/);
  assert.match(src('supabase/MIGRATION_LOG.md'), /\| 183 \| `183_guest_prepare_when_time` \|/);
  assert.match(src('docs/rules/go-live.md'), /183_guest_prepare_when_time\.sql/);
});

test('B365: a first review sent through the queue has its next chance followed, and a refresh sends it at once', () => {
  const s = src('src/lib/peakMoments/store.js');
  assert.match(s, /res\?\.status === 'queued' && !r\.gone && r\.nextPending && r\.nextChance\?\.trim\(\) && !nextKnown\(\)\) followLanding\(userId\)/);
  assert.match(s, /subscribeQueue\(/);
  assert.match(s, /if \(resend && nextKnown\(\)\) movePeak\(userId\)/);
});

test('B366: the list’s indent only for a list', () => {
  const s = src('src/pages/ToughConversationSummary.jsx');
  assert.match(s, /plan-sum-value\$\{chosenQuestions\.length > 0 \? ' plan-sum-value--list' : ''\}/);
});

test('item 7: Life balance’s first step and the guest Give difficult feedback use the one commit-day control', () => {
  for (const f of ['src/pages/wheelOfLife/WheelCheckIn.jsx', 'src/pages/guest/GuestFeedbackTool.jsx']) {
    const s = src(f);
    assert.match(s, /<CommitDay /, f);
    assert.ok(!/<DatePicker/.test(s), f);
  }
});
