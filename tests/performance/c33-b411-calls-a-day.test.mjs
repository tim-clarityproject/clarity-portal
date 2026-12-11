// B411 (cycle 33, agree helper; Calendly's "max events per day" takes any number, or none): the calls a day goes past 5,
// picked from 1 to 12 or "No limit", on Settings › Booking and each booking page alike, and the server reads it the same
// way (193). Joaquín Hallorann, a coach in Chicago, with seven calls on Monday 16 November 2026. Invented names only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as cal from '../../src/lib/coach/calendar.js';
import { instantAt, wallClock } from '../../src/lib/time/index.js';

const LON = 'Europe/London';
const at = (day, time, zone = LON) => instantAt(day, time, zone).toISOString();
const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
// Seven 30-minute calls on Monday, one an hour from 08:00.
const seven = Array.from({ length: 7 }, (_, i) => cal.newItem({ id: `c${i}`, coachId: 'coach-1', title: `Coaching with Grace ${i}`, kind: 'client_call', place_kind: 'zoom',
  starts_at: at('2026-11-16', `${String(8 + i).padStart(2, '0')}:00`), ends_at: at('2026-11-16', `${String(8 + i).padStart(2, '0')}:30`), time_zone: LON }));
const free = (settings, extra = {}) => cal.freeTimes({ source: 'hours', minutes: 30, from: at('2026-11-16', '00:00'), to: at('2026-11-17', '00:00'), now: at('2026-11-10', '09:00'),
  coachZone: LON, settings: { working_hours: { mon: { from: '08:00', to: '18:00' } }, ...settings }, items: seven, ...extra });

test('B411: Settings’ calls a day reads 1 to 20, and "none" is No limit (null)', () => {
  assert.equal(cal.bookingLimits(null).perDay, 5, 'nothing set is 5, as before');
  assert.equal(cal.bookingLimits({ booking: { per_day: 8 } }).perDay, 8);
  assert.equal(cal.bookingLimits({ booking: { per_day: '12' } }).perDay, 12);
  assert.equal(cal.bookingLimits({ booking: { per_day: 30 } }).perDay, 20, 'kept inside 051’s bounds');
  assert.equal(cal.bookingLimits({ booking: { per_day: 'none' } }).perDay, null);
  assert.equal(cal.bookingLimits({ booking: { per_day: null } }).perDay, 5, 'an empty value is never No limit');
  assert.equal(cal.bookingLimitWords({ booking: { per_day: 'none' } }).per_day, 'No limit');
  assert.equal(cal.bookingLimitWords({ booking: { per_day: 8 } }).per_day, '8 calls');
});

test('B411, B482 n: the picker offers No limit first, then 1 to 12 calls; a 15 saved before stays in its place', () => {
  for (const key of ['per_day', 'day_limit']) {
    const words = cal.limitOptions(key, 5).map((o) => o.label);
    assert.deepEqual(words, ['No limit', ...Array.from({ length: 12 }, (_, i) => (i ? `${i + 1} calls` : '1 call'))]);
    assert.equal(cal.limitOptions(key, 5)[0].value, cal.NO_LIMIT);
    assert.equal(cal.limitOptions(key, 15)[0].label, 'No limit', 'No limit stays first with an older value in the list');
    assert.ok(cal.limitOptions(key, 15).some((o) => o.label === '15 calls'), 'a 15 saved before is still shown');
    assert.equal(cal.limitOptions(key, null).length, 13, 'No limit chosen adds nothing');
  }
});

test('B411: what each picker saves', () => {
  assert.deepEqual(cal.limitToSave({ gap: 15 }, 'per_day', '8'), { gap: 15, per_day: 8 });
  assert.deepEqual(cal.limitToSave({}, 'per_day', 'none'), { per_day: 'none' });
  const row = cal.CALL_TYPE_ROWS.find((r) => r.key === 'day_limit');
  assert.equal(cal.typeLimitToSave(row, 'none'), null);
  assert.equal(cal.typeLimitToSave(row, '8'), 8);
  assert.equal(cal.typeLimitShown(row, null), 'none');
  assert.equal(cal.typeLimitShown(row, 8), '8');
  const type = { name: 'Connection call', minutes: 30, gap_before: 15, gap_after: 15, notice_hours: 24, ahead_weeks: 4, day_limit: null };
  assert.equal(cal.callTypeProblem(type), null, 'No limit is a choice, never a mistake');
  assert.match(cal.callTypeProblem({ ...type, day_limit: 0 }), /from 1 to 20/);
});

test('B411: a coaching session (no call type) follows Settings alone: 8 offers the 8th, nothing set holds at 5, No limit always', () => {
  assert.equal(free({}).length, 0, 'nothing set: 7 calls, no 8th');
  assert.ok(free({ booking: { per_day: 8 } }).length > 0, 'Settings 8: the 8th is offered');
  const eight = [...seven, cal.newItem({ id: 'c8', coachId: 'coach-1', title: 'Coaching with Dana', kind: 'client_call', starts_at: at('2026-11-16', '16:00'), ends_at: at('2026-11-16', '16:30'), time_zone: LON })];
  assert.equal(free({ booking: { per_day: 8 } }, { items: eight }).length, 0, '8 calls: no 9th');
  assert.ok(free({ booking: { per_day: 'none' } }, { items: eight }).length > 0, 'No limit');
  assert.ok(free({ booking: { per_day: 'none' } }).every((s) => wallClock(s, LON).date === '2026-11-16'));
});

test('B411: a booking page’s own limit and Settings’, the lower; No limit on the page leaves Settings’', () => {
  const type = { id: 'ct', gap_before: 0, gap_after: 0, notice_hours: 0, ahead_weeks: 4 };
  assert.equal(free({ booking: { per_day: 8 } }, { callType: { ...type, day_limit: 3 } }).length, 0, 'the page’s 3');
  assert.ok(free({ booking: { per_day: 8 } }, { callType: { ...type, day_limit: null } }).length > 0, 'the page’s No limit, Settings’ 8');
  assert.ok(free({ booking: { per_day: 'none' } }, { callType: { ...type, day_limit: 10 } }).length > 0);
  assert.equal(cal.callsADay({ booking: { per_day: 'none' } }, { day_limit: null }), null);
  assert.equal(cal.callsADay({ booking: { per_day: 8 } }, { day_limit: 3 }), 3);
  assert.equal(cal.callsADay({ booking: { per_day: 8 } }, null), 8, 'no call type: Settings alone (never a fixed 5)');
});

// booking-0187 (cycle 38; NEXT.md 11 Dec 00:22): the coach is never refused for the calls a day; a grey line says it,
// only past Settings' number.
test('B411: the coach placing a call by hand is told the day is over only past Settings’ number, never refused', () => {
  const settings = { working_hours: { mon: { from: '08:00', to: '18:00' } }, booking: { per_day: 7 } };
  const problem = (s) => cal.callProblem({ start: at('2026-11-16', '16:00'), minutes: 30, clientZone: LON, coachZone: LON, settings: s, items: seven });
  const lines = (s) => cal.coachLimitLines({ starts: [at('2026-11-16', '16:00')], coachZone: LON, settings: s, items: seven });
  assert.equal(problem(settings), null);
  assert.deepEqual(lines(settings), ['That’s 8 calls on Mon 16 Nov. Your limit is 7.']);
  assert.deepEqual(lines({ ...settings, booking: { per_day: 8 } }), []);
  assert.deepEqual(lines({ ...settings, booking: { per_day: 'none' } }), []);
});

test('B411: 193 is written to the migration rules', () => {
  const sql = read('supabase/migrations/193_calls_a_day.sql');
  assert.match(sql, /select public\.record_migration\(193, '193_calls_a_day'\);\s*$/);
  assert.match(sql, /alter column day_limit drop not null/);
  assert.match(sql, /create or replace function public\._cal_day_cap\(p_coach uuid\)/);
  assert.match(sql, /\(v_limit is null or coalesce/);
  assert.ok(!/least\(coalesce\(p_day_limit, 5\)/.test(sql), 'p_day_limit no longer caps at 5');
  assert.match(read('supabase/193_calls_a_day_test.sql'), /193 CHECKS PASSED/);
  assert.match(read('supabase/MIGRATION_LOG.md'), /\| 193 \| `193_calls_a_day` \|.*\| ☐ \| ☐ \|/);
  assert.match(read('docs/rules/go-live.md'), /193_calls_a_day\.sql/);
  assert.match(read('scripts/go-live-migrate.sh'), /PART4="[^"]* 193( [0-9]+)*"/);
  assert.match(read('supabase/check-migrations-run.sql'), /\(193, '193_calls_a_day'/);
});
