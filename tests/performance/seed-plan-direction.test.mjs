// Test-side (cycle 6 sweep, K45): the test people's seeded plans (tests/personas/lib/seedPlan.mjs) save which way a
// number objective should move, as the plan builder does (builder.js: a target under its start goes down). Before,
// every seeded objective was 'up', so a lower-is-better one (start 6, target 0) read "Target reached" on the Dashboard.
//
//   node --import ./tests/scores/register.mjs --test tests/performance/seed-plan-direction.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedPlan } from '../personas/lib/seedPlan.mjs';

test('a seeded number objective whose target is under its start goes down; the others go up', async () => {
  let sql = '';
  const s = { exec: async (x) => { sql += x; return { ok: true }; }, sql: async () => [] };
  const p = { timeZone: 'Europe/London', ipp: { mission: 'm', objectives: [
    { name: 'Late projects', kind: 'number', start: 6, target: 0, months: 6 },
    { name: 'Margin', kind: 'number', start: 3.1, target: 4.5, months: 12 },
    { name: 'Two directors', kind: 'milestone', months: 9 },
  ], strategies: [[], [], []], habits: [] } };
  await seedPlan(s, 'persona-x@example.com', p, 'plan').catch(() => {});
  const rows = sql.split('insert into public.outcome_objectives').slice(1);
  assert.equal(rows.length, 3);
  assert.match(rows[0], /'Late projects'[\s\S]*'down'\);/);
  assert.match(rows[1], /'Margin'[\s\S]*'up'\);/);
  assert.match(rows[2], /'Two directors'[\s\S]*'up'\);/);
});
