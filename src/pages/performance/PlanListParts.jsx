import { useState } from 'react';
import {
  Button,
  CalendarGrid,
  Choice,
  FieldLabel,
  NumberField,
  SignLink,
  ObjectiveEditor,
  Sheet,
  SlidePanel,
  TextBox,
} from '../../components/design';
import { todayKey } from '../../components/design/dates';
import {
  NAME_MAX,
  OBJECTIVE_RATING_OPTIONS,
  monthsAfter,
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

/** The date chip's sheet: "By when?" with three quick picks, and the calendar for any other day. */
export function ObjectiveDateSheet({ objective: o, open, onClose, onChange }) {
  const [calendar, setCalendar] = useState(false);
  if (!o) return null;
  const today = todayKey();
  const picks = [3, 6, 12].map((n) => ({ value: monthsAfter(today, n), months: n }));
  const label = o.kind === 'milestone' ? 'Done by when?' : 'By when?';
  const pick = (date) => {
    onChange({ date });
    setCalendar(false);
    onClose();
  };
  const leave = () => { setCalendar(false); onClose(); };
  return (
    <Sheet open={open} onClose={leave} eyebrow="Outcome Objective" title={o.name.trim()}>
      <Choice
        label={label}
        form="rows"
        options={[
          ...picks.map((p) => ({ value: p.value, label: `${p.months === 12 ? 'In a year' : `In ${p.months} months`}, ${shortDate(p.value, today)}` })),
          { value: 'other', label: 'Another day' },
        ]}
        value={calendar ? 'other' : picks.some((p) => p.value === o.date) ? o.date : (o.date ? 'other' : null)}
        onChange={(v) => (v === 'other' ? setCalendar(true) : pick(v))}
      />
      {(calendar || (o.date && !picks.some((p) => p.value === o.date))) && (
        <div className="plan-sheet-cal">
          <CalendarGrid value={o.date || null} min={today} onPick={pick} focusRef={null} />
        </div>
      )}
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

/** A Strategy in the side panel (tapping its row): its words, with Delete (or taking it off this objective only). */
export function StrategySheet({ strategy: s, open, onClose, onChange, onDelete, servesOthers = false }) {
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
    </SlidePanel>
  );
}
