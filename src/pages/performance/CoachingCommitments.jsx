import { useEffect, useRef, useState } from 'react';
import { SegmentedControl, WhoSees, useToast } from '../../components/design';
import { supabase } from '../../lib/supabase';
import { HAPPENED_FAILED, HAPPENED_OFFLINE, HAPPENED_OPTIONS, latestCommitments } from '../../lib/coach/summaries';
import { isOnline } from '../../lib/connection';

// "Did it happen?" in the client's weekly debrief (Phase 6c; migration 080): the commitments from their last coaching
// summary, each Yes, Partly or No, saved at once (my_session_action_happened). Their coach sees the answer on the next
// session's page. Shown inside the Objectives step, so the debrief's number of steps never changes as it loads.
export default function CoachingCommitments() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [answers, setAnswers] = useState({});
  // The last answer the database took (the break-it tester, 2 Dec).
  const saved = useRef({});
  useEffect(() => {
    let live = true;
    supabase.rpc('my_session_recaps').then(({ data, error }) => { if (live) setItems(error ? [] : latestCommitments(data || [])); }, () => { if (live) setItems([]); });
    return () => { live = false; };
  }, []);
  if (!items || !items.length) return null;
  const answer = async (a, v) => {
    if (!isOnline()) { toast.show(HAPPENED_OFFLINE); return; }
    const before = a.id in saved.current ? saved.current[a.id] : (answers[a.id] ?? a.happened ?? null);
    setAnswers((m) => ({ ...m, [a.id]: v }));
    const { error } = await supabase.rpc('my_session_action_happened', { p_action: a.id, p_answer: v });
    if (error) { setAnswers((m) => ({ ...m, [a.id]: before })); toast.error(HAPPENED_FAILED); return; }
    saved.current[a.id] = v;
  };
  return (
    <div className="deb-commitments">
      {/* Its own eye: these answers always reach the coach, whoever the debrief is shared with. */}
      <div className="deb-commitments-head">
        <h3 className="ds-label">Did it happen?</h3>
        <WhoSees audience="coach" />
      </div>
      <p className="deb-commitments-line">These are what you committed to in your last coaching session.</p>
      {items.map((a) => (
        <div key={a.id} className="deb-commitment">
          <p className="deb-commitment-name">{a.title}</p>
          <SegmentedControl label={`Did “${a.title}” happen?`} options={HAPPENED_OPTIONS} value={answers[a.id] ?? a.happened ?? null} onChange={(v) => answer(a, v)} fit />
        </div>
      ))}
    </div>
  );
}
