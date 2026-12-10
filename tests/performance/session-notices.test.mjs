// Follow-up 15 (Tim, 7 Dec 2026; migration 095): a booked, moved or cancelled call tells its client by itself, the
// same whichever way it was booked. The pure rules (src/lib/coach/sessionNotice.js), the email (emails.js's
// sessionNoticeEmail), the server's work with Google, Zoom and the email all stood in (api/_sessionNotices.js), the
// calendar never listing the portal's own event twice, and the coach's Cancel the session. No key, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  calendarLinks, cancelQuestion, cancelledWords, cancelTellWords, CANCEL_QUIET, eventDescription, noticeJobs, noticeOwned, sessionEvent, whatOf, zoomTopic,
} from '../../src/lib/coach/sessionNotice.js';
import { sessionNoticeEmail, sessionsCancelledEmail } from '../../src/lib/email/emails.js';
import { renderEmail } from '../../src/lib/email/template.js';
import { sessionNotices } from '../../api/_sessionNotices.js';
import * as cal from '../../src/lib/coach/calendar.js';
import { instantAt } from '../../src/lib/time/index.js';

const LON = 'Europe/London';
const NY = 'America/New_York';
const NOW = new Date('2026-12-07T12:00:00Z');
const at = (day, time, zone = LON) => instantAt(day, time, zone).toISOString();

const COACH = { id: 'c1', full_name: 'Tim Dutton', display_first_name: 'Tim', email: 'tim@example.invalid' };
const SAM = { id: 'p1', name: 'Sam Rivers', email: 'sam@example.invalid', time_zone: NY, frequent_traveller: true };
const ITEM = {
  id: '11111111-1111-4111-8111-111111111111', coach_id: 'c1', kind: 'client_call', title: 'Sam Rivers', starts_at: at('2026-12-08', '10:00'), ends_at: at('2026-12-08', '11:00'),
  time_zone: NY, all_day: false, repeat_rule: null, series_id: null, travel_for: null, place_kind: 'zoom', location: null, meeting_link: null, meeting_id: null,
  profile_id: 'p1', session_id: '22222222-2222-4222-8222-222222222222', notes: 'Private: worried about the board', google_event_id: null, notice_starts_at: null,
};

// ---------------------------------------------------------------- the rules

test('only a single call with a time is told about', () => {
  assert.equal(noticeOwned(ITEM), true);
  assert.equal(noticeOwned({ ...ITEM, kind: 'chemistry' }), true);
  for (const x of [{ kind: 'own_time' }, { kind: 'other' }, { all_day: true }, { repeat_rule: { every: 'week' } }, { series_id: 'x' }, { travel_for: 'x' }]) assert.equal(noticeOwned({ ...ITEM, ...x }), false);
});

test('the Zoom topic and the event title name the client, then the coach', () => {
  assert.equal(zoomTopic({ clientName: 'Sam Rivers', coachFirst: 'Tim' }), 'Sam and Tim');
  assert.equal(zoomTopic({ clientName: 'Tim Dutton', coachFirst: 'Tim' }), 'Tim and Tim');
  assert.equal(whatOf('client_call'), 'coaching session');
  assert.equal(whatOf('chemistry', 'Chemistry Call'), 'Discovery call');
});

test('the Google event: the client as a guest, the Zoom link as its place and conference, in the client\'s zone, no private notes', () => {
  const ev = sessionEvent({ item: ITEM, people: [{ name: 'Sam Rivers', email: 'Sam@Example.invalid' }, { email: 'sam@example.invalid' }], what: 'coaching session', coachName: 'Tim Dutton', coachFirst: 'Tim',
    clientName: 'Sam Rivers', joinUrl: 'https://zoom.us/j/123', meetingId: '123', manageLink: 'https://portal.theclarityproject.co.uk/l/abc' });
  assert.equal(ev.summary, 'Coaching session: Sam and Tim');
  assert.deepEqual(ev.attendees, [{ email: 'sam@example.invalid', displayName: 'Sam Rivers' }]);
  assert.equal(ev.location, 'https://zoom.us/j/123');
  assert.deepEqual(ev.start, { dateTime: '2026-12-08T05:00:00', timeZone: NY });
  assert.equal(ev.conferenceData.entryPoints[0].uri, 'https://zoom.us/j/123');
  assert.equal(ev.conferenceData.conferenceSolution.key.type, 'addOn');
  assert.equal(ev.extendedProperties.private.clarityId, ITEM.id);
  assert.doesNotMatch(ev.description, /worried/);
  assert.match(ev.description, /^A 60-minute coaching session with Tim Dutton, booked through The Clarity Portal\./);
  assert.match(ev.description, /Join on Zoom: https:\/\/zoom\.us\/j\/123/);
  assert.equal(sessionEvent({ item: ITEM, people: [], what: 'coaching session', joinUrl: 'https://zoom.us/j/1', conference: false }).conferenceData, undefined);
  assert.equal(eventDescription({ what: 'Discovery call', place: '1 High St' }), 'A Discovery call, booked through The Clarity Portal.\n\nWhere: 1 High St');
});

test('Add to calendar links are Google\'s and Outlook\'s own pages, filled in', () => {
  const l = calendarLinks({ title: 'Coaching session: Sam and Tim', startsAt: ITEM.starts_at, endsAt: ITEM.ends_at, location: 'https://zoom.us/j/1' });
  assert.match(l.google, /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE&text=Coaching\+session%3A\+Sam\+and\+Tim&dates=20261208T100000Z%2F20261208T110000Z/);
  assert.match(l.outlook, /^https:\/\/outlook\.live\.com\/calendar\/0\/action\/compose\?/);
});

test('the coach\'s words: one question, two buttons (B484: telling the main one), a calm toast', () => {
  assert.equal(cancelQuestion({ startsAt: ITEM.starts_at, zone: LON, name: 'Sam Rivers', now: NOW }), 'Cancel Tuesday 8 December, 10:00 with Sam?');
  assert.equal(cancelTellWords('Sam Rivers'), 'Cancel and tell Sam');
  assert.equal(CANCEL_QUIET, 'Cancel without telling');
  assert.equal(cancelledWords({ name: 'Sam Rivers', tell: false }), 'Cancelled.');
});

test('a call\'s notices are told once, together', () => {
  const r = (id, what, t, extra = {}) => ({ id, item_id: extra.item || 'a', coach_id: 'c1', what, created_at: `2026-12-07T10:00:0${t}Z`, tell: true, ...extra });
  assert.deepEqual(noticeJobs([r('1', 'booked', 1), r('2', 'moved', 2, { was_starts_at: 'x' })]).map((j) => j.kind), ['booked']);
  assert.deepEqual(noticeJobs([r('1', 'booked', 1), r('2', 'cancelled', 2)]).map((j) => [j.kind, j.tell]), [['cancelled', false]]);
  const moved = noticeJobs([r('1', 'moved', 1, { was_starts_at: 'T0' }), r('2', 'moved', 2, { was_starts_at: 'T1' })]);
  assert.deepEqual(moved.map((j) => [j.kind, j.was]), [['moved', 'T0']]);
  // A late move: one call cancelled and another booked in the same moment, for the same client.
  const late = noticeJobs([r('1', 'cancelled', 1, { snapshot: { profile_id: 'p1', notice_starts_at: 'T0', google_event_id: 'ev' } }), r('2', 'booked', 1, { item: 'b' })]);
  assert.deepEqual(late.map((j) => [j.kind, j.itemId, j.was, j.from?.google_event_id]), [['moved', 'b', 'T0', 'ev']]);
});

// ---------------------------------------------------------------- the email

test('the email: the reader\'s own time, the length, Join on Zoom, Add to calendar, the traveller line, where the invite is', () => {
  const doc = sessionNoticeEmail({ kind: 'booked', coach: 'Tim', at: ITEM.starts_at, zone: NY, minutes: 60, zoomLink: 'https://zoom.us/j/1', manageLink: 'https://portal.theclarityproject.co.uk/l/x',
    calendarLinks: { google: 'https://calendar.google.com/x', outlook: 'https://outlook.live.com/x' }, invite: 'google', frequentTraveller: true, prep: true });
  const { subject, text } = renderEmail(doc);
  assert.equal(subject, 'Your coaching session with Tim is booked for Tue 8 Dec');
  assert.match(text, /booked for Tue 8 Dec at 5:00 am New York time, for 60 minutes on Zoom\./);
  assert.match(text, /Travelling\? Your calendar invite moves with you\./);
  assert.match(text, /Google Calendar is sending you an invitation too/);
  assert.match(text, /Join on Zoom:\nhttps:\/\/zoom\.us\/j\/1/);
  // Google sends the invitation itself, so the email doesn't offer to add it again (Claude's call, 7 Dec).
  assert.doesNotMatch(text, /Add to Google Calendar|Add to Outlook/);
  assert.equal((text.match(/Join on Zoom/g) || []).length, 1);
  // With no calendar connected (the .ics attached, or none), the Add to calendar links stay.
  const own = renderEmail(sessionNoticeEmail({ kind: 'booked', coach: 'Tim', at: ITEM.starts_at, zone: NY, minutes: 60, zoomLink: 'https://zoom.us/j/1',
    calendarLinks: { google: 'https://calendar.google.com/x', outlook: 'https://outlook.live.com/x' }, invite: 'attached' })).text;
  assert.match(own, /Add to Google Calendar:/);
  assert.match(own, /Add to Outlook:/);
  const moved = renderEmail(sessionNoticeEmail({ kind: 'moved', coach: 'Tim', at: at('2026-12-09', '10:00'), was: ITEM.starts_at, zone: LON, invite: 'attached' })).text;
  assert.match(moved, /now on Wed 9 Dec at 10:00 UK time\.\n\nIt was Tue 8 Dec at 10:00 UK time\./);
  assert.match(moved, /The calendar invite is attached\./);
  const gone = renderEmail(sessionNoticeEmail({ kind: 'cancelled', coach: 'Tim', at: ITEM.starts_at, zone: LON, invite: 'attached', late: true }));
  assert.equal(gone.subject, 'Your coaching session on Tue 8 Dec is cancelled');
  assert.match(gone.text, /less than 24 hours’ notice/);
  assert.doesNotMatch(gone.text, /Travelling/);
});

// ---------------------------------------------------------------- the server, with Google, Zoom and the email stood in

function fakeServer({ items = [], clients = [SAM], bookings = [], guests = [], notices = [], google = true }) {
  const tables = {
    coach_cal_items: items.map((i) => ({ ...i })), client_profiles: clients, coach_bookings: bookings, coach_cal_guests: guests, coaches: [COACH], coach_call_types: [{ id: 't1', name: 'Discovery call' }],
    coach_connections: google ? [{ coach_id: 'c1', service: 'google_calendar', secret: 'refresh', status: 'on' }] : [],
  };
  const finished = [];
  const query = (name) => {
    let rows = tables[name] || [];
    let patch = null;
    const q = {
      select: () => q, order: () => q, limit: () => q,
      eq: (k, v) => { rows = rows.filter((r) => r[k] === v); if (patch) { for (const r of rows) Object.assign(r, patch); } return q; },
      update: (p) => { patch = p; return q; },
      maybeSingle: async () => ({ data: rows[0] || null, error: null }),
      then: (ok) => ok({ data: rows, error: null }),
    };
    return q;
  };
  return {
    tables, finished,
    from: query,
    rpc: async (name, args) => {
      if (name === 'session_notices_claim') { const out = notices.splice(0); return { data: out, error: null }; }
      if (name === 'session_notices_finish') { finished.push(args); return { data: 1, error: null }; }
      if (name === 'link_make_for') return { data: { token: 'a'.repeat(64) }, error: null };
      return { data: null, error: { code: 'PGRST202' } };
    },
  };
}

function fakeFetch() {
  const calls = [];
  const fetcher = async (url, init = {}) => {
    const body = init.body && typeof init.body === 'string' && init.body.startsWith('{') ? JSON.parse(init.body) : null;
    calls.push({ url: String(url), method: init.method || 'GET', body });
    const json = (j, status = 200) => ({ ok: status < 300, status, json: async () => j, text: async () => JSON.stringify(j) });
    if (url.startsWith('https://zoom.us/oauth')) return json({ access_token: 'z' });
    if (url.startsWith('https://oauth2.googleapis.com')) return json({ access_token: 'g' });
    if (url === 'https://api.zoom.us/v2/users/me/meetings') return json({ id: 987, join_url: 'https://zoom.us/j/987' });
    if (url.startsWith('https://api.zoom.us/v2/meetings/')) return json({}, init.method === 'DELETE' ? 204 : 204);
    if (url.startsWith('https://www.googleapis.com/calendar/v3/calendars/primary/events')) return init.method === 'DELETE' ? json({}, 204) : json({ id: 'ev1', etag: '"e1"' });
    return json({}, 404);
  };
  return { fetcher, calls };
}

const ENV = { GOOGLE_CALENDAR_CLIENT_ID: 'id', GOOGLE_CALENDAR_CLIENT_SECRET: 's', ZOOM_ACCOUNT_ID: 'a', ZOOM_CLIENT_ID: 'b', ZOOM_CLIENT_SECRET: 'c' };
const notice = (what, item, extra = {}) => ({ id: `n-${what}-${item.id}`, item_id: item.id, coach_id: 'c1', what, tell: true, created_at: NOW.toISOString(), ...extra });

async function runOne({ item, what = 'booked', google = true, bookings = [], guests = [], clients, extra = {} }) {
  const server = fakeServer({ items: [item], bookings, guests, clients, notices: [notice(what, item, extra)], google });
  const { fetcher, calls } = fakeFetch();
  const sent = [];
  const send = async (env, m) => { sent.push(m); return 'sent'; };
  await sessionNotices({ server, env: ENV, fetcher, send, now: () => NOW }).run();
  return { server, calls, sent, item: server.tables.coach_cal_items[0] };
}

// Every way of booking writes the call's row in its own shape: each is told the same way.
const PATHS = {
  'the coach books (Add a session, Book a call)': () => ({ ...cal.bookCallPlan({ starts: [new Date(ITEM.starts_at)], minutes: 60, zone: NY, title: 'Sam Rivers', client: { id: 'p1', name: 'Sam Rivers' } }, { coachId: 'c1', newId: (() => { let n = 0; return () => `33333333-3333-4333-8333-33333333333${n++}`; })() }).save.find(([t]) => t === cal.T.items)[1] }),
  'a session added from the client\'s page': () => cal.sessionCallItem({ id: ITEM.session_id, coach_id: 'c1', profile_id: 'p1', starts_at: ITEM.starts_at, minutes: 60 }, { id: ITEM.id, title: 'Sam Rivers', zone: NY }),
  'the client books from their booking page (my_session_book)': () => ({ ...ITEM }),
  'a one-click link (link_book)': () => ({ ...ITEM }),
};

for (const [name, make] of Object.entries(PATHS)) {
  test(`every booking path makes the same event and email: ${name}`, async () => {
    const item = { ...ITEM, ...make(), coach_id: 'c1', profile_id: 'p1' };
    const { calls, sent, item: after } = await runOne({ item });
    const zoom = calls.find((c) => c.url === 'https://api.zoom.us/v2/users/me/meetings');
    assert.equal(zoom.body.topic, 'Sam and Tim');
    assert.deepEqual(zoom.body.settings.meeting_invitees, []);
    const ev = calls.find((c) => c.url.startsWith('https://www.googleapis.com/calendar/v3/calendars/primary/events?') && c.method === 'POST');
    assert.match(ev.url, /sendUpdates=all/);
    assert.match(ev.url, /conferenceDataVersion=1/);
    assert.deepEqual(ev.body.attendees, [{ email: 'sam@example.invalid', displayName: 'Sam Rivers' }]);
    assert.equal(ev.body.location, 'https://zoom.us/j/987');
    assert.equal(sent.length, 1, 'one email a booking');
    assert.equal(sent[0].to, 'sam@example.invalid');
    assert.equal(sent[0].fromName, 'Tim Dutton');
    assert.equal(sent[0].files.length, 0, 'Google sends the invite, so nothing is attached');
    assert.match(renderEmail(sent[0].doc).text, /Google Calendar is sending you an invitation too/);
    assert.equal(after.google_event_id, 'ev1');
    assert.equal(after.meeting_link, 'https://zoom.us/j/987');
    assert.equal(after.notice_starts_at, item.starts_at);
  });
}

test('the public Discovery call page: the visitor is the guest, with their own link to move or cancel', async () => {
  const item = { ...ITEM, kind: 'chemistry', profile_id: null, session_id: null, title: 'Dana Lee' };
  const { calls, sent } = await runOne({ item, clients: [], bookings: [{ item_id: item.id, name: 'Dana Lee', email: 'dana@example.invalid', time_zone: LON, guest_key: 'k1', source: 'page', call_type_id: 't1' }] });
  const ev = calls.find((c) => c.method === 'POST' && c.url.includes('/events?'));
  assert.deepEqual(ev.body.attendees, [{ email: 'dana@example.invalid', displayName: 'Dana Lee' }]);
  assert.equal(ev.body.summary, 'Discovery call: Dana and Tim');
  assert.equal(sent.length, 1);
  assert.match(renderEmail(sent[0].doc).text, /Your Discovery call with Tim is booked for Tue 8 Dec at 10:00 UK time/);
  assert.match(renderEmail(sent[0].doc).text, /\/book\/mine\/k1/);
});

test('no Google Calendar connected: the email carries the .ics invite', async () => {
  const { calls, sent } = await runOne({ item: { ...ITEM }, google: false });
  assert.equal(calls.some((c) => c.url.includes('googleapis.com/calendar')), false);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].files[0].filename, 'invite.ics');
  const ics = Buffer.from(sent[0].files[0].content, 'base64').toString();
  assert.match(ics, /METHOD:REQUEST/);
  assert.match(ics, /UID:11111111-1111-4111-8111-111111111111@theclarityportal/);
  assert.match(renderEmail(sent[0].doc).text, /The calendar invite is attached\./);
});

test('a move updates the same Google event and Zoom meeting, and sends one short "moved" email', async () => {
  const item = { ...ITEM, starts_at: at('2026-12-09', '10:00'), ends_at: at('2026-12-09', '11:00'), google_event_id: 'ev1', meeting_id: '987', meeting_link: 'https://zoom.us/j/987', notice_starts_at: ITEM.starts_at };
  const { calls, sent } = await runOne({ item, what: 'moved', extra: { was_starts_at: ITEM.starts_at } });
  assert.ok(calls.some((c) => c.method === 'PATCH' && c.url.startsWith('https://api.zoom.us/v2/meetings/987')));
  const ev = calls.find((c) => c.method === 'PATCH' && c.url.includes('/events/ev1?'));
  assert.match(ev.url, /sendUpdates=all/);
  assert.equal(calls.some((c) => c.method === 'POST' && c.url.includes('/events?')), false, 'never a second event');
  assert.equal(sent.length, 1);
  assert.match(renderEmail(sent[0].doc).text, /It was Tue 8 Dec at 5:00 am New York time\./);
});

test('moved and moved back before anyone was told tells nobody', async () => {
  const item = { ...ITEM, google_event_id: 'ev1', notice_starts_at: ITEM.starts_at };
  const { calls, sent } = await runOne({ item, what: 'moved', extra: { was_starts_at: ITEM.starts_at } });
  assert.equal(sent.length, 0);
  assert.equal(calls.length, 0);
});

test('a cancel cancels the Google event, deletes the Zoom meeting and sends the cancelled email; unticked Tell does it quietly', async () => {
  const snapshot = { ...ITEM, google_event_id: 'ev1', meeting_id: '987', notice_starts_at: ITEM.starts_at, client: SAM };
  const told = await runOne({ item: { ...ITEM }, what: 'cancelled', extra: { snapshot } });
  assert.ok(told.calls.some((c) => c.method === 'DELETE' && c.url.startsWith('https://api.zoom.us/v2/meetings/987')));
  assert.ok(told.calls.some((c) => c.method === 'DELETE' && /\/events\/ev1\?sendUpdates=all/.test(c.url)));
  assert.equal(told.sent.length, 1);
  assert.match(renderEmail(told.sent[0].doc).subject, /is cancelled/);
  const quiet = await runOne({ item: { ...ITEM }, what: 'cancelled', extra: { snapshot, tell: false } });
  assert.ok(quiet.calls.some((c) => c.method === 'DELETE' && /\/events\/ev1\?sendUpdates=none/.test(c.url)));
  assert.equal(quiet.sent.length, 0);
});

// ---------------------------------------------------------------- the calendar

test('the portal\'s own Google event is never listed a second time', () => {
  const call = { ...ITEM, google_event_id: 'ev1' };
  const echo = { ...ITEM, id: 'echo', kind: 'other', session_id: null, profile_id: null, google_event_id: 'ev1' };
  const lookalike = { ...echo, id: 'echo2', google_event_id: 'ev-other' };
  assert.deepEqual(cal.hideEchoes([call, echo, lookalike]).map((i) => i.id), [ITEM.id]);
  // An event read from Google carrying an item's id that isn't on this device is never made into an item.
  const merged = cal.mergeFromGoogle({ items: [], events: [{ id: 'ev9', etag: 'e', summary: 'Coaching session: Sam and Tim', start: { dateTime: ITEM.starts_at }, end: { dateTime: ITEM.ends_at }, extendedProperties: { private: { clarityId: 'gone' } } }], now: NOW, coachZone: LON, newId: () => 'n' });
  assert.equal(merged.save.length, 0);
  // A call the server owns keeps its own title when its event comes back.
  const back = cal.mergeFromGoogle({ items: [{ ...call, google_etag: '"old" x' }], events: [{ id: 'ev1', etag: '"e2"', summary: 'Coaching session: Sam and Tim', start: { dateTime: ITEM.starts_at }, end: { dateTime: ITEM.ends_at } }], now: NOW, coachZone: LON, newId: () => 'n' });
  assert.equal(back.save[0][1].title, 'Sam Rivers');
});

test('Cancel the session: told by the server, never a drafted note; Tell unticked keeps tell_client false on the row first', () => {
  const session = { id: ITEM.session_id, outcome: null, recap_sent_at: null };
  const e = { type: 'item', kind: 'client_call', isCall: true, title: 'Sam Rivers', item: ITEM, session, startsAt: new Date(ITEM.starts_at), endsAt: new Date(ITEM.ends_at) };
  const told = cal.deleteEntry(e, { data: { items: [ITEM], guests: [] }, coachZone: LON, notices: true, tellClient: true });
  assert.equal(told.tell, undefined);
  assert.deepEqual(told.save, []);
  assert.deepEqual(told.remove, [[cal.T.items, ITEM.id], [cal.T.sessions, session.id]]);
  const quiet = cal.deleteEntry(e, { data: { items: [ITEM], guests: [] }, coachZone: LON, notices: true, tellClient: false });
  assert.equal(quiet.save[0][1].tell_client, false);
  assert.equal(quiet.words, 'Cancelled.');
  // Before 095 the older drafted note stays.
  assert.ok(cal.deleteEntry(e, { data: { items: [ITEM] }, coachZone: LON }).tell);
  const moved = cal.moveEntry(e, { times: { starts_at: at('2026-12-09', '10:00'), ends_at: at('2026-12-09', '11:00') } }, { data: { items: [ITEM] }, coachZone: LON, notices: true, now: NOW });
  assert.equal(moved.tell, null);
  assert.match(moved.words, /Sam gets the new time\./);
});

test('the session panel and Edit the call share the one Cancel the session step', () => {
  const brief = readFileSync(new URL('../../src/pages/coach/Brief.jsx', import.meta.url), 'utf8');
  const panels = readFileSync(new URL('../../src/pages/coach/calendarPanels.jsx', import.meta.url), 'utf8');
  for (const src of [brief, panels]) assert.match(src, /CancelSessionStep/);
  assert.match(brief, /eyebrow=\{label\}/);
});


// ---------------------------------------------------------------- an agreement cancelled with sessions to come (Claude's call, 7 Dec)

test('an agreement cancelled with sessions still to come: one job and ONE email listing them all, in the reader\'s zone', () => {
  const when = '2026-12-07T10:00:00.000Z';
  const row = (id, starts) => ({ id, item_id: `item-${id}`, coach_id: 'c1', what: 'cancelled', tell: true, created_at: when,
    snapshot: { profile_id: 'p1', starts_at: starts, ends_at: starts, client: { name: 'Sam', email: 'sam@example.invalid' } } });
  const jobs = noticeJobs([row('a', '2026-12-16T11:00:00.000Z'), row('b', '2026-12-09T11:00:00.000Z'), row('c', '2026-12-23T11:00:00.000Z')]);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].kind, 'cancelled_many');
  assert.deepEqual(jobs[0].parts.map((p) => p.snapshot.starts_at.slice(0, 10)), ['2026-12-09', '2026-12-16', '2026-12-23']);
  assert.equal(jobs[0].ids.length, 3);
  // One cancelled alone, or another client's in the same moment, stays its own.
  const other = { ...row('d', '2026-12-10T11:00:00.000Z'), snapshot: { ...row('d', '2026-12-10T11:00:00.000Z').snapshot, profile_id: 'p2' } };
  assert.deepEqual(noticeJobs([row('a', '2026-12-16T11:00:00.000Z'), other]).map((j) => j.kind).sort(), ['cancelled', 'cancelled']);
  const doc = sessionsCancelledEmail({ coach: 'Tim', ats: ['2026-12-16T11:00:00.000Z', '2026-12-09T11:00:00.000Z'], zone: NY, invite: 'google', manageLink: 'https://portal.theclarityproject.co.uk/coaching' });
  const { subject, text } = renderEmail(doc);
  assert.equal(subject, 'Your 2 coaching sessions with Tim are cancelled');
  assert.match(text, /These 2 coaching sessions with Tim are cancelled\./);
  assert.match(text, /Wed 9 Dec: 6:00 am New York time[\s\S]*Wed 16 Dec: 6:00 am New York time/);
  assert.match(text, /Google Calendar is taking them out of your calendar too\./);
});

// ---------------------------------------------------------------- item 61 (cycle 5, 118): a phone call and in person

test('a phone call makes no Zoom meeting, and the invite and the email carry the number to call', async () => {
  const phone = { ...ITEM, place_kind: 'phone', location: '+447700900123', meeting_link: 'https://zoom.us/j/left-over' };
  const { calls, sent, item: after } = await runOne({ item: phone });
  assert.equal(calls.filter((c) => /zoom\.us/.test(c.url)).length, 0, 'no Zoom for a phone call');
  const ev = calls.find((c) => c.url.startsWith('https://www.googleapis.com/calendar/v3/calendars/primary/events?') && c.method === 'POST');
  assert.equal(ev.body.location, '+447700900123');
  assert.equal(ev.body.conferenceData, undefined, 'no Zoom conference on the invite');
  assert.match(ev.body.description, /By phone: Tim will call you on \+447700900123\./);
  assert.equal(sent.length, 1);
  const text = renderEmail(sent[0].doc).text;
  assert.match(text, /by phone/);
  assert.match(text, /Tim will call you on \+447700900123\./);
  assert.doesNotMatch(text, /Join on Zoom|zoom\.us/);
  assert.equal(after.meeting_id ?? null, null);
});

// 130 (cycle 6, "Who calls?"): when the client calls, the server's invite and email say so, with the coach's number.
test('a phone call the client makes: the invite and the email say "Call Tim on …", never that Tim will call', async () => {
  const theirs = { ...ITEM, place_kind: 'phone', location: '+447700900999', who_calls: 'client' };
  const { calls, sent } = await runOne({ item: theirs });
  const ev = calls.find((c) => c.url.startsWith('https://www.googleapis.com/calendar/v3/calendars/primary/events?') && c.method === 'POST');
  assert.equal(ev.body.location, '+447700900999');
  assert.match(ev.body.description, /By phone: call Tim on \+447700900999\./);
  assert.doesNotMatch(ev.body.description, /will call you/);
  const text = renderEmail(sent[0].doc).text;
  assert.match(text, /Call Tim on \+447700900999\./);
  assert.doesNotMatch(text, /will call you/);
});

test('in person makes no Zoom meeting, and the invite and the email say where', async () => {
  const here = { ...ITEM, place_kind: 'in_person', location: 'Saltash Rowing Club boathouse' };
  const { calls, sent } = await runOne({ item: here });
  assert.equal(calls.filter((c) => /zoom\.us/.test(c.url)).length, 0);
  const ev = calls.find((c) => c.url.startsWith('https://www.googleapis.com/calendar/v3/calendars/primary/events?') && c.method === 'POST');
  assert.equal(ev.body.location, 'Saltash Rowing Club boathouse');
  assert.match(ev.body.description, /Where: Saltash Rowing Club boathouse/);
  const text = renderEmail(sent[0].doc).text;
  assert.match(text, /in person/);
  assert.match(text, /It’s at Saltash Rowing Club boathouse\./);
});

test('the email and the description for a phone call, with and without the number; a cancel never says it', () => {
  assert.match(eventDescription({ what: 'coaching session', coachName: 'Tim Dutton', coachFirst: 'Tim', minutes: 45, placeKind: 'phone', place: '+1 563 555 0100' }), /A 45-minute coaching session with Tim Dutton[^]*By phone: Tim will call you on \+1 563 555 0100\./);
  assert.match(eventDescription({ placeKind: 'phone', place: '' }), /By phone\./);
  const booked = renderEmail(sessionNoticeEmail({ kind: 'booked', coach: 'Tim', at: ITEM.starts_at, zone: NY, minutes: 120, placeKind: 'phone', place: '+1 563 555 0100' })).text;
  assert.match(booked, /120 minutes|2 hours/);
  assert.match(booked, /Tim will call you on \+1 563 555 0100\./);
  const moved = renderEmail(sessionNoticeEmail({ kind: 'moved', coach: 'Tim', at: ITEM.starts_at, was: ITEM.starts_at, zone: NY, placeKind: 'phone', place: '+1 563 555 0100' })).text;
  assert.match(moved, /Tim will call you on/);
  const cancelled = renderEmail(sessionNoticeEmail({ kind: 'cancelled', coach: 'Tim', at: ITEM.starts_at, zone: NY, placeKind: 'phone', place: '+1 563 555 0100' })).text;
  assert.doesNotMatch(cancelled, /will call you/);
});
