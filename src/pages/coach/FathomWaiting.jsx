import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, Row, Rows, SlidePanel, useToast } from '../../components/design';
import { supabase } from '../../lib/supabase';
import { dayWords } from '../../lib/coach/model';
import { clockOfInstant, dayOfInstant } from '../../lib/time/index.js';
import { TextLink, useCoachPortal } from './parts';
import { sessionChoices } from '../../lib/coach/summaries';

// "A summary needs a client" (Phase 6c; migration 080): a Fathom recording the portal couldn't match to exactly one
// session waits here. Tim picks the session from a short list (his sessions within a day of the recording, not yet
// sent), or says it wasn't a client call (dismissed: the portal keeps no words of it).

const WORDS = Object.freeze({
  label: 'A summary needs a client',
  line: (n) => (n === 1 ? 'Fathom sent a summary the portal couldn’t match to a session.' : `Fathom sent ${n} summaries the portal couldn’t match to a session.`),
  choose: 'Choose the session',
  panel: 'Which session was it?',
  none: 'None of your sessions is near this recording.',
  dismiss: 'It wasn’t a client call',
  attached: 'Added to the session. Check it, then send it.',
  dismissed: 'Dismissed. Nothing of it is kept.',
  failed: 'That didn’t save. Check your connection and try again.',
  sent: 'That session’s summary has already been sent, so choose another.',
  gone: 'That session isn’t here any more, so choose another.',
  taken: 'This summary has already been added to a session or dismissed.',
});

/** The coach's waiting recordings, read with their own sign-in (080's rules: theirs alone, with the code). */
export function useFathomWaiting() {
  const [rows, setRows] = useState([]);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    supabase.from('fathom_recordings').select('id, title, starts_at, invitees, actions, received_at').eq('status', 'waiting')
      .order('received_at', { ascending: false }).limit(20)
      .then(({ data, error }) => { if (live && !error) setRows(data || []); }, () => {});
    return () => { live = false; };
  }, [turn]);
  useEffect(() => {
    const again = () => { if (document.visibilityState === 'visible') setTurn((n) => n + 1); };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, []);
  return { rows, reload: useCallback(() => setTurn((n) => n + 1), []) };
}

export default function FathomWaiting({ waiting }) {
  const { rows, reload } = waiting;
  const { sessions = [], clients = [], groups = [], todayKey } = useCoachPortal();
  // On the coach's own clock (time-zones.md rule 12): "Tue 1 Dec, 10:02".
  const when = (at) => `${dayWords(dayOfInstant(at), todayKey)}, ${clockOfInstant(at)}`;
  const navigate = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  // A ref as well, so two taps in one moment send one choice (the break-it tester, 2 Dec).
  const going = useRef(false);
  const choices = useMemo(() => (open ? sessionChoices(open, sessions, clients, groups, { when }) : []), [open, sessions, clients, groups]);
  if (!rows.length) return null;
  const who = (r) => (r.invitees || []).map((i) => i.name || i.email).filter(Boolean).slice(0, 3).join(', ');
  const attach = async (s) => {
    if (going.current) return;
    going.current = true;
    setBusy(true);
    const { data, error } = await supabase.rpc('fathom_attach', { p_recording: open.id, p_session: s.id });
    going.current = false;
    setBusy(false);
    if (!error && data === 'taken') { setOpen(null); toast.error(WORDS.taken); reload(); return; }
    if (!error && data === 'sent') { toast.error(WORDS.sent); return; }
    if (!error && data === 'not_found') { toast.error(WORDS.gone); return; }
    if (error || data !== 'attached') { toast.error(WORDS.failed); return; }
    setOpen(null);
    toast.saved({ message: WORDS.attached });
    reload();
    navigate(`/coach/sessions/${s.id}`);
  };
  const dismiss = async () => {
    if (going.current) return;
    going.current = true;
    setBusy(true);
    const { data, error } = await supabase.rpc('fathom_dismiss', { p_recording: open.id });
    going.current = false;
    setBusy(false);
    if (!error && data === 'not_found') { setOpen(null); toast.error(WORDS.taken); reload(); return; }
    if (error || data !== 'dismissed') { toast.error(WORDS.failed); return; }
    setOpen(null);
    toast.show(WORDS.dismissed);
    reload();
  };
  return (
    <Card label={WORDS.label} className="cc-part cc-fathom-waiting">
      <p className="cc-quiet">{WORDS.line(rows.length)}</p>
      <Rows>
        {rows.map((r) => (
          <Row key={r.id} name={r.title || 'A recording'} sub={[r.starts_at ? when(r.starts_at) : null, who(r)].filter(Boolean).join(', ')} onClick={() => setOpen(r)} label={`${r.title || 'A recording'}. ${WORDS.choose}`} />
        ))}
      </Rows>
      <SlidePanel open={Boolean(open)} onClose={() => setOpen(null)} title={WORDS.panel}>
        {open && (
          <>
            {/* Which recording this is, so several waiting are never confused (UI tester, 2 Dec). */}
            <p className="cc-quiet">{[open.title || 'A recording', open.starts_at ? when(open.starts_at) : null, who(open)].filter(Boolean).join(', ')}</p>
            {choices.length === 0 ? <p className="cc-quiet">{WORDS.none}</p> : (
              <Rows>
                {choices.map((s) => <Row key={s.id} name={s.name} sub={s.when} onClick={() => attach(s)} label={`${s.name}, ${s.when}. Add the summary to this session`} />)}
              </Rows>
            )}
            <div className="cc-acts"><TextLink onClick={dismiss}>{WORDS.dismiss}</TextLink></div>
            {busy && <span className="ds-sr" role="status">Saving</span>}
          </>
        )}
      </SlidePanel>
    </Card>
  );
}
