import { useEffect } from 'react';

/**
 * B371 (cycle 31; NEXT.md 9 Dec 23:22, J3): a button pressed too early never seems to do nothing. The line saying what's
 * missing is brought into view, and the keyboard put in the box it's about, as Stripe's invoice editor scrolls to the
 * first missing box and focuses it, and as the Health Check's `onRefused` does. One helper for every coach sheet (New
 * invoice, Edit the draft, Record an outgoing, Add client, Book a call, an organisation's New invoice); B172's
 * `bringProblemIntoView` in ClientPanels.jsx is this one.
 *
 * The line is the first `.cc-problem[role="alert"]` in the open panel that has one (the topmost), else on the page. A line
 * under its own box (its wrapper holds that box, not the whole form) focuses that box; a general line (straight in the
 * panel's body) is only brought into view. The keyboard is never taken from a box someone is typing in.
 */
const LINE = '.cc-problem[role="alert"]';
const BOX = 'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), [role="combobox"], button[aria-haspopup], [role="radio"][aria-checked="true"], [role="radio"]';

export function refusalLine(root = typeof document === 'undefined' ? null : document) {
  if (!root) return null;
  const dialogs = [...root.querySelectorAll('.ds-dialog')].filter((d) => d.querySelector(LINE));
  const scope = dialogs.at(-1) || root;
  return scope.querySelector(LINE);
}

/** The box a refusal line is about: the first control in its own wrapper, or null for a general line. */
export function refusalBox(line) {
  const wrap = line?.parentElement;
  if (!wrap || wrap.matches('.ds-dialog') || wrap.querySelector('.cc-field')) return null;
  // Its own wrapper's box, else the field round it, else (a line set just under a row of boxes) the row just above it.
  return wrap.querySelector(BOX) || line.closest('.cc-field')?.querySelector(BOX) || wrap.previousElementSibling?.querySelector?.(BOX) || null;
}

export function bringRefusalIntoView(scope = null) {
  if (typeof document === 'undefined') return null;
  const line = scope ? document.querySelector(`${scope} ${LINE}`) || document.querySelector(`${scope} .cc-problem`) : refusalLine();
  if (!line) return null;
  line.scrollIntoView?.({ block: 'center', behavior: 'auto' });
  const box = refusalBox(line);
  const active = document.activeElement;
  const typing = active && active !== box && active.matches?.('input:not([type="checkbox"]):not([type="radio"]), textarea, [contenteditable="true"]');
  if (box && !typing) box.focus?.({ preventScroll: true });
  return line;
}

/** Brings the refusal into view each time a new one is set (`problem` truthy), once it's drawn. */
export function useRefusalInView(problem, scope = null) {
  useEffect(() => {
    if (!problem || typeof requestAnimationFrame === 'undefined') return undefined;
    let second = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => bringRefusalIntoView(scope)); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, [problem, scope]);
}
