import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ERROR_MESSAGE, ToastContext } from './toastContext';
import { POPUP_MS, TOAST_LONG_UNDO_MS, TOAST_MS, TOAST_UNDO_MS, prefersReducedMotion } from './timing';
import { useFocusModeOn } from './Frame';
import { placeToast } from './toastPlace';
import { arrive, nextUp } from './toastQueue';
import './design.css';

// Test hooks are in the build only when it is made for the local stand-in's suites (VITE_TEST_HOOKS=1): a constant, so
// the minifier drops the hook and its event name from every other build.
const TEST_HOOKS = import.meta.env.VITE_TEST_HOOKS === '1';
const TEST_TOAST_EVENT = TEST_HOOKS ? 'clarity-test-toast' : '';

// Toast (design reference: Feedback; decisions: "Motion and feedback",
// "Undo", "Errors"). One short line at the bottom of the screen:
//   toast.show('Added to this week.')   about 3 seconds, mint tick
//   toast.saved({ onUndo })              "Saved · Undo", about 5 seconds
//   toast.say('Up to 3 notes can be pinned. Unpin one first.')   about 3 seconds, no tick
//   toast.error()                        "That didn't save. Check your connection and try again."
// One at a time: a new toast replaces the one showing, except that a toast
// with Undo is never lost (B545, toastQueue.js): a newer one waits behind it,
// or an error shows first and the toast with Undo comes back after. The timer pauses
// while the pointer or keyboard focus is on the toast, so Undo can always
// be reached. Calm wording only: no red, no exclamation marks.
//
// Wrap the app (or a page) in <ToastProvider>, then call useToast()
// (toastContext.js).

function Tick() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
  );
}

// How long a closing panel takes to leave the page (its fade, --dur, and the page's scroll handed back), with room.
const PANEL_SETTLE_MS = 450;
const OPEN_PANELS = '.ds-modal--shown, .ds-qa--sheet';
// A panel still in the page: shown, or fading out after it closed (its .ds-dialog stays until the fade ends, and is
// drawn over the page until then).
const PANELS_HERE = '.ds-modal--shown, .ds-portal .ds-dialog, .ds-qa--sheet';
const panelsSaid = () => [OPEN_PANELS, PANELS_HERE].map((q) => document.querySelectorAll(q).length).join(',');

export function ToastProvider({ children }) {
  // phase: 'entering' (in the page, about to fade in), 'shown', 'leaving'.
  const [toast, setToast] = useState(null);
  const [phase, setPhase] = useState('leaving');
  const timer = useRef(null);
  const frame = useRef(null);
  const remaining = useRef(0);
  const startedAt = useRef(0);
  const nextId = useRef(1);
  // The toast on screen now, so a plain "Saved" can step aside for it.
  const current = useRef(null);
  const focusBefore = useRef(null);
  // B545: toasts waiting behind a toast with Undo (toastQueue.js).
  const waiting = useRef([]);
  // The latest "this toast has gone" (finish below), for the timer, which is set before finish exists.
  const finishRef = useRef(() => {});

  const clearTimer = () => {
    clearTimeout(timer.current);
    timer.current = null;
  };

  const hide = useCallback(() => finishRef.current(), []);

  const startTimer = useCallback((ms) => {
    clearTimer();
    remaining.current = ms;
    startedAt.current = Date.now();
    timer.current = setTimeout(() => finishRef.current(), ms);
  }, []);

  const open = useCallback((next, ms) => {
    cancelAnimationFrame(frame.current);
    const active = document.activeElement;
    focusBefore.current = next.before !== undefined ? next.before : (active && active !== document.body ? active : null);
    const shown = { ...next, id: nextId.current++ };
    current.current = shown;
    setToast(shown);
    setPhase('entering');
    // Shown on the next frame, so it fades and rises in.
    frame.current = requestAnimationFrame(() => setPhase('shown'));
    startTimer(ms);
  }, [startTimer]);

  // The toast on screen has gone (its time ended, Undo, Escape): the next one waiting shows, or nothing does.
  finishRef.current = () => {
    clearTimer();
    current.current = null;
    const { next, queue } = nextUp(waiting.current);
    waiting.current = queue;
    if (next) open(next, next.resumeMs ?? next.ms);
    else setPhase('leaving');
  };

  // Every toast arrives here (B545): shown at once, or waiting behind a toast with Undo, or (keepUndo) left out.
  const submit = useCallback((next, ms) => {
    const active = document.activeElement;
    const entry = { ...next, ms, before: active && active !== document.body ? active : null };
    const showing = current.current;
    const left = timer.current ? remaining.current - (Date.now() - startedAt.current) : remaining.current;
    const said = arrive({ showing, queue: waiting.current, left }, entry);
    waiting.current = said.queue;
    if (said.action === 'show') open(entry, ms);
  }, [open]);

  const api = useMemo(() => ({
    // { keepUndo: true }: a page's own "Saved" that follows a toast with
    // Undo for the same action (a tool's "Added to your backlog" when its
    // edit then saves) leaves that toast as it is: it says more, and its
    // Undo must stay. Only toasts still showing are kept.
    // { still: true } (B498): a toast that arrives on its own, not from the person's own action (a call reminder, an
    // alert): it never scrolls the page to make its room (toastPlace.js), so a page just opened stays at its top.
    show: (message, { keepUndo = false, still = false } = {}) => submit({ kind: 'done', message, still, keepUndo }, TOAST_MS),
    // A calm line with no tick (B283, cycle 27): what a press couldn't do, said plainly ("Up to 3 notes can be
    // pinned. Unpin one first."); never a success's tick, never an error's coral.
    say: (message) => submit({ kind: 'note', message }, TOAST_MS),
    // `action` (B230, cycle 25): one next step beside Undo, { label, onPress } ("Make her agreement" after Won).
    // `replaces` (B545): this toast's own Undo covers the toast with Undo showing (the Life balance review's "2 deleted"),
    // so it takes its place rather than waiting behind it.
    saved: ({ message = 'Saved', onUndo, long = false, action = null, replaces = false } = {}) => submit({ kind: 'undo', message, onUndo, action, replaces }, long ? TOAST_LONG_UNDO_MS : TOAST_UNDO_MS),
    error: (message = ERROR_MESSAGE) => submit({ kind: 'error', message }, TOAST_UNDO_MS),
    hide,
  }), [submit, hide]);

  useEffect(() => { if (phase === 'leaving') current.current = null; }, [phase]);

  // The lasting browser check (tests/design/toast-clear.mjs) raises a toast with a page's own words where that page
  // shows one, on the local stand-in only (127.0.0.1 or localhost). It is only in a build made with VITE_TEST_HOOKS=1
  // (the stand-in's builds, tests/suites/run-suites.mjs): every other build leaves it out, and the build's
  // check-test-hooks guard fails one that ships it (NEXT.md 8 Dec 14:22, h11).
  useEffect(() => {
    if (!TEST_HOOKS || !/^(127\.0\.0\.1|localhost)$/.test(window.location.hostname)) return undefined;
    const raise = (e) => api.saved({ message: String(e.detail?.message || 'Saved'), onUndo: e.detail?.undo ? () => {} : undefined });
    window.addEventListener(TEST_TOAST_EVENT, raise);
    return () => window.removeEventListener(TEST_TOAST_EVENT, raise);
  }, [api]);

  useEffect(() => () => {
    clearTimer();
    cancelAnimationFrame(frame.current);
  }, []);

  // When a panel or Quick add sheet last closed, so a toast arriving with it is placed again once it has gone.
  const panelClosedAt = useRef(-Infinity);
  useEffect(() => {
    if (typeof window.MutationObserver !== 'function') return undefined;
    let open = document.querySelectorAll(PANELS_HERE).length;
    const seen = new window.MutationObserver(() => {
      const now = document.querySelectorAll(PANELS_HERE).length;
      if (now < open) panelClosedAt.current = performance.now();
      open = now;
    });
    seen.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    return () => seen.disconnect();
  }, []);

  // Once leaving, the toast is removed after its fade (--dur), or at once
  // with reduced motion, so an invisible toast never sits over the page.
  useEffect(() => {
    if (phase !== 'leaving' || !toast) return undefined;
    const removal = setTimeout(() => setToast(null), prefersReducedMotion() ? 0 : POPUP_MS);
    return () => clearTimeout(removal);
  }, [phase, toast]);

  const restoreFocus = (back) => {
    if (back?.isConnected && !back.closest('[inert]')) {
      back.focus({ preventScroll: true });
      return;
    }
    // Otherwise into the open dialog, if there is one.
    const dialogs = document.querySelectorAll('.ds-modal--shown .ds-dialog');
    dialogs[dialogs.length - 1]?.focus({ preventScroll: true });
  };

  const pause = () => {
    if (!timer.current) return;
    remaining.current -= Date.now() - startedAt.current;
    clearTimer();
  };
  const resume = () => {
    if (timer.current || phase === 'leaving') return;
    startTimer(Math.max(remaining.current, 1000));
  };
  // The latest pause and resume, for the placing effect (B476's wait), which outlives the render that made it.
  const pauseRef = useRef(pause);
  const resumeRef = useRef(resume);
  pauseRef.current = pause;
  resumeRef.current = resume;

  // Undo runs once, even on a double tap.
  const undone = useRef(new Set());
  const undo = () => {
    if (!toast?.onUndo || undone.current.has(toast.id)) return;
    undone.current.add(toast.id);
    // Undo goes away with the toast; focus returns to where it was before
    // (read first: onUndo may show a new toast).
    const back = focusBefore.current;
    hide();
    toast.onUndo();
    restoreFocus(back);
  };

  const hasUndo = toast?.kind === 'undo' && toast.onUndo;
  // Stage D decision 6 (Tim, 30 Nov): inside a tool (focus mode) a phone shows the toast at the top of the screen, so it
  // never covers an answer or the foot (design.css, .ds-toast-region--top). Outside focus mode it stays at the foot.
  const focus = useFocusModeOn();

  // A toast never covers content or buttons (NEXT.md 8 Dec 04:25; toastPlace.js says where it goes and why). Placed
  // once as it arrives, before it fades in, and again if the window changes size; put back as it goes.
  const layerRef = useRef(null);
  const regionRef = useRef(null);
  const toastRef = useRef(null);
  const toastId = toast?.id;
  const stillRef = useRef(false);
  stillRef.current = Boolean(toast?.still);
  // B514: the toast on screen as this render sees it, so its going (none after it) gives the page's scroll back smoothly,
  // while one replaced by the next puts it back at once for the next toast to place from.
  const shownIdRef = useRef(null);
  shownIdRef.current = toastId ?? null;
  useLayoutEffect(() => {
    if (toastId == null) return undefined;
    let putBack = () => {};
    let waiting = false;
    const place = () => {
      putBack();
      try {
        putBack = placeToast({ region: regionRef.current, toast: toastRef.current, layer: layerRef.current, still: stillRef.current });
      } catch {
        putBack = () => {};
      }
      // B476: a toast waiting for a phone sheet to close (toastPlace's 'wait') holds its time, and has it all once shown.
      if (putBack.mode === 'wait' && !waiting) { waiting = true; pauseRef.current(); }
      else if (putBack.mode !== 'wait' && waiting) { waiting = false; resumeRef.current(); }
    };
    place();
    // A toast that arrives as a panel or a phone's Quick add sheet closes is placed while the panel is still fading out
    // over the page, or while the page is being handed back its scroll, so it is placed once more when that has settled
    // (cycle 7, h9, T6 walked by the real actions: Book the call's "Booked." sat over the calendar's days on a phone, and
    // Home's Quick add left "Daily plan" under the room kept for "Added to today and this week.").
    const sinceClose = performance.now() - panelClosedAt.current;
    const settled = sinceClose < PANEL_SETTLE_MS ? setTimeout(place, PANEL_SETTLE_MS - sinceClose) : 0;
    let resized = 0;
    const onResize = () => { clearTimeout(resized); resized = setTimeout(place, 150); };
    // Scrolling moves what lies under the toast: placed again once it stops (never while the page keeps room for it,
    // whose own scroll this would otherwise answer).
    const onScroll = () => { if (putBack.mode !== 'room') onResize(); };
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    // A panel opening or closing while the toast shows changes what lies under it (cycle 6, h12: "Sent" for the club's
    // share kept its strip over the next share's panel and its Send): placed again once the panel has risen.
    // A phone's Quick add sheet counts as a panel (cycle 7, h9, T6 walked by the real action: Home's Quick add closes its
    // sheet just after "Added to today and this week." arrives, and the strip placed while the sheet was up hid the
    // Daily plan row the sheet had covered).
    // Also once a closed panel's fade has ended and it has left the page (cycle 7, h9: "Booked." was placed while Book a
    // call was fading out over the calendar, so nothing seemed to be under it).
    const panels = panelsSaid;
    let shown = panels();
    let risen = 0;
    // B131 (NEXT.md 9 Dec 17:22): the page's own content arriving under a toast already placed (a page still loading
    // when the toast came: "Sam Carter settled invoice …" sat over Harbour Rowing's Details at 1280) places it again
    // once the page has drawn. Never while the page keeps room for it (that room is itself a change to the page).
    let drawn = 0;
    const layer = layerRef.current;
    const watch = typeof window.MutationObserver === 'function' ? new window.MutationObserver((changes) => {
      const now = panels();
      if (now !== shown) {
        shown = now;
        clearTimeout(risen);
        risen = setTimeout(place, 320);
        return;
      }
      if (putBack.mode === 'room' || putBack.mode === 'held') return;
      if (!changes.some((c) => c.type === 'childList' && !(layer && layer.contains(c.target)))) return;
      clearTimeout(drawn);
      drawn = setTimeout(place, 200);
    }) : null;
    watch?.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    return () => { clearTimeout(settled); clearTimeout(resized); clearTimeout(risen); clearTimeout(drawn); watch?.disconnect(); window.removeEventListener('resize', onResize); window.removeEventListener('scroll', onScroll, { capture: true }); putBack(shownIdRef.current == null); };
  }, [toastId, focus]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <div className="ui-root ds-portal" ref={layerRef}>
          <div ref={regionRef} className={`ds-toast-region${focus ? ' ds-toast-region--top' : ''}`} role="status" aria-live="polite" aria-atomic="true">
            {toast && (
              <div
                key={toast.id}
                ref={toastRef}
                className={`ds-toast${phase === 'shown' ? ' ds-toast--shown' : ''}`}
                // A mouse pointer resting on the toast holds it; a finger's tap never does (B545: a phone's tapped Undo leaves a
                // compatibility "hover" where the next waiting toast appears, which held it until the next tap elsewhere).
                onPointerEnter={(e) => { if (e.pointerType === 'mouse') pause(); }}
                onPointerLeave={(e) => { if (e.pointerType === 'mouse') resume(); }}
                onFocus={pause}
                onBlur={resume}
                onKeyDown={(e) => {
                  if (e.key !== 'Escape') return;
                  e.stopPropagation();
                  const back = focusBefore.current;
                  hide();
                  restoreFocus(back);
                }}
              >
                {toast.kind !== 'error' && toast.kind !== 'note' && <Tick />}
                <span className="ds-toast-text">{toast.message}</span>
                {toast?.action?.label && typeof toast.action.onPress === 'function' && (
                  <button type="button" className="ds-toast-undo" onClick={() => { const go = toast.action.onPress; hide(); go(); }}>{toast.action.label}</button>
                )}
                {hasUndo && (
                  <button type="button" className="ds-toast-undo" onClick={undo}>Undo</button>
                )}
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}
