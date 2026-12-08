// Where an agreement or a quote stands once it has gone (cycle 4, B38; DocuSign's envelope status, shown on the
// envelope itself): one reading for the Sent page (/coach/agreements/:id/sent) and the agreement's own page, so the two
// never disagree. Sent, Opened, Signed and Settled (a quote's Sent and Opened), worked out by agreementStatus; the
// reminder line and the day it runs out while it waits to be signed.
import { agreementStatus, dayOf, expiryLine } from '../agreements/status.js';
import { isSigned } from '../agreements/duringAgreement.js';
import { reminderLine } from './money.js';

const firstOf = (name) => String(name || '').trim().split(/\s+/)[0] || '';

/**
 * @returns {null | { version, quote, signed, first, rows: {label, value, done}[], note: string, expiry: string }}
 *   null when nothing has gone from the agreement yet.
 */
export function whereItIs({ agreement, versions = [], quotes = [], opens = [], invoices = [], clients = [], organisations = [], reminders = [], now = new Date(), today = null }) {
  if (!agreement) return null;
  const mine = (versions || []).filter((v) => v.agreement_id === agreement.id).sort((x, y) => (y.version || 0) - (x.version || 0));
  // The version that went: the newest sent or signed one; else a draft that went as a quote.
  const sent = mine.find((v) => v.status === 'sent' || isSigned(v)) || null;
  const draft = mine.find((v) => v.status === 'draft') || null;
  const quote = !sent && draft ? (quotes || []).find((q) => q.version_id === draft.id && q.status !== 'draft' && q.status !== 'withdrawn') || null : null;
  const version = sent || (quote ? draft : null);
  if (!version) return null;
  const client = (clients || []).find((c) => c.id === agreement.profile_id) || null;
  const org = (organisations || []).find((o) => o.id === agreement.organisation_id) || null;
  const t = version.terms || {};
  const name = client?.name || t.clientName || org?.name || '';
  const first = firstOf(client?.name || t.clientFirst || name) || 'them';
  const signed = isSigned(version);
  const firstInvoice = version.funded_by ? null : (invoices || []).filter((i) => i.agreement_id === agreement.id && (i.version_id === version.id || !i.version_id))
    .sort((x, y) => String(x.created_at || '').localeCompare(String(y.created_at || '')))[0] || null;
  const versionOpens = (opens || []).filter((o) => (o.version_id && o.version_id === version.id) || (quote && o.quote_id === quote.id));
  const rows = quote
    ? agreementStatus({ version: { ...version, sent_at: quote.sent_at }, opens: versionOpens, now }).slice(0, 2)
    : agreementStatus({ version, opens: versionOpens, firstInvoice, orgName: version.funded_by, now });
  // B73 (cycle 5): the reminder line follows the real days (3 and 7 after it was sent), never "in 3 days" for ever.
  const day = today || dayOf(now);
  const note = quote ? '' : reminderLine(first, signed, { sentDay: version.sent_at ? dayOf(version.sent_at) : null, today: day, reminders: (reminders || []).filter((r) => r.version_id === version.id) });
  const expiry = quote || signed ? '' : expiryLine({ version, firstName: first, today });
  return { version, quote, signed, first, name, client, org, rows, note, expiry };
}
