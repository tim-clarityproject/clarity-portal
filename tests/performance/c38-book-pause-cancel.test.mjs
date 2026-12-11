// Cycle 38, helper "book": B513 (a told call's panel says "Cancel the call" with B484's two buttons), B527 (a pause still
// to come said above Move's times) and B490's open-ended pause on the session link ("Coaching is paused", Email Alex).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pauseAheadLine, pauseAheadOf } from '../../src/lib/coaching/pausedBooking.js';
import { CANCEL_CALL, cancelTellWords, CANCEL_QUIET, noticeOwned } from '../../src/lib/coach/sessionNotice.js';
import { agreementRows } from '../../src/lib/coaching/agreementRules.js';
import { LINK } from '../../src/lib/oneClick/words.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const TODAY = '2026-12-09';

test('B527: the line for a pause still to come, dated and open-ended, in B467\'s date form', () => {
  assert.equal(pauseAheadLine({ from: '2026-12-14', to: '2026-12-18' }, TODAY), 'Coaching pauses from Mon 14 Dec until Fri 18 Dec.');
  assert.equal(pauseAheadLine({ from: '2026-12-14', to: null }, TODAY), 'Coaching pauses from Mon 14 Dec.');
  assert.equal(pauseAheadLine({ from: '2026-12-28', to: '2027-01-08' }, TODAY), 'Coaching pauses from Mon 28 Dec until Fri 8 Jan 2027.');
  assert.equal(pauseAheadLine(null, TODAY), null, 'no pause, nothing');
  assert.equal(pauseAheadLine({ from: '2026-12-09', to: '2026-12-18' }, TODAY), null, 'a pause that has started is B490\'s, not this line');
});

test("B527: the client's next pause still to come, from my_agreements()", () => {
  const raw = (o) => ({ id: crypto.randomUUID(), agreement_id: crypto.randomUUID(), version: 1, status: 'signed', terms: {}, agreement_status: 'signed', ...o });
  const rows = agreementRows([raw({ paused_from: '2026-12-14', paused_to: '2026-12-18' })]);
  assert.deepEqual(pauseAheadOf(rows, TODAY), { from: '2026-12-14', to: '2026-12-18' });
  assert.deepEqual(pauseAheadOf(agreementRows([raw({ paused_from: '2026-12-14', paused_to: null })]), TODAY), { from: '2026-12-14', to: null });
  assert.equal(pauseAheadOf(agreementRows([raw({})]), TODAY), null, 'no pause');
  assert.equal(pauseAheadOf(agreementRows([raw({ paused_from: '2026-12-01', paused_to: '2026-12-18' })]), TODAY), null, 'running already');
  assert.equal(pauseAheadOf(agreementRows([raw({ status: 'sent', paused_from: '2026-12-14' })]), TODAY), null, 'unsigned');
});

test('B527: My coaching and the session link say it above the Move times', () => {
  const sessions = src('src/pages/coaching/CoachingSessions.jsx');
  assert.match(sessions, /data-line="pause-ahead">\{pauseAheadLine\(pauseAhead, dayIn\(zone\)\)\}/);
  assert.match(src('src/pages/coaching/Coaching.jsx'), /pauseAhead=\{pauseAheadOf\(deals\.agreements, today\)\}/);
  const link = src('src/pages/oneClick/OneClickPage.jsx');
  assert.match(link, /data-line="pause-ahead">\{pauseAheadLine\(ahead, today\)\}/);
  assert.ok(link.indexOf('data-line="pause-ahead"') < link.indexOf('<Picker token={token} on zone'), 'above the times');
});

test("B490: an open-ended pause's session link Move is \"Coaching is paused\", one line, Email Alex as its main action", () => {
  assert.equal(LINK.pausedTitle, 'Coaching is paused');
  assert.equal(LINK.pausedLine('Alex Morgan'), 'Ask Alex if you’d like a session.');
  const link = src('src/pages/oneClick/OneClickPage.jsx');
  assert.match(link, /title=\{LINK\.pausedTitle\} line=\{LINK\.pausedLine\(coachFirst\)\}/);
  assert.match(link, /<a className="ds-btn ds-btn--primary cc-book-go" data-action="email-coach" href=\{mail\}>\{pausedEmailWords\(coachFirst\)\}<\/a>/);
});

test('B513: a Discovery call (and any told call) is cancelled, never deleted, with B484\'s two buttons', () => {
  assert.equal(CANCEL_CALL, 'Cancel the call');
  assert.equal(cancelTellWords('Saoirse Byrne'), 'Cancel and tell Saoirse');
  assert.equal(CANCEL_QUIET, 'Cancel without telling');
  assert.ok(noticeOwned({ kind: 'chemistry' }) && noticeOwned({ kind: 'connection' }) && !noticeOwned({ kind: 'own_time' }));
  const panel = src('src/pages/coach/calendarPanels.jsx');
  assert.match(panel, /isSession \? CANCEL_SESSION : isCall \? CANCEL_CALL : removeLabel\(e\)/);
  assert.match(panel, /<CancelSessionFoot name=\{entryPerson\(e\)\}/);
  // The toast names the person, never "Discovery".
  assert.match(src('src/lib/coach/calendar.js'), /cancelledWords\(\{ name: entryPerson\(e\), tell: tellClient \}\)/);
});
