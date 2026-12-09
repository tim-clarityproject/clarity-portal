// The fields guard (refine loop, 7 Dec 2026; NEXT.md "7 Dec, 18:55", item 3) and its lasting check,
// scripts/check-fields.mjs, which the build runs: nothing typed that could be picked. A raw time, date or date-and-time
// box, or a free-text box for a place, time zone, currency or person, fails outside the shared parts; the fields that
// broke it on 7 Dec are listed with their FIELDS.md row and bug, and that list can only shrink.
//
// Run with npm run test:performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALLOWED, EXEMPT, fieldProblems, fieldsIn, offersDates, ruleBroken } from '../../scripts/check-fields.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const rules = (src, file = 'src/pages/coach/New.jsx') => fieldsIn(file, src).map(ruleBroken);
const problems = (src, file = 'src/pages/coach/New.jsx') => fieldProblems(fieldsIn(file, src)).problems;

test('a raw time, date or date-and-time box fails, on an <input> or a TextField', () => {
  assert.deepEqual(rules('const A = () => <input type="time" />;'), ['time']);
  assert.deepEqual(rules('const A = () => <TextField label="Starts" type="time" step={900} />;'), ['time']);
  assert.deepEqual(rules('const A = () => <TextField label="Its day" type="date" />;'), ['date']);
  assert.deepEqual(rules('const A = () => <input type="datetime-local" />;'), ['datetime']);
  assert.deepEqual(rules('const A = () => <input type={kind === \'date\' ? \'date\' : \'text\'} />;'), ['date']);
  assert.equal(problems('const A = () => <TextField label="Starts" type="time" />;').length, 1);
});

test('a free-text box for a place, time zone, currency or person fails', () => {
  assert.deepEqual(rules('const A = () => <TextField label="Time zone" />;'), ['place']);
  assert.deepEqual(rules('const A = () => <TextBox label="Which city?" />;'), ['place']);
  assert.deepEqual(rules('const A = () => <input placeholder="Airport" />;'), ['place']);
  assert.deepEqual(rules('const A = () => <TextField label="Currency" />;'), ['currency']);
  assert.deepEqual(rules('const A = () => <TextField label="Which client?" />;'), ['person']);
  assert.deepEqual(rules('const A = () => <TextBox lines="one" label="Which organisation?" />;'), ['person']);
});

test('boxes that only the person can fill in pass: names and contacts for someone new, emails, numbers, words', () => {
  for (const src of [
    '<TextField label="Their name" />', '<TextField label="What’s their email?" type="email" />',
    '<TextField label="Client’s phone" type="tel" />', '<TextBox label="What went well today?" />',
    '<TextField label="Sessions" inputMode="numeric" />', '<input type="file" />', '<input type="checkbox" />',
    '<ZoneSearch label="Time zone" />', '<DatePicker label="Its day" />', '<TimePick label="Starts" />',
  ]) assert.deepEqual(rules(`const A = () => ${src};`).filter(Boolean), [], src);
});

test('a drop-down of dates is a raw date box (R3): a <select> or Dropdown offering days fails, other drop-downs pass', () => {
  assert.deepEqual(rules('const A = ({ days }) => <select aria-label="Which day?">{days.map((d) => <option key={d} value={d}>{dayLabel(d)}</option>)}</select>;'), ['date']);
  assert.deepEqual(rules('const A = () => <select><option value="2026-12-17">Thu 17 Dec</option><option value="2026-12-18">Fri 18 Dec</option></select>;'), ['date']);
  assert.deepEqual(rules('const A = () => <Dropdown label="Which day?" options={days.map((d) => ({ value: d, label: dayWords(d) }))} />;'), ['date']);
  assert.deepEqual(rules('const A = () => <Dropdown label="When?" options={dayOptions} />;'), ['date']);
  assert.equal(problems('const A = () => <Dropdown label="Which day?" options={next.map((d) => ({ value: d, label: dayKeyWords(d) }))} />;').length, 1);
  for (const src of [
    '<Dropdown label="List" options={lists.map((l) => ({ value: l.id, label: l.name }))} />',
    '<Dropdown label="How long?" options={minuteOptions} />',
    '<select aria-label="Starts">{QUARTERS.map((t) => <option key={t}>{t}</option>)}</select>',
    '<Dropdown label="Started" value={dates.started} options={monthOptions(\'s\', dates.started)} />',
    '<DatePicker label="Which day?" format={(k) => dayWords(k)} />',
  ]) assert.deepEqual(rules(`const A = () => ${src};`).filter(Boolean), [], src);
  assert.equal(offersDates({ element: 'Choice', offers: 'dayLabel(d)' }), false, 'day chips (answer boxes) are a pick, not a drop-down');
});

test('the shared parts may use the raw boxes they are built on', () => {
  assert.deepEqual(problems('const A = (p) => <input type={p.type} />;', 'src/components/design/TextField.jsx'), []);
  assert.deepEqual(problems('const A = () => <select />;', 'src/pages/coach/WeekHours.jsx'), []);
});

test('an allowlisted file can’t gain a second field like its old one: each line covers only its count', () => {
  // Book a call's own place box went into the one-box Where? (NEXT.md 9 Dec 18:22); the engagement's is still a line.
  const line = ALLOWED.find((a) => a.file === 'src/pages/coach/engagementParts.jsx' && a.rule === 'place');
  const one = '<TextBox lines="one" label="Where is it?" />';
  assert.equal(fieldProblems(fieldsIn(line.file, `const A = () => <>${one}</>;`)).problems.length, 0);
  assert.equal(fieldProblems(fieldsIn(line.file, `const A = () => <>${one}${one}</>;`)).problems.length, 1);
});

test('T4: no time box is allowed anywhere any more (F1 to F3 take TimePick), so a raw time box fails in every file', () => {
  assert.deepEqual(ALLOWED.filter((a) => a.rule === 'time'), []);
  for (const file of ['src/pages/coach/calendarPanels.jsx', 'src/pages/coach/sessionParts.jsx', 'src/pages/coach/SessionPage.jsx', 'src/pages/coach/BookCall.jsx']) {
    assert.equal(fieldProblems(fieldsIn(file, 'const A = () => <TextField label="Starts" type="time" />;')).problems.length, 1, file);
  }
});

test('every allowlist line names its FIELDS.md row and its bug, and every exemption its reason', () => {
  const fieldsMd = fs.readFileSync(path.join(ROOT, 'FIELDS.md'), 'utf8');
  for (const a of ALLOWED) {
    assert.match(a.bug, /^B-F\d+$/, a.row);
    for (const row of a.row.split(', ')) assert.ok(fieldsMd.includes(`| ${row} |`), `${row} is in FIELDS.md`);
    assert.ok(['time', 'date', 'datetime', 'place', 'currency', 'person'].includes(a.rule));
  }
  for (const x of EXEMPT) assert.ok(x.why && x.why.length > 20, x.file);
});

test('the whole portal: no new field asks someone to type what they could pick, and no allowlist line is stale', () => {
  const { problems: found, staleAllowed } = fieldProblems();
  assert.deepEqual(found, []);
  assert.deepEqual(staleAllowed.map((a) => `${a.row} ${a.bug}`), []);
});
