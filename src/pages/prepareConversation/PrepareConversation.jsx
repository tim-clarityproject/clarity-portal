import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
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
import {
  TOOL_NAME,
  TOOL_TYPE,
  emptyPrep as emptyPlan,
  hasPrep as hasAnswers,
  prepFrom as planFrom,
  prepTitle as planTitle,
  prepForm as savedForm,
  tidyPrep as tidyPlan,
} from '../../lib/prepareConversation/model';
import { PREP_LINES } from '../../content/pageLines/client';
import PrepareConversationTool from './PrepareConversationTool';
import '../performance/performance.css';
import { TOOL_CLOSED } from '../../content/pageLines/client';
import { commitCloseToast } from '../../lib/draft6Tools/commitTodo';
import { localToday } from '../../lib/performance/rows';
import { dayKeyWords } from '../../lib/time/words';

// Prepare for a difficult conversation, signed in (the Friday pack, part 4; Draft 6): the guided tool at
// /prepare-for-a-difficult-conversation, built as Get unstuck's page is (GetUnstuck.jsx):
// - typing kept on the device as a draft (drafts.js: "Draft restored"), with the step the tool was left on;
// - one row in `decisions` (tool_type 'difficult-conversation', 035), through the offline queue: a draft when the tool
//   is closed part-way, finished by "Save my plan"; the row's id is made on the device, so every save writes it.
// A saved plan opens on its summary from My plans (its row in the page's state) or ?id=…; Home's "How did it go?"
// opens it there too, the day after the conversation.

const SAVE_ERROR = 'That didn’t save. Check your connection and try again.';
const LOAD_ERROR = 'Your plan didn’t load. Check your connection and try again.';
// The plan has gone (deleted, here or in another tab): never blamed on the connection.
const GONE = 'This plan isn’t here any more. It may have been deleted.';
const DELETED_ELSEWHERE = 'This plan was deleted in another tab, so it wasn’t saved.';
const COLS = 'id, title, form_data, status, draft, created_at, updated_at';
const isId = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const draftName = (asked) => `prepare-conversation:${asked || 'new'}`;
// The plan last finished on this device ({ id }), so another tab still
// holding it as unfinished never saves it back as a draft.
const FINISHED = 'prepare-conversation-finished';
const stepDraftKey = (userId, asked) => `prepare-conversation-${userId}-${asked || 'new'}`;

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

export default function PrepareConversation() {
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
        writeCache(userId, `prepare-conversation:${asked}`, data[0]);
        const fresh = fromRow(data[0]);
        // Handed over as a draft: only a plan finished since replaces it.
        if (handedDraft && fresh.status !== 'completed') return;
        setState({ item: fresh, error: null });
      })
      .catch((error) => {
        if (!live || handedDraft) return;
        const cached = isNetworkError(error) ? readCache(userId, `prepare-conversation:${asked}`) : null;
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
        <PageOpening title={TOOL_NAME} line={PREP_LINES.page} />
        {children}
      </div>
    </div>
  );
}

function Flow({ userId, user, asked, start }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [item, setItem] = useState(start);
  // B333 widened: the commit's to-do when the plan opened, so Save my plan says where a to-do made on this visit went.
  const [startTodo] = useState(() => start?.plan?.todo?.id || null);
  const itemRef = useRef(item);
  // The plan as it now stands, for the saves (kept in step after each draw).
  useLayoutEffect(() => { itemRef.current = item; });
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
  const leave = () => navigate(asked ? '/my-plans' : '/interpersonal', { replace: true });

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
    // Finished in another tab, and nothing typed in this one: it's saved already, as one plan (the break-it tester:
    // a second tab's Save my plan made a second, identical plan).
    if (finishedElsewhere(itemRef.current) && !touched.current) {
      forget();
      navigate(asked ? '/my-plans' : '/interpersonal', { replace: true, state: { toast: 'Saved' } });
      return true;
    }
    const now = mine();
    try {
      await save(now.plan, 'completed');
    } catch (error) {
      toast.error(goneElsewhere(error) ? DELETED_ELSEWHERE : friendlyError(error, SAVE_ERROR));
      return false;
    }
    writeCache(userId, FINISHED, { id: now.id });
    forget();
    // B333 widened (NEXT.md 10 Dec 15:22 point 7): "Added to Fri 11 Dec." when this visit's commit made a to-do.
    const today = localToday();
    const added = commitCloseToast(now.plan?.todo, { startId: startTodo, today, dayWords: (k) => dayKeyWords(k, { year: true, today }) });
    navigate(asked ? '/my-plans' : '/interpersonal', { replace: true, state: { toast: added || 'Saved' } });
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
      <PrepareConversationTool
        plan={item.plan}
        onPlan={onPlan}
        onShare={share}
        sourceId={item.id}
        pdf={(
          <PdfDownload
            variant="text"
            label="Download my PDF"
            getDocument={async () => {
              const { prepareConversationPdf } = await import('../../lib/pdf/docs/prepareConversation');
              return prepareConversationPdf({ plan: itemRef.current.plan, person: name });
            }}
          />
        )}
        draftKey={stepDraftKey(userId, asked)}
        initialStep={asked && start.status === 'completed' ? 'sum' : undefined}
        onClose={close}
        onFinish={finish}
        onEdited={edited}
        actions={<SavedItemActions className="ds-guide-delete" onDeleted={deleted} />}
      />
    </div>
  );
}
