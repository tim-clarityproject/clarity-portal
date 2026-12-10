import { useId, useLayoutEffect, useState } from 'react';
import keepWords from './keepWords';
import StepIcon from './StepIcon';
import Chevron from './Chevron';
import { Bar } from './Stat';
import ChartTips from './ChartTips';
import { pushLayer } from './layers';
import { flipSign } from '../../lib/performance/builder';
import './design.css';

// "12,000" (or "1,250.5") typed or pasted into a box that takes decimals:
// a comma before exactly three digits groups thousands, so it is dropped;
// "1,5" stays a decimal comma (break-it tester, 3 Nov: pasted 12,000 steps
// logged 12).
export function dropGrouping(text) {
  return /^\d{1,3}(,\d{3})+(\.\d*)?$/.test(text) ? text.replace(/,/g, '') : text;
}

// Number entry: opens the number keypad on phone, with the unit shown
// inside the field. `value` is the text as typed; the page decides how
// to store it.
// maxDigits keeps entries to a sensible size; grouping commas typed or
// pasted in whole numbers ("12,000") are accepted and dropped.
// size 'box': as tall and wide as a text box, for a form's figure boxes
// ("Where are you now?" in Build your plan).
// negative: a figure may be below zero (an Outcome Objective's "-40" basis points; B65, cycle 5): a leading minus is
// taken (the true minus and a phone's dashes become "-"). A phone's number keypad has no minus, so the box that
// takes one has SignLink under it.
export function NumberField({ value, onChange, unit, label, decimals = false, maxDigits = 7, size, negative = false, ...rest }) {
  return (
    <label className={`ds-num${size === 'box' ? ' ds-num--box' : ''}`}>
      <input
        className="ds-num-input"
        type="text"
        inputMode={decimals ? 'decimal' : 'numeric'}
        pattern={`${negative ? '-?' : ''}${decimals ? '[0-9]*[.,]?[0-9]*' : '[0-9]*'}`}
        autoComplete="off"
        enterKeyHint="done"
        aria-label={label}
        value={value}
        onChange={(e) => {
          let next = e.target.value.trim();
          let sign = '';
          if (negative && /^[-−–—]/.test(next)) { sign = '-'; next = next.slice(1).trim(); }
          if (!decimals) next = next.replace(/[,\s]/g, '');
          else next = dropGrouping(next.replace(/\s/g, ''));
          const allowed = decimals ? /^[0-9]*[.,]?[0-9]*$/ : /^[0-9]*$/;
          if (allowed.test(next) && next.replace(/[.,]/, '').length <= maxDigits) onChange(`${sign}${next}`);
        }}
        {...rest}
      />
      {unit && <span className="ds-num-unit" aria-hidden="true">{unit}</span>}
    </label>
  );
}


// Under a NumberField that takes a minus (B65, cycle 5): a phone's number keypad has no minus key, so a quiet link
// turns the figure's sign over, as a calculator's +/− key does. Shown on touch screens only (a keyboard has the key).
// Cycle 6 (NEXT.md 8 Dec 08:35, wording): a chip, "Below zero", pressed while the figure is below zero, never the
// sentence "Make it below zero".
export function SignLink({ value, onChange, name }) {
  const below = String(value ?? '').trim().startsWith('-');
  return (
    <button
      type="button"
      className={`ds-lrow-chip ds-num-sign${below ? ' ds-lrow-chip--set' : ''}`}
      aria-pressed={below}
      aria-label={`Below zero, ${name}`}
      onClick={() => onChange(flipSign(value))}
    >
      Below zero
    </button>
  );
}

// Stepper: minus, the count, then the crosshair plus (decisions:
// "counters keep the crosshair plus and a minus").
// step:      how much each press changes it (0.5 for half hours, M5 sleep).
// format:    how the value shows ("7.5"); empty shows a dash.
// startFrom: where the first press starts when nothing is set yet (M5:
//            sleep starts from 7 hours).
// lessLabel, moreLabel: what each button says to a screen reader
//            ("Half an hour less"); "One fewer" and "One more" otherwise.
// unit:      a full word after the stepper, small and grey ("hours").
// typed:     the count can also be typed (B477, NEXT.md 10 Dec 18:22 4b: a custom repeat's "How many times", as Google
//            Calendar's custom repeat takes "after 13 occurrences" both ways): a whole-number box between the buttons,
//            kept to min..max when it is left or Enter is pressed; a number inside the limits counts as it is typed.
export function Stepper({ value, onChange, min = 0, max = Infinity, label, step: by = 1, format = (v) => `${v}`, startFrom, lessLabel, moreLabel, unit, typed = false }) {
  const outputId = useId();
  const empty = value == null;
  // While typed: the box's own words, so an emptied box or a number past the limit can be typed through.
  const [draft, setDraft] = useState(null);
  const keep = (n) => Math.min(max, Math.max(min, n));
  const settle = () => {
    if (draft == null) return;
    const n = Number(draft);
    if (draft !== '' && Number.isFinite(n) && keep(n) !== value) onChange(keep(n));
    setDraft(null);
  };
  // At a limit the button stays focusable but does nothing (aria-disabled
  // rather than disabled), so keyboard focus is never dropped and a held
  // key never runs on into the other button.
  const step = (dir) => {
    setDraft(null);
    const from = empty ? (startFrom ?? min) : value;
    // Half steps are kept exact (7.5, never 7.499999).
    const next = Math.round(Math.min(max, Math.max(min, from + dir * by)) * 1000) / 1000;
    if (next !== value) onChange(next);
  };
  const stepper = (
    <span className="ds-stepper" role="group" aria-label={label}>
      <button
        type="button"
        className="ds-stepper-btn"
        aria-label={lessLabel || `One fewer: ${label}`}
        aria-describedby={outputId}
        aria-disabled={!empty && value <= min}
        onClick={() => step(-1)}
      >
        <StepIcon />
      </button>
      {typed ? (
        <input
          id={outputId}
          type="text"
          inputMode="numeric"
          enterKeyHint="done"
          className="ds-stepper-value ds-stepper-input"
          aria-label={label}
          maxLength={Number.isFinite(max) ? String(max).length : 4}
          value={draft ?? (empty ? '' : String(value))}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const t = e.target.value.replace(/\D/g, '');
            setDraft(t);
            const n = Number(t);
            if (t !== '' && n >= min && n <= max && n !== value) onChange(n);
          }}
          onBlur={settle}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); settle(); } }}
        />
      ) : (
        <output id={outputId} className={`ds-stepper-value${by % 1 ? ' ds-stepper-value--wide' : ''}`} aria-live="polite">
          {/* Nothing chosen yet: the dash is only for the eye; a screen reader hears "Not set" (Tim, 10 Nov). */}
          {empty ? <><span aria-hidden="true">–</span><span className="ds-sr">Not set</span></> : format(value)}
        </output>
      )}
      <button
        type="button"
        className="ds-stepper-btn"
        aria-label={moreLabel || `One more: ${label}`}
        aria-describedby={outputId}
        aria-disabled={!empty && value >= max}
        onClick={() => step(1)}
      >
        <StepIcon plus />
      </button>
    </span>
  );
  if (!unit) return stepper;
  return (
    <span className="ds-stepper-with-unit">
      {stepper}
      <span className="ds-stepper-unit">{unit}</span>
    </span>
  );
}

const TICK = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;

// The chevron at the end of a habit's row (M1 hrow .mo): opens the habit's
// week, target and impact. 44px, the one chevron turned right.
function MoreButton({ label, onClick }) {
  return (
    <button type="button" className="ds-log-more" aria-label={label} onClick={onClick}>
      <Chevron direction="right" size="sm" />
    </button>
  );
}

// Small pressed buttons in a row (M1 .seg and .rate): No and Yes, or Poor
// to Excellent. Tapping the chosen one again clears it, so a day can go
// back to not logged. Since 22 Nov the gliding switch's look (Tim: the
// gliding switch is the one toggle; the round pill toggle is retired):
// the soft grey track with 8px corners and the chosen option raised, in
// the controls family's size (src/styles/buttons.css), each option in a
// 44px tap area.
function PressRow({ options, value, onChange, label, className = '' }) {
  return (
    <span className={`ds-seg ds-log-press ${className}`.trim()} role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className="ds-seg-btn ds-log-press-btn"
          aria-pressed={value === o.value}
          aria-label={o.aria}
          onClick={() => onChange(value === o.value ? null : o.value)}
        >
          {o.label}
        </button>
      ))}
    </span>
  );
}

// A daily rating's five words, Poor to Excellent, as answer boxes (25 Nov
// reference rule 7: four or more options are answer boxes, .choices): a row
// of boxes on a laptop, one per line on a phone, so a word never wraps
// inside a control. Tapping the chosen one again clears it, as before.
function RateBoxes({ value, onChange, label, className = '' }) {
  return (
    <span className={`ds-choices ds-log-rate ds-log-press--rate ${className}`.trim()} role="group" aria-label={label}>
      {RATINGS.map((o) => (
        <button
          key={o.value}
          type="button"
          className="ds-answer ds-answer--box"
          aria-pressed={value === o.value}
          onClick={() => onChange(value === o.value ? null : o.value)}
        >
          <span>{o.label}</span>
        </button>
      ))}
    </span>
  );
}

// A tick box on its own (a weekly yes or no): fills mint when done.
function TickBox({ checked, onChange, label }) {
  return (
    <button type="button" role="checkbox" className="ds-check-box" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}>
      <span>{TICK}</span>
    </button>
  );
}

const YES_NO = [{ value: 0, label: 'No' }, { value: 1, label: 'Yes' }];
// A daily rating is five words, never 1 to 5 (5e rule 29i): Poor to
// Excellent, saving 1 to 5 as before.
const RATINGS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'].map((label, i) => ({ value: i + 1, label }));

// Logging row (design reference: Logging rows; M1 hrow). One habit per
// row: the name, one grey line (today against today's target, or the
// week so far), the entry, and a thin bar underneath (mint: progress
// towards the target). No impact tags while logging.
//
// kind 'number':  a number field (value is text); give `unit`.
// kind 'stepper': minus and plus (value is a number); give `min`/`max`
//                 (a count's sensible top number, M1).
// kind 'yesno':   No and Yes for today (value 0, 1 or null).
// kind 'rating':  the five words, Poor to Excellent (value 1 to 5, or null).
// kind 'tick':    once a week, a tick box (value true or false).
// progress:       0 to 1 for the thin bar.
// onMore:         the chevron button for the habit's panel, read out as `moreLabel`.
export function LoggingRow({
  name,
  detail,
  kind = 'number',
  value,
  onChange,
  unit,
  decimals,
  min,
  max,
  progress,
  entryLabel,
  onMore,
  moreLabel,
  inputProps,
}) {
  const label = entryLabel || name;
  let entry;
  if (kind === 'stepper') entry = <Stepper value={value} onChange={onChange} min={min} max={max} label={label} />;
  else if (kind === 'yesno') entry = <PressRow options={YES_NO} value={value} onChange={onChange} label={label} />;
  else if (kind === 'rating') entry = <RateBoxes value={value} onChange={onChange} label={label} />;
  else if (kind === 'tick') entry = <TickBox checked={Boolean(value)} onChange={onChange} label={label} />;
  else entry = <NumberField value={value} onChange={onChange} unit={unit} decimals={decimals} label={label} {...inputProps} />;
  return (
    <div className={`ds-log${onMore ? ' ds-log--more' : ''}`}>
      <div className="ds-log-main">
        <div className="ds-log-name">{keepWords(name)}</div>
        {detail && <div className="ds-log-detail">{detail}</div>}
      </div>
      <div className="ds-log-entry">{entry}</div>
      {onMore && <MoreButton label={moreLabel || `${name}: week, target and impact`} onClick={onMore} />}
      {progress != null && <Bar value={progress} />}
    </div>
  );
}

// A rated habit's week (Tim, 10 Nov, 23:22): a box for each day, filled
// with a shade of mint for a rated day, stronger for better days, with no
// number and no word in it. Pointing at a box, focusing it or tapping it
// shows its word in the shared pop-up ("Good", then the day), and a screen
// reader hears "Tuesday 10 Nov, Good". Tapping a box also opens the five
// words under the row, to rate that day or change it; tapping the chosen
// word again clears it; Escape closes the pop-up, then the words. A day
// not rated stays empty.
function RatingDays({ name, days, values, onChange, dashEmpty }) {
  const [open, setOpen] = useState(null);
  const day = days.find((d) => d.key === open && !d.later) || null;
  // Escape closes the five words (after the pop-up, which sits on top of them
  // in the shared Escape layers), never the tool or panel they are in.
  // A layout effect, so this layer is in place before the pop-up's own (set in an ordinary effect) and the pop-up stays on top.
  useLayoutEffect(() => (day ? pushLayer(() => setOpen(null)) : undefined), [day?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const stepOf = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Math.min(5, Math.max(1, Math.round(Number(v)))));
  return (
    <>
      <ChartTips className="ds-logweek-rate-zone">
        <div className="ds-logweek-days ds-logweek-days--rate" style={{ '--days': days.length }} role="group" aria-label={name}>
          {days.map((d) => {
            const step = stepOf(values[d.key]);
            const word = step ? RATINGS[step - 1].label : '';
            return (
              <div key={d.key} className={`ds-logweek-rate${d.today ? ' ds-logweek--today' : ''}`}>
                <span aria-hidden="true">{d.box}</span>
                <button
                  type="button"
                  className={`ds-logweek-rate-box${step ? ` ds-logweek-rate-box--${step}` : ''}${dashEmpty && !step && !d.later ? ' ds-logweek-rate-box--empty' : ''}`}
                  disabled={d.later}
                  aria-expanded={d.later ? undefined : open === d.key}
                  aria-label={`${d.full}, ${d.later ? 'still to come' : word || 'not rated'}`}
                  data-rating={step || undefined}
                  data-tip={d.later ? undefined : JSON.stringify({ value: word || 'Not rated', when: d.full, extra: [] })}
                  onClick={() => setOpen(open === d.key ? null : d.key)}
                />
              </div>
            );
          })}
        </div>
      </ChartTips>
      {day && (
        <RateBoxes
          value={stepOf(values[day.key])}
          onChange={(v) => onChange(day.key, v)}
          label={`${name}, ${day.full}`}
          className="ds-logweek-rate-choose"
        />
      )}
    </>
  );
}

// The week view of one habit (M1 hrow with view 'week'): a box for each
// day shown (the working days, and any day off already logged; M0.3),
// later days greyed out and today marked; or Yes and No in words for
// each day (never colour alone, Tim 23 Oct); or the week's one tick.
//
// kind 'boxes': `texts` holds what each day's box shows ({ [day]: text });
//               onChange(day, text) as typed, onBlur(day) when left.
// kind 'yesno': `values` holds 1, 0 or nothing per day; a tap goes
//               Yes, then No, then back to not logged.
// kind 'rating': `values` holds 1 to 5 or nothing per day; each day is a
//               box in a shade of mint (RatingDays); onChange(day, 1 to 5
//               or null).
// kind 'tick':  `value` true or false; onChange(value).
// days:         [{ key, box: 'Mo', full: 'Monday 26 Oct', today, later }]
//               (the weekly debrief passes every day of a finished week,
//               none later, so all seven are open).
// total:        { label: 'Total', value: '38,400 steps, 55%', good }: the
//               week's total and score in a right-hand column (the debrief;
//               the words come from src/lib, never worked out here). good:
//               true is mint (at or above the standard), false grey (below),
//               never coral; left out, the text colour.
// dashEmpty:    a day with nothing logged (a box or a yes/no) has a
//               dashed edge (the debrief).
// tickWords:    words beside a once-a-week tick (M1 debrief: "Happened
//               this week"); the box itself is named by the habit.
export function LoggingWeekRow({
  name,
  detail,
  kind = 'boxes',
  days = [],
  texts = {},
  values = {},
  value,
  onChange,
  onBlur,
  decimals,
  progress,
  onMore,
  moreLabel,
  total,
  dashEmpty = false,
  tickWords,
}) {
  let entry;
  if (kind === 'tick') {
    entry = <TickBox checked={Boolean(value)} onChange={onChange} label={name} />;
    if (tickWords) entry = <>{entry}<span className="ds-logweek-tickwords" aria-hidden="true">{tickWords}</span></>;
  } else if (kind === 'yesno') {
    entry = (
      <div className="ds-logweek-days" style={{ '--days': days.length }} role="group" aria-label={name}>
        {days.map((d) => {
          const v = values[d.key];
          const words = v === 1 ? 'Yes' : v === 0 ? 'No' : '';
          // The day above its box, outside the button, as the number and rating boxes have it, so the
          // button holds one word (requests-b2 2: words never wrap inside a control).
          return (
            <div key={d.key} className={`ds-logweek-ynday${d.today ? ' ds-logweek--today' : ''}`}>
              <span aria-hidden="true">{d.box}</span>
              <button
                type="button"
                className={`ds-logweek-yn${d.today ? ' ds-logweek--today' : ''}${dashEmpty && v == null && !d.later ? ' ds-logweek-yn--empty' : ''}`}
                aria-pressed={v === 1}
                disabled={d.later}
                aria-label={`${name}, ${d.full}: ${d.later ? 'still to come' : v === 1 ? 'yes' : v === 0 ? 'no' : 'not logged'}`}
                onClick={() => onChange(d.key, v === 1 ? 0 : v === 0 ? null : 1)}
              >
                <b>{d.later ? '' : words}</b>
              </button>
            </div>
          );
        })}
      </div>
    );
  } else if (kind === 'rating') {
    entry = <RatingDays name={name} days={days} values={values} onChange={onChange} dashEmpty={dashEmpty} />;
  } else {
    // Every box is as wide as the longest figure in the row needs (12,500
    // steps is never cut off), at least 44px; a row that no longer fits
    // wraps onto a second line instead of squashing or scrolling.
    const chars = Math.max(1, ...days.map((d) => String(texts[d.key] ?? '').length));
    entry = (
      <div className="ds-logweek-days ds-logweek-days--boxes" style={{ '--days': days.length, '--chars': chars }}>
        {days.map((d) => (
          <label key={d.key} className={`ds-logweek-box${d.today ? ' ds-logweek--today' : ''}${dashEmpty && !(texts[d.key] ?? '') ? ' ds-logweek-box--empty' : ''}`}>
            <span aria-hidden="true">{d.box}</span>
            <input
              type="text"
              inputMode={decimals ? 'decimal' : 'numeric'}
              autoComplete="off"
              enterKeyHint="done"
              aria-label={`${name}, ${d.full}`}
              value={texts[d.key] ?? ''}
              disabled={d.later}
              onChange={(e) => {
                const next = decimals ? dropGrouping(e.target.value.trim()) : e.target.value.trim().replace(/,/g, '');
                const allowed = decimals ? /^[0-9]*[.,]?[0-9]*$/ : /^[0-9]*$/;
                if (allowed.test(next) && next.replace(/[.,]/, '').length <= 7) onChange(d.key, next);
              }}
              onBlur={() => onBlur?.(d.key)}
            />
          </label>
        ))}
      </div>
    );
  }
  return (
    <div className={`ds-log ds-logweek${kind === 'tick' ? ' ds-logweek--tick' : ''}${total ? ' ds-logweek--total' : ''}${onMore ? '' : ' ds-logweek--plain'}`}>
      <div className="ds-log-main">
        <div className="ds-log-name">{keepWords(name)}</div>
        {detail && <div className="ds-log-detail">{detail}</div>}
      </div>
      {kind === 'tick' && <div className="ds-log-entry">{entry}</div>}
      {onMore && <MoreButton label={moreLabel || `${name}: week, target and impact`} onClick={onMore} />}
      {kind !== 'tick' && <div className="ds-logweek-entry">{entry}</div>}
      {total && (
        <div className="ds-logweek-total">
          {total.label ? <span>{total.label}</span> : null}
          <strong className={total.good === true ? 'ds-logweek-total--good' : total.good === false ? 'ds-logweek-total--below' : undefined}>{total.value}</strong>
        </div>
      )}
      {progress != null && <Bar value={progress} />}
    </div>
  );
}
