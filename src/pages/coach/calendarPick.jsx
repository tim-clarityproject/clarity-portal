import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Dropdown, ErrorMessage, IconButton, InlineChoice, SearchField, SlidePanel, TextBox, useToast } from '../../components/design';
import { newId, noteRows, rowsOf } from '../../lib/coach/store';
import {
  OFFER_SEND, OFFER_WHO, offerLinkRow, offerPeople, offerProblem, offerSentWords, offerZoneLine, offerZoneOf,
} from '../../lib/coach/offerTimes';
import { offerTimesByEmail } from '../../lib/coach/offerTimesSend';
import {
  BOOKING_LENGTHS, invited, INVITED_EXAMPLE, INVITED_LABEL, newPollPlan, nightAsk, nightSendWords, OFFER_MAX, OFFER_TIMES, offerPickWords,
  pickColumnZone, pickedEntries, pickPeople, pickTime, PLACES, POLL_MAX, pollPickWords, pollProblem, refusedPick,
} from '../../lib/coach/calendar';
import { TextLink } from './parts';
import { CAL_HOOKS } from './calendarParts';
import './booking.css';

// Picking times on the calendar itself (Phase 6a run 3; M11's "cft" and
// "pollpick"): Offer times by email, and a poll's 2 to 5 times. A press on a
// free time picks it (a dashed tile), a press on a picked one takes it off.
// Offer times copies the times written in the READER's zone, or opens them
// in the coach's own email app: nothing is sent and nothing is held. A
// poll's times are held (dashed) once the poll is made. Every rule and word
// is calendar.js's.

const LENGTHS = BOOKING_LENGTHS.map((m) => ({ value: String(m), label: `${m} minutes` }));
const WHERE = PLACES.filter((p) => p.value !== 'phone');

/** A poll's details, before its times are picked: what it's for, who is asked, how long and where. */
function PollStartPanel({ cal, open, start, onClose, onGo }) {
  const [d, setD] = useState({ title: '', paste: '', picked: [], minutes: 60, where: 'zoom' });
  const [q, setQ] = useState('');
  const [problem, setProblem] = useState(null);
  const startKey = JSON.stringify(start || {});
  useEffect(() => {
    if (!open) return;
    const client = start?.clientId ? cal.clients.find((c) => c.id === start.clientId) : null;
    setD({ title: start?.title ? (client ? 'Three-way meeting' : start.title) : '', paste: start?.paste || '', picked: client ? [{ name: client.name, email: client.email || '', profile_id: client.id }] : [], minutes: start?.minutes || 60, where: start?.placeKind || 'zoom' });
    setProblem(null); setQ('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, startKey]);
  const set = (patch) => { setD((was) => ({ ...was, ...patch })); setProblem(null); };
  const read = invited(d.paste);
  const found = pickPeople(q, { clients: cal.pickClients || cal.clients, contacts: rowsOf(cal.state, 'organisation_contacts'), coaches: cal.coaches.filter((c) => c.id !== cal.coach.id) }).filter((p) => !d.picked.some((x) => x.name === p.name && x.email === p.email));
  const go = () => {
    if (!d.title.trim()) { setProblem('Type what it’s for to carry on.'); return; }
    const people = [...d.picked, ...read.people].map((p) => ({ ...p, time_zone: cal.clients.find((c) => c.id === p.profile_id)?.time_zone || null }));
    if (!people.length) { setProblem('Add at least one person to carry on.'); return; }
    onGo({ title: d.title.trim(), minutes: d.minutes, placeKind: d.where, people });
  };
  return (
    <SlidePanel draftKey="cal-poll:new" open={open} onClose={onClose} title="A poll" footer={<div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" className="ds-panel-go" onClick={go}>Pick the times</Button></div>}>
      <div className="cc-field"><TextBox lines="one" label="What’s it for?" value={d.title} maxLength={200} onChange={(v) => set({ title: v })} /></div>
      <div className="cc-field">
        <TextBox label={INVITED_LABEL} placeholder={INVITED_EXAMPLE} value={d.paste} maxLength={4000} onChange={(v) => set({ paste: v })} />
        {d.paste.trim() && <p className="cc-book-read" aria-live="polite">{[`${read.countWords} to ask.`, ...read.lines].join(' ')}</p>}
      </div>
      <div className="cc-field">
        <span className="cc-field-label" aria-hidden="true">Add someone already in the portal</span>
        <SearchField label="Add someone already in the portal" placeholder="Type a name" value={q} onChange={setQ} />
        {found.length > 0 && (
          <div className="cc-cal-found" role="list">
            {found.map((p) => <button key={`${p.name}:${p.email}`} type="button" role="listitem" className="cc-cal-found-row" onClick={() => { set({ picked: [...d.picked, p] }); setQ(''); }}><b>{p.name}</b>{p.email && <small>{p.email}</small>}</button>)}
          </div>
        )}
      </div>
      {d.picked.length > 0 && (
        <div className="cc-field" role="list" aria-label="Asked">
          {d.picked.map((p) => (
            <div key={`${p.name}:${p.email}`} className="cc-cal-guest" role="listitem">
              <span><b>{p.name}</b><small>{p.email || 'No email yet'}</small></span>
              <IconButton label={`Remove ${p.name}`} onClick={() => set({ picked: d.picked.filter((x) => x !== p) })} />
            </div>
          ))}
        </div>
      )}
      {/* B415 (cycle 34): five lengths since cycle 25 (30 to 120 minutes) are answer boxes (Polish 1: four or more), never a
          joined switch forced to pills that runs out of its track. */}
      <div className="cc-field"><InlineChoice label="How long?" options={LENGTHS} value={String(d.minutes)} onChange={(v) => set({ minutes: Number(v) })} /></div>
      <div className="cc-field"><InlineChoice label="Where?" form="pills" options={WHERE} value={d.where} onChange={(v) => set({ where: v })} /></div>
      <p className="cc-note">Each person sees the times in their own time zone.</p>
      {problem && <p className="cc-problem" role="alert">{problem}</p>}
    </SlidePanel>
  );
}

/**
 * The calendar while times are picked. `side` is 'offer' (Offer times by
 * email), 'poll' (a poll's times) or null.
 * @returns {null | { entries: object[], create: ({ day, fromMin }) => void, open: (entry) => void, bar: JSX, node: JSX }}
 */
export function usePick(cal, side, { start = null, onDone }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [starts, setStarts] = useState([]);
  const [minutes, setMinutes] = useState(60);
  const [poll, setPoll] = useState(null); // a poll's details, once its panel is done
  // B202: who the times are for, picked from clients and leads (never typed); B203: why a pick was refused, one line.
  const [person, setPerson] = useState(null);
  const [q, setQ] = useState('');
  const [problem, setProblem] = useState(null);
  const busy = useRef(false);
  // B324: the night ask, once for the times as they stand (a key of who, how long and which times); pressed again, it sends.
  const [asked, setAsked] = useState(null);
  useEffect(() => { setStarts([]); setPoll(null); setPerson(null); setQ(''); setProblem(null); setAsked(null); }, [side]);
  const readerZone = offerZoneOf(person, cal.coachZone);
  const length = side === 'poll' ? poll?.minutes || 60 : minutes;
  // B324: who reads the times, each on their own clock (the person offered to; a poll's people asked).
  const readers = useMemo(() => (side === 'offer' ? (person ? [{ name: person.name, zone: readerZone }] : null)
    : side === 'poll' && poll ? (poll.people || []).map((p) => ({ name: p.name, zone: p.time_zone || null })) : null), [side, person, readerZone, poll]);
  const entries = useMemo(() => (side ? pickedEntries(starts, length, { coachZone: cal.coachZone, people: readers }) : []), [side, starts, length, cal.coachZone, readers]);
  // B326: while picking for someone elsewhere, the grid's first column is their zone.
  const zone = side ? pickColumnZone({ side, person, people: poll?.people || [], coachZone: cal.coachZone }) : null;
  if (!side) return null;
  const askKey = JSON.stringify([side, person?.key || null, length, starts.map((s) => s.getTime())]);
  const night = readers ? nightAsk(starts, { coachZone: cal.coachZone, people: readers }) : null;
  const askNow = night && asked === askKey ? night : null;
  /** True when the night ask has to be shown first (it shows; the next press sends). Never a refusal. */
  const askFirst = () => {
    if (!night || asked === askKey) return false;
    setAsked(askKey);
    setProblem(null);
    return true;
  };
  const askLine = askNow && <p className="cc-note cc-night-ask" role="status" data-night-ask="">{askNow.words}</p>;

  const create = ({ day, fromMin }) => {
    const next = pickTime(starts, { day, startMin: fromMin, minutes: length, coachZone: cal.coachZone, data: cal.data, now: cal.now, max: side === 'poll' ? POLL_MAX : OFFER_MAX });
    // B203 (NEXT.md 9 Dec 07:22): a refused pick says why, in one mistake line under the bar's count.
    if (next.problem) { setProblem(next.problem); return; }
    setProblem(null);
    setStarts(next.starts);
  };
  // A press on a picked time takes it off; on anything else, the line says why it can't be picked (B203).
  const open = (e) => {
    if (e.type === 'pick') { setStarts(starts.filter((s) => `pick:${s.getTime()}` !== e.key)); setProblem(null); return; }
    setProblem(refusedPick(e));
  };
  const cancel = () => onDone();

  let bar;
  if (side === 'offer') {
    const found = person ? [] : offerPeople(q, { clients: cal.pickClients || cal.clients, leads: rowsOf(cal.state, 'coach_leads') });
    const send = async () => {
      if (busy.current) return;
      const stop = offerProblem({ person, starts });
      if (stop) { setProblem(stop); return; }
      if (askFirst()) return;
      busy.current = true;
      try {
        const row = offerLinkRow({ id: newId(), key: newId(), coachId: cal.coach.id, person, starts, minutes, coachZone: cal.coachZone, now: Date.now() });
        const answer = await offerTimesByEmail(row);
        if (!answer.ok) { setProblem(answer.message); return; }
        noteRows(cal.userId, [['coach_booking_links', row]]);
        if (answer.sent) { toast.show(offerSentWords(person, readerZone)); onDone(); return; }
        setProblem(answer.reason === 'preview' ? 'The link is made, but this isn’t the live site, so no email went.' : answer.message || 'That didn’t send. Try again in a moment.');
      } finally { busy.current = false; }
    };
    bar = (
      <div className="cc-pickbar cc-offerbar" role="group" aria-label={OFFER_TIMES}>
        <p className="cc-pickbar-count" role="status">{offerPickWords(starts.length)}</p>
        <div className="cc-pickbar-field cc-offer-who">
          {person ? (
            <div className="cc-cal-guest" role="group" aria-label={OFFER_WHO}>
              <span><b>{person.name}</b><small>{[person.kind, person.email || 'No email yet'].join(' · ')}</small></span>
              <IconButton label={`Remove ${person.name}`} onClick={() => { setPerson(null); setProblem(null); }} />
            </div>
          ) : (
            <>
              <SearchField label={OFFER_WHO} placeholder="Type a client’s or lead’s name" value={q} onChange={(v) => { setQ(v); setProblem(null); }} />
              {found.length > 0 && (
                <div className="cc-cal-found" role="list" aria-label="Clients and leads">
                  {found.map((p) => <button key={p.key} type="button" role="listitem" className="cc-cal-found-row" onClick={() => { setPerson(p); setQ(''); setProblem(null); }}><b>{p.name}</b><small>{[p.kind, p.email || 'No email yet'].join(' · ')}</small></button>)}
                </div>
              )}
            </>
          )}
        </div>
        <div className="cc-pickbar-field"><Dropdown label="How long?" options={LENGTHS} value={String(minutes)} onChange={(v) => { setMinutes(Number(v)); setStarts([]); }} /></div>
        {person && <p className="cc-note cc-offer-zone">{offerZoneLine(person, cal.coachZone)}</p>}
        {problem && <ErrorMessage>{problem}</ErrorMessage>}
        {askLine}
        <div className="cc-pickbar-acts">
          <TextLink onClick={cancel}>Cancel</TextLink>
          <Button variant="primary" onClick={send}>{askNow ? nightSendWords(askNow.count) : OFFER_SEND}</Button>
        </div>
      </div>
    );
  } else {
    const make = async () => {
      if (busy.current) return;
      const stop = pollProblem(starts);
      if (stop) { setProblem(stop); return; }
      if (askFirst()) return;
      busy.current = true;
      const plan = newPollPlan({ ...poll, zone: cal.coachZone, starts }, cal.ctx);
      const ok = await cal.run(plan);
      busy.current = false;
      if (ok) navigate(CAL_HOOKS.poll(plan.pollId));
    };
    bar = poll ? (
      <div className="cc-pickbar" role="group" aria-label="A poll’s times">
        <p className="cc-pickbar-count" role="status">{pollPickWords(starts.length)}</p>
        <p className="cc-pickbar-what">{poll.title}, {poll.minutes} minutes</p>
        {problem && <ErrorMessage>{problem}</ErrorMessage>}
        {askLine}
        <div className="cc-pickbar-acts">
          <TextLink onClick={cancel}>Cancel</TextLink>
          <Button variant="primary" onClick={make}>{askNow ? nightSendWords(askNow.count) : 'Make the poll'}</Button>
        </div>
      </div>
    ) : <div className="cc-pickbar" />;
  }
  const node = side === 'poll' ? <PollStartPanel cal={cal} open={!poll} start={start} onClose={cancel} onGo={setPoll} /> : null;
  return { entries, create, open, bar, node, zone };
}
