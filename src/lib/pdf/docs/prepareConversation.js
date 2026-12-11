import { getAppDay } from '../../time/appDay';
import { formatDocDate, getLocalDateKey } from '../../dateFormatter';
import { dayKeyWords } from '../../time/index.js';
import { QUESTIONS, TOOL_NAME, tidyPrep } from '../../prepareConversation/model';
import { clockText } from '../../../components/design/clockTimes.js';

// Prepare for a difficult conversation as a document for the shared PDF template (the Friday pack, part 4). Action
// first: when and where, then every answer in the questions' own order, under the summary's own labels. Only what was
// filled in is shown (PDF rule 11).

const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const text = (title, value) => ({ title, blocks: oneLine(value) ? [{ type: 'text', text: String(value).trim() }] : [] });

/**
 * @param {Object} input
 * @param {Object} input.plan the answers (src/lib/prepareConversation/model.js)
 * @param {string} [input.person] whose it is (a guest has no name)
 * @param {string|Date|null} [input.today] the document's date (today)
 */
export function prepareConversationPdf({ plan, person = '', today = null }) {
  const p = tidyPrep(plan);
  const who = oneLine(person) || null;
  // B521 (as B504; time-zones rule 13): with no saved day, the app's day on the person's own clock, never the calendar day.
  const date = today || getAppDay();
  const todayKey = typeof date === 'string' ? date.slice(0, 10) : getLocalDateKey(date);
  const day = p.whenOn ? dayKeyWords(p.whenOn, { year: true, today: todayKey }) : '';
  const when = [day, day ? clockText(p.whenTime) : '', oneLine(p.whenWhere)].filter(Boolean).join(', ');
  const pairs = p.pushback.filter((x) => oneLine(x.point) || oneLine(x.answer));
  // At a glance stays short (pdf.md rule 12; the UI tester): the day, and how much push-back is planned for.
  const glance = [
    { label: 'The day', value: day },
    { label: 'Their push-back', value: pairs.length ? (pairs.length === 1 ? '1 point with its answer' : `${pairs.length} points with your answers`) : '' },
  ].filter((g) => g.value);
  if (glance.length < 2) glance.push({ label: 'Made with', value: 'The Clarity Portal' });
  if (glance.length < 2) glance.push({ label: 'Written', value: formatDocDate(date) });
  return {
    docName: TOOL_NAME,
    title: TOOL_NAME,
    who,
    confidential: true,
    details: [who, formatDocDate(date), 'Your conversation plan'],
    date,
    subject: `${TOOL_NAME}: your plan`,
    glance: glance.slice(0, 3),
    // The commit first (action first), then the questions in their own order, as the summary shows them.
    sections: [
      text('When and where', when),
      text('Success', p.success),
      text('Your position', p.mine),
      text('Their side', p.theirs),
      text('Already agreed', p.agree),
      text('Done well before', p.before),
      { title: 'Their push-back', blocks: pairs.length ? [{ type: 'list', ordered: false, items: pairs.map((x) => [oneLine(x.point) || 'Their point', oneLine(x.answer)].filter(Boolean).join('\n')) }] : [] },
      text('Might be missing', p.missing),
      text('Highest integrity', p.integrity),
      text('Opening line', p.opening),
      text('Won’t give up', p.hold),
      text(QUESTIONS.how, p.howItWent),
    ],
  };
}
