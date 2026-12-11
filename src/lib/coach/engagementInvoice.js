// Invoicing from the engagement (follow-up 17, item 3; Tim, 7 Dec 2026: "packages up front, monthly, per session and
// organisation-billed all work from the engagement, without retyping amounts"). The Stripe Invoicing pattern: the
// portal drafts the invoice from what the engagement already says (its price a session, its currency, who pays, the
// sessions held), the coach reviews it, then sends it. Nothing is ever sent by itself.
//
// How a client is invoiced is picked once (Add a client's set-up, or Edit engagement; 101's engagements.invoicing, 114):
//   up_front         a package up front: one invoice for every session of a set number of sessions;
//   instalments      a package in instalments (114): the package in equal parts, one a month from the start;
//   deposit          a deposit, then the rest (114): the deposit now, the rest drafted for its own day;
//   monthly          monthly, in arrears: one invoice a month for the sessions held that month (each its own line);
//   monthly_advance  each month in advance (114): at the start of each month, that month's sessions (sessions_a_month);
//   per_session      an invoice for each session once it's held;
//   organisation     one invoice a month to the funding organisation's billing contact (098's orgBillTo).
// Funded by an organisation and the client together (114's split_percent), every draft becomes two, one to each payer,
// each with its share of every line, as Xero's and Stripe's split billing does it: two invoices, one per customer.
// A session that counts as used is billed (held, a no-show, a late cancellation not waived: day.js's sessionCounts);
// one already on a live invoice is never offered again (065's invoice_sources, for each payer's share with 114), and a
// part that bills no session (the package, a deposit, the rest, an instalment, a month in advance) is known by its
// invoice's engagement_id and engagement_part (101, 114). A client whose signed agreement is running is invoiced by that
// agreement's own schedule (agreements rule 12), so no engagement draft is made for them: nothing is invoiced twice.
// Plain rules with no window: tests/performance/engagement-invoice.test.mjs, tests/performance/f173-invoicing-ways.test.mjs.
import { dayIn, dayKeyWords } from '../time/index.js';
import { moneyText } from '../agreements/currency.js';
import { possessive } from '../possessive.js';
import { shownInvoiceNumber } from '../billing/money.js';
import { parseDbTimestamp } from '../dateFormatter.js';

export const INVOICING = Object.freeze([
  { value: 'up_front', label: 'A package up front' },
  { value: 'instalments', label: 'A package in instalments' },
  { value: 'deposit', label: 'A deposit, then the rest' },
  // B325 (sweep slice 4, approved 9 Dec 18:22 item 4): "Monthly" and "Each month in advance" read the same, so it says what
  // it bills. A monthly price (a retainer, ongoing coaching) bills no sessions, so wayFor reads it "At the end of each month".
  { value: 'monthly', label: 'Monthly, for the sessions held' },
  { value: 'monthly_advance', label: 'Each month in advance' },
  { value: 'per_session', label: 'Per session' },
  { value: 'organisation', label: 'Billed to the organisation' },
]);
/** One line under the choice, saying what the portal will draft. */
export const INVOICING_LINES = Object.freeze({
  up_front: 'One invoice for the whole package, drafted for you to send.',
  instalments: 'The package in equal parts, one a month from the start, each drafted for you to send.',
  deposit: 'The deposit drafted now, and the rest drafted for the day it’s due.',
  monthly: 'One invoice a month for the sessions held, drafted for you to send.',
  monthly_advance: 'One invoice at the start of each month for that month’s sessions, drafted for you to send.',
  per_session: 'An invoice drafted after each session is held.',
  organisation: 'One invoice a month for the sessions held, drafted to the organisation’s billing contact.',
});
/**
 * The line under the way chosen, in the price's own unit (131): an ongoing engagement's monthly price is one invoice
 * a month for that price, never "the sessions held".
 */
export function invoicingLine(way, unit = 'session', kind = null) {
  // A block of hours (cycle 25; 08:22): "One invoice for the whole block".
  if (kind === 'hours') {
    return { up_front: 'One invoice for the whole block, drafted for you to send.', instalments: 'The block in equal parts, one a month from the start, each drafted for you to send.' }[way] || INVOICING_LINES[way] || null;
  }
  // A workshop (B438, cycle 33): its price, never "the package"; in instalments the first is drafted now (packageDrafts).
  if (kind === 'workshop') {
    return { up_front: 'One invoice for the workshop, drafted for you to send.', instalments: 'The workshop’s price in equal parts, the first drafted now and one a month after it, each drafted for you to send.' }[way] || INVOICING_LINES[way] || null;
  }
  if (unit === 'month') {
    return {
      monthly: 'One invoice at the end of each month for the monthly price, drafted for you to send.',
      monthly_advance: 'One invoice at the start of each month for the monthly price, drafted for you to send.',
      organisation: 'One invoice a month for the monthly price, drafted to the organisation’s billing contact.',
    }[way] || INVOICING_LINES[way] || null;
  }
  return INVOICING_LINES[way] || null;
}
/** The ways that bill a whole package (a set number of sessions, or a fixed period at its package price: 131). */
export const PACKAGE_WAYS = Object.freeze(['up_front', 'instalments', 'deposit']);
/** The kinds that have a package to bill whole: a set number of sessions (its count at the price of a session), and a fixed period (its package price, 131). */
export const PACKAGE_KINDS = Object.freeze(['sessions', 'fixed_period']);
/** The ways an ongoing engagement's monthly price is invoiced (131): each month in advance or in arrears, or to the organisation. */
export const MONTH_WAYS = Object.freeze(['monthly', 'monthly_advance', 'organisation']);

// ---------------------------------------------------------------- what the price is for (cycle 6, h5; migration 131)
// Claude, 8 Dec 08:35 answer 2 ("Package prices: yes, Need"): a fixed period has a package price, settled any way
// (up front, in instalments, a deposit then the rest); ongoing coaching has a monthly price, invoiced each month in
// advance or in arrears, with no package total because it has no end; pro bono has no price. Every other way is the
// price of a session, as before. The form asks the price in its own unit (priceUnit) and keeps the unit with it
// (engagements.price_per), so it's never read in another; an engagement from before 131 is a session's price.
/**
 * What the price an engagement asks is the price of, from its kind and how it's invoiced: 'package', 'month' or
 * 'session' (pro bono: null).
 */
export function priceUnit(kind, invoicing, per = null) {
  if (kind === 'pro_bono') return null;
  // B492 (cycle 37): a set number of sessions that follows a signed package keeps the package's own price ('package'),
  // as the agreement signed it: 7 sessions for £5,840 never become a session's price worked back to the penny.
  if (kind === 'sessions' && per === 'package' && PACKAGE_WAYS.includes(invoicing)) return 'package';
  // 152 (cycle 23): a workshop has its price, a block of hours its hourly rate, a retainer its monthly fee.
  if (kind === 'workshop') return 'package';
  if (kind === 'hours') return 'hour';
  if (kind === 'retainer') return 'month';
  if (kind === 'fixed_period' && PACKAGE_WAYS.includes(invoicing)) return 'package';
  if (kind === 'ongoing' && MONTH_WAYS.includes(invoicing)) return 'month';
  return 'session';
}
/** What an engagement row's price is the price of (131's price_per, 152's hour; none, a session's). */
export const unitOfRow = (e) => (['package', 'month', 'hour'].includes(e?.price_per) ? e.price_per : 'session');
/** The price box's label for each unit. */
export const PRICE_LABELS = Object.freeze({ session: 'Price of a session', package: 'Package price', month: 'Monthly price', hour: 'Hourly rate' });
/**
 * Whether an engagement row is pro bono (152): who pays is nobody (`pro_bono`), or an older row of the kind 'pro_bono'.
 * Pro bono coaching has no price and is never invoiced, whatever its kind.
 */
export const isProBono = (e) => Boolean(e) && (e.pro_bono === true || e.kind === 'pro_bono');
/** A block of hours' hours bought (152: time_credit_minutes in whole hours), or null. */
export const hoursOf = (e) => (Number(e?.time_credit_minutes) > 0 ? Number(e.time_credit_minutes) / 60 : null);
/** The ways that bill sessions as they're held. */
export const SESSION_WAYS = Object.freeze(['monthly', 'per_session', 'organisation']);
/** The ways 114 adds: held on the device until 114 is there (store.js). */
export const WAYS_114 = Object.freeze(['instalments', 'deposit', 'monthly_advance']);
/** Instalments picked, never typed. */
export const INSTALMENT_COUNTS = Object.freeze([2, 3, 4, 6, 12]);
/** A deposit's share, picked. */
export const DEPOSIT_PERCENTS = Object.freeze([20, 25, 30, 50]);
/**
 * A deposit's amount, in minor units, for a whole of `total` (114, 131): the amount picked with Other when it's less
 * than the whole, else its share (20, 25, 30 or 50%) rounded to the minor unit; null when neither is set. One rule, so
 * the drafted deposit and the agreement made from the engagement (B452, fromEngagement.js) always say the same figure.
 */
export function depositOfRow(e, total) {
  const fixed = Number(e?.deposit_minor);
  if (Number.isInteger(fixed) && fixed > 0 && fixed < total) return fixed;
  const dp = Number(e?.deposit_percent);
  if (!Number.isInteger(dp) || dp < 1 || dp > 99 || !(total > 0)) return null;
  return Math.round((total * dp) / 100);
}
/** The organisation's share of a split, picked: 10% to 90% in fives. */
export const SPLIT_PERCENTS = Object.freeze(Array.from({ length: 17 }, (_, i) => 10 + i * 5));
/** Sessions a month for each month in advance, picked 1 to 12; how often they meet suggests it. */
export const MONTH_COUNTS = Object.freeze(Array.from({ length: 12 }, (_, i) => i + 1));
export const sessionsAMonthFor = (everyWeeks) => ({ 1: 4, 2: 2, 4: 1 }[Number(everyWeeks)] || 2);

/**
 * The ways a kind can be invoiced: a package (up front, in instalments, a deposit then the rest) needs a set number of
 * sessions or a fixed period (its package price, 131), never ongoing coaching, which has no end; each month in advance is for coaching that runs (not a client who books when they like); billed to the
 * organisation needs an organisation funding it alone (a split is two payers, so each gets its own share instead);
 * pro bono isn't invoiced. With an organisation funding it, every invoice goes to the organisation whichever way is chosen.
 */
// 152 (cycle 23): the kinds Tim sells besides, each with its own ways. A retainer is invoiced by the month (its monthly
// fee); a block of hours as a package (the hours at the rate: up front, in instalments or a deposit then the rest) or
// as each session is held (its hours at the rate); a workshop up front, in instalments or as a deposit then the rest.
// B438 (cycle 33; NEXT.md 10 Dec 07:22 point 2, addClient-0057's 10): a workshop is a package like any other, so it can
// be paid in instalments too, as Stripe's payment schedule splits any one-off price (settled 25 Nov: four ways of
// settling). Before, the form offered a workshop only up front or a deposit, and a coach selling one in 3 parts had no
// way to say it.
// Cycle 25 (NEXT.md 9 Dec 08:22): a retainer is invoiced as a Stripe subscription bills, "Each month in advance", ticked
// from the start (an organisation funding it gets the same invoices, to its billing contact); the one billing-after way
// kept reads "At the end of each month", never a second "Monthly" beside it. A block of hours is paid for in advance
// (Harvest): up front, in instalments or a deposit then the rest, never per session (that's the per-session kind's job).
// An engagement saved before with a way these no longer offer keeps it (`keep`), so its billing never changes by itself.
const KIND_WAYS = Object.freeze({
  retainer: ['monthly_advance', 'monthly'],
  hours: ['up_front', 'instalments', 'deposit'],
  workshop: ['up_front', 'instalments', 'deposit'],
});
/** The ways a kind offered before cycle 25, kept for an engagement saved with one (never offered to a new one). */
const KEPT_WAYS = Object.freeze({ retainer: ['organisation'], hours: ['per_session', 'organisation'] });
/** A way's words for this kind: a retainer billed after the month reads "At the end of each month" (08:22). */
const wayFor = (kind, o) => (o.value === 'monthly' && priceUnit(kind, 'monthly') === 'month' ? { ...o, label: 'At the end of each month' } : o);
export function invoicingOptions(kind, funder = 'self', { split = false, keep = null } = {}) {
  // Pro bono (152: who pays is nobody, any kind; an older row's own kind) isn't invoiced.
  if (kind === 'pro_bono' || funder === 'none') return [];
  const kept = (v) => keep === v && (KEPT_WAYS[kind] || []).includes(v);
  const out = INVOICING.filter((o) => (KIND_WAYS[kind] ? KIND_WAYS[kind].includes(o.value) || kept(o.value)
    : (!PACKAGE_WAYS.includes(o.value) || PACKAGE_KINDS.includes(kind)) && (o.value !== 'monthly_advance' || kind !== 'pay_as_you_go'))
    && (o.value !== 'organisation' || (funder === 'org' && !split))).map((o) => wayFor(kind, o));
  // A retainer's own way comes first, as it's ticked.
  return kind === 'retainer' ? [...out.filter((o) => o.value === 'monthly_advance'), ...out.filter((o) => o.value !== 'monthly_advance')] : out;
}
/** The way an organisation funding it starts on (B29): billed to the organisation where the kind has it, else up front. */
export const orgStartWay = (kind) => (invoicingOptions(kind, 'org').some((o) => o.value === 'organisation') ? 'organisation' : invoicingOptions(kind, 'org')[0]?.value || null);

/** The first thing missing for the way chosen, as { at, line }, or null (not chosen is fine: it can be done later). */
export function invoicingProblem({ invoicing, kind, sessions = null, price = null, funder = 'self', split = null, instalments = null, depositPercent = null, depositMinor = null, sessionsAMonth = null, hours = null, keep = null, pricePer = null }) {
  if (!invoicing) return null;
  if (!invoicingOptions(kind, funder, { split: Boolean(split), keep }).some((o) => o.value === invoicing)) {
    return { at: 'invoicing', line: invoicing === 'organisation' ? 'Choose the organisation that pays to bill it.' : 'Choose how they’re invoiced to carry on.' };
  }
  // A block of hours priced as the block (cycle 25) is a package of its hours.
  const unit = kind === 'hours' && pricePer === 'package' ? 'package' : priceUnit(kind, invoicing, pricePer);
  if (!(Number.isInteger(price) && price > 0)) return { at: 'price', line: `Type the ${unit === 'package' ? (kind === 'workshop' ? 'price of the workshop' : kind === 'hours' ? 'price for the block' : 'package price') : unit === 'month' ? 'monthly price' : unit === 'hour' ? 'hourly rate' : 'price of a session'} to carry on.` };
  if (PACKAGE_WAYS.includes(invoicing) && unit === 'session' && !(Number.isInteger(sessions) && sessions >= 1)) return { at: 'sessions', line: 'Choose how many sessions to carry on.' };
  if (PACKAGE_WAYS.includes(invoicing) && unit === 'hour' && !(Number(hours) > 0)) return { at: 'hours', line: 'Choose how many hours to carry on.' };
  if (invoicing === 'instalments' && !INSTALMENT_COUNTS.includes(Number(instalments))) return { at: 'instalments', line: 'Choose how many instalments to carry on.' };
  if (invoicing === 'deposit') {
    // A deposit picked as a share (20, 25, 30 or 50%) or, with Other, an amount (131) less than the whole.
    const amount = Number.isInteger(depositMinor) && depositMinor > 0;
    if (!amount && !(Number.isInteger(depositPercent) && depositPercent >= 1 && depositPercent <= 99)) return { at: 'deposit', line: 'Choose the deposit to carry on.' };
    const whole = unit === 'package' ? price : unit === 'hour' ? Math.round((Number(hours) || 0) * price) : (Number(sessions) || 0) * price;
    if (amount && whole > 0 && depositMinor >= whole) return { at: 'deposit', line: 'Make the deposit less than the whole package.' };
  }
  if (invoicing === 'monthly_advance' && unit === 'session' && !MONTH_COUNTS.includes(Number(sessionsAMonth))) return { at: 'month-count', line: 'Choose how many sessions a month to carry on.' };
  if (split != null && !(Number.isInteger(split) && split >= 1 && split <= 99)) return { at: 'split', line: 'Choose the organisation’s share to carry on.' };
  return null;
}

/**
 * A session's price by its length (NEXT.md 8 Dec 19:24 §4 h4): a session priced per session is pro rata to the
 * engagement's usual length by default, as 11:25's season contracts are ("£262.50 for 90 minutes" from £175 for 60);
 * a price set on the engagement for that length (149's length_prices, { "90": 25000 }) wins. A package, a monthly
 * price, or a length not known is the price of a session as it is.
 * @param {object} e the engagement row
 * @param {number|null} minutes the session's length
 * @returns {number} minor units
 */
export function sessionPriceFor(e, minutes) {
  const unit = Number(e?.price_minor);
  const m = Number(minutes);
  if (unitOfRow(e) === 'hour' && !(Number.isInteger(m) && m > 0)) return Math.round((unit * (Number(e?.default_minutes) || 60)) / 60);
  if (!Number.isInteger(m) || m <= 0) return unit;
  const set = e?.length_prices && typeof e.length_prices === 'object' ? Number(e.length_prices[String(m)]) : NaN;
  if (Number.isInteger(set) && set > 0) return set;
  // A block of hours (152): a session costs its hours at the rate (90 minutes at £200 an hour, £300).
  if (unitOfRow(e) === 'hour') return Math.round((unit * m) / 60);
  const usual = Number(e?.default_minutes) || 60;
  if (unitOfRow(e) !== 'session' || m === usual) return unit;
  return Math.round((unit * m) / usual);
}
/** A session's length in minutes from its start and end, or null. */
export function sessionMinutes(x) {
  const a = Date.parse(x?.starts_at);
  const b = Date.parse(x?.ends_at);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return null;
  return Math.round((b - a) / 60000);
}

const counted = (s) => Boolean(s) && (s.outcome === 'held' || s.outcome === 'no_show' || (s.outcome === 'late_cancel' && !s.waived));
const lineWord = (s) => (s.outcome === 'no_show' ? 'Coaching session (missed)' : s.outcome === 'late_cancel' ? 'Coaching session (cancelled late)' : 'Coaching session');
// A session of another length than the usual says so on its line, so the pro rata price reads right: " (90 minutes)".
const lengthWords = (e, x) => {
  const m = sessionMinutes(x);
  const usual = Number(e?.default_minutes) || 60;
  return m && m !== usual && unitOfRow(e) === 'session' ? ` (${m} minutes)` : '';
};
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthOf = (dayKey) => MONTHS[Number(String(dayKey).slice(5, 7)) - 1] || '';
const s = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------- what Stripe already billed (cycle 4, B12)
// An invoice brought in from Stripe (097's source 'stripe_history', scripts/import-stripe-history.mjs) has no session
// link: it bills a period. It covers every session held up to the last day it names: its issue day, or a line's
// period end when Stripe gave one (the import keeps it as the line's period_end). So a session inside a period already
// billed in Stripe is never drafted again. A void or draft one bills nothing.
const dayKey = (v) => (v ? String(v).slice(0, 10) : null);
const imported = (i) => Boolean(i) && i.source === 'stripe_history' && i.status !== 'void' && i.status !== 'draft';

/**
 * The imported Stripe invoices that bill this engagement's payer: the client's own; with an organisation funding it,
 * the organisation's and those of every client it funds (an organisation's Stripe customer may have been paired with
 * any one of them).
 */
export function stripeHistoryOf({ engagement, invoices = [], engagements = [] }) {
  const e = engagement;
  if (!e) return [];
  const org = e.organisation_id || null;
  const people = new Set(org ? (engagements || []).filter((x) => x && x.organisation_id === org && x.profile_id).map((x) => x.profile_id) : []);
  if (e.profile_id) people.add(e.profile_id);
  return (invoices || []).filter((i) => imported(i) && ((i.profile_id && people.has(i.profile_id)) || (org && i.organisation_id === org)));
}

/** The last day the imported Stripe invoices bill (a day key), or null when there are none. */
export function stripeCoveredTo(args) {
  let last = null;
  for (const i of stripeHistoryOf(args)) {
    for (const d of [dayKey(i.issued_on), ...(Array.isArray(i.lines) ? i.lines.map((l) => dayKey(l?.period_end)) : [])]) {
      if (d && (!last || d > last)) last = d;
    }
  }
  return last;
}

/**
 * What Stripe says the payer has settled, from the imported invoices: { amounts: [{ currency, minor }], since } with
 * `since` the first imported invoice's day, or null with nothing settled.
 */
export function stripePaid(args) {
  const by = new Map();
  let since = null;
  for (const i of stripeHistoryOf(args)) {
    const minor = Number(i.paid_minor) || 0;
    if (minor <= 0) continue;
    const c = i.currency || 'GBP';
    by.set(c, (by.get(c) || 0) + minor);
    const d = dayKey(i.issued_on);
    if (d && (!since || d < since)) since = d;
  }
  if (!by.size) return null;
  return { amounts: [...by.entries()].map(([currency, minor]) => ({ currency, minor })), since };
}

/**
 * B149 (NEXT.md 8 Dec 15:22 §3.3): the payer's settled invoices from the same months as the sessions the one-time offer
 * lists (the first offered session's month to "Invoiced from"'s), whether made in the portal or brought from Stripe, so
 * the coach can tell whether "no invoice linked to them" means unbilled or just unlinked. Newest first.
 * { invoices: [{ id, number, day, minor, currency, fromStripe }], amounts: [{ currency, minor }], since } or null.
 */
export function paidSameMonths({ engagement, offer, invoices = [], engagements = [] }) {
  const e = engagement;
  if (!e || !offer?.sessions?.length) return null;
  const from = offer.sessions.map((x) => x.day).sort()[0].slice(0, 7);
  const to = String(dayKey(e.invoiced_from) || offer.sessions.map((x) => x.day).sort().at(-1)).slice(0, 7);
  const org = e.organisation_id || null;
  const people = new Set(org ? (engagements || []).filter((x) => x && x.organisation_id === org && x.profile_id).map((x) => x.profile_id) : []);
  if (e.profile_id) people.add(e.profile_id);
  const list = (invoices || []).filter((i) => i && i.status === 'paid' && (Number(i.paid_minor) || 0) > 0
    && ((i.profile_id && people.has(i.profile_id)) || (org && i.organisation_id === org)))
    .map((i) => ({ id: i.id, number: shownInvoiceNumber(i), day: dayKey(i.issued_on) || dayKey(i.paid_at), minor: Number(i.paid_minor), currency: i.currency || 'GBP', fromStripe: imported(i) }))
    .filter((i) => i.day && i.day.slice(0, 7) >= from && i.day.slice(0, 7) <= to)
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
  if (!list.length) return null;
  const by = new Map();
  for (const i of list) by.set(i.currency, (by.get(i.currency) || 0) + i.minor);
  return { invoices: list, amounts: [...by.entries()].map(([currency, minor]) => ({ currency, minor })), since: list.at(-1).day };
}

/** "Samir has settled 8 invoices since February, £3,600 in all." (the year only outside today's). */
export function paidSameMonthsWords(paid, payer, today = '') {
  if (!paid) return null;
  const n = paid.invoices.length;
  const money = paid.amounts.map((a) => moneyText(a.minor, a.currency)).join(' and ');
  const month = `${monthOf(paid.since)}${paid.since.slice(0, 4) !== String(today || '').slice(0, 4) ? ` ${paid.since.slice(0, 4)}` : ''}`;
  return `${payer} has settled ${n === 1 ? '1 invoice' : `${n} invoices`} since ${month}, ${money}${n === 1 ? '' : ' in all'}.`;
}

/**
 * "Harbour Rowing has settled £9,000 since February, from Stripe." (the year only outside today's; "settled", as on
 * every other coach screen: NEXT.md 8 Dec 04:25 answer 12).
 */
export function stripePaidWords(paid, payer, today = '') {
  if (!paid) return null;
  const money = paid.amounts.map((a) => moneyText(a.minor, a.currency)).join(' and ');
  const month = paid.since ? `${monthOf(paid.since)}${paid.since.slice(0, 4) !== String(today || '').slice(0, 4) ? ` ${paid.since.slice(0, 4)}` : ''}` : '';
  return `${payer} has settled ${money}${month ? ` since ${month}` : ''}, from Stripe.`;
}

/**
 * The sessions of this engagement that count as used and aren't billed yet, oldest first. Billed means on a live
 * portal invoice (065's invoice_sources), or held inside a period an imported Stripe invoice covers (B12). From
 * "Invoiced from" on (105's invoiced_from; none set, every session), plus the earlier ones the coach ticked in the
 * one-time offer (earlier_invoiced). `zone` is the coach's: each session's day is read there.
 */
export function sessionsToBill({ engagement, sessions = [], sources = [], invoices = [], engagements = [], zone = 'Europe/London', share = null }) {
  const e = engagement;
  if (!e) return [];
  // 114: for one payer's share of a split (`share`, 'organisation' or 'client'), a session is taken when an invoice of
  // that share, or one of no share (the whole of it), already bills it.
  const taken = new Set((sources || []).filter((x) => x.session_id && !x.released_at && (!x.share || !share || x.share === share)).map((x) => x.session_id));
  const from = dayKey(e.invoiced_from);
  const earlier = new Set(Array.isArray(e.earlier_invoiced) ? e.earlier_invoiced : []);
  const covered = stripeCoveredTo({ engagement: e, invoices, engagements });
  const dayOf = (x) => dayIn(zone, new Date(x.starts_at));
  return (sessions || []).filter((x) => counted(x) && !taken.has(x.id)
    // A session booked under this engagement is its own whenever it was; one with no engagement is the client's coaching
    // from the day the engagement starts (an older one belonged to whatever came before).
    && (x.engagement_id ? x.engagement_id === e.id
      : x.profile_id && x.profile_id === e.profile_id && (x.kind || 'coaching') === 'coaching' && (!e.starts_on || String(x.starts_at) >= String(e.starts_on)))
    && (!covered || dayOf(x) > covered)
    && (!from || dayOf(x) >= from || earlier.has(x.id)))
    .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)));
}

/**
 * The one-time offer (B12): once invoicing is switched on, the sessions held before "Invoiced from" that no invoice
 * covers (a portal one or an imported Stripe one), none ticked, with what Stripe says the payer has settled. Null when
 * there's nothing to offer, the offer was answered (earlier_invoiced kept), or the engagement isn't invoiced by session.
 * { sessions: [{ id, day, outcome }], paid, payer }.
 */
export function earlierOffer({ engagement, sessions = [], sources = [], invoices = [], engagements = [], agreements = [], zone = 'Europe/London', payer = '' }) {
  const e = engagement;
  if (!e || !SESSION_WAYS.includes(e.invoicing) || e.status === 'ended' || isProBono(e)) return null;
  // A monthly price (131) bills months, never sessions: there are no sessions to offer (its months before "Invoiced
  // from" are left to Stripe or the coach's own invoices, as monthsToBill says).
  if (unitOfRow(e) !== 'session') return null;
  const from = dayKey(e.invoiced_from);
  if (!from || Array.isArray(e.earlier_invoiced)) return null;
  if ((e.profile_id && agreementBills(agreements, e.profile_id)) || sponsorBills(agreements, e)) return null;
  const list = sessionsToBill({ engagement: { ...e, invoiced_from: null, earlier_invoiced: null }, sessions, sources, invoices, engagements, zone })
    .map((x) => ({ id: x.id, day: dayIn(zone, new Date(x.starts_at)), outcome: x.outcome }))
    .filter((x) => x.day < from);
  if (!list.length) return null;
  return { sessions: list, paid: stripePaid({ engagement: e, invoices, engagements }), payer };
}

/** Whether a day of a client's is settled by an agreement (duringAgreement's onSchedule, kept here so neither file imports the other's). */
const settledByAgreement = (covered, profileId, day) => {
  const ranges = covered?.get?.(profileId);
  return Array.isArray(ranges) && ranges.some((r) => day >= (r.from || '') && (!r.to || day <= r.to));
};
/** Whether this client's coaching is invoiced by a signed agreement that's running (its own schedule wins). */
export const agreementBills = (agreements, profileId) => (agreements || []).some((a) => a.profile_id === profileId && a.status === 'signed' && a.kind !== 'sponsor');
/** Whether an organisation's signed sponsor agreement bills this engagement on its own schedule. */
const sponsorBills = (agreements, e) => Boolean(e.funding_agreement_id) && (agreements || []).some((a) => a.id === e.funding_agreement_id && a.status === 'signed');

// ---------------------------------------------------------------- day keys a month apart (calendar days, no zone)
const pad = (n) => String(n).padStart(2, '0');
/** The same day `n` months on ("2027-01-31" and 1: "2027-02-28"): a day key, read as a calendar day. */
export function addMonthsToDay(day, n) {
  const [y, m, d] = String(day).slice(0, 10).split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  const yy = Math.floor(t / 12);
  const mm = (t % 12) + 1;
  const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  return `${yy}-${pad(mm)}-${pad(Math.min(d, last))}`;
}
const monthKeyOf = (day) => String(day).slice(0, 7);
/** The rest's day until one is picked: the start when it's still to come, else a month from today. */
export const restDueDefault = (starts, today) => (starts && today && String(starts) > String(today) ? String(starts).slice(0, 10) : today ? addMonthsToDay(today, 1) : (starts || null));
const nextMonthKey = (m) => addMonthsToDay(`${m}-01`, 1).slice(0, 7);
/** A month's last day ("2026-02": "2026-02-28"). */
const lastDayOf = (m) => { const [y, mm] = m.split('-').map(Number); return `${m}-${pad(new Date(Date.UTC(y, mm, 0)).getUTCDate())}`; };
/**
 * The first month a monthly price (131) bills, as a month key, and whether a month is billed already outside the portal.
 * B12 holds for months as for sessions (cycle 6, h12): invoicing switched on later starts at "Invoiced from"'s month,
 * never the engagement's first (an ongoing client since February switched on in December is drafted from December), and
 * a month an imported Stripe invoice covers to its last day is never drafted again.
 */
export function monthsToBill({ engagement, invoices = [], engagements = [], today }) {
  const e = engagement;
  const start = String(e?.starts_on || today || '').slice(0, 10);
  const from = dayKey(e?.invoiced_from);
  const first = monthKeyOf(from && from > start ? from : start);
  const covered = stripeCoveredTo({ engagement: e, invoices, engagements });
  return { first, billedElsewhere: (m) => Boolean(covered) && covered >= lastDayOf(m) };
}

/**
 * B461 (cycle 35): the day an engagement's first instalment was invoiced (its issue day, else the day it was drafted, in
 * the coach's zone), or null while it isn't. The rest of the instalments follow it a month apart.
 */
export function firstInstalmentDay(invoices, e, zone = 'Europe/London') {
  const days = (invoices || []).filter((i) => i && i.engagement_id === e?.id && i.status !== 'void' && i.engagement_part === 'instalment:1')
    .map((i) => (i.issued_on ? String(i.issued_on).slice(0, 10) : i.created_at ? dayIn(zone, parseDbTimestamp(i.created_at)) : null))
    .filter(Boolean).sort();
  return days[0] || null;
}

/**
 * Whether an invoice still counts as invoiced (B516, B531): every one that isn't void, and a void let go ("Let them go",
 * waived_at, cycle 5), which stays invoiced so its part is never drafted again. One voided with "Invoice them again later"
 * doesn't. The page (partsBilled) and the server (coach-billing's _engagementSources) both ask this one rule.
 */
export const stillInvoiced = (i) => Boolean(i) && (i.status !== 'void' || Boolean(i.waived_at));

/** The parts of an engagement invoiced already (114): part → the set of payers ('organisation', 'client') billed for it. */
function partsBilled(invoices, e) {
  const out = new Map();
  for (const i of invoices || []) {
    // A void let go (waived_at, cycle 5) stays invoiced, so its part is never drafted again; one voided to invoice again is.
    if (!i || i.engagement_id !== e.id || !stillInvoiced(i)) continue;
    // An older package invoice (101) has no part: it is the package.
    const part = i.engagement_part || (e.invoicing === 'up_front' ? 'package' : null);
    if (!part) continue;
    if (!out.has(part)) out.set(part, new Set());
    out.get(part).add(i.settles_to || (i.organisation_id && !i.profile_id ? 'organisation' : 'client'));
  }
  return out;
}

/** Equal parts of a total in minor units, the first carrying what doesn't divide (agreements rule 27's way). */
export function equalParts(total, n) {
  const each = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => (i === 0 ? total - each * (n - 1) : each));
}

/**
 * Splits a draft between the organisation and the client (114's split_percent): two drafts, each line's amount shared
 * (the organisation's rounded, the client's the rest), so the two always add up to the whole. Each line says its share:
 * "Coaching session, Tue 8 Dec 2026 (50% of £150)".
 */
export function splitDraft(d, pct, { orgName = '' } = {}) {
  return [['organisation', pct], ['client', 100 - pct]].map(([share, p]) => {
    const lines = d.lines.map((l) => {
      const whole = l.quantity * l.unitMinor;
      const orgPart = Math.round((whole * pct) / 100);
      return { description: `${l.description} (${p}% of ${moneyText(whole, d.currency)})`, quantity: 1, unitMinor: share === 'organisation' ? orgPart : whole - orgPart };
    });
    const toOrg = share === 'organisation';
    return {
      ...d, key: `${d.key}:${share}`, share, sharePercent: p, lines, totalMinor: lines.reduce((t, l) => t + l.unitMinor, 0),
      payer: toOrg ? 'organisation' : 'client', organisationId: toOrg ? d.splitOrgId : null,
      whatFor: toOrg ? `${d.whatFor} (${orgName ? `${possessive(orgName)} ` : ''}${p}% share)` : `${d.whatFor} (your ${p}% share)`,
    };
  });
}

/**
 * Every invoice drafted from one engagement and waiting for the coach: a list of
 * { key, invoicing, part, engagementId, profileId, organisationId, payer, share, sharePercent, currency, unitMinor,
 *   lines, whatFor, sessionIds, totalMinor, day, month, over, later }.
 * `lines` are New invoice's shape ({ description, quantity, unitMinor }), ready for the server's one-off invoice. `part`
 * names a part that bills no session (package, deposit, rest, instalment:n, month:YYYY-MM), so each is invoiced once;
 * `day` is the day it's for, and `later` is true while that day is still to come (the rest, a later instalment): shown on
 * the client's page, in Needs you once its day comes. `today` is the coach's day key and `zone` their zone (each
 * session's day is read there). `orgName`: the funding organisation's name, for a split's words. `covered`:
 * scheduledProfiles' map (with the engagements, for their exclusions), so no session an agreement settles is billed twice.
 */
export function engagementDrafts(input) {
  // Cycle 38 (REPORT cycle 37 For Claude 1b): once the client's own signed agreement runs, it bills their coaching; the
  // sessions held before its start that no invoice has yet are still drafted, at the price they were held at.
  const mine = input.engagement;
  if (mine?.profile_id && agreementBills(input.agreements, mine.profile_id) && !sponsorBills(input.agreements || [], mine)) return heldBeforeDrafts(input);
  // C27-ELENA (cycle 29): a session an agreement settles (scheduledProfiles' `covered`: a team agreement naming the client,
  // up to the day they left it, or from the day they joined it) is never billed by the engagement too, so an organisation
  // pays for each session once, whichever side of a mid-month change it falls.
  const covered = input.covered;
  const pid = input.engagement?.profile_id;
  const zoneOf = input.zone || 'Europe/London';
  const args = covered && pid ? { ...input, sessions: (input.sessions || []).filter((x) => x.profile_id !== pid || !settledByAgreement(covered, pid, dayIn(zoneOf, new Date(x.starts_at)))) } : input;
  // The extras are billed at their own price, so the package's own way never bills them as its sessions too.
  const extras = new Set(extraSessions(args).map((x) => x.id));
  const own = extras.size ? { ...args, sessions: (args.sessions || []).filter((x) => !extras.has(x.id)) } : args;
  return againKeys([...packageDrafts(own), ...extraDrafts(args)], input);
}

/**
 * Cycle 38 (REPORT cycle 37 For Claude 1b; 202): the drafts for sessions held before the client's own signed agreement
 * starts (the earliest day `covered` gives it), none yet on an invoice, drafted as the engagement drafted them then: at
 * the price kept when it followed the agreement (202's held_before), else its own price while it doesn't follow one.
 * Only sessions: a package, an instalment or a month is the agreement's. Sessions inside the agreement stay its own.
 * An engagement that follows an agreement with no price kept (signed before 202) drafts nothing, as before.
 */
function heldBeforeDrafts(input) {
  const e = input.engagement;
  const ranges = input.covered?.get?.(e.profile_id);
  const before = (Array.isArray(ranges) ? ranges : []).map((r) => r?.from).filter(Boolean).sort()[0];
  if (!before) return [];
  const kept = e.held_before && typeof e.held_before === 'object' && !Array.isArray(e.held_before) ? e.held_before : null;
  const held = kept ? { ...e, ...kept } : e.follows_version_id ? null : e;
  if (!held) return [];
  const zone = input.zone || 'Europe/London';
  const sessions = (input.sessions || []).filter((x) => x.profile_id === e.profile_id && x.starts_at && dayIn(zone, new Date(x.starts_at)) < before);
  if (!sessions.length) return [];
  return engagementDrafts({ ...input, engagement: { ...held, follows_version_id: null, held_before: null }, agreements: [], sessions })
    .filter((d) => d.sessionIds?.length);
}

/**
 * B516 (cycle 38; NEXT.md 10 Dec 22:22 answer 2): a void with "Invoice them again later" puts its sessions back in Needs
 * you, as Stripe returns a voided invoice's items to pending. The first send marked the draft's key done
 * (needs_you_done), so a redraft of the same sessions, or of the same part (a package, an instalment, a month), is keyed
 * by what it was released from: the newest released source's invoice (or the newest voided invoice of that part, never
 * one let go, whose waived_at keeps it invoiced). A draft never voided keeps its key.
 */
export function againKeys(drafts, { sources = [], invoices = [] } = {}) {
  const stamp = (r) => String(r?.released_at || r?.voided_at || r?.updated_at || '');
  const newest = (rows) => rows.slice().sort((a, b) => stamp(b).localeCompare(stamp(a)) || String(b.invoice_id || b.id).localeCompare(String(a.invoice_id || a.id)))[0] || null;
  return (drafts || []).map((d) => {
    let from = null;
    if (d.sessionIds?.length) {
      const ids = new Set(d.sessionIds);
      const freed = (sources || []).filter((x) => x.session_id && x.released_at && ids.has(x.session_id) && (!x.share || !d.share || x.share === d.share));
      from = newest(freed)?.invoice_id || null;
    } else if (d.part) {
      const voided = (invoices || []).filter((i) => i && i.engagement_id === d.engagementId && i.status === 'void' && !i.waived_at && i.engagement_part === d.part
        && (!d.share || (i.settles_to || (i.organisation_id && !i.profile_id ? 'organisation' : 'client')) === d.share));
      from = newest(voided)?.id || null;
    }
    return from ? { ...d, key: `${d.key}:again:${from}` } : d;
  });
}

/**
 * Package plus extras (152, cycle 23; NEXT.md 8 Dec 14:22 §4): a set number of sessions whose client books extra
 * sessions as they go, each at the engagement's extra price (`extra_price_minor`), invoiced after it's held: the
 * sessions held beyond the package's count, oldest first, each its own draft once it's held and not yet on an invoice.
 * Billed by the package's own way otherwise (up front, instalments, a deposit, monthly), so the package is never billed
 * twice. A split's extras are drafted to each payer, as every other draft is.
 */
export function extraSessions({ engagement, sessions = [], sources = [], invoices = [], engagements = [], zone = 'Europe/London' }) {
  const e = engagement;
  if (!e || !(Number(e.extra_price_minor) > 0) || isProBono(e)) return [];
  // B462: for a split, a session is taken once both payers' shares are on invoices (or one with no share, the whole).
  const live = (sources || []).filter((x) => x.session_id && !x.released_at);
  const split = splitPercentOf(e);
  const taken = new Set(split
    ? live.filter((x) => !x.share || ['organisation', 'client'].every((sh) => live.some((y) => y.session_id === x.session_id && y.share === sh))).map((x) => x.session_id)
    : live.map((x) => x.session_id));
  // A fixed period with a number of sessions a month (cycle 25; NEXT.md 9 Dec 08:22 answer 2): an extra is a session
  // beyond that month's number, month by month in the coach's zone.
  const perMonth = Number(e.sessions_a_month);
  if (e.kind === 'fixed_period') {
    if (!Number.isInteger(perMonth) || perMonth < 1) return [];
    const all = sessionsToBill({ engagement: { ...e, invoiced_from: null }, sessions, sources: [], invoices, engagements, zone });
    const seen = new Map();
    return all.filter((x) => {
      const m = dayIn(zone, new Date(x.starts_at)).slice(0, 7);
      seen.set(m, (seen.get(m) || 0) + 1);
      return seen.get(m) > perMonth;
    }).filter((x) => !taken.has(x.id));
  }
  const total = Number(e?.sessions_total);
  if (!Number.isInteger(total) || total < 1) return [];
  const all = sessionsToBill({ engagement: { ...e, invoiced_from: null }, sessions, sources: [], invoices, engagements, zone });
  return all.slice(total).filter((x) => !taken.has(x.id));
}
function extraDrafts({ engagement, sessions = [], sources = [], invoices = [], agreements = [], engagements = [], today, zone = 'Europe/London', clientName = '', orgName = '' }) {
  const e = engagement;
  if (!e || !e.invoicing || e.status === 'ended' || !(Number(e.extra_price_minor) > 0)) return [];
  if ((e.profile_id && agreementBills(agreements, e.profile_id)) || sponsorBills(agreements, e)) return [];
  const price = Number(e.extra_price_minor);
  const currency = e.currency || 'GBP';
  // B462 (cycle 35): a split's extras are drafted to each payer at its share, as every other draft is ("(60% of £150)").
  const split = splitPercentOf(e);
  const toOrg = Boolean(e.organisation_id) && !split;
  const who = (toOrg || split) && String(clientName || '').trim() ? `${String(clientName).trim()}: ` : '';
  const claimed = (id, share) => (sources || []).some((y) => y.session_id === id && !y.released_at && y.share === share);
  return extraSessions({ engagement: e, sessions, sources, invoices, engagements, zone }).flatMap((x) => {
    const day = dayIn(zone, new Date(x.starts_at));
    const when = dayKeyWords(day, { year: true, today });
    const d = { invoicing: 'per_session', part: null, engagementId: e.id, profileId: e.profile_id || null, organisationId: toOrg ? e.organisation_id : null,
      payer: toOrg ? 'organisation' : 'client', share: null, currency, unitMinor: price, splitOrgId: split ? e.organisation_id : null, later: false, extra: true,
      key: `eng:${e.id}:extra:${x.id}`, lines: [{ description: `${who}Extra coaching session, ${when}`, quantity: 1, unitMinor: price }],
      whatFor: `your extra coaching session on ${when}`, sessionIds: [x.id], totalMinor: price, day, month: null, over: true };
    return split ? splitDraft(d, split, { orgName }).filter((y) => !claimed(x.id, y.share)) : [d];
  });
}

/** B462: the organisation's share of a split engagement (114's split_percent, 1 to 99), or null when one payer pays all. */
export const splitPercentOf = (e) => {
  const pct = Number(e?.split_percent);
  return e?.organisation_id && Number.isInteger(pct) && pct >= 1 && pct <= 99 ? pct : null;
};

function packageDrafts({ engagement, sessions = [], sources = [], invoices = [], agreements = [], engagements = [], today, zone = 'Europe/London', clientName = '', orgName = '' }) {
  const e = engagement;
  if (!e || !e.invoicing || e.status === 'ended' || isProBono(e)) return [];
  const unit = Number(e.price_minor);
  if (!Number.isInteger(unit) || unit <= 0) return [];
  if ((e.profile_id && agreementBills(agreements, e.profile_id)) || sponsorBills(agreements, e)) return [];
  // B492 (cycle 37; 200): an engagement updated from a signed package is billed by that agreement's schedule, so its
  // package (up front, a deposit, instalments) is never drafted by the engagement too, even once the agreement has ended.
  if (e.follows_version_id && PACKAGE_WAYS.includes(e.invoicing)) return [];
  const currency = e.currency || 'GBP';
  const pct = Number(e.split_percent);
  const split = e.organisation_id && Number.isInteger(pct) && pct >= 1 && pct <= 99 ? pct : null;
  const toOrg = !split && (e.invoicing === 'organisation' || Boolean(e.organisation_id));
  if (toOrg && !e.organisation_id) return [];
  if (split && e.invoicing === 'organisation') return [];
  const base = { invoicing: e.invoicing, part: null, engagementId: e.id, profileId: e.profile_id || null, organisationId: toOrg ? e.organisation_id || null : null,
    payer: toOrg ? 'organisation' : 'client', share: null, currency, unitMinor: unit, splitOrgId: split ? e.organisation_id : null, later: false };
  const dayOf = (x) => dayIn(zone, new Date(x.starts_at));
  // Cycle 3, B13: billed to an organisation, each line still names who was coached ("Elena Vasquez: Coaching session,
  // Mon 2 Nov 2026"), as a consultancy's invoice to a company names the person each line was for. A split's lines too.
  const who = (toOrg || split) && String(clientName || '').trim() ? `${String(clientName).trim()}: ` : '';
  const todayKey = String(today || '');
  const billed = partsBilled(invoices, e);
  // A sessionless part: a split's two drafts less any share invoiced already; otherwise the draft unless it's invoiced.
  const shared = (d) => {
    const done = billed.get(d.part) || new Set();
    if (!split) return done.size ? [] : [d];
    return splitDraft(d, split, { orgName }).filter((x) => !done.has(x.share));
  };
  // Sessions as they're held: for a split, each payer's share drafted from the sessions not yet on that payer's invoice.
  const bySessions = (build) => {
    if (!split) return build(sessionsToBill({ engagement: e, sessions, sources, invoices, engagements, zone }));
    return ['organisation', 'client'].flatMap((share) => build(sessionsToBill({ engagement: e, sessions, sources, invoices, engagements, zone, share }))
      .flatMap((d) => splitDraft(d, split, { orgName }).filter((x) => x.share === share)));
  };

  const per = unitOfRow(e);
  if (PACKAGE_WAYS.includes(e.invoicing)) {
    // A fixed period at its package price (131): the package is the price itself, one line, named for its dates.
    const pkg = per === 'package';
    // A block of hours (152): its hours at the hourly rate, one line ("10 hours of coaching").
    const byHour = per === 'hour';
    const n = pkg ? 1 : byHour ? hoursOf(e) : Number(e.sessions_total);
    if (byHour ? !(n > 0) : (!Number.isInteger(n) || n < 1)) return [];
    const period = e.kind === 'workshop'
      ? `workshop${e.starts_on ? ` on ${dayKeyWords(String(e.starts_on).slice(0, 10), { year: true, today })}` : ''}`
      : e.kind === 'hours' && hoursOf(e) ? s(hoursOf(e), 'hour of coaching', 'hours of coaching')
        : e.starts_on && e.ends_on
          ? `coaching from ${dayKeyWords(String(e.starts_on).slice(0, 10), { year: true, today })} to ${dayKeyWords(String(e.ends_on).slice(0, 10), { year: true, today })}`
          : 'coaching package';
    const words = pkg ? (e.kind === 'sessions' && Number(e.sessions_total) > 0 ? s(Number(e.sessions_total), 'coaching session', 'coaching sessions') : period) : byHour ? s(n, 'hour of coaching', 'hours of coaching') : s(n, 'coaching session', 'coaching sessions');
    const named = `${who}${e.name ? `${e.name}: ${words}` : pkg ? capital(words) : words}`;
    const total = Math.round(n * unit);
    const start = String(e.starts_on || todayKey).slice(0, 10);
    const part = (key, line, whatFor, minor, day) => ({ ...base, key: `eng:${e.id}:${key}`, part: key, lines: [line], whatFor, sessionIds: [], totalMinor: minor,
      day, month: null, over: true, later: Boolean(day && todayKey && day > todayKey) });
    if (e.invoicing === 'up_front') {
      return shared(part('package', { description: named, quantity: n, unitMinor: unit }, words, total, e.starts_on || todayKey)).map((d) => ({ ...d, later: false }));
    }
    if (e.invoicing === 'deposit') {
      // A deposit picked as an amount ("Other", 131), else its share (20, 25, 30 or 50%).
      const fixed = Number(e.deposit_minor);
      const dp = Number(e.deposit_percent);
      const byAmount = Number.isInteger(fixed) && fixed > 0 && fixed < total;
      const dep = depositOfRow(e, total);
      if (dep == null) return [];
      const restDay = String(e.rest_due_on || start).slice(0, 10);
      return [
        ...shared(part('deposit', { description: byAmount ? `${named}: deposit of ${moneyText(dep, currency)}, of ${moneyText(total, currency)}` : `${named}: deposit, ${dp}% of ${moneyText(total, currency)}`, quantity: 1, unitMinor: dep }, `the deposit for your ${words}`, dep, start > todayKey ? todayKey : start)),
        ...shared(part('rest', { description: `${named}: the rest, after the deposit`, quantity: 1, unitMinor: total - dep }, `the rest for your ${words}`, total - dep, restDay)),
      ];
    }
    // In instalments, one a month from the start: the next one not invoiced shows (so the client's page lists what's
    // next, never a year of rows), in Needs you once its day comes.
    const count = Number(e.instalments);
    if (!INSTALMENT_COUNTS.includes(count)) return [];
    const amounts = equalParts(total, count);
    // B461 (cycle 35; NEXT.md 10 Dec 12:22 e): the first payment, then one a month from it, as the agreement says ("the
    // first at signing, then one a month") and Stripe's payment schedule runs. The first is drafted today while the start
    // is still to come (a workshop three months out); once it's invoiced the rest follow its day, never the start's.
    const first = firstInstalmentDay(invoices, e, zone);
    const anchor = first && first < start ? first : start > todayKey && todayKey ? todayKey : start;
    for (let k = 1; k <= count; k += 1) {
      const key = `instalment:${k}`;
      const day = addMonthsToDay(anchor, k - 1);
      const next = shared(part(key, { description: `${named}: instalment ${k} of ${count}`, quantity: 1, unitMinor: amounts[k - 1] }, `instalment ${k} of ${count} for your ${words}`, amounts[k - 1], day));
      if (next.length) return next;
    }
    return [];
  }

  if (e.invoicing === 'monthly_advance') {
    // Each month in advance (Stripe Billing's subscription invoice at the start of each period): every month from the
    // start's to this one not yet invoiced; a set number of sessions stops once all are invoiced, a fixed period at its end.
    // A monthly price (ongoing, 131): each month is that price, one line; else that month's sessions at a session's price.
    const monthly = per === 'month';
    const perMonth = monthly ? 1 : Number(e.sessions_a_month);
    if (!MONTH_COUNTS.includes(perMonth)) return [];
    const start = String(e.starts_on || todayKey).slice(0, 10);
    const until = monthKeyOf(start > todayKey ? start : (e.ends_on && String(e.ends_on) < todayKey ? e.ends_on : todayKey));
    const cap = e.kind === 'sessions' && Number(e.sessions_total) > 0 ? Number(e.sessions_total) : null;
    const months = monthsToBill({ engagement: e, invoices, engagements, today: todayKey });
    const out = [];
    let used = 0;
    for (let m = monthKeyOf(start), guard = 0; m <= until && guard < 60; m = nextMonthKey(m), guard += 1) {
      const n = cap == null ? perMonth : Math.min(perMonth, cap - used);
      if (n <= 0) break;
      used += n;
      // Before "Invoiced from"'s month, or billed in Stripe already: counted towards a set number, never drafted.
      if (m < months.first || months.billedElsewhere(m)) continue;
      const month = monthOf(`${m}-01`);
      const day = m === monthKeyOf(start) ? start : `${m}-01`;
      out.push(...shared({ ...base, key: `eng:${e.id}:month:${m}`, part: `month:${m}`, lines: [{ description: `${who}Coaching in ${month}, in advance`, quantity: n, unitMinor: unit }],
        whatFor: `${month}’s coaching, in advance`, sessionIds: [], totalMinor: n * unit, day: day > todayKey ? todayKey : day, month: null, advance: m, over: true, perMonth: monthly }));
    }
    return out;
  }

  if (e.invoicing === 'per_session') {
    return bySessions((list) => list.map((x) => {
      const day = dayOf(x);
      const when = dayKeyWords(day, { year: true, today });
      const price = sessionPriceFor(e, sessionMinutes(x));
      return { ...base, key: `eng:${e.id}:${x.id}`, lines: [{ description: `${who}${lineWord(x)}, ${when}${lengthWords(e, x)}`, quantity: 1, unitMinor: price }],
        whatFor: `your coaching session on ${when}`, sessionIds: [x.id], totalMinor: price, day, month: null, over: true };
    }));
  }
  // Ongoing at a monthly price (131), in arrears or to the organisation: each month's price for the month, whatever was
  // held. Every month from the start's to this one shows; each is for the 1st of the next month (later until then: on
  // the client's page, in Needs you once the month is over). A fixed end stops it.
  if (per === 'month') {
    const start = String(e.starts_on || todayKey).slice(0, 10);
    // Coaching that starts later still shows its first month, for the 1st of the month after (later until then).
    const upTo = monthKeyOf(e.ends_on && String(e.ends_on) < todayKey ? String(e.ends_on) : todayKey);
    const last = upTo < monthKeyOf(start) ? monthKeyOf(start) : upTo;
    const months = monthsToBill({ engagement: e, invoices, engagements, today: todayKey });
    const out = [];
    for (let m = monthKeyOf(start), guard = 0; m <= last && guard < 60; m = nextMonthKey(m), guard += 1) {
      if (m < months.first || months.billedElsewhere(m)) continue;
      const month = monthOf(`${m}-01`);
      const day = `${nextMonthKey(m)}-01`;
      out.push(...shared({ ...base, key: `eng:${e.id}:month:${m}`, part: `month:${m}`, lines: [{ description: `${who}Coaching in ${month}`, quantity: 1, unitMinor: unit }],
        whatFor: `${month}’s coaching`, sessionIds: [], totalMinor: unit, day, month: null, over: day <= todayKey, later: day > todayKey, perMonth: true }));
    }
    return out;
  }
  // Monthly (in arrears), and billed to the organisation: the month's held sessions on one invoice, each its own line
  // (one line of all of them past New invoice's 20 lines).
  return bySessions((list) => {
    const byMonth = new Map();
    for (const x of list) {
      const m = dayOf(x).slice(0, 7);
      if (!byMonth.has(m)) byMonth.set(m, []);
      byMonth.get(m).push(x);
    }
    return [...byMonth.entries()].map(([m, xs]) => {
      const prices = xs.map((x) => sessionPriceFor(e, sessionMinutes(x)));
      const same = prices.every((p) => p === prices[0]);
      const lines = xs.length <= 20 || !same
        ? xs.map((x, i) => ({ description: `${who}${lineWord(x)}, ${dayKeyWords(dayOf(x), { year: true, today })}${lengthWords(e, x)}`, quantity: 1, unitMinor: prices[i] }))
        : [{ description: `${who}${s(xs.length, 'coaching session', 'coaching sessions')} in ${monthOf(`${m}-01`)}`, quantity: xs.length, unitMinor: prices[0] }];
      return { ...base, key: `eng:${e.id}:${m}`, lines, whatFor: `${monthOf(`${m}-01`)}’s coaching`, sessionIds: xs.map((x) => x.id),
        totalMinor: prices.reduce((t, p) => t + p, 0), day: dayOf(xs.at(-1)), month: m, over: m < todayKey.slice(0, 7) };
    });
  });
}

/**
 * Who a draft is drafted for (cycle 3, B13): the payer, as Stripe and Xero name the customer. Billed to an organisation,
 * the organisation's name ("Invoice ready for Harbour Rowing"); otherwise the client's.
 */
export function draftPayerName(d, { clientName = '', organisations = [] } = {}) {
  if (d?.payer === 'organisation') {
    const org = (organisations || []).find((o) => o.id === d.organisationId || o.id === d.splitOrgId);
    if (org?.name) return org.name;
  }
  return clientName;
}

const capital = (t) => (t ? `${t[0].toUpperCase()}${t.slice(1)}` : t);
// What a sessionless part bills, in a row's words (the email's "your" left out): "Deposit for 10 coaching sessions".
const PART_WORDS = {
  deposit: (d, n) => `Deposit for ${n}`,
  rest: (d, n) => `The rest for ${n}`,
};
/**
 * Needs you's title and line for a draft: "Invoice ready for Ellis", "2 coaching sessions in December, £300". A part
 * for a day still to come says the day ("The rest for 10 coaching sessions, £1,050, to send Tue 12 Jan"); a split's share
 * follows its amount ("…, £75, Harbour Rowing’s 50%"). `name`: the payer's name; `today` the coach's day key.
 */
export function draftWords(d, name, { today = null } = {}) {
  const total = moneyText(d.totalMinor, d.currency);
  const n = d.sessionIds.length;
  const title = `Invoice ready for ${name}`;
  const share = d.share ? `, ${possessive(d.share === 'organisation' ? name : String(name || '').split(' ')[0])} ${d.sharePercent}%` : '';
  // B493 (cycle 36): the day still to come reads "to send Sat 9 Jan 2027", so the row says "for" once ("Instalment 2 of 3
  // for workshop on …, £1,500, to send Sat 9 Jan 2027", never "…, for Sat 9 Jan 2027").
  const later = d.later && d.day ? `, to send ${dayKeyWords(d.day, { year: true, today: today || null })}` : '';
  const pkg = (w) => w.replace(/^.*?(\d+ coaching sessions?)$/, '$1');
  if (d.part === 'package' || (!n && !d.part)) return { title, line: `${capital(pkg(d.whatFor.replace(/ \(.*% share\)$/, '')))} up front, ${total}${share}` };
  if (d.part === 'deposit' || d.part === 'rest') {
    const words = (d.whatFor.match(/(\d+ coaching sessions?)/) || [])[1] || 'the package';
    return { title, line: `${PART_WORDS[d.part](d, words)}, ${total}${share}${later}` };
  }
  if (d.part && d.part.startsWith('instalment:')) {
    const m = d.whatFor.match(/^instalment (\d+) of (\d+) for your (.+?)( \(.*% share\))?$/);
    return { title, line: `${m ? `Instalment ${m[1]} of ${m[2]} for ${m[3]}` : capital(d.whatFor)}, ${total}${share}${later}` };
  }
  if (d.part && d.part.startsWith('month:') && d.perMonth) return { title, line: `${capital(d.whatFor.replace(/ \(.*% share\)$/, ''))}, ${total}${share}${later}` };
  if (d.part && d.part.startsWith('month:')) return { title, line: `${capital(d.whatFor.replace(/ \(.*% share\)$/, ''))}, ${s(d.lines[0].quantity, 'session', 'sessions')}, ${total}${share}` };
  if (d.month) return { title, line: `${s(n, 'coaching session', 'coaching sessions')} in ${monthOf(`${d.month}-01`)}${d.over ? '' : ' so far'}, ${total}${share}` };
  return { title, line: `${d.lines[0].description.replace(/ \(\d+% of [^)]*\)$/, '')}, ${total}${share}` };
}

/** The server's one-off ask for a draft (New invoice's shape, with the engagement and its sessions so each is billed once). */
export function oneOffAsk(d, { due = 'in_14', send = false } = {}) {
  return {
    whatFor: d.whatFor, currency: d.currency, due, send,
    lines: d.lines.map((l) => ({ description: l.description, quantity: l.quantity, unitMinor: l.unitMinor })),
    profileId: d.profileId, organisationId: d.organisationId, engagementId: d.engagementId, sessionIds: d.sessionIds,
    // 114: the part a sessionless draft bills, and a split's payer, so each is invoiced once for each payer.
    ...(d.part ? { part: d.part } : {}), ...(d.share ? { share: d.share } : {}),
  };
}

// ---------------------------------------------------------------- the price as the client books (B124; migration 140)
/**
 * The line on the booking's confirm step for a client charged per booking (NEXT.md 8 Dec 11:22, B124; Calendly shows
 * the price when it takes payment): "£175 for 60 minutes, invoiced after the session." `price` is 140's answer
 * ({ minor, currency }: my_booking_state's or a link's 'book'), only there for an engagement invoiced per session to the
 * client themselves; null for packages, monthly, retainers and organisation-funded clients, so nothing shows. The
 * drafted invoice is pro rata to the engagement's usual length (sessionPriceFor), so `price.minutes` (the usual length) and
 * `price.lengths` (149's length_prices) let every length read the same sum; without them, the price as it is.
 */
export function bookingPriceLine(price, minutes) {
  const m = Number(minutes);
  const base = Number(price?.minor);
  if (!price || !Number.isInteger(base) || base <= 0 || !price.currency || !Number.isInteger(m) || m <= 0) return null;
  // Pro rata to the usual length (19:24 §4 h4), a price set for that length winning: the same sum the invoice drafts.
  const minor = sessionPriceFor({ price_minor: base, price_per: 'session', default_minutes: price.minutes, length_prices: price.lengths }, price.minutes ? m : null);
  return `${moneyText(minor, price.currency)} for ${m} minutes, invoiced after the session.`;
}
