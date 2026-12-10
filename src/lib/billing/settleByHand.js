// Mark as settled (cycle 5, item 22a and the sweep's B35; NEXT.md 7 Dec 21:25 item 6). Stripe Invoicing's "Mark invoice
// as paid outside of Stripe": one check, the day it was settled (today to start with, picked on the date picker, never
// typed), the way it came (Bank transfer, Cash, Cheque, Other), then Undo.
//
// Stripe can't take a "paid outside Stripe" back once it's marked, so Undo works as Gmail's Undo send does, on the
// server (cycle 6; migration 127; NEXT.md 8 Dec 08:35 answer 1): Mark as settled keeps a pending mark at once
// (invoices.settle_pending, with its moment 12 seconds on in settle_due_at), the page reads it as settled on the day
// and way picked, and Undo inside the 12 seconds clears it (billing's settle_undo). Stripe is asked only by the server
// once the time has passed (api/_routes/billing-settle.js, from 127's pg_cron job), so closing the tab still settles it,
// and Stripe and the portal never differ.
import { addDays, dayIn, instantAt, isZone } from '../time/index.js';
import { parseDbTimestamp } from '../dateFormatter.js';

/** The four ways, as the check offers them; the value is kept on the payment (payments.method). */
export const SETTLE_WAYS = [
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'cash', label: 'Cash' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' },
];
export const SETTLE_WAY_VALUES = SETTLE_WAYS.map((w) => w.value);

/**
 * How a payment came, as the invoice's Settled row says it after the day ("Mon 7 Dec, by cheque"): '' when it isn't
 * known. Stripe's own methods read too (card, and its bank transfer, customer_balance).
 */
export function settleWayWords(method) {
  switch (method) {
    case 'bank_transfer': case 'customer_balance': return 'by bank transfer';
    case 'cash': return 'in cash';
    case 'cheque': return 'by cheque';
    case 'card': return 'by card';
    case 'other': return 'another way';
    default: return '';
  }
}

/**
 * B392 (cycle 32): the first day a settle can be on, on the coach's own clock (time-zones.md rule 12). The invoice's
 * issue day (`issued_on`) is the payer's or Stripe's London day, so for a coach in Chicago an invoice sent at 19:30 their
 * time is issued "tomorrow"; the day it went out on the coach's clock (`sentAt` in `zone`) counts too, and whichever is
 * earlier wins. It is never after the coach's today, so today can always be picked.
 */
export function settleFloorDay({ issuedOn = null, sentAt = null, zone = null, today = null } = {}) {
  const days = [];
  if (issuedOn && /^\d{4}-\d{2}-\d{2}/.test(String(issuedOn))) days.push(String(issuedOn).slice(0, 10));
  const at = sentAt ? parseDbTimestamp(sentAt) : null;
  if (at && Number.isFinite(at.getTime?.())) days.push(dayIn(isZone(zone) ? zone : 'Europe/London', at));
  if (!days.length) return null;
  const first = days.sort()[0];
  return today && first > today ? today : first;
}

/**
 * Whether a picked day can be the day it was settled: never after today on the coach's clock, and never before the
 * invoice went out (on the coach's clock too, `settleFloorDay`). Null when it's fine, else the words for the line under
 * the picker.
 */
export function settleDayProblem(day, { today, issuedOn = null, sentAt = null, zone = null } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) return 'Pick the day it was settled to carry on.';
  if (today && day > today) return 'Pick today or a day before it.';
  const floor = settleFloorDay({ issuedOn, sentAt, zone, today });
  if (floor && day < floor) return 'Pick a day from when the invoice was sent.';
  return null;
}

/** The earliest day the picker offers: the day the invoice went out on the coach's clock, else a year back. */
export const earliestSettleDay = (issuedOn, today, { sentAt = null, zone = null } = {}) =>
  settleFloorDay({ issuedOn, sentAt, zone, today }) || addDays(today, -365);

/**
 * The moment kept as paid_at for a day picked: now when it's today, else midday on that day on the coach's clock, so
 * every page that reads the day on that clock reads the day picked.
 */
export function paidAtFor(day, { zone, today, now = new Date() }) {
  if (!day || day === today) return now.toISOString();
  return instantAt(day, '12:00', isZone(zone) ? zone : 'Europe/London').toISOString();
}

/** The toast after the check: "Marked as settled: Mon 7 Dec, by cheque." */
export function settledToast({ dayWords, method }) {
  const way = settleWayWords(method);
  return `Marked as settled: ${dayWords}${way ? `, ${way}` : ''}.`;
}

/**
 * How long the Undo has before the server settles it (127): the long Undo toast's time and a little more. The server
 * keeps the mark's moment (invoices.settle_due_at) and settles it then.
 */
export const SETTLE_UNDO_MS = 12000;

/**
 * A pending Mark as settled on an invoice row (127's settle_pending, while settle_due_at is set): { day, way, paidAt,
 * dueAt }, read as settled on that day and way until the server settles it; null when nothing waits.
 */
export function pendingSettle(invoice, { today = null, now = new Date() } = {}) {
  const p = invoice?.settle_pending;
  if (!p || typeof p !== 'object' || !invoice.settle_due_at || invoice.status !== 'sent') return null;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(p.paid_on || '')) ? p.paid_on : today;
  const way = SETTLE_WAY_VALUES.includes(p.method) ? p.method : 'bank_transfer';
  const paidAt = day ? paidAtFor(day, { zone: p.zone, today: today || day, now: p.asked_at ? new Date(p.asked_at) : now }) : null;
  return { day, way, paidAt, dueAt: invoice.settle_due_at };
}

/**
 * The invoice row as every coach page shows it: settled on the pending mark's day and way while it waits (127), with
 * `settling` ({ day, way, dueAt }) so the invoice's own page knows nothing more can be done with it until it's settled.
 */
export function shownWithPending(invoice, opts = {}) {
  const w = pendingSettle(invoice, opts);
  if (!w) return invoice;
  const owed = Math.max(0, (Number(invoice.total_minor) || 0) - (Number(invoice.paid_minor) || 0) - (Number(invoice.lowered_minor) || 0) + (Number(invoice.owed_back_minor) || 0));
  return { ...invoice, status: 'paid', paid_at: w.paidAt, paid_minor: (Number(invoice.paid_minor) || 0) + owed, settling: { day: w.day, way: w.way, dueAt: w.dueAt } };
}
