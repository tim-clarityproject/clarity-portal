// B202 and B203 (cycle 24; NEXT.md 9 Dec 07:22): Offer times by email on the Calendar, the person picked from clients
// and leads, each time in the email a one-tap link that books it and releases the others, in the reader's zone; a
// refused pick says why in one line. The pure rules (src/lib/coach/offerTimes.js), the email (linkEmails.js) and the
// server's send (api/_routes/coach-send.js's offerTimesSend), with the database and the email provider stood in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offerLinkRow, offerPeople, offerProblem, offerZoneLine, offerZoneOf } from '../../src/lib/coach/offerTimes.js';
import { offerTimesEmail } from '../../src/lib/email/linkEmails.js';
import { renderEmail } from '../../src/lib/email/template.js';
import { offerUsedWords, refusedPick } from '../../src/lib/coach/calendar.js';
import { offerTimesSend } from '../../api/_routes/coach-send.js';

const clients = [{ id: 'c1', name: 'Priya Shah', email: 'Priya@example.invalid', time_zone: 'Europe/London' }];
const leads = [
  { id: 'l1', name: 'Ines Okafor', email: 'ines@example.invalid', time_zone: 'America/New_York' },
  { id: 'l2', name: 'Inez Won', email: 'inez@example.invalid', won_at: '2026-12-01T10:00:00Z' },
  { id: 'l3', name: 'Ines Nomail', email: null, time_zone: null },
];

test('the person is picked from clients and leads, never typed; a won lead is left out', () => {
  const found = offerPeople('ine', { clients, leads });
  assert.deepEqual(found.map((p) => p.name), ['Ines Okafor', 'Ines Nomail']);
  assert.equal(found[0].kind, 'Lead');
  assert.equal(found[0].zone, 'America/New_York');
  assert.equal(offerPeople('pri', { clients, leads })[0].profileId, 'c1');
  assert.equal(offerPeople('pri', { clients, leads })[0].email, 'priya@example.invalid');
  assert.deepEqual(offerPeople('', { clients, leads }), []);
});

test('the times are in the person’s zone, said once; no zone on record falls back to the coach’s, and says so', () => {
  const [ines, nomail] = offerPeople('ine', { clients, leads });
  assert.equal(offerZoneOf(ines, 'Europe/London'), 'America/New_York');
  assert.equal(offerZoneLine(ines, 'Europe/London'), 'Ines’s times are in New York time.');
  assert.equal(offerZoneOf(nomail, 'Europe/London'), 'Europe/London');
  assert.match(offerZoneLine(nomail, 'Europe/London'), /as no time zone is on their record\.$/);
});

test('B203: what stops it says so, one line each', () => {
  const [ines, nomail] = offerPeople('ine', { clients, leads });
  assert.equal(offerProblem({ person: null, starts: [new Date()] }), 'Pick who it’s for to carry on.');
  assert.match(offerProblem({ person: nomail, starts: [new Date()] }), /has no email on their record yet/);
  assert.equal(offerProblem({ person: ines, starts: [] }), 'Pick a free time on the calendar first.');
  assert.equal(offerProblem({ person: ines, starts: [new Date()] }), null);
  assert.equal(refusedPick({ title: 'Ring Hannah' }), 'That overlaps Ring Hannah. Pick a free time.');
  assert.equal(refusedPick({}), 'That time is taken. Pick a free time.');
});

test('the link carries the offered times, no notice, open to the last of them; a client’s books a session', () => {
  const [ines] = offerPeople('ine', { clients, leads });
  const now = Date.parse('2026-12-09T09:00:00Z');
  const starts = [new Date('2026-12-30T15:00:00Z'), new Date('2026-12-15T14:00:00Z')];
  const row = offerLinkRow({ id: 'i', key: 'k', coachId: 'co', person: ines, starts, minutes: 30, coachZone: 'Europe/London', now });
  assert.deepEqual(row.offered, ['2026-12-15T14:00:00.000Z', '2026-12-30T15:00:00.000Z']);
  assert.equal(row.offer_zone, 'America/New_York');
  assert.equal(row.notice_hours, 0);
  assert.equal(row.ahead_weeks, 5, 'the last time is 3 weeks and a day away: open a week past it');
  assert.equal(row.purpose, 'Discovery call');
  assert.equal(row.profile_id, null);
  const client = offerLinkRow({ id: 'i', key: 'k', coachId: 'co', person: offerPeople('pri', { clients })[0], starts, minutes: 60, coachZone: 'Europe/London', now });
  assert.equal(client.profile_id, 'c1');
  assert.equal(client.purpose, 'Extra session');
});

test('the email: each time a link in the reader’s zone, one sentence on how it books', () => {
  const doc = offerTimesEmail({ firstName: 'Ines Okafor', coachName: 'Dr Alex Morgan', coachFirst: 'Alex', minutes: 30, zone: 'America/New_York',
    times: [{ at: '2026-12-15T14:00:00Z', href: 'https://portal.theclarityproject.co.uk/book/link/k?at=2026-12-15T14:00:00.000Z' }] });
  const links = doc.blocks.filter((b) => b.type === 'link');
  assert.equal(links.length, 1);
  assert.equal(links[0].label, 'Tue 15 Dec, 9:00 am');
  assert.match(doc.blocks.map((b) => b.text || '').join(' '), /Would any of these work for a 30-minute call\? They are in New York time\./);
  assert.match(doc.blocks.map((b) => b.text || '').join(' '), /Choose one and it’s booked\. The others are then let go\./);
  assert.equal(doc.subject, 'Times for a call with Dr Alex Morgan');
  const { text } = renderEmail(doc);
  assert.match(text, /\/book\/link\/k\?at=/);
  assert.throws(() => offerTimesEmail({ coachName: 'A', minutes: 30, zone: 'Nowhere/Here', times: [{ at: '2026-12-15T14:00:00Z', href: 'https://x' }] }));
});

test('the server sends it to the link’s own email, replying to the coach (their sign-in email when none is set)', async () => {
  const link = { id: 'l', key: '11111111-1111-4111-8111-111111111111', for_name: 'Ines Okafor', for_email: 'ines@example.invalid', minutes: 30,
    offered: [new Date(Date.now() + 3 * 86400000).toISOString(), new Date(Date.now() - 86400000).toISOString()], offer_zone: 'America/New_York', used_at: null, revoked_at: null };
  const asCaller = {
    from: (table) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => (table === 'coach_booking_links' ? { data: link, error: null } : { data: { full_name: 'Dr Alex Morgan', display_first_name: 'Alex', email: null }, error: null }) }) }),
    }),
  };
  const went = [];
  const out = await offerTimesSend({ asCaller, userId: 'u', userEmail: 'alex@example.invalid', linkId: 'l', origin: 'https://portal.theclarityproject.co.uk', send: async (_e, m) => { went.push(m); return 'sent'; } });
  assert.deepEqual(out.body, { sent: true, people: 1 });
  assert.equal(went.length, 1);
  assert.equal(went[0].to, 'ines@example.invalid');
  assert.equal(went[0].replyTo, 'alex@example.invalid');
  assert.equal(went[0].fromName, 'Dr Alex Morgan');
  assert.equal(went[0].doc.blocks.filter((b) => b.type === 'link').length, 1, 'a time already passed is left out');
  link.used_at = '2026-12-09T10:00:00Z';
  const used = await offerTimesSend({ asCaller, userId: 'u', linkId: 'l', origin: 'https://x', send: async () => 'sent' });
  assert.equal(used.body.sent, false);
});

test('the Calendar puts it beside Add a session, out of the fold; 158 makes a link offer only its own times', () => {
  const page = readFileSync(new URL('../../src/pages/coach/Calendar.jsx', import.meta.url), 'utf8');
  assert.match(page, /cc-cal-opening-acts[\s\S]*CALENDAR_ADD[\s\S]*OFFER_TIMES/);
  assert.doesNotMatch(page.slice(page.indexOf('id="cc-cal-settings"')), /OFFER_TIMES/);
  const sql = readFileSync(new URL('../../supabase/migrations/158_date_hours_and_offered_times.sql', import.meta.url), 'utf8');
  assert.match(sql, /p_source = 'link:' \|\| bl\.id::text/);
  assert.match(sql, /'link:' \|\| l\.id::text/);
});

test('a used Offer times link tells the person what happened, never "Ask for a new one"', () => {
  assert.equal(offerUsedWords('Alex'), 'One of these times is booked already, so the others have gone. Ask Alex if you need another time.');
  const page = readFileSync(new URL('../../src/pages/coach/BookingPublic.jsx', import.meta.url), 'utf8');
  assert.match(page, /data\.state === 'used' && offeredAt \? offerUsedWords\(/);
});
