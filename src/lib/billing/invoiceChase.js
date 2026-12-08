// How a sent invoice is chased (B144; NEXT.md 8 Dec 15:22 §3.7, Stripe's invoice page): every sent invoice that is
// still owed and has Stripe's own page gets "Send a reminder" (the reminders as drafted, Stripe's link, "is due on"
// before the due day); "Send it again" shows only where it works: an organisation's invoice whose one PDF is kept, to
// its invoices email (coach-billing's _orgInvoiceAgain). Checked by tests/performance/invoice-chase.test.mjs.

/**
 * @param {object} inv the invoice as kept
 * @param {{ settled?: boolean, voided?: boolean, imported?: boolean, waiting?: boolean }} [o]
 * @returns {{ remind: boolean, sendAgain: boolean }}
 */
export function chaseActions(inv, { settled = false, voided = false, imported = false, waiting = false } = {}) {
  if (!inv || waiting) return { remind: false, sendAgain: false };
  const open = inv.status === 'sent' && !settled && !voided && !inv.voided_at && !inv.waived_at;
  const remind = open && !imported && /^https:\/\//.test(inv.hosted_url || '') && Boolean(inv.payer_email);
  const sendAgain = open && !imported && inv.kind === 'org_hours' && Boolean(inv.pdf_path) && Boolean(inv.payer_email);
  return { remind, sendAgain };
}
