// Cycle 8 (guest): C7-T6 the guest's script and one Copy, C7-T11 the coach for a guest, C7-T12 the email from the link
// masked and the code box that takes a paste (NEXT.md 8 Dec 17:22 §3.5, §3.7, §3.8).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeFromPaste, guestTalk, healthCheckCoachLine, maskEmail } from '../../src/lib/guest/rules.js';
import { scriptCopyText, scriptText } from '../../src/lib/feedback/model.js';

test('C7-T12: the link’s email shows masked, the first character, three dots and the whole domain', () => {
  assert.equal(maskEmail('jordan.price@example.com'), 'j•••@example.com');
  assert.equal(maskEmail('  Ana@Example.org '), 'A•••@Example.org');
  assert.equal(maskEmail('é@example.com'), 'é•••@example.com');
  assert.equal(maskEmail(''), '');
  assert.equal(maskEmail('not an email'), '');
});

test('C7-T12: the code box takes the code alone or the coach’s whole message', () => {
  assert.equal(codeFromPaste('KM7Q2P'), 'KM7Q2P');
  assert.equal(codeFromPaste(' km7q2p\n'), 'KM7Q2P');
  assert.equal(codeFromPaste('KM7-Q2P'), 'KM7Q2P');
  assert.equal(codeFromPaste('Your access code: KM7Q2P'), 'KM7Q2P');
  assert.equal(codeFromPaste('Here is the link https://example.com/g/abc and the code is KM7Q2P. See you Tuesday'), 'KM7Q2P');
  assert.equal(codeFromPaste('Hi Jordan, link below, then 4XR9TB to open it'), '4XR9TB');
  assert.equal(codeFromPaste('hello'), '', 'nothing that fits: typing still works');
});

test('C7-T11: "Want to talk this through with Alex?" only when the coach can be reached', () => {
  const key = '0b5f7d36-6b1c-4c9b-9d8e-2b7a3f9b1c11';
  assert.deepEqual(guestTalk({ coachName: 'Alex Morgan', coachEmail: 'alex@example.com', bookKey: key, subject: 'Prepare for a difficult conversation' }), {
    line: 'Want to talk this through with Alex?',
    mail: 'mailto:alex@example.com?subject=Prepare%20for%20a%20difficult%20conversation',
    book: `/book/${key}`,
  });
  assert.equal(guestTalk({ coachName: 'Alex', coachEmail: 'alex@example.com' }).book, '');
  assert.equal(guestTalk({ coachName: 'Alex', bookKey: key }).mail, '');
  assert.equal(guestTalk({ coachName: 'Alex' }), null, 'no line that leads nowhere');
  assert.equal(guestTalk({ coachEmail: 'alex@example.com' }), null, 'no coach, no line');
  assert.equal(guestTalk({ coachName: 'Alex', bookKey: 'not-a-key' }), null);
});

test('C7-T11: the Health Check’s results line, only when shared with the coach', () => {
  assert.equal(healthCheckCoachLine('Alex Morgan'), 'Alex has your results and will be in touch to talk them through.');
  assert.equal(healthCheckCoachLine('Alex', false), null);
  assert.equal(healthCheckCoachLine(''), null);
});

test('C7-T6: Copy script copies the script, the questions and when, only what was answered', () => {
  const f = { observation: 'the reports have come in late', impact: 'the team can’t plan', need: 'them by 10 on Monday', customQuestion: 'What’s getting in the way?', whenWhere: 'Thursday at 4' };
  const text = scriptCopyText(f);
  assert.ok(text.startsWith(scriptText(f)));
  assert.match(text, /\n\nThe questions you’ll ask\nWhat’s getting in the way\?\n\nWhen and where\n.*Thursday at 4/);
  assert.equal(scriptCopyText({ observation: 'late reports' }), 'I’ve noticed late reports.');
  assert.equal(scriptCopyText({}), '');
});
