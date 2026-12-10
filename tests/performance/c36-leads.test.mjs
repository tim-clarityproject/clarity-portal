// Cycle 36, helper "leads" (NEXT.md 10 Dec 17:22 answers 1, 2 and 7; BUILD-LIST B485, B486, B498). Invented names only.
//   B485  A single-use link made from a lead's Book a call carries the lead (BookCall.jsx's onLink), and a booking into a
//         lead with no email fills it (198's part: a trigger on coach_bookings), never replacing the lead's own.
//   B486  Time away names every calendar item with a person in it, sessions and calls alike (awayInside.js), under one
//         line: "5 sessions and 4 calls are booked inside."
//   B498  A toast that arrives on its own (the call reminder, alerts, to-do reminders) never scrolls the page
//         (toastPlace.js's `still`), so Today opens at its top with the next-call bar showing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const { awayInsideLine } = await import('../../src/content/pageLines/coach.js');
const { bookedInsideAway, insideCounts } = await import('../../src/lib/coach/awayInside.js');
const { instantAt } = await import('../../src/lib/time/index.js');

// ---------------------------------------------------------------- B485
test('B485: Make a single-use link instead carries the lead it was opened from (as More › Booking link does)', () => {
  const src = read('src/pages/coach/BookCall.jsx');
  const line = src.split('\n').find((l) => l.includes('Make a single-use link instead</TextLink>'));
  assert.ok(line, 'the link is on Book a call');
  assert.match(line, /leadId: other \? start\?\.leadId \|\| null : null/);
  // The lead page opens Book a call with the lead's id.
  assert.match(read('src/pages/coach/LeadPage.jsx'), /navigate\('\/coach\/calendar\/book', \{ state: \{ title: bookName, kind: 'chemistry', email: lead\.email \|\| '', leadId: lead\.id \} \}\)/);
  // The link panel keeps it and saves it as lead_id.
  assert.match(read('src/pages/coach/BookCall.jsx'), /leadId: start\?\.leadId \|\| null/);
});

test('B485: 198\'s part fills an empty lead email from the booking, keeps a lead\'s own, and is safe to run twice', () => {
  const sql = read('supabase/migrations/198_no_client_move_into_a_pause.sql');
  assert.match(sql, /create or replace function public\.coach_bookings_fill_lead_email\(\)/);
  assert.match(sql, /drop trigger if exists coach_bookings_fill_lead_email on public\.coach_bookings;/);
  assert.match(sql, /after insert on public\.coach_bookings/);
  assert.match(sql, /nullif\(btrim\(coalesce\(l\.email, ''\)\), ''\) is null/);
  assert.match(sql, /l\.coach_id = new\.coach_id/);
  assert.match(sql, /set search_path = ''/);
  assert.match(sql, /record_migration\(198, /, 'folded into 198, which records itself');
  const t = read('supabase/198_no_client_move_into_a_pause_test.sql');
  assert.match(t, /rollback;/);
  assert.match(t, /a lead''s own email was replaced/);
});

// ---------------------------------------------------------------- B486
test('B486: the away line counts sessions and calls in one sentence', () => {
  assert.equal(awayInsideLine(5, 4), '5 sessions and 4 calls are booked inside.');
  assert.equal(awayInsideLine(1, 1), '1 session and 1 call are booked inside.');
  assert.equal(awayInsideLine(1), '1 session is booked inside.');
  assert.equal(awayInsideLine(3), '3 sessions are booked inside.');
  assert.equal(awayInsideLine(0, 1), '1 call is booked inside.');
  assert.equal(awayInsideLine(0, 4), '4 calls are booked inside.');
  assert.equal(awayInsideLine(0, 0), '');
});

const ZONE = 'Europe/London';
const at = (day, time, zone = ZONE) => instantAt(day, time, zone).toISOString();
const item = (id, kind, day, time, extra = {}) => ({ id, coach_id: 'c', kind, calendar: 'work', title: extra.title || id, starts_at: at(day, time), ends_at: at(day, time.replace(/^(\d\d)/, (h) => String(Number(h) + 1).padStart(2, '0'))), time_zone: ZONE, ...extra });
const NOW = Date.parse('2026-12-10T12:00:00Z');
const DATA = {
  clients: [{ id: 'p-sam', name: 'Sam Carter', time_zone: ZONE }, { id: 'p-dana', name: 'Dana Whitlow', time_zone: 'America/Chicago' }],
  groups: [{ id: 'g1', name: 'Harbour Rowing squad' }],
  sessions: [
    { id: 's1', profile_id: 'p-sam', kind: 'coaching', starts_at: at('2026-12-14', '10:00'), minutes: 60 },
    { id: 's2', profile_id: 'p-dana', kind: 'coaching', starts_at: at('2026-12-15', '16:00'), minutes: 60 },
    { id: 's-held', profile_id: 'p-sam', kind: 'coaching', starts_at: at('2026-12-16', '09:00'), minutes: 60, outcome: 'held' },
    { id: 's-out', profile_id: 'p-sam', kind: 'coaching', starts_at: at('2026-12-21', '09:00'), minutes: 60 },
  ],
  items: [
    // Dana's session has its calendar item too: it is counted once.
    item('i-dana', 'client_call', '2026-12-15', '16:00', { title: 'Dana Whitlow', session_id: 's2', profile_id: 'p-dana' }),
    item('i-disc1', 'chemistry', '2026-12-14', '14:15', { title: 'Saoirse Ní Bhriain', time_zone: 'Europe/Dublin' }),
    item('i-disc2', 'chemistry', '2026-12-17', '08:15', { title: 'Itzel Condori-Mamani', time_zone: 'America/Lima' }),
    item('i-conn', 'connection', '2026-12-16', '12:30', { title: 'Catch-up with Owen Pryce' }),
    item('i-guests', 'event', '2026-12-18', '11:00', { title: 'Board prep with Tessaline' }),
    item('i-own', 'own_time', '2026-12-14', '13:00', { title: 'Writing' }),
    item('i-nobody', 'event', '2026-12-17', '15:00', { title: 'Dentist' }),
    item('i-hold', 'hold', '2026-12-17', '16:00', { title: 'Held' }),
    item('i-gone', 'chemistry', '2026-12-15', '09:00', { title: 'Removed caller', removed: true }),
    item('i-after', 'chemistry', '2026-12-21', '09:00', { title: 'After the away' }),
  ],
  invited: [{ id: 'gg1', item_id: 'i-guests', coach_id: 'c', name: 'Mira Tessaline', reply: 'none' }],
};

test('B486: every item with a person in it inside the away, sessions and calls, earliest first', () => {
  const list = bookedInsideAway(DATA, { from: '2026-12-14', to: '2026-12-18', coachZone: ZONE, now: NOW });
  assert.deepEqual(list.map((x) => [x.kind, x.who]), [
    ['session', 'Sam Carter'],
    ['call', 'Saoirse Ní Bhriain'],
    ['session', 'Dana Whitlow'],
    ['call', 'Catch-up with Owen Pryce'],
    ['call', 'Itzel Condori-Mamani'],
    ['call', 'Board prep with Tessaline'],
  ]);
  assert.deepEqual(insideCounts(list), { sessions: 2, calls: 4 });
  assert.equal(awayInsideLine(2, 4), '2 sessions and 4 calls are booked inside.');
  const disc = list.find((x) => x.who === 'Saoirse Ní Bhriain');
  assert.equal(disc.label, 'Discovery call');
  assert.equal(disc.itemId, 'i-disc1');
  assert.equal(disc.sessionId, null);
  assert.equal(disc.day, '2026-12-14');
  assert.equal(list.find((x) => x.who === 'Dana Whitlow').sessionId, 's2', 'a session opens its own panel by its id');
  assert.equal(list.find((x) => x.who === 'Board prep with Tessaline').label, '', 'an item with guests needs no kind');
});

test('B486: nothing in the past, nothing outside the days, nothing without a person', () => {
  const later = bookedInsideAway(DATA, { from: '2026-12-14', to: '2026-12-18', coachZone: ZONE, now: Date.parse(at('2026-12-16', '00:00')) });
  assert.deepEqual(later.map((x) => x.who), ['Catch-up with Owen Pryce', 'Itzel Condori-Mamani', 'Board prep with Tessaline']);
  assert.deepEqual(bookedInsideAway(DATA, { from: '2026-12-19', to: '2026-12-20', coachZone: ZONE, now: NOW }), []);
  assert.deepEqual(bookedInsideAway(DATA, { from: '2026-12-18', to: '2026-12-14', coachZone: ZONE, now: NOW }), []);
});

test('B486: the days are the coach\'s own (Joaquín in Chicago: a 08:15 Lima call on Thu 17 Dec is his 07:15, the 17th)', () => {
  const list = bookedInsideAway(DATA, { from: '2026-12-17', to: '2026-12-17', coachZone: 'America/Chicago', now: NOW });
  assert.ok(list.some((x) => x.who === 'Itzel Condori-Mamani'));
  // Sam's Monday 10:00 London is Monday 04:00 in Chicago: outside a Thursday away.
  assert.ok(!list.some((x) => x.who === 'Sam Carter'));
});

test('B486: Settings › Away and cover uses it, and a call opens its own panel on the calendar', () => {
  const src = read('src/pages/coach/Settings.jsx');
  assert.match(src, /bookedInsideAway\(\{ items: calItems, sessions, invited: calGuests, clients, groups, bookings \}/);
  assert.match(src, /awayInsideLine\(counts\.sessions, counts\.calls\)/);
  assert.match(src, /ensureCalRange\(userId, f, t\)/);
  assert.match(src, /\/coach\/calendar\?day=\$\{encodeURIComponent\(x\.day\)\}&item=\$\{encodeURIComponent\(x\.itemId\)\}/);
  assert.doesNotMatch(src, /sessionsInPause/);
  const deep = read('src/pages/coach/calendarWhatHappened.jsx');
  assert.match(deep, /const callItem = id && !s \?/);
});

// ---------------------------------------------------------------- B498
test('B498: a still toast never scrolls the page or a panel to make its room', () => {
  const place = read('src/components/design/toastPlace.js');
  assert.match(place, /export function placeToast\(\{ region, toast, layer, still = false \}\)/);
  // B514 (cycle 37): the room's scroll is given back when the toast goes (scrolledBack), still never scrolled at all.
  assert.match(place, /if \(!still\) \{ scrolledBack\(PAGE\(\), need, smooth, undo\); window\.scrollBy\(/);
  assert.match(place, /if \(!still\) \{ scrolledBack\(sc, need, smooth, undo\); sc\.scrollBy\(/);
  assert.equal((place.match(/\.scrollBy\(/g) || []).length, 2, 'no other scroll');
  const toast = read('src/components/design/Toast.jsx');
  assert.match(toast, /show: \(message, \{ keepUndo = false, still = false \} = \{\}\)/);
  assert.match(toast, /still: stillRef\.current/);
});

test('B498: the call reminder, alerts and to-do reminders are still toasts', () => {
  const app = read('src/pages/coach/CoachApp.jsx');
  assert.match(app, /toast\.show\(`Your call with \$\{c\.name\} starts at [^`]+`, \{ still: true \}\)/);
  assert.match(app, /toast\.show\(shown\.length === 1 \? title\(shown\[0\]\) : [^;]+, \{ still: true \}\);/);
  assert.match(app, /toast\.show\(data\.length === 1 \? data\[0\]\.title : [^;]+, \{ still: true \}\);/);
});
