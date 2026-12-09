// S12 (FM14, FC11; cycle 4, 7 Dec 2026; migration 106): a workshop's registrants and a poll's people are told by the
// server. The pure rules (src/lib/coach/inviteNotice.js), the emails' words (emails.js's workshopNoticeEmail and
// pollAskedEmail, and a poll call's footer in sessionNoticeEmail), and the server's work (api/_inviteNotices.js) with
// the database and the email stood in. No key, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inviteJobs, joinLinkOf, pollCallIds, workshopAudience, workshopMovedSince, movedToast, cancelWorkshopLine } from '../../src/lib/coach/inviteNotice.js';
import { joinLabel, pollAskedEmail, sessionNoticeEmail, workshopNoticeEmail } from '../../src/lib/email/emails.js';
import { renderEmail } from '../../src/lib/email/template.js';
import { inviteNotices } from '../../api/_inviteNotices.js';
import { instantAt } from '../../src/lib/time/index.js';

const LON = 'Europe/London';
const NY = 'America/New_York';
const NOW = new Date('2026-12-07T12:00:00Z');
const at = (day, time, zone = LON) => instantAt(day, time, zone).toISOString();
const textOf = (doc) => renderEmail(doc).text;

// ---------------------------------------------------------------- the emails' words
test('a registration reads the reader’s own clock, the join link, Add to calendar, the invite and Cancel my place', () => {
  const doc = workshopNoticeEmail({ kind: 'registered', title: 'Leading under pressure', at: at('2026-12-17', '09:30'), endsAt: at('2026-12-17', '12:30'), zone: NY,
    joinLink: 'https://zoom.us/j/123', calendarLinks: { google: 'https://calendar.google.com/x', outlook: 'https://outlook.live.com/x' }, invite: 'attached', cancelLink: 'https://portal.theclarityproject.co.uk/workshop/place/k' });
  const { subject } = renderEmail(doc);
  assert.equal(subject, 'You’re registered for Leading under pressure');
  const text = textOf(doc);
  assert.match(text, /You have a place at Leading under pressure\./);
  assert.match(text, /It’s on Thu 17 Dec, 4:30 am to 7:30 am New York time\./); // B218: an end time, never "for 3 hours"
  assert.match(text, /Join on Zoom/);
  assert.match(text, /The calendar invite is attached\./);
  assert.match(text, /Add to Google Calendar/);
  assert.match(text, /Add to Outlook/);
  assert.match(text, /Cancel my place/);
  assert.match(text, /You get this because you registered for Leading under pressure\./);
});

test('in person: the place, 24-hour in the UK, and no join button', () => {
  const text = textOf(workshopNoticeEmail({ kind: 'registered', title: 'Team day', at: at('2026-12-17', '09:30'), endsAt: at('2026-12-17', '12:30'), zone: LON, place: 'Leeds office', invite: 'attached' }));
  assert.match(text, /It’s on Thu 17 Dec, 09:30 to 12:30 UK time\./);
  assert.match(text, /Where: Leeds office/);
  assert.doesNotMatch(text, /Join/);
});

test('the waiting list: no invite, no join, Leave the waiting list', () => {
  const doc = workshopNoticeEmail({ kind: 'waiting', title: 'Team day', at: at('2026-12-17', '09:30'), endsAt: at('2026-12-17', '12:30'), zone: LON, joinLink: 'https://zoom.us/j/1', cancelLink: 'https://x.example/k' });
  assert.equal(renderEmail(doc).subject, 'You’re on the waiting list for Team day');
  const text = textOf(doc);
  assert.match(text, /You’ll get an email if a place opens\./);
  assert.match(text, /Leave the waiting list/);
  assert.doesNotMatch(text, /Join|calendar invite/);
});

test('moved: the new day and times, and the old time in the reader’s zone', () => {
  const doc = workshopNoticeEmail({ kind: 'moved', title: 'Team day', at: at('2026-12-18', '14:00'), endsAt: at('2026-12-18', '17:00'), was: at('2026-12-17', '09:30'), zone: NY, invite: 'attached' });
  assert.equal(renderEmail(doc).subject, 'Team day has moved to Fri 18 Dec');
  const text = textOf(doc);
  assert.match(text, /Team day is now on Fri 18 Dec, 9:00 am to 12:00 pm New York time\./);
  assert.match(text, /It was Thu 17 Dec at 4:30 am New York time\./);
});

test('cancelled: one line, and the cancellation attached for someone with a place', () => {
  const doc = workshopNoticeEmail({ kind: 'cancelled', title: 'Team day', at: at('2026-12-17', '09:30'), endsAt: at('2026-12-17', '12:30'), zone: LON, invite: 'attached', cancelLink: 'https://x.example/k' });
  assert.equal(renderEmail(doc).subject, 'Team day on Thu 17 Dec is cancelled');
  const text = textOf(doc);
  assert.match(text, /Team day on Thu 17 Dec at 09:30 UK time is cancelled\./);
  assert.match(text, /The cancellation is attached, so it comes out of your calendar\./);
  assert.doesNotMatch(text, /Cancel my place/);
});

test('a poll asks with the person’s own link and the times on their clock', () => {
  const doc = pollAskedEmail({ name: 'Mia Hartley', coach: 'Alex', coachFull: 'Alex Morgan', title: 'Board prep', starts: [at('2026-12-15', '15:00'), at('2026-12-14', '15:00')], minutes: 60, zone: NY, link: 'https://portal.theclarityproject.co.uk/poll/abc' });
  assert.equal(renderEmail(doc).subject, 'Which times suit you for Board prep?');
  const text = textOf(doc);
  assert.match(text, /Hi Mia,/);
  assert.match(text, /Alex Morgan would like to find a time for Board prep, for 1 hour\./);
  assert.ok(text.indexOf('Mon 14 Dec: 10:00 am New York time') < text.indexOf('Tue 15 Dec: 10:00 am New York time'), text);
  assert.match(text, /Choose my times/);
  assert.match(text, /https:\/\/portal\.theclarityproject\.co\.uk\/poll\/abc/);
  assert.match(text, /You get this because Alex Morgan asked which times suit you\./);
});

test('a poll’s call says why, never “you booked”', () => {
  const text = textOf(sessionNoticeEmail({ kind: 'booked', brand: 'project', what: 'call', coach: 'Alex', at: at('2026-12-15', '15:00'), zone: NY, minutes: 60, reason: 'You get this because Alex Morgan asked which times suit you.' }));
  assert.match(text, /asked which times suit you/);
  assert.doesNotMatch(text, /you booked/);
});

test('join words follow the link', () => {
  assert.equal(joinLabel('https://us02web.zoom.us/j/1'), 'Join on Zoom');
  assert.equal(joinLabel('https://teams.microsoft.com/l/x'), 'Join on Teams');
  assert.equal(joinLabel('https://meet.google.com/abc'), 'Join online');
  assert.equal(joinLinkOf(' https://zoom.us/j/1 '), 'https://zoom.us/j/1');
  assert.equal(joinLinkOf('Leeds office'), null);
  assert.equal(joinLinkOf('http://insecure.example'), null);
});

// ---------------------------------------------------------------- the rules
test('notices make one job a workshop or poll: latest status a person, the first move’s old time, cancel kept', () => {
  const rows = [
    { id: '1', coach_id: 'c', what: 'waiting', workshop_id: 'w', attendee_id: 'a1', created_at: '2026-12-07T10:00:00Z' },
    { id: '2', coach_id: 'c', what: 'registered', workshop_id: 'w', attendee_id: 'a1', created_at: '2026-12-07T10:01:00Z' },
    { id: '3', coach_id: 'c', what: 'moved', workshop_id: 'w', was_starts_at: 'A', was_ends_at: 'B', created_at: '2026-12-07T10:02:00Z' },
    { id: '4', coach_id: 'c', what: 'moved', workshop_id: 'w', was_starts_at: 'C', was_ends_at: 'D', created_at: '2026-12-07T10:03:00Z' },
    { id: '5', coach_id: 'c', what: 'asked', poll_id: 'p', person_id: 'x', created_at: '2026-12-07T10:00:00Z' },
    { id: '6', coach_id: 'c', what: 'asked', poll_id: 'p', person_id: 'x', created_at: '2026-12-07T10:05:00Z' },
  ];
  const jobs = inviteJobs(rows);
  const w = jobs.find((j) => j.kind === 'workshop');
  assert.deepEqual(w.ids, ['1', '2', '3', '4']);
  assert.equal(w.people.get('a1'), 'registered');
  assert.deepEqual(w.moved, { was: 'A', wasEnds: 'B' });
  const p = jobs.find((j) => j.kind === 'poll');
  assert.deepEqual(p.people, ['x']);
});

test('a move needs telling only from another time; the audience is registered and waiting, once each', () => {
  const ws = { starts_at: '2026-12-17T09:30:00Z', ends_at: '2026-12-17T12:30:00Z' };
  assert.equal(workshopMovedSince({ toldStarts: '2026-12-17T09:30:00Z', toldEnds: '2026-12-17T12:30:00Z' }, ws), false);
  assert.equal(workshopMovedSince({ toldStarts: '2026-12-17T09:30:00Z', toldEnds: '2026-12-17T13:30:00Z' }, ws), true);
  assert.equal(workshopMovedSince({ toldStarts: null }, ws), true);
  const people = workshopAudience([{ email: 'a@x.io', status: 'registered' }, { email: 'A@x.io', status: 'waiting' }, { email: 'b@x.io', status: 'cancelled' }, { email: 'c@x.io', status: 'waiting' }]);
  assert.deepEqual(people.map((p) => p.email), ['a@x.io', 'c@x.io']);
  assert.deepEqual([...pollCallIds([{ status: 'confirmed', confirmed_item_id: 'i1' }, { status: 'open', confirmed_item_id: null }, { status: 'cancelled', confirmed_item_id: 'i2' }])], ['i1']);
  assert.equal(movedToast(3), 'Saved. The 3 people registered or waiting get the new time.');
  assert.equal(cancelWorkshopLine(0), 'Nobody is registered yet, so nobody needs telling.');
});

// ---------------------------------------------------------------- the server, the database and the email stood in
function fakeServer(tables, notices) {
  const updates = [];
  const query = (name) => {
    let rows = tables[name] || [];
    let patch = null;
    const apply = () => { if (patch) { for (const r of rows) Object.assign(r, patch); updates.push({ name, patch, n: rows.length }); patch = null; } };
    const q = {
      select: () => q, order: () => q, limit: () => q,
      eq: (k, v) => { rows = rows.filter((r) => r[k] === v); return q; },
      in: (k, vs) => { rows = rows.filter((r) => vs.includes(r[k])); return q; },
      update: (p) => { patch = p; return q; },
      maybeSingle: async () => ({ data: rows[0] || null, error: null }),
      then: (ok) => { apply(); return ok({ data: rows, error: null }); },
    };
    return q;
  };
  const finished = [];
  return {
    tables, updates, finished, from: query,
    rpc: async (name, args) => {
      if (name === 'invite_notices_claim') return { data: notices.splice(0), error: null };
      if (name === 'invite_notices_finish') { finished.push(args); return { data: 1, error: null }; }
      return { data: null, error: { code: 'PGRST202' } };
    },
  };
}
const COACH = { id: 'c1', full_name: 'Alex Morgan', display_first_name: 'Alex', email: 'alex@example.invalid' };
const WS = { id: 'w1', coach_id: 'c1', title: 'Leading under pressure', starts_at: at('2026-12-17', '09:30'), ends_at: at('2026-12-17', '12:30'), time_zone: LON, place: 'https://zoom.us/j/42', cancelled_at: null, notice_starts_at: null, notice_ends_at: null };

test('the server: a New York registrant gets their clock and an .ics; a move tells the others; a cancel tells everyone', async () => {
  const attendees = [
    { id: 'a1', workshop_id: 'w1', name: 'Dana Reyes', email: 'dana@example.invalid', status: 'registered', time_zone: NY, survey_key: 'k1' },
    { id: 'a2', workshop_id: 'w1', name: 'Ola Berg', email: 'ola@example.invalid', status: 'waiting', time_zone: null, survey_key: 'k2' },
  ];
  const tables = { workshops: [{ ...WS }], coaches: [COACH], workshop_attendees: attendees };
  const sent = [];
  const send = async (_env, m) => { sent.push(m); return 'sent'; };
  const server = fakeServer(tables, [
    { id: 'n1', coach_id: 'c1', what: 'registered', workshop_id: 'w1', attendee_id: 'a1', created_at: NOW.toISOString() },
    { id: 'n2', coach_id: 'c1', what: 'waiting', workshop_id: 'w1', attendee_id: 'a2', created_at: NOW.toISOString() },
  ]);
  await inviteNotices({ server, send, now: () => NOW }).run();
  assert.equal(sent.length, 2);
  const dana = sent.find((m) => m.to === 'dana@example.invalid');
  assert.equal(dana.fromName, 'Alex Morgan');
  assert.equal(dana.replyTo, 'alex@example.invalid');
  assert.match(textOf(dana.doc), /4:30 am to 7:30 am New York time/);
  assert.match(textOf(dana.doc), /https:\/\/portal\.theclarityproject\.co\.uk\/workshop\/place\/k1/);
  const ics = Buffer.from(dana.files[0].content, 'base64').toString('utf8');
  assert.match(ics, /METHOD:REQUEST/);
  assert.match(ics, /UID:ws-w1@theclarityportal/);
  assert.match(ics, /DTSTART:20261217T093000Z/);
  const ola = sent.find((m) => m.to === 'ola@example.invalid');
  assert.equal(ola.files.length, 0); // the waiting list has no invite
  assert.match(textOf(ola.doc), /09:30 to 12:30 UK time/);
  assert.equal(tables.workshops[0].notice_starts_at, WS.starts_at);

  // Moved: both told, from the time they last knew.
  sent.length = 0;
  tables.workshops[0].starts_at = at('2026-12-18', '14:00');
  tables.workshops[0].ends_at = at('2026-12-18', '17:00');
  server.rpc = fakeServer(tables, [{ id: 'n3', coach_id: 'c1', what: 'moved', workshop_id: 'w1', was_starts_at: WS.starts_at, was_ends_at: WS.ends_at, created_at: NOW.toISOString() }]).rpc;
  await inviteNotices({ server, send, now: () => NOW }).run();
  assert.equal(sent.length, 2);
  assert.match(textOf(sent.find((m) => m.to === 'dana@example.invalid').doc), /now on Fri 18 Dec, 9:00 am to 12:00 pm New York time[\s\S]*It was Thu 17 Dec at 4:30 am New York time/);

  // Moved back before anyone was told again: nothing.
  sent.length = 0;
  server.rpc = fakeServer(tables, [{ id: 'n4', coach_id: 'c1', what: 'moved', workshop_id: 'w1', was_starts_at: WS.starts_at, was_ends_at: WS.ends_at, created_at: NOW.toISOString() }]).rpc;
  await inviteNotices({ server, send, now: () => NOW }).run();
  assert.equal(sent.length, 0);

  // Cancelled: everyone, the cancellation attached for the person with a place.
  tables.workshops[0].cancelled_at = NOW.toISOString();
  server.rpc = fakeServer(tables, [{ id: 'n5', coach_id: 'c1', what: 'cancelled', workshop_id: 'w1', was_starts_at: tables.workshops[0].starts_at, was_ends_at: tables.workshops[0].ends_at, created_at: NOW.toISOString() }]).rpc;
  await inviteNotices({ server, send, now: () => NOW }).run();
  assert.equal(sent.length, 2);
  assert.match(Buffer.from(sent.find((m) => m.to === 'dana@example.invalid').files[0].content, 'base64').toString('utf8'), /METHOD:CANCEL/);
});

test('the server: a cancel undone before it was due tells nobody, and someone who left is never told', async () => {
  const tables = { workshops: [{ ...WS }], coaches: [COACH], workshop_attendees: [{ id: 'a1', workshop_id: 'w1', name: 'Dana', email: 'dana@example.invalid', status: 'cancelled', survey_key: 'k1' }] };
  const sent = [];
  const server = fakeServer(tables, [
    { id: 'n1', coach_id: 'c1', what: 'registered', workshop_id: 'w1', attendee_id: 'a1', created_at: NOW.toISOString() },
    { id: 'n2', coach_id: 'c1', what: 'cancelled', workshop_id: 'w1', was_starts_at: WS.starts_at, created_at: NOW.toISOString() },
  ]);
  await inviteNotices({ server, send: async (_e, m) => { sent.push(m); return 'sent'; }, now: () => NOW }).run();
  assert.equal(sent.length, 0);
  assert.equal(server.finished.length, 1);
});

test('the server: each person a poll asks gets their own link once, and a settled poll asks nobody', async () => {
  const tables = {
    coaches: [COACH],
    coach_polls: [{ id: 'p1', coach_id: 'c1', title: 'Board prep', minutes: 60, time_zone: LON, status: 'open' }],
    coach_poll_people: [
      { id: 'x1', poll_id: 'p1', name: 'Mia Hartley', email: 'mia@example.invalid', time_zone: NY, vote_key: 'v1', asked_at: null },
      { id: 'x2', poll_id: 'p1', name: 'Paul Chen', email: 'paul@example.invalid', time_zone: null, vote_key: 'v2', asked_at: null },
    ],
    coach_poll_options: [{ poll_id: 'p1', starts_at: at('2026-12-14', '15:00') }, { poll_id: 'p1', starts_at: at('2026-12-15', '15:00') }],
  };
  const sent = [];
  const send = async (_e, m) => { sent.push(m); return 'sent'; };
  const server = fakeServer(tables, [{ id: 'n1', coach_id: 'c1', what: 'asked', poll_id: 'p1', person_id: 'x1', created_at: NOW.toISOString() }, { id: 'n2', coach_id: 'c1', what: 'asked', poll_id: 'p1', person_id: 'x2', created_at: NOW.toISOString() }]);
  await inviteNotices({ server, send, now: () => NOW }).run();
  assert.equal(sent.length, 2);
  const mia = textOf(sent.find((m) => m.to === 'mia@example.invalid').doc);
  assert.match(mia, /Mon 14 Dec: 10:00 am New York time/);
  assert.match(mia, /https:\/\/portal\.theclarityproject\.co\.uk\/poll\/v1/);
  assert.match(textOf(sent.find((m) => m.to === 'paul@example.invalid').doc), /Mon 14 Dec: 15:00 UK time/);
  assert.ok(tables.coach_poll_people.every((p) => p.asked_at));
  // Asked again (an email edited back): nobody twice.
  sent.length = 0;
  server.rpc = fakeServer(tables, [{ id: 'n3', coach_id: 'c1', what: 'asked', poll_id: 'p1', person_id: 'x1', created_at: NOW.toISOString() }]).rpc;
  await inviteNotices({ server, send, now: () => NOW }).run();
  assert.equal(sent.length, 0);
  tables.coach_poll_people[0].asked_at = null;
  tables.coach_polls[0].status = 'confirmed';
  server.rpc = fakeServer(tables, [{ id: 'n4', coach_id: 'c1', what: 'asked', poll_id: 'p1', person_id: 'x1', created_at: NOW.toISOString() }]).rpc;
  await inviteNotices({ server, send, now: () => NOW }).run();
  assert.equal(sent.length, 0);
});

test('106 records itself, keeps the server’s columns from a device, and the route runs the invites', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/106_workshop_and_poll_notices.sql', import.meta.url), 'utf8');
  assert.match(sql, /record_migration\(106, '106_workshop_and_poll_notices'\)/);
  assert.match(sql, /new\.told_at := old\.told_at/);
  assert.match(sql, /new\.asked_at := old\.asked_at/);
  assert.match(sql, /new\.notice_starts_at := old\.notice_starts_at/);
  const route = readFileSync(new URL('../../api/_routes/session-notice.js', import.meta.url), 'utf8');
  assert.match(route, /runInviteNotices/);
  const reminders = readFileSync(new URL('../../api/_routes/coach-reminders.js', import.meta.url), 'utf8');
  assert.match(reminders, /inviteNotices\(/);
});

test('B146: a coach with no "Email clients see" still sends the .ics, the no-reply address its organiser, and the calendar links', async () => {
  const tables = { workshops: [{ ...WS }], coaches: [{ ...COACH, email: null }], workshop_attendees: [
    { id: 'a1', workshop_id: 'w1', name: 'Marisol Ortega', email: 'marisol@example.invalid', status: 'registered', time_zone: 'America/Chicago', survey_key: 'k1' },
    { id: 'a2', workshop_id: 'w1', name: 'Ola Berg', email: 'ola@example.invalid', status: 'waiting', time_zone: null, survey_key: 'k2' },
  ] };
  const sent = [];
  const send = async (_env, m) => { sent.push(m); return 'sent'; };
  const server = fakeServer(tables, [
    { id: 'n1', coach_id: 'c1', what: 'registered', workshop_id: 'w1', attendee_id: 'a1', created_at: NOW.toISOString() },
    { id: 'n2', coach_id: 'c1', what: 'waiting', workshop_id: 'w1', attendee_id: 'a2', created_at: NOW.toISOString() },
  ]);
  await inviteNotices({ server, send, now: () => NOW, env: { COACH_EMAIL_FROM: 'The Clarity Project <no-reply@example.invalid>' } }).run();
  const marisol = sent.find((m) => m.to === 'marisol@example.invalid');
  assert.equal(marisol.files.length, 1);
  const ics = Buffer.from(marisol.files[0].content, 'base64').toString('utf8');
  assert.match(ics, /ORGANIZER[^\n]*mailto:no-reply@example\.invalid/i);
  assert.match(textOf(marisol.doc), /Google Calendar/);
  assert.match(textOf(marisol.doc), /Outlook/);
  // The waiting list still has no invite and no calendar links.
  const ola = sent.find((m) => m.to === 'ola@example.invalid');
  assert.equal(ola.files.length, 0);
  assert.doesNotMatch(textOf(ola.doc), /Google Calendar/);
});

// B218 (cycle 24; NEXT.md 9 Dec 07:22): with no "Email clients see", replies go to the coach's sign-in email, never
// the no-reply address; and the time is an end time in the reader's zone ("14:00 to 16:30"), never "for 150 minutes".
test('B218: Reply-To falls back to the coach’s sign-in email, and the workshop reads 14:00 to 16:30', async () => {
  const attendees = [{ id: 'a1', workshop_id: 'w1', name: 'Harriet Pemberton', email: 'harriet@example.invalid', status: 'registered', time_zone: LON, survey_key: 'k1' }];
  const ws = { ...WS, starts_at: at('2026-12-24', '14:00'), ends_at: at('2026-12-24', '16:30') };
  const tables = { workshops: [ws], coaches: [{ ...COACH, email: null, user_id: 'u1' }], workshop_attendees: attendees };
  const sent = [];
  const server = fakeServer(tables, [{ id: 'n1', coach_id: 'c1', what: 'registered', workshop_id: 'w1', attendee_id: 'a1', created_at: NOW.toISOString() }]);
  let asked = 0;
  server.auth = { admin: { getUserById: async (id) => { asked += 1; return { data: { user: id === 'u1' ? { id, email: 'alex.signin@example.invalid' } : null }, error: null }; } } };
  await inviteNotices({ server, send: async (_e, m) => { sent.push(m); return 'sent'; }, now: () => NOW }).run();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].replyTo, 'alex.signin@example.invalid');
  assert.equal(asked, 1);
  assert.match(textOf(sent[0].doc), /It’s on Thu 24 Dec, 14:00 to 16:30 UK time\./);
  assert.doesNotMatch(textOf(sent[0].doc), /minutes|for 2/);
});
