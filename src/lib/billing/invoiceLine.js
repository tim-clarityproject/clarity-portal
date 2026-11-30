/**
 * An invoice line as people read it: an older stored line's "payment 2 of 3" reads "instalment 2 of 3" (Tim, Stage E,
 * item 4; display only, as the code has written "instalment" since run 1 and the stored line keeps its words). One
 * place for the coach's screens (financeData.js), the client's invoice PDF and the delivered invoice's lines (the
 * functionality tester, Stage E, Q3).
 */
export const shownInvoiceLine = (text) => String(text || '').replace(/\bpayment (\d+) of (\d+)\b/g, 'instalment $1 of $2');
