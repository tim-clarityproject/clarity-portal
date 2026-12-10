// The coach's alert switches and quiet hours (B189, cycle 24; NEXT.md 9 Dec 07:22 answer 2; Tim's four alert types,
// part 7, round 1 answer 25). Alerts are in the portal only (coach-portal.md rule 59): the bell and a toast. Each of the
// four types' switch in Settings › Notifications decides whether that type badges the bell and shows a toast; the bell's
// list still keeps everything. Quiet hours hold the toasts (the bell still collects them), except the reminder
// 10 minutes before a call, which comes in quiet hours too. The rules live here so the frame, Settings and the tests read
// them the same way.
import { notificationOn } from './model.js';
import { shownZone, wallClock } from '../time/index.js';
import { parseDbTimestamp } from '../dateFormatter.js';

/**
 * Which switch a notification answers to, from the kind the database wrote (`_coach_notify`, 099's coach_event_note):
 * bookings (and a workshop's sign-ups and cancellations), agreements (signed, a quote's question), payments, and
 * support flags for the rest (a client joining, a Health Check finished, a profile request). A to-do's own reminder
 * (follow-up 18) is the coach's own choice on that to-do, so no switch hides it: null.
 * @param {{ kind?: string, item_kind?: string }} n
 * @returns {'bookings'|'agreements'|'payments'|'support'|null}
 */
export function alertKindOf(n) {
  if (!n) return null;
  if (n.item_kind === 'todo') return null;
  switch (n.kind) {
    case 'booking': case 'workshop': return 'bookings';
    case 'agreement': case 'quote': return 'agreements';
    case 'payment': return 'payments';
    default: return 'support';
  }
}

/** True when the coach's switch for this notification's type is on (every switch is on until switched off). */
export const alertOn = (settings, n) => {
  const kind = alertKindOf(n);
  return kind ? notificationOn(settings, kind) : true;
};

/** The bell's badge: the notifications not read yet whose type is switched on. */
export const bellCount = (notifications, settings) => (notifications || []).filter((n) => n && !n.read_at && alertOn(settings, n)).length;

const minutesOf = (t) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/**
 * Whether `now` is inside the coach's quiet hours, on the coach's own clock (`zone`, else the shown zone). "21:00 to 07:00" runs past
 * midnight; From is inside, To isn't. No quiet hours (either time empty, or both the same) is never quiet.
 * @param {{ quiet_from?: string|null, quiet_to?: string|null }} settings
 */
export function inQuietHours(settings, now = new Date(), zone = null) {
  const from = minutesOf(settings?.quiet_from);
  const to = minutesOf(settings?.quiet_to);
  if (from == null || to == null || from === to) return false;
  const t = minutesOf(wallClock(now, zone || shownZone()).time);
  if (t == null) return false;
  return from < to ? t >= from && t < to : t >= from || t < to;
}

/**
 * Whether a notification that has just arrived shows a toast: its type switched on and outside quiet hours. A to-do's
 * reminder has no switch, but quiet hours hold its toast as any other's (it waits in the bell).
 */
export const toastFor = (n, settings, { now = new Date(), zone = null } = {}) => alertOn(settings, n) && !inQuietHours(settings, now, zone);

/** How far before the portal opened a notification may have been written and still count as news (a clock a little off). */
export const NEWS_SLACK_MS = 60 * 1000;

/**
 * B131 (NEXT.md 9 Dec 17:22, rule 9): which notifications are news, so they may toast. Only what happened while the coach
 * is looking: not seen on an earlier read this visit, not read, not a to-do's reminder (TodoReminders tells those), and
 * written after the portal opened (`since`, with a minute's slack). Everything from before (a burst of 97 settled invoices
 * loaded with the portal, or arriving after the first, partial read) waits quietly in the bell, as Gmail's and Stripe's
 * bells do: no toast. A row with no readable time is never news.
 * @param {object[]} notifications  @param {{ seen?: Set<string>|null, since: Date|number }} opts
 */
export function newsSince(notifications, { seen = null, since } = {}) {
  const from = new Date(since).getTime() - NEWS_SLACK_MS;
  return (notifications || []).filter((n) => {
    if (!n || n.read_at || n.item_kind === 'todo' || (seen && seen.has(n.id))) return false;
    const at = parseDbTimestamp(n.created_at);
    return Boolean(at) && !Number.isNaN(at.getTime()) && at.getTime() >= from;
  });
}

/** How long before a call its reminder shows (the "10 minutes before each call" switch). */
export const CALL_REMINDER_MINUTES = 10;

/**
 * The calls whose 10-minutes-before reminder is due now and hasn't been told: starting within the next 10 minutes and
 * not already started. Quiet hours don't hold it (Tim: "This one comes in quiet hours too."); the switch does.
 * @param {{ startsAt: string, name: string }[]} calls  @param {Set<string>} told keys already told
 */
export function callRemindersDue(calls, settings, { now = new Date(), told = new Set() } = {}) {
  if (!notificationOn(settings, 'before_call')) return [];
  const t = new Date(now).getTime();
  return (calls || []).filter((c) => {
    const at = new Date(c?.startsAt).getTime();
    if (Number.isNaN(at)) return false;
    const secs = (at - t) / 1000;
    return secs > 0 && secs <= CALL_REMINDER_MINUTES * 60 && !told.has(callKey(c));
  });
}

/**
 * B497 (NEXT.md 10 Dec 16:22, numbered 18:22): a reminder whose call is the one the next-call bar is showing, while the
 * bar is on screen, is told by the bar alone, never a toast saying it again (a duplicate on one screen is a bug, rule 13).
 * `barCall` is callForBar's call; `barOnScreen` whether its bar is drawn in the window now (focus mode hides it; on a
 * laptop it can be scrolled away). The call still counts as told either way, so it never toasts later in the visit.
 */
export function reminderToast(call, { barCall = null, barOnScreen = false } = {}) {
  if (!call) return false;
  return !(barOnScreen && barCall && callKey(barCall) === callKey(call));
}

/** One call's key for "already told", so each call is told once. */
export const callKey = (c) => `${c?.name || ''}|${c?.startsAt || ''}`;
