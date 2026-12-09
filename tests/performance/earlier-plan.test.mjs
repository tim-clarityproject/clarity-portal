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
  assert.deepEqual(actionLine({ type: 'measurable' }), { name: 'An action with no words', line: '', note: '' });
  assert.equal(actionLine({ action: 'Steps', type: 'measurable', current_value: 1200 }).line, '1,200 so far');
  assert.equal(actionLine({ action: 'Call', type: 'tickable' }).line, '');
});

test('the read-only old plan never says "Not done" by default: a status only where one was saved (NEXT.md 8 Dec 19:24 §4)', () => {
  assert.equal(actionLine({ action: 'Call', type: 'tickable', is_done: false }).line, '', 'never ticked in the plan: no line');
  assert.equal(actionLine({ action: 'Call', type: 'tickable', is_done: null }).line, '');
  assert.equal(actionLine({ action: 'Call', type: 'tickable', is_done: true }).line, 'Done');
  assert.equal(actionLine({ action: 'Call', type: 'tickable', reviewed_is_done: false }, { reviewed: true }).line, 'Not done', 'a review saved it so');
  assert.equal(actionLine({ action: 'Call', type: 'tickable' }, { reviewed: true }).line, '', 'a review that left it: no line');
  assert.equal(actionLine({ action: 'Roles', type: 'measurable', target_value: 6, unit: 'roles' }).line, '', 'no figure entered: never "0 of 6"');
  assert.equal(actionLine({ action: 'Roles', type: 'measurable', target_value: 6, current_value: 0, unit: 'roles' }).line, '0 of 6 roles', 'a saved 0 shows');
  const plain = earlierView({ mission: 'M', oldPlan: { title: 'M', snapshot: { strategies: [{ name: 'S', tactics: [{ action: 'A', type: 'tickable' }, { action: 'B', type: 'tickable', is_done: false }] }] } } });
  assert.ok(plain.strategies[0].actions.every((a) => !/Not done/.test(a.line)), JSON.stringify(plain.strategies[0].actions));
});

test('odd old plans still read: a version with no strategies of its own', () => {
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

// Follow-up 14, item 4 (Tim, 7 Dec): earlier versions numbered in date order, and "Start from my last plan".
test('earlier versions are numbered in date order, newest first, never 1.5 below 1.0', async () => {
  const { earlierRows } = await import('../../src/lib/performance/earlierPlan.js');
  const rows = earlierRows([
    { id: 'a', major: 1, minor: 5, kind: 'major', created_at: '2025-09-24T10:00:00', mission: 'Oldest' },
    { id: 'b', major: 1, minor: 0, kind: 'major', created_at: '2025-10-02T10:00:00', mission: 'Second' },
    { id: 'c', major: 1, minor: 1, kind: 'minor', created_at: '2025-11-01T10:00:00', mission: 'Third' },
    { id: 'd', major: 2, minor: 0, kind: 'major', created_at: '2026-01-05T10:00:00', mission: 'Newest' },
  ]);
  assert.deepEqual(rows.map((r) => [r.id, r.label]), [['d', 'Version 3.0'], ['c', 'Version 2.1'], ['b', 'Version 2.0'], ['a', 'Version 1.0']]);
  assert.deepEqual(rows.map((r) => r.id), ['d', 'c', 'b', 'a'], 'newest first');
  assert.equal(rows.at(-1).label, 'Version 1.0', 'the oldest is 1.0');
  const nums = rows.map((r) => r.major * 1000 + r.minor);
  assert.deepEqual(nums, [...nums].sort((x, y) => y - x), 'newer is always higher');
});

test('Start from my last plan fills the builder from the newest earlier version: Mission, Strategies, actions as habits', async () => {
  const { draftFromEarlier, START_FROM_LAST, FROM_LAST_ADDRESS } = await import('../../src/lib/performance/earlierPlan.js');
  assert.equal(START_FROM_LAST, 'Start from my last plan');
  assert.equal(FROM_LAST_ADDRESS, '/performance-plan/build?from=last');
  let n = 0;
  const d = draftFromEarlier({
    mission: 'Lead a calm, ambitious team',
    strategies: [{ name: 'Protect deep work' }],
    oldPlan: { title: 'My plan', snapshot: { strategies: [
      { name: 'Protect deep work', description: 'Mornings are for thinking', tactics: [{ action: 'Block 2 mornings', type: 'checkbox' }, { action: 'Read 12 books', type: 'measurable', target_value: 12 }] },
      { name: '', tactics: [{ action: 'Orphan' }] },
    ] } },
  }, () => `id${n++}`);
  assert.equal(d.mission, 'Lead a calm, ambitious team');
  assert.deepEqual(d.strategies, [{ id: 'id0', name: 'Protect deep work', description: 'Mornings are for thinking', objectiveIds: [] }]);
  assert.deepEqual(d.habits.map((h) => [h.name, h.strategyId, h.measure]), [['Block 2 mornings', 'id0', 'yes_no_weekly'], ['Read 12 books', 'id0', 'yes_no_weekly']]);
  const { habitComplete } = await import('../../src/lib/performance/builder.js');
  assert.ok(d.habits.every(habitComplete), 'each habit is ready to save as it is');
  assert.equal(draftFromEarlier({ mission: 'x' }, () => 'z'), null, 'only an earlier version');
});

test('Home: Start from my last plan in place of Build my plan, and a Mission from before is never asked for again', async () => {
  const { homeSuggestion, planSteps, quietLines } = await import('../../src/lib/performance/home.js');
  const base = { person: 'new', hasCoach: false, today: '2026-12-07', hour: 10, minute: 0, windDown: { dismissed: [] } };
  assert.equal(homeSuggestion(base).action.label, 'Build my plan');
  const from = homeSuggestion({ ...base, fromLast: true });
  assert.deepEqual(from.action, { label: 'Start from my last plan', to: '/performance-plan/build?from=last' });
  const steps = planSteps({ mission: 'Lead a calm team' });
  assert.equal(steps.find((s) => s.key === 'mission').state, 'done');
  assert.equal(steps.find((s) => s.state === 'next').key, 'objectives', 'My Mission is not Next');
  assert.equal(quietLines({ person: 'new', hasCoach: false, mission: 'Lead a calm team', joinedDaysAgo: 40 }).some((q) => q.key === 'mission'), false);
});
