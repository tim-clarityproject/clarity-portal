// Give difficult feedback's answers as one plain object (the Friday pack, part 3: the tool for a guest, through a
// coach's link). It saves exactly what the signed-in pages save in decisions.form_data (tool_type
// 'tough-conversation'): { success, observation, impact, need, selectedQuestions, customQuestion, whenWhere }, plus the
// guest's choice of who sees it (shared_with_coach), so a guest's answers open in the signed-in summary once they move
// into an account. The questions are the built tool's own (Stage D, Draft 11), word for word.
import { COACHING_QUESTIONS } from '../../content/coachingQuestions.js';
import { clockText } from '../../components/design/clockTimes.js';
import { dayKeyWords, todayIn } from '../time/index.js';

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
// The commit's day is picked, and its time if it has one (B100, cycle 5: one typed box held when and where); where is a
// short box of its own, and only the day is needed to carry on.
export const WHEN_NEEDED = 'Pick the day to carry on.';
export const WHEN_LABELS = Object.freeze({ day: 'Which day?', time: 'Time', where: 'Where, if you know' });
export const TEXT_MAX = 2000;
const NAME_MAX = 60;

const str = (v, max = TEXT_MAX) => (typeof v === 'string' ? v.slice(0, max) : '');

/** A new, empty set of answers (You and the coach by default). */
export const emptyFeedback = () => ({ success: '', observation: '', impact: '', need: '', selectedQuestions: [], customQuestion: '', whenOn: '', whenTime: '', whenWhere: '', shared: true });

const dayKey = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const clockKey = (v) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '');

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
    whenOn: dayKey(k.whenOn),
    whenTime: dayKey(k.whenOn) ? clockKey(k.whenTime) : '',
    whenWhere: str(k.whenWhere),
    shared: k.shared !== false && k.shared_with_coach !== false,
  };
}

/** True once anything has been typed or chosen. */
export const hasFeedback = (f) => Boolean(f && (['success', 'observation', 'impact', 'need', 'customQuestion', 'whenWhere'].some((k) => String(f[k] || '').trim()) || f.selectedQuestions?.length || dayKey(f.whenOn)));

/** decisions.form_data, as the signed-in pages save it, with the guest's choice. */
export const feedbackForm = (f) => {
  const t = tidyFeedback(f);
  return { success: t.success, observation: t.observation, impact: t.impact, need: t.need, selectedQuestions: t.selectedQuestions, customQuestion: t.customQuestion, whenOn: t.whenOn, whenTime: t.whenTime, whenWhere: t.whenWhere, shared_with_coach: t.shared };
};

/** Back from decisions.form_data. */
export const feedbackFrom = (form) => tidyFeedback(form);

/**
 * The saved item's name, from the answers (B134, cycle 6: no "Name this decision" panel): the observation, at most 60
 * characters cut at a whole word with "…" (B130), never half an emoji; "New difficult feedback" with none.
 */
export function feedbackTitle(f) {
  const t = String(f?.observation || '').replace(/\s+/g, ' ').trim();
  if (!t) return 'New difficult feedback';
  const chars = Array.from(t);
  if (chars.length <= NAME_MAX) return t;
  const room = chars.slice(0, NAME_MAX - 1).join('');
  const space = room.lastIndexOf(' ');
  const kept = (space >= Math.floor(room.length / 2) ? room.slice(0, space) : room).trimEnd().replace(/[\s,;:—–-]+$/, '');
  return `${kept}…`;
}

// The script's three parts without the words its own sentence already says ("I've noticed…").
function cleanPhrase(text, phrases, lowerFirst = false) {
  let out = String(text || '').trim();
  for (const p of phrases) out = out.replace(new RegExp(`^${p}\\s*`, 'i'), '');
  out = out.trim().replace(/[.\s]+$/, '');
  return lowerFirst ? midSentence(out) : out;
}

// The words a person may start an answer with that read lower case once the script puts them mid-sentence (B208,
// cycle 24): ordinary words only. Anything else capitalised (a name, "Jonah", "Harbour Rowing"; "I"; an acronym, "CEO")
// keeps its capital, so a name is never lower-cased.
const ORDINARY = new Set(`a an the this that these those it its there here some any all both each every no none
several many most more less few one two three four five six seven eight nine ten eleven twelve twice once first second
last next half our my your their we you they everyone everybody someone somebody nobody people
when whenever since after before during while until recently lately yesterday today often sometimes always never
in on at for from with without by about over under across between again also too just only even still not
clients client customers customer team colleagues staff deadlines meetings work reports report emails
to be please can could would may might
tell let give send check keep stop start make take get ask show share agree own plan book call email reply finish
deliver update write meet help bring put use try do set review raise flag speak talk listen respond follow focus
prepare come move change copy include note confirm commit sort fix hand pass read sign file submit`.split(/\s+/));
// B579 (cycle 41; NEXT.md 11 Dec 05:22 answer 11): a need asked as a question ("Could the figures reach me by …?")
// starts with a modal, lower-cased too; "Will" is left out, as it is so often a name.
const MODALS = new Set(['can', 'could', 'would', 'may', 'might']);
// B322 (cycle 29): the need slot ("So, what I need from you is …") is usually asked as an action, "Tell me by
// Tuesday", so the ordinary verbs a request starts with are lower-cased there too, as B208 decided for the first slot.

/** A typed answer as the script reads it mid-sentence: an ordinary first word lower-cased, a name or "I" never. */
export function midSentence(text) {
  const out = String(text || '');
  const m = /^([A-Z][a-z]*)(?=$|[\s,;:.!?'’-])/.exec(out);
  if (!m || !ORDINARY.has(m[1].toLowerCase()) || m[1] === 'I') return out;
  // B579: a modal followed by an apostrophe is a name or a month ("May’s figures"), never the verb.
  if (MODALS.has(m[1].toLowerCase()) && /^['’]/.test(out.slice(m[1].length))) return out;
  return m[1].toLowerCase() + out.slice(m[1].length);
}
export const scriptParts = (f) => ({
  observation: cleanPhrase(f?.observation, ['i[’\']ve noticed', 'i noticed', 'observed'], true),
  impact: cleanPhrase(f?.impact, ['the impact of that is', 'the impact is', 'impact:', 'impacts:'], true),
  need: cleanPhrase(f?.need, ['so, what i need from you is', 'what i need is', 'what i need', 'i need you'], true),
});

/**
 * A part's sentence ends with its own "?", "!" or "…" when it was typed with one, never with a stop after it (B533:
 * "…from next week?." when the need was asked as a question).
 */
export function endSentence(part) {
  const t = String(part || '');
  return `${t}${stopAfter(t)}`;
}

/** The stop a part's sentence takes: "." unless the part already ends its sentence ("?", "!", "…"). */
export function stopAfter(part) {
  return /[?!…]["”’)]*$/.test(String(part || '')) ? '' : '.';
}

/** "I’ve noticed …. The impact of that is …. So, what I need from you is …." with only what was typed. */
export function scriptText(f) {
  const p = scriptParts(f);
  return [
    p.observation && `I’ve noticed ${endSentence(p.observation)}`,
    p.impact && `The impact of that is ${endSentence(p.impact)}`,
    p.need && `So, what I need from you is ${endSentence(p.need)}`,
  ].filter(Boolean).join(' ');
}

/** The commit is answered once its day is picked (B100). */
export const whenMissing = (f) => (tidyFeedback(f).whenOn ? null : WHEN_NEEDED);

/**
 * When and where as one line: "Thu 10 Dec, 14:00, the small meeting room" (the day with its year only outside this
 * year). An older answer typed in the one box before the pickers reads as it was typed.
 */
export function whenLine(f, today = null) {
  const t = tidyFeedback(f);
  const day = t.whenOn ? dayKeyWords(t.whenOn, { year: true, today: today || todayIn() }) : '';
  const time = t.whenOn ? clockText(t.whenTime) : '';
  return [day, time, t.whenWhere.replace(/\s+/g, ' ').trim()].filter(Boolean).join(', ');
}

/** The questions chosen, in the list's order, then their own. */
export function chosenQuestions(f) {
  const t = tidyFeedback(f);
  const list = t.selectedQuestions.map((i) => COACHING_QUESTIONS[i]).filter(Boolean);
  if (t.customQuestion.trim()) list.push(t.customQuestion.trim());
  return list;
}

/**
 * Everything the person needs in the room, as one block to paste (C7-T6; NEXT.md 7 Dec 20:18: one Copy copies the
 * whole thing): the script, then the questions they'll ask, then when and where. Only what was answered.
 */
export function scriptCopyText(f, today = null) {
  const script = scriptText(f);
  const asks = chosenQuestions(f);
  const when = whenLine(f, today);
  return [
    script,
    asks.length ? ['The questions you’ll ask', ...asks].join('\n') : '',
    when ? `When and where\n${when}` : '',
  ].filter(Boolean).join('\n\n');
}

/** The summary's rows (GuidedSummary's stacked rows: a label and its lines, "You skipped this." where nothing is). */
export function feedbackRows(f, today = null) {
  const t = tidyFeedback(f);
  const lines = (list) => {
    const out = list.map((x) => String(x || '').trim()).filter(Boolean).map((text) => ({ text }));
    return out.length ? out : [{ text: 'You skipped this.' }];
  };
  return [
    { key: 'success', step: 'success', label: 'What success looks like', editName: 'what success looks like', lines: lines([t.success]) },
    { key: 'script', step: 'script', label: 'Your script', editName: 'your script', lines: lines([scriptText(t)]) },
    { key: 'asks', step: 'asks', label: 'The questions you’ll ask', editName: 'the questions you’ll ask', lines: lines(chosenQuestions(t)) },
    { key: 'when', step: 'when', label: 'When and where', editName: 'when and where', lines: lines([whenLine(t, today)]) },
  ];
}

export { COACHING_QUESTIONS };
