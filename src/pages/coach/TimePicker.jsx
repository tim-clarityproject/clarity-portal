import { useEffect, useMemo, useState } from 'react';
import { FreeMonth } from '../../components/design';
import { monthOf, monthsWithTimes } from '../../components/design/freeMonths';
import { dayTitle, monthTitle } from '../../components/design/Blocks';
import { getLocalDateKey } from '../../lib/dateFormatter';
import { BOOKING } from '../../content/pageLines/coach';
import { clockWords, zoneLabel } from '../../lib/time/index.js';
import { EARLY_AND_LATE_LABEL, freeDays, sociableStarts, visitorDay } from '../../lib/coach/calendar';
import './booking.css';

// The day and time picker of every booking page a client or visitor uses (the public booking pages, the one-click
// booking link and My coaching's Book a session; cycle 6 moved it here from BookingPublic.jsx so My coaching shares it).

/**
 * The days with a free time and that day's times, in the visitor's own zone (polish 1, rule 17; the example's
 * booking page): the month as a plain grid, days with no free time faded, the chosen day outlined; under it the
 * day's name as a small grey label and its free times as answer boxes. `starts` is every free start the database gave.
 */
// everyTime (NEXT.md 8 Dec 19:24 §4, h4, Sydney's times): a client booking their own sessions (My coaching, a one-click
// booking link) sees every free time in their own zone, early and late ones shown like any other, as Calendly shows an
// invitee every free slot; nothing is held behind "Show early and late times". People outside keep that choice.
// current (B578, NEXT.md 11 Dec 05:22 answer 10): on a Move, the session's own start. Its box keeps its time and says
// "Current time" under it, as Calendly's reschedule marks the time being moved; picking it is no change (B544, B575).
export const CURRENT_TIME = 'Current time';
const minuteOf = (v) => { const t = v instanceof Date ? v.getTime() : new Date(v ?? NaN).getTime(); return Number.isFinite(t) ? Math.floor(t / 60000) : null; };
export function TimePicker({ starts, zone, minutes, chosen, onChoose, earlyLate = false, setEarlyLate = null, visitor = null, everyTime = false, current = null }) {
  const [dayKey, setDayKey] = useState(null);
  const [month, setMonth] = useState(null);
  const [mine, setMine] = useState(false);
  const [events, setEvents] = useState([]);
  const kept = useMemo(() => sociableStarts(starts, zone, minutes, everyTime || earlyLate), [starts, zone, minutes, everyTime, earlyLate]);
  const days = useMemo(() => freeDays(kept.shown, zone), [kept, zone]);
  const day = days.find((d) => d.day === dayKey) || days[0] || null;
  const free = useMemo(() => new Set(days.map((d) => d.day)), [days]);
  const months = useMemo(() => monthsWithTimes(free), [free]);
  const shownMonth = month || (day ? monthOf(day.day) : monthOf(getLocalDateKey()));
  const firstMonth = days.length ? monthOf(days[0].day) : shownMonth;
  const lastMonth = days.length ? monthOf(days[days.length - 1].day) : shownMonth;
  useEffect(() => {
    let live = true;
    if (!mine || !visitor || !day) { setEvents([]); return undefined; }
    visitor.eventsOn(day.day, zone).then((list) => { if (live) setEvents(list); }).catch(() => { if (live) setEvents([]); });
    return () => { live = false; };
  }, [mine, visitor, day?.day, zone]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (
    <button type="button" className="ds-link" aria-pressed={earlyLate} onClick={() => setEarlyLate(!earlyLate)}>{earlyLate ? 'Hide early and late times' : EARLY_AND_LATE_LABEL}</button>
  );
  // No free time at all (or only early and late ones): the month still shows as a grid with no day open, and the line
  // under it says why (Tim's walk of Stage A: the grid used to disappear).
  const noneLine = kept.hidden > 0 ? 'The free times are early or late where you are.' : 'There are no free times at the moment. Try again in a few days.';
  const currentMinute = current ? minuteOf(current) : null;
  const time = (s) => {
    const own = currentMinute !== null && minuteOf(s) === currentMinute;
    const clock = clockWords(s, zone);
    return (
      <button key={s.getTime()} type="button" role="radio" aria-checked={chosen?.getTime() === s.getTime()} className={`ds-answer ds-answer--box cc-book-time${own ? ' cc-book-time--current' : ''}`}
        aria-label={own ? `${clock}, ${CURRENT_TIME.toLowerCase()}` : undefined} data-current={own ? 'true' : undefined} onClick={() => onChoose(s)}>
        {own ? <><span className="cc-book-time-clock">{clock}</span><span className="cc-book-current" aria-hidden="true">{CURRENT_TIME}</span></> : clock}
      </button>
    );
  };
  const lay = mine && visitor && day ? visitorDay({ starts: day.starts, events, zone, minutes }) : null;
  const pct = (m) => `${((m - lay.fromMin) / (lay.toMin - lay.fromMin)) * 100}%`;
  // A month moved to (by its arrows or the month list) opens on its first free day, as Calendly does.
  const pickMonth = (next) => {
    setMonth(next);
    const first = days.find((d) => monthOf(d.day) === next);
    if (first) { setDayKey(first.day); onChoose(null); }
  };
  return (
    <>
      <FreeMonth
        month={shownMonth}
        onMonth={pickMonth}
        firstMonth={firstMonth}
        lastMonth={lastMonth}
        today={getLocalDateKey()}
        selected={day ? day.day : null}
        available={(k) => free.has(k)}
        monthHas={(m) => months.has(m)}
        onSelect={(k) => { setDayKey(k); onChoose(null); }}
        label={`${monthTitle(shownMonth)}. ${BOOKING.dayLabel}`}
      />
      {!day && <p className="cc-quiet cc-book-none" role="status">{noneLine}</p>}
      {day && <div className="ds-open-label cc-book-dayname">{dayTitle(day.day)}</div>}
      {day && !lay && <div className="ds-choices cc-book-times" role="radiogroup" aria-label={`Times on ${day.title}, ${zoneLabel(zone)}`}>{day.starts.map(time)}</div>}
      {lay && (
        <div className="cc-book-both" style={{ '--book-hours': lay.hours.length }}>
          <div className="cc-book-both-head"><span /><span>Free times</span><span>{visitor.label}</span></div>
          <div className="cc-book-both-body">
            <div className="cc-book-both-hours" aria-hidden="true">{lay.hours.map((h) => <span key={h}>{h}</span>)}</div>
            <div className="cc-book-both-col" role="radiogroup" aria-label={`Times on ${day.title}, ${zoneLabel(zone)}`}>
              {lay.free.map((f) => <div key={f.start.getTime()} className="cc-book-both-slot" style={{ top: pct(f.fromMin), height: `calc(${pct(f.toMin)} - ${pct(f.fromMin)})` }}>{time(f.start)}</div>)}
            </div>
            <div className="cc-book-both-col" role="list" aria-label={visitor.label}>
              {lay.busy.map((b) => <div key={`${b.title}:${b.fromMin}`} role="listitem" className="cc-book-both-busy" style={{ top: pct(b.fromMin), height: `calc(${pct(b.toMin)} - ${pct(b.fromMin)})` }}>{b.title}</div>)}
            </div>
          </div>
        </div>
      )}
      <div className="cc-acts cc-book-toggles">
        {visitor && day && <button type="button" className="ds-link" aria-pressed={mine} onClick={() => setMine(!mine)}>{mine ? 'Hide my calendar' : 'Show my calendar'}</button>}
        {!everyTime && setEarlyLate && (kept.hidden > 0 || earlyLate) && toggle}
      </div>
    </>
  );
}

