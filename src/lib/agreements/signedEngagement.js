import { dayIn, dayKeyWords } from '../time/index.js';
import { parseDbTimestamp } from '../dateFormatter.js';
import { isCurrency } from './currency.js';
import { isPerSession, kindOf } from './terms.js';
import { minutes as planMinutes, sessions as planSessions } from './pricing.js';
import { agreementTotal, deposit, DEPOSIT_THEN, equalCount } from './settling.js';
import { possessive } from '../possessive.js';
import { upfrontActive } from './upfront.js';
import { perSession } from './delivered.js';

// B492 (cycle 37; NEXT.md 10 Dec 18:22 answer 5): what's signed is what's billed, as Stripe bills the price on the
// subscription and DocuSign's envelope is the record. Signing a package agreement (set sessions) updates the client's
// engagement to what was signed: its kind, the package's count, its price (the whole package, in the agreement's
// currency, with the client's choice of settling) and how it's invoiced. Drafts made from the engagement before the
// signing that the agreement now bills (a sessionless part, or a session on or after the agreement's start) are
// redrafted: they go, and the agreement's own schedule drafts its invoices. Drafts for sessions held before the
// agreement started stay as they were, at the price they were held at. Sent invoices are never touched. The
// engagement says so: "Updated from the agreement signed Thu 10 Dec." (200's engagements.follows_version_id and
// follows_signed_at). Plain rules, no window or database: tests/performance/b492-signed-engagement.test.mjs. The
// server's part (both signing routes and the local stand-in alike) is api/_signedEngagement.js.

const RHYTHM_WEEKS = Object.freeze({ Weekly: 1, 'Every 2 weeks': 2, Monthly: 4 });
/** The instalment counts an engagement can hold (114: 2 to 24). */
const INSTALMENTS_OK = (n) => Number.isInteger(n) && n >= 2 && n <= 24;

/** Whether a signed version's terms are a package of set sessions the engagement can follow (not per session, not a team). */
export function followsPackage(terms) {
  return Boolean(terms) && kindOf(terms) === 'sessions' && !isPerSession(terms) && planSessions(terms) > 0;
}

/** The usual length of the package's sessions: the length most of them are (the later block on a tie), else null. */
function usualMinutes(terms) {
  const by = new Map();
  for (const b of terms?.blocks || []) {
    const n = Math.max(0, Math.floor(Number(b?.n) || 0));
    const m = Number(b?.minutes);
    if (n > 0 && m >= 5 && m <= 600) by.set(m, (by.get(m) || 0) + n);
  }
  let best = null;
  for (const [m, n] of by) if (best == null || n >= by.get(best)) best = m;
  return best;
}

/**
 * The engagement's columns after signing `terms` (a package of set sessions), or null when there's nothing to follow.
 * `choice`: the client's settling choice at signing ('upfront' | 'plan' | null); `signedDay`: the signing's day key
 * (the start is never before it, as the agreement's own `startFor`); `engagement`: the row as it is (kept where the
 * agreement says nothing: the place, who calls, a split).
 */
export function engagementFromSigned({ terms, choice = null, signedDay = null, engagement = null } = {}) {
  if (!followsPackage(terms)) return null;
  const t = terms;
  const picked = choice === 'upfront' || choice === 'plan' ? choice : (t.choice === 'upfront' || t.choice === 'plan' ? t.choice : 'plan');
  const currency = isCurrency(t.currency) ? t.currency : (engagement?.currency || 'GBP');
  const total = agreementTotal(t, picked);
  if (!(Number.isInteger(total) && total > 0)) return null;
  const n = planSessions(t);
  const start = [t.startsOn, signedDay].filter(Boolean).map((d) => String(d).slice(0, 10)).sort().at(-1) || engagement?.starts_on || null;
  const end = t.endsOn && start && String(t.endsOn).slice(0, 10) >= start ? String(t.endsOn).slice(0, 10) : null;
  const usual = usualMinutes(t) || Number(engagement?.default_minutes) || 60;
  const row = {
    kind: 'sessions',
    name: String(t.coaching || '').trim().slice(0, 120) || engagement?.name || null,
    sessions_total: n,
    default_minutes: usual,
    every_weeks: RHYTHM_WEEKS[t.rhythm] ?? null,
    starts_on: start,
    ends_on: end,
    currency,
    // The whole package, never a session's price worked back from it (7 sessions for £5,840 don't divide into pence).
    price_minor: total,
    price_per: 'package',
    instalments: null,
    deposit_percent: null,
    deposit_minor: null,
    rest_due_on: null,
    sessions_a_month: null,
    extra_price_minor: Number(t.beyondRateMinor) > 0 ? Number(t.beyondRateMinor) : null,
  };
  // B540 (cycle 39; NEXT.md 11 Dec 01:22 answer 1c): the agreement's lengths are the lengths the client books (118's
  // session_lengths, the usual one first, as engagementLengths reads them): a 90-minute first session and 60s after are
  // [60, 90]. One length alone leaves the engagement's own as they were (default_minutes says it). Only lengths 118's session_length_ok takes (15 to 240
  // minutes, in 15s), so the update is never refused for one.
  const lengths = [...new Set((t.blocks || []).filter((b) => Math.floor(Number(b?.n) || 0) > 0).map((b) => Number(b?.minutes)).filter((m) => Number.isInteger(m) && m >= 15 && m <= 240 && m % 15 === 0))];
  if (lengths.length > 1 && lengths.includes(usual)) row.session_lengths = [usual, ...lengths.filter((m) => m !== usual)].slice(0, 6);
  if (upfrontActive(t, picked) || t.settle === 'full') row.invoicing = 'up_front';
  else if (t.settle === 'deposit') {
    row.invoicing = 'deposit';
    row.deposit_minor = Math.min(total - 1, deposit(t));
  } else if (t.settle === 'delivered') {
    // As delivered: each session invoiced once it's held, at the package's share of a session.
    row.invoicing = 'per_session';
    row.price_minor = perSession(t, picked);
    row.price_per = null;
  } else {
    const count = equalCount(t);
    if (INSTALMENTS_OK(count)) { row.invoicing = 'instalments'; row.instalments = count; } else row.invoicing = 'up_front';
  }
  if (!Number.isInteger(row.price_minor) || row.price_minor <= 0) return null;
  return { row, minutes: planMinutes(t), choice: picked };
}

/** The engagement's line once it follows a signed agreement: "Updated from the agreement signed Thu 10 Dec.", else null. */
export function followsLine(engagement, { zone = 'Europe/London', today = null } = {}) {
  const at = engagement?.follows_signed_at;
  if (!engagement?.follows_version_id || !at) return null;
  const when = parseDbTimestamp(at);
  if (!when || Number.isNaN(when.getTime())) return null;
  return `Updated from the agreement signed ${dayKeyWords(dayIn(zone, when), { year: true, today })}.`;
}

/**
 * B542 (cycle 39; NEXT.md 11 Dec 01:22 answer 1d): how the signed agreement is settled, in words, when the engagement
 * can only approximate it ("a deposit, then 5 instalments": the engagement holds "a deposit, then the rest"; an equal
 * count outside 2 to 24 held as up front); null when the engagement holds it exactly. With no terms to read (the version
 * not loaded), a followed engagement invoiced 'deposit' is the agreement's deposit, then its 5 instalments.
 */
export function approximatedShape(engagement, terms = null, choice = null) {
  if (!engagement?.follows_version_id) return null;
  if (!terms) return engagement.invoicing === 'deposit' ? `a deposit, then ${DEPOSIT_THEN} instalments` : null;
  if (!followsPackage(terms)) return null;
  const picked = choice === 'upfront' || choice === 'plan' ? choice : (terms.choice === 'upfront' || terms.choice === 'plan' ? terms.choice : 'plan');
  if (upfrontActive(terms, picked) || terms.settle === 'full' || terms.settle === 'delivered') return null;
  if (terms.settle === 'deposit') return `a deposit, then ${DEPOSIT_THEN} instalments`;
  const count = equalCount(terms);
  return INSTALMENTS_OK(count) || !(Number(count) > 1) ? null : `${count} instalments`;
}

/**
 * B542: the engagement's line where it approximates what was signed: "Dana’s invoices follow the agreement signed Thu 10
 * Dec: a deposit, then 5 instalments." (the possessive helper, the shared day words on the coach's clock); else null.
 */
export function approximatedLine(engagement, { terms = null, choice = null, name = '', zone = 'Europe/London', today = null } = {}) {
  const shape = approximatedShape(engagement, terms, choice);
  const at = engagement?.follows_signed_at ? parseDbTimestamp(engagement.follows_signed_at) : null;
  if (!shape || !at || Number.isNaN(at.getTime())) return null;
  const who = String(name || '').trim();
  return `${who ? `${possessive(who)} invoices` : 'The invoices'} follow the agreement signed ${dayKeyWords(dayIn(zone, at), { year: true, today })}: ${shape}.`;
}

/**
 * B573 (cycle 41; NEXT.md 11 Dec 05:22 answer 3): where the engagement approximates the agreement signed, its Invoiced
 * row reads "As the agreement says", and the line above (approximatedLine) keeps the shape, so it is said once. Else the
 * engagement's own way (`own`, INVOICING's label).
 */
export const INVOICED_AS_AGREED = 'As the agreement says';
export const invoicedRowWords = (shape, own) => (shape ? INVOICED_AS_AGREED : own);

/** The columns a held-before draft reads (202's engagements.held_before): the price and how it was invoiced. */
export const HELD_FIELDS = Object.freeze(['price_minor', 'price_per', 'invoicing', 'kind', 'currency', 'default_minutes', 'length_prices', 'sessions_total',
  'sessions_a_month', 'extra_price_minor', 'instalments', 'deposit_percent', 'deposit_minor', 'rest_due_on', 'starts_on', 'ends_on']);

/**
 * Cycle 38 (REPORT cycle 37 For Claude 1b; 202): the price the engagement's sessions were held at before it follows a
 * signed agreement, kept so sessions held before the agreement's start are still drafted at it. Kept from the first
 * signing only: an engagement already following one keeps what it held before that (its package was never a
 * session's price). Null when there's nothing to keep.
 */
export function heldBeforeOf(engagement) {
  const e = engagement;
  if (!e) return null;
  if (e.follows_version_id) return e.held_before && typeof e.held_before === 'object' && !Array.isArray(e.held_before) ? e.held_before : null;
  const out = {};
  for (const k of HELD_FIELDS) out[k] = e[k] ?? null;
  return Number.isInteger(Number(out.price_minor)) && Number(out.price_minor) > 0 && out.invoicing ? out : null;
}

/** Whether an engagement follows a signed agreement, so the agreement bills its package (never the engagement too). */
export const followsAgreement = (e) => Boolean(e?.follows_version_id);

/**
 * The drafts made from the engagement before the signing that the agreement now bills, by id: kept drafts (status
 * 'draft', never sent) of this engagement, made before `signedAt`, not drafted by an agreement, that are a sessionless
 * part (the package, a deposit, an instalment, a month) or hold a session on or after the agreement's start (`startsOn`,
 * read on the coach's clock). A draft for sessions held before the start stays: they were held at the price then.
 * `sources`: invoice_sources rows ({ invoice_id, session_id }); `sessions`: { id, starts_at }.
 */
export function draftsToRedraft({ invoices = [], sources = [], sessions = [], engagementId, signedAt, startsOn = null, zone = 'Europe/London' } = {}) {
  const signed = parseDbTimestamp(signedAt);
  if (!engagementId || !signed || Number.isNaN(signed.getTime())) return [];
  const dayOf = new Map((sessions || []).map((s) => [s.id, s.starts_at ? dayIn(zone, parseDbTimestamp(s.starts_at)) : null]));
  return (invoices || []).filter((inv) => {
    if (inv.status !== 'draft' || inv.engagement_id !== engagementId || inv.agreement_id) return false;
    const made = parseDbTimestamp(inv.created_at);
    if (!made || made.getTime() > signed.getTime()) return false;
    const held = (sources || []).filter((x) => x.invoice_id === inv.id && x.session_id && !x.released_at);
    if (!held.length) return true;
    return Boolean(startsOn) && held.some((x) => { const d = dayOf.get(x.session_id); return d && d >= String(startsOn).slice(0, 10); });
  }).map((inv) => inv.id);
}
