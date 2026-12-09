// The plan pop-up's words for one tool (follow-up 11c, part 5; Tim, 4 Dec). Pure, so the tests read it directly.
//
// - The label and heading name the lowest plan that opens the tool: "EXECUTIVE PLAN", "Meeting planner is on Executive".
// - The plan it leads with: an Executive tool always leads with Executive. A Pro tool leads with Pro, except for
//   someone we put Executive forward for (recommend.js): the heading still says the tool is on Pro, while the value
//   line, the price and the black button are Executive's, with a quiet "Or start Pro, £19/month" under it.
import { TOOLS } from '../navigation';
import { PLAN_WORDS, bothPrices, lowestLevel, planName, priceWords, startWords, yearlySavingWords } from '../levels';
import { levelsFor } from './toolLevels';
import { valueLine } from './planWords';

/** The lowest plan that opens a tool: 'individual', 'executive', or null when Basic has it. */
export const toolPlan = (toolKey) => lowestLevel(levelsFor(toolKey));

/**
 * A paying Pro member (`switchUp`, levels.js canSwitchUp) is offered Executive as Switch to Executive (follow-up 14,
 * item 1): Stripe's own confirmation at their plan's interval, with no "Or start Pro" under it.
 *
 * @param {{ toolKey: string, recommended?: 'individual'|'executive', switchUp?: boolean }} o
 * @returns {{ toolPlan, lead, label, heading, value, price, start, switching, also: null|{ level, words } }|null}
 */
export function planOffer({ toolKey, recommended = 'individual', switchUp = false, interval = 'month' }) {
  const t = TOOLS[toolKey];
  const on = toolPlan(toolKey);
  if (!t || !on) return null;
  const lead = on === 'executive' || recommended === 'executive' ? 'executive' : 'individual';
  const switching = Boolean(switchUp && lead === 'executive');
  // B275 (cycle 26; NEXT.md 9 Dec 11:22, answer 7): Monthly or Yearly, Monthly first, picked in the pop-up as Stripe
  // Checkout and Apple's paywall offer it: the price is the chosen one's, with the yearly saving under it. A switch
  // from Pro keeps its own plan's interval (Stripe's confirmation), so it has no choice.
  const often = interval === 'year' ? 'year' : 'month';
  return {
    toolPlan: on,
    lead,
    label: `${planName(on)} plan`,
    heading: `${t.name} is on ${planName(on)}`,
    value: valueLine(lead),
    price: switching ? bothPrices(lead) : priceWords(lead, often),
    interval: often,
    saving: switching ? null : yearlySaving(often, lead),
    start: switching ? PLAN_WORDS.switchUp : startWords(lead),
    switching,
    also: lead !== on && !switchUp ? { level: on, words: `Or start ${planName(on)}, ${priceWords(on, often)}` } : null,
  };
}

/**
 * B275: the yearly saving, under the price: worked out from the plan's two prices (levels.js yearlySavingWords), so
 * "two months free" shows only while the yearly price is exactly ten months of the monthly one.
 */
export const yearlySaving = (interval, level = 'executive') => yearlySavingWords(level, interval === 'year' ? 'year' : 'month');

/** A tool's tag and its screen-reader words: "Meeting planner, on the Executive plan, opens a plan offer". */
export function tagWords(toolKey) {
  const on = toolPlan(toolKey);
  const t = TOOLS[toolKey];
  if (!on || !t) return null;
  return { tag: planName(on), label: `${t.name}, on the ${planName(on)} plan, opens a plan offer` };
}
