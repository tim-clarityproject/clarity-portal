// Prepare for a difficult conversation (the Friday pack, part 4): Draft 6's questions word for word, the saved shape,
// the summary, Home's "How did it go?" and the PDF.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  QUESTIONS, STEP_KEYS, TOOL_TYPE, commitMissing, emptyPrep, hasPrep, howDue, howDueFrom, prepForm, prepFrom, prepRows, prepTitle,
  talkLine, tidyPrep, todoLine, todoText,
} from '../../src/lib/prepareConversation/model.js';
import { addDays } from '../../src/lib/time/index.js';
import { prepareConversationPdf } from '../../src/lib/pdf/docs/prepareConversation.js';

const plain = (s) => s.replace(/[’']/g, "'");

test('the eleven questions are Draft 6\'s, word for word and in order', () => {
  const doc = readFileSync('docs/rules/tool-questions.md', 'utf8');
  const part = doc.slice(doc.indexOf('### Prepare for a difficult conversation'), doc.indexOf('### Prepare for a pitch'));
  const drafted = [...part.matchAll(/^\d+\. \*\*(.+?)\*\*/gm)].map((m) => plain(m[1])).slice(0, 11);
  assert.deepEqual(STEP_KEYS.map((k) => plain(QUESTIONS[k])), drafted);
  assert.equal(drafted.length, 11);
});

test('only the commit can\'t be left empty: the box and its day', () => {
  assert.equal(commitMissing(emptyPrep()), 'Type when and where to carry on.');
  assert.equal(commitMissing({ ...emptyPrep(), whenWhere: 'Thursday at 10' }), 'Choose the day to carry on.');
  assert.equal(commitMissing({ ...emptyPrep(), whenWhere: 'Thursday at 10', whenOn: '2026-12-03' }), null);
});

test('the saved shape keeps every answer and reads back whatever was kept', () => {
  const p = { ...emptyPrep(), success: 'We agree the budget', theirs: 'They need more people', pushback: [{ id: 'a', point: 'It\'s too late', answer: 'Not if we start Monday' }, { id: 'b', point: ' ', answer: '' }], whenOn: '2026-12-03', whenWhere: 'Thursday at 10', shared: false };
  const form = prepForm(p);
  assert.equal(form.when_on, '2026-12-03');
  assert.equal(form.pushback.length, 1, 'an empty pair isn\'t kept');
  assert.equal(form.shared_with_coach, false);
  const back = prepFrom(form);
  assert.equal(back.theirs, 'They need more people');
  assert.equal(back.whenOn, '2026-12-03');
  assert.equal(back.shared, false);
  for (const kept of [null, 'x', [], { whenOn: '2026-02-30', pushback: 'all', todo: { id: 1, where: 'week' } }]) {
    const t = tidyPrep(kept);
    assert.equal(t.whenOn, '', 'a day that doesn\'t exist is never kept');
    assert.ok(Array.isArray(t.pushback));
    assert.equal(t.todo, null);
  }
  assert.equal(hasPrep(emptyPrep()), false);
  assert.equal(hasPrep({ ...emptyPrep(), agree: 'Both want it done' }), true);
  assert.equal(prepTitle({ opening: 'Can we talk about the launch?' }), 'Can we talk about the launch?');
  assert.equal(prepTitle(emptyPrep()), 'Prepare for a difficult conversation');
});

test('the summary leads with when and where, says what was skipped, and each row opens its question', () => {
  const rows = prepRows({ ...emptyPrep(), whenOn: '2026-12-03', whenWhere: 'Thursday at 10', pushback: [{ id: 'a', point: 'Too late', answer: 'Start Monday' }] }, { dayWords: () => 'Thu 3 Dec' });
  assert.equal(rows[0].lines[0].text, 'Thu 3 Dec, Thursday at 10');
  assert.ok(rows.every((r) => STEP_KEYS.includes(r.step)));
  assert.deepEqual(rows.find((r) => r.key === 'pushback').lines, [{ text: 'Too late', sub: 'Start Monday' }]);
  assert.deepEqual(rows.find((r) => r.key === 'success').lines, [{ text: 'You skipped this.' }]);
  assert.deepEqual(rows.map((r) => r.step), ['when', 'success', 'mine', 'theirs', 'agree', 'before', 'pushback', 'missing', 'integrity', 'opening', 'hold'], 'the commit, then the questions in their own order');
  assert.ok(rows.every((r) => r.label.length <= 17), 'short labels, one line at twice the text size');
});

test('the to-do, the coach and "How did it go?"', () => {
  assert.equal(todoText({ ...emptyPrep(), whenOn: '2026-12-03', whenWhere: 'Room 2' }, () => 'Thu 3 Dec'), 'Have the conversation on Thu 3 Dec, Room 2');
  assert.equal(todoLine({ todo: { id: 'x', where: 'week' } }), 'It’s in this week’s sprint.');
  assert.equal(todoLine({ todo: null }), null);
  assert.equal(talkLine('Maya Jones'), 'Want to talk this through with Maya?');
  assert.equal(talkLine(''), null);
  assert.equal(howDue({ whenOn: '2026-12-01' }, '2026-12-02'), true);
  assert.equal(howDue({ whenOn: '2026-12-02' }, '2026-12-02'), false, 'not on the day itself');
  const row = (id, whenOn, extra = {}) => ({ id, tool_type: TOOL_TYPE, status: 'completed', draft: false, form_data: { when_on: whenOn, when_where: 'x', ...extra } });
  const due = howDueFrom([row('a', '2026-11-20'), row('b', '2026-12-01'), row('c', '2026-11-30', { how_it_went: 'Well' }), row('d', '2026-12-05')], '2026-12-02', addDays);
  assert.equal(due?.row.id, 'b', 'the newest past one not yet answered, within a week');
  assert.equal(howDueFrom([row('a', '2026-11-20')], '2026-12-02', addDays), null, 'more than a week ago: no longer asked');
});

test('the PDF: when and where first, their side before yours, only what was filled in', () => {
  const doc = prepareConversationPdf({ today: '2026-12-01', plan: { ...emptyPrep(), whenOn: '2026-12-03', whenWhere: 'Room 2', theirs: 'They need more people', mine: 'We can\'t afford it', opening: 'Can we talk?', pushback: [{ id: 'a', point: 'Too late', answer: 'Start Monday' }] } });
  assert.deepEqual(doc.sections.filter((s) => s.blocks.length).map((s) => s.title), ['When and where', 'Your position', 'Their side', 'Their push-back', 'Opening line']);
  assert.equal(doc.sections[0].blocks[0].text, 'Thu 3 Dec, Room 2');
  assert.deepEqual(doc.glance.map((g) => g.value), ['Thu 3 Dec', '1 point with its answer'], 'At a glance stays short');
  const empty = prepareConversationPdf({ today: '2026-12-01', plan: emptyPrep() });
  assert.ok(empty.sections.every((s) => s.blocks.length === 0));
  assert.equal(empty.glance.length, 2);
});

test('names and to-do words are cut on whole characters, and repeated pair ids are made unique (the break-it tester)', () => {
  const title = prepTitle({ opening: `${'a'.repeat(59)}👋 there` });
  assert.equal(Array.from(title).length, 60);
  assert.ok(title.endsWith('👋'), 'the emoji whole, never half of it');
  assert.doesNotThrow(() => JSON.parse(JSON.stringify({ title })));
  const words = todoText({ ...emptyPrep(), whenWhere: `${'b'.repeat(270)}${'😀'.repeat(40)}` });
  assert.ok(!/[\uD800-\uDBFF]$/.test(words), 'never ends in half a character');
  const t = tidyPrep({ pushback: Array.from({ length: 5 }, () => ({ id: 'same', point: 'x' })) });
  assert.equal(new Set(t.pushback.map((p) => p.id)).size, 5);
});
