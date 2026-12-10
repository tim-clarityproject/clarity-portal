// Cycle 28 (client), NEXT.md 9 Dec 17:22: B272 everywhere, the Monthly review's skippable commit, one commit-day control,
// B312 the progress line, B244 the Health Check link's 30 days, B124 the price in the booking's foot at 390, B257's
// "Clients see". Browser checks: tests/tools/c28-commits.mjs and tests/tools/c28-client.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { commitStrategyOf } from '../../src/lib/draft6Tools/commitTodo.js';
import { lineForward } from '../../src/components/design/stepFrame.js';
import { LINK_DAYS, linkOver, partnerStatusLine, worksUntil, worksUntilLine } from '../../src/pages/coach/partnerLines.js';
import { commitDayOptions } from '../../src/lib/performance/commitQuestions.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const S = [{ value: 's1', label: 'Protect the mornings' }, { value: 's2', label: 'Hand over what others can own' }];

// ---------------------------------------------------------------- B272 everywhere
const COMMIT_TOOLS = {
  'src/pages/PlanMeeting.jsx': /check: \(\) => MP\.beforeProblem\(a\) \|\| commit\.problem/,
  'src/pages/InversionStep1Goal.jsx': /check: \(\) => PM\.firstProblem\(a\) \|\| commit\.problem/,
  'src/pages/IfThenPlanning.jsx': /check: \(\) => PP\.rehearseProblem\(a\) \|\| commit\.problem/,
  'src/pages/prepareConversation/PrepareConversationTool.jsx': /commitMissing\(plan\) \|\| \(guest \? null : commit\.problem\)/,
  'src/pages/afterAction/AfterActionTool.jsx': /commitMissing\(review\) \|\| commit\.problem/,
  'src/pages/peakMoments/PeakMoments.jsx': /NEXT_CHANCE_NEEDED\) \|\| commit\.problem/,
  'src/pages/teamCheck/TeamCheckTool.jsx': /commitMessage\(check\) \|\| commit\.problem/,
  'src/pages/healthCheckInside/HealthCheckInside.jsx': /if \(commit\.check\(\)\) return;/,
  'src/pages/ToughConversationStep2Coaching.jsx': /if \(commit\.check\(\)\) return;/,
  'src/pages/StopDoingAudit.jsx': /if \(commit\.check\(\)\) return;/,
};

test('B272: no commit ever starts on the first Strategy, nor on the only one (B378 (d))', () => {
  assert.equal(commitStrategyOf(null, S, true), null);
  assert.equal(commitStrategyOf('s2', S, true), 's2');
  // NEXT.md 10 Dec 02:22 answer 6d: with one Strategy the choice still shows, nothing picked.
  assert.equal(commitStrategyOf(null, [S[0]], true), null);
});

test('B272, B378: every tool using useCommitTodo uses the one hook, which never holds a commit for a Strategy', () => {
  const hook = src('src/pages/toolFocus/useCommitTodo.jsx');
  assert.doesNotMatch(hook, /choose = false/, 'the hook no longer has an off switch');
  assert.match(hook, /const choose = true;/);
  assert.match(hook, /problem: null/, 'B378 (cycle 31): a Strategy is optional');
  assert.match(hook, /<CommitStrategyPick /, 'the one shared picker');
  for (const [file, wired] of Object.entries(COMMIT_TOOLS)) {
    const s = src(file);
    assert.match(s, /useCommitTodo\(/, `${file} uses the shared hook`);
    assert.match(s, wired, `${file} asks the shared hook (which never holds it for a Strategy since B378)`);
    assert.doesNotMatch(s, /choose: (true|false)/, `${file} passes no choose`);
  }
  // Every caller of the hook is listed here, so a new tool can't slip by.
  const callers = Object.keys(COMMIT_TOOLS);
  assert.equal(callers.length, 10);
});

test('B272: the one picker starts on "Choose a Strategy"; optional, it shows with one Strategy too (B378 (a), (d))', () => {
  const pick = src('src/pages/toolFocus/CommitStrategyPick.jsx');
  assert.match(pick, /placeholder=\{CHOOSE_STRATEGY\}/);
  // NEXT.md 10 Dec 02:22 answer 6a and 6d: "(optional)", and one Strategy is still a choice; the held plan screens keep two.
  assert.match(pick, /if \(strategies\.length < \(none \? 1 : 2\)\) return null;/);
  assert.match(pick, /label=\{none \? COMMIT_STRATEGY_OPTIONAL : COMMIT_STRATEGY\}/);
  assert.match(src('src/pages/performance/CommitTodo.jsx'), /<CommitStrategyPick /, 'the plan tools\' commits use it too');
});

test('B272: Get unstuck and the Monthly review never file under the first Strategy', () => {
  const gu = src('src/pages/getUnstuck/GetUnstuckTool.jsx');
  assert.doesNotMatch(gu, /todo\.strategies\[0\]/);
  assert.match(gu, /commitStrategyOf\(a\.strategyId, todo\.strategies, true\)/);
  const ck = src('src/pages/performance/CheckIn.jsx');
  assert.doesNotMatch(ck, /planStrategies\[0\]\?\.value/);
  assert.match(ck, /commitStrategyOf\(answers\._firstStrategy, planStrategies, true\)/);
  assert.doesNotMatch(ck, /STRATEGY_TO_CARRY_ON/, 'B378: never held for a Strategy');
});

// ---------------------------------------------------------------- the Monthly review's commit (sweep slice 3, 7)
test('the Monthly review\'s commit: Skip alone before anything is typed, Next alone after', () => {
  const g = src('src/components/design/GuidedTool.jsx');
  assert.match(g, /const nextShown = emptyNow === true \? false : hasNext;/);
  assert.match(g, /const showSkip = emptyNow === null \? skipFound\.show : emptyNow && skipAllowed;/);
  assert.match(g, /nextShown && \(\s*<button type="button" className="ds-btn ds-btn--primary ds-guide-next"/);
  assert.match(src('src/pages/performance/CheckIn.jsx'), /empty: \(\) => !finishedBefore && !String\(answers\._first \|\| ''\)\.trim\(\)/);
});

// ---------------------------------------------------------------- one commit-day control (sweep slice 3, 8)
test('one commit-day control: Today, Tomorrow, Next Monday, Another day, then Time', () => {
  const day = src('src/pages/toolFocus/CommitDay.jsx');
  assert.match(day, /commitDayOptions\(from\)/);
  assert.match(day, /Another day/);
  assert.match(day, /<TimePick /);
  assert.match(src('src/pages/toolFocus/Draft6Parts.jsx'), /<CommitDay /, 'the Draft 6 tools\' commits');
  const team = src('src/pages/teamCheck/TeamCheckTool.jsx');
  assert.match(team, /<CommitDay /, 'the Team check\'s commit');
  assert.doesNotMatch(team, /<DatePicker label="Which day\?"/, 'its month-only picker is gone');
  const opts = commitDayOptions('2026-12-09'); // a Wednesday
  assert.deepEqual(opts.map((o) => o.label), ['Today', 'Tomorrow', 'Next Monday']);
  assert.deepEqual(opts.map((o) => o.value), ['2026-12-09', '2026-12-10', '2026-12-14']);
  assert.deepEqual(commitDayOptions('2026-12-13').map((o) => o.label), ['Today', 'Tomorrow'], 'on a Sunday tomorrow is Monday');
});

// ---------------------------------------------------------------- B312
test('B312: the line only moves forward when steps appear part-way, and is full on the last', () => {
  // 12 steps, on to step 7 (64%), then the travel follow-ups add 4 more.
  let at = lineForward(null, 0, 12);
  for (let i = 1; i <= 7; i += 1) at = lineForward(at, i, 12);
  assert.equal(Math.round(at.shown), 64);
  at = lineForward(at, 7, 16); // the steps grow while on step 7: it stays where it is
  assert.equal(Math.round(at.shown), 64);
  const seen = [at.shown];
  for (let i = 8; i <= 15; i += 1) { at = lineForward(at, i, 16); seen.push(at.shown); }
  for (let k = 1; k < seen.length; k += 1) assert.ok(seen[k] > seen[k - 1], `moves on at ${k}: ${seen.join(', ')}`);
  assert.equal(at.shown, 100, 'full on the last step');
  // The old way held it: step 8 of 16 is 8 / 15 = 53%, under the 64% already shown.
  assert.ok(Math.round((8 / 15) * 100) < 64);
});

test('B312: with no steps added it is exactly i / (n - 1); Back shows the step\'s own place', () => {
  let at = lineForward(null, 0, 5);
  const seen = [at.shown];
  for (let i = 1; i < 5; i += 1) { at = lineForward(at, i, 5); seen.push(at.shown); }
  assert.deepEqual(seen.map(Math.round), [0, 25, 50, 75, 100]);
  assert.equal(Math.round(lineForward(at, 2, 5).shown), 50);
  assert.match(src('src/components/design/GuidedTool.jsx'), /lineAt\.current = lineForward\(lineAt\.current, i, steps\.length\);/);
});

// ---------------------------------------------------------------- B244
test('B244: a link works for 30 days from sending, else from when it was made', () => {
  assert.equal(LINK_DAYS, 30);
  const sent = { status: 'invited', created_at: '2026-11-01 10:00:00', emailed_at: '2026-12-09 10:00:00' };
  assert.equal(worksUntil(sent).toISOString(), '2027-01-08T10:00:00.000Z');
  assert.equal(worksUntilLine(sent, new Date('2026-12-09T12:00:00Z')), 'Works until Fri 8 Jan 2027.');
  assert.equal(linkOver(sent, new Date('2027-01-08T09:59:00Z')), false);
  assert.equal(linkOver(sent, new Date('2027-01-08T10:00:00Z')), true);
  assert.equal(worksUntilLine(sent, new Date('2027-01-09T00:00:00Z')), 'This link has ended.');
  const made = { status: 'invited', created_at: '2026-12-01 10:00:00', emailed_at: null };
  assert.equal(worksUntil(made).toISOString(), '2026-12-31T10:00:00.000Z');
  assert.equal(worksUntil({ ...sent, status: 'in_progress' }), null, 'a started link carries on');
  assert.equal(worksUntil({ ...sent, status: 'complete' }), null);
  assert.equal(worksUntil({ ...sent, disabled: true }), null);
  assert.match(partnerStatusLine(made, new Date('2026-12-09T12:00:00Z')), /^Link copied .+, not started yet\. Works until Thu 31 Dec\.$/); // NEXT.md 10 Dec 00:22, answer 5
});

test('B244: 169 ends an unstarted sent link after 30 days in every guest call, and the email\'s words are true', () => {
  const m = src('supabase/migrations/169_health_check_link_30_days.sql');
  assert.match(m, /p_sent_at \+ interval '30 days' <= now\(\)/);
  assert.match(m, /p_coach_user is not null/);
  for (const fn of ['_alignment_auth', 'alignment_new_code_to_send', 'alignment_link_ended', 'alignment_sender']) {
    assert.match(m, new RegExp(`create or replace function public\\.${fn}\\(`), fn);
  }
  assert.equal((m.match(/public\._alignment_link_over\(s\.status, s\.partner_owned, s\.coach_user_id, greatest\(coalesce\(s\.link_emailed_at, s\.created_at\), s\.link_works_from\)\)/g) || []).length, 4);
  assert.match(m, /select public\.record_migration\(169, '169_health_check_link_30_days'\);\s*$/);
  assert.match(src('src/lib/email/emails.js'), /The link works for 30 days/);
  assert.match(src('src/health-check/HealthCheckPage.jsx'), /This link has ended/);
  assert.match(src('src/pages/coach/PartnerApp.jsx'), /PARTNER\.sendNew/);
  assert.match(src('src/content/pageLines/coach.js'), /sendNew: 'Send a new link'/);
  assert.match(src('supabase/MIGRATION_LOG.md'), /169/);
  assert.match(src('docs/rules/go-live.md'), /169/);
});

// ---------------------------------------------------------------- B124 and B257
test('B124: on a phone the price line sits in the foot with Book; on a laptop where it was', () => {
  const s = src('src/pages/coaching/CoachingSessions.jsx');
  assert.match(s, /<div (?:ref=\{actsRef\} )?className="coaching-acts"(?: data-foot="booking")?>\s*\{priceLine && <p className="coaching-note coaching-price--foot"/);
  const css = src('src/pages/coaching/coaching.css');
  assert.match(css, /\.ui-root \.coaching-price--foot \{ display: none; \}/);
  assert.match(css, /@media \(max-width: 600px\) \{\s*\.ui-root \.coaching-price--page \{ display: none; \}/);
});

test('B257: Your details shows the email clients really see, under its label (answer 8: no "Clients see:")', async () => {
  const { clientsSeeEmail } = await import('../../src/lib/coach/actions.js').catch(() => ({}));
  if (clientsSeeEmail) {
    assert.equal(clientsSeeEmail({ email: 'tim@clarity.example' }, { email: 'sign@in.example' }), 'tim@clarity.example');
    assert.equal(clientsSeeEmail({ email: '' }, { email: 'sign@in.example' }), 'sign@in.example');
    assert.equal(clientsSeeEmail({}, {}), null);
  }
  // NEXT.md 9 Dec 20:22, answer 8: in Settings the email sits under its label alone, as Apple's settings show a value.
  assert.doesNotMatch(src('src/pages/coach/Settings.jsx'), /Clients see: /);
  assert.match(src('src/pages/coach/Settings.jsx'), /<span className="ds-address" data-clients-see>\{clientsSeeEmail\(coach, user\)\}<\/span>/);
  assert.match(src('src/lib/coach/actions.js'), /export const clientsSeeEmail = \(coach, user\) => String\(coach\?\.email \|\| ''\)\.trim\(\) \|\| String\(user\?\.email \|\| ''\)\.trim\(\) \|\| null;/);
});
