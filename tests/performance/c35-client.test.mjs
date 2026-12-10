// Cycle 35, helper "client" (NEXT.md 10 Dec 15:22 and 12:22). Invented people only: Sam Carter (London), Grace
// Okonkwo-Hale (London), Dana (Chicago), Daniela, a guest in Dubuque. Browser: tests/c35/client.mjs.
//   B446  the straight-in saved page and the return email offer "Create my free account", the email carried over
//   B469  Home's peak moment button names the moment ("Review “World Rowing Cup regatta final”"), one line with "…"
//   B333  Meeting planner, Pressure plan and Prepare for a difficult conversation close saying where the to-do went
//   B465  the weekly debrief's commit takes a picked time (Quick add's TimePick), nothing typed
//   B478  at 390 the Dashboard's Outcome Objective value sits under its name
//   B479  a saved Monthly review shows the step its commit made, never "One next step" again straight after
//   B460  a later week's Quick add with no Strategy keeps the week, no day ("Week of Mon 14 Dec"), 197
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACCOUNT_OFFER, CREATE_ACCOUNT_HASH, accountOfferFor, offersAccount, signUpWith } from '../../src/lib/guest/straightIn.js';
import { toolReturnEmail } from '../../src/lib/email/emails.js';
import { homeCard, tidyMoment } from '../../src/lib/peakMoments/model.js';
import { commitCloseToast } from '../../src/lib/draft6Tools/commitTodo.js';
import { inWeekNoDay, ownTodoWhen, weekOfToast, weekOfWords } from '../../src/lib/performance/weekOf.js';
import { newTodoRow, sprintTodos } from '../../src/lib/performance/sprintPage.js';
import { m0SprintCalendar } from '../../src/lib/scores/index.js';
import { researchIn, shownWords } from './no-research-for-clients.test.mjs';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const HEX = 'a'.repeat(64);
const words = (doc) => JSON.stringify(doc);

// ---------------------------------------------------------------- B446
test('B446: a save with no account offers Create my free account; an account gets Sign in instead', () => {
  assert.equal(offersAccount({ saved: true, account: false }), true);
  assert.equal(offersAccount({ saved: true, account: true }), false);
  assert.equal(offersAccount({ saved: false, account: false }), false, 'only once saved');
  for (const tool of ['grow', 'give-feedback', 'prepare-conversation', 'health-check']) {
    assert.match(accountOfferFor(tool).line, /The Clarity Portal, your personal performance tool\.$/);
    assert.match(accountOfferFor(tool).sub, /^It’s free, and this .* moves into it\.$/);
  }
  assert.equal(accountOfferFor('nothing'), ACCOUNT_OFFER.grow);
  // The email goes in the router's state, never the address (fix list 4, w).
  assert.deepEqual(signUpWith('  daniela.dubuque@example.com '), { email: 'daniela.dubuque@example.com' });
});

test('B446: the page offers it under "Saved.", carrying the email, as GuestLink does; the Health Check too', () => {
  const page = read('src/pages/guest/StraightIn.jsx');
  assert.match(page, /offersAccount\(\{ saved, account \}\) && \(\s*<CalmCard line=\{accountOfferFor\(tool\)\.line\}/);
  assert.match(page, />Create my free account<\/Button>/);
  assert.match(page, /onCreate=\{\(\) => navigate\('\/auth\/sign-up', \{ state: signUpWith\(email\) \}\)\}/);
  assert.doesNotMatch(page, /sign-up\?email=/);
  // The return email's link (#create-account) goes on to Create my account; a used link goes there too, never a dead end.
  assert.match(page, /toAccount && r\.has_account !== true\) \{ navigate\('\/auth\/sign-up', \{ replace: true, state: signUpWith\(r\.email\) \}\)/);
  assert.match(page, /r\?\.error === 'used' && toAccount\) \{ navigate\('\/auth\/sign-up', \{ replace: true \}\)/);
  const hc = read('src/pages/guest/StraightHealthCheck.jsx');
  assert.match(hc, /offersAccount\(\{ saved: isSaved, account \}\)/);
  assert.match(hc, /onCreate\?\.\(email\)\}>Create my free account</);
});

test('B446: the return email offers it as a quiet link (one button per email) only with no account', () => {
  const link = `https://portal.example/t/back/${HEX}`;
  const doc = toolReturnEmail({ link, toolName: 'Get unstuck', coachName: 'Alex' });
  const flat = doc.blocks.flatMap((b) => (b.type === 'section' ? b.blocks : [b]));
  assert.equal(flat.filter((b) => b.type === 'button').length, 1, 'one button: Open my Get unstuck');
  const create = flat.find((b) => b.label === 'Create my free account');
  assert.ok(create && create.type === 'link' && create.href === `${link}${CREATE_ACCOUNT_HASH}`, words(create));
  assert.doesNotMatch(words(doc), /email=/);
  const has = toolReturnEmail({ link, toolName: 'Get unstuck', coachName: 'Alex', account: true });
  assert.doesNotMatch(words(has), /Create my free account/);
  const hc = toolReturnEmail({ link, toolName: 'Strategic Alignment Health Check', account: false });
  assert.match(words(hc), /this Health Check moves into it/);
  // The server passes 197's has_account through; before 197 it isn't said, so it's offered.
  assert.match(read('api/_toolReturn.js'), /account: taken\.has_account === true/);
});

test('B446 and B460: migration 197 is safe to run twice, keeps the outboxes server-only and records itself', () => {
  const sql = read('supabase/migrations/197_week_of_todos_and_return_account.sql');
  assert.match(sql, /alter table public\.todos add column if not exists planned_week_of date;/);
  assert.match(sql, /'has_account', exists \(select 1 from auth\.users u where lower\(btrim\(u\.email\)\) = lower\(btrim\(e\.email\)\)\)/);
  for (const fn of ['tool_link_outbox_take', 'tool_link_outbox_take_used']) {
    assert.match(sql, new RegExp(`revoke all on function public\\.${fn}\\(text\\) from public, anon, authenticated, service_role;`));
    assert.match(sql, new RegExp(`grant execute on function public\\.${fn}\\(text\\) to service_role;`));
  }
  assert.match(sql, /select public\.record_migration\(197, '197_week_of_todos_and_return_account'\);\s*$/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /\| 197 \| `197_week_of_todos_and_return_account` \|.*\| ☐ \| ☐ \|/);
  assert.match(read('docs/rules/go-live.md'), /197_week_of_todos_and_return_account/);
});

// ---------------------------------------------------------------- B469
test('B469: Home\'s peak moment button names the moment, review and lead-up alike, one line', () => {
  const m = (id, name, on) => tidyMoment({ id, name, kind: 'perform', area: 'work', startsOn: on, endsOn: on });
  const final = m('wrc', 'World Rowing Cup regatta final', '2026-12-13');
  const lead = homeCard([final], {}, '2026-12-10');
  assert.equal(lead.action.label, 'Plan for “World Rowing Cup regatta final”');
  assert.equal(lead.action.oneLine, true);
  const review = homeCard([final], {}, '2026-12-14');
  assert.equal(review.action.label, 'Review “World Rowing Cup regatta final”');
  assert.equal(review.action.oneLine, true);
  const home = read('src/pages/Home.jsx');
  assert.match(home, /className="home-act-one" aria-label=\{cardAction\.label\}/);
  assert.match(read('src/pages/home.css'), /\.home-act-one \.home-act-words \{[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap;/);
});

// ---------------------------------------------------------------- B333 widened
test('B333 widened: a commit made on this visit closes with where it went; an edit or none says Saved.', () => {
  const today = '2026-12-10';
  const dw = (k) => ({ '2026-12-11': 'Fri 11 Dec' })[k] || k;
  assert.equal(commitCloseToast({ add: true, id: 't1', date: '2026-12-10' }, { today, dayWords: dw }), 'Added to today.');
  assert.equal(commitCloseToast({ add: true, id: 't1', date: '2026-12-11', time: '09:30' }, { today, dayWords: dw }), 'Added to Fri 11 Dec.');
  assert.equal(commitCloseToast({ add: true, id: 't1', week: 2 }, { today }), 'Added to this week.');
  assert.equal(commitCloseToast({ add: true, id: 't1' }, { today }), 'Added to your backlog.');
  assert.equal(commitCloseToast({ add: true, id: 't1', date: '2026-12-11' }, { today, startId: 't1' }), null, 'made on an earlier visit');
  assert.equal(commitCloseToast({ add: false, id: null }, { today }), null);
  assert.equal(commitCloseToast(null, { today }), null);
  const flow = read('src/pages/toolFocus/DecisionFlow.jsx');
  assert.match(flow, /toast: added \|\| 'Saved\.'/);
  const prep = read('src/pages/prepareConversation/PrepareConversation.jsx');
  assert.match(prep, /toast: added \|\| 'Saved'/);
  // The Meeting planner and Pressure plan close through DecisionFlow.
  for (const f of ['src/pages/PlanMeeting.jsx', 'src/pages/IfThenPlanning.jsx']) assert.match(read(f), /<DecisionFlow /);
});

// ---------------------------------------------------------------- B465
test('B465: the weekly debrief\'s commit picks its time (TimePick), kept on Monday\'s to-do', () => {
  const page = read('src/pages/performance/WeeklyDebrief.jsx');
  assert.match(page, /time=\{answers\.mondayTime \|\| ''\}\s*onTime=\{\(mondayTime\) => change\(\{ mondayTime \}\)\}/);
  assert.match(page, /const plannedOn = own \|\| time \? pickedDay \|\| view\.mondayOn \|\| null : pickedDay;/);
  assert.match(page, /plannedOn, plannedTime \}\);/);
  const box = read('src/pages/performance/CommitTodo.jsx');
  assert.match(box, /\) : onTime && \(\s*\/\/[^\n]*\n\s*<TimePick label="Time" optional/);
});

// ---------------------------------------------------------------- B478
test('B478: on a phone an Outcome Objective\'s value moves under its name', () => {
  assert.match(read('src/pages/performance/Dashboard.jsx'), /className="dash-crow dash-crow--obj"/);
  const css = read('src/pages/performance/dashboard.css');
  const phone = css.slice(css.indexOf('/* ---------- phone ---------- */'));
  assert.match(phone, /\.dash-crow\.dash-crow--obj \{\s*grid-template-columns: minmax\(0, 1fr\);\s*grid-template-areas: "n" "v" "c";/);
});

// ---------------------------------------------------------------- B479
test('B479: a saved Monthly review shows its commit\'s step, and its offers carry no research', () => {
  const page = read('src/pages/performance/CheckIn.jsx');
  assert.match(page, /commitment=\{savedCommitment\}/);
  assert.match(page, /readCommit\(userId, `checkin:\$\{row\.month\}`\)/);
  // "Clients never see research": the tips' reasons say what a habit gives, never a study or a strength of evidence.
  assert.deepEqual(researchIn(shownWords(read('src/lib/performance/checkin.js'))), []);
});

// ---------------------------------------------------------------- B460
test('B460: a later week with no Strategy keeps the week, no day, once 197 is there; the Monday before', () => {
  assert.deepEqual(ownTodoWhen({ weekStart: '2026-12-14', today: '2026-12-10', ready: true }), { plannedOn: null, plannedWeekOf: '2026-12-14' });
  assert.deepEqual(ownTodoWhen({ weekStart: '2026-12-14', today: '2026-12-10', ready: false }), { plannedOn: '2026-12-14', plannedWeekOf: null });
  assert.deepEqual(ownTodoWhen({ weekStart: null, today: '2026-12-10', ready: true }), { plannedOn: '2026-12-10', plannedWeekOf: null }, 'this week is today');
  assert.equal(weekOfWords('2026-12-14', '2026-12-10'), 'Week of Mon 14 Dec');
  assert.equal(weekOfToast('2026-12-14', '2026-12-10'), 'Added to the week of Mon 14 Dec.');
  const row = newTodoRow({ id: 't1', text: 'Book the physio', strategyId: null, impact: 2, today: '2026-12-10', plannedWeekOf: '2026-12-14' });
  assert.equal(row.planned_on, null);
  assert.equal(row.planned_week_of, '2026-12-14');
  assert.equal(inWeekNoDay(row), true);
  assert.equal(inWeekNoDay({ ...row, planned_on: '2026-12-16' }), false, 'a picked day wins');
  assert.equal(inWeekNoDay(row, [{ todo_id: 't1' }]), false, 'a move by hand wins');
  assert.equal('planned_week_of' in newTodoRow({ id: 't2', text: 'x', strategyId: null, impact: 2, today: '2026-12-10' }), false, 'nothing sent before 197');
});

test('B460: the sprint page lists it under Later as "Week of Mon 14 Dec", then in that week with no day, unscored', () => {
  const sprint = { id: 's1', start_on: '2026-12-07', length_weeks: 4, status: 'running' };
  const calendar = m0SprintCalendar({ start: '2026-12-07', lengthWeeks: 4 }, '2026-12-10');
  const todo = { ...newTodoRow({ id: 't1', text: 'Book the physio', strategyId: null, impact: 2, today: '2026-12-10', plannedWeekOf: '2026-12-14' }), deleted_at: null };
  const d = { sprint, strategies: [], todos: [], backlogTodos: [todo], todoMoves: [], wins: [], winLinks: [] };
  const now = sprintTodos(d, calendar, 1, '2026-12-10');
  assert.equal(now.thisWeek.length, 0);
  assert.equal(now.later.length, 1);
  assert.equal(now.later[0].when, 'Week of Mon 14 Dec');
  assert.equal(now.backlog.length, 0, 'not in the Backlog');
  const then = sprintTodos(d, calendar, 2, '2026-12-14');
  assert.equal(then.thisWeek.length, 1);
  assert.equal(then.thisWeek[0].weekOf, '2026-12-14');
  assert.equal(then.total, 0, 'unscored (134)');
  // Its day picked: the day wins.
  const dated = sprintTodos({ ...d, backlogTodos: [{ ...todo, planned_on: '2026-12-16' }] }, calendar, 1, '2026-12-10');
  assert.equal(dated.later[0].weekOf, undefined);
  assert.equal(dated.later[0].plannedOn, '2026-12-16');
});

test('B460: the Backlog is read with select=* so 197 is learnt with no probe; saveTodo sends the week only with no day', () => {
  assert.match(read('src/lib/performance/pageReads.js'), /export const backlogRead = \(u\) => from\('todos'\)\.select\('\*'\)/);
  const api = read('src/lib/performance/api.js');
  assert.match(api, /rows\(backlogRead\(userId\)\)\.then\(\(r\) => \{ noteWeekOf\(r\); return r; \}\)/);
  assert.match(api, /\.\.\.\(t\.plannedWeekOf && !t\.plannedOn \? \{ planned_week_of: t\.plannedWeekOf \} : \{\}\)/);
});
