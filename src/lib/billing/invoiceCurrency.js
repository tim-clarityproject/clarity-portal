import { CURRENCY, isCurrency } from '../agreements/currency.js';
import { currencyOfPlace } from '../agreements/fromEngagement.js';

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

/** The currency of the newest invoice made out to the client `profileId` themselves (never one an organisation settles). */
function lastInvoiceCurrency(profileId, invoices) {
  const mine = (invoices || []).filter((i) => i.profile_id === profileId && i.settles_to !== 'organisation' && !i.organisation_id && i.status !== 'void' && ok(i.currency));
  return ok(newest(mine, (i) => i.sent_at || i.created_at)[0]?.currency);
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
  return knownCurrency(who, known) || ok(known.fallback) || 'GBP';
}
/** The billing currency the records say for `who` (invoiceCurrencyFor's order), or null when none says. */
function knownCurrency(who, known = {}) {
  if (!who?.id) return null;
  if (who.kind === 'org') return organisationCurrency(who.id, known) || null;
  if (who.kind !== 'person') return null;
  const theirs = (known.engagements || []).filter((e) => e.profile_id === who.id);
  // NEXT.md 10 Dec 02:22 answer 3 (Stripe sets a customer's currency once): the client's own saved currency first
  // (client_profiles.currency, 189, saved on their first invoice), then their engagement's or agreement's, then their
  // last invoice's; the place comes last, in currencyChoice.
  const profile = (known.clients || []).find((c) => c.id === who.id);
  const own = ok(profile?.currency)
    || engagementCurrency(theirs)
    || agreementCurrency((known.agreements || []).filter((a) => a.profile_id === who.id), known.agreementVersions)
    || lastInvoiceCurrency(who.id, known.invoices);
  if (own) return own;
  // Coaching funded by an organisation: the organisation's currency.
  const funder = newest(theirs.filter((e) => e.organisation_id && e.status !== 'ended'))[0]?.organisation_id;
  return organisationCurrency(funder, known) || null;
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

/**
 * Invoicing 0014 (NEXT.md 9 Dec 18:22 answer 5; Stripe uses the customer's currency): New invoice's currency and what
 * to say about it. The billing currency when it's set (invoiceCurrencyFor's order, `line` null: nothing to say);
 * otherwise one suggested from where they are (their country, the place their zone was picked from, or their zone;
 * fromEngagement's currencyOfPlace), said under the box: "Suggested from where they are: US dollars."; otherwise the
 * fallback, with nothing said. `known` also takes `clients` and `organisations` (their place).
 * @returns {{ currency: string, line: string | null, from: 'billing' | 'place' | null }}
 */
export function currencyChoice(who, known = {}) {
  const fallback = ok(known.fallback) || 'GBP';
  const set = knownCurrency(who, known);
  if (ok(set)) return { currency: set, line: null, from: 'billing' };
  const record = who?.kind === 'org' ? (known.organisations || []).find((o) => o.id === who.id) : who?.kind === 'person' ? (known.clients || []).find((c) => c.id === who.id) : null;
  const placed = ok(currencyOfPlace(record));
  if (placed) return { currency: placed, line: `Suggested from where they are: ${CURRENCY[placed].name}.`, from: 'place' };
  return { currency: fallback, line: null, from: null };
}
