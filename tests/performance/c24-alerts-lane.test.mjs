// Cycle 24, the alerts lane's small items (NEXT.md 9 Dec 07:22):
// FK14: a link the coach ended says so ("Alex has ended this link. Ask Alex for a new one."), with no Send my new link;
// B219: a yearly Pro member's switch reads "for the rest of your plan's year";
// B221: the waiting set-up's one black button reads "Done", with the waiting line above it;
// B204: a to-do planned for a day gone by whose deadline is today or later reads "Planned Wed 9 Dec · Due today".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LINK } from '../../src/lib/oneClick/words.js';
import { switchNote } from '../../src/lib/levels.js';
import { waitButtonWords } from '../../src/lib/coach/agreementWaits.js';
import { overdueWords, todoFacts } from '../../src/lib/coach/day.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('FK14: a coach-ended link names the coach and offers no resend', () => {
  assert.equal(LINK.coachEndedLine('Alex Morgan'), 'Alex has ended this link. Ask Alex for a new one.');
  assert.equal(LINK.coachEndedLine(''), 'Your coach has ended this link. Ask your coach for a new one.');
  const page = src('src/pages/oneClick/OneClickPage.jsx');
  assert.match(page, /link\.ended_by === 'coach'\) return <Message title=\{LINK\.endedTitle\} lines=\{\[LINK\.coachEndedLine\(link\.coach_first\)\]\} \/>/);
  const sql = src('supabase/migrations/156_coach_ended_links.sql');
  assert.match(sql, /if l\.ended_at is not null then return 'ended'; end if;/, 'the server reads it as ended, so link_renew refuses it');
  assert.match(sql, /'ended_by', case when l\.ended_at is not null then l\.ended_by end/);
  assert.match(sql, /select public\.record_migration\(156, '156_coach_ended_links'\);\s*$/);
});

test('B219: the yearly switch line is the plan\'s year, never the calendar year', () => {
  assert.equal(switchNote('year'), 'You’ll pay the difference for the rest of your plan’s year today.');
  assert.equal(switchNote('month'), 'You’ll pay the difference for the rest of this month today.');
});

test('B221: Done is the waiting set-up\'s one black button, the waiting line above it', () => {
  assert.equal(waitButtonWords('Alex', 'Lakeside Fencing Club').waiting, 'Waiting for Alex to add ‘Lakeside Fencing Club’');
  const panel = src('src/pages/coach/ClientPanels.jsx');
  assert.match(panel, /<Button variant="primary" data-action="done" data-waiting="yes" onClick=\{\(\) => finishSetUp\(\{ agreement: true \}\)\}>Done<\/Button>/);
  assert.match(panel, /data-note="waiting-for">\{waitWords\.waiting\}<\/p>\}\s*<div className="cc-panel-foot cc-setup-foot">/, 'the line comes before the foot');
  assert.doesNotMatch(panel, /\{waitWords \? waitWords\.button : 'Make their agreement'\}/);
});

test('B204: "Planned Wed 9 Dec · Due today", never "Overdue since … · Due today"', () => {
  const today = '2026-12-11';
  const t = { id: 't', title: 'Ring Hannah', planned_on: '2026-12-09', due_on: '2026-12-11' };
  assert.equal(overdueWords(t, today), '');
  assert.deepEqual(todoFacts(t, { view: 'today' }, today).slice(0, 2), ['Planned Wed 9 Dec', 'Due today']);
  assert.deepEqual(todoFacts({ ...t, due_on: '2026-12-15' }, { view: 'list' }, today).slice(0, 2), ['Planned Wed 9 Dec', 'Due Tue']);
  // Carried over to today by the app (first_planned_on kept), the same words.
  assert.deepEqual(todoFacts({ ...t, planned_on: today, first_planned_on: '2026-12-09' }, { view: 'today' }, today).slice(0, 2), ['Planned Wed 9 Dec', 'Due today']);
  // A deadline gone by is still overdue, from the earlier day.
  assert.equal(overdueWords({ ...t, due_on: '2026-12-10' }, today), 'Overdue since Wed 9 Dec');
  // No deadline: a planned day gone by is overdue as before.
  assert.equal(overdueWords({ ...t, due_on: null }, today), 'Overdue since Wed 9 Dec');
  assert.ok(!todoFacts(t, { view: 'today' }, today).some((f) => /Overdue/.test(f)));
});
