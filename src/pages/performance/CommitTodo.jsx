import { DatePicker, Dropdown, TextBox, TimePick, todayKey } from '../../components/design';
import '../toolFocus/draft6.css';
import { COMMIT_MAX, COMMIT_STRATEGY } from '../../lib/performance/commitQuestions';

// The answer to a commit question that becomes a to-do (Stage D, Draft 11):
// the box, and "Which Strategy does it serve?" only when the plan has more
// than one (every to-do serves a Strategy). Nothing else sits under the question.
//
// onDate (Build your plan's first step; B68, cycle 5): the "when" of "What will you do first, and when?" is picked,
// never typed (working rule 2): "Which day?" from today on, and a time if it has one, as the Meeting planner's commit
// (BoxAndWhen). The day decides where the to-do goes (firstTodoPlace).
export default function CommitTodo({ question, text, onText, strategies = [], strategyId, onStrategy, date, onDate, time, onTime }) {
  const options = strategies.map((s) => ({ value: s.id ?? s.value, label: s.name ?? s.label }));
  return (
    <div className="day-stack">
      <TextBox ariaLabel={question} maxLength={COMMIT_MAX} value={text} onChange={onText} />
      {onDate && (
        <div className={`d6-when-row${onTime ? ' d6-when-row--two' : ''}`}>
          <DatePicker label="Which day?" value={date || ''} onChange={onDate} min={todayKey()} />
          {onTime && <TimePick label="Time, if it has one" optional value={time || ''} onChange={onTime} />}
        </div>
      )}
      {options.length > 1 && (
        <Dropdown label={COMMIT_STRATEGY} options={options} value={strategyId} onChange={onStrategy} />
      )}
    </div>
  );
}
