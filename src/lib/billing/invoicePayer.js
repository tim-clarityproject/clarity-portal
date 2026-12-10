/**
 * Who an invoice is billed to, read one way everywhere (B377, cycle 31; NEXT.md 9 Dec 23:22).
 *
 * An organisation's client can be billed themselves (a client-billed one-off: `settles_to` 'client', `payer_name` the
 * client), and such an invoice still carries the organisation's id. It is the client's invoice: the Finances row, the
 * panel, the Attached file name and Pause reminders all name the client and key by the client, never by the
 * organisation, so pausing it never pauses the organisation's other invoices (as Stripe's reminders belong to the
 * customer the invoice is billed to).
 *
 * Plain functions with no imports, so the server's nightly round reads them too (api/_routes/coach-billing.js).
 */

/** Whether the invoice is billed to an organisation: settled by it, or an older row with no client at all. */
export const billedToOrganisation = (inv) => Boolean(inv) && (inv.settles_to === 'organisation' || (!inv.profile_id && Boolean(inv.organisation_id)));

/** The pause row's key for this invoice's payer: { organisation_id } or { profile_id } (061's invoice_reminder_pauses). */
export const reminderPauseKey = (inv) => (billedToOrganisation(inv)
  ? { profile_id: null, organisation_id: inv.organisation_id }
  : { profile_id: inv?.profile_id || null, organisation_id: null });

/** The pause that holds this invoice's reminders, or null: only one keyed by its own payer. */
export function reminderPauseFor(inv, pauses = []) {
  if (!inv) return null;
  const key = reminderPauseKey(inv);
  return (pauses || []).find((p) => (key.organisation_id ? p.organisation_id && p.organisation_id === key.organisation_id : key.profile_id && p.profile_id === key.profile_id && !p.organisation_id)) || null;
}

/** The payer's name: the organisation's for one it settles, else the client's (their record, then the name on it). */
export function invoicePayerName(inv, { orgName = '', clientName = '' } = {}) {
  if (!inv) return '';
  const onIt = String(inv.payer_name || '').trim();
  if (billedToOrganisation(inv)) return orgName || onIt || clientName || '';
  return clientName || onIt || orgName || '';
}
