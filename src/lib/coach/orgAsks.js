import { whenWords } from '../agreements/needsYou.js';
import { dayOfInstant } from '../time/index.js';
import { parseDbTimestamp } from '../dateFormatter.js';
import { possessive } from '../possessive.js';

// Funded by for associates (cycle 6, C5-4; NEXT.md 8 Dec 08:35, answer 2 "Associates"). Organisations stay the owner's
// to make, since they're who gets invoiced (026's rule). An associate picks from the existing ones; when none matches,
// the list offers "Ask Tim to add “[name]”". The associate can then finish the set-up: the engagement keeps the name
// in `funded_by` with no organisation yet (049's column; nothing is invoiced to an organisation that isn't there,
// engagementInvoice.js), and the owner sees a Needs you row for it. Adding the organisation there makes it, and 126's
// trigger links every engagement waiting for that name, so the associate never picks it again.
//
// The row is worked out from the engagements the owner already reads (049's rule: the owner reads every coach's), so
// it needs no table of its own: an associate's engagement funded by a name with no organisation behind it, while no
// organisation has that name. Done and Not now are Needs you's own (065's needs_you_done).

/** The option an associate sees when no organisation matches: "Ask Tim to add “Harbour Rowing”". */
export const askWords = (owner, name) => `Ask ${owner || 'the owner'} to add “${name}”`;
/** Under the box once asked: the set-up can finish, and the coaching links to it once it's added (126). */
export const waitingWords = (owner, name) => `Waiting for ${owner || 'the owner'} to add “${name}”. The coaching links to it once it’s added.`;

const clean = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');
const firstOf = (name) => clean(name).split(' ')[0] || '';

/** The Needs you row's line: who it funds, and how many agreements wait on it. */
export function askLine(people = [], waiting = 0) {
  const funds = people.length ? `It funds ${people.length === 1 ? `${possessive(people[0])} coaching` : `${people.length} clients’ coaching`}` : 'It funds their coaching';
  if (!waiting) return `${funds}.`;
  return `${funds}, and ${waiting === 1 ? (people.length === 1 ? 'their agreement is' : 'an agreement is') : `${waiting} agreements are`} waiting on it.`;
}

/**
 * An associate's clients as the owner reads them (coach_admin_clients) in the shape orgAskItems reads: their id, name and
 * the agreement waiting on an organisation (155's `agreement_waits`; B220, cycle 23), so the owner's row says it waits.
 */
export const adminAsClients = (admin = []) => (admin || []).filter(Boolean)
  .map((a) => ({ id: a.profile_id, name: a.name, getting_started: a.agreement_waits ? { agreement_waits: a.agreement_waits } : {} }));

/** The owner's first name, for "Ask Tim to add …" (the practice's active owner). */
export function ownerFirst(coaches = []) {
  const owner = (coaches || []).find((c) => c && c.role === 'owner' && c.active !== false);
  return owner ? clean(owner.first_name) || firstOf(owner.full_name) : '';
}

/**
 * The owner's Needs you rows: one an asked name, from the associates' engagements (never the owner's own), while no
 * organisation of that name exists. Newest first. Each opens a panel that adds it.
 */
export function orgAskItems({ engagements = [], organisations = [], coaches = [], clients = [], myCoachId = null, today = null } = {}) {
  const have = new Set((organisations || []).filter((o) => o && o.name).map((o) => clean(o.name).toLowerCase()));
  const byName = new Map();
  for (const e of engagements || []) {
    if (!e || e.coach_id === myCoachId || e.organisation_id || e.status === 'ended') continue;
    const name = clean(e.funded_by);
    if (!name || have.has(name.toLowerCase())) continue;
    const k = `${e.coach_id}|${name.toLowerCase()}`;
    const list = byName.get(k) || [];
    list.push(e);
    byName.set(k, list);
  }
  const out = [];
  for (const list of byName.values()) {
    const e = list[0];
    const name = clean(e.funded_by);
    const who = (coaches || []).find((c) => c && c.coach_id === e.coach_id) || null;
    const coachName = clean(who?.first_name) || firstOf(who?.full_name) || 'An associate';
    const people = list.map((x) => (clients || []).find((c) => c && c.id === x.profile_id)?.name).filter(Boolean).map(clean);
    const at = list.map((x) => x.created_at).filter(Boolean).sort().pop() || null;
    const day = at ? dayOfInstant(parseDbTimestamp(at)) : today;
    out.push({
      key: `org-ask:${e.coach_id}:${name.toLowerCase()}`,
      kind: 'org_ask',
      title: `${coachName} asked you to add “${name}”`,
      // Cycle 8 (14:22 §2, h1): an agreement asked for while it waited says so, so the owner sees it holds one up.
      line: askLine(people, list.filter((x) => (clients || []).some((c) => c && c.id === x.profile_id && c.getting_started?.agreement_waits === x.id)).length),
      when: day && today ? whenWords(day, today) : '',
      day,
      go: 'org_ask',
      data: { name, coachId: e.coach_id, coachName, engagementIds: list.map((x) => x.id) },
    });
  }
  return out.sort((a, b) => String(b.day || '').localeCompare(String(a.day || '')));
}
