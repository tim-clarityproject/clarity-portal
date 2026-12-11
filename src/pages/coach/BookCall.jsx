import { bookPausedLine, clientPauseOf } from '../../lib/coach/clientPause';
import { copyText } from '../../lib/copyText';
import { useRefusalInView } from './refusalInView.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Dropdown, FreeMonth, InlineChoice, SlidePanel, Stepper, TextBox, TextField, TimePick, useToast, WhereBox } from '../../components/design';
import { placesUsedBefore } from '../../lib/coach/whereBox';
import { monthOf, stepMonth } from '../../components/design/freeMonths';
import { addDays, dayKeyWords, wallClock, zoneLabel } from '../../lib/time/index.js';
import { supabase } from '../../lib/supabase';
import { coachCalReadyNow, coachState, ensureCalRange, loadCoach, newId, noteRows, rowsOf, saveRow, saveRows, useCoachFirstLoaded } from '../../lib/coach/store';
import { firstName } from '../../lib/coach/model';
import {
  anchorZone, bookClientOf, linkOffersNothing, noOpenTimesLine, BOOK_KINDS, CHECKING_CALENDAR, coachFreeStarts, freeTimesByDay, startsInHours, holidayZonesFor, OUTSIDE_ENGAGEMENT, SEVERAL_KINDS, BOOK_PATHS, bookingLinkText, BOOK_WITH_SOMEONE_ELSE, bookCallLabel, bookCallPlan, BOOKING_LENGTHS, BOOKING_WORDS, bookFromDay, bookSuggestions, noSharedHours, OUTSIDE_HOURS, OUTSIDE_HOURS_LINE, inHoursFirst, startInHours, outsideHoursSuggestions, bookWhenWords, bookWhoChoices, callProblem,
  CLASH_ACTION, holidayLineFor, HOW_OFTEN, invited, INVITED_EXAMPLE, INVITED_LABEL, linkCopiedWords, LINK_PURPOSES, linkPurposeFor, linkState, LINK_STATE_WORDS, newLink, publicLink, SERIES_MAX,
  coachLimitLines, seriesClashes, seriesStarts, startingCallTypes, suggestedLengthLine, suggestionWords, suggestTimes, TRAVEL_HELP, TRAVEL_LABEL, typedStart,
} from '../../lib/coach/calendar';
import { TextLink, useCoachPortal } from './parts';
import { lengthOptions, useSessionOffer } from './sessionParts';
import { SESSION_LENGTHS, theyCallLine } from '../../lib/coach/day';
import './booking.css';
import { possessive } from '../../lib/possessive';

// Book a call and the single-use link (Phase 6a run 3; M11's "book" and
// "slink"): two side panels over the calendar. A call is anchored to the
// client's own zone (a three-way or a group to the booker's, or the
// organisation's main office, and it says which); both clocks show, with
// both days when they differ; a public holiday where the client is says so
// before anything is booked. Every rule and word is calendar.js's. Nothing
// here sends anything: an invite goes only once Google Calendar is connected.

// Item 61 (cycle 5): Zoom, phone or in person, the client's engagement choosing first (118), now in the one-box Where?
// (WhereBox; NEXT.md 9 Dec 18:22).
const LENGTHS = BOOKING_LENGTHS.map((m) => ({ value: String(m), label: `${m} minutes` }));
const TRAVEL = [{ value: '0', label: 'None' }, ...[15, 30, 45, 60, 90].map((m) => ({ value: String(m), label: `${m} minutes` }))];
const FIRST_TIMES = 3;
const startsKeyOf = (list) => list.map((x) => x.getTime()).join(',');
// How far ahead Book a call's month list reaches: two years, as far as anyone books a coaching call by hand.
const MONTHS_AHEAD = 23;

const blank = (start, data) => {
  const client = bookClientOf(start, data.clients);
  const group = start?.groupId ? data.groups.find((g) => g.id === start.groupId) : null;
  return {
    who: client ? `c:${client.id}` : group ? `g:${group.id}` : start?.title ? BOOK_WITH_SOMEONE_ELSE : '', name: client || group ? '' : start?.title || '', kind: !client && !group && start?.kind === 'chemistry' ? 'chemistry' : 'coaching', where: null, location: null, whoCalls: null, travel: '0',
    // B227 (cycle 25): a lead's Book a call starts with the lead invited (Google Calendar adds the contact as a guest).
    minutes: null, at: start?.starts_at || null, own: Boolean(start?.starts_at), more: FIRST_TIMES, often: 0, count: 6, paste: !client && !group && start?.email ? String(start.email).trim() : '', moved: {}, fixing: null,
    ownMonth: null, ownDay: null, instead: [],
  };
};

/** Book pressed with nobody chosen (NEXT.md 10 Dec 02:22, answer 11), under its own box. */
export const WHO_MISSING = 'Choose who it’s with to carry on.';

/**
 * Book a call, in the side panel.
 * `fromDay` is the day the calendar was on (?day=): suggestions start there and the month under them opens on its month (B17).
 * @param {{ cal: object, open: boolean, onClose: (day?: string) => void, start?: { title?, starts_at?, clientId?, groupId? }|null, onLink: (start) => void, onPoll?: (start) => void, fromDay?: string|null }} props
 */
export function BookCallPanel({ cal, open, onClose, start = null, onLink, onPoll, fromDay = null }) {
  const { coachZone, data, settings, state } = cal;
  const opened = useMemo(() => bookFromDay({ day: fromDay, todayKey: cal.todayKey, coachZone, now: cal.now }), [fromDay, cal.todayKey, coachZone, cal.now]);
  const now = opened.from;
  const [d, setD] = useState(() => blank(start, data));
  const [problem, setProblem] = useState(null);
  useRefusalInView(problem); // B371: a refusal is brought into view, its box focused
  // NEXT.md 10 Dec 02:22, answer 11: Book pressed with nobody chosen says so under Who is it with? itself, that box
  // focused (B371's helper), as Google Calendar's guest box; a count, so a second press brings it back into view.
  const [whoMissing, setWhoMissing] = useState(0);
  useRefusalInView(whoMissing || null);
  const [holidays, setHolidays] = useState([]);
  const busy = useRef(false);
  const startKey = JSON.stringify(start || {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) { setD(blank(start, data)); setProblem(null); setWhoMissing(0); } }, [open, startKey]);
  const set = (patch) => { setD((was) => ({ ...was, ...patch })); setProblem(null); if ('who' in patch) setWhoMissing(0); };

  const client = d.who.startsWith('c:') ? data.clients.find((c) => c.id === d.who.slice(2)) || null : null;
  const group = d.who.startsWith('g:') ? data.groups.find((g) => g.id === d.who.slice(2)) || null : null;
  const other = d.who === BOOK_WITH_SOMEONE_ELSE;
  const engagement = client ? rowsOf(state, 'engagements').filter((e) => e.profile_id === client.id && e.status === 'active').sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0] || null : null;
  // Item 61: a coaching session offers exactly the engagement's lengths, the usual first, at its place (Calendly's
  // event type); a Discovery call, a group session or a call with someone else, the usual lengths.
  const ownKind = client && !OUTSIDE_ENGAGEMENT.includes(d.kind);
  const offer = useSessionOffer(ownKind ? engagement : null);
  const lengthChoices = ownKind && engagement ? offer.lengths : offer.wide ? SESSION_LENGTHS : BOOKING_LENGTHS.filter((m) => [30, 60, 90].includes(m));
  const suggested = ownKind && engagement ? offer.lengths[0] : null;
  // B227 (cycle 25): a Discovery call (a lead's Book a call) starts at the Discovery call's own 30 minutes.
  const minutes = lengthChoices.includes(Number(d.minutes)) ? Number(d.minutes) : suggested || (group ? 90 : d.kind === 'chemistry' && lengthChoices.includes(30) ? 30 : 60);
  const where = d.where || (ownKind ? offer.place.kind : 'zoom');
  // 130: who calls on a phone call, the engagement's choice first ("You call them" unless it says they call you).
  const whoCalls = where === 'phone' ? (d.whoCalls || (ownKind && offer.place.kind === 'phone' ? offer.place.whoCalls : 'coach')) : 'coach';
  const portal = useCoachPortal();
  const coachMobile = String(portal.coach?.mobile || '').trim();
  const location = whoCalls === 'client' ? coachMobile : d.location ?? (ownKind && where === offer.place.kind && offer.place.whoCalls !== 'client' ? offer.place.place || '' : '');
  // The one-box Where?'s places used before: in-person sessions, engagements and the calendar's own events.
  const placesBefore = useMemo(() => placesUsedBefore({ sessions: data.sessions, engagements: rowsOf(state, 'engagements'), items: data.items }), [data.sessions, data.items, state]);
  const several = Boolean(group) || other || (client && SEVERAL_KINDS.includes(d.kind));
  const organisation = group ? cal.organisations.find((o) => o.id === group.organisation_id) || null : null;
  // A client call is anchored to the client's own zone; a three-way or a group to the booker's, or the organisation's main office.
  const zone = several ? anchorZone({ booker: group ? null : { time_zone: coachZone }, organisation, coachZone }) : anchorZone({ client, coachZone });
  const read = invited(d.paste);

  const inHours = useMemo(() => (open && d.who ? bookSuggestions({ minutes, zone, coachZone, settings, data, now }) : []), [open, d.who, minutes, zone, coachZone, settings, data, now]);
  // A client with no time in common with the working day (Sydney in a UK winter): the nearest early or late times, marked as outside your hours.
  // Decided on the working hours alone: a client who shares hours with a coach booked solid gets no times outside them.
  const outside = useMemo(() => !inHours.length && Boolean(client) && !several && open && noSharedHours({ minutes, zone, coachZone, settings, now }), [inHours, client, several, open, minutes, zone, coachZone, settings, now]);
  const free = useMemo(() => (outside && open ? outsideHoursSuggestions({ minutes, zone, coachZone, settings, data, now }) : inHours), [outside, inHours, open, minutes, zone, coachZone, settings, data, now]);
  const offered = useMemo(() => suggestTimes(free, d.more), [free, d.more]);
  const first = d.at ? new Date(d.at) : null;
  const series = useMemo(() => (first ? seriesStarts({ first, clientZone: zone, every: Number(d.often), count: Number(d.often) ? d.count : 1 }).starts : []), [d.at, zone, d.often, d.count]); // eslint-disable-line react-hooks/exhaustive-deps
  const starts = series.map((s, i) => (d.moved[i] ? new Date(d.moved[i]) : s));
  const clashes = starts.length > 1 ? starts.map((s, i) => ({ i, clash: seriesClashes([s], minutes, { items: data.items, sessions: data.sessions, busy: data.busy, workshops: data.workshops, coachZone })[0] })).filter((c) => c.clash) : [];
  // B580: a clashing call's other times are inside the working hours (Google Calendar's Find a time); only with none
  // inside that week, the nearest free ones outside, said "Outside your hours.".
  const fix = useMemo(() => {
    if (d.fixing == null || !starts[d.fixing]) return { times: [], outside: false };
    const near = new Date(Math.max(now.getTime(), starts[d.fixing].getTime() - 3 * 86400000));
    const inside = bookSuggestions({ minutes, zone, coachZone, settings, data, now: near, days: 7 });
    if (inside.length) return { times: suggestTimes(inside, FIRST_TIMES), outside: false };
    const day = wallClock(near, coachZone).date;
    const any = inHoursFirst(coachFreeStarts({ minutes, zone, coachZone, settings, data, now, fromDay: day, toDay: addDays(day, 6) }), { settings, minutes, coachZone });
    return { times: suggestTimes(any.times, FIRST_TIMES), outside: any.outside };
  }, [d.fixing, startsKeyOf(starts), minutes, zone, coachZone, settings, data, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const fixTimes = fix.times;

  // A public holiday where the client is, said before anything is booked. A three-way meeting or a group session is
  // anchored to the booker's zone, but the client is still where they are: their own country's holiday is said too
  // (C5-8: a three-way or group session with a client in Iowa on Martin Luther King Jr. Day said nothing).
  const startsKey = starts.map((s) => s.getTime()).join(',');
  const clientZone = client ? anchorZone({ client, coachZone }) : null;
  const holidayZones = holidayZonesFor(zone, clientZone);
  const zonesKey = holidayZones.join(',');
  useEffect(() => {
    let live = true;
    if (!open || !starts.length) { setHolidays([]); return undefined; }
    const asks = starts.flatMap((s) => holidayZones.map((z) => ({ s, z })));
    Promise.all(asks.map(({ s, z }) => holidayLineFor(s, z).catch(() => null))).then((lines) => {
      if (!live) return;
      const out = [];
      lines.forEach((line, i) => {
        if (!line) return;
        const { s, z } = asks[i];
        const said = starts.length > 1 ? `${dayKeyWords(wallClock(s, z).date)}: ${line}` : line;
        if (!out.includes(said)) out.push(said);
      });
      setHolidays(out);
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, startsKey, zonesKey]);

  // The day picked in the month (or, opened from a time on the calendar, that time's day); a suggestion picked leaves it empty.
  const ownDay = d.ownDay || (d.own && first ? wallClock(first, coachZone).date : null);
  // Cycle 6 (C5-7): nothing is offered until the calendar's busy times are known: this visit's first load (Google's
  // busy times and the calendar's next four months come with it), and the month on show read in full (ensureCalRange),
  // so a fast Book can never land on a clash that hadn't arrived yet.
  const calUserId = portal.userId;
  const firstLoaded = useCoachFirstLoaded(calUserId);
  const todayMonth = monthOf(cal.todayKey);
  const ownMonth = d.ownMonth || monthOf(ownDay || opened.day);
  const [monthsIn, setMonthsIn] = useState(() => new Set());
  useEffect(() => {
    let live = true;
    if (!open || !d.who) return undefined;
    const last = addDays(stepMonth(ownMonth, 1), -1);
    const mark = () => { if (live) setMonthsIn((was) => (was.has(ownMonth) ? was : new Set([...was, ownMonth]))); };
    Promise.resolve(ensureCalRange(calUserId, ownMonth, last)).then(mark, mark);
    return () => { live = false; };
  }, [open, d.who, calUserId, ownMonth]);
  const known = firstLoaded && monthsIn.has(ownMonth);
  // Only free times are offered (Calendly): the month's free starts, by the coach's own day.
  const monthFree = useMemo(() => (open && d.who && known ? freeTimesByDay(coachFreeStarts({ minutes, zone, coachZone, settings, data, now: cal.now, fromDay: ownMonth, toDay: addDays(stepMonth(ownMonth, 1), -1) }), coachZone) : new Map()),
    [open, d.who, known, minutes, zone, coachZone, settings, data, cal.now, ownMonth]);
  const dayTimes = ownDay ? monthFree.get(ownDay) || [] : [];
  const ownTime = first && ownDay ? wallClock(first, coachZone).time : '';
  const typeOwn = (day, time) => { const t = typedStart({ day, time, coachZone }); set({ at: t.start ? t.start.toISOString() : null, ownDay: day, moved: {}, fixing: null, instead: [] }); };
  // A day picked keeps the time already chosen when it's free that day too; otherwise the time is picked next.
  const pickOwnDay = (day) => { const times = monthFree.get(day) || []; if (ownTime && times.includes(ownTime)) typeOwn(day, ownTime); else set({ ownDay: day, at: null, moved: {}, fixing: null, instead: [] }); };

  const save = async () => {
    if (busy.current) return;
    if (!d.who) { setProblem(null); setWhoMissing((n) => n + 1); return; }
    if (other && !d.name.trim()) { setProblem('Type their name to carry on.'); return; }
    if (!first) { setProblem(BOOKING_WORDS.pick); return; }
    if (where === 'in_person' && !location.trim()) { setProblem('Choose or type where it is to carry on.'); return; }
    if (clashes.length) { setProblem(clashes.length === 1 ? 'One call clashes. Choose another time for it to carry on.' : 'Some calls clash. Choose another time for each to carry on.'); return; }
    if (!firstLoaded) { setProblem(CHECKING_CALENDAR); return; }
    for (const s of starts) {
      const line = callProblem({ start: s, minutes, clientZone: zone, coachZone, settings, items: data.items, sessions: data.sessions, busy: data.busy, todos: data.todos, workshops: data.workshops });
      if (line) {
        // The next free times that day and after, offered right there, so the coach picks one rather than tries again.
        const day = wallClock(s, coachZone).date;
        // B580: inside the working hours when any is free that week (Google Calendar's Find a time), else the nearest outside.
        const near = starts.length > 1 ? { times: [], outside: false } : inHoursFirst(coachFreeStarts({ minutes, zone, coachZone, settings, data, now: new Date(Math.max(cal.now.getTime(), s.getTime())), fromDay: day, toDay: addDays(day, 6) }), { settings, minutes, coachZone });
        const instead = suggestTimes(near.times, FIRST_TIMES);
        setD((was) => ({ ...was, instead: instead.map((x) => x.toISOString()), insteadOutside: near.outside }));
        setProblem(starts.length > 1 ? `${dayKeyWords(day)}: ${line}` : line);
        return;
      }
    }
    busy.current = true;
    const plan = bookCallPlan({
      starts, minutes, zone, title: group?.name || client?.name || d.name.trim(), client, group, engagementId: ownKind ? engagement?.id || null : null, sessionKind: group ? 'group' : d.kind,
      kind: other ? 'other' : 'client_call', placeKind: where, location: where !== 'zoom' ? location.trim() || null : null, whoCalls, travelMinutes: where === 'in_person' ? Number(d.travel) : 0, people: several ? read.people : [],
    }, cal.ctx);
    const ok = await cal.run(plan);
    busy.current = false;
    if (ok) onClose(wallClock(starts[0], coachZone).date);
  };

  // B485 (S35-1, B340 reopened): a link made here from a lead's Book a call carries the lead, as More › Booking link
  // does, so the booking goes into that lead (184) and never makes a second one of the same name.
  // B44 (cycle 8): Who is it with? offers clients, never a record that only carries an open lead's quote.
  const who = bookWhoChoices({ clients: portal?.pickClients || data.clients, groups: data.groups });
  const name = client?.name || group?.name || d.name;
  // booking-0187 (cycle 38; NEXT.md 11 Dec 00:22): the calls a day and the notice bind clients and visitors, never the
  // coach: what this call goes over is said in grey under its time, and nothing is refused (as B503).
  const limitLines = d.who && starts.length ? coachLimitLines({ starts, coachZone, settings, items: data.items, sessions: data.sessions, now: cal.now, session: Boolean(client) }) : [];
  const pausedLine = client ? bookPausedLine({ name: client.name, pause: clientPauseOf({ agreements: portal?.agreements, clientId: client.id, today: cal.todayKey }), today: cal.todayKey }) : null;
  const whenOptions = offered.map((s) => { const w = suggestionWords(s, { coachZone, clientZone: several ? null : zone, name, minutes }); return { value: s.toISOString(), label: w.when, hint: w.theirs || undefined, note: outside ? OUTSIDE_HOURS : undefined }; });
  return (
    <SlidePanel draftKey="book-call:new"
      open={open}
      onClose={() => onClose()}
      title="Book a call"
      footer={(
        <div className="cc-panel-foot">
          <TextLink onClick={() => onLink({ forName: other ? d.name : client?.name || '', forEmail: other ? start?.email || '' : client?.email || '', purpose: d.kind === 'chemistry' ? 'discovery' : undefined, profileId: client?.id || null, leadId: other ? start?.leadId || null : null, minutes })}>Make a single-use link instead</TextLink>
          <Button variant="primary" className="ds-panel-go" onClick={save}>{bookCallLabel(Math.max(1, starts.length))}</Button>
        </div>
      )}
    >
      <div className="cc-field"><Dropdown label="Who is it with?" placeholder="Choose" search="Search clients and groups" options={who} value={d.who || null} onChange={(v) => set({ who: v, at: d.own ? d.at : null, moved: {}, fixing: null })} />
        {whoMissing > 0 && !d.who && <p className="cc-problem" role="alert">{WHO_MISSING}</p>}
        {/* B503 (cycle 37; NEXT.md 10 Dec 19:22): a paused client's pause, said and nothing refused (Google Calendar's out of office). */}
        {pausedLine && <p className="cc-quiet" role="status" data-line="client-paused">{pausedLine}</p>}</div>
      {other && <div className="cc-field"><TextBox lines="one" label="Their name" value={d.name} maxLength={120} onChange={(v) => set({ name: v })} /></div>}
      {/* Cycle 6 (NEXT.md 8 Dec 08:35, answer 2): six kinds are answer boxes, never a drop-down (four or more short options
          are answer boxes, polish 1 rule 7; one tap, as Calendly's event types). */}
      {client && <div className="cc-field"><InlineChoice label="What kind of session?" form="boxes" className="cc-book-kinds" options={BOOK_KINDS} value={d.kind} onChange={(v) => set({ kind: v })} /></div>}
      {several && (
        <div className="cc-field">
          <TextBox label={INVITED_LABEL} placeholder={INVITED_EXAMPLE} value={d.paste} maxLength={4000} onChange={(v) => set({ paste: v })} />
          {d.paste.trim() && <p className="cc-book-read" aria-live="polite">{[`${read.countWords} to invite.`, ...read.lines].join(' ')}</p>}
          <p className="cc-note">{group && organisation?.time_zone ? `It’s anchored to ${zoneLabel(zone)}, ${possessive(organisation.name)} main office.` : `It’s anchored to ${zoneLabel(zone)}, where you’re booking it.`}</p>
          {onPoll && <div className="cc-acts"><TextLink onClick={() => onPoll({ title: name || '', minutes, placeKind: where, paste: d.paste, clientId: client?.id || null })}>Find a time with a poll</TextLink></div>}
        </div>
      )}
      {/* The one-box "Where?" (NEXT.md 9 Dec 18:22; Google Calendar's Location): Zoom, by phone either way and every
          place used before are picked, never typed; a new place is typed once and kept. */}
      <div className="cc-field">
        <WhereBox value={{ where, location, whoCalls }} places={placesBefore} theirPhone={ownKind && offer.place.kind === 'phone' && offer.place.whoCalls !== 'client' ? offer.place.place || '' : ''} coachMobile={coachMobile}
          onChange={(c) => set({ where: c.where || 'zoom', whoCalls: c.where === 'phone' ? c.whoCalls : null, location: c.where === 'phone' && c.whoCalls === 'client' ? null : c.location || '' })} />
        {where === 'phone' && whoCalls === 'client' && <p className="cc-note">{theyCallLine(coachMobile)}</p>}
      </div>
      {where === 'in_person' && (
        <>
          <div className="cc-field"><Dropdown label={TRAVEL_LABEL} options={TRAVEL} value={d.travel} onChange={(v) => set({ travel: v })} />{d.travel !== '0' && <p className="cc-note">{TRAVEL_HELP}</p>}</div>
        </>
      )}
      <div className="cc-field">
        {/* B415 (cycle 34): an engagement with one length (item 61: exactly its own lengths) has nothing to choose, so the
            length is said, never a one-part switch (B179's "one-part switch drawn as a black block"). */}
        {lengthChoices.length === 1
          ? <><span className="cc-field-label">How long?</span><p className="cc-book-length" data-line="book-length">{lengthOptions(lengthChoices)[0].label}</p></>
          : <InlineChoice label="How long?" options={lengthOptions(lengthChoices)} value={String(minutes)} onChange={(v) => set({ minutes: Number(v), at: d.own ? d.at : null, moved: {}, fixing: null })} />}
        {suggested && client && <p className="cc-note">{suggestedLengthLine(suggested, client.name)}</p>}
      </div>

      {d.who && !firstLoaded && <div className="cc-field"><p className="cc-quiet" role="status">{CHECKING_CALENDAR}</p></div>}
      {d.who && firstLoaded && !d.own && (
        <div className="cc-field">
          {whenOptions.length > 0
            ? <InlineChoice label="When?" form="rows" tick options={whenOptions} value={d.ownDay ? null : d.at} onChange={(v) => set({ at: v, ownDay: null, moved: {}, fixing: null, instead: [] })} />
            : <p className="cc-quiet">No free times in the next 2 weeks. Pick a day below.</p>}
          {outside && whenOptions.length > 0 && <p className="cc-note">None of your working hours suits {firstName(name) || 'them'} where they are, so these are your nearest early and late times.</p>}
          {offered.length < free.length && offered.length >= d.more && <div className="cc-acts"><TextLink onClick={() => set({ more: d.more + 6 })}>Show more times</TextLink></div>}
        </div>
      )}
      {/* Cycle 6: the month sits under the suggestions (Calendly), so any day is picked straight away, a day with no
          free time greyed and the next months one tap from the month's name; only that day's free times are offered. */}
      {d.who && firstLoaded && (
        <div className="cc-field cc-book-own" role="group" aria-label={d.own ? 'When?' : 'Or pick a day'} data-known={known ? 'true' : 'false'}>
          <span className="cc-field-label" aria-hidden="true">{d.own ? 'When?' : 'Or pick a day'}</span>
          <FreeMonth
            headingLevel={3}
            month={ownMonth}
            onMonth={(m) => set({ ownMonth: m })}
            firstMonth={todayMonth}
            lastMonth={stepMonth(todayMonth, MONTHS_AHEAD)}
            today={cal.todayKey}
            selected={ownDay}
            available={(k) => known && monthFree.has(k)}
            onSelect={pickOwnDay}
          />
          {!known && <p className="cc-quiet" role="status">{CHECKING_CALENDAR}</p>}
          {known && ownDay && (dayTimes.length > 0
            ? <TimePick label="Starts" value={ownTime} times={dayTimes} inHours={startsInHours(dayTimes, { day: ownDay, settings, minutes, coachZone })} onChange={(v) => typeOwn(ownDay, v)} />
            : <p className="cc-quiet">There are no free times on this day. Choose another day.</p>)}
          {/* B580: a time outside the working hours (typed onto a day with none free inside, or picked from Other times). */}
          {known && ownDay && ownTime && dayTimes.length > 0 && first && !startInHours(first, { settings, minutes, coachZone }) && <p className="cc-quiet" data-line="outside-hours">{OUTSIDE_HOURS_LINE}</p>}
          {d.own && <div className="cc-acts"><TextLink onClick={() => set({ own: false, at: null, ownDay: null })}>Show suggested times</TextLink></div>}
        </div>
      )}
      {first && <p className="cc-book-read cc-book-both-clocks" aria-live="polite">{bookWhenWords(starts[0] || first, coachZone, zone, { minutes, name: several ? '' : name })}</p>}
      {first && limitLines.map((line) => <p key={line} className="cc-quiet" data-line="book-over-limit">{line}</p>)}

      {d.who && (
        <div className="cc-field">
          <Dropdown label="How often?" options={HOW_OFTEN.map((o) => ({ value: String(o.value), label: o.label }))} value={String(d.often)} onChange={(v) => set({ often: Number(v), moved: {}, fixing: null })} />
        </div>
      )}
      {d.who && Number(d.often) > 0 && (
        <div className="cc-field cc-book-count">
          <span className="cc-field-label" id="cc-book-count">How many calls?</span>
          <Stepper label="How many calls?" value={d.count} min={2} max={SERIES_MAX} onChange={(n) => set({ count: n, moved: {}, fixing: null })} lessLabel="Fewer calls" moreLabel="More calls" />
        </div>
      )}
      {clashes.map(({ i, clash }) => (
        <div key={i} className="cc-book-clash">
          <p className="cc-problem">{clash.words} <TextLink aria-expanded={d.fixing === i} onClick={() => set({ fixing: d.fixing === i ? null : i })}>{CLASH_ACTION}</TextLink></p>
          {d.fixing === i && (fixTimes.length > 0
            ? <InlineChoice ariaLabel="Another time for that call" form="rows" tick options={fixTimes.map((s) => { const w = suggestionWords(s, { coachZone, clientZone: several ? null : zone, name, minutes }); return { value: s.toISOString(), label: w.when, hint: w.theirs || undefined }; })} value={null} onChange={(v) => set({ moved: { ...d.moved, [i]: v }, fixing: null })} />
            : <p className="cc-quiet">No free time is near that one. Book fewer calls, then add it on its own.</p>)}
          {d.fixing === i && fixTimes.length > 0 && fix.outside && <p className="cc-quiet" data-line="outside-hours">{OUTSIDE_HOURS_LINE}</p>}
        </div>
      ))}
      {holidays.map((line) => <p key={line} className="cc-book-read" role="status">{line}</p>)}
      {problem && <p className="cc-problem" role="alert">{problem}</p>}
      {problem && d.instead.length > 0 && (
        <div className="cc-field">
          <InlineChoice label="The next free times" form="rows" tick options={d.instead.map((v) => { const w = suggestionWords(new Date(v), { coachZone, clientZone: several ? null : zone, name, minutes }); return { value: v, label: w.when, hint: w.theirs || undefined }; })} value={null} onChange={(v) => { const at = new Date(v); set({ at: v, ownDay: wallClock(at, coachZone).date, ownMonth: monthOf(wallClock(at, coachZone).date), moved: {}, fixing: null, instead: [] }); }} />
          {d.insteadOutside && <p className="cc-quiet" data-line="outside-hours">{OUTSIDE_HOURS_LINE}</p>}
        </div>
      )}
    </SlidePanel>
  );
}

// ---------------------------------------------------------------- a single-use link

// B340 (184): a link made from a lead's page carries the lead's id. Before 184 the database has no such column
// (PGRST204, 42703): the link is saved without it, as before, so making a link never fails while 184 waits.
async function saveLink(userId, link) {
  try {
    return await saveRow(userId, 'coach_booking_links', link);
  } catch (e) {
    if (!link.lead_id || !/^(PGRST204|42703)$/.test(String(e?.code || ''))) throw e;
    const { lead_id: _gone, ...without } = link;
    return saveRow(userId, 'coach_booking_links', without);
  }
}

const ENDS = [{ value: '0', label: 'No end date' }, { value: '7', label: 'In 1 week' }, { value: '14', label: 'In 2 weeks' }, { value: '28', label: 'In 4 weeks' }];

/** Copies words to the clipboard; false when the browser won't (the Portal's one copy, src/lib/copyText.js). */
export const copyWords = (text) => copyText(text);

/**
 * A single-use link: what it's for, who it's for, its length, when it ends,
 * the notice needed and how far ahead it opens. Create the link copies it;
 * it works once. The open links are listed under it, each with Copy and Close.
 */
export function LinkPanel({ cal, open, onClose, start = null }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [d, setD] = useState(null);
  const [problem, setProblem] = useState(null);
  useRefusalInView(problem); // B371: a refusal is brought into view, its box focused
  const [made, setMade] = useState(null);
  const busy = useRef(false);
  const startKey = JSON.stringify(start || {});
  useEffect(() => {
    if (!open) return;
    // B84: a Discovery call for someone outside (a lead's own link carries their email too), an Extra session for a client.
    const p = linkPurposeFor(start);
    setD({ purpose: p.value, forName: start?.forName || '', forEmail: start?.forEmail || '', leadId: start?.leadId || null, callName: '', minutes: BOOKING_LENGTHS.includes(start?.minutes) ? start.minutes : p.minutes, ends: '0', notice: 24, ahead: 4, profileId: start?.profileId || null });
    setProblem(null); setMade(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, startKey]);
  if (!d) return <SlidePanel open={false} onClose={onClose} title="Single-use link" />;
  const set = (patch) => { setD((was) => ({ ...was, ...patch })); setProblem(null); };
  const purpose = LINK_PURPOSES.find((p) => p.value === d.purpose) || LINK_PURPOSES[0];
  const noTimes = !d.profileId && linkOffersNothing({ data: cal.data, settings: cal.settings, coachZone: cal.coachZone, now: cal.now, minutes: d.minutes, notice: d.notice, ahead: d.ahead });
  const address = (link) => publicLink(window.location.origin, BOOK_PATHS.link(link.key));
  const copy = async (link) => {
    const ok = await copyWords(bookingLinkText(link, address(link), cal.coach?.full_name || cal.coach?.display_first_name || ''));
    if (ok) toast.show(linkCopiedWords(link.for_name)); else toast.error('That didn’t copy. Select the link and copy it yourself.');
  };
  const create = async () => {
    if (busy.current) return;
    busy.current = true;
    const link = newLink({
      id: newId(), key: newId(), coachId: cal.coach.id, purpose: purpose.label, forName: d.forName, forEmail: d.forEmail || null, callName: d.callName.trim() || purpose.callName, profileId: d.profileId, minutes: d.minutes,
      noticeHours: d.notice, aheadWeeks: d.ahead, expiresOn: d.ends === '0' ? null : addDays(cal.todayKey, Number(d.ends)), leadId: d.leadId,
    });
    try {
      await saveLink(cal.userId, link);
      setMade(link);
      await copy(link);
    } catch {
      setProblem('That didn’t save. Check your connection and try again.');
    } finally { busy.current = false; }
  };
  const close = async (link) => {
    try {
      await saveRow(cal.userId, 'coach_booking_links', { ...link, revoked_at: new Date().toISOString() });
      toast.saved({ message: 'The link is closed.', long: true, onUndo: () => saveRow(cal.userId, 'coach_booking_links', { ...link, revoked_at: null }).catch(() => {}) });
    } catch { toast.error('That didn’t save. Check your connection and try again.'); }
  };
  // The link just made is copied from above, never a second Copy for it in the list (20:18: one Copy for one job).
  const openLinks = cal.bookingLinks.filter((l) => linkState(l, cal.todayKey) === 'open' && l.id !== made?.id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  return (
    <SlidePanel draftKey="booking-link:new"
      open={open}
      onClose={onClose}
      title="Single-use link"
      footer={<div className="cc-panel-foot cc-panel-foot--end">{made ? <Button variant="outline" className="ds-panel-go" onClick={onClose}>Done</Button> : <Button variant="primary" className="ds-panel-go" onClick={create}>Create the link</Button>}</div>}
    >
      {made ? (
        <>
          <p className="cc-quiet" role="status">{firstName(made.for_name) ? `The link for ${firstName(made.for_name)} is ready. It works once.` : 'The link is ready. It works once.'}</p>
          <div className="cc-field"><TextField label="The link" value={address(made)} readOnly onFocus={(e) => e.target.select()} onChange={() => {}} /></div>
          <div className="cc-acts"><TextLink onClick={() => copy(made)}>Copy link</TextLink></div>
        </>
      ) : (
        <>
          {/* B228 (cycle 25; Calendly warns before you share an event with no availability): a link that would offer
              nothing says so first, where it's seen on a phone too, with the way to fix it; Create still works. */}
          {noTimes && <p className="cc-note" data-no-open-times>{noOpenTimesLine(d.ahead)} <TextLink onClick={() => navigate('/coach/settings/booking')}>Set Open for calls</TextLink></p>}
          <div className="cc-field"><Dropdown label="What’s it for?" options={LINK_PURPOSES.map((p) => ({ value: p.value, label: p.label }))} value={d.purpose} onChange={(v) => set({ purpose: v, minutes: LINK_PURPOSES.find((p) => p.value === v).minutes })} /></div>
          <div className="cc-field"><TextBox lines="one" label="Who is it for?" value={d.forName} maxLength={120} onChange={(v) => set({ forName: v, profileId: null, forEmail: v.trim() ? d.forEmail : '' })} /></div>
          <div className="cc-field"><TextBox lines="one" label="Call name" placeholder={purpose.callName} value={d.callName} maxLength={80} onChange={(v) => set({ callName: v })} /></div>
          <div className="cc-field"><InlineChoice label="How long?" options={LENGTHS} value={String(d.minutes)} onChange={(v) => set({ minutes: Number(v) })} /></div>
          <div className="cc-field"><Dropdown label="Ends" options={ENDS} value={d.ends} onChange={(v) => set({ ends: v })} /></div>
          <div className="cc-field cc-book-count"><span className="cc-field-label">Notice needed</span><Stepper label="Notice needed" value={d.notice} min={0} max={168} step={12} unit="hours" onChange={(n) => set({ notice: n })} lessLabel="Fewer hours of notice" moreLabel="More hours of notice" /></div>
          <div className="cc-field cc-book-count"><span className="cc-field-label">Open this far ahead</span><Stepper label="Open this far ahead" value={d.ahead} min={1} max={12} unit="weeks" onChange={(n) => set({ ahead: n })} lessLabel="Fewer weeks ahead" moreLabel="More weeks ahead" /></div>
          {d.profileId
            ? <p className="cc-note">It’s for a client, so it offers your weekly hours and counts as one of their sessions.</p>
            : !noTimes && <p className="cc-note">It offers your Open for calls times.</p>}
          {problem && <p className="cc-problem" role="alert">{problem}</p>}
        </>
      )}
      {openLinks.length > 0 && (
        <div className="cc-book-links" role="list" aria-label="Open links">
          <p className="cc-small-label">Open links</p>
          {openLinks.map((l) => (
            <div key={l.id} className="cc-book-link" role="listitem">
              <span><b>{l.for_name || l.call_name || l.purpose}</b><small>{[l.purpose, `${l.minutes} minutes`, l.expires_on ? `ends ${dayKeyWords(l.expires_on)}` : LINK_STATE_WORDS.open].join(', ')}</small></span>
              <span className="cc-book-link-acts">
                <TextLink aria-label={`Copy the link for ${l.for_name || l.purpose}`} onClick={() => copy(l)}>Copy</TextLink>
                <TextLink aria-label={`Close the link for ${l.for_name || l.purpose}`} onClick={() => close(l)}>Close</TextLink>
              </span>
            </div>
          ))}
        </div>
      )}
    </SlidePanel>
  );
}

// ---------------------------------------------------------------- the two call types every coach starts with

/**
 * Makes the Discovery call and the Connection call for a coach who has
 * neither yet, once the device knows what the database holds: through 051's
 * own function when it is there, on the device before that (they move across
 * with everything else).
 */
export function useStartCallTypes(cal) {
  const { userId } = cal;
  const coachId = cal.coach.id;
  const missing = startingCallTypes({ coachId, newId, have: cal.callTypes }).length > 0;
  useEffect(() => {
    if (!missing) return undefined;
    let live = true;
    (async () => {
      const loaded = await loadCoach(userId);
      if (!live || loaded === null) return; // offline: it can't be told what is there
      const have = rowsOf(coachState(userId), 'coach_call_types').filter((t) => t.coach_id === coachId);
      const add = startingCallTypes({ coachId, newId, have });
      if (!add.length) return;
      if (coachCalReadyNow() === true) {
        const { data } = await supabase.rpc('coach_call_types_start');
        if (Array.isArray(data)) noteRows(userId, data.map((r) => ['coach_call_types', r]));
        return;
      }
      await saveRows(userId, add.map((t) => ['coach_call_types', t]));
    })().catch(() => {});
    return () => { live = false; };
  }, [missing, userId, coachId]);
}
