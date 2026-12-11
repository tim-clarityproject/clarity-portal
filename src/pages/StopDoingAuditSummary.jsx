import './toolFocus/formTool.css';
import { useContext, useEffect, useState } from 'react';
import { B3_LINES } from '../content/pageLines/client';
import { useNavigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import DesignHeader from '../components/DesignHeader';
import { BackLink } from '../components/ui/DiscardLink';
import { deleteSavedItemWithUndo } from '../lib/savedItemDelete';
import { savedItemsChanged } from '../lib/savedItemsChanged';
import { activityHoursWords, timeAuditLabel } from '../lib/timeAuditWords';
import { Loading, PageOpening, Button, useToast } from '../components/design';
import { whenLine } from '../lib/feedback/model';
import { cleanTodo } from '../lib/draft6Tools/commitTodo';
import { NONE_OF_THESE, ownDayLine } from '../lib/performance/commitQuestions';
import { dayKeyWords, getAppDay } from '../lib/time';
import { clockText } from '../components/design/clockTimes';

// Where the commit's to-do went (B133), after the day: "It’s in your to-dos." or "It’s in your backlog.".
function auditTodoLine(kept) {
  const t = cleanTodo(kept);
  if (!t?.id || t.add === false) return '';
  return t.week == null ? ' It’s in your backlog.' : ' It’s in your to-dos.';
}

// A to-do with no Strategy is on its own day's list (134), said once with its day and time (B378 follow-on (b), NEXT.md
// 10 Dec 02:22 answer 6b): "It’s on your list for Sat 12 Dec at 09:30.", never "It’s in your backlog.".
function auditOwnDayLine(kept, when) {
  const t = cleanTodo(kept);
  if (!t?.id || t.add === false || (t.strategyId && t.strategyId !== NONE_OF_THESE) || !when?.date) return '';
  return ownDayLine(when.date, (k) => dayKeyWords(k, { year: true, today: getAppDay() }), clockText(when.time));
}

export default function StopDoingAuditSummary() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useContext(AuthContext);
  const decisionId = location.state?.decisionId;

  const [audit, setAudit] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const toast = useToast();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!decisionId || !user) {
        setIsLoading(false);
        return;
      }
      try {
        const { data, error } = await supabase
          .from('decisions')
          .select('*')
          .eq('id', decisionId)
          .eq('user_id', user.id)
          .single();
        if (error) throw error;
        if (!cancelled) setAudit(data);
      } catch (error) {
        console.error('[StopDoingAuditSummary] load failed:', error);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decisionId, user?.id]);

  useEffect(() => {
    if (location.state?.toast) {
      toast.show(location.state.toast, { keepUndo: true });
      navigate(location.pathname, { replace: true, state: { decisionId } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Deleted straight away, with "Deleted" and Undo (writing rule 14; Phase
  // 8a follow-up, step 2): no "Delete this audit?".
  const handleDelete = async () => {
    try {
      const undo = await deleteSavedItemWithUndo(user.id, { dbId: audit.id, source: 'decision' });
      savedItemsChanged();
      navigate('/my-plans');
      toast.saved({
        message: 'Deleted',
        onUndo: async () => {
          try {
            const r = await undo();
            savedItemsChanged();
            if (r === 'queued') toast.show('Will sync');
          } catch (error) {
            console.error('[StopDoingAuditSummary] undo failed:', error);
            toast.error('That didn’t bring it back. Check your connection and try again.');
          }
        },
      });
    } catch (error) {
      console.error('[StopDoingAuditSummary] delete failed:', error);
      toast.error('That didn’t delete. Check your connection and try again.');
    }
  };

  if (isLoading) {
    return (
      <div className="ui-root">
        <DesignHeader />
        <div className="plan-page"><Loading label="Loading your audit" className="ds-loading--page" /></div>
      </div>
    );
  }

  if (!audit) {
    return (
      <div className="ui-root">
        <DesignHeader />
        <div className="plan-page">
          <div className="plan-back-row"><BackLink onClick={() => navigate('/my-plans')} label="Back to My plans" /></div>
          <p className="ui-subtitle">Audit not found.</p>
        </div>
      </div>
    );
  }

  const data = audit.form_data || {};
  const items = data.items || [];
  // Back-compat: old rows stored firstAction as the activity text.
  const firstActionItem = items.find((item) => item.id === data.firstAction) || items.find((item) => item.activity === data.firstAction);

  return (
    <div className="ui-root">
      <DesignHeader />

      <div className="plan-page">
        <div className="plan-back-row"><BackLink onClick={() => navigate('/my-plans')} label="Back to My plans" /></div>

        <div className="plan-summary-head">
          <PageOpening label={timeAuditLabel(items)}title={audit.title} line={B3_LINES.timeAuditSummary} />
        </div>

        <div className="plan-sum">
          <div className="plan-sum-row">
            <p className="plan-sum-label">Time-sink activities</p>
            <div className="plan-sum-value">
              {items.map((item, index) => (
                <p key={item.id || index}>{item.activity} · {item.action || 'No action chosen'} · {activityHoursWords(item.timePerWeek)}</p>
              ))}
            </div>
          </div>

          {firstActionItem && (
            <div className="plan-sum-row">
              <p className="plan-sum-label">Taking action first</p>
              <p className="plan-sum-value">{firstActionItem.activity} ({firstActionItem.action || 'No action chosen'})</p>
            </div>
          )}

          {data.actionHow && (
            <div className="plan-sum-row">
              <p className="plan-sum-label">How specifically</p>
              <p className="plan-sum-value">{data.actionHow}</p>
            </div>
          )}

          {/* The commit (B133): the day, and where its to-do went. */}
          {data.when?.date && (
            <div className="plan-sum-row" data-field="ta-when">
              <p className="plan-sum-label">When</p>
              <p className="plan-sum-value">{auditOwnDayLine(data.commitTodo, data.when) || `${whenLine({ whenOn: data.when.date, whenTime: data.when.time })}.${auditTodoLine(data.commitTodo)}`}</p>
            </div>
          )}
          {data.timeUse && (
            <div className="plan-sum-row">
              <p className="plan-sum-label">What you will do with the time instead</p>
              <p className="plan-sum-value">{data.timeUse}</p>
            </div>
          )}
        </div>

        <div className="plan-actions">
          <Button type="button" variant="outline" onClick={() => navigate('/time-audit', { state: { decisionId: audit.id } })}>
            Edit audit
          </Button>
          <Button type="button" variant="outline" onClick={handleDelete}>
            Delete audit
          </Button>
        </div>
      </div>
    </div>
  );
}
