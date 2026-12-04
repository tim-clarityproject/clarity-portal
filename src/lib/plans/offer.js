// The plan pop-up's words for one tool (follow-up 11c, part 5; Tim, 4 Dec). Pure, so the tests read it directly.
//
// - The label and heading name the lowest plan that opens the tool: "EXECUTIVE PLAN", "Meeting planner is on Executive".
// - The plan it leads with: an Executive tool always leads with Executive. A Pro tool leads with Pro, except for
//   someone we put Executive forward for (recommend.js): the heading still says the tool is on Pro, while the value
//   line, the price and the black button are Executive's, with a quiet "Or start Pro, £19/month" under it.
import { TOOLS } from '../navigation';
import { bothPrices, lowestLevel, planName, priceWords, startWords } from '../levels';
import { levelsFor } from './toolLevels';
import { valueLine } from './planWords';

/** The lowest plan that opens a tool: 'individual', 'executive', or null when Basic has it. */
export const toolPlan = (toolKey) => lowestLevel(levelsFor(toolKey));

/**
 * @param {{ toolKey: string, recommended?: 'individual'|'executive' }} o
 * @returns {{ toolPlan, lead, label, heading, value, price, start, also: null|{ level, words } }|null}
 */
export function planOffer({ toolKey, recommended = 'individual' }) {
  const t = TOOLS[toolKey];
  const on = toolPlan(toolKey);
  if (!t || !on) return null;
  const lead = on === 'executive' || recommended === 'executive' ? 'executive' : 'individual';
  return {
    toolPlan: on,
    lead,
    label: `${planName(on)} plan`,
    heading: `${t.name} is on ${planName(on)}`,
    value: valueLine(lead),
    price: bothPrices(lead),
    start: startWords(lead),
    also: lead !== on ? { level: on, words: `Or start ${planName(on)}, ${priceWords(on, 'month')}` } : null,
  };
}

/** A tool's tag and its screen-reader words: "Meeting planner, on the Executive plan, opens a plan offer". */
export function tagWords(toolKey) {
  const on = toolPlan(toolKey);
  const t = TOOLS[toolKey];
  if (!on || !t) return null;
  return { tag: planName(on), label: `${t.name}, on the ${planName(on)} plan, opens a plan offer` };
}
