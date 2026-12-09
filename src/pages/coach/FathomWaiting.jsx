import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button, Card, Dropdown, Row, Rows, SearchField, SlidePanel, useToast } from '../../components/design';
import { supabase } from '../../lib/supabase';
import { dayWords } from '../../lib/coach/model';
import { forgetRows, noteRows, rowsOf } from '../../lib/coach/store';
import { BOOK_KINDS } from '../../lib/coach/calendar';
import { clockOfInstant, dayOfInstant } from '../../lib/time/index.js';
import { TextLink, useCoachPortal } from './parts';
import { AddClientPanel } from './ClientPanels';
import { AddLeadPanel } from './LeadPanels';
import {
  coachAddresses, inviteesLine,
  FATHOM_WORDS as WORDS, fathomMinutes, fathomSuggestions, matchedToShow, peopleToPick, rememberOffer, sessionThatDay, someoneNew, suggestionSub,
} from '../../lib/coach/fathomMatch';

// "A summary needs a client" (Phase 6c, 080; hotfix 3, 147; Tim, 8 Dec 16:40). A Fathom recording the portal couldn't
// match waits here, and Tim always says who it was: suggestions first with why, then every client and lead, picked;
// "Someone new" (Add client or Add lead, filled from Fathom); "It wasn't a client call" last, with Undo for 10 seconds.
// A client with a session near it joins that session; one without gets a held session at the recording's time and
// length. Then the session page's own review and Send: nothing is sent from here. What the portal matched by itself
// shows as "Matched to Dan Mayes · Edit" until its summary is sent.

const UNDO_MS = 10000;
// Dismissals waiting out their Undo, kept outside the component so leaving Today never loses one.
const pendingDismiss = new Map();

/** The coach's recordings, read with their own sign-in (080's rules: theirs alone, with the code). `select('*')` so a
 * database before 147 still answers (no profile_id or matched_by yet). */
export function useFathomWaiting() {
  const [all, setAll] = useState([]);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    supabase.from('fathom_recordings').select('*').in('status', ['waiting', 'attached'])
      .order('received_at', { ascending: false }).limit(40)
      .then(({ data, error }) => { if (live && !error) setAll(data || []); }, () => {});
    return () => { live = false; };
  }, [turn]);
  useEffect(() => {
    const again = () => { if (document.visibilityState === 'visible') setTurn((n) => n + 1); };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, []);
  const rows = useMemo(() => all.filter((r) => r.status === 'waiting').slice(0, 20), [all]);
  return { rows, all, reload: useCallback(() => setTurn((n) => n + 1), []) };
}

/** Reads back what a database function just wrote, so the session page opens with it at once. */
async function noteSession(userId, sessionId) {
  if (!sessionId) return;
  try {
    const [{ data: s }, { data: acts }] = await Promise.all([
      supabase.from('coach_sessions').select('*').eq('id', sessionId).maybeSingle(),
      supabase.from('coach_session_actions').select('*').eq('session_id', sessionId),
    ]);
    if (s) noteRows(userId, [['coach_sessions', s], ...(acts || []).map((a) => ['coach_session_actions', a])]);
  } catch { /* the page's own load brings it */ }
}

export default function FathomWaiting({ waiting }) {
  const { rows: waitingRows, all = [], reload } = waiting;
  const { sessions = [], clients = [], leads = [], calItems = [], calGuests = [], googleCalendars = [], coach, isOwner, state, userId, todayKey } = useCoachPortal();
  // On the coach's own clock (time-zones.md rule 12): "Tue 1 Dec, 10:02".
  const when = (at) => `${dayWords(dayOfInstant(at), todayKey)}, ${clockOfInstant(at)}`;
  const navigate = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(null);
  const [step, setStep] = useState('who'); // who | held | new
  const [picked, setPicked] = useState(null); // the client picked with no session near the recording
  const [held, setHeld] = useState({ kind: 'coaching', engagement: null });
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(null); // 'client' | 'lead'
  const [hidden, setHidden] = useState(() => new Set(pendingDismiss.keys()));
  const [busy, setBusy] = useState(false);
  // A ref as well, so two taps in one moment send one choice (the break-it tester, 2 Dec).
  const going = useRef(false);
  const shownLeads = isOwner ? leads : [];
  // Every address of the coach's: "Email clients see", the sign-in and their Google calendars (cycle 28).
  const { user } = useContext(AuthContext);
  const coachEmails = useMemo(() => coachAddresses({ coach, signInEmail: user?.email, googleCalendars }), [coach, user?.email, googleCalendars]);
  const coachFirstName = coach?.display_first_name || coach?.first_name || '';
  const coachFullName = coach?.full_name || '';
  const suggestions = useMemo(() => (open ? fathomSuggestions(open, { clients, leads: shownLeads, calItems, calGuests, coachFirstName, coachFullName, coachEmails }) : []),
    [open, clients, shownLeads, calItems, calGuests, coachFirstName, coachFullName, coachEmails]);
  const list = useMemo(() => peopleToPick(q, { clients, leads: shownLeads, max: q ? 12 : 8 }).filter((p) => !suggestions.some((s) => s.kind === p.kind && s.id === p.id)),
    [q, clients, shownLeads, suggestions]);
  // Change from the session page (`/coach?fathom=<id>`): the panel opens on that summary, matched or waiting.
  const location = useLocation();
  const asked = new URLSearchParams(location.search).get('fathom');
  useEffect(() => {
    if (!asked) return;
    const r = all.find((x) => x.id === asked);
    if (!r) return;
    setOpen(r); setStep('who'); setPicked(null); setQ('');
    navigate(location.pathname, { replace: true });
  }, [asked, all, navigate, location.pathname]);
  const rows = (waitingRows || []).filter((r) => !hidden.has(r.id));
  const matched = matchedToShow(all, { sessions }).filter((r) => !hidden.has(r.id));
  if (!rows.length && !matched.length && !adding) return null;

  const nameOf = (r) => (r.lead_id ? leads.find((l) => l.id === r.lead_id)?.name : clients.find((c) => c.id === (r.profile_id || sessions.find((s) => s.id === r.session_id)?.profile_id))?.name) || 'a client';
  // Who was on the call, never the coach's own names or addresses (cycle 28, NEXT.md 9 Dec 17:22 Fathom bug).
  const who = (r) => inviteesLine(r, { emails: coachEmails, firstName: coachFirstName, fullName: coachFullName }, { clients, leads });
  const begin = (r) => { setOpen(r); setStep('who'); setPicked(null); setQ(''); };
  const close = () => { setOpen(null); setStep('who'); setPicked(null); };
  const leadName = (id, fallback) => leads.find((l) => l.id === id)?.name || fallback || '';

  // What the coach chose says who and why ("Matched to Dan by you"), with Undo for 10 seconds (NEXT.md 9 Dec 02:22 §3):
  // Undo takes it off again, back to waiting, or back to where it was before a Change. Later, Change on Today or on
  // the session page re-links it, as Fathom and HubSpot let a logged call be re-linked.
  const undoChoice = (was, data) => async () => {
    const { data: back } = await supabase.rpc('fathom_release', { p_recording: was.id });
    if (back === 'waiting' && data?.session && data.session !== was.session_id) forgetRows(userId, [['coach_sessions', data.session]]);
    if (was.status === 'attached') {
      const args = was.lead_id ? { p_lead: was.lead_id }
        : was.session_id && !was.made_session ? { p_session: was.session_id }
          : was.profile_id ? { p_profile: was.profile_id, p_join: false } : null;
      if (args) {
        const { data: again } = await supabase.rpc('fathom_choose', { p_recording: was.id, ...args });
        await noteSession(userId, again?.session);
      }
    }
    reload();
    navigate('/coach');
  };
  const toSession = async (data, was, name) => {
    await noteSession(userId, data.session);
    toast.saved({ message: name ? WORDS.chosen(name) : WORDS.attached, long: true, onUndo: was ? undoChoice(was, data) : undefined });
    if (data.session) navigate(`/coach/sessions/${data.session}`);
  };
  const toLead = (id, name, was) => {
    toast.saved({ message: WORDS.chosenLead(leadName(id, name)), long: true, onUndo: was ? undoChoice(was, {}) : undefined });
    navigate(`/coach/leads/${id}`);
  };
  // One choice sent to 147's fathom_choose (a session, a client or a lead).
  const choose = async (args, after) => {
    if (going.current || !open) return;
    going.current = true;
    setBusy(true);
    const was = open;
    const { data, error } = await supabase.rpc('fathom_choose', { p_recording: was.id, ...args });
    going.current = false;
    setBusy(false);
    const status = data?.status;
    if (!error && status === 'taken') { close(); toast.error(WORDS.taken); reload(); return; }
    if (!error && status === 'sent') { toast.error(WORDS.sent); return; }
    if (!error && status === 'not_found') { toast.error(WORDS.gone); return; }
    if (error || status !== 'attached') { toast.error(WORDS.failed); return; }
    // Changed from a held session the match had made: that session is gone in the database, so off the device too.
    if (was.made_session && was.session_id && was.session_id !== data.session) forgetRows(userId, [['coach_sessions', was.session_id]]);
    close();
    reload();
    await after(data, was);
  };
  const pickPerson = (p) => {
    if (p.kind === 'lead') { choose({ p_lead: p.id }, (data, was) => toLead(p.id, p.name, was)); return; }
    const s = sessionThatDay(open, p.id, sessions);
    if (s) { choose({ p_session: s.id }, (data, was) => toSession(data, was, p.name)); return; }
    const running = rowsOf(state, 'engagements').filter((e) => e.profile_id === p.id && e.status === 'active');
    setPicked({ ...p, engagements: running });
    setHeld({ kind: 'coaching', engagement: running[0]?.id || null });
    setStep('held');
  };
  const addHeld = () => choose({ p_profile: picked.id, p_kind: held.kind, p_engagement: held.engagement, p_join: false }, (data, was) => toSession(data, was, picked.name));

  // "It wasn't a client call": gone from the list at once, dismissed after 10 seconds unless Undo.
  const dismiss = () => {
    const r = open;
    if (!r) return;
    close();
    setHidden((h) => new Set(h).add(r.id));
    const t = setTimeout(async () => {
      pendingDismiss.delete(r.id);
      if (r.status === 'attached') {
        const { data } = await supabase.rpc('fathom_release', { p_recording: r.id });
        if (data === 'waiting' && r.made_session && r.session_id) forgetRows(userId, [['coach_sessions', r.session_id]]);
      }
      await supabase.rpc('fathom_dismiss', { p_recording: r.id });
      reload();
    }, UNDO_MS);
    pendingDismiss.set(r.id, t);
    toast.saved({
      message: WORDS.dismissed,
      long: true,
      onUndo: () => {
        clearTimeout(pendingDismiss.get(r.id));
        pendingDismiss.delete(r.id);
        setHidden((h) => { const n = new Set(h); n.delete(r.id); return n; });
      },
    });
  };

  // The person just added reaches the database through the save queue: tried again for a few seconds if it isn't there yet.
  const joinNew = async (recording, args, name) => {
    for (let i = 0; i < 6; i += 1) {
      const { data, error } = await supabase.rpc('fathom_choose', { p_recording: recording.id, ...args });
      if (!error && data?.status === 'attached') {
        close();
        reload();
        if (args.p_lead) toLead(args.p_lead, name, recording);
        else await toSession(data, recording, name);
        return;
      }
      if (error || data?.status !== 'not_found') break;
      await new Promise((r) => { setTimeout(r, 1000); });
    }
    toast.error(WORDS.failed);
  };

  const fromFathom = open ? someoneNew(open, coachEmails, { firstName: coachFirstName, fullName: coachFullName }) : { name: '', email: '' };
  const kinds = BOOK_KINDS.map((k) => ({ value: k.value, label: k.label }));
  return (
    <>
      {rows.length > 0 && (
        <Card label={WORDS.label} className="cc-part cc-fathom-waiting">
          <p className="cc-quiet">{WORDS.line(rows.length)}</p>
          <Rows>
            {rows.map((r) => (
              <Row key={r.id} name={r.title || 'A recording'} sub={[r.starts_at ? when(r.starts_at) : null, who(r)].filter(Boolean).join(', ')} value={WORDS.choose}
                onClick={() => begin(r)} label={`${r.title || 'A recording'}. ${WORDS.choose}`} />
            ))}
          </Rows>
        </Card>
      )}
      {matched.length > 0 && (
        <Card label={WORDS.matchedLabel} className="cc-part cc-fathom-matched">
          <p className="cc-quiet">{WORDS.matchedLine}</p>
          <Rows>
            {matched.map((r) => (
              <Row key={r.id} name={r.title || 'A recording'}
                sub={(
                  <>
                    {WORDS.matchedTo(nameOf(r), r.matched_by)}
                    {' · '}
                    <TextLink onClick={() => begin(r)} aria-label={`${WORDS.edit} who ${r.title || 'this recording'} was with`}>{WORDS.edit}</TextLink>
                  </>
                )}
                value={r.session_id ? <TextLink onClick={() => navigate(`/coach/sessions/${r.session_id}`)} aria-label={`Check the summary of ${r.title || 'this recording'}`}>{WORDS.check}</TextLink> : null} />
            ))}
          </Rows>
        </Card>
      )}
      <SlidePanel open={Boolean(open) && !adding} onClose={close} title={WORDS.panel}
        footer={open && step === 'held' && picked ? <div className="cc-panel-foot cc-panel-foot--end"><Button variant="primary" onClick={addHeld}>{WORDS.addIt}</Button></div> : undefined}>
        {open && step === 'who' && (
          <>
            {/* Which recording this is, so several waiting are never confused (UI tester, 2 Dec). */}
            <p className="cc-quiet">{[open.title || 'A recording', open.starts_at ? when(open.starts_at) : null, who(open)].filter(Boolean).join(', ')}</p>
            {suggestions.length > 0 && (
              <>
                <p className="cc-small-label">{WORDS.suggested}</p>
                <Rows>
                  {suggestions.map((s) => <Row key={`${s.kind}:${s.id}`} className="cc-fathom-suggestion" name={s.name} sub={suggestionSub(s)} onClick={() => pickPerson(s)} label={`${s.name}, ${suggestionSub(s)}. Choose`} />)}
                </Rows>
              </>
            )}
            <p className="cc-small-label">{WORDS.everyone}</p>
            <SearchField label={WORDS.search} placeholder={WORDS.search} value={q} onChange={setQ} />
            {list.length === 0 ? <p className="cc-quiet">{WORDS.nobody}</p> : (
              <Rows>
                {list.map((p) => <Row key={`${p.kind}:${p.id}`} className="cc-fathom-person" name={p.name} sub={p.kind === 'lead' ? 'A lead' : 'A client'} onClick={() => pickPerson(p)} label={`${p.name}, ${p.kind === 'lead' ? 'a lead' : 'a client'}. Choose`} />)}
              </Rows>
            )}
            <Rows>
              <Row name={WORDS.someoneNew} sub={[fromFathom.name, fromFathom.email].filter(Boolean).join(', ') || null} onClick={() => setStep('new')} label={WORDS.someoneNew} />
            </Rows>
            <div className="cc-acts"><TextLink onClick={dismiss}>{WORDS.dismiss}</TextLink></div>
          </>
        )}
        {open && step === 'new' && (
          <>
            <p className="cc-quiet">{[open.title || 'A recording', open.starts_at ? when(open.starts_at) : null].filter(Boolean).join(', ')}</p>
            <Rows>
              <Row name={WORDS.newClient} onClick={() => setAdding('client')} label={WORDS.newClient} />
              {isOwner && <Row name={WORDS.newLead} onClick={() => setAdding('lead')} label={WORDS.newLead} />}
            </Rows>
            <div className="cc-acts"><TextLink onClick={() => setStep('who')}>{WORDS.back}</TextLink></div>
          </>
        )}
        {open && step === 'held' && picked && (
          <>
            <p className="cc-quiet">{WORDS.held(picked.name)}</p>
            <p className="cc-quiet">{WORDS.heldMade(when(open.starts_at || open.received_at), fathomMinutes(open.starts_at, open.ends_at))}</p>
            <div className="cc-field"><Dropdown label={WORDS.kind} options={kinds} value={held.kind} onChange={(v) => setHeld((h) => ({ ...h, kind: v }))} /></div>
            {picked.engagements.length > 1 && (
              <div className="cc-field"><Dropdown label={WORDS.engagement} options={picked.engagements.map((e) => ({ value: e.id, label: e.name || 'Coaching' }))} value={held.engagement} onChange={(v) => setHeld((h) => ({ ...h, engagement: v }))} /></div>
            )}
            <div className="cc-acts"><TextLink onClick={() => setStep('who')}>{WORDS.back}</TextLink></div>
          </>
        )}
        {busy && <span className="ds-sr" role="status">Saving</span>}
      </SlidePanel>
      {/* "Someone new": Add client or Add lead filled with Fathom's name and email, then straight back to join it. */}
      <AddClientPanel open={adding === 'client'} initialName={fromFathom.name} initialEmail={fromFathom.email} onClose={() => setAdding(null)}
        onAdded={(id, mine) => { const r = open; setAdding(null); if (mine && r) joinNew(r, { p_profile: id, p_kind: 'coaching', p_join: false }); }} />
      {isOwner && (
        <AddLeadPanel open={adding === 'lead'} initialName={fromFathom.name} initialEmail={fromFathom.email} onClose={() => setAdding(null)}
          onAdded={(id) => { const r = open; setAdding(null); if (r) joinNew(r, { p_lead: id }, fromFathom.name); }} />
      )}
    </>
  );
}

/**
 * The session page's own line for a Fathom summary on it (NEXT.md 9 Dec 02:22 §3): "From Fathom. Matched to Dan by
 * you." with Change, until the summary is sent, so a wrong match can be re-linked later from the session, as Fathom
 * and HubSpot let a logged call be. Change opens Today's "Which client was it?" on this summary.
 */
export function FathomMatchLine({ session, name, sent }) {
  const navigate = useNavigate();
  const toast = useToast();
  const portal = useCoachPortal();
  const { clients = [], leads = [], googleCalendars = [], coach, userId } = portal || {};
  const { user } = useContext(AuthContext);
  const [rec, setRec] = useState(null);
  const [asked, setAsked] = useState(false); // "Not now" or answered: the question goes for this visit
  const [busy, setBusy] = useState(false);
  const id = session?.id;
  const fromFathom = session?.summary_source === 'fathom';
  useEffect(() => {
    if (!id || !fromFathom || sent) { setRec(null); return undefined; }
    let live = true;
    supabase.from('fathom_recordings').select('*').eq('session_id', id).eq('status', 'attached').limit(1)
      .then(({ data, error }) => { if (live && !error) setRec(data?.[0] || null); }, () => {});
    return () => { live = false; };
  }, [id, fromFathom, sent]);
  if (!rec || sent) return null;
  // "Remember <email> for Dan?" (164): after the coach chose this client, an address of theirs Fathom saw, kept on their
  // profile for matching the next call only (never for sending).
  const client = clients.find((c) => c.id === (rec.profile_id || session?.profile_id)) || null;
  const offer = asked ? null : rememberOffer(rec, client, {
    clients, leads, coachEmails: coachAddresses({ coach, signInEmail: user?.email, googleCalendars }), coachFirstName: coach?.display_first_name || '', coachFullName: coach?.full_name || '',
  });
  const first = (client?.name || name || '').trim().split(/\s+/)[0] || 'them';
  const remember = async () => {
    if (busy || !offer || !client) return;
    setBusy(true);
    const { data, error } = await supabase.rpc('client_fathom_email_add', { p_profile: client.id, p_email: offer });
    setBusy(false);
    if (error) { toast.error(WORDS.failed); return; }
    setAsked(true);
    if (data === 'saved' || data === 'already') {
      noteRows(userId, [['client_profiles', { ...client, fathom_emails: [...(client.fathom_emails || []), offer] }]]);
      toast.saved({ message: WORDS.remembered(first) });
    } else toast.error(WORDS.rememberRefused);
  };
  return (
    <>
      <p className="cc-quiet cc-ses-fathom" data-fathom-match="">
        {WORDS.fromFathom(name || 'this client', rec.matched_by)}
        {' '}
        <TextLink onClick={() => navigate(`/coach?fathom=${rec.id}`)} aria-label={`${WORDS.edit} who this summary was with`}>{WORDS.edit}</TextLink>
      </p>
      {offer && (
        <p className="cc-quiet cc-ses-fathom cc-ses-fathom-remember" data-fathom-remember="">
          <span className="ds-address">{WORDS.remember(offer, first)}</span>
          {' '}
          <span className="cc-ses-fathom-acts">
            <TextLink onClick={remember} aria-label={`Remember ${offer} for ${first}`}>{WORDS.rememberYes}</TextLink>
            <TextLink onClick={() => setAsked(true)}>{WORDS.rememberNo}</TextLink>
          </span>
        </p>
      )}
    </>
  );
}
