import { isCurrency } from '../agreements/currency.js';

// New invoice's currency, picked for the coach before they pick (SC1, 7 Dec 2026; the Stripe Invoicing pattern: an
// invoice opens in the customer's own currency). Plain rules with no database, checked by
// tests/performance/invoice-currency.test.mjs. The coach can always pick another of currency.js's 15, and a pick by
// hand wins (financeParts.jsx's InvoicePanels).
//
// The order:
//   a client:        their engagement's currency (one still running first, then the newest), else their agreement's
//                    (the newest one sent or signed first, then any), else the organisation's that bills their coaching;
//   an organisation: its billing profile's currency (065, org_billing_profiles), else its own agreement's (never
//                    guessed from the coaching it funds);
//   otherwise, and for anyone with nothing known, `fallback` (pounds).

const newest = (rows, at = (r) => r.created_at) => [...rows].sort((a, b) => String(at(b) || '').localeCompare(String(at(a) || '')));
const ok = (c) => (isCurrency(c) ? c : null);

/** The currency of the newest engagement among `rows`, a running one first. */
function engagementCurrency(rows) {
  const priced = (rows || []).filter((e) => ok(e.currency));
  const running = priced.filter((e) => e.status !== 'ended');
  return ok(newest(running)[0]?.currency) || ok(newest(priced)[0]?.currency);
}

/** The currency of the newest version of `agreements`, one sent or signed first. */
function agreementCurrency(agreements, versions) {
  const ids = new Set((agreements || []).map((a) => a.id));
  const mine = (versions || []).filter((v) => ids.has(v.agreement_id) && ok(v.currency));
  const at = (v) => v.client_signed_at || v.sent_at || v.created_at;
  const out = mine.filter((v) => v.status === 'signed' || v.status === 'sent');
  return ok(newest(out, at)[0]?.currency) || ok(newest(mine, at)[0]?.currency);
}

/**
 * An organisation's own currency: its billing profile's, else its own agreement's. The coaching it funds is never read
 * for it: a club funding a client in Canada says nothing about the currency the club itself is invoiced in.
 */
function organisationCurrency(orgId, { agreements, agreementVersions, orgBillingProfiles, coachId }) {
  if (!orgId) return null;
  const profile = (orgBillingProfiles || []).find((p) => p.organisation_id === orgId && (!coachId || !p.coach_id || p.coach_id === coachId));
  return ok(profile?.currency)
    || agreementCurrency((agreements || []).filter((a) => a.organisation_id === orgId && !a.profile_id), agreementVersions);
}

/**
 * The currency New invoice opens in for `who` (WhoPicker's { kind: 'person' | 'org', id }).
 * @param {{ kind: string, id: string } | null} who
 * @param {{ engagements?: object[], agreements?: object[], agreementVersions?: object[], orgBillingProfiles?: object[],
 *   coachId?: string, fallback?: string }} known
 * @returns {string} one of currency.js's CURRENCY_LIST
 */
export function invoiceCurrencyFor(who, known = {}) {
  const fallback = ok(known.fallback) || 'GBP';
  if (!who?.id) return fallback;
  if (who.kind === 'org') return organisationCurrency(who.id, known) || fallback;
  if (who.kind !== 'person') return fallback;
  const theirs = (known.engagements || []).filter((e) => e.profile_id === who.id);
  const own = engagementCurrency(theirs)
    || agreementCurrency((known.agreements || []).filter((a) => a.profile_id === who.id), known.agreementVersions);
  if (own) return own;
  // Coaching funded by an organisation: the organisation's currency.
  const funder = newest(theirs.filter((e) => e.organisation_id && e.status !== 'ended'))[0]?.organisation_id;
  return organisationCurrency(funder, known) || fallback;
}

/**
 * Sweep slice 3 answer 10 (cycle 28): an organisation's currency has one source of truth, its billing profile. An
 * organisation made with its profile (Add client's "Add … as a new organisation") carries the profile's currency on its
 * own row from the start; 170 keeps the two in step in the database after that. Answers the organisation's row.
 */
export function orgMadeWithCurrency(org, profile) {
  return ok(profile?.currency) ? { ...org, currency: profile.currency } : org;
}

/** The currency an organisation is invoiced in: its billing profile's, else its own row's (170 keeps them the same). */
export function organisationCurrencyOf(org, profiles = [], coachId = null) {
  if (!org?.id) return null;
  return organisationCurrency(org.id, { orgBillingProfiles: profiles, coachId }) || ok(org.currency) || null;
}
