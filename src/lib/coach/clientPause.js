/**
 * B503 (cycle 37; NEXT.md 10 Dec 19:22): Book a call and Edit the call read the client's pause, as Google Calendar shows
 * a guest's out of office: one grey line under Who, nothing refused or asked. The coach can still book a paused client
 * (195 and 198 refuse only the client's own booking and moves).
 *
 * A pause is the one 195 reads (`_client_pause_on`): the client's own signed coaching agreement with `paused_from`,
 * running to `paused_to` (both days included) or open-ended. One that has ended is left out; one still to come is said
 * with both its days. Days are calendar days in words through the shared time words, the year only outside the coach's
 * current year (time-zones.md rule 11). No record keeps anyone's pronouns (crm.js), so the line names the client again
 * ("You can still book Ava."), never a guessed pronoun.
 */
import { dayKeyWords } from '../time/index.js';
import { possessive } from '../possessive.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';

/** The client's pause that hasn't ended by `today` (the coach's day key): { from, to } (`to` null when open-ended) or null. */
export function clientPauseOf({ agreements = [], clientId, today }) {
  if (!clientId) return null;
  const mine = (agreements || []).filter((a) => a && a.profile_id === clientId && (a.kind == null || a.kind === 'coaching')
    && a.status === 'signed' && DAY.test(String(a.paused_from || ''))
    && (!a.paused_to || !today || String(a.paused_to).slice(0, 10) >= today));
  if (!mine.length) return null;
  const a = mine.sort((x, y) => String(x.paused_from).localeCompare(String(y.paused_from)))[0];
  return { from: String(a.paused_from).slice(0, 10), to: DAY.test(String(a.paused_to || '').slice(0, 10)) ? String(a.paused_to).slice(0, 10) : null };
}

/**
 * "Ava's coaching is paused from Mon 5 Oct. You can still book Ava." (open-ended), "Ava's coaching is paused until
 * Fri 15 Jan 2027. You can still book Ava." (running, with its end), or, still to come, "Ava's coaching is paused from
 * Mon 14 Dec until Fri 15 Jan 2027. You can still book Ava." Null with no pause or no name.
 */
export function bookPausedLine({ name, pause, today = null }) {
  const first = firstName(name);
  if (!first || !pause || !DAY.test(String(pause.from || ''))) return null;
  const words = (d) => dayKeyWords(d, { year: true, today });
  const started = !today || pause.from <= today;
  const when = !pause.to ? `from ${words(pause.from)}`
    : started ? `until ${words(pause.to)}` : `from ${words(pause.from)} until ${words(pause.to)}`;
  return `${possessive(first)} coaching is paused ${when}. You can still book ${first}.`;
}
