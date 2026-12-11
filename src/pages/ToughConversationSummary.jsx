import { copyText } from '../lib/copyText';
import './toolFocus/formTool.css';
import { useState, useContext, useEffect } from 'react';
import { B3_LINES } from '../content/pageLines/client';
import { useNavigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { getLocalDateKey, parseDbTimestamp } from '../lib/dateFormatter';
import { dayKeyWords, todayIn } from '../lib/time/index.js';
import { scriptText, whenLine } from '../lib/feedback/model';
import { COACHING_QUESTIONS } from '../content/coachingQuestions';
import DesignHeader from '../components/DesignHeader';
import { BackLink } from '../components/ui/DiscardLink';
import { Loading, PageOpening, Button, useToast } from '../components/design';
import SavedItemActions from '../components/SavedItemActions';

export default function ToughConversationSummary() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useContext(AuthContext);
  const [conversation, setConversation] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const decisionId = location.state?.decisionId;
  const toast = useToast();

  useEffect(() => {
    if (decisionId && user) {
      loadConversation();
    } else {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decisionId, user?.id]);

  useEffect(() => {
    if (location.state?.toast) {
      toast.show(location.state.toast, { keepUndo: true });
      navigate(location.pathname, { replace: true, state: { decisionId } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadConversation = async () => {
    try {
      const { data, error } = await supabase
        .from('decisions')
        .select('*')
        .eq('id', decisionId)
        .eq('user_id', user.id)
        .single();
      if (error) throw error;
      if (data) setConversation(data);
    } catch (error) {
      console.error('[ToughConversationSummary] load failed:', error);
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="ui-root">
        <DesignHeader />
        <div className="plan-page"><Loading label="Loading your conversation script" className="ds-loading--page" /></div>
      </div>
    );
  }

  if (!conversation) {
    return (
      <div className="ui-root">
        <DesignHeader />
        <div className="plan-page"><p className="ui-subtitle">Decision not found.</p></div>
      </div>
    );
  }

  const data = conversation.form_data || {};
  const chosenQuestions = (data.selectedQuestions || []).map((i) => COACHING_QUESTIONS[i]).filter(Boolean);
  // Only what was typed goes into the script, never "Not answered" (B101, cycle 5), and the day reads without this
  // year's year ("Tue 8 Dec"; rule: a date this year has no year).
  const script = scriptText(data);
  const today = todayIn();
  const when = whenLine(data, today);
  const madeOn = conversation.created_at ? dayKeyWords(getLocalDateKey(parseDbTimestamp(conversation.created_at)), { year: true, today }) : '';

  const copyScript = async () => {
    if (!script) { toast.error('There’s no script to copy yet. Edit it to write one.'); return; }
    // The Portal's one copy (follow-up 10, item 4): "Copied" only when it worked, a line saying so when it didn't.
    if (!(await copyText(script))) { toast.error('Couldn’t copy. Select the script and copy it.'); return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="ui-root">
      <DesignHeader />

      <div className="plan-page">
        <div className="plan-back-row">
          <BackLink onClick={() => navigate('/my-plans')} label="Back to My plans" />
        </div>

        <div className="plan-summary-head">
          <PageOpening label={madeOn ? `Give difficult feedback, ${madeOn}` : 'Give difficult feedback'} title={conversation.title || 'Give difficult feedback'} line={B3_LINES.feedbackSummary} />
        </div>

        {/* With no script there's no band at all (C6-8, cycle 6: an empty band and a Copy script with nothing to copy). */}
        {script && (
          <div className="tc-script tc-script--sum" data-field="tc-script">
            <p className="tc-script-sent"><span className="tc-filled">{script}</span></p>
          </div>
        )}

        <div className="plan-sum">
          {/* Stage D, Draft 11: the first question and the commit, where they were answered (older ones have neither). */}
          {data.success && (
            <div className="plan-sum-row">
              <p className="plan-sum-label">What success looks like</p>
              <p className="plan-sum-value">{data.success}</p>
            </div>
          )}
          {when && (
            <div className="plan-sum-row">
              <p className="plan-sum-label">When and where</p>
              <p className="plan-sum-value">{when}</p>
            </div>
          )}
          <div className="plan-sum-row">
            <p className="plan-sum-label">Coaching questions</p>
            {/* B366 (cycle 30): the list's indent only for a list, so "No coaching questions chosen." starts on the column's edge. */}
            <div className={`plan-sum-value${chosenQuestions.length > 0 ? ' plan-sum-value--list' : ''}`}>
              {chosenQuestions.length > 0 ? (
                <ul style={{ margin: 0, padding: 0, listStylePosition: 'inside' }}>
                  {chosenQuestions.map((q, i) => <li key={i}>{q}</li>)}
                </ul>
              ) : (
                <span className="plan-none">No coaching questions chosen.</span>
              )}
            </div>
          </div>

          {data.customQuestion && (
            <div className="plan-sum-row">
              <p className="plan-sum-label">Your own question</p>
              <p className="plan-sum-value">{data.customQuestion}</p>
            </div>
          )}
        </div>

        <div className="plan-actions">
          {script && (
            <Button variant="primary" onClick={copyScript}>
              {copied ? 'Copied' : 'Copy script'}
            </Button>
          )}
          {/* With no script, Edit is the one main button: writing the script is what's left to do (C6-8). */}
          <Button
            variant={script ? 'outline' : 'primary'}
            onClick={() => navigate('/give-difficult-feedback', { state: { decisionId: conversation.id, ...data, problemTitle: conversation.title } })}
          >
            Edit
          </Button>
        </div>
        <SavedItemActions />
      </div>
    </div>
  );
}
