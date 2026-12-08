import { useId, useState } from 'react';
import { RowChip } from './ListRows';
import { Sheet } from './Dialogs';
import { Button as PlainButton } from './Button';
import { IconButton } from './Button';
import { Choice } from './Choice';
import Dropdown from './Dropdown';
import FieldLabel from './FieldLabel';
import { NumberField, Stepper } from './LoggingRow';
import TextBox from './TextBox';
import {
  HABIT_RATING_OPTIONS,
  HABIT_MEASURES,
  IMPACTS,
  NAME_MAX,
  RATING_DIRECTIONS,
  UNIT_MAX,
  habitTargetHint,
  impactChip,
  typedNumber,
  targetSuffix,
} from '../../lib/performance';
import { PLAN_PLACEHOLDERS } from '../../content/planBuilder';
import './design.css';

// One habit being written (M6 hcard): what they'll do, how it's measured
// (the seven ways in methods M1, a branded drop-down with an example
// under each), the target with its words after the box ("a week", "days
// at most"), and how much it moves its Strategy. Two things M6 leaves out
// that the methods need: an amount's unit, and whether a higher or lower
// rating is better. Shared by Build your plan, editing the plan, Start a
// sprint (Change and Add habit) and the sprint's habit panel.
//
// habit:    { name, measure, target, unit, per, direction, impact }
// onChange: (patch) => void; a new measure comes as { measure }, and the
//           page sets its default per (withMeasure in src/lib/performance)
// onRemove: the 45° crosshair (lists are rows, CLAUDE.md rule 30)
// pickTarget: a whole-number target is a stepper, never a box to type in (Start a sprint's habit sheet; NEXT.md 8 Dec
//           00:07). An amount keeps its box (8,000 steps, 2.5 litres can't sensibly be stepped).
// [min, max, first figure shown]
const STEPPED = {
  count: [1, 99, 3],
  count_limit: [0, 99, 2],
  yes_no_days_target: [1, 7, 5],
  yes_no_days_limit: [0, 7, 2],
};

// impactAsChip (cycle 6; NEXT.md 8 Dec 04:25 answer 1, 08:35 answer 8): "How much impact?" isn't asked; the habit
//           shows a chip, Medium to start, that opens the three in a sheet (Build your plan's habits).
// only: 'measure' draws just how it's measured and its target (Start a sprint's measure chip, cycle 6).
export default function HabitEditor({ habit: h, onChange, onRemove, placeholder = PLAN_PLACEHOLDERS.habit, nameId, pickTarget = false, impactAsChip = false, only = null }) {
  const id = useId();
  const [impactOpen, setImpactOpen] = useState(false);
  const nameBox = nameId || `${id}-name`;
  const hint = habitTargetHint(h);
  const suffix = targetSuffix(h);
  return (
    <div className="ds-habed">
      {only !== 'measure' && (<>
      <FieldLabel label="What will you do?" htmlFor={nameBox} />
      <div className="ds-objed-head">
        <TextBox
          id={nameBox}
          lines="one"
          maxLength={NAME_MAX}
          value={h.name}
          onChange={(name) => onChange({ name })}
          placeholder={placeholder}
        />
        {onRemove && <IconButton label="Remove this habit" onClick={onRemove} />}
      </div>
      </>)}
      <Dropdown
        label="How will you measure it?"
        options={HABIT_MEASURES.map((m) => ({ value: m.value, label: m.label, hint: m.hint }))}
        value={h.measure}
        onChange={(measure) => onChange({ measure })}
      />
      {h.measure === 'amount' && (
        <TextBox
          label="What’s the unit?"
          lines="one"
          maxLength={UNIT_MAX}
          value={h.unit}
          onChange={(unit) => onChange({ unit })}
          placeholder="e.g. steps or litres"
          className="ds-habed-unit"
        />
      )}
      {/* Five words run from Poor to Excellent, so higher is better; an
          older habit set the other way keeps its choice. */}
      {h.measure === 'rating' && h.direction === 'lower' && (
        <Choice
          label="Which is better?"
          options={RATING_DIRECTIONS}
          value={h.direction}
          onChange={(direction) => onChange({ direction })}
        />
      )}
      <div className="ds-habed-row">
        {h.measure !== 'yes_no_weekly' && (
          <div className="ds-habed-target">
            {/* A rating's target is one of the five words (5e rule 29i). */}
            {h.measure === 'rating' ? (
              <Choice
                label="What’s the target?"
                options={HABIT_RATING_OPTIONS.filter((o) => (h.direction === 'lower' ? o.value <= 4 : o.value >= 2)).map((o) => ({ value: String(o.value), label: o.label }))}
                value={h.target ? String(h.target) : null}
                onChange={(target) => onChange({ target })}
              />
            ) : pickTarget && STEPPED[h.measure] ? (
            /* Picked, never typed (NEXT.md 8 Dec 00:07): a whole number a habit counts is stepped, in its own range. */
            <>
            <FieldLabel label="What’s the target?" id={`${id}-target-label`} />
            <div className="ds-habed-target-box">
              <Stepper
                label="What’s the target?"
                value={typedNumber(h.target)}
                min={STEPPED[h.measure][0]}
                max={STEPPED[h.measure][1]}
                startFrom={STEPPED[h.measure][2]}
                onChange={(n) => onChange({ target: String(n) })}
                unit={suffix || undefined}
              />
            </div>
            </>
            ) : (
            <>
            <FieldLabel label="What’s the target?" htmlFor={`${id}-target`} />
            <div className="ds-habed-target-box">
              <NumberField
                id={`${id}-target`}
                size="box"
                decimals={h.measure === 'amount'}
                maxDigits={7}
                value={h.target}
                onChange={(target) => onChange({ target })}
                aria-describedby={hint ? `${id}-hint` : undefined}
              />
              {suffix && <span className="ds-habed-suffix">{suffix}</span>}
            </div>
            {hint && <p id={`${id}-hint`} className="ds-hint">{hint}</p>}
            </>
            )}
          </div>
        )}
        {only === 'measure' ? null : impactAsChip ? (
          <div className="ds-habed-impact ds-lrow-chips">
            <RowChip set label={`${impactChip(h.impact)}. Edit how much impact it has`} onClick={() => setImpactOpen(true)}>{impactChip(h.impact)}</RowChip>
            <Sheet
              open={impactOpen}
              onClose={() => setImpactOpen(false)}
              eyebrow="Habit"
              title={(h.name || '').trim() || 'Your habit'}
              footer={<PlainButton variant="primary" onClick={() => setImpactOpen(false)}>Done</PlainButton>}
            >
              <Choice label="How much impact?" options={IMPACTS} value={h.impact} onChange={(impact) => onChange({ impact })} />
            </Sheet>
          </div>
        ) : (
          <div className="ds-habed-impact">
            <Choice
              label="How much impact?"
              options={IMPACTS}
              value={h.impact}
              onChange={(impact) => onChange({ impact })}
            />
          </div>
        )}
      </div>
    </div>
  );
}
