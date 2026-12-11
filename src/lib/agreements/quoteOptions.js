// The quote's shape (M29, approved by Tim on 30 Nov 2026 at 14:13; decisions part 13, 14:14), one thing per section and
// no numbered sections: A note from Tim (the coach's own words), Desired outcomes (the client's own), What's included
// (the value as an itemised list), Choose your option (only when the coach lets them choose, one to three; with one it
// reads Your investment), Terms (the first-month break point and the open-until date), Your first session, then Accept
// my quote. Return on investment shows only when the coach switches it on; one client quote can be added, off by default.
//
// The coach's choices live in the version's terms as `quote`:
//   quote.choose      let the client choose between options (false by default)
//   quote.options     up to two more options beside the agreement's own: [{ key, months, sessions, totalMinor }]
//   quote.roi         { on, text }: the return on investment, in the coach's words (off by default)
//   quote.clientQuote { on, text, by }: one client's words (off by default)
// Accepting an option other than the agreement's own makes the agreement from that option (withOption): its months,
// coaching sessions and total, the rest as the coach set it. Checked by tests/performance/quote-options.test.mjs.
import { noRhythm, oftenWords } from './endDate.js';
import { addDays, dayKeyWords } from '../time/index.js';
import { lowerFirst, moneyText, rateText } from './currency.js';
import { mixedLengths, sessions as sessionTotal } from './pricing.js';
import { UPFRONT_PERCENT, canChoose, finalTotal, sixUpFront } from './upfront.js';
import { agreementTotal, firstPayment, settleOptions } from './settling.js';
import { isPerSession, kindOf, PLACES } from './terms.js';
import { termMonths } from './standardWording.js';

export const MAX_OPTIONS = 3;
export const OPTION_KEYS = Object.freeze(['b', 'c']);
export const QUOTE_WORDS = Object.freeze({
  title: 'Your quote',
  note: (coachFirst) => `A note from ${String(coachFirst || '').trim().split(/\s+/)[0] || 'your coach'}`,
  outcomes: 'Desired outcomes',
  included: 'What’s included',
  choose: 'Choose your option',
  investment: 'Your investment',
  roi: 'Return on investment',
  clientQuote: 'From a client',
  extras: 'Add if you’d like',
  terms: 'Terms',
  firstSession: 'Your first session',
  firstSessionLine: 'You can book your first session as soon as your first invoice is settled.',
  breakPoint: 'If coaching isn’t right for you after the first month, either of us can stop there, and you only invest in that month.',
  openUntil: (day) => `This quote is open until ${dayKeyWords(day)}.`,
  accept: 'Accept my quote',
  ask: (coachFirst) => `Ask ${String(coachFirst || '').trim().split(/\s+/)[0] || 'your coach'} a question`,
  next: 'Next, you’ll sign your agreement and settle your first invoice.',
  pickFirst: 'Choose an option first.',
  // B183 (NEXT.md 9 Dec 05:22 item 6): the quote asks how the client settles, picked, never typed.
  pay: 'How you’d like to settle',
  payFirst: 'Choose how you’d like to settle first.',
});

/** "For Priya Mehta, open until Sun 27 Dec". */
export const quoteFor = (clientName, validUntil) => [clientName ? `For ${String(clientName).trim()}` : null, validUntil ? `open until ${dayKeyWords(validUntil)}` : null]
  .filter(Boolean).join(', ').replace(/^open/, 'Open');

/** The day a term of `months` ends: the day before the same date that many months on. */
export function endAfterMonths(startsOn, months) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(startsOn || ''));
  const n = Math.round(Number(months) || 0);
  if (!m || n < 1) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1 + n, Number(m[3])));
  return addDays(d.toISOString().slice(0, 10), -1);
}

/** The agreement's own option, as the quote shows it. */
function mainOption(t) {
  return { key: 'main', months: termMonths(t), sessions: sessionTotal(t), totalMinor: finalTotal(t, 'plan', []), recommended: true, own: true };
}

/** The options the client may choose from: the agreement's own first (recommended), then the coach's others; one when they can't choose. */
export function optionsOf(t) {
  const main = mainOption(t);
  const q = t?.quote || {};
  if (!q.choose || kindOf(t) !== 'sessions') return [main];
  const more = (Array.isArray(q.options) ? q.options : [])
    // Only a real option: a price of at least 1 in its currency, 1 to 200 sessions over 1 to 24 months, and never the
    // agreement's own again (the break-it tester, 1 Dec).
    .filter((o) => OPTION_KEYS.includes(o?.key) && Number(o.months) >= 1 && Number(o.months) <= 24 && Number(o.sessions) >= 1 && Number(o.sessions) <= 200
      && Number(o.totalMinor) >= 100 && !(Number(o.months) === main.months && Number(o.sessions) === main.sessions))
    .slice(0, MAX_OPTIONS - 1)
    .map((o) => ({ key: o.key, months: Math.round(Number(o.months)), sessions: Math.round(Number(o.sessions)), totalMinor: Math.round(Number(o.totalMinor)), recommended: false, own: false }));
  return [main, ...more];
}

/** "6 months, recommended" or "3 months". */
export const optionName = (o) => `${o.months} ${o.months === 1 ? 'month' : 'months'}${o.recommended ? ', recommended' : ''}`;

/** "12 sessions. £9,600 in full, or £1,600/month for 6 months" (a month's figure only where it's settled monthly). */
export function optionLine(o, t) {
  const c = t?.currency || 'GBP';
  const count = `${o.sessions} ${o.sessions === 1 ? 'session' : 'sessions'}.`;
  // B183: where the client chooses between in full (5% off) and the plan, the line is the count alone and the choice
  // below it carries the figures (payChoices), so the quote never shows a figure the agreement won't.
  if (canChoose(t) && kindOf(t) === 'sessions') return count;
  const head = `${count} ${moneyText(o.totalMinor, c)} in full`;
  if (t?.settle === 'equal' && o.months > 1) {
    // Exact, as the instalments are (settling.js: the pennies left over go on the first).
    const each = Math.floor(o.totalMinor / o.months);
    const firstOne = o.totalMinor - each * (o.months - 1);
    return firstOne === each
      ? `${head}, or ${moneyText(each, c)}/month for ${o.months} months`
      : `${head}, or ${o.months} monthly payments of ${moneyText(each, c)}, with ${moneyText(firstOne, c)} for the first`;
  }
  return head;
}

/**
 * The agreement made from an option other than its own: the option's months, coaching sessions (the first block's
 * length) and total, ending that many months after it starts. Its own option, or an unknown key, leaves it as it is.
 */
export function withOption(t, key) {
  const o = optionsOf(t).find((x) => x.key === key);
  if (!o || o.own) return t;
  // A first session of its own length (a longer first one) is kept, then the usual length, as the quote showed it.
  const b = (t.blocks || []).filter((x) => Number(x?.n) > 0);
  const blocks = b.length > 1 && Number(b[0].n) === 1 && o.sessions > 1
    ? [{ n: 1, minutes: Number(b[0].minutes) || 60 }, { n: o.sessions - 1, minutes: Number(b[1].minutes) || 60 }]
    : [{ n: o.sessions, minutes: Number(b[b.length - 1]?.minutes) || 60 }];
  const endsOn = endAfterMonths(t.startsOn, o.months) || t.endsOn;
  const next = { ...t, coaching: `${o.months}-month coaching`, blocks, months: o.months, priceMode: 'total', totalMinor: o.totalMinor,
    discounts: [], endsOn, endsPicked: true, optionChosen: o.key };
  delete next.termTotal;
  delete next.gbpMinor;
  return next;
}

/** The keys an option may change, as 073's quote_accept_option checks them. */
export const OPTION_CHANGES = Object.freeze(['coaching', 'blocks', 'months', 'priceMode', 'totalMinor', 'discounts', 'endsOn', 'endsPicked', 'optionChosen',
  'termTotal', 'gbpMinor', 'extrasChosen', 'choice']);

/** "Coaching sessions every 2 weeks, 60 minutes on Zoom" (no count: each option has its own). */
function sessionsWords(t) {
  const k = kindOf(t);
  const place = PLACES[t?.place] || PLACES.zoom;
  if (k === 'retainer') return t.retainer?.sessions ? `Coaching sessions: ${lowerFirst(t.retainer.sessions)}, ${place}` : `Coaching sessions ${place}`;
  const rhythm = t?.rhythm && !noRhythm(t.rhythm) ? ` ${oftenWords(t.rhythm)}` : '';
  // Mixed lengths say which comes first, never a count (each option has its own): "the first 90 minutes, then 60 minutes".
  const b = (t?.blocks || []).filter((x) => Number(x?.n) > 0);
  const length = mixedLengths(t) && b.length > 1
    ? `the first ${Number(b[0].n) === 1 ? '' : `${b[0].n} `}${b[0].minutes} minutes, then ${b[1].minutes} minutes,`
    : `${Number(b[0]?.minutes) || 60} minutes`;
  return `Coaching sessions${rhythm}, ${length} ${place}`;
}

/** What's included: the value as an itemised list, in M29's words; the Health Check only when the coach ticked it. */
export function includedList(t) {
  const out = [
    'A Mission and Outcome Objectives you’re working to',
    'Performance Sprints, with a Performance score you can see week by week',
    sessionsWords(t),
    'A written summary after each session',
  ];
  if (t?.adhoc !== false) out.push('Messages between sessions, with a reply within 2 working days');
  if (t?.portal !== false) out.push(t?.level === 'Individual' ? 'Your own account in The Clarity Portal' : 'Your own account in The Clarity Portal, with every tool');
  out.push('A check-in at the start, and reviews halfway and at the end');
  if (t?.healthCheck) out.push('A Health Check at the start and the end');
  if (t?.visitDays?.n) out.push(`${t.visitDays.n} visit or workshop ${t.visitDays.n === 1 ? 'day' : 'days'}, in person`);
  return out;
}

/** The client's own outcomes, one per line, from what the coach wrote down with them (the agreement's goals). */
export function outcomesList(t) {
  const g = t?.goals;
  const list = Array.isArray(g) ? g : String(g || '').split(/\n|;|•/);
  return list.map((x) => String(x || '').trim().replace(/^[-–]\s*/, '').replace(/\.$/, '')).filter(Boolean).slice(0, 12);
}

/** Whether the break point is offered (coaching sessions and a retainer, as the agreement's ending clause says it). */
export const hasBreakPoint = (t) => ['sessions', 'retainer'].includes(kindOf(t)) && !isPerSession(t);

/**
 * B183 (NEXT.md 9 Dec 05:22 item 6 and 08:22): how the client settles, asked on the quote when the agreement lets them
 * choose (upfront.js canChoose): [{ value: 'upfront' | 'plan', label, totalMinor, firstMinor }], in full first.
 * "In full, £16,606 (5% off)" and "12 monthly payments of £1,456.66, with £1,456.74 for the first". The figures come from
 * the same rules the agreement's Main points and its first invoice use (settling.js agreementTotal and firstPayment),
 * so the quote, the signed agreement and the first invoice show one figure. `t` is the chosen option's terms
 * (withOption), `chosen` the extras ticked. Empty when there's nothing to choose.
 */
export function payChoices(t, chosen = []) {
  if (!canChoose(t)) return [];
  const c = t?.currency || 'GBP';
  const k = kindOf(t);
  const at = (choice) => ({ totalMinor: agreementTotal(t, choice, chosen), firstMinor: firstPayment(t, choice, chosen) });
  if (k === 'retainer') {
    const fee = Number(t.retainer?.feeMinor) || 0;
    return [
      { value: 'upfront', label: `6 months in full, ${moneyText(sixUpFront(fee), c)} (${UPFRONT_PERCENT}% off)`, ...at('upfront') },
      { value: 'plan', label: rateText(fee, 'month', c), ...at('plan') },
    ];
  }
  const plan = settleOptions(t, chosen).find((x) => x.value === t.settle);
  const up = at('upfront');
  return [
    { value: 'upfront', label: `In full, ${moneyText(up.totalMinor, c)} (${UPFRONT_PERCENT}% off)`, ...up },
    { value: 'plan', label: plan ? plan.label.charAt(0).toUpperCase() + plan.label.slice(1) : '', ...at('plan') },
  ].filter((x) => x.label);
}
