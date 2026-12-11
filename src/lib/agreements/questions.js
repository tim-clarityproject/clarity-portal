import { addDays, dayKeyWords } from '../time/index.js';
import { planName } from '../levels.js';
import { MAX_MINOR, andList, lowerFirst, moneyText, rateText, unitMinor } from './currency.js';
import { afterRhythm, lastSessionWeek, momentumWeeks, noRhythm, oftenWords, rhythmOf, sessionCount, sessionsInTerm } from './endDate.js';
import { termEnds } from './renewals.js';
import { localFor, localFigures } from './fx.js';
import { base, discountLines, keepTotal, planTotal } from './pricing.js';
import { agreementTotal, equalCount, oneoffDeposit, oneoffInstalments, oneoffSettleWords, paymentsWords, teamOptions } from './settling.js';
import { blankTerms, isOngoing, isPerSession, isProBonoTerms, kindOf, minMonths, MIN_TERMS, oneoffWhere, perSessionMinutes, selfFunded, PLACES as PLACE_WORDS } from './terms.js';
import { UPFRONT_PERCENT, upfrontTotal } from './upfront.js';
import { placeLabel } from './places.js';
import { DIRECT_DEBIT_ON } from '../billing/directDebit.js';
import { answeredByRecords, feeInTheirs, pricedByEngagement, withCarriedPrice } from './fromEngagement.js';
import { gbpValue } from './fx.js';

// The agreement builder as a questionnaire, one question per screen (Polish 1, Stage C; M28 version 6, "build"; Tim,
// 25 Nov 18:10). Which questions each kind asks, in M28's order and words, under its group (Who, What, When, Money,
// Included, Terms, then the check); the "So far:" line; the plain sentences of "Does this read right?", each with the
// question its Change opens; and each answer as a change to the terms. Every price, date and line still comes from the
// engine (pricing, settling, endDate, fx); this file only asks. Plain rules with no window or database, checked by
// tests/performance/agreements-questions.test.mjs.
//
// The questionnaire sets a set-sessions agreement by the month (priceMode 'monthly', `months` 3, 6 or 12): the fee each
// month in pounds first (`gbpMinor`), the client's currency, then the figure they see (`monthlyMinor`), and the number
// of coaching sessions and the end date worked out from the start, the momentum phase, how often and the term.

export const GROUPS = Object.freeze(['Who', 'What', 'When', 'Money', 'Included', 'Terms']);
const GROUP_OF = Object.freeze({
  payer: 'Who', org: 'Who', sponsor: 'Who', po: 'Who', invoices: 'Who', people: 'Who',
  pname: 'What', offer: 'What', work: 'What',
  start: 'When', mom: 'When', mlen: 'When', often: 'When', term: 'When', len: 'When', where: 'When', tz: 'When', rsess: 'When', on: 'When', oplace: 'When', tsess: 'When',
  fee: 'Money', rate: 'Money', cur: 'Money', local: 'Money', settle: 'Money', disc: 'Money',
  extras: 'Included',
  notice: 'Terms', after: 'Terms', owner: 'Terms', pnote: 'Terms', minterm: 'Terms',
  check: 'Check',
});
export const groupOf = (key) => GROUP_OF[key] || '';

export const MOMENTUM_CHOICES = Object.freeze([4, 6, 8]);
export const TERM_CHOICES = Object.freeze([3, 6, 12]);
export const NOTICE_CHOICES = Object.freeze([24, 48]);
/** How long the coaching sessions are (M28 version 6): all one length, or the first longer. */
export const LENGTH_CHOICES = Object.freeze([
  { value: '60', label: 'All 60 minutes' },
  { value: '90-60', label: 'The first 90 minutes, then 60', hint: 'More time to set things up' },
  { value: '90', label: 'All 90 minutes' },
  { value: '45', label: 'All 45 minutes' },
  { value: '30', label: 'All 30 minutes' },
  // Item 61 (cycle 5): a 2-hour session is a length an engagement can say, so the agreement can say it too.
  { value: '120', label: 'All 120 minutes' },
]);
// ---------------------------------------------------------------- a retainer's sessions (SU, item 5)
// The retainer's coaching sessions take the engagement's own length picker (item 61; Claude, 8 Dec 04:25 answer 3:
// 30, 45, 60, 90 and 120 minutes, plus other lengths in 15-minute steps), so 90 and 120 are said as they are. Kept as
// the one words line the agreement has always kept ("Up to 2 a month, 90 minutes each").
/** How many a month, picked. */
export const RETAINER_COUNTS = Object.freeze([
  { value: '1', label: 'Up to 1 a month' }, { value: '2', label: 'Up to 2 a month' }, { value: '4', label: 'Up to 4 a month' },
  { value: 'agree', label: 'As we agree each month' },
]);
/** "Up to 2 a month, 90 minutes each", "Up to 1 a month, 60 minutes", "As we agree each month, 45 minutes each". */
export function retainerSessionsLine(count, minutes) {
  const m = Number(minutes) > 0 ? Number(minutes) : 60;
  if (count === 'agree') return `As we agree each month, ${m} minutes each`;
  const n = Number(count) > 0 ? Number(count) : 2;
  return `Up to ${n} a month, ${m} minutes${n > 1 ? ' each' : ''}`;
}
/** A retainer's sessions line read back as its picks: { count: '1' | '2' | '4' | 'agree' | null, minutes }. */
export function retainerParts(t) {
  const line = String(t?.retainer?.sessions || '');
  const n = /^Up to (\d+) a month/i.exec(line)?.[1];
  const count = n ? String(Number(n)) : /^As we agree/i.test(line) ? 'agree' : null;
  return { count, minutes: Number(/(\d+) minutes/.exec(line)?.[1]) || null };
}

/** How often after any momentum phase (M28 version 6's words; the rhythm keeps its own). */
export const OFTEN_CHOICES = Object.freeze([
  { value: 'Weekly', label: 'Every week' },
  { value: 'Every 2 weeks', label: 'Every 2 weeks' },
  { value: 'Monthly', label: 'Every month' },
  { value: 'As we agree', label: 'As you agree', hint: 'Counted as every 2 weeks for the end date' },
]);
export const WHERE_CHOICES = Object.freeze([
  { value: 'zoom', label: 'On Zoom' }, { value: 'inperson', label: 'In person' }, { value: 'phone', label: 'By phone' }, { value: 'either', label: 'Either, as suits' },
]);

const text = (v) => (typeof v === 'string' ? v.trim() : '');
const numberWords = { 3: 'three', 6: 'six', 12: 'twelve' };
/** "six months", "12 months". */
export const termWords = (months) => `${numberWords[months] || months} months`;

// ---------------------------------------------------------------- the questions each kind asks

/**
 * The questions, in order, for these terms: [key]. `ctx`: { pkgMode (a package's own defaults: no client, no dates,
 * a name first and the note last), forOrg (the agreement is with an organisation, not a person) }.
 */
export function questionKeys(t, { pkgMode = false, forOrg = false } = {}) {
  const k = kindOf(t);
  // Pro bono (152): nobody pays, so who funds it, the money and how it's settled are never asked.
  const proBono = !pkgMode && isProBonoTerms(t);
  const funded = !selfFunded(t) && k !== 'team' && !proBono;
  const fx = (t.currency || 'GBP') !== 'GBP';
  // What the client's record and engagement say already is never asked again (fromEngagement.js; Claude, 7 Dec 20:35).
  const known = pkgMode ? {} : proBono ? { ...answeredByRecords(t), fee: true, cur: true, local: true, settle: true, payer: true, org: true } : answeredByRecords(t);
  const who = pkgMode || k === 'team' || forOrg ? [] : [...(known.payer ? [] : ['payer']), ...(funded ? [...(known.org ? [] : ['org']), 'sponsor', 'po'] : [])];
  // The engagement's price is never asked again (its fee, and the figure they see), nor how it's invoiced.
  // A block of hours' rate is the engagement's price too (152), never asked again.
  const money = (prices) => [...(known.fee ? prices.filter((p) => p !== 'fee' && p !== 'rate') : prices), ...(pkgMode ? [] : [...(known.cur ? [] : ['cur']), ...(fx && !known.local ? ['local'] : [])])];
  const settle = known.settle ? [] : ['settle'];
  const tz = pkgMode || known.tz ? [] : ['tz'];
  const head = pkgMode ? ['pname'] : [...who, 'offer'];
  const tail = pkgMode ? ['pnote'] : ['check'];
  // Per session (SU): settled after each session always, so how it's settled is never asked.
  // Ongoing (cycle 8): its minimum term is asked with the terms, None to start.
  if (k === 'retainer') return [...head, ...(pkgMode ? [] : ['start']), 'rsess', 'where', ...tz, ...money(['fee']), ...(isPerSession(t) ? [] : settle), ...(proBono ? [] : ['extras']), ...(isOngoing(t) ? ['minterm'] : []), 'notice', ...tail];
  if (k === 'oneoff') return [...head, 'work', ...(pkgMode ? [] : ['on']), 'oplace', ...tz, ...money(['fee']), ...(proBono ? [] : ['settle']), 'notice', ...tail];
  if (k === 'hours') return [...head, 'work', ...money(['rate', 'fee']), 'owner', ...tail];
  if (k === 'team') {
    return [...head, ...(pkgMode ? [] : ['sponsor', 'invoices', 'po', 'people', 'start']), 'tsess', 'often', ...tz, ...money(['fee']), 'settle', 'extras', 'notice', ...tail];
  }
  return [...head, ...(pkgMode ? [] : ['start']), 'mom', ...(momentumWeeks(t.rhythm) ? ['mlen'] : []), 'often', 'term', 'len', 'where', ...tz,
    ...money(['fee']), ...settle, ...(pkgMode || proBono ? [] : ['disc']), ...(proBono ? [] : ['extras']), 'notice', 'after', ...tail];
}

/** The first question of a group (Change on the check opens it). */
export const firstOfGroup = (keys, group) => keys.find((k) => groupOf(k) === group) || keys[0];

/**
 * Where Next goes from a question opened by Edit on the check (B412, cycle 33; rule 29am, the edit pattern: a question
 * opened from a summary saves with "Save my edit" and returns to it). `keys` are the questions now, `opened` the
 * questions as they stood when this one opened, `key` this one. `ask` is the list this Edit asks in turn (one question's
 * own Edit, the records' unanswered questions, or what an edit made newly needed); null for a line that sums up a group
 * ("when", "the fee"), which walks its group's questions. Either way it walks on only to a question still to come in
 * that list or group, or one the edit has just made needed (then it asks just those), and otherwise returns to the check.
 * Returns { to, ask }: `to` the next question or 'check', `ask` the list to carry (null to carry none).
 */
export function afterCheckEdit({ keys, opened = keys, key, ask = null }) {
  const was = new Set(opened || []);
  const added = keys.filter((k) => k !== 'check' && k !== key && !was.has(k) && !(ask || []).includes(k));
  if (ask) {
    const i = ask.indexOf(key);
    const rest = [...added, ...ask.slice(i + 1)].filter((k, j, all) => keys.includes(k) && all.indexOf(k) === j);
    if (!rest.length) return { to: 'check', ask: null };
    return { to: rest[0], ask: [...ask.slice(0, i + 1), ...rest] };
  }
  const i = keys.indexOf(key);
  const groupRest = [];
  for (let j = i + 1; j < keys.length && keys[j] !== 'check' && groupOf(keys[j]) === groupOf(key); j += 1) groupRest.push(keys[j]);
  const outside = added.filter((k) => !groupRest.includes(k));
  if (outside.length) { const list = [...groupRest, ...outside]; return { to: list[0], ask: [key, ...list] }; }
  if (groupRest.length) return { to: groupRest[0], ask: null };
  return { to: 'check', ask: null };
}

// ---------------------------------------------------------------- the questions' words

/**
 * A question's words: { question, hint }. `ctx`: { first (the client's first name, or the organisation's name),
 * orgName, rate (units per £1 for the client's currency), pkgMode }.
 */
export function questionWords(key, t, ctx = {}) {
  const first = ctx.first || 'your client';
  const org = text(t.orgName) || text(t.fundedBy) || ctx.orgName || 'the organisation';
  const k = kindOf(t);
  const months = Number(t.months) || 6;
  const c = t.currency || 'GBP';
  const payerWords = ctx.pkgMode ? 'your client' : selfFunded(t) && k !== 'team' ? first : org;
  switch (key) {
    case 'payer': return { question: 'Who’s funding the coaching?' };
    case 'org': return { question: 'Which organisation?', hint: `${first} still signs their own agreement for the coaching. The organisation is invoiced.` };
    case 'sponsor': return k === 'team'
      ? { question: `Who signs for ${org}?`, hint: 'They sign by a link in their email. No account needed.' }
      : { question: `Who’s the sponsor at ${org}?`, hint: 'Named in the agreement as who funds the coaching.' };
    case 'po': return { question: 'Do they need a purchase order?' };
    case 'invoices': return { question: `Where do ${org}’s invoices go?` };
    case 'people': return { question: 'Who’s in the programme?', hint: 'Each person also signs their own coaching agreement, with no money rows, once the sponsor has signed.' };
    case 'pname': return { question: 'What’s the package called?' };
    case 'offer': return { question: 'What are you offering?', hint: 'Your package fills in the answers that follow. You can edit any of them.' };
    case 'work': return k === 'hours' ? { question: 'What’s being built?' } : { question: 'What is the work?' };
    case 'start': return { question: 'When would you like to start?', hint: 'Any day.' };
    case 'on': return { question: 'When is it?', hint: 'Any day.' };
    case 'mom': return { question: 'Will you start with a momentum phase?', hint: 'A few weekly sessions at the start, before settling into the usual rhythm.' };
    case 'mlen': return { question: 'How long is the momentum phase?' };
    case 'often': return { question: momentumWeeks(t.rhythm) ? 'After that, how often will you meet?' : 'How often will you meet?' };
    case 'term': return { question: 'How long will the coaching run?' };
    case 'len': return { question: 'How long are the sessions?' };
    case 'where': case 'oplace': return { question: 'Where will you meet?' };
    case 'tz': return { question: `Where is ${first} based?`, hint: `Type a city or country. Session times show in ${first}’s own time.` };
    case 'rsess': return isPerSession(t)
      ? { question: 'How long are the sessions?', hint: 'Books sessions when they like, invoiced after each one. Either of you can end it with 30 days’ notice.' } // NEXT.md 8 Dec 14:22 §6
      : isOngoing(t)
        ? { question: 'How many coaching sessions a month?', hint: 'It carries on month to month, and either of you can end it with 30 days’ notice.' }
        : { question: 'How many coaching sessions a month?', hint: 'It runs in 6-month terms, renewing unless either of you says otherwise.' };
    case 'tsess': return { question: 'How many coaching sessions each?' };
    case 'fee': {
      if (!ctx.pkgMode && feeInTheirs(t)) {
        // Priced in the client's (or the payer's) currency from the start (SC1): never pounds first, then theirs.
        const inC = currencyWords(c);
        const hint = `${payerWords === first ? first : payerWords} settles in ${inC}.`;
        if (k === 'oneoff') return { question: `What’s the fee for the work, in ${inC}?`, hint };
        if (k === 'team') return { question: `What’s the programme’s total, in ${inC}?`, hint };
        if (k === 'hours') return { question: `How big is the block, in ${inC}?`, hint: 'The hours it buys are worked out from your rate.' };
        if (isPerSession(t)) return { question: `What’s the price of a session, in ${inC}?`, hint };
        return { question: `What’s your fee each month, in ${inC}?`, hint };
      }
      const after = ctx.pkgMode ? '' : ` If ${first} settles in another currency, you’ll see it in theirs next.`;
      if (k === 'oneoff') return { question: 'What’s the fee for the work, in pounds?', hint: `Always set in pounds first.${after}` };
      if (k === 'team') return { question: 'What’s the programme’s total, in pounds?', hint: `Always set in pounds first.${after}` };
      if (k === 'hours') return { question: 'How big is the block, in pounds?', hint: 'The hours it buys are worked out from your rate.' };
      if (isPerSession(t)) return { question: 'What’s the price of a session, in pounds?', hint: `Always set in pounds first.${after}` };
      return { question: 'What’s your fee each month, in pounds?', hint: `Always set in pounds first.${after}` };
    }
    case 'rate': if (!ctx.pkgMode && feeInTheirs(t)) return { question: `What’s your hourly rate, in ${currencyWords(c)}?`, hint: `${payerWords} settles in ${currencyWords(c)}.` };
      return { question: 'What’s your hourly rate, in pounds?', hint: ctx.pkgMode ? 'Always set in pounds first.' : `Always set in pounds first. If ${first} settles in another currency, you’ll see it in theirs next.` };
    case 'cur': return { question: `Which currency will ${first} settle in?`, hint: 'Type a currency or a country.' };
    case 'local': {
      const exact = localFor('exact', t.gbpMinor, c, ctx.rate);
      return {
        question: `What should ${first} see, in ${currencyWords(c)}?`,
        hint: exact ? `Your ${moneyText(t.gbpMinor || 0, 'GBP')} is about ${moneyText(exact, c)} today. Choose the figure ${first} sees.` : `Today’s rate for ${c} hasn’t loaded yet, so type the figure ${first} sees.`,
      };
    }
    case 'settle': return { question: `How will ${payerWords} settle it?` };
    case 'disc': return { question: 'Any discount?' };
    case 'extras': return { question: 'What’s included alongside the coaching?', hint: `This is the value ${ctx.pkgMode ? 'your client gets' : `${first} gets`} beyond the sessions themselves.` };
    case 'notice': return { question: 'How much notice to rearrange?', hint: 'A session moved with less notice counts as used, unless something exceptional happens.' };
    case 'after': return { question: `What happens after the ${termWords(months)}?` };
    case 'minterm': return { question: 'Is there a minimum term?', hint: 'After it, the coaching carries on month to month until either of you ends it with 30 days’ notice.' };
    case 'owner': return { question: 'Who owns the work?', hint: 'You always keep your own methods and earlier work.' };
    case 'pnote': return { question: 'What would you like to say to each client?', hint: '[name] becomes the client’s first name. It opens the email and the agreement.' };
    case 'check': return { question: 'Does this read right?', hint: `This is what ${k === 'team' ? 'the sponsor' : first} will see first.` };
    default: return { question: '' };
  }
}
export const currencyWords = (c) => ({ GBP: 'pounds', EUR: 'euros', USD: 'US dollars', CAD: 'Canadian dollars', AUD: 'Australian dollars', NZD: 'New Zealand dollars',
  CHF: 'Swiss francs', AED: 'UAE dirhams', SGD: 'Singapore dollars', HKD: 'Hong Kong dollars', SEK: 'Swedish kronor', NOK: 'Norwegian kroner',
  DKK: 'Danish kroner', ZAR: 'South African rand', JPY: 'Japanese yen' })[c] || c;

// ---------------------------------------------------------------- the answers, read from the terms

/** The terms' main price in the client's currency: a month's fee, a total or a block. */
export function mainPrice(t) {
  const k = kindOf(t);
  if (k === 'retainer') return Number(t.retainer?.feeMinor) || 0;
  if (k === 'oneoff') return Number(t.oneoff?.totalMinor) || 0;
  if (k === 'team') return Number(t.team?.totalMinor) || 0;
  if (k === 'hours') return Number(t.hours?.blockMinor) || 0;
  return t.priceMode === 'monthly' ? Number(t.monthlyMinor) || 0 : Number(t.totalMinor) || 0;
}
/** The terms with the main price set. */
export function withMain(t, minor) {
  const k = kindOf(t);
  const v = Math.max(0, Math.round(Number(minor) || 0));
  if (k === 'retainer') return { ...t, retainer: { ...(t.retainer || {}), feeMinor: v } };
  if (k === 'oneoff') return { ...t, oneoff: { ...(t.oneoff || {}), totalMinor: v } };
  if (k === 'team') return { ...t, team: { ...(t.team || {}), totalMinor: v } };
  if (k === 'hours') return { ...t, hours: { ...(t.hours || {}), blockMinor: v } };
  return t.priceMode === 'monthly' ? { ...t, monthlyMinor: v } : { ...t, totalMinor: v };
}

/** The session-length answer the blocks make: '60', '90-60' and the like. */
export function lengthOf(t) {
  const b = (t.blocks || []).filter((x) => Number(x?.n) > 0);
  if (b.length === 2 && Number(b[0].n) === 1 && Number(b[0].minutes) > Number(b[1].minutes)) return `${b[0].minutes}-${b[1].minutes}`;
  return String(b[b.length - 1]?.minutes || 60);
}
/** The blocks for a length answer and a number of coaching sessions. */
export function blocksFor(length, n) {
  const count = Math.max(1, Math.floor(Number(n) || 1));
  const [a, b] = String(length || '60').split('-').map(Number);
  if (b && count > 1) return [{ n: 1, minutes: a }, { n: count - 1, minutes: b }];
  return [{ n: count, minutes: b && count === 1 ? a : a || 60 }];
}
/** "the first 90 minutes, then 60" or "60 minutes". */
export function lengthWords(t) {
  const v = lengthOf(t);
  const [a, b] = v.split('-');
  return b ? `the first ${a} minutes, then ${b}` : `${a} minutes`;
}
/** The discount answer: 'none' or 'other' (SU: the 10% preset is gone; an older one reads as Something else). */
export function discountOf(t) {
  return (t.discounts || []).length ? 'other' : 'none';
}
/** The purchase-order answer: 'yes' (with its number), 'later' or 'no'. */
export const poOf = (t) => {
  const needs = kindOf(t) === 'team' ? t.team?.needsPO : t.needsPO;
  if (!needs) return 'no';
  return text(t.poNumber) ? 'yes' : (t.poAnswer === 'yes' ? 'yes' : 'later');
};

// ---------------------------------------------------------------- the answers, as changes to the terms

const SAMPLE_START = '2027-01-04';
/**
 * Set sessions in the questionnaire's shape: priced by the month over a term of 3, 6 or 12 months, the coaching
 * sessions and the end date worked out. A draft priced as a total (a package, a run 3 draft) becomes its total spread
 * over its months; the £ figure is the price itself while it is in pounds.
 */
export function asQuestionnaire(t, { pkgMode = false } = {}) {
  const k = kindOf(t);
  let next = { ...t };
  // B310 (NEXT.md 9 Dec 17:22 answer 4): an agreement made from a package keeps the package's own count of sessions,
  // whatever the term; only a package's own questions (pkgMode) and a blank agreement (blankFrom: null) work it out.
  if (k === 'sessions' && !pkgMode && next.sessionsKept === undefined && sessionCount(next.blocks) > 0) next.sessionsKept = sessionCount(next.blocks);
  if (next.adhoc === undefined) next.adhoc = true;
  if (next.portal === undefined) next.portal = true;
  if (k === 'sessions') {
    if (next.priceMode !== 'monthly') {
      // Made from the engagement, its own months (the months its sessions or its period span), whatever they are.
      const own = (next.carried?.sessions || next.carried?.months) && Number(next.months) >= 1 && Number(next.months) <= 24;
      const months = own || [3, 6, 12].includes(Number(next.months)) ? Number(next.months) : 6;
      // A month's fee in whole units of the currency (a total of £5,840 over 3 months reads £1,947 a month).
      // Its total is kept exactly (F5): the month's fee is what the coach reads, the total what is invoiced.
      const total = base(t);
      next = { ...next, priceMode: 'monthly', months, monthlyMinor: Math.round(total / months / unitMinor(next.currency || 'GBP')) * unitMinor(next.currency || 'GBP') || 0 };
      if (total > 0) next = keepTotal(next, total);
    }
    if (!next.after) next.after = 'offer';
    // M28 version 6 offers three ways: all up front, monthly and after each session (a deposit reads as monthly).
    if (next.settle === 'deposit') next.settle = 'equal';
    next = recount(next);
  }
  if (!(Number(next.gbpMinor) > 0) && (next.currency || 'GBP') === 'GBP') next.gbpMinor = mainPrice(next);
  if (k === 'hours' && !(Number(next.gbpRateMinor) > 0) && (next.currency || 'GBP') === 'GBP') next.gbpRateMinor = Number(next.hours?.rateMinor) || 0;
  return next;
}

/**
 * B310: the start is never before signing: the first booked session's day, or the signing day (`today` until it is
 * signed) when the first session would come earlier or none is booked. Day keys. Returns the start to use.
 */
export function startFor({ startsOn = null, signedOn, firstBooked = null } = {}) {
  if (!signedOn) return startsOn;
  if (firstBooked && firstBooked >= signedOn) return firstBooked;
  return startsOn && startsOn > signedOn && !firstBooked ? startsOn : signedOn;
}
/** A draft whose start has passed starts today, its end and sessions worked out again (never sent starting before it). */
export function startNotPast(t, today) {
  if (!t || !today || !t.startsOn || t.startsOn >= today || kindOf(t) === 'oneoff') return t;
  return recount({ ...t, startsOn: today });
}

/** The coaching sessions and the end date, worked out again from the start, the rhythm, the term and the length. */
export function recount(t) {
  if (kindOf(t) !== 'sessions' || t.priceMode !== 'monthly') return withCarriedPrice(t);
  // A set number of sessions made from the engagement is that many, whatever the term (fromEngagement.js).
  // B310: the count is never silently recounted: the engagement's, else the package's kept count, else (a package's own
  // questions, a blank agreement) worked out from the term and shown on the term's screen.
  const n = Number(t.carried?.sessions) > 0 ? Number(t.carried.sessions)
    : Number(t.sessionsKept) > 0 ? Number(t.sessionsKept)
      : sessionsInTerm(t.startsOn || SAMPLE_START, t.rhythm, Number(t.months) || 6);
  const blocks = blocksFor(lengthOf(t), n);
  const next = { ...t, blocks };
  // B310: the length the coach set decides the end date (and equalCount the instalments); the sessions sit inside it.
  if (t.startsOn) { next.endsOn = termEnds(t.startsOn, Number(t.months) || 6); next.endsPicked = false; }
  // The engagement's price of a session follows the count (never asked again).
  return withCarriedPrice(next);
}

/** The client's figure worked out again from the £ figure (the way it was chosen; their own figure stays). */
export function relocal(t, unitsPerGbp) {
  const c = t.currency || 'GBP';
  const mode = t.localMode || 'up';
  let next = t;
  if (c === 'GBP') {
    next = withMain(next, t.gbpMinor ?? mainPrice(t));
    if (kindOf(t) === 'hours' && t.gbpRateMinor != null) next = { ...next, hours: { ...next.hours, rateMinor: t.gbpRateMinor } };
    return next;
  }
  if (mode === 'own' || !(Number(unitsPerGbp) > 0)) return next;
  next = withMain(next, localFor(mode, t.gbpMinor, c, unitsPerGbp));
  if (kindOf(t) === 'hours' && Number(t.gbpRateMinor) > 0) next = { ...next, hours: { ...next.hours, rateMinor: localFor(mode, t.gbpRateMinor, c, unitsPerGbp) } };
  return next;
}

/**
 * One answer as a change to the terms. `answer` is the question's own value; `ctx.rate` the client's currency in units
 * per £1. Returns the next terms (never the same object).
 */
export function answer(t, key, value, ctx = {}) {
  const k = kindOf(t);
  switch (key) {
    case 'payer': return value === 'org'
      ? { ...t, funder: 'org', fundedBy: text(t.orgName) || text(ctx.orgName) || t.fundedBy || null, orgName: text(t.orgName) || text(ctx.orgName) || null, offerUpfront: t.offerUpfront }
      : { ...t, funder: 'self', fundedBy: null };
    case 'org': return { ...t, organisationId: value?.id || null, orgName: text(value?.name) || null, fundedBy: t.funder === 'org' ? text(value?.name) || null : t.fundedBy, invoicesEmail: text(value?.email) || t.invoicesEmail || '' };
    case 'po': {
      const needs = value !== 'no';
      const base2 = { ...t, poAnswer: value, poNumber: value === 'yes' ? t.poNumber || '' : null };
      return k === 'team' ? { ...base2, team: { ...(t.team || {}), needsPO: needs } } : { ...base2, needsPO: needs };
    }
    case 'start': return recount({ ...t, startsOn: value, ...(k === 'oneoff' ? { oneoff: { ...(t.oneoff || {}), on: value } } : {}) });
    case 'on': return { ...t, oneoff: { ...(t.oneoff || {}), on: value }, startsOn: value };
    case 'mom': return recount({ ...t, rhythm: rhythmOf(value ? (momentumWeeks(t.rhythm) || 6) : 0, afterRhythm(t.rhythm)) });
    case 'mlen': return recount({ ...t, rhythm: rhythmOf(value, afterRhythm(t.rhythm)) });
    case 'often': return recount({ ...t, rhythm: rhythmOf(momentumWeeks(t.rhythm), value) });
    case 'term': return recount({ ...t, months: Number(value) });
    case 'len': return k === 'team' ? t : recount({ ...t, blocks: blocksFor(value, sessionCount(t.blocks)) });
    case 'where': return { ...t, place: value };
    case 'oplace': return { ...t, place: value, oneoff: { ...(t.oneoff || {}), place: value } };
    case 'tz': return { ...t, clientZone: value?.zone || null, basedIn: text(value?.label) || placeLabel(value?.zone) || null };
    case 'rsess': return withCarriedPrice({ ...t, retainer: { ...(t.retainer || {}), sessions: value } });
    case 'fee': {
      const v = Math.max(0, Math.round(Number(value) || 0));
      // In their currency: the figure typed is what they see; its £ value is kept for the £ side of the limit.
      // B375 (cycle 31): no pound figure until there's a rate: never the typed figure taken as pounds (C$265 is not
      // £265). It's filled once today's rate is read (Builder.jsx), and the check says no "(your £…)" meanwhile.
      if (feeInTheirs(t)) return { ...withMain(t, v), localMode: 'own', gbpMinor: gbpValue(v, t.currency, ctx.rate) ?? null };
      return relocal({ ...t, gbpMinor: v }, ctx.rate);
    }
    case 'rate': {
      const v = Math.max(0, Math.round(Number(value) || 0));
      if (feeInTheirs(t)) return { ...t, localMode: 'own', hours: { ...(t.hours || {}), rateMinor: v }, gbpRateMinor: gbpValue(v, t.currency, ctx.rate) ?? null }; // B375
      return relocal({ ...t, gbpRateMinor: v }, ctx.rate);
    }
    case 'cur': {
      // A new currency starts from the £ figure at ITS rate (ctx.rate is the new currency's: F4); its own figure and
      // rate are never carried into another currency. Without a rate the figure is left empty until one is here.
      if (value === t.currency) return relocal({ ...t }, ctx.rate);
      const next = { ...t, currency: value, localMode: value === 'GBP' ? null : 'up', fxRate: null };
      if (value !== 'GBP' && !(Number(ctx.rate) > 0)) {
        const empty = withMain(next, 0);
        return kindOf(t) === 'hours' ? { ...empty, hours: { ...empty.hours, rateMinor: 0 } } : empty;
      }
      return relocal(next, ctx.rate);
    }
    case 'local': return value?.mode === 'own'
      ? { ...withMain(t, value.minor), localMode: 'own' }
      : relocal({ ...t, localMode: value?.mode || 'up' }, ctx.rate);
    case 'settle': {
      if (k === 'retainer') return { ...t, retainer: { ...(t.retainer || {}), invoice: value === 'delivered' ? 'delivered' : 'monthly' } };
      if (k === 'oneoff') return { ...t, oneoff: { ...(t.oneoff || {}), settle: value } };
      if (k === 'team') return { ...t, team: { ...(t.team || {}), settle: value } };
      return { ...t, settle: value };
    }
    case 'disc': return value === 'none' ? { ...t, discounts: [] } : t;
    case 'notice': return { ...t, noticeHours: Number(value) };
    case 'after': return { ...t, after: value };
    case 'minterm': return { ...t, retainer: { ...(t.retainer || {}), minMonths: MIN_TERMS.includes(Number(value)) ? Number(value) : 0 } };
    case 'owner': return { ...t, hours: { ...(t.hours || {}), owner: value } };
    case 'tsess': return { ...t, team: { ...(t.team || {}), sessions: value } };
    default: return t;
  }
}

// ---------------------------------------------------------------- the choices each question offers

/** The settling choices in M28 version 6's words: [{ value, label, hint }]. `first` the client; `org` the organisation. */
export function settleChoices(t, { first = 'your client', orgName = null, pkgMode = false } = {}) {
  const k = kindOf(t);
  const c = t.currency || 'GBP';
  const funded = !selfFunded(t) && !pkgMode;
  const who = pkgMode ? 'your client' : first;
  if (k === 'team') return teamOptions(t).map((o) => ({ value: o.value, label: o.label.replace(/^./, (x) => x.toUpperCase()) }));
  if (k === 'oneoff') {
    // B438 (cycle 33): in instalments only where its engagement says how many (fromEngagement.js carries the count).
    const n = [2, 3, 4, 6, 12].includes(Number(t.oneoff?.instalments)) ? Number(t.oneoff.instalments) : null;
    return [{ value: 'before', label: 'In full, up front' },
      ...(n ? [{ value: 'equal', label: `In ${n} monthly instalments`, hint: `The first when ${who} signs` }] : []),
      // B452: the deposit its engagement says, and the rest's day, where it carries them.
      oneoffDeposit(t)
        ? { value: 'after', label: 'A deposit, then the rest', hint: `${moneyText(oneoffDeposit(t).deposit, c)} when ${who} signs, the rest ${oneoffDeposit(t).restOn ? `on ${dayKeyWords(oneoffDeposit(t).restOn, { year: true })}` : 'on the day'}` }
        : { value: 'after', label: 'In full, after the work', hint: 'With a deposit of 30% when signing' }];
  }
  if (k === 'retainer') {
    return funded
      ? [{ value: 'monthly', label: 'Invoiced monthly', hint: `By bank transfer, ${t.dueDays ?? 14} days` }, { value: 'delivered', label: 'Invoiced after each session' }]
      : [{ value: 'monthly', label: DIRECT_DEBIT_ON ? 'Monthly, by Direct Debit' : 'Monthly', hint: `The first month when ${who} signs` }, { value: 'delivered', label: 'After each session', hint: 'Invoiced as you go' }];
  }
  const months = Number(t.months) || 6;
  const all = planTotal(t);
  if (funded) {
    return [
      { value: 'full', label: 'Invoiced up front', hint: `${moneyText(all, c)}, by bank transfer` },
      { value: 'equal', label: 'Invoiced monthly', hint: `By bank transfer, ${t.dueDays ?? 14} days` },
      { value: 'delivered', label: 'Invoiced after each session', hint: (t.needsPO ? 'Quoting their purchase order' : 'By bank transfer') },
    ];
  }
  const upOn = t.offerUpfront !== false;
  return [
    { value: 'full', label: upOn ? `All up front, ${UPFRONT_PERCENT}% off` : 'All up front', hint: `${moneyText(upOn ? upfrontTotal(all) : all, c)}, when ${who} signs` },
    { value: 'equal', label: DIRECT_DEBIT_ON ? 'Monthly, by Direct Debit' : 'Monthly', hint: equalCount({ ...t, months }) > 1 ? `The first month when ${who} signs` : `When ${who} signs` },
    { value: 'delivered', label: 'After each session', hint: 'Invoiced as you go' },
  ];
}
/** The settling answer the terms hold. */
export function settleOf(t) {
  const k = kindOf(t);
  if (k === 'retainer') return t.retainer?.invoice === 'delivered' ? 'delivered' : 'monthly';
  if (k === 'oneoff') return t.oneoff?.settle || 'before';
  if (k === 'team') return t.team?.settle || 'deposit';
  return t.settle === 'deposit' ? 'equal' : t.settle || 'equal';
}

/**
 * The figures the client could see (M28 version 6): rounded up, rounded down, exactly today's rate, each with its £
 * value, then the coach's own: [{ value: mode, label, hint, minor, under }]. Empty while today's rate is unknown.
 */
export function localChoices(t, unitsPerGbp, { per = '/month' } = {}) {
  const c = t.currency || 'GBP';
  const out = localFigures(t.gbpMinor, c, unitsPerGbp).map((o) => ({
    value: o.mode,
    minor: o.minor,
    under: o.under,
    label: `${moneyText(o.minor, c)}${per || ''}`,
    hint: o.mode === 'up' ? `Rounded up, about ${wholePounds(o.gbpMinor)}`
      : o.mode === 'down' ? `Rounded down, about ${wholePounds(o.gbpMinor)}${o.under ? ', a little under your price' : ''}`
        : `Exactly today’s rate, ${wholePounds(o.gbpMinor)}`,
  }));
  return [...out, { value: 'own', label: 'Your own figure', hint: `Type it in ${c === 'GBP' ? 'pounds' : currencyWords(c)}`, minor: null, under: false }];
}
/** Whole pounds, as M28 version 6 writes a £ value beside another currency: "about £752". */
const wholePounds = (minor) => `£${Math.round((Number(minor) || 0) / 100).toLocaleString('en-GB')}`;
const perWords = (t) => (isPerSession(t) ? '/session' : ['sessions', 'retainer'].includes(kindOf(t)) ? '/month' : '');
export { perWords };

// ---------------------------------------------------------------- the "So far:" line and the check

/** The words for who funds it (Stage D item 11: clients invest and settle, organisations fund): "self-funded" or "funded by Morrow Cycles". */
// Pro bono (152): nobody funds it.
// B491 (cycle 36): "funded by" is for an organisation (legal final: an organisation "funds" coaching); a client who
// settles it themselves is "self-funded", never "funded by Dana".
const paidBy = (t, first) => (isProBonoTerms(t) ? 'pro bono' : selfFunded(t) && kindOf(t) !== 'team' ? 'self-funded' : `funded by ${text(t.orgName) || text(t.fundedBy) || 'the organisation'}`);
// A day in the lines: with `today` known, the year shows only when it isn't today's (writing rule 28); without it, as before
// (the start without its year, the end with it).
const startWords = (day, today = null) => (day ? dayKeyWords(day, today ? { year: true, today } : {}) : '');
const endWords = (day, today = null) => (day ? dayKeyWords(day, { year: true, today }) : '');

/**
 * The "So far:" line above a question (M28 version 6): what's been answered before it, joined with " · ". Nothing on
 * the first question or the check. `ctx`: { first, coachFirst }.
 */
export function soFar(t, key, keys, { first = 'your client', coachFirst = '', today = null } = {}) {
  if (key === 'check' || key === 'pnote') return '';
  const here = keys.indexOf(key);
  const past = (k) => keys.indexOf(k) >= 0 && keys.indexOf(k) < here;
  const out = [];
  if (coachFirst && here > 0) out.push(coachFirst);
  if (past('payer') || (kindOf(t) === 'team' && past('offer'))) out.push(paidBy(t, first));
  if (past('offer') || past('pname')) out.push(text(t.coaching) || 'Coaching');
  if (past('start') && t.startsOn) out.push(`from ${startWords(t.startsOn, today)}`);
  if (past('on') && t.oneoff?.on) out.push(`on ${startWords(t.oneoff.on, today)}`);
  if (past('term')) out.push(`${sessionCount(t.blocks)} sessions over ${Number(t.months) || 6} months`);
  if (past('fee') && Number(t.gbpMinor) > 0) {
    const c = t.currency || 'GBP';
    const per = perWords(t);
    out.push(`${moneyText(t.gbpMinor, 'GBP')}${per}${c !== 'GBP' && past('local') ? ` (${moneyText(mainPrice(t), c)})` : ''}`);
  }
  return out.length ? `So far: ${out.join(' · ')}` : '';
}

/**
 * The sessions line: "16 sessions (weekly for 6 weeks, then every 2 weeks), the first 90 minutes, then 60"; with no
 * rhythm "7 sessions, at times you agree, 60 minutes" (B581).
 */
const sessionsLine = (t) => {
  const n = sessionCount(t.blocks);
  const often = noRhythm(t.rhythm) ? `, ${oftenWords(t.rhythm)}` : ` (${oftenWords(t.rhythm)})`;
  return `${n} ${n === 1 ? 'session' : 'sessions'}${often}, ${lengthWords(t)}`;
};

/**
 * B143 (NEXT.md 10 Dec 00:22 answer 2; B482 r, 12:22): "Invoicing changes from after each session", when a package was
 * picked after a per-session start (`carried.settleWas`) and it's now settled another way; the fee row above it already
 * names the new way ("Package of 6 sessions, £900, all up front"), so it's said once. Null otherwise (and once the coach
 * picks after each session again).
 */
export function invoicingChangeLine(t) {
  if (t?.carried?.settleWas !== 'delivered') return null;
  const k = kindOf(t);
  if (k !== 'sessions' && k !== 'retainer') return null;
  if (settleOf(t) === 'delivered') return null;
  return INVOICING_CHANGES_FROM;
}
/** B482 r: the change line's words. */
export const INVOICING_CHANGES_FROM = 'Invoicing changes from after each session';

/**
 * "Does this read right?" (M28 version 6): the plain sentences the client sees first, each with the question its Change
 * opens: [{ key, text, edit }]. `ctx`: { first, coachFirst, keys }.
 */
/** The check's fee row for a per-session agreement with no price (c27-agree; checkTerms refuses the send with the same words). */
export const SESSION_PRICE_MISSING = 'Add the price of a session.';
/** B482 m (NEXT.md 10 Dec 12:22): beside the price box once Sign and send is pressed without it. */
export const SESSION_PRICE_FIRST = 'Add the price of a session first.';

export function checkLines(t, { first = 'your client', coachFirst = 'you', keys = questionKeys(t), today = null } = {}) {
  const k = kindOf(t);
  const c = t.currency || 'GBP';
  const at = (group) => firstOfGroup(keys, group);
  const out = [];
  const what = k === 'oneoff' || k === 'hours' ? text(k === 'hours' ? t.hours?.work : t.work) || text(t.coaching) : text(t.coaching) || 'Coaching';
  out.push({ key: 'what', text: what || 'Coaching', edit: at('What') });
  if (k === 'team') {
    const s = t.team?.sponsor || {};
    out.push({ key: 'who', text: `Coached by ${coachFirst}, for ${andList((t.team?.people || []).map((p) => p.name)) || 'no one yet'}, signed for ${text(t.orgName) || 'the organisation'} by ${[text(s.name), text(s.role)].filter(Boolean).join(', ') || 'the sponsor'}${t.team?.needsPO ? ', with a purchase order' : ''}`, edit: at('Who') });
  } else {
    const funded = !selfFunded(t);
    const sp = t.sponsor || {};
    out.push({ key: 'who', text: `Coached by ${coachFirst}, ${paidBy(t, first)}${funded && (text(sp.name) || t.needsPO) ? ` (${[text(sp.name) ? `sponsored by ${[text(sp.name), text(sp.role)].filter(Boolean).join(', ')}` : '', t.needsPO ? 'with a purchase order' : ''].filter(Boolean).join(', ')})` : ''}`, edit: keys.includes('payer') ? 'payer' : keys.includes('sponsor') ? 'sponsor' : answeredByRecords(t).payer ? 'record' : at('What') });
  }
  const place = t.basedIn ? `, ${String(t.basedIn).split(',')[0]} time` : '';
  const where = PLACE_WORDS[t.place] || PLACE_WORDS.zoom;
  if (k === 'sessions') {
    out.push({ key: 'when', text: `${sessionsLine(t)}, ${where}, from ${startWords(t.startsOn, today)} to ${endWords(t.endsOn, today)}${place}`, edit: at('When') });
    // B310: sessions that don't fill the length the coach set are said before sending, never recounted.
    const fit = termFit(t);
    if (fit) out.push({ key: 'fit', text: fit.words, edit: keys.includes('often') ? 'often' : at('When') });
  } else if (isPerSession(t)) {
    out.push({ key: 'when', text: `Booked when ${first === 'your client' ? 'they like' : `${first} likes`}, ${perSessionMinutes(t)} minutes each, ${where}, from ${startWords(t.startsOn, today)}, with no fixed term${place}`, edit: at('When') });
  } else if (isOngoing(t)) {
    const min = minMonths(t);
    out.push({ key: 'when', text: `${t.retainer?.sessions || ''}, ${where}, from ${startWords(t.startsOn, today)}, month to month${min ? ` after at least ${min} months` : ''}${place}`, edit: at('When') });
  } else if (k === 'retainer') {
    out.push({ key: 'when', text: `${t.retainer?.sessions || ''}, ${where}, from ${startWords(t.startsOn, today)}, in 6-month terms${place}`, edit: at('When') });
  } else if (k === 'oneoff') {
    // B511 (cycle 37): the town is said once. A workshop whose typed place already names the client's town ("The Calls
    // Hotel, Leeds") is plainly on that town's time, so ", Leeds time" isn't added after it.
    const placeWords = oneoffWhere(t, { lower: true });
    const town = String(t.basedIn || '').split(',')[0].trim();
    const named = town && new RegExp(`(^|[^\\p{L}])${town.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'iu').test(String(t.oneoff?.where || ''));
    out.push({ key: 'when', text: `${t.oneoff?.on ? `On ${endWords(t.oneoff.on, today)}` : 'On a day you agree'}, ${placeWords}${named ? '' : place}`, edit: at('When') });
  } else if (k === 'team') {
    out.push({ key: 'when', text: `${t.team?.sessions || ''}, ${oftenWords(t.rhythm)}, from ${startWords(t.startsOn, today)}${t.endsOn ? ` to ${endWords(t.endsOn, today)}` : ''}${place}`, edit: at('When') });
  }
  // A price the engagement holds is edited on the client's record (the check's Edit), never as a question here.
  // c27-agree (NEXT.md 10 Dec 09:22 answer 4a): a per-session agreement with no price says so on its own row, where the
  // check opens the price box in place (`missing`), so it's never found only at Sign and send.
  if (isPerSession(t) && !isProBonoTerms(t) && !(Number(t.retainer?.feeMinor) > 0)) out.push({ key: 'fee', text: SESSION_PRICE_MISSING, missing: 'session-price', edit: answeredByRecords(t).fee ? 'record' : at('Money') });
  else out.push({ key: 'fee', text: feeLine(t, first, { today }), edit: answeredByRecords(t).fee ? 'record' : at('Money') });
  // B143: a package picked after a per-session start says, on one line, how its invoicing changes; Edit opens how it's
  // settled, where "after each session" is one tap away.
  const changed = invoicingChangeLine(t);
  // B412 (cycle 33): it is one question's line, so its Edit asks only that question and returns to the check.
  if (changed) out.push({ key: 'invoicing', text: changed, edit: keys.includes('settle') ? 'settle' : at('Money'), only: keys.includes('settle') });
  if (k !== 'hours' && k !== 'oneoff') {
    const also = alsoIncluded(t);
    out.push({ key: 'also', text: also.length ? `Also included: ${andList(also)}` : 'Nothing extra included', edit: at('Included') });
  }
  if (k === 'hours') {
    out.push({ key: 'terms', text: t.hours?.owner === 'coach' ? `You own the work, licensed to ${first}` : `${first} owns the work once it’s settled`, edit: at('Terms') });
  } else {
    const after = k === 'sessions' ? { offer: 'you offer the next term a month before the end', renew: 'renews unless either says otherwise 30 days before', end: 'ends at the end of the term' }[t.after || 'offer'] : '';
    const ends = isPerSession(t) ? 'either of you can end it with 30 days’ notice' : after;
    out.push({ key: 'terms', text: `${t.noticeHours ?? 24} hours’ notice to rearrange${ends ? `; ${ends}` : ''}`, edit: at('Terms') });
  }
  return out;
}

/**
 * The client's record as the check shows it, with its Edit (NEXT.md 8 Dec 00:35, answer 1): { name: "Based in Dubuque,
 * Iowa, US", sub: "Harbour Rowing settles in US dollars." }, or null when the terms weren't made from the records.
 */
export function recordLines(t, first = 'your client') {
  const c = t?.carried || {};
  if (!c.engagementId && !c.zone) return null;
  const place = text(t.basedIn) || (t.clientZone ? placeLabel(t.clientZone) : '');
  const payer = selfFunded(t) ? first : text(t.orgName) || text(t.fundedBy) || 'The organisation';
  return {
    name: place ? `Based in ${place}` : `Where ${first} is isn’t set yet`,
    // Pro bono (152): nothing is settled, so no currency is said.
    sub: isProBonoTerms(t) ? 'Nobody pays: this coaching is pro bono.' : `${payer} settles in ${currencyWords(t.currency || 'GBP')}.`,
  };
}

/** What's included beyond the coaching sessions, as the check and the Main points say it. */
export function alsoIncluded(t, { first = null } = {}) {
  const out = [];
  if (t.adhoc !== false) out.push('ad hoc support by email and WhatsApp between sessions');
  if (t.portal !== false) out.push(`The Clarity Portal at the ${planName(t.level || 'Executive')} level${first ? `, ${first}’s personal performance platform` : ''}`);
  if (t.healthCheck) out.push('a Health Check');
  if (t.visitDays?.n) out.push(`${t.visitDays.n} visit ${t.visitDays.n === 1 ? 'day' : 'days'}`);
  return out;
}

/** The fee as the check says it: "£750/month, invoiced monthly, £4,500 in all (your £750/month)" (by Direct Debit once it is on). */
export function feeLine(t, first = 'your client', { today = null } = {}) {
  // Pro bono (152): nobody pays.
  if (isProBonoTerms(t)) return 'Pro bono: there’s nothing to pay';
  const k = kindOf(t);
  const c = t.currency || 'GBP';
  const m = (v) => moneyText(v, c);
  const funded = !selfFunded(t) || k === 'team';
  const gbp = c !== 'GBP' && Number(t.gbpMinor) > 0 ? ` (your ${moneyText(t.gbpMinor, 'GBP')}${perWords(t)})` : '';
  const off = discountLines(t).map((l) => l.label.replace(/^./, (x) => x.toLowerCase()));
  const offWords = off.length ? `, with ${andList(off)}` : '';
  // Per session (SU): the price of a session, invoiced after each one, with nothing in all (no count, no term).
  // No price yet (B141 leaves it empty when the engagement has none): say so, never "C$0/session" (cycle 32).
  if (isPerSession(t) && !(Number(t.retainer?.feeMinor) > 0)) return 'No session price yet, invoiced after each session';
  if (isPerSession(t)) return `${rateText(Number(t.retainer?.feeMinor) || 0, 'session', c)}, invoiced after each session${gbp}`;
  if (k === 'retainer') {
    const fee = Number(t.retainer?.feeMinor) || 0;
    const how = t.retainer?.invoice === 'delivered' ? 'invoiced after each session' : funded || !DIRECT_DEBIT_ON ? 'invoiced monthly' : 'by Direct Debit';
    // Per session, at the engagement's price: said in its own unit.
    if (t.retainer?.invoice === 'delivered' && pricedByEngagement(t)) return `${rateText(t.carried.price.minor, 'session', c)}, ${how}`;
    return `${rateText(fee, 'month', c)}, ${how}${gbp}`;
  }
  // B452: a day this year on the coach's screen without its year, as the check's When row (the documents keep it).
  if (k === 'oneoff') return `${oneoffSettleWords(t, { today })}${gbp}`;
  if (k === 'hours') return `${m(Number(t.hours?.blockMinor) || 0)} for the block, at ${rateText(Number(t.hours?.rateMinor) || 0, 'hour', c)}${gbp}`;
  if (k === 'team') {
    const o = teamOptions(t).find((x) => x.value === t.team?.settle) || teamOptions(t)[0];
    return `${m(Number(t.team?.totalMinor) || 0)}: ${lowerFirst(o?.label || '')}${gbp}`;
  }
  // Package plus extras (152): the price of an extra session follows the package's own line on the check.
  if (k === 'sessions' && Number(t.beyondRateMinor) > 0 && !t.feeLineInner) return `${feeLine({ ...t, feeLineInner: true }, first)}; extra sessions ${rateText(Number(t.beyondRateMinor), 'session', c)}, each after it’s held`;
  const monthly = Number(t.monthlyMinor) || 0;
  const all = planTotal(t);
  const each = Math.round(all / (Number(t.months) || 6));
  // B482 r (NEXT.md 10 Dec 12:22, B143's wording): a package picked after a per-session start is the package at its own
  // price ("Package of 6 sessions, £900"), and this row names how it's invoiced, so the change line under it only says
  // what it changes from and the up-front choice is said once.
  if (k === 'sessions' && t.carried?.settleWas === 'delivered') {
    const n = sessionCount(t.blocks);
    const pkg = `Package of ${n} ${n === 1 ? 'session' : 'sessions'}, ${m(all)}`;
    if (t.settle === 'full') {
      const upOn = t.offerUpfront !== false && !funded;
      return `${pkg}, ${funded ? 'invoiced up front' : 'all up front'}${upOn ? `, ${m(upfrontTotal(all))} with ${UPFRONT_PERCENT}% off` : ''}${offWords}${gbp}`;
    }
    if (t.settle === 'delivered') return `${pkg}, invoiced after each session${offWords}${gbp}`;
    return `${pkg}, ${m(off.length || !monthly ? each : monthly)}/month, ${funded || !DIRECT_DEBIT_ON ? 'invoiced monthly' : 'by Direct Debit'}${offWords}${gbp}`;
  }
  if (t.settle === 'full') {
    const upOn = t.offerUpfront !== false && !funded;
    return `${funded ? 'Invoiced up front' : 'All up front'}, ${m(upOn ? upfrontTotal(all) : all)}${upOn ? ` with ${UPFRONT_PERCENT}% off` : ''}${offWords}${gbp}`;
  }
  if (t.settle === 'delivered' && pricedByEngagement(t) && t.carried.price.per !== 'package' && !off.length) return `${rateText(t.carried.price.minor, 'session', c)}, invoiced after each session, ${m(all)} in all`;
  if (t.settle === 'delivered') return `${m(off.length ? each : monthly)}/month, invoiced after each session${offWords}${gbp}`;
  return `${m(off.length ? each : monthly)}/month, ${funded || !DIRECT_DEBIT_ON ? 'invoiced monthly' : 'by Direct Debit'}, ${m(all)} in all${offWords}${gbp}`;
}

/** The term's answer rows under "How long will the coaching run?": { count, countNote, end }. */
export function termRows(t, today = null) {
  const n = sessionCount(t.blocks);
  const w = momentumWeeks(t.rhythm);
  // B581: with no rhythm, "at times you agree" (oftenWords), as the sessions line says it.
  const often = noRhythm(afterRhythm(t.rhythm)) ? oftenWords('As we agree') : (OFTEN_CHOICES.find((o) => o.value === afterRhythm(t.rhythm))?.label || 'Every 2 weeks').toLowerCase();
  return {
    count: `${n} ${n === 1 ? 'session' : 'sessions'}`,
    countNote: w ? `${Math.min(w, n)} weekly, then ${Math.max(0, n - w)} ${often}` : often,
    end: t.endsOn ? dayKeyWords(t.endsOn, { year: true, today }) : '',
  };
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Whole calendar months from one day key to a later one (6 Aug to 6 Dec: 4). */
const wholeMonths = (a, b) => {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
};
const gapWords = (a, b) => {
  const m = wholeMonths(a, b);
  if (m >= 1) return `${m} ${m === 1 ? 'month' : 'months'}`;
  const w = Math.max(1, Math.floor((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / (7 * 864e5)));
  return `${w} ${w === 1 ? 'week' : 'weeks'}`;
};
/**
 * B310 (NEXT.md 9 Dec 17:22 answer 4): whether the sessions, as spaced, fill the length the coach set. Null when they
 * do (the last is inside it, and either another session of the rhythm wouldn't fit or less than a month is left); else
 * { short, last, end, words }: "18 sessions every 2 weeks end in August, 4 months before the 12 months are up. Change
 * the spacing or the length?" Set sessions only, with a start; "As we agree" has no spacing to change.
 */
export function termFit(t) {
  if (kindOf(t) !== 'sessions' || t.priceMode !== 'monthly' || !t.startsOn || afterRhythm(t.rhythm) === 'As we agree') return null;
  const n = sessionCount(t.blocks);
  const months = Number(t.months) || 6;
  if (!(n > 0)) return null;
  const end = termEnds(t.startsOn, months);
  const last = lastSessionWeek(t.startsOn, n, t.rhythm);
  const often = lowerFirst(String(t.rhythm || 'Every 2 weeks'));
  const month = MONTH_NAMES[Number(last.slice(5, 7)) - 1];
  const many = `${n} ${n === 1 ? 'session' : 'sessions'} ${often}`;
  if (last > end) return { short: false, last, end, words: `${many} run to ${month}, ${gapWords(end, last)} after the ${months} months are up. Change the spacing or the length?` };
  // Short only when another session of the rhythm would still fit and at least a whole month is left over (the
  // question is about months, as Tim's example: a week or two spare is the length working as agreed).
  if (sessionsInTerm(t.startsOn, t.rhythm, months) <= n || wholeMonths(last, end) < 1) return null;
  return { short: true, last, end, words: `${many} end in ${month}, ${gapWords(last, end)} before the ${months} months are up. Change the spacing or the length?` };
}

/** "In all" under the fee: { total: "£4,500", note: "6 months at £750" }, in pounds. */
export function feeRows(t) {
  const k = kindOf(t);
  if (isPerSession(t)) return null;
  // Ongoing: no total with no minimum term; with one, the minimum's (cycle 8).
  if (isOngoing(t)) {
    const min = minMonths(t);
    if (!min) return null;
    const c = feeInTheirs(t) ? t.currency : 'GBP';
    const m = feeInTheirs(t) ? mainPrice(t) : Number(t.gbpMinor) || 0;
    return { total: moneyText(m * min, c), note: `The minimum ${min} months at ${moneyText(m, c)}` };
  }
  if (feeInTheirs(t)) {
    const c = t.currency;
    const m = mainPrice(t);
    if (k === 'sessions') return { total: moneyText(t.priceMode === 'monthly' ? base(t) : m, c), note: `${Number(t.months) || 6} months at ${moneyText(m, c)}` };
    if (k === 'retainer') return { total: moneyText(m * 6, c), note: `The first 6-month term at ${moneyText(m, c)}` };
    return null;
  }
  const g = Number(t.gbpMinor) || 0;
  if (k === 'sessions') return { total: moneyText((t.currency || 'GBP') === 'GBP' && t.priceMode === 'monthly' ? base(t) : g * (Number(t.months) || 6), 'GBP'), note: `${Number(t.months) || 6} months at ${moneyText(g, 'GBP')}` };
  if (k === 'retainer') return { total: moneyText(g * 6, 'GBP'), note: `The first 6-month term at ${moneyText(g, 'GBP')}` };
  return null;
}

/** A package's line on "What are you offering?": "Weekly for 6 weeks, then every 2 weeks" and its price. */
export function offerLine(pkgTerms) {
  const k = kindOf(pkgTerms);
  if (k === 'retainer') return `${pkgTerms.retainer?.sessions || 'Monthly coaching'}, in 6-month terms`;
  if (k === 'team') return 'A sponsor agreement, plus one for each person';
  if (k === 'hours') return 'Logged against a balance';
  if (k === 'oneoff') return text(pkgTerms.work) || 'A one-off piece of work';
  return pkgTerms.rhythm || '';
}

/** A blank agreement for "Something different", keeping who it is with, the start and the money's currency. */
export function blankFrom(t) {
  const keep = ['clientName', 'clientFirst', 'coachName', 'coachFirst', 'orgName', 'funder', 'fundedBy', 'sponsor', 'needsPO', 'poNumber', 'poAnswer',
    'organisationId', 'invoicesEmail', 'startsOn', 'clientZone', 'basedIn', 'currency', 'localMode', 'personalNote'];
  const fresh = blankTerms('sessions');
  const next = { ...fresh, ...Object.fromEntries(keep.filter((x) => t[x] !== undefined).map((x) => [x, t[x]])), coaching: 'Coaching', priceMode: 'monthly', months: 6, monthlyMinor: 0, gbpMinor: 0, sessionsKept: null };
  return asQuestionnaire(next);
}

/** The day a date question shows first: the chosen one, else the next Monday. */
export const firstPickDay = (chosen, todayKey) => chosen || addDays(todayKey, ((8 - new Date(`${todayKey}T12:00:00Z`).getUTCDay()) % 7) || 7);

const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/**
 * What the agreement email says it is for (M28 version 6's "Here's the agreement for your six months of coaching,
 * starting on Monday 4 January."): { what, startsWords }, each '' when the terms don't say.
 */
export function emailWords(t = {}) {
  const k = kindOf(t);
  const what = k === 'sessions' && t.priceMode === 'monthly' && Number(t.months) > 0 ? `${termWords(Number(t.months))} of coaching`
    : lowerFirst(text(t.coaching) || text(t.work) || '');
  const day = k === 'oneoff' ? t.oneoff?.on : t.startsOn;
  let startsWords = '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) {
    const [weekday, d] = dayKeyWords(day, { long: true }).split(' ');
    startsWords = `${weekday} ${d} ${FULL_MONTHS[Number(day.slice(5, 7)) - 1]}`;
  }
  return { what, startsWords };
}

// ---------------------------------------------------------------- what one agreement can hold (F2, P1)

/** The terms in pounds (the £ figures as the main price), for the £ side of the limit. */
const inPounds = (t) => relocal({ ...t, currency: 'GBP', localMode: null }, null);
/** Whether the version's total fits the database (061: total_minor at most MAX_MINOR), in its currency and in pounds. */
export function totalFits(t) {
  if (!(agreementTotal(t, 'plan') <= MAX_MINOR)) return false;
  // B375 (cycle 31): with no pound figure yet (no rate for their currency), the pound side isn't checked against the
  // client's figure taken as pounds; only their own currency's total is, until the rate fills it.
  if ((t.currency || 'GBP') !== 'GBP' && feeInTheirs(t) && (t.gbpMinor == null || (kindOf(t) === 'hours' && t.gbpRateMinor == null))) return true;
  return (t.currency || 'GBP') === 'GBP' || agreementTotal(inPounds(t), 'plan') <= MAX_MINOR;
}
/** The largest whole amount `make(n)` still fits for (n from 0 to MAX_MINOR, in steps of `step`). */
function largest(make, step) {
  if (totalFits(make(Math.floor(MAX_MINOR / step) * step))) return Math.floor(MAX_MINOR / step) * step;
  let lo = 0;
  let hi = Math.floor(MAX_MINOR / step);
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (totalFits(make(mid * step))) lo = mid; else hi = mid - 1;
  }
  return lo * step;
}
/** The highest £ fee these terms can take. */
export function maxFee(t, ctx = {}) {
  return largest((n) => answer(t, 'fee', n, ctx), unitMinor('GBP'));
}
const perMonth = (t) => (kindOf(t) === 'retainer' || (kindOf(t) === 'sessions' && t.priceMode === 'monthly') ? ' a month' : '');
const overWords = (t, max, c = 'GBP') => {
  const k = kindOf(t);
  const span = k === 'sessions' && t.priceMode === 'monthly' ? `Over ${Number(t.months) || 6} months the most is`
    : k === 'retainer' && !isOngoing(t) ? 'Over its 6-month term the most is' : 'The most is';
  return `${span} ${moneyText(max, c)}${perMonth(t)}`;
};

/**
 * Why the builder can't move on from this question, in calm words (rule 28), or null. `t`: the terms as they stand
 * (the answer kept); `ctx.rate`: the client's currency in units per £1. The fee, the hourly rate, the term and the
 * client's own figure are each refused when empty, nothing, or more than one agreement can hold (061's limit on the
 * version's total, worked out for the term chosen).
 */
export function stepProblem(key, t, ctx = {}) {
  const k = kindOf(t);
  if (key === 'fee' && feeInTheirs(t)) {
    const c = t.currency;
    if (!(mainPrice(t) > 0)) return k === 'hours' ? 'Type how big the block is to carry on.' : k === 'oneoff' || k === 'team' ? 'Type the fee to carry on.' : 'Type your fee each month to carry on.';
    if (!totalFits(t)) {
      const max = largest((n) => answer(t, 'fee', n, ctx), unitMinor(c));
      return `That’s more than one agreement can hold. ${overWords(t, max ?? 0, c)}, so type that or less.`;
    }
    return null;
  }
  if (key === 'fee') {
    if (!(Number(t.gbpMinor) > 0)) return k === 'hours' ? 'Type how big the block is, in pounds, to carry on.' : k === 'oneoff' || k === 'team' ? 'Type the fee, in pounds, to carry on.' : 'Type your fee each month, in pounds, to carry on.';
    if (!totalFits(t)) {
      const max = maxFee(t, ctx);
      return `That’s more than one agreement can hold. ${overWords(t, max ?? 0)}, so type that or less.`;
    }
  }
  if (key === 'rate' && feeInTheirs(t) && !(Number(t.hours?.rateMinor) > 0)) return 'Type your hourly rate to carry on.';
  if (key === 'rate') {
    if (!(Number(t.gbpRateMinor ?? t.hours?.rateMinor) > 0)) return 'Type your hourly rate, in pounds, to carry on.';
    if (Number(t.gbpRateMinor ?? t.hours?.rateMinor) > MAX_MINOR) return `That’s more than one agreement can hold. The most is ${moneyText(MAX_MINOR, 'GBP')}/hr, so type that or less.`;
  }
  if (key === 'term' && !totalFits(t)) {
    const max = maxFee(t, ctx);
    return `That’s more than one agreement can hold over ${Number(t.months) || 6} months. Choose a shorter term, or make the fee ${moneyText(max ?? 0, 'GBP')}/month or less.`;
  }
  if (key === 'local' && t.localMode === 'own') {
    const c = t.currency || 'GBP';
    if (!(mainPrice(t) > 0)) return `Type the figure ${ctx.first || 'they'} see${ctx.first ? 's' : ''} to carry on.`;
    if (!totalFits(t)) {
      const max = largest((n) => answer(t, 'local', { mode: 'own', minor: n }, ctx), unitMinor(c));
      return `That’s more than one agreement can hold. ${overWords(t, max ?? 0, c)}, so type that or less.`;
    }
  }
  if (key === 'local' && t.localMode !== 'own' && !totalFits(t)) {
    const max = maxFee(t, ctx);
    return `In ${currencyWords(t.currency || 'GBP')} that’s more than one agreement can hold. Go back and make the fee ${moneyText(max ?? 0, 'GBP')}${perMonth(t)} or less.`;
  }
  if (key === 'check' && !totalFits(t)) return 'The total is more than one agreement can hold. Change the fee to a smaller one to carry on.';
  return null;
}
