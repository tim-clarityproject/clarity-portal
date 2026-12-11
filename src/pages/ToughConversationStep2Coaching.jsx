import { useState, useContext, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { discardDecisionDraft } from '../lib/discardDraft';
import { clearProgress } from '../lib/saveProgress';
import { useDraft } from '../lib/drafts';
import { COACHING_QUESTIONS } from '../content/coachingQuestions';
import { copyText } from '../lib/copyText';
import FormTool from './toolFocus/FormTool';
import DiscardDialog from '../components/ui/DiscardDialog';
import { TextBox, Button, useToast, Checkbox } from '../components/design';
import CommitDay from './toolFocus/CommitDay';
import { WHEN_LABELS, WHEN_NEEDED, feedbackTitle, scriptText, scriptParts, stopAfter } from '../lib/feedback/model';
import useCommitTodo from './toolFocus/useCommitTodo';
import { newId } from '../lib/syncQueue';
import './toolFocus/draft6.css';

export default function ToughConversationStep2Coaching() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useContext(AuthContext);
  // B207 (cycle 23): the entry's id is known from the start (made here for a new one), so the commit's to-do links back
  // to it (source_id) and a reopened entry edits that same to-do; `stored` says whether the row exists yet.
  const [decisionId, setDecisionId] = useState(() => location.state?.decisionId || newId());
  const [stored, setStored] = useState(Boolean(location.state?.decisionId));

  // Stage D, Draft 11: the questions (3 of 4), then "When and where will you
  // have the conversation?" (4 of 4), the commit question: it can't be skipped.
  // Each screen is its own entry in the browser's history (B209, cycle 24), so the browser's Back from "When and where"
  // comes back to the questions, never past them: the screen lives in the entry's state.
  const screen = location.state?.screen === 'when' ? 'when' : 'questions';
  const toWhen = () => navigate(`${location.pathname}${location.search}`, { state: { ...(location.state || {}), screen: 'when', stepPushed: true } });
  const toQuestions = () => {
    if (location.state?.stepPushed) navigate(-1);
    else navigate(`${location.pathname}${location.search}`, { replace: true, state: { ...(location.state || {}), screen: 'questions' } });
  };
  const [whenWhere, setWhenWhere] = useState(location.state?.whenWhere || '');
  // The day picked and its time if it has one (B100, cycle 5: "When and where" was one typed box).
  const [whenOn, setWhenOn] = useState(location.state?.whenOn || '');
  const [whenTime, setWhenTime] = useState(location.state?.whenTime || '');
  const [askedWhen, setAskedWhen] = useState(false);
  const success = location.state?.success || '';
  const [observation, setObservation] = useState(location.state?.observation || '');
  const [impact, setImpact] = useState(location.state?.impact || '');
  const [need, setNeed] = useState(location.state?.need || '');
  const [selectedQuestions, setSelectedQuestions] = useState(location.state?.selectedQuestions || []);
  const [customQuestion, setCustomQuestion] = useState(location.state?.customQuestion || '');
  const [currentTitle, setCurrentTitle] = useState(location.state?.problemTitle || '');
  const [editingField, setEditingField] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [copied, setCopied] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [discardOpen, setDiscardOpen] = useState(false);
  const toast = useToast();
  // The commit's to-do (B207, cycle 23): the shared commit hook, as every tool's commit (the Meeting planner's, B185's
  // Team check); its kept to-do rides in form_data.todo. A ref too, so Finish saves the id the hook has just kept.
  const [todo, setTodo] = useState(location.state?.todo || null);
  const todoRef = useRef(todo);
  const commit = useCommitTodo({
    tool: 'feedback',
    answers: { observation, whenOn, whenTime: whenOn ? whenTime : '', todo },
    set: (patch) => { if ('todo' in patch) { todoRef.current = patch.todo; setTodo(patch.todo); } },
    decisionId,
  });

  // Typing survives a refresh or a closed tab (Tim, 26 Oct). Nothing is
  // loaded from the server here (the words arrive from step 1), so the
  // draft is ready at once. Back hands the words to step 1 and clears
  // this draft, so returning never brings older words over newer ones.
  const { clear: clearDraft } = useDraft({
    userId: user?.id,
    name: `tough-conversation-2:${location.state?.decisionId || 'new'}`,
    value: { observation, impact, need, selectedQuestions, customQuestion, whenWhere, whenOn, whenTime, editingField, editValue },
    ready: true,
    onRestore: (v) => {
      setWhenWhere(v.whenWhere || '');
      setWhenOn(v.whenOn || '');
      setWhenTime(v.whenTime || '');
      setObservation(v.observation || '');
      setImpact(v.impact || '');
      setNeed(v.need || '');
      setSelectedQuestions(Array.isArray(v.selectedQuestions) ? v.selectedQuestions : []);
      setCustomQuestion(v.customQuestion || '');
      setEditingField(v.editingField || null);
      setEditValue(v.editValue || '');
    },
  });

  // The script's three slots as the model reads them (B208, cycle 24: an ordinary first word lower-cased, never a name).
  const { observation: displayObservation, impact: displayImpact, need: displayNeed } = scriptParts({ observation, impact, need });

  const startEdit = (field) => {
    setEditingField(field);
    if (field === 'observation') setEditValue(observation);
    if (field === 'impact') setEditValue(impact);
    if (field === 'need') setEditValue(need);
  };

  const saveEdit = () => {
    if (editingField === 'observation') setObservation(editValue);
    if (editingField === 'impact') setImpact(editValue);
    if (editingField === 'need') setNeed(editValue);
    setEditingField(null);
    setEditValue('');
  };

  const copyScriptToClipboard = async () => {
    // Only what was typed, never a blank or "Not answered" in the words (B101, cycle 5).
    const script = scriptText({ observation, impact, need });
    if (!script) { toast.error('Type what you’ve noticed first, then copy your script.'); return; }
    // The Portal's one copy (follow-up 10, item 4): "Copied" only when it worked, a line saying so when it didn't.
    if (!(await copyText(script))) { toast.error('Couldn’t copy. Select the script and copy it.'); return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const toggleQuestion = (index) => {
    setSelectedQuestions((prev) => (
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]
    ));
  };

  // Named from the answers, as the other tools are (B134, cycle 6: no "Name this decision" panel); a name it already
  // has stays.
  const suggestedName = currentTitle || feedbackTitle({ observation });

  const persist = async (draft, name) => {
    const payload = {
      form_data: { success, observation, impact, need, selectedQuestions, customQuestion, whenOn, whenTime: whenOn ? whenTime : '', whenWhere, ...(todoRef.current ? { todo: todoRef.current } : {}) },
      title: name,
      draft,
      status: draft ? 'draft' : 'completed',
      updated_at: new Date().toISOString(),
    };
    if (stored) {
      const { data, error } = await supabase
        .from('decisions')
        .update(payload)
        .eq('id', decisionId)
        .eq('user_id', user.id)
        .select();
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('Could not find this entry to update.');
      return decisionId;
    }
    const { data, error } = await supabase
      .from('decisions')
      .insert({ id: decisionId, user_id: user.id, tool_type: 'tough-conversation', ...payload })
      .select();
    if (error) throw error;
    if (!data || data.length === 0) throw new Error('Save did not return an entry.');
    setStored(true);
    return data[0].id;
  };

  const save = async (mode, { quiet = false } = {}) => {
    const name = suggestedName;
    if (!user || isSaving) return;
    setSaveError('');
    setIsSaving(true);
    try {
      const savedId = await persist(mode === 'draft', name);
      setCurrentTitle(name);
      if (mode === 'draft') {
        setDecisionId(savedId);
        clearProgress();
        clearDraft();
        toast.show('Draft saved.');
        navigate('/my-plans');
      } else {
        clearProgress();
        clearDraft();
        navigate('/give-difficult-feedback/summary', { state: quiet ? { decisionId: savedId } : { decisionId: savedId, toast: 'Saved.' } });
      }
    } catch (error) {
      console.error('[ToughConversationStep2Coaching] save failed:', error);
      setSaveError('That didn’t save. Check your connection and try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleBack = () => {
    clearDraft();
    navigate('/give-difficult-feedback', {
      state: { decisionId: stored ? decisionId : null, success, observation, impact, need, selectedQuestions, customQuestion, whenOn, whenTime, whenWhere, todo: todoRef.current, problemTitle: currentTitle, screen: 'script' },
    });
  };

  // Deletes the saved row only if it is still a draft - a completed
  // decision is never deleted by walking away from it. The condition
  // lives in the query (see discardDraft.js), which is what makes this
  // safe on the steps that never fetch the row and so cannot tell a
  // draft from a completed one in page code (patch D1).
  const handleDiscard = async () => {
    setDiscardOpen(false);
    if (stored) {
      try {
        await discardDecisionDraft(user.id, decisionId);
      } catch (error) {
        console.error('[ToughConversationStep2Coaching] draft delete on discard failed:', error);
      }
    }
    clearDraft();
    navigate('/my-plans', { state: { toast: 'Discarded.' } });
  };

  const whenMissing = !whenOn;
  const dialogs = (
    <>
      <DiscardDialog
        isOpen={discardOpen}
        title="Discard this entry?"
        message="Anything you have not saved will be lost."
        onKeep={() => setDiscardOpen(false)}
        onDiscard={handleDiscard}
      />
    </>
  );

  if (screen === 'when') {
    return (
      <div className="ui-root">
        <FormTool
          name="Give difficult feedback"
          step={4}
          steps={4}
          question="When and where will you have the conversation?"
          onNext={async () => {
            if (whenMissing) { setAskedWhen(true); return; }
            if (isSaving) return;
            // B272 everywhere: with several Strategies the to-do waits for the person's own pick.
            if (commit.check()) return;
            const did = await commit.onNext();
            // B333: a to-do just made says "Added to this week" with its Undo; "Saved." would cover it.
            save('finish', { quiet: Boolean(did?.added) });
          }}
          nextLabel="Finish"
          need={askedWhen && whenMissing ? WHEN_NEEDED : null}
          onBack={toQuestions}
          saveError={saveError}
          onSaveDraft={() => { if (!isSaving) save('draft'); }}
          onDiscard={() => setDiscardOpen(true)}
          closeTo="/interpersonal"
        >
          <div className="d6-when">
            {/* The one commit-day control (cycle 29, C28-COMMIT-DAY): Today, Tomorrow, Next Monday, Another day, then Time. */}
            <CommitDay label={WHEN_LABELS.day} date={whenOn} onDate={(d) => { setWhenOn(d); setAskedWhen(false); }} time={whenTime} onTime={setWhenTime} timeLabel={WHEN_LABELS.time} />
            <TextBox id="tc-when" label={WHEN_LABELS.where} lines="one" maxLength={200} value={whenWhere} onChange={setWhenWhere} />
            {commit.tick}
          </div>
        </FormTool>
        {dialogs}
      </div>
    );
  }

  return (
    <div className="ui-root">
      <FormTool
        name="Give difficult feedback"
        step={3}
        steps={4}
        question="Which questions will you ask?"
        onNext={toWhen}
        onBack={handleBack}
        saveError={saveError}
        onSaveDraft={() => { if (!isSaving) save('draft'); }}
        onDiscard={() => setDiscardOpen(true)}
        closeTo="/interpersonal"
      >
        <div className="tc-script">
          <div className="tc-script-head">
            <span className="ds-label">Your conversation script</span>
            <Button variant="outline" onClick={copyScriptToClipboard}>
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>

          {editingField && (
            <div className="tc-edit-row">
              <TextBox
                lines="many"
                autoFocus
                ariaLabel="Edit your script"
                placeholder="Type here"
                value={editValue}
                onChange={setEditValue}
              />
              <div className="tc-edit-actions">
                <Button variant="outline" onClick={saveEdit}>Save</Button>
                <Button variant="text" onClick={() => setEditingField(null)}>Cancel</Button>
              </div>
            </div>
          )}

          <p className="tc-script-sent">
            I’ve noticed{' '}
            <span
              className={`tc-editable${displayObservation ? '' : ' tc-blank'}`}
              role="button"
              tabIndex={0}
              onClick={() => startEdit('observation')}
              onKeyDown={(e) => { if (e.key === 'Enter') startEdit('observation'); }}
            >
              {displayObservation || '_______________'}
            </span>
            {stopAfter(displayObservation)} The impact of that is{' '}
            <span
              className={`tc-editable${displayImpact ? '' : ' tc-blank'}`}
              role="button"
              tabIndex={0}
              onClick={() => startEdit('impact')}
              onKeyDown={(e) => { if (e.key === 'Enter') startEdit('impact'); }}
            >
              {displayImpact || '_______________'}
            </span>
            {stopAfter(displayImpact)} So, what I need from you is{' '}
            <span
              className={`tc-editable${displayNeed ? '' : ' tc-blank'}`}
              role="button"
              tabIndex={0}
              onClick={() => startEdit('need')}
              onKeyDown={(e) => { if (e.key === 'Enter') startEdit('need'); }}
            >
              {displayNeed || '_______________'}
            </span>
            {stopAfter(displayNeed)}
          </p>
        </div>


        <div className="tc-ck-head">
          <span className="ds-label">Coaching questions</span>
          <span className="tc-ck-count">{selectedQuestions.length} chosen</span>
        </div>

        <div className="tc-ck-list" role="group" aria-label="Coaching questions">
          {COACHING_QUESTIONS.map((question, index) => {
            const checked = selectedQuestions.includes(index);
            return (
              <Checkbox key={index} checked={checked} onChange={() => toggleQuestion(index)}>
                {question}
              </Checkbox>
            );
          })}
        </div>

        <div className="plan-field">
          <TextBox
            id="tc-custom-question"
            label="Add your own question"
            lines="many"
            placeholder="Type here"
            value={customQuestion}
            onChange={setCustomQuestion}
          />
        </div>
      </FormTool>
      {dialogs}
    </div>
  );
}
