// Session summaries (Phase 6c; migration 080): what comes back next session. Pure: tested in tests/performance/fathom.test.mjs.

/** Said instead of saving while offline: the answer is saved at once, never queued (the break-it tester, 2 Dec). */
export const HAPPENED_OFFLINE = 'Did it happen? needs a connection, so try again when you’re back online.';
export const HAPPENED_FAILED = 'That didn’t save. Check your connection and try again.';

/** Did it happen? Yes, Partly or No (the brief's words). */
export const HAPPENED_OPTIONS = Object.freeze([
  { value: 'yes', label: 'Yes' },
  { value: 'partly', label: 'Partly' },
  { value: 'no', label: 'No' },
]);

/**
 * The commitments sent with the last summary before this session, for the same client or group: each sent action
 * of the newest earlier session whose summary went, in their order.
 */
export function lastCommitments(session, sessions = [], actions = []) {
  if (!session?.starts_at) return [];
  const same = (s) => (session.group_id ? s.group_id === session.group_id : s.profile_id === session.profile_id);
  const before = (sessions || [])
    .filter((s) => s.id !== session.id && same(s) && s.recap_sent_at && Date.parse(s.starts_at) < Date.parse(session.starts_at))
    .sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at))[0];
  if (!before) return [];
  return (actions || []).filter((a) => a.session_id === before.id && a.send)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || String(a.created_at).localeCompare(String(b.created_at)));
}

/**
 * The sessions a waiting recording could be (Phase 6c, "Which session was it?"): the coach's sessions within a day of
 * it, not yet sent, not cancelled or moved, nearest first, each named for its client or group with its day and time.
 */
export function sessionChoices(recording, sessions = [], clients = [], groups = [], { when = (at) => String(at) } = {}) {
  const at = Date.parse(recording?.starts_at || recording?.received_at || '');
  if (!Number.isFinite(at)) return [];
  const nameOf = (s) => (s.group_id ? groups.find((g) => g.id === s.group_id)?.name : clients.find((c) => c.id === s.profile_id)?.name) || 'A session';
  return (sessions || [])
    .filter((s) => s.starts_at && !s.recap_sent_at && s.summary_source !== 'fathom' && (!s.outcome || s.outcome === 'held') && Math.abs(Date.parse(s.starts_at) - at) <= 24 * 3600 * 1000)
    .sort((a, b) => Math.abs(Date.parse(a.starts_at) - at) - Math.abs(Date.parse(b.starts_at) - at))
    .slice(0, 8)
    .map((s) => ({ id: s.id, name: nameOf(s), when: when(s.starts_at) }));
}

/**
 * The client's commitments from their newest summary sent in the last 3 weeks (my_session_recaps' rows), for "Did it
 * happen?" in their debrief. None when the newest is older.
 */
export function latestCommitments(recaps = [], now = Date.now()) {
  const newest = [...(recaps || [])].filter((r) => r.sent_at).sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at))[0];
  if (!newest || now - Date.parse(newest.sent_at) > 21 * 24 * 3600 * 1000) return [];
  return (Array.isArray(newest.actions) ? newest.actions : []).filter((a) => a && a.id && a.title);
}
