import { useEffect, useRef } from 'react';

// The browser's Back and Forward step within the Health Check (the lead's
// call, 30 Nov, following CLAUDE.md's Stage C rule for the agreement flows:
// "the browser's Back steps within"). Each screen it shows (a question, the
// results, the email and code screen…) is a history entry at the same
// address, so Back, Forward and a phone's swipe back move between them; the
// first screen's Back still leaves the page. The page says which screen it
// shows (`shown`, or null while it is between screens) and how to show one
// again (`apply`). Its own Back, when it goes to the screen before, steps
// back in history rather than adding an entry, so Back and Forward stay true.
//
// The entries carry only where the page was, never an answer. The panels'
// own entries (panelHistory.js) answer their popstate first and stop it.

const NS = 'hcStep';
const DEPTH = 'hcStepDepth';
const PANEL = 'dsPanelDepth';
const keyOf = (entry) => (entry ? JSON.stringify(entry) : '');

/**
 * @param {{ shown: object|null, apply: (entry: object) => void, replaceFirst?: boolean }} opts
 *   shown: the screen showing now, as plain data; null records nothing.
 *   apply: shows that screen again (Back or Forward landed on it).
 */
export function useStepHistory({ shown, apply }) {
  const applyRef = useRef(apply);
  const mem = useRef({ stack: [], skip: 0, applied: '' });
  const shownKey = keyOf(shown);
  const shownRef = useRef(shownKey);
  useEffect(() => {
    applyRef.current = apply;
    shownRef.current = shownKey;
  });

  // What shows is recorded: a new entry, or a step back when it is the entry before.
  useEffect(() => {
    if (!shown || typeof window === 'undefined' || !window.history?.pushState) return;
    const m = mem.current;
    const state = window.history.state || {};
    const here = state[NS];
    if (keyOf(here) === shownKey) { m.applied = ''; return; }
    // Shown because Back or Forward landed on it: nothing more to record.
    if (m.applied === shownKey) { m.applied = ''; return; }
    const depth = Number(state[DEPTH]) || 0;
    if (!here || !m.stack.length) {
      // The page's first screen (or the first after a reload, on the entry it reloaded on): this entry,
      // so the first screen's Back leaves the page.
      m.stack[depth] = shownKey;
      window.history.replaceState({ ...state, [NS]: shown, [DEPTH]: depth }, '');
      return;
    }
    if (depth > 0 && m.stack[depth - 1] === shownKey) {
      // The page's own Back to the screen before: the browser's Back, so Forward comes here again.
      m.skip += 1;
      window.history.back();
      return;
    }
    const { [PANEL]: _panel, ...rest } = state;
    m.stack[depth + 1] = shownKey;
    m.stack.length = depth + 2;
    try {
      window.history.pushState({ ...rest, [NS]: shown, [DEPTH]: depth + 1 }, '');
    } catch {
      // History can't take another entry: Back simply leaves, as before.
    }
  }, [shownKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onPop = (e) => {
      const entry = e.state?.[NS];
      if (!entry) return;
      const m = mem.current;
      const key = keyOf(entry);
      m.stack[Number(e.state?.[DEPTH]) || 0] = key;
      if (m.skip > 0) { m.skip -= 1; return; }
      if (key === shownRef.current) return;
      m.applied = key;
      applyRef.current?.(entry);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
}
