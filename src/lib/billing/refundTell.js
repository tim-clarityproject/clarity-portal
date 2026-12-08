// Refund and Void, told (NEXT.md 19:25 item 1, 7 Dec 2026; Stripe Invoicing is the benchmark). One place for the words
// and rules the coach's pages, the server (api/_routes/coach-billing.js) and the tests share, with no imports beyond the
// money words, so the server reads the same rule:
//   - why a refund is made, picked (never typed): Session not held, Duplicate, Requested by the client, Other; kept on
//     the portal's credit note in the coach's words and given to Stripe as the closest of its own reasons;
//   - whether an invoice is refunded in part or in full (B1: never "Refunded in full" for a part refund), its title;
//   - the rows a refunded invoice shows ("Refunded £150, Mon 7 Dec" with its CLARITY-CN- number);
//   - who is told: whoever the invoice went to (the client, or the organisation's billing contact when it pays).
import { exponent, isCurrency, moneyText } from '../agreements/currency.js';
import { owedMinor } from './money.js';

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
  // A credit note made before it was settled (111's 'lowered') lowered what was owed: nothing went back.
  const back = notesOf(invoice, creditNotes).filter((c) => c.kind !== 'lowered').reduce((n, c) => n + (Number(c.amount_minor) || 0), 0);
  const settled = Number(invoice?.paid_minor) || (invoice?.status === 'paid' ? Number(invoice?.total_minor) || 0 : 0);
  const state = back <= 0 ? 'none' : settled > 0 && back >= settled ? 'full' : 'part';
  return { back, settled, left: Math.max(0, settled - back), state };
}

/** The invoice page's title: voided, refunded (never while anything is owed), part refunded, settled or sent. */
export function invoiceTitle(invoice, creditNotes = []) {
  if (!invoice) return 'Invoice';
  if (invoice.status === 'void' || invoice.voided_at) return 'Invoice voided';
  const { state } = refundState(invoice, creditNotes);
  // C6-2: while money is still owed on it (a part payment refunded puts it back on what's owed, 128), it is never
  // "Invoice refunded" over an amount due, as Stripe keeps such an invoice Open: at most part refunded (cycle 4's B24
  // title for a part payment refunded), its rows saying what went back and its Amount due what's still owed.
  if (state !== 'none' && invoice.status !== 'paid' && owedMinor(invoice) > 0) return 'Invoice part refunded';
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
    const verb = c.kind === 'lowered' ? 'Lowered by' : c.kind === 'credit' && !/bank/i.test(String(c.reason || '')) ? 'Credited' : 'Refunded';
    return { id: c.id, number: c.number, words: `${verb} ${money}${day ? `, ${day}` : ''}`, reason: c.reason || null, kind: c.kind };
  });
}

/**
 * Who is told about a refund or a void: whoever the invoice went to. An organisation's invoice goes to its billing
 * contact (the invoice's payer email, set from orgBillTo when it was made); a client's to the invoice's email, else the
 * client's own. `name` is the reader's (the greeting's first name), `coachee` whose coaching it was for an organisation.
 */
export function tellRecipient({ invoice, client = null, orgNames = [] } = {}) {
  if (!invoice) return { to: null, name: '', greet: '', toOrganisation: false, coachee: null };
  const toOrganisation = invoice.settles_to === 'organisation' || (Boolean(invoice.organisation_id) && !invoice.profile_id);
  const to = toOrganisation ? (invoice.payer_email || null) : (invoice.payer_email || client?.email || null);
  const name = toOrganisation ? String(invoice.payer_name || '') : String(client?.name || invoice.payer_name || '');
  return { to, name, greet: greetName({ name, toOrganisation, orgNames }), toOrganisation, coachee: toOrganisation ? (client?.name || null) : null };
}

/**
 * The name an invoice email greets (cycle 4, B34): a person's name, for greeting()'s "Hi Ellis,". An organisation's
 * invoice keeps its billing contact's name as `payer_name` when it has one, and the organisation's own (or legal) name
 * when it doesn't; a company's name is never cut to its first word ("Hi Tessaline,"), so it greets nobody by name and
 * greeting() says "Hello,". `orgNames`: the organisation's name and legal name, as the server reads them.
 */
export function greetName({ name = '', toOrganisation = false, orgNames = [] } = {}) {
  const n = String(name || '').replace(/\s+/g, ' ').trim();
  if (!n || !toOrganisation) return n;
  const same = (a) => String(a || '').replace(/\s+/g, ' ').trim().toLowerCase() === n.toLowerCase();
  return orgNames.some(same) ? '' : n;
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
  // Cycle 4, R1: the second sentence names no keeper, so it never claims a credit note in Stripe that isn't there.
  if (byBank) return 'It was settled to your bank, so make the refund from there. A credit note is kept with the invoice.';
  if (method === 'customer_balance' || method === 'bank_transfer') return 'It was paid by bank transfer, so Stripe sends it back to their bank. A credit note is kept with the invoice.';
  return 'Stripe sends it back the way it was paid. A credit note is kept with the invoice.';
}

/**
 * Void on an agreement's invoice, or one drawn from sessions (cycle 5, 22b; NEXT.md 7 Dec 21:25): what happens to the
 * sessions it was for. Picked, never assumed: invoiced again later (released, and a schedule's instalment drafted again
 * on its next round) or let go (never invoiced again).
 */
export const VOID_SESSION_CHOICES = [
  { value: 'again', label: 'Invoice them again later' },
  { value: 'let_go', label: 'Let them go' },
];
/** The line under the choice, and in the toast after it. */
export const voidSessionsLine = (v) => (v === 'again' ? 'They’ll be on the next invoice drafted for them.'
  : v === 'let_go' ? 'They won’t be invoiced again.' : '');

/** A payment Stripe took by bank transfer (the customer's cash balance), as a payment row keeps its method. */
export const isBankTransfer = (method) => method === 'customer_balance' || method === 'bank_transfer';

/**
 * How a refund goes through Stripe so that Stripe keeps a credit note with the invoice too (NEXT.md 21:25, item 3; never
 * Stripe's credit_amount, which would keep a balance for them):
 *   'credit_note_refund'       the payment is the invoice's own charge (card and the like): one credit note with
 *                              refund_amount, and Stripe makes the refund itself
 *   'refund_then_out_of_band'  a bank transfer, or a separate PaymentIntent: refunded as before, then a credit note with
 *                              out_of_band_amount recording it
 *   'refund_only'              a part payment on an invoice still open: refunded only, as a credit note on an open
 *                              invoice lowers what's owed rather than recording money given back
 */
export function refundWay({ invoiceStatus, method = null, ownCharge = false } = {}) {
  if (invoiceStatus !== 'paid') return 'refund_only';
  if (isBankTransfer(method)) return 'refund_then_out_of_band';
  return ownCharge ? 'credit_note_refund' : 'refund_then_out_of_band';
}

/** The PaymentIntent a Stripe invoice was settled through (2024-06-20's payment_intent, or basil's first invoice payment). */
export function invoicePaymentIntent(stripeInvoice) {
  if (!stripeInvoice) return null;
  const pi = stripeInvoice.payment_intent;
  if (typeof pi === 'string') return pi;
  if (pi?.id) return pi.id;
  const first = stripeInvoice.payments?.data?.find((x) => x?.payment?.payment_intent);
  const p2 = first?.payment?.payment_intent;
  return typeof p2 === 'string' ? p2 : p2?.id || null;
}

/** Stripe's own credit note number ("CLARITY-0153-CN-01"), or null when Stripe gave none the portal can show. */
export function stripeCreditNoteNumber(note) {
  const n = String(note?.number || '').trim();
  return /^[A-Za-z0-9][A-Za-z0-9-]{2,60}$/.test(n) ? n : null;
}

/**
 * The refund amount box (cycle 4, B25a; Stripe's own refund: one amount, filled with everything that can go back, a
 * lower amount making it a part refund). `amountBoxText` fills it ("450.00", "3000" for yen, no separators);
 * `amountFromBox` reads it back to minor units: null when empty, NaN when it isn't an amount in that currency.
 */
const exp = (c) => (isCurrency(c) ? exponent(c) : 2);
export function amountBoxText(minor, currency = 'GBP') {
  const e = exp(currency);
  return (Math.max(0, Number(minor) || 0) / 10 ** e).toFixed(e);
}
export function amountFromBox(typed, currency = 'GBP') {
  const s = String(typed ?? '').replace(/[\s,£€¥$]/g, '').replace(/^[A-Za-z]+/, '').replace(/[A-Za-z]+$/, '');
  if (!s) return null;
  const e = exp(currency);
  const shape = e ? new RegExp(`^\\d+(\\.\\d{1,${e}})?$`) : /^\d+$/;
  if (!shape.test(s)) return NaN;
  return Math.round(Number(s) * 10 ** e);
}

/** What has gone back on an invoice as refunds (a credit kept for later isn't a refund; one made from the bank is). */
export function refundedMinor(invoice, creditNotes = []) {
  return notesOf(invoice, creditNotes).filter((c) => c.kind === 'refund' || /bank/i.test(String(c.reason || '')))
    .reduce((n, c) => n + (Number(c.amount_minor) || 0), 0);
}
/** The client's Invoices row's tail (cycle 4, R2, as B1 on the coach's side): "AED 150 refunded", or null. */
export function refundedWords(invoice, creditNotes = []) {
  const back = refundedMinor(invoice, creditNotes);
  if (!(back > 0)) return null;
  return `${moneyText(back, invoice?.currency || notesOf(invoice, creditNotes)[0]?.currency || 'GBP')} refunded`;
}

/**
 * The quiet line under a sent invoice's card (cycle 3, B14): "Their bank transfer is matched..." only while something is
 * still owed on it; nothing once it's settled or voided. An invoice from the Stripe history import says so instead.
 */
export function sentInvoiceNote(invoice, { imported = false, byTransfer = true } = {}) {
  if (imported) return 'From Stripe: this invoice came in with your Stripe history.';
  // Cycle 6 (NEXT.md 8 Dec 08:35): only while a bank transfer is how it's due to be paid (its Due line says so), never
  // once it's settled (a cheque, or a mark still waiting for its Undo, reads as settled) or voided.
  if (!invoice || invoice.status !== 'sent' || invoice.voided_at || invoice.settling || !byTransfer) return null;
  return 'Their bank transfer is matched to this invoice by Stripe.';
}

/* ------------------------------------------------------------------ Lower what's owed (cycle 4, B25)
 * NEXT.md 8 Dec 00:35, answer 2: a credit note on an invoice not yet settled lowers what's owed, as Stripe's credit note
 * on an open invoice does (its amount due goes down; no money moves). Never the refund path: no refund_amount, no
 * out_of_band_amount, no credit_amount, and a refund never counts what was lowered (111 keeps the two apart).
 * The check is the refund's own shape (MoneyBack.jsx): one amount box filled with all that's still owed and edited down,
 * why picked, and "Email Noor the credit note" ticked.
 */

/** Why it's lowered, picked (optional). */
export const LOWER_REASONS = Object.freeze([
  { value: 'not_held', label: 'Session not held' },
  { value: 'discount', label: 'A discount agreed' },
  { value: 'mistake', label: 'A mistake on the invoice' },
  { value: 'other', label: 'Other' },
]);
const LOWER_CODES = new Set(LOWER_REASONS.map((r) => r.value));
/** A lowering reason code the server accepts, or null. */
export const lowerReasonCode = (v) => (typeof v === 'string' && LOWER_CODES.has(v) ? v : null);
/** The coach's words for it, kept on the credit note and its PDF; null for none. */
export const lowerReasonWords = (code) => LOWER_REASONS.find((r) => r.value === code)?.label || null;
/** Stripe's closest credit note reason: a session not held or a discount is an order change; a mistake or Other, none. */
export const stripeLowerReason = (code) => (code === 'not_held' || code === 'discount' ? 'order_change' : null);
/** What the reader is told about why (the email): one sentence, or null. */
export function lowerReasonForClient(code) {
  if (code === 'not_held') return 'It’s for a session that wasn’t held.';
  if (code === 'discount') return 'It’s the discount we agreed.';
  if (code === 'mistake') return 'It puts right a mistake on the invoice.';
  return null;
}

/**
 * Whether an invoice can be lowered, and by how much: sent, not voided, outside an agreement, not from the Stripe
 * import, with something still owed. All that's left only when part is already settled (Stripe then marks it paid); with
 * nothing settled, all that's left is a void (`wholeIsVoid`), so the number never changes and the client never has two.
 */
export function lowerState(invoice) {
  const none = { canLower: false, owed: 0, max: 0, wholeIsVoid: false };
  if (!invoice || invoice.agreement_id || invoice.source === 'stripe_history' || invoice.stripe_history_id) return none;
  if (invoice.status !== 'sent' || invoice.voided_at) return none;
  const owed = owedMinor(invoice);
  if (!(owed > 0)) return none;
  const wholeIsVoid = !(Number(invoice.paid_minor) > 0);
  return { canLower: true, owed, max: owed, wholeIsVoid };
}

/** The line under the lowering check: what happens, in one sentence each. */
export function lowerRouteWords() {
  return 'It comes off what’s still owed, and Stripe’s page shows the new amount. A credit note is kept with the invoice.';
}

/** The refusal for an amount past what's allowed, or null when it's fine. */
export function lowerProblem(pence, state, currency = 'GBP') {
  if (pence == null) return 'Type how much should come off to carry on.';
  if (!(pence > 0)) return `Type an amount in ${currency}, like ${amountBoxText(state.owed, currency)}.`;
  if (pence > state.owed) return `That’s more than is still owed (${moneyText(state.owed, currency)}).`;
  if (pence === state.owed && state.wholeIsVoid) return 'That’s all of it, so void the invoice instead.';
  return null;
}
