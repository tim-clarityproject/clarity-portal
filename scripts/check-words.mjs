// Retired words (fix list 3, item p; 2 Dec 2026). Stops the build, and tests/performance/words.test.mjs fails, when a
// word the portal no longer uses is in anything a coach or client can read.
//
//   "recap" / "recaps": the coach writes and sends a session's **summary** (Phase 6c, 1 Dec). Every screen, email and
//   PDF says "summary" ("Send the summary", "Harriet's summary from Fri 27 Nov hasn't been sent yet.").
//   "Dr." / "Mr." / "Mrs." / "Ms.": British titles have no full stop ("Dr Tim Dutton"; refine loop, 7 Dec).
//
// What it reads: the same strings as the capitals check (scripts/check-capitals.mjs `stringsIn`: every string and
// piece of JSX text in src/ and api/, never comments, imports, object keys or names in code). Code's own words never
// fail: a stored value or key with no space ("recap", "session-recap"), a class name or column joined to another
// word by - or _ ("cc-ses-recap", "recap_sent_at"), and a database column list ("id, recap, updated_at").
//
// Run: node scripts/check-words.mjs (the build runs it).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { capitalsFiles, stringsIn } from './check-capitals.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Each retired word, the word that replaced it, and why. */
export const RETIRED = [
  { re: /(?<![\p{L}\p{N}_-])recaps?(?![\p{L}\p{N}_-])/iu, word: 'recap', use: 'summary', why: 'Phase 6c, 1 Dec: a session’s summary' },
  // British style, no full stop after a title (refine loop, 7 Dec, NEXT.md 18:55 item 3): "Dr Tim Dutton", as the
  // email footer and the privacy officer (`PRIVACY_OFFICER` in src/content/legalContact.js) read.
  { re: /(?<![\p{L}\p{N}_-])(Dr|Mr|Mrs|Ms)\.(?=\s|$)/u, word: 'Dr.', use: 'Dr (no full stop)', why: 'British titles take no full stop' },
  // "Edit", never "Change" (rule 29am; Tim, 11 Nov, and NEXT.md 8 Dec 00:35: one word for one action): a link or button
  // that opens something to alter it. Caught as a control's words: the string is "Change" or starts with it and has no
  // full stop (a sentence telling someone to change something, "Change the fee to a smaller one to carry on.", stays).
  // Change as an answer ("Change it"), a noun ("Change from 6 to 8", "Change asked for") and "Change my password" (the
  // reference's own words) are allowed. Every check screen says Edit too, the agreement builder's "Does this read right?"
  // and the agreement flows' checks included (NEXT.md 8 Dec 04:25 and 08:35: M28 v6's Change is retired), and a
  // screen reader's "Change: …" label is caught as well as the button's words.
  // One name per action (NEXT.md 8 Dec 00:07, 04:25 answer 12 and 08:35 answer 6): "Add a Strategy", never "Add my
  // Strategy"; a time's label is "Time", never "Its time" or "Time, if it has one".
  { re: /^\s*Add my Strategy\s*$/u, word: 'Add my Strategy', use: 'Add a Strategy', why: 'one name per action (04:25, 08:35)' },
  { re: /^\s*(Its time|Time, if it has one)\s*$/u, word: 'Its time', use: 'Time', why: 'the label is "Time" (04:25 answer 12)' },
  // Two full stops, or "…" then a full stop, end a sentence twice (NEXT.md 8 Dec 14:22 §6: "Call Tim on …."). An
  // ellipsis written as three dots stays allowed.
  { re: /(?<![.])\.\.(?![./])|…\./u, word: '..', use: 'one full stop', why: 'a sentence ends once (14:22 §6)' },
  { re: /^\s*Change(?!\s+(?:it|from|asked|my password)(?![\p{L}]))(?::?\s+[^.!?]*|:)?\s*$/u, word: 'Change', use: 'Edit', why: 'rule 29am: an opener says Edit' },
];

/** Real exceptions, each with its reason (`file` from the repo's root; `text` matches the string). */
export const EXCEPTIONS = [
  // Search words: people may still type the older word, and it finds their summaries.
  { file: 'src/lib/search/tools.js', text: /^recaps?$/, why: 'search words people may type' },
  { file: 'src/lib/coach/clientSearch.js', text: /^recaps?$/, why: 'search words people may type' },
  { file: 'src/pages/coach/frameParts.jsx', text: /^recaps?$/, why: 'search words people may type' },
  // Place data: OurAirports' and GeoNames' own names (an airport or street named for a Dr.), shown as the place is called.
  { file: 'src/lib/time/airportData.js', text: /./, why: 'airport names as OurAirports records them' },
  { file: 'src/lib/time/placeData.js', text: /./, why: 'place names as GeoNames records them' },
  // A table's column heading, the difference between two check-ins (a noun, never an opener).
  { file: 'src/components/wheelOfLife/WheelDelta.jsx', text: /^Change$/, why: 'a column heading: the difference' },
  { file: 'src/pages/wheelOfLife/WheelResults.jsx', text: /^Change$/, why: 'a column heading: the difference' },
  // Hotfix 3's own words (Tim, NEXT.md 8 Dec 16:40, newer than 00:35): "Matched to Dan Mayes · Change" chooses another
  // person for a Fathom summary the portal matched, as Tim wrote it.
  { file: 'src/lib/coach/fathomMatch.js', text: /^Change$/, why: 'Tim\'s 16:40 words: Matched to … · Change' },
];

/** A string that is code's own, never read by a person: no space, or a lower-case column list. */
export function isCodeText(text) {
  const raw = String(text || '');
  const t = raw.trim();
  // No space anywhere, not even at an edge: a key or stored value. (A piece of a template string with its space at an
  // edge, " recap" in `${name} recap`, is words.) A plural or a capital on its own is a word made for people, as in
  // n(sent, 'recap', 'recaps') or a label 'Recaps': a stored value or column is lower-case and singular.
  if (!/\s/.test(raw)) return !(/^\p{Lu}/u.test(t) || /^[a-z]+s$/.test(t) && RETIRED.some((r) => r.re.test(t)));
  if (/^[a-z0-9_*]+(\s*,\s*[a-z0-9_*:()!.>-]+)+$/.test(t)) return true; // "id, recap, updated_at"
  if (/^[a-z0-9_-]+(\s+[a-z0-9_-]+)+$/.test(t) && /(^|\s)[a-z]+-[a-z-]+/.test(t)) return true; // "cc-soft cc-ses-recap"
  return false;
}

/** The retired words in one string: [{ word, use }]. */
export function wordsIn(text) {
  if (isCodeText(text)) return [];
  return RETIRED.filter((r) => r.re.test(text)).map((r) => ({ word: r.word, use: r.use }));
}

export function wordsProblems(files = capitalsFiles()) {
  const problems = [];
  for (const file of files) {
    const rel = file.split(path.sep).join('/');
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    for (const { text, line } of stringsIn(file, src)) {
      for (const p of wordsIn(text)) {
        if (EXCEPTIONS.some((e) => e.file === rel && e.text.test(text))) continue;
        problems.push(`${rel}:${line}: “${p.word}” (use “${p.use}”) in “${text.replace(/\s+/g, ' ').trim().slice(0, 140)}”`);
      }
    }
  }
  return [...new Set(problems)];
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const problems = wordsProblems();
  if (problems.length) {
    console.error(`Retired words (fix list 3, item p): ${problems.length} place${problems.length === 1 ? '' : 's'} to fix.\n${problems.join('\n')}`);
    process.exit(1);
  }
  console.log('Words: no retired word in anything a coach or client reads.');
}
