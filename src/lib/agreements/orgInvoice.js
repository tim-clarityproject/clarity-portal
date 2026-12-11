import { addDays, dayKeyWords } from '../time/index.js';
import { hoursFigure, moneyText, rateText } from './currency.js';
import { isProBono, sessionPriceFor, splitPercentOf, unitOfRow } from '../coach/engagementInvoice.js';

// Invoicing an organisation (brief items 25 to 28 and 34; M28's s-org-billing, s-inv-new, s-inv-pdf, s-inv-sent): from
// logged coaching sessions or hours (untick any to leave off), at the hourly rate from its sponsor agreement or its
// billing profile (editable on any invoice), addressed to it, quoting the PO, supplier number and reference, due by its
// terms, settled by bank transfer quoting the invoice number. One PDF: the invoice, a timesheet page where asked, then
// each attachment. It won't send while the profile's needs aren't met, each with a calm message.
// Checked by tests/performance/agreements-org-invoice.test.mjs.

/** The hourly rate: what the coach typed on this invoice, else the sponsor agreement's, else the profile's. */
export function rate(profile, sponsorTerms, typed) {
  if (typed != null && Number(typed) > 0) return Math.round(Number(typed));
  const fromSponsor = Number(sponsorTerms?.rateMinor ?? sponsorTerms?.hourlyRateMinor);
  if (fromSponsor > 0) return fromSponsor;
  return Number(profile?.hourly_rate_minor) > 0 ? Number(profile.hourly_rate_minor) : 0;
}

/** The ticked rows: [{ key, minutes, ... }] with { [key]: true } ticks (every row ticked to start with). */
export const rows = (all, ticked) => (all || []).filter((r) => ticked?.[r.key] !== false);
export const minutesOf = (list) => (list || []).reduce((a, r) => a + (Number(r.minutes) || 0), 0);
/** Total in minor units: £300/hr for 300 minutes → £1,500. */
export const total = (list, rateMinor) => Math.round(minutesOf(list) * (Number(rateMinor) || 0) / 60);
export const dueOn = (today, termsDays = 30) => addDays(today, Number(termsDays) || 30);

/** "Logged since the last invoice, at £300/hr. Untick to leave off." */
export const introLine = (rateMinor, c = 'GBP') => `Logged since the last invoice, at ${rateText(rateMinor, 'hour', c)}. Untick to leave off.`;
/** "5 hours, so £1,500. Due within 30 days." */
export const totalLine = (list, rateMinor, termsDays = 30, c = 'GBP') => `${hoursFigure(minutesOf(list))}, so ${moneyText(total(list, rateMinor), c)}. Due within ${termsDays} days.`;
/** "Cymru Active needs evidence, such as a screenshot of your hours." */
export const evidenceHint = (orgName) => `${orgName} needs evidence, such as a screenshot of your hours.`;

export const NONE_TICKED = 'Tick at least one coaching session.';
/** What stops it being sent, in M28's words, the first first: [] when it can go. */
export function problems({ orgName, profile = {}, rows: ticked = [], poNumber = '', evidence = [] }) {
  const out = [];
  if (!ticked.length) out.push(NONE_TICKED);
  if (profile.needs_po && !String(poNumber || '').trim()) out.push(`${orgName} needs a purchase order on the invoice. Add the PO number first.`);
  if (profile.evidence_required && !(evidence || []).length) out.push(`Add the screenshot of your hours first. ${orgName} won’t accept the invoice without it.`);
  return out;
}

/**
 * B344 (NEXT.md 9 Dec 22:22, 10 Dec 17:22 answer 6): the preview's line says who it goes from, as the email does (from the
 * coach's full name, Reply-To the coach): "One file, the invoice. It goes from Alex Morgan, and replies come to you."
 */
export function previewSayWords({ pages = 1, coachName = '' } = {}) {
  const who = String(coachName || '').trim();
  const from = who ? `It goes from ${who}, and replies come to you.` : 'It goes in your name, and replies come to you.';
  return `${pages > 1 ? 'One file: the invoice, then the pages that go with it.' : 'One file, the invoice.'} ${from}`;
}
/**
 * B360 (NEXT.md 10 Dec 17:22 answer 5): who an organisation's invoice can go to, as Stripe Invoicing asks for the email
 * on the invoice itself: the organisation's billing email (098) and every contact with an email, invoices contacts first,
 * each address once. [{ key, name, email, sub }]
 */
export function sentToChoices({ organisation = null, contacts = [] } = {}) {
  const out = [];
  const seen = new Set();
  const add = (name, email, sub, key) => {
    const e = String(email || '').trim();
    if (!e || seen.has(e.toLowerCase())) return;
    seen.add(e.toLowerCase());
    out.push({ key, name: String(name || '').trim() || e, email: e, sub });
  };
  const forInvoices = (c) => (Array.isArray(c.roles) && c.roles.includes('invoices')) || /finance|invoice|accounts/i.test(String(c.job_title || ''));
  const list = (contacts || []).filter((c) => !organisation || c.organisation_id === organisation.id);
  const sorted = [...list.filter(forInvoices), ...list.filter((c) => !forInvoices(c))];
  if (organisation?.billing_email) add(organisation.billing_contact || '', organisation.billing_email, 'Billing email', 'org');
  for (const c of sorted) add(c.name, c.email, c.job_title || (forInvoices(c) ? 'Invoices' : ''), `contact:${c.id}`);
  return out;
}
/** B360: the refusal when an organisation's invoice has nowhere to go; it moves the coach to the Sent to row. */
export const CHOOSE_SENT_TO = 'Choose who this goes to.';
/** B360: the toast after the email picked (or added) on the invoice is kept on their billing details. */
export const SENT_TO_SAVED = 'Saved to their billing details.';

/** Pages in the one PDF: the invoice, a timesheet page where asked, then one page an attachment (as M28 counts). */
export const pageCount = ({ timesheet = false, attachments = 0 }) => 1 + (timesheet ? 1 : 0) + Math.max(0, Number(attachments) || 0);
export const pageWords = (n) => `${n} ${n === 1 ? 'page' : 'pages'}`;
/** "Invoice CLARITY-1251, Cymru Active, 25 Nov 2026.pdf" (PDF rule: named in words). */
export function fileName({ number, orgName, day }) {
  const words = dayKeyWords(day, { year: true }).replace(/^[A-Z][a-z]{2} /, '');
  // Cycle 40 (the tests helper's find): a number not given yet (an invoice Stripe hasn't numbered) names no number,
  // never a bare "CLARITY-".
  const blank = number == null || (typeof number === 'string' && !number.trim()) || (typeof number === 'number' && !Number.isFinite(number));
  const shown = blank ? '' : typeof number === 'string' ? number.trim() : `CLARITY-${number}`;
  return `Invoice${shown ? ` ${shown}` : ''}, ${String(orgName || '').replace(/[\\/:*?"<>|]/g, '')}, ${words}.pdf`;
}
/** The line on the invoice: "Coaching for Elite Football League, 4 coaching sessions, 3 to 24 Nov 2026 (timesheet on page 2)". */
export function descriptionLine({ orgName, count, firstDay, lastDay, timesheet }) {
  const words = (d) => dayKeyWords(d, { year: true }).replace(/^[A-Z][a-z]{2} /, '').split(' ');
  const [ad, am, ay] = words(firstDay);
  const b = words(lastDay).join(' ');
  const span = firstDay === lastDay ? b : ay === b.split(' ')[2] && am === b.split(' ')[1] ? `${ad} to ${b}` : ay === b.split(' ')[2] ? `${ad} ${am} to ${b}` : `${ad} ${am} ${ay} to ${b}`;
  return `Coaching for ${orgName}, ${count} coaching ${count === 1 ? 'session' : 'sessions'}, ${span}${timesheet ? ' (timesheet on page 2)' : ''}`;
}

/**
 * B427 (cycle 33; NEXT.md 10 Dec 06:22 answer 1, "S32-1"): the price of one coaching session on a client's engagement,
 * whatever its kind, as Stripe and Xero put the agreed unit price on the line. A price of a session (per session, a set
 * number of sessions, a fixed period invoiced by the session, its own price for another length or pro rata:
 * sessionPriceFor), a block of hours' session at its hourly rate, or a set number of sessions priced as a package (the
 * package over its sessions). Null where the engagement says no price of a session: pro bono, no price, a monthly fee,
 * a workshop or a fixed period's package with no count.
 */
export function engagementSessionPrice(e, minutes) {
  if (!e || isProBono(e) || !(Number(e.price_minor) > 0)) return null;
  const unit = unitOfRow(e);
  if (unit === 'session' || unit === 'hour') {
    const p = sessionPriceFor(e, Number(minutes) || null);
    return Number.isFinite(p) && p > 0 ? p : null;
  }
  if (unit === 'package' && e.kind === 'sessions' && Number(e.sessions_total) > 0) return Math.round(Number(e.price_minor) / Number(e.sessions_total));
  return null;
}

/**
 * B89 (cycle 6) and B427 (cycle 33): the engagement's price wins. A coaching session whose client has an engagement this
 * organisation funds, of any kind, with a price of a session (engagementSessionPrice: "£150 a session") is invoiced at
 * that price, in that currency, one line a price, never at the billing page's hourly rate. A session with no such
 * price takes the price of a session typed on this invoice (`sessionPriceMinor`, B427's "No price for this session. Add
 * one"), else the hourly rate (the billing page's, a sponsor agreement's, or typed on this invoice); time logged takes
 * the hourly rate. One invoice is in one currency, so rows in two currencies are refused, plainly.
 *   rows         the ticked rows: a session has `kind: 'session'` or `sessionId`, and `profileId`
 *   engagements  the coach's engagements (profile_id, organisation_id, kind, price_minor, price_per, currency, status, …)
 * Answers { currency, lines, total, hourly (the rows at the hourly rate), perSession (the rows at a price), unpriced (the
 * rows with no price at all: never a £0 line), problem, orgShare (the session rows charged at the organisation's share of
 * a split, B462: claimed for its share only, so the client's own share is still drafted from the engagement), shares
 * ({ [row key]: { pct, price, whole, currency } } for those rows, said under each on the page) }.
 */
export function pricedLines({ orgName = '', rows: list = [], engagements = [], organisationId = null, rateMinor = 0, sessionPriceMinor = 0, profileCurrency = 'GBP', timesheet = false }) {
  const isSession = (row) => row.kind === 'session' || Boolean(row.sessionId);
  const theirs = (row) => (engagements || []).filter((x) => x && x.profile_id === row.profileId && x.organisation_id === organisationId && x.status !== 'ended');
  // B462 (cycle 35; NEXT.md 10 Dec 12:22 f): a client the organisation funds with them (114's split_percent) is charged
  // to the organisation at its share only, as splitDraft shares an engagement's drafts: "(60% of £150)".
  const shareOf = (row) => (isSession(row) && row.profileId ? theirs(row).map(splitPercentOf).find(Boolean) || null : null);
  const priceOf = (row) => {
    if (!isSession(row) || !row.profileId) return null;
    for (const e of theirs(row)) {
      const price = engagementSessionPrice(e, row.minutes);
      if (price) return { price, currency: e.currency || profileCurrency };
    }
    return null;
  };
  const typed = Number(sessionPriceMinor) > 0 ? Math.round(Number(sessionPriceMinor)) : 0;
  const byPrice = new Map();
  const hourly = [];
  const orgShare = [];
  const shares = {};
  for (const r of list || []) {
    const whole = priceOf(r) || (typed && isSession(r) ? { price: typed, currency: profileCurrency } : null);
    if (!whole) { hourly.push(r); continue; }
    const pct = shareOf(r);
    const p = pct ? { ...whole, price: Math.round((whole.price * pct) / 100), whole: whole.price, pct } : whole;
    if (pct) { orgShare.push(r); shares[r.key] = { pct, price: p.price, whole: p.whole, currency: p.currency }; }
    const key = `${p.currency}:${p.price}:${p.pct || ''}:${p.whole || ''}`;
    if (!byPrice.has(key)) byPrice.set(key, { ...p, rows: [] });
    byPrice.get(key).rows.push(r);
  }
  const span = (rs) => {
    const sorted = [...rs].sort((x, y) => String(x.day).localeCompare(String(y.day)));
    return descriptionLine({ orgName, count: sorted.length, firstDay: sorted[0].day, lastDay: sorted.at(-1).day, timesheet });
  };
  const lines = [];
  const perSession = [];
  for (const g of byPrice.values()) {
    perSession.push(...g.rows);
    const share = g.pct ? ` (${g.pct}% of ${moneyText(g.whole, g.currency)})` : '';
    lines.push({ description: `${span(g.rows)}${share}`, detail: `${moneyText(g.price, g.currency)} a session${share}`, quantity: g.rows.length, unitMinor: g.price,
      amount: g.rows.length * g.price, currency: g.currency });
  }
  const rate = Number(rateMinor) > 0 ? Number(rateMinor) : 0;
  // Never a £0 line (B427): rows with no price wait, each said on its own row, until a price or rate is there.
  if (hourly.length && rate) lines.push({ description: span(hourly), minutes: minutesOf(hourly), rateMinor: rate, amount: total(hourly, rate), currency: profileCurrency });
  const unpriced = rate ? [] : hourly;
  const currencies = [...new Set(lines.map((l) => l.currency))];
  const currency = currencies[0] || profileCurrency;
  const problem = currencies.length > 1
    ? `An invoice is in one currency, so untick the sessions in ${currencies.map((c) => moneyText(0, c).replace(/[\d.,\s]/g, '') || c).join(' or the ones in ')}.`
    : null;
  return { currency, lines: lines.map(({ currency: _c, ...l }) => l), total: lines.reduce((a, l) => a + l.amount, 0), hourly, perSession, unpriced, problem, orgShare, shares };
}

/** B462: a split row's share, said under it: "Harbour Rowing pays 60%: £90 of £150." */
export const shareWords = (orgName, share) => `${orgName} pays ${share.pct}%: ${moneyText(share.price, share.currency)} of ${moneyText(share.whole, share.currency)}.`;

/** A row's missing price, said on the row (B427): "No price for this session." or "No hourly rate for this time." */
export const missingPriceWords = (row) => ((row?.kind === 'session' || row?.sessionId) ? 'No price for this session.' : 'No hourly rate for this time.');
/** What stops a send with a row unpriced, said on the page's first unpriced row rather than above the card (B427). */
export const UNPRICED = 'Add a price for every session first.';

/**
 * The Total's words (B427): sessions counted as sessions and time as hours, then the money: "1 session, £150", "2
 * sessions and 1.5 hours, £600". With a row still unpriced it never says £0: "1 session, waiting for its price".
 */
export function totalWords(priced, currency = 'GBP') {
  const p = priced || {};
  const waiting = p.unpriced || [];
  const sessions = (p.perSession || []).length + waiting.filter((r) => r.kind === 'session' || r.sessionId).length;
  const hourMinutes = minutesOf((p.hourly || []).filter((r) => !(r.kind === 'session' || r.sessionId) || !waiting.includes(r)));
  const parts = [];
  if (sessions) parts.push(`${sessions} ${sessions === 1 ? 'session' : 'sessions'}`);
  if (hourMinutes) parts.push(hoursFigure(hourMinutes));
  const what = parts.join(' and ');
  if (!waiting.length) return `${what}, ${moneyText(p.total || 0, currency)}`;
  if (!(p.total > 0)) return `${what}, waiting for ${waiting.length === 1 ? 'its price' : 'their prices'}`;
  return `${what}, ${moneyText(p.total, currency)} so far, ${waiting.length} waiting for ${waiting.length === 1 ? 'its price' : 'their prices'}`;
}

/**
 * B231 (cycle 25; Stripe's "Add pending invoice items"): what Finances' New invoice offers when the organisation picked
 * has sessions or logged time waiting to be invoiced (orgInvoiceRows), leading to its own invoice: "Invoice the 1
 * session since the last invoice". Null when nothing waits.
 */
export function pendingInvoiceWords(rows) {
  const sessions = (rows || []).filter((r) => r.kind === 'session').length;
  const entries = (rows || []).filter((r) => r.kind === 'entry').length;
  if (!sessions && !entries) return null;
  const s = sessions === 1 ? 'the 1 session' : `the ${sessions} sessions`;
  if (sessions && entries) return `Invoice ${s} and the time logged since the last invoice`;
  if (sessions) return `Invoice ${s} since the last invoice`;
  return 'Invoice the time logged since the last invoice';
}
