import { useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { formatPlainDayLabel } from '../lib/dateFormatter';
import { getAppDay } from '../lib/time/appDay.js';
import {
  PROMPTS, MAX_CHARS, textBlock, addPrompt, removeBlock, textOf, wordCount,
  loadJournalByDate, saveJournal,
} from '../lib/dailyJournal';
import { discardJournalDraft } from '../lib/discardDraft';
import { useDraft } from '../lib/drafts';
import { isNetworkError, isOnline } from '../lib/connection';
import { saveOrQueue, useQueuedSave } from '../lib/syncQueue';
import { readCache, writeCache } from '../lib/pageCache';
import { JOURNAL_CHANGED, JOURNAL_CHECK_MS, journalChannelName, newerElsewhere, savedAt } from '../lib/journalTabs';
import FormTool from './toolFocus/FormTool';
import { JOURNAL_QUESTION, TOOL_CLOSED } from '../content/pageLines/client';

// × with no connection: the edit waits in the offline queue, so it isn't "Saved." yet (Q4).
const CLOSED_WILL_SYNC = 'Kept on this device. It saves when you’re back online.';
// How long after the typing stops the journal saves itself (Draft 6: "Saves as you type").
const AUTOSAVE_MS = 1500;
import DiscardDialog from '../components/ui/DiscardDialog';
import {
  Crosshair, ErrorMessage, Loading, WhoSees, SaveStatus, TextBox, useToast,
} from '../components/design';

// Past the limit nothing saves: said at once under the writing, in the words Done says (the Stage D break-it tester:
// "Saved" vanished with no word why).
const JOURNAL_TOO_LONG = `Keep your writing under ${MAX_CHARS.toLocaleString('en-GB')} characters.`;

// The Journal runs in focus mode like every other tool (Polish 1, Tim's walk of Stage B, items 1 to 4): FormTool's
// ToolFrame gives × ("Close and save my place"), the day as the small grey label (no year for a day this year,
// writing rule 28), the question, Done at the foot and Discard as a quiet link under it; it saves as you type (Draft 6).
// The menu, My Mission and Breathe step aside. The prompts wait behind a quiet "Need a prompt?" link and show only
// when asked; the writing boxes sit in one column with the shared gap, the last one a tall page to write on.
const JOURNAL_CSS = `
.ui-root .jrn-ask { margin-top: var(--space-3); }
/* A quiet underlined link, as Discard under the foot (formTool.css .ft-link). */
.ui-root .jrn-ask .jrn-ask-link {
  color: var(--text-2);
  text-decoration: underline;
  text-decoration-thickness: var(--line-w);
  text-underline-offset: var(--space-1);
}
/* The prompts are the reference's answer boxes (UI tester F13): 16px words in the text colour, 40px high on a laptop,
   each sized to its words (a whole question never wraps inside its box); one per line at 52px on a phone (blocks.css). */
.ui-root .jrn-prompts.ds-choices {
  display: flex;
  flex-wrap: wrap;
  margin: var(--space-2) 0 0;
}
.ui-root .jrn-prompts.ds-choices .ds-answer.ds-answer--box {
  flex: 0 0 auto;
  width: auto;
  padding: 0 var(--space-3) !important;
}
@media (max-width: 600px) {
  .ui-root .jrn-prompts.ds-choices { flex-direction: column; align-items: stretch; }
  .ui-root .jrn-prompts.ds-choices .ds-answer.ds-answer--box { width: 100%; }
}
.ui-root .jrn-unknown {
  margin: 0 0 var(--space-3);
  font-size: var(--fs-note);
  line-height: var(--lh-text);
  color: var(--text-2);
}
.ui-root .jrn-paper-wrap {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-top: 0;
  padding-bottom: 0;
  border-top: 0;
  border-bottom: 0;
}
.ui-root .jrn-meta { display: flex; gap: var(--space-3); margin-top: var(--space-2); font-size: var(--fs-meta); color: var(--text-2); }
.ui-root .jrn-box--last .ds-grow > .ds-text,
.ui-root .jrn-box--last .ds-grow::after {
  min-height: 480px;
}
`;

export default function DailyJournal() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useContext(AuthContext);
  // Frozen at mount, not recomputed every render - writing past
  // midnight keeps the day the page was opened on (spec edge case).
  const [dateKey] = useState(() => location.state?.date || getAppDay());
  const dateObj = useMemo(() => new Date(`${dateKey}T00:00:00`), [dateKey]);
  // The old same-tab draft (sessionStorage), removed once the device
  // draft below has taken over.
  const legacyDraftKey = `clarity-journal-draft-${dateKey}`;

  const [existingId, setExistingId] = useState(null);
  // 'draft' | 'final' | null (nothing saved for this day yet). Needed
  // so Discard can tell a saved draft (delete it) from a finished
  // journal (never delete it) - patch D1.
  const [existingStatus, setExistingStatus] = useState(null);
  const [blocks, setBlocks] = useState([textBlock('')]);
  const [saveStatus, setSaveStatus] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [promptsOpen, setPromptsOpen] = useState(false);
  const promptsId = useId();
  const [syncState, markQueued] = useQueuedSave();
  // Whether what is saved for this day is known (from the server or the
  // device's copy). If not, saving now could replace writing already
  // there, so the save waits until the day has loaded.
  const [serverKnown, setServerKnown] = useState(false);
  const savingRef = useRef(false);
  const toast = useToast();
  const lastInputRef = useRef(null);
  // What the database holds for the day, so × knows whether a saved journal was edited.
  const savedTextRef = useRef(null);
  // When the last row this page showed or saved was saved, to tell a newer save from elsewhere (Stage E, decision 14).
  const knownAtRef = useRef(0);
  const [changedElsewhere, setChangedElsewhere] = useState(false);
  const focusLastRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const show = (row) => {
        savedTextRef.current = textOf(row.body || []);
        knownAtRef.current = savedAt(row);
        setExistingId(row.id);
        setExistingStatus(row.status === 'draft' ? 'draft' : 'final');
        setBlocks(row.body?.length ? row.body : [textBlock('')]);
        setSaveStatus(row.status === 'draft' ? 'Draft saved' : 'Saved');
      };
      try {
        const row = await loadJournalByDate(user.id, dateKey);
        if (cancelled) return;
        // A copy on the device, so the day opens offline too.
        writeCache(user.id, `journal:${dateKey}`, row || null);
        setServerKnown(true);
        if (row) show(row);
      } catch (error) {
        console.error('[DailyJournal] load failed:', error);
        if (cancelled) return;
        // Offline: show the copy from the last visit, if there is one.
        const cached = readCache(user.id, `journal:${dateKey}`);
        if (cached) {
          setServerKnown(true);
          if (cached.v) show(cached.v);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, dateKey]);

  // Typing survives a refresh or a closed tab (Tim, 26 Oct): kept on the
  // device and put back quietly, with "Draft restored".
  const { clear: clearDraft } = useDraft({
    userId: user?.id,
    name: `journal:${dateKey}`,
    value: blocks,
    ready: !isLoading,
    onRestore: (v) => {
      if (Array.isArray(v) && v.length) {
        setBlocks(v);
        setSaveStatus('');
      }
    },
  });

  useEffect(() => {
    try { sessionStorage.removeItem(legacyDraftKey); } catch { /* ignore */ }
  }, [legacyDraftKey]);

  // A save that waited on the device has reached the server: the draft
  // can go. (A refused one keeps it, so the writing comes back.)
  useEffect(() => {
    if (syncState === 'saved') clearDraft();
  }, [syncState, clearDraft]);

  useEffect(() => {
    if (focusLastRef.current) {
      focusLastRef.current = false;
      lastInputRef.current?.focus();
    }
  }, [blocks]);

  const words = wordCount(blocks);
  const tooLong = textOf(blocks).length > MAX_CHARS;

  const changeBlock = (index, value) => {
    setChangedElsewhere(false);
    const updated = [...blocks];
    updated[index] = { ...updated[index], v: value };
    setBlocks(updated);
    setSaveStatus('');
  };

  const handlePrompt = (question) => {
    setBlocks(addPrompt(blocks, question));
    setSaveStatus('');
    focusLastRef.current = true;
  };

  const handleRemoveBlock = (index) => {
    setBlocks(removeBlock(blocks, index));
    setSaveStatus('');
  };

  const persist = async (draft) => {
    const text = textOf(blocks);
    if (!text) {
      toast.error('Write something first.');
      return null;
    }
    // Past the limit the line under the writing already says so (never a second time in a toast).
    if (text.length > MAX_CHARS) return null;
    const status = draft ? 'draft' : 'final';
    if (!serverKnown) {
      toast.error('This day hasn’t loaded, so saving now could replace what’s already there. Your writing is kept on this device; save it when you’re back online.');
      return null;
    }
    let saved;
    try {
      if (!isOnline()) throw new TypeError('Failed to fetch: offline');
      saved = await saveJournal({ userId: user.id, journalDate: dateKey, blocks, status, existingId });
    } catch (error) {
      if (!isNetworkError(error)) throw error;
      // No connection: keep it on the device and send it when the
      // connection is back ("Will sync", then "Saved"). One journal per
      // person per day, so sending it twice can never make two.
      const queued = await saveOrQueue(user.id, {
        table: 'daily_journals',
        kind: 'upsert',
        onConflict: 'user_id,journal_date',
        values: {
          user_id: user.id,
          journal_date: dateKey,
          body: blocks,
          body_text: textOf(blocks),
          status,
          updated_at: new Date().toISOString(),
        },
      });
      // The draft stays until the server has it (cleared below).
      markQueued(queued.qid);
      writeCache(user.id, `journal:${dateKey}`, { id: existingId, body: blocks, status });
      setExistingStatus(status);
      return { queued: true };
    }
    setExistingId(saved.id);
    setExistingStatus(status);
    savedTextRef.current = textOf(blocks);
    knownAtRef.current = savedAt(saved) || Date.now();
    writeCache(user.id, `journal:${dateKey}`, saved);
    clearDraft();
    // Other tabs of this browser hear of it at once (Stage E, decision 14).
    try { channelRef.current?.postMessage({ row: saved }); } catch { /* no channel: they read it on focus */ }
    return saved;
  };

  // The latest writing wins (Stage E, decision 14): a save made in another tab or on another device after the last
  // one this page knows of replaces what it shows, with one calm line, unless this page has typing of its own not yet
  // saved, which then saves as the latest and reaches the other page the same way.
  const channelRef = useRef(null);
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;
  const takeLatest = (row) => {
    if (!row || savingRef.current) return;
    if (textOf(blocksRef.current) !== (savedTextRef.current ?? '')) return;
    if (!newerElsewhere(row, textOf(row.body || []), { at: knownAtRef.current, text: savedTextRef.current })) return;
    savedTextRef.current = textOf(row.body || []);
    knownAtRef.current = savedAt(row);
    setExistingId(row.id);
    setExistingStatus(row.status === 'draft' ? 'draft' : 'final');
    setBlocks(row.body?.length ? row.body : [textBlock('')]);
    setSaveStatus(row.status === 'draft' ? 'Draft saved' : 'Saved');
    writeCache(user.id, `journal:${dateKey}`, row);
    setChangedElsewhere(true);
  };
  const takeLatestRef = useRef(takeLatest);
  takeLatestRef.current = takeLatest;
  useEffect(() => {
    if (!user?.id || isLoading || !serverKnown) return undefined;
    let channel = null;
    try {
      channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(journalChannelName(user.id, dateKey)) : null;
    } catch { channel = null; }
    channelRef.current = channel;
    if (channel) channel.onmessage = (e) => takeLatestRef.current(e.data?.row);
    let reading = false;
    const check = async () => {
      if (reading || document.visibilityState !== 'visible' || !isOnline()) return;
      reading = true;
      try { takeLatestRef.current(await loadJournalByDate(user.id, dateKey)); } catch { /* offline: the next look */ } finally { reading = false; }
    };
    const onShow = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('focus', check);
    const timer = setInterval(check, JOURNAL_CHECK_MS);
    return () => {
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('focus', check);
      clearInterval(timer);
      channelRef.current = null;
      try { channel?.close(); } catch { /* closed */ }
    };
  }, [user?.id, dateKey, isLoading, serverKnown]);

  // Saves as you type (Draft 6, Polish 1 Stage D: "Saves as you type; private and unlinked"): a quiet save a moment
  // after the typing stops, as a draft until Done finishes it (a finished journal stays finished). Nothing is said
  // unless it goes wrong at Done or ×; SaveStatus shows Saving and Saved. A day that hasn't loaded, an empty page or
  // one past the limit waits, and the device's draft keeps the writing meanwhile.
  const autosaving = useRef(null);
  const statusRef = useRef(existingStatus);
  statusRef.current = existingStatus;
  useEffect(() => {
    if (isLoading || !serverKnown) return undefined;
    const text = textOf(blocks);
    if (!text || text.length > MAX_CHARS || savedTextRef.current === text) return undefined;
    const timer = setTimeout(() => {
      if (savingRef.current) return;
      savingRef.current = true;
      setIsSaving(true);
      autosaving.current = persist(statusRef.current !== 'final')
        .then((saved) => { if (saved && !saved.queued) setSaveStatus('Saved'); })
        .catch((error) => { console.error('[DailyJournal] autosave failed:', error); })
        .finally(() => { savingRef.current = false; setIsSaving(false); autosaving.current = null; });
    }, AUTOSAVE_MS);
    return () => clearTimeout(timer);
    // persist reads the newest blocks; only a change of writing starts a save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocks, isLoading, serverKnown]);

  // × on a journal edited since it was last saved: the edit goes to the database as Done sends it (straight there,
  // or through the offline queue), so My journals' word count and other devices see it. "Saved." is said only when
  // that is true; queued, it says it will sync (the functionality tester, Q4). A day that hasn't loaded keeps the
  // writing on the device, as every tool's × keeps it.
  const handleClose = async () => {
    if (autosaving.current) await autosaving.current;
    if (isLoading || savingRef.current) return null;
    const text = textOf(blocks);
    if (!serverKnown || !text || savedTextRef.current === text) return TOOL_CLOSED;
    savingRef.current = true;
    try {
      const saved = await persist(existingStatus !== 'final');
      if (!saved) return null;
      return saved.queued ? CLOSED_WILL_SYNC : TOOL_CLOSED;
    } catch (error) {
      console.error('[DailyJournal] save on close failed:', error);
      toast.error('That didn’t save. Check your connection and try again.');
      return null;
    } finally {
      savingRef.current = false;
    }
  };

  const handleSaveJournal = async () => {
    // A quiet save as you type may be on its way: Done waits for it, then finishes the journal.
    if (autosaving.current) await autosaving.current;
    // A double tap starts one save, not two.
    if (savingRef.current) return;
    savingRef.current = true;
    setIsSaving(true);
    try {
      const saved = await persist(false);
      // Kept on the device for now: stay here, showing "Will sync".
      if (saved && !saved.queued) navigate('/daily-journals', { state: { toast: 'Journal saved. It’s in My reviews too.' } });
    } catch (error) {
      console.error('[DailyJournal] save failed:', error);
      toast.error('That didn’t save. Check your connection and try again.');
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  // Discard throws away this day's work. It deletes the saved row only
  // when that row is a DRAFT - a finished journal is never deleted by
  // walking away from it, only its unsaved edits are lost (patch D1).
  const handleDiscard = async () => {
    setDiscardOpen(false);
    if (existingId && existingStatus === 'draft') {
      try {
        await discardJournalDraft(user.id, existingId);
      } catch (error) {
        console.error('[DailyJournal] draft delete on discard failed:', error);
      }
    }
    clearDraft();
    setBlocks([textBlock('')]);
    setExistingId(null);
    setExistingStatus(null);
    setSaveStatus('');
    navigate('/daily-journals', { state: { toast: 'Discarded.' } });
  };

  // The day as the small grey label: no year for a day this year (writing rule 28).
  const dayLabel = dateObj.getFullYear() === new Date().getFullYear()
    ? formatPlainDayLabel(dateObj)
    : `${formatPlainDayLabel(dateObj)} ${dateObj.getFullYear()}`;

  let lastTIndex = -1;
  blocks.forEach((b, i) => { if (b.t === 't') lastTIndex = i; });
  const oneBox = blocks.length === 1 && blocks[0].t === 't';

  const choosePrompt = (p) => {
    handlePrompt(p);
    setPromptsOpen(false);
  };

  return (
    <div className="ui-root">
      <style>{JOURNAL_CSS}</style>
      <FormTool
        name={dayLabel}
        toolName="Journal"
        question={JOURNAL_QUESTION}
        eye={<WhoSees audience="me" />}
        onNext={() => { if (!isLoading) handleSaveJournal(); }}
        nextLabel="Done"
        onDiscard={() => setDiscardOpen(true)}
        closeTo="/daily-journals"
        onClose={handleClose}
        className="jrn-page"
      >
        {isLoading ? (
          <Loading label="Loading your journal" />
        ) : (
          <>
            {!serverKnown && (
              <p className="jrn-unknown" role="status">This day hasn’t loaded, so you can write now and save once you’re back online.</p>
            )}
            {changedElsewhere && <p className="jrn-unknown jrn-changed" role="status">{JOURNAL_CHANGED}</p>}

            <div className="jrn-paper-wrap">
              {blocks.map((b, i) => (
                b.t === 'p' ? (
                  <div className="jrn-qrow" key={i}>
                    <span className="jrn-qdash" aria-hidden="true" />
                    <span className="jrn-qtext">{b.v}</span>
                    <button type="button" className="jrn-qremove" aria-label="Remove this question" onClick={() => handleRemoveBlock(i)}><Crosshair variant="close" size="sm" /></button>
                  </div>
                ) : (
                  <TextBox
                    key={i}
                    ref={i === lastTIndex ? lastInputRef : undefined}
                    className={i === lastTIndex ? 'jrn-box jrn-box--last' : 'jrn-box'}
                    lines="many"
                    focusMode
                    placeholder={i === lastTIndex ? 'Start writing...' : undefined}
                    ariaLabel={i === 0 ? 'Journal' : 'Journal, continued'}
                    value={b.v}
                    onChange={(v) => changeBlock(i, v)}
                    // B276 (cycle 26): on a phone, with one box and words in it, writing mode's Done finishes the entry.
                    onWriterDone={oneBox && b.v.trim() && !tooLong ? () => { if (!isLoading) handleSaveJournal(); } : null}
                  />
                )
              ))}
            </div>
            {tooLong && <ErrorMessage className="jrn-too-long">{JOURNAL_TOO_LONG}</ErrorMessage>}

            <div className="jrn-meta">
              <span>{words} word{words === 1 ? '' : 's'}</span>
              <SaveStatus state={isSaving ? 'saving' : (syncState !== 'idle' ? syncState : (saveStatus ? 'saved' : 'idle'))} />
            </div>

            {/* The prompts only when asked (the agreed design: a quiet link, never four boxes above the page). */}
            <div className="jrn-ask">
              <button type="button" className="ds-more ds-more--bare jrn-ask-link" aria-expanded={promptsOpen} aria-controls={promptsId} onClick={() => setPromptsOpen((v) => !v)}>Need a prompt?</button>
              <div id={promptsId} hidden={!promptsOpen}>
                {promptsOpen && (
                  <div className="ds-choices jrn-prompts" role="group" aria-label="Prompts">
                    {PROMPTS.map((p) => (
                      // An action, not an on/off choice, so no aria-pressed.
                      <button key={p} type="button" className="ds-answer ds-answer--box" onClick={() => choosePrompt(p)}>{p}</button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </FormTool>

      <DiscardDialog
        isOpen={discardOpen}
        title="Discard this journal?"
        message="Anything you have not saved will be lost."
        onKeep={() => setDiscardOpen(false)}
        onDiscard={handleDiscard}
      />
    </div>
  );
}
