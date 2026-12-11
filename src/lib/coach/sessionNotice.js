// A session booked, moved or cancelled tells the client by itself (follow-up 15, Tim, 7 Dec 2026; migration 095).
// The rules and words in one place, pure, shared by the server (api/_sessionNotices.js) and the coach portal, so every
// one is a unit test (tests/performance/session-notices.test.mjs).
//
//   - Every way a session is booked writes the call's row (coach_cal_items), and 095's triggers write one notice for
//     each booking, move or cancel of a call with someone to tell (`noticeOwned`). The server then makes ONE Google
//     Calendar event on the coach's connected calendar with the client as a guest (`sessionEvent`; Google emails the
//     invitation), or attaches an .ics invite when no Google Calendar is connected; makes, moves or deletes the Zoom
//     meeting ("Sam and Tim": `zoomTopic`); and sends the client one email of its own (emails.js's
//     sessionBookedEmail, sessionMovedEmail, sessionCancelledEmail), from the portal, named as the coach.
//   - A call's notices are told together (`noticeJobs`): booked then moved is one booking at the new time; booked then
//     cancelled before anyone was told is nothing; moved and moved back is nothing; a late move (a call cancelled and
//     another booked in one go by the same client) is one move.
//   - Nothing here waits as the coach's draft: booking, moving and cancelling are told by the server.
import { dayWords, wallClock, isZone } from '../time/index.js';
import { shownCallName } from '../callNames.js';

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const first = (name) => clean(name).split(' ')[0] || '';
const ms = (v) => (v instanceof Date ? v.getTime() : new Date(v).getTime());
const iso = (v) => new Date(ms(v)).toISOString();
const isLink = (v) => /^https:\/\/[^\s<>"]+$/.test(String(v || '').trim());

/** The calls the server tells about (095's _cal_notice_owned): one time with a time, a client call, a Discovery call or a Connection call. */
export const NOTICE_KINDS = Object.freeze(['client_call', 'chemistry', 'connection']);
export const noticeOwned = (item) => Boolean(item) && NOTICE_KINDS.includes(item.kind) && !item.all_day && !item.repeat_rule && !item.series_id && !item.travel_for;
/**
 * 125 (cycle 5, B86): the calls booked through a single-use link or a booking page, whatever their kind (a sponsor call,
 * a three-way, networking), are told by the server too, so the browser's Google and Zoom rounds leave them alone.
 * @param {object[]} bookings coach_bookings rows   @returns {Set<string>} their calls' ids
 */
export const bookedCallIds = (bookings = []) => new Set((bookings || []).filter((b) => b && b.item_id && (b.source === 'link' || b.source === 'page')).map((b) => b.item_id));

/**
 * What a single-use link's call is called inside a sentence (125, B86): the standard purposes in lower case ("Your
 * sponsor call with Alex is booked", the capitals rule), a Discovery or Connection call keeping its capital (their two
 * listed exceptions), and a name the coach typed kept as typed.
 */
const LINK_CALL_NAMES = ['Sponsor call', 'Three-way meeting', 'Extra session', 'Networking call', 'Call'];
export function linkCallWords(name) {
  const n = clean(name);
  return LINK_CALL_NAMES.includes(n) ? n.charAt(0).toLowerCase() + n.slice(1) : n;
}

/** A change the coach makes waits this long before it is told (095: the calendar's Undo), and the portal asks the server just after. */
export const NOTICE_DELAY_MS = 15000;
export const NOTICE_ASK_AFTER_MS = 17000;

/** What the call is, in a sentence: "coaching session", "Discovery call", "Connection call" or the call type's own name. */
export function whatOf(kind, callName = '') {
  if (kind === 'client_call') return 'coaching session';
  const named = clean(shownCallName(callName));
  if (named) return /^coaching session$/i.test(named) ? 'coaching session' : named;
  return kind === 'chemistry' ? 'Discovery call' : kind === 'connection' ? 'Connection call' : 'call';
}
const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** The Zoom meeting's topic: "Sam and Tim" (the client's first name, then the coach's). */
export function zoomTopic({ clientName = '', coachFirst = '' }) {
  const a = first(clientName);
  const b = first(coachFirst);
  return (a && b ? `${a} and ${b}` : a || b || 'Coaching session').slice(0, 200);
}

/** The event's title in both calendars: "Coaching session: Sam and Tim". */
export const eventTitle = ({ what = 'coaching session', clientName = '', coachFirst = '' }) => `${capital(what)}: ${zoomTopic({ clientName, coachFirst })}`.slice(0, 200);

/**
 * The event's description, short and in the portal's voice. It goes to every guest, so the coach's own notes never
 * go in it.
 */
export function eventDescription({ what = 'coaching session', coachName = '', minutes = null, joinUrl = null, place = '', placeKind = 'zoom', coachFirst = '', manageLink = null, whoCalls = 'coach' }) {
  const length = Number.isInteger(minutes) && minutes > 0 ? `${minutes}-minute ` : '';
  const who = clean(coachName);
  // Item 61: a phone call says who calls which number (no Zoom is made for it); in person, where. 130: when the client
  // calls, the number is the coach's own and the line says so ("Call Tim on …").
  const caller = clean(coachFirst) || who || 'Your coach';
  const phone = placeKind !== 'phone' ? ''
    : whoCalls === 'client' ? (clean(place) ? `By phone: call ${caller} on ${clean(place)}.` : `By phone: call ${caller} at the time.`)
      : (clean(place) ? `By phone: ${caller} will call you on ${clean(place)}.` : 'By phone.');
  return [
    `A ${length}${what}${who ? ` with ${who}` : ''}, booked through The Clarity Portal.`,
    isLink(joinUrl) ? `Join on Zoom: ${joinUrl}` : phone || (clean(place) ? `Where: ${clean(place)}` : ''),
    isLink(manageLink) ? `To move or cancel it: ${manageLink}` : '',
  ].filter(Boolean).join('\n\n');
}

const stampIn = (t, zone) => { const w = wallClock(t, zone); return `${w.date}T${w.time}:00`; };

/**
 * The one Google Calendar event for a call, on the coach's own calendar: the client (and anyone invited) as guests,
 * the Zoom link as its place and its conference details, the short description, in the call's own zone (the
 * client's), so their calendar shows the time they agreed to. `conference: false` leaves the conference details out
 * (the server's second try when Google refuses them).
 * @param {{ item: object, people: { name?: string, email: string }[], what: string, coachName: string, coachFirst: string, clientName: string,
 *   joinUrl?: string|null, meetingId?: string|null, manageLink?: string|null, conference?: boolean }} o
 */
export function sessionEvent({ item, people = [], what, coachName = '', coachFirst = '', clientName = '', joinUrl = null, meetingId = null, manageLink = null, conference = true }) {
  const zone = isZone(item.time_zone) ? item.time_zone : 'Europe/London';
  const minutes = Math.round((ms(item.ends_at) - ms(item.starts_at)) / 60000);
  const link = isLink(joinUrl) ? String(joinUrl).trim() : null;
  const place = link || clean(item.location) || undefined;
  const seen = new Set();
  const attendees = [];
  for (const p of people) {
    const email = String(p?.email || '').trim().toLowerCase();
    if (!email || seen.has(email)) continue;
    seen.add(email);
    attendees.push({ email, ...(clean(p.name) ? { displayName: clean(p.name) } : {}) });
  }
  return {
    summary: eventTitle({ what, clientName, coachFirst }),
    description: eventDescription({ what, coachName, minutes, joinUrl: link, place: link ? '' : item.location, placeKind: item.place_kind || 'zoom', coachFirst, manageLink, whoCalls: item.who_calls || 'coach' }),
    location: place,
    start: { dateTime: stampIn(item.starts_at, zone), timeZone: zone },
    end: { dateTime: stampIn(item.ends_at, zone), timeZone: zone },
    attendees,
    guestsCanInviteOthers: false,
    guestsCanModify: false,
    reminders: { useDefault: true },
    transparency: 'opaque',
    status: 'confirmed',
    extendedProperties: { private: { clarityId: item.id, clarityKind: item.kind, ...(item.session_id ? { claritySession: item.session_id } : {}), clarityBy: 'portal' } },
    ...(conference && link ? {
      conferenceData: {
        conferenceId: clean(meetingId) || undefined,
        conferenceSolution: { key: { type: 'addOn' }, name: 'Zoom Meeting' },
        entryPoints: [{ entryPointType: 'video', uri: link, label: link.replace(/^https:\/\//, '') }],
      },
    } : {}),
  };
}

const utcStamp = (t) => iso(t).replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/**
 * "Add to calendar" links for the email: Google Calendar's and Outlook's own pages, filled in. (Apple Calendar takes
 * the invite: Google's, or the .ics the email carries.)
 */
export function calendarLinks({ title, startsAt, endsAt, details = '', location = '' }) {
  const g = new URLSearchParams({ action: 'TEMPLATE', text: clean(title), dates: `${utcStamp(startsAt)}/${utcStamp(endsAt)}`, details: String(details || ''), location: clean(location) });
  const o = new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent', subject: clean(title), startdt: iso(startsAt), enddt: iso(endsAt), body: String(details || ''), location: clean(location) });
  return { google: `https://calendar.google.com/calendar/render?${g}`, outlook: `https://outlook.live.com/calendar/0/action/compose?${o}` };
}

// ---------------------------------------------------------------- the coach's words

export const CANCEL_SESSION = 'Cancel the session';
/** B513 (NEXT.md 10 Dec 22:22 answer 3): a Discovery call's, or any other told call's, panel cancels the call, as Google
 *  Calendar's event with guests, never Delete. */
export const CANCEL_CALL = 'Cancel the call';
/**
 * "Cancel Tuesday 8 December, 10:00 with Sam?" on the coach's own clock (the year only outside this year). B447
 * (cycle 34): the time is the coach portal's own 24-hour clock, as the session panel above it and the calendar draw it
 * (wallClock's "10:00"; time-zones.md rule 12: "The coach portal's own clock times stay 24-hour"), never clockWords'
 * 12-hour "10:00 am", which follows the zone's country and is for the client's own words (rule 5).
 */
export const cancelQuestion = ({ startsAt, zone, name, now = null }) => `Cancel ${dayWords(startsAt, zone, { long: true, month: 'long', now })}, ${wallClock(startsAt, zone).time}${first(name) ? ` with ${first(name)}` : ''}?`;
/**
 * B484 (NEXT.md 10 Dec 18:22 answer 1; Google Calendar's Send / Don't send): the check answers whether to tell with
 * two buttons, never a tick. Telling is the main button and comes first: "Cancel and tell Sam"; the other, "Cancel
 * without telling". A move asked the same way: "Move and tell Sam", "Move without telling".
 */
export const cancelTellWords = (name) => `Cancel and tell ${first(name) || 'them'}`;
export const CANCEL_QUIET = 'Cancel without telling';
export const moveTellWords = (name) => `Move and tell ${first(name) || 'them'}`;
export const MOVE_QUIET = 'Move without telling';
/** The toast once it is cancelled. */
export const cancelledWords = ({ name, tell }) => (tell && first(name) ? `Cancelled. ${first(name)} gets an email and the calendar cancellation.` : 'Cancelled.');
/** A move's toast once the server tells the client: "Moved to Wed 9 Dec, 10:00. Sam gets the new time." */
export const toldNewTime = (name) => `${first(name) || 'They'} ${first(name) ? 'gets' : 'get'} the new time.`;
/** A booking's toast once the server tells the client. */
export const bookedTold = (name, zoom) => `Booked. ${first(name) || 'They'} ${first(name) ? 'gets' : 'get'} an email and a calendar invite${zoom ? ' with the Zoom link' : ''}.`;

// ---------------------------------------------------------------- which notices are told how

/**
 * The jobs a claimed set of notices makes (095's rows, any order): one a call, and a late move's two halves as one
 * move. Each job: { kind: 'booked' | 'moved' | 'cancelled' | 'none', itemId, ids, was, tell, snapshot, from }
 *   `was`: the time the client last knew (a move's), `snapshot`: a cancelled call's kept facts, `from`: for a late
 *   move, the cancelled call whose Google event and Zoom meeting the new one takes over.
 */
export function noticeJobs(rows = []) {
  const sorted = [...(rows || [])].filter((r) => r && r.item_id).sort((a, b) => ms(a.created_at) - ms(b.created_at) || String(a.id).localeCompare(String(b.id)));
  const byItem = new Map();
  for (const r of sorted) { if (!byItem.has(r.item_id)) byItem.set(r.item_id, []); byItem.get(r.item_id).push(r); }
  const jobs = [];
  for (const [itemId, list] of byItem) {
    const ids = list.map((r) => r.id);
    const head = list[0];
    const last = list[list.length - 1];
    if (last.what === 'cancelled') {
      // Booked and cancelled before anyone was told: nothing to tell, but anything made for it still goes.
      jobs.push({ kind: 'cancelled', itemId, ids, was: last.was_starts_at, tell: head.what === 'booked' ? false : last.tell !== false, snapshot: last.snapshot || {}, from: null });
      continue;
    }
    const lastCancel = [...list].reverse().find((r) => r.what === 'cancelled');
    if (head.what === 'booked' && !lastCancel) { jobs.push({ kind: 'booked', itemId, ids, was: null, tell: last.tell !== false, snapshot: null, from: null }); continue; }
    // A move (or an Undo after a delete): the client last knew the first time of these.
    const was = head.what === 'moved' ? head.was_starts_at : head.what === 'cancelled' ? (head.snapshot?.notice_starts_at || head.was_starts_at) : null;
    // Cycle 37 (booking-0025): a call cancelled without telling and put back by Undo (the 'booked' rows after the
    // quiet cancel are the Undo's own) is put back quietly too, as Google Calendar's Undo of a "Don't send" delete
    // sends nothing; a told change after the Undo still tells. `restored`: the time the client last knew is the
    // server's own (the cancel's snapshot), never the row the device put back, whose notice_starts_at may be stale.
    const after = lastCancel ? list.slice(list.lastIndexOf(lastCancel) + 1) : [];
    const quietBack = Boolean(lastCancel) && lastCancel.tell === false && after.length > 0 && after.every((r) => r.what === 'booked');
    jobs.push({ kind: 'moved', itemId, ids, was, tell: quietBack ? false : last.tell !== false, snapshot: lastCancel?.snapshot || null, from: null, restored: Boolean(lastCancel) });
  }
  // A late move: a call cancelled and another booked for the same client in the same moment (051's and 073's moves
  // inside the notice keep the old session as a late cancellation and book a new one) is told as one move.
  const sameMoment = (a, b) => a && b && ms(a.created_at) === ms(b.created_at);
  for (const c of jobs.filter((j) => j.kind === 'cancelled' && j.snapshot?.profile_id)) {
    const cRow = rows.find((r) => r.id === c.ids[c.ids.length - 1]);
    const b = jobs.find((j) => j.kind === 'booked' && j !== c && rows.some((r) => j.ids.includes(r.id) && r.coach_id === cRow?.coach_id && sameMoment(r, cRow)));
    if (!b) continue;
    b.kind = 'moved';
    b.was = c.snapshot.notice_starts_at || c.was;
    b.from = c.snapshot;
    b.ids = [...b.ids, ...c.ids];
    c.kind = 'merged';
  }
  // An agreement cancelled with sessions still to come (Claude's call, 7 Dec): its calls go in one moment, for one client
  // of one coach, so they're told as ONE job and one email listing them all (each call's Zoom meeting and Google event
  // still go).
  const groups = new Map();
  for (const c of jobs.filter((j) => j.kind === 'cancelled' && j.tell && j.snapshot?.profile_id)) {
    const cRow = rows.find((r) => r.id === c.ids[c.ids.length - 1]);
    const key = `${cRow?.coach_id}|${c.snapshot.profile_id}|${ms(cRow?.created_at)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  for (const parts of groups.values()) {
    if (parts.length < 2) continue;
    parts.sort((a, b) => ms(a.snapshot.starts_at) - ms(b.snapshot.starts_at));
    const first = parts[0];
    jobs.push({ kind: 'cancelled_many', itemId: first.itemId, ids: parts.flatMap((p) => p.ids), was: null, tell: true, snapshot: first.snapshot, parts, from: null });
    for (const p of parts) p.kind = 'merged';
  }
  return jobs.filter((j) => j.kind !== 'merged');
}

/** Whether a move needs telling: the client last knew another time. */
export const movedSince = (was, item) => !was || ms(was) !== ms(item?.starts_at);
