// A Choice field's options as rows (B119, cycle 7; CLAUDE.md rule 30, "Lists are rows"; HubSpot adds a drop-down
// property's options one row each): each choice its own box, "Add another choice" for one more and the × to take one
// away. Older drafts kept the choices as typed lines (`optionsText`); they open as rows.

export const FIELD_CHOICES_MAX = 60;
export const CHOICE_WORDS = Object.freeze({
  label: 'Choices',
  add: 'Add another choice',
  row: (i) => `Choice ${i + 1}`,
  remove: (i, words) => (String(words || '').trim() ? `Remove ${String(words).trim()}` : `Remove choice ${i + 1}`),
  tooFew: 'Type at least 2 choices to carry on.',
  same: (words) => `“${words}” is there twice. Take one away to carry on.`,
});

const tidy = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

/** The rows a draft shows: its own rows, else its older typed lines, and at least two to start a new list. */
export function choiceRows(draft) {
  if (Array.isArray(draft?.choices)) return draft.choices;
  const lines = String(draft?.optionsText || '').split(/\n/).map(tidy).filter(Boolean);
  return lines.length >= 2 ? lines : [...lines, ...Array(2 - lines.length).fill('')];
}

/**
 * The options a Choice field keeps, from its rows: each filled row once, in order, at most 60; or the first problem.
 * A row holding commas stays one choice ("Sales, marketing and growth"): rows mean what they show.
 * @returns {{ options: string[], problem: string|null }}
 */
export function choicesToSave(rows) {
  const filled = (rows || []).map(tidy).filter(Boolean);
  const seen = new Set();
  for (const c of filled) {
    const k = c.toLowerCase();
    if (seen.has(k)) return { options: [], problem: CHOICE_WORDS.same(c) };
    seen.add(k);
  }
  if (filled.length < 2) return { options: [], problem: CHOICE_WORDS.tooFew };
  return { options: filled.slice(0, FIELD_CHOICES_MAX), problem: null };
}
