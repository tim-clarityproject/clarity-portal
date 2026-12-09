import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
  FATHOM_WORDS as WORDS, fathomMinutes, fathomSuggestions, matchedToShow, peopleToPick, sessionThatDay, someoneNew, suggestionSub,
} from '../../lib/coach/fathomMatch';

// "A summary needs a client" (Phase 6c, 080; hotfix 3, 147; Tim, 8 Dec 16:40). A Fathom recording the portal couldn't
// match waits here, and Tim always says who it was: suggestions first with why, then every client and lead, picked;
// "Someone new" (Add client or Add lead, filled from Fathom); "It wasn't a client call" last, with Undo for 10 seconds.
// A client with a session near it joins that session; one without gets a held session at the recording's time and
// length. Then the session page's own review and Send: nothing is sent from here. What the portal matched by itself
// shows as "Matched to Dan Mayes · Change" until its summary is sent.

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
  const { sessions = [], clients = [], leads = [], calItems = [], calGuests = [], coach, isOwner, state, userId, todayKey } = useCoachPortal();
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
  const coachEmails = useMemo(() => [coach?.email].filter(Boolean), [coach?.email]);
  const coachFirstName = coach?.display_first_name || coach?.first_name || '';
  const suggestions = useMemo(() => (open ? fathomSuggestions(open, { clients, leads: shownLeads, calItems, calGuests, coachFirstName, coachEmails }) : []),
    [open, clients, shownLeads, calItems, calGuests, coachFirstName, coachEmails]);
  const list = useMemo(() => peopleToPick(q, { clients, leads: shownLeads, max: q ? 12 : 8 }).filter((p) => !suggestions.some((s) => s.kind === p.kind && s.id === p.id)),
    [q, clients, shownLeads, suggestions]);
  const rows = (waitingRows || []).filter((r) => !hidden.has(r.id));
  const matched = matchedToShow(all, { sessions }).filter((r) => !hidden.has(r.id));
  if (!rows.length && !matched.length && !adding) return null;

  const nameOf = (r) => (r.lead_id ? leads.find((l) => l.id === r.lead_id)?.name : clients.find((c) => c.id === (r.profile_id || sessions.find((s) => s.id === r.session_id)?.profile_id))?.name) || 'a client';
  const who = (r) => (r.invitees || []).map((i) => i.name || i.email).filter(Boolean).slice(0, 3).join(', ');
  const begin = (r) => { setOpen(r); setStep('who'); setPicked(null); setQ(''); };
  const close = () => { setOpen(null); setStep('who'); setPicked(null); };
  const leadName = (id, fallback) => leads.find((l) => l.id === id)?.name || fallback || '';

  const toSession = async (data) => {
    await noteSession(userId, data.session);
    toast.saved({ message: WORDS.attached });
    if (data.session) navigate(`/coach/sessions/${data.session}`);
  };
  const toLead = (id, name) => { toast.saved({ message: WORDS.toLead(leadName(id, name)) }); navigate(`/coach/leads/${id}`); };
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
    await after(data);
  };
  const pickPerson = (p) => {
    if (p.kind === 'lead') { choose({ p_lead: p.id }, () => toLead(p.id, p.name)); return; }
    const s = sessionThatDay(open, p.id, sessions);
    if (s) { choose({ p_session: s.id }, toSession); return; }
    const running = rowsOf(state, 'engagements').filter((e) => e.profile_id === p.id && e.status === 'active');
    setPicked({ ...p, engagements: running });
    setHeld({ kind: 'coaching', engagement: running[0]?.id || null });
    setStep('held');
  };
  const addHeld = () => choose({ p_profile: picked.id, p_kind: held.kind, p_engagement: held.engagement, p_join: false }, toSession);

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
        if (args.p_lead) toLead(args.p_lead, name);
        else await toSession(data);
        return;
      }
      if (error || data?.status !== 'not_found') break;
      await new Promise((r) => { setTimeout(r, 1000); });
    }
    toast.error(WORDS.failed);
  };

  const fromFathom = open ? someoneNew(open, coachEmails) : { name: '', email: '' };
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
                    {WORDS.matchedTo(nameOf(r))}
                    {' · '}
                    <TextLink onClick={() => begin(r)} aria-label={`${WORDS.change} who ${r.title || 'this recording'} was with`}>{WORDS.change}</TextLink>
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
