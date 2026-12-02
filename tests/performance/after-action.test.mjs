// The After-action review (the Friday pack, part 5): Draft 6's questions word for word, the scaling's follow-ups from
// their own number, the five positions, the saved shape (journal_entries, content marked v 2), older reviews told apart,
// the summary, the drop-down's choices and the wiring (the address, My reviews, Home's carry on).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  LINE_OPTIONS, OWN, QUESTIONS, SCORE_OPTIONS, STEP_KEYS, TOOL_NAME, commitMissing, emptyReview, hasReview, higherQuestion,
  isNewReview, lookBackChoices, lowerQuestion, placeOf, reviewContent, reviewFromContent, reviewRows, reviewTitle,
  subjectValue, talkLine, tidyReview, todoLine, todoText, firstOpenStep, reviewWords,
} from '../../src/lib/afterAction/model.js';
import { TOOLS } from '../../src/lib/navigation.js';
import { HELP_KEYS } from '../../src/lib/hiddenHelp.js';

const plain = (s) => s.replace(/[’']/g, "'");

test('the questions are Draft 6\'s, word for word and in order', () => {
  const doc = readFileSync('docs/rules/tool-questions.md', 'utf8');
  const part = doc.slice(doc.indexOf('### After-action review'), doc.indexOf('### Above or below the line'));
  const drafted = [...part.matchAll(/^\d+\. \*\*(.+?)\*\*/gm)].map((m) => plain(m[1]));
  assert.equal(drafted.length, 11);
  assert.equal(STEP_KEYS.length, 11);
  const ours = STEP_KEYS.map((k) => (k === 'lower' ? 'Why not a [your number less one]?' : k === 'higher' ? 'What would have made it a [your number plus one]?' : k === 'sum' ? 'Summary:' : plain(QUESTIONS[k])));
  assert.deepEqual(ours, drafted);
});

test('the scaling: ten answer boxes, then "Why not a 6?" and "What would have made it an 8?" from their own number', () => {
  assert.deepEqual(SCORE_OPTIONS.map((o) => o.label), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  assert.equal(lowerQuestion(7), 'Why not a 6?');
  assert.equal(lowerQuestion(9), 'Why not an 8?');
  assert.equal(lowerQuestion(1), null);
  assert.equal(lowerQuestion(null), null);
  assert.equal(higherQuestion(7), 'What would have made it an 8?');
  assert.equal(higherQuestion(4), 'What would have made it a 5?');
  assert.equal(higherQuestion(10), null);
  assert.equal(higherQuestion(undefined), null);
});

test('the line: the five positions in their own voice, no full stops, and its ⓘ has a fixed name', () => {
  assert.deepEqual(LINE_OPTIONS.map((o) => o.value), ['well_above', 'above', 'on', 'below', 'well_below']);
  for (const o of LINE_OPTIONS) {
    assert.match(o.label, /^I was /);
    assert.ok(!o.label.endsWith('.'));
  }
  assert.ok(Object.hasOwn(HELP_KEYS, 'aar-line'));
});

test('no numbered questions and no 1 to 5 ratings anywhere in the tool', () => {
  const src = readFileSync('src/pages/afterAction/AfterActionTool.jsx', 'utf8') + readFileSync('src/lib/afterAction/model.js', 'utf8');
  assert.ok(!/1 to 5|\/ 5|RatingDots|rate-dot/.test(src));
  for (const q of Object.values(QUESTIONS)) assert.ok(!/^\d/.test(q));
});

test('only the commit can\'t be left empty: the box and its day', () => {
  assert.equal(commitMissing(emptyReview()), 'Type what you’ll change to carry on.');
  assert.equal(commitMissing({ ...emptyReview(), change: 'Prepare the numbers the day before' }), 'Choose the day to carry on.');
  assert.equal(commitMissing({ ...emptyReview(), change: 'Prepare the numbers', changeOn: '2026-12-09' }), null);
});

test('the saved shape: content marked v 2, every answer kept, whatever was kept read back safely', () => {
  const r = {
    ...emptyReview(), subject: { kind: 'peak', ref: 'm1', on: '2026-12-01', name: 'Board meeting' },
    meant: 'Agree the budget', happened: 'We ran out of time', difference: 'I started late', score: 6, lower: 'We agreed two of three',
    higher: 'Starting on time', line: 'above', keep: 'Sending the papers early', change: 'Start on time', changeOn: '2026-12-09',
    todo: { id: 't1', where: 'week' },
  };
  const content = reviewContent(r);
  const c = JSON.parse(content);
  assert.equal(c.v, 2);
  assert.equal(c.reviewType, 'after-action');
  assert.deepEqual(reviewFromContent(content), tidyReview(r));
  // Older reviews (q1 to q4) are told apart and left as they are.
  assert.equal(reviewFromContent(JSON.stringify({ q1: 'Plan', q2: 'Happened', reviewType: 'after-action' })), null);
  assert.equal(reviewFromContent('not json'), null);
  assert.equal(isNewReview({ q1: 'x' }), false);
  // Junk in, a review the screens can draw out.
  const t = tidyReview({ score: 11, line: 'sideways', changeOn: '2026-02-30', subject: { kind: 'evil', name: 'x' }, todo: { id: 5, where: 'week' }, meant: 42 });
  assert.equal(t.score, null);
  assert.equal(t.line, '');
  assert.equal(t.changeOn, '');
  assert.equal(t.subject.kind, '');
  assert.equal(t.todo, null);
  assert.equal(t.meant, '');
  assert.equal(tidyReview({ score: '7' }).score, 7);
  // Cut on whole characters, never through an emoji.
  const long = tidyReview({ keep: '😀'.repeat(2500) }).keep;
  assert.equal(Array.from(long).length, 2000);
  assert.ok(!/[\uD800-\uDBFF]$/.test(long));
});

test('answered or not, its name, and the to-do it can become', () => {
  assert.equal(hasReview(emptyReview()), false);
  assert.equal(hasReview({ ...emptyReview(), score: 5 }), true);
  assert.equal(reviewTitle(emptyReview()), TOOL_NAME);
  assert.equal(reviewTitle({ ...emptyReview(), subject: { kind: OWN, name: '  The   pitch  ' } }), 'The pitch');
  assert.equal(todoText({ ...emptyReview(), change: 'Start on time', changeOn: '2026-12-09' }, () => 'Wed 9 Dec'), 'Start on time, by Wed 9 Dec');
  assert.equal(todoText({ ...emptyReview(), change: 'Start on time.', changeOn: '2026-12-09' }, () => 'Wed 9 Dec'), 'Start on time, by Wed 9 Dec');
  assert.equal(todoLine({ todo: { id: 'a', where: 'week' } }), 'It’s in this week’s sprint.');
  assert.equal(todoLine({ todo: { id: 'a', where: 'backlog' } }), 'It’s in your backlog.');
  assert.equal(todoLine({}), null);
  assert.equal(talkLine('Maya Jones'), 'Want to talk this through with Maya?');
  assert.equal(talkLine(''), null);
});

test('the summary: the change first, then what happened, the score, the lesson; follow-ups only where asked', () => {
  const r = { ...emptyReview(), change: 'Start on time', changeOn: '2026-12-09', score: 7, lower: 'Two of three', line: 'well_below' };
  const rows = reviewRows(r, { dayWords: () => 'Wed 9 Dec' });
  assert.deepEqual(rows.map((x) => x.key), ['change', 'subject', 'meant', 'happened', 'difference', 'score', 'lower', 'higher', 'line', 'keep']);
  assert.deepEqual(rows[0].lines, [{ text: 'Start on time', sub: 'Wed 9 Dec' }]);
  assert.equal(rows.find((x) => x.key === 'score').lines[0].text, '7 out of 10');
  assert.equal(rows.find((x) => x.key === 'lower').label, 'Not a 6');
  assert.equal(reviewRows({ ...r, score: 9 }).find((x) => x.key === 'lower').label, 'Not an 8');
  assert.equal(rows.find((x) => x.key === 'higher').label, 'To make it an 8');
  assert.equal(rows.find((x) => x.key === 'line').lines[0].text, 'Well below the line');
  assert.equal(rows.find((x) => x.key === 'meant').lines[0].text, 'You skipped this.');
  assert.deepEqual(reviewRows({ ...r, score: 10 }).map((x) => x.key).filter((k) => k === 'lower' || k === 'higher'), ['lower']);
  assert.deepEqual(reviewRows({ ...r, score: 1 }).map((x) => x.key).filter((k) => k === 'lower' || k === 'higher'), ['higher']);
  assert.deepEqual(reviewRows({ ...r, score: null }).map((x) => x.key).filter((k) => k === 'lower' || k === 'higher'), []);
  // Each label stays short, so it keeps to one line.
  for (const row of rows) assert.ok(row.label.length <= 18, row.label);
});

test('"Step n of 11" stays steady, whether or not the follow-ups are asked', () => {
  assert.deepEqual(placeOf('subject'), { n: 1, of: 11 });
  assert.deepEqual(placeOf('line'), { n: 8, of: 11 });
  assert.deepEqual(placeOf('sum'), { n: 11, of: 11 });
});

test('the drop-down: peak moments that came round in the last 30 days and recent plans, newest first', () => {
  const today = '2026-12-02';
  const choices = lookBackChoices({
    today,
    dayWords: (d) => d,
    occurrences: [
      { moment: { id: 'm1', name: 'Board meeting' }, on: '2026-11-28' },
      { moment: { id: 'm2', name: 'Race day' }, on: '2026-12-05' }, // still to come
      { moment: { id: 'm3', name: '  ' }, on: '2026-11-20' },
    ],
    plans: [
      { id: 'p1', title: 'The pitch', tool_type: 'if_then_planning', day: '2026-12-01' },
      { id: 'p2', title: '', tool_type: 'difficult-conversation', day: '2026-11-10' },
      { id: 'p3', title: 'Daily', tool_type: 'daily_plan', day: '2026-12-01' },
    ],
  });
  assert.deepEqual(choices.map((c) => c.label), ['The pitch, 2026-12-01', 'Board meeting, 2026-11-28', 'Prepare for a difficult conversation, 2026-11-10']);
  assert.equal(choices[1].value, 'peak:m1:2026-11-28');
  assert.equal(subjectValue({ kind: 'peak', ref: 'm1', on: '2026-11-28', name: 'Board meeting' }), 'peak:m1:2026-11-28');
  assert.equal(subjectValue({ kind: 'plan', ref: 'p1', name: 'The pitch' }), 'plan:p1');
  assert.equal(subjectValue({ kind: OWN, name: 'x' }), OWN);
  assert.equal(subjectValue({}), '');
});

test('the wiring: its own address, ~6 minutes, My reviews and Home\'s carry on', () => {
  assert.equal(TOOLS.aar.to, '/after-action-review');
  assert.equal(TOOLS.aar.time, '~6 minutes');
  assert.equal(TOOLS.aar.state, undefined);
  const saved = readFileSync('src/lib/savedItems.js', 'utf8');
  assert.match(saved, /after-action-review\?id=/);
  const carry = readFileSync('src/lib/carryOn.js', 'utf8');
  assert.match(carry, /add\('after-action', 'After-action review', '\/after-action-review'/);
  const app = readFileSync('src/App.jsx', 'utf8');
  assert.match(app, /path="\/after-action-review"/);
});

test('a draft opened from My reviews starts at its first question still to answer', () => {
  assert.equal(firstOpenStep(emptyReview()), 'subject');
  const r = { ...emptyReview(), subject: { kind: OWN, name: 'The pitch' }, meant: 'a', happened: 'b', difference: 'c', score: 10, lower: '' };
  assert.equal(firstOpenStep(r), 'lower');
  assert.equal(firstOpenStep({ ...r, lower: 'x' }), 'line');
  assert.equal(firstOpenStep({ ...r, lower: 'x', line: 'on', keep: 'k', change: 'c', changeOn: '2026-12-09' }), 'sum');
});

test('a review is searched by what was typed, never its saved values', () => {
  const words = reviewWords(reviewContent({ ...emptyReview(), subject: { kind: OWN, name: 'The pitch' }, meant: 'Win it', line: 'below', score: 4 }));
  assert.equal(words, 'Win it');
  assert.equal(reviewWords(JSON.stringify({ q1: 'Older words', reviewType: 'after-action' })), 'Older words');
});
