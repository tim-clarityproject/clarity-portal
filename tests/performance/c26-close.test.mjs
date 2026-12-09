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

// B256 (cycle 26, close; NEXT.md 9 Dec 11:22 answer 2): ", early for Hannah" / ", late for Hannah" outside 07:00 to 20:00
// in the client's own time.
test('B256: a time outside the client’s 07:00 to 20:00 says early or late for them', async () => {
  const cal = await import('../../src/lib/coach/calendar.js');
  const at = (iso) => new Date(iso);
  const TOR = 'America/Toronto';
  // 11:15 UK is 6:15 am in Toronto.
  assert.equal(cal.oddHourWords(at('2026-12-11T11:15:00Z'), TOR, { minutes: 60, name: 'Hannah Brooks' }), ', early for Hannah');
  assert.equal(cal.bookWhenWords(at('2026-12-11T11:15:00Z'), 'Europe/London', TOR, { minutes: 60, name: 'Hannah Brooks' }), 'Fri 11 Dec, 11:15 UK time · 6:15 am Toronto time, early for Hannah');
  assert.deepEqual(cal.suggestionWords(at('2026-12-11T11:15:00Z'), { coachZone: 'Europe/London', clientZone: TOR, name: 'Hannah Brooks', minutes: 60 }),
    { when: 'Fri 11 Dec, 11:15', theirs: '6:15 am in Toronto, early for Hannah' });
  // 12:45 UK is 7:45 am: inside, so nothing is added and the line is as before.
  assert.equal(cal.oddHourWords(at('2026-12-10T12:45:00Z'), TOR, { minutes: 60, name: 'Hannah Brooks' }), '');
  assert.deepEqual(cal.suggestionWords(at('2026-12-10T12:45:00Z'), { coachZone: 'Europe/London', clientZone: TOR, name: 'Hannah Brooks', minutes: 60 }),
    { when: 'Thu 10 Dec, 12:45', theirs: '7:45 am for Hannah in Toronto' });
  // A 60-minute call starting 19:30 their time ends after 20:00: late. Starting 19:00 it ends at 20:00: inside.
  assert.equal(cal.oddHourWords(at('2027-01-15T00:30:00Z'), TOR, { minutes: 60, name: 'Hannah Brooks' }), ', late for Hannah');
  assert.equal(cal.oddHourWords(at('2027-01-15T00:00:00Z'), TOR, { minutes: 60, name: 'Hannah Brooks' }), '');
  // Same zone as the coach, or nobody named: nothing.
  assert.doesNotMatch(cal.bookWhenWords(at('2026-12-11T06:15:00Z'), 'Europe/London', 'Europe/London', { minutes: 60, name: 'Ava Lindqvist' }), /early|late/);
  assert.equal(cal.oddHourWords(at('2026-12-11T11:15:00Z'), TOR, { minutes: 60, name: '' }), '');
});

// B265, B255, B257 (cycle 26, close): the visitor's page shows only their own time; every FreeMonth is a picker; past the
// cut-off the coach's sign-in email stands in for an empty "Email clients see" (165).
test('B265: the visitor’s details label is the visitor’s own time alone', () => {
  const page = read('src/pages/coach/BookingPublic.jsx');
  assert.match(page, /bothTimes\(chosen, zone, zone\)/);
  assert.doesNotMatch(page, /coach_time_zone/);
});
test('B255: Book a call’s month (FreeMonth) is MonthGrid’s picker: chosen filled, today a ring', () => {
  assert.match(read('src/components/design/FreeMonth.jsx'), /<MonthGrid picker /);
  const css = read('src/components/design/blocks.css');
  assert.match(css, /\.ds-cal--picker \.ds-cal-day--today:not\(\.ds-cal-day--sel\) > span \{ background: none;/);
  assert.match(css, /\.ds-cal--picker \.ds-cal-day--sel > span \{ background: var\(--main-bg\)/);
});
test('B257: 165 falls back to the coach’s sign-in email, records itself, and is logged', () => {
  const m = read('supabase/migrations/165_coach_email_and_poll_zone.sql');
  assert.match(m, /coalesce\(nullif\(btrim\(c\.email\), ''\), nullif\(btrim\(u\.email::text\), ''\)\)/);
  assert.match(m, /select public\.record_migration\(165, '165_coach_email_and_poll_zone'\);/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /\| 165 \| `165_coach_email_and_poll_zone`/);
  assert.match(read('docs/rules/go-live.md'), /165_coach_email_and_poll_zone\.sql/);
});

// C25-POLL-ZONE (cycle 26, close; NEXT.md 9 Dec 08:22 answer 5; 165).
test('C25-POLL-ZONE: the zone saved for them first, then this browser’s choice, then the device', async () => {
  const { pollStartZone } = await import('../../src/lib/coach/pollZone.js');
  assert.equal(pollStartZone({ person_zone: 'America/Chicago', time_zone: 'Europe/London' }, 'Asia/Tokyo', 'Australia/Sydney'), 'America/Chicago');
  assert.equal(pollStartZone({ person_zone: null, time_zone: 'Europe/London' }, 'Asia/Tokyo', 'Australia/Sydney'), 'Australia/Sydney');
  assert.equal(pollStartZone({ person_zone: null, time_zone: 'Europe/London' }, 'Asia/Tokyo', null), 'Asia/Tokyo');
  const page = read('src/pages/coach/BookingPublic.jsx');
  assert.match(page, /sendPollZone\(key, zone\)/, 'the zone goes with the answer');
  assert.match(page, /rememberPollZone\(z\)/, 'remembered in the browser');
  const m = read('supabase/migrations/165_coach_email_and_poll_zone.sql');
  assert.match(m, /create or replace function public\.poll_zone\(p_key uuid, p_zone text\)/);
  assert.match(m, /not public\.zone_is_real\(p_zone\)/);
  assert.match(m, /grant execute on function public\.poll_zone\(uuid, text\) to anon, authenticated;/);
});
