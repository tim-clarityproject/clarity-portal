// One Copy that copies everything the other person needs (Tim, 7 Dec, 20:18, NEXT.md): a link with its code, a booking
// link with its note, recovery codes all together; no screen has two Copy buttons for one job. The words here; the
// browser half, pressing the only Copy on each screen and reading the clipboard, is tests/coach/copy-whole.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bookingLinkText } from '../../src/lib/coach/calendar.js';
import { codesForCopy, showRecoveryCode } from '../../src/lib/signIn/coachAuth.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('a single-use booking link copies with its note', () => {
  assert.equal(bookingLinkText({ call_name: 'Discovery call' }, 'https://portal.test/book/l/abc', 'Dr Tim Dutton'), 'Book your Discovery call with Dr Tim Dutton: https://portal.test/book/l/abc It works once.');
  assert.equal(bookingLinkText({ purpose: 'Coaching session' }, 'u'), 'Book your Coaching session: u It works once.');
});

test('recovery codes copy all ten together', () => {
  const codes = Array.from({ length: 10 }, (_, i) => `ABCD-EFG${i}`);
  const text = codesForCopy(codes);
  assert.equal(text.split('\n').length, 10);
  for (const c of codes) assert.ok(text.includes(showRecoveryCode(c)), c);
});

test('no screen keeps a second Copy for half the job', () => {
  const send = read('src/pages/coach/SendTool.jsx');
  assert.doesNotMatch(send, /Copy the access code/, 'Send a tool: no row-level Copy for the code');
  assert.doesNotMatch(send, /GUEST_WORDS\.codeOnce/, 'Send a tool: no explaining line');
  assert.match(send, /GUEST_WORDS\.copyBoth/);
  const partner = read('src/pages/coach/PartnerApp.jsx');
  assert.doesNotMatch(partner, /copy\(made\.link\)|copy\(made\.code\)/, 'a partner’s link: one Copy for the link and code');
  assert.match(partner, /GUEST_WORDS\.copyBoth/);
  // The partner is named as the sender, as a coach's guest link names its coach (cycle 4).
  assert.match(partner, /linkAndCodeText\(\{[^}]*fromName: me\?\.full_name/);
  assert.match(read('src/pages/coach/CoachApp.jsx'), /<PartnerApp me=\{role\.coach\} \/>/);
  const book = read('src/pages/coach/BookCall.jsx');
  assert.match(book, /l\.id !== made\?\.id/, 'a booking link just made is copied once, never again from the list under it');
  assert.match(book, /bookingLinkText\(/);
});
