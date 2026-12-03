import { useEffect, useRef } from 'react';

// Typed answers waiting for their short pause are sent at once when the person leaves the box or the screen (Tim,
// 3 Dec, Part 4: a way of being typed in the Daily review reached the database late, so a second device opened
// without it). The pages' own pause stays; this only stops the wait short:
//   - a text box losing focus (a box, a text area, anything editable),
//   - the page being hidden (another app, another tab, the phone locked),
//   - the tool closing (the page's own clean-up already sends on unmount; pagehide keeps it on the device).
// `send` is the page's own: it sends only what waits, and is safe to call when nothing does.

/** True for a part a person types into. */
export function isTypingPart(el) {
  if (!el || typeof el !== 'object') return false;
  if (el.isContentEditable) return true;
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag !== 'INPUT') return false;
  const type = String(el.type || 'text').toLowerCase();
  return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image', 'hidden'].includes(type);
}

/** What should send now, for one event: 'blur' for a typing part losing focus, 'hidden' for the page hidden, else null. */
export function sendWaitingFor(event, doc = globalThis.document) {
  if (!event) return null;
  if (event.type === 'focusout') return isTypingPart(event.target) ? 'blur' : null;
  if (event.type === 'visibilitychange') return doc?.visibilityState === 'hidden' ? 'hidden' : null;
  return null;
}

/** Calls `send` when a typing part loses focus or the page is hidden, for the page's life. */
export function useSendWaiting(send) {
  const latest = useRef(send);
  latest.current = send;
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const on = (event) => { if (sendWaitingFor(event, document)) { try { latest.current?.(); } catch { /* the pause still sends it */ } } };
    document.addEventListener('focusout', on, true);
    document.addEventListener('visibilitychange', on);
    return () => {
      document.removeEventListener('focusout', on, true);
      document.removeEventListener('visibilitychange', on);
    };
  }, []);
}
