// Hotfix 3 (Tim, 8 Dec 16:40; migration 147): a Fathom summary with no booked session is never a dead end.
// The pure parts: suggestions with why (a name is only ever a suggestion), the picked list of every client and lead,
// the session a client's summary joins, Someone new's name and email, the title pattern, the held session's length,
// what Today shows as "Matched to … · Edit", the words, and the guests kept from Google so 147 can match by them.
// Invented people only. The database half is supabase/147_fathom_choose_client_test.sql; the screens tests/fathom/choose.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FATHOM_WORDS, fathomMinutes, fathomSuggestions, matchedToShow, peopleToPick, sessionThatDay, someoneNew, suggestionSub, titleKey,
} from '../../src/lib/coach/fathomMatch.js';
import { guestsFromEvent, mergeFromGoogle, changedHere } from '../../src/lib/coach/calendar.js';

const AT = '2026-12-08T15:08:00Z';
const clients = [
  { id: 'dan', name: 'Dan Merrow', email: 'dan@example.invalid' },
  { id: 'eddy', name: 'Eddy Vantroy', email: 'eddy@example.invalid' },
  { id: 'sam1', name: 'Sam Okoro', email: 'sam1@example.invalid' },
  { id: 'sam2', name: 'Sam Pell', email: 'sam2@example.invalid' },
  { id: 'tim', name: 'Tim Hale', email: 'timh@example.invalid' },
  { id: 'old', name: 'Dan Oldfield', email: null, merged_into: 'dan' },
];
const leads = [{ id: 'maren', name: 'Maren Holt', email: 'maren@example.invalid' }, { id: 'won', name: 'Wendy Won', won_at: '2026-11-01' }];
const rec = (extra = {}) => ({ id: 'r1', title: 'Coaching', starts_at: AT, ends_at: '2026-12-08T16:06:00Z', invitees: [], status: 'waiting', ...extra });
const ctx = (extra = {}) => ({ clients, leads, coachFirstName: 'Tim', coachEmails: ['coach@example.invalid'], ...extra });

test('a call booked in the portal joins that session: the nearest unsent one within 12 hours', () => {
  const sessions = [
    { id: 's-far', profile_id: 'dan', starts_at: '2026-12-09T09:00:00Z' },
    { id: 's-near', profile_id: 'dan', starts_at: '2026-12-08T15:00:00Z' },
    { id: 's-sent', profile_id: 'dan', starts_at: '2026-12-08T15:05:00Z', recap_sent_at: '2026-12-08T17:00:00Z' },
    { id: 's-other', profile_id: 'eddy', starts_at: '2026-12-08T15:08:00Z' },
    { id: 's-cancelled', profile_id: 'dan', starts_at: '2026-12-08T15:08:00Z', outcome: 'cancelled' },
  ];
  assert.equal(sessionThatDay(rec(), 'dan', sessions)?.id, 's-near');
  assert.equal(sessionThatDay(rec(), 'dan', [sessions[0]]), null, 'a day later: a held session is made instead');
  assert.equal(sessionThatDay(rec(), 'nobody', sessions), null);
});

test('a call only in Google Calendar with the client as a guest is suggested first, "on your calendar at that time"', () => {
  const calItems = [{ id: 'i1', title: 'Catch-up', starts_at: '2026-12-08T15:00:00Z' }, { id: 'i2', title: 'Later', starts_at: '2026-12-08T19:00:00Z' }];
  const calGuests = [{ item_id: 'i1', email: 'DAN@example.invalid' }, { item_id: 'i2', email: 'eddy@example.invalid' }];
  const s = fathomSuggestions(rec(), ctx({ calItems, calGuests }));
  assert.deepEqual(s.map((x) => [x.id, x.why]), [['dan', 'on your calendar at that time']]);
  assert.equal(suggestionSub(s[0]), 'A client · on your calendar at that time');
});

test('the guests of an event read from Google are kept, the coach and rooms left out, in step so nothing is pushed back', () => {
  let n = 0;
  const newId = () => `n${(n += 1)}`;
  const event = {
    id: 'g1', etag: 'e1', summary: 'Dan & Tim - High-Performance Call 6', start: { dateTime: '2026-12-08T15:00:00Z' }, end: { dateTime: '2026-12-08T16:00:00Z' },
    attendees: [
      { email: 'coach@example.invalid', self: true, responseStatus: 'accepted' },
      { email: 'Dan@Example.invalid', displayName: 'Dan', responseStatus: 'accepted' },
      { email: 'room-1@resource.example.invalid', resource: true },
      { email: 'not an email' },
      { email: 'dan@example.invalid' },
    ],
  };
  const out = mergeFromGoogle({ items: [], events: [event], now: '2026-12-08T17:00:00Z', coachZone: 'Europe/London', coachId: 'c', newId });
  const item = out.save.find(([t]) => t === 'coach_cal_items')[1];
  const guests = out.save.filter(([t]) => t === 'coach_cal_guests').map(([, g]) => g);
  assert.deepEqual(guests.map((g) => [g.email, g.name, g.reply, g.item_id === item.id, g.coach_id]), [['dan@example.invalid', 'Dan', 'yes', true, 'c']]);
  assert.equal(changedHere(item, guests), false, 'kept in step: nothing goes back to Google');
  assert.equal(out.save.findIndex(([t]) => t === 'coach_cal_items') < out.save.findIndex(([t]) => t === 'coach_cal_guests'), true, 'the item is saved before its guests');
  // An item read before 147 (no guests here) takes them on its next change, still in step.
  const before = { ...item, google_etag: 'e0 x' };
  const again = mergeFromGoogle({ items: [before], guests: [], events: [{ ...event, etag: 'e2', updated: '2026-12-08T16:30:00Z' }], now: '2026-12-08T17:00:00Z', coachZone: 'Europe/London', coachId: 'c', newId });
  const later = again.save.filter(([t]) => t === 'coach_cal_guests').map(([, g]) => g);
  assert.equal(later.length, 1);
  assert.equal(changedHere(again.save.find(([t]) => t === 'coach_cal_items')[1], later), false);
  assert.deepEqual(guestsFromEvent({ attendees: [] }, item, newId), []);
});

test('no calendar event and the client\'s name in the title: suggested ("named in the title"), never the coach\'s own name', () => {
  const s = fathomSuggestions(rec({ title: 'Dan & Tim - High-Performance Call 6' }), ctx());
  assert.deepEqual(s.map((x) => [x.id, x.why]), [['dan', 'named in the title']], 'Tim Hale, a client, is not suggested by the coach\'s own first name');
  const full = fathomSuggestions(rec({ title: 'Eddy Vantroy - Leadership Check-In' }), ctx());
  assert.deepEqual(full.map((x) => x.id), ['eddy']);
  // A merged client is never suggested; nor a won lead.
  assert.ok(!fathomSuggestions(rec({ title: 'Dan Oldfield catch-up' }), ctx()).some((x) => x.id === 'old'));
  assert.ok(!fathomSuggestions(rec({ title: 'Wendy & Tim' }), ctx()).length);
  // Accents and case are forgiven; part of a word is not a name ("Dante" is not Dan).
  assert.deepEqual(fathomSuggestions(rec({ title: 'DÁN & Tim' }), ctx()).map((x) => x.id), ['dan']);
  assert.deepEqual(fathomSuggestions(rec({ title: 'Dante & Tim' }), ctx()), []);
});

test('an attendee email from Fathom is suggested, and a lead\'s too', () => {
  const s = fathomSuggestions(rec({ invitees: [{ email: 'coach@example.invalid', name: 'Tim' }, { email: 'maren@example.invalid', name: 'Maren Holt' }] }), ctx());
  assert.equal(s[0].id, 'maren');
  assert.equal(suggestionSub(s[0]), 'A lead · their email is on the call');
});

test('two clients with the same first name: both suggested, neither picked', () => {
  const s = fathomSuggestions(rec({ title: 'Sam & Tim - Week 2' }), ctx());
  assert.deepEqual(s.map((x) => x.id).sort(), ['sam1', 'sam2']);
  assert.ok(s.every((x) => x.score === s[0].score), 'equal: the coach decides');
});

test('a brand-new person: nobody suggested; Someone new carries Fathom\'s name and email, never the coach\'s', () => {
  const r = rec({ title: 'Intro - Priya', invitees: [{ email: 'coach@example.invalid', name: 'Tim' }, { email: 'Priya.N@example.invalid', name: 'Priya Natarajan' }] });
  assert.deepEqual(fathomSuggestions(r, ctx()), []);
  assert.deepEqual(someoneNew(r, ['coach@example.invalid']), { name: 'Priya Natarajan', email: 'priya.n@example.invalid' });
  assert.deepEqual(someoneNew(rec(), ['coach@example.invalid']), { name: '', email: '' }, 'without attendee emails the boxes start empty');
});

test('the picked list: every client and open lead, narrowed by name, email or organisation; clients first', () => {
  assert.deepEqual(peopleToPick('', { clients, leads, max: 20 }).map((p) => p.id), ['dan', 'eddy', 'sam1', 'sam2', 'tim', 'maren']);
  assert.deepEqual(peopleToPick('sam', { clients, leads }).map((p) => p.id), ['sam1', 'sam2']);
  assert.deepEqual(peopleToPick('maren@', { clients, leads }).map((p) => [p.id, p.kind]), [['maren', 'lead']]);
  assert.deepEqual(peopleToPick('zzz', { clients, leads }), []);
});

test('the title pattern and the held session\'s length match the database\'s', () => {
  assert.equal(titleKey('Dan & Tim - High-Performance Call 6'), 'dan & tim');
  assert.equal(titleKey('Eddy & Tim – Leadership Check-In'), 'eddy & tim');
  assert.equal(titleKey('Board: prep'), 'board');
  assert.equal(titleKey('Coaching'), null);
  assert.equal(fathomMinutes(AT, '2026-12-08T16:06:00Z'), 60);
  assert.equal(fathomMinutes(AT, '2026-12-08T15:40:00Z'), 30);
  assert.equal(fathomMinutes(AT, '2026-12-08T16:40:00Z'), 90);
  assert.equal(fathomMinutes(AT, null), 60);
});

// NEXT.md 9 Dec 02:22 §3: Tim's own choice shows too, saying "by you", so it can be changed later.
test('Today shows every match until it is sent, Tim’s own choice included', () => {
  const now = Date.parse('2026-12-09T09:00:00Z');
  const sessions = [{ id: 's1', profile_id: 'dan' }, { id: 's2', profile_id: 'eddy', recap_sent_at: '2026-12-08T18:00:00Z' }];
  const all = [
    { id: 'a', status: 'attached', matched_by: 'remembered', session_id: 's1', decided_at: '2026-12-08T15:10:00Z' },
    { id: 'b', status: 'attached', matched_by: 'calendar', session_id: 's2', decided_at: '2026-12-08T15:10:00Z' },
    { id: 'c', status: 'attached', matched_by: 'coach', session_id: 's1', decided_at: '2026-12-08T15:10:00Z' },
    { id: 'd', status: 'waiting' },
    { id: 'e', status: 'attached', matched_by: 'email', lead_id: 'maren', decided_at: '2026-12-08T15:10:00Z' },
    { id: 'f', status: 'attached', session_id: 's1' },
  ];
  assert.deepEqual(matchedToShow(all, { sessions, now }).map((r) => r.id), ['a', 'c', 'e']);
});

test('the words Tim approved (16:40)', () => {
  assert.equal(FATHOM_WORDS.line(2), 'Fathom sent 2 summaries that aren’t matched to a client yet.');
  assert.equal(FATHOM_WORDS.line(1), 'Fathom sent a summary that isn’t matched to a client yet.');
  assert.equal(FATHOM_WORDS.choose, 'Choose client');
  assert.equal(FATHOM_WORDS.panel, 'Which client was it?');
  assert.equal(FATHOM_WORDS.dismiss, 'It wasn’t a client call');
  assert.equal(`${FATHOM_WORDS.matchedTo('Dan Mayes')} · ${FATHOM_WORDS.edit}`, 'Matched to Dan Mayes · Edit');
  // Who and why (9 Dec 02:22 §3).
  assert.equal(FATHOM_WORDS.matchedTo('Dan Mayes', 'coach'), 'Matched to Dan Mayes by you');
  assert.equal(FATHOM_WORDS.matchedTo('Dan Mayes', 'calendar'), 'Matched to Dan Mayes by the calendar invite');
  assert.equal(FATHOM_WORDS.chosen('Dan Mayes'), 'Matched to Dan Mayes by you. Check it, then send it.');
  assert.equal(FATHOM_WORDS.fromFathom('Dan Mayes', 'coach'), 'From Fathom. Matched to Dan Mayes by you.');
  assert.equal(FATHOM_WORDS.toLead('Maren Holt'), 'Added to Maren Holt’s timeline.');
});

// Cycle 25 (NEXT.md 9 Dec 05:22 item 3 and 08:22): "Edit", never "Change", and check-words keeps no Fathom exception,
// so a "Change" opener anywhere in the Fathom words stops the build.
test('Fathom match lines say Edit, and check-words has no Fathom exception', async () => {
  const { EXCEPTIONS, wordsIn } = await import('../../scripts/check-words.mjs');
  assert.equal(FATHOM_WORDS.edit, 'Edit');
  assert.equal('change' in FATHOM_WORDS, false);
  assert.equal(EXCEPTIONS.some((e) => /fathom/i.test(e.file)), false);
  assert.deepEqual(wordsIn('Change').map((w) => w.use), ['Edit']);
  assert.equal(`${FATHOM_WORDS.matchedTo('Rhian Calloway', 'coach')} · ${FATHOM_WORDS.edit}`, 'Matched to Rhian Calloway by you · Edit');
});
