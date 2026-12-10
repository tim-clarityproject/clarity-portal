import { useEffect, useId, useState } from 'react';
import { Button, Checkbox, ErrorMessage, IconButton, MonthPicker, TimePick } from '../../components/design';
import {
  addDate, addDateSpan, addSpan, copyMonday, removeDate, removeDateSpan, removeSpan, setDateOff, setDateSpan, setOn, setSpan, WEEK, WEEK_WORDS, weekChanged, weekDraft, weekProblems, weekToSave,
} from '../../lib/coach/weekHours';
import { dayKeyWords } from '../../lib/time/index.js';
import { TextLink } from './parts';
import './weekHours.css';

// The weekly hours editor (follow-up 15, item 9; Tim, 7 Dec, 13:07): one row a day with its name once, a switch
// ("Not working" or "No bookings" when off), Starts and Ends picked in 15-minute steps (the one time picker, TimePick:
// Google Calendar's list on a laptop and a phone alike; T4, cycle 5), "Add another time" for a split day, "Copy Monday to weekdays" under Monday, and one Save for the whole week.
// The times are the coach's own, named once under the heading. Every rule is weekHours.js's.

/**
 * @param {{ title: string, hours: object, off: string, zoneLabel: string, onSave: (saved: object) => Promise<unknown> }} props
 *   `hours`: what is saved now (or what it starts from), `off`: "Not working" or "No bookings"
 */
// B401 (NEXT.md 10 Dec 00:22 point 3, called B392 there): while the coach is away with the hours left home, the first
// block's heading is followed by the one away line ("You're using Chicago time while you're away. Your hours stay on UK
// time."), and "Times are in UK time." shows only where the away line doesn't (`away`: the line, or '' for a later block).
export default function WeekHours({ title, hours, off, zoneLabel, onSave, note = null, today = null, away = null }) {
  const [draft, setDraft] = useState(() => weekDraft(hours));
  // B194: "Add date-specific hours" opens the month picker; a date picked joins the list under the week.
  const [picking, setPicking] = useState(false);
  const [taken, setTaken] = useState(false);
  const todayKey = today || new Intl.DateTimeFormat('en-CA').format(new Date());
  const dayWords = (d) => dayKeyWords(d, { year: true, today: todayKey });
  const [tried, setTried] = useState(false);
  const [copied, setCopied] = useState(false);
  const key = JSON.stringify(hours || null);
  useEffect(() => { setDraft(weekDraft(hours)); setTried(false); setPicking(false); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [key]);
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
      {away ? <p className="cc-note cc-wh-zone" data-hours-away>{away}</p>
        : away === '' ? null : <p className="cc-note cc-wh-zone">{WEEK_WORDS.zone(zoneLabel)}</p>}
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
                {problems[`${day}:${i}`] && (tried || i > 0 || s.to <= s.from || problems[`${day}:${i}`] === WEEK_WORDS.quarters) && <ErrorMessage>{problems[`${day}:${i}`]}</ErrorMessage>}
              </div>
            ))}
            {d.on && <div className="cc-acts cc-wh-acts"><TextLink aria-label={`${WEEK_WORDS.addTime}, ${name}, ${title}`} onClick={() => setDraft(addSpan(draft, day))}>{WEEK_WORDS.addTime}</TextLink></div>}
            {day === 'mon' && <div className="cc-acts cc-wh-acts"><TextLink aria-label={`${WEEK_WORDS.copyMonday}, ${title}`} onClick={() => { setDraft(copyMonday(draft)); setCopied(true); }}>{WEEK_WORDS.copyMonday}</TextLink></div>}
            {day === 'mon' && copied && <p className="cc-note" role="status">{WEEK_WORDS.copied}</p>}
          </div>
        );
      })}
      {/* B194 (NEXT.md 9 Dec 07:22): one date's own hours, as Calendly's "Date-specific hours": the date from the month
          picker, then the same Starts and Ends (or Unavailable all day). Only today and later are shown. */}
      {Object.keys(draft.dates || {}).some((d) => d >= todayKey) && <p className="cc-small-label cc-wh-dates-label">{WEEK_WORDS.dates}</p>}
      {Object.entries(draft.dates || {}).filter(([d]) => d >= todayKey).map(([d, v]) => {
        const name = dayWords(d);
        return (
          <div key={d} className="cc-wh-day cc-wh-date" role="group" aria-label={name}>
            <div className="cc-wh-head">
              <span className="cc-wh-name">{name}</span>
              <IconButton label={`Remove ${name}’s own hours`} onClick={() => setDraft(removeDate(draft, d))} />
            </div>
            <Checkbox checked={v.off} onChange={(on) => setDraft(setDateOff(draft, d, on))}>{WEEK_WORDS.unavailable}</Checkbox>
            {!v.off && v.spans.map((x, i) => (
              <div key={i} className="cc-wh-span">
                <div className="cc-wh-times">
                  <TimePick label={WEEK_WORDS.starts} value={x.from} onChange={(t) => setDraft(setDateSpan(draft, d, i, 'from', t))} />
                  <TimePick label={WEEK_WORDS.ends} value={x.to} onChange={(t) => setDraft(setDateSpan(draft, d, i, 'to', t))} />
                  {i > 0 && <IconButton label={`Remove ${name}’s time from ${x.from}`} onClick={() => setDraft(removeDateSpan(draft, d, i))} />}
                </div>
                {problems[`date:${d}:${i}`] && <ErrorMessage>{problems[`date:${d}:${i}`]}</ErrorMessage>}
              </div>
            ))}
            {!v.off && <div className="cc-acts cc-wh-acts"><TextLink aria-label={`${WEEK_WORDS.addTime}, ${name}, ${title}`} onClick={() => setDraft(addDateSpan(draft, d))}>{WEEK_WORDS.addTime}</TextLink></div>}
          </div>
        );
      })}
      <div className="cc-acts cc-wh-acts">
        <TextLink aria-label={`${WEEK_WORDS.addDate}, ${title}`} aria-expanded={picking} onClick={() => { setPicking(!picking); setTaken(false); }}>{WEEK_WORDS.addDate}</TextLink>
      </div>
      {picking && (
        <MonthPicker today={todayKey} allowed={(k) => k >= todayKey} label={`${WEEK_WORDS.whichDate} ${title}`}
          onSelect={(k) => { const made = addDate(draft, k); setTaken(made.taken); if (!made.taken) { setDraft(made.draft); setPicking(false); } }} />
      )}
      {taken && <ErrorMessage>{WEEK_WORDS.dateTaken}</ErrorMessage>}
      {note && <p className="cc-note">{note}</p>}
      {changed && <div className="cc-acts cc-wh-save"><Button variant="outline" onClick={save}>{WEEK_WORDS.save}</Button></div>}
    </section>
  );
}
