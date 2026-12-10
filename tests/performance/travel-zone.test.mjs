// A device change never moves a person's day silently (NEXT.md 9 Dec 17:22, item 12; time-zone-safeguards.md item 10;
// SC5; migration 171). When the device's zone differs from the saved one the person is asked once per new zone, as
// Google Calendar does: "You're on Chicago time. Use Chicago time while you're there?" with "Use Chicago time" and
// "Keep UK time". The answer is kept and a used zone is the travel zone. Home's suggestion reads the person's clock,
// not the device's. Test people: p15 Tomasz (London, in Chicago), p03 Daniela (Chicago, in London), p11 Rafael (Dubai),
// p17 Hannah (Toronto). The browser walk is tests/zone-ask/walk.mjs; the database's twin supabase/171_travel_zone_test.sql.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answerZone, sameClock, zoneInUse, zoneQuestion, zoneQuestionWords } from '../../src/lib/time/travelZone.js';
import { appDayClock } from '../../src/lib/time/index.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('Tomasz (London) opens the portal in Chicago: asked once, in Google Calendar\'s words', () => {
  const q = zoneQuestion({ home: 'Europe/London', inUse: 'Europe/London', answers: {}, device: 'America/Chicago' });
  assert.equal(q.kind, 'ask');
  assert.equal(q.zone, 'America/Chicago');
  assert.equal(q.back, false);
  assert.deepEqual(zoneQuestionWords(q), {
    line: "You're on Chicago time.",
    parts: { before: "You're on ", place: 'Chicago', after: ' time.' },
    use: 'Use it',
    keep: 'Keep UK time',
    moveHours: 'Use these hours there too',
  });
});

test('Use Chicago time: Chicago is the travel zone and the day reads it; Chicago is never asked again while used', () => {
  const next = answerZone({ home: 'Europe/London', inUse: 'Europe/London', answers: {}, zone: 'America/Chicago', use: true });
  assert.deepEqual(next, { travelZone: 'America/Chicago', answers: { 'America/Chicago': 'use' } });
  assert.equal(zoneInUse('Europe/London', next.travelZone), 'America/Chicago');
  assert.equal(zoneQuestion({ home: 'Europe/London', inUse: 'America/Chicago', answers: next.answers, device: 'America/Chicago' }), null);
});

test('Keep UK time: nothing moves, and Chicago is never asked again', () => {
  const next = answerZone({ home: 'Europe/London', inUse: 'Europe/London', answers: {}, zone: 'America/Chicago', use: false });
  assert.deepEqual(next, { travelZone: null, answers: { 'America/Chicago': 'keep' } });
  assert.equal(zoneInUse('Europe/London', next.travelZone), 'Europe/London');
  assert.equal(zoneQuestion({ home: 'Europe/London', inUse: 'Europe/London', answers: next.answers, device: 'America/Chicago' }), null);
  // A new zone (Dubai) is still asked.
  assert.equal(zoneQuestion({ home: 'Europe/London', inUse: 'Europe/London', answers: next.answers, device: 'Asia/Dubai' }).kind, 'ask');
});

test('Home again after using Chicago: asked "again", and Use UK time ends the travel zone', () => {
  const q = zoneQuestion({ home: 'Europe/London', inUse: 'America/Chicago', answers: { 'America/Chicago': 'use' }, device: 'Europe/London' });
  assert.equal(q.back, true);
  assert.deepEqual(zoneQuestionWords(q), { line: "You're back on UK time.", parts: { before: "You're back on ", place: 'UK', after: ' time.' }, use: 'Use it', keep: 'Keep Chicago time', moveHours: null });
  const next = answerZone({ home: 'Europe/London', inUse: 'America/Chicago', answers: { 'America/Chicago': 'use' }, zone: 'Europe/London', use: true });
  assert.equal(next.travelZone, null);
  // The older "use" is forgotten, so a later trip to Chicago is asked again, as Google asks each time.
  assert.equal(next.answers['America/Chicago'], undefined);
  assert.equal(zoneQuestion({ home: 'Europe/London', inUse: 'Europe/London', answers: next.answers, device: 'America/Chicago' }).kind, 'ask');
});

test('Rafael (Dubai) and Hannah (Toronto) at home are never asked; a zone on the same clock is never a move', () => {
  assert.equal(zoneQuestion({ home: 'Asia/Dubai', inUse: 'Asia/Dubai', answers: {}, device: 'Asia/Dubai' }), null);
  assert.equal(zoneQuestion({ home: 'America/Toronto', inUse: 'America/Toronto', answers: {}, device: 'America/Toronto' }), null);
  assert.equal(zoneQuestion({ home: 'America/Toronto', inUse: 'America/Toronto', answers: {}, device: 'America/New_York' }), null);
  assert.ok(sameClock('Europe/London', 'Europe/Guernsey'));
  assert.ok(!sameClock('Europe/London', 'Africa/Abidjan'), 'GMT all year is not UK time');
});

test('A first visit with nothing saved sets the home zone quietly; a device with no place name asks nothing', () => {
  assert.deepEqual(zoneQuestion({ home: null, inUse: null, answers: {}, device: 'America/Chicago' }), { kind: 'set-home', zone: 'America/Chicago' });
  assert.equal(zoneQuestion({ home: 'Europe/London', inUse: 'Europe/London', answers: {}, device: 'Etc/GMT-14' }), null);
  assert.equal(zoneQuestion({ home: 'Europe/London', inUse: 'Europe/London', answers: {}, device: '-05:00' }), null);
});

test('Daniela (Chicago) in London, already using Dubai on the way: the question is about London, keeping Dubai', () => {
  const q = zoneQuestion({ home: 'America/Chicago', inUse: 'Asia/Dubai', answers: { 'Asia/Dubai': 'use' }, device: 'Europe/London' });
  assert.equal(zoneQuestionWords(q).keep, 'Keep Dubai time');
  const kept = answerZone({ home: 'America/Chicago', inUse: 'Asia/Dubai', answers: { 'Asia/Dubai': 'use' }, zone: 'Europe/London', use: false });
  assert.equal(kept.travelZone, 'Asia/Dubai');
});

test('Home\'s suggestion reads the person\'s clock: 16:30 in London is 10:30 for a Chicago person, and Kolkata keeps its half hour', () => {
  const at = new Date('2026-12-09T16:30:00Z');
  assert.deepEqual(appDayClock(at, 'Europe/London'), { hour: 16, minute: 30 });
  assert.deepEqual(appDayClock(at, 'America/Chicago'), { hour: 10, minute: 30 });
  assert.deepEqual(appDayClock(at, 'Asia/Kolkata'), { hour: 22, minute: 0 });
  const home = read('src/pages/Home.jsx');
  assert.match(home, /appDayClock\(now\)/);
  assert.doesNotMatch(home, /const hour = now\.getHours\(\)/);
});

test('The saved zone is never moved by the device: readSettings and zoneInStep save it only when none is saved', () => {
  const api = read('src/lib/performance/api.js');
  // zoneInStep lives in src/lib/zoneInStep.js since cycle 32 (the claims wait for it too); the same rule.
  const step = read('src/lib/zoneInStep.js');
  assert.match(api, /if \(zone && !isZone\(row\?\.time_zone\)/);
  assert.match(step, /if \(!isZone\(data\?\.\[0\]\?\.time_zone\)\)/);
  assert.doesNotMatch(step, /data\?\.\[0\]\?\.time_zone !== zone/);
  assert.doesNotMatch(api, /settings\?\.time_zone !== zone/);
  assert.doesNotMatch(api, /data\?\.\[0\]\?\.time_zone !== zone/);
  // The day reads the travel zone first.
  assert.match(api, /zoneInUse\(row\?\.time_zone, row\?\.page_preferences\?\.travel_zone\)/);
});

test('Client and coach alike ask, and the server reads the travel zone first (171)', () => {
  assert.match(read('src/components/SiteMenu.jsx'), /<ClientZoneAsk /);
  assert.match(read('src/pages/coach/CoachApp.jsx'), /<CoachZoneQuestion \/>/);
  const sql = read('supabase/migrations/171_travel_zone.sql');
  assert.match(sql, /page_preferences ->> 'travel_zone'/);
  assert.match(sql, /select public\.record_migration\(171, '171_travel_zone'\);/);
  assert.match(sql, /alter table public\.todos alter column created_on drop default;/);
  assert.match(sql, /app_day\(now\(\), public\.person_zone\(new\.user_id\)\)/);
});
