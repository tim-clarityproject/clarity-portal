// The old plans as earlier versions of the Individual Performance Plan (fix list 5, ii; migration 084): what the
// Earlier versions list and one earlier version show, the old addresses redirected, and the links that open them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { actionLine, earlierRows, earlierView, isEarlier } from '../../src/lib/performance/earlierPlan.js';
import { missionAddress, EARLIER_PLACE } from '../../src/lib/performance/missionPlace.js';

const snapshot = {
  mission: 'Grow the team',
  strategies: [{ id: 'old-0', name: 'Hire ahead of growth' }],
  oldPlan: {
    title: 'Grow the team', archivedAt: null,
    snapshot: { strategies: [{ name: 'Hire ahead of growth', description: 'Two roles a quarter', tactics: [
      { action: 'Open roles filled', type: 'measurable', target_value: 6, unit: 'roles', current_value: 4 },
      { action: 'Monday thinking block', type: 'tickable', is_done: true },
    ] }] },
    reviews: [{ id: 'r1', createdAt: '2026-01-10T09:00:00+00:00', status: 'final', review: { strategies: [{ name: 'Hire ahead of growth', tactics: [
      { action: 'Open roles filled', type: 'measurable', target_value: 6, reviewed_value: 3, reviewed_note: 'Two offers out' },
    ] }] } }],
  },
};

test('an earlier version shows its Mission, its Strategies with their actions, and its reviews', () => {
  assert.ok(isEarlier(snapshot));
  assert.ok(!isEarlier({ mission: 'x' }));
  const v = earlierView(snapshot);
  assert.equal(v.mission, 'Grow the team');
  assert.deepEqual(v.strategies[0].actions, [{ name: 'Open roles filled', line: '4 of 6 roles', note: '' }, { name: 'Monday thinking block', line: 'Done', note: '' }]);
  assert.equal(v.strategies[0].description, 'Two roles a quarter');
  assert.deepEqual(v.reviews[0].strategies[0].actions[0], { name: 'Open roles filled', line: '3 of 6 roles', note: 'Two offers out' });
  assert.equal(earlierView({ mission: 'x' }), null);
});

test('odd old plans still read: junk strategies, an action with no target or words, a version with no strategies of its own', () => {
  assert.deepEqual(actionLine({ type: 'measurable' }), { name: 'An action with no words', line: 'No figure yet', note: '' });
  assert.equal(actionLine({ action: 'Steps', type: 'measurable', current_value: 1200 }).line, '1,200 so far');
  assert.equal(actionLine({ action: 'Call', type: 'tickable' }).line, 'Not done yet');
  const v = earlierView({ mission: 'M', strategies: [{ name: 'From the plan' }], oldPlan: { title: 'M', snapshot: { strategies: 'junk' }, reviews: 'junk' } });
  assert.deepEqual(v.strategies.map((s) => s.name), ['From the plan']);
  assert.deepEqual(v.reviews, []);
});

test('the list: earlier versions only, newest first, each with its Mission', () => {
  const rows = earlierRows([
    { id: 'a', major: 1, minor: 0, kind: 'start', created_at: '2025-01-01T10:00:00+00:00', snapshot },
    { id: 'b', major: 1, minor: 1, kind: 'minor', created_at: '2025-03-01T10:00:00+00:00', snapshot },
    { id: 'c', major: 2, minor: 0, kind: 'major', created_at: '2026-01-01T10:00:00+00:00', snapshot: { mission: 'Current plan' } },
  ]);
  assert.deepEqual(rows.map((r) => r.id), ['b', 'a']);
  assert.equal(rows[0].mission, 'Grow the team');
});

test('every old plan address goes to the Individual Performance Plan, its query and hash with it', () => {
  const app = readFileSync('src/App.jsx', 'utf8');
  for (const path of ['/personal-operating-plan', '/personal-operating-plan-edit', '/personal-operating-plan-history', '/personal-operating-plan-history/:version', '/personal-operating-plan-archived', '/personal-operating-plan-archived/:missionId', '/mission-progress-review']) {
    assert.match(app, new RegExp(`<Route path="${path.replace(/[/:]/g, (c) => `\\${c}`)}" element={<MovedTo to="/performance-plan" />} />`), path);
  }
  assert.match(app, /function MovedTo\(\{ to \}\) \{\n  const location = useLocation\(\);\n  return <Navigate to=\{\{ pathname: to, search: location\.search, hash: location\.hash \}\}/);
  assert.match(app, /path="\/performance-plan\/history\/earlier\/:id" element=\{<PlanVersion earlier \/>\}/);
  assert.doesNotMatch(app, /import\('\.\/pages\/PersonalOperatingPlan/);
});

test('the links that opened the old pages open the earlier versions', () => {
  assert.equal(missionAddress({ hasPlan: false, hasMission: true }), EARLIER_PLACE);
  assert.equal(EARLIER_PLACE, '/performance-plan/history#earlier');
  const saved = readFileSync('src/lib/savedItems.js', 'utf8');
  assert.doesNotMatch(saved, /personal-operating-plan|mission-progress-review/);
  for (const f of ['src/components/DesignHeader.jsx', 'src/pages/MyAccount.jsx']) assert.doesNotMatch(readFileSync(f, 'utf8'), /navigate\('\/personal-operating-plan/, f);
});

test('the conversion: a dry run that writes nothing, then the conversion, the owner\'s alone', () => {
  const sql = readFileSync('supabase/migrations/084_old_plans_to_versions.sql', 'utf8');
  assert.match(sql, /create or replace function public\.old_plans_preview\(\)[\s\S]*?language sql\n\s*stable/);
  assert.match(sql, /revoke all on function public\.old_plans_convert\(\) from public, anon, authenticated, service_role;/);
  assert.match(sql, /continue when exists \(select 1 from public.plan_versions where plan_id = v_plan and snapshot #>> '\{oldPlan,versionId\}' = v.id::text\)/);
  assert.match(sql, /record_migration\(84, '084_old_plans_to_versions'\)/);
});
