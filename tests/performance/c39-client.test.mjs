// Cycle 39, helper client: B533 (the feedback script never doubles a stop after a typed "?"), B534 (dayLabel's year is
// the app day's, never the device's) and B532 (the sprint's Log by switch is measured against the head's room). The
// browser checks are tests/c39/client.mjs (suite c39-client).
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { endSentence, scriptCopyText, scriptText, stopAfter } from '../../src/lib/feedback/model.js';
import { setAppDayZone } from '../../src/lib/time/appDay.js';
import { setShownZone } from '../../src/lib/time/shownZone.js';
import { dayLabel, todayKey } from '../../src/components/design/dates.js';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

test('B533: a need asked as a question ends with its "?", never "?."', () => {
  const f = { observation: 'The Thursday handover has run 20 minutes late three weeks running', impact: 'The night team leaves late', need: 'Can we agree the handover starts at 07:30 sharp from next week?' };
  const s = scriptText(f);
  // B579 (cycle 41; NEXT.md 11 Dec 05:22 answer 11): the modal now reads lower case mid-sentence ("is can we …").
  assert.ok(s.endsWith('So, what I need from you is can we agree the handover starts at 07:30 sharp from next week?'), s);
  assert.doesNotMatch(s, /\?\./);
  assert.match(s, /^I’ve noticed the Thursday handover has run 20 minutes late three weeks running\. The impact of that is the night team leaves late\. /);
  assert.doesNotMatch(scriptCopyText(f), /\?\./);
});

test('B533: "?", "!" and "…" end a part’s sentence; a typed stop is never doubled; a plain part takes "."', () => {
  assert.equal(endSentence('really late!'), 'really late!');
  assert.equal(endSentence('and then…'), 'and then…');
  assert.equal(endSentence('“is that fair?”'), '“is that fair?”');
  assert.equal(endSentence('late'), 'late.');
  assert.equal(stopAfter(''), '.');
  assert.equal(stopAfter('next week?'), '');
  assert.match(scriptText({ observation: 'You were late twice.', impact: 'Is that fair?', need: 'Tell me!' }), /^I’ve noticed you were late twice\. The impact of that is Is that fair\? So, what I need from you is tell me!$/);
  // A typed "?." loses its stop, as cleanPhrase always took a typed full stop away.
  assert.doesNotMatch(scriptText({ need: 'from next week?.' }), /\?\./);
});

test('B533: every screen that draws the script puts its stop through stopAfter, and the old review page uses scriptText', () => {
  for (const f of ['src/pages/ToughConversationStep1Feedback.jsx', 'src/pages/ToughConversationStep2Coaching.jsx']) {
    const s = read(f);
    assert.match(s, /\{stopAfter\(displayObservation\)\} The impact of that is/, f);
    assert.match(s, /\{stopAfter\(displayImpact\)\} So, what I need from you is/, f);
    assert.match(s, /\{stopAfter\(displayNeed\)\}\n/, f);
    assert.doesNotMatch(s, /^\s*\. The impact/m, f);
  }
  const guest = read('src/pages/guest/GuestFeedbackTool.jsx');
  assert.match(guest, /\{stopAfter\(parts\.need\)\}/);
  assert.match(read('src/pages/ReviewPlan.jsx'), /<p>\{scriptText\(formData\)\}<\/p>/);
});

test('B534: at 02:00 on 1 January dayLabel reads the year from the app day (still 31 Dec), not the device', () => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const at = new Date(2027, 0, 1, 2, 0).getTime(); // 02:00 on 1 Jan 2027 on this device's clock
  setShownZone(null);
  setAppDayZone(zone);
  mock.timers.enable({ apis: ['Date'], now: at });
  try {
    assert.equal(todayKey(), '2026-12-31');
    assert.equal(dayLabel('2026-12-31'), 'Thu 31 Dec');
    assert.equal(dayLabel('2026-12-24'), 'Thu 24 Dec');
    assert.equal(dayLabel('2027-01-01'), 'Fri 1 Jan 2027');
    // From 04:00 the app's day is 1 Jan 2027, and this year is 2027.
    mock.timers.setTime(new Date(2027, 0, 1, 4, 10).getTime());
    assert.equal(dayLabel('2027-01-01'), 'Fri 1 Jan');
    assert.equal(dayLabel('2026-12-31'), 'Thu 31 Dec 2026');
  } finally {
    mock.timers.reset();
    setAppDayZone(null);
  }
  // Given a day, it reads that day's year.
  assert.equal(dayLabel('2026-12-31', '2027-01-02'), 'Thu 31 Dec 2026');
  assert.match(read('src/components/design/dates.js'), /export function dayLabel\(key, today = todayKey\(\)\)/);
  assert.doesNotMatch(read('src/components/design/dates.js'), /new Date\(\)\.getFullYear\(\)/);
});

test('B532: a joined switch in a section aside takes the head’s room on a laptop and sits at its right', () => {
  const css = read('src/components/design/design.css');
  assert.match(css, /@media \(min-width: 601px\) \{\n  \.ui-root \.ds-section-aside:has\(> \.ds-choice\) \{\n    flex: 1 1 auto;\n    min-width: 0;\n  \}\n  \.ui-root \.ds-section-aside > \.ds-choice > \.ds-inline \{\n    display: flex;\n    justify-content: flex-end;\n  \}\n\}/);
  assert.match(read('src/pages/performance/PerformanceSprint.jsx'), /aside=\{<SegmentedControl label="Log by" options=\{\[\{ value: 'day', label: 'Today' \}, \{ value: 'week', label: 'This week' \}\]\}/);
});
