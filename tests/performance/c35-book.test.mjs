// Cycle 35, helper "book": B467 (a client can't book inside a pause; migration 195), B466 (every second time names
// its place on the coach calendar), B470 ("17:" and "9:" are the hour; the rest is in time-pick.test.mjs), B477 (a
// custom repeat's Every is picked) and B476 (a toast never sits over a sticky part that can't scroll clear of it).
// The browser half is tests/c35/book.mjs (tests/suites/run-suites.mjs `c35-book`), at 390 and 1280 on the stand-in;
// 195's own SQL test is supabase/195_no_client_booking_in_a_pause_test.sql.
//
// Run with npm run test:performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pauseOf, pausedBookingLine } from '../../src/lib/coaching/pausedBooking.js';
import * as cal from '../../src/lib/coach/calendar.js';
import { parseTyped } from '../../src/components/design/clockTimes.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const LON = 'Europe/London';
const CHI = 'America/Chicago';

// ---------------------------------------------------------------- B467
test('B467: the paused line names the pause’s last day and the coach, the year only outside this year', () => {
  assert.equal(pausedBookingLine({ to: '2027-01-15', coach: 'Alex Morgan', today: '2027-01-02' }),
    'Coaching is paused until Fri 15 Jan. Ask Alex if you’d like a session before then.');
  assert.equal(pausedBookingLine({ to: '2027-01-15', coach: 'Alex', today: '2026-12-10' }),
    'Coaching is paused until Fri 15 Jan 2027. Ask Alex if you’d like a session before then.');
  assert.equal(pausedBookingLine({ to: null, coach: 'Alex' }), 'Coaching is paused. Ask Alex if you’d like a session.');
  assert.equal(pausedBookingLine({ to: 'soon', coach: '' }), 'Coaching is paused. Ask your coach if you’d like a session.');
});

test('B467: the pause is read from each answer the database gives (the state, the link, a refused booking)', () => {
  assert.deepEqual(pauseOf({ status: 'paused', paused_from: '2026-12-01', paused_to: '2027-01-15' }), { from: '2026-12-01', to: '2027-01-15' });
  assert.deepEqual(pauseOf({ status: 'paused', paused_from: '2026-09-20', paused_to: null }), { from: '2026-09-20', to: null });
  assert.deepEqual(pauseOf({ paused: { from: '2026-09-20', to: null }, total: 20 }), { from: '2026-09-20', to: null });
  assert.equal(pauseOf({ status: 'open' }), null);
  assert.equal(pauseOf({ paused: null, none_left: false }), null);
  assert.equal(pauseOf(null), null);
});

test('B467: migration 195 tests the pause in the state, both lists of times and both bookings, never in the coach’s', () => {
  const m = read('supabase/migrations/195_no_client_booking_in_a_pause.sql');
  const fn = (name) => {
    const at = m.indexOf(`create or replace function public.${name}(`);
    assert.ok(at >= 0, name);
    return m.slice(at, m.indexOf('\n$$;', at));
  };
  assert.match(fn('my_booking_state'), /v_pause := public\._client_pause_at\(m\.profile_id, m\.coach_id, now\(\)\);[\s\S]*'status', 'paused', 'paused_from'/);
  assert.match(fn('my_booking_times'), /where public\._client_pause_at\(m\.profile_id, m\.coach_id, f\) is null/);
  assert.match(fn('link_times'), /where public\._client_pause_at\(m\.profile_id, m\.coach_id, f\) is null/);
  for (const name of ['my_session_book', 'link_book']) {
    const body = fn(name);
    // Refused before anything else is asked of the time (after the quarter-hour check), as 'too_late' is.
    assert.ok(body.indexOf("'status', 'paused'") > body.indexOf("'status', 'quarter'"), name);
    assert.ok(body.indexOf("'status', 'paused'") < body.indexOf("'status', 'none_left'"), name);
  }
  assert.match(fn('link_open'), /'paused', public\._client_pause_at\(l\.profile_id, m\.coach_id, now\(\)\)/);
  assert.match(m, /a\.paused_from <= p_day and \(a\.paused_to is null or a\.paused_to >= p_day\)/);
  assert.match(m, /at time zone public\._cal_coach_zone\(p_coach\)/);
  assert.match(m, /revoke all on function public\._client_pause_on\(uuid, date\) from public, anon, authenticated, service_role;/);
  assert.doesNotMatch(m, /function public\.booking_make\(/); // the coach still books a client in
  assert.match(m, /select public\.record_migration\(195, '195_no_client_booking_in_a_pause'\);\s*$/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /\| 195 \| `195_no_client_booking_in_a_pause` \|/);
  assert.match(read('docs/rules/go-live.md'), /195_no_client_booking_in_a_pause\.sql/);
});

test('B467: both client paths say the pause with no times, and a refused booking says it too', () => {
  const mine = read('src/pages/coaching/CoachingSessions.jsx');
  assert.match(mine, /setPause\(pauseOf\(info\?\.data\)\); setClosed\(st\); setStarts\(\[\]\)/);
  assert.match(mine, /if \(status === 'paused'\) \{ setPause\(pauseOf\(answer\.data\)\); setClosed\('paused'\)/);
  assert.match(mine, /closed === 'paused' \? pausedBookingLine\(\{ to: pause\?\.to, coach: coachName, today: dayIn\(zone\) \}\)/);
  const link = read('src/pages/oneClick/OneClickPage.jsx');
  assert.match(link, /if \(pauseOf\(b\)\) \{[\s\S]{0,400}?<Message title=\{LINK\.bookTitle\} lines=\{\[pausedBookingLine\(/);
  assert.ok(link.indexOf('if (pauseOf(b)) return') < link.indexOf('if (b.none_left) return'));
  assert.match(link, /if \(st === 'paused'\) \{ setChosen\(null\); setProblem\(pausedBookingLine\(/);
  assert.equal(cal.bookingWords('paused'), 'Coaching is paused. Ask your coach if you’d like a session.');
});

// ---------------------------------------------------------------- B466
test('B466: the coach’s own time names its place beside the client’s, never a bare 10:00', () => {
  const at = new Date('2026-12-21T16:00:00Z'); // 16:00 UK, 10:00 Chicago
  assert.equal(cal.ownTimeWords(at, CHI), '10:00 Chicago');
  assert.equal(cal.ownTimeWords(at, LON), '16:00 UK');
  assert.equal(cal.clientTimeWords(at, LON, CHI), '16:00 UK');
  const e = { key: 'jordan', type: 'item', kind: 'client_call', colour: 'client', colourClass: 'cc-cal-tile--client', title: 'Jordan Lee', startsAt: at, endsAt: new Date('2026-12-21T17:00:00Z'), minutes: 60, allDay: false, oneLine: false, fromDay: '2026-12-21', toDay: '2026-12-21', isCall: true, clientZone: LON, clientWords: cal.clientTimeWords(at, LON, CHI), sub: '', dashed: false };
  // The month's day list and the Schedule (the day list): "16:00 UK" under the name, "10:00 Chicago" as its time.
  const [day] = cal.scheduleDays([e], { days: ['2026-12-21'], coachZone: CHI, todayKey: '2026-12-10' });
  assert.equal(day.rows[0].time, '10:00 Chicago');
  assert.equal(day.rows[0].lines[0], '16:00 UK');
  // The tile: both named ("10:00 Chicago · 16:00 UK"); narrow, the client's alone.
  assert.equal(cal.entryLines(e, { coachZone: CHI }).line, '10:00 Chicago · 16:00 UK');
  assert.equal(cal.entryLines(e, { coachZone: CHI, narrow: true }).line, '16:00 UK');
  // A call in the coach's own zone keeps its plain time (no second time, nothing to tell apart).
  const same = { ...e, clientZone: null, clientWords: '' };
  assert.equal(cal.scheduleDays([same], { days: ['2026-12-21'], coachZone: CHI, todayKey: '2026-12-10' })[0].rows[0].time, '10:00');
  // The item: "Jordan’s time: 16:00 UK · your time: 10:00 Chicago."
  assert.match(read('src/pages/coach/calendarPanels.jsx'), /time: \{e\.clientWords\} · your time: \{ownTimeWords\(e\.startsAt, cal\.coachZone\)\}\./);
});

// ---------------------------------------------------------------- B470
test('B470: "17:" and "9:" are the hour (the full set is time-pick.test.mjs)', () => {
  assert.equal(parseTyped('17:'), '17:00');
  assert.equal(parseTyped('9:'), '09:00');
});

// ---------------------------------------------------------------- B477
test('B477: a custom repeat’s Every is picked (a stepper), never typed', () => {
  const p = read('src/pages/coach/calendarPanels.jsx');
  assert.match(p, /<Stepper label="Every" value=\{Math\.min\(52, Math\.max\(1, Number\(d\.interval\) \|\| 1\)\)\} min=\{1\} max=\{52\}/);
  assert.doesNotMatch(p, /<TextField label="Every"/);
  assert.doesNotMatch(p, /'Type a number from 1 to 52/);
  // The rule it makes is the same one (an interval of 1 to 52 is one the database keeps).
  assert.equal(cal.repeatOk({ every: 'week', interval: 3 }), true);
  assert.equal(cal.repeatOk({ every: 'week', interval: 53 }), false);
  assert.match(cal.calRepeatWords({ every: 'week', interval: 3 }, '2026-12-21'), /3 weeks/);
});

// ---------------------------------------------------------------- B476
test('B476: a sticky part counts as held only once stuck, or when it sticks before it can clear the toast', () => {
  const t = read('src/components/design/toastPlace.js');
  assert.match(t, /if \(cs\.position === 'fixed'\) return null;\n\s*if \(cs\.position === 'sticky' && sticksBefore\(p, cs, clearTop\)\) return null;/);
  assert.match(t, /const room = r\.top - \(base \+ top\);/);
  assert.match(t, /return clearTop != null && room < r\.bottom - clearTop;/);
  // A sideways scroller (a table's) never counts as what scrolls its rows up and down.
  assert.match(t, /const scrollsDown = \(p, cs\) => \(cs\.overflowY === 'auto' \|\| cs\.overflowY === 'scroll'\)\n\s*&& \(p\.scrollHeight > p\.clientHeight \+ 1 \|\| !\(cs\.overflowX === 'auto' \|\| cs\.overflowX === 'scroll'\)\);/);
  // The room scrolls a sticky part as a whole, and a toast held over a stuck part steps sideways, clear of it.
  assert.match(t, /needs\.set\(sc, Math\.max\(needs\.get\(sc\) \|\| 0, reachOf\(el, rect\) - top\)\);/);
  assert.match(t, /const side = \[right, left\]\.find\(/);
  // A part held beside the toast's column on a laptop is left out of the strip, the toast centred in what is left.
  assert.match(t, /under = seenUnder\(\{ left: L, right: R, top, bottom \}, region\);/);
  assert.match(t, /const left = Math\.max\(0, hr\.left, L\);/);
});
