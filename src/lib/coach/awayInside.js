// B486 (S35-2; NEXT.md 10 Dec 17:22 answer 2): what is already booked inside a coach's time away. Google Calendar's out
// of office names every meeting with a guest in its dates, not one kind, so this lists every calendar entry with a
// person in it: a client session (one-to-one or a group), a Discovery or Connection call, a lead's or anyone's call
// booked from a link or page, and any item with guests. Nothing moves by itself: each opens its own panel to move it
// or cancel it. The days are the coach's own (the shown zone), as the away's days are.
import { calendarEntries, CALL_KINDS, entryPerson, ITEM_KINDS } from './calendar.js';

/**
 * @param {{ items?: object[], sessions?: object[], invited?: object[], clients?: object[], groups?: object[], bookings?: object[] }} data
 * @param {{ from: string, to: string, coachZone: string, now?: number }} away
 * @returns {{ key: string, kind: 'session'|'call', who: string, startsAt: Date, day: string, label: string, sessionId: string|null, itemId: string|null }[]}
 *   earliest first
 */
export function bookedInsideAway({ items = [], sessions = [], invited = [], clients = [], groups = [], bookings = [] } = {}, { from, to, coachZone, now = Date.now() } = {}) {
  if (!from || !to || to < from || !coachZone) return [];
  const withGuests = new Set((invited || []).map((g) => g?.item_id).filter(Boolean));
  const entries = calendarEntries({ items, sessions, clients, groups, bookings }, { fromDay: from, toDay: to, coachZone, showTodos: false });
  const out = [];
  const seenSessions = new Set();
  for (const e of entries) {
    if (e.allDay || (e.type !== 'item' && e.type !== 'session')) continue;
    if (!(e.startsAt instanceof Date) || e.startsAt.getTime() <= now) continue;
    if (e.fromDay && (e.fromDay < from || e.fromDay > to)) continue;
    const i = e.item || null;
    if (i?.kind === 'hold') continue;
    const s = e.session || null;
    if (s && (s.outcome || seenSessions.has(s.id))) continue;
    const hasPerson = Boolean(s) || CALL_KINDS.includes(e.kind) || Boolean(i?.group_id) || (i && withGuests.has(i.id));
    if (!hasPerson) continue;
    if (s) seenSessions.add(s.id);
    const session = Boolean(s) && (s.kind || 'coaching') !== 'chemistry' && (s.kind || 'coaching') !== 'connection';
    const kind = session ? 'session' : 'call';
    const client = s ? clients.find((c) => c.id === s.profile_id) : null;
    const group = s?.group_id ? groups.find((g) => g.id === s.group_id) : null;
    const who = group?.name || client?.name || entryPerson(e) || e.title || '';
    // A call says its kind as the calendar does ("Discovery call"); an item with guests needs none (its title says it).
    const label = session || !CALL_KINDS.includes(e.kind) ? '' : (s?.kind === 'chemistry' ? ITEM_KINDS.chemistry.label : ITEM_KINDS[e.kind]?.label || '');
    out.push({ key: e.key, kind, who, startsAt: e.startsAt, day: e.fromDay, label, sessionId: s?.id || null, itemId: i?.id || null });
  }
  return out.sort((a, b) => a.startsAt - b.startsAt);
}

/** How many of each: { sessions, calls }. */
export const insideCounts = (list) => ({ sessions: (list || []).filter((x) => x.kind === 'session').length, calls: (list || []).filter((x) => x.kind === 'call').length });
