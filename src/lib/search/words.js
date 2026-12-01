// The client search's words (client-search.md; Tim, 30 Nov 14:19 to 14:30): folding, matching, the short grey snippet
// cut on whole words, and the parts a match is drawn in (in the text colour, never bold). Pure: tested in
// tests/performance/search.test.mjs.

/** Lower case, accents off, curly quotes straight, one space. */
export const fold = (v) => String(v ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ø/gi, 'o').replace(/ł/gi, 'l').replace(/đ/gi, 'd')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').toLowerCase().replace(/\s+/g, ' ').trim();

/** The words of a search, folded, at most 8, each at least one letter or figure. */
export function searchWords(q) {
  // Any script's letters and figures ("стресс", "压力", "ضغط"); a lone Latin letter or sign is left out, as it would
  // match nearly everything (the break-it tester).
  return fold(q).split(/[^\p{L}\p{N}£$€']+/u).map((w) => w.replace(/^'+|'+$/g, ''))
    .filter((w) => w && !(w.length === 1 && /[a-z'£$€]/.test(w))).slice(0, 8);
}

const isWordChar = (c) => /[\p{L}\p{N}]/u.test(c || '');

/** Folded one character for one, so a position found in it is the same in the text: lower case, accents off where
 * that keeps the length, curly quotes straight ("doesn't" finds "doesn’t" and marks it). */
function foldSame(text) {
  const s = String(text ?? '');
  const lower = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const usable = lower.length === s.length ? lower : s.toLowerCase();
  return usable.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/đ/g, 'd');
}

/**
 * Where a word starts a word in the text (folded), or -1: "plan" finds "planning" and "plan", never "explain".
 * Figures match anywhere inside a number word only at its start too.
 */
export function wordAt(foldedText, word, from = 0) {
  let i = foldedText.indexOf(word, from);
  while (i >= 0) {
    if (!isWordChar(foldedText[i - 1])) return i;
    i = foldedText.indexOf(word, i + 1);
  }
  return -1;
}

/**
 * How well words match a text: 0 none; else higher for the whole phrase, then every word, then some.
 * @returns {{ score: number, all: boolean, at: number }} `at`: where the first match starts in the folded text
 */
export function matchOf(text, words, phrase = '') {
  const t = fold(text);
  if (!t || !words.length) return { score: 0, all: false, at: -1 };
  const p = fold(phrase);
  const pAt = p && p.includes(' ') ? wordAt(t, p) : -1;
  let found = 0;
  let at = -1;
  for (const w of words) {
    const i = wordAt(t, w);
    if (i >= 0) { found += 1; if (at < 0 || i < at) at = i; }
  }
  if (!found) return { score: 0, all: false, at: -1 };
  const all = found === words.length;
  return { score: (pAt >= 0 ? 3 : 0) + (all ? 2 : 0) + found / words.length, all, at: pAt >= 0 ? pAt : at };
}

/**
 * The parts of a text with the matched words marked: [{ text, match }]. The text keeps its own case; matching is on the
 * folded form, which keeps the same length for the common letters (accents fold to one letter each here).
 */
export function markParts(text, words) {
  const s = String(text ?? '');
  const usable = foldSame(s);
  const marks = [];
  for (const w of words) {
    let i = wordAt(usable, w);
    while (i >= 0) { marks.push([i, i + w.length]); i = wordAt(usable, w, i + w.length); }
  }
  if (!marks.length) return [{ text: s, match: false }];
  marks.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const m of marks) {
    const last = merged[merged.length - 1];
    if (last && m[0] <= last[1]) last[1] = Math.max(last[1], m[1]); else merged.push([...m]);
  }
  const out = [];
  let at = 0;
  for (const [a, b] of merged) {
    if (a > at) out.push({ text: s.slice(at, a), match: false });
    out.push({ text: s.slice(a, b), match: true });
    at = b;
  }
  if (at < s.length) out.push({ text: s.slice(at), match: false });
  return out;
}

/**
 * The short grey snippet round the first match, cut on whole words, with "…" where it was cut (the mock-up's snip):
 * about 40 characters before and 60 after. '' when no word is found.
 */
export function snippet(text, words, { before = 40, after = 60 } = {}) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!s || !words.length) return '';
  const usable = foldSame(s);
  let i = -1;
  let len = 0;
  for (const w of words) {
    const at = wordAt(usable, w);
    if (at >= 0 && (i < 0 || at < i)) { i = at; len = w.length; }
  }
  if (i < 0) return '';
  let a = Math.max(0, i - before);
  let b = Math.min(s.length, i + len + after);
  if (a > 0) { const sp = s.indexOf(' ', a); a = sp >= 0 && sp < i ? sp + 1 : i; }
  if (b < s.length) { const sp = s.lastIndexOf(' ', b); b = sp > i + len ? sp : b; }
  return `${a > 0 ? '…' : ''}${s.slice(a, b).trim()}${b < s.length ? '…' : ''}`;
}

/** The first matched words as they appear in the text, for opening the item at the match ("Board pack"). */
export function matchedWords(text, words) {
  const s = String(text ?? '');
  const usable = foldSame(s);
  for (const w of words) {
    const i = wordAt(usable, w);
    if (i >= 0) {
      let end = i + w.length;
      while (end < s.length && isWordChar(s[end])) end += 1;
      return s.slice(i, end);
    }
  }
  return '';
}
