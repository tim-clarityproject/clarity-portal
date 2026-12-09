// Click the thing to edit the thing (NEXT.md 8 Dec 12:45, Tim: "wherever the name is you should be able to just click
// on the thing and edit the thing"). Stops the build, and tests/performance/edit-in-place.test.mjs fails, when a record
// page shows a value (a `<Detail label=…>` row) with no editor where it shows, or a title that can't be edited in place.
//
// A row edits in place when its <Detail> carries `edit` (its value is an EditCell, a picker cell such as the time zone's
// or the organisation's, or a cell that opens the one sheet its fields change together in). A value that can't change
// where it shows is in READ_ONLY with its reason (12:45 item 1: "where something can't change, say why"); a line there
// that matches nothing fails, so the list only shrinks.
//
// The pages walked so far are the lead's and the client's (cycle 7, h3: where Tim works weekly); the other record pages
// (session, invoice draft, to-do, organisation, contact, engagement) join PAGES as they are built.
//
//   node scripts/check-edit-in-place.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The record pages held to the rule, each with the editor its title must use. */
export const PAGES = [
  { file: 'src/pages/coach/LeadPage.jsx', title: 'EditTitle' },
  { file: 'src/pages/coach/ClientPage.jsx', title: 'EditTitle' },
];

/** Values shown read-only on purpose, each with why. */
export const READ_ONLY = [
  { file: 'src/pages/coach/ClientPage.jsx', label: 'Time credit', reason: 'Worked out from the hours bought and the hours clocked; it changes by adding a pack or clocking time, both offered beside it.' },
  { file: 'src/pages/coach/ClientPage.jsx', label: 'Hours left', reason: 'A block of hours worked out from the hours bought and each session held (cycle 25); the hours bought are edited in Edit engagement beside it, a session\'s length on its own page.' },
  { file: 'src/pages/coach/ClientPage.jsx', label: 'Funded by', reason: 'Opens the organisation that funds the coaching; who funds it is the engagement’s, edited in the engagement’s form with its agreement.' },
];

/** Every `<Detail …>` opening tag in a page's source: its label's words and whether it edits in place. */
export function detailsIn(src) {
  const out = [];
  const re = /<Detail\b([^>]*?)>/g;
  let m;
  while ((m = re.exec(src))) {
    const attrs = m[1];
    const label = (attrs.match(/label="([^"]*)"/) || attrs.match(/label=\{([^}]*)\}/) || [])[1] || '';
    out.push({ label: label.trim(), edit: /(^|\s)edit(\s|$|=\{true\})/.test(attrs), line: src.slice(0, m.index).split('\n').length });
  }
  return out;
}

/** What breaks the rule in one page's source: rows with no editor and not allowed, a title not edited in place. */
export function pageProblems(file, src, { titleEditor = 'EditTitle', readOnly = READ_ONLY } = {}) {
  const problems = [];
  const allowed = readOnly.filter((r) => r.file === file);
  for (const d of detailsIn(src)) {
    if (d.edit) continue;
    if (allowed.some((r) => r.label === d.label)) continue;
    problems.push(`${file}:${d.line}: "${d.label}" is shown with no editor where it shows. Give it one (EditCell, a picker cell, or a cell opening the sheet its fields change in) and \`edit\`, or list it in READ_ONLY with why.`);
  }
  if (!new RegExp(`title=\\{<${titleEditor}\\b`).test(src)) problems.push(`${file}: the page's title isn't edited in place (${titleEditor}).`);
  return problems;
}

/** Allowed read-only lines that no longer match a row (so the list only shrinks). */
export function staleReadOnly(sources, readOnly = READ_ONLY) {
  return readOnly.filter((r) => !detailsIn(sources[r.file] || '').some((d) => !d.edit && d.label === r.label))
    .map((r) => `READ_ONLY's "${r.label}" (${r.file}) matches nothing now: take it out of the list.`);
}

export function checkAll(root = ROOT) {
  const sources = Object.fromEntries(PAGES.map((p) => [p.file, fs.readFileSync(path.join(root, p.file), 'utf8')]));
  return [...PAGES.flatMap((p) => pageProblems(p.file, sources[p.file], { titleEditor: p.title })), ...staleReadOnly(sources)];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = checkAll();
  if (problems.length) {
    console.log(`Edit in place (NEXT.md 8 Dec 12:45):\n${problems.join('\n')}`);
    process.exit(1);
  }
  console.log('Edit in place: every value on the lead’s and the client’s page edits where it shows, or says why it can’t.');
}
