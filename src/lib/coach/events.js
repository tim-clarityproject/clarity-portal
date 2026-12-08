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
