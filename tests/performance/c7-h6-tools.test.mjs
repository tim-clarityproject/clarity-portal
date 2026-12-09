// Cycle 7, h6: the client tools' and small bugs' rules, with no screen (B133, B134, C6-7, C6-8, C6-9, C6-10).
//   node --import ./tests/scores/register.mjs --test tests/performance/c7-h6-tools.test.mjs
// The screens are walked by tests/c7/h6-tools.mjs (Time audit, feedback, the Strategies sections).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMMIT_SOURCE, auditTodoText, commitOf } from '../../src/lib/draft6Tools/commitTodo.js';
import { feedbackTitle } from '../../src/lib/feedback/model.js';
import { offersPack } from '../../src/lib/coach/engagementForm.js';
import * as lv from '../../src/lib/levels.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('B133: the Time audit ends on a commit: what, the day picked, and the to-do it becomes', () => {
  assert.equal(COMMIT_SOURCE.audit, 'other_tool');
  // What was typed is the to-do; the day and its time come with it.
  assert.deepEqual(commitOf('audit', { how: '  Ask Priya to run the Monday report  ', activity: 'Monday report', action: 'Delegate', when: { date: '2026-12-10', time: '09:30' } }),
    { text: 'Ask Priya to run the Monday report', date: '2026-12-10', time: '09:30' });
  // Nothing typed: the activity and the choice made about it.
  assert.equal(commitOf('audit', { how: '', activity: 'Monday report', action: 'Delegate', when: { date: '2026-12-10' } }).text, 'Delegate “Monday report”');
  assert.equal(auditTodoText('Inbox at night', 'Stop'), 'Stop “Inbox at night”');
  assert.equal(auditTodoText('Expenses', 'Automate'), 'Automate “Expenses”');
  assert.equal(auditTodoText('Long reads', 'Defer'), 'Do “Long reads” later');
  assert.equal(auditTodoText('Long reads', null), 'Long reads');
  // No day, no time: a time without its day is never kept.
  assert.deepEqual(commitOf('audit', { how: 'x', when: { date: '', time: '09:30' } }), { text: 'x', date: '', time: '' });
  const page = read('src/pages/StopDoingAudit.jsx');
  assert.match(page, /useCommitTodo\(\{\s*tool: 'audit'/);
  assert.match(page, /if \(!when\.date\) \{\s*setWhenError\(WHEN_NEEDED\)/, 'the day can’t be skipped');
  assert.match(page, /commitTodo: cleanTodo\(todoRef\.current\)/, 'the to-do’s id is kept with the audit, so an edit never makes a second');
  assert.match(read('src/pages/StopDoingAuditSummary.jsx'), /data-field="ta-when"/);
});

test('B134: Give difficult feedback and the Time audit name themselves from the answers: no naming panel, no "My decisions"', () => {
  for (const f of ['src/pages/StopDoingAudit.jsx', 'src/pages/ToughConversationStep1Feedback.jsx', 'src/pages/ToughConversationStep2Coaching.jsx']) {
    const s = read(f);
    assert.doesNotMatch(s, /NameDialog/, `${f} has no naming panel`);
    assert.doesNotMatch(s, /My decisions/, `${f} never says My decisions`);
    assert.doesNotMatch(s, /Saved as \$\{/, `${f} says "Saved."`);
  }
  assert.equal(feedbackTitle({ observation: 'The reports have come in late three weeks running' }), 'The reports have come in late three weeks running');
  const said = 'The quarterly risk reports have come in late three weeks running and nobody said anything';
  const long = feedbackTitle({ observation: said });
  assert.ok(long.endsWith('…') && Array.from(long).length <= 60, long);
  assert.ok(said.startsWith(`${long.slice(0, -1)} `), `cut at a whole word: ${long}`);
  assert.equal(feedbackTitle({ observation: '' }), 'New difficult feedback');
});

test('C6-8: a feedback summary with no script has no empty band, and Edit is then its main button', () => {
  const s = read('src/pages/ToughConversationSummary.jsx');
  assert.doesNotMatch(s, /No script this time\./);
  assert.match(s, /\{script && \(\s*<div className="tc-script( tc-script--sum)?"/);
  assert.match(s, /\{script && \(\s*<Button variant="primary" onClick=\{copyScript\}/);
  assert.match(s, /variant=\{script \? 'outline' : 'primary'\}/);
});

test('C6-9: "Add session pack" only where there are sessions to add to', () => {
  assert.equal(offersPack({ id: 'e', kind: 'sessions' }), true);
  for (const kind of ['fixed_period', 'ongoing', 'pay_as_you_go', 'pro_bono']) assert.equal(offersPack({ id: 'e', kind }), false, kind);
  // An older engagement of another kind that already has a pack can still be topped up.
  assert.equal(offersPack({ id: 'e', kind: 'fixed_period' }, [{ engagement_id: 'e' }]), true);
  assert.equal(offersPack({ id: 'e', kind: 'fixed_period' }, [{ engagement_id: 'other' }]), false);
  assert.equal(offersPack(null), false);
  assert.match(read('src/pages/coach/ClientPage.jsx'), /\{offersPack\(engagement, packs\) && <TextLink onClick=\{\(\) => setPanel\('pack'\)\}>Add session pack<\/TextLink>\}/);
});

test('C6-7: a coached client with no agreement sent is never told the coaching "includes" the plan', () => {
  const client = lv.levelFrom({ level: 'executive', source: 'coaching', coached: true });
  assert.equal(lv.includedLine(client, 'Alex'), 'Your coaching with Alex includes the Executive plan, so there’s nothing to choose.');
  assert.equal(lv.includedLine(client, 'Alex', { agreed: false }), 'You have the Executive plan while Alex coaches you, so there’s nothing to choose.');
  assert.equal(lv.includedLine(client, '', { agreed: false }), 'You have the Executive plan while your coach coaches you, so there’s nothing to choose.');
  // Other sources never change with it.
  assert.equal(lv.includedLine(lv.levelFrom({ level: 'executive', source: 'existing' }), '', { agreed: false }), 'Your account includes every tool for good, so there’s nothing to choose.');
  assert.match(read('src/pages/account/Plan.jsx'), /includedLine\(lv, [^)]*\{ agreed \}\)/);
});

test('C6-10: a Strategies section offers one add: its box when empty, "Add a Strategy" once it has rows', () => {
  const rows = read('src/components/design/ListRows.jsx');
  assert.match(rows, /const boxShown = !addOpens \|\| \(items\.length === 0 && !boxWaits\) \|\| boxOpen;/);
  assert.match(rows, /\(items\.length > 0 \|\| \(addOpens && boxWaits\)\) && !\(addOpens && boxShown\)/);
  assert.match(read('src/pages/performance/PlanBuilder.jsx'), /addLabel="Add a Strategy"[\s\S]{0,200}addOpens/);
});
