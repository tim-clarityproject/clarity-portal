import { useCallback, useEffect, useRef, useState } from 'react';

// FK7 (NEXT.md 9 Dec 18:22, slice 4 answer 6; cycle 29): the browser's Back (and a phone's swipe back) inside a form
// tool goes back one step and keeps every answer; it never leaves the tool part-way. From its second step on, the tool
// keeps one entry of its own on top of the page's entry in the browser's history, at the same address. Back takes that
// entry off, which this hook hears: the tool steps back one question and, while there's still a step before, puts its
// entry back. On the first step there is no entry of its own, so Back leaves the tool as before.
//
// One entry, never one per step: when the tool is done (Finish, ×), `leave()` takes its entry off before the page moves
// on, so the page's own `navigate(…, { replace: true })` replaces the tool's address exactly as before and Back from
// where it lands never reopens the tool. The entries carry only a mark, never an answer.
//
// The Health Check (stepHistory.js) and Give difficult feedback keep their own history; the Daily plan waits for the
// redesign (09:30's hold), so this is switched on per tool (GuidedTool's `browserBack`).

export const GUIDE_ENTRY = 'dsGuideStep';
export const GUIDE_BASE = 'dsGuideBase';

const state = () => (typeof window !== 'undefined' && window.history ? window.history.state || {} : {});

/**
 * @param {{ enabled: boolean, deep: boolean, onBack: () => void }} opts
 *   enabled: the tool is showing and takes the browser's Back
 *   deep:    there's a step to go back to (past the first step, or a question opened from the summary)
 *   onBack:  steps back one (the tool's own Back)
 * @returns {{ leave: (then: () => void) => void, sync: () => void }}
 */
export function useGuideBack({ enabled, deep, onBack }) {
  const onBackRef = useRef(onBack);
  const deepRef = useRef(deep);
  const enabledRef = useRef(enabled);
  const skip = useRef(0); // our own history.back()s, whose popstate isn't a person's Back
  const waiters = useRef([]);
  const [popped, setPopped] = useState(0); // a person's Back was taken: the entry goes back once the step has moved
  useEffect(() => {
    onBackRef.current = onBack;
    deepRef.current = deep;
    enabledRef.current = enabled;
  });

  // The tool's entry is there exactly while there's a step to go back to.
  const sync = useCallback(() => {
    if (typeof window === 'undefined' || !window.history?.pushState) return;
    const s = state();
    const want = enabledRef.current && deepRef.current;
    if (want && !s[GUIDE_ENTRY]) {
      try {
        window.history.replaceState({ ...s, [GUIDE_BASE]: true }, '');
        window.history.pushState({ ...s, [GUIDE_BASE]: undefined, [GUIDE_ENTRY]: true }, '');
      } catch { /* history can't take another entry: Back leaves, as before */ }
    } else if (!want && s[GUIDE_ENTRY] && skip.current === 0) {
      skip.current += 1;
      window.history.back();
    }
  }, []);

  useEffect(() => { sync(); }, [enabled, deep, popped, sync]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onPop = (e) => {
      if (skip.current > 0) {
        skip.current -= 1;
        const done = waiters.current;
        waiters.current = [];
        done.forEach((fn) => fn());
        return;
      }
      // Only a Back that lands on this tool's own page entry; Forward onto our entry, or Back off the page, is left alone.
      if (!enabledRef.current || !e.state?.[GUIDE_BASE] || e.state?.[GUIDE_ENTRY]) return;
      onBackRef.current?.();
      setPopped((n) => n + 1);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Before the tool is left (Finish or ×): its entry off, then `then()`, so the page's next move replaces the page's own
  // entry. With no entry of its own, `then()` runs at once (in the same moment, as before FK7).
  const leave = useCallback((then) => {
    if (typeof window === 'undefined' || !state()[GUIDE_ENTRY]) { then?.(); return; }
    let settled = false;
    const done = () => { if (!settled) { settled = true; then?.(); } };
    waiters.current.push(done);
    skip.current += 1;
    window.history.back();
    setTimeout(() => {
      // No popstate within the moment (a browser that doesn't send one): carry on all the same.
      if (!settled) { skip.current = Math.max(0, skip.current - 1); waiters.current = waiters.current.filter((f) => f !== done); done(); }
    }, 400);
  }, []);

  return { leave, sync };
}
