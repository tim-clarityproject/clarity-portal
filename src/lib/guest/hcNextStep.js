// The straight-in Health Check's "One small next step" (NEXT.md 10 Dec 00:22 answer 6; Action first rule 2: no dead end
// under rule 13): one optional box with the one day control and an optional time, kept with the saved results as
// form_data.nextStep ({ text, on, time }), filed as a to-do only once the save is claimed into an account (191), and in
// the PDF while unsaved. Nothing here is required: an empty box keeps nothing.
import { stepWhenLine } from '../performance/commitQuestions.js';

export const NEXT_STEP_LABEL = 'One small next step';
export const NEXT_STEP_MAX = 300;

const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isTime = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v.slice(0, 5));

/** The step as it is kept: its words on one line (at most 300 characters), a real day or '', a time only with a day. */
export function cleanNextStep(s) {
  const text = typeof s?.text === 'string' ? Array.from(s.text.replace(/\s+/g, ' ').replace(/^\s+/, '')).slice(0, NEXT_STEP_MAX).join('') : '';
  const on = isDay(s?.on) ? s.on : '';
  const time = on && isTime(s?.time) ? s.time.slice(0, 5) : '';
  return { text, on, time };
}

/** Its when as a sentence: "On Thu 10 Dec at 09:30." or "By Thu 10 Dec."; '' with no day (00:22 answer 7). */
export function nextStepWhen(s, { dayWords = (k) => k, clock = (t) => t } = {}) {
  const c = cleanNextStep(s);
  return c.on ? stepWhenLine(dayWords(c.on), c.time ? clock(c.time) : '') : '';
}
