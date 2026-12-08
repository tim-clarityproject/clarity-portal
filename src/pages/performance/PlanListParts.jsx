import {
  Button,
  CalendarGrid,
  Choice,
  FieldLabel,
  MultiChoice,
  NumberField,
  RowChip,
  SignLink,
  ObjectiveEditor,
  Sheet,
  SlidePanel,
  SprintLengthChoice,
  SprintStartChoice,
  StandardChoice,
  TextBox,
} from '../../components/design';
import { todayKey } from '../../components/design/dates';
import {
  NAME_MAX,
  OBJECTIVE_KINDS,
  OBJECTIVE_RATING_OPTIONS,
  WORKING_DAY_OPTIONS,
  objectiveQuickDates,
  ratingOption,
  shortDate,
} from '../../lib/performance';

// Build your plan's list rows (NEXT.md 8 Dec, 00:05): what a row's chips and its name open. An objective's target
// chip opens a small sheet with its two figures (or the five words for a rating); its date chip opens "By when?" with
// three quick picks and the calendar; its name opens the whole objective in the side panel, with Delete. A Strategy's
// name opens it in the side panel to edit its words, with Delete. Every change is the plan's own (the builder's
// draft), so it saves as everything else does.

/** The target chip's sheet: where they are now and the target, picked as figures or the five words. */
export function ObjectiveTargetSheet({ objective: o, open, onClose, onChange, startLabel = 'Where are you now?' }) {
  if (!o) return null;
  const rating = o.kind === 'rating';
  const figure = (key, label) => (rating ? (
    <Choice
      label={label}
      options={OBJECTIVE_RATING_OPTIONS}
      value={ratingOption(o[key])}
      onChange={(v) => { if (v !== ratingOption(o[key])) onChange({ [key]: v }); }}
    />
  ) : (
    <div className="plan-sheet-field">
      <FieldLabel label={label} htmlFor={`plan-sheet-${key}-${o.id}`} />
      <NumberField id={`plan-sheet-${key}-${o.id}`} size="box" decimals negative maxDigits={9} value={o[key]} onChange={(v) => onChange({ [key]: v })} />
      <SignLink value={o[key]} name={key === 'start' ? 'the figure now' : 'the target'} onChange={(v) => onChange({ [key]: v })} />
    </div>
  ));
  return (
    <Sheet
      open={open}
      onClose={onClose}
      eyebrow="Outcome Objective"
      title={o.name.trim()}
      footer={<Button variant="primary" onClick={onClose}>Done</Button>}
    >
      <div className="plan-sheet-fields">
        {figure('start', startLabel)}
        {figure('target', 'What’s your target?')}
      </div>
    </Sheet>
  );
}

/**
 * The date chip's sheet (cycle 6; NEXT.md 8 Dec 08:35 answer 4): "By when?" with four quick picks as chips (In 3
 * months, In 6 months, End of this year, End of next year), each one tap, and the calendar under them for any other
 * day, its month title opening a month-and-year jump so any month is one tap away (Google Calendar's and iOS's).
 */
export function ObjectiveDateSheet({ objective: o, open, onClose, onChange }) {
  if (!o) return null;
  const today = todayKey();
  const picks = objectiveQuickDates(today);
  const label = o.kind === 'milestone' ? 'Done by when?' : 'By when?';
  const pick = (date) => {
    onChange({ date });
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} eyebrow="Outcome Objective" title={o.name.trim()}>
      <FieldLabel label={label} />
      <div className="plan-date-chips" role="group" aria-label={label}>
        {picks.map((p) => (
          <RowChip key={p.key} set={o.date === p.value} aria-pressed={o.date === p.value} label={`${p.label}, ${shortDate(p.value, today)}`} onClick={() => pick(p.value)}>
            {p.label}
          </RowChip>
        ))}
      </div>
      <div className="plan-sheet-cal">
        <CalendarGrid value={o.date || null} min={today} onPick={pick} focusRef={null} jump />
      </div>
    </Sheet>
  );
}

/** The kind chip's sheet (cycle 6): how the objective is tracked, picked; the figures it keeps stay. */
export function ObjectiveKindSheet({ objective: o, open, onClose, onChange }) {
  if (!o) return null;
  const kind = OBJECTIVE_KINDS.find((k) => k.value === o.kind) || OBJECTIVE_KINDS[0];
  return (
    <Sheet open={open} onClose={onClose} eyebrow="Outcome Objective" title={o.name.trim()} footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <Choice
        label="How will you track it?"
        form="rows"
        options={OBJECTIVE_KINDS.map((k) => ({ value: k.value, label: k.label }))}
        value={o.kind}
        onChange={(next) => { if (next !== o.kind) onChange({ kind: next }); }}
      />
      <div className="ds-objed-lines">
        {kind.lines.map((line) => <p key={line} className="ds-hint">{line}</p>)}
      </div>
    </Sheet>
  );
}

/**
 * "Your first sprint" (cycle 6; NEXT.md 8 Dec 04:25 answer 1): each of its four rows' Edit opens its picker here, in a
 * sheet, as Apple's Settings opens a setting: the working days, the length, the start and the standard.
 */
const FIRST_SPRINT_PARTS = Object.freeze({
  days: 'Which days do you work?',
  length: 'How long is your first Performance Sprint?',
  start: 'When does it start?',
  standard: 'What’s your performance standard?',
});
export function FirstSprintSheet({ part, open, onClose, workingDays, onWorkingDays, sprint, onSprint, fixedStandard }) {
  if (!part) return null;
  const title = FIRST_SPRINT_PARTS[part];
  return (
    <Sheet open={open} onClose={onClose} eyebrow="Your first sprint" title={title} footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      {part === 'days' && (
        <div className="plan-days">
          <MultiChoice ariaLabel={title} options={WORKING_DAY_OPTIONS} values={workingDays} onChange={onWorkingDays} />
          {!workingDays.length && <p className="ds-hint">Pick at least 1 day.</p>}
        </div>
      )}
      {part === 'length' && <SprintLengthChoice sprint={sprint} onChange={onSprint} label={title} />}
      {part === 'start' && <SprintStartChoice sprint={sprint} onChange={onSprint} label={title} />}
      {part === 'standard' && <StandardChoice sprint={sprint} onChange={onSprint} fixed={fixedStandard} />}
    </Sheet>
  );
}

/** The whole objective in the side panel (tapping its row): every part, with Delete. */
export function ObjectiveSheet({ objective: o, open, onClose, onChange, onDelete, startLabel }) {
  if (!o) return null;
  return (
    <SlidePanel
      open={open}
      onClose={onClose}
      eyebrow="Outcome Objective"
      title={(o.name || '').trim() || 'Outcome Objective'}
      footer={(
        <div className="plan-sheet-foot">
          <Button variant="primary" onClick={onClose}>Done</Button>
          <Button variant="text" onClick={onDelete}>Delete</Button>
        </div>
      )}
    >
      <ObjectiveEditor objective={o} startLabel={startLabel} onChange={onChange} />
    </SlidePanel>
  );
}

/**
 * A Strategy in the side panel (tapping its row): its words and, when the plan has more than one Outcome Objective,
 * which of them it serves, picked (cycle 6: the one Strategies screen files it under its section's Objective; one that
 * serves another as well is ticked here, Todoist's "move to section" kept as a pick), with Delete (or taking it off
 * this objective only).
 */
export function StrategySheet({ strategy: s, open, onClose, onChange, onDelete, servesOthers = false, objectives = [] }) {
  if (!s) return null;
  return (
    <SlidePanel
      open={open}
      onClose={onClose}
      eyebrow="Strategy"
      title={(s.name || '').trim() || 'Strategy'}
      footer={(
        <div className="plan-sheet-foot">
          <Button variant="primary" onClick={onClose}>Done</Button>
          <Button variant="text" onClick={onDelete}>{servesOthers ? 'Take it off this objective' : 'Delete'}</Button>
        </div>
      )}
    >
      <TextBox
        label="What’s the Strategy?"
        lines="one"
        maxLength={NAME_MAX}
        value={s.name}
        onChange={(name) => onChange({ name })}
      />
      {(objectives.length > 1 || (objectives.length === 1 && !(s.objectiveIds || []).includes(objectives[0].id))) && (
        <MultiChoice
          label="Which Outcome Objectives does it serve?"
          options={objectives.map((o) => ({ value: o.id, label: o.name.trim() }))}
          values={s.objectiveIds || []}
          onChange={(objectiveIds) => { if (objectiveIds.length) onChange({ objectiveIds }); }}
        />
      )}
    </SlidePanel>
  );
}
