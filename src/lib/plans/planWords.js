// What each plan is for, in the value it gives the person (follow-ups 11b and 11c; Tim, 4 Dec, 11:47): the one place
// these words live. Your plan's cards, the plan pop-up, Home's plan card and the plan emails all read them from here;
// none of them lists tools by name. The Terms keep their own plain, factual description of what each plan includes
// (src/content/legal.js), as legal text should. Checked by tests/performance/plan-value-words.test.mjs, which fails a
// plan description that names a tool anywhere outside the Terms.

export const PLAN_VALUE = Object.freeze({
  // Basic's line, rewritten in the same value style (it listed the daily plan, the daily review and Breathe).
  free: 'Start each day with clarity and end it with perspective. Simple daily planning, reflection and ways to reset, free for as long as you like.',
  individual: 'Perform at your best, week after week. Set your direction, turn it into a plan you actually follow, and see what’s really working. Every tool for your own performance.',
  executive: 'Lead with more clarity and less friction. Run meetings that end in decisions, handle hard conversations well, and keep your team pulling in the same direction. Everything in Pro is included.',
});

/** A plan's value line by its stored level ('free', 'individual', 'executive'); Basic's for anything else. */
export function valueLine(level) {
  const key = String(level || '').trim().toLowerCase();
  return PLAN_VALUE[key] || PLAN_VALUE.free;
}

/** After paying (follow-up 11e): "You’re on Pro. Everything in it is open now." */
export const paidLine = (name) => `You’re on ${name}. Everything in it is open now.`;
export const PAID_WAITING = 'Your payment is going through. This page updates in a moment.';
export const PAID_SLOW = 'It’s taking longer than usual. We’ll email you when your plan starts.';
export const GO_HOME = 'Go to Home';

/**
 * The confirmation's button for the tool someone started from: "Open the meeting planner" (a tool's name is lower case
 * inside a sentence, the 27 Nov capitals rule), or the name itself where it starts with a verb ("Get unstuck now").
 */
export function openToolWords(name) {
  const n = String(name || '').trim();
  if (!n) return GO_HOME;
  if (/^(Get|Give|Prepare|Plan|Review|Start|Run|Make|Build)\b/.test(n)) return `${n} now`;
  const KEEPS = /^(Health Check|Strategic Alignment|Individual Performance|Performance Sprint|Breathe)/;
  return `Open the ${KEEPS.test(n) ? n : n[0].toLowerCase() + n.slice(1)}`;
}
