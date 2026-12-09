// Add bank payment's match (cycle 23, B198; the sweep's M54): a payment from a client or an organisation is matched to
// the open invoice it settles, as Xero's bank reconciliation matches a bank line to a contact's invoice. Pure: the panel
// (Finances.jsx's BankPaymentPanel) and the server (coach-billing.js's bankPayment) read the same rules.
import { moneyWords, owedMinor, shownInvoiceNumber } from './money.js';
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
 * The server's check of a payment settling an invoice (null when it may): the invoice is the payer's and open, and a
 * payment in pounds is the amount owed (a part payment isn't settled here; the coach adds it with None of these).
 */
export function settleRefusal(inv, who, amountMinor) {
  if (!inv || !invoiceIsFrom(inv, who)) return 'That invoice isn’t theirs. Pick one of their open invoices, or None of these.';
  if (!isOpenInvoice(inv)) return 'That invoice is already settled or isn’t open. Pick another, or None of these.';
  if ((inv.currency || 'GBP') === 'GBP' && owedMinor(inv) !== amountMinor) {
    return `That invoice is for ${moneyWords(owedMinor(inv), 'GBP')}. Type that amount, or pick None of these.`;
  }
  return null;
}
