// One due date everywhere (follow-up 14, item 2; Tim, 7 Dec 2026, go-live day). An invoice's due day is worked out once,
// here, at Send, and that one day is what the portal keeps (invoices.due_on, so Finances' list), what Stripe is asked to
// show (the draft's due_date, set just before it is finalised) and what the invoice email and PDF say.
//
// Why they disagreed on live (one "On receipt" invoice: the list 21 Dec, Stripe 8 Dec, the email 7 Dec):
// - Stripe was given days_until_due when the draft was made, never 0 ("on receipt" was sent as 1), so Stripe counted
//   its own day from the draft: 8 Dec.
// - The email counted the payer's today plus the terms: 7 Dec.
// - Finances' list read `terms_days || 14`, so on receipt's 0 became 14 days from today (21 Dec) whenever the row had no
//   due_on; and it had none because Stripe's own "finalised" message reached the portal first and marked the row sent,
//   so Send's last write (kept only while the row was still a draft) never landed.
import { addDays, dayIn, dayKeyWords, instantAt, isZone } from '../time/index.js';

/** The zone Stripe's account shows its dates in (The Clarity Project LTD's account, in the UK). */
export const STRIPE_ZONE = 'Europe/London';

/**
 * New invoice's "When is it due?" choices, as days after it's sent. 'in_60' is offered only for an organisation that
 * settles in 60 days (B529), as 065's org_billing_profiles.terms_days allows 14, 30 or 60.
 */
export const DUE_CHOICES = Object.freeze({ on_receipt: 0, in_14: 14, in_30: 30, in_60: 60 });

/** Each choice's words. */
export const DUE_WORDS = Object.freeze({ in_14: 'In 14 days', in_30: 'In 30 days', in_60: 'In 60 days', on_receipt: 'On receipt' });

/** The choices every New invoice shows, in order. */
const USUAL_DUE = ['in_14', 'in_30', 'on_receipt'];

/**
 * B529 (cycle 39; NEXT.md 11 Dec 01:22 sweep answer 2, as Xero fills a due date from the contact's terms): New invoice
 * for an organisation starts from its own "They settle in" (14 → "In 14 days", 30 → "In 30 days"). Terms with no usual
 * choice (60) get their own choice, shown first and picked. No terms known (a client, or an organisation with no billing
 * profile): "In 30 days", as before.
 * @returns {{ due: string, options: { value: string, label: string }[] }}
 */
export function dueStart(termsDays) {
  const n = Number(termsDays);
  const key = Number.isInteger(n) && n > 0 ? Object.keys(DUE_CHOICES).find((k) => k !== 'on_receipt' && DUE_CHOICES[k] === n) : null;
  const keys = !key ? USUAL_DUE : USUAL_DUE.includes(key) ? USUAL_DUE : [key, ...USUAL_DUE];
  return { due: key || 'in_30', options: keys.map((value) => ({ value, label: DUE_WORDS[value] })) };
}

/**
 * B551 (cycle 40; as B529): a draft from an engagement billed to an organisation starts from that organisation's own
 * "They settle in" (its billing profile for this coach, 065's org_billing_profiles.terms_days) through dueStart, the one
 * rule; a draft to the client themselves starts "In 14 days", as before.
 * @returns {{ due: string, options: { value: string, label: string }[] }}
 */
export function engagementDueStart(draft, orgBillingProfiles = [], coachId = null) {
  if (draft?.payer !== 'organisation') return { due: 'in_14', options: dueStart(null).options };
  const terms = (orgBillingProfiles || []).find((r) => r.organisation_id === draft.organisationId && r.coach_id === coachId)?.terms_days ?? null;
  return dueStart(terms);
}

/**
 * B552 (cycle 40): a saved draft's terms as Edit the draft's choice: 0 on receipt, 14, 30 or 60 their own choice, any
 * other number kept as it is ('keep', "In 45 days"), never moved. The options hold the picked one.
 * @returns {{ due: string, options: { value: string, label: string }[] }}
 */
export function editDueStart(termsDays) {
  const n = Number(termsDays);
  if (n === 0) return { due: 'on_receipt', options: dueStart(null).options };
  const own = dueStart(n);
  if (DUE_CHOICES[own.due] === n) return own;
  return { due: 'keep', options: [...own.options, { value: 'keep', label: n === 1 ? 'In 1 day' : `In ${n} days` }] };
}

/** A choice's days ('in_14' → 14), or null for anything else. */
export const daysForChoice = (choice) => (Object.prototype.hasOwnProperty.call(DUE_CHOICES, choice) ? DUE_CHOICES[choice] : null);

/** An invoice's payment terms in days: 0 (on receipt) kept as 0, never read as "none" (the list's old `|| 14`). */
export function termsDaysOf(inv, fallback = 14) {
  const n = Number(inv?.terms_days);
  return Number.isInteger(n) && n >= 0 && n <= 120 ? n : fallback;
}

/**
 * The invoice's day and due day for a Send at `now`: issued on the payer's own clock (London when unknown), due the
 * terms' days later; never a day already over on Stripe's own clock, so Stripe can always be given it and shows it.
 * @returns {{ issuedOn: string, dueOn: string }}
 */
export function invoiceDue({ termsDays, payerZone = null, now = new Date() }) {
  const zone = isZone(payerZone) ? payerZone : STRIPE_ZONE;
  const issuedOn = dayIn(zone, now);
  const days = Number.isInteger(Number(termsDays)) && Number(termsDays) >= 0 ? Number(termsDays) : 14;
  const plain = addDays(issuedOn, days);
  const stripeToday = dayIn(STRIPE_ZONE, now);
  return { issuedOn, dueOn: plain < stripeToday ? stripeToday : plain };
}

/** What Stripe is given for a due day: the last minute of that day on Stripe's clock, in Unix seconds. */
export const stripeDueDate = (dueOn) => Math.floor(instantAt(dueOn, '23:59', STRIPE_ZONE).getTime() / 1000);

/** The day Stripe shows for its due_date (Unix seconds), on Stripe's clock; null when it has none. */
export function dueDayOfStripe(unix) {
  const n = Number(unix);
  return Number.isFinite(n) && n > 0 ? dayIn(STRIPE_ZONE, new Date(n * 1000)) : null;
}

/**
 * B226 (cycle 25): an invoice's or reminder's due day in an email, on the payer's own clock: "Fri 8 Jan 2027" when it
 * falls in a year after (or before) the payer's today, "Fri 8 Jan" in the same year (a date drops its year only in the
 * reader's current year; Stage D's functionality fixes).
 */
export function dueDayEmailWords(dueOn, { payerZone = null, now = new Date() } = {}) {
  if (!dueOn) return null;
  const today = dayIn(isZone(payerZone) ? payerZone : STRIPE_ZONE, now);
  return dayKeyWords(dueOn, { year: true, today });
}
