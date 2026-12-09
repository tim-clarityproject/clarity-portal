// Cycle 29, zone (NEXT.md 9 Dec 18:22): B326 (while times are offered to someone the grid's first column is their
// zone), B320 with B309 (Plan my day and Close the day lay to-dos only between every busy calendar item, a travel item
// included, and show them in Your day), B324 (one rule for offers and polls: B256's early or late words on the picked
// tile and one ask before emailing a time at night for the reader) and the Calendar week's weekend.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setShownZone } from '../../src/lib/time/shownZone.js';
import {
  busySpans, calendarEntries, nightAsk, nightSendWords, pickColumnZone, pickedEntries, pickTileWords, weekendHasSomething,
} from '../../src/lib/coach/calendar.js';
import { busyMinutesOn, freeStarts, glanceEvents, timedDay, tomorrowGlance } from '../../src/lib/coach/day.js';

const UK = 'Europe/London';
const CHI = 'America/Chicago';
const TOR = 'America/Toronto';
setShownZone(UK);

test('B326: offering to Marcus in Chicago puts Chicago in the first column; the coach’s own zone stays second', () => {
  assert.equal(pickColumnZone({ side: 'offer', person: { name: 'Marcus Webb', zone: CHI }, coachZone: UK }), CHI);
  // Someone on the coach's own clock, or with no zone, leaves the coach's chosen second column alone.
  assert.equal(pickColumnZone({ side: 'offer', person: { name: 'Priya Shah', zone: UK }, coachZone: UK }), null);
  assert.equal(pickColumnZone({ side: 'offer', person: { name: 'Ines Nomail', zone: null }, coachZone: UK }), null);
  assert.equal(pickColumnZone({ side: 'offer', person: null, coachZone: UK }), null);
  // A poll: the first person asked who lives elsewhere.
  assert.equal(pickColumnZone({ side: 'poll', people: [{ name: 'A', time_zone: UK }, { name: 'Kwame', time_zone: TOR }, { name: 'Lena', time_zone: CHI }], coachZone: UK }), TOR);
  assert.equal(pickColumnZone({ side: null, person: { zone: CHI }, coachZone: UK }), null);
});

test('B324: the picked tile says B256’s words for the reader, on their clock', () => {
  const early = new Date('2026-12-11T11:15:00Z'); // 6:15 am Toronto
  assert.equal(pickTileWords(early, { minutes: 60, coachZone: UK, people: [{ name: 'Hannah Price', zone: TOR }] }), '6:15 am in Toronto, early for Hannah');
  const late = new Date('2026-12-11T03:00:00Z'); // 9:00 pm Chicago
  assert.equal(pickTileWords(late, { minutes: 60, coachZone: UK, people: [{ name: 'Marcus Webb', zone: CHI }] }), '9:00 pm in Chicago, late for Marcus');
  const fine = new Date('2026-12-11T15:00:00Z'); // 9:00 am Chicago
  assert.equal(pickTileWords(fine, { minutes: 60, coachZone: UK, people: [{ name: 'Marcus Webb', zone: CHI }] }), '9:00 am Chicago');
  // A poll asking two people: the first elsewhere heads it, each odd reader named.
  assert.equal(pickTileWords(early, { minutes: 60, coachZone: UK, people: [{ name: 'Kwame Asante', zone: TOR }, { name: 'Lena Fischer', zone: CHI }] }), '6:15 am Toronto, early for Kwame, early for Lena');
  // The tile itself carries the words.
  const [tile] = pickedEntries([early], 60, { coachZone: UK, people: [{ name: 'Hannah Price', zone: TOR }] });
  assert.equal(tile.title, '6:15 am in Toronto, early for Hannah');
  assert.equal(tile.type, 'pick');
  // Nobody picked yet: the coach's own clock.
  assert.equal(pickedEntries([fine], 60, { coachZone: UK })[0].title, '15:00');
});

test('B324: one ask before a time at night for the reader is emailed, never a refusal', () => {
  const three = new Date('2026-12-11T09:00:00Z'); // 3:00 am Chicago
  const ask = nightAsk([three], { coachZone: UK, people: [{ name: 'Marcus Webb', zone: CHI }] });
  assert.equal(ask.words, '3:00 am is night for Marcus in Chicago. Send it anyway?');
  assert.equal(nightSendWords(ask.count), 'Send it anyway');
  const two = nightAsk([three, new Date('2026-12-12T10:30:00Z')], { coachZone: UK, people: [{ name: 'Marcus Webb', zone: CHI }] });
  assert.equal(two.words, '3:00 am and 4:30 am are night for Marcus in Chicago. Send them anyway?');
  assert.equal(nightSendWords(two.count), 'Send them anyway');
  // 22:00 is night, 06:00 isn't; a time fine for the reader asks nothing.
  assert.ok(nightAsk([new Date('2026-12-11T04:00:00Z')], { coachZone: UK, people: [{ name: 'Marcus Webb', zone: CHI }] }));
  assert.equal(nightAsk([new Date('2026-12-11T12:00:00Z')], { coachZone: UK, people: [{ name: 'Marcus Webb', zone: CHI }] }), null);
  assert.equal(nightAsk([new Date('2026-12-11T15:00:00Z')], { coachZone: UK, people: [{ name: 'Marcus Webb', zone: CHI }] }), null);
  // A reader with no zone reads the coach's clock (what the email writes): 23:00 UK asks.
  assert.equal(nightAsk([new Date('2026-12-11T23:00:00Z')], { coachZone: UK, people: [{ name: 'Sam Carter', zone: null }] }).words, '23:00 is night for Sam in UK. Send it anyway?');
});

const T = '2026-12-10'; // a Thursday
const item = (id, extra) => ({ id, coach_id: 'c', calendar: 'work', busy: true, all_day: false, removed: false, ...extra });

test('B320: Plan my day never offers a to-do a time on “Train to Leeds”, and Your day shows it', () => {
  const items = [
    item('tr', { kind: 'travel', title: 'Train to Leeds', starts_at: '2026-12-10T09:00:00Z', ends_at: '2026-12-10T11:00:00Z' }),
    item('pe', { kind: 'other', calendar: 'personal', title: 'School run', starts_at: '2026-12-10T15:00:00Z', ends_at: '2026-12-10T15:30:00Z' }),
    item('fr', { kind: 'other', title: 'Marked free', busy: false, starts_at: '2026-12-10T13:00:00Z', ends_at: '2026-12-10T14:00:00Z' }),
  ];
  const busy = [{ id: 'g1', title: 'Dentist', starts_at: '2026-12-10T12:00:00Z', ends_at: '2026-12-10T12:30:00Z' }];
  const sessions = [{ id: 's1', profile_id: 'p1', starts_at: '2026-12-10T14:00:00Z', minutes: 60, outcome: null }];
  const from = new Date('2026-12-09T00:00:00Z');
  const to = new Date('2026-12-12T00:00:00Z');
  const blocked = busyMinutesOn(busySpans({ items, sessions, busy, from, to }), T);
  const free = freeStarts({ sessions, settings: null, dayKey: T, minutes: 30, blocked });
  for (const t of ['09:00', '09:30', '10:00', '10:30', '08:45', '12:00', '14:00', '15:00']) assert.ok(!free.includes(t), `${t} is busy`);
  for (const t of ['11:00', '11:30', '12:30', '13:00', '15:30']) assert.ok(free.includes(t), `${t} is free`);
  // Without the calendar (the bug), the train was offered.
  assert.ok(freeStarts({ sessions, settings: null, dayKey: T, minutes: 30 }).includes('09:30'));
  // Your day lists the train, the school run, Google's busy time and the call in time order.
  const events = calendarEntries({ items, sessions, clients: [{ id: 'p1', name: 'Jordan Lee' }], busy }, { fromDay: T, toDay: T, coachZone: UK, showTodos: false });
  const line = timedDay({ sessions, todos: [], dayKey: T, events });
  assert.deepEqual(line.map((r) => [r.time, r.kind === 'call' ? r.session.id : r.title]),
    [['09:00', 'Train to Leeds'], ['12:00', 'Dentist'], ['13:00', 'Marked free'], ['14:00', 's1'], ['15:00', 'School run']]);
  // Close the day's Tomorrow reads the same line (B309), Google's busy time included.
  assert.ok(tomorrowGlance({ sessions, todos: [], dayKey: T, events }).timed.some((r) => r.title === 'Dentist'));
  assert.ok(glanceEvents(events, T).some((r) => r.title === 'Train to Leeds'));
});

test('B320: a span over midnight is clipped to the day', () => {
  const spans = [{ start: new Date('2026-12-09T22:00:00Z'), end: new Date('2026-12-10T07:30:00Z') }, { start: new Date('2026-12-10T23:00:00Z'), end: new Date('2026-12-11T01:00:00Z') }];
  assert.deepEqual(busyMinutesOn(spans, T), [[0, 450], [1380, 1440]]);
});

test('The week view: a weekend with something on it shows, as if Show weekends were on; a holiday mark alone doesn’t', () => {
  const sat = '2026-12-12';
  const items = [item('w', { kind: 'event', title: 'Harbour Rowing workshop', starts_at: '2026-12-12T09:00:00Z', ends_at: '2026-12-12T12:00:00Z' })];
  const entries = calendarEntries({ items }, { fromDay: sat, toDay: '2026-12-13', coachZone: UK, showTodos: false });
  assert.equal(weekendHasSomething(entries, T), true);
  assert.equal(weekendHasSomething([], T), false);
  assert.equal(weekendHasSomething([{ type: 'holiday', fromDay: sat, toDay: sat }], T), false);
  // Another week's weekend doesn't count.
  assert.equal(weekendHasSomething(entries, '2026-12-17'), false);
});
