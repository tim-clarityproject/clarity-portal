// Which panel a Finances › Invoices row opens (B216, cycle 23; B144's rule: every sent invoice offers Send a reminder now,
// as Stripe's invoice list offers Send reminder on any open invoice, overdue or not yet due).
//   waiting  the draft's own panel
//   overdue  and sent: the sent invoice's panel (its reminders, Send a reminder now, Pause reminders, Copy link)
//   paid     its facts, with Stripe's own page
export function invoicePanelKind(group) {
  if (group === 'waiting') return 'draft';
  if (group === 'overdue' || group === 'sent') return 'overdue';
  return 'view';
}
