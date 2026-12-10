import { copyText } from '../../lib/copyText';
import { useContext, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import { AddButton, Button, Card, Checkbox, DatePicker, Dropdown, ErrorMessage, IconButton, InlineChoice, PageOpening, Row, SlidePanel, SwitchRow, TextBox, TextField, TimePick, useColourMode, useIsPhone, useToast } from '../../components/design';
import { CHOICE_WORDS, choiceRows, choicesToSave, FIELD_CHOICES_MAX } from '../../lib/coach/fieldChoices';
import { cleanTime, clockText } from '../../components/design/clockTimes';
import { clockOfInstant, dayKeyWords, dayOfInstant, deviceZone, sameZone, zonePlace, isZone, shownZone, todayIn, zoneCountry, zoneLabel } from '../../lib/time';
import { shownPlace } from '../../lib/time/placeSearch';
import ZoneSearch from '../../components/design/ZoneSearch';
import { partnerSignedLine, signedWhen } from '../../lib/partners/agreement';
import { openPartnerPdf } from '../../lib/partners/pdf';
import { parseDbTimestamp } from '../../lib/dateFormatter';
import { ensureCalRange, newId, removeRow, rowsOf, saveRow, saveRows, keyOf } from '../../lib/coach/store';
import { addCoach, resendCoachInvite, clientsSeeEmail, contactEmailProblem, decideProfile, saveCapacity, saveCoachContactEmail, saveCoachDetails, saveCoachFacts, switchCoach } from '../../lib/coach/actions';
import { capacityFromTyped } from '../../lib/coach/day';
import { clean, countsSessions, coverState, dayWords, firstName, invitePending, inviteStateWords, isEmail, NOTIFICATION_KINDS, notificationOn, rangeWords, START_ZONES } from '../../lib/coach/model';
import { isCurrency, moneyText, toMinor } from '../../lib/agreements/currency';
import { hoursAwayLine, hoursStayHome, hoursZoneOf } from '../../lib/time/travelZone.js';
import { coachZoneOf, HOURS_NAMES, secondZoneLabel, secondZonePatch, startingSecondZone } from '../../lib/coach/calendar';
import WeekHours from './WeekHours';
import { settingsSectionsFor } from '../../lib/coach/navigation';
import { CoachSignInSecurity } from '../signin/SignInSecurity';
import { SIGN_IN_LINES } from '../../content/pageLines/signin';
import { awayInsideLine, SETTINGS_LINE, settingsSectionLine } from '../../content/pageLines/coach';
import { bookedInsideAway, insideCounts } from '../../lib/coach/awayInside';
import { coverFrom } from '../../lib/coach/model';
import { Back, InlineLink, Line, MenuItem, PopMenu, SettingRow, TextLink, useCoachPortal } from './parts';
import { supabase } from '../../lib/supabase';
import { needsConnection, isOffline } from '../../lib/friendlyError';
import { COACH_AUTH_WORDS, resetWords } from '../../lib/signIn/coachAuth';
import { resetCoachAuthenticator } from '../../lib/signIn/coachAuthData';
import './coachAuth.css';

/** FC14 (C54, cycle 8; Claude's words, for Tim's approval): the first name an invite greets, taken from the full name. */
const calledLine = (first) => `Emails will greet them as ${first}.`;
import { useHiddenHelp } from './help';
import { AssociateSection, usePayData } from './AssociatePay';
import BookingSettings from './BookingSettings';
import { calendarShown, CONNECT_WORDS, connectionRows } from '../../lib/coach/calendar';
import { useCalSync } from './calSync';
import { GoogleCalendarSwitches } from './googleCalendars';
import { CALENDAR_GROUPS, holidayCountryName, holidayCountryOf, holidayCountryPlan, TG as TGOOGLE } from '../../lib/coach/googleBusy';
import { EMAIL_SETTINGS, GMAIL_WORDS } from '../../lib/coach/crm';
import { setEmailStandIn, useEmailAddresses } from './crmParts';
import './crm.css';
import AgreementSettings from './agreements/AgreementSettings';
import BusinessSettings from './BusinessSettings';
import { possessive } from '../../lib/possessive';

// Settings, two panes (M11, version 3.4): on a laptop the list of sections
// on the left and the chosen one on the right; on a phone the list, and
// each section opens full screen with Back. Each setting is one calm row:
// its label, its value and Edit. A box shows only while editing, with Save
// and Cancel. Switches for on and off.
//
// Built fully now: Your details, Away and cover (cover is the owner's),
// Notifications, Coaches (owner), Appearance, Tags and fields, the Activity log
// (owner), and since run 3 Booking (BookingSettings.jsx), Working hours and
// Time zones, which the calendar and booking read. Rows and storage now,
// put to work in later runs: Email. Note layouts is gone (7 Dec, 20:35, item 8; its note_layouts kept). (My calendars' connections: run 3, calSync.jsx.)

const SAVE_PROBLEM = 'That didn’t save. Check your connection and try again.';
const MORE_DOTS = <svg className="cc-auth-dots" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="5.5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="18.5" cy="12" r="1.5" /></svg>;
const DAYS = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']];
const LOOKS = [{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'device', label: 'Match my device' }];

const textEditor = (props = {}) => ({ value, setValue, label }) => (
  <TextField label={label} value={value ?? ''} onChange={(e) => setValue(e.target.value)} autoFocus {...props} />
);

function useSettingsSave() {
  const { userId, settings } = useCoachPortal();
  return (change) => saveRow(userId, 'coach_settings', { ...settings, ...change });
}

function useSaved() {
  const toast = useToast();
  return async (work, { message = 'Saved', onUndo } = {}) => {
    try {
      const status = await work();
      toast.saved({ message: status === 'queued' ? 'Will sync' : message, onUndo, long: true });
    } catch (error) {
      toast.error(error?.message && !/fetch|network/i.test(error.message) ? error.message : SAVE_PROBLEM);
      throw error;
    }
  };
}

// ---------------------------------------------------------------- Your details
function YourDetails() {
  const { coach, isOwner, settings, reloadRole, reloadCoaches } = useCoachPortal();
  const { user } = useContext(AuthContext);
  const saved = useSaved();
  const saveSettings = useSettingsSave();
  const details = async (change, undo) => {
    await saved(async () => { await saveCoachDetails(coach, change); reloadRole(); reloadCoaches(); }, {
      onUndo: () => saveCoachDetails({ ...coach, ...change }, undo).then(() => { reloadRole(); reloadCoaches(); }).catch(() => {}),
    });
  };
  const ways = coach.contact_ways || [];
  const way = (key, label) => (
    <SwitchRow
      key={key}
      label={label}
      checked={ways.includes(key)}
      onChange={(on) => details({ contact_ways: on ? [...new Set([...ways, key])] : ways.filter((w) => w !== key) }, { contact_ways: ways }).catch(() => {})}
    />
  );
  const zone = settings.time_zone || null;
  const place = settings.time_zone_place || null;
  return (
    <>
      <SettingRow
        label="Name clients see"
        value={coach.display_first_name}
        editor={textEditor({ autoComplete: 'given-name', maxLength: 60 })}
        check={(v) => (clean(v) ? null : 'Type the name clients see to carry on.')}
        onSave={(v) => details({ display_first_name: clean(v) }, { display_first_name: coach.display_first_name })}
      />
      {'full_name' in coach && (
        <SettingRow
          label="Full name"
          value={coach.full_name || ''}
          words={coach.full_name || 'Not added yet'}
          editor={textEditor({ autoComplete: 'name', maxLength: 120 })}
          onSave={(v) => details({ full_name: clean(v) || null }, { full_name: coach.full_name || null })}
        />
      )}
      {/* The email they sign in with, which only Sign-in security changes; then the one clients see (follow-up 14, item 6). */}
      <SettingRow label="Sign-in email" value={user?.email || ''} words={<span className="ds-address">{user?.email || ''}</span>} still />
      <SettingRow
        label="Email clients see"
        value={coach.email || ''}
        // B257 (NEXT.md 9 Dec 17:22, answer 3): the email clients really see, never hidden: the one set here, else the
        // sign-in email, as 165's my_coach_email() falls back to it. NEXT.md 9 Dec 20:22, answer 8: the email alone under
        // its label, no "Clients see:" (Apple's settings); "Shown to clients: …" only where it shows away from its label.
        words={clientsSeeEmail(coach, user) ? <><span className="ds-address" data-clients-see>{clientsSeeEmail(coach, user)}</span></> : 'Not added yet'}
        editor={textEditor({ type: 'email', inputMode: 'email', autoComplete: 'email', maxLength: 254 })}
        check={contactEmailProblem}
        onSave={(v) => saved(async () => { await saveCoachContactEmail(coach, v); reloadRole(); reloadCoaches(); }, {
          onUndo: coach.email ? () => saveCoachContactEmail(coach, coach.email).then(() => { reloadRole(); reloadCoaches(); }).catch(() => {}) : undefined,
        })}
      />
      <SettingRow
        label="Mobile"
        value={coach.mobile || ''}
        words={coach.mobile || 'Not added yet'}
        editor={textEditor({ type: 'tel', autoComplete: 'tel', inputMode: 'tel', placeholder: '+44 7700 900123' })}
        check={(v) => (!clean(v) || /^\+[0-9]{6,15}$/.test(clean(v).replace(/[\s()-]/g, '')) ? null : 'Type the number with its country code, such as +44 7700 900123.')}
        onSave={(v) => details({ mobile: clean(v).replace(/[\s()-]/g, '') || null }, { mobile: coach.mobile || null })}
      />
      <SettingRow
        label="Time zone"
        value={{ zone, place }}
        words={zone ? shownPlace(place, zone) : 'Not chosen yet'}
        editor={({ value, setValue }) => <ZoneSearch label="Time zone" zone={value?.zone || null} place={value?.place || null} readerZone={zone || deviceZone()} onChange={setValue} />}
        check={(v) => (v?.zone && isZone(v.zone) ? null : 'Choose a time zone to carry on.')}
        onSave={(v) => saved(() => saveSettings({ time_zone: v.zone, time_zone_place: v.place || null }), { onUndo: () => saveSettings({ time_zone: zone, time_zone_place: place }) })}
      />
      <p className="cc-small-label">How clients can reach you</p>
      {way('email', 'Email')}
      {way('whatsapp', 'WhatsApp')}
      {way('imessage', 'iMessage')}
    </>
  );
}

// ---------------------------------------------------------------- Away and cover
/** A day of time away or cover as the picker's box shows it: "Mon 15 Feb", the year only outside this one. */
const awayDay = (k) => dayKeyWords(k, { year: true, today: todayIn(shownZone()) });

function AwayAndCover() {
  const { userId, coach, isOwner, state, coaches, clients, groups = [], todayKey, sessions = [], calItems = [], calGuests = [], bookings = [], settings } = useCoachPortal();
  const navigate = useNavigate();
  const coachZone = coachZoneOf(settings, deviceZone());
  // B242 (cycle 25): Add cover's dates start from the time away just added (else the next one with no cover yet).
  const [lastAway, setLastAway] = useState(null);
  const saved = useSaved();
  const [adding, setAdding] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [problem, setProblem] = useState(null);
  const [cover, setCover] = useState(null);
  const away = rowsOf(state, 'coach_away').filter((a) => a.coach_id === coach.id && a.ends_on >= todayKey).sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const covers = rowsOf(state, 'coach_cover').filter((c) => coverState(c, todayKey) !== 'over').sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const others = coaches.filter((c) => c.coach_id !== coach.id && c.active);
  const nameOf = (id) => coaches.find((c) => c.coach_id === id)?.full_name || coaches.find((c) => c.coach_id === id)?.first_name || 'A coach';
  const add = async (e) => {
    e.preventDefault();
    if (!from || !to) { setProblem('Choose the first and last day to carry on.'); return; }
    if (to < from) { setProblem('The last day comes after the first.'); return; }
    const row = { id: newId(), coach_id: coach.id, starts_on: from, ends_on: to };
    await saved(() => saveRow(userId, 'coach_away', row), { onUndo: () => removeRow(userId, 'coach_away', row.id) }).catch(() => {});
    setLastAway(row);
    setAdding(false); setFrom(''); setTo(''); setProblem(null);
  };
  const removeAway = (row) => saved(() => removeRow(userId, 'coach_away', row.id).then(() => 'saved'), { message: 'Deleted', onUndo: () => saveRow(userId, 'coach_away', row) }).catch(() => {});
  const STATE = { waiting: 'Waiting for the client to agree', before: 'Agreed', on: 'Covering now' };
  // B486: the calendar's items are read a few weeks at a time, so the weeks of each time away are read here too.
  const awaySpan = away.length ? `${away[0].starts_on}|${away.reduce((m, a) => (a.ends_on > m ? a.ends_on : m), away[0].ends_on)}` : '';
  useEffect(() => { if (awaySpan) { const [f, t] = awaySpan.split('|'); ensureCalRange(userId, f, t); } }, [userId, awaySpan]);
  return (
    <>
      {away.length === 0 && <p className="cc-quiet">You have no time away planned.</p>}
      {away.map((a) => {
        // B232 (cycle 25; Google Calendar's out of office): what is already booked inside it, each opening its own panel
        // on the calendar to move it or cancel it (as a pause's list does). Nothing moves by itself. B486 (S35-2): every
        // item with a person in it, sessions and calls alike (a Discovery call, a lead's or a guest's call), one line.
        const inside = bookedInsideAway({ items: calItems, sessions, invited: calGuests, clients, groups, bookings }, { from: a.starts_on, to: a.ends_on, coachZone, now: Date.now() });
        const counts = insideCounts(inside);
        return (
          <div key={a.id}>
            <div className="cc-setrow">
              <span className="cc-setrow-label">Away</span>
              <span className="cc-setrow-value">{rangeWords(a.starts_on, a.ends_on, todayKey)}</span>
              <TextLink aria-label={`Delete away ${rangeWords(a.starts_on, a.ends_on, todayKey)}`} onClick={() => removeAway(a)}>Delete</TextLink>
            </div>
            {inside.length > 0 && (
              <div className="cc-away-inside" data-away-inside={a.id}>
                <p className="cc-note">{awayInsideLine(counts.sessions, counts.calls)}</p>
                {inside.map((x) => {
                  const who = x.who || (x.kind === 'session' ? 'A client' : 'Someone');
                  const when = `${dayKeyWords(dayOfInstant(x.startsAt.toISOString()), { year: true, today: todayKey })}, ${clockOfInstant(x.startsAt.toISOString())}`;
                  const small = x.label ? `${x.label} · ${when}` : when;
                  const to = x.sessionId ? `/coach/calendar?item=${encodeURIComponent(x.sessionId)}` : `/coach/calendar?day=${encodeURIComponent(x.day)}&item=${encodeURIComponent(x.itemId)}`;
                  return (
                    <Line key={x.key} title={who} small={small}>
                      <span className="cc-line-actions">
                        {/* One link: the item's own panel holds both, its time to move it and Cancel (one step), so the
                            same place is never offered twice on one row. */}
                        <TextLink aria-label={`Move or cancel ${possessive(who.split(' ')[0])} ${x.kind === 'session' ? 'session' : 'call'} on ${when}`} onClick={() => navigate(to)}>Move or cancel</TextLink>
                      </span>
                    </Line>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      {adding ? (
        <form noValidate className="cc-setrow cc-setrow--edit" onSubmit={add}>
          <span className="cc-setrow-label">Away</span>
          <div className="cc-setrow-edit">
            <div className="cc-two">
              {/* Picked from the one date picker, as Google Calendar's out of office (B81, cycle 5: the browser's own date boxes). */}
              <DatePicker label="First day" value={from} min={todayKey} placeholder="Choose a day" format={awayDay} onChange={(k) => { setFrom(k); if (to && to < k) setTo(k); setProblem(null); }} />
              <DatePicker label="Last day" value={to} min={from || todayKey} placeholder="Choose a day" format={awayDay} onChange={(k) => { setTo(k); setProblem(null); }} />
            </div>
            {problem && <p className="cc-problem" role="alert">{problem}</p>}
            <div className="cc-setrow-saves">
              <Button variant="primary" type="submit">Save</Button>
              <Button variant="text" onClick={() => { setAdding(false); setProblem(null); }}>Cancel</Button>
            </div>
          </div>
        </form>
      ) : <div className="cc-add"><AddButton onClick={() => setAdding(true)}>Add time away</AddButton></div>}

      {isOwner && (
        <>
          <p className="cc-small-label">Cover</p>
          {covers.length === 0 && <p className="cc-quiet">No cover is set up.</p>}
          {covers.map((c) => {
            const client = clients.find((p) => p.id === c.profile_id);
            return (
              <Line key={c.id} title={`${nameOf(c.cover_coach_id)} covers ${client?.name || 'a client'}`} small={`${rangeWords(c.starts_on, c.ends_on, todayKey)}. ${STATE[coverState(c, todayKey)]}.`}>
                <span className="cc-line-actions">
                  {!c.client_agreed_at && <TextLink onClick={() => saved(() => saveRow(userId, 'coach_cover', { ...c, client_agreed_at: new Date().toISOString() }), { onUndo: () => saveRow(userId, 'coach_cover', c) }).catch(() => {})}>Record their yes</TextLink>}
                  <TextLink aria-label={`Delete cover for ${client?.name || 'a client'}`} onClick={() => saved(() => removeRow(userId, 'coach_cover', c.id).then(() => 'saved'), { message: 'Deleted', onUndo: () => saveRow(userId, 'coach_cover', c) }).catch(() => {})}>Delete</TextLink>
                </span>
              </Line>
            );
          })}
          {others.length > 0 && clients.length > 0
            ? <div className="cc-add"><AddButton onClick={() => { const from = coverFrom(lastAway, away, covers); setCover({ cover_coach_id: others[0].coach_id, profile_id: '', starts_on: from?.starts_on || '', ends_on: from?.ends_on || '' }); }}>Add cover</AddButton></div>
            : <p className="cc-note">{others.length === 0 ? 'Cover needs another coach. Add one under Coaches.' : 'Cover is for a client. Add one under Clients.'}</p>}
          <p className="cc-note">Ask each client before cover starts. The cover coach sees only what they share, between the dates.</p>
          <CoverPanel draft={cover} setDraft={setCover} others={others} />
        </>
      )}
    </>
  );
}

function CoverPanel({ draft, setDraft, others }) {
  const { userId, coach, clients, pickClients, todayKey } = useCoachPortal();
  const saved = useSaved();
  const [problem, setProblem] = useState(null);
  if (!draft) return <SlidePanel open={false} onClose={() => setDraft(null)} title="Add cover" />;
  const set = (change) => { setDraft({ ...draft, ...change }); setProblem(null); };
  const picked = clients.find((p) => p.id === draft.profile_id);
  const coverFirst = picked ? firstName(picked.name) : '';
  const whoFirst = coverFirst || 'them';
  const save = async () => {
    if (!draft.profile_id) { setProblem('Choose a client to carry on.'); return; }
    if (!draft.starts_on || !draft.ends_on) { setProblem('Choose the first and last day to carry on.'); return; }
    if (draft.ends_on < draft.starts_on) { setProblem('The last day comes after the first.'); return; }
    // B82 (cycle 6; NEXT.md 8 Dec 08:35, answer 2): the portal doesn't ask the client (Later), so the coach asks them and
    // ticks their yes. Until it's ticked the cover is kept waiting and never starts (049's rules give the cover coach
    // nothing while client_agreed_at is empty), because another coach would see their notes.
    const row = { id: newId(), coach_id: coach.id, cover_coach_id: draft.cover_coach_id, profile_id: draft.profile_id, starts_on: draft.starts_on, ends_on: draft.ends_on, client_agreed_at: draft.said_yes ? new Date().toISOString() : null, created_by: userId };
    await saved(() => saveRow(userId, 'coach_cover', row), { onUndo: () => removeRow(userId, 'coach_cover', row.id) }).catch(() => {});
    setDraft(null);
  };
  return (
    <SlidePanel draftKey="cover:new" open onClose={() => setDraft(null)} title="Add cover" footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" onClick={save}>Add cover</Button></div>}>
      <div className="cc-field"><Dropdown label="Cover coach" options={others.map((c) => ({ value: c.coach_id, label: c.full_name || c.first_name }))} value={draft.cover_coach_id} onChange={(v) => set({ cover_coach_id: v })} /></div>
      <div className="cc-field"><Dropdown label="Client" placeholder="Choose a client" search="Search clients" options={(pickClients || clients).filter((p) => p.status !== 'past').map((p) => ({ value: p.id, label: p.name })).sort((a, b) => a.label.localeCompare(b.label))} value={draft.profile_id} onChange={(v) => set({ profile_id: v })} /></div>
      <div className="cc-field cc-two">
        <DatePicker label="First day" value={draft.starts_on} min={todayKey} placeholder="Choose a day" format={awayDay} onChange={(k) => set({ starts_on: k, ...(draft.ends_on && draft.ends_on < k ? { ends_on: k } : {}) })} />
        <DatePicker label="Last day" value={draft.ends_on} min={draft.starts_on || todayKey} placeholder="Choose a day" format={awayDay} onChange={(k) => set({ ends_on: k })} />
      </div>
      {problem && <p className="cc-problem" role="alert">{problem}</p>}
      <p className="cc-note" data-field="cover-ask">{`Ask ${whoFirst} first, then tick when they’ve said yes.`}</p>
      <div className="cc-field" data-field="cover-yes"><Checkbox checked={Boolean(draft.said_yes)} onChange={(on) => set({ said_yes: on })}>{`${coverFirst ? coverFirst : 'They'} said yes`}</Checkbox></div>
    </SlidePanel>
  );
}

// ---------------------------------------------------------------- Notifications
const QUIET_WORDS = Object.freeze({
  from: 'From', to: 'To',
  both: 'Choose both times, or leave both empty for none.',
  same: 'Choose a different time for To.',
});
/** Quiet hours' editor: From and To, each the one time picker, either left empty for none. */
const quietEditor = ({ value, setValue }) => (
  <div className="cc-two">
    <TimePick label={QUIET_WORDS.from} optional value={value?.from || ''} onChange={(v) => setValue({ ...(value || {}), from: v || '' })} />
    <TimePick label={QUIET_WORDS.to} optional value={value?.to || ''} onChange={(v) => setValue({ ...(value || {}), to: v || '' })} />
  </div>
);
function Notifications() {
  const { settings, isOwner } = useCoachPortal();
  const saved = useSaved();
  const saveSettings = useSettingsSave();
  const set = (change, undo) => saved(() => saveSettings(change), { onUndo: () => saveSettings(undo) }).catch(() => {});
  // B56 (cycle 5): quiet hours are two times picked as Google Calendar picks them (From and To, every 15 minutes),
  // never typed, and the row's name is said once (the boxes are From and To).
  const from = cleanTime(settings.quiet_from);
  const to = cleanTime(settings.quiet_to);
  const quiet = from && to ? { from, to } : { from: '', to: '' };
  return (
    <>
      {NOTIFICATION_KINDS.filter((k) => !k.owner || isOwner).map((k) => (
        <SwitchRow
          key={k.key}
          label={k.label}
          note={k.note}
          checked={notificationOn(settings, k.key)}
          onChange={(on) => set({ notifications: { ...(settings.notifications || {}), [k.key]: on } }, { notifications: settings.notifications || {} })}
        />
      ))}
      {/* B189 (NEXT.md 9 Dec 07:22): "On my phone" is hidden until phone notifications exist (web push from the Home
          Screen app, a build-list row of its own); hidden, not dropped: `phone_notifications` keeps any choice made. */}
      <SettingRow
        label="Quiet hours"
        value={quiet}
        words={quiet.from ? `${clockText(quiet.from)} to ${clockText(quiet.to)}` : 'None'}
        editor={quietEditor}
        check={(v) => (Boolean(v?.from) === Boolean(v?.to) ? (v?.from && v.from === v.to ? QUIET_WORDS.same : null) : QUIET_WORDS.both)}
        onSave={(v) => set(v?.from && v?.to ? { quiet_from: v.from, quiet_to: v.to } : { quiet_from: null, quiet_to: null }, { quiet_from: settings.quiet_from || null, quiet_to: settings.quiet_to || null })}
      />
      {/* B328 (NEXT.md 9 Dec 18:22): a phone has no bell in the header, so the line names the list itself. */}
      <p className="cc-note">Your notifications list keeps everything, whatever you choose here.</p>
    </>
  );
}

// ---------------------------------------------------------------- the calendar's settings (Booking is its own file: BookingSettings.jsx)
function WorkingHours() {
  const { settings, coach, reloadRole } = useCoachPortal();
  const hoursAWeek = Number(coach.capacity_hours_week ?? 15);
  const saved = useSaved();
  const saveSettings = useSettingsSave();
  // One name for each thing, said the same in Booking (the functionality tester, P11): "Your working day" and
  // "Clients' booking hours". Follow-up 15, item 9 (Tim, 7 Dec): a weekly editor, one row a day with its switch and
  // Starts and Ends picked in 15-minute steps, a split day with "Add another time", "Copy Monday to weekdays", and one
  // Save for the week, in the coach's own time zone, named once.
  // NEXT.md 9 Dec 20:22, answer 5: the hours are on Settings' own zone, which stays home while the coach travels with
  // "Use Chicago time" and the hours left where they were; the line says so.
  const shown = coachZoneOf(settings, deviceZone());
  const zone = zoneLabel(hoursZoneOf(settings, shown));
  const away = hoursStayHome(settings) ? hoursAwayLine(shown, hoursZoneOf(settings, shown)) : null;
  const block = (key, title, start, off, note, awayLine = null) => {
    const hours = settings[key] && Object.keys(settings[key]).length ? settings[key] : start;
    return (
      <WeekHours title={title} hours={hours} off={off} zoneLabel={zone} note={note} away={awayLine}
        onSave={(next) => saved(() => saveSettings({ [key]: next }), { message: 'Working hours saved.', onUndo: () => saveSettings({ [key]: settings[key] || null }) })} />
    );
  };
  const week = Object.fromEntries(DAYS.slice(0, 5).map(([d]) => [d, { from: '09:00', to: '17:00' }]));
  const workingDay = settings.working_hours && Object.keys(settings.working_hours).length ? settings.working_hours : week;
  return (
    <>
      {/* B401: "Your working day", then the one away line; the zone line only where the away line isn't. */}
      {block('working_hours', HOURS_NAMES.working, week, 'Not working', HOURS_NAMES.workingLine, away)}
      {/* Until clients' booking hours are set they follow the working day (bookingHoursOn), so that is what shows. */}
      {block('booking_hours', HOURS_NAMES.booking, workingDay, 'No bookings', HOURS_NAMES.bookingLine, away ? '' : null)}
      <p className="cc-small-label">Capacity</p>
      <SettingRow
        label="Coaching hours each week"
        value={String(hoursAWeek)}
        words={`${hoursAWeek} hours`}
        editor={textEditor({ inputMode: 'decimal' })}
        check={(v) => (capacityFromTyped(v) == null ? 'Type a number of hours from 1 to 80.' : null)}
        onSave={(v) => saved(async () => { await saveCapacity(coach, capacityFromTyped(v)); reloadRole(); }, { onUndo: () => saveCapacity(coach, hoursAWeek).then(reloadRole).catch(() => {}) })}
      />
    </>
  );
}

function TimeZones() {
  const p = useCoachPortal();
  const { settings } = p;
  const coachZone = coachZoneOf(settings, deviceZone());
  const saved = useSaved();
  const toast = useToast();
  const saveSettings = useSettingsSave();
  const [editing, setEditing] = useState(false);
  const list = Array.isArray(settings.time_zones) && settings.time_zones.length ? settings.time_zones : START_ZONES;
  const second = settings.second_time_zone || null;
  const all = [...new Set([...START_ZONES, ...list])];
  const shown = all;
  // Any place in the world (follow-up 16): a zone picked from the search joins the list, switched on.
  const addZone = ({ zone: z }) => {
    if (list.some((x) => sameZone(x, z))) { toast.show(`${zonePlace(z)} is on your list already.`); return; }
    const next = [...list, z];
    saved(() => saveSettings({ time_zones: next }), { onUndo: () => saveSettings({ time_zones: list, second_time_zone: second }) }).catch(() => {});
  };
  const toggle = (zone, on) => {
    if (!on && list.length === 1) { toast.show('Keep at least one time zone.'); return; }
    const next = on ? all.filter((z) => list.includes(z) || z === zone) : list.filter((z) => z !== zone);
    saved(() => saveSettings({ time_zones: next, second_time_zone: next.includes(second) ? second : null }), { onUndo: () => saveSettings({ time_zones: list, second_time_zone: second }) }).catch(() => {});
  };
  // B152: the row says what the calendar's second column actually shows (its own place name too), and is edited with the
  // same place search as the column's own "Which place?", saved the same way (secondZonePatch).
  const chosen = settings?.calendars?.second_zone_chosen === true;
  const shownSecond = startingSecondZone({ items: p.calItems, sessions: p.sessions, clients: p.clients, settings, now: new Date(), coachZone });
  const keptPlace = settings?.calendars?.second_zone_place;
  // 14:22 §2: "Country for holidays", as Google Calendar's holiday setting, from a picked place; the time zone's country until then.
  const holidayCountry = holidayCountryOf(settings, coachZone);
  const saveHolidayCountry = async (country) => {
    const plan = holidayCountryPlan(settings, p.googleCalendars, { country, coachZone, coachId: p.coach.id });
    await saveSettings(plan.patch);
    if (plan.calendars.length) await saveRows(p.userId, plan.calendars.map((c) => [TGOOGLE.calendars, c]));
  };
  return (
    <>
      <SettingRow
        label="Second time zone"
        value={{ zone: shownSecond, place: keptPlace?.zone === shownSecond ? keptPlace.place : null }}
        words={secondZoneLabel(shownSecond, settings)}
        editor={({ value, setValue }) => <ZoneSearch label="Second time zone" zone={value?.zone || null} place={value?.place || null} readerZone={coachZone} onChange={setValue} />}
        check={(v) => (v?.zone && isZone(v.zone) ? null : 'Choose a place to carry on.')}
        onSave={(v) => saved(() => saveSettings(secondZonePatch(settings, v.zone, v)), { onUndo: () => saveSettings({ second_time_zone: second, calendars: settings.calendars || {} }) })}
      />
      <p className="cc-note">{chosen ? 'It shows beside your own time on the calendar, and the calendar’s time column offers every city on your list.' : 'It shows beside your own time on the calendar. Until you choose one, it’s where your next client is.'}</p>
      <SettingRow
        label="Country for holidays"
        value={null}
        words={holidayCountryName(holidayCountry) || 'Not chosen yet'}
        editor={({ value, setValue }) => <ZoneSearch label="Country for holidays" zone={value?.zone || null} place={value?.place || null} readerZone={coachZone} onChange={setValue} />}
        check={(v) => (v?.zone && zoneCountry(v.zone) ? null : 'Choose a place in the country to carry on.')}
        onSave={(v) => saved(() => saveHolidayCountry(zoneCountry(v.zone)), { onUndo: () => saveHolidayCountry(holidayCountry) })}
      />
      <p className="cc-note">Its public holidays show on your calendar, as Google Calendar shows them.</p>
      <div className="cc-setrow">
        <span className="cc-setrow-label">Your list</span>
        <span className="cc-setrow-value">{list.length} {list.length === 1 ? 'city' : 'cities'}</span>
        <TextLink onClick={() => setEditing(true)}>Edit this list</TextLink>
      </div>
      <SlidePanel open={editing} onClose={() => setEditing(false)} title="Your time zones">
        <ZoneSearch label="Add a city" readerZone={settings.time_zone || deviceZone()} onChange={addZone} />
        <div className="cc-setlist">
          {shown.length === 0 && <p className="cc-quiet">No city matches.</p>}
          {shown.map((z) => <SwitchRow key={z} label={zonePlace(z)} checked={list.includes(z)} onChange={(on) => toggle(z, on)} />)}
        </div>
      </SlidePanel>
    </>
  );
}

const LIVE_BUILD = typeof __CLARITY_LIVE__ !== 'undefined' && __CLARITY_LIVE__;

/**
 * My calendars: the three show switches, then the two connections (run 3,
 * step 3). With no key the row says, calmly, that it isn't connected on
 * this build; on a build that isn't the live site each service has a
 * stand-in that can be switched on, so the sync can be walked with no key.
 */
function Calendars() {
  const { settings } = useCoachPortal();
  const saved = useSaved();
  const toast = useToast();
  const saveSettings = useSettingsSave();
  const sync = useCalSync();
  const { search } = useLocation();
  const navigate = useNavigate();
  const [told, setTold] = useState(null);
  const cals = settings.calendars || {};
  const set = (key, on) => saved(() => saveSettings({ calendars: { ...cals, [key]: on } }), { onUndo: () => saveSettings({ calendars: cals }) }).catch(() => {});
  // Back from Google's own page: say how it went, once, and tidy the address.
  useEffect(() => {
    const how = new URLSearchParams(search).get('google');
    if (!how) return;
    if (how === 'on') { toast.show(CONNECT_WORDS.connected); sync.refresh(); } else toast.error(CONNECT_WORDS.didntConnect);
    navigate('/coach/settings/calendars', { replace: true });
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [search]);
  const act = async (row) => {
    setTold(null);
    if (row.does === 'explain') { setTold(row.key); return; }
    if (row.does === 'connect') {
      const url = await sync.connect();
      if (url) window.location.assign(url); else toast.error(CONNECT_WORDS.didntConnect);
      return;
    }
    if (row.does === 'disconnect') {
      if (await sync.disconnect()) toast.show(CONNECT_WORDS.disconnected); else toast.error('That didn’t work. Try again in a moment.');
    }
  };
  const rows = connectionRows({ live: LIVE_BUILD, status: sync.status, standIns: sync.standIns, reconnect: sync.reconnect });
  return (
    <>
      {/* Run 8 (UI tester): the portal's own Work, Personal and Family, named apart from Google's own calendars below. */}
      <p className="cc-small-label">{CALENDAR_GROUPS.portal}</p>
      <SwitchRow label="Work" note="Titles for you, Busy to everyone else" checked={calendarShown(settings, 'work')} onChange={(on) => set('work', on)} />
      <SwitchRow label="Personal" note="Titles for you, Busy to everyone else" checked={calendarShown(settings, 'personal')} onChange={(on) => set('personal', on)} />
      <SwitchRow label="Family" note="Titles for you, Busy to everyone else" checked={calendarShown(settings, 'family')} onChange={(on) => set('family', on)} />
      <p className="cc-note">Clients and associates only ever see these as Busy.</p>
      <p className="cc-small-label">Connections</p>
      {rows.map((row) => (
        <div key={row.key}>
          <div className="cc-setrow">
            <span className="cc-setrow-label">{row.label}</span>
            <span className="cc-setrow-value">{row.value}</span>
            {row.action && <TextLink onClick={() => act(row)}>{row.action}</TextLink>}
          </div>
          {(told === row.key || row.value === 'Connected') && <p className="cc-note cc-connect-note" role="status">{row.line}</p>}
        </div>
      ))}
      {sync.problem && !sync.reconnect && <p className="cc-note" role="status">{sync.problem}</p>}
      {/* Run 8: every calendar on the Google account, with a switch each (off until switched on). */}
      <GoogleCalendarSwitches />
      {!LIVE_BUILD && (
        <>
          <SwitchRow label={CONNECT_WORDS.standInGoogle} note={CONNECT_WORDS.standInNote} checked={sync.standIns.google === true} onChange={(on) => sync.setStandIn('google', on)} />
          <SwitchRow label={CONNECT_WORDS.standInZoom} note={CONNECT_WORDS.standInNote} checked={sync.standIns.zoom === true} onChange={(on) => sync.setStandIn('zoom', on)} />
        </>
      )}
    </>
  );
}

function Email() {
  const { userId, settings } = useCoachPortal();
  const saved = useSaved();
  const toast = useToast();
  const saveSettings = useSettingsSave();
  const email = settings.email || {};
  const addresses = useEmailAddresses();
  const copy = async (address) => {
    if (await copyText(address)) toast.show(EMAIL_SETTINGS.copied); else toast.show('That didn’t copy. Select the address and copy it yourself.');
  };
  const standIn = (name, on) => { setEmailStandIn(userId, name, on); addresses.refresh(); };
  /** One address to copy: its name, the address in full (or the calm line until the email service is set up), and Copy. */
  const address = (words, value) => (
    <div className="cc-addr">
      <span><b>{words.label}</b><small className={value ? undefined : 'cc-addr-none'}>{value || (addresses.ready ? EMAIL_SETTINGS.notSetUp : '')}</small></span>
      {value ? <TextLink aria-label={`Copy the ${words.label.toLowerCase()}`} onClick={() => copy(value)}>Copy</TextLink> : <span />}
    </div>
  );
  return (
    <>
      {address({ label: EMAIL_SETTINGS.forward.label }, addresses.todo)}
      <Line title={GMAIL_WORDS.connect} small={addresses.gmail ? GMAIL_WORDS.connected : addresses.standIns.gmail ? GMAIL_WORDS.standInNote : GMAIL_WORDS.notSetUp}><span /></Line>
      <SwitchRow label={EMAIL_SETTINGS.gmail.label} note={EMAIL_SETTINGS.gmail.value} checked={email.log_gmail === true} onChange={(on) => saved(() => saveSettings({ email: { ...email, log_gmail: on } }), { onUndo: () => saveSettings({ email }) }).catch(() => {})} />
      <p className="cc-note cc-email-note">{EMAIL_SETTINGS.gmail.help}</p>
      {address(EMAIL_SETTINGS.copyIn, addresses.log)}
      <p className="cc-note cc-email-note">{EMAIL_SETTINGS.copyIn.help}</p>
      {!LIVE_BUILD && (
        <>
          <SwitchRow label={GMAIL_WORDS.standInCopy} note={CONNECT_WORDS.standInNote} checked={addresses.standIns.copyIn === true} onChange={(on) => standIn('copyIn', on)} />
          <SwitchRow label={GMAIL_WORDS.standIn} note={CONNECT_WORDS.standInNote} checked={addresses.standIns.gmail === true} onChange={(on) => standIn('gmail', on)} />
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Tags and fields
const KINDS = [{ value: 'text', label: 'Text' }, { value: 'number', label: 'Number' }, { value: 'date', label: 'Date' }, { value: 'choice', label: 'Choice' }];
const kindWords = (f) => (f.kind === 'choice' ? `Choice from ${(f.options || []).length}` : KINDS.find((k) => k.value === f.kind)?.label || '');

/** Add or edit one of the coach's own fields. `appliesTo`: 'client' (as on Clients), or 'lead' for a lead's own fields (run 4). */
export function FieldPanel({ draft, setDraft, appliesTo = 'client' }) {
  const portal = useCoachPortal();
  const { userId, coach, state } = portal;
  const fields = appliesTo === 'lead' ? portal.leadFields : portal.fields;
  const saved = useSaved();
  const [problem, setProblem] = useState(null);
  if (!draft) return <SlidePanel open={false} onClose={() => setDraft(null)} title="Add field" />;
  const isNew = !fields.some((f) => f.id === draft.id);
  const set = (change) => { setDraft({ ...draft, ...change }); setProblem(null); };
  const save = async () => {
    const name = clean(draft.name);
    if (!name) { setProblem('Type the field’s name to carry on.'); return; }
    if (fields.some((f) => f.id !== draft.id && f.name.toLowerCase() === name.toLowerCase())) { setProblem('You already have a field with that name.'); return; }
    const picked = draft.kind === 'choice' ? choicesToSave(choiceRows(draft)) : { options: [], problem: null };
    if (picked.problem) { setProblem(picked.problem); return; }
    const { options } = picked;
    const before = fields.find((f) => f.id === draft.id);
    const row = { id: draft.id, coach_id: coach.id, applies_to: appliesTo, name, kind: draft.kind, options, position: before?.position ?? fields.length };
    await saved(() => saveRow(userId, 'coach_fields', row), { message: isNew ? 'Field added' : 'Saved', onUndo: () => (before ? saveRow(userId, 'coach_fields', before) : removeRow(userId, 'coach_fields', row.id)) }).catch(() => {});
    setDraft(null);
  };
  const remove = async () => {
    const before = fields.find((f) => f.id === draft.id);
    const values = rowsOf(state, 'coach_field_values').filter((v) => v.field_id === draft.id);
    await saved(async () => {
      for (const v of values) await removeRow(userId, 'coach_field_values', keyOf('coach_field_values', v));
      await removeRow(userId, 'coach_fields', draft.id);
      return 'saved';
    }, { message: 'Deleted', onUndo: async () => { await saveRow(userId, 'coach_fields', before); for (const v of values) await saveRow(userId, 'coach_field_values', v); } }).catch(() => {});
    setDraft(null);
  };
  return (
    <SlidePanel draftKey={`field:${isNew ? `new:${appliesTo}` : draft?.id}`}
      open
      onClose={() => setDraft(null)}
      title={isNew ? 'Add field' : 'Edit field'}
      footer={<div className="cc-panel-foot">{isNew ? <span /> : <TextLink onClick={remove}>Delete</TextLink>}<Button variant="primary" onClick={save}>{isNew ? 'Add the field' : 'Save my edit'}</Button></div>}
    >
      <div className="cc-field"><TextField label="Name" value={draft.name} placeholder="e.g. Sector" maxLength={60} onChange={(e) => set({ name: e.target.value })} /></div>
      {isNew && <div className="cc-field"><InlineChoice label="Kind" options={KINDS} value={draft.kind} onChange={(v) => set({ kind: v })} form="pills" /></div>}
      {draft.kind === 'choice' && (
        <div className="cc-field" data-field-choices>
          <span className="cc-field-label">{CHOICE_WORDS.label}</span>
          {choiceRows(draft).map((c, i, rows) => (
            // eslint-disable-next-line react/no-array-index-key
            <div key={i} className="cc-field-choice">
              <TextBox lines="one" ariaLabel={CHOICE_WORDS.row(i)} value={c} maxLength={80} onChange={(v) => set({ choices: rows.map((x, j) => (j === i ? v : x)) })} />
              <IconButton label={CHOICE_WORDS.remove(i, c)} onClick={() => set({ choices: rows.filter((_, j) => j !== i) })} />
            </div>
          ))}
          {choiceRows(draft).length < FIELD_CHOICES_MAX && <AddButton onClick={() => set({ choices: [...choiceRows(draft), ''] })}>{CHOICE_WORDS.add}</AddButton>}
        </div>
      )}
      {problem && <p className="cc-problem" role="alert">{problem}</p>}
    </SlidePanel>
  );
}

function TagsAndFields() {
  const { userId, coach, tags, fields, state } = useCoachPortal();
  const saved = useSaved();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [problem, setProblem] = useState(null);
  const [field, setField] = useState(null);
  const links = rowsOf(state, 'coach_tag_links');
  const uses = (id) => links.filter((l) => l.tag_id === id).length;
  const taken = (n, except) => tags.some((t) => t.id !== except && t.name.toLowerCase() === clean(n).toLowerCase());
  const add = async (e) => {
    e.preventDefault();
    if (!clean(name)) { setProblem('Type the tag’s name to carry on.'); return; }
    if (taken(name)) { setProblem('You already have that tag.'); return; }
    const row = { id: newId(), coach_id: coach.id, name: clean(name).slice(0, 40), position: tags.length };
    await saved(() => saveRow(userId, 'coach_tags', row), { message: 'Tag added', onUndo: () => removeRow(userId, 'coach_tags', row.id) }).catch(() => {});
    setName(''); setAdding(false); setProblem(null);
  };
  const removeTag = async (tag) => {
    const mine = links.filter((l) => l.tag_id === tag.id);
    await saved(async () => {
      for (const l of mine) await removeRow(userId, 'coach_tag_links', keyOf('coach_tag_links', l));
      await removeRow(userId, 'coach_tags', tag.id);
      return 'saved';
    }, { message: 'Deleted', onUndo: async () => { await saveRow(userId, 'coach_tags', tag); for (const l of mine) await saveRow(userId, 'coach_tag_links', l); } }).catch(() => {});
  };
  return (
    <>
      <p className="cc-small-label">Tags</p>
      {tags.length === 0 && <p className="cc-quiet">Tags are your own plain words for grouping clients, leads, to-dos and the library. Clients never see them.</p>}
      {tags.map((t) => (
        <SettingRow
          key={t.id}
          label={t.name}
          value={t.name}
          words={`${uses(t.id)} ${uses(t.id) === 1 ? 'use' : 'uses'}`}
          editor={({ value, setValue, label }) => (
            <>
              <TextField label={`Rename ${label}`} value={value ?? ''} maxLength={40} onChange={(e) => setValue(e.target.value)} autoFocus />
              <TextLink onClick={() => removeTag(t)}>Delete this tag</TextLink>
            </>
          )}
          check={(v) => (!clean(v) ? 'Type the tag’s name to carry on.' : taken(v, t.id) ? 'You already have that tag.' : null)}
          onSave={(v) => saved(() => saveRow(userId, 'coach_tags', { ...t, name: clean(v).slice(0, 40) }), { onUndo: () => saveRow(userId, 'coach_tags', t) })}
        />
      ))}
      {adding ? (
        <form noValidate className="cc-setrow cc-setrow--edit" onSubmit={add}>
          <span className="cc-setrow-label">New tag</span>
          <div className="cc-setrow-edit">
            <TextField label="Tag" value={name} maxLength={40} onChange={(e) => { setName(e.target.value); setProblem(null); }} autoFocus />
            {problem && <p className="cc-problem" role="alert">{problem}</p>}
            <div className="cc-setrow-saves"><Button variant="primary" type="submit">Save</Button><Button variant="text" onClick={() => { setAdding(false); setProblem(null); }}>Cancel</Button></div>
          </div>
        </form>
      ) : <div className="cc-add"><AddButton onClick={() => setAdding(true)}>Add tag</AddButton></div>}

      <p className="cc-small-label">Custom fields</p>
      {fields.length === 0 && <p className="cc-quiet">Add your own fields for clients: text, a number, a date or a choice from a list.</p>}
      {fields.map((f) => (
        <div key={f.id} className="cc-setrow">
          <span className="cc-setrow-label">{f.name}</span>
          <span className="cc-setrow-value">{kindWords(f)}</span>
          <TextLink aria-label={`Edit ${f.name}`} onClick={() => setField({ id: f.id, name: f.name, kind: f.kind, optionsText: (f.options || []).join('\n') })}>Edit</TextLink>
        </div>
      ))}
      <div className="cc-add"><AddButton onClick={() => setField({ id: newId(), name: '', kind: 'text', optionsText: '' })}>Add field</AddButton></div>
      <FieldPanel draft={field} setDraft={setField} />
    </>
  );
}

// ---------------------------------------------------------------- A partner's agreement (owner; 092)
// The legal party, its company number (optional) and registered address, and who signs for it and their role: section
// 1's Partner bullet and section 10 of the partner agreement are filled from them (src/content/partnerAgreement.js).
const NO_DETAILS = { party_name: '', company_number: '', registered_address: '', signer_name: '', signer_role: '' };
const DETAIL_FIELDS = [
  ['party_name', 'Legal name', 200],
  ['company_number', 'Company number (optional)', 40],
  ['registered_address', 'Registered address', 400],
  ['signer_name', 'Who signs for them', 160],
  ['signer_role', 'Their role', 80],
];
async function savePartnerDetails(coachId, d) {
  const { error } = await supabase.rpc('partner_details_save', {
    p_coach: coachId, p_party: clean(d.party_name), p_company_number: clean(d.company_number) || null, p_address: clean(d.registered_address),
    p_signer_name: clean(d.signer_name), p_signer_role: clean(d.signer_role),
  });
  if (error) throw new Error(error.code === '22023' && error.message?.length < 120 ? error.message : 'That didn’t save. Check your connection and try again.');
}

function PartnerDetailFields({ value, onChange }) {
  return DETAIL_FIELDS.map(([key, label, max]) => (
    <div key={key} className="cc-field">
      <TextField label={label} value={value[key] || ''} maxLength={max} autoComplete="off" onChange={(e) => onChange({ [key]: e.target.value })} />
    </div>
  ));
}

/** Tim's partner page: the partner agreement's state, the details it's filled from, and each signed version's PDF. */
function PartnerAgreementSection({ partner, state, onSaved }) {
  const toast = useToast();
  const saved = { ...NO_DETAILS, ...(state?.details || {}) };
  const [form, setForm] = useState(() => Object.fromEntries(Object.keys(NO_DETAILS).map((k) => [k, saved[k] || ''])));
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    setBusy(true); setProblem(null);
    try { await savePartnerDetails(partner.coach_id, form); toast.saved({ message: 'Saved' }); onSaved(); } catch (e) { setProblem(e.message); } finally { setBusy(false); }
  };
  const download = async (v) => {
    try { await openPartnerPdf(v, partner.coach_id); } catch { toast.error('That didn’t download. Check your connection and try again.'); }
  };
  return (
    <>
      <p className="cc-small-label">Partner agreement</p>
      {/* The current version's signing shows once, on its own row; the line says only when it isn't signed yet. */}
      {!state?.signed_current && <p className="cc-quiet">{partnerSignedLine(state, shownZone())}</p>}
      {(state?.signatures || []).map((x) => (
        <div key={x.version} className="cc-setrow cc-setrow--still">
          <span className="cc-setrow-label">Version {x.version}</span>
          <span className="cc-setrow-value" data-year="">Signed {signedWhen(x.signed_at, shownZone())}</span>
          <span className="cc-setrow-acts"><TextLink aria-label={`Download version ${x.version}`} onClick={() => download(x.version)}>Download</TextLink></span>
        </div>
      ))}
      <p className="cc-small-label">Their details for the agreement</p>
      <PartnerDetailFields value={form} onChange={(v) => { setForm({ ...form, ...v }); setProblem(null); }} />
      {problem && <ErrorMessage>{problem}</ErrorMessage>}
      <div className="cc-acts"><Button aria-busy={busy || undefined} onClick={save}>Save the details</Button></div>
      <p className="cc-note">A version already signed keeps the details it was signed with.</p>
    </>
  );
}

// ---------------------------------------------------------------- Coaches (owner)
// Who someone added does (075): an associate coach, or a Health Check partner.
const ADD_ROLES = [{ value: 'coach', label: 'Associate coach' }, { value: 'partner', label: 'Health Check partner' }];

function Coaches({ setAdd }) {
  // Every coach and partner, partners included (075): the coach portal's own `coaches` leaves partners out.
  const { coach, allCoaches: coaches, admin, reloadCoaches } = useCoachPortal();
  const finance = usePayData();
  const location = useLocation();
  const saved = useSaved();
  const toast = useToast();
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(location.state?.open === 'coach');
  const [form, setForm] = useState({ firstName: '', fullName: '', firstEdited: false, email: '', role: 'coach', ...NO_DETAILS });
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const others = coaches.filter((c) => c.coach_id !== coach.id);
  // A Health Check partner's links, as counts only (075's partner_hc_counts): never an answer, a name or an email.
  const [partnerCounts, setPartnerCounts] = useState({});
  const hasPartner = others.some((c) => c.role === 'partner');
  useEffect(() => {
    if (!hasPartner) return undefined;
    let live = true;
    supabase.rpc('partner_hc_counts').then(({ data, error }) => { if (live && !error && data && typeof data === 'object') setPartnerCounts(data); });
    return () => { live = false; };
  }, [hasPartner, coaches]);
  // B140 (C54's bugs, cycle 8): each invited coach's state, as Google Workspace shows Pending and Active (151). Before
  // 151 nothing is said, as before.
  const [inviteStates, setInviteStates] = useState({});
  const [inviteTurn, setInviteTurn] = useState(0);
  const [resending, setResending] = useState(null);
  useEffect(() => {
    if (others.length === 0) return undefined;
    let live = true;
    supabase.rpc('coach_invite_states').then(({ data, error }) => {
      if (live && !error && Array.isArray(data)) setInviteStates(Object.fromEntries(data.map((r) => [r.coach_id, r])));
    });
    return () => { live = false; };
  }, [others.length, coaches, inviteTurn]);
  const inviteDay = (at) => dayOfInstant(parseDbTimestamp(at));
  // Inside the row's list after "Associate, ": "invited Tue 8 Dec, not set up yet", "set up Tue 8 Dec".
  const inviteState = (c) => {
    const words = inviteStateWords(inviteStates[c.coach_id], inviteDay, todayIn(shownZone()));
    return words ? words[0].toLowerCase() + words.slice(1) : null;
  };
  const resendInvite = async (c) => {
    if (resending) return;
    if (isOffline()) { toast.show(needsConnection('Sending the invite')); return; }
    setResending(c.coach_id);
    try {
      const answer = await resendCoachInvite(c.coach_id);
      toast.show(answer.sent ? `The invite is on its way to ${answer.email} again.` : 'Nothing is sent from a preview.');
      setInviteTurn((n) => n + 1);
    } catch (error) {
      toast.show(error.message);
    } finally {
      setResending(null);
    }
  };
  // Each partner's partner agreement (092): their details, and whether the current version is signed. Null before 092.
  const [agreements, setAgreements] = useState(null);
  const [agreementTurn, setAgreementTurn] = useState(0);
  useEffect(() => {
    if (!hasPartner) return undefined;
    let live = true;
    supabase.rpc('partner_agreements_for_owner').then(({ data, error }) => { if (live && !error && data && typeof data === 'object') setAgreements(data); });
    return () => { live = false; };
  }, [hasPartner, coaches, agreementTurn]);
  // "Add a coach" is the 32px square in the card's head (Stage E UI tester, item 17; Claude's walk of Stage C), not the
  // old add row: the section's card is Settings', so the pane hands it its add.
  useEffect(() => {
    setAdd?.({ label: 'Add a coach', haspopup: 'dialog', onClick: () => setAdding(true) });
    return () => setAdd?.(null);
  }, [setAdd]);
  // Reset authenticator (Phase 6a run 5; M26 seq 7, "Tim resets an
  // associate's authenticator"): the owner only, never their own, through
  // the server (api/_routes/coach-auth-reset.js: the service key never reaches the
  // browser). It can't be put back, so the panel asks first and the toast
  // has no Undo (like deleting a client's data).
  const [more, setMore] = useState(null);
  const [moreAt, setMoreAt] = useState(null);
  const [resetting, setResetting] = useState(null);
  const [resetProblem, setResetProblem] = useState(null);
  // "Nothing has changed here" (a deployment that may not reset: api/_testProject.js) isn't a problem: a quiet note.
  const [resetNote, setResetNote] = useState(null);
  const [resetBusy, setResetBusy] = useState(false);
  const resetFor = others.find((c) => c.coach_id === resetting) || null;
  const reset = async () => {
    if (!resetFor || resetBusy) return;
    setResetProblem(null);
    setResetNote(null);
    if (isOffline()) { setResetProblem(needsConnection(COACH_AUTH_WORDS.offline.reset)); return; }
    setResetBusy(true);
    try {
      const { data } = await supabase.auth.getSession();
      const answer = await resetCoachAuthenticator({ coachId: resetFor.coach_id, token: data?.session?.access_token || '' });
      if (answer.status === 'done') {
        toast.show(resetWords(resetFor.first_name).done);
        setResetting(null);
        reloadCoaches();
        return;
      }
      if (answer.status === 'offline') { setResetProblem(needsConnection(COACH_AUTH_WORDS.offline.reset)); return; }
      if (answer.status === 'not_live' && answer.message) { setResetNote(answer.message); return; }
      setResetProblem(answer.message || needsConnection(COACH_AUTH_WORDS.offline.reset));
    } finally {
      setResetBusy(false);
    }
  };
  const resetText = resetFor ? resetWords(resetFor.first_name) : null;
  // A rate reads "£100/hr" with no spaces, and a screen reader hears "per hour" (Tim, 19 Nov).
  const money = (c) => (c.hourly_rate == null ? null : (
    <span className="cc-rate">
      {/* The one money formatter (cycle 5, B72: "US$100", never Intl's own symbols). */}
      {isCurrency(c.rate_currency || 'GBP') ? moneyText(toMinor(Number(c.hourly_rate), c.rate_currency || 'GBP'), c.rate_currency || 'GBP') : `${c.rate_currency} ${Number(c.hourly_rate)}`}
      <span aria-hidden="true">/hr</span><span className="ds-sr"> per hour</span>
    </span>
  ));
  const facts = (c) => {
    if (c.role === 'partner') {
      const n = partnerCounts[c.coach_id];
      const sent = n ? (Number(n.sent) > 0 ? `${n.sent} sent, ${Number(n.finished) > 0 ? `${n.finished} finished` : 'none finished yet'}` : 'none sent yet') : null;
      // "Signed 4 Dec 2026, 10:12" or "Not signed yet" (092), once the agreements are known.
      const signedLine = agreements ? partnerSignedLine(agreements.partners?.[c.coach_id], shownZone()) : null;
      return [c.active ? 'Health Check partner' : 'Switched off', inviteState(c), sent, signedLine].filter(Boolean).join(', ');
    }
    // No bare "0 clients" (Stage E UI tester, item 17): "no clients yet" until there's one.
    const count = c.clients == null ? null : Number(c.clients) > 0 ? `${c.clients} ${Number(c.clients) === 1 ? 'client' : 'clients'}` : 'no clients yet';
    const words = [c.active ? 'Associate' : 'Switched off', inviteState(c), count].filter(Boolean).join(', ');
    return c.hourly_rate == null ? words : <>{words}, {money(c)}</>;
  };
  const chosen = others.find((c) => c.coach_id === open) || null;
  const theirs = chosen ? admin.filter((a) => a.coach_id === chosen.coach_id && a.status !== 'past') : [];
  const run = (work, message) => saved(async () => { await work(); reloadCoaches(); }, { message }).catch(() => {});
  const add = async () => {
    if (busy) return;
    if (!clean(form.firstName)) { setProblem('Type their full name to carry on.'); return; }
    if (!isEmail(clean(form.email).toLowerCase())) { setProblem('Type their email to carry on.'); return; }
    setBusy(true);
    try {
      const answer = await addCoach({ firstName: clean(form.firstName), fullName: clean(form.fullName) || null, email: clean(form.email).toLowerCase(), role: form.role });
      // A partner's details for their partner agreement (092), once their coach row is there (never on a preview).
      if (form.role === 'partner' && answer.sent && clean(form.party_name)) {
        const { data: made } = await supabase.from('coaches').select('id').eq('email', clean(form.email).toLowerCase()).eq('role', 'partner').maybeSingle();
        if (made?.id) await savePartnerDetails(made.id, form).catch(() => {});
      }
      toast.show(answer.sent ? `The invite is on its way to ${clean(form.email).toLowerCase()}.` : 'Added. Nothing is sent from a preview.');
      setAdding(false); setForm({ firstName: '', fullName: '', firstEdited: false, email: '', role: 'coach', ...NO_DETAILS }); setProblem(null);
      reloadCoaches();
    } catch (error) {
      setProblem(error.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {others.length === 0 && <p className="cc-quiet">You’re the only coach. An associate you add gets their own sign-in and sees only their own clients.</p>}
      {others.map((c) => (
        <div key={c.coach_id} className="cc-setrow">
          <span className="cc-setrow-label">{c.full_name || c.first_name}</span>
          {/* A partner's "Signed 4 Dec 2026, 10:12" is a signing record, so it keeps its year (Tim, 3 Dec; data-year). */}
          <span className="cc-setrow-value" data-year={c.role === 'partner' ? '' : undefined}>{facts(c)}</span>
          <span className="cc-setrow-acts">
            {/* B140: Send the invite again while they haven't set up (Google Workspace's Resend invite). */}
            {c.active && invitePending(inviteStates[c.coach_id]) ? (
              <TextLink aria-label={`Send the invite again to ${c.full_name || c.first_name}`} aria-busy={resending === c.coach_id || undefined} onClick={() => resendInvite(c)}>Send the invite again</TextLink>
            ) : null}
            <TextLink aria-label={`Edit ${c.full_name || c.first_name}`} onClick={() => setOpen(c.coach_id)}>{c.profile_waiting ? `Approve ${possessive(c.first_name)} profile` : 'Edit'}</TextLink>
            {/* The More menu: Reset authenticator (Phase 6a run 5), for a switched-on associate only. */}
            {c.active && c.role !== 'owner' ? (
              <button type="button" className="cc-round cc-auth-more" aria-haspopup="menu" aria-expanded={more === c.coach_id} aria-label={`More for ${c.full_name || c.first_name}`} onClick={(e) => { setMoreAt(e.currentTarget); setMore(c.coach_id); }}>{MORE_DOTS}</button>
            ) : null}
          </span>
        </div>
      ))}
      <PopMenu open={Boolean(more)} onClose={() => setMore(null)} anchorRef={{ current: moreAt }} title="More">
        <MenuItem onClick={() => { setResetting(more); setMore(null); setResetProblem(null); setResetNote(null); }}>{COACH_AUTH_WORDS.reset.menu}</MenuItem>
      </PopMenu>
      {/* Each associate's hours and pay this month (Phase 6b run 2, step 5; M11 C12), once Finances' data is here. */}
      {finance.ready && others.filter((c) => c.active && c.role !== 'owner' && c.role !== 'partner' && (c.hourly_rate != null || finance.statements.some((s) => s.associate_id === c.coach_id))).map((c) => (
        <AssociateSection key={`pay:${c.coach_id}`} associate={c} onOpenClients={() => setOpen(c.coach_id)} />
      ))}

      <SlidePanel open={Boolean(chosen)} onClose={() => setOpen(null)} title={chosen ? chosen.full_name || chosen.first_name : ''}>
        {chosen && (
          <>
            {chosen.profile_waiting && (
              <div className="cc-acts">
                <Button variant="primary" onClick={() => run(() => decideProfile(chosen.coach_id, true), 'Profile approved')}>Approve the profile</Button>
                <TextLink onClick={() => run(() => decideProfile(chosen.coach_id, false), 'Asked for an edit')}>Ask for an edit</TextLink>
              </div>
            )}
            {/* A Health Check partner has no pay rate and holds no clients (075). */}
            {chosen.role !== 'partner' && <SettingRow
              label="Pay an hour"
              value={chosen.hourly_rate == null ? '' : String(Number(chosen.hourly_rate))}
              words={money(chosen) || 'Not set'}
              editor={textEditor({ inputMode: 'decimal' })}
              check={(v) => (!clean(v) || (Number(v) >= 0 && Number(v) <= 100000) ? null : 'Type an amount, such as 100.')}
              onSave={(v) => run(() => saveCoachFacts(chosen.coach_id, { hourly_rate: clean(v) ? Number(v) : null }))}
            />}
            {chosen.role !== 'partner' && <p className="cc-small-label">{possessive(chosen.first_name)} clients</p>}
            {chosen.role === 'partner' && <p className="cc-quiet">{chosen.first_name} sends Health Checks to their own contacts, and the answers go to them alone.</p>}
            {chosen.role === 'partner' && agreements && (
              <PartnerAgreementSection partner={chosen} state={agreements.partners?.[chosen.coach_id]} onSaved={() => setAgreementTurn((n) => n + 1)} />
            )}
            {chosen.role !== 'partner' && theirs.length === 0 && <p className="cc-quiet">{chosen.first_name} has no clients yet.</p>}
            {theirs.map((a) => (
              <div key={a.profile_id} className="cc-setrow cc-setrow--still">
                <span className="cc-setrow-label">{a.name}</span>
                <span className="cc-setrow-value">{[a.organisation_name, countsSessions(a.engagement_kind) && a.sessions_total ? `${Math.max(0, a.sessions_total - a.sessions_held)} of ${a.sessions_total} to go` : null].filter(Boolean).join(', ')}</span>
              </div>
            ))}
            {chosen.role !== 'partner' && <p className="cc-note">You see their names, engagements and sessions, never their coaching notes.</p>}
            <SwitchRow
              label="Switched on"
              note={theirs.length ? `Move ${possessive(chosen.first_name)} clients before switching them off.` : 'Switched off, they can’t open the coach portal.'}
              checked={chosen.active}
              onChange={(on) => run(() => switchCoach(chosen.coach_id, on), on ? 'Switched on' : 'Switched off')}
            />
          </>
        )}
      </SlidePanel>

      <SlidePanel
        open={Boolean(resetFor)}
        onClose={() => setResetting(null)}
        title={resetText?.title || ''}
        footer={resetText ? (
          <div className="cc-panel-foot cc-panel-foot--end">
            <TextLink onClick={() => setResetting(null)}>{resetText.keep}</TextLink>
            <Button variant="primary" aria-busy={resetBusy || undefined} onClick={reset}>{resetText.button}</Button>
          </div>
        ) : null}
      >
        {resetText && (
          <>
            {resetText.lines.map((line) => <p key={line} className="cc-auth-line">{line}</p>)}
            {/* The calm error the coach portal's panels use (ErrorMessage: the soft tint, never red). */}
            {resetProblem && <ErrorMessage>{resetProblem}</ErrorMessage>}
            {resetNote && !resetProblem && <p className="cc-note" role="status">{resetNote}</p>}
          </>
        )}
      </SlidePanel>

      <SlidePanel draftKey="coach:new" open={adding} onClose={() => setAdding(false)} title={form.role === 'partner' ? 'Add a Health Check partner' : 'Add a coach'} footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" aria-busy={busy || undefined} onClick={add}>Send the invite</Button></div>}>
        {/* FC14 (C54, cycle 8; Google Workspace's one name): one Full name box; the first name (what emails greet them
            by, B80) is its first word, said under it and edited in place for a name like "Ana Lúcia". */}
        <div className="cc-field"><TextField label="Full name" value={form.fullName} maxLength={120} autoComplete="off" onChange={(e) => {
          const fullName = e.target.value;
          setForm({ ...form, fullName, ...(form.firstEdited ? {} : { firstName: firstName(fullName) }) }); setProblem(null);
        }} /></div>
        {form.firstEdited
          ? <div className="cc-field"><TextField label="First name" value={form.firstName} maxLength={60} autoComplete="off" autoFocus onChange={(e) => { setForm({ ...form, firstName: e.target.value }); setProblem(null); }} /></div>
          : clean(form.firstName) && <p className="cc-note">{calledLine(clean(form.firstName))} <InlineLink aria-label="Edit their first name" onClick={() => setForm({ ...form, firstEdited: true })}>Edit</InlineLink></p>}
        <div className="cc-field"><TextField label="Email" type="email" value={form.email} autoComplete="off" onChange={(e) => { setForm({ ...form, email: e.target.value }); setProblem(null); }} /></div>
        {/* An associate coach, or a Health Check partner (075): sends outside Health Checks to their own contacts. */}
        <div className="cc-field"><InlineChoice label="What will they do?" options={ADD_ROLES} value={form.role} onChange={(v) => setForm({ ...form, role: v })} /></div>
        {form.role === 'partner' && <PartnerDetailFields value={form} onChange={(v) => { setForm({ ...form, ...v }); setProblem(null); }} />}
        {problem && <p className="cc-problem" role="alert">{problem}</p>}
        <p className="cc-note">{form.role === 'partner'
          ? 'They get an invite to set their password, then sign in at the coaches’ page. They can send Health Checks and see only their own.'
          : 'They get an invite to set their password, then sign in at the coaches’ page. They see only their own clients.'}</p>
      </SlidePanel>
    </>
  );
}

// ---------------------------------------------------------------- Activity log (owner)
function ActivityLog() {
  const { state, todayKey } = useCoachPortal();
  const rows = rowsOf(state, 'activity_log').sort((a, b) => parseDbTimestamp(b.created_at) - parseDbTimestamp(a.created_at)).slice(0, 200);
  const when = (at) => {
    // On the coach's own clock (the shown zone; the Friday pack, part 1).
    const d = parseDbTimestamp(at);
    const key = dayOfInstant(d);
    return key === todayKey ? `Today, ${clockOfInstant(d)}` : dayWords(key, todayKey);
  };
  if (rows.length === 0) return <p className="cc-quiet">Nothing is logged yet. Moving a client, a merge, a deletion and an export each show here.</p>;
  return rows.map((r) => (
    <div key={r.id} className="cc-setrow cc-setrow--still">
      <span className="cc-setrow-label">{when(r.created_at)}</span>
      <span className="cc-setrow-value">{[r.actor_name, r.summary].filter(Boolean).join(' ')}</span>
    </div>
  ));
}

// ---------------------------------------------------------------- Appearance (Stage D, item 12: was Look)
function Appearance() {
  const { choice, setChoice } = useColourMode();
  const help = useHiddenHelp();
  return (
    <>
    <SettingRow
      label="Appearance"
      value={choice}
      words={LOOKS.find((l) => l.value === choice)?.label}
      editor={({ value, setValue }) => <InlineChoice ariaLabel="Appearance" options={LOOKS} value={value} onChange={setValue} form="pills" />}
      onSave={async (v) => { setChoice(v); }}
    />
    <Line title="Hidden help" small={help.count === 0 ? 'Nothing is hidden.' : help.count === 1 ? '1 explanation is hidden.' : `${help.count} explanations are hidden.`}>
      {help.count > 0 && <Button variant="text" onClick={help.showAll}>Show it again</Button>}
    </Line>
    </>
  );
}

// Business (Polish 1, Stage C, the PDFs): the company's name and number, website, email and bank details every PDF
// prints (068). The owner's alone, after Agreements (SETTINGS_SECTIONS in src/lib/coach/navigation.js).
// Sections drawn as their own cards already (Agreements: the terms, packages and What to say), never a card in a card.
const OWN_CARDS = new Set(['agreements']);

const PANES = { business: BusinessSettings, you: YourDetails, 'sign-in-security': CoachSignInSecurity, away: AwayAndCover, notifications: Notifications, booking: BookingSettings, hours: WorkingHours, zones: TimeZones, calendars: Calendars, agreements: AgreementSettings, email: Email, tags: TagsAndFields, coaches: Coaches, log: ActivityLog, appearance: Appearance };
// Older section addresses that land on their section's new name (Stage D, item 12).
const SECTION_ALIASES = { look: 'appearance' };

export default function Settings() {
  const { isOwner } = useCoachPortal();
  const { section } = useParams();
  const navigate = useNavigate();
  const isPhone = useIsPhone();
  // Settings › Email waits for inbound email (FC16): its address goes back to the list like any section not here.
  const sections = settingsSectionsFor(isOwner);
  const known = sections.find((s) => s.key === section);
  // An address for a section this coach doesn't have goes back to the list.
  const alias = SECTION_ALIASES[section];
  useEffect(() => { if (section && !known) navigate(alias ? `/coach/settings/${alias}` : '/coach/settings', { replace: true }); }, [section, known, alias, navigate]);
  const chosen = known || (isPhone ? null : sections[0]);
  const Pane = chosen ? PANES[chosen.key] : null;
  // A pane's "+ Add" for its card's head (the 32px square, AddLink), set by the pane itself (Coaches' "Add a coach").
  const [paneAdd, setPaneAdd] = useState(null);

  // Each section is a real link (rule 19): a plain click opens it here, a modified or middle click in a new tab.
  const go = (e, key) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(`/coach/settings/${key}`);
  };
  if (isPhone && !chosen) {
    return (
      <div className="cc-page">
        <div className="cc-col">
          <PageOpening title="Settings" line={SETTINGS_LINE} />
          <Card className="cc-part cc-set-list" aria-label="Settings sections">
            {sections.map((s) => <Row key={s.key} name={s.label} href={`/coach/settings/${s.key}`} onClick={(e) => go(e, s.key)} />)}
          </Card>
        </div>
      </div>
    );
  }
  if (isPhone) {
    return (
      <div className="cc-page">
        <div className="cc-col">
          <Back to="Settings" onClick={() => navigate('/coach/settings')} />
          <PageOpening title={chosen.label} line={chosen.key === 'sign-in-security' ? SIGN_IN_LINES.security : settingsSectionLine(chosen.label)} />
          {/* Each section's settings in one card (UI tester P12), as every other page's. */}
          <div className="cc-settings">{OWN_CARDS.has(chosen.key) ? <section className="cc-setpane" aria-label={chosen.label}><Pane /></section> : <Card className="cc-setpane" aria-label={chosen.label} add={paneAdd}><Pane setAdd={setPaneAdd} /></Card>}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="cc-page">
      <div className="cc-col cc-col--wide">
        <PageOpening title="Settings" line={SETTINGS_LINE} />
        <div className="cc-settings">
          <nav className="cc-setnav" aria-label="Settings sections">
            {sections.map((s) => (
              <a key={s.key} href={`/coach/settings/${s.key}`} className="cc-setnav-item" aria-current={s.key === chosen.key ? 'page' : undefined} onClick={(e) => go(e, s.key)}>{s.label}</a>
            ))}
          </nav>
          {OWN_CARDS.has(chosen.key) ? (
            <section className="cc-setpane ds-section" aria-labelledby="cc-set-h">
              <div className="ds-section-head"><h2 id="cc-set-h" className="ds-section-title">{chosen.label}</h2></div>
              <Pane key={chosen.key} />
            </section>
          ) : (
            <Card className="cc-setpane" label={chosen.label} aria-label={chosen.label} add={paneAdd}>
              <Pane key={chosen.key} setAdd={setPaneAdd} />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
