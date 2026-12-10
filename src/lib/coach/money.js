import { addDays, dayKeyWords, daysBetween, dayOfInstant } from '../time/index.js';
import { moneyText } from '../agreements/currency.js';
import { gbpValue } from '../agreements/fx.js';
import { agreementTotal } from '../agreements/settling.js';
import { canChoose, sixUpFront } from '../agreements/upfront.js';
import { currentEnd, earlyEnd, isSigned, sessionsIn } from '../agreements/duringAgreement.js';
import { quoteNumber } from '../agreements/quote.js';
import { isPerSession } from '../agreements/terms.js';
import { NOT_YET } from '../agreements/status.js';
import { owedMinor, shownInvoiceNumber } from '../billing/money.js';
import { pressChoice, stageOwedOf } from '../reminders/again.js';

// The coach's money screens (Polish 1, Stage C, C2; M28 version 6: "client", "sent", "needs"): the words of a client's
// Agreements and Money cards, worked out from the coach's own rows. Pure, so tests/performance/coach-money.test.mjs
// checks each line. Every amount through moneyText (currency.js), every day through src/lib/time.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthOf = (key) => MONTHS[Number(String(key).slice(5, 7)) - 1];
const yearOf = (key) => String(key).slice(0, 4);
const isDay = (key) => /^\d{4}-\d{2}-\d{2}$/.test(String(key || ''));

/** "Jun to Dec 2025", "Sep 2025 to Mar 2026", "From Jan 2027" or "" (M28's line under an agreement's name). */
export function monthSpan(startsOn, endsOn) {
  const s = isDay(startsOn) ? startsOn : null;
  const e = isDay(endsOn) ? endsOn : null;
  if (s && e) {
    if (yearOf(s) === yearOf(e)) return monthOf(s) === monthOf(e) ? `${monthOf(s)} ${yearOf(s)}` : `${monthOf(s)} to ${monthOf(e)} ${yearOf(e)}`;
    return `${monthOf(s)} ${yearOf(s)} to ${monthOf(e)} ${yearOf(e)}`;
  }
  if (s) return `From ${monthOf(s)} ${yearOf(s)}`;
  if (e) return `To ${monthOf(e)} ${yearOf(e)}`;
  return '';
}

const termsOf = (v) => (v?.terms && typeof v.terms === 'object' ? v.terms : {});
const CLOSED = ['cancelled', 'ended', 'ended_not_renewed', 'expired'];

/** An agreement's name as the coach knows it: its coaching, else its kind's own words. */
export function agreementName(terms, agreement) {
  const t = terms || {};
  const named = String(t.coaching || t.name || agreement?.name || '').trim();
  if (named) return named;
  return { hours: 'Block of hours', retainer: 'Monthly retainer', oneoff: 'One-off piece of work', team: 'Team coaching' }[t.kind] || 'Coaching';
}

/**
 * Where one agreement stands, in a word or two (M28's list: "Ended"; the Sent page's four statuses decide the rest):
 * Draft, Waiting for approval, Quote sent, Sent, Opened, Signed (not started yet), Running, Ended, Cancelled, Ran out.
 */
export function agreementState({ agreement, latest, inForce, quote = null, opened = false, today }) {
  const a = agreement || {};
  // B174 (cycle 25): withdrawn before it was signed reads Withdrawn (DocuSign's Voided).
  if (a.status === 'cancelled') return { word: isSigned(inForce) || isSigned(latest) ? 'Cancelled' : 'Withdrawn', key: 'closed' };
  if (a.status === 'ended' || a.status === 'ended_not_renewed') return { word: 'Ended', key: 'closed' };
  if (a.status === 'expired') return { word: 'Ran out', key: 'closed' };
  if (isSigned(inForce)) {
    const t = termsOf(inForce);
    const end = earlyEnd(a) || currentEnd(a, t);
    if (end && today && end < today) return { word: 'Ended', key: 'closed' };
    if (t.startsOn && today && t.startsOn > today) return { word: 'Signed', key: 'signed' };
    // A newer version waiting to be signed (a price review, a change) is the one to follow.
    if (latest && latest !== inForce && latest.status === 'sent' && !isSigned(latest)) return { word: opened ? 'Opened' : 'Sent', key: 'sent' };
    return { word: 'Running', key: 'running' };
  }
  if (latest?.status === 'sent') return { word: opened ? 'Opened' : 'Sent', key: 'sent' };
  if (quote) return { word: quote.status === 'accepted' ? 'Quote accepted' : 'Quote sent', key: 'quote' };
  if (a.approval === 'waiting') return { word: 'Waiting for approval', key: 'draft' };
  if (a.approval === 'changes_asked') return { word: 'Change asked for', key: 'draft' };
  return { word: 'Draft', key: 'draft' };
}

/**
 * A client's agreements, newest first (M28 "client": the Agreements card). Each row: its name, its months and version
 * ("Jun to Dec 2025, version 2"), where it stands, and where it opens: a draft its builder, one waiting for the client
 * its Sent page, the rest the agreement's own page. A version made before 065 (no terms.kind) opens as run 1's did
 * (`run1`: the page opens its PDF or its text).
 */
export function agreementRows({ agreements = [], versions = [], quotes = [], opens = [], profileId, organisationId = null, today }) {
  // An organisation's page (follow-up 16, item 3) lists the organisation's own (sponsor) agreements the same way.
  const mine = agreements.filter((a) => a && (organisationId ? a.kind === 'sponsor' && a.organisation_id === organisationId : a.profile_id === profileId))
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const rows = mine.map((a) => {
    const vs = versions.filter((v) => v.agreement_id === a.id).sort((x, y) => (y.version || 0) - (x.version || 0));
    const latest = vs[0] || null;
    const inForce = vs.find(isSigned) || null;
    const shown = inForce || latest;
    const t = termsOf(shown);
    const quote = latest && !isSigned(latest) ? quotes.find((q) => q.version_id === latest.id && q.status !== 'draft' && q.status !== 'withdrawn') || null : null;
    const opened = Boolean(latest) && opens.some((o) => (o.version_id && o.version_id === latest.id) || (quote && o.quote_id === quote.id));
    const state = agreementState({ agreement: a, latest, inForce, quote, opened, today });
    const span = monthSpan(t.startsOn, isSigned(inForce) ? (earlyEnd(a) || currentEnd(a, t)) : t.endsOn);
    const version = shown?.version || 1;
    const sub = [span, `version ${version}`].filter(Boolean).join(', ');
    const run1 = Boolean(shown) && !t.kind;
    let to = `/coach/agreements/${a.id}`;
    if (!run1) {
      if (state.key === 'draft' && !quote) to = `/coach/agreements/${a.id}/edit`;
      else if (state.key === 'sent' || state.key === 'quote') to = `/coach/agreements/${a.id}/sent`;
    }
    return { id: a.id, reference: a.reference || null, name: agreementName(t, a), sub: sub.charAt(0).toUpperCase() + sub.slice(1), value: state.word, state: state.key, to, run1, version: shown };
  });
  // Cycle 4, B26: two agreements that would read the same (Harbour Rowing's running programme and a second one sent for
  // the same months) are told apart by their reference, as Stripe and DocuSign list a document by its number.
  const same = (r) => `${r.name}|${r.sub}`;
  const counts = new Map();
  for (const r of rows) counts.set(same(r), (counts.get(same(r)) || 0) + 1);
  // `told` is the reference alone, for a row that shows it first (a phone keeps only the facts that fit).
  return rows.map(({ reference, ...r }) => (counts.get(same(r)) > 1 && reference ? { ...r, sub: `${r.sub}, ${reference}`, told: reference, plainSub: r.sub } : r));
}

/** Is something already on its way to this client (a draft, a version or a quote waiting), so nothing new starts? */
export const somethingWaiting = (rows) => rows.some((r) => ['draft', 'sent', 'quote'].includes(r.state));

const remaining = (i) => owedMinor(i); // less a credit note that lowered it (cycle 4, B25)
const sumBy = (list, amount) => {
  const by = new Map();
  for (const i of list) {
    const c = i.currency || 'GBP';
    by.set(c, (by.get(c) || 0) + amount(i));
  }
  return [...by.entries()].filter(([, minor]) => minor > 0).map(([currency, minor]) => ({ currency, minor }));
};
/** "£9,000" or "£9,000 and US$750": one figure per currency, never converted. */
export const amountsText = (list) => list.map((x) => moneyText(x.minor, x.currency)).join(' and ');

/** Imported by the Stripe history import (097), shown with a quiet "From Stripe" note. */
export const fromStripe = (row) => row?.source === 'stripe_history';

/**
 * A client's money (M28 "client": the Money card): what they have settled in all (less what was refunded, with any
 * payment that had no invoice), what is owed now (each sent invoice not yet settled, with when it's due or how late
 * it is), what they settled, newest first (`history`: each settled invoice and each payment with no invoice, its
 * number and day, "from Stripe" for the history the Stripe import brought in), and an organisation that is invoiced
 * for them instead.
 */
export function moneySummary({ invoices = [], payments = [], creditNotes = [], agreements = [], versions = [], profileId, today }) {
  const theirs = new Set(agreements.filter((a) => a.profile_id === profileId).map((a) => a.id));
  const mine = invoices.filter((i) => i && !i.voided_at && i.status !== 'void'
    && (i.profile_id === profileId || (i.agreement_id && theirs.has(i.agreement_id)))
    && (i.settles_to || 'client') !== 'organisation');
  const paidOnes = mine.filter((i) => i.status === 'paid');
  const refundedOn = (i) => (creditNotes || []).filter((c) => c && c.invoice_id === i.id && c.kind === 'refund').reduce((n, c) => n + Number(c.amount_minor || 0), 0);
  // A payment with no invoice (one taken in Stripe before the portal; 097) counts for the client it names.
  const loose = (payments || []).filter((p) => p && !p.invoice_id && p.profile_id === profileId && !p.added_by_coach);
  const settled = sumBy([
    ...paidOnes.map((i) => ({ currency: i.currency, minor: Number(i.paid_minor || i.total_minor || 0) - refundedOn(i) })),
    ...loose.map((p) => ({ currency: p.currency, minor: Number(p.amount_minor || 0) })),
  ], (x) => x.minor);
  const yearIf = (day) => Boolean(day && today && String(day).slice(0, 4) !== String(today).slice(0, 4));
  const dayOf = (at) => { try { return at ? dayOfInstant(at) : null; } catch { return null; } };
  const history = [
    ...paidOnes.map((i) => {
      const day = dayOf(i.paid_at);
      const back = refundedOn(i);
      const number = shownInvoiceNumber(i);
      return { id: i.id, invoice: true, at: String(i.paid_at || ''), name: `${moneyText(Number(i.paid_minor || i.total_minor || 0), i.currency || 'GBP')} settled`,
        sub: [number ? `Invoice ${number}` : 'Invoice', back ? `${moneyText(back, i.currency || 'GBP')} refunded` : null, fromStripe(i) ? 'from Stripe' : null].filter(Boolean).join(', '),
        value: day ? dayKeyWords(day, { year: yearIf(day) }) : 'Settled', fromStripe: fromStripe(i) };
    }),
    ...loose.map((p) => {
      const day = dayOf(p.paid_at);
      return { id: p.id, invoice: false, at: String(p.paid_at || ''), name: `${moneyText(Number(p.amount_minor || 0), p.currency || 'GBP')} settled`,
        sub: [String(p.what_for || '').trim() || 'A payment with no invoice', fromStripe(p) ? 'from Stripe' : null].filter(Boolean).join(', '),
        value: day ? dayKeyWords(day, { year: yearIf(day) }) : 'Settled', fromStripe: fromStripe(p) };
    }),
  ].sort((a, b) => b.at.localeCompare(a.at));
  // In another currency, the £ figure alongside (agreements rule 9; P6): each invoice at its agreement's own rate.
  const rateOf = (i) => { const v = versions.filter((x) => x.agreement_id === i.agreement_id && Number(x.fx_rate) > 0).sort((a, b) => (b.version || 0) - (a.version || 0))[0]; return Number(v?.fx_rate) || null; };
  const abroad = mine.filter((i) => i.status === 'paid' && (i.currency || 'GBP') !== 'GBP');
  // The pounds that landed for it when Stripe said (its payments), else at its agreement's own rate.
  const landedOf = (i) => { const ps = (payments || []).filter((p) => p && p.invoice_id === i.id && p.landed_gbp_minor != null); return ps.length ? ps.reduce((n, p) => n + Number(p.landed_gbp_minor), 0) : null; };
  const gbpSum = abroad.reduce((sum, i) => (sum == null ? null : (() => { const g = landedOf(i) ?? gbpValue(Number(i.paid_minor || i.total_minor || 0), i.currency, rateOf(i)); return g == null ? null : sum + g; })()), 0);
  const settledGbp = abroad.length && gbpSum != null ? `About ${moneyText(Math.round(gbpSum / 100) * 100, 'GBP')}` : '';
  const owed = mine.filter((i) => i.status === 'sent' && remaining(i) > 0)
    .sort((a, b) => String(a.due_on || '9999').localeCompare(String(b.due_on || '9999')))
    .map((i) => {
      const late = i.due_on && today && i.due_on < today ? daysBetween(i.due_on, today) : 0;
      const g = (i.currency || 'GBP') !== 'GBP' ? gbpValue(remaining(i), i.currency, rateOf(i)) : null;
      const amount = `${moneyText(remaining(i), i.currency || 'GBP')}${g != null ? ` (about ${moneyText(Math.round(g / 100) * 100, 'GBP')})` : ''}`;
      const when = late ? `${late} ${late === 1 ? 'day' : 'days'} overdue` : i.due_on ? (i.due_on === today ? 'Due today' : `Due ${dayKeyWords(i.due_on, { year: yearIf(i.due_on) })}`) : 'Sent';
      const sub = [shownInvoiceNumber(i) ? `Invoice ${shownInvoiceNumber(i)}` : 'Invoice', fromStripe(i) ? 'from Stripe' : null].filter(Boolean).join(', ');
      return { id: i.id, name: `${amount} owed`, sub, value: when, late: late > 0 };
    });
  const funder = versions.filter((v) => theirs.has(v.agreement_id) && isSigned(v) && v.funded_by)
    .sort((a, b) => String(b.client_signed_at || '').localeCompare(String(a.client_signed_at || '')))[0]?.funded_by || null;
  return { settled, settledGbp, owed, funder, history };
}

/** M28 "sent": the agreement's key facts beside its four statuses ("£750 /month", the dates, "12 sessions"). */
export function sentFacts(version, today = null) {
  const t = termsOf(version);
  const c = t.currency || 'GBP';
  // Another currency shows the coach's £ figure beside it (agreements rule 9; P6), at the version's own rate.
  const rate = Number(version?.fx_rate) || Number(t.fxRate) || null;
  const money = (minor, unit) => (Number(minor) > 0 ? { price: moneyText(Number(minor), c), unit, minor: Number(minor) } : null);
  // Once signed, the amount the client chose (P10): up front is the total with 5% off, never the plan's.
  const choice = version?.settle_choice;
  const chosen = isSigned(version) && choice === 'upfront' && canChoose(t)
    ? (t.kind === 'retainer' ? money(sixUpFront(Number(t.retainer?.feeMinor) || 0), 'for 6 months, up front') : money(agreementTotal(t, 'upfront', t.extrasChosen), 'in all, up front'))
    : null;
  const priced = chosen || (t.kind === 'retainer' && money(t.retainer?.feeMinor, isPerSession(t) ? '/session' : '/month')) // B142: a per-session agreement is priced a session
    || (t.kind === 'team' && money(t.team?.totalMinor, 'in all'))
    || (t.kind === 'oneoff' && money(t.oneoff?.totalMinor, 'in all'))
    || (t.kind === 'hours' && money(t.hours?.blockMinor, `block at ${moneyText(Number(t.hours?.rateMinor) || 0, c)}/hour`))
    || (t.priceMode === 'monthly' && money(t.monthlyMinor, '/month'))
    || (t.priceMode === 'hourly' && money(t.rateMinor, '/hour'))
    || money(t.totalMinor, 'in all')
    || { price: null, unit: '' };
  // The year only where it isn't this one (writing rule 28), given today's day key; without one the year shows.
  const yr = (key) => !today || String(today).slice(0, 4) !== String(key).slice(0, 4);
  const dates = t.startsOn && t.endsOn ? `${dayKeyWords(t.startsOn, { year: today ? yr(t.startsOn) && String(t.startsOn).slice(0, 4) !== String(t.endsOn).slice(0, 4) : false })} to ${dayKeyWords(t.endsOn, { year: yr(t.endsOn) })}` : t.startsOn ? `From ${dayKeyWords(t.startsOn, { year: yr(t.startsOn) })}` : '';
  const n = sessionsIn(t) || 0;
  const g = c !== 'GBP' && priced.minor ? gbpValue(priced.minor, c, rate) : null;
  return { ...priced, gbp: g != null ? `About ${moneyText(Math.round(g / 100) * 100, 'GBP')}` : '', dates, sessions: n > 0 ? `${n} ${n === 1 ? 'session' : 'sessions'}` : '' };
}

/** The line under the Sent page's title (M28 "sent"): when the coach signed, then what will show here. */
export function sentLead({ version, first, quote = null, clock }) {
  if (quote) return `${quote.status === 'accepted' ? `${first} accepted it` : `It went to ${first}`}. You’ll see here the moment ${first} opens and accepts it.`;
  const signedAt = version?.coach_signed_at || version?.sent_at;
  const when = signedAt && clock ? `You signed it at ${clock(signedAt)}. ` : '';
  if (isSigned(version)) return `${when}${first} has signed it.`.trim();
  return `${when}You’ll see here the moment ${first} opens, signs and settles it.`;
}

/**
 * M28 "sent": the reminder line under the statuses. The signing reminder line while an agreement waits to be signed (B73, cycle 5: it said "in 3 days" for ever). The
 * nightly round drafts a reminder 3 days and 7 days after the day it was sent (SIGN_REMINDER_DAYS), each waiting in
 * Needs you for the coach to send; the line follows the real days. `sentDay` and `today` are day keys on the reader's
 * clock; `reminders` the version's own agreement_reminders rows (sign_3, sign_7). Empty once signed or with no sent day.
 */
export const SIGN_REMINDER_DAYS = Object.freeze([3, 7]);
export function reminderLine(first, signed, { sentDay = null, today = null, reminders = [] } = {}) {
  if (signed || !sentDay || !today) return '';
  const mine = (reminders || []).filter((r) => r && (r.kind === 'sign_3' || r.kind === 'sign_7'));
  const gone = mine.filter((r) => r.sent_at || r.sending_at);
  const waiting = mine.filter((r) => !r.sent_at && !r.sending_at);
  if (waiting.length) return 'A reminder is waiting in Needs you for you to send.';
  const day = (d) => dayKeyWords(d, { year: true, today });
  const next = SIGN_REMINDER_DAYS.map((n) => addDays(sentDay, n)).find((d, i) => d >= today && !gone.some((r) => r.kind === `sign_${SIGN_REMINDER_DAYS[i]}`));
  if (next) {
    // The nightly round drafts in the small hours (03:15 UTC), so a reminder's day is the day it's there.
    const kind = next === today ? 'is drafted in Needs you today' : `is drafted in Needs you on ${day(next)}`;
    return `${gone.length ? 'The next reminder' : 'A reminder'} ${kind}, for you to send.`;
  }
  return gone.length >= SIGN_REMINDER_DAYS.length ? `Both reminders have gone to ${first}.` : 'No more reminders are drafted.';
}

/**
 * B174 (cycle 25; DocuSign's Resend): the reminder "Send a reminder now" sends, the first of the two (sign_3, sign_7)
 * not sent yet for this version, so a reminder sent now is the one the nightly round would have drafted next and the
 * round never drafts it again. Null once both have gone.
 */
export function nextSignReminder(reminders, versionId) {
  const gone = new Set((reminders || []).filter((r) => r && r.version_id === versionId && (r.sent_at || r.sending_at)).map((r) => r.kind));
  return SIGN_REMINDER_DAYS.map((n) => `sign_${n}`).find((k) => !gone.has(k)) || null;
}

/**
 * B302 (NEXT.md 9 Dec 17:22, item 1): an agreement's Send a reminder now follows the one reminder rule
 * (src/lib/reminders/again.js), as invoices' do: the drafted one waiting, else the one owed today (3 or 7 days after
 * it was sent, the nightly round's days), else the 3-day one at any time; after that the newest one sent goes again,
 * so a press never uses up the 7-day one before its day. `daysIn`: whole days since the version was sent, on the
 * coach's own calendar. The version's sign reminders as shared rows ({ stage: 3 | 7 }).
 */
export function signReminderRows(reminders, versionId) {
  return (reminders || []).filter((r) => r && r.version_id === versionId && /^sign_\d+$/.test(r.kind || ''))
    .map((r) => ({ ...r, stage: Number(String(r.kind).slice(5)) }));
}
export function signPressChoice(reminders, versionId, daysIn = 0) {
  const rows = signReminderRows(reminders, versionId);
  const owed = stageOwedOf(SIGN_REMINDER_DAYS, daysIn, rows.map((r) => r.stage));
  const choice = pressChoice({ current: rows, all: rows, owed, first: SIGN_REMINDER_DAYS[0] });
  if (choice.draft) return { ...choice, kind: `sign_${choice.draft}` };
  const row = rows.find((r) => r.id === (choice.reminderId || choice.resendId));
  return row ? { ...choice, kind: row.kind } : choice;
}

/** The quote's eyebrow ("Quote Q-1042") or the agreement's ("Agreement, version 1"). */
export const sentLabel = (version, quote) => (quote ? `Quote ${quoteNumber(quote.number)}` : `Agreement, version ${version?.version || 1}`);

export { NOT_YET, addDays };

/**
 * A client's Agreements card with no agreement in the portal (fix list 1, b; Claude's walk, 30 Nov: Nadia's page said
 * "Nadia has no agreement yet." beside 2 of 6 sessions and a £900 invoice). A client already being coached (sessions,
 * invoices or an engagement) is never told they have none: the portal says only what it knows, that none is kept here.
 */
export function noAgreementLine(first, { coached = false } = {}) {
  return coached ? `No agreement for ${first} is kept in the portal yet.` : `${first} has no agreement yet.`;
}

/**
 * An invoice the Stripe history import brought in (097), as its page lists it: what it was for (Stripe's own line
 * words, never a session count made up), the amount, when it was issued, due and settled, and any refund. Pure.
 */
export function stripeHistoryRows({ invoice, creditNotes = [], today }) {
  const c = invoice.currency || 'GBP';
  const day = (at) => { try { return at ? dayOfInstant(at) : null; } catch { return null; } };
  const words = (key) => (key ? dayKeyWords(key, { year: true, today }) : '');
  const refunded = (creditNotes || []).filter((n) => n && n.invoice_id === invoice.id && n.kind === 'refund').reduce((n, x) => n + Number(x.amount_minor || 0), 0);
  const what = (Array.isArray(invoice.lines) ? invoice.lines : []).map((l) => String(l?.description || '').trim()).filter(Boolean).join('; ');
  return [
    { label: 'What it was for', value: what },
    { label: 'Amount', value: moneyText(Number(invoice.total_minor || 0), c) },
    { label: 'Issued', value: words(invoice.issued_on || day(invoice.sent_at)) },
    // B435 (cycle 33): a void has no due day, as Stripe shows none on a void.
    { label: 'Due', value: invoice.status === 'paid' || invoice.status === 'void' || invoice.voided_at ? '' : words(invoice.due_on) },
    { label: 'Settled', value: invoice.status === 'paid' ? (words(day(invoice.paid_at)) || 'Settled') : invoice.status === 'void' || invoice.voided_at ? 'Voided, nothing is owed' : 'Not yet', done: invoice.status === 'paid' },
    { label: 'Refunded', value: refunded ? moneyText(refunded, c) : '' },
  ].filter((r) => r.value).map((r) => ({ ...r, done: r.done ?? true }));
}
