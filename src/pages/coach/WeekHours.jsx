import { useEffect, useId, useState } from 'react';
import { Button, Dropdown, ErrorMessage, IconButton, useIsPhone } from '../../components/design';
import {
  addSpan, copyMonday, QUARTERS, removeSpan, setOn, setSpan, WEEK, WEEK_WORDS, weekChanged, weekDraft, weekProblems, weekToSave,
} from '../../lib/coach/weekHours';
import { TextLink } from './parts';
import './weekHours.css';

// The weekly hours editor (follow-up 15, item 9; Tim, 7 Dec, 13:07): one row a day with its name once, a switch
// ("Not working" or "No bookings" when off), Starts and Ends picked in 15-minute steps (the phone's own picker on a
// phone), "Add another time" for a split day, "Copy Monday to weekdays" under Monday, and one Save for the whole week.
// The times are the coach's own, named once under the heading. Every rule is weekHours.js's.

/** One time: the portal's drop-down on a laptop, the phone's own picker on a phone. */
export function TimePick({ label, value, onChange }) {
  const phone = useIsPhone();
  const id = useId();
  const options = QUARTERS.map((t) => ({ value: t, label: t }));
  if (!phone) return <Dropdown label={label} options={options} value={value} onChange={onChange} />;
  return (
    <div className="cc-wh-native">
      <label htmlFor={id} className="cc-wh-native-label">{label}</label>
      <select id={id} className="cc-wh-select" value={value} onChange={(e) => onChange(e.target.value)}>
        {QUARTERS.map((t) => <option key={t} value={t}>{t}</option>)}
      </select>
    </div>
  );
}

/**
 * @param {{ title: string, hours: object, off: string, zoneLabel: string, onSave: (saved: object) => Promise<unknown> }} props
 *   `hours`: what is saved now (or what it starts from), `off`: "Not working" or "No bookings"
 */
export default function WeekHours({ title, hours, off, zoneLabel, onSave, note = null }) {
  const [draft, setDraft] = useState(() => weekDraft(hours));
  const [tried, setTried] = useState(false);
  const [copied, setCopied] = useState(false);
  const key = JSON.stringify(hours || null);
  useEffect(() => { setDraft(weekDraft(hours)); setTried(false); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [key]);
  const problems = weekProblems(draft);
  const changed = weekChanged(draft, hours);
  const save = async () => {
    setTried(true);
    if (Object.keys(problems).length) return;
    await onSave(weekToSave(draft));
    setCopied(false);
  };
  const headId = useId();
  return (
    <section className="cc-wh" aria-labelledby={headId}>
      <p id={headId} className="cc-small-label">{title}</p>
      <p className="cc-note cc-wh-zone">{WEEK_WORDS.zone(zoneLabel)}</p>
      {WEEK.map(([day, name]) => {
        const d = draft[day];
        return (
          <div key={day} className="cc-wh-day" role="group" aria-label={name}>
            <div className="cc-wh-head ds-switch-tap" onClick={(e) => { if (!e.target.closest('button')) setDraft(setOn(draft, day, !d.on)); }}>
              <span className="cc-wh-name">{name}</span>
              <span className="cc-wh-state">{d.on ? '' : off}</span>
              <button type="button" role="switch" className="ds-switch" aria-checked={d.on} aria-label={`${name}: ${d.on ? 'on' : off}`} onClick={() => setDraft(setOn(draft, day, !d.on))} />
            </div>
            {d.on && d.spans.map((s, i) => (
              <div key={i} className="cc-wh-span">
                <div className="cc-wh-times">
                  <TimePick label={WEEK_WORDS.starts} value={s.from} onChange={(v) => setDraft(setSpan(draft, day, i, 'from', v))} />
                  <TimePick label={WEEK_WORDS.ends} value={s.to} onChange={(v) => setDraft(setSpan(draft, day, i, 'to', v))} />
                  {i > 0 && <IconButton label={`Remove ${name}’s time from ${s.from}`} onClick={() => setDraft(removeSpan(draft, day, i))} />}
                </div>
                {problems[`${day}:${i}`] && (tried || i > 0 || s.to <= s.from) && <ErrorMessage>{problems[`${day}:${i}`]}</ErrorMessage>}
              </div>
            ))}
            {d.on && <div className="cc-acts cc-wh-acts"><TextLink aria-label={`${WEEK_WORDS.addTime}, ${name}, ${title}`} onClick={() => setDraft(addSpan(draft, day))}>{WEEK_WORDS.addTime}</TextLink></div>}
            {day === 'mon' && <div className="cc-acts cc-wh-acts"><TextLink aria-label={`${WEEK_WORDS.copyMonday}, ${title}`} onClick={() => { setDraft(copyMonday(draft)); setCopied(true); }}>{WEEK_WORDS.copyMonday}</TextLink></div>}
            {day === 'mon' && copied && <p className="cc-note" role="status">{WEEK_WORDS.copied}</p>}
          </div>
        );
      })}
      {note && <p className="cc-note">{note}</p>}
      {changed && <div className="cc-acts cc-wh-save"><Button variant="outline" onClick={save}>{WEEK_WORDS.save}</Button></div>}
    </section>
  );
}
