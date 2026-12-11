// Cycle 41, helper client: B579 (05:22 answer 11) and the shared lasting checks of B582's toast rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { midSentence, scriptText } from '../../src/lib/feedback/model.js';

test('B579: can, could, would, may and might read lower case mid-sentence in the need', () => {
  assert.equal(scriptText({ need: 'Could the figures reach me by Thursday?' }), 'So, what I need from you is could the figures reach me by Thursday?');
  for (const w of ['Can', 'Could', 'Would', 'May', 'Might']) {
    assert.equal(midSentence(`${w} you send it by Friday`), `${w.toLowerCase()} you send it by Friday`, w);
  }
});

test('B579: "Will" is left as typed (it may be a name), and names and "I" still stay', () => {
  assert.equal(midSentence('Will to send it by Friday'), 'Will to send it by Friday');
  assert.equal(midSentence('Chase to check it'), 'Chase to check it');
  assert.equal(midSentence('I need it'), 'I need it');
  assert.equal(midSentence('May’s figures by Friday'), 'May’s figures by Friday', 'a possessive name keeps its capital');
});

test('B564: the to-dos line names the day the sprint’s own week ends', async () => {
  const { rollLine } = await import('../../src/lib/performance/sprintPage.js');
  // A sprint started on Friday 4 Dec runs Friday to Thursday: its week 2 ends on Thursday 17 Dec.
  assert.equal(rollLine({ week: { start: '2026-12-11', end: '2026-12-17' } }), 'Anything not done by Thursday rolls into next week.');
  assert.equal(rollLine({ week: { start: '2026-12-07', end: '2026-12-13' } }), 'Anything not done by Sunday rolls into next week.');
  assert.equal(rollLine(null), 'Anything not done by Sunday rolls into next week.');
});

test('B564: the sprint page draws the line from rollLine, never a fixed "by Sunday"', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../src/pages/performance/PerformanceSprint.jsx', import.meta.url), 'utf8');
  assert.match(src, /line=\{rollLine\(view\)\}/);
  assert.doesNotMatch(src, /by Sunday rolls/);
});
