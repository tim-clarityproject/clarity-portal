// Fields guard (refine loop, 7 Dec 2026; NEXT.md "7 Dec, 18:55: find every small thing without Tim looking", item 3).
// Stops the build, and tests/performance/fields-guard.test.mjs fails, when a field asks someone to type what they
// could pick (CLAUDE.md, "Never make someone type what they could pick"; working rule 2):
//
//   time       a raw `type="time"` box (on an <input> or a TextField). Use the one time picker (`TimePick` in
//              src/components/design: a 15-minute list and typed times, as Google Calendar).
//   date       a raw `type="date"` box, or a drop-down of dates (a `<select>` or `Dropdown` whose options are days:
//              ISO days, or days written by a date helper; R3, 7 Dec: the planners' "Which day?" was read as one). Use
//              the date picker (`DatePicker` / `CalendarPopover`, the `MonthGrid picker`).
//   datetime   a raw `type="datetime-local"` box. A date picker and a time picker.
//   place      a free-text box whose label, name or placeholder says place, city, town, airport, time zone or zone.
//              Use `ZoneSearch` (src/components/design/ZoneSearch.jsx, over src/lib/time/placeSearch.js).
//   currency   a free-text box for a currency. Use choices (`currency_ok()`'s 15).
//   person     a free-text box for a person, client, organisation, coach or partner. Use search-and-pick
//              (`OrganisationChoice`, the client search, `WhoPicker`).
//
// A free-text box is a TextField, TextBox, FormField, <input> (text, search or no type) or <textarea>. What it holds
// is read from the words a person sees, its `label`, `aria-label` and `placeholder`, when they are plain strings. A
// type worked out in code (`type={kind === 'date' ? 'date' : 'text'}`) counts when it can be one of the three. A new
// person's name or contact typed in ("Their name", "What's their email?") is not a person picker: there's nobody to
// pick yet (`NEW_PERSON`). Boxes whose words only look like a pick are in `EXEMPT`, each with its reason.
//
// The shared parts themselves (TextField passes its `type` through, the pickers draw their own boxes) are in
// `SHARED`. Every field that broke a rule on 7 Dec is in `ALLOWED`, each with its FIELDS.md row id and its bug
// (B-F<n> in BUILD-LIST.md) and how many fields it covers, so the build passes today and no new one can be added,
// even beside an old one with the same words. Fixing a field means taking its line out of `ALLOWED`; a line that
// matches fewer fields than it covers fails (`staleAllowed`), so the list only shrinks.
//
// Also: `node scripts/check-fields.mjs --inventory` prints every field in src/ as JSON (file, line, element, its
// words and type), which is how FIELDS.md at the repo root was made.
//
// Run: node scripts/check-fields.mjs (the build runs it).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseAst } from 'rolldown/parseAst';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Elements that hold something a person enters (typed or picked). */
export const FIELD_ELEMENTS = new Set([
  // typed
  'input', 'textarea', 'select', 'TextField', 'TextBox', 'SearchField', 'NumberField', 'PasswordField', 'FormField',
  'EmailField', 'MoneyBox', 'MoneyField', 'PlaceField', 'CodeField', 'ReceiptField', 'PriceField', 'NumberBox',
  'NameRows', 'EmailRows', 'SignBox', 'FocusWriter', 'FindBox', 'SearchBox', 'HeadingBox', 'MarkedBox', 'SavingBox',
  'Field', 'AuthField', 'Stepper',
  // picked
  'Dropdown', 'Choice', 'DatePicker', 'CalendarPopover', 'MonthGrid', 'ZoneSearch', 'TimePick', 'TimePicker',
  'OrganisationChoice', 'OrganisationPick', 'WhoPicker', 'ClientSearch', 'InlineChoice', 'SegmentedControl',
  'MultiChoice', 'LevelChoice', 'PillChoice', 'DayChoice', 'DateSwitch', 'SpanSwitch', 'SettleSwitch', 'EnergyChoice',
  'FollowChoice', 'StandardChoice', 'SprintStartChoice', 'SprintLengthChoice', 'ColourModeChoice', 'OrbStyleChoice',
  'PdfChoice', 'Picker', 'TickBox', 'Checkbox', 'SwitchRow', 'PriorityRows',
]);

/** Free-text elements: a box someone types into. */
export const TEXT_ELEMENTS = new Set(['input', 'textarea', 'TextField', 'TextBox', 'FormField', 'Field']);
const TEXT_TYPES = new Set(['', 'text', 'search']);

/** The shared parts: they draw their own boxes, so their raw types are theirs to use. */
export const SHARED = [
  'src/components/design/TextField.jsx',
  'src/components/design/TextBox.jsx',
  'src/components/design/Calendar.jsx',
  'src/components/design/ZoneSearch.jsx',
  'src/components/design/TimePick.jsx',
  'src/components/design/SearchField.jsx',
  'src/pages/coach/WeekHours.jsx',
  // The design gallery shows the shared parts on their own (development and previews only).
  'src/pages/designReference/',
];

/** Words in a free-text box's label that say it holds something to pick. */
export const PICK_WORDS = [
  { kind: 'place', re: /\b(place|city|cities|town|airport|time ?zones?|zones?|where is it|location|country)\b/i },
  { kind: 'currency', re: /\bcurrenc(y|ies)\b/i },
  { kind: 'person', re: /\b(person|people|client|clients|organisation|organization|coach|partner|sponsor|who)\b/i },
];

/** A new person's name or contact typed in: nothing to pick yet. */
export const NEW_PERSON = /\b(name|names|email|e-mail|phone|job|title|role|address|note|notes|says|said|message|why|what|reason|line|words|question|feedback|summary|description|about|website|link|number|reference|code)\b/i;

/**
 * Boxes whose words look like a pick but hold something only the person can write, each with its reason (FIELDS.md
 * marks them Pass). `match` is tried on the field's words (`shownWords`).
 */
export const EXEMPT = [
  { file: 'src/pages/EditPersonalDetails.jsx', match: /^Organisation, optional/, why: 'the client’s own employer: there’s no list of theirs to pick from' },
  { file: 'src/pages/coach/ClientPage.jsx', match: /^Partner$/, why: 'a family detail (their partner’s name), not a person in the practice' },
  { file: 'src/pages/coach/LeadPanels.jsx', match: /^Who is it\?$/, why: 'a new lead’s name: nobody to pick yet' },
  { file: 'src/pages/coach/PartnerApp.jsx', match: /^Which organisation is it for\?$/, why: 'a Health Check partner keeps no organisation records; the name labels the link' },
  { file: 'src/pages/coach/financeParts.jsx', match: /Search clients and organisations/, why: 'WhoPicker’s own search box: it is the search-and-pick' },
  { file: 'src/pages/performance/PlanBuilder.jsx', match: /^Who do you serve\?$/, why: 'a Mission question, answered in the person’s own words' },
  { file: 'src/pages/coach/FinancesMore.jsx', match: /^From when\?$/, why: 'two fixed days to choose between (the next 1 January or a year on), never any day of the calendar' },
];

/**
 * Fields that broke a rule on 7 Dec: `file`, the `rule`, a `match` on its words (`shownWords`, so a line moving
 * doesn't stale the entry) and how many fields it covers (`count`, 1 unless said), its FIELDS.md row and its bug in
 * BUILD-LIST.md. A new field like it in the same file fails, because the count is used up. Take a line out when
 * it's fixed; a line that matches nothing any more fails too (`staleAllowed`), so the list only shrinks.
 */
export const ALLOWED = [
  // A time typed into the browser's own time box: pick it from a 15-minute list, as Google Calendar.
  { file: 'src/pages/coach/calendarPanels.jsx', rule: 'time', match: /^Starts$/, row: 'C-CALENDARPANELS-07', bug: 'B-F1' },
  { file: 'src/pages/coach/calendarPanels.jsx', rule: 'time', match: /^Ends$/, row: 'C-CALENDARPANELS-08', bug: 'B-F1' },
  { file: 'src/pages/coach/SessionPage.jsx', rule: 'time', match: /^The new time$/, row: 'C-SESSIONPAGE-06', bug: 'B-F2' },
  { file: 'src/pages/coach/sessionParts.jsx', rule: 'time', match: /^What time\?$/, row: 'C-SESSIONPARTS-02', bug: 'B-F2' },
  { file: 'src/pages/coach/BookCall.jsx', rule: 'time', match: /^Starts$/, row: 'C-BOOKCALL-11', bug: 'B-F3' },
  { file: 'src/pages/coach/ClientPanels.jsx', rule: 'time', match: /^Starts$/, row: 'C-CLIENTPANELS-23', bug: 'B-F4' },
  { file: 'src/pages/coach/ClientPanels.jsx', rule: 'time', match: /^Ends$/, row: 'C-CLIENTPANELS-24', bug: 'B-F4' },
  // A date typed into the browser's own date box: the date picker (DatePicker, the MonthGrid picker).
  { file: 'src/pages/coach/ClientPanels.jsx', rule: 'date', match: /^Day$/, row: 'C-CLIENTPANELS-22', bug: 'B-F4' },
  { file: 'src/pages/coach/WorkshopPage.jsx', rule: 'date', match: /label/, row: 'C-WORKSHOPPAGE-03', bug: 'B-F7' },
  { file: 'src/pages/coach/Settings.jsx', rule: 'date', match: /^First day$/, count: 2, row: 'C-SETTINGS-04, C-SETTINGS-08', bug: 'B-F8' },
  { file: 'src/pages/coach/Settings.jsx', rule: 'date', match: /^Last day$/, count: 2, row: 'C-SETTINGS-05, C-SETTINGS-09', bug: 'B-F8' },
  { file: 'src/pages/coach/OrganisationPage.jsx', rule: 'date', match: /^Renews on, if it does$/, row: 'C-ORGANISATIONPAGE-14', bug: 'B-F9' },
  { file: 'src/pages/coach/OrganisationPage.jsx', rule: 'date', match: /^Expires, if it does$/, row: 'C-ORGANISATIONPAGE-17', bug: 'B-F9' },
  { file: 'src/pages/coach/LeadPanels.jsx', rule: 'date', match: /^Its day$/, row: 'C-LEADPANELS-13', bug: 'B-F10' },
  { file: 'src/pages/coach/LeadPanels.jsx', rule: 'date', match: /^The day$/, row: 'C-LEADPANELS-21', bug: 'B-F10' },
  { file: 'src/pages/coach/parts.jsx', rule: 'date', match: /label/, row: 'C-PARTS-02', bug: 'B-F12' },
  { file: 'src/pages/coach/BoardPage.jsx', rule: 'date', match: /c\.name/, row: 'C-BOARDPAGE-04', bug: 'B-F12' },
  // A day chosen from a drop-down of dates (R3, 7 Dec): the date picker.
  { file: 'src/pages/coach/agreements/HoursLog.jsx', rule: 'date', match: /^When\?$/, row: 'C-HOURSLOG-01', bug: 'B-F32' },
  { file: 'src/pages/travelPlan/TravelPlan.jsx', rule: 'date', match: /^Day$/, count: 2, row: 'P-TRAVELPLAN-07, P-TRAVELPLAN-12', bug: 'B-F32' },
  // A date and time typed together: the date picker and a time list.
  { file: 'src/pages/travelPlan/TravelPlan.jsx', rule: 'datetime', match: /^Leaves$/, row: 'P-TRAVELPLAN-03', bug: 'B-F11' },
  { file: 'src/pages/travelPlan/TravelPlan.jsx', rule: 'datetime', match: /landsLabel/, row: 'P-TRAVELPLAN-04', bug: 'B-F11' },
  // A place typed with nothing to pick from.
  { file: 'src/pages/coach/BookCall.jsx', rule: 'place', match: /^Where is it\?$/, row: 'C-BOOKCALL-06', bug: 'B-F13' },
  { file: 'src/pages/coach/calendarPanels.jsx', rule: 'place', match: /^Location$/, row: 'C-CALENDARPANELS-17', bug: 'B-F13' },
  { file: 'src/pages/coach/ClientPanels.jsx', rule: 'place', match: /^Place\b/, row: 'C-CLIENTPANELS-26', bug: 'B-F13' },
  // A person or organisation typed, not searched and picked.
  { file: 'src/pages/coach/BookCall.jsx', rule: 'person', match: /^Who is it for\?$/, row: 'C-BOOKCALL-17', bug: 'B-F14' },
  { file: 'src/pages/coach/LeadPanels.jsx', rule: 'person', match: /^Which organisation\?$/, row: 'C-LEADPANELS-03', bug: 'B-F15' },
  { file: 'src/pages/coach/LeadPanels.jsx', rule: 'person', match: /^Organisation$/, row: 'C-LEADPANELS-07', bug: 'B-F15' },
  { file: 'src/pages/coach/LeadPanels.jsx', rule: 'person', match: /^Who referred them\?$/, count: 2, row: 'C-LEADPANELS-05, C-LEADPANELS-16', bug: 'B-F16' },
];

// ---------------------------------------------------------------------------

const walkDir = (dir, keep, out = []) => {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) return out;
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const rel = path.join(dir, entry.name).split(path.sep).join('/');
    if (entry.isDirectory()) walkDir(rel, keep, out);
    else if (keep(entry.name)) out.push(rel);
  }
  return out;
};

/** The files fields live in: every .jsx in src (tests and the old __tests__ left out). */
export function fieldFiles() {
  return walkDir('src', (n) => /\.jsx$/.test(n) && !/\.test\./.test(n)).filter((f) => !f.startsWith('src/__tests__'));
}

const lineAt = (src, at) => src.slice(0, at).split('\n').length;

const nameOf = (n) => {
  if (!n) return '';
  if (n.type === 'JSXIdentifier') return n.name;
  if (n.type === 'JSXMemberExpression') return `${nameOf(n.object)}.${nameOf(n.property)}`;
  return '';
};

/** An attribute's value: a plain string, or its source (`{…}`) trimmed. */
const valueOf = (attr, src) => {
  const v = attr.value;
  if (v == null) return true;
  if (v.type === 'Literal') return String(v.value);
  if (v.type === 'JSXExpressionContainer') {
    const e = v.expression;
    if (e?.type === 'Literal' && typeof e.value === 'string') return e.value;
    if (e?.type === 'TemplateLiteral' && e.expressions.length === 0) return e.quasis.map((q) => q.value.cooked).join('');
    return `{${src.slice(e.start, e.end).replace(/\s+/g, ' ').slice(0, 120)}}`;
  }
  return '';
};

/** Every field element in one file: { file, line, element, attrs }. */
export function fieldsIn(file, src) {
  let ast;
  try {
    ast = parseAst(src, { lang: 'jsx' });
  } catch {
    return [];
  }
  const found = [];
  const inside = new Map(); // a drop-down's opening element -> the source of what it offers
  const walk = (node) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'JSXElement' && DROP_DOWNS.has(nameOf(node.openingElement?.name))) {
      inside.set(node.openingElement.start, src.slice(node.openingElement.start, node.end));
    }
    if (node.type === 'JSXOpeningElement') {
      const element = nameOf(node.name);
      if (FIELD_ELEMENTS.has(element)) {
        const attrs = {};
        for (const a of node.attributes) {
          if (a.type === 'JSXAttribute') attrs[nameOf(a.name)] = valueOf(a, src);
        }
        // An <input> that is a tick box, a radio or a hidden file chooser is its own kind.
        const offers = DROP_DOWNS.has(element) ? inside.get(node.start) || src.slice(node.start, node.end) : null;
        found.push({ file, line: lineAt(src, node.start), element, attrs, ...(offers ? { offers } : {}) });
      }
    }
    for (const key of Object.keys(node)) {
      if (key === 'parent') continue;
      const v = node[key];
      if (Array.isArray(v)) v.forEach((c) => c && typeof c === 'object' && walk(c));
      else if (v && typeof v === 'object' && typeof v.type === 'string') walk(v);
    }
  };
  walk(ast.program ?? ast);
  return found;
}

const isShared = (file) => SHARED.some((s) => (s.endsWith('/') ? file.startsWith(s) : file === s));

/** Drop-downs: a list of dates in one is a raw date box (R3). */
export const DROP_DOWNS = new Set(['select', 'Dropdown']);
/** What says a drop-down offers dates: an ISO day, or a day written by one of the portal's date helpers. */
export const DATE_OFFERS = /['"`]\d{4}-\d{2}-\d{2}['"`]|\b(dayLabel|dayWords|dayKeyWords|fullDateLabel|formatDate|formatDayMonth\w*|formatDocDate|toLocaleDateString|dateWords|dayTimeWords|addDays|nextMondayKey)\s*\(|\b(dateOptions|DATE_OPTIONS|dayOptions)\b/;

/** Whether a drop-down offers dates (a `<select>`'s options, or a `Dropdown`'s `options`). */
export const offersDates = (field) => DROP_DOWNS.has(field.element) && typeof field.offers === 'string' && DATE_OFFERS.test(field.offers);

/** The rule a field breaks, if any: 'time', 'date', 'datetime', 'place', 'currency', 'person' or null. */
export function ruleBroken(field) {
  if (offersDates(field)) return 'date';
  const type = typeof field.attrs.type === 'string' ? field.attrs.type : '';
  if (type === 'time') return 'time';
  if (type === 'date') return 'date';
  if (type === 'datetime-local') return 'datetime';
  // A type worked out in code (`type={kind === 'date' ? 'date' : 'text'}`) that can be one of them.
  if (type.startsWith('{')) {
    if (/['"`]datetime-local['"`]/.test(type)) return 'datetime';
    if (/['"`]time['"`]/.test(type)) return 'time';
    if (/['"`]date['"`]/.test(type)) return 'date';
  }
  if (!TEXT_ELEMENTS.has(field.element)) return null;
  if (type && !type.startsWith('{') && !TEXT_TYPES.has(type)) return null; // email, tel, number, password, file, tick boxes
  // Only the words a person reads (a plain label, aria-label or placeholder) say what a box holds.
  const words = ['label', 'aria-label', 'placeholder']
    .map((k) => field.attrs[k]).filter((v) => typeof v === 'string' && !v.startsWith('{')).join(' ');
  if (!words) return null;
  for (const { kind, re } of PICK_WORDS) {
    if (!re.test(words)) continue;
    if (kind === 'person' && NEW_PERSON.test(words)) continue;
    if (kind === 'place' && /\b(notes?|why|what|how|address)\b/i.test(words) && !/\b(time ?zone|zone)\b/i.test(words)) continue;
    return kind;
  }
  return null;
}

/** The words an allowlist or exemption line is matched on: the label, aria-label and placeholder, as written. */
export const shownWords = (field) => ['label', 'aria-label', 'placeholder']
  .map((k) => field.attrs[k]).filter((v) => typeof v === 'string').join(' · ');

const matches = (line, field) => line.file === field.file && line.match.test(shownWords(field));

/** Every field in src/. */
export function allFields() {
  return fieldFiles().flatMap((file) => fieldsIn(file, fs.readFileSync(path.join(ROOT, file), 'utf8')));
}

/**
 * Problems: a field that breaks a rule outside the shared parts, the exemptions and the allowlist (each allowlist line
 * covering at most its `count`); and `staleAllowed`, the allowlist lines that match fewer fields than their count.
 */
export function fieldProblems(fields = allFields()) {
  const problems = [];
  const used = new Map();
  for (const f of fields) {
    if (isShared(f.file)) continue;
    const rule = ruleBroken(f);
    if (!rule) continue;
    if (EXEMPT.some((x) => matches(x, f))) continue;
    const ok = ALLOWED.find((a) => a.rule === rule && matches(a, f) && (used.get(a) || 0) < (a.count || 1));
    if (ok) { used.set(ok, (used.get(ok) || 0) + 1); continue; }
    problems.push(`${f.file}:${f.line} <${f.element}> "${shownWords(f)}" breaks the ${rule} rule: ${ADVICE[rule]}`);
  }
  return { problems, staleAllowed: ALLOWED.filter((a) => (used.get(a) || 0) < (a.count || 1)) };
}

export const ADVICE = {
  time: 'pick a time from a time picker (TimePick), never type it into the browser\'s time box.',
  date: 'pick a date from the date picker (DatePicker or CalendarPopover, the MonthGrid picker), never type it or choose it from a drop-down of dates.',
  datetime: 'pick the day from the date picker and the time from a time picker.',
  place: 'pick a place or time zone with ZoneSearch.',
  currency: 'pick a currency from choices.',
  person: 'search and pick the person, client or organisation.',
};

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  if (process.argv.includes('--inventory')) {
    process.stdout.write(JSON.stringify(allFields().map((f) => ({ ...f, rule: isShared(f.file) ? null : ruleBroken(f) })), null, 1));
  } else {
    const { problems, staleAllowed } = fieldProblems();
    if (problems.length || staleAllowed.length) {
      for (const p of problems) console.error(`check-fields: ${p}`);
      for (const a of staleAllowed) console.error(`check-fields: ALLOWED's ${a.row} (${a.bug}, ${a.file}) matches nothing now: take it out of the list.`);
      process.exit(1);
    }
    console.log('check-fields: no field asks someone to type what they could pick, outside the listed bugs.');
  }
}
