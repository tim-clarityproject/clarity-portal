// B130 (cycle 6 sweep): a saved tool's name made from its first answer was cut mid-word with no "…" ("…COMMITTEE:
// DÉCISIO" on the Pressure plan, Meeting planner and Pre-mortem summaries and their My plans rows), and a quoted answer
// in a to-do ended "…Lisbon fun…". Names and quotes now end at the last whole word, with "…".
//
//   node --import ./tests/scores/register.mjs --test tests/performance/title-cut-at-word.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cutAtWord, quote, titleFrom } from '../../src/lib/draft6Tools/shared.js';
import { titleOf as pressureTitle } from '../../src/lib/draft6Tools/pressurePlan.js';

const LONG = 'Quarterly risk review with the investment committee: décision on the Lisbon fund';

test('a long first answer becomes a name that ends at a whole word, with "…", at most 60 characters', () => {
  const t = titleFrom(LONG, 'x');
  assert.ok(t.length <= 60, t);
  assert.equal(t, 'Quarterly risk review with the investment committee:…'.replace(':…', '…'));
  assert.ok(t.endsWith('…'));
  assert.doesNotMatch(t, /décisi…$|DÉCISIO/);
});

test('short answers and the fallback are kept as they are', () => {
  assert.equal(titleFrom('Board pitch', 'x'), 'Board pitch');
  assert.equal(titleFrom('   ', 'New pressure plan'), 'New pressure plan');
  assert.equal(pressureTitle({ moment: 'Saturday’s final' }), 'Saturday’s final');
});

test('the Pressure plan names itself the same way', () => {
  const t = pressureTitle({ moment: LONG });
  assert.ok(t.endsWith('…') && t.length <= 60);
  assert.ok(LONG.startsWith(t.slice(0, -1)), 'whole words of the answer');
});

test('a quoted answer ends at a whole word too', () => {
  const q = quote(`${LONG} before the Friday call with the partners in Lisbon`, 80);
  assert.ok(q.length <= 80, q);
  assert.ok(q.endsWith('…'));
  const words = q.slice(0, -1).split(' ');
  assert.ok(LONG.concat(' before the Friday call with the partners in Lisbon').split(' ').includes(words[words.length - 1]), q);
});

test('one very long word is still cut where it must be', () => {
  const t = cutAtWord('Supercalifragilisticexpialidocious-and-then-some-more-words-joined-up', 20);
  assert.equal(t.length, 20);
  assert.ok(t.endsWith('…'));
});
