// B286 (cycle 27; NEXT.md 9 Dec 16:22, "Need, Eventbrite and Google Calendar ... with the export carrying the
// answers"): a workshop registrant's answers to the registration questions, shown on the workshop's page (each row of
// Who's coming opens the person, the tick box beside it still ticking them in) and carried in the list the coach
// downloads, as Eventbrite's attendee details and its attendee report do. Pure rules and words; the page is
// src/pages/coach/WorkshopPage.jsx. Checked by tests/performance/c27-workshops.test.mjs.
import { dayWords, wallClock } from '../time/index.js';
import { toCsv } from './model.js';
import { possessive } from '../possessive.js';

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const kept = (v) => String(v ?? '').trim();

/**
 * A person's answers in the order the workshop asks its questions, then any answered under an older wording of a
 * question (the page saves each answer by the question's words), never an empty one.
 * @param {{ answers?: Record<string, string> }} attendee  @param {{ q: string }[]} questions
 * @returns {{ q: string, a: string }[]}
 */
export function attendeeAnswers(attendee, questions = []) {
  const given = attendee?.answers && typeof attendee.answers === 'object' && !Array.isArray(attendee.answers) ? attendee.answers : {};
  const out = [];
  const asked = new Set();
  for (const x of Array.isArray(questions) ? questions : []) {
    const q = clean(x?.q);
    if (!q || asked.has(q)) continue;
    asked.add(q);
    const a = kept(given[q] ?? given[x?.q]);
    if (a) out.push({ q, a });
  }
  for (const [q, a] of Object.entries(given)) {
    if (asked.has(clean(q)) || !kept(a) || typeof a === 'object') continue;
    out.push({ q: clean(q), a: kept(a) });
  }
  return out;
}

/** When and how they came onto the list, on the coach's clock: "Registered on the page, Wed 9 Dec, 14:05". */
export function joinedWords(attendee, coachZone, { now = null } = {}) {
  const at = attendee?.registered_at ? new Date(attendee.registered_at) : null;
  const how = attendee?.source === 'page' ? 'Registered on the page' : 'Added by you';
  if (!at || Number.isNaN(at.getTime())) return `${how}.`;
  return `${how}, ${dayWords(at, coachZone, { now })}, ${wallClock(at, coachZone).time}.`;
}

/** The panel's words when someone answered nothing: the workshop asked nothing, or they left every question empty. */
export const noAnswersWords = (questions = []) => ((questions || []).length ? 'They didn’t answer the questions.' : 'This workshop asks no questions when people register.');

export const ANSWERS_LABEL = 'Their answers';
export const DOWNLOAD_LIST = 'Download the list';
export const DOWNLOAD_NOTE = 'A spreadsheet of everyone registered or waiting, with their answers.';

/**
 * The list as a spreadsheet's rows: one a person (registered first, then the waiting list), with each registration
 * question a column of its own (any answered under an older wording after them), as Eventbrite's attendee report.
 * @returns {string[][]}
 */
export function attendeeRows(workshop, attendees = [], coachZone) {
  const live = (attendees || []).filter((a) => a && a.status !== 'cancelled');
  const ordered = [...live.filter((a) => a.status === 'registered'), ...live.filter((a) => a.status === 'waiting')];
  const questions = (workshop?.questions || []).map((x) => clean(x?.q)).filter(Boolean);
  const extra = [];
  for (const a of ordered) for (const { q } of attendeeAnswers(a, workshop?.questions)) if (!questions.includes(q) && !extra.includes(q)) extra.push(q);
  const columns = [...new Set([...questions, ...extra])];
  const head = ['Name', 'Email', 'Place', 'Came', 'How they joined', 'Joined', ...columns];
  const rows = ordered.map((a) => {
    const answers = Object.fromEntries(attendeeAnswers(a, workshop?.questions).map(({ q, a: v }) => [q, v]));
    const at = a.registered_at ? new Date(a.registered_at) : null;
    const when = at && !Number.isNaN(at.getTime()) ? `${dayWords(at, coachZone, { year: true })}, ${wallClock(at, coachZone).time}` : '';
    return [clean(a.name), clean(a.email), a.status === 'waiting' ? 'Waiting list' : 'Registered', a.attended ? 'Yes' : 'No',
      a.source === 'page' ? 'Registration page' : 'Added by you', when, ...columns.map((q) => answers[q] || '')];
  });
  return [head, ...rows];
}

/** The file: "Season-start leadership morning attendees.csv", with a byte-order mark so Excel reads accents. */
export function attendeeCsv(workshop, attendees, coachZone) {
  return `﻿${toCsv(attendeeRows(workshop, attendees, coachZone))}`;
}
export function attendeeFileName(workshop) {
  const base = clean(workshop?.title).replace(/[\\/:*?"<>|#%]+/g, ' ').replace(/[^\p{L}\p{N} .,'’&()-]+/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Workshop';
  return `${base} attendees.csv`;
}

// B286 (NEXT.md 9 Dec 18:22 item 4; 173): Cancel their place, as Eventbrite's attendee cancel. The tick is ticked by
// default, as Void's "Tell [client] they don't need to settle this".
export const CANCEL_PLACE = 'Cancel their place';
export const PLACE_CANCELLED = 'Place cancelled';
const whoOf = (a) => clean(a?.name) || clean(a?.email) || 'them';
const firstOf = (a) => clean(a?.name).split(/\s+/)[0] || clean(a?.email) || 'them';
/** "Cancel Kwame Mensah's place?" */
export const cancelPlaceTitle = (a) => `Cancel ${possessive(whoOf(a))} place?`;
/** "Kwame comes off the list for Season-start leadership morning." (the waiting list: "comes off the waiting list") */
export const cancelPlaceRow = (a, workshop) => `${firstOf(a)} comes off the ${a?.status === 'waiting' ? 'waiting list' : 'list'} for ${clean(workshop?.title) || 'this workshop'}.`;
/** "Email Kwame to say their place is cancelled" */
export const tellPlaceWords = (a) => `Email ${firstOf(a)} to say their place is cancelled`;
