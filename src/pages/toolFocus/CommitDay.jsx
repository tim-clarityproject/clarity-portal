import { useRef, useState } from 'react';
import { CalendarPopover, Choice, TimePick, dayLabel } from '../../components/design';
import { COMMIT_DAY_LABEL, commitDayOptions } from '../../lib/performance/commitQuestions';
import { getAppDay } from '../../lib/time';
import './draft6.css';

// The one commit-day control (B234's shape; NEXT.md 9 Dec 17:22, sweep slice 3 answer 8): "Which day?" as answers to
// tap, Today, Tomorrow and Next Monday, with "Another day" opening the month picker (a day picked there joins them as
// its own answer), and the optional Time picker under them. Every commit's when uses it: the Monthly review's first
// step (CommitTodo), the Draft 6 tools' commits (BoxAndWhen: the Meeting planner, Pre-mortem, Pressure plan, Prepare
// and the After-action review) and the Team check's first step.
// Cycle 29: Give difficult feedback, the Time audit, Get unstuck, the peak review and the inside Health Check too, and
// every commit takes the optional Time (B323). `pickOnly` keeps the Time audit's Time picked, never typed (B272).
export default function CommitDay({ date, onDate, time, onTime, label = COMMIT_DAY_LABEL, timeLabel = 'Time', timeOptional = true, today = null, pickOnly = false }) {
  // The app's day (time-zones rule 13: 04:00 to 03:59), as the to-do it files is dated (localToday) and Home reads it:
  // at 02:50 "Today" is still the evening's day, never the calendar's next one (cycle 32, found walking B300).
  const from = today || getAppDay();
  return (
    <>
      <DayAnswers days={commitDayOptions(from)} anotherDay label={label} value={date || ''} onChange={onDate} />
      {onTime && <TimePick label={timeLabel} optional={timeOptional} pickOnly={pickOnly} value={time || ''} onChange={onTime} />}
    </>
  );
}

/** "Which day?" as answers (SprintStartChoice's shape): a day picked from the calendar joins them as its own answer. */
export function DayAnswers({ days, anotherDay, value, onChange, label = COMMIT_DAY_LABEL }) {
  const [open, setOpen] = useState(false);
  const anotherRef = useRef(null);
  const known = days.some((d) => d.value === value);
  const shown = value && !known && anotherDay ? [...days, { value, label: dayLabel(value) }] : days;
  return (
    <div className="ds-sprintset commit-days">
      <Choice label={label} form="rows" options={shown} value={value || null} onChange={onChange} />
      {anotherDay && (
        <>
          <div className="ds-rows-tail">
            <button ref={anotherRef} type="button" className="ds-answer" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
              Another day
            </button>
          </div>
          <CalendarPopover
            open={open}
            onClose={() => setOpen(false)}
            anchorRef={anotherRef}
            title={label}
            value={value}
            min={days[0]?.value}
            onChange={onChange}
          />
        </>
      )}
    </div>
  );
}
