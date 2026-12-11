// B576 (cycle 41; NEXT.md 11 Dec 05:22 answer 8, with S37-3): Undo after "Cancel the call" puts the lead's stage back
// too, as Pipedrive's undo does. An Undo that half-undoes is untrue: the call back on the calendar with the lead still
// moved back a stage, its next step gone and "Call cancelled …" on its record.
//
// 203 (coach_bookings_lead_step) does the cancel's half in the database: the lead goes back to the stage it was in
// before "Call booked", a 'stage' line { booking_id, cancelled: true, from, to } goes on its record, and its next step
// is cleared while it was this call. The Undo's half is here, on the coach's own rows (coach_leads and
// coach_lead_events are the coach's to write; 052): the stage the cancel line came `from`, only while the lead is
// still at the stage it went `to` (a stage the coach has moved it to since is theirs and stays), the next step as it
// was just before the cancel, only while none has been set since, and the cancel line itself goes from the record.
// The pure parts are unit tested (tests/performance/c41-coach.test.mjs); the browser check is tests/c41/coach.mjs.

/**
 * What Undo needs to know, taken when the plan is made (before the cancel): the lead's booking for this call and the
 * lead's next step as it stood. Null when the call isn't a lead's (a client's call, a call typed in by the coach).
 * @param {{ item: object|null, bookings?: object[], leads?: object[] }} a
 * @returns {{ bookingId: string, leadId: string, next: { next_step, next_step_on, next_step_time } } | null}
 */
export function leadBackOf({ item, bookings = [], leads = [] }) {
  if (!item?.id) return null;
  const b = (bookings || []).find((x) => x && x.item_id === item.id && x.lead_id && !x.profile_id && x.status === 'booked');
  if (!b) return null;
  const lead = (leads || []).find((l) => l && l.id === b.lead_id) || null;
  return {
    bookingId: b.id,
    leadId: b.lead_id,
    next: lead ? { next_step: lead.next_step ?? null, next_step_on: lead.next_step_on ?? null, next_step_time: lead.next_step_time ?? null } : null,
  };
}

/** A plan with its Undo told to put the lead back (`undo.leadBack`); unchanged when the call isn't a lead's. */
export function withLeadBack(plan, back) {
  if (!plan || !back || plan.problem) return plan;
  return { ...plan, undo: { ...plan.undo, leadBack: [...(plan.undo?.leadBack || []), back] } };
}

/**
 * The change Undo makes to the lead, from the database's own rows after the cancel: `lead` as it is now and the
 * cancel's lines (`events`, 203's { booking_id, cancelled: true }). Returns { patch, removeEvents } or null when
 * there is nothing to put back.
 * - The stage goes back to the line's `from` only while the lead is at its `to` (never over a move made since), and
 *   never for a won, cold or merged lead.
 * - The next step comes back only while the lead has none now (203 cleared it) and there was one before.
 */
export function leadUndoChange({ lead, events = [], back }) {
  if (!lead || !back) return null;
  const lines = (events || []).filter((e) => e && e.lead_id === lead.id && e.data?.cancelled === true && String(e.data?.booking_id) === String(back.bookingId));
  if (!lines.length) return null;
  const settled = Boolean(lead.won_at || lead.cold_at || lead.merged_into);
  const patch = {};
  const moved = lines.find((e) => e.data?.from && e.data?.to);
  if (!settled && moved && String(lead.stage_id) === String(moved.data.to)) patch.stage_id = moved.data.from;
  const was = back.next;
  if (!settled && was?.next_step && !lead.next_step) {
    patch.next_step = was.next_step;
    patch.next_step_on = was.next_step_on;
    patch.next_step_time = was.next_step_time;
  }
  return { patch, removeEvents: lines.map((e) => e.id) };
}

/**
 * Undo's lead half, against the database (the coach's own rows): reads the lead and the cancel's lines, puts the
 * stage and next step back, and takes the cancel's line off the record. Resolves true when it put something back.
 * Never throws: the call is already back, and the page reads the coach's rows again after.
 */
export async function putLeadBack(supabase, back) {
  if (!supabase || !back?.leadId) return false;
  try {
    const [{ data: leads }, { data: events }] = await Promise.all([
      supabase.from('coach_leads').select('id, stage_id, next_step, next_step_on, next_step_time, won_at, cold_at, merged_into').eq('id', back.leadId).limit(1),
      supabase.from('coach_lead_events').select('id, lead_id, data').eq('lead_id', back.leadId).eq('kind', 'stage'),
    ]);
    const change = leadUndoChange({ lead: leads?.[0] || null, events: events || [], back });
    if (!change) return false;
    if (Object.keys(change.patch).length) {
      const { error } = await supabase.from('coach_leads').update(change.patch).eq('id', back.leadId);
      if (error) return false;
    }
    if (change.removeEvents.length) await supabase.from('coach_lead_events').delete().in('id', change.removeEvents);
    return true;
  } catch {
    return false;
  }
}
