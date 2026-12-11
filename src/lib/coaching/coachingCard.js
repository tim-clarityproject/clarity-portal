import { dayKeyWords } from '../time/index.js';
import { planName } from '../levels.js';
import { CURRENCY_LIST, moneyText } from '../agreements/currency.js';
import { agreementNow } from '../agreements/duringAgreement.js';

// My Account's Coaching tab (Polish 1, example-pages-25nov.html "My Account", Coaching): the Your
// coaching card, from the client's current agreement as my_agreements() gives it (a funded client's
// has no money in it: the database cuts it). The agreement's name, the price with "/month" or "in
// total", then rows only: the dates and length, the coaching sessions with their length and rhythm,
// and what's included (the portal at its level, a Health Check, visit days, anything chosen).
// Clients invest and settle: nothing here says pay (agreements rule 2). Tested in
// tests/performance/coaching-card.test.mjs.

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** The sessions row: "18 coaching sessions, the first 90 minutes, then 60 minutes". */
export function sessionsWords(blocks) {
  const list = (Array.isArray(blocks) ? blocks : []).filter((b) => Number(b?.n) > 0 && Number(b?.minutes) > 0);
  if (!list.length) return null;
  const count = list.reduce((sum, b) => sum + Number(b.n), 0);
  const head = plural(count, 'coaching session', 'coaching sessions');
  if (list.length === 1) return `${head}, ${list[0].minutes} minutes`;
  if (list.length === 2 && Number(list[0].n) === 1) return `${head}, the first ${list[0].minutes} minutes, then ${list[1].minutes}`;
  return `${head}, ${list.map((b) => `${b.n} of ${b.minutes} minutes`).join(', ')}`;
}

/**
 * Who is ending an agreement early, and when (Stage E UI tester, item 16; agreements rule 28's early end: ending_on with
 * ending_by, which 072's client view carries): "Alex is ending this agreement early, on Thu 31 Dec.", "You asked to end
 * this agreement early, on …", in the past tense once the day has gone. Before 072 there's no ending_by, so nothing is
 * said (the caller has no early end to give). A date this year has no year.
 */
export function earlyEndLine({ endingOn, endingBy, coachFirst, today = null, thisYear = new Date().getFullYear() }) {
  if (!DAY.test(endingOn || '')) return null;
  const day = dayKeyWords(endingOn, { year: Number(endingOn.slice(0, 4)) !== Number(thisYear) });
  const past = Boolean(today && endingOn < today);
  const coach = text(coachFirst) || 'Your coach';
  if (endingBy === 'coach') return past ? `${coach} ended this agreement early, on ${day}.` : `${coach} is ending this agreement early, on ${day}.`;
  if (endingBy === 'client') return past ? `You ended this agreement early, on ${day}.` : `You asked to end this agreement early, on ${day}.`;
  return past ? `This agreement ended early, on ${day}.` : `This agreement ends early, on ${day}.`;
}

/**
 * The card's parts, or null with no agreement. version: a tidied version (agreementRules.tidyVersion).
 * Returns { title, figure: { value, unit } | null, rows: [{ key, name, value }], to }.
 */
export function coachingCard(version, thisYear = new Date().getFullYear(), today = null, coachName = '') {
  if (!version) return null;
  const t = version.terms || {};
  const title = text(t.coaching) || 'Your coaching agreement';
  const currency = CURRENCY_LIST.includes(version.currency || t.currency) ? (version.currency || t.currency) : 'GBP';
  let figure = null;
  if (!version.fundedBy) {
    if (Number(t.monthlyMinor) > 0) figure = { value: moneyText(Number(t.monthlyMinor), currency), unit: '/month' };
    else if (Number(version.totalMinor ?? t.totalMinor) > 0) figure = { value: moneyText(Number(version.totalMinor ?? t.totalMinor), currency), unit: 'in total' };
  }
  const rows = [];
  // A date this year never shows its year (writing rule 28): "Tue 24 Nov to Sat 1 May 2027" (requests-fx1 item 5).
  const other = (key) => Number(key.slice(0, 4)) !== Number(thisYear);
  const words = (key) => dayKeyWords(key, { year: other(key) });
  // The end it has now (agreements rule 25): moved by Extend or Pause, or an early end, once signed (agreementNow).
  const now = version.signedAt ? agreementNow(version.now || {}, t) : { end: t.endsOn || null, paused: null, endingOn: null };
  const end = now.endingOn || now.end;
  // B577 (NEXT.md 11 Dec 05:22 answer 9, as Stripe shows a paused subscription): while a pause with no last day runs,
  // the agreement has no end date it can keep, so the dates row is left out and the pause row alone is said; the dates
  // come back once coaching resumes (the pause given an end, or ended).
  const openFromNow = version.signedAt && !now.paused ? openPauseFrom(version.now) : null;
  const pausedOpenNow = Boolean(openFromNow && (!today || openFromNow <= today));
  if (!pausedOpenNow && DAY.test(t.startsOn || '') && DAY.test(end || '')) {
    const moved = end !== t.endsOn;
    rows.push({ key: 'dates', name: `${words(t.startsOn)} to ${words(end)}`, value: !moved && Number(t.months) > 0 ? plural(Number(t.months), 'month', 'months') : null });
  }
  // Ending early: who chose it, and when (Stage E UI tester, item 16), a row's words with no full stop.
  if (now.endingOn) rows.push({ key: 'ending', name: earlyEndLine({ endingOn: now.endingOn, endingBy: version.now?.ending_by, coachFirst: text(t.coachFirst) || text(coachName).split(/\s+/)[0], today, thisYear }).replace(/\.$/, ''), value: null });
  // While paused (or the pause is still to come): its dates, as the coach's page and the email say them.
  if (now.paused && (!today || now.paused.to >= today)) rows.push({ key: 'paused', name: pauseRowName(now.paused, today, words), value: null });
  // B536 (cycle 39): an open-ended pause (paused_from with no paused_to; agreementNow keeps only a pause with both days)
  // is said too, in the decided pause words (B527's form): "Coaching is paused from Mon 14 Dec", or still to come,
  // "Coaching pauses from Mon 14 Dec".
  const openFrom = openFromNow;
  if (openFrom) rows.push({ key: 'paused', name: pauseRowName({ from: openFrom, to: null }, today, words), value: null });
  const sessions = sessionsWords(t.blocks);
  if (sessions) rows.push({ key: 'sessions', name: sessions, value: text(t.rhythm) || null });
  if (text(t.level)) rows.push({ key: 'portal', name: `The Clarity Portal, ${planName(text(t.level))} level`, value: 'Included' });
  if (t.healthCheck) rows.push({ key: 'health', name: 'Strategic Alignment Health Check', value: 'Included' });
  if (Number(t.visitDays) > 0) rows.push({ key: 'visits', name: plural(Number(t.visitDays), 'visit day', 'visit days'), value: 'Included' });
  (Array.isArray(t.extrasChosen) ? t.extrasChosen : []).forEach((x, i) => {
    const name = text(typeof x === 'string' ? x : x?.name || x?.label);
    if (name) rows.push({ key: `extra:${i}`, name, value: 'Included' });
  });
  return { title, figure, rows, to: `/coaching/agreement/${version.id}` };
}

/**
 * B191 (cycle 23; Stage E): a pause still to come reads "Coaching pauses from … until …", one running "Paused from …
 * to …", as the coach's page says them. Without today the older words stay.
 */
export function pauseRowName(paused, today, words) {
  // B536: an open-ended pause has no last day.
  if (!paused.to) return today && paused.from > today ? `Coaching pauses from ${words(paused.from)}` : `Coaching is paused from ${words(paused.from)}`;
  if (today && paused.from > today) return `Coaching pauses from ${words(paused.from)} until ${words(paused.to)}`;
  return `Paused from ${words(paused.from)} to ${words(paused.to)}`;
}

/** B536: the first day of an open-ended pause on the agreement's row (paused_from, no paused_to), or null. */
export function openPauseFrom(row) {
  const from = String(row?.paused_from || '').slice(0, 10);
  return DAY.test(from) && !row?.paused_to ? from : null;
}
