// "Make their agreement" while Funded by waits (cycle 8, coachb; NEXT.md 8 Dec 14:22 §2, h1's call). An associate can't
// make an organisation (026's rule; orgAsks.js), so an engagement funded by a name the owner hasn't added yet has no
// organisation behind it. Its agreement waits rather than being made out to anyone: the set-up's button reads
// "Waiting for Alex to add ‘Harbour Rowing’" with one line saying why, the client's record notes the wait
// (`client_profiles.getting_started.agreement_waits`, the engagement's id: no new column), and once the owner adds the
// organisation (126 links every engagement waiting for that name) the agreement opens by itself from the client's
// page. The owner's Needs you row says an agreement waits on it. The builder never makes an agreement for a waiting
// engagement, so an organisation's agreement never goes to the wrong payer (the client).

const clean = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');

/** The key on a client's getting_started that names the engagement whose agreement waits. */
export const WAIT_KEY = 'agreement_waits';

/**
 * The organisation an engagement is funded by: its linked organisation, else one with the name it was funded by.
 * @returns {object|null}
 */
export function funderOf(engagement, organisations = []) {
  if (!engagement) return null;
  if (engagement.organisation_id) return (organisations || []).find((o) => o && o.id === engagement.organisation_id) || null;
  const name = clean(engagement.funded_by).toLowerCase();
  if (!name) return null;
  return (organisations || []).find((o) => o && clean(o.name).toLowerCase() === name) || null;
}

/**
 * The name an engagement waits for: funded by a name no organisation has yet (and not linked to one). Null otherwise.
 * @returns {string|null}
 */
export function waitingFor(engagement, organisations = []) {
  if (!engagement || engagement.organisation_id) return null;
  const name = clean(engagement.funded_by);
  if (!name) return null;
  return funderOf(engagement, organisations) ? null : name;
}

/**
 * The set-up's words while the organisation waits (Tim's words, 14:22): `waiting`, the line above the one black Done
 * (B221, NEXT.md 9 Dec 07:22: a status is never a button's words), and `line`, under the fields. `button` is the same
 * words, kept for the agreement start's own note.
 */
export function waitButtonWords(owner, name) {
  const waiting = `Waiting for ${owner || 'the owner'} to add ‘${name}’`;
  return {
    waiting,
    button: waiting,
    line: 'Their agreement opens by itself once it’s added, so it’s made out to the organisation, never to them.',
  };
}

/** The owner's own words for the same wait (a funder typed before organisations were records, never linked). */
export const ownerWaitWords = (name) => ({
  button: `Add ‘${name}’ to your organisations first`,
  line: 'Their agreement is made out to the organisation that funds them, so it opens once that organisation is added.',
});

/** The client's page while their agreement waits. */
export const waitPageLine = (owner, name, self = false) => (self ? `Their agreement opens once you add ‘${name}’ to your organisations.` : `Their agreement opens once ${owner || 'the owner'} adds ‘${name}’.`);

/** The engagement id a client's agreement waits on, or null. */
export const waitOf = (profile) => (profile?.getting_started && typeof profile.getting_started === 'object' ? profile.getting_started[WAIT_KEY] || null : null);

/** A client's getting_started with the wait noted (or cleared, with null). */
export function withWait(profile, engagementId) {
  const gs = { ...(profile?.getting_started || {}) };
  if (engagementId) gs[WAIT_KEY] = engagementId; else delete gs[WAIT_KEY];
  return gs;
}

/**
 * What the client's page does about a waiting agreement:
 *   'wait'  the organisation isn't there yet: say so, no New agreement;
 *   'open'  it has been added: open the agreement by itself (once) for that engagement;
 *   null    nothing waits (or the engagement has gone or ended, or an agreement already exists for it: the note is let go).
 * @returns {{ state: 'wait'|'open', engagement: object, name: string }|{ state: 'drop' }|null}
 */
export function waitState({ profile, engagements = [], organisations = [], agreements = [] }) {
  const id = waitOf(profile);
  if (!id) return null;
  const engagement = (engagements || []).find((e) => e && e.id === id && e.profile_id === profile.id) || null;
  if (!engagement || engagement.status === 'ended') return { state: 'drop' };
  if ((agreements || []).some((a) => a && a.engagement_id === id && a.status !== 'cancelled')) return { state: 'drop' };
  const name = waitingFor(engagement, organisations);
  if (name) return { state: 'wait', engagement, name };
  return { state: 'open', engagement, name: clean(funderOf(engagement, organisations)?.name || engagement.funded_by) };
}
