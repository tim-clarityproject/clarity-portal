// Typed answers waiting for their pause are sent when a box loses focus or the page is hidden (Tim, 3 Dec, Part 4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isTypingPart, sendWaitingFor } from '../../src/lib/sendWaiting.js';

test('a box, a text area and an editable part are typing parts; ticks, switches and buttons are not', () => {
  assert.equal(isTypingPart({ tagName: 'TEXTAREA' }), true);
  assert.equal(isTypingPart({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(isTypingPart({ tagName: 'INPUT', type: 'email' }), true);
  assert.equal(isTypingPart({ tagName: 'INPUT' }), true);
  assert.equal(isTypingPart({ tagName: 'DIV', isContentEditable: true }), true);
  for (const type of ['checkbox', 'radio', 'button', 'range']) assert.equal(isTypingPart({ tagName: 'INPUT', type }), false, type);
  assert.equal(isTypingPart({ tagName: 'BUTTON' }), false);
  assert.equal(isTypingPart(null), false);
});

test('leaving a box or hiding the page sends; showing the page or leaving a button does not', () => {
  assert.equal(sendWaitingFor({ type: 'focusout', target: { tagName: 'TEXTAREA' } }), 'blur');
  assert.equal(sendWaitingFor({ type: 'focusout', target: { tagName: 'BUTTON' } }), null);
  assert.equal(sendWaitingFor({ type: 'visibilitychange' }, { visibilityState: 'hidden' }), 'hidden');
  assert.equal(sendWaitingFor({ type: 'visibilitychange' }, { visibilityState: 'visible' }), null);
  assert.equal(sendWaitingFor({ type: 'click' }, { visibilityState: 'hidden' }), null);
});

test('the Daily review, Daily plan, weekly debrief and monthly review each send what waits on leaving a box or the screen', () => {
  for (const [file, send] of [['ReviewMyDay', 'sendAnswers'], ['PlanMyDay', 'sendAnswers'], ['WeeklyDebrief', 'sendAnswers'], ['CheckIn', 'send']]) {
    const src = readFileSync(new URL(`../../src/pages/performance/${file}.jsx`, import.meta.url), 'utf8');
    assert.ok(src.includes(`useSendWaiting(() => { if (waiting.current) ${send}(); });`), file);
    assert.ok(/window\.addEventListener\('pagehide'/.test(src), `${file} still keeps what waits on pagehide`);
  }
});
