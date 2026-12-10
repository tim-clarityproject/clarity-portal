// Cycle 29 (client), NEXT.md 9 Dec 17:22 slice 3 answer 8 and 18:22: C28-COMMIT-DAY the rest (the one commit-day
// control in Give difficult feedback, the Time audit, Get unstuck, the peak review and the inside Health Check), B323
// (every commit takes an optional time: Prepare, the After-action review and the Health Check's next step), FK7 (the
// browser's Back steps back inside the form tools), B338 (an open Time list never eats the next press), B322 and B331
// (the feedback script's need slot lower-cased, its curly apostrophe), B332 (no band under the saved script).
// Browser walk: tests/tools/c29-commits.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { commitOf } from '../../src/lib/draft6Tools/commitTodo.js';
import { emptyPrep, prepForm, prepRows, tidyPrep } from '../../src/lib/prepareConversation/model.js';
import { emptyReview, reviewContent, reviewRows, tidyReview } from '../../src/lib/afterAction/model.js';
import { tidyNextStep } from '../../src/lib/healthCheck/inside.js';
import { midSentence, scriptText } from '../../src/lib/feedback/model.js';
import { afterPress } from '../../src/components/design/afterPress.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- C28-COMMIT-DAY: the rest
const FIVE = [
  'src/pages/ToughConversationStep2Coaching.jsx',
  'src/pages/StopDoingAudit.jsx',
  'src/pages/getUnstuck/GetUnstuckTool.jsx',
  'src/pages/peakMoments/PeakMoments.jsx',
  'src/pages/healthCheckInside/HealthCheckInside.jsx',
];
test('C28-COMMIT-DAY: the five tools left on the month picker take the one commit-day control, with its Time', () => {
  for (const p of FIVE) {
    const s = src(p);
    assert.match(s, /import CommitDay from '(\.\.\/)?(\.\/)?(\.\.\/)?toolFocus\/CommitDay'/, p);
    const uses = s.match(/<CommitDay\b[\s\S]*?\/>/g) || [];
    assert.equal(uses.length, 1, `${p}: one commit-day control`);
    assert.match(uses[0], /onTime=/, `${p}: with its optional Time`);
  }
  // The commit's own month picker is gone: what's left of DatePicker is the moment's own dates, never the commit's.
  assert.doesNotMatch(src('src/pages/ToughConversationStep2Coaching.jsx'), /DatePicker|TimePick/);
  assert.doesNotMatch(src('src/pages/StopDoingAudit.jsx'), /DatePicker|TimePick/);
  assert.doesNotMatch(src('src/pages/getUnstuck/GetUnstuckTool.jsx'), /DatePicker|TimePick/);
  assert.doesNotMatch(src('src/pages/healthCheckInside/HealthCheckInside.jsx'), /<DatePicker/);
  assert.doesNotMatch(src('src/pages/peakMoments/PeakMoments.jsx'), /<DatePicker label="Which day\?" value=\{picked/);
  // The Time audit's Time stays picked, never typed (B272).
  assert.match(src('src/pages/StopDoingAudit.jsx'), /<CommitDay [^\n]*\bpickOnly\b/);
});

// ---------------------------------------------------------------- B323: every commit takes an optional time
test('B323: Prepare and the After-action review pass a Time to their commit', () => {
  assert.match(src('src/pages/prepareConversation/PrepareConversationTool.jsx'), /<BoxAndWhen [^\n]*time=\{plan\.whenTime\} onTime=/);
  assert.match(src('src/pages/afterAction/AfterActionTool.jsx'), /time=\{review\.changeTime\}\s*onTime=/);
});

test('B323: Prepare keeps the time with its day, in the to-do, the summary and the saved form', () => {
  const p = tidyPrep({ ...emptyPrep(), whenWhere: 'In the small room', whenOn: '2026-12-11', whenTime: '14:30' });
  assert.equal(p.whenTime, '14:30');
  assert.deepEqual(commitOf('prepare', p), { text: 'Have the conversation, In the small room', date: '2026-12-11', time: '14:30' });
  assert.equal(prepForm(p).when_time, '14:30');
  assert.equal(prepRows(p).find((r) => r.key === 'when').lines[0].text, '2026-12-11, 14:30, In the small room');
  // A time picked before the day waits for it; with no day it's never saved or shown.
  const early = tidyPrep({ whenTime: '09:00' });
  assert.equal(early.whenTime, '09:00');
  assert.equal(prepForm(early).when_time, null);
  assert.equal(commitOf('prepare', early).time, '');
  assert.equal(tidyPrep({ whenOn: '2026-12-11', whenTime: 'soon' }).whenTime, '');
  // A form saved before cycle 29 reads as before.
  assert.equal(tidyPrep({ when_on: '2026-12-11' }).whenTime, '');
  assert.equal(tidyPrep({ when_on: '2026-12-11', when_time: '08:15' }).whenTime, '08:15');
});

test('B323: the After-action review keeps the time with its day', () => {
  const r = tidyReview({ ...emptyReview(), change: 'Send the agenda two days before.', changeOn: '2026-12-14', changeTime: '08:00' });
  assert.deepEqual(commitOf('aar', r), { text: 'Send the agenda two days before', date: '2026-12-14', time: '08:00' });
  assert.equal(JSON.parse(reviewContent(r)).changeTime, '08:00');
  const row = reviewRows(r).find((x) => x.key === 'change');
  assert.deepEqual(row.lines[0], { text: 'Send the agenda two days before.', sub: '2026-12-14, 08:00' });
  assert.equal(JSON.parse(reviewContent({ ...r, changeOn: '' })).changeTime, null);
  assert.equal(reviewRows({ ...r, changeTime: '' }).find((x) => x.key === 'change').lines[0].sub, '2026-12-14');
});

test('B323: the inside Health Check’s next step keeps its time', () => {
  assert.deepEqual(tidyNextStep({ text: 'x', date: '2026-12-14', time: '10:15', todo: null }), { text: 'x', date: '2026-12-14', time: '10:15', todo: null });
  assert.deepEqual(tidyNextStep({ text: 'x', date: '', time: '10:15' }), { text: 'x', date: '', todo: null });
  assert.deepEqual(tidyNextStep({ text: 'x', date: '2026-12-14', time: '25:00' }), { text: 'x', date: '2026-12-14', todo: null });
  assert.deepEqual(commitOf('healthcheck', { text: 'Book an hour with Priya.', date: '2026-12-14', time: '10:15' }), { text: 'Book an hour with Priya', date: '2026-12-14', time: '10:15' });
});

// ---------------------------------------------------------------- FK7
test('FK7: the form tools take the browser’s Back one step at a time; the Daily plan waits for the redesign', () => {
  for (const p of ['src/pages/PlanMeeting.jsx', 'src/pages/InversionStep1Goal.jsx', 'src/pages/IfThenPlanning.jsx', 'src/pages/teamCheck/TeamCheckTool.jsx', 'src/pages/afterAction/AfterActionTool.jsx', 'src/pages/prepareConversation/PrepareConversationTool.jsx']) {
    assert.match(src(p), /<GuidedTool\s+browserBack\b/, p);
  }
  assert.doesNotMatch(src('src/pages/performance/PlanMyDay.jsx'), /browserBack/, '09:30’s hold');
  const g = src('src/components/design/GuidedTool.jsx');
  assert.match(g, /useGuideBack\(\{ enabled: browserBack && shown/);
  // Finish and × take the tool's entry off first, so the page's replace leaves Back as it was.
  assert.match(g, /guideBack\.leave\(\(\) => Promise\.resolve\(onFinish\?\.\(\)\)/);
  assert.match(g, /closeRef\.current = \(\) => \{ guideBack\.leave\(\(\) => onCloseRef\.current\?\.\(\)\); \}/);
  const h = src('src/components/design/guideBack.js');
  assert.match(h, /e\.state\?\.\[GUIDE_BASE\]/, 'only a Back onto the tool’s own page entry steps back');
});

// ---------------------------------------------------------------- B338
test('B338: a press elsewhere closes the Time list only after its click has landed', async () => {
  const listeners = {};
  const doc = {
    addEventListener: (k, fn) => { (listeners[k] ||= new Set()).add(fn); },
    removeEventListener: (k, fn) => { listeners[k]?.delete(fn); },
  };
  let ran = 0;
  afterPress(() => { ran += 1; }, doc);
  assert.equal(ran, 0, 'not at the press');
  for (const fn of [...(listeners.click || [])]) fn();
  assert.equal(ran, 0, 'not inside the click itself');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(ran, 1, 'just after the click');
  assert.equal(listeners.click.size, 0);
  // A cancelled press (a scroll on a phone) closes it too, once.
  afterPress(() => { ran += 1; }, doc);
  for (const fn of [...(listeners.pointercancel || [])]) fn();
  for (const fn of [...(listeners.click || [])]) fn();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(ran, 2);
  const t = src('src/components/design/TimePick.jsx');
  // Lead fix (cycle 29): it waits only while a press is still on its way down. A blur made inside a click (a row picked)
  // closes at once, so the next click on the box (opening it again) is never taken as the press to wait for.
  // Cycle 32: a readable typed time is handed over first (handOnPress), and only the closing waits.
  assert.match(t, /if \(open && pressing\.current && !taken\.current\) \{[^}]*handOnPress\([\s\S]*?afterPress\(/);
  assert.match(t, /addEventListener\('click', landed, true\)/);
});

// ---------------------------------------------------------------- B322, B331, B332
test('B322: the need slot reads mid-sentence, a request’s verb lower-cased, a name never', () => {
  assert.equal(scriptText({ need: 'Tell me by Tuesday if a filing will slip' }), 'So, what I need from you is tell me by Tuesday if a filing will slip.');
  assert.equal(scriptText({ need: 'To own the Thursday filing' }), 'So, what I need from you is to own the Thursday filing.');
  assert.equal(scriptText({ need: 'Jonah to own the Thursday filing' }), 'So, what I need from you is Jonah to own the Thursday filing.');
  assert.equal(midSentence('Chase to check it'), 'Chase to check it', 'a name stays');
  assert.equal(midSentence('I need it'), 'I need it');
  assert.equal(midSentence('CEO sign-off first'), 'CEO sign-off first');
});

test('B331: the live script’s “I’ve noticed” has a curly apostrophe on both screens', () => {
  for (const p of ['src/pages/ToughConversationStep1Feedback.jsx', 'src/pages/ToughConversationStep2Coaching.jsx']) {
    assert.match(src(p), /I’ve noticed\{' '\}/, p);
    assert.doesNotMatch(src(p), /I've noticed/, p);
  }
});

test('B332: the saved feedback page has no empty band under the script', () => {
  assert.match(src('src/pages/ToughConversationSummary.jsx'), /className="tc-script tc-script--sum"/);
  const css = src('src/styles/components.css');
  assert.match(css, /\.tc-script\.tc-script--sum \{\s*border-bottom: 0;\s*margin-bottom: 0;\s*\}/);
  assert.match(css, /\.tc-script\.tc-script--sum \+ \.plan-sum \{\s*margin-top: 0;\s*\}/);
});
