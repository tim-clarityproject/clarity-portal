import { RESOURCE } from '../../../pages/alignment/alignmentFlow.js';
import { importanceText } from '../../alignmentScore.js';
import { PROGRESS_WORDS } from '../../../pages/alignment/chartLayout.js';
import { formatDocDate, parseDbTimestamp } from '../../dateFormatter.js';
import { dayIn } from '../../time/instants.js';
import {
  GAP_LINE, csfLevel, csfLevelName, headlineLine, importanceLines, PROGS, RES, resultsModel, stateSentence, stateWords,
} from '../../../health-check/words.js';

// The Strategic Alignment Health Check as a document for the shared PDF template.

// The PDF follows the results page (mock-up M7b version 51, in the order of
// 13 Nov: rule 29ar; Success Factors and "Projects": Tim, 14 Nov): the headline in the At a glance panel, then the chart
// (dot size shows resource, and the across line is the Health Check's own line
// for important), the project list, the objective, the Success Factors with their levels,
// and last the questions to start with and their reasons. Every figure and word comes from resultsModel
// (src/health-check/words.js, from src/lib/scores/m20.js), so the page and the
// PDF never disagree. The PDF keeps a key in words (PDF rules 18 and 21), with
// the four kinds of dot told apart by shape as well as colour.

const KEY = [
  { state: 'mi', text: 'Green dot, moving well' },
  { state: 'pe', text: 'Outlined dot, needs managing' },
  { state: 'co', text: 'Double ring, needs attention' },
  { state: '', text: 'Grey ring, less important or too early to tell' },
];
// Dot radii (points) for m20DotSize: small, middle and large, about the
// mock-up's 8, 12 and 17 scaled to the PDF's chart, the smallest still
// holding a two-figure number.
const RADII = { small: 8, middle: 11, large: 14.5 };
const word = (list, v) => (v == null ? '' : (list.find(([k]) => k === v)?.[1] || ''));
const resourceWord = (v) => (RES[v] || RES[3])[0]; // a blank resource counts as Moderate, as its dot size does

/** True when the answers changed after the Health Check was finished. */
export function changedSince(updatedAt, completedAt) {
  if (!updatedAt || !completedAt) return false;
  return parseDbTimestamp(updatedAt).getTime() - parseDbTimestamp(completedAt).getTime() > 60000;
}

/**
 * @param {Object} input
 * @param {Object} input.draft the answers: objective, csfs, projects, ratings, importantLine
 * @param {string|null} [input.completedAt]
 * @param {string|null} [input.updatedAt] the last save; shown as "Updated" when after completion
 * @param {string|null} [input.organisation] the client's organisation, when known
 * @param {string|null} [input.timeZone] made on the server (follow-up 5): the zone its dates are read in
 *   (src/lib/time), so the date is the same whatever the server's own clock; the browser leaves it out
 *   and uses the device's own day, as before
 * @param {boolean} [input.theirs] the example report's voice ("1 of their 4", "They rated…", "their line"), as the
 *   example page says it (the functionality tester, 30 Nov); a person's own Health Check says "your" and "You"
 */
// nextStep: the straight-in Health Check's "One small next step" ({ text, when }, `when` its sentence: "On Thu 10 Dec at
// 09:30."), in the PDF while the results aren't saved into an account (NEXT.md 10 Dec 00:22 answer 6). After the
// questions, as the page's own next steps follow them (rule 29ar).
export function healthCheckPdf({ draft, completedAt = null, updatedAt = null, organisation = null, timeZone = null, theirs = false, nextStep = null }) {
  // On the server the day comes from the time library, in the zone given (as the emails' asOf does).
  const day = timeZone ? dayIn(timeZone, completedAt ? parseDbTimestamp(completedAt) : new Date()) : null;
  // The Timing question counts from the Health Check's date: the completed
  // date, or today, as on the results page.
  const asOf = day || (completedAt ? parseDbTimestamp(completedAt) : new Date());
  const model = resultsModel({ ...draft, csfs: draft.csfs || [], projects: draft.projects || [], ratings: draft.ratings || {} }, { asOf, theirs });
  const { rows, factors, line, headline, questions, gaps } = model;
  const n = rows.length;
  const org = organisation?.trim() || null;
  // the chart shows projects with a progress rating, as on the results page
  const plotted = rows.filter((r) => r.progress != null);
  const dotSentence = () => {
    const missing = n - plotted.length;
    const rest = missing ? ` ${missing} ${missing === 1 ? 'project has' : 'projects have'} no progress rating yet, so ${missing === 1 ? 'it isn’t' : 'they aren’t'} on the chart.` : '';
    // How to read the chart (PDF rules 20 and 21: a sentence after the chart saying what it means). The headline is
    // stated once, in At a glance at the top, as M7b version 52.2 states it once (the lead's call on the Health Check
    // UI tester's finding 6, 30 Nov).
    return `Projects higher up matter more to the Success Factors, and those further right are moving better.${rest}`;
  };
  // "Strategic importance is how much a project helps the Success Factors, out of 100%. High on every
  // Success Factor scores 100%.": the column ⓘ's lines as full sentences (the weights are no longer explained: Tim, 14 Nov, 09:46)
  const [, first, ...more] = importanceLines();
  const importanceNote = [first.line.replace(/^It’s /, 'Strategic importance is '), ...more.map((l) => l.line)].join(' ');

  return {
    docName: 'Health Check',
    title: 'Strategic Alignment Health Check',
    // The 25 Nov PDF style (Health Check restyle, Step 3): the lockup bar's kind on the right, the title in Nekst
    // capitals, and one grey line under it with who and when; the title already names the document, so the line
    // doesn't repeat it. Black and grey but for the chart's green for moving well (PDF rule 17's note: tool charts
    // keep green for good, as the page keeps mint); needs attention is a double ring in the text colour, never coral.
    kind: 'Report',
    who: org,
    confidential: true,
    details: [org, formatDocDate(day || completedAt || new Date())],
    updatedAt: changedSince(updatedAt, completedAt) ? updatedAt : null,
    date: day || completedAt || new Date(),
    subject: 'Strategic Alignment Health Check results',
    // The headline alone, as on screen (PDF rule 12; Tim, 13 Nov; Phase 8a
    // follow-up, step 2): its one sentence, then what needs you under it.
    glance: [
      { label: '', value: headlineLine(headline, theirs), note: headline.important > 0 && headline.rest ? headline.rest : null },
    ],
    sections: [
      {
        title: 'Strategic importance against progress',
        blocks: plotted.length ? [{
          type: 'dots',
          points: plotted.map((r) => ({ n: r.n, label: r.text, x: r.progress, y: r.importance, state: r.q, size: r.size })),
          radii: RADII,
          xLabels: PROGRESS_WORDS,
          yMax: 100,
          yTicks: [0, line, 100],
          xCentre: 3,
          yCentre: line,
          axisX: 'Progress',
          axisY: 'Strategic importance',
          key: KEY,
          keyNotes: ['Bigger dots require more resource.', `Important means above ${line}%.`],
          listNote: 'Numbers match the project table.',
          sentence: dotSentence(),
          alt: `Dot chart of strategic importance, from 0% to 100%, against progress, from Embryonic to Excellent, divided by lines at ${line}% and Fair. Important means above ${line}%. Bigger dots require more resource. ${plotted.map((r) => `${r.n}. ${r.text}, ${importanceText(r).toLowerCase()}, ${PROGRESS_WORDS[r.progress - 1]}. ${stateSentence(r)} Resource required is ${resourceWord(r.resource)}.`).join(' ')}`,
        }] : [],
      },
      {
        title: 'Projects',
        blocks: [
          { type: 'text', tone: 'detail', text: 'The one most in need of attention comes first.' },
          {
            type: 'table',
            columns: [
              { label: 'No.', width: 0.45 },
              { label: 'Project', width: 3 },
              { label: 'Strategic importance', width: 1.15, align: 'right' },
              { label: 'Progress', width: 1.05 },
              { label: 'Resource required', width: 1.15 },
            ],
            rows: rows.map((r) => [
              String(r.n),
              { text: r.text, detail: [stateWords(r), ...r.dates].join('\n') },
              importanceText(r),
              PROGS[r.progress] || '', // "Embryonic", never "Embryonic stage" (version 47)
              word(RESOURCE, r.resource),
            ]),
          },
          { type: 'text', tone: 'detail', text: importanceNote },
        ],
      },
      { title: 'Objective', blocks: [{ type: 'text', text: draft.objective || '' }] },
      {
        title: 'Success Factors',
        blocks: [{
          type: 'table',
          columns: [
            { label: 'No.', width: 0.45 },
            { label: 'Success Factor', width: 3.9 },
            { label: 'How much it matters', width: 1.45 },
          ],
          rows: factors.map((f, i) => [
            String(i + 1),
            { text: f.text, detail: gaps.includes(f.id) ? GAP_LINE : '' },
            csfLevelName(csfLevel(f)),
          ]),
        }],
      },
      // Questions to start with always come last (rule 29ar; Tim, 13 Nov, 18:11).
      {
        title: 'Questions to start with',
        blocks: questions.map((q) => ({ type: 'field', label: q.label, text: q.question, note: q.reason })),
      },
      ...(nextStep?.text?.trim() ? [{
        title: 'One small next step',
        blocks: [{ type: 'text', text: nextStep.text.trim() }, ...(nextStep.when ? [{ type: 'text', tone: 'detail', text: nextStep.when }] : [])],
      }] : []),
    ],
  };
}
