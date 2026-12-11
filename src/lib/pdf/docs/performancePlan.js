import { getAppDay } from '../../time/appDay';
import { formatDocDate } from '../../dateFormatter';
import { objectiveSummary } from '../../performance/builder';

// An Individual Performance Plan as a document for the shared PDF template (the Friday pack, part 3: a guest's end
// page offers it, as every guest tool's does). Action first: the first step straight after the At a glance panel, then
// My Mission, the Outcome Objectives, and the Strategies each with the objectives they serve and their habits. Only
// what was filled in is shown (PDF rule 11). `rows` is Build your plan's savableRows (src/lib/performance/builder.js).

const NAME = 'Individual Performance Plan';
const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const list = (x) => (Array.isArray(x) ? x : []);
// An objective's name, then its numbers and date as the plan's summary writes them ("12 now, target 20, by 15 Aug 2027").
function objectiveLines(o) {
  let detail = '';
  try {
    const date = o.byWhen || o.dueOn || o.date || '';
    if (date) detail = objectiveSummary({ kind: o.kind, start: o.start, target: o.target, date });
  } catch { detail = ''; }
  return [oneLine(o.name), oneLine(detail)].filter(Boolean).join('\n');
}

/**
 * @param {Object} input
 * @param {Object} input.rows { plan: { mission }, objectives, strategies, links, habits }
 * @param {string} [input.firstStep] the answer to "What will you do first, and when?"
 * @param {string} [input.person]
 * @param {string|Date|null} [input.today]
 */
export function performancePlanPdf({ rows, firstStep = '', person = '', today = null }) {
  const r = rows && typeof rows === 'object' ? rows : {};
  const mission = oneLine(r.plan?.mission);
  const objectives = list(r.objectives).filter((o) => oneLine(o?.name));
  const strategies = list(r.strategies).filter((s) => oneLine(s?.name));
  const habits = list(r.habits).filter((h) => oneLine(h?.name));
  const nameOf = new Map(objectives.map((o) => [o.id, oneLine(o.name)]));
  const first = oneLine(firstStep);
  const who = oneLine(person) || null;
  // B521 (as B504; time-zones rule 13): with no saved day, the app's day on the person's own clock, never the calendar day.
  const date = today || getAppDay();
  const glance = [
    { label: 'My Mission', value: mission },
    { label: 'Outcome Objectives', value: objectives.length ? count(objectives.length, 'objective', 'objectives') : '' },
    { label: 'Strategies', value: strategies.length ? count(strategies.length, 'Strategy', 'Strategies') : '' },
  ].filter((g) => g.value);
  if (glance.length < 2) glance.push({ label: 'Date', value: formatDocDate(date) });
  // At a glance always has two items (PDF rule 10), even with nothing filled in.
  if (glance.length < 2) glance.push({ label: 'Made with', value: 'The Clarity Portal' });
  const strategyItems = strategies.map((s) => {
    const serves = list(r.links).filter((l) => l.strategyId === s.id).map((l) => nameOf.get(l.objectiveId)).filter(Boolean);
    const own = habits.filter((h) => h.strategyId === s.id).map((h) => oneLine(h.name));
    return [oneLine(s.name), serves.length ? `Serves: ${serves.join(', ')}` : '', own.length ? `Habits: ${own.join(', ')}` : ''].filter(Boolean).join('\n');
  });
  return {
    docName: NAME,
    title: NAME,
    who,
    confidential: true,
    details: [who, formatDocDate(date), 'Your plan'],
    date,
    subject: `${NAME}: your plan`,
    glance: glance.slice(0, 4),
    sections: [
      { title: 'What you’ll do first', blocks: first ? [{ type: 'text', text: first }] : [] },
      { title: 'My Mission', blocks: mission ? [{ type: 'text', text: mission }] : [] },
      { title: 'Outcome Objectives', blocks: objectives.length ? [{ type: 'list', ordered: false, items: objectives.map(objectiveLines) }] : [] },
      { title: 'Strategies', blocks: strategyItems.length ? [{ type: 'list', ordered: false, items: strategyItems }] : [] },
    ],
  };
}
