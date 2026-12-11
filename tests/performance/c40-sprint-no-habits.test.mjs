// S40-1 (B558): the sprint page's Log today leads only when there is a habit to log; otherwise the daily plan leads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sprintHasHabits } from '../../src/lib/performance/sprintPage.js';

test('a running sprint with habits offers Log today', () => {
  assert.equal(sprintHasHabits({ state: 'running', habits: [{ id: 'h1' }] }), true);
});

test('a running sprint with no habits never offers Log today', () => {
  assert.equal(sprintHasHabits({ state: 'running', habits: [] }), false);
  assert.equal(sprintHasHabits({ state: 'running' }), false);
  assert.equal(sprintHasHabits({ state: 'none', habits: [{ id: 'h1' }] }), false);
  assert.equal(sprintHasHabits(null), false);
});

test('every Log today main button on the sprint page is guarded by sprintHasHabits', () => {
  const src = readFileSync(new URL('../../src/pages/performance/PerformanceSprint.jsx', import.meta.url), 'utf8');
  const buttons = src.split('\n').filter((l) => l.includes(">Log today</Button>"));
  assert.equal(buttons.length, 2);
  const guards = (src.match(/sprintHasHabits\(view\)/g) || []).length;
  assert.ok(guards >= 2, 'both Log today buttons sit behind sprintHasHabits(view)');
});
