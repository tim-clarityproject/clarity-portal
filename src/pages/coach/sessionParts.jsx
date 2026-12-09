import { useEffect, useRef, useState } from 'react';
import { DONT_RECORD } from '../../lib/agreements/signingChoices';
import { useNavigate } from 'react-router-dom';
import { Button, DatePicker, Dropdown, InlineChoice, SlidePanel, TimePick, useToast } from '../../components/design';
import { coach118Ready, coach118ReadyNow, rowsOf, saveRows } from '../../lib/coach/store';
import { addDays, dayWords, firstName } from '../../lib/coach/model';
import { clientTimeWords, coachZoneOf } from '../../lib/coach/calendar';
import { deviceZone, isZone, sameZone } from '../../lib/time/index.js';
import { engagementLengths, engagementPlace, instantFrom, oneRecapWords, placeLine, SESSION_KINDS, SESSION_LENGTHS, sessionLengthOk, sessionRow, toWriteUp } from '../../lib/coach/day';
import { addSession } from '../../lib/coach/sessionActions';
import { removePairs } from '../../lib/coach/todoActions';
import { possessive } from '../../lib/possessive';
import { lengthMenu, lengthWords, OTHER_LENGTH, otherLengths } from '../../lib/coach/engagementForm';
import { Row, useCoachPortal } from './parts';
import './sessions.css';

// Sessions, in parts (Phase 6a run 2, step 5; M11): who a session is with,
// the list of sessions on a client's or a group's page, and Add session.
// The brief, After a call and the client's and group's pages all use them.

const SAVE_PROBLEM = 'That didn’t save. Check your connection and try again.';
export const LENGTHS = SESSION_LENGTHS.map((m) => ({ value: String(m), label: `${m} minutes` }));
export const lengthOptions = (lengths) => lengths.map((m) => ({ value: String(m), label: `${m} minutes` }));

/**
 * A session's length (B179; cycle 25, NEXT.md 9 Dec 08:22 answer 4): one "Length" drop-down at every size, as Google
 * Calendar's and Calendly's: the engagement's lengths first, then 30, 45, 60, 75, 90 and 120 minutes, then "Other…",
 * which opens a picker in 15-minute steps. Never typed. `label` stays for older callers; the menu reads "Length".
 */
export function SessionLength({ lengths, minutes, wide = true, onChange, className = '' }) {
  const { options } = lengthMenu(lengths, minutes, { wide });
  const [otherOpen, setOtherOpen] = useState(false);
  const listed = options.map((o) => o.value);
  return (
    <div className={className} data-field="session-length">
      <Dropdown
        label="Length"
        placeholder="Choose a length"
        options={options}
        value={otherOpen ? OTHER_LENGTH : minutes != null && listed.includes(String(minutes)) ? String(minutes) : null}
        onChange={(v) => {
          if (v === OTHER_LENGTH) { setOtherOpen(true); return; }
          setOtherOpen(false);
          onChange(Number(v));
        }}
      />
      {otherOpen && (
        <div className="cc-field" data-field="session-length-other">
          <Dropdown
            label="Other length"
            placeholder="Choose a length"
            options={otherLengths(null, 480).filter((m) => !listed.includes(String(m))).map((m) => ({ value: String(m), label: lengthWords(m) }))}
            value={null}
            onChange={(v) => { setOtherOpen(false); onChange(Number(v)); }}
          />
        </div>
      )}
    </div>
  );
}

/**
 * The lengths and place a session with this engagement is offered (item 61, 118): exactly the engagement's own
 * lengths, the usual one first, and its place; with no engagement the usual lengths, on Zoom. Until 118 is there only
 * 30, 60 and 90 (050's check), as before. `keep`: a length already saved stays a choice (a session's own).
 */
export function useSessionOffer(engagement, keep = null) {
  const coachMobile = useCoachPortal().coach?.mobile || null;
  const [wide, setWide] = useState(() => coach118ReadyNow() !== false);
  useEffect(() => { let live = true; coach118Ready().then((r) => { if (live && r != null) setWide(r !== false); }); return () => { live = false; }; }, []);
  const lengths = engagementLengths(engagement, { wide });
  if (sessionLengthOk(keep) && !lengths.includes(Number(keep))) lengths.push(Number(keep));
  // 130: when the client calls, the place is the number they ring, the coach's own mobile.
  // `menu` (cycle 25): the lengths the one Length menu puts first, the engagement's own, else the usual 60 alone (the
  // menu adds the usual lengths in order after it).
  return { lengths, menu: engagement ? lengths : lengths.slice(0, 1), place: engagementPlace(engagement, { coachMobile }), wide };
}
const CLIENT_KINDS = ['coaching', 'three_way', 'review'].map((k) => ({ value: k, label: SESSION_KINDS[k] }));

/** Runs a save, then says so with Undo for 10 seconds; an error says what happened, then what to do. */
export function useSay() {
  const toast = useToast();
  return async (work, message = 'Saved', onUndo) => {
    try {
      const status = await work();
      if (message) toast.saved({ message: status === 'queued' ? 'Will sync' : message, onUndo, long: true });
      return true;
    } catch (error) {
      toast.error(error?.message && !/fetch|network/i.test(error.message) ? error.message : SAVE_PROBLEM);
      return false;
    }
  };
}

/** Who a session is with: the client or the group, their name, and where their page is. */
export function useSessionWho() {
  const { clients, groups, state } = useCoachPortal();
  const members = rowsOf(state, 'coach_group_members');
  return (session) => {
    if (!session) return null;
    if (session.group_id) {
      const group = groups.find((g) => g.id === session.group_id) || null;
      const people = members.filter((m) => m.group_id === session.group_id);
      return { group, client: null, name: group?.name || 'Group', first: 'the group', people: people.length, members: people, to: group ? `/coach/groups/${group.id}` : '/coach/clients?tab=groups' };
    }
    const client = clients.find((c) => c.id === session.profile_id) || null;
    return { group: null, client, name: client?.name || 'Client', first: firstName(client?.name) || 'your client', people: 0, members: [], to: client ? `/coach/clients/${client.id}` : '/coach/clients' };
  };
}

/** Every session given, newest first, each row opening After a call. A group's written-up session says "One recap to all 6". */
export function SessionRows({ sessions, people = 0, label, dontRecord = false }) {
  const { todayKey, now } = useCoachPortal();
  const navigate = useNavigate();
  const sorted = [...sessions].sort((a, b) => new Date(b.starts_at) - new Date(a.starts_at));
  if (!sorted.length) return null;
  return (
    <div className="cc-rows cc-ses-rows" role="list" aria-label={label}>
      {sorted.map((s) => {
        const r = sessionRow(s, todayKey);
        const waiting = !s.outcome && toWriteUp([s], now).length > 0;
        const shown = people > 0 && s.outcome === 'held' ? [r.facts[0], oneRecapWords(people), ...r.facts.slice(1)] : waiting ? [...r.facts, 'To write up'] : r.facts;
        // The client asked not to be recorded (086): on each session still to come.
        const facts = dontRecord && !s.outcome && !waiting ? [...shown, DONT_RECORD] : shown;
        return (
          <div key={s.id} role="listitem">
            <Row title={r.title} facts={facts} when={r.when} label={`${r.title}, ${[...facts, r.when].filter(Boolean).join(', ')}. Open`} onClick={() => navigate(`/coach/sessions/${s.id}`)} />
          </div>
        );
      })}
    </div>
  );
}

/**
 * T4, F2: under a session's day and time, the client's own clock when they live in another zone, as Google Calendar
 * shows a guest's time: "Sam’s time: 9:30 am Chicago." Nothing when the zones agree or no time is chosen yet.
 */
export function ClientTimeLine({ day, time, client }) {
  const { settings } = useCoachPortal();
  const coachZone = coachZoneOf(settings, deviceZone());
  const zone = client?.time_zone;
  const at = day && time ? instantFrom(day, time) : null;
  if (!at || !isZone(zone) || !isZone(coachZone) || sameZone(zone, coachZone)) return null;
  return <p className="cc-quiet" role="status">{`${possessive(firstName(client.name) || 'Their')} time: ${clientTimeWords(at, zone, coachZone)}.`}</p>;
}

/**
 * Add session: the day, the time, how long and the kind. A group's is a
 * Group session, and each member who counts against their own engagement
 * is named on it. The button is never greyed out.
 * @param {{ open: boolean, onClose: () => void, profile?: object, group?: object, engagement?: object }} props
 */
export function AddSessionPanel({ open, onClose, profile = null, group = null, engagement = null }) {
  const { userId, coach, state, todayKey, settings } = useCoachPortal();
  const say = useSay();
  const [day, setDay] = useState('');
  const [time, setTime] = useState('');
  const [minutes, setMinutes] = useState('60');
  const [kind, setKind] = useState('coaching');
  const [problem, setProblem] = useState(null);
  const busy = useRef(false);
  const offer = useSessionOffer(group ? null : engagement);
  const usual = String(offer.lengths[0]);
  useEffect(() => { if (open) { setDay(''); setTime(''); setMinutes(usual); setKind('coaching'); setProblem(null); } }, [open, usual]);

  const add = async () => {
    if (busy.current) return; // one session a press
    const startsAt = instantFrom(day, time);
    if (!startsAt) { setProblem('Choose the day and the time to carry on.'); return; }
    busy.current = true;
    try {
      let made = null;
      const ok = await say(async () => {
        made = await addSession(userId, {
          coachId: coach.id, profileId: profile?.id || null, groupId: group?.id || null, engagementId: engagement?.id || null,
          kind: group ? 'group' : kind, startsAt, minutes: Number(minutes),
          // The engagement's place (item 61): a phone call carries the number, in person the place.
          placeKind: group ? null : offer.place.kind, location: group ? null : offer.place.place, whoCalls: group ? null : offer.place.whoCalls,
          // Its call on the calendar (so it gets its reminders): the client's own zone, or the coach's for a group (as Book a call).
          title: group?.name || profile?.name || '', zone: (!group && isZone(profile?.time_zone)) ? profile.time_zone : coachZoneOf(settings, deviceZone()),
          members: group ? rowsOf(state, 'coach_group_members').filter((m) => m.group_id === group.id) : [], engagements: rowsOf(state, 'engagements'),
        });
        return 'saved';
      }, 'Session added', () => (made ? removePairs(userId, made.pairs) : null));
      if (ok) onClose();
    } finally { busy.current = false; }
  };

  return (
    <SlidePanel draftKey={`session:new:${engagement?.id || profile?.id || group?.id || 'none'}`} open={open} onClose={onClose} title="Add session" footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" className="ds-panel-go" onClick={add}>Add session</Button></div>}>
      <div className="cc-field cc-two cc-ses-two">
        <DatePicker label="Which day?" value={day} min={addDays(todayKey, -730)} max={addDays(todayKey, 730)} placeholder="Choose a day" format={(k) => dayWords(k, todayKey)} onChange={(k) => { setDay(k); setProblem(null); }} />
        <TimePick label="What time?" value={time} onChange={(v) => { setTime(v); setProblem(null); }} />
      </div>
      {!group && <ClientTimeLine day={day} time={time} client={profile} />}
      {problem && <p className="cc-problem" role="alert">{problem}</p>}
      <div className="cc-field">
        {/* B179 (cycle 25): the one Length menu, as the session's own page. */}
        <SessionLength lengths={offer.menu} minutes={minutes == null ? null : Number(minutes)} wide={offer.wide} onChange={(m) => setMinutes(String(m))} />
        {!group && engagement && profile?.name && <p className="cc-note">{`${placeLine(offer.place)}, as ${possessive(firstName(profile.name))} engagement says.`}</p>}
      </div>
      {!group && <div className="cc-field"><Dropdown label="What kind is it?" options={CLIENT_KINDS} value={kind} onChange={setKind} /></div>}
    </SlidePanel>
  );
}

/** Saves rows again (Undo for something deleted). */
export const putBack = (userId, pairs) => saveRows(userId, pairs).catch(() => {});
