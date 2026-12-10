import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loading, SlidePanel, Stat, StatGroup } from '../../components/design';
import { rowsOf } from '../../lib/coach/store';
import { firstName, possessive } from '../../lib/coach/model';
import { averageSince, belowStandard, comingUp, fromLastTime, isLink, joinStillOpen, lastSession, lengthPlace, prepLine, SESSION_KINDS, sharedReview, standardSince, whenWords, writeUpNow } from '../../lib/coach/day';
import { clientTimeWords, coachZoneOf } from '../../lib/coach/calendar';
import { deviceZone, isZone, sameZone, zonePlace } from '../../lib/time';
import { useBriefData } from '../../lib/coach/dayData';
import { saveAction } from '../../lib/coach/sessionActions';
import { reviewRows } from '../../lib/peakMoments/model';
import { Eye, Part, TextLink, useCoachPortal } from './parts';
import { useSay } from './sessionParts';
import { MovedInGoogle } from './calSync';
import { CANCEL_SESSION, CancelSessionFoot, CancelSessionStep, useCancelStep } from './cancelSession';
import './sessions.css';

// The brief before a call (Phase 6a run 2, step 4; M11's brief): the side
// panel, full screen on a phone. Top to bottom: the client's name, when and
// how long, the coach's pinned notes, then For this call (the client's own
// For next time), From last time (the actions that went with the last
// recap, each Done or Not yet, switched with a tap), Since last time (the
// average performance score), the debrief after a big moment when it is
// shared, Coming up (shared work peak moments in the next 14 days) and the
// coach's own note from last time. What the client shares is read as the
// brief opens and never kept; a part with nothing to show is left out.
// M11's "Sam emailed" line is email logging (run 4).

const PIN = <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 1.5l5 5-2.2.7-2.6 2.6.3 3.2-1 1L5.5 10.5 1.5 14.5M5.5 10.5L2 7l1-1 3.2.3 2.6-2.6z" /></svg>;

// A first visit's first screen holds no notes (the client's pinned ones, the coach's from last time): the brief waits
// for the rest, never shown without them (coach first screen run; functionality tester).
function BriefBody(props) {
  const { partial } = useCoachPortal();
  return partial ? <Loading label="Loading the brief" /> : <BriefContent {...props} />;
}

function BriefContent({ session, client }) {
  const { userId, coach, state, sessions, sessionActions, sessionNotes, todayKey } = useCoachPortal();
  const say = useSay();
  const first = firstName(client.name);
  const shared = useBriefData(client.user_id || null, todayKey);
  const last = lastSession(sessions, (s) => s.profile_id === client.id, session.starts_at);
  const pinned = rowsOf(state, 'client_notes').filter((n) => n.profile_id === client.id && n.coach_id === coach.id && n.pinned)
    .sort((a, b) => String(b.noted_on).localeCompare(String(a.noted_on))).slice(0, 3).reverse() // the newest three, oldest first (M11);
  const before = fromLastTime(sessionActions, last);
  const average = averageSince(shared.scores, last?.starts_at, todayKey);
  // The bar's grey band below the client's own standard, as their dashboard shows it (85 only when they have none).
  const standard = standardSince(shared.scores, last?.starts_at, todayKey);
  const review = sharedReview(shared.reviews, shared.moments, last?.starts_at, todayKey, client.name);
  const reviewLines = review ? reviewRows(review.moment.kind, review.review, []).rows.filter((r) => r.lines[0].text !== 'Skipped') : [];
  const coming = comingUp(shared.coming, todayKey);
  const note = last ? (sessionNotes.find((n) => n.session_id === last.id)?.next_time || '').trim() : '';

  const flip = (row) => {
    const next = { ...row.action, done_at: row.done ? null : new Date().toISOString() };
    say(() => saveAction(userId, next), 'Saved', () => saveAction(userId, row.action).catch(() => {}));
  };

  return (
    <>
      {pinned.length > 0 && (
        <div className="cc-pins cc-brief-pins" aria-label="Pinned notes, only you can see these">
          {pinned.map((n) => <p key={n.id}>{PIN}<span>{n.body}</span></p>)}
        </div>
      )}

      {shared.prep && (
        <Part title="For this call">
          <div className="cc-soft cc-brief-soft">
            <span className="cc-soft-label">{prepLine(client.name, shared.prep.noted_at, todayKey)}</span>
            <p>{shared.prep.body}</p>
          </div>
        </Part>
      )}

      {before.length > 0 && (
        <Part title="From last time">
          <div className="cc-brief-rows" role="list" aria-label="From last time">
            {before.map((row) => (
              <div key={row.action.id} role="listitem">
                <button type="button" className="cc-brief-row" aria-pressed={row.done} aria-label={`${row.action.title}, ${row.state.toLowerCase()}. Mark as ${row.done ? 'not yet done' : 'done'}`} onClick={() => flip(row)}>
                  <b>{row.action.title}</b>
                  <span className={`cc-line-state${row.done ? ' cc-line-state--good' : ''}`}>{row.state}</span>
                </button>
              </div>
            ))}
          </div>
        </Part>
      )}

      <Part title="Since last time">
        {average.value
          ? <StatGroup className="cc-stats cc-brief-stat"><Stat label={average.label} value={average.value} bar={parseInt(average.value, 10) / 100} barBand={belowStandard(average.value, standard) ? 'below' : undefined} /></StatGroup>
          : <p className="cc-quiet">{average.none}</p>}
        {review && (
          <div className="cc-soft cc-brief-soft">
            <span className="cc-soft-label">{review.line}</span>
            <dl className="cc-brief-dl">
              {reviewLines.map((r) => <div key={r.key}><dt>{r.label}</dt><dd>{r.lines[0].text}</dd></div>)}
            </dl>
          </div>
        )}
      </Part>

      {coming.length > 0 && (
        <Part title="Coming up">
          {coming.map((c) => <p key={c.key} className="cc-brief-coming">{c.words}</p>)}
        </Part>
      )}

      {note && (
        <Part title="Your note from last time" aside={<Eye sentence="Only you can see this." />}>
          <div className="cc-soft cc-brief-soft"><p>{note}</p></div>
        </Part>
      )}
    </>
  );
}

/**
 * The brief for one session. Today mounts it on the first click of a call
 * and keeps it mounted: a null `sessionId` is closed.
 * @param {{ sessionId: string|null, onClose: () => void, joinHref?: string|null }} props `joinHref`: the calendar item's own meeting link (run 3),  used when the session has none; `aside`: one more quiet link in the foot (the calendar's "Edit the call")
 */
/**
 * The panel's time line, under the client's name (follow-up 15, item 8): when, the client's own time when they are
 * elsewhere (time zone rules 5 and 6), and how long and where.
 */
function briefWhen(session, client, settings, todayKey, items = [], onTime = null) {
  const coachZone = coachZoneOf(settings, deviceZone());
  const theirs = isZone(client.time_zone) && !sameZone(client.time_zone, coachZone) ? `${clientTimeWords(session.starts_at, client.time_zone, coachZone)} time` : '';
  // B466 (cycle 35): beside the client's own time the coach's names its place too ("Fri 18 Dec, 10:00 Chicago time",
  // "16:00 UK time"), never a bare 10:00.
  const when = `${whenWords(session.starts_at, todayKey)}${theirs ? ` ${zonePlace(coachZone)} time` : ''}`;
  // Cycle 6 (08:35 answer 3): on the calendar the time is a tap that opens the call with its time picker open, as
  // Google Calendar's event lets you click its time.
  return (
    <span className="cc-brief-meta">
      {onTime ? <button type="button" className="cc-brief-time" aria-label={`${when}. Edit the time`} onClick={onTime}>{when}</button> : <span>{when}</span>}
      {theirs && <span>{theirs}</span>}<span>{lengthPlace(session, items)}</span>
    </span>
  );
}

export function BriefPanel({ sessionId, onClose, joinHref = null, aside = null, cancel = null, onTime = null }) {
  const { sessions, clients, calItems = [], settings, todayKey, now = null } = useCoachPortal();
  const step = useCancelStep(sessionId);
  const navigate = useNavigate();
  const live = sessionId ? sessions.find((s) => s.id === sessionId) || null : null;
  // What it showed stays while the panel slides away.
  const [session, setSession] = useState(live);
  useEffect(() => { if (live) setSession(live); }, [live]);
  // Gone while open (deleted in another tab): the panel closes.
  // (onClose is the opener's own; only the session going decides this.)
  useEffect(() => { if (sessionId && !live) onClose(); }, [sessionId, live]);
  const client = session ? clients.find((c) => c.id === session.profile_id) || null : null;
  if (!session || !client) return <SlidePanel open={false} onClose={onClose} title="Brief" />;
  const first = firstName(client.name);
  // The call's own calendar item (run 3): its Zoom link when the session has none, and whether it was moved in Google Calendar.
  const item = calItems.find((i) => i.session_id === session.id) || null;
  // B150 (cycle 7's sweep): Join on Zoom only until the session's end, as Google Calendar drops Join after the event;
  // once it has ended, its summary is waiting, so the panel offers Write it up (the summary flow) instead.
  const at = now || new Date();
  const join = joinStillOpen(session, at) ? [session.place, joinHref, item?.meeting_link].find((v) => isLink(v)) || null : null;
  const writeUp = writeUpNow(session, at);
  // Item 8: the panel says what it is in its small label ("Coaching session"), and the client's name is its title.
  const label = SESSION_KINDS[session.kind] || SESSION_KINDS.coaching;
  const confirming = Boolean(cancel) && step.open;
  return (
    <SlidePanel
      open={Boolean(live)}
      // Cycle 6 (04:25 answer 10): while Cancel the session asks, × returns to the session's panel.
      onClose={confirming ? step.stop : onClose}
      eyebrow={label}
      title={client.name}
      sub={briefWhen(session, client, settings, todayKey, calItems, onTime)}
      className="cc-brief"
      footer={confirming ? <CancelSessionFoot step={step} onCancel={async (tell) => { if (await cancel.onConfirm(tell)) onClose(); }} /> : (
        <div className="cc-panel-foot cc-brief-foot">
          <TextLink onClick={() => { onClose(); navigate(`/coach/clients/${client.id}`); }}>Open {possessive(first)} page</TextLink>
          {aside}
          {cancel && <TextLink onClick={step.start}>{CANCEL_SESSION}</TextLink>}
          {join && <a className="ds-btn ds-btn--outline ds-panel-go" href={join.trim()} target="_blank" rel="noreferrer">Join on Zoom</a>}
          {writeUp && <button type="button" className="ds-btn ds-btn--outline ds-panel-go" onClick={() => { onClose(); navigate(`/coach/sessions/${session.id}`); }}>Write it up</button>}
        </div>
      )}
    >
      {confirming
        ? <CancelSessionStep step={step} startsAt={session.starts_at} zone={coachZoneOf(settings, deviceZone())} name={client.name} />
        : (
          <>
            <MovedInGoogle item={item} />
            <BriefBody key={session.id} session={session} client={client} />
          </>
        )}
    </SlidePanel>
  );
}

export default BriefPanel;
