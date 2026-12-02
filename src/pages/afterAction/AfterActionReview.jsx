import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import DesignHeader from '../../components/DesignHeader';
import { BackLink } from '../../components/ui/DiscardLink';
import SavedItemActions from '../../components/SavedItemActions';
import { PageOpening, ErrorMessage, LoadError, Loading, clearGuideDraft, useToast } from '../../components/design';
import { supabase } from '../../lib/supabase';
import { readCache, writeCache } from '../../lib/pageCache';
import { clearDraft, readDraft, useDraft } from '../../lib/drafts';
import { isNetworkError } from '../../lib/connection';
import { newId, saveOrQueue, waitingToSend } from '../../lib/syncQueue';
import { friendlyError } from '../../lib/friendlyError';
import { setTodoDeleted } from '../../lib/performance/api';
import { addDays, dayKeyWords, todayIn } from '../../lib/time/index.js';
import { usePeakMoments } from '../../lib/peakMoments/store';
import { allOccurrences } from '../../lib/peakMoments/model';
import {
  LOOK_BACK_DAYS,
  PRESSURE_PLAN,
  REVIEW_TYPE,
  TOOL_NAME,
  commitMissing,
  firstOpenStep,
  emptyReview as emptyPlan,
  hasReview as hasAnswers,
  lookBackChoices,
  reviewContent,
  reviewFromContent,
  reviewTitle as planTitle,
  tidyReview as tidyPlan,
} from '../../lib/afterAction/model';
import { loadRecentPlans } from '../../lib/afterAction/load';
import { AAR_LINES, TOOL_CLOSED } from '../../content/pageLines/client';
import AfterActionTool from './AfterActionTool';
import '../performance/performance.css';

// The After-action review, signed in (the Friday pack, part 5; Draft 6): the guided tool at /after-action-review,
// built as Prepare for a difficult conversation's page is (PrepareConversation.jsx):
// - typing kept on the device as a draft (drafts.js: "Draft restored"), with the step the tool was left on;
// - one row in journal_entries (review_type 'after-action', where After-action reviews have always been kept), through
//   the offline queue: a draft when the tool is closed part-way, finished by "Save my review"; the row's id is made on
//   the device, so every save writes it. Its answers are `content` JSON marked v 2 (reviewContent).
// A saved review opens on its summary from My reviews (?id=… or its id in the page's state). An older review (q1 to q4,
// no v 2) is sent on to /review-summary, where it reads as it always has.

const SAVE_ERROR = 'That didn’t save. Check your connection and try again.';
const LOAD_ERROR = 'Your review didn’t load. Check your connection and try again.';
// The review has gone (deleted, here or in another tab): never blamed on the connection.
const GONE = 'This review isn’t here any more. It may have been deleted.';
const DELETED_ELSEWHERE = 'This review was deleted in another tab, so it wasn’t saved.';
const COLS = 'id, title, content, status, review_type, entry_date, created_at, updated_at';
const isId = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const draftName = (asked) => `after-action:${asked || 'new'}`;
// The review last finished on this device ({ id }), so another tab still
// holding it as unfinished never saves it back as a draft.
const FINISHED = 'after-action-finished';
const stepDraftKey = (userId, asked) => `after-action-${userId}-${asked || 'new'}`;

// A saved row as the tool holds it, or { older: true } for a review from before the rebuild (it opens where it always has).
function fromRow(row) {
  const review = reviewFromContent(row.content);
  if (!review) return { id: row.id, older: true };
  const done = row.status !== 'draft';
  // A review keeps the day it was first written (entry_date), whatever day it is finished or edited on.
  return { id: row.id, plan: review, title: null, day: row.entry_date || null, status: done ? 'completed' : 'draft', saved: true };
}

export default function AfterActionReview() {
  const { user } = useContext(AuthContext);
  const userId = user?.id;
  const location = useLocation();
  const fromState = location.state?.entryId;
  const fromQuery = new URLSearchParams(location.search).get('id');
  const asked = isId(fromState) ? fromState : isId(fromQuery) ? fromQuery : null;
  // My reviews hands over only the id: the row is always read (the device's copy when there's no connection).
  const [state, setState] = useState(() => ({ item: asked ? null : { id: newId(), plan: emptyPlan(), status: 'new', saved: false }, error: null }));

  useEffect(() => {
    if (!userId || !asked) return undefined;
    let live = true;
    supabase.from('journal_entries').select(COLS).eq('id', asked).eq('user_id', userId).eq('review_type', REVIEW_TYPE).limit(1)
      .then(({ data, error }) => {
        if (!live) return;
        if (error) throw error;
        if (!data?.[0]) {
          setState({ item: null, error: new Error('missing') });
          return;
        }
        writeCache(userId, `after-action:${asked}`, data[0]);
        setState({ item: fromRow(data[0]), error: null });
      })
      .catch((error) => {
        if (!live) return;
        const cached = isNetworkError(error) ? readCache(userId, `after-action:${asked}`) : null;
        setState(cached ? { item: fromRow(cached.v), error: null } : { item: null, error });
      });
    return () => { live = false; };
  }, [userId, asked]);

  if (state.error) {
    return (
      <Shell>
        {state.error?.message === 'missing' ? <ErrorMessage>{GONE}</ErrorMessage> : <LoadError>{LOAD_ERROR}</LoadError>}
      </Shell>
    );
  }
  if (!userId || !state.item) {
    return <div className="ui-root plan-builder-wait"><Loading label="Loading your review" className="ds-loading--page" /></div>;
  }
  // From before the rebuild: read where it always has been.
  if (state.item.older) return <Navigate to="/review-summary" replace state={{ entryId: state.item.id }} />;
  return <Flow key={`${userId}:${asked || 'new'}:${state.item.status === 'completed' ? 'done' : 'open'}`} userId={userId} asked={asked} start={state.item} />;
}

// A plain page (not the full-screen tool), for when a saved review can't be shown.
function Shell({ children }) {
  const navigate = useNavigate();
  return (
    <div className="ui-root">
      <DesignHeader />
      <div className="plan-page ipp-page">
        <div className="plan-back-row"><BackLink onClick={() => navigate('/my-reviews')} label="My reviews" /></div>
        <PageOpening title={TOOL_NAME} line={AAR_LINES.page} />
        {children}
      </div>
    </div>
  );
}

function Flow({ userId, asked, start }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [item, setItem] = useState(start);
  const itemRef = useRef(item);
  // The review as it now stands, for the saves (kept in step after each draw).
  useLayoutEffect(() => { itemRef.current = item; });
  const busy = useRef(false); // one save per press

  // What the drop-down offers: peak moments that came round in the last 30 days (the device's copy, kept up to date)
  // and reviews finished in that time.
  const today = todayIn();
  const peak = usePeakMoments(userId);
  const [plans, setPlans] = useState(() => readCache(userId, 'after-action-plans')?.v || []);
  useEffect(() => {
    let live = true;
    loadRecentPlans(userId).then((rows) => {
      if (!live) return;
      writeCache(userId, 'after-action-plans', rows);
      setPlans(rows);
    }).catch(() => {});
    return () => { live = false; };
  }, [userId]);
  const choices = useMemo(() => lookBackChoices({
    occurrences: allOccurrences(peak.moments, addDays(today, -LOOK_BACK_DAYS), today),
    plans,
    today,
    dayWords: (d) => dayKeyWords(d, { today }),
  }), [peak.moments, plans, today]);

  // Typing is kept on the device and put back after a refresh ("Draft
  // restored"): the same review, with the same row's id.
  const draft = useDraft({
    userId,
    name: draftName(asked),
    value: item,
    ready: true,
    onRestore: (d) => {
      if (!d || typeof d !== 'object' || !d.plan || !isId(d.id)) return;
      if (asked && d.id !== asked) return;
      // Whatever the device kept, the screens get a review they can draw.
      setItem({
        ...start,
        id: d.id,
        title: typeof d.title === 'string' && d.title ? d.title : start.title || null,
        status: ['new', 'draft', 'completed'].includes(d.status) ? d.status : start.status,
        saved: d.saved === true || start.saved === true,
        day: typeof d.day === 'string' ? d.day : start.day || null,
        plan: tidyPlan(d.plan),
      });
    },
  });

  // The unfinished review this device carries on was saved as a draft when
  // it was closed. If it has since been deleted (from My reviews, here or
  // on another device) the tool starts a new one, rather than bring it back.
  const savedId = !asked && item.saved ? item.id : null;
  useEffect(() => {
    if (!savedId) return undefined;
    let live = true;
    supabase.from('journal_entries').select('id').eq('id', savedId).limit(1).then(({ data, error }) => {
      if (!live || error || data?.length || waitingToSend(userId)) return;
      clearDraft(userId, draftName(null));
      clearGuideDraft(stepDraftKey(userId, null));
      setItem({ id: newId(), plan: emptyPlan(), status: 'new', saved: false });
    }, () => {});
    return () => { live = false; };
  }, [savedId, userId]);

  // `quiet`: a change the page made itself (where a to-do is now), not the person.
  const touched = useRef(false);
  const onPlan = useCallback((fn, { quiet = false } = {}) => {
    if (!quiet) touched.current = true;
    setItem((s) => ({ ...s, plan: fn(s.plan) }));
  }, []);

  // The same review can be open in two tabs (each restores the device's
  // draft). Once one of them has finished it, the other must never save
  // what it still shows over it, as a draft or at all (the break-it
  // tester, 14 Nov: the finished review lost its options and next steps). A
  // tab where nothing was typed saves nothing; one where something was
  // typed since keeps it as a review of its own, so nothing is lost.
  const finishedElsewhere = (now) => now.status !== 'completed' && readCache(userId, FINISHED)?.v?.id === now.id;
  const statusOf = (now) => (now.status === 'completed' ? 'completed' : 'draft');
  // What is about to be saved: this tab's review, under its own id when the
  // one it started from has been finished in another tab.
  const mine = () => {
    const now = itemRef.current;
    if (!finishedElsewhere(now)) return now;
    const own = { ...now, id: newId(), title: null, status: 'new', saved: false };
    itemRef.current = own;
    setItem(own);
    return own;
  };

  // Saved for good and leaving: nothing of it stays on the device as a
  // draft. The hook's own clear, so the page doesn't keep it again as it
  // leaves (a finished review then came back as one to carry on; 14 Nov).
  // A review opened from My reviews may also be the one this device carries on from Home: that copy goes too, so Home
  // never offers a review already finished (the functionality tester).
  const forget = () => {
    draft.clear();
    clearGuideDraft(stepDraftKey(userId, asked));
    if (asked && readDraft(userId, draftName(null))?.v?.id === asked) {
      clearDraft(userId, draftName(null));
      clearGuideDraft(stepDraftKey(userId, null));
    }
  };
  // Deleted (the quiet "Delete" of a review opened from My reviews): nothing of
  // it stays on this device, the copy the tool's own address carries on
  // included, so Home never offers a deleted review to carry on.
  const deleted = () => forget();

  // One row in journal_entries, written over itself: a draft until it is finished.
  // A review already saved is only ever changed, never made again: one deleted
  // in another tab stays deleted (the break-it tester, 17 Nov: a second tab's
  // Save my edit brought it back and said "Saved").
  const save = (plan, status) => {
    const now = itemRef.current;
    const values = {
      review_type: REVIEW_TYPE,
      title: planTitle(plan),
      content: reviewContent(plan),
      status: status === 'completed' ? 'final' : 'draft',
      entry_date: now.day || todayIn(),
      updated_at: new Date().toISOString(),
    };
    if (now.saved) {
      return saveOrQueue(userId, { table: 'journal_entries', kind: 'update', values, match: { id: now.id, user_id: userId } });
    }
    return saveOrQueue(userId, { table: 'journal_entries', kind: 'upsert', onConflict: 'id', values: { id: now.id, user_id: userId, ...values } });
  };
  // Deleted in another tab: said plainly, and nothing is saved over it.
  const goneElsewhere = (error) => error?.code === 'NOT_FOUND';

  // Back to where they came from: My reviews for a saved review, otherwise the Review hub.
  const leave = () => navigate(asked ? '/my-reviews' : '/personal/review', { replace: true });

  const close = async () => {
    if (busy.current) return;
    const now = itemRef.current;
    // Nothing typed and nothing saved: there is nothing to keep.
    if (!hasAnswers(now.plan) && !now.saved) {
      forget();
      leave();
      return;
    }
    // Finished in another tab, and nothing typed in this one: it is saved
    // already, as the other tab left it.
    if (finishedElsewhere(now) && !touched.current) {
      forget();
      toast.show('Saved');
      leave();
      return;
    }
    busy.current = true;
    try {
      const status = statusOf(mine());
      const result = await save(now.plan, status);
      // A review opened from My reviews, or a finished one, is in the list
      // again; a new one keeps its place on this device, so the tool
      // carries on from here.
      if (asked || status === 'completed') forget();
      else setItem((s) => ({ ...s, status, saved: true }));
      toast.show(result?.status === 'queued' ? 'Will sync' : status === 'completed' ? 'Saved' : TOOL_CLOSED);
      leave();
    } catch (error) {
      // Deleted in another tab: said, and the tool closes rather than hold the person in it (the break-it tester).
      if (goneElsewhere(error)) {
        forget();
        toast.error(DELETED_ELSEWHERE);
        leave();
        return;
      }
      toast.error(friendlyError(error, SAVE_ERROR));
    } finally {
      busy.current = false;
    }
  };

  // "Save my edit" on Your review: the review is saved as it stands, there and
  // then, so "Saved" is true on every device and not only on this one (a
  // finished review stays finished; one still being made is kept as a draft).
  const edited = async () => {
    const now = itemRef.current;
    // Nothing typed and nothing saved: there is nothing to keep.
    if (!hasAnswers(now.plan) && !now.saved) return;
    try {
      const status = statusOf(mine());
      const result = await save(now.plan, status);
      setItem((s) => ({ ...s, status, saved: true }));
      toast.show(result?.status === 'queued' ? 'Will sync' : 'Saved');
    } catch (error) {
      toast.error(goneElsewhere(error) ? DELETED_ELSEWHERE : friendlyError(error, SAVE_ERROR));
    }
  };

  const finish = async (to = null) => {
    // Finished in another tab, and nothing typed in this one: it's saved already, as one review (the break-it tester:
    // a second tab's Save my review made a second, identical review).
    if (finishedElsewhere(itemRef.current) && !touched.current) {
      forget();
      navigate(to || (asked ? '/my-reviews' : '/personal/review'), { replace: true, state: { toast: 'Saved' } });
      return true;
    }
    const now = mine();
    let result;
    try {
      result = await save(now.plan, 'completed');
    } catch (error) {
      toast.error(goneElsewhere(error) ? DELETED_ELSEWHERE : friendlyError(error, SAVE_ERROR));
      return false;
    }
    writeCache(userId, FINISHED, { id: now.id });
    forget();
    // Offline it waits on the device: "Will sync", never "Saved" (the functionality tester).
    navigate(to || (asked ? '/my-reviews' : '/personal/review'), { replace: true, state: { toast: result?.status === 'queued' ? 'Will sync' : 'Saved' } });
    return true;
  };

  // "Make a pressure review for next time" (Draft 6): the review is saved as it stands (finished once its change is
  // answered, kept as a draft until then), then the Pressure review opens.
  const pressurePlan = async () => {
    if (busy.current) return;
    if (!commitMissing(itemRef.current.plan)) {
      busy.current = true;
      try { await finish(PRESSURE_PLAN); } finally { busy.current = false; }
      return;
    }
    const now = itemRef.current;
    if (!hasAnswers(now.plan) && !now.saved) {
      forget();
      navigate(PRESSURE_PLAN);
      return;
    }
    busy.current = true;
    try {
      const status = statusOf(mine());
      const result = await save(itemRef.current.plan, status);
      if (asked || status === 'completed') forget();
      else setItem((s) => ({ ...s, status, saved: true }));
      toast.show(result?.status === 'queued' ? 'Will sync' : TOOL_CLOSED);
      navigate(PRESSURE_PLAN);
    } catch (error) {
      toast.error(goneElsewhere(error) ? DELETED_ELSEWHERE : friendlyError(error, SAVE_ERROR));
    } finally {
      busy.current = false;
    }
  };

  return (
    <div className="ui-root plan-builder-wait">
      <AfterActionTool
        review={item.plan}
        onReview={onPlan}
        choices={choices}
        sourceId={item.id}
        onTodoGone={(id) => { setTodoDeleted(userId, id, new Date().toISOString()).catch(() => null); }}
        onPressurePlan={pressurePlan}
        draftKey={stepDraftKey(userId, asked)}
        // A finished review opens on its summary; a draft from My reviews on its first question still to answer.
        initialStep={asked ? (start.status === 'completed' ? 'sum' : firstOpenStep(start.plan)) : undefined}
        onClose={close}
        onFinish={() => finish()}
        onEdited={edited}
        actions={<SavedItemActions className="ds-guide-delete" onDeleted={deleted} />}
      />
    </div>
  );
}
