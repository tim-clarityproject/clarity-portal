import { getAppDay } from '../../time/appDay';
import { formatDocDate } from '../../dateFormatter';
import { TOOL_NAME, chosenQuestions, scriptText, tidyFeedback, whenLine } from '../../feedback/model';

// Give difficult feedback as a document for the shared PDF template (the Friday pack, part 3: a guest's end page offers
// it, as every guest tool's does). Action first: when and where comes straight after the At a glance panel, then the
// script, the questions to ask and what success looks like. Only what was filled in is shown (PDF rule 11).

const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/**
 * @param {Object} input
 * @param {Object} input.feedback the answers (src/lib/feedback/model.js)
 * @param {string} [input.person] whose it is (a guest has no name)
 * @param {boolean} [input.guest]
 * @param {string|Date|null} [input.today] the document's date (today)
 */
export function feedbackPdf({ feedback, person = '', today = null }) {
  const f = tidyFeedback(feedback);
  const who = oneLine(person) || null;
  // B521 (as B504; time-zones rule 13): with no saved day, the app's day on the person's own clock, never the calendar day.
  const date = today || getAppDay();
  const script = scriptText(f);
  const asks = chosenQuestions(f);
  // The picked day and time, then where (B100, cycle 5).
  const when = whenLine(f);
  const glance = [
    { label: 'When and where', value: oneLine(when) },
    { label: 'Questions you’ll ask', value: asks.length ? `${asks.length} ${asks.length === 1 ? 'question' : 'questions'}` : '' },
    { label: 'What success looks like', value: oneLine(f.success) },
  ].filter((g) => g.value);
  if (glance.length < 2) glance.push({ label: 'Date', value: formatDocDate(date) });
  // At a glance always has two items (PDF rule 10), even with nothing filled in.
  if (glance.length < 2) glance.push({ label: 'Made with', value: 'The Clarity Portal' });
  return {
    docName: TOOL_NAME,
    title: TOOL_NAME,
    who,
    confidential: true,
    details: [who, formatDocDate(date), 'Your conversation script'],
    date,
    subject: `${TOOL_NAME}: your script`,
    glance: glance.slice(0, 4),
    sections: [
      { title: 'When and where', blocks: when ? [{ type: 'text', text: when }] : [] },
      { title: 'Your script', blocks: script ? [{ type: 'text', text: script }] : [] },
      { title: 'The questions you’ll ask', blocks: asks.length ? [{ type: 'list', ordered: false, items: asks.map(oneLine) }] : [] },
      { title: 'What success looks like', blocks: f.success.trim() ? [{ type: 'text', text: f.success.trim() }] : [] },
    ],
  };
}
