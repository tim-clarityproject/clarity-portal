import { useId } from 'react';
import FieldLabel from './FieldLabel';
import './design.css';

// Pick several (Tim, 23 Oct: "Which Strategies did it help?" with "Pick
// all that apply."): full-width answer rows that each turn on and off,
// the chosen ones with a shade and a coral tick, like the drop-down's
// chosen option. Not tick boxes: those are only for lists.
//
// hint: a short line under the question ("Pick all that apply.").
// ariaLabel: names the group when the screen's question is its label.
// max: the most that can be chosen (M5: two Strategies of the day, three
//      things to do today). Once it is reached the others grey out until
//      one is unchosen (Tim, 23 Oct).
// variant 'pick': the Do list in Daily plan (M5 .pk; 25 Nov example .pick):
//      each row starts with a 24px square that holds its order number
//      once chosen (1, 2, 3), then the name with a second line (the
//      option's `detail`, then its `tags` as separate grey words, never
//      joined by dots); a chosen row takes the text colour's edge.
// groups: named groups of rows (M19, Daily plan's "Carried over" then
//      "This week"): [{ key, title }], each option naming its `group`.
//      An empty group is left out with its heading. The rows stay one
//      list for the limit, and for screen readers each group is named.
//      An option with `onlyTags` shows its tags without its detail (a
//      carried-over row shows only where it came from, M19).
// count: (n) => the line under the list ("You’ve chosen 2 of 3.").
// columns: short answers side by side, as many columns as fit (two in the
//      calm frame, one on a phone; M10's "Which words fit the feeling?").
// side: (option, on) => what a 'pick' row shows at its right end (Stage D,
//      Draft 11, the Daily plan's first to-do): { text } a small grey word
//      inside the row ("Most important"), or { action, onClick } a quiet
//      link beside it ("Move to top"), a button of its own, never inside the row's.
// after: (option, on) => what a 'pick' row shows under itself, outside its button (the Daily plan's Time chip on a
//      chosen to-do, B99: Todoist's time on a task), or null.
export default function MultiChoice({ label, ariaLabel, hint, options, values, onChange, who, coachName, max, variant, groups, count, columns = false, side, after }) {
  const labelId = useId();
  const hintId = useId();
  const full = max != null && values.length >= max;
  const toggle = (value) => {
    if (values.includes(value)) onChange(values.filter((v) => v !== value));
    else if (!full) onChange([...values, value]);
  };
  const pick = variant === 'pick';
  const row = (option) => {
    const on = values.includes(option.value);
    const off = full && !on;
    const aside = pick && side ? side(option, on) : null;
    const button = (
      <button
        key={option.value}
        type="button"
        className={`ds-answer ${pick ? 'ds-answer--pick' : 'ds-answer--multi'}${off ? ' ds-answer--full' : ''}${aside?.action ? ' ds-answer--pick-act' : ''}`}
        aria-pressed={on}
        disabled={off}
        onClick={() => toggle(option.value)}
      >
        {pick ? (
          <>
            <span className="ds-pick-mark" aria-hidden="true">{on ? values.indexOf(option.value) + 1 : ''}</span>
            <span className="ds-pick-words">
              <span className="ds-pick-name">{option.label}</span>
              {((option.detail && !option.onlyTags) || option.tags?.length > 0) && (
                <span className="ds-todo-line">
                  {option.detail && !option.onlyTags && <span>{option.detail}</span>}
                  {option.tags?.map((t) => <span key={t} className="ds-todo-tag">{t}</span>)}
                </span>
              )}
            </span>
            {aside?.text && <small className="ds-pick-side">{aside.text}</small>}
          </>
        ) : option.hint ? (
          // A line of meaning under the word (the Emotional wash's words, Draft 7), as Choice's rows have.
          <span className="ds-answer-words">
            {option.label}
            <small className="ds-answer-hint">{option.hint}</small>
          </span>
        ) : (
          <span>{option.label}</span>
        )}
      </button>
    );
    const under = pick && after ? after(option, on) : null;
    const item = !aside?.action ? button : (
      <div key={option.value} className="ds-pick-wrap">
        {button}
        <button type="button" className="ds-pick-act" aria-label={aside.ariaLabel || aside.action} onClick={aside.onClick}>{aside.action}</button>
      </div>
    );
    if (!under) return item;
    return (
      <div key={option.value} className="ds-pick-item">
        {item}
        <div className="ds-pick-after">{under}</div>
      </div>
    );
  };
  if (groups) {
    return (
      <div className="ds-choice">
        <FieldLabel label={label} id={labelId} who={who} coachName={coachName} />
        {hint && <p id={hintId} className="ds-hint ds-hint--above">{hint}</p>}
        <div className="ds-pick-groups" role="group" aria-labelledby={label ? labelId : undefined} aria-label={label ? undefined : ariaLabel} aria-describedby={hint ? hintId : undefined}>
          {groups.map((g) => {
            const list = options.filter((o) => o.group === g.key);
            if (!list.length) return null;
            const headId = `${labelId}-${g.key}`;
            return (
              <div key={g.key} className="ds-pick-group" role="group" aria-labelledby={headId}>
                <h3 id={headId} className="ds-pick-group-title">{g.title}</h3>
                <div className={`ds-rows${pick ? ' ds-rows--pick' : ''}`}>{list.map(row)}</div>
              </div>
            );
          })}
        </div>
        {count && <p className="ds-pick-count" aria-live="polite">{count(values.length)}</p>}
      </div>
    );
  }
  return (
    <div className="ds-choice">
      <FieldLabel label={label} id={labelId} who={who} coachName={coachName} />
      {hint && <p id={hintId} className="ds-hint ds-hint--above">{hint}</p>}
      <div className={`ds-rows${pick ? ' ds-rows--pick' : ''}${columns ? ' ds-rows--columns' : ''}`} role="group" aria-labelledby={label ? labelId : undefined} aria-label={label ? undefined : ariaLabel} aria-describedby={hint ? hintId : undefined}>
        {options.map(row)}
      </div>
    </div>
  );
}
