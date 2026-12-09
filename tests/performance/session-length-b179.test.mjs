// B179 (sweep slice 3): a session's "How long was it?" was one part (the engagement's 60) drawn as a black block, so
// 45 or 75 minutes couldn't be recorded. The taps come with Other (any 15-minute length), and one started offers the
// usual lengths too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LENGTHS, lengthMenu, otherLengths, sessionLengthChoices } from '../../src/lib/coach/engagementForm.js';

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

test('the session page draws SessionLength, the one Length menu (cycle 25), never lengthOptions’ one-part switch', () => {
  const page = readFileSync(new URL('../../src/pages/coach/SessionPage.jsx', import.meta.url), 'utf8');
  const parts = readFileSync(new URL('../../src/pages/coach/sessionParts.jsx', import.meta.url), 'utf8');
  assert.match(page, /<SessionLength [^>]*wide=\{offer\.wide\}/);
  assert.doesNotMatch(page, /options=\{lengthOptions\(offer\.lengths\)\}/);
  assert.match(parts, /label="Length"/);
});

// Cycle 25 (NEXT.md 9 Dec 08:22 answer 4): one "Length" drop-down at every size: the engagement's lengths first, then
// 30, 45, 60, 75, 90, 120 minutes, then "Other…" (the 15-minute picker). Never typed.
test('the Length menu: the engagement’s lengths first, then the usual ones, then Other…', () => {
  const { options } = lengthMenu([50, 60], 60);
  assert.deepEqual(options.map((o) => o.value), ['50', '60', '30', '45', '75', '90', '120', 'other']);
  assert.equal(options.at(-1).label, 'Other…');
  assert.equal(options.find((o) => o.value === '75').label, '1 hour 15 minutes');
  // A length saved through Other is listed after the engagement's, so it shows chosen.
  assert.deepEqual(lengthMenu([60], 105).options.map((o) => o.value).slice(0, 2), ['60', '105']);
  // Before 118: 30, 60 and 90 only, no Other.
  assert.deepEqual(lengthMenu([60], 60, { wide: false }).options.map((o) => o.value), ['60', '30', '90']);
});
test('Add session and the session page share the one Length menu, never pills', () => {
  const parts = readFileSync(new URL('../../src/pages/coach/sessionParts.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(parts, /label="How long is it\?" form="pills"/);
  assert.match(parts, /<SessionLength lengths=\{offer\.lengths\}/);
});
test('a late-cancelled session never asks its length', () => {
  const page = readFileSync(new URL('../../src/pages/coach/SessionPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /choice !== 'late_cancel' && <SessionLength/);
  assert.match(page, /session\.outcome !== 'late_cancel' && <Detail label="How long was it\?">/);
});
