import { amountAfterCredits, currentReminders, moneyWords, owedMinor, payerToday, rateWords, invoiceNumber, shownInvoiceNumber, REMINDER_DAYS, stageOwed } from '../billing/money.js';
import { invoicePayerName } from '../billing/invoicePayer.js';
import { associateMonth, minutesFromFunction, payReminderDue } from '../finance/associates.js';
import { monthName } from '../finance/year.js';
import { addDays, clockOfInstant, daysBetween, dayKeyWords, dayOfInstant } from '../time/index.js';
import {
  addMonths, cashFlow, dayOnTimsClock, DEFAULT_YEAR_START_MONTH, financialYear, incomeLines, monthKey, overdueCount, perHourWords, poundsWords, todayFinanceLine,
} from '../finance/index.js';
import { leadValue } from './crm.js';
import { invoiceWhatFor, shownInvoiceLine } from '../billing/invoiceLine.js';
import { editDueStart, termsDaysOf } from '../billing/dueDate.js';
import { linesTotal, MAX_QUANTITY } from '../billing/invoiceLines.js';
import { partPaidWords } from '../billing/bankMatch.js';
import { countFigure, countWords } from './numbers.js';
import { exponent, isCurrency, moneyText } from '../agreements/currency.js';

// Finances' screens, put together from the coach store's rows (Phase 6b run 2; M11 C1 to C9). Every sum is
// src/lib/finance's: this file only gathers the rows each sum asks for and words the rows Finances lists (an
// invoice's line, a deadline, a package's prices, Needs you and Coming in). No clock is read here: today comes in.
// Checked by tests/performance/finance-screens.test.mjs.

/**
 * "Thu 14 Jan" in the reader's current year, "Wed 6 Jan 2027" in any other (cycle 2, B2: a date shows its year
 * only outside the reader's current year, everywhere; the old "most of a year away" test dropped 2027 from a due
 * day four weeks off). With no today it keeps the year off, as before.
 */
export function dayWordsFrom(key, today) {
  if (!key) return '';
  const day = String(key).slice(0, 10);
  return dayKeyWords(day, { year: !!today, today: today ? String(today).slice(0, 10) : null });
}

/**
 * An amount typed in pounds ("£1,200", "1200.50", "1,200") as pence; null when it isn't one. At most `max` pence
 * (£1,000,000 by default), never below 0 (`allowZero` lets 0 through).
 */
export function poundsFromTyped(text, { max = 100000000, allowZero = false, currency = 'GBP' } = {}) {
  // Another currency (New invoice, SC1): its own minor unit, so yen takes whole yen and no point.
  const ex = isCurrency(currency) ? exponent(currency) : 2;
  const t = String(text ?? '').replace(/[£$€¥,\s]/g, '');
  if (!(ex === 0 ? /^\d+$/ : /^\d+(\.\d{1,2})?$/).test(t)) return null;
  const minor = Math.round(Number(t) * 10 ** ex);
  if (!Number.isFinite(minor) || minor > max || (minor === 0 && !allowZero)) return null;
  return minor;
}

/** The money boxes' ceiling (an invoice's in 061, a target's in 062): £1,000,000. */
export const AMOUNT_MAX_MINOR = 100000000;
export const TOO_MUCH = 'That’s more than £1,000,000. Type a smaller amount.';

/**
 * What a money box says when what's typed can't be saved: over the ceiling says so (break-it tester, 6b run 2), and
 * anything else asks for an amount like `example`. null when it's fine.
 */
export function amountProblem(text, example, { max = AMOUNT_MAX_MINOR, allowZero = false, currency = 'GBP' } = {}) {
  if (poundsFromTyped(text, { max, allowZero, currency }) != null) return null;
  const unlimited = poundsFromTyped(text, { max: Number.MAX_SAFE_INTEGER, allowZero, currency });
  return unlimited != null && unlimited > max ? tooMuch(currency, max) : `Type an amount, such as ${example}.`;
}

/** Over the ceiling in the amount's own currency ("That’s more than C$1,000,000."); pounds keep TOO_MUCH's words. */
export const tooMuch = (currency = 'GBP', max = AMOUNT_MAX_MINOR) => ((currency === 'GBP' && max === AMOUNT_MAX_MINOR) || !isCurrency(currency)
  ? TOO_MUCH : `That’s more than ${moneyText(max, currency)}. Type a smaller amount.`);

/** A quantity typed on an invoice line: a whole number from 1 to 999, else null. */
export function quantityFromTyped(text) {
  const t = String(text ?? '').replace(/[\s,]/g, '');
  if (!/^\d{1,3}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= MAX_QUANTITY ? n : null;
}

/**
 * New invoice's lines as typed (follow-up 14): each { key, description, quantity, price } in the panel's words, read
 * into what the server asks for ({ description, quantity, unitMinor }), with the running total (linesTotal, as the
 * server works it out) and the first problem, named by the line's key and the box it's about. A lone line may leave
 * its description empty (it then reads what the invoice is for); with several lines each says what it is.
 * @returns {{ lines: { description: string, quantity: number, unitMinor: number }[], total: number,
 *   problem: { at: string, words: string } | null }}
 */
/** A line with nothing typed but its quantity (the empty line kept ready at the foot, withReadyLine). */
export const blankInvoiceLine = (r) => !String(r?.description || '').trim() && !String(r?.price ?? '').trim() && !(r?.locked);

/**
 * Invoicing 0035 (NEXT.md 9 Dec 18:22 answer 5, as Stripe's invoice editor): the lines with one empty line ready at the
 * foot, made with `nextKey()` once the last line has anything typed in it, up to `max` lines.
 */
export function withReadyLine(form, nextKey, max = 20) {
  const lines = form?.lines || [];
  const last = lines[lines.length - 1];
  if (!last || blankInvoiceLine(last) || lines.length >= max) return form;
  return { ...form, lines: [...lines, { key: nextKey(), description: '', quantity: '1', price: '' }] };
}

export function typedInvoiceLines(given = [], currency = 'GBP') {
  const lines = [];
  let problem = null;
  const say = (at, words) => { if (!problem) problem = { at, words }; };
  // The ready line (and any other left empty) after the first is never sent and never asks for anything (0035).
  const rows = given.filter((r, i) => i === 0 || !blankInvoiceLine(r));
  for (const [i, r] of rows.entries()) {
    const quantity = quantityFromTyped(r.quantity);
    // Read in the invoice's own currency (SC1): yen has no point.
    const unitMinor = poundsFromTyped(r.price, { currency });
    const description = String(r.description || '').replace(/\s+/g, ' ').trim();
    // The first line left empty reads what the invoice is for (cleanLines), however many lines follow (C26-L2).
    if (i > 0 && !description) say(`${r.key}:description`, 'Type what this line is for to carry on.');
    if (quantity == null) say(`${r.key}:quantity`, 'Type a whole number from 1 to 999.');
    if (unitMinor == null) say(`${r.key}:price`, amountProblem(r.price, '1,200', { currency }));
    if (quantity != null && unitMinor != null) lines.push({ description, quantity, unitMinor });
  }
  const total = linesTotal(lines.map((l) => ({ quantity: l.quantity, unit_amount: l.unitMinor })));
  if (!problem && total > AMOUNT_MAX_MINOR) say('total', tooMuch(currency));
  return { lines, total, problem };
}

/**
 * Only the columns a panel changed, as Undo puts them back: each changed column at what it was (`was`), so Undo never
 * touches another tab's edit to the others.
 */
export const undoOf = (change, was = {}) => Object.fromEntries(Object.keys(change || {}).map((c) => [c, was?.[c] ?? null]));

/** A percentage typed ("25", "25%", "2.5"); null when it isn't one from `min` to `max`. */
export function percentFromTyped(text, { min = 0, max = 100 } = {}) {
  const t = String(text ?? '').replace(/[%\s]/g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
}

/** Pence as the figure a box shows to edit ("1200", "1200.50"); '' for none. */
export const typedPounds = (minor) => (minor == null || minor === '' ? '' : (Number(minor) % 100 ? (Number(minor) / 100).toFixed(2) : String(Number(minor) / 100)));

/**
 * Cash flow settings' Save: only the fields changed from when the panel opened, so saving one never fixes the other.
 * "Keep cash above" left empty is null (the default, about 2 months of outgoings).
 * @param {{ start: { tax: string, keep: string }, tax: string, keep: string }} a  the boxes' text, then and now
 * @returns {{ change: object|null, problem: string|null }}
 */
export function cashSettingsChange({ start, tax, keep }) {
  const share = percentFromTyped(tax);
  const keepText = String(keep ?? '').trim();
  const keepMinor = keepText === '' ? null : poundsFromTyped(keepText, { allowZero: true });
  if (share == null) return { change: null, problem: 'Type a share from 0% to 100%.' };
  if (keepText !== '' && keepMinor == null) return { change: null, problem: amountProblem(keepText, '3,600', { allowZero: true }) === TOO_MUCH ? TOO_MUCH : 'Type an amount, such as 3,600, or leave it empty.' };
  const change = {};
  if (String(tax ?? '').trim() !== String(start?.tax ?? '').trim()) change.tax_share_percent = share;
  if (keepText !== String(start?.keep ?? '').trim()) change.keep_above_minor = keepMinor;
  return { change: Object.keys(change).length ? change : null, problem: null };
}

/** Repeating income (Overview's Coming in, the forecast): each active monthly agreement with an organisation. */
export function repeatingFrom(deals = []) {
  return (deals || []).filter((d) => d && d.per === 'month' && (d.status ?? 'active') === 'active' && Number(d.value) > 0)
    .map((d) => ({ name: d.name, amount_minor: Math.round(Number(d.value) * 100), per: 'month', sector: d.sector ?? null }));
}

/** The pipeline's leads for the forecast's "Include likely deals": each open lead's value at its stage's chance. */
export function leadsForForecast(leads = [], stages = []) {
  const byId = new Map((stages || []).map((s) => [s.id, s]));
  return (leads || []).filter((l) => l && !l.won_at && !l.cold_at && !l.merged_into).map((l) => {
    const stage = byId.get(l.stage_id);
    return { likelihood: stage && !stage.is_won ? Number(stage.likelihood) || 0 : 0, value_minor: Math.round(leadValue(l) * 100), expected_on: null };
  }).filter((l) => l.likelihood > 0 && l.value_minor > 0);
}

/** Overview's Coming in: Pipeline, its open deals and what's likely (value in pounds, as Leads keeps it). */
export function pipelineLine(leads = [], stages = []) {
  const byId = new Map((stages || []).map((s) => [s.id, s]));
  let count = 0;
  let value = 0;
  let likely = 0;
  for (const l of leads || []) {
    if (!l || l.won_at || l.cold_at || l.merged_into) continue;
    const stage = byId.get(l.stage_id);
    if (stage?.is_won) continue;
    count += 1;
    const v = Math.round(leadValue(l) * 100);
    value += v;
    likely += Math.round((v * (Number(stage?.likelihood) || 0)) / 100);
  }
  // No bare zeros (fix list 4, item z): with none open, one calm line and no figure.
  if (!count) return { count, value, likely, facts: ['No open deals yet.'], figure: '' };
  return { count, value, likely, facts: [countWords(count, 'open deal'), likely ? `Likely ${poundsWords(likely)}` : null].filter(Boolean), figure: poundsWords(value) };
}

/** Renewals in the next 90 days: engagements ending from today to 90 days on, with the signed agreement's price when known. */
export function renewalsSoon({ engagements = [], admin = [], versions = [], today }) {
  const until = addDays(today, 90);
  const ends = new Map();
  for (const e of engagements || []) if (e?.ends_on && e.ends_on >= today && e.ends_on <= until && !e.closed_at) ends.set(e.profile_id || e.id, e);
  for (const a of admin || []) if (a?.ends_on && a.ends_on >= today && a.ends_on <= until && !ends.has(a.profile_id)) ends.set(a.profile_id, a);
  let value = 0;
  for (const key of ends.keys()) {
    const v = (versions || []).filter((x) => x.profile_id === key && x.client_signed_at && x.currency !== 'USD').sort((a, b) => String(b.client_signed_at).localeCompare(String(a.client_signed_at)))[0];
    if (v) value += Number(v.total_minor ?? v.terms?.total_minor) || 0;
  }
  const n = ends.size;
  return { count: n, value, facts: [countWords(n, 'engagement')], figure: value ? poundsWords(value) : '' };
}

// ---------------------------------------------------------------- invoices

/** What an invoice is for: its first line ("Team Workshop, November"), else "Invoice". */
/** An invoice's title on the coach's screens: its first line, read through shownInvoiceLine (billing/invoiceLine.js). */
export { shownInvoiceLine };
// A one-off invoice is titled by what it's for (follow-up 14: its lines each have their own description).
export const invoiceTitle = (inv) => invoiceWhatFor(inv) || 'Invoice';
/**
 * Finances › Money › By client: a client row's facts (cycle 3, B15). Its newest line's own invoice, never the client's
 * newest paid one: a refund reads "Refund" and the invoice it refunded ("Coaching session, 13 May"); a payment brought in
 * by the Stripe history import adds From Stripe; one added by the coach says what it was for and Added by you.
 */
export function clientRowFacts(c, invoices = []) {
  const own = c.latestInvoiceId ? (invoices || []).find((i) => i.id === c.latestInvoiceId) || null : null;
  if (c.latestKind === 'refund') return ['Refund', own ? invoiceTitle(own) : null].filter(Boolean);
  if (c.addedByCoach) return [c.whatFor || 'Settled into your bank', 'Added by you'];
  const inv = own || (invoices || []).filter((i) => (c.organisation_id ? i.organisation_id === c.organisation_id : i.profile_id === c.profile_id) && i.status === 'paid')
    .sort((a, b) => String(b.paid_at || '').localeCompare(String(a.paid_at || '')))[0];
  if (c.fromStripe) return [inv ? invoiceTitle(inv) : c.whatFor, 'From Stripe'];
  return [inv ? invoiceTitle(inv) : null];
}
/** "CLARITY-1214", or '' before the database has given it a number. */
// Stripe's own number (074), else an older CLARITY- one; '' for a draft (src/lib/billing/money.js).
export const invoiceNo = (inv) => shownInvoiceNumber(inv);
/** Who an invoice is for, in words: the organisation, the client, or the payer's name. */
// B377 (cycle 31): the payer, so a client-billed invoice for an organisation's client names the client, never the
// organisation (invoicePayer.js).
export const invoiceWho = (inv, names = {}) => (inv ? invoicePayerName(inv, { orgName: (inv.organisation_id && names.org?.[inv.organisation_id]) || '', clientName: (inv.profile_id && names.person?.[inv.profile_id]) || '' }) : '');
// What's still owed, less any credit note that lowered it before it was settled (cycle 4, B25; 111).
const left = (inv) => owedMinor(inv);
// On receipt's 0 days stays 0 (termsDaysOf; the old `|| 14` showed it 14 days out: follow-up 14).
const dueOf = (inv, today) => inv.due_on || addDays(today, termsDaysOf(inv));

/**
 * A draft's due day, said the same way on its row and in its panel (M11 C7): a draft made from a signed agreement has
 * its day ("Tue 1 Dec", "From the signed agreement"); a one-off draft has no day until it's sent, so both say
 * "30 days after it’s sent" (its terms), never a day worked out from today that would move.
 * @returns {{ row: string, value: string, fact: string|null }} row "Due Tue 1 Dec" | "Due 30 days after it’s sent"
 */
export function draftDue(inv, today) {
  if (inv?.due_on) {
    const day = dayWordsFrom(inv.due_on, today);
    return { row: `Due ${day}`, value: day, fact: inv.agreement_id ? 'From the signed agreement' : null };
  }
  const n = termsDaysOf(inv);
  if (n === 0) return { row: 'Due on receipt', value: 'On receipt', fact: null };
  const words = n === 1 ? '1 day after it’s sent' : `${n} days after it’s sent`;
  return { row: `Due ${words}`, value: words, fact: null };
}

/**
 * B554 (cycle 40; NEXT.md 11 Dec 04:22, M54): the sector Add bank payment shows and saves, one answer for both: the one
 * picked, else the payer's own, else the list's first (the drop-down never shows nothing). A saved value that differs
 * from what's shown is a bug; the drop-down showed `sectors[0]` while the payment saved a null sector.
 */
export function bankSectorOf(form, sectors = []) {
  return form?.sector || form?.who?.sector || (sectors || [])[0] || null;
}

/**
 * A one-off draft's New invoice form, filled from what it holds (cycle 2, B5: Edit on a draft, as Stripe Invoicing's):
 * what it's for, its currency, when it's due and each line typed back in its own currency's units.
 */
export function draftForm(inv) {
  const currency = isCurrency(inv?.currency) ? inv.currency : 'GBP';
  const ex = exponent(currency);
  const n = termsDaysOf(inv, 30);
  // Cycle 5, DE: terms other than the choices are kept as they are ('keep', "In 45 days"), never moved to 14 or 30.
  // B552 (cycle 40): 60 days is its own choice now (B529's 'in_60'), so a 60-day draft opens on "In 60 days", never 'keep'.
  const { due, options: dueOptions } = editDueStart(n);
  const lockedBy = draftLockedBy(inv);
  const stored = Array.isArray(inv?.lines) ? inv.lines : [];
  const what = invoiceWhatFor(inv);
  const lines = stored.map((l, i) => {
    const q = Number(l?.quantity) > 0 ? Number(l.quantity) : 1;
    const unit = Number(l?.unit_amount) > 0 ? Number(l.unit_amount) : Math.round((Number(l?.amount) || 0) / q);
    // A lone line whose words are what it's for is left blank, as New invoice leaves it.
    const description = stored.length === 1 && String(l?.description || '').trim() === what ? '' : String(l?.description || '');
    // Cycle 5, DE: every line on a draft set by an agreement or an engagement keeps its agreed quantity and price.
    return { key: `l${i + 1}`, from: i, description, quantity: String(q), price: (unit / 10 ** ex).toFixed(ex), ...(lockedBy ? { locked: true } : {}) };
  });
  return { what, currency, due, dueOptions, keepDays: n, lockedBy, note: String(inv?.note || ''), lines: lines.length ? lines : [{ key: 'l1', description: '', quantity: '1', price: '' }] };
}

/**
 * Who set a draft's prices (cycle 5, DE; NEXT.md 7 Dec 21:25 item 5): 'agreement' (a signed agreement's) or
 * 'engagement' (drafted from an engagement), whose agreed lines keep their quantity, price and currency when it's
 * edited; null for a one-off, every part of which can change.
 */
export const draftLockedBy = (inv) => (inv?.agreement_id ? 'agreement' : inv?.engagement_id ? 'engagement' : null);

/** The words beside an agreed line on Edit: "Set by the agreement", "Set by the engagement". */
export const lockedWords = (by) => (by === 'agreement' ? 'Set by the agreement' : by === 'engagement' ? 'Set by the engagement' : '');

/**
 * Edit's lines as the server takes them (cycle 5, DE): a line kept from the draft as { from, description } when its price
 * is set (`lockedBy`), so only its words change; any other line as { description, quantity, unitMinor }. `typed` is
 * typedInvoiceLines' answer for the same rows (no problem), in the same order.
 */
export function editLinesFor(rows, typed, { lockedBy = null } = {}) {
  // The ready line at the foot (0035, withReadyLine) and any other left empty after the first are never sent, as
  // typedInvoiceLines leaves them out; skipped here the same way, so each row meets its own typed line (cycle 32: a
  // one-off's Edit sent a null for the ready line and the server refused the whole edit).
  const sent = (rows || []).filter((r, i) => i === 0 || !blankInvoiceLine(r));
  return sent.map((r, i) => (lockedBy && r.locked && r.from != null
    ? { from: r.from, description: String(r.description || '').replace(/\s+/g, ' ').trim() }
    : typed.lines[i])).filter(Boolean);
}

/**
 * What a draft's own page shows (cycle 2, B5): each line ("Team workshop", "2 × £300", "£600"), when it's due (the draft's
 * own words, draftDue), and what can be done with it: Edit for a one-off, Delete draft for any draft not set by a signed
 * agreement (Stripe Invoicing's draft page).
 */
export function draftPageFacts(inv, today) {
  const currency = inv?.currency || 'GBP';
  const stored = Array.isArray(inv?.lines) ? inv.lines : [];
  const lines = stored.map((l, i) => {
    const q = Number(l?.quantity) > 0 ? Number(l.quantity) : 1;
    const unit = Number(l?.unit_amount) > 0 ? Number(l.unit_amount) : null;
    return { key: `l${i}`, name: shownInvoiceLine(l?.description || '') || invoiceTitle(inv), sub: q > 1 && unit ? `${q} × ${moneyText(unit, currency)}` : undefined,
      value: moneyText(unit ? q * unit : Number(l?.amount) || 0, currency) };
  });
  const due = draftDue(inv, today);
  // Cycle 5, DE: Edit on every draft (Stripe Invoicing's); Delete draft unless it's a signed schedule's instalment,
  // which offers Skip this invoice instead (deleting it would only see it drafted again).
  const scheduled = Boolean(inv?.agreement_id) && inv?.instalment_n != null;
  return { lines, due: due.value, dueFact: due.fact, note: String(inv?.note || '').trim(), lockedBy: draftLockedBy(inv),
    canEdit: inv?.status === 'draft' && inv?.source !== 'stripe_history', canDelete: !scheduled, canSkip: scheduled };
}

/** "7 days overdue", "1 day overdue". */
export const overdueWords = (dueOn, today) => { const d = Math.max(1, daysBetween(dueOn, today)); return d === 1 ? '1 day overdue' : `${d} days overdue`; };

/** The day an invoice was paid on Tim's own clock (src/lib/time through dayOnTimsClock), never paid_at's UTC date; null when unpaid. */
export function paidDay(inv, zone) {
  if (!inv?.paid_at) return null;
  try { return dayOnTimsClock(inv.paid_at, zone); } catch { return null; }
}

/**
 * B431 (cycle 33): the facts a Finances › Invoices row never leaves out of its grey line on a phone: when it's due (or
 * how late, or when it was settled), as Stripe's app keeps the due date on every row, and a part-paid one's "Part paid"
 * and number (B198). From Stripe, the number and then the payer go first when the line won't fit; the line wraps rather
 * than lose these.
 */
// B520 (cycle 38): a draft waiting to send has no number yet, so its payer is what says whose it is: kept, the line
// wrapping rather than lose it ("Sam Carter", as Stripe's draft list always names the customer).
// B520's second half (cycle 39; NEXT.md 11 Dec 01:22 sweep answer 3 and 03:22): every invoice row keeps its payer at
// 390, not only a draft's, so each row says whose invoice it is, as Stripe's app does; the number goes first.
export const invoiceRowKeeps = (row) => [row?.partPaid, row?.partPaid ? row?.number : null, row?.who, row?.when].filter(Boolean);
/** The order a phone leaves an invoice row's facts out ([number, who, when, From Stripe]; highest first): From Stripe, then the number; the payer and when it's due are kept (invoiceRowKeeps). */
export const INVOICE_ROW_DROPS = [2, 1, 0, 3];

/**
 * Invoices' four lists, as M11 draws them: Waiting to send (drafts), Overdue, Sent and due, Paid this month. A search
 * matches the title, the number, who it's for or the amount; filters by client (a profile or organisation key), status
 * and year (the financial year's label). "Paid this month" and every paid day are on Tim's own clock.
 */
export function invoiceGroups({ invoices = [], today, names = {}, q = '', who = '', status = '', year = '', startMonth = DEFAULT_YEAR_START_MONTH, zone }) {
  const typed = String(q || '').trim().toLowerCase();
  const month = monthKey(today);
  const out = { waiting: [], overdue: [], sent: [], paid: [] };
  for (const inv of invoices || []) {
    if (!inv || inv.status === 'void' || inv.waived_at) continue;
    // fromStripe: brought in by the Stripe history import (097), shown with a quiet "From Stripe".
    const row = { id: inv.id, invoice: inv, fromStripe: inv.source === 'stripe_history', title: invoiceTitle(inv), number: invoiceNo(inv), who: invoiceWho(inv, names), amount: moneyWords(inv.status === 'paid' ? amountAfterCredits(inv) : left(inv) || amountAfterCredits(inv), inv.currency || 'GBP') };
    let group;
    if (inv.status === 'draft') { group = 'waiting'; row.when = draftDue(inv, today).row; row.sort = dueOf(inv, today); }
    else if (inv.status === 'sent' && left(inv) > 0) {
      // B198 part payments (cycle 25): "Part paid: £6,000 of £12,900, £6,900 still to pay" (NEXT.md 9 Dec 08:22).
      row.partPaid = partPaidWords(inv);
      const due = dueOf(inv, today);
      if (due < today) { group = 'overdue'; row.when = overdueWords(due, today); row.sort = due; }
      else { group = 'sent'; row.when = `Due ${dayWordsFrom(due, today)}`; row.sort = due; }
    } else if (inv.status === 'paid' && paidDay(inv, zone) && monthKey(paidDay(inv, zone)) === month) {
      group = 'paid'; row.when = `Settled ${dayWordsFrom(paidDay(inv, zone), today)}`; row.sort = `~${String(inv.paid_at)}`;
    }
    if (!group) {
      // Paid before this month: shown only when searched or filtered for.
      if (!(typed || who || status || year) || inv.status !== 'paid') continue;
      group = 'paid'; row.when = paidDay(inv, zone) ? `Settled ${dayWordsFrom(paidDay(inv, zone), today)}` : 'Settled'; row.sort = `~${String(inv.paid_at || '')}`;
    }
    if (who && who !== (inv.organisation_id ? `org:${inv.organisation_id}` : `person:${inv.profile_id}`)) continue;
    if (status && status !== group) continue;
    if (year) {
      const day = inv.issued_on || inv.due_on ? String(inv.issued_on || inv.due_on).slice(0, 10) : (dayOfInstant(inv.created_at) || '');
      if (!day || String(financialYear(day, startMonth).label) !== String(year)) continue;
    }
    if (typed && ![row.title, row.number, row.who, row.amount].some((w) => String(w).toLowerCase().includes(typed))) continue;
    out[group].push(row);
  }
  out.waiting.sort((a, b) => a.sort.localeCompare(b.sort));
  out.overdue.sort((a, b) => a.sort.localeCompare(b.sort));
  out.sent.sort((a, b) => a.sort.localeCompare(b.sort));
  out.paid.sort((a, b) => b.sort.localeCompare(a.sort));
  return out;
}

/**
 * An overdue invoice's reminders as one line of whole sentences ("Sent Fri 13 Nov and Mon 16 Nov. The next one goes on
 * Tue 24 Nov.", "2 of 3"; B280), and the newest one drafted and not yet sent (Send a reminder now sends it).
 */
export function reminderLines({ invoice, reminders = [], today, now = null, paused = false }) {
  // A draft below a later stage drafted or sent is retired, never offered (currentReminders; the Stage D break-it tester).
  const mine = currentReminders((reminders || []).filter((r) => r.invoice_id === invoice.id));
  const sent = mine.filter((r) => r.sent_at).sort((a, b) => String(a.sent_at).localeCompare(String(b.sent_at)));
  // One marked as sending (064) may have gone (follow-up 5): it is never offered as waiting, it counts towards the
  // reminders that may have gone, and Send again (after a check) sends it, never a new one.
  const unsure = mine.filter((r) => !r.sent_at && r.sending_at).sort((a, b) => String(a.sending_at).localeCompare(String(b.sending_at)));
  const waiting = mine.filter((r) => !r.sent_at && !r.sending_at).sort((a, b) => b.stage - a.stage)[0] || null;
  // B280 (NEXT.md 9 Dec 16:22, as B217 decided): every state is whole sentences with their stops, never facts run
  // together and never "the last one": "None sent yet. The 3-day reminder is ready to send.", "None sent yet. The first
  // goes on Sat 12 Dec.", "Sent Wed 9 Dec. The next one goes on Sat 12 Dec."
  const lines = [];
  if (sent.length) {
    const days = sent.map((r) => dayWordsFrom(dayOfInstant(r.sent_at), today));
    lines.push(`Sent ${days.length > 1 ? `${days.slice(0, -1).join(', ')} and ${days.at(-1)}` : days[0]}.`);
  } else if (!unsure.length && !paused) lines.push('None sent yet.');
  if (unsure.length) lines.push(`We couldn’t confirm the one of ${dayWordsFrom(dayOfInstant(unsure[0].sending_at), today)} went.`);
  const gone = sent.length + unsure.length;
  // Owed and not drafted yet (the nightly round drafts once a night): Send a reminder now drafts it and sends it, so
  // this panel, Needs you and Finances' own list agree (Stage D, item 15).
  // The days overdue on the payer's own clock, as the nightly round counts them (`now` given: payerToday).
  const owed = waiting || unsure.length || !invoice.due_on || !today ? null : stageOwed(Math.max(0, daysBetween(invoice.due_on, payerToday(invoice, today, now))), mine.map((r) => r.stage));
  const ready = waiting ? Number(waiting.stage) : owed;
  // B501 (cycle 37; NEXT.md 10 Dec 19:22): while the coach has paused them, nothing goes by itself, so the line says
  // so and promises no day and nothing ready, as Stripe's "Collection paused". With none sent, the "0 of 3" goes too
  // (no bare zero); once some have gone, "1 of 3" stays. Send a reminder now still sends one by hand.
  if (paused) {
    lines.push('Reminders are paused.');
    return { lines: [lines.join(' ')], sentences: lines, count: sent.length ? `${sent.length} of ${REMINDER_DAYS.length}` : null, waiting, unsure: unsure[0] || null, owed, paused: true };
  }
  if (ready) lines.push(`The ${ready}-day reminder is ready to send.`);
  else if (invoice.due_on && !unsure.length) {
    // The next stage after every one drafted or sent, on its own day (the nightly round drafts it then).
    const top = Math.max(0, ...mine.map((r) => Number(r.stage)).filter(Number.isFinite));
    const next = REMINDER_DAYS.find((d) => d > top);
    const on = next ? addDays(invoice.due_on, next) : null;
    if (on && on >= today) lines.push(`${gone === 0 ? 'The first goes on' : 'The next one goes on'} ${dayWordsFrom(on, today)}.`);
  }
  // One fact of whole sentences (B217: the coach sees one line), so a panel never runs two of them together.
  return { lines: lines.length ? [lines.join(' ')] : [], sentences: lines, count: `${sent.length} of ${REMINDER_DAYS.length}`, waiting, unsure: unsure[0] || null, owed };
}

/**
 * B282 and B302 (NEXT.md 9 Dec 16:22 and 17:22): the one 24-hour question for invoices and agreements. Send a reminder now within 24 hours of the last asks once, "You sent Chloe a reminder at
 * 15:28. Send another?", the time on the coach's own clock (the shown zone, time-zones.md rule 12); one sent yesterday
 * says "yesterday at 21:10".
 */
export function resendQuestion(name, sentAt, today) {
  const day = dayOfInstant(sentAt);
  const when = day && today && day !== today ? `yesterday at ${clockOfInstant(sentAt)}` : `at ${clockOfInstant(sentAt)}`;
  const who = String(name || '').trim();
  return `You sent ${who ? `${who} ` : ''}a reminder ${when}. Send another?`;
}

// ---------------------------------------------------------------- Needs you and Today's line

/** A reminder marked as sending this long ago with no word that it went may not have gone (follow-up 5, item 5). */
export const REMINDER_UNSURE_MS = 2 * 60 * 1000;
export const REMINDER_UNSURE_TITLE = 'We couldn’t confirm that reminder went.';

/** Reminders marked as sending, with no word that they went, for long enough that no send is still on its way. */
export function unsureReminders(reminders = [], nowMs = Date.now()) {
  return (reminders || []).filter((r) => r && !r.sent_at && r.sending_at && nowMs - new Date(r.sending_at).getTime() >= REMINDER_UNSURE_MS);
}

/** Overdue invoices listed one by one on Needs you, up to this many. */
export const OVERDUE_LINES = 3;

/**
 * Overview's Needs you, in M11's order: low cash, each overdue invoice, drafts waiting to send, company deadlines in
 * the next 2 weeks, and the year's targets to check after a new year copied them.
 * @returns {{ key: string, title: string, small?: string, link: string, to: string|null, invoiceId?: string }[]}
 */
// `draftedInNeedsYou` (cycle 3, B20): the invoices Needs you holds drafted (draftedInvoiceCount), so Overview's "waiting
// to send" counts what Needs you lists as well as the drafts kept in Finances; with any there, Check and send opens Needs you.
export function needsYouRows({ cash = null, invoices = [], deadlines = [], today, names = {}, targetsToCheck = false, associatesToPay = [], reminders = [], nowMs = Date.now(), coachId = null, now = null, draftedInNeedsYou = 0 }) {
  const rows = [];
  // The calm warning (11:05 item 4), never from an empty forecast (cashflow.js's `known`), opening Close the gap.
  if (cash?.needsYou) rows.push({ key: 'cash', title: cash.needsYou, link: 'Close the gap', to: '/coach/finances/cash-flow?gap=1', open: 'gap' });
  // A reminder that may have gone: never sent again by itself; the coach checks, then presses Send again.
  // Only the owner's own: an associate's is theirs to check and send again, from their Today (functionality tester).
  for (const r of unsureReminders(reminders, nowMs).filter((x) => !coachId || x.coach_id === coachId)) {
    const inv = (invoices || []).find((i) => i.id === r.invoice_id);
    if (!inv || inv.status !== 'sent') continue;
    rows.push({ key: `rem:${r.id}`, title: REMINDER_UNSURE_TITLE, small: invoiceWho(inv, names) ? `Check before sending again. It was for ${invoiceWho(inv, names)}.` : 'Check before sending again.', link: 'Send again', to: null, reminderId: r.id });
  }
  // Each overdue invoice on its own line, the longest overdue first; past OVERDUE_LINES of them, one line for them all.
  // Overdue on the payer's own clock (`now` given: payerToday), as Needs you and the nightly round count it.
  const overdue = (invoices || []).filter((inv) => inv.status === 'sent' && !inv.waived_at && inv.due_on && inv.due_on < payerToday(inv, today, now) && left(inv) > 0)
    .sort((a, b) => String(a.due_on).localeCompare(String(b.due_on)));
  if (overdue.length > OVERDUE_LINES) rows.push({ key: 'od', title: `${countFigure(overdue.length)} invoices are overdue.`, link: 'View them', to: '/coach/finances/invoices' });
  else for (const inv of overdue) {
    const d = Math.max(1, daysBetween(inv.due_on, payerToday(inv, today, now)));
    rows.push({ key: `od:${inv.id}`, title: `An invoice for ${moneyWords(left(inv), inv.currency || 'GBP')} is ${d === 1 ? '1 day' : `${d} days`} overdue.`, small: invoiceWho(inv, names), link: 'View the invoice', to: null, invoiceId: inv.id });
  }
  const inNeeds = Math.max(0, Number(draftedInNeedsYou) || 0);
  const drafts = (invoices || []).filter((i) => i.status === 'draft' && !i.waived_at).length + inNeeds;
  if (drafts) rows.push({ key: 'drafts', title: drafts === 1 ? '1 invoice is waiting to send.' : `${drafts} invoices are waiting to send.`, link: 'Check and send', to: inNeeds ? '/coach/needs-you' : '/coach/finances/invoices' });
  for (const d of nextDeadlines(deadlines, today)) {
    if (daysBetween(today, d.day) > 14) continue;
    rows.push({ key: `dl:${d.id}`, title: `${d.name} is due on ${dayWordsFrom(d.day, today)}.`, link: 'View the deadline', to: '/coach/finances/other' });
  }
  // The last day of each month: pay each associate, outside the portal (run 2's brief, step 5).
  if (payReminderDue(today)) {
    for (const a of associatesToPay) rows.push({ key: `pay:${a.coach_id}`, title: `Pay ${a.first} for ${monthName(today)}.`, link: `View ${a.first}`, to: '/coach/settings/coaches' });
  }
  if (targetsToCheck) rows.push({ key: 'targets', title: 'This year’s targets were copied from last year.', small: 'Check them, or raise them all by a percentage.', link: 'Check the targets', to: null, open: 'targets' });
  return rows;
}

/** Each deadline's next day from today on (a repeating one moves on by its repeat), soonest first. */
export function nextDeadlines(deadlines = [], today) {
  const step = { month: 1, quarter: 3, year: 12 };
  const out = [];
  for (const d of deadlines || []) {
    if (!d?.due_on) continue;
    let day = d.due_on;
    if (d.every && step[d.every]) {
      for (let k = 0; day < today && k < 1200; k += 1) {
        const m = addMonths(monthKey(d.due_on), step[d.every] * (k + 1));
        const want = Number(d.due_on.slice(8, 10));
        const last = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
        day = `${m}-${String(Math.min(want, last)).padStart(2, '0')}`;
      }
    }
    if (day < today || (d.done_on && d.done_on >= day)) continue;
    out.push({ ...d, id: d.id, name: d.name, day });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

/** "Companies House, each year" style line for a deadline's repeat. */
export const EVERY_WORDS = Object.freeze({ once: 'Once', month: 'Each month', quarter: 'Each quarter', year: 'Each year' });

/** A coach list row's id: coach_list (049) gives `coach_id`; a coaches row has `id`. */
export const coachIdOf = (c) => (c ? c.coach_id ?? c.id ?? null : null);
/** A coach list row's name: "Maya Example", else their first name. */
export const coachNameOf = (c) => (c && (c.full_name || c.display_name || c.first_name || c.display_first_name)) || 'Associate';

/** Associate pay in the forecast: each associate with their hourly rate (their row, else their latest statement's). */
export function associatesForForecast({ coaches = [], statements = [] }) {
  return (coaches || []).filter((c) => c && coachIdOf(c) && c.role !== 'owner' && c.active !== false).map((c) => {
    const id = coachIdOf(c);
    const latest = (statements || []).filter((s) => s.associate_id === id).sort((a, b) => String(b.month).localeCompare(String(a.month)))[0];
    // coaches.hourly_rate (049) is in pounds; else their latest statement's rate (the same rule as Settings, Coaches).
    const rate = (c.hourly_rate != null && Number.isFinite(Number(c.hourly_rate)) ? Math.round(Number(c.hourly_rate) * 100) : Number(latest?.rate_minor)) || 0;
    return { coach_id: id, name: coachNameOf(c), hourly_rate_minor: rate };
  }).filter((a) => a.hourly_rate_minor > 0);
}

/** Statements marked paid, as the cash flow's associate payouts. */
export const payoutsFrom = (statements = []) => (statements || []).filter((s) => s.paid_on).map((s) => ({ coach_id: s.associate_id, month: monthKey(s.month), amount_minor: Number(s.paid_minor ?? s.total_minor) || 0, paid_at: `${s.paid_on}T12:00:00Z` }));

/** Associates' sessions as the forecast reads them: one before now counts as held (the owner's read carries no outcome). */
export const associateSessionsForForecast = (rows = [], nowMs = 0) => (rows || []).map((r) => ({ coach_id: r.coach_id, starts_at: r.starts_at, minutes: r.minutes, outcome: Date.parse(r.starts_at) < nowMs ? 'held' : null }));

/**
 * Each month's associate pay for the work delivered in it (the minimum is measured after it): a saved statement's
 * total, else 062's associate_month_minutes for that month when read, else 058's sessions (an ended one as held).
 * @returns {Record<string, number>} pence by 'YYYY-MM'
 */
export function associatePayByMonth({ associates = [], months = [], statements = [], monthMinutes = null, sessions = [], noShowsPaid = false, zone }) {
  const out = {};
  for (const m of months || []) {
    const month = monthKey(m);
    let total = 0;
    for (const a of associates || []) {
      const st = (statements || []).find((x) => x && x.associate_id === a.coach_id && monthKey(String(x.month).slice(0, 7)) === month);
      if (st) { total += Number(st.total_minor) || 0; continue; }
      const fn = minutesFromFunction({ coachId: a.coach_id, month, monthMinutes, noShowsPaid });
      total += fn ? Math.round((fn.minutes * a.hourly_rate_minor) / 60)
        : associateMonth({ coachId: a.coach_id, rateMinor: a.hourly_rate_minor, sessions, month, zone, noShowsPaid }).payMinor;
    }
    out[month] = total;
  }
  return out;
}

/**
 * Everything Finances reads, gathered once from the store's rows: the income lines, the cash flow for `months` ahead
 * and Today's line. `rows` holds the store's lists (CoachApp's context), and `monthMinutes` 062's associate minutes
 * by month when read ({ 'YYYY-MM': rows }). Needs you and Today's line both follow the chosen months' cash flow.
 */
export function financeModel(rows, { today, months = 6, includeLikely = false, nowMs = 0 } = {}) {
  const settings = rows.financeSettings || {};
  const startMonth = Number(settings.year_start_month) || DEFAULT_YEAR_START_MONTH;
  const lines = incomeLines({ payments: rows.payments || [], creditNotes: rows.creditNotes || [], invoices: rows.invoices || [] });
  const versions = (rows.agreementVersions || []).filter((v) => v.status === 'signed' || v.client_signed_at);
  const repeating = repeatingFrom(rows.orgDeals);
  const associates = associatesForForecast({ coaches: rows.coaches, statements: rows.statements });
  const monthMinutes = rows.monthMinutes || null;
  const sessions = associateSessionsForForecast(rows.associateSessions, nowMs);
  const associatePayouts = payoutsFrom(rows.statements);
  const common = { today, settings, lines, outgoings: rows.outgoings || [], deadlines: rows.deadlines || [], invoices: rows.invoices || [], versions, agreements: rows.agreements || null, repeating,
    associates, sessions, associatePayouts, monthMinutes };
  const cash = cashFlow({ ...common, months: [3, 6, 12].includes(months) ? months : 6, leads: leadsForForecast(rows.leads, rows.leadStages), includeLikely });
  const today6 = months === 6 && !includeLikely ? cash : cashFlow({ ...common, months: 6 });
  // Needs you and Today's line name the same low-cash month: the chosen months' forecast, signed work only.
  const chosen = includeLikely ? cashFlow({ ...common, months: [3, 6, 12].includes(months) ? months : 6 }) : cash;
  const line = todayFinanceLine({ today, lines, targets: rows.financeTargets || [], cashShort: chosen.todayShort, overdueCount: overdueCount(rows.invoices || [], today) });
  const fy = financialYear(today, startMonth);
  const associatePay = associatePayByMonth({ associates, months: fy.months.filter((m) => m <= monthKey(today)), statements: rows.statements, monthMinutes, sessions,
    noShowsPaid: Boolean(settings.no_shows_paid) });
  return { settings, startMonth, lines, versions, agreements: rows.agreements || null, repeating, associates, cash, cash6: today6, cashChosen: chosen, line, associatePay, monthMinutes };
}

/** A package's two prices in words: "£7,460", "£2,460/month"; '' for none. */
export function priceWords(minor, per = 'once') {
  if (minor == null || minor === '') return '';
  return per === 'month' ? rateWords(Number(minor), 'month') : moneyWords(Number(minor));
}

/** A package's grey line: "About £830/hr", else "Monthly" or "A day", else its own detail. */
export function packageDetail(p, { vatOn = false } = {}) {
  if (p.detail) return p.detail;
  if (p.per === 'month') return 'Monthly';
  if (p.per === 'day') return 'A day';
  return perHourWords(Number(p.org_price_minor ?? p.personal_price_minor), Number(p.hours), { includesVat: vatOn && p.org_price_minor == null }) || '';
}

/** Pricing's sections, in the sectors' order, then any sector a package names that isn't listed, then "Other". */
export function pricingSections(packages = [], sectors = []) {
  const names = (sectors || []).map((s) => s.name);
  const by = new Map();
  for (const p of packages || []) {
    const key = p.sector || 'Other';
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(p);
  }
  const order = [...names.filter((n) => by.has(n)), ...[...by.keys()].filter((k) => !names.includes(k) && k !== 'Other'), ...(by.has('Other') ? ['Other'] : [])];
  return order.map((name) => ({ name, packages: by.get(name) }));
}

/** A discount's grey line: "All packages", or the packages' names ("Leadership Accelerator and Partnership" style). */
export function discountFor(d, packages = []) {
  if (d.all_packages !== false) return 'All packages';
  const names = (d.package_ids || []).map((id) => (packages || []).find((p) => p.id === id)?.name).filter(Boolean);
  if (!names.length) return 'No packages yet';
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** "15% off", "£500 off". */
export const discountWords = (d) => (d.percent != null ? `${Number(d.percent)}% off` : `${moneyWords(Number(d.amount_minor))} off`);

/**
 * A sent invoice's page label (cycle 4, NEXT.md 8 Dec 00:35): the invoice number only, since the Back link above it
 * already names the client or organisation. The payer's name joins only when Back doesn't name them (Back to Today).
 */
export function sentInvoiceLabel({ number = null, who = '', backNamesThem = false } = {}) {
  const parts = [number || null, backNamesThem ? null : (who || null)].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

/**
 * The reminder log (cycle 29; NEXT.md 9 Dec 18:22 item 4; 174), as Stripe's activity log: every time any of these
 * reminders went, oldest first, on the coach's own clock. "Sent 3 times: Wed 9 Dec 15:28, Thu 10 Dec 09:02, Fri 11 Dec
 * 10:15." and "Sent once: Wed 9 Dec 15:28." Before 174 a row's `sends` isn't there, so its one `sent_at` is read.
 * Null when none has gone.
 */
export function reminderLog(reminders = [], today = null) {
  const at = [];
  for (const r of reminders || []) {
    const list = Array.isArray(r?.sends) && r.sends.length ? r.sends : r?.sent_at ? [r.sent_at] : [];
    for (const s of list) if (s && !Number.isNaN(new Date(s).getTime())) at.push(new Date(s));
  }
  if (!at.length) return null;
  const seen = new Set();
  const times = at.sort((a, b) => a - b).filter((d) => (seen.has(d.getTime()) ? false : seen.add(d.getTime())))
    .map((d) => `${dayWordsFrom(dayOfInstant(d), today)} ${clockOfInstant(d)}`);
  const n = times.length;
  return `Sent ${n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`}: ${times.join(', ')}.`;
}
