// Cycle 24 (tools): the lasting checks for NEXT.md 9 Dec 07:22's tool items. The browser side: tests/tools/c24-commits.mjs
// (in tests/suites/run-suites.mjs) and the others named beside each test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMMIT_SOURCE, commitOf, cleanTodo } from '../../src/lib/draft6Tools/commitTodo.js';
import { emptyPrep, prepForm, tidyPrep } from '../../src/lib/prepareConversation/model.js';
import { emptyReview, reviewContent, tidyReview } from '../../src/lib/afterAction/model.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- B206 and the six-tool rule
test('B206: Prepare for a difficult conversation\'s commit is a to-do: its words, on its day', () => {
  const a = { ...emptyPrep(), whenWhere: 'Thursday after the partners’ meeting, in the small room.', whenOn: '2026-12-10' };
  assert.deepEqual(commitOf('prepare', a), { text: 'Have the conversation, Thursday after the partners’ meeting, in the small room', date: '2026-12-10', time: '' });
  assert.deepEqual(commitOf('prepare', { whenOn: '2026-12-10' }), { text: 'Have the conversation', date: '2026-12-10', time: '' });
  assert.equal(commitOf('prepare', { whenWhere: 'x', whenOn: 'soon' }).date, '', 'no real day, no day');
  assert.equal(Array.from(commitOf('prepare', { whenWhere: 'w'.repeat(400) }).text).length, 300);
  assert.equal(COMMIT_SOURCE.prepare, 'other_tool');
});

test('B206: the After-action review\'s change is a to-do: their words without their full stop, by its day', () => {
  const a = { ...emptyReview(), change: 'Send the agenda two days before.\n', changeOn: '2026-12-11' };
  assert.deepEqual(commitOf('aar', a), { text: 'Send the agenda two days before', date: '2026-12-11', time: '' });
  assert.deepEqual(commitOf('aar', {}), { text: '', date: '', time: '' });
  assert.equal(COMMIT_SOURCE.aar, 'other_tool');
});

test('B206: both tools keep the commit step\'s to-do (and still read one the summary\'s link made)', () => {
  const made = { add: true, id: 't1', text: 'Have the conversation', strategyId: 's1', date: '2026-12-10', time: '', week: 2 };
  assert.deepEqual(tidyPrep({ todo: made }).todo, cleanTodo(made));
  assert.deepEqual(prepForm({ ...emptyPrep(), todo: made }).todo, cleanTodo(made));
  assert.deepEqual(tidyReview({ todo: made }).todo, cleanTodo(made));
  assert.deepEqual(JSON.parse(reviewContent({ ...emptyReview(), todo: made })).todo, cleanTodo(made));
  // Unticked is kept too, so a reopened plan stays unticked.
  assert.equal(tidyPrep({ todo: { add: false, id: null } }).todo.add, false);
  // An older one (the summary's link): its id and place, so the commit step edits that same to-do.
  const old = tidyReview({ todo: { id: 'o1', where: 'week' } }).todo;
  assert.equal(old.id, 'o1');
  assert.equal(old.where, 'week');
  assert.equal(old.add, null);
  for (const bad of [null, 'x', { id: 5, where: 'week' }, { where: 'week' }, { id: 'x' }]) {
    assert.equal(tidyPrep({ todo: bad }).todo, null, JSON.stringify(bad));
    assert.equal(tidyReview({ todo: bad }).todo, null, JSON.stringify(bad));
  }
});

test('the six form tools: each commit step makes its to-do with the one shared hook, and no summary offers a second way', () => {
  const tools = [
    ['src/pages/PlanMeeting.jsx', 'meeting'],
    ['src/pages/InversionStep1Goal.jsx', 'premortem'],
    ['src/pages/IfThenPlanning.jsx', 'pressure'],
    ['src/pages/prepareConversation/PrepareConversationTool.jsx', 'prepare'],
    ['src/pages/afterAction/AfterActionTool.jsx', 'aar'],
    ['src/pages/ToughConversationStep2Coaching.jsx', 'feedback'],
  ];
  for (const [file, tool] of tools) {
    const src = read(file);
    assert.match(src, new RegExp(`useCommitTodo\\(\\{\\s*tool: '${tool}'`), `${file} uses the shared commit hook`);
    assert.match(src, /commit\.onNext/, `${file}: Next at the commit makes the to-do`);
    assert.match(src, /commit\.tick/, `${file}: "Add to my to-dos" sits under the commit's answer`);
    assert.doesNotMatch(src, /'Add it to my week'|'Add to this week'|Edit where it goes/, `${file}: no summary link for the commit`);
  }
  const hook = read('src/pages/toolFocus/useCommitTodo.jsx');
  assert.match(hook, /where: TODO_WHERE\.week/, 'the hook files it in the day\'s week (toast "Added to this week")');
  assert.match(read('src/lib/draft6Tools/commitTodo.js'), /export const TICK_LABEL = 'Add to my to-dos';/);
});

test('the browser walk of all six tools is in the runner', () => {
  assert.match(read('tests/suites/run-suites.mjs'), /name: 'c24-commits', file: 'tests\/tools\/c24-commits\.mjs'/);
});
