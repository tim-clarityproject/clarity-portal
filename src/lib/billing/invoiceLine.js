/**
 * An invoice line as people read it: an older stored line's "payment 2 of 3" reads "instalment 2 of 3" (Tim, Stage E,
 * item 4; display only, as the code has written "instalment" since run 1 and the stored line keeps its words). One
 * place for the coach's screens (financeData.js), the client's invoice PDF and the delivered invoice's lines (the
 * functionality tester, Stage E, Q3).
 *
 * A plan's line from Stripe names its Product as it was then: "The Clarity Portal, Individual" reads "The Clarity
 * Portal, Pro" (the plans renamed Basic, Pro and Executive, follow-up 7 part 6), and Stripe's "£19.00 / month" reads
 * "£19.00/month" (the money-rate rule; follow-up 7b). Display only.
 */
export const shownInvoiceLine = (text) => String(text || '')
  .replace(/\bpayment (\d+) of (\d+)\b/g, 'instalment $1 of $2')
  .replace(/\bThe Clarity Portal, Individual\b(?! Performance)/g, 'The Clarity Portal, Pro')
  .replace(/(\d) \/ (month|year|week|day|hr|hour|session)\b/g, (m, d, per) => `${d}/${per === 'hour' ? 'hr' : per}`);

/**
 * What an invoice is for, in the coach's words: a one-off invoice's "What is it for?" (follow-up 14, item 2: kept on its
 * first line as `what_for`, as several lines each have their own description), else its first line. '' when unknown.
 */
export function invoiceWhatFor(inv) {
  const lines = Array.isArray(inv?.lines) ? inv.lines : [];
  const kept = String(lines[0]?.what_for || '').trim();
  return shownInvoiceLine(kept || String(lines[0]?.description || '').trim());
}
