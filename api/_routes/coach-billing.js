// A coach's invoices (Phase 6b run 1, steps 4 to 6): drafting them in Stripe, sending, a payment made to the bank,
// refunds and credits, and the overdue reminders.
//
//   POST /api/coach-billing  { kind: 'draft', agreementId }            the agreement's invoices due by today, as drafts
//   POST /api/coach-billing  { kind: 'send', invoiceId }               the coach's Send: finalised in Stripe (Stripe's own email
//                            off) and emailed from the coach in the portal's template, its button straight to Stripe's page (M29)
//   POST /api/coach-billing  { kind: 'paid_by_hand', invoiceId, paidOn?, method?, zone?, landedMinor? }   Mark as settled: a
//                            pending mark saved at once and settled by the server 12 seconds later (127; cycle 6, 22a);
//                            landedMinor: what landed in pounds (pence), needed when the invoice isn't in pounds
//   POST /api/coach-billing  { kind: 'settle_undo', invoiceId }        Undo inside those 12 seconds: the mark is cleared
//   POST /api/coach-billing  { kind: 'refund' | 'credit', invoiceId, amount, reason? }   confirmed on screen first
//   POST /api/coach-billing  { kind: 'send_reminder', reminderId }     the coach's Send on a drafted reminder
//
// Phase 6b run 3 (065; src/lib/agreements/asks.js's ASKS.billing, the same shapes):
//   delivered_invoice { agreementId, sessionIds }   invoice from what's delivered (each session once: invoice_sources)
//   top_up { agreementId }                          another block of hours at the same rate (Needs you at 80%)
//   org_invoice_preview / org_invoice_send { organisationId, sessionIds, entryIds, poNumber, rateMinor, sessionPriceMinor, evidenceIds }
//                                                   an organisation's one PDF (invoice, timesheet, evidence); Send numbers it,
//                                                   finalises it in Stripe with its own bank transfer details, and emails it
//                                                   from the coach with Reply-To the coach (live site only)
//   mark_uploaded { invoiceId }                     put on their supplier portal too
//   funding_details { organisationId }              the organisation's own Stripe bank transfer details
//   updated_price { agreementId, newFeeMinor, fromDay, note }   a new version after a price review, coach-signed and sent
//
// Every ask is the coach's own (the sign-in is read as the caller, with the 6-digit code, 054), about their own
// invoices only: the owner reads associates' invoices but never sends, settles or refunds them. Nothing is ever sent by
// itself: a draft waits for Send, and so does a reminder. Stripe in test mode only in this run (src/lib/billing/stripe.js
// refuses a live key); with no key, every ask answers { ok: false, reason: 'not_connected' }. No late fees or interest.
//
// Environment variables (Vercel): STRIPE_SECRET_KEY (sk_test_…, or sk_live_… on the live site only), SUPABASE_SERVICE_ROLE_KEY, the Supabase URL and anon key.
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { codeRefusal } from '../_coachCode.js';
import { asCallerClient, canSend, emailFrom, sendOutcome, supabaseOf } from '../_coachEmails.js';
import { maySend } from '../_guestEmails.js';
import { invoiceReminderEmail } from '../../src/lib/email/billingEmails.js';
import { dayKeyWords } from '../../src/lib/time/index.js';
import { INVOICE_NUMBER, moneyWords, owedMinor, shownInvoiceNumber } from '../../src/lib/billing/money.js';
import { paymentFit, settleRefusal } from '../../src/lib/billing/bankMatch.js';
import { shownInvoiceLine } from '../../src/lib/billing/invoiceLine.js';
import { reminderPauseFor } from '../../src/lib/billing/invoicePayer.js';
import { cleanLines, linesTotal } from '../../src/lib/billing/invoiceLines.js';
import { daysForChoice, dueDayEmailWords, dueDayOfStripe, invoiceDue, stripeDueDate, termsDaysOf } from '../../src/lib/billing/dueDate.js';
import { bankFor, FUNDING_TRANSFER, stripeApi, stripeKeyCheck, withBank } from '../../src/lib/billing/stripe.js';
import { dueToDraft, invoicesFor } from '../../src/lib/billing/invoicePlan.js';
import { addDays, dayIn, isZone } from '../../src/lib/time/index.js';
import { chaseChoice, daysOverdue, reminderDue, sentWithinADay, settleBy, stageMayGo } from '../../src/lib/billing/money.js';
import { RECENT_WORDS } from '../../src/lib/reminders/again.js';
import { currencyOf } from '../../src/lib/billing/stripeWebhook.js';
import { clientCustomerOf } from '../../src/lib/billing/clientCustomer.js';
import { cleanName } from '../../src/lib/coaching/agreementRules.js';
import { orgBillTo } from '../../src/lib/coach/orgBillTo.js';
import { splitPercentOf, stillInvoiced } from '../../src/lib/coach/engagementInvoice.js';
import { ownSettleNote } from '../../src/lib/coach/events.js';
import { invoicePaymentIntent, isBankTransfer, lowerReasonCode, lowerReasonForClient, lowerReasonWords, lowerState, reasonCode, reasonForClient, greetName, reasonWords, refundWay, stripeCreditNoteNumber, stripeCreditReason, stripeLowerReason, stripeRefundReason, tellRecipient } from '../../src/lib/billing/refundTell.js';
// Phase 6b run 3 (065)
import { forStorage } from '../../src/lib/agreements/clauses.js';
import { isCurrency, moneyText } from '../../src/lib/agreements/currency.js';
import { lines as deliveredLines } from '../../src/lib/agreements/delivered.js';
import { topUp as topUpInvoice } from '../../src/lib/agreements/hours.js';
import { UNPRICED, dueOn as orgDueOn, pricedLines, problems as orgProblems, rate as orgRate } from '../../src/lib/agreements/orgInvoice.js';
import { planTotal } from '../../src/lib/agreements/pricing.js';
import { counts, isOver } from '../../src/lib/agreements/sessionOutcome.js';
import { agreementSchedule } from '../../src/lib/agreements/settling.js';
import { onSchedule, scheduledProfiles } from '../../src/lib/agreements/duringAgreement.js';
import { deliveredToInvoice, perSession, prepaidSessions } from '../../src/lib/agreements/delivered.js';
import { kindOf } from '../../src/lib/agreements/terms.js';
import { noteBlocks, orgInvoiceEmail, updatedAgreementEmail } from '../../src/lib/email/agreementEmails.js';
import { calm, sendAs, standardsFor } from './coach-agreements.js';
import { portalOrigin } from '../_portalOrigin.js';
import { keptInvoicePdf } from '../_invoicePdf.js';
import { orgFactsPath } from '../../src/lib/billing/invoicePdfFile.js';
import { DIRECT_DEBIT_ON } from '../../src/lib/billing/directDebit.js';
import { SETTLE_UNDO_MS, SETTLE_WAY_VALUES, paidAtFor, settleDayProblem } from '../../src/lib/billing/settleByHand.js';
import { cleanEditLines, editLinesShape } from '../../src/lib/billing/invoiceLines.js';

export const config = { maxDuration: 60 };
const reply = (res, status, body) => { res.status(status).setHeader('Cache-Control', 'no-store'); res.json(body); };
const DIDNT_WORK = 'That didn’t work. Try again in a moment.';
/** A change asked while Mark as settled waits for its Undo (127). */
export const PENDING_SETTLE = 'It’s being marked as settled, so undo that first.';
/** What a told refund or void answers about its email: emailed, or why not (no address, or not the live site). */
const tellAnswer = (emailed) => ({ emailed: emailed === 'sent', ...(emailed === 'no_address' ? { noEmail: true } : {}), ...(emailed === 'skipped' ? { notLive: true } : {}) });
const FIRST_KINDS = ['first_payment', 'deposit', 'instalment'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS = ['draft', 'send', 'paid_by_hand', 'refund', 'credit', 'send_reminder', 'bank_payment', 'one_off',
  'delivered_invoice', 'top_up', 'org_invoice_preview', 'org_invoice_send', 'mark_uploaded', 'funding_details', 'updated_price', 'void',
  'delete_draft', 'edit_draft', 'lower', 'skip_draft', 'settle_undo', 'invoice_pdf', 'bank_payment_undo'];
/** Cycle 5, 22b: a voided invoice's sessions are invoiced again later, or let go. */
export const VOID_SESSIONS = ['again', 'let_go'];
const IDS = (list, max = 200) => (Array.isArray(list) && list.length <= max && list.every((x) => UUID.test(String(x || ''))) ? [...new Set(list.map((x) => String(x).toLowerCase()))] : null);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const RECEIPT = /^[0-9a-f-]{36}\/finances\/[a-z_]{1,20}\/[0-9a-f-]{36}-[A-Za-z0-9_.-]{1,120}$/;
// 114: the part of an engagement a sessionless invoice bills (invoices_engagement_part_114's shape).
const PART = /^(package|deposit|rest|instalment:[0-9]{1,2}|month:[0-9]{4}-[0-9]{2})$/;
const SECTOR = (s) => (typeof s === 'string' && s.trim().length >= 1 && s.trim().length <= 40 ? s.trim() : null);

/** An invoice email's sender name: the coach's full name ("Dr Tim Dutton"), else their first name (follow-up 14). */
export const senderName = (me) => String(me?.full_name || '').replace(/\s+/g, ' ').trim().slice(0, 120) || String(me?.display_first_name || '').trim();

/** Whether a 'YYYY-MM-DD' is a real calendar day (never 31 Feb). */
export function realDay(day) {
  if (!DAY.test(String(day || ''))) return false;
  const [y, m, d] = String(day).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/**
 * B321 (cycle 29): who a payment against an invoice is from, for its row in payments: { organisation_id } for an
 * invoice that settles to the organisation, else { profile_id } for a client's own, else nothing.
 */
export function paymentPayer(inv) {
  if (inv?.settles_to === 'organisation' && inv.organisation_id) return { organisation_id: inv.organisation_id };
  if (inv?.profile_id) return { profile_id: inv.profile_id };
  if (inv?.organisation_id) return { organisation_id: inv.organisation_id };
  return {};
}

/** A whole number of pence sent as a JSON number, 1 to 100,000,000; never true, an array, "0x10" or "1e3". */
export const strictMinor = (v) => (typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 100000000 ? v : null);

export function askedFor(body, now = new Date()) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  if (!KINDS.includes(b.kind)) return null;
  // B334 (cycle 29): Undo on Add bank payment's toast, for the payment that press kept (one settling no invoice).
  if (b.kind === 'bank_payment_undo') return UUID.test(String(b.paymentId || '')) ? { kind: b.kind, paymentId: String(b.paymentId).toLowerCase() } : null;
  // Finances (run 2, owner only): a payment made straight to the bank, and a one-off invoice. Each names who it's from
  // or for: a client, an organisation, or (a bank payment only) a name typed in.
  if (b.kind === 'bank_payment' || b.kind === 'one_off') {
    // A one-off invoice's lines (follow-up 14): each a description, quantity and unit price; an older ask's single
    // amount is one line of 1.
    const oneOffLines = b.kind === 'one_off'
      ? cleanLines(Array.isArray(b.lines) ? b.lines : [{ description: '', quantity: 1, unitMinor: b.amount }], typeof b.whatFor === 'string' ? b.whatFor : '')
      : null;
    const amount = b.kind === 'one_off' ? (oneOffLines ? linesTotal(oneOffLines) : null) : strictMinor(b.amount);
    if (amount == null) return null;
    const profileId = UUID.test(String(b.profileId || '')) ? String(b.profileId).toLowerCase() : null;
    const organisationId = UUID.test(String(b.organisationId || '')) ? String(b.organisationId).toLowerCase() : null;
    // A name of only invisible characters (zero-width, direction marks) is no name (agreementRules' cleanName).
    const payerName = typeof b.payerName === 'string' && cleanName(b.payerName) ? cleanName(b.payerName).slice(0, 160) : null;
    if (!profileId && !organisationId && !(b.kind === 'bank_payment' && payerName)) return null;
    const whatFor = typeof b.whatFor === 'string' ? b.whatFor.trim().slice(0, 200) : '';
    if (b.kind === 'bank_payment') {
      // A real calendar day, and never after tomorrow on Tim's clock (London): money can't arrive in the future.
      // Never before 2000 either (062 keeps days between 2000 and 2100).
      if (!realDay(b.arrivedOn) || String(b.arrivedOn) < '2000-01-01' || String(b.arrivedOn) > addDays(dayIn('Europe/London', now), 1)) return null;
      // 062's shape for a receipt (uploadReceipt's): <account>/finances/<kind>/<uuid>-<name>, never climbing out.
      const receipt = typeof b.receiptPath === 'string' && RECEIPT.test(b.receiptPath) && !b.receiptPath.includes('..') ? b.receiptPath : null;
      // B198 (cycle 23): the open invoice it settles, picked from the payer's (a client's or an organisation's, never a typed name's).
      const invoiceId = (profileId || organisationId) && UUID.test(String(b.invoiceId || '')) ? String(b.invoiceId).toLowerCase() : null;
      // B198 part payments (cycle 25): a payment above what the invoice owes names where the rest goes, another of
      // their open invoices or credit.
      const restInvoiceId = invoiceId && UUID.test(String(b.restInvoiceId || '')) ? String(b.restInvoiceId).toLowerCase() : null;
      const restCredit = Boolean(invoiceId) && !restInvoiceId && b.restCredit === true;
      return { kind: b.kind, amount, profileId, organisationId, payerName, whatFor: whatFor || null, arrivedOn: String(b.arrivedOn), sector: SECTOR(b.sector), receiptPath: receipt, invoiceId, restInvoiceId, restCredit };
    }
    if (!whatFor) return null;
    // Any of 065's currencies (follow-up 17: an engagement's price is in its own, picked when it was set up).
    const currency = isCurrency(b.currency) ? b.currency : null;
    const due = daysForChoice(b.due) == null ? null : b.due;
    if (!currency || !due) return null;
    // Drafted from an engagement (follow-up 17, item 3): the engagement and the sessions it bills, so each session is on
    // one live invoice only (065's invoice_sources) and a package up front is known to be invoiced (100's engagement_id).
    const engagementId = UUID.test(String(b.engagementId || '')) ? String(b.engagementId).toLowerCase() : null;
    const sessionIds = b.sessionIds == null ? [] : IDS(b.sessionIds, 60);
    if (sessionIds == null || (sessionIds.length && !engagementId)) return null;
    // 114: the part of the engagement a sessionless draft bills (each invoiced once), and a split's payer.
    const part = b.part == null ? null : (typeof b.part === 'string' && PART.test(b.part) ? b.part : undefined);
    const share = b.share == null ? null : (['organisation', 'client'].includes(b.share) ? b.share : undefined);
    if (part === undefined || share === undefined || ((part || share) && !engagementId) || (part && sessionIds.length)) return null;
    if (share && (share === 'organisation') !== Boolean(organisationId)) return null;
    return { kind: b.kind, amount, lines: oneOffLines, profileId, organisationId, whatFor, currency, due, sector: SECTOR(b.sector), send: b.send === true,
      ...(engagementId ? { engagementId, sessionIds, ...(part ? { part } : {}), ...(share ? { share } : {}) } : {}) };
  }
  // A draft edited before it is sent (cycle 2, B5; Stripe Invoicing's Edit on a draft): its lines, what it's for, its
  // currency and when it's due, exactly as New invoice asks for them.
  // Cycle 5, DE: every draft can be edited. A line kept from the draft is { from, description } (its agreed quantity and
  // price stay as drafted, checked against the draft itself in editDraft); 'keep' keeps the draft's own terms; a note
  // goes on the invoice (Stripe's footer).
  if (b.kind === 'edit_draft') {
    if (!UUID.test(String(b.invoiceId || ''))) return null;
    const whatFor = typeof b.whatFor === 'string' ? b.whatFor.trim().slice(0, 200) : '';
    const lines = editLinesShape(b.lines);
    const currency = b.currency == null || b.currency === '' ? null : isCurrency(b.currency) ? b.currency : false;
    if (!whatFor || !lines || currency === false || (b.due !== 'keep' && daysForChoice(b.due) == null)) return null;
    if (b.note != null && (typeof b.note !== 'string' || /[<>{}]/.test(b.note))) return null;
    const note = typeof b.note === 'string' ? b.note.replace(/\r\n?/g, '\n').trim().slice(0, 500) : '';
    return { kind: b.kind, id: String(b.invoiceId).toLowerCase(), whatFor, lines, currency, due: b.due, note };
  }
  if (b.kind === 'delivered_invoice' || b.kind === 'top_up') {
    if (!UUID.test(String(b.agreementId || ''))) return null;
    const sessionIds = b.kind === 'delivered_invoice' ? IDS(b.sessionIds, 60) : [];
    if (!sessionIds || (b.kind === 'delivered_invoice' && !sessionIds.length)) return null;
    return { kind: b.kind, agreementId: String(b.agreementId).toLowerCase(), sessionIds };
  }
  if (b.kind === 'org_invoice_send' && b.again === true) {
    return UUID.test(String(b.invoiceId || '')) ? { kind: b.kind, again: true, invoiceId: String(b.invoiceId).toLowerCase() } : null;
  }
  if (b.kind === 'org_invoice_preview' || b.kind === 'org_invoice_send') {
    if (!UUID.test(String(b.organisationId || ''))) return null;
    const text = (v, n) => (typeof v === 'string' && !/[<>{}]/.test(v) ? v.trim().slice(0, n) : null);
    const sessionIds = IDS(b.sessionIds || []);
    const entryIds = IDS(b.entryIds || []);
    const evidenceIds = IDS(b.evidenceIds || [], 20);
    if (!sessionIds || !entryIds || !evidenceIds) return null;
    // B222 (cycle 25): no rate (null, '' or 0, as an older page sent) means none; only a rate that is given and wrong is refused.
    const noRate = b.rateMinor == null || b.rateMinor === '' || b.rateMinor === 0;
    const rateMinor = noRate ? null : strictMinor(b.rateMinor);
    if (!noRate && rateMinor == null) return null;
    // B427 (cycle 33): the price of a session typed on this invoice, for sessions whose engagement has none; none is none.
    const noSessionPrice = b.sessionPriceMinor == null || b.sessionPriceMinor === '' || b.sessionPriceMinor === 0;
    const sessionPriceMinor = noSessionPrice ? null : strictMinor(b.sessionPriceMinor);
    if (!noSessionPrice && sessionPriceMinor == null) return null;
    const poNumber = typeof b.poNumber === 'string' ? b.poNumber.trim().slice(0, 80) : '';
    if (/[<>{}]/.test(poNumber)) return null;
    return { kind: b.kind, organisationId: String(b.organisationId).toLowerCase(), sessionIds, entryIds, evidenceIds, rateMinor, sessionPriceMinor, poNumber,
      supplierNumber: text(b.supplierNumber, 80), reference: text(b.reference, 160) };
  }
  if (b.kind === 'funding_details') return UUID.test(String(b.organisationId || '')) ? { kind: b.kind, organisationId: String(b.organisationId).toLowerCase() } : null;
  if (b.kind === 'updated_price') {
    const fee = strictMinor(b.newFeeMinor);
    if (!UUID.test(String(b.agreementId || '')) || fee == null || !realDay(b.fromDay)) return null;
    return { kind: b.kind, agreementId: String(b.agreementId).toLowerCase(), newFeeMinor: fee, fromDay: String(b.fromDay),
      note: typeof b.note === 'string' ? b.note.replace(/\r\n?/g, '\n').trim().slice(0, 1000) : '' };
  }
  // send_reminder takes the reminder drafted, or the invoice whose owed reminder isn't drafted yet (Stage D, item 15).
  const owedBy = b.kind === 'send_reminder' && b.reminderId == null && b.invoiceId != null;
  const idKey = b.kind === 'draft' ? 'agreementId' : b.kind === 'send_reminder' && !owedBy ? 'reminderId' : 'invoiceId';
  if (!UUID.test(String(b[idKey] || ''))) return null;
  const out = { kind: b.kind, id: String(b[idKey]).toLowerCase() };
  if (owedBy) out.owedBy = true;
  // B144: Send a reminder on any sent invoice, as Stripe's: the first reminder not yet drafted when none is due yet.
  if (owedBy && b.anyTime === true) out.anyTime = true;
  if (b.kind === 'send_reminder' && b.again === true) out.again = true;
  // B282: "Send another", pressed after the 24-hour question.
  if (owedBy && b.anyTime === true && b.confirmed === true) out.confirmed = true;
  // Phase 6b run 3 (Group D): the coach's edited reminder words, and a purchase order added on Send.
  if (b.kind === 'send_reminder' && typeof b.text === 'string' && b.text.trim()) out.text = b.text.replace(/\r\n?/g, '\n').trim().slice(0, 4000);
  if (b.kind === 'send' && b.poNumber != null && b.poNumber !== '') {
    if (typeof b.poNumber !== 'string' || b.poNumber.trim().length > 80 || /[<>{}]/.test(b.poNumber)) return null;
    out.poNumber = b.poNumber.trim();
  }
  if (b.kind === 'paid_by_hand' && b.landedMinor != null && b.landedMinor !== '') {
    const landed = strictMinor(b.landedMinor);
    if (landed == null) return null;
    out.landedMinor = landed;
  }
  // Cycle 5, 22a (B35): the day it was settled, picked (a real day), the way it came (settleByHand.js's four) and the
  // coach's own zone, so midday that day is kept as paid_at.
  if (b.kind === 'paid_by_hand') {
    if (b.paidOn != null && b.paidOn !== '') { if (!realDay(b.paidOn)) return null; out.paidOn = String(b.paidOn); }
    if (b.method != null && b.method !== '') { if (!SETTLE_WAY_VALUES.includes(b.method)) return null; out.method = b.method; }
    if (b.zone != null && b.zone !== '') { if (!isZone(b.zone)) return null; out.zone = String(b.zone); }
  }
  // Cycle 5, 22b: what happens to the sessions on a voided invoice (an agreement's, or one drawn from sessions):
  // invoiced again later (released), or let go (kept as invoiced, and a schedule's instalment never drafted again).
  if (b.kind === 'void' && b.sessions != null) {
    if (!VOID_SESSIONS.includes(b.sessions)) return null;
    out.sessions = b.sessions;
  }
  if (b.kind === 'refund' || b.kind === 'credit') {
    const amount = strictMinor(b.amount);
    if (amount == null) return null;
    out.amount = amount;
    out.reason = typeof b.reason === 'string' ? b.reason.slice(0, 500) : null;
    // Refund and Void, told (7 Dec): why, picked (refundTell.js's REFUND_REASONS), whether to email the credit note, and
    // a credit that records a refund the coach makes from the bank (Stripe's out of band, never a balance kept).
    if (b.reasonCode != null && b.reasonCode !== '') {
      if (!reasonCode(b.reasonCode)) return null;
      out.reasonCode = b.reasonCode;
    }
    if (b.tell === true) out.tell = true;
    if (b.kind === 'credit' && b.fromBank === true) out.fromBank = true;
    // 04:25 answer 5: a refund on an invoice still open can also take the amount off what's owed.
    if (b.kind === 'refund' && b.alsoLower === true) out.alsoLower = true;
  }
  if (b.kind === 'void' && b.tell === true) out.tell = true;
  // Cycle 4, B25: lower what's owed on a sent invoice (Stripe's credit note on an open invoice): the amount, why picked
  // (refundTell's LOWER_REASONS, never the refund's), and whether to email the credit note.
  if (b.kind === 'lower') {
    const amount = strictMinor(b.amount);
    if (amount == null) return null;
    out.amount = amount;
    if (b.reasonCode != null && b.reasonCode !== '') {
      if (!lowerReasonCode(b.reasonCode)) return null;
      out.reasonCode = b.reasonCode;
    }
    if (b.tell === true) out.tell = true;
  }
  return out;
}

/**
 * The coach's own billing, with the server's key and Stripe. `coach` is the caller's own coach row; every invoice acted
 * on must be theirs. Shared by the handler, the nightly round and the tests (tests/performance/billing-path.test.mjs).
 */
/**
 * An organisation invoice's own names (its record's name and its billing profile's legal name), so an email greets its
 * billing contact by name and never a company cut to its first word (cycle 4, B34; refundTell's greetName).
 */
export async function orgNamesOf(server, inv, coachId = null) {
  if (!inv?.organisation_id) return [];
  const names = [];
  try {
    const { data: o } = await server.from('organisations').select('name').eq('id', inv.organisation_id).maybeSingle();
    if (o?.name) names.push(o.name);
    let q = server.from('org_billing_profiles').select('legal_name').eq('organisation_id', inv.organisation_id);
    if (coachId) q = q.eq('coach_id', coachId);
    const { data: profiles } = await q;
    for (const p of profiles || []) if (p?.legal_name) names.push(p.legal_name);
  } catch { /* nothing known: the payer's name is used as it is */ }
  return names;
}

export function billing({ server, stripe, coach, now = () => new Date(), db = server, env = {}, origin = 'https://portal.theclarityproject.co.uk', send = sendAs }) {
  const today = (zone) => dayIn(isZone(zone) ? zone : 'Europe/London', now());
  const mine = async (table, id) => {
    const { data } = await server.from(table).select('*').eq('id', id).maybeSingle();
    if (!data || data.coach_id !== coach.id) { const e = new Error('That isn’t yours.'); e.status = 403; throw e; }
    return data;
  };
  /**
   * Drafting a later reminder retires every earlier one not sent and not being sent (the Stage D break-it tester: two
   * drafts on one invoice, or the 7-day one offered after the 14-day one went). 061 keeps no retired mark, so the
   * draft is removed, as a paid invoice's unsent drafts are; currentReminders ignores any left by a race.
   */
  /** 128's two ids on a credit note; quietly nothing on a database before 128 (stripe_id keeps one of them there). */
  const keepIds = async (noteId, ids) => {
    const clean = Object.fromEntries(Object.entries(ids).filter(([, v]) => v));
    if (!Object.keys(clean).length) return;
    try { await server.from('credit_notes').update(clean).eq('id', noteId); } catch { /* before 128 */ }
  };
  /** A credit note's row as kept (B420): the coach's page notes it at once; null when it can't be read. */
  const keptNote = async (noteId) => {
    try { const { data } = await server.from('credit_notes').select('*').eq('id', noteId).eq('coach_id', coach.id).maybeSingle(); return data || null; } catch { return null; }
  };
  const retireEarlier = async (invoiceId, stage) => {
    await server.from('invoice_reminders').delete().eq('invoice_id', invoiceId).lt('stage', stage).is('sent_at', null).is('sending_at', null);
  };

  /** The payer of an agreement's invoices: the client, or the organisation's finance contact for a funded client. */
  async function payerOf(agreement, terms) {
    const { data: profile } = await server.from('client_profiles').select('id, name, email, time_zone, organisation_id').eq('id', agreement.profile_id).maybeSingle();
    if (!terms.fundedBy) return { name: profile?.name || '', email: profile?.email || '', zone: profile?.time_zone || null, profile };
    const { data: contacts } = await server.from('organisation_contacts').select('*').eq('organisation_id', profile?.organisation_id || agreement.organisation_id || '');
    const finance = (contacts || []).find((c) => /finance|invoice/i.test(`${c.role || ''} ${c.roles || ''}`)) || (contacts || [])[0] || null;
    return { name: finance?.name || terms.fundedBy, email: finance?.email || '', zone: profile?.time_zone || null, profile };
  }

  const ownerOnly = () => { if (coach.role !== 'owner') { const e = new Error('Only the owner can do that.'); e.status = 403; throw e; } };

  // One answer for "doesn't exist" and "isn't yours", so nothing can be learnt by asking (break-it tester, 6b run 2).
  const notYours = (what) => { const e = new Error(`That ${what} isn’t yours.`); e.status = 403; return e; };
  /**
   * Whether an organisation is tied to the coach: one of their own clients works there, or one of their own leads,
   * agreements or (the owner's alone, 052) the account map's deals names it, or the owner set it up himself (026).
   */
  async function orgIsMine(orgId) {
    const has = async (q) => { const { data } = await q.limit(1); return Boolean(data?.length); };
    if (await has(server.from('client_profiles').select('id').eq('organisation_id', orgId).eq('coach_id', coach.id).is('merged_into', null))) return true;
    if (await has(server.from('coach_leads').select('id').eq('organisation_id', orgId).eq('coach_id', coach.id))) return true;
    if (await has(server.from('agreements').select('id').eq('organisation_id', orgId).eq('coach_id', coach.id))) return true;
    if (coach.role !== 'owner') return false;
    if (await has(server.from('organisation_deals').select('id').eq('organisation_id', orgId))) return true;
    // 026: only the owner sets an organisation up, so one he made is his.
    return Boolean(coach.user_id) && has(server.from('organisations').select('id').eq('id', orgId).eq('created_by', coach.user_id));
  }

  /** Who a one-off invoice or a bank payment is from: the coach's own client or an organisation, never anyone else's. */
  async function whoFor(asked) {
    // An organisation billed for one of the coach's clients (follow-up 17, item 3): the organisation pays, the client
    // stays on the invoice so its email says whose coaching it is.
    if (asked.profileId && asked.organisationId) {
      const { data: p } = await server.from('client_profiles').select('id, coach_id, merged_into, name, email, time_zone, organisation_id, sector').eq('id', asked.profileId).maybeSingle();
      if (!p || p.coach_id !== coach.id || p.merged_into) throw notYours('client');
      const org = await whoFor({ organisationId: asked.organisationId });
      return { ...org, profile: p, zone: p.time_zone || org.zone };
    }
    if (asked.profileId) {
      const { data: p } = await server.from('client_profiles').select('id, coach_id, merged_into, name, email, time_zone, organisation_id, sector').eq('id', asked.profileId).maybeSingle();
      if (!p || p.coach_id !== coach.id || p.merged_into) throw notYours('client');
      return { profile: p, name: p.name, email: p.email, zone: p.time_zone, sector: p.sector, organisationId: p.organisation_id };
    }
    if (asked.organisationId) {
      // Checked before anything about it is read back.
      if (!(await orgIsMine(asked.organisationId))) throw notYours('organisation');
      // select('*'): 098's billing contact and email when they're there, the record as before when not.
      const { data: o } = await server.from('organisations').select('*').eq('id', asked.organisationId).maybeSingle();
      if (!o) throw notYours('organisation');
      const { data: contacts } = await server.from('organisation_contacts').select('*').eq('organisation_id', o.id);
      const { data: profile } = await server.from('org_billing_profiles').select('*').eq('coach_id', coach.id).eq('organisation_id', o.id).maybeSingle();
      // Where its invoices go: one rule with the agreements' (follow-up 16's orgBillTo): the billing profile's invoices
      // email, else the record's billing email, else a contact for invoices, else its first contact (follow-up 17).
      const to = orgBillTo({ organisation: o, profile, contacts: contacts || [] });
      return { organisation: o, name: to.contact || to.name || o.name, email: to.email || '', zone: o.time_zone || null, sector: o.sector, organisationId: o.id };
    }
    return { name: asked.payerName, email: '', zone: null, sector: null, organisationId: null };
  }

  return {
    /** Add bank payment (owner): a payment made straight to the bank, counted on the day it arrived, marked Added by you. */
    async bankPayment(asked) {
      ownerOnly();
      const who = await whoFor(asked);
      // B198 (cycle 23): a payment picked against one of the payer's open invoices settles it, as Xero's bank
      // reconciliation does: through Mark as settled's own path (the pending mark, then the server's round marks it paid
      // in Stripe and keeps the one payment), on the day it arrived. A payment in pounds must be what's owed; one on an
      // invoice in another currency is what landed in pounds.
      if (asked.invoiceId) {
        const inv = await mine('invoices', asked.invoiceId);
        const payer = asked.organisationId ? { kind: 'org', id: asked.organisationId } : { kind: 'person', id: asked.profileId };
        // B198 part payments (cycle 25; NEXT.md 9 Dec 08:22, Xero and Stripe Invoicing): less than what's owed goes
        // against the invoice, which stays open for the rest; more settles it, and the rest goes to another of their
        // open invoices or is kept as credit, as picked.
        const restInv = asked.restInvoiceId ? await mine('invoices', asked.restInvoiceId) : null;
        const refused = settleRefusal(inv, payer, asked.amount, asked.restCredit ? 'credit' : restInv);
        if (refused) throw calm(400, refused);
        const fit = paymentFit(inv, asked.amount);
        if (fit === 'part') {
          const part = await this.partPayment(inv, asked.amount, asked.arrivedOn, who);
          return { id: null, settles: null, number: shownInvoiceNumber(inv), status: 'sent', owedMinor: part.owedMinor };
        }
        const owedHere = owedMinor(inv);
        const settled = await this.markSettled(inv.id, currencyOf(inv) === 'GBP' ? null : asked.amount, { paidOn: asked.arrivedOn, method: 'bank_transfer', zone: 'Europe/London' });
        const out = { id: null, settles: inv.id, number: shownInvoiceNumber(inv), status: settled.status, owedMinor: 0 };
        if (fit !== 'over') return out;
        const rest = asked.amount - owedHere;
        if (restInv) {
          if (paymentFit(restInv, rest) === 'whole') {
            const also = await this.markSettled(restInv.id, null, { paidOn: asked.arrivedOn, method: 'bank_transfer', zone: 'Europe/London' });
            return { ...out, rest: { number: shownInvoiceNumber(restInv), settles: restInv.id, status: also.status, owedMinor: 0 } };
          }
          const part = await this.partPayment(restInv, rest, asked.arrivedOn, who);
          return { ...out, rest: { number: shownInvoiceNumber(restInv), settles: null, status: 'sent', owedMinor: part.owedMinor } };
        }
        // Kept as credit: a payment from them settling nothing, named so.
        const { data: credit, error: creditError } = await server.from('payments').insert({
          coach_id: coach.id, amount_minor: rest, currency: 'GBP', landed_gbp_minor: rest, added_by_coach: true, paid_at: new Date(`${asked.arrivedOn}T12:00:00Z`).toISOString(),
          profile_id: who.profile?.id || null, organisation_id: who.organisationId || null, payer_name: who.organisation?.name || who.profile?.name || null,
          sector: asked.sector || who.sector || null, what_for: `Credit from a payment on ${shownInvoiceNumber(inv) || 'an invoice'}`, method: 'bank_transfer',
        }).select('id').maybeSingle();
        if (creditError) throw creditError;
        return { ...out, rest: { credit: rest, id: credit?.id || null } };
      }
      // Noon in London on the day it arrived, so the day never moves whichever zone reads it.
      const paidAt = new Date(`${asked.arrivedOn}T12:00:00Z`).toISOString();
      const { data, error } = await server.from('payments').insert({
        coach_id: coach.id, amount_minor: asked.amount, currency: 'GBP', landed_gbp_minor: asked.amount, added_by_coach: true, paid_at: paidAt,
        profile_id: who.profile?.id || null, organisation_id: who.organisationId || null, payer_name: who.organisation?.name || who.profile?.name || asked.payerName,
        // A receipt only from the caller's own folder of coach-files (062 checks the shape; the folder is checked here).
        sector: asked.sector || who.sector || null, what_for: asked.whatFor,
        receipt_path: asked.receiptPath && coach.user_id && asked.receiptPath.startsWith(`${coach.user_id}/`) ? asked.receiptPath : null,
      }).select('id').maybeSingle();
      if (error) throw error;
      return { id: data?.id || null };
    },

    /**
     * B334 (cycle 29; "Payment added" with Undo, as every other save): the payment Add bank payment just kept, taken out
     * again. Only the coach's own, added by them, settling no invoice, within 10 minutes of being added; a payment that
     * settled an invoice is undone through settle_undo inside its 12 seconds instead.
     */
    async undoBankPayment(paymentId) {
      ownerOnly();
      const { data: row } = await server.from('payments').select('*').eq('id', paymentId).maybeSingle();
      if (!row || row.coach_id !== coach.id || !row.added_by_coach || row.invoice_id) throw calm(404, 'That payment can’t be undone here.');
      const at = Date.parse(row.created_at || '');
      if (Number.isFinite(at) && now().getTime() - at > 10 * 60000) throw calm(409, 'That payment was added a while ago, so it stays. Delete it from its row in Finances.');
      const { error } = await server.from('payments').delete().eq('id', row.id).eq('coach_id', coach.id);
      if (error) throw error;
      return { undone: true };
    },

    /**
     * B198 part payments (cycle 25): a payment in pounds below what an open invoice owes, made to the coach's bank. It
     * is kept against the invoice (its payment, and the invoice's paid_minor), and Stripe is asked for a credit note
     * before payment for that amount, so Stripe's own page asks for only what's still to pay. The invoice stays sent:
     * its reminders carry on, each asking for what's left (owedMinor). The payment that pays the rest settles it.
     */
    async partPayment(inv, amount, arrivedOn, who = {}) {
      const before = Number(inv.paid_minor) || 0;
      const owed = owedMinor(inv);
      if (!(amount > 0 && amount < owed)) throw calm(400, `That invoice has ${moneyWords(owed, 'GBP')} still to pay.`);
      if (inv.stripe_invoice_id) {
        await stripe.creditNote({ invoice: inv.stripe_invoice_id, amount, memo: `Part payment by bank transfer, ${dayKeyWords(arrivedOn, { year: true })}` }, `part_payment:${inv.id}:${before}:${amount}`);
      }
      const { data: moved, error: moveError } = await server.from('invoices').update({ paid_minor: before + amount, updated_at: now().toISOString() })
        .eq('id', inv.id).eq('paid_minor', before).eq('status', 'sent').select('id');
      if (moveError) throw moveError;
      if (!moved?.length) throw calm(409, 'That invoice changed a moment ago. Open it again and add the payment.');
      const { error } = await server.from('payments').insert({
        invoice_id: inv.id, coach_id: coach.id, amount_minor: amount, currency: 'GBP', landed_gbp_minor: amount, added_by_coach: true,
        paid_at: new Date(`${arrivedOn}T12:00:00Z`).toISOString(), method: 'bank_transfer',
        ...(who?.profile?.id ? { profile_id: who.profile.id } : {}), ...(who?.organisationId ? { organisation_id: who.organisationId } : {}),
      });
      if (error) throw error;
      return { owedMinor: owed - amount };
    },

    /** An invoice of the caller's as the database has it now (handed back after New invoice and Send), or null. */
    /** B266: an invoice's kept PDF for Download, { pdf: base64, fileName }; the coach's own invoices only. */
    async invoicePdfFile(id) {
      const inv = await mine('invoices', id);
      if (!['sent', 'paid', 'void', 'uncollectible'].includes(inv.status)) throw calm(409, 'That invoice isn’t sent yet, so it has no PDF.');
      const made = await keptInvoicePdf(server, inv);
      return { pdf: Buffer.from(made.bytes).toString('base64'), fileName: made.fileName };
    },

    /** A credit note's row as kept (B420), for the page to show it at once; null when it can't be read. */
    async creditNoteRow(id) {
      return keptNote(id);
    },

    async invoiceRow(id) {
      try { return await mine('invoices', id); } catch { return null; }
    },

    /**
     * New invoice (owner): a one-off invoice in Stripe, saved as a draft or sent at once; due in 14 or 30 days or on
     * receipt. Its lines (follow-up 14) are one Stripe invoice item each, with its quantity and unit price; what it's for
     * rides on the first line (invoiceWhatFor) and is Stripe's memo. Its due day is set at Send (dueDate.js).
     */
    async oneOff(asked) {
      ownerOnly();
      const who = await whoFor(asked);
      // Checked before anything is made in Stripe.
      const fromEngagement = asked.engagementId ? await this._engagementSources(asked, who) : null;
      const days = daysForChoice(asked.due) ?? 30;
      // A fresh key for each press: a draft has no number until it is sent (follow-up 5, item 6), so a retry is a new request.
      const idem = `one_off:${coach.id}:${randomUUID()}`;
      // A client's own Stripe customer (097, kept by the Stripe history import) when the client settles it themselves;
      // an organisation's invoice is named by the organisation (follow-up 17).
      const own = !who.organisation ? await clientCustomerOf(server, who.profile?.id) : null;
      const customer = own ? { id: own } : await stripe.customer({ name: who.organisation?.name || who.name, email: who.email, metadata: { profile_id: who.profile?.id || '', organisation_id: who.organisationId || '' } }, `${idem}:customer`);
      const lines = asked.lines || cleanLines([{ description: '', quantity: 1, unitMinor: asked.amount }], asked.whatFor);
      const total = linesTotal(lines);
      const inv = await stripe.draftInvoice({ customer: customer.id, currency: asked.currency, daysUntilDue: Math.max(days, 1), lines,
        description: asked.whatFor, metadata: { kind: 'one_off' } }, idem);
      const { data: row, error } = await server.from('invoices').insert({
        coach_id: coach.id, profile_id: who.profile?.id || null, organisation_id: who.organisationId || null, stripe_invoice_id: inv.id,
        stripe_customer_id: customer.id, kind: 'one_off', status: 'draft', currency: asked.currency, lines, total_minor: total, terms_days: days,
        settles_to: who.organisation ? 'organisation' : 'client', payer_name: who.name, payer_email: who.email || null, payer_zone: who.zone || null,
        sector: asked.sector || who.sector || null, ...(fromEngagement ? { engagement_id: asked.engagementId } : {}), ...(asked.part ? { engagement_part: asked.part } : {}),
      }).select('id').maybeSingle();
      if (error) { await stripe.void(inv.id).catch(() => {}); throw error; }
      // Each session on one live invoice only (065's unique index): one already on another is refused and nothing is kept.
      if (fromEngagement?.sessions.length) {
        const claimed = await server.from('invoice_sources').insert(fromEngagement.sessions.map((x) => ({ coach_id: coach.id, invoice_id: row.id, session_id: x.id, minutes: Number(x.minutes) || 60, ...(asked.share ? { share: asked.share } : {}) })));
        if (claimed.error) {
          await server.from('invoices').delete().eq('id', row.id);
          await stripe.void(inv.id).catch(() => {});
          throw calm(409, 'One of these sessions is on another invoice already, so nothing was drafted. Open the client to see it.');
        }
      }
      if (!asked.send) return { id: row.id, number: null, status: 'draft' };
      const sent = await this.send(row.id);
      // NEXT.md 10 Dec 02:22 answer 3 (Stripe sets a customer's currency once): a client's first invoice to themselves
      // saves its currency to them (189), so their next New invoice opens in it. Kept only when none is saved yet; before
      // 189 runs the column isn't there and nothing changes.
      if (!who.organisation && who.profile?.id && !who.profile.currency) {
        await server.from('client_profiles').update({ currency: asked.currency }).eq('id', who.profile.id).is('currency', null).then(() => {}, () => {});
      }
      return { id: row.id, number: sent.number || null, status: 'sent' };
    },

    /**
     * An invoice drafted from an engagement (follow-up 17, item 3): the engagement must be the caller's own and for the
     * client (or organisation) the invoice is for, a package up front invoiced only once, and every session named must be
     * the engagement's, count as used, and not be on a live invoice already. Answers { sessions }.
     */
    async _engagementSources(asked, who) {
      const { data: e } = await server.from('engagements').select('*').eq('id', asked.engagementId).maybeSingle();
      if (!e || e.coach_id !== coach.id) throw notYours('engagement');
      if (who.profile && e.profile_id && e.profile_id !== who.profile.id) throw notYours('engagement');
      if (!who.profile && who.organisationId && e.organisation_id !== who.organisationId) throw notYours('engagement');
      // 114: a split's share only for an engagement the organisation and the client share; its organisation the payer.
      if (asked.share && !(Number(e.split_percent) >= 1 && e.organisation_id && (asked.share !== 'organisation' || e.organisation_id === who.organisationId))) throw notYours('engagement');
      // B462 (cycle 35): a split engagement is invoiced share by share, never its whole to one payer.
      if (!asked.share && splitPercentOf(e)) throw calm(409, 'This client is funded with an organisation, so each share is invoiced on its own. Open the client to see both.');
      if (!asked.sessionIds.length) {
        // A part (114) is invoiced once for each payer; an older ask with no part is the package, invoiced once.
        // B531 (cycle 39): a void let go ("Let them go", waived_at) is still invoiced, as the page says (B516's
        // stillInvoiced), so a direct request never invoices it again; one voided to "Invoice them again later" isn't.
        let q = server.from('invoices').select('id, status, waived_at, engagement_part, settles_to').eq('engagement_id', e.id);
        if (asked.part && asked.part !== 'package') q = q.eq('engagement_part', asked.part);
        else if (asked.part) q = q.or('engagement_part.is.null,engagement_part.eq.package');
        const { data: before } = await q.limit(200);
        const same = (before || []).filter((i) => stillInvoiced(i) && (!asked.share || !i.settles_to || i.settles_to === asked.share));
        if (same.length) throw calm(409, asked.part && asked.part !== 'package' ? 'This invoice has been made already. Open the client to see it.' : 'This package has been invoiced already. Open the client to see it.');
        return { engagement: e, sessions: [] };
      }
      const { data: rows } = await server.from('coach_sessions').select('id, coach_id, profile_id, engagement_id, outcome, waived, minutes').in('id', asked.sessionIds);
      const ok = (x) => x.coach_id === coach.id && (x.engagement_id ? x.engagement_id === e.id : x.profile_id === e.profile_id)
        && (x.outcome === 'held' || x.outcome === 'no_show' || (x.outcome === 'late_cancel' && !x.waived));
      if ((rows || []).length !== asked.sessionIds.length || !(rows || []).every(ok)) throw notYours('session');
      return { engagement: e, sessions: rows };
    },

    /**
     * The organisation that settles an agreement funded by it (agreements rule 12): its billing profile's legal name,
     * invoices email, payment terms and purchase order (the sponsor's, the terms', or the open one), else its finance
     * contact with 30 days.
     */
    async _orgPayer(agreement, version) {
      const t = version?.terms || {};
      // The organisation chosen for this agreement (follow-up 16): the builder's pick ("Which organisation?", which a
      // coaching agreement's own organisation_id, copied from the client's profile, never followed), the agreement's
      // own, the engagement it sets out (098: the organisation funding it), then the client's profile.
      const picked = t.funder === 'org' && typeof t.organisationId === 'string' && t.organisationId ? t.organisationId : null;
      let orgId = picked || agreement.organisation_id || null;
      if (!orgId && agreement.engagement_id) {
        const { data: e } = await server.from('engagements').select('*').eq('id', agreement.engagement_id).maybeSingle();
        orgId = e?.organisation_id || null;
      }
      if (!orgId && agreement.profile_id) {
        const { data: p } = await server.from('client_profiles').select('organisation_id').eq('id', agreement.profile_id).maybeSingle();
        orgId = p?.organisation_id || null;
      }
      // select('*'): 098's billing contact and email come with it once Tim has run 098, and nothing is asked for before.
      const { data: org } = orgId ? await server.from('organisations').select('*').eq('id', orgId).maybeSingle() : { data: null };
      const { data: profile } = orgId ? await server.from('org_billing_profiles').select('*').eq('coach_id', coach.id).eq('organisation_id', orgId).maybeSingle() : { data: null };
      const { data: contacts } = orgId ? await server.from('organisation_contacts').select('*').eq('organisation_id', orgId) : { data: [] };
      const { data: po } = orgId ? await server.from('purchase_orders').select('number').eq('organisation_id', orgId).eq('coach_id', coach.id).eq('status', 'open').limit(1).maybeSingle() : { data: null };
      const billTo = orgBillTo({ organisation: org, profile, contacts: contacts || [] });
      return {
        name: billTo.name || version?.funded_by || '', email: billTo.email || '', zone: isZone(org?.time_zone) ? org.time_zone : null,
        organisationId: orgId, profile, termsDays: [14, 30, 60].includes(Number(profile?.terms_days)) ? Number(profile.terms_days) : 30,
        poNumber: String(version?.sponsor_po || t.team?.poNumber || t.poNumber || po?.number || '').slice(0, 100) || null,
      };
    },

    /**
     * The agreement's invoices due by today that aren't drafted yet, drafted in Stripe and kept here; never sent. An
     * agreement made by the builder (065: terms.kind) follows the one billing schedule (settling.js's agreementSchedule,
     * agreements rule 12) over all its signed versions: an amendment's price from its day on, the numbers carrying on, a
     * pause moving invoices on; a self-funded client's first is the first payment made at signing (agreement-settle.js),
     * an organisation's first is drafted here on the signing day to the organisation, held for a PO where it needs one.
     * While a newer version waits to be signed, the signed one keeps billing. Reminder pauses (061's
     * invoice_reminder_pauses) pause reminders only: drafting goes on.
     */
    async draft(agreementId) {
      const agreement = await mine('agreements', agreementId);
      if (agreement.status !== 'signed') return { drafted: 0 };
      const { data: all } = await server.from('agreement_versions').select('*').eq('agreement_id', agreement.id);
      const signedAll = (all || []).filter((v) => v.client_signed_at || v.sponsor_signed_at).sort((x, y) => y.version - x.version);
      if (!signedAll.length) return { drafted: 0 };
      if (signedAll.some((v) => v.terms?.kind)) return this._draft065(agreement, all, signedAll[0]);
      const version = (all || []).find((v) => v.version === agreement.current_version);
      if (!version || version.status !== 'signed') return { drafted: 0 };
      const terms = { ...version.terms, total_minor: version.total_minor ?? version.terms?.total_minor, currency: version.currency, fundedBy: version.funded_by };
      const payer = await payerOf(agreement, terms);
      const signedDay = dayIn(isZone(payer.zone) ? payer.zone : 'Europe/London', new Date(version.client_signed_at));
      const planned = invoicesFor(terms, { signedDay });
      const { data: have } = await server.from('invoices').select('instalment_n, status, waived_at').eq('agreement_id', agreement.id).eq('kind', 'instalment');
      // A voided instalment is drafted again, unless it was let go or skipped (waived_at; cycle 5, 22b and DE).
      const due = dueToDraft(planned, (have || []).filter((i) => i.status !== 'void' || i.waived_at).map((i) => i.instalment_n), today(payer.zone));
      return this._draftEach(agreement, version, payer, due.map((p) => ({ ...p, kind: 'instalment', versionId: null })), { bacsOk: false });
    },

    async _draft065(agreement, all, newest) {
      const funded = Boolean(newest.funded_by || newest.terms?.fundedBy || newest.terms?.funder === 'org');
      const payer = funded ? await this._orgPayer(agreement, newest) : await payerOf(agreement, { ...newest.terms, fundedBy: null });
      const zone = isZone(payer.zone) ? payer.zone : 'Europe/London';
      const day = today(zone);
      const plan = agreementSchedule(all, { zone, until: day, agreement }).filter((p) => p.amount > 0 && (funded || p.n > 1));
      const { data: have } = await server.from('invoices').select('instalment_n, status, kind, waived_at').eq('agreement_id', agreement.id);
      // A voided instalment is drafted again, unless it was let go or skipped (waived_at; cycle 5, 22b and DE).
      const taken = (have || []).filter((i) => (i.status !== 'void' || i.waived_at) && i.instalment_n != null && FIRST_KINDS.includes(i.kind)).map((i) => i.instalment_n);
      const due = dueToDraft(plan, taken, day).map((p) => ({
        n: p.n, of: p.of, day: p.day, total: p.amount, kind: p.kind, versionId: p.versionId,
        termsDays: funded ? payer.termsDays : Number(p.terms.dueDays) || 14, settlesTo: funded ? 'organisation' : 'client', poNumber: funded ? payer.poNumber : null,
        lines: [{ description: p.line, amount: p.amount }], currency: newest.currency || p.terms.currency || 'GBP',
      }));
      return this._draftEach(agreement, newest, payer, due, { bacsOk: !funded, funded });
    },

    async _draftEach(agreement, version, payer, due, { bacsOk = false, funded = false } = {}) {
      let drafted = 0;
      // One Stripe customer for the agreement's payer, reused by every instalment (a Bacs Direct Debit belongs to one).
      let known = null;
      const customerFor = async (ag, who, idem) => {
        if (known) return known;
        if (funded && who.profile?.stripe_customer_id) { known = { id: who.profile.stripe_customer_id }; return known; }
        const { data: before } = await server.from('invoices').select('stripe_customer_id, payer_email').eq('agreement_id', ag.id);
        const same = (before || []).find((i) => i.stripe_customer_id && String(i.payer_email || '').toLowerCase() === String(who.email || '').toLowerCase());
        const own = !funded && !same ? await clientCustomerOf(server, ag.profile_id) : null;
        known = same ? { id: same.stripe_customer_id } : own ? { id: own }
          : await stripe.customer({ name: who.name, email: who.email || undefined, metadata: funded ? { organisation_id: who.organisationId || '' } : { profile_id: ag.profile_id || '' } }, `${idem}:customer`);
        return known;
      };
      for (const p of due) {
        // A fresh key each time: a retry after a failed save is a new request to Stripe, never Stripe's "same key, other
        // parameters" refusal (break-it tester, 6b run 1). The CLARITY- number waits for Send (follow-up 5, item 6).
        const idem = `agreement:${agreement.id}:instalment:${p.n}:${randomUUID()}`;
        const currency = p.currency || version.currency;
        const customer = await customerFor(agreement, payer, idem);
        const bacs = DIRECT_DEBIT_ON && bacsOk && currency === 'GBP' && stripe.bacsMethod ? await stripe.bacsMethod(customer.id).catch(() => null) : null;
        const inv = await stripe.draftInvoice({ customer: customer.id, currency, daysUntilDue: p.termsDays, lines: p.lines, poNumber: p.poNumber,
          metadata: { agreement_id: agreement.id, instalment: String(p.n) },
          ...(bacs ? { automatic: true, defaultPaymentMethod: bacs, methods: ['bacs_debit', 'card'] } : funded ? { methods: ['card', 'customer_balance'] } : {}) }, idem);
        const { error } = await server.from('invoices').insert({
          coach_id: coach.id, agreement_id: agreement.id, profile_id: agreement.profile_id || null, organisation_id: payer.organisationId || payer.profile?.organisation_id || null,
          version_id: p.versionId || null, stripe_invoice_id: inv.id, stripe_customer_id: customer.id, kind: p.kind || 'instalment', status: 'draft', currency, lines: p.lines,
          total_minor: p.total, terms_days: p.termsDays, po_number: p.poNumber, settles_to: p.settlesTo, payer_name: payer.name, payer_email: payer.email || null,
          payer_zone: payer.zone || null, instalment_n: p.n,
        });
        // Asked twice at once: the database keeps one (one invoice for each instalment); the other draft is voided in Stripe.
        if (error) { await stripe.void(inv.id).catch(() => {}); continue; }
        drafted += 1;
      }
      return { drafted };
    },

    /**
     * The coach's Send: Stripe finalises the invoice and numbers it (074: Stripe is the only numbering source, counting
     * up at account level with no gaps; the portal's own counter is retired). That number is kept on the invoice at
     * once, then the portal's own invoice email and PDF are made with it (M29: Stripe's own email off). A draft that is
     * never sent has no number. An older invoice numbered by the portal before 074 keeps its number.
     */
    async send(invoiceId, { poNumber = null } = {}) {
      const inv = await mine('invoices', invoiceId);
      if (inv.status !== 'draft') return { status: inv.status, number: shownInvoiceNumber(inv) || null };
      // An organisation that needs a purchase order: held until one is on it (Needs you's PO line; agreements rule 12).
      if (inv.settles_to === 'organisation' && inv.organisation_id && !poNumber && !String(inv.po_number || '').trim()) {
        const { data: prof } = await server.from('org_billing_profiles').select('needs_po').eq('coach_id', coach.id).eq('organisation_id', inv.organisation_id).maybeSingle();
        if (prof?.needs_po) {
          const { data: org } = await server.from('organisations').select('name').eq('id', inv.organisation_id).maybeSingle();
          throw calm(409, `${org?.name || 'They'} needs a purchase order on the invoice. Add the PO number first.`);
        }
      }
      // A purchase order added on Send (Needs you's "Add and send invoice"): on the invoice here and on Stripe's.
      if (poNumber && poNumber !== inv.po_number) {
        await server.from('invoices').update({ po_number: poNumber }).eq('id', inv.id).eq('status', 'draft');
        if (stripe.purchaseOrder) await stripe.purchaseOrder(inv.stripe_invoice_id, poNumber);
        inv.po_number = poNumber;
      }
      // One press at a time (064's send_claimed_at, held for at most 2 minutes): a second press while one is on its way
      // is told it's going, and never finalises or emails it again (break-it tester, follow-up 5).
      const claimedAt = now().toISOString();
      const claim = await server.from('invoices').update({ send_claimed_at: claimedAt }).eq('id', inv.id).eq('status', 'draft')
        .or(`send_claimed_at.is.null,send_claimed_at.lt.${new Date(now().getTime() - 120000).toISOString()}`).select('id');
      const claims = !claim.error; // before 064 there is no column: as before, with no claim
      if (claims && !claim.data?.length) return { status: 'sending', number: shownInvoiceNumber(inv) || null };
      try {
        // One due date everywhere (follow-up 14, dueDate.js): worked out once here and given to Stripe before it's
        // finalised, so Stripe's page, this row (Finances' list) and the email and PDF show the same day.
        const { issuedOn: issued, dueOn: asked } = invoiceDue({ termsDays: termsDaysOf(inv), payerZone: inv.payer_zone, now: now() });
        if (stripe.dueDate) await stripe.dueDate(inv.stripe_invoice_id, stripeDueDate(asked)).catch(() => null);
        // 074 (Tim, 1 Dec, 16:12 to 16:16): Stripe is the only numbering source. Finalised in Stripe (its own invoice
        // email off: M29), Stripe gives the number; it is kept at once, before the email or the PDF is made, so they
        // and every page show that same number. An invoice numbered before 074 keeps its older number.
        let sent;
        try {
          sent = await stripe.finalize(inv.stripe_invoice_id);
        } catch (e) {
          // Finalised already (an earlier press whose kept number or email didn't land): read it again from Stripe. A
          // draft Stripe still has is a real refusal, and the invoice stays a draft with no number (break-it tester).
          const there = stripe.retrieve ? await stripe.retrieve('invoice', inv.stripe_invoice_id).catch(() => null) : null;
          if (!there || !there.status || there.status === 'draft') throw e;
          sent = there;
        }
        const number = await this._keepStripeNumber(inv, sent);
        // Stripe's own day, once finalised, should it ever differ (a due date it didn't take): the one day everywhere.
        const dueOn = dueDayOfStripe(sent.due_date) || asked;
        // Only an email that went counts as sent (as before): one that didn't leaves the invoice to send again.
        // Emailed only while Stripe holds it open to settle (one finalised and settled or voided since is never sent as
        // due: the functionality tester, 1 Dec).
        const asSent = { ...inv, stripe_number: number, issued_on: issued, due_on: dueOn, hosted_url: sent.hosted_invoice_url || inv.hosted_url || null, status: 'sent' };
        // B266: its PDF is made once, here, and kept (coach-files, `pdf_path`): the email carries it, and every Download
        // (the coach's and the client's) gives the same file. A PDF that can't be made or kept never stops the send.
        const pdf = await keptInvoicePdf(server, asSent).catch(() => null);
        const emailed = sent.status && sent.status !== 'open' ? 'skipped'
          : await this._invoiceEmail(asSent, pdf);
        if (emailed === 'failed') {
          await server.from('invoices').update({ hosted_url: sent.hosted_invoice_url || null, issued_on: issued, due_on: dueOn }).eq('id', inv.id).in('status', ['draft', 'sent']);
          const err = new Error('It’s ready in Stripe, but its email didn’t go. Press Send again.');
          err.status = 502;
          throw err;
        }
        // Kept whether the row is still a draft or Stripe's own "finalised" message marked it sent first (that race left
        // live's row with no due day, follow-up 14); never over a row settled since.
        await server.from('invoices').update({ status: 'sent', sent_at: now().toISOString(), issued_on: issued, due_on: dueOn,
          hosted_url: sent.hosted_invoice_url || null, updated_at: now().toISOString() }).eq('id', inv.id).in('status', ['draft', 'sent']);
        return { status: 'sent', number, emailed: emailed === 'sent', ...(emailed === 'no_address' ? { noEmail: true } : {}) };
      } finally {
        if (claims) await server.from('invoices').update({ send_claimed_at: null }).eq('id', inv.id).eq('send_claimed_at', claimedAt);
      }
    },

    /**
     * Stripe's number for a finalised invoice, kept on the portal's row once (074): from Stripe's answer, never made
     * here. An invoice numbered before 074 keeps its older CLARITY- number. With no number from Stripe it stays unsent,
     * so nothing ever goes out numberless (Stripe numbers every finalised invoice; the webhook keeps it too).
     */
    async _keepStripeNumber(inv, stripeInvoice) {
      const older = shownInvoiceNumber({ number: inv.number });
      if (inv.stripe_number) return inv.stripe_number;
      const given = String(stripeInvoice?.number || '').trim();
      if (!INVOICE_NUMBER.test(given) || given.length > 60) {
        if (older) return older;
        const e = new Error('Stripe hasn’t numbered this invoice yet. Press Send again in a moment.'); e.status = 502; throw e;
      }
      const kept = await server.from('invoices').update({ stripe_number: given }).eq('id', inv.id).is('stripe_number', null);
      if (kept.error && !/stripe_number/.test(String(kept.error.message || ''))) {
        const e = new Error('That didn’t send. Try again in a moment.'); e.status = 502; throw e;
      }
      return given;
    },

    /**
     * The invoice email (M29; Tim, 30 Nov 13:55, word for word): from the coach in the portal's template, its one button
     * straight to Stripe's own page, the PDF attached. To the client, or for an organisation to whoever settles it, with
     * "It's for Sam Reid's coaching, purchase order PO-7781." Answers 'sent', 'skipped' (not the live site), 'no_address'
     * (nowhere to send it: still sent in Stripe, and the coach is told) or 'failed'.
     */
    async _invoiceEmail(inv, kept = null) {
      if (!maySend(env) || !canSend(env)) return 'skipped';
      if (!/^https:\/\//.test(String(inv.hosted_url || ''))) return 'failed';
      // Every column, so 104's cc_email (an assistant copied in) comes when it is there.
      const { data: p } = inv.profile_id ? await server.from('client_profiles').select('*').eq('id', inv.profile_id).maybeSingle() : { data: null };
      const toOrg = inv.settles_to === 'organisation';
      const to = toOrg ? inv.payer_email : (inv.payer_email || p?.email);
      const cc = !toOrg && p?.cc_email ? p.cc_email : null;
      if (!to) return 'no_address';
      const { data: me } = await server.from('coaches').select('full_name, display_first_name, email').eq('id', coach.id).maybeSingle();
      const { invoiceEmail, invoiceForWords } = await import('../../src/lib/email/linkEmails.js');
      // The invoice's kept PDF (B266), the very file every Download gives.
      let files = [];
      try {
        const made = kept || await keptInvoicePdf(server, inv);
        files = [{ filename: made.fileName, content: Buffer.from(made.bytes).toString('base64') }];
      } catch { files = []; }
      const outcome = await send(env, {
        to,
        doc: invoiceEmail({ firstName: greetName({ name: toOrg ? (inv.payer_name || '') : (p?.name || inv.payer_name || ''), toOrganisation: toOrg, orgNames: toOrg ? await orgNamesOf(server, inv, coach.id) : [] }), forWords: invoiceForWords(inv),
          number: shownInvoiceNumber(inv), amountWords: moneyWords(Number(inv.total_minor), inv.currency || 'GBP'), dueDayWords: dueDayEmailWords(inv.due_on, { payerZone: p?.time_zone || inv.payer_zone, now: now() }),
          coachFirst: me?.display_first_name || 'Tim', settleLink: inv.hosted_url, coachee: toOrg ? (p?.name || null) : null, poNumber: toOrg ? (inv.po_number || null) : null }),
        // The sender's name is the coach's full name ("Dr Tim Dutton"), else their first name (follow-up 14).
        fromName: senderName(me), replyTo: me?.email || null, files, ...(cc ? { cc } : {}),
      });
      return outcome === 'sent' ? 'sent' : outcome === 'skipped' ? 'skipped' : 'failed';
    },

    /**
     * Mark as settled (cycle 6, 22a on the server; 127; NEXT.md 8 Dec 08:35 answer 1): checked as the settling itself is,
     * then kept as a pending mark with its moment, 12 seconds on (SETTLE_UNDO_MS). Undo inside them clears it
     * (undoSettle); after them the server settles it (settleDue: asked by pg_cron through /api/billing-settle, and the
     * nightly round), whether or not the tab is still open, as Gmail's Undo send sends from its servers. Stripe isn't
     * asked here at all. A second press while one waits answers the one waiting.
     */
    async markSettled(invoiceId, landedMinor = null, opts = {}) {
      const inv = await mine('invoices', invoiceId);
      if (inv.status === 'paid') return { status: 'paid' };
      const checked = this._settleCheck(inv, landedMinor, opts);
      if (inv.settle_due_at) return { status: 'pending', dueAt: inv.settle_due_at };
      const at = now();
      const dueAt = new Date(at.getTime() + SETTLE_UNDO_MS).toISOString();
      const pending = { paid_on: checked.paidOn || today(checked.zone), method: opts.method || 'bank_transfer', zone: checked.zone,
        ...(checked.landedMinor ? { landed_minor: checked.landedMinor } : {}), asked_at: at.toISOString() };
      const { data: kept, error } = await server.from('invoices').update({ settle_pending: pending, settle_due_at: dueAt })
        .eq('id', inv.id).eq('status', 'sent').is('settle_due_at', null).select('id, settle_due_at');
      // Before 127 runs there is nowhere to keep the mark: settled straight away, as before the Undo (no Undo then).
      if (error && (error.code === '42703' || error.code === 'PGRST204')) return this.paidByHand(inv.id, landedMinor, opts);
      if (error) throw error;
      if (!kept?.length) {
        const { data: again } = await server.from('invoices').select('status, settle_due_at').eq('id', inv.id).maybeSingle();
        if (again?.status === 'paid') return { status: 'paid' };
        if (again?.settle_due_at) return { status: 'pending', dueAt: again.settle_due_at };
        throw calm(409, 'Only an invoice that has been sent can be settled.');
      }
      return { status: 'pending', dueAt: kept[0].settle_due_at || dueAt };
    },

    /**
     * Undo inside the 12 seconds: the pending mark is cleared, only while its moment hasn't come, so a settle the server
     * has started is never half undone. Answers { undone: true }, or { undone: false, settled } when it's too late.
     */
    async undoSettle(invoiceId) {
      const inv = await mine('invoices', invoiceId);
      if (!inv.settle_due_at) return { undone: false, settled: inv.status === 'paid' };
      const { data: cleared } = await server.from('invoices').update({ settle_pending: null, settle_due_at: null })
        .eq('id', inv.id).gt('settle_due_at', now().toISOString()).select('id');
      if (cleared?.length) return { undone: true };
      return { undone: false, settled: true };
    },

    /** Mark as settled's checks, the same before the mark is kept and when it's settled. */
    _settleCheck(inv, landedMinor, { paidOn = null, zone = null } = {}) {
      // Cycle 5, 22a: the day picked (never after today on the coach's clock, never before it was sent) and the way.
      const coachZone = isZone(zone) ? zone : 'Europe/London';
      const coachToday = today(coachZone);
      if (paidOn) {
        const refused = settleDayProblem(paidOn, { today: coachToday, issuedOn: inv.issued_on || null, sentAt: inv.sent_at || null, zone: coachZone });
        if (refused) throw calm(400, refused);
      }
      if (inv.status !== 'sent' || inv.voided_at) { const e = new Error('Only an invoice that has been sent can be settled.'); e.status = 409; throw e; }
      if (currencyOf(inv) !== 'GBP' && !(Number.isInteger(landedMinor) && landedMinor > 0)) { const e = new Error('Type what landed in pounds to carry on.'); e.status = 400; throw e; }
      return { paidOn, zone: coachZone, landedMinor: currencyOf(inv) === 'GBP' ? null : landedMinor };
    },

    /**
     * The coach's pending marks whose moment has come, settled now (127). Each is claimed first by moving its moment a
     * minute on, so two runs never settle it twice; settled, the mark goes with the invoice's paid status. One Stripe
     * refuses waits a minute and is tried again, up to 10 times; a refusal that won't change (voided meanwhile) lets
     * it go, the invoice staying as it is.
     */
    async settleDue() {
      const nowIso = now().toISOString();
      const { data: due } = await server.from('invoices').select('id, settle_pending, settle_due_at').eq('coach_id', coach.id)
        .not('settle_due_at', 'is', null).lte('settle_due_at', nowIso);
      let settled = 0;
      for (const row of due || []) {
        const later = new Date(now().getTime() + 60000).toISOString();
        const { data: claimed } = await server.from('invoices').update({ settle_due_at: later }).eq('id', row.id).eq('settle_due_at', row.settle_due_at).select('id');
        if (!claimed?.length) continue;
        const pend = row.settle_pending || {};
        try {
          await this.paidByHand(row.id, Number.isInteger(pend.landed_minor) ? pend.landed_minor : null, { paidOn: pend.paid_on || null, method: pend.method || null, zone: pend.zone || null });
          settled += 1;
        } catch (e) {
          const tries = (Number(pend.tries) || 0) + 1;
          const letGo = tries >= 10 || (e?.status && e.status < 500 && e.status !== 429);
          await server.from('invoices').update(letGo ? { settle_pending: null, settle_due_at: null } : { settle_pending: { ...pend, tries } })
            .eq('id', row.id).eq('settle_due_at', later);
        }
      }
      return { settled };
    },

    /**
     * The settling itself, once the Undo has had its time ("Add a payment made to your bank"): marked paid in Stripe
     * (out of band) and here, Added by you, and the pending mark cleared with it. An invoice in dollars or euros needs
     * what landed in pounds, as the coach typed it (`landedMinor`, pence); one in pounds landed as its own amount.
     */
    async paidByHand(invoiceId, landedMinor = null, { paidOn = null, method = null, zone = null } = {}) {
      const inv = await mine('invoices', invoiceId);
      if (inv.status === 'paid') {
        if (inv.settle_due_at) await server.from('invoices').update({ settle_pending: null, settle_due_at: null }).eq('id', inv.id);
        return { status: 'paid' };
      }
      const coachZone = this._settleCheck(inv, landedMinor, { paidOn, zone }).zone;
      const coachToday = today(coachZone);
      const currency = currencyOf(inv);
      // What's still owed, less any credit note that lowered it before it was settled (cycle 4, B25; 111).
      const amount = owedMinor(inv);
      await stripe.markPaidByHand(inv.stripe_invoice_id);
      const at = paidOn ? paidAtFor(paidOn, { zone: coachZone, today: coachToday, now: now() }) : now().toISOString();
      // B321 (cycle 29): the payment names who paid, as partPayment's does: the invoice's organisation when it settles to
      // the organisation, else its client. Without it a bank payment settling the rest of an invoice was nobody's.
      await server.from('payments').insert({ invoice_id: inv.id, coach_id: coach.id, amount_minor: amount, currency, landed_gbp_minor: currency === 'GBP' ? amount : landedMinor,
        added_by_coach: true, paid_at: at, method: method || 'bank_transfer', ...paymentPayer(inv) });
      // The pending mark goes with it (127; a database before 127 has no such columns, so they're left out there).
      await server.from('invoices').update({ status: 'paid', paid_at: at, paid_minor: (Number(inv.paid_minor) || 0) + amount, updated_at: at,
        ...('settle_due_at' in inv ? { settle_pending: null, settle_due_at: null } : {}) }).eq('id', inv.id);
      await server.from('invoice_reminders').delete().eq('invoice_id', inv.id).is('sent_at', null);
      // The paid trigger (099) told the coach "<client> settled invoice …"; it was their own Mark as settled, so the note
      // says so and is already read (cycle 3, B20). Best effort: the invoice is settled either way.
      try {
        const { data: who } = inv.profile_id ? await server.from('client_profiles').select('name').eq('id', inv.profile_id).maybeSingle() : { data: null };
        const note = ownSettleNote({ number: shownInvoiceNumber(inv), who: who?.name || inv.payer_name || '' });
        await server.from('coach_notifications').update({ title: note.title, detail: note.detail, read_at: at })
          .eq('item_kind', 'invoice').eq('item_id', inv.id).eq('kind', 'payment').is('read_at', null);
      } catch { /* the note stays as the trigger wrote it */ }
      return { status: 'paid' };
    },

    /**
     * A refund through Stripe, or a credit kept against future work, each with its credit note; never more than was
     * settled. `opts` (Refund and Void, told, 7 Dec): `reasonCode` (picked: its words kept on the credit note before any
     * typed reason, Stripe given its closest own reason), `fromBank` (a credit recording a refund the coach makes from the
     * bank: Stripe's out_of_band_amount, so no balance is kept for them as well) and `tell` (the credit note emailed, its
     * PDF attached, to whoever the invoice went to; live site only).
     */
    async refundOrCredit(invoiceId, kind, amount, reason, opts = {}) {
      const inv = await mine('invoices', invoiceId);
      const { data: notes } = await server.from('credit_notes').select('amount_minor, kind').eq('invoice_id', inv.id);
      // A credit note that lowered it before it was settled (111, B25) gave nothing back, so it never counts here.
      const left = inv.paid_minor - (notes || []).filter((c) => c.kind !== 'lowered').reduce((n, c) => n + Number(c.amount_minor), 0);
      // Cycle 4, B24: up to what was actually settled, a part payment on an invoice still sent included (Stripe refunds
      // the payment it took); never a voided one, never more than was settled.
      const settledSome = inv.status === 'paid' || (inv.status === 'sent' && !inv.voided_at && Number(inv.paid_minor) > 0);
      if (!settledSome || amount > left) { const e = new Error('That’s more than was settled on this invoice.'); e.status = 409; throw e; }
      let pay = null;
      if (kind === 'refund') {
        ({ data: pay } = await server.from('payments').select('stripe_id, added_by_coach, method').eq('invoice_id', inv.id).order('paid_at').limit(1).maybeSingle());
        if (!pay?.stripe_id || pay.added_by_coach) { const e = new Error('This was settled to your bank, so refund it from there and add it as a credit.'); e.status = 409; throw e; }
      }
      const code = reasonCode(opts.reasonCode);
      const picked = reasonWords(code);
      const typed = typeof reason === 'string' && reason.trim() ? reason.trim() : null;
      // The note keeps the picked words (and any typed words after them); a refund from the bank keeps "Refunded from the
      // bank" first, so its PDF and the invoice's rows read it as a refund, never a credit kept.
      const kept = opts.fromBank
        ? `Refunded from the bank${picked ? `: ${picked}` : ''}`
        : ([picked, typed && typed !== 'Refund' && typed !== picked ? typed : null].filter(Boolean).join('. ') || typed);
      // The credit note is kept first, with the invoice locked by the database's own check (never more than was settled),
      // so a refund and a credit pressed at once can't both pass; Stripe is asked only once it's kept, and if Stripe
      // refuses, it goes again (break-it tester, 6b run 1).
      const { data: note, error: keepError } = await server.from('credit_notes')
        .insert({ invoice_id: inv.id, coach_id: coach.id, kind, amount_minor: amount, currency: inv.currency, reason: kept }).select('id, number').maybeSingle();
      if (keepError || !note) { const e = new Error('That’s more than was settled on this invoice.'); e.status = 409; throw e; }
      const idem = `${kind}:${note.id}`;
      // Stripe credit notes for every refund (NEXT.md 21:25, item 3): Stripe keeps a credit note with the invoice as the
      // portal does, never credit_amount (no balance kept for them). refundTell's refundWay says how: the invoice's own
      // charge is refunded by the credit note itself (refund_amount); a bank transfer or a separate payment is refunded
      // as before and the credit note records it (out_of_band_amount); a part payment on an invoice still open is refunded
      // only, as Stripe's credit note there would lower what's owed instead.
      let way = null;
      let stripeNote = null;
      let refundId = null;
      try {
        if (kind === 'refund') {
          const stripeInv = inv.status === 'paid' && inv.stripe_invoice_id && typeof stripe.retrieve === 'function'
            ? await stripe.retrieve('invoice', inv.stripe_invoice_id).catch(() => null) : null;
          way = refundWay({ invoiceStatus: inv.status, method: pay.method, ownCharge: Boolean(stripeInv) && invoicePaymentIntent(stripeInv) === pay.stripe_id });
          const memo = kept || 'Refund';
          if (way === 'credit_note_refund') {
            stripeNote = await stripe.creditNote({ invoice: inv.stripe_invoice_id, amount, memo, reason: stripeCreditReason(code), refundAmount: amount }, idem);
          } else {
            const re = await stripe.refund({ paymentIntent: pay.stripe_id, amount, reason: stripeRefundReason(code), metadata: { credit_note: note.number || '', why: picked || '' } }, idem);
            refundId = re?.id || null;
            await server.from('credit_notes').update({ stripe_id: re.id }).eq('id', note.id);
            await keepIds(note.id, { stripe_refund_id: refundId });
            // The money has gone back: a credit note Stripe won't make is never a reason to say it didn't.
            if (way === 'refund_then_out_of_band') {
              stripeNote = await stripe.creditNote({ invoice: inv.stripe_invoice_id, amount, memo, reason: stripeCreditReason(code), outOfBand: true }, `${idem}:note`).catch(() => null);
            }
          }
        } else {
          stripeNote = await stripe.creditNote({ invoice: inv.stripe_invoice_id, amount, memo: kept || 'Credit', reason: stripeCreditReason(code), outOfBand: opts.fromBank === true }, idem);
        }
      } catch (err) {
        await server.from('credit_notes').delete().eq('id', note.id);
        throw err;
      }
      // Stripe's credit note's id and its own number (CLARITY-0153-CN-01) on the portal's note, so the portal's PDF,
      // email and rows name the one Stripe keeps; the portal's own number stays if Stripe gives none.
      // 128: the refund's id and the credit note's id each in its own field (a credit note that refunds names its refund).
      if (stripeNote?.id) {
        const number = stripeCreditNoteNumber(stripeNote);
        const ids = { stripe_credit_note_id: stripeNote.id, ...(refundId || stripeNote.refund ? { stripe_refund_id: refundId || (typeof stripeNote.refund === 'string' ? stripeNote.refund : stripeNote.refund?.id) || null } : {}) };
        const { error: numberError } = await server.from('credit_notes').update({ stripe_id: stripeNote.id, ...(number ? { number } : {}) }).eq('id', note.id);
        if (!numberError && number) note.number = number;
        else if (numberError && number) await server.from('credit_notes').update({ stripe_id: stripeNote.id }).eq('id', note.id);
        await keepIds(note.id, ids);
      }
      // 04:25 answer 5: what went back while the invoice is still open is owed again; "Also take it off what's owed"
      // then lowers it by the same amount with Stripe's credit note (the lowering path, B25), so it stays as it was.
      let lowered = null;
      if (kind === 'refund' && inv.status === 'sent') {
        await server.from('invoices').update({ owed_back_minor: (Number(inv.owed_back_minor) || 0) + amount, updated_at: now().toISOString() }).eq('id', inv.id).then(() => {}, () => {});
        if (opts.alsoLower) lowered = await this.lowerOwed(inv.id, amount, { reasonCode: null, tell: false, afterRefund: true }).catch(() => null);
      }
      // B420 (cycle 33): the credit note as kept, so the page shows it at once (its title, its row) rather than waiting
      // for the next whole read of the coach's copy, which can take more than 12 seconds when the database is busy.
      const kept0 = await keptNote(note.id);
      const out = { kind, number: note.number || null, ...(kept0 ? { creditNote: kept0 } : {}),
        ...(lowered ? { lowered: { number: lowered.number || null, owedMinor: lowered.owedMinor, ...(lowered.creditNote ? { creditNote: lowered.creditNote } : {}) } } : {}) };
      if (!opts.tell) return out;
      // The money has gone back whatever the email does; the coach is told when it didn't go.
      const emailed = await this._creditNoteEmail(inv, { ...note, kind, amount_minor: amount, currency: inv.currency, reason: kept },
        { code, paymentIntent: pay?.stripe_id || null, byBankTransfer: isBankTransfer(pay?.method) }).catch(() => 'failed');
      return { ...out, ...tellAnswer(emailed) };
    },

    /**
     * Lower what's owed (cycle 4, B25; NEXT.md 8 Dec 00:35 answer 2): a credit note on a sent invoice before it's
     * settled, as Stripe's credit note on an open invoice lowers its amount due. Never the refund path: no refund_amount,
     * no out_of_band_amount, no credit_amount, and nothing goes back. The portal's note (kind 'lowered') is kept first,
     * with the invoice locked by 111's check (never more than is still owed, only while it's sent), then Stripe makes its
     * own; if Stripe refuses, the note goes again. Lowering all that's left of a part-settled invoice settles it, as
     * Stripe marks it paid; all of one nobody has settled is a void instead (lowerState), so it stays one invoice.
     * `opts`: `reasonCode` (LOWER_REASONS), `tell` (the credit note emailed to whoever the invoice went to; live only).
     */
    async lowerOwed(invoiceId, amount, opts = {}) {
      const inv = await mine('invoices', invoiceId);
      if (inv.settle_due_at) throw calm(409, PENDING_SETTLE);
      const state = lowerState(inv);
      if (!state.canLower) { const e = new Error('Only an invoice still owed can be lowered.'); e.status = 409; e.calm = true; throw e; }
      if (amount > state.owed) { const e = new Error(`That’s more than is still owed (${moneyText(state.owed, inv.currency || 'GBP')}).`); e.status = 409; e.calm = true; throw e; }
      if (amount === state.owed && state.wholeIsVoid && !opts.afterRefund) { const e = new Error('That’s all of it, so void the invoice instead.'); e.status = 409; e.calm = true; throw e; }
      const code = lowerReasonCode(opts.reasonCode);
      const kept = lowerReasonWords(code);
      const { data: note, error: keepError } = await server.from('credit_notes')
        .insert({ invoice_id: inv.id, coach_id: coach.id, kind: 'lowered', amount_minor: amount, currency: inv.currency, reason: kept }).select('id, number').maybeSingle();
      if (keepError || !note) { const e = new Error('That’s more than is still owed on this invoice.'); e.status = 409; e.calm = true; throw e; }
      let stripeNote = null;
      try {
        // Only invoice, amount, memo and reason: on an open invoice Stripe's credit note lowers what's due.
        stripeNote = await stripe.creditNote({ invoice: inv.stripe_invoice_id, amount, memo: kept || 'Lowered before it was settled', reason: stripeLowerReason(code) }, `lowered:${note.id}`);
      } catch (err) {
        await server.from('credit_notes').delete().eq('id', note.id);
        throw err;
      }
      if (stripeNote?.id) {
        const number = stripeCreditNoteNumber(stripeNote);
        const { error: numberError } = await server.from('credit_notes').update({ stripe_id: stripeNote.id, ...(number ? { number } : {}) }).eq('id', note.id);
        if (!numberError && number) note.number = number;
        else if (numberError && number) await server.from('credit_notes').update({ stripe_id: stripeNote.id }).eq('id', note.id);
        await keepIds(note.id, { stripe_credit_note_id: stripeNote.id });
      }
      // What's been taken off in all, from the notes themselves (111's trigger keeps the invoice's copy the same).
      const { data: now0 } = await server.from('invoices').select('*').eq('id', inv.id).maybeSingle();
      const { data: loweredNotes } = await server.from('credit_notes').select('amount_minor').eq('invoice_id', inv.id).eq('kind', 'lowered');
      const loweredNow = (loweredNotes || []).reduce((n, c) => n + (Number(c.amount_minor) || 0), 0);
      const after = { ...(now0 || inv), lowered_minor: Math.max(loweredNow, Number(now0?.lowered_minor) || 0) };
      const owed = owedMinor(after);
      let status = after.status;
      if (owed === 0 && after.status === 'sent') {
        // Stripe marks it paid once nothing is due; the portal says so now rather than waiting for its message.
        const at = now().toISOString();
        await server.from('invoices').update({ status: 'paid', paid_at: at, updated_at: at }).eq('id', inv.id).eq('status', 'sent');
        await server.from('invoice_reminders').delete().eq('invoice_id', inv.id).is('sent_at', null);
        status = 'paid';
        // The paid trigger (099) told the coach it was settled; it was their own credit note, so the note is read.
        try {
          await server.from('coach_notifications').update({ read_at: at }).eq('item_kind', 'invoice').eq('item_id', inv.id).eq('kind', 'payment').is('read_at', null);
        } catch { /* the note stays */ }
      }
      const kept0 = await keptNote(note.id);
      const out = { kind: 'lowered', number: note.number || null, owedMinor: owed, status, ...(kept0 ? { creditNote: kept0 } : {}) };
      if (!opts.tell) return out;
      const emailed = await this._loweredEmail(after, { ...note, amount_minor: amount, currency: inv.currency, reason: kept }, { code, owed }).catch(() => 'failed');
      return { ...out, ...tellAnswer(emailed) };
    },

    /** The lowered invoice's credit note emailed: what came off, what's left to settle, Stripe's page, the PDF attached. */
    async _loweredEmail(inv, note, { code = null, owed = 0 } = {}) {
      if (!maySend(env) || !canSend(env)) return 'skipped';
      const who = await this._tellWho(inv);
      if (!who.to) return 'no_address';
      const number = shownInvoiceNumber(inv);
      const currency = note.currency || inv.currency || 'GBP';
      const { invoiceLoweredEmail } = await import('../../src/lib/email/billingEmails.js');
      const { creditNoteFile } = await import('../_agreementPdf.js');
      const made = await creditNoteFile({ number: note.number, issuedOn: dayIn(who.zone, now()), payerName: who.name || inv.payer_name || '',
        invoiceNumber: number || null, amountMinor: Number(note.amount_minor), currency, kind: 'lowered', reason: note.reason || null, owedMinor: owed }, who.zone);
      const files = [{ filename: made.fileName, content: Buffer.from(made.bytes).toString('base64') }];
      const outcome = await send(env, {
        to: who.to,
        doc: invoiceLoweredEmail({ firstName: who.name, coachFirst: who.me?.display_first_name || senderName(who.me), number: note.number, invoiceNumber: number,
          amountWords: moneyWords(Number(note.amount_minor), currency), owedWords: owed > 0 ? moneyWords(owed, currency) : null,
          dueDayWords: owed > 0 && inv.due_on ? dueDayEmailWords(inv.due_on, { payerZone: who.zone, now: now() }) : null, settleLink: inv.hosted_url || null,
          reasonLine: lowerReasonForClient(code), coachee: who.coachee }),
        fromName: senderName(who.me), replyTo: who.me?.email || null, files,
      });
      return outcome === 'sent' ? 'sent' : outcome === 'skipped' ? 'skipped' : 'failed';
    },

    /** The reader of an invoice's refund or void email (refundTell's tellRecipient) and the coach who signs it. */
    async _tellWho(inv) {
      const { data: p } = inv.profile_id ? await server.from('client_profiles').select('name, email, time_zone').eq('id', inv.profile_id).maybeSingle() : { data: null };
      const { data: me } = await server.from('coaches').select('full_name, display_first_name, email').eq('id', coach.id).maybeSingle();
      return { ...tellRecipient({ invoice: inv, client: p, orgNames: await orgNamesOf(server, inv, coach.id) }), zone: isZone(p?.time_zone) ? p.time_zone : isZone(inv.payer_zone) ? inv.payer_zone : 'Europe/London', me };
    },

    /**
     * The credit note emailed (Refund, told): from the coach in the portal's template, its PDF made by src/lib/pdf and
     * attached, to the client or the organisation's billing contact. 'sent', 'skipped' (not the live site), 'no_address'
     * or 'failed'.
     */
    async _creditNoteEmail(inv, note, { code = null, paymentIntent = null, byBankTransfer = false } = {}) {
      if (!maySend(env) || !canSend(env)) return 'skipped';
      const who = await this._tellWho(inv);
      if (!who.to) return 'no_address';
      const number = shownInvoiceNumber(inv);
      // A refund of a bank transfer goes back to their bank (cycle 4, R1), never "to the card".
      const byCard = note.kind === 'refund' && !byBankTransfer;
      const last4 = byCard && paymentIntent && typeof stripe.cardLast4 === 'function' ? await stripe.cardLast4(paymentIntent).catch(() => null) : null;
      const currency = note.currency || inv.currency || 'GBP';
      const { creditNoteEmail } = await import('../../src/lib/email/billingEmails.js');
      const { creditNoteFile } = await import('../_agreementPdf.js');
      const made = await creditNoteFile({ number: note.number, issuedOn: dayIn(who.zone, now()), payerName: who.name || inv.payer_name || '',
        invoiceNumber: number || null, amountMinor: Number(note.amount_minor), currency, kind: note.kind, reason: note.reason || null, cardLast4: last4, byBankTransfer: note.kind === 'refund' && byBankTransfer }, who.zone);
      const files = [{ filename: made.fileName, content: Buffer.from(made.bytes).toString('base64') }];
      const outcome = await send(env, {
        to: who.to,
        doc: creditNoteEmail({ firstName: who.greet, coachFirst: who.me?.display_first_name || senderName(who.me), number: note.number, invoiceNumber: number,
          amountWords: moneyWords(Number(note.amount_minor), currency), how: byCard ? 'card' : 'bank', cardLast4: last4,
          reasonLine: reasonForClient(code), coachee: who.coachee }),
        fromName: senderName(who.me), replyTo: who.me?.email || null, files,
      });
      return outcome === 'sent' ? 'sent' : outcome === 'skipped' ? 'skipped' : 'failed';
    },

    /**
     * Void a sent invoice nobody has settled any of (FM10, 7 Dec; Stripe's own Void): it is no longer owed, Stripe's
     * page stops taking payment, and its reminders not sent yet go. A part-settled one is refused (Stripe can't void
     * it either), so its settled part is refunded instead. Voiding twice answers as voided. `tell` (7 Dec): one email to
     * whoever it went to, saying there's nothing to settle (live site only).
     */
    async voidInvoice(invoiceId, opts = {}) {
      const inv = await mine('invoices', invoiceId);
      if (inv.status === 'void') return { status: 'void' };
      if (inv.settle_due_at) throw calm(409, PENDING_SETTLE);
      if (inv.status !== 'sent') { const e = new Error(inv.status === 'paid' ? 'This invoice is settled, so refund it instead.' : 'Only an invoice that has been sent can be voided.'); e.status = 409; e.calm = true; throw e; }
      if (Number(inv.paid_minor) > 0) { const e = new Error('Part of this invoice is settled, so refund that part instead.'); e.status = 409; e.calm = true; throw e; }
      // Cycle 5, 22b: an agreement's invoice, or one drawn from sessions, asks what happens to them first.
      const { data: srcs } = await server.from('invoice_sources').select('id').eq('invoice_id', inv.id).is('released_at', null).limit(1);
      const asks = Boolean(inv.agreement_id) || Boolean(inv.engagement_id) || Boolean(srcs?.length);
      if (asks && !VOID_SESSIONS.includes(opts.sessions)) throw calm(400, 'Choose what happens to its sessions to carry on.');
      if (inv.stripe_invoice_id) await stripe.void(inv.stripe_invoice_id);
      const at = now().toISOString();
      const letGo = asks && opts.sessions === 'let_go';
      await server.from('invoices').update({ status: 'void', voided_at: at, updated_at: at, ...(letGo ? { waived_at: at } : {}) }).eq('id', inv.id).eq('status', 'sent');
      // Invoiced again later: its sessions are free for the next invoice, and a schedule's instalment is drafted again on
      // the next round (a void never counts as drafted). Let go: they stay as invoiced, and the instalment is never drafted.
      if (asks && opts.sessions === 'again') await server.from('invoice_sources').update({ released_at: at }).eq('invoice_id', inv.id).is('released_at', null);
      await server.from('invoice_reminders').delete().eq('invoice_id', inv.id).is('sent_at', null);
      if (!opts.tell) return { status: 'void' };
      const emailed = await this._voidEmail(inv).catch(() => 'failed');
      return { status: 'void', ...tellAnswer(emailed) };
    },

    /** The void email: one line, to whoever the invoice went to. */
    async _voidEmail(inv) {
      if (!maySend(env) || !canSend(env)) return 'skipped';
      const who = await this._tellWho(inv);
      if (!who.to) return 'no_address';
      const number = shownInvoiceNumber(inv);
      if (!number) return 'failed';
      const { invoiceVoidedEmail } = await import('../../src/lib/email/billingEmails.js');
      const outcome = await send(env, {
        to: who.to,
        doc: invoiceVoidedEmail({ firstName: who.greet, coachFirst: who.me?.display_first_name || senderName(who.me), invoiceNumber: number,
          amountWords: moneyWords(Number(inv.total_minor), inv.currency || 'GBP'), coachee: who.coachee }),
        fromName: senderName(who.me), replyTo: who.me?.email || null,
      });
      return outcome === 'sent' ? 'sent' : outcome === 'skipped' ? 'skipped' : 'failed';
    },

    /**
     * A draft the coach checks before anything else (cycle 2, B5; Stripe Invoicing's draft page: Send, Edit, Delete
     * draft). Only a draft, and never one made from a signed agreement (the agreement sets its invoices).
     */
    async _ownDraft(invoiceId, { agreementOk = false } = {}) {
      const inv = await mine('invoices', invoiceId);
      if (inv.status !== 'draft') throw calm(409, 'This invoice has been sent, so it can’t be changed as a draft.');
      if (inv.agreement_id && !agreementOk) throw calm(409, 'This invoice is drafted from a signed agreement, so it follows the agreement.');
      return inv;
    },

    /**
     * Delete draft: gone from Stripe (a draft can be deleted there) and from the portal, with its sessions free to be
     * invoiced again. Deleting one already gone answers as deleted.
     */
    async deleteDraft(invoiceId) {
      const { data: there } = await server.from('invoices').select('id, coach_id').eq('id', invoiceId).maybeSingle();
      if (!there) return { status: 'deleted' };
      const inv = await this._ownDraft(invoiceId, { agreementOk: true });
      // A signed schedule's instalment is skipped, never deleted (cycle 5, DE): deleting it would only draft it again.
      if (inv.agreement_id && inv.instalment_n != null) throw calm(409, 'This invoice is on the agreement’s schedule, so skip it instead.');
      if (inv.stripe_invoice_id && stripe?.deleteDraft) await stripe.deleteDraft(inv.stripe_invoice_id);
      await server.from('invoice_sources').delete().eq('invoice_id', inv.id);
      await server.from('invoice_reminders').delete().eq('invoice_id', inv.id);
      await server.from('invoices').delete().eq('id', inv.id).eq('status', 'draft');
      return { status: 'deleted' };
    },

    /**
     * Edit a one-off draft: a fresh Stripe draft with the new lines (Stripe's own items replaced as a whole), the old one
     * deleted, and the portal's row updated to match, so Stripe, the list and the PDF never differ.
     */
    async editDraft(asked) {
      const inv = await this._ownDraft(asked.id, { agreementOk: true });
      // Cycle 5, DE: every draft can be edited. One set by a signed agreement or an engagement keeps its agreed lines'
      // quantity, price and currency (only their words change); lines can be added. A one-off is the owner's alone.
      const locked = Boolean(inv.agreement_id || inv.engagement_id);
      if (!locked) ownerOnly();
      if (!locked && inv.kind !== 'one_off') throw calm(409, 'Only a one-off invoice can be edited before it is sent.');
      const currency = locked ? (inv.currency || 'GBP') : asked.currency;
      if (!currency || (locked && asked.currency && asked.currency !== currency)) throw calm(400, 'The currency is set by the agreement, so it stays as it is.');
      const lines = cleanEditLines(asked.lines, asked.whatFor, inv.lines || [], { locked });
      if (!lines) throw calm(400, locked ? 'The agreed lines stay on the invoice, so only their words can change.' : 'Check the lines to carry on.');
      const days = asked.due === 'keep' ? termsDaysOf(inv, 30) : (daysForChoice(asked.due) ?? 30);
      const idem = `edit_draft:${inv.id}:${randomUUID()}`;
      const funded = inv.settles_to === 'organisation';
      const bacs = DIRECT_DEBIT_ON && inv.agreement_id && !funded && currency === 'GBP' && stripe.bacsMethod ? await stripe.bacsMethod(inv.stripe_customer_id).catch(() => null) : null;
      const metadata = inv.agreement_id ? { agreement_id: inv.agreement_id, instalment: String(inv.instalment_n ?? '') }
        : { kind: 'one_off', ...(inv.engagement_id ? { engagement_id: inv.engagement_id } : {}) };
      const fresh = await stripe.draftInvoice({ customer: inv.stripe_customer_id, currency, daysUntilDue: Math.max(days, 1), lines,
        description: asked.whatFor, metadata, poNumber: inv.po_number || null, footer: asked.note || null,
        ...(bacs ? { automatic: true, defaultPaymentMethod: bacs, methods: ['bacs_debit', 'card'] } : funded ? { methods: ['card', 'customer_balance'] } : {}) }, idem);
      const at = now().toISOString();
      const { error } = await server.from('invoices').update({ stripe_invoice_id: fresh.id, currency, lines, total_minor: linesTotal(lines),
        terms_days: days, note: asked.note || null, updated_at: at }).eq('id', inv.id).eq('status', 'draft');
      if (error) { await stripe.deleteDraft?.(fresh.id).catch(() => {}); throw error; }
      if (inv.stripe_invoice_id && stripe.deleteDraft) await stripe.deleteDraft(inv.stripe_invoice_id).catch(() => {});
      return { id: inv.id, status: 'draft' };
    },

    /**
     * Skip this invoice (cycle 5, DE): a signed schedule's draft the coach won't send. Gone from Stripe (a draft is
     * deleted there), kept here as void and waived, so the schedule never drafts that instalment again and no list shows
     * it. Skipping one already skipped answers as skipped.
     */
    async skipDraft(invoiceId) {
      const inv = await mine('invoices', invoiceId);
      if (inv.status === 'void' && inv.waived_at) return { status: 'skipped' };
      if (inv.status !== 'draft') throw calm(409, 'This invoice has been sent, so it can’t be skipped.');
      if (!inv.agreement_id || inv.instalment_n == null) throw calm(409, 'Only an invoice on an agreement’s schedule can be skipped. Delete this draft instead.');
      if (inv.stripe_invoice_id && stripe?.deleteDraft) await stripe.deleteDraft(inv.stripe_invoice_id).catch(() => {});
      const at = now().toISOString();
      await server.from('invoice_reminders').delete().eq('invoice_id', inv.id);
      await server.from('invoices').update({ status: 'void', voided_at: at, waived_at: at, updated_at: at }).eq('id', inv.id).eq('status', 'draft');
      return { status: 'skipped' };
    },

    // ---------------------------------------------------------------- Phase 6b run 3 (065)

    /** A signed agreement of the coach's, its current version and who settles it. */
    async _signed(agreementId) {
      const a = await mine('agreements', agreementId);
      if (a.status !== 'signed') throw calm(409, 'Only a signed agreement can be invoiced.');
      const { data: v } = await server.from('agreement_versions').select('*').eq('agreement_id', a.id).eq('version', a.current_version).maybeSingle();
      const { data: signedV } = v?.status === 'signed' ? { data: v } : await server.from('agreement_versions').select('*').eq('agreement_id', a.id).eq('status', 'signed').order('version', { ascending: false }).limit(1).maybeSingle();
      if (!signedV) throw calm(409, 'Only a signed agreement can be invoiced.');
      const terms = { ...signedV.terms, fundedBy: signedV.funded_by };
      return { a, v: signedV, terms, payer: await payerOf(a, terms), currency: signedV.currency || terms.currency || 'GBP' };
    },

    /** One invoice for a client's agreement, claimed on its sources first (never invoiced twice), drafted in Stripe and sent. */
    async _invoiceAndSend({ a, v, payer, currency, kind, lines, termsDays, sources = [] }) {
      const total = lines.reduce((x, l) => x + l.amount, 0);
      if (!(total > 0)) throw calm(409, 'There’s nothing to invoice.');
      const { data: row, error } = await server.from('invoices').insert({
        coach_id: coach.id, agreement_id: a.id, profile_id: a.profile_id, organisation_id: payer.organisationId || payer.profile?.organisation_id || null, version_id: v.id,
        kind, status: 'draft', currency, lines, total_minor: total, terms_days: Math.min(120, Math.max(1, termsDays || 14)),
        settles_to: v.funded_by ? 'organisation' : 'client', payer_name: payer.name, payer_email: payer.email || null, payer_zone: payer.zone || null,
      }).select('id').maybeSingle();
      if (error || !row) throw error || new Error('invoice');
      if (sources.length) {
        const claimed = await server.from('invoice_sources').insert(sources.map((src) => ({ coach_id: coach.id, invoice_id: row.id, ...src })));
        if (claimed.error) {
          await server.from('invoice_sources').delete().eq('invoice_id', row.id);
          await server.from('invoices').delete().eq('id', row.id);
          throw calm(409, 'One of those coaching sessions is on an invoice already.');
        }
      }
      try {
        const idem = `${kind}:${row.id}`;
        const { data: before } = await server.from('invoices').select('stripe_customer_id').eq('agreement_id', a.id);
        const known = (before || []).find((i) => i.stripe_customer_id)?.stripe_customer_id || (!v.funded_by ? await clientCustomerOf(server, a.profile_id) : null);
        const customer = known ? { id: known } : await stripe.customer({ name: payer.name, email: payer.email, metadata: { profile_id: a.profile_id || '' } }, `${idem}:customer`);
        const inv = await stripe.draftInvoice({ customer: customer.id, currency, daysUntilDue: Math.max(1, termsDays || 14), lines, metadata: { agreement_id: a.id, kind } }, idem);
        const kept = await server.from('invoices').update({ stripe_invoice_id: inv.id, stripe_customer_id: customer.id }).eq('id', row.id);
        if (kept.error) { await stripe.void(inv.id).catch(() => {}); throw kept.error; }
      } catch (e) {
        await server.from('invoice_sources').delete().eq('invoice_id', row.id);
        await server.from('invoices').delete().eq('id', row.id);
        throw e;
      }
      const sent = await this.send(row.id);
      // Stripe's own number, as it gave it (074).
      return { invoiceId: row.id, number: sent.number || null, totalMinor: total, currency };
    },

    /** Invoice from what's delivered (M28 s-n-delivered): the ticked coaching sessions that happened (or count), each once. */
    async deliveredInvoice({ agreementId, sessionIds }) {
      const ctx = await this._signed(agreementId);
      const { terms } = ctx;
      const k = kindOf(terms);
      if (!(k === 'sessions' && terms.settle === 'delivered') && !(k === 'retainer' && terms.retainer?.invoice === 'delivered')) {
        throw calm(409, 'This agreement isn’t invoiced as delivered.');
      }
      const { data: rows } = await server.from('coach_sessions').select('*').in('id', sessionIds);
      const list = (rows || []).filter((x) => x.coach_id === coach.id && x.profile_id === ctx.a.profile_id);
      if (list.length !== sessionIds.length) throw notYours('coaching session');
      if (list.some((x) => !counts(x) || !isOver(x, now().getTime()))) throw calm(409, 'Only coaching sessions that happened, or count as used, can be invoiced.');
      // The same list Needs you drafts from (delivered.js): never a session settled at signing, never one invoiced already.
      const { data: around } = await server.from('coach_sessions').select('*').eq('coach_id', coach.id).eq('profile_id', ctx.a.profile_id);
      const { data: srcs } = await server.from('invoice_sources').select('session_id, released_at').in('session_id', (around || []).map((x) => x.id).slice(0, 1000));
      const zone = ctx.payer.zone || 'Europe/London';
      // The sessions settled at signing are recorded against the first payment (invoice_sources), so no other invoice,
      // an organisation's included, takes them again (the break-it tester, run 3, finding 4).
      const { data: firsts } = await server.from('invoices').select('id, kind, instalment_n, status').eq('agreement_id', ctx.a.id).eq('status', 'paid');
      const firstPaid = (firsts || []).find((i) => FIRST_KINDS.includes(i.kind) && (i.instalment_n ?? 1) === 1);
      if (firstPaid) {
        const live = new Set((srcs || []).filter((x) => !x.released_at).map((x) => x.session_id));
        for (const x of prepaidSessions({ terms, sessions: around || [], profileId: ctx.a.profile_id, zone, now: now().getTime() })) {
          if (live.has(x.id)) continue;
          await server.from('invoice_sources').insert({ coach_id: coach.id, invoice_id: firstPaid.id, session_id: x.id, minutes: Number(x.minutes) || 60 });
        }
      }
      const open = new Set(deliveredToInvoice({ terms, sessions: around || [], sources: srcs || [], profileId: ctx.a.profile_id, zone, now: now().getTime() }).map((x) => x.id));
      const settledLive = new Set((srcs || []).filter((x) => !x.released_at).map((x) => x.session_id));
      if (list.some((x) => settledLive.has(x.id))) throw calm(409, 'One of those coaching sessions is on an invoice already.');
      if (list.some((x) => !open.has(x.id))) throw calm(409, 'One of those coaching sessions was settled when the agreement was signed.');
      const per = perSession(terms);
      const lines = deliveredLines(list.sort((x, y) => Date.parse(x.starts_at) - Date.parse(y.starts_at)), per, zone)
        .map((l) => ({ description: shownInvoiceLine(l.description), amount: l.amount }));
      return this._invoiceAndSend({ ...ctx, kind: 'delivered', lines, termsDays: Number(terms.dueDays) || 14,
        sources: list.map((x) => ({ session_id: x.id, minutes: Number(x.minutes) || 60 })) });
    },

    /** Another block of hours at the same rate (M28 s-n-hours), one at a time. */
    async topUp({ agreementId }) {
      const ctx = await this._signed(agreementId);
      if (kindOf(ctx.terms) !== 'hours') throw calm(409, 'Only a block of hours can be topped up.');
      const { data: open } = await server.from('invoices').select('id, status').eq('agreement_id', ctx.a.id).eq('kind', 'top_up');
      if ((open || []).some((i) => i.status === 'draft' || i.status === 'sent')) throw calm(409, 'A top-up invoice is already waiting to be settled.');
      const t = topUpInvoice(ctx.terms);
      return this._invoiceAndSend({ ...ctx, kind: 'top_up', lines: t.lines, termsDays: Number(ctx.terms.dueDays) || 14 });
    },

    /** What an organisation's invoice is made from, checked: its profile, the ticked rows, the rate, the PO, the evidence. */
    async _orgInvoice(asked) {
      ownerOnly();
      if (!(await orgIsMine(asked.organisationId))) throw notYours('organisation');
      const { data: org } = await server.from('organisations').select('id, name, billing_email').eq('id', asked.organisationId).maybeSingle();
      if (!org) throw notYours('organisation');
      const { data: saved } = await server.from('org_billing_profiles').select('*').eq('coach_id', coach.id).eq('organisation_id', org.id).maybeSingle();
      if (!saved) throw calm(409, `Set up ${org.name}’s billing first.`);
      // This invoice's own supplier number and reference, where the coach typed them (Group D), else the profile's.
      // B510 (cycle 37): sent to the billing profile's invoices email, else the organisation record's billing email, as
      // orgBillTo reads them on the page (agreements rule 35), so a record with only its billing email is never refused.
      const sendTo = String(saved.invoices_email || '').trim() || String(org.billing_email || '').trim() || null;
      const profile = { ...saved, invoices_email: sendTo, ...(asked.supplierNumber ? { supplier_number: asked.supplierNumber } : {}), ...(asked.reference ? { their_reference: asked.reference } : {}) };
      const { data: people } = await server.from('client_profiles').select('id, name, email, organisation_id, coach_id').eq('organisation_id', org.id).eq('coach_id', coach.id);
      const inOrg = new Map((people || []).map((p) => [p.id, p]));
      const rows = [];
      let teams = null;
      // C27-ELENA (176): the exclusions of those who left an agreement (their engagements'), so the server's covered
      // matches the page's. A database before 176 has no such columns: nobody has left, so none.
      const leftOf = async (ids) => {
        if (!ids.length) return [];
        try {
          const { data, error } = await server.from('engagements').select('id, profile_id, invoicing, left_agreement_id, left_agreement_on').in('profile_id', ids).eq('coach_id', coach.id);
          return error ? [] : (data || []).filter((e) => e.left_agreement_id);
        } catch { return []; }
      };
      const teamAgreements = async () => {
        if (!teams) teams = (await server.from('agreements').select('id, profile_id, status, ends_on, ending_on, ending_by').eq('organisation_id', org.id).eq('coach_id', coach.id).eq('kind', 'sponsor')).data || [];
        return teams.filter((x) => !x.profile_id);
      };
      if (asked.sessionIds.length) {
        const { data: ss } = await server.from('coach_sessions').select('*').in('id', asked.sessionIds);
        for (const x of ss || []) {
          if (x.coach_id !== coach.id || !inOrg.has(x.profile_id)) throw notYours('coaching session');
          rows.push({ key: x.id, sessionId: x.id, profileId: x.profile_id, day: dayIn('Europe/London', new Date(x.starts_at)), what: `Coaching session with ${inOrg.get(x.profile_id).name}`, who: inOrg.get(x.profile_id).name, minutes: Number(x.minutes) || 60 });
        }
        if ((ss || []).length !== asked.sessionIds.length) throw notYours('coaching session');
        // A client whose coaching is settled through an agreement of its own (the organisation's on its own schedule, or
        // one the client funded themselves, whatever its status now): never invoiced to the organisation by the hour too
        // (agreements rule 12; the break-it tester, run 3, finding 4).
        const who = [...new Set((ss || []).map((x) => x.profile_id))];
        const { data: own } = who.length ? await server.from('agreements').select('id, profile_id, status, ends_on, ending_on, ending_by').in('profile_id', who).eq('coach_id', coach.id) : { data: [] };
        // And the organisation's own team programmes: their people's sessions are settled through them (F3).
        const ags = [...(own || []), ...(await teamAgreements())];
        const { data: avs } = ags.length ? await server.from('agreement_versions').select('agreement_id, version, status, terms, funded_by, client_signed_at, sponsor_signed_at').in('agreement_id', ags.map((x) => x.id)) : { data: [] };
        const covered = scheduledProfiles(ags, avs || [], people || [], await leftOf(who));
        if ((ss || []).some((x) => onSchedule(covered, x.profile_id, dayIn('Europe/London', new Date(x.starts_at))))) throw calm(409, 'That coaching session is covered by its own agreement, so it isn’t invoiced to the organisation.');
      }
      if (asked.entryIds.length) {
        const { data: es } = await server.from('time_entries').select('*').in('id', asked.entryIds);
        const engIds = [...new Set((es || []).map((e) => e.engagement_id))];
        const { data: engs } = engIds.length ? await server.from('engagements').select('id, profile_id').in('id', engIds) : { data: [] };
        const engProfile = new Map((engs || []).map((e) => [e.id, e.profile_id]));
        for (const e of es || []) {
          if (e.coach_id !== coach.id || !e.ended_at || !inOrg.has(engProfile.get(e.engagement_id))) throw notYours('time entry');
          rows.push({ key: e.id, entryId: e.id, day: dayIn('Europe/London', new Date(e.started_at)), what: e.note || `Work for ${inOrg.get(engProfile.get(e.engagement_id)).name}`,
            who: inOrg.get(engProfile.get(e.engagement_id)).name, minutes: Math.max(0, Math.round((Date.parse(e.ended_at) - Date.parse(e.started_at)) / 60000)) });
        }
        if ((es || []).length !== asked.entryIds.length) throw notYours('time entry');
        // Time for a client whose own agreement settles it is never invoiced to the organisation too (finding 4).
        const whoE = [...new Set((engs || []).map((e) => e.profile_id).filter(Boolean))];
        const { data: ownE } = whoE.length ? await server.from('agreements').select('id, profile_id, status, ends_on, ending_on, ending_by').in('profile_id', whoE).eq('coach_id', coach.id) : { data: [] };
        const agsE = [...(ownE || []), ...(await teamAgreements())];
        const { data: avsE } = agsE.length ? await server.from('agreement_versions').select('agreement_id, version, status, terms, funded_by, client_signed_at, sponsor_signed_at').in('agreement_id', agsE.map((x) => x.id)) : { data: [] };
        const coveredE = scheduledProfiles(agsE, avsE || [], people || [], await leftOf(whoE));
        if ((es || []).some((e) => engProfile.get(e.engagement_id) && onSchedule(coveredE, engProfile.get(e.engagement_id), dayIn('Europe/London', new Date(e.started_at))))) {
          throw calm(409, 'That time is covered by the client’s own agreement, so it isn’t invoiced to the organisation.');
        }
      }
      rows.sort((x, y) => x.day.localeCompare(y.day));
      const { data: sponsor } = await server.from('agreements').select('id, current_version').eq('organisation_id', org.id).eq('coach_id', coach.id).eq('kind', 'sponsor').eq('status', 'signed').limit(1).maybeSingle();
      const { data: sv } = sponsor ? await server.from('agreement_versions').select('terms').eq('agreement_id', sponsor.id).eq('version', sponsor.current_version).maybeSingle() : { data: null };
      const rateMinor = orgRate(profile, sv?.terms, asked.rateMinor);
      const { data: po } = await server.from('purchase_orders').select('number').eq('organisation_id', org.id).eq('coach_id', coach.id).eq('status', 'open').limit(1).maybeSingle();
      const poNumber = asked.poNumber || po?.number || '';
      let evidence = [];
      if (asked.evidenceIds.length) {
        const { data: ev } = await server.from('invoice_evidence').select('*').in('id', asked.evidenceIds);
        if ((ev || []).length !== asked.evidenceIds.length || ev.some((x) => x.coach_id !== coach.id || x.organisation_id !== org.id)) throw notYours('attachment');
        evidence = [...ev].sort((x, y) => x.position - y.position);
      }
      const problems = orgProblems({ orgName: org.name, profile, rows, poNumber, evidence });
      // B89 (cycle 6) and B427 (cycle 33): a session whose client has an engagement this organisation funds, of any kind,
      // with a price of a session is invoiced at that price and currency ("£150 a session"); a price typed on this
      // invoice is for sessions with none, the hourly rate only for the rest. One currency an invoice; never a £0 line.
      // Every column (select *), so a database before 131, 149 or 152 still answers (price_per, length_prices, pro_bono).
      const { data: engs } = await server.from('engagements').select('*').eq('coach_id', coach.id).eq('organisation_id', org.id);
      const priced = pricedLines({ orgName: org.name, rows, engagements: engs || [], organisationId: org.id, rateMinor, sessionPriceMinor: asked.sessionPriceMinor || 0, profileCurrency: profile.currency || 'GBP', timesheet: profile.timesheet });
      if (priced.problem) problems.unshift(priced.problem);
      if (priced.unpriced.length) problems.push(priced.unpriced.some((r) => r.sessionId) ? UNPRICED : 'Add your hourly rate for them first.');
      const { currency, total, lines } = priced;
      // B462: the sessions charged at the organisation's share of a split, claimed for that share only.
      const orgShare = new Set((priced.orgShare || []).map((r) => r.key));
      return { org, profile, rows, rateMinor, poNumber, evidence, problems, currency, total, lines, orgShare };
    },

    /** The evidence's bytes from coach-files, each only from the coach's own folder. */
    async _evidenceBytes(evidence) {
      const out = [];
      for (const ev of evidence) {
        // An attachment that can't be read stops the invoice, never quietly left out (functionality tester, run 3, finding 12).
        if (!coach.user_id || !String(ev.storage_path).startsWith(`${coach.user_id}/`)) throw calm(409, `${ev.file_name || 'An attachment'} can’t be read. Remove it and add it again.`);
        const { data } = await server.storage.from('coach-files').download(ev.storage_path).catch(() => ({ data: null }));
        if (!data) throw calm(409, `${ev.file_name || 'An attachment'} can’t be read. Remove it and add it again.`);
        out.push({ bytes: new Uint8Array(await data.arrayBuffer()), name: ev.file_name });
      }
      return out;
    },

    async _orgPdf(o, { number = null, issuedOn, dueOn = null, bank = null, payUrl = null, keepFacts = null }) {
      const { invoiceFile } = await import('../_agreementPdf.js');
      // Polish 1, Stage C (C2, with C5's rebuilt invoice): Bill to's contact (their finance or invoices contact) and email,
      // who it's from (the coach's full name) and each timesheet row's participant (the line's own detail would only repeat
      // its rate and count, so it is left out). The
      // business's own details (068) are read by invoiceFile itself, never written here.
      const { data: people } = await server.from('organisation_contacts').select('name, role, roles').eq('organisation_id', o.org.id);
      const finance = (people || []).find((c) => /finance|invoice|accounts/i.test(`${c.role || ''} ${c.roles || ''}`));
      const { data: me } = await server.from('coaches').select('full_name, display_first_name').eq('id', coach.id).maybeSingle();
      const facts = {
        number, issuedOn, dueOn: dueOn || orgDueOn(issuedOn, o.profile.terms_days), termsDays: o.profile.terms_days, orgName: o.org.name,
        legalName: o.profile.legal_name, contact: finance?.name || '', email: o.profile.invoices_email || '', address: o.profile.billing_address,
        poNumber: o.poNumber || null, supplierNumber: o.profile.supplier_number, theirReference: o.profile.their_reference,
        coachName: me?.full_name || me?.display_first_name || '',
        lines: o.lines,
        currency: o.currency, bank: bank || bankFor(o.profile.bank_details, o.currency) || null,
        timesheet: o.profile.timesheet ? o.rows.map((r) => ({ day: r.day, what: r.what, who: r.who || '', minutes: r.minutes })) : null,
        // B266/B267 bug a: a sent invoice says how to pay (its own Stripe page); the preview has no page yet.
        payUrl,
      };
      // B267 bug b: the facts it was sent with, kept beside its PDF, so a settled copy is the same invoice PDF made again
      // with the paid wording (api/_invoicePdf.js).
      if (keepFacts) await server.storage.from('coach-files').upload(keepFacts, Buffer.from(JSON.stringify(facts)), { contentType: 'application/json', upsert: true }).catch(() => null);
      return invoiceFile(facts, await this._evidenceBytes(o.evidence));
    },

    /** The one PDF before Send (M28 s-inv-pdf): not numbered yet (numbers are taken at Send). */
    async orgInvoicePreview(asked) {
      const o = await this._orgInvoice(asked);
      if (!o.rows.length) throw calm(409, o.problems[0]);
      // B427: never a PDF with a session left off or at £0 for want of its price.
      const unpriced = o.problems.find((x) => x === UNPRICED || x === 'Add your hourly rate for them first.');
      if (unpriced) throw calm(409, unpriced);
      const pdf = await this._orgPdf(o, { issuedOn: today('Europe/London') });
      return { pdf: Buffer.from(pdf.bytes).toString('base64'), fileName: pdf.fileName, pages: pdf.pages };
    },

    /** The organisation's own Stripe customer and its UK bank transfer details, made once and kept on the profile. */
    async _orgCustomer(o) {
      let customerId = o.profile.stripe_customer_id;
      if (!customerId) {
        const cu = await stripe.customer({ name: o.profile.legal_name || o.org.name, email: o.profile.invoices_email || undefined, metadata: { organisation_id: o.org.id } }, `org:${o.org.id}:${coach.id}:customer`);
        customerId = cu.id;
        await server.from('org_billing_profiles').update({ stripe_customer_id: customerId }).eq('id', o.profile.id).is('stripe_customer_id', null);
        const { data: again } = await server.from('org_billing_profiles').select('stripe_customer_id').eq('id', o.profile.id).maybeSingle();
        customerId = again?.stripe_customer_id || customerId;
      }
      // SP-17: the details in the invoice's own currency (pounds, US dollars or euros), each kept once on the profile.
      const cur = String(o.currency || 'GBP').toUpperCase();
      let bank = bankFor(o.profile.bank_details, cur);
      if (!bank && FUNDING_TRANSFER[cur] && stripe.fundingInstructions) {
        bank = await stripe.fundingInstructions(customerId, cur).catch(() => null);
        if (bank) {
          const kept = withBank(o.profile.bank_details, cur, bank);
          await server.from('org_billing_profiles').update({ bank_details: kept }).eq('id', o.profile.id);
          o.profile.bank_details = kept;
        }
      }
      return { customerId, bank };
    },

    /** The organisation's bank transfer details (funding_details). */
    async fundingDetails({ organisationId }) {
      ownerOnly();
      if (!(await orgIsMine(organisationId))) throw notYours('organisation');
      const { data: org } = await server.from('organisations').select('id, name').eq('id', organisationId).maybeSingle();
      const { data: profile } = await server.from('org_billing_profiles').select('*').eq('coach_id', coach.id).eq('organisation_id', organisationId).maybeSingle();
      if (!org || !profile) throw calm(409, 'Set up their billing first.');
      const cur = String(profile.currency || 'GBP').toUpperCase();
      if (!FUNDING_TRANSFER[cur]) throw calm(409, 'Bank transfer details are for invoices in pounds, US dollars or euros.');
      const { bank } = await this._orgCustomer({ org, profile, currency: cur });
      if (!bank) throw calm(502, 'Stripe didn’t give the bank details yet. Try again in a moment.');
      return { bankDetails: { currency: cur, kind: bank.kind || 'sort_code', accountName: bank.accountName || '', sortCode: bank.sortCode || '', accountNumber: bank.accountNumber || '',
        routingNumber: bank.routingNumber || '', swiftCode: bank.swiftCode || '', bankName: bank.bankName || '', iban: bank.iban || '', bic: bank.bic || '' } };
    },

    /**
     * Send an organisation's invoice (M28 s-inv-sent): only when the profile's needs are met; its sources claimed first;
     * numbered (064's one run), finalised in Stripe with the organisation's own bank transfer details and no Stripe email;
     * the one PDF kept in coach-files and emailed from the coach, Reply-To the coach (live site only).
     */
    async orgInvoiceSend(asked) {
      if (asked.again) return this._orgInvoiceAgain(asked.invoiceId);
      const o = await this._orgInvoice(asked);
      if (o.problems.length) throw calm(409, o.problems[0]);
      if (!o.profile.invoices_email) throw calm(409, `Add ${o.org.name}’s invoices email first.`);
      // Every attachment read before anything is numbered or sent: one that can't be read stops it, in calm words.
      await this._evidenceBytes(o.evidence);
      const termsDays = o.profile.terms_days || 30;
      const { data: row, error } = await server.from('invoices').insert({
        coach_id: coach.id, organisation_id: o.org.id, kind: 'org_hours', status: 'draft', currency: o.currency,
        lines: o.lines.map((l) => ({ description: l.description, amount: l.amount })), total_minor: o.total, terms_days: termsDays,
        po_number: o.poNumber || null, supplier_number: o.profile.supplier_number || null, their_reference: o.profile.their_reference || null,
        timesheet: Boolean(o.profile.timesheet), settles_to: 'organisation', payer_name: o.profile.legal_name || o.org.name, payer_email: o.profile.invoices_email,
      }).select('id').maybeSingle();
      if (error || !row) throw error || new Error('invoice');
      const claimed = await server.from('invoice_sources').insert(o.rows.map((r) => ({ coach_id: coach.id, invoice_id: row.id, session_id: r.sessionId || null, time_entry_id: r.entryId || null, minutes: r.minutes, ...(o.orgShare?.has(r.key) ? { share: 'organisation' } : {}) })));
      if (claimed.error) {
        await server.from('invoice_sources').delete().eq('invoice_id', row.id);
        await server.from('invoices').delete().eq('id', row.id);
        throw calm(409, 'One of those is on an invoice already.');
      }
      let customerId;
      let bank;
      let inv;
      try {
        ({ customerId, bank } = await this._orgCustomer(o));
        inv = await stripe.draftInvoice({ customer: customerId, currency: o.currency, daysUntilDue: termsDays, lines: o.lines.map((l) => ({ description: l.description, amount: l.amount })),
          poNumber: o.poNumber || null, metadata: { organisation_id: o.org.id, kind: 'org_hours' }, methods: ['card', 'customer_balance'], euTransfer: Boolean(bank) }, `org_hours:${row.id}`);
        const kept = await server.from('invoices').update({ stripe_invoice_id: inv.id, stripe_customer_id: customerId }).eq('id', row.id);
        if (kept.error) { await stripe.void(inv.id).catch(() => {}); throw kept.error; }
      } catch (e) {
        await server.from('invoice_sources').delete().eq('invoice_id', row.id);
        await server.from('invoices').delete().eq('id', row.id);
        throw e;
      }
      // One due date everywhere (dueDate.js): given to Stripe before it's finalised.
      const days = invoiceDue({ termsDays, payerZone: 'Europe/London', now: now() });
      if (stripe.dueDate) await stripe.dueDate(inv.id, stripeDueDate(days.dueOn)).catch(() => null);
      // Finalised by Stripe, which numbers it (074); the number is kept before the PDF or the email is made.
      const fin = await stripe.finalize(inv.id);
      const number = await this._keepStripeNumber({ ...row, stripe_number: null }, fin);
      const issued = days.issuedOn;
      const due = dueDayOfStripe(fin?.due_date) || days.dueOn;
      const pdf = await this._orgPdf(o, { number, issuedOn: issued, dueOn: due, bank, payUrl: fin?.hosted_invoice_url || null,
        keepFacts: coach.user_id ? orgFactsPath(coach.user_id, row.id) : null });
      const path = coach.user_id ? `${coach.user_id}/finances/invoices/${row.id}.pdf` : null;
      if (path) await server.storage.from('coach-files').upload(path, pdf.bytes, { contentType: 'application/pdf', upsert: true }).catch(() => null);
      const { data: me } = await server.from('coaches').select('full_name, display_first_name, email').eq('id', coach.id).maybeSingle();
      const contact = await server.from('organisation_contacts').select('name, role, roles').eq('organisation_id', o.org.id);
      const finance = (contact.data || []).find((c) => /finance|invoice/i.test(`${c.role || ''} ${c.roles || ''}`));
      const outcome = await send(env, {
        to: o.profile.invoices_email,
        doc: orgInvoiceEmail({ firstName: finance?.name || '', coachFirst: me?.display_first_name || 'Tim', number, amountWords: moneyText(o.total, o.currency),
          dueWords: dayKeyWords(due, { year: true }), orgName: o.org.name, poNumber: o.poNumber || null, fileName: pdf.fileName,
          // B92b: "bank transfer to the details on the invoice" only when the PDF has them; else Stripe's own page.
          payment: pdf.payment !== false, settleLink: fin?.hosted_invoice_url || null }),
        fromName: senderName(me), replyTo: me?.email || null,
        files: [{ filename: pdf.fileName, content: Buffer.from(pdf.bytes).toString('base64') }],
      });
      const at = now().toISOString();
      await server.from('invoices').update({ status: 'sent', sent_at: at, issued_on: issued, due_on: due, hosted_url: fin?.hosted_invoice_url || null,
        pdf_path: path, bank_details: bank || null, ...(outcome === 'sent' ? { emailed_at: at } : {}), updated_at: at }).eq('id', row.id);
      if (o.evidence.length) await server.from('invoice_evidence').update({ invoice_id: row.id }).in('id', o.evidence.map((e) => e.id)).eq('coach_id', coach.id);
      return { invoiceId: row.id, number, fileName: pdf.fileName, sentTo: o.profile.invoices_email, dueOn: due, emailed: outcome === 'sent' };
    },

    /** Send again (M28 s-inv-sent): the same kept PDF, to the same address, from the coach. */
    async _orgInvoiceAgain(invoiceId) {
      ownerOnly();
      const inv = await mine('invoices', invoiceId);
      if (inv.kind !== 'org_hours' || !['sent', 'paid'].includes(inv.status) || !inv.pdf_path || !inv.payer_email) throw calm(409, 'This invoice can’t be sent again from here.');
      if (inv.status === 'paid') throw calm(409, 'This invoice is settled already.');
      const { data: file } = await server.storage.from('coach-files').download(inv.pdf_path);
      if (!file) throw calm(502, 'The invoice’s PDF couldn’t be read. Try again in a moment.');
      const { data: org } = await server.from('organisations').select('name').eq('id', inv.organisation_id).maybeSingle();
      const { data: me } = await server.from('coaches').select('full_name, display_first_name, email').eq('id', coach.id).maybeSingle();
      const fileName = `Invoice ${shownInvoiceNumber(inv)}, ${org?.name || ''}, ${dayKeyWords(inv.issued_on, { year: true }).replace(/^[A-Z][a-z]{2} /, '')}.pdf`;
      // B92b: the kept PDF carries Payment details only when it had a bank to show (the organisation's or the business's).
      const [{ businessDetails }, { hasPaymentDetails }] = await Promise.all([import('../_agreementPdf.js'), import('../../src/lib/pdf/docs/invoice.js')]);
      const payment = hasPaymentDetails(inv.bank_details, await businessDetails());
      const outcome = await send(env, {
        to: inv.payer_email,
        doc: orgInvoiceEmail({ coachFirst: me?.display_first_name || 'Tim', number: shownInvoiceNumber(inv), amountWords: moneyText(inv.total_minor, inv.currency),
          dueWords: dayKeyWords(inv.due_on, { year: true }), orgName: org?.name || '', poNumber: inv.po_number, fileName, payment, settleLink: inv.hosted_url || null }),
        fromName: senderName(me), replyTo: me?.email || null,
        files: [{ filename: fileName, content: Buffer.from(await file.arrayBuffer()).toString('base64') }],
      });
      if (outcome === 'sent') await server.from('invoices').update({ emailed_at: now().toISOString() }).eq('id', inv.id);
      return { invoiceId: inv.id, number: shownInvoiceNumber(inv), fileName, sentTo: inv.payer_email, dueOn: inv.due_on, emailed: outcome === 'sent' };
    },

    /** Put on their supplier portal too (Needs you's Mark as uploaded). */
    async markUploaded(invoiceId) {
      const inv = await mine('invoices', invoiceId);
      if (inv.portal_uploaded_at) return { uploadedAt: inv.portal_uploaded_at };
      const at = now().toISOString();
      await server.from('invoices').update({ portal_uploaded_at: at }).eq('id', inv.id).is('portal_uploaded_at', null);
      return { uploadedAt: at };
    },

    /**
     * After a price review (M28 s-n-price): a new version at the new fee from the day given, with the coach's short note,
     * coach-signed with their newest saved signature and sent (both sign it again). As the caller wherever it can be.
     */
    async updatedPrice({ agreementId, newFeeMinor, fromDay, note }) {
      const { data: a } = await db.from('agreements').select('*').eq('id', agreementId).maybeSingle();
      if (!a || a.coach_id !== coach.id) throw notYours('agreement');
      if (a.status !== 'signed') throw calm(409, 'Only a signed agreement can have its price updated.');
      const { data: versions } = await db.from('agreement_versions').select('*').eq('agreement_id', a.id);
      const signed = (versions || []).filter((v) => v.status === 'signed').sort((x, y) => y.version - x.version)[0];
      if (!signed) throw calm(409, 'Only a signed agreement can have its price updated.');
      if ((versions || []).some((v) => v.status === 'sent' && v.version > signed.version)) throw calm(409, 'A new version is already waiting to be signed.');
      const t = structuredClone(signed.terms || {});
      const k = kindOf(t);
      if (k === 'retainer') t.retainer = { ...(t.retainer || {}), feeMinor: newFeeMinor };
      else if (t.priceMode === 'monthly') t.monthlyMinor = newFeeMinor;
      else if (t.priceMode === 'hourly') t.rateMinor = newFeeMinor;
      else t.totalMinor = newFeeMinor;
      t.priceFrom = fromDay;
      t.startsOn = t.startsOn && t.startsOn > fromDay ? t.startsOn : fromDay;
      const clauses = forStorage(t, { standards: await standardsFor(server, coach.id, k), overrides: signed.overrides || {} });
      const version = Math.max(...(versions || []).map((v) => v.version)) + 1;
      const made = await db.from('agreement_versions').insert({ agreement_id: a.id, coach_id: coach.id, version, status: 'draft', terms: t, clauses,
        overrides: signed.overrides || {}, currency: signed.currency, fx_rate: signed.fx_rate, funded_by: signed.funded_by,
        total_minor: k === 'retainer' ? newFeeMinor : planTotal(t, t.extrasChosen || []), personal_note: note || null }).select('*');
      if (made.error) throw made.error.message && made.error.code ? calm(409, made.error.message) : made.error;
      const v = made.data[0];
      const { data: sig } = await db.from('signatures').select('id').eq('user_id', coach.user_id).order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (!sig) throw calm(409, 'Add your signature first, then send it.');
      if (coach.role !== 'owner') {
        // An associate's new version waits for the owner's approval like any other (the break-it tester, run 3, finding
        // 6): signed by the coach, made the agreement's current version, and asked; the owner's Approve sends it.
        const signedAt = now().toISOString();
        const held = await db.from('agreement_versions').update({ coach_signed_at: signedAt, coach_signature_id: sig.id, send_as: 'agreement' }).eq('id', v.id).eq('status', 'draft').select('id');
        if (held.error) throw calm(409, held.error.message || DIDNT_WORK);
        const asked = await db.from('agreements').update({ current_version: version, approval: 'waiting' }).eq('id', a.id).select('id');
        if (asked.error) throw calm(409, asked.error.message || DIDNT_WORK);
        return { versionId: v.id, sentAt: null, emailed: false, waiting: true };
      }
      const sentAt = now().toISOString();
      const sent = await db.from('agreement_versions').update({ status: 'sent', coach_signed_at: sentAt, coach_signature_id: sig.id, sent_at: sentAt, send_as: 'agreement',
        expires_on: addDays(today('Europe/London'), Number(t.expiryDays) || 30) }).eq('id', v.id).eq('status', 'draft').select('id');
      if (sent.error) throw calm(409, sent.error.message || DIDNT_WORK);
      await db.from('agreements').update({ current_version: version }).eq('id', a.id);
      const { data: p } = await server.from('client_profiles').select('name, email').eq('id', a.profile_id).maybeSingle();
      const { data: me } = await server.from('coaches').select('display_first_name, email').eq('id', coach.id).maybeSingle();
      const outcome = p?.email ? await send(env, { to: p.email, doc: updatedAgreementEmail({ firstName: String(p.name || '').split(' ')[0], coachFirst: me?.display_first_name || '',
        note, link: `${origin}/coaching/agreement/${v.id}` }), fromName: t.coachName || me?.display_first_name || '', replyTo: me?.email || null }) : 'refused';
      return { versionId: v.id, sentAt, emailed: outcome === 'sent' };
    },

    /**
     * The reminder owed on one of the coach's invoices, drafted now if the nightly round hasn't (Stage D, item 15): the
     * one waiting if there is one, else the latest stage reached that is later than any drafted (reminderDue). The
     * coach pressed Send, so a pause (which only stops the nightly drafting) doesn't stop it. Sends nothing.
     * @returns {Promise<{ reminderId?: string, settled?: boolean, none?: boolean }>}
     */
    async draftOwedReminder(invoiceId, { anyTime = false } = {}) {
      const inv = await mine('invoices', invoiceId);
      if (inv.status !== 'sent') return { settled: true };
      const read = async () => (await server.from('invoice_reminders').select('id, stage, sent_at, sending_at').eq('invoice_id', inv.id)).data || [];
      const all = await read();
      // A draft below a later stage drafted or sent is retired, never sent (currentReminders; the Stage D break-it tester).
      const late = inv.due_on ? daysOverdue(inv.due_on, now(), inv.payer_zone) : 0;
      const choice = chaseChoice(all, late);
      if (choice.reminderId) return { reminderId: choice.reminderId };
      if (choice.none) return { none: true }; // one may have gone: Send again, after a check
      // B144 (15:22 §3.7): pressed before any reminder is due, as Stripe's Send reminder, the first one goes (it says
      // "is due on" before the due day). B282 (NEXT.md 9 Dec 16:22): after that a press resends the newest one sent, the
      // current stage, never a harsher one before its day; the next stage goes only on its own day.
      const owedToday = reminderDue({ dueKey: inv.due_on, now: now(), zone: inv.payer_zone, drafted: all.map((d) => d.stage) });
      if (choice.resendId) return anyTime ? { resendId: choice.resendId } : { none: true };
      const stage = owedToday || (anyTime ? choice.draft : null);
      if (!stage) return { none: true };
      const { data } = await server.from('invoice_reminders').insert({ invoice_id: inv.id, coach_id: coach.id, stage }).select('id');
      if (data?.[0]?.id) { await retireEarlier(inv.id, stage); return { reminderId: data[0].id }; }
      // Another tab or the nightly round drafted it a moment ago (one per stage: 061's unique key).
      const again = (await read()).find((r) => r.stage === stage && !r.sent_at && !r.sending_at);
      return again ? { reminderId: again.id } : { none: true };
    },

    /** The nightly round's part for this coach: reminders due at 3, 7 and 14 days, drafted once each, never sent. */
    async draftReminders() {
      const { data: invs } = await server.from('invoices').select('*').eq('coach_id', coach.id).eq('status', 'sent');
      const { data: pauses } = await server.from('invoice_reminder_pauses').select('*').eq('coach_id', coach.id);
      let drafted = 0;
      for (const inv of invs || []) {
        // B377 (cycle 31): only a pause keyed by this invoice's own payer holds it (invoicePayer.js): an organisation's
        // pause never holds its client's own invoices, nor a client's pause the organisation's.
        const paused = Boolean(reminderPauseFor(inv, pauses));
        const { data: done } = await server.from('invoice_reminders').select('stage').eq('invoice_id', inv.id);
        const stage = reminderDue({ dueKey: inv.due_on, now: now(), zone: inv.payer_zone, drafted: (done || []).map((d) => d.stage), paused });
        if (!stage) continue;
        const { error } = await server.from('invoice_reminders').insert({ invoice_id: inv.id, coach_id: coach.id, stage });
        if (!error) { drafted += 1; await retireEarlier(inv.id, stage); }
      }
      return { drafted };
    },

    /**
     * The coach's Send on a reminder: the settle-by day is worked out now (7 days after it goes) for the 14-day one.
     * It is marked as sending (064's sending_at) before the email service is asked, so a second press can't send it
     * twice. `again`: Needs you's Send again, for one whose sending couldn't be confirmed (follow-up 5, item 5), once
     * the coach has checked. Before 064 the claim is sent_at itself, as 061 had it.
     */
    async reminderToSend(reminderId, { again = false } = {}) {
      const rem = await mine('invoice_reminders', reminderId);
      if (rem.sent_at) return { already: true };
      const unsure = 'sending_at' in rem && rem.sending_at != null;
      // Marked as sending and not confirmed: only Send again, and only once a send still on its way would have ended.
      if (unsure && (!again || now().getTime() - new Date(rem.sending_at).getTime() < REMINDER_SETTLE_MS)) return { unsure: true };
      const inv = await mine('invoices', rem.invoice_id);
      if (inv.status !== 'sent') return { settled: true };
      // Nobody to send it to, or no page to settle on: refused before it's claimed, so it stays waiting (functionality tester).
      if (!inv.payer_email || !/^https:\/\//.test(inv.hosted_url || '')) return { noAddress: true };
      const at = now();
      // B281: a later stage never goes before its own day, whatever asked for it.
      if (!stageMayGo(rem.stage, inv.due_on ? daysOverdue(inv.due_on, at, inv.payer_zone) : 0)) return { early: true };
      const by = rem.stage === 14 ? settleBy(at, inv.payer_zone) : null;
      const has064 = 'sending_at' in rem;
      let q = server.from('invoice_reminders').update(has064 ? { sending_at: at.toISOString(), settle_by: by?.day || null } : { sent_at: at.toISOString(), settle_by: by?.day || null })
        .eq('id', rem.id).is('sent_at', null);
      q = !has064 ? q : unsure ? q.eq('sending_at', rem.sending_at) : q.is('sending_at', null);
      const { data: claimed } = await q.select('id');
      if (!claimed?.length) return { already: true };
      return { reminder: rem, invoice: inv, settleBy: by, at, has064 };
    },

    /**
     * B282 (NEXT.md 9 Dec 16:22, Stripe's Send reminder): the newest reminder sent goes again, the same stage, its words
     * worked out today (the true days overdue). Claimed with 064's sending_at, so a double press or a second tab sends it
     * once; a claim left by a send that never answered is taken over once it would have ended. Within 24 hours of the last
     * one it goes only when the coach has said "Send another" (`confirmed`).
     */
    async reminderToResend(reminderId, { confirmed = false } = {}) {
      const rem = await mine('invoice_reminders', reminderId);
      if (!rem.sent_at || !('sending_at' in rem)) return { none: true };
      const inv = await mine('invoices', rem.invoice_id);
      if (inv.status !== 'sent') return { settled: true };
      if (!inv.payer_email || !/^https:\/\//.test(inv.hosted_url || '')) return { noAddress: true };
      const at = now();
      const recent = sentWithinADay([rem], at.getTime());
      if (recent && !confirmed) return { recent };
      const stale = new Date(at.getTime() - REMINDER_SETTLE_MS).toISOString();
      const by = rem.stage === 14 ? settleBy(at, inv.payer_zone) : null;
      const { data: claimed } = await server.from('invoice_reminders').update({ sending_at: at.toISOString() })
        .eq('id', rem.id).eq('sent_at', rem.sent_at).or(`sending_at.is.null,sending_at.lt.${stale}`).select('id');
      if (!claimed?.length) return { already: true };
      return { reminder: rem, invoice: inv, settleBy: by, at, has064: true, resend: true };
    },

    /** It went: marked sent (with 064, the sending mark is cleared). */
    async reminderSent(r) {
      if (!r.has064) return;
      // A resend (B282) moves its sent time to now, so the panel and the 24-hour question read the newest; the 14-day
      // one keeps the settle-by day this email named.
      await server.from('invoice_reminders').update({ sent_at: r.at.toISOString(), sending_at: null, ...(r.resend && r.settleBy ? { settle_by: r.settleBy.day } : {}) })
        .eq('id', r.reminder.id).eq('coach_id', coach.id);
    },

    /** Nothing went (the email service said no): the claim is let go, so the reminder waits to be sent again. */
    async releaseReminder(r) {
      // A resend never went: only its claim is let go, the earlier send kept.
      if (r.resend) { await server.from('invoice_reminders').update({ sending_at: null }).eq('id', r.reminder.id).eq('coach_id', coach.id); return; }
      await server.from('invoice_reminders').update(r.has064 ? { sending_at: null, settle_by: null } : { sent_at: null, settle_by: null }).eq('id', r.reminder.id).eq('coach_id', coach.id);
    },
  };
}

/** The reminder email, from the coach, in the shared template, to whoever settles the invoice, with Stripe's own link. */
/** @returns {Promise<'sent'|'refused'|'unsure'>} what is known about it (sendOutcome) */
export async function sendReminder(env, server, coach, { reminder, invoice, settleBy: by, at = null }, options = {}) {
  if (!invoice.payer_email || !/^https:\/\//.test(invoice.hosted_url || '')) return 'refused';
  const { data: me } = await server.from('coaches').select('display_first_name').eq('id', coach.id).maybeSingle();
  let coachee = null;
  if (invoice.settles_to === 'organisation' && invoice.profile_id) {
    const { data: p } = await server.from('client_profiles').select('name').eq('id', invoice.profile_id).maybeSingle();
    coachee = p?.name || null;
  }
  const doc = invoiceReminderEmail({
    stage: reminder.stage, firstName: greetName({ name: invoice.payer_name, toOrganisation: invoice.settles_to === 'organisation', orgNames: invoice.settles_to === 'organisation' ? await orgNamesOf(server, invoice, coach.id) : [] }), number: shownInvoiceNumber(invoice),
    amountWords: moneyWords(owedMinor(invoice), invoice.currency), dueDayWords: dueDayEmailWords(invoice.due_on, { payerZone: invoice.payer_zone, now: at || new Date() }),
    settleByWords: by?.words || null, coachFirst: me?.display_first_name || '', settleLink: invoice.hosted_url, coachee, poNumber: invoice.po_number,
    toOrganisation: invoice.settles_to === 'organisation',
    // The days overdue on the day it goes, on the payer's own clock (Stage D, F3).
    daysOverdue: invoice.due_on ? daysOverdue(invoice.due_on, at || new Date(), invoice.payer_zone) : null,
    // Sent before its due day (B144's Send a reminder): "is due on", never "was due".
    beforeDue: Boolean(invoice.due_on) && invoice.due_on > dayIn(isZone(invoice.payer_zone) ? invoice.payer_zone : 'Europe/London', at || new Date()),
  });
  // The coach's own words after Edit (Group D): they replace the drafted lines; the greeting, the button and the name stay.
  if (typeof reminder.text === 'string' && reminder.text.trim()) {
    const blocks = doc.blocks.filter(Boolean);
    const edited = noteBlocks(reminder.text);
    if (edited.length) doc.blocks = [blocks[0], ...edited, blocks.find((x) => x.type === 'button'), blocks.at(-1)];
  }
  return sendOutcome(env, { to: invoice.payer_email, ...emailFrom(doc) }, options);
}

/**
 * Send a reminder now, the route's and the stand-in's one answer (billing-standin.mjs runs it too): the reminder drafted
 * or owed, the first one at any time, or the newest one sent again (B282), asking once within 24 hours (`recent`).
 * `sendIt(r)` sends the email and answers 'sent' | 'refused' | 'unsure'. Answers { status, body }.
 */
export async function answerSendReminder(b, asked, sendIt) {
  let reminderId = asked.id;
  let r;
  if (asked.owedBy) {
    const owed = await b.draftOwedReminder(asked.id, { anyTime: asked.anyTime === true });
    if (owed.settled) return { status: 200, body: { ok: true, sent: false, settled: true } };
    if (owed.resendId) r = await b.reminderToResend(owed.resendId, { confirmed: asked.confirmed === true });
    else if (!owed.reminderId) return { status: 409, body: { ok: false, calm: true, message: 'No reminder is due on this invoice yet.' } };
    else reminderId = owed.reminderId;
  }
  if (!r) r = await b.reminderToSend(reminderId, { again: asked.again === true });
  if (r.recent) return { status: 409, body: { ok: false, calm: true, recent: r.recent, message: RECENT_WORDS } };
  if (r.early) return { status: 409, body: { ok: false, calm: true, message: 'No reminder is due on this invoice yet.' } };
  if (r.noAddress) return { status: 409, body: { ok: false, message: 'This invoice has no email address to send a reminder to, so add one and try again.' } };
  if (r.unsure) return { status: 409, body: { ok: false, unsure: true, message: REMINDER_UNSURE } };
  if (!r.reminder) return { status: 200, body: { ok: true, sent: false, already: Boolean(r.already), settled: Boolean(r.settled) } };
  const outcome = await sendIt({ ...r, reminder: { ...r.reminder, text: asked.text || null } }).catch(() => 'unsure');
  if (outcome === 'sent') {
    await b.reminderSent(r);
    return { status: 200, body: { ok: true, sent: true, ...(r.resend ? { resent: r.reminder.stage } : {}) } };
  }
  // Refused: it never went, so it waits to be sent again. No answer: it may have gone, so it stays marked as
  // sending, never let go by itself, and Needs you asks the coach to check first.
  if (outcome === 'refused' || !r.has064) {
    await b.releaseReminder(r);
    return { status: 502, body: { ok: false, message: 'That reminder didn’t send. Check your connection and try again.' } };
  }
  return { status: 502, body: { ok: false, unsure: true, message: REMINDER_UNSURE } };
}

/** A refund's or credit's options from the ask (Refund and Void, told). */
export const tellOpts = (asked) => ({ reasonCode: asked.reasonCode || null, tell: asked.tell === true, fromBank: asked.fromBank === true, alsoLower: asked.alsoLower === true });
/** Mark as settled's day, way and the coach's zone (cycle 5, 22a). */
export const settleOpts = (asked) => ({ paidOn: asked.paidOn || null, method: asked.method || null, zone: asked.zone || null });

/** How long a reminder marked as sending may still be on its way (the send gives up after 15 seconds; the function after 60). */
export const REMINDER_SETTLE_MS = 2 * 60 * 1000;

/** Needs you's words for a reminder whose sending couldn't be confirmed (follow-up 5, item 5). */
export const REMINDER_UNSURE = 'We couldn’t confirm that reminder went. Check before sending again.';

export default async function handler(req, res, env = process.env) {
  if (req.method !== 'POST') return reply(res, 405, { ok: false, message: DIDNT_WORK });
  const asked = askedFor(req.body);
  if (!asked) return reply(res, 400, { ok: false, message: DIDNT_WORK });
  const { url, anon } = supabaseOf(env);
  const token = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '');
  if (!url || !anon || !token) return reply(res, 401, { ok: false, message: 'Sign in again to carry on.' });
  const noCode = codeRefusal(token, { ok: false });
  if (noCode) return reply(res, noCode.status, noCode.body);
  // A payment straight to the bank, Mark as uploaded and a price review need no Stripe; everything else does.
  // Mark as settled (127) saves a pending mark and Undo clears it: neither asks Stripe (the server settles it later).
  const noStripe = ['bank_payment', 'bank_payment_undo', 'mark_uploaded', 'updated_price', 'org_invoice_preview', 'paid_by_hand', 'settle_undo', 'invoice_pdf'].includes(asked.kind);
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return reply(res, 200, { ok: false, reason: 'not_connected' });
  // A live key only on the live site (the Friday pack, part 2): elsewhere refused, plainly, and never used.
  const check = stripeKeyCheck(env);
  if (!noStripe && !check.ok) return reply(res, 200, { ok: false, reason: check.reason });
  const asCaller = asCallerClient(env, token);
  const { data: who, error: whoError } = await asCaller.auth.getUser(token);
  if (whoError || !who?.user?.id) return reply(res, 401, { ok: false, message: 'Sign in again to carry on.' });
  const { data: coach } = await asCaller.from('coaches').select('id, role, active, user_id').eq('user_id', who.user.id).maybeSingle();
  // A Health Check partner (075) is no coach here either.
  if (!coach?.active || coach.role === 'partner') return reply(res, 403, { ok: false, message: 'Only a coach can do that.' });
  const server = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const b = billing({ server, stripe: noStripe ? null : stripeApi(env.STRIPE_SECRET_KEY, undefined, env), coach, db: asCaller, env, origin: portalOrigin(req.headers || {}, env) });
  try {
    const run065 = {
      delivered_invoice: () => b.deliveredInvoice(asked), top_up: () => b.topUp(asked), org_invoice_preview: () => b.orgInvoicePreview(asked),
      org_invoice_send: () => b.orgInvoiceSend(asked), mark_uploaded: () => b.markUploaded(asked.id), funding_details: () => b.fundingDetails(asked),
      updated_price: () => b.updatedPrice(asked),
    }[asked.kind];
    if (run065) return reply(res, 200, { ok: true, ...(await run065()) });
    if (asked.kind === 'bank_payment') return reply(res, 200, { ok: true, ...(await b.bankPayment(asked)) });
    // B266: Download the PDF gives the invoice's kept file (made and kept now if what it says has moved on).
    if (asked.kind === 'invoice_pdf') return reply(res, 200, { ok: true, ...(await b.invoicePdfFile(asked.id)) });
    // New invoice and Send hand back the invoice as it now is, so Finances' list shows it at once (follow-up 14).
    if (asked.kind === 'one_off') { const made = await b.oneOff(asked); return reply(res, 200, { ok: true, ...made, invoice: await b.invoiceRow(made.id) }); }
    if (asked.kind === 'draft') return reply(res, 200, { ok: true, ...(await b.draft(asked.id)) });
    if (asked.kind === 'send') { const sent = await b.send(asked.id, { poNumber: asked.poNumber || null }); return reply(res, 200, { ok: true, ...sent, invoice: await b.invoiceRow(asked.id) }); }
    if (asked.kind === 'paid_by_hand') return reply(res, 200, { ok: true, ...(await b.markSettled(asked.id, asked.landedMinor ?? null, settleOpts(asked))), invoice: await b.invoiceRow(asked.id) });
    if (asked.kind === 'bank_payment_undo') return reply(res, 200, { ok: true, ...(await b.undoBankPayment(asked.paymentId)) });
    if (asked.kind === 'settle_undo') return reply(res, 200, { ok: true, ...(await b.undoSettle(asked.id)), invoice: await b.invoiceRow(asked.id) });
    if (asked.kind === 'refund' || asked.kind === 'credit') return reply(res, 200, { ok: true, ...(await b.refundOrCredit(asked.id, asked.kind, asked.amount, asked.reason, tellOpts(asked))), invoice: await b.invoiceRow(asked.id) });
    if (asked.kind === 'delete_draft') return reply(res, 200, { ok: true, ...(await b.deleteDraft(asked.id)) });
    if (asked.kind === 'skip_draft') return reply(res, 200, { ok: true, ...(await b.skipDraft(asked.id)) });
    if (asked.kind === 'edit_draft') { const kept = await b.editDraft(asked); return reply(res, 200, { ok: true, ...kept, invoice: await b.invoiceRow(kept.id) }); }
    if (asked.kind === 'lower') return reply(res, 200, { ok: true, ...(await b.lowerOwed(asked.id, asked.amount, tellOpts(asked))), invoice: await b.invoiceRow(asked.id) });
    if (asked.kind === 'void') return reply(res, 200, { ok: true, ...(await b.voidInvoice(asked.id, { tell: asked.tell === true, sessions: asked.sessions || null })), invoice: await b.invoiceRow(asked.id) });
    // Only the live site ever sends: a preview claims nothing, so a reminder pressed there is still waiting on the live site.
    if (!maySend(env) || !canSend(env)) return reply(res, 200, { ok: false, reason: 'preview' });
    const answered = await answerSendReminder(b, asked, (r) => sendReminder(env, server, coach, r));
    return reply(res, answered.status, answered.body);
  } catch (e) {
    return reply(res, e?.status || 502, { ok: false, ...(e?.calm ? { calm: true } : {}), message: e?.status ? e.message : DIDNT_WORK });
  }
}
