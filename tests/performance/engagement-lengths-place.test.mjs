// Item 61 and S15/FM2 (cycle 5, 8 Dec 2026; migration 118): clients book the length and place of their own engagement
// (45, 60, 90 or 120 minutes; Zoom, by phone or in person), not only 30, 60 or 90 on Zoom; and SC6: Book a call offers
// a Discovery call and a group session as Calendly's event types. The pure rules; the database's own are
// supabase/118_engagement_lengths_and_place_test.sql, the screens tests/coach/item61-booking.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  clientPlaceLine, engagementLengths, engagementPlace, newSession, placeLine, SESSION_LENGTHS, sessionLengthOk,
} from '../../src/lib/coach/day.js';
import * as cal from '../../src/lib/coach/calendar.js';
import { draftOf, draftProblem, engagementRow, fieldsFor, LENGTHS, alsoLengths, PLACE_ASKS } from '../../src/lib/coach/engagementForm.js';
import { carryInto } from '../../src/lib/agreements/fromEngagement.js';
import { LENGTH_CHOICES, WHERE_CHOICES } from '../../src/lib/agreements/questions.js';
import { PLACES } from '../../src/lib/agreements/terms.js';
import { sessionsText } from '../../src/lib/agreements/standardWording.js';
import { instantAt } from '../../src/lib/time/index.js';

const TODAY = '2026-12-08';
const LON = 'Europe/London';
let n = 0;
const newId = () => { n += 1; return `id-${n}`; };

test('a session is 15 minutes to 4 hours in steps of 15; 45 and 120 are offered where no engagement says', () => {
  for (const m of [15, 30, 45, 60, 75, 90, 120, 240]) assert.equal(sessionLengthOk(m), true, m);
  for (const m of [0, 10, 50, 250, 300, '45x', null]) assert.equal(sessionLengthOk(m), false, String(m));
  assert.deepEqual(SESSION_LENGTHS, [30, 45, 60, 90, 120]);
  assert.equal(newSession({ id: 's', coachId: 'c', profileId: 'p', startsAt: '2026-12-09T10:00:00Z', minutes: 120 }).minutes, 120);
});

test('the engagement’s lengths, the usual one first, and its place; with none, the usual lengths on Zoom', () => {
  assert.deepEqual(engagementLengths({ default_minutes: 45, session_lengths: [45, 90] }), [45, 90]);
  assert.deepEqual(engagementLengths({ default_minutes: 120, session_lengths: null }), [120]);
  assert.deepEqual(engagementLengths(null), [60, 30, 45, 90, 120]);
  // Before 118: only 050's lengths.
  assert.deepEqual(engagementLengths({ default_minutes: 45 }, { wide: false }), [60, 30, 90]);
  assert.deepEqual(engagementLengths({ default_minutes: 90, session_lengths: [90, 45] }, { wide: false }), [90]);
  // 130 (cycle 6): the place says who calls too, the coach unless the engagement says the client does.
  assert.deepEqual(engagementPlace({ place_kind: 'phone', place: ' +44 7700  900123 ' }), { kind: 'phone', place: '+44 7700 900123', whoCalls: 'coach' });
  assert.deepEqual(engagementPlace({ place_kind: 'zoom', place: 'left over' }), { kind: 'zoom', place: null, whoCalls: 'coach' });
  assert.deepEqual(engagementPlace({}), { kind: 'zoom', place: null, whoCalls: 'coach' });
  assert.equal(placeLine({ kind: 'phone', place: '+44 7700 900123' }), 'By phone, on +44 7700 900123');
  assert.equal(placeLine({ kind: 'in_person', place: 'Saltash Rowing Club' }), 'In person, at Saltash Rowing Club');
  assert.equal(placeLine({ kind: 'zoom' }), 'On Zoom');
  assert.equal(clientPlaceLine({ kind: 'phone', place: '+1 563 555 0100' }, 'Tim'), 'Tim will call you on +1 563 555 0100.');
  assert.equal(clientPlaceLine({ kind: 'in_person', place: 'Saltash Rowing Club' }, 'Tim'), 'It’s at Saltash Rowing Club.');
  assert.equal(clientPlaceLine({ kind: 'zoom' }, 'Tim'), null);
});

test('the engagement form asks where, offers 120 and other lengths, and saves them for booking', () => {
  assert.deepEqual(LENGTHS, [30, 45, 60, 90, 120]);
  assert.deepEqual(PLACE_ASKS.map((p) => p.label), ['Zoom', 'By phone', 'In person']);
  for (const kind of ['sessions', 'fixed_period', 'ongoing', 'pay_as_you_go', 'pro_bono']) assert.ok(fieldsFor(kind).includes('place'), kind);
  assert.deepEqual(alsoLengths(45), [30, 60, 90, 120]);
  const d = { ...draftOf(null, { id: 'e1', today: TODAY }), kind: 'pay_as_you_go', minutes: 45, also: [90, 45], placeKind: 'phone', place: ' +447700900123 ' };
  assert.equal(draftProblem(d), null);
  const row = engagementRow(d, null, { coachId: 'c1', profileId: 'p1' });
  assert.equal(row.default_minutes, 45);
  assert.deepEqual(row.session_lengths, [45, 90]);
  assert.equal(row.place_kind, 'phone');
  assert.equal(row.place, '+447700900123');
  // One length only: the usual length alone (null), on Zoom with no place kept.
  const one = engagementRow({ ...d, also: [], placeKind: 'zoom', place: 'left over' }, null, { coachId: 'c1' });
  assert.equal(one.session_lengths, null);
  assert.equal(one.place_kind, 'zoom');
  assert.equal(one.place, null);
  // In person needs where.
  assert.equal(draftProblem({ ...d, placeKind: 'in_person', place: '' }).line, 'Type where the sessions are to carry on.');
  // An edit reads them back.
  const back = draftOf({ ...row, kind: 'pay_as_you_go' }, { today: TODAY });
  assert.deepEqual([back.minutes, back.also, back.placeKind, back.place], [45, [90], 'phone', '+447700900123']);
  // A new engagement starts on Zoom (the usual place), every other answer still empty.
  assert.equal(draftOf(null, { id: 'e2', today: TODAY }).placeKind, 'zoom');
});

test('Book a call and a session added from a client’s page make the call at the engagement’s place and length', () => {
  const sam = { id: 'p1', name: 'Sam Rivers' };
  const starts = [new Date(instantAt('2026-12-10', '10:00', LON))];
  const plan = cal.bookCallPlan({ starts, minutes: 45, zone: LON, client: sam, engagementId: 'e1', placeKind: 'phone', location: '+447700900123' }, { coachId: 'c1', newId, data: {} });
  const item = plan.save.find(([t]) => t === cal.T.items)[1];
  const session = plan.save.find(([t]) => t === cal.T.sessions)[1];
  assert.equal(item.place_kind, 'phone');
  assert.equal(item.location, '+447700900123');
  assert.equal(session.minutes, 45);
  assert.equal((new Date(item.ends_at) - new Date(item.starts_at)) / 60000, 45);
  const two = cal.bookCallPlan({ starts, minutes: 120, zone: LON, client: sam, placeKind: 'in_person', location: 'Saltash Rowing Club' }, { coachId: 'c1', newId, data: {} });
  assert.equal(two.save.find(([t]) => t === cal.T.sessions)[1].minutes, 120, 'a 2-hour session is made, never left without one');
  const added = cal.sessionCallItem({ id: 's1', coach_id: 'c1', profile_id: 'p1', starts_at: '2026-12-10T10:00:00Z', minutes: 90 }, { id: 'i1', title: 'Sam Rivers', zone: LON, placeKind: 'phone', location: '+447700900123' });
  assert.equal(added.place_kind, 'phone');
  assert.equal(added.location, '+447700900123');
  const zoomOne = cal.sessionCallItem({ id: 's1', coach_id: 'c1', profile_id: 'p1', starts_at: '2026-12-10T10:00:00Z', minutes: 90 }, { id: 'i1', zone: LON });
  assert.equal(zoomOne.place_kind, 'zoom');
});

test('SC6: Book a call offers a Discovery call and a group session, as Calendly’s event types', () => {
  assert.deepEqual(cal.BOOK_KINDS.map((k) => k.label), ['Coaching session', 'Discovery call', 'Group session', 'Three-way meeting', 'Review', 'Session']);
  assert.ok(cal.SEVERAL_KINDS.includes('group'), 'a group session invites others');
  assert.ok(cal.OUTSIDE_ENGAGEMENT.includes('chemistry') && cal.OUTSIDE_ENGAGEMENT.includes('group'), 'neither counts against the engagement');
});

test('an agreement made from the engagement says its place, by phone too, and 120 minutes can be said', () => {
  assert.equal(PLACES.phone, 'by phone');
  assert.ok(WHERE_CHOICES.some((c) => c.value === 'phone' && c.label === 'By phone'));
  assert.ok(LENGTH_CHOICES.some((c) => c.value === '120'));
  const t = carryInto({ kind: 'sessions', blocks: [{ n: 10, minutes: 60 }], rhythm: 'Every 2 weeks', place: 'zoom' }, {
    engagement: { id: 'e1', kind: 'sessions', sessions_total: 10, default_minutes: 120, place_kind: 'phone', every_weeks: 2 }, today: TODAY,
  });
  assert.equal(t.place, 'phone');
  assert.match(sessionsText(t), /120 minutes.*by phone/);
  const inPerson = carryInto({ kind: 'sessions', blocks: [{ n: 4, minutes: 60 }], place: 'zoom' }, { engagement: { id: 'e2', kind: 'sessions', default_minutes: 45, place_kind: 'in_person' }, today: TODAY });
  assert.equal(inPerson.place, 'inperson');
});

test('migration 118 is recorded, widens 050’s lengths and keeps every booking function’s signature', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/118_engagement_lengths_and_place.sql', import.meta.url), 'utf8');
  assert.match(sql, /select public\.record_migration\(118, '118_engagement_lengths_and_place'\);\s*$/);
  assert.doesNotMatch(sql.replace(/--.*$/gm, ''), /in \(30, 60, 90\)/, 'no 30, 60 or 90 left');
  for (const f of ['my_booking_times(p_from timestamptz, p_to timestamptz, p_minutes integer default null)', 'my_session_book(p_start timestamptz, p_minutes integer default null)',
    'link_times(p_token text, p_from timestamptz, p_to timestamptz)', 'link_book(p_token text, p_start timestamptz)', 'my_booking_state()', 'link_open(p_token text, p_item uuid default null)',
    'my_session_move(p_session uuid, p_start timestamptz, p_late_ok boolean default false)', 'link_move(p_token text, p_start timestamptz, p_late_ok boolean default false)']) {
    assert.ok(sql.includes(`create or replace function public.${f}`), f);
  }
  const log = readFileSync(new URL('../../supabase/MIGRATION_LOG.md', import.meta.url), 'utf8');
  assert.match(log, /118_engagement_lengths_and_place/);
  const goLive = readFileSync(new URL('../../docs/rules/go-live.md', import.meta.url), 'utf8');
  assert.match(goLive, /118/);
});
