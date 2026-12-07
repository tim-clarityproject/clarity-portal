import { useContext, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { deleteSavedItemWithUndo } from '../lib/savedItemDelete';
import { savedItemsChanged } from '../lib/savedItemsChanged';
import { setTodoDeleted } from '../lib/performance/api';
import { supabase } from '../lib/supabase';
import { Button, Sheet, useToast } from './design';

// Delete, inside the opened item (Tim, 5 Nov: "no icons in list rows; edit
// and delete sit inside the item once opened"). An item opened from My
// Plans or My reviews carries its row (savedItemRef) in the address's
// state; this shows a quiet "Delete" for it. Opened any other way, it
// shows nothing.
//
// Deleting happens straight away (writing rule 14; Phase 8a follow-up,
// step 2): no "Delete this?". It goes back to the list with "Deleted" and
// Undo, and Undo puts the item back as it was, with its own id.
// `onDeleted` runs once it has gone, before leaving: a guided tool clears
// what it keeps of the item on this device there.
//
// `todoId`: the to-do the item's last step made (the Meeting planner,
// Pre-mortem and Pressure plan; NEXT.md 19:25 item 2). While it is still
// there and not done, Delete first asks whether to keep it: "Keep the
// to-do" deletes the plan alone, "Delete it too" takes the to-do as well,
// and Undo brings back whatever went.
const UNDO_PROBLEM = 'That didn’t bring it back. Check your connection and try again.';

/** The to-do while it can still be taken away (there, not deleted, not done), or null. */
async function todoStillOpen(userId, id) {
  if (!id) return null;
  try {
    const { data, error } = await supabase.from('todos').select('id, text, done_on, deleted_at').eq('id', id).eq('user_id', userId).maybeSingle();
    if (error || !data || data.deleted_at || data.done_on) return null;
    return data;
  } catch {
    return null;
  }
}

export default function SavedItemActions({ className = '', onDeleted, todoId = null }) {
  const [asking, setAsking] = useState(null); // the to-do being asked about
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useContext(AuthContext);
  const busy = useRef(false); // one delete per press
  const item = location.state?.savedItem;
  if (!item || !item.canDelete || !user) return null;

  const press = async () => {
    if (busy.current) return;
    if (todoId) {
      busy.current = true;
      const todo = await todoStillOpen(user.id, todoId);
      busy.current = false;
      if (todo) { setAsking(todo); return; }
    }
    remove();
  };

  const remove = async (withTodo = null) => {
    if (busy.current) return;
    busy.current = true;
    setAsking(null);
    try {
      const undoItem = await deleteSavedItemWithUndo(user.id, item);
      if (withTodo) await setTodoDeleted(user.id, withTodo, new Date().toISOString()).catch(() => null);
      const undo = async () => {
        const r = await undoItem();
        if (withTodo) await setTodoDeleted(user.id, withTodo, null);
        return r;
      };
      onDeleted?.();
      savedItemsChanged();
      navigate(item.from || '/welcome', { replace: true });
      toast.saved({
        message: 'Deleted',
        onUndo: async () => {
          try {
            const r = await undo();
            savedItemsChanged();
            if (r === 'queued') toast.show('Will sync');
          } catch (err) {
            console.error('[SavedItemActions] undo:', err);
            toast.error(UNDO_PROBLEM);
          }
        },
      });
    } catch (err) {
      if (err?.code === 'GONE') {
        // Deleted already, in another tab: back to the list, saying so.
        onDeleted?.();
        savedItemsChanged();
        navigate(item.from || '/welcome', { replace: true });
        toast.show('This was already deleted.');
        return;
      }
      console.error('[SavedItemActions] delete:', err);
      toast.error('That didn’t delete. Check your connection and try again.');
    } finally {
      busy.current = false;
    }
  };

  return (
    <div className={`saved-item-actions no-print ${className}`.trim()}>
      <Button variant="text" onClick={press}>Delete</Button>
      <Sheet open={Boolean(asking)} onClose={() => setAsking(null)} title="Keep the to-do it made?">
        <p className="ds-sheet-name">{asking ? `“${asking.text}” is in your to-dos.` : ''}</p>
        <div className="ds-signout-choice">
          <Button variant="outline" onClick={() => remove()}>Keep the to-do</Button>
          <Button variant="outline" onClick={() => remove(asking?.id)}>Delete it too</Button>
        </div>
      </Sheet>
    </div>
  );
}
