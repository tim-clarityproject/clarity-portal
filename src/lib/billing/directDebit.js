// Direct Debit (Bacs) is switched off for go-live (fix list 4, item bb; Tim, 2 Dec): every invoice offers what Stripe's
// own invoice page offers, card (with Apple Pay) and bank transfer, and every place that says how a client settles says
// it the same way: the builder's choices and its check, the agreement's clause and Main points, the quote, the PDF and
// the invoice email. Direct Debit comes after go-live: switching this on brings back the builder's "Monthly, by Direct
// Debit", the clause's "and instalments can be by Direct Debit", the settle page's Direct Debit step for the rest, Bacs
// on pound invoices and the automatic collection of later instalments.
export const DIRECT_DEBIT_ON = false;

/** How a client settles an invoice, in the agreement's and the emails' words. */
export const SETTLE_WAYS = 'card, Apple Pay or bank transfer';
