// The one-box "Where?" (NEXT.md 9 Dec 18:22, booking scenarios 0002, 0014, 0022 and 0029; Google Calendar's Location),
// and Google's own month presses in the booking benchmark.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { placesUsedBefore, typedChoice, whereSuggestions, whereWords, looksLikePhone } from '../../src/lib/coach/whereBox.js';
import { BEST, bestSteps, googleMonthPresses } from '../scenarios/benchmarks.mjs';

const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('the places used before: in-person places only, each once whatever its case, the latest first', () => {
  const places = placesUsedBefore({
    sessions: [
      { place: 'Saltash Rowing Club boathouse', starts_at: '2026-12-01T10:00:00Z' },
      { place: 'https://zoom.us/j/123', starts_at: '2026-12-08T10:00:00Z' },
      { place: 'In person', starts_at: '2026-12-08T10:00:00Z' },
      { place: 'saltash rowing club boathouse', starts_at: '2026-12-05T10:00:00Z' },
      { place: null },
    ],
    engagements: [{ place_kind: 'in_person', place: 'The Harbour office, room 2', created_at: '2026-11-01T00:00:00Z' }, { place_kind: 'phone', place: '+44 7700 900123' }],
    items: [{ location: 'Quayside café', starts_at: '2026-12-09T09:00:00Z' }, { location: 'x', meeting_link: 'https://zoom.us/j/1' }],
  });
  assert.deepEqual(places, ['Quayside café', 'saltash rowing club boathouse', 'The Harbour office, room 2']);
});

test('tapped, the box offers Zoom, both phone calls and every place used before; nothing is typed to choose them', () => {
  const all = whereSuggestions('', { places: ['Quayside café'], theirPhone: '+44 7700 900123', coachMobile: '+44 7700 900999' });
  assert.deepEqual(all.map((o) => `${o.label} · ${o.detail}`), ['Zoom · Video call', 'By phone · You call them on +44 7700 900123', 'By phone · They call you on +44 7700 900999', 'Quayside café · In person']);
  assert.deepEqual(all[2].choice, { where: 'phone', location: '+44 7700 900999', whoCalls: 'client' });
  assert.ok(whereSuggestions('', { allowNone: true }).some((o) => o.label === 'Nowhere set' && o.choice.where === null), 'a calendar event can have nowhere');
});

test('typed, the list narrows, and words that match nothing are offered as a new place, or a call to a number', () => {
  assert.deepEqual(whereSuggestions('quay', { places: ['Quayside café', 'Saltash'] }).map((o) => o.label), ['Quayside café', 'quay']);
  assert.deepEqual(whereSuggestions('Quayside café', { places: ['Quayside café'] }).map((o) => o.key), ['place-0'], 'an exact match is not offered twice');
  assert.deepEqual(whereSuggestions('video', {}).map((o) => o.key), ['zoom', 'typed']);
  const call = whereSuggestions('+1 563 555 0100', {});
  assert.deepEqual(call[call.length - 1].choice, { where: 'phone', location: '+1 563 555 0100', whoCalls: 'coach' });
  assert.equal(call[call.length - 1].detail, 'You call them on +1 563 555 0100');
});

test('left with typed words, the box keeps them as Google keeps a Location', () => {
  assert.deepEqual(typedChoice('Zoom'), { where: 'zoom', location: null, whoCalls: 'coach' });
  assert.deepEqual(typedChoice('+44 7700 900123'), { where: 'phone', location: '+44 7700 900123', whoCalls: 'coach' });
  assert.deepEqual(typedChoice('  Saltash   boathouse '), { where: 'in_person', location: 'Saltash boathouse', whoCalls: 'coach' });
  assert.equal(typedChoice('   '), null);
  assert.equal(looksLikePhone('Room 12'), false);
});

test('the box reads back what was chosen', () => {
  assert.equal(whereWords({ where: 'zoom' }), 'Zoom');
  assert.equal(whereWords({ where: 'phone', whoCalls: 'coach', location: '+44 7700 900123' }), 'By phone, you call them on +44 7700 900123');
  assert.equal(whereWords({ where: 'phone', whoCalls: 'client', location: '+44 7700 900999' }), 'By phone, they call you');
  assert.equal(whereWords({ where: 'in_person', location: 'Quayside café' }), 'Quayside café');
  assert.equal(whereWords({ where: null }), '');
});

test('Book a call and the calendar\'s Add and Edit use the one box; neither types a place in a box of its own', () => {
  const book = read('src/pages/coach/BookCall.jsx');
  assert.match(book, /<WhereBox /);
  assert.doesNotMatch(book, /label="Where is it\?"|label="Their phone number"|InlineChoice label="Where\?"/);
  const cal = read('src/pages/coach/calendarPanels.jsx');
  assert.match(cal, /<WhereBox label="Where is it\?" allowNone/);
  assert.doesNotMatch(cal, /label="Location"/);
});

test('the booking benchmark counts Google\'s own month presses, one a month from the month it opens on', () => {
  assert.equal(BEST.book.month, 1);
  assert.equal(googleMonthPresses('2026-12-09', '2026-12-30'), 0);
  assert.equal(googleMonthPresses('2026-12-09', '2027-01-18'), 1);
  assert.equal(googleMonthPresses('2026-12-09', '2027-03-30'), 3);
  assert.equal(googleMonthPresses('2026-12-09', '2026-11-30'), 0);
  // booking-0002 (in person, 90 minutes, a group, 30 Mar 2027): Google's 10, and its 3 month presses on top.
  const s = { values: { length: '90', mode: 'in_person' }, facts: {} };
  assert.equal(bestSteps('book', s) + BEST.book.month * googleMonthPresses('2026-12-09', '2027-03-30'), 13);
  assert.match(read('tests/scenarios/benchmarks.md'), /month presses/);
  assert.match(read('tests/scenarios/drivers/next/booking.mjs'), /googleMonthPresses\(today, want\.day\)/);
});
