import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, Row, Rows, useToast } from '../../components/design';
import { COACH_TODAY } from '../../content/pageLines/coach';
import { eventTarget, eventTitle, inTitle, todayEvents } from '../../lib/coach/events';
import { whenWords } from '../../lib/coach/day';
import { saveRows } from '../../lib/coach/store';
import { dayWords } from '../../lib/coach/model';
import { parseDbTimestamp } from '../../lib/dateFormatter';
import { clockOfInstant, dayOfInstant } from '../../lib/time/index.js';
import { useCoachPortal } from './parts';

// What's happened (follow-up 17, item 6; Tim, 7 Dec 2026: "In the portal only. No emails to Tim about events"): the
// coach's notifications on Today, Gmail's pattern for what's new. Each row is the event's own title ("Sam Rivers moved
// a session", "Harbour Rowing settled invoice CLARITY-0142"), its quiet detail and when, newest first; a new one has the
// dot. Opening one marks it read and opens what it's about (the session's panel, the client, the invoice); any kind the
// database adds later shows by its own title. The bell keeps the whole list ("Show all").

/** When, on the coach's own clock: "09:40" today, else the day's words with the time. */
function when(at, todayKey) {
  const d = parseDbTimestamp(at);
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '';
  const key = dayOfInstant(d);
  return key === todayKey ? clockOfInstant(d) : `${dayWords(key, todayKey)}, ${clockOfInstant(d)}`;
}

export function eventsHeading(unread) {
  if (!unread) return COACH_TODAY.eventsLabel;
  return <>{COACH_TODAY.eventsLabel}<span aria-hidden="true">{' · '}</span><span className="ds-sr">, </span>{unread}</>;
}

export default function EventsCard({ todayKey, onBrief, onAll }) {
  const { userId, notifications = [], sessions = [], bookings = [], callTypes = [], partial, agreements = [], leads = [] } = useCoachPortal();
  const navigate = useNavigate();
  const toast = useToast();
  const { rows, more, unread } = useMemo(() => todayEvents(notifications, { todayKey }), [notifications, todayKey]);
  // Nothing new and nothing today: the card steps aside, so Today stays calm.
  if (partial || rows.length === 0) return null;
  const open = (n) => {
    if (!n.read_at) saveRows(userId, [['coach_notifications', { ...n, read_at: new Date().toISOString() }]]).catch(() => toast.error('That didn’t save. Check your connection and try again.'));
    const target = eventTarget(n, { sessions, agreements, leads });
    if (target?.brief) onBrief(target.brief);
    else if (target?.to) navigate(target.to);
  };
  return (
    <Card
      label={eventsHeading(unread)}
      className="cc-part cc-today-events"
      data-events-card=""
      link={more > 0 ? { children: COACH_TODAY.eventsAll, 'aria-label': 'Show all notifications', onClick: onAll } : undefined}
    >
      <Rows label="What’s happened" className="cc-today-eventrows">
        {rows.map((n) => ({ ...n, title: eventTitle(n, { bookings, sessions, callTypes, when: (at) => inTitle(whenWords(at, todayKey)) }) })).map((n) => (
          <Row
            key={n.id}
            name={n.title}
            sub={n.detail || undefined}
            value={when(n.created_at, todayKey)}
            dot={!n.read_at}
            onClick={() => open(n)}
            label={`${n.read_at ? '' : 'New. '}${n.title}`}
            className="cc-today-event"
            data-event-row={n.kind || 'other'}
            data-event-id={n.id}
          />
        ))}
      </Rows>
    </Card>
  );
}
