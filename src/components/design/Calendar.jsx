import { useEffect, useId, useRef, useState } from 'react';
import DisclosureArrow from './DisclosureArrow';
import FieldLabel from './FieldLabel';
import Popover from './Popover';
import { addDays, dayLabel, fromKey, fullDateLabel, MONTH_NAMES, todayKey, toKey } from './dates';
import Chevron from './Chevron';
import './design.css';

// The branded calendar (decisions: "The 'By' date is picked from a
// calendar"; M6 "Another day" on When does it start? and By when? on an
// objective). A panel with the question as its title, the month with
// previous and next, today marked, past days greyed out and the chosen
// day filled. On a laptop it opens beside the field like the drop-down;
// on a phone it slides up from the bottom (Popover.jsx). Weeks start on
// Monday.
//
// Keyboard (as a date grid): arrows move a day or a week, Home and End
// go to the start or end of the week, Page Up and Page Down change the
// month (with Shift, the year), Enter or Space picks the day, Escape
// closes; focus goes back to the field.

const WEEKDAYS = [['Mo', 'Monday'], ['Tu', 'Tuesday'], ['We', 'Wednesday'], ['Th', 'Thursday'],
  ['Fr', 'Friday'], ['Sa', 'Saturday'], ['Su', 'Sunday']];

// Previous and next month: the one chevron, turned (Tim, 26 Oct).
const CHEVRON_LEFT = <Chevron direction="left" size="sm" />;
const CHEVRON_RIGHT = <Chevron direction="right" size="sm" />;

function monthStart(key) {
  const d = fromKey(key);
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function addMonths(key, n) {
  const d = fromKey(key);
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d.getDate(), last));
  return toKey(target);
}

// Monday-first weeks for the month that holds `key`.
function weeksOf(key) {
  const first = monthStart(key);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = [...Array(lead).fill(null)];
  for (let d = 1; d <= days; d += 1) cells.push(toKey(new Date(first.getFullYear(), first.getMonth(), d)));
  // Always six weeks, so the panel never changes height between months
  // and the arrows stay under the thumb.
  while (cells.length < 42) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// min and max ('YYYY-MM-DD', optional): days outside them are greyed out.
// `jump` (cycle 6; NEXT.md 8 Dec 08:35 answer 4): the month's title is a button that opens the months of its year (with
// the year's own arrows), so any month is one tap away, as Google Calendar's and iOS's pickers do; picking one shows it.
// `openOn`: with no day chosen yet, the day (and so the month) it opens on, as Google Flights opens a return on the
// outbound's month (B235, cycle 25); today otherwise.
export function CalendarGrid({ value, min, max, onPick, focusRef, jump = false, openOn = null }) {
  const today = todayKey();
  const clamp = (key) => {
    if (key < min) return min;
    if (max && key > max) return max;
    return key;
  };
  const outside = (key) => key < min || Boolean(max && key > max);
  const startAt = value && !outside(value) ? value : openOn && !outside(openOn) ? openOn : clamp(today);
  const [focusKey, setFocusKey] = useState(startAt);
  const moved = useRef(false);
  const gridRef = useRef(null);
  const titleId = useId();

  const view = monthStart(focusKey);
  const viewKey = toKey(view);
  const atMin = toKey(monthStart(min)) >= viewKey;
  const atMax = Boolean(max) && toKey(monthStart(max)) <= viewKey;
  const weeks = weeksOf(viewKey);

  // On opening, the focused day is in sight even when a short window cuts
  // the calendar down (only the calendar scrolls).
  useEffect(() => {
    // After the calendar has been placed beside its field.
    const frame = requestAnimationFrame(() => {
      const day = gridRef.current?.querySelector(`[data-key="${focusKey}"]`);
      const scroller = day?.closest('.ds-pop, .ds-sheet-body');
      if (!day || !scroller) return;
      const view = scroller.getBoundingClientRect();
      const box = day.getBoundingClientRect();
      if (box.bottom > view.bottom) scroller.scrollTop += box.bottom - view.bottom;
      else if (box.top < view.top) scroller.scrollTop -= view.top - box.top;
    });
    return () => cancelAnimationFrame(frame);
    // Once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // After a keyboard move, focus follows (into another month if needed).
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    gridRef.current?.querySelector(`[data-key="${focusKey}"]`)?.focus();
  }, [focusKey]);

  const moveTo = (key) => {
    const next = clamp(key);
    moved.current = true;
    setFocusKey(next);
  };

  const onKey = (e) => {
    const d = fromKey(focusKey);
    const weekday = (d.getDay() + 6) % 7;
    const map = {
      ArrowLeft: () => addDays(focusKey, -1),
      ArrowRight: () => addDays(focusKey, 1),
      ArrowUp: () => addDays(focusKey, -7),
      ArrowDown: () => addDays(focusKey, 7),
      Home: () => addDays(focusKey, -weekday),
      End: () => addDays(focusKey, 6 - weekday),
      PageUp: () => addMonths(focusKey, e.shiftKey ? -12 : -1),
      PageDown: () => addMonths(focusKey, e.shiftKey ? 12 : 1),
    };
    if (map[e.key]) {
      e.preventDefault();
      moveTo(map[e.key]());
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!outside(focusKey)) onPick(focusKey);
    }
  };

  const changeMonth = (n) => {
    const next = addMonths(focusKey, n);
    setFocusKey(clamp(next));
  };

  const [months, setMonths] = useState(null); // the year whose months are shown, or null for the days
  if (jump && months != null) {
    const minMonth = toKey(monthStart(min));
    const maxMonth = max ? toKey(monthStart(max)) : null;
    const minYear = Number(min.slice(0, 4));
    const maxYear = max ? Number(max.slice(0, 4)) : null;
    return (
      <div className="ds-cal ds-cal--months">
        <div className="ds-cal-month">
          <button type="button" className="ds-cal-nav" aria-label="Previous year" disabled={months <= minYear} onClick={() => setMonths(months - 1)}>
            {CHEVRON_LEFT}
          </button>
          <span id={titleId} aria-live="polite">{months}</span>
          <button type="button" className="ds-cal-nav" aria-label="Next year" disabled={maxYear != null && months >= maxYear} onClick={() => setMonths(months + 1)}>
            {CHEVRON_RIGHT}
          </button>
        </div>
        <div className="ds-cal-month-grid" role="group" aria-labelledby={titleId}>
          {MONTH_NAMES.map((name, i) => {
            const key = `${months}-${String(i + 1).padStart(2, '0')}-01`;
            const off = key < minMonth || Boolean(maxMonth && key > maxMonth);
            const shown = key === viewKey;
            return (
              <button
                key={name}
                type="button"
                className={`ds-cal-month-pick${shown ? ' ds-cal-month-pick--shown' : ''}`}
                aria-label={`${name} ${months}`}
                aria-pressed={shown}
                disabled={off}
                onClick={() => { setFocusKey(clamp(key)); setMonths(null); }}
              >
                {name.slice(0, 3)}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="ds-cal">
      <div className="ds-cal-month">
        <button type="button" className="ds-cal-nav" aria-label="Previous month" disabled={atMin} onClick={() => changeMonth(-1)}>
          {CHEVRON_LEFT}
        </button>
        {jump ? (
          <button type="button" id={titleId} className="ds-cal-title-jump" aria-label={`${MONTH_NAMES[view.getMonth()]} ${view.getFullYear()}, choose a month`} onClick={() => setMonths(view.getFullYear())}>
            {`${MONTH_NAMES[view.getMonth()]} ${view.getFullYear()}`}
          </button>
        ) : <span id={titleId} aria-live="polite">{`${MONTH_NAMES[view.getMonth()]} ${view.getFullYear()}`}</span>}
        <button type="button" className="ds-cal-nav" aria-label="Next month" disabled={atMax} onClick={() => changeMonth(1)}>
          {CHEVRON_RIGHT}
        </button>
      </div>
      <table ref={gridRef} className="ds-cal-grid" role="grid" aria-labelledby={titleId} onKeyDown={onKey}>
        <thead>
          <tr>
            {WEEKDAYS.map(([short, long]) => <th key={short} scope="col" abbr={long}>{short}</th>)}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week.find(Boolean) || `week-${weeks.indexOf(week)}`}>
              {week.map((key, i) => (
                <td key={key || `blank-${i}`} role="gridcell">
                  {key && (
                    <button
                      type="button"
                      data-key={key}
                      ref={key === focusKey ? focusRef : undefined}
                      className={`ds-cal-day${key === today ? ' ds-cal-day--today' : ''}`}
                      tabIndex={key === focusKey ? 0 : -1}
                      aria-pressed={key === value}
                      aria-disabled={outside(key) || undefined}
                      aria-label={`${fullDateLabel(key)}${key === today ? ', today' : ''}`}
                      onClick={() => { if (!outside(key)) onPick(key); }}
                      onFocus={() => { if (key !== focusKey) setFocusKey(key); }}
                    >
                      {fromKey(key).getDate()}
                    </button>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// The calendar on its own, opened from any control (anchorRef), e.g. the
// "Another day" row.
// refusable: onChange returns false when it refuses the day (the Health Check's exact finish date), and the
// calendar then stays open on it; otherwise picking a day always closes it.
export function CalendarPopover({ open, onClose, anchorRef, title, value, onChange, min = todayKey(), max, refusable = false, openOn = null }) {
  const focusRef = useRef(null);
  return (
    <Popover
      open={open}
      onClose={onClose}
      anchorRef={anchorRef}
      title={title}
      variant="panel"
      width="css"
      initialFocusRef={focusRef}
    >
      <CalendarGrid value={value} min={min} max={max} openOn={openOn} focusRef={focusRef} onPick={(key) => { if (onChange(key) === false && refusable) return; onClose(); }} />
    </Popover>
  );
}

// A date field: the box shows the date as "Mon 26 Oct" (or "Pick a
// date"), and opens the calendar with the question as its title.
// format: how the chosen date reads in the box, e.g. "31 Dec 2027" for an
// Outcome Objective's date (M6).
// clearLabel: a date that may be left out ("Renews on, if it does"): once one is chosen, a quiet link under the box
// with these words ("No renewal date") takes it off, onChange('') (B77, cycle 5).
export default function DatePicker({ label, who, coachName, value, onChange, min, max, placeholder = 'Pick a date', format = dayLabel, clearLabel = null, openOn = null }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  const labelId = useId();
  const valueId = useId();
  return (
    <div className="ds-choice">
      <FieldLabel label={label} id={labelId} who={who} coachName={coachName} />
      <button
        ref={boxRef}
        type="button"
        className={`ds-dd ds-date${value ? '' : ' ds-dd--empty'}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={`${labelId} ${valueId}`}
        onClick={() => setOpen((v) => !v)}
      >
        <span id={valueId} className="ds-dd-value">{value ? format(value) : placeholder}</span>
        <DisclosureArrow open={open} />
      </button>
      <CalendarPopover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={boxRef}
        title={label}
        value={value}
        onChange={onChange}
        min={min}
        max={max}
        openOn={openOn}
      />
      {clearLabel && value && (
        <button type="button" className="ds-link ds-date-clear" onClick={() => { onChange(''); boxRef.current?.focus(); }}>{clearLabel}</button>
      )}
    </div>
  );
}
