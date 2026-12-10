import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AddButton, Button, Dropdown, IconButton, SentenceInfo, SlidePanel, SwitchRow, TextBox, TextField, useToast } from '../../components/design';
import { zoneLabel } from '../../lib/time/index.js';
import { hoursZoneOf } from '../../lib/time/travelZone';
import { newId, saveRow } from '../../lib/coach/store';
import {
  BOOK_PATHS, BOOKING_HELP, BOOKING_LIMIT_ROWS, HOURS_NAMES, bookingLimits, CALL_TYPE_ROWS, callTypeLine, callTypeProblem, CUTOFF_CHOICES, cutoffHours, cutoffWords,
  hasOpenWeek, limitOptions, limitToSave, NO_LIMIT, typeLimitShown, typeLimitToSave, openLinksLine, publicLink, questionLabel, QUESTIONS_MAX, questionsToSave,
} from '../../lib/coach/calendar';
import WeekHours from './WeekHours';
import { InlineLink, TextLink } from './parts';
import { useCalendar } from './calendarParts';
import { copyWords, LinkPanel, useStartCallTypes } from './BookCall';
import { shownCallName } from '../../lib/callNames.js';
import './booking.css';

// Settings, Booking (Phase 6a run 3; M11's "setph"): how long before a session clients can still move or cancel it
// themselves, Open for calls every week, the limits every booking keeps to (a number editor each, written as numbers),
// each call type's own page (its length, the gaps either side, the notice needed, the calls a day, its questions and
// its link, with Copy) and the single-use links. Associates have their own.
//
// Follow-up 17 (Tim, 7 Dec): no reminder emails before sessions ("Clients rely on their calendar"), so the two
// reminder switches are gone; the cut-off (default 24 hours, picked from a short list as Calendly offers it; the
// database keeps to it, 099) and the weekly Open for calls pattern (the Calendly pattern: availability is a week that
// repeats, with one-off times still added on the week) take their place.

const SAVE_PROBLEM = 'That didn’t save. Check your connection and try again.';
const LIMIT_KEYS = { gap: 'gap', per_day: 'perDay', notice: 'notice', ahead: 'ahead' };
// B110 (cycle 7): every number here is picked from a short list (Calendly's and Google Calendar's booking settings),
// never a ±1 counter, and a pick saves at once with Undo, as the cut-off above does.

/** A help line's one sentence with its ⓘ (BOOKING_HELP; Explanations, 16 Nov). */
function Help({ part }) {
  const h = BOOKING_HELP[part];
  return <SentenceInfo explain={h.explain} helpKey={h.helpKey}>{h.line}</SentenceInfo>;
}

/** One call type's page, edited in the side panel. */
function CallTypePanel({ cal, type, onClose }) {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [problem, setProblem] = useState(null);
  const busy = useRef(false);
  useEffect(() => {
    if (!type) return;
    setD({ ...type, name: shownCallName(type.name), questions: (type.questions || []).map((q) => ({ id: q.id, label: questionLabel(q), kind: q.kind, required: q.required === true })) });
    setProblem(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type?.id]);
  if (!type || !d) return <SlidePanel open={false} onClose={onClose} title="Booking page" />;
  const set = (patch) => { setD((was) => ({ ...was, ...patch })); setProblem(null); };
  const link = publicLink(window.location.origin, BOOK_PATHS.page(type.page_key));
  const copy = async () => { const ok = await copyWords(link); toast.show(ok ? 'Link copied' : 'That didn’t copy. Select the link and copy it yourself.'); };
  const save = async () => {
    if (busy.current) return;
    const line = callTypeProblem(d);
    if (line) { setProblem(line); return; }
    busy.current = true;
    const next = { ...type, ...Object.fromEntries(CALL_TYPE_ROWS.map((r) => [r.key, typeLimitToSave(r, d[r.key])])), name: d.name.trim() === shownCallName(type.name) ? type.name : d.name.trim(), description: String(d.description || '').trim() || null, active: d.active !== false, questions: questionsToSave(d.questions, newId) };
    try {
      const status = await saveRow(cal.userId, 'coach_call_types', next);
      toast.saved({ message: status === 'queued' ? 'Will sync' : 'Saved', long: true, onUndo: () => saveRow(cal.userId, 'coach_call_types', type).catch(() => {}) });
      onClose();
    } catch { setProblem(SAVE_PROBLEM); } finally { busy.current = false; }
  };
  return (
    <SlidePanel draftKey={`booking-page:${type.key || type.id}`} open onClose={onClose} title={`${shownCallName(type.name)} page`} footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" className="ds-panel-go" onClick={save}>Save</Button></div>}>
      <div className="cc-field"><TextBox lines="one" label="Name" value={d.name} maxLength={80} onChange={(v) => set({ name: v })} /></div>
      <div className="cc-field"><TextBox label="A line under the name" value={d.description || ''} maxLength={300} onChange={(v) => set({ description: v })} /></div>
      {CALL_TYPE_ROWS.map((r) => (
        <div key={r.key} className="cc-field" data-limit={r.key}>
          <Dropdown label={r.label} options={limitOptions(r.key, d[r.key])} value={typeLimitShown(r, d[r.key])} onChange={(v) => set({ [r.key]: typeLimitToSave(r, v) })} />
        </div>
      ))}
      <div className="cc-field">
        <span className="cc-field-label">Questions before booking</span>
        {d.questions.map((q, i) => (
          // eslint-disable-next-line react/no-array-index-key
          <div key={i} className="cc-book-question">
            <TextBox lines="one" ariaLabel={`Question ${i + 1}`} value={q.label} maxLength={200} onChange={(v) => set({ questions: d.questions.map((x, j) => (j === i ? { ...x, label: v } : x)) })} />
            <IconButton label={`Remove question ${i + 1}`} onClick={() => set({ questions: d.questions.filter((_, j) => j !== i) })} />
          </div>
        ))}
        {d.questions.length < QUESTIONS_MAX && <AddButton onClick={() => set({ questions: [...d.questions, { label: '', kind: 'long', required: false }] })}>Add question</AddButton>}
      </div>
      <div className="cc-field cc-todo-switch"><SwitchRow label="Open for booking" note="Switched off, the page says it’s closed." checked={d.active !== false} onChange={(on) => set({ active: on })} /></div>
      <div className="cc-field"><TextField label="Its link" value={link} readOnly onFocus={(e) => e.target.select()} onChange={() => {}} /></div>
      <div className="cc-acts"><TextLink onClick={copy}>Copy link</TextLink></div>
      {problem && <p className="cc-problem" role="alert">{problem}</p>}
    </SlidePanel>
  );
}

export default function BookingSettings() {
  const cal = useCalendar();
  const navigate = useNavigate();
  const toast = useToast();
  useStartCallTypes(cal);
  const { settings, coachZone, todayKey } = cal;
  const booking = settings.booking || {};
  const [editing, setEditing] = useState(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const set = async (next) => {
    try {
      const status = await saveRow(cal.userId, 'coach_settings', { ...settings, booking: next });
      toast.saved({ message: status === 'queued' ? 'Will sync' : 'Saved', long: true, onUndo: () => saveRow(cal.userId, 'coach_settings', { ...settings, booking }).catch(() => {}) });
    } catch (error) { toast.error(SAVE_PROBLEM); throw error; }
  };
  const limits = bookingLimits(settings);
  const copy = async (t) => { const ok = await copyWords(publicLink(window.location.origin, BOOK_PATHS.page(t.page_key))); toast.show(ok ? 'Link copied' : 'That didn’t copy. Open Edit and copy it there.'); };
  const type = editing ? cal.callTypes.find((t) => t.id === editing) || null : null;
  return (
    <>
      <p className="cc-small-label">Moving and cancelling</p>
      <div className="cc-field" data-field="cutoff">
        <Dropdown
          label="Clients can move or cancel a session themselves"
          options={CUTOFF_CHOICES.map((h) => ({ value: String(h), label: cutoffWords(h) }))}
          value={String(cutoffHours(settings))}
          onChange={(v) => set({ ...booking, cutoff_hours: Number(v) }).catch(() => {})}
        />
      </div>
      {/* Two help lines (NEXT.md 10 Dec 09:22 answer 3): one sentence, the rest behind the ⓘ (BOOKING_HELP). */}
      <p className="cc-note" data-help="cutoff"><Help part="cutoff" /></p>

      {/* Follow-up 18 (Tim, 7 Dec: "counts as busy for booking if Tim chooses"): off unless chosen; read by 102's free times. */}
      <div className="cc-field cc-todo-switch" data-field="todos-busy">
        <SwitchRow
          label="To-dos with a time count as busy"
          note="Booking pages and links won’t offer a time you’ve given a to-do."
          checked={Boolean(booking.todos_busy)}
          onChange={(on) => set({ ...booking, todos_busy: on }).catch(() => {})}
        />
      </div>

      <WeekHours
        title="Open for calls every week"
        hours={booking.open_hours || {}}
        off="Not open"
        zoneLabel={zoneLabel(hoursZoneOf(cal.settings, coachZone))}
        note={hasOpenWeek(settings) ? 'Your booking pages offer these times every week, less anything busy, as well as any times you add on the week.' : 'Set the times your booking pages offer every week, or add one-off times on the week.'}
        onSave={(next) => set({ ...booking, open_hours: next })}
      />

      <p className="cc-small-label">Limits</p>
      <p className="cc-note" data-limits-note data-help="limits"><Help part="limits" /></p>
      {BOOKING_LIMIT_ROWS.map((row) => (
        <div key={row.key} className="cc-field" data-limit={row.key}>
          <Dropdown
            label={row.label}
            options={limitOptions(row.key, limits[LIMIT_KEYS[row.key]])}
            value={row.key === 'per_day' && limits.perDay == null ? NO_LIMIT : String(limits[LIMIT_KEYS[row.key]])}
            onChange={(v) => set(limitToSave(booking, row.key, v)).catch(() => {})}
          />
        </div>
      ))}

      <p className="cc-small-label">Pages and links</p>
      {cal.callTypes.map((t) => (
        <div key={t.id} className="cc-setrow">
          <span className="cc-setrow-label">{shownCallName(t.name)} page</span>
          <span className="cc-setrow-value">{t.active === false ? 'Closed' : callTypeLine(t)}</span>
          <span className="cc-setrow-acts">
            <TextLink aria-label={`Copy the ${shownCallName(t.name)} page’s link`} onClick={() => copy(t)}>Copy link</TextLink>
            <Button variant="text" aria-label={`Edit ${shownCallName(t.name)} page`} onClick={() => setEditing(t.id)}>Edit</Button>
          </span>
        </div>
      ))}
      <div className="cc-setrow">
        <span className="cc-setrow-label">Single-use links</span>
        <span className="cc-setrow-value">{openLinksLine(cal.bookingLinks, todayKey)}</span>
        <Button variant="text" aria-label="Make a single-use link" onClick={() => setLinkOpen(true)}>Make one</Button>
      </div>
      {/* One help line (09:22 answer 3): which times the pages offer, the rest behind the ⓘ; with no Open for calls
          block ahead the pages have nothing to offer, so that line takes its place, with its way on (P11). */}
      {!hasOpenWeek(settings) && !(cal.openBlocks || []).some((b) => new Date(b.ends_at) > new Date())
        ? <p className="cc-note" data-help="pages"><SentenceInfo explain={BOOKING_HELP.pages.explain} helpKey={BOOKING_HELP.pages.helpKey}>{HOURS_NAMES.noOpenTimesShort}</SentenceInfo> <InlineLink onClick={() => navigate('/coach/calendar/open')}>Add one-off times on the week</InlineLink></p>
        : <p className="cc-note" data-help="pages"><Help part="pages" /></p>}

      <CallTypePanel cal={cal} type={type} onClose={() => setEditing(null)} />
      <LinkPanel cal={cal} open={linkOpen} start={null} onClose={() => setLinkOpen(false)} />
    </>
  );
}
