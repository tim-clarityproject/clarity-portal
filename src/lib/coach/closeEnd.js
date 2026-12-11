// The guided close never closes silently (B259; NEXT.md 9 Dec 11:22, answer 1). Before Move to Past clients the page
// names the running agreement and every booked session, and offers two choices, as Stripe's cancel offers "at the end
// of the period" or "immediately":
//   "End after their last session (Fri 18 Dec)", the default: the sessions stay, the agreement ends that day (an early
//     end, emailed as End early's is), and the client moves to Past clients then (getting_started.close.ends_on, moved
//     by the coach portal on that day once the last session has passed: `closeDue`);
//   "End today: cancel 3 sessions and end the agreement": each session cancelled as the calendar's own Cancel does (the
//     server tells the client, 095's session notices, live site only), the agreement ended today, and the move now.
// Pure: tests/performance/c26-close.test.mjs.
import { agreementNow, isSigned, versionInForce } from '../agreements/duringAgreement.js';
import { dayOfInstant } from '../time/index.js';
import { countWords } from './numbers.js';
import { dayWords } from './model.js';
import { possessive } from '../possessive.js';

const ENDED = ['cancelled', 'ended', 'ended_not_renewed', 'expired'];
const endOf = (s) => Date.parse(s.starts_at) + (Number(s.minutes) || 0) * 60000;

/** The client's own coaching sessions still to come (not started, nothing recorded), earliest first. */
export function bookedAhead(sessions, profileId, now) {
  const t = new Date(now).getTime();
  return (sessions || []).filter((s) => s && profileId && s.profile_id === profileId && !s.outcome && !s.recap_sent_at && (s.kind || 'coaching') === 'coaching'
    && Date.parse(s.starts_at) > t)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at) || String(a.id).localeCompare(String(b.id)));
}

/**
 * The client's agreement still running today: signed, not ended or cancelled, its end (as extended, paused or ending
 * early) today or later. { agreement, end } (end null for one with no end date), or null.
 */
export function runningAgreement({ profileId, agreements = [], versions = [], todayKey }) {
  const mine = (agreements || []).filter((a) => a && profileId && a.profile_id === profileId && !ENDED.includes(a.status));
  for (const a of mine.sort((x, y) => String(y.created_at || '').localeCompare(String(x.created_at || '')))) {
    const v = versionInForce(versions, a.id);
    if (!isSigned(v) && a.status !== 'signed') continue;
    const { end, endingOn } = agreementNow(a, v?.terms || {});
    const last = [end, endingOn].filter(Boolean).sort()[0] || null;
    if (last && todayKey && last < todayKey) continue;
    return { agreement: a, end: last };
  }
  return null;
}

/**
 * What the close page names and offers. `booked` from bookedAhead, `running` from runningAgreement, `zone` the coach's
 * shown zone (a session's day is the coach's, as the calendar draws it).
 * @returns {{ booked: object[], running: object|null, lastDay: string|null, choices: {value:string,label:string,hint:string}[],
 *   ask: boolean, endsAgreementOn: (choice) => string|null }}
 */
export function closeChoices({ first = '', booked = [], running = null, todayKey, zone = null }) {
  const lastSession = booked.at(-1) || null;
  const lastDay = lastSession ? dayOfInstant(lastSession.starts_at, zone) : null;
  const n = booked.length;
  const agreementEnd = running ? running.end : null;
  // An early end is set only where it moves the end sooner: an agreement ending on or before that day ends by itself.
  const endsSooner = (day) => Boolean(running) && (!agreementEnd || day < agreementEnd);
  const choices = [];
  if (lastDay) {
    const agreementLine = running ? (endsSooner(lastDay) ? ' The agreement ends that day.' : '') : '';
    choices.push({
      value: 'last',
      label: `End after their last session (${dayWords(lastDay, todayKey)})`,
      hint: `The sessions stay booked.${agreementLine} ${first} moves to Past clients then.`.trim(),
    });
    choices.push({
      value: 'today',
      label: `End today: cancel ${countWords(n, 'session')}${running ? ' and end the agreement' : ''}`,
      hint: `${first} is told about each cancelled session${running ? ' and the agreement’s end' : ''}.`,
    });
  }
  return {
    booked,
    running,
    lastDay,
    choices,
    // Nothing booked and nothing running: the close is as it always was, one press.
    ask: choices.length > 0,
    // The day the agreement's early end is set for a choice, or null when it needs none.
    endsAgreementOn: (choice) => {
      if (!running) return null;
      const day = choice === 'last' && lastDay ? lastDay : todayKey;
      return endsSooner(day) ? day : null;
    },
  };
}

/** The line that names a running agreement when nothing is booked: closing ends it today too. */
export const agreementTodayLine = (first, running) => (running ? `Moving ${first} to Past clients ends the agreement today too.` : '');

/**
 * End today's check (NEXT.md 10 Dec 09:22 answer 4e; Stripe's "Cancel immediately" asks first): ending today cancels the
 * booked sessions and the agreement and tells the client, and can't be undone, so it is checked first, "This ends Dana's
 * coaching today and lets Dana know." (B482 m: the name, never a pronoun) with End today and Keep as a client. Null when the close sends nothing (nothing booked,
 * nothing running) or ends after the last session: those keep their one press.
 * @returns {{ title: string, line: string } | null}
 */
export function endTodayCheck({ first = '', picked = 'today', facts = null } = {}) {
  if (!facts || picked !== 'today') return null;
  const sends = (facts.booked || []).length > 0 || Boolean(facts.endsAgreementOn?.('today'));
  if (!sends) return null;
  const whose = possessive(first);
  return { title: `End ${whose} coaching today?`, line: `This ends ${whose} coaching today and lets ${first} know.` };
}

/** The close page's main button for a choice. */
export const closeButton = (choice, lastDay, todayKey) => (choice === 'last' && lastDay ? `Move to Past clients on ${dayWords(lastDay, todayKey)}` : 'Move to Past clients');

/** The planned move's line on the close page, once chosen: "Oliver moves to Past clients on Fri 18 Dec." */
export const plannedLine = (first, day, todayKey) => `${first} moves to Past clients on ${dayWords(day, todayKey)}, after their last session.`;

/**
 * The clients whose planned close is due (`closeDue`): still a client, a planned day today or before, and no session of
 * theirs still to come (one booked after the plan was made keeps them until it has passed).
 */
export function closeDue({ clients = [], sessions = [], todayKey, now }) {
  const t = new Date(now).getTime();
  return (clients || []).filter((p) => {
    const day = p?.getting_started?.close?.ends_on;
    if (!p || p.status === 'past' || p.merged_into || !day || !todayKey || day > todayKey) return false;
    return !(sessions || []).some((s) => s.profile_id === p.id && !s.outcome && endOf(s) > t);
  });
}

/**
 * B391 (NEXT.md 10 Dec 02:22, answer 10): what "Keep as a client" undoes besides the planned move. A close planned for
 * the last session ended the running agreement early on that day (End early's own server ask); Keep cancels that early
 * end (`cancel_early_end`), so the agreement runs to the end it had. Only the early end the close set: the day it kept
 * (`close.early_end_on`), or for a close planned before it was kept, the planned day itself. `told`: the client was
 * emailed of the early end (End early's answer), so Keep offers "Let {first name} know", ticked; never otherwise.
 * @returns {{ agreementId: string, endingOn: string, told: boolean } | null}
 */
export function keepUndoes({ running = null, close = {}, planned = null }) {
  const a = running?.agreement || null;
  if (!a || !a.ending_by || !a.ending_on || !planned) return null;
  const day = close?.early_end_on || planned;
  if (a.ending_on !== day) return null;
  return { agreementId: a.id, endingOn: a.ending_on, told: close?.early_end_told === true };
}

/**
 * B543 (NEXT.md 11 Dec 01:22 answer 4; Calendly shows the invitee's email): under Keep's two buttons, a grey note says
 * what the client receives if told, in the email's own words (agreementEmails.js keepWords, which earlyEndCancelledEmail
 * sends): "Dana gets: ‘Your coaching carries on as before. The early end on Fri 15 Jan is cancelled.’". Not told, nothing
 * is said. `sentence` is keepWords(day) as the email writes it.
 */
export const keepGetsLine = (first, sentence) => (first && sentence ? `${first} gets: ‘${String(sentence).trim()}’` : null);
