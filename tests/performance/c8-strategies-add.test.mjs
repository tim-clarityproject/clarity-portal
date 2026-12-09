// The long Strategies screen (cycle 8, coachb; NEXT.md 8 Dec 14:22 §3, "yes to both"): in Build your plan, with more
// than one Outcome Objective, every section has an "Add a Strategy" row that opens its box only when tapped (Todoist's
// add task under each section), so the screen never opens on a column of empty boxes; and the Objective's name over its
// section is 16px in the text colour, not the 13px grey label. The browser check is tests/ipp/build-plan.mjs.
//
//   node --import ./tests/scores/register.mjs --test tests/performance/c8-strategies-add.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('ListRows: with boxWaits, an empty list shows only its add, and the add opens the box', () => {
  const rows = read('src/components/design/ListRows.jsx');
  assert.match(rows, /boxWaits = false,/, 'off unless asked, so every other list keeps its box when empty');
  assert.match(rows, /const boxShown = !addOpens \|\| \(items\.length === 0 && !boxWaits\) \|\| boxOpen;/);
  assert.match(rows, /\(items\.length > 0 \|\| \(addOpens && boxWaits\)\) && !\(addOpens && boxShown\)/, 'the add shows on an empty waiting list');
  assert.match(rows, /onClick=\{\(\) => \(boxShown \? commit\(\) : openBox\(\)\)\}/, 'tapping the add opens and focuses the box');
  assert.match(rows, /if \(empty\) setBoxOpen\(false\)/, 'leaving an empty box closes it again');
  assert.match(rows, /e\.key !== 'Enter'[\s\S]{0,160}commit\(\)/, 'Enter still adds and keeps the box');
});

test('Build your plan: each section waits behind "Add a Strategy" when there is more than one', () => {
  const b = read('src/pages/performance/PlanBuilder.jsx');
  const list = /<ListRows\s+label=\{o \? `Strategies for[\s\S]*?\/>/.exec(b)?.[0] || '';
  assert.ok(list, 'the Strategies sections use ListRows');
  assert.match(list, /addLabel="Add a Strategy"/);
  assert.match(list, /\baddOpens\b/);
  assert.match(list, /boxWaits=\{sections\.length > 1\}/);
  assert.match(list, /addName=\{o && sections\.length > 1 \? `Add a Strategy for \$\{o\.name\.trim\(\)\}` : undefined\}/, 'each add says whose section it is (design check duplicate)');
});

test('The Objective\'s name over its section is 16px in the text colour, not the small grey label', () => {
  const b = read('src/pages/performance/PlanBuilder.jsx');
  assert.match(b, /<h3 className="plan-strategy-head">/);
  assert.doesNotMatch(b, /ds-label plan-strategy-head/);
  const css = read('src/pages/performance/performance.css');
  const rule = /\.ui-root \.plan-strategy-head \{([\s\S]*?)\}/.exec(css)?.[1] || '';
  assert.match(rule, /font-size: var\(--fs-body\);/);
  assert.match(rule, /color: var\(--text\);/);
  assert.match(read('src/styles/tokens.css'), /--fs-body: calc\(16 \* var\(--u\)\);/, '--fs-body is 16px, growing with the text size');
});
