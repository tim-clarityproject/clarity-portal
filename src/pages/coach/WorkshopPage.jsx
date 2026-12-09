import { copyText } from '../../lib/copyText';
import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { idFromAddress } from '../../lib/coach/address';
import { AddButton, Addressed, Button, Checkbox, Chevron, DatePicker, Row, InlineChoice, PageOpening, SlidePanel, Stat, StatGroup, SwitchRow, TextBox, TextField, TimePick, useIsPhone, useToast } from '../../components/design';
import { dayKeyWords, deviceZone, instantAt, isZone, wallClock } from '../../lib/time/index.js';
import { askNoticesSoon } from '../../lib/coach/noticeAsk';
import { useInviteNoticesReady, usePasteConfirmReady, usePlaceCancelReady } from '../../lib/coach/inviteReady';
import { EMAIL_CONFIRMATION, EMAIL_CONFIRMATION_NOTE, heldPlaces, pastedRows, waitingInOrder, WORKSHOP_KEPT, workshopEndings } from '../../lib/coach/workshopPlaces';
import {
  ATTENDEES_TOLD, CANCEL_WORKSHOP, CANCELLED_TOAST, cancelWorkshopLine, CONFIRMATION_ROW, joinLinkOf, movedToast, workshopAudience,
} from '../../lib/coach/inviteNotice';
import { workshopLine } from '../../content/pageLines/coach';
import { supabase } from '../../lib/supabase';
import { coachReadyNow, newId, removeRow, rowsOf, saveRow, saveRows } from '../../lib/coach/store';
import { followUpWords, NEEDS_049, sendWorkshopFollowUp } from '../../lib/coach/actions';
import { clean, parsePeople, workshopCounts, workshopEmailRows, workshopIsPast } from '../../lib/coach/model';
import { Back, Line, SettingRow, TextLink, useCoachPortal, Part } from './parts';
import { workshopDayWords, workshopWhenForCoach } from './workshopWords';
import { coachZoneOf } from '../../lib/coach/calendar';
import './leftovers.css';
import { countFigure, countWords } from '../../lib/coach/numbers';
import { ANSWERS_LABEL, attendeeAnswers, attendeeCsv, attendeeFileName, CANCEL_PLACE, cancelPlaceRow, cancelPlaceTitle, DOWNLOAD_LIST, DOWNLOAD_NOTE, joinedWords, noAnswersWords, PLACE_CANCELLED, tellPlaceWords } from '../../lib/coach/workshopAttendees';

// A workshop (M11): the page before and after the day. Registration with
// its public page, questions, capacity and a waiting list; reminders;
// attendance ticked on the day; materials; the follow-up; and a short
// survey the day after. Attendees are emails, not clients, pasted with the
// same parser as "Who's invited?". Nothing here sends by itself.

// B286: the downloaded list, as the Network's export saves its file.
function downloadText(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const KINDS = [{ value: 'short', label: 'Short answer' }, { value: 'long', label: 'Long answer' }];
const SAVE_PROBLEM = 'That didn’t save. Check your connection and try again.';

export default function WorkshopPage() {
  const id = idFromAddress(useParams().id); // any case in the address (tidy follow-up 4)
  const navigate = useNavigate();
  const toast = useToast();
  const isPhone = useIsPhone();
  const { userId, state, workshops, organisations, settings, now } = useCoachPortal();
  const workshop = workshops.find((w) => w.id === id) || null;
  const [panel, setPanel] = useState(null);
  const [pasted, setPasted] = useState('');
  // Luma's import: "Email them the confirmation" starts ticked on the paste step (04:25 answer 6; 135).
  const [tellPasted, setTellPasted] = useState(true);
  const [question, setQuestion] = useState(null);
  const [problem, setProblem] = useState(null);
  const [followUp, setFollowUp] = useState(null);
  const [all, setAll] = useState(false);
  const [when, setWhen] = useState(null);
  // B286: the person a Who's coming row opens (Eventbrite's attendee details), by id so a save shows at once.
  const [personId, setPersonId] = useState(null);
  const fileRef = useRef(null);
  const sending = useRef(false);
  // 106: the server emails each registrant (a confirmation, a move, a cancel), so the page says so and offers Cancel.
  const told = useInviteNoticesReady();
  const confirmKnown = usePasteConfirmReady();
  // B286 (173): Cancel their place, with "Email [name] to say their place is cancelled" ticked (Eventbrite's attendee cancel).
  const placeTellKnown = usePlaceCancelReady();
  const [cancelling, setCancelling] = useState(null);
  const [tellPlace, setTellPlace] = useState(true);
  if (!workshop) {
    return <div className="cc-page"><div className="cc-col"><Back onClick={() => navigate('/coach/clients?tab=workshops')} /><PageOpening title="Workshop" line="This workshop isn’t here any more." /></div></div>;
  }
  const attendees = rowsOf(state, 'workshop_attendees').filter((a) => a.workshop_id === workshop.id && a.status !== 'cancelled').sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
  const materials = rowsOf(state, 'workshop_materials').filter((m) => m.workshop_id === workshop.id);
  const answers = rowsOf(state, 'workshop_survey_answers').filter((s) => s.workshop_id === workshop.id);
  const counts = workshopCounts(attendees, workshop.capacity);
  const past = workshopIsPast(workshop);
  const org = organisations.find((o) => o.id === workshop.organisation_id);
  const registered = attendees.filter((a) => a.status === 'registered');
  const waiting = waitingInOrder(attendees);
  const done = async (work, message = 'Saved', onUndo) => {
    try { const status = await work(); toast.saved({ message: status === 'queued' ? 'Will sync' : message, onUndo, long: true }); return true; } catch (error) { toast.error(error?.message || SAVE_PROBLEM); return false; }
  };
  const save = (change, message) => done(() => saveRow(userId, 'workshops', { ...workshop, ...change }), message, () => saveRow(userId, 'workshops', workshop));
  // 16:22 answer 10: the place's time, then the coach's own (Settings › Time zones, else the device's; rule 12).
  const coachZone = coachZoneOf(settings, deviceZone());
  const pageAddress = `${window.location.origin}/workshop/${workshop.page_key}`;
  // The day and times, edited in the workshop's own zone, picked (Google Calendar's pattern); a cancel, with one check.
  const zone = isZone(workshop.time_zone) ? workshop.time_zone : 'Europe/London';
  const cancelled = Boolean(workshop.cancelled_at);
  const audience = workshopAudience(attendees);
  // Delete never tells nobody silently: while anyone is registered or waiting, only Cancel the workshop (04:25 answer 6).
  // Cycle 8: one that has happened with people in it is archived as a record, never deleted (workshopEndings).
  const endings = workshopEndings({ workshop, audience: audience.length, registered: heldPlaces(attendees), told });
  const openWhen = () => {
    const a = workshop.starts_at ? wallClock(workshop.starts_at, zone) : null;
    const b = workshop.ends_at ? wallClock(workshop.ends_at, zone) : null;
    setWhen({ day: a?.date || '', from: a?.time || '09:30', to: b?.time || '12:30' });
    setProblem(null);
    setPanel('when');
  };
  const saveWhen = async () => {
    if (!when.day) { setProblem('Choose its day to carry on.'); return; }
    if (when.to <= when.from) { setProblem('The end time comes after the start.'); return; }
    const starts = instantAt(when.day, when.from, zone);
    if (starts.getTime() <= Date.now()) { setProblem('Choose a time that’s still to come.'); return; }
    const change = { starts_at: starts.toISOString(), ends_at: instantAt(when.day, when.to, zone).toISOString() };
    if (change.starts_at === new Date(workshop.starts_at).toISOString() && change.ends_at === new Date(workshop.ends_at).toISOString()) { setPanel(null); return; }
    const ok = await done(() => saveRow(userId, 'workshops', { ...workshop, ...change }), told ? movedToast(audience.length) : 'Saved', () => saveRow(userId, 'workshops', workshop));
    if (ok) { setPanel(null); if (told) askNoticesSoon(); }
  };
  const cancelWorkshop = async () => {
    const ok = await done(() => saveRow(userId, 'workshops', { ...workshop, cancelled_at: new Date().toISOString(), registration_open: false, remind_day_before: false, remind_hour_before: false }),
      audience.length ? CANCELLED_TOAST : 'Cancelled', () => saveRow(userId, 'workshops', workshop));
    if (ok) { setPanel(null); askNoticesSoon(); }
  };
  const copy = async (text, said) => { if (await copyText(text)) toast.show(said); else { toast.show('That didn’t copy. Select the address and copy it yourself.'); } };

  const preview = parsePeople(pasted);
  const have = new Set(attendees.map((a) => a.email));
  const fresh = preview.people.filter((p) => !have.has(p.email));
  const addAttendees = async () => {
    if (!fresh.length) { setProblem(preview.people.length ? 'Everyone in this list is already here.' : 'Paste names and emails to carry on.'); return; }
    const tick = told && confirmKnown && !past && !cancelled;
    const rows = pastedRows(fresh, { workshopId: workshop.id, left: counts.left, confirm: !tick || tellPasted, confirmKnown: tick, makeId: newId });
    if (await done(() => saveRows(userId, rows.map((r) => ['workshop_attendees', r])), `${countWords(rows.length, 'person', 'people')} added`, async () => { for (const r of rows) await removeRow(userId, 'workshop_attendees', r.id).catch(() => {}); })) { setPanel(null); setPasted(''); setProblem(null); if (tick && tellPasted) askNoticesSoon(); }
  };
  const saveQuestion = async () => {
    if (!clean(question.q)) { setProblem('Type the question to carry on.'); return; }
    const list = workshop.questions || [];
    const row = { id: question.id, q: clean(question.q).slice(0, 200), kind: question.kind, needed: question.needed };
    const next = list.some((x) => x.id === row.id) ? list.map((x) => (x.id === row.id ? row : x)) : [...list, row];
    if (next.length > 12) { setProblem('A registration page takes up to 12 questions.'); return; }
    if (await save({ questions: next })) { setQuestion(null); setProblem(null); }
  };
  const addMaterial = async (file) => {
    if (!file) return;
    if (coachReadyNow() !== true) { toast.show(NEEDS_049); return; }
    const mid = newId();
    const path = `${userId}/workshops/${workshop.id}/${mid}-${file.name.replace(/[^\w.\- ]+/g, '_').slice(0, 120)}`;
    const { error } = await supabase.storage.from('coach-files').upload(path, file, { upsert: false });
    if (error) { toast.error('That file didn’t upload. Check your connection and try again.'); return; }
    await done(() => saveRow(userId, 'workshop_materials', { id: mid, workshop_id: workshop.id, name: file.name.slice(0, 200), storage_path: path, link: null }), 'File added', async () => { await removeRow(userId, 'workshop_materials', mid); await supabase.storage.from('coach-files').remove([path]); });
  };
  const openMaterial = async (m) => {
    if (m.link) { window.open(m.link, '_blank', 'noopener'); return; }
    const { data, error } = await supabase.storage.from('coach-files').createSignedUrl(m.storage_path, 60);
    if (error || !data?.signedUrl) { toast.error('That file didn’t open. Check your connection and try again.'); return; }
    window.open(data.signedUrl, '_blank', 'noopener');
  };
  // The emails: when each goes or went (model.js), and the follow-up, which the coach sends.
  const emails = workshopEmailRows(workshop, rowsOf(state, 'workshop_sends'), now, settings.time_zone);
  const reach = registered.filter((a) => a.email).length;
  const askFollowUp = (row) => {
    if (row.early) { toast.show('The follow-up goes after the workshop has started.'); return; }
    setPanel('follow-up');
  };
  const sendFollowUp = async () => {
    if (sending.current) return; // one request per press
    sending.current = true;
    try {
      const answer = await sendWorkshopFollowUp(userId, workshop.id);
      if (answer.sent) toast.saved({ message: followUpWords(answer), long: true }); else toast.show(followUpWords(answer));
      setPanel(null);
    } finally { sending.current = false; }
  };
  const ratings = answers.map((s) => Number(s.answers?.useful)).filter((n) => n >= 1 && n <= 5);
  const average = ratings.length ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1) : null;
  const yes = answers.filter((s) => s.answers?.recommend === 'yes').length;
  const said = answers.map((s) => clean(s.answers?.differently)).filter(Boolean);
  const list = all ? registered : registered.slice(0, 8);
  const person = personId ? attendees.find((a) => a.id === personId) || null : null;
  const dropping = cancelling ? attendees.find((a) => a.id === cancelling) || null : null;
  // B286: the place goes at once with Undo; the email waits for the Undo on the server (173), and only with the tick.
  const cancelPlace = async () => {
    if (!dropping) return;
    const a = dropping;
    const tell = placeTellKnown && told && tellPlace;
    const change = placeTellKnown ? { status: 'cancelled', coach_cancelled_at: new Date().toISOString(), tell_cancelled: tell } : { status: 'cancelled' };
    const ok = await done(() => saveRow(userId, 'workshop_attendees', { ...a, ...change }), PLACE_CANCELLED, () => saveRow(userId, 'workshop_attendees', a));
    if (ok) { setCancelling(null); if (tell) setTimeout(askNoticesSoon, 16000); }
  };
  const personAnswers = person ? attendeeAnswers(person, workshop.questions) : [];

  return (
    <div className="cc-page">
      <div className="cc-col">
        <Back onClick={() => navigate('/coach/clients?tab=workshops')} />
        <PageOpening label={isPhone ? workshopDayWords(workshop) : workshopWhenForCoach(workshop, { coachZone })} title={workshop.title} line={workshopLine({ organisation: org?.name, place: workshop.place, online: Boolean(joinLinkOf(workshop.place)), past })} />
        {cancelled && <p className="cc-quiet" role="status">This workshop is cancelled.</p>}
        {/* On a phone the label is the day alone (a label stays on one line); the times are under Day and time, or here
            once Registration has gone (past or cancelled). */}
        {isPhone && (past || cancelled) && <p className="cc-quiet">{workshopWhenForCoach(workshop, { coachZone })}</p>}
        <StatGroup className="cc-stats">
          {past
            ? <Stat label="Came" value={`${counts.came} of ${counts.registered}`} bar={counts.registered ? counts.came / counts.registered : 0} />
            : <Stat label="Registered" value={`${counts.registered} of ${workshop.capacity}`} bar={workshop.capacity ? counts.registered / workshop.capacity : 0} />}
          {!past && <Stat label="Waiting list" value={countFigure(counts.waiting)} />}
          {past && workshop.survey_on && <Stat label="Survey answers" value={`${countFigure(answers.length)} of ${countFigure(counts.came)}`} />}
          {past && average && <Stat label="Average rating" value={`${average} of 5`} />}
        </StatGroup>

        {!past && !cancelled && (
          <Part title="Registration">
            <Line title="Day and time" small={workshopWhenForCoach(workshop, { coachZone })}>
              <TextLink aria-label="Edit the day and time" onClick={openWhen}>Edit</TextLink>
            </Line>
            <SwitchRow label="Registration page" note={workshop.registration_open ? 'Open: anyone with the link can register.' : 'Closed: the page says registration isn’t open.'} checked={workshop.registration_open === true} onChange={(on) => save({ registration_open: on }, on ? 'Registration is open' : 'Registration is closed')} />
            <div className="cc-acts">
              <TextLink onClick={() => copy(pageAddress, 'Link copied')}>Copy the page’s link</TextLink>
              <a className="ds-link" href={pageAddress} target="_blank" rel="noreferrer">Open the page</a>
            </div>
            <SettingRow
              label="Places"
              value={String(workshop.capacity)}
              editor={({ value, setValue, label }) => <TextField label={label} inputMode="numeric" value={value ?? ''} onChange={(e) => setValue(e.target.value)} autoFocus />}
              check={(v) => (Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 2000 ? null : 'Type the number of places, from 1 to 2000.')}
              onSave={(v) => save({ capacity: Number(v) })}
            />
            <SettingRow
              label="Closes"
              value={workshop.registration_closes_on || ''}
              words={workshop.registration_closes_on || 'On the day'}
              editor={({ value, setValue, label }) => <TextField label={label} type="date" value={value ?? ''} onChange={(e) => setValue(e.target.value)} autoFocus />}
              onSave={(v) => save({ registration_closes_on: v || null })}
            />
            <p className="cc-small-label">Questions</p>
            {(workshop.questions || []).map((x) => (
              <Line key={x.id} title={x.q} small={`${x.kind === 'long' ? 'Long answer' : 'Short answer'}${x.needed ? ', needed' : ''}`}>
                <TextLink aria-label={`Edit the question ${x.q}`} onClick={() => { setQuestion({ ...x }); setProblem(null); }}>Edit</TextLink>
              </Line>
            ))}
            <div className="cc-add"><AddButton onClick={() => { setQuestion({ id: newId(), q: '', kind: 'short', needed: false }); setProblem(null); }}>Add question</AddButton></div>
          </Part>
        )}

        {!past && !cancelled && (
          <Part title="Reminders">
            <SwitchRow label="Email the day before" checked={workshop.remind_day_before === true} onChange={(on) => save({ remind_day_before: on })} />
            <SwitchRow label="Email 1 hour before" checked={workshop.remind_hour_before === true} onChange={(on) => save({ remind_hour_before: on })} />
          </Part>
        )}

        <Part title="Emails">
          {told && !past && !cancelled && <Line title={CONFIRMATION_ROW.label} small={CONFIRMATION_ROW.words} />}
          {emails.map((row) => (
            <Line key={row.kind} title={row.label} small={row.words}>
              {row.button ? <Button variant="outline" className="cc-line-btn" onClick={() => askFollowUp(row)}>Send the follow-up</Button> : <span className={`cc-line-state${row.sent ? ' cc-line-state--good' : ''}`}>{row.sent ? 'Sent' : ''}</span>}
            </Line>
          ))}
        </Part>

        <Part title={past ? 'Attendance' : 'Who’s coming'}>
          {registered.length === 0 && <p className="cc-quiet">Nobody is registered yet.</p>}
          {list.length > 0 && <div role="list" className="cc-attendees">{list.map((a) => {
            // B286: the tick box still ticks them in on the day; the name opens them, with their answers.
            const who = a.name || a.email;
            return (
              <div key={a.id} role="listitem" className="cc-attendee">
                <button type="button" role="checkbox" className="ds-check-box" aria-checked={a.attended === true} aria-label={`${who} came`}
                  onClick={() => done(() => saveRow(userId, 'workshop_attendees', { ...a, attended: !(a.attended === true) }), 'Saved', () => saveRow(userId, 'workshop_attendees', a))}>
                  <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg></span>
                </button>
                <Row className="cc-attendee-open" name={<Addressed>{who}</Addressed>} sub={a.name ? <span className="ds-address">{a.email}</span> : null}
                  value={<Chevron direction="right" />} label={`Open ${who}`} aria-haspopup="dialog" onClick={() => setPersonId(a.id)} />
              </div>
            );
          })}</div>}
          {registered.length > 8 && !all && <div className="cc-acts"><TextLink aria-expanded="false" onClick={() => setAll(true)}>Show all {countFigure(registered.length)}</TextLink></div>}
          {waiting.length > 0 && <p className="cc-small-label">Waiting list</p>}
          {waiting.map((a) => (
            <Line key={a.id} title={<Addressed>{a.name || a.email}</Addressed>} small={a.name ? <span className="ds-address">{a.email}</span> : null}>
              <TextLink aria-label={`Give ${a.name || a.email} a place`} onClick={() => done(() => saveRow(userId, 'workshop_attendees', { ...a, status: 'registered' }), 'Saved', () => saveRow(userId, 'workshop_attendees', a)).then((ok) => { if (ok && told) askNoticesSoon(); })}>Give a place</TextLink>
            </Line>
          ))}
          <div className="cc-add"><AddButton onClick={() => { setPasted(''); setTellPasted(true); setProblem(null); setPanel('attendees'); }}>Add attendees</AddButton></div>
          {!past && <p className="cc-note">Tick people in as they arrive on the day.</p>}
          {/* B286: the list with everyone's answers, as Eventbrite's attendee report. */}
          {(registered.length > 0 || waiting.length > 0) && (
            <>
              <div className="cc-acts"><TextLink onClick={() => { downloadText(attendeeFileName(workshop), attendeeCsv(workshop, attendees, coachZone)); toast.show('Downloaded'); }}>{DOWNLOAD_LIST}</TextLink></div>
              <p className="cc-note">{DOWNLOAD_NOTE}</p>
            </>
          )}
        </Part>

        {workshop.survey_on && past && answers.length > 0 && (
          <Part title="Survey">
            {average && <Line title="How useful was it?" small={`Average of ${ratings.length} ${ratings.length === 1 ? 'answer' : 'answers'}`}><span className="cc-line-state">{average} of 5</span></Line>}
            <Line title="Would you recommend it?" small={`${answers.length} ${answers.length === 1 ? 'answer' : 'answers'}`}><span className="cc-line-state cc-line-state--good">{yes} yes</span></Line>
            {said.length > 0 && <p className="cc-small-label">What will you do differently?</p>}
            {said.slice(0, 20).map((t, i) => (
              // eslint-disable-next-line react/no-array-index-key
              <div key={i} className="cc-soft"><p>“{t}”</p></div>
            ))}
          </Part>
        )}

        <Part title="Materials">
          {materials.length === 0 && <p className="cc-quiet">No materials yet.</p>}
          {materials.map((m) => (
            <Line key={m.id} title={m.name} small={m.link ? 'Link' : 'File'}>
              <span className="cc-line-actions">
                <TextLink aria-label={`Open ${m.name}`} onClick={() => openMaterial(m)}>Open</TextLink>
                <TextLink aria-label={`Delete ${m.name}`} onClick={() => done(() => removeRow(userId, 'workshop_materials', m.id).then(() => 'saved'), 'Deleted', () => saveRow(userId, 'workshop_materials', m))}>Delete</TextLink>
              </span>
            </Line>
          ))}
          <div className="cc-add"><AddButton onClick={() => fileRef.current?.click()}>Add file</AddButton></div>
          <input ref={fileRef} className="cc-hidden-file" type="file" tabIndex={-1} aria-hidden="true" onChange={(e) => { addMaterial(e.target.files?.[0]); e.target.value = ''; }} />
        </Part>

        <Part title="Afterwards">
          <SwitchRow label="A short survey the day after" note="3 questions, by each person’s own link" checked={workshop.survey_on === true} onChange={(on) => save({ survey_on: on })} />
          {followUp == null ? (
            <>
              <div className="cc-soft"><span className="cc-soft-label">What each person gets</span><p>{workshop.follow_up || 'Nothing written yet.'}</p></div>
              <div className="cc-acts"><TextLink onClick={() => setFollowUp(workshop.follow_up || '')}>Edit the follow-up</TextLink></div>
            </>
          ) : (
            <form noValidate className="cc-field" onSubmit={(e) => { e.preventDefault(); save({ follow_up: followUp.trim().slice(0, 4000) || null }).then((ok) => { if (ok) setFollowUp(null); }); }}>
              <TextBox label="What each person gets" value={followUp} maxLength={4000} onChange={setFollowUp} />
              <div className="cc-acts"><Button variant="primary" type="submit">Save</Button><TextLink onClick={() => setFollowUp(null)}>Cancel</TextLink></div>
            </form>
          )}
        </Part>

        <div className="cc-acts">
          {endings.cancel && <TextLink onClick={() => setPanel('cancel')}>{CANCEL_WORKSHOP}</TextLink>}
          {endings.archived && <p className="cc-quiet">{WORKSHOP_KEPT}</p>}
          {endings.delete && <TextLink onClick={() => done(async () => { await removeRow(userId, 'workshops', workshop.id); return 'saved'; }, 'Deleted', () => saveRows(userId, [['workshops', workshop], ...attendees.map((a) => ['workshop_attendees', a]), ...materials.map((m) => ['workshop_materials', m])])).then((ok) => { if (ok) navigate('/coach/clients?tab=workshops'); })}>Delete this workshop</TextLink>}
        </div>
      </div>

      <SlidePanel open={Boolean(person)} onClose={() => setPersonId(null)} eyebrow={person?.status === 'waiting' ? 'Waiting list' : 'Registered'} title={person ? (person.name || person.email) : ''}>
        {person && (
          <>
            {person.name && <p className="cc-quiet"><Addressed>{person.email}</Addressed></p>}
            <p className="cc-quiet">{joinedWords(person, coachZone)}</p>
            <p className="cc-small-label">{ANSWERS_LABEL}</p>
            {personAnswers.length === 0 && <p className="cc-quiet">{noAnswersWords(workshop.questions)}</p>}
            {personAnswers.map(({ q, a }) => (
              <div key={q} className="cc-attendee-answer"><span className="cc-attendee-q">{q}</span><p>{a}</p></div>
            ))}
            {!past && !cancelled && (
              <div className="cc-acts"><TextLink onClick={() => { setTellPlace(true); setCancelling(person.id); setPersonId(null); }}>{CANCEL_PLACE}</TextLink></div>
            )}
            {person.status === 'registered' && (
              <Checkbox checked={person.attended === true} onChange={(on) => done(() => saveRow(userId, 'workshop_attendees', { ...person, attended: on }), 'Saved', () => saveRow(userId, 'workshop_attendees', person))}>
                <span className="cc-tickrow-words">{past ? 'They came' : 'They’ve arrived'}</span>
              </Checkbox>
            )}
          </>
        )}
      </SlidePanel>

      <SlidePanel
        open={Boolean(dropping)}
        onClose={() => setCancelling(null)}
        title={dropping ? cancelPlaceTitle(dropping) : ''}
        footer={<div className="cc-panel-foot"><TextLink onClick={() => setCancelling(null)}>Not now</TextLink><Button variant="primary" onClick={cancelPlace}>{CANCEL_PLACE}</Button></div>}
      >
        {dropping && (
          <>
            <p className="cc-quiet">{cancelPlaceRow(dropping, workshop)}</p>
            {placeTellKnown && told && (
              <Checkbox checked={tellPlace} onChange={setTellPlace}><span className="cc-tickrow-words">{tellPlaceWords(dropping)}</span></Checkbox>
            )}
          </>
        )}
      </SlidePanel>

      <SlidePanel
        open={panel === 'follow-up'}
        onClose={() => setPanel(null)}
        title="Send the follow-up"
        footer={<div className="cc-panel-foot"><TextLink onClick={() => setPanel(null)}>Not now</TextLink><Button variant="primary" onClick={sendFollowUp}>Send the follow-up</Button></div>}
      >
        <p className="cc-quiet">It goes to {reach} {reach === 1 ? 'person' : 'people'}, once.{workshop.survey_on ? ' The survey goes with it.' : ''}</p>
        <div className="cc-soft"><span className="cc-soft-label">What each person gets</span><p>{workshop.follow_up || 'Thank you for coming.'}</p></div>
      </SlidePanel>

      <SlidePanel
        open={panel === 'when' && Boolean(when)}
        onClose={() => setPanel(null)}
        title="Edit the day and time"
        footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" onClick={saveWhen}>Save</Button></div>}
      >
        {when && (
          <>
            <div className="cc-field"><DatePicker label="Day" value={when.day} min={wallClock(new Date(), zone).date} format={(k) => dayKeyWords(k)} onChange={(k) => { setWhen({ ...when, day: k }); setProblem(null); }} /></div>
            <div className="cc-field cc-two">
              <TimePick label="Starts" value={when.from} onChange={(v) => { setWhen({ ...when, from: v }); setProblem(null); }} />
              <TimePick label="Ends" value={when.to} onChange={(v) => { setWhen({ ...when, to: v }); setProblem(null); }} />
            </div>
            {told && audience.length > 0 && <p className="cc-note">{`${audience.length === 1 ? 'The person registered or waiting gets' : `The ${audience.length} people registered or waiting get`} the new time by email, and their calendar invite moves.`}</p>}
            {problem && <p className="cc-problem" role="alert">{problem}</p>}
          </>
        )}
      </SlidePanel>

      <SlidePanel
        open={panel === 'cancel'}
        onClose={() => setPanel(null)}
        title={`Cancel ${workshop.title}?`}
        footer={<div className="cc-panel-foot"><TextLink onClick={() => setPanel(null)}>Not now</TextLink><Button variant="primary" onClick={cancelWorkshop}>{CANCEL_WORKSHOP}</Button></div>}
      >
        <p className="cc-quiet">{cancelWorkshopLine(audience.length)}</p>
      </SlidePanel>

      <SlidePanel draftKey={`workshop-attendees:${id}`} open={panel === 'attendees'} onClose={() => setPanel(null)} title="Add attendees" footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" onClick={addAttendees}>{fresh.length ? `Add ${fresh.length} ${fresh.length === 1 ? 'person' : 'people'}` : 'Add attendees'}</Button></div>}>
        <div className="cc-field">
          <label className="cc-field-label" htmlFor="cc-attendees">Who’s invited?</label>
          <textarea id="cc-attendees" className="cc-paste" rows={8} value={pasted} placeholder="Paste names and emails, e.g. Dan Reid <dan@example.com>" onChange={(e) => { setPasted(e.target.value); setProblem(null); }} />
        </div>
        {problem && <p className="cc-problem" role="alert">{problem}</p>}
        {told && !past && !cancelled && confirmKnown && (
          <Checkbox checked={tellPasted} onChange={(on) => setTellPasted(on)}>
            <span className="cc-tickrow-words">{EMAIL_CONFIRMATION}<small>{EMAIL_CONFIRMATION_NOTE}</small></span>
          </Checkbox>
        )}
        {told && !past && !cancelled && !confirmKnown && <p className="cc-note">{ATTENDEES_TOLD}</p>}
        {pasted.trim() && (
          <p className="cc-quiet" aria-live="polite">
            {[`${countFigure(fresh.length)} to add.`, preview.people.length - fresh.length ? `${countFigure(preview.people.length - fresh.length)} already here.` : null, preview.duplicates ? `${countFigure(preview.duplicates)} twice in this list.` : null, preview.unread.length ? `${countFigure(preview.unread.length)} couldn’t be read.` : null, fresh.length > counts.left ? `${countFigure(Math.max(0, fresh.length - counts.left))} will join the waiting list.` : null].filter(Boolean).join(' ')}
          </p>
        )}
      </SlidePanel>

      <SlidePanel draftKey={`workshop-question:${id}:${question && (workshop.questions || []).some((x) => x.id === question.id) ? question.id : 'new'}`}
        open={Boolean(question)}
        onClose={() => setQuestion(null)}
        title={question && (workshop.questions || []).some((x) => x.id === question.id) ? 'Edit question' : 'Add question'}
        footer={question ? (
          <div className="cc-panel-foot">
            {(workshop.questions || []).some((x) => x.id === question.id) ? <TextLink onClick={() => save({ questions: workshop.questions.filter((x) => x.id !== question.id) }, 'Deleted').then(() => setQuestion(null))}>Delete</TextLink> : <span />}
            <Button variant="primary" onClick={saveQuestion}>Save</Button>
          </div>
        ) : null}
      >
        {question && (
          <>
            <div className="cc-field"><TextField label="Question" value={question.q} maxLength={200} onChange={(e) => { setQuestion({ ...question, q: e.target.value }); setProblem(null); }} /></div>
            <div className="cc-field"><InlineChoice label="Answer" options={KINDS} value={question.kind} onChange={(v) => setQuestion({ ...question, kind: v })} form="pills" /></div>
            <div className="cc-field"><SwitchRow label="Needed" note="People can’t register without answering it." checked={question.needed === true} onChange={(on) => setQuestion({ ...question, needed: on })} /></div>
            {problem && <p className="cc-problem" role="alert">{problem}</p>}
          </>
        )}
      </SlidePanel>
    </div>
  );
}
