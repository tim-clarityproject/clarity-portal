// B415 (cycle 34): the portal faults coach-screens found once its stale screens were brought up to the decided ones,
// each held here as it was fixed (the browser check is coach-screens itself, tests/coach/ui.mjs through
// tests/suites/run-suites.mjs, every group at 1440 and 400).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BUSY_WORDS } from '../../src/lib/coach/googleBusy.js';
import { CURRENCY_OPTIONS } from '../../src/lib/agreements/currency.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

test('the calendar arrows: the square keeps no sides, over buttons.css’ outline padding', () => {
  assert.match(read('src/components/design/blocks.css'), /\.ds-btn\.ds-btn--square:not\(#_\) \{\s*width: var\(--btn-h\);\s*padding: 0 !important;/);
});

test('My calendars’ help under Google’s calendars is one sentence, its second behind the ⓘ (coach rule 23)', () => {
  assert.equal(BUSY_WORDS.others.split('. ').length, 1);
  assert.ok(BUSY_WORDS.others.endsWith('.'));
  assert.equal(BUSY_WORDS.othersMore, 'The portal never changes these calendars.');
  assert.match(read('src/pages/coach/googleCalendars.jsx'), /<SentenceInfo lines=\{\[BUSY_WORDS\.othersMore\]\}/);
});

test('Book a call: one length is said, never a one-part switch; a poll’s five lengths are answer boxes, not forced pills', () => {
  assert.match(read('src/pages/coach/BookCall.jsx'), /lengthChoices\.length === 1\s*\n?\s*\? <><span className="cc-field-label">How long\?<\/span>/);
  assert.doesNotMatch(read('src/pages/coach/calendarPick.jsx'), /label="How long\?" form="pills"/);
});

test('a lead’s currency reads as every currency choice does ("Pounds, GBP")', () => {
  assert.equal(CURRENCY_OPTIONS.find((o) => o.value === 'GBP').label, 'Pounds, GBP');
  const lead = read('src/pages/coach/LeadPage.jsx');
  assert.match(lead, /options=\{CURRENCY_OPTIONS\}/);
  assert.match(lead, /words=\{currencyLabel\(lead\.currency \|\| 'GBP'\)\}/);
});

test('Leads’ list carries B258’s choosing class itself, so the tick gets its column', () => {
  assert.match(read('src/pages/coach/Leads.jsx'), /className=\{`cc-plist cc-lead-rows\$\{picking \? ' cc-picking' : ''\}`\}/);
});

test('Finances: no "£0/month" over an empty list, and a monthly figure is spoken "per month"', () => {
  const fin = read('src/pages/coach/Finances.jsx');
  assert.match(fin, /aside=\{businessRows\.length \? <MonthlyFigure/);
  assert.match(fin, /replace\('\/month', ' per month'\)/);
});

test('boxes side by side stay level: a custom repeat’s Every and its unit, a session’s What happened? and Length', () => {
  // B477 (cycle 35): a custom repeat's Every is now a Stepper on its own line above its unit (picked, never typed), so
  // there is no typed box beside the unit to line up; the feet rule stays for the other boxes side by side.
  assert.match(read('src/pages/coach/calendarPanels.jsx'), /<Stepper label="Every"/);
  assert.match(read('src/pages/coach/coach.css'), /\.cc-two\.cc-two--feet \{ align-items: end; \}/);
  assert.match(read('src/pages/coach/sessions.css'), /\.cc-ses-top \{ grid-template-rows: none; align-items: end; \}/);
});

test('tap areas never meet: Settings › Booking’s help ⓘ, the currency’s Edit, Quick add under a square, Contacts’ Clear', () => {
  const coach = read('src/pages/coach/coach.css');
  assert.match(coach, /\.cc-field \+ \.cc-note\[data-help\] \{ margin-top: var\(--space-px12\); \}/);
  assert.match(coach, /\.cc-note > \.ds-title-end:has\(\.ds-guide-i--end\) \+ \.cc-inline-link/);
  assert.match(read('src/pages/coach/engagement.css'), /\[data-action="edit-currency"\]::after \{ content: ''; position: absolute;[^}]*width: var\(--tap-min\); height: var\(--tap-min\)/);
  assert.match(read('src/components/design/blocks.css'), /\.ds-card-head:has\(\.ds-addsq\) \+ \.ds-qa \{ margin-top:/);
  assert.match(read('src/pages/coach/network.css'), /\.cc-net-ctl \+ \.ds-card-head:has\(\.ds-addsq\) \{ padding-top: var\(--space-3\); \}/);
});

test('choosing to-dos on a phone keeps the row’s own grid, the round tick in the tick box’s place', () => {
  assert.match(read('src/pages/coach/coach.css'), /\.cc-picking \.cc-pick-row:not\(\.cc-todo-row\) \{ display: grid;/);
  assert.doesNotMatch(read('src/pages/coach/todos.css'), /\.cc-picking \.cc-pick-row \.cc-todo\.ds-todo \{ grid-template-columns: minmax\(0, 1fr\); \}/);
});

test('a phone’s tap areas: the chart help and its switch, a list’s Client box and Add heading; a Back’s chevron on the edge', () => {
  assert.match(read('src/pages/coach/finances.css'), /\.ds-card-head:has\(\.ds-explain-link\) \+ \.fin-ctl \{ margin-top:/);
  assert.match(read('src/pages/coach/todos.css'), /\.cc-list-client \{ margin-bottom: var\(--space-2\); \}/);
  assert.match(read('src/components/design/blocks.css'), /\.ds-more > \.ds-chevron-line:first-child:has\(\.ds-more-back\) \{ margin-left: calc\(-1 \* var\(--chev-left-inset\)\); \}/);
});
