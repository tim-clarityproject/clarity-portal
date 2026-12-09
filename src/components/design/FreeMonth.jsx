import { useState } from 'react';
import Chevron from './Chevron';
import DisclosureArrow from './DisclosureArrow';
import { MonthGrid, monthTitle } from './Blocks';
import { MONTH_NAMES } from './dates';
import { monthsBetween, stepMonth } from './freeMonths';

// Picking a day to book (cycle 6, NEXT.md 8 Dec 08:35 answer 3: "never make people hunt or retry"), one part for the
// coach's Book a call, My coaching, the one-click booking link and the public booking pages:
//   - the month as the one grid (MonthGrid picker: the chosen day filled, today a ring; B255, cycle 26), days with no
//     free time greyed and not pickable (Calendly);
//   - previous and next month at the right, as before;
//   - the month's name is itself a button that shows every month in reach as answer boxes, so any month is one tap
//     away (Google Calendar's mini calendar), a month with no free day greyed too.
// `month` 'YYYY-MM-01'; `firstMonth`, `lastMonth` the months in reach; `available(dayKey)` whether a day has a free
// time; `monthHas(monthKey)` whether a month has one (all in reach when left out); `onMonth(monthKey)`.
export default function FreeMonth({ month, onMonth, firstMonth, lastMonth, today, selected = null, available, monthHas = null, onSelect, label, headingLevel = 2 }) {
  const [months, setMonths] = useState(false);
  const title = monthTitle(month);
  const Heading = `h${headingLevel}`;
  const go = (m) => { setMonths(false); onMonth(m); };
  const list = monthsBetween(firstMonth, lastMonth);
  const prev = stepMonth(month, -1);
  const next = stepMonth(month, 1);
  return (
    <div className="ds-freemonth">
      <div className="ds-freemonth-bar">
        <Heading className="ds-q ds-freemonth-h">
          <button type="button" className="ds-freemonth-title" aria-expanded={months} aria-label={`${title}. Choose another month`} onClick={() => setMonths(!months)}>
            <span className="ds-freemonth-words">{title}<DisclosureArrow open={months} /></span>
          </button>
        </Heading>
        {!months && (
          <div className="ds-freemonth-nav">
            <button type="button" className="ds-btn ds-btn--outline ds-btn--square" aria-label="Previous month" disabled={prev < firstMonth} onClick={() => onMonth(prev)}><Chevron direction="left" /></button>
            <button type="button" className="ds-btn ds-btn--outline ds-btn--square" aria-label="Next month" disabled={next > lastMonth} onClick={() => onMonth(next)}><Chevron direction="right" /></button>
          </div>
        )}
      </div>
      {months ? (
        <div className="ds-choices ds-freemonth-months" role="group" aria-label="Choose a month">
          {list.map((m) => {
            const has = monthHas ? monthHas(m) : true;
            const [y, mm] = m.split('-').map(Number);
            const short = `${MONTH_NAMES[mm - 1].slice(0, 3)} ${y}`;
            return (
              <button key={m} type="button" className="ds-answer ds-answer--box" aria-pressed={m === month} disabled={!has} aria-label={`${monthTitle(m)}${has ? '' : ', no free times'}`} onClick={() => go(m)}>{short}</button>
            );
          })}
        </div>
      ) : (
        <MonthGrid picker month={month} today={today} selected={selected} available={available} onSelect={(k) => { if (available(k)) onSelect(k); }} label={label || title} />
      )}
    </div>
  );
}
