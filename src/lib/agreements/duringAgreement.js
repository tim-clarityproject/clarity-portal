import { settleWayWords } from '../billing/settleByHand.js';
import { invoicePayerName, reminderPauseFor } from '../billing/invoicePayer.js';
import { addDays, dayIn, dayOfInstant, daysBetween, dayKeyWords, weekdayOf } from '../time/index.js';
import { hasInvoiceNumber, methodsWords, owedMinor, shownInvoiceNumber } from '../billing/money.js';
import { moneyText } from './currency.js';
import { parseDbTimestamp } from '../dateFormatter.js';
import { at80, blockMinutes, used as usedMinutes } from './hours.js';
import { deliveredToInvoice, perSession } from './delivered.js';
import { fridayOnOrAfter, pauseMove } from './endDate.js';
import { movedDown, fallSince, perUnit } from './fx.js';
import {
  approvalItem, changeItem, deliveredItem, firstPaymentItem, fxItem, hoursItem, overdueItem, poItem, portalItem, priceItem, renewItem, signReminderItem,
  engagementInvoiceItem,
} from './needsYou.js';
import { draftPayerName, draftWords, engagementDrafts } from '../coach/engagementInvoice.js';
import { sessions as sessionTotal } from './pricing.js';
import { fileName as orgFileName } from './orgInvoice.js';
import { priceReviewDue, priceReviewShows, renewalShows, termEnds, TERM_MONTHS } from './renewals.js';
import { addMonths, signedVersionsOf } from './settling.js';
import { isPerSession, kindOf, selfFunded } from './terms.js';
import { exclusionFor, exclusionsOf, rangeWithExclusion } from './leftAgreement.js';
import { termMonths } from './standardWording.js';
import { currentReminders, payerToday, stageOwed } from '../billing/money.js';

// During an agreement (Phase 6b run 3, Group D; M28 s-today, the Needs you panels, s-agr, s-cal-session, s-h-log,
// s-org-billing, s-inv-new, s-inv-sent): which facts the coach's rows hold, worked out once, so no page counts sessions,
// hours, a price review or a Needs you item for itself. Pure: rows in, words and items out; days are day keys.
// Group A's builders (needsYou.js, delivered.js, hours.js, renewals.js) make the words; this file only finds the facts.
// Checked by tests/performance/needs-you.test.mjs and tests/performance/org-invoice-screens.test.mjs.

const text = (v) => (typeof v === 'string' ? v.trim() : '');
const dayOfStamp = (v) => (v ? dayOfInstant(parseDbTimestamp(v)) : null); // the reader's day (the shown zone)
const firstWord = (name) => text(name).split(/\s+/)[0] || '';
const FIRST_KINDS = ['first_payment', 'deposit', 'instalment'];

// ---------------------------------------------------------------- an agreement's versions and sessions

/** The newest version of an agreement (the highest number). */
export function newestVersion(versions, agreementId) {
  return (versions || []).filter((v) => v.agreement_id === agreementId).sort((a, b) => (b.version || 0) - (a.version || 0))[0] || null;
}
/** The version in force: the newest signed one, else the newest. */
export function versionInForce(versions, agreementId) {
  const mine = (versions || []).filter((v) => v.agreement_id === agreementId).sort((a, b) => (b.version || 0) - (a.version || 0));
  // B278 (cycle 27): the newest signed version, else the newest that went out (sent, withdrawn), never a bare draft
  // while one has gone: a draft is a change still being written, and reading it as the agreement hid Withdraw and
  // Send a reminder now. A draft is read only while nothing has gone yet.
  return mine.find((v) => v.status === 'signed' || v.client_signed_at || v.sponsor_signed_at)
    || mine.find((v) => v.status && v.status !== 'draft') || mine[0] || null;
}
export const isSigned = (v) => Boolean(v && (v.status === 'signed' || v.client_signed_at || v.sponsor_signed_at));
export const signedDay = (v) => dayOfStamp(v?.client_signed_at || v?.sponsor_signed_at);
/**
 * The first signing of an agreement (agreements rule 12): a later signed version (a price review, an extension, a
 * change) is an amendment, so the 14 days, the start-now tick and Cancel within 14 days always go by the first.
 */
export function firstSignedVersion(versions, agreementId) {
  return signedVersionsOf((versions || []).filter((v) => v.agreement_id === agreementId))[0] || null;
}

/** "Version 1, signed" or "Version 2, not signed yet" (M28's agrStatus). */
export function statusLine(agreement, version) {
  if (agreement?.status === 'cancelled') return `Version ${version?.version || 1}, ${isSigned(version) ? 'cancelled within 14 days' : 'withdrawn'}`;
  if (agreement?.status === 'ended' || agreement?.status === 'ended_not_renewed') return `Version ${version?.version || 1}, ended`;
  return `Version ${version?.version || 1}${isSigned(version) ? ', signed' : ', not signed yet'}`;
}

/**
 * The end a running agreement has now: as moved by Extend or Pause (065's agreements.ends_on, the server's), else
 * ending_on with no `ending_by` (where the server kept a moved end before ends_on existed), else as signed (terms.endsOn).
 * An early end is ending_on with ending_by (earlyEnd).
 */
export const currentEnd = (agreement, terms) => agreement?.ends_on || (agreement?.ending_on && !agreement?.ending_by ? agreement.ending_on : null) || terms?.endsOn || null;
/** The day an agreement ends early (End early: ending_on with who ended it), or null. */
export const earlyEnd = (agreement) => (agreement?.ending_on && agreement?.ending_by ? agreement.ending_on : null);
/**
 * Where a running agreement stands now (agreements rule 25): `end`, the end it has now (ends_on as Extend or Pause moved
 * it, else as signed moved on by a pause), `paused` { from, to } and `endingOn`, an early end. The coach's page, See it
 * as [name] sees it, and the client's Coaching card and Read all show the same (the Stage D break-it tester: the client
 * saw the end as signed after a pause). `agreement`: the agreements row's ends_on, ending_on, ending_by, paused_from
 * and paused_to (the client's copy carries the same names).
 */
export function agreementNow(agreement, terms) {
  const paused = agreement?.paused_from && agreement?.paused_to ? { from: agreement.paused_from, to: agreement.paused_to } : null;
  const moved = currentEnd(agreement, null);
  const signedEnd = terms?.endsOn || null;
  const end = moved || (paused && signedEnd ? pauseMove(signedEnd, paused.from, paused.to).end : signedEnd) || null;
  return { end, paused, endingOn: earlyEnd(agreement) };
}

/**
 * "Sam's agreement" (the page's title), with the right apostrophe. A person goes by their first name; an organisation
 * by its whole name (`whole`: "Harbour Rowing’s agreement", never "Harbour’s"; Stage D, DG item 8).
 */
/**
 * Who a change to an agreement names: a client by their first name, an organisation (a team programme, no client) by
 * its whole name, as the agreement's page does ("Harbour Rowing", never "Harbour": the Stage D break-it tester).
 */
export const whoOf = (agreement, name) => (agreement?.profile_id ? String(name || '').trim().split(/\s+/)[0] || '' : String(name || '').trim());
export const agreementTitle = (name, { whole = false } = {}) => (name ? `${whole ? String(name).trim() : firstWord(name)}’s agreement` : 'The agreement');

/** The people a team agreement covers (its terms' people with a client record), by client id. */
export const teamPeopleOf = (terms) => (terms?.team?.people || []).filter((q) => q && q.profileId);

/**
 * The agreement's own coaching sessions: the client's, from the day it starts (on the coach's clock), oldest first,
 * never a group's. Sessions before the start belong to an earlier agreement.
 * B362 (cycle 30): an organisation's team agreement (no client of its own) holds its people's coaching sessions, each
 * person's only until the day they left it (C27-ELENA's exclusions, `left`), as its page said none were booked.
 */
export function agreementSessions({ agreement, terms, sessions = [], zone = 'Europe/London', left = [] }) {
  const team = agreement && !agreement.profile_id ? new Set(teamPeopleOf(terms).map((q) => q.profileId)) : null;
  if (!agreement?.profile_id && !team?.size) return [];
  const from = terms?.startsOn || null;
  const to = earlyEnd(agreement) || currentEnd(agreement, terms);
  const leftOn = (profileId) => (team ? exclusionFor((left || []).filter((x) => x.agreementId === agreement.id), agreement.id, profileId)?.on || null : null);
  return (sessions || [])
    .filter((s) => (team ? team.has(s.profile_id) : s.profile_id === agreement.profile_id) && (s.kind || 'coaching') === 'coaching')
    .filter((s) => {
      const d = dayIn(zone, new Date(s.starts_at));
      const gone = leftOn(s.profile_id);
      return (!from || d >= from) && (!to || d <= addDays(to, 0)) && (!gone || d < gone);
    })
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
}

/** How many coaching sessions the agreement holds (set sessions only; a retainer's are a month's, not a total). */
export const sessionsIn = (t) => (kindOf(t) === 'sessions' ? sessionTotal(t) : null);

/** One coaching session's price (delivered.js's perSession, the one function: agreements rule 12). */
export const perSessionMinor = (t, choice = 'plan') => perSession(t, choice);
/** Whether its coaching sessions are invoiced after they happen. */
export const invoicedAsDelivered = (t) => (kindOf(t) === 'retainer' ? t?.retainer?.invoice === 'delivered' : kindOf(t) === 'sessions' && t?.settle === 'delivered' && t?.choice !== 'upfront');

// ---------------------------------------------------------------- a block of hours

/**
 * The block's state: minutes bought (the first block, and each top-up once its invoice is SETTLED: cycle 5, B106, as
 * 125's my_hours counts them for the client), used, and the time log newest first. A top-up drafted or sent and not yet
 * settled is given apart: `waiting` (its minutes) and `waitingNumber`, so the pages say "Another 13 hours 20 minutes
 * are added once invoice CLARITY-10762 is settled." and Needs you never drafts a second top-up beside it.
 */
export function hoursState({ agreement, terms, entries = [], invoices = [] }) {
  const h = terms?.hours || {};
  const own = (invoices || []).filter((i) => i.agreement_id === agreement?.id && i.kind === 'top_up');
  const topUps = own.filter((i) => i.status === 'paid').length;
  const open = own.filter((i) => i.status === 'sent' || i.status === 'draft');
  const block = blockMinutes((Number(h.blockMinor) || 0) * (1 + topUps), h.rateMinor);
  const waiting = blockMinutes((Number(h.blockMinor) || 0) * open.length, h.rateMinor);
  const newest = open.filter((i) => i.status === 'sent').sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0] || null;
  const log = (entries || []).filter((e) => agreement?.engagement_id && e.engagement_id === agreement.engagement_id && e.ended_at)
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
  return { block, used: usedMinutes(log), log, topUps, waiting, waitingNumber: newest ? shownInvoiceNumber(newest) : '' };
}

/** When? on the hours log: today, then the three working days before it (M28: Wed 25 Nov, Tue 24, Mon 23, Fri 20). */
export function logDays(today) {
  const out = [today];
  let d = today;
  while (out.length < 4) { d = addDays(d, -1); if (weekdayOf(d) <= 5) out.push(d); }
  return out.map((v) => ({ value: v, label: dayKeyWords(v, { year: true, today }) }));
}
/** How long? 15 minutes to 8 hours in quarter hours (M28's minsOpts). */
export const LOG_MINUTES = Object.freeze(Array.from({ length: 32 }, (_, i) => (i + 1) * 15));
export const SAY_WHAT = 'Say what the time was for.';

// ---------------------------------------------------------------- the panels on an agreement's page

/** Pause from when? The next three Mondays (M28: Mon 1 Mar, 8 Mar, 15 Mar); the year only when it isn't this one. */
export function pauseFromOptions(today, end = null) {
  const first = addDays(today, ((8 - weekdayOf(today)) % 7) || 7);
  // Never a pause that would start after the agreement has ended (F6).
  return [0, 7, 14].map((n) => addDays(first, n)).filter((v) => !end || v < end).map((v) => ({ value: v, label: dayKeyWords(v, { year: true, today }) }));
}
/** Until when? Fridays 4, 6 and 9 weeks after it starts (M28: Fri 26 Mar, 9 Apr, 30 Apr from Mon 1 Mar). `today`: as above. */
export function pauseToOptions(from, today = null) {
  if (!from) return [];
  return [25, 39, 60].map((n) => fridayOnOrAfter(addDays(from, n))).map((v) => ({ value: v, label: dayKeyWords(v, { year: true, today }) }));
}
/** What's the last day? Fridays from 30 days' notice, then 4 and 8 weeks later; never after the end already set. */
export function endEarlyOptions(today, end = null, pausedTo = null) {
  // After a pause, if there is one (the Stage E break-it tester, Q2: the server refuses a day up to its last).
  const from = pausedTo && pausedTo >= today ? addDays(pausedTo, 1) : today;
  const first = fridayOnOrAfter(addDays(from, 30));
  let days = [first, addDays(first, 28), addDays(first, 56)].filter((d) => !end || d < end);
  // Less than 30 days left: the Fridays before the end, from next week's (F6: never the end itself or after it, which the
  // server refuses). None at all: End early isn't offered.
  if (!days.length && end) days = [7, 14, 21].map((n) => fridayOnOrAfter(addDays(from, n))).filter((d) => d < end);
  return days.map((v) => ({ value: v, label: dayKeyWords(v, { year: true, today }) }));
}
/** The line under End early on the agreement's page, and the panel's own sentence. */
export const endEarlyLine = (t) => (t?.fullTerm ? 'Only by agreement, when something exceptional happens' : '30 days’ notice in writing');
export const endEarlySentence = (t) => (t?.fullTerm
  ? `A ${termMonths(t)}-month agreement ends early only by agreement, when something exceptional happens. Any refund is what you agree.`
  : 'Either of you can end it with 30 days’ notice in writing. Any refund is what you agree.');

/** From when? on a price review: the day it is due, then the first Monday of the next two months (M28). `today`: the
 * year shows only when it isn't today's. */
export function priceFromOptions(due, today = null) {
  if (!due) return [];
  const firstMonday = (day) => { const first = `${day.slice(0, 8)}01`; return addDays(first, (8 - weekdayOf(first)) % 7); };
  return [due, firstMonday(addMonths(due, 1)), firstMonday(addMonths(due, 2))].map((v) => ({ value: v, label: dayKeyWords(v, { year: true, today }) }));
}

/** Give money back: the agreement's settled invoices, newest first, each with what can still go back. */
export function settledInvoices(invoices, agreementId, creditNotes = []) {
  return (invoices || []).filter((i) => i.agreement_id === agreementId && i.status === 'paid' && hasInvoiceNumber(i))
    .map((i) => {
      const back = (creditNotes || []).filter((c) => c.invoice_id === i.id).reduce((a, c) => a + (Number(c.amount_minor ?? c.total_minor) || 0), 0);
      return { ...i, left_minor: Math.max(0, (Number(i.paid_minor) || Number(i.total_minor) || 0) - back) };
    })
    .sort((a, b) => String(b.paid_at || b.issued_on || '').localeCompare(String(a.paid_at || a.issued_on || '')));
}
/**
 * B122: the refund check's line for the invoice it comes from, with what has already gone back on it:
 * "From PRACTICE-0031, £1,456.66, settled, £400 already given back." (`inv` is settledInvoices' row, with left_minor).
 */
export function refundCheckLine(inv) {
  if (!inv) return '';
  const c = inv.currency || 'GBP';
  const settled = Number(inv.paid_minor) || Number(inv.total_minor) || 0;
  const already = Math.max(0, settled - (Number.isFinite(Number(inv.left_minor)) ? Number(inv.left_minor) : settled));
  return `From ${shownInvoiceNumber(inv) || 'an invoice'}, ${moneyText(settled, c)}, settled${already > 0 ? `, ${moneyText(already, c)} already given back` : ''}.`;
}

/** What a self-funded client has settled on this agreement (for the 14-day refund). */
export const paidOn = (invoices, agreementId) => (invoices || []).filter((i) => i.agreement_id === agreementId && (i.status === 'paid' || Number(i.paid_minor) > 0))
  .reduce((a, i) => a + (Number(i.paid_minor) || (i.status === 'paid' ? Number(i.total_minor) || 0 : 0)), 0);

// ---------------------------------------------------------------- Needs you on Today

/** An overdue invoice's reminder waiting to send (061: drafted, not sent, not being sent), unless one may have gone. */
export function waitingReminder(invoice, reminders = []) {
  // A draft below a later stage drafted or sent is retired (currentReminders), never offered.
  const mine = currentReminders((reminders || []).filter((r) => r.invoice_id === invoice.id));
  if (mine.some((r) => !r.sent_at && r.sending_at)) return null; // one may have gone: Who needs attention's Send again
  return mine.filter((r) => !r.sent_at && !r.sending_at).sort((a, b) => b.stage - a.stage)[0] || null;
}
/**
 * The reminder an overdue invoice is owed and the nightly round hasn't drafted yet (it drafts once a night, and not at
 * all on a database it can't reach), as { id: null, stage, owed: true }; null when one is waiting, one may have gone,
 * or none is due. Stage D, item 15: Needs you and Finances agree from the moment the invoice is 3 days overdue, and
 * one first seen 9 days overdue owes the 7-day reminder only. Send drafts it on the server (send_reminder's invoiceId).
 */
export function owedReminder(invoice, reminders = [], today, now = null) {
  if (!invoice?.due_on || !today) return null;
  const mine = currentReminders((reminders || []).filter((r) => r.invoice_id === invoice.id));
  if (mine.some((r) => !r.sent_at)) return null; // one waits to send, or one may have gone
  // The days overdue on the payer's own clock, as the nightly round counts them (`now` given: payerToday).
  const stage = stageOwed(Math.max(0, daysBetween(invoice.due_on, payerToday(invoice, today, now))), mine.map((r) => r.stage));
  return stage ? { id: null, invoice_id: invoice.id, stage, owed: true, drafted_at: null, settle_by: null } : null;
}
/** The reminder Needs you offers for an invoice: the one drafted and waiting, else the one owed and not yet drafted. */
export const reminderToOffer = (invoice, reminders = [], today, now = null) => waitingReminder(invoice, reminders) || owedReminder(invoice, reminders, today, now);

/** Whether a reminder for this payer is paused (061's invoice_reminder_pauses). */
export const remindersPaused = (invoice, pauses = []) => Boolean(reminderPauseFor(invoice, pauses)); // B377: invoicePayer.js
const left = (inv) => owedMinor(inv);

/**
 * Whether an overdue invoice is in Needs you: only once its reminder is drafted and waiting for Send (Tim, Stage E,
 * item 13: Needs you counts only what's actually drafted, and an owed reminder appears, with the count, once the
 * nightly round has drafted it; Stage D listed it while only owed). Who needs attention leaves these out, so one
 * invoice is never listed twice on Today (risk 11), and keeps the overdue ones with nothing drafted yet. The coach's
 * own invoices only.
 */
export function overdueInNeedsYou(invoice, { reminders = [], pauses = [], coachId, today, now = null }) {
  if (!invoice || invoice.coach_id !== coachId || invoice.status !== 'sent' || !hasInvoiceNumber(invoice) || invoice.voided_at || invoice.waived_at) return false;
  if (!invoice.due_on || !today || invoice.due_on >= payerToday(invoice, today, now) || left(invoice) === 0) return false;
  return Boolean(waitingReminder(invoice, reminders)) && !remindersPaused(invoice, pauses);
}

/**
 * The invoices Who needs attention reads on Today: every one but those Needs you lists (an overdue invoice whose reminder
 * is drafted and waiting for Send), so one invoice is never in both (risk 11). One whose reminder may have gone stays,
 * for Who needs attention's Send again (follow-up 5).
 */
export const attentionInvoices = (invoices = [], facts = {}) => (invoices || []).filter((i) => !overdueInNeedsYou(i, facts));

/** The payer's name on an invoice: the organisation for one it settles, else the client, else the name on it. */
function payerName(inv, { clients = [], organisations = [] }) {
  const org = organisations.find((o) => o.id === inv.organisation_id);
  const client = clients.find((c) => c.id === inv.profile_id);
  return (inv.settles_to === 'organisation' && org?.name) || client?.name || org?.name || text(inv.payer_name) || '';
}

/**
 * Every Needs you item for this coach, newest facts first within M28's order once `visible` has sorted them.
 * facts: { coachId, isOwner, today, now (ms), zone, agreements, versions, sessions, sources, agreementReminders,
 *   invoices, invoiceReminders, pauses, changeRequests, entries, clients, organisations, profiles (org billing),
 *   coaches, allAgreements (the owner's read of every coach's, for approval), fxToday { EUR: units per £ } }
 */
export function needsYouItems(f) {
  const { coachId, today } = f;
  const now = f.now ?? Date.now();
  const zone = f.zone || 'Europe/London';
  const clients = f.clients || [];
  const organisations = f.organisations || [];
  const versions = f.versions || [];
  const out = [];
  const nameOf = (a) => clients.find((c) => c.id === a.profile_id)?.name || organisations.find((o) => o.id === a.organisation_id)?.name || '';
  const mine = (f.agreements || []).filter((a) => a.coach_id === coachId);

  for (const a of mine) {
    const v = versionInForce(versions, a.id);
    const t = v?.terms || {};
    const name = nameOf(a);
    if (!v || !name) continue;
    const signed = isSigned(v) && a.status !== 'cancelled' && a.status !== 'ended' && a.status !== 'expired';

    // As delivered: the coaching sessions since the last invoice, drafted for the coach to check and send.
    if (signed && invoicedAsDelivered(t)) {
      const list = deliveredToInvoice({ terms: t, sessions: f.sessions, sources: f.sources, profileId: a.profile_id, zone, now });
      if (list.length) {
        const per = perSessionMinor(t);
        const lastDay = dayIn(zone, new Date(list.at(-1).starts_at));
        out.push(deliveredItem({ agreementId: a.id, name, count: list.length, amountMinor: per * list.length, currency: t.currency || 'GBP', day: lastDay, today }));
      }
    }
    // A block of hours 80% used: the top-up invoice drafted (each top-up starts the count again).
    if (signed && kindOf(t) === 'hours' && t.hours?.tellAt80 !== false) {
      const h = hoursState({ agreement: a, terms: t, entries: f.entries, invoices: f.invoices });
      // Not while a top-up is already sent and waiting to be settled (B106): it adds its block once it is.
      if (h.block > 0 && !h.waiting && at80(h.used, h.block)) {
        const it = hoursItem({ agreementId: a.id, firstName: firstWord(name), usedMinutes: h.used, blockMinutes: h.block, day: dayOfStamp(h.log[0]?.ended_at) || today, today });
        out.push({ ...it, key: `${it.key}:${h.topUps}` });
      }
    }
    // A yearly price review for a retainer, from 6 weeks before it is due.
    if (signed && kindOf(t) === 'retainer') {
      const since = t.priceSince || t.startsOn || signedDay(v);
      const due = since ? priceReviewDue(since) : null;
      if (due && today >= priceReviewShows(due) && daysBetween(due, today) <= 31) {
        out.push({ ...priceItem({ agreementId: a.id, name, feeMinor: Number(t.retainer?.feeMinor) || 0, currency: t.currency || 'GBP', sinceDay: since, dueDay: due, day: priceReviewShows(due), today }), key: `price:${a.id}:${due}` });
      }
    }
    // The next 6 months, a month before these end (set sessions committed for the full term, or a retainer's term).
    if (signed && !(f.agreements || []).some((x) => x.renews_id === a.id)) {
      let end = null;
      if (kindOf(t) === 'sessions' && t.fullTerm) end = earlyEnd(a) || currentEnd(a, t);
      // Per session (SU): no term, so nothing to renew.
      if (kindOf(t) === 'retainer' && t.startsOn && !isPerSession(t)) {
        end = termEnds(t.startsOn, TERM_MONTHS);
        for (let k = 0; end < today && k < 40; k += 1) end = termEnds(addMonths(t.startsOn, TERM_MONTHS * (k + 1)), TERM_MONTHS);
      }
      // The next term is drafted from this one (nextTermDraft), so it is offered at this one's length: a retainer's term,
      // or the sessions' own months (a 12-month Leadership Partnership offers the next 12; the UI tester's fault 6).
      const months = kindOf(t) === 'retainer' ? TERM_MONTHS : termMonths(t);
      if (end && renewalShows(end, today)) out.push({ ...renewItem({ agreementId: a.id, name, endDay: end, day: addMonths(end, -1), today, months }), key: `renew:${a.id}:${end}` });
    }
    // The pound value of the next invoice down more than 5% since signing (another currency only).
    const c = t.currency || v.currency || 'GBP';
    const atSigning = Number(v.fx_rate || t.fxRate);
    const nowRate = Number(f.fxToday?.[c]);
    if (signed && c !== 'GBP' && atSigning > 0 && nowRate > 0 && kindOf(t) !== 'hours' && kindOf(t) !== 'oneoff') {
      const was = perUnit(atSigning);
      const is = perUnit(nowRate);
      if (movedDown(was, is)) out.push({ ...fxItem({ agreementId: a.id, name, currency: c, fallPercent: Math.round(fallSince(was, is) * 100), day: today, today }), key: `fx:${a.id}:${today.slice(0, 7)}` });
    }
  }

  // Signing reminders (3 and 7 days, drafted by the nightly round) and the first payment's, waiting for Send.
  const byVersion = new Map();
  for (const r of f.agreementReminders || []) {
    if (r.coach_id !== coachId || r.sent_at || r.sending_at) continue;
    const list = byVersion.get(r.version_id) || [];
    list.push(r);
    byVersion.set(r.version_id, list);
  }
  for (const [versionId, list] of byVersion) {
    const v = versions.find((x) => x.id === versionId);
    const a = v && mine.find((x) => x.id === v.agreement_id);
    if (!v || !a) continue;
    const name = nameOf(a);
    if (!name) continue;
    const sign = list.filter((r) => r.kind === 'sign_3' || r.kind === 'sign_7').sort((x, y) => (y.kind === 'sign_7') - (x.kind === 'sign_7'))[0];
    if (sign && !isSigned(v) && v.status === 'sent' && (!v.expires_on || v.expires_on >= today)) {
      const it = signReminderItem({ versionId, name, version: v.version || 1, sentDay: dayOfStamp(v.sent_at) || today, day: dayOfStamp(sign.drafted_at) || today, today });
      const sentDay = dayOfStamp(v.sent_at) || today;
      out.push({ ...it, ...(sentDay >= today ? { line: `Hasn’t signed version ${v.version || 1}, sent today` } : {}), key: `${it.key}:${sign.kind}`, data: { ...it.data, reminderId: sign.id, reminder: sign.kind, agreementId: a.id } });
    }
    const first = list.find((r) => r.kind === 'first_payment');
    // Only while the agreement runs and its first invoice isn't settled (functionality tester, run 3, finding 7).
    const firstSettled = (f.invoices || []).some((i) => i.agreement_id === a.id && (i.instalment_n ?? 1) === 1 && FIRST_KINDS.includes(i.kind) && i.status === 'paid');
    if (first && isSigned(v) && a.status === 'signed' && !firstSettled) {
      const it = firstPaymentItem({ versionId, firstName: firstWord(name), day: dayOfStamp(first.drafted_at) || today, today });
      out.push({ ...it, data: { ...it.data, reminderId: first.id, agreementId: a.id } });
    }
  }

  // Overdue invoices with a reminder drafted and waiting (the coach's own; an associate's are theirs to send). One owed
  // and not drafted yet waits for the nightly round (Stage E, item 13), in Who needs attention meanwhile.
  for (const inv of f.invoices || []) {
    if (!overdueInNeedsYou(inv, { reminders: f.invoiceReminders, pauses: f.pauses, coachId, today, now: f.now ?? null })) continue;
    const name = payerName(inv, { clients, organisations });
    if (!name) continue;
    const r = waitingReminder(inv, f.invoiceReminders);
    const it = overdueItem({ invoiceId: inv.id, name, number: shownInvoiceNumber(inv), amountMinor: left(inv), currency: inv.currency || 'GBP', daysOverdue: daysBetween(inv.due_on, payerToday(inv, today, f.now ?? null)), day: dayOfStamp(r.drafted_at) || today, today });
    out.push({ ...it, key: `${it.key}:${r.stage}`, data: { ...it.data, reminderId: r.id, stage: r.stage } });
  }

  // An organisation's invoice held for a purchase order, and one sent that also goes on their supplier portal.
  const profileOf = (orgId) => (f.profiles || []).find((p) => p.organisation_id === orgId && p.coach_id === coachId) || null;
  const heldByOrg = new Map();
  for (const inv of f.invoices || []) {
    if (inv.coach_id !== coachId || !inv.organisation_id || inv.voided_at || inv.waived_at) continue;
    const p = profileOf(inv.organisation_id);
    if (inv.status === 'draft' && p?.needs_po && !text(inv.po_number)) {
      if (!heldByOrg.has(inv.organisation_id)) heldByOrg.set(inv.organisation_id, inv);
    }
    if ((inv.status === 'sent' || inv.status === 'paid') && p?.supplier_portal && !inv.portal_uploaded_at && hasInvoiceNumber(inv) && (inv.emailed_at || inv.sent_at)) {
      const orgName = organisations.find((o) => o.id === inv.organisation_id)?.name || '';
      const sentDay = dayOfStamp(inv.emailed_at || inv.sent_at);
      const it = portalItem({ invoiceId: inv.id, number: shownInvoiceNumber(inv), orgName, day: sentDay, today });
      out.push(sentDay === today ? it : { ...it, line: `Sent by email ${dayKeyWords(sentDay, { year: true, today })}; they also want it on their portal` });
    }
  }
  for (const [orgId, inv] of heldByOrg) {
    const orgName = organisations.find((o) => o.id === orgId)?.name || '';
    if (!orgName) continue;
    const it = poItem({ organisationId: orgId, orgName, number: shownInvoiceNumber(inv), day: dayOfStamp(inv.created_at) || today, today });
    out.push({ ...it, line: hasInvoiceNumber(inv) ? it.line : `An invoice for ${moneyOf(inv)} is waiting`, data: { ...it.data, invoiceId: inv.id } });
  }

  // A change asked for (061's change requests, not answered yet).
  for (const r of f.changeRequests || []) {
    if (r.coach_id !== coachId || r.answered_at) continue;
    const v = versions.find((x) => x.id === r.version_id);
    const a = v && mine.find((x) => x.id === v.agreement_id);
    if (!a) continue;
    const clause = (v.clauses || []).find((c) => c.key === r.clause_key);
    // B444 (cycle 33; NEXT.md 10 Dec 10:22 answer 6): the row's second line is the clause's name alone, "Your investment",
    // never its number ("3. Your investment"): no decorative numbering on a row.
    const title = clause ? clause.title : r.clause_key;
    const it = changeItem({ requestId: r.id, name: nameOf(a), clauseTitle: title, day: dayOfStamp(r.created_at) || today, today });
    out.push({ ...it, data: { ...it.data, agreementId: a.id, versionId: v.id } });
  }

  // The owner approves an associate's agreement before it goes (risk 23).
  if (f.isOwner) {
    for (const a of f.allAgreements || []) {
      if (a.coach_id === coachId || a.approval !== 'waiting') continue;
      const v = newestVersion(versions.concat(f.allVersions || []), a.id);
      const coachName = (f.coaches || []).find((c) => c.coach_id === a.coach_id || c.id === a.coach_id);
      const who = coachName ? [coachName.first_name || coachName.display_first_name, coachName.last_name].filter(Boolean).join(' ') : 'An associate';
      const client = (f.admin || []).find((x) => x.profile_id === a.profile_id)?.name || nameOf(a) || 'A client';
      out.push(approvalItem({ agreementId: a.id, coachName: who, clientName: client, coaching: text(v?.terms?.coaching) || 'Coaching', day: dayOfStamp(a.updated_at || a.created_at) || today, today }));
    }
  }
  // Invoices drafted from an engagement (follow-up 17, item 3; the owner's, who sends invoices): a package up front, each
  // held session for a client invoiced per session, and a month that's over for one invoiced monthly or billed to the
  // organisation (the month still running is on the client's page, growing as sessions are held).
  if (f.isOwner) {
    // C27-ELENA: what every agreement settles (a team's people up to the day they left it), so no session is billed twice.
    const covered = scheduledProfiles(mine, versions, clients, f.engagements || []);
    for (const e of f.engagements || []) {
      if (e.coach_id !== coachId || !e.invoicing) continue;
      const client = clients.find((c) => c.id === e.profile_id);
      if (!client || client.status === 'past') continue;
      const orgName = e.organisation_id ? organisations.find((o) => o.id === e.organisation_id)?.name || '' : '';
      for (const d of engagementDrafts({ engagement: e, sessions: f.sessions, sources: f.sources, invoices: f.invoices, agreements: mine, engagements: f.engagements, today, zone, clientName: client.name, orgName, covered })) {
        // A month still running, and a part for a day still to come (the rest, a later instalment; 114), wait on the
        // client's page until their day.
        if ((d.month && !d.over) || d.later) continue;
        const w = draftWords(d, draftPayerName(d, { clientName: client.name, organisations }), { today });
        out.push(engagementInvoiceItem({ key: d.key, title: w.title, line: w.line, day: d.day, today, data: { draftKey: d.key, engagementId: e.id, profileId: e.profile_id } }));
      }
    }
  }
  return out;
}
function moneyOf(inv) {
  const n = Number(inv.total_minor) || 0;
  const c = inv.currency || 'GBP';
  const sym = { GBP: '£', USD: 'US$', EUR: '€' }[c] || `${c} `;
  return `${sym}${(n / 100).toLocaleString('en-GB', { minimumFractionDigits: n % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

/** Not now: tomorrow for most, next week for the renewal and the price review (M28's "Moved to next week"). */
export const notNowUntil = (kind, today) => addDays(today, kind === 'renew' || kind === 'price' || kind === 'fx' ? 7 : 1);
export const notNowWords = (kind) => (kind === 'renew' || kind === 'price' || kind === 'fx' ? 'Moved to next week' : 'Moved to tomorrow');

// ---------------------------------------------------------------- an organisation's invoice

/**
 * What can go on an organisation's invoice: the coaching sessions held (or cancelled late) with its people since the
 * last invoice, and the time logged on its engagements, none already on a live invoice. Oldest first.
 * Rows: { key, kind: 'session'|'entry', id, day, what, minutes }.
 */
export function orgInvoiceRows({ organisationId, clients = [], sessions = [], entries = [], engagements = [], sources = [], zone = 'Europe/London', now = Date.now(), covered = null }) {
  const people = new Set(clients.filter((c) => c.organisation_id === organisationId).map((c) => c.id));

  const engs = new Set((engagements || []).filter((e) => e.organisation_id === organisationId || people.has(e.profile_id)).map((e) => e.id));
  // B462: a session on a client's own share of a split (114's share 'client') is still the organisation's to invoice.
  const liveSessions = new Set((sources || []).filter((s) => s.session_id && !s.released_at && s.share !== 'client').map((s) => s.session_id));
  const liveEntries = new Set((sources || []).filter((s) => s.time_entry_id && !s.released_at).map((s) => s.time_entry_id));
  const out = [];
  for (const s of sessions || []) {
    if (!people.has(s.profile_id) || liveSessions.has(s.id) || onSchedule(covered, s.profile_id, dayIn(zone, new Date(s.starts_at)))) continue;
    if (!(s.outcome === 'held' || s.outcome === 'no_show' || (s.outcome === 'late_cancel' && !s.waived))) continue;
    if (Date.parse(s.starts_at) + (Number(s.minutes) || 60) * 60000 > now) continue;
    const who = clients.find((c) => c.id === s.profile_id)?.name || '';
    out.push({ key: `s:${s.id}`, kind: 'session', id: s.id, profileId: s.profile_id, day: dayIn(zone, new Date(s.starts_at)), what: `Coaching session with ${who}`, minutes: Number(s.minutes) || 60, at: Date.parse(s.starts_at) });
  }
  const engProfile = new Map((engagements || []).map((e) => [e.id, e.profile_id]));
  for (const e of entries || []) {
    if (!engs.has(e.engagement_id) || !e.ended_at || liveEntries.has(e.id)) continue;
    // Time for a client whose own agreement settles it (finding 4) never goes on the organisation's invoice.
    if (engProfile.get(e.engagement_id) && onSchedule(covered, engProfile.get(e.engagement_id), dayIn(zone, new Date(e.started_at)))) continue;
    const m = Math.round((Date.parse(e.ended_at) - Date.parse(e.started_at)) / 60000);
    if (!(m > 0)) continue;
    out.push({ key: `e:${e.id}`, kind: 'entry', id: e.id, day: dayIn(zone, new Date(e.started_at)), what: text(e.note) || 'Time logged', minutes: m, at: Date.parse(e.started_at) });
  }
  // Since the last invoice: only what comes after the newest session or hour already on one of its invoices.
  const invoicedAt = [
    ...(sessions || []).filter((x) => people.has(x.profile_id) && liveSessions.has(x.id)).map((x) => Date.parse(x.starts_at)),
    ...(entries || []).filter((e) => engs.has(e.engagement_id) && liveEntries.has(e.id)).map((e) => Date.parse(e.started_at)),
  ];
  const after = invoicedAt.length ? Math.max(...invoicedAt) : -Infinity;
  return out.filter((r) => r.at > after).sort((a, b) => a.at - b.at);
}
/**
 * The clients whose coaching sessions are settled through an agreement of their own, so they never go on an hourly
 * organisation invoice too (nothing invoiced twice): a running 065 agreement an organisation funds (priced, or a team
 * member's under the team's), from its start on (agreements rule 12); and ANY signed self-funded agreement, whatever its
 * status now, from its start (or first signing, if earlier) to the end it has now (the break-it tester, run 3, finding
 * 4: the client already settled those). Map: profile id → [{ from, to }] day keys, '' for open. `engagements`: the
 * coach's engagements, whose exclusions (C27-ELENA, 176: a client who left the agreement) end its range the day before.
 */
export function scheduledProfiles(agreements = [], versions = [], clients = [], engagements = []) {
  const out = new Map();
  // C27-ELENA (176): a client who left the agreement (their engagement's exclusion) is settled by it only before that day.
  const left = exclusionsOf(engagements);
  let agreementNow = null;
  const add = (profileId, from, to) => {
    const r = rangeWithExclusion({ from: from || '', to: to || '' }, exclusionFor(left, agreementNow, profileId));
    if (r) out.set(profileId, [...(out.get(profileId) || []), r]);
  };
  const byEmail = (email) => (clients || []).find((c) => text(c.email) && text(c.email).toLowerCase() === text(email).toLowerCase())?.id || null;
  for (const a of agreements || []) {
    agreementNow = a?.id || null;
    // A team programme (a sponsor's agreement, no client of its own): each person it names is settled through it, from
    // its start to the end it has now (F3, Polish 1), so their sessions never go on an hourly invoice as well.
    if (!a?.profile_id) {
      const tv = versionInForce(versions, a?.id);
      const tt = tv?.terms || {};
      if (!tv || !isSigned(tv) || a.status !== 'signed' || kindOf(tt) !== 'team') continue;
      const from = tt.startsOn || signedDay(tv) || '';
      const to = earlyEnd(a) || currentEnd(a, tt) || '';
      for (const person of tt.team?.people || []) {
        const id = person?.profileId || byEmail(person?.email);
        if (id) add(id, from, to);
      }
      continue;
    }
    const v = versionInForce(versions, a.id);
    if (!v || !isSigned(v)) continue;
    const t = v.terms || {};
    if (!selfFunded({ ...t, fundedBy: v.funded_by ?? t.fundedBy })) {
      if (a.status !== 'signed' || !t.kind) continue;
      add(a.profile_id, t.startsOn || signedDay(v) || '', '');
      continue;
    }
    const first = firstSignedVersion(versions, a.id) || v;
    const from = [t.startsOn, signedDay(first)].filter(Boolean).sort()[0] || '';
    const to = earlyEnd(a) || currentEnd(a, t) || '';
    // An end that isn't known is open only for a builder agreement that runs on (a retainer); run 1's are left as they were.
    if (!to && !t.kind) continue;
    add(a.profile_id, from, to);
  }
  return out;
}
/** Whether a session (its day) is settled through an agreement of its own (scheduledProfiles). */
export const onSchedule = (covered, profileId, day) => {
  const ranges = covered?.get?.(profileId);
  return Array.isArray(ranges) && ranges.some((r) => day >= (r.from || '') && (!r.to || day <= r.to));
};

/**
 * The invoice's period (UI finding 7: on a busy practice every row since the last invoice showed, all ticked): the
 * calendar month of the newest row logged. Its rows show and start ticked; anything older waits behind "Show older",
 * unticked, so a month's invoice is a month's work unless the coach adds more. Rows keep orgInvoiceRows' order.
 */
export function invoicePeriod(rows = []) {
  if (!rows.length) return { month: null, recent: [], older: [] };
  const month = rows.map((r) => String(r.day).slice(0, 7)).sort().pop();
  return { month, recent: rows.filter((r) => String(r.day).slice(0, 7) === month), older: rows.filter((r) => String(r.day).slice(0, 7) !== month) };
}
/** "Show 12 older" for the fold of rows before the invoice's month. */
export const olderWords = (n) => `Show ${n} older`;

/** A row's day on the invoice: "Tue 3 Nov", with the year when it isn't this one. */
export const rowDay = (day, today) => dayKeyWords(day, { year: Boolean(today) && day.slice(0, 4) !== today.slice(0, 4) });
/** "1.5 hours" or "1 hour" on a row (M28's hrs). */
export const rowHours = (minutes) => { const h = Math.round((minutes / 60) * 100) / 100; return `${h} ${h === 1 ? 'hour' : 'hours'}`; };
/** The bill-to block: the legal name, then the address, one line each. */
export const billTo = (p, orgName) => [text(p?.legal_name) || orgName, ...String(p?.billing_address || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)];

/**
 * An organisation's billing profile as the form holds it, from its row (or a new one, starting from the organisation's own
 * record: 098's billing email and address). B88 (cycle 5): an empty "Where do invoices go?" takes the billing email the
 * organisation was given when it was made (Funded by, Add a client), so it's never asked twice.
 */
export function profileForm(row, org) {
  return {
    legal: row?.legal_name ?? '', address: row?.billing_address || org?.address || '', email: row?.invoices_email || org?.billing_email || '', supplier: row?.supplier_number ?? '',
    needsPo: Boolean(row?.needs_po), reference: row?.their_reference ?? '', rate: row?.hourly_rate_minor != null ? String(row.hourly_rate_minor / 100) : '',
    terms: row?.terms_days || 30, timesheet: Boolean(row?.timesheet), evidence: Boolean(row?.evidence_required), portal: Boolean(row?.supplier_portal),
    portalUrl: row?.portal_url ?? '', name: org?.name || '',
  };
}
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const HTTPS = /^https:\/\/[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+(:[0-9]{1,5})?(\/[^\s"<>]*)?$/;
/** Pounds typed ("300", "£1,250.50") to pence, or null. */
export function penceFrom(typed) {
  const s = String(typed ?? '').replace(/[£,\s]/g, '');
  if (!s) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  return Math.round(Number(s) * 100);
}
/** The row to save, or { problem: { at, words } } in calm words. */
export function profileRow(form, { coachId, organisationId, before = null }) {
  const email = text(form.email);
  if (email && !EMAIL.test(email)) return { problem: { at: 'email', words: 'Type an email address like finance@company.com to carry on.' } };
  const rate = penceFrom(form.rate);
  if (Number.isNaN(rate) || (rate != null && rate > 100000000)) return { problem: { at: 'rate', words: 'Type the hourly rate in pounds, like 300.' } };
  const portalUrl = text(form.portalUrl);
  if (portalUrl && !HTTPS.test(portalUrl)) return { problem: { at: 'portal', words: 'Type the portal’s address, starting https://, to carry on.' } };
  return {
    row: {
      ...(before || {}), coach_id: coachId, organisation_id: organisationId,
      legal_name: text(form.legal).slice(0, 200) || null, billing_address: String(form.address || '').trim().slice(0, 500) || null, invoices_email: email || null,
      supplier_number: text(form.supplier).slice(0, 80) || null, needs_po: Boolean(form.needsPo), their_reference: text(form.reference).slice(0, 160) || null,
      hourly_rate_minor: rate, terms_days: [14, 30, 60].includes(Number(form.terms)) ? Number(form.terms) : 30,
      timesheet: Boolean(form.timesheet), evidence_required: Boolean(form.evidence), supplier_portal: Boolean(form.portal), portal_url: portalUrl || null,
    },
  };
}
/** The open purchase order for an organisation (062's), newest first. */
export const openPo = (pos, organisationId) => (pos || []).filter((p) => p.organisation_id === organisationId && p.status !== 'closed')
  .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0] || null;

/** Invoice sent's rows (M28's invStatus): Sent to, Attached, [Their supplier portal], Due, Settled. */
/** "4 days overdue" for a sent invoice past its due day on the payer's own clock (FM11), else null. */
export function overdueWords(invoice, today) {
  if (!invoice || invoice.status !== 'sent' || invoice.voided_at || !invoice.due_on || !today) return null;
  const days = daysBetween(invoice.due_on, payerToday(invoice, today));
  if (!(days >= 1) || left(invoice) === 0) return null;
  return `${days} ${days === 1 ? 'day' : 'days'} overdue`;
}

/**
 * Whether an invoice is due to be paid by bank transfer (brief item 30): an organisation's, settled by transfer to
 * Stripe's details, so its Due line names the way and the page says the transfer is matched by Stripe. A client's
 * offers card and bank transfer, so names none (cycle 5, B70; cycle 6).
 */
export function dueByTransfer(invoice, orgName = '') {
  if (!invoice) return false;
  return invoice.settles_to === 'organisation' || (!invoice.profile_id && Boolean(invoice.organisation_id)) || (Boolean(orgName) && invoice.settles_to !== 'client');
}

/** B468: how it was settled as a name ("by bank transfer": "Bank transfer", "in cash": "Cash"), for "Thu 10 Dec · Bank transfer". */
export const wayName = (how) => { const w = String(how || '').replace(/^(by|in) /, ''); return w ? `${w[0].toUpperCase()}${w.slice(1)}` : ''; };

export function sentRows({ invoice, profile, orgName = '', clientName = '', pages = null, today, payments = [], method = null }) {
  // The PDF's own name, as it was attached (orgInvoice.fileName; functionality tester, run 3, finding 12).
  // B377 (cycle 31): named by its payer, as the PDF names itself (api/_invoicePdf.js): a client-billed invoice for an
  // organisation's client is the client's file, never the organisation's.
  const file = invoice.issued_on ? orgFileName({ number: shownInvoiceNumber(invoice), orgName: invoicePayerName(invoice, { orgName, clientName }), day: invoice.issued_on }) : `Invoice ${shownInvoiceNumber(invoice) || 'draft'}.pdf`;
  const currency = invoice.currency || 'GBP';
  const voided = invoice.status === 'void' || Boolean(invoice.voided_at);
  const total = Number(invoice.total_minor) || 0;
  const paidMinor = Number(invoice.paid_minor) || 0;
  const partSettled = invoice.status === 'sent' && paidMinor > 0 && !voided;
  // Cycle 5, B70: how it was settled, from its own payments (card, bank transfer, Direct Debit, marked as settled);
  // nothing claimed when no payment says. An organisation's invoice is settled by bank transfer to Stripe's details
  // (brief item 30), so its Due line names the way; a client's offers card and bank transfer, so names none.
  const mine = (payments || []).filter((x) => x.invoice_id === invoice.id).sort((a, b) => String(a.paid_at || '').localeCompare(String(b.paid_at || '')));
  // Cycle 5, 22a: the way Mark as settled picked (still waiting for its Undo, or kept) wins over the payments' own.
  const how = (method ? settleWayWords(method) : '') || methodsWords(mine);
  const byOrg = dueByTransfer(invoice, orgName);
  const day = (stamp) => (stamp && dayOfStamp(stamp) === today ? 'Today' : stamp ? dayKeyWords(dayOfStamp(stamp), { year: true, today }) : '');
  // B468 (cycle 35; NEXT.md 10 Dec 12:22 h, as Stripe shows the paid date): settled, its day as a date (never "Today")
  // and how it came, "Thu 10 Dec · Bank transfer", in the Due row's place.
  const paidDay = invoice.paid_at ? dayKeyWords(dayOfStamp(invoice.paid_at), { year: true, today }) : '';
  const paidWords = invoice.status === 'paid' ? [paidDay || 'Settled', wayName(how)].filter(Boolean).join(' · ') : '';
  const rows = [
    { label: 'Sent to', value: invoice.payer_email || profile?.invoices_email || '' },
    { label: 'Attached', value: `${file}, one file${pages ? `, ${pages} ${pages === 1 ? 'page' : 'pages'}` : ''}` },
    // B435 (cycle 33; NEXT.md 10 Dec 06:22 point 8): a voided invoice has no due day, as Stripe shows none on a void.
    // B436: how late it is goes on the Due row ("Sun 6 Dec, 4 days overdue", as Stripe's invoice page puts Overdue by
    // its due date), never under Settled, which only ever says when it was settled, "Not yet" or voided.
    { label: 'Due', value: invoice.due_on && !voided && invoice.status !== 'paid' ? [`${dayKeyWords(invoice.due_on, { year: true, today })}${byOrg ? ', by bank transfer' : ''}`, partSettled ? null : overdueWords(invoice, today)].filter(Boolean).join(', ') : '' },
    // Cycle 5, B71: a part-settled invoice has no "Settled: Not yet": its Amount paid and Amount due say it (below).
    ...(partSettled ? [] : [{ label: 'Settled', value: invoice.status === 'paid' ? paidWords
      : voided ? 'Voided, nothing is owed' : 'Not yet', done: invoice.status === 'paid' }]),
  ];
  // Cycle 4, B25: what it's for in all and, once a credit note has lowered it or part is settled, the amount due (what's
  // still owed) (Stripe's own invoice page shows both). An invoice with no total kept (an older test row) shows neither.
  // Cycle 5, B71: part settled, Stripe's Amount paid (with its day and how) and Amount due (with overdue when it is).
  if (total > 0 && !voided) {
    const lowered = Number(invoice.lowered_minor) || 0;
    const at = partSettled ? rows.length : rows.findIndex((r) => r.label === 'Settled');
    const extra = [{ label: 'Amount', value: lowered > 0 ? `${moneyText(total, currency)}, lowered by ${moneyText(lowered, currency)}` : moneyText(total, currency), done: true }];
    if (partSettled) {
      const last = mine.at(-1)?.paid_at || null;
      extra.push({ label: 'Amount paid', value: [moneyText(paidMinor, currency), day(last), how].filter(Boolean).join(', '), done: true });
    }
    if (invoice.status === 'sent' && (lowered > 0 || paidMinor > 0)) {
      const late = partSettled ? overdueWords(invoice, today) : null;
      extra.push({ label: 'Amount due', value: [moneyText(owedMinor(invoice), currency), late].filter(Boolean).join(', '), done: false });
    }
    rows.splice(at, 0, ...extra);
  }
  if (profile?.supplier_portal) rows.splice(2, 0, { label: 'Their supplier portal', value: invoice.portal_uploaded_at ? 'Uploaded' : 'Upload it there too, reminder in Needs you', done: Boolean(invoice.portal_uploaded_at) });
  return rows.filter((r) => r.value).map((r) => ({ ...r, done: r.done ?? (r.label === 'Sent to' || r.label === 'Attached' || r.label === 'Due') }));
}

export { selfFunded, dayOfStamp };

/**
 * What a one-off invoice's page offers past Mark as settled (FM10, 7 Dec; Stripe Invoicing's Refund and Void): an
 * invoice outside an agreement (agreements keep their own Give money back) and not from the Stripe history import.
 *   refundLeft  what can still go back (settled less every credit note), in its own currency's minor units
 *   byBank      it was settled straight to the coach's bank (Mark as settled), so Stripe can't refund it: the refund is
 *               made from the bank and kept here as a credit note
 *   canRefund   settled in whole or in part (cycle 4, B24: a part payment on a sent invoice too), with something left
 *   canVoid     sent, nothing of it settled, not voided (Stripe voids only an open invoice nobody has paid into)
 *   asksSessions  Void asks what happens to its sessions first (cycle 5, 22b): an agreement's invoice (its Refund stays
 *               the agreement's own Give money back), or one drawn from sessions (an engagement's, or with `sources`,
 *               065's invoice_sources)
 */
export function oneOffActions({ invoice, creditNotes = [], payments = [], sources = [] }) {
  const none = { refundLeft: 0, byBank: false, method: null, canRefund: false, canVoid: false, asksSessions: false };
  if (!invoice || invoice.stripe_history_id || invoice.source === 'stripe_history') return none;
  const openToVoid = invoice.status === 'sent' && !invoice.voided_at && !(Number(invoice.paid_minor) > 0);
  if (invoice.agreement_id) return { ...none, canVoid: openToVoid, asksSessions: true };
  // A credit note that lowered what was owed (111's 'lowered'; B25) gave nothing back, so it never counts here.
  const back = (creditNotes || []).filter((c) => c.invoice_id === invoice.id && c.kind !== 'lowered').reduce((a, c) => a + (Number(c.amount_minor) || 0), 0);
  // Cycle 4, B24: what was actually settled, a part payment on an invoice still sent included (Stripe refunds the
  // payment it took, whatever is still owed); a voided invoice offers nothing.
  const voided = invoice.status === 'void' || Boolean(invoice.voided_at);
  const settled = voided ? 0 : Number(invoice.paid_minor) > 0 ? Number(invoice.paid_minor)
    : invoice.status === 'paid' ? (Number(invoice.total_minor) || 0) : 0;
  const refundLeft = Math.max(0, settled - back);
  const first = (payments || []).filter((x) => x.invoice_id === invoice.id).sort((a, b) => String(a.paid_at || '').localeCompare(String(b.paid_at || '')))[0] || null;
  const byBank = Boolean(first ? (first.added_by_coach || !first.stripe_id) : settled > 0);
  return {
    refundLeft,
    byBank,
    method: first?.method ?? null, // how it was paid, as kept (refundRouteWords trusts only a bank transfer's)
    canRefund: (invoice.status === 'paid' || invoice.status === 'sent') && refundLeft > 0,
    canVoid: openToVoid,
    // An engagement's invoice is drawn from its sessions even before this device has read its sources.
    asksSessions: Boolean(invoice.engagement_id) || (sources || []).some((s) => s.invoice_id === invoice.id && !s.released_at),
  };
}

/**
 * What the toast says about the client's email: only that it went when the server says it did (Q13). B555 (cycle 40;
 * NEXT.md 11 Dec 04:22, C15): the server sends each of these emails on the live site (coach-agreements.js), so "let …
 * know" only when it truly couldn't; a stand-in that keeps no email (off the live site, nothing is sent) says nothing
 * about it, never telling the coach to do the portal's job.
 */
export const mailedWords = (ans, first) => (ans?.emailed ? `${first} has an email.` : ans?.standIn ? '' : `No email went, so let ${first} know.`);
