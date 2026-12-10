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

test('B166: the claim’s line says where the filed next step is', async () => {
  const { stepsFiledLine } = await import('../../src/lib/guest/claimRules.js');
  const words = (d) => ({ '2026-12-10': 'Thu 10 Dec' }[d] || d);
  assert.equal(stepsFiledLine({ count: 1, first_day: '2026-12-09' }, '2026-12-09', words), 'Your next step is on today’s list.');
  assert.equal(stepsFiledLine({ count: 3, first_day: '2026-12-09' }, '2026-12-09', words), 'Your next steps are on today’s list.');
  // Since 166 (B296, cycle 27) a day within the week is named by its weekday: "Thursday's list".
  assert.equal(stepsFiledLine({ count: 1, first_day: '2026-12-10' }, '2026-12-09', words), 'Your next step is on Thursday’s list.');
  assert.equal(stepsFiledLine(null, '2026-12-09'), null);
  assert.equal(stepsFiledLine({ count: 0, first_day: null }, '2026-12-09'), null);
});

test('B162, B161: a first step’s Strategy is never guessed, None of these and no plan file it on its day', async () => {
  const { NONE_OF_THESE, stepStrategy, strategyChoices, ownDayToast, STRATEGY_NEEDED } = await import('../../src/lib/performance/commitQuestions.js');
  const mine = [{ value: 's1', label: 'Write the thesis before every trade' }, { value: 's2', label: 'Protect Sunday evenings' }];
  // B378 (cycle 31): optional, so nothing picked is the same as None of these (never held, never guessed).
  assert.deepEqual(stepStrategy(undefined, mine), { strategyId: null, own: true }, 'nothing picked: nothing pre-filled, on its day');
  assert.deepEqual(stepStrategy('gone', mine), { strategyId: null, own: true }, 'a Strategy no longer there is never kept');
  assert.deepEqual(stepStrategy('s2', mine), { strategyId: 's2', own: false });
  assert.deepEqual(stepStrategy(NONE_OF_THESE, mine), { strategyId: null, own: true });
  assert.deepEqual(stepStrategy(undefined, []), { strategyId: null, own: true }, 'no plan: on its day (B161)');
  assert.deepEqual(strategyChoices(mine).map((o) => o.label), ['Write the thesis before every trade', 'Protect Sunday evenings', 'None of these']);
  assert.equal(ownDayToast('2026-12-09', '2026-12-09'), 'Added to today.');
  assert.equal(ownDayToast(null, '2026-12-09'), 'Added to today.');
  assert.equal(ownDayToast('2026-12-10', '2026-12-09', () => 'Thu 10 Dec'), 'Added to Thu 10 Dec.');
  assert.equal(STRATEGY_NEEDED, 'Choose a Strategy, or None of these, to carry on.');
});

test('B164: each area’s own question is drafted, shown only once approved', async () => {
  const { AREA_QUESTIONS, AREA_QUESTIONS_APPROVED, rateQuestion } = await import('../../src/lib/lifeBalance/words.js');
  const { STANDARD_AREAS } = await import('../../src/lib/wheelOfLife.js');
  for (const a of STANDARD_AREAS) {
    assert.match(AREA_QUESTIONS[a.key], /^How[’ ].* right now\?$/, a.key);
    assert.doesNotMatch(AREA_QUESTIONS[a.key], /financial and money|romance and partner|physical environment/);
  }
  assert.equal(rateQuestion({ key: 'financial' }, true), 'How are your money and finances right now?');
  assert.equal(rateQuestion({ key: 'own_x1', label: 'Travel' }, true), 'How’s travel right now?');
  if (!AREA_QUESTIONS_APPROVED) assert.equal(rateQuestion({ key: 'financial' }), 'How’s financial and money right now?', 'the built question until Claude approves');
});

test('a closed link offers "Email Alex for a new link", never a dead end', async () => {
  const { newLinkAsk } = await import('../../src/lib/guest/rules.js');
  assert.deepEqual(newLinkAsk({ coachName: 'Alex Morgan', coachEmail: 'alex@example.com', tool: 'Give difficult feedback' }), {
    label: 'Email Alex for a new link', mail: 'mailto:alex@example.com?subject=A%20new%20link%20for%20Give%20difficult%20feedback',
  });
  assert.equal(newLinkAsk({ coachName: 'Alex' }), null);
});
