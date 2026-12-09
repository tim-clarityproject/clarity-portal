// B333 (sweep slice 4, cycle 28): Give difficult feedback's Finish made its to-do but then said only "Saved.", covering
// the to-do's own "Added to this week" (with its Undo). The commit hook now says when it made a to-do, and Finish then
// leaves the summary's "Saved." out. The browser walk is tests/tools/c28-commits.mjs ("Finish at the commit says
// "Added to this week"").
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const hook = readFileSync(new URL('../../src/pages/toolFocus/useCommitTodo.jsx', import.meta.url), 'utf8');
const tool = readFileSync(new URL('../../src/pages/ToughConversationStep2Coaching.jsx', import.meta.url), 'utf8');

test('B333: the commit hook answers { added } when it made a new to-do', () => {
  assert.match(hook, /return \{ added: Boolean\(made\) \};/);
});

test('B333: Finish keeps "Saved." off when a to-do was just added, and says it otherwise', () => {
  assert.match(tool, /const did = await commit\.onNext\(\);/);
  assert.match(tool, /save\('finish', \{ quiet: Boolean\(did\?\.added\) \}\)/);
  assert.match(tool, /state: quiet \? \{ decisionId: savedId \} : \{ decisionId: savedId, toast: 'Saved\.' \}/);
});
