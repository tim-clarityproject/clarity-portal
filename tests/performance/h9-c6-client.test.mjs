// Cycle 6, h9-small-jobs: the client tools' small jobs (NEXT.md 8 Dec 04:25 answer 11 and 08:35 answers 4 and 6).
// B92 the peak review's next chance becomes a to-do, ticked once a day is picked; B100 only the day is needed and
// "No script this time."; B46 the Team check commit's own day; B37 own questions follow the list-row pattern.
// The browser walk is tests/cycle6/h9-client.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMMIT_SOURCE, commitOf, peakTodoText, wantsTodo } from '../../src/lib/draft6Tools/commitTodo.js';
import { WHEN_LABELS, emptyFeedback, whenMissing } from '../../src/lib/feedback/model.js';
import {
  REQUIRED, addPerson, checkFrom, commitMessage, commitWhen, emptyCheck, question, savedAnswers, setCommit, setCommitWhen, setRating, tidyCheck,
} from '../../src/lib/teamCheck/model.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('B92: the next chance as a to-do: the day and time from next_chance, ticked once a day is picked', () => {
  assert.equal(COMMIT_SOURCE.peak, 'peak_moment');
  const a = { nextChance: '2026-12-17 07:30', lesson: 'Send the pack a day early.', kept: 'A walk before it', name: 'Board pack' };
  assert.deepEqual(commitOf('peak', a), { text: 'Send the pack a day early', date: '2026-12-17', time: '07:30' });
  assert.deepEqual(commitOf('peak', { ...a, nextChance: '2026-12-17' }), { text: 'Send the pack a day early', date: '2026-12-17', time: '' });
  // An older typed answer has no day: nothing to tick.
  assert.equal(commitOf('peak', { ...a, nextChance: 'next quarter' }).date, '');
  assert.equal(wantsTodo(null, ''), false);
  assert.equal(wantsTodo(null, '2026-12-17'), true);
  assert.equal(wantsTodo({ add: false }, '2026-12-17'), false);
});

test('B92: the to-do always says what to use', () => {
  assert.equal(peakTodoText({ lesson: '', kept: 'a walk before it', name: 'Board pack' }), 'Use again: a walk before it');
  assert.equal(peakTodoText({ lesson: '', kept: '', name: 'Board pack' }), 'Use what I learnt from “Board pack”');
  assert.equal(peakTodoText({}), 'Use what I learnt from my peak moment');
});

test('B92: the review page asks for the tick and runs it on Next, one to-do per review day', () => {
  const page = src('src/pages/peakMoments/PeakMoments.jsx');
  assert.match(page, /useCommitTodo\(\{[\s\S]*?tool: 'peak'[\s\S]*?keyName: `peak:\$\{id\}:\$\{day\}`/);
  assert.match(page, /onNext: commit\.onNext/);
  assert.match(page, /\{commit\.tick\}/);
});

test('B100: only the day is needed; the time is "Time"; no script leaves no band (C6-8)', () => {
  assert.equal(WHEN_LABELS.time, 'Time');
  assert.ok(whenMissing(emptyFeedback()));
  assert.equal(whenMissing({ ...emptyFeedback(), whenOn: '2026-12-10' }), null);
  const summary = src('src/pages/ToughConversationSummary.jsx');
  assert.doesNotMatch(summary, /No script this time\./);
  assert.match(summary, /\{script && \(/);
  assert.doesNotMatch(summary, /You skipped the script/);
  for (const f of ['src/pages/peakMoments/PeakMoments.jsx', 'src/pages/performance/CommitTodo.jsx', 'src/pages/toolFocus/Draft6Parts.jsx', 'src/pages/coach/todoParts.jsx']) {
    assert.doesNotMatch(src(f), /Time, if it has one/, f);
  }
});

test('B46: the Team check commit asks what, and its own day is picked', () => {
  let c = emptyCheck();
  c = addPerson(c, { id: 'a', name: 'Priya Shah', role: '' });
  c = addPerson(c, { id: 'b', name: 'Tom Ellis', role: '' });
  assert.equal(question('c', c.people[0]), 'What will you do first with Priya Shah?');
  for (const [id, t, a, u] of [['a', 2, 2, 2], ['b', 5, 5, 5]]) { c = setRating(c, id, 't', t); c = setRating(c, id, 'a', a); c = setRating(c, id, 'u', u); }
  assert.equal(commitMessage(c), REQUIRED.commit);
  // A day picked first keeps the words typed later, and the other way round.
  c = setCommitWhen(c, { on: '2026-12-15' });
  c = setCommit(c, 'Ask Priya to walk me through her plan');
  assert.equal(commitMessage(c), null);
  c = setCommitWhen(c, { time: '09:30' });
  assert.deepEqual(commitWhen(c), { on: '2026-12-15', time: '09:30' });
  assert.equal(REQUIRED.commitDay, 'Choose a day to carry on.');
  assert.equal(commitMessage(setCommitWhen(c, { on: '' })), REQUIRED.commitDay);
  // A time without a day isn't kept; a bad day isn't either.
  assert.deepEqual(commitWhen(setCommitWhen(c, { on: 'tuesday' })), { on: '', time: '' });
  // Kept and read back, a draft included.
  const saved = savedAnswers(c);
  assert.deepEqual(saved.commit, { id: 'a', text: 'Ask Priya to walk me through her plan', on: '2026-12-15', time: '09:30' });
  assert.deepEqual(checkFrom(saved).commit, saved.commit);
  assert.deepEqual(tidyCheck(c).commit, saved.commit);
  // The day belongs to that person's commit: one about someone else starts with none.
  const other = { ...c, commit: { ...c.commit, id: 'b' } };
  assert.deepEqual(commitWhen(other), { on: '', time: '' });
});

test('B46: the commit step draws the one date picker and the time picker, never a typed box', () => {
  const tool = src('src/pages/teamCheck/TeamCheckTool.jsx');
  // Cycle 28 (sweep slice 3 answer 8): the one commit-day control, Today, Tomorrow, Next Monday and Another day.
  assert.match(tool, /<CommitDay date=\{commitWhen\(check\)\.on\}[\s\S]*?onTime=/);
  assert.match(src('src/pages/toolFocus/CommitDay.jsx'), /<TimePick label=\{timeLabel\} optional=\{timeOptional\}/);
});

test('B37: a new own question is kept on Enter or on leaving the row, never on a pause', () => {
  const s = src('src/components/ownQuestions/OwnQuestionsSection.jsx');
  // A new question's typing only marks it waiting; no timer.
  assert.match(s, /if \(isNew\) \{\s*pending\.current = true;\s*return;\s*\}/);
  // Enter keeps it and closes the row; leaving (unmount after a tap or Tab away) keeps it.
  assert.match(s, /if \(isNew\) \{\s*keepNew\(\);\s*onDone\(\);/);
  assert.match(s, /if \(isNew\) \{ keepNew\(\); return; \}/);
  assert.match(s, /addEventListener\('focusout', left\)/);
  assert.match(s, /show\(r === 'queued' \? 'Will sync' : 'Saved'\)/);
});
