// The PDF's text with right-to-left names and emoji (the break-it tester, 30 Nov): a number beside an Arabic or
// Hebrew name never turns round ("17." never "71."), and the right-to-left words are read as a whole, right to
// left, inside a line that stays left to right (src/lib/pdf/text.js, bidiUnits). Run with npm run test:healthcheck.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bidiUnits, graphemes } from '../../src/lib/pdf/text.js';

const drawn = (s) => bidiUnits(graphemes(s)).map((u) => ({ t: u.gs.join(''), rtl: u.rtl }));

test('text with no right-to-left letters is one unit, as written', () => {
  assert.deepEqual(drawn('17. Data platform'), [{ t: '17. Data platform', rtl: false }]);
});

test('the key: a number before an Arabic or Hebrew name stays first, and never shares a run with the name', () => {
  const units = drawn('17. منصة البيانات');
  assert.equal(units.slice(0, 4).map((u) => u.t).join(''), '17. ');
  assert.ok(units.slice(0, 4).every((u) => !u.rtl));
  assert.deepEqual(units.slice(4), [{ t: 'منصة البيانات', rtl: true }]);
  const he = drawn('4. פלטפורמת נתונים');
  assert.equal(he[0].t, '4');
  assert.deepEqual(he[he.length - 1], { t: 'פלטפורמת נתונים', rtl: true });
});

test('a number inside right-to-left words keeps its digits in order, and the pieces are read right to left', () => {
  const units = drawn('خطة 2027 للنمو');
  assert.deepEqual(units, [{ t: ' للنمو', rtl: true }, { t: '2027', rtl: false }, { t: 'خطة ', rtl: true }]);
});

test('left-to-right words after right-to-left ones stay where they are', () => {
  const units = drawn('שלום team');
  assert.deepEqual(units[0], { t: 'שלום', rtl: true });
  assert.equal(units.slice(1).map((u) => u.t).join(''), ' team');
});
