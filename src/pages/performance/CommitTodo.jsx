import { useRef, useState } from 'react';
import { CalendarPopover, Choice, DatePicker, Dropdown, TextBox, TimePick, dayLabel, todayKey } from '../../components/design';
import '../toolFocus/draft6.css';
import { COMMIT_DAY_LABEL, COMMIT_MAX, COMMIT_STRATEGY } from '../../lib/performance/commitQuestions';

// The answer to a commit question that becomes a to-do (Stage D, Draft 11):
// the box, and "Which Strategy does it serve?" only when the plan has more
// than one (every to-do serves a Strategy). Nothing else sits under the question.
//
// onDate (Build your plan's first step; B68, cycle 5): the "when" of "What will you do first, and when?" is picked,
// never typed (working rule 2): "Which day?" from today on, and a time if it has one, as the Meeting planner's commit
// (BoxAndWhen). The day decides where the to-do goes (firstTodoPlace).
//
// days (C7-T10 and C7-T3, NEXT.md 8 Dec 17:22): the day as answers to tap, never a calendar first: the Monthly review's
// Today, Tomorrow and Next Monday with "Another day" from the calendar (`anotherDay`), or a late debrief's days from
// today to Sunday on their own.
export default function CommitTodo({ question, text, onText, strategies = [], strategyId, onStrategy, date, onDate, time, onTime, days = null, anotherDay = false }) {
  const options = strategies.map((s) => ({ value: s.id ?? s.value, label: s.name ?? s.label }));
  return (
    <div className="day-stack">
      <TextBox ariaLabel={question} maxLength={COMMIT_MAX} value={text} onChange={onText} />
      {onDate && days ? (
        <>
          <DayAnswers days={days} anotherDay={anotherDay} value={date || ''} onChange={onDate} />
          {onTime && <TimePick label="Time" optional value={time || ''} onChange={onTime} />}
        </>
      ) : onDate && (
        <div className={`d6-when-row${onTime ? ' d6-when-row--two' : ''}`}>
          <DatePicker label={COMMIT_DAY_LABEL} value={date || ''} onChange={onDate} min={todayKey()} />
          {onTime && <TimePick label="Time" optional value={time || ''} onChange={onTime} />}
        </div>
      )}
      {options.length > 1 && (
        <Dropdown label={COMMIT_STRATEGY} options={options} value={strategyId} onChange={onStrategy} />
      )}
    </div>
  );
}

/** "Which day?" as answers (SprintStartChoice's shape): a day picked from the calendar joins them as its own answer. */
function DayAnswers({ days, anotherDay, value, onChange }) {
  const [open, setOpen] = useState(false);
  const anotherRef = useRef(null);
  const known = days.some((d) => d.value === value);
  const shown = value && !known && anotherDay ? [...days, { value, label: dayLabel(value) }] : days;
  return (
    <div className="ds-sprintset commit-days">
      <Choice label={COMMIT_DAY_LABEL} form="rows" options={shown} value={value || null} onChange={onChange} />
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
            title={COMMIT_DAY_LABEL}
            value={value}
            min={days[0]?.value}
            onChange={onChange}
          />
        </>
      )}
    </div>
  );
}
