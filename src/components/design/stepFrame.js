// The step frame's rules, shared by ToolFrame, GuidedTool, StepFrame and the stepped panels (NEXT.md 8 Dec 00:00,
// item 3, and 00:35, answer 6). Plain functions, so tests/performance/tool-frame.test.mjs holds them.
//
// No "Step 6 of 11": the progress line shows how far along. It only ever moves forward, and is full on the last step
// whichever questions showed. Back is the chevron at the top left beside the tool's name (rule 29o), never a link at
// the foot. Next and Skip never sit together on a step that can be left empty: Next simply moves on there, and Skip
// shows only where Next would be blocked or isn't there.

/**
 * The progress line's width (0 to 100). Step 1 shows a short filled start (a third of one step's share; the 8% floor
 * went in cycle 8, C7-T14), the last step is full, and a draw never shows less than the one
 * before on the same step or a later one, even when the steps ahead grew (answers that add questions): only Back
 * shows an earlier step's own share. `prev` is { step, width } from the last draw, or null.
 */
export function progressWidth({ step, steps, last = false, prev = null }) {
  const n = Math.max(1, steps);
  // A third of one step's share, with no 8% floor (C7-T14, NEXT.md 8 Dec 17:22 §3.9): every screen moves the line on.
  const start = 100 / n / 3;
  // From the start's share to full, in even steps.
  const raw = last || (n > 1 && step >= n) ? 100 : n > 1 ? start + ((Math.max(1, step) - 1) / (n - 1)) * (100 - start) : start;
  if (prev && step >= prev.step && raw < prev.width) return prev.width;
  return Math.min(100, raw);
}

/**
 * A tool with uneven parts (GuidedTool's progress 'percent': the First check-in, the Monthly review): the step's own
 * percent, from a third of one step's share, full on the last step. No 8% floor (C7-T14), so each screen moves it on.
 */
export function percentWidth({ percent, steps, last = false }) {
  if (last) return 100;
  return Math.min(100, Math.max(100 / Math.max(1, steps) / 3, Number(percent) || 0));
}

/** The words a screen reader hears for the progress line: how far along, never a step count. */
export const progressWords = (width) => `${Math.round(width)}% done`;

/**
 * Whether a step shows its quiet skip, and why (the foot's data-skip, read by the design check's tool-frame).
 *   hasNext: the step has Next (a one-tap answer has none);
 *   blocked: Next is there but won't move on yet (the step's check still has something to say);
 *   leaves:  the quiet word does another job (the First check-in's "Do this later" leaves the tool);
 *   allowed: the step may be skipped at all (never a required step, such as the commit question).
 * Returns { show, why }: why is 'no-next', 'leave' or 'blocked'.
 */
export function stepSkip({ hasNext = true, blocked = false, leaves = false, allowed = true }) {
  if (!allowed) return { show: false, why: null };
  if (!hasNext) return { show: true, why: 'no-next' };
  if (leaves) return { show: true, why: 'leave' };
  if (blocked) return { show: true, why: 'blocked' };
  return { show: false, why: null };
}

/**
 * The top row's tool name (B75, cycle 5), one form at a time: the whole name ('full') while it fits on one line, else
 * the tool's short name ('short') where it has one and it fits, else the name over two lines ('wrap'). Never cut with
 * "…". `form` is the form just measured and `fits` whether it fitted; returns the form to draw next.
 */
export function toolNameForm({ form = 'full', fits, hasShort = false }) {
  if (fits) return form;
  if (form === 'full' && hasShort) return 'short';
  return 'wrap';
}

/**
 * Where the progress line stands after a move (B312, cycle 28): `prev` { at, shown } is the last step drawn and its
 * percent (null before the first draw), `i` the step now and `n` how many steps there are now. A forward move shares
 * what is left of the line among the steps still to come, so steps that appear part-way (the Monthly review's travel
 * follow-ups) never hold it still, and the last step is 100. With no steps added it is exactly i / (n - 1). A move
 * back, or the first draw, shows the step's own place. Staying on a step keeps its place whatever the steps do.
 */
export function lineForward(prev, i, n) {
  const last = Math.max(0, n - 1);
  const own = last > 0 ? Math.min(100, (i / last) * 100) : 100;
  if (!prev || i < prev.at) return { at: i, shown: own };
  if (i === prev.at) return prev;
  if (i >= last) return { at: i, shown: 100 };
  const shown = prev.shown + ((100 - prev.shown) * (i - prev.at)) / Math.max(1, last - prev.at);
  return { at: i, shown: Math.min(100, shown) };
}
