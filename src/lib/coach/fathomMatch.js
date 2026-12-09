// "Which client was it?" for a Fathom summary (hotfix 3; Tim, 8 Dec 16:40; migration 147). Pure: tested in
// tests/performance/fathom-match.test.mjs.
//
// The database (147's fathom_take) matches by itself only on facts: a portal session within 2 hours, a calendar event
// at that time with the client on it, an invitee's email, or a match Tim made before. A name in the title or the
// attendees is only ever a suggestion here, never a match: two clients called Sam are both suggested and neither is
// picked (HubSpot and Fathom suggest; the coach decides).

import { possessive } from '../possessive.js';

const HOUR = 3600 * 1000;

/** A name as 164's _fathom_name_key: folded, punctuation made spaces, a title ("Dr", "Mr", …) left off; '' for a title alone. */
export const nameKey = (name) => fold(String(name || '').replace(/[^\p{L}\p{N}\s'-]+/gu, ' ')).replace(/^((dr|mr|mrs|ms|miss|mx|prof|sir|dame)\s+)+/, '').replace(/^(dr|mr|mrs|ms|miss|mx|prof|sir|dame)$/, '').trim();

/**
 * Whether an invitee is the coach (164's _fathom_coach_own; NEXT.md 9 Dec 10:35 item 3): any of the coach's addresses,
 * or the coach's own name ("Tim", "Tim Dutton", "Dr Tim Dutton", or "Dr" alone) unless the email is a client's or a
 * lead's (a client also called Tim). `coach`: { emails, firstName, fullName }; `known`: emails of clients and leads.
 */
export function isCoachOwn(invitee, { emails = [], firstName = '', fullName = '' } = {}, known = new Set()) {
  const email = emailOf(invitee?.email);
  if (email && (emails || []).some((e) => emailOf(e) === email)) return true;
  const raw = String(invitee?.name || '').trim();
  if (!raw || (email && known.has(email))) return false;
  const key = nameKey(raw);
  if (!key) return true;
  const full = nameKey(fullName);
  return key === nameKey(firstName) || (full && (key === full || key === full.split(' ')[0])) || false;
}
/**
 * Every address of the coach's (cycle 28; 164's and 168's _fathom_coach_own): "Email clients see" (coaches.email), the
 * sign-in email, and each Google calendar of theirs named by an address. Lower case, no repeats.
 */
export function coachAddresses({ coach = null, signInEmail = '', googleCalendars = [] } = {}) {
  return [...new Set([coach?.email, signInEmail, ...(googleCalendars || []).map((g) => g?.google_id)].map(emailOf).filter(Boolean))];
}

/**
 * Who was on the call, for the waiting row and the "Which client was it?" panel's line (cycle 28, NEXT.md 9 Dec 17:22
 * Fathom bug): the invitees' names (else emails), never the coach's own ("Dr", "Tim", Tim's addresses), at most `max`.
 */
export function inviteesLine(recording, coach = {}, { clients = [], leads = [], max = 3 } = {}) {
  const known = knownEmails(clients, leads);
  return (Array.isArray(recording?.invitees) ? recording.invitees : [])
    .filter((i) => !isCoachOwn(i, coach, known))
    .map((i) => String(i?.name || '').trim() || emailOf(i?.email))
    .filter(Boolean).slice(0, max).join(', ');
}
const knownEmails = (clients = [], leads = []) => new Set([
  ...(clients || []).flatMap((c) => [emailOf(c?.email), ...(Array.isArray(c?.fathom_emails) ? c.fathom_emails.map(emailOf) : [])]),
  ...(leads || []).map((l) => emailOf(l?.email)),
].filter(Boolean));

/** Lower case, accents and curly quotes folded, spaces made one. */
export const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const EMAIL = /^[^@\s]+@[^@\s]+$/;
const emailOf = (s) => { const e = String(s || '').trim().toLowerCase(); return EMAIL.test(e) ? e : null; };
const ms = (v) => Date.parse(v || '');

/**
 * A title's pattern, as 147's fathom_title_key: the words before its first " - " (or "–", "—", "|", ":"), lower case,
 * spaces made one. "Dan & Tim - High-Performance Call 6" is "dan & tim"; a title with none of these has none.
 */
export function titleKey(title) {
  const m = String(title || '').match(/^(.*?)(\s+[-–—|]\s+|:\s+)/);
  if (!m) return null;
  const k = m[1].toLowerCase().replace(/\s+/g, ' ').trim();
  return k.length >= 2 && k.length <= 120 ? k : null;
}

/** A recording's length as a session's, as 147's _fathom_minutes: 30, 60 or 90, the nearest; 60 when not known. */
export function fathomMinutes(startsAt, endsAt) {
  const a = ms(startsAt); const b = ms(endsAt);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 60;
  const m = (b - a) / 60000;
  return m < 45 ? 30 : m < 75 ? 60 : 90;
}

/** Whether `name` appears in `text` as whole words (folded). */
function hasWords(text, name) {
  const t = ` ${fold(text).replace(/[^a-z0-9@.&-]+/g, ' ')} `;
  const n = fold(name).replace(/[^a-z0-9@.&-]+/g, ' ').trim();
  return n.length >= 2 && t.includes(` ${n} `);
}

const WHY = Object.freeze({
  calendar: 'on your calendar at that time',
  email: 'their email is on the call',
  remembered: 'matched before',
  full: 'named in the title',
  first: 'named in the title',
  attendee: 'named on the call',
});
const SCORE = { calendar: 4, email: 4, remembered: 3, full: 2, attendee: 2, first: 1 };

/**
 * The people a recording could be, best first, each with why: "Dan Mayes", "A client · named in the title".
 * `people` are the coach's clients (kind 'client') and open leads (kind 'lead'), each { id, name, email }.
 * Never chooses: a name shared by two people suggests both.
 * @returns {{ kind: 'client'|'lead', id: string, name: string, why: string, score: number }[]}
 */
export function fathomSuggestions(recording, { clients = [], leads = [], calItems = [], calGuests = [], coachFirstName = '', coachFullName = '', coachEmails = [], max = 5 } = {}) {
  if (!recording) return [];
  const at = ms(recording.starts_at || recording.received_at);
  const coach = { emails: coachEmails, firstName: coachFirstName, fullName: coachFullName };
  const known = knownEmails(clients, leads);
  const invitees = (Array.isArray(recording.invitees) ? recording.invitees : []).filter((i) => !isCoachOwn(i, coach, known));
  const inviteeEmails = new Set(invitees.map((i) => emailOf(i?.email)).filter(Boolean));
  const inviteeNames = invitees.map((i) => i?.name).filter(Boolean);
  const coachFirst = fold(coachFirstName);
  // Calendar events at that time (within an hour), not removed, not all day, with their guests.
  const near = Number.isFinite(at) ? (calItems || []).filter((i) => !i.removed && !i.all_day && Number.isFinite(ms(i.starts_at)) && Math.abs(ms(i.starts_at) - at) <= HOUR) : [];
  const nearIds = new Set(near.map((i) => i.id));
  const guestsNear = (calGuests || []).filter((g) => nearIds.has(g.item_id));
  const title = recording.title || '';
  const out = [];
  const people = [
    ...(clients || []).filter((c) => c && !c.merged_into).map((c) => ({ kind: 'client', ...c })),
    ...(leads || []).filter((l) => l && !l.won_at && !l.deleted_at).map((l) => ({ kind: 'lead', ...l })),
  ];
  for (const p of people) {
    const name = String(p.name || '').trim();
    if (!name) continue;
    const email = emailOf(p.email);
    const reasons = [];
    if (p.kind === 'client' && near.some((i) => i.profile_id === p.id)) reasons.push('calendar');
    else if (guestsNear.some((g) => (p.kind === 'client' && g.profile_id === p.id) || (email && emailOf(g.email) === email))) reasons.push('calendar');
    if ((email && inviteeEmails.has(email)) || (p.kind === 'client' && Array.isArray(p.fathom_emails) && p.fathom_emails.some((e) => inviteeEmails.has(emailOf(e))))) reasons.push('email');
    const first = fold(name).split(' ')[0];
    const whole = fold(name).includes(' ');
    if (whole && hasWords(title, name)) reasons.push('full');
    else if (first && first !== coachFirst && hasWords(title, first)) reasons.push('first');
    if (inviteeNames.some((n) => fold(n) === fold(name) || (whole && hasWords(n, name)) || (first !== coachFirst && fold(n).split(' ')[0] === first && !fold(n).includes(' ')))) reasons.push('attendee');
    if (!reasons.length) continue;
    const best = reasons.sort((a, b) => SCORE[b] - SCORE[a])[0];
    out.push({ kind: p.kind, id: p.id, name, why: WHY[best], score: reasons.reduce((n, r) => n + SCORE[r], 0) });
  }
  return out.sort((a, b) => b.score - a.score || (a.kind === b.kind ? 0 : a.kind === 'client' ? -1 : 1) || a.name.localeCompare(b.name)).slice(0, max);
}

/** "A client · named in the title" */
export const suggestionSub = (s) => `${s.kind === 'lead' ? 'A lead' : 'A client'} · ${s.why}`;

/**
 * Every client and open lead, picked from a list the search narrows (never typed in as a new name): by name, email or
 * organisation, folded. Clients first, then leads, by name.
 */
export function peopleToPick(query, { clients = [], leads = [], max = 8 } = {}) {
  const q = fold(query);
  const all = [
    ...(clients || []).filter((c) => c && !c.merged_into && c.name).map((c) => ({ kind: 'client', id: c.id, name: c.name, email: c.email || '' , past: c.status === 'past' })),
    ...(leads || []).filter((l) => l && !l.won_at && !l.deleted_at && l.name).map((l) => ({ kind: 'lead', id: l.id, name: l.name, email: l.email || '', org: l.organisation || '' })),
  ];
  const hit = (p) => !q || fold(p.name).includes(q) || fold(p.email).includes(q) || fold(p.org).includes(q);
  return all.filter(hit)
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'client' ? -1 : 1) || Number(a.past || 0) - Number(b.past || 0) || a.name.localeCompare(b.name))
    .slice(0, max);
}

/**
 * The client's own session the summary joins, as 147's _fathom_session_for: unsent, not a group's, not cancelled or
 * moved, no Fathom summary on it yet, within 12 hours of the recording, the nearest. Null when they have none: then a
 * held session is made at the recording's time and length.
 */
export function sessionThatDay(recording, profileId, sessions = []) {
  const at = ms(recording?.starts_at || recording?.received_at);
  if (!Number.isFinite(at) || !profileId) return null;
  return (sessions || [])
    .filter((s) => s.profile_id === profileId && !s.group_id && !s.recap_sent_at && s.summary_source !== 'fathom' && (!s.outcome || s.outcome === 'held')
      && Number.isFinite(ms(s.starts_at)) && Math.abs(ms(s.starts_at) - at) <= 12 * HOUR)
    .sort((a, b) => Math.abs(ms(a.starts_at) - at) - Math.abs(ms(b.starts_at) - at))[0] || null;
}

/** Fathom's own name and email for "Someone new": the first invitee who isn't the coach (by address or name, 164). */
export function someoneNew(recording, coachEmails = [], { firstName = '', fullName = '' } = {}) {
  const coach = { emails: coachEmails, firstName, fullName };
  const i = (Array.isArray(recording?.invitees) ? recording.invitees : []).find((x) => emailOf(x?.email) && !isCoachOwn(x, coach));
  const name = String(i?.name || '').trim();
  return { name: name && !/^invitee$/i.test(name) ? name : '', email: emailOf(i?.email) || '' };
}

/**
 * "Remember <email> for Dan?" (NEXT.md 9 Dec 10:35 item 4, 10:40 item 3 b; HubSpot's extra email on a contact): after the
 * coach chose a client for a recording, the first invitee email that isn't the coach's (address or name), isn't the
 * client's own or already remembered for them, and isn't another client's or a lead's. Null when there's nothing to ask.
 * Kept by 164's client_fathom_email_add for Fathom matching only, never for sending.
 */
export function rememberOffer(recording, client, { clients = [], leads = [], coachEmails = [], coachFirstName = '', coachFullName = '' } = {}) {
  if (!recording || !client || recording.matched_by !== 'coach' || recording.lead_id) return null;
  const coach = { emails: coachEmails, firstName: coachFirstName, fullName: coachFullName };
  const own = new Set([emailOf(client.email), ...(client.fathom_emails || []).map(emailOf)].filter(Boolean));
  const others = knownEmails((clients || []).filter((c) => c.id !== client.id), leads);
  for (const i of (Array.isArray(recording.invitees) ? recording.invitees : [])) {
    const email = emailOf(i?.email);
    if (!email || own.has(email) || others.has(email) || isCoachOwn(i, coach)) continue;
    return email;
  }
  return null;
}

/** Matched recordings Today still shows ("Matched to Dan Mayes · Edit"): matched by the portal, not by Tim, while
 * the session's summary is unsent (a lead's for 7 days). */
export function matchedToShow(recordings = [], { sessions = [], now = Date.now() } = {}) {
  return (recordings || []).filter((r) => {
    // The coach's own choice shows too, saying so ("Matched to Dan by you"), so it can be changed later (NEXT.md 9 Dec 02:22 §3).
    if (r.status !== 'attached' || !['session', 'calendar', 'email', 'remembered', 'coach'].includes(r.matched_by)) return false;
    if (r.lead_id) return now - ms(r.decided_at) <= 7 * 24 * HOUR;
    const s = (sessions || []).find((x) => x.id === r.session_id);
    return Boolean(s && !s.recap_sent_at && now - ms(r.decided_at) <= 14 * 24 * HOUR);
  });
}

/** Why a summary went where it did, after "Matched to Dan" (147's matched_by). */
export const MATCHED_WHY = Object.freeze({
  coach: 'by you',
  session: 'by its booked session',
  calendar: 'by the calendar invite',
  email: 'by their email',
  remembered: 'as last time',
});

export const FATHOM_WORDS = Object.freeze({
  label: 'A summary needs a client',
  line: (n) => (n === 1 ? 'Fathom sent a summary that isn’t matched to a client yet.' : `Fathom sent ${n} summaries that aren’t matched to a client yet.`),
  choose: 'Choose client',
  panel: 'Which client was it?',
  suggested: 'Suggested',
  everyone: 'Clients and leads',
  search: 'Search clients and leads',
  nobody: 'Nobody here matches that.',
  someoneNew: 'Someone new',
  newClient: 'Add them as a client',
  newLead: 'Add them as a lead',
  dismiss: 'It wasn’t a client call',
  dismissed: 'Dismissed. Nothing of it is kept.',
  held: (name) => `${name} has no session at that time.`,
  heldMade: (when, minutes) => `The summary goes on a held session on ${when}, for ${minutes} minutes.`,
  kind: 'What kind of session was it?',
  engagement: 'Which engagement does it count towards?',
  addIt: 'Add the summary',
  back: 'Back',
  attached: 'Added to the session. Check it, then send it.',
  toLead: (name) => (name ? `Added to ${possessive(name)} timeline.` : 'Added to the lead’s timeline.'),
  failed: 'That didn’t save. Check your connection and try again.',
  sent: 'That session’s summary has already been sent, so choose another.',
  gone: 'That isn’t here any more, so choose another.',
  taken: 'This summary has already been matched or dismissed.',
  matchedLabel: 'Summaries to check',
  matchedLine: 'These Fathom summaries are matched to a client, so check each one, then send it.',
  // Who and why (NEXT.md 9 Dec 02:22 §3: "Matched to Dan by you"), as Fathom and HubSpot say how a call was linked.
  matchedTo: (name, by = '') => `Matched to ${name}${MATCHED_WHY[by] ? ` ${MATCHED_WHY[by]}` : ''}`,
  chosen: (name) => `Matched to ${name} by you. Check it, then send it.`,
  chosenLead: (name) => `Matched to ${name} by you. It’s on their timeline.`,
  fromFathom: (name, by) => `From Fathom. Matched to ${name}${MATCHED_WHY[by] ? ` ${MATCHED_WHY[by]}` : ''}.`,
  edit: 'Edit',
  check: 'Check it',
  // 164: "Remember <email> for Dan?" on the session page after the coach chose the client.
  remember: (email, first) => `Remember ${email} for ${first}?`,
  rememberYes: 'Remember',
  rememberNo: 'Not now',
  remembered: (first) => `Remembered. Fathom calls from it now match ${first}.`,
  rememberRefused: 'That email can’t be remembered for them.',
});
