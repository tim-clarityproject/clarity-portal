// The coach's phone bar ignores the second half of a double tap (cycle 4, found by tests/coach/flows.mjs' day-calls at
// 400px): a double tap on Send the summary sent it, its bar went, and the second tap landed on Clients in the phone bar
// that showed in its place. The bar now ignores a click's second press and any press within BAR_SHOWN_GUARD_MS of
// coming back into view, as ToolFrame's tap guard does. The browser half is day-flows.mjs' day-calls, Maya 400.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../src/pages/coach/PhoneBar.jsx', import.meta.url), 'utf8');

test('the guard is 400ms, as ToolFrame’s', () => {
  assert.match(src, /export const BAR_SHOWN_GUARD_MS = 400;/);
});

test('a second press, or one just after the bar shows again, is ignored by every item', () => {
  assert.match(src, /const tooSoon = \(e\) => \(e\?\.detail \?\? 0\) > 1 \|\| Date\.now\(\) - shownAt\.current < BAR_SHOWN_GUARD_MS;/);
  assert.match(src, /e\.preventDefault\(\);\s*if \(tooSoon\(e\)\) return;\s*closeMenu\(\);\s*navigate\(to\);/);
  assert.match(src, /data-tab="more" onClick=\{\(e\) => \{ if \(tooSoon\(e\)\) return;/);
});

test('the moment it shows again is measured on the bar itself', () => {
  assert.match(src, /new ResizeObserver\(/);
  assert.match(src, /<nav ref=\{bar\} className="cc-phonebar/);
});
