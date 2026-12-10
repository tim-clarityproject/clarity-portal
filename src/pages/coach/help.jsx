import { Button, ExplainLink, HiddenHelpContext, useToast } from '../../components/design';
import { saveRow } from '../../lib/coach/store';
import {
  COACH_HIDDEN_HELP_TOAST, SHOWN_AGAIN_TOAST, coachHiddenOf, coachSettingsWithHidden, hiddenHelpCount, isHelpHidden, withHelpHidden,
} from '../../lib/hiddenHelp';
import { useCoachPortal } from './parts';

// Help that can be dismissed (Tim, 19 Nov): every explanation panel ends
// with "Don’t show me this again", which hides the link that opens it, with
// Undo. Settings, Appearance has "Hidden help" with "Show it again". What is
// hidden is kept with the coach's settings (coach_settings.hidden_help,
// migration 050), so it follows them to every device. Since B455 (cycle 34)
// the shared ⓘ and explanation links (Explain.jsx, SentenceInfo) use it too,
// through CoachHiddenHelp below, never the person's own settings.

/** What this coach has hidden, and the ways to hide one and to show them all again. */
export function useHiddenHelp() {
  const { userId, settings } = useCoachPortal();
  const toast = useToast();
  const hidden = coachHiddenOf(settings);
  const save = (next) => saveRow(userId, 'coach_settings', coachSettingsWithHidden(settings, next)).catch(() => toast.error('That didn’t save. Check your connection and try again.'));
  return {
    hidden,
    count: hiddenHelpCount(hidden),
    isHidden: (key) => isHelpHidden(hidden, key),
    hide: (key) => {
      if (!key) return;
      save(withHelpHidden(hidden, key));
      toast.saved({ message: COACH_HIDDEN_HELP_TOAST, long: true, onUndo: () => save(hidden) });
    },
    showAll: () => {
      save({});
      toast.saved({ message: SHOWN_AGAIN_TOAST, long: true, onUndo: () => save(hidden) });
    },
  };
}

/** The coach portal's hidden help for every shared explanation inside it (B455). */
export function CoachHiddenHelp({ children }) {
  const help = useHiddenHelp();
  return <HiddenHelpContext.Provider value={help}>{children}</HiddenHelpContext.Provider>;
}

/**
 * A quiet link that opens an explanation in the side panel, ending with
 * "Don’t show me this again". Once hidden, the link is gone.
 * @param {{ helpKey: string, explain: object, children: any }} props `explain` is the shared ExplainPanel's ({ title, terms | lines })
 */
export function HelpLink({ helpKey, explain, children, className = '' }) {
  const help = useHiddenHelp();
  if (help.isHidden(helpKey)) return null;
  return (
    <ExplainLink explain={explain} className={className} action={(close) => <Button variant="text" onClick={() => { close(); help.hide(helpKey); }}>Don’t show me this again</Button>}>
      {children}
    </ExplainLink>
  );
}
