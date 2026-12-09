// Cycle 26, close: B259, B264, B256, B265, B257, B255 and C25-POLL-ZONE, each held here.
// B259 (cycle 26, close; NEXT.md 9 Dec 11:22 answer 1): the guided close names the running agreement and every booked
// session first, and offers "End after their last session (Fri 18 Dec)" or "End today: cancel 3 sessions and end the
// agreement". Never a silent close.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setShownZone } from '../../src/lib/time/index.js';
import { bookedAhead, closeButton, closeChoices, closeDue, runningAgreement } from '../../src/lib/coach/closeEnd.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
setShownZone('Europe/London');
const today = '2026-12-09';
const now = '2026-12-09T12:00:00Z';
const s = (id, at, more = {}) => ({ id, profile_id: 'p1', starts_at: at, minutes: 60, kind: 'coaching', ...more });
const sessions = [
  s('a', '2026-12-11T10:00:00Z'), s('b', '2026-12-18T17:00:00Z'), s('c', '2026-12-16T17:00:00Z'),
  s('old', '2026-12-01T10:00:00Z'), s('done', '2026-12-10T10:00:00Z', { outcome: 'held' }), s('other', '2026-12-12T10:00:00Z', { profile_id: 'p2' }),
];
const agreement = { id: 'ag', profile_id: 'p1', status: 'signed', ends_on: '2027-04-30', created_at: '2026-04-01' };
const versions = [{ agreement_id: 'ag', version: 1, status: 'signed', terms: { endsOn: '2027-04-30' } }];

test('the booked sessions ahead are the client’s own, still to come, earliest first', () => {
  assert.deepEqual(bookedAhead(sessions, 'p1', now).map((x) => x.id), ['a', 'c', 'b']);
});

test('a signed agreement running today is found; an ended or past one is not', () => {
  assert.equal(runningAgreement({ profileId: 'p1', agreements: [agreement], versions, todayKey: today }).end, '2027-04-30');
  assert.equal(runningAgreement({ profileId: 'p1', agreements: [{ ...agreement, status: 'ended' }], versions, todayKey: today }), null);
  assert.equal(runningAgreement({ profileId: 'p1', agreements: [{ ...agreement, ends_on: '2026-11-30' }], versions: [{ ...versions[0], terms: { endsOn: '2026-11-30' } }], todayKey: today }), null);
  assert.equal(runningAgreement({ profileId: 'p1', agreements: [{ ...agreement, status: 'draft' }], versions: [{ ...versions[0], status: 'draft' }], todayKey: today }), null);
});

test('Tim’s two choices, in his words, the last session’s day first', () => {
  const running = runningAgreement({ profileId: 'p1', agreements: [agreement], versions, todayKey: today });
  const f = closeChoices({ first: 'Oliver', booked: bookedAhead(sessions, 'p1', now), running, todayKey: today });
  assert.equal(f.ask, true);
  assert.deepEqual(f.choices.map((c) => c.label), ['End after their last session (Fri 18 Dec)', 'End today: cancel 3 sessions and end the agreement']);
  assert.equal(f.choices[0].value, 'last');
  assert.equal(f.endsAgreementOn('last'), '2026-12-18');
  assert.equal(f.endsAgreementOn('today'), today);
  assert.equal(closeButton('last', f.lastDay, today), 'Move to Past clients on Fri 18 Dec');
  assert.equal(closeButton('today', f.lastDay, today), 'Move to Past clients');
});

test('one session, no agreement: "cancel 1 session" with no agreement words', () => {
  const f = closeChoices({ first: 'Rory', booked: [s('x', '2026-12-21T10:00:00Z')], running: null, todayKey: today });
  assert.deepEqual(f.choices.map((c) => c.label), ['End after their last session (Mon 21 Dec)', 'End today: cancel 1 session']);
  assert.equal(f.endsAgreementOn('today'), null);
});

test('an agreement that ends before the last session needs no early end for "after their last session"', () => {
  const f = closeChoices({ first: 'Oliver', booked: [s('x', '2027-01-06T17:00:00Z')], running: { agreement, end: '2026-12-31' }, todayKey: today });
  assert.equal(f.endsAgreementOn('last'), null);
  assert.equal(f.choices[0].label, 'End after their last session (Wed 6 Jan 2027)');
});

test('nothing booked and nothing running: the close is one press, as before', () => {
  const f = closeChoices({ first: 'Ava', booked: [], running: null, todayKey: today });
  assert.equal(f.ask, false);
  assert.equal(closeButton('today', null, today), 'Move to Past clients');
});

test('a planned close is due on its day once the last session has passed, never before', () => {
  const p = { id: 'p1', status: 'active', getting_started: { close: { ends_on: '2026-12-18' } } };
  const last = [s('b', '2026-12-18T17:00:00Z')];
  assert.equal(closeDue({ clients: [p], sessions: last, todayKey: '2026-12-17', now: '2026-12-17T20:00:00Z' }).length, 0);
  assert.equal(closeDue({ clients: [p], sessions: last, todayKey: '2026-12-18', now: '2026-12-18T17:30:00Z' }).length, 0);
  assert.equal(closeDue({ clients: [p], sessions: last, todayKey: '2026-12-18', now: '2026-12-18T18:01:00Z' }).length, 1);
  assert.equal(closeDue({ clients: [{ ...p, status: 'past' }], sessions: [], todayKey: '2026-12-19', now }).length, 0);
});

test('the close page names what runs on before its button, and cancels through the session’s own path', () => {
  const page = read('src/pages/coach/ClosePage.jsx');
  assert.match(page, /title="Still running"/);
  assert.ok(page.indexOf('Still running') < page.indexOf('title="Outcomes"'), 'named first');
  assert.match(page, /removeSession\(userId, s\)/, 'the calendar’s own removal, so 095 tells the client');
  assert.match(page, /ask\('agreements', 'end_early'/, 'End early’s own server ask');
  assert.match(read('src/pages/coach/CoachApp.jsx'), /<DueCloses \/>/);
});

// B264 (cycle 26, close; NEXT.md 9 Dec 11:22 answer 9).
test('B264: the offer says "You can edit any of them", and a draft that reached the check reopens there', () => {
  const src = read('src/lib/agreements/questions.js');
  assert.match(src, /You can edit any of them\./);
  assert.doesNotMatch(src, /You can change any of them/);
  const builder = read('src/pages/coach/agreements/Builder.jsx');
  assert.match(builder, /atCheck && keys\.includes\('check'\) \? 'check' : keys\[0\]/);
  assert.match(builder, /seenCheck: true/);
  assert.match(builder, /if \(!asked\) go\(key, \{ replace: true \}\)/, 'the opening question is written into the address');
});
