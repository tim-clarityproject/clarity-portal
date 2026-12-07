// Refund and Void, told (NEXT.md 19:25 item 1, 7 Dec 2026; Stripe Invoicing is the benchmark). One place for the words
// and rules the coach's pages, the server (api/_routes/coach-billing.js) and the tests share, with no imports beyond the
// money words, so the server reads the same rule:
//   - why a refund is made, picked (never typed): Session not held, Duplicate, Requested by the client, Other; kept on
//     the portal's credit note in the coach's words and given to Stripe as the closest of its own reasons;
//   - whether an invoice is refunded in part or in full (B1: never "Refunded in full" for a part refund), its title;
//   - the rows a refunded invoice shows ("Refunded £150, Mon 7 Dec" with its CLARITY-CN- number);
//   - who is told: whoever the invoice went to (the client, or the organisation's billing contact when it pays).
import { moneyText } from '../agreements/currency.js';

/** Why it goes back, picked on the refund check (optional). */
export const REFUND_REASONS = Object.freeze([
  { value: 'not_held', label: 'Session not held' },
  { value: 'duplicate', label: 'Duplicate' },
  { value: 'requested', label: 'Requested by the client' },
  { value: 'other', label: 'Other' },
]);
const CODES = new Set(REFUND_REASONS.map((r) => r.value));

/** A reason code the server accepts, or null. */
export const reasonCode = (v) => (typeof v === 'string' && CODES.has(v) ? v : null);

/** The coach's words for a reason ("Session not held"), kept on the credit note and its PDF; null for none. */
export const reasonWords = (code) => REFUND_REASONS.find((r) => r.value === code)?.label || null;

/**
 * Stripe's credit note reasons are duplicate, fraudulent, order_change and product_unsatisfactory: a duplicate is
 * Stripe's own; a session not held and one the client asked for are an order change (the coaching bought changed);
 * Other gives Stripe no reason. The portal's own words ride in the memo either way.
 */
export function stripeCreditReason(code) {
  if (code === 'duplicate') return 'duplicate';
  if (code === 'not_held' || code === 'requested') return 'order_change';
  return null;
}

/** Stripe's refund reasons are duplicate, fraudulent and requested_by_customer: the closest, or none. */
export function stripeRefundReason(code) {
  if (code === 'duplicate') return 'duplicate';
  if (code === 'requested') return 'requested_by_customer';
  return null;
}

/** What the client reads about why (the email): one sentence, or null. */
export function reasonForClient(code) {
  if (code === 'not_held') return 'It’s for a session that wasn’t held.';
  if (code === 'duplicate') return 'It’s for a payment made twice.';
  if (code === 'requested') return 'It’s the refund you asked for.';
  return null;
}

/** An invoice's credit notes, oldest first. */
export const notesOf = (invoice, creditNotes = []) => (creditNotes || [])
  .filter((c) => c && invoice && c.invoice_id === invoice.id)
  .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));

/**
 * How much of a settled invoice has gone back (refunds and credits alike, each with its credit note), and whether that
 * is none, part or all of what was settled. B1: a part refund is never "in full".
 */
export function refundState(invoice, creditNotes = []) {
  const back = notesOf(invoice, creditNotes).reduce((n, c) => n + (Number(c.amount_minor) || 0), 0);
  const settled = Number(invoice?.paid_minor) || (invoice?.status === 'paid' ? Number(invoice?.total_minor) || 0 : 0);
  const state = back <= 0 ? 'none' : settled > 0 && back >= settled ? 'full' : 'part';
  return { back, settled, left: Math.max(0, settled - back), state };
}

/** The invoice page's title: voided, refunded, part refunded, settled or sent. */
export function invoiceTitle(invoice, creditNotes = []) {
  if (!invoice) return 'Invoice';
  if (invoice.status === 'void' || invoice.voided_at) return 'Invoice voided';
  const { state } = refundState(invoice, creditNotes);
  if (state === 'full') return 'Invoice refunded';
  if (state === 'part') return 'Invoice part refunded';
  return invoice.status === 'paid' ? 'Invoice settled' : 'Invoice sent';
}

/**
 * One row per credit note on the invoice page: "Refunded £150, Mon 7 Dec" (a credit kept: "Credited"), its number and
 * id for Download. `dayOf(created_at)` gives the day's words on the coach's own clock (the page passes it).
 */
export function creditNoteRows(invoice, creditNotes = [], dayOf = () => '') {
  return notesOf(invoice, creditNotes).filter((c) => c.number).map((c) => {
    const money = moneyText(Number(c.amount_minor) || 0, c.currency || invoice?.currency || 'GBP');
    const day = c.created_at ? dayOf(c.created_at) : '';
    return { id: c.id, number: c.number, words: `${c.kind === 'credit' && !/bank/i.test(String(c.reason || '')) ? 'Credited' : 'Refunded'} ${money}${day ? `, ${day}` : ''}`, reason: c.reason || null };
  });
}

/**
 * Who is told about a refund or a void: whoever the invoice went to. An organisation's invoice goes to its billing
 * contact (the invoice's payer email, set from orgBillTo when it was made); a client's to the invoice's email, else the
 * client's own. `name` is the reader's (the greeting's first name), `coachee` whose coaching it was for an organisation.
 */
export function tellRecipient({ invoice, client = null } = {}) {
  if (!invoice) return { to: null, name: '', toOrganisation: false, coachee: null };
  const toOrganisation = invoice.settles_to === 'organisation' || (Boolean(invoice.organisation_id) && !invoice.profile_id);
  const to = toOrganisation ? (invoice.payer_email || null) : (invoice.payer_email || client?.email || null);
  const name = toOrganisation ? String(invoice.payer_name || '') : String(client?.name || invoice.payer_name || '');
  return { to, name, toOrganisation, coachee: toOrganisation ? (client?.name || null) : null };
}

/** The first word of a name, for the ticks ("Email Noor the credit note"); an organisation keeps its whole name. */
export const tellName = (name, organisation = false) => {
  const n = String(name || '').replace(/\s+/g, ' ').trim();
  if (!n) return 'them';
  return organisation ? n : n.split(' ')[0];
};

/**
 * The refund step's line on how the money goes back (cycle 3, B14): never "to their card" for an invoice that wasn't
 * paid by card. Settled to the coach's bank (added by the coach): the coach refunds from the bank. Paid in Stripe by
 * bank transfer (`customer_balance`): Stripe sends it back to their bank. Otherwise Stripe sends it back the way it was
 * paid (a payment row's method is only Stripe's first offered method, so "card" is never trusted to name it).
 * @param {{ byBank?: boolean, method?: string|null }} a
 */
export function refundRouteWords({ byBank = false, method = null } = {}) {
  if (byBank) return 'It was settled to your bank, so make the refund from there. This keeps a credit note with the invoice.';
  if (method === 'customer_balance' || method === 'bank_transfer') return 'It was paid by bank transfer, so Stripe sends it back to their bank and keeps a credit note with the invoice.';
  return 'Stripe sends it back the way it was paid and keeps a credit note with the invoice.';
}

/**
 * The quiet line under a sent invoice's card (cycle 3, B14): "Their bank transfer is matched..." only while something is
 * still owed on it; nothing once it's settled or voided. An invoice from the Stripe history import says so instead.
 */
export function sentInvoiceNote(invoice, { imported = false } = {}) {
  if (imported) return 'From Stripe: this invoice came in with your Stripe history.';
  if (!invoice || invoice.status !== 'sent' || invoice.voided_at) return null;
  return 'Their bank transfer is matched to this invoice by Stripe.';
}
