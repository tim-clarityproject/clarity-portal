// The client search's one list, best match first (client-search.md, items 3 to 7; decisions 30 Nov 14:24). Exact
// words first (in the title, then in what was written), then meaning: a tool's own meaning words, then the model's
// closeness (077) when it is there. Typing a kind's word ("journal", "agreement") narrows to that kind. The date switch
// keeps only what falls in the period; tools and actions always show, having no date. Pure: tested in
// tests/performance/search.test.mjs.
import { fold, markParts, matchOf, matchedWords, searchWords, snippet } from './words.js';
import { KIND_WORDS } from './tools.js';
import { closeness, MEANING_MIN } from './closeness.js';

export const DATE_RANGES = Object.freeze([
  { value: 'week', label: 'This week', days: 7 },
  { value: 'month', label: 'This month', days: 31 },
  { value: 'year', label: 'This year', days: 366 },
  { value: 'any', label: 'Any time', days: null },
]);
export const MAX_RESULTS = 40;

const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);

/** The kind a search narrows to ("journal") and the words left to search with. */
export function narrowing(q, kinds = KIND_WORDS) {
  const words = searchWords(q);
  const kindOf = (w) => Object.entries(kinds).find(([, list]) => list.includes(w))?.[0] || null;
  // One kind's word narrows to it; two ("session summary", "coaching agreement") are words to find, never a kind
  // searched for another kind's name (the functionality tester).
  const found = words.map(kindOf).filter(Boolean);
  if (found.length !== 1) return { kind: null, words, all: words };
  return { kind: found[0], words: words.filter((w) => kindOf(w) !== found[0]), all: words };
}

/**
 * The results for a search.
 * @param {object[]} items  the person's things, tools and actions ({ key, kind, title, line, day, words, meaning, to })
 * @param {string} q        what was typed
 * @param {{ range?: string, today: string, vectors?: Map<string, number[]>, queryVector?: number[]|null }} o
 * @returns {object[]} { key, kind, title, titleParts, line, snippet, snippetParts, find, to, score }
 */
export function rankResults(items, q, { range = 'any', today, vectors = null, queryVector = null, kinds = KIND_WORDS } = {}) {
  const { kind, words, all } = narrowing(q, kinds);
  if (!all.length) return [];
  const limit = DATE_RANGES.find((r) => r.value === range)?.days ?? null;
  const phrase = words.join(' ');
  const out = [];
  for (const item of items) {
    // Narrowed to a kind: that kind, and the tools and actions whose own name has every word typed ("journal" keeps
    // the Journal tool and Write in my journal).
    if (kind && item.kind !== kind) {
      const named = (item.kind === 'tool' || item.kind === 'action') && matchOf(item.title, all).all;
      if (!named) continue;
    }
    const dated = Boolean(item.day);
    // Today and the 6 days either side of it, for a week: a session coming in 16 days isn't this week (the tester).
    if (limit && dated && today && Math.abs(daysBetween(item.day, today)) >= limit) continue;
    // Narrowed to a kind with nothing else typed: every one of that kind, newest first.
    if (kind && !words.length && item.kind === kind) {
      out.push({ item, score: 1 + (dated ? 1 - Math.min(1, daysBetween(item.day, today || item.day) / 3650) : 0), find: '', inTitle: false });
      continue;
    }
    // A tool or action named by the kind word alone is matched on every word typed.
    const use = words.length ? words : all;
    const inTitle = matchOf(item.title, use, phrase);
    const inWords = matchOf(`${item.words || ''} ${item.line || ''}`, use, phrase);
    let score = 0;
    if (inTitle.score) score = 10 + inTitle.score * 2;
    if (inWords.score) score = Math.max(score, 6 + inWords.score);
    if (!score && item.meaning) {
      const m = matchOf(item.meaning, use);
      if (m.score) score = 3 + m.score;
    }
    if (!score && queryVector && vectors?.has(item.key)) {
      const c = closeness(queryVector, vectors.get(item.key));
      if (c >= MEANING_MIN) score = 1 + (c - MEANING_MIN) * 10;
    }
    if (!score) continue;
    // Equal matches: actions, then tools (the mock-up's own order), or the item's own lift (the coach's people first).
    score += item.boost ?? (item.kind === 'action' ? 0.5 : item.kind === 'tool' ? 0.4 : 0);
    out.push({ item, score, inTitle: inTitle.score > 0, find: inWords.score ? matchedWords(item.words, use) : '' });
  }
  out.sort((a, b) => b.score - a.score || String(b.item.day || '').localeCompare(String(a.item.day || '')) || a.item.title.localeCompare(b.item.title));
  return out.slice(0, MAX_RESULTS).map(({ item, score, inTitle, find }) => {
    // The snippet only when the match is in what was written, not already in the title (the mock-up's snip).
    // `plain`: a person, page or calendar item, named by its title and line alone (the coach's older search items).
    const snip = !inTitle && find && !item.plain && item.kind !== 'tool' && item.kind !== 'action' ? snippet(item.words, words) : '';
    return {
      key: item.key,
      kind: item.kind,
      title: item.title,
      titleParts: markParts(item.title, words),
      line: item.line || '',
      snippet: snip,
      snippetParts: snip ? markParts(snip, words) : [],
      // Opened at the words only when they're in what was written (a title is already the page's own heading).
      find: item.plain ? '' : find || '',
      to: item.to,
      // The thing itself, for what only its page knows (the coach's "only Maya opens their page").
      source: item,
      score,
    };
  });
}

/** Recent searches: the last few, newest first, each once. */
export const RECENT_MAX = 5;
export function withRecent(list, q) {
  const s = String(q || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!s) return list || [];
  return [s, ...(list || []).filter((x) => fold(x) !== fold(s))].slice(0, RECENT_MAX);
}
