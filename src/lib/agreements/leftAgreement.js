// C27-ELENA (NEXT.md 9 Dec 18:22, answer 1 (b); cycle 29, migration 176): a client who leaves an organisation's signed
// agreement when their billing changes. A signed agreement is never rewritten (DocuSign makes an amendment, never a new
// copy), so the leaving is its own record: the client's engagement names the agreement it left and the day
// (176's engagements.left_agreement_id and left_agreement_on). Every reader takes it from here, so the one exclusion
// decides them all:
//   scheduledProfiles (duringAgreement.js)   the agreement settles their sessions only before that day;
//   packageDrafts (engagementInvoice.js)     the engagement bills only the sessions no agreement settles;
//   orgClients (orgAccount.js)               the organisation's page says "Left CLARITY-AG-0022 on Tue 1 Dec, billed per session.";
//   the agreement's own page                 the same line under its people.
// The reverse holds too: a client who joins a team agreement mid-month is billed by their engagement before its start
// and by the agreement from it, never both (packageDrafts drops every session an agreement settles).
import { addDays, dayKeyWords } from '../time/index.js';

/** Every exclusion the engagements hold: [{ agreementId, profileId, on, engagementId, invoicing }]. */
export function exclusionsOf(engagements = []) {
  return (engagements || []).filter((e) => e && e.left_agreement_id && e.profile_id && e.left_agreement_on)
    .map((e) => ({ agreementId: e.left_agreement_id, profileId: e.profile_id, on: String(e.left_agreement_on).slice(0, 10), engagementId: e.id, invoicing: e.invoicing || null }));
}

/** The exclusion of one person from one agreement, or null (the earliest day, should two engagements both name it). */
export function exclusionFor(exclusions = [], agreementId, profileId) {
  return (exclusions || []).filter((x) => x.agreementId === agreementId && x.profileId === profileId).sort((a, b) => a.on.localeCompare(b.on))[0] || null;
}

/**
 * An agreement's range for a person, cut at the day they left: { from, to } day keys ('' for open), the last day the
 * agreement settles being the day before they left; null when they left on or before its start (it never settled them).
 */
export function rangeWithExclusion({ from = '', to = '' }, exclusion) {
  if (!exclusion) return { from, to };
  const last = addDays(exclusion.on, -1);
  if (from && last < from) return null;
  return { from, to: to && to < last ? to : last };
}

const BILLED = {
  per_session: 'billed per session', organisation: 'billed per session', monthly: 'billed per session',
  monthly_advance: 'billed each month in advance', up_front: 'billed for a package up front', instalments: 'billed for a package in instalments',
  deposit: 'billed a deposit, then the rest',
};
/** "Left CLARITY-AG-0022 on Tue 1 Dec, billed per session." (the approved line; this year's dates without their year). */
export function leftLine(exclusion, reference, { today = null } = {}) {
  if (!exclusion) return '';
  const billed = BILLED[exclusion.invoicing] || 'billed per session';
  return `Left ${reference || 'the agreement'} on ${dayKeyWords(exclusion.on, { year: true, today })}, ${billed}.`;
}

/**
 * What an engagement saved from the form says about leaving (engagementRow): the agreement left and the day, kept from
 * before while it still stands. `covering` is the organisation's running agreement that names the client (B155's
 * coveringAgreement); `invoiced` whether the engagement now drafts its own invoices; `linkedTo` its funding agreement.
 * Leaving: covered, invoiced, and not linked to the covering agreement. Back again: linked to the agreement it left.
 */
export function leavingOf({ before = null, covering = null, invoiced = false, linkedTo = null, today = null }) {
  const had = before?.left_agreement_id ? { left_agreement_id: before.left_agreement_id, left_agreement_on: before.left_agreement_on || today || null } : null;
  if (had && linkedTo && linkedTo === had.left_agreement_id) return { left_agreement_id: null, left_agreement_on: null };
  if (covering?.id && invoiced && linkedTo !== covering.id) {
    if (had && had.left_agreement_id === covering.id) return had;
    return { left_agreement_id: covering.id, left_agreement_on: today || null };
  }
  return had || null;
}
