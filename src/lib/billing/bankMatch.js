// Add bank payment's match (cycle 23, B198; the sweep's M54): a payment from a client or an organisation is matched to
// the open invoice it settles, as Xero's bank reconciliation matches a bank line to a contact's invoice. Pure: the panel
// (Finances.jsx's BankPaymentPanel) and the server (coach-billing.js's bankPayment) read the same rules.
import { amountAfterCredits, moneyWords, owedMinor, shownInvoiceNumber } from './money.js';
import { dayKeyWords } from '../time/index.js';

/** Whether an invoice is open: sent, not voided, nothing waiting to settle it, and something still owed. */
export function isOpenInvoice(inv) {
  return Boolean(inv) && inv.status === 'sent' && !inv.voided_at && !inv.settle_due_at && owedMinor(inv) > 0;
}

/** Whether an invoice is the picked payer's: a client's own (not one billed to an organisation), or the organisation's. */
export function invoiceIsFrom(inv, who) {
  if (!inv || !who?.id) return false;
  if (who.kind === 'org') return inv.organisation_id === who.id;
  if (who.kind === 'person') return inv.profile_id === who.id && !(inv.settles_to === 'organisation' && inv.organisation_id);
  return false;
}

/** The picked payer's open invoices, the one due first first. A typed name has none. */
export function openInvoicesFor(invoices, who) {
  return (invoices || []).filter((inv) => isOpenInvoice(inv) && invoiceIsFrom(inv, who))
    .sort((a, b) => String(a.due_on || '9999').localeCompare(String(b.due_on || '9999')) || String(a.id).localeCompare(String(b.id)));
}

/**
 * The invoice a payment most likely settles: the one open invoice owing exactly the amount (in pounds), else, with no
 * amount typed yet and only one open invoice, that one. Otherwise none is picked for the coach.
 */
export function likelyInvoice(open, amountMinor) {
  const list = open || [];
  if (Number.isInteger(amountMinor) && amountMinor > 0) {
    const same = list.filter((inv) => (inv.currency || 'GBP') === 'GBP' && owedMinor(inv) === amountMinor);
    return same.length === 1 ? same[0] : null;
  }
  return list.length === 1 ? list[0] : null;
}

/** An open invoice as a choice: "PRACTICE-0036, £1,746.66, due Sat 5 Dec". */
export function invoiceChoiceWords(inv, today = null) {
  const parts = [shownInvoiceNumber(inv) || 'Invoice', moneyWords(owedMinor(inv), inv.currency || 'GBP')];
  if (inv.due_on) parts.push(`due ${dayKeyWords(inv.due_on, { year: true, today })}`);
  return parts.join(', ');
}

/** What a suggested payer's row says under its name: its kind, and how many invoices are open. */
export function payerDetail(kind, openCount) {
  const what = kind === 'org' ? 'Organisation' : 'Client';
  if (!openCount) return what;
  return `${what} · ${openCount === 1 ? '1 open invoice' : `${openCount} open invoices`}`;
}

/**
 * How a payment in pounds fits the invoice it's picked against (B198 part payments, cycle 25; NEXT.md 9 Dec 08:22
 * "Answers" item 3, as Xero and Stripe Invoicing allow): 'whole' when it's what's owed, 'part' when it's less (it goes
 * against the invoice, which stays open for the rest), 'over' when it's more (the rest goes to another open invoice of
 * theirs, or is kept as credit). An invoice in another currency is settled whole by what landed in pounds, as before.
 */
export function paymentFit(inv, amountMinor) {
  if (!inv || !Number.isInteger(amountMinor) || amountMinor <= 0) return null;
  if ((inv.currency || 'GBP') !== 'GBP') return 'whole';
  const owed = owedMinor(inv);
  if (amountMinor === owed) return 'whole';
  return amountMinor < owed ? 'part' : 'over';
}

/** What's left of a payment once the picked invoice is settled (0 unless it was more than what's owed). */
export const restOf = (inv, amountMinor) => (paymentFit(inv, amountMinor) === 'over' ? amountMinor - owedMinor(inv) : 0);

/**
 * The server's check of a payment against an invoice (null when it may): the invoice is the payer's and open. A payment
 * in pounds below what's owed is a part payment (cycle 25); one above it needs the rest's home (`rest`: another of the
 * payer's open invoices in pounds, owing at least the rest, or 'credit').
 */
export function settleRefusal(inv, who, amountMinor, rest = null) {
  if (!inv || !invoiceIsFrom(inv, who)) return 'That invoice isn’t theirs. Pick one of their open invoices, or None of these.';
  if (!isOpenInvoice(inv)) return 'That invoice is already settled or isn’t open. Pick another, or None of these.';
  if (paymentFit(inv, amountMinor) !== 'over') return null;
  if (rest === 'credit') return null;
  if (!rest || typeof rest !== 'object') return `That’s more than ${shownInvoiceNumber(inv) || 'the invoice'} owes. Choose where the other ${moneyWords(restOf(inv, amountMinor), 'GBP')} goes.`;
  if (rest.id === inv.id || !invoiceIsFrom(rest, who) || !isOpenInvoice(rest) || (rest.currency || 'GBP') !== 'GBP') return 'That invoice can’t take the rest. Pick another, or keep it as credit.';
  if (restOf(inv, amountMinor) > owedMinor(rest)) return `That’s more than ${shownInvoiceNumber(rest) || 'that invoice'} owes. Keep the rest as credit instead.`;
  return null;
}

/** An invoice with part of it paid: "Part paid: £6,000 of £12,900, £6,900 still to pay" (NEXT.md 08:22), else null. */
export function partPaidWords(inv) {
  if (!inv || inv.status !== 'sent' || inv.voided_at) return null;
  const paid = Number(inv.paid_minor) || 0;
  const owed = owedMinor(inv);
  if (!(paid > 0) || !(owed > 0)) return null;
  const c = inv.currency || 'GBP';
  return `Part paid: ${moneyWords(paid, c)} of ${moneyWords(amountAfterCredits(inv), c)}, ${moneyWords(owed, c)} still to pay`;
}

/** The toast after a payment against an invoice (NEXT.md 08:22, item 6): settled, or what's still to pay. */
export function paymentAddedWords(number, owedAfterMinor, currency = 'GBP') {
  const n = number || 'The invoice';
  return owedAfterMinor > 0 ? `Payment added. ${n} has ${moneyWords(owedAfterMinor, currency)} still to pay.` : `Payment added. ${n} is settled.`;
}

/** A payment amount as the box shows it once filled (NEXT.md 08:22 polish): "£12,900.00", the currency and thousands. */
export function amountBoxWords(minor) {
  const n = Math.round(Number(minor) || 0);
  return `£${Math.floor(n / 100).toLocaleString('en-GB')}.${String(n % 100).padStart(2, '0')}`;
}
