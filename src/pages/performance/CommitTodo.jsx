import { DatePicker, TextBox, TimePick, todayKey } from '../../components/design';
import { DayAnswers } from '../toolFocus/CommitDay';
import CommitStrategyPick from '../toolFocus/CommitStrategyPick';
import '../toolFocus/draft6.css';
import { COMMIT_DAY_LABEL, COMMIT_MAX } from '../../lib/performance/commitQuestions';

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
export default function CommitTodo({ question, text, onText, strategies = [], strategyId, onStrategy, date, onDate, time, onTime, days = null, anotherDay = false, none = false }) {
  const options = strategies.map((s) => ({ value: s.id ?? s.value, label: s.name ?? s.label }));
  return (
    <div className="day-stack">
      <TextBox ariaLabel={question} maxLength={COMMIT_MAX} value={text} onChange={onText} />
      {onDate && days ? (
        <>
          <DayAnswers days={days} anotherDay={anotherDay} value={date || ''} onChange={onDate} />
          {onTime && <TimePick label="Time" optional value={time || ''} onChange={onTime} />}
        </>
      ) : onDate ? (
        <div className={`d6-when-row${onTime ? ' d6-when-row--two' : ''}`}>
          <DatePicker label={COMMIT_DAY_LABEL} value={date || ''} onChange={onDate} min={todayKey()} />
          {onTime && <TimePick label="Time" optional value={time || ''} onChange={onTime} />}
        </div>
      ) : onTime && (
        // The day is the question's own ("…first on Monday?"): its time only, picked (B465, the weekly debrief).
        <TimePick label="Time" optional value={time || ''} onChange={onTime} />
      )}
      {/* The one Strategy picker (B272 everywhere): it starts on "Choose a Strategy" when nothing is picked. `none` (the
          Monthly review; B378 follow-ons, NEXT.md 10 Dec 02:22 answer 6): optional, with None of these, one Strategy
          included; the held plan screens (Build your plan, Start a sprint, the weekly debrief) pass no `none` (6e). */}
      <CommitStrategyPick none={none} strategies={options} value={strategyId || null} onChange={onStrategy} />
    </div>
  );
}
