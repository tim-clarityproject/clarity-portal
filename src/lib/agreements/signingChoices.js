// The two signing choices (legal final, 4 Dec 2026; the legal audit's M4 and M5; migration 086): when a client signs a
// coaching agreement, in the portal or by link, two ticks of their own sit apart from the agreement's terms, each
// unticked to start with, and neither is needed to sign:
//   - consent for the coach to note health and wellbeing details (explicit consent, UK GDPR Article 9(2)(a));
//   - "Please don't record my sessions" (recording stays opt-out, as Tim decided).
// They're kept with the other signing choices on the version signed (agreement_versions.health_consent, no_recording).
// The coach sees "No consent to note health details" on that client's page and "Don't record" there and on each of
// the client's sessions, from the client's newest signed version.

/** The consent tick, in the client's own voice. */
export const healthConsentTick = (coachFirst) =>
  `I agree that ${String(coachFirst || '').trim() || 'my coach'} can note health and wellbeing details I share, in coaching notes and in my session summaries.`;

/** The recording tick, word for word as Tim gave it. */
export const NO_RECORDING_TICK = 'Please don’t record my sessions.';

/** Their label, and the one line under them. */
export const CHOICES_LABEL = 'Your choices';
export const choicesNote = (coachFirst) =>
  `You can sign without ticking either, and change your mind at any time by telling ${String(coachFirst || '').trim() || 'your coach'}.`;

/** What the coach sees. */
export const NO_HEALTH_CONSENT = 'No consent to note health details';
export const DONT_RECORD = 'Don’t record';

const signedAt = (v) => (v && (v.client_signed_at || v.clientSignedAt || v.signedAt)) || null;

/**
 * The client's newest signed version of any of their coaching agreements (the coach's own rows: agreements and
 * agreement_versions as the coach portal holds them), or null.
 */
export function newestSigned(profileId, agreements = [], versions = [], alsoProfiles = []) {
  if (!profileId) return null;
  // The client's own record and any merged into it (a merge moves no agreements: the break-it tester).
  const ids = new Set([profileId, ...(alsoProfiles || [])]);
  const theirs = new Set((agreements || []).filter((a) => a && ids.has(a.profile_id) && (a.kind || 'coaching') === 'coaching').map((a) => a.id));
  let best = null;
  for (const v of versions || []) {
    if (!v || !theirs.has(v.agreement_id) || !signedAt(v)) continue;
    if (!best || String(signedAt(v)) > String(signedAt(best))) best = v;
  }
  return best;
}

/**
 * What the coach must know for this client: no consent unless the newest signing gave it (nothing signed, or signed
 * before the choice existed, is no consent), and don't record when the newest signing asked. `healthAsked`: the newest
 * signing recorded the health choice at all (086's health_consent not null).
 * @returns {{ noHealthConsent: boolean, dontRecord: boolean, healthAsked: boolean }}
 */
export function coachFlags(profileId, agreements = [], versions = [], alsoProfiles = []) {
  const v = newestSigned(profileId, agreements, versions, alsoProfiles);
  return { noHealthConsent: !(v && v.health_consent === true), dontRecord: Boolean(v && v.no_recording === true), healthAsked: Boolean(v && v.health_consent != null) };
}

/**
 * The words for a client's page: each a short label, in the order they matter. B197 (NEXT.md 9 Dec 07:22): "No consent
 * to note health details" shows only once an agreement records the choice; a brand-new client who has signed nothing
 * (or signed before the choice existed) shows nothing about it, so it never reads as a choice they made.
 */
export function coachFlagWords(flags) {
  return [flags?.dontRecord ? DONT_RECORD : null, flags?.noHealthConsent && flags?.healthAsked ? NO_HEALTH_CONSENT : null].filter(Boolean);
}

/** For a session: "Don't record" when its client, or anyone in its group, asked. */
export function sessionDontRecord(session, { agreements = [], versions = [], peopleOf = () => [] } = {}) {
  if (!session) return false;
  const people = session.profile_id ? [session.profile_id] : (peopleOf(session) || []);
  return people.some((p) => coachFlags(p, agreements, versions).dontRecord);
}

/** The signing record's rows on the signed PDF, when the version holds them (null before 086). */
export function choiceRows(raw) {
  if (!raw) return [];
  return [
    raw.health_consent == null ? null : ['Health details', raw.health_consent ? 'Consent given' : 'No consent given'],
    raw.no_recording == null ? null : ['Recording', raw.no_recording ? 'Don’t record my sessions' : 'Sessions may be recorded'],
  ].filter(Boolean);
}
