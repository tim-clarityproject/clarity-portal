// A workshop's registrants and a poll's people are told by the server (S12; FM14, FC11; migration 106). The rules in
// one place, pure, shared by the server (api/_inviteNotices.js) and the coach's pages, so each is a unit test
// (tests/performance/invite-notices.test.mjs).
//
//   - 106's triggers write one notice each time someone registers, joins the waiting list or is given a place, a
//     workshop moves or is cancelled, or someone is asked in a poll. The server claims a workshop's or a poll's notices
//     together (`inviteJobs`): registered then given a place is one confirmation; moved twice is one move from the
//     time they last knew; moved and moved back is nothing; cancelled wins over everything before it.
//   - A workshop's place that is a link is its join link (`joinLinkOf`): Luma takes an address or a link in one
//     location box, and shows the link only to people registered.
const ms = (v) => (v instanceof Date ? v.getTime() : new Date(v).getTime());

/** The join link in a workshop's place, when its place is a link (https only), or null. */
export function joinLinkOf(place) {
  const p = String(place ?? '').trim();
  return /^https:\/\/[^\s<>"]+$/i.test(p) ? p : null;
}

/** The workshop's .ics title: its own title, alone. */
export const workshopIcsTitle = (title) => String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) || 'Workshop';

/**
 * The jobs a claimed set of 106's notices makes (any order): one a workshop, one a poll.
 *   workshop: { kind: 'workshop', workshopId, ids, people: Map<attendeeId, 'registered'|'waiting'>, moved: { was, wasEnds } | null,
 *               cancelled: { was, wasEnds } | null }
 *   poll:     { kind: 'poll', pollId, ids, people: personId[] }
 */
export function inviteJobs(rows = []) {
  const sorted = [...(rows || [])].filter((r) => r && (r.workshop_id || r.poll_id))
    .sort((a, b) => ms(a.created_at) - ms(b.created_at) || String(a.id).localeCompare(String(b.id)));
  const jobs = new Map();
  for (const r of sorted) {
    const key = r.workshop_id ? `w:${r.workshop_id}` : `p:${r.poll_id}`;
    if (!jobs.has(key)) {
      jobs.set(key, r.workshop_id
        ? { kind: 'workshop', workshopId: r.workshop_id, coachId: r.coach_id, ids: [], people: new Map(), moved: null, cancelled: null }
        : { kind: 'poll', pollId: r.poll_id, coachId: r.coach_id, ids: [], people: [] });
    }
    const job = jobs.get(key);
    job.ids.push(r.id);
    if (job.kind === 'poll') { if (r.person_id && !job.people.includes(r.person_id)) job.people.push(r.person_id); continue; }
    if (r.what === 'registered' || r.what === 'waiting') { if (r.attendee_id) job.people.set(r.attendee_id, r.what); continue; }
    // 173 (B286): one person's place the coach cancelled, told to that person only (their row still reads cancelled).
    if (r.what === 'place_cancelled') { if (r.attendee_id) job.people.set(r.attendee_id, 'cancelled'); continue; }
    // A move: the time they last knew is the first move's old time.
    if (r.what === 'moved' && !job.moved) job.moved = { was: r.was_starts_at || null, wasEnds: r.was_ends_at || null };
    if (r.what === 'cancelled') job.cancelled = { was: r.was_starts_at || null, wasEnds: r.was_ends_at || null };
  }
  return [...jobs.values()];
}

/** Whether a workshop's move needs telling: registrants last knew another start or end. */
export function workshopMovedSince({ toldStarts, toldEnds }, workshop) {
  if (!toldStarts) return true;
  return ms(toldStarts) !== ms(workshop?.starts_at) || (toldEnds ? ms(toldEnds) : null) !== (workshop?.ends_at ? ms(workshop.ends_at) : null);
}

/** Who a workshop's move or cancel tells: everyone registered or on the waiting list, with an email, once each. */
export function workshopAudience(attendees = []) {
  const seen = new Set();
  const out = [];
  for (const a of attendees || []) {
    const email = String(a?.email || '').trim().toLowerCase();
    if (!email || seen.has(email) || !['registered', 'waiting'].includes(a.status)) continue;
    seen.add(email);
    out.push(a);
  }
  return out;
}

/**
 * The ids of calls a confirmed poll points to (106): the server tells their people, as 095's calls, so the calendar's
 * Google and Zoom round leaves them alone (calSync's `owns`). A held time is never one.
 */
export const pollCallIds = (polls = []) => new Set((polls || []).filter((p) => p && p.status === 'confirmed' && p.confirmed_item_id).map((p) => p.confirmed_item_id));

// ---------------------------------------------------------------- the coach's words
/** Under the Add attendees panel, once the server tells people (106). */
export const ATTENDEES_TOLD = 'Each person gets an email with the details and a calendar invite.';
/** The workshop page's Emails row for the confirmation. */
export const CONFIRMATION_ROW = { label: 'Confirmation and calendar invite', words: 'Goes to each person as they register, and again if the day or time changes.' };
/** The toast once the day or time is saved. */
export const movedToast = (count) => (count > 0 ? `Saved. ${count === 1 ? 'The person registered or waiting gets' : `The ${count} people registered or waiting get`} the new time.` : 'Saved');
/** Cancel the workshop. */
export const CANCEL_WORKSHOP = 'Cancel the workshop';
export const cancelWorkshopLine = (count) => (count > 0
  ? `${count === 1 ? 'The person registered or waiting gets' : `The ${count} people registered or waiting get`} an email, and it comes out of their calendar.`
  : 'Nobody is registered yet, so nobody needs telling.');
export const CANCELLED_TOAST = 'Cancelled. Everyone registered is told.';
/** A poll's person, once the server emailed their link. */
export const POLL_EMAILED = 'Emailed';
export const POLL_NOTE_TOLD = 'Each person gets their own link by email. Confirm a time and they get the calendar invite.';
