// The one time picker's rules (doc item 4; BUILD-LIST T4 and F1 to F6): src/components/design/clockTimes.js, which
// TimePick.jsx draws as Google Calendar's time box. The browser half is tests/coach/time-pick.mjs.
//
// Run with npm run test:performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { QUARTER_TIMES, UNREADABLE_TIME, cleanTime, clockText, handOnPress, leaveWith, minutesOf, nearestIndex, parseTyped, startIndex, unreadableTime } from '../../src/components/design/clockTimes.js';

test('the list is every quarter hour of the day, 00:00 to 23:45', () => {
  assert.equal(QUARTER_TIMES.length, 96);
  assert.equal(QUARTER_TIMES[0], '00:00');
  assert.equal(QUARTER_TIMES[37], '09:15');
  assert.equal(QUARTER_TIMES[95], '23:45');
});

test('a time is taken as people type it', () => {
  const cases = {
    9: '09:00', '09': '09:00', 14: '14:00', 930: '09:30', '0930': '09:30', 1415: '14:15', '14:15': '14:15', '14.15': '14:15',
    '9:05': '09:05', 145: '01:45', '2pm': '14:00', '2 pm': '14:00', '2:30 pm': '14:30', '2.30PM': '14:30', '12am': '00:00',
    '12pm': '12:00', '9a': '09:00', '11p': '23:00', noon: '12:00', midnight: '00:00', ' 7 ': '07:00', 0: '00:00', '23:59': '23:59',
  };
  for (const [typed, want] of Object.entries(cases)) assert.equal(parseTyped(typed), want, `"${typed}"`);
});

test('what can’t be a time is refused, never rolled on', () => {
  for (const typed of ['', '24', '25:00', '960', '13pm', '0am', '9:6', '9:60', 'nine', 'pm', '12345', '-1', '1:2:3']) assert.equal(parseTyped(typed), null, `"${typed}"`);
});

test('B306: a short typed minute is its tens, as Google Calendar reads it, never 14:00', () => {
  assert.equal(parseTyped('14:3'), '14:30');
  assert.equal(parseTyped('9:5'), '09:50');
  assert.equal(parseTyped('9.4'), '09:40');
  assert.equal(parseTyped('2:3pm'), '14:30');
  assert.equal(leaveWith('14:3', '09:00'), '14:30');
  assert.equal(parseTyped('9'), '09:00');
  assert.equal(parseTyped('930'), '09:30');
  assert.equal(parseTyped('1430'), '14:30');
});

test('B306: words that aren’t a time are refused with a mistake line, never taken as another time', () => {
  // ("14:" was refused here until B470, cycle 35: a colon with nothing after it is now the hour, as Google takes it.)
  for (const typed of ['half two', '25', '9:6', ':30', '14::']) assert.equal(unreadableTime(typed), true, `"${typed}"`);
  for (const typed of [null, '', '  ', '14:3', '9', '2pm']) assert.equal(unreadableTime(typed), false, `"${typed}"`);
  assert.equal(UNREADABLE_TIME, 'Type a time like 14:30.');
});

test('B470: a colon with nothing after it yet is the hour, so Enter takes the highlighted time (Google Calendar)', () => {
  assert.equal(parseTyped('17:'), '17:00');
  assert.equal(parseTyped('9:'), '09:00');
  assert.equal(parseTyped('09:'), '09:00');
  assert.equal(parseTyped('9.'), '09:00');
  assert.equal(parseTyped('2:pm'), '14:00');
  assert.equal(unreadableTime('17:'), false);
  assert.equal(unreadableTime('9:'), false);
  assert.equal(leaveWith('17:', '09:00'), '17:00');
  assert.equal(handOnPress('9:', '14:00'), '09:00');
  assert.equal(nearestIndex(parseTyped('17:')), 68);
  assert.equal(parseTyped('24:'), null);
});

test('the list opens at the chosen time, else the next quarter hour from now', () => {
  assert.equal(nearestIndex('09:30'), 38);
  assert.equal(nearestIndex('09:31'), 39);
  assert.equal(nearestIndex('23:59'), 95);
  assert.equal(nearestIndex(''), -1);
  assert.equal(startIndex('14:00'), 56);
  assert.equal(startIndex('', new Date(2026, 11, 7, 10, 7)), 41); // 10:15
  assert.equal(startIndex('', new Date(2026, 11, 7, 23, 50)), 95);
});

test('a time column’s seconds are read, and the box shows 24-hour times', () => {
  assert.equal(minutesOf('09:30:00'), 570);
  assert.equal(cleanTime('09:30:00'), '09:30');
  assert.equal(cleanTime('nonsense'), '');
  assert.equal(clockText('07:05'), '07:05');
  assert.equal(clockText('19:45:00'), '19:45');
  assert.equal(clockText(''), '');
});

test('leaving the box keeps a typed time, takes off an emptied optional one, and puts back what can’t be read', () => {
  assert.equal(leaveWith(null, '10:00'), '10:00');
  assert.equal(leaveWith('930', '10:00'), '09:30');
  assert.equal(leaveWith('', '10:00', { optional: true }), '');
  assert.equal(leaveWith('', '10:00'), '10:00');
  assert.equal(leaveWith('half nine', '10:00', { optional: true }), '10:00');
});

test('cycle 32: a time typed and left by pressing Save is handed over before the press lands ("9" is 09:00)', async () => {
  const { handOnPress } = await import('../../src/components/design/clockTimes.js');
  assert.equal(handOnPress('9', '14:00'), '09:00');
  assert.equal(handOnPress('9.5', '14:00'), '09:50', 'B306: a single digit after the mark is its tens');
  assert.equal(handOnPress('24:00', '14:00'), null, 'words that aren’t a time hand nothing over');
  assert.equal(handOnPress('25:99', '14:00'), null);
  assert.equal(handOnPress(null, '14:00'), null, 'nothing typed');
  assert.equal(handOnPress('14', '14:00'), null, 'the time already there');
  assert.equal(handOnPress('', '14:00', { optional: true }), '', 'an emptied optional time is taken off');
  assert.equal(handOnPress('9', '14:00', { pickOnly: true }), null);
  assert.equal(handOnPress('9:10', '14:00', { only: ['09:00', '09:30'] }), '09:30', 'a box offering only some times takes the listed one it would on Enter');
});
