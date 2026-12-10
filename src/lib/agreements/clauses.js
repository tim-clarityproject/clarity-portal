import { dayKeyWords } from '../time/index.js';
import { planName } from '../levels.js';
import { andList, hoursWords, lowerFirst, moneyText, rateText, upperFirst } from './currency.js';
import { blockMinutes } from './hours.js';
import { investmentWords, oneoffInstalments, paymentsWords, teamOptions } from './settling.js';
import { ALL_CLAUSE_KEYS, clauseKeys, PROVIDER, sessionsText, STANDARD, termMonths } from './standardWording.js';
import { isOngoing, isPerSession, isProBonoTerms, kindOf, minMonths, PLACES, selfFunded } from './terms.js';
import { canChoose } from './upfront.js';

// An agreement's clauses as its reader sees them (brief items 15 to 17; M28's clauses(), points()): the standard
// wording for its kind (standardWording.js, or the coach's own newer standard), each agreement's own edits on top
// (agreement_versions.overrides, each linked to the standard it changed), numbered in order with no gaps whichever
// clauses it has. Every signed version stores its full text as signed (version.clauses).
//
// A clause: { key, number, title, paragraphs: [{ text, why }], money, base, edited, choices? }
//   base     'code' (version 0) or 'v<N>' (the coach's standard version N)
//   money    the one clause a client funded by an organisation never sees (061's cut)
//   choices  { upfront, plan }: the investment clause's paragraphs for each way of settling, stored together where the
//            client chooses at signing, so the text they sign is exactly what was sent (resolveChoice picks one).
// Checked by tests/performance/agreements-clauses.test.mjs.

const FILL = /\{(noticeHours|dueDays)\}/g;
/** A standard's text with the agreement's own figures: "{noticeHours}" and "{dueDays}". */
export const fill = (text, t) => String(text || '').replace(FILL, (_, k) => String(k === 'noticeHours' ? (t?.noticeHours ?? 24) : (t?.dueDays ?? 14)));
const filled = (paragraphs, t) => (paragraphs || []).map((p) => ({ text: fill(p.text, t), why: p.why ? fill(p.why, t) : null }));
const sameText = (a, b) => JSON.stringify((a || []).map((p) => [p.text, p.why || null])) === JSON.stringify((b || []).map((p) => [p.text, p.why || null]));

/**
 * The standard clause for these terms: the coach's newest standard version where there is one (`standards[key]`:
 * { version, title, paragraphs }), else the code's.
 */
export function standardClause(key, t, { standards = {}, choice } = {}) {
  const code = STANDARD[key]?.(t, { choice });
  if (!code) return null;
  const own = standards?.[key];
  if (own && Array.isArray(own.paragraphs) && own.paragraphs.length) {
    return { key, title: own.title || code.title, paragraphs: filled(own.paragraphs, t), money: Boolean(code.money), base: `v${own.version}` };
  }
  return { key, title: code.title, paragraphs: code.paragraphs, money: Boolean(code.money), base: 'code' };
}

/** Numbers clauses 1, 2, 3… in order, whichever there are. */
export const number = (list) => list.map((c, i) => ({ ...c, number: i + 1 }));

/**
 * The agreement's clauses, numbered: the standard for its kind, the agreement's own edits on top.
 * @param {object} t terms
 * @param {{ standards?: object, overrides?: object, choice?: 'upfront'|'plan', seesMoney?: boolean }} opts
 */
export function buildClauses(t, { standards = {}, overrides = {}, choice, seesMoney = true } = {}) {
  const list = clauseKeys(t).map((key) => {
    const std = standardClause(key, t, { standards, choice });
    const own = overrides?.[key];
    if (own && Array.isArray(own.paragraphs) && own.paragraphs.length) {
      const paragraphs = filled(own.paragraphs, t);
      return { ...std, title: own.title || std.title, paragraphs, base: own.base || std.base, edited: !sameText(paragraphs, std.paragraphs) };
    }
    return { ...std, edited: false };
  // Pro bono (152): nobody pays, so no clause about money is in it, whoever reads it.
  }).filter((c) => (seesMoney && !isProBonoTerms(t)) || !c.money);
  return number(list);
}

/**
 * The clauses to store on a version as sent: where the client chooses between up front and the plan, the investment
 * clause carries both texts (`choices`), its own paragraphs being up front's (the starting choice).
 */
export function forStorage(t, opts = {}) {
  const up = buildClauses(t, { ...opts, choice: 'upfront' });
  if (!canChoose(t) || opts.overrides?.investment) return up;
  const plan = buildClauses(t, { ...opts, choice: 'plan' });
  return up.map((c, i) => (c.key === 'investment' ? { ...c, choices: { upfront: c.paragraphs, plan: plan[i].paragraphs } } : c));
}

/**
 * Both ways side by side, for a reader who hasn't chosen yet (Q1, Polish 1): where the client chooses how to settle
 * when they sign, the Read, the preview and an unsigned PDF say both truthfully, never only up front's.
 */
const investmentOf = (text) => String(text || '').replace(/^Your investment is /, '').replace(/\.$/, '');
const FIRST = /^The (first|full) (.+) is settled when you sign/;
export function eitherParagraphs(choices) {
  const up = choices?.upfront || [];
  const plan = choices?.plan || [];
  const out = up.map((p, i) => {
    const q = plan[i];
    if (!q || q.text === p.text) return p;
    if (i === 0) return { text: `Your investment is ${investmentOf(p.text)}, or ${investmentOf(q.text)}. You choose which when you sign.`, why: p.why };
    const a = FIRST.exec(p.text);
    const b = FIRST.exec(q.text);
    if (a && b) return { text: `When you sign, ${a[2]} is settled if you choose up front, or ${b[1] === 'first' ? 'the first ' : ''}${b[2]} if not, to confirm your place.`, why: p.why };
    return { text: `${p.text} ${q.text}`, why: p.why };
  });
  return [...out, ...plan.slice(up.length)];
}

/** The clauses with the client's choice applied (what they signed); 'either' shows both ways before they choose. */
export const resolveChoice = (clauses, choice) => (clauses || []).map((c) => {
  if (!c.choices) return c;
  if (choice === 'either' && c.choices.upfront && c.choices.plan) return { ...c, paragraphs: eitherParagraphs(c.choices) };
  return c.choices[choice] ? { ...c, paragraphs: c.choices[choice] } : c;
});

/**
 * The stored clauses with the investment clause's paragraphs set to a choice made (a quote accepted with the plan: the
 * break-it tester, run 3, finding 7), keeping both texts in `choices` for the signing block. No choice: as they are.
 */
export const withChoice = (clauses, choice) => (choice === 'upfront' || choice === 'plan'
  ? (clauses || []).map((c) => (c.choices && c.choices[choice] ? { ...c, paragraphs: c.choices[choice] } : c))
  : clauses);

/** "9. Changing your mind in the first 14 days". */
export const clauseTitle = (c) => `${c.number}. ${c.title}`;

/** The keys of clauses edited for this agreement (their text differs from the standard). */
export const editedKeys = (t, opts = {}) => buildClauses(t, opts).filter((c) => c.edited).map((c) => c.key);

/** An override for one clause, linked to the standard it changed ("Just for Sam"). */
export function overrideFor(key, t, paragraphs, { standards = {}, title } = {}) {
  const std = standardClause(key, t, { standards });
  return { base: std?.base || 'code', title: title || std?.title, paragraphs: paragraphs.map((p) => ({ text: String(p.text || '').trim(), why: p.why ? String(p.why).trim() : null })) };
}

/** Every clause key, its title in the standard wording, for the clause library's list. */
export const libraryKeys = () => ALL_CLAUSE_KEYS;

// ---------------------------------------------------------------- Main points

// Per session (SU): no term, so no commitment; either side ends it with notice, as an agreement not committed for a term.
// Ongoing (cycle 8): month to month, with its minimum term when one was picked.
const commitment = (t) => (isPerSession(t) ? { label: 'Ending', value: '30 days’ notice, in writing, from either of us' } : isOngoing(t)
  ? (minMonths(t) ? { label: 'Commitment', value: `At least ${minMonths(t)} months, then month to month, with 30 days’ notice from either of us. One exception: either of us can stop at the end of the first month` }
    : { label: 'Ending', value: 'Month to month, with 30 days’ notice, in writing, from either of us' })
  : kindOf(t) === 'retainer'
  ? { label: 'Commitment', value: '6-month terms, renewing unless either of us says otherwise' }
  : t.fullTerm
    ? { label: 'Commitment', value: `The full ${termMonths(t)} months, with one exception: either of us can stop at the end of the first month` }
    : { label: 'Ending early', value: '30 days’ notice, in writing, from either of us' });

/**
 * Main points, at a glance (M28's points(), teamPoints(), hoursPoints()). A client funded by an organisation sees
 * Funded by in place of the money. `rearrangingEdited` adds ", as clause N sets out".
 */
export function mainPoints(t, { choice = t?.choice ?? 'upfront', seesMoney = selfFunded(t), clauses = null, paused = null, endingOn = null, today = null } = {}) {
  const k = kindOf(t);
  // Before the client chooses (Q1): both ways, up front first.
  const invest = () => (choice === 'either'
    ? (canChoose(t) ? `${upperFirst(investmentWords(t, 'upfront'))}, or ${investmentWords(t, 'plan')}, as you choose when you sign` : upperFirst(investmentWords(t, 'plan')))
    : upperFirst(investmentWords(t, choice)));
  const c = t.currency || 'GBP';
  const re = (() => {
    const cl = (clauses || []).find((x) => x.key === 'rearranging');
    return { label: 'Rearranging', value: `Up to ${t.noticeHours ?? 24} hours before, at no charge${cl?.edited ? `, as clause ${cl.number} sets out` : ''}` };
  })();
  const head = [{ label: 'Coaching provider', value: PROVIDER.name }, { label: 'Your coach', value: t.coachName || '' }];
  if (k === 'team') return teamPoints(t);
  if (k === 'hours') return hoursPoints(t);
  if (k === 'retainer') {
    return [...head,
      { label: 'Your coaching', value: t.coaching || 'Monthly coaching retainer' },
      { label: 'Coaching sessions', value: `${t.retainer?.sessions || ''}, ${PLACES[t.place] || PLACES.zoom}` },
      { label: 'Dates', value: isPerSession(t)
        ? (t.startsOn ? `From ${dayKeyWords(t.startsOn, { year: true })}, with no fixed end` : 'No fixed end')
        : t.startsOn ? `From ${dayKeyWords(t.startsOn, { year: true })}, ongoing, with a yearly price review` : 'Ongoing, with a yearly price review' },
      moneyRow(t, seesMoney, invest),
      re, commitment(t)].filter((r) => r.value);
  }
  if (k === 'oneoff') {
    return [...head,
      { label: 'Your coaching', value: t.work || '' },
      { label: 'When', value: t.oneoff?.on ? dayKeyWords(t.oneoff.on, { year: true }) : '' },
      { label: 'Where', value: t.oneoff?.place === 'inperson' ? 'In person' : 'On Zoom' },
      moneyRow(t, seesMoney, () => (oneoffInstalments(t) ? `${moneyText(Number(t.oneoff?.totalMinor) || 0, c)}, in ${paymentsWords(Number(t.oneoff?.totalMinor) || 0, oneoffInstalments(t), c)}` : `${moneyText(Number(t.oneoff?.totalMinor) || 0, c)}, in full, ${t.oneoff?.settle === 'after' ? 'after the work' : 'up front'}`)),
    ].filter((r) => r.value);
  }
  const inc = [];
  if (t.healthCheck) inc.push('a Health Check with a debrief');
  if (t.visitDays?.n) inc.push(`${t.visitDays.n} visit days`);
  for (const e of (t.extrasOffered || []).filter((x) => (t.extrasChosen || []).includes(x.key))) inc.push(lowerFirst(e.title));
  if (t.portal !== false) inc.push(`the ${planName(t.level || 'Executive')} level of the portal`);
  return [...head,
    { label: 'Your coaching', value: t.coaching || '' },
    { label: 'Coaching sessions', value: sessionsText(t) },
    { label: 'Dates', value: t.startsOn && t.endsOn ? `${dayKeyWords(t.startsOn, { year: true })} to ${dayKeyWords(t.endsOn, { year: true })}` : '' },
    moneyRow(t, seesMoney, invest),
    ...(t.adhoc === true ? [{ label: 'Between sessions', value: 'Ad hoc support by email and WhatsApp' }] : []),
    // Package plus extras (152): only where the reader sees money.
    ...(seesMoney && !isProBonoTerms(t) && Number(t.beyondRateMinor) > 0 ? [{ label: 'Extra sessions', value: `${rateText(Number(t.beyondRateMinor), 'session', c)}, each invoiced after it’s held` }] : []),
    { label: 'Also included', value: upperFirst(andList(inc)) },
    // A pause that hasn't started is "Pause"; "Paused" once it has (the functionality tester, Stage E, P3).
    ...(paused?.from && paused?.to ? [{ label: today && paused.from > today ? 'Pause' : 'Paused', value: `${dayKeyWords(paused.from, { year: true })} to ${dayKeyWords(paused.to, { year: true })}` }] : []),
    // "Early end", not "Ending", beside the clause row "Ending early" (its notice): Stage E UI tester, item 16.
    ...(endingOn ? [{ label: 'Early end', value: dayKeyWords(endingOn, { year: true }) }] : []),
    re,
    { label: 'Session summaries', value: 'Sent to you after each session, once your coach has checked them' },
    commitment(t),
  ].filter((r) => r.value);
}

/** PRO_BONO_WORDS: Main points' money row for pro bono coaching (152): there's nothing to pay, said once. */
export const PRO_BONO_WORDS = 'None. This coaching is pro bono.';
/** Main points' money row: the investment, or who funds it, or (152) that it's pro bono. */
function moneyRow(t, seesMoney, invest) {
  if (isProBonoTerms(t)) return { label: 'Your investment', value: PRO_BONO_WORDS };
  return seesMoney ? { label: 'Your investment', value: invest() } : { label: 'Funded by', value: t.fundedBy || '' };
}

/**
 * Main points as the coach reads them on their own pages (Tim, Stage E, item 4): the coach is reading, so "Your
 * investment" is "Investment", "Your coach" is "Coach" (and "Your coaching" "Coaching", for the same reason). The
 * client's copy, the PDF and See it as [name] sees it keep the client's words.
 */
// A team programme's "What you’ll hear" speaks to the sponsor; the coach reads it as what the sponsor hears (Stage E UI
// tester, item 12; Claude's words, as decision 4's).
const COACH_LABELS = Object.freeze({ 'Your investment': 'Investment', 'Your coach': 'Coach', 'Your coaching': 'Coaching', 'What you’ll hear': 'What the sponsor hears' });
export const forCoach = (rows) => (rows || []).map((r) => (COACH_LABELS[r.label] ? { ...r, label: COACH_LABELS[r.label] } : r));

/** A team programme's Main points, for the sponsor (M28's teamPoints). */
export function teamPoints(t) {
  const c = t.currency || 'GBP';
  const o = teamOptions(t).find((x) => x.value === t.team?.settle) || teamOptions(t)[0];
  return [
    { label: 'Coaching for', value: andList((t.team?.people || []).map((p) => p.name)) || 'No one yet' },
    { label: 'Coaching sessions', value: t.team?.sessions || '' },
    { label: 'Dates', value: t.startsOn && t.endsOn ? `${dayKeyWords(t.startsOn, { year: true })} to ${dayKeyWords(t.endsOn, { year: true })}` : '' },
    { label: 'Investment', value: `${moneyText(Number(t.team?.totalMinor) || 0, c)}: ${lowerFirst(o.label)}` },
    { label: 'Invoices to', value: t.team?.invoicesEmail || '' },
    ...(t.team?.needsPO ? [{ label: 'Purchase order', value: 'Needed before invoices go' }] : []),
    { label: 'What you’ll hear', value: 'When coaching starts and ends, and how many coaching sessions are used' },
  ].filter((r) => r.value);
}

/** A block of hours' Main points (M28's hoursPoints). */
export function hoursPoints(t) {
  const h = t.hours || {};
  const c = t.currency || 'GBP';
  if (isProBonoTerms(t)) {
    return [{ label: 'The work', value: h.work || '' }, { label: 'Hours', value: hoursWords(Math.round((Number(h.hours) || 0) * 60)) }, moneyRow(t, false, () => ''),
      { label: 'You’ll see', value: 'Each piece of time logged, with its date and what it was for' }].filter((r) => r.value);
  }
  return [
    { label: 'The work', value: h.work || '' },
    { label: 'Rate', value: rateText(Number(h.rateMinor) || 0, 'hour', c) },
    { label: 'Block', value: `${moneyText(Number(h.blockMinor) || 0, c)}, ${hoursWords(blockMinutes(h.blockMinor, h.rateMinor))}, settled up front` },
    { label: 'Who owns the work', value: h.owner === 'coach' ? `${t.coachFirst || 'Your coach'}, licensed to ${t.clientFirst || 'you'}` : `${t.clientFirst || 'You'}, once settled` },
    { label: 'You’ll see', value: 'Each piece of time logged, with its date and what it was for' },
  ].filter((r) => r.value);
}
