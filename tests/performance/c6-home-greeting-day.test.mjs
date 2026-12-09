// Note C6 (NEXT.md 9 Dec 07:22): Home's greeting and Home's date agree. Until Tim answers the abroad question, the date
// is the app's day (getAppDay, London) and the greeting's part of the day comes from that same clock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appDayHour, getAppDay } from '../../src/lib/time/appDay.js';
import { homeGreetingAt } from '../../src/lib/performance/home.js';

test('Marcus in Chicago at 23:16 on Tuesday: Wednesday with Good morning, never Good evening', () => {
  // 23:16 CST on Tue 8 Dec is 05:16 GMT on Wed 9 Dec.
  const at = new Date('2026-12-09T05:16:00Z');
  assert.equal(getAppDay(at), '2026-12-09');
  assert.equal(appDayHour(at), 5);
  assert.equal(homeGreetingAt(at), 'Good morning');
});

test('the greeting and the date always come from one clock, every 15 minutes of a day', () => {
  const words = (h) => (h < 4 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');
  for (let m = 0; m < 24 * 60; m += 15) {
    const at = new Date(Date.UTC(2026, 11, 9, 0, m));
    const londonHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hourCycle: 'h23' }).format(at));
    assert.equal(homeGreetingAt(at), words(londonHour), at.toISOString());
    // Before 04:00 London the date is still yesterday's, and the greeting is still that evening's.
    if (londonHour < 4) assert.equal(getAppDay(at), '2026-12-08');
  }
});

test('in summer time too (London an hour ahead of UTC)', () => {
  assert.equal(homeGreetingAt(new Date('2026-07-01T11:30:00Z')), 'Good afternoon'); // 12:30 BST
  assert.equal(homeGreetingAt(new Date('2026-07-01T02:30:00Z')), 'Good evening'); // 03:30 BST: still the evening before
  assert.equal(homeGreetingAt(new Date('2026-07-01T03:30:00Z')), 'Good morning'); // 04:30 BST: the new day
});

test('Home reads the greeting from the app day\'s clock', () => {
  const home = readFileSync(new URL('../../src/pages/Home.jsx', import.meta.url), 'utf8');
  assert.match(home, /homeGreetingAt\(now\)/);
  assert.doesNotMatch(home, /homeGreeting\(hour\)/);
});
