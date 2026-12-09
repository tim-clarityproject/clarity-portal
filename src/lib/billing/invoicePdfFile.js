// Where an invoice's kept PDF lives, and when it must be made again (B266, B267; api/_invoicePdf.js keeps it).
// Pure, so the rules are tested on their own (tests/performance/b266-invoice-pdf-kept.test.mjs).
import { dayIn, isZone } from '../time/index.js';
import { parseDbTimestamp } from '../dateFormatter.js';

/**
 * What the PDF says that can change after Send: whether it's settled, how much, what was lowered and given back. Two
 * invoices in the same state have the same stamp, so the file kept at Send is given again until one of these moves.
 */
export function invoicePdfStamp(inv, refundedMinor = 0) {
  const n = (v) => Math.max(0, Math.round(Number(v) || 0));
  const status = ['paid', 'void', 'uncollectible'].includes(inv?.status) ? inv.status : 'sent';
  return `${status}-p${n(inv?.paid_minor)}-l${n(inv?.lowered_minor)}-r${n(refundedMinor)}`;
}

/** coach-files' path: the coach's own folder first (049's rule), one folder per invoice. */
export const invoicePdfPath = (ownerUserId, invoiceId, stamp) => `${ownerUserId}/invoices/${invoiceId}/${stamp}.pdf`;

/** The day something was settled (or a refund made) on the payer's clock: a day key, or null. */
export function paidDayOf(inv, zone = 'Europe/London') {
  if (!inv?.paid_at) return null;
  const at = parseDbTimestamp(inv.paid_at);
  if (!(at instanceof Date) || Number.isNaN(at.getTime())) return null;
  return dayIn(isZone(zone) ? zone : 'Europe/London', at);
}
