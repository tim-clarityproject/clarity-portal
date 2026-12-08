// A workshop's places, the waiting list and its ways out (cycle 6, h9 item 9; NEXT.md 8 Dec 04:25 answer 6). Pure, so
// each rule is a unit test (tests/performance/workshops-c6.test.mjs).
//
//   - Pasting attendees (Luma's import): "Email them the confirmation" starts ticked on the paste step, so the coach
//     decides; unticked, the pasted rows carry `confirm: false` and 135's trigger queues no confirmation for them.
//   - A cancelled place: while a workshop still to come has a free place and someone waiting, Needs you shows
//     "A place is free at [workshop]" with "Give it to [first person waiting]" (the longest waiting, by when they
//     joined), which gives them the place; 106's trigger then sends them the confirmation and the calendar invite.
//     Handing it on by itself is Later.
//   - Delete never tells nobody silently: while anyone is registered or waiting for a workshop still to come, only
//     "Cancel the workshop" shows (it tells them); Delete shows when nobody is registered, once it's cancelled, or once
//     it's past.

const ms = (v) => (v instanceof Date ? v.getTime() : new Date(v).getTime());
const firstOf = (name) => String(name || '').trim().split(/\s+/)[0] || '';

/** Words. */
export const EMAIL_CONFIRMATION = 'Email them the confirmation';
export const EMAIL_CONFIRMATION_NOTE = 'They get the details and a calendar invite.';
export const freePlaceTitle = (title) => `A place is free at ${String(title || 'your workshop').trim()}`;
/** What the button and the row call the first person waiting: their first name, or their email. */
export const waitingName = (a) => firstOf(a?.name) || String(a?.email || '').trim();
export const giveItTo = (a) => `Give it to ${waitingName(a)}`;
export const freePlaceLine = (a, waitingCount) => `${waitingName(a)} is first on the waiting list${waitingCount > 1 ? `, with ${waitingCount - 1} more after them` : ''}.`;
export const GIVE_NOTE = 'They get the confirmation and a calendar invite.';
export const givenToast = (a) => `${waitingName(a)} has the place`;

/** The waiting list in order: the longest waiting first. */
export function waitingInOrder(attendees = [], workshopId = null) {
  return (attendees || [])
    .filter((a) => a && a.status === 'waiting' && (!workshopId || a.workshop_id === workshopId))
    .sort((a, b) => (ms(a.registered_at) || 0) - (ms(b.registered_at) || 0) || String(a.id).localeCompare(String(b.id)));
}

/** Whether a workshop is still to come and not cancelled. */
export function stillOn(workshop, now = new Date()) {
  if (!workshop || workshop.cancelled_at) return false;
  return Boolean(workshop.starts_at) && ms(workshop.starts_at) > ms(now);
}

/**
 * Needs you's free-place rows: one per workshop still to come with fewer registered than its places and someone
 * waiting. The key names the first person waiting, so Not now on one person never hides the next free place.
 */
export function freePlaceItems({ workshops = [], attendees = [], now = new Date(), today = null } = {}) {
  const out = [];
  for (const w of workshops || []) {
    if (!stillOn(w, now)) continue;
    const mine = (attendees || []).filter((a) => a && a.workshop_id === w.id);
    const registered = mine.filter((a) => a.status === 'registered').length;
    const capacity = Number(w.capacity) || 0;
    if (registered >= capacity) continue;
    const waiting = waitingInOrder(mine);
    if (!waiting.length) continue;
    const first = waiting[0];
    out.push({
      key: `workshop_place:${w.id}:${first.id}`,
      kind: 'workshop_place',
      title: freePlaceTitle(w.title),
      line: freePlaceLine(first, waiting.length),
      when: '',
      day: today,
      go: 'workshop_place',
      data: { workshopId: w.id, attendeeId: first.id, give: giveItTo(first) },
    });
  }
  return out;
}

/**
 * The workshop page's ways out. `audience`: the people registered or waiting (with an email). `told`: 106 is there, so
 * Cancel can tell them. Before 106 Delete stays as it was (there is nothing to tell them with).
 */
export function workshopEndings({ workshop, audience = 0, now = new Date(), told = true } = {}) {
  const cancelled = Boolean(workshop?.cancelled_at);
  const past = Boolean(workshop?.starts_at) && ms(workshop.starts_at) <= ms(now);
  const cancel = told && !past && !cancelled;
  const del = !told || cancelled || past || audience === 0;
  return { cancel, delete: del };
}

/** The rows a paste adds: places first, the rest waiting, each told only when ticked. */
export function pastedRows(people = [], { workshopId, left = 0, confirm = true, makeId, at = new Date().toISOString(), confirmKnown = true } = {}) {
  let places = Math.max(0, Number(left) || 0);
  const base = ms(at);
  // A millisecond apart, so the waiting list keeps the order they were pasted in.
  return (people || []).slice(0, 2000).map((p, i) => {
    const status = places > 0 ? 'registered' : 'waiting';
    places -= 1;
    const row = { id: makeId(), workshop_id: workshopId, name: p.name || null, email: p.email, status, answers: {}, attended: false, source: 'pasted', survey_key: makeId(), registered_at: new Date(base + i).toISOString() };
    // Only with 135 there (the column), and only when unticked: the column's default is true.
    if (confirmKnown && !confirm) row.confirm = false;
    return row;
  });
}
