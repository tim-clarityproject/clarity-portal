// B179 (sweep slice 3): a session's "How long was it?" was one part (the engagement's 60) drawn as a black block, so
// 45 or 75 minutes couldn't be recorded. The taps come with Other (any 15-minute length), and one started offers the
// usual lengths too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LENGTHS, otherLengths, sessionLengthChoices } from '../../src/lib/coach/engagementForm.js';

test('a started session offers the usual lengths and the engagement’s, never one part', () => {
  assert.deepEqual(sessionLengthChoices([60], 60, { started: true }), { taps: [30, 45, 60, 90, 120], other: false, canOther: true });
  assert.ok(sessionLengthChoices([60], 60, { started: true }).taps.length > 1);
});

test('one not yet started offers its engagement’s lengths, with Other after them', () => {
  assert.deepEqual(sessionLengthChoices([60], 60), { taps: [60], other: false, canOther: true });
  assert.deepEqual(sessionLengthChoices([60, 90], 75), { taps: [60, 90], other: true, canOther: true });
  // Before 118: 30, 60 and 90 only, still more than one part, and no Other.
  assert.deepEqual(sessionLengthChoices([60], 60, { wide: false }), { taps: [30, 60, 90], other: false, canOther: false });
});

test('75 minutes is recorded through Other’s 15-minute picker', () => {
  const { taps, other } = sessionLengthChoices([60], 75, { started: true });
  assert.equal(other, true);
  assert.ok(otherLengths(75).includes(75) && !taps.includes(75));
  assert.ok(otherLengths().every((m) => m % 15 === 0 && !LENGTHS.includes(m)));
});

test('the session page draws SessionLength, with Other, never lengthOptions’ one-part switch', () => {
  const page = readFileSync(new URL('../../src/pages/coach/SessionPage.jsx', import.meta.url), 'utf8');
  const parts = readFileSync(new URL('../../src/pages/coach/sessionParts.jsx', import.meta.url), 'utf8');
  assert.match(page, /<SessionLength [^>]*started=\{started\}/);
  assert.doesNotMatch(page, /options=\{lengthOptions\(offer\.lengths\)\}/);
  assert.match(parts, /\{ value: 'other', label: 'Other' \}/);
  assert.match(page, /wide=\{offer\.wide\}/);
});
