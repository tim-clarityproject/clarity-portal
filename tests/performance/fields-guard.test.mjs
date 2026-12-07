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
import { ALLOWED, EXEMPT, fieldProblems, fieldsIn, ruleBroken } from '../../scripts/check-fields.mjs';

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

test('the shared parts may use the raw boxes they are built on', () => {
  assert.deepEqual(problems('const A = (p) => <input type={p.type} />;', 'src/components/design/TextField.jsx'), []);
  assert.deepEqual(problems('const A = () => <select />;', 'src/pages/coach/WeekHours.jsx'), []);
});

test('an allowlisted file can’t gain a second field like its old one: each line covers only its count', () => {
  const line = ALLOWED.find((a) => a.file === 'src/pages/coach/todoParts.jsx');
  const one = '<TextField label="Time, if it has one" type="time" />';
  assert.equal(fieldProblems(fieldsIn(line.file, `const A = () => <>${one}</>;`)).problems.length, 0);
  assert.equal(fieldProblems(fieldsIn(line.file, `const A = () => <>${one}${one}</>;`)).problems.length, 1);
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
