// C15 (NEXT.md 9 Dec 07:22 item 4; cycle 24): pause, extend and end early keep their short lists as quick picks and add
// "Another date" (the month picker), and End early while a pause waits says so and cancels the pause in one step, on the
// device, the server and the stand-in alike (endEarlyPlan). pauseProblem's and endEarlyProblem's checks are kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as e from '../../src/lib/agreements/endDate.js';
import { endingEmail } from '../../src/lib/email/agreementEmails.js';

// Priya's agreement: ends Wed 17 Feb 2027 after a pause Mon 21 Dec to Fri 15 Jan (28 days on from Wed 20 Jan).
const today = '2026-12-09';
const paused = { from: '2026-12-21', to: '2027-01-15' };
const end = '2027-02-17';

test('the line End early shows while a pause waits names the client and the pause’s day', () => {
  assert.equal(e.pauseCancelLine('Priya', { from: '2027-01-15', to: '2027-02-12' }, today), 'Priya’s pause starts on Fri 15 Jan 2027. Ending early cancels it.');
  assert.equal(e.pauseCancelLine('Priya', paused, today), 'Priya’s pause starts on Mon 21 Dec. Ending early cancels it.');
  assert.equal(e.pauseCancelLine('James', paused, today), 'James’ pause starts on Mon 21 Dec. Ending early cancels it.');
  assert.equal(e.pauseCancelLine('Priya', null, today), '');
});

test('end early while a pause waits: any day from today, the pause cleared and the end back where it was', () => {
  // Before C15 a day before or inside the pause was refused, and only one Friday after it was offered.
  assert.match(e.endEarlyProblem({ on: '2026-12-31', today, end, paused }), /pause/);
  const plan = e.endEarlyPlan({ on: '2026-12-31', today, end, paused, signedEnd: '2027-01-20' });
  assert.equal(plan.ok, true);
  assert.equal(plan.cancelsPause, true);
  assert.equal(plan.end, '2027-01-20', 'the end before the pause (17 Feb less 28 days)');
  assert.deepEqual(plan.patch, { ending_on: '2026-12-31', paused_from: null, paused_to: null, ends_on: '2027-01-20' });
  // A day inside the old pause, and one after it but before the end before the pause, work too.
  assert.equal(e.endEarlyPlan({ on: '2027-01-08', today, end, paused }).ok, true);
  assert.equal(e.endEarlyPlan({ on: '2027-01-19', today, end, paused }).ok, true);
  // On or after the end before the pause: it would no longer be early.
  const late = e.endEarlyPlan({ on: '2027-01-20', today, end, paused });
  assert.equal(late.ok, false);
  assert.match(late.line, /already ends on Wed 20 Jan 2027/);
  // In the past: refused.
  assert.equal(e.endEarlyPlan({ on: '2026-12-08', today, end, paused }).ok, false);
});

test('a pause that has started keeps endEarlyProblem’s rule: the last day after it, and nothing cancelled', () => {
  const running = e.endEarlyPlan({ on: '2027-01-08', today: '2026-12-28', end, paused });
  assert.equal(running.ok, false);
  assert.match(running.line, /inside the pause/);
  const after = e.endEarlyPlan({ on: '2027-02-05', today: '2026-12-28', end, paused });
  assert.equal(after.ok, true);
  assert.equal(after.cancelsPause, false);
  assert.deepEqual(after.patch, { ending_on: '2027-02-05' });
  // No pause at all: as before.
  assert.equal(e.endEarlyPlan({ on: '2027-01-08', today, end: '2027-01-20' }).cancelsPause, false);
  assert.equal(e.endEarlyPlan({ on: '2027-01-20', today, end: '2027-01-20' }).ok, false);
});

test('Another date: the days each question may pick', () => {
  assert.equal(e.extendDayAllowed(end)('2027-02-17'), false);
  assert.equal(e.extendDayAllowed(end)('2027-02-18'), true, 'any day after the end, not only a Friday');
  assert.equal(e.pauseFromAllowed(today, end)(today), true);
  assert.equal(e.pauseFromAllowed(today, end)('2026-12-08'), false);
  assert.equal(e.pauseFromAllowed(today, end)('2027-02-17'), false);
  const to = e.pauseToAllowed('2026-12-21');
  assert.equal(to('2026-12-21'), false);
  assert.equal(to('2026-12-30'), true, 'a Wednesday is fine');
  assert.equal(to(e.longestPauseTo('2026-12-21')), true);
  assert.equal(to(e.longestPauseTo('2026-12-21').replace(/\d\d$/, (d) => String(Number(d) + 1).padStart(2, '0'))), false);
  // Every day the picker allows passes the server's own pauseProblem.
  for (const d of ['2026-12-22', '2027-01-06', e.longestPauseTo('2026-12-21')]) {
    assert.equal(e.pauseProblem({ from: '2026-12-21', to: d, today, end }), null, d);
  }
});

test('the email says the pause is off once, only when one was cancelled', () => {
  const lines = (m) => m.blocks.map((b) => b.text).join(' | ');
  assert.match(lines(endingEmail({ firstName: 'Priya', coachFirst: 'Alex', endWords: 'Thu 31 Dec', pauseFromWords: 'Mon 21 Dec' })), /Your coaching won’t pause from Mon 21 Dec after all\./);
  assert.doesNotMatch(lines(endingEmail({ firstName: 'Priya', coachFirst: 'Alex', endWords: 'Thu 31 Dec' })), /pause/);
});

test('the server and the stand-in both decide by endEarlyPlan, and the page offers Another date', () => {
  const server = readFileSync(new URL('../../api/_routes/coach-agreements.js', import.meta.url), 'utf8');
  const stand = readFileSync(new URL('../scale/stack.mjs', import.meta.url), 'utf8');
  const page = readFileSync(new URL('../../src/pages/coach/agreements/agreementPanels.jsx', import.meta.url), 'utf8');
  assert.match(server, /endEarlyPlan\(/);
  assert.match(server, /paused_from: null, paused_to: null/);
  assert.match(stand, /endEarlyPlan\(/);
  assert.match(page, /ANOTHER_DATE = 'Another date'/);
  assert.match(page, /<MonthPicker /);
  assert.match(page, /pauseCancelLine\(/);
});
