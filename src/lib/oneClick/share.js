// The words Copy link gives for an invoice (M29), kept apart from the database's asks so they can be tested alone.
import { invoiceWhatsApp, coachingMonth } from '../email/linkEmails.js';
import { getLocalDateKey } from '../dateFormatter.js';
import { dayKeyWords } from '../time/index.js';

/**
 * The words Copy link gives for an invoice (30 Nov 13:55), for WhatsApp: "Hi Sam, here's your invoice for December's
 * coaching: [Stripe's link]. It's due Mon 14 Dec. Thanks, Tim". Null when Stripe has no page for it yet.
 */
export function invoiceShareText(inv, { firstName, coachFirst, today = null }) {
  if (!/^https:\/\//.test(String(inv?.hosted_url || ''))) return null;
  // Settled: nothing is due, so the link alone (Stripe's page then shows it settled).
  if (inv.status === 'paid') return inv.hosted_url;
  const dueKey = inv.due_on ? String(inv.due_on).slice(0, 10) : null;
  const due = dueKey ? dayKeyWords(dueKey) : null;
  const todayKey = today || getLocalDateKey();
  try {
    return invoiceWhatsApp({ firstName, forWords: coachingMonth(String(inv.issued_on || inv.due_on || '').slice(0, 10)), link: inv.hosted_url, dueDayWords: due || 'on receipt', coachFirst,
      overdue: Boolean(dueKey && dueKey < todayKey && inv.status !== 'paid') });
  } catch {
    return inv.hosted_url;
  }
}
