import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { B3_LINES } from '../../content/pageLines/client';
import { useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import DesignHeader from '../../components/DesignHeader';
import { BackLink } from '../../components/ui/DiscardLink';
import SavedItemActions from '../../components/SavedItemActions';
import { PageOpening, ErrorMessage, LoadError, Loading, PdfDownload, clearGuideDraft, useToast } from '../../components/design';
import { supabase } from '../../lib/supabase';
import { readCache, writeCache } from '../../lib/pageCache';
import { clearDraft, readDraft, useDraft } from '../../lib/drafts';
import { isNetworkError } from '../../lib/connection';
import { newId, saveOrQueue, waitingToSend } from '../../lib/syncQueue';
import { friendlyError } from '../../lib/friendlyError';
import { setTodoDeleted } from '../../lib/performance/api';
import {
  TOOL_NAME,
  TOOL_TYPE,
  emptyPlan,
  finishMessage,
  hasAnswers,
  nextSteps,
  planFrom,
  planTitle,
  savedForm,
  tidyPlan,
  whereLine,
} from '../../lib/getUnstuck/model';
import GetUnstuckTool from './GetUnstuckTool';
import '../performance/performance.css';
import { TOOL_CLOSED } from '../../content/pageLines/client';

// Get unstuck, signed in (mock-up M9, version 12): the guided tool at
// /get-unstuck. It replaces the five old pages (the goal, reality,
// options, prioritise and "What will I do?"), whose addresses now come
// here, and it opens every plan they saved (planFrom).
//
// Where the answers are kept:
// - on the device as a draft while they are typed (drafts.js: "Draft
//   restored"), with the step the tool was left on (GuidedTool);
// - in `decisions` (tool_type 'grow', as before) through the offline
//   queue: as a draft when the tool is closed part-way ("Saved", and it
//   shows in My plans as a draft), and as finished by "Finish my plan".
//   The row's id is made on the device, so every save writes the same row.
//
// Finishing lands on This week (the sprint page) with the counted
// message, "1 next step is in this week" (M9, "In your sprint").
//
// A saved plan opens with its id in the page's state (My plans) or as
// ?id=…; with neither, the tool carries on the unfinished one on this
// device, or starts a new one.

const SAVE_ERROR = 'That didn’t save. Check your connection and try again.';
const LOAD_ERROR = 'Your plan didn’t load. Check your connection and try again.';
// The plan has gone (deleted, here or in another tab): never blamed on the connection.
const GONE = 'This plan isn’t here any more. It may have been deleted.';
const DELETED_ELSEWHERE = 'This plan was deleted in another tab, so it wasn’t saved.';
const COLS = 'id, title, form_data, status, draft, created_at, updated_at';
const isId = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const draftName = (asked) => `get-unstuck:${asked || 'new'}`;
// The plan last finished on this device ({ id }), so another tab still
// holding it as unfinished never saves it back as a draft.
const FINISHED = 'get-unstuck-finished';
export const stepDraftKey = (userId, asked) => `get-unstuck-${userId}-${asked || 'new'}`;

function fromRow(row) {
  const done = !(row.draft || row.status === 'draft');
  const plan = planFrom(row.form_data, newId);
  // A plan saved by the old pages has the name its owner gave it: kept as
  // it is. A new plan is named by its goal, and follows the goal.
  const named = `${row.title || ''}`.trim();
  return { id: row.id, plan, title: named && named !== planTitle(plan) ? named : null, status: done ? 'completed' : 'draft', saved: true };
}

async function loadFirstName(userId) {
  const { data, error } = await supabase.from('profiles').select('first_name').eq('id', userId).limit(1);
  if (error) throw error;
  return (data?.[0]?.first_name || '').trim();
}

export default function GetUnstuck() {
  const { user } = useContext(AuthContext);
  const userId = user?.id;
  const location = useLocation();
  const fromState = location.state?.decisionId;
  const fromQuery = new URLSearchParams(location.search).get('id');
  const asked = isId(fromState) ? fromState : isId(fromQuery) ? fromQuery : null;
  // My plans hands over the whole row; an older link only its id.
  const handed = asked && location.state?.id === asked && location.state?.form_data ? location.state : null;
  const [state, setState] = useState(() => {
    if (!asked) return { item: { id: newId(), plan: emptyPlan(), status: 'new', saved: false }, error: null };
    return { item: handed ? fromRow(handed) : null, error: null };
  });

  // A row handed over as a draft may be older than the plan: My plans shows
  // its device copy first, so a plan finished since (in another tab, or
  // offline and sent) is read again, and opens on Your plan when it is.
  const handedDraft = Boolean(handed) && fromRow(handed).status !== 'completed';
  useEffect(() => {
    if (!userId || !asked || (handed && !handedDraft)) return undefined;
    let live = true;
    supabase.from('decisions').select(COLS).eq('id', asked).eq('user_id', userId).eq('tool_type', TOOL_TYPE).limit(1)
      .then(({ data, error }) => {
        if (!live) return;
        if (error) throw error;
        if (!data?.[0]) {
          setState({ item: null, error: new Error('missing') });
          return;
        }
        writeCache(userId, `get-unstuck:${asked}`, data[0]);
        const fresh = fromRow(data[0]);
        // Handed over as a draft: only a plan finished since replaces it.
        if (handedDraft && fresh.status !== 'completed') return;
        setState({ item: fresh, error: null });
      })
      .catch((error) => {
        if (!live || handedDraft) return;
        const cached = isNetworkError(error) ? readCache(userId, `get-unstuck:${asked}`) : null;
        setState(cached ? { item: fromRow(cached.v), error: null } : { item: null, error });
      });
    return () => { live = false; };
  }, [userId, asked, handed, handedDraft]);

  if (state.error) {
    return (
      <Shell>
        {state.error?.message === 'missing' ? <ErrorMessage>{GONE}</ErrorMessage> : <LoadError>{LOAD_ERROR}</LoadError>}
      </Shell>
    );
  }
  if (!userId || !state.item) {
    return <div className="ui-root plan-builder-wait"><Loading label="Loading your plan" className="ds-loading--page" /></div>;
  }
  return <Flow key={`${userId}:${asked || 'new'}:${state.item.status === 'completed' ? 'done' : 'open'}`} userId={userId} user={user} asked={asked} start={state.item} />;
}

// A plain page (not the full-screen tool), for when a saved plan can't be shown.
function Shell({ children }) {
  const navigate = useNavigate();
  return (
    <div className="ui-root">
      <DesignHeader />
      <div className="plan-page ipp-page">
        <div className="plan-back-row"><BackLink onClick={() => navigate('/my-plans')} label="My plans" /></div>
        <PageOpening title={TOOL_NAME} line={B3_LINES.getUnstuck} />
        {children}
      </div>
    </div>
  );
}

function Flow({ userId, user, asked, start }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [item, setItem] = useState(start);
  const itemRef = useRef(item);
  itemRef.current = item;
  const [name, setName] = useState(() => readCache(userId, 'first-name')?.v || (user?.user_metadata?.first_name || '').trim());
  const busy = useRef(false); // one save per press

  useEffect(() => {
    let live = true;
    loadFirstName(userId).then((first) => {
      if (!live || !first) return;
      writeCache(userId, 'first-name', first);
      setName(first);
    }).catch(() => {});
    return () => { live = false; };
  }, [userId]);

  // Typing is kept on the device and put back after a refresh ("Draft
  // restored"): the same plan, with the same row's id.
  const draft = useDraft({
    userId,
    name: draftName(asked),
    value: item,
    ready: true,
    onRestore: (d) => {
      if (!d || typeof d !== 'object' || !d.plan || !isId(d.id)) return;
      if (asked && d.id !== asked) return;
      // Whatever the device kept, the screens get a plan they can draw.
      setItem({
        ...start,
        id: d.id,
        title: typeof d.title === 'string' && d.title ? d.title : start.title || null,
        status: ['new', 'draft', 'completed'].includes(d.status) ? d.status : start.status,
        saved: d.saved === true || start.saved === true,
        plan: tidyPlan(d.plan, newId),
      });
    },
  });

  // The unfinished plan this device carries on was saved as a draft when
  // it was closed. If it has since been deleted (from My plans, here or
  // on another device) the tool starts a new one, rather than bring it back.
  const savedId = !asked && item.saved ? item.id : null;
  useEffect(() => {
    if (!savedId) return undefined;
    let live = true;
    supabase.from('decisions').select('id').eq('id', savedId).limit(1).then(({ data, error }) => {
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

  // The same plan can be open in two tabs (each restores the device's
  // draft). Once one of them has finished it, the other must never save
  // what it still shows over it, as a draft or at all (the break-it
  // tester, 14 Nov: the finished plan lost its options and next steps). A
  // tab where nothing was typed saves nothing; one where something was
  // typed since keeps it as a plan of its own, so nothing is lost.
  const finishedElsewhere = (now) => now.status !== 'completed' && readCache(userId, FINISHED)?.v?.id === now.id;
  const statusOf = (now) => (now.status === 'completed' ? 'completed' : 'draft');
  // What is about to be saved: this tab's plan, under its own id when the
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
  // leaves (a finished plan then came back as one to carry on; 14 Nov).
  const forget = () => {
    draft.clear();
    clearGuideDraft(stepDraftKey(userId, asked));
  };
  // Deleted (the quiet "Delete" of a plan opened from My plans): nothing of
  // it stays on this device, the copy the tool's own address carries on
  // included, so Home never offers a deleted plan to carry on.
  const deleted = () => {
    forget();
    if (asked && readDraft(userId, draftName(null))?.v?.id === asked) {
      clearDraft(userId, draftName(null));
      clearGuideDraft(stepDraftKey(userId, null));
    }
  };

  // One row in `decisions`, written over itself: a draft until it is finished.
  // A plan already saved is only ever changed, never made again: one deleted
  // in another tab stays deleted (the break-it tester, 17 Nov: a second tab's
  // Save my edit brought it back and said "Saved").
  const save = (plan, status) => {
    const now = itemRef.current;
    const values = {
      tool_type: TOOL_TYPE,
      title: now.title || planTitle(plan),
      form_data: savedForm(plan),
      status,
      draft: status === 'draft',
      updated_at: new Date().toISOString(),
    };
    if (now.saved) {
      return saveOrQueue(userId, { table: 'decisions', kind: 'update', values, match: { id: now.id, user_id: userId } });
    }
    return saveOrQueue(userId, { table: 'decisions', kind: 'upsert', onConflict: 'id', values: { id: now.id, user_id: userId, ...values } });
  };
  // Deleted in another tab: said plainly, and nothing is saved over it.
  const goneElsewhere = (error) => error?.code === 'NOT_FOUND';

  // Back to where they came from: My plans for a saved plan, otherwise the Plan hub.
  const leave = () => navigate(asked ? '/my-plans' : '/personal/plan', { replace: true });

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
      // A plan opened from My plans, or a finished one, is in the list
      // again; a new one keeps its place on this device, so the tool
      // carries on from here.
      if (asked || status === 'completed') forget();
      else setItem((s) => ({ ...s, status, saved: true }));
      toast.show(result?.status === 'queued' ? 'Will sync' : status === 'completed' ? 'Saved' : TOOL_CLOSED);
      leave();
    } catch (error) {
      toast.error(goneElsewhere(error) ? DELETED_ELSEWHERE : friendlyError(error, SAVE_ERROR));
    } finally {
      busy.current = false;
    }
  };

  // "Save my edit" on Your plan: the plan is saved as it stands, there and
  // then, so "Saved" is true on every device and not only on this one (a
  // finished plan stays finished; one still being made is kept as a draft).
  const edited = async () => {
    const now = itemRef.current;
    // Nothing typed and nothing saved: there is nothing to keep.
    if (!hasAnswers(now.plan) && !now.saved) return;
    try {
      const status = statusOf(mine());
      const result = await save(now.plan, status);
      setItem((s) => ({ ...s, status, saved: true }));
      // B546: a summary's "Saved" leaves a to-do's toast with Undo showing (its edit's own "Added to …").
      if (result?.status === 'queued') toast.show('Will sync');
      else toast.show('Saved', { keepUndo: true });
    } catch (error) {
      toast.error(goneElsewhere(error) ? DELETED_ELSEWHERE : friendlyError(error, SAVE_ERROR));
    }
  };

  const finish = async () => {
    const now = mine();
    try {
      await save(now.plan, 'completed');
    } catch (error) {
      toast.error(goneElsewhere(error) ? DELETED_ELSEWHERE : friendlyError(error, SAVE_ERROR));
      return false;
    }
    writeCache(userId, FINISHED, { id: now.id });
    forget();
    navigate('/performance-sprint', { replace: true, state: { toast: finishMessage(now.plan) } });
    return true;
  };

  // The eye's choice saves at once (WhoSees then says "Saved").
  const share = async (shared) => {
    const now = itemRef.current;
    const plan = { ...now.plan, shared };
    setItem((s) => ({ ...s, plan: { ...s.plan, shared } }));
    touched.current = true;
    if (now.saved || hasAnswers(plan)) {
      const status = statusOf(mine());
      await save(plan, status);
      setItem((s) => ({ ...s, status, saved: true }));
    }
  };

  return (
    <div className="ui-root plan-builder-wait">
      <GetUnstuckTool
        plan={item.plan}
        onPlan={onPlan}
        name={name}
        onShare={share}
        sourceId={item.id}
        pdf={(
          <PdfDownload
            variant="text"
            label="Download my PDF"
            getDocument={async () => {
              const { getUnstuckPdf } = await import('../../lib/pdf/docs/getUnstuck');
              const plan = itemRef.current.plan;
              return getUnstuckPdf({ plan, person: name, where: nextSteps(plan).map((a) => whereLine(a, 1).line) });
            }}
          />
        )}
        onTodoGone={(id) => { setTodoDeleted(userId, id, new Date().toISOString()).catch(() => null); }}
        draftKey={stepDraftKey(userId, asked)}
        initialStep={asked && start.status === 'completed' ? 'sum' : undefined}
        onClose={close}
        onFinish={finish}
        onEdited={edited}
        actions={<SavedItemActions className="ds-guide-delete" onDeleted={deleted} />}
        actionsFirst={start.status !== 'completed'}
      />
    </div>
  );
}
