import { TOOLS } from '../navigation';
import { GATING_ON, LEVELS, isLocked } from '../levels';

// Which plan has which tool (paid-plans-and-legal.md, Part 1), for the pages only (navigation.js is the app's, so this
// stays out of src/lib/levels.js, which the server shares).
// The plans' own lines say it: Free has the daily plan, the daily review, the confidence bank, and Breathe and Reset
// (the whole Reset hub: Breathe, Sleep wind down, Pressure plan, Emotional wash and the Journal); Executive adds the
// tools for leading others (Interpersonal and Strategic: the Meeting planner, Give difficult feedback, Prepare for a
// difficult conversation, the Team performance check and the Health Check); Individual has everything else.
export const FREE_TOOLS = Object.freeze(['pmd', 'rmd', 'breathe', 'wind', 'pp', 'wash', 'journal']);
export const EXECUTIVE_TOOLS = Object.freeze(['meet', 'fb', 'prep', 'team', 'hc']);

/** The plans that have a tool (by its key in TOOLS). */
export function levelsFor(key) {
  if (!TOOLS[key]) return [...LEVELS];
  if (FREE_TOOLS.includes(key)) return [...LEVELS];
  if (EXECUTIVE_TOOLS.includes(key)) return ['executive'];
  return ['individual', 'executive'];
}

/** The tool an address belongs to (its own routes and anything under them), or null. */
export function toolForPath(pathname) {
  // React Router matches addresses whatever their case, and decoded (the break-it tester: /DASHBOARD, /dash%62oard).
  let raw = String(pathname || '');
  try { raw = decodeURIComponent(raw); } catch { /* a malformed escape stays as it came */ }
  const path = raw.toLowerCase().replace(/\/+$/, '') || '/';
  let best = null;
  let bestLen = -1;
  for (const [key, t] of Object.entries(TOOLS)) {
    for (const r of t.routes || []) {
      if ((path === r || path.startsWith(`${r}/`)) && r.length > bestLen) { best = key; bestLen = r.length; }
    }
  }
  return best;
}

/** The tool locked at this address for someone, or null (never while their level isn't known, never with gating off). */
export function lockedAt(pathname, lv, gating = GATING_ON) {
  if (!gating || !lv?.known) return null;
  const key = toolForPath(pathname);
  return key && isLocked(levelsFor(key), lv.level, gating) ? key : null;
}
