import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import FieldLabel from './FieldLabel';
import DisclosureArrow from './DisclosureArrow';
import { QUARTER_TIMES, UNREADABLE_TIME, clockText, cleanTime, handOnPress, leaveWith, nearestIn, nearestIndex, parseTyped, startIndex, takeIn, unreadableTime } from './clockTimes';
import { ErrorMessage } from './Status';
import { afterPress } from './afterPress';
import './timePick.css';

// The one time picker (doc item 4; BUILD-LIST T4, F1 to F6), Google Calendar's time box: the box shows the time on the
// 24-hour clock (formatClockTime, through clockText), and opens a list of times every 15 minutes, scrolled to the time
// chosen (or the next quarter hour from now). Typing moves the list and is taken as typed ("9", "930", "14:15",
// "2pm"; a time between quarters, 14:10, is kept as typed, as Google keeps it). Up and Down move, Enter takes,
// Escape puts back what was there, Tab or leaving the box takes what was typed. Every row is at least 44px; the box is
// the shared field, 56px (52 on a phone). The list sits in the page's flow under the box, as ZoneSearch's does, so a
// panel or a phone's screen never cuts it off. The rules are clockTimes.js's (tests/performance/time-pick.test.mjs).
//
// value: 'HH:MM' ('' for none; '09:30:00' as Postgres returns it is read too); onChange('HH:MM' or '').
// optional: the time can be left out: the list starts with "No time", and an emptied box takes it off.
// times: only these times are offered ('HH:MM' list; cycle 6, Book a call's free times, as Calendly offers only free
// slots): the list shows them alone, and a typed time not among them is taken as the nearest one listed at or after it,
// so a busy time can't be picked.
// inHours: of those `times`, the ones inside the coach's working hours (NEXT.md 8 Dec 14:22 §2, as Google Calendar shows
// working hours): they come first, and the rest follow under "Other times", greyed but still taken.
// pickOnly: picked from the list, never typed (B272's Time, cycle 26; NEXT.md 9 Dec 11:22: "a picker in 15-minute steps,
// like Length, never typed"): the box can't be typed into, no keyboard rises on a phone, and it carries the drop-down's
// chevron; Up, Down, Enter and Escape still move and take.
// current (B578, NEXT.md 11 Dec 05:22 answer 10): on a Move, the call's own start ('HH:MM'); its row says "Current time"
// after the time in small grey words, as Calendly's reschedule marks the time being moved.
export const CURRENT_TIME = 'Current time';
export const NO_TIME = 'No time';
export const OTHER_TIMES = 'Other times';

/** The nearest box that scrolls up and down, or the page's own scroller. */
function scrollerOf(el) {
  for (let n = el?.parentElement; n; n = n.parentElement) {
    const y = getComputedStyle(n).overflowY;
    if ((y === 'auto' || y === 'scroll') && n.scrollHeight > n.clientHeight) return n;
  }
  return document.scrollingElement || document.documentElement;
}

/**
 * Scrolls the list's scroller so the list's foot is in view and not under something drawn over it (a panel's foot, a
 * phone's action bar), never so far that the box above the list goes out of view at the top.
 */
export function showClear(listEl) {
  if (!listEl || typeof listEl.getBoundingClientRect !== 'function') return;
  const sc = scrollerOf(listEl);
  const page = sc === document.scrollingElement || sc === document.documentElement;
  const view = page ? { top: 0, bottom: window.innerHeight } : sc.getBoundingClientRect();
  const r = listEl.getBoundingClientRect();
  // What is drawn over the list's lower part, if anything: its top is where the list must end.
  let bottom = Math.min(view.bottom, window.innerHeight);
  const x = r.left + Math.min(16, r.width / 2);
  for (let y = Math.min(r.bottom, bottom) - 2; y > r.top; y -= 8) {
    const hit = document.elementFromPoint(x, y);
    if (!hit || listEl.contains(hit) || hit === listEl) break;
    bottom = Math.min(bottom, hit.getBoundingClientRect().top);
  }
  const need = r.bottom + 8 - bottom;
  if (need <= 0) return;
  const box = listEl.previousElementSibling?.getBoundingClientRect?.() || r;
  const room = box.top - view.top - 8;
  const by = Math.max(0, Math.min(need, room));
  if (by > 0) sc.scrollBy({ top: by, behavior: 'auto' });
}

export default function TimePick({
  label, value = '', onChange, optional = false, id, placeholder, className = '', disabled = false, describedBy, inputRef = null, times = null, inHours = null,
  pickOnly = false, current = null,
}) {
  const autoId = useId();
  const boxId = id || autoId;
  const listId = `${boxId}-list`;
  const chosen = cleanTime(value);
  const currentClean = current ? cleanTime(current) : null;
  const only = Array.isArray(times) ? times.map(cleanTime).filter(Boolean) : null;
  const hoursSet = only && Array.isArray(inHours) ? new Set(inHours.map(cleanTime).filter(Boolean)) : null;
  // B580: a typed time that isn't free is taken inside the working hours when one is free there (takeIn).
  const hoursList = hoursSet ? [...hoursSet] : null;
  const grouped = hoursSet && only.some((t) => hoursSet.has(t)) && only.some((t) => !hoursSet.has(t));
  const listed = grouped ? [...only.filter((t) => hoursSet.has(t)), ...only.filter((t) => !hoursSet.has(t))] : (only || QUARTER_TIMES);
  const rows = optional ? ['', ...listed] : listed;
  const offset = optional ? 1 : 0;
  const firstOther = grouped ? rows.findIndex((t) => t && !hoursSet.has(t)) : -1;
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(null); // null: showing the chosen time
  const [bad, setBad] = useState(false); // B306: words that aren't a time, said under the box, never taken as another time
  const [active, setActive] = useState(-1);
  const [jump, setJump] = useState(0); // asks the list to bring the active row to its top
  const input = useRef(null);
  const list = useRef(null);
  const taken = useRef(false); // a row was just taken: the blur that follows changes nothing

  // Whether a press is still on its way down while the list is open (B338): a blur it causes waits for its click. Once
  // that click has started (or the press is cancelled) the press has landed, so a blur during or after it closes at
  // once; otherwise a blur made inside a click handler would wait for the next click and close a list just reopened.
  const pressing = useRef(false);
  useEffect(() => {
    if (!open) return undefined;
    const down = () => { pressing.current = true; };
    const landed = () => { pressing.current = false; };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('mousedown', down, true);
    document.addEventListener('click', landed, true);
    document.addEventListener('pointercancel', landed, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('mousedown', down, true);
      document.removeEventListener('click', landed, true);
      document.removeEventListener('pointercancel', landed, true);
      pressing.current = false;
    };
  }, [open]);

  const nearest = (t) => (only ? nearestIn(only, t) : nearestIndex(t));
  const rowOf = (t) => {
    // B580: with working hours, the row lit is the one a typed time would be taken as (takeIn).
    if (only && hoursList) { const x = takeIn(only, t, hoursList); return x ? rows.indexOf(x) : -1; }
    const i = nearest(t); if (i < 0) return -1; return only ? rows.indexOf(only[i]) : i + offset;
  };
  const openList = () => {
    setOpen(true);
    setActive(chosen ? rowOf(chosen) : only ? (only.length ? offset : -1) : startIndex('') + offset);
    setJump((n) => n + 1);
  };
  const close = () => { setOpen(false); setTyped(null); setBad(false); };
  // B306: unreadable words stay in the box with the mistake line under it; nothing is taken.
  const refuse = () => { taken.current = false; setOpen(false); setBad(true); };
  const take = (t) => {
    taken.current = true;
    const next = only && t ? takeIn(only, t, hoursList) : cleanTime(t);
    if (next !== chosen) onChange?.(next);
    close();
  };

  // The active row at the list's top on opening and on typing (as Google scrolls its list), in view when moved by keys.
  useLayoutEffect(() => {
    const box = list.current;
    const el = box && active >= 0 ? box.querySelector(`#${CSS.escape(`${boxId}-o${active}`)}`) : null;
    if (el) box.scrollTop = Math.max(0, el.offsetTop - (optional && active > 0 ? el.offsetHeight : 0));
  }, [jump]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const box = list.current;
    const el = box && active >= 0 ? box.querySelector(`#${CSS.escape(`${boxId}-o${active}`)}`) : null;
    if (el && (el.offsetTop < box.scrollTop || el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight)) el.scrollIntoView({ block: 'nearest' });
  }, [active, boxId]);

  // The open list is brought into view, clear of anything pinned over it (C6-5, cycle 6: on a phone, the Starts list
  // opened from a session panel's time ran under the panel's Save foot). Scrolled just enough, as keepPlace does.
  useEffect(() => {
    if (!open) return undefined;
    const frame = requestAnimationFrame(() => showClear(list.current));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const placeholderWords = placeholder || (optional ? 'Add a time' : 'Pick a time');
  return (
    <div className={`ds-tp${pickOnly ? ' ds-tp--pick' : ''} ${className}`.trim()}>
      <FieldLabel label={label} htmlFor={boxId} />
      <div className="ds-tp-wrap">
      <input
        ref={(el) => { input.current = el; if (inputRef) inputRef.current = el; }}
        id={boxId}
        type="text"
        role="combobox"
        className="ds-field ds-tp-box"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="done"
        readOnly={pickOnly}
        inputMode={pickOnly ? 'none' : undefined}
        disabled={disabled}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-describedby={[describedBy, bad ? `${boxId}-bad` : null].filter(Boolean).join(' ') || undefined}
        aria-invalid={bad || undefined}
        aria-activedescendant={open && active >= 0 ? `${boxId}-o${active}` : undefined}
        placeholder={placeholderWords}
        value={typed ?? clockText(chosen)}
        data-time={chosen || ''}
        onFocus={(e) => { taken.current = false; if (!open) openList(); if (!pickOnly) e.currentTarget.select(); }}
        onClick={() => { if (!open) { taken.current = false; openList(); } }}
        onBlur={() => {
          const leave = () => { if (!pickOnly && !taken.current && unreadableTime(typed)) refuse(); else if (!taken.current && (open || typed != null)) take(leaveWith(typed, chosen, { optional })); else close(); };
          // B338 (cycle 29): left by a press elsewhere, the list closes only once that press has landed. Closed at once,
          // the page shrank under the pointer (the list's room gone, the scroll pulled back), so the press ended on
          // something else and the first tap on "Another day" only closed the list. Tab and other keys close it at once.
          // A row just taken blurs the box itself on its mousedown, and the row goes before any click: close at once. A
          // deferred close does nothing if the box has the focus again by then (opened again).
          // Cycle 32 (C31-SUITES, cal-breakit's "9"): only the closing waits. A readable time typed and left by pressing
          // Save is handed over now, before that press's click, so Save keeps "9" as 09:00 (as Google Calendar does)
          // rather than saving the time the box held before. Nothing moves on the page: the list stays open until then.
          if (open && pressing.current && !taken.current) {
            const next = handOnPress(typed, chosen, { optional, only, pickOnly, inHours: hoursList });
            if (next != null) { taken.current = true; onChange?.(next); }
            afterPress(() => { if (document.activeElement !== input.current) leave(); });
          } else leave();
        }}
        onChange={(e) => {
          if (pickOnly) return;
          const words = e.target.value;
          taken.current = false;
          setTyped(words);
          if (bad) setBad(false);
          if (!open) setOpen(true);
          const t = parseTyped(words);
          if (t) { setActive(rowOf(t)); setJump((n) => n + 1); }
          else if (!words.trim() && optional) { setActive(0); setJump((n) => n + 1); }
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            taken.current = false;
            if (!open) { openList(); return; }
            const next = Math.max(0, Math.min(rows.length - 1, (active < 0 ? 0 : active + (e.key === 'ArrowDown' ? 1 : -1))));
            setActive(next);
            setTyped(rows[next] ? clockText(rows[next]) : '');
          } else if (e.key === 'Enter') {
            if (!open && typed == null) return;
            e.preventDefault();
            // B306: words that can't be read as a time are refused with a line, never taken as the row reached so far.
            if (!pickOnly && unreadableTime(typed)) { refuse(); return; }
            // A time typed between quarters is kept as typed; otherwise the row the keys or the typing reached.
            const exact = typed != null ? parseTyped(typed) : null;
            if (exact && rowOf(exact) === active) take(exact);
            else if (active >= 0) take(rows[active]);
            else take(leaveWith(typed, chosen, { optional }));
          } else if (e.key === 'Escape') {
            if (!open && typed == null) return;
            e.preventDefault();
            e.stopPropagation();
            close();
          }
        }}
      />
      {pickOnly && <DisclosureArrow open={open} />}
      </div>
      {bad && <div id={`${boxId}-bad`}><ErrorMessage>{UNREADABLE_TIME}</ErrorMessage></div>}
      <div ref={list} className="ds-tp-list" id={listId} role="listbox" aria-label={label ? `Times for ${String(label).replace(/\?$/, '').toLowerCase()}` : 'Times'} hidden={!open}>
        {open && rows.map((t, i) => [
          i === firstOther && <div key="other-times" role="presentation" className="ds-tp-group ds-label">{OTHER_TIMES}</div>,
          <div
            key={t || 'none'}
            id={`${boxId}-o${i}`}
            role="option"
            aria-selected={i === active}
            data-value={t}
            className={`ds-tp-option${i === active ? ' ds-tp-option--on' : ''}${t && t === chosen ? ' ds-tp-option--chosen' : ''}${t ? '' : ' ds-tp-option--none'}${grouped && t && !hoursSet.has(t) ? ' ds-tp-option--other' : ''}`}
            // Taken before the box loses focus.
            onMouseDown={(e) => { e.preventDefault(); take(t); input.current?.blur(); }}
            onMouseMove={() => { if (i !== active) setActive(i); }}
          >
            {t ? clockText(t) : NO_TIME}
            {t && currentClean && t === currentClean && <span className="ds-tp-current">{CURRENT_TIME}</span>}
          </div>,
        ])}
      </div>
    </div>
  );
}
