import { useId } from 'react';
import { IconButton } from './Button';
import DatePicker from './Calendar';
import { Choice } from './Choice';
import FieldLabel from './FieldLabel';
import { NumberField, SignLink } from './LoggingRow';
import TextBox from './TextBox';
import { todayKey } from './dates';
import { NAME_MAX, OBJECTIVE_KINDS, OBJECTIVE_RATING_OPTIONS, ratingOption, shortDate } from '../../lib/performance';
import { PLAN_PLACEHOLDERS } from '../../content/planBuilder';
import './design.css';

// One Outcome Objective being written (M6 objCard): what result will be
// tracked, how (a number, a milestone or a rating in five words, with M6's two
// lines under the choice), then where they are now, the target and the
// date from the calendar. Shared by Build your plan, editing the plan and
// the end-of-sprint review's "Add objective".
//
// objective: { name, kind: 'number'|'milestone'|'rating', start, target, date }
//            (figures as typed; the page decides when it is complete)
// onChange:  (patch) => void
// onRemove:  removes it (the 45° crosshair); left out, there is no remove
// startLabel: the start box's question ("Where are you now?"; editing an
//            objective already in the plan asks "Where did you start?")
export default function ObjectiveEditor({
  objective: o,
  onChange,
  onRemove,
  startLabel = 'Where are you now?',
  // The same for everyone, never a sector's words (Tim, 7 Dec 23:41; content/planBuilder.js PLAN_PLACEHOLDERS).
  placeholder = PLAN_PLACEHOLDERS.objective,
  nameId,
}) {
  const id = useId();
  const nameBox = nameId || `${id}-name`;
  const kind = OBJECTIVE_KINDS.find((k) => k.value === o.kind) || OBJECTIVE_KINDS[0];
  const rating = o.kind === 'rating';
  const figure = (key, label) => {
    // A rating is one of five words, never a number (5e rule 29i). Tapping the word
    // already showing changes nothing: an older figure (a saved 7 shows "Very good")
    // is never rewritten as the word's own figure (7.5) by tapping its own word.
    if (rating) {
      return (
        <div className="ds-objed-field ds-objed-field--rating">
          <Choice label={label} options={OBJECTIVE_RATING_OPTIONS} value={ratingOption(o[key])} onChange={(v) => { if (v !== ratingOption(o[key])) onChange({ [key]: v }); }} />
        </div>
      );
    }
    const hint = null;
    return (
      <div className="ds-objed-field">
        <FieldLabel label={label} htmlFor={`${id}-${key}`} />
        <NumberField
          id={`${id}-${key}`}
          size="box"
          decimals
          negative
          maxDigits={9}
          value={o[key]}
          onChange={(v) => onChange({ [key]: v })}
          aria-describedby={hint ? `${id}-${key}-hint` : undefined}
        />
        <SignLink value={o[key]} name={key === 'start' ? 'the figure now' : 'the target'} onChange={(v) => onChange({ [key]: v })} />
        {hint && <p id={`${id}-${key}-hint`} className="ds-hint">{hint}</p>}
      </div>
    );
  };
  const date = (label) => (
    <div className="ds-objed-field ds-objed-date">
      <DatePicker label={label} value={o.date || null} onChange={(d) => onChange({ date: d })} min={todayKey()} format={shortDate} />
    </div>
  );

  return (
    <div className="ds-objed">
      <FieldLabel label="What result will you track?" htmlFor={nameBox} />
      <div className="ds-objed-head">
        <TextBox
          id={nameBox}
          lines="one"
          maxLength={NAME_MAX}
          value={o.name}
          onChange={(name) => onChange({ name })}
          placeholder={placeholder}
        />
        {onRemove && <IconButton label="Remove this objective" onClick={onRemove} />}
      </div>
      <Choice
        label="How will you track it?"
        form="rows"
        options={OBJECTIVE_KINDS.map((k) => ({ value: k.value, label: k.label }))}
        value={o.kind}
        onChange={(next) => onChange({ kind: next })}
      />
      <div className="ds-objed-lines">
        {kind.lines.map((line) => <p key={line} className="ds-hint">{line}</p>)}
      </div>
      {o.kind === 'milestone' ? (
        <div className="ds-objed-grid ds-objed-grid--two">{date('Done by when?')}</div>
      ) : (
        <div className="ds-objed-grid">
          {figure('start', startLabel)}
          {figure('target', 'What’s your target?')}
          {date('By when?')}
        </div>
      )}
    </div>
  );
}
