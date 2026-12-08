// Click the thing to edit the thing (NEXT.md 8 Dec 12:45; cycle 7, h3): the guard scripts/check-edit-in-place.mjs,
// which the build runs. Every value shown on the lead's and the client's page edits where it shows, or is listed
// read-only with its reason; the list only shrinks; and each page's title is edited in place.
//
// Run with npm run test:performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkAll, detailsIn, pageProblems, READ_ONLY, staleReadOnly } from '../../scripts/check-edit-in-place.mjs';

test('the lead and client pages pass today', () => {
  assert.deepEqual(checkAll(), []);
});

test('a shown value with no editor fails, unless it is read-only with a reason', () => {
  const src = 'const A = () => <PageOpening title={<EditTitle value="x" />} />; <Detail label="Email" edit><EditCell /></Detail><Detail label="Phone">{p}</Detail>';
  const got = pageProblems('src/pages/coach/New.jsx', src, { readOnly: [] });
  assert.equal(got.length, 1);
  assert.match(got[0], /"Phone" is shown with no editor/);
  assert.deepEqual(pageProblems('src/pages/coach/New.jsx', src, { readOnly: [{ file: 'src/pages/coach/New.jsx', label: 'Phone', reason: 'test' }] }), []);
});

test('a title that is plain words fails', () => {
  const got = pageProblems('src/pages/coach/New.jsx', '<PageOpening title={lead.name} />', { readOnly: [] });
  assert.match(got.join(' '), /title isn't edited in place/);
});

test('labels in braces are read, and edit is seen', () => {
  const d = detailsIn('<Detail label={PRICE_LABELS[u]} edit>x</Detail>\n<Detail label="Kind">y</Detail>');
  assert.deepEqual(d.map((x) => [x.label, x.edit]), [['PRICE_LABELS[u]', true], ['Kind', false]]);
});

test('every read-only value says why, and a stale line fails', () => {
  for (const r of READ_ONLY) assert.ok(r.reason && r.reason.length > 20, `${r.label} needs a reason`);
  assert.equal(staleReadOnly({ 'a.jsx': '<Detail label="B" edit />' }, [{ file: 'a.jsx', label: 'B', reason: 'x' }]).length, 1);
});
