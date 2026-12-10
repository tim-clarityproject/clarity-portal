// What's happened (follow-up 17, item 6; Tim, 7 Dec 2026): alerts in the portal only. The things that happen without
// the coach (a client books, moves or cancels a session, signs an agreement, settles an invoice; a quote question, a
// Health Check finished, a partner agreement signed) are the coach's notifications (`coach_notifications`, written by
// the database's own `_coach_notify` and its triggers), and Today shows them in one card, Gmail's pattern for what's
// new: newest first, each with its title, its quiet detail and when, opening what it's about and marked read once
// opened. The rules live here so Today, the bell and the tests read them the same way; any kind the database adds later
// shows by its own title, with no change here.
import { dayOfInstant } from '../time/index.js';
import { parseDbTimestamp } from '../dateFormatter.js';

/** The window event that opens the bell's whole list (Today's "Show all"; the bell lives in the frame). */
export const OPEN_BELL = 'clarity-coach-open-bell';

/** At most this many on Today; the rest are a "Show all" away (the bell). */
export const EVENTS_ON_TODAY = 6;

const msOf = (n) => {
  const d = parseDbTimestamp(n?.created_at);
  return d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : 0;
};

/**
 * The events Today shows: every one not read yet (whatever its day), and every one from today on the coach's own clock
 * (read or not, so what happened today stays in view after it's opened), newest first.
 * @param {object[]} notifications   @param {{ todayKey: string }} on
 * @returns {{ rows: object[], more: number, unread: number }}
 */
export function todayEvents(notifications, { todayKey, max = EVENTS_ON_TODAY } = {}) {
  const shown = (notifications || [])
    .filter((n) => n && n.id && (!n.read_at || (msOf(n) && dayOfInstant(new Date(msOf(n))) === todayKey)))
    .sort((a, b) => msOf(b) - msOf(a));
  return { rows: shown.slice(0, max), more: Math.max(0, shown.length - max), unread: shown.filter((n) => !n.read_at).length };
}

/**
 * Where an event opens: the session's own panel when the session is in the coach's list, else the page it's about.
 * Null when it is about nothing that opens (it is still marked read).
 * @returns {{ brief: string }|{ to: string }|null}
 */
export function eventTarget(n, { sessions = [], agreements = [], leads = [] } = {}) {
  const id = n?.item_id;
  if (!id) return null;
  switch (n.item_kind) {
    case 'session': return sessions.some((s) => s.id === id) ? { brief: id } : { to: '/coach/calendar' };
    case 'booking': case 'poll': return { to: '/coach/calendar' };
    case 'client': return { to: `/coach/clients/${id}` };
    case 'organisation': return { to: `/coach/organisations/${id}` };
    case 'workshop': return { to: `/coach/workshops/${id}` };
    case 'agreement': case 'quote': {
      // B44: an agreement on a record that only carries an open lead's quote opens the lead, where Make [name] a client is.
      const a = agreements.find((x) => x.id === id);
      const lead = a?.profile_id ? leads.find((l) => !l.won_at && !l.won_profile_id && !l.merged_into && l.quote_profile_id === a.profile_id) : null;
      return { to: lead ? `/coach/leads/${lead.id}` : `/coach/agreements/${id}` };
    }
    case 'invoice': return { to: `/coach/invoices/${id}` };
    case 'health_check': return { to: '/coach/guests' };
    case 'profile': return { to: '/coach/settings/you' };
    // A to-do's reminder (follow-up 18): To-dos, with that to-do open.
    case 'todo': return { to: `/coach/todos?open=${id}` };
    default: return null;
  }
}

/**
 * The coach's own Mark as settled, told as theirs (cycle 3, B20): the database's paid trigger (099) writes "Sam Carter
 * settled invoice CLARITY-0123" for any way an invoice becomes paid, so once the coach has settled it by hand the
 * server rewrites that one note as "You marked invoice CLARITY-0123 as settled", with who it was for as its detail,
 * and read (Gmail's pattern: your own action isn't news).
 * @param {{ number?: string, who?: string }} a
 * @returns {{ title: string, detail: string|null }}
 */
export function ownSettleNote({ number = '', who = '' } = {}) {
  const no = String(number || '').trim();
  const name = String(who || '').trim();
  return { title: no ? `You marked invoice ${no} as settled` : 'You marked an invoice as settled', detail: name || null };
}

/**
 * An event's title as the coach reads it (B116, cycle 7): a booking says what was booked, with its article, and when
 * the call is, as Calendly's "New event: … for Fri 11 Dec, 09:30" does. The database writes "Saoirse booked Discovery
 * call" (051, 118, 125) and "Sam booked a session"; this reads the booking or the session for its time, on the coach's
 * own clock through `when` (the page passes `whenWords`), and leaves every other title as it is.
 *
 * B370 (cycle 31; Tim, 9 Dec 23:22): a move says what moved and where to, "Saoirse moved their Discovery call to Fri 11
 * Dec, 15:45" ("… moved their session to …"), where the database writes "… moved their call" (051) or "… moved a
 * session" (099, 118). A title never names a time that wasn't booked: the booked alert shows the booking's time only
 * while it has never moved (the time first booked isn't kept anywhere the device reads), and a moved alert shows the
 * booking's time only while that move is still the booking's last (its `moved_at` is the alert's own moment, the same
 * transaction), so a later move by the coach or the visitor leaves the older alert without a time.
 * @param {{ title: string, kind?: string, item_kind?: string, item_id?: string, created_at?: string }} n
 * @param {{ bookings?: object[], sessions?: object[], callTypes?: object[], when?: (at: string) => string }} rows
 */
export function eventTitle(n, { bookings = [], sessions = [], callTypes = [], when = null } = {}) {
  const title = String(n?.title || '');
  if (n?.kind !== 'booking') return title;
  const booking = bookingOf(n, bookings);
  const moved = title.match(/^(.+?) moved (their call|a session|their session)$/);
  if (moved) {
    const who = moved[1];
    const isSession = n.item_kind === 'session' || / session$/.test(moved[2]);
    const type = !isSession && booking?.call_type_id ? callTypes.find((t) => t.id === booking.call_type_id) : null;
    const what = isSession ? 'session' : String(type?.name || '').trim() || 'call';
    const stillLast = booking?.starts_at && booking?.moved_at && n.created_at && sameMoment(booking.moved_at, n.created_at);
    const time = stillLast && when ? when(booking.starts_at) : '';
    return time ? `${who} moved their ${what} to ${time}` : `${who} moved their ${what}`;
  }
  const at = title.indexOf(' booked ');
  if (at < 1) return title;
  const who = title.slice(0, at);
  let what = title.slice(at + ' booked '.length).trim();
  if (/ for .+$/.test(what)) return title; // already says when
  if (!/^(a|an|the)\s/i.test(what)) what = `${/^[aeiou]/i.test(what) ? 'an' : 'a'} ${what}`;
  let start = '';
  if (booking) start = booking.moved_at || booking.moved_from ? '' : booking.starts_at;
  else if (n.item_kind === 'session') start = sessions.find((s) => s.id === n.item_id)?.starts_at || '';
  const time = start && when ? when(start) : '';
  return time ? `${who} booked ${what} for ${time}` : `${who} booked ${what}`;
}

/** The booking an alert is about: a booking's own row, or a client's session's booking (118 writes one for each). */
function bookingOf(n, bookings) {
  if (!n?.item_id) return null;
  if (n.item_kind === 'booking') return bookings.find((b) => b.id === n.item_id) || null;
  if (n.item_kind === 'session') return bookings.find((b) => b.session_id === n.item_id) || null;
  return null;
}

/** Two database instants written by one transaction's now(): equal, allowing a second for a stand-in's clock. */
function sameMoment(a, b) {
  const x = parseDbTimestamp(a)?.getTime?.();
  const y = parseDbTimestamp(b)?.getTime?.();
  return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) <= 1000;
}

/** "Fri 11 Dec, 09:30", "today, 09:30", "tomorrow, 09:30": `whenWords` lower-cased inside the title. */
export const inTitle = (words) => String(words || '').replace(/^(Today|Tomorrow),/, (m) => m.toLowerCase());
