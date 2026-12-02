// Give difficult feedback's answers as one plain object (the Friday pack, part 3: the tool for a guest, through a
// coach's link). It saves exactly what the signed-in pages save in decisions.form_data (tool_type
// 'tough-conversation'): { success, observation, impact, need, selectedQuestions, customQuestion, whenWhere }, plus the
// guest's choice of who sees it (shared_with_coach), so a guest's answers open in the signed-in summary once they move
// into an account. The questions are the built tool's own (Stage D, Draft 11), word for word.
import { COACHING_QUESTIONS } from '../../content/coachingQuestions.js';

export const TOOL_NAME = 'Give difficult feedback';
export const QUESTIONS = Object.freeze({
  success: 'What would success look like for you?',
  script: 'What do you need to say?',
  noticed: 'What have you noticed?',
  impact: 'What’s the impact of that?',
  need: 'What do you need from them?',
  asks: 'Which questions will you ask?',
  own: 'Add your own question',
  when: 'When and where will you have the conversation?',
  sum: 'Here’s your script and the questions you’ll ask.',
});
export const WHEN_NEEDED = 'Type when and where to carry on.';
export const TEXT_MAX = 2000;
const NAME_MAX = 60;

const str = (v, max = TEXT_MAX) => (typeof v === 'string' ? v.slice(0, max) : '');

/** A new, empty set of answers (You and the coach by default). */
export const emptyFeedback = () => ({ success: '', observation: '', impact: '', need: '', selectedQuestions: [], customQuestion: '', whenWhere: '', shared: true });

/** Whatever a tab or a row kept, read into answers the screens can always draw (get-unstuck rule 15). */
export function tidyFeedback(kept) {
  const k = kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : {};
  const picks = Array.isArray(k.selectedQuestions) ? k.selectedQuestions : [];
  return {
    success: str(k.success),
    observation: str(k.observation),
    impact: str(k.impact),
    need: str(k.need),
    selectedQuestions: [...new Set(picks.filter((i) => Number.isInteger(i) && i >= 0 && i < COACHING_QUESTIONS.length))].sort((a, b) => a - b),
    customQuestion: str(k.customQuestion),
    whenWhere: str(k.whenWhere),
    shared: k.shared !== false && k.shared_with_coach !== false,
  };
}

/** True once anything has been typed or chosen. */
export const hasFeedback = (f) => Boolean(f && (['success', 'observation', 'impact', 'need', 'customQuestion', 'whenWhere'].some((k) => String(f[k] || '').trim()) || f.selectedQuestions?.length));

/** decisions.form_data, as the signed-in pages save it, with the guest's choice. */
export const feedbackForm = (f) => {
  const t = tidyFeedback(f);
  return { success: t.success, observation: t.observation, impact: t.impact, need: t.need, selectedQuestions: t.selectedQuestions, customQuestion: t.customQuestion, whenWhere: t.whenWhere, shared_with_coach: t.shared };
};

/** Back from decisions.form_data. */
export const feedbackFrom = (form) => tidyFeedback(form);

/** The saved item's name, as the signed-in page suggests it: the observation's first 60 characters. */
export function feedbackTitle(f) {
  const t = String(f?.observation || '').replace(/\s+/g, ' ').trim();
  return t ? Array.from(t).slice(0, NAME_MAX).join('') : 'New difficult feedback'; // whole characters, never half an emoji
}

// The script's three parts without the words its own sentence already says ("I've noticed…").
function cleanPhrase(text, phrases, lowerFirst = false) {
  let out = String(text || '').trim();
  for (const p of phrases) out = out.replace(new RegExp(`^${p}\\s*`, 'i'), '');
  out = out.trim().replace(/[.\s]+$/, '');
  return lowerFirst && out ? out.charAt(0).toLowerCase() + out.slice(1) : out;
}
export const scriptParts = (f) => ({
  observation: cleanPhrase(f?.observation, ['i[’\']ve noticed', 'i noticed', 'observed']),
  impact: cleanPhrase(f?.impact, ['the impact of that is', 'the impact is', 'impact:'], true),
  need: cleanPhrase(f?.need, ['so, what i need from you is', 'what i need is', 'what i need', 'i need you'], true),
});

/** "I’ve noticed …. The impact of that is …. So, what I need from you is …." with only what was typed. */
export function scriptText(f) {
  const p = scriptParts(f);
  return [
    p.observation && `I’ve noticed ${p.observation}.`,
    p.impact && `The impact of that is ${p.impact}.`,
    p.need && `So, what I need from you is ${p.need}.`,
  ].filter(Boolean).join(' ');
}

/** The questions chosen, in the list's order, then their own. */
export function chosenQuestions(f) {
  const t = tidyFeedback(f);
  const list = t.selectedQuestions.map((i) => COACHING_QUESTIONS[i]).filter(Boolean);
  if (t.customQuestion.trim()) list.push(t.customQuestion.trim());
  return list;
}

/** The summary's rows (GuidedSummary's stacked rows: a label and its lines, "You skipped this." where nothing is). */
export function feedbackRows(f) {
  const t = tidyFeedback(f);
  const lines = (list) => {
    const out = list.map((x) => String(x || '').trim()).filter(Boolean).map((text) => ({ text }));
    return out.length ? out : [{ text: 'You skipped this.' }];
  };
  return [
    { key: 'success', step: 'success', label: 'What success looks like', editName: 'what success looks like', lines: lines([t.success]) },
    { key: 'script', step: 'script', label: 'Your script', editName: 'your script', lines: lines([scriptText(t)]) },
    { key: 'asks', step: 'asks', label: 'The questions you’ll ask', editName: 'the questions you’ll ask', lines: lines(chosenQuestions(t)) },
    { key: 'when', step: 'when', label: 'When and where', editName: 'when and where', lines: lines([t.whenWhere]) },
  ];
}

export { COACHING_QUESTIONS };
