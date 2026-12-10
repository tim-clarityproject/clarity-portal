import { CURRENCY, isCurrency } from '../agreements/currency.js';
import { currencyOfPlace } from '../agreements/fromEngagement.js';
import { possessive } from '../possessive.js';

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
  return knownCurrencyFrom(who, known)?.currency || null;
}
/**
 * As knownCurrency, with where it came from (B441's reason): { currency, from: 'saved' | 'engagement' | 'agreement' |
 * 'last-invoice' | 'funder' | 'org', orgId? }, or null.
 */
function knownCurrencyFrom(who, known = {}) {
  if (!who?.id) return null;
  if (who.kind === 'org') { const c = organisationCurrency(who.id, known); return c ? { currency: c, from: 'org', orgId: who.id } : null; }
  if (who.kind !== 'person') return null;
  const theirs = (known.engagements || []).filter((e) => e.profile_id === who.id);
  // NEXT.md 10 Dec 02:22 answer 3 (Stripe sets a customer's currency once): the client's own saved currency first
  // (client_profiles.currency, 189, saved on their first invoice), then their engagement's or agreement's, then their
  // last invoice's; the place comes last, in currencyChoice.
  const profile = (known.clients || []).find((c) => c.id === who.id);
  const steps = [
    ['saved', () => ok(profile?.currency)],
    ['engagement', () => engagementCurrency(theirs)],
    ['agreement', () => agreementCurrency((known.agreements || []).filter((a) => a.profile_id === who.id), known.agreementVersions)],
    ['last-invoice', () => lastInvoiceCurrency(who.id, known.invoices)],
  ];
  for (const [from, read] of steps) { const c = read(); if (c) return { currency: c, from }; }
  // Coaching funded by an organisation: the organisation's currency.
  const funder = newest(theirs.filter((e) => e.organisation_id && e.status !== 'ended'))[0]?.organisation_id;
  const c = organisationCurrency(funder, known);
  return c ? { currency: c, from: 'funder', orgId: funder } : null;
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
 * B441 (NEXT.md 10 Dec 09:22): `why`, the reason said on the currency line ("as Priya is in Toronto"), or null.
 * @returns {{ currency: string, line: string | null, from: 'billing' | 'place' | null, why: string | null }}
 */
export function currencyChoice(who, known = {}) {
  const fallback = ok(known.fallback) || 'GBP';
  const set = knownCurrencyFrom(who, known);
  if (set && ok(set.currency)) return { currency: set.currency, line: null, from: 'billing', why: billingWhy(who, set, known) };
  const record = who?.kind === 'org' ? (known.organisations || []).find((o) => o.id === who.id) : who?.kind === 'person' ? (known.clients || []).find((c) => c.id === who.id) : null;
  const placed = ok(currencyOfPlace(record));
  if (placed) {
    const where = placeWords(record);
    const name = nameOf(who, known);
    return { currency: placed, line: `Suggested from where they are: ${CURRENCY[placed].name}.`, from: 'place', why: where && name ? `as ${name} is in ${where}` : null };
  }
  return { currency: fallback, line: null, from: null, why: null };
}

// ---------------------------------------------------------------- B441: the currency line's words

const firstOf = (name) => String(name || '').trim().split(/\s+/)[0] || '';
/** Who `who` is, as the line names them: a client's first name, an organisation's name. */
function nameOf(who, known = {}) {
  if (who?.kind === 'org') return String((known.organisations || []).find((o) => o.id === who.id)?.name || who.name || '').trim() || null;
  if (who?.kind === 'person') return firstOf((known.clients || []).find((c) => c.id === who.id)?.name || who.name) || null;
  return null;
}
/** Where a record is, in a few words: its city, else the first part of its picked place, else its country, else its zone's city. */
export function placeWords(record) {
  if (!record) return null;
  const city = String(record.city || '').trim();
  if (city) return city;
  const place = String(record.time_zone_place || '').split(',')[0].trim();
  if (place) return place;
  const country = String(record.country || '').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(country)) {
    try { const n = new Intl.DisplayNames('en-GB', { type: 'region' }).of(country); if (n && n !== country) return country === 'US' ? 'the US' : country === 'GB' ? 'the UK' : n; } catch { /* none */ }
  }
  const zone = String(record.time_zone || '');
  if (zone.includes('/')) return zone.split('/').pop().replace(/_/g, ' ');
  return null;
}
function billingWhy(who, set, known) {
  const name = nameOf(who, known);
  if (!name) return null;
  const org = set.orgId ? String((known.organisations || []).find((o) => o.id === set.orgId)?.name || '').trim() : '';
  switch (set.from) {
    case 'saved': return `as on ${possessive(name)} earlier invoices`;
    case 'engagement': return `as on ${possessive(name)} engagement`;
    case 'agreement': return `as in ${possessive(name)} agreement`;
    case 'last-invoice': return `as on ${possessive(name)} last invoice`;
    case 'funder': return org ? `as ${org} funds ${possessive(name)} coaching` : null;
    case 'org': return `as set in ${possessive(name)} billing details`;
    default: return null;
  }
}

/** A currency's full name, from Intl in British English ("Canadian dollars", "British pounds"), else currency.js's. */
export function currencyFullName(code) {
  try {
    const part = new Intl.NumberFormat('en-GB', { style: 'currency', currency: code, currencyDisplay: 'name' }).formatToParts(2).find((p) => p.type === 'currency');
    if (part?.value) return part.value;
  } catch { /* an unknown code */ }
  return CURRENCY[code]?.name || code;
}

/**
 * B441 (NEXT.md 10 Dec 09:22): the currency line's words before " · Edit". "Currency: Canadian dollars (CAD), as Priya is
 * in Toronto"; after a pick by hand (no reason), "Currency: Canadian dollars (CAD)".
 */
export const currencyLineWords = (code, why = null) => `Currency: ${currencyFullName(code)} (${code})${why ? `, ${why}` : ''}`;
