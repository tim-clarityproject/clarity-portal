// Give difficult feedback and the Individual Performance Plan as guest tools (the Friday pack, part 3): the feedback's
// answers in the signed-in tool's own saved shape, its summary and script, and both PDFs (only what was filled in).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COACHING_QUESTIONS, chosenQuestions, emptyFeedback, feedbackForm, feedbackFrom, feedbackRows, feedbackTitle, hasFeedback, scriptText, tidyFeedback,
} from '../../src/lib/feedback/model.js';
import { feedbackPdf } from '../../src/lib/pdf/docs/feedback.js';
import { performancePlanPdf } from '../../src/lib/pdf/docs/performancePlan.js';

const filled = {
  success: 'They feel heard', observation: 'I’ve noticed the reports have come in late', impact: 'The impact of that is the team can’t plan',
  need: 'So, what I need from you is them by 10 on Monday.', selectedQuestions: [6, 1, 1, 99, -1, 'x'], customQuestion: 'What would help?', whenWhere: 'Thursday at 4', shared: false,
};

test('the saved shape is the signed-in tool\'s own, so a guest\'s answers open in its summary once claimed', () => {
  const form = feedbackForm(filled);
  assert.deepEqual(Object.keys(form).sort(), ['customQuestion', 'impact', 'need', 'observation', 'selectedQuestions', 'shared_with_coach', 'success', 'whenOn', 'whenTime', 'whenWhere']); // the picked day and time since B100 (cycle 5), as the signed-in page saves them
  assert.deepEqual(form.selectedQuestions, [1, 6], 'only real questions, once each, in the list\'s order');
  assert.equal(form.shared_with_coach, false);
  assert.deepEqual(feedbackFrom(form), tidyFeedback(filled), 'and back again');
});

test('whatever a tab kept reads into answers the screens can draw', () => {
  for (const kept of [null, 'x', [], { selectedQuestions: 'all' }, { success: 42, whenWhere: { a: 1 } }]) {
    const t = tidyFeedback(kept);
    assert.equal(typeof t.success, 'string');
    assert.ok(Array.isArray(t.selectedQuestions));
    assert.equal(t.shared, true, 'You and the coach by default');
  }
  assert.equal(tidyFeedback({ success: 'x'.repeat(5000) }).success.length, 2000);
  assert.equal(hasFeedback(emptyFeedback()), false);
  assert.equal(hasFeedback({ ...emptyFeedback(), selectedQuestions: [0] }), true);
});

test('the script reads once, whatever the person typed of its own words', () => {
  assert.equal(scriptText(filled), 'I’ve noticed the reports have come in late. The impact of that is the team can’t plan. So, what I need from you is them by 10 on Monday.');
  assert.equal(scriptText({ observation: 'late reports' }), 'I’ve noticed late reports.', 'only what was typed');
  assert.equal(scriptText(emptyFeedback()), '');
  assert.equal(feedbackTitle(filled), 'I’ve noticed the reports have come in late');
  assert.equal(feedbackTitle(emptyFeedback()), 'New difficult feedback');
});

test('the summary has a row for each question, and says when one was skipped', () => {
  const rows = feedbackRows(filled);
  assert.deepEqual(rows.map((r) => r.step), ['success', 'script', 'asks', 'when']);
  assert.deepEqual(rows[2].lines.map((l) => l.text), [COACHING_QUESTIONS[1], COACHING_QUESTIONS[6], 'What would help?']);
  assert.deepEqual(feedbackRows(emptyFeedback())[0].lines, [{ text: 'You skipped this.' }]);
  assert.deepEqual(chosenQuestions({ selectedQuestions: [], customQuestion: '  ' }), []);
});

test('the feedback PDF: when and where first, only what was filled in', () => {
  const doc = feedbackPdf({ feedback: filled, today: new Date('2026-12-01T12:00:00Z') });
  assert.equal(doc.title, 'Give difficult feedback');
  assert.equal(doc.sections[0].title, 'When and where');
  assert.ok(doc.glance.length >= 2 && doc.glance.length <= 4);
  const empty = feedbackPdf({ feedback: emptyFeedback(), today: new Date('2026-12-01T12:00:00Z') });
  assert.ok(empty.sections.every((s) => s.blocks.length === 0), 'nothing empty is drawn');
  assert.ok(empty.glance.length >= 1);
});

test('the plan PDF: the first step, My Mission, the objectives and each Strategy with what it serves and its habits', () => {
  const rows = {
    plan: { id: 'p', mission: 'Lead a calm team' },
    objectives: [{ id: 'o1', name: 'Repeat revenue' }, { id: 'o2', name: '  ' }],
    strategies: [{ id: 's1', name: 'Quarterly reviews' }],
    links: [{ strategyId: 's1', objectiveId: 'o1' }],
    habits: [{ id: 'h1', strategyId: 's1', name: 'Call one client' }],
  };
  const doc = performancePlanPdf({ rows, firstStep: 'Book three reviews by Friday', today: new Date('2026-12-01T12:00:00Z') });
  assert.deepEqual(doc.sections.map((s) => s.title), ['What you’ll do first', 'My Mission', 'Outcome Objectives', 'Strategies']);
  assert.deepEqual(doc.sections[2].blocks[0].items, ['Repeat revenue'], 'a nameless objective is left out (and one with no date has no second line)');
  assert.equal(doc.sections[3].blocks[0].items[0], 'Quarterly reviews\nServes: Repeat revenue\nHabits: Call one client');
  const none = performancePlanPdf({ rows: null, today: new Date('2026-12-01T12:00:00Z') });
  assert.ok(none.sections.every((s) => s.blocks.length === 0));
});
