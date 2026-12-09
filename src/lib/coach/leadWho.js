// Who a lead is (NEXT.md 8 Dec 12:40; cycle 7, h3; migration 138): a person, an organisation, or both, Pipedrive's way.
// A lead's `name` is its title (what the board and the page's heading show, the coach's to edit). Its person, when
// there is one, is `first_name` and `last_name` (138); its role is `job_title`; its organisation is `organisation_id`
// (the owner's record) or `organisation` (the words typed). Every sentence about a lead names it through `leadFirst`:
// the person's first name when there is one, else the organisation's whole name, else the whole title. Never the first
// word of something that isn't a person's name ("Send Mount a quote" was 12:40's bug 1).
//
// Rows from before 138 have no first_name at all: the same test 138's backfill and its insert trigger make
// (`looksLikePerson`, mirrored in SQL as public._lead_name_is_person) decides whether their title is a person's name.

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const lower = (v) => clean(v).toLowerCase();

/**
 * Words that mark a title as an organisation, a team or a role rather than a person's name. Kept in step with 138's
 * public._lead_name_is_person (tests/performance/lead-who.test.mjs checks both lists match).
 */
export const NOT_A_PERSON_WORDS = Object.freeze([
  'academy', 'agency', 'association', 'athletic', 'athletics', 'bank', 'board', 'capital', 'centre', 'center', 'clinic', 'club', 'co', 'college',
  'committee', 'company', 'consulting', 'council', 'department', 'dept', 'foundation', 'fc', 'group', 'health', 'holdings', 'hospital', 'inc',
  'institute', 'llc', 'llp', 'ltd', 'limited', 'medical', 'ministry', 'office', 'partners', 'plc', 'racing', 'rehab', 'rowing', 'school', 'services',
  'society', 'solutions', 'studio', 'team', 'trust', 'university', 'ventures',
  // roles typed as a title
  'ceo', 'cfo', 'coo', 'cto', 'chair', 'coach', 'director', 'doctor', 'founder', 'head', 'manager', 'nurse', 'physician', 'physio', 'surgeon', 'therapist',
]);

/** A figure or a mark no person's name carries (kept in step with 138's SQL). */
export const NOT_A_NAME_MARK = /[0-9,&/()@+:;!?#%*_=<>"[\]{}|\\]/;

/**
 * Whether a lead's title reads as a person's name: one to four words with no figure or mark a name never carries (accents,
 * apostrophes, hyphens and full stops allowed), none of them an organisation's or a role's word, no all-capital short word (NHS, UCLA), and not the
 * organisation's name or the role itself.
 */
export function looksLikePerson(name, { organisation = '', role = '' } = {}) {
  const n = clean(name);
  if (!n) return false;
  const org = lower(organisation);
  if (org && lower(n).startsWith(org)) return false;
  const r = lower(role);
  if (r && lower(n).includes(r)) return false;
  const words = n.split(' ');
  if (words.length > 4) return false;
  if (NOT_A_NAME_MARK.test(n)) return false;
  if (words.some((w) => NOT_A_PERSON_WORDS.includes(w.toLowerCase().replace(/[.'’]/g, '')))) return false;
  if (words.some((w) => /^[A-Z]{2,5}$/.test(w))) return false;
  return true;
}

/** A person's name typed in one box, as first and last: the first word, and the rest ('' when one word). */
export function splitPerson(typed) {
  const n = clean(typed).slice(0, 120);
  if (!n) return { first_name: null, last_name: null };
  const at = n.indexOf(' ');
  return at < 0 ? { first_name: n, last_name: null } : { first_name: n.slice(0, at), last_name: n.slice(at + 1) };
}

/** The lead's person as first and last name, worked out for a row from before 138 (null when its title isn't a person's). */
export function personFromTitle(lead) {
  if (!lead) return null;
  if (!looksLikePerson(lead.name, { organisation: lead.organisation, role: lead.job_title })) return null;
  return splitPerson(lead.name);
}

/** The lead's person: `{ first, last, full }`, or null when the lead isn't (yet) a named person. */
export function leadPerson(lead) {
  if (!lead) return null;
  const has = Object.prototype.hasOwnProperty.call(lead, 'first_name');
  const p = has ? { first_name: lead.first_name, last_name: lead.last_name } : personFromTitle(lead);
  const first = clean(p?.first_name);
  const last = clean(p?.last_name);
  if (!first && !last) return null;
  return { first: first || last, last, full: [first, last].filter(Boolean).join(' ') };
}

/** The organisation's name: the owner's record's, else the words typed on the lead. */
export const leadOrgName = (lead, organisations = []) => clean((lead?.organisation_id && (organisations || []).find((o) => o.id === lead.organisation_id)?.name) || lead?.organisation);

/**
 * How the page's sentences name the lead: the person's first name, else the organisation's whole name, else the whole
 * title. '' only for a lead with no title at all.
 */
export function leadFirst(lead, organisations = []) {
  const person = leadPerson(lead);
  if (person) return person.first;
  return leadOrgName(lead, organisations) || clean(lead?.name);
}

/**
 * The line under a lead's title saying who it is, when that adds something the title doesn't:
 *   "Jane Okafor, Physician at Mount Sinai Rehab Dept"; "Physician, name not known yet, at Mount Sinai Rehab Dept";
 *   "Mount Sinai Rehab Dept" (an organisation whose lead has another title); '' when the title already says it all.
 */
export function leadWhoLine(lead, organisations = []) {
  if (!lead) return '';
  const title = lower(lead.name);
  const person = leadPerson(lead);
  const role = clean(lead.job_title);
  const org = leadOrgName(lead, organisations);
  const at = (words) => (org ? `${words}${words ? ' at ' : ''}${org}` : words);
  let line;
  if (person) {
    const name = lower(person.full) === title ? '' : person.full;
    const rest = at(role);
    line = [name, rest].filter(Boolean).join(', ');
  } else if (role) {
    line = `${role}, name not known yet${org ? `, at ${org}` : ''}`;
  } else {
    line = org && lower(org) !== title ? org : '';
  }
  return lower(line) === title ? '' : line;
}

/** The title a new lead starts with: the organisation's name with the role if there is one; else the person's name; else the role. */
export function leadTitleDefault({ firstName = '', lastName = '', role = '', organisation = '' } = {}) {
  const org = clean(organisation);
  const r = clean(role);
  const person = [clean(firstName), clean(lastName)].filter(Boolean).join(' ');
  if (org) return r ? `${org}, ${r}` : org;
  if (person) return person;
  return r;
}

/**
 * The lead with a new title. While the title is the person's own name (a person's lead), correcting it corrects the
 * person too ("Jon Smith" to "John Smith"), as long as the new title still reads as a person's name; an organisation's
 * or a role's title changes alone.
 */
export function withTitle(lead, title) {
  const t = clean(title).slice(0, 120);
  const person = leadPerson(lead);
  const wasPersonsName = person && lower(person.full) === lower(lead?.name);
  if (wasPersonsName && looksLikePerson(t, { organisation: lead?.organisation, role: lead?.job_title })) return { ...lead, name: t, ...splitPerson(t) };
  if (!Object.prototype.hasOwnProperty.call(lead || {}, 'first_name')) {
    // From before 138: keep the person the old title named, so the page's words don't change with the title.
    const p = person ? { first_name: person.first, last_name: person.last || null } : { first_name: null, last_name: null };
    return { ...lead, name: t, ...p };
  }
  return { ...lead, name: t };
}

/**
 * The contact a person added in Add lead's "Who?" becomes (cycle 8, NEXT.md 8 Dec 19:24 §4, h3; Pipedrive, where adding
 * a deal's new person adds them to Contacts): Contacts is one list, so a person named on a lead is a contact too, linked
 * by the lead's network_person_id. Only with a name (a role alone, "Their head of people", isn't anyone to keep in
 * touch with yet); the owner's Contacts only (an associate has none).
 * @returns {object|null} a network_people row, or null when there is no one to add
 */
export function contactFromWho({ id, coachId, first = '', last = '', role = '', email = '', organisation = '', organisationId = null, todayKey = null } = {}) {
  const name = [clean(first), clean(last)].filter(Boolean).join(' ');
  if (!id || !coachId || !name) return null;
  return {
    id, coach_id: coachId, name: name.slice(0, 120), role: clean(role).slice(0, 120) || null, email: clean(email).toLowerCase() || null,
    organisation: clean(organisation).slice(0, 120) || null, organisation_id: organisationId || null, ...(todayKey ? { added_on: todayKey } : {}),
  };
}
